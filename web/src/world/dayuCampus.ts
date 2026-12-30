import * as THREE from 'three';
import { asset } from '../assetPath';
import type { CampusFrame } from '../types';
import type { WalkPhysics } from '../player/walkPhysics';
import { buildCampusFromKit, type CampusKitSpec } from './campusKit';

/**
 * 本溪市第一中学（大峪校区）校园生成器
 * ------------------------------------------------------------------
 * 数据源：data/parcels/dayu_yizhong.json 的 campusKit 字段（公开轮廓 OSM way/683732273
 * + 公开招标公告单体清单的示意排布，详见 forge_runs/research/dayu_yizhong_plan.md）。
 *
 * 两种用法：
 *  1) 直接调用（同步）：使用下方与 JSON 逐字段一致的 DAYU_KIT 常量；
 *  2) 想以服务器 JSON 为准：先 `await loadDayuCampusSpec()`（GET /api/parcel/dayu_yizhong，
 *     server/server.mjs 的 /api/parcel/:id 路由已通用支持新地块，无需改 server），
 *     再调用 buildDayuCampus，此时使用 JSON 里的 campusKit。
 */

export type DayuCampusKitSpec = Omit<CampusKitSpec, 'frame' | 'nightCallbacks'>;

/** 与 data/parcels/dayu_yizhong.json#campusKit 保持一致的本地副本（字段顺序、数值完全相同） */
const DAYU_KIT: DayuCampusKitSpec = {
  width: 320,
  depth: 280,
  gates: [
    { side: 'north', at: 290, width: 16 },
    { side: 'east', at: 146, width: 12 },
    { side: 'south', at: 100, width: 10 },
  ],
  buildings: [
    { id: 'teach_main', kind: 'teach', name: '主教学楼', u: 118, v: 60, w: 136, d: 18, h: 19.5, floors: 5, color: '#c45a43' },
    { id: 'lab', kind: 'lab', name: '实验楼', u: 118, v: 104, w: 100, d: 16, h: 19.0, floors: 5 },
    { id: 'lib', kind: 'lib', name: '图书馆（多功能报告厅）', u: 256, v: 76, w: 38, d: 26, h: 19.2, floors: 4 },
    { id: 'admin', kind: 'admin', name: '综合行政楼', u: 260, v: 34, w: 30, d: 18, h: 15.2, floors: 4 },
    { id: 'art', kind: 'other', name: '艺术楼', u: 256, v: 118, w: 36, d: 22, h: 15.2, floors: 4, color: '#bf6a4c' },
    { id: 'gym', kind: 'gym', name: '体育馆', u: 288, v: 176, w: 50, d: 40, h: 16.0, floors: 3 },
    { id: 'canteen', kind: 'canteen', name: '食堂（一层超市）', u: 288, v: 222, w: 40, d: 22, h: 13.5, floors: 3 },
    { id: 'dorm_m', kind: 'dorm', name: '男生宿舍', u: 232, v: 252, w: 42, d: 14, h: 20.4, floors: 6 },
    { id: 'dorm_f', kind: 'dorm', name: '女生宿舍', u: 286, v: 252, w: 42, d: 14, h: 20.4, floors: 6 },
    { id: 'guard', kind: 'other', name: '门卫室', u: 270, v: 5, w: 6, d: 4, h: 3.2, floors: 1 },
  ],
  track: { u: 100, v: 180, rx: 88, rz: 48 },
  bleachers: { u: 100, v: 236, length: 90, depth: 8 },
  parking: { u: 52, v: 256, w: 60, d: 20 },
  flag: { u: 118, v: 84 },
  plaque: '本溪市第一中学',
  greenery: 0.55,
};

let cachedKit: DayuCampusKitSpec | null = null;

/** 可选：从服务器读取 data/parcels/dayu_yizhong.json 并缓存其 campusKit 字段（供 buildDayuCampus 优先使用） */
export async function loadDayuCampusSpec(): Promise<DayuCampusKitSpec> {
  const res = await fetch(asset('static-data/parcel_dayu_yizhong.json'));
  if (!res.ok) throw new Error(`加载 dayu_yizhong 地块失败：HTTP ${res.status}`);
  const parcel = (await res.json()) as { campusKit?: DayuCampusKitSpec };
  if (!parcel.campusKit || !Array.isArray(parcel.campusKit.buildings)) {
    throw new Error('dayu_yizhong.json 缺少 campusKit.buildings');
  }
  cachedKit = parcel.campusKit;
  return cachedKit;
}

/** 生成大峪一中整座校园并挂到 scene；不启动渲染循环、不触碰 main.ts / hud.ts */
export function buildDayuCampus(
  scene: THREE.Object3D,
  physics: WalkPhysics,
  frame: CampusFrame,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): { group: THREE.Group; stats: { buildings: number; colliders: number; meshes: number } } {
  const kit = cachedKit ?? DAYU_KIT;
  const spec: CampusKitSpec = { ...kit, frame, nightCallbacks };
  const result = buildCampusFromKit(scene, physics, spec);
  result.group.name = 'dayu_yizhong_campus';

  let meshes = 0;
  result.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes++;
  });

  return {
    group: result.group,
    stats: {
      buildings: kit.buildings.length,
      colliders: result.colliders,
      meshes,
    },
  };
}
