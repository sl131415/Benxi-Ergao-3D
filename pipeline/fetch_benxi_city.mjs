import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'gis', 'benxi_pingshan_mingshan_macro.json');
const PROXY = process.env.BENXI_PROXY || 'http://127.0.0.1:7890';

// Shared city origin locked to Benxi No.2 High School (Taizicheng Campus)
const ORIGIN_LAT = 41.3141441;
const ORIGIN_LON = 123.7996478;
const M_LAT = 111132;
const M_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function llToENU(lat, lon) {
  return {
    x: Number(((lon - ORIGIN_LON) * M_LON).toFixed(1)),
    z: Number((-(lat - ORIGIN_LAT) * M_LAT).toFixed(1)),
  };
}

// ~6 km x 5.5 km covering Taizicheng (Mingshan), Xiaofang Rd Old Campus, Taizi River & Pingshan core
const BBOX = {
  south: 41.285,
  west: 123.745,
  north: 41.335,
  east: 123.815,
};

async function curlGet(url, timeoutSec = 60) {
  const { stdout } = await execFileAsync(
    'curl.exe',
    ['-sS', '-x', PROXY, '--max-time', String(timeoutSec), '-A', 'Benxi3D-OpenWorld/3.0', url],
    { maxBuffer: 40 * 1024 * 1024 }
  );
  return stdout;
}

async function fetchMacroOverpass() {
  const q = `[out:json][timeout:45];(
    way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["waterway"~"^(river|stream|canal)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["natural"="water"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["railway"="rail"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["building"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["leisure"="park"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["amenity"="school"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  );out body;>;out skel qt;`;

  const eps = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  let lastErr;
  for (const ep of eps) {
    try {
      const txt = await curlGet(`${ep}?data=${encodeURIComponent(q)}`, 60);
      const j = JSON.parse(txt);
      if (Array.isArray(j.elements) && j.elements.length > 0) {
        console.log(`[MacroGIS] Overpass OK (${ep}): ${j.elements.length} elements`);
        return j;
      }
    } catch (e) {
      lastErr = e;
      console.warn(`[MacroGIS] Overpass retry from ${ep}: ${e.message}`);
    }
  }
  throw lastErr || new Error('Macro Overpass failed');
}

async function fetchMacroElevation(size = 21) {
  const coords = [];
  for (let r = 0; r < size; r++) {
    const v = r / (size - 1);
    const lat = BBOX.north - v * (BBOX.north - BBOX.south);
    for (let c = 0; c < size; c++) {
      const u = c / (size - 1);
      const lon = BBOX.west + u * (BBOX.east - BBOX.west);
      coords.push({ lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) });
    }
  }
  const elev = [];
  const batch = 90;
  for (let i = 0; i < coords.length; i += batch) {
    const sl = coords.slice(i, i + batch);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${sl.map((p) => p.lat).join(',')}&longitude=${sl.map((p) => p.lon).join(',')}`;
    const j = JSON.parse(await curlGet(url, 30));
    if (!Array.isArray(j.elevation) || j.elevation.length !== sl.length) {
      throw new Error('Bad elevation array');
    }
    elev.push(...j.elevation);
  }
  const values = [];
  for (let r = 0; r < size; r++) {
    values.push(elev.slice(r * size, (r + 1) * size).map((x) => Number(x.toFixed(1))));
  }
  const baseElevationM = 131.0; // align cleanly with Taizicheng campus y=0 datum
  console.log(`[MacroGIS] DEM OK (${size}x${size}), min=${Math.min(...elev)}m, max=${Math.max(...elev)}m`);
  return { source: 'open-meteo-copernicus-dem-macro', size, bbox: BBOX, baseElevationM, values };
}

function parseMacro(osmJson) {
  const nodes = new Map();
  for (const el of osmJson.elements) {
    if (el.type === 'node') nodes.set(el.id, { lat: el.lat, lon: el.lon });
  }
  const toPts = (way) =>
    (way.nodes || [])
      .map((id) => nodes.get(id))
      .filter(Boolean)
      .map((n) => llToENU(n.lat, n.lon));

  const roads = [];
  const waterways = [];
  const railways = [];
  const buildings = [];
  const parks = [];
  const schools = [];

  for (const el of osmJson.elements) {
    if (el.type !== 'way' || !el.tags) continue;
    const t = el.tags;
    const pts = toPts(el);
    if (pts.length < 2) continue;

    if (t.highway) {
      roads.push({ id: el.id, name: t.name || '', highway: t.highway, points: pts });
    } else if (t.waterway || t.natural === 'water') {
      waterways.push({ id: el.id, name: t.name || '', kind: t.waterway || 'water', points: pts });
    } else if (t.railway) {
      railways.push({ id: el.id, name: t.name || '沈丹线', points: pts });
    } else if (t.building && pts.length >= 3) {
      const levels = Number(t['building:levels']) || 0;
      const height = Number(t.height) || (levels > 0 ? levels * 3.2 : 18);
      buildings.push({ id: el.id, name: t.name || '', height: Number(height.toFixed(1)), points: pts });
    } else if (t.leisure === 'park') {
      parks.push({ id: el.id, name: t.name || '', points: pts });
    } else if (t.amenity === 'school') {
      schools.push({ id: el.id, name: t.name || '', points: pts });
    }
  }
  return { roads, waterways, railways, buildings, parks, schools };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const osmJson = await fetchMacroOverpass();
  const parsed = parseMacro(osmJson);
  const elevation = await fetchMacroElevation(21);

  const landmarks = [
    { id: 'taizicheng_campus', name: '本溪二高 · 太子城校区', lat: 41.3141441, lon: 123.7996478, color: '#ef4444', ...llToENU(41.3141441, 123.7996478) },
    { id: 'xiaofang_campus', name: '本溪二高 · 消防路老校区', lat: 41.3063415, lon: 123.7698047, color: '#38bdf8', ...llToENU(41.3063415, 123.7698047) },
    { id: 'taizi_river', name: '太子河畔 · 滨河方向', lat: 41.3082, lon: 123.7965, color: '#22d3ee', ...llToENU(41.3082, 123.7965) },
    { id: 'pingshan_core', name: '平山区中心方向', lat: 41.2980, lon: 123.7650, color: '#facc15', ...llToENU(41.2980, 123.7650) },
  ];

  const macro = {
    version: '3.0.0',
    district: '本溪市 · 明山区 & 平山区核心带（约 6km × 5.5km）',
    origin: { lat: ORIGIN_LAT, lon: ORIGIN_LON, metersPerDegLat: M_LAT, metersPerDegLon: Number(M_LON.toFixed(4)) },
    bbox: BBOX,
    fetchedAt: new Date().toISOString(),
    source: 'OpenStreetMap Overpass API + Open-Meteo Copernicus DEM',
    landmarks,
    elevation,
    ...parsed,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(macro), 'utf8');
  console.log(`[MacroGIS] Saved ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB)`);
  console.log(`[MacroGIS] roads=${parsed.roads.length}, waterways=${parsed.waterways.length}, railways=${parsed.railways.length}, buildings=${parsed.buildings.length}, parks=${parsed.parks.length}, schools=${parsed.schools.length}`);
}

main().catch((err) => {
  console.error('[MacroGIS] FATAL:', err);
  process.exit(1);
});
