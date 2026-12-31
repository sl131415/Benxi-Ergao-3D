import * as THREE from 'three';

/**
 * 全场景点光源池（v0.15.5 Phase 1 · 性能斩首）
 * ------------------------------------------------------------------------------------
 * Three.js 前向渲染把场景里的 PointLight 数量编进每个材质的 #define NUM_POINT_LIGHTS。
 * 旧版 104 盏（哪怕白天 intensity=0）→ 73 个 shader program 在 D3D11 HLSL 下同步编译 68 秒。
 *
 * 方案：业务代码继续写 `createPooledLight(color,intensity,distance,decay)` 并把它当普通灯加到 group / 数组里，
 * 但它只是一个带灯位属性的 Object3D（instance.isLight=false，渲染器不收集、不参与着色器变体）。
 * 真正进入 scene 的物理 THREE.PointLight 只有固定 6 盏（≤8 红线），每帧从生效的虚拟灯位里取离玩家最近的
 * 最多 6 盏绑定过去；其余槽 intensity=0。这样 shader 里 NUM_POINT_LIGHTS 恒为 6（Pingshan 独立页为 1 也 ≤8）。
 */
type VirtualLight = THREE.PointLight & { __pooled?: boolean };

class PooledLight extends THREE.PointLight {
  public readonly isPooledVirtualLight = true;
  constructor(color: THREE.ColorRepresentation = 0xffffff, intensity = 1, distance = 0, decay = 2) {
    super(color, intensity, distance, decay);
    // 关键：不走 WebGLRenderer 的灯光收集（Light.isLight=true 会被收集进 lights state）
    (this as unknown as { isLight: boolean }).isLight = false;
    (this as unknown as { isPointLight: boolean }).isPointLight = false;
    (this as VirtualLight).__pooled = true;
    virtualLights.add(this as VirtualLight);
  }
}

const virtualLights = new Set<VirtualLight>();
let physicalLights: THREE.PointLight[] = [];
let installed = false;
let activeCount = 0;
let lastUpdateMs = 0;
const tmpPos = new THREE.Vector3();
let lastUpdateAt = 0;
let lastPlayer = new THREE.Vector3(1e9, 1e9, 1e9);

/** 业务代码用它取代 `new THREE.PointLight(...)`；返回值可当普通 PointLight 用（color/intensity/distance/decay/position 均可写） */
export function createPooledLight(color: THREE.ColorRepresentation = 0xffffff, intensity = 1, distance = 0, decay = 2): THREE.PointLight {
  return new PooledLight(color, intensity, distance, decay) as unknown as THREE.PointLight;
}

/** 在场景里创建固定数量的『真』PointLight（默认 6；平山独立页传 size:1） */
export function installLightPool(scene: THREE.Object3D, opts: { size?: number } = {}): number {
  if (installed) return physicalLights.length;
  const size = Math.max(1, Math.min(6, Math.floor(opts.size ?? 6)));
  for (let i = 0; i < size; i++) {
    const p = new THREE.PointLight(0xffffff, 0, 30, 2);
    p.name = `light_pool_slot_${i}`;
    p.castShadow = false;
    p.intensity = 0;
    p.visible = true;
    scene.add(p);
    physicalLights.push(p);
  }
  installed = true;
  return size;
}

/**
 * 每帧调用：取生效（intensity>0 且已挂在场景中）且作用半径覆盖玩家的虚拟灯，最近的最多 N 盏绑定到物理池。
 * 节流：距上次更新不足 120ms 且玩家位移 <1.5m 时直接复用上一帧绑定。
 */
export function updateLightPool(playerPos: THREE.Vector3, force = false): void {
  if (!installed) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const moved = lastPlayer.distanceToSquared(playerPos);
  if (!force && now - lastUpdateAt < 120 && moved < 2.25) return;
  lastUpdateAt = now; lastPlayer.copy(playerPos);
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const list: Array<{ v: VirtualLight; x: number; y: number; z: number; d2: number }> = [];
  virtualLights.forEach((v) => {
    if (!v.parent || v.visible === false) return;
    const inten = v.intensity;
    if (!(inten > 0.015)) return;
    v.getWorldPosition(tmpPos);
    const dx = tmpPos.x - playerPos.x, dy = tmpPos.y - playerPos.y, dz = tmpPos.z - playerPos.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const reach = (v.distance > 0 ? v.distance : 24) + 8;
    if (d2 > reach * reach) return;
    list.push({ v, x: tmpPos.x, y: tmpPos.y, z: tmpPos.z, d2 });
  });
  list.sort((a, b) => a.d2 - b.d2);
  for (let i = 0; i < physicalLights.length; i++) {
    const p = physicalLights[i];
    const hit = list[i];
    if (hit) {
      const v = hit.v;
      p.position.set(hit.x, hit.y, hit.z);
      p.color.copy(v.color);
      p.intensity = v.intensity;
      p.distance = v.distance;
      p.decay = v.decay;
      p.visible = true;
    } else {
      p.intensity = 0;
    }
  }
  activeCount = Math.min(list.length, physicalLights.length);
  lastUpdateMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
}

export function getLightPoolStats(): { installed: boolean; physical: number; virtual: number; active: number; lastUpdateMs: number } {
  return { installed, physical: physicalLights.length, virtual: virtualLights.size, active: activeCount, lastUpdateMs };
}
