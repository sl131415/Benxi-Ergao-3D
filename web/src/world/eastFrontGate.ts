import * as THREE from 'three';
import type { WalkPhysics } from '../player/walkPhysics';

/**
 * v0.17.0 · 本溪二高东临街真校门 & 东正立面（按用户 2026-12-31 三张高清实拍 + 抖音对街参考重建）
 * 坐标：campusGroup 局部 (u 东, v 南, y 上)。东围墙 u=125.8；真校门中心 v=67（净宽约 14m，v60..74）。
 * 实拍要点：开放式双石柱（不是横梁牌坊）+ 暖灰花岗岩 + 红底金边竖排灯箱 + 不锈钢交叉伸缩门 + 黄网格禁停线 +
 * 球形石墩 + 黄褐原生态校名石/家长等待区 + 南侧宣传展板；门后 1~5F 红褐砖、6F 米白收冠、
 * 中央深蓝灰玻璃楼梯塔、塔南侧通高红砖校名竖塔、塔北侧 1~2F 落地玻璃门厅 + 钢拉杆玻璃雨棚。
 */
export const EAST_GATE_CENTER_V = 67;
export const EAST_GATE_CLEAR_HALF = 7.0;

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!; draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

function makeFacadeTextures(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  const W = 2048, H = 700;
  const windows: Array<[number, number, number, number, boolean]> = [];
  const drawBase = (ctx: CanvasRenderingContext2D, night: boolean) => {
    // 6 层：1~5F(每层 3.8m) 红褐砖；6F 米白收冠。整张立面宽 80m，故 1m ≈ 25.6px。
    ctx.fillStyle = night ? '#1b1b22' : '#8b4a3a'; ctx.fillRect(0, 0, W, H);
    if (!night) {
      // 砖缝与烧结色差：细密横缝 + 轻微竖向错缝，避免“纯色塑料板”
      for (let y = 0; y < H; y += 5) { ctx.fillStyle = `rgba(40,14,10,${0.08 + (y % 15 === 0 ? 0.06 : 0)})`; ctx.fillRect(0, y, W, 1); }
      for (let i = 0; i < 2200; i++) {
        const x = (i * 197.3) % W, y = (i * 61.7) % (H * 0.77);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,205,170,.055)' : 'rgba(50,15,10,.06)';
        ctx.fillRect(x, y, 10 + (i % 5) * 3, 3);
      }
      for (let x = 0; x < W; x += 26) for (let r = 0; r < 5; r++) { ctx.fillStyle = 'rgba(40,12,8,.10)'; ctx.fillRect(x + (r % 2) * 13, r * 104, 1, 104); }
    }
    // 1~5F 红砖区 / 6F 米白收冠
    const topY = Math.round(H * 0.175);
    ctx.fillStyle = night ? '#25262b' : '#e8e1d0'; ctx.fillRect(0, 0, W, topY);
    if (!night) { ctx.fillStyle = 'rgba(110,95,75,.18)'; for (let y = 4; y < topY; y += 7) ctx.fillRect(0, y, W, 1); }
    // 层间白色细腰线（1~5F 每层顶部 0.16m；6F 与红砖间有 0.5m 白色檐带）
    for (let f = 1; f <= 5; f++) {
      const y = topY + Math.round((H - topY) * (f / 5));
      ctx.fillStyle = night ? '#3a393e' : '#f0eadf'; ctx.fillRect(0, y - 14, W, 12);
      ctx.fillStyle = night ? '#1c1b1f' : 'rgba(80,35,25,.35)'; ctx.fillRect(0, y - 2, W, 3);
    }
    ctx.fillStyle = night ? '#3e3d40' : '#f3eee2'; ctx.fillRect(0, topY - 10, W, 16);
    ctx.fillStyle = night ? '#333338' : '#cabfae'; ctx.fillRect(0, topY - 18, W, 8);
    // 顶部女儿墙压顶 + 金属栏杆
    ctx.fillStyle = night ? '#2e3137' : '#d5d2ca'; ctx.fillRect(0, 0, W, 10);
    ctx.fillStyle = night ? '#181a1e' : '#3d4650'; ctx.fillRect(0, 10, W, 5);
    for (let x = 0; x < W; x += 24) { ctx.fillStyle = night ? '#16191e' : '#4b5563'; ctx.fillRect(x, 12, 3, 22); }
    ctx.fillStyle = night ? '#16191e' : '#475569'; ctx.fillRect(0, 32, W, 4);
    // 成对白套矩形窗：1~6F，每层 22 个开间，每开间两扇并列窗（photo: white stone surrounds + dark blue glass）
    const cols = 22;
    for (let f = 0; f < 6; f++) {
      const isTop = f === 0;
      const rowTop = f === 0 ? 44 : topY + Math.round((H - topY) * ((5 - f) / 5)) + 8;
      const rowH = isTop ? 58 : 66;
      for (let c = 0; c < cols; c++) {
        if (!isTop && f === 4 && c >= 5 && c <= 19) continue; // 1F 中段被玻璃门厅遮盖
        const cx = Math.round((c + 0.5) * W / cols);
        for (const off of [-27, 27]) {
          const wx = cx + off - 23, wy = rowTop, ww = 46, wh = rowH;
          const lit = ((c * 7 + f * 11) % 9 === 0) || ((c * 3 + f * 5) % 13 === 0);
          ctx.fillStyle = night ? '#2c2c31' : '#efe6d8'; ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8); // 白套
          const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
          if (night) { g.addColorStop(0, lit ? '#ffd88a' : '#101622'); g.addColorStop(1, lit ? '#f4b860' : '#1b2532'); }
          else { g.addColorStop(0, '#3c4e60'); g.addColorStop(.45, '#8da7b8'); g.addColorStop(1, '#273746'); }
          ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
          if (isNightLit(lit, night)) windows.push([wx, wy, ww, wh, true]);
          // 中梃 + 上亮子
          ctx.fillStyle = night ? '#11151c' : '#1e2b36'; ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh); ctx.fillRect(wx, wy + 19, ww, 3);
          if (!night) { ctx.fillStyle = 'rgba(15,23,42,.22)'; ctx.fillRect(wx, wy, ww, 5); ctx.fillRect(wx + 5, wy + wh - 5, ww - 10, 4); }
        }
      }
    }
  };
  function isNightLit(lit: boolean, night: boolean) { return night && lit; }
  function finish(ctx: CanvasRenderingContext2D) {
    if (!windows.length) return;
  }
  const day = canvasTex(W, H, (ctx) => { drawBase(ctx, false); });
  const night = canvasTex(W, H, (ctx) => { drawBase(ctx, true); finish(ctx); }, true);
  night.wrapS = THREE.RepeatWrapping;
  return { day, night };
}

/** 通高红砖竖塔墙贴图：红褐面砖 + 白水平腰线，比整墙略深，突出竖向体量 */
function makeNameTowerTexture(): THREE.CanvasTexture {
  return canvasTex(256, 768, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#874737'); g.addColorStop(.5, '#7c3f31'); g.addColorStop(1, '#8f4b3a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 6) { ctx.fillStyle = 'rgba(35,10,8,.16)'; ctx.fillRect(0, y, W, 1); }
    for (let i = 0; i < 400; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,200,160,.05)' : 'rgba(30,10,8,.08)'; ctx.fillRect((i * 73) % W, (i * 31) % H, 16, 4); }
    for (let f = 1; f <= 5; f++) { const y = Math.round(H * f / 5); ctx.fillStyle = '#f1ece1'; ctx.fillRect(0, y - 8, W, 9); ctx.fillStyle = 'rgba(40,15,12,.35)'; ctx.fillRect(0, y + 1, W, 2); }
    ctx.fillStyle = '#d9c8ad'; ctx.fillRect(0, 0, W, 10); ctx.fillStyle = '#9e9484'; ctx.fillRect(0, 10, W, 5);
  });
}

function makeGlassTexture(mode: 'stair' | 'lobby'): THREE.CanvasTexture {
  return canvasTex(512, 1024, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, W, H);
    if (mode === 'stair') { g.addColorStop(0, '#1b2d42'); g.addColorStop(.35, '#314b63'); g.addColorStop(.62, '#172433'); g.addColorStop(1, '#0d1722'); }
    else { g.addColorStop(0, '#466277'); g.addColorStop(.3, '#89a7b6'); g.addColorStop(.58, '#263f50'); g.addColorStop(1, '#152632'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 玻璃幕墙反射斜带
    ctx.globalAlpha = .16; ctx.fillStyle = '#dcefff';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-100 + i * 150, H); ctx.lineTo(120 + i * 150, 0); ctx.lineTo(185 + i * 150, 0); ctx.lineTo(-35 + i * 150, H); ctx.fill(); }
    ctx.globalAlpha = 1;
    const rows = mode === 'stair' ? 6 : 4, cols = mode === 'stair' ? 4 : 5;
    for (let r = 0; r < rows; r++) {
      const y = r * H / rows;
      if (mode === 'stair') {
        // 每层一樘外开小扇（深色，自左上掀开），照片里极有辨识度
        ctx.fillStyle = '#17242f'; ctx.fillRect(W * (r % 2 ? .19 : .53), y + H / rows * .24, W * .22, H / rows * .22);
        ctx.strokeStyle = '#a9c1d0'; ctx.lineWidth = 5; ctx.strokeRect(W * (r % 2 ? .19 : .53), y + H / rows * .24, W * .22, H / rows * .22);
      }
    }
    // 金属竖横梃
    ctx.fillStyle = '#263643'; for (let c = 0; c <= cols; c++) { const x = c * W / cols; ctx.fillRect(x - 7, 0, 14, H); ctx.fillStyle = 'rgba(170,195,210,.34)'; ctx.fillRect(x - 3, 0, 3, H); ctx.fillStyle = '#263643'; }
    for (let r = 0; r <= rows; r++) { const y = r * H / rows; ctx.fillStyle = '#2e4251'; ctx.fillRect(0, y - 11, W, 22); ctx.fillStyle = 'rgba(170,205,225,.4)'; ctx.fillRect(0, y - 9, W, 3); }
  });
}

function makeVerticalCouplet(text: string, variant: number): THREE.CanvasTexture {
  return canvasTex(256, 1024, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d62828'); g.addColorStop(.5, '#b91c1c'); g.addColorStop(1, '#9f1d1d'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 12; ctx.strokeRect(10, 10, W - 20, H - 20); ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3; ctx.strokeRect(24, 24, W - 48, H - 48);
    // 上下灯笼/金云纹装饰
    for (const cy of [66, H - 66]) { ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.ellipse(W / 2, cy, 38, 32, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#b45309'; ctx.fillRect(W / 2 - 3, cy - 40, 6, 80); ctx.fillStyle = '#fde68a'; ctx.fillRect(W / 2 - 20, cy - 14, 40, 4); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const chars = Array.from(text); const fs = chars.length >= 12 ? 56 : 62; ctx.font = `900 ${fs}px "Microsoft YaHei", "SimSun", serif`;
    const start = 130, end = H - 130, step = (end - start) / Math.max(1, chars.length - 1);
    chars.forEach((ch, i) => { const y = start + i * step; ctx.lineWidth = 6; ctx.strokeStyle = '#7f1d1d'; ctx.strokeText(ch, W / 2, y + 2); ctx.fillStyle = '#fde68a'; ctx.fillText(ch, W / 2, y); });
    return variant;
  });
}

function makePlateTexture(text: string, bg: string, fg: string, w = 512, h = 256): THREE.CanvasTexture {
  return canvasTex(w, h, (ctx, W, H) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.fillStyle = fg; const lines = text.split('\n'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fs = Math.min(H / (lines.length * 1.22), W / (Math.max(...lines.map((l) => Array.from(l).length)) * 1.08));
    ctx.font = `900 ${fs}px "Microsoft YaHei", "SimHei", sans-serif`;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H * (i + .5) / lines.length));
  });
}

/** 竖排白色校名（透明底，塔墙正面；按真实照片逐字竖排） */
function makeSchoolNameTexture(): THREE.CanvasTexture {
  return canvasTex(160, 1024, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H); const chars = '本溪市第二高级中学'.split(''); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 112px "Microsoft YaHei", "SimHei", sans-serif';
    chars.forEach((ch, i) => { const y = 72 + i * 94; ctx.fillStyle = 'rgba(40,10,8,.55)'; ctx.fillText(ch, W / 2 + 5, y + 5); ctx.fillStyle = '#f8fafc'; ctx.fillText(ch, W / 2, y); });
  });
}

function makeGraniteTexture(seed = 0): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx, W, H) => {
    ctx.fillStyle = '#b9b3a8'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 1800; i++) { const x = (i * 53 + seed * 17) % W, y = (i * 97 + seed * 29) % H, v = i % 3; ctx.fillStyle = v === 0 ? 'rgba(255,248,230,.24)' : v === 1 ? 'rgba(72,68,62,.24)' : 'rgba(150,125,105,.2)'; ctx.fillRect(x, y, 2 + (i % 3), 2 + (i % 2)); }
    ctx.strokeStyle = 'rgba(70,65,58,.2)'; ctx.lineWidth = 2; for (let y = 0; y < H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  });
}

function cylinderRod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): void {
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
  m.position.copy(a).addScaledVector(dir, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); parent.add(m);
}

export function buildEastFrontGate(campusGroup: THREE.Group, physics: WalkPhysics, nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>): THREE.Group {
  const g = new THREE.Group(); g.name = 'east_front_gate_v17_real';
  const U = 126.02; // 贴现有东立面外侧（原东墙 u=125.8）
  const { day: facadeDay, night: facadeNight } = makeFacadeTextures();
  const facadeMat = new THREE.MeshStandardMaterial({ map: facadeDay, roughness: .86, metalness: .02 });
  facadeMat.emissive = new THREE.Color('#ffd68a'); facadeMat.emissiveIntensity = 0;
  const facade = new THREE.Mesh(new THREE.PlaneGeometry(80, 22.8), facadeMat);
  facade.rotation.y = Math.PI / 2; facade.position.set(U, 11.4, 72); facade.receiveShadow = false; g.add(facade);

  // ---- 南侧：通高红砖竖塔墙 + 竖排白字校名（照片主识别点）----
  const towerTex = makeNameTowerTexture(); const towerMat = new THREE.MeshStandardMaterial({ map: towerTex, roughness: .88 });
  const towerZ = 84.5, towerW = 10.5, towerH = 25.6;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1.55, towerH, towerW), towerMat); tower.position.set(126.15, towerH / 2, towerZ); g.add(tower);
  // 塔顶阶梯式收头（照片：红砖竖向壁柱与断阶顶）
  [[1.65, 1.4, 8.2, 26.3, 126.15, towerZ], [1.4, 2.2, 2.1, 27.35, 126.1, towerZ + 1.5], [1.15, 2.0, 1.8, 27.2, 126.1, towerZ - 2.4]].forEach(([w, h, d, y, x, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat); m.position.set(x, y, z); g.add(m);
  });
  // 顶部白色压顶条
  const capMat = toStone('#d8cfbf'); const cap = new THREE.Mesh(new THREE.BoxGeometry(1.78, .22, towerW + .18), capMat); cap.position.set(126.15, towerH + .75, towerZ); g.add(cap);
  const nameTex = makeSchoolNameTexture(); const nameMat = new THREE.MeshBasicMaterial({ map: nameTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const namePlane = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 15.4), nameMat); namePlane.rotation.y = Math.PI / 2; namePlane.position.set(126.94, 18.5, towerZ + .2); g.add(namePlane);

  // ---- 中央略前凸：6 层通高深蓝灰/黑框玻璃幕墙楼梯塔 ----
  const stairGlass = makeGlassTexture('stair'); const stairMat = new THREE.MeshStandardMaterial({ map: stairGlass, roughness: .22, metalness: .42, color: '#dbeafe' });
  const stairZ = 74.9, stairW = 8.4, stairH = 24.1;
  const stair = new THREE.Mesh(new THREE.BoxGeometry(1.8, stairH, stairW), stairMat); stair.position.set(126.42, stairH / 2, stairZ); g.add(stair);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#1b2b3a', roughness: .32, metalness: .72 });
  for (const dz of [-stairW / 2, stairW / 2]) { const c = new THREE.Mesh(new THREE.BoxGeometry(.22, stairH + .25, .22), frameMat); c.position.set(127.38, stairH / 2, stairZ + dz); g.add(c); }
  for (let f = 0; f <= 6; f++) { const y = f * stairH / 6; const b = new THREE.Mesh(new THREE.BoxGeometry(.16, .18, stairW + .25), frameMat); b.position.set(127.34, y, stairZ); g.add(b); }
  const stairCap = new THREE.Mesh(new THREE.BoxGeometry(2.05, .26, stairW + .28), frameMat); stairCap.position.set(126.42, stairH + .12, stairZ); g.add(stairCap);

  // ---- 塔北侧：1~2F 连片落地玻璃门厅 + 二层挑出钢拉杆透明玻璃雨棚 ----
  const lobbyMat = new THREE.MeshStandardMaterial({ map: makeGlassTexture('lobby'), roughness: .2, metalness: .4, color: '#dbeafe', emissive: '#3b82f6', emissiveIntensity: 0 });
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(1.35, 7.25, 13.4), lobbyMat); lobby.position.set(126.5, 3.78, 63.8); g.add(lobby);
  const dkFrame = new THREE.MeshStandardMaterial({ color: '#202b34', roughness: .36, metalness: .68 });
  for (let i = 0; i <= 5; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.11, 7.2, .11), dkFrame); bar.position.set(127.21, 3.78, 57.2 + i * 2.68); g.add(bar); }
  for (const y of [.44, 3.36, 7.26]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, 13.45), dkFrame); bar.position.set(127.2, y, 63.8); g.add(bar); }
  // 落地门厅入口：玻璃双门 + 拉手/栏杆踏步
  const doorGlassMat = new THREE.MeshStandardMaterial({ color: '#31536b', roughness: .16, metalness: .38, transparent: true, opacity: .68 });
  for (const dz of [-.68, .68]) { const dr = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.65, 1.24), doorGlassMat); dr.position.set(127.29, 1.77, 65.0 + dz); g.add(dr); const hd = new THREE.Mesh(new THREE.BoxGeometry(.07, .72, .06), toStone('#cbd5e1')); hd.position.set(127.36, 1.62, 65.0 + dz - (dz > 0 ? .16 : -.16)); g.add(hd); }
  for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(.6 - i * .16, .15, 3.2), toStone('#c4bfb4')); st.position.set(127.45 + i * .2, .075 + i * .15, 65.0); g.add(st); }
  // 钢拉杆雨棚：透明玻璃 + 外挑钢框 + 斜拉杆（真实照片非常醒目）
  const glassCanopyMat = new THREE.MeshStandardMaterial({ color: '#b7d9e8', roughness: .08, metalness: .18, transparent: true, opacity: .4, side: THREE.DoubleSide, depthWrite: false });
  const canZ = 63.8, canW = 11.8, canL = 4.2, canX = 128.45, canY = 5.42;
  const can = new THREE.Mesh(new THREE.BoxGeometry(canL, .075, canW), glassCanopyMat); can.position.set(canX, canY, canZ); can.renderOrder = 2; g.add(can);
  for (const dz of [-canW / 2, canW / 2, -1.95, 1.95]) { const b = new THREE.Mesh(new THREE.BoxGeometry(canL, .11, .1), dkFrame); b.position.set(canX, canY - .05, canZ + dz); g.add(b); }
  for (const dx of [-canL / 2, canL / 2, 0]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.11, .1, canW), dkFrame); b.position.set(canX + dx, canY - .05, canZ); g.add(b); }
  const steel = new THREE.MeshStandardMaterial({ color: '#64707c', roughness: .34, metalness: .82 });
  for (const zz of [canZ - 4.6, canZ - 1.6, canZ + 1.6, canZ + 4.6]) cylinderRod(g, new THREE.Vector3(127.02, 8.25, zz), new THREE.Vector3(canX + 1.7, canY + .08, zz), .045, steel);
  for (const zz of [canZ - 4.6, canZ + 4.6]) cylinderRod(g, new THREE.Vector3(127.02, 6.2, zz), new THREE.Vector3(canX + 1.9, canY + .05, zz), .055, steel);

  // ---- 开放式双石柱：暖灰花岗岩 + 挑檐帽 + 外侧斜坡石护翼 + 红底金边竖排灯箱 ----
  const granite = new THREE.MeshStandardMaterial({ map: makeGraniteTexture(1), roughness: .72, metalness: .03 });
  const graniteDark = new THREE.MeshStandardMaterial({ map: makeGraniteTexture(2), color: '#a7a297', roughness: .8 });
  const pillarZ = [EAST_GATE_CENTER_V - 6.2, EAST_GATE_CENTER_V + 6.2];
  const couplets = ['李馥桃芳衍水助澜启鹏程', '龙腾虎跃书山有路达青云'];
  const glowMats: THREE.MeshStandardMaterial[] = [];
  pillarZ.forEach((pz, i) => {
    const px = 129.0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.55, .32, 1.58), graniteDark); base.position.set(px, .16, pz); g.add(base);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.56, 1.13), granite); shaft.position.set(px, 2.02, pz); g.add(shaft);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.42, .18, 1.46), graniteDark); lip.position.set(px, 3.86, pz); g.add(lip);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, .2, 1.34), granite); cap.position.set(px, 4.04, pz); g.add(cap);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(.94, .28, 4), graniteDark); roof.rotation.y = Math.PI / 4; roof.position.set(px, 4.28, pz); g.add(roof);
    // 外侧斜坡石护翼（面向街的两端各一块，迎街侧有折线）
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, .65), granite); wing.position.set(px - .1, 1.1, pz + (i === 0 ? -1.12 : 1.12)); wing.rotation.x = (i === 0 ? 1 : -1) * .28; g.add(wing);
    // 红底金边竖排灯箱：自发光暖光，不新增任何 PointLight
    const tex = makeVerticalCouplet(couplets[i], i);
    const lm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffd58a'), emissiveIntensity: .22, roughness: .42, metalness: .04 });
    glowMats.push(lm);
    const box = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.88, .62), new THREE.MeshStandardMaterial({ color: '#631c1c', roughness: .5 })); box.position.set(px + .57, 2.14, pz); g.add(box);
    const lightbox = new THREE.Mesh(new THREE.PlaneGeometry(.54, 2.7), lm); lightbox.rotation.y = Math.PI / 2; lightbox.position.set(px + .616, 2.14, pz); g.add(lightbox);
    physics.addBoxCollider(px, pz, 1.35, 1.35, 0, 4.2, '东校门花岗岩石柱');
  });
  // 校门柱间门槛线/石条（可走，不加碰撞）
  const sill = new THREE.Mesh(new THREE.BoxGeometry(.45, .08, 12.4), graniteDark); sill.position.set(129.0, .08, 67); g.add(sill);

  // ---- 银灰不锈钢交叉网格电动伸缩门：常开约 5.4m，留出南半幅 6m+ 通行口；InstancedMesh 1 次 draw ----
  const gateMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: .26, metalness: .86 });
  const gateStart = 67.25, gateEnd = 72.55, cell = .59; const posts = Math.round((gateEnd - gateStart) / cell);
  const mats: THREE.Matrix4[] = []; const dummy = new THREE.Object3D(); const bx = 129.0, gy = .16;
  for (let i = 0; i <= posts; i++) {
    const z = gateStart + i * (gateEnd - gateStart) / posts; dummy.position.set(bx, gy + .86, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(.055, 1.72, .055); dummy.updateMatrix(); mats.push(dummy.matrix.clone());
    if (i < posts) {
      const z2 = gateStart + (i + 1) * (gateEnd - gateStart) / posts;
      for (const rev of [false, true]) {
        const ya = gy + (rev ? 1.62 : .12), yb = gy + (rev ? .12 : 1.62); const len = Math.hypot(z2 - z, yb - ya);
        dummy.position.set(bx + (rev ? .04 : -.04), (ya + yb) / 2, (z + z2) / 2); dummy.rotation.set(Math.atan2(z2 - z, yb - ya), 0, 0); dummy.scale.set(.036, len, .036); dummy.updateMatrix(); mats.push(dummy.matrix.clone());
      }
    }
  }
  const gateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gateMat, mats.length); mats.forEach((m, i) => gateInst.setMatrixAt(i, m)); gateInst.instanceMatrix.needsUpdate = true; g.add(gateInst);
  const head = new THREE.Mesh(new THREE.BoxGeometry(.22, 1.82, .46), new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: .3, metalness: .8 })); head.position.set(bx, gy + .9, gateStart - .14); g.add(head);
  const ledMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ff2d2d', emissiveIntensity: 1.4, roughness: .35 }); const led = new THREE.Mesh(new THREE.BoxGeometry(.08, .16, .26), ledMat); led.position.set(bx + .15, gy + 1.38, gateStart - .14); g.add(led);

  // ---- 门前明黄色斜交叉网格禁停标线 ----
  const markTex = canvasTex(512, 512, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 12; ctx.globalAlpha = .93; ctx.strokeRect(10, 10, W - 20, H - 20);
    for (let k = -8; k < 16; k++) { ctx.beginPath(); ctx.moveTo(k * 64, 0); ctx.lineTo(k * 64 + H, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(k * 64, H); ctx.lineTo(k * 64 + H, 0); ctx.stroke(); }
  });
  markTex.wrapS = markTex.wrapT = THREE.ClampToEdgeWrapping;
  const markMat = new THREE.MeshBasicMaterial({ map: markTex, transparent: true, opacity: .94, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 13.2), markMat); mark.rotation.x = -Math.PI / 2; mark.position.set(133.1, .185, 67.0); mark.renderOrder = 3; g.add(mark);

  // ---- 一排 7 颗灰色球形阻车石墩（InstancedMesh）----
  const stoneMat = new THREE.MeshStandardMaterial({ map: makeGraniteTexture(4), color: '#9da1a4', roughness: .88, metalness: .02 });
  const bollardPos: Array<[number, number]> = [[131.05, 60.8], [131.2, 62.8], [131.25, 64.8], [131.2, 66.8], [131.1, 68.8], [130.95, 70.8], [130.8, 72.8]];
  const bollards = new THREE.InstancedMesh(new THREE.SphereGeometry(.33, 14, 10), stoneMat, bollardPos.length);
  bollardPos.forEach(([u, v], i) => { dummy.position.set(u, .34, v); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, .94 + (i % 2) * .04, 1); dummy.updateMatrix(); bollards.setMatrixAt(i, dummy.matrix); }); bollards.instanceMatrix.needsUpdate = true; g.add(bollards);

  // ---- 活动铁马护栏（不锈钢/深灰钢管 A 字架，放在门南侧人行道旁，不挡通道）----
  const railMat = new THREE.MeshStandardMaterial({ color: '#5b6470', roughness: .48, metalness: .55 });
  const railMats: THREE.Matrix4[] = [];
  for (const cz of [58.6, 60.3]) {
    for (const yy of [.42, .95]) { dummy.position.set(130.4, yy, cz); dummy.rotation.set(0, 0, 0); dummy.scale.set(.055, 2.15, .055); dummy.updateMatrix(); railMats.push(dummy.matrix.clone()); }
    for (let i = 0; i < 7; i++) { dummy.position.set(130.05, .68 + (i % 2) * .08, cz - 1.02 + i * .34); dummy.rotation.set(.38 * (i % 2 ? 1 : -1), 0, 0); dummy.scale.set(.042, 1.45, .042); dummy.updateMatrix(); railMats.push(dummy.matrix.clone()); }
  }
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), railMat, railMats.length); railMats.forEach((m, i) => rails.setMatrixAt(i, m)); rails.instanceMatrix.needsUpdate = true; g.add(rails);

  // ---- 北侧黄褐原石校名石 + 红底白字「家长等待区」立牌 ----
  const rockTex = canvasTex(256, 256, (ctx, W, H) => { ctx.fillStyle = '#b58f66'; ctx.fillRect(0, 0, W, H); for (let i = 0; i < 900; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,225,170,.17)' : 'rgba(80,48,25,.16)'; ctx.fillRect((i * 53) % W, (i * 89) % H, 2 + i % 6, 2 + i % 4); } });
  const rockMat = new THREE.MeshStandardMaterial({ map: rockTex, roughness: .96, metalness: 0 });
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), rockMat); rock.scale.set(1.1, 1.36, 1.76); rock.rotation.set(.1, .3, .05); rock.position.set(130.2, 1.38, 54.8); g.add(rock);
  const waitTex = makePlateTexture('家长等待区', '#dc2626', '#ffffff', 512, 180);
  const waitBoard = new THREE.Mesh(new THREE.PlaneGeometry(3.25, 1.1), new THREE.MeshBasicMaterial({ map: waitTex, toneMapped: false })); waitBoard.rotation.y = Math.PI / 2; waitBoard.position.set(130.35, 1.55, 53.4); g.add(waitBoard);
  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: .5, metalness: .5 });
  for (const dz of [-1.25, 1.25]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.25, .07), postMat); p.position.set(130.29, .63, 53.4 + dz); g.add(p); }

  // ---- 南侧红底展板「崇德尚美 开智养正」----
  const sloganTex = makePlateTexture('崇德尚美\n开智养正', '#9f1d1d', '#fef3c7', 512, 330);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.38), new THREE.MeshStandardMaterial({ map: sloganTex, roughness: .68, emissive: '#ffd68a', emissiveIntensity: .05 })); board.rotation.y = Math.PI / 2; board.position.set(128.9, 1.42, 82.8); g.add(board);
  for (const dz of [-1.55, 1.55]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.09, 2.45, .09), postMat); p.position.set(128.86, 1.22, 82.8 + dz); g.add(p); }

  nightCallbacks.push((isNight) => {
    facadeMat.emissiveIntensity = isNight ? .24 : 0; facadeMat.emissiveMap = isNight ? facadeNight : null; facadeMat.needsUpdate = true;
    lobbyMat.emissiveIntensity = isNight ? .08 : 0;
    glowMats.forEach((m) => { m.emissiveIntensity = isNight ? 1.28 : .22; });
    ledMat.emissiveIntensity = isNight ? 2.4 : 1.25;
  });
  campusGroup.add(g);
  return g;
}

function toStone(color: string): THREE.MeshStandardMaterial { return new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .02 }); }
