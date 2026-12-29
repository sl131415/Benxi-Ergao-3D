import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'satellite');
const GIS_FILE = path.join(ROOT_DIR, 'data', 'gis', 'taizicheng_chunk_0_0.json');
const PYTHON_EXE = 'D:\\python.exe';
const PROXY = process.env.BENXI_PROXY || 'http://127.0.0.1:7890';

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const gis = JSON.parse(fs.readFileSync(GIS_FILE, 'utf8'));
  const origin = gis.origin;

  const pyScript = `
import math, os, subprocess, tempfile, json
from PIL import Image

lat0 = ${origin.lat}
lon0 = ${origin.lon}
m_lat = ${origin.metersPerDegLat}
m_lon = ${origin.metersPerDegLon}
z = 18
proxy = ${JSON.stringify(PROXY)}
out_img = ${JSON.stringify(path.join(OUT_DIR, 'taizicheng_z18.jpg'))}
out_meta = ${JSON.stringify(path.join(OUT_DIR, 'taizicheng_z18_meta.json'))}

def ll2tile_f(lat, lon, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    r = math.radians(lat)
    y = (1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n
    return x, y

def tile2ll(x, y, z):
    n = 2 ** z
    lon = x / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n))))
    return lat, lon

cx, cy = ll2tile_f(lat0, lon0, z)
tx0, ty0 = int(math.floor(cx)), int(math.floor(cy))
grid = [-2, -1, 0, 1, 2]
size = len(grid) * 256
canvas = Image.new('RGB', (size, size))
tmp = tempfile.mkdtemp(prefix='bx_sat5_')

for iy, dy in enumerate(grid):
    for ix, dx in enumerate(grid):
        tx, ty = tx0 + dx, ty0 + dy
        url = f'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{ty}/{tx}'
        out = os.path.join(tmp, f'{tx}_{ty}.jpg')
        subprocess.run(['curl.exe', '-sS', '-x', proxy, '--max-time', '25', '-o', out, url], check=True)
        tile = Image.open(out).convert('RGB')
        canvas.paste(tile, (ix * 256, iy * 256))

canvas.save(out_img, format='JPEG', quality=88, optimize=True)

north, west = tile2ll(tx0 + grid[0], ty0 + grid[0], z)
south, east = tile2ll(tx0 + grid[-1] + 1, ty0 + grid[-1] + 1, z)

# Exact ENU meter bounds relative to campus origin
min_x = (west - lon0) * m_lon
max_x = (east - lon0) * m_lon
min_z = -(north - lat0) * m_lat
max_z = -(south - lat0) * m_lat

meta = {
    'source': 'Esri World Imagery (Z18 5x5)',
    'zoom': z,
    'pixelSize': size,
    'imageUrl': '/data-assets/satellite/taizicheng_z18.jpg',
    'boundsLatLon': {'north': north, 'south': south, 'west': west, 'east': east},
    'boundsENU': {
        'minX': round(min_x, 2),
        'maxX': round(max_x, 2),
        'minZ': round(min_z, 2),
        'maxZ': round(max_z, 2),
        'widthM': round(max_x - min_x, 2),
        'depthM': round(max_z - min_z, 2),
        'centerX': round((min_x + max_x) / 2.0, 2),
        'centerZ': round((min_z + max_z) / 2.0, 2),
    }
}
with open(out_meta, 'w', encoding='utf-8') as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)
print(json.dumps(meta, ensure_ascii=False))
`;
  const { stdout, stderr } = await execFileAsync(PYTHON_EXE, ['-c', pyScript], { maxBuffer: 10 * 1024 * 1024 });
  if (stderr) console.warn(stderr);
  console.log('[Satellite] OK:', stdout.trim());
}

main().catch((err) => {
  console.error('[Satellite] FATAL:', err);
  process.exit(1);
});
