import * as THREE from 'three';
import { asset } from '../assetPath';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { animateAnimeCharacter, buildAnimeCharacter } from '../player/animeCharacter';
import type { AnimeCharRig } from '../player/animeCharacter';
import { groundAlignModel } from './vehicleGrounding';

/**
 * 本溪「活城市」交通系统：
 * - 循环 AI 车流/电动自行车（InstancedMesh 低 DrawCall，60FPS 友好）
 * - 红绿灯路口相位控制（红灯前减速停车）
 * - 人行道走动学生/居民 NPC（无碰撞体，绝不阻挡玩家）
 * 所有实体均为纯视觉，不注册 WalkPhysics 碰撞盒（保证 verify_paths 5/5 不受影响）。
 */

export interface TrafficLoop {
  /** 车道中心线折点（本地 u/v） */
  points: Array<{ x: number; z: number }>;
  /** 是否闭合环线 */
  closed: boolean;
  /** 巡航速度 km/h */
  speedKmh: number;
  vehicle: 'car' | 'ebike';
  count: number;
  colors?: string[];
  /** 车头朝向 +1 正向沿折线 / -1 反向 */
  direction?: 1 | -1;
  /** 相对中心线的横向偏移（米，沿行进方向右侧为正） */
  lateral?: number;
}

export interface SmartLightSpec {
  x: number;
  z: number;
  /** 相位偏移（秒） */
  offset: number;
  greenDur?: number;
  yellowDur?: number;
  redDur?: number;
}

interface Vehicle {
  s: number; // 沿折线累计里程 m
  speed: number; // m/s
  loopIdx: number;
  dir: 1 | -1;
  color: THREE.Color;
  /** 精模车型（每 4 辆里 1 辆面包车） */
  kind?: 'sedan' | 'van';
}

/** glb 车流按材质拆出的四类几何 */
interface TrafficParts {
  body?: THREE.BufferGeometry;
  glass?: THREE.BufferGeometry;
  tire?: THREE.BufferGeometry;
  light?: THREE.BufferGeometry;
}

interface GltfCarMesh {
  kind: 'sedan' | 'van';
  slot: 'body' | 'glass' | 'tire' | 'light';
  mesh: THREE.InstancedMesh;
}

const CAR_COLORS = ['#f8fafc', '#1e293b', '#dc2626', '#2563eb', '#64748b', '#059669', '#7c3aed', '#f59e0b'];
const EBIKE_COLORS = ['#0ea5e9', '#f97316', '#22c55e', '#ef4444', '#facc15'];

export class TrafficSystem {
  private vehicles: Vehicle[] = [];
  private loops: TrafficLoop[] = [];
  private lights: SmartLightSpec[] = [];
  private totalLen: number[] = [];
  private carBody!: THREE.InstancedMesh;
  private carCabin!: THREE.InstancedMesh;
  private carWheelL!: THREE.InstancedMesh;
  private carWheelR!: THREE.InstancedMesh;
  private bikeBody!: THREE.InstancedMesh;
  private bikeWheelF!: THREE.InstancedMesh;
  private bikeWheelR!: THREE.InstancedMesh;
  private riderTorso!: THREE.InstancedMesh;
  private riderHead!: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private lightGroups: THREE.Group[] = [];
  private bulbMats: THREE.MeshBasicMaterial[][] = [];
  private lastState: number[] = [];
  /** 可选：车辆离地高度采样（宏观道路起伏地形用） */
  private getHeight?: (x: number, z: number) => number;
  /** glb 精模车流（加载成功后替换旧盒子；失败为 null，旧逻辑照常工作） */
  private gltfCars: GltfCarMesh[] | null = null;
  /** 可显隐的全部车流/红绿灯对象（v0.15：用于 hero 机位临时清场，不影响其它机位） */
  private renderables: THREE.Object3D[] = [];
  private visible = true;

  constructor(scene: THREE.Object3D, lights: SmartLightSpec[], loops: TrafficLoop[], getHeight?: (x: number, z: number) => number) {
    this.scene = scene;
    this.loops = loops;
    this.lights = lights;
    this.getHeight = getHeight;
    for (const loop of loops) this.totalLen.push(this.polylineLen(loop.points));

    // —— 共享几何 + InstancedMesh（全城车流 ≈ 9 个 draw call）——
    const carN = loops.filter((l) => l.vehicle === 'car').reduce((a, l) => a + l.count, 0);
    const bikeN = loops.filter((l) => l.vehicle === 'ebike').reduce((a, l) => a + l.count, 0);

    const carBodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.15 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#9fc4d6', roughness: 0.2, transparent: true, opacity: 0.85 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#10131a', roughness: 0.9 });
    const bikeBodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.2 });
    const riderMat = new THREE.MeshStandardMaterial({ color: '#f4f5f7', roughness: 0.8 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#6a3fa0', roughness: 0.6 });
    this.carBody = this.makeInstanced(new THREE.BoxGeometry(1.9, 0.72, 4.2), carBodyMat, Math.max(1, carN));
    this.carCabin = this.makeInstanced(new THREE.BoxGeometry(1.66, 0.62, 2.2), glassMat, Math.max(1, carN));
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    this.carWheelL = this.makeInstanced(wheelGeo, tireMat, Math.max(1, carN * 2));
    this.carWheelR = this.makeInstanced(wheelGeo, tireMat, Math.max(1, carN * 2));
    const bikeWheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.09, 8);
    bikeWheelGeo.rotateZ(Math.PI / 2);
    this.bikeBody = this.makeInstanced(new THREE.BoxGeometry(0.62, 0.55, 1.75), bikeBodyMat, Math.max(1, bikeN));
    this.bikeWheelF = this.makeInstanced(bikeWheelGeo, tireMat, Math.max(1, bikeN));
    this.bikeWheelR = this.makeInstanced(bikeWheelGeo, tireMat, Math.max(1, bikeN));
    this.riderTorso = this.makeInstanced(new THREE.BoxGeometry(0.34, 0.52, 0.24), riderMat, Math.max(1, bikeN));
    this.riderHead = this.makeInstanced(new THREE.SphereGeometry(0.115, 8, 6), helmetMat, Math.max(1, bikeN));

    // 初始化车辆
    let carSeq = 0;
    loops.forEach((loop, li) => {
      const len = this.totalLen[li];
      for (let i = 0; i < loop.count; i++) {
        const dir = loop.direction ?? 1;
        this.vehicles.push({
          s: (len / loop.count) * i * dir,
          speed: 0,
          loopIdx: li,
          dir,
          color: new THREE.Color((loop.colors ?? (loop.vehicle === 'car' ? CAR_COLORS : EBIKE_COLORS))[i % (loop.colors?.length ?? 8)]),
          kind: loop.vehicle === 'car' ? (carSeq++ % 4 === 0 ? 'van' : 'sedan') : undefined,
        });
      }
    });

    // 红绿灯实体
    lights.forEach((l, li) => {
      const grp = new THREE.Group();
      grp.position.set(l.x, 0, l.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 }));
      pole.position.y = 3.1;
      grp.add(pole);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.5, 0.45), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5 }));
      box.position.set(0, 5.4, 0);
      grp.add(box);
      const mats: THREE.MeshBasicMaterial[] = [];
      ['#ef4444', '#facc15', '#22c55e'].forEach((col, i) => {
        const m = new THREE.MeshBasicMaterial({ color: col });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), m);
        bulb.position.set(0, 5.85 - i * 0.45, 0.24);
        grp.add(bulb);
        mats.push(m);
      });
      this.bulbMats.push(mats);
      this.lightGroups.push(grp);
      this.renderables.push(grp);
      this.lastState.push(-1);
      scene.add(grp);
    });

    // 异步加载 sedan / van 精模，成功后替换盒子车流
    void this.loadTrafficModels();
  }

  /** 按材质名把 glb 拆成 body/glass/tire/light 四类合并几何 */
  private extractTrafficParts(root: THREE.Object3D): TrafficParts | null {
    root.updateWorldMatrix(true, true);
    const buckets: Record<string, THREE.BufferGeometry[]> = { body: [], glass: [], tire: [], light: [] };
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const name = (mat?.name || '').toLowerCase();
      const slot = name.includes('body')
        ? 'body'
        : name.includes('glass')
          ? 'glass'
          : name.includes('tire')
            ? 'tire'
            : name.includes('light')
              ? 'light'
              : '';
      if (!slot) return;
      let g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      buckets[slot].push(g);
    });
    const out: TrafficParts = {};
    for (const slot of ['body', 'glass', 'tire', 'light'] as const) {
      const list = buckets[slot];
      if (!list.length) continue;
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (merged) out[slot] = merged;
    }
    return out.body ? out : null;
  }

  private async loadTrafficModels() {
    try {
      const loader = new GLTFLoader();
      const [sedanGltf, vanGltf] = await Promise.all([
        loader.loadAsync(asset('models/generated/traffic_sedan.glb')),
        loader.loadAsync(asset('models/generated/traffic_van.glb')),
      ]);
      // v0.15：Box3 实测每个 glb 的 min.y 并把底部校到 y=0（extractTrafficParts 会 apply matrixWorld，自动带上这一步平移）
      groundAlignModel(sedanGltf.scene);
      groundAlignModel(vanGltf.scene);
      const sedan = this.extractTrafficParts(sedanGltf.scene);
      const van = this.extractTrafficParts(vanGltf.scene);
      if (!sedan || !van) return;
      let nSedan = 0;
      let nVan = 0;
      for (const v of this.vehicles) {
        if (this.loops[v.loopIdx].vehicle !== 'car') continue;
        if (v.kind === 'van') nVan++;
        else nSedan++;
      }
      if (nSedan + nVan === 0) return;

      const mats: Record<string, THREE.Material> = {
        body: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.25 }),
        glass: new THREE.MeshStandardMaterial({ color: 0x0e1a26, roughness: 0.18, metalness: 0.45 }),
        tire: new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.9 }),
        light: new THREE.MeshStandardMaterial({ color: 0xfff2d2, emissive: 0xffd9a0, emissiveIntensity: 1.5, roughness: 0.4 }),
      };
      const created: GltfCarMesh[] = [];
      const addKind = (kind: 'sedan' | 'van', parts: TrafficParts, n: number) => {
        for (const slot of ['body', 'glass', 'tire', 'light'] as const) {
          const geo = parts[slot];
          if (!geo || n === 0) continue;
          const mesh = new THREE.InstancedMesh(geo, mats[slot], n);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          this.scene.add(mesh);
          mesh.visible = this.visible;
          created.push({ kind, slot, mesh });
          this.renderables.push(mesh);
        }
      };
      addKind('sedan', sedan, nSedan);
      addKind('van', van, nVan);
      if (!created.length) return;

      // 旧盒子车流退场
      for (const m of [this.carBody, this.carCabin, this.carWheelL, this.carWheelR]) {
        this.scene.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        m.dispose();
      }
      this.carBody = null as unknown as THREE.InstancedMesh;
      this.carCabin = null as unknown as THREE.InstancedMesh;
      this.carWheelL = null as unknown as THREE.InstancedMesh;
      this.carWheelR = null as unknown as THREE.InstancedMesh;
      this.gltfCars = created;
    } catch {
      /* 无 glb / 加载失败：保留盒子车流 */
    }
  }

  /** 精模车流：按车型分别写实例矩阵（每车型 4 个材质槽 ≤ 8 draw call） */
  private writeGltfCars(cars: Vehicle[]) {
    if (!this.gltfCars) return;
    let si = 0;
    let vi = 0;
    for (const v of cars) {
      const p = this.sampleLoop(v.loopIdx, v.s);
      // 轮胎底面（校准后 = 实例原点）落在路面：街区沥青面在本地 y=0.13，宏观道路 ribbon 在 getHeight+0.12。
      // 旧值 +0.02 是 AI 精模「吃完地面」的根因之一（盒子车是 0.14，曾比精模高 0.12）。
      const gy = (this.getHeight ? Math.max(0, this.getHeight(p.x, p.z)) : 0) + 0.13;
      this.dummy.position.set(p.x, gy, p.z);
      this.dummy.rotation.set(0, p.heading * v.dir, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      const kind = v.kind ?? 'sedan';
      const idx = kind === 'van' ? vi++ : si++;
      for (const c of this.gltfCars) {
        if (c.kind !== kind) continue;
        c.mesh.setMatrixAt(idx, this.dummy.matrix);
        if (c.slot === 'body') c.mesh.setColorAt(idx, v.color);
      }
    }
    for (const c of this.gltfCars) {
      c.mesh.count = c.kind === 'van' ? vi : si;
      c.mesh.instanceMatrix.needsUpdate = true;
      if (c.mesh.instanceColor) c.mesh.instanceColor.needsUpdate = true;
    }
  }

  private scene: THREE.Object3D;

  private makeInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    m.visible = this.visible;
    this.renderables.push(m);
    return m;
  }

  /** 显隐全部车流/红绿灯（只影响画面；update 仍照常推进循环）。v0.15 hero 机位清场用。 */
  public setVisible(visible: boolean): void {
    this.visible = visible;
    for (const o of this.renderables) o.visible = visible;
  }

  private polylineLen(points: Array<{ x: number; z: number }>): number {
    let len = 0;
    for (let i = 0; i < points.length - 1; i++) {
      len += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    }
    return len;
  }

  /** 折线里程 → 坐标/朝向（含横向车道偏移） */
  private sampleLoop(li: number, s: number): { x: number; z: number; heading: number } {
    const loop = this.loops[li];
    const len = this.totalLen[li];
    let t = ((s % len) + len) % len;
    if (!loop.closed) {
      // 非闭合：端点折返（来回摆渡）
      const span = len;
      const m = ((t % (2 * span)) + 2 * span) % (2 * span);
      t = m <= span ? m : 2 * span - m;
    }
    const pts = loop.points;
    let acc = 0;
    let result = { x: pts[0].x, z: pts[0].z, heading: 0 };
    for (let i = 0; i < pts.length - 1; i++) {
      const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      if (t <= acc + seg || i === pts.length - 2) {
        const f = seg > 1e-4 ? Math.max(0, Math.min(1, (t - acc) / seg)) : 0;
        const heading = Math.atan2(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        result = {
          x: pts[i].x + (pts[i + 1].x - pts[i].x) * f,
          z: pts[i].z + (pts[i + 1].z - pts[i].z) * f,
          heading,
        };
        break;
      }
      acc += seg;
    }
    if (loop.lateral) {
      result.x += -Math.cos(result.heading) * loop.lateral;
      result.z += Math.sin(result.heading) * loop.lateral;
    }
    return result;
  }

  /** 红绿灯相位：返回 0=红 1=绿 2=黄 */
  private lightState(li: number, t: number): number {
    const l = this.lights[li];
    const green = l.greenDur ?? 9;
    const yellow = l.yellowDur ?? 2.5;
    const red = l.redDur ?? 11;
    const cycle = green + yellow + red;
    const tt = ((t + l.offset) % cycle + cycle) % cycle;
    if (tt < green) return 1;
    if (tt < green + yellow) return 2;
    return 0;
  }

  public update(dt: number, tNow: number) {
    const dtc = Math.min(dt, 0.1);

    // 灯态
    this.lights.forEach((_, li) => {
      const st = this.lightState(li, tNow);
      if (st !== this.lastState[li]) {
        this.lastState[li] = st;
        const mats = this.bulbMats[li];
        mats[0].color.set(st === 0 ? '#ff4d4d' : '#4a1f1f');
        mats[1].color.set(st === 2 ? '#fde047' : '#4a3f14');
        mats[2].color.set(st === 1 ? '#4ade80' : '#14401f');
      }
    });

    // 车辆推进
    const cars: Vehicle[] = [];
    const bikes: Vehicle[] = [];
    this.vehicles.forEach((v, idx) => {
      const loop = this.loops[v.loopIdx];
      const cruise = loop.speedKmh / 3.6;
      const pos = this.sampleLoop(v.loopIdx, v.s);

      // 红灯检测（车辆前方 ≤18m 内有红灯 → 减速停车）
      let stop = false;
      const fx = Math.sin(pos.heading) * v.dir;
      const fz = Math.cos(pos.heading) * v.dir;
      for (let li = 0; li < this.lights.length; li++) {
        if (this.lightState(li, tNow) !== 1) {
          const l = this.lights[li];
          const dx = l.x - pos.x;
          const dz = l.z - pos.z;
          const ahead = dx * fx + dz * fz;
          const dist = Math.hypot(dx, dz);
          if (ahead > 0 && dist < 20 && dist > 0.8) {
            const maxV = Math.max(0, (dist - 1.2) * 1.4);
            v.speed = Math.min(v.speed, maxV);
            if (dist < 3.2) stop = true;
          }
        }
      }

      // 跟车距离（同环线按里程排序，简单前车跟随）
      const peers = this.vehicles.filter((o) => o !== v && o.loopIdx === v.loopIdx && o.dir === v.dir);
      for (const o of peers) {
        let gap = ((o.s - v.s) * v.dir + this.totalLen[v.loopIdx]) % this.totalLen[v.loopIdx];
        gap *= v.dir;
        if (gap > 0 && gap < 7) {
          v.speed = Math.min(v.speed, Math.max(0, o.speed));
          if (gap < 4.2) stop = true;
        }
      }

      const target = stop ? 0 : cruise;
      const accel = loop.vehicle === 'car' ? 4.6 : 5.4;
      const brake = loop.vehicle === 'car' ? 8.5 : 9.5;
      if (v.speed < target) v.speed = Math.min(target, v.speed + accel * dtc);
      else if (v.speed > target) v.speed = Math.max(target, v.speed - brake * dtc);
      v.s += v.speed * v.dir * dtc;

      if (loop.vehicle === 'car') cars.push(v);
      else bikes.push(v);
    });

    // —— 写入实例矩阵 ——
    if (this.gltfCars) {
      this.writeGltfCars(cars);
    } else {
      cars.forEach((v, i) => {
        const p = this.sampleLoop(v.loopIdx, v.s);
        this.setCar(i, p.x, p.z, p.heading * v.dir, v.color, cars.length);
      });
      this.carBody.count = Math.max(1, cars.length);
      this.carCabin.count = Math.max(1, cars.length);
      this.carWheelL.count = Math.max(1, cars.length * 2);
      this.carWheelR.count = Math.max(1, cars.length * 2);
    }

    bikes.forEach((v, i) => {
      const p = this.sampleLoop(v.loopIdx, v.s);
      this.setBike(i, p.x, p.z, p.heading * v.dir, v.color, bikes.length);
    });
    this.bikeBody.count = Math.max(1, bikes.length);
    this.bikeWheelF.count = Math.max(1, bikes.length);
    this.bikeWheelR.count = Math.max(1, bikes.length);
    this.riderTorso.count = Math.max(1, bikes.length);
    this.riderHead.count = Math.max(1, bikes.length);

    this.commit();
  }

  private setCar(i: number, x: number, z: number, heading: number, color: THREE.Color, _n: number) {
    const gy = (this.getHeight ? Math.max(0, this.getHeight(x, z)) : 0) + 0.14;
    this.dummy.position.set(x, gy, z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    this.carBody.setMatrixAt(i, this.dummy.matrix);
    this.carBody.setColorAt(i, color);
    this.carCabin.setMatrixAt(i, this.dummy.matrix);
    // 玻璃贴纸色
    const glassTint = this.color.copy(color).lerp(new THREE.Color('#9fc4d6'), 0.4);
    this.carCabin.setColorAt(i, glassTint);
    // 轮子
    this.dummy.position.set(x - 0.92, gy - 0.14 + 0.32, z - 1.25);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.updateMatrix();
    this.carWheelL.setMatrixAt(i * 2, this.dummy.matrix);
    this.dummy.position.set(x - 0.92, gy - 0.14 + 0.32, z + 1.25);
    this.dummy.updateMatrix();
    this.carWheelL.setMatrixAt(i * 2 + 1, this.dummy.matrix);
    this.dummy.position.set(x + 0.92, gy - 0.14 + 0.32, z - 1.25);
    this.dummy.updateMatrix();
    this.carWheelR.setMatrixAt(i * 2, this.dummy.matrix);
    this.dummy.position.set(x + 0.92, gy - 0.14 + 0.32, z + 1.25);
    this.dummy.updateMatrix();
    this.carWheelR.setMatrixAt(i * 2 + 1, this.dummy.matrix);
  }

  private setBike(i: number, x: number, z: number, heading: number, color: THREE.Color, _n: number) {
    const gy = (this.getHeight ? Math.max(0, this.getHeight(x, z)) : 0) + 0.34;
    this.dummy.position.set(x, gy, z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    this.bikeBody.setMatrixAt(i, this.dummy.matrix);
    this.bikeBody.setColorAt(i, color);
    this.dummy.position.set(x, gy - 0.08, z + 0.78);
    this.dummy.updateMatrix();
    this.bikeWheelF.setMatrixAt(i, this.dummy.matrix);
    this.dummy.position.set(x, gy - 0.08, z - 0.78);
    this.dummy.updateMatrix();
    this.bikeWheelR.setMatrixAt(i, this.dummy.matrix);
    this.dummy.position.set(x, gy + 0.48, z - 0.18);
    this.dummy.updateMatrix();
    this.riderTorso.setMatrixAt(i, this.dummy.matrix);
    this.dummy.position.set(x, gy + 0.94, z - 0.18);
    this.dummy.updateMatrix();
    this.riderHead.setMatrixAt(i, this.dummy.matrix);
  }

  /** 每帧更新实例缓冲（所有 count 修改后调用一次） */
  public commit() {
    const list: THREE.InstancedMesh[] = [
      this.bikeBody, this.bikeWheelF, this.bikeWheelR, this.riderTorso, this.riderHead,
    ];
    if (this.gltfCars) {
      for (const c of this.gltfCars) list.push(c.mesh);
    } else if (this.carBody) {
      list.push(this.carBody, this.carCabin, this.carWheelL, this.carWheelR);
    }
    for (const m of list) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  public dispose() {
    const list: THREE.InstancedMesh[] = [this.bikeBody, this.bikeWheelF, this.bikeWheelR, this.riderTorso, this.riderHead];
    if (this.gltfCars) for (const c of this.gltfCars) list.push(c.mesh);
    else if (this.carBody) list.push(this.carBody, this.carCabin, this.carWheelL, this.carWheelR);
    for (const m of list) if (m) this.scene.remove(m);
  }
}

// ==================== 人行道走动 NPC ====================

export interface PedestrianSpec {
  points: Array<{ x: number; z: number }>;
  speed: number;
  /** 站立方向修正（折线方向 + 此角 = 面向） */
  facingOffset?: number;
  isStudent?: boolean;
  uniform?: boolean;
  hairColor?: string;
  bagColor?: string;
  isFemale?: boolean;
  scale?: number;
}

export class PedestrianSystem {
  private items: Array<{ rig: AnimeCharRig; spec: PedestrianSpec; t: number; seg: number; dir: 1 | -1; pause: number }> = [];

  constructor(private scene: THREE.Object3D, specs: PedestrianSpec[]) {
    specs.forEach((spec) => {
      const rig = buildAnimeCharacter({
        hairColor: spec.hairColor ?? '#1e293b',
        jacketColor: '#1e3a8a',
        shirtColor: '#f8fafc',
        pantsColor: '#334155',
        bagColor: spec.bagColor ?? '#334155',
        hasBag: spec.isStudent ?? false,
        isFemaleHair: spec.isFemale ?? false,
        isSkirt: false,
        outline: false,
        scale: spec.scale ?? 1,
        uniformStyle: spec.uniform ? 'benxi' : null,
      });
      const root = rig.root.clone(true);
      rig.root = root;
      root.position.set(spec.points[0].x, 0.16, spec.points[0].z);
      root.scale.setScalar(0.92);
      this.scene.add(root);
      this.items.push({ rig, spec, t: 0, seg: 0, dir: 1, pause: 0 });
    });
  }

  public update(dt: number) {
    const dtc = Math.min(dt, 0.1);
    for (const it of this.items) {
      if (it.pause > 0) {
        it.pause -= dtc;
        animateAnimeCharacter(it.rig, dtc, 0, true, false);
        continue;
      }
      const pts = it.spec.points;
      if (pts.length < 2) continue;
      const a = pts[it.seg];
      const b = pts[(it.seg + 1) % pts.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 1e-3) {
        it.seg = (it.seg + 1) % pts.length;
        continue;
      }
      it.t += (it.spec.speed * it.dir * dtc) / segLen;
      if (it.t >= 1) {
        it.t = 0;
        if (it.seg === pts.length - 1) {
          // 端点：转身休息再折返
          it.dir = -1;
          it.pause = 2 + Math.random() * 3;
        } else if (it.seg === 0 && it.dir < 0) {
          it.dir = 1;
          it.pause = 2 + Math.random() * 3;
        } else {
          it.seg += it.dir;
        }
        continue;
      }
      const x = a.x + (b.x - a.x) * it.t;
      const z = a.z + (b.z - a.z) * it.t;
      const heading = Math.atan2(b.x - a.x, b.z - a.z);
      it.rig.root.position.set(x, 0.16, z);
      it.rig.root.rotation.y = heading + (it.spec.facingOffset ?? 0);
      animateAnimeCharacter(it.rig, dtc, 0.5, true, false);
    }
  }
}
