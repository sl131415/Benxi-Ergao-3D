import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { localToWorld } from '../types';
import type { CampusFrame } from '../types';
import { createGranitePlazaTexture, createPermeablePaverTexture } from './pavingTextures';
import { createPooledLight } from '../render/lightPool';

export interface RiversideResult {
  group: THREE.Group;
  meshes: number;
  materials: number;
  /** 翠溪路折线总长（米） */
  roadLengthM: number;
}

/**
 * 太子城滨河片区锚点（与 web/public/models/generated/manifest.json 两条地标 position 一致）。
 * 地面高度由 createElevationSampler(chunk) 采样：枫叶广场中心 -15.298、富虹酒店中心 -3.713、富虹广场中心 -9.731。
 */
export const RIVERSIDE_ANCHORS = {
  maplePlaza: { x: -430, y: -8.0, z: 390, halfW: 30, halfD: 22.5 },
  fuhongHotel: { x: -160, y: -2.0, z: 270, halfW: 20.46, halfD: 21.0 },
  fuhongPlaza: { x: -291, z: 210, w: 69, d: 83.4, groundY: -4.56, topY: 6.94, bottomY: -11.36 },
  riverwalkZ: 475,
} as const;

const ROAD_HALF = 4.5;
const ROAD_Y = 0.14;
const PAVE_Y = 0.12;
const LAWN_Y = 0.08;
const FACADE_TILE_W = 8;
const FACADE_TILE_H = 11.5;

// 与 terrainAndCity.ts 的地形网格完全一致：PlaneGeometry(1800,1800,100,100) → 18m 网格、对角剖分
const TERRAIN_HALF = 900;
const TERRAIN_SEG = 100;
const TERRAIN_CELL = (TERRAIN_HALF * 2) / TERRAIN_SEG;

type HeightFn = (x: number, z: number) => number;

/**
 * 采样「地形网格」表面高度（不是精确的 getHeight）：地形网格是 18m 粗网格，在 DEM 折点处可比精确值高 0.2~0.3m、
 * 低 0.5m。道路/铺装/草坪/树/灯都按这个表面贴地，才不会出现地形戳穿路面或铺装悬空。
 */
function terrainMeshY(getHeight: HeightFn, x: number, z: number): number {
  const fx = (x + TERRAIN_HALF) / TERRAIN_CELL;
  const fz = (z + TERRAIN_HALF) / TERRAIN_CELL;
  const i = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(fx)));
  const j = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(fz)));
  const u = Math.min(1, Math.max(0, fx - i));
  const v = Math.min(1, Math.max(0, fz - j));
  const x0 = -TERRAIN_HALF + i * TERRAIN_CELL;
  const z0 = -TERRAIN_HALF + j * TERRAIN_CELL;
  const h00 = getHeight(x0, z0);
  const h10 = getHeight(x0 + TERRAIN_CELL, z0);
  const h01 = getHeight(x0, z0 + TERRAIN_CELL);
  const h11 = getHeight(x0 + TERRAIN_CELL, z0 + TERRAIN_CELL);
  if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
  return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}

type Pt = { x: number; z: number };
interface Station {
  x: number;
  z: number;
  nx: number;
  nz: number;
  y: number;
  s: number;
}

/** Chaikin 切角平滑（保留首尾），让折线道路变成顺滑曲线 */
function chaikin(pts: Pt[], iterations: number): Pt[] {
  let out = pts;
  for (let it = 0; it < iterations; it++) {
    const next: Pt[] = [out[0]];
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i];
      const b = out[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

/** 按等弧长重采样折线 */
function resample(pts: Pt[], step: number): Pt[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = cum[cum.length - 1];
  const n = Math.max(1, Math.round(total / step));
  const out: Pt[] = [];
  let seg = 0;
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n;
    while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
    const t = (s - cum[seg]) / Math.max(1e-6, cum[seg + 1] - cum[seg]);
    out.push({ x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t, z: pts[seg].z + (pts[seg + 1].z - pts[seg].z) * t });
  }
  return out;
}

/** 把折线转成带左法线、贴地高度与弧长的断面站点；yAt 返回该站点中心线基准高度（不含 yOff） */
function toStations(pts: Pt[], yAt: (x: number, z: number, nx: number, nz: number) => number, yOff: number): Station[] {
  const out: Station[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    if (i > 0) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const nx = -tz;
    const nz = tx;
    out.push({ x: pts[i].x, z: pts[i].z, nx, nz, y: yAt(pts[i].x, pts[i].z, nx, nz) + yOff, s });
  }
  return out;
}

function sampleStation(st: Station[], s: number): Station {
  if (s <= st[0].s) return st[0];
  for (let i = 1; i < st.length; i++) {
    if (st[i].s >= s) {
      const a = st[i - 1];
      const b = st[i];
      const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        nx: a.nx + (b.nx - a.nx) * t,
        nz: a.nz + (b.nz - a.nz) * t,
        y: a.y + (b.y - a.y) * t,
        s,
      };
    }
  }
  return st[st.length - 1];
}

/**
 * 沿站点扫掠横断面生成带状几何：profile = [横向偏移(沿左法线), 相对中心线竖向偏移]。
 * 每个站点共用同一个中心线 y，横断面保持平整（路拱/路缘不会扭曲）。
 */
function stripGeometry(stations: Station[], profile: Array<[number, number]>): THREE.BufferGeometry {
  const K = profile.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    for (let k = 0; k < K; k++) {
      const [lat, vert] = profile[k];
      pos.push(st.x + st.nx * lat, st.y + vert, st.z + st.nz * lat);
      // 铺装贴图用：沿程 s / 横向偏移均以 2.4m 为一格（道路/其它无 map 材质会忽略这组 uv）
      uv.push(st.s / 2.4, lat / 2.4);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k;
      const b = i * K + k + 1;
      const c = (i + 1) * K + k;
      const d = (i + 1) * K + k + 1;
      idx.push(b, d, a, a, d, c); // 法线朝上
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 贴地细分网格（逐顶点 y = 地形网格高度 + yOff），用于广场铺装 / 草坪衔接 */
function groundPatchGeometry(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  segX: number,
  segZ: number,
  yOff: number,
  getHeight: HeightFn
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segX, segZ);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uvAttr = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, terrainMeshY(getHeight, p.getX(i), p.getZ(i)) + yOff);
  // 世界坐标铺贴：每个 2.4m 重复一块透水砖/花岗岩拼花，不再把一张图拉满整块大平板
  for (let i = 0; i < uvAttr.count; i++) uvAttr.setXY(i, p.getX(i) / 2.4, p.getZ(i) / 2.4);
  uvAttr.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** BoxGeometry 按面尺寸重排 UV：侧面按 tileW×tileH 平铺立面贴图，顶/底面取纹理角落石材色 */
function boxGeoWithTileUV(w: number, h: number, d: number, tileW: number, tileH: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const spans: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = spans[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      if (f === 2 || f === 3) uv.setXY(k, 0.004, 0.004);
      else uv.setXY(k, uv.getX(k) * (su / tileW), uv.getY(k) * (sv / tileH));
    }
  }
  uv.needsUpdate = true;
  return g;
}

/** 商业裙楼立面贴图：8m × 11.5m 一个瓦片（底 0.8m 基座 + 3×3.3m 层 + 顶 0.8m 女儿墙），昼/夜两张 */
function createFacadeTextures(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  const W = 320;
  const H = 460;
  const M = 40; // 40px / m
  const dayC = document.createElement('canvas');
  dayC.width = W;
  dayC.height = H;
  const nightC = document.createElement('canvas');
  nightC.width = W;
  nightC.height = H;
  const d = dayC.getContext('2d')!;
  const n = nightC.getContext('2d')!;

  d.fillStyle = '#d8d0c2';
  d.fillRect(0, 0, W, H);
  d.strokeStyle = 'rgba(120,108,92,0.26)';
  d.lineWidth = 2;
  for (let y = 0; y <= H; y += M) {
    d.beginPath();
    d.moveTo(0, y);
    d.lineTo(W, y);
    d.stroke();
  }
  d.fillStyle = '#e6dfd2';
  for (let x = 0; x < W; x += 80) d.fillRect(x, 0, 8, H);
  n.fillStyle = '#000000';
  n.fillRect(0, 0, W, H);

  // 窗带：[距底 m, 高 m]，自下而上 3 层
  const bands: Array<[number, number]> = [
    [1.5, 2.1],
    [4.8, 2.1],
    [8.1, 2.1],
  ];
  let seed = 20261230;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const [yb, hb] of bands) {
    const yTop = H - (yb + hb) * M;
    const hPx = hb * M;
    const grad = d.createLinearGradient(0, yTop, 0, yTop + hPx);
    grad.addColorStop(0, '#7496b6');
    grad.addColorStop(0.45, '#41628a');
    grad.addColorStop(1, '#2b4460');
    d.fillStyle = grad;
    d.fillRect(0, yTop, W, hPx);
    for (let p = 0; p < 4; p++) {
      const x0 = p * 80 + 8;
      const pw = 64;
      const lit = rnd();
      const warm = lit < 0.4 ? '#ffd9a0' : lit < 0.55 ? '#ffe9c4' : lit < 0.64 ? '#cfe4ff' : null;
      if (warm) {
        n.fillStyle = warm;
        n.globalAlpha = 0.55 + rnd() * 0.45;
        n.fillRect(x0, yTop + 3, pw, hPx - 6);
        n.globalAlpha = 1;
      }
      // 中竖梃（昼/夜都要压黑）
      d.fillStyle = '#c9c0b1';
      d.fillRect(x0 + pw / 2 - 2, yTop, 4, hPx);
      n.fillStyle = '#000000';
      n.fillRect(x0 + pw / 2 - 2, yTop, 4, hPx);
      // 白天玻璃天光斜纹
      d.fillStyle = 'rgba(255,255,255,0.11)';
      d.beginPath();
      d.moveTo(x0 + 8, yTop + hPx);
      d.lineTo(x0 + 24, yTop);
      d.lineTo(x0 + 36, yTop);
      d.lineTo(x0 + 20, yTop + hPx);
      d.closePath();
      d.fill();
    }
    // 窗台线 + 层间线
    d.fillStyle = '#b6ab99';
    d.fillRect(0, yTop + hPx, W, 4);
    d.fillRect(0, yTop - 4, W, 4);
  }

  const day = new THREE.CanvasTexture(dayC);
  day.colorSpace = THREE.SRGBColorSpace;
  day.wrapS = THREE.RepeatWrapping;
  day.wrapT = THREE.RepeatWrapping;
  day.anisotropy = 4;
  const night = new THREE.CanvasTexture(nightC);
  night.colorSpace = THREE.SRGBColorSpace;
  night.wrapS = THREE.RepeatWrapping;
  night.wrapT = THREE.RepeatWrapping;
  night.anisotropy = 4;
  return { day, night };
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxW: number,
  basePx: number,
  weight = 'bold',
  family = '"Microsoft YaHei", "SimHei", sans-serif'
): void {
  let px = basePx;
  for (;;) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW || px <= 20) break;
    px -= 2;
  }
  ctx.fillText(text, cx, cy);
}

/** 富虹广场屋顶招牌：红底白字 + 金色描边 */
function createRoofSignTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d92626');
  g.addColorStop(1, '#9c1414');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#f5d78a';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('富 虹 广 场', W / 2, 108);
  ctx.fillStyle = '#ffe9b8';
  ctx.font = 'bold 32px "Arial", sans-serif';
  ctx.fillText('F U H O N G   P L A Z A', W / 2, 206);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 三块蓝底白字路牌合并为一张图集（1 个材质） */
function createSignAtlasTexture(items: Array<{ title: string; sub: string; bg: string }>): THREE.CanvasTexture {
  const TW = 512;
  const TH = 192;
  const c = document.createElement('canvas');
  c.width = TW * items.length;
  c.height = TH;
  const ctx = c.getContext('2d')!;
  items.forEach((it, i) => {
    const ox = i * TW;
    ctx.fillStyle = it.bg;
    ctx.fillRect(ox, 0, TW, TH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(ox + 10, 10, TW - 20, TH - 20);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawFittedText(ctx, it.title, ox + TW / 2, 74, 466, 58);
    ctx.fillStyle = '#dbeafe';
    drawFittedText(ctx, it.sub, ox + TW / 2, 138, 466, 30);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 构建太子城滨河片区（纯视觉，不注册 collider）：
 * 翠溪路（沥青 + 双黄线 + 路缘石 + 路灯）/ 滨河步道 + 护栏 + 长椅 + 行道树 /
 * 富虹广场商业裙楼 / 富虹酒店石质台基与裙楼围合（遮住 Overture 9.3m 灰盒）/ 路牌 / 地面铺装衔接。
 * 夜景通过 nightCallbacks 调节窗灯、屋顶招牌、路灯与路面湿度。
 */
export function buildTaizichengRiverside(
  scene: THREE.Object3D,
  getHeight: (x: number, z: number) => number,
  frame: CampusFrame,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>,
  /** v0.15：额外的水系走廊判定（世界 x,z）——滨河构建沿用旧地形采样时用它剔除落在河道里的树 */
  isInWaterCorridor?: (x: number, z: number) => boolean
): RiversideResult {
  const g = new THREE.Group();
  g.name = 'taizicheng_riverside_v1';
  const matSet = new Set<THREE.Material>();
  const track = <T extends THREE.Material>(m: T): T => {
    matSet.add(m);
    return m;
  };
  /** 地形网格表面高度（道路/铺装/树/灯/路牌统一用它贴地） */
  const groundAt = (x: number, z: number): number => terrainMeshY(getHeight, x, z);

  // ================= 材质（共 12 种） =================
  const asphaltMat = track(
    new THREE.MeshStandardMaterial({ color: '#586270', roughness: 0.9, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  const roadPaintMat = track(
    new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  );
  const lightMetalMat = track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6, metalness: 0.15 }));
  const lampBulbMat = track(new THREE.MeshBasicMaterial({ color: '#e2e8f0' }));
  const woodMat = track(new THREE.MeshStandardMaterial({ color: '#9a5a2a', roughness: 0.8 }));
  const greenMat = track(new THREE.MeshStandardMaterial({ color: '#5e9160', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const redLeafMat = track(new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.75 }));
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  // v0.15 铺装升级：暖灰透水方砖（人行道/步道/前庭）+ 深浅灰花岗岩拼花（枫叶广场大底板）
  const paverMat = track(new THREE.MeshStandardMaterial({ map: createPermeablePaverTexture(), color: '#ffffff', roughness: 0.88, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const graniteMat = track(new THREE.MeshStandardMaterial({ map: createGranitePlazaTexture(), color: '#ffffff', roughness: 0.42, metalness: 0.06, envMapIntensity: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  const facadeTex = createFacadeTextures();
  const facadeMat = track(
    new THREE.MeshStandardMaterial({
      map: facadeTex.day,
      emissiveMap: facadeTex.night,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.04,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const roofSignTex = createRoofSignTexture();
  const roofSignMat = track(
    new THREE.MeshStandardMaterial({ map: roofSignTex, emissiveMap: roofSignTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.32, roughness: 0.5 })
  );

  // ================= 1. 翠溪路 =================
  // 起点接校园南街西端（局部 (-88,152) → world 约 (-59,161)），向西南到富虹酒店门前，再沿枫叶广场北缘向西。
  // 说明：校园西侧局部 u=-14,v=40 正处西苑草坪，向西南直线被太子城社区 22 栋塔楼挡住，故从南街西端接出。
  const roadStart = localToWorld(-88, 152, frame);
  const roadRaw: Pt[] = [
    { x: roadStart.x, z: roadStart.z },
    { x: -72, z: 178 },
    { x: -84, z: 200 },
    { x: -92, z: 222 },
    { x: -90, z: 245 },
    { x: -85, z: 266 },
    { x: -83, z: 288 },
    { x: -85, z: 308 },
    { x: -102, z: 326 },
    { x: -140, z: 333 },
    { x: -180, z: 333 },
    { x: -215, z: 327 },
    { x: -255, z: 321 },
    { x: -295, z: 318 },
    { x: -340, z: 315 },
    { x: -385, z: 311 },
    { x: -430, z: 310 },
    { x: -475, z: 314 },
    { x: -520, z: 322 },
    { x: -565, z: 334 },
    { x: -610, z: 344 },
    { x: -660, z: 352 },
  ];
  const roadPts = resample(chaikin(roadRaw, 2), 5);
  // 断面高度取「中心 + 两侧路缘外 5m」的地形最高点，保证 9m 路面不被横坡地形戳穿；低侧由路缘石裙边遮住
  const roadSt = toStations(
    roadPts,
    (x, z, nx, nz) => Math.max(groundAt(x, z), groundAt(x + nx * 5, z + nz * 5), groundAt(x - nx * 5, z - nz * 5)),
    ROAD_Y
  );
  const roadLen = roadSt[roadSt.length - 1].s;

  const roadMesh = new THREE.Mesh(stripGeometry(roadSt, [[-ROAD_HALF, 0], [ROAD_HALF, 0]]), asphaltMat);
  roadMesh.receiveShadow = true;
  g.add(roadMesh);

  const paintGeos = [-1, 1].map((s) => stripGeometry(roadSt, [[s * 0.24, 0.02], [s * 0.1, 0.02]]));
  const paintMesh = new THREE.Mesh(mergeGeometries(paintGeos)!, roadPaintMat);
  g.add(paintMesh);

  const curbGeos = [-1, 1].map((s) =>
    stripGeometry(roadSt, [
      [s * ROAD_HALF, -0.1],
      [s * ROAD_HALF, 0.15],
      [s * (ROAD_HALF + 0.3), 0.15],
      [s * (ROAD_HALF + 0.3), -0.65],
    ])
  );
  const curbMesh = new THREE.Mesh(mergeGeometries(curbGeos)!, lightMetalMat);
  curbMesh.castShadow = true;
  curbMesh.receiveShadow = true;
  g.add(curbMesh);

  // 路灯：每 40m 一盏，左右交替；灯柱 + 暖白球 InstancedMesh，每 4 盏挂 1 个 PointLight
  const dummy = new THREE.Object3D();
  const lampSpots: Array<{ x: number; z: number; y: number }> = [];
  for (let s = 22, i = 0; s < roadLen - 6; s += 40, i++) {
    const st = sampleStation(roadSt, s);
    const lat = (i % 2 === 0 ? 1 : -1) * (ROAD_HALF + 1.1);
    lampSpots.push({ x: st.x + st.nx * lat, z: st.z + st.nz * lat, y: st.y });
  }
  const lampPosts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 6.2, 8), darkMat, lampSpots.length);
  const lampBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 10, 8), lampBulbMat, lampSpots.length);
  lampSpots.forEach((l, i) => {
    dummy.position.set(l.x, l.y + 3.1, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPosts.setMatrixAt(i, dummy.matrix);
    dummy.position.set(l.x, l.y + 6.32, l.z);
    dummy.updateMatrix();
    lampBulbs.setMatrixAt(i, dummy.matrix);
  });
  lampPosts.castShadow = true;
  lampPosts.frustumCulled = false;
  lampBulbs.frustumCulled = false;
  g.add(lampPosts);
  g.add(lampBulbs);

  const lampLights: THREE.PointLight[] = [];
  lampSpots.forEach((l, i) => {
    if (i % 4 !== 0) return;
    const pl = createPooledLight('#fde68a', 0, 30, 1.4);
    pl.position.set(l.x, l.y + 5.9, l.z);
    g.add(pl);
    lampLights.push(pl);
  });

  // ================= 2. 滨河步道 + 护栏 + 长椅 + 行道树 =================
  const RW_Z = RIVERSIDE_ANCHORS.riverwalkZ;
  const RW_HALF = 2.0;
  const RW_X0 = -655;
  const RW_X1 = -125;
  const rwPts: Pt[] = [];
  for (let x = RW_X0; x < RW_X1; x += 10) rwPts.push({ x, z: RW_Z });
  rwPts.push({ x: RW_X1, z: RW_Z });
  const rwSt = toStations(
    rwPts,
    (x, z, nx, nz) => Math.max(groundAt(x, z), groundAt(x + nx * 2.2, z + nz * 2.2), groundAt(x - nx * 2.2, z - nz * 2.2)),
    PAVE_Y
  );
  const rwMesh = new THREE.Mesh(stripGeometry(rwSt, [[-RW_HALF, 0], [RW_HALF, 0]]), paverMat);
  rwMesh.receiveShadow = true;
  g.add(rwMesh);

  // 护栏（临河侧 z = RW_Z + 2.1）：每 2.4m 一根立柱 + 上下横杆
  const railZ = RW_Z + RW_HALF + 0.1;
  const railXs: number[] = [];
  for (let x = RW_X0; x <= RW_X1 + 0.01; x += 2.4) railXs.push(x);
  const railPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 1.05, 0.07), lightMetalMat, railXs.length);
  const railBars = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.05, 0.05), lightMetalMat, (railXs.length - 1) * 2);
  railXs.forEach((x, i) => {
    const by = groundAt(x, RW_Z) + PAVE_Y;
    dummy.position.set(x, by + 0.525, railZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    railPosts.setMatrixAt(i, dummy.matrix);
    if (i < railXs.length - 1) {
      const mx = x + 1.2;
      const mby = groundAt(mx, RW_Z) + PAVE_Y;
      dummy.position.set(mx, mby + 0.98, railZ);
      dummy.updateMatrix();
      railBars.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(mx, mby + 0.52, railZ);
      dummy.updateMatrix();
      railBars.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
  });
  railPosts.castShadow = true;
  railPosts.frustumCulled = false;
  railBars.castShadow = true;
  railBars.frustumCulled = false;
  g.add(railPosts);
  g.add(railBars);

  // 长椅 3 张（北侧、面朝南面太子河）：木件 6 实例 + 铁腿 6 实例
  const benchXs = [-560, -440, -330];
  const benchZ = RW_Z - 3.0;
  const woodParts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), woodMat, benchXs.length * 2);
  const ironLegs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkMat, benchXs.length * 4);
  benchXs.forEach((bx, i) => {
    const by = groundAt(bx, benchZ) + PAVE_Y;
    // 坐板
    dummy.position.set(bx, by + 0.48, benchZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(2.2, 0.08, 0.52);
    dummy.updateMatrix();
    woodParts.setMatrixAt(i * 2, dummy.matrix);
    // 靠背（北侧）
    dummy.position.set(bx, by + 0.78, benchZ - 0.22);
    dummy.scale.set(2.2, 0.48, 0.08);
    dummy.updateMatrix();
    woodParts.setMatrixAt(i * 2 + 1, dummy.matrix);
    // 铁腿
    [-0.88, 0.88].forEach((lx, k) => {
      dummy.position.set(bx + lx, by + 0.24, benchZ);
      dummy.scale.set(0.1, 0.48, 0.48);
      dummy.updateMatrix();
      ironLegs.setMatrixAt(i * 4 + k, dummy.matrix);
    });
    // 扶手立柱（复用铁腿实例，细一点）
    [-0.88, 0.88].forEach((lx, k) => {
      dummy.position.set(bx + lx, by + 0.66, benchZ - 0.22);
      dummy.scale.set(0.08, 0.42, 0.08);
      dummy.updateMatrix();
      ironLegs.setMatrixAt(i * 4 + 2 + k, dummy.matrix);
    });
  });
  woodParts.castShadow = true;
  woodParts.frustumCulled = false;
  ironLegs.castShadow = true;
  ironLegs.frustumCulled = false;
  g.add(woodParts);
  g.add(ironLegs);

  // 行道树 10 棵（8 绿 + 2 红枫），沿步道北侧 z ≈ 471
  const treeSpotsAll: Array<[number, number, number, boolean]> = [
    [-630, 471.2, 1.05, false],
    [-590, 470.8, 0.92, false],
    [-505, 471.3, 1.0, true],
    [-470, 470.9, 0.88, false],
    [-400, 471.2, 1.08, false],
    [-360, 470.9, 0.95, false],
    [-290, 471.2, 1.02, true],
    [-240, 470.8, 0.9, false],
    [-195, 471.1, 1.0, false],
    [-135, 471.0, 0.94, false],
  ];
  // v0.15 治水：树穴实际地表 ≤ -11.3m（水面 -11.85 之上留 0.55m 余量）或已落入河床压低带的树全部跳过，
  // 不再出现「水里冒树尖」。新河床在 104m 带内被压到 ≤ -13.65m，所以失配的滨河行道树会被这一条自然淘汰。
  const treeSpots = treeSpotsAll.filter(([tx, tz]) => groundAt(tx, tz) > -11.3 && !(isInWaterCorridor && isInWaterCorridor(tx, tz)));
  const greenSpots = treeSpots.filter((t) => !t[3]);
  const redSpots = treeSpots.filter((t) => t[3]);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 3.4, 7), woodMat, treeSpots.length);
  const blobGeo = new THREE.IcosahedronGeometry(1, 1);
  const greenBlobs = new THREE.InstancedMesh(blobGeo, greenMat, greenSpots.length * 3);
  const redBlobs = new THREE.InstancedMesh(blobGeo, redLeafMat, redSpots.length * 3);
  const blobOffsets: Array<[number, number, number, number]> = [
    [0, 4.3, 0, 1.75],
    [0.9, 5.15, 0.5, 1.3],
    [-0.8, 3.95, -0.5, 1.25],
  ];
  treeSpots.forEach(([tx, tz, sc], i) => {
    const by = groundAt(tx, tz) + LAWN_Y;
    dummy.position.set(tx, by + 1.7 * sc, tz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  });
  const fillBlobs = (spots: Array<[number, number, number, boolean]>, inst: THREE.InstancedMesh) => {
    spots.forEach(([tx, tz, sc], i) => {
      const by = groundAt(tx, tz) + LAWN_Y;
      blobOffsets.forEach(([ox, oy, oz, r], k) => {
        dummy.position.set(tx + ox * sc, by + oy * sc, tz + oz * sc);
        dummy.rotation.set(0.3 * k + i, i * 1.3 + k, 0);
        dummy.scale.setScalar(r * sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i * 3 + k, dummy.matrix);
      });
    });
  };
  fillBlobs(greenSpots, greenBlobs);
  fillBlobs(redSpots, redBlobs);
  for (const m of [trunks, greenBlobs, redBlobs]) {
    m.castShadow = true;
    m.frustumCulled = false;
    g.add(m);
  }

  // ================= 3. 富虹广场商业裙楼（(-291,210)，69×83.4m，遮住 Overture 67×81×9.3 盒） =================
  const PZ = RIVERSIDE_ANCHORS.fuhongPlaza;
  const bodyH = PZ.topY - PZ.bottomY;
  const podiumBody = new THREE.Mesh(new THREE.BoxGeometry(PZ.w, bodyH, PZ.d), stoneMat);
  podiumBody.position.set(PZ.x, (PZ.topY + PZ.bottomY) / 2, PZ.z);
  podiumBody.castShadow = true;
  podiumBody.receiveShadow = true;
  g.add(podiumBody);

  const wallH = PZ.topY - PZ.groundY; // 11.5m ≈ 3 层
  const wallY = (PZ.topY + PZ.groundY) / 2;
  const wallDefs: Array<[number, number, number, number]> = [
    [PZ.w, PZ.x, PZ.z + PZ.d / 2 + 0.06, 0],
    [PZ.w, PZ.x, PZ.z - PZ.d / 2 - 0.06, Math.PI],
    [PZ.d, PZ.x + PZ.w / 2 + 0.06, PZ.z, Math.PI / 2],
    [PZ.d, PZ.x - PZ.w / 2 - 0.06, PZ.z, -Math.PI / 2],
  ];
  for (const [len, wx, wz, rotY] of wallDefs) {
    const geo = new THREE.PlaneGeometry(len, wallH);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / FACADE_TILE_W));
    const wall = new THREE.Mesh(geo, facadeMat);
    wall.position.set(wx, wallY, wz);
    wall.rotation.y = rotY;
    g.add(wall);
  }

  // 屋顶女儿墙（4 条合并为 1 个 mesh，中间露出石材屋面）
  const parW = PZ.w + 1.4;
  const parD = PZ.d + 1.4;
  const parT = 0.5;
  const parH = 0.6;
  const parGeos: THREE.BufferGeometry[] = [];
  const parStrips: Array<[number, number, number, number]> = [
    [parW, parT, 0, -(parD / 2 - parT / 2)],
    [parW, parT, 0, parD / 2 - parT / 2],
    [parT, parD, -(parW / 2 - parT / 2), 0],
    [parT, parD, parW / 2 - parT / 2, 0],
  ];
  for (const [sw, sd, ox, oz] of parStrips) {
    const pg = new THREE.BoxGeometry(sw, parH, sd);
    pg.translate(PZ.x + ox, PZ.topY + parH / 2, PZ.z + oz);
    parGeos.push(pg);
  }
  const parapet = new THREE.Mesh(mergeGeometries(parGeos)!, darkMat);
  parapet.castShadow = true;
  g.add(parapet);

  // 屋顶招牌「富虹广场」：南向面朝翠溪路 / 枫叶广场
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(27.5, 7.6, 0.5), darkMat);
  signFrame.position.set(PZ.x, PZ.topY + 0.6 + 3.8, PZ.z + PZ.d / 2 - 1.5);
  signFrame.castShadow = true;
  g.add(signFrame);
  const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), roofSignMat);
  signBoard.position.set(PZ.x, PZ.topY + 0.6 + 3.8, PZ.z + PZ.d / 2 - 1.5 + 0.28);
  g.add(signBoard);

  // 南立面入口雨棚 + 暖光灯带
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.35, 4.2), darkMat);
  canopy.position.set(PZ.x, -9.55, PZ.z + PZ.d / 2 + 2.1);
  canopy.castShadow = true;
  g.add(canopy);
  const canopyStrip = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.1, 3.4), lampBulbMat);
  canopyStrip.position.set(PZ.x, -9.76, PZ.z + PZ.d / 2 + 2.0);
  g.add(canopyStrip);

  // ================= 4. 富虹国际饭店：石质台基 + 裙楼围合（遮住 Overture 134×51×9.3 灰盒） =================
  const hotelPlinth = new THREE.Mesh(new THREE.BoxGeometry(44, 8.05, 44.2), stoneMat);
  hotelPlinth.position.set(-160, -8.475, 276.1);
  hotelPlinth.castShadow = true;
  hotelPlinth.receiveShadow = true;
  g.add(hotelPlinth);

  // 西翼 / 东翼 / 北侧补块：y -12.5 ~ +6.4（高于 Overture 盒顶 5.59）
  const wingDefs: Array<[number, number, number, number, number, number]> = [
    [50.7, 18.9, 51.7, -205.65, -3.05, 273.35],
    [43.2, 18.9, 51.7, -118.1, -3.05, 273.35],
    [41.0, 18.9, 9.1, -160, -3.05, 252.05],
  ];
  for (const [w, h, d, cx, cy, cz] of wingDefs) {
    const wing = new THREE.Mesh(boxGeoWithTileUV(w, h, d, FACADE_TILE_W, FACADE_TILE_H), facadeMat);
    wing.position.set(cx, cy, cz);
    wing.castShadow = true;
    wing.receiveShadow = true;
    g.add(wing);
  }

  // 酒店前区入口裙楼：整块罩住 glb 低矮前基座（z 285..295.2 仅 0.6m 高）与 Overture 盒在酒店正面露出的部分，顶 9.0 刚好盖过 glb 门厅（8.8）
  const annex = new THREE.Mesh(boxGeoWithTileUV(41.0, 21.5, 15.8, FACADE_TILE_W, FACADE_TILE_H), facadeMat);
  annex.position.set(-160, -1.75, 292.9);
  annex.castShadow = true;
  annex.receiveShadow = true;
  g.add(annex);

  // 入口台阶（从台基顶 -4.45 降到前庭铺装 ≈ -6.1）
  const stepGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const top = -4.45 - 0.35 * (i + 1);
    const sg = new THREE.BoxGeometry(14, 1.1, 0.44);
    sg.translate(-160, top - 0.55, 301.05 + i * 0.44);
    stepGeos.push(sg);
  }
  const steps = new THREE.Mesh(mergeGeometries(stepGeos)!, stoneMat);
  steps.receiveShadow = true;
  g.add(steps);

  // ================= 5. 地面衔接（铺装 / 草坪贴地网格） =================
  const patchDefs: Array<[number, number, number, number, number, number, number, THREE.Material]> = [
    [-470, 315, -390, 474, 16, 32, PAVE_Y, graniteMat], // 枫叶广场铺装衔接（深/浅灰花岗岩拼花，含广场 glb 四周）
    [-565, 330, -472, 470, 8, 12, LAWN_Y, greenMat], // 广场西侧草坪
    [-388, 335, -285, 472, 8, 12, LAWN_Y, greenMat], // 广场东侧草坪
    [-164, 335.5, -156, 473, 2, 28, PAVE_Y + 0.01, paverMat], // 酒店 → 翠溪路 → 滨河步道中轴步道（透水砖）
    [-202, 299, -118, 329, 14, 5, PAVE_Y, paverMat], // 酒店前庭铺装（透水砖）
    [-332, 162, -250, 313.5, 14, 26, PAVE_Y, paverMat], // 富虹广场周边铺装（透水砖）
  ];
  for (const [x0, z0, x1, z1, sx, sz, yOff, mat] of patchDefs) {
    const m = new THREE.Mesh(groundPatchGeometry(x0, z0, x1, z1, sx, sz, yOff, getHeight), mat);
    m.receiveShadow = true;
    g.add(m);
  }

  // 枫叶广场石质台基（托住 glb 西南/东南角 1~1.3m 悬空）
  const plazaPlinth = new THREE.Mesh(new THREE.BoxGeometry(64, 4.54, 49), stoneMat);
  plazaPlinth.position.set(-430, -17.53, 390);
  plazaPlinth.receiveShadow = true;
  plazaPlinth.castShadow = true;
  g.add(plazaPlinth);

  // ================= 5b. 枫叶广场绿篱花坛收边（v0.15）：把 80×159m 白水泥大板变成花岗岩拼花广场 + 修剪绿篱/花箱
  {
    const hedgeSpots: Array<{ x: number; z: number; ry: number }> = [];
    // 西/东两侧整排（内缩 1.1m）；南/北短边中间各留 10m 主入口
    for (const x of [-468.6, -391.4]) {
      for (let z = 344; z <= 466; z += 2.55) hedgeSpots.push({ x, z, ry: 0 });
    }
    for (let x = -464; x <= -396.01; x += 2.55) {
      if (Math.abs(x + 430) < 6.5) continue; // 南北中轴入口
      hedgeSpots.push({ x, z: 320.3, ry: Math.PI / 2 });
      hedgeSpots.push({ x, z: 470.2, ry: Math.PI / 2 });
    }
    const curbMat = track(new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.82, metalness: 0.03 }));
    const hedgeMat = track(new THREE.MeshStandardMaterial({ color: '#2f6b45', roughness: 0.95 }));
    const flowerMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 }));
    const curb = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.28, 2.45), curbMat, hedgeSpots.length);
    const hedge = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 0.56, 2.22), hedgeMat, hedgeSpots.length);
    const flowerList: Array<{ x: number; y: number; z: number; c: string }> = [];
    const hd = new THREE.Object3D();
    hedgeSpots.forEach((s, i) => {
      const gy = groundAt(s.x, s.z) + PAVE_Y;
      hd.position.set(s.x, gy + 0.14, s.z);
      hd.rotation.set(0, s.ry, 0);
      hd.scale.setScalar(1);
      hd.updateMatrix();
      curb.setMatrixAt(i, hd.matrix);
      hd.position.set(s.x, gy + 0.28 + 0.28, s.z);
      hd.updateMatrix();
      hedge.setMatrixAt(i, hd.matrix);
      if (i % 3 === 0) {
        const cols = ['#e6534d', '#f4c84a', '#f29bc0', '#fff4e8'];
        for (const off of [-0.6, 0.55]) {
          const dx = s.ry === 0 ? 0 : off;
          const dz = s.ry === 0 ? off : 0;
          flowerList.push({ x: s.x + dx, y: gy + 0.28 + 0.56 + 0.05, z: s.z + dz, c: cols[(i + (off > 0 ? 1 : 0)) % cols.length] });
        }
      }
    });
    curb.instanceMatrix.needsUpdate = true;
    hedge.instanceMatrix.needsUpdate = true;
    curb.receiveShadow = true;
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    curb.frustumCulled = false;
    hedge.frustumCulled = false;
    g.add(curb, hedge);
    const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 5), flowerMat, flowerList.length);
    const ctmp = new THREE.Color();
    flowerList.forEach((f, i) => {
      hd.position.set(f.x, f.y, f.z);
      hd.rotation.set(0, 0, 0);
      hd.scale.setScalar(1);
      hd.updateMatrix();
      flowers.setMatrixAt(i, hd.matrix);
      flowers.setColorAt(i, ctmp.set(f.c));
    });
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    flowers.frustumCulled = false;
    g.add(flowers);
  }

  // ================= 6. 路牌（蓝底白字，一张图集 1 个材质） =================
  const signDefs: Array<{ x: number; z: number; rotY: number; title: string; sub: string; bg: string }> = [
    { x: -59.4, z: 170.2, rotY: 2.4, title: '翠溪路', sub: 'Cuixi Rd · 往枫叶广场 →', bg: '#1d4ed8' },
    { x: -190, z: 325.6, rotY: 1.32, title: '富虹国际饭店', sub: 'Fuhong Intl Hotel · 翠溪路48号', bg: '#1d4ed8' },
    { x: -393, z: 317.6, rotY: 1.42, title: '枫叶广场 · 太子河景观带', sub: 'Maple Plaza · Taizi River', bg: '#1d4ed8' },
  ];
  const signAtlasMat = track(new THREE.MeshBasicMaterial({ map: createSignAtlasTexture(signDefs), side: THREE.DoubleSide }));
  const signPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), lightMetalMat, signDefs.length);
  signDefs.forEach((sd, i) => {
    const by = groundAt(sd.x, sd.z) + 0.05;
    dummy.position.set(sd.x, by + 2.1, sd.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    signPoles.setMatrixAt(i, dummy.matrix);
    const geo = new THREE.PlaneGeometry(3.8, 1.4);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / signDefs.length);
    const board = new THREE.Mesh(geo, signAtlasMat);
    board.position.set(sd.x, by + 4.12, sd.z);
    board.rotation.y = sd.rotY;
    board.castShadow = true;
    g.add(board);
  });
  signPoles.castShadow = true;
  signPoles.frustumCulled = false;
  g.add(signPoles);

  // ================= 7. 夜景回调 =================
  nightCallbacks.push((isNight, isRainy) => {
    asphaltMat.color.set(isRainy ? '#222b36' : isNight ? '#333d4b' : '#586270');
    asphaltMat.roughness = isRainy ? 0.16 : 0.9;
    lampBulbMat.color.set(isNight || isRainy ? '#ffe9a8' : '#e2e8f0');
    for (const pl of lampLights) pl.intensity = isRainy ? 20 : isNight ? 13 : 0;
    facadeMat.emissiveIntensity = isRainy ? 0.72 : isNight ? 0.95 : 0.04;
    facadeMat.color.set(isRainy ? '#9aa4b2' : isNight ? '#b9c2cf' : '#ffffff');
    roofSignMat.emissiveIntensity = isRainy ? 0.95 : isNight ? 1.15 : 0.32;
    signAtlasMat.color.set(isNight ? '#c7d2e4' : '#ffffff');
  });

  // ================= 统计并挂载 =================
  let meshes = 0;
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes++;
  });
  scene.add(g);
  return { group: g, meshes, materials: matSet.size, roadLengthM: Math.round(roadLen) };
}
