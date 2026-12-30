import * as THREE from 'three';

export interface SkyState {
  hour: number;
  label: string;
  isNight: boolean;
  isRainy: boolean;
}

export class SkySystem {
  public skyMesh: THREE.Mesh;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public ambientLight: THREE.AmbientLight;
  public isRainy = false;
  public currentHour = 16.5;

  private rainPoints: THREE.Points;
  private rainVel: Float32Array;
  private uniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uRainy: { value: number };
  };
  private scene: THREE.Scene;
  private modeCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  private lastNightKey = '';

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.uniforms = {
      uTopColor: { value: new THREE.Color('#8fa3b8') },
      uHorizonColor: { value: new THREE.Color('#d9d0c3') },
      uBottomColor: { value: new THREE.Color('#b7c0c7') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
      uNightFactor: { value: 0 },
      uRainy: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform float uNightFactor;
        uniform float uRainy;
        varying vec3 vWorldDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float hRaw = clamp(dir.y, -1.0, 1.0);
          float h = clamp(dir.y, 0.0, 1.0);

          // 三段柔和渐变：暖灰霾地平线 -> 中部灰 -> 冷灰蓝顶
          vec3 col = mix(uHorizonColor, uBottomColor, smoothstep(0.0, 0.25, h));
          col = mix(col, uTopColor, smoothstep(0.2, 0.75, h));
          if (hRaw < 0.0) {
            col = mix(uHorizonColor, uBottomColor, clamp(-hRaw * 3.0, 0.0, 1.0));
          }

          // 低频云霾斑驳：±6% 亮度扰动，随高度衰减，避免条纹与闪烁
          float n = 0.5 + 0.5 * sin(dir.x * 3.1 + dir.z * 2.3) * sin(dir.y * 4.7 + 1.7);
          n += 0.25 * (0.5 + 0.5 * sin(dir.z * 5.3 - dir.x * 1.9 + 0.6));
          n = clamp(n / 1.25, 0.0, 1.0);
          float mottle = (n - 0.5) * 0.12 * (1.0 - smoothstep(0.0, 0.85, h));
          col *= 1.0 + mottle;

          // 地平线柔和霾带（夜间自动减弱，避免夜景被提亮）
          float haze = smoothstep(0.18, 0.0, h) * 0.35 * (1.0 - uNightFactor * 0.7);
          col = mix(col, vec3(0.851, 0.816, 0.765), haze);

          // 雨天最底部 0.08 高度内混入暖灰霾
          float warmBand = smoothstep(0.08, 0.0, h) * uRainy * 0.5;
          col = mix(col, vec3(0.553, 0.506, 0.459), warmBand);

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.252 * (1.0 - uNightFactor);
          float disc = smoothstep(0.9935, 0.9965, sunDot) * (1.0 - uNightFactor);
          col += vec3(1.0, 0.92, 0.76) * (halo + disc * 0.8);

          // 星星仅在晴朗夜晚出现（雨天与黄昏预设关闭）
          if (uNightFactor > 0.9 && uRainy < 0.5 && h > 0.05) {
            vec3 cell = floor(dir * 420.0);
            if (hash(cell) > 0.9965) col += vec3(0.85, 0.92, 1.0) * (uNightFactor * 0.65 * (1.0 - uRainy));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.skyMesh);

    this.sunLight = new THREE.DirectionalLight('#fff6e5', 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 450;
    const d = 145;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#c7d0d8', '#6b8e5a', 0.95);
    scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight('#e2e8f0', 0.38);
    scene.add(this.ambientLight);

    // Subtle falling rain streaks around player for rainy_night photo-match mood
    const rainCount = 1600;
    const rainPos = new Float32Array(rainCount * 3);
    this.rainVel = new Float32Array(rainCount);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 140;
      rainPos[i * 3 + 1] = Math.random() * 55;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
      this.rainVel[i] = 28 + Math.random() * 14;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: '#94a3b8',
      size: 0.14,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    scene.add(this.rainPoints);

    this.applyState();
  }

  onModeChange(cb: (isNight: boolean, isRainy: boolean) => void) {
    this.modeCallbacks.push(cb);
  }

  setRainyNight(enabled: boolean): SkyState {
    this.isRainy = enabled;
    if (enabled) this.currentHour = 20.5;
    else if (this.currentHour >= 19.5 || this.currentHour < 5) this.currentHour = 16.5;
    this.rainPoints.visible = enabled;
    return this.applyState();
  }

  setHour(hour: number): SkyState {
    this.currentHour = ((hour % 24) + 24) % 24;
    return this.applyState();
  }

  updateRain(dt: number, playerPos: THREE.Vector3) {
    if (!this.isRainy) return;
    const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.rainVel.length; i++) {
      let y = pos.getY(i) - this.rainVel[i] * dt;
      if (y < 0) y = 48 + Math.random() * 10;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    this.rainPoints.position.set(playerPos.x, Math.max(0, playerPos.y - 4), playerPos.z);
  }

  private applyState(): SkyState {
    const h = this.currentHour;
    const sunAngle = ((h - 6) / 12) * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle) * 0.85, Math.max(-0.25, Math.sin(sunAngle)), 0.45).normalize();
    this.uniforms.uSunDir.value.copy(sunDir);

    let top = new THREE.Color('#8fa3b8');
    let hor = new THREE.Color('#d9d0c3');
    let bot = new THREE.Color('#b7c0c7');
    let fogCol = new THREE.Color('#cdc7bb');
    let sunCol = new THREE.Color('#fff7e8');
    let sunInt = 2.1;
    let hemiInt = 0.95;
    let ambInt = 0.38;
    let nightFactor = 0;
    let label = '午后晴空';

    if (this.isRainy) {
      // Matches IMG_6183/6185/6188 overcast misty rainy night mood!
      top.set('#2c3238');
      hor.set('#7d7a72');
      bot.set('#4a5157');
      fogCol.set('#5c5850');
      sunCol.set('#cbd5e1');
      sunInt = 0.58;
      hemiInt = 0.62;
      ambInt = 0.44;
      nightFactor = 0.85;
      label = '雨夜实景';
    } else if (h >= 5 && h < 8.5) {
      const t = (h - 5) / 3.5;
      top.lerpColors(new THREE.Color('#2b3440'), new THREE.Color('#8fa3b8'), t);
      hor.lerpColors(new THREE.Color('#b9a894'), new THREE.Color('#d9d0c3'), t);
      bot.lerpColors(new THREE.Color('#5a6470'), new THREE.Color('#b7c0c7'), t);
      sunCol.lerpColors(new THREE.Color('#e8c9a0'), new THREE.Color('#fff7e8'), t);
      fogCol.copy(hor);
      sunInt = 0.95 + t * 1.1;
      hemiInt = 0.5 + t * 0.45;
      nightFactor = Math.max(0, 1 - t * 2);
      label = '清晨朝霞';
    } else if (h >= 8.5 && h < 15.5) {
      top.set('#8fa3b8');
      hor.set('#d9d0c3');
      bot.set('#b7c0c7');
      fogCol.set('#cdc7bb');
      sunCol.set('#fff9eb');
      sunInt = 2.2;
      hemiInt = 1.0;
      nightFactor = 0;
      label = '晴朗午间';
    } else if (h >= 15.5 && h < 19.2) {
      const t = (h - 15.5) / 3.7;
      top.lerpColors(new THREE.Color('#8fa3b8'), new THREE.Color('#3a4048'), t);
      hor.lerpColors(new THREE.Color('#d9d0c3'), new THREE.Color('#8d8175'), t);
      bot.lerpColors(new THREE.Color('#b7c0c7'), new THREE.Color('#4a5157'), t);
      sunCol.lerpColors(new THREE.Color('#f0e2c8'), new THREE.Color('#c9b79c'), t);
      fogCol.lerpColors(new THREE.Color('#cdc7bb'), new THREE.Color('#7d7a72'), t);
      sunInt = 2.0 - t * 0.95;
      hemiInt = 0.9 - t * 0.35;
      nightFactor = Math.max(0, (t - 0.55) / 0.45) * 0.55;
      label = '本溪晚霞';
    } else {
      top.set('#0b1120');
      hor.set('#1f2937');
      bot.set('#0f172a');
      fogCol.set('#172033');
      sunCol.set('#93c5fd');
      sunInt = 0.55;
      hemiInt = 0.4;
      ambInt = 0.34;
      nightFactor = 1;
      label = '校园夜景';
    }

    this.uniforms.uTopColor.value.copy(top);
    this.uniforms.uHorizonColor.value.copy(hor);
    this.uniforms.uBottomColor.value.copy(bot);
    this.uniforms.uNightFactor.value = nightFactor;
    this.uniforms.uRainy.value = this.isRainy ? 1.0 : 0.0;

    const lightPos = nightFactor > 0.7 ? new THREE.Vector3(-45, 130, -55) : sunDir.clone().multiplyScalar(190);
    this.sunLight.position.copy(lightPos);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = sunInt;
    this.hemiLight.intensity = hemiInt;
    this.ambientLight.intensity = ambInt;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogCol);
      this.scene.fog.density = this.isRainy ? 0.0022 : nightFactor > 0.6 ? 0.0012 : 0.00068;
    }

    const isNight = nightFactor > 0.45 || this.isRainy;
    const key = `${isNight ? 1 : 0}_${this.isRainy ? 1 : 0}`;
    if (key !== this.lastNightKey) {
      this.lastNightKey = key;
      this.modeCallbacks.forEach((cb) => cb(isNight, this.isRainy));
    }

    return { hour: h, label, isNight, isRainy: this.isRainy };
  }
}
