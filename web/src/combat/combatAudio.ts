/** v0.17.0 零外部音频：WebAudio 合成校园格斗卡通音效（挥拳/闷响/耳光/弹反/爆发/KO） */
export class CombatAudio {
  private ctx: AudioContext | null = null;
  private ensure(): AudioContext | null { try { if (!this.ctx) this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); if (this.ctx.state === 'suspended') void this.ctx.resume(); return this.ctx; } catch { return null; } }
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0): void { const c = this.ensure(); if (!c) return; const t = c.currentTime + delay; const o = c.createOscillator(); const g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02); }
  private noise(dur: number, vol: number, highpass = 800, delay = 0): void { const c = this.ensure(); if (!c) return; const n = Math.floor(c.sampleRate * dur); const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = highpass; const g = c.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + delay); }
  swing(): void { this.noise(.09, .14, 1400); this.tone(280, .1, 'sine', .05, -120); }
  punch(): void { this.noise(.07, .35, 180); this.tone(92, .16, 'square', .22, -40); this.tone(160, .06, 'triangle', .12, -60); }
  slap(): void { this.noise(.035, .55, 3600); this.tone(1850, .055, 'square', .22, -900); this.tone(700, .12, 'triangle', .13, -320, .025); this.noise(.12, .18, 900, .02); }
  parry(): void { this.tone(1760, .22, 'sine', .22, 0); this.tone(2637, .28, 'sine', .12, 0, .02); }
  dash(): void { this.noise(.22, .25, 500); this.tone(180, .3, 'sawtooth', .08, 420); }
  volley(): void { for (let i = 0; i < 3; i++) { this.tone(680 + i * 120, .08, 'triangle', .12, 260, i * .07); this.noise(.05, .14, 1800, i * .07); } }
  ult(): void { this.tone(55, .7, 'sawtooth', .26, 110); this.tone(440, .55, 'triangle', .14, 880); this.tone(880, .7, 'sine', .12, 1760, .05); this.noise(.5, .22, 240); }
  ko(): void { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, .32, 'sine', .16, 0, i * .085)); }
  talk(): void { this.tone(330, .06, 'square', .035, 120); }
}
