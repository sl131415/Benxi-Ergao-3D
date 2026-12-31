import * as THREE from 'three';
import { createNameTagSprite, createSignTexture, toonMat } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';
import { createPooledLight } from '../render/lightPool';
import { batchStaticMeshes } from '../render/staticBatcher';

/**
 * Exact surface stairwell footprints in campus-local (u, v) coordinates.
 * Shared across ground/track/satellite cutouts so the player sees straight down the steps!
 */
export const UNDERGROUND_ENTRANCES = {
  // 南口：校外楼梯（西移 + 伸出西南围墙外，入口在 v=126 校墙外一侧）
  canteen: { minU: 0.5, maxU: 8.5, minV: 114.0, maxV: 126.0 },
  // 北口：艺术中心（按实拍标注南移到跑道北段，入口朝南 v=42）
  art: { minU: 12.0, maxU: 20.0, minV: 30.0, maxV: 42.0 },
} as const;

function createArtPaintingTexture(idx: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const ctx = c.getContext('2d')!;
  const themes = [
    ['#fef3c7', '#b91c1c', '本溪红枫'],
    ['#e0f2fe', '#1d4ed8', '太子河暮色'],
    ['#dcfce7', '#15803d', '校园林荫'],
    ['#f3e8ff', '#6b21a8', '素描石膏像'],
    ['#ffedd5', '#c2410c', '秋日水彩'],
    ['#f1f5f9', '#334155', '构图习作'],
    ['#fee2e2', '#991b1b', '崇德尚美'],
    ['#dbeafe', '#1e3a8a', '开智养正'],
  ];
  const [bg, accent, title] = themes[idx % themes.length];
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.78;
  if (idx < 6) {
    ctx.beginPath(); ctx.arc(128, 130, 68, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.globalAlpha = 0.25;
    ctx.fillRect(30, 195, 196, 90);
  } else {
    ctx.globalAlpha = 1;
    ctx.font = 'bold 46px "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(title, 128, 155);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 306);
  ctx.fillStyle = '#1e293b'; ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 128, 294);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMenuSignTexture(num: string, name: string, price: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 152);
  ctx.fillStyle = '#fef08a'; ctx.font = 'bold 42px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left'; ctx.fillText(`${num}窗口`, 24, 56);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 46px "Microsoft YaHei", sans-serif';
  ctx.fillText(name, 24, 118);
  ctx.fillStyle = '#fde68a'; ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right'; ctx.fillText(price, 488, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTileFloorTexture(base: string, line: string, tiles = 8): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  const step = 512 / tiles;
  ctx.strokeStyle = line;
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

/** 钢化玻璃篮板贴图：半透明白玻 + 红色框线与中心小方框 */
function createBackboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = 'rgba(248,250,252,0.88)';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 9;
  ctx.strokeRect(8, 22, 112, 168);
  ctx.lineWidth = 5;
  ctx.strokeRect(42, 96, 44, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** LED 电子记分牌贴图：深底 + 红黄发光数字 */
function createScoreboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0b0f19';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#450a0a';
  ctx.fillRect(10, 10, 1004, 236);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(14, 14, 996, 228);
  const text = '高三(13)班  68 : 66  高三(5)班';
  ctx.font = 'bold 72px "Consolas", "Microsoft YaHei", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#fbbf24';
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#fde047';
  ctx.fillText(text, 512, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  // 地下封闭空间墙面不接收太阳阴影（杜绝地上教学楼巨型黑影穿透地面印在地下墙上）
  m.receiveShadow = false;
  g.add(m);
  if (solid) {
    physics.addBoxCollider(cx, cz, w, d, cy - h / 2, cy + h / 2);
  }
  return m;
}

function buildVisualSteps(
  g: THREE.Group,
  minU: number,
  maxU: number,
  minV: number,
  maxV: number,
  axis: 'u' | 'v',
  yStart: number,
  yEnd: number,
  steps: number,
  mat: THREE.Material,
  stripMat?: THREE.Material
) {
  const len = axis === 'u' ? maxU - minU : maxV - minV;
  const width = axis === 'u' ? maxV - minV : maxU - minU;
  const stepRun = len / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const y = yStart + (yEnd - yStart) * t;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'u' ? stepRun + 0.06 : width, 0.28, axis === 'u' ? width : stepRun + 0.06),
      mat
    );
    if (axis === 'u') mesh.position.set(minU + stepRun * (i + 0.5), y - 0.14, (minV + maxV) / 2);
    else mesh.position.set((minU + maxU) / 2, y - 0.14, minV + stepRun * (i + 0.5));
    mesh.receiveShadow = true;
    g.add(mesh);
    if (stripMat && i % 2 === 0) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(axis === 'u' ? 0.08 : width - 0.3, 0.03, axis === 'u' ? width - 0.3 : 0.08),
        stripMat
      );
      strip.position.set(mesh.position.x, y + 0.01, mesh.position.z);
      g.add(strip);
    }
  }
}

/**
 * 地下世界 V2 —— 真·大两层（入口按实拍标注重定位）：
 * - 南口（校外楼梯）：u0.5..8.5 × v114..126，入口伸到校墙外 v=126 一侧 → B2 食堂+体育中心 (-8m)
 * - 北口（艺术中心）：u12..20 × v30..42，入口朝南（跑道北段）→ B1 艺术中心 (-4m)
 * - B1 艺术中心：u0..74 × v0..66，层高 3.85m（画廊 / 素描画室 / 钢琴厅 / 更衣区）
 * - B2 食堂+体育中心：u0..88 × v70..134，层高 8m（西侧学生食堂 + 东侧室内篮球馆 / 乒乓区 / 器材更衣室）
 * - 内部大楼梯：u40..50 × v66..70 连接 B1 ↔ B2
 */
export function buildUndergroundWorld(campusGroup: THREE.Group, physics: WalkPhysics) {
  const g = new THREE.Group();
  g.name = 'underground_b1_b2';

  const B1_Y = -4.0;
  const B2_Y = -8.0;
  const B1_WALL_H = 3.85;
  const B2_WALL_H = 8.0;

  const artWallMat = toonMat('#f2ede1');
  const artFloorMat = toonMat('#ffffff', { map: createTileFloorTexture('#be976e', '#8e6c49', 8) });
  const canteenWallMat = toonMat('#f4f6f8');
  const canteenFloorMat = toonMat('#ffffff', { map: createTileFloorTexture('#cbd5e1', '#94a3b8', 8) });
  const gymFloorMat = toonMat('#ffffff', { map: createGymCourtTexture() });
  const ceilingMat = toonMat('#cbd5e1');
  const stairMat = toonMat('#94a3b8');
  const noseStripMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  const railMat = toonMat('#334155');
  const steelMat = toonMat('#d1d5db');

  // === 1. 南口（校外楼梯）→ B2 食堂 (-8m)：入口朝南，伸到校墙外 v=126 ===
  const ce = UNDERGROUND_ENTRANCES.canteen;
  physics.addGroundHole(ce.minU - 0.4, ce.maxU + 0.4, ce.minV - 0.2, ce.maxV + 0.2);

  const cWell = buildEntranceWell({ x: 4.5, z: 120.0, rotY: Math.PI, width: 8.0, depth: 12.0, steps: 11 });
  g.add(cWell);
  const cSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.5),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -2F 食堂·篮球馆', '校门外步梯 · 通 -1F 艺术中心', '#7f1d1d', '#fde68a', '#fbbf24') })
  );
  cSign.position.set(4.5, 3.6, 126.35);
  g.add(cSign);
  const cSignBack = cSign.clone();
  cSignBack.position.z = 113.65;
  cSignBack.rotation.y = Math.PI;
  g.add(cSignBack);
  const cEntryLight = createPooledLight('#ffe4c4', 8.0, 18, 1.4);
  cEntryLight.position.set(4.5, 2.4, 122.0);
  g.add(cEntryLight);

  physics.addRamp(ce.minU, ce.maxU, ce.minV, ce.maxV, 'v', B2_Y, 0.16);
  buildVisualSteps(g, ce.minU, ce.maxU, ce.minV, ce.maxV, 'v', B2_Y, 0.16, 26, stairMat, noseStripMat);
  addWall(g, physics, 0.2, -3.9, 120.0, 0.45, 8.2, 12.0, canteenWallMat, true);
  addWall(g, physics, 8.8, -3.9, 120.0, 0.45, 8.2, 12.0, canteenWallMat, true);
  const cTag = createNameTagSprite('↓ 地下食堂 (-2F)', '校门外步梯 · 通篮球馆', '#ef4444');
  cTag.position.set(4.5, 5.2, 120.0);
  cTag.scale.set(6.8, 1.4, 1);
  g.add(cTag);

  // === 2. 北口（艺术中心）→ B1 (-4m)：入口朝南，位于跑道北段 ===
  const ae = UNDERGROUND_ENTRANCES.art;
  // 洞的 v 上界与斜坡终点平齐（42.0），避免坡顶外沿多出 0.2m 无表面缝隙导致跌落回 B1 地面
  physics.addGroundHole(ae.minU - 0.4, ae.maxU + 0.4, ae.minV - 0.2, ae.maxV + 0.0);

  const aWell = buildEntranceWell({ x: 16.0, z: 36.0, rotY: Math.PI, width: 8.0, depth: 12.0, steps: 11 });
  g.add(aWell);
  const aSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 1.5),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -1F 艺术中心', '以美育美 · 通 -2F 食堂', '#1e3a8a', '#fef08a', '#38bdf8') })
  );
  aSign.position.set(16.0, 3.6, 42.35);
  g.add(aSign);
  const aSignBack = aSign.clone();
  aSignBack.position.z = 29.65;
  aSignBack.rotation.y = Math.PI;
  g.add(aSignBack);
  const aEntryLight = createPooledLight('#dbeafe', 7.5, 18, 1.4);
  aEntryLight.position.set(16.0, 2.4, 39.0);
  g.add(aEntryLight);

  physics.addRamp(ae.minU, ae.maxU, ae.minV, ae.maxV, 'v', B1_Y, 0.16);
  buildVisualSteps(g, ae.minU, ae.maxU, ae.minV, ae.maxV, 'v', B1_Y, 0.16, 16, stairMat, noseStripMat);
  addWall(g, physics, 11.7, -1.9, 36.0, 0.45, 4.3, 12.0, artWallMat, true);
  addWall(g, physics, 20.3, -1.9, 36.0, 0.45, 4.3, 12.0, artWallMat, true);
  const aTag = createNameTagSprite('↓ 艺术中心 (-1F)', '从跑道北段步入 · 通食堂', '#38bdf8');
  aTag.position.set(16.0, 5.2, 36.0);
  aTag.scale.set(6.8, 1.4, 1);
  g.add(aTag);

  // === 3. B1 艺术中心（u0..74 × v0..66, y=-4m）===
  const artFloor = new THREE.Mesh(new THREE.BoxGeometry(74, 0.25, 66), artFloorMat);
  artFloor.position.set(37, B1_Y - 0.12, 33);
  artFloor.receiveShadow = false;
  g.add(artFloor);
  physics.addFlatSurface(0, 74, 0, 66, B1_Y);

  // B1 天花板：北口井位（u12..20 × v30..42）留真实开洞（四块拼接）
  {
    const ceilY = B1_Y + B1_WALL_H;
    const ceilBox = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), ceilingMat);
      m.position.set(x, ceilY, z);
      g.add(m);
    };
    ceilBox(74, 30, 37, 15);
    ceilBox(74, 24, 37, 54);
    ceilBox(12, 12, 6, 36);
    ceilBox(54, 12, 47, 36);
  }

  // B1 外墙：北/西/东满铺；南墙在内部楼梯口 u40..50 留 10m 开口
  addWall(g, physics, 37, B1_Y + B1_WALL_H / 2, 0, 74, B1_WALL_H, 0.4, artWallMat, true);
  addWall(g, physics, 0, B1_Y + B1_WALL_H / 2, 33, 0.4, B1_WALL_H, 66, artWallMat, true);
  addWall(g, physics, 74, B1_Y + B1_WALL_H / 2, 33, 0.4, B1_WALL_H, 66, artWallMat, true);
  addWall(g, physics, 20, B1_Y + B1_WALL_H / 2, 66, 40, B1_WALL_H, 0.4, artWallMat, true);
  addWall(g, physics, 62, B1_Y + B1_WALL_H / 2, 66, 24, B1_WALL_H, 0.4, artWallMat, true);

  // 画廊：北墙 8 幅 + 东墙 4 幅
  for (let i = 0; i < 8; i++) {
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 3.1),
      toonMat('#ffffff', { map: createArtPaintingTexture(i) })
    );
    paint.position.set(9 + i * 7.4, B1_Y + 2.0, 0.36);
    g.add(paint);
  }
  for (let i = 0; i < 4; i++) {
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 3.1),
      toonMat('#ffffff', { map: createArtPaintingTexture(8 + i) })
    );
    paint.rotation.y = -Math.PI / 2;
    paint.position.set(73.64, B1_Y + 2.0, 14 + i * 14);
    g.add(paint);
  }

  // 素描画室：12 个木制三角画架环绕白色石膏静物台
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), toonMat('#f8fafc'));
  plinth.position.set(30, B1_Y + 0.45, 46);
  g.add(plinth);
  const bust = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 10), toonMat('#e2e8f0'));
  bust.position.set(30, B1_Y + 1.38, 46);
  g.add(bust);

  const woodMat = toonMat('#925b32');
  const canvasMat = toonMat('#fafaf5');
  const sketchMat = new THREE.MeshStandardMaterial({ map: createSketchTexture(), roughness: 0.85, metalness: 0.0 });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const ex = 30 + Math.cos(ang) * 6.8;
    const ez = 46 + Math.sin(ang) * 6.2;
    const easel = new THREE.Group();
    easel.position.set(ex, B1_Y, ez);
    easel.lookAt(30, B1_Y, 46);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.06), canvasMat);
    frame.position.set(0, 1.32, 0);
    frame.rotation.x = -0.18;
    easel.add(frame);
    const sketch = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * 0.86, 1.05 * 0.86), sketchMat);
    sketch.position.set(0, 0, 0.032);
    frame.add(sketch);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), woodMat);
    leg.position.set(-0.32, 0.39, -0.07);
    easel.add(leg);
    const leg2 = leg.clone(); leg2.position.x = 0.32; easel.add(leg2);
    g.add(easel);
  }

  // 音乐角（东侧）：黑色三角钢琴 + 落地镜
  const pianoMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.32, metalness: 0.28 });
  const pianoLidMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.2, metalness: 0.28 });
  const pianoKeyMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.55, metalness: 0.0 });
  const pianoBlackKeyMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.5, metalness: 0.1 });
  const pianoSheetMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.85, metalness: 0.0 });
  const piano = new THREE.Group();
  piano.position.set(62, B1_Y, 28);
  const pianoBody = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 1.45), pianoMat);
  pianoBody.position.set(0, 0.78, 0);
  piano.add(pianoBody);
  const pianoLidPivot = new THREE.Group();
  pianoLidPivot.position.set(0, 0.93, -0.725);
  const pianoLid = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 1.45), pianoLidMat);
  pianoLid.position.set(0, 0, 0.725);
  pianoLidPivot.add(pianoLid);
  pianoLidPivot.rotation.x = -0.85;
  piano.add(pianoLidPivot);
  [[-0.72, -0.62], [0.72, -0.62], [0.0, 0.62]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 8), pianoMat);
    leg.position.set(lx, 0.39, lz);
    piano.add(leg);
  });
  const pianoKeys = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.24), pianoKeyMat);
  pianoKeys.position.set(0, 0.8, 0.8);
  piano.add(pianoKeys);
  for (let k = 0; k < 9; k++) {
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.13), pianoBlackKeyMat);
    bk.position.set(-0.68 + k * 0.17, 0.845, 0.78);
    piano.add(bk);
  }
  const pianoStand = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.03), pianoSheetMat);
  pianoStand.position.set(0, 1.1, 0.12);
  pianoStand.rotation.x = -0.35;
  piano.add(pianoStand);
  const pianoBench = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 0.36), pianoMat);
  pianoBench.position.set(0, 0.46, 1.35);
  piano.add(pianoBench);
  [[-0.3, -0.13], [0.3, -0.13], [-0.3, 0.13], [0.3, 0.13]].forEach(([bx, bz]) => {
    const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), pianoMat);
    bl.position.set(bx, 0.21, 1.35 + bz);
    piano.add(bl);
  });
  g.add(piano);
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.5),
    new THREE.MeshStandardMaterial({ color: '#dbeafe', metalness: 0.85, roughness: 0.15 })
  );
  mirror.position.set(62, B1_Y + 1.5, 0.36);
  g.add(mirror);

  // 暖色博物馆射灯 + 结构柱
  [[22, 30], [48, 30], [22, 52], [48, 52]].forEach(([lx, lz]) => {
    const pl = createPooledLight('#ffe8c8', 6.5, 24, 1.4);
    pl.position.set(lx, B1_Y + 3.4, lz);
    g.add(pl);
  });
  [[22, 26], [48, 26], [22, 52], [48, 52]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, B1_WALL_H, 0.55), toonMat('#c4b5a0'));
    col.position.set(px, B1_Y + B1_WALL_H / 2, pz); g.add(col);
  });

  // === 4. 内部大楼梯：B1 艺术中心 (-4m) ↔ B2 食堂 (-8m)，u40..50 × v66..70 ===
  physics.addRamp(40.0, 50.0, 66.0, 70.0, 'v', B1_Y, B2_Y);
  buildVisualSteps(g, 40.0, 50.0, 66.0, 70.0, 'v', B1_Y, B2_Y, 16, stairMat, noseStripMat);
  addWall(g, physics, 39.7, -5.8, 68.0, 0.4, 5.2, 4.6, artWallMat, true);
  addWall(g, physics, 50.3, -5.8, 68.0, 0.4, 5.2, 4.6, artWallMat, true);
  const connCeil = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.25, 4.6), ceilingMat);
  connCeil.position.set(45.0, -0.15, 68.0);
  g.add(connCeil);
  [40.2, 49.8].forEach((rx) => {
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 4.2), toonMat('#e2e8f0'));
    hr.position.set(rx, -4.9, 68.0);
    hr.rotation.x = Math.atan2(4.0, 4.0);
    g.add(hr);
  });
  const connLight1 = createPooledLight('#ffe8b6', 6.0, 16, 1.4);
  connLight1.position.set(45.0, -2.6, 67.2);
  g.add(connLight1);
  const connLight2 = createPooledLight('#ffe8b6', 6.0, 16, 1.4);
  connLight2.position.set(45.0, -5.4, 68.8);
  g.add(connLight2);
  const connSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.4),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ -2F 食堂·篮球馆', '↑ -1F 艺术中心', '#0f172a', '#fde047', '#38bdf8') })
  );
  connSign.position.set(45.0, B1_Y + 2.9, 66.2);
  connSign.rotation.y = Math.PI;
  g.add(connSign);
  const connSignB = connSign.clone();
  connSignB.position.set(45.0, B2_Y + 3.4, 69.8);
  connSignB.rotation.y = 0;
  g.add(connSignB);

  // === 5. B2 食堂+体育中心（u0..88 × v70..134, y=-8m, 层高 8m）===
  const canFloor = new THREE.Mesh(new THREE.BoxGeometry(88, 0.25, 64), canteenFloorMat);
  canFloor.position.set(44, B2_Y - 0.12, 102);
  canFloor.receiveShadow = false;
  g.add(canFloor);
  physics.addFlatSurface(0, 88, 70, 134, B2_Y);

  // B2 天花板：南口井位（u0.5..8.5 × v114..126）留真实开洞（四块拼接，层高 8m）
  {
    const ceilY = B2_Y + B2_WALL_H;
    const ceilBox = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), ceilingMat);
      m.position.set(x, ceilY, z);
      g.add(m);
    };
    ceilBox(88, 44, 44, 92);
    ceilBox(88, 8, 44, 130);
    ceilBox(0.5, 12, 0.25, 120);
    ceilBox(79.5, 12, 48.25, 120);
  }

  // B2 外墙：北墙在楼梯口 u40..50 留开口；南墙在南口 u0.5..8.5 留开口；东西满铺
  addWall(g, physics, 20, B2_Y + B2_WALL_H / 2, 70, 40, B2_WALL_H, 0.4, canteenWallMat, true);
  addWall(g, physics, 69, B2_Y + B2_WALL_H / 2, 70, 38, B2_WALL_H, 0.4, canteenWallMat, true);
  addWall(g, physics, 88, B2_Y + B2_WALL_H / 2, 102, 0.4, B2_WALL_H, 64, canteenWallMat, true);
  addWall(g, physics, 0, B2_Y + B2_WALL_H / 2, 102, 0.4, B2_WALL_H, 64, canteenWallMat, true);
  addWall(g, physics, 0.25, B2_Y + B2_WALL_H / 2, 134, 0.5, B2_WALL_H, 0.4, canteenWallMat, true);
  addWall(g, physics, 48.25, B2_Y + B2_WALL_H / 2, 134, 79.5, B2_WALL_H, 0.4, canteenWallMat, true);

  // —— 5a. 学生食堂（西区 u0..44）：北墙 6 窗 + 不锈钢台面 + 发光菜单 ——
  const windows = [
    ['1号', '东北家常菜', '¥10-14', '#991b1b'],
    ['2号', '麻辣烫 / 酸辣粉', '¥12-16', '#b45309'],
    ['3号', '黄焖鸡 / 盖浇饭', '¥13-15', '#1d4ed8'],
    ['4号', '手工面 / 水饺', '¥8-12', '#15803d'],
    ['5号', '经济套餐', '¥9', '#0369a1'],
    ['6号', '豆浆 / 炸串小吃', '¥3-8', '#7c2d12'],
  ];
  const counter = new THREE.Mesh(new THREE.BoxGeometry(30.4, 1.0, 0.8), steelMat);
  counter.position.set(22.5, B2_Y + 0.5, 70.9);
  g.add(counter);
  const sneezeGlassMat = toonMat('#e0f2fe', { transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  const sneezeGlass = new THREE.Mesh(new THREE.BoxGeometry(30.4, 0.9, 0.08), sneezeGlassMat);
  sneezeGlass.position.set(22.5, B2_Y + 1.45, 71.4);
  g.add(sneezeGlass);

  windows.forEach(([num, name, price, col], idx) => {
    const mx = 10.0 + idx * 5.0;
    const menu = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.55),
      new THREE.MeshBasicMaterial({ map: createMenuSignTexture(num, name, price, col) })
    );
    menu.position.set(mx, B2_Y + 2.8, 70.46);
    g.add(menu);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, B2_WALL_H - 1.0, 0.18), railMat);
    pillar.position.set(mx + 2.5, B2_Y + 3.2, 70.5);
    g.add(pillar);
  });

  // 24 组（4×6）蓝白高中食堂桌椅 InstancedMesh
  const tableTopGeo = new THREE.BoxGeometry(2.0, 0.1, 1.0);
  const benchGeo = new THREE.BoxGeometry(2.0, 0.08, 0.34);
  const legGeo = new THREE.BoxGeometry(0.12, 0.72, 1.6);
  const topInst = new THREE.InstancedMesh(tableTopGeo, toonMat('#f8fafc'), 24);
  const benchInst = new THREE.InstancedMesh(benchGeo, toonMat('#2563eb'), 48);
  const legInst = new THREE.InstancedMesh(legGeo, steelMat, 48);

  const dummy = new THREE.Object3D();
  let ti = 0; let bi = 0; let li = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      const tx = 11.0 + c * 7.5;
      const tz = 77.0 + r * 5.6;
      dummy.position.set(tx, B2_Y + 0.78, tz);
      dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      topInst.setMatrixAt(ti++, dummy.matrix);

      [-0.72, 0.72].forEach((bz) => {
        dummy.position.set(tx, B2_Y + 0.44, tz + bz);
        dummy.updateMatrix();
        benchInst.setMatrixAt(bi++, dummy.matrix);
      });
      [-0.75, 0.75].forEach((lx) => {
        dummy.position.set(tx + lx, B2_Y + 0.38, tz);
        dummy.updateMatrix();
        legInst.setMatrixAt(li++, dummy.matrix);
      });
    }
  }
  topInst.instanceMatrix.needsUpdate = true;
  benchInst.instanceMatrix.needsUpdate = true;
  legInst.instanceMatrix.needsUpdate = true;
  g.add(topInst, benchInst, legInst);

  // 食堂吊灯 + 结构柱 + 窗口暖光
  [[14, 80], [30, 80], [14, 96], [30, 96]].forEach(([lx, lz]) => {
    const pl = createPooledLight('#fff3db', 6.5, 26, 1.4);
    pl.position.set(lx, B2_Y + 6.8, lz);
    g.add(pl);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, B2_WALL_H, 0.6), toonMat('#64748b'));
    col.position.set(lx + 3, B2_Y + B2_WALL_H / 2, lz); g.add(col);
  });
  [80, 96].forEach((lz) => {
    const wl = createPooledLight('#ffdfb0', 5.5, 20, 1.4);
    wl.position.set(5.0, B2_Y + 6.4, lz);
    g.add(wl);
  });

  // —— 5b. 食堂远端打饭窗口岛台（6 窗，面向就餐区）——
  const svcBaseY = B2_Y;
  const svcCeilY = B2_Y + B2_WALL_H;
  const svcZ = 110.5;
  const svcSteelMat = new THREE.MeshStandardMaterial({ color: 0xb9c2c8, metalness: 0.65, roughness: 0.32 });
  const svcStripMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffc978, emissiveIntensity: 1.4 });
  const svcGlassMat = new THREE.MeshStandardMaterial({ color: 0xd2e8f4, transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.1 });
  const svcBoardMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ec, emissive: 0xfff0d0, emissiveIntensity: 0.35 });
  const svcTrayMats = [0xd98b3a, 0xc85a3a, 0x7fae4a, 0xe8d9a8].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 })
  );
  const svcShadeMat = new THREE.MeshStandardMaterial({ color: 0xfff6e2, emissive: 0xffd08a, emissiveIntensity: 1.6 });

  for (let i = 0; i < 6; i++) {
    const sx = 27.0 + i * 3.2;
    const svcCounter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.7), svcSteelMat);
    svcCounter.position.set(sx, svcBaseY + 0.45, svcZ);
    svcCounter.castShadow = true;
    svcCounter.receiveShadow = false;
    g.add(svcCounter);

    const svcStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.06), svcStripMat);
    svcStrip.position.set(sx, svcBaseY + 0.92, svcZ - 0.36);
    g.add(svcStrip);

    const svcGlass = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.04), svcGlassMat);
    svcGlass.position.set(sx, svcBaseY + 1.18, svcZ - 0.18);
    g.add(svcGlass);

    for (let t = 0; t < 4; t++) {
      const svcTray = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.42), svcTrayMats[t % svcTrayMats.length]);
      svcTray.position.set(sx - 0.9 + t * 0.6, svcBaseY + 0.94, svcZ);
      svcTray.castShadow = true;
      g.add(svcTray);
    }

    const svcBoard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, 0.05), svcBoardMat);
    svcBoard.position.set(sx, svcBaseY + 1.62, svcZ - 0.18);
    g.add(svcBoard);

    const svcShade = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 0.28, 12), svcShadeMat);
    svcShade.position.set(sx, svcCeilY - 1.0, svcZ - 3.2);
    g.add(svcShade);
  }

  // —— 5c. 室内篮球馆（东区 u44..88）：标准全场 + 两侧篮架 ——
  const court = new THREE.Mesh(new THREE.PlaneGeometry(28, 15), gymFloorMat);
  court.rotation.x = -Math.PI / 2;
  court.position.set(66, B2_Y + 0.03, 102);
  court.receiveShadow = false;
  g.add(court);

  const backboardTex = createBackboardTexture();
  const createHoop = (hx: number, dir: number) => {
    // 立柱 → 伸臂贴合 → 钢化玻璃篮板（红框线贴图）→ 橙圈紧贴篮板前方 + 白色网格篮网
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 10), toonMat('#e2e8f0'));
    pole.position.set(hx, B2_Y + 1.8, 102);
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), toonMat('#cbd5e1'));
    arm.position.set(hx - dir * 0.55, B2_Y + 3.5, 102);
    g.add(arm);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.8),
      new THREE.MeshBasicMaterial({ map: backboardTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
    );
    board.position.set(hx - dir * 1.05, B2_Y + 3.05, 102);
    board.rotation.y = -dir * Math.PI / 2;
    g.add(board);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.025, 8, 20), toonMat('#ea580c'));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(hx - dir * 1.52, B2_Y + 2.75, 102);
    g.add(rim);
    const net = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.55, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.45, wireframe: true })
    );
    net.position.set(hx - dir * 1.52, B2_Y + 2.42, 102);
    g.add(net);
  };
  createHoop(82.0, 1);
  createHoop(50.0, -1);

  // —— 5c+. 篮球馆精装修（全视觉件零碰撞：墙裙踢脚 / 软包护垫 / 横幅 / 记分牌 / 观众席）——
  const gymSkirtMat = toonMat('#3b4a63');
  const gymBaseMat = toonMat('#c9a06b');
  // 东侧实墙（u=88）1.4m 深蓝灰防撞墙裙 + 0.15m 浅原木踢脚线
  {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.4, 34), gymSkirtMat);
    skirt.position.set(87.75, B2_Y + 0.7, 103);
    g.add(skirt);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 34), gymBaseMat);
    base.position.set(87.75, B2_Y + 0.075, 103);
    g.add(base);
  }
  // 南侧实墙（v=134）墙裙 + 踢脚线
  {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(44, 1.4, 0.09), gymSkirtMat);
    skirt.position.set(66, B2_Y + 0.7, 133.9);
    g.add(skirt);
    const base = new THREE.Mesh(new THREE.BoxGeometry(44, 0.15, 0.1), gymBaseMat);
    base.position.set(66, B2_Y + 0.075, 133.9);
    g.add(base);
  }
  // 篮架正后方深蓝色防撞软包护垫（东侧贴实墙 / 西侧移动式软包墙带立柱，西侧无实墙为开放式空间）
  const padMat = toonMat('#1e3a8a');
  const padTrimMat = toonMat('#152a63');
  const makePad = (px: number, faceDir: number, freestanding: boolean) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.0, 7.0), padMat);
    pad.position.set(px, B2_Y + 2.4, 102);
    g.add(pad);
    for (let i = -2; i <= 2; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.8, 0.4), padTrimMat);
      stripe.position.set(px - faceDir * 0.07, B2_Y + 2.4, 102 + i * 1.2);
      g.add(stripe);
    }
    if (freestanding) {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 0.14), toonMat('#64748b'));
        post.position.set(px - 0.3, B2_Y + 1.6, 102 + s * 3.0);
        g.add(post);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.75), toonMat('#475569'));
        foot.position.set(px - 0.36, B2_Y + 0.06, 102 + s * 3.0);
        g.add(foot);
      }
    }
  };
  makePad(87.72, 1, false);
  makePad(44.28, -1, true);

  // 东/西高墙横幅：红底金字「崇德尚美 · 开智养正」/ 深蓝白字「挥洒汗水 · 青春二高」（天棚吊杆悬挂）
  const bannerW = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 2.3),
    new THREE.MeshBasicMaterial({ map: createSignTexture('崇德尚美 · 开智养正', '崇德 · 尚美 · 开智 · 养正', '#991b1b', '#fde047', '#f59e0b') })
  );
  bannerW.position.set(44.55, B2_Y + 4.9, 101);
  bannerW.rotation.y = Math.PI / 2;
  g.add(bannerW);
  const bannerE = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 2.3),
    new THREE.MeshBasicMaterial({ map: createSignTexture('挥洒汗水 · 青春二高', '友谊第一 · 比赛第二', '#1e3a8a', '#f8fafc', '#38bdf8') })
  );
  bannerE.position.set(87.45, B2_Y + 4.9, 101);
  bannerE.rotation.y = -Math.PI / 2;
  g.add(bannerE);
  for (const bx of [44.55, 87.45]) {
    for (const s of [-4.2, 4.2]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), toonMat('#64748b'));
      rod.position.set(bx, B2_Y + 7.2, 101 + s);
      g.add(rod);
    }
  }

  // 北墙高处 LED 电子记分牌（深色边框 + 吊杆，微发光红黄数字）
  const scoreFrame = new THREE.Mesh(new THREE.BoxGeometry(8.9, 2.4, 0.18), toonMat('#111827'));
  scoreFrame.position.set(66, B2_Y + 5.4, 86.16);
  g.add(scoreFrame);
  const scorePanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 2.1),
    new THREE.MeshBasicMaterial({ map: createScoreboardTexture() })
  );
  scorePanel.position.set(66, B2_Y + 5.4, 86.27);
  g.add(scorePanel);
  for (const sx2 of [62, 70]) {
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), toonMat('#64748b'));
    hanger.position.set(sx2, B2_Y + 7.15, 86.16);
    g.add(hanger);
  }

  // 球场南侧两排阶梯式原木观众长椅（自由站立看台，不占球场与通道）
  const benchWoodMat = toonMat('#b07d4f');
  const benchFrameMat = toonMat('#334155');
  [[112.8, 0.32], [115.3, 0.72]].forEach(([bz2, topY]) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(22, 0.12, 0.6), benchWoodMat);
    seat.position.set(65, B2_Y + topY + 0.06, bz2);
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 0.1), benchWoodMat);
    back.position.set(65, B2_Y + topY + 0.45, bz2 + 0.3);
    g.add(back);
    for (let f = -1; f <= 1; f++) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, topY + 0.12, 0.7), benchFrameMat);
      frame.position.set(65 + f * 9.5, B2_Y + (topY + 0.12) / 2, bz2);
      g.add(frame);
    }
  });

  // 乒乓区：4 张球台
  const tableTopMat = toonMat('#1d4ed8');
  const tableLegMat = toonMat('#94a3b8');
  const netMat = toonMat('#f1f5f9');
  [[47.5, 78], [47.5, 85], [51.0, 78], [51.0, 85]].forEach(([px, pz]) => {
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.08, 1.525), tableTopMat);
    tTop.position.set(px, B2_Y + 0.76, pz);
    g.add(tTop);
    const tNet = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.15, 0.03), netMat);
    tNet.position.set(px, B2_Y + 0.87, pz);
    g.add(tNet);
    [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]].forEach(([ox, oz]) => {
      const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), tableLegMat);
      tLeg.position.set(px + ox, B2_Y + 0.36, pz + oz);
      g.add(tLeg);
    });
  });

  // 器材室 · 更衣室（东北角 u76..88 × v70..80，双开门洞）
  const roomMat = toonMat('#dbe3ea');
  addWall(g, physics, 76, B2_Y + 1.6, 73.25, 0.35, 3.2, 6.5, roomMat, true);
  addWall(g, physics, 76, B2_Y + 1.6, 79.25, 0.35, 3.2, 1.5, roomMat, true);
  addWall(g, physics, 79, B2_Y + 1.6, 80, 6.0, 3.2, 0.35, roomMat, true);
  addWall(g, physics, 86, B2_Y + 1.6, 80, 4.0, 3.2, 0.35, roomMat, true);
  const roomSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.0),
    new THREE.MeshBasicMaterial({ map: createSignTexture('器材室 · 更衣室', '更衣请走南侧门', '#0f766e', '#fef08a', '#38bdf8') })
  );
  roomSign.rotation.y = -Math.PI / 2;
  roomSign.position.set(76.12, B2_Y + 2.4, 75);
  g.add(roomSign);
  const rackMat = toonMat('#64748b');
  for (let ri = 0; ri < 8; ri++) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 0.5), rackMat);
    rack.position.set(77.6 + (ri % 4) * 2.6, B2_Y + 1.1, 71.6 + Math.floor(ri / 4) * 2.8);
    g.add(rack);
  }
  const roomLight = createPooledLight('#fff3db', 5.5, 16, 1.4);
  roomLight.position.set(82, B2_Y + 6.6, 75);
  g.add(roomLight);

  // 体育馆高区吊灯
  [[58, 96], [74, 96], [58, 114], [74, 114]].forEach(([lx, lz]) => {
    const pl = createPooledLight('#fff3db', 6.5, 30, 1.4);
    pl.position.set(lx, B2_Y + 6.8, lz);
    g.add(pl);
  });

  // 篮球馆天花板：东西向 4 道浅灰钢桁架（上弦/下弦/腹杆）+ 食堂保留 2 道平梁
  const trussChordMat = toonMat('#b8c0cc');
  const trussWebMat = toonMat('#94a3b8');
  const webInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.46, 0.12), trussWebMat, 56);
  const trussDummy = new THREE.Object3D();
  let wi = 0;
  [90, 98, 106, 114].forEach((tz) => {
    const topChord = new THREE.Mesh(new THREE.BoxGeometry(44, 0.16, 0.22), trussChordMat);
    topChord.position.set(66, B2_Y + 7.68, tz); g.add(topChord);
    const botChord = new THREE.Mesh(new THREE.BoxGeometry(44, 0.14, 0.18), trussChordMat);
    botChord.position.set(66, B2_Y + 7.16, tz); g.add(botChord);
    for (let k = 0; k < 7; k++) {
      const x = 46 + k * 6.6667;
      trussDummy.position.set(x, B2_Y + 7.42, tz);
      trussDummy.rotation.set(0, 0, 0); trussDummy.updateMatrix();
      webInst.setMatrixAt(wi++, trussDummy.matrix);
      trussDummy.position.set(x + 3.333, B2_Y + 7.42, tz);
      trussDummy.rotation.z = 0.72; trussDummy.updateMatrix();
      webInst.setMatrixAt(wi++, trussDummy.matrix);
    }
  });
  webInst.instanceMatrix.needsUpdate = true;
  g.add(webInst);
  [86, 102].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(44, 0.12, 0.24), toonMat('#94a3b8'));
    beam.position.set(22, B2_Y + B2_WALL_H - 0.1, bz); g.add(beam);
  });

  // 工业风 LED 工矿吊灯外壳 5×5 阵列（InstancedMesh 三合一，亮面板 + 双吊线）
  const housingInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.22, 0.55), toonMat('#1e293b'), 25);
  const panelInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshBasicMaterial({ color: '#fff8e0' }), 25);
  panelInst.rotation.x = -Math.PI / 2;
  const wireInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 5), toonMat('#64748b'), 50);
  const lampDummy = new THREE.Object3D();
  let hi = 0; let pi = 0; let wii = 0;
  for (const lx of [50, 58, 66, 74, 82]) {
    for (const lz of [91, 97, 103, 109, 115]) {
      lampDummy.position.set(lx, B2_Y + 7.42, lz); lampDummy.rotation.set(0, 0, 0); lampDummy.updateMatrix();
      housingInst.setMatrixAt(hi++, lampDummy.matrix);
      lampDummy.position.set(lx, B2_Y + 7.3, lz); lampDummy.updateMatrix();
      panelInst.setMatrixAt(pi++, lampDummy.matrix);
      for (const s of [-0.6, 0.6]) {
        lampDummy.position.set(lx + s, B2_Y + 7.68, lz); lampDummy.updateMatrix();
        wireInst.setMatrixAt(wii++, lampDummy.matrix);
      }
    }
  }
  housingInst.instanceMatrix.needsUpdate = true;
  panelInst.instanceMatrix.needsUpdate = true;
  wireInst.instanceMatrix.needsUpdate = true;
  g.add(housingInst, panelInst, wireInst);

  // 分区名牌
  const gymTag = createNameTagSprite('室内篮球馆', '标准全场 · 两侧篮架', '#f97316');
  gymTag.position.set(66, B2_Y + 6.2, 86);
  gymTag.scale.set(7.2, 1.5, 1);
  g.add(gymTag);
  const canTag = createNameTagSprite('学生食堂', '1-6 号窗口 · 经济套餐', '#ef4444');
  canTag.position.set(22, B2_Y + 6.2, 72);
  canTag.scale.set(7.2, 1.5, 1);
  g.add(canTag);
  const artTag = createNameTagSprite('艺术中心 · 画廊', '油画 · 素描 · 钢琴角', '#38bdf8');
  artTag.position.set(37, B1_Y + 2.8, 1.5);
  artTag.scale.set(7.2, 1.5, 1);
  g.add(artTag);

  decorateArtCenter(g, B1_Y, B1_WALL_H);

  // v0.15.5 Phase 1：地下城全部静态装饰合批（整座 B1/B2 仍可一键显隐）；不参与投影
  g.userData.batchStats = batchStaticMeshes(g, { castShadow: false });
  campusGroup.add(g);
  return {
    group: g,
    artCenterSpawn: { u: 22.0, v: 34.0, y: B1_Y },
    canteenSpawn: { u: 34.0, v: 92.0, y: B2_Y },
  };
}

/** 室内篮球馆木地板贴图：橙色木纹 + 白色边线 / 中圈 / 中线 / 罚球区 */
function createGymCourtTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c97a3a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(120, 60, 20, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 64; i++) {
    const y = 8 + i * 8 + Math.sin(i) * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(128, y + 4, 384, y - 4, 512, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 488, 488);
  ctx.beginPath(); ctx.arc(256, 256, 56, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(12, 256); ctx.lineTo(500, 256); ctx.stroke();
  for (const side of [0, 1]) {
    const baseX = side === 0 ? 12 : 500;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(side === 0 ? 12 : 416, 140, 84, 232);
    ctx.beginPath();
    ctx.arc(baseX + dir * 84, 256, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(baseX, 256, 150, side === 0 ? -Math.PI / 2 : Math.PI / 2, side === 0 ? Math.PI / 2 : (3 * Math.PI) / 2, side === 1);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 统一的地下入口井口结构：混凝土井壁 + 可见下行台阶 + 深灰金属护栏 + 半透明玻璃雨棚 + 棚下暖白灯带。
 * 局部坐标：入口开口在 -Z 侧，台阶沿 +Z 推进、沿 -Y 下降。
 */
function buildEntranceWell(opts: {
  x: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  steps: number;
}): THREE.Group {
  const { x, z, rotY, width, depth, steps } = opts;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  // —— 材质一次性创建并复用 ——
  const wallMat = new THREE.MeshStandardMaterial({ color: '#b9b6ae', roughness: 0.9, metalness: 0.0 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#d8d5cc', roughness: 0.85, metalness: 0.0 });
  const stepMat = new THREE.MeshStandardMaterial({ color: '#c9c6bd', roughness: 0.85, metalness: 0.0 });
  const noseMat = new THREE.MeshStandardMaterial({ color: '#e6e3da', roughness: 0.7, metalness: 0.0 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#4a4f55', roughness: 0.4, metalness: 0.6 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.45, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#9fc4d8', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fff8e0', emissive: new THREE.Color('#fff2cc'), emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.0,
  });

  // —— 尺寸常量 ——
  const BASE_Y = 0.16;
  const WALL_H = 0.45;
  const WALL_T = 0.25;
  const CAP_T = 0.08;
  const CAP_OUT = 0.05;
  const STEP_H = 0.15;
  const STEP_RUN = 0.32;
  const STEP_W = width - 0.5;
  const POST_H = 1.05;
  const POST_R = 0.035;
  const POST_GAP = 1.2;
  const COL_H = 2.6;
  const COL_S = 0.12;
  const BEAM_H = 0.14;
  const BEAM_T = 0.1;
  const TILT = (5 * Math.PI) / 180;

  const halfW = width / 2;
  const halfD = depth / 2;
  const wallY = BASE_Y + WALL_H / 2;
  const capY = BASE_Y + WALL_H + CAP_T / 2;
  const railBaseY = BASE_Y + WALL_H + CAP_T;

  const box = (w: number, h: number, d: number, px: number, py: number, pz: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, pz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // 1) 井壁矮墙（入口侧 -Z 留出楼梯开口）+ 压顶
  box(WALL_T, WALL_H, depth, -halfW + WALL_T / 2, wallY, 0, wallMat);
  box(WALL_T, WALL_H, depth, halfW - WALL_T / 2, wallY, 0, wallMat);
  box(width, WALL_H, WALL_T, 0, wallY, halfD - WALL_T / 2, wallMat);
  box(WALL_T, WALL_H, WALL_T, -halfW + WALL_T / 2, wallY, -halfD + WALL_T / 2, wallMat);
  box(WALL_T, WALL_H, WALL_T, halfW - WALL_T / 2, wallY, -halfD + WALL_T / 2, wallMat);
  box(WALL_T + CAP_OUT * 2, CAP_T, depth + CAP_OUT * 2, -halfW + WALL_T / 2, capY, 0, capMat);
  box(WALL_T + CAP_OUT * 2, CAP_T, depth + CAP_OUT * 2, halfW - WALL_T / 2, capY, 0, capMat);
  box(width + CAP_OUT * 2, CAP_T, WALL_T + CAP_OUT * 2, 0, capY, halfD - WALL_T / 2, capMat);
  box(WALL_T + CAP_OUT * 2, CAP_T, WALL_T + CAP_OUT * 2, -halfW + WALL_T / 2, capY, -halfD + WALL_T / 2, capMat);
  box(WALL_T + CAP_OUT * 2, CAP_T, WALL_T + CAP_OUT * 2, halfW - WALL_T / 2, capY, -halfD + WALL_T / 2, capMat);

  // 2) 下沉台阶：每级下降 0.15、进深推进 0.32，踏面前缘加亮条
  const stepZ0 = -halfD + WALL_T + STEP_RUN / 2;
  for (let i = 0; i < steps; i++) {
    const topY = BASE_Y - STEP_H * i;
    const sz = stepZ0 + STEP_RUN * i;
    box(STEP_W, STEP_H, STEP_RUN, 0, topY - STEP_H / 2, sz, stepMat);
    box(STEP_W, 0.04, 0.06, 0, topY + 0.02, sz - STEP_RUN / 2 + 0.03, noseMat);
  }

  // 3) 金属护栏：三边立柱 + 顶部扶手 + 中间横杆（入口侧留空）
  const postGeo = new THREE.CylinderGeometry(POST_R, POST_R, POST_H, 8);
  const addPost = (px: number, pz: number) => {
    const m = new THREE.Mesh(postGeo, railMat);
    m.position.set(px, railBaseY + POST_H / 2, pz);
    m.castShadow = true;
    group.add(m);
  };
  const addBar = (len: number, px: number, py: number, pz: number, alongX: boolean) => {
    box(alongX ? len : 0.06, 0.06, alongX ? 0.06 : len, px, py, pz, railMat);
  };
  const sideX = halfW - WALL_T / 2;
  const backZ = halfD - WALL_T / 2;
  const nSide = Math.max(2, Math.round(depth / POST_GAP) + 1);
  for (let i = 0; i < nSide; i++) {
    const pz = -halfD + (depth * i) / (nSide - 1);
    addPost(-sideX, pz);
    addPost(sideX, pz);
  }
  const nBack = Math.max(2, Math.round(width / POST_GAP) + 1);
  for (let i = 0; i < nBack; i++) {
    addPost(-halfW + (width * i) / (nBack - 1), backZ);
  }
  addBar(depth, -sideX, railBaseY + POST_H, 0, false);
  addBar(depth, sideX, railBaseY + POST_H, 0, false);
  addBar(width, 0, railBaseY + POST_H, backZ, true);
  addBar(depth, -sideX, railBaseY + 0.55, 0, false);
  addBar(depth, sideX, railBaseY + 0.55, 0, false);
  addBar(width, 0, railBaseY + 0.55, backZ, true);

  // 4) 玻璃雨棚：4 根深灰钢立柱 + 顶部一圈钢梁 + 半透明玻璃顶（绕 X 轴倾斜 5° 排水）
  const colX = halfW - 0.1;
  const colZ = halfD - 0.1;
  const colY = BASE_Y + COL_H / 2;
  [[-colX, -colZ], [colX, -colZ], [-colX, colZ], [colX, colZ]].forEach(([cx, cz]) => {
    box(COL_S, COL_H, COL_S, cx, colY, cz, steelMat);
  });
  const beamY = BASE_Y + COL_H + BEAM_H / 2;
  box(width + 0.6, BEAM_H, BEAM_T, 0, beamY, -colZ, steelMat);
  box(width + 0.6, BEAM_H, BEAM_T, 0, beamY, colZ, steelMat);
  box(BEAM_T, BEAM_H, depth + 0.6, -colX, beamY, 0, steelMat);
  box(BEAM_T, BEAM_H, depth + 0.6, colX, beamY, 0, steelMat);
  const glass = box(width + 0.6, 0.05, depth + 0.6, 0, BASE_Y + COL_H + BEAM_H + 0.03, 0, glassMat);
  glass.rotation.x = TILT;
  glass.castShadow = false;

  // 5) 棚下暖白灯带（钢梁下 0.15 处）
  const lampY = BASE_Y + COL_H - 0.15;
  const lampLen = width - 0.6;
  box(lampLen, 0.06, 0.12, 0, lampY, -depth / 4, lampMat);
  box(lampLen, 0.06, 0.12, 0, lampY, depth / 4, lampMat);

  return group;
}

/** 素描画板内容贴图：米白底 + 灰色简化静物（圆 / 三角 / 斜排线） */
function createSketchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#EFE8D8';
  ctx.fillRect(0, 0, 128, 160);
  ctx.strokeStyle = '#6E6E6E';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(44, 62, 25, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(82, 88);
  ctx.lineTo(102, 40);
  ctx.lineTo(118, 88);
  ctx.closePath();
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(16 + i * 6, 132);
    ctx.lineTo(36 + i * 6, 108);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(14, 144);
  ctx.lineTo(114, 144);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 画廊抽象构图贴图：色板限定 0x2E5E4E / 0x7A4E8C / 0xC9A227 / 0x3B6EA5 / 0xE8E2D4 */
function createGalleryAbstractTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const palette = ['#2E5E4E', '#7A4E8C', '#C9A227', '#3B6EA5', '#E8E2D4'];
  ctx.fillStyle = '#E8E2D4';
  ctx.fillRect(0, 0, 256, 320);
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
    const w = 60 + rnd() * 120;
    const h = 50 + rnd() * 130;
    ctx.fillRect(rnd() * (256 - w), rnd() * (320 - h), w, h);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette[seed % palette.length];
  ctx.beginPath();
  ctx.arc(128, 150, 44 + (seed % 3) * 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4A3524';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 308);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** -1F 艺术中心精修层：画廊扩展画作 + 展签 + 天花射灯 + 地毯 + 素描凳与石膏像 */
function decorateArtCenter(g: THREE.Group, B1_Y: number, WALL_H: number) {
  const art_frameMat = new THREE.MeshStandardMaterial({ color: 0x4A3524, roughness: 0.72, metalness: 0.05 });
  const art_labelMat = new THREE.MeshStandardMaterial({ color: 0xF5F3EC, roughness: 0.85, metalness: 0.0 });
  const art_paintW = 2.6;
  const art_paintH = 3.1;
  const art_paintY = B1_Y + 2.0;
  const art_frameT = 0.14;

  const art_addPainting = (x: number, z: number, rotY: number, seed: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, art_paintY, z);
    grp.rotation.y = rotY;
    const art_canvas = new THREE.Mesh(
      new THREE.PlaneGeometry(art_paintW, art_paintH),
      new THREE.MeshStandardMaterial({ map: createGalleryAbstractTexture(seed), roughness: 0.9, metalness: 0.0 })
    );
    grp.add(art_canvas);
    const art_fTop = new THREE.Mesh(new THREE.BoxGeometry(art_paintW + art_frameT * 2, art_frameT, 0.1), art_frameMat);
    art_fTop.position.set(0, art_paintH / 2 + art_frameT / 2, -0.02);
    grp.add(art_fTop);
    const art_fBot = art_fTop.clone();
    art_fBot.position.y = -(art_paintH / 2 + art_frameT / 2);
    grp.add(art_fBot);
    const art_fL = new THREE.Mesh(new THREE.BoxGeometry(art_frameT, art_paintH + art_frameT * 2, 0.1), art_frameMat);
    art_fL.position.set(-(art_paintW / 2 + art_frameT / 2), 0, -0.02);
    grp.add(art_fL);
    const art_fR = art_fL.clone();
    art_fR.position.x = art_paintW / 2 + art_frameT / 2;
    grp.add(art_fR);
    const art_label = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.09, 0.012), art_labelMat);
    art_label.position.set(0, -(art_paintH / 2 + 0.18), 0.02);
    grp.add(art_label);
    g.add(grp);
  };

  // 右墙（东墙）扩展画作，间距 3.2m，避开已有两幅（z=32 / z=46）
  for (let art_i = 0; art_i < 9; art_i++) {
    const art_pz = 26.0 + art_i * 3.2;
    if (Math.abs(art_pz - 32) < 2.2 || Math.abs(art_pz - 46) < 2.2) continue;
    art_addPainting(73.66, art_pz, -Math.PI / 2, 20 + art_i);
  }
  // 后墙（南墙）扩展画作，避开 u=40..50 的 -2F 连通楼梯口
  for (let art_i = 0; art_i < 5; art_i++) {
    art_addPainting(14.5 + art_i * 3.2, 65.68, Math.PI, 40 + art_i);
    art_addPainting(56.0 + art_i * 3.2, 65.68, Math.PI, 50 + art_i);
  }

  // 天花射灯：沿画廊北线每 4m 一个（8 个），仅 2 个实时点光源
  const art_spotBodyMat = new THREE.MeshStandardMaterial({ color: 0x3A3A3A, roughness: 0.5, metalness: 0.4 });
  const art_spotGlowMat = new THREE.MeshStandardMaterial({
    color: 0xFFF3D0, emissive: 0xFFF3D0, emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.0,
  });
  const art_spotY = B1_Y + WALL_H - 0.12;
  for (let art_i = 0; art_i < 8; art_i++) {
    const art_sx = 24 + art_i * 4;
    const art_body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10), art_spotBodyMat);
    art_body.position.set(art_sx, art_spotY, 8.5);
    g.add(art_body);
    const art_glow = new THREE.Mesh(new THREE.CircleGeometry(0.062, 10), art_spotGlowMat);
    art_glow.rotation.x = Math.PI / 2;
    art_glow.position.set(art_sx, art_spotY - 0.075, 8.5);
    g.add(art_glow);
  }
  [30, 48].forEach((art_lx) => {
    const art_pl = createPooledLight(0xFFF0D8, 0.6, 9, 1.6);
    art_pl.position.set(art_lx, B1_Y + WALL_H - 0.5, 8.5);
    g.add(art_pl);
  });

  // 画廊中央深色地毯条带
  const art_carpetMat = new THREE.MeshStandardMaterial({ color: 0x8A6A4A, roughness: 0.9, metalness: 0.0 });
  const art_carpet = new THREE.Mesh(new THREE.BoxGeometry(64, 0.01, 3.2), art_carpetMat);
  art_carpet.position.set(37, B1_Y + 0.005, 26.5);
  art_carpet.receiveShadow = false;
  g.add(art_carpet);

  // 素描区：2 张素描凳
  const art_stoolTopMat = new THREE.MeshStandardMaterial({ color: 0x9A6B3F, roughness: 0.8, metalness: 0.0 });
  const art_stoolLegMat = new THREE.MeshStandardMaterial({ color: 0x6B4A2A, roughness: 0.8, metalness: 0.0 });
  [[20.5, 45.5], [27.5, 38.5]].forEach(([art_sx, art_sz]) => {
    const art_top = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), art_stoolTopMat);
    art_top.position.set(art_sx, B1_Y + 0.45, art_sz);
    g.add(art_top);
    [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]].forEach(([art_ox, art_oz]) => {
      const art_sl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 6), art_stoolLegMat);
      art_sl.position.set(art_sx + art_ox, B1_Y + 0.21, art_sz + art_oz);
      g.add(art_sl);
    });
  });

  // 素描区：石膏像 + 台座
  const art_plasterMat = new THREE.MeshStandardMaterial({ color: 0xF0EDE6, roughness: 0.85, metalness: 0.0 });
  const art_pedestalMat = new THREE.MeshStandardMaterial({ color: 0xE4E0D6, roughness: 0.9, metalness: 0.0 });
  const art_pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), art_pedestalMat);
  art_pedestal.position.set(31, B1_Y + 0.45, 47);
  g.add(art_pedestal);
  const art_bustBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.5, 12), art_plasterMat);
  art_bustBody.position.set(31, B1_Y + 1.15, 47);
  g.add(art_bustBody);
  const art_bustHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), art_plasterMat);
  art_bustHead.position.set(31, B1_Y + 1.56, 47);
  g.add(art_bustHead);
}
