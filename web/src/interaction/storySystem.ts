import * as THREE from 'three';
import type { ParcelData } from '../types';
import { localToWorld } from '../types';
import type { PlayerController } from '../player/controller';

export interface StorySystemOptions {
  /** 主工程师传入 hud.showToast */
  toast?: (msg: string) => void;
  /** 零花钱变化回调（消费/彩蛋） */
  onMoneyChange?: (money: number) => void;
}

interface StoryOption {
  label: string;
  /** 选择后跳转的节点 id；不填表示关闭对话 */
  next?: string;
  /** 选择时执行；若返回字符串则覆盖跳转节点（例如 'nofunds'），否则按 next 走或关闭 */
  onSelect?: () => string | void;
}

interface StoryNode {
  speaker: string;
  lines: string[];
  options?: StoryOption[];
}

type PointKind = 'stall' | 'npc' | 'piano';

interface StoryPoint {
  id: string;
  kind: PointKind;
  label: string;
  speaker: string;
  u: number;
  v: number;
  y: number;
  radius: number;
  /** 垂直容差（默认 2.5；地下点收紧到 2.0~2.2，保证地上同坐标不触发） */
  yTol: number;
  /** 固定提示文案；摊位冷却时改用冷却文案 */
  prompt: string;
  node: string;
  price?: number;
  cooldown?: number;
  world: THREE.Vector3;
}

interface ActiveDialog {
  nodeId: string;
  node: StoryNode;
  vendor: string;
  lineIdx: number;
  chars: number;
  shownChars: number;
  revealed: boolean;
  optionsShown: boolean;
}

const STALL_COOLDOWN = 25;
const START_MONEY = 20;
const CHARS_PER_SEC = 34;

/**
 * GTA 风「本溪爆梗」分支对话 + 摊位消费 + 5 类互动点。
 * - 摊位（5 个）：煎饼果子 / 炭火烤串 / 烤豆皮·烤冷面 / 水果三轮车 / 二高文具零食摊（各 25s 冷却 + 零花钱 + 加速 buff）
 * - 老张（校门保安，查校牌 / 借零花钱彩蛋）
 * - 小陈（老同学，单挑篮球 / 聊高三）
 * - 王阿姨（地下 -2F 食堂，多来点肉不抖勺）
 * - 艺术中心钢琴（B1，WebAudio 现场合成 ~10s 旋律）
 */
export class StorySystem {
  private points: StoryPoint[] = [];
  private nodes: Record<string, StoryNode> = {};
  private cooldownUntil: Record<string, number> = {};
  private flags: Record<string, boolean> = {};

  private money = START_MONEY;
  private time = 0;
  private active: ActiveDialog | null = null;
  private activePoint: StoryPoint | null = null;
  private currentVendor = '';
  private pendingToasts: string[] = [];
  private nofundsDiff = 0;
  private lastAdvanceAt = -1e9;

  private backdropEl!: HTMLElement;
  private dialogEl!: HTMLElement;
  private speakerEl!: HTMLElement;
  private textEl!: HTMLElement;
  private optionsEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private moneyEl!: HTMLElement;
  private domReady = false;

  private audioCtx: AudioContext | null = null;
  private pianoGain: GainNode | null = null;

  private readonly onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);

  constructor(
    private scene: THREE.Scene,
    private parcel: ParcelData,
    private player: PlayerController,
    private opts: StorySystemOptions = {}
  ) {
    this.buildPoints();
    this.buildNodes();
    this.buildDom();
    this.setMoney(START_MONEY);
    try {
      window.addEventListener('keydown', this.onKeyDown);
    } catch {
      /* 非浏览器环境忽略 */
    }
  }

  // =====================================================================
  // 公开 API（主工程师按此接线）
  // =====================================================================

  /** 每帧调用：更新对话/提示/距离检测/动画 */
  public update(dt: number): void {
    const step = Math.max(0, Math.min(dt || 0, 0.1));
    this.time += step;
    const a = this.active;
    if (!a || !this.domReady) return;
    const line = a.node.lines[a.lineIdx] ?? '';
    if (!a.revealed) {
      a.chars += step * CHARS_PER_SEC;
      const n = Math.min(line.length, Math.floor(a.chars));
      if (n !== a.shownChars) {
        a.shownChars = n;
        this.textEl.textContent = line.slice(0, n);
      }
      if (n >= line.length) {
        a.revealed = true;
        this.onLineComplete();
      }
    }
  }

  /** 玩家当前位置附近可触发的提示文案；没有返回 null */
  public getPrompt(pos: THREE.Vector3): string | null {
    if (this.active) return null;
    const p = this.findPoint(pos);
    if (!p) return null;
    if (p.kind === 'stall') {
      const cd = this.cooldownLeft(p.id);
      if (cd > 0) return `${p.label}：刚买过，歇会儿（${Math.ceil(cd)} 秒）`;
    }
    return p.prompt;
  }

  /** 玩家按 E 时调用：距离内触发对话/消费返回 true，否则 false */
  public interact(pos: THREE.Vector3): boolean {
    if (this.active) {
      this.advanceFromUser();
      return true;
    }
    const pl = this.player as any;
    if (pl && (pl.isAerial || pl.isRiding)) return false;
    const p = this.findPoint(pos);
    if (!p) return false;
    if (p.kind === 'stall') {
      const cd = this.cooldownLeft(p.id);
      if (cd > 0) {
        this.emitToast(`${p.label}：刚买过，歇会儿，${Math.ceil(cd)} 秒后再来～`);
        return true;
      }
    }
    this.activePoint = p;
    this.currentVendor = p.speaker;
    this.openNode(p.node);
    return true;
  }

  /** 对话弹窗是否打开（打开时主循环会冻结玩家移动与其它交互） */
  public isOpen(): boolean {
    return this.active !== null;
  }

  /** 额外：当前零花钱 */
  /** 任务奖励等外部来源加零花钱（任务链 2.0 用） */
  public grantMoney(n: number): void {
    this.addMoney(n);
  }

  public getMoney(): number {
    return this.money;
  }

  /** 额外：强制关闭对话（例如切传送/打开 HUD modal 前） */
  public closeDialog(): void {
    this.close('force');
  }

  /** 额外：卸载 DOM 与键盘监听 */
  public dispose(): void {
    try {
      window.removeEventListener('keydown', this.onKeyDown);
    } catch {
      /* ignore */
    }
    this.close('dispose');
    this.backdropEl?.remove();
    this.moneyEl?.remove();
    try {
      if (this.audioCtx) void this.audioCtx.close();
    } catch {
      /* ignore */
    }
  }

  // =====================================================================
  // 互动点
  // =====================================================================

  private buildPoints(): void {
    const frame = this.parcel?.frame ?? { originX: 0, originZ: 0, rotationY: 0, widthU: 128, depthV: 140.6 };
    const npcs = Array.isArray(this.parcel?.npcs) ? this.parcel.npcs : [];
    const npcPos = (id: string, du: number, dv: number, dy: number) => {
      const s = npcs.find((n) => n.id === id);
      return {
        u: s && Number.isFinite(s.u) ? s.u : du,
        v: s && Number.isFinite(s.v) ? s.v : dv,
        y: s && s.y !== undefined && Number.isFinite(s.y) ? s.y : dy,
      };
    };

    const mk = (
      p: Omit<StoryPoint, 'world'>,
      wx?: number,
      wz?: number
    ): StoryPoint => {
      const w = localToWorld(p.u, p.v, frame);
      const world = new THREE.Vector3(wx ?? w.x, p.y, wz ?? w.z);
      return { ...p, world };
    };

    const zhang = npcPos('guard_zhang', 77, 135.5, 0.16);
    const chen = npcPos('classmate_chen', 44, 58, 0.16);
    const wang = npcPos('auntie_wang', 56.5, 89, -8);

    this.points = [
      // ---- 5 个摊位（太子城西街 / 北街 / 东门商业街）----
      mk({
        id: 'jianbing',
        kind: 'stall',
        label: '煎饼果子早餐车',
        speaker: '煎饼果子早餐车 · 王大姐',
        u: -10.9, v: 50, y: 0.16, radius: 3.4, yTol: 3.0,
        prompt: '按 E 来一套煎饼果子（¥6）',
        node: 'stall_jianbing', price: 6, cooldown: STALL_COOLDOWN,
      }),
      mk({
        id: 'bbq',
        kind: 'stall',
        label: '炭火烤串摊',
        speaker: '炭火烤串摊 · 大勇哥',
        u: -10.9, v: 58, y: 0.16, radius: 3.4, yTol: 3.0,
        prompt: '按 E 来十串炭火烤串（¥15）',
        node: 'stall_bbq', price: 15, cooldown: STALL_COOLDOWN,
      }),
      mk({
        id: 'doupi',
        kind: 'stall',
        label: '烤豆皮 · 烤冷面摊',
        speaker: '烤豆皮 · 烤冷面摊 · 小宇',
        u: -10.9, v: 66, y: 0.16, radius: 3.4, yTol: 3.0,
        prompt: '按 E 来份烤豆皮加辣（¥8）',
        node: 'stall_doupi', price: 8, cooldown: STALL_COOLDOWN,
      }),
      mk({
        id: 'fruit',
        kind: 'stall',
        label: '新鲜水果三轮车',
        speaker: '新鲜水果三轮车 · 老胡',
        u: 36, v: -11.5, y: 0.16, radius: 3.4, yTol: 3.0,
        prompt: '按 E 来斤脆甜苹果（¥5）',
        node: 'stall_fruit', price: 5, cooldown: STALL_COOLDOWN,
      }),
      mk({
        id: 'stationery',
        kind: 'stall',
        label: '二高文具零食摊',
        speaker: '二高文具零食摊 · 摊主大姐',
        u: 155.6, v: 94, y: 0.16, radius: 3.4, yTol: 3.0,
        prompt: '按 E 逛逛文具零食摊（¥10）',
        node: 'stall_stationery', price: 10, cooldown: STALL_COOLDOWN,
      }),
      // ---- 校门口老张（查校牌 / 唠嗑）----
      mk({
        id: 'npc_guard_zhang',
        kind: 'npc',
        label: '老张 · 校门保安',
        speaker: '老张 · 校门保安',
        u: zhang.u, v: zhang.v, y: 0.16, radius: 3.0, yTol: 2.2,
        prompt: '按 E 和老张唠两句（查校牌）',
        node: 'guard_zhang',
      }),
      // ---- 老同学小陈（约篮球赛 / 聊高三）----
      mk({
        id: 'npc_classmate_chen',
        kind: 'npc',
        label: '小陈 · 5班/13班老同学',
        speaker: '小陈 · 5班/13班老同学',
        u: chen.u, v: chen.v, y: 0.16, radius: 3.0, yTol: 2.2,
        prompt: '按 E 找小陈唠唠（单挑 / 聊高三）',
        node: 'chen',
      }),
      // ---- 地下食堂王阿姨（-2F，y=-8）----
      mk({
        id: 'npc_auntie_wang',
        kind: 'npc',
        label: '王阿姨 · 食堂1号窗',
        speaker: '王阿姨 · 食堂1号窗',
        u: wang.u, v: wang.v, y: -8.0, radius: 3.2, yTol: 2.2,
        prompt: '按 E 去 1 号窗打饭（王阿姨手稳得很）',
        node: 'wang',
      }),
      // ---- 艺术中心钢琴（B1，y=-4）----
      mk({
        id: 'piano',
        kind: 'piano',
        label: '艺术中心钢琴',
        speaker: '艺术中心 · 钢琴',
        u: 62, v: 28, y: -4.0, radius: 3.0, yTol: 2.0,
        prompt: '按 E 弹一曲（画廊钢琴）',
        node: 'piano',
      }),
    ];
  }

  private cooldownLeft(id: string): number {
    const until = this.cooldownUntil[id];
    if (!until) return 0;
    return Math.max(0, until - this.time);
  }

  private findPoint(pos: THREE.Vector3 | undefined): StoryPoint | null {
    const pl = this.player as any;
    if (pl && (pl.isAerial || pl.isRiding)) return null;
    const p0 = pos ?? pl?.position;
    if (!p0 || !Number.isFinite(p0.x) || !Number.isFinite(p0.z)) return null;
    let best: StoryPoint | null = null;
    let bestD = Infinity;
    for (const p of this.points) {
      const dx = p0.x - p.world.x;
      const dz = p0.z - p.world.z;
      const d = Math.hypot(dx, dz);
      if (d > p.radius) continue;
      const dy = Math.abs((p0.y ?? 0) - p.world.y);
      if (dy > p.yTol) continue;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  // =====================================================================
  // 零花钱 / buff / toast
  // =====================================================================

  private setMoney(v: number): void {
    const next = Math.max(0, Math.round(v));
    const changed = next !== this.money;
    this.money = next;
    if (this.domReady) {
      this.moneyEl.textContent = `零花钱 ¥${this.money}`;
      if (changed) {
        this.moneyEl.classList.remove('bump');
        // 触发重排以重播动画
        void this.moneyEl.offsetWidth;
        this.moneyEl.classList.add('bump');
      }
    }
    try {
      this.opts.onMoneyChange?.(this.money);
    } catch {
      /* ignore */
    }
  }

  private addMoney(delta: number): void {
    this.setMoney(this.money + delta);
  }

  private emitToast(msg: string): void {
    try {
      this.opts.toast?.(msg);
    } catch {
      /* ignore */
    }
  }

  private flushToasts(): void {
    if (this.pendingToasts.length === 0) return;
    const list = this.pendingToasts.splice(0);
    this.emitToast(list[list.length - 1]);
  }

  /** 摊位购买：钱够 → 扣钱 + 25s 冷却 + 加速 buff + 排队 toast 并关闭；钱不够 → 跳 nofunds 节点 */
  private buyStall(stallId: string, price: number, dur: number, mult: number, toastMsg: string): string | void {
    if (this.money < price) {
      this.nofundsDiff = price - this.money;
      this.pendingToasts.push(`零花钱不够了，去找老张头借点？（还差 ¥${price - this.money}）`);
      return 'nofunds';
    }
    this.setMoney(this.money - price);
    this.cooldownUntil[stallId] = this.time + STALL_COOLDOWN;
    try {
      (this.player as any)?.setSpeedBoost?.(dur, mult);
    } catch {
      /* 主工程师未实现 setSpeedBoost 时静默 */
    }
    this.pendingToasts.push(toastMsg);
    return undefined;
  }

  // =====================================================================
  // 对话脚本
  // =====================================================================

  private buildNodes(): void {
    const buy = (stallId: string, price: number, dur: number, mult: number, toastMsg: string) => () =>
      this.buyStall(stallId, price, dur, mult, toastMsg);

    this.nodes = {
      // ---------------- 通用：零花钱不够 ----------------
      nofunds: {
        speaker: '@vendor',
        lines: [
          '哎呀，零花钱不够了？还差 {diff} 块钱呢。',
          '要不去校门口找老张头借点？他那人嘴硬心软，好说话。',
        ],
        options: [
          { label: '那行吧，回头攒够了再来' },
          { label: '得嘞，我这就去找老张头' },
        ],
      },

      // ---------------- 摊位 1：煎饼果子早餐车 ----------------
      stall_jianbing: {
        speaker: '煎饼果子早餐车 · 王大姐',
        lines: [
          '孩儿啊，上学来啦？咱家煎饼果子绿豆面现摊的，磕俩笨鸡蛋，嘎嘎香！',
          '薄脆是早上现炸的，刷的甜面酱也是本溪老味儿，加肠加辣条你说话。',
          '你们二高学生天天搁这儿排队，我这小推车一早上能摊出去八十多套。',
        ],
        options: [
          { label: '来一套煎饼果子加俩蛋（¥6）', onSelect: buy('jianbing', 6, 25, 1.35, '嘎嘎香！获得 25 秒「煎饼之力」加速 ✨') },
          { label: '少放辣多刷酱，顺便唠唠西街早市', next: 'stall_jianbing_chat' },
          { label: '先看看，闻着就香', onSelect: () => { this.pendingToasts.push('王大姐：不买也中，闻闻味儿不要钱！'); } },
        ],
      },
      stall_jianbing_chat: {
        speaker: '煎饼果子早餐车 · 王大姐',
        lines: [
          '西街早市天不亮就支摊了，豆腐脑、油条、小馄饨，一条街都是热气。',
          '你们二高搬太子城以后，这条街可热闹了，一到放学点儿全是穿紫校服的。',
          '行了，别光唠了，要不要来一套？大姐给你多磕个蛋。',
        ],
        options: [
          { label: '那必须来一套加俩蛋（¥6）', onSelect: buy('jianbing', 6, 25, 1.35, '嘎嘎香！获得 25 秒「煎饼之力」加速 ✨') },
          { label: '下回再吃，先撤了', onSelect: () => { this.pendingToasts.push('王大姐：得嘞，大姐给你留着热乎的！'); } },
        ],
      },

      // ---------------- 摊位 2：炭火烤串摊 ----------------
      stall_bbq: {
        speaker: '炭火烤串摊 · 大勇哥',
        lines: [
          '来啦老弟！炭火刚旺，羊肉串、板筋、实蛋、烤韭菜都搁架上滋滋冒油呢。',
          '咱本溪人撸串讲究个实在，十块钱仨大串，撒料我给你多来点孜然。',
          '二高晚自习一下，这帮学生崽子闻着味儿就过来了，拦都拦不住。',
        ],
        options: [
          { label: '来十串烤串（¥15）', onSelect: buy('bbq', 15, 30, 1.4, '炭火加持！获得 30 秒「撸串冲刺」加速 🔥') },
          { label: '先问一句：你家辣酱咋调的？', next: 'stall_bbq_chat' },
          { label: '路过路过，改天再撸', onSelect: () => { this.pendingToasts.push('大勇哥：成，串给你留着，炭火不熄！'); } },
        ],
      },
      stall_bbq_chat: {
        speaker: '炭火烤串摊 · 大勇哥',
        lines: [
          '辣酱啊？蒜蓉打底，搁点本溪山里的辣椒面，再泼一勺热油——齐活！',
          '尝两串不要钱，好吃你下回多带俩同学来。',
          '咋样，要不要整十串？',
        ],
        options: [
          { label: '整十串！（¥15）', onSelect: buy('bbq', 15, 30, 1.4, '炭火加持！获得 30 秒「撸串冲刺」加速 🔥') },
          { label: '谢啦哥，下回带人再来', onSelect: () => { this.pendingToasts.push('大勇哥：慢走啊老弟，串管够！'); } },
        ],
      },

      // ---------------- 摊位 3：烤豆皮 · 烤冷面摊 ----------------
      stall_doupi: {
        speaker: '烤豆皮 · 烤冷面摊 · 小宇',
        lines: [
          '烤豆皮加辣不？咱这豆皮先刷酱后上火，烤到起泡卷边，撒把香菜葱花。',
          '烤冷面也整一张？加肠加蛋加卫龙，二高学生标配三件套。',
          '别瞅摊子小，我从太子城夜市推过来的，酱料是祖传的。',
        ],
        options: [
          { label: '烤豆皮加辣（¥8）', onSelect: buy('doupi', 8, 25, 1.35, '辣得得劲！获得 25 秒「烤豆皮之力」加速 🌶️') },
          { label: '烤冷面加蛋加肠咋卖？', next: 'stall_doupi_chat' },
          { label: '下次再尝', onSelect: () => { this.pendingToasts.push('小宇：得嘞，豆皮给你留着！'); } },
        ],
      },
      stall_doupi_chat: {
        speaker: '烤豆皮 · 烤冷面摊 · 小宇',
        lines: [
          '加蛋加肠十二，单加蛋十块，管饱！',
          '不过今儿豆皮刚出锅，焦边儿正好，先整份豆皮尝尝？',
        ],
        options: [
          { label: '那来份烤豆皮加辣（¥8）', onSelect: buy('doupi', 8, 25, 1.35, '辣得得劲！获得 25 秒「烤豆皮之力」加速 🌶️') },
          { label: '下回再尝', onSelect: () => { this.pendingToasts.push('小宇：好嘞，烤冷面给你留着面！'); } },
        ],
      },

      // ---------------- 摊位 4：新鲜水果三轮车 ----------------
      stall_fruit: {
        speaker: '新鲜水果三轮车 · 老胡',
        lines: [
          '苹果刚下树，脆生生甜滋滋，五块钱一斤，尝一块不要钱！',
          '三轮车蹬了二十年，二高门口、富虹太子城、北街早市，哪块儿我都熟。',
          '学生娃多吃水果，比成天喝那甜水强。',
        ],
        options: [
          { label: '来斤苹果（¥5）', onSelect: buy('fruit', 5, 20, 1.25, '清爽！获得 20 秒「脆甜苹果」加速 🍎') },
          { label: '大叔给挑俩最甜的，顺便教教咋挑', next: 'stall_fruit_chat' },
          { label: '先不买，谢谢大叔', onSelect: () => { this.pendingToasts.push('老胡：不客气，下回想吃再来！'); } },
        ],
      },
      stall_fruit_chat: {
        speaker: '新鲜水果三轮车 · 老胡',
        lines: [
          '看果脐，凹进去的甜；掂手里沉甸甸的，水分足。',
          '来，大叔给你挑俩又大又红的，称一斤高高的。',
        ],
        options: [
          { label: '那就来斤苹果（¥5）', onSelect: buy('fruit', 5, 20, 1.25, '清爽！获得 20 秒「脆甜苹果」加速 🍎') },
          { label: '先不买，谢谢大叔', onSelect: () => { this.pendingToasts.push('老胡：没事儿，尝尝这块不要钱！'); } },
        ],
      },

      // ---------------- 摊位 5：二高文具零食摊 ----------------
      stall_stationery: {
        speaker: '二高文具零食摊 · 摊主大姐',
        lines: [
          '哎哟，这不是二高的学生嘛！《五年高考三年模拟》、必刷题、错题本，样样都有。',
          '辣条、干脆面、AD 钙奶也齐活，下课十分钟来晚了可抢不着。',
          '买本五三还是来包辣条？你说了算。',
        ],
        options: [
          { label: '买本《五年高考三年模拟》（¥10）', onSelect: buy('stationery', 10, 30, 1.3, '学霸附体！获得 30 秒「五三之力」加速 📘') },
          { label: '买包辣条 + AD 钙奶（¥10）', onSelect: buy('stationery', 10, 30, 1.3, '辣条配钙奶，快乐加倍！获得 30 秒「学霸附体」加速 📘') },
          { label: '就随便翻翻', onSelect: () => { this.pendingToasts.push('摊主大姐：随便看，翻翻不买也中！'); } },
        ],
      },

      // ---------------- 校门口老张 ----------------
      guard_zhang: {
        speaker: '老张 · 校门保安',
        lines: [
          '站住！哎哟——这不是 2024 届那帮小子嘛，毕业了还知道回来看一眼？',
          '来来来，按规矩，校牌亮一下。没带？没带也得说清楚哪班的。',
          '咱二高校门我守了十几年，太子城的风我都认得出。',
        ],
        options: [
          { label: '亮出校牌：2024 届，高三（13）班', next: 'guard_zhang_show' },
          { label: '忘带了张叔，通融通融', next: 'guard_zhang_forgot' },
          { label: '张叔，借我两块钱呗', next: 'guard_zhang_borrow' },
        ],
      },
      guard_zhang_show: {
        speaker: '老张 · 校门保安',
        lines: [
          '嚯！校服穿得板板正正，校牌擦得锃亮，精神！',
          '这才像咱二高的学生。进去吧，操场新刷的线，看着点。',
          '校牌保持得好，张叔奖你两块买冰棍——别跟你李老师说啊。',
        ],
        options: [
          {
            label: '谢谢张叔！',
            onSelect: () => {
              this.addMoney(2);
              this.pendingToasts.push('老张：校牌锃亮，奖励两块买冰棍！零花钱 +¥2');
            },
          },
          {
            label: '张叔，这钱我不能要',
            onSelect: () => { this.pendingToasts.push('老张：嘿，还挺有骨气！那下回给你留根冰棍'); },
          },
        ],
      },
      guard_zhang_forgot: {
        speaker: '老张 · 校门保安',
        lines: [
          '哼，我就知道。按规矩得记一笔——临时校牌押金两块，回头记着还。',
          '进去吧进去吧，下回把校牌揣兜里，别丢三落四的。',
        ],
        options: [
          {
            label: '行行行，记我账上（押金 ¥2）',
            onSelect: () => {
              if (this.money >= 2) {
                this.addMoney(-2);
                this.pendingToasts.push('老张：记你一笔，押金 ¥2 已扣，下回校牌带好！');
              } else {
                this.pendingToasts.push('老张：兜里比脸还干净……先记你一笔，下回一块儿还！');
              }
            },
          },
          {
            label: '张叔，我帮您把门口共享单车摆整齐抵账',
            onSelect: () => { this.pendingToasts.push('老张：嘿，这小子会来事儿！这次就饶了你'); },
          },
        ],
      },
      guard_zhang_borrow: {
        speaker: '老张 · 校门保安',
        lines: [
          '借啥借！零花钱花光了？门口文具摊大姐那儿赊账去，别搁我这儿哭穷。',
          '真要借也行——把你校牌押我这儿，啥时候还钱啥时候拿走。',
        ],
        options: [
          { label: '那还是算了，我自己想办法', onSelect: () => { this.pendingToasts.push('老张：这才对嘛，男子汉自己想办法'); } },
          {
            label: '押就押（借 ¥2）',
            onSelect: () => {
              if (!this.flags.borrowedZhang) {
                this.flags.borrowedZhang = true;
                this.addMoney(2);
                this.pendingToasts.push('老张：说好了啊，回头记得赎校牌！零花钱 +¥2');
              } else {
                this.pendingToasts.push('老张：上回借的两块还没还呢，少来这套！');
              }
            },
          },
        ],
      },

      // ---------------- 老同学小陈 ----------------
      chen: {
        speaker: '小陈 · 5班/13班老同学',
        lines: [
          '哎哟喂！你可算回来了！操场这塑胶跑道还是老样子，咱当年搁这儿跑一千米差点没背过气。',
          '咋样，毕业了在外面混得还行不？我这两天回来找老师办点事。',
          '对了，一会儿干啥去？北边能下艺术中心，南边能下地下二层食堂。',
        ],
        options: [
          { label: '单挑一局？当年你可是被我盖过帽的', next: 'chen_play' },
          { label: '聊聊高三呗，那会儿你天天抄我数学作业', next: 'chen_senior' },
          { label: '你先忙，我四处转转', onSelect: () => { this.pendingToasts.push('小陈：得嘞，回头篮球场见！'); } },
        ],
      },
      chen_play: {
        speaker: '小陈 · 5班/13班老同学',
        lines: [
          '吹吧你就！当年那球明明是你打手了，裁判没吹！',
          '行，正好手痒了，去篮球场，谁输谁请喝冰红茶。',
          '说好了啊，输的人不许赖账！',
        ],
        options: [
          { label: '走，现在就去！', onSelect: () => { this.pendingToasts.push('小陈：走，去篮球场！进了算你赢'); } },
          { label: '等我先逛一圈，回头喊你', onSelect: () => { this.pendingToasts.push('小陈：成，我就在操场等你，别放我鸽子！'); } },
        ],
      },
      chen_senior: {
        speaker: '小陈 · 5班/13班老同学',
        lines: [
          '嘿，那叫借鉴！不过说真的，高三那阵儿虽然累，现在想想还挺想念的。',
          '李老师天天念叨的「崇德尚美、开智养正」，我现在上班了都还能背出来。',
          '13 班后头那排蓝橙柜子，你塞的零食我可一个没动啊。',
        ],
        options: [
          { label: '哈哈，那都是青春啊', onSelect: () => { this.pendingToasts.push('小陈：可不是嘛，青春都留在这操场上了'); } },
          { label: '走，去小卖部买根烤肠', onSelect: () => { this.pendingToasts.push('小陈：刘叔那儿的烤肠，还是五块钱两根的味儿！'); } },
        ],
      },

      // ---------------- 地下食堂王阿姨 ----------------
      wang: {
        speaker: '王阿姨 · 食堂1号窗',
        lines: [
          '来啦孩子！今天 1 号窗有锅包肉、炖豆角，还有你上学时候最爱喝的紫菜蛋花汤。',
          '阿姨在这窗口打了这么多年饭，手稳得很，一勺是一勺。',
          '说吧，今天想吃点啥？',
        ],
        options: [
          { label: '阿姨多来点肉！（抖勺我可看着呢）', next: 'wang_more' },
          { label: '正常打饭就行，一荤一素', next: 'wang_normal' },
        ],
      },
      wang_more: {
        speaker: '王阿姨 · 食堂1号窗',
        lines: [
          '抖勺？阿姨啥时候抖过勺！你看这勺——',
          '哎哟，这一勺肉冒尖了，盘子都快端不住，快接着快接着！',
          '（阿姨偷偷往你兜里塞了两块钱）拿着买瓶水，别说出去啊。',
        ],
        options: [
          {
            label: '谢谢阿姨！阿姨最好了',
            onSelect: () => {
              this.addMoney(2);
              this.pendingToasts.push('阿姨今天手一点没抖！饱腹感 +100，零花钱 +¥2 🍚');
            },
          },
          {
            label: '阿姨这钱我不能要',
            onSelect: () => { this.pendingToasts.push('王阿姨：跟阿姨还客气啥，快吃你的饭去！'); },
          },
        ],
      },
      wang_normal: {
        speaker: '王阿姨 · 食堂1号窗',
        lines: [
          '好嘞，一勺锅包肉，一勺炖豆角，米饭管够。',
          '今天阿姨手稳，你看，一粒米都没洒。',
          '不够吃再来添，汤在那边自己盛。',
        ],
        options: [
          { label: '谢谢阿姨！', onSelect: () => { this.pendingToasts.push('王阿姨：今天手稳得很，一勺没抖，吃饱了才有力气逛学校！'); } },
          { label: '阿姨，再来碗汤', onSelect: () => { this.pendingToasts.push('王阿姨：汤管够，慢点喝，烫！'); } },
        ],
      },

      // ---------------- 艺术中心钢琴 ----------------
      piano: {
        speaker: '艺术中心 · 钢琴',
        lines: [
          '红枫画廊尽头，一架黑色立式钢琴安静地立在灯下，琴盖半开，琴键泛着柔光。',
          '琴谱架上压着一张手写纸条：「会弹的随便弹，弹完记得盖琴盖。」',
          '你的手指不自觉地落在了琴键上。',
        ],
        options: [
          { label: '弹一曲', next: 'piano_play', onSelect: () => { this.playPianoMelody(); } },
          { label: '算了，别扰了画廊的清静', onSelect: () => { this.pendingToasts.push('你轻轻合上琴盖，转身离开画廊'); } },
        ],
      },
      piano_play: {
        speaker: '艺术中心 · 钢琴',
        lines: [
          '（琴声叮咚响起，像夏天的风穿过走廊，在画廊里回荡……）',
          '几个路过的学弟学妹停下脚步，靠着墙听完了整段。',
        ],
        options: [
          { label: '起身，盖好琴盖', onSelect: () => { this.pendingToasts.push('琴声在画廊里回荡… 🎹'); } },
        ],
      },
    };
  }

  // =====================================================================
  // 对话状态机
  // =====================================================================

  private resolveNode(raw: StoryNode, vendor: string): StoryNode {
    return {
      speaker: raw.speaker === '@vendor' ? vendor : raw.speaker,
      lines: raw.lines.map((l) => l.replace(/\{diff\}/g, String(Math.max(1, this.nofundsDiff)))),
      options: raw.options,
    };
  }

  private openNode(nodeId: string): void {
    const raw = this.nodes[nodeId];
    if (!raw) {
      this.close('missing');
      return;
    }
    const node = this.resolveNode(raw, this.currentVendor);
    this.active = {
      nodeId,
      node,
      vendor: this.currentVendor,
      lineIdx: 0,
      chars: 0,
      shownChars: 0,
      revealed: false,
      optionsShown: false,
    };
    this.lastAdvanceAt = performance.now();
    if (this.domReady) {
      this.speakerEl.textContent = node.speaker;
      this.textEl.textContent = '';
      this.clearOptions();
      this.setHint('按 E / 点击 继续 ▸');
      this.backdropEl.classList.add('open');
    }
    try {
      document.body.classList.add('story-open');
    } catch {
      /* ignore */
    }
  }

  private onLineComplete(): void {
    const a = this.active;
    if (!a) return;
    const isLast = a.lineIdx >= a.node.lines.length - 1;
    if (isLast && a.node.options && a.node.options.length > 0) {
      this.showOptions(a.node.options);
    } else if (isLast) {
      this.setHint('按 E / 点击 结束对话');
    } else {
      this.setHint('按 E / 点击 继续 ▸');
    }
  }

  private advanceFromUser(): void {
    const now = performance.now();
    if (now - this.lastAdvanceAt < 70) return;
    this.lastAdvanceAt = now;
    const a = this.active;
    if (!a) return;
    const line = a.node.lines[a.lineIdx] ?? '';
    if (!a.revealed) {
      a.chars = line.length;
      a.shownChars = line.length;
      a.revealed = true;
      if (this.domReady) this.textEl.textContent = line;
      this.onLineComplete();
      return;
    }
    if (a.optionsShown) return;
    if (a.lineIdx < a.node.lines.length - 1) {
      a.lineIdx++;
      a.chars = 0;
      a.shownChars = 0;
      a.revealed = false;
      if (this.domReady) {
        this.textEl.textContent = '';
        this.clearOptions();
        this.setHint('按 E / 点击 继续 ▸');
      }
      return;
    }
    if (!a.node.options || a.node.options.length === 0) this.close('done');
  }

  private selectOption(idx: number): void {
    const a = this.active;
    if (!a || !a.optionsShown) return;
    const opt = a.node.options?.[idx];
    if (!opt) return;
    this.lastAdvanceAt = performance.now();
    let res: string | void;
    try {
      res = opt.onSelect ? opt.onSelect() : undefined;
    } catch {
      res = undefined;
    }
    const nextId = typeof res === 'string' ? res : opt.next;
    if (nextId) {
      this.openNode(nextId);
      return;
    }
    this.close('selected');
  }

  private close(reason: string): void {
    const had = this.active !== null;
    this.active = null;
    if (this.domReady) {
      this.backdropEl.classList.remove('open');
      this.clearOptions();
    }
    try {
      document.body.classList.remove('story-open');
    } catch {
      /* ignore */
    }
    if (had || reason === 'force') {
      // 强制关闭时也把待播报结果清掉，避免延迟到下次对话
      if (reason === 'force' || reason === 'dispose' || reason === 'missing') {
        this.pendingToasts.length = 0;
      } else {
        this.flushToasts();
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.active) return;
    const ae = document.activeElement as HTMLElement | null;
    if (ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return;
    const code = e.code;
    let handled = true;
    if (code === 'KeyE' || code === 'Enter') {
      this.advanceFromUser();
    } else if (code === 'Escape') {
      this.close('esc');
    } else if (code === 'Digit1' || code === 'Numpad1') {
      this.selectOption(0);
    } else if (code === 'Digit2' || code === 'Numpad2') {
      this.selectOption(1);
    } else if (code === 'Digit3' || code === 'Numpad3') {
      this.selectOption(2);
    } else {
      handled = false;
    }
    if (handled) {
      try {
        e.preventDefault();
        e.stopImmediatePropagation();
      } catch {
        /* ignore */
      }
    }
  }

  // =====================================================================
  // DOM
  // =====================================================================

  private buildDom(): void {
    try {
      if (typeof document === 'undefined') return;

      const backdrop = document.createElement('div');
      backdrop.id = 'story-backdrop';
      backdrop.className = 'story-backdrop';
      backdrop.innerHTML = `
        <div id="story-dialog" class="story-dialog" role="dialog" aria-modal="true">
          <div class="story-head">
            <span id="story-speaker" class="story-speaker"></span>
            <span class="story-badge">本溪爆梗</span>
          </div>
          <div id="story-text" class="story-text"></div>
          <div id="story-options" class="story-options"></div>
          <div id="story-hint" class="story-hint">按 E / 点击 继续 ▸</div>
        </div>
      `;
      document.body.appendChild(backdrop);

      const money = document.createElement('div');
      money.id = 'story-money';
      money.className = 'story-money';
      money.textContent = `零花钱 ¥${START_MONEY}`;
      document.body.appendChild(money);

      this.backdropEl = backdrop;
      this.dialogEl = backdrop.querySelector('#story-dialog') as HTMLElement;
      this.speakerEl = backdrop.querySelector('#story-speaker') as HTMLElement;
      this.textEl = backdrop.querySelector('#story-text') as HTMLElement;
      this.optionsEl = backdrop.querySelector('#story-options') as HTMLElement;
      this.hintEl = backdrop.querySelector('#story-hint') as HTMLElement;
      this.moneyEl = money;
      this.domReady = true;

      // 点击对话卡片/背景 → 跳过打字机 / 下一句；点击选项 → 选择
      backdrop.addEventListener('click', (ev) => {
        const t = ev.target as HTMLElement | null;
        if (t && t.closest('.story-option')) return;
        this.advanceFromUser();
      });
      // 选项按钮用事件委托（避免重建按钮时重复绑定）
      this.optionsEl.addEventListener('click', (ev) => {
        const t = ev.target as HTMLElement | null;
        const btn = t?.closest('.story-option') as HTMLElement | null;
        if (!btn) return;
        ev.stopPropagation();
        const idx = Number(btn.dataset.idx);
        if (Number.isFinite(idx)) this.selectOption(idx);
      });
    } catch {
      this.domReady = false;
    }
  }

  private showOptions(options: StoryOption[]): void {
    const a = this.active;
    if (!a || !this.domReady) return;
    a.optionsShown = true;
    this.optionsEl.innerHTML = '';
    options.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'story-option';
      btn.dataset.idx = String(i);
      const key = document.createElement('span');
      key.className = 'story-key';
      key.textContent = String(i + 1);
      const txt = document.createElement('span');
      txt.className = 'story-option-text';
      txt.textContent = opt.label;
      btn.appendChild(key);
      btn.appendChild(txt);
      this.optionsEl.appendChild(btn);
    });
    this.optionsEl.classList.add('open');
    this.setHint(`按 1 / 2 / 3 或点击选择 · Esc 离开`);
  }

  private clearOptions(): void {
    if (!this.domReady) return;
    const a = this.active;
    if (a) a.optionsShown = false;
    this.optionsEl.innerHTML = '';
    this.optionsEl.classList.remove('open');
  }

  private setHint(text: string): void {
    if (!this.domReady) return;
    this.hintEl.textContent = text;
  }

  // =====================================================================
  // WebAudio 现场合成钢琴旋律（~10 秒，五声音阶夏日感，无外部音频文件）
  // =====================================================================

  private playPianoMelody(): void {
    try {
      const w = window as any;
      const AC: typeof AudioContext | undefined = w.AudioContext || w.webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx) this.audioCtx = new AC();
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') void ctx.resume();

      // 停掉上一段（若还在响）
      if (this.pianoGain) {
        try {
          this.pianoGain.gain.cancelScheduledValues(ctx.currentTime);
          this.pianoGain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
        } catch {
          /* ignore */
        }
      }
      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      this.pianoGain = master;

      const t0 = ctx.currentTime + 0.06;
      const beat = 60 / 108; // ≈0.556s/拍，18 拍 ≈ 10 秒
      const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
      const note = (midi: number, startBeat: number, durBeats: number, vol: number) => {
        const t = t0 + startBeat * beat;
        const dur = Math.max(0.3, durBeats * beat + 0.9);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(master);
        const o1 = ctx.createOscillator();
        o1.type = 'triangle';
        o1.frequency.value = freq(midi);
        const o2 = ctx.createOscillator();
        o2.type = 'sine';
        o2.frequency.value = freq(midi) * 2.002;
        const g2 = ctx.createGain();
        g2.gain.value = 0.26;
        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        o1.start(t);
        o2.start(t);
        o1.stop(t + dur + 0.06);
        o2.stop(t + dur + 0.06);
      };

      // 右手主旋律（C 大调五声：C D E G A，轻快夏日感）
      const melody: Array<[number, number, number]> = [
        [0, 76, 0.5], [0.5, 79, 0.5], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 0.5], [3, 74, 0.5], [3.5, 76, 0.5],
        [4, 72, 1], [5, 74, 0.5], [5.5, 76, 0.5], [6, 79, 0.5], [6.5, 81, 0.5], [7, 79, 1],
        [8, 84, 1], [9, 81, 0.5], [9.5, 79, 0.5], [10, 76, 0.5], [10.5, 74, 0.5], [11, 72, 1],
        [12, 74, 0.5], [12.5, 76, 0.5], [13, 79, 0.5], [13.5, 81, 0.5], [14, 79, 0.5], [14.5, 76, 0.5], [15, 74, 0.5], [15.5, 72, 0.5],
        [16, 72, 2],
      ];
      for (const [b, m, d] of melody) note(m, b, d, 0.42);

      // 左手低音 + 五度和声（C - Am - F - G - C）
      const bass: Array<[number, number, number, number]> = [
        [0, 48, 55, 3.8], [4, 45, 52, 3.8], [8, 41, 48, 3.8], [12, 43, 50, 3.8], [16, 48, 55, 2],
      ];
      for (const [b, m1, m2, d] of bass) {
        note(m1, b, d, 0.3);
        note(m2, b + 0.02, d, 0.17);
      }
    } catch {
      /* 失败静默 */
    }
  }
}
