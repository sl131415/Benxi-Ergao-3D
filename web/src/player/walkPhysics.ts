export interface Collider3D {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  minY: number;
  maxY: number;
  label?: string;
}

export type WalkSurface =
  | { kind: 'flat'; minU: number; maxU: number; minV: number; maxV: number; y: number }
  | {
      kind: 'ramp';
      minU: number;
      maxU: number;
      minV: number;
      maxV: number;
      axis: 'u' | 'v';
      yStart: number;
      yEnd: number;
    };

export interface GroundHole {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

/**
 * True 3D Multi-Floor Walk Physics for Benxi3D V4.0:
 * Supports -2F Canteen (-8.0m) <-> -1F Art Center (-4.0m) <-> 1F Ground (0.16m) <-> 2F..5F (3.8..15.2m) <-> Roof (19.0m).
 */
export class WalkPhysics {
  public colliders: Collider3D[] = [];
  public surfaces: WalkSurface[] = [];
  public groundHoles: GroundHole[] = [];
  /** v0.15.5 Phase 1：20m×20m 空间哈希（isBlocked 由 O(N) 线性扫描降为 O(邻格)） */
  private static readonly CELL = 20;
  private readonly cellMap = new Map<number, Collider3D[]>();
  private gridCount = -1;
  private static cellKey(cx: number, cz: number): number { return (cx + 2048) * 8192 + (cz + 2048); }
  private rebuildGrid(): void {
    this.cellMap.clear();
    const C = WalkPhysics.CELL;
    for (const c of this.colliders) {
      const x0 = Math.floor((c.minU - 1) / C), x1 = Math.floor((c.maxU + 1) / C);
      const z0 = Math.floor((c.minV - 1) / C), z1 = Math.floor((c.maxV + 1) / C);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = WalkPhysics.cellKey(x, z);
        const arr = this.cellMap.get(k); if (arr) arr.push(c); else this.cellMap.set(k, [c]);
      }
    }
    this.gridCount = this.colliders.length;
  }

  public addBoxCollider(cx: number, cz: number, w: number, d: number, minY: number, maxY: number, label?: string) {
    this.colliders.push({
      minU: cx - w / 2,
      maxU: cx + w / 2,
      minV: cz - d / 2,
      maxV: cz + d / 2,
      minY,
      maxY,
      label,
    });
  }

  public addFlatSurface(minU: number, maxU: number, minV: number, maxV: number, y: number) {
    this.surfaces.push({ kind: 'flat', minU, maxU, minV, maxV, y });
  }

  public addRamp(
    minU: number,
    maxU: number,
    minV: number,
    maxV: number,
    axis: 'u' | 'v',
    yStart: number,
    yEnd: number
  ) {
    this.surfaces.push({ kind: 'ramp', minU, maxU, minV, maxV, axis, yStart, yEnd });
  }

  public addGroundHole(minU: number, maxU: number, minV: number, maxV: number) {
    this.groundHoles.push({ minU, maxU, minV, maxV });
  }

  public isBlocked(u: number, v: number, y: number, pad = 0.34): boolean {
    if (this.gridCount !== this.colliders.length) this.rebuildGrid();
    const pMinY = y + 0.38;
    const pMaxY = y + 1.68;
    void pad;
    const C = WalkPhysics.CELL;
    const bucket = this.cellMap.get(WalkPhysics.cellKey(Math.floor(u / C), Math.floor(v / C)));
    if (!bucket) return false;
    for (const c of bucket) {
      if (pMaxY <= c.minY || pMinY >= c.maxY) continue;
      if (u > c.minU - pad && u < c.maxU + pad && v > c.minV - pad && v < c.maxV + pad) {
        return true;
      }
    }
    return false;
  }

  public isInGroundHole(u: number, v: number): boolean {
    for (const h of this.groundHoles) {
      if (u >= h.minU && u <= h.maxU && v >= h.minV && v <= h.maxV) return true;
    }
    return false;
  }

  /**
   * Returns highest walkable floor/ramp surface reachable from player's current elevation.
   * Respects underground stairwells (ground holes) and multi-story floor separation!
   */
  /** 二高地下城（B1 艺术中心 / B2 地下食堂）平面边界；室外滨河/枫叶广场低海拔不属于地下城 */
  public isUndergroundFootprint(u: number, v: number): boolean {
    return u >= -4 && u <= 128 && v >= 12 && v <= 138;
  }

  public resolveSurfaceHeight(u: number, v: number, currentY: number, terrainGroundY: number): number {
    let best = -999;
    const maxStep = currentY + 1.35;

    for (const s of this.surfaces) {
      if (u < s.minU || u > s.maxU || v < s.minV || v > s.maxV) continue;
      let sy = 0;
      if (s.kind === 'flat') {
        sy = s.y;
      } else {
        const t =
          s.axis === 'u'
            ? (u - s.minU) / Math.max(0.001, s.maxU - s.minU)
            : (v - s.minV) / Math.max(0.001, s.maxV - s.minV);
        sy = s.yStart + (s.yEnd - s.yStart) * Math.min(1, Math.max(0, t));
      }
      if (sy <= maxStep && sy > best) {
        best = sy;
      }
    }

    // Outside ground holes & above underground ceiling, terrain/ground supports the player
    const inUnder = this.isUndergroundFootprint(u, v);
    // 室外（即便 y=-15 的滨河/枫叶广场）地形始终可承接；只有地下城平面内、且人在 -1.2m 以下才交给楼层 surfaces。
    const allowGround = !this.isInGroundHole(u, v) && !(inUnder && currentY < -1.2);
    if (allowGround && terrainGroundY <= maxStep && terrainGroundY > best) {
      best = terrainGroundY;
    }

    // Safety net: never fall infinitely into void
    if (best < -12) {
      if (inUnder) return currentY < -5.8 ? -8.0 : currentY < -2.0 ? -4.0 : terrainGroundY;
      return terrainGroundY;
    }
    return best;
  }
}

export function getFloorBadgeLabel(y: number, localU?: number, localV?: number): string {
  const inUnder = localU !== undefined && localV !== undefined && localU >= -4 && localU <= 128 && localV >= 12 && localV <= 138;
  if (inUnder && y < -6.0) return 'B2 地下食堂';
  if (inUnder && y < -1.8) return 'B1 艺术中心';
  if (y < 2.2) {
    if (localU !== undefined && localV !== undefined) {
      // 室外低海拔片区（滨河/枫叶广场 DEM 本身 −8…−15m）绝不显示地下食堂/艺术中心
      if (localU < -380) return '太子河滨河 · 枫叶广场';
      if (localU < -150) return '太子城滨河片区';
      if (localU >= 153 && localU <= 176 && localV >= -25 && localV <= 145) return '校外商业街';
      if (localU > 176 || localU < -8 || localV > 158 || localV < -8) return '富虹太子城社区';
      if (localU > 126 || localV > 141 || localU < 0 || localV < 0) return '太子城街道';
      if (localU >= 74) return '1F 教学楼';
    }
    return '1F 地面操场';
  }
  if (y < 6.0) return '2F 教学楼';
  if (y < 9.8) return '3F 教学楼';
  if (y < 13.6) return '4F 教学楼';
  if (y < 17.5) return '5F 教学楼';
  return 'RF 屋顶天台';
}
