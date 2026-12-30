# -*- coding: utf-8 -*-
r"""
开放地理数据抓取（免密钥）：真地形 DEM + OSM 矢量 + Esri 卫星瓦片
用法：在仓库根目录执行 python -X utf8 pipeline/fetch_open_geo.py dem|osm|sat|all
输出：
  data/gis/open_dem_taizicheng_dayu.json   —— 真实高程网格（Terrarium / Mapzen / AWS Open Data）
  data/gis/open_osm_dayu.json              —— 大峪片区 OSM 建筑/道路（Overpass API）
  data/gis/open_osm_riverside.json         —— 枫叶广场/富虹/翠溪路 OSM 建筑/道路
  web/public/static-data/sat_dayu.jpg      —— 大峪片区卫星正射底图（Esri World Imagery）
  web/public/static-data/sat_riverside.jpg —— 枫叶广场/富虹片区卫星正射底图
"""
import json
import hashlib
import math
import os
import sys
import time
import urllib.request
import urllib.parse
import io
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_GIS = os.path.join(ROOT, 'data', 'gis')
OUT_STATIC = os.path.join(ROOT, 'web', 'public', 'static-data')
UA = 'Benxi3D-GIS/1.0 (open-data; contact: local)'
# 瓦片磁盘缓存（forge_runs/ 已被 .gitignore 忽略）：脚本可中断续跑，不重复打源站
TILE_CACHE = os.path.join(ROOT, 'forge_runs', 'tile_cache')

# 世界坐标原点（与 chunk 0_0 一致）
ORIGIN_LAT = 41.3141441
ORIGIN_LON = 123.7996478
M_LAT = 111132.0
M_LON = 83612.5836

# 覆盖范围：太子城校区 + 枫叶广场/富虹 + 峪溪桥 + 大峪一中
BBOX = dict(south=41.2940, north=41.3220, west=123.7820, east=123.8300)


def fetch(url, timeout=40, retries=6, cache=False, pause=0.0):
    """带磁盘缓存的下载。Esri 在连续快速拉瓦片时会回 403（限流），这里指数退避后再试。"""
    cpath = None
    if cache:
        os.makedirs(TILE_CACHE, exist_ok=True)
        cpath = os.path.join(TILE_CACHE, hashlib.sha1(url.encode('utf-8')).hexdigest())
        if os.path.exists(cpath) and os.path.getsize(cpath) > 512:
            with open(cpath, 'rb') as f:
                return f.read()
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = r.read()
            if cpath:
                tmp = cpath + '.part'
                with open(tmp, 'wb') as f:
                    f.write(data)
                os.replace(tmp, cpath)
            if pause:
                time.sleep(pause)
            return data
        except Exception as e:  # noqa
            last = e
            code = getattr(e, 'code', None)
            if code in (403, 429, 500, 502, 503, 504) or code is None:
                time.sleep(min(30, 3.0 * (2 ** i)))
            else:
                time.sleep(1.5 + i)
    raise RuntimeError('fetch failed %s: %s' % (url, last))


def lon2tile(lon, z):
    return int(math.floor((lon + 180.0) / 360.0 * (2 ** z)))


def lat2tile(lat, z):
    r = math.radians(lat)
    return int(math.floor((1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * (2 ** z)))


def tile2lon(x, z):
    return x / (2 ** z) * 360.0 - 180.0


def tile2lat(y, z):
    n = math.pi - 2.0 * math.pi * y / (2 ** z)
    return math.degrees(math.atan(math.sinh(n)))


def stitch_tiles(z, bbox, url_tpl, fmt='png', pause=0.0):
    x0, x1 = lon2tile(bbox['west'], z), lon2tile(bbox['east'], z)
    y0, y1 = lat2tile(bbox['north'], z), lat2tile(bbox['south'], z)
    nx, ny = x1 - x0 + 1, y1 - y0 + 1
    canvas = Image.new('RGB', (nx * 256, ny * 256))
    for j in range(ny):
        for i in range(nx):
            url = url_tpl.format(z=z, x=x0 + i, y=y0 + j)
            data = fetch(url, cache=True, pause=pause)
            im = Image.open(io.BytesIO(data)).convert('RGB')
            canvas.paste(im, (i * 256, j * 256))
    return canvas, dict(z=z, x0=x0, y0=y0, nx=nx, ny=ny)


def sample_latlon(tiles, lat, lon):
    """按经纬度取像素（最近邻）"""
    z, x0, y0 = tiles['z'], tiles['x0'], tiles['y0']
    px = (lon - tile2lon(x0, z)) / (tile2lon(x0 + 1, z) - tile2lon(x0, z)) * 256.0
    py = (tile2lat(y0, z) - lat) / (tile2lat(y0, z) - tile2lat(y0 + 1, z)) * 256.0
    return int(px), int(py)


def terrarium_elev(px):
    r, g, b = px
    return (r * 256.0 + g + b / 256.0) - 32768.0


def build_dem(cols=256, rows=256):
    print('[DEM] fetching terrarium tiles z=14 ...')
    canvas, tiles = stitch_tiles(14, BBOX, 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png')
    print('      stitched %dx%d px' % canvas.size)
    px = canvas.load()
    values = []
    for j in range(rows):
        lat = BBOX['north'] + (BBOX['south'] - BBOX['north']) * (j / (rows - 1))
        row = []
        for i in range(cols):
            lon = BBOX['west'] + (BBOX['east'] - BBOX['west']) * (i / (cols - 1))
            x, y = sample_latlon(tiles, lat, lon)
            x = max(0, min(canvas.size[0] - 1, x))
            y = max(0, min(canvas.size[1] - 1, y))
            row.append(round(terrarium_elev(px[x, y]), 1))
        values.append(row)
    allv = [v for r in values for v in r]
    print('      elevation min=%.1f max=%.1f mean=%.1f' % (min(allv), max(allv), sum(allv) / len(allv)))
    out = dict(
        source='AWS Open Data Terrain Tiles (Mapzen Terrarium, z=14)',
        bbox=BBOX, cols=cols, rows=rows,
        origin=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON, metersPerDegLat=M_LAT, metersPerDegLon=M_LON),
        note='values[j][i] 为绝对海拔（米），j 从北到南、i 从西到东',
        values=values,
    )
    os.makedirs(OUT_GIS, exist_ok=True)
    p = os.path.join(OUT_GIS, 'open_dem_taizicheng_dayu.json')
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('[DEM] wrote %s (%.1f KB)' % (p, os.path.getsize(p) / 1024.0))
    return values


def overpass(query):
    data = urllib.parse.urlencode({'data': query}).encode('utf-8')
    req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=data, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode('utf-8'))


def build_osm(name, south, west, north, east, timeout=90):
    q = '[out:json][timeout:%d];(way["building"](%.5f,%.5f,%.5f,%.5f);way["highway"](%.5f,%.5f,%.5f,%.5f);way["leisure"](%.5f,%.5f,%.5f,%.5f);way["landuse"](%.5f,%.5f,%.5f,%.5f););out geom;' % (
        timeout, south, west, north, east, south, west, north, east, south, west, north, east, south, west, north, east)
    print('[OSM] %s query ...' % name)
    j = overpass(q)
    els = j.get('elements', [])
    bld, road, other = [], [], []
    for e in els:
        tags = e.get('tags', {}) or {}
        geom = [[round(p['lon'], 6), round(p['lat'], 6)] for p in e.get('geometry', [])]
        if len(geom) < 2:
            continue
        item = dict(id=e.get('id'), tags=tags, geom=geom)
        if 'building' in tags:
            bld.append(item)
        elif 'highway' in tags:
            road.append(item)
        else:
            other.append(item)
    out = dict(source='OpenStreetMap via Overpass API (ODbL)', bbox=dict(south=south, west=west, north=north, east=east),
               buildings=bld, roads=road, landuse=other)
    p = os.path.join(OUT_GIS, 'open_osm_%s.json' % name)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('[OSM] %s: buildings=%d roads=%d other=%d  (%.1f KB)' % (name, len(bld), len(road), len(other), os.path.getsize(p) / 1024.0))
    return out


def build_sat(name, south, west, north, east, z=17, out_w=1024):
    print('[SAT] %s z=%d ...' % (name, z))
    canvas, tiles = stitch_tiles(z, dict(south=south, north=north, west=west, east=east),
                                 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'jpg',
                                 pause=0.25)
    # 裁到 bbox
    x0, y0 = sample_latlon(tiles, north, west)
    x1, y1 = sample_latlon(tiles, south, east)
    x0, x1 = max(0, min(canvas.size[0] - 2, x0)), max(1, min(canvas.size[0] - 1, x1))
    y0, y1 = max(0, min(canvas.size[1] - 2, y0)), max(1, min(canvas.size[1] - 1, y1))
    crop = canvas.crop((x0, y0, x1, y1))
    out_h = int(round(out_w * (north - south) * M_LAT / ((east - west) * M_LON)))
    crop = crop.resize((out_w, out_h), Image.LANCZOS)
    os.makedirs(OUT_STATIC, exist_ok=True)
    p = os.path.join(OUT_STATIC, 'sat_%s.jpg' % name)
    crop.save(p, 'JPEG', quality=82)
    # 世界坐标（ENU，与 chunk 0_0 同一原点）：供 three.js 直接贴到地面
    min_x = (west - ORIGIN_LON) * M_LON
    max_x = (east - ORIGIN_LON) * M_LON
    min_z = (ORIGIN_LAT - north) * M_LAT
    max_z = (ORIGIN_LAT - south) * M_LAT
    meta = dict(
        name=name, zoom=z, w=out_w, h=out_h,
        bbox=dict(south=south, west=west, north=north, east=east),
        boundsENU=dict(
            minX=round(min_x, 2), maxX=round(max_x, 2), minZ=round(min_z, 2), maxZ=round(max_z, 2),
            widthM=round(max_x - min_x, 2), depthM=round(max_z - min_z, 2),
            centerX=round((min_x + max_x) / 2, 2), centerZ=round((min_z + max_z) / 2, 2),
        ),
        source='Esri World Imagery', file='sat_%s.jpg' % name,
    )
    for folder in (OUT_GIS, OUT_STATIC):
        with open(os.path.join(folder, 'sat_%s_meta.json' % name), 'w', encoding='utf-8') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
    print('[SAT] %s: %dx%d -> %s (%.1f KB)' % (name, out_w, out_h, p, os.path.getsize(p) / 1024.0))


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'dem'):
        build_dem()
    if which in ('all', 'osm'):
        # 大峪一中片区（含周边街区）
        build_osm('dayu', 41.2950, 123.8080, 41.3075, 123.8280)
        # 太子城滨河片区（枫叶广场 / 富虹饭店 / 翠溪路）
        build_osm('riverside', 41.3040, 123.7860, 41.3175, 123.8060)
    if which in ('all', 'sat'):
        build_sat('dayu', 41.2960, 123.8090, 41.3065, 123.8270, z=17, out_w=1024)
        build_sat('riverside', 41.3050, 123.7870, 41.3170, 123.8050, z=17, out_w=1024)
