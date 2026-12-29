import * as THREE from 'three';
import { createNameTagSprite, createSignTexture, toonMat } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';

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
  // Stylized brush strokes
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
  mat: THREE.Material
) {
  const len = axis === 'u' ? maxU - minU : maxV - minV;
  const width = axis === 'u' ? maxV - minV : maxU - minU;
  const stepRun = len / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const y = yStart + (yEnd - yStart) * t;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'u' ? stepRun + 0.04 : width, 0.24, axis === 'u' ? width : stepRun + 0.04),
      mat
    );
    if (axis === 'u') mesh.position.set(minU + stepRun * (i + 0.5), y - 0.12, (minV + maxV) / 2);
    else mesh.position.set((minU + maxU) / 2, y - 0.12, minV + stepRun * (i + 0.5));
    mesh.receiveShadow = true;
    g.add(mesh);
  }
}

/**
 * Connected Underground Campus World under the Taizicheng Sports Field:
 * - Left surface entrance (u=14..22, v=104..120) -> B2 Student Canteen (y = -8.0m)
 * - Upper-right surface entrance (u=7..15, v=14..30) -> B1 Art Center (y = -4.0m)
 * - Grand internal underground staircase connecting B1 Art Center (-4.0m) <-> B2 Canteen (-8.0m)!
 */
export function buildUndergroundWorld(campusGroup: THREE.Group, physics: WalkPhysics) {
  const g = new THREE.Group();
  g.name = 'underground_b1_b2';

  const B1_Y = -4.0;
  const B2_Y = -8.0;
  const WALL_H = 3.85;

  const artWallMat = toonMat('#f2ede1');
  const artFloorMat = toonMat('#b8926a');
  const canteenWallMat = toonMat('#f4f6f8');
  const canteenFloorMat = toonMat('#94a3b8');
  const ceilingMat = toonMat('#cbd5e1');
  const stairMat = toonMat('#94a3b8');
  const railMat = toonMat('#334155');
  const steelMat = toonMat('#d1d5db');

  // === 1. SURFACE STAIRWELL #1: Left side -> B2 Canteen (y: 0.16 -> -8.0m) ===
  // Ground hole carved in physics so player walks straight down!
  physics.addGroundHole(13.5, 22.5, 106.0, 121.0);
  // Canopy & glowing signboard at ground level
  const cCanopy = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.35, 14.5), toonMat('#b91c1c'));
  cCanopy.position.set(18.0, 3.2, 113.5);
  cCanopy.castShadow = true;
  g.add(cCanopy);
  [-4.4, 4.4].forEach((ox) => {
    [-6.6, 6.6].forEach((oz) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), railMat);
      p.position.set(18.0 + ox, 1.6, 113.5 + oz);
      g.add(p);
    });
  });
  const cSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 1.6),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -2F 学生食堂', '直通 -1F 艺术中心', '#7f1d1d', '#fde68a', '#fbbf24') })
  );
  cSign.position.set(18.0, 3.85, 106.2);
  cSign.rotation.y = Math.PI;
  g.add(cSign);
  const cSignFront = cSign.clone();
  cSignFront.position.z = 120.8;
  cSignFront.rotation.y = 0;
  g.add(cSignFront);

  // Descending ramp from ground (v=119, y=0.16) to B2 lobby (v=107, y=-8.0)
  physics.addRamp(14.0, 22.0, 107.0, 120.0, 'v', B2_Y, 0.16);
  buildVisualSteps(g, 14.0, 22.0, 107.0, 120.0, 'v', B2_Y, 0.16, 26, stairMat);
  // Retaining side walls around Canteen stairwell
  addWall(g, physics, 13.7, -3.5, 113.5, 0.4, 8.6, 14.0, canteenWallMat, true);
  addWall(g, physics, 22.3, -3.5, 113.5, 0.4, 8.6, 14.0, canteenWallMat, true);
  const cTag = createNameTagSprite('↓ 地下食堂 (-2F)', '走下去打饭 · 通艺术中心', '#ef4444');
  cTag.position.set(18.0, 5.2, 113.5);
  cTag.scale.set(6.8, 1.4, 1);
  g.add(cTag);

  // === 2. SURFACE STAIRWELL #2: Upper-right side -> B1 Art Center (y: 0.16 -> -4.0m) ===
  physics.addGroundHole(4.5, 12.5, 14.0, 28.0);
  const aCanopy = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.35, 13.5), toonMat('#1d4ed8'));
  aCanopy.position.set(8.5, 3.2, 21.0);
  aCanopy.castShadow = true;
  g.add(aCanopy);
  [-3.9, 3.9].forEach((ox) => {
    [-6.2, 6.2].forEach((oz) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), railMat);
      p.position.set(8.5 + ox, 1.6, 21.0 + oz);
      g.add(p);
    });
  });
  const aSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 1.6),
    new THREE.MeshBasicMaterial({ map: createSignTexture('↓ 地下 -1F 艺术中心', '以美育美 · 通 -2F 食堂', '#1e3a8a', '#fef08a', '#38bdf8') })
  );
  aSign.position.set(8.5, 3.85, 27.8);
  g.add(aSign);
  const aSignBack = aSign.clone();
  aSignBack.position.z = 14.2;
  aSignBack.rotation.y = Math.PI;
  g.add(aSignBack);

  // Ramp descending from v=15 (y=0.16) to v=27 (y=-4.0)
  physics.addRamp(4.8, 12.2, 15.0, 27.0, 'v', 0.16, B1_Y);
  buildVisualSteps(g, 4.8, 12.2, 15.0, 27.0, 'v', 0.16, B1_Y, 16, stairMat);
  addWall(g, physics, 4.4, -1.6, 21.0, 0.4, 4.8, 13.2, artWallMat, true);
  addWall(g, physics, 12.6, -1.6, 21.0, 0.4, 4.8, 13.2, artWallMat, true);
  const aTag = createNameTagSprite('↓ 艺术中心 (-1F)', '美术画廊 · 音乐厅 · 通食堂', '#38bdf8');
  aTag.position.set(8.5, 5.2, 21.0);
  aTag.scale.set(6.8, 1.4, 1);
  g.add(aTag);

  // === 3. B1 ART CENTER (u: 10..62, v: 22..58, y = -4.0m) ===
  const artFloor = new THREE.Mesh(new THREE.BoxGeometry(52, 0.25, 36), artFloorMat);
  artFloor.position.set(36, B1_Y - 0.12, 40);
  artFloor.receiveShadow = true;
  g.add(artFloor);
  physics.addFlatSurface(10, 62, 22, 58, B1_Y);

  // Ceiling slab
  const artCeil = new THREE.Mesh(new THREE.BoxGeometry(52, 0.2, 36), ceilingMat);
  artCeil.position.set(36, B1_Y + WALL_H, 40);
  g.add(artCeil);

  // Perimeter walls (leaving openings at v=22..28 on west for surface stair, and u=32..42 on south for B1->B2 stair!)
  addWall(g, physics, 36, B1_Y + WALL_H / 2, 22, 52, WALL_H, 0.4, artWallMat, true); // North
  addWall(g, physics, 62, B1_Y + WALL_H / 2, 40, 0.4, WALL_H, 36, artWallMat, true); // East
  addWall(g, physics, 10, B1_Y + WALL_H / 2, 43, 0.4, WALL_H, 30, artWallMat, true); // West (below entry)
  addWall(g, physics, 21, B1_Y + WALL_H / 2, 58, 22, WALL_H, 0.4, artWallMat, true); // South left
  addWall(g, physics, 52, B1_Y + WALL_H / 2, 58, 20, WALL_H, 0.4, artWallMat, true); // South right

  // Art Gallery: 8 framed Canvas paintings along north & east walls
  for (let i = 0; i < 6; i++) {
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 3.1),
      toonMat('#ffffff', { map: createArtPaintingTexture(i) })
    );
    paint.position.set(16 + i * 7.2, B1_Y + 2.0, 22.32);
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
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 0.08), woodMat);
    leg.position.set(-0.32, 0.82, -0.15);
    easel.add(leg);
    const leg2 = leg.clone(); leg2.position.x = 0.32; easel.add(leg2);
    g.add(easel);
  }

  // Music & Dance Corner (east side of B1): Black Grand Piano + Wall Mirror!
  const pianoBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 1.6), toonMat('#111827'));
  pianoBody.position.set(51, B1_Y + 0.95, 38);
  g.add(pianoBody);
  const pianoKeys = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.32), toonMat('#f8fafc'));
  pianoKeys.position.set(51, B1_Y + 0.82, 38.88);
  g.add(pianoKeys);
  [-0.9, 0.9].forEach((ox) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.78, 8), toonMat('#111827'));
    leg.position.set(51 + ox, B1_Y + 0.39, 37.6);
    g.add(leg);
  });
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 2.5),
    new THREE.MeshStandardMaterial({ color: '#dbeafe', metalness: 0.85, roughness: 0.15 })
  );
  mirror.position.set(51, B1_Y + 1.5, 22.36);
  g.add(mirror);

  // Warm museum spotlights in Art Center (balanced exposure)
  [[24, 34], [48, 34], [24, 48], [48, 48]].forEach(([lx, lz]) => {
    const pl = new THREE.PointLight('#ffe8c8', 6.5, 24, 1.4);
    pl.position.set(lx, B1_Y + 3.4, lz);
    g.add(pl);
  });
  // Architectural columns & ceiling beams for depth
  [[24, 30], [48, 30], [24, 48], [48, 48]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, WALL_H, 0.55), toonMat('#c4b5a0'));
    col.position.set(px, B1_Y + WALL_H / 2, pz); g.add(col);
  });

  // === 4. INTERNAL CONNECTOR STAIRCASE: B1 Art Center (-4.0m) <-> B2 Canteen (-8.0m) ===
  // Wide grand staircase at u ∈ [32, 42], v ∈ [58, 70]
  physics.addRamp(32.0, 42.0, 58.0, 70.0, 'v', B1_Y, B2_Y);
  buildVisualSteps(g, 32.0, 42.0, 58.0, 70.0, 'v', B1_Y, B2_Y, 16, stairMat);
  addWall(g, physics, 31.7, -5.8, 64.0, 0.4, 5.2, 12.6, artWallMat, true);
  addWall(g, physics, 42.3, -5.8, 64.0, 0.4, 5.2, 12.6, artWallMat, true);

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

  const canCeil = new THREE.Mesh(new THREE.BoxGeometry(54, 0.2, 42), ceilingMat);
  canCeil.position.set(37, B2_Y + WALL_H, 91);
  g.add(canCeil);

  // Perimeter walls (opening north u=32..42 for B1 connector stair, opening south u=14..22 for surface stair!)
  addWall(g, physics, 21, B2_Y + WALL_H / 2, 70, 22, WALL_H, 0.4, canteenWallMat, true); // North left
  addWall(g, physics, 53, B2_Y + WALL_H / 2, 70, 22, WALL_H, 0.4, canteenWallMat, true); // North right
  addWall(g, physics, 64, B2_Y + WALL_H / 2, 91, 0.4, WALL_H, 42, canteenWallMat, true); // East
  addWall(g, physics, 10, B2_Y + WALL_H / 2, 91, 0.4, WALL_H, 42, canteenWallMat, true); // West
  addWall(g, physics, 43, B2_Y + WALL_H / 2, 112, 42, WALL_H, 0.4, canteenWallMat, true); // South right

  // 6 Stainless Serving Windows with glowing Menu Boards along East Wall (u = 60.5)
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
  windows.forEach(([num, name, price, col], idx) => {
    const mz = 75.5 + idx * 6.0;
    const menu = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.55),
      new THREE.MeshBasicMaterial({ map: createMenuSignTexture(num, name, price, col) })
    );
    menu.rotation.y = -Math.PI / 2;
    menu.position.set(63.6, B2_Y + 2.8, mz);
    g.add(menu);
  });

  // 24 Sets (4x6) Blue-and-White High-School Canteen Tables & Benches via InstancedMesh (2 draw calls!)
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

  // Overhead dining lights (balanced, zero bloom washout) + structural pillars
  [[24, 82], [48, 82], [24, 100], [48, 100]].forEach(([lx, lz]) => {
    const pl = new THREE.PointLight('#fff3db', 6.5, 26, 1.4);
    pl.position.set(lx, B2_Y + 3.4, lz);
    g.add(pl);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, WALL_H, 0.6), toonMat('#64748b'));
    col.position.set(lx + 4, B2_Y + WALL_H / 2, lz); g.add(col);
  });
  // Darker dining ceiling strip beams for strong interior contrast
  [78, 91, 104].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(54, 0.25, 0.55), toonMat('#64748b'));
    beam.position.set(37, B2_Y + WALL_H - 0.14, bz); g.add(beam);
  });

  campusGroup.add(g);
  return {
    group: g,
    artCenterSpawn: { u: 22.0, v: 32.0, y: B1_Y },
    canteenSpawn: { u: 32.0, v: 92.0, y: B2_Y },
  };
}
