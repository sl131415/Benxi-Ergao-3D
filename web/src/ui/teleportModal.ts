import { TELEPORT_POINTS, TELEPORT_TABS, type TeleportPoint, type TeleportRegion } from '../world/teleportRegistry';

/** v0.17.0 双区共用 · 18 点传送面板（三页签 / M 键 / 右上按钮 / 点小地图 / 点击任一目的地空降） */
export class TeleportModal {
  private root: HTMLDivElement; private tab: TeleportRegion = 'mingshan_campus'; private btn: HTMLButtonElement;
  constructor(private opts: { onPick: (p: TeleportPoint) => void; onCrossRegion?: (p: TeleportPoint) => void; currentRegion?: 'mingshan' | 'pingshan' }) {
    this.root = document.createElement('div'); this.root.id = 'city-teleport-modal'; this.root.innerHTML = `
      <div class="tp-backdrop"></div><div class="tp-panel" role="dialog" aria-label="全城传送">
      <div class="tp-head"><div><b>🗺️ 全城传送</b><small>明山 ⇄ 平山 · 校车直达，不做道路硬连</small></div><button class="tp-close" aria-label="关闭">✕</button></div>
      <div class="tp-tabs"></div><div class="tp-desc"></div><div class="tp-grid"></div>
      <div class="tp-foot">快捷键 M 开/关 · 点击左下角小地图也可打开 · 选择后 0.4s 校车过场</div></div>`;
    this.btn = document.createElement('button'); this.btn.id = 'global-teleport-btn'; this.btn.textContent = '🗺️ 全城传送 (M)';
    document.body.appendChild(this.btn); document.body.appendChild(this.root);
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    this.root.querySelector('.tp-backdrop')?.addEventListener('click', () => this.close());
    (this.root.querySelector('.tp-close') as HTMLElement).addEventListener('click', () => this.close());
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !(e.target as HTMLElement)?.matches?.('input,textarea,select')) { e.preventDefault(); this.toggle(); } else if (e.code === 'Escape') this.close(); });
    // 左下角小地图直接打开大地图（触屏/桌面同一入口）
    for (const id of ['minimap', 'ps-minimap']) { const mm = document.getElementById(id); if (mm) { mm.style.cursor = 'zoom-in'; mm.addEventListener('click', (e) => { e.stopPropagation(); this.open(); }); } }
    this.render();
  }
  get isOpen(): boolean { return this.root.classList.contains('open'); }
  setButtonVisible(visible: boolean): void { this.btn.style.display = visible ? '' : 'none'; }
  toggle(): void { this.isOpen ? this.close() : this.open(); }
  open(): void { this.root.classList.add('open'); this.btn.classList.add('active'); this.render(); }
  close(): void { this.root.classList.remove('open'); this.btn.classList.remove('active'); }
  private pick(p: TeleportPoint): void {
    this.close();
    if (p.region === 'pingshan' && this.opts.currentRegion !== 'pingshan') { if (this.opts.onCrossRegion) this.opts.onCrossRegion(p); else location.href = `./pingshan.html?from=mingshan&spawn=${p.spawn || 'hub'}`; return; }
    if (p.region !== 'pingshan' && this.opts.currentRegion === 'pingshan') { if (this.opts.onCrossRegion) this.opts.onCrossRegion(p); else location.href = `./index.html?from=pingshan&spawn=${p.id}`; return; }
    this.opts.onPick(p);
  }
  private render(): void {
    const tabs = this.root.querySelector('.tp-tabs')!; tabs.innerHTML = '';
    for (const t of TELEPORT_TABS) { const b = document.createElement('button'); b.className = 'tp-tab' + (t.id === this.tab ? ' active' : ''); b.textContent = t.title; b.onclick = () => { this.tab = t.id; this.render(); }; tabs.appendChild(b); }
    this.root.querySelector('.tp-desc')!.textContent = TELEPORT_TABS.find((t) => t.id === this.tab)!.hint;
    const grid = this.root.querySelector('.tp-grid')!; grid.innerHTML = '';
    for (const p of TELEPORT_POINTS.filter((x) => x.region === this.tab)) { const b = document.createElement('button'); b.className = 'tp-card'; b.innerHTML = `<span class="tp-ico">${p.icon}</span><span><b>${p.name}</b><small>${p.sub}</small></span><em>传送 →</em>`; b.onclick = () => this.pick(p); grid.appendChild(b); }
  }
}
export function injectTeleportStyles(): void {
  if (document.getElementById('tp-v17-style')) return; const s = document.createElement('style'); s.id = 'tp-v17-style'; s.textContent = `
  #global-teleport-btn{position:fixed;right:232px;top:20px;z-index:5600;border:1px solid rgba(125,211,252,.65);border-radius:12px;padding:9px 13px;background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#f0f9ff;font-weight:800;font-size:13px;letter-spacing:.4px;cursor:pointer;box-shadow:0 8px 24px rgba(2,6,23,.38);backdrop-filter:blur(8px)}#global-teleport-btn:hover,#global-teleport-btn.active{background:linear-gradient(135deg,#0369a1,#2563eb);transform:translateY(-1px)}
  #city-teleport-modal{position:fixed;inset:0;z-index:9000;display:none}#city-teleport-modal.open{display:block}.tp-backdrop{position:absolute;inset:0;background:rgba(3,7,18,.72);backdrop-filter:blur(5px)}.tp-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(900px,94vw);max-height:88vh;overflow:auto;background:linear-gradient(160deg,rgba(15,23,42,.97),rgba(23,32,54,.97));border:1px solid rgba(125,211,252,.32);border-radius:20px;padding:20px 22px;color:#e2e8f0;box-shadow:0 25px 80px rgba(0,0,0,.6)}
  .tp-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.tp-head b{font-size:22px;letter-spacing:1px}.tp-head small{display:block;color:#93c5fd;margin-top:3px}.tp-close{border:0;border-radius:10px;background:rgba(148,163,184,.16);color:#e2e8f0;font-size:18px;width:38px;height:38px;cursor:pointer}
  .tp-tabs{display:flex;gap:8px;flex-wrap:wrap}.tp-tab{border:1px solid rgba(148,163,184,.3);background:rgba(30,41,59,.65);color:#cbd5e1;border-radius:11px;padding:9px 14px;font-weight:700;cursor:pointer}.tp-tab.active{background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;border-color:#7dd3fc}.tp-desc{color:#94a3b8;font-size:12px;margin:9px 0 12px}.tp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.tp-card{display:flex;align-items:center;gap:10px;text-align:left;border:1px solid rgba(148,163,184,.22);background:rgba(30,41,59,.58);color:#e2e8f0;border-radius:13px;padding:10px 12px;cursor:pointer;transition:.15s}.tp-card:hover{background:rgba(37,99,235,.35);border-color:#60a5fa;transform:translateY(-1px)}.tp-card b{display:block;font-size:14px}.tp-card small{display:block;color:#94a3b8;font-size:11px;margin-top:2px}.tp-ico{font-size:22px}.tp-card em{margin-left:auto;font-style:normal;color:#7dd3fc;font-size:11px;white-space:nowrap}.tp-foot{margin-top:13px;color:#64748b;font-size:11px;text-align:center}
  @media(max-width:760px){#global-teleport-btn{right:10px;top:auto;bottom:12px;padding:8px 11px;font-size:12px}.tp-grid{grid-template-columns:1fr}.tp-panel{padding:14px;width:96vw}.tp-head b{font-size:18px}}
  `; document.head.appendChild(s);
}
