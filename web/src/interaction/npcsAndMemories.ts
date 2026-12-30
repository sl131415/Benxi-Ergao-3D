import * as THREE from 'three';
import type { CampusFrame, MemoryItem, NpcSpec } from '../types';
import { localToWorld } from '../types';
import { createNameTagSprite } from '../render/toonMaterials';
import { animateAnimeCharacter, buildAnimeCharacter } from '../player/animeCharacter';
import type { AnimeCharRig } from '../player/animeCharacter';

export interface InteractiveNpc {
  spec: NpcSpec & { y?: number; isFemale?: boolean };
  rig: AnimeCharRig;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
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

  // 地下城 V2 扩建后：王阿姨随食堂 1 号窗迁至新北墙打饭位（原坐标已落在室内篮球馆内）
  const npcPosOverrides: Record<string, { u: number; v: number }> = {
    王阿姨: { u: 12.0, v: 73.5 },
  };

  for (const spec of npcSpecs) {
    const pos = npcPosOverrides[spec.name] ?? { u: spec.u, v: spec.v };
    const wp = localToWorld(pos.u, pos.v, frame);
    const gy = spec.y !== undefined ? spec.y : Math.max(0.16, getHeight(wp.x, wp.z));
    // 学生类 NPC（如小陈）穿 1:1 本溪二高紫色校服；教职工保留职业装配色
    const isStudentNpc = /学生|同学/.test(spec.role);
    const rig = buildAnimeCharacter({
      jacketColor: spec.shirtColor,
      pantsColor: spec.pantsColor,
      hairColor: spec.hairColor,
      hasBag: false,
      isFemaleHair: Boolean(spec.isFemale),
      isSkirt: Boolean(spec.isFemale) && !isStudentNpc,
      outline: true,
      uniformStyle: isStudentNpc ? 'benxi' : null,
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

  return { npcs, memoryMarkers, addMemoryMesh, update };
}
