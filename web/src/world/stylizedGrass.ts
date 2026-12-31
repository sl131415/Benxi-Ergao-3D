import * as THREE from 'three';
import type { CampusFrame } from '../types';
import { localToWorld, worldToLocal } from '../types';

/**
 * Stylized Genshin-like swaying anime grass tufts rendered in 1 SINGLE draw call via InstancedMesh!
 * Placed around campus green edges, trees, and nearby slopes without invading running track/courts.
 */
export function buildStylizedGrass(
  scene: THREE.Scene,
  frame: CampusFrame,
  getHeight: (x: number, z: number) => number
) {
  const tuftGeo = new THREE.ConeGeometry(0.16, 0.72, 3, 1);
  tuftGeo.translate(0, 0.36, 0);

  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.MeshToonMaterial({
    color: '#5ec454',
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\nvarying float vTip;\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vTip = clamp(position.y / 0.72, 0.0, 1.0);
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 2.1 + wp.x * 0.19 + wp.z * 0.14) * 0.22 * vTip * vTip;
          transformed.x += sway;
          transformed.z += cos(uTime * 1.6 + wp.x * 0.15) * 0.11 * vTip * vTip;
          `
        );
    shader.fragmentShader =
      `varying float vTip;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec3 rootCol = vec3(0.18, 0.42, 0.19);
        vec3 tipCol  = vec3(0.56, 0.84, 0.34);
        diffuseColor.rgb = mix(rootCol, tipCol, vTip);
        `
      );
  };

  const count = 2600;
  const inst = new THREE.InstancedMesh(tuftGeo, mat, count);
  inst.receiveShadow = false;
  inst.castShadow = false;

  const dummy = new THREE.Object3D();
  let placed = 0;
  const seed = (i: number) => {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  for (let i = 0; i < count * 3 && placed < count; i++) {
    let x = 0;
    let z = 0;
    if (placed < 800) {
      // Campus perimeter green belts (strictly outside running track & buildings)
      const u = seed(i) * 134 - 3;
      const v = seed(i + 19) * 134 - 3;
      if (u > 5 && u < 72 && v > 5 && v < 119) continue; // skip sports track
      if (u > 72 && u < 126 && v > 4 && v < 118) continue; // skip E-building
      const wp = localToWorld(u, v, frame);
      x = wp.x;
      z = wp.z;
    } else {
      // Surrounding scenic valley meadow ring (r: 140m ~ 620m)
      const ang = seed(i) * Math.PI * 2;
      const r = 145 + seed(i + 47) * 460;
      x = Math.cos(ang) * r;
      z = Math.sin(ang) * r;
    }

    // v0.15 治水：河床/水面以下（地面采样 ≤ -11.3m）不长草——旧逻辑 max(0.08,h) 会把草尖强行抬到水面上，
    // 是河面里仍能看见「绿色小尖刺」的来源；河床压低后这里直接跳过（世界范围 2600 株少几十株，仍 1 DrawCall）。
    // v0.17.0：东临街真校门广场/人行道/黄网格/石墩区禁草（原尖刺草穿过路面与门槛）
    const lp = worldToLocal(x, z, frame);
    if (lp.u >= 122 && lp.u <= 162 && lp.v >= 50 && lp.v <= 86) continue;
    const groundY = getHeight(x, z);
    if (groundY <= -11.3) continue;
    const y = Math.max(0.08, groundY);
    dummy.position.set(x, y, z);
    const sc = 0.75 + seed(i + 71) * 0.95;
    dummy.scale.set(sc, sc * (0.85 + seed(i + 99) * 0.6), sc);
    dummy.rotation.y = seed(i + 13) * Math.PI * 2;
    dummy.updateMatrix();
    inst.setMatrixAt(placed, dummy.matrix);
    placed++;
  }

  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);

  return {
    mesh: inst,
    update: (elapsed: number) => {
      uniforms.uTime.value = elapsed;
    },
  };
}
