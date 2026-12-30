import * as THREE from 'three';

/**
 * 载具底部零点校准（v0.15 清穿帮）
 * ------------------------------------------------------------------------------------
 * Blender 导出的载具 glb 原点未必严格落在轮胎接地面：有的轮胎最低点在 y<0，有的整体悬空几毫米。
 * 载具入场景前用 THREE.Box3().setFromObject(model) 实测世界包围盒，把模型整体沿 Y 平移 -box.min.y，
 * 让「最低点（轮胎底面）」精确落在父级的 y=0 平面。外层骑行逻辑再把父级放在路面/地面高度上。
 *
 * 注意：只对「以原点为地面参考」的载具/玩家模型调用；world manifest 里已经给了 position 的
 * 静态摆件不能调用（否则会把它们的坐标归零）。
 */
export interface GroundAlignResult {
  /** 实际施加的竖直平移量（正=向上抬，负=向下压） */
  lift: number;
  /** 校准前包围盒最低点 y */
  beforeMinY: number;
  /** 校准前包围盒最高点 y */
  beforeMaxY: number;
}

export function groundAlignModel(root: THREE.Object3D): GroundAlignResult {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const beforeMinY = box.min.y;
  const beforeMaxY = box.max.y;
  if (!Number.isFinite(beforeMinY) || !Number.isFinite(beforeMaxY)) {
    return { lift: 0, beforeMinY: 0, beforeMaxY: 0 };
  }
  const lift = -beforeMinY;
  if (Math.abs(lift) > 1e-6) {
    root.position.y += lift;
    root.updateMatrixWorld(true);
  }
  return { lift, beforeMinY, beforeMaxY };
}

/** 校准后的世界包围盒底边，应等于父级原点高度；验收脚本/调试 API 可读 */
export function modelBottomY(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root).min.y;
}
