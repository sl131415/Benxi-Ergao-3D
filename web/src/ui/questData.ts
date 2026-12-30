/**
 * GTA 风任务链 2.0 · 任务脚本数据（9 阶段）
 * 只放纯数据与纯函数，不依赖 DOM / three，方便单测与 HUD / main 复用。
 */

export interface QuestWaypoint {
  label: string;
  u: number;
  v: number;
  radius: number;
  /** 靠近时显示的路口提示（如「右转进入峪溪街」），配合距离前缀「300m 后」 */
  roadHint?: string;
  roadHintRange?: number;
  /** 需要所在楼层（本地 y，如 -2F 食堂 = -8）；不填则不校验楼层 */
  y?: number;
  /** 楼层容差（默认 3） */
  yTol?: number;
}

export interface QuestReward {
  money?: number;
  buff?: { seconds: number; mult: number; label: string };
}

export type QuestRequire =
  | { type: 'interact'; id: string; label?: string }
  | { type: 'flag'; id: string; label?: string }
  | { type: 'minMoney'; value: number; label?: string };

export interface QuestStageV2 {
  id: string;
  title: string;
  /** 兼容旧快照的副标题（不填时回退到 brief） */
  subtitle?: string;
  /** 一句话任务说明（HUD 任务卡显示） */
  brief: string;
  /** 到达型目标（沿用现有结构） */
  waypoints: QuestWaypoint[];
  /** 额外完成条件（可选，全部满足才算完成本阶段） */
  require?: QuestRequire[];
  /** 失败条件（可选）：超时秒数（从阶段开始计时） */
  timeLimitSec?: number;
  reward?: QuestReward;
  /** 阶段提示（如「按 E 找老张查校牌」） */
  hint?: string;
}

/** 旧名字别名，保持向后兼容 */
export type QuestStage = QuestStageV2;

export interface QuestCtx {
  /** 当前零花钱（供 require.type === 'minMoney' 判定） */
  money?: number;
  /** 是否骑行中（预留给骑行类阶段） */
  riding?: boolean;
  /** 玩家面向角（弧度，forward = (-sin yaw, -cos yaw) 时传 yaw + π） */
  facing?: number;
}

export interface QuestSnapshot {
  // ---- 旧字段（保持兼容） ----
  stageIndex: number; // 0-based
  total: number;
  progressText: string;
  title: string;
  subtitle: string;
  targetLabel: string;
  /** 距目标距离（米，本地平面距离） */
  dist: number;
  /** 转向提示：直行/左转/右转/掉头/已到达 */
  hint: string;
  done: boolean;
  /** 本次 update 是否完成了阶段（推进到下一阶段） */
  advanced: boolean;
  /** 当前目标本地坐标 */
  target: { u: number; v: number };

  // ---- V2 扩展 ----
  stageId: string;
  brief: string;
  /** 阶段提示（stage.hint） */
  tip: string;
  /** 尚未完成的额外条件文案（'' 表示无） */
  requireText: string;
  /** 所有路点已到达，正在等待交互/flag 条件 */
  waitingInteract: boolean;
  /** 阶段限时（秒），无限时为 null */
  timeLimit: number | null;
  /** 剩余时间（秒），无限时为 null；失败时为 0 */
  timeLeft: number | null;
  failed: boolean;
  failReason: string;
  /** 最近一次阶段完成获得的奖励（未完成过为 null） */
  lastReward: QuestReward | null;
  /** 奖励文案，如「✔ 阶段完成 +¥3 · 煎饼之力 25s ×1.35」 */
  rewardText: string;
  /** 奖励序号：每次阶段完成 +1（主工程师可用它判断是否发了新奖励） */
  rewardSeq: number;
  wpIndex: number;
  wpTotal: number;
  /** 本次 update 是否推进了路点 */
  wpAdvanced: boolean;
  completed: string[];
}

// =====================================================================
// 任务链：9 阶段（保留原 13 个路点做骨架，按主题重组）
// =====================================================================
export const STAGES: QuestStageV2[] = [
  {
    id: 'morning',
    title: '早读不迟到',
    subtitle: '本溪二高 · 早读',
    brief: '早读铃响之前，从南主校门赶到教学楼高三(13)班。',
    hint: '沿中轴广场一直往北，进教学楼到高三(13)班',
    waypoints: [
      { label: '南主校门', u: 84, v: 146.5, radius: 10 },
      { label: '校园中轴广场', u: 84, v: 92, radius: 10 },
      { label: '教学楼 · 高三13班教室', u: 91.2, v: 67.2, radius: 8 },
    ],
    timeLimitSec: 180,
    reward: { money: 2 },
  },
  {
    id: 'badge',
    title: '校门口查校牌',
    subtitle: '本溪二高 · 校门岗亭',
    brief: '老张在西门岗亭值班，回去亮一下校牌，顺便听他唠两句。',
    hint: '回到校门口找老张，按 E 亮出校牌',
    waypoints: [{ label: '校门口 · 老张岗亭', u: 77, v: 135.5, radius: 6 }],
    require: [{ type: 'interact', id: 'guard_zhang', label: '按 E 找老张亮校牌' }],
    reward: { money: 2 },
  },
  {
    id: 'water',
    title: '去小卖部买瓶水',
    subtitle: '东临街门 → 二高文具',
    brief: '出东临街门右转，去二高文具零食摊买瓶水，顺带囤点辣条。',
    hint: '出东临街门沿峪溪街到二高文具摊，按 E 买水',
    waypoints: [
      { label: '东临街门', u: 125.8, v: 128, radius: 8, roadHint: '右转进入峪溪街', roadHintRange: 400 },
      { label: '二高文具 · 校园小卖部', u: 155.6, v: 94, radius: 6 },
    ],
    require: [{ type: 'interact', id: 'stall_stationery', label: '按 E 在文具摊买瓶水' }],
    reward: { money: 2 },
  },
  {
    id: 'jianbing',
    title: '西街煎饼果子',
    subtitle: '太子城西街 · 早市',
    brief: '西街早市的煎饼果子早餐车，来一套加俩蛋，奖励零花钱和 25 秒加速。',
    hint: '穿过校园到西街煎饼果子早餐车，按 E 买一套',
    waypoints: [{ label: '西街 · 煎饼果子早餐车', u: -10.9, v: 50, radius: 5 }],
    require: [{ type: 'interact', id: 'stall_jianbing', label: '按 E 来一套煎饼果子' }],
    reward: { money: 3, buff: { seconds: 25, mult: 1.35, label: '煎饼之力' } },
  },
  {
    id: 'track',
    title: '操场三圈',
    subtitle: '本溪二高 · 操场跑道',
    brief: '刚吃完煎饼得消消食，绕操场跑道跑三圈——小陈还在操场等你。',
    hint: '绕操场跑道依次经过三个打卡点',
    waypoints: [
      { label: '操场跑道 · 起点', u: 24, v: 72, radius: 12 },
      { label: '操场东直道', u: 54, v: 80, radius: 12 },
      { label: '操场北弯道', u: 38, v: 106, radius: 12 },
    ],
    reward: { money: 3 },
  },
  {
    id: 'canteen',
    title: '地下食堂打饭',
    subtitle: '地下 -2F · 食堂1号窗',
    brief: '从教学楼西门楼梯塔下到 -2F 食堂，去 1 号窗找王阿姨多要点肉。',
    hint: '下到 -2F，在 1 号窗按 E 找王阿姨打饭',
    waypoints: [
      { label: '教学楼西门楼梯塔', u: 73, v: 60, radius: 8 },
      { label: '食堂下沉广场入口', u: 46, v: 91, radius: 8 },
      { label: '地下食堂(-2F) · 1号窗', u: 56.5, v: 89, radius: 6, y: -8, yTol: 3 },
    ],
    require: [{ type: 'interact', id: 'auntie_wang', label: '按 E 找王阿姨打饭' }],
    reward: { money: 2 },
  },
  {
    id: 'piano',
    title: '艺术中心钢琴',
    subtitle: '艺术中心 -1F · 红枫画廊',
    brief: '地下 -1F 红枫画廊尽头有架钢琴，弹一曲给路过的学弟学妹听。',
    hint: '下到 -1F 艺术中心，在画廊钢琴前按 E 弹奏',
    waypoints: [
      { label: '艺术中心(-1F)入口', u: 22, v: 34, radius: 7, y: -4, yTol: 3 },
      { label: '红枫画廊 · 钢琴', u: 62, v: 28, radius: 5, y: -4, yTol: 3 },
    ],
    require: [{ type: 'interact', id: 'piano', label: '按 E 弹一曲' }],
    reward: { money: 2 },
  },
  {
    id: 'ride',
    title: '骑上辽E去商业街兜风',
    subtitle: '峪溪街 → 太子城商业街',
    brief: '晚自习前还有点时间：出东临街门，骑上辽E 去峪溪街商业街兜一圈。',
    hint: '按 Q 召唤辽E 电动车、F 上车，沿峪溪街到商业街和太子城社区',
    waypoints: [
      { label: '东临街门', u: 125.8, v: 128, radius: 8, roadHint: '右转进入峪溪街', roadHintRange: 400 },
      { label: '峪溪街 · 商业街口', u: 150, v: 106, radius: 12 },
      { label: '富虹·太子城东社区', u: 194, v: 74, radius: 14 },
    ],
    timeLimitSec: 300,
    reward: { money: 5 },
  },
  {
    id: 'evening',
    title: '回校晚自习',
    subtitle: '本溪二高 · 晚自习',
    brief: '天黑前赶回学校，走进高三(13)班教室，把今天的故事收个尾。',
    hint: '从南主校门回校，经中轴广场进高三(13)班',
    waypoints: [
      { label: '南主校门', u: 84, v: 146.5, radius: 10 },
      { label: '校园中轴广场', u: 84, v: 92, radius: 10 },
      { label: '教学楼 · 高三13班教室', u: 91.2, v: 67.2, radius: 8 },
    ],
    timeLimitSec: 300,
    reward: { money: 10 },
  },
];

// =====================================================================
// 互动点坐标表（与 interaction/storySystem.ts 保持一致，用于反查互动事件）
// =====================================================================
export interface StoryInteractPoint {
  event: string;
  label: string;
  u: number;
  v: number;
  y: number;
  radius: number;
  yTol: number;
}

export const STORY_INTERACT_POINTS: StoryInteractPoint[] = [
  { event: 'interact:stall_jianbing', label: '煎饼果子早餐车', u: -10.9, v: 50, y: 0.16, radius: 4.6, yTol: 3.4 },
  { event: 'interact:stall_bbq', label: '炭火烤串摊', u: -10.9, v: 58, y: 0.16, radius: 4.6, yTol: 3.4 },
  { event: 'interact:stall_doupi', label: '烤豆皮·烤冷面摊', u: -10.9, v: 66, y: 0.16, radius: 4.6, yTol: 3.4 },
  { event: 'interact:stall_fruit', label: '新鲜水果三轮车', u: 36, v: -11.5, y: 0.16, radius: 4.6, yTol: 3.4 },
  { event: 'interact:stall_stationery', label: '二高文具零食摊', u: 155.6, v: 94, y: 0.16, radius: 4.6, yTol: 3.4 },
  { event: 'interact:guard_zhang', label: '老张 · 校门保安', u: 77, v: 135.5, y: 0.16, radius: 4.2, yTol: 3.0 },
  { event: 'interact:classmate_chen', label: '小陈 · 老同学', u: 44, v: 58, y: 0.16, radius: 4.2, yTol: 3.0 },
  { event: 'interact:auntie_wang', label: '王阿姨 · 食堂1号窗', u: 56.5, v: 89, y: -8, radius: 4.4, yTol: 3.0 },
  { event: 'interact:piano', label: '艺术中心钢琴', u: 62, v: 28, y: -4, radius: 4.2, yTol: 2.8 },
];

/** 按本地坐标反查最可能触发的互动事件（story.interact 返回 true 后调用） */
export function matchStoryInteractEvent(u: number, v: number, y = 0): string | null {
  let best: StoryInteractPoint | null = null;
  let bestD = Infinity;
  for (const p of STORY_INTERACT_POINTS) {
    const d = Math.hypot(u - p.u, v - p.v);
    if (d > p.radius) continue;
    if (Math.abs(y - p.y) > p.yTol) continue;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best ? best.event : null;
}

// =====================================================================
// 事件 / 条件归一化
// =====================================================================

/** 互动点 id 归一化：stall_jianbing / npc_guard_zhang / wang → jianbing / guard_zhang / auntie_wang */
export function canonInteractId(raw: string): string {
  let id = String(raw ?? '').trim().toLowerCase();
  if (id.startsWith('interact:')) id = id.slice('interact:'.length).trim();
  id = id.replace(/^npc_/, '').replace(/^stall_/, '');
  const alias: Record<string, string> = {
    wang: 'auntie_wang',
    chen: 'classmate_chen',
    guard: 'guard_zhang',
  };
  return alias[id] ?? id;
}

/** 事件归一化：'interact:stall_jianbing' → 'interact:jianbing'；'flag:xxx' → 'flag:xxx' */
export function normalizeQuestEvent(event: string): string {
  const s = String(event ?? '').trim();
  const i = s.indexOf(':');
  if (i < 0) return `interact:${canonInteractId(s)}`;
  const type = s.slice(0, i).trim().toLowerCase();
  const rest = s.slice(i + 1).trim();
  if (type === 'interact') return `interact:${canonInteractId(rest)}`;
  return `${type}:${rest.toLowerCase()}`;
}

/** 额外条件对应的本地事件 token（minMoney 不走事件） */
export function requireEventToken(req: QuestRequire): string | null {
  if (req.type === 'interact') return `interact:${canonInteractId(req.id)}`;
  if (req.type === 'flag') return `flag:${String(req.id).trim().toLowerCase()}`;
  return null;
}

const REQUIRE_LABELS: Record<string, string> = {
  'interact:guard_zhang': '按 E 找老张亮校牌',
  'interact:stationery': '按 E 在文具摊买瓶水',
  'interact:jianbing': '按 E 来一套煎饼果子',
  'interact:auntie_wang': '按 E 找王阿姨打饭',
  'interact:piano': '按 E 弹一曲',
};

/** 额外条件的中文提示文案 */
export function requireLabel(req: QuestRequire): string {
  if (req.label) return req.label;
  if (req.type === 'minMoney') return `零花钱 ≥ ¥${req.value}`;
  const token = requireEventToken(req);
  if (token && REQUIRE_LABELS[token]) return REQUIRE_LABELS[token];
  if (req.type === 'flag') return `触发「${req.id}」`;
  return `完成互动：${req.id}`;
}

/** 奖励文案：+¥3 · 煎饼之力 25s ×1.35 */
export function rewardTextOf(reward: QuestReward | null | undefined): string {
  if (!reward) return '';
  const parts: string[] = [];
  if (typeof reward.money === 'number' && reward.money > 0) parts.push(`+¥${reward.money}`);
  if (reward.buff) parts.push(`${reward.buff.label} ${reward.buff.seconds}s ×${reward.buff.mult}`);
  if (parts.length === 0) return '';
  return `✔ 阶段完成 ${parts.join(' · ')}`;
}
