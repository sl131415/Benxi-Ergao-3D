import * as THREE from 'three';
import type { ParcelData } from '../types';
import { localToWorld } from '../types';
import {
  createCurvedSloganTexture,
  createErgaoBrickFacadeTexture,
  createSignTexture,
  createTrackSixCourtsTexture,
  toonMat,
} from '../render/toonMaterials';
import { WalkPhysics } from '../player/walkPhysics';
import { buildFullWalkableTeachingComplex } from './fullInteriorBuilder';
import { buildUndergroundWorld, UNDERGROUND_ENTRANCES } from './undergroundBuilder';
import { createPooledLight } from '../render/lightPool';

function createTrackHoleAlphaMap(
  minU: number,
  maxU: number,
  minV: number,
  maxV: number,
  holes: Array<{ minU: number; maxU: number; minV: number; maxV: number }>,
  size = 512
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000000';
  const spanU = Math.max(0.001, maxU - minU);
  const spanV = Math.max(0.001, maxV - minV);
  for (const h of holes) {
    const x0 = ((h.minU - minU) / spanU) * size;
    const y0 = ((h.minV - minV) / spanV) * size;
    const w = ((h.maxU - h.minU) / spanU) * size;
    const d = ((h.maxV - h.minV) / spanV) * size;
    ctx.fillRect(x0, y0, w, d);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface CampusBuildResult {
  campusGroup: THREE.Group;
  physics: WalkPhysics;
  flagMesh: THREE.Mesh;
  treeCrowns: Array<{ mesh: THREE.Object3D; phase: number; baseRotZ: number }>;
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>;
  ceilingFans: THREE.Object3D[];
  hoopWorldPositions: THREE.Vector3[];
  seatLocal?: { u: number; v: number; y: number; lookU: number; lookV: number };
  doorToggle?: { position: THREE.Vector3; toggle: () => boolean; isOpen: () => boolean };
  artCenterSpawn: { u: number; v: number; y: number };
  canteenSpawn: { u: number; v: number; y: number };
}

function createDeepBrickTexture(widthMeters: number, heightMeters: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // 灰缝底色：柔和深褐，1.5px 细缝（避免高对比细缝在远景形成斜波纹摩尔纹）
  ctx.fillStyle = '#4a251d';
  ctx.fillRect(0, 0, size, size);
  // 砖块尺寸放大一倍：低重复密度 + 高纹理频率裕量，根除高频 repeat 摩尔纹
  const rowH = 32;
  const brickW = 128;
  const palette = ['#7A3327', '#6E2C22', '#5E241C'];
  for (let row = 0; row * rowH < size; row++) {
    const y = row * rowH;
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let i = -1; i * brickW < size + brickW; i++) {
      const bx = i * brickW + offset;
      const col = new THREE.Color(palette[(row + i + palette.length * 4) % palette.length]);
      col.multiplyScalar(0.92 + Math.random() * 0.16);
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.fillRect(bx + 0.75, y + 0.75, brickW - 1.5, rowH - 1.5);
    }
  }
  // 砖面轻微随机明暗噪点（模拟烧结色差，不引入高频条纹）
  ctx.globalAlpha = 0.07;
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#2a1208';
    ctx.fillRect(Math.random() * size, Math.random() * size, 5 + Math.random() * 9, 5 + Math.random() * 9);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // 每 3.8m 平铺一次：配合三线性 Mipmap 与 8x 各向异性，远景柔和无波纹
  tex.repeat.set(Math.max(1, widthMeters / 3.8), Math.max(1, heightMeters / 3.8));
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addFacadeBeltLines(
  parent: THREE.Object3D,
  u: number,
  v: number,
  w: number,
  d: number,
  floors: number,
  floorHeight: number
): void {
  const beltMat = new THREE.MeshStandardMaterial({ color: '#E6E0D0', roughness: 0.7, metalness: 0.0 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#EDE7D6', roughness: 0.7, metalness: 0.0 });
  for (let f = 1; f < floors; f++) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.2, d + 0.12), beltMat);
    belt.position.set(u, f * floorHeight, v);
    belt.castShadow = true;
    parent.add(belt);
  }
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.35, d + 0.16), capMat);
  cap.position.set(u, floors * floorHeight + 0.175, v);
  cap.castShadow = true;
  parent.add(cap);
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
  const dayLong = createDeepBrickTexture(w, h);
  const dayShort = createDeepBrickTexture(d, h);
  const nightLong = createErgaoBrickFacadeTexture(floors, baysLong, true, brickColor, topWhite);
  const nightShort = createErgaoBrickFacadeTexture(floors, baysShort, true, brickColor, topWhite);
  const matLong = new THREE.MeshStandardMaterial({ map: dayLong, roughness: 0.85, metalness: 0.0 });
  const matShort = new THREE.MeshStandardMaterial({ map: dayShort, roughness: 0.85, metalness: 0.0 });
  void roofColor; // 屋面统一深炭灰，保留参数以兼容既有调用签名
  const matRoof = new THREE.MeshStandardMaterial({ color: '#2A2C2E', roughness: 0.9, metalness: 0.0 });

  nightCallbacks.push((isNight) => {
    matLong.emissive.set(isNight ? '#fde68a' : '#000000');
    matLong.emissiveIntensity = isNight ? 0.34 : 0;
    matLong.emissiveMap = isNight ? nightLong : null;
    matLong.needsUpdate = true;

    matShort.emissive.set(isNight ? '#fde68a' : '#000000');
    matShort.emissiveIntensity = isNight ? 0.34 : 0;
    matShort.emissiveMap = isNight ? nightShort : null;
    matShort.needsUpdate = true;
  });

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    [matShort, matShort, matRoof, matRoof, matLong, matLong]
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Walk-through exterior dark-green glass curtain shell for the 3 stair towers (no blocking core!) */
function createOpenStairTowerShell(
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

  const floorCount = Math.max(1, Math.round(baseH / 3.6));
  const floorH = baseH / floorCount;

  // 青黑反光玻璃幕墙本体（抖音 1:1：深青黑玻璃 + 深色铝框分格 + 内侧青色发光条）
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1a26,
    transparent: true,
    opacity: 0.55,
    roughness: 0.12,
    metalness: 0.25,
    envMapIntensity: 1.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const brickMat = toonMat(brickColor);
  const trimMat = toonMat('#e5e3dd');
  const mullionMat = new THREE.MeshStandardMaterial({ color: '#14171c', metalness: 0.62, roughness: 0.38 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.95,
  });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x67e8f9, emissiveIntensity: 1.5 });

  nightCallbacks.push((isNight) => {
    glowMat.emissiveIntensity = isNight ? 1.9 : 1.3;
    bandMat.emissiveIntensity = isNight ? 2.2 : 1.6;
    glassMat.opacity = isNight ? 0.42 : 0.55;
    glassMat.needsUpdate = true;
  });

  // Outer translucent green glass shaft (player climbs freely inside!)
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
  shaft.position.y = h / 2;
  g.add(shaft);

  // 四个立面（内缩 0.15m）：[x, z, 朝向, 面宽]
  const inset = 0.15;
  const faces: Array<[number, number, number, number]> = [
    [-(w / 2 - inset), 0, Math.PI / 2, d],
    [w / 2 - inset, 0, Math.PI / 2, d],
    [0, -(d / 2 - inset), 0, w],
    [0, d / 2 - inset, 0, w],
  ];

  // 通高竖向绿色发光条（每层一段）+ 每层平台水平亮绿光带
  const stripH = Math.max(0.6, floorH - 0.4);
  for (let f = 0; f < floorCount; f++) {
    const yMid = f * floorH + floorH / 2;
    const yBand = f * floorH + 0.06;
    for (const [fx, fz, ry, span] of faces) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.9, stripH, 0.06), glowMat);
      strip.position.set(fx, yMid, fz);
      strip.rotation.y = ry;
      g.add(strip);
      const band = new THREE.Mesh(new THREE.BoxGeometry(span - 0.3, 0.12, 0.08), bandMat);
      band.position.set(fx, yBand, fz);
      band.rotation.y = ry;
      g.add(band);
    }
  }

  // 竖向金属竖梃（每 1.2m 一根，通高）+ 每层一道横向框料
  for (const [fx, fz, ry, span] of faces) {
    for (let s = -span / 2 + 0.6; s < span / 2 - 0.1; s += 1.2) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.12), mullionMat);
      m.position.set(fx, h / 2, fz);
      m.rotation.y = ry;
      m.translateX(s);
      g.add(m);
    }
  }
  for (let f = 1; f <= floorCount; f++) {
    const y = Math.min(f * floorH, h - 0.1);
    for (const [fx, fz, ry, span] of faces) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(span + 0.04, 0.1, 0.12), mullionMat);
      bar.position.set(fx, y, fz);
      bar.rotation.y = ry;
      g.add(bar);
    }
  }

  // Corner brick structural piers
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.65, h, 0.65), brickMat);
      pier.position.set(sx * (w / 2 - 0.3), h / 2, sz * (d / 2 - 0.3));
      pier.castShadow = true;
      g.add(pier);
    });
  });

  // Signature slanted parapet wing fin rising above roof!
  const fin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 2.4, 0.55), brickMat);
  fin.position.set(w * 0.16, h + 0.85, -d / 2 + 0.28);
  fin.rotation.z = 0.2;
  g.add(fin);
  const finTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.24, 0.72), trimMat);
  finTrim.position.set(w * 0.16, h + 2.0, -d / 2 + 0.28);
  finTrim.rotation.z = 0.2;
  g.add(finTrim);

  // Glowing green EXIT sign above tower ground doorway
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.7),
    new THREE.MeshBasicMaterial({ map: createSignTexture('楼梯直通 1-5F / 天台', '', '#065f46', '#a7f3d0', '#34d399') })
  );
  exitSign.rotation.y = -Math.PI / 2;
  exitSign.position.set(-w / 2 - 0.12, 3.1, 0);
  g.add(exitSign);

  return g;
}

/** 6F 红砖校名塔楼：竖排白字「本溪市第二高级中学」+ 白色镂空方框塔冠（抖音 1:1 实拍校准） */
function createNameTower(
  u: number,
  v: number,
  w: number,
  d: number,
  floors: number,
  floorHeight: number,
  brickColor: string,
  topWhite: string,
  roofColor: string,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): THREE.Group {
  const h = floors * floorHeight;
  const g = new THREE.Group();
  g.position.set(u, 0, v);

  const body = makeBrickBox(w, h, d, floors, 3, 3, brickColor, topWhite, roofColor, nightCallbacks);
  body.position.y = h / 2;
  g.add(body);

  // 白色镂空方框塔冠：底台 + 四角立柱 + 顶部回形梁（中空透天）
  const crownMat = toonMat('#F4F2EC');
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.5, d + 0.5), crownMat);
  cap.position.y = h + 0.25;
  cap.castShadow = true;
  g.add(cap);
  const postH = 3.4;
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, postH, 0.55), crownMat);
      post.position.set(sx * (w / 2 - 0.28), h + 0.5 + postH / 2, sz * (d / 2 - 0.28));
      post.castShadow = true;
      g.add(post);
    });
  });
  const ringY = h + 0.5 + postH;
  const beamN = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, 0.55), crownMat);
  beamN.position.set(0, ringY, -(d / 2 - 0.28));
  g.add(beamN);
  const beamS = beamN.clone();
  beamS.position.z = d / 2 - 0.28;
  g.add(beamS);
  const beamW = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, d + 0.5), crownMat);
  beamW.position.set(-(w / 2 - 0.28), ringY, 0);
  g.add(beamW);
  const beamE = beamW.clone();
  beamE.position.x = w / 2 - 0.28;
  g.add(beamE);

  // 竖排白字「本溪市第二高级中学」：南面（朝校门）+ 西面（朝操场，photo_day 主视角可见）
  const textTex = createVerticalNameTexture('本溪市第二高级中学');
  const textMat = new THREE.MeshBasicMaterial({ map: textTex, transparent: true, side: THREE.DoubleSide });
  const textPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 15.4), textMat);
  textPlane.position.set(0, 9.8, d / 2 + 0.06);
  g.add(textPlane);
  const textPlaneWest = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 15.4), textMat);
  textPlaneWest.position.set(-(w / 2 + 0.08), 9.8, 0);
  textPlaneWest.rotation.y = -Math.PI / 2;
  g.add(textPlaneWest);
  // 夜间校名保持清晰可读：微弱暖白（Basic 材质不受光照，直接改色相）
  nightCallbacks.push((isNight) => {
    textMat.color.set(isNight ? '#ffe9c4' : '#ffffff');
  });

  // 抖音实拍细节：6 层塔身南/西立面两侧短白色水平嵌条
  const inlayMat = toonMat('#F4F2EC');
  for (let f = 2; f <= 5; f++) {
    const y = f * floorHeight - 1.15;
    [-1, 1].forEach((s) => {
      const stripS = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.07), inlayMat);
      stripS.position.set(s * (w / 2 - 0.55), y, d / 2 + 0.05);
      g.add(stripS);
      const stripW = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 1.7), inlayMat);
      stripW.position.set(-(w / 2 + 0.05), y, s * (d / 2 - 0.55));
      g.add(stripW);
    });
  }

  return g;
}

/** 竖排白字贴图（红砖塔楼校名牌，逐字竖排 + 白字阴影） */
function createVerticalNameTexture(text: string): THREE.CanvasTexture {
  const chars = Array.from(text);
  const cw = 256;
  const ch = Math.max(256, chars.length * 108 + 40);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, cw, ch);
  ctx.font = 'bold 96px "Microsoft YaHei", "SimHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((chr, i) => {
    const y = 54 + i * 108;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(chr, cw / 2 + 4, y + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chr, cw / 2, y);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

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
  campusGroup.name = 'benxi_ergao_taizicheng_v4';
  campusGroup.position.set(parcel.frame.originX, 0, parcel.frame.originZ);
  campusGroup.rotation.y = parcel.frame.rotationY;

  const physics = new WalkPhysics();
  const nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  const treeCrowns: Array<{ mesh: THREE.Object3D; phase: number; baseRotZ: number }> = [];

  const ec = parcel.eComplex;

  // 1. Sports Field: 6-lane dark red track + 6 (2x3) GREEN basketball courts (with stairwell cutouts!)
  const tr = parcel.sports.track;
  const trackTexDay = createTrackSixCourtsTexture(false);
  const trackTexWet = createTrackSixCourtsTexture(true);
  const trackAlpha = createTrackHoleAlphaMap(
    tr.u - tr.length / 2,
    tr.u + tr.length / 2,
    tr.v - tr.width / 2,
    tr.v + tr.width / 2,
    [UNDERGROUND_ENTRANCES.canteen, UNDERGROUND_ENTRANCES.art],
    512
  );
  const trackMat = new THREE.MeshStandardMaterial({
    map: trackTexDay,
    alphaMap: trackAlpha,
    alphaTest: 0.5,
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

  // 12 Green Curved Hoops
  const hoopWorldPositions: THREE.Vector3[] = [];
  const courtUs = [29.5, 46.5];
  const courtRowVs = [34.0, 62.0, 90.0];
  for (const cu of courtUs) {
    for (const rv of courtRowVs) {
      const hN = createGreenHoop(1);
      hN.rotation.y = Math.PI / 2; hN.position.set(cu, 0.16, rv - 10.2); campusGroup.add(hN);
      const wn = localToWorld(cu, rv - 8.9, parcel.frame);
      hoopWorldPositions.push(new THREE.Vector3(wn.x, 2.95, wn.z));

      const hS = createGreenHoop(-1);
      hS.rotation.y = Math.PI / 2; hS.position.set(cu, 0.16, rv + 10.2); campusGroup.add(hS);
      const ws = localToWorld(cu, rv + 8.9, parcel.frame);
      hoopWorldPositions.push(new THREE.Vector3(ws.x, 2.95, ws.z));
    }
  }

  // West bleachers
  const bl = parcel.sports.bleachers;
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5 + i * 0.5, bl.length), toonMat('#94a3b8'));
    step.position.set(bl.u - i * 1.4, (0.5 + i * 0.5) / 2, bl.v);
    step.castShadow = true; campusGroup.add(step);
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, bl.length + 2), toonMat('#1d4ed8'));
  canopy.position.set(bl.u - 1.5, 4.4, bl.v);
  campusGroup.add(canopy);

  // 2. PUBG-Style FULL Walkable 1F~5F Teaching Complex (45 open classrooms + corridors + rooftop!)
  const interior = buildFullWalkableTeachingComplex(
    campusGroup,
    physics,
    ec.wings,
    ec.wallBrickColor,
    ec.wallTopWhiteColor,
    ec.beltWhiteColor,
    ec.roofColor
  );

  // 3. Walk-through dark-green glass shells for the 3 stair towers
  for (const w of ec.wings) {
    const tw = w.tower;
    const shell = createOpenStairTowerShell(
      tw.u, tw.v, tw.width, tw.depth, w.floors * w.floorHeight, tw.extraHeight, ec.wallBrickColor, nightCallbacks
    );
    campusGroup.add(shell);
    addFacadeBeltLines(campusGroup, w.u, w.v, w.width, w.depth, w.floors, w.floorHeight);
  }

  // 3b. 6F 红砖校名塔楼（紧邻中部青黑玻璃楼梯塔左侧 · 竖排白字 + 白色镂空方框塔冠）
  const nameTower = createNameTower(
    72.7, 56, 9.5, 9.5, 6, 3.6,
    ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks
  );
  campusGroup.add(nameTower);
  physics.addBoxCollider(72.7, 56, 9.5, 9.5, 0, 21.6, '校名塔楼');

  // 4. Connected Underground World: B1 Art Center (-4.0m) <-> B2 Student Canteen (-8.0m)
  const ug = buildUndergroundWorld(campusGroup, physics);

  // 5. Northwest Curved Rotunda Wing with Red Core-Value Slogans (IMG_6185 far left!)
  const cw = ec.curvedWing;
  const cwH = cw.floors * cw.floorHeight;
  const cwBox = makeBrickBox(
    cw.width, cwH, cw.depth, cw.floors, 8, 3,
    ec.wallBrickColor, ec.wallTopWhiteColor, ec.roofColor, nightCallbacks
  );
  cwBox.position.set(cw.u, cwH / 2, cw.v);
  campusGroup.add(cwBox);
  addFacadeBeltLines(campusGroup, cw.u, cw.v, cw.width, cw.depth, cw.floors, cw.floorHeight);
  physics.addBoxCollider(cw.u, cw.v, cw.width, cw.depth, 0, cwH, cw.name);

  const rotundaDay = createCurvedSloganTexture(cw.slogans, false);
  const rotundaNight = createCurvedSloganTexture(cw.slogans, true);
  const rotundaMat = toonMat('#ffffff', { map: rotundaDay });
  nightCallbacks.push((isNight) => {
    rotundaMat.map = isNight ? rotundaNight : rotundaDay;
    rotundaMat.emissive.set(isNight ? '#fef3c7' : '#000000');
    rotundaMat.emissiveIntensity = isNight ? 0.24 : 0;
    rotundaMat.needsUpdate = true;
  });

  const rotunda = new THREE.Mesh(
    new THREE.CylinderGeometry(cw.rotundaRadius, cw.rotundaRadius, cwH + 0.4, 24),
    [rotundaMat, toonMat('#2A2C2E'), toonMat('#2A2C2E')]
  );
  rotunda.position.set(cw.rotundaU, (cwH + 0.4) / 2, cw.rotundaV);
  rotunda.rotation.y = Math.PI * 0.55;
  rotunda.castShadow = true;
  campusGroup.add(rotunda);
  physics.addBoxCollider(cw.rotundaU, cw.rotundaV, cw.rotundaRadius * 1.4, cw.rotundaRadius * 1.4, 0, cwH, '半圆角楼');

  const rotundaCap = new THREE.Mesh(
    new THREE.CylinderGeometry(cw.rotundaRadius + 0.5, cw.rotundaRadius + 0.5, 0.7, 24),
    toonMat('#EDE7D6')
  );
  rotundaCap.position.set(cw.rotundaU, cwH + 0.7, cw.rotundaV);
  campusGroup.add(rotundaCap);

  // 6. Glass Atrium Hall & Red Banner
  const at = ec.atrium;
  const atH = at.floors * at.floorHeight;
  const atrium = new THREE.Mesh(new THREE.BoxGeometry(at.width, atH, at.depth), toonMat('#5c6f78'));
  atrium.position.set(at.u, atH / 2, at.v);
  atrium.castShadow = true;
  campusGroup.add(atrium);
  physics.addBoxCollider(at.u, at.v, at.width, at.depth, 0, atH, at.name);

  const bannerTex = createSignTexture(at.bannerText, '', '#991b1b', '#fef08a', '#fbbf24');
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.45), new THREE.MeshBasicMaterial({ map: bannerTex }));
  banner.rotation.y = -Math.PI / 2;
  banner.position.set(at.u - at.width / 2 - 0.15, 3.8, at.v);
  campusGroup.add(banner);

  // 7. South Main Gate (16m wide, fully walkable!) + East Street Gate (12m wide, fully walkable!) + Fence Colliders
  const pMat = toonMat(ec.wallBrickColor);
  const gate = new THREE.Group();
  gate.position.set(parcel.gate.u, 0, parcel.gate.v);
  [-7.8, 7.8].forEach((px) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.6, 1.6), pMat);
    p.position.set(px, 2.8, 0); gate.add(p);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(17.6, 2.1, 1.5), pMat);
  beam.position.set(0, 5.4, 0); gate.add(beam);
  const gateSignTex = createSignTexture(parcel.gate.signText, parcel.gate.subText, '#7f1d1d', '#fde68a', '#f59e0b');
  const signF = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 2.2), toonMat('#ffffff', { map: gateSignTex }));
  signF.position.set(0, 5.4, 0.78); gate.add(signF);
  const signB = signF.clone(); signB.position.z = -0.78; signB.rotation.y = Math.PI; gate.add(signB);
  // Retracted sliding steel gate wings (leaving clear open driveway!)
  [-6.0, 6.0].forEach((gx) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.2), toonMat('#cbd5e1'));
    wing.position.set(gx, 0.9, 0.0); gate.add(wing);
  });
  campusGroup.add(gate);

  if (parcel.eastGate) {
    const eg = parcel.eastGate;
    const eGate = new THREE.Group();
    eGate.position.set(eg.u, 0, eg.v);
    [-6.0, 6.0].forEach((pz) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.0, 1.4), pMat);
      p.position.set(0, 2.5, pz); eGate.add(p);
    });
    const eBeam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 13.8), pMat);
    eBeam.position.set(0, 4.9, 0); eGate.add(eBeam);
    const eSignTex = createSignTexture(eg.signText, eg.subText, '#7f1d1d', '#fde68a', '#38bdf8');
    const eSignOut = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 1.8), toonMat('#ffffff', { map: eSignTex }));
    eSignOut.rotation.y = Math.PI / 2;
    eSignOut.position.set(0.68, 4.9, 0); eGate.add(eSignOut);
    const eSignIn = eSignOut.clone(); eSignIn.position.x = -0.68; eSignIn.rotation.y = -Math.PI / 2; eGate.add(eSignIn);
    // Raised yellow/black barrier arms (open for walking!)
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 0.16), toonMat('#facc15'));
    barrier.position.set(0.9, 2.6, -5.0); eGate.add(barrier);
    campusGroup.add(eGate);
  }

  // Exact perimeter fence physics colliders (solid walls, clean openings ONLY at South Gate [76..92] & East Gate [122..134]!)
  const wallH = 2.4;
  physics.addBoxCollider(62.85, 0.0, 125.7, 0.45, 0, wallH, '北围墙');
  physics.addBoxCollider(0.1, 62.65, 0.45, 125.3, 0, wallH, '西围墙');
  // 西南围墙：中间 u0.5..8.5 为地下食堂南口楼梯豁口（校门外下穿）
  physics.addBoxCollider(0.35, 125.3, 0.3, 0.45, 0, wallH, '西南围墙西段');
  physics.addBoxCollider(25.2, 125.3, 33.4, 0.45, 0, wallH, '西南围墙东段');
  physics.addBoxCollider(41.9, 132.95, 0.45, 15.3, 0, wallH, '西南凹墙');
  physics.addBoxCollider(58.95, 140.6, 34.1, 0.45, 0, wallH, '南围墙西段');
  physics.addBoxCollider(108.95, 140.6, 33.9, 0.45, 0, wallH, '南围墙东段');
  physics.addBoxCollider(125.8, 61.0, 0.45, 122.0, 0, wallH, '东围墙北段');
  physics.addBoxCollider(125.8, 137.3, 0.45, 6.6, 0, wallH, '东围墙南段');

  const gh = parcel.guardHouse;
  const guardHouse = new THREE.Mesh(new THREE.BoxGeometry(gh.width, 3.2, gh.depth), toonMat(ec.wallTopWhiteColor));
  guardHouse.position.set(gh.u, 1.6, gh.v); campusGroup.add(guardHouse);
  physics.addBoxCollider(gh.u, gh.v, gh.width, gh.depth, 0, 3.2, '门卫室');

  // 8. Flagpole
  const fp = parcel.sports.flagpole;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.45, 12), toonMat('#cbd5e1'));
  plinth.position.set(fp.u, 0.22, fp.v); campusGroup.add(plinth);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 13.5, 10), toonMat('#e2e8f0'));
  pole.position.set(fp.u, 7.0, fp.v); campusGroup.add(pole);
  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.0, 12, 6),
    toonMat('#dc2626', { side: THREE.DoubleSide })
  );
  flagMesh.position.set(fp.u + 1.5, 12.6, fp.v); campusGroup.add(flagMesh);

  // 9. Trees
  parcel.trees.forEach(([tu, tv], i) => {
    const { group, crown } = createAnimeTree(0.85 + ((i * 13) % 8) * 0.05);
    group.position.set(tu, 0, tv); campusGroup.add(group);
    treeCrowns.push({ mesh: crown, phase: i * 1.13, baseRotZ: 0 });
  });

  // 10. Street Lamps
  const lampBulbs: THREE.MeshBasicMaterial[] = [];
  const lampLights: THREE.PointLight[] = [];
  parcel.lamps.forEach(([lu, lv], idx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), toonMat('#1e293b'));
    post.position.set(lu, 2.6, lv); campusGroup.add(post);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bulbMat);
    bulb.position.set(lu, 5.35, lv); campusGroup.add(bulb);
    lampBulbs.push(bulbMat);
    if (idx % 2 === 0) {
      const pl = createPooledLight('#fde68a', 0, 32, 1.4);
      pl.position.set(lu, 5.0, lv); campusGroup.add(pl);
      lampLights.push(pl);
    }
  });

  nightCallbacks.push((isNight, isRainy) => {
    lampBulbs.forEach((m) => m.color.set(isNight ? '#fef08a' : '#e2e8f0'));
    lampLights.forEach((pl) => { pl.intensity = isRainy ? 28 : isNight ? 20 : 0; });
  });

  scene.add(campusGroup);
  return {
    campusGroup,
    physics,
    flagMesh,
    treeCrowns,
    nightCallbacks,
    ceilingFans: interior.ceilingFans,
    hoopWorldPositions,
    seatLocal: interior.seatLocal,
    doorToggle: interior.doorToggle,
    artCenterSpawn: ug.artCenterSpawn,
    canteenSpawn: ug.canteenSpawn,
  };
}
