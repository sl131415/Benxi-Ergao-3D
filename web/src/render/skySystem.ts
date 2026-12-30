import * as THREE from 'three';

// 暮色基调配色常量（集中管理，便于后续微调）
const SKY_TOP = '#2b3442';
const SKY_MID = '#4a5568';
const SKY_HORIZON = '#8a7f78';
const SKY_WARM_BAND = '#c9a37a';
const CLOUD_LOW = '#6b7280';
const CLOUD_MID = '#9aa3b0';
const CLOUD_HIGH = '#c8ccd4';
const SUN_GLOW = '#ffb066';
const FOG_COLOR = '#7d8794';
const HEMI_SKY = '#6b7a90';
const HEMI_GROUND = '#6a5a48';

/** 径向渐变 alpha 贴图：中心 1.0 -> 半径 0.6 处 0.5 -> 边缘 0，用于柔和云与光晕 */
function makeRadialAlphaTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
  public currentHour = 14.5;

  private rainPoints: THREE.Points;
  private rainVel: Float32Array;
  private cloudLayers: Array<{ mesh: THREE.Mesh; speed: number; radius: number }> = [];
  private sunGlow: THREE.Sprite;
  private uniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
    uWarmColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uRainy: { value: number };
    uWarmGlow: { value: number };
  };
  private scene: THREE.Scene;
  private modeCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  private lastNightKey = '';

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.uniforms = {
      uTopColor: { value: new THREE.Color(SKY_TOP) },
      uHorizonColor: { value: new THREE.Color(SKY_HORIZON) },
      uBottomColor: { value: new THREE.Color(SKY_MID) },
      uWarmColor: { value: new THREE.Color(SKY_WARM_BAND) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
      uNightFactor: { value: 0 },
      uRainy: { value: 0 },
      uWarmGlow: { value: 0 },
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
        uniform vec3 uWarmColor;
        uniform vec3 uSunDir;
        uniform float uNightFactor;
        uniform float uRainy;
        uniform float uWarmGlow;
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

          // 三段柔和渐变：地平线暖灰 -> 中段蓝灰 -> 天顶深蓝灰
          vec3 col = mix(uHorizonColor, uBottomColor, smoothstep(0.0, 0.22, h));
          col = mix(col, uTopColor, smoothstep(0.18, 0.72, h));
          if (hRaw < 0.0) {
            col = mix(uHorizonColor, uBottomColor, clamp(-hRaw * 3.0, 0.0, 1.0));
          }

          // 地平线暖光带：0.10~0.14 高度区间；白天 uWarmGlow≈0 彻底消除脏灰暖带，仅傍晚渐强
          float duskBand = smoothstep(0.14, 0.0, h) * 0.55 * (0.1 + 0.9 * uWarmGlow) * (1.0 - uNightFactor * 0.75);
          col = mix(col, uWarmColor, duskBand);

          // 低频云霾斑驳：±6% 亮度扰动，随高度衰减，避免条纹与闪烁
          float n = 0.5 + 0.5 * sin(dir.x * 3.1 + dir.z * 2.3) * sin(dir.y * 4.7 + 1.7);
          n += 0.25 * (0.5 + 0.5 * sin(dir.z * 5.3 - dir.x * 1.9 + 0.6));
          n = clamp(n / 1.25, 0.0, 1.0);
          float mottle = (n - 0.5) * 0.12 * (1.0 - smoothstep(0.0, 0.85, h));
          col *= 1.0 + mottle;

          // 地平线柔和霾带：白天降到极低（去脏灰蒙版），傍晚随 uWarmGlow 渐强
          float haze = smoothstep(0.18, 0.0, h) * 0.22 * (0.12 + 0.88 * uWarmGlow) * (1.0 - uNightFactor * 0.7);
          col = mix(col, vec3(0.788, 0.639, 0.478), haze);

          // 雨天最底部 0.08 高度内混入暖灰霾
          float warmBand = smoothstep(0.08, 0.0, h) * uRainy * 0.5;
          col = mix(col, vec3(0.553, 0.506, 0.459), warmBand);

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.22 * (1.0 - uNightFactor);
          float disc = smoothstep(0.990, 0.999, sunDot) * (1.0 - uNightFactor);
          col += vec3(1.0, 0.69, 0.4) * (halo + disc * 0.45);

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

    this.hemiLight = new THREE.HemisphereLight(HEMI_SKY, HEMI_GROUND, 0.81);
    scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight('#dfe6ee', 0.32);
    scene.add(this.ambientLight);

    // 三层柔和云海（径向渐变贴图，无硬边）
    const cloudTex = makeRadialAlphaTexture(128);
    const cloudDefs = [
      { color: CLOUD_LOW, opacity: 0.35, count: 6, y: 120, w: 1500, h: 260, speed: 0.0014, radius: 1500 },
      { color: CLOUD_MID, opacity: 0.5, count: 5, y: 300, w: 1200, h: 240, speed: 0.0020, radius: 1650 },
      { color: CLOUD_HIGH, opacity: 0.45, count: 3, y: 520, w: 950, h: 210, speed: 0.0026, radius: 1800 },
    ];
    for (const def of cloudDefs) {
      const geo = new THREE.PlaneGeometry(def.w, def.h);
      const mat = new THREE.MeshBasicMaterial({
        map: cloudTex, color: def.color, transparent: true, opacity: def.opacity,
        depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      for (let i = 0; i < def.count; i++) {
        const mesh = new THREE.Mesh(geo, mat);
        const a = (i / def.count) * Math.PI * 2 + def.radius * 0.001;
        const r = def.radius * (0.85 + Math.random() * 0.3);
        mesh.position.set(Math.cos(a) * r, def.y + (Math.random() - 0.5) * 40, Math.sin(a) * r);
        mesh.lookAt(0, mesh.position.y, 0);
        mesh.renderOrder = 1;
        this.scene.add(mesh);
        this.cloudLayers.push({ mesh, speed: def.speed, radius: r });
      }
    }

    // 暮光太阳光晕（Sprite + 径向渐变，无硬边圆盘）
    this.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, color: SUN_GLOW, transparent: true, opacity: 0.75,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.sunGlow.scale.set(900, 900, 1);
    this.sunGlow.position.set(-1500, 150, 900);
    scene.add(this.sunGlow);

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
    else if (this.currentHour >= 19.5 || this.currentHour < 5) this.currentHour = 14.5;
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

  /** 每帧更新：云海缓慢漂移（各层速度略有差异，超出范围后回绕） */
  update(dt: number) {
    for (const c of this.cloudLayers) {
      c.mesh.position.x += dt * c.speed;
      if (c.mesh.position.x > c.radius * 1.5) c.mesh.position.x -= c.radius * 3;
    }
  }

  private applyState(): SkyState {
    const h = this.currentHour;
    const sunAngle = ((h - 6) / 12) * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle) * 0.85, Math.max(-0.25, Math.sin(sunAngle)), 0.45).normalize();
    this.uniforms.uSunDir.value.copy(sunDir);

    let top = new THREE.Color(SKY_TOP);
    let hor = new THREE.Color(SKY_HORIZON);
    let bot = new THREE.Color(SKY_MID);
    let fogCol = new THREE.Color(FOG_COLOR);
    let sunCol = new THREE.Color('#ffd9b0');
    let sunInt = 1.8;
    let hemiInt = 0.81;
    let ambInt = 0.32;
    let nightFactor = 0;
    let warmGlow = 0;
    let warmColor = new THREE.Color('#f8e3c8');
    let hemiSkyCol = new THREE.Color('#93c5fd');
    let hemiGroundCol = new THREE.Color('#7c6f64');
    let label = '晴朗蓝天';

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
      warmGlow = 0.25;
      warmColor.set('#ffb066');
      hemiSkyCol.set('#5b6675');
      hemiGroundCol.set('#4a4640');
      label = '雨夜实景';
    } else if (h >= 5 && h < 8.5) {
      const t = (h - 5) / 3.5;
      top.lerpColors(new THREE.Color('#232b36'), new THREE.Color('#1d4ed8'), t);
      hor.lerpColors(new THREE.Color('#a08d78'), new THREE.Color('#dbeafe'), t);
      bot.lerpColors(new THREE.Color('#3f4855'), new THREE.Color('#60a5fa'), t);
      sunCol.lerpColors(new THREE.Color('#e8c9a0'), new THREE.Color('#fff7e6'), t);
      fogCol.copy(hor);
      sunInt = 0.85 + t * 1.4;
      hemiInt = 0.45 + t * 0.5;
      ambInt = 0.36;
      nightFactor = Math.max(0, 1 - t * 2);
      warmGlow = 0.3;
      warmColor.set('#f2c9a0');
      hemiSkyCol.set('#8aa6d0');
      hemiGroundCol.set('#6f635c');
      label = '清晨朝霞';
    } else if (h >= 8.5 && h < 15.8) {
      // 晴朗蓝天：通透高饱和湛蓝晴空，无灰霾蒙版
      top.set('#1d4ed8');
      hor.set('#dbeafe');
      bot.set('#60a5fa');
      fogCol.set('#cfe6f9');
      sunCol.set('#fff7e6');
      sunInt = 2.25;
      hemiInt = 0.95;
      ambInt = 0.36;
      nightFactor = 0;
      warmGlow = 0.04;
      warmColor.set('#f8e3c8');
      label = '晴朗蓝天';
    } else if (h >= 15.8 && h < 18.6) {
      // 金色晚霞：天顶靛蓝 → 中段柔紫蓝 → 地平线暖橙金，峰值 17.2（17:12）
      const t = (h - 15.8) / 2.8;
      const c = (from: string, to: string, f: number) => new THREE.Color(from).lerp(new THREE.Color(to), Math.max(0, Math.min(1, f)));
      warmGlow = Math.min(1, Math.max(0, (t - 0.05) / 0.4));
      warmColor.set('#ff9e5e');
      if (t < 0.4) {
        const k = t / 0.4;
        top.copy(c('#1d4ed8', '#2e5090', k));
        hor.copy(c('#dbeafe', '#ffd28a', k));
        bot.copy(c('#60a5fa', '#7b8cde', k));
        sunCol.copy(c('#fff7e6', '#ffcf87', k));
        fogCol.copy(c('#cfe6f9', '#ffd9b0', k));
        sunInt = 2.25 - k * 0.25;
        hemiInt = 0.95 - k * 0.13;
        hemiSkyCol.copy(c('#93c5fd', '#9db4e8', k));
        hemiGroundCol.copy(c('#7c6f64', '#6d5a52', k));
      } else if (t < 0.75) {
        const k = (t - 0.4) / 0.35;
        top.copy(c('#2e5090', '#2a4178', k));
        hor.copy(c('#ffd28a', '#ff9e5e', k));
        bot.copy(c('#7b8cde', '#6b6fae', k));
        sunCol.copy(c('#ffcf87', '#ffb066', k));
        fogCol.copy(c('#ffd9b0', '#d99a72', k));
        sunInt = 2.0 - k * 0.35;
        hemiInt = 0.82 - k * 0.16;
        hemiSkyCol.copy(c('#9db4e8', '#7d86c8', k));
        hemiGroundCol.copy(c('#6d5a52', '#584844', k));
      } else {
        const k = (t - 0.75) / 0.25;
        top.copy(c('#2a4178', '#0b1120', k));
        hor.copy(c('#ff9e5e', '#1f2937', k));
        bot.copy(c('#6b6fae', '#0f172a', k));
        sunCol.copy(c('#ffb066', '#93c5fd', k));
        fogCol.copy(c('#d99a72', '#172033', k));
        sunInt = 1.65 - k * 1.0;
        hemiInt = 0.66 - k * 0.26;
        hemiSkyCol.copy(c('#7d86c8', '#3b4a63', k));
        hemiGroundCol.copy(c('#584844', '#2a2a30', k));
      }
      ambInt = 0.36;
      nightFactor = Math.max(0, (t - 0.68) / 0.32) * 0.62;
      label = '金色晚霞';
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
      warmGlow = 0.15;
      warmColor.set('#ffb066');
      hemiSkyCol.set('#3b4a63');
      hemiGroundCol.set('#2a2a30');
      label = '校园夜景';
    }

    this.uniforms.uTopColor.value.copy(top);
    this.uniforms.uHorizonColor.value.copy(hor);
    this.uniforms.uBottomColor.value.copy(bot);
    this.uniforms.uNightFactor.value = nightFactor;
    this.uniforms.uRainy.value = this.isRainy ? 1.0 : 0.0;
    this.uniforms.uWarmGlow.value = warmGlow;
    this.uniforms.uWarmColor.value.copy(warmColor);

    const lightPos = nightFactor > 0.7 ? new THREE.Vector3(-45, 130, -55) : sunDir.clone().multiplyScalar(190);
    this.sunLight.position.copy(lightPos);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = sunInt;
    this.hemiLight.color.copy(hemiSkyCol);
    this.hemiLight.groundColor.copy(hemiGroundCol);
    this.hemiLight.intensity = hemiInt;
    this.ambientLight.intensity = ambInt;

    // 环境反射贴图强度：白天 0.48 / 晚霞 0.38 / 雨夜 0.28 / 夜景 0.32
    if (this.scene.environment) {
      this.scene.environmentIntensity = this.isRainy ? 0.28 : nightFactor > 0.7 ? 0.32 : h >= 15.8 && h < 18.6 ? 0.38 : 0.48;
    }

    // 暮光太阳光晕：贴近地平线、跟随太阳方位，为下一轮 bloom 预留高亮源
    const glowDir = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();
    this.sunGlow.position.set(glowDir.x * 2100, 150, glowDir.z * 2100);
    (this.sunGlow.material as THREE.SpriteMaterial).opacity = 0.75 * (1 - nightFactor * 0.85);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogCol);
      this.scene.fog.density = this.isRainy ? 0.0022 : 0.0016;
    } else if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(fogCol);
      this.scene.fog.near = 260;
      this.scene.fog.far = 1500;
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
