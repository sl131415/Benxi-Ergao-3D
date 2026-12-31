# -*- coding: utf-8 -*-
"""
平山·三校片区开放地理数据抓取（v0.16 开图前置；免密钥）
用法：python -X utf8 pipeline/fetch_pingshan_geo.py sat|osm|all

输出（全部相对仓库根，不写本机绝对路径）：
  web/public/static-data/pingshan/sat_pingshan.jpg    Esri World Imagery z17（粗定位 + 可作底图）
  data/gis/pingshan_meta.json                         本地世界坐标（原点=三校片区参考点）与 bbox
  data/gis/open_osm_pingshan.json                     Overpass 建筑/道路/学校用地（ODbL）
  data/gis/pingshan_dem.json                          Terrarium z14 高程（用于起伏地形）
"""
import json, os, sys, math, io, time
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fetch_open_geo as base  # noqa: E402

ROOT = base.ROOT
OUT_GIS = os.path.join(ROOT, 'data', 'gis')
OUT_PINGSHAN = os.path.join(ROOT, 'web', 'public', 'static-data', 'pingshan')

# 平山三校片区：本溪高中（东明路91号）+ 实验中学（师范街3号）+ 展望学校（环山路8号一带，待图面定位）
# bbox 覆盖东明路/师范街/环山路北段，足够定位三校与校际街区。
PINGSHAN = dict(south=41.2785, north=41.3005, west=123.7560, east=123.7860)
# 独立世界原点（与明山校区 chunk 0_0 无关）：靠近本溪高中与实验中学的中点
ORIGIN_LAT = 41.29070
ORIGIN_LON = 123.77340
M_LAT = base.M_LAT
M_LON = base.M_LON

def ensure_dirs():
    os.makedirs(OUT_GIS, exist_ok=True)
    os.makedirs(OUT_PINGSHAN, exist_ok=True)

def ll_to_local(lat, lon):
    """经纬度 → 平山独立世界坐标（x 东, z 南，米）。"""
    return round((lon - ORIGIN_LON) * M_LON, 2), round(-(lat - ORIGIN_LAT) * M_LAT, 2)

def build_sat(z=17, out_w=1536):
    ensure_dirs()
    print('[SAT] pingshan z=%d bbox=%s' % (z, PINGSHAN), flush=True)
    url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    canvas, tiles = base.stitch_tiles(z, PINGSHAN, url, 'jpg', pause=0.22)
    x0, y0 = base.sample_latlon(tiles, PINGSHAN['north'], PINGSHAN['west'])
    x1, y1 = base.sample_latlon(tiles, PINGSHAN['south'], PINGSHAN['east'])
    x0 = max(0, min(canvas.size[0] - 2, x0)); x1 = max(1, min(canvas.size[0] - 1, x1))
    y0 = max(0, min(canvas.size[1] - 2, y0)); y1 = max(1, min(canvas.size[1] - 1, y1))
    crop = canvas.crop((x0, y0, x1, y1))
    src_w, src_h = crop.size
    out_h = int(round(out_w * (PINGSHAN['north'] - PINGSHAN['south']) * M_LAT / ((PINGSHAN['east'] - PINGSHAN['west']) * M_LON)))
    crop = crop.resize((out_w, out_h), Image.LANCZOS)
    p = os.path.join(OUT_PINGSHAN, 'sat_pingshan.jpg')
    crop.save(p, 'JPEG', quality=84)
    min_x, min_z = ll_to_local(PINGSHAN['north'], PINGSHAN['west'])
    max_x, max_z = ll_to_local(PINGSHAN['south'], PINGSHAN['east'])
    meta = dict(
        name='pingshan', zoom=z, w=out_w, h=out_h, source='Esri World Imagery', file='pingshan/sat_pingshan.jpg',
        bbox=PINGSHAN,
        origin=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON, metersPerDegLat=M_LAT, metersPerDegLon=M_LON),
        boundsENU=dict(minX=min_x, maxX=max_x, minZ=min_z, maxZ=max_z,
                       widthM=round(max_x - min_x, 2), depthM=round(max_z - min_z, 2),
                       centerX=round((min_x + max_x) / 2, 2), centerZ=round((min_z + max_z) / 2, 2)),
        note='平山独立世界坐标；大峪/太子城的明山 chunk 坐标不适用。sat_pingshan.jpg 为 z17 粗定位底图，可继续换 z18/手工配准。',
    )
    with open(os.path.join(OUT_GIS, 'pingshan_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_PINGSHAN, 'pingshan_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('[SAT] wrote %s %dx%d %.1f KB (src %dx%d)' % (p, out_w, out_h, os.path.getsize(p) / 1024.0, src_w, src_h), flush=True)
    return meta

def build_osm():
    ensure_dirs()
    b = PINGSHAN
    q = ('[out:json][timeout:120];(way["building"](%.5f,%.5f,%.5f,%.5f);way["highway"](%.5f,%.5f,%.5f,%.5f);'
         'way["leisure"](%.5f,%.5f,%.5f,%.5f);way["landuse"](%.5f,%.5f,%.5f,%.5f);'
         'way["amenity"](%.5f,%.5f,%.5f,%.5f););out geom;') % (
        b['south'], b['west'], b['north'], b['east'], b['south'], b['west'], b['north'], b['east'],
        b['south'], b['west'], b['north'], b['east'], b['south'], b['west'], b['north'], b['east'],
        b['south'], b['west'], b['north'], b['east'])
    print('[OSM] pingshan query ...', flush=True)
    j = base.overpass(q)
    bld, road, other = [], [], []
    for e in j.get('elements', []):
        tags = e.get('tags', {}) or {}
        geom = [[round(p['lon'], 6), round(p['lat'], 6)] for p in e.get('geometry', [])]
        if len(geom) < 2:
            continue
        local = [ll_to_local(lat, lon) for lon, lat in geom]
        item = dict(id=e.get('id'), tags=tags, geom=geom, local=local)
        if 'building' in tags:
            name = tags.get('name', '')
            bld.append(item)
        elif 'highway' in tags:
            road.append(item)
        else:
            other.append(item)
    out = dict(source='OpenStreetMap via Overpass API (ODbL)', bbox=b,
               origin=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON, metersPerDegLat=M_LAT, metersPerDegLon=M_LON),
               buildings=bld, roads=road, landuse=other)
    p = os.path.join(OUT_GIS, 'open_osm_pingshan.json')
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('[OSM] pingshan: buildings=%d roads=%d other=%d (%.1f KB)' % (len(bld), len(road), len(other), os.path.getsize(p) / 1024.0), flush=True)
    named = [(x['tags'].get('name'), len(x['geom'])) for x in bld if x['tags'].get('name')]
    print('[OSM] named buildings:', named[:40], flush=True)
    schools = [(x['tags'].get('name'), x['tags'].get('amenity'), len(x['geom'])) for x in other if x['tags'].get('amenity') == 'school']
    print('[OSM] school areas:', schools[:40], flush=True)
    return out

def build_dem(cols=192, rows=192):
    ensure_dirs()
    z = 14
    url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
    print('[DEM] pingshan terrarium z=%d ...' % z, flush=True)
    canvas, tiles = base.stitch_tiles(z, PINGSHAN, url)
    px = canvas.load()
    vals = []
    for j in range(rows):
        lat = PINGSHAN['north'] + (PINGSHAN['south'] - PINGSHAN['north']) * (j / (rows - 1))
        row = []
        for i in range(cols):
            lon = PINGSHAN['west'] + (PINGSHAN['east'] - PINGSHAN['west']) * (i / (cols - 1))
            x, y = base.sample_latlon(tiles, lat, lon)
            x = max(0, min(canvas.size[0] - 1, x)); y = max(0, min(canvas.size[1] - 1, y))
            row.append(round(base.terrarium_elev(px[x, y]), 1))
        vals.append(row)
    allv = [v for r in vals for v in r]
    out = dict(source='AWS Open Data Terrain Tiles (Mapzen Terrarium, z=14)', bbox=PINGSHAN, origin=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON),
               cols=cols, rows=rows, min=min(allv), max=max(allv), mean=round(sum(allv) / len(allv), 1), values=vals,
               note='values[j][i] 绝对海拔(m)，j 北→南，i 西→东；平山独立世界高度 = 海拔 - 谷底基准（由前端取样）')
    p = os.path.join(OUT_GIS, 'pingshan_dem.json')
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('[DEM] wrote %s min=%.1f max=%.1f mean=%.1f (%.1f KB)' % (p, min(allv), max(allv), sum(allv) / len(allv), os.path.getsize(p) / 1024.0), flush=True)

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'sat'):
        build_sat()
    if which in ('all', 'osm'):
        build_osm()
    if which in ('all', 'dem'):
        build_dem()
