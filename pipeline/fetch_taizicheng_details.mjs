import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'gis', 'taizicheng_details.json');

// Global origin locked to Benxi No.2 High School (Taizicheng Campus) center
const ORIGIN_LAT = 41.3141441;
const ORIGIN_LON = 123.7996478;
const METERS_PER_DEG_LAT = 111132;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

// Campus local frame (aligned with parcel benxi_ergao_taizicheng.json)
const FRAME_ORIGIN_X = -93.73;
const FRAME_ORIGIN_Z = -10.99;
const FRAME_ROT_Y = 0.7235;

const BBOX = {
  south: 41.3090,
  west: 123.7920,
  north: 41.3195,
  east: 123.8075,
};

const PROXY = process.env.BENXI_PROXY || 'http://127.0.0.1:7890';

function latLonToENU(lat, lon) {
  return {
    x: Number(((lon - ORIGIN_LON) * METERS_PER_DEG_LON).toFixed(2)),
    z: Number((-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT).toFixed(2)),
  };
}

function worldToLocal(x, z) {
  const dx = x - FRAME_ORIGIN_X;
  const dz = z - FRAME_ORIGIN_Z;
  const c = Math.cos(-FRAME_ROT_Y);
  const s = Math.sin(-FRAME_ROT_Y);
  return {
    u: Number((dx * c + dz * s).toFixed(2)),
    v: Number((-dx * s + dz * c).toFixed(2)),
  };
}

async function curlGet(url, timeoutSec = 45) {
  const args = ['-sS', '--max-time', String(timeoutSec), '-A', 'Benxi3D-GIS/2.0', '-x', PROXY, url];
  const { stdout } = await execFileAsync('curl.exe', args, { maxBuffer: 25 * 1024 * 1024 });
  return stdout;
}

async function fetchOverpassDetails() {
  const q = `[out:json][timeout:40];(
    way["highway"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["building"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    way["landuse"="residential"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    node["name"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    node["highway"="bus_stop"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    node["shop"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
    node["amenity"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  );out body;>;out skel qt;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  let lastErr;
  for (const ep of endpoints) {
    try {
      const txt = await curlGet(`${ep}?data=${encodeURIComponent(q)}`, 50);
      const json = JSON.parse(txt);
      if (Array.isArray(json.elements) && json.elements.length > 0) {
        console.log(`[Details] Overpass OK from ${ep}: ${json.elements.length} elements`);
        return json;
      }
    } catch (err) {
      lastErr = err;
      console.warn(`[Details] Overpass failed on ${ep}: ${err.message}`);
    }
  }
  throw lastErr || new Error('All Overpass endpoints failed');
}

function parseDetails(osmJson) {
  const nodes = new Map();
  const pois = [];

  for (const el of osmJson.elements) {
    if (el.type === 'node') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
      const t = el.tags;
      if (t && (t.name || t.highway === 'bus_stop' || t.shop || t.amenity)) {
        const enu = latLonToENU(el.lat, el.lon);
        const loc = worldToLocal(enu.x, enu.z);
        pois.push({
          id: el.id,
          name: t.name || t.amenity || t.shop || t.highway || '',
          kind: t.highway === 'bus_stop' ? 'bus_stop' : t.shop ? 'shop' : t.amenity ? 'amenity' : 'place',
          tag: t.amenity || t.shop || t.highway || '',
          lat: el.lat,
          lon: el.lon,
          x: enu.x,
          z: enu.z,
          u: loc.u,
          v: loc.v,
        });
      }
    }
  }

  const roads = [];
  const buildings = [];
  const residentials = [];

  for (const el of osmJson.elements) {
    if (el.type !== 'way' || !el.tags) continue;
    const t = el.tags;
    const pts = (el.nodes || [])
      .map((id) => nodes.get(id))
      .filter(Boolean)
      .map((n) => {
        const enu = latLonToENU(n.lat, n.lon);
        const loc = worldToLocal(enu.x, enu.z);
        return { x: enu.x, z: enu.z, u: loc.u, v: loc.v };
      });
    if (pts.length < 2) continue;

    if (t.highway) {
      roads.push({
        id: el.id,
        name: t.name || '',
        highway: t.highway,
        oneway: t.oneway === 'yes',
        points: pts,
      });
    } else if (t.building) {
      buildings.push({
        id: el.id,
        name: t.name || '',
        building: t.building,
        levels: Number(t['building:levels']) || 0,
        points: pts,
      });
    } else if (t.landuse === 'residential') {
      residentials.push({
        id: el.id,
        name: t.name || '',
        points: pts,
      });
    }
  }

  return { roads, buildings, residentials, pois };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  let payload;
  try {
    const osm = await fetchOverpassDetails();
    const parsed = parseDetails(osm);
    payload = {
      ok: true,
      source: 'OpenStreetMap Overpass API (detailed highways, buildings, residential, POIs)',
      fetchedAt: new Date().toISOString(),
      origin: { lat: ORIGIN_LAT, lon: ORIGIN_LON },
      bbox: BBOX,
      ...parsed,
    };
  } catch (err) {
    console.warn(`[Details] Fallback minimal dataset due to: ${err.message}`);
    payload = {
      ok: true,
      source: 'fallback_empty',
      fetchedAt: new Date().toISOString(),
      origin: { lat: ORIGIN_LAT, lon: ORIGIN_LON },
      bbox: BBOX,
      roads: [],
      buildings: [],
      residentials: [],
      pois: [],
      warning: String(err.message || err),
    };
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
  console.log(
    `[Details] Saved ${OUT_FILE} | roads=${payload.roads.length}, buildings=${payload.buildings.length}, residentials=${payload.residentials.length}, pois=${payload.pois.length}`
  );
}

main().catch((err) => {
  console.error('[Details] FATAL:', err);
  process.exit(1);
});
