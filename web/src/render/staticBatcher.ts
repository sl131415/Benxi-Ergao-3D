import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * v0.15.5 Phase 1 · 静态小件合批（运行时，不改造模逻辑）
 * 将 root 子树里「材质相同、无动画、非 InstancedMesh」的静态 Mesh 烘焙世界变换后合并为单个 BufferGeometry。
 * 带 userData.dynamic=true 的子树（吊扇、可交互教室门）原样保留，不参与合批。
 * 返回合批前后 Mesh 数，用于验收门禁。
 */
export interface BatchResult { before: number; after: number; merged: number; buckets: number; skippedDynamic: number; }

export function batchStaticMeshes(root: THREE.Object3D, opts: { castShadow?: boolean; receiveShadow?: boolean; keepVertexColors?: boolean } = {}): BatchResult {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const dynamicRoots = new Set<THREE.Object3D>();
  root.traverse((o) => { if (o.userData && (o as unknown as { userData: { dynamic?: boolean } }).userData.dynamic) dynamicRoots.add(o); });
  const isDynamic = (o: THREE.Object3D): boolean => {
    let p: THREE.Object3D | null = o;
    while (p && p !== root) { if (dynamicRoots.has(p)) return true; p = p.parent; }
    return false;
  };
  let before = 0;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) before++; });

  interface Bucket { mat: THREE.Material; geos: THREE.BufferGeometry[]; src: THREE.Mesh[]; cast: boolean; receive: boolean; order: number; }
  const buckets = new Map<string, Bucket>();
  const consumed: THREE.Mesh[] = [];
  let skippedDynamic = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m as THREE.InstancedMesh).isInstancedMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    if (isDynamic(m)) { skippedDynamic++; return; }
    if (Array.isArray(m.material)) return;
    if (m.children.length > 0) return;
    const g = m.geometry as THREE.BufferGeometry | undefined;
    if (!g || !g.attributes.position || !g.attributes.normal) return;
    const mat = m.material as THREE.Material;
    if (!mat || (mat as THREE.Material & { isShaderMaterial?: boolean }).isShaderMaterial) return;
    const keys = Object.keys(g.attributes).filter((k) => ['position', 'normal', 'uv', 'color'].includes(k)).sort();
    if (!opts.keepVertexColors && keys.includes('color') && !(mat as THREE.Material & { vertexColors?: boolean }).vertexColors) {
      keys.splice(keys.indexOf('color'), 1);
    }
    const key = mat.uuid + '|' + keys.join(',') + '|' + (g.morphAttributes && Object.keys(g.morphAttributes).length ? 'morph' : '');
    let b = buckets.get(key);
    if (!b) { b = { mat, geos: [], src: [], cast: false, receive: false, order: m.renderOrder }; buckets.set(key, b); }
    let ng: THREE.BufferGeometry;
    try { ng = g.index ? g.toNonIndexed() : g.clone(); } catch { return; }
    for (const k of Object.keys(ng.attributes)) if (!keys.includes(k)) ng.deleteAttribute(k);
    ng.morphAttributes = {};
    const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    ng.applyMatrix4(rel);
    b.geos.push(ng); b.src.push(m); b.cast = b.cast || m.castShadow; b.receive = b.receive || m.receiveShadow;
    consumed.push(m);
  });

  let mergedCount = 0; let bucketAdded = 0;
  for (const [, b] of buckets) {
    if (b.geos.length < 2) { for (const g of b.geos) g.dispose(); continue; }
    let mergedGeo: THREE.BufferGeometry | null = null;
    try { mergedGeo = mergeGeometries(b.geos, false); } catch { mergedGeo = null; }
    if (!mergedGeo) { for (const g of b.geos) g.dispose(); continue; }
    mergedGeo.computeBoundingSphere(); mergedGeo.computeBoundingBox();
    const mesh = new THREE.Mesh(mergedGeo, b.mat);
    mesh.name = `static_batch_${bucketAdded}_${b.mat.name || 'mat'}`;
    mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : b.cast;
    mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : b.receive;
    mesh.renderOrder = b.order;
    mesh.frustumCulled = true;
    root.add(mesh);
    bucketAdded++;
    for (const g of b.geos) g.dispose();
    // 只有成功合并的桶才移除它自己的源 Mesh（同材质不同属性组合的桶互不影响）
    for (const m of b.src) { if (m.parent) { m.parent.remove(m); mergedCount++; } }
  }
  let after = 0; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) after++; });
  return { before, after, merged: mergedCount, buckets: bucketAdded, skippedDynamic };
}
