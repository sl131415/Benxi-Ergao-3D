import * as THREE from 'three';
import type { CampusFrame, ChunkData } from '../types';
import { localToWorld, worldToLocal } from '../types';
import { animateAnimeCharacter, buildAnimeCharacter } from './animeCharacter';
import type { AnimeCharRig } from './animeCharacter';
import { VrmAvatarManager } from './vrmCharacter';
import type { WalkPhysics } from './walkPhysics';
import { buildBikeModel } from './bikeModels';
import type { BikeRig, BikeType } from './bikeModels';
import { detectFootSurface, FootstepAudio } from './footstepAudio';
import { VehicleAudio } from './vehicleAudio';
import { groundAlignModel } from '../world/vehicleGrounding';

export type ViewMode = 'tpp' | 'fpp' | 'orbit';

export interface BikeState {
  rig: BikeRig;
  group: THREE.Group;
  heading: number;
  speed: number; // m/s 带符号（+前进 -倒车）
  lean: number;
  steerInput: number;
  wheelSpin: number;
}

export class PlayerController {
  public avatar: THREE.Group;
  public rig: AnimeCharRig;
  public vrmManager: VrmAvatarManager;
  public gliderWing: THREE.Group;
  public position = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0.24;
  public camDist = 6.2;
  public isAerial = false;
  public isGliding = false;
  public isSitting = false;
  /** GTA-6 骑行状态：当前是否骑在电动车上 */
  public isRiding = false;
  public bikeType: BikeType = 'ninebot';
  public bike: BikeState | null = null;
  /** 当前视角模式：第三人称 / 第一人称 / 环视 */
  public viewMode: ViewMode = 'tpp';
  /** 当前实时速度（km/h，供 HUD 大表盘） */
  public kmh = 0;
  /** 豆包 Blender 导出的载具替换模型（manifest 加载后注入） */
  public bikeOverride: ((type: BikeType) => THREE.Group | null) | null = null;

  private sitLookTarget: THREE.Vector3 | null = null;
  private savedPosBeforeSit = new THREE.Vector3();
  private velocityY = 0;
  private grounded = true;
  private keys = new Set<string>();
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private orbitAngle = 0;
  private stepAccum = 0;
  private footstep = new FootstepAudio();
  private bikeAudio = new VehicleAudio();
  /** 加速 buff（吃烤豆皮等）：剩余秒数与速度倍率 */
  private boostTime = 0;
  private boostMult = 1;
  /** 触屏虚拟摇杆输入：x 向右为正，y 向前为正，范围 [-1, 1]（见 ui/touchControls.ts） */
  private virtualMove = { x: 0, y: 0 };
  /** 触屏拖拽环视期间为 true（骑行时暂停自动回正镜头，和鼠标 dragging 同效但互不干扰） */
  private touchLookActive = false;
  /** 骑行累计时间（悬挂起伏 / 转向灯闪烁相位） */
  private rideElapsed = 0;
  private scene: THREE.Scene;

  private getHeight: (x: number, z: number) => number;
  private physics: WalkPhysics;
  private frame: CampusFrame;
  private chunk: ChunkData;
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private onModeChange?: (isAerial: boolean) => void;
  private onViewModeChange?: (mode: ViewMode) => void;
  private onBikeChange?: (riding: boolean, type: BikeType | null) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    frame: CampusFrame,
    physics: WalkPhysics,
    getHeight: (x: number, z: number) => number,
    chunk: ChunkData,
    onModeChange?: (isAerial: boolean) => void,
    onViewModeChange?: (mode: ViewMode) => void,
    onBikeChange?: (riding: boolean, type: BikeType | null) => void
  ) {
    this.scene = scene;
    this.camera = camera;
    this.domElement = domElement;
    this.frame = frame;
    this.physics = physics;
    this.getHeight = getHeight;
    this.chunk = chunk;
    this.onModeChange = onModeChange;
    this.onViewModeChange = onViewModeChange;
    this.onBikeChange = onBikeChange;

    // Container holds placeholder stylized anime rig while real VRoid .vrm loads asynchronously!
    this.avatar = new THREE.Group();
    this.avatar.name = 'player_avatar_root';

    this.rig = buildAnimeCharacter({
      hairColor: '#1e293b',
      jacketColor: '#1e3a8a',
      shirtColor: '#f8fafc',
      pantsColor: '#1e293b',
      tieColor: '#dc2626',
      bagColor: '#334155',
      hasBag: true,
      outline: true,
      scale: 1.0,
      // 主角默认穿 1:1 本溪二高紫色校服（VRM 加载后由叠加层接管）
      uniformStyle: 'benxi',
    });
    this.avatar.add(this.rig.root);

    this.vrmManager = new VrmAvatarManager();
    this.avatar.add(this.vrmManager.container);
    // 默认不自动加载下载的 .vrm（曾导致进页面卡顿且人物变成“校服壳”）：
    // 主角始终是原生动漫角色并穿二高校服；用户点「导入.vrm」才按需加载真 VRM。

    // Genshin-like stylized blue Wind Glider wing
    this.gliderWing = new THREE.Group();
    this.gliderWing.position.set(0, 1.48, -0.14);
    const wingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.80,
      side: THREE.DoubleSide,
    });
    const leftWing = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.85), wingMat);
    leftWing.position.set(-0.88, 0.08, 0);
    leftWing.rotation.x = Math.PI / 2 - 0.14;
    leftWing.rotation.y = 0.2;
    const rightWing = leftWing.clone();
    rightWing.position.x = 0.88;
    rightWing.rotation.y = -0.2;
    this.gliderWing.add(leftWing, rightWing);
    this.gliderWing.visible = false;
    this.avatar.add(this.gliderWing);

    scene.add(this.avatar);
    this.bindEvents();
  }

  private bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      const code = e.code;
      const isFresh = !this.keys.has(code);
      this.keys.add(code);
      if (code === 'KeyF' && !this.isSitting && !this.isAerial) {
        this.toggleMount();
      } else if (code === 'KeyQ' && !this.isSitting && !this.isAerial && !hudModalOpen()) {
        this.summonOrSwitchBike();
      } else if (code === 'KeyH' && isFresh && this.isRiding) {
        this.bikeAudio.horn();
      } else if (code === 'KeyV' && isFresh && !this.isSitting) {
        this.cycleViewMode();
      } else if (code === 'Space' && isFresh && !this.isAerial && !this.isSitting && !this.grounded && !this.isRiding) {
        this.isGliding = !this.isGliding;
        this.gliderWing.visible = this.isGliding;
      } else if (this.isSitting && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(code)) {
        this.standUp();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    this.domElement.addEventListener('pointerdown', (e) => {
      this.footstep.unlock();
      this.dragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.yaw -= dx * 0.0052;
      this.pitch = Math.max(this.isAerial ? -1.35 : -0.28, Math.min(1.38, this.pitch + dy * 0.0046));
    });
    this.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camDist = Math.max(1.8, Math.min(180, this.camDist + e.deltaY * 0.016));
      },
      { passive: false }
    );
  }

  // ==================== 触屏 / 虚拟摇杆接口（ui/touchControls.ts 调用） ====================

  /** 设置虚拟摇杆向量：x=右(+)/左(-)，y=前(+)/后(-)，各 [-1,1] */
  public setVirtualMove(x: number, y: number): void {
    this.virtualMove.x = Math.max(-1, Math.min(1, x));
    this.virtualMove.y = Math.max(-1, Math.min(1, y));
  }

  public getVirtualMove(): { x: number; y: number } {
    return { x: this.virtualMove.x, y: this.virtualMove.y };
  }

  /** 触屏首次手势解锁脚步声 / 引擎音所需的 AudioContext */
  public unlockAudio(): void {
    this.footstep.unlock();
  }

  /** 触屏拖拽视角：像素增量 → 与鼠标 pointermove 相同的 yaw / pitch 规则 */
  public addLookDelta(dx: number, dy: number): void {
    this.yaw -= dx * 0.0052;
    this.pitch = Math.max(this.isAerial ? -1.35 : -0.28, Math.min(1.38, this.pitch + dy * 0.0046));
  }

  /** 触屏环视按住 / 松开（只影响骑行镜头是否自动回正） */
  public setTouchLookActive(active: boolean): void {
    this.touchLookActive = active;
  }

  /** 双指缩放 / 滚轮等价：factor>0 拉近，factor<0 拉远 */
  public zoomCamera(delta: number): void {
    this.camDist = Math.max(1.8, Math.min(180, this.camDist + delta));
  }

  public sitAtSeat(worldPos: THREE.Vector3, lookTarget: THREE.Vector3) {
    this.savedPosBeforeSit.copy(this.position);
    this.isSitting = true;
    this.isGliding = false;
    this.gliderWing.visible = false;
    this.avatar.visible = false;
    this.position.copy(worldPos);
    this.sitLookTarget = lookTarget.clone();
  }

  public standUp() {
    if (!this.isSitting) return;
    this.isSitting = false;
    this.sitLookTarget = null;
    this.avatar.visible = !this.isAerial;
    if (this.savedPosBeforeSit.lengthSq() > 0) this.position.copy(this.savedPosBeforeSit);
  }

  public setAerial(enabled: boolean) {
    this.isSitting = false;
    this.isGliding = false;
    this.gliderWing.visible = false;
    this.isAerial = enabled;
    this.avatar.visible = !enabled;
    if (enabled && this.position.y < 18) {
      this.position.y = Math.max(this.position.y, 48);
      this.pitch = 0.58;
    } else if (!enabled) {
      this.position.y = Math.max(this.getHeight(this.position.x, this.position.z), 0.16);
      this.camDist = Math.min(this.camDist, 12);
      this.pitch = 0.24;
    }
    this.onModeChange?.(enabled);
  }

  public teleportLocal(u: number, v: number, yawLocal = 0, aerial = false, customY?: number) {
    const wp = localToWorld(u, v, this.frame);
    this.teleportWorld(wp.x, wp.z, this.frame.rotationY + yawLocal, aerial, customY);
  }

  public teleportWorld(wx: number, wz: number, worldYaw = 0, aerial = false, customY?: number) {
    this.isSitting = false;
    this.isGliding = false;
    this.gliderWing.visible = false;
    const targetY = customY !== undefined ? customY : aerial ? 88 : Math.max(this.getHeight(wx, wz), 0.16);
    this.position.set(wx, targetY, wz);
    this.yaw = worldYaw;
    this.velocityY = 0;
    this.grounded = !aerial;
    this.isAerial = aerial;
    this.avatar.visible = !aerial;
    this.pitch = aerial ? 0.62 : 0.2;
    this.camDist = aerial ? 36 : (customY !== undefined && customY < 0 ? 3.8 : 6.2);
    this.onModeChange?.(aerial);
  }

  public async switchVrmModel(urlOrFile: string | File): Promise<boolean> {
    const ok = typeof urlOrFile === 'string'
      ? await this.vrmManager.loadUrl(urlOrFile)
      : await this.vrmManager.loadFile(urlOrFile);
    if (ok) {
      this.rig.root.visible = false;
    }
    return ok;
  }

  public isVrmLoaded(): boolean {
    return this.vrmManager.loaded;
  }

  /** 切换双主角紫色校服外套叠加层，返回切换后的状态 */
  public toggleUniformOverlay(): boolean {
    const next = !this.vrmManager.uniformOverlayOn;
    this.vrmManager.setUniformOverlay(next);
    return next;
  }

  // ==================== GTA-6 骑行系统 ====================

  /** 创建载具：优先使用豆包 Blender 导出的 .glb 替换模型，否则程序化简模 */
  private createBikeRig(type: BikeType): BikeRig {
    const rig = buildBikeModel(type);
    const over = this.bikeOverride?.(type);
    if (over) {
      // v0.15：clone 一份再挂到 rig.group，避免多个 rig 共用同一个 glb 根节点互相搬运；
      // 再用 Box3 实测最低点，把轮胎底面精确校到 rig.group 局部 y=0（父级随后放到路面高度）。
      const model = over.clone(true);
      model.position.x = 0;
      model.position.z = 0;
      model.position.y = 0;
      groundAlignModel(model);
      rig.group.clear();
      rig.group.add(model);
      if (rig.kind === 'car') {
        // 精模替换后旧轮节点已脱离场景，重新按节点名/材质名收集
        rig.wheelNodes = {};
        rig.carLights = {};
      }
    }
    if (rig.kind === 'car') this.collectCarParts(rig);
    return rig;
  }

  /** 从车辆模型（简模兜底或 glb 精模）里收集四轮节点与车灯材质 */
  private collectCarParts(rig: BikeRig) {
    const nodes = rig.wheelNodes ?? (rig.wheelNodes = {});
    const lights = rig.carLights ?? (rig.carLights = {});
    const want = ['car_headlight', 'car_taillight', 'car_turn_l', 'car_turn_r'];
    rig.group.traverse((o) => {
      const n = (o.name || '').toLowerCase();
      if (n === 'wheel_fl') nodes.fl = o;
      else if (n === 'wheel_fr') nodes.fr = o;
      else if (n === 'wheel_rl') nodes.rl = o;
      else if (n === 'wheel_rr') nodes.rr = o;
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const mn = (m?.name || '').toLowerCase();
        for (const key of want) {
          if (mn.includes(key) && (m as THREE.MeshStandardMaterial).emissive) {
            lights[key] = m as THREE.MeshStandardMaterial;
          }
        }
      }
    });
    // 前轮：先转向（Y）再滚动（X）
    for (const w of [nodes.fl, nodes.fr]) {
      if (w) w.rotation.order = 'YXZ';
    }
  }

  /** [Q] 召唤/切换「浅青白九号电动车」→「橙色鬼火踏板」→「辽E 微型电车」 */
  public summonOrSwitchBike() {
    if (this.isSitting || this.isAerial) return;
    const nextType: BikeType = this.bikeType === 'ninebot' ? 'scooter' : this.bikeType === 'scooter' ? 'car' : 'ninebot';
    this.bikeType = nextType;

    if (this.bike && this.isRiding) {
      // 骑行中直接原地换车型，保留速度与朝向
      const b = this.bike;
      const oldSpeed = b.speed;
      const oldHeading = b.heading;
      const oldPos = b.group.position.clone();
      this.scene.remove(b.group);
      const rig = this.createBikeRig(nextType);
      const nb: BikeState = { rig, group: rig.group, heading: oldHeading, speed: oldSpeed, lean: 0, steerInput: 0, wheelSpin: b.wheelSpin };
      nb.group.position.copy(oldPos);
      this.bike = nb;
      this.scene.add(nb.group);
      this.onBikeChange?.(true, nextType);
      return;
    }

    if (!this.bike) {
      const rig = this.createBikeRig(nextType);
      this.bike = { rig, group: rig.group, heading: this.yaw + Math.PI, speed: 0, lean: 0, steerInput: 0, wheelSpin: 0 };
      this.scene.add(rig.group);
    } else {
      // 已有车：换车型并挪到主角身旁
      this.scene.remove(this.bike.group);
      const rig = this.createBikeRig(nextType);
      this.bike = { rig, group: rig.group, heading: this.yaw + Math.PI, speed: 0, lean: 0, steerInput: 0, wheelSpin: 0 };
      this.scene.add(rig.group);
    }
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(nextType === 'car' ? 2.8 : 1.6);
    const parkedX = this.position.x + side.x;
    const parkedZ = this.position.z + side.z;
    // v0.15 修埋胎：未上车时展示的载具也要踩在真实地表上（校园操场面 +0.16 / 街道面 +0.13 / 道路面 = getHeight+0.06）
    this.bike.group.position.set(parkedX, this.rideSurfaceY(parkedX, parkedZ), parkedZ);
    this.bike.group.rotation.y = this.yaw + Math.PI;
    this.onBikeChange?.(false, nextType);
  }

  /**
   * 载具可行驶表面的世界 y（轮胎底面应落在这里）：
   *  · 校园/街区：可见橡胶跑道、球场、沥青街面铺在 base terrain 之上（0.13~0.16），
   *    沿用步行同一条下限 Math.max(0.16, h + 路面面层 0.06)；
   *  · 低于 -0.5 的区域（峪溪桥面、河谷）：道路面层 = getHeight + 0.06。
   * 之前非骑行召唤把 y 写死 0 → 在操场 0.16 面层上正好埋掉约半个轮胎。
   */
  private rideSurfaceY(x: number, z: number): number {
    const h = this.getHeight(x, z);
    return h >= -0.5 ? Math.max(0.16, h + 0.06) : h + 0.06;
  }

  /** [F] 丝滑上下车 */
  public toggleMount() {
    if (this.isRiding) {
      this.dismountBike();
      return;
    }
    if (!this.bike) return;
    const d = Math.hypot(this.bike.group.position.x - this.position.x, this.bike.group.position.z - this.position.z);
    if (d > (this.bike.rig.kind === 'car' ? 4.6 : 3.6)) return;
    this.mountBike();
  }

  private mountBike() {
    if (!this.bike) return;
    this.isRiding = true;
    this.isGliding = false;
    this.gliderWing.visible = false;
    this.avatar.visible = false;
    this.grounded = true;
    this.velocityY = 0;
    const b = this.bike;
    b.heading = b.group.rotation.y;
    this.position.set(b.group.position.x, 0.16, b.group.position.z);
    this.yaw = b.heading + Math.PI;
    this.camDist = b.rig.kind === 'car' ? 8.8 : 7.2;
    this.onBikeChange?.(true, b.rig.type);
  }

  private dismountBike() {
    if (!this.bike) return;
    this.isRiding = false;
    const b = this.bike;
    b.speed = 0;
    b.steerInput = 0;
    b.lean = 0;
    b.group.rotation.z = 0;
    this.bikeAudio.setEngine(0, b.rig.kind === 'car' ? 'car' : 'bike');
    if (b.rig.kind === 'car') this.resetCarLights(b.rig, b.group.position.y);
    const side = new THREE.Vector3(Math.cos(b.heading), 0, -Math.sin(b.heading)).multiplyScalar(b.rig.kind === 'car' ? 2.0 : 1.3);
    this.position.set(b.group.position.x + side.x, this.getHeight(b.group.position.x, b.group.position.z), b.group.position.z + side.z);
    this.yaw = b.heading + Math.PI;
    this.avatar.visible = !this.isAerial;
    this.avatar.position.copy(this.position);
    this.camDist = Math.min(this.camDist, 6.2);
    this.onBikeChange?.(false, b.rig.type);
  }

  /** 下车后车灯恢复默认（头灯 2.2 / 尾灯 1.2 / 转向灯 0.15），车身回正贴地 */
  private resetCarLights(rig: BikeRig, groundY: number) {
    const L = rig.carLights;
    if (L) {
      if (L.car_headlight) L.car_headlight.emissiveIntensity = 2.2;
      if (L.car_taillight) L.car_taillight.emissiveIntensity = 1.2;
      if (L.car_turn_l) L.car_turn_l.emissiveIntensity = 0.15;
      if (L.car_turn_r) L.car_turn_r.emissiveIntensity = 0.15;
    }
    const wn = rig.wheelNodes;
    if (wn) {
      for (const w of [wn.fl, wn.fr]) if (w) w.rotation.y = 0;
    }
    rig.group.position.y = Math.max(0.05, groundY);
  }

  /** 吃烤豆皮等加速 buff：seconds 秒内步行/骑行最大速度乘以 mult（>1 加速） */
  public setSpeedBoost(seconds: number, mult: number) {
    this.boostTime = Math.max(this.boostTime, seconds);
    this.boostMult = Math.max(1, mult);
  }

  /** [V] 一键切换 第三人称 → 第一人称 → 环视 */
  public cycleViewMode() {
    const order: ViewMode[] = ['tpp', 'fpp', 'orbit'];
    this.viewMode = order[(order.indexOf(this.viewMode) + 1) % order.length];
    this.applyViewVisibility();
    this.onViewModeChange?.(this.viewMode);
  }

  private applyViewVisibility() {
    const fpp = this.viewMode === 'fpp' && !this.isAerial && !this.isSitting;
    this.rig.headGroup.visible = !fpp;
    const vrm = this.vrmManager.currentVrm;
    if (vrm) {
      const headBone = vrm.humanoid?.getRawBoneNode('head');
      if (headBone) headBone.visible = !fpp;
    }
  }

  // ==================== 脚步 ====================

  private surfaceAt(x: number, z: number, y: number) {
    const local = worldToLocal(x, z, this.frame);
    return detectFootSurface(x, z, y, {
      localU: local.u,
      localV: local.v,
      roads: this.chunk.roads,
      trackBox: null,
      buildingBox: null,
      inCampus: (wx, wz) => {
        const l = worldToLocal(wx, wz, this.frame);
        return l.u >= 0 && l.u <= 126 && l.v >= 0 && l.v <= 141;
      },
    });
  }

  private stepFootsteps(dt: number, speedMps: number) {
    this.stepAccum += Math.abs(speedMps) * dt;
    const stride = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 2.4 : 0.72;
    if (this.stepAccum < stride) return;
    this.stepAccum = 0;
    const surface = this.surfaceAt(this.position.x, this.position.z, this.position.y);
    this.footstep.play(surface, Math.min(1, Math.abs(speedMps) / 6.8));
  }

  private collidesAt(wx: number, wz: number, y: number): boolean {
    const local = worldToLocal(wx, wz, this.frame);
    return this.physics.isBlocked(local.u, local.v, y);
  }

  public update(dt: number) {
    if (this.isSitting && this.sitLookTarget) {
      this.camera.position.set(this.position.x, this.position.y + 1.38, this.position.z);
      this.camera.lookAt(this.sitLookTarget);
      return;
    }

    if (this.boostTime > 0) {
      this.boostTime = Math.max(0, this.boostTime - dt);
      if (this.boostTime === 0) this.boostMult = 1;
    }

    if (this.isRiding) {
      this.updateRiding(dt);
      return;
    }

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { mx += forward.x; mz += forward.z; }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { mx -= forward.x; mz -= forward.z; }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { mx += right.x; mz += right.z; }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { mx -= right.x; mz -= right.z; }
    // 触屏虚拟摇杆：方向叠加，幅度作为模拟量（轻推慢走，推满全速）
    const vm = this.virtualMove;
    if (Math.abs(vm.x) > 0.001 || Math.abs(vm.y) > 0.001) {
      mx += forward.x * vm.y + right.x * vm.x;
      mz += forward.z * vm.y + right.z * vm.x;
    }

    const moveLen = Math.hypot(mx, mz);
    const analog = Math.min(1, moveLen);
    const moving = moveLen > 0.01;
    const sprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.isAerial) {
      this.kmh = 0;
      const speed = (sprintHeld ? 160 : 58) * dt * analog;
      if (moving) {
        const len = Math.hypot(mx, mz);
        this.position.x += (mx / len) * speed;
        this.position.z += (mz / len) * speed;
      }
      if (this.keys.has('Space')) this.position.y += speed * 0.78;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) this.position.y -= speed * 0.78;
      const minY = -10.0;
      this.position.y = Math.max(minY, Math.min(720, this.position.y));
    } else {
      // 无限体力：按住 Shift 就是 3 倍速跑，想加速就加速，没有耐力条
      const sprint = sprintHeld;
      const boost = this.boostTime > 0 ? this.boostMult : 1;
      const speed = (this.isGliding ? 16.0 : sprint ? 22.8 : 7.6) * boost * dt * analog;
      if (moving) {
        const len = Math.hypot(mx, mz);
        const dx = (mx / len) * speed;
        const dz = (mz / len) * speed;
        // 3 倍速每帧位移大，细分步进防穿墙
        const total = Math.hypot(dx, dz);
        const sub = Math.max(1, Math.ceil(total / 0.18));
        const sx = dx / sub;
        const sz = dz / sub;
        let movedX = 0;
        let movedZ = 0;
        for (let i = 0; i < sub; i++) {
          if (this.collidesAt(this.position.x + movedX + sx, this.position.z + movedZ, this.position.y)) break;
          if (this.collidesAt(this.position.x + movedX + sx, this.position.z + movedZ + sz, this.position.y)) break;
          movedX += sx;
          movedZ += sz;
        }
        this.position.x += movedX;
        this.position.z += movedZ;

        if (movedX !== 0 || movedZ !== 0) {
          const targetFacing = Math.atan2(dx, dz);
          let diff = targetFacing - this.avatar.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.avatar.rotation.y += diff * Math.min(1, dt * 12);
        }
      }

      this.stepFootsteps(dt, moving ? (this.isGliding ? 16.0 : sprint ? 22.8 : 7.6) : 0);
      this.kmh = 0;

      if (this.keys.has('Space') && this.grounded) {
        this.velocityY = 8.4;
        this.grounded = false;
      }
      if (this.isGliding) {
        this.velocityY = Math.max(-1.6, this.velocityY - 6.0 * dt);
      } else {
        this.velocityY -= 20.5 * dt;
      }
      this.position.y += this.velocityY * dt;

      const local = worldToLocal(this.position.x, this.position.z, this.frame);
      const terrainY = Math.max(0.16, this.getHeight(this.position.x, this.position.z));
      const supportY = this.physics.resolveSurfaceHeight(local.u, local.v, this.position.y, terrainY);
      if (this.position.y <= supportY) {
        this.position.y = supportY;
        this.velocityY = 0;
        this.grounded = true;
        this.isGliding = false;
        this.gliderWing.visible = false;
      } else if (this.position.y - supportY > 0.35) {
        this.grounded = false;
      }

      const speedRatio = moving ? (sprint ? 1.0 : 0.55) : 0;
      if (this.vrmManager.loaded) {
        this.vrmManager.update(dt, speedRatio, this.grounded, this.isGliding);
      } else {
        animateAnimeCharacter(this.rig, dt, speedRatio, this.grounded, this.isGliding);
      }
    }

    this.position.x = Math.max(-3200, Math.min(3200, this.position.x));
    this.position.z = Math.max(-3200, Math.min(3200, this.position.z));
    this.avatar.position.copy(this.position);

    if (this.isAerial) {
      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this.camera.position.copy(this.position);
      this.camera.lookAt(this.position.clone().add(lookDir.multiplyScalar(40)));
    } else if (this.viewMode === 'fpp') {
      const eyeY = this.position.y + 1.62;
      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this.camera.position.set(this.position.x, eyeY, this.position.z);
      this.camera.lookAt(this.camera.position.clone().add(lookDir.multiplyScalar(30)));
    } else if (this.viewMode === 'orbit') {
      this.orbitAngle += dt * 0.32;
      const pivot = new THREE.Vector3(this.position.x, this.position.y + 1.55, this.position.z);
      const dist = Math.max(this.camDist, 8.5);
      this.camera.position.set(
        pivot.x + Math.sin(this.orbitAngle) * Math.cos(0.32) * dist,
        pivot.y + Math.sin(0.32) * dist,
        pivot.z + Math.cos(this.orbitAngle) * Math.cos(0.32) * dist
      );
      this.camera.lookAt(pivot);
    } else {
      const pivot = new THREE.Vector3(this.position.x, this.position.y + 1.55, this.position.z);
      const offset = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch) * this.camDist,
        Math.sin(this.pitch) * this.camDist,
        Math.cos(this.yaw) * Math.cos(this.pitch) * this.camDist
      );
      this.camera.position.copy(pivot).add(offset);
      this.camera.lookAt(pivot);
    }
  }

  private updateRiding(dt: number) {
    const b = this.bike;
    if (!b) {
      this.isRiding = false;
      return;
    }
    const rig = b.rig;
    const isCar = rig.kind === 'car';
    this.rideElapsed += dt;
    const boost = this.boostTime > 0 ? this.boostMult : 1;
    const maxMps = (rig.maxSpeedKmh / 3.6) * boost;
    const vm = this.virtualMove;
    const throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') || vm.y > 0.25;
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || vm.y < -0.25;
    const keySteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const steer = Math.max(-1, Math.min(1, keySteer + (Math.abs(vm.x) > 0.12 ? vm.x : 0)));

    // 油门/刹车 + 惯性（car 倒车最低 -5 m/s）
    if (throttle) {
      b.speed = Math.min(maxMps, b.speed + rig.accel * boost * dt);
    } else if (brake) {
      if (b.speed > 0.35) b.speed = Math.max(0, b.speed - rig.brake * dt);
      else b.speed = Math.max(isCar ? -5 : -4.5, b.speed - (isCar ? 3.2 : 3.8) * dt);
    } else {
      const drag = rig.drag * dt;
      if (b.speed > drag) b.speed -= drag;
      else if (b.speed < -drag) b.speed += drag;
      else b.speed = 0;
    }

    // 速度相关转向：越慢越钝，倒车反向。D=右 → heading 减小（相机在车尾，+X 在屏幕左侧）
    const speedSign = b.speed >= 0 ? 1 : -1;
    const speedFactor = Math.min(1, Math.max(0.15, Math.abs(b.speed) / 6.5));
    b.steerInput = steer;
    if (isCar) {
      // 四轮：低速 1.9 rad/s → 高速 0.55 rad/s（比两轮钝）
      const hi = Math.min(1, Math.abs(b.speed) / maxMps);
      const steerRate = 1.9 + (0.55 - 1.9) * hi;
      b.heading -= steer * steerRate * dt * speedSign * speedFactor;
    } else {
      b.heading -= steer * 1.35 * dt * speedSign * speedFactor;
    }

    // 位移 + 碰撞采样（两轮 3 点 / 四轮 4 角）
    const fx = Math.sin(b.heading);
    const fz = Math.cos(b.heading);
    const step = b.speed * dt;
    const nx = b.group.position.x + fx * step;
    const nz = b.group.position.z + fz * step;
    const gy = this.rideSurfaceY(b.group.position.x, b.group.position.z);
    const rightX = Math.cos(b.heading);
    const rightZ = -Math.sin(b.heading);
    let blocked = false;
    if (isCar) {
      // 四轮四角采样：半宽 0.72 / 前后半长 1.35
      for (const lz of [1.35, -1.35]) {
        for (const lx of [-0.72, 0.72]) {
          const px = nx + rightX * lx + fx * lz;
          const pz = nz + rightZ * lx + fz * lz;
          if (this.collidesAt(px, pz, gy)) { blocked = true; break; }
        }
        if (blocked) break;
      }
    } else {
      for (const lat of [-0.5, 0, 0.5]) {
        const px = nx + rightX * lat;
        const pz = nz + rightZ * lat;
        if (this.collidesAt(px, pz, gy)) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) {
      b.speed *= isCar ? 0.2 : 0.25;
    } else {
      b.group.position.x = nx;
      b.group.position.z = nz;
    }
    b.group.position.y = gy;

    // 车身压弯 + 车把偏转 + 轮子滚动
    const speedRatio = Math.min(1, Math.abs(b.speed) / maxMps);
    if (isCar) {
      // 四轮：轻微侧倾 ±0.06 + 悬挂起伏；四轮独立滚动、前轮转向；刹车灯/转向灯
      const targetLean = -steer * speedRatio * 0.06;
      b.lean += (targetLean - b.lean) * Math.min(1, dt * 9);
      b.group.rotation.y = b.heading;
      b.group.rotation.z = b.lean;
      // 悬挂只向上起伏（0..0.012），避免向下穿过路面使轮胎底面低于地面
      b.group.position.y = gy + 0.012 * (0.5 + 0.5 * Math.sin(this.rideElapsed * 9.5)) * speedRatio;
      const wn = rig.wheelNodes;
      b.wheelSpin += (b.speed * dt) / 0.27;
      const maxSteer = rig.maxSteer ?? 0.45;
      if (wn) {
        for (const w of [wn.rl, wn.rr]) if (w) w.rotation.x = b.wheelSpin;
        if (wn.fl) {
          wn.fl.rotation.x = b.wheelSpin;
          wn.fl.rotation.y = -steer * maxSteer * speedSign;
        }
        if (wn.fr) {
          wn.fr.rotation.x = b.wheelSpin;
          wn.fr.rotation.y = -steer * maxSteer * speedSign;
        }
      }
      const L = rig.carLights;
      if (L) {
        const braking = brake && b.speed > 0.3;
        if (L.car_taillight) L.car_taillight.emissiveIntensity = braking ? 3.5 : 1.2;
        if (L.car_headlight) L.car_headlight.emissiveIntensity = 2.2;
        const blinkOn = Math.sin(this.rideElapsed * Math.PI * 2 * 2.2) > 0 ? 3.0 : 0.2;
        if (L.car_turn_l) L.car_turn_l.emissiveIntensity = steer < -0.1 ? blinkOn : 0.15;
        if (L.car_turn_r) L.car_turn_r.emissiveIntensity = steer > 0.1 ? blinkOn : 0.15;
      }
    } else {
      const targetLean = -steer * speedRatio * 0.42;
      b.lean += (targetLean - b.lean) * Math.min(1, dt * 9);
      b.group.rotation.y = b.heading;
      b.group.rotation.z = b.lean;
      rig.steerGroup.rotation.y = -steer * 0.42 * speedSign;
      b.wheelSpin += (b.speed * dt) / rig.wheelRadius;
      rig.wheelFront.rotation.x = b.wheelSpin;
      rig.wheelRear.rotation.x = b.wheelSpin;
    }
    this.bikeAudio.setEngine(Math.min(1, Math.abs(b.speed) / maxMps), isCar ? 'car' : 'bike');

    this.position.set(b.group.position.x, gy, b.group.position.z);
    this.yaw = b.heading + Math.PI;
    this.kmh = Math.round(Math.abs(b.speed) * 3.6);

    // 骑行镜头：默认平滑跟随车尾，拖拽鼠标自由环视
    if (!this.dragging && !this.touchLookActive) {
      const targetYaw = b.heading + Math.PI;
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 2.0);
    }
    this.camDist = Math.max(this.camDist, isCar ? 8.5 : 7.0);

    if (this.viewMode === 'fpp') {
      const eyeY = gy + (isCar ? 1.35 : 1.45);
      const lookDir = new THREE.Vector3(
        Math.sin(b.heading) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        Math.cos(b.heading) * Math.cos(this.pitch)
      );
      this.camera.position.set(b.group.position.x, eyeY, b.group.position.z);
      this.camera.lookAt(this.camera.position.clone().add(lookDir.multiplyScalar(30)));
    } else if (this.viewMode === 'orbit') {
      this.orbitAngle += dt * 0.3;
      const pivot = new THREE.Vector3(b.group.position.x, gy + 1.4, b.group.position.z);
      const dist = 10.5;
      this.camera.position.set(
        pivot.x + Math.sin(this.orbitAngle) * Math.cos(0.3) * dist,
        pivot.y + Math.sin(0.3) * dist,
        pivot.z + Math.cos(this.orbitAngle) * Math.cos(0.3) * dist
      );
      this.camera.lookAt(pivot);
    } else {
      const pivot = new THREE.Vector3(b.group.position.x, gy + 1.4, b.group.position.z);
      const offset = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch) * this.camDist,
        Math.sin(this.pitch) * this.camDist,
        Math.cos(this.yaw) * Math.cos(this.pitch) * this.camDist
      );
      this.camera.position.copy(pivot).add(offset);
      this.camera.lookAt(pivot);
    }
  }
}

function hudModalOpen(): boolean {
  const el = document.getElementById('modal-backdrop');
  return Boolean(el && el.classList.contains('open'));
}
