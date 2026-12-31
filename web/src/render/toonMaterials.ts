import * as THREE from 'three';

let cachedGradientMap: THREE.DataTexture | null = null;

export function getToonGradient(): THREE.DataTexture {
  if (cachedGradientMap) return cachedGradientMap;
  const data = new Uint8Array([135, 135, 135, 255, 210, 210, 210, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedGradientMap = tex;
  return tex;
}

export function toonMat(
  color: string | number,
  opts: Partial<THREE.MeshToonMaterialParameters> = {}
): THREE.MeshToonMaterial {
  // v0.15.5 Phase 1：纯参数（颜色 + 基础数值/颜色/整数枚举选项）的 toon 材质按签名缓存复用。
  // 场景里曾有 43 份同色树冠/树干材质各建一次 → 材质/着色器变体膨胀；带 map/自定义回调等复杂对象不缓存。
  const key = toonCacheKey(color, opts);
  if (!key) {
    return new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient(), ...opts });
  }
  const hit = toonCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient(), ...opts });
  toonCache.set(key, mat);
  return mat;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();
function primitiveKey(v: unknown): string | null {
  if (v === null || v === undefined) return String(v);
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return typeof v + ':' + String(v);
  if (v instanceof THREE.Color) return 'col:' + v.getHexString();
  return null;
}
function toonCacheKey(color: string | number | THREE.Color, opts: Record<string, unknown>): string | null {
  const ck = color instanceof THREE.Color ? 'c:' + color.getHexString() : typeof color + ':' + String(color);
  const parts: string[] = [ck];
  for (const k of Object.keys(opts).sort()) {
    const v = opts[k];
    if (v === undefined) continue;
    const pk = primitiveKey(v);
    if (pk === null) return ''; // map / 函数 / 数组等复杂选项：不走缓存，避免共享被回调改写的材质
    parts.push(k + '=' + pk);
  }
  return parts.join('|');
}

/**
 * Authentic Benxi No.2 High School (Taizicheng) facade:
 * Floors 1-4: dark reddish-brown brick (#63382e) with subtle brick courses & crisp white horizontal belt bands
 * Floor 5 (top): off-white stucco (#e7e4dc) with high ribbon windows
 */
export function createErgaoBrickFacadeTexture(
  floors: number,
  bays: number,
  nightMode = false,
  brickColor = '#63382e',
  topWhite = '#e7e4dc'
): THREE.CanvasTexture {
  const w = Math.max(512, bays * 96);
  const h = Math.max(384, floors * 96);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rowH = h / floors;
  const colW = w / bays;

  for (let f = 0; f < floors; f++) {
    const isTop = f === 0; // canvas y=0 is top floor
    const y0 = f * rowH;

    // Wall base
    ctx.fillStyle = isTop ? topWhite : brickColor;
    ctx.fillRect(0, y0, w, rowH);

    // Subtle brick texture on lower 4 floors
    if (!isTop) {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      for (let by = y0 + 10; by < y0 + rowH; by += 12) {
        ctx.fillRect(0, by, w, 1.5);
      }
      ctx.fillStyle = 'rgba(255,220,200,0.04)';
      for (let by = y0 + 4; by < y0 + rowH; by += 24) {
        ctx.fillRect(0, by, w, 2);
      }
    }

    // Crisp white horizontal belt band separating floors
    ctx.fillStyle = '#eceae4';
    ctx.fillRect(0, y0, w, isTop ? 8 : 6);
    if (!isTop && f === 1) {
      ctx.fillRect(0, y0, w, 10);
    }

    // Windows
    for (let b = 0; b < bays; b++) {
      const x0 = b * colW;
      const padX = colW * 0.14;
      const winW = colW - padX * 2;
      const winY = y0 + rowH * (isTop ? 0.24 : 0.22);
      const winH = rowH * (isTop ? 0.56 : 0.58);

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x0 + padX - 2, winY - 2, winW + 4, winH + 4);

      if (nightMode) {
        // Warm glow for classrooms; some dark rooms
        const seed = (f * 11 + b * 7) % 10;
        if (seed < 5) {
          ctx.fillStyle = seed === 2 ? '#e0f2fe' : '#fde68a';
        } else {
          ctx.fillStyle = '#0f172a';
        }
      } else {
        const g = ctx.createLinearGradient(0, winY, 0, winY + winH);
        g.addColorStop(0, '#93c5fd');
        g.addColorStop(0.55, '#3b82f6');
        g.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = g;
      }
      ctx.fillRect(x0 + padX, winY, winW, winH);

      // Diagonal reflection in day
      if (!nightMode) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.moveTo(x0 + padX + winW * 0.12, winY);
        ctx.lineTo(x0 + padX + winW * 0.34, winY);
        ctx.lineTo(x0 + padX + winW * 0.14, winY + winH);
        ctx.lineTo(x0 + padX, winY + winH);
        ctx.closePath();
        ctx.fill();
      }

      // White mullions
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x0 + padX + winW * 0.5 - 1.5, winY, 3, winH);
      ctx.fillRect(x0 + padX, winY + winH * 0.65, winW, 2.5);
    }
  }

  // Bottom plinth
  ctx.fillStyle = '#474341';
  ctx.fillRect(0, h - 10, w, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Dark green-black glass curtain wall for the 3 iconic sloped stair towers (green safety glow at night!) */
export function createStairTowerGlassTexture(nightMode = false): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f201d';
  ctx.fillRect(0, 0, w, h);

  const rows = 10;
  const cols = 4;
  const rw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (nightMode) {
        const isExitLight = c === 1 && (r === 2 || r === 5 || r === 8);
        if (isExitLight) {
          ctx.fillStyle = '#22c55e';
        } else if (r === 7 && c >= 1) {
          ctx.fillStyle = '#bae6fd';
        } else if (r % 2 === 0) {
          ctx.fillStyle = '#14302a';
        } else {
          ctx.fillStyle = '#0d1d1a';
        }
      } else {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#1f423c' : '#264d46';
      }
      ctx.fillRect(c * rw + 4, r * rh + 4, rw - 8, rh - 8);
    }
  }

  // Mullion grid
  ctx.strokeStyle = '#0b1412';
  ctx.lineWidth = 4;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * rw, 0);
    ctx.lineTo(c * rw, h);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(w, r * rh);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Curved rotunda wing texture with authentic red socialist-core-value slogans on white spandrel bands */
export function createCurvedSloganTexture(slogans: string[], nightMode = false): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const floors = 5;
  const rh = h / floors;

  for (let f = 0; f < floors; f++) {
    const y0 = f * rh;
    // White band
    ctx.fillStyle = f === 0 ? '#e7e4dc' : '#eae6de';
    ctx.fillRect(0, y0, w, rh);

    // Panoramic curved dark windows
    const winH = rh * 0.44;
    ctx.fillStyle = nightMode ? '#1e293b' : '#274452';
    ctx.fillRect(0, y0 + 10, w, winH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, y0 + 10);
      ctx.lineTo(x, y0 + 10 + winH);
      ctx.stroke();
    }

    // White slogan spandrel band with authentic red text (IMG_6185 left side!)
    if (f >= 1 && slogans[f - 1]) {
      ctx.fillStyle = '#ece9e1';
      ctx.fillRect(0, y0 + rh * 0.56, w, rh * 0.42);
      ctx.strokeStyle = '#9b2c2c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y0 + rh * 0.58);
      ctx.lineTo(w, y0 + rh * 0.58);
      ctx.moveTo(0, y0 + rh * 0.96);
      ctx.lineTo(w, y0 + rh * 0.96);
      ctx.stroke();

      ctx.fillStyle = '#8f1d1d';
      ctx.font = 'bold 28px "KaiTi", "STKaiti", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slogans[f - 1], w * 0.5, y0 + rh * 0.77);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Authentic Taizicheng campus sports field:
 * 6-lane dark red running track wrapping 6 (2x3) GREEN outdoor basketball courts!
 */
export function createTrackSixCourtsTexture(wetNight = false): THREE.CanvasTexture {
  const w = 1024;
  const h = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wetNight ? '#3b424c' : '#cbd5e1';
  ctx.fillRect(0, 0, w, h);

  const drawStadium = (pad: number, fill: string, stroke?: string, lw = 2) => {
    const x = pad;
    const y = pad;
    const sw = w - pad * 2;
    const sh = h - pad * 2;
    const r = sw / 2;
    ctx.beginPath();
    ctx.arc(x + r, y + r, r, Math.PI, 0);
    ctx.lineTo(x + sw, y + sh - r);
    ctx.arc(x + r, y + sh - r, r, 0, Math.PI);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  // 6-lane red track
  drawStadium(16, wetNight ? '#5c2623' : '#9c3a32');
  for (let i = 0; i <= 6; i++) {
    drawStadium(22 + i * 20, '', wetNight ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.88)', i === 0 || i === 6 ? 4 : 2);
  }

  // Green infield court apron (NOT soccer grass!)
  drawStadium(146, wetNight ? '#244032' : '#4a7c5d');

  // Subtle wet puddle sheen in rain mode
  if (wetNight) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.52, 40, w * 0.5, h * 0.52, 540);
    g.addColorStop(0, 'rgba(210, 235, 255, 0.25)');
    g.addColorStop(0.5, 'rgba(255, 240, 190, 0.14)');
    g.addColorStop(1, 'rgba(20, 30, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(146, 180, w - 292, h - 360);
  }

  // 2 columns x 3 rows of basketball courts inside the oval (verified from Z18 ortho satellite!)
  const cols = 2;
  const rows = 3;
  const areaX = 205;
  const areaY = 290;
  const areaW = w - 410;
  const areaH = h - 580;
  const gapX = 28;
  const gapY = 30;
  const cw = (areaW - gapX) / cols;
  const ch = (areaH - gapY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = areaX + c * (cw + gapX);
      const cy = areaY + r * (ch + gapY);

      // Court green surface
      ctx.fillStyle = wetNight ? '#2d523d' : '#4d8d67';
      ctx.fillRect(cx, cy, cw, ch);

      // White boundary
      ctx.strokeStyle = wetNight ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 4;
      ctx.strokeRect(cx, cy, cw, ch);

      // Center line & terracotta center circle
      const midY = cy + ch / 2;
      ctx.beginPath();
      ctx.moveTo(cx, midY);
      ctx.lineTo(cx + cw, midY);
      ctx.stroke();

      ctx.fillStyle = wetNight ? '#6e3730' : '#b26254';
      ctx.beginPath();
      ctx.arc(cx + cw / 2, midY, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Painted keys & 3pt arcs
      const drawKey = (top: boolean) => {
        const ky = top ? cy : cy + ch;
        const dir = top ? 1 : -1;
        ctx.fillStyle = wetNight ? '#6e3730' : '#b26254';
        ctx.fillRect(cx + cw / 2 - 28, top ? ky : ky - 64, 56, 64);
        ctx.strokeRect(cx + cw / 2 - 28, top ? ky : ky - 64, 56, 64);
        ctx.beginPath();
        ctx.arc(cx + cw / 2, ky + dir * 24, 88, top ? 0.1 * Math.PI : 1.1 * Math.PI, top ? 0.9 * Math.PI : 1.9 * Math.PI);
        ctx.stroke();
      };
      drawKey(true);
      drawKey(false);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Surrounding Fuhong Taizicheng apartment tower facade (beige wall, lit windows + optional vertical green lift LED!) */
export function createTaizichengTowerFacadeTexture(
  floors: number,
  nightMode = false,
  hasGreenLift = false
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = nightMode ? '#524b43' : '#d9cdb9';
  ctx.fillRect(0, 0, w, h);

  const cols = 6;
  const rw = w / cols;
  const rh = h / floors;

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * rw + 5;
      const wy = f * rh + 3;
      const ww = rw - 10;
      const wh = Math.max(4, rh - 6);
      if (nightMode) {
        const hash = (f * 31 + c * 17) % 100;
        ctx.fillStyle =
          hash < 18 ? '#fde68a' : hash < 24 ? '#e0f2fe' : '#181a1f';
      } else {
        ctx.fillStyle = '#334155';
      }
      ctx.fillRect(wx, wy, ww, wh);
    }
    // Iconic vertical green LED dot strip seen in IMG_6183!
    if (hasGreenLift && nightMode) {
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(w * 0.52, f * rh + 2, 5, Math.max(3, rh * 0.36));
    }
  }
  // 抖音实拍：米黄外墙 + 亮蓝色竖向窗间带（富虹·太子城围栏外住宅楼 1:1）
  if (!nightMode) {
    for (let c = 1; c < cols; c += 2) {
      ctx.fillStyle = '#2f6fd6';
      ctx.fillRect(c * rw - 2, 2, 4, h - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 2022级12班 Front Wall Upper Banner: 崇德尚美 [国旗] 开智养正 + 福字 + 弧形标语 */
export function createClass12FrontWallTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 420;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#efe9dc';
  ctx.fillRect(0, 0, w, h);

  // Subtle top wall shadow
  const g = ctx.createLinearGradient(0, 0, 0, 80);
  g.addColorStop(0, 'rgba(0,0,0,0.12)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, 80);

  // Left arched sticker "让规范成为一种习惯"
  ctx.save();
  ctx.translate(150, 195);
  ctx.fillStyle = '#b91c1c';
  ctx.font = 'bold 20px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('让规范成为一种习惯', 0, -28);
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(-30, -8, 60, 22);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('行为习惯', 0, 3);
  ctx.restore();

  // Iconic red raised motto: 崇德尚美 [PRC Flag] 开智养正
  ctx.fillStyle = '#a61c1c';
  ctx.font = 'bold 68px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('崇德尚美', 345, 92);
  ctx.fillText('开智养正', 705, 92);

  // Chinese flag in the middle
  const fx = 492, fy = 52, fw = 84, fh = 58;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(fx, fy, fw, fh);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('★', fx + 20, fy + 22);
  ctx.font = 'bold 9px sans-serif';
  ctx.fillText('★', fx + 36, fy + 12);
  ctx.fillText('★', fx + 40, fy + 22);
  ctx.fillText('★', fx + 38, fy + 33);
  ctx.fillText('★', fx + 32, fy + 40);

  // Right red diamond 福 character
  ctx.save();
  ctx.translate(925, 130);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(-42, -42, 84, 84);
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 3;
  ctx.strokeRect(-38, -38, 76, 76);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 56px "KaiTi", "STKaiti", serif';
  ctx.fillText('福', 0, 4);
  ctx.restore();

  // Pennant frame below 福
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 5;
  ctx.strokeRect(885, 225, 76, 98);
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(895, 250);
  ctx.lineTo(951, 250);
  ctx.lineTo(951, 300);
  ctx.lineTo(923, 316);
  ctx.lineTo(895, 300);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
  ctx.fillText('流动红旗', 923, 276);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Authentic 4-panel sliding green blackboard with real chalk assignments from IMG_6193/6198/6200 */
export function createClass12BlackboardTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#163529';
  ctx.fillRect(0, 0, w, h);

  // Subtle aluminum sliding panel frames
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  [256, 512, 768].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  });

  // Left chalk notes
  ctx.fillStyle = 'rgba(241,245,249,0.9)';
  ctx.font = '22px "KaiTi", "Microsoft YaHei", sans-serif';
  ctx.fillText('明下午数学第一节（高三）', 22, 86);
  ctx.fillText('数学学案第 3 节', 22, 122);
  ctx.fillText('主讲：', 22, 186);
  ctx.fillText('地点：教学楼中翼1F', 22, 222);
  ctx.fillText('整理笔记 · 做好复盘', 22, 258);

  // Right chalk assignments
  ctx.font = '20px "KaiTi", "Microsoft YaHei", sans-serif';
  ctx.fillText('地：重做今天的自检卷', 784, 72);
  ctx.fillText('政：1.整理笔记（1次）', 784, 118);
  ctx.fillText('    2.全书刷特色题', 784, 152);
  ctx.fillText('    3.背第三单元第16课', 784, 186);
  ctx.fillText('英：读背核心词汇', 784, 232);
  ctx.fillText('十 三 班，加油冲刺！', 784, 276);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Authentic 2022级12班 Back Wall Chinese-Style Culture Board (IMG_6194!) */
export function createClass12BackBoardTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Wood frame border
  ctx.fillStyle = '#5a432c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f5f2e9';
  ctx.fillRect(14, 14, w - 28, h - 28);

  // Left circular emblem
  ctx.strokeStyle = '#336b58';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(165, 175, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#1f2937';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "KaiTi", "Microsoft YaHei", serif';
  ctx.fillText('我为创城做贡献', 165, 145);
  ctx.fillText('争做文明二高人', 165, 185);
  ctx.fillStyle = '#9b2c2c';
  ctx.font = 'bold 20px "Microsoft YaHei", sans-serif';
  ctx.fillText('2024届 高三(13)班', 165, 224);
  ctx.fillStyle = '#336b58';
  ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
  ctx.fillText('5班 · 13班 青春记忆', 165, 250);

  // Red label pills
  const drawPill = (x: number, y: number, label: string, lines: string[]) => {
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.roundRect(x, y, 104, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 52, y + 21);

    ctx.fillStyle = '#1f2937';
    ctx.font = '18px "KaiTi", "Microsoft YaHei", serif';
    lines.forEach((ln, i) => ctx.fillText(ln, x + 65, y + 58 + i * 26));
  };

  drawPill(380, 56, '班级理念', ['积跬步以至千里', '积小流以成江海']);
  drawPill(380, 196, '口  号', ['2024届', '永不言弃', '奋发图强', '共创辉煌']);
  drawPill(595, 56, '班  训', ['宁静致远', '厚积薄发']);
  drawPill(595, 196, '青春寄语', ['5班 · 13班', '携手同行', '前程似锦']);

  // Right bamboo circle illustration
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(855, 195, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3f6212';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(835, 315);
  ctx.lineTo(845, 70);
  ctx.moveTo(885, 315);
  ctx.lineTo(875, 100);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Green/Blue school rules poster (社会主义核心价值观 / 中小学生守则) */
export function createRulesPosterTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 20px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('社会主义核心价值观', w / 2, 38);
  ctx.fillStyle = '#991b1b';
  ctx.font = '15px "Microsoft YaHei", sans-serif';
  ctx.fillText('富强 民主 文明 和谐', w / 2, 66);
  ctx.fillText('自由 平等 公正 法治', w / 2, 88);
  ctx.fillText('爱国 敬业 诚信 友善', w / 2, 110);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
  ctx.fillText('中小学生守则', w / 2, 152);
  ctx.font = '13px "Microsoft YaHei", sans-serif';
  for (let i = 0; i < 8; i++) {
    ctx.fillText(`第${i + 1}条 文明守纪 · 勤奋好学`, w / 2, 184 + i * 20);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(
  title: string,
  subtitle = '',
  bg = '#8f1d1d',
  fg = '#fde68a',
  border = '#fbbf24'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = subtitle ? 260 : 180;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (subtitle) {
    ctx.font = 'bold 78px "Microsoft YaHei", sans-serif';
    ctx.fillText(title, canvas.width / 2, canvas.height * 0.40);
    ctx.font = 'bold 46px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fef3c7';
    ctx.fillText(subtitle, canvas.width / 2, canvas.height * 0.76);
  } else {
    ctx.font = 'bold 64px "Microsoft YaHei", sans-serif';
    ctx.fillText(title, canvas.width / 2, canvas.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameTagSprite(text: string, subText = '', accent = '#38bdf8'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = subText ? 128 : 88;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 10, canvas.width - 24, canvas.height - 20, 22);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  // Auto-shrink font so long Chinese titles NEVER overflow the pill border
  const maxTextW = canvas.width - 68;
  let titlePx = 34;
  ctx.font = `bold ${titlePx}px "Microsoft YaHei", sans-serif`;
  while (titlePx > 18 && ctx.measureText(text).width > maxTextW) {
    titlePx -= 2;
    ctx.font = `bold ${titlePx}px "Microsoft YaHei", sans-serif`;
  }
  ctx.fillText(text, canvas.width / 2, subText ? 46 : canvas.height / 2 + 2);
  if (subText) {
    ctx.fillStyle = '#bae6fd';
    let subPx = 22;
    ctx.font = `bold ${subPx}px "Microsoft YaHei", sans-serif`;
    while (subPx > 14 && ctx.measureText(subText).width > maxTextW) {
      subPx -= 2;
      ctx.font = `bold ${subPx}px "Microsoft YaHei", sans-serif`;
    }
    ctx.fillText(subText, canvas.width / 2, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.8, subText ? 0.56 : 0.42, 1);
  sprite.renderOrder = 10;
  return sprite;
}
