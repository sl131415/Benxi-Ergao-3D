import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CampusFrame } from '../types';
import type { WalkPhysics } from '../player/walkPhysics';
import { createSignTexture, toonMat } from '../render/toonMaterials';
import { createPooledLight } from '../render/lightPool';

/**
 * 通用校园构建器（参数化）
 * ------------------------------------------------------------------
 * 设计目标：把「二高 campusBuilder.ts」的视觉语言（窗格贴图 / 楼层线 /
 * 屋顶女儿墙 / 入口雨棚 / 夜景窗灯 / 围墙 + 校门 + 操场 + 绿化 + 路灯 + 旗杆）
 * 抽象成纯参数驱动的一套构建器，供大峪一中及后续其它学校地块复用。
 *
 * 约定：
 *  - 所有位置均为校园局部坐标 (u 东, v 南)，单位米；group 放在 frame 的
 *    (originX, 0, originZ) 并绕 Y 旋转 rotationY，与 types.localToWorld 一致。
 *  - 楼体 / 围墙注册 WalkPhysics 碰撞（addBoxCollider(u, v, w, d, y0, y1, label)），
 *    操场、绿化、停车场、看台、旗杆只做视觉，不加碰撞。
 *  - 每栋楼 3 个材质（长立面 / 短立面 / 屋顶），整校用 InstancedMesh 合批，
 *    mesh 数远低于 60。
 */

export type CampusBuildingKind = 'teach' | 'lab' | 'gym' | 'dorm' | 'canteen' | 'admin' | 'lib' | 'other';

export interface CampusBuildingSpec {
  id: string;
  kind: CampusBuildingKind;
  /** 楼体中心局部坐标（u 东 / v 南，米） */
  u: number;
  v: number;
  w: number;
  d: number;
  h: number;
  floors?: number;
  color?: string;
  name?: string;
}

export interface CampusGateSpec {
  side: 'north' | 'south' | 'east' | 'west';
  /** 沿该边方向的位置：north/south 为 u，east/west 为 v */
  at: number;
  width: number;
}

export interface CampusKitSpec {
  /** 校园局部坐标系（u 东 / v 南，米） */
  frame: CampusFrame;
  /** 校园尺寸 */
  width: number; // u 方向
  depth: number; // v 方向
  /** 围墙：每边是否开校门（u 位置或 v 位置） */
  gates?: Array<{ side: 'north' | 'south' | 'east' | 'west'; at: number; width: number }>;
  /** 主教学楼 / 实验楼 / 图书馆 / 体育馆 / 宿舍 / 食堂 / 操场 等体块（局部 u,v 中心 + 宽深高） */
  buildings: Array<{
    id: string;
    kind: 'teach' | 'lab' | 'gym' | 'dorm' | 'canteen' | 'admin' | 'lib' | 'other';
    u: number;
    v: number;
    w: number;
    d: number;
    h: number;
    floors?: number;
    color?: string;
    name?: string;
  }>;
  /** 操场：中心 + 半径（含 400m 跑道椭圆 + 足球场草皮） */
  track?: { u: number; v: number; rx: number; rz: number };
  /** 旗杆、校门牌匾文字（3D 文字/canvas 贴图都可以）、绿化密度 0..1 */
  flag?: { u: number; v: number };
  plaque?: string;
  greenery?: number;
  nightCallbacks?: Array<(isNight: boolean, isRainy: boolean) => void>;
  /** 可选扩展：操场看台（仅视觉，无碰撞） */
  bleachers?: { u: number; v: number; length: number; depth: number };
  /** 可选扩展：地面停车场（仅视觉，无碰撞） */
  parking?: { u: number; v: number; w: number; d: number };
}

export interface CampusKitResult {
  group: THREE.Group;
  colliders: number;
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>;
}

interface KindStyle {
  wall: string;
  trim: string;
  roof: string;
  floorH: number;
  floors: number;
}

/** 各类型建筑的默认配色 / 层数（可在 building.color 覆盖墙面） */
const KIND_STYLE: Record<CampusBuildingKind, KindStyle> = {
  teach: { wall: '#c45a43', trim: '#efe9dc', roof: '#3b4048', floorH: 3.8, floors: 5 },
  lab: { wall: '#b5523d', trim: '#efe9dc', roof: '#3b4048', floorH: 3.8, floors: 5 },
  lib: { wall: '#d6c9b4', trim: '#f3efe6', roof: '#4b5563', floorH: 3.9, floors: 4 },
  admin: { wall: '#cdbca4', trim: '#f3efe6', roof: '#3f4650', floorH: 3.8, floors: 4 },
  gym: { wall: '#c9d2da', trim: '#eef2f6', roof: '#55677c', floorH: 4.0, floors: 4 },
  dorm: { wall: '#e0c290', trim: '#f4efe2', roof: '#7a4a3a', floorH: 3.4, floors: 6 },
  canteen: { wall: '#d8b78a', trim: '#f4efe2', roof: '#6b4f3f', floorH: 4.2, floors: 3 },
  other: { wall: '#d6d0c4', trim: '#efe9dc', roof: '#3f4650', floorH: 3.6, floors: 3 },
};

interface BoxItem {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

function hash3(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function boxMatrix(it: BoxItem, out: THREE.Matrix4): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, it.ry ?? 0, 0));
  return out.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx, it.sy, it.sz));
}

function makeInstancedBoxes(
  items: BoxItem[],
  mat: THREE.Material,
  opts: { cast?: boolean; receive?: boolean } = {}
): THREE.InstancedMesh | null {
  if (!items.length) return null;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4();
  items.forEach((it, i) => im.setMatrixAt(i, boxMatrix(it, m)));
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = opts.cast ?? true;
  im.receiveShadow = opts.receive ?? true;
  im.frustumCulled = false;
  return im;
}

function makeMergedBoxes(items: BoxItem[], mat: THREE.Material): THREE.Mesh | null {
  if (!items.length) return null;
  const m = new THREE.Matrix4();
  const geos = items.map((it) => new THREE.BoxGeometry(it.sx, it.sy, it.sz).applyMatrix4(boxMatrix(it, m)));
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// 立面窗格贴图（日 / 夜）
// ---------------------------------------------------------------------------

function createFacadeTexture(
  floors: number,
  bays: number,
  night: boolean,
  wall: string,
  trim: string,
  seed: number
): THREE.CanvasTexture {
  const px = Math.max(18, Math.min(56, Math.floor(1024 / bays), Math.floor(480 / floors)));
  const w = bays * px;
  const h = floors * px;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rowH = px;
  const colW = px;

  // 墙面底色（夜间贴图只保留窗灯，墙体压黑 → emissiveMap 只点亮窗户）
  ctx.fillStyle = night ? '#07090d' : wall;
  ctx.fillRect(0, 0, w, h);

  if (!night) {
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    const course = Math.max(4, Math.round(px * 0.22));
    for (let y = 0; y < h; y += course) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let b = 0; b < bays; b += 2) ctx.fillRect(b * colW, 0, colW, h);
  }

  for (let f = 0; f < floors; f++) {
    const y0 = f * rowH;
    const isTop = f === 0; // canvas 顶 = 屋顶层
    const isGround = f === floors - 1;
    // 楼层线 / 顶部女儿墙压条
    if (!night) {
      ctx.fillStyle = trim;
      ctx.fillRect(0, y0, w, Math.max(2, rowH * (isTop ? 0.16 : 0.09)));
      if (isTop) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, Math.max(2, rowH * 0.16), w, 2);
      }
    }
    const padX = colW * 0.16;
    const winW = colW - padX * 2;
    const winY = y0 + rowH * 0.28;
    const winH = rowH * 0.52;

    for (let b = 0; b < bays; b++) {
      const x0 = b * colW;
      if (!night) {
        ctx.fillStyle = '#e9e5db';
        ctx.fillRect(x0 + padX - 1.5, winY - 1.5, winW + 3, winH + 3);
        const g = ctx.createLinearGradient(0, winY, 0, winY + winH);
        g.addColorStop(0, '#a8d0f8');
        g.addColorStop(0.55, '#3f86e0');
        g.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = g;
        ctx.fillRect(x0 + padX, winY, winW, winH);
        // 斜向反光
        ctx.fillStyle = 'rgba(255,255,255,0.26)';
        ctx.beginPath();
        ctx.moveTo(x0 + padX + winW * 0.14, winY);
        ctx.lineTo(x0 + padX + winW * 0.38, winY);
        ctx.lineTo(x0 + padX + winW * 0.16, winY + winH);
        ctx.lineTo(x0 + padX, winY + winH);
        ctx.closePath();
        ctx.fill();
      } else {
        const r = hash3(seed, f * 31 + 7, b * 17 + 3);
        if (r < 0.44) {
          ctx.fillStyle = r < 0.1 ? '#cfe9ff' : r < 0.34 ? '#ffe08a' : '#ffd166';
          ctx.fillRect(x0 + padX, winY, winW, winH);
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.fillRect(x0 + padX, winY, winW, winH * 0.28);
        } else {
          ctx.fillStyle = r < 0.72 ? '#101623' : '#0a0e17';
          ctx.fillRect(x0 + padX, winY, winW, winH);
        }
      }
      // 窗棂
      ctx.fillStyle = night ? 'rgba(0,0,0,0.6)' : '#d7dde6';
      ctx.fillRect(x0 + padX + winW * 0.5 - 0.8, winY, 1.6, winH);
      ctx.fillRect(x0 + padX, winY + winH * 0.62, winW, 1.4);
    }

    // 首层入口（中间开间做玻璃门厅）
    if (isGround && bays >= 4) {
      const doorBays = Math.min(3, Math.max(1, Math.round(bays * 0.12)));
      const b0 = Math.floor((bays - doorBays) / 2);
      const dx = b0 * colW + colW * 0.08;
      const dw = doorBays * colW - colW * 0.16;
      const dy = y0 + rowH * 0.34;
      const dh = rowH * 0.66 - 2;
      ctx.fillStyle = night ? '#16202e' : '#243244';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.fillStyle = night ? '#ffd98a' : 'rgba(160,210,255,0.55)';
      ctx.fillRect(dx + 2, dy + 2, dw - 4, dh * 0.45);
      ctx.fillStyle = night ? '#0a0e17' : '#d7dde6';
      for (let k = 1; k < doorBays * 2; k++) {
        ctx.fillRect(dx + (dw * k) / (doorBays * 2) - 0.8, dy, 1.6, dh);
      }
    }
  }
  // 墙裙
  ctx.fillStyle = night ? '#05070a' : 'rgba(40,38,36,0.55)';
  ctx.fillRect(0, h - Math.max(3, rowH * 0.12), w, Math.max(3, rowH * 0.12));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** 生成楼体（1 个 mesh，3 个材质：长立面 / 短立面 / 屋顶；含夜景窗灯回调） */
function createBuildingBody(
  b: CampusBuildingSpec,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): THREE.Mesh {
  const style = KIND_STYLE[b.kind] ?? KIND_STYLE.other;
  const wall = b.color ?? style.wall;
  const floors = Math.max(1, Math.round(b.floors ?? style.floors));
  const baysLong = Math.max(2, Math.min(40, Math.round(b.w / 3.6)));
  const baysShort = Math.max(1, Math.min(16, Math.round(b.d / 3.6)));
  const seed = hashString(b.id);

  const dayLong = createFacadeTexture(floors, baysLong, false, wall, style.trim, seed);
  const dayShort = createFacadeTexture(floors, baysShort, false, wall, style.trim, seed + 101);
  const nightLong = createFacadeTexture(floors, baysLong, true, wall, style.trim, seed);
  const nightShort = createFacadeTexture(floors, baysShort, true, wall, style.trim, seed + 101);

  const matLong = new THREE.MeshStandardMaterial({ map: dayLong, roughness: 0.84, metalness: 0.02 });
  const matShort = new THREE.MeshStandardMaterial({ map: dayShort, roughness: 0.84, metalness: 0.02 });
  const matRoof = new THREE.MeshStandardMaterial({ color: style.roof, roughness: 0.9, metalness: 0.04 });

  const mats: Array<{ mat: THREE.MeshStandardMaterial; night: THREE.CanvasTexture }> = [
    { mat: matLong, night: nightLong },
    { mat: matShort, night: nightShort },
  ];
  nightCallbacks.push((isNight) => {
    for (const m of mats) {
      m.mat.emissive.set(isNight ? '#fff0c8' : '#000000');
      m.mat.emissiveIntensity = isNight ? 0.62 : 0;
      m.mat.emissiveMap = isNight ? m.night : null;
      m.mat.needsUpdate = true;
    }
  });

  // BoxGeometry 材质顺序：[+x, -x, +y, -y, +z, -z]
  // +x/-x 面宽 = d（短立面）；+z/-z 面宽 = w（长立面）；+y/-y = 屋顶
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), [
    matShort,
    matShort,
    matRoof,
    matRoof,
    matLong,
    matLong,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 女儿墙压顶 + 入口雨棚 + 雨棚立柱 + 台阶（局部坐标 + 偏移 ox,oz） */
function pushTrim(items: BoxItem[], b: CampusBuildingSpec, ox: number, oz: number): void {
  const { w, d, h } = b;
  const t = 0.34;
  const ph = 0.6;
  // 屋顶女儿墙压顶（四周）
  items.push({ x: ox, y: h + ph / 2, z: oz + d / 2 - t / 2, sx: w + 0.24, sy: ph, sz: t });
  items.push({ x: ox, y: h + ph / 2, z: oz - (d / 2 - t / 2), sx: w + 0.24, sy: ph, sz: t });
  items.push({ x: ox + w / 2 - t / 2, y: h + ph / 2, z: oz, sx: t, sy: ph, sz: d + 0.24 });
  items.push({ x: ox - (w / 2 - t / 2), y: h + ph / 2, z: oz, sx: t, sy: ph, sz: d + 0.24 });
  // 入口雨棚 + 两根立柱 + 台阶（南面 +v，朝向校园主广场 / 操场）
  const cw = Math.max(4, Math.min(w * 0.3, 15));
  const cy = Math.min(3.7, h * 0.45);
  items.push({ x: ox, y: cy, z: oz + d / 2 + 1.35, sx: cw, sy: 0.26, sz: 2.7 });
  items.push({ x: ox - (cw / 2 - 0.3), y: cy / 2, z: oz + d / 2 + 2.45, sx: 0.24, sy: cy, sz: 0.24 });
  items.push({ x: ox + cw / 2 - 0.3, y: cy / 2, z: oz + d / 2 + 2.45, sx: 0.24, sy: cy, sz: 0.24 });
  items.push({ x: ox, y: 0.09, z: oz + d / 2 + 1.55, sx: cw + 0.6, sy: 0.18, sz: 3.2 });
}

function penthouseItem(b: CampusBuildingSpec): BoxItem {
  const pw = Math.max(3, Math.min(9, b.w * 0.16));
  const pd = Math.max(2.5, Math.min(b.d * 0.5, 7));
  return { x: b.u + b.w * 0.2, y: b.h + 1.1, z: b.v, sx: pw, sy: 2.2, sz: pd };
}

// ---------------------------------------------------------------------------
// 操场 / 停车场贴图
// ---------------------------------------------------------------------------

/** 400m 标准跑道（8 道红色塑胶）+ 内场足球场（含标线、条纹草皮），整张俯视贴图 1 个 mesh */
function createTrackFieldTexture(rx: number, rz: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 560;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  // 外围草坪
  ctx.fillStyle = '#7fa56d';
  ctx.fillRect(0, 0, W, H);

  const padOuter = 14;
  const drawStadium = (pad: number, fill?: string, stroke?: string, lw = 2) => {
    const x = pad;
    const y = pad;
    const sw = W - pad * 2;
    const sh = H - pad * 2;
    const r = sh / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + sw - r, y);
    ctx.arc(x + sw - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + r, y + sh);
    ctx.arc(x + r, y + r, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  // 红色塑胶跑道（外缘 ~ 10.5m 宽，8 道）
  const trackW = 60;
  drawStadium(padOuter, '#b2453a');
  const lanes = 8;
  for (let i = 0; i <= lanes; i++) {
    drawStadium(
      padOuter + (trackW * i) / lanes,
      undefined,
      'rgba(255,255,255,0.9)',
      i === 0 || i === lanes ? 3 : 1.6
    );
  }
  // 内场草皮
  drawStadium(padOuter + trackW, '#4f9160');

  // 足球场：按真实尺寸 105m × 68m 居中（像素换算：画布宽 = 2*rx 米，高 = 2*rz 米）
  const ppmX = W / (rx * 2);
  const ppmY = H / (rz * 2);
  const pitchL = Math.min(100, rx * 2 - trackW / ppmX * 2 - 8) * ppmX;
  const pitchW = Math.min(64, rz * 2 - trackW / ppmY * 2 - 6) * ppmY;
  const px0 = (W - pitchL) / 2;
  const py0 = (H - pitchW) / 2;

  // 条纹草皮
  ctx.save();
  ctx.beginPath();
  ctx.rect(px0, py0, pitchL, pitchW);
  ctx.clip();
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#4f9160' : '#5aa06c';
    ctx.fillRect(px0 + (pitchL * i) / stripes, py0, pitchL / stripes + 1, pitchW);
  }
  ctx.restore();

  // 白色标线
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(px0 + 4, py0 + 4, pitchL - 8, pitchW - 8);
  ctx.beginPath();
  ctx.moveTo(W / 2, py0 + 4);
  ctx.lineTo(W / 2, py0 + pitchW - 4);
  ctx.stroke();
  const cx = W / 2;
  const cy = H / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 9.15 * ppmX, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();
  // 禁区 / 小禁区 / 点球点 / 弧顶
  const boxD = 16.5 * ppmX;
  const boxW = 40.32 * ppmY;
  const goalD = 5.5 * ppmX;
  const goalW = 18.32 * ppmY;
  for (const dir of [-1, 1]) {
    const gx = dir < 0 ? px0 + 4 : px0 + pitchL - 4;
    ctx.strokeRect(dir < 0 ? gx : gx - boxD, cy - boxW / 2, boxD, boxW);
    ctx.strokeRect(dir < 0 ? gx : gx - goalD, cy - goalW / 2, goalD, goalW);
    const spotX = gx + dir * -1 * 11 * ppmX;
    ctx.beginPath();
    ctx.arc(spotX, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();
    // 球门
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 3;
    ctx.strokeRect(dir < 0 ? gx - 7 : gx, cy - 3.66 * ppmY, 7, 7.32 * ppmY);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.4;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createParkingTexture(w: number, d: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.max(128, Math.round((512 * d) / Math.max(1, w)));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  const stalls = Math.max(3, Math.round(w / 3));
  const sw = canvas.width / stalls;
  const rowH = canvas.height / 2;
  for (let i = 0; i <= stalls; i++) {
    ctx.beginPath();
    ctx.moveTo(i * sw, 6);
    ctx.lineTo(i * sw, rowH - 6);
    ctx.moveTo(i * sw, rowH + 6);
    ctx.lineTo(i * sw, canvas.height - 6);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, rowH);
  ctx.lineTo(canvas.width, rowH);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 对外 API
// ---------------------------------------------------------------------------

/** 只生成一栋楼（可复用：主工程师给二高也能用）。返回的 group 位于校园局部 (spec.u, 0, spec.v)。 */
export function buildCampusBuilding(
  spec: CampusKitSpec['buildings'][number],
  frame: CampusFrame,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): THREE.Group {
  void frame; // 单楼使用局部坐标，frame 由外层 group 应用
  const g = new THREE.Group();
  g.name = `campus_building_${spec.id}`;
  g.position.set(spec.u, 0, spec.v);

  const body = createBuildingBody(spec, nightCallbacks);
  body.position.y = spec.h / 2;
  g.add(body);

  const style = KIND_STYLE[spec.kind] ?? KIND_STYLE.other;
  const trimItems: BoxItem[] = [];
  pushTrim(trimItems, spec, 0, 0);
  const trimMesh = makeMergedBoxes(trimItems, new THREE.MeshStandardMaterial({ color: style.trim, roughness: 0.72 }));
  if (trimMesh) g.add(trimMesh);

  // 屋顶楼梯间出屋面体块
  const p = penthouseItem(spec);
  const pent = new THREE.Mesh(
    new THREE.BoxGeometry(p.sx, p.sy, p.sz),
    new THREE.MeshStandardMaterial({ color: style.roof, roughness: 0.9 })
  );
  pent.position.set(spec.w * 0.2, spec.h + 1.1, 0);
  pent.castShadow = true;
  g.add(pent);

  return g;
}

/** 生成整座校园（建筑体块 + 窗格贴图 + 围墙 + 校门 + 操场 + 绿化 + 路灯 + 旗杆） */
export function buildCampusFromKit(
  scene: THREE.Object3D,
  physics: WalkPhysics,
  spec: CampusKitSpec
): CampusKitResult {
  const group = new THREE.Group();
  group.name = 'campus_kit';
  group.position.set(spec.frame.originX, 0, spec.frame.originZ);
  group.rotation.y = spec.frame.rotationY;

  const nightCallbacks = spec.nightCallbacks ?? [];
  const W = spec.width;
  const D = spec.depth;
  let colliders = 0;

  // InstancedMesh 合批池
  const trimItems: BoxItem[] = [];
  const roofItems: BoxItem[] = [];
  const pierItems: BoxItem[] = [];
  const wallItems: BoxItem[] = [];
  const fenceItems: BoxItem[] = [];
  const concreteItems: BoxItem[] = [];
  // 绿化 / 路灯避让区（绝对 u,v）
  const blocked: Array<[number, number, number, number]> = [];
  const blockedAt = (u: number, v: number, pad = 0): boolean =>
    blocked.some(([u0, u1, v0, v1]) => u > u0 - pad && u < u1 + pad && v > v0 - pad && v < v1 + pad);

  // 1. 建筑体块
  for (const b of spec.buildings) {
    const body = createBuildingBody(b, nightCallbacks);
    body.position.set(b.u, b.h / 2, b.v);
    group.add(body);
    pushTrim(trimItems, b, b.u, b.v);
    roofItems.push(penthouseItem(b));
    physics.addBoxCollider(b.u, b.v, b.w, b.d, 0, b.h, b.name ?? b.id);
    colliders++;
    blocked.push([b.u - b.w / 2 - 3.5, b.u + b.w / 2 + 3.5, b.v - b.d / 2 - 3.5, b.v + b.d / 2 + 3.5]);
  }

  // 2. 操场（400m 跑道 + 足球场，仅视觉，无碰撞）
  if (spec.track) {
    const tr = spec.track;
    const tex = createTrackFieldTexture(tr.rx, tr.rz);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.04 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tr.rx * 2, tr.rz * 2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(tr.u, 0.1, tr.v);
    mesh.receiveShadow = true;
    group.add(mesh);
    nightCallbacks.push((isNight, isRainy) => {
      mat.roughness = isRainy ? 0.24 : 0.8;
      mat.metalness = isRainy ? 0.28 : 0.04;
      mat.color.set(isNight && !isRainy ? '#98a2b3' : '#ffffff');
    });
    blocked.push([tr.u - tr.rx - 2, tr.u + tr.rx + 2, tr.v - tr.rz - 2, tr.v + tr.rz + 2]);
  }

  // 3. 看台（可选扩展，仅视觉）
  if (spec.bleachers) {
    const bl = spec.bleachers;
    const rows = 3;
    for (let i = 0; i < rows; i++) {
      const sh = 0.55 + i * 0.5;
      const sd = bl.depth / rows;
      concreteItems.push({
        x: bl.u,
        y: sh / 2,
        z: bl.v - bl.depth / 2 + sd * (i + 0.5),
        sx: bl.length,
        sy: sh,
        sz: sd,
      });
    }
    trimItems.push({ x: bl.u, y: 4.2, z: bl.v, sx: bl.length + 2, sy: 0.26, sz: bl.depth + 2.4 });
    for (const k of [-0.42, 0, 0.42]) {
      trimItems.push({
        x: bl.u + bl.length * k,
        y: 2.1,
        z: bl.v + bl.depth / 2 + 0.9,
        sx: 0.3,
        sy: 4.2,
        sz: 0.3,
      });
    }
    blocked.push([
      bl.u - bl.length / 2 - 2,
      bl.u + bl.length / 2 + 2,
      bl.v - bl.depth / 2 - 2,
      bl.v + bl.depth / 2 + 2,
    ]);
  }

  // 4. 停车场（可选扩展，仅视觉）
  if (spec.parking) {
    const pk = spec.parking;
    const mat = new THREE.MeshStandardMaterial({ map: createParkingTexture(pk.w, pk.d), roughness: 0.92 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pk.w, pk.d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pk.u, 0.07, pk.v);
    mesh.receiveShadow = true;
    group.add(mesh);
    blocked.push([pk.u - pk.w / 2 - 1, pk.u + pk.w / 2 + 1, pk.v - pk.d / 2 - 1, pk.v + pk.d / 2 + 1]);
  }

  // 5. 升旗台广场 + 旗杆
  if (spec.flag) {
    const fp = spec.flag;
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 18),
      new THREE.MeshStandardMaterial({ color: '#cfd3d6', roughness: 0.9 })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(fp.u, 0.06, fp.v);
    plaza.receiveShadow = true;
    group.add(plaza);
    // 三级台阶基座
    concreteItems.push({ x: fp.u, y: 0.15, z: fp.v, sx: 7.2, sy: 0.3, sz: 7.2 });
    concreteItems.push({ x: fp.u, y: 0.45, z: fp.v, sx: 5.6, sy: 0.3, sz: 5.6 });
    concreteItems.push({ x: fp.u, y: 0.75, z: fp.v, sx: 4.2, sy: 0.3, sz: 4.2 });
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 14, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.7 })
    );
    pole.position.set(fp.u, 1.0 + 7, fp.v);
    pole.castShadow = true;
    group.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.1, 12, 6),
      toonMat('#dc2626', { side: THREE.DoubleSide })
    );
    flag.position.set(fp.u + 1.7, 13.4, fp.v);
    group.add(flag);
    blocked.push([fp.u - 16, fp.u + 16, fp.v - 10, fp.v + 10]);
  }

  // 6. 围墙 + 校门（校门处留豁口，围墙分段注册碰撞）
  const gates = spec.gates ?? [];
  const plaque = spec.plaque ?? '';
  const sides: Array<{ side: CampusGateSpec['side']; label: string; fixed: number; horizontal: boolean }> = [
    { side: 'north', label: '北围墙', fixed: 0, horizontal: true },
    { side: 'south', label: '南围墙', fixed: D, horizontal: true },
    { side: 'west', label: '西围墙', fixed: 0, horizontal: false },
    { side: 'east', label: '东围墙', fixed: W, horizontal: false },
  ];

  for (const sd of sides) {
    const total = sd.horizontal ? W : D;
    const cuts = gates
      .filter((g) => g.side === sd.side)
      .map((g) => [g.at - g.width / 2 - 0.9, g.at + g.width / 2 + 0.9] as [number, number])
      .sort((a, b) => a[0] - b[0]);

    let cur = 0;
    const segs: Array<[number, number]> = [];
    for (const [a, b] of cuts) {
      const a2 = Math.max(0, a);
      const b2 = Math.min(total, b);
      if (a2 - cur > 0.8) segs.push([cur, a2]);
      cur = Math.max(cur, b2);
    }
    if (total - cur > 0.8) segs.push([cur, total]);

    for (const [a, b] of segs) {
      const len = b - a;
      const mid = (a + b) / 2;
      const cx = sd.horizontal ? mid : sd.fixed;
      const cz = sd.horizontal ? sd.fixed : mid;
      // 米白墙身 + 压顶
      wallItems.push({
        x: cx,
        y: 0.75,
        z: cz,
        sx: sd.horizontal ? len : 0.45,
        sy: 1.5,
        sz: sd.horizontal ? 0.45 : len,
      });
      trimItems.push({
        x: cx,
        y: 1.56,
        z: cz,
        sx: sd.horizontal ? len : 0.6,
        sy: 0.12,
        sz: sd.horizontal ? 0.6 : len,
      });
      // 铁艺栅栏竖杆 + 上下横梁
      const bars = Math.max(1, Math.floor(len / 0.62));
      for (let i = 0; i < bars; i++) {
        const t = a + (i + 0.5) * (len / bars);
        fenceItems.push({
          x: sd.horizontal ? t : sd.fixed,
          y: 2.12,
          z: sd.horizontal ? sd.fixed : t,
          sx: 0.055,
          sy: 1.08,
          sz: 0.055,
        });
      }
      fenceItems.push({
        x: cx,
        y: 2.64,
        z: cz,
        sx: sd.horizontal ? len : 0.09,
        sy: 0.09,
        sz: sd.horizontal ? 0.09 : len,
      });
      fenceItems.push({
        x: cx,
        y: 1.68,
        z: cz,
        sx: sd.horizontal ? len : 0.07,
        sy: 0.07,
        sz: sd.horizontal ? 0.07 : len,
      });
      if (sd.horizontal) physics.addBoxCollider(cx, cz, len, 0.45, 0, 2.4, sd.label);
      else physics.addBoxCollider(cx, cz, 0.45, len, 0, 2.4, sd.label);
      colliders++;
    }

    // 红砖柱（每 ~6m，避开门洞）
    const nPiers = Math.max(2, Math.round(total / 6));
    for (let i = 0; i <= nPiers; i++) {
      const t = (total * i) / nPiers;
      if (cuts.some(([a, b]) => t > a - 0.2 && t < b + 0.2)) continue;
      const px = sd.horizontal ? t : sd.fixed;
      const pz = sd.horizontal ? sd.fixed : t;
      pierItems.push({ x: px, y: 1.25, z: pz, sx: 0.62, sy: 2.5, sz: 0.62 });
      trimItems.push({ x: px, y: 2.57, z: pz, sx: 0.78, sy: 0.14, sz: 0.78 });
    }
  }

  // 校门门楼（门柱 + 横梁 + 牌匾 + 收拢的伸缩门扇）
  for (const g of gates) {
    const gy = 0;
    const ry = g.side === 'east' || g.side === 'west' ? Math.PI / 2 : 0;
    const gx = g.side === 'north' || g.side === 'south' ? g.at : g.side === 'east' ? W : 0;
    const gz = g.side === 'north' || g.side === 'south' ? (g.side === 'north' ? 0 : D) : g.at;
    const gg = new THREE.Group();
    gg.position.set(gx, gy, gz);
    gg.rotation.y = ry;

    const place = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, pool: BoxItem[]) => {
      const wx = gx + lx * Math.cos(ry) + lz * Math.sin(ry);
      const wz = gz - lx * Math.sin(ry) + lz * Math.cos(ry);
      pool.push({ x: wx, y: ly, z: wz, sx, sy, sz, ry });
    };

    const pierH = 5.8;
    for (const s of [-1, 1]) {
      place(s * (g.width / 2 + 0.85), pierH / 2, 0, 1.6, pierH, 1.6, pierItems);
      place(s * (g.width / 2 + 0.85), pierH + 0.1, 0, 1.8, 0.2, 1.8, trimItems);
      // 收拢在门内侧的伸缩门扇（不挡通道）
      place(s * (g.width / 2 - g.width * 0.16), 0.85, 1.0, g.width * 0.3, 1.5, 0.16, trimItems);
    }
    place(0, 5.1, 0, g.width + 3.4, 2.0, 1.5, pierItems);
    place(0, 6.22, 0, g.width + 3.8, 0.22, 1.7, trimItems);

    if (plaque) {
      const signTex = createSignTexture(plaque, '', '#7f1d1d', '#fde68a', '#f59e0b');
      const pw = Math.min(g.width * 0.86, 17);
      const ph = pw * 0.176;
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), signMat);
      front.position.set(0, 5.1, 0.78);
      gg.add(front);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), signMat);
      back.position.set(0, 5.1, -0.78);
      back.rotation.y = Math.PI;
      gg.add(back);
    }
    group.add(gg);
  }

  // 7. 绿化（InstancedMesh：树干 + 树冠）
  const rnd = mulberry32(20261230);
  const greenery = Math.max(0, Math.min(1, spec.greenery ?? 0.5));
  const treeTarget = Math.round(greenery * 72);
  const treePos: Array<{ u: number; v: number; s: number }> = [];
  if (treeTarget > 0) {
    let tries = 0;
    while (treePos.length < treeTarget && tries < 5000) {
      tries++;
      const u = 5 + rnd() * Math.max(1, W - 10);
      const v = 5 + rnd() * Math.max(1, D - 10);
      if (blockedAt(u, v, 1.5)) continue;
      if (treePos.some((t) => Math.hypot(t.u - u, t.v - v) < 6.5)) continue;
      treePos.push({ u, v, s: 0.82 + rnd() * 0.42 });
    }
    if (treePos.length) {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const trunks = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.2, 0.32, 2.9, 6),
        new THREE.MeshStandardMaterial({ color: '#6f4e37', roughness: 0.95 }),
        treePos.length
      );
      const crowns = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1.9, 1),
        new THREE.MeshStandardMaterial({ color: '#4c8e50', roughness: 0.88 }),
        treePos.length
      );
      treePos.forEach((t, i) => {
        trunks.setMatrixAt(
          i,
          m.compose(new THREE.Vector3(t.u, 1.45 * t.s, t.v), q, new THREE.Vector3(t.s, t.s, t.s))
        );
        crowns.setMatrixAt(
          i,
          m.compose(
            new THREE.Vector3(t.u, 3.55 * t.s, t.v),
            q,
            new THREE.Vector3(t.s * 1.06, t.s * 0.96, t.s * 1.06)
          )
        );
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      trunks.castShadow = true;
      crowns.castShadow = true;
      trunks.frustumCulled = false;
      crowns.frustumCulled = false;
      group.add(trunks);
      group.add(crowns);
    }
  }

  // 8. 路灯（InstancedMesh 灯杆 + 灯头；少量 PointLight 夜间点亮）
  const lampPos: Array<[number, number]> = [];
  const tryLamp = (u: number, v: number) => {
    if (lampPos.length >= 16) return;
    if (u < 3 || u > W - 3 || v < 3 || v > D - 3) return;
    if (blockedAt(u, v, 0.8)) return;
    if (lampPos.some(([a, b]) => Math.hypot(a - u, b - v) < 18)) return;
    lampPos.push([u, v]);
  };
  // 北入口轴线（东侧）
  for (let v = 22; v <= 130; v += 34) tryLamp(W * 0.9, v);
  // 教学区与操场之间东西向主路
  for (let u = 26; u <= W - 30; u += 42) tryLamp(u, 124);
  // 西侧 / 南侧 / 东侧
  for (let v = 40; v <= D - 20; v += 46) tryLamp(10, v);
  for (let u = 30; u <= W - 20; u += 48) tryLamp(u, D - 10);
  for (let v = 60; v <= D - 40; v += 50) tryLamp(W - 8, v);

  if (lampPos.length) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const posts = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.4 }),
      lampPos.length
    );
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8), bulbMat, lampPos.length);
    const lampLights: THREE.PointLight[] = [];
    lampPos.forEach(([lu, lv], i) => {
      posts.setMatrixAt(i, m.compose(new THREE.Vector3(lu, 2.6, lv), q, one));
      bulbs.setMatrixAt(i, m.compose(new THREE.Vector3(lu, 5.35, lv), q, one));
      if (i % 3 === 0 && lampLights.length < 6) {
        const pl = createPooledLight('#fde68a', 0, 32, 1.4);
        pl.position.set(lu, 5.0, lv);
        group.add(pl);
        lampLights.push(pl);
      }
    });
    posts.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    posts.castShadow = true;
    posts.frustumCulled = false;
    bulbs.frustumCulled = false;
    group.add(posts);
    group.add(bulbs);
    nightCallbacks.push((isNight, isRainy) => {
      bulbMat.color.set(isNight ? '#fef08a' : '#e2e8f0');
      for (const pl of lampLights) pl.intensity = isRainy ? 28 : isNight ? 20 : 0;
    });
  }

  // 9. 合批池落盘
  const addPool = (items: BoxItem[], mat: THREE.Material, opts: { cast?: boolean; receive?: boolean } = {}) => {
    const im = makeInstancedBoxes(items, mat, opts);
    if (im) group.add(im);
  };
  addPool(wallItems, new THREE.MeshStandardMaterial({ color: '#ece5d6', roughness: 0.9 }));
  addPool(trimItems, new THREE.MeshStandardMaterial({ color: '#eceae4', roughness: 0.72 }));
  addPool(pierItems, new THREE.MeshStandardMaterial({ color: '#8f4b3a', roughness: 0.88 }));
  addPool(roofItems, new THREE.MeshStandardMaterial({ color: '#3b4048', roughness: 0.9 }));
  addPool(concreteItems, new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.92 }));
  addPool(fenceItems, new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5, metalness: 0.55 }), {
    cast: false,
  });

  scene.add(group);
  return { group, colliders, nightCallbacks };
}
