import type { ChunkData, MemoryItem, NpcSpec, ParcelData, SatelliteMeta } from '../types';
import { localToWorld } from '../types';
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
  private minimapCtx!: CanvasRenderingContext2D;
  private promptEl!: HTMLElement;
  private modalBackdrop!: HTMLElement;
  private modalTitle!: HTMLElement;
  private modalBody!: HTMLElement;
  private modalFoot!: HTMLElement;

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
      onTeleport: (id: string) => void;
      onToggleMode: () => void;
      onMemoryAdded: (mem: MemoryItem) => void;
      getPlayerPos: () => { x: number; z: number };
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
          <span class="hud-badge" style="background:rgba(245,158,11,0.22);color:#fde047;border-color:rgba(245,158,11,0.5);">V2.0 实景精修</span>
        </div>
        <div class="hud-sub" id="hud-coord">坐标加载中…</div>
        <div class="hud-row">
          <span style="font-size:12px;color:#fde68a;font-weight:700;" id="hud-time-label">本溪晚霞</span>
          <input id="hud-time-slider" class="hud-slider" type="range" min="0" max="23.9" step="0.1" value="16.5" />
        </div>
        <div class="hud-row">
          <button id="btn-weather" class="hud-btn">雨夜实景</button>
          <button id="btn-maplayer" class="hud-btn active">底图：卫星</button>
          <button id="btn-mode" class="hud-btn">步行漫游</button>
        </div>
        <div class="hud-row" style="margin-top:6px;">
          <button id="btn-add-mem" class="hud-btn">记一条回忆</button>
          <a class="hud-btn" href="/forge" target="_blank">夜航战报</a>
          <a class="hud-btn primary" href="/inbox" target="_blank">传新照片/视频</a>
        </div>
      </div>

      <div id="hud-top-right" class="hud-panel">
        <canvas id="minimap" width="192" height="192"></canvas>
        <div class="tp-grid">${tpButtons}</div>
      </div>

      <div id="hud-bottom-left" class="hud-panel">
        <span class="kbd">W</span><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> 移动 ·
        <span class="kbd">Shift</span> 冲刺 ·
        <span class="kbd">Space</span> 跳跃/上升 ·
        <span class="kbd">鼠标拖拽</span> 转视角 ·
        <span class="kbd">滚轮</span> 缩放 ·
        <span class="kbd">F</span> 航拍飞行 ·
        <span class="kbd">E</span> 互动/开关门
      </div>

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
    this.minimapCtx = (document.getElementById('minimap') as HTMLCanvasElement).getContext('2d')!;
    this.promptEl = document.getElementById('interact-prompt')!;
    this.modalBackdrop = document.getElementById('modal-backdrop')!;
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

  public isModalOpen(): boolean {
    return this.modalBackdrop.classList.contains('open');
  }

  public closeModal() {
    this.modalBackdrop.classList.remove('open');
    this.activeNpc = null;
  }

  public update(playerX: number, playerZ: number, playerY: number, playerYaw: number) {
    const ll = this.proj.enuToLatLon(playerX, playerZ);
    this.coordEl.textContent = `北纬 ${ll.lat.toFixed(5)}° · 东经 ${ll.lon.toFixed(5)}° · 高度 ${playerY.toFixed(1)} m（已对齐 Z18 卫星图）`;
    this.drawMinimap(playerX, playerZ, playerYaw);
  }

  private drawMinimap(px: number, pz: number, yaw: number) {
    const ctx = this.minimapCtx;
    const size = 192;
    const span = 290;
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

    // Mark 2022级12班 position
    const c12 = localToWorld(95, 67, this.parcel.frame);
    const [c12x, c12y] = toMap(c12.x, c12.z);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(c12x, c12y, 3.5, 0, Math.PI * 2);
    ctx.fill();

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
