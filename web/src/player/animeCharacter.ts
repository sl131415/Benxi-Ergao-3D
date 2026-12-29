import * as THREE from 'three';
import { toonMat } from '../render/toonMaterials';

// ---- 本溪二高太子城校区 学生角色统一调色板 ----
const HAIR = '#1b1b24';
const HAIR_HI = '#3c3c50';
const SKIN = '#f6d9c2';
const JACKET = '#2f7fb5';
const JACKET_DARK = '#1f5f96';
const SHIRT = '#f2f4f8';
const TIE = '#c0392b';
const PANTS = '#1e2228';
const SHOE = '#f0f0f0';
const SOLE = '#d8d8d8';
const BUTTON = '#d9d9e0';

export interface AnimeCharOptions {
  hairColor?: string;
  jacketColor?: string;
  shirtColor?: string;
  pantsColor?: string;
  tieColor?: string;
  skinColor?: string;
  bagColor?: string;
  hasBag?: boolean;
  isSkirt?: boolean;
  isFemaleHair?: boolean;
  outline?: boolean;
  scale?: number;
}

export interface AnimeCharRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  calfL: THREE.Group;
  calfR: THREE.Group;
  animPhase: number;
}

function createAnimeFaceTexture(eyeColor = '#2563eb', skin = '#fde4cc'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle rosy anime cheeks
  const drawBlush = (x: number, y: number) => {
    const g = ctx.createRadialGradient(x, y, 4, x, y, 42);
    g.addColorStop(0, 'rgba(244, 114, 140, 0.36)');
    g.addColorStop(1, 'rgba(244, 114, 140, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(148, 326);
  drawBlush(364, 326);

  // Expressive anime eyes
  const drawEye = (cx: number, cy: number) => {
    // Upper lash arc
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 6, 44, 36, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 38, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    // Iris gradient
    const ig = ctx.createLinearGradient(0, cy - 26, 0, cy + 32);
    ig.addColorStop(0, '#0f172a');
    ig.addColorStop(0.45, eyeColor);
    ig.addColorStop(1, '#7dd3fc');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 24, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pupil
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Sparkling double highlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 10, cy - 10, 9, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy + 12, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Crisp top lash line
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 40, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    // Eyebrow
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 52);
    ctx.quadraticCurveTo(cx, cy - 64, cx + 32, cy - 50);
    ctx.stroke();
  };
  drawEye(178, 266);
  drawEye(334, 266);

  // Delicate nose dot
  ctx.fillStyle = 'rgba(180, 120, 96, 0.55)';
  ctx.beginPath();
  ctx.ellipse(256, 326, 5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm gentle anime smile
  ctx.strokeStyle = '#9f4f52';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(228, 368);
  ctx.quadraticCurveTo(256, 388, 284, 368);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const outlineMat = new THREE.MeshBasicMaterial({ color: '#111827', side: THREE.BackSide });

function addOutlined(parent: THREE.Object3D, mesh: THREE.Mesh, withOutline = true, thickness = 1.055) {
  mesh.castShadow = true;
  parent.add(mesh);
  if (withOutline) {
    const shell = new THREE.Mesh(mesh.geometry, outlineMat);
    shell.scale.setScalar(thickness);
    mesh.add(shell);
  }
  return mesh;
}

/**
 * Multi-joint stylized 6.5-head anime campus character (replaces simple boxes!).
 * Includes anime eye face texture, layered bangs hair, blazer/shirt/tie, backpack & BackSide cel outline.
 */
export function buildAnimeCharacter(opts: AnimeCharOptions = {}): AnimeCharRig {
  const {
    hairColor = '#1e293b',
    jacketColor = '#1e3a8a',
    shirtColor = '#f8fafc',
    pantsColor = '#1e293b',
    tieColor = '#dc2626',
    skinColor = '#fde4cc',
    bagColor = '#334155',
    hasBag = true,
    isSkirt = false,
    isFemaleHair = false,
    outline = true,
    scale = 1.0,
  } = opts;

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.84;
  root.add(bodyGroup);

  const skinMat = toonMat(skinColor);
  const jacketMat = toonMat(jacketColor);
  const shirtMat = toonMat(shirtColor);
  const pantsMat = toonMat(pantsColor);
  const hairMat = toonMat(hairColor);
  const shoeMat = toonMat(SHOE);
  const soleMat = toonMat(SOLE);
  const tieMat = toonMat(tieColor);
  const jacketDarkMat = toonMat(JACKET_DARK);
  const buttonMat = toonMat(BUTTON);
  const hairHiMat = toonMat(HAIR_HI);

  // Pelvis / Skirt
  if (isSkirt) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.29, 0.34, 14), pantsMat);
    skirt.position.y = -0.02;
    addOutlined(bodyGroup, skirt, outline, 1.045);
  } else {
    const hip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), pantsMat);
    hip.position.y = 0.02;
    addOutlined(bodyGroup, hip, outline, 1.05);
  }

  // Torso blazer + white shirt V + red school tie
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.46, 0.22), jacketMat);
  torso.position.y = 0.32;
  addOutlined(bodyGroup, torso, outline, 1.05);

  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.235), shirtMat);
  shirtFront.position.set(0, 0.42, 0.01);
  bodyGroup.add(shirtFront);

  // 校服门襟两条竖直薄板 + 三颗纽扣
  [-0.045, 0.045].forEach((px) => {
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.34, 0.012), jacketDarkMat);
    placket.position.set(px, 0.30, 0.118);
    bodyGroup.add(placket);
  });
  [0.20, 0.30, 0.40].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 10), buttonMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, by, 0.128);
    bodyGroup.add(btn);
  });

  // 领结小方块 + 领带
  const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.25), tieMat);
  tieKnot.position.set(0, 0.505, 0.015);
  bodyGroup.add(tieKnot);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.245), tieMat);
  tie.position.set(0, 0.37, 0.015);
  bodyGroup.add(tie);

  // White school-uniform collar trim
  const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), shirtMat);
  collarL.position.set(-0.08, 0.53, 0.01);
  collarL.rotation.z = -0.35;
  const collarR = collarL.clone();
  collarR.position.x = 0.08;
  collarR.rotation.z = 0.35;
  bodyGroup.add(collarL, collarR);

  // 外套翻领（深色折叠三角）
  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.15, 0.02), jacketDarkMat);
  lapelL.position.set(-0.085, 0.47, 0.115);
  lapelL.rotation.z = -0.42;
  const lapelR = lapelL.clone();
  lapelR.position.x = 0.085;
  lapelR.rotation.z = 0.42;
  bodyGroup.add(lapelL, lapelR);

  // Stylized backpack with front pocket
  if (hasBag) {
    const bagMat = toonMat(bagColor);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.14), bagMat);
    bag.position.set(0, 0.31, -0.17);
    addOutlined(bodyGroup, bag, outline, 1.05);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.05), toonMat('#475569'));
    pocket.position.set(0, 0.22, -0.25);
    bodyGroup.add(pocket);
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.018, 0.02), toonMat('#facc15'));
    zipper.position.set(0, 0.29, -0.27);
    bodyGroup.add(zipper);
  }

  // Neck + Anime Head + Layered Hair
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.58;
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10), skinMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  const faceTex = createAnimeFaceTexture('#2563eb', skinColor);
  const headGeo = new THREE.SphereGeometry(0.22, 20, 16);
  const headMesh = new THREE.Mesh(headGeo, toonMat('#ffffff', { map: faceTex }));
  headMesh.position.y = 0.26;
  // Rotate sphere so face UV front (u=0.5) faces +Z toward player forward!
  headMesh.rotation.y = -Math.PI / 2;
  addOutlined(headGroup, headMesh, outline, 1.055);

  // Hair cap
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.238, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairTop.position.set(0, 0.27, -0.018);
  addOutlined(headGroup, hairTop, outline, 1.045);

  // Layered bangs lifted slightly so expressive anime eyes clearly shine!
  for (let i = -2; i <= 2; i++) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.11, 5), hairMat);
    bang.position.set(i * 0.058, 0.415 - Math.abs(i) * 0.008, 0.195);
    bang.rotation.x = Math.PI + 0.18;
    bang.rotation.z = i * -0.14;
    headGroup.add(bang);
  }
  // Side locks + 鬓角细长楔形
  [-0.19, 0.19].forEach((sx) => {
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.06, isFemaleHair ? 0.36 : 0.19, 0.11), hairMat);
    lock.position.set(sx, isFemaleHair ? 0.16 : 0.23, 0.07);
    headGroup.add(lock);
    const sideburn = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.13, 4), hairMat);
    sideburn.position.set(sx * 0.92, 0.20, 0.13);
    sideburn.rotation.x = Math.PI;
    sideburn.rotation.z = sx > 0 ? -0.1 : 0.1;
    headGroup.add(sideburn);
  });
  // 呆毛
  const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.12, 6), hairMat);
  ahoge.position.set(0.02, 0.50, -0.01);
  ahoge.rotation.z = -0.44;
  headGroup.add(ahoge);
  // 发丝高光带
  const hairHi = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.012, 0.004), hairHiMat);
  hairHi.position.set(0, 0.44, 0.152);
  hairHi.rotation.x = -0.6;
  headGroup.add(hairHi);
  // Back hair puff / ponytail
  const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.36, isFemaleHair ? 0.42 : 0.24, 0.16), hairMat);
  backHair.position.set(0, isFemaleHair ? 0.15 : 0.22, -0.16);
  headGroup.add(backHair);

  // Multi-segment Arms
  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 0.50, 0);
    bodyGroup.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.26, 8), jacketMat);
    upper.position.y = -0.13;
    addOutlined(shoulder, upper, outline, 1.06);

    const elbow = new THREE.Group();
    elbow.position.y = -0.26;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.24, 8), jacketMat);
    fore.position.y = -0.12;
    addOutlined(elbow, fore, outline, 1.06);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), jacketDarkMat);
    cuff.position.y = -0.235;
    elbow.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), skinMat);
    hand.scale.set(0.9, 1.1, 0.6);
    hand.position.y = -0.275;
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const aL = makeArm(-1);
  const aR = makeArm(1);

  // Multi-segment Legs + Sneakers
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.0, 0);
    bodyGroup.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.38, 8), isSkirt ? skinMat : pantsMat);
    thigh.position.y = -0.19;
    addOutlined(hip, thigh, outline, 1.055);

    const knee = new THREE.Group();
    knee.position.y = -0.38;
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.36, 8), isSkirt ? shirtMat : pantsMat);
    calf.position.y = -0.18;
    addOutlined(knee, calf, outline, 1.055);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.22), shoeMat);
    shoe.position.set(0, -0.38, 0.05);
    addOutlined(knee, shoe, outline, 1.06);

    // 鞋头略前伸 + 两条细白鞋带
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), shoeMat);
    toe.scale.set(1.0, 0.75, 1.0);
    toe.position.set(0, -0.385, 0.155);
    knee.add(toe);
    [-0.03, 0.03].forEach((lz) => {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.008, 0.012), shirtMat);
      lace.position.set(0, -0.332, 0.05 + lz);
      knee.add(lace);
    });

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.23), soleMat);
    sole.position.set(0, -0.43, 0.05);
    knee.add(sole);

    return { hip, knee };
  };
  const lL = makeLeg(-1);
  const lR = makeLeg(1);

  return {
    root,
    bodyGroup,
    headGroup,
    armL: aL.shoulder,
    armR: aR.shoulder,
    forearmL: aL.elbow,
    forearmR: aR.elbow,
    legL: lL.hip,
    legR: lR.hip,
    calfL: lL.knee,
    calfR: lR.knee,
    animPhase: 0,
  };
}

export function animateAnimeCharacter(
  rig: AnimeCharRig,
  dt: number,
  speedRatio: number,
  grounded: boolean,
  gliding: boolean
) {
  if (gliding) {
    rig.armL.rotation.x = -2.6;
    rig.armR.rotation.x = -2.6;
    rig.armL.rotation.z = -0.35;
    rig.armR.rotation.z = 0.35;
    rig.legL.rotation.x = 0.35;
    rig.legR.rotation.x = 0.15;
    rig.calfL.rotation.x = 0.45;
    rig.calfR.rotation.x = 0.3;
    rig.bodyGroup.rotation.x = 0.28;
    return;
  }

  rig.armL.rotation.z = 0;
  rig.armR.rotation.z = 0;
  rig.bodyGroup.rotation.x = speedRatio > 0.2 ? 0.1 * speedRatio : 0;

  if (!grounded) {
    rig.legL.rotation.x = -0.4;
    rig.legR.rotation.x = 0.35;
    rig.calfL.rotation.x = 0.55;
    rig.calfR.rotation.x = 0.35;
    rig.armL.rotation.x = -0.7;
    rig.armR.rotation.x = -0.5;
    return;
  }

  if (speedRatio > 0.05) {
    rig.animPhase += dt * (7.5 + speedRatio * 7.5);
    const s = Math.sin(rig.animPhase);
    const amp = 0.55 + speedRatio * 0.25;
    rig.legL.rotation.x = s * amp;
    rig.legR.rotation.x = -s * amp;
    rig.calfL.rotation.x = Math.max(0, -s) * 0.65;
    rig.calfR.rotation.x = Math.max(0, s) * 0.65;
    rig.armL.rotation.x = -s * amp * 0.85;
    rig.armR.rotation.x = s * amp * 0.85;
    rig.forearmL.rotation.x = -0.35;
    rig.forearmR.rotation.x = -0.35;
    rig.bodyGroup.position.y = 0.84 + Math.abs(Math.cos(rig.animPhase)) * 0.05 * speedRatio;
  } else {
    rig.animPhase += dt * 1.9;
    rig.legL.rotation.x *= 0.82;
    rig.legR.rotation.x *= 0.82;
    rig.calfL.rotation.x *= 0.82;
    rig.calfR.rotation.x *= 0.82;
    rig.armL.rotation.x *= 0.82;
    rig.armR.rotation.x *= 0.82;
    rig.forearmL.rotation.x = -0.1;
    rig.forearmR.rotation.x = -0.1;
    rig.bodyGroup.position.y = 0.84 + Math.sin(rig.animPhase) * 0.015;
    rig.headGroup.rotation.y = Math.sin(rig.animPhase * 0.6) * 0.08;
  }
}
