/**
 * 载具 WebAudio 音效（零素材、懒初始化、节点复用）：
 * - setEngine(ratio, kind)：低频振荡器 + 低通 + 增益，ratio 0..1 控制音高与音量；ratio=0 时平滑降到静音
 * - horn()：双音 0.35s 喇叭包络（约 420Hz 方波 + 520Hz 三角波）
 * - blip(freq, dur)：短促提示音
 * 首次真正需要发声时才 new AudioContext；WebAudio 不可用 / 被浏览器拦截时全部静默，绝不抛错。
 */
export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private failed = false;
  private resuming = false;

  private engOsc: OscillatorNode | null = null;
  private engSub: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private blipOsc: OscillatorNode | null = null;
  private blipGain: GainNode | null = null;

  /** 引擎声当前目标比例（用于静音时避免无谓创建 AudioContext） */
  private lastRatio = 0;

  private ensure(): AudioContext | null {
    if (this.failed) return null;
    if (this.ctx) {
      this.tryResume(this.ctx);
      return this.ctx;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.failed = true;
        return null;
      }
      const ctx = new Ctor();

      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);

      // —— 引擎：主振荡器 + 低八度副振荡器 → 低通 → 增益 ——
      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 300;
      engFilter.Q.value = 0.8;
      const engOsc = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 60;
      const engSub = ctx.createOscillator();
      engSub.type = 'triangle';
      engSub.frequency.value = 30;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.55;
      engOsc.connect(engFilter);
      engSub.connect(subGain);
      subGain.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      engOsc.start();
      engSub.start();

      // —— 喇叭：方波 420Hz + 三角波 520Hz，常驻 gain=0，按包络触发 ——
      const hornGain = ctx.createGain();
      hornGain.gain.value = 0;
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 2600;
      const hornOsc1 = ctx.createOscillator();
      hornOsc1.type = 'square';
      hornOsc1.frequency.value = 420;
      const hornOsc2 = ctx.createOscillator();
      hornOsc2.type = 'triangle';
      hornOsc2.frequency.value = 520;
      const h2g = ctx.createGain();
      h2g.gain.value = 0.8;
      hornOsc1.connect(hornFilter);
      hornOsc2.connect(h2g);
      h2g.connect(hornFilter);
      hornFilter.connect(hornGain);
      hornGain.connect(master);
      hornOsc1.start();
      hornOsc2.start();

      // —— blip ——
      const blipGain = ctx.createGain();
      blipGain.gain.value = 0;
      const blipOsc = ctx.createOscillator();
      blipOsc.type = 'triangle';
      blipOsc.frequency.value = 880;
      blipOsc.connect(blipGain);
      blipGain.connect(master);
      blipOsc.start();

      this.ctx = ctx;
      this.engOsc = engOsc;
      this.engSub = engSub;
      this.engFilter = engFilter;
      this.engGain = engGain;
      this.hornOsc1 = hornOsc1;
      this.hornOsc2 = hornOsc2;
      this.hornGain = hornGain;
      this.blipOsc = blipOsc;
      this.blipGain = blipGain;
      this.tryResume(ctx);
      return ctx;
    } catch {
      this.failed = true;
      return null;
    }
  }

  private tryResume(ctx: AudioContext): void {
    if (ctx.state !== 'suspended' || this.resuming) return;
    this.resuming = true;
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(
          () => {
            this.resuming = false;
          },
          () => {
            this.resuming = false;
          }
        );
      } else {
        this.resuming = false;
      }
    } catch {
      this.resuming = false;
    }
  }

  /** 每帧调用：ratio 0..1 控制音高/音量；ratio<=0 时平滑静音（不销毁节点） */
  public setEngine(ratio: number, kind: 'bike' | 'car'): void {
    const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
    // 还没发过声且当前静音 → 不创建 AudioContext
    if (!this.ctx && r <= 0.001 && this.lastRatio <= 0.001) return;
    const ctx = this.ensure();
    if (!ctx || !this.engOsc || !this.engSub || !this.engFilter || !this.engGain) return;
    this.lastRatio = r;
    const t = ctx.currentTime;
    const isCar = kind === 'car';
    // 车：56~138Hz（更沉）；两轮：82~182Hz
    const f = isCar ? 56 + r * 82 : 82 + r * 100;
    const g = r <= 0.001 ? 0 : isCar ? 0.05 + r * 0.06 : 0.032 + r * 0.045;
    try {
      const type = isCar ? 'sawtooth' : 'triangle';
      if (this.engOsc.type !== type) this.engOsc.type = type;
      this.engOsc.frequency.setTargetAtTime(f, t, 0.07);
      this.engSub.frequency.setTargetAtTime(f * 0.5, t, 0.07);
      this.engFilter.frequency.setTargetAtTime(220 + r * (isCar ? 900 : 1100), t, 0.1);
      this.engGain.gain.setTargetAtTime(g, t, r > 0.001 ? 0.08 : 0.16);
    } catch {
      /* 忽略音频调度异常 */
    }
  }

  /** 喇叭：双音 0.35s 包络（可重复触发，重新起包络） */
  public horn(): void {
    const ctx = this.ensure();
    if (!ctx || !this.hornGain) return;
    const t = ctx.currentTime;
    try {
      const g = this.hornGain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(0.16, t + 0.012);
      g.setValueAtTime(0.16, t + 0.3);
      g.linearRampToValueAtTime(0.0001, t + 0.35);
    } catch {
      /* 忽略音频调度异常 */
    }
  }

  /** 短促提示音（可选） */
  public blip(freq = 880, dur = 0.08): void {
    const ctx = this.ensure();
    if (!ctx || !this.blipOsc || !this.blipGain) return;
    const t = ctx.currentTime;
    const d = Math.max(0.02, dur);
    try {
      this.blipOsc.frequency.setValueAtTime(freq, t);
      const g = this.blipGain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(0.07, t + 0.008);
      g.exponentialRampToValueAtTime(0.0001, t + d);
    } catch {
      /* 忽略音频调度异常 */
    }
  }

  /** 释放（可选；页面卸载时调用） */
  public dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      /* 忽略 */
    }
    this.ctx = null;
    this.engOsc = null;
    this.engSub = null;
    this.engFilter = null;
    this.engGain = null;
    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;
    this.blipOsc = null;
    this.blipGain = null;
    this.lastRatio = 0;
    this.resuming = false;
  }
}
