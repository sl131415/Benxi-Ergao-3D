import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'gis', 'taizicheng_chunk_0_0.json');

// Global city origin locked to Benxi No.2 High School (Taizicheng Campus) center
// Expandable to entire Pingshan & Mingshan districts using the same projection!
export const ORIGIN_LAT = 41.3141441;
export const ORIGIN_LON = 123.7996478;
const METERS_PER_DEG_LAT = 111132;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

export function latLonToENU(lat, lon) {
  return {
    x: Number(((lon - ORIGIN_LON) * METERS_PER_DEG_LON).toFixed(2)),
    z: Number((-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT).toFixed(2)),
  };
}

// ~1.3 km x 1.2 km around Taizicheng campus (includes Yuxi St, Cuixi Rd, Huaxi Rd, Shendan Railway)
const BBOX = {
  south: 41.3090,
  west: 123.7920,
  north: 41.3195,
  east: 123.8075,
};

const PROXY = process.env.BENXI_PROXY || 'http://127.0.0.1:7890';

async function curlGet(url, timeoutSec = 45, useProxy = true) {
  const args = ['-sS', '--max-time', String(timeoutSec), '-A', 'Benxi3D-GIS/1.0'];
  if (useProxy) {
    args.push('-x', PROXY);
  } else {
    args.push('--noproxy', '*');
  }
  args.push(url);
  const { stdout } = await execFileAsync('curl.exe', args, { maxBuffer: 20 * 1024 * 1024 });
  return stdout;
}

async function fetchOverpass() {
  const q = `[out:json][timeout:35];(
    way(${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    relation["amenity"="school"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  );out body;>;out skel qt;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  let lastErr;
  for (const ep of endpoints) {
    const url = `${ep}?data=${encodeURIComponent(q)}`;
    try {
      const txt = await curlGet(url, 45, true);
      const json = JSON.parse(txt);
      if (Array.isArray(json.elements) && json.elements.length > 0) {
        console.log(`[GIS] Overpass OK from ${ep}: ${json.elements.length} elements`);
        return json;
      }
    } catch (err) {
      lastErr = err;
      console.warn(`[GIS] Overpass failed on ${ep}: ${err.message}`);
    }
  }
  throw lastErr || new Error('All Overpass endpoints failed');
}

function buildFallbackElevationGrid(size = 17) {
  const grid = [];
  const base = 152;
  for (let r = 0; r < size; r++) {
    const v = r / (size - 1); // 0=north, 1=south
    const lat = BBOX.north - v * (BBOX.north - BBOX.south);
    const row = [];
    for (let c = 0; c < size; c++) {
      const u = c / (size - 1);
      const lon = BBOX.west + u * (BBOX.east - BBOX.west);
      const enu = latLonToENU(lat, lon);
      // Campus core flattened around 0; gentle surrounding hills characteristic of Benxi valley
      const dist = Math.hypot(enu.x, enu.z);
      const campusFlat = Math.min(1, Math.max(0, (dist - 125) / 220));
      const northHill = Math.max(0, (-enu.z - 180) * 0.085);
      const eastRidge = Math.max(0, (enu.x - 260) * 0.065);
      const southSlope = Math.max(0, (enu.z - 220) * -0.02);
      const wave = Math.sin(enu.x * 0.008) * 3.5 + Math.cos(enu.z * 0.007) * 4.0;
      const elev = base + campusFlat * (northHill + eastRidge + southSlope + Math.max(0, wave));
      row.push(Number(elev.toFixed(2)));
    }
    grid.push(row);
  }
  return {
    source: 'fallback_synthetic',
    size,
    bbox: BBOX,
    baseElevationM: base,
    values: grid,
  };
}

async function fetchElevationGrid(size = 15) {
  // Query in batches of 75 points to stay comfortably under URL length limits
  const coords = [];
  for (let r = 0; r < size; r++) {
    const v = r / (size - 1);
    const lat = BBOX.north - v * (BBOX.north - BBOX.south);
    for (let c = 0; c < size; c++) {
      const u = c / (size - 1);
      const lon = BBOX.west + u * (BBOX.east - BBOX.west);
      coords.push({ lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) });
    }
  }
  const allElev = [];
  const batchSize = 75;
  for (let i = 0; i < coords.length; i += batchSize) {
    const slice = coords.slice(i, i + batchSize);
    const lats = slice.map((p) => p.lat).join(',');
    const lons = slice.map((p) => p.lon).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
    const txt = await curlGet(url, 25, true);
    const j = JSON.parse(txt);
    if (!Array.isArray(j.elevation) || j.elevation.length !== slice.length) {
      throw new Error('Unexpected elevation API payload');
    }
    allElev.push(...j.elevation);
  }

  const values = [];
  for (let r = 0; r < size; r++) {
    values.push(allElev.slice(r * size, (r + 1) * size).map((e) => Number(e.toFixed(2))));
  }
  // Sample campus center elevation as ground datum y=0
  const centerIdx = Math.floor(size / 2);
  const baseElevationM = values[centerIdx][centerIdx];
  console.log(`[GIS] Elevation OK (${size}x${size}), campus base=${baseElevationM}m`);
  return {
    source: 'open-meteo-copernicus-dem',
    size,
    bbox: BBOX,
    baseElevationM,
    values,
  };
}

function parseOverpass(osmJson) {
  const nodes = new Map();
  for (const el of osmJson.elements) {
    if (el.type === 'node') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const wayToPoints = (way) =>
    (way.nodes || [])
      .map((id) => nodes.get(id))
      .filter(Boolean)
      .map((n) => latLonToENU(n.lat, n.lon));

  let campusBoundary = null;
  const roads = [];
  const railways = [];
  const waterways = [];
  const landuse = [];
  const buildings = [];

  for (const el of osmJson.elements) {
    if (el.type !== 'way' || !el.tags) continue;
    const t = el.tags;
    const pts = wayToPoints(el);
    if (pts.length < 2) continue;

    if (el.id === 692268405 || (t.amenity === 'school' && (t.name || '').includes('太子城'))) {
      // Remove duplicate closing point if present
      const clean = [...pts];
      if (clean.length > 2) {
        const first = clean[0];
        const last = clean[clean.length - 1];
        if (Math.hypot(first.x - last.x, first.z - last.z) < 0.2) clean.pop();
      }
      campusBoundary = {
        osmId: `way/${el.id}`,
        name: t.name || '本溪市第二高级中学(太子城分校)',
        points: clean,
      };
      continue;
    }

    if (t.highway) {
      roads.push({
        id: el.id,
        name: t.name || '',
        highway: t.highway,
        oneway: t.oneway === 'yes',
        points: pts,
      });
    } else if (t.railway) {
      railways.push({
        id: el.id,
        name: t.name || '沈丹线',
        railway: t.railway,
        points: pts,
      });
    } else if (t.waterway || t.natural === 'water') {
      waterways.push({
        id: el.id,
        name: t.name || '',
        kind: t.waterway || t.natural,
        points: pts,
      });
    } else if (t.building) {
      const levels = Number(t['building:levels']) || 0;
      buildings.push({
        id: el.id,
        name: t.name || '',
        building: t.building,
        levels,
        points: pts,
      });
    } else if (t.landuse) {
      landuse.push({
        id: el.id,
        name: t.name || '',
        landuse: t.landuse,
        points: pts,
      });
    }
  }

  return { campusBoundary, roads, railways, waterways, landuse, buildings };
}

function calcPolygonBounds(points) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    minX: Number(minX.toFixed(2)),
    maxX: Number(maxX.toFixed(2)),
    minZ: Number(minZ.toFixed(2)),
    maxZ: Number(maxZ.toFixed(2)),
    widthM: Number((maxX - minX).toFixed(2)),
    depthM: Number((maxZ - minZ).toFixed(2)),
    centerX: Number(((minX + maxX) / 2).toFixed(2)),
    centerZ: Number(((minZ + maxZ) / 2).toFixed(2)),
  };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const osmJson = await fetchOverpass();
  const parsed = parseOverpass(osmJson);
  if (!parsed.campusBoundary) {
    throw new Error('未能从 Overpass 返回中提取到 way/692268405 太子城校区边界');
  }
  const campusBounds = calcPolygonBounds(parsed.campusBoundary.points);

  let elevation;
  try {
    elevation = await fetchElevationGrid(15);
  } catch (err) {
    console.warn(`[GIS] Open-Meteo elevation unavailable (${err.message}), using synthetic valley fallback`);
    elevation = buildFallbackElevationGrid(15);
  }

  const chunk = {
    chunkKey: '0_0',
    district: '明山区 · 太子城片区',
    origin: {
      lat: ORIGIN_LAT,
      lon: ORIGIN_LON,
      metersPerDegLat: METERS_PER_DEG_LAT,
      metersPerDegLon: Number(METERS_PER_DEG_LON.toFixed(4)),
    },
    bbox: BBOX,
    fetchedAt: new Date().toISOString(),
    source: 'OpenStreetMap (Overpass API) + ' + elevation.source,
    campusBoundary: {
      ...parsed.campusBoundary,
      bounds: campusBounds,
    },
    roads: parsed.roads,
    railways: parsed.railways,
    waterways: parsed.waterways,
    landuse: parsed.landuse,
    osmBuildings: parsed.buildings,
    elevation,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(chunk, null, 2), 'utf8');
  console.log(`[GIS] Saved ${OUT_FILE}`);
  console.log(`[GIS] Campus boundary: ${parsed.campusBoundary.osmId}, ${parsed.campusBoundary.points.length} vertices, size=${campusBounds.widthM}m x ${campusBounds.depthM}m`);
  console.log(`[GIS] Counts: roads=${parsed.roads.length}, railways=${parsed.railways.length}, waterways=${parsed.waterways.length}, landuse=${parsed.landuse.length}, osmBuildings=${parsed.buildings.length}`);
}

main().catch((err) => {
  console.error('[GIS] FATAL:', err);
  process.exit(1);
});
