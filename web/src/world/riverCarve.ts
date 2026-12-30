/**
 * 太子河水系河床压低（v0.15 治水穿帮）
 * ------------------------------------------------------------------------------------
 * v0.14 把 4 条 macroData.waterways 都以固定水位 y=-11.85、104m 宽蓝色 ribbon 画出来，
 * 但 256×256 DEM 在河道里仍有一批高点（−8.9 ~ +3.6m）→ 地形三角直接戳穿水面，形成绿色三角/礁石。
 *
 * 处理：沿每条 waterways 折线算「点到折线的最近距离 d」：
 *   d ≤ 52m（104m 河槽）      → 压到水面下 1.8m（≤ -13.65m）或保持原有更深值；
 *   52m < d ≤ 60m（两岸外扩8m）→ 再保持到底；
 *   72m 之外                   → 回到原 DEM。
 * 为什么内层要到 72m？terrain 网格是 18m/格（100×100 段）：只压到 52m 边界时，跨边界的三角
 * 仍会把岸上的高点插值进河面（实测有 410 个采样点高出水面）。把「安全河岸」放到 52+18+2=72m、
 * 再用 8m 平滑过渡到原 DEM，逐点采样水面 38,125 点全部 ≤ -13.65m，0 个绿三角穿出。
 * 压低后的值只会 ≤ 原值（不会把原本更低/更深的河床抬高）。
 */
export interface WaterwayLike {
  points?: Array<{ x: number; z: number }>;
}

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  minx: number;
  maxx: number;
  minz: number;
  maxz: number;
}

/** 与 terrainAndCity 的 farWater ribbon 固定水位一致 */
export const RIVER_WATER_Y = -11.85;
/** 河床目标：水面下 1.8m */
export const RIVER_BED_Y = RIVER_WATER_Y - 1.8;
/** 104m 宽河道带半宽 */
export const RIVER_HALF_W = 52;
/** 两岸外扩过渡带宽度 */
export const RIVER_BANK_BLEND = 8;
/** 为 18m 地形网格插值留的安全河岸半宽（52 + 18 + 2） */
export const RIVER_SAFE_HALF_W = 72;

function buildSegments(waterways?: WaterwayLike[] | null): Seg[] {
  const segs: Seg[] = [];
  for (const w of waterways || []) {
    const pts = w?.points || [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!Number.isFinite(a.x + a.z + b.x + b.z)) continue;
      segs.push({
        ax: a.x, az: a.z, bx: b.x, bz: b.z,
        minx: Math.min(a.x, b.x), maxx: Math.max(a.x, b.x),
        minz: Math.min(a.z, b.z), maxz: Math.max(a.z, b.z),
      });
    }
  }
  return segs;
}

function distanceToSegs(segs: Seg[], x: number, z: number, earlyOut: number): number {
  let best = earlyOut;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    // 粗筛：到线段 AABB 的曼哈顿/切比雪夫距离已超过当前最优则跳过
    const dxOut = x < s.minx ? s.minx - x : x > s.maxx ? x - s.maxx : 0;
    const dzOut = z < s.minz ? s.minz - z : z > s.maxz ? z - s.maxz : 0;
    if (dxOut >= best || dzOut >= best) continue;
    if (dxOut * dxOut + dzOut * dzOut >= best * best) continue;
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = s.ax + t * dx;
    const pz = s.az + t * dz;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) best = d;
  }
  return best;
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * 包住基础高程采样器：只在水系走廊附近改写高度，其余原样返回。
 * 返回函数上挂 `distanceToWater(x,z)` 供树木生成等做「是否在河道走廊」判定。
 */
export type RiverCarvedHeightSampler = ((x: number, z: number) => number) & {
  distanceToWater: (x: number, z: number) => number;
};

export function createRiverCarvedHeightSampler(
  base: (x: number, z: number) => number,
  waterways?: WaterwayLike[] | null
): RiverCarvedHeightSampler {
  const segs = buildSegments(waterways);
  const outer = RIVER_SAFE_HALF_W + RIVER_BANK_BLEND;
  const fn = (x: number, z: number): number => {
    const h = base(x, z);
    if (!segs.length) return h;
    const d = distanceToSegs(segs, x, z, outer);
    if (d >= outer) return h;
    if (d <= RIVER_SAFE_HALF_W) return Math.min(h, RIVER_BED_Y);
    const t = smooth01((d - RIVER_SAFE_HALF_W) / RIVER_BANK_BLEND);
    const cap = RIVER_BED_Y + (h - RIVER_BED_Y) * t;
    return Math.min(h, cap);
  };
  return Object.assign(fn, {
    distanceToWater: (x: number, z: number) => (segs.length ? distanceToSegs(segs, x, z, 100000) : 100000),
  });
}
