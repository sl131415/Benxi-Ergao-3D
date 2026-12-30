import * as THREE from 'three';
import type { CampusFrame } from '../types';
import { localToWorld, worldToLocal } from '../types';
import { animateAnimeCharacter, buildAnimeCharacter } from './animeCharacter';
import type { AnimeCharRig } from './animeCharacter';
import { VrmAvatarManager } from './vrmCharacter';
import type { WalkPhysics } from './walkPhysics';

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

  private sitLookTarget: THREE.Vector3 | null = null;
  private savedPosBeforeSit = new THREE.Vector3();
  private velocityY = 0;
  private grounded = true;
  private keys = new Set<string>();
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private getHeight: (x: number, z: number) => number;
  private physics: WalkPhysics;
  private frame: CampusFrame;
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private onModeChange?: (isAerial: boolean) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    frame: CampusFrame,
    physics: WalkPhysics,
    getHeight: (x: number, z: number) => number,
    onModeChange?: (isAerial: boolean) => void
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.frame = frame;
    this.physics = physics;
    this.getHeight = getHeight;
    this.onModeChange = onModeChange;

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
    void this.switchVrmModel('/models/vrm/student_boy.vrm');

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
      if (code === 'KeyF' && !this.isSitting) {
        this.setAerial(!this.isAerial);
      } else if (code === 'Space' && isFresh && !this.isAerial && !this.isSitting && !this.grounded) {
        this.isGliding = !this.isGliding;
        this.gliderWing.visible = this.isGliding;
      } else if (this.isSitting && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(code)) {
        this.standUp();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    this.domElement.addEventListener('pointerdown', (e) => {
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

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { mx += forward.x; mz += forward.z; }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { mx -= forward.x; mz -= forward.z; }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { mx += right.x; mz += right.z; }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { mx -= right.x; mz -= right.z; }

    const moving = Math.hypot(mx, mz) > 0.01;
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    if (this.isAerial) {
      const speed = (sprint ? 160 : 58) * dt;
      if (moving) {
        const len = Math.hypot(mx, mz);
        this.position.x += (mx / len) * speed;
        this.position.z += (mz / len) * speed;
      }
      if (this.keys.has('Space') || this.keys.has('KeyQ')) this.position.y += speed * 0.78;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) this.position.y -= speed * 0.78;
      const minY = -10.0;
      this.position.y = Math.max(minY, Math.min(720, this.position.y));
    } else {
      const speed = (this.isGliding ? 16.0 : sprint ? 14.5 : 7.6) * dt;
      if (moving) {
        const len = Math.hypot(mx, mz);
        const dx = (mx / len) * speed;
        const dz = (mz / len) * speed;
        if (!this.collidesAt(this.position.x + dx, this.position.z, this.position.y)) this.position.x += dx;
        if (!this.collidesAt(this.position.x, this.position.z + dz, this.position.y)) this.position.z += dz;

        const targetFacing = Math.atan2(dx, dz);
        let diff = targetFacing - this.avatar.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.avatar.rotation.y += diff * Math.min(1, dt * 12);
      }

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
}
