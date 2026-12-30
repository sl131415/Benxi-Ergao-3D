import * as THREE from 'three';

export interface CloudSeaHandle {
  group: THREE.Group;
  update: (elapsed: number, dt: number) => void;
  setMood: (isNight: boolean, isRainy: boolean, hour: number) => void;
}

/**
 * Genshin-lite Stylized 3D Cloud System:
 * 1. High-altitude puffy multi-puff anime clouds drifting across the sky (InstancedMesh, 1 DrawCall).
 * 2. Layered procedural FBM rolling Cloud Sea surrounding the Benxi mountain valley ring!
 */
export function buildCloudSea(scene: THREE.Scene): CloudSeaHandle {
  const group = new THREE.Group();
  group.name = 'genshin_cloud_sea';

  // === 1. High-Altitude Puffy Stylized Clouds (36 clusters x 5 puffs = 180 spheres in 1 DrawCall!) ===
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const clusterCount = 36;
  const puffsPerCluster = 5;
  const cloudInst = new THREE.InstancedMesh(puffGeo, puffMat, clusterCount * puffsPerCluster);
  cloudInst.frustumCulled = false;

  interface CloudCluster {
    cx: number;
    cz: number;
    y: number;
    speed: number;
    scale: number;
    offsets: Array<[number, number, number, number, number]>;
  }
  const clusters: CloudCluster[] = [];
  for (let i = 0; i < clusterCount; i++) {
    const ang = (i / clusterCount) * Math.PI * 2 + Math.sin(i * 2.7) * 0.18;
    const dist = 260 + ((i * 197) % 1350);
    const scale = 22 + ((i * 31) % 34);
    const offsets: Array<[number, number, number, number, number]> = [
      [0, 0.25, 0, 1.35, 0.58],
      [-1.05, 0.0, 0.18, 0.92, 0.45],
      [1.08, -0.04, -0.15, 0.98, 0.46],
      [-0.42, 0.45, -0.25, 0.82, 0.52],
      [0.45, 0.36, 0.28, 0.78, 0.48],
    ];
    clusters.push({
      cx: Math.cos(ang) * dist,
      cz: Math.sin(ang) * dist,
      y: 170 + ((i * 43) % 95),
      speed: 2.2 + ((i * 17) % 10) * 0.45,
      scale,
      offsets,
    });
  }
  group.add(cloudInst);

  // === 2. Flowing Mountain-Valley Cloud Sea Ring (3 stacked procedural FBM shader sheets) ===
  const seaUniforms = {
    uTime: { value: 0 },
    uColorA: { value: new THREE.Color('#eef6ff') },
    uColorB: { value: new THREE.Color('#cbd5e1') },
    uOpacity: { value: 0.52 },
  };
  const seaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: seaUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = length(wp.xz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vDist;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // Keep campus & nearby downtown crystal clear, fade in cloud sea smoothly from 520m to 1100m!
        float innerFade = smoothstep(520.0, 1150.0, vDist);
        float outerFade = 1.0 - smoothstep(2300.0, 3150.0, vDist);
        float n = fbm(vUv * 12.0 + vec2(uTime * 0.014, -uTime * 0.008));
        float billows = smoothstep(0.32, 0.78, n);
        float alpha = billows * innerFade * outerFade * uOpacity;
        if (alpha < 0.015) discard;
        vec3 col = mix(uColorB, uColorA, billows);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const layerHeights = [34, 52, 74];
  layerHeights.forEach((h, i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(480, 3200, 64, 1), seaMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = h;
    ring.rotation.z = i * 1.1;
    group.add(ring);
  });

  const dummy = new THREE.Object3D();
  const update = (elapsed: number, dt: number) => {
    seaUniforms.uTime.value = elapsed;
    let idx = 0;
    for (const c of clusters) {
      c.cx += c.speed * dt;
      if (c.cx > 1800) c.cx = -1800;
      for (const [ox, oy, oz, sx, sy] of c.offsets) {
        dummy.position.set(c.cx + ox * c.scale, c.y + oy * c.scale, c.cz + oz * c.scale);
        dummy.scale.set(sx * c.scale, sy * c.scale, sx * c.scale * 0.72);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    cloudInst.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);

  const setMood = (isNight: boolean, isRainy: boolean, hour: number) => {
    if (isRainy) {
      puffMat.color.set('#5a6270');
      puffMat.opacity = 0.72;
      seaUniforms.uColorA.value.set('#525b68');
      seaUniforms.uColorB.value.set('#313842');
      seaUniforms.uOpacity.value = 0.65;
    } else if (isNight) {
      puffMat.color.set('#2c3a52');
      puffMat.opacity = 0.56;
      seaUniforms.uColorA.value.set('#2a364d');
      seaUniforms.uColorB.value.set('#141c2b');
      seaUniforms.uOpacity.value = 0.48;
    } else if (hour >= 15.5 && hour < 19.2) {
      // Benxi golden sunset sea of clouds!
      puffMat.color.set('#ffe4d1');
      puffMat.opacity = 0.88;
      seaUniforms.uColorA.value.set('#fed7aa');
      seaUniforms.uColorB.value.set('#b895a8');
      seaUniforms.uOpacity.value = 0.56;
    } else {
      puffMat.color.set('#ffffff');
      puffMat.opacity = 0.86;
      seaUniforms.uColorA.value.set('#f8fafc');
      seaUniforms.uColorB.value.set('#cbd5e1');
      seaUniforms.uOpacity.value = 0.50;
    }
  };

  scene.add(group);
  return { group, update, setMood };
}
