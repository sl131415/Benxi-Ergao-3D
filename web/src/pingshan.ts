import * as THREE from 'three';
import { asset } from './assetPath';
import './pingshan.css';
import { createPooledLight, installLightPool, updateLightPool, getLightPoolStats } from './render/lightPool';
import { TeleportModal, injectTeleportStyles } from './ui/teleportModal';

/**
 * Benxi3D v0.16 · 平山区「三校片区」独立可玩地图
 * ------------------------------------------------------------------------------------
 * 与现实明山区（太子城/大峪）相隔约 3.3–3.6km，不做道路硬拼；从明山区页面顶部 🚌 按钮进入，
 * 通过传送动画/会话记录完成「明山 ⇄ 平山」往返。
 *
 * 数据：
 *   · 世界原点：lat 41.29070 / lon 123.77340（本溪高中与实验中学之间），坐标 x 东 / z 南（米）。
 *   · 地面：Esri World Imagery z17 正射（pipeline/fetch_pingshan_geo.py 抓取，1536×1497）。
 *   · 路网：OSM 真实道路（Overpass）；校园轮廓：本溪高中/本溪市实验中学来自 OSM amenity=school 边界。
 *   · 展望学校：OSM 未收录；按官方注册地址「明山区环山路8号」+ 2022 规划公示「环山路旁保留展望学校建筑」
 *     在正射图上定位到环山路北侧、距路约 15–23m 的带红色跑道校园（约 x=-108,z=1150），轮廓为人工描摹，置信度中高。
 *   · 三校建筑为风格化建模（非测绘级复原）：本溪高中按官网列出的教学楼/实验楼/体育馆/心新书院/校史馆；
 *     实验中学按初中校园形态；展望学校按民办校园形态（教学综合楼/艺术楼/实验楼/标准化操场）。
 */
interface Meta { w: number; h: number; boundsENU: { minX: number; maxX: number; minZ: number; maxZ: number; widthM: number; depthM: number }; }
interface OsmItem { id: number; tags: Record<string, string>; local: Array<[number, number]>; }
interface OsmData { buildings: OsmItem[]; roads: OsmItem[]; landuse: OsmItem[]; }
type P2 = [number, number];
interface CampusDef { id: string; name: string; short: string; color: string; accent: string; poly: P2[]; center: P2; gate: { x: number; z: number; rot: number }; }
interface Collider { cx: number; cz: number; hw: number; hd: number; rot: number; }

async function bootPingshan() {
const $app = document.getElementById('ps-app')!;
$app.innerHTML = [
  '<div class="ps-loading" id="ps-loading"><div class="ps-ring"></div><b>正在抵达 · 平山区三校片区</b><small>加载 Esri 正射 / OSM 路网 / 三校模型…</small></div>',
  '<div class="ps-hud" id="ps-hud">',
  '  <header class="ps-title"><div class="ps-kicker">BENXI 3D · v0.16 · PINGSHAN</div><h1>平山区 · 三校片区</h1>',
  '    <p><b>本溪市高级中学</b>（东明路91号） · <b>本溪市实验中学</b>（师范街3号） · <b>本溪市展望学校</b>（环山路8号）<br>明山区太子城 ⇄ 平山区三校：独立地图瓦片，校车传送往返。</p></header>',
  '  <div class="ps-actions">',
  '    <button class="ps-btn" id="ps-ride" title="校车动画后返回明山区">◀ 校车返回 · 明山区</button>',
  '    <div class="ps-minimap-wrap"><canvas id="ps-minimap" width="344" height="344"></canvas><div class="ps-map-cap"><span>三校片区地图</span><span id="ps-coord">--</span></div></div>',
  '  </div>',
  '  <div class="ps-region-badge">平山区 · 真实路网 + 三校建模 · 明山区存档保留</div>',
  '  <aside class="ps-info" id="ps-info"><div class="ps-info-k" id="ps-info-k">校园档案 · 官方公开信息</div><b id="ps-info-name"></b><ul id="ps-info-list"></ul></aside>',
  '  <div class="ps-stick" id="ps-stick"><div class="ps-knob" id="ps-knob"></div></div>',
  '  <div class="ps-bottom"><button class="ps-prompt" id="ps-prompt">按 E / 点这里 · 乘校车返回明山区</button>',
  '    <div class="ps-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 漫步　<kbd>Shift</kbd> 奔跑　拖动鼠标 环视　<kbd>E</kbd> 传送回明山　<kbd>R</kbd> 回枢纽</div></div>',
  '</div>',
  '<div class="ps-toast" id="ps-toast"></div>',
  '<div class="ps-warp" id="ps-warp"><b id="ps-warp-title">正在乘校车返回明山区…</b><span class="ps-warp-sub">穿过太子城隧道 · 明山区存档保留</span></div>',
].join('\n');

const hud = document.getElementById('ps-hud')!;
const loading = document.getElementById('ps-loading')!;
const toastEl = document.getElementById('ps-toast')!;
function toast(msg: string, ms = 3600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ------------------------------------------------------------------------------------
// 1. 数据
// ------------------------------------------------------------------------------------
const [meta, osm] = await Promise.all([
  fetch(asset('static-data/pingshan/pingshan_meta.json')).then((r) => r.json() as Promise<Meta>),
  fetch(asset('static-data/pingshan/open_osm_pingshan.json')).then((r) => r.json() as Promise<OsmData>),
]).catch((e) => { throw new Error('平山数据加载失败: ' + String(e)); });

const REALM: Record<string, Meta> = { pingshan: meta };
void REALM;

/** 三校轮廓：两所公办校来自 OSM 真实 school 用地；展望学校为卫星图人工描摹轮廓（中高置信度） */
const CAMPUSES: CampusDef[] = [
  {
    id: 'benxi_high', name: '本溪市高级中学', short: '本溪高中', color: '#cdc7b4', accent: '#b03a2e',
    poly: [[34.03, -49.9], [202.51, 47.45], [261.71, -36.9], [243.15, -88.02], [95.74, -162.03]],
    center: [145, -57], gate: { x: 108, z: -4, rot: 0.05 },
  },
  {
    id: 'experimental', name: '本溪市实验中学', short: '实验中学', color: '#d0c8b3', accent: '#be4b72',
    poly: [[-67.81, 82.68], [-155.85, 32.56], [-191.22, 31.67], [-191.56, 46.34], [-243.4, 45.01], [-268.81, 89.68], [-120.07, 174.25]],
    center: [-163, 73], gate: { x: -128, z: 172, rot: 0.38 },
  },
  {
    id: 'zhanwang', name: '本溪市展望学校', short: '展望学校', color: '#cbc9bb', accent: '#0e7490',
    poly: [[-195, 1012], [-82, 1000], [6, 1058], [35, 1135], [18, 1235], [-35, 1272], [-170, 1262], [-226, 1185], [-230, 1078]],
    center: [-108, 1140], gate: { x: -205, z: 1120, rot: 1.1 },
  },
];

/** 走到校门约 26m 内弹出的校园档案（仅采用教育局/学校官网等可核实的公开信息；不写网络传闻的班均/占地冲突数字） */
const SCHOOL_FACTS: Record<string, string[]> = {
  benxi_high: [
    '平山区东明路91号 · 主校区（高三年级）',
    '1953 年成立 · 辽宁省首批重点高中/示范性普通高中',
    '主校区占地 47,350㎡ · 建筑面积 23,747㎡',
    '官网列教学楼/实验楼/体育馆/校史馆；心新书院为主楼内报告厅，不单列楼',
    '在校生约 3000 人 / 60 个教学班 / 教职工 282 人',
  ],
  experimental: [
    '平山区师范街3号 · 公办初中',
    '本溪市教育局直属学校 · 电话 024-43228711',
    '同街相邻：本溪市实验小学（师范街7号）',
    '平山街道被称为「教育之乡」的重点院校之一',
  ],
  zhanwang: [
    '明山区环山路8号 · 民办初、高中（原展望国际学校）',
    '与本溪高中同处东明/环山路教育片区，距本溪高中约 1km',
    '校园在环山路北侧、平顶山一侧；轮廓据官方地址+正射影像人工描摹',
    '教学综合楼 / 艺术楼 / 实验楼 / 行政楼 / 标准化操场为风格化建模',
  ],
};

// ------------------------------------------------------------------------------------
// 2. Three renderer / scene / camera / lights
// ------------------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.domElement.className = 'ps-canvas';
renderer.domElement.tabIndex = 0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
$app.insertBefore(renderer.domElement, $app.firstChild);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#8ec9ec');
scene.fog = new THREE.Fog('#b8dbf0', 520, 2100);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 4200);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight('#ffffff', '#7b8a90', 1.75));
const sun = new THREE.DirectionalLight('#fff2d8', 2.35);
sun.position.set(-260, 520, 300);
scene.add(sun);
const fill = new THREE.DirectionalLight('#cfe8ff', 0.55);
fill.position.set(300, 220, -360);
scene.add(fill);
installLightPool(scene, { size: 1 });

const runtimeErrors: string[] = [];
window.addEventListener('error', (e) => { runtimeErrors.push(String(e.message || e)); });

// ------------------------------------------------------------------------------------
// 3. 工具：贴图 / 建筑 / 标牌 / 树
// ------------------------------------------------------------------------------------
function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath();
}

const colliders: Collider[] = [];
const buildingsInfo: Array<{ name: string; campus: string; x: number; z: number; w: number; d: number; h: number; rot: number }> = [];
const facadeCache = new Map<string, HTMLCanvasElement>();
function facadeTile(wall: string, glass: string): HTMLCanvasElement {
  const key = wall + '|' + glass;
  const hit = facadeCache.get(key); if (hit) return hit;
  const [c, ctx] = mkCanvas(128, 128);
  ctx.fillStyle = wall; ctx.fillRect(0, 0, 128, 128);
  // 楼层分隔 + 顶部檐口
  ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fillRect(0, 124, 128, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, 0, 128, 5);
  // 一扇窗：玻璃渐变 + 竖梃 + 窗台
  const g = ctx.createLinearGradient(0, 20, 0, 100);
  g.addColorStop(0, '#bfe3f5'); g.addColorStop(0.38, glass); g.addColorStop(1, '#17324a');
  ctx.fillStyle = '#eef2f5'; roundRect(ctx, 16, 20, 96, 82, 4); ctx.fill();
  ctx.fillStyle = g; roundRect(ctx, 22, 26, 84, 70, 3); ctx.fill();
  ctx.fillStyle = 'rgba(232,240,245,0.86)'; ctx.fillRect(62, 26, 4, 70);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(22, 26); ctx.lineTo(48, 26); ctx.lineTo(34, 96); ctx.lineTo(22, 96); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(19, 21, 90, 3);
  facadeCache.set(key, c);
  return c;
}
function cloneTile(base: HTMLCanvasElement, rx: number, ry: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(base);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(Math.max(1, rx), Math.max(1, ry));
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
function makeTextSprite(text: string, sub: string, accent: string, worldWidth: number): THREE.Sprite {
  const [c, ctx] = mkCanvas(768, 192);
  ctx.fillStyle = 'rgba(8,17,32,0.82)'; roundRect(ctx, 8, 20, 752, 150, 40); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 4; roundRect(ctx, 8, 20, 752, 150, 40); ctx.stroke();
  ctx.fillStyle = accent; roundRect(ctx, 32, 52, 10, 88, 5); ctx.fill();
  ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
  ctx.font = '800 60px "Microsoft YaHei","PingFang SC",sans-serif';
  ctx.fillText(text, 64, sub ? 76 : 96);
  if (sub) { ctx.font = '500 29px "Microsoft YaHei","PingFang SC",sans-serif'; ctx.fillStyle = 'rgba(226,242,255,0.88)'; ctx.fillText(sub, 66, 136); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(worldWidth, worldWidth * (192 / 768), 1);
  sp.renderOrder = 30;
  return sp;
}

interface BuildingOpts { name?: string; sub?: string; campusId: string; x: number; z: number; w: number; d: number; floors: number; rot?: number; wall: string; roof: string; glass?: string; label?: boolean; labelWidth?: number; solid?: boolean; roofCap?: boolean; }
function addBuilding(o: BuildingOpts): THREE.Group {
  const floorH = 3.35;
  const h = o.floors * floorH;
  const rot = o.rot ?? 0;
  const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = rot;
  const tile = facadeTile(o.wall, o.glass || '#35617d');
  const tX = cloneTile(tile, Math.max(1, Math.round(o.d / 3.25)), o.floors);
  const tZ = cloneTile(tile, Math.max(1, Math.round(o.w / 3.25)), o.floors);
  const mkMat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, color: '#ffffff', roughness: 0.78, metalness: 0.03 });
  const roofMat = new THREE.MeshStandardMaterial({ color: o.roof, roughness: 0.82, metalness: 0.04 });
  const mX = mkMat(tX), mZ = mkMat(tZ);
  const box = new THREE.Mesh(new THREE.BoxGeometry(o.w, h, o.d), [mX, mX, roofMat, roofMat, mZ, mZ]);
  box.position.y = h / 2;
  g.add(box);
  // 基座（防飘）+ 屋顶挑檐 + 女儿墙色带
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.7, 0.55, o.d + 0.7), new THREE.MeshStandardMaterial({ color: '#a79f93', roughness: 0.9 }));
  plinth.position.y = 0.27; g.add(plinth);
  const eave = new THREE.Mesh(new THREE.BoxGeometry(o.w + 1.3, 0.55, o.d + 1.3), new THREE.MeshStandardMaterial({ color: o.roof, roughness: 0.8 }));
  eave.position.y = h + 0.27; g.add(eave);
  if (o.roofCap !== false) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.42, 0.9, o.d * 0.42), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 }));
    cap.position.y = h + 0.9; cap.position.x = o.w * 0.16; g.add(cap);
  }
  // 正面门厅（局部 +z 面）
  const doorW = Math.min(5.2, o.w * 0.22);
  const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, 2.5, 0.3), new THREE.MeshStandardMaterial({ color: '#243447', roughness: 0.4, metalness: 0.2 }));
  door.position.set(0, 1.3, o.d / 2 + 0.15); g.add(door);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.2, 0.22, 1.4), new THREE.MeshStandardMaterial({ color: o.roof, roughness: 0.7 }));
  awning.position.set(0, 2.85, o.d / 2 + 0.65); g.add(awning);
  if (o.name && o.label !== false) {
    const sp = makeTextSprite(o.name, o.sub || '', o.roof, o.labelWidth || Math.min(26, Math.max(14, o.w * 0.42)));
    sp.position.set(0, h + 4.0, 0); g.add(sp);
  }
  scene.add(g);
  if (o.solid !== false) colliders.push({ cx: o.x, cz: o.z, hw: o.w / 2 + 0.3, hd: o.d / 2 + 0.3, rot });
  buildingsInfo.push({ name: o.name || '(配套)', campus: o.campusId, x: o.x, z: o.z, w: o.w, d: o.d, h, rot });
  return g;
}

function makeGate(campus: CampusDef, sub: string) {
  const g = new THREE.Group(); g.position.set(campus.gate.x, 0, campus.gate.z); g.rotation.y = campus.gate.rot; scene.add(g);
  const stone = new THREE.MeshStandardMaterial({ color: '#e7dfd0', roughness: 0.8 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.45, 4.9, 1.45), stone); p.position.set(sx * 4.8, 2.45, 0); g.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 1.9), new THREE.MeshStandardMaterial({ color: campus.accent, roughness: 0.7 })); cap.position.set(sx * 4.8, 5.05, 0); g.add(cap);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(11.1, 1.55, 1.1), stone); beam.position.set(0, 5.65, 0); g.add(beam);
  const [c, ctx] = mkCanvas(1024, 180);
  ctx.fillStyle = campus.accent; roundRect(ctx, 4, 4, 1016, 172, 16); ctx.fill();
  ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 5; roundRect(ctx, 14, 14, 996, 152, 12); ctx.stroke();
  ctx.fillStyle = '#fff7d6'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.font = '800 86px "Microsoft YaHei","STKaiti","KaiTi",serif'; ctx.fillText(campus.name, 512, 73);
  ctx.font = '500 30px "Microsoft YaHei",sans-serif'; ctx.fillStyle = '#fef3c7'; ctx.fillText(sub, 512, 140);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.9, 1.9), signMat); sign.position.set(0, 5.68, 0.57); g.add(sign);
  const signBack = sign.clone(); signBack.rotation.y = Math.PI; signBack.position.z = -0.57; g.add(signBack);
  // 门前校名石/花坛
  const pot = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.55, 1.4), new THREE.MeshStandardMaterial({ color: '#9b958a', roughness: 0.9 })); pot.position.set(0, 0.275, 2.6); g.add(pot);
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 1.0), new THREE.MeshStandardMaterial({ color: '#3f7d4e', roughness: 0.95 })); hedge.position.set(0, 0.9, 2.6); g.add(hedge);
  // 校名石碑（金色立体字用贴图）
  const [sc, sctx] = mkCanvas(512, 160);
  sctx.fillStyle = '#35302b'; roundRect(sctx, 4, 4, 504, 152, 16); sctx.fill();
  sctx.strokeStyle = '#d6b36a'; sctx.lineWidth = 4; roundRect(sctx, 12, 12, 488, 136, 12); sctx.stroke();
  sctx.fillStyle = '#f1d58c'; sctx.textAlign = 'center'; sctx.textBaseline = 'middle'; sctx.font = '800 72px "STKaiti","KaiTi","Microsoft YaHei",serif'; sctx.fillText(campus.short, 256, 84);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; st.needsUpdate = true;
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 1.1), new THREE.MeshBasicMaterial({ map: st, transparent: true })); slab.position.set(0, 2.25, 2.6); g.add(slab);
}

// 树（InstancedMesh：树干 1 + 树冠 1）
const treeSpots: Array<{ x: number; z: number; s: number; c: number }> = [];
function addTree(x: number, z: number, s = 1, c = 0) { treeSpots.push({ x, z, s, c }); }
function buildTrees() {
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.8, 6); trunkGeo.translate(0, 1.4, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.85, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.95 });
  const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeSpots.length);
  const d = new THREE.Object3D(); const col = new THREE.Color();
  const palette = ['#3f7f46', '#4b9152', '#3b7a48', '#5a9b4d', '#2f7040', '#6a9f52'];
  treeSpots.forEach((t, i) => {
    d.position.set(t.x, 0, t.z); d.rotation.set(0, i * 1.31, 0); d.scale.set(t.s, t.s * 1.05, t.s); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
    d.position.set(t.x, 3.15 * t.s + 0.75 * t.s, t.z); d.rotation.set(0.1 * (i % 3), i * 0.9, 0); d.scale.set(t.s * 1.1, t.s * 1.28, t.s * 1.1); d.updateMatrix(); crowns.setMatrixAt(i, d.matrix);
    crowns.setColorAt(i, col.set(palette[(i + t.c) % palette.length]));
  });
  trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.castShadow = false; crowns.castShadow = false;
  scene.add(trunks, crowns);
}

// ------------------------------------------------------------------------------------
// 4. 世界：正射底图 + 真实 OSM 道路
// ------------------------------------------------------------------------------------
const worldGroup = new THREE.Group(); worldGroup.name = 'pingshan_world'; scene.add(worldGroup);
// v1.0.0：Terrarium z14 DEM → 平山局部起伏；谷底基准145m；三校用地平整到0，周边自然过渡保留环山路山坡
type DemFile = { cols: number; rows: number; values: number[][] };
const dem = await fetch(asset('static-data/pingshan/pingshan_dem.json')).then((r) => r.json() as Promise<DemFile>);
const DEM_BASE = 145;
function demRaw(x: number, z: number): number {
  const fx = Math.max(0, Math.min(dem.cols - 1, (x - b.minX) / (b.maxX - b.minX) * (dem.cols - 1)));
  const fz = Math.max(0, Math.min(dem.rows - 1, (z - b.minZ) / (b.maxZ - b.minZ) * (dem.rows - 1)));
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const a = dem.values[iz]?.[ix] ?? DEM_BASE, c = dem.values[iz]?.[Math.min(dem.cols - 1, ix + 1)] ?? a;
  const d = dem.values[Math.min(dem.rows - 1, iz + 1)]?.[ix] ?? a, e = dem.values[Math.min(dem.rows - 1, iz + 1)]?.[Math.min(dem.cols - 1, ix + 1)] ?? c;
  return a + (c - a) * tx + (d - a) * tz + (a - c - d + e) * tx * tz;
}
function terrainY(x: number, z: number): number {
  let y = Math.max(-5, demRaw(x, z) - DEM_BASE);
  for (const c of CAMPUSES) { const dist = Math.hypot(x - c.center[0], z - c.center[1]); const inner = c.id === 'zhanwang' ? 175 : 190, outer = inner + 170; if (dist < outer) { let k = Math.max(0, Math.min(1, (dist - inner) / (outer - inner))); k = k * k * (3 - 2 * k); y *= k; if (dist <= inner) return 0; } }
  return y;
}
const b = meta.boundsENU;
{
  const tex = await new THREE.TextureLoader().loadAsync(asset('static-data/pingshan/sat_pingshan.jpg'));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
  const geo = new THREE.BufferGeometry(); const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j < dem.rows; j++) for (let i = 0; i < dem.cols; i++) { const u = i / (dem.cols - 1), v = j / (dem.rows - 1); const x = b.minX + u * (b.maxX - b.minX), z = b.minZ + v * (b.maxZ - b.minZ); pos.push(x, terrainY(x, z), z); uv.push(u, 1 - v); }
  for (let j = 0; j < dem.rows - 1; j++) for (let i = 0; i < dem.cols - 1; i++) { const a = j * dem.cols + i, c = a + 1, d = a + dem.cols, e = d + 1; idx.push(a, d, c, c, d, e); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: .97, metalness: 0 })); ground.name = 'pingshan_sat_ground_dem'; worldGroup.add(ground);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshBasicMaterial({ color: '#687d79' })); under.rotation.x = -Math.PI / 2; under.position.y = -48; worldGroup.add(under);
}

// OSM 真实道路 → 连续深色带（只覆盖车行/步行主要等级，保留正射细节）
{
  const styles: Record<string, number> = { motorway: 18, trunk: 16, primary: 12, secondary: 10, tertiary: 8.4, residential: 6.2, unclassified: 6, service: 4.4, living_street: 4.5, pedestrian: 4, footway: 2.4, path: 2.2, cycleway: 2.6, steps: 2.6 };
  const pos: number[] = []; const idx: number[] = [];
  let vi = 0;
  for (const r of osm.roads) {
    const hw = (styles[r.tags.highway] ?? 3.2) / 2;
    if (hw < 1.5) continue;
    const pts = r.local.filter((p, i) => i === 0 || Math.hypot(p[0] - r.local[i - 1][0], p[1] - r.local[i - 1][1]) > 0.05);
    if (pts.length < 2) continue;
    const y = 0.045 + (r.tags.highway === 'footway' || r.tags.highway === 'pedestrian' ? 0.012 : 0);
    let base = vi;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)], cur = pts[i];
      let tx = next[0] - prev[0], tz = next[1] - prev[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const lx = cur[0] + nx * hw, lz = cur[1] + nz * hw, rx = cur[0] - nx * hw, rz = cur[1] - nz * hw; pos.push(lx, terrainY(lx, lz) + y, lz, rx, terrainY(rx, rz) + y, rz); vi += 2;
    }
    for (let i = 0; i < pts.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const roads = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#334155', transparent: true, opacity: 0.52, depthWrite: false, side: THREE.DoubleSide }));
  roads.name = 'pingshan_osm_roads'; roads.renderOrder = 1; worldGroup.add(roads);
}

// ------------------------------------------------------------------------------------
// 5. 三校：校园地面 + 操场 + 建模
// ------------------------------------------------------------------------------------
// 5.0 周边 OSM 建筑 → 单 BufferGeometry/单材质/1 DrawCall；窗格贴图×vertexColors；逐栋贴 DEM；剔除三校多边形
let osmBuildingCount = 0;
{
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = []; let vo = 0;
  const wallCols = ['#d8c9ad', '#c2cad0', '#e2d4b8', '#aebbc4', '#cdbfa7', '#d9cdbb']; const roofCols = ['#7b6b5a', '#65737d', '#8a7560', '#596978', '#9a8670'];
  const insidePoly = (x: number, z: number, poly: P2[]): boolean => { let inn = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)) inn = !inn; } return inn; };
  const c2 = document.createElement('canvas'); c2.width = 64; c2.height = 64; const g2 = c2.getContext('2d')!; g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, 64, 64); g2.fillStyle = '#71869a'; g2.fillRect(8, 13, 18, 32); g2.fillRect(36, 13, 18, 32); g2.fillStyle = '#b7d7e8'; g2.globalAlpha = .36; g2.fillRect(10, 15, 5, 28); g2.fillStyle = '#445566'; g2.globalAlpha = 1; g2.fillRect(0, 0, 64, 7); g2.fillRect(0, 57, 64, 7); const wt = new THREE.CanvasTexture(c2); wt.colorSpace = THREE.SRGBColorSpace; wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
  osm.buildings.forEach((bld, bi) => {
    const pts = bld.local; if (!pts || pts.length < 3) return; let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length; if (CAMPUSES.some((c) => insidePoly(cx, cz, c.poly))) return;
    const tags = bld.tags as Record<string, string>; const lv = Number(tags['building:levels']); let floors = Number.isFinite(lv) && lv > 0 ? lv : (tags.building === 'hospital' ? 7 : tags.building === 'residential' ? 6 : 5); floors = Math.max(2, Math.min(12, floors));
    const h = floors * 3.25 + 0.5, base = terrainY(cx, cz) - 0.15, wc = new THREE.Color(wallCols[bi % wallCols.length]), rc = new THREE.Color(roofCols[(bi * 3) % roofCols.length]); let run = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], d = pts[(i + 1) % pts.length], dx = d[0] - a[0], dz = d[1] - a[1], len = Math.hypot(dx, dz); if (len < .4) continue; const u0 = run / 4.6, u1 = (run + len) / 4.6; run += len;
      pos.push(a[0], base, a[1], d[0], base, d[1], d[0], base + h, d[1], a[0], base + h, a[1]); uv.push(u0, 0, u1, 0, u1, h / 3.25, u0, h / 3.25);
      for (let k = 0; k < 4; k++) { const m = k < 2 ? .78 : 1.0; col.push(wc.r * m, wc.g * m, wc.b * m); } idx.push(vo, vo + 1, vo + 2, vo, vo + 2, vo + 3); vo += 4; }
    try { const contour = pts.map((p) => new THREE.Vector2(p[0], p[1])); const tris = THREE.ShapeUtils.triangulateShape(contour, []); const rb = vo; for (const p of pts) { pos.push(p[0], base + h + .08, p[1]); col.push(rc.r, rc.g, rc.b); uv.push(.02, .02); } for (const [a, b, c] of tris) idx.push(rb + a, rb + c, rb + b); vo += pts.length; } catch { /* skip roof */ }
    osmBuildingCount++;
  });
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx); bg.computeVertexNormals();
  const bm = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: wt, vertexColors: true, side: THREE.DoubleSide })); bm.name = 'pingshan_osm_city_single_mesh'; bm.castShadow = false; bm.receiveShadow = false; worldGroup.add(bm);
}

function polygonMesh(poly: P2[], y: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y; return m;
}
function ellipseLine(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); }
function trackTexture(trackColor: string, grassA: string, grassB: string, lanes: number): THREE.CanvasTexture {
  const W = 640, H = 384; const [c, ctx] = mkCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // 外跑道椭圆
  const orx = W * 0.485, ory = H * 0.475, irx = orx * 0.68, iry = ory * 0.68;
  ctx.fillStyle = trackColor; ctx.beginPath(); ctx.ellipse(W / 2, H / 2, orx, ory, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  for (let i = 0; i <= lanes; i++) { const t = 0.685 + i * (1 - 0.685) / lanes; ellipseLine(ctx, W / 2, H / 2, W * 0.485 * t, H * 0.475 * t); }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ellipseLine(ctx, W / 2, H / 2, irx, iry);
  // 内场草
  const g = ctx.createLinearGradient(0, H * 0.17, 0, H * 0.83); g.addColorStop(0, grassA); g.addColorStop(1, grassB);
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(W / 2, H / 2, irx, iry, 0, 0, Math.PI * 2); ctx.fill();
  // 足球场条纹 + 白线
  ctx.save(); ctx.beginPath(); ctx.ellipse(W / 2, H / 2, irx * 0.985, iry * 0.985, 0, 0, Math.PI * 2); ctx.clip();
  for (let i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.065)'; ctx.fillRect(W * 0.17 + i * W * 0.066, H * 0.15, W * 0.066, H * 0.7); }
  ctx.restore();
  trackPx.push(Array.from(ctx.getImageData(W / 2, H / 2, 1, 1).data));
  ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 2.4;
  const fx0 = W * 0.235, fx1 = W * 0.765, fy0 = H * 0.255, fy1 = H * 0.745;
  ctx.strokeRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
  ctx.beginPath(); ctx.moveTo(W / 2, fy0); ctx.lineTo(W / 2, fy1); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, H * 0.112, 0, Math.PI * 2); ctx.stroke();
  // 禁区 + 球门
  ctx.strokeRect(fx0, H * 0.37, W * 0.082, H * 0.26); ctx.strokeRect(fx1 - W * 0.082, H * 0.37, W * 0.082, H * 0.26);
  ctx.strokeRect(fx0, H * 0.425, W * 0.028, H * 0.15); ctx.strokeRect(fx1 - W * 0.028, H * 0.425, W * 0.028, H * 0.15);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.needsUpdate = true; return tex;
}
function addTrack(x: number, z: number, rx: number, rz: number, rot: number, trackColor: string, grassA: string, grassB: string) {
  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2);
  geo.rotateX(-Math.PI / 2); geo.rotateY(rot);
  // alphaTest 的不透明渲染队列：透明队列 + depthWrite:false 会被带 polygonOffset 的校园地面抢先/排序异常，操场整块消失
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: trackTexture(trackColor, grassA, grassB, 6), transparent: false, alphaTest: 0.5, depthWrite: true, side: THREE.DoubleSide }));
  // 地面校园多边形带 polygonOffset（把深度往镜头拉），操场必须抬到足够高才不会被它盖住；0.26m 远高于地面且仍像贴地
  mesh.position.set(x, 0.26, z); mesh.renderOrder = 3; mesh.name = 'campus_track'; scene.add(mesh); trackDebug.push({ x, z, rx, rz, rot }); return mesh;
}
const trackDebug: Array<{ x: number; z: number; rx: number; rz: number; rot: number }> = [];
const trackPx: number[][] = [];

// 5.1 校园地面覆盖（不透明换掉正射里的老屋顶/杂色，建筑是我们自己建模的）
for (const c of CAMPUSES) {
  // 注意：校园地面不要用 polygonOffset——它会把深度大幅往镜头拉，在俯视角把仅高 0.2m 的操场跑道整块盖掉（实测过的坑）
  const gm = polygonMesh(c.poly, 0.06, new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.95, metalness: 0 }));
  gm.name = 'campus_ground_' + c.id; scene.add(gm);
  const pts = c.poly.map(([x, z]) => new THREE.Vector3(x, 0.12, z)); pts.push(pts[0].clone());
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c.accent, transparent: true, opacity: 0.85 }));
  scene.add(line);
  const lbl = makeTextSprite(c.name, c.id === 'benxi_high' ? '平山区东明路91号 · 官网：省首批重点高中/示范性高中' : c.id === 'experimental' ? '平山区师范街3号 · 公办初中' : '明山区环山路8号 · 民办初、高中', c.accent, c.id === 'benxi_high' ? 38 : 34);
  lbl.position.set(c.center[0], c.id === 'zhanwang' ? 24 : 27, c.center[1]); scene.add(lbl);
}

// ------------------------------------------------------------------------------------
// 6. 三校建筑（风格化；官方列出的建筑名才用作楼名）
// ------------------------------------------------------------------------------------
// —— 本溪市高级中学（主校区，高三；官网：教学楼1栋、实验楼1栋、体育馆、心新书院、校史馆）——
addTrack(145, -28, 82, 50, -0.28, '#a84638', '#4c9a5d', '#377e4d');
addBuilding({ campusId: 'benxi_high', name: '教学楼', sub: '高三 · 5F', x: 102, z: -116, w: 78, d: 18, floors: 5, rot: -0.52, wall: '#efe3cd', roof: '#9e3d33', glass: '#37617b' });
addBuilding({ campusId: 'benxi_high', name: '实验楼', sub: '物化生实验室', x: 206, z: -88, w: 48, d: 16, floors: 4, rot: -0.52, wall: '#e2e8ee', roof: '#475c70', glass: '#2e6588' });
addBuilding({ campusId: 'benxi_high', name: '体育馆', sub: '室内馆', x: 212, z: -32, w: 42, d: 30, floors: 2, rot: -0.52, wall: '#dfe7ea', roof: '#b45309', glass: '#386b7c', labelWidth: 20 });
addBuilding({ campusId: 'benxi_high', name: '校史馆', sub: '七十载 · 1953—', x: 246, z: -164, w: 19, d: 13, floors: 1, rot: -0.52, wall: '#f1e6d2', roof: '#7f1d1d', glass: '#4a6b7c', labelWidth: 16, roofCap: false });
makeGate(CAMPUSES[0], '辽宁省首批重点高中 · 1953 年建校');

// —— 本溪市实验中学（初中；平山区师范街3号）——
addTrack(-158, 96, 68, 36, 0.24, '#c0614f', '#4d9a64', '#3a8252');
addBuilding({ campusId: 'experimental', name: '教学楼', sub: '初中部', x: -166, z: 45, w: 76, d: 15, floors: 5, rot: 0.06, wall: '#f0e2d0', roof: '#b34460', glass: '#37617b' });
addBuilding({ campusId: 'experimental', name: '实验楼', sub: '理化生探究', x: -101, z: 112, w: 26, d: 17, floors: 4, rot: 0.45, wall: '#e9eef2', roof: '#8b3a52', glass: '#2f6c8e', labelWidth: 18 });
addBuilding({ campusId: 'experimental', name: '综合楼', sub: '艺术 · 社团', x: -232, z: 72, w: 28, d: 16, floors: 4, rot: 0.25, wall: '#eadfcd', roof: '#a14a63', glass: '#3a6480', labelWidth: 19 });
addBuilding({ campusId: 'experimental', name: '体育馆', sub: '', x: -86, z: 94, w: 22, d: 20, floors: 2, rot: 0.12, wall: '#dfe8ed', roof: '#a34457', glass: '#356b84', labelWidth: 15 });
makeGate(CAMPUSES[1], '公办初中 · 平山区师范街3号');

// —— 本溪市展望学校（民办初、高中；明山区环山路8号）——
addTrack(-116, 1146, 68, 39, 0.48, '#9f3e3a', '#4d9c60', '#3b8050');
addBuilding({ campusId: 'zhanwang', name: '教学综合楼', sub: '民办初、高中 · 展望', x: -24, z: 1112, w: 46, d: 16, floors: 4, rot: 0.48, wall: '#f2f5f7', roof: '#0f6178', glass: '#2f91b5', labelWidth: 23 });
addBuilding({ campusId: 'zhanwang', name: '艺术楼', sub: '画室 · 琴房 · 排练厅', x: -132, z: 1228, w: 32, d: 15, floors: 3, rot: 0.48, wall: '#c46750', roof: '#7f1d1d', glass: '#31536b', labelWidth: 18 });
addBuilding({ campusId: 'zhanwang', name: '', x: -154, z: 1212, w: 13, d: 27, floors: 3, rot: 0.48, wall: '#c46750', roof: '#7f1d1d', glass: '#31536b' });
addBuilding({ campusId: 'zhanwang', name: '实验楼', sub: '高中部实验室', x: -57, z: 1058, w: 30, d: 13, floors: 3, rot: 0.48, wall: '#ece8e1', roof: '#b45309', glass: '#357596', labelWidth: 18 });
addBuilding({ campusId: 'zhanwang', name: '行政楼', sub: '', x: -194, z: 1178, w: 23, d: 13, floors: 3, rot: 0.48, wall: '#e7e2d8', roof: '#64748b', glass: '#38627a', labelWidth: 15 });
makeGate(CAMPUSES[2], '民办初、高中 · 明山区环山路8号');

// 绿化：校园周边行道树 + 校内庭院树（避开教学楼/操场大致区域）
for (const [x, z, s] of [
  [-70, 40, 1.0], [-52, 28, 0.9], [-30, 44, 1.0], [-10, 22, 0.9], [18, 18, 1.05], [30, 58, 0.95], [-58, 118, 0.9], [-8, 140, 1.0],
  [-276, 95, 1.0], [-280, 72, 0.9], [-256, 40, 0.95], [-250, 104, 0.9], [-206, 122, 0.9], [-195, 150, 0.95], [-86, 158, 0.9], [-76, 70, 0.85],
  [22, -32, 1.0], [40, -92, 0.95], [70, -150, 0.9], [110, -160, 0.95], [180, -150, 0.9], [250, -92, 0.95], [272, -22, 0.9], [235, 28, 1.0], [180, 54, 0.9], [60, 12, 0.95],
  [-238, 1070, 1.0], [-215, 1048, 0.9], [-10, 1040, 0.95], [28, 1070, 0.95], [42, 1160, 1.0], [36, 1228, 0.9], [-10, 1272, 0.9], [-186, 1270, 0.95], [-238, 1168, 0.9],
] as Array<[number, number, number]>) addTree(x, z, s, Math.round(x + z));
for (let i = 0; i < 26; i++) { // 环山路 / 高中街 / 东明路三条线补充行道树（让开三校枢纽→本溪高中正门的中央视线）
  addTree(-210 - i * 1.2, 1042 + i * 3.4, 0.8 + (i % 2) * 0.1, i + 2);
  addTree(40 + i * 4.6, -60 - i * 0.1, 0.72 + (i % 2) * 0.08, i + 1);
}
buildTrees();

// ------------------------------------------------------------------------------------
// 7. 传送枢纽（平山侧校车）
// ------------------------------------------------------------------------------------
const PORTAL = { x: -30, z: 67 };
const portalGroup = new THREE.Group(); portalGroup.position.set(PORTAL.x, 0, PORTAL.z); scene.add(portalGroup);
{
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.16, 48), new THREE.MeshStandardMaterial({ color: '#0c4a6e', roughness: 0.35, metalness: 0.35, emissive: '#0ea5e9', emissiveIntensity: 0.35 })); pad.position.y = 0.12; portalGroup.add(pad);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#67e8f9' });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.16, 8, 64), ringMat); ring1.rotation.x = Math.PI / 2; ring1.position.y = 0.26; ring1.name = 'portal_ring'; portalGroup.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.09, 8, 48), new THREE.MeshBasicMaterial({ color: '#bae6fd' })); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.28; portalGroup.add(ring2);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 4.0, 9, 32, 1, true), beamMat); beam.position.y = 4.6; portalGroup.add(beam);
  // 校车站牌
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.8, 8), new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.4, roughness: 0.4 })); pole.position.set(5.3, 2.4, 0); portalGroup.add(pole);
  const [bc, bctx] = mkCanvas(512, 384);
  bctx.fillStyle = '#0c4a6e'; roundRect(bctx, 6, 6, 500, 372, 28); bctx.fill(); bctx.strokeStyle = '#7dd3fc'; bctx.lineWidth = 6; roundRect(bctx, 14, 14, 484, 356, 24); bctx.stroke();
  bctx.fillStyle = '#fde68a'; bctx.textAlign = 'center'; bctx.font = '800 72px "Microsoft YaHei",sans-serif'; bctx.fillText('校车 · 传送', 256, 118);
  bctx.fillStyle = '#e0f2fe'; bctx.font = '700 50px "Microsoft YaHei",sans-serif'; bctx.fillText('明山区 · 太子城', 256, 206);
  bctx.font = '500 36px "Microsoft YaHei",sans-serif'; bctx.fillText('本溪二高 → 三校片区', 256, 278);
  bctx.fillStyle = '#7dd3fc'; bctx.font = '600 28px "Microsoft YaHei",sans-serif'; bctx.fillText('按 E / 点提示 · 即刻发车', 256, 338);
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8; bt.needsUpdate = true;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.95), new THREE.MeshBasicMaterial({ map: bt, transparent: true, side: THREE.DoubleSide })); board.position.set(5.3, 4.35, 0.02); portalGroup.add(board);
  const lbl = makeTextSprite('平山 · 三校枢纽', '校车传送 ⇄ 明山区太子城', '#0ea5e9', 22); lbl.position.set(0, 8.6, 0); portalGroup.add(lbl);
  const l2 = createPooledLight('#67e8f9', 22, 26, 2); l2.position.set(0, 3.2, 0); portalGroup.add(l2);
}

// ------------------------------------------------------------------------------------
// 8. 玩家 / 输入 / 传送
// ------------------------------------------------------------------------------------
const player = { x: PORTAL.x + 2.5, z: PORTAL.z + 6.2, yaw: -0.86, pitch: -0.02 };
const START = { x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch };
function gateSpawn(c: CampusDef) {
  // 校门牌朝向局部 +z，门前 9m 站定、面向校门（?spawn=benxi_high/experimental/zhanwang 直送）
  const fx = c.gate.x + Math.sin(c.gate.rot) * 9;
  const fz = c.gate.z + Math.cos(c.gate.rot) * 9;
  return { x: fx, z: fz, yaw: Math.atan2(-(c.gate.x - fx), -(c.gate.z - fz)), pitch: 0 };
}
const SPAWN_POINTS: Record<string, { x: number; z: number; yaw: number; pitch: number }> = {
  hub: { x: START.x, z: START.z, yaw: START.yaw, pitch: START.pitch },
  benxi_high: gateSpawn(CAMPUSES[0]), experimental: gateSpawn(CAMPUSES[1]), zhanwang: gateSpawn(CAMPUSES[2]),
};
const EYE = 1.68;
const keys = new Set<string>();
let debugCam: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
let touchMove = { x: 0, y: 0 };
let moving = false;
let warping = false;

function collides(x: number, z: number): boolean {
  const R = 0.42;
  for (const c of colliders) {
    const dx = x - c.cx, dz = z - c.cz;
    const cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    const u = dx * cs - dz * sn, v = dx * sn + dz * cs;
    if (Math.abs(u) < c.hw + R && Math.abs(v) < c.hd + R) return true;
  }
  return false;
}
function setPose(x: number, z: number, yaw?: number, pitch?: number) {
  player.x = x; player.z = z; if (yaw !== undefined) player.yaw = yaw; if (pitch !== undefined) player.pitch = pitch; debugCam = null;
}
function resetToStart() { debugCam = null; setPose(START.x, START.z, START.yaw, START.pitch); toast('已回到平山三校枢纽'); }

function goBackToMingshan(via = 'bus') {
  if (warping) return;
  warping = true;
  try { sessionStorage.setItem('benxi3d.regionTransfer', JSON.stringify({ from: 'pingshan', to: 'mingshan', via, at: Date.now(), playerAt: { x: player.x, z: player.z, yaw: player.yaw } })); } catch { /* ignore */ }
  document.getElementById('ps-warp-title')!.textContent = '正在乘校车返回明山区…';
  document.getElementById('ps-warp')!.classList.add('active');
  window.setTimeout(() => { location.href = './index.html?from=pingshan'; }, 420);
}

window.addEventListener('keydown', (e) => {
  const k = e.code;
  keys.add(k);
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
  if (k === 'KeyE' && Math.hypot(player.x - PORTAL.x, player.z - PORTAL.z) < 10) goBackToMingshan('E');
  if (k === 'KeyR') resetToStart();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// 鼠标/触摸拖拽环视（不使用指针锁，桌面与手机同一路径）
{
  const el = renderer.domElement; let drag: { id: number; x: number; y: number } | null = null;
  el.addEventListener('pointerdown', (e) => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
  el.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; player.yaw -= dx * 0.0036; player.pitch = Math.max(-1.2, Math.min(1.0, player.pitch - dy * 0.003)); debugCam = null; });
  const end = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
}

// 触屏层：左摇杆 + 右侧空白拖拽；窄屏或粗指针自动显示
{
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (isTouch) document.body.classList.add('ps-touch');
  const stick = document.getElementById('ps-stick')!, knob = document.getElementById('ps-knob')!;
  let pid: number | null = null;
  const apply = (e: PointerEvent) => {
    const r = stick.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy; const maxR = r.width * 0.33; const len = Math.hypot(dx, dy); if (len > maxR) { dx *= maxR / len; dy *= maxR / len; }
    knob.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`;
    let nx = dx / maxR, ny = -dy / maxR; const mag = Math.hypot(nx, ny); if (mag < 0.14) { nx = 0; ny = 0; }
    touchMove.x = nx; touchMove.y = ny; debugCam = null;
  };
  const reset = () => { pid = null; touchMove.x = 0; touchMove.y = 0; knob.style.transform = 'translate(0px,0px)'; };
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); pid = e.pointerId; try { stick.setPointerCapture(pid); } catch { /* ignore */ } apply(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === pid) apply(e); });
  stick.addEventListener('pointerup', (e) => { if (e.pointerId === pid) reset(); }); stick.addEventListener('pointercancel', reset); stick.addEventListener('lostpointercapture', reset);
}

const promptEl = document.getElementById('ps-prompt')!;
promptEl.addEventListener('click', () => goBackToMingshan('button'));
document.getElementById('ps-ride')!.addEventListener('click', () => goBackToMingshan('button'));
const infoEl = document.getElementById('ps-info')!;
const infoName = document.getElementById('ps-info-name')!;
const infoList = document.getElementById('ps-info-list')!;
const infoK = document.getElementById('ps-info-k')!;
let infoSchool = '';
function updateSchoolInfo() {
  if (debugCam) { if (infoSchool) { infoSchool = ''; infoEl.classList.remove('show'); } return; }
  let hit: CampusDef | null = null; let best = 26;
  for (const c of CAMPUSES) {
    const d = Math.hypot(player.x - c.gate.x, player.z - c.gate.z);
    if (d < best) { best = d; hit = c; }
  }
  const id = hit ? hit.id : '';
  if (id !== infoSchool) {
    infoSchool = id;
    if (hit) {
      infoEl.style.setProperty('--ps-accent', hit.accent);
      infoName.textContent = hit.name;
      infoK.textContent = hit.id === 'zhanwang' ? '校园档案 · 官方登记地址 + 正射影像定位' : '校园档案 · 本溪市教育局 / 学校官网公开信息';
      infoList.innerHTML = (SCHOOL_FACTS[hit.id] || []).map((t) => `<li>${t}</li>`).join('');
    }
  }
  infoEl.classList.toggle('show', Boolean(hit) && !hud.classList.contains('ps-hidden'));
}

// ------------------------------------------------------------------------------------
// 9. 小地图
// ------------------------------------------------------------------------------------
const mm = document.getElementById('ps-minimap') as HTMLCanvasElement;
const mctx = mm.getContext('2d')!;
const MS = mm.width; // 344
const miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = MS;
{
  const c = miniBase.getContext('2d')!;
  c.fillStyle = '#16283a'; c.fillRect(0, 0, MS, MS);
  const map = (x: number, z: number): [number, number] => [((x - b.minX) / b.widthM) * MS, ((z - b.minZ) / b.depthM) * MS];
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const r of osm.roads) {
    const hw = r.tags.highway === 'primary' ? 1.5 : r.tags.highway === 'tertiary' ? 1.0 : 0.55;
    c.strokeStyle = r.tags.highway === 'primary' ? '#94a3b8' : '#5f7388'; c.lineWidth = hw; c.beginPath();
    r.local.forEach((p, i) => { const [u, v] = map(p[0], p[1]); if (i === 0) c.moveTo(u, v); else c.lineTo(u, v); }); c.stroke();
  }
  for (const camp of CAMPUSES) {
    c.beginPath(); camp.poly.forEach((p, i) => { const [u, v] = map(p[0], p[1]); if (i === 0) c.moveTo(u, v); else c.lineTo(u, v); }); c.closePath();
    c.fillStyle = camp.id === 'benxi_high' ? 'rgba(239,128,128,.92)' : camp.id === 'experimental' ? 'rgba(244,114,182,.88)' : 'rgba(34,211,238,.9)'; c.fill();
    c.strokeStyle = '#fff7ed'; c.lineWidth = 1.5; c.stroke();
  }
  // 枢纽约
  const [pu, pv] = map(PORTAL.x, PORTAL.z); c.fillStyle = '#fde047'; c.beginPath(); c.arc(pu, pv, 5, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#0f172a'; c.lineWidth = 1.5; c.stroke();
  c.font = '700 10px "Microsoft YaHei",sans-serif'; c.fillStyle = '#e0f2fe'; c.textAlign = 'center';
  for (const camp of CAMPUSES) { const [u, v] = map(camp.center[0], camp.center[1]); c.fillStyle = 'rgba(2,6,23,.6)'; const tw = c.measureText(camp.short).width + 8; roundRect(c, u - tw / 2, v - 9, tw, 15, 5); c.fill(); c.fillStyle = '#ffffff'; c.fillText(camp.short, u, v + 3); }
}
const coordEl = document.getElementById('ps-coord')!;
let mmTick = 0;

function drawMinimap() {
  mctx.drawImage(miniBase, 0, 0);
  const u = ((player.x - b.minX) / b.widthM) * MS, v = ((player.z - b.minZ) / b.depthM) * MS;
  mctx.save(); mctx.translate(u, v); mctx.rotate(-player.yaw); // yaw=0 面向北(-z)，地图箭头朝上
  mctx.fillStyle = '#fde047'; mctx.strokeStyle = '#0f172a'; mctx.lineWidth = 2;
  mctx.beginPath(); mctx.moveTo(0, -10); mctx.lineTo(7, 8); mctx.lineTo(0, 4); mctx.lineTo(-7, 8); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  coordEl.textContent = `${Math.round(player.x)}, ${Math.round(player.z)}`;
}

// ------------------------------------------------------------------------------------
// 10. 主循环
// ------------------------------------------------------------------------------------
const clock = new THREE.Clock();
let elapsed = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  // 移动
  if (!debugCam) {
    let fw = 0, side = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) fw += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fw -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) side += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) side -= 1;
    fw += touchMove.y; side += touchMove.x;
    const len = Math.hypot(fw, side); if (len > 1) { fw /= len; side /= len; }
    moving = len > 0.04;
    if (moving) {
      const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(touchMove.x, touchMove.y) > 0.92;
      const speed = sprint ? 10.5 : 5.5;
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
      // 相机前向（yaw=0 → -Z）；右向 = (cos yaw, 0, -sin yaw)
      const dx = (-sy * fw + cy * side) * speed * dt;
      const dz = (-cy * fw - sy * side) * speed * dt;
      const nx = Math.max(b.minX + 4, Math.min(b.maxX - 4, player.x + dx));
      const nz = Math.max(b.minZ + 4, Math.min(b.maxZ - 4, player.z + dz));
      if (!collides(nx, nz)) { player.x = nx; player.z = nz; }
      else if (!collides(nx, player.z)) player.x = nx;
      else if (!collides(player.x, nz)) player.z = nz;
    }
    const bob = moving ? Math.sin(elapsed * (keys.has('ShiftLeft') ? 12 : 8.5)) * 0.035 : 0;
    camera.position.set(player.x, terrainY(player.x, player.z) + EYE + bob, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  } else {
    camera.position.copy(debugCam.pos); camera.lookAt(debugCam.look); moving = false;
  }
  // 传送门环旋转 / 呼吸光
  portalGroup.children.forEach((o) => { if (o.name === 'portal_ring') o.rotation.z = elapsed * 0.55; });
  portalGroup.rotation.y = Math.sin(elapsed * 0.4) * 0.02;
  const nearPortal = Math.hypot(player.x - PORTAL.x, player.z - PORTAL.z) < 10;
  if (!debugCam) promptEl.classList.toggle('show', nearPortal && !hud.classList.contains('ps-hidden'));
  else promptEl.classList.remove('show');
  updateSchoolInfo();
  if (mmTick++ % 2 === 0) drawMinimap();
  updateLightPool(camera.position);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

// ------------------------------------------------------------------------------------
// 11. 调试 API（截图 / 自动化验收）
// ------------------------------------------------------------------------------------
const PRESET_VIEWS: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
  overview: { pos: [220, 380, 430], look: [-15, 0, 75] },
  benxi_high: { pos: [315, 88, 130], look: [138, 3, -52] },
  experimental: { pos: [95, 62, 235], look: [-156, 3, 82] },
  zhanwang: { pos: [-390, 58, 1055], look: [-108, 2, 1150] },
  hub: { pos: [-105, 22, 138], look: [-22, 2, 66] },
  street: { pos: [-6, 1.7, 34], look: [110, 8, -55] },
};
const api = {
  ready: true,
  region: 'pingshan',
  version: '0.17.0',
  schools: CAMPUSES.map((c) => ({ id: c.id, name: c.name, short: c.short, center: c.center, gate: c.gate, polygon: c.poly })),
  portals: { mingshan: { href: './index.html?from=pingshan' }, pingshan: PORTAL },
  buildingCount: buildingsInfo.length,
  buildings: buildingsInfo,
  presets: Object.keys(PRESET_VIEWS),
  spawns: Object.keys(SPAWN_POINTS),
  errors: runtimeErrors,
  getPlayer: () => ({ x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch }),
  get infoSchool() { return infoSchool; },
  setPose, resetToStart,
  setPreset(name: string) {
    const v = PRESET_VIEWS[name]; if (!v) return false;
    debugCam = { pos: new THREE.Vector3(...v.pos), look: new THREE.Vector3(...v.look) };
    camera.position.copy(debugCam.pos); camera.lookAt(debugCam.look); return true;
  },
  clearPreset() { debugCam = null; },
  setHudVisible(v: boolean) { hud.classList.toggle('ps-hidden', !v); teleport.setButtonVisible(v); },
  goBackToMingshan,
  getStats: () => ({ ready: true, region: 'pingshan', buildings: buildingsInfo.length, osmBuildings: osmBuildingCount, colliders: colliders.length, trees: treeSpots.length, tracks: trackDebug.length, trackDebug, trackPx, lightPool: getLightPoolStats(), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, errors: runtimeErrors }),
};
(window as unknown as { __PINGSHAN_DEBUG__: typeof api }).__PINGSHAN_DEBUG__ = api;
injectTeleportStyles();
const teleport = new TeleportModal({
  currentRegion: 'pingshan',
  onPick: (p) => { const sp = SPAWN_POINTS[p.spawn || 'hub']; if (sp) { debugCam = null; setPose(sp.x, sp.z, sp.yaw, sp.pitch); Object.assign(START, sp); toast(`🚌 校车直达：${p.name}（${p.sub}）`, 3200); } },
  onCrossRegion: (p) => { document.body.style.transition = 'opacity .4s'; document.body.style.opacity = '0'; window.setTimeout(() => { location.href = `./index.html?from=pingshan&spawn=${p.id}`; }, 400); },
});

// 启动
loading.classList.add('done');
const params = new URLSearchParams(location.search);
{
  const sp = params.get('spawn') || '';
  const target = SPAWN_POINTS[sp];
  if (target) {
    setPose(target.x, target.z, target.yaw, target.pitch);
    Object.assign(START, target);
    const names: Record<string, string> = { hub: '三校枢纽·校车站', benxi_high: '本溪市高级中学（东明路91号）', experimental: '本溪市实验中学（师范街3号）', zhanwang: '本溪市展望学校（环山路8号）' };
    window.setTimeout(() => toast(`已传送至：${names[sp] || sp}`, 4200), 350);
  }
}
if (params.get('from') === 'mingshan') window.setTimeout(() => toast('校车已抵达：平山区 · 三校片区（明山区太子城状态已存档）', 4200), 350);
if (params.get('hud') === '0') hud.classList.add('ps-hidden');
drawMinimap();
frame();
}

bootPingshan().catch((err) => {
  const el = document.getElementById('ps-loading');
  if (el) el.innerHTML = '<b>平山区地图加载失败</b><small>' + String(err && err.message ? err.message : err) + '</small>';
  console.error(err);
});
