import * as THREE from 'three';
import type { CampusFrame, MemoryItem, NpcSpec } from '../types';
import { localToWorld } from '../types';
import { createNameTagSprite, toonMat } from '../render/toonMaterials';

export interface InteractiveNpc {
  spec: NpcSpec;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

export interface InteractiveMemory {
  item: MemoryItem;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

function createNpcCharacter(spec: NpcSpec): THREE.Group {
  const g = new THREE.Group();
  const skin = toonMat('#fde2c4');
  const shirt = toonMat(spec.shirtColor);
  const pants = toonMat(spec.pantsColor);
  const hair = toonMat(spec.hairColor);

  const legGeo = new THREE.BoxGeometry(0.2, 0.72, 0.22);
  const l1 = new THREE.Mesh(legGeo, pants);
  l1.position.set(-0.14, 0.36, 0);
  l1.castShadow = true;
  g.add(l1);
  const l2 = l1.clone();
  l2.position.x = 0.14;
  g.add(l2);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.74, 0.32), shirt);
  body.position.y = 1.09;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), skin);
  head.position.y = 1.74;
  head.castShadow = true;
  g.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.275, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    hair
  );
  hairCap.position.y = 1.78;
  g.add(hairCap);

  // Subtle glow ring underfoot
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.85, 24),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  g.add(ring);

  const tag = createNameTagSprite(spec.name, '靠近按 E 聊天', '#38bdf8');
  tag.position.set(0, 2.75, 0);
  g.add(tag);

  return g;
}

export function buildNpcsAndMemories(
  scene: THREE.Scene,
  frame: CampusFrame,
  npcSpecs: NpcSpec[],
  memories: MemoryItem[],
  getHeight: (x: number, z: number) => number
) {
  const npcs: InteractiveNpc[] = [];
  const memoryMarkers: InteractiveMemory[] = [];
  const group = new THREE.Group();
  group.name = 'interactables';

  for (const spec of npcSpecs) {
    const wp = localToWorld(spec.u, spec.v, frame);
    const gy = Math.max(0.16, getHeight(wp.x, wp.z));
    const mesh = createNpcCharacter(spec);
    mesh.position.set(wp.x, gy, wp.z);
    group.add(mesh);
    npcs.push({ spec, mesh, worldPos: new THREE.Vector3(wp.x, gy, wp.z) });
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

  const update = (time: number, playerPos: THREE.Vector3) => {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      npc.mesh.position.y = npc.worldPos.y + Math.sin(time * 2.2 + i) * 0.04;
      // Gently turn toward player when nearby
      const dist = playerPos.distanceTo(npc.worldPos);
      if (dist < 14) {
        const ang = Math.atan2(playerPos.x - npc.worldPos.x, playerPos.z - npc.worldPos.z);
        npc.mesh.rotation.y = ang;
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
