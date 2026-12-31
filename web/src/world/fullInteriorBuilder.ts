import * as THREE from 'three';
import type { WingSpec } from '../types';
import {
  createClass12BackBoardTexture,
  createClass12BlackboardTexture,
  createClass12FrontWallTexture,
  createNameTagSprite,
  createRulesPosterTexture,
  createSignTexture,
  toonMat,
} from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';
import { createPooledLight } from '../render/lightPool';
import { batchStaticMeshes } from '../render/staticBatcher';

/**
 * PUBG-Style FULL Walkable Multi-Story School Complex (1F ~ 5F + Rooftop):
 * - ALL 5 floors have open, walkable corridors across North Wing, Middle Wing, South Wing & Spine corridor!
 * - ALL 45 classrooms (9 rooms x 5 floors) have real open doorways you can walk inside!
 * - Middle Wing 1F houses the 1:1 photo-reconstructed 「2024届 高三(13)班」 & adjacent 「2024届 高三(5)班」!
 * - Remaining 43 rooms populated with InstancedMesh white-covered desks, chairs, blackboards & class plaques (blazing fast!).
 * - All 3 dark-green-glass stair towers contain REAL walkable switchback ramps from 1F -> 5F -> Rooftop (19.0m)!
 */
export interface FullInteriorResult {
  group: THREE.Group;
  ceilingFans: THREE.Object3D[];
  seatLocal: { u: number; v: number; y: number; lookU: number; lookV: number };
  doorToggle: { position: THREE.Vector3; toggle: () => boolean; isOpen: () => boolean };
}

function addWall(
  g: THREE.Group,
  physics: WalkPhysics,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  solid = true
) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(cx, cy, cz);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  if (solid) {
    physics.addBoxCollider(cx, cz, w, d, cy - h / 2, cy + h / 2);
  }
  return m;
}

export function buildFullWalkableTeachingComplex(
  campusGroup: THREE.Group,
  physics: WalkPhysics,
  wings: WingSpec[],
  brickColor: string,
  topWhite: string,
  beltWhite: string,
  roofColor: string
): FullInteriorResult {
  const g = new THREE.Group();
  g.name = 'pubg_full_walkable_complex';

  const FLOOR_H = 3.8;
  const FLOORS = 5;
  const ceilingFans: THREE.Object3D[] = [];

  const brickMat = toonMat(brickColor);
  const topWhiteMat = toonMat(topWhite);
  const intWallMat = toonMat('#efe9dc');
  const floorMat = toonMat('#cbc6bb');
  const beltMat = toonMat(beltWhite);
  const roofMat = toonMat(roofColor);
  const glassMat = toonMat('#93c5fd', { transparent: true, opacity: 0.25, side: THREE.DoubleSide });
  const clothMat = toonMat('#f1f5f9');
  const metalMat = toonMat('#8a8f96');   // 桌腿/金属件：降饱和中性灰
  const woodMat = toonMat('#c9b79a');    // 课桌木色面板：降饱和暖木色
  const woodDarkMat = toonMat('#4a3122');
  const boardMat = toonMat('#163529');
  const stairMat = toonMat('#64748b');

  // Shared InstancedMesh pools for the 43 extra walkable classrooms (only 4 draw calls total!)
  const extraRoomCount = 43;
  const desksPerRoom = 12; // 4 cols x 3 rows crisp layout
  const deskMax = extraRoomCount * desksPerRoom;
  const extraDeskTopInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.14, 0.88), clothMat, deskMax);
  const extraDeskLegInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.62, 0.72), metalMat, deskMax);
  const extraChairInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.44, 0.44), woodMat, deskMax);
  const extraBoardInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 1.25, 4.2), boardMat, extraRoomCount);
  const extraDoorInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 2.25, 0.08), woodDarkMat, extraRoomCount);
  const dummy = new THREE.Object3D();
  let dIdx = 0; let bIdx = 0; let drIdx = 0;

  // === 1. North-South Spine Corridor (u: 110..126, v: 8..116) across all 5 floors + rooftop ===
  for (let f = 0; f < FLOORS; f++) {
    const y = f === 0 ? 0.16 : f * FLOOR_H;
    const extMat = f === FLOORS - 1 ? topWhiteMat : brickMat;

    // Slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 108), floorMat);
    slab.position.set(118, y - 0.11, 62);
    slab.receiveShadow = true;
    g.add(slab);
    if (f > 0) physics.addFlatSurface(110, 126, 8, 116, y);

    // Outer east facade wall (solid low dado + glass windows + belt trim)
    if (f === 0) {
      // v0.17.0：东临街真校门开在 v60..74，1F 东外墙/碰撞在此留 14m 真豁口（其余楼层与南北段保持封闭）
      addWall(g, physics, 125.8, y + 0.55, 34, 0.4, 1.1, 52, extMat, true);
      addWall(g, physics, 125.8, y + 0.55, 95, 0.4, 1.1, 42, extMat, true);
    } else {
      addWall(g, physics, 125.8, y + 0.55, 62, 0.4, 1.1, 108, extMat, true);
    }
    const eGlass = new THREE.Mesh(new THREE.PlaneGeometry(108, 2.1), glassMat);
    eGlass.rotation.y = Math.PI / 2;
    eGlass.position.set(125.85, y + 2.15, 62);
    if (f > 0) g.add(eGlass);
    const eBelt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 108.4), beltMat);
    eBelt.position.set(125.9, y + FLOOR_H - 0.1, 62);
    g.add(eBelt);
  }
  // Spine rooftop slab (y=19.0m, walkable!)
  const spineRoof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 108), roofMat);
  spineRoof.position.set(118, FLOORS * FLOOR_H, 62);
  g.add(spineRoof);
  physics.addFlatSurface(110, 126, 8, 116, FLOORS * FLOOR_H);

  // === 2. Three Wings (North, Middle, South) x 5 Floors = 45 Walkable Rooms! ===
  let doorToggle: FullInteriorResult['doorToggle'] | null = null;
  let seatLocal: FullInteriorResult['seatLocal'] | null = null;

  const classLabelsByWing = [
    ['高一(1)班', '高一(2)班', '高一(3)班'],
    ['2024届 高三(13)班', '2024届 高三(5)班', '高三(6)班'],
    ['物理实验室', '化学实验室', '美术/阅览室'],
  ];

  wings.forEach((w, wIdx) => {
    const uLeft = w.u - w.width / 2;   // 78
    const uRight = w.u + w.width / 2;  // 112
    const vNorth = w.v - w.depth / 2;
    const vSouth = w.v + w.depth / 2;
    const corrWallV = vNorth + 3.4;    // 3.4m wide corridor along north edge of every wing!

    for (let f = 0; f < FLOORS; f++) {
      const y = f === 0 ? 0.16 : f * FLOOR_H;
      const extMat = f === FLOORS - 1 ? topWhiteMat : brickMat;

      // Floor slab
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w.width, 0.22, w.depth), floorMat);
      slab.position.set(w.u, y - 0.11, w.v);
      slab.receiveShadow = true;
      g.add(slab);
      if (f > 0) physics.addFlatSurface(uLeft - 3.5, uRight + 1.5, vNorth, vSouth, y);

      // Exterior North corridor wall (half parapet + clear glass)
      addWall(g, physics, w.u, y + 0.55, vNorth + 0.18, w.width, 1.1, 0.36, extMat, true);
      const nGlass = new THREE.Mesh(new THREE.PlaneGeometry(w.width - 1, 2.0), glassMat);
      nGlass.position.set(w.u, y + 2.15, vNorth + 0.18);
      g.add(nGlass);
      const nBelt = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.5, 0.28, 0.45), beltMat);
      nBelt.position.set(w.u, y + FLOOR_H - 0.08, vNorth);
      g.add(nBelt);

      // Exterior South classroom window wall (half parapet + clear glass looking at playground & towers!)
      addWall(g, physics, w.u, y + 0.48, vSouth - 0.18, w.width, 0.96, 0.36, extMat, true);
      const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(w.width - 1, 2.2), glassMat);
      sGlass.position.set(w.u, y + 2.05, vSouth - 0.18);
      g.add(sGlass);
      const sBelt = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.5, 0.28, 0.45), beltMat);
      sBelt.position.set(w.u, y + FLOOR_H - 0.08, vSouth);
      g.add(sBelt);

      // 3 rooms per wing per floor (width ~11.2m each)
      const roomW = w.width / 3;
      for (let ri = 0; ri < 3; ri++) {
        const rx0 = uLeft + ri * roomW;
        const rCx = rx0 + roomW / 2;
        const isHero13 = wIdx === 1 && f === 0 && ri === 0;
        const isHero5 = wIdx === 1 && f === 0 && ri === 1;

        // Partition wall between rooms
        if (ri > 0) {
          addWall(g, physics, rx0, y + FLOOR_H / 2, (corrWallV + vSouth) / 2, 0.24, FLOOR_H, vSouth - corrWallV, intWallMat, true);
        }

        // Corridor partition wall with WIDE 1.8m open doorway so player effortlessly walks into EVERY classroom!
        const doorCx = rx0 + 2.4;
        const leftSegW = doorCx - 0.9 - rx0;
        const rightSegW = rx0 + roomW - (doorCx + 0.9);
        addWall(g, physics, rx0 + leftSegW / 2, y + FLOOR_H / 2, corrWallV, leftSegW, FLOOR_H, 0.24, intWallMat, true);
        addWall(g, physics, doorCx + 0.9 + rightSegW / 2, y + FLOOR_H / 2, corrWallV, rightSegW, FLOOR_H, 0.24, intWallMat, true);

        // Plaque above door
        const label = f === 0
          ? classLabelsByWing[wIdx][ri]
          : `${f + 1}0${wIdx * 3 + ri + 1} 教室`;
        if (isHero13 || isHero5 || ri === 0) {
          const pq = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.34, 0.08),
            toonMat('#ffffff', { map: createSignTexture(label, '', isHero13 ? '#1e3a8a' : isHero5 ? '#0369a1' : '#334155', '#fef08a', '#93c5fd') })
          );
          pq.position.set(doorCx, y + 2.55, corrWallV - 0.16);
          g.add(pq);
        }

        if (isHero13) {
          // === 1:1 REAL-PHOTO 「2024届 高三(13)班」 ===
          const roomCz = (corrWallV + vSouth) / 2;
          const roomD = vSouth - corrWallV;
          const frontWall = new THREE.Mesh(
            new THREE.PlaneGeometry(roomD - 0.2, FLOOR_H),
            toonMat('#ffffff', { map: createClass12FrontWallTexture() })
          );
          frontWall.rotation.y = Math.PI / 2;
          frontWall.position.set(rx0 + 0.14, y + FLOOR_H / 2, roomCz);
          g.add(frontWall);

          const bb = new THREE.Mesh(
            new THREE.PlaneGeometry(4.8, 1.38),
            toonMat('#ffffff', { map: createClass12BlackboardTexture() })
          );
          bb.rotation.y = Math.PI / 2;
          bb.position.set(rx0 + 0.2, y + 1.72, roomCz);
          g.add(bb);

          // Chalk handwriting rows in front of the blackboard (shared thin white slab, scaled per row)
          const chalkGeo = new THREE.BoxGeometry(1, 0.022, 0.006);
          const chalkMat = toonMat('#F0F0EA');
          const boardBottomY: number = y + 1.72 - 1.38 / 2;
          for (let k = 0; k < 8; k++) {
            const lineW: number = 0.25 + ((k * 37) % 13) * 0.027;
            const lineY: number = boardBottomY + 1.38 * (0.35 + 0.5 * (k / 7));
            const lineZ: number = roomCz - 2.4 + 4.8 * ((k + 0.5) / 8);
            const chalk = new THREE.Mesh(chalkGeo, chalkMat);
            chalk.rotation.y = Math.PI / 2;
            chalk.scale.x = lineW;
            chalk.position.set(rx0 + 0.2 + 0.012, lineY, lineZ);
            chalk.castShadow = false;
            g.add(chalk);
          }

          // Multimedia podium + plant
          const podium = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 1.35), toonMat('#cbd5e1'));
          podium.position.set(rx0 + 1.25, y + 0.52, roomCz);
          g.add(podium);
          const podBlue = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.62), toonMat('#2563eb'));
          podBlue.position.set(rx0 + 1.64, y + 0.62, roomCz);
          g.add(podBlue);
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.16, 8), toonMat('#e2e8f0'));
          pot.position.set(rx0 + 1.25, y + 1.13, roomCz + 0.35);
          g.add(pot);
          const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), toonMat('#22c55e'));
          plant.position.set(rx0 + 1.25, y + 1.32, roomCz + 0.35);
          g.add(plant);

          // Podium-top potted plant (grey pot + two green foliage spheres)
          const podPotGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.14, 10);
          const podPotMat = toonMat('#8A8F94');
          const podLeafGeo = new THREE.SphereGeometry(0.11, 8, 6);
          const podLeafMat = toonMat('#4E8B4A');
          const podPot = new THREE.Mesh(podPotGeo, podPotMat);
          podPot.position.set(rx0 + 1.25, y + 1.115, roomCz - 0.35);
          podPot.castShadow = false;
          g.add(podPot);
          const podLeafA = new THREE.Mesh(podLeafGeo, podLeafMat);
          podLeafA.position.set(rx0 + 1.25, y + 1.115 + 0.20, roomCz - 0.35);
          podLeafA.castShadow = false;
          g.add(podLeafA);
          const podLeafB = new THREE.Mesh(podLeafGeo, podLeafMat);
          podLeafB.position.set(rx0 + 1.25, y + 1.115 + 0.30, roomCz - 0.35);
          podLeafB.castShadow = false;
          g.add(podLeafB);

          // Back wall culture board (2024届 高三13班) + 3x16 blue/orange metal lockers
          const backBoard = new THREE.Mesh(
            new THREE.PlaneGeometry(6.8, 1.45),
            toonMat('#ffffff', { map: createClass12BackBoardTexture() })
          );
          backBoard.rotation.y = -Math.PI / 2;
          backBoard.position.set(rx0 + roomW - 0.16, y + 2.38, roomCz);
          g.add(backBoard);

          const blueLk = toonMat('#1d4ed8');
          const orangeLk = toonMat('#ea580c');
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 16; c++) {
              const isO = (c === 3 && r === 1) || (c === 6 && r === 0) || (c === 11 && r === 1) || (c === 13 && r === 2);
              const lk = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.40, 0.42), isO ? orangeLk : blueLk);
              lk.position.set(rx0 + roomW - 0.35, y + 0.38 + r * 0.42, corrWallV + 1.2 + c * 0.44);
              g.add(lk);
            }
          }

          // Radiator & Rules poster
          const rad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.16), toonMat('#f8fafc'));
          rad.position.set(rCx - 1.2, y + 0.42, vSouth - 0.48);
          g.add(rad);
          const poster = new THREE.Mesh(
            new THREE.PlaneGeometry(0.75, 1.1),
            toonMat('#ffffff', { map: createRulesPosterTexture() })
          );
          poster.rotation.y = Math.PI;
          poster.position.set(rx0 + roomW - 0.9, y + 1.95, vSouth - 0.42);
          g.add(poster);

          // 5x6 single desks: warm-white tablecloth + hanging skirts, book stacks, bottles & tissue boxes
          const deskTopY: number = y + 0.755;
          const deskW: number = 0.56;
          const deskD: number = 0.78;
          // 共享材质/几何（循环外只建一次，避免每桌 new）
          const deskTopMat = new THREE.MeshStandardMaterial({ color: 0xC9B79A, roughness: 0.85, metalness: 0 });
          const clothTopMat = new THREE.MeshStandardMaterial({ color: 0xF2F0EA, roughness: 0.95, metalness: 0 });
          const clothSkirtMat = new THREE.MeshStandardMaterial({ color: 0xF2F0EA, roughness: 0.95, metalness: 0 });
          const bookMats: THREE.Material[] = [0xE8E4DA, 0x9AA3AD, 0x7E8C6E, 0xC9C2B4].map(
            (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })
          );
          const bottleMat = new THREE.MeshStandardMaterial({ color: 0xdfeaf2, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.55 });
          const tissueMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.9 });
          const clothTopGeo = new THREE.BoxGeometry(deskW * 1.03, 0.012, deskD * 1.03);
          const clothSkirtGeo = new THREE.BoxGeometry(deskW * 1.03, 0.10, 0.012);
          const bookGeo = new THREE.BoxGeometry(0.21, 0.028, 0.15);
          const bottleGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.20, 10);
          const tissueGeo = new THREE.BoxGeometry(0.12, 0.06, 0.09);
          for (let col = 0; col < 5; col++) {
            for (let row = 0; row < 6; row++) {
              const i: number = col * 6 + row;
              const dx = rx0 + 2.7 + row * 1.18;
              const dz = corrWallV + 1.15 + col * 1.55;
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.68), metalMat);
              leg.position.set(dx, y + 0.32, dz);
              g.add(leg);
              const top = new THREE.Mesh(new THREE.BoxGeometry(deskW, 0.15, deskD), deskTopMat);
              top.position.set(dx, y + 0.68, dz);
              g.add(top);
              const ch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.42), woodMat);
              ch.position.set(dx + 0.44, y + 0.62, dz);
              g.add(ch);
              // 白桌布布面（暖白，紧贴桌面上表面，略微外扩）
              const cloth = new THREE.Mesh(clothTopGeo, clothTopMat);
              cloth.position.set(dx, deskTopY + 0.008, dz);
              cloth.castShadow = false; g.add(cloth);
              // 垂边 2 条（桌面前沿 + 后沿，形成参考图那种垂下的白布边）
              for (let s = -1; s <= 1; s += 2) {
                const skirt = new THREE.Mesh(clothSkirtGeo, clothSkirtMat);
                skirt.position.set(dx, deskTopY - 0.045, dz + s * (deskD * 1.03) / 2);
                skirt.castShadow = false; g.add(skirt);
              }
              // 书堆（确定性伪随机：1~3 摞、每摞 2~4 本，落点限制在桌面内缩 0.06 范围内）
              const h: number = ((col * 37 + row * 17) % 11) / 11;
              const seed: number = (i * 73 + 19) % 97;
              const stackCount: number = 1 + (seed % 3);
              const insetX: number = deskW / 2 - 0.06 - 0.105;
              const insetZ: number = deskD / 2 - 0.06 - 0.075;
              for (let st = 0; st < stackCount; st++) {
                const s1: number = ((seed * (st + 3) * 31) % 89) / 89;
                const s2: number = ((seed * (st + 5) * 17) % 83) / 83;
                const s3: number = ((seed * (st + 7) * 13) % 79) / 79;
                const stackX: number = dx + (s1 * 2 - 1) * insetX;
                const stackZ: number = dz + (s2 * 2 - 1) * insetZ;
                const bookCount: number = 2 + Math.floor(s3 * 3); // 2~4 本
                for (let k = 0; k < bookCount; k++) {
                  const bk = new THREE.Mesh(bookGeo, bookMats[(i + st + k) % 4]!);
                  bk.position.set(stackX, deskTopY + 0.014 + k * 0.030, stackZ);
                  bk.rotation.y = (((seed + st * 7 + k * 3) % 11) / 11 - 0.5) * 0.30; // ±0.15 rad
                  bk.castShadow = false; g.add(bk);
                }
              }
              // 水瓶 / 纸巾盒（稀疏点缀，每桌最多 1 件）
              if ((col + row) % 3 === 0) {
                const bottle = new THREE.Mesh(bottleGeo, bottleMat);
                bottle.position.set(dx + deskW * 0.28, deskTopY + 0.018 + 0.10, dz + deskD * 0.18);
                bottle.castShadow = false; g.add(bottle);
              } else if ((col * 2 + row) % 5 === 0) {
                const tissue = new THREE.Mesh(tissueGeo, tissueMat);
                tissue.position.set(dx + deskW * 0.10, deskTopY + 0.018 + 0.03, dz - deskD * 0.05);
                tissue.rotation.y = h * 0.6;
                tissue.castShadow = false; g.add(tissue);
              }
            }
          }

          // 4 rotating white 3-blade ceiling fans
          [rx0 + 2.8, rx0 + 8.0].forEach((fx) => {
            [corrWallV + 2.6, vSouth - 2.4].forEach((fz) => {
              const fan = new THREE.Group();
              fan.userData.dynamic = true; // v0.15.5：吊扇每帧旋转，不合批
              fan.position.set(fx, y + FLOOR_H - 0.56, fz);
              const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6), clothMat);
              rod.position.y = 0.2; fan.add(rod);
              for (let b = 0; b < 3; b++) {
                const bl = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.02, 0.11), clothMat);
                const a = (b / 3) * Math.PI * 2;
                bl.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
                bl.rotation.y = -a; fan.add(bl);
              }
              g.add(fan);
              ceilingFans.push(fan);
            });
          });

          // Interactive classroom door
          const pivot = new THREE.Group();
          pivot.userData.dynamic = true; // v0.15.5：可交互教室门，不合批
          pivot.position.set(doorCx - 0.85, y, corrWallV);
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.08), woodDarkMat);
          leaf.position.set(0.58, 1.12, 0);
          pivot.add(leaf);
          g.add(pivot);
          let isOpen = true;
          pivot.rotation.y = Math.PI * 0.48;

          doorToggle = {
            position: new THREE.Vector3(doorCx, y + 1.5, corrWallV),
            toggle: () => {
              isOpen = !isOpen;
              pivot.rotation.y = isOpen ? Math.PI * 0.48 : 0;
              return isOpen;
            },
            isOpen: () => isOpen,
          };

          seatLocal = { u: rx0 + 6.5, v: vSouth - 1.7, y, lookU: rx0 + 0.5, lookV: roomCz };

          // Balanced interior ceiling light (zero bloom washout!)
          const lt = createPooledLight('#fffbeb', 11, 18, 1.35);
          lt.position.set(rCx, y + FLOOR_H - 0.5, roomCz);
          g.add(lt);
        } else {
          // === 43+ Extra Fully Walkable Classrooms (InstancedMesh ultra-fast!) ===
          const roomCz = (corrWallV + vSouth) / 2;
          // Open door leaf angled inward
          dummy.position.set(doorCx - 0.65, y + 1.12, corrWallV + 0.45);
          dummy.rotation.set(0, Math.PI * 0.42, 0);
          dummy.updateMatrix();
          extraDoorInst.setMatrixAt(drIdx++, dummy.matrix);

          // Blackboard on west wall
          dummy.position.set(rx0 + 0.16, y + 1.75, roomCz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          extraBoardInst.setMatrixAt(bIdx++, dummy.matrix);

          // Desks & chairs (4x3 crisp grid)
          for (let col = 0; col < 4; col++) {
            for (let row = 0; row < 3; row++) {
              const dx = rx0 + 3.0 + row * 2.2;
              const dz = corrWallV + 1.6 + col * 2.0;
              dummy.position.set(dx, y + 0.68, dz);
              dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
              extraDeskTopInst.setMatrixAt(dIdx, dummy.matrix);
              dummy.position.set(dx, y + 0.32, dz); dummy.updateMatrix();
              extraDeskLegInst.setMatrixAt(dIdx, dummy.matrix);
              dummy.position.set(dx + 0.5, y + 0.6, dz); dummy.updateMatrix();
              extraChairInst.setMatrixAt(dIdx, dummy.matrix);
              dIdx++;
            }
          }
          if (isHero5) {
            const c5 = new THREE.Mesh(
              new THREE.PlaneGeometry(4.6, 1.4),
              toonMat('#ffffff', { map: createSignTexture('2024届 高三(5)班', '青春不散场 · 奋勇向前', '#163529', '#fef08a', '#94a3b8') })
            );
            c5.rotation.y = Math.PI / 2;
            c5.position.set(rx0 + 0.24, y + 1.75, roomCz);
            g.add(c5);
          }
        }
      }
    }

    // Walkable Wing Rooftop slab (y = 19.0m — jump off with Wind Glider!)
    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(w.width, 0.3, w.depth), roofMat);
    wRoof.position.set(w.u, FLOORS * FLOOR_H, w.v);
    g.add(wRoof);
    physics.addFlatSurface(uLeft, uRight, vNorth, vSouth, FLOORS * FLOOR_H);

    // === 3. REAL WALKABLE STAIRWELL RAMPS INSIDE THE DARK-GREEN GLASS STAIR TOWER (1F -> 5F -> ROOF!) ===
    const tw = w.tower;
    const stairU0 = tw.u - tw.width / 2 + 0.8;
    const stairU1 = tw.u + tw.width / 2 - 0.8;
    const stairV0 = tw.v - tw.depth / 2 + 0.8;
    const stairV1 = tw.v + tw.depth / 2 - 0.8;
    const midV = (stairV0 + stairV1) / 2;
    for (let f = 0; f < FLOORS; f++) {
      const y0 = f === 0 ? 0.16 : f * FLOOR_H;
      const y1 = (f + 1) * FLOOR_H;
      // Alternating switchback ramp each floor leading smoothly up to Roof (19.0m)!
      const isEven = f % 2 === 0;
      const sv0 = isEven ? stairV0 : midV;
      const sv1 = isEven ? midV : stairV1;
      // 斜坡沿 v 轴（南北向）升起：与视觉台阶方向一致，1F 走廊进门即可拾级而上
      physics.addRamp(stairU0, stairU1, sv0, sv1, 'v', y0, y1);
      // Visual stair ramp deck（沿 v 轴倾斜，绕 X 轴翻转，高侧在南端）
      const rLen = Math.hypot(sv1 - sv0, y1 - y0);
      const rMesh = new THREE.Mesh(
        new THREE.BoxGeometry((stairU1 - stairU0) * 0.92, 0.18, rLen),
        stairMat
      );
      rMesh.position.set((stairU0 + stairU1) / 2, (y0 + y1) / 2, (sv0 + sv1) / 2);
      rMesh.rotation.x = -Math.atan2(y1 - y0, sv1 - sv0);
      g.add(rMesh);
      // Landing pad at top connecting directly into wing corridor
      physics.addFlatSurface(stairU0 - 0.5, uLeft + 1.0, vNorth, vSouth, y1);
    }
  });

  extraDeskTopInst.count = dIdx;
  extraDeskLegInst.count = dIdx;
  extraChairInst.count = dIdx;
  extraBoardInst.count = bIdx;
  extraDoorInst.count = drIdx;
  extraDeskTopInst.instanceMatrix.needsUpdate = true;
  extraDeskLegInst.instanceMatrix.needsUpdate = true;
  extraChairInst.instanceMatrix.needsUpdate = true;
  extraBoardInst.instanceMatrix.needsUpdate = true;
  extraDoorInst.instanceMatrix.needsUpdate = true;
  g.add(extraDeskTopInst, extraDeskLegInst, extraChairInst, extraBoardInst, extraDoorInst);

  // Iconic floating banner sign
  const mainTag = createNameTagSprite('本溪市第二高级中学 · 太子城校区', '1-5F 全部楼道与教室开放进入', '#ef4444');
  mainTag.position.set(96, 25.5, 62);
  mainTag.scale.set(14, 2.8, 1);
  g.add(mainTag);

  addPubgInteriorDetails(g, { wings });
  // v0.15.5 Phase 1：把 1-5F 静态内装小件（门框/灯管/窗框/书架/桌腿…）按材质烘焙合并，吊扇与 13 班交互门保持独立
  const batch = batchStaticMeshes(g, { castShadow: false });
  g.userData.batchStats = batch;
  campusGroup.add(g);
  return {
    group: g,
    ceilingFans,
    seatLocal: seatLocal!,
    doorToggle: doorToggle!,
  };
}

/**
 * 纯追加的实景细节层（不改动任何既有几何）：
 * - 1-5F 走廊：门框/门扇/班牌/踢脚线/地砖缝/吸顶灯管 + 暖色补光
 * - 教室：白桌布+垂边、书摞、桌腿、讲台细节、窗帘、日光灯管、黑板叠层与粉笔板书
 * 所有材质/几何在本函数内创建一次并复用，不依赖任何外部资源。
 */
export function addPubgInteriorDetails(
  root: THREE.Object3D,
  opts?: { floors?: number[]; wings?: WingSpec[] }
): void {
  const FLOOR_H = 3.8;   // 复用既有层间距
  const CORR_W = 3.4;    // 复用既有走廊净宽
  const floors = opts?.floors ?? [0, 1, 2, 3, 4];
  const wings = opts?.wings ?? [];
  if (wings.length === 0) return;

  // ---------- 共享材质（只创建一次） ----------
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b3a2a, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.75 });
  const doorGlassMat = new THREE.MeshStandardMaterial({ color: 0xb9c6cc, roughness: 0.2, metalness: 0.1 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xc9b27a, roughness: 0.35, metalness: 0.8 });
  const plaqueMat = new THREE.MeshStandardMaterial({ color: 0x1f4f9c, roughness: 0.6 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.9 });
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0cc, emissiveIntensity: 1.4, roughness: 0.4 });
  const clothTopMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.95 });
  const drapeMat = new THREE.MeshStandardMaterial({ color: 0xeae6db, roughness: 0.95 });
  const bookMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.5, metalness: 0.6 });
  const podiumTopMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.85 });
  const podiumBodyMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b5, roughness: 0.9 });
  const podiumBlueMat = new THREE.MeshStandardMaterial({ color: 0x2f6bb5, roughness: 0.7 });
  const chalkBoxMat = new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.9 });
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x7f93a8, roughness: 0.95 });
  const curtainBoxMat = new THREE.MeshStandardMaterial({ color: 0xcfc9bb, roughness: 0.9 });
  const boardOverlayMat = new THREE.MeshStandardMaterial({ color: 0x1e3a2c, roughness: 0.9 });
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x6b5a45, roughness: 0.9 });

  // ---------- 共享几何 ----------
  const jambGeo = new THREE.BoxGeometry(0.06, 2.10, 0.10);
  const lintelGeo = new THREE.BoxGeometry(1.80, 0.06, 0.10);
  const leafGeo = new THREE.BoxGeometry(0.88, 2.06, 0.05);
  const doorGlassGeo = new THREE.BoxGeometry(0.30, 0.42, 0.02);
  const handleGeo = new THREE.SphereGeometry(0.03, 8, 6);
  const plaqueGeo = new THREE.BoxGeometry(0.34, 0.14, 0.04);
  const tubeGeo = new THREE.BoxGeometry(1.20, 0.06, 0.14);
  const podBodyGeo = new THREE.BoxGeometry(0.60, 1.00, 1.40);
  const podTopGeo = new THREE.BoxGeometry(0.70, 0.05, 1.50);
  const podPanelGeo = new THREE.BoxGeometry(0.02, 0.50, 0.90);
  const chalkBoxGeo = new THREE.BoxGeometry(0.12, 0.10, 0.12);
  const curtainGeo = new THREE.BoxGeometry(0.35, 2.20, 0.06);
  const curtainBoxGeo = new THREE.BoxGeometry(wings[0]!.width / 3 - 1.0, 0.05, 0.10);
  const boardOverlayGeo = new THREE.BoxGeometry(0.02, 1.15, 4.00);
  const trayGeo = new THREE.BoxGeometry(0.06, 0.06, 4.20);
  const tileFloorGeo = new THREE.PlaneGeometry(wings[0]!.width, CORR_W);
  const skirtGeo = new THREE.BoxGeometry(wings[0]!.width, 0.12, 0.03);

  // ---------- 程序化地砖缝贴图（256x256，每 64px 一条缝） ----------
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 256;
  tileCanvas.height = 256;
  const tctx = tileCanvas.getContext('2d');
  if (tctx) {
    tctx.fillStyle = '#d9d6cf';
    tctx.fillRect(0, 0, 256, 256);
    tctx.strokeStyle = '#b8b4ab';
    tctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      tctx.beginPath(); tctx.moveTo(i, 0); tctx.lineTo(i, 256); tctx.stroke();
      tctx.beginPath(); tctx.moveTo(0, i); tctx.lineTo(256, i); tctx.stroke();
    }
  }
  const tileTex = new THREE.CanvasTexture(tileCanvas);
  tileTex.wrapS = THREE.RepeatWrapping;
  tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.repeat.set(wings[0]!.width / 1.2, CORR_W / 1.2);
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.85 });

  // ---------- 程序化粉笔板书贴图（3~4 行粗细不一的白色/淡黄短横线） ----------
  const chalkCanvas = document.createElement('canvas');
  chalkCanvas.width = 512;
  chalkCanvas.height = 160;
  const cctx = chalkCanvas.getContext('2d');
  if (cctx) {
    cctx.fillStyle = '#1e3a2c';
    cctx.fillRect(0, 0, 512, 160);
    for (let r = 0; r < 4; r++) {
      const rowY = 26 + r * 34;
      cctx.strokeStyle = r % 2 === 0 ? '#f4f4ee' : '#f2e6b0';
      cctx.lineWidth = 2 + (r % 3);
      let x = 24;
      while (x < 470) {
        const seg = 18 + ((x * 7 + r * 13) % 46);
        cctx.beginPath();
        cctx.moveTo(x, rowY + ((x + r) % 5) - 2);
        cctx.lineTo(Math.min(x + seg, 480), rowY + ((x * 3 + r) % 5) - 2);
        cctx.stroke();
        x += seg + 12;
      }
    }
  }
  const chalkTex = new THREE.CanvasTexture(chalkCanvas);
  const chalkPlaneMat = new THREE.MeshStandardMaterial({ map: chalkTex, roughness: 0.9 });
  const chalkPlaneGeo = new THREE.PlaneGeometry(4.00, 1.15);

  // ---------- 课桌细节 InstancedMesh 池（避免逐桌 new mesh 造成 draw call 爆炸） ----------
  const deskMax = 540;
  const clothTopInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.74, 0.02, 0.94), clothTopMat, deskMax);
  const drapeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.16, 0.94), drapeMat, deskMax);
  const bookInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.035, 0.17), bookMat, deskMax * 3);
  const legInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.72, 0.03), legMat, deskMax * 4);
  clothTopInst.frustumCulled = false;
  drapeInst.frustumCulled = false;
  bookInst.frustumCulled = false;
  legInst.frustumCulled = false;
  const bookColors = [new THREE.Color(0xe8e4d8), new THREE.Color(0xcfd8e2), new THREE.Color(0xd9c9a8)];
  const dummy = new THREE.Object3D();
  let cIdx = 0;
  let bIdx = 0;
  let lIdx = 0;

  wings.forEach((w, wIdx) => {
    const uLeft = w.u - w.width / 2;
    const vNorth = w.v - w.depth / 2;
    const vSouth = w.v + w.depth / 2;
    const corrWallV = vNorth + CORR_W;
    const roomW = w.width / 3;
    const roomCz = (corrWallV + vSouth) / 2;

    for (const f of floors) {
      const y = f === 0 ? 0.16 : f * FLOOR_H;
      const ceilY = (f + 1) * FLOOR_H - 0.24;

      // ---- 走廊地砖缝（y+0.002 防 z-fighting） ----
      const tileFloor = new THREE.Mesh(tileFloorGeo, tileMat);
      tileFloor.rotation.x = -Math.PI / 2;
      tileFloor.position.set(w.u, y + 0.002, vNorth + CORR_W / 2);
      tileFloor.receiveShadow = true;
      root.add(tileFloor);

      // ---- 走廊踢脚线（两侧墙根，紧贴地面 y+0.06） ----
      const skN = new THREE.Mesh(skirtGeo, skirtMat);
      skN.position.set(w.u, y + 0.06, vNorth + 0.375);
      root.add(skN);
      const skS = new THREE.Mesh(skirtGeo, skirtMat);
      skS.position.set(w.u, y + 0.06, corrWallV - 0.135);
      root.add(skS);

      // ---- 走廊吸顶灯管（每层 ≤ 6 组） ----
      const tubeCount = Math.min(6, Math.max(1, Math.floor(w.width / 4.2)));
      for (let i = 0; i < tubeCount; i++) {
        const tx = uLeft + (w.width / tubeCount) * (i + 0.5);
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        tube.position.set(tx, ceilY - 0.05, vNorth + CORR_W / 2);
        root.add(tube);
      }
      // 暖色补光：仅 1-2F 布点，避免灯数爆炸
      if (f <= 1) {
        const corrLight = createPooledLight(0xffe6c0, 0.55, 14, 2);
        corrLight.position.set(w.u, ceilY - 0.35, vNorth + CORR_W / 2);
        root.add(corrLight);
      }

      for (let ri = 0; ri < 3; ri++) {
        const rx0 = uLeft + ri * roomW;
        const doorCx = rx0 + 2.4;
        const isHero13 = wIdx === 1 && f === 0 && ri === 0;
        const isHero5 = wIdx === 1 && f === 0 && ri === 1;

        // ---- 门框（冂形：左右门柱 + 门楣） ----
        const jL = new THREE.Mesh(jambGeo, frameMat);
        jL.position.set(doorCx - 0.87, y + 1.05, corrWallV);
        root.add(jL);
        const jR = new THREE.Mesh(jambGeo, frameMat);
        jR.position.set(doorCx + 0.87, y + 1.05, corrWallV);
        root.add(jR);
        const lintel = new THREE.Mesh(lintelGeo, frameMat);
        lintel.position.set(doorCx, y + 2.13, corrWallV);
        root.add(lintel);

        // ---- 蓝底班牌（门框顶 +0.18） ----
        const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
        plaque.position.set(doorCx, y + 2.28, corrWallV - 0.16);
        root.add(plaque);

        // ---- 门扇（2024届 高三(13)班 / 高三(5)班 已有独立可交互门扇，跳过避免重叠） ----
        if (!isHero13 && !isHero5) {
          const hinge = new THREE.Group();
          hinge.position.set(doorCx - 0.87, y, corrWallV);
          hinge.rotation.y = Math.PI * 0.38;
          const leaf = new THREE.Mesh(leafGeo, leafMat);
          leaf.position.set(0.44, 1.03, 0);
          hinge.add(leaf);
          const dGlass = new THREE.Mesh(doorGlassGeo, doorGlassMat);
          dGlass.position.set(0.44, 1.55, 0.035);
          hinge.add(dGlass);
          const handle = new THREE.Mesh(handleGeo, handleMat);
          handle.position.set(0.80, 1.02, 0.05);
          hinge.add(handle);
          root.add(hinge);
        }

        // 2024届 高三(13)班 已 1:1 精装，跳过教室追加细节
        if (isHero13) continue;

        // ---- 讲台（台面 + 台身 + 浅蓝面板 + 粉笔盒） ----
        const podX = rx0 + 1.35;
        const podBody = new THREE.Mesh(podBodyGeo, podiumBodyMat);
        podBody.position.set(podX, y + 0.50, roomCz);
        root.add(podBody);
        const podTop = new THREE.Mesh(podTopGeo, podiumTopMat);
        podTop.position.set(podX, y + 1.03, roomCz);
        root.add(podTop);
        const podPanel = new THREE.Mesh(podPanelGeo, podiumBlueMat);
        podPanel.position.set(podX + 0.31, y + 0.55, roomCz);
        root.add(podPanel);
        for (let k = 0; k < 2; k++) {
          const cb = new THREE.Mesh(chalkBoxGeo, chalkBoxMat);
          cb.position.set(podX - 0.18 + k * 0.36, y + 1.11, roomCz + 0.10);
          root.add(cb);
        }

        // ---- 窗帘（窗洞两侧）+ 窗帘盒 ----
        for (let s = 0; s < 2; s++) {
          const cur = new THREE.Mesh(curtainGeo, curtainMat);
          cur.position.set(rx0 + (s === 0 ? 0.7 : roomW - 0.7), y + 1.60, vSouth - 0.42);
          root.add(cur);
        }
        const cbox = new THREE.Mesh(curtainBoxGeo, curtainBoxMat);
        cbox.position.set(rx0 + roomW / 2, y + 2.75, vSouth - 0.42);
        root.add(cbox);

        // ---- 教室日光灯管（每 2.4m 一排、每排 2 根） ----
        const rows = Math.max(1, Math.floor((roomW - 2) / 2.4));
        for (let r = 0; r < rows; r++) {
          const tx = rows === 1 ? rx0 + roomW / 2 : rx0 + 1.6 + ((roomW - 3.2) * r) / (rows - 1);
          for (let s = 0; s < 2; s++) {
            const tube = new THREE.Mesh(tubeGeo, tubeMat);
            tube.position.set(tx, ceilY - 0.05, roomCz + (s === 0 ? -1.4 : 1.4));
            root.add(tube);
          }
        }
        // 暖色补光：每间教室 1 个 PointLight（仅 1-2F，控制总灯数）
        if (f <= 1) {
          const roomLight = createPooledLight(0xffe2b8, 0.5, 9, 2);
          roomLight.position.set(rx0 + roomW / 2, ceilY - 0.4, roomCz);
          root.add(roomLight);
        }

        // ---- 黑板叠层 + 粉笔板书 + 粉笔槽 ----
        const bOverlay = new THREE.Mesh(boardOverlayGeo, boardOverlayMat);
        bOverlay.position.set(rx0 + 0.21, y + 1.75, roomCz);
        root.add(bOverlay);
        const bChalk = new THREE.Mesh(chalkPlaneGeo, chalkPlaneMat);
        bChalk.rotation.y = Math.PI / 2;
        bChalk.position.set(rx0 + 0.225, y + 1.75, roomCz);
        root.add(bChalk);
        const tray = new THREE.Mesh(trayGeo, trayMat);
        tray.position.set(rx0 + 0.24, y + 1.09, roomCz);
        root.add(tray);

        // ---- 课桌：白桌布 + 垂边 + 书摞 + 桌腿（InstancedMesh 批量写入） ----
        for (let col = 0; col < 4; col++) {
          for (let row = 0; row < 3; row++) {
            const dx = rx0 + 3.0 + row * 2.2;
            const dz = corrWallV + 1.6 + col * 2.0;
            const deskTopY = y + 0.75;
            dummy.rotation.set(0, 0, 0);
            dummy.position.set(dx, deskTopY + 0.011, dz);
            dummy.updateMatrix();
            clothTopInst.setMatrixAt(cIdx, dummy.matrix);
            dummy.position.set(dx - 0.37, deskTopY - 0.08, dz);
            dummy.updateMatrix();
            drapeInst.setMatrixAt(cIdx, dummy.matrix);
            cIdx++;
            // 确定性伪随机偏移，避免每帧抖动
            const seed = col * 12.9898 + row * 7.233 + ri * 3.17 + f * 1.91 + wIdx * 5.11;
            const offX = Math.sin(seed) * 0.03;
            const offZ = Math.sin(seed * 1.7) * 0.03;
            const nBooks = 2 + ((col + row) % 2);
            for (let k = 0; k < nBooks; k++) {
              dummy.position.set(dx + offX + k * 0.008, deskTopY + 0.021 + k * 0.035, dz + offZ);
              dummy.rotation.set(0, Math.sin(seed + k) * 0.12, 0);
              dummy.updateMatrix();
              bookInst.setMatrixAt(bIdx, dummy.matrix);
              bookInst.setColorAt(bIdx, bookColors[(col + row + k) % 3]!);
              bIdx++;
            }
            dummy.rotation.set(0, 0, 0);
            for (let lx = -1; lx <= 1; lx += 2) {
              for (let lz = -1; lz <= 1; lz += 2) {
                dummy.position.set(dx + lx * 0.29, y + 0.36, dz + lz * 0.39);
                dummy.updateMatrix();
                legInst.setMatrixAt(lIdx, dummy.matrix);
                lIdx++;
              }
            }
          }
        }
      }
    }
  });

  clothTopInst.count = cIdx;
  drapeInst.count = cIdx;
  bookInst.count = bIdx;
  legInst.count = lIdx;
  clothTopInst.instanceMatrix.needsUpdate = true;
  drapeInst.instanceMatrix.needsUpdate = true;
  bookInst.instanceMatrix.needsUpdate = true;
  legInst.instanceMatrix.needsUpdate = true;
  if (bookInst.instanceColor) bookInst.instanceColor.needsUpdate = true;
  root.add(clothTopInst, drapeInst, bookInst, legInst);
}
