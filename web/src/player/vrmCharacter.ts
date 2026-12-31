import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { toonMat } from '../render/toonMaterials';

/**
 * Real VRoid / VRM Anime Character Controller (@pixiv/three-vrm):
 * - Live hair/skirt/ribbon SpringBone physics (`vrm.springBoneManager.update`)
 * - Natural periodic blinking + smile / glide expressions
 * - Procedural Humanoid skeletal animation (idle breathe, walk/run, jump, Genshin Wind Glider pose!)
 * - Supports hot-swapping between Boy/Girl samples OR loading ANY user-picked local `.vrm` file!
 */
export class VrmAvatarManager {
  public container = new THREE.Group();
  public currentVrm: VRM | null = null;
  public loaded = false;
  public currentUrl = '';
  /** 本溪二高紫色校服外套叠加层开关（默认开） */
  /** v1.0.0：已删除刚性 BoxGeometry 校服壳（VRM 原服装保留，避免方盒穿模） */
  public uniformOverlayOn = false;

  private loader: GLTFLoader;
  private animTime = 0;
  private blinkTimer = 1.6;
  private blinkState = 0;
  private loadGen = 0;
  private uniformOverlayMeshes: THREE.Object3D[] = [];

  constructor() {
    this.loader = new GLTFLoader();
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
  }

  public async loadUrl(url: string): Promise<boolean> {
    const gen = ++this.loadGen;
    try {
      const gltf = await this.loader.loadAsync(url);
      if (gen !== this.loadGen) return false;
      const vrm = gltf.userData.vrm as VRM | undefined;
      if (!vrm) throw new Error('文件不包含有效的 VRM 扩展数据');
      this.applyVrm(vrm);
      this.currentUrl = url;
      this.loaded = true;
      return true;
    } catch (err) {
      console.warn('[VRM] Failed to load:', url, err);
      return false;
    }
  }

  public async loadFile(file: File): Promise<boolean> {
    const blobUrl = URL.createObjectURL(file);
    try {
      return await this.loadUrl(blobUrl);
    } finally {
      // keep blob URL alive until replaced? revoke safely after load completes
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    }
  }

  private applyVrm(vrm: VRM) {
    if (this.currentVrm) {
      this.container.remove(this.currentVrm.scene);
      VRMUtils.deepDispose(this.currentVrm.scene);
      this.currentVrm = null;
    }

    // Standardize rig facing +Z (matches PlayerController forward/facing convention!)
    // Verified visually on AvatarSample_B.vrm (VRM 0.x faces -Z natively in Three.js GLTFLoader) -> rotate PI for front-facing +Z!
    const metaVer = (vrm.meta as { metaVersion?: string })?.metaVersion;
    vrm.scene.rotation.y = metaVer === '1' ? 0 : Math.PI;

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = false;
      }
    });

    // Subtle scale normalization so feet sit cleanly on y=0 and height ~1.68m
    vrm.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(vrm.scene);
    const rawH = box.max.y - box.min.y;
    if (rawH > 0.3 && rawH < 5.0) {
      const targetH = 1.68;
      const s = targetH / rawH;
      vrm.scene.scale.setScalar(s);
      vrm.scene.position.y = -box.min.y * s;
    }

    // Relaxed natural A-pose arms default instead of stiff T-pose (normalized bone space: +Z lowers left, -Z lowers right!)
    const lArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
    const rArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
    if (lArm) lArm.rotation.z = 1.24;
    if (rArm) rArm.rotation.z = -1.24;

    this.currentVrm = vrm;
    this.container.add(vrm.scene);

    // 叠加 1:1 本溪二高紫色校服外套（跟随骨骼，可开关）
    this.buildUniformOverlay(vrm);
  }

  /** 切换双主角的紫色校服外套叠加层（白胸紫带黑身 + 白袖黑条纹 + 黑裤白侧条） */
  public setUniformOverlay(on: boolean) {
    void on; this.uniformOverlayOn = false;
    if (this.currentVrm) this.buildUniformOverlay(this.currentVrm);
  }

  private buildUniformOverlay(vrm: VRM) {
    for (const m of this.uniformOverlayMeshes) m.removeFromParent();
    this.uniformOverlayMeshes = [];
    // v1.0.0：刚性校服方盒已废弃；VRM 使用自带蒙皮服装，不再叠加任何 BoxGeometry 外壳
    if (!this.uniformOverlayOn) return;
    return;

    const hum = vrm.humanoid;
    if (!hum) return;

    const U_WHITE = '#F4F5F7';
    const U_PURPLE = '#6A3FA0';
    const U_BLACK = '#1B1D24';
    const U_BADGE_BLUE = '#2563eb';
    const whiteMat = toonMat(U_WHITE);
    const purpleMat = toonMat(U_PURPLE);
    const blackMat = toonMat(U_BLACK);
    const badgeMat = toonMat(U_BADGE_BLUE);

    const mesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      bone: string | null,
      pos: [number, number, number],
      rx = 0,
      rz = 0
    ) => {
      const node = bone ? hum.getNormalizedBoneNode(bone as Parameters<typeof hum.getNormalizedBoneNode>[0]) : null;
      if (!node) return;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.x = rx;
      m.rotation.z = rz;
      m.castShadow = true;
      m.receiveShadow = false;
      node.add(m);
      this.uniformOverlayMeshes.push(m);
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rTop: number, rBot: number, h: number) => new THREE.CylinderGeometry(rTop, rBot, h, 10);

    // 上身三色带：白上胸/肩 → 葡萄紫宽横带(+下缘白嵌线) → 纯黑下衣身
    mesh(box(0.46, 0.16, 0.30), whiteMat, 'chest', [0, 0.115, 0]);
    mesh(box(0.475, 0.13, 0.32), purpleMat, 'chest', [0, -0.045, 0]);
    mesh(box(0.475, 0.014, 0.32), whiteMat, 'chest', [0, -0.125, 0]);
    mesh(box(0.45, 0.16, 0.30), blackMat, 'spine', [0, 0.02, 0]);
    // 黑色立领 + 拉链门襟
    mesh(box(0.14, 0.07, 0.16), blackMat, 'neck', [0, 0.01, 0]);
    mesh(box(0.02, 0.30, 0.012), blackMat, 'chest', [0, 0.03, 0.145]);
    // 左胸紫色框校徽 + 紫带蓝白学号胸牌
    mesh(box(0.085, 0.10, 0.012), purpleMat, 'chest', [-0.135, 0.115, 0.145]);
    mesh(box(0.062, 0.076, 0.008), whiteMat, 'chest', [-0.135, 0.115, 0.153]);
    mesh(box(0.028, 0.05, 0.006), purpleMat, 'chest', [-0.135, 0.115, 0.158]);
    mesh(box(0.056, 0.076, 0.012), badgeMat, 'chest', [-0.135, -0.045, 0.152]);
    mesh(box(0.042, 0.018, 0.008), whiteMat, 'chest', [-0.135, -0.017, 0.159]);

    // 白袖 + 外侧双黑细条纹 + 黑罗纹袖口（跟随大小臂骨骼）
    for (const [boneName, sgn] of [['leftUpperArm', 1], ['rightUpperArm', -1]] as const) {
      mesh(cyl(0.068, 0.062, 0.30), whiteMat, boneName, [0, -0.15, 0]);
      mesh(box(0.012, 0.28, 0.012), blackMat, boneName, [sgn * 0.052, -0.15, 0.014]);
      mesh(box(0.012, 0.28, 0.012), blackMat, boneName, [sgn * 0.052, -0.15, -0.014]);
    }
    for (const boneName of ['leftLowerArm', 'rightLowerArm']) {
      mesh(cyl(0.062, 0.056, 0.24), whiteMat, boneName, [0, -0.12, 0]);
      mesh(cyl(0.064, 0.064, 0.05), blackMat, boneName, [0, -0.235, 0]);
    }

    // 纯黑运动长裤 + 外侧单白竖条
    mesh(box(0.34, 0.20, 0.26), blackMat, 'hips', [0, 0.01, 0]);
    for (const [boneName, sgn] of [['leftUpperLeg', 1], ['rightUpperLeg', -1]] as const) {
      mesh(cyl(0.100, 0.088, 0.40), blackMat, boneName, [0, -0.20, 0]);
      mesh(box(0.013, 0.36, 0.013), whiteMat, boneName, [sgn * 0.082, -0.20, 0]);
    }
    for (const boneName of ['leftLowerLeg', 'rightLowerLeg']) {
      mesh(cyl(0.084, 0.074, 0.38), blackMat, boneName, [0, -0.18, 0]);
    }
  }

  public update(dt: number, speedRatio: number, grounded: boolean, isGliding: boolean) {
    const vrm = this.currentVrm;
    if (!vrm) return;
    this.animTime += dt;
    const t = this.animTime;

    const hum = vrm.humanoid;
    if (hum) {
      const get = (name: Parameters<typeof hum.getNormalizedBoneNode>[0]) => hum.getNormalizedBoneNode(name);
      const hips = get('hips');
      const spine = get('spine');
      const chest = get('chest');
      const head = get('head');
      const lUA = get('leftUpperArm');
      const rUA = get('rightUpperArm');
      const lLA = get('leftLowerArm');
      const rLA = get('rightLowerArm');
      const lUL = get('leftUpperLeg');
      const rUL = get('rightUpperLeg');
      const lLL = get('leftLowerLeg');
      const rLL = get('rightLowerLeg');

      if (isGliding) {
        if (spine) spine.rotation.x = 0.25;
        if (chest) chest.rotation.x = 0.1;
        if (head) head.rotation.x = -0.22;
        if (lUA) { lUA.rotation.z = 0.35; lUA.rotation.x = -0.45; }
        if (rUA) { rUA.rotation.z = -0.35; rUA.rotation.x = -0.45; }
        if (lLA) lLA.rotation.x = -0.25;
        if (rLA) rLA.rotation.x = -0.25;
        if (lUL) lUL.rotation.x = 0.32;
        if (rUL) rUL.rotation.x = 0.18;
        if (lLL) lLL.rotation.x = 0.35;
        if (rLL) rLL.rotation.x = 0.45;
      } else if (!grounded) {
        if (lUA) { lUA.rotation.z = 0.85; lUA.rotation.x = -0.28; }
        if (rUA) { rUA.rotation.z = -0.85; rUA.rotation.x = -0.28; }
        if (lUL) lUL.rotation.x = -0.38;
        if (rUL) rUL.rotation.x = 0.22;
        if (lLL) lLL.rotation.x = 0.55;
        if (rLL) rLL.rotation.x = 0.25;
      } else if (speedRatio > 0.05) {
        const freq = speedRatio > 0.75 ? 11.2 : 7.4;
        const amp = speedRatio > 0.75 ? 0.62 : 0.38;
        const phase = t * freq;
        const s = Math.sin(phase);
        const c = Math.cos(phase);

        if (hips) hips.position.y = Math.abs(c) * (speedRatio > 0.75 ? 0.05 : 0.025);
        if (spine) { spine.rotation.x = speedRatio > 0.75 ? 0.12 : 0.05; spine.rotation.y = s * 0.06; }
        if (head) head.rotation.x = -0.05 + Math.abs(c) * 0.03;

        if (lUL) lUL.rotation.x = s * amp;
        if (rUL) rUL.rotation.x = -s * amp;
        if (lLL) lLL.rotation.x = Math.max(0, -s * amp * 1.15);
        if (rLL) rLL.rotation.x = Math.max(0, s * amp * 1.15);

        if (lUA) { lUA.rotation.z = 1.24; lUA.rotation.x = -s * amp * 0.85; }
        if (rUA) { rUA.rotation.z = -1.24; rUA.rotation.x = s * amp * 0.85; }
        if (lLA) lLA.rotation.x = -0.25 - Math.max(0, s) * 0.35;
        if (rLA) rLA.rotation.x = -0.25 - Math.max(0, -s) * 0.35;
      } else {
        // Gentle idle breathing & slight head sway
        const breath = Math.sin(t * 2.1);
        if (spine) { spine.rotation.x = breath * 0.018; spine.rotation.y = 0; }
        if (chest) chest.rotation.x = breath * 0.02;
        if (head) { head.rotation.y = Math.sin(t * 0.85) * 0.08; head.rotation.x = breath * 0.015; }
        if (lUL) lUL.rotation.x = 0;
        if (rUL) rUL.rotation.x = 0;
        if (lLL) lLL.rotation.x = 0;
        if (rLL) rLL.rotation.x = 0;
        if (lUA) { lUA.rotation.z = 1.26 - breath * 0.02; lUA.rotation.x = 0; }
        if (rUA) { rUA.rotation.z = -1.26 + breath * 0.02; rUA.rotation.x = 0; }
        if (lLA) lLA.rotation.x = -0.06;
        if (rLA) rLA.rotation.x = -0.06;
      }
    }

    // Natural blinking & subtle cheerful campus expression
    const em = vrm.expressionManager;
    if (em) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkState = 1;
        this.blinkTimer = 2.6 + Math.random() * 2.4;
      }
      if (this.blinkState > 0) {
        this.blinkState = Math.max(0, this.blinkState - dt * 7.5);
        const bv = Math.sin(this.blinkState * Math.PI);
        em.setValue('blink', bv);
      } else {
        em.setValue('blink', 0);
      }
      em.setValue('happy', isGliding ? 0.55 : speedRatio > 0.75 ? 0.25 : 0.14);
      em.update();
    }

    // Crucial: drives live hair, skirt & ribbon physics!
    vrm.update(dt);
  }
}
