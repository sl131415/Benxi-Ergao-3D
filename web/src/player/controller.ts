import * as THREE from 'three';
import type { AABB, CampusFrame } from '../types';
import { localToWorld, worldToLocal } from '../types';
import { toonMat } from '../render/toonMaterials';

export class PlayerController {
  public avatar: THREE.Group;
  public gliderWing: THREE.Group;
  public position = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0.28;
  public camDist = 11.5;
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
  private animTime = 0;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;

  private getHeight: (x: number, z: number) => number;
  private campusColliders: AABB[];
  private frame: CampusFrame;
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private onModeChange?: (isAerial: boolean) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    frame: CampusFrame,
    campusColliders: AABB[],
    getHeight: (x: number, z: number) => number,
    onModeChange?: (isAerial: boolean) => void
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.frame = frame;
    this.campusColliders = campusColliders;
    this.getHeight = getHeight;
    this.onModeChange = onModeChange;

    this.avatar = new THREE.Group();
    const skin = toonMat('#fde2c4');
    const shirt = toonMat('#f8fafc');
    const blazer = toonMat('#1d4ed8');
    const pants = toonMat('#1e293b');
    const hair = toonMat('#1e293b');

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.32), blazer);
    torso.position.y = 1.12;
    torso.castShadow = true;
    this.avatar.add(torso);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.34), shirt);
    collar.position.set(0, 1.32, 0.01);
    this.avatar.add(collar);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), skin);
    head.position.y = 1.76;
    head.castShadow = true;
    this.avatar.add(head);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.275, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hair
    );
    hairCap.position.set(0, 1.79, -0.02);
    this.avatar.add(hairCap);

    // Genshin-like stylized blue glider wing (appears when pressing Space again in mid-air!)
    this.gliderWing = new THREE.Group();
    this.gliderWing.position.set(0, 2.38, -0.1);
    const wingMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const leftWing = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), wingMat);
    leftWing.position.set(-0.82, 0.1, 0);
    leftWing.rotation.x = Math.PI / 2 - 0.15;
    leftWing.rotation.y = 0.2;
    const rightWing = leftWing.clone();
    rightWing.position.x = 0.82;
    rightWing.rotation.y = -0.2;
    this.gliderWing.add(leftWing, rightWing);
    this.gliderWing.visible = false;
    this.avatar.add(this.gliderWing);

    const legGeo = new THREE.BoxGeometry(0.2, 0.68, 0.22);
    this.legL = new THREE.Mesh(legGeo, pants);
    this.legL.position.set(-0.14, 0.4, 0);
    this.legL.castShadow = true;
    this.avatar.add(this.legL);

    this.legR = new THREE.Mesh(legGeo, pants);
    this.legR.position.set(0.14, 0.4, 0);
    this.legR.castShadow = true;
    this.avatar.add(this.legR);

    const armGeo = new THREE.BoxGeometry(0.16, 0.62, 0.16);
    this.armL = new THREE.Mesh(armGeo, blazer);
    this.armL.position.set(-0.37, 1.14, 0);
    this.armL.castShadow = true;
    this.avatar.add(this.armL);

    this.armR = new THREE.Mesh(armGeo, blazer);
    this.armR.position.set(0.37, 1.14, 0);
    this.armR.castShadow = true;
    this.avatar.add(this.armR);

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
        // Double-tap Space mid-air to deploy / close Wind Glider!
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
      this.pitch = Math.max(this.isAerial ? -1.35 : -0.25, Math.min(1.38, this.pitch + dy * 0.0046));
    });
    this.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camDist = Math.max(2.2, Math.min(180, this.camDist + e.deltaY * 0.018));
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
      this.camDist = Math.min(this.camDist, 16);
      this.pitch = 0.28;
    }
    this.onModeChange?.(enabled);
  }

  public teleportLocal(u: number, v: number, yawLocal = 0, aerial = false) {
    const wp = localToWorld(u, v, this.frame);
    this.teleportWorld(wp.x, wp.z, this.frame.rotationY + yawLocal, aerial);
  }

  public teleportWorld(wx: number, wz: number, worldYaw = 0, aerial = false) {
    this.isSitting = false;
    this.isGliding = false;
    this.gliderWing.visible = false;
    this.position.set(wx, aerial ? 88 : Math.max(this.getHeight(wx, wz), 0.16), wz);
    this.yaw = worldYaw;
    this.velocityY = 0;
    this.grounded = true;
    this.isAerial = aerial;
    this.avatar.visible = !aerial;
    if (aerial) {
      this.pitch = 0.62;
      this.camDist = 36;
    } else {
      this.pitch = 0.26;
      this.camDist = 11.5;
    }
    this.onModeChange?.(aerial);
  }

  private collides(nx: number, nz: number): boolean {
    const local = worldToLocal(nx, nz, this.frame);
    const pad = 0.42;
    for (const c of this.campusColliders) {
      if (
        local.u > c.minX - pad &&
        local.u < c.maxX + pad &&
        local.v > c.minZ - pad &&
        local.v < c.maxZ + pad
      ) {
        return true;
      }
    }
    return false;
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
      const minY = this.getHeight(this.position.x, this.position.z) + 2;
      this.position.y = Math.max(minY, Math.min(720, this.position.y));
    } else {
      const speed = (this.isGliding ? 16.0 : sprint ? 16.5 : 8.2) * dt;
      if (moving) {
        const len = Math.hypot(mx, mz);
        const dx = (mx / len) * speed;
        const dz = (mz / len) * speed;
        if (!this.collides(this.position.x + dx, this.position.z)) this.position.x += dx;
        if (!this.collides(this.position.x, this.position.z + dz)) this.position.z += dz;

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

      const groundY = Math.max(0.16, this.getHeight(this.position.x, this.position.z));
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocityY = 0;
        this.grounded = true;
        this.isGliding = false;
        this.gliderWing.visible = false;
      }

      if (moving && this.grounded) {
        this.animTime += dt * (sprint ? 13 : 8.5);
        const swing = Math.sin(this.animTime) * 0.65;
        this.legL.rotation.x = swing;
        this.legR.rotation.x = -swing;
        this.armL.rotation.x = -swing * 0.85;
        this.armR.rotation.x = swing * 0.85;
      } else {
        this.legL.rotation.x *= 0.82;
        this.legR.rotation.x *= 0.82;
        this.armL.rotation.x *= 0.82;
        this.armR.rotation.x *= 0.82;
      }
    }

    // Expanded open-world bounds: ±3,200m covering Mingshan Taizicheng → Xiaofang Rd → Taizi River → Pingshan!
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
      const pivot = new THREE.Vector3(this.position.x, this.position.y + 1.85, this.position.z);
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
