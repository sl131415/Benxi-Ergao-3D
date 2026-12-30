import { getFloorBadgeLabel } from '../player/walkPhysics';
import { gcj02ToWgs84, haversineKm } from '../geo/gps';
import type { ChunkData, MemoryItem, NpcSpec, ParcelData, SatelliteMeta } from '../types';
import { localToWorld, worldToLocal } from '../types';
import type { GeoProjection } from '../geo/projection';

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
  // 原神风圆形冲刺耐力条
  private staminaRing!: HTMLCanvasElement;

  private activeNpc: NpcSpec | null = null;
  private npcHistories = new Map<string, ChatHistoryEntry[]>();
  private currentTimeLabel = '本溪晚霞';
  private onPromptClick?: () => void;
  private satImage: HTMLImageElement | null = null;
  private showSatOnMap = true;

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
      onMemoryAdded: (mem: MemoryItem) => void;
      getPlayerPos: () => { x: number; z: number };
      getGpsPinCount: () => number;
    }
  ) {
    if (satMeta) {
      const img = new Image();
      img.src = satMeta.imageUrl;
      img.onload = () => {
        this.satImage = img;
      };
    }
    this.mount();
  }

  private mount() {
    const root = document.getElementById('app')!;
    const tpButtons = this.parcel.spawnPoints
      .map((sp) => `<button class="hud-btn" data-tp="${sp.id}">${sp.label}</button>`)
      .join('');

    root.insertAdjacentHTML(
      'beforeend',
      `
      <div id="hud-top-left" class="hud-panel">
        <div class="hud-title">
          <span>本溪二高 · 太子城校区</span>
          <span class="hud-badge" style="background:rgba(56,189,248,0.26);color:#bae6fd;border-color:rgba(56,189,248,0.55);">V6.0 轻原神·真城</span>
        </div>
        <div class="hud-sub" id="hud-coord">坐标加载中…</div>
        <div class="hud-row">
          <span style="font-size:12px;color:#fde68a;font-weight:700;" id="hud-time-label">本溪晚霞</span>
          <input id="hud-time-slider" class="hud-slider" type="range" min="0" max="23.9" step="0.1" value="16.5" />
        </div>
        <div class="hud-row">
          <button id="btn-weather" class="hud-btn">雨夜实景</button>
          <button id="btn-maplayer" class="hud-btn active">底图：卫星</button>
          <button id="btn-bloom" class="hud-btn active">泛光：开</button>
          <button id="btn-outline" class="hud-btn active">描边：开</button>
        </div>
        <div class="hud-row" style="margin-top:6px;">
          <button id="btn-vrm-switch" class="hud-btn">换形象 1/2</button>
          <label class="hud-btn" style="cursor:pointer;">导入.vrm<input id="vrm-file-input" type="file" accept=".vrm,.glb" style="display:none;" /></label>
          <button id="btn-mode" class="hud-btn">步行漫游</button>
          <button id="btn-gps" class="hud-btn">真GPS</button>
        </div>
        <div class="hud-row" style="margin-top:6px;">
          <button id="btn-add-mem" class="hud-btn">记回忆</button>
          <a class="hud-btn" href="/forge" target="_blank">夜航战报</a>
          <a class="hud-btn primary" href="/inbox" target="_blank">传素材</a>
        </div>
      </div>

      <div id="hud-top-right" class="hud-panel">
        <canvas id="minimap" width="192" height="192"></canvas>
        <div class="tp-grid">${tpButtons}</div>
      </div>

      <div id="hud-bottom-left" class="hud-panel">
        <span class="kbd">W</span><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> 移动 ·
        <span class="kbd">Shift</span> 冲刺 ·
        <span class="kbd">Q</span> 召唤/切换电动车 ·
        <span class="kbd">F</span> 上下车 ·
        <span class="kbd">V</span> 视角 ·
        <span class="kbd">Space×2</span> 滑翔翼 ·
        <span class="kbd">鼠标拖拽</span> 转视角 ·
        <span class="kbd">E</span> 互动/投篮/坐下听课
      </div>

      <div id="hud-speedo">
        <div class="speedo-top">
          <span id="speedo-num">0</span>
          <span class="speedo-unit">KM/H</span>
        </div>
        <canvas id="speedo-ticks" width="150" height="26"></canvas>
        <div id="speedo-bike">九号电动车</div>
      </div>

      <canvas id="stamina-ring" width="116" height="116"></canvas>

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
    this.staminaRing = document.getElementById('stamina-ring') as HTMLCanvasElement;
    this.modalTitle = document.getElementById('modal-title')!;
    this.modalBody = document.getElementById('modal-body')!;
    this.modalFoot = document.getElementById('modal-foot')!;

    this.timeSlider.addEventListener('input', () => {
      const h = parseFloat(this.timeSlider.value);
      const label = this.callbacks.onHourChange(h);
      this.currentTimeLabel = label;
      const hh = String(Math.floor(h)).padStart(2, '0');
      const mm = String(Math.floor((h % 1) * 60)).padStart(2, '0');
      this.timeLabelEl.textContent = `${hh}:${mm} ${label}`;
    });

    this.weatherBtn.addEventListener('click', () => {
      const st = this.callbacks.onToggleRainy();
      this.currentTimeLabel = st.label;
      this.timeSlider.value = String(st.hour);
      this.timeLabelEl.textContent = st.isRainy ? '20:30 雨夜实景' : `16:30 ${st.label}`;
      this.weatherBtn.textContent = st.isRainy ? '切回晴朗' : '雨夜实景';
      this.weatherBtn.classList.toggle('active', st.isRainy);
    });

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
      await this.callbacks.onSwitchVrm(this.vrmIsGirl ? '/models/vrm/student_girl.vrm' : '/models/vrm/student_boy.vrm');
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
  public updateSpeed(kmh: number, riding: boolean, bikeLabel: string) {
    this.speedoEl.style.display = riding ? 'flex' : 'none';
    if (!riding) return;
    this.speedoNum.textContent = String(kmh);
    this.speedoBike.textContent = bikeLabel;
    const c = this.speedoTicks.getContext('2d')!;
    const W = this.speedoTicks.width;
    const H = this.speedoTicks.height;
    c.clearRect(0, 0, W, H);
    // 刻度条：0-70 km/h
    const maxV = 70;
    for (let v = 0; v <= maxV; v += 5) {
      const x = 12 + (v / maxV) * (W - 24);
      const major = v % 10 === 0;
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

  /** 原神风圆形冲刺耐力条（底部居中，圆环 + 百分比） */
  public updateStamina(stamina: number, lockout: boolean) {
    const show = stamina < 99.5 || lockout;
    this.staminaRing.style.display = show ? 'block' : 'none';
    if (!show) return;
    const c = this.staminaRing.getContext('2d')!;
    const W = this.staminaRing.width;
    const H = this.staminaRing.height;
    c.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;
    const r = 46;
    const low = stamina < 25;
    c.lineWidth = 8;
    c.strokeStyle = 'rgba(2,6,23,0.55)';
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = low ? '#ff6b6b' : '#7fd1ff';
    c.lineCap = 'round';
    c.beginPath();
    c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (stamina / 100) * Math.PI * 2);
    c.stroke();
    c.fillStyle = lockout ? '#ff6b6b' : '#e2e8f0';
    c.font = '700 22px "PingFang SC","Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(lockout ? '!'.repeat(1) : String(Math.round(stamina)), cx, cy);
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

  public update(playerX: number, playerZ: number, playerY: number, playerYaw: number) {
    const ll = this.proj.enuToLatLon(playerX, playerZ);
    const local = worldToLocal(playerX, playerZ, this.parcel.frame);
    const fl = getFloorBadgeLabel(playerY, local.u, local.v);
    this.coordEl.textContent = `[${fl}] ${ll.lat.toFixed(5)}°N, ${ll.lon.toFixed(5)}°E · 海拔 ${playerY.toFixed(1)}m`;
    this.drawMinimap(playerX, playerZ, playerYaw);
  }

  private drawMinimap(px: number, pz: number, yaw: number) {
    const ctx = this.minimapCtx;
    const size = 192;
    const span = 340;
    const scale = size / span;
    const cx = size / 2;
    const cy = size / 2;
    const toMap = (x: number, z: number) => [cx + x * scale, cy + z * scale] as const;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Draw georeferenced real Esri Z18 ortho satellite image underneath!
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

    // Real OSM campus boundary outline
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

    // Mark 2024届 高三(13)班, South/East gates, and both underground stairwell entrances
    const c13 = localToWorld(95, 67, this.parcel.frame);
    const [c13x, c13y] = toMap(c13.x, c13.z);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(c13x, c13y, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const drawDot = (u: number, v: number, color: string) => {
      const p = localToWorld(u, v, this.parcel.frame);
      const [mx, my] = toMap(p.x, p.z);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 3.0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawDot(this.parcel.gate.u, this.parcel.gate.v, '#22c55e'); // 南主校门
    if (this.parcel.eastGate) drawDot(this.parcel.eastGate.u, this.parcel.eastGate.v, '#22c55e'); // 东临街门
    drawDot(18, 118, '#ef4444'); // 地下食堂口
    drawDot(16, 16, '#38bdf8');  // 艺术中心口

    // Player heading triangle
    const [pmx, pmy] = toMap(px, pz);
    ctx.save();
    ctx.translate(pmx, pmy);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('北', size - 15, 13);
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
