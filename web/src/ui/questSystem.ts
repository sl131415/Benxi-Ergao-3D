import { localToWorld, worldToLocal } from '../types';
import type { CampusFrame } from '../types';

export interface QuestWaypoint {
  label: string;
  u: number;
  v: number;
  radius: number;
  /** 靠近时显示的路口提示（如「右转进入峪溪街」），配合距离前缀「300m 后」 */
  roadHint?: string;
  roadHintRange?: number;
}

export interface QuestStage {
  id: string;
  title: string;
  subtitle: string;
  waypoints: QuestWaypoint[];
}

export interface QuestSnapshot {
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
  /** 本次 update 是否推进了阶段 */
  advanced: boolean;
  /** 当前目标本地坐标 */
  target: { u: number; v: number };
}

/**
 * GTA-6 风格主线任务链（2024届 5班/13班 校园与城市任务）：
 * 01 返校报到 → 02 课间补给 → 03 文体课 → 04 放学扫货 → 05 城市探索
 */
const STAGES: QuestStage[] = [
  {
    id: 'arrival',
    title: '返校报到',
    subtitle: '2024届 5班/13班 · 校园任务',
    waypoints: [
      { label: '南主校门', u: 84, v: 146.5, radius: 10 },
      { label: '校园中轴广场', u: 84, v: 92, radius: 10 },
      { label: '教学楼 · 高三13班教室', u: 91.2, v: 67.2, radius: 8 },
    ],
  },
  {
    id: 'lunch',
    title: '课间补给',
    subtitle: '地下食堂 · 校园任务',
    waypoints: [
      { label: '教学楼西门楼梯塔', u: 73, v: 60, radius: 8 },
      { label: '食堂下沉广场入口', u: 46, v: 91, radius: 8 },
      { label: '地下食堂(-2F)', u: 34, v: 91, radius: 7 },
    ],
  },
  {
    id: 'pe',
    title: '文体课',
    subtitle: '艺术中心 + 操场 · 校园任务',
    waypoints: [
      { label: '艺术中心(-1F)', u: 22, v: 34, radius: 7 },
      { label: '操场 · 跑道起点', u: 24, v: 72, radius: 12 },
    ],
  },
  {
    id: 'afterschool',
    title: '放学扫货',
    subtitle: '东临街门 → 商业街 · 城市任务',
    waypoints: [
      { label: '东临街门', u: 125.8, v: 128, radius: 8, roadHint: '右转进入峪溪街', roadHintRange: 400 },
      { label: '二高文具 · 校园小卖部', u: 164, v: 106, radius: 10 },
      { label: '富虹·太子城东社区', u: 194, v: 74, radius: 14 },
    ],
  },
  {
    id: 'city',
    title: '城市探索',
    subtitle: '峪溪街 → 太子河 · 城市任务',
    waypoints: [
      { label: '太子河斜拉大桥', u: 31.1, v: 476.1, radius: 34 },
      { label: '富虹·太子城二期南社区', u: 76, v: 178, radius: 20 },
    ],
  },
];

export class QuestSystem {
  private stageIndex = 0;
  private wpIndex = 0;
  private lastYaw = 0;
  private frame: CampusFrame;
  /** 完整导航路线（世界坐标折线，供小地图蓝/黄线绘制） */
  public routePoints: Array<{ x: number; z: number }> = [];

  constructor(frame: CampusFrame) {
    this.frame = frame;
    this.rebuildRoute();
  }

  private currentStage(): QuestStage {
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

  public get total() {
    return STAGES.length;
  }

  /** 主线推进：玩家坐标（世界）+ 面向角，返回快照；阶段完成自动推进 */
  public update(px: number, pz: number, facing: number): QuestSnapshot {
    let advanced = false;
    if (this.stageIndex >= STAGES.length) {
      return {
        stageIndex: this.stageIndex,
        total: STAGES.length,
        progressText: '主线完成',
        title: '毕业快乐',
        subtitle: '本溪二高 · 太子城校区',
        targetLabel: '自由探索中',
        dist: 0,
        hint: '已完成',
        done: true,
        advanced: false,
        target: { u: 0, v: 0 },
      };
    }

    const stage = this.currentStage();
    const wp = stage.waypoints[this.wpIndex];
    const wl = worldToLocal(px, pz, this.frame);
    const local = { u: wl.u, v: wl.v };

    const dist = Math.hypot(local.u - wp.u, local.v - wp.v);

    // 到达当前路点 → 前进
    if (dist <= wp.radius) {
      if (this.wpIndex < stage.waypoints.length - 1) {
        this.wpIndex++;
        advanced = true;
      } else {
        // 阶段完成 → 下一阶段
        this.stageIndex++;
        this.wpIndex = 0;
        advanced = true;
        this.rebuildRoute();
      }
    }

    if (this.stageIndex >= STAGES.length) {
      return {
        stageIndex: this.stageIndex,
        total: STAGES.length,
        progressText: '主线完成',
        title: '毕业快乐',
        subtitle: '本溪二高 · 太子城校区',
        targetLabel: '自由探索中',
        dist: 0,
        hint: '已完成',
        done: true,
        advanced: true,
        target: { u: 0, v: 0 },
      };
    }

    const st = this.currentStage();
    const cur = st.waypoints[this.wpIndex];
    const d2 = Math.hypot(local.u - cur.u, local.v - cur.v);

    let hint: string;
    if (d2 <= cur.radius) {
      hint = '已到达，进入下一个目标';
    } else if (cur.roadHint && d2 <= (cur.roadHintRange ?? 400)) {
      hint = `${Math.max(10, Math.round(d2 / 10) * 10)}m 后${cur.roadHint}`;
    } else {
      const bearing = Math.atan2(cur.u - local.u, cur.v - local.v);
      let delta = bearing - facing;
      delta = ((delta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const abs = Math.abs(delta);
      if (abs < 0.6) hint = '直行';
      else if (abs > Math.PI - 0.5) hint = '掉头';
      else hint = delta > 0 ? '左转' : '右转';
      hint = `${Math.round(d2)}m · ${hint}`;
    }

    return {
      stageIndex: Math.min(this.stageIndex, STAGES.length - 1),
      total: STAGES.length,
      progressText: `主线 ${String(Math.min(this.stageIndex + 1, STAGES.length)).padStart(2, '0')}/${String(STAGES.length).padStart(2, '0')}`,
      title: st.title,
      subtitle: st.subtitle,
      targetLabel: cur.label,
      dist: d2,
      hint,
      done: this.stageIndex >= STAGES.length,
      advanced,
      target: { u: cur.u, v: cur.v },
    };
  }

  /**
   * 主线进度条（世界坐标折线，供小地图蓝/黄线绘制）
   * cutIndex = 当前目标在折线中的下标；前段画蓝（已走过），后段画黄（剩余）
   */
  public getRoute(): { points: Array<{ x: number; z: number }>; cutIndex: number } {
    let cut = 0;
    for (let s = 0; s < this.stageIndex; s++) cut += STAGES[s].waypoints.length;
    cut += this.wpIndex;
    return { points: this.routePoints, cutIndex: Math.min(cut, this.routePoints.length - 1) };
  }

  public get currentStageIndex() {
    return this.stageIndex;
  }

  public get currentWaypointIndex() {
    return this.wpIndex;
  }
}
