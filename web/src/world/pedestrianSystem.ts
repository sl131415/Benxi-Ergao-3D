import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { animateAnimeCharacter, buildAnimeCharacter } from '../player/animeCharacter';
import type { AnimeCharOptions, AnimeCharRig } from '../player/animeCharacter';
import { toonMat } from '../render/toonMaterials';

/**
 * 高性能人行道行人系统（第 4 轮 · 街区与人群线）
 *
 * 旧版（trafficSystem.ts 内）每人 clone 一整套 AnimeCharRig（几十个 mesh），30 人 ≈ 上千 draw call。
 * 新方案：
 *   1. 只用 buildAnimeCharacter 造 4 个原型（男校服学生 / 女校服学生 / 男居民 / 女居民）；
 *   2. 每个原型把「不参与动画的静态部件」按材质/顶点色合并成 1 个 mesh，头（带脸贴图）单独 1 个 + 头发 1 个；
 *      四肢每个关节组（大臂 / 前臂 / 大腿 / 小腿）各合并成 1 个 mesh → 每原型 11 个 part；
 *   3. 每个原型每个 part 只建 1 个 InstancedMesh（4 原型 × 11 = 44 个 draw call 撑起全部 28~30 人）；
 *   4. 每个行人只持有一套轻量「骨架 Group」（无 mesh），每帧照常调用 animateAnimeCharacter 摆臂摆腿，
 *      再把各关节组的 matrixWorld 写进对应 InstancedMesh 的实例矩阵。
 *
 * 行为逻辑与旧版一致：折线巡逻、端点折返 + 随机停顿 2~5s、root.position.y = 0.16、
 * rotation.y = heading + facingOffset；额外给每人随机初始 t / 段 / 方向 / 步频相位与 ±10% 速度抖动，避免齐步走。
 * 纯视觉，无碰撞体，不阻挡任何 verify_paths 路径。
 */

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

type ProtoKey = 'studentM' | 'studentF' | 'residentM' | 'residentF';

const PROTOTYPE_DEFS: Array<{ key: ProtoKey; opts: AnimeCharOptions }> = [
  {
    key: 'studentM',
    opts: {
      uniformStyle: 'benxi',
      hasBag: true,
      isFemaleHair: false,
      outline: false,
      hairColor: '#1b1b24',
      bagColor: '#1e3a8a',
      scale: 1,
    },
  },
  {
    key: 'studentF',
    opts: {
      uniformStyle: 'benxi',
      hasBag: true,
      isFemaleHair: true,
      outline: false,
      hairColor: '#2a1c1a',
      bagColor: '#6d28d9',
      scale: 1,
    },
  },
  {
    key: 'residentM',
    opts: {
      uniformStyle: null,
      hasBag: false,
      isFemaleHair: false,
      outline: false,
      hairColor: '#2b2b2b',
      jacketColor: '#1e3a8a',
      shirtColor: '#f8fafc',
      pantsColor: '#334155',
      scale: 1,
    },
  },
  {
    key: 'residentF',
    opts: {
      uniformStyle: null,
      hasBag: false,
      isFemaleHair: true,
      outline: false,
      hairColor: '#3b2a24',
      jacketColor: '#1e3a8a',
      shirtColor: '#f8fafc',
      pantsColor: '#334155',
      scale: 1,
    },
  },
];

/** 合并后的静态部件统一用「白底 + 顶点色」卡通材质（与各自原 toonMat 颜色一致） */
const vertexColorToonMat = toonMat('#ffffff', { vertexColors: true });

interface ProtoPart {
  /** 该部件跟随的关节组（几何体已烘焙到该组局部坐标） */
  group: THREE.Group;
  /** 对应 cloneSkeleton 里的关节槽位（0..9，见 SKEL_SLOTS） */
  slot: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** 关节槽位顺序：与 buildPrototype 的 groups 一一对应，writeItem 用它从克隆骨架取动画矩阵 */
const SKEL_SLOTS: Array<(r: AnimeCharRig) => THREE.Group> = [
  (r) => r.bodyGroup,
  (r) => r.headGroup,
  (r) => r.armL,
  (r) => r.forearmL,
  (r) => r.armR,
  (r) => r.forearmR,
  (r) => r.legL,
  (r) => r.calfL,
  (r) => r.legR,
  (r) => r.calfR,
];

interface ProtoDef {
  key: ProtoKey;
  parts: ProtoPart[];
  /** 仅保留 Group 的干净骨架模板（用于克隆） */
  skel: AnimeCharRig;
  inst: THREE.InstancedMesh[];
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function protoKeyOf(spec: PedestrianSpec): ProtoKey {
  const student = !!(spec.uniform || spec.isStudent);
  if (student) return spec.isFemale ? 'studentF' : 'studentM';
  return spec.isFemale ? 'residentF' : 'residentM';
}

/**
 * 把一个 buildAnimeCharacter 原型拆成 11 个可实例化的合并部件：
 *   bodyGroup(1) + headGroup(脸 1 + 头发/脖颈 1) + 左右大臂/前臂/大腿/小腿(各 1) = 11
 */
function buildPrototype(key: ProtoKey, opts: AnimeCharOptions): ProtoDef {
  const rig = buildAnimeCharacter({ ...opts, outline: false, scale: 1 });
  rig.root.updateMatrixWorld(true);

  const parts: ProtoPart[] = [];
  // [关节组, 其下需要继续保留为独立关节的子组]（其余直接子网格全部合并进本组）
  const groups: Array<[THREE.Group, THREE.Group[]]> = [
    [rig.bodyGroup, [rig.headGroup, rig.armL, rig.armR, rig.legL, rig.legR]],
    [rig.headGroup, []],
    [rig.armL, [rig.forearmL]],
    [rig.forearmL, []],
    [rig.armR, [rig.forearmR]],
    [rig.forearmR, []],
    [rig.legL, [rig.calfL]],
    [rig.calfL, []],
    [rig.legR, [rig.calfR]],
    [rig.calfR, []],
  ];

  for (let gi = 0; gi < groups.length; gi++) {
    const [grp] = groups[gi];
    const meshes = grp.children.filter(
      (c): c is THREE.Mesh => (c as THREE.Mesh).isMesh === true && c.visible
    );
    const vcGeos: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      m.updateMatrix();
      const g = m.geometry.clone().toNonIndexed();
      g.applyMatrix4(m.matrix);
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshToonMaterial;
      if (mat.map) {
        // 带贴图的头部脸面：单独保留原材质（保留表情贴图）
        parts.push({ group: grp, slot: gi, geometry: g, material: mat });
      } else {
        const col = mat.color;
        const count = g.attributes.position.count;
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          arr[i * 3] = col.r;
          arr[i * 3 + 1] = col.g;
          arr[i * 3 + 2] = col.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        vcGeos.push(g);
      }
      grp.remove(m);
    }
    if (vcGeos.length) {
      const merged = mergeGeometries(vcGeos, false);
      if (merged) {
        for (const g of vcGeos) g.dispose();
        parts.push({ group: grp, slot: gi, geometry: merged, material: vertexColorToonMat });
      } else {
        console.warn('[PedestrianSystem] mergeGeometries 失败，退回不合并:', key);
        // 极端兜底：逐网格单独成 part（仍能正常动画）
        for (const g of vcGeos) parts.push({ group: grp, slot: gi, geometry: g, material: vertexColorToonMat });
      }
    }
  }
  return { key, parts, skel: rig, inst: [] };
}

/** 从原型模板克隆一套只含 Group 的轻量骨架（与 AnimeCharRig 接口完全一致，可交给 animateAnimeCharacter） */
function cloneSkeleton(src: AnimeCharRig): AnimeCharRig {
  const root = new THREE.Group();
  root.position.copy(src.root.position);
  root.scale.copy(src.root.scale);
  const bodyGroup = new THREE.Group();
  bodyGroup.position.copy(src.bodyGroup.position);
  bodyGroup.quaternion.copy(src.bodyGroup.quaternion);
  root.add(bodyGroup);
  const headGroup = new THREE.Group();
  headGroup.position.copy(src.headGroup.position);
  headGroup.quaternion.copy(src.headGroup.quaternion);
  bodyGroup.add(headGroup);
  const mk = (s: THREE.Group, parent: THREE.Group): THREE.Group => {
    const g = new THREE.Group();
    g.position.copy(s.position);
    g.quaternion.copy(s.quaternion);
    parent.add(g);
    return g;
  };
  const armL = mk(src.armL, bodyGroup);
  const forearmL = mk(src.forearmL, armL);
  const armR = mk(src.armR, bodyGroup);
  const forearmR = mk(src.forearmR, armR);
  const legL = mk(src.legL, bodyGroup);
  const calfL = mk(src.calfL, legL);
  const legR = mk(src.legR, bodyGroup);
  const calfR = mk(src.calfR, legR);
  return {
    root,
    bodyGroup,
    headGroup,
    armL,
    armR,
    forearmL,
    forearmR,
    legL,
    legR,
    calfL,
    calfR,
    animPhase: 0,
  };
}

interface PedItem {
  skel: AnimeCharRig;
  spec: PedestrianSpec;
  proto: ProtoDef;
  instIdx: number;
  /** 当前所在折线段（0..points.length-2） */
  seg: number;
  /** 段内参数 0..1 */
  t: number;
  /** 沿折线正向 +1 / 反向 -1 */
  dir: 1 | -1;
  /** 端点停顿剩余秒数 */
  pause: number;
  /** 本实例实际步速（含 ±10% 抖动） */
  speed: number;
  /** v1.0.0：受击弹飞状态（0=正常巡游；>0 剩余秒数，5秒拍土恢复） */
  hitT?: number; hitX?: number; hitZ?: number; hitVx?: number; hitVz?: number; hitRot?: number; hitY?: number; hitBaseRotY?: number;
}

export class PedestrianSystem {
  private items: PedItem[] = [];
  private protos: ProtoDef[] = [];
  /** 每原型 part 数（诊断/汇报用） */
  public readonly partCounts: Record<string, number> = {};
  /** 每原型实例数 */
  public readonly instanceCounts: Record<string, number> = {};

  constructor(private scene: THREE.Object3D, specs: PedestrianSpec[]) {
    const grouped = new Map<ProtoKey, number[]>();
    specs.forEach((s, i) => {
      const k = protoKeyOf(s);
      const arr = grouped.get(k);
      if (arr) arr.push(i);
      else grouped.set(k, [i]);
    });

    for (const def of PROTOTYPE_DEFS) {
      const idxs = grouped.get(def.key);
      if (!idxs || !idxs.length) continue;
      const proto = buildPrototype(def.key, def.opts);
      this.partCounts[def.key] = proto.parts.length;
      this.instanceCounts[def.key] = idxs.length;

      for (const part of proto.parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, idxs.length);
        im.name = `ped_${def.key}`;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.castShadow = true;
        im.receiveShadow = true;
        this.scene.add(im);
        proto.inst.push(im);
      }

      idxs.forEach((specIdx, instIdx) => {
        const spec = specs[specIdx];
        const skel = cloneSkeleton(proto.skel);
        skel.root.scale.setScalar(0.92 * (spec.scale ?? 1));
        skel.animPhase = hash01(specIdx * 17.31 + 0.7) * Math.PI * 2;
        const nSeg = Math.max(1, spec.points.length - 1);
        const item: PedItem = {
          skel,
          spec,
          proto,
          instIdx,
          seg: Math.min(nSeg - 1, Math.floor(hash01(specIdx * 3.17 + 0.37) * nSeg)),
          t: hash01(specIdx * 7.13 + 1.7),
          dir: hash01(specIdx * 5.71 + 2.9) > 0.5 ? 1 : -1,
          pause: 0,
          speed: spec.speed * (0.9 + 0.2 * hash01(specIdx * 11.3 + 4.1)),
        };
        if (spec.points.length >= 2) {
          this.pose(item, 0, 0.5);
          this.writeItem(item);
        }
        this.items.push(item);
      });
      this.protos.push(proto);
    }
  }

  /** 按当前 (seg, t, dir) 落位并推进骨骼动画 */
  private pose(it: PedItem, dtc: number, walkRatio: number) {
    const pts = it.spec.points;
    const a = pts[it.seg];
    const b = pts[it.seg + 1];
    const x = a.x + (b.x - a.x) * it.t;
    const z = a.z + (b.z - a.z) * it.t;
    const heading = Math.atan2((b.x - a.x) * it.dir, (b.z - a.z) * it.dir);
    it.skel.root.position.set(x, 0.16, z);
    it.skel.root.rotation.y = heading + (it.spec.facingOffset ?? 0);
    animateAnimeCharacter(it.skel, dtc, walkRatio, true, false);
  }

  /** 把该行人各关节组的世界矩阵写进对应 InstancedMesh 的实例槽（取克隆骨架的动画矩阵） */
  private writeItem(it: PedItem) {
    it.skel.root.updateMatrixWorld(true);
    const { parts, inst } = it.proto;
    for (let p = 0; p < parts.length; p++) {
      const grp = SKEL_SLOTS[parts[p].slot](it.skel);
      inst[p].setMatrixAt(it.instIdx, grp.matrixWorld);
    }
  }

  public update(dt: number) {
    const dtc = Math.min(dt, 0.1);
    for (const it of this.items) {
      const pts = it.spec.points;
      if (pts.length < 2) continue;
      if (it.hitT && it.hitT > 0) {
        it.hitT -= dtc; const age = 5 - it.hitT;
        if (age < 1.05) { const k = 1 - age / 1.05; it.hitX! += it.hitVx! * dtc; it.hitZ! += it.hitVz! * dtc; it.hitVx = it.hitVx! * (1 - 2.2 * dtc); it.hitVz = it.hitVz! * (1 - 2.2 * dtc); it.hitY = Math.sin(Math.min(1, age / 1.05) * Math.PI) * 1.15; it.hitRot = it.hitRot! - dtc * 5.2; }
        else if (age < 4.25) { it.hitY = 0.18; it.hitRot = -1.45; }
        else { const q = Math.min(1, (age - 4.25) / .75); it.hitY = 0.18 * (1 - q); it.hitRot = -1.45 * (1 - q); }
        const r = it.skel.root; r.position.set(it.hitX!, .16 + (it.hitY ?? 0), it.hitZ!); r.rotation.set(it.hitRot ?? 0, it.hitBaseRotY ?? 0, 0); animateAnimeCharacter(it.skel, dtc, 0, true, false); this.writeItem(it);
        if (it.hitT <= 0) { it.hitT = 0; r.rotation.set(0, it.hitBaseRotY ?? 0, 0); it.pause = .25; }
        continue;
      }
      if (it.pause > 0) {
        it.pause -= dtc;
        animateAnimeCharacter(it.skel, dtc, 0, true, false);
        this.writeItem(it);
        continue;
      }
      const nSeg = pts.length - 1;
      if (it.seg < 0 || it.seg >= nSeg) it.seg = 0;
      const a = pts[it.seg];
      const b = pts[it.seg + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 1e-3) {
        it.seg = (it.seg + 1) % nSeg;
        continue;
      }
      it.t += (it.speed * it.dir * dtc) / segLen;
      if (it.t >= 1) {
        if (it.seg < nSeg - 1) {
          it.seg += 1;
          it.t = 0;
        } else {
          // 到达终点：折返 + 随机停顿 2~5s
          it.t = 1;
          it.dir = -1;
          it.pause = 2 + Math.random() * 3;
        }
      } else if (it.t <= 0) {
        if (it.seg > 0) {
          it.seg -= 1;
          it.t = 1;
        } else {
          // 回到起点：折返 + 随机停顿 2~5s
          it.t = 0;
          it.dir = 1;
          it.pause = 2 + Math.random() * 3;
        }
      }
      this.pose(it, dtc, 0.5);
      this.writeItem(it);
    }
    for (const proto of this.protos) {
      for (const im of proto.inst) im.instanceMatrix.needsUpdate = true;
    }
  }
  /** 全城任意街头/校园行人受击：弧内扫射 → 击退弹飞、翻滚躺倒、5秒拍土继续巡游；0新增Mesh/DrawCall/PointLight */
  public debugPositions(): Array<{ x: number; z: number }> { return this.items.map((it) => { const p = it.spec.points, a = p[Math.max(0, Math.min(it.seg, p.length - 2))], b = p[Math.max(1, Math.min(it.seg + 1, p.length - 1))]; return { x: a.x + (b.x - a.x) * it.t, z: a.z + (b.z - a.z) * it.t }; }); }
  public hitInArea(px: number, pz: number, fx: number, fz: number, range: number, arc: number, knock: number, isLaunch = false): Array<{ x: number; z: number }> {
    const hits: Array<{ x: number; z: number }> = [];
    for (const it of this.items) {
      if (it.hitT && it.hitT > 0) continue; const pts = it.spec.points; if (pts.length < 2) continue;
      const a = pts[Math.max(0, Math.min(it.seg, pts.length - 2))], b = pts[Math.max(1, Math.min(it.seg + 1, pts.length - 1))];
      const x = a.x + (b.x - a.x) * it.t, z = a.z + (b.z - a.z) * it.t; const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); if (d > range) continue;
      const dot = d < .05 ? 1 : (dx * fx + dz * fz) / d; if (dot < arc) continue;
      const vx = (fx * .65 + dx / (d || 1) * .35), vz = (fz * .65 + dz / (d || 1) * .35); const sp = Math.min(12, Math.max(2.8, knock * 1.35));
      it.hitT = 5; it.hitX = x; it.hitZ = z; it.hitVx = vx * sp; it.hitVz = vz * sp; it.hitY = 0; it.hitRot = 0; it.hitBaseRotY = it.skel.root.rotation.y; hits.push({ x, z });
    }
    return hits;
  }
}
