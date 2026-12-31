import * as THREE from 'three';
import type { ChunkData, ParcelData, SatelliteMeta } from '../types';
import { localToWorld, worldToLocal } from '../types';
import { toonMat, createNameTagSprite, createTaizichengTowerFacadeTexture } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';
import { UNDERGROUND_ENTRANCES } from './undergroundBuilder';
import { TrafficSystem } from './trafficSystem';
import { buildCampusPerimeterWall } from './campusWall';
import { createRiverWaterSurface } from './waterSurface';
import { createPooledLight } from '../render/lightPool';

export function createElevationSampler(chunk: ChunkData) {
  const { size, bbox, baseElevationM, values } = chunk.elevation;
  const origin = chunk.origin;
  const cb = chunk.campusBoundary.bounds;

  return (worldX: number, worldZ: number): number => {
    const lat = origin.lat - worldZ / origin.metersPerDegLat;
    const lon = origin.lon + worldX / origin.metersPerDegLon;

    const u = Math.min(1, Math.max(0, (lon - bbox.west) / (bbox.east - bbox.west)));
    const v = Math.min(1, Math.max(0, (bbox.north - lat) / (bbox.north - bbox.south)));
    const gx = u * (size - 1);
    const gz = v * (size - 1);
    const c0 = Math.floor(gx);
    const r0 = Math.floor(gz);
    const c1 = Math.min(size - 1, c0 + 1);
    const r1 = Math.min(size - 1, r0 + 1);
    const fx = gx - c0;
    const fz = gz - r0;

    const h0 = values[r0][c0] * (1 - fx) + values[r0][c1] * fx;
    const h1 = values[r1][c0] * (1 - fx) + values[r1][c1] * fx;
    const rawRel = (h0 * (1 - fz) + h1 * fz) - baseElevationM;

    // Keep campus + surrounding Taizicheng apartment block flat so 22 towers & streets align cleanly
    const dist = Math.hypot(worldX - cb.centerX, worldZ - cb.centerZ);
    const blend = Math.min(1, Math.max(0, (dist - 260) / 160));
    const smooth = blend * blend * (3 - 2 * blend);
    return rawRel * smooth;
  };
}

function addRibbon(
  group: THREE.Group,
  points: Array<{ x: number; z: number }>,
  width: number,
  yOffset: number,
  material: THREE.Material,
  getHeight: (x: number, z: number) => number,
  clampDist = 900,
  /** 给材质需要 UV 的 ribbon（水面法线）用：沿程/横向均按 uvScale 米一格展开 */
  uvScale?: number
) {
  if (points.length < 2) return;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  let vi = 0;
  let run = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.hypot(a.x, a.z) > clampDist && Math.hypot(b.x, b.z) > clampDist) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const nx = (-dz / len) * (width / 2);
    const nz = (dx / len) * (width / 2);

    const ya = getHeight(a.x, a.z) + yOffset;
    const yb = getHeight(b.x, b.z) + yOffset;

    positions.push(
      a.x + nx, ya, a.z + nz,
      a.x - nx, ya, a.z - nz,
      b.x + nx, yb, b.z + nz,
      b.x - nx, yb, b.z - nz
    );
    if (uvScale) {
      const u0 = run / uvScale;
      const u1 = (run + len) / uvScale;
      const v1 = width / uvScale;
      uvs.push(u0, 0, u0, v1, u1, 0, u1, v1);
    }
    run += len;
    indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
    vi += 4;
  }

  if (positions.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uvScale) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

/**
 * 连续水面 ribbon（v0.15 治水关键）：旧 addRibbon 对每段折线各画一个独立矩形，
 * 104m 宽水带在拐弯处相邻矩形外张开 → 露出一块块尖三角地形（看似「绿三角戳穿河面」）。
 * 这里改成沿折线逐点求平均切线/法线，左右岸共用同一顶点连成连续三角带：拐弯处无缺口、无重叠闪面。
 * 顶点法线固定朝上（0,1,0）以保证法线贴图/高光方向正确；UV 沿程累计米数，可供 normalMap 滚动。
 */
function addWaterRibbon(
  group: THREE.Group,
  points: Array<{ x: number; z: number }>,
  width: number,
  y: number,
  material: THREE.Material,
  uvScale = 24
): void {
  const pts = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.05);
  const n = pts.length;
  if (n < 2) return;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const half = width / 2;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const cur = pts[i];
    if (i > 0) run += Math.hypot(cur.x - pts[i - 1].x, cur.z - pts[i - 1].z);
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    // 左岸 / 右岸两个顶点（共享于前后两段三角形之间 → 连续无缝）
    positions.push(cur.x + nx * half, y, cur.z + nz * half, cur.x - nx * half, y, cur.z - nz * half);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(run / uvScale, 0, run / uvScale, width / uvScale);
    if (i < n - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'taizi_river_water_ribbon';
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  group.add(mesh);
}

/**
 * Generates a grayscale alphaMap for a horizontal plane rotated by rotation.x = -PI/2.
 * UV (0,1) -> Canvas (0,0) -> (minX, minZ) north-west corner.
 * UV (1,0) -> Canvas (W,H) -> (maxX, maxZ) south-east corner.
 */
function createWorldHoleAlphaMap(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  holeQuadsWorld: Array<Array<{ x: number; z: number }>>,
  size = 1024
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#000000';
  const spanX = Math.max(0.001, maxX - minX);
  const spanZ = Math.max(0.001, maxZ - minZ);
  for (const quad of holeQuadsWorld) {
    ctx.beginPath();
    quad.forEach((p, idx) => {
      const px = ((p.x - minX) / spanX) * size;
      const py = ((p.z - minZ) / spanZ) * size;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface CityBuildResult {
  group: THREE.Group;
  satellitePlane?: THREE.Mesh;
  roadGroup: THREE.Group;
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>;
  beaconLights: THREE.Mesh[];
  traffic: TrafficSystem | null;
  /** 河面 normalMap 滚动动画（主循环每帧传 elapsed 秒） */
  updateWater?: (elapsed: number) => void;
  /** v0.15.5 探针：有 Overture 时跳过的冗余灰盒数 / 仍渲染数 */
  macroBuildings?: { skipped: number; rendered: number };
}

export function buildTerrainAndCity(
  scene: THREE.Scene,
  chunk: ChunkData,
  parcel: ParcelData,
  getHeight: (x: number, z: number) => number,
  satMeta?: SatelliteMeta | null,
  macroData?: any,
  physics?: WalkPhysics,
  /** 真实 Overture 建筑已接入时，旧的 macroData 灰盒楼（98/102 与真楼重叠且未采 DEM）不再渲染 */
  hasRealOverture = false
): CityBuildResult {
  const group = new THREE.Group();
  group.name = 'benxi_city_layer';
  const nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  const beaconLights: THREE.Mesh[] = [];
  let updateWater: ((elapsed: number) => void) | undefined;
  let macroBuildingStats = { skipped: 0, rendered: 0 };

  // Precompute world quads for the two underground stairwell cutouts
  const holeRects = [UNDERGROUND_ENTRANCES.canteen, UNDERGROUND_ENTRANCES.art];
  const holeQuadsWorld = holeRects.map((h) => [
    localToWorld(h.minU, h.minV, parcel.frame),
    localToWorld(h.maxU, h.minV, parcel.frame),
    localToWorld(h.maxU, h.maxV, parcel.frame),
    localToWorld(h.minU, h.maxV, parcel.frame),
  ]);

  // 1. Real-elevation base terrain mesh (1800m x 1800m) with stairwell cutouts
  const terrainGeo = new THREE.PlaneGeometry(1800, 1800, 100, 100);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color('#7aa366');
  const cHigh = new THREE.Color('#4f7854');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getHeight(x, z);
    pos.setY(i, y);
    tmp.lerpColors(cLow, cHigh, Math.min(1, Math.max(0, y / 45)));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  const terrainAlpha = createWorldHoleAlphaMap(-900, 900, -900, 900, holeQuadsWorld, 1024);
  const terrain = new THREE.Mesh(
    terrainGeo,
    toonMat('#ffffff', { vertexColors: true, alphaMap: terrainAlpha, alphaTest: 0.5 })
  );
  terrain.receiveShadow = true;
  group.add(terrain);

  // 2. Georeferenced Esri Z18 ortho satellite ground layer with exact stairwell cutouts
  let satellitePlane: THREE.Mesh | undefined;
  if (satMeta) {
    const loader = new THREE.TextureLoader();
    const tex = loader.load(satMeta.imageUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const b = satMeta.boundsENU;
    const satAlpha = createWorldHoleAlphaMap(b.minX, b.maxX, b.minZ, b.maxZ, holeQuadsWorld, 1024);
    const satMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: '#e5e7eb',
      alphaMap: satAlpha,
      alphaTest: 0.5,
    });
    satellitePlane = new THREE.Mesh(new THREE.PlaneGeometry(b.widthM, b.depthM), satMat);
    satellitePlane.rotation.x = -Math.PI / 2;
    satellitePlane.position.set(b.centerX, 0.06, b.centerZ);
    satellitePlane.receiveShadow = true;
    group.add(satellitePlane);

    nightCallbacks.push((isNight) => {
      satMat.color.set(isNight ? '#4b5563' : '#f1f5f9');
    });
  }

  // 3. （v0.15 清穿帮）旧版 18 座 ConeGeometry「金字塔尖山」已删除——
  //    它们浮在 256×256 AWS 真 DEM 山体前面，是 v0.14 机位里最出戏的假天际线。
  //    现在天际线完全由真实 DEM 地形网格承担；远山冷暖交给 skySystem 的雾色与光照自然融合。

  // 4. OSM Roads + Shendan Railway + Waterways (shown in anime map mode)
  const roadGroup = new THREE.Group();
  const roadMainMat = toonMat('#475569', { side: THREE.DoubleSide });
  const roadSecMat = toonMat('#526072', { side: THREE.DoubleSide });
  for (const r of chunk.roads) {
    const w = r.highway === 'primary' || r.highway === 'motorway' ? 13 : r.highway === 'secondary' ? 11 : 7;
    addRibbon(roadGroup, r.points, w, 0.14, w >= 11 ? roadMainMat : roadSecMat, getHeight);
  }
  const ballastMat = toonMat('#78716c', { side: THREE.DoubleSide });
  const railMat = toonMat('#94a3b8', { side: THREE.DoubleSide });
  for (const rw of chunk.railways) {
    addRibbon(roadGroup, rw.points, 5.2, 0.22, ballastMat, getHeight);
    addRibbon(roadGroup, rw.points, 1.5, 0.30, railMat, getHeight);
  }
  const waterMat = toonMat('#38bdf8', { side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  // 真实 DEM 下的太子河：水面是平的（相对 baseElevationM 的 -14.6m ≈ 海拔 108.4m），只在地形低于水面的河道里露出来
  const RIVER_LEVEL = -14.6;
  const riverSampler = () => RIVER_LEVEL;
  for (const wt of chunk.waterways) {
    addRibbon(roadGroup, wt.points, 96, 0, waterMat, riverSampler as unknown as (x: number, z: number) => number);
  }
  roadGroup.visible = !satMeta;
  group.add(roadGroup);

  // 5. Real Campus Ground Pad with true geometric holes for both underground stairwells!
  const cbPts = chunk.campusBoundary.points;
  const shape = new THREE.Shape();
  cbPts.forEach((p, idx) => {
    if (idx === 0) shape.moveTo(p.x, -p.z);
    else shape.lineTo(p.x, -p.z);
  });
  shape.closePath();

  for (const quad of holeQuadsWorld) {
    const hole = new THREE.Path();
    quad.forEach((p, idx) => {
      if (idx === 0) hole.moveTo(p.x, -p.z);
      else hole.lineTo(p.x, -p.z);
    });
    hole.closePath();
    shape.holes.push(hole);
  }

  const campusFloorGeo = new THREE.ShapeGeometry(shape);
  campusFloorGeo.rotateX(-Math.PI / 2);
  const campusFloorMat = new THREE.MeshStandardMaterial({ color: '#c7cbc2', roughness: 0.85, metalness: 0.05 });
  const campusFloor = new THREE.Mesh(campusFloorGeo, campusFloorMat);
  campusFloor.position.y = 0.10;
  campusFloor.receiveShadow = true;
  group.add(campusFloor);

  nightCallbacks.push((isNight, isRainy) => {
    campusFloorMat.color.set(isRainy ? '#2e333a' : isNight ? '#525964' : '#c7cbc2');
    campusFloorMat.roughness = isRainy ? 0.18 : 0.85;
    campusFloorMat.metalness = isRainy ? 0.35 : 0.05;
  });

  // 校园围墙 2.0（v0.9）：米白实体墙 + 红砖方柱 + 矛尖铁艺栅栏，双校门 & 地下食堂南口楼梯精确留口
  buildCampusPerimeterWall(group, chunk, parcel);

  // 6. Iconic Surrounding Fuhong Taizicheng High-Rise Towers (warm European orange-red roofs + obstacle beacons!)
  const cityRotGroup = new THREE.Group();
  cityRotGroup.position.set(parcel.frame.originX, 0, parcel.frame.originZ);
  cityRotGroup.rotation.y = parcel.frame.rotationY;

  const orangeRoofMat = toonMat('#c46246');
  const darkRoofTrim = toonMat('#8c4330');
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const obstacleMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const obstacleGeo = new THREE.SphereGeometry(0.7, 8, 8);

  for (const t of parcel.surroundingTowers) {
    const h = t.floors * 3.05;
    const dayTex = createTaizichengTowerFacadeTexture(t.floors, false, Boolean(t.hasGreenLift));
    const nightTex = createTaizichengTowerFacadeTexture(t.floors, true, Boolean(t.hasGreenLift));
    const mat = toonMat('#ffffff', { map: dayTex });

    nightCallbacks.push((isNight) => {
      mat.map = isNight ? nightTex : dayTex;
      mat.emissive.set(isNight ? '#ffffff' : '#000000');
      mat.emissiveIntensity = isNight ? 0.45 : 0;
      mat.emissiveMap = isNight ? nightTex : null;
      mat.needsUpdate = true;
    });

    const towerG = new THREE.Group();
    towerG.position.set(t.u, 0, t.v);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(t.w, h, t.d),
      [mat, mat, orangeRoofMat, orangeRoofMat, mat, mat]
    );
    body.position.y = h / 2;
    body.castShadow = false;
    body.receiveShadow = true;
    towerG.add(body);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.8, 3.2, t.d + 0.8), darkRoofTrim);
    crown.position.y = h + 1.6;
    towerG.add(crown);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.52, 4.2, t.d * 0.72), orangeRoofMat);
    topCap.position.y = h + 5.1;
    towerG.add(topCap);

    if (t.hasSpire) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.8, 6), orangeRoofMat);
      spire.position.set(t.w * 0.34, h + 7.2, -t.d * 0.25);
      towerG.add(spire);
    }

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), beaconMat.clone());
    beacon.position.set(-t.w * 0.22, h + 7.5, 0);
    towerG.add(beacon);
    beaconLights.push(beacon);

    // 平顶深灰屋顶 + 红色航空障碍灯（每栋 1 个）
    const obstacle = new THREE.Mesh(obstacleGeo, obstacleMat);
    obstacle.position.set(0, h + 8.0, 0);
    towerG.add(obstacle);
    beaconLights.push(obstacle);
    const obstacleLight = createPooledLight(0xff2a1a, 0.6, 25);
    obstacleLight.position.set(0, h + 8.0, 0);
    towerG.add(obstacleLight);

    cityRotGroup.add(towerG);

    // Register solid footprint collider so players walk around towers instead of through them
    if (physics) {
      physics.addBoxCollider(t.u, t.v, t.w, t.d, 0, h, '太子城高层');
    }
  }

  group.add(cityRotGroup);

  // 7. Macro Open-World Benxi (Mingshan + Pingshan 6km x 5.5km) skyline, Taizi River & landmark beacons
  if (macroData && Array.isArray(macroData.landmarks)) {
    const farRoadMat = toonMat('#475569', { side: THREE.DoubleSide });
    // v0.15 治水：清透蓝青 + 程序化双层方向波法线滚动（roughness .14 / metalness .28 / envMapIntensity 1.35）
    const riverWater = createRiverWaterSurface();
    const farWaterMat = riverWater.material;
    updateWater = riverWater.update;
    for (const r of (macroData.roads || []).slice(0, 180)) {
      if (r.points?.length >= 2) addRibbon(group, r.points, 12, 0.12, farRoadMat, (x, z) => getHeight(x, z), 3200);
    }
    for (const w of macroData.waterways || []) {
      // 固定水位 y=-11.85（海拔 111.15m）；104m 宽带；UV 24m 一格供 normalMap 滚动采样
      if (w.points?.length >= 2) addWaterRibbon(group, w.points, 104, -11.85, farWaterMat, 24);
    }
    const farBldgMat = toonMat('#94a3b8');
    let macroSkipped = 0, macroRendered = 0;
    for (const b of macroData.buildings || []) {
      const p0 = b.points?.[0];
      if (!p0 || Math.hypot(p0.x, p0.z) < 260) continue;
      if (hasRealOverture) { macroSkipped++; continue; }
      let cx = 0, cz = 0;
      for (const p of b.points) { cx += p.x; cz += p.z; }
      cx /= b.points.length; cz /= b.points.length;
      const bw = Math.min(48, Math.max(12, Math.abs((b.points[1]?.x ?? cx + 10) - p0.x) * 1.6));
      const bh = Math.min(90, Math.max(10, b.height || 18));
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw * 0.85), farBldgMat);
      m.position.set(cx, getHeight(cx, cz) + bh / 2, cz);
      group.add(m);
      macroRendered++;
    }
    macroBuildingStats = { skipped: macroSkipped, rendered: macroRendered };
    for (const lm of macroData.landmarks) {
      if (lm.id === 'taizicheng_campus') continue;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 2.2, 260, 8),
        new THREE.MeshBasicMaterial({ color: lm.color || '#38bdf8', transparent: true, opacity: 0.28 })
      );
      beam.position.set(lm.x, 130, lm.z);
      group.add(beam);
      const tag = createNameTagSprite(lm.name, '航拍可飞往', lm.color || '#38bdf8');
      tag.position.set(lm.x, 155, lm.z);
      tag.scale.set(90, 20, 1);
      group.add(tag);
    }
  }

  scene.add(group);

  // 9. 「滨河北路」远山 AI 车流（校园北侧东西向次干道，双向 + 电动车道，InstancedMesh 零新 DrawCall 压力）
  let farTraffic: TrafficSystem | null = null;
  const campusLocal = { u: 63, v: 70 };
  let bestRoad: { points: Array<{ x: number; z: number }> } | null = null;
  let bestScore = Infinity;
  for (const r of chunk.roads) {
    if (!r.points || r.points.length < 3) continue;
    const mid = worldToLocal(
      (r.points[0].x + r.points[r.points.length - 1].x) / 2,
      (r.points[0].z + r.points[r.points.length - 1].z) / 2,
      parcel.frame
    );
    if (mid.v > -25) continue; // 只取校园北侧道路
    const score = Math.hypot(mid.u - campusLocal.u, mid.v - campusLocal.v);
    if (score < bestScore) {
      bestScore = score;
      bestRoad = r;
    }
  }
  if (bestRoad) {
    const localPts = bestRoad.points.map((p) => {
      const l = worldToLocal(p.x, p.z, parcel.frame);
      return { x: l.u, z: l.v };
    });
    farTraffic = new TrafficSystem(
      cityRotGroup,
      [],
      [
        { points: localPts, closed: false, speedKmh: 42, vehicle: 'car', count: 3, lateral: 2.4 },
        { points: localPts, closed: false, speedKmh: 34, vehicle: 'car', count: 2, lateral: -2.4, direction: -1 },
        { points: localPts, closed: false, speedKmh: 20, vehicle: 'ebike', count: 3, lateral: 5.6 },
      ],
      (lx, lz) => {
        const w = localToWorld(lx, lz, parcel.frame);
        return getHeight(w.x, w.z);
      }
    );
  }

  return { group, satellitePlane, roadGroup, nightCallbacks, beaconLights, traffic: farTraffic, updateWater, macroBuildings: macroBuildingStats };
}
