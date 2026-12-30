import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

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

  private loader: GLTFLoader;
  private animTime = 0;
  private blinkTimer = 1.6;
  private blinkState = 0;
  private loadGen = 0;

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
