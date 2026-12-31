import * as THREE from 'three';
import { localToWorld, type CampusFrame } from '../types';
import { createPooledLight } from '../render/lightPool';

/**
 * 大峪连线道路：本溪二高（太子城）东门 → 翠溪路 → 峪溪桥（跨太子河）→ 滨河南路 → 红砖巷 → 华程路 → 一中街 → 大峪一中东北门
 * ----------------------------------------------------------------------------------------------------
 * 坐标口径：全部为世界坐标 (x 东, z 南)，与 chunk 0_0 ENU 一致；起点用 CampusFrame 的东门局部坐标 (125.8,128) 换算，
 * 结果 ≈ (85.3, 1.7)，与调研文档「二高东门 world (85, 2)」吻合。
 *
 * 高程口径：
 *  - 太子城/滨河南路等「贴地段」路面基准 y = max(纵断面, getHeight(x,z)+0.10)，面层再 +0.06，保证永远盖住地形；
 *  - 峪溪桥桥面恒定 y = -4.2（比两侧引道 -4.6 高 0.4m），桥下地形为河道（getHeight 最低 -22）；
 *  - 东岸高架引道 s∈[558,800] 由 -4.6 降到 -11.0 与地形接顺；
 *  - 终点段 s∈[1720,2296] 从 -9.0 爬升到 +17.0（大峪台地地面高），之后 17.0 平路到一中东北门。
 *
 * 行车/骑行高度：本模块不注册 collider（纯视觉 + 高度查询）。主工程师只需把 getHeight 包一层
 *   const getHeight2 = createRoadAwareHeightSampler(getHeight, dayuRoad);
 * 即可让车/人沿路贴地（含桥面、高架引道、爬坡段）；不包时车会掉到桥下地形（-22 / -9）。
 *
 * 约束：只新建本文件；不改 main.ts / hud.ts / 其它 world 文件；不动 taizi_river_cable_bridge.glb。
 */

export interface DayuRoadResult {
  group: THREE.Group;
  /** 折线世界坐标（供主工程师做导航/小地图/传送/相机），12 个关键点，首=二高东门，尾=一中东北门 */
  waypoints: Array<[number, number]>;
  stats: { meshes: number; lengthM: number };
  /** 道路走廊内返回路面基准高程 y（面层 = y + 0.06）；走廊外（横向 > 4.7m）返回 null */
  heightAt: (x: number, z: number) => number | null;
  /** 关键值（供主工程师做传送点、相机、报告核对） */
  key: {
    start: [number, number];
    end: [number, number];
    bridgeStart: [number, number];
    bridgeEnd: [number, number];
    bridgeDeckY: number;
    bridgeApproachY: number;
    climbStartS: number;
    climbEndS: number;
    climbEndPos: [number, number];
    districtEntry: [number, number];
    maxGradePct: number;
    groundYDayu: number;
  };
}

/** 把基础高程采样器包一层：道路走廊内优先返回道路高程（不含 +0.06 面层），其余回退 getHeight */
export function createRoadAwareHeightSampler(
  base: (x: number, z: number) => number,
  road: DayuRoadResult
): (x: number, z: number) => number {
  return (x: number, z: number): number => {
    const r = road.heightAt(x, z);
    return r === null ? base(x, z) : r;
  };
}

type P2 = { x: number; z: number };
interface Sample {
  x: number;
  z: number;
  s: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  /** 路面基准高程（面层 = y + 0.06） */
  y: number;
  /** getHeight(x,z) 原地形 */
  t: number;
  /** 立杆落地高程：贴地段=地形，大峪台地段=路面（台地地面 +17） */
  g: number;
}

// ── 道路几何常量 ─────────────────────────────────────────────────────────────
const ROAD_HALF_W = 4.25; // 路面半宽（总宽 8.5m）
const SURFACE_LIFT = 0.06; // 面层抬高
const CURB_W = 0.3; // 路缘石宽
const CURB_H = 0.15; // 路缘石高
const STEP = 3; // 中心线采样步长 m
const CORNER_R = 10; // 折点圆角半径 m
const BRIDGE_DECK_Y = -2.2; // 峪溪桥桥面 y
const BRIDGE_APPROACH_Y = -2.6; // 桥头两侧引道 y（桥面高 0.4m）
const DAYU_GROUND_Y = 30.7; // 大峪片区台地高（真实 DEM，与 dayuDistrict 约定）
const CLIMB_START_S = 1720; // 爬坡起点弧长
const CLIMB_END_S = 2296; // 爬坡终点弧长（≈ 大峪台地 z=1150 边缘）
const LAMP_SPACING = 45;
const TREE_SPACING = 30;
const PIER_SPACING = 36;
const RAIL_POST_SPACING = 2.4;
const CELL = 24; // heightAt 空间哈希格

/** 二高东门（东临街门）在校园局部坐标里的位置：localToWorld(125.8, 128, frame) ≈ world (85.3, 1.7) */
const EAST_GATE_LOCAL: [number, number] = [125.8, 128];

/** 路牌图集（5 块板：0 起点 / 1 中途 / 2 终点 / 3-4 峪溪桥两端） */
const SIGN_PANELS: Array<{ title: string; sub: string; bg: string }> = [
  { title: '本溪二高 · 太子城', sub: 'Benxi No.2 High School · Taizicheng', bg: '#1d4ed8' },
  { title: '峪溪桥 → 大峪一中', sub: 'Yuxi Bridge → Dayu No.1 Middle School', bg: '#1d4ed8' },
  { title: '本溪市第一中学 · 大峪校区', sub: 'Benxi No.1 Middle School · Dayu Campus', bg: '#1d4ed8' },
  { title: '峪溪桥', sub: 'Yuxi Bridge · 横跨太子河', bg: '#1e40af' },
  { title: '峪溪桥', sub: 'Yuxi Bridge · 横跨太子河', bg: '#1e40af' },
];

function roundPath(pts: P2[], r: number): P2[] {
  const out: P2[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.z - a.z);
    const l2 = Math.hypot(c.x - b.x, c.z - b.z);
    const rr = Math.min(r, l1 * 0.42, l2 * 0.42);
    const p1: P2 = { x: b.x + ((a.x - b.x) * rr) / l1, z: b.z + ((a.z - b.z) * rr) / l1 };
    const p2: P2 = { x: b.x + ((c.x - b.x) * rr) / l2, z: b.z + ((c.z - b.z) * rr) / l2 };
    const n = 6;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const it = 1 - t;
      out.push({
        x: it * it * p1.x + 2 * it * t * b.x + t * t * p2.x,
        z: it * it * p1.z + 2 * it * t * b.z + t * t * p2.z,
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function cumulative(path: P2[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  }
  return cum;
}

function sNearest(path: P2[], cum: number[], target: P2): number {
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].x - target.x, path[i].z - target.z);
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  return cum[bi];
}

/** 小三角形条带拼装器：沿中心线采样点铺 railA→railB 的带状面 */
class StripMesh {
  private pos: number[] = [];
  private idx: number[] = [];
  private uv: number[] = [];

  add(
    samples: Sample[],
    i0: number,
    i1: number,
    railA: (p: Sample) => [number, number],
    railB: (p: Sample) => [number, number]
  ): void {
    if (i1 - i0 < 1) return;
    const base = this.pos.length / 3;
    for (let i = i0; i <= i1; i++) {
      const p = samples[i];
      const [oa, da] = railA(p);
      const [ob, db] = railB(p);
      this.pos.push(p.x + p.nx * oa, p.y + da, p.z + p.nz * oa, p.x + p.nx * ob, p.y + db, p.z + p.nz * ob);
      // 横向按全路宽归一，纵向沿弧长每 4m 一格——供沥青颗粒贴图平铺
      this.uv.push(oa / (ROAD_HALF_W * 2) + 0.5, p.s / 4, ob / (ROAD_HALF_W * 2) + 0.5, p.s / 4);
    }
    const n = i1 - i0 + 1;
    for (let k = 0; k < n - 1; k++) {
      const a = base + k * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      this.idx.push(a, c, b, b, c, d);
    }
  }

  build(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

const rail = (off: number, dy: number) => (): [number, number] => [off, dy];

function runs(samples: Sample[], pred: (p: Sample) => boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i < samples.length; i++) {
    if (pred(samples[i])) {
      if (start < 0) start = i;
    } else {
      if (start >= 0 && i - start >= 2) out.push([start, i - 1]);
      start = -1;
    }
  }
  if (start >= 0 && samples.length - start >= 2) out.push([start, samples.length - 1]);
  return out;
}

function drawSignAtlas(): THREE.CanvasTexture {
  const PW = 512;
  const PH = 192;
  const c = document.createElement('canvas');
  c.width = PW * SIGN_PANELS.length;
  c.height = PH;
  const ctx = c.getContext('2d')!;
  const font = (px: number) => `bold ${px}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;
  SIGN_PANELS.forEach((p, i) => {
    const x0 = i * PW;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x0, 0, PW, PH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(x0 + 10, 10, PW - 20, PH - 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    let size = 58;
    ctx.font = font(size);
    while (size > 26 && ctx.measureText(p.title).width > 436) {
      size -= 2;
      ctx.font = font(size);
    }
    ctx.fillText(p.title, x0 + PW / 2, 76);
    ctx.fillStyle = '#dbeafe';
    size = 28;
    ctx.font = font(size);
    while (size > 15 && ctx.measureText(p.sub).width > 448) {
      size -= 1;
      ctx.font = font(size);
    }
    ctx.fillText(p.sub, x0 + PW / 2, 138);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 颗粒沥青贴图（v0.15）：256×256 无缝灰蓝黑沥青 + 细骨料亮点 + 低频明暗，
 * Mipmap 三线性 + anisotropy=8。用它替代峪溪桥/连线道路的纯色塑料带。
 */
function createAsphaltGrainTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const data = img.data;
  let seed = 0x51a7c0de;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const TAU = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = (x / S) * TAU;
      const b = (y / S) * TAU;
      // 整数频率的正弦叠加 → 纹理左右/上下自动无缝；低频负责修补损耗与油渍深浅
      const coarse = 4.2 * Math.sin(a * 3 + b * 2) + 2.8 * Math.cos(a * 5 - b * 4) + 2.2 * Math.sin(a * 9 + b * 7);
      let lum = 80 + coarse + (rnd() - 0.5) * 26;
      const stone = rnd();
      if (stone < 0.035) {
        const hi = 18 + rnd() * 30; // 浅色碎石骨料
        lum += hi;
      } else if (stone > 0.966) {
        lum -= 14 + rnd() * 12; // 深色小孔/油点
      }
      const o = (y * S + x) * 4;
      data[o] = Math.max(0, Math.min(255, lum * 0.86));
      data[o + 1] = Math.max(0, Math.min(255, lum * 0.94));
      data[o + 2] = Math.max(0, Math.min(255, lum * 1.05));
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function buildDayuRoad(
  scene: THREE.Object3D,
  getHeight: (x: number, z: number) => number,
  frame: CampusFrame,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): DayuRoadResult {
  // ── 1. 路线折线（世界坐标） ────────────────────────────────────────────────
  const gate = localToWorld(EAST_GATE_LOCAL[0], EAST_GATE_LOCAL[1], frame); // ≈ (85.3, 1.7)
  const W: P2[] = [
    { x: gate.x, z: gate.z }, // 0 二高东门
    { x: 210, z: 140 }, // 1 翠溪路
    { x: 231, z: 165 }, // 2
    { x: 267, z: 182 }, // 3 峪溪桥西桥头
    { x: 463, z: 398 }, // 4 峪溪桥东桥头
    { x: 504, z: 445 }, // 5
    { x: 516, z: 444 }, // 6 滨河南路西口
    { x: 1066, z: 317 }, // 7 滨河南路
    { x: 1138, z: 348 }, // 8
    { x: 1366, z: 638 }, // 9 红砖巷
    { x: 1048, z: 1040 }, // 10 华程路
    { x: 1450, z: 1418 }, // 11 大峪一中东北门
  ];

  const path = roundPath(W, CORNER_R);
  const cum = cumulative(path);
  const total = cum[cum.length - 1];
  const S3 = sNearest(path, cum, W[3]);
  const S4 = sNearest(path, cum, W[4]);

  // ── 2. 按 3m 等弧长重采样 ──────────────────────────────────────────────────
  const n = Math.floor(total / STEP);
  const samples: Sample[] = [];
  let seg = 1;
  for (let k = 0; k <= n; k++) {
    const s = k * STEP;
    while (seg < cum.length - 1 && cum[seg] < s) seg++;
    const s0 = cum[seg - 1];
    const s1 = cum[seg];
    const t = Math.min(1, Math.max(0, (s - s0) / Math.max(1e-6, s1 - s0)));
    const a = path[seg - 1];
    const b = path[seg];
    samples.push({
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      s,
      tx: 0,
      tz: 0,
      nx: 0,
      nz: 0,
      y: 0,
      t: 0,
      g: 0,
    });
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    samples[i].tx = dx / l;
    samples[i].tz = dz / l;
    samples[i].nx = -dz / l; // 行进方向右侧（x 东 z 南）
    samples[i].nz = dx / l;
    samples[i].t = getHeight(samples[i].x, samples[i].z);
  }

  // ── 3. 纵断面：分段线性控制点 + 平滑 + 不低于地形 ──────────────────────────
  const PROFILE: Array<[number, number]> = [
    [0, 0],
    [150, 0],
    [190, 0],
    [219, -0.8],
    [S3, BRIDGE_APPROACH_Y],
    [S3 + 4, BRIDGE_APPROACH_Y],
    [S3 + 12, BRIDGE_DECK_Y],
    [S4 - 4, BRIDGE_DECK_Y],
    [S4 + 4, BRIDGE_APPROACH_Y],
    [S4 + 12, BRIDGE_APPROACH_Y],
    [800, -11.0],
    [920, -10.3],
    [1040, -9.7],
    [1100, -9.4],
    [1160, -9.0],
    [1190, -9.2],
    [1250, -9.5],
    [1340, -11.0],
    [1430, -11.0],
    [1520, -9.6],
    [1560, -9.0],
    [CLIMB_START_S, -9.0],
    [CLIMB_END_S, DAYU_GROUND_Y],
    [total + 12, DAYU_GROUND_Y],
  ];
  const profileAt = (s: number): number => {
    if (s <= PROFILE[0][0]) return PROFILE[0][1];
    for (let i = 1; i < PROFILE.length; i++) {
      if (s <= PROFILE[i][0]) {
        const a = PROFILE[i - 1];
        const b = PROFILE[i];
        return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]);
      }
    }
    return PROFILE[PROFILE.length - 1][1];
  };
  let sm = samples.map((p) => profileAt(p.s));
  for (let pass = 0; pass < 2; pass++) {
    const nx = sm.slice();
    for (let i = 1; i < sm.length - 1; i++) nx[i] = 0.25 * sm[i - 1] + 0.5 * sm[i] + 0.25 * sm[i + 1];
    sm = nx;
  }
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    p.y = Math.max(sm[i], p.t + 0.1); // 贴地段永远不低于地形 +0.10（面层 +0.16），避免被地形盖住
    p.g = p.s >= CLIMB_END_S - 4 ? p.y : p.t; // 大峪台地：立杆落在 +17 台地面上
  }
  let maxGrade = 0;
  for (let i = 1; i < samples.length; i++) {
    const g = Math.abs(samples[i].y - samples[i - 1].y) / STEP;
    if (g > maxGrade) maxGrade = g;
  }

  const idxAt = (s: number): number => Math.min(samples.length - 1, Math.max(0, Math.round(s / STEP)));
  /** 按弧长线性插值取中心线上的点（用于路灯/树/路牌/护栏立柱的精确布点） */
  const posAt = (s: number): Sample => {
    const f = Math.min(samples.length - 1, Math.max(0, s / STEP));
    const i = Math.floor(f);
    const j = Math.min(samples.length - 1, i + 1);
    const t = f - i;
    const a = samples[i];
    const b = samples[j];
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      s,
      tx: a.tx,
      tz: a.tz,
      nx: a.nx,
      nz: a.nz,
      y: a.y + (b.y - a.y) * t,
      t: a.t + (b.t - a.t) * t,
      g: a.g + (b.g - a.g) * t,
    };
  };
  const elevated = (p: Sample): boolean => p.s < CLIMB_END_S - 2 && p.y - p.t > 2.2;
  const idxS3 = idxAt(S3);
  const idxS4 = idxAt(S4);

  // ── 4. 材质（共 10 种） ────────────────────────────────────────────────────
  const asphaltTex = createAsphaltGrainTexture();
  const matAsphalt = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    color: '#ffffff',
    bumpMap: asphaltTex,
    bumpScale: 0.035,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const matYellow = new THREE.MeshStandardMaterial({
    color: '#e6b422',
    roughness: 0.7,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
  });
  const matWhite = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.65,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
  });
  const matConcrete = new THREE.MeshStandardMaterial({
    color: '#c4cad3',
    roughness: 0.85,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const matSkirt = new THREE.MeshStandardMaterial({
    color: '#8b9097',
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const matLampPole = new THREE.MeshStandardMaterial({ color: '#2f3a48', roughness: 0.55, metalness: 0.45 });
  const matBulb = new THREE.MeshStandardMaterial({
    color: '#e8e2d4',
    emissive: new THREE.Color('#ffcf8a'),
    emissiveIntensity: 0.05,
    roughness: 0.4,
  });
  const matTrunk = new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.95 });
  const matFoliage = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  const matSign = new THREE.MeshBasicMaterial({ map: drawSignAtlas(), side: THREE.DoubleSide });

  // ── 5. 道路各层（带状面） ──────────────────────────────────────────────────
  const group = new THREE.Group();
  group.name = 'dayu_road';
  const addMesh = (geo: THREE.BufferGeometry | null, mat: THREE.Material, opts: { cast?: boolean; receive?: boolean } = {}) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = opts.receive !== false;
    m.castShadow = Boolean(opts.cast);
    group.add(m);
    return m;
  };

  const n0 = 0;
  const n1 = samples.length - 1;

  // 5.1 沥青路面（宽 8.5m，y+0.06）
  const gRoad = new StripMesh();
  gRoad.add(samples, n0, n1, rail(ROAD_HALF_W, SURFACE_LIFT), rail(-ROAD_HALF_W, SURFACE_LIFT));
  addMesh(gRoad.build(), matAsphalt);

  // 5.2 中线双黄线（两条 0.15m，y+0.08）
  const gYellow = new StripMesh();
  gYellow.add(samples, n0, n1, rail(0.25, SURFACE_LIFT + 0.02), rail(0.1, SURFACE_LIFT + 0.02));
  gYellow.add(samples, n0, n1, rail(-0.1, SURFACE_LIFT + 0.02), rail(-0.25, SURFACE_LIFT + 0.02));
  addMesh(gYellow.build(), matYellow);

  // 5.3 两侧白色边线（0.15m，y+0.08）
  const gEdge = new StripMesh();
  gEdge.add(samples, n0, n1, rail(3.87, SURFACE_LIFT + 0.02), rail(3.72, SURFACE_LIFT + 0.02));
  gEdge.add(samples, n0, n1, rail(-3.72, SURFACE_LIFT + 0.02), rail(-3.87, SURFACE_LIFT + 0.02));
  addMesh(gEdge.build(), matWhite);

  // 5.3b 车道白色虚线（双侧各一道，4.5m 实线 + 4.5m 间隔；桥面同样连续铺设；y=路面 +0.021 防 z-fight）
  {
    const gDash = new StripMesh();
    const dashY = SURFACE_LIFT + 0.022;
    for (const off of [2.05, -2.05]) {
      for (let s = 9; s + 4.5 < total - 6; s += 9) {
        const i0 = idxAt(s);
        const i1 = idxAt(s + 4.5);
        if (i1 <= i0) continue;
        gDash.add(samples, i0, i1, rail(off + 0.075, dashY), rail(off - 0.075, dashY));
      }
    }
    addMesh(gDash.build(), matWhite);
  }

  // 5.4 路缘石：顶面（0.30 宽，+0.21）+ 外立面（+0.21 → -0.20）
  const curbTop = SURFACE_LIFT + CURB_H;
  const gCurb = new StripMesh();
  const curbOuter = ROAD_HALF_W + CURB_W; // 4.55
  gCurb.add(samples, n0, n1, rail(curbOuter, curbTop), rail(ROAD_HALF_W, curbTop));
  gCurb.add(samples, n0, n1, rail(-ROAD_HALF_W, curbTop), rail(-curbOuter, curbTop));
  gCurb.add(samples, n0, n1, rail(curbOuter, curbTop), rail(curbOuter, SURFACE_LIFT - 0.2));
  gCurb.add(samples, n0, n1, rail(-curbOuter, SURFACE_LIFT - 0.2), rail(-curbOuter, curbTop));
  addMesh(gCurb.build(), matConcrete);

  // 5.5 高架/桥段：箱梁侧板（+0.21 → -1.30，两片梁高 1.5m）
  const elevRuns = runs(samples, elevated);
  const gFascia = new StripMesh();
  for (const [a, b] of elevRuns) {
    gFascia.add(samples, a, b, rail(curbOuter, -0.19), rail(curbOuter, -1.3));
    gFascia.add(samples, a, b, rail(-curbOuter, -1.3), rail(-curbOuter, -0.19));
  }
  addMesh(gFascia.build(), matConcrete, { cast: true });

  // 5.6 低路堤：边坡裙（路缘外沿 → 地形，高差 0.15~2.2m）
  const skirtRuns = runs(samples, (p) => p.s < CLIMB_END_S - 2 && p.y - p.t > 0.15 && p.y - p.t <= 2.2);
  const gSkirt = new StripMesh();
  const skirtOut = (p: Sample): number => {
    const h = p.y - p.t;
    return curbOuter + Math.min(2.8, 0.6 + h * 0.95);
  };
  for (const [a, b] of skirtRuns) {
    gSkirt.add(samples, a, b, rail(curbOuter, curbTop), (p) => [skirtOut(p), p.t - 0.3 - p.y]);
    gSkirt.add(samples, a, b, (p) => [-skirtOut(p), p.t - 0.3 - p.y], rail(-curbOuter, curbTop));
  }
  addMesh(gSkirt.build(), matSkirt);

  // 5.7 桥面护栏：立柱（每 2.4m，InstancedMesh）+ 上下横杆（带状面，1.0m 高）
  const postGeo = new THREE.BoxGeometry(0.13, 1.02, 0.13);
  postGeo.translate(0, 0.51, 0);
  const postMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let s = S3 + 0.5; s <= S4 + 0.01; s += RAIL_POST_SPACING) {
    const p = posAt(s);
    for (const side of [1, -1]) {
      dummy.position.set(p.x + p.nx * curbOuter * side, p.y + curbTop, p.z + p.nz * curbOuter * side);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMats.push(dummy.matrix.clone());
    }
  }
  const gRail = new StripMesh();
  for (const dy of [0.21 + 0.97, 0.21 + 0.5]) {
    gRail.add(samples, idxS3, idxS4, rail(curbOuter + 0.08, dy), rail(curbOuter - 0.08, dy));
    gRail.add(samples, idxS3, idxS4, rail(-curbOuter + 0.08, dy), rail(-curbOuter - 0.08, dy));
  }
  addMesh(gRail.build(), matWhite);
  const posts = new THREE.InstancedMesh(postGeo, matWhite, postMats.length);
  postMats.forEach((m, i) => posts.setMatrixAt(i, m));
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  group.add(posts);

  // 5.8 桥墩 + 盖梁（InstancedMesh）：高架段每 36m 一根
  interface Pier {
    x: number;
    z: number;
    y: number;
    t: number;
    ang: number;
  }
  const piers: Pier[] = [];
  let lastPierS = -1e9;
  for (const p of samples) {
    if (!elevated(p) || p.y - p.t <= 1.8) continue;
    if (p.s - lastPierS < PIER_SPACING) continue;
    lastPierS = p.s;
    piers.push({ x: p.x, z: p.z, y: p.y, t: p.t, ang: Math.atan2(-p.nz, p.nx) });
  }
  const colGeo = new THREE.CylinderGeometry(1.0, 1.28, 1, 10);
  colGeo.translate(0, 0.5, 0);
  const capGeo = new THREE.BoxGeometry(8.8, 0.9, 2.2);
  if (piers.length > 0) {
    const cols = new THREE.InstancedMesh(colGeo, matConcrete, piers.length);
    const caps = new THREE.InstancedMesh(capGeo, matConcrete, piers.length);
    piers.forEach((pr, i) => {
      const colH = pr.y - 2.2 - (pr.t - 0.6);
      dummy.position.set(pr.x, pr.t - 0.6, pr.z);
      dummy.rotation.set(0, pr.ang, 0);
      dummy.scale.set(1, Math.max(0.4, colH), 1);
      dummy.updateMatrix();
      cols.setMatrixAt(i, dummy.matrix);
      dummy.position.set(pr.x, pr.y - 1.75, pr.z);
      dummy.rotation.set(0, pr.ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    });
    cols.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    cols.castShadow = true;
    caps.castShadow = true;
    group.add(cols, caps);
  }

  // ── 6. 路灯（每 45m，交替两侧，前 6 盏带 PointLight） ──────────────────────
  const lampSpots: Array<{ x: number; y: number; z: number }> = [];
  for (let s = 22, k = 0; s < total - 15; s += LAMP_SPACING, k++) {
    const p = posAt(s);
    const isElev = p.s < CLIMB_END_S - 2 && p.y - p.t > 2.0;
    const off = isElev ? 4.38 : 5.45;
    const side = k % 2 === 0 ? 1 : -1;
    lampSpots.push({
      x: p.x + p.nx * off * side,
      y: isElev ? p.y + 0.19 : p.g - 0.05,
      z: p.z + p.nz * off * side,
    });
  }
  const lampPoleGeo = new THREE.CylinderGeometry(0.085, 0.13, 6.0, 8);
  lampPoleGeo.translate(0, 3.0, 0);
  const bulbGeo = new THREE.SphereGeometry(0.3, 10, 8);
  const lampPoles = new THREE.InstancedMesh(lampPoleGeo, matLampPole, lampSpots.length);
  const lampBulbs = new THREE.InstancedMesh(bulbGeo, matBulb, lampSpots.length);
  lampSpots.forEach((l, i) => {
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(l.x, l.y + 6.14, l.z);
    dummy.updateMatrix();
    lampBulbs.setMatrixAt(i, dummy.matrix);
  });
  lampPoles.instanceMatrix.needsUpdate = true;
  lampBulbs.instanceMatrix.needsUpdate = true;
  lampPoles.castShadow = true;
  group.add(lampPoles, lampBulbs);
  const lampLights: THREE.PointLight[] = [];
  for (let i = 0; i < Math.min(6, lampSpots.length); i++) {
    const l = lampSpots[i];
    const pl = createPooledLight('#ffd9a0', 0, 36, 2);
    pl.position.set(l.x, l.y + 6.5, l.z);
    group.add(pl);
    lampLights.push(pl);
  }

  // ── 7. 行道树（每 30m，避开桥段/高架/河道，InstancedMesh） ──────────────────
  const treeSpots: Array<{ x: number; y: number; z: number; r: number }> = [];
  let rng = 20261230;
  const rand = (): number => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  for (let s = 18, k = 0; s < total - 20; s += TREE_SPACING, k++) {
    const p = posAt(s);
    if (p.s > S3 - 12 && p.s < S4 + 30) continue; // 桥段/东引道
    if (p.s < CLIMB_END_S - 2 && p.y - p.t > 1.2) continue; // 高架引道
    const side = k % 2 === 0 ? -1 : 1;
    const off = 8.0;
    const tx = p.x + p.nx * off * side;
    const tz = p.z + p.nz * off * side;
    // v0.15 治水：河道/河床里的树一律不种——中心或树穴处地表 ≤ -11.3m（水面 -11.85，外扩余量）都跳过；
    // 河床压低后的走廊内高度 ≤ -13.65m 也会在这里被拦下，杜绝「水里冒树尖」。
    if (p.t <= -11.3) continue;
    const treeGround = getHeight(tx, tz);
    if (treeGround <= -11.3) continue;
    treeSpots.push({
      x: tx,
      y: treeGround - 0.05,
      z: tz,
      r: rand(),
    });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.25, 2.8, 7);
  trunkGeo.translate(0, 1.4, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1.75, 1);
  const trunks = new THREE.InstancedMesh(trunkGeo, matTrunk, treeSpots.length);
  const leaves = new THREE.InstancedMesh(leafGeo, matFoliage, treeSpots.length);
  const leafColors = ['#4c8a45', '#3f7a3c', '#5a9450', '#467f3e'];
  const tmpColor = new THREE.Color();
  treeSpots.forEach((tr, i) => {
    const hv = 0.9 + tr.r * 0.28;
    const sv = 0.85 + ((tr.r * 7.13) % 1) * 0.4;
    dummy.position.set(tr.x, tr.y, tr.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, hv, 1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(tr.x, tr.y + 2.8 * hv + 1.0 * sv, tr.z);
    dummy.rotation.set(0, tr.r * Math.PI * 2, 0);
    dummy.scale.set(sv, sv * 1.12, sv);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    leaves.setColorAt(i, tmpColor.set(leafColors[i % leafColors.length]));
  });
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  trunks.castShadow = true;
  leaves.castShadow = true;
  group.add(trunks, leaves);

  // ── 8. 路牌（5 块：起点/中途/终点 + 峪溪桥两端；1 张图集 1 个牌面 mesh + 5 根柱） ──
  const signs: Array<{ panel: number; s: number; onDeck: boolean }> = [
    { panel: 0, s: 24, onDeck: false },
    { panel: 3, s: S3 + 6, onDeck: true },
    { panel: 4, s: S4 - 6, onDeck: true },
    { panel: 1, s: 840, onDeck: false },
    { panel: 2, s: total - 32, onDeck: false },
  ];
  const signPos: number[] = [];
  const signUv: number[] = [];
  const signIdx: number[] = [];
  const signPoleGeo = new THREE.CylinderGeometry(0.075, 0.095, 4.7, 8);
  signPoleGeo.translate(0, 2.35, 0);
  const HW = 1.9;
  const HH = 0.7;
  signs.forEach((sd) => {
    const p = posAt(sd.s);
    const off = sd.onDeck ? 4.4 : 5.6;
    const baseY = sd.onDeck ? p.y + 0.19 : p.g - 0.05;
    const px = p.x + p.nx * off;
    const pz = p.z + p.nz * off;
    const pole = new THREE.Mesh(signPoleGeo, matConcrete);
    pole.position.set(px, baseY, pz);
    pole.castShadow = true;
    group.add(pole);
    // 牌面朝向：面向来车（-切线）
    const fx = -p.tx;
    const fz = -p.tz;
    const rx = fz;
    const rz = -fx;
    const cy = baseY + 4.05;
    const u0 = sd.panel / SIGN_PANELS.length + 0.002;
    const u1 = (sd.panel + 1) / SIGN_PANELS.length - 0.002;
    const base = signPos.length / 3;
    signPos.push(
      px - rx * HW, cy - HH, pz - rz * HW,
      px + rx * HW, cy - HH, pz + rz * HW,
      px + rx * HW, cy + HH, pz + rz * HW,
      px - rx * HW, cy + HH, pz - rz * HW
    );
    signUv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    signIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const boardGeo = new THREE.BufferGeometry();
  boardGeo.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3));
  boardGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signUv, 2));
  boardGeo.setIndex(signIdx);
  boardGeo.computeVertexNormals();
  const boardMesh = new THREE.Mesh(boardGeo, matSign);
  group.add(boardMesh);

  // ── 9. 夜景回调：灯泡提亮 + 前 6 盏 PointLight + 雨夜路面反光 ──────────────
  nightCallbacks.push((isNight: boolean, isRainy: boolean) => {
    matBulb.emissiveIntensity = isNight ? 2.4 : 0.05;
    matBulb.color.set(isNight ? '#fff1cc' : '#e8e2d4');
    for (const pl of lampLights) pl.intensity = isNight ? 1.3 : 0;
    matAsphalt.roughness = isRainy ? 0.32 : 0.9;
    matAsphalt.metalness = isRainy ? 0.18 : 0.02;
    // 带 map 后 color 是乘色：白天必须 0xffffff 才不把颗粒贴图压黑；夜景/雨夜用冷灰蓝乘暗
    matAsphalt.color.set(isRainy ? '#7f93a8' : isNight ? '#7a8494' : '#ffffff');
  });

  scene.add(group);

  // ── 10. heightAt：空间哈希 + 线段投影 ──────────────────────────────────────
  const grid = new Map<number, number[]>();
  const keyOf = (cx: number, cz: number): number => (cx + 2000) * 8192 + (cz + 2000);
  for (let i = 0; i < samples.length; i++) {
    const k = keyOf(Math.floor(samples[i].x / CELL), Math.floor(samples[i].z / CELL));
    const arr = grid.get(k);
    if (arr) arr.push(i);
    else grid.set(k, [i]);
  }
  const MAX_LAT = ROAD_HALF_W + 0.45;
  const heightAt = (x: number, z: number): number | null => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best = -1;
    let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = grid.get(keyOf(cx + dx, cz + dz));
        if (!arr) continue;
        for (let j = 0; j < arr.length; j++) {
          const p = samples[arr[j]];
          const d = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
          if (d < bestD) {
            bestD = d;
            best = arr[j];
          }
        }
      }
    }
    if (best < 0 || bestD > 36) return null; // 6m 粗筛
    let hit: number | null = null;
    let hitD = Infinity;
    for (const j of [best - 1, best]) {
      if (j < 0 || j + 1 >= samples.length) continue;
      const a = samples[j];
      const b = samples[j + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const l2 = vx * vx + vz * vz;
      if (l2 < 1e-9) continue;
      const t = Math.min(1, Math.max(0, ((x - a.x) * vx + (z - a.z) * vz) / l2));
      const qx = a.x + vx * t;
      const qz = a.z + vz * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < hitD) {
        hitD = d;
        hit = a.y + (b.y - a.y) * t;
      }
    }
    return hit !== null && hitD <= MAX_LAT ? hit : null;
  };

  // ── 11. 统计与返回 ────────────────────────────────────────────────────────
  let meshes = 0;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes++;
  });

  const waypoints: Array<[number, number]> = [
    [gate.x, gate.z],
    [210, 140],
    [231, 165],
    [267, 182],
    [463, 398],
    [504, 445],
    [1066, 317],
    [1138, 348],
    [1366, 638],
    [1048, 1040],
    [1165, 1150],
    [1450, 1418],
  ];

  return {
    group,
    waypoints,
    stats: { meshes, lengthM: Math.round(total) },
    heightAt,
    key: {
      start: [gate.x, gate.z],
      end: [1450, 1418],
      bridgeStart: [267, 182],
      bridgeEnd: [463, 398],
      bridgeDeckY: BRIDGE_DECK_Y,
      bridgeApproachY: BRIDGE_APPROACH_Y,
      climbStartS: CLIMB_START_S,
      climbEndS: CLIMB_END_S,
      climbEndPos: [samples[idxAt(CLIMB_END_S)].x, samples[idxAt(CLIMB_END_S)].z],
      districtEntry: [1165, 1150],
      maxGradePct: Math.round(maxGrade * 1000) / 10,
      groundYDayu: DAYU_GROUND_Y,
    },
  };
}
