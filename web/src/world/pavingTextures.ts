import * as THREE from 'three';

/**
 * 步行铺装程序化贴图（v0.15 去白水泥/去素色平板的观感升级）
 *  · createPermeablePaverTexture：暖灰透水方砖（拼缝 + 骨料颗粒 + 渗水孔），一格 = 2.4m × 2.4m（4×4 块 0.6m）
 *  · createGranitePlazaTexture：枫叶广场深/浅灰花岗岩拼花（混合尺寸石板 + 拼缝 + 细颗粒），一格 = 2.4m × 2.4m
 * 两者都是 256px、无缝平铺、Mipmap 三线性 + anisotropy=8，零外部图片。
 */
type Rnd = () => number;
function lcg(seed: number): Rnd {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function finishTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createPermeablePaverTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rnd = lcg(0x0b4e17a1);
  // 缝隙底色（深一点的湿灰泥）
  ctx.fillStyle = '#7d766c';
  ctx.fillRect(0, 0, S, S);
  const N = 4;
  const cell = S / N;
  const tones = ['#c4bdb1', '#b9b2a6', '#c9c2b6', '#b4ada2', '#beb7ab', '#cfc8bb'];
  for (let r = 0; r < N; r++) {
    for (let k = 0; k < N; k++) {
      const x = k * cell + 2;
      const y = r * cell + 2;
      const w = cell - 4;
      const h = cell - 4;
      ctx.fillStyle = tones[Math.floor(rnd() * tones.length)];
      ctx.fillRect(x, y, w, h);
      // 每块砖内部：微弱的上下渐变 + 细骨料颗粒
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.10)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.07)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      for (let t = 0; t < 70; t++) {
        const px = x + rnd() * w;
        const py = y + rnd() * h;
        const a = rnd();
        ctx.fillStyle = a < 0.5 ? 'rgba(255,250,240,0.22)' : 'rgba(55,48,40,0.16)';
        ctx.fillRect(px, py, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
      }
      // 透水砖特征：每块 4 个浅坑小孔 + 2 条细槽
      ctx.fillStyle = 'rgba(70,63,55,0.28)';
      for (const [dx, dy] of [[0.28, 0.3], [0.72, 0.3], [0.28, 0.72], [0.72, 0.72]]) {
        ctx.beginPath();
        ctx.arc(x + dx * w, y + dy * h, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(80,73,65,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.15, y + h * 0.5);
      ctx.lineTo(x + w * 0.85, y + h * 0.5);
      ctx.stroke();
      // 拼缝倒角亮边
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }
  // 散落在缝里的细尘，柔化规则感
  for (let t = 0; t < 500; t++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(240,235,225,0.12)' : 'rgba(40,35,30,0.12)';
    ctx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  return finishTexture(c);
}

export function createGranitePlazaTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rnd = lcg(0x6a9e11c3);
  ctx.fillStyle = '#343a44';
  ctx.fillRect(0, 0, S, S);
  // 深/浅灰花岗岩拼花：4 条横向带，每条按不同宽度切石板（错缝）
  const palettes = [
    ['#4b5563', '#6b7280', '#9ca3af', '#d1d5db', '#7b8490', '#a8a29e'],
    ['#5b6470', '#88919d', '#c2c7cd', '#6f7884', '#aab1b8', '#474f5a'],
  ];
  const rowH = S / 4;
  for (let r = 0; r < 4; r++) {
    const y = r * rowH;
    // 每条横向带切成不等宽石板，用固定序列保证无缝（总宽=256）
    const widths = r % 2 === 0 ? [72, 48, 88, 48] : [48, 80, 56, 72];
    let x = 0;
    let idx = 0;
    for (const w of widths) {
      const col = palettes[(r + idx) % 2][Math.floor(rnd() * 6)];
      ctx.fillStyle = col;
      ctx.fillRect(x + 1.2, y + 1.2, w - 2.4, rowH - 2.4);
      // 花岗岩细颗粒
      for (let t = 0; t < Math.round(w * rowH / 55); t++) {
        const px = x + 2 + rnd() * (w - 4);
        const py = y + 2 + rnd() * (rowH - 4);
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(15,20,30,0.20)';
        ctx.fillRect(px, py, 1, 1);
      }
      // 细磨边高光 / 阴影
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x + 1.2, y + 1.2, w - 2.4, 1.5);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 1.2, y + rowH - 2.5, w - 2.4, 1.3);
      x += w;
      idx++;
    }
  }
  return finishTexture(c);
}
