import { getFloorBadgeLabel } from '../player/walkPhysics';
import { asset } from '../assetPath';
import { gcj02ToWgs84, haversineKm } from '../geo/gps';
import type { ChunkData, MemoryItem, NpcSpec, ParcelData, SatelliteMeta } from '../types';
import { localToWorld, worldToLocal } from '../types';
import type { GeoProjection } from '../geo/projection';
import { QuestSystem } from './questSystem';
import type { QuestReward, QuestSnapshot, QuestStageV2 } from './questSystem';
import { matchStoryInteractEvent } from './questSystem';

interface ChatHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

export class CampusHUD {
  private coordEl!: HTMLElement;
  private timeLabelEl!: HTMLElement;
  private timeSlider!: HTMLInputElement;
  private modeBtn!: HTMLButtonElement;
  private weatherBtn!: HTMLButtonElement;
  private mapBtn!: HTMLButtonElement;
  private bloomBtn!: HTMLButtonElement;
  private outlineBtn!: HTMLButtonElement;
  private vrmToggleBtn!: HTMLButtonElement;
  private vrmIsGirl = false;
  private toastEl!: HTMLElement;
  private toastTimer = 0;
  private minimapCtx!: CanvasRenderingContext2D;
  private promptEl!: HTMLElement;
  private modalBackdrop!: HTMLElement;
  private modalTitle!: HTMLElement;
  private modalBody!: HTMLElement;
  private modalFoot!: HTMLElement;
  // GTA-6 大号实时速度表（骑行）
  private speedoEl!: HTMLElement;
  private speedoNum!: HTMLElement;
  private speedoBike!: HTMLElement;
  private speedoTicks!: HTMLCanvasElement;
  // GTA-6 主线任务卡
  private questProgress!: HTMLElement;
  private questStage!: HTMLElement;
  private questBrief!: HTMLElement;
  private questTarget!: HTMLElement;
  private questHint!: HTMLElement;
  private questExtra!: HTMLElement;
  private quest: QuestSystem;
  private questRewardFlashUntil = 0;
  private questFailNotified = false;
  private questRewardHandler: ((reward: QuestReward, stage: QuestStageV2) => void) | null = null;
  // 圆形旋转小地图标注
  private mapZoneEl!: HTMLElement;
  private mapRoadEl!: HTMLElement;
  // 底部键位胶囊栏
  private keysEl!: HTMLElement;
  private viewModeBtn!: HTMLButtonElement;

  private activeNpc: NpcSpec | null = null;
  private npcHistories = new Map<string, ChatHistoryEntry[]>();
  private currentTimeLabel = '晴朗蓝天';
  private currentHour = 14.5;
  private initialHour = 14.5;
  private quickChips: HTMLButtonElement[] = [];
  private onPromptClick?: () => void;
  private satImage: HTMLImageElement | null = null;
  private showSatOnMap = true;
  private questDoneNotified = false;

  constructor(
    private chunk: ChunkData,
    private parcel: ParcelData,
    private proj: GeoProjection,
    private satMeta: SatelliteMeta | null,
    private callbacks: {
      onHourChange: (hour: number) => string;
      onToggleRainy: () => { label: string; isRainy: boolean; hour: number };
      onToggleMapLayer: () => boolean;
      onToggleBloom: () => boolean;
      onToggleOutline: () => boolean;
      onSwitchVrm: (urlOrFile: string | File) => Promise<boolean>;
      onTeleport: (id: string) => void;
      onTeleportLatLon: (lat: number, lon: number, aerial?: boolean) => void;
      onToggleMode: () => void;
      onCycleView: () => void;
      onMemoryAdded: (mem: MemoryItem) => void;
      getPlayerPos: () => { x: number; z: number };
      getGpsPinCount: () => number;
    },
    /** 初始时间（小时，含小数）：由 main.ts 传入 sky.currentHour，保证 HUD 文字/滑杆与真实天空一致 */
    initialHour = 14.5
  ) {
    this.initialHour = initialHour;
    if (satMeta) {
      const img = new Image();
      img.src = satMeta.imageUrl;
      img.onload = () => {
        this.satImage = img;
      };
    }
    this.quest = new QuestSystem(parcel.frame, {
      onReward: (reward, stage) => {
        this.questRewardFlashUntil = Date.now() + 4200;
        try {
          this.questRewardHandler?.(reward, stage);
        } catch {
          /* 主工程师回调异常不影响 HUD */
        }
      },
    });
    this.mount();
  }

  /** 把小时数格式化成 HH:MM 文案 */
  private formatHour(h: number): string {
    const hh = String(Math.floor(h)).padStart(2, '0');
    const mm = String(Math.floor((h % 1) * 60 + 0.0001)).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  /** 同步时间显示：滑杆位置 + 文字标签 + 快捷按钮高亮（所有时间入口的唯一出口） */
  private syncTimeUI(hour: number, label: string) {
    this.currentHour = hour;
    this.currentTimeLabel = label;
    this.timeSlider.value = String(hour);
    this.timeLabelEl.textContent = `${this.formatHour(hour)} ${label}`;
    const active = this.weatherBtn?.classList.contains('active') ? 'rain' : hour >= 15.8 && hour < 18.6 ? 'sunset' : Math.abs(hour - 14.5) < 0.15 ? 'day' : '';
    this.quickChips.forEach((chip) => chip.classList.toggle('active', chip.dataset.quick === active));
  }

  private mount() {
    const root = document.getElementById('app')!;
    const tpButtons = this.parcel.spawnPoints
      .map((sp) => `<button class="hud-btn" data-tp="${sp.id}">${sp.label}</button>`)
      .join('');

    root.insertAdjacentHTML(
      'beforeend',
      `
      <div id="hud-top-left" class="quest-card">
        <div class="quest-head">
          <span class="quest-main">主线任务</span>
          <span id="quest-progress" class="quest-progress">第 01/09 阶段</span>
        </div>
        <div id="quest-stage" class="quest-stage">早读不迟到</div>
        <div id="quest-brief" class="quest-brief" style="margin-top:3px;font-size:12px;line-height:1.45;color:#e2e8f0;opacity:0.92;">早读铃响之前，赶到教学楼高三(13)班。</div>
        <div id="quest-target" class="quest-target">🎯 南主校门</div>
        <div id="quest-hint" class="quest-hint">-- m · 直行</div>
        <div id="quest-extra" class="quest-extra" style="margin-top:4px;font-size:12px;font-weight:700;color:#7dd3fc;line-height:1.4;"></div>
      </div>

      <div id="hud-top-right" class="hud-panel">
        <div class="hud-row">
          <span style="font-size:12px;color:#fde68a;font-weight:700;" id="hud-time-label">14:30 晴朗蓝天</span>
          <span class="hud-sub" id="hud-version" style="margin-left:6px;">v1.0.0-rc1</span>
          <input id="hud-time-slider" class="hud-slider" type="range" min="0" max="23.9" step="0.1" value="14.5" />
        </div>
        <div class="hud-row time-chips">
          <button class="hud-btn time-chip" data-quick="day">☀️ 晴朗 14:30</button>
          <button class="hud-btn time-chip" data-quick="sunset">🌇 晚霞 17:12</button>
          <button class="hud-btn time-chip" data-quick="rain">🌧️ 雨夜 20:30</button>
        </div>
        <div class="hud-row">
          <button id="btn-fullscreen" class="hud-btn">全屏</button>
          <button id="btn-viewmode" class="hud-btn">视角：第三人称</button>
          <button id="btn-weather" class="hud-btn">雨夜实景</button>
          <button id="btn-mode" class="hud-btn">步行漫游</button>
        </div>
        <div class="hud-row">
          <button id="btn-maplayer" class="hud-btn active">底图：卫星</button>
          <button id="btn-bloom" class="hud-btn active">泛光：开</button>
          <button id="btn-outline" class="hud-btn active">描边：开</button>
        </div>
        <div class="hud-row">
          <button id="btn-vrm-switch" class="hud-btn" style="display:none;" title="下载的VRM角色已默认隐藏，需要时点「导入.vrm」">换形象 1/2</button>
          <label class="hud-btn" style="cursor:pointer;">导入.vrm<input id="vrm-file-input" type="file" accept=".vrm,.glb" style="display:none;" /></label>
          <button id="btn-gps" class="hud-btn">真GPS</button>
          <button id="btn-add-mem" class="hud-btn">记回忆</button>
        </div>
        <div class="hud-row">
          <a class="hud-btn" href="/forge" target="_blank">夜航战报</a>
          <a class="hud-btn primary" href="/inbox" target="_blank">传素材</a>
          <span class="hud-sub" id="hud-coord">坐标加载中…</span>
        </div>
        <details class="tp-collapse">
          <summary class="hud-btn">传送点</summary>
          <div class="tp-grid">${tpButtons}</div>
        </details>
      </div>

      <div id="hud-bottom-left" class="minimap-wrap">
        <canvas id="minimap" width="196" height="196"></canvas>
        <div class="map-zone" id="map-zone">明山区 · 本溪二高</div>
        <div class="map-road" id="map-road">峪溪街</div>
      </div>

      <div id="hud-keys" class="hud-keys"></div>

      <div id="hud-speedo">
        <div class="speedo-top">
          <span id="speedo-num">0</span>
          <span class="speedo-unit">KM/H</span>
        </div>
        <canvas id="speedo-ticks" width="150" height="26"></canvas>
        <div id="speedo-bike">九号电动车</div>
      </div>

      <div id="hud-toast" style="position:fixed;top:14px;left:50%;transform:translateX(-50%);padding:8px 16px;border-radius:999px;background:rgba(15,23,42,0.88);border:1px solid #facc15;color:#fef08a;font-size:13px;font-weight:700;z-index:35;display:none;"></div>

      <div id="interact-prompt">按 E 互动</div>

      <div id="modal-backdrop">
        <div class="modal-card">
          <div class="modal-head">
            <h3 id="modal-title">对话</h3>
            <button id="modal-close" class="hud-btn">关闭</button>
          </div>
          <div class="modal-body" id="modal-body"></div>
          <div class="modal-foot" id="modal-foot"></div>
        </div>
      </div>
      `
    );

    this.coordEl = document.getElementById('hud-coord')!;
    this.timeLabelEl = document.getElementById('hud-time-label')!;
    this.timeSlider = document.getElementById('hud-time-slider') as HTMLInputElement;
    this.modeBtn = document.getElementById('btn-mode') as HTMLButtonElement;
    this.weatherBtn = document.getElementById('btn-weather') as HTMLButtonElement;
    this.mapBtn = document.getElementById('btn-maplayer') as HTMLButtonElement;
    this.bloomBtn = document.getElementById('btn-bloom') as HTMLButtonElement;
    this.outlineBtn = document.getElementById('btn-outline') as HTMLButtonElement;
    this.vrmToggleBtn = document.getElementById('btn-vrm-switch') as HTMLButtonElement;
    this.toastEl = document.getElementById('hud-toast')!;
    this.minimapCtx = (document.getElementById('minimap') as HTMLCanvasElement).getContext('2d')!;
    this.promptEl = document.getElementById('interact-prompt')!;
    this.modalBackdrop = document.getElementById('modal-backdrop')!;
    this.speedoEl = document.getElementById('hud-speedo')!;
    this.speedoNum = document.getElementById('speedo-num')!;
    this.speedoBike = document.getElementById('speedo-bike')!;
    this.speedoTicks = document.getElementById('speedo-ticks') as HTMLCanvasElement;
    this.questProgress = document.getElementById('quest-progress')!;
    this.questStage = document.getElementById('quest-stage')!;
    this.questBrief = document.getElementById('quest-brief')!;
    this.questTarget = document.getElementById('quest-target')!;
    this.questHint = document.getElementById('quest-hint')!;
    this.questExtra = document.getElementById('quest-extra')!;
    // 失败态下点击任务卡可直接重来当前阶段（键盘 T 由 main.ts 绑定）
    this.questExtra.style.cursor = 'pointer';
    this.questExtra.addEventListener('click', () => {
      if (this.quest.isFailed()) this.questRetry();
    });
    this.mapZoneEl = document.getElementById('map-zone')!;
    this.mapRoadEl = document.getElementById('map-road')!;
    this.keysEl = document.getElementById('hud-keys')!;
    this.viewModeBtn = document.getElementById('btn-viewmode') as HTMLButtonElement;

    document.getElementById('btn-fullscreen')!.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    this.viewModeBtn.addEventListener('click', () => this.callbacks.onCycleView());
    this.modalTitle = document.getElementById('modal-title')!;
    this.modalBody = document.getElementById('modal-body')!;
    this.modalFoot = document.getElementById('modal-foot')!;

    this.timeSlider.addEventListener('input', () => {
      const h = parseFloat(this.timeSlider.value);
      const label = this.callbacks.onHourChange(h);
      this.syncTimeUI(h, label);
    });

    this.weatherBtn.addEventListener('click', () => {
      const st = this.callbacks.onToggleRainy();
      this.weatherBtn.textContent = st.isRainy ? '切回晴朗' : '雨夜实景';
      this.weatherBtn.classList.toggle('active', st.isRainy);
      this.syncTimeUI(st.hour, st.label);
    });

    // 三档快捷时间：晴朗蓝天 14:30 / 金色晚霞 17:12 / 雨夜实景 20:30
    this.quickChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.time-chip'));
    this.quickChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const kind = chip.dataset.quick;
        if (kind === 'rain') {
          if (!this.weatherBtn.classList.contains('active')) this.weatherBtn.click();
          else this.syncTimeUI(20.5, this.callbacks.onHourChange(20.5));
        } else {
          if (this.weatherBtn.classList.contains('active')) this.weatherBtn.click();
          const h = kind === 'day' ? 14.5 : 17.2;
          this.syncTimeUI(h, this.callbacks.onHourChange(h));
        }
      });
    });

    // 首次进入：HUD 时间文字 / 滑杆 / 快捷按钮与 sky.currentHour 对齐（不再写死「本溪晚霞 16:30」）
    this.syncTimeUI(this.initialHour, this.callbacks.onHourChange(this.initialHour));

    this.mapBtn.addEventListener('click', () => {
      const isSat = this.callbacks.onToggleMapLayer();
      this.showSatOnMap = isSat;
      this.mapBtn.textContent = isSat ? '底图：卫星' : '底图：动漫';
      this.mapBtn.classList.toggle('active', isSat);
    });

    this.bloomBtn.addEventListener('click', () => {
      const on = this.callbacks.onToggleBloom();
      this.bloomBtn.textContent = on ? '泛光：开' : '泛光：关';
      this.bloomBtn.classList.toggle('active', on);
    });
    this.outlineBtn.addEventListener('click', () => {
      const on = this.callbacks.onToggleOutline();
      this.outlineBtn.textContent = on ? '描边：开' : '描边：关';
      this.outlineBtn.classList.toggle('active', on);
    });
    this.vrmToggleBtn.addEventListener('click', async () => {
      this.vrmIsGirl = !this.vrmIsGirl;
      this.vrmToggleBtn.textContent = this.vrmIsGirl ? '换形象 2/2' : '换形象 1/2';
      await this.callbacks.onSwitchVrm(this.vrmIsGirl ? asset('models/vrm/student_girl.vrm') : asset('models/vrm/student_boy.vrm'));
    });
    document.getElementById('vrm-file-input')!.addEventListener('change', async (e) => {
      const inp = e.target as HTMLInputElement;
      const file = inp.files?.[0];
      if (!file) return;
      await this.callbacks.onSwitchVrm(file);
      this.vrmToggleBtn.textContent = '角色：自定义';
      inp.value = '';
    });
    document.getElementById('btn-gps')!.addEventListener('click', () => this.openGpsModal());
    this.modeBtn.addEventListener('click', () => this.callbacks.onToggleMode());
    document.getElementById('btn-add-mem')!.addEventListener('click', () => this.openNewMemoryModal());
    document.getElementById('modal-close')!.addEventListener('click', () => this.closeModal());
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) this.closeModal();
    });
    this.promptEl.addEventListener('click', () => this.onPromptClick?.());

    document.querySelectorAll('[data-tp]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.tp!;
        this.callbacks.onTeleport(id);
      });
    });
  }

  public setModeLabel(isAerial: boolean) {
    this.modeBtn.textContent = isAerial ? '航拍飞行' : '步行漫游';
    this.modeBtn.classList.toggle('active', isAerial);
  }

  public setPrompt(text: string | null, onClick?: () => void) {
    if (!text) {
      this.promptEl.style.display = 'none';
      this.onPromptClick = undefined;
      return;
    }
    // 触屏模式下把键位提示换成触屏按钮名（文案与交互回调不变，只替换给玩家看的字）
    if (document.body.classList.contains('touch-mode')) {
      text = text
        .replace(/按 E 或 WASD 起身/g, '推动摇杆起身')
        .replace(/按 E/g, '点「互动」')
        .replace(/按 T/g, '点任务卡');
    }
    this.promptEl.textContent = text;
    this.promptEl.style.display = 'block';
    this.onPromptClick = onClick;
  }

  public showToast(msg: string) {
    this.toastEl.textContent = msg;
    this.toastEl.style.display = 'block';
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.style.display = 'none';
    }, 2800);
  }

  /** GTA-6 右下角大号实时 KM/H 速度表 + 刻度条（骑行时显示） */
  public updateSpeed(kmh: number, riding: boolean, bikeLabel: string, maxKmh = 70) {
    this.speedoEl.style.display = riding ? 'flex' : 'none';
    if (!riding) return;
    this.speedoNum.textContent = String(kmh);
    this.speedoBike.textContent = bikeLabel;
    const c = this.speedoTicks.getContext('2d')!;
    const W = this.speedoTicks.width;
    const H = this.speedoTicks.height;
    c.clearRect(0, 0, W, H);
    // 刻度条：两轮 0-70 km/h，四轮轿车 0-120 km/h
    const maxV = maxKmh;
    const step = maxV > 90 ? 10 : 5;
    for (let v = 0; v <= maxV; v += step) {
      const x = 12 + (v / maxV) * (W - 24);
      const major = v % (step * 2) === 0;
      c.fillStyle = 'rgba(226,232,240,0.75)';
      c.fillRect(x, major ? 3 : 8, 1.5, major ? 20 : 12);
    }
    const fillX = 12 + (Math.min(kmh, maxV) / maxV) * (W - 24);
    const grad = c.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(1, '#f97316');
    c.fillStyle = grad;
    c.fillRect(12, 14, fillX - 12, 6);
    c.fillStyle = '#f8fafc';
    c.beginPath();
    c.moveTo(fillX - 5, 22);
    c.lineTo(fillX + 5, 22);
    c.lineTo(fillX, 10);
    c.closePath();
    c.fill();
  }

  public openGpsModal() {
    const pinCount = this.callbacks.getGpsPinCount();
    this.modalTitle.textContent = '真实 GPS 定位 · 本溪开放世界坐标空降';
    this.modalBody.innerHTML = `
      <div class="msg npc">
        <div>已自动从你上传的原图 EXIF 中识别出 <strong>${pinCount} 个真实 GPS 拍摄点图钉</strong>（已按真实经纬度与朝向钉在校园地面上，靠近按 E 可直接查看当时拍摄的原图！）。</div>
        <div style="margin-top:8px;color:#94a3b8;font-size:12px;">说明：从高德/微信/腾讯地图复制的坐标属于“火星坐标(GCJ-02)”，勾选下方选项即可自动纠偏成真实卫星坐标(WGS-84)严丝合缝落点。</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="gps-live-btn" class="hud-btn primary">读取我当前设备的真实 GPS</button>
        <button id="gps-go-old" class="hud-btn">飞往消防路老校区</button>
        <button id="gps-go-river" class="hud-btn">飞往太子河畔</button>
        <button id="gps-go-pingshan" class="hud-btn">飞往平山区中心</button>
      </div>
      <div id="gps-live-out" style="font-size:12px;color:#7dd3fc;"></div>
      <input id="gps-input" class="modal-input" placeholder="粘贴经纬度（格式：41.31414, 123.79965）" />
      <label style="font-size:12px;color:#cbd5e1;display:flex;align-items:center;gap:6px;">
        <input id="gps-gcj" type="checkbox" checked /> 这是从高德 / 微信 / 腾讯地图复制的坐标（自动纠偏）
      </label>
    `;
    this.modalFoot.innerHTML = `<button id="gps-jump-btn" class="hud-btn primary" style="margin-left:auto;">空降到该坐标</button>`;

    document.getElementById('gps-live-btn')!.addEventListener('click', () => {
      const out = document.getElementById('gps-live-out')!;
      if (!navigator.geolocation) {
        out.textContent = '当前浏览器不支持 GPS 定位接口。';
        return;
      }
      out.textContent = '正在获取设备 GPS…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          const dist = haversineKm(latitude, longitude, this.chunk.origin.lat, this.chunk.origin.lon);
          out.textContent = `当前真位置：${latitude.toFixed(5)}°N, ${longitude.toFixed(5)}°E（精度 ±${Math.round(accuracy)}m），距本溪二高太子城校区 ${dist.toFixed(1)} 公里！`;
        },
        (err) => {
          out.textContent = `获取失败（${err.message}），桌面电脑如无定位权限可手动粘贴坐标。`;
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
    document.getElementById('gps-go-old')!.addEventListener('click', () => {
      this.callbacks.onTeleportLatLon(41.3063415, 123.7698047, true);
      this.closeModal();
    });
    document.getElementById('gps-go-river')!.addEventListener('click', () => {
      this.callbacks.onTeleportLatLon(41.3082, 123.7965, true);
      this.closeModal();
    });
    document.getElementById('gps-go-pingshan')!.addEventListener('click', () => {
      this.callbacks.onTeleportLatLon(41.2980, 123.7650, true);
      this.closeModal();
    });
    document.getElementById('gps-jump-btn')!.addEventListener('click', () => {
      const raw = (document.getElementById('gps-input') as HTMLInputElement).value.trim();
      const parts = raw.split(/[,\s，]+/).map(Number);
      if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return;
      let [lat, lon] = parts;
      if ((document.getElementById('gps-gcj') as HTMLInputElement).checked) {
        const wgs = gcj02ToWgs84(lat, lon);
        lat = wgs.lat; lon = wgs.lon;
      }
      this.callbacks.onTeleportLatLon(lat, lon, true);
      this.closeModal();
    });
    this.modalBackdrop.classList.add('open');
  }

  public isModalOpen(): boolean {
    return this.modalBackdrop.classList.contains('open');
  }

  public closeModal() {
    this.modalBackdrop.classList.remove('open');
    this.activeNpc = null;
  }

  public update(playerX: number, playerZ: number, playerY: number, playerYaw: number, dt = 1 / 60) {
    const ll = this.proj.enuToLatLon(playerX, playerZ);
    const local = worldToLocal(playerX, playerZ, this.parcel.frame);
    const fl = getFloorBadgeLabel(playerY, local.u, local.v);
    this.coordEl.textContent = `[${fl}] ${ll.lat.toFixed(5)}°N, ${ll.lon.toFixed(5)}°E · 海拔 ${playerY.toFixed(1)}m`;

    // GTA-6 主线导航 2.0：本地坐标 + 楼层 y + 面向角（yaw + π，forward = (-sin yaw, -cos yaw)）
    const snap = this.quest.update(
      dt,
      { u: local.u, v: local.v, y: playerY },
      { facing: playerYaw + Math.PI }
    );
    this.renderQuest(snap);
    this.updateZoneLabels(local.u, local.v, playerY);
    this.drawMinimap(playerX, playerZ, playerYaw);
  }

  // =====================================================================
  // 主线任务 2.0 公开方法（供 main.ts 接线）
  // =====================================================================

  /** 外部事件：'interact:stall_jianbing' / 'interact:guard_zhang' / 'flag:xxx' ... */
  public questNotify(event: string) {
    this.quest.notify(event);
  }

  /** 玩家按下互动键且 story.interact 返回 true 后调用：按当前世界坐标反查互动点并派发事件 */
  public questNotifyInteractAt(worldX: number, worldZ: number, worldY = 0): string | null {
    const l = worldToLocal(worldX, worldZ, this.parcel.frame);
    const ev = matchStoryInteractEvent(l.u, l.v, worldY);
    if (ev) this.quest.notify(ev);
    return ev;
  }

  /** 失败后重来当前阶段（玩家位置不动）；同时清掉失败/完成提示标记 */
  public questRetry() {
    this.quest.retryStage();
    this.questFailNotified = false;
  }

  /** 跳关（0-based，对应 ?story=N 时传 N-1） */
  public questJump(stageIndex: number) {
    this.quest.jumpTo(stageIndex);
    this.questDoneNotified = false;
    this.questFailNotified = false;
    this.questRewardFlashUntil = 0;
  }

  /** 清空 benxi_quest_v2 存档并回到第 1 阶段 */
  public questReset() {
    this.quest.resetSave();
    this.questDoneNotified = false;
    this.questFailNotified = false;
    this.questRewardFlashUntil = 0;
  }

  /** 当前任务快照（主工程师可轮询 lastReward / rewardSeq 发奖） */
  public questSnapshot(): QuestSnapshot {
    return this.quest.snapshot();
  }

  public isQuestFailed(): boolean {
    return this.quest.isFailed();
  }

  /** 注册奖励回调：阶段完成且带奖励时触发（加零花钱 / setSpeedBoost） */
  public setQuestRewardHandler(fn: ((reward: QuestReward, stage: QuestStageV2) => void) | null) {
    this.questRewardHandler = fn;
  }

  private renderQuest(snap: QuestSnapshot) {
    const failed = snap.failed && !snap.done;
    const flash = Date.now() < this.questRewardFlashUntil && !!snap.rewardText;

    // 第 N/M 阶段 · title
    this.questProgress.textContent = snap.progressText;
    this.questStage.textContent = snap.done ? '毕业快乐 · 本溪二高' : snap.title;
    this.questBrief.textContent = snap.brief;
    this.questTarget.textContent = snap.done ? '🎯 自由探索中' : `🎯 ${snap.targetLabel}`;
    this.questHint.textContent = snap.hint;
    this.questHint.style.color = failed ? '#fca5a5' : '#fde047';

    // 附加行：失败红色提示 / 限时倒计时 / 待完成互动 / 完成奖励
    let extra = '';
    let color = '#7dd3fc';
    if (failed) {
      extra = '✖ 任务失败 · 按 T 重来';
      color = '#fca5a5';
    } else if (snap.done) {
      extra = snap.rewardText || '🎉 九段主线全部完成';
      color = '#86efac';
    } else if (flash) {
      extra = snap.rewardText;
      color = '#86efac';
    } else {
      const parts: string[] = [];
      if (snap.timeLeft !== null) {
        const t = Math.max(0, Math.ceil(snap.timeLeft));
        parts.push(`⏱ 剩余 ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
        if (snap.timeLeft <= 10) color = '#fca5a5';
      }
      if (snap.requireText) parts.push(`📌 ${snap.requireText}`);
      if (parts.length === 0 && snap.tip) parts.push(`💡 ${snap.tip}`);
      extra = parts.join('  ·  ');
    }
    this.questExtra.textContent = extra;
    this.questExtra.style.color = color;
    this.questExtra.style.display = extra ? 'block' : 'none';
    this.questExtra.title = failed ? '点击重来本阶段（或按 T）' : '';
    this.questStage.style.color = failed ? '#fecaca' : '#f8fafc';

    // 提示 toast
    if (failed) {
      if (!this.questFailNotified) {
        this.questFailNotified = true;
        this.showToast(`任务失败：${snap.failReason || '超时'} · 按 T 重来当前阶段`);
      }
    } else {
      this.questFailNotified = false;
    }
    if (snap.advanced && !snap.done) {
      this.showToast(snap.rewardText ? `${snap.rewardText} → ${snap.title}` : `阶段完成 → ${snap.title}：${snap.targetLabel}`);
    } else if (snap.done) {
      if (!this.questDoneNotified) {
        this.questDoneNotified = true;
        this.showToast(`🎉 主线全部完成！${snap.rewardText || '继续自由探索本溪城吧'}`);
      }
    } else {
      this.questDoneNotified = false;
    }
  }

  private updateZoneLabels(u: number, v: number, y: number) {
    let zone = '明山区';
    let road = '滨河北路';
    if (y < -0.6) {
      zone = '本溪二高 · 地下层';
      road = v >= 68 ? '地下 -2F 食堂·篮球馆' : '艺术中心 -1F';
    } else if (Math.hypot(u - 31.1, v - 476.1) < 130) {
      zone = '明山区 · 太子河畔';
      road = '太子河斜拉大桥';
    } else if (u >= 148 && u <= 190 && v >= -20 && v <= 150) {
      zone = '明山区 · 峪溪街';
      road = '峪溪街 / 二高文具';
    } else if (v > 141) {
      zone = '明山区 · 富虹·太子城二期';
      road = '翠溪路';
    } else if (u >= 0 && u <= 126 && v >= 0 && v <= 141) {
      zone = '明山区 · 本溪二高';
      road = '校园环道 · 崇德路';
    }
    this.mapZoneEl.textContent = zone;
    this.mapRoadEl.textContent = road;
  }

  /** 底部居中键位胶囊栏：随步行/骑行自动切换 */
  public setKeyBar(riding: boolean) {
    const k = (t: string) => `<span class="kbd">${t}</span>`;
    this.keysEl.innerHTML = riding
      ? `${k('W')}油门 ${k('S')}刹车 ${k('A')}${k('D')}转向 ${k('F')}下车 ${k('Q')}换车 ${k('H')}喇叭 ${k('V')}视角`
      : `${k('W')}${k('A')}${k('S')}${k('D')}移动 ${k('Shift')}3倍速跑 ${k('Q')}召唤车 ${k('F')}上车 ${k('V')}视角 ${k('E')}互动`;
  }

  public setViewModeLabel(mode: string) {
    const names: Record<string, string> = { tpp: '第三人称', fpp: '第一人称', orbit: '环视镜头' };
    this.viewModeBtn.textContent = `视角：${names[mode] ?? mode}`;
  }

  private drawMinimap(px: number, pz: number, yaw: number) {
    const ctx = this.minimapCtx;
    const size = 196;
    const radius = size / 2 - 2;
    const span = 340;
    const scale = size / span;
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0b1526';
    ctx.fillRect(0, 0, size, size);

    // 世界 → 屏幕（以玩家为中心，整体随 -yaw 旋转）
    const toMap = (x: number, z: number): [number, number] => [cx + (x - px) * scale, cy + (z - pz) * scale];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-yaw);
    ctx.translate(-cx, -cy);

    // 底图：真实卫星 / 道路网
    if (this.showSatOnMap && this.satImage && this.satMeta) {
      const b = this.satMeta.boundsENU;
      const [sx0, sy0] = toMap(b.minX, b.minZ);
      const [sx1, sy1] = toMap(b.maxX, b.maxZ);
      ctx.globalAlpha = 0.88;
      ctx.drawImage(this.satImage, sx0, sy0, sx1 - sx0, sy1 - sy0);
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = 'rgba(148,163,184,0.45)';
      ctx.lineWidth = 2.5;
      for (const r of this.chunk.roads) {
        if (r.points.length < 2) continue;
        ctx.beginPath();
        r.points.forEach((p, idx) => {
          const [mx, my] = toMap(p.x, p.z);
          if (idx === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.stroke();
      }
    }

    // 校园边界
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    this.chunk.campusBoundary.points.forEach((p, idx) => {
      const [mx, my] = toMap(p.x, p.z);
      if (idx === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.stroke();

    // 主线导航线：蓝色=已走过，黄色=剩余路线
    const route = this.quest.getRoute();
    if (route.points.length > 1) {
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(56,189,248,0.85)';
      ctx.beginPath();
      for (let i = 0; i <= route.cutIndex && i < route.points.length; i++) {
        const [mx, my] = toMap(route.points[i].x, route.points[i].z);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(250,204,21,0.95)';
      ctx.beginPath();
      const [sx, sy] = toMap(px, pz);
      ctx.moveTo(sx, sy);
      for (let i = route.cutIndex; i < route.points.length; i++) {
        const [mx, my] = toMap(route.points[i].x, route.points[i].z);
        ctx.lineTo(mx, my);
      }
      ctx.stroke();
    }

    // 关键地点标记
    const drawDot = (u: number, v: number, color: string) => {
      const p = localToWorld(u, v, this.parcel.frame);
      const [mx, my] = toMap(p.x, p.z);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
      ctx.fill();
    };
    drawDot(this.parcel.gate.u, this.parcel.gate.v, '#22c55e');
    if (this.parcel.eastGate) drawDot(this.parcel.eastGate.u, this.parcel.eastGate.v, '#22c55e');
    drawDot(18, 118, '#ef4444');
    drawDot(16, 16, '#38bdf8');
    const c13 = localToWorld(95, 67, this.parcel.frame);
    drawDot(95, 67, '#facc15');

    ctx.restore();

    // 中心玩家三角箭头（地图旋转，箭头永远朝上）
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 5.5, cy + 5);
    ctx.lineTo(cx - 5.5, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // N 指北针（屏幕顶部）
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(cx, 7);
    ctx.lineTo(cx - 5, 15);
    ctx.lineTo(cx + 5, 15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 25);

    ctx.restore();

    // 外圈描边
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(125,211,252,0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  public openNpcChat(npc: NpcSpec) {
    this.activeNpc = npc;
    if (!this.npcHistories.has(npc.id)) {
      this.npcHistories.set(npc.id, [{ role: 'assistant', content: npc.greeting }]);
    }
    this.modalTitle.textContent = `${npc.name}（学校最高思考模型驱动）`;
    this.renderNpcMessages();

    this.modalFoot.innerHTML = `
      <input id="npc-input" class="modal-input" placeholder="跟${npc.role}说点什么…（回车发送）" />
      <button id="npc-send" class="hud-btn primary">发送</button>
    `;
    const input = document.getElementById('npc-input') as HTMLInputElement;
    const sendBtn = document.getElementById('npc-send') as HTMLButtonElement;

    const send = async () => {
      const text = input.value.trim();
      if (!text || !this.activeNpc) return;
      input.value = '';
      sendBtn.disabled = true;
      const hist = this.npcHistories.get(npc.id)!;
      hist.push({ role: 'user', content: text });
      this.renderNpcMessages('正在认真思考中…');

      try {
        const res = await fetch('/api/npc/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            npcId: npc.id,
            message: text,
            history: hist.slice(0, -1),
            context: { timeLabel: this.currentTimeLabel, locationLabel: '本溪二高太子城校区' },
          }),
        });
        const j = await res.json();
        if (j.ok) {
          hist.push({ role: 'assistant', content: j.reply });
          this.renderNpcMessages(undefined, {
            reasoning: j.reasoning,
            reasoningTokens: j.usage?.reasoning_tokens ?? 0,
            elapsedMs: j.elapsedMs ?? 0,
          });
        } else {
          hist.push({ role: 'assistant', content: `（暂时连不上学校模型：${j.error}）` });
          this.renderNpcMessages();
        }
      } catch {
        hist.push({ role: 'assistant', content: '（网络请求失败，请确认本地后端服务正在运行）' });
        this.renderNpcMessages();
      } finally {
        sendBtn.disabled = false;
        input.focus();
      }
    };

    sendBtn.addEventListener('click', send);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') send();
    });

    this.modalBackdrop.classList.add('open');
    setTimeout(() => input.focus(), 50);
  }

  private renderNpcMessages(
    loadingText?: string,
    lastMeta?: { reasoning?: string; reasoningTokens: number; elapsedMs: number }
  ) {
    if (!this.activeNpc) return;
    const hist = this.npcHistories.get(this.activeNpc.id) || [];
    this.modalBody.innerHTML = hist
      .map((m, idx) => {
        const isLastNpc = idx === hist.length - 1 && m.role === 'assistant' && lastMeta?.reasoning;
        const reasoningHtml = isLastNpc
          ? `<details class="reasoning-box"><summary>查看 AI 最高思考草稿（${lastMeta!.reasoningTokens} 字级 · ${(lastMeta!.elapsedMs / 1000).toFixed(1)}s）</summary><pre>${escapeHtml(lastMeta!.reasoning!)}</pre></details>`
          : '';
        return `<div class="msg ${m.role === 'user' ? 'user' : 'npc'}">${escapeHtml(m.content)}${reasoningHtml}</div>`;
      })
      .join('');
    if (loadingText) {
      this.modalBody.insertAdjacentHTML('beforeend', `<div class="msg npc" style="opacity:0.75;">${loadingText}</div>`);
    }
    this.modalBody.scrollTop = this.modalBody.scrollHeight;
  }

  public openMemoryModal(mem: MemoryItem) {
    this.modalTitle.textContent = `★ 校园回忆 · ${mem.title}`;
    this.modalBody.innerHTML = `
      <div class="msg npc">
        <div style="font-size:14px;line-height:1.7;">${escapeHtml(mem.text)}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:8px;">—— ${escapeHtml(mem.author)} · ${mem.createdAt.slice(0, 10)}</div>
      </div>
    `;
    this.modalFoot.innerHTML = `
      <button id="mem-new-btn" class="hud-btn primary" style="margin-left:auto;">在这里也留一条回忆</button>
    `;
    document.getElementById('mem-new-btn')!.addEventListener('click', () => this.openNewMemoryModal());
    this.modalBackdrop.classList.add('open');
  }

  public openNewMemoryModal() {
    this.modalTitle.textContent = '在当前位置留下一条校园回忆';
    this.modalBody.innerHTML = `
      <input id="mem-title" class="modal-input" placeholder="给这条回忆起个短标题" />
      <input id="mem-author" class="modal-input" placeholder="署名（默认：校友）" value="校友" />
      <textarea id="mem-text" class="modal-input" rows="4" placeholder="写下你在这里发生过的事…"></textarea>
    `;
    this.modalFoot.innerHTML = `
      <button id="mem-save" class="hud-btn primary" style="margin-left:auto;">保存回忆到本地</button>
    `;
    document.getElementById('mem-save')!.addEventListener('click', async () => {
      const title = (document.getElementById('mem-title') as HTMLInputElement).value.trim() || '校园随记';
      const author = (document.getElementById('mem-author') as HTMLInputElement).value.trim() || '校友';
      const text = (document.getElementById('mem-text') as HTMLTextAreaElement).value.trim();
      if (!text) return;
      const pos = this.callbacks.getPlayerPos();
      const res = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, author, text, x: pos.x, z: pos.z }),
      });
      const j = await res.json();
      if (j.ok && j.memory) {
        this.callbacks.onMemoryAdded(j.memory);
        this.closeModal();
      }
    });
    this.modalBackdrop.classList.add('open');
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
