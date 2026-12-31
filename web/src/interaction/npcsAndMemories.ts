import * as THREE from 'three';
import type { CampusFrame, MemoryItem, NpcSpec } from '../types';
import { localToWorld } from '../types';
import { createNameTagSprite } from '../render/toonMaterials';
import { animateAnimeCharacter, buildAnimeCharacter } from '../player/animeCharacter';
import type { AnimeCharOptions, AnimeCharRig } from '../player/animeCharacter';

/** 每个 NPC 的专属外观（发型 / 性别 / 背包 / 配饰色），未列出的走默认 */
const NPC_LOOKS: Record<string, Partial<AnimeCharOptions>> = {
  // 老张 · 校门保安：蓝保安服 + 花白短发 + 老花镜 + 荧光黄袖标/鞋条
  guard_zhang: {
    hairStyle: 'short',
    eyeColor: '#475569',
    hasGlasses: true,
    hasBag: false,
    accentColor: '#facc15',
    hairColor: '#4b5563',
  },
  // 李老师 · 班主任：深灰西装 + 黑短发 + 眼镜 + 红领带
  teacher_li: {
    hairStyle: 'short',
    eyeColor: '#0f766e',
    hasGlasses: true,
    hasBag: false,
    accentColor: '#b91c1c',
    hairColor: '#1f2937',
  },
  // 小陈 · 老同学：本溪紫色校服 + 天蓝双肩包 + 运动橙鞋条 + 黑色短发
  classmate_chen: {
    hairStyle: 'short',
    eyeColor: '#1d4ed8',
    hasBag: true,
    bagColor: '#0ea5e9',
    accentColor: '#f97316',
    hairColor: '#111827',
  },
  // 王阿姨 · 食堂 1 号窗：红围裙 + 低马尾 + 琥珀色发圈 + 温柔紫瞳
  auntie_wang: {
    hairStyle: 'ponytail',
    eyeColor: '#7c3aed',
    hairTieColor: '#f59e0b',
    hasBag: false,
    accentColor: '#fde68a',
    hairColor: '#374151',
  },
  // 赵老师 · 艺术中心：紫色针织衫 + 双马尾 + 粉色发圈 + 青绿瞳
  teacher_zhao: {
    hairStyle: 'twin',
    eyeColor: '#0d9488',
    hairTieColor: '#f472b6',
    hasBag: false,
    accentColor: '#f9a8d4',
    hairColor: '#1f2937',
  },
  // 刘叔 · 文具小卖部：墨绿夹克 + 灰白短发 + 眼镜 + 亮黄鞋条
  shopkeeper_liu: {
    hairStyle: 'short',
    eyeColor: '#334155',
    hasGlasses: true,
    hasBag: false,
    accentColor: '#facc15',
    hairColor: '#4b5563',
  },
};

export interface InteractiveNpc {
  spec: NpcSpec & { y?: number; isFemale?: boolean };
  rig: AnimeCharRig;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
  hitT?: number; hitDX?: number; hitDZ?: number; hitRot?: number;
}

export interface InteractiveMemory {
  item: MemoryItem;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

export function buildNpcsAndMemories(
  scene: THREE.Scene,
  frame: CampusFrame,
  npcSpecs: Array<NpcSpec & { y?: number; isFemale?: boolean }>,
  memories: MemoryItem[],
  getHeight: (x: number, z: number) => number
) {
  const npcs: InteractiveNpc[] = [];
  const memoryMarkers: InteractiveMemory[] = [];
  const group = new THREE.Group();
  group.name = 'interactables';

  // 王阿姨站位与 parcel.npcs 原始坐标 (56.5, 89) 对齐（地下 -2F 食堂/球馆北侧空地，地面 y=-8），
  // 这样 storySystem 的「打饭不抖勺」互动点与她的可见位置一致。
  const npcPosOverrides: Record<string, { u: number; v: number }> = {};

  for (const spec of npcSpecs) {
    const pos = npcPosOverrides[spec.id] ?? { u: spec.u, v: spec.v };
    const wp = localToWorld(pos.u, pos.v, frame);
    const gy = spec.y !== undefined ? spec.y : Math.max(0.16, getHeight(wp.x, wp.z));
    // 学生类 NPC（如小陈）穿 1:1 本溪二高紫色校服；教职工保留职业装配色
    const isStudentNpc = /学生|同学/.test(spec.role);
    const look = NPC_LOOKS[spec.id] ?? {};
    const rig = buildAnimeCharacter({
      jacketColor: spec.shirtColor,
      pantsColor: spec.pantsColor,
      hairColor: spec.hairColor,
      hasBag: false,
      isFemaleHair: Boolean(spec.isFemale),
      isSkirt: Boolean(spec.isFemale) && !isStudentNpc,
      outline: true,
      uniformStyle: isStudentNpc ? 'benxi' : null,
      ...look,
    });
    const mesh = rig.root;
    mesh.position.set(wp.x, gy, wp.z);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    mesh.add(ring);

    const tag = createNameTagSprite(spec.name, '靠近按 E 聊天', '#38bdf8');
    tag.position.set(0, 2.3, 0);
    mesh.add(tag);

    group.add(mesh);
    npcs.push({ spec, rig, mesh, worldPos: new THREE.Vector3(wp.x, gy, wp.z) });
  }

  const addMemoryMesh = (item: MemoryItem) => {
    const wp =
      item.u !== undefined && item.v !== undefined
        ? localToWorld(item.u, item.v, frame)
        : { x: item.x ?? 0, z: item.z ?? 0 };
    const gy = Math.max(0.16, getHeight(wp.x, wp.z));

    const mGroup = new THREE.Group();
    mGroup.position.set(wp.x, gy, wp.z);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    crystal.position.y = 1.05;
    crystal.name = 'crystal';
    mGroup.add(crystal);

    const base = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.45, 24),
      new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide, transparent: true, opacity: 0.62 })
    );
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.08;
    mGroup.add(base);

    const tag = createNameTagSprite(`★ ${item.title}`, '按 E 查看/留言', '#facc15');
    tag.position.set(0, 1.72, 0);
    tag.scale.set(2.3, 0.48, 1);
    mGroup.add(tag);

    group.add(mGroup);
    memoryMarkers.push({ item, mesh: mGroup, worldPos: new THREE.Vector3(wp.x, gy, wp.z) });
  };

  for (const m of memories) addMemoryMesh(m);
  scene.add(group);

  const update = (time: number, dt: number, playerPos: THREE.Vector3) => {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc.hitT && npc.hitT > 0) {
        npc.hitT -= dt; const age = 5 - npc.hitT; const q = Math.min(1, age / .22); const rec = Math.max(0, Math.min(1, (npc.hitT - .4) / 1.2));
        npc.mesh.position.set(npc.worldPos.x + (npc.hitDX ?? 0) * q, npc.worldPos.y + Math.sin(Math.min(1, age / .8) * Math.PI) * .22 * rec, npc.worldPos.z + (npc.hitDZ ?? 0) * q);
        npc.mesh.rotation.x = -.34 * rec; npc.mesh.rotation.z = (npc.hitRot ?? 0) * rec;
        animateAnimeCharacter(npc.rig, dt, 0, true, false);
        if (npc.hitT <= 0) { npc.hitT = 0; npc.mesh.position.set(npc.worldPos.x, npc.worldPos.y, npc.worldPos.z); npc.mesh.rotation.x = 0; npc.mesh.rotation.z = 0; }
        continue;
      }
      animateAnimeCharacter(npc.rig, dt, 0, true, false);
      const dist = playerPos.distanceTo(npc.worldPos);
      if (dist < 14) {
        npc.mesh.rotation.y = Math.atan2(playerPos.x - npc.worldPos.x, playerPos.z - npc.worldPos.z);
      }
    }
    for (let i = 0; i < memoryMarkers.length; i++) {
      const mm = memoryMarkers[i];
      const cry = mm.mesh.getObjectByName('crystal');
      if (cry) {
        cry.rotation.y = time * 1.6 + i;
        cry.position.y = 1.05 + Math.sin(time * 2.6 + i) * 0.1;
      }
    }
  };

  /** 6 名剧情 NPC 统一受击：后仰歪头 + 击退位移 + 本溪味吐槽；5秒归位，worldPos 不变，E 对话与主线始终可用 */
  const hitInArea = (px: number, pz: number, fx: number, fz: number, range: number, arc: number, knock: number, isLaunch = false): Array<{ x: number; z: number; name: string; line: string }> => {
    const lines: Record<string, string> = { guard_zhang: '小伙子练过啊！校牌拿出来！', classmate_chen: '别打了兄弟，走，打球去！', auntie_wang: '敢碰阿姨？明天打饭手抖两下！', teacher_li: '上课铃都响了，还在这儿耍拳？', teacher_zhao: '脾气这么冲，来艺术中心画两小时冷静一下。', shopkeeper_liu: '打坏一包辣条，可是要原价赔的啊！' };
    const out: Array<{ x: number; z: number; name: string; line: string }> = [];
    for (const npc of npcs) { if (npc.hitT && npc.hitT > 0) continue; const dx = npc.worldPos.x - px, dz = npc.worldPos.z - pz, d = Math.hypot(dx, dz); if (d > range) continue; const dot = d < .05 ? 1 : (dx * fx + dz * fz) / d; if (dot < arc) continue; const id = npc.spec.id; const vx = (dx / (d || 1)) * knock, vz = (dz / (d || 1)) * knock; npc.hitT = 5; npc.hitDX = vx; npc.hitDZ = vz; npc.hitRot = (id === 'auntie_wang' || npc.spec.isFemale) ? .36 : -.28; out.push({ x: npc.worldPos.x, z: npc.worldPos.z, name: npc.spec.name, line: lines[id] || '哎呀！小伙子的拳脚有点东西啊！' }); }
    return out;
  };
  return { npcs, memoryMarkers, addMemoryMesh, update, hitInArea };
}
