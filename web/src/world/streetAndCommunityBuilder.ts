import * as THREE from 'three';
import { createNameTagSprite, createSignTexture, toonMat } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';
import { TrafficSystem } from './trafficSystem';
import { PedestrianSystem } from './pedestrianSystem';
import type { PedestrianSpec } from './pedestrianSystem';
import { createPermeablePaverTexture } from './pavingTextures';
import { batchStaticMeshes } from '../render/staticBatcher';
import { createPooledLight } from '../render/lightPool';

/** 把 BoxGeometry 顶面的 UV 按真实米数展开（tile=2.4m 一格透水砖贴图），避免一张贴图被拉满整条人行道 */
function tileBoxTopUV(geo: THREE.BoxGeometry, w: number, d: number, tile = 2.4): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let face = 0; face < 6; face++) {
    for (let i = 0; i < 4; i++) {
      const k = face * 4 + i;
      if (face === 2 || face === 3) uv.setXY(k, uv.getX(k) * (w / tile), uv.getY(k) * (d / tile));
      else uv.setXY(k, uv.getX(k) * 0.4, uv.getY(k) * 0.03);
    }
  }
  uv.needsUpdate = true;
}
/** PlaneGeometry 默认 0..1 UV → 按米铺砖 */
function tilePlaneUV(geo: THREE.PlaneGeometry, w: number, d: number, tile = 2.4): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (d / tile));
  uv.needsUpdate = true;
}

export interface GisDetailData {
  pois?: Array<{ id: number; name: string; kind: string; u: number; v: number }>;
  residentials?: Array<{ id: number; name: string; points: Array<{ u: number; v: number }> }>;
}

function addSolidBox(
  g: THREE.Group,
  physics: WalkPhysics,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  label?: string
) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(cx, cy, cz);
  m.castShadow = h > 1.5;
  m.receiveShadow = true;
  g.add(m);
  physics.addBoxCollider(cx, cz, w, d, Math.max(0, cy - h / 2), cy + h / 2, label);
  return m;
}

function createRoadSignTexture(title: string, sub: string, bg = '#1d4ed8'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 76);
  ctx.fillStyle = '#dbeafe';
  ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.fillText(sub, 256, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRoadSign(u: number, v: number, rotY: number, title: string, sub: string, bg = '#1d4ed8'): THREE.Group {
  const g = new THREE.Group();
  g.position.set(u, 0, v);
  g.rotation.y = rotY;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), toonMat('#cbd5e1'));
  pole.position.y = 2.1;
  g.add(pole);
  // v0.17.0：双面各自用正面几何（原 DoubleSide 从背面看 UV 镜像，现场出现「区城子太·高二」反字）
  const boardMat = new THREE.MeshBasicMaterial({ map: createRoadSignTexture(title, sub, bg), side: THREE.FrontSide });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.4), boardMat);
  board.position.set(0, 4.1, 0);
  g.add(board);
  const boardBack = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.4), boardMat);
  boardBack.position.set(0, 4.1, -0.015); boardBack.rotation.y = Math.PI; g.add(boardBack);
  return g;
}

function buildTrafficLight(u: number, v: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(u, 0, v);
  g.rotation.y = rotY;
  const poleMat = toonMat('#334155');
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), poleMat);
  post.position.y = 3.1;
  g.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 0.18), poleMat);
  arm.position.set(2.2, 5.7, 0);
  g.add(arm);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.5, 0.45), toonMat('#0f172a'));
  box.position.set(3.4, 5.45, 0);
  g.add(box);
  const colors = ['#ef4444', '#facc15', '#22c55e'];
  colors.forEach((col, i) => {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
    bulb.position.set(3.4, 5.9 - i * 0.45, 0.24);
    g.add(bulb);
  });
  return g;
}

function buildParkedCar(color: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 4.2), toonMat(color));
  body.position.y = 0.62;
  body.castShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.62, 2.2), toonMat('#cbd5e1', { transparent: true, opacity: 0.9 }));
  cabin.position.set(0, 1.24, -0.2);
  g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 2.0), toonMat(color));
  roof.position.set(0, 1.56, -0.2);
  g.add(roof);
  const wheelMat = toonMat('#0f172a');
  [[-0.92, -1.25], [0.92, -1.25], [-0.92, 1.25], [0.92, 1.25]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.32, wz);
    g.add(w);
  });
  const hlMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  [-0.65, 0.65].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), hlMat);
    hl.position.set(hx, 0.68, 2.12);
    g.add(hl);
  });
  return g;
}

function buildBench(u: number, v: number, rotY = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(u, 0.12, v);
  g.rotation.y = rotY;
  const wood = toonMat('#b45309');
  const iron = toonMat('#1e293b');
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.52), wood);
  seat.position.y = 0.48;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 0.08), wood);
  back.position.set(0, 0.78, -0.22);
  g.add(back);
  [-0.88, 0.88].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.48), iron);
    leg.position.set(lx, 0.24, 0);
    g.add(leg);
  });
  return g;
}

function buildArchwayGate(
  u: number,
  v: number,
  rotY: number,
  title: string,
  sub: string,
  accent: string
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(u, 0, v);
  g.rotation.y = rotY;
  const stoneMat = toonMat('#e5ded0');
  const roofMat = toonMat(accent);
  // Wide 10m clear walkable portal!
  [-5.8, 5.8].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.8, 1.5), stoneMat);
    col.position.set(px, 2.9, 0);
    col.castShadow = true;
    g.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 2.1), roofMat);
    cap.position.set(px, 5.9, 0);
    g.add(cap);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(14.0, 1.8, 1.6), stoneMat);
  lintel.position.set(0, 5.6, 0);
  g.add(lintel);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.65, 2.8), roofMat);
  roof.position.set(0, 6.75, 0);
  g.add(roof);

  const tex = createSignTexture(title, sub, '#7c2d12', '#fef08a', '#fbbf24');
  const sF = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 1.55), new THREE.MeshBasicMaterial({ map: tex }));
  sF.position.set(0, 5.6, 0.84);
  g.add(sF);
  const sB = sF.clone();
  sB.position.z = -0.84;
  sB.rotation.y = Math.PI;
  g.add(sB);
  return g;
}

interface StorefrontOpts {
  outDir?: number;
  signW?: number;
  signH?: number;
  signY?: number;
  /** 室内暖光背板贴图（货架 / 灯影；夜亮由 nightCallbacks 控制） */
  interiorTex?: THREE.Texture;
}

type SignStyle = 'classic' | 'neon' | 'lightbox';

interface ShopDef {
  /** 店面中心（沿街 v 坐标） */
  v: number;
  /** 店面宽度（沿 v） */
  w: number;
  title: string;
  sub: string;
  bg: string;
  fg: string;
  accent: string;
  style: SignStyle;
  stripe: 'red' | 'blue' | 'green';
  /** 是否拉下卷帘门（否则为玻璃门 + 暖光背板） */
  shutter?: boolean;
}

/** 行道树斑驳树影贴图：径向渐变暗斑 + 叶隙碎斑，边缘渐隐 */
function createDappleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  let s = 7.3;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // 大面积柔和暗斑
  for (let i = 0; i < 10; i++) {
    const x = 128 + (rnd() - 0.5) * 120, y = 128 + (rnd() - 0.5) * 120, r = 46 + rnd() * 40;
    const g0 = ctx.createRadialGradient(x, y, 4, x, y, r);
    g0.addColorStop(0, 'rgba(10, 16, 26, 0.40)'); g0.addColorStop(0.6, 'rgba(10, 16, 26, 0.18)'); g0.addColorStop(1, 'rgba(10, 16, 26, 0)');
    ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // 叶隙碎斑（越靠外越淡）
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 100;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const r = 7 + rnd() * 16;
    const fade = Math.max(0, 1 - d / 116);
    const g0 = ctx.createRadialGradient(x, y, 1, x, y, r);
    g0.addColorStop(0, `rgba(8, 14, 24, ${(0.6 * fade).toFixed(3)})`);
    g0.addColorStop(1, 'rgba(8, 14, 24, 0)');
    ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // 中心补几处更深的叶团
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 66;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, r = 12 + rnd() * 14;
    const g0 = ctx.createRadialGradient(x, y, 1, x, y, r);
    g0.addColorStop(0, 'rgba(6, 10, 18, 0.72)'); g0.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function shadeHex(hex: string, f: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

/** 店面招牌贴图：字号比通用招牌缩小约 28%，底色/描边更克制，便于远景阅读；支持 classic / neon / lightbox 三种灯箱风格 */
function createShopSignTexture(
  title: string,
  sub: string,
  bg: string,
  fg: string,
  accent = '#38bdf8',
  style: SignStyle = 'classic'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 200;
  const ctx = c.getContext('2d')!;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (style === 'neon') {
    // 霓虹灯箱：深夜色底 + 外发光描边 + 双描发光字
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, 2048, 200);
    ctx.globalAlpha = 0.22; ctx.fillStyle = bg; ctx.fillRect(0, 0, 2048, 200); ctx.globalAlpha = 1;
    ctx.strokeStyle = accent; ctx.lineWidth = 10; ctx.shadowColor = accent; ctx.shadowBlur = 26;
    ctx.strokeRect(14, 14, 2020, 172); ctx.shadowBlur = 0;
    ctx.font = 'bold 104px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = fg; ctx.shadowColor = fg; ctx.shadowBlur = 30;
    ctx.fillText(title, 1024, 78); ctx.fillText(title, 1024, 78);
    ctx.font = 'bold 46px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = accent; ctx.shadowColor = accent; ctx.shadowBlur = 14;
    ctx.fillText(sub, 1024, 152);
    ctx.shadowBlur = 0;
  } else if (style === 'lightbox') {
    // 红底金字灯箱：上下渐变 + 双描边 + 立体投影字
    const g0 = ctx.createLinearGradient(0, 0, 0, 200);
    g0.addColorStop(0, shadeHex(bg, 1.28)); g0.addColorStop(0.5, bg); g0.addColorStop(1, shadeHex(bg, 0.7));
    ctx.fillStyle = g0; ctx.fillRect(0, 0, 2048, 200);
    ctx.strokeStyle = '#fff7d6'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 2028, 180);
    ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.strokeRect(22, 22, 2004, 156);
    ctx.font = 'bold 104px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillText(title, 1027, 82);
    ctx.fillStyle = fg; ctx.fillText(title, 1024, 78);
    ctx.fillStyle = accent; ctx.font = 'bold 46px "Microsoft YaHei", sans-serif'; ctx.fillText(sub, 1024, 152);
  } else {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 2048, 200);
    const g0 = ctx.createLinearGradient(0, 0, 0, 200);
    g0.addColorStop(0, 'rgba(255,255,255,0.16)'); g0.addColorStop(0.5, 'rgba(255,255,255,0)'); g0.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = g0; ctx.fillRect(0, 0, 2048, 200);
    ctx.strokeStyle = accent; ctx.lineWidth = 8; ctx.strokeRect(12, 12, 2024, 176);
    ctx.fillStyle = fg; ctx.font = 'bold 104px "Microsoft YaHei", sans-serif'; ctx.fillText(title, 1024, 78);
    ctx.fillStyle = accent; ctx.font = 'bold 46px "Microsoft YaHei", sans-serif'; ctx.fillText(sub, 1024, 152);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 室内暖光背板贴图（3 套变体）：暖黄灯晕 + 货架横板 + 彩色商品剪影 */
function createWarmInteriorTextures(): THREE.CanvasTexture[] {
  const out: THREE.CanvasTexture[] = [];
  const cols = ['#7f1d1d', '#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#be123c', '#0f766e'];
  for (let k = 0; k < 3; k++) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d')!;
    const g0 = ctx.createLinearGradient(0, 0, 0, 128);
    g0.addColorStop(0, '#ffe2b0'); g0.addColorStop(0.45, '#c98a45'); g0.addColorStop(1, '#5a3418');
    ctx.fillStyle = g0; ctx.fillRect(0, 0, 256, 128);
    const lamp = ctx.createRadialGradient(128, 16, 2, 128, 16, 62);
    lamp.addColorStop(0, 'rgba(255,250,225,0.95)'); lamp.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = lamp; ctx.fillRect(0, 0, 256, 92);
    for (let row = 0; row < 3; row++) {
      const y = 54 + row * 24;
      ctx.fillStyle = 'rgba(40,22,10,0.85)'; ctx.fillRect(8, y, 240, 4);
      ctx.globalAlpha = 0.78;
      for (let i = 0; i < 14; i++) {
        const h = 8 + ((i * 7 + row * 5 + k * 3) % 11);
        ctx.fillStyle = cols[(i + row + k) % cols.length];
        ctx.fillRect(12 + i * 17, y - h, 11, h);
      }
      ctx.globalAlpha = 1;
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    out.push(tex);
  }
  return out;
}

let cachedShutterFaceMat: THREE.MeshStandardMaterial | null = null;
/** 卷帘门横条贴图（门洞贴面用，替代 12 根横条 Box） */
function getShutterFaceMat(): THREE.MeshStandardMaterial {
  if (cachedShutterFaceMat) return cachedShutterFaceMat;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d')!;
  const g0 = ctx.createLinearGradient(0, 0, 128, 0);
  g0.addColorStop(0, '#a8a296'); g0.addColorStop(0.5, '#c9c3b6'); g0.addColorStop(1, '#9a9488');
  ctx.fillStyle = g0; ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 12) {
    ctx.fillStyle = 'rgba(40,40,44,0.55)'; ctx.fillRect(0, y, 128, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, y + 2, 128, 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(0, y + 7, 128, 4);
  }
  ctx.fillStyle = 'rgba(60,55,50,0.8)'; ctx.fillRect(0, 246, 128, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedShutterFaceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.25 });
  return cachedShutterFaceMat;
}

/** 条纹棚布底图：top = 沿布宽方向的横带（贴棚顶，repeat.y 控制条数），valance = 竖带（贴前缘垂帘，repeat.x 控制条数） */
const stripeBaseCache = new Map<string, { top: THREE.CanvasTexture; valance: THREE.CanvasTexture }>();
function getStripeBase(c1: string, c2: string): { top: THREE.CanvasTexture; valance: THREE.CanvasTexture } {
  const key = `${c1}|${c2}`;
  const hit = stripeBaseCache.get(key);
  if (hit) return hit;
  const ct = document.createElement('canvas');
  ct.width = 16; ct.height = 64;
  const tctx = ct.getContext('2d')!;
  tctx.fillStyle = c1; tctx.fillRect(0, 0, 16, 32);
  tctx.fillStyle = c2; tctx.fillRect(0, 32, 16, 32);
  const top = new THREE.CanvasTexture(ct);
  top.colorSpace = THREE.SRGBColorSpace;
  top.wrapS = THREE.ClampToEdgeWrapping;
  top.wrapT = THREE.RepeatWrapping;

  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 16;
  const vctx = cv.getContext('2d')!;
  vctx.fillStyle = c1; vctx.fillRect(0, 0, 32, 16);
  vctx.fillStyle = c2; vctx.fillRect(32, 0, 32, 16);
  const valance = new THREE.CanvasTexture(cv);
  valance.colorSpace = THREE.SRGBColorSpace;
  valance.wrapS = THREE.RepeatWrapping;
  valance.wrapT = THREE.ClampToEdgeWrapping;
  const set = { top, valance };
  stripeBaseCache.set(key, set);
  return set;
}

/**
 * 条纹遮阳棚（第 4 轮烟火气翻新）：
 * 棚顶从墙面 u=157.5 向人行道伸出约 1.26m（外缘 u≈156.25），前缘下垂 0.2m 垂帘 + 底部暖光灯带。
 * 纯视觉，无碰撞体。
 */
function addStripedAwning(
  group: THREE.Group,
  cx: number,
  width: number,
  palette: readonly [string, string],
  stripMats: THREE.MeshStandardMaterial[]
) {
  const base = getStripeBase(palette[0], palette[1]);
  const aw = Math.min(10.4, width * 0.76);
  const pairs = Math.max(2, Math.round(aw / 0.56));
  const topTex = base.top.clone();
  topTex.repeat.set(1, pairs);
  topTex.needsUpdate = true;
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.82, side: THREE.DoubleSide });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.05, 1), topMat);
  top.scale.z = aw;
  top.position.set(156.88, 3.1, cx);
  top.rotation.z = 0.16; // 外缘（-u）下倾约 0.2m
  top.castShadow = true;
  group.add(top);

  const valTex = base.valance.clone();
  valTex.repeat.set(pairs, 1);
  valTex.needsUpdate = true;
  const valMat = new THREE.MeshStandardMaterial({ map: valTex, roughness: 0.82, side: THREE.DoubleSide });
  const val = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 1), valMat);
  val.scale.z = aw;
  val.position.set(156.24, 2.9, cx);
  group.add(val);

  // 棚下暖光灯带（夜亮）
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffc070, emissiveIntensity: 0.9 });
  stripMats.push(stripMat);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 1), stripMat);
  strip.scale.z = aw * 0.94;
  strip.position.set(156.31, 2.775, cx);
  group.add(strip);
}

/** 门洞：深色门框 + 卷帘门（横条贴图贴面）或玻璃门（半透明 + 室内暖光背板） */
function addShopDoorway(
  group: THREE.Group,
  sv: number,
  shutterClosed: boolean,
  doorFrameMat: THREE.Material,
  shopGlassMat: THREE.Material,
  interiorTex: THREE.Texture,
  backMats: THREE.MeshStandardMaterial[]
) {
  const dw = 3.2, dh = 2.7;
  const fH = new THREE.BoxGeometry(0.12, 0.12, dw + 0.24);
  const fV = new THREE.BoxGeometry(0.12, dh, 0.12);
  [dh, 0].forEach((y) => {
    const m = new THREE.Mesh(fH, doorFrameMat);
    m.position.set(157.44, y, sv);
    group.add(m);
  });
  [sv - dw / 2, sv + dw / 2].forEach((z) => {
    const m = new THREE.Mesh(fV, doorFrameMat);
    m.position.set(157.44, dh / 2, z);
    group.add(m);
  });
  if (shutterClosed) {
    // 卷帘门：整幅横条贴图贴在门洞（位于橱窗玻璃前 0.02m，避免穿插）
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.08, dh - 0.04), getShutterFaceMat());
    sh.rotation.y = -Math.PI / 2;
    sh.position.set(157.43, dh / 2, sv);
    group.add(sh);
  } else {
    // 玻璃门 + 门内暖光背板
    const backMat = new THREE.MeshStandardMaterial({
      color: 0x2a2018,
      emissive: 0xffc98a,
      emissiveMap: interiorTex,
      emissiveIntensity: 0.5,
      roughness: 0.9,
    });
    backMats.push(backMat);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.16, dh - 0.12), backMat);
    back.rotation.y = -Math.PI / 2;
    back.position.set(157.47, dh / 2, sv);
    group.add(back);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, dh - 0.2, dw - 0.2), shopGlassMat);
    doorGlass.position.set(157.42, dh / 2, sv);
    group.add(doorGlass);
    // 门把手
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.06), doorFrameMat);
    handle.position.set(157.39, 1.25, sv + 0.25);
    group.add(handle);
  }
}

/**
 * 在既有平板墙上叠加真实店面立面细节（橱窗玻璃 / 室内暖光背板 / 门框 / 灯带 / 门前台阶 / 墙垛 / 招牌描边）。
 * cx = 沿街方向（世界 z）的店面中心；wallZ = 墙面朝街一侧（世界 x）；outDir = 朝街外法线方向（本街为 -1）。
 * 返回背板材质，供 nightCallbacks 统一调夜间亮度。
 */
function addStorefrontDetail(
  group: THREE.Group,
  cx: number,
  baseY: number,
  wallZ: number,
  width: number,
  height: number,
  opts: StorefrontOpts = {}
): { backMat: THREE.MeshStandardMaterial; glassMat: THREE.MeshStandardMaterial } {
  const out = opts.outDir ?? 1;
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8fd0e0, transparent: true, opacity: 0.36, roughness: 0.08, metalness: 0.25, emissive: 0x2a4a55, emissiveIntensity: 0.6 });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x2a2018,
    emissive: 0xffc98a,
    emissiveMap: opts.interiorTex ?? null,
    emissiveIntensity: 0.45,
    roughness: 0.9,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.6 });
  const borderMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x9a9a94, roughness: 0.85 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0xcfc6b0, roughness: 0.8 });

  const glassW = width * 0.62;
  const glassH = height * 0.55;
  const glassCy = baseY + height * 0.45;

  // 室内暖光背板（贴在玻璃后方，制造“店内有灯”）
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, glassH * 0.92, glassW * 0.94), backMat);
  back.position.set(wallZ - out * 0.03, glassCy, cx);
  group.add(back);
  // 橱窗玻璃
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, glassH, glassW), glassMat);
  glass.position.set(wallZ, glassCy, cx);
  group.add(glass);
  // 橱窗竖向中梃（分格，更像真玻璃橱窗）
  const mullionGeo = new THREE.BoxGeometry(0.07, glassH, 0.06);
  [-0.31, 0, 0.31].forEach((k) => {
    const m = new THREE.Mesh(mullionGeo, frameMat);
    m.position.set(wallZ + out * 0.025, glassCy, cx + glassW * k);
    group.add(m);
  });

  // 4 根门框细条
  const fT = 0.12;
  const fZ = wallZ + out * 0.02;
  const fH = new THREE.BoxGeometry(fT, fT, glassW + fT);
  const fV = new THREE.BoxGeometry(fT, glassH, fT);
  [glassCy + glassH / 2, glassCy - glassH / 2].forEach((y) => {
    const m = new THREE.Mesh(fH, frameMat);
    m.position.set(fZ, y, cx);
    group.add(m);
  });
  [cx - glassW / 2, cx + glassW / 2].forEach((z) => {
    const m = new THREE.Mesh(fV, frameMat);
    m.position.set(fZ, glassCy, z);
    group.add(m);
  });

  // （雨棚 / 灯带由 addStripedAwning 统一生成：条纹棚布 + 前缘垂帘 + 暖光灯带）
  const awnY = glassCy + glassH / 2 + 0.2;

  // 门前台阶 / 铺装
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, width * 0.8), stepMat);
  step.position.set(wallZ + out * 0.45, baseY + 0.03, cx);
  group.add(step);

  // 店面之间的墙垛，形成“一间一间”的节奏
  const pierH = height * 0.92;
  const pierGeo = new THREE.BoxGeometry(0.3, pierH, 0.35);
  [cx - (width / 2 - 0.2), cx + (width / 2 - 0.2)].forEach((z) => {
    const m = new THREE.Mesh(pierGeo, pierMat);
    m.position.set(wallZ + out * 0.05, baseY + pierH / 2, z);
    group.add(m);
  });

  // 招牌白色描边边框（略微凸出招牌面 0.03）
  const signW = opts.signW ?? width * 0.86;
  const signH = opts.signH ?? Math.min(1.15, height * 0.28);
  const signY = opts.signY ?? awnY + 0.62;
  const bT = 0.08;
  const bZ = wallZ + out * 0.15;
  const bH = new THREE.BoxGeometry(bT, bT, signW + bT);
  const bV = new THREE.BoxGeometry(bT, signH, bT);
  [signY + signH / 2, signY - signH / 2].forEach((y) => {
    const m = new THREE.Mesh(bH, borderMat);
    m.position.set(bZ, y, cx);
    group.add(m);
  });
  [cx - signW / 2, cx + signW / 2].forEach((z) => {
    const m = new THREE.Mesh(bV, borderMat);
    m.position.set(bZ, signY, z);
    group.add(m);
  });
  return { backMat, glassMat };
}

/**
 * V5.0 Real Street, Opposite Commercial Strip (with Enterable Stationery/Convenience Shop!),
 * and Walkable Fuhong Taizicheng East & South Communities.
 * Mounted inside `campusGroup` so every coordinate matches campus-local (u, v) identically!
 */
export function buildStreetAndCommunity(
  campusGroup: THREE.Group,
  physics: WalkPhysics,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>,
  gisDetails?: GisDetailData | null
) {
  const g = new THREE.Group();
  g.name = 'street_commercial_community_v5';

  const asphaltMat = new THREE.MeshStandardMaterial({ color: '#586270', roughness: 0.90, metalness: 0.04 });
  // v0.15：暖灰透水方砖拼缝（Mipmap + anisotropy=8）替代大块单色灰白板
  const paverTex = createPermeablePaverTexture();
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: paverTex, color: '#ffffff', roughness: 0.88, metalness: 0.02 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  const plazaMat = new THREE.MeshStandardMaterial({ map: paverTex, color: '#ffffff', roughness: 0.9, metalness: 0.02 });
  const wallCreamMat = toonMat('#efe6d8');
  const orangeRoofMat = toonMat('#c46246');
  const shopTileMat = toonMat('#e2e8f0');
  const darkTrimMat = toonMat('#334155');
  const greenLawnMat = toonMat('#4d804c');

  nightCallbacks.push((isNight, isRainy) => {
    asphaltMat.color.set(isRainy ? '#222b36' : isNight ? '#333d4b' : '#586270');
    asphaltMat.roughness = isRainy ? 0.16 : 0.90;
  });

  // === 1. REAL STREETS AROUND CAMPUS (East Main Avenue + South Branch Road + Crosswalks) ===
  const eastRoad = new THREE.Mesh(new THREE.PlaneGeometry(16, 255), asphaltMat);
  eastRoad.rotation.x = -Math.PI / 2;
  eastRoad.position.set(143, 0.13, 82.5);
  eastRoad.receiveShadow = true;
  g.add(eastRoad);

  const southRoad = new THREE.Mesh(new THREE.PlaneGeometry(248, 12), asphaltMat);
  southRoad.rotation.x = -Math.PI / 2;
  southRoad.position.set(28, 0.13, 152);
  southRoad.receiveShadow = true;
  g.add(southRoad);

  // Sidewalks flanking both roads
  const swEastL = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.16, 255), sidewalkMat);
  swEastL.position.set(130.5, 0.08, 82.5);
  tileBoxTopUV(swEastL.geometry as THREE.BoxGeometry, 9.0, 255);
  g.add(swEastL);
  const swEastR = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.16, 255), sidewalkMat);
  swEastR.position.set(154.25, 0.08, 82.5);
  tileBoxTopUV(swEastR.geometry as THREE.BoxGeometry, 6.5, 255);
  g.add(swEastR);
  const swSouthN = new THREE.Mesh(new THREE.BoxGeometry(240, 0.16, 5.2), sidewalkMat);
  swSouthN.position.set(32, 0.08, 143.4);
  tileBoxTopUV(swSouthN.geometry as THREE.BoxGeometry, 240, 5.2);
  g.add(swSouthN);
  const swSouthS = new THREE.Mesh(new THREE.BoxGeometry(240, 0.16, 5.0), sidewalkMat);
  swSouthS.position.set(32, 0.08, 160.5);
  tileBoxTopUV(swSouthS.geometry as THREE.BoxGeometry, 240, 5.0);
  g.add(swSouthS);

  // Center double yellow lines & dashed lane markers
  const eCenterY = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 240), yellowLineMat);
  eCenterY.rotation.x = -Math.PI / 2;
  eCenterY.position.set(143, 0.15, 80);
  g.add(eCenterY);
  const sCenterY = new THREE.Mesh(new THREE.PlaneGeometry(236, 0.28), yellowLineMat);
  sCenterY.rotation.x = -Math.PI / 2;
  sCenterY.position.set(28, 0.15, 152);
  g.add(sCenterY);

  // Crisp White Zebra Crosswalks at BOTH school gates & community passage!
  const addZebraX = (cx: number, cz: number, length: number, stripes = 7) => {
    for (let i = 0; i < stripes; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.72), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(cx, 0.16, cz - (stripes - 1) * 0.75 + i * 1.5);
      g.add(s);
    }
  };
  const addZebraZ = (cx: number, cz: number, length: number, stripes = 7) => {
    for (let i = 0; i < stripes; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.72, length), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(cx - (stripes - 1) * 0.75 + i * 1.5, 0.16, cz);
      g.add(s);
    }
  };
  addZebraX(143, 128, 14.5, 6); // East gate crosswalk
  addZebraX(143, 106, 14.5, 6); // Shop crosswalk
  addZebraX(143, 70, 14.5, 6);  // East community passage crosswalk
  addZebraZ(84, 152, 10.5, 7);  // South main gate crosswalk

  // Real Benxi blue traffic signs & traffic lights
  g.add(buildRoadSign(133.2, 144.5, -Math.PI / 4, '峪溪街 ↑', 'Cuixi Rd · 滨河北路', '#1d4ed8'));
  g.add(buildRoadSign(152.5, 134.5, -Math.PI / 2, '翠溪路 ↓', '太子河环岛 ↘', '#1d4ed8'));
  g.add(buildRoadSign(74.0, 159.5, 0, '← 华溪路', '富虹·太子城二期', '#1d4ed8'));
  g.add(buildRoadSign(133.2, 118.0, -Math.PI / 2, '本溪二高(太子城)', '慢行 · 礼让行人', '#15803d'));
  g.add(buildRoadSign(153.5, 62.0, -Math.PI / 2, '富虹·太子城社区', '东门通道 →', '#0369a1'));
  g.add(buildRoadSign(134.0, 32.0, -Math.PI / 2, '← 太子城四期', '北向峪溪街', '#1d4ed8'));
  g.add(buildTrafficLight(134.5, 145.5, 0));
  g.add(buildTrafficLight(152.0, 157.5, Math.PI));

  // Bus Stop Shelter ("本溪二高站")
  const busG = new THREE.Group();
  busG.position.set(132.2, 0.16, 94.0);
  const bRoof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 6.2), toonMat('#1d4ed8'));
  bRoof.position.y = 2.85;
  busG.add(bRoof);
  const bBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 5.8), toonMat('#93c5fd', { transparent: true, opacity: 0.45 }));
  bBack.position.set(-0.95, 1.35, 0);
  busG.add(bBack);
  [-2.8, 2.8].forEach((pz) => {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.85, 0.14), darkTrimMat);
    pole.position.set(-0.9, 1.42, pz);
    busG.add(pole);
  });
  const bSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 0.72),
    new THREE.MeshBasicMaterial({ map: createRoadSignTexture('公交 · 本溪二高站', '往 枫叶广场 / 富虹酒店', '#0f766e') })
  );
  bSign.rotation.y = Math.PI / 2;
  bSign.position.set(0.1, 3.0, 0);
  busG.add(bSign);
  g.add(busG);

  // Street lamps along East Avenue & South Road
  const streetLampBulbs: THREE.MeshBasicMaterial[] = [];
  const streetLampLights: THREE.PointLight[] = [];
  const lampCoords: Array<[number, number]> = [
    [134.2, 10], [134.2, 42], [134.2, 74], [134.2, 106], [134.2, 140],
    [152.2, 24], [152.2, 56], [152.2, 88], [152.2, 120],
    [22, 158.5], [54, 158.5], [108, 158.5],
  ];
  lampCoords.forEach(([lu, lv], idx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.2, 8), darkTrimMat);
    post.position.set(lu, 3.1, lv);
    g.add(post);
    const bm = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), bm);
    bulb.position.set(lu, 6.3, lv);
    g.add(bulb);
    streetLampBulbs.push(bm);
    if (idx % 2 === 0) {
      const pl = createPooledLight('#fde68a', 0, 28, 1.4);
      pl.position.set(lu, 5.8, lv);
      g.add(pl);
      streetLampLights.push(pl);
    }
  });
  nightCallbacks.push((isNight, isRainy) => {
    streetLampBulbs.forEach((m) => m.color.set(isNight ? '#fef08a' : '#e2e8f0'));
    streetLampLights.forEach((pl) => { pl.intensity = isRainy ? 20 : isNight ? 14 : 0; });
  });

  // Parked cars along curb (kept clear of crosswalks & gate drives!)
  const carPalette = ['#f8fafc', '#1e293b', '#dc2626', '#2563eb', '#64748b', '#059669'];
  const carSpots: Array<[number, number, number]> = [
    [138.2, 22, 0], [138.2, 40, 0], [138.2, 56, 0], [138.2, 86, 0],
    [147.8, 18, Math.PI], [147.8, 46, Math.PI], [147.8, 86, Math.PI], [147.8, 146, Math.PI],
    [40, 149.2, Math.PI / 2], [58, 149.2, Math.PI / 2], [112, 149.2, Math.PI / 2],
  ];
  carSpots.forEach(([cu, cv, rot], idx) => {
    const car = buildParkedCar(carPalette[idx % carPalette.length]);
    car.position.set(cu, 0.14, cv);
    car.rotation.y = rot;
    g.add(car);
    const bw = Math.abs(Math.sin(rot)) > 0.5 ? 4.2 : 1.9;
    const bd = Math.abs(Math.sin(rot)) > 0.5 ? 1.9 : 4.2;
    physics.addBoxCollider(cu, cv, bw, bd, 0, 1.6, '停放车辆');
  });

  // === 2. OPPOSITE COMMERCIAL STRIP (3 blocks, wide community passage v∈[64,76], ENTERABLE shop v∈[98,114]!) ===
  // Block A: North shops (u: 157.5..170.5, v: -20..64) — includes "狮子托管"!
  const csH = 11.4;
  addSolidBox(g, physics, 164.0, csH / 2, 22.0, 13.0, csH, 84.0, wallCreamMat, '商业街北区');
  const roofA = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 85.2), orangeRoofMat);
  roofA.position.set(164.0, csH + 1.1, 22.0);
  g.add(roofA);

  // Block B: Mid shops between passage & enterable shop (u: 157.5..170.5, v: 76..98)
  addSolidBox(g, physics, 164.0, csH / 2, 87.0, 13.0, csH, 22.0, wallCreamMat, '商业街中区');
  const roofB = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 23.2), orangeRoofMat);
  roofB.position.set(164.0, csH + 1.1, 87.0);
  g.add(roofB);

  // Block C: South shops past enterable shop (u: 157.5..170.5, v: 114..142)
  addSolidBox(g, physics, 164.0, csH / 2, 128.0, 13.0, csH, 28.0, wallCreamMat, '商业街南区');
  const roofC = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 29.2), orangeRoofMat);
  roofC.position.set(164.0, csH + 1.1, 128.0);
  g.add(roofC);

  // === 2A. 商业街立面层次：墙裙 / 壁柱 / 门框卷帘门 / 雨棚 / 暖光灯带 / 空调外机 / 排水管 ===
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x6b6257, roughness: 0.9 });
  const pilasterMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.85 });
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0xb9b3a6, roughness: 0.55, metalness: 0.2 });
  const shopGlassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.35, roughness: 0.2 });
  const warmStripMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc070, emissiveIntensity: 0.9 });
  const acMat = new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.7 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.8 });
  const skirtGeo = new THREE.BoxGeometry(0.06, 0.9, 1);
  const pilasterGeo = new THREE.BoxGeometry(0.08, csH, 0.25);
  const acGeo = new THREE.BoxGeometry(0.35, 0.6, 0.8);
  const pipeGeo = new THREE.CylinderGeometry(0.06, 0.06, csH, 8);
  // 墙裙 + 壁柱 + 空调外机 + 排水管（小卖部门洞 v∈[102,110] 处断开，保持可进入）
  const facadeBlocks: Array<[number, number]> = [[22.0, 84.0], [87.0, 22.0], [100.0, 4.0], [112.0, 4.0], [128.0, 28.0]];
  facadeBlocks.forEach(([bv, blen], bi) => {
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.scale.z = blen;
    skirt.position.set(157.47, 0.45, bv);
    g.add(skirt);
    const n = Math.max(2, Math.round(blen / 5));
    for (let i = 0; i <= n; i++) {
      const pil = new THREE.Mesh(pilasterGeo, pilasterMat);
      pil.position.set(157.46, csH / 2, bv - blen / 2 + (blen * i) / n);
      g.add(pil);
    }
    for (let k = 0; k < 3; k++) {
      const h = Math.sin(bi * 12.9898 + k * 78.233) * 43758.5453;
      const ac = new THREE.Mesh(acGeo, acMat);
      ac.position.set(157.32, 5.2 + (k % 2) * 2.6, bv - blen / 2 + 1.5 + (h - Math.floor(h)) * Math.max(1, blen - 3));
      g.add(ac);
    }
    const pipe = new THREE.Mesh(pipeGeo, pipeMat);
    pipe.position.set(157.42, csH / 2, bv + blen / 2 - 0.5);
    g.add(pipe);
  });
  // 店铺立面：8 块本溪味招牌 + 橱窗暖光 + 卷帘门/玻璃门 + 条纹遮阳棚 + 棚下暖光灯带
  const shopSigns: Array<[number, string, string, string, string, number]> = [
    [52.0, '狮子托管', '二高对面 · 午晚托', '#facc15', '#1e3a8a', 11.2],
    [28.0, '学子打印书店', '教辅 · 卷子复印', '#1d4ed8', '#fef08a', 11.2],
    [4.0, '太子城生鲜超市', '日用百货 · 水果', '#15803d', '#ffffff', 11.2],
    [87.0, '本溪羊汤 · 烤冷面', '热腾腾早晚餐', '#991b1b', '#fef08a', 11.2],
    [126.0, '晨光奶茶 · 炸串', '学生放学打卡', '#7c2d12', '#fde68a', 11.2],
    [15.0, '本溪烤豆皮', '烤冷面 · 加辣不要钱', '#b91c1c', '#fef08a', 9.0],
    [40.0, '小市羊汤馆', '本溪老味道 · 全天营业', '#7c2d12', '#fff7ed', 9.0],
    [137.0, '蜜雪奶茶 · 冰城', '冰鲜柠檬水 4 元', '#be123c', '#ffffff', 9.0],
  ];
  const interiorTexes = createWarmInteriorTextures();
  const awningPalettes: ReadonlyArray<readonly [string, string]> = [
    ['#dc2626', '#f8fafc'],
    ['#2563eb', '#f8fafc'],
    ['#16a34a', '#fefce8'],
    ['#ea580c', '#fff7ed'],
    ['#7c3aed', '#f5f3ff'],
  ];
  const awningStrips: THREE.MeshStandardMaterial[] = [];
  const doorBacks: THREE.MeshStandardMaterial[] = [];
  const windowBacks: THREE.MeshStandardMaterial[] = [];
  shopSigns.forEach(([sv, title, sub, bg, fg, sw], idx) => {
    const tex = createShopSignTexture(title, sub, bg, fg);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(sw, 1.12),
      new THREE.MeshStandardMaterial({ map: tex, emissive: new THREE.Color(bg), emissiveIntensity: 0.55, roughness: 0.6 })
    );
    board.rotation.y = -Math.PI / 2;
    board.position.set(157.36, 3.72, sv);
    g.add(board);
    // 橱窗玻璃 + 室内暖光背板 + 台阶 + 墙垛 + 招牌白色描边
    const sf = addStorefrontDetail(g, sv, 0, 157.48, sw + 1.8, 4.0, {
      outDir: -1,
      signW: sw,
      signH: 1.12,
      signY: 3.72,
      interiorTex: interiorTexes[idx % interiorTexes.length],
    });
    windowBacks.push(sf.backMat);
    // 门洞：卷帘门（部分店铺打烊）或玻璃门 + 门内暖光背板
    addShopDoorway(g, sv, idx === 1 || idx === 4 || idx === 6, doorFrameMat, shopGlassMat, interiorTexes[idx % interiorTexes.length], doorBacks);
    // 条纹遮阳棚（伸出约 1.26m、前缘垂帘 0.2m）+ 棚下暖光灯带
    addStripedAwning(g, sv, sw + 1.4, awningPalettes[idx % awningPalettes.length], awningStrips);
  });
  // 夜间：灯带 / 橱窗背板 / 门内暖光更亮
  nightCallbacks.push((isNight) => {
    for (const m of awningStrips) m.emissiveIntensity = isNight ? 1.5 : 0.7;
    for (const m of windowBacks) m.emissiveIntensity = isNight ? 1.0 : 0.45;
    for (const m of doorBacks) m.emissiveIntensity = isNight ? 1.1 : 0.5;
  });

  // === 2B. 烟火气：红灯笼串 / 路边护栏 / 斑驳树影（全部 InstancedMesh，纯视觉无碰撞） ===
  const dm = new THREE.Object3D();

  // 红灯笼：沿雨棚下每 6m 挂一对（球体压扁 + 上下金盖 + 金穗）
  const lanternBodyMat = new THREE.MeshStandardMaterial({ color: 0xd9261b, emissive: 0xff3b1f, emissiveIntensity: 0.85, roughness: 0.55 });
  const lanternGoldMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, emissive: 0xffb020, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.4 });
  const lanternSpots: Array<[number, number]> = [];
  for (let v = 2; v <= 140; v += 6) {
    if (v > 62 && v < 78) continue; // 社区通道口不挂
    // 向檐口内收 0.5m，避开人行道行道树绿冠穿插（原 156.34 与树冠重叠）
    lanternSpots.push([155.84, v - 0.26], [155.84, v + 0.26]);
  }
  const lanBody = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), lanternBodyMat, lanternSpots.length);
  const lanCap = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8), lanternGoldMat, lanternSpots.length * 2);
  const lanTassel = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.022, 0.22, 5), lanternGoldMat, lanternSpots.length);
  lanternSpots.forEach(([lu, lv], i) => {
    dm.position.set(lu, 2.62, lv);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(1, 0.86, 1);
    dm.updateMatrix();
    lanBody.setMatrixAt(i, dm.matrix);
    dm.scale.set(1, 1, 1);
    dm.position.set(lu, 2.78, lv);
    dm.updateMatrix();
    lanCap.setMatrixAt(i * 2, dm.matrix);
    dm.position.set(lu, 2.46, lv);
    dm.updateMatrix();
    lanCap.setMatrixAt(i * 2 + 1, dm.matrix);
    dm.position.set(lu, 2.33, lv);
    dm.updateMatrix();
    lanTassel.setMatrixAt(i, dm.matrix);
  });
  for (const m of [lanBody, lanCap, lanTassel]) {
    m.frustumCulled = false;
    m.castShadow = false;
    g.add(m);
  }

  // 路边护栏：车行道/人行道交界 u=150.9，避开斑马线与路口
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.3 });
  const railSpots: number[] = [];
  for (let v = -8; v <= 142; v += 2.4) {
    if ((v > 62 && v < 78) || (v > 100 && v < 112) || (v > 124 && v < 136)) continue;
    railSpots.push(v);
  }
  const railPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.95, 0.07), railMat, railSpots.length * 2);
  const railBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 2.4), railMat, railSpots.length * 2);
  railSpots.forEach((rv, i) => {
    dm.rotation.set(0, 0, 0);
    dm.scale.setScalar(1);
    dm.position.set(150.9, 0.16 + 0.475, rv - 1.2);
    dm.updateMatrix();
    railPosts.setMatrixAt(i * 2, dm.matrix);
    dm.position.set(150.9, 0.16 + 0.475, rv + 1.2);
    dm.updateMatrix();
    railPosts.setMatrixAt(i * 2 + 1, dm.matrix);
    dm.position.set(150.9, 0.16 + 0.86, rv);
    dm.updateMatrix();
    railBars.setMatrixAt(i * 2, dm.matrix);
    dm.position.set(150.9, 0.16 + 0.46, rv);
    dm.updateMatrix();
    railBars.setMatrixAt(i * 2 + 1, dm.matrix);
  });
  for (const m of [railPosts, railBars]) {
    m.frustumCulled = false;
    m.castShadow = true;
    g.add(m);
  }

  // 斑驳树影：贴地半透明面片（1 个 InstancedMesh），铺在西街/北街行道树下 + 峪溪街人行道
  const dappleMat = new THREE.MeshBasicMaterial({
    map: createDappleTexture(),
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const dappleSpots: Array<[number, number, number]> = [];
  [14, 44, 70, 94, 118, 142].forEach((v, i) => dappleSpots.push([-10.6 + (i % 2 ? 0.9 : -0.7), v, 5.2 + (i % 3) * 0.6]));
  [22, 52, 84, 112].forEach((u, i) => dappleSpots.push([u, -11.6 + (i % 2 ? 0.8 : -0.6), 5.4 + (i % 2) * 0.8]));
  [16, 44, 70, 96, 122].forEach((v, i) => dappleSpots.push([-0.85 + (i % 2 ? -0.7 : 0.7), v, 4.6 + (i % 3) * 0.5]));
  [12, 40, 68, 96, 122].forEach((u, i) => dappleSpots.push([u + (i % 2 ? 0.6 : -0.6), -1.25, 4.4 + (i % 2) * 0.7]));
  [10, 32, 50, 84, 118, 136].forEach((v, i) => dappleSpots.push([155.5 - (i % 2) * 0.5, v, 4.2 + (i % 3) * 0.5]));
  const dapples = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dappleMat, dappleSpots.length);
  dappleSpots.forEach(([du, dv, size], i) => {
    dm.position.set(du, 0.172, dv);
    dm.rotation.set(-Math.PI / 2, 0, (i * 1.7) % (Math.PI * 2));
    dm.scale.set(size, size, 1);
    dm.updateMatrix();
    dapples.setMatrixAt(i, dm.matrix);
  });
  dapples.frustumCulled = false;
  dapples.renderOrder = 2;
  g.add(dapples);

  nightCallbacks.push((isNight) => {
    lanternBodyMat.emissiveIntensity = isNight ? 1.9 : 0.85;
    lanternGoldMat.emissiveIntensity = isNight ? 0.8 : 0.35;
  });

  // === 2B. FULLY ENTERABLE 「二高文具 · 校园小卖部」 (u: 157.5..170.5, v: 98..114, open doorway v∈[102,110]!) ===
  const sFloor = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.18, 16.0), shopTileMat);
  sFloor.position.set(164.0, 0.12, 106.0);
  sFloor.receiveShadow = true;
  g.add(sFloor);
  // 2nd & 3rd floor mass above the ground-floor shop (starts at y=4.0m so player walks cleanly inside!)
  const sUpper = new THREE.Mesh(new THREE.BoxGeometry(13.0, csH - 4.0, 16.0), wallCreamMat);
  sUpper.position.set(164.0, 4.0 + (csH - 4.0) / 2, 106.0);
  g.add(sUpper);
  const sRoof = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 17.2), orangeRoofMat);
  sRoof.position.set(164.0, csH + 1.1, 106.0);
  g.add(sRoof);

  // Shop interior walls (doorway wide open on west u=157.5, v∈[102, 110]!)
  addSolidBox(g, physics, 170.3, 2.0, 106.0, 0.4, 4.0, 16.0, wallCreamMat, '小卖部后墙');
  addSolidBox(g, physics, 157.7, 2.0, 100.0, 0.4, 4.0, 4.0, wallCreamMat, '小卖部门垛');
  addSolidBox(g, physics, 157.7, 2.0, 112.0, 0.4, 4.0, 4.0, wallCreamMat, '小卖部门垛');
  const sSignTex = createShopSignTexture('二高文具 · 校园小卖部', '烤肠 / 冰红茶 / 2B铅笔 · 可进入', '#0f766e', '#fef08a', '#34d399');
  const sSign = new THREE.Mesh(
    new THREE.PlaneGeometry(12.0, 1.4),
    new THREE.MeshStandardMaterial({ map: sSignTex, emissive: new THREE.Color('#0f766e'), emissiveIntensity: 0.55, roughness: 0.6 })
  );
  sSign.rotation.y = -Math.PI / 2;
  sSign.position.set(157.36, 4.9, 106.0);
  g.add(sSign);
  // 小卖部招牌白色描边边框
  const sBorderMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  const sBH = new THREE.BoxGeometry(0.08, 0.08, 12.08);
  const sBV = new THREE.BoxGeometry(0.08, 1.4, 0.08);
  [5.6, 4.2].forEach((y) => { const m = new THREE.Mesh(sBH, sBorderMat); m.position.set(157.33, y, 106.0); g.add(m); });
  [100.0, 112.0].forEach((z) => { const m = new THREE.Mesh(sBV, sBorderMat); m.position.set(157.33, 4.9, z); g.add(m); });

  // Interior fixtures: snacks & stationery shelves, glowing beverage cooler, cashier counter (behind Liu!)
  const shelfMat = toonMat('#925b32');
  [100.0, 112.0].forEach((sz) => {
    addSolidBox(g, physics, 162.8, 0.95, sz, 4.4, 1.9, 0.85, shelfMat, '货架');
    // Colorful snack boxes
    ['#ef4444', '#facc15', '#38bdf8', '#22c55e'].forEach((col, i) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.35, 0.65), toonMat(col));
      box.position.set(161.2 + i * 1.0, 1.4, sz);
      g.add(box);
    });
  });
  // Glowing blue beverage fridge along back wall
  const fridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 2.3, 4.2),
    new THREE.MeshBasicMaterial({ color: '#bae6fd' })
  );
  fridge.position.set(169.4, 1.25, 100.8);
  g.add(fridge);
  // Cashier counter (east side, keeping walk lane clear at u=163..165, v=104..108!)
  addSolidBox(g, physics, 167.4, 0.55, 106.0, 1.1, 1.1, 3.8, toonMat('#1e3a8a'), '收银台');
  const shopLight = createPooledLight('#fff4d6', 8.0, 16, 1.4);
  shopLight.position.set(163.5, 3.45, 106.0);
  g.add(shopLight);

  // === 3. WALKABLE COMMUNITY PASSAGE (u: 157..182, v: 64..76) -> 「富虹·太子城」EAST COMMUNITY ===
  const passage = new THREE.Mesh(new THREE.PlaneGeometry(26, 12), plazaMat);
  tilePlaneUV(passage.geometry as THREE.PlaneGeometry, 26, 12);
  passage.rotation.x = -Math.PI / 2;
  passage.position.set(169.5, 0.14, 70.0);
  passage.receiveShadow = true;
  g.add(passage);
  // Community Entrance Archway (10m clear span!)
  g.add(buildArchwayGate(180.0, 70.0, Math.PI / 2, '富虹 · 太子城', '欢迎回家 · 文明社区', '#c46246'));

  // East Community Central Plaza & Green Walkways (u: 180..240, v: 60..92)
  const eastPlaza = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), plazaMat);
  tilePlaneUV(eastPlaza.geometry as THREE.PlaneGeometry, 46, 30);
  eastPlaza.rotation.x = -Math.PI / 2;
  eastPlaza.position.set(202.0, 0.13, 74.0);
  eastPlaza.receiveShadow = true;
  g.add(eastPlaza);
  const eastLawn = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), greenLawnMat);
  eastLawn.rotation.x = -Math.PI / 2;
  eastLawn.position.set(220.0, 0.15, 74.0);
  g.add(eastLawn);

  // Gazebo Pavilion + Benches + Outdoor Fitness Corner in East Plaza
  const pav = new THREE.Group();
  pav.position.set(200.0, 0.13, 74.0);
  [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 8), toonMat('#7c2d12'));
    col.position.set(px, 1.6, pz);
    pav.add(col);
  });
  const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.2, 4), orangeRoofMat);
  pavRoof.rotation.y = Math.PI / 4;
  pavRoof.position.y = 4.2;
  pav.add(pavRoof);
  g.add(pav);
  const pavTag = createNameTagSprite('富虹·太子城 中心广场', '社区凉亭 · 健身角', '#f59e0b');
  pavTag.position.set(200.0, 6.2, 74.0);
  pavTag.scale.set(6.4, 1.35, 1);
  g.add(pavTag);

  g.add(buildBench(193.0, 65.5, 0));
  g.add(buildBench(205.0, 65.5, 0));
  g.add(buildBench(193.0, 82.5, Math.PI));
  g.add(buildBench(205.0, 82.5, Math.PI));

  // Yellow/Blue Community Outdoor Fitness Equipment
  const fitY = toonMat('#facc15');
  const fitB = toonMat('#2563eb');
  [188.0, 191.5, 195.0].forEach((fu) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), fitB);
    post.position.set(fu, 0.82, 86.0);
    g.add(post);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.12), fitY);
    bar.position.set(fu, 1.5, 86.0);
    g.add(bar);
  });

  // === 4. 「富虹·太子城二期」SOUTH COMMUNITY (straight out South Main Gate u=84, v=140.6!) ===
  g.add(buildArchwayGate(84.0, 162.5, 0, '富虹 · 太子城二期', '南社区入口 · 欢迎漫步', '#b45309'));
  const southPlaza = new THREE.Mesh(new THREE.PlaneGeometry(34, 28), plazaMat);
  tilePlaneUV(southPlaza.geometry as THREE.PlaneGeometry, 34, 28);
  southPlaza.rotation.x = -Math.PI / 2;
  southPlaza.position.set(80.0, 0.13, 178.0);
  southPlaza.receiveShadow = true;
  g.add(southPlaza);
  g.add(buildBench(72.0, 174.0, Math.PI / 2));
  g.add(buildBench(88.0, 174.0, -Math.PI / 2));
  const sCommTag = createNameTagSprite('太子城二期 · 社区步道', '对面即本溪二高南主校门', '#38bdf8');
  sCommTag.position.set(80.0, 4.8, 178.0);
  sCommTag.scale.set(6.4, 1.35, 1);
  g.add(sCommTag);

  // === 5. 社区高层住宅塔楼：确定性亮窗 / 阳台板 / 屋顶红色航空障碍灯 ===
  const towerWallMat = toonMat('#d9d2c4');
  const darkWinMat = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.35, metalness: 0.2 });
  const litWinMat = darkWinMat.clone();
  litWinMat.color.set(0xfff0c8);
  litWinMat.emissive = new THREE.Color(0xffd9a0);
  litWinMat.emissiveIntensity = 1.3;
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0xb9b0a0, roughness: 0.85 });
  const aviationLightMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const winGeo = new THREE.BoxGeometry(0.08, 1.5, 1.6);
  const balconyGeo = new THREE.BoxGeometry(0.6, 0.1, 3.2);
  const aviationGeo = new THREE.SphereGeometry(0.35, 10, 10);
  nightCallbacks.push((isNight) => { litWinMat.emissiveIntensity = isNight ? 1.3 : 0.12; });
  const towerSpots: Array<[number, number, number, number]> = [
    [196, 96, 12, 26], [222, 100, 12, 30], [238, 66, 12, 24], [66, 190, 12, 28], [96, 196, 12, 24],
  ];
  towerSpots.forEach(([tu, tv, tw, th], ti) => {
    const body = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), towerWallMat);
    body.position.set(tu, th / 2, tv);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    physics.addBoxCollider(tu, tv, tw, tw, 0, th, '社区高层住宅');
    const floors = Math.floor((th - 3) / 3);
    for (let j = 0; j < floors; j++) {
      const fy = 3.0 + j * 3.0;
      // 阳台板居中，窗格分列两侧，避免穿插
      const bal = new THREE.Mesh(balconyGeo, balconyMat);
      bal.position.set(tu - tw / 2 - 0.3, fy - 0.9, tv);
      g.add(bal);
      for (let k = 0; k < 2; k++) {
        const h = Math.sin(ti * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453;
        const win = new THREE.Mesh(winGeo, h - Math.floor(h) < 0.2 ? litWinMat : darkWinMat);
        win.position.set(tu - tw / 2 - 0.04, fy, tv + (k === 0 ? -1 : 1) * (tw / 2 - 2.2));
        g.add(win);
      }
    }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const lamp = new THREE.Mesh(aviationGeo, aviationLightMat);
      lamp.position.set(tu + sx * (tw / 2 - 0.6), th + 0.5, tv + sz * (tw / 2 - 0.6));
      g.add(lamp);
    });
    if (ti < 3) {
      const pl = createPooledLight(0xff3020, 0.6, 12);
      pl.position.set(tu, th + 1.2, tv);
      g.add(pl);
    }
  });

  // Subtle OSM real-world POI markers fetched via Overpass (e.g. 枫叶广场, 富虹酒店, 满宝馄饨)
  if (gisDetails?.pois?.length) {
    gisDetails.pois.slice(0, 8).forEach((p) => {
      if (!p.name || Math.hypot(p.u - 80, p.v - 80) > 650) return;
      const tag = createNameTagSprite(p.name, p.kind === 'bus_stop' ? '真实公交站' : '真实地图地标', '#22d3ee');
      tag.position.set(p.u, 11.5, p.v);
      tag.scale.set(16, 3.4, 1);
      g.add(tag);
    });
  }

  // === 6. 「活城市」烟火气：黄黑隔离带 / 智能红绿灯 / AI 车流 / 行人 NPC / 枫叶季灯箱 ===
  // 黄黑隔离带（东街 + 南街中线，斑马线处断开；纯视觉无碰撞，绝不阻挡任何验真路径）
  const medianMatY = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.6 });
  const medianMatB = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.6 });
  const medianGeo = new THREE.BoxGeometry(0.5, 0.9, 0.26);
  const medianPts: Array<[number, number, number]> = []; // x(u), z(v), 0=竖直段(沿v) 1=水平段(沿u)
  for (let v = -40; v <= 146; v += 4) {
    const skip = (v > 63 && v < 76) || (v > 100 && v < 112) || (v > 123 && v < 134);
    if (!skip) medianPts.push([143, v, 0]);
  }
  for (let u = -92; u <= 148; u += 4) {
    const skip = u > 75 && u < 93;
    if (!skip) medianPts.push([u, 152, 1]);
  }
  const medY = new THREE.InstancedMesh(medianGeo, medianMatY, medianPts.length);
  const medB = new THREE.InstancedMesh(medianGeo, medianMatB, medianPts.length);
  const medDummy = new THREE.Object3D();
  let medYi = 0;
  let medBi = 0;
  medianPts.forEach(([mu, mv, axis], i) => {
    medDummy.position.set(mu, 0.45, mv);
    medDummy.rotation.set(0, axis === 0 ? 0 : Math.PI / 2, 0);
    medDummy.updateMatrix();
    if (i % 2 === 0) medY.setMatrixAt(medYi++, medDummy.matrix);
    else medB.setMatrixAt(medBi++, medDummy.matrix);
  });
  medY.count = Math.max(1, medYi);
  medB.count = Math.max(1, medBi);
  medY.castShadow = true;
  medB.castShadow = true;
  g.add(medY, medB);

  // AI 移动车流：峪溪街(东街双向) + 翠溪路(南街双向) + 峪溪街电动车道（InstancedMesh 低 DrawCall）
  const traffic = new TrafficSystem(
    g,
    [
      { x: 138.2, z: 131.5, offset: 0 },   // 东临街门斑马线红绿灯
      { x: 86.0, z: 156.8, offset: 6.5 },  // 南主校门斑马线红绿灯
    ],
    [
      {
        points: [
          { x: 138.8, z: 150 }, { x: 138.8, z: -38 },
          { x: 147.2, z: -38 }, { x: 147.2, z: 150 },
        ],
        closed: true, speedKmh: 30, vehicle: 'car', count: 6,
      },
      {
        points: [
          { x: -88, z: 148.7 }, { x: 148, z: 148.7 },
          { x: 148, z: 155.3 }, { x: -88, z: 155.3 },
        ],
        closed: true, speedKmh: 26, vehicle: 'car', count: 4,
      },
      {
        points: [
          { x: 147.9, z: -38 }, { x: 147.9, z: 146 },
          { x: 147.3, z: 146 }, { x: 147.3, z: -38 },
        ],
        closed: true, speedKmh: 17, vehicle: 'ebike', count: 4,
      },
    ]
  );

  // 人行道走动学生/居民（第 4 轮：6 → 31 人，男女学生与居民混合，速度 0.7~1.25）
  const pedestrians = new PedestrianSystem(g, [
    // —— 峪溪街东侧人行道（商业街门前）——
    { points: [{ x: 155.0, z: -18 }, { x: 155.0, z: 62 }], speed: 1.05, isStudent: true, uniform: true, hairColor: '#1e293b' },
    { points: [{ x: 154.4, z: 62 }, { x: 154.4, z: -18 }], speed: 0.95, isStudent: true, uniform: true, hairColor: '#7c3aed', isFemale: true, bagColor: '#4f46e5' },
    { points: [{ x: 155.4, z: 78 }, { x: 155.4, z: 140 }], speed: 1.0, isStudent: true, uniform: true, hairColor: '#0f172a', isFemale: true, bagColor: '#be123c' },
    { points: [{ x: 154.8, z: 140 }, { x: 154.8, z: 80 }], speed: 0.88, isStudent: false, hairColor: '#3f3f46', bagColor: '#1f2937' },
    { points: [{ x: 156.3, z: 20 }, { x: 156.3, z: 62 }], speed: 0.72, isStudent: false, hairColor: '#b45309', isFemale: true, bagColor: '#831843' },
    { points: [{ x: 155.8, z: 0 }, { x: 155.8, z: 44 }, { x: 154.2, z: 44 }, { x: 154.2, z: 0 }], speed: 0.9, isStudent: true, uniform: true, hairColor: '#1f2937', bagColor: '#0f766e' },
    // —— 峪溪街西侧人行道（校墙外）——
    { points: [{ x: 131.5, z: 8 }, { x: 131.5, z: 140 }], speed: 1.0, isStudent: true, uniform: true, hairColor: '#3b2f2f' },
    { points: [{ x: 131.9, z: 136 }, { x: 131.9, z: 10 }], speed: 1.12, isStudent: true, uniform: true, hairColor: '#111827', isFemale: true, bagColor: '#7c3aed' },
    { points: [{ x: 132.4, z: 30 }, { x: 132.4, z: 96 }], speed: 0.78, isStudent: false, hairColor: '#6b7280', bagColor: '#78350f' },
    { points: [{ x: 131.2, z: 100 }, { x: 131.2, z: 142 }], speed: 0.84, isStudent: false, hairColor: '#92400e', isFemale: true, bagColor: '#9d174d' },
    // —— 南侧路（校门前主路）两侧 ——
    { points: [{ x: -78, z: 161.8 }, { x: 146, z: 161.8 }], speed: 0.85, isStudent: false, hairColor: '#4b5563', bagColor: '#78350f' },
    { points: [{ x: 146, z: 161.0 }, { x: -78, z: 161.0 }], speed: 0.8, isStudent: false, hairColor: '#b45309', isFemale: true, bagColor: '#831843' },
    { points: [{ x: 60, z: 160.4 }, { x: 140, z: 160.4 }], speed: 1.08, isStudent: true, uniform: true, hairColor: '#1e293b', bagColor: '#1d4ed8' },
    { points: [{ x: 70, z: 143.6 }, { x: 142, z: 143.6 }], speed: 1.02, isStudent: true, uniform: true, hairColor: '#0f172a', isFemale: true, bagColor: '#db2777' },
    { points: [{ x: 144, z: 143.2 }, { x: 20, z: 143.2 }], speed: 0.92, isStudent: true, uniform: true, hairColor: '#374151' },
    { points: [{ x: 10, z: 143.9 }, { x: 66, z: 143.9 }], speed: 0.76, isStudent: false, hairColor: '#57534e', bagColor: '#065f46' },
    // —— 校门口（u 70~100, v 145~150）——
    { points: [{ x: 74, z: 147.2 }, { x: 102, z: 147.2 }], speed: 1.18, isStudent: true, uniform: true, hairColor: '#1e293b' },
    { points: [{ x: 100, z: 148.2 }, { x: 72, z: 148.2 }], speed: 0.98, isStudent: true, uniform: true, hairColor: '#4c1d95', isFemale: true, bagColor: '#a21caf' },
    { points: [{ x: 78, z: 149.4 }, { x: 96, z: 149.4 }, { x: 96, z: 146.4 }, { x: 78, z: 146.4 }], speed: 0.7, isStudent: true, uniform: true, hairColor: '#111827', bagColor: '#0f766e' },
    { points: [{ x: 86, z: 146.0 }, { x: 108, z: 146.0 }], speed: 0.82, isStudent: false, hairColor: '#78350f', bagColor: '#1f2937' },
    // —— 西街两侧（u≈-1.0 内侧 / u≈-10.7 外侧摊位前）——
    { points: [{ x: -1.0, z: 6 }, { x: -1.0, z: 60 }], speed: 0.95, isStudent: true, uniform: true, hairColor: '#1f2937' },
    { points: [{ x: -1.4, z: 58 }, { x: -1.4, z: 4 }], speed: 1.05, isStudent: true, uniform: true, hairColor: '#7c2d12', isFemale: true, bagColor: '#be185d' },
    { points: [{ x: -10.7, z: 44 }, { x: -10.7, z: 72 }], speed: 0.74, isStudent: false, hairColor: '#44403c', bagColor: '#78350f' },
    { points: [{ x: -11.0, z: 74 }, { x: -11.0, z: 40 }], speed: 0.88, isStudent: false, hairColor: '#a16207', isFemale: true, bagColor: '#9f1239' },
    // —— 北街两侧（v≈-1.3 内侧 / v≈-11.5 外侧水果摊前）——
    { points: [{ x: 8, z: -1.3 }, { x: 74, z: -1.3 }], speed: 0.9, isStudent: true, uniform: true, hairColor: '#1e293b' },
    { points: [{ x: 70, z: -1.6 }, { x: 6, z: -1.6 }], speed: 1.0, isStudent: true, uniform: true, hairColor: '#581c87', isFemale: true, bagColor: '#4c1d95' },
    { points: [{ x: 30, z: -11.5 }, { x: 60, z: -11.5 }], speed: 0.72, isStudent: false, hairColor: '#3f3f46', bagColor: '#14532d' },
    { points: [{ x: 88, z: -11.2 }, { x: 128, z: -11.2 }], speed: 0.86, isStudent: false, hairColor: '#7c2d12', isFemale: true, bagColor: '#831843' },
    // —— 西南口袋公园（u 12~40, v 132~137）——
    { points: [{ x: 14, z: 133.4 }, { x: 40, z: 133.4 }], speed: 0.76, isStudent: false, hairColor: '#57534e', bagColor: '#065f46' },
    { points: [{ x: 38, z: 136.6 }, { x: 16, z: 136.6 }], speed: 0.68, isStudent: false, hairColor: '#78716c', isFemale: true, bagColor: '#9d174d' },
    // —— 操场边 / 地下入口附近 ——
    { points: [{ x: 104, z: 122 }, { x: 122, z: 122 }], speed: 1.14, isStudent: true, uniform: true, hairColor: '#1e293b', bagColor: '#1d4ed8' },
    { points: [{ x: 122, z: 126 }, { x: 104, z: 126 }], speed: 0.94, isStudent: true, uniform: true, hairColor: '#0f172a', isFemale: true, bagColor: '#be123c' },
    // —— 东侧社区（远景点缀）——
    { points: [{ x: 190, z: 66 }, { x: 214, z: 66 }, { x: 214, z: 82 }, { x: 190, z: 82 }], speed: 0.9, isStudent: false, hairColor: '#0f172a', bagColor: '#14532d' },
  ]);

  // 「本溪枫叶季」竖向灯箱（峪溪街 · 二高文具旁）
  const mapleGroup = new THREE.Group();
  mapleGroup.position.set(150.2, 0.14, 88.0);
  const mapleTex = createMapleLightboxTexture();
  const mapleBoardMat = new THREE.MeshStandardMaterial({
    map: mapleTex,
    emissive: new THREE.Color('#ffedd5'),
    emissiveMap: mapleTex,
    emissiveIntensity: 0.55,
    roughness: 0.6,
  });
  const mapleBoard = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 4.8), mapleBoardMat);
  mapleBoard.position.set(0, 3.0, 0);
  mapleBoard.rotation.y = -Math.PI / 2;
  mapleGroup.add(mapleBoard);
  const mapleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 5.0, 2.7), toonMat('#7c2d12'));
  mapleFrame.position.set(-0.05, 3.0, 0);
  mapleGroup.add(mapleFrame);
  const maplePost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.1, 8), toonMat('#334155'));
  maplePost.position.set(0, 0.55, 0);
  mapleGroup.add(maplePost);
  g.add(mapleGroup);
  const mapleGlow = createPooledLight('#ffb27d', 0, 9, 1.6);
  mapleGlow.position.set(149.6, 3.4, 88.0);
  g.add(mapleGlow);
  nightCallbacks.push((isNight) => {
    mapleBoardMat.emissiveIntensity = isNight ? 1.15 : 0.55;
    mapleGlow.intensity = isNight ? 7 : 0;
  });

  // 补充蓝底白字本溪路牌
  g.add(buildRoadSign(134.0, 6.0, -Math.PI / 2, '峪溪街', '太子城四期 · 北段', '#1d4ed8'));
  g.add(buildRoadSign(152.5, 3.5, -Math.PI / 2, '← 滨河北路', '太子河景观带', '#1d4ed8'));
  g.add(buildRoadSign(-2.0, 157.0, 0, '峪溪街 →', '翠溪路 · 二高南门', '#1d4ed8'));

  campusGroup.add(g);
  // v0.15.5 Phase 1：静态街景（门头/雨棚/护栏/灯笼/台阶…）按材质烘焙合批；traffic/pedestrians 是 InstancedMesh 不受影响
  g.userData.batchStats = batchStaticMeshes(g);
  return { group: g, traffic, pedestrians };
}

/** 「本溪枫叶季」灯箱贴图：暗红渐变底 + 手绘五角枫叶 + 白字 */
function createMapleLightboxTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#3a0d0d');
  grad.addColorStop(0.5, '#7c1d1d');
  grad.addColorStop(1, '#451a03');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 484);
  // 手绘枫叶（五裂）
  ctx.fillStyle = '#e11d2e';
  ctx.beginPath();
  const leaf = (cx: number, cy: number, r: number) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const tipX = cx + Math.cos(a) * r;
      const tipY = cy + Math.sin(a) * r;
      const midA = a + Math.PI / 5;
      const mx = cx + Math.cos(midA) * r * 0.42;
      const my = cy + Math.sin(midA) * r * 0.42;
      if (i === 0) ctx.moveTo(tipX, tipY);
      else ctx.lineTo(tipX, tipY);
      ctx.quadraticCurveTo(mx, my, cx, cy);
    }
    ctx.closePath();
  };
  leaf(128, 180, 92);
  ctx.fill();
  ctx.fillStyle = '#ffd7d7';
  ctx.font = 'bold 40px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('本溪枫叶季', 128, 356);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 24px "Microsoft YaHei", sans-serif';
  ctx.fillText('太子城 · 秋', 128, 414);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
