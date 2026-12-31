import * as THREE from 'three';
import type { AABB, WingSpec } from '../types';
import {
  createClass12BackBoardTexture,
  createClass12BlackboardTexture,
  createClass12FrontWallTexture,
  createErgaoBrickFacadeTexture,
  createNameTagSprite,
  createRulesPosterTexture,
  createSignTexture,
  toonMat,
} from '../render/toonMaterials';
import { createPooledLight } from '../render/lightPool';

function boxWall(
  group: THREE.Group,
  colliders: AABB[],
  originU: number,
  originV: number,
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
  group.add(m);
  if (solid) {
    colliders.push({
      minX: originU + cx - w / 2,
      maxX: originU + cx + w / 2,
      minZ: originV + cz - d / 2,
      maxZ: originV + cz + d / 2,
    });
  }
  return m;
}

/**
 * L3 1:1 Real-Photo Reconstruction of Benxi No.2 High School (Taizicheng)
 * 「2022级12班」inside Middle Wing Level 1 (IMG_6192/6193/6194/6198/6199/6200):
 * - Front wall (-X): 崇德尚美 [国旗] 开智养正 + 4 sliding green blackboards + multimedia podium + 福 + 流动红旗
 * - Back wall (+X): 3x18 blue/orange metal lockers + 「我为创城做贡献 争做文明二高人 · 2022级12班」board
 * - Desks: 5 cols x 6 rows single desks ALL wrapped in iconic white ruffled cloth covers + books/bottles/tissue
 * - Window wall (+Z, facing south/west playground): 2 large white 3-pane windows + gray curtains + green rules poster
 * - Corridor wall (-Z): dark brown wooden door frame (interactive E toggle) + high clerestory window
 * - Ceiling: 3 beams + 4 rotating white 3-blade ceiling fans + dual hanging fluorescent lamps
 */
export function buildClass12Interior(
  w: WingSpec,
  brickColor: string,
  topWhite: string,
  roofColor: string,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
) {
  const g = new THREE.Group();
  g.position.set(w.u, 0, w.v);
  const colliders: AABB[] = [];
  const ceilingFans: THREE.Object3D[] = [];

  const h1 = w.floorHeight; // 3.8m
  const upperFloors = w.floors - 1;
  const upperH = upperFloors * w.floorHeight;

  const wallIntMat = toonMat('#efe9dc');
  const wallBrickMat = toonMat(brickColor);
  const tileFloorMat = toonMat('#c4bfb4');
  const woodDarkMat = toonMat('#4a3122');
  const clothWhiteMat = toonMat('#f1f5f9');
  const chairWoodMat = toonMat('#c79a6b');
  const metalMat = toonMat('#475569');
  const glassMat = toonMat('#93c5fd', { transparent: true, opacity: 0.25, side: THREE.DoubleSide });

  // Ground floor tile slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w.width, 0.22, w.depth), tileFloorMat);
  slab.position.y = 0.11;
  slab.receiveShadow = true;
  g.add(slab);

  // Room bounds inside middle wing: x ∈ [-10.5, +9.5] (len 20m, wait—real classroom ~10.8m x 7.6m so camera feels authentic & cozy!)
  // We partition Classroom 2022-12 at local x ∈ [-5.8, +5.4], z ∈ [-3.2, +5.2], corridor on north side z ∈ [-7.0, -3.2]
  const xFront = -5.8;
  const xBack = 5.4;
  const roomCx = (xFront + xBack) / 2; // -0.2
  const roomLen = xBack - xFront; // 11.2m
  const zNorth = -3.2; // corridor wall
  const zSouth = 5.2;  // exterior window wall overlooking playground/towers
  const roomCz = (zNorth + zSouth) / 2; // +1.0
  const roomW = zSouth - zNorth; // 8.4m

  // Outer wing walls (fill rest of middle wing solidly while keeping classroom open & accessible!)
  // East solid section (x > 5.4)
  boxWall(g, colliders, w.u, w.v, 11.2, h1 / 2, 0, 11.6, h1, w.depth, wallBrickMat, true);
  // West solid section leaving small entry alcove behind front wall (-17..-5.8)
  boxWall(g, colliders, w.u, w.v, -11.4, h1 / 2, 0, 11.2, h1, w.depth, wallBrickMat, true);

  // South exterior window wall (+Z = zSouth = +5.2) with 2 HUGE clear glass windows!
  boxWall(g, colliders, w.u, w.v, roomCx, 0.45, w.depth / 2 - 0.18, roomLen, 0.9, 0.36, wallBrickMat, true);
  boxWall(g, colliders, w.u, w.v, roomCx, h1 - 0.25, w.depth / 2 - 0.18, roomLen, 0.5, 0.36, wallBrickMat, false);
  // Window mullions & glass
  const winPane = new THREE.Mesh(new THREE.PlaneGeometry(roomLen - 1.2, 2.45), glassMat);
  winPane.position.set(roomCx, 2.12, w.depth / 2 - 0.18);
  g.add(winPane);
  [-3.8, -0.2, 3.4].forEach((mx) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.26), toonMat('#e2e8f0'));
    m.position.set(mx, 2.12, w.depth / 2 - 0.18);
    g.add(m);
  });
  // Gray curtains flanking windows (IMG_6193!)
  const curtainMat = toonMat('#64748b', { side: THREE.DoubleSide });
  [-5.2, 4.9].forEach((cx) => {
    const curt = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.65, 0.22), curtainMat);
    curt.position.set(cx, 2.08, zSouth + 1.45);
    g.add(curt);
  });

  // Inner plaster back-fill for south wall pillar (avoid floating over glass!)
  const rulesPoster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 1.1),
    toonMat('#ffffff', { map: createRulesPosterTexture() })
  );
  rulesPoster.rotation.y = Math.PI;
  rulesPoster.position.set(4.5, 1.95, w.depth / 2 - 0.42);
  g.add(rulesPoster);

  // North corridor wall (z = zNorth = -3.2) with wooden door opening at x ∈ [-4.4, -3.1]
  boxWall(g, colliders, w.u, w.v, -5.1, h1 / 2, zNorth, 1.4, h1, 0.25, wallIntMat, true);
  boxWall(g, colliders, w.u, w.v, 1.15, h1 / 2, zNorth, 8.5, h1, 0.25, wallIntMat, true);
  // Dark brown wooden door frame + swinging leaf
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-4.35, 0, zNorth);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.08), woodDarkMat);
  doorLeaf.position.set(0.58, 1.15, 0);
  doorPivot.add(doorLeaf);
  g.add(doorPivot);
  let doorOpen = true;
  doorPivot.rotation.y = Math.PI * 0.48;

  // Front Wall (x = xFront = -5.8) — Iconic 崇德尚美 [国旗] 开智养正 + 4-panel blackboard!
  const frontTex = createClass12FrontWallTexture();
  const frontWallPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(roomW, h1),
    toonMat('#ffffff', { map: frontTex })
  );
  frontWallPlane.rotation.y = Math.PI / 2;
  frontWallPlane.position.set(xFront + 0.06, h1 / 2, roomCz);
  g.add(frontWallPlane);

  const bbTex = createClass12BlackboardTexture();
  const bb = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.38),
    toonMat('#ffffff', { map: bbTex })
  );
  bb.rotation.y = Math.PI / 2;
  bb.position.set(xFront + 0.14, 1.68, roomCz);
  g.add(bb);

  // Multimedia podium (gray body + iconic blue front panel + potted pothos plant!)
  const podium = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 1.35), toonMat('#cbd5e1'));
  podium.position.set(xFront + 1.15, 0.62, roomCz);
  g.add(podium);
  const podBlue = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.62), toonMat('#2563eb'));
  podBlue.position.set(xFront + 1.54, 0.72, roomCz);
  g.add(podBlue);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.16, 8), toonMat('#e2e8f0'));
  pot.position.set(xFront + 1.15, 1.22, roomCz + 0.35);
  g.add(pot);
  const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), toonMat('#22c55e'));
  plant.position.set(xFront + 1.15, 1.4, roomCz + 0.35);
  g.add(plant);

  // Back Wall (x = xBack = +5.4) — Iconic 2022级12班 Culture Board + 3x18 Blue/Orange Metal Lockers!
  const backWallSolid = new THREE.Mesh(new THREE.PlaneGeometry(roomW, h1), wallIntMat);
  backWallSolid.rotation.y = -Math.PI / 2;
  backWallSolid.position.set(xBack - 0.06, h1 / 2, roomCz);
  g.add(backWallSolid);

  const backBoardTex = createClass12BackBoardTexture();
  const backBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.45),
    toonMat('#ffffff', { map: backBoardTex })
  );
  backBoard.rotation.y = -Math.PI / 2;
  backBoard.position.set(xBack - 0.11, 2.38, roomCz);
  g.add(backBoard);

  // 3 rows x 16 columns blue & orange lockers (exact pattern from IMG_6194!)
  const blueLocker = toonMat('#1d4ed8');
  const orangeLocker = toonMat('#ea580c');
  const lockerRows = 3;
  const lockerCols = 16;
  const lw = 0.44;
  const lh = 0.42;
  for (let r = 0; r < lockerRows; r++) {
    for (let c = 0; c < lockerCols; c++) {
      const isOrange = (c === 3 && r === 1) || (c === 6 && r === 0) || (c === 11 && r === 1) || (c === 13 && r === 2) || (c === 14 && r === 0);
      const lk = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, lh - 0.02, lw - 0.02),
        isOrange ? orangeLocker : blueLocker
      );
      lk.position.set(xBack - 0.30, 0.4 + r * lh, zNorth + 0.8 + c * lw);
      g.add(lk);
    }
  }

  // 5 columns x 6 rows student desks ALL wrapped in iconic WHITE ruffled cloth covers!
  const bottleMat = toonMat('#bae6fd', { transparent: true, opacity: 0.78 });
  const bookColors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981'];
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row < 6; row++) {
      const dx = xFront + 2.55 + row * 1.18;
      const dz = zNorth + 1.05 + col * 1.52;

      // Desk frame
      const deskLegs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.66, 0.68), metalMat);
      deskLegs.position.set(dx, 0.42, dz);
      g.add(deskLegs);

      // White ruffled desk cloth cover (signature visual detail of the user's real classroom!)
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.78), clothWhiteMat);
      cover.position.set(dx, 0.78, dz);
      cover.castShadow = true;
      g.add(cover);

      // Wooden chair behind desk
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.42), chairWoodMat);
      chair.position.set(dx + 0.44, 0.72, dz);
      g.add(chair);

      // Small randomized book stack / water bottle / tissue box
      if ((col + row * 3) % 2 === 0) {
        const bk = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.08, 0.18),
          toonMat(bookColors[(col + row) % bookColors.length])
        );
        bk.position.set(dx - 0.08, 0.90, dz - 0.12);
        g.add(bk);
      }
      if ((col * 2 + row) % 3 === 0) {
        const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6), bottleMat);
        bt.position.set(dx - 0.12, 0.95, dz + 0.22);
        g.add(bt);
      }
    }
  }

  // Ceiling + 4 Rotating White 3-Blade Ceiling Fans + Hanging Fluorescent Lights!
  [-3.2, 2.2].forEach((fx) => {
    [-1.0, 3.0].forEach((fz) => {
      const fanPivot = new THREE.Group();
      fanPivot.position.set(fx, h1 - 0.58, fz);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 6), clothWhiteMat);
      rod.position.y = 0.22;
      fanPivot.add(rod);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), clothWhiteMat);
      fanPivot.add(hub);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.02, 0.11), clothWhiteMat);
        const a = (b / 3) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
        blade.rotation.y = -a;
        fanPivot.add(blade);
      }
      g.add(fanPivot);
      ceilingFans.push(fanPivot);
    });
  });

  // Interior warm ceiling fluorescent glow (balanced for crisp Bloom)
  const lightA = createPooledLight('#fffbeb', 9, 16, 1.4);
  lightA.position.set(-2.6, h1 - 0.5, roomCz);
  g.add(lightA);
  const lightB = createPooledLight('#fffbeb', 9, 16, 1.4);
  lightB.position.set(2.6, h1 - 0.5, roomCz);
  g.add(lightB);

  // Upper 4 floors resting cleanly above Ground Floor (y = h1)
  const dayLong = createErgaoBrickFacadeTexture(upperFloors, 8, false, brickColor, topWhite);
  const nightLong = createErgaoBrickFacadeTexture(upperFloors, 8, true, brickColor, topWhite);
  const dayShort = createErgaoBrickFacadeTexture(upperFloors, 3, false, brickColor, topWhite);
  const nightShort = createErgaoBrickFacadeTexture(upperFloors, 3, true, brickColor, topWhite);
  const matLong = toonMat('#ffffff', { map: dayLong });
  const matShort = toonMat('#ffffff', { map: dayShort });

  nightCallbacks.push((isNight) => {
    matLong.map = isNight ? nightLong : dayLong;
    matLong.emissive.set(isNight ? '#fde68a' : '#000000');
    matLong.emissiveIntensity = isNight ? 0.36 : 0;
    matLong.emissiveMap = isNight ? nightLong : null;
    matLong.needsUpdate = true;

    matShort.map = isNight ? nightShort : dayShort;
    matShort.emissive.set(isNight ? '#fde68a' : '#000000');
    matShort.emissiveIntensity = isNight ? 0.36 : 0;
    matShort.emissiveMap = isNight ? nightShort : null;
    matShort.needsUpdate = true;

    lightA.intensity = isNight ? 18 : 8;
    lightB.intensity = isNight ? 18 : 8;
  });

  const upperBody = new THREE.Mesh(
    new THREE.BoxGeometry(w.width, upperH, w.depth),
    [matShort, matShort, toonMat(roofColor), toonMat('#ebe7df'), matLong, matLong]
  );
  upperBody.position.y = h1 + upperH / 2;
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  g.add(upperBody);

  // White radiator under window (IMG_6193!)
  const rad = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.56, 0.16), toonMat('#f8fafc'));
  rad.position.set(-1.5, 0.42, w.depth / 2 - 0.52);
  g.add(rad);

  // Printer & water dispenser next to podium
  const printer = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.42), toonMat('#e2e8f0'));
  printer.position.set(xFront + 0.55, 1.05, zNorth + 0.9);
  g.add(printer);
  const sideDesk = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.86, 0.72), toonMat('#a17a55'));
  sideDesk.position.set(xFront + 0.55, 0.48, zNorth + 0.9);
  g.add(sideDesk);

  // Red fire extinguisher cabinet on corridor wall
  const fireBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.78, 0.22), toonMat('#dc2626'));
  fireBox.position.set(2.4, 1.2, zNorth - 0.16);
  g.add(fireBox);

  // Corridor door plaques: 高三(13)班 & adjacent 高三(5)班
  const p13 = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.34, 0.08),
    toonMat('#ffffff', { map: createSignTexture('2024届 高三(13)班', '', '#1e3a8a', '#f8fafc', '#93c5fd') })
  );
  p13.position.set(-3.75, 2.55, zNorth - 0.18);
  g.add(p13);

  const p5 = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.34, 0.08),
    toonMat('#ffffff', { map: createSignTexture('2024届 高三(5)班', '', '#1d4ed8', '#fef08a', '#facc15') })
  );
  p5.position.set(7.6, 2.55, zNorth - 0.18);
  g.add(p5);

  const tag = createNameTagSprite('中翼 1F · 2024届 高三(13)班 / (5)班', '崇德尚美 · 白桌套 · 蓝橙柜', '#facc15');
  tag.position.set(-2, h1 + upperH + 4.8, 0);
  tag.scale.set(11.5, 2.2, 1);
  g.add(tag);

  return {
    group: g,
    colliders,
    ceilingFans,
    seatLocal: { u: w.u + 1.0, v: w.v + 3.4, lookU: w.u + xFront + 0.5, lookV: w.v + roomCz },
    doorToggle: {
      position: new THREE.Vector3(w.u - 3.7, 1.5, w.v + zNorth),
      toggle: () => {
        doorOpen = !doorOpen;
        doorPivot.rotation.y = doorOpen ? Math.PI * 0.48 : 0;
        return doorOpen;
      },
      isOpen: () => doorOpen,
    },
  };
}
