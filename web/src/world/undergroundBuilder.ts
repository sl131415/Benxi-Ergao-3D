import * as THREE from 'three';
import { createNameTagSprite, createSignTexture, toonMat } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';

/**
 * Exact surface stairwell footprints in campus-local (u, v) coordinates.
 * Shared across ground/track/satellite cutouts so the player sees straight down the steps!
 */
export const UNDERGROUND_ENTRANCES = {
  canteen: { minU: 14.0, maxU: 22.0, minV: 112.0, maxV: 122.0 },
  art: { minU: 12.0, maxU: 20.0, minV: 10.0, maxV: 22.0 },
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
  m.receiveShadow = true;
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
 * Connected Underground Campus World under the Taizicheng Sports Field:
 * - Left surface entrance (u=14..22, v=112..124, open from south v=124) -> B2 Student Canteen (y = -8.0m)
 * - Upper-right surface entrance (u=12..20, v=10..22, open from north v=10) -> B1 Art Center (y = -4.0m)
 * - Grand internal underground staircase (u=32..42, v=58..70) connecting B1 Art Center (-4.0m) <-> B2 Canteen (-8.0m)!
 */
export function buildUndergroundWorld(campusGroup: THREE.Group, physics: WalkPhysics) {
  const g = new THREE.Group();
  g.name = 'underground_b1_b2';

  const B1_Y = -4.0;
  const B2_Y = -8.0;
  const WALL_H = 3.85;

  const artWallMat = toonMat('#f2ede1');
  const artFloorMat = toonMat('#ffffff', { map: createTileFloorTexture('#be976e', '#8e6c49', 8) });
  const canteenWallMat = toonMat('#f4f6f8');
  const canteenFloorMat = toonMat('#ffffff', { map: createTileFloorTexture('#cbd5e1', '#94a3b8', 8) });
  const ceilingMat = toonMat('#cbd5e1');
  const stairMat = toonMat('#94a3b8');
  const noseStripMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  const railMat = toonMat('#334155');
  const steelMat = toonMat('#d1d5db');

  // === 1. SURFACE STAIRWELL #1: Left side -> B2 Canteen (u: 14..22, v: 112..124, y: 0.16 -> -8.0m) ===
  const ce = UNDERGROUND_ENTRANCES.canteen;
  physics.addGroundHole(ce.minU - 0.4, ce.maxU + 0.4, ce.minV - 0.2, ce.maxV + 0.2);

  // 统一井口结构（混凝土井壁 + 下行台阶 + 金属护栏 + 玻璃雨棚 + 暖白灯带），入口朝南（+v）
  const cWell = buildEntranceWell({ x: 18.0, z: 117.0, rotY: Math.PI, width: 8.0, depth: 10.0, steps: 11 });
  g.add(cWell);
  const cSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.5),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -2F 学生食堂', '直通 -1F 艺术中心', '#7f1d1d', '#fde68a', '#fbbf24') })
  );
  cSign.position.set(18.0, 3.6, 122.35);
  g.add(cSign);
  const cSignBack = cSign.clone();
  cSignBack.position.z = 111.65;
  cSignBack.rotation.y = Math.PI;
  g.add(cSignBack);
  const cEntryLight = new THREE.PointLight('#ffe4c4', 8.0, 18, 1.4);
  cEntryLight.position.set(18.0, 2.4, 119.5);
  g.add(cEntryLight);

  // Descending ramp from south ground (v=122, y=0.16) to B2 south opening (v=112, y=-8.0)
  physics.addRamp(ce.minU, ce.maxU, ce.minV, ce.maxV, 'v', B2_Y, 0.16);
  buildVisualSteps(g, ce.minU, ce.maxU, ce.minV, ce.maxV, 'v', B2_Y, 0.16, 26, stairMat, noseStripMat);
  // Retaining side walls strictly bound to [112, 122]
  addWall(g, physics, 13.7, -3.9, 117.0, 0.45, 8.2, 10.0, canteenWallMat, true);
  addWall(g, physics, 22.3, -3.9, 117.0, 0.45, 8.2, 10.0, canteenWallMat, true);
  const cTag = createNameTagSprite('↓ 地下食堂 (-2F)', '从南侧步入 · 通艺术中心', '#ef4444');
  cTag.position.set(18.0, 5.2, 117.0);
  cTag.scale.set(6.8, 1.4, 1);
  g.add(cTag);

  // === 2. SURFACE STAIRWELL #2: Upper-right side -> B1 Art Center (u: 12..20, v: 10..22, y: 0.16 -> -4.0m) ===
  const ae = UNDERGROUND_ENTRANCES.art;
  physics.addGroundHole(ae.minU - 0.4, ae.maxU + 0.4, ae.minV - 0.2, ae.maxV + 0.2);

  // 与左侧入口完全同款的统一井口结构，入口朝北（-v）
  const aWell = buildEntranceWell({ x: 16.0, z: 16.0, rotY: 0, width: 8.0, depth: 12.0, steps: 11 });
  g.add(aWell);
  const aSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 1.5),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -1F 艺术中心', '以美育美 · 通 -2F 食堂', '#1e3a8a', '#fef08a', '#38bdf8') })
  );
  aSign.position.set(16.0, 3.6, 9.65);
  aSign.rotation.y = Math.PI;
  g.add(aSign);
  const aSignFront = aSign.clone();
  aSignFront.position.z = 22.35;
  aSignFront.rotation.y = 0;
  g.add(aSignFront);
  const aEntryLight = new THREE.PointLight('#dbeafe', 7.5, 18, 1.4);
  aEntryLight.position.set(16.0, 2.4, 13.0);
  g.add(aEntryLight);

  // Descending ramp from north ground (v=10, y=0.16) to B1 north opening (v=22, y=-4.0)
  physics.addRamp(ae.minU, ae.maxU, ae.minV, ae.maxV, 'v', 0.16, B1_Y);
  buildVisualSteps(g, ae.minU, ae.maxU, ae.minV, ae.maxV, 'v', 0.16, B1_Y, 16, stairMat, noseStripMat);
  // Retaining side walls strictly bound to [10, 22] — never blocking B1 interior!
  addWall(g, physics, 11.7, -1.9, 16.0, 0.45, 4.3, 12.0, artWallMat, true);
  addWall(g, physics, 20.3, -1.9, 16.0, 0.45, 4.3, 12.0, artWallMat, true);
  const aTag = createNameTagSprite('↓ 艺术中心 (-1F)', '从北侧步入 · 通食堂', '#38bdf8');
  aTag.position.set(16.0, 5.2, 16.0);
  aTag.scale.set(6.8, 1.4, 1);
  g.add(aTag);

  // === 3. B1 ART CENTER (u: 10..62, v: 22..58, y = -4.0m) ===
  const artFloor = new THREE.Mesh(new THREE.BoxGeometry(52, 0.25, 36), artFloorMat);
  artFloor.position.set(36, B1_Y - 0.12, 40);
  artFloor.receiveShadow = true;
  g.add(artFloor);
  physics.addFlatSurface(10, 62, 22, 58, B1_Y);

  const artCeil = new THREE.Mesh(new THREE.BoxGeometry(52, 0.2, 36), ceilingMat);
  artCeil.position.set(36, B1_Y + WALL_H, 40);
  g.add(artCeil);

  // Perimeter walls: North wall splits around u=12..20 entry! South splits around u=32..42 connector!
  addWall(g, physics, 11, B1_Y + WALL_H / 2, 22, 2, WALL_H, 0.4, artWallMat, true); // North left
  addWall(g, physics, 41, B1_Y + WALL_H / 2, 22, 42, WALL_H, 0.4, artWallMat, true); // North right
  addWall(g, physics, 62, B1_Y + WALL_H / 2, 40, 0.4, WALL_H, 36, artWallMat, true); // East
  addWall(g, physics, 10, B1_Y + WALL_H / 2, 40, 0.4, WALL_H, 36, artWallMat, true); // West (full)
  addWall(g, physics, 21, B1_Y + WALL_H / 2, 58, 22, WALL_H, 0.4, artWallMat, true); // South left
  addWall(g, physics, 52, B1_Y + WALL_H / 2, 58, 20, WALL_H, 0.4, artWallMat, true); // South right

  // Art Gallery: 6 paintings along North right wall (avoiding u=12..20 opening) + 2 on East wall
  for (let i = 0; i < 6; i++) {
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 3.1),
      toonMat('#ffffff', { map: createArtPaintingTexture(i) })
    );
    paint.position.set(23.5 + i * 6.4, B1_Y + 2.0, 22.32);
    g.add(paint);
  }
  for (let i = 6; i < 8; i++) {
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 3.1),
      toonMat('#ffffff', { map: createArtPaintingTexture(i) })
    );
    paint.rotation.y = -Math.PI / 2;
    paint.position.set(61.68, B1_Y + 2.0, 32 + (i - 6) * 14);
    g.add(paint);
  }

  // Sketching Studio: 12 wooden tripod easels around white plaster still-life plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), toonMat('#f8fafc'));
  plinth.position.set(24, B1_Y + 0.45, 42);
  g.add(plinth);
  const bust = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 10), toonMat('#e2e8f0'));
  bust.position.set(24, B1_Y + 1.38, 42);
  g.add(bust);

  const woodMat = toonMat('#925b32');
  const canvasMat = toonMat('#fafaf5');
  const sketchMat = new THREE.MeshStandardMaterial({ map: createSketchTexture(), roughness: 0.85, metalness: 0.0 });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const ex = 24 + Math.cos(ang) * 6.8;
    const ez = 42 + Math.sin(ang) * 6.2;
    const easel = new THREE.Group();
    easel.position.set(ex, B1_Y, ez);
    easel.lookAt(24, B1_Y, 42);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.06), canvasMat);
    frame.position.set(0, 1.32, 0);
    frame.rotation.x = -0.18;
    easel.add(frame);
    // 素描内容：贴在画板正面（朝观众一侧），随画板一起倾斜
    const sketch = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * 0.86, 1.05 * 0.86), sketchMat);
    sketch.position.set(0, 0, 0.032);
    frame.add(sketch);
    // 支腿：统一退到画板背面（z 偏移 -0.07），顶部低于画板底边，不再穿出正面
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), woodMat);
    leg.position.set(-0.32, 0.39, -0.07);
    easel.add(leg);
    const leg2 = leg.clone(); leg2.position.x = 0.32; easel.add(leg2);
    g.add(easel);
  }

  // Music & Dance Corner (east side of B1): Black Grand Piano + Wall Mirror
  const pianoMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.32, metalness: 0.28 });
  const pianoLidMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.2, metalness: 0.28 });
  const pianoKeyMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.55, metalness: 0.0 });
  const pianoBlackKeyMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.5, metalness: 0.1 });
  const pianoSheetMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.85, metalness: 0.0 });
  const piano = new THREE.Group();
  piano.position.set(51, B1_Y, 38);
  // 琴身
  const pianoBody = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.30, 1.45), pianoMat);
  pianoBody.position.set(0, 0.78, 0);
  piano.add(pianoBody);
  // 掀起的琴盖：铰接点在琴身远侧边缘，绕 X 轴掀起 -0.85 rad
  const pianoLidPivot = new THREE.Group();
  pianoLidPivot.position.set(0, 0.93, -0.725);
  const pianoLid = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 1.45), pianoLidMat);
  pianoLid.position.set(0, 0, 0.725);
  pianoLidPivot.add(pianoLid);
  pianoLidPivot.rotation.x = -0.85;
  piano.add(pianoLidPivot);
  // 三条琴腿（琴身三角三点）
  [[-0.72, -0.62], [0.72, -0.62], [0.0, 0.62]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 8), pianoMat);
    leg.position.set(lx, 0.39, lz);
    piano.add(leg);
  });
  // 键盘（朝观众一侧 +z）+ 9 个黑键
  const pianoKeys = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.24), pianoKeyMat);
  pianoKeys.position.set(0, 0.80, 0.80);
  piano.add(pianoKeys);
  for (let k = 0; k < 9; k++) {
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.13), pianoBlackKeyMat);
    bk.position.set(-0.68 + k * 0.17, 0.845, 0.78);
    piano.add(bk);
  }
  // 谱架
  const pianoStand = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.03), pianoSheetMat);
  pianoStand.position.set(0, 1.10, 0.12);
  pianoStand.rotation.x = -0.35;
  piano.add(pianoStand);
  // 琴凳（键盘前方 0.55）
  const pianoBench = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 0.36), pianoMat);
  pianoBench.position.set(0, 0.46, 1.35);
  piano.add(pianoBench);
  [[-0.30, -0.13], [0.30, -0.13], [-0.30, 0.13], [0.30, 0.13]].forEach(([bx, bz]) => {
    const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), pianoMat);
    bl.position.set(bx, 0.21, 1.35 + bz);
    piano.add(bl);
  });
  g.add(piano);
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.5),
    new THREE.MeshStandardMaterial({ color: '#dbeafe', metalness: 0.85, roughness: 0.15 })
  );
  mirror.position.set(51, B1_Y + 1.5, 22.36);
  g.add(mirror);

  // Warm museum spotlights in Art Center
  [[24, 34], [48, 34], [24, 48], [48, 48]].forEach(([lx, lz]) => {
    const pl = new THREE.PointLight('#ffe8c8', 6.5, 24, 1.4);
    pl.position.set(lx, B1_Y + 3.4, lz);
    g.add(pl);
  });
  [[24, 30], [48, 30], [24, 48], [48, 48]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, WALL_H, 0.55), toonMat('#c4b5a0'));
    col.position.set(px, B1_Y + WALL_H / 2, pz); g.add(col);
  });

  // === 4. INTERNAL CONNECTOR STAIRCASE: B1 Art Center (-4.0m) <-> B2 Canteen (-8.0m) ===
  physics.addRamp(32.0, 42.0, 58.0, 70.0, 'v', B1_Y, B2_Y);
  buildVisualSteps(g, 32.0, 42.0, 58.0, 70.0, 'v', B1_Y, B2_Y, 16, stairMat, noseStripMat);
  addWall(g, physics, 31.7, -5.8, 64.0, 0.4, 5.2, 12.6, artWallMat, true);
  addWall(g, physics, 42.3, -5.8, 64.0, 0.4, 5.2, 12.6, artWallMat, true);
  // Connector tunnel ceiling slab + handrails + warm sconces
  const connCeil = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.25, 12.6), ceilingMat);
  connCeil.position.set(37.0, -0.15, 64.0);
  g.add(connCeil);
  [32.2, 41.8].forEach((rx) => {
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 12.0), toonMat('#e2e8f0'));
    hr.position.set(rx, -4.9, 64.0);
    hr.rotation.x = Math.atan2(4.0, 12.0);
    g.add(hr);
  });
  [61.0, 67.0].forEach((lz, i) => {
    const pl = new THREE.PointLight('#ffe8b6', 6.0, 16, 1.4);
    pl.position.set(37.0, i === 0 ? -1.4 : -3.4, lz);
    g.add(pl);
  });

  const connSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.4),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ -2F 学生食堂', '↑ -1F 艺术中心', '#0f172a', '#fde047', '#38bdf8') })
  );
  connSign.position.set(37.0, B1_Y + 2.9, 58.2);
  connSign.rotation.y = Math.PI;
  g.add(connSign);
  const connSignB = connSign.clone();
  connSignB.position.set(37.0, B2_Y + 3.2, 69.8);
  connSignB.rotation.y = 0;
  g.add(connSignB);

  // === 5. B2 STUDENT CANTEEN (u: 10..64, v: 70..112, y = -8.0m) ===
  const canFloor = new THREE.Mesh(new THREE.BoxGeometry(54, 0.25, 42), canteenFloorMat);
  canFloor.position.set(37, B2_Y - 0.12, 91);
  canFloor.receiveShadow = true;
  g.add(canFloor);
  physics.addFlatSurface(10, 64, 70, 112, B2_Y);

  const canCeil = new THREE.Mesh(new THREE.BoxGeometry(54, 0.24, 42), ceilingMat);
  canCeil.position.set(37, B2_Y + WALL_H, 91);
  g.add(canCeil);

  // Perimeter walls: North splits around u=32..42 connector! South splits around u=14..22 stairwell!
  addWall(g, physics, 21, B2_Y + WALL_H / 2, 70, 22, WALL_H, 0.4, canteenWallMat, true); // North left
  addWall(g, physics, 53, B2_Y + WALL_H / 2, 70, 22, WALL_H, 0.4, canteenWallMat, true); // North right
  addWall(g, physics, 64, B2_Y + WALL_H / 2, 91, 0.4, WALL_H, 42, canteenWallMat, true); // East
  addWall(g, physics, 10, B2_Y + WALL_H / 2, 91, 0.4, WALL_H, 42, canteenWallMat, true); // West
  addWall(g, physics, 12, B2_Y + WALL_H / 2, 112, 4, WALL_H, 0.4, canteenWallMat, true); // South left (10..14)
  addWall(g, physics, 43, B2_Y + WALL_H / 2, 112, 42, WALL_H, 0.4, canteenWallMat, true); // South right (22..64)

  // 6 Stainless Serving Windows with glass sneeze-guards, dividers & glowing Menu Boards along East Wall
  const windows = [
    ['1号', '东北家常菜', '¥10-14', '#991b1b'],
    ['2号', '麻辣烫 / 酸辣粉', '¥12-16', '#b45309'],
    ['3号', '黄焖鸡 / 盖浇饭', '¥13-15', '#1d4ed8'],
    ['4号', '手工面 / 水饺', '¥8-12', '#15803d'],
    ['5号', '经济套餐', '¥9', '#0369a1'],
    ['6号', '豆浆 / 炸串小吃', '¥3-8', '#7c2d12'],
  ];
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 36), steelMat);
  counter.position.set(60.6, B2_Y + 0.5, 91);
  g.add(counter);
  const sneezeGlassMat = toonMat('#e0f2fe', { transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  const sneezeGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 36), sneezeGlassMat);
  sneezeGlass.position.set(59.4, B2_Y + 1.45, 91);
  g.add(sneezeGlass);

  windows.forEach(([num, name, price, col], idx) => {
    const mz = 75.5 + idx * 6.0;
    const menu = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.55),
      new THREE.MeshBasicMaterial({ map: createMenuSignTexture(num, name, price, col) })
    );
    menu.rotation.y = -Math.PI / 2;
    menu.position.set(59.32, B2_Y + 2.8, mz);
    g.add(menu);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, WALL_H - 1.0, 0.18), railMat);
    pillar.position.set(59.4, B2_Y + 2.4, mz + 3.0);
    g.add(pillar);
  });

  // 24 Sets (4x6) Blue-and-White High-School Canteen Tables & Benches via InstancedMesh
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
      const tx = 18.0 + c * 9.5;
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

  // Overhead dining lights + window warm glow + structural pillars
  [[24, 82], [48, 82], [24, 100], [48, 100]].forEach(([lx, lz]) => {
    const pl = new THREE.PointLight('#fff3db', 6.5, 26, 1.4);
    pl.position.set(lx, B2_Y + 3.4, lz);
    g.add(pl);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, WALL_H, 0.6), toonMat('#64748b'));
    col.position.set(lx + 4, B2_Y + WALL_H / 2, lz); g.add(col);
  });
  [82, 100].forEach((lz) => {
    const wl = new THREE.PointLight('#ffdfb0', 5.5, 20, 1.4);
    wl.position.set(57.8, B2_Y + 2.9, lz);
    g.add(wl);
  });
  [78, 91, 104].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(54, 0.12, 0.24), toonMat('#94a3b8'));
    beam.position.set(37, B2_Y + WALL_H - 0.1, bz); g.add(beam);
  });

  // === 5b. B2 食堂远端打饭窗口实体 + 暖色吊灯 + 天花板灯板（氛围补强层） ===
  const svcBaseY = B2_Y;
  const svcCeilY = B2_Y + WALL_H;
  const svcZ = 111.2; // 南侧远端墙内侧 0.6m，面向就餐区（-z）
  const svcSteelMat = new THREE.MeshStandardMaterial({ color: 0xb9c2c8, metalness: 0.65, roughness: 0.32 });
  const svcStripMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffc978, emissiveIntensity: 1.4 });
  const svcGlassMat = new THREE.MeshStandardMaterial({ color: 0xd2e8f4, transparent: true, opacity: 0.26, roughness: 0.08, metalness: 0.1 });
  const svcBoardMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ec, emissive: 0xfff0d0, emissiveIntensity: 0.35 });
  const svcTrayMats = [0xd98b3a, 0xc85a3a, 0x7fae4a, 0xe8d9a8].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 })
  );
  const svcShadeMat = new THREE.MeshStandardMaterial({ color: 0xfff6e2, emissive: 0xffd08a, emissiveIntensity: 1.6 });
  const svcRodMat = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.5, metalness: 0.4 });
  const svcPanelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 1.1 });

  // 6 个打饭窗口：不锈钢台面 + 前沿暖色灯带 + 玻璃防溅挡板 + 4 个菜品托盘 + 白色价目牌
  for (let i = 0; i < 6; i++) {
    const sx = 28.0 + i * 3.2;
    const svcCounter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.7), svcSteelMat);
    svcCounter.position.set(sx, svcBaseY + 0.45, svcZ);
    svcCounter.castShadow = true;
    svcCounter.receiveShadow = true;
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
  }

  // 6 盏暖色吊灯（与窗口一一对应，悬于食堂中部偏前）+ 3 个暖光点光源
  const svcLampZ = svcZ - 3.5;
  for (let i = 0; i < 6; i++) {
    const lx = 28.0 + i * 3.2;
    const svcShade = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 0.28, 12), svcShadeMat);
    svcShade.position.set(lx, svcCeilY - 0.9, svcLampZ);
    g.add(svcShade);
    const svcRod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), svcRodMat);
    svcRod.position.set(lx, svcCeilY - 0.45, svcLampZ);
    g.add(svcRod);
  }
  [-6, 0, 6].forEach((ox) => {
    const svcLight = new THREE.PointLight(0xffd9a0, 0.55, 16, 2);
    svcLight.position.set(37.0 + ox, svcCeilY - 1.2, svcLampZ);
    g.add(svcLight);
  });

  // 天花板 8 块发光灯板（打破灰白平面）
  for (let i = 0; i < 8; i++) {
    const svcPanel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.6), svcPanelMat);
    svcPanel.position.set(26.5 + i * 3.0, svcCeilY - 0.16, 91);
    g.add(svcPanel);
  }

  decorateArtCenter(g, B1_Y, WALL_H);

  campusGroup.add(g);
  return {
    group: g,
    artCenterSpawn: { u: 22.0, v: 32.0, y: B1_Y },
    canteenSpawn: { u: 32.0, v: 92.0, y: B2_Y },
  };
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
    art_addPainting(61.68, art_pz, -Math.PI / 2, 20 + art_i);
  }
  // 后墙（南墙）扩展画作，避开 u=32..42 的 -2F 连通楼梯口
  for (let art_i = 0; art_i < 5; art_i++) {
    art_addPainting(14.5 + art_i * 3.2, 57.68, Math.PI, 40 + art_i);
    art_addPainting(44.5 + art_i * 3.2, 57.68, Math.PI, 50 + art_i);
  }

  // 天花射灯：沿画廊中线每 4m 一个（8 个），仅 2 个实时点光源
  const art_spotBodyMat = new THREE.MeshStandardMaterial({ color: 0x3A3A3A, roughness: 0.5, metalness: 0.4 });
  const art_spotGlowMat = new THREE.MeshStandardMaterial({
    color: 0xFFF3D0, emissive: 0xFFF3D0, emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.0,
  });
  const art_spotY = B1_Y + WALL_H - 0.12;
  for (let art_i = 0; art_i < 8; art_i++) {
    const art_sx = 24 + art_i * 4;
    const art_body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10), art_spotBodyMat);
    art_body.position.set(art_sx, art_spotY, 27.5);
    g.add(art_body);
    const art_glow = new THREE.Mesh(new THREE.CircleGeometry(0.062, 10), art_spotGlowMat);
    art_glow.rotation.x = Math.PI / 2;
    art_glow.position.set(art_sx, art_spotY - 0.075, 27.5);
    g.add(art_glow);
  }
  [30, 48].forEach((art_lx) => {
    const art_pl = new THREE.PointLight(0xFFF0D8, 0.6, 9, 1.6);
    art_pl.position.set(art_lx, B1_Y + WALL_H - 0.5, 27.5);
    g.add(art_pl);
  });

  // 画廊中央深色地毯条带
  const art_carpetMat = new THREE.MeshStandardMaterial({ color: 0x8A6A4A, roughness: 0.9, metalness: 0.0 });
  const art_carpet = new THREE.Mesh(new THREE.BoxGeometry(40, 0.01, 3.2), art_carpetMat);
  art_carpet.position.set(36, B1_Y + 0.005, 30.5);
  art_carpet.receiveShadow = true;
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
