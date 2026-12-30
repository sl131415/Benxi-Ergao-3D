// 把大峪片区东侧（原 Overture 抓取 bbox 以东，123.815E 以外）的真实建筑轮廓并入城市建筑库。
//
// 输入：forge_runs/overture_dayu_probe.ndjson —— 由 DuckDB 直查 Overture release 2026-12-16.0
//       theme=buildings/type=building 得到（bbox 123.805–123.833E / 41.293–41.316N，字段含 id/name/cls/height/num_floors/geom）。
// 处理：与既有 benxi_overture_buildings.json 按轮廓顶点去重（同一栋楼只保留一条）→ 追加 → 写回
//       data/gis/benxi_overture_buildings.json（原始）与 web/public/static-data/gis_overture.json（运行期）。
// 用法：node pipeline/merge_overture_east.mjs [probe.ndjson]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROBE = process.argv[2] || path.join(ROOT, 'forge_runs', 'overture_dayu_probe.ndjson');
const RAW = path.join(ROOT, 'data', 'gis', 'benxi_overture_buildings.json');
const RUNTIME = path.join(ROOT, 'web', 'public', 'static-data', 'gis_overture.json');

const ORIGIN_LAT = 41.3141441;
const ORIGIN_LON = 123.7996478;
const M_LAT = 111132;
const M_LON = 83612.5836;

const keyOf = (flat) => {
  const pts = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  let m = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[m][0] || (pts[i][0] === pts[m][0] && pts[i][1] < pts[m][1])) m = i;
  return pts.slice(m).concat(pts.slice(0, m)).map((p) => p.join(',')).join(';');
};

const payload = JSON.parse(fs.readFileSync(RAW, 'utf8'));
const seen = new Set(payload.buildings.map((b) => keyOf(b[2])));
const before = payload.buildings.length;
let added = 0;
let skipDup = 0;
let skipBad = 0;
const addedIn = [Infinity, -Infinity, Infinity, -Infinity];

for (const line of fs.readFileSync(PROBE, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  let row;
  try { row = JSON.parse(line); } catch { skipBad++; continue; }
  let geo = row.geom;
  try { if (typeof geo === 'string') geo = JSON.parse(geo); } catch { skipBad++; continue; }
  const ring = geo?.type === 'Polygon' ? geo.coordinates?.[0] : geo?.coordinates?.[0]?.[0];
  if (!Array.isArray(ring) || ring.length < 4) { skipBad++; continue; }
  // 去掉闭合重复点，再按与既有数据相同的 1 位小数精度换算成 ENU 米
  let open = ring.slice(0, ring.length - 1);
  if (open.length > 24) {
    const step = Math.ceil(open.length / 18);
    open = open.filter((_, i) => i % step === 0);
  }
  const flat = [];
  for (const [lon, lat] of open) {
    flat.push(Number(((lon - ORIGIN_LON) * M_LON).toFixed(1)), Number(((ORIGIN_LAT - lat) * M_LAT).toFixed(1)));
  }
  if (flat.length < 6) { skipBad++; continue; }
  const key = keyOf(flat);
  if (seen.has(key)) { skipDup++; continue; }
  seen.add(key);
  const h = Number(Math.max(3.5, Math.min(140, Number(row.height) || 14)).toFixed(1));
  const cls = String(row.cls || 'residential')[0];
  payload.buildings.push([h, cls, flat]);
  added++;
  for (let i = 0; i < flat.length; i += 2) {
    addedIn[0] = Math.min(addedIn[0], flat[i]); addedIn[1] = Math.max(addedIn[1], flat[i]);
    addedIn[2] = Math.min(addedIn[2], flat[i + 1]); addedIn[3] = Math.max(addedIn[3], flat[i + 1]);
  }
}

payload.bbox.east = Math.max(payload.bbox.east, 123.833);
payload.totalQueried = (payload.totalQueried || 0) + added;
payload.count = payload.buildings.length;
payload.extendedAt = new Date().toISOString();
payload.eastExtension = {
  bbox: { west: 123.805, east: 123.833, south: 41.293, north: 41.316 },
  probeRows: added + skipDup + skipBad, added, duplicates: skipDup, skipped: skipBad,
  addedBBoxENU: addedIn.map((v) => Number(v.toFixed(1))),
  note: '大峪片区东侧补齐：Overture 2026-12-16.0 真实建筑轮廓（与 OSM 同名楼宇轮廓一致）',
};
fs.writeFileSync(RAW, JSON.stringify(payload), 'utf8');
fs.writeFileSync(RUNTIME, JSON.stringify(payload), 'utf8');
console.log(`[overture-east] before=${before} added=${added} dup=${skipDup} bad=${skipBad} -> total=${payload.count}`);
console.log(`[overture-east] added bbox ENU x[${addedIn[0].toFixed(0)},${addedIn[1].toFixed(0)}] z[${addedIn[2].toFixed(0)},${addedIn[3].toFixed(0)}]`);
