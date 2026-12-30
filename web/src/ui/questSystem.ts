import { localToWorld, worldToLocal } from '../types';
import type { CampusFrame } from '../types';
import {
  STAGES,
  normalizeQuestEvent,
  requireEventToken,
  requireLabel,
  rewardTextOf,
} from './questData';
import type {
  QuestCtx,
  QuestRequire,
  QuestReward,
  QuestSnapshot,
  QuestStageV2,
  QuestWaypoint,
} from './questData';

export type {
  QuestCtx,
  QuestRequire,
  QuestReward,
  QuestSnapshot,
  QuestStage,
  QuestStageV2,
  QuestWaypoint,
} from './questData';
export {
  STAGES,
  STORY_INTERACT_POINTS,
  matchStoryInteractEvent,
  normalizeQuestEvent,
} from './questData';

const SAVE_KEY = 'benxi_quest_v2';

interface QuestSave {
  stageIndex: number;
  completed: string[];
  ts: number;
}

export interface QuestSystemOptions {
  /** 阶段完成且带奖励时回调（主工程师可在此加零花钱 / 发 buff；也可轮询 snap.rewardSeq） */
  onReward?: (reward: QuestReward, stage: QuestStageV2) => void;
}

interface SnapFlags {
  advanced: boolean;
  wpAdvanced: boolean;
}

interface LocalPos {
  u: number;
  v: number;
  /** null 表示调用方没传楼层（旧签名兼容），此时跳过楼层校验 */
  y: number | null;
}

/**
 * GTA 风主线任务链 2.0（9 阶段）：
 * 早读不迟到 → 校门口查校牌 → 去小卖部买瓶水 → 西街煎饼果子 → 操场三圈
 * → 地下食堂打饭 → 艺术中心钢琴 → 骑上辽E去商业街兜风 → 回校晚自习
 *
 * - 每阶段：路点到达 + 可选 require（interact / flag / minMoney）+ 可选限时失败 + 奖励
 * - 失败：isFailed() === true，retryStage() 原地重来当前阶段
 * - 存档：localStorage[benxi_quest_v2] = { stageIndex, completed, ts }
 */
export class QuestSystem {
  private stageIndex = 0;
  private wpIndex = 0;
  private stageTime = 0;
  private failed = false;
  private failReason = '';
  /** 本阶段已收到的外部事件（归一化 token：interact:xxx / flag:xxx） */
  private stageEvents = new Set<string>();
  private completed: string[] = [];
  private lastReward: QuestReward | null = null;
  private rewardSeq = 0;
  private lastLocal: LocalPos = { u: 0, v: 0, y: null };
  private lastFacing = 0;
  private lastCtx: QuestCtx = {};
  private frame: CampusFrame;
  private opts: QuestSystemOptions;
  /** 完整导航路线（世界坐标折线，供小地图蓝/黄线绘制） */
  public routePoints: Array<{ x: number; z: number }> = [];

  constructor(frame: CampusFrame, opts: QuestSystemOptions = {}) {
    this.frame = frame;
    this.opts = opts;
    this.load();
    this.rebuildRoute();
  }

  // =====================================================================
  // 公开 API
  // =====================================================================

  public get total() {
    return STAGES.length;
  }

  /**
   * 每逻辑帧调用，返回当前阶段快照。
   * 新签名：update(dt, { u, v, y }, { money, riding, facing })
   * 兼容旧签名：update(px, pz, facing)（世界坐标，dt 按 1/60 计，不校验楼层）
   */
  public update(
    dt: number,
    pos?: { u: number; v: number; y?: number } | number,
    ctx?: QuestCtx | number
  ): QuestSnapshot {
    let step = 0;
    let local: LocalPos = { ...this.lastLocal };
    let facing = this.lastFacing;
    let qctx: QuestCtx = this.lastCtx;

    if (typeof pos === 'number') {
      // ---- 旧签名兼容：update(px, pz, facing)（px 落在 dt 形参位，pz 落在 pos 位） ----
      const px = dt;
      const pz = pos;
      const f = typeof ctx === 'number' ? ctx : 0;
      const wl = worldToLocal(px, pz, this.frame);
      local = { u: wl.u, v: wl.v, y: null };
      facing = f;
      qctx = { facing: f };
      step = 1 / 60;
      this.lastLocal = local;
      this.lastFacing = facing;
      this.lastCtx = qctx;
    } else {
      step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
      if (pos) {
        local = {
          u: pos.u,
          v: pos.v,
          y: typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : null,
        };
        this.lastLocal = local;
      }
      if (ctx && typeof ctx === 'object') {
        qctx = ctx;
        this.lastCtx = qctx;
        if (typeof ctx.facing === 'number' && Number.isFinite(ctx.facing)) {
          facing = ctx.facing;
          this.lastFacing = facing;
        }
      }
    }

    if (this.stageIndex >= STAGES.length) return this.doneSnapshot(false);
    if (this.failed) return this.snap(local, facing, qctx, { advanced: false, wpAdvanced: false });

    const stage = STAGES[this.stageIndex];
    this.stageTime += step;

    // 1) 路点到达（按顺序，一次只推进一个）
    let wpAdvanced = false;
    if (this.wpIndex < stage.waypoints.length) {
      const wp = stage.waypoints[this.wpIndex];
      if (this.waypointReached(wp, local)) {
        this.wpIndex++;
        wpAdvanced = true;
      }
    }

    // 2) 完成判定：全部路点到达 + 全部额外条件满足
    const wpDone = this.wpIndex >= stage.waypoints.length;
    if (wpDone && this.requiresSatisfied(stage, qctx)) {
      this.completeCurrentStage();
      if (this.stageIndex >= STAGES.length) return this.doneSnapshot(true);
      return this.snap(local, facing, qctx, { advanced: true, wpAdvanced });
    }

    // 3) 限时失败判定
    const limit = stage.timeLimitSec;
    if (typeof limit === 'number' && limit > 0 && this.stageTime > limit) {
      this.failed = true;
      this.failReason = `超过 ${Math.round(limit)} 秒，任务超时`;
      return this.snap(local, facing, qctx, { advanced: false, wpAdvanced });
    }

    return this.snap(local, facing, qctx, { advanced: false, wpAdvanced });
  }

  /**
   * 外部事件：'interact:stall_jianbing' / 'interact:guard_zhang' / 'interact:auntie_wang' / 'interact:piano'
   * / 'flag:entered_shop' ...（id 自动归一化：stall_ / npc_ 前缀会被去掉）
   */
  public notify(event: string): void {
    if (this.stageIndex >= STAGES.length || this.failed) return;
    if (!event) return;
    this.stageEvents.add(normalizeQuestEvent(event));
  }

  /** 当前阶段快照（不推进任何状态） */
  public snapshot(): QuestSnapshot {
    if (this.stageIndex >= STAGES.length) return this.doneSnapshot(false);
    return this.snap(this.lastLocal, this.lastFacing, this.lastCtx, {
      advanced: false,
      wpAdvanced: false,
    });
  }

  /** 失败后重来当前阶段：清空本阶段计时/路点/交互进度（玩家位置不动） */
  public retryStage(): void {
    if (!this.failed) return;
    this.failed = false;
    this.failReason = '';
    this.stageTime = 0;
    this.wpIndex = 0;
    this.stageEvents.clear();
  }

  /** 跳关（?story=N 或调试）；0-based，越界自动收敛 */
  public jumpTo(stageIndex: number): void {
    const n = Number.isFinite(stageIndex) ? Math.floor(stageIndex) : 0;
    this.stageIndex = Math.max(0, Math.min(n, STAGES.length));
    this.wpIndex = 0;
    this.stageTime = 0;
    this.failed = false;
    this.failReason = '';
    this.stageEvents.clear();
    this.lastReward = null;
    this.rebuildRoute();
    this.save();
  }

  /** 清空存档并回到第 1 阶段 */
  public resetSave(): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(SAVE_KEY);
    } catch {
      /* 隐私模式 / 非浏览器环境忽略 */
    }
    this.stageIndex = 0;
    this.wpIndex = 0;
    this.stageTime = 0;
    this.failed = false;
    this.failReason = '';
    this.stageEvents.clear();
    this.completed = [];
    this.lastReward = null;
    this.rewardSeq = 0;
    this.rebuildRoute();
  }

  /** 是否处于失败态（HUD 显示「任务失败 · 按 T 重来」） */
  public isFailed(): boolean {
    return this.failed;
  }

  /**
   * 主线进度条（世界坐标折线，供小地图蓝/黄线绘制）
   * cutIndex = 当前目标在折线中的下标；前段画蓝（已走过），后段画黄（剩余）
   */
  public getRoute(): { points: Array<{ x: number; z: number }>; cutIndex: number } {
    let cut = 0;
    for (let s = 0; s < this.stageIndex && s < STAGES.length; s++) cut += STAGES[s].waypoints.length;
    cut += this.wpIndex;
    return { points: this.routePoints, cutIndex: Math.min(cut, Math.max(0, this.routePoints.length - 1)) };
  }

  public get currentStageIndex() {
    return this.stageIndex;
  }

  public get currentWaypointIndex() {
    return this.wpIndex;
  }

  public get currentRewardSeq() {
    return this.rewardSeq;
  }

  // =====================================================================
  // 内部逻辑
  // =====================================================================

  private currentStage(): QuestStageV2 {
    return STAGES[Math.min(this.stageIndex, STAGES.length - 1)];
  }

  private rebuildRoute() {
    const pts: Array<{ x: number; z: number }> = [];
    for (let s = 0; s < STAGES.length; s++) {
      for (const w of STAGES[s].waypoints) {
        const ww = localToWorld(w.u, w.v, this.frame);
        pts.push({ x: ww.x, z: ww.z });
      }
    }
    this.routePoints = pts;
  }

  private waypointReached(wp: QuestWaypoint, local: LocalPos): boolean {
    if (local.y !== null && typeof wp.y === 'number') {
      const tol = typeof wp.yTol === 'number' ? wp.yTol : 3;
      if (Math.abs(local.y - wp.y) > tol) return false;
    }
    return Math.hypot(local.u - wp.u, local.v - wp.v) <= wp.radius;
  }

  private requireSatisfied(req: QuestRequire, ctx: QuestCtx): boolean {
    if (req.type === 'minMoney') {
      return typeof ctx.money === 'number' && ctx.money >= req.value;
    }
    const token = requireEventToken(req);
    return token !== null && this.stageEvents.has(token);
  }

  private requiresSatisfied(stage: QuestStageV2, ctx: QuestCtx): boolean {
    if (!stage.require || stage.require.length === 0) return true;
    return stage.require.every((r) => this.requireSatisfied(r, ctx));
  }

  private completeCurrentStage(): void {
    const stage = STAGES[this.stageIndex];
    const reward = stage.reward ?? null;
    this.lastReward = reward;
    this.rewardSeq++;
    if (!this.completed.includes(stage.id)) this.completed.push(stage.id);
    this.stageIndex++;
    this.wpIndex = 0;
    this.stageTime = 0;
    this.stageEvents.clear();
    this.failed = false;
    this.failReason = '';
    this.rebuildRoute();
    this.save();
    if (reward && (reward.money || reward.buff)) {
      try {
        this.opts.onReward?.(reward, stage);
      } catch {
        /* 主工程师回调异常不影响任务链 */
      }
    }
  }

  private snap(local: LocalPos, facing: number, ctx: QuestCtx, flags: SnapFlags): QuestSnapshot {
    const stage = this.currentStage();
    const wpTotal = stage.waypoints.length;
    const wpDone = this.wpIndex >= wpTotal;
    const curWp: QuestWaypoint | undefined = wpDone
      ? stage.waypoints[wpTotal - 1]
      : stage.waypoints[this.wpIndex];
    const target = curWp ? { u: curWp.u, v: curWp.v } : { u: 0, v: 0 };
    const dist = Math.hypot(local.u - target.u, local.v - target.v);

    // 额外条件（未满足的）
    const pending = (stage.require ?? []).filter((r) => !this.requireSatisfied(r, ctx));
    const requireText = pending.map((r) => requireLabel(r)).join(' + ');
    const waitingInteract = wpDone && pending.length > 0;

    const limit = typeof stage.timeLimitSec === 'number' && stage.timeLimitSec > 0 ? stage.timeLimitSec : null;
    const timeLeft = limit === null ? null : this.failed ? 0 : Math.max(0, limit - this.stageTime);

    // 导航提示
    let hint: string;
    if (this.failed) {
      hint = '任务失败 · 按 T 重来';
    } else if (wpDone) {
      hint = pending.length > 0 ? `已到达 · ${requireText}` : '已到达，进入下一个目标';
    } else if (!curWp) {
      hint = '直行';
    } else {
      const yMismatch =
        local.y !== null &&
        typeof curWp.y === 'number' &&
        Math.abs(local.y - curWp.y) > (typeof curWp.yTol === 'number' ? curWp.yTol : 3);
      if (yMismatch) {
        hint = `目标在 ${curWp.y! < 0 ? `${Math.abs(curWp.y!)}m 地下层` : `${curWp.y}m 层`} · 请上下楼`;
      } else if (dist <= curWp.radius) {
        hint = '已到达，进入下一个目标';
      } else if (curWp.roadHint && dist <= (curWp.roadHintRange ?? 400)) {
        hint = `${Math.max(10, Math.round(dist / 10) * 10)}m 后${curWp.roadHint}`;
      } else {
        const bearing = Math.atan2(curWp.u - local.u, curWp.v - local.v);
        let delta = bearing - facing;
        delta = ((delta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        const abs = Math.abs(delta);
        let turn: string;
        if (abs < 0.6) turn = '直行';
        else if (abs > Math.PI - 0.5) turn = '掉头';
        else turn = delta > 0 ? '左转' : '右转';
        hint = `${Math.round(dist)}m · ${turn}`;
      }
    }

    const targetLabel = wpDone ? (requireText || '完成本阶段') : curWp ? curWp.label : '自由探索中';

    return {
      stageIndex: Math.min(this.stageIndex, STAGES.length - 1),
      total: STAGES.length,
      progressText: `第 ${String(Math.min(this.stageIndex + 1, STAGES.length)).padStart(2, '0')}/${String(STAGES.length).padStart(2, '0')} 阶段`,
      title: stage.title,
      subtitle: stage.subtitle ?? stage.brief,
      targetLabel,
      dist,
      hint,
      done: false,
      advanced: flags.advanced,
      target,
      stageId: stage.id,
      brief: stage.brief,
      tip: stage.hint ?? '',
      requireText,
      waitingInteract,
      timeLimit: limit,
      timeLeft,
      failed: this.failed,
      failReason: this.failReason,
      lastReward: this.lastReward,
      rewardText: rewardTextOf(this.lastReward),
      rewardSeq: this.rewardSeq,
      wpIndex: this.wpIndex,
      wpTotal,
      wpAdvanced: flags.wpAdvanced,
      completed: [...this.completed],
    };
  }

  private doneSnapshot(advanced: boolean): QuestSnapshot {
    return {
      stageIndex: STAGES.length,
      total: STAGES.length,
      progressText: '主线完成',
      title: '毕业快乐',
      subtitle: '本溪二高 · 太子城校区',
      targetLabel: '自由探索中',
      dist: 0,
      hint: '已完成',
      done: true,
      advanced,
      target: { u: 0, v: 0 },
      stageId: '',
      brief: '九段任务全部完成，继续自由探索本溪城吧！',
      tip: '',
      requireText: '',
      waitingInteract: false,
      timeLimit: null,
      timeLeft: null,
      failed: false,
      failReason: '',
      lastReward: this.lastReward,
      rewardText: rewardTextOf(this.lastReward),
      rewardSeq: this.rewardSeq,
      wpIndex: 0,
      wpTotal: 0,
      wpAdvanced: false,
      completed: [...this.completed],
    };
  }

  // =====================================================================
  // 存档
  // =====================================================================

  private load(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<QuestSave> | null;
      if (!data || typeof data !== 'object') return;
      const idx = Number(data.stageIndex);
      if (Number.isFinite(idx)) {
        this.stageIndex = Math.max(0, Math.min(Math.floor(idx), STAGES.length));
      }
      if (Array.isArray(data.completed)) {
        this.completed = data.completed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      /* 存档损坏 / 隐私模式：从第 1 阶段开始 */
    }
  }

  private save(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const data: QuestSave = {
        stageIndex: this.stageIndex,
        completed: [...this.completed],
        ts: Date.now(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }
  }
}
