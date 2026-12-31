import * as THREE from 'three';

/**
 * v0.15.5 Phase 1 · 场景预算守卫（不改变建模，只做显隐/阴影瘦身）
 *  - pruneShadowCasters: 全场景 castShadow 948 → ≤150（保留主角/载具 + 体量最大的建筑外壳）
 *  - updateRegionCulling: 地下城 B1/B2（678 Mesh/186 阴影）在地面视角整组隐藏，进入地下或地下机位立即恢复
 */
let shadowStats = { before: 0, after: 0 };
export function pruneShadowCasters(scene: THREE.Object3D, budget = 110): { before: number; after: number } {
  scene.updateMatrixWorld(true);
  const all: THREE.Mesh[] = [];
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.castShadow) all.push(m); });
  const before = all.length;
  if (before <= budget) { shadowStats = { before, after: before }; return shadowStats; }
  const mandatory = (m: THREE.Mesh): boolean => {
    let p: THREE.Object3D | null = m;
    while (p) {
      const n = p.name || '';
      if (/player_avatar|bike_|overture|landmark/i.test(n)) return true;
      p = p.parent;
    }
    return false;
  };
  const scored = all.map((m) => {
    const g = m.geometry as THREE.BufferGeometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const bs = g.boundingSphere;
    const ws = new THREE.Vector3(); m.getWorldScale(ws); const s = Math.max(ws.x, ws.y, ws.z);
    const r = (bs ? bs.radius : 1) * s;
    const tris = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 1);
    return { m, must: mandatory(m), score: r * r * Math.sqrt(Math.max(1, tris)) };
  });
  const keep = new Set<THREE.Mesh>();
  for (const it of scored) if (it.must) keep.add(it.m);
  const rest = scored.filter((it) => !it.must).sort((a, b) => b.score - a.score);
  for (const it of rest) { if (keep.size >= budget) break; keep.add(it.m); }
  for (const it of scored) if (!keep.has(it.m)) it.m.castShadow = false;
  let after = 0; scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).castShadow) after++; });
  shadowStats = { before, after };
  return shadowStats;
}

export function getShadowPruneStats(): { before: number; after: number } { return shadowStats; }

let cullStats = { undergroundVisible: true, frameCalls: 0 };
export function updateRegionCulling(scene: THREE.Object3D, camera: THREE.Camera): void {
  cullStats.frameCalls++;
  const ug = scene.getObjectByName('underground_b1_b2');
  if (ug) {
    // 地面/高空一律隐藏地下城；相机下到 B1/B2 或贴近地下楼梯口（y<0.2 且水平在入口区）再显示。
    // 33 机位里的 b1_art_center / b2_canteen / b2_gym 都是 camera.y<-1，会自动显示。
    const show = camera.position.y < -0.8;
    if (ug.visible !== show) ug.visible = show;
    cullStats.undergroundVisible = show;
  }
}
export function getCullStats(): { undergroundVisible: boolean; frameCalls: number } { return cullStats; }
