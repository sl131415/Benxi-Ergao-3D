import * as THREE from 'three';
import { toonMat } from '../render/toonMaterials';

// ---- 本溪二高太子城校区 学生角色统一调色板 ----
const SHOE = '#f3f5fa';
const SOLE = '#ffffff';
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
  /**
   * 本溪二高紫色校服 1:1 模式（抖音实拍校准）：
   * 白上胸/肩/袖 + 葡萄紫宽横带(#6A3FA0, 下缘白嵌线) + 纯黑立领/下衣身/袖口 + 左胸紫框校徽 + 蓝白学号胸牌 + 黑裤白侧条。
   */
  uniformStyle?: 'benxi' | null;
  /** 新增可选：瞳色（默认 #2563eb） */
  eyeColor?: string;
  /** 新增可选：发圈/发饰颜色（默认 #e11d48） */
  hairTieColor?: string;
  /** 新增可选：发型 'short' | 'ponytail' | 'twin'（默认按 isFemaleHair 推导） */
  hairStyle?: 'short' | 'ponytail' | 'twin';
  /** 新增可选：圆框眼镜（默认 false） */
  hasGlasses?: boolean;
  /** 新增可选：鞋面/配件强调色（默认取 jacketColor / 校服黑） */
  accentColor?: string;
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

function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return '#' + ca.lerp(cb, t).getHexString();
}

/**
 * 512×512 动漫脸部贴图。
 * 头部球面 UV 已重映射：正面方位角 ±70° 铺满整张贴图（u=0.5 为正脸中心），
 * 因此画布 x=256 即正脸中线，1px ≈ 0.273° 方位角；y=0 为头顶、y=512 为下巴底。
 */
function createAnimeFaceTexture(eyeColor = '#2563eb', skin = '#fde4cc', hairColor = '#1e293b'): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const skinLight = mixHex(skin, '#ffffff', 0.2);
  const skinWarm = mixHex(skin, '#d98c6a', 0.2);

  // 1) 肤色底：额头略亮、下颌微暖
  const base = ctx.createLinearGradient(0, 0, 0, S);
  base.addColorStop(0, skinLight);
  base.addColorStop(0.45, skin);
  base.addColorStop(1, skinWarm);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);

  // 2) 太阳穴/耳前肤色自然加深（左右边缘列一致 → 球面背面接缝无缝）
  const sideShade = (x0: number, dir: number) => {
    const g = ctx.createLinearGradient(x0, 0, x0 + dir * 104, 0);
    g.addColorStop(0, 'rgba(186,116,92,0.38)');
    g.addColorStop(0.5, 'rgba(200,130,100,0.14)');
    g.addColorStop(1, 'rgba(200,130,100,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x0 + dir * 104), 0, 104, S);
  };
  sideShade(0, 1);
  sideShade(S, -1);

  // 3) 腮红渐变
  const blush = (x: number, y: number) => {
    const g = ctx.createRadialGradient(x, y, 3, x, y, 52);
    g.addColorStop(0, 'rgba(244,114,140,0.40)');
    g.addColorStop(0.55, 'rgba(244,130,150,0.17)');
    g.addColorStop(1, 'rgba(244,114,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, 58, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  blush(146, 336);
  blush(366, 336);

  // 4) 动漫大眼睛
  const drawEye = (cx: number, cy: number, outer: number) => {
    const rx = 52;
    const ry = 43;
    const ox = outer; // -1 = 观众左眼（外眼角在左），+1 = 观众右眼

    // 眼白
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    // 眼白上方淡影
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    const sg = ctx.createLinearGradient(0, cy - ry, 0, cy + ry * 0.15);
    sg.addColorStop(0, 'rgba(148,163,184,0.45)');
    sg.addColorStop(1, 'rgba(148,163,184,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 1.2);
    ctx.restore();

    // 虹膜：上深下亮的纵向渐变
    const ix = cx - ox * 2;
    const iy = cy + 1;
    const irx = 33;
    const iry = 37;
    const ig = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
    ig.addColorStop(0, '#0b1220');
    ig.addColorStop(0.32, mixHex(eyeColor, '#0b1220', 0.35));
    ig.addColorStop(0.62, eyeColor);
    ig.addColorStop(1, mixHex(eyeColor, '#a5f3fc', 0.72));
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();
    // 虹膜下半月通透反光
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
    ctx.clip();
    const lg = ctx.createRadialGradient(ix, iy + iry * 0.58, 2, ix, iy + iry * 0.58, irx * 0.95);
    lg.addColorStop(0, 'rgba(196,244,255,0.9)');
    lg.addColorStop(1, 'rgba(196,244,255,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(ix, iy + iry * 0.64, irx * 0.86, iry * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 瞳孔
    ctx.fillStyle = '#0a1020';
    ctx.beginPath();
    ctx.ellipse(ix, iy - 2, 15, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    // 瞳孔下方反光弧
    ctx.strokeStyle = 'rgba(147,197,253,0.7)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ix, iy + 3, 22, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();

    // 两个白色高光点（左上大、右下小）+ 一颗小星点
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ix - 14, iy - 16, 12, 13, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ix + 14, iy + 15, 6, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + 15, iy - 17, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // 上睫毛粗线（外眼角上挑）
    ctx.strokeStyle = '#141826';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(cx - ox * (rx - 10), cy - 20);
    ctx.quadraticCurveTo(cx + ox * 4, cy - ry - 18, cx + ox * (rx + 6), cy - 14);
    ctx.stroke();
    // 外眼角上挑小尾
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx + ox * (rx + 2), cy - 16);
    ctx.quadraticCurveTo(cx + ox * (rx + 14), cy - 24, cx + ox * (rx + 20), cy - 36);
    ctx.stroke();
    // 外眼角加粗睫毛簇
    ctx.fillStyle = '#141826';
    ctx.beginPath();
    ctx.moveTo(cx + ox * (rx - 6), cy - 32);
    ctx.lineTo(cx + ox * (rx + 16), cy - 40);
    ctx.lineTo(cx + ox * (rx + 2), cy - 10);
    ctx.closePath();
    ctx.fill();

    // 下睫毛细线
    ctx.strokeStyle = 'rgba(70,50,60,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rx - 2, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();

    // 细眉
    ctx.strokeStyle = mixHex(hairColor, '#4b5563', 0.35);
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(cx - ox * (rx - 4), cy - ry - 24);
    ctx.quadraticCurveTo(cx + ox * 6, cy - ry - 37, cx + ox * (rx + 4), cy - ry - 24);
    ctx.stroke();
  };
  drawEye(183, 276, -1);
  drawEye(329, 276, 1);

  // 5) 小鼻影 + 鼻尖高光
  ctx.strokeStyle = 'rgba(160,100,80,0.5)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(250, 333);
  ctx.quadraticCurveTo(256, 340, 262, 333);
  ctx.stroke();
  ctx.fillStyle = 'rgba(176,112,88,0.42)';
  ctx.beginPath();
  ctx.ellipse(256, 338, 7, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.36)';
  ctx.beginPath();
  ctx.ellipse(256, 326, 4.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 6) 微笑嘴 + 下唇高光 + 小虎牙
  ctx.strokeStyle = '#a8484f';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(226, 362);
  ctx.quadraticCurveTo(256, 386, 286, 362);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,180,0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(242, 381);
  ctx.quadraticCurveTo(256, 389, 270, 381);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(271, 369);
  ctx.lineTo(281, 367);
  ctx.lineTo(277, 379);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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

const _UP = new THREE.Vector3(0, 1, 0);

/** 从 from 到 to 拉一片锥形发束（apex 落在 to） */
function addStrand(
  parent: THREE.Object3D,
  mat: THREE.Material,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  radialSeg = 5
): THREE.Mesh {
  const dir = to.clone().sub(from);
  const len = Math.max(0.02, dir.length());
  const m = new THREE.Mesh(new THREE.ConeGeometry(radius, len, radialSeg), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_UP, dir.normalize());
  parent.add(m);
  return m;
}

/**
 * Multi-joint stylized anime campus character (6.5-head Q-leaning proportions).
 * Includes 512px anime face texture (remapped sphere UV), layered bangs / side locks / ponytail,
 * Benxi purple uniform details (stand collar, zipper, badge, hem trim), backpack with straps & sneakers.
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
    uniformStyle = null,
    eyeColor = '#2563eb',
    hairTieColor = '#e11d48',
    hairStyle,
    hasGlasses = false,
    accentColor,
  } = opts;

  // === 本溪二高太子城校区 · 真·紫色校服色卡（抖音 1:1 实拍校准）===
  const UNIFORM = uniformStyle === 'benxi';
  const U_WHITE = '#F4F5F7';
  const U_PURPLE = '#6A3FA0';
  const U_BLACK = '#1B1D24';
  const U_BADGE_BLUE = '#2563eb';
  const U_BADGE_WHITE = '#eaf2ff';
  const style: 'short' | 'ponytail' | 'twin' = hairStyle ?? (isFemaleHair ? 'ponytail' : 'short');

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
  const jacketDarkMat = toonMat(mixHex(jacketColor, '#000000', 0.32));
  const buttonMat = toonMat(BUTTON);
  const hairHiMat = toonMat(mixHex(hairColor, '#ffffff', 0.44));
  const hairTieMat = toonMat(hairTieColor);
  const accentMat = toonMat(accentColor ?? (UNIFORM ? U_BLACK : jacketColor));
  const strapMat = toonMat(mixHex(bagColor, '#000000', 0.25));
  const metalMat = toonMat('#cbd5e1');

  // 校服模式专用材质
  const uWhiteMat = toonMat(U_WHITE);
  const uPurpleMat = toonMat(U_PURPLE);
  const uBlackMat = toonMat(U_BLACK);
  const uBadgeBlueMat = toonMat(U_BADGE_BLUE);

  // Pelvis / Skirt（校服模式一律纯黑运动裤，不穿裙）
  if (UNIFORM) {
    const hip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), uBlackMat);
    hip.position.y = 0.02;
    addOutlined(bodyGroup, hip, outline, 1.05);
  } else if (isSkirt) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.35, 14), pantsMat);
    skirt.position.y = -0.02;
    addOutlined(bodyGroup, skirt, outline, 1.045);
    // 裙摆白色细边
    const skirtHem = new THREE.Mesh(new THREE.CylinderGeometry(0.301, 0.312, 0.028, 14), shirtMat);
    skirtHem.position.y = -0.182;
    bodyGroup.add(skirtHem);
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

  // === 真·本溪二高紫色校服上身（白上胸 + 葡萄紫横带 + 黑衣身 + 立领 + 校徽 + 胸牌 + 拉链 + 下摆白边）===
  if (UNIFORM) {
    torso.visible = false;
    shirtFront.visible = false;

    // 上胸/肩纯白区（y 0.36~0.53）
    const uChest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.17, 0.22), uWhiteMat);
    uChest.position.y = 0.445;
    addOutlined(bodyGroup, uChest, outline, 1.05);

    // 中胸葡萄紫宽横带（贯穿前胸后背，x/z 略外扩形成带宽）
    const uBand = new THREE.Mesh(new THREE.BoxGeometry(0.394, 0.12, 0.238), uPurpleMat);
    uBand.position.y = 0.295;
    bodyGroup.add(uBand);

    // 紫带下缘极细白嵌线
    const uPiping = new THREE.Mesh(new THREE.BoxGeometry(0.394, 0.016, 0.238), uWhiteMat);
    uPiping.position.y = 0.222;
    bodyGroup.add(uPiping);

    // 紫带以下纯黑衣身
    const uLower = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.125, 0.22), uBlackMat);
    uLower.position.y = 0.146;
    addOutlined(bodyGroup, uLower, outline, 1.05);

    // 下摆白边（环绕衣摆一圈）
    const uHem = new THREE.Mesh(new THREE.BoxGeometry(0.392, 0.024, 0.232), uWhiteMat);
    uHem.position.y = 0.088;
    bodyGroup.add(uHem);

    // 两侧斜插袋（暗袋口）
    [-0.186, 0.186].forEach((px) => {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.085, 0.115), uBlackMat);
      pocket.position.set(px, 0.145, 0.012);
      pocket.rotation.z = px > 0 ? -0.24 : 0.24;
      bodyGroup.add(pocket);
    });

    // 纯黑立领（环绕脖颈的筒形立领 + 领口白嵌线）
    const uCollarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.106, 0.085, 10), uBlackMat);
    uCollarRing.position.y = 0.575;
    bodyGroup.add(uCollarRing);
    const uCollarTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.097, 0.014, 10), uWhiteMat);
    uCollarTrim.position.y = 0.622;
    bodyGroup.add(uCollarTrim);
    const uCollar = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.065, 0.135), uBlackMat);
    uCollar.position.y = 0.565;
    bodyGroup.add(uCollar);

    // 黑色拉链门襟 + 银色拉链齿线 + 拉链头（从紫带上缘贯通到衣摆）
    const uZipper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.43, 0.012), uBlackMat);
    uZipper.position.set(0, 0.30, 0.118);
    bodyGroup.add(uZipper);
    const uZipLine = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.42, 0.008), metalMat);
    uZipLine.position.set(0, 0.30, 0.1225);
    bodyGroup.add(uZipLine);
    const uZipPull = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.014), metalMat);
    uZipPull.position.set(0, 0.478, 0.127);
    bodyGroup.add(uZipPull);

    // 左胸紫色框校徽（白区左下）
    const uBadgeFrame = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.10, 0.012), uPurpleMat);
    uBadgeFrame.position.set(-0.105, 0.445, 0.122);
    bodyGroup.add(uBadgeFrame);
    const uBadgeFill = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.076, 0.006), uWhiteMat);
    uBadgeFill.position.set(-0.105, 0.445, 0.129);
    bodyGroup.add(uBadgeFill);
    const uBadgeMark = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.05, 0.004), uPurpleMat);
    uBadgeMark.position.set(-0.105, 0.445, 0.133);
    bodyGroup.add(uBadgeMark);

    // 紫带上的蓝白学号胸牌（校徽正下方）
    const uTag = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.074, 0.012), uBadgeBlueMat);
    uTag.position.set(-0.105, 0.295, 0.132);
    bodyGroup.add(uTag);
    const uTagWhite = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.018, 0.006), toonMat(U_BADGE_WHITE));
    uTagWhite.position.set(-0.105, 0.322, 0.139);
    bodyGroup.add(uTagWhite);
    const uTagNum = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.006), toonMat('#9bb8e8'));
    uTagNum.position.set(-0.105, 0.286, 0.139);
    bodyGroup.add(uTagNum);
  } else {
    // 非校服：保留原有夹克细节（门襟两条竖直薄板 + 三颗纽扣 + 领结/领带 + 翻领）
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
    const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.25), tieMat);
    tieKnot.position.set(0, 0.505, 0.015);
    bodyGroup.add(tieKnot);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.245), tieMat);
    tie.position.set(0, 0.37, 0.015);
    bodyGroup.add(tie);

    const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), shirtMat);
    collarL.position.set(-0.08, 0.53, 0.01);
    collarL.rotation.z = -0.35;
    const collarR = collarL.clone();
    collarR.position.x = 0.08;
    collarR.rotation.z = 0.35;
    bodyGroup.add(collarL, collarR);

    const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.15, 0.02), jacketDarkMat);
    lapelL.position.set(-0.085, 0.47, 0.115);
    lapelL.rotation.z = -0.42;
    const lapelR = lapelL.clone();
    lapelR.position.x = 0.085;
    lapelR.rotation.z = 0.42;
    bodyGroup.add(lapelL, lapelR);
  }

  // Stylized backpack with front pocket + 两条肩带
  if (hasBag) {
    const bagMat = toonMat(bagColor);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.14), bagMat);
    bag.position.set(0, 0.31, -0.17);
    addOutlined(bodyGroup, bag, outline, 1.05);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.05), toonMat(mixHex(bagColor, '#ffffff', 0.16)));
    pocket.position.set(0, 0.22, -0.25);
    bodyGroup.add(pocket);
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.018, 0.02), toonMat('#facc15'));
    zipper.position.set(0, 0.29, -0.27);
    bodyGroup.add(zipper);
    // 两条肩带：胸前竖带 + 过肩带
    [-0.115, 0.115].forEach((sx) => {
      const frontStrap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.31, 0.022), strapMat);
      frontStrap.position.set(sx, 0.405, 0.118);
      frontStrap.rotation.z = sx > 0 ? 0.05 : -0.05;
      bodyGroup.add(frontStrap);
      const topStrap = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.024, 0.25), strapMat);
      topStrap.position.set(sx, 0.556, -0.025);
      bodyGroup.add(topStrap);
    });
  }

  // Neck + Anime Head + Layered Hair
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.58;
  // Q 版头身比：头稍大 1.08
  headGroup.scale.setScalar(1.08);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 10), skinMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  const faceTex = createAnimeFaceTexture(eyeColor, skinColor, hairColor);
  const headGeo = new THREE.SphereGeometry(0.22, 20, 16);
  // 重映射头部 UV：把正面 ±70° 方位角铺满整张 512 贴图（u=0.5 正对 +Z），背面收拢到左右边缘肤色列
  {
    const pos = headGeo.attributes.position as THREE.BufferAttribute;
    const uv = headGeo.attributes.uv as THREE.BufferAttribute;
    const HALF_A = THREE.MathUtils.degToRad(70);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const a = Math.atan2(z, x); // 几何局部 +X 经 rotation.y=-π/2 后朝向 +Z（角色正面）
      const u = 0.5 - a / (2 * HALF_A);
      uv.setXY(i, Math.max(0, Math.min(1, u)), uv.getY(i));
    }
    uv.needsUpdate = true;
  }
  const headMesh = new THREE.Mesh(headGeo, toonMat('#ffffff', { map: faceTex }));
  headMesh.position.y = 0.26;
  // Rotate sphere so face UV front (u=0.5) faces +Z toward player forward!
  headMesh.rotation.y = -Math.PI / 2;
  addOutlined(headGroup, headMesh, outline, 1.055);

  // 耳朵（肤色球，略扁，贴在两侧；耳前肤色过渡由贴图侧缘阴影完成）
  [-1, 1].forEach((s) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), skinMat);
    ear.scale.set(0.55, 1.05, 0.8);
    ear.position.set(s * 0.212, 0.215, 0.012);
    headGroup.add(ear);
  });

  // ---- 头发（分层立体化）----
  // 1) 发帽：前部只盖到发际线（露出额头与眉眼），后部加深盖住后脑
  const hairCapFront = new THREE.Mesh(
    new THREE.SphereGeometry(0.238, 18, 8, 0, Math.PI * 2, 0, 1.082),
    hairMat
  );
  hairCapFront.position.set(0, 0.27, -0.018);
  addOutlined(headGroup, hairCapFront, outline, 1.04);
  const hairCapBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.238, 10, 5, -Math.PI / 2, Math.PI, 1.082, 0.78),
    hairMat
  );
  hairCapBack.position.set(0, 0.27, -0.018);
  headGroup.add(hairCapBack);

  // 2) 刘海：5 片斜切发束沿额头弧面垂下（中间长、两侧短，左右微斜）
  for (let i = -2; i <= 2; i++) {
    const th = i * 0.36;
    const rBase = 0.24;
    const sinT = Math.sin(0.72);
    const cosT = Math.cos(0.72);
    const base = new THREE.Vector3(
      Math.sin(th) * sinT * rBase,
      0.27 + cosT * rBase,
      -0.018 + Math.cos(th) * sinT * rBase
    );
    const tipY = 0.322 + Math.abs(i) * 0.014;
    const tipR = 0.212;
    const tip = new THREE.Vector3(Math.sin(th) * tipR, tipY, -0.018 + Math.cos(th) * tipR);
    // 两侧发束略向外撇
    tip.x += Math.sign(i) * 0.008;
    addStrand(headGroup, hairMat, base, tip, i === 0 ? 0.047 : 0.042, 5);
  }
  // 两片细碎前发（增加层次）
  [-0.2, 0.2].forEach((th) => {
    const base = new THREE.Vector3(Math.sin(th) * 0.158, 0.4505, -0.018 + Math.cos(th) * 0.158);
    const tip = new THREE.Vector3(Math.sin(th) * 0.225, 0.338, -0.018 + Math.cos(th) * 0.225);
    addStrand(headGroup, hairMat, base, tip, 0.024, 4);
  });

  // 3) 两侧鬓角/侧发：贴脸侧发片 + 锥形发梢
  [-1, 1].forEach((side) => {
    const lock = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, isFemaleHair ? 0.36 : 0.2, 0.1),
      hairMat
    );
    lock.position.set(side * 0.205, isFemaleHair ? 0.17 : 0.245, 0.05);
    lock.rotation.z = side * 0.04;
    headGroup.add(lock);
    const tipY = isFemaleHair ? 0.0 : 0.15;
    addStrand(
      headGroup,
      hairMat,
      new THREE.Vector3(side * 0.205, isFemaleHair ? -0.005 : 0.15, 0.055),
      new THREE.Vector3(side * 0.19, tipY - 0.09, 0.06),
      0.032,
      4
    );
    // 耳前鬓角细发
    addStrand(
      headGroup,
      hairMat,
      new THREE.Vector3(side * 0.19, 0.32, 0.115),
      new THREE.Vector3(side * 0.183, 0.185, 0.125),
      0.024,
      4
    );
  });

  // 4) 呆毛
  const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.12, 6), hairMat);
  ahoge.position.set(0.02, 0.515, -0.01);
  ahoge.rotation.z = -0.44;
  headGroup.add(ahoge);

  // 5) 头顶高光带（弧形浅色细片）+ 发梢高光小条
  const hiBand = new THREE.Mesh(new THREE.TorusGeometry(0.193, 0.011, 4, 14, 1.6), hairHiMat);
  hiBand.position.set(0, 0.27, 0.126);
  hiBand.rotation.z = Math.PI / 2 - 0.8;
  headGroup.add(hiBand);
  [-1, 1].forEach((side) => {
    const sliver = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 0.008), hairHiMat);
    sliver.position.set(side * 0.115, 0.412, 0.176);
    sliver.rotation.set(-0.55, 0, side * 0.32);
    headGroup.add(sliver);
  });

  // 6) 后发 / 马尾 / 双马尾
  const backHair = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, isFemaleHair ? 0.36 : 0.24, 0.16),
    hairMat
  );
  backHair.position.set(0, isFemaleHair ? 0.16 : 0.22, -0.16);
  headGroup.add(backHair);

  if (style === 'ponytail') {
    const tieRing = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.017, 5, 10), hairTieMat);
    tieRing.position.set(0, 0.405, -0.212);
    tieRing.rotation.x = 0.95;
    headGroup.add(tieRing);
    addStrand(headGroup, hairMat, new THREE.Vector3(0, 0.41, -0.215), new THREE.Vector3(0, 0.31, -0.345), 0.072, 6);
    addStrand(headGroup, hairMat, new THREE.Vector3(0, 0.32, -0.335), new THREE.Vector3(0, 0.12, -0.415), 0.056, 5);
    addStrand(headGroup, hairMat, new THREE.Vector3(0, 0.13, -0.405), new THREE.Vector3(0, -0.01, -0.44), 0.032, 4);
  } else if (style === 'twin') {
    [-1, 1].forEach((side) => {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 5, 9), hairTieMat);
      tie.position.set(side * 0.205, 0.36, -0.15);
      tie.rotation.set(0.5, side * 0.7, 0);
      headGroup.add(tie);
      addStrand(
        headGroup, hairMat,
        new THREE.Vector3(side * 0.21, 0.36, -0.15),
        new THREE.Vector3(side * 0.3, 0.2, -0.21),
        0.062, 5
      );
      addStrand(
        headGroup, hairMat,
        new THREE.Vector3(side * 0.295, 0.21, -0.205),
        new THREE.Vector3(side * 0.33, 0.0, -0.235),
        0.046, 5
      );
      addStrand(
        headGroup, hairMat,
        new THREE.Vector3(side * 0.328, 0.02, -0.232),
        new THREE.Vector3(side * 0.345, -0.1, -0.24),
        0.026, 4
      );
    });
  }

  // 7) 眼镜（可选）
  if (hasGlasses) {
    const frameMat = toonMat('#1f2937');
    [-0.076, 0.076].forEach((gx) => {
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.011, 0.01), frameMat);
      top.position.set(gx, 0.268, 0.208);
      headGroup.add(top);
      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.011, 0.01), frameMat);
      bottom.position.set(gx, 0.198, 0.206);
      headGroup.add(bottom);
      const outerBar = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.074, 0.01), frameMat);
      outerBar.position.set(gx + Math.sign(gx) * 0.043, 0.233, 0.207);
      headGroup.add(outerBar);
      const innerBar = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.074, 0.01), frameMat);
      innerBar.position.set(gx - Math.sign(gx) * 0.043, 0.233, 0.207);
      headGroup.add(innerBar);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.011, 0.01), frameMat);
    bridge.position.set(0, 0.262, 0.211);
    headGroup.add(bridge);
  }

  // Multi-segment Arms
  const sleeveMat = UNIFORM ? uWhiteMat : jacketMat;
  const cuffMat = UNIFORM ? uBlackMat : jacketDarkMat;
  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 0.50, 0);
    bodyGroup.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.26, 8), sleeveMat);
    upper.position.y = -0.13;
    addOutlined(shoulder, upper, outline, 1.06);

    // 校服白袖外侧：肩到袖口两条平行黑细条纹
    if (UNIFORM) {
      [-0.014, 0.014].forEach((sz) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.24, 0.011), uBlackMat);
        stripe.position.set(side * 0.048, -0.13, sz);
        shoulder.add(stripe);
      });
    }

    const elbow = new THREE.Group();
    elbow.position.y = -0.26;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.24, 8), sleeveMat);
    fore.position.y = -0.12;
    addOutlined(elbow, fore, outline, 1.06);

    if (UNIFORM) {
      [-0.012, 0.012].forEach((sz) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.22, 0.011), uBlackMat);
        stripe.position.set(side * 0.042, -0.12, sz);
        elbow.add(stripe);
      });
    }

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), cuffMat);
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
  const legMat = UNIFORM ? uBlackMat : isSkirt ? skinMat : pantsMat;
  const calfMat = UNIFORM ? uBlackMat : isSkirt ? shirtMat : pantsMat;
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, 0.0, 0);
    bodyGroup.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.38, 8), legMat);
    thigh.position.y = -0.19;
    addOutlined(hip, thigh, outline, 1.055);

    // 校服纯黑运动长裤：外侧缝单条白色细竖条纹
    if (UNIFORM) {
      const tStripe = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.34, 0.013), uWhiteMat);
      tStripe.position.set(side * 0.066, -0.19, 0);
      hip.add(tStripe);
    }

    const knee = new THREE.Group();
    knee.position.y = -0.38;
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.36, 8), calfMat);
    calf.position.y = -0.18;
    addOutlined(knee, calf, outline, 1.055);

    if (UNIFORM) {
      const cStripe = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.32, 0.013), uWhiteMat);
      cStripe.position.set(side * 0.053, -0.18, 0);
      knee.add(cStripe);
    }

    // 白色运动鞋：鞋身 + 纯白鞋头 + 加厚纯白鞋底 + 撞色侧条 + 两条鞋带
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.22), shoeMat);
    shoe.position.set(0, -0.38, 0.05);
    addOutlined(knee, shoe, outline, 1.06);

    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), soleMat);
    toe.scale.set(1.0, 0.75, 1.0);
    toe.position.set(0, -0.385, 0.155);
    knee.add(toe);
    const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.034, 0.115), accentMat);
    sideStripe.position.set(side * 0.06, -0.38, 0.055);
    knee.add(sideStripe);
    [-0.03, 0.03].forEach((lz) => {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.008, 0.012), shirtMat);
      lace.position.set(0, -0.332, 0.05 + lz);
      knee.add(lace);
    });

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.126, 0.032, 0.242), soleMat);
    sole.position.set(0, -0.432, 0.055);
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
