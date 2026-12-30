import * as THREE from 'three';
import { DAYU_PATCH, dayuGroundHeight } from './dayuDistrict';

/**
 * 区域卫星正射底图（大峪片区 + 太子城滨河片区）
 * ------------------------------------------------------------------------------------
 * 数据：pipeline/fetch_open_geo.py sat → static-data/sat_dayu.jpg / sat_riverside.jpg（Esri World Imagery，z=17）
 * 关键点：不是悬空的平面，而是**贴着地形画**——
 *   · 大峪：与 dayuDistrict 的地形补片同网格（860×800m，32×32 段），顶点取 dayuGroundHeight，平铺在台地/融合坡面上；
 *   · 滨河：与 terrainAndCity 的 1800m 地形网格同算法（18m 格、对角剖分，terrainMeshY），每 9m 采一次
 *     —— 并避开校园正射影像矩形（那里由原有的 z18 校园底图负责，地形上还挖了两个地下入口的洞，绝不能被盖住）。
 * 贴图异步加载成功后才显示；加载失败保持隐藏（静态站缺少图片时不会出现一块白板）。
 *
 * v0.15 合龙（默认开启，带自建区遮罩）：
 *   · 卫片本身来自 Esri z17（大峪 1505×1167m / 滨河 1505×1334m，1024px 级），与真实路网/真实建筑对齐；
 *   · 我们的校区/大峪十字路/滨河景观带是「示意坐标」，与卫片有几十米误差。直接用 alphaMap 把自建区
 *     （DAYU_SAT_MASK_OUT / RIVERSIDE_SAT_MASK_OUT）从卫片里抠掉——自建区露出自己的手绘/铺装/水面，
 *     其余城区铺真实影像，既消灭「白盒/白水泥」的空白底，也不出现真实学校叠在自建操场上的重影；
 *   · `?satregional=0` 或 `setRegionalSat(false)` 回到纯手绘地面；`?satregional=1` 现为默认效果（幂等）。
 *   · 尚未解决：大峪/滨河自建路网仍非真实坐标（规划 v1.0 配准），所以遮罩外只做背景肌理，不承载可玩碰撞。
 */

export interface RegionalSatMeta {
  name: string;
  zoom?: number;
  w: number;
  h: number;
  file: string;
  source?: string;
  boundsENU: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    widthM: number;
    depthM: number;
    centerX?: number;
    centerZ?: number;
  };
}

export interface RegionalSatLayerSpec {
  meta: RegionalSatMeta;
  /** 完整可请求地址（asset('static-data/sat_xxx.jpg')） */
  imageUrl: string;
}

export interface RegionalSatBasemapResult {
  group: THREE.Group;
  layers: Array<{ name: string; mesh: THREE.Mesh; isReady: () => boolean }>;
}

const TERRAIN_HALF = 900;
const TERRAIN_SEG = 100;
const TERRAIN_CELL = (TERRAIN_HALF * 2) / TERRAIN_SEG;

/** 校园 z18 正射底图覆盖的世界矩形（= static-data/satellite_meta.json 的 boundsENU） */
const CAMPUS_ORTHO = { minX: -247.15, maxX: 326.97, minZ: -318.8, maxZ: 254.35 } as const;

/**
 * 实景对照层的「自建区遮罩」（黑色=隐藏卫片，露出我们自己的手绘地面/道路）。
 * 自建路网/校区是示意坐标，与真实卫片并未配准（详见 HANDOFF_DSH §13.2）：
 * 若让卫片直接铺到手绘路面下面，就会在操场/马路上看见「真实学校的幽灵底图」。
 * 做法：卫片只负责自建区以外的真实城市肌理；自建区（校区/路/铺装）保持自己的材质，边界用 alphaTest 硬切。
 */
const DAYU_SAT_MASK_OUT: Array<[number, number, number, number]> = [
  [1160, 1505, 1395, 1745], // 自建大峪一中校区（含真实学校轮廓外扩）
  [900, 1700, 1325, 1347], // 滨河南路
  [1290, 1700, 1380, 1396], // 一中街
  [1520, 1536, 1388, 1740], // 育龙路
  [1282, 1298, 1336, 1388], // 一中街西连接段
  [1560, 1592, 1352, 1372], // 停车场
];
/** 滨河：自建的翠溪路/枫叶广场/滨河步道/富虹酒店景观带整体先用自绘地面；外围真实城市肌理用卫片 */
const RIVERSIDE_SAT_MASK_OUT: Array<[number, number, number, number]> = [
  [-690, -40, 140, 515],
];

function createMask(meta: RegionalSatMeta, rects: Array<[number, number, number, number]>): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#000000';
  const b = meta.boundsENU;
  for (const [x0, x1, z0, z1] of rects) {
    const px0 = ((x0 - b.minX) / b.widthM) * S;
    const px1 = ((x1 - b.minX) / b.widthM) * S;
    const py0 = ((z0 - b.minZ) / b.depthM) * S;
    const py1 = ((z1 - b.minZ) / b.depthM) * S;
    ctx.fillRect(px0, py0, px1 - px0, py1 - py0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 与 terrainAndCity.ts 的 PlaneGeometry(1800,1800,100,100) 完全一致的网格表面高度（见 taizichengRiverside.ts 同名函数） */
function terrainMeshY(getHeight: (x: number, z: number) => number, x: number, z: number): number {
  const fx = (x + TERRAIN_HALF) / TERRAIN_CELL;
  const fz = (z + TERRAIN_HALF) / TERRAIN_CELL;
  const i = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(fx)));
  const j = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(fz)));
  const u = Math.min(1, Math.max(0, fx - i));
  const v = Math.min(1, Math.max(0, fz - j));
  const x0 = -TERRAIN_HALF + i * TERRAIN_CELL;
  const z0 = -TERRAIN_HALF + j * TERRAIN_CELL;
  const h00 = getHeight(x0, z0);
  const h10 = getHeight(x0 + TERRAIN_CELL, z0);
  const h01 = getHeight(x0, z0 + TERRAIN_CELL);
  const h11 = getHeight(x0 + TERRAIN_CELL, z0 + TERRAIN_CELL);
  if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
  return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}

/** 大峪：与 dayuDistrict.buildTerrainPatch 同规格的 32×32 网格，逐顶点贴合台地高度 */
function buildDayuDrape(meta: RegionalSatMeta, material: THREE.Material): THREE.Mesh {
  const W = DAYU_PATCH.maxX - DAYU_PATCH.minX;
  const D = DAYU_PATCH.maxZ - DAYU_PATCH.minZ;
  const SEG = 32;
  const geo = new THREE.PlaneGeometry(W, D, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  geo.translate((DAYU_PATCH.minX + DAYU_PATCH.maxX) / 2, 0, (DAYU_PATCH.minZ + DAYU_PATCH.maxZ) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const b = meta.boundsENU;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, dayuGroundHeight(x, z) + 0.01);
    // 贴图北在上：z 越小（越北）v 越接近 1
    uv.setXY(i, (x - b.minX) / b.widthM, 1 - (z - b.minZ) / b.depthM);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'sat_drape_dayu';
  mesh.receiveShadow = false;
  return mesh;
}

/** 滨河：在给定世界矩形内铺一张 9m 网格的贴地膜，y 取 18m 地形网格的真实表面 */
function buildRiversidePatch(
  meta: RegionalSatMeta,
  material: THREE.Material,
  baseHeight: (x: number, z: number) => number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  step = 9
): THREE.BufferGeometry | null {
  if (x1 - x0 < 1 || z1 - z0 < 1) return null;
  const nx = Math.max(1, Math.ceil((x1 - x0) / step));
  const nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const b = meta.boundsENU;
  for (let j = 0; j <= nz; j++) {
    const z = z0 + ((z1 - z0) * j) / nz;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      positions.push(x, terrainMeshY(baseHeight, x, z) + 0.01, z);
      uvs.push((x - b.minX) / b.widthM, 1 - (z - b.minZ) / b.depthM);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b2 = (j + 1) * (nx + 1) + i;
      const c = (j + 1) * (nx + 1) + i + 1;
      const d = j * (nx + 1) + i + 1;
      indices.push(a, b2, d, b2, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildRiversideDrape(
  meta: RegionalSatMeta,
  material: THREE.Material,
  baseHeight: (x: number, z: number) => number
): THREE.Mesh {
  const b = meta.boundsENU;
  // 只铺在有地形网格的 1800m 范围内
  const x0 = Math.max(-TERRAIN_HALF, b.minX) + 0.01;
  const x1 = Math.min(TERRAIN_HALF, b.maxX) - 0.01;
  const z0 = Math.max(-TERRAIN_HALF, b.minZ) + 0.01;
  const z1 = Math.min(TERRAIN_HALF, b.maxZ) - 0.01;
  // 避开校园正射影像矩形：拆成 西条 / 东条 / 南块（必要时再加北条）
  const ex0 = Math.max(x0, Math.min(x1, CAMPUS_ORTHO.minX));
  const ex1 = Math.max(x0, Math.min(x1, CAMPUS_ORTHO.maxX));
  const ez0 = Math.max(z0, Math.min(z1, CAMPUS_ORTHO.minZ));
  const ez1 = Math.max(z0, Math.min(z1, CAMPUS_ORTHO.maxZ));
  const geos: THREE.BufferGeometry[] = [];
  const push = (g: THREE.BufferGeometry | null) => { if (g) geos.push(g); };
  if (ex0 > x0) push(buildRiversidePatch(meta, material, baseHeight, x0, ex0, z0, z1));
  if (ex1 < x1) push(buildRiversidePatch(meta, material, baseHeight, ex1, x1, z0, z1));
  if (ez1 < z1) push(buildRiversidePatch(meta, material, baseHeight, ex0, ex1, ez1, z1));
  if (ez0 > z0) push(buildRiversidePatch(meta, material, baseHeight, ex0, ex1, z0, ez0));
  if (!geos.length) throw new Error('riverside satellite drape has no area');
  // 手工合并（都带 position/uv/index，不需额外依赖）
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;
  for (const g of geos) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      uvs.push(u.getX(i), u.getY(i));
    }
    const idx = g.getIndex()!;
    for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + vOff);
    vOff += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = 'sat_drape_riverside';
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * 建立所有区域卫星贴地层。传进来的 baseHeight 必须是「未叠加道路抬升」的地形采样器
 * （即 createDayuHeightSampler(createElevationSampler(chunk))），否则贴地膜会被道路高度带起来盖住路面。
 */
export function buildRegionalSatBasemaps(
  scene: THREE.Scene,
  baseHeight: (x: number, z: number) => number,
  specs: RegionalSatLayerSpec[],
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): RegionalSatBasemapResult | null {
  const valid = specs.filter((s) => s?.meta?.boundsENU && s.meta.boundsENU.widthM > 50 && s.meta.boundsENU.depthM > 50 && s.imageUrl);
  if (!valid.length) return null;

  const group = new THREE.Group();
  group.name = 'regional_sat_basemaps';
  const loader = new THREE.TextureLoader();
  const layers: RegionalSatBasemapResult['layers'] = [];
  const materials: THREE.MeshBasicMaterial[] = [];

  for (const { meta, imageUrl } of valid) {
    const material = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    if (meta.name === 'dayu') {
      material.alphaMap = createMask(meta, DAYU_SAT_MASK_OUT);
      material.alphaTest = 0.5;
    } else if (meta.name === 'riverside') {
      material.alphaMap = createMask(meta, RIVERSIDE_SAT_MASK_OUT);
      material.alphaTest = 0.5;
    }
    const mesh = meta.name === 'dayu'
      ? buildDayuDrape(meta, material)
      : meta.name === 'riverside'
        ? buildRiversideDrape(meta, material, baseHeight)
        : null;
    if (!mesh) continue;
    mesh.visible = false;
    mesh.frustumCulled = false;
    materials.push(material);
    group.add(mesh);
    let ready = false;
    loader.load(
      imageUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        material.map = tex;
        material.needsUpdate = true;
        ready = true;
        mesh.visible = true;
      },
      undefined,
      () => {
        console.warn('[Benxi3D] regional satellite texture failed to load:', imageUrl);
      }
    );
    layers.push({ name: meta.name, mesh, isReady: () => ready });
  }

  if (!layers.length) return null;
  nightCallbacks.push((isNight, isRainy) => {
    const c = isNight ? '#4b5563' : isRainy ? '#aab3bf' : '#ffffff';
    for (const m of materials) m.color.set(c);
  });
  scene.add(group);
  return { group, layers };
}
