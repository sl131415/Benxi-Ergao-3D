import * as THREE from 'three';
import type { AABB, ParcelData } from '../types';
import { localToWorld } from '../types';
import {
  createCurvedSloganTexture,
  createErgaoBrickFacadeTexture,
  createNameTagSprite,
  createSignTexture,
  createStairTowerGlassTexture,
  createTrackSixCourtsTexture,
  toonMat,
} from '../render/toonMaterials';
import { buildClass12Interior } from './interiorBuilder';

export interface CampusBuildResult {
  campusGroup: THREE.Group;
  colliders: AABB[];
  flagMesh: THREE.Mesh;
  treeCrowns: Array<{ mesh: THREE.Object3D; phase: number; baseRotZ: number }>;
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>;
  ceilingFans: THREE.Object3D[];
  hoopWorldPositions: THREE.Vector3[];
  seatLocal?: { u: number; v: number; lookU: number; lookV: number };
  doorToggle?: {
    position: THREE.Vector3;
    toggle: () => boolean;
    isOpen: () => boolean;
  };
}

function addBoxCollider(colliders: AABB[], cx: number, cz: number, w: number, d: number, label?: string) {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    label,
  });
}

function makeBrickBox(
  w: number,
  h: number,
  d: number,
  floors: number,
  baysLong: number,
  baysShort: number,
  brickColor: string,
  topWhite: string,
  roofColor: string,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): THREE.Mesh {
  const dayLong = createErgaoBrickFacadeTexture(floors, baysLong, false, brickColor, topWhite);
  const nightLong = createErgaoBrickFacadeTexture(floors, baysLong, true, brickColor, topWhite);
  const dayShort = createErgaoBrickFacadeTexture(floors, baysShort, false, brickColor, topWhite);
  const nightShort = createErgaoBrickFacadeTexture(floors, baysShort, true, brickColor, topWhite);

  const matLong = toonMat('#ffffff', { map: dayLong });
  const matShort = toonMat('#ffffff', { map: dayShort });
  const matRoof = toonMat(roofColor);

  nightCallbacks.push((isNight) => {
    matLong.map = isNight ? nightLong : dayLong;
    matLong.emissive.set(isNight ? '#fde68a' : '#000000');
    matLong.emissiveIntensity = isNight ? 0.34 : 0;
    matLong.emissiveMap = isNight ? nightLong : null;
    matLong.needsUpdate = true;

    matShort.map = isNight ? nightShort : dayShort;
    matShort.emissive.set(isNight ? '#fde68a' : '#000000');
    matShort.emissiveIntensity = isNight ? 0.34 : 0;
    matShort.emissiveMap = isNight ? nightShort : null;
    matShort.needsUpdate = true;
  });

  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    [matShort, matShort, matRoof, matRoof, matLong, matLong]
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Iconic protruding stair tower: dark brick pier + dark-green glass curtain wall + angled parapet crown! (IMG_6185) */
function createStairTower(
  u: number,
  v: number,
  w: number,
  d: number,
  baseH: number,
  extraH: number,
  brickColor: string,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): THREE.Group {
  const g = new THREE.Group();
  const h = baseH + extraH;
  g.position.set(u, 0, v);

  const dayGlass = createStairTowerGlassTexture(false);
  const nightGlass = createStairTowerGlassTexture(true);
  const glassMat = toonMat('#ffffff', { map: dayGlass });
  const brickMat = toonMat(brickColor);
  const trimMat = toonMat('#e5e3dd');

  nightCallbacks.push((isNight) => {
    glassMat.map = isNight ? nightGlass : dayGlass;
    glassMat.emissive.set(isNight ? '#4ade80' : '#000000');
    glassMat.emissiveIntensity = isNight ? 0.32 : 0;
    glassMat.emissiveMap = isNight ? nightGlass : null;
    glassMat.needsUpdate = true;
  });

  // Solid brick side core
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.56, h, d),
    brickMat
  );
  core.position.set(w * 0.22, h / 2, 0);
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Dark green glass curtain shaft facing the sports field (-X)
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.46, h - 0.8, d - 0.6),
    [brickMat, glassMat, toonMat('#243038'), toonMat('#111827'), glassMat, glassMat]
  );
  shaft.position.set(-w * 0.24, (h - 0.8) / 2, 0);
  shaft.castShadow = true;
  g.add(shaft);

  // Iconic white horizontal trim bands on brick side
  for (let f = 1; f <= 4; f++) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.26, d + 0.14), trimMat);
    band.position.set(w * 0.22, f * 3.8, 0);
    g.add(band);
  }

  // Signature slanted parapet wing fin rising above roof!
  const fin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 2.6, 0.65), brickMat);
  fin.position.set(w * 0.22, h + 0.9, -d / 2 + 0.35);
  fin.rotation.z = 0.22;
  g.add(fin);

  const finTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.25, 0.8), trimMat);
  finTrim.position.set(w * 0.22, h + 2.15, -d / 2 + 0.35);
  finTrim.rotation.z = 0.22;
  g.add(finTrim);

  return g;
}

/** Authentic curved green-painted gooseneck outdoor basketball hoop */
function createGreenHoop(facingX: number): THREE.Group {
  const g = new THREE.Group();
  const greenMat = toonMat('#166534');
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), greenMat);
  post.position.y = 1.4;
  post.castShadow = true;
  g.add(post);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.14), greenMat);
  arm.position.set(facingX * 0.52, 2.95, 0);
  arm.rotation.z = facingX * 0.18;
  g.add(arm);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.05, 1.75),
    toonMat('#e2e8f0', { transparent: true, opacity: 0.78 })
  );
  board.position.set(facingX * 1.02, 3.05, 0);
  g.add(board);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 6, 12), toonMat('#ea580c'));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(facingX * 1.32, 2.75, 0);
  g.add(rim);
  return g;
}

function createAnimeTree(scale = 1): { group: THREE.Group; crown: THREE.Group } {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22 * scale, 0.34 * scale, 2.9 * scale, 6),
    toonMat('#6f4e37')
  );
  trunk.position.y = 1.45 * scale;
  trunk.castShadow = true;
  group.add(trunk);

  const crown = new THREE.Group();
  crown.position.y = 3.1 * scale;
  const leafColors = ['#3e7d45', '#4c8e50', '#5a9e5c'];
  const puffs = [
    [0, 0.65, 0, 1.85],
    [-1.05, 0.1, 0.5, 1.25],
    [1.05, 0.15, -0.4, 1.25],
    [0.15, 0.05, 1.05, 1.15],
  ];
  puffs.forEach(([x, y, z, r], i) => {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * scale, 1),
      toonMat(leafColors[i % leafColors.length])
    );
    m.position.set(x * scale, y * scale, z * scale);
    m.castShadow = true;
    crown.add(m);
  });
  group.add(crown);
  return { group, crown };
}

export function buildCampus(scene: THREE.Scene, parcel: ParcelData): CampusBuildResult {
  const campusGroup = new THREE.Group();
  campusGroup.name = 'benxi_ergao_taizicheng_v2';
  campusGroup.position.set(parcel.frame.originX, 0, parcel.frame.originZ);
  campusGroup.rotation.y = parcel.frame.rotationY;

  const colliders: AABB[] = [];
  const nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  const treeCrowns: Array<{ mesh: THREE.Object3D; phase: number; baseRotZ: number }> = [];
  const ceilingFans: THREE.Object3D[] = [];

  const ec = parcel.eComplex;

  // 1. Sports Field: 6-lane red track + 6 (2x3) GREEN basketball courts!
  const tr = parcel.sports.track;
  const trackTexDay = createTrackSixCourtsTexture(false);
  const trackTexWet = createTrackSixCourtsTexture(true);
  const trackMat = new THREE.MeshStandardMaterial({
    map: trackTexDay,
    roughness: 0.78,
    metalness: 0.05,
  });
  const trackMesh = new THREE.Mesh(new THREE.PlaneGeometry(tr.length, tr.width), trackMat);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.set(tr.u, 0.16, tr.v);
  trackMesh.receiveShadow = true;
  campusGroup.add(trackMesh);

  nightCallbacks.push((isNight, isRainy) => {
    trackMat.map = isRainy ? trackTexWet : trackTexDay;
    trackMat.roughness = isRainy ? 0.14 : 0.78;
    trackMat.metalness = isRainy ? 0.42 : 0.05;
    trackMat.color.set(isNight && !isRainy ? '#8b95a5' : '#ffffff');
    trackMat.needsUpdate = true;
  });

  // 12 Green Curved Outdoor Basketball Hoops placed accurately along the 2x3 courts
  const hoopWorldPositions: THREE.Vector3[] = [];
  const courtUs = [29.5, 46.5];
  const courtRowVs = [34.0, 62.0, 90.0];
  for (const cu of courtUs) {
    for (const rv of courtRowVs) {
      const hNorth = createGreenHoop(1);
      hNorth.rotation.y = Math.PI / 2;
      hNorth.position.set(cu, 0.16, rv - 10.2);
      campusGroup.add(hNorth);
      const wn = localToWorld(cu, rv - 8.9, parcel.frame);
      hoopWorldPositions.push(new THREE.Vector3(wn.x, 2.95, wn.z));

      const hSouth = createGreenHoop(-1);
      hSouth.rotation.y = Math.PI / 2;
      hSouth.position.set(cu, 0.16, rv + 10.2);
      campusGroup.add(hSouth);
      const ws = localToWorld(cu, rv + 8.9, parcel.frame);
      hoopWorldPositions.push(new THREE.Vector3(ws.x, 2.95, ws.z));
    }
  }

  // West bleachers & subtle blue canopy
  const bl = parcel.sports.bleachers;
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.5 + i * 0.5, bl.length),
      toonMat('#94a3b8')
    );
    step.position.set(bl.u - i * 1.4, (0.5 + i * 0.5) / 2, bl.v);
    step.castShadow = true;
    campusGroup.add(step);
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, bl.length + 2), toonMat('#1d4ed8'));
  canopy.position.set(bl.u - 1.5, 4.4, bl.v);
  campusGroup.add(canopy);

  // 2. Main Spine Building along northeast road
  const sp = ec.spine;
  const spH = sp.floors * sp.floorHeight;
  const spineMesh = makeBrickBox(
    sp.width, spH, sp.depth, sp.floors, 20, 4,
    ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks
  );
  spineMesh.position.set(sp.u, spH / 2, sp.v);
  campusGroup.add(spineMesh);
  addBoxCollider(colliders, sp.u, sp.v, sp.width, sp.depth, '主脊梁教学楼');

  // 3. E-shape 3 Teaching Wings + 3 Iconic Dark-Green-Glass Sloped Stair Towers!
  let doorToggle: CampusBuildResult['doorToggle'];
  let seatLocal: CampusBuildResult['seatLocal'];
  for (const w of ec.wings) {
    const wH = w.floors * w.floorHeight;
    if (w.hasInterior) {
      const res = buildClass12Interior(w, ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks);
      campusGroup.add(res.group);
      colliders.push(...res.colliders);
      ceilingFans.push(...res.ceilingFans);
      seatLocal = res.seatLocal;
      doorToggle = res.doorToggle;
    } else {
      const wMesh = makeBrickBox(
        w.width, wH, w.depth, w.floors, 8, 3,
        ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks
      );
      wMesh.position.set(w.u, wH / 2, w.v);
      campusGroup.add(wMesh);
      addBoxCollider(colliders, w.u, w.v, w.width, w.depth, w.name);
    }

    // White parapet trim on wing roof
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.6, 0.5, w.depth + 0.6), toonMat(ec.beltWhiteColor));
    trim.position.set(w.u, wH + 0.25, w.v);
    campusGroup.add(trim);

    // Protruding dark-green glass stair tower at the sports-field end
    const tw = w.tower;
    const tower = createStairTower(tw.u, tw.v, tw.width, tw.depth, wH, tw.extraHeight, ec.wallBrickColor, nightCallbacks);
    campusGroup.add(tower);
    addBoxCollider(colliders, tw.u, tw.v, tw.width * 0.72, tw.depth * 0.78, `${w.name}楼梯塔`);
  }

  // 4. Northwest Curved Rotunda Wing with Red Core-Value Slogans (IMG_6185 far left!)
  const cw = ec.curvedWing;
  const cwH = cw.floors * cw.floorHeight;
  const cwBox = makeBrickBox(
    cw.width, cwH, cw.depth, cw.floors, 8, 3,
    ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks
  );
  cwBox.position.set(cw.u, cwH / 2, cw.v);
  campusGroup.add(cwBox);
  addBoxCollider(colliders, cw.u, cw.v, cw.width, cw.depth, cw.name);

  const rotundaDay = createCurvedSloganTexture(cw.slogans, false);
  const rotundaNight = createCurvedSloganTexture(cw.slogans, true);
  const rotundaMat = toonMat('#ffffff', { map: rotundaDay });
  nightCallbacks.push((isNight) => {
    rotundaMat.map = isNight ? rotundaNight : rotundaDay;
    rotundaMat.emissive.set(isNight ? '#fef3c7' : '#000000');
    rotundaMat.emissiveIntensity = isNight ? 0.26 : 0;
    rotundaMat.needsUpdate = true;
  });

  const rotunda = new THREE.Mesh(
    new THREE.CylinderGeometry(cw.rotundaRadius, cw.rotundaRadius, cwH + 0.4, 24, 1, false),
    [rotundaMat, toonMat(ec.roofColor), toonMat(ec.roofColor)]
  );
  rotunda.position.set(cw.rotundaU, (cwH + 0.4) / 2, cw.rotundaV);
  rotunda.rotation.y = Math.PI * 0.55;
  rotunda.castShadow = true;
  campusGroup.add(rotunda);
  addBoxCollider(colliders, cw.rotundaU, cw.rotundaV, cw.rotundaRadius * 1.4, cw.rotundaRadius * 1.4, '半圆形角楼');

  const rotundaCap = new THREE.Mesh(
    new THREE.CylinderGeometry(cw.rotundaRadius + 0.5, cw.rotundaRadius + 0.5, 0.7, 24),
    toonMat(ec.beltWhiteColor)
  );
  rotundaCap.position.set(cw.rotundaU, cwH + 0.7, cw.rotundaV);
  campusGroup.add(rotundaCap);

  // 5. Blue-gray Glass Atrium Hall between North & Middle Wings + Red Entrance Banner
  const at = ec.atrium;
  const atH = at.floors * at.floorHeight;
  const atrium = new THREE.Mesh(
    new THREE.BoxGeometry(at.width, atH, at.depth),
    toonMat('#5c6f78')
  );
  atrium.position.set(at.u, atH / 2, at.v);
  atrium.castShadow = true;
  campusGroup.add(atrium);
  addBoxCollider(colliders, at.u, at.v, at.width, at.depth, at.name);

  // Skylight roof grid
  const skylight = new THREE.Mesh(
    new THREE.BoxGeometry(at.width - 2, 0.6, at.depth - 2),
    toonMat('#94a3b8', { transparent: true, opacity: 0.75 })
  );
  skylight.position.set(at.u, atH + 0.3, at.v);
  campusGroup.add(skylight);

  // Red banner facing sports field (matches IMG_6185 center porch!)
  const bannerTex = createSignTexture(at.bannerText, '', '#991b1b', '#fef08a', '#fbbf24');
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 1.45),
    new THREE.MeshBasicMaterial({ map: bannerTex })
  );
  banner.rotation.y = -Math.PI / 2;
  banner.position.set(at.u - at.width / 2 - 0.15, 3.8, at.v);
  campusGroup.add(banner);

  // 6. Subtle floating campus landmark tags
  const mainTag = createNameTagSprite('本溪市第二高级中学 · 太子城校区', '崇德尚美 · 开智养正', '#ef4444');
  mainTag.position.set(96, 26.5, 62);
  mainTag.scale.set(14, 2.8, 1);
  campusGroup.add(mainTag);

  // 7. Southeast Main Gate Archway & Guard House
  const gate = new THREE.Group();
  gate.position.set(parcel.gate.u, 0, parcel.gate.v);
  const pMat = toonMat(ec.wallBrickColor);
  [-6.2, 6.2].forEach((px) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.4, 1.6), pMat);
    p.position.set(px, 2.7, 0);
    p.castShadow = true;
    gate.add(p);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(15.2, 2.0, 1.4), pMat);
  beam.position.set(0, 5.1, 0);
  beam.castShadow = true;
  gate.add(beam);

  const gateSignTex = createSignTexture(parcel.gate.signText, parcel.gate.subText, '#7f1d1d', '#fde68a', '#f59e0b');
  const signF = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 2.2), toonMat('#ffffff', { map: gateSignTex }));
  signF.position.set(0, 5.1, 0.74);
  gate.add(signF);
  const signB = signF.clone();
  signB.position.z = -0.74;
  signB.rotation.y = Math.PI;
  gate.add(signB);
  campusGroup.add(gate);

  const gh = parcel.guardHouse;
  const guardHouse = new THREE.Mesh(new THREE.BoxGeometry(gh.width, 3.2, gh.depth), toonMat(ec.wallTopWhiteColor));
  guardHouse.position.set(gh.u, 1.6, gh.v);
  campusGroup.add(guardHouse);
  addBoxCollider(colliders, gh.u, gh.v, gh.width, gh.depth, '门卫室');

  // 8. Flagpole with animated PRC red flag
  const fp = parcel.sports.flagpole;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.45, 12), toonMat('#cbd5e1'));
  plinth.position.set(fp.u, 0.22, fp.v);
  campusGroup.add(plinth);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 13.5, 10), toonMat('#e2e8f0'));
  pole.position.set(fp.u, 7.0, fp.v);
  campusGroup.add(pole);
  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.0, 12, 6),
    toonMat('#dc2626', { side: THREE.DoubleSide })
  );
  flagMesh.position.set(fp.u + 1.5, 12.6, fp.v);
  campusGroup.add(flagMesh);

  // 9. Campus trees (gentle breeze)
  parcel.trees.forEach(([tu, tv], i) => {
    const { group, crown } = createAnimeTree(0.85 + ((i * 13) % 8) * 0.05);
    group.position.set(tu, 0, tv);
    campusGroup.add(group);
    treeCrowns.push({ mesh: crown, phase: i * 1.13, baseRotZ: 0 });
  });

  // 10. Campus street lamps (warm glow at night & rainy night!)
  const lampBulbs: THREE.MeshBasicMaterial[] = [];
  const lampLights: THREE.PointLight[] = [];
  parcel.lamps.forEach(([lu, lv], idx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), toonMat('#1e293b'));
    post.position.set(lu, 2.6, lv);
    campusGroup.add(post);

    const bulbMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bulbMat);
    bulb.position.set(lu, 5.35, lv);
    campusGroup.add(bulb);
    lampBulbs.push(bulbMat);

    if (idx % 2 === 0) {
      const pl = new THREE.PointLight('#fde68a', 0, 32, 1.4);
      pl.position.set(lu, 5.0, lv);
      campusGroup.add(pl);
      lampLights.push(pl);
    }
  });

  nightCallbacks.push((isNight, isRainy) => {
    lampBulbs.forEach((m) => m.color.set(isNight ? '#fef08a' : '#e2e8f0'));
    lampLights.forEach((pl) => {
      pl.intensity = isRainy ? 30 : isNight ? 22 : 0;
    });
  });

  scene.add(campusGroup);
  return { campusGroup, colliders, flagMesh, treeCrowns, nightCallbacks, ceilingFans, hoopWorldPositions, seatLocal, doorToggle };
}
