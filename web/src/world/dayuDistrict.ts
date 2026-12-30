import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CampusFrame } from '../types';
import { localToWorld, worldToLocal } from '../types';
import type { WalkPhysics } from '../player/walkPhysics';
import { buildDayuCampus } from './dayuCampus';

/**
 * 大峪片区（本溪市第一中学 · 大峪校区 + 一中街 / 育龙路 / 滨河南路大峪段 + 周边居民区）
 * ------------------------------------------------------------------------------------
 * 全部几何体以「世界坐标 (x 东, z 南, y 上)」直接生成，挂在返回的 group（位于原点、无旋转）下；
 * 只有 WalkPhysics 碰撞体需要换算回二高 frame 的局部 (u,v)（玩家控制器用二高 frame 做 worldToLocal）。
 *
 * 高度假设：DEM 宏观高程 大峪一中 150m、二高 133m → 台地 groundY = 150 - 133 = 17m。
 * 补片矩形 x[900,1760] × z[1150,1950] 内：核心台地 17m（覆盖校园 + 三条道路），
 * 向四边 100m 平滑降到 0.8m（与现有地面 max(0.16, getHeight)≈0.16m 只差 0.64m，可直接走上），
 * 四周带一圈下探到 -14m 的裙边，避免看起来像悬空纸片。
 */

export const DAYU_FRAME: CampusFrame = { originX: 1175, originZ: 1405, rotationY: 0 };
export const DAYU_GROUND_Y = 30.7; // 真实 DEM（Terrarium z=14）在大峪校区中心的高程（相对 baseElevationM=123）
export const DAYU_PATCH = { minX: 900, maxX: 1760, minZ: 1150, maxZ: 1950 } as const;

const DAYU_EDGE_Y = 0.8;
const DAYU_CORE = { minX: 1000, maxX: 1670, minZ: 1240, maxZ: 1860 } as const;
const DAYU_FALL = 100;

export interface DayuDistrictResult {
  group: THREE.Group;
  /** 大峪片区中心的地面高度（世界 y），主工程师用来定相机 / 传送点 */
  groundY: number;
  stats: { meshes: number; colliders: number; buildings: number };
}

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export function isInDayuPatch(x: number, z: number): boolean {
  return x >= DAYU_PATCH.minX && x <= DAYU_PATCH.maxX && z >= DAYU_PATCH.minZ && z <= DAYU_PATCH.maxZ;
}

/** 基础地形采样器（由 createDayuHeightSampler 注入）：台地外围用真实 DEM 融合，不再硬编码 0.8m */
let dayuBase: ((x: number, z: number) => number) | null = null;

/** 大峪片区地面高度（世界 y）：核心台地 DAYU_GROUND_Y，向外 100m 平滑过渡到真实地形 */
export function dayuGroundHeight(x: number, z: number): number {
  const dx = Math.max(DAYU_CORE.minX - x, 0, x - DAYU_CORE.maxX);
  const dz = Math.max(DAYU_CORE.minZ - z, 0, z - DAYU_CORE.maxZ);
  const d = Math.hypot(dx, dz);
  const t = smooth01(1 - d / DAYU_FALL);
  const baseY = dayuBase ? dayuBase(x, z) : DAYU_EDGE_Y;
  return baseY * (1 - t) + DAYU_GROUND_Y * t;
}

/**
 * 包装既有高程采样器：补片矩形内返回 dayuGroundHeight，其余原样返回 base。
 * 主工程师只需 `const getHeight = createDayuHeightSampler(createElevationSampler(chunk))`，
 * 玩家步行 / 骑行 / Overture 建筑落位就会自动贴合大峪台地。
 */
export function createDayuHeightSampler(
  base: (x: number, z: number) => number
): (x: number, z: number) => number {
  dayuBase = base;
  return (x, z) => (isInDayuPatch(x, z) ? dayuGroundHeight(x, z) : base(x, z));
}

// ---------------------------------------------------------------------------
// 布局常量（世界坐标）
// ---------------------------------------------------------------------------

interface Pt {
  x: number;
  z: number;
}

interface RoadDef {
  id: string;
  name: string;
  a: Pt;
  b: Pt;
  /** 沥青宽度 */
  asphalt: number;
  /** 单侧人行道宽度 */
  walk: number;
  idx: number;
}

/** 校园矩形（来自 dayu_yizhong.json 的 frame）：x[1175,1495] × z[1405,1685]，北门 (1465,1405)，东门 (1495,1551) */
const ROADS: RoadDef[] = [
  // 滨河南路（大峪段）：东西向主路，西端 x=900 对接二高连线道路，东端 x=1700
  { id: 'binhe', name: '滨河南路', a: { x: 900, z: 1336 }, b: { x: 1700, z: 1336 }, asphalt: 12, walk: 3, idx: 0 },
  // 一中街：贴校园北墙（墙 z=1405），北门正对；西端在 x=1290 与连接段成 T 口（再往西是 Overture 既有盒子）
  { id: 'yizhong', name: '一中街', a: { x: 1290, z: 1388 }, b: { x: 1700, z: 1388 }, asphalt: 9, walk: 2.5, idx: 1 },
  // 育龙路：沿校园东墙外（墙 x=1495），从一中街向南 352m，东门正对
  { id: 'yulong', name: '育龙路', a: { x: 1528, z: 1388 }, b: { x: 1528, z: 1740 }, asphalt: 9, walk: 2.5, idx: 2 },
  // 一中街西连接段：把一中街西端接到滨河南路
  { id: 'link', name: '一中街西连接段', a: { x: 1290, z: 1336 }, b: { x: 1290, z: 1388 }, asphalt: 9, walk: 2, idx: 3 },
];

interface DistrictBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

/** 周边居民 / 商业低层盒楼（h 12~24m），全部位于校园 bbox 之外、道路与人行道之外 */
const DISTRICT_BUILDINGS: DistrictBuilding[] = [
  // 滨河南路北侧
  { x: 1330, z: 1290, w: 36, d: 20, h: 18 },
  { x: 1390, z: 1292, w: 44, d: 22, h: 24 },
  { x: 1460, z: 1288, w: 38, d: 20, h: 15 },
  { x: 1530, z: 1290, w: 42, d: 22, h: 21 },
  { x: 1620, z: 1290, w: 48, d: 22, h: 18 },
  // 滨河南路与一中街之间
  { x: 1330, z: 1362, w: 34, d: 16, h: 12 },
  { x: 1408, z: 1362, w: 40, d: 16, h: 15 },
  { x: 1490, z: 1362, w: 36, d: 16, h: 12 },
  // 育龙路东侧（校园以东）
  { x: 1630, z: 1420, w: 44, d: 24, h: 18 },
  { x: 1630, z: 1490, w: 40, d: 22, h: 24 },
  { x: 1600, z: 1600, w: 36, d: 20, h: 15 },
  { x: 1600, z: 1690, w: 38, d: 20, h: 18 },
];

/** 行道树 [x, z, scale]（28 棵） */
const TREES: Array<[number, number, number]> = [
  // 滨河南路北侧
  [1310, 1321, 1.05], [1365, 1321, 0.95], [1420, 1321, 1.1], [1475, 1321, 0.9], [1620, 1321, 1.0],
  // 滨河南路南侧
  [1315, 1350, 0.95], [1370, 1350, 1.08], [1425, 1350, 0.92], [1480, 1350, 1.02], [1615, 1350, 1.0],
  // 一中街南侧（校园北墙外）
  [1310, 1399, 0.95], [1352, 1399, 1.05], [1394, 1399, 0.9],
  // 一中街北侧
  [1322, 1378.5, 1.0], [1362, 1378.5, 0.92], [1402, 1378.5, 1.06], [1442, 1378.5, 0.96], [1482, 1378.5, 1.0],
  // 育龙路西侧（校园东墙外绿化带）
  [1512, 1418, 1.05], [1512, 1470, 0.95], [1512, 1590, 1.1], [1512, 1645, 0.92], [1512, 1700, 1.0],
  // 育龙路东侧
  [1545, 1440, 0.95], [1545, 1500, 1.05], [1545, 1600, 0.9], [1545, 1660, 1.02],
];

/** 路灯 [x, z]（12 盏） */
const LAMPS: Array<[number, number]> = [
  [1320, 1325.5], [1440, 1325.5], [1560, 1325.5], [1665, 1325.5], // 滨河南路北侧
  [1315, 1393.5], [1395, 1393.5], [1492, 1393.5], // 一中街南侧
  [1533.2, 1420], [1533.2, 1500], [1533.2, 1600], [1533.2, 1700], // 育龙路东侧
  [1594, 1375], // 停车场边
];

// ---------------------------------------------------------------------------
// 通用几何工具
// ---------------------------------------------------------------------------

const WHITE = new THREE.Color('#ffffff');

/** 沿两点生成贴地（采样 dayuGroundHeight）的带状网格，可整体横向偏移，带 color 属性便于合并 */
function ribbonGeometry(
  a: Pt,
  b: Pt,
  width: number,
  yOff: number,
  lateral = 0,
  step = 14,
  color: THREE.Color = WHITE
): THREE.BufferGeometry {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.max(0.001, Math.hypot(dx, dz));
  const n = Math.max(1, Math.ceil(len / step));
  const px = -dz / len;
  const pz = dx / len;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cx = a.x + dx * t + px * lateral;
    const cz = a.z + dz * t + pz * lateral;
    const lx = cx + (px * width) / 2;
    const lz = cz + (pz * width) / 2;
    const rx = cx - (px * width) / 2;
    const rz = cz - (pz * width) / 2;
    positions.push(lx, dayuGroundHeight(lx, lz) + yOff, lz, rx, dayuGroundHeight(rx, rz) + yOff, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, (t * len) / 4, 1, (t * len) / 4);
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    if (i < n) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  if (merged) {
    merged.computeVertexNormals();
    geos.forEach((g) => g.dispose());
    return merged;
  }
  return geos[0];
}

// ---------------------------------------------------------------------------
// 1. 地形补片
// ---------------------------------------------------------------------------

const C_GRASS = new THREE.Color('#4d804c');
const C_GRASS_LIGHT = new THREE.Color('#62955a');
const C_EARTH = new THREE.Color('#a3936a');
const C_GRAY = new THREE.Color('#b3b3a8');
const C_OLIVE = new THREE.Color('#71966a');
const C_SKIRT_TOP = new THREE.Color('#3d6b3f');
const C_SKIRT_BOT = new THREE.Color('#5a5142');

function blobWeight(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
  return smooth01(1 - d);
}

function terrainColorAt(x: number, z: number, out: THREE.Color): THREE.Color {
  out.copy(C_GRASS);
  // 轻微明暗起伏（避免整片死绿）
  const n = 0.5 + 0.5 * Math.sin(x * 0.023 + Math.sin(z * 0.017) * 2.1) * Math.cos(z * 0.019 - x * 0.006);
  out.lerp(C_GRASS_LIGHT, n * 0.45);
  // 2~3 块土黄 / 浅灰 / 橄榄地块变化
  out.lerp(C_EARTH, blobWeight(x, z, 1075, 1700, 120, 95) * 0.8);
  out.lerp(C_GRAY, blobWeight(x, z, 1650, 1745, 95, 105) * 0.72);
  out.lerp(C_OLIVE, blobWeight(x, z, 1235, 1215, 130, 70) * 0.62);
  // 台地边缘路堤略暗
  const h = dayuGroundHeight(x, z);
  out.multiplyScalar(0.86 + 0.14 * Math.min(1, h / DAYU_GROUND_Y));
  return out;
}

function buildSkirtGeometry(seg: number, bottomY = -14): THREE.BufferGeometry {
  const { minX, maxX, minZ, maxZ } = DAYU_PATCH;
  const edges: Array<{ a: [number, number]; b: [number, number]; nx: number; nz: number }> = [
    { a: [minX, minZ], b: [maxX, minZ], nx: 0, nz: -1 },
    { a: [maxX, minZ], b: [maxX, maxZ], nx: 1, nz: 0 },
    { a: [maxX, maxZ], b: [minX, maxZ], nx: 0, nz: 1 },
    { a: [minX, maxZ], b: [minX, minZ], nx: -1, nz: 0 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vi = 0;
  for (const e of edges) {
    const base = vi;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const x = e.a[0] + (e.b[0] - e.a[0]) * t;
      const z = e.a[1] + (e.b[1] - e.a[1]) * t;
      const ty = dayuGroundHeight(x, z);
      positions.push(x, ty, z, x, bottomY, z);
      normals.push(e.nx, 0, e.nz, e.nx, 0, e.nz);
      uvs.push(t * 8, 1, t * 8, 0);
      colors.push(C_SKIRT_TOP.r, C_SKIRT_TOP.g, C_SKIRT_TOP.b, C_SKIRT_BOT.r, C_SKIRT_BOT.g, C_SKIRT_BOT.b);
      vi += 2;
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      const ax = positions[k * 3];
      const ay = positions[k * 3 + 1];
      const az = positions[k * 3 + 2];
      const bx = positions[(k + 1) * 3];
      const by = positions[(k + 1) * 3 + 1];
      const bz = positions[(k + 1) * 3 + 2];
      const cx = positions[(k + 2) * 3];
      const cy = positions[(k + 2) * 3 + 1];
      const cz = positions[(k + 2) * 3 + 2];
      const e1x = bx - ax;
      const e1y = by - ay;
      const e1z = bz - az;
      const e2x = cx - ax;
      const e2y = cy - ay;
      const e2z = cz - az;
      const fnx = e1y * e2z - e1z * e2y;
      const fnz = e1x * e2y - e1y * e2x;
      if (fnx * e.nx + fnz * e.nz >= 0) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      else indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

function buildTerrainPatch(): THREE.Mesh {
  const W = DAYU_PATCH.maxX - DAYU_PATCH.minX;
  const D = DAYU_PATCH.maxZ - DAYU_PATCH.minZ;
  const SEG = 32;
  const geo = new THREE.PlaneGeometry(W, D, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  geo.translate((DAYU_PATCH.minX + DAYU_PATCH.maxX) / 2, 0, (DAYU_PATCH.minZ + DAYU_PATCH.maxZ) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, dayuGroundHeight(x, z));
    terrainColorAt(x, z, tmp);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skirt = buildSkirtGeometry(SEG);
  const merged = mergeGeometries([geo, skirt], false) ?? geo;
  if (merged !== geo) {
    geo.dispose();
    skirt.dispose();
    merged.computeVertexNormals();
  }

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'dayu_terrain_patch';
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// 2. 道路（人行道 + 路缘石 + 沥青 + 标线 + 斑马线）
// ---------------------------------------------------------------------------

function buildRoads(
  concreteGeos: THREE.BufferGeometry[],
  asphaltGeos: THREE.BufferGeometry[],
  markGeos: THREE.BufferGeometry[]
): void {
  const yellow = new THREE.Color('#d9a520');
  const white = new THREE.Color('#e8e8e2');

  for (const r of ROADS) {
    const a = r.a;
    const b = r.b;
    const yWalk = 0.05 + r.idx * 0.012;
    const yAsphalt = 0.09 + r.idx * 0.03;
    const yMark = yAsphalt + 0.025;
    // 人行道（含两侧）
    concreteGeos.push(ribbonGeometry(a, b, r.asphalt + r.walk * 2, yWalk));
    // 路缘石（沥青两侧各 0.28m，略高于沥青）
    concreteGeos.push(ribbonGeometry(a, b, r.asphalt + 0.56, yAsphalt + 0.015));
    // 沥青
    asphaltGeos.push(ribbonGeometry(a, b, r.asphalt, yAsphalt));
    // 双黄线
    markGeos.push(ribbonGeometry(a, b, 0.14, yMark, 0.17, 14, yellow));
    markGeos.push(ribbonGeometry(a, b, 0.14, yMark, -0.17, 14, yellow));
    // 白色边线
    const edge = r.asphalt / 2 - 0.42;
    markGeos.push(ribbonGeometry(a, b, 0.14, yMark, edge, 14, white));
    markGeos.push(ribbonGeometry(a, b, 0.14, yMark, -edge, 14, white));
  }

  // 斑马线（长条沿行人过街方向，横跨路面）
  const crossEw = (x: number, zc: number, halfLen: number, yOff: number) => {
    for (let k = -2; k <= 2; k++) {
      const bx = x + k * 0.88;
      markGeos.push(ribbonGeometry({ x: bx, z: zc - halfLen }, { x: bx, z: zc + halfLen }, 0.44, yOff, 0, 8, white));
    }
  };
  const crossNs = (zc: number, xc: number, halfLen: number, yOff: number) => {
    for (let k = -2; k <= 2; k++) {
      const bz = zc + k * 0.88;
      markGeos.push(ribbonGeometry({ x: xc - halfLen, z: bz }, { x: xc + halfLen, z: bz }, 0.44, yOff, 0, 8, white));
    }
  };
  // 北门（一中街 x=1465）与东门（育龙路 z=1551）
  crossEw(1465, 1388, 4.1, 0.09 + 1 * 0.03 + 0.025);
  crossNs(1551, 1528, 4.1, 0.09 + 2 * 0.03 + 0.025);
  // 滨河南路两处（x=1340、x=1465）
  crossEw(1340, 1336, 5.6, 0.09 + 0.025);
  crossEw(1465, 1336, 5.6, 0.09 + 0.025);
}

// ---------------------------------------------------------------------------
// 3. 配套贴图与材质
// ---------------------------------------------------------------------------

function createResidentialTileTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  // 浅灰米色墙面
  ctx.fillStyle = '#ddd8ce';
  ctx.fillRect(0, 0, s, s);
  // 楼层线
  ctx.fillStyle = '#c8c2b6';
  ctx.fillRect(0, 0, s, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, 9, s, 3);
  // 窗框
  ctx.fillStyle = '#f1f3f4';
  ctx.fillRect(21, 22, 86, 74);
  // 玻璃
  const g = ctx.createLinearGradient(0, 27, 0, 91);
  g.addColorStop(0, '#a6c9ea');
  g.addColorStop(0.55, '#4b7fb5');
  g.addColorStop(1, '#2b4c74');
  ctx.fillStyle = g;
  ctx.fillRect(26, 27, 76, 64);
  // 反光
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  ctx.beginPath();
  ctx.moveTo(34, 27);
  ctx.lineTo(52, 27);
  ctx.lineTo(38, 91);
  ctx.lineTo(26, 91);
  ctx.closePath();
  ctx.fill();
  // 窗棂
  ctx.fillStyle = '#e6ebef';
  ctx.fillRect(62, 27, 3, 64);
  ctx.fillRect(26, 56, 76, 2.5);
  // 窗台
  ctx.fillStyle = '#c3bcb0';
  ctx.fillRect(18, 96, 92, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createParkingLotTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(0, 0, W, H);
  // 轻微颗粒
  for (let i = 0; i < 400; i++) {
    const x = (i * 197) % W;
    const y = (i * 89) % H;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }
  // 北侧一排 8 个车位（画布上方 = 场地北侧）
  const stalls = 8;
  const stallD = H * 0.36;
  const sw = W / stalls;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  for (let i = 0; i <= stalls; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.min(W - 2, Math.max(2, i * sw)), 6);
    ctx.lineTo(Math.min(W - 2, Math.max(2, i * sw)), stallD);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, stallD);
  ctx.lineTo(W, stallD);
  ctx.stroke();
  // 通道箭头
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.moveTo(W * 0.46, H * 0.86);
  ctx.lineTo(W * 0.54, H * 0.86);
  ctx.lineTo(W * 0.54, H * 0.72);
  ctx.lineTo(W * 0.6, H * 0.72);
  ctx.lineTo(W * 0.5, H * 0.56);
  ctx.lineTo(W * 0.4, H * 0.72);
  ctx.lineTo(W * 0.46, H * 0.72);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 3 块路牌拼到一张 1536×256 图集：一中街(0~384) / 育龙路(384~768) / 本溪市第一中学·大峪校区(768~1536) */
function createRoadSignAtlas(): THREE.CanvasTexture {
  const W = 1536;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, W, H);

  const panel = (x0: number, x1: number, main: string, sub: string, mainPx: number, subPx: number) => {
    const w = x1 - x0;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2563eb');
    g.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, w, H);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.strokeRect(x0 + 9, 9, w - 18, H - 18);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${mainPx}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;
    ctx.fillText(main, x0 + w / 2, H * 0.4);
    ctx.fillStyle = '#dbeafe';
    ctx.font = `bold ${subPx}px "Microsoft YaHei", Arial, sans-serif`;
    ctx.fillText(sub, x0 + w / 2, H * 0.78);
  };
  panel(0, 384, '一中街', 'YIZHONG ST', 82, 30);
  panel(384, 768, '育龙路', 'YULONG RD', 82, 30);
  panel(768, 1536, '本溪市第一中学 · 大峪校区', 'BENXI NO.1 HIGH SCHOOL · DAYU CAMPUS', 52, 26);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function signPanelGeometry(w: number, h: number, u0: number, u1: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
  uv.needsUpdate = true;
  return g;
}

// ---------------------------------------------------------------------------
// 4. 碰撞：世界 AABB → 二高 frame 局部 AABB 切片
// ---------------------------------------------------------------------------

interface CollectedCollider {
  cx: number;
  cz: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  label?: string;
}

/**
 * 玩家控制器始终用二高 frame 做 worldToLocal 后查询 physics，所以大峪的轴对齐盒在
 * 二高局部坐标里是斜的（ry=0.7235）。这里把世界盒沿长轴切成小段，每段取局部 AABB，
 * 用一串小 AABB 逼近旋转矩形（细墙 4m 一段，楼体 6m 一段），避免直接塞大峪局部坐标把二高校园堵死。
 */
function addWorldBoxColliders(
  physics: WalkPhysics,
  ergaoFrame: CampusFrame,
  cx: number,
  cz: number,
  w: number,
  d: number,
  y0: number,
  y1: number,
  label?: string
): number {
  const alongX = w >= d;
  const long = alongX ? w : d;
  const thin = Math.min(w, d);
  const sliceLen = thin < 1.5 ? 4.0 : 6.0;
  const n = Math.max(1, Math.ceil(long / sliceLen));
  for (let i = 0; i < n; i++) {
    const t0 = -long / 2 + (long * i) / n;
    const t1 = t0 + long / n;
    const corners: Array<[number, number]> = alongX
      ? [
          [cx + t0, cz - d / 2],
          [cx + t1, cz - d / 2],
          [cx + t1, cz + d / 2],
          [cx + t0, cz + d / 2],
        ]
      : [
          [cx - w / 2, cz + t0],
          [cx - w / 2, cz + t1],
          [cx + w / 2, cz + t1],
          [cx + w / 2, cz + t0],
        ];
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const [x, z] of corners) {
      const l = worldToLocal(x, z, ergaoFrame);
      minU = Math.min(minU, l.u);
      maxU = Math.max(maxU, l.u);
      minV = Math.min(minV, l.v);
      maxV = Math.max(maxV, l.v);
    }
    physics.addBoxCollider((minU + maxU) / 2, (minV + maxV) / 2, maxU - minU, maxV - minV, y0, y1, label);
  }
  return n;
}

// ---------------------------------------------------------------------------
// 主入口
// ---------------------------------------------------------------------------

export function buildDayuDistrict(
  scene: THREE.Object3D,
  physics: WalkPhysics | null,
  frame: CampusFrame,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>,
  getHeight: (x: number, z: number) => number
): DayuDistrictResult {
  void getHeight; // 高度由 dayuGroundHeight 给出；主工程师用 createDayuHeightSampler 包装既有采样器即可对齐
  const group = new THREE.Group();
  group.name = 'dayu_district';

  // ---- 材质（共 12 种，≤14）----
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#9aa0a6',
    roughness: 0.92,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: '#586270',
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const markMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    toneMapped: false,
  });
  const parkingMat = new THREE.MeshStandardMaterial({
    map: createParkingLotTexture(),
    roughness: 0.9,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const facadeMat = new THREE.MeshStandardMaterial({ map: createResidentialTileTexture(), roughness: 0.86, metalness: 0.02 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.9, metalness: 0.04 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6f4e37', roughness: 0.95 });
  const crownMat = new THREE.MeshStandardMaterial({ color: '#4c8e50', roughness: 0.88 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.5 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const signMat = new THREE.MeshBasicMaterial({ map: createRoadSignAtlas(), side: THREE.FrontSide });

  // ---- 1. 地形补片 ----
  group.add(buildTerrainPatch());

  // ---- 2. 道路 ----
  const concreteGeos: THREE.BufferGeometry[] = [];
  const asphaltGeos: THREE.BufferGeometry[] = [];
  const markGeos: THREE.BufferGeometry[] = [];
  buildRoads(concreteGeos, asphaltGeos, markGeos);

  // 校门口小广场铺装（北门：一中街南人行道 → 北围墙）
  concreteGeos.push(ribbonGeometry({ x: 1432, z: 1400.15 }, { x: 1498, z: 1400.15 }, 9.3, 0.075, 0, 22));

  const concreteMesh = mergeAll(concreteGeos);
  if (concreteMesh) {
    const m = new THREE.Mesh(concreteMesh, concreteMat);
    m.name = 'dayu_sidewalk_plaza';
    m.receiveShadow = true;
    group.add(m);
  }
  const asphaltMesh = mergeAll(asphaltGeos);
  if (asphaltMesh) {
    const m = new THREE.Mesh(asphaltMesh, asphaltMat);
    m.name = 'dayu_roads_asphalt';
    m.receiveShadow = true;
    group.add(m);
  }
  const markMesh = mergeAll(markGeos);
  if (markMesh) {
    const m = new THREE.Mesh(markMesh, markMat);
    m.name = 'dayu_road_markings';
    m.renderOrder = 1;
    group.add(m);
  }

  // ---- 3. 停车场（一中街北侧、滨河南路南侧之间，8 个车位）----
  {
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(32, 20), parkingMat);
    lot.rotation.x = -Math.PI / 2;
    lot.position.set(1576, dayuGroundHeight(1576, 1362) + 0.09, 1362);
    lot.receiveShadow = true;
    lot.name = 'dayu_parking_lot';
    group.add(lot);
  }

  // ---- 4. 周边居民楼（12 栋，1 mesh/栋，共享 2 材质）----
  const bay = 3.6;
  const floorH = 3.2;
  for (let bi = 0; bi < DISTRICT_BUILDINGS.length; bi++) {
    const b = DISTRICT_BUILDINGS[bi];
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const repU = Math.max(1, Math.round(b.w / bay));
    const repD = Math.max(1, Math.round(b.d / bay));
    const repH = Math.max(1, Math.round(b.h / floorH));
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        let u = uv.getX(i);
        let v = uv.getY(i);
        if (f === 0 || f === 1) {
          u *= repD;
          v *= repH;
        } else if (f === 4 || f === 5) {
          u *= repU;
          v *= repH;
        }
        uv.setXY(i, u, v);
      }
    }
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, [facadeMat, facadeMat, roofMat, roofMat, facadeMat, facadeMat]);
    mesh.position.set(b.x, dayuGroundHeight(b.x, b.z) + b.h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `dayu_residential_${bi}`;
    group.add(mesh);
  }

  // ---- 5. 围墙外绿化带（校园东墙外 + 南墙外，1 mesh）----
  {
    const beltA = new THREE.PlaneGeometry(14, 280);
    beltA.rotateX(-Math.PI / 2);
    beltA.translate(1503, DAYU_GROUND_Y + 0.04, 1545);
    const beltB = new THREE.PlaneGeometry(320, 14);
    beltB.rotateX(-Math.PI / 2);
    beltB.translate(1335, DAYU_GROUND_Y + 0.04, 1693);
    const merged = mergeGeometries([beltA, beltB], false);
    beltA.dispose();
    beltB.dispose();
    if (merged) {
      const m = new THREE.Mesh(merged, crownMat);
      m.name = 'dayu_green_belt';
      m.receiveShadow = true;
      group.add(m);
    }
  }

  // ---- 6. 行道树（28 棵，InstancedMesh：树干 + 树冠）----
  {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 2.8, 6), trunkMat, TREES.length);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.85, 1), crownMat, TREES.length);
    const dummy = new THREE.Object3D();
    TREES.forEach(([x, z, s], i) => {
      const gy = dayuGroundHeight(x, z);
      dummy.rotation.set(0, (i * 1.7) % Math.PI, 0);
      dummy.position.set(x, gy + 1.4 * s, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, gy + 3.5 * s, z);
      dummy.scale.set(s * 1.05, s * 0.95, s * 1.05);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.castShadow = true;
    crowns.castShadow = true;
    trunks.frustumCulled = false;
    crowns.frustumCulled = false;
    trunks.name = 'dayu_tree_trunks';
    crowns.name = 'dayu_tree_crowns';
    group.add(trunks);
    group.add(crowns);
  }

  // ---- 7. 路灯（12 盏，InstancedMesh：灯杆 + 灯球；3 盏带 PointLight）----
  {
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.13, 6.0, 8), postMat, LAMPS.length);
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 10, 8), bulbMat, LAMPS.length);
    const dummy = new THREE.Object3D();
    const lampLights: THREE.PointLight[] = [];
    LAMPS.forEach(([x, z], i) => {
      const gy = dayuGroundHeight(x, z);
      dummy.position.set(x, gy + 3.0, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, gy + 6.15, z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
      if (i === 1 || i === 5 || i === 9) {
        const pl = new THREE.PointLight('#fde68a', 0, 36, 1.4);
        pl.position.set(x, gy + 5.8, z);
        group.add(pl);
        lampLights.push(pl);
      }
    });
    posts.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    posts.castShadow = true;
    posts.frustumCulled = false;
    bulbs.frustumCulled = false;
    posts.name = 'dayu_lamp_posts';
    bulbs.name = 'dayu_lamp_bulbs';
    group.add(posts);
    group.add(bulbs);
    nightCallbacks.push((isNight, isRainy) => {
      bulbMat.color.set(isNight ? '#fef08a' : '#e2e8f0');
      for (const pl of lampLights) pl.intensity = isRainy ? 26 : isNight ? 18 : 0;
    });
  }

  // ---- 8. 路牌（3 块：一中街 / 育龙路 / 本溪市第一中学 · 大峪校区；1 图集材质 + 1 合并灯柱材质）----
  {
    const postGeos: THREE.BufferGeometry[] = [];
    const addPost = (x: number, z: number, h: number) => {
      const g = new THREE.CylinderGeometry(0.07, 0.09, h, 8);
      g.translate(x, dayuGroundHeight(x, z) + h / 2, z);
      postGeos.push(g);
    };
    const addPanel = (w: number, h: number, x: number, y: number, z: number, ry: number, u0: number, u1: number) => {
      const m = new THREE.Mesh(signPanelGeometry(w, h, u0, u1), signMat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.name = 'dayu_road_sign';
      group.add(m);
    };
    // 一中街路牌（一中街北侧，面向南）
    {
      const x = 1338;
      const z = 1379.5;
      const gy = dayuGroundHeight(x, z);
      addPost(x, z, 3.7);
      addPanel(2.1, 1.4, x, gy + 2.9, z + 0.1, 0, 0, 0.25);
    }
    // 育龙路路牌（育龙路东侧，面向西）
    {
      const x = 1541;
      const z = 1428;
      const gy = dayuGroundHeight(x, z);
      addPost(x, z, 3.7);
      addPanel(2.1, 1.4, x - 0.1, gy + 2.9, z, -Math.PI / 2, 0.25, 0.5);
    }
    // 校名路牌（北门西侧广场边，面向北，双柱）
    {
      const x = 1436;
      const z = 1400.2;
      const gy = dayuGroundHeight(x, z);
      addPost(x - 1.9, z, 3.7);
      addPost(x + 1.9, z, 3.7);
      addPanel(4.8, 1.6, x, gy + 2.75, z - 0.1, Math.PI, 0.5, 1.0);
    }
    const postsMesh = mergeAll(postGeos);
    if (postsMesh) {
      const m = new THREE.Mesh(postsMesh, postMat);
      m.castShadow = true;
      m.name = 'dayu_sign_posts';
      group.add(m);
    }
  }

  // ---- 9. 大峪一中校园（campusKit，自身坐标系：原点 world (1175,0,1405)，ry=0）----
  // buildDayuCampus 要求 WalkPhysics，但碰撞体登记的是大峪局部 (u,v)；先用收集代理接住，
  // 再统一换算到二高 frame 局部坐标写入真实 physics（见 addWorldBoxColliders 注释）。
  const collected: CollectedCollider[] = [];
  const proxy = {
    addBoxCollider(cx: number, cz: number, w: number, d: number, y0: number, y1: number, label?: string) {
      collected.push({ cx, cz, w, d, y0, y1, label });
    },
  } as unknown as WalkPhysics;
  const campus = buildDayuCampus(scene, proxy, DAYU_FRAME, nightCallbacks);
  // 校园整体抬到台地高度（campusKit 以本地 y=0 为地面）
  campus.group.position.y = DAYU_GROUND_Y;
  group.add(campus.group);

  // ---- 10. 碰撞体落库 ----
  let colliderCount = 0;
  if (physics) {
    for (const c of collected) {
      const wp = localToWorld(c.cx, c.cz, DAYU_FRAME);
      colliderCount += addWorldBoxColliders(
        physics,
        frame,
        wp.x,
        wp.z,
        c.w,
        c.d,
        DAYU_GROUND_Y + c.y0,
        DAYU_GROUND_Y + c.y1,
        c.label ?? '大峪一中'
      );
    }
    for (const b of DISTRICT_BUILDINGS) {
      colliderCount += addWorldBoxColliders(
        physics,
        frame,
        b.x,
        b.z,
        b.w,
        b.d,
        DAYU_GROUND_Y,
        DAYU_GROUND_Y + b.h,
        '大峪居民楼'
      );
    }
  }

  scene.add(group);

  // ---- 统计 ----
  let meshes = 0;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes++;
  });

  return {
    group,
    groundY: DAYU_GROUND_Y,
    stats: {
      meshes,
      colliders: colliderCount,
      buildings: campus.stats.buildings + DISTRICT_BUILDINGS.length,
    },
  };
}
