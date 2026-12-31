/** v0.17.0 全城 18 点传送注册表：明山主页面与平山三校页共用。坐标为各页面本地坐标(u 东 / v 南)，world 为明山世界坐标需先转本地。 */
export type TeleportRegion = 'mingshan_campus' | 'mingshan_city' | 'pingshan';
export interface TeleportPoint { id: string; region: TeleportRegion; name: string; sub: string; u?: number; v?: number; y?: number; yaw?: number; world?: [number, number]; spawn?: string; icon: string; }
export const TELEPORT_TABS: Array<{ id: TeleportRegion; title: string; hint: string }> = [
  { id: 'mingshan_campus', title: '明山 · 二高校园', hint: '东临街真校门 / 教学区 / 地下城 / 校外街' },
  { id: 'mingshan_city', title: '明山 · 太子城与大峪', hint: '滨河 / 枫叶广场 / 富虹酒店 / 红桥 / 大峪一中' },
  { id: 'pingshan', title: '平山 · 三校教育片区', hint: '三校校际互传 · 独立校车，不做道路硬连' },
];
export const TELEPORT_POINTS: TeleportPoint[] = [
  { id: 'ergao_gate', region: 'mingshan_campus', name: '南主校门', sub: '崇德尚美 · 开智养正', u: 84, v: 146.5, y: 0.16, yaw: Math.PI, icon: '🏫' },
  { id: 'east_gate', region: 'mingshan_campus', name: '东临街真校门', sub: 'u125.8 · v67 · 峪溪街对面', u: 134.2, v: 67, y: 0.16, yaw: -Math.PI / 2, icon: '🚪' },
  { id: 'photo_spot', region: 'mingshan_campus', name: '操场实景', sub: '2024届毕业照机位', u: 24, v: 72, yaw: -1.35, icon: '📸' },
  { id: 'class_2022_12', region: 'mingshan_campus', name: '高三 13 班', sub: '1F · 崇德尚美 开智养正', u: 91.2, v: 67.2, yaw: 1.57, icon: '📚' },
  { id: 'b1_art', region: 'mingshan_campus', name: 'B1 艺术中心', sub: '画廊 · 钢琴角', u: 22, v: 34, y: -4, yaw: -0.6, icon: '🎨' },
  { id: 'b2_canteen', region: 'mingshan_campus', name: 'B2 地下食堂', sub: '篮球馆 · 窗口', u: 34, v: 91, y: -8, yaw: -1.57, icon: '🍚' },
  { id: 'rooftop', region: 'mingshan_campus', name: '5F 天台', sub: '看太子城天际线', u: 84, v: 67, y: 19, yaw: 1.57, icon: '🌇' },
  { id: 'commercial_street', region: 'mingshan_campus', name: '校外商业街', sub: '晨光奶茶 · 二高文具', u: 150, v: 106, yaw: -1.57, icon: '🧋' },
  { id: 'taizicheng_comm', region: 'mingshan_city', name: '太子城社区', sub: '富虹太子城东社区', u: 194, v: 74, yaw: 1.57, icon: '🏘️' },
  { id: 'maple_plaza', region: 'mingshan_city', name: '枫叶广场', sub: '红枫雕塑 · 滨河舞台', world: [-388, 352], yaw: 1.3, icon: '🍁' },
  { id: 'fuhong_hotel', region: 'mingshan_city', name: '富虹国际饭店', sub: '翠溪路48号', u: -205, v: 136, yaw: 2.4, icon: '🏨' },
  { id: 'riverside_walk', region: 'mingshan_city', name: '太子河滨河步道', sub: '翠溪路 · 滨河护栏', world: [-505, 465], yaw: 1.4, icon: '🌊' },
  { id: 'yuxi_bridge', region: 'mingshan_city', name: '峪溪红桥', sub: '二高 → 大峪连线桥', u: 118, v: 500, yaw: 0.7, icon: '🌉' },
  { id: 'dayu_campus', region: 'mingshan_city', name: '大峪一中', sub: '本溪一中大峪校区', u: 41, v: 2142, yaw: -0.4, icon: '🏫' },
  { id: 'hub', region: 'pingshan', name: '平山三校枢纽', sub: '校车站 · 三校片区中心', spawn: 'hub', icon: '🚌' },
  { id: 'benxi_high', region: 'pingshan', name: '本溪市高级中学', sub: '平山区东明路91号', spawn: 'benxi_high', icon: '🏫' },
  { id: 'experimental', region: 'pingshan', name: '本溪市实验中学', sub: '平山区师范街3号', spawn: 'experimental', icon: '🏫' },
  { id: 'zhanwang', region: 'pingshan', name: '本溪市展望学校', sub: '明山区环山路8号', spawn: 'zhanwang', icon: '🏫' },
];
export function getTeleport(id: string): TeleportPoint | undefined { return TELEPORT_POINTS.find((p) => p.id === id); }
