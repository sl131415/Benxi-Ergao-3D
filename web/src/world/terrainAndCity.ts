import * as THREE from 'three';
import type { ChunkData, ParcelData, SatelliteMeta } from '../types';
import { toonMat, createNameTagSprite, createSignTexture, createTaizichengTowerFacadeTexture } from '../render/toonMaterials';
import { localToWorld } from '../types';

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

    // Keep campus + surrounding Taizicheng apartment block flat so 22 towers & ortho map align cleanly
    const dist = Math.hypot(worldX - cb.centerX, worldZ - cb.centerZ);
    const blend = Math.min(1, Math.max(0, (dist - 230) / 160));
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
  clampDist = 900
) {
  if (points.length < 2) return;
  const positions: number[] = [];
  const indices: number[] = [];
  let vi = 0;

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
    indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
    vi += 4;
  }

  if (positions.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

export interface CityBuildResult {
  group: THREE.Group;
  satellitePlane?: THREE.Mesh;
  roadGroup: THREE.Group;
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>;
  beaconLights: THREE.Mesh[];
}

export function buildTerrainAndCity(
  scene: THREE.Scene,
  chunk: ChunkData,
  parcel: ParcelData,
  getHeight: (x: number, z: number) => number,
  satMeta?: SatelliteMeta | null,
  macroData?: any
): CityBuildResult {
  const group = new THREE.Group();
  group.name = 'benxi_city_layer';
  const nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void> = [];
  const beaconLights: THREE.Mesh[] = [];

  // 1. Real-elevation base terrain mesh (1800m x 1800m)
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
  const terrain = new THREE.Mesh(terrainGeo, toonMat('#ffffff', { vertexColors: true }));
  terrain.receiveShadow = true;
  group.add(terrain);

  // 2. Georeferenced Esri Z18 ortho satellite ground layer (toggleable!)
  let satellitePlane: THREE.Mesh | undefined;
  if (satMeta) {
    const loader = new THREE.TextureLoader();
    const tex = loader.load(satMeta.imageUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const b = satMeta.boundsENU;
    const satMat = new THREE.MeshBasicMaterial({ map: tex, color: '#e5e7eb' });
    satellitePlane = new THREE.Mesh(new THREE.PlaneGeometry(b.widthM, b.depthM), satMat);
    satellitePlane.rotation.x = -Math.PI / 2;
    satellitePlane.position.set(b.centerX, 0.06, b.centerZ);
    satellitePlane.receiveShadow = true;
    group.add(satellitePlane);

    nightCallbacks.push((isNight) => {
      satMat.color.set(isNight ? '#4b5563' : '#f1f5f9');
    });
  }

  // 3. Distant Benxi valley hills backdrop
  const ridgeMat = toonMat('#496b5e');
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const dist = 1050 + ((i * 73) % 240);
    const r = 185 + ((i * 41) % 130);
    const h = 95 + ((i * 59) % 120);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), ridgeMat);
    cone.position.set(Math.cos(ang) * dist, h * 0.35 - 5, Math.sin(ang) * dist);
    cone.rotation.y = i * 0.7;
    group.add(cone);
  }

  // 4. OSM Roads + Shendan Railway + Waterways (hidden gently when satellite ortho is active, shown in anime map mode)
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
  for (const wt of chunk.waterways) {
    addRibbon(roadGroup, wt.points, 22, 0.08, waterMat, getHeight);
  }
  roadGroup.visible = !satMeta;
  group.add(roadGroup);

  // 5. Real Campus Ground Pad + Perimeter Fence around OSM way/692268405
  const cbPts = chunk.campusBoundary.points;
  const shape = new THREE.Shape();
  cbPts.forEach((p, idx) => {
    if (idx === 0) shape.moveTo(p.x, -p.z);
    else shape.lineTo(p.x, -p.z);
  });
  shape.closePath();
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

  // Perimeter iron fence leaving clean opening at southeast main gate
  const gateWorld = localToWorld(parcel.gate.u, parcel.gate.v, parcel.frame);
  const wallBaseMat = toonMat('#d9d4c9');
  const wallPillarMat = toonMat('#63382e');
  const railBarMat = toonMat('#1e293b');

  for (let i = 0; i < cbPts.length; i++) {
    const a = cbPts[i];
    const b = cbPts[(i + 1) % cbPts.length];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.floor(segLen / 10));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const mx = a.x + (b.x - a.x) * ((t0 + t1) / 2);
      const mz = a.z + (b.z - a.z) * ((t0 + t1) / 2);
      if (Math.hypot(mx - gateWorld.x, mz - gateWorld.z) < 10) continue;

      const x0 = a.x + (b.x - a.x) * t0;
      const z0 = a.z + (b.z - a.z) * t0;
      const x1 = a.x + (b.x - a.x) * t1;
      const z1 = a.z + (b.z - a.z) * t1;
      const wLen = Math.hypot(x1 - x0, z1 - z0);
      const ang = -Math.atan2(z1 - z0, x1 - x0);

      const base = new THREE.Mesh(new THREE.BoxGeometry(wLen, 0.9, 0.35), wallBaseMat);
      base.position.set(mx, 0.45, mz);
      base.rotation.y = ang;
      group.add(base);

      const fence = new THREE.Mesh(new THREE.BoxGeometry(wLen, 1.35, 0.12), railBarMat);
      fence.position.set(mx, 1.58, mz);
      fence.rotation.y = ang;
      group.add(fence);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.5, 0.6), wallPillarMat);
      pillar.position.set(x0, 1.25, z0);
      group.add(pillar);
    }
  }

  // 6. Iconic Surrounding Fuhong Taizicheng High-Rise Towers + Commercial Strip (aligned to campus rotation!)
  const cityRotGroup = new THREE.Group();
  cityRotGroup.position.set(parcel.frame.originX, 0, parcel.frame.originZ);
  cityRotGroup.rotation.y = parcel.frame.rotationY;

  const orangeRoofMat = toonMat('#c46246');
  const darkRoofTrim = toonMat('#8c4330');
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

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

    // Classic stepped orange crown
    const crown = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.8, 3.2, t.d + 0.8), darkRoofTrim);
    crown.position.y = h + 1.6;
    towerG.add(crown);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.52, 4.2, t.d * 0.72), orangeRoofMat);
    topCap.position.y = h + 5.1;
    towerG.add(topCap);

    // Signature European conical corner spire seen in IMG_6183 & IMG_6185!
    if (t.hasSpire) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.8, 6), orangeRoofMat);
      spire.position.set(t.w * 0.34, h + 7.2, -t.d * 0.25);
      towerG.add(spire);
    }

    // Flashing red aviation beacon on roof
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), beaconMat.clone());
    beacon.position.set(-t.w * 0.22, h + 7.5, 0);
    towerG.add(beacon);
    beaconLights.push(beacon);

    cityRotGroup.add(towerG);
  }

  // Opposite-road red-roofed commercial strip + "狮子托管" sign easter egg (IMG_6188!)
  const cs = parcel.commercialStrip;
  const csH = cs.floors * 3.8;
  const csBody = new THREE.Mesh(
    new THREE.BoxGeometry(cs.width, csH, cs.length),
    toonMat('#e8dfd1')
  );
  csBody.position.set(cs.u, csH / 2, cs.v);
  csBody.receiveShadow = true;
  cityRotGroup.add(csBody);

  const csRoof = new THREE.Mesh(
    new THREE.BoxGeometry(cs.width + 1.4, 2.2, cs.length + 1.2),
    orangeRoofMat
  );
  csRoof.position.set(cs.u, csH + 1.1, cs.v);
  cityRotGroup.add(csRoof);

  // "狮子托管" lit storefront billboard facing the school across the road
  const shopTex = createSignTexture('狮子托管', '太子城便民商业街', '#facc15', '#1e3a8a', '#0ea5e9');
  const shopBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3.2),
    new THREE.MeshBasicMaterial({ map: shopTex })
  );
  shopBoard.rotation.y = -Math.PI / 2;
  shopBoard.position.set(cs.u - cs.width / 2 - 0.12, 3.8, cs.v + 18);
  cityRotGroup.add(shopBoard);

  group.add(cityRotGroup);

  // 7. Macro Open-World Benxi (Mingshan + Pingshan 6km x 5.5km) skyline, Taizi River & landmark beacons!
  if (macroData && Array.isArray(macroData.landmarks)) {
    const farRoadMat = toonMat('#475569', { side: THREE.DoubleSide });
    const farWaterMat = toonMat('#0ea5e9', { side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
    for (const r of (macroData.roads || []).slice(0, 180)) {
      if (r.points?.length >= 2) addRibbon(group, r.points, 12, 0.12, farRoadMat, () => 0, 3200);
    }
    for (const w of macroData.waterways || []) {
      if (w.points?.length >= 2) addRibbon(group, w.points, 65, 0.04, farWaterMat, () => -0.6, 3400);
    }
    // Render real OSM macro buildings far outside the Taizicheng core
    const farBldgMat = toonMat('#94a3b8');
    for (const b of macroData.buildings || []) {
      const p0 = b.points?.[0];
      if (!p0 || Math.hypot(p0.x, p0.z) < 260) continue;
      let cx = 0, cz = 0;
      for (const p of b.points) { cx += p.x; cz += p.z; }
      cx /= b.points.length; cz /= b.points.length;
      const bw = Math.min(48, Math.max(12, Math.abs((b.points[1]?.x ?? cx + 10) - p0.x) * 1.6));
      const bh = Math.min(90, Math.max(10, b.height || 18));
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw * 0.85), farBldgMat);
      m.position.set(cx, bh / 2, cz);
      group.add(m);
    }
    // Glowing landmark sky-beacons (Genshin-like Teleport Waypoint beams across Benxi!)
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

  return { group, satellitePlane, roadGroup, nightCallbacks, beaconLights };
}
