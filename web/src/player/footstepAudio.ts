/**
 * Web Audio 零素材分材质脚步声合成器（参考 pubg_interaction_and_feel.json 方案）：
 * 白/粉/棕噪声缓冲 + Biquad 滤波 + 增益包络 + 可选正弦撞击层，按材质换滤波曲线。
 */
export type FootSurface = 'concrete' | 'asphalt' | 'tile' | 'grass' | 'plastic_track' | 'metal_stairs';

interface MaterialPreset {
  noise: 'white' | 'pink' | 'brown';
  filterType: BiquadFilterType;
  filterFreq: number;
  q: number;
  attack: number;
  decay: number;
  peak: number;
  pitchVar: number;
  layers: Array<{ type: 'sine' | 'bandpass'; freq: number; gain: number; decay: number }>;
}

const PRESETS: Record<FootSurface, MaterialPreset> = {
  concrete: {
    noise: 'white', filterType: 'bandpass', filterFreq: 1550, q: 0.85,
    attack: 0.0018, decay: 0.055, peak: 0.36, pitchVar: 0.09,
    layers: [{ type: 'bandpass', freq: 3800, gain: 0.1, decay: 0.02 }],
  },
  asphalt: {
    noise: 'white', filterType: 'bandpass', filterFreq: 1100, q: 0.9,
    attack: 0.002, decay: 0.06, peak: 0.3, pitchVar: 0.09,
    layers: [{ type: 'bandpass', freq: 2900, gain: 0.08, decay: 0.025 }],
  },
  tile: {
    noise: 'white', filterType: 'highpass', filterFreq: 2100, q: 0.7,
    attack: 0.001, decay: 0.042, peak: 0.3, pitchVar: 0.05,
    layers: [
      { type: 'sine', freq: 4180, gain: 0.13, decay: 0.03 },
      { type: 'sine', freq: 1250, gain: 0.07, decay: 0.05 },
    ],
  },
  grass: {
    noise: 'pink', filterType: 'lowpass', filterFreq: 850, q: 0.65,
    attack: 0.014, decay: 0.135, peak: 0.2, pitchVar: 0.12,
    layers: [
      { type: 'bandpass', freq: 1150, gain: 0.09, decay: 0.1 },
      { type: 'bandpass', freq: 4500, gain: 0.05, decay: 0.04 },
    ],
  },
  plastic_track: {
    noise: 'pink', filterType: 'bandpass', filterFreq: 780, q: 1.1,
    attack: 0.004, decay: 0.085, peak: 0.28, pitchVar: 0.07,
    layers: [{ type: 'sine', freq: 140, gain: 0.16, decay: 0.06 }],
  },
  metal_stairs: {
    noise: 'white', filterType: 'bandpass', filterFreq: 540, q: 7.5,
    attack: 0.001, decay: 0.26, peak: 0.32, pitchVar: 0.04,
    layers: [
      { type: 'sine', freq: 890, gain: 0.1, decay: 0.18 },
      { type: 'bandpass', freq: 2100, gain: 0.08, decay: 0.12 },
    ],
  },
};

export class FootstepAudio {  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffers: Record<'white' | 'pink' | 'brown', AudioBuffer> | null = null;
  private volume = 0.75;

  private ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 22;
    comp.ratio.value = 9;
    comp.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp);

    // 噪声缓冲：白噪声 / PaulKellet 粉噪 / 积分棕噪
    const sr = this.ctx.sampleRate;
    const secs = 2;
    const mk = (kind: 'white' | 'pink' | 'brown') => {
      const buf = this.ctx!.createBuffer(1, sr * secs, sr);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = w;
        else if (kind === 'pink') {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        }
      }
      return buf;
    };
    this.noiseBuffers = { white: mk('white'), pink: mk('pink'), brown: mk('brown') };
  }

  /** 用户首次交互时预解锁 AudioContext */
  public unlock() {
    this.ensureContext();
  }

  public setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  public play(surface: FootSurface, speedRatio: number) {
    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuffers || ctx.state !== 'running') return;

    const preset = PRESETS[surface] || PRESETS.concrete;
    const t0 = ctx.currentTime;
    const gain = (0.5 + Math.min(1, Math.max(0, speedRatio)) * 0.5) * preset.peak;
    const jitter = 1 + (Math.random() * 2 - 1) * preset.pitchVar;

    // 主噪声层
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffers[preset.noise];
    src.playbackRate.value = jitter;
    const filter = ctx.createBiquadFilter();
    filter.type = preset.filterType;
    filter.frequency.value = preset.filterFreq * jitter;
    filter.Q.value = preset.q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + preset.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + preset.attack + preset.decay);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0, Math.random() * 1.6);
    src.stop(t0 + preset.attack + preset.decay + 0.05);

    // 撞击层（正弦/带通）
    for (const layer of preset.layers) {
      const osc = ctx.createOscillator();
      osc.type = layer.type === 'bandpass' ? 'sine' : layer.type;
      osc.frequency.value = layer.freq * jitter;
      let out: AudioNode = osc;
      if (layer.type === 'bandpass') {
        const bf = ctx.createBiquadFilter();
        bf.type = 'bandpass';
        bf.frequency.value = layer.freq;
        bf.Q.value = 3;
        out = bf;
      }
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.0001, t0);
      lg.gain.exponentialRampToValueAtTime(layer.gain, t0 + preset.attack);
      lg.gain.exponentialRampToValueAtTime(0.0001, t0 + layer.decay);
      osc.connect(out).connect(lg).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + layer.decay + 0.02);
    }
  }

  public dispose() {
    if (this.ctx) void this.ctx.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.noiseBuffers = null;
  }
}

export interface FootSurfaceQuery {
  /** 本地 u/v（campus frame） */
  localU: number;
  localV: number;
  /** 校内道路折线（世界坐标，用于沥青判定） */
  roads: Array<{ points: Array<{ x: number; z: number }> }>;
  /** 田径场包围盒（本地） */
  trackBox: { minU: number; maxU: number; minV: number; maxV: number } | null;
  /** 教学楼主体包围盒（本地，1F 以上为瓷砖） */
  buildingBox: { minU: number; maxU: number; minV: number; maxV: number } | null;
  inCampus: (x: number, z: number) => boolean;
}

/** 根据世界位置 + 高度判定脚下材质（2Hz 级别调用，无性能压力） */
export function detectFootSurface(x: number, z: number, y: number, q: FootSurfaceQuery): FootSurface {
  if (y < -1.2) return 'tile'; // 地下艺术中心/食堂
  if (y > 0.6 && q.buildingBox && q.localU >= q.buildingBox.minU && q.localU <= q.buildingBox.maxU && q.localV >= q.buildingBox.minV && q.localV <= q.buildingBox.maxV) {
    return 'tile';
  }
  if (q.trackBox && q.localU >= q.trackBox.minU && q.localU <= q.trackBox.maxU && q.localV >= q.trackBox.minV && q.localV <= q.trackBox.maxV) {
    return 'plastic_track';
  }
  // 最近道路 3.2m 内 → 沥青
  let best = 3.2;
  for (const r of q.roads) {
    const pts = r.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l2 = dx * dx + dz * dz || 1;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best) best = d;
    }
  }
  if (best < 3.2) return 'asphalt';
  if (q.inCampus(x, z)) return 'concrete';
  return 'grass';
}
