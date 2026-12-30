import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DUCKDB_EXE = process.env.DUCKDB_BIN || 'duckdb';
const RAW_NDJSON = path.join(ROOT_DIR, 'data', 'gis', 'overture_raw.ndjson');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'gis', 'benxi_overture_buildings.json');

const ORIGIN_LAT = 41.3141441;
const ORIGIN_LON = 123.7996478;
const M_LAT = 111132;
const M_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

// Covering Mingshan (Taizicheng) + Xiaofang Rd Old Campus + Taizi River + Pingshan core (~6km x 5.5km)
const BBOX = {
  south: 41.285,
  west: 123.745,
  north: 41.335,
  east: 123.815,
};

function llToENU(lat, lon) {
  return [
    Number(((lon - ORIGIN_LON) * M_LON).toFixed(1)),
    Number((-(lat - ORIGIN_LAT) * M_LAT).toFixed(1)),
  ];
}

async function queryOverture(releaseVer = '2026-12-16.0') {
  const sql = `
INSTALL httpfs;
LOAD httpfs;
INSTALL spatial;
LOAD spatial;
SET http_proxy = 'http://127.0.0.1:7890';
SET s3_region = 'us-west-2';
SET s3_url_style = 'path';
SET s3_access_key_id = '';
SET s3_secret_access_key = '';
COPY (
  SELECT
    id,
    COALESCE(names.primary, '') AS name,
    COALESCE(class, 'residential') AS cls,
    CAST(COALESCE(height, num_floors * 3.1, 14.0) AS DOUBLE) AS height,
    ST_AsGeoJSON(geometry) AS geom
  FROM read_parquet(
    's3://overturemaps-us-west-2/release/${releaseVer}/theme=buildings/type=building/*.parquet',
    filename=true,
    hive_partitioning=1
  )
  WHERE bbox.xmin >= ${BBOX.west} AND bbox.xmax <= ${BBOX.east}
    AND bbox.ymin >= ${BBOX.south} AND bbox.ymax <= ${BBOX.north}
) TO '${RAW_NDJSON.replace(/\\/g, '/')}' (FORMAT JSON);
`;
  const sqlFile = path.join(ROOT_DIR, 'data', 'gis', '_overture_query.sql');
  fs.writeFileSync(sqlFile, sql, 'utf8');
  try {
    console.log(`[Overture] Querying release ${releaseVer} via DuckDB through proxy 127.0.0.1:7890...`);
    const { stdout, stderr } = await execFileAsync(DUCKDB_EXE, ['-f', sqlFile], {
      timeout: 240000,
      maxBuffer: 20 * 1024 * 1024,
      env: {
        ...process.env,
        HTTP_PROXY: 'http://127.0.0.1:7890',
        HTTPS_PROXY: 'http://127.0.0.1:7890',
        ALL_PROXY: 'http://127.0.0.1:7890',
        AWS_NO_SIGN_REQUEST: '1',
      },
    });
    if (stdout) console.log(stdout.slice(-500));
    if (stderr) console.warn(stderr.slice(-500));
  } finally {
    try { fs.unlinkSync(sqlFile); } catch { /* ignore */ }
  }
}

async function processNdjson() {
  const rl = readline.createInterface({
    input: fs.createReadStream(RAW_NDJSON, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  const buildings = [];
  let totalRead = 0;
  let skippedCampus = 0;
  let skippedInvalid = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    totalRead++;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      skippedInvalid++;
      continue;
    }
    let geo;
    try {
      geo = typeof row.geom === 'string' ? JSON.parse(row.geom) : row.geom;
    } catch {
      skippedInvalid++;
      continue;
    }
    let ring = null;
    if (geo?.type === 'Polygon' && Array.isArray(geo.coordinates?.[0])) {
      ring = geo.coordinates[0];
    } else if (geo?.type === 'MultiPolygon' && Array.isArray(geo.coordinates?.[0]?.[0])) {
      ring = geo.coordinates[0][0];
    }
    if (!ring || ring.length < 4) {
      skippedInvalid++;
      continue;
    }

    // Remove closing duplicate vertex
    const open = ring.slice(0, ring.length - 1);
    // Cap super-dense curves for lightweight real-time extrusion
    const step = open.length > 24 ? Math.ceil(open.length / 18) : 1;
    const pts = [];
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < open.length; i += step) {
      const [lon, lat] = open[i];
      const [x, z] = llToENU(lat, lon);
      pts.push(x, z);
      cx += x;
      cz += z;
    }
    const n = pts.length / 2;
    if (n < 3) {
      skippedInvalid++;
      continue;
    }
    cx /= n;
    cz /= n;

    // Exclude hand-crafted Taizicheng campus core + immediate 22 towers ring (< 220m)
    if (Math.hypot(cx, cz) < 220) {
      skippedCampus++;
      continue;
    }

    const h = Math.max(3.5, Math.min(140, Number(row.height) || 14));
    const cls = String(row.cls || 'r')[0]; // compact class code: r/c/i/e/s/o
    buildings.push([Number(h.toFixed(1)), cls, pts]);
  }

  // Keep closest/tallest up to 12,000 buildings for crisp 60fps city rendering
  let kept = buildings;
  if (kept.length > 12000) {
    kept.sort((a, b) => {
      const da = Math.hypot(a[2][0], a[2][1]);
      const db = Math.hypot(b[2][0], b[2][1]);
      return da - db;
    });
    kept = kept.slice(0, 12000);
  }

  const payload = {
    source: 'Overture Maps Foundation (release 2026-12-16.0, S3 GeoParquet via DuckDB)',
    bbox: BBOX,
    origin: { lat: ORIGIN_LAT, lon: ORIGIN_LON },
    fetchedAt: new Date().toISOString(),
    totalQueried: totalRead,
    skippedCampusCore: skippedCampus,
    count: kept.length,
    format: '[heightM, classChar, [x0,z0,x1,z1,...]]',
    buildings: kept,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload), 'utf8');
  const sizeMB = (fs.statSync(OUT_FILE).size / (1024 * 1024)).toFixed(2);
  console.log(
    `[Overture] DONE! totalRead=${totalRead}, skippedCampus=${skippedCampus}, skippedInvalid=${skippedInvalid}, kept=${kept.length} -> ${OUT_FILE} (${sizeMB} MB)`
  );
  try { fs.unlinkSync(RAW_NDJSON); } catch { /* ignore */ }
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  // Probe latest release from STAC first, fallback to 2026-12-16.0
  let release = '2026-12-16.0';
  try {
    const { stdout } = await execFileAsync('curl.exe', ['-sS', '-x', 'http://127.0.0.1:7890', 'https://stac.overturemaps.org/catalog.json']);
    const j = JSON.parse(stdout.replace(/^\uFEFF/, ''));
    if (j.latest) release = j.latest;
  } catch { /* keep default */ }

  await queryOverture(release);
  if (!fs.existsSync(RAW_NDJSON)) {
    throw new Error('DuckDB did not produce overture_raw.ndjson');
  }
  await processNdjson();
}

main().catch((err) => {
  console.error('[Overture] FATAL:', err.message || err);
  process.exit(1);
});
