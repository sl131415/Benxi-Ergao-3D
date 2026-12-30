import * as THREE from 'three';

/**
 * 太子河水面材质（v0.15 治水升级）
 * ------------------------------------------------------------------------------------
 * 旧版：toonMat('#0ea5e9', opacity .8) 纯色塑料片。
 * 新版：MeshStandardMaterial + 程序生成的可平铺切线空间法线贴图（多组方向波叠加），
 *      roughness 0.14 / metalness 0.28 / envMapIntensity 1.35 → 蓝青色清透水面；
 *      UV 沿河道方向按米数展开，每帧滚动 normalMap.offset 产生缓慢流动的波纹高光。
 * 全部程序化、零外部图片，几十 KB 内存。
 */
export interface RiverWaterSurface {
  material: THREE.MeshStandardMaterial;
  normalTexture: THREE.DataTexture;
  /** 每帧调用（传秒）——只改 texture.offset，零 per-pixel CPU 成本 */
  update: (elapsed: number) => void;
}

export function createRiverWaterSurface(): RiverWaterSurface {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  // 多组整数波数正弦让图案在 256px 处自然无缝平铺；参数是「每像素弧度」便于解析求导
  const waves: Array<{ kx: number; ky: number; amp: number; ph: number }> = [
    { kx: 2 * Math.PI * 2 / S, ky: 2 * Math.PI * 1 / S, amp: 0.50, ph: 0.2 },
    { kx: -2 * Math.PI * 3 / S, ky: 2 * Math.PI * 2 / S, amp: 0.32, ph: 1.4 },
    { kx: 2 * Math.PI * 5 / S, ky: 2 * Math.PI * -3 / S, amp: 0.18, ph: 2.3 },
    { kx: 2 * Math.PI * 7 / S, ky: 2 * Math.PI * 4 / S, amp: 0.11, ph: 0.8 },
    { kx: 2 * Math.PI * 1 / S, ky: 2 * Math.PI * -5 / S, amp: 0.22, ph: 2.9 },
    { kx: 2 * Math.PI * -6 / S, ky: 2 * Math.PI * -2 / S, amp: 0.12, ph: 1.1 },
  ];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const c = Math.cos(w.kx * x + w.ky * y + w.ph) * w.amp;
        dx += c * w.kx;
        dy += c * w.ky;
      }
      // 把斜率映射成法线：k 是像素坐标下的弧度（很小），放大 15 倍得到温和起伏（旧 145 会变成满脸气泡）
      const nx = -dx * 15;
      const ny = -dy * 15;
      const nz = 1;
      const il = 1 / Math.hypot(nx, ny, nz);
      const o = (y * S + x) * 4;
      data[o] = Math.round((nx * il * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * il * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((nz * il * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  const normalTexture = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  normalTexture.wrapS = THREE.RepeatWrapping;
  normalTexture.wrapT = THREE.RepeatWrapping;
  normalTexture.magFilter = THREE.LinearFilter;
  normalTexture.minFilter = THREE.LinearMipmapLinearFilter;
  normalTexture.generateMipmaps = true;
  normalTexture.anisotropy = 8;
  normalTexture.colorSpace = THREE.NoColorSpace;
  normalTexture.needsUpdate = true;

  const material = new THREE.MeshStandardMaterial({
    color: '#0f7089',
    roughness: 0.14,
    metalness: 0.28,
    envMapIntensity: 1.35,
    normalMap: normalTexture,
    normalScale: new THREE.Vector2(0.055, 0.055),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#0a2f44'),
    emissiveIntensity: 0.30,
  });
  material.name = 'taizi_river_water';

  return {
    material,
    normalTexture,
    update: (elapsed: number) => {
      // 两组方向叠加的缓慢漂移；UV 以 24m 为一格，1 格/秒≈0.4m/s 的水纹速度
      normalTexture.offset.set(elapsed * 0.015 + Math.sin(elapsed * 0.11) * 0.01, elapsed * 0.011);
    },
  };
}
