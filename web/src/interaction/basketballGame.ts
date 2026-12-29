import * as THREE from 'three';
import { toonMat } from '../render/toonMaterials';

interface FlyingBall {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  target: THREE.Vector3;
  t: number;
  duration: number;
  made: boolean;
}

/**
 * Interactive playground basketball mini-game:
 * Walk near any of the 12 green outdoor hoops and press E to shoot a 3D parabolic basketball!
 */
export class BasketballGame {
  private balls: FlyingBall[] = [];
  private ballGeo = new THREE.SphereGeometry(0.18, 12, 10);
  private ballMat = toonMat('#ea580c');
  public score = 0;
  public attempts = 0;
  public streak = 0;
  private lastResultMsg = '';
  private msgTimer = 0;

  constructor(private scene: THREE.Scene, public hoopWorldPositions: THREE.Vector3[]) {}

  public findNearestHoop(playerPos: THREE.Vector3, maxDist = 11.5): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let bd = maxDist;
    for (const h of this.hoopWorldPositions) {
      const d = Math.hypot(playerPos.x - h.x, playerPos.z - h.z);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  public shoot(fromPos: THREE.Vector3, hoop: THREE.Vector3) {
    const start = new THREE.Vector3(fromPos.x, fromPos.y + 1.8, fromPos.z);
    const dist = Math.hypot(fromPos.x - hoop.x, fromPos.z - hoop.z);
    const hitChance = dist < 6.5 ? 0.82 : dist < 9.5 ? 0.65 : 0.45;
    const made = Math.random() < hitChance;
    const target = hoop.clone();
    if (!made) {
      target.x += (Math.random() - 0.5) * 0.8;
      target.z += (Math.random() - 0.5) * 0.8;
    }

    const mesh = new THREE.Mesh(this.ballGeo, this.ballMat);
    mesh.position.copy(start);
    mesh.castShadow = true;
    this.scene.add(mesh);

    this.attempts++;
    this.balls.push({ mesh, start, target, t: 0, duration: 0.78 + dist * 0.04, made });
  }

  public update(dt: number): string | null {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.t += dt;
      const u = Math.min(1, b.t / b.duration);
      const x = THREE.MathUtils.lerp(b.start.x, b.target.x, u);
      const z = THREE.MathUtils.lerp(b.start.z, b.target.z, u);
      const baseY = THREE.MathUtils.lerp(b.start.y, b.target.y, u);
      const arc = Math.sin(u * Math.PI) * 3.1;
      b.mesh.position.set(x, baseY + arc, z);
      b.mesh.rotation.x += dt * 10;

      if (u >= 1) {
        if (b.made) {
          this.score++;
          this.streak++;
          this.lastResultMsg = `空心命中！总计 ${this.score}/${this.attempts}（连进 ${this.streak} 球）`;
        } else {
          this.streak = 0;
          this.lastResultMsg = `打铁啦！再按 E 再投一球（${this.score}/${this.attempts}）`;
        }
        this.msgTimer = 2.6;
        this.scene.remove(b.mesh);
        this.balls.splice(i, 1);
      }
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      return this.lastResultMsg;
    }
    return null;
  }
}
