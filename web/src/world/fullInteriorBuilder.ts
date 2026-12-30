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
  const metalMat = toonMat('#475569');
  const woodMat = toonMat('#c79a6b');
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
    addWall(g, physics, 125.8, y + 0.55, 62, 0.4, 1.1, 108, extMat, true);
    const eGlass = new THREE.Mesh(new THREE.PlaneGeometry(108, 2.1), glassMat);
    eGlass.rotation.y = Math.PI / 2;
    eGlass.position.set(125.85, y + 2.15, 62);
    g.add(eGlass);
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

          // 5x6 single desks: white tablecloth + hanging edges, book stacks & water bottles
          const deskTopY: number = y + 0.755;
          const clothTopGeo = new THREE.BoxGeometry(0.62, 0.02, 0.44);
          const clothTopMat = new THREE.MeshStandardMaterial({ color: 0xF2F0EA, roughness: 0.9 });
          const drapeLongGeo = new THREE.BoxGeometry(0.62, 0.16, 0.012);
          const drapeSideGeo = new THREE.BoxGeometry(0.44, 0.16, 0.012);
          const drapeMat = toonMat('#E8E5DE');
          const bookGeo = new THREE.BoxGeometry(0.21, 0.03, 0.28);
          const bookMats: THREE.Material[] = [toonMat('#E9E6DF'), toonMat('#CFD8E3'), toonMat('#D9C9B8'), toonMat('#B9C7B0')];
          const bottleGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8);
          const bottleMat = toonMat('#BFD8E8', { transparent: true, opacity: 0.75 });
          for (let col = 0; col < 5; col++) {
            for (let row = 0; row < 6; row++) {
              const i: number = col * 6 + row;
              const dx = rx0 + 2.7 + row * 1.18;
              const dz = corrWallV + 1.15 + col * 1.55;
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.68), metalMat);
              leg.position.set(dx, y + 0.32, dz);
              g.add(leg);
              const top = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.15, 0.78), clothMat);
              top.position.set(dx, y + 0.68, dz);
              g.add(top);
              const ch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.42), woodMat);
              ch.position.set(dx + 0.44, y + 0.62, dz);
              g.add(ch);
              const hasCloth: boolean = i % 10 < 7;
              if (hasCloth) {
                const sheet = new THREE.Mesh(clothTopGeo, clothTopMat);
                sheet.scale.z = 1.7;
                sheet.position.set(dx, deskTopY + 0.011, dz);
                sheet.castShadow = false; g.add(sheet);
                const dFront = new THREE.Mesh(drapeSideGeo, drapeMat);
                dFront.rotation.y = Math.PI / 2; dFront.scale.x = 1.7;
                dFront.position.set(dx - 0.316, deskTopY - 0.07, dz);
                dFront.castShadow = false; g.add(dFront);
                const dLeft = new THREE.Mesh(drapeLongGeo, drapeMat);
                dLeft.position.set(dx, deskTopY - 0.07, dz - 0.38);
                dLeft.castShadow = false; g.add(dLeft);
                const dRight = new THREE.Mesh(drapeLongGeo, drapeMat);
                dRight.position.set(dx, deskTopY - 0.07, dz + 0.38);
                dRight.castShadow = false; g.add(dRight);
              }
              if (i % 3 !== 0) {
                const bookCount: number = 2 + (i % 2);
                const offX: number = ((i * 37) % 13 - 6) * 0.01;
                const offZ: number = ((i * 53) % 11 - 5) * 0.01;
                const baseY: number = deskTopY + (hasCloth ? 0.021 : 0);
                for (let k = 0; k < bookCount; k++) {
                  const bk = new THREE.Mesh(bookGeo, bookMats[(i + k) % 4]!);
                  bk.position.set(dx + offX + ((k * 17) % 7 - 3) * 0.008, baseY + 0.016 + k * 0.032, dz + offZ + ((k * 29) % 5 - 2) * 0.008);
                  bk.rotation.y = (i % 5 - 2) * 0.06;
                  bk.castShadow = false; g.add(bk);
                }
              }
              if (i % 5 === 0) {
                const bottle = new THREE.Mesh(bottleGeo, bottleMat);
                bottle.position.set(dx + 0.24, deskTopY + 0.13, dz - 0.16);
                bottle.castShadow = false; g.add(bottle);
              }
            }
          }

          // 4 rotating white 3-blade ceiling fans
          [rx0 + 2.8, rx0 + 8.0].forEach((fx) => {
            [corrWallV + 2.6, vSouth - 2.4].forEach((fz) => {
              const fan = new THREE.Group();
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
          const lt = new THREE.PointLight('#fffbeb', 11, 18, 1.35);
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
      physics.addRamp(stairU0, stairU1, sv0, sv1, 'u', y0, y1);
      // Visual stair ramp deck
      const rLen = Math.hypot(stairU1 - stairU0, y1 - y0);
      const rMesh = new THREE.Mesh(
        new THREE.BoxGeometry(rLen, 0.18, (sv1 - sv0) * 0.92),
        stairMat
      );
      rMesh.position.set((stairU0 + stairU1) / 2, (y0 + y1) / 2, (sv0 + sv1) / 2);
      rMesh.rotation.z = Math.atan2(y1 - y0, stairU1 - stairU0);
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

  campusGroup.add(g);
  return {
    group: g,
    ceilingFans,
    seatLocal: seatLocal!,
    doorToggle: doorToggle!,
  };
}
