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
    const pMinY = y + 0.38;
    const pMaxY = y + 1.68;
    for (const c of this.colliders) {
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
    const allowGround = currentY > -1.2 && !this.isInGroundHole(u, v);
    if (allowGround && terrainGroundY <= maxStep && terrainGroundY > best) {
      best = terrainGroundY;
    }

    // Safety net: never fall infinitely into void
    if (best < -12) {
      return currentY < -5.8 ? -8.0 : currentY < -2.0 ? -4.0 : terrainGroundY;
    }
    return best;
  }
}

export function getFloorBadgeLabel(y: number, localU?: number, localV?: number): string {
  if (y < -6.0) return 'B2 地下食堂';
  if (y < -1.8) return 'B1 艺术中心';
  if (y < 2.2) {
    if (localU !== undefined && localV !== undefined) {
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
