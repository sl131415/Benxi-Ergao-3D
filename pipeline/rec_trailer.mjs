#!/usr/bin/env node
// v0.15 预告片录制：Playwright(Edge 无头) 逐帧截取 9 段电影运镜 → ffmpeg(libx264) → 720p/1080p 30fps MP4
// 用法：
//   FFMPEG_PATH=<带 libx264 的 ffmpeg> node pipeline/rec_trailer.mjs [--width 1280 --height 720 --fps 30 --seconds 48 --out <mp4>] [--preview <目录>]
// 不写死任何本机 ffmpeg/浏览器绝对路径；ffmpeg 只从 process.env.FFMPEG_PATH 或 PATH 上的 ffmpeg 取。
// 输出默认 <仓库>/forge_runs/trailer/benxi_ergao_trailer.mp4（forge_runs 已被 .gitignore 忽略，成片是本地产物不入库）。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE_PATH = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
const argv = process.argv.slice(2);
let width = 1280;
let height = 720;
let fps = 30;
let seconds = 48;
let outPath = path.join(ROOT, 'forge_runs', 'trailer', 'benxi_ergao_trailer.mp4');
let url = 'http://127.0.0.1:3880/';
let previewDir = '';
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--width') width = Number(argv[++i]);
  else if (argv[i] === '--height') height = Number(argv[++i]);
  else if (argv[i] === '--fps') fps = Number(argv[++i]);
  else if (argv[i] === '--seconds') seconds = Number(argv[++i]);
  else if (argv[i] === '--out') outPath = path.resolve(argv[++i]);
  else if (argv[i] === '--url') url = argv[++i];
  else if (argv[i] === '--preview') previewDir = path.resolve(argv[++i]);
}
if (![width, height, fps, seconds].every((n) => Number.isFinite(n) && n > 0) || width % 2 || height % 2) {
  console.error('参数错误：width/height 必须为偶数，fps/seconds 必须 > 0');
  process.exit(2);
}
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

// —— 主校区局部坐标 (u,v) → 世界 (x,z)（与 web/src/types.ts localToWorld 同一套 CampusFrame 常量）——
const FR = { ox: -93.73, oz: -10.99, c: 0.74949, s: 0.66201 };
const l2w = (u, v) => [FR.ox + u * FR.c + v * FR.s, FR.oz - u * FR.s + v * FR.c];
const worldTriple = ([u, v, y]) => { const [x, z] = l2w(u, v); return [x, y, z]; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/**
 * 9 段运镜（秒）。local=校园局部坐标；world=世界坐标；car=相对辽E车体（back 车尾后 / side 车右 / h 高度 / ahead 注视前方）
 * 总时长按默认 48s 排：6.0 + 5.0 + 5.0 + 5.5 + 4.5 + 5.5 + 5.5 + 4.5 + 6.5 = 48.0
 * 时间轴会按 --seconds 等比缩放。
 */
const TOTAL = 48;
const SCENES = [
  {
    id: 'campus', dur: 6.0, preset: 'aerial_campus', title: '本溪 · 太子城', sub: '一座会呼吸的 3D 校园',
    kind: 'local',
    // 高机位缓推：全程在周边高层屋顶之上（低机位会穿进 Overture 橙屋顶）
    camA: [60, 144, 136], camB: [70, 120, 112], lookA: [66, 56, 4], lookB: [72, 60, 10],
  },
  {
    id: 'gym', dur: 5.0, preset: 'b2_gym', title: '地下篮球馆', sub: '负二层 · 灯亮着，场子也在',
    kind: 'local',
    camA: [46.5, 90.5, -5.0], camB: [64, 100.5, -5.45], lookA: [80, 100, -5.8], lookB: [75, 106, -5.45],
  },
  {
    id: 'street_aerial', dur: 5.0, preset: 'cine_aerial', title: '峪溪街 · 商业街', sub: '放学后的烟火气',
    kind: 'local',
    camA: [126, 96, 46], camB: [138, 107, 13.5], lookA: [158, 121, 2.4], lookB: [155.5, 116, 2.6],
  },
  {
    id: 'chase', dur: 5.5, preset: 'cine_chase', title: '辽E · 出发', sub: '奶白薄荷青的微型纯电',
    kind: 'car',
    offA: { back: 5.6, side: 0.65, h: 1.72, ahead: 8, lookSide: 0.0, lookH: 0.82 },
    offB: { back: 4.1, side: 1.15, h: 1.40, ahead: 9, lookSide: 0.1, lookH: 0.78 },
  },
  {
    id: 'sunset', dur: 4.5, preset: 'cine_sunset', title: '17:12 的晚霞', sub: '遮阳棚、红灯笼和刚出炉的晚饭',
    kind: 'local',
    camA: [151.2, 133.2, 1.48], camB: [155.0, 128.7, 2.05], lookA: [157.6, 125.4, 2.42], lookB: [159.6, 119.2, 3.0],
  },
  {
    id: 'plaza', dur: 5.5, preset: 'maple_plaza', title: '枫叶广场', sub: '花岗岩拼花 · 绿篱花坛 · 红枫与喷泉',
    kind: 'world',
    camA: [-376, 8.5, 348], camB: [-484, 15.5, 360], lookA: [-430, -8.0, 388], lookB: [-430, -9.0, 394],
  },
  {
    id: 'bridge', dur: 5.5, preset: 'dayu_road_bridge', title: '峪溪桥', sub: '跨过太子河，去大峪',
    kind: 'world',
    camA: [158, 38, 132], camB: [336, 17, 312], lookA: [340, -8, 306], lookB: [472, -8, 406],
  },
  {
    id: 'front', dur: 4.5, preset: 'cine_front', title: '辽E · 城市漫游', sub: '步行 · 骑行 · 飞行，想去哪就去哪',
    kind: 'car',
    offA: { back: -6.4, side: 0.9, h: 1.0, ahead: 0, lookSide: 0.05, lookH: 0.72 },
    offB: { back: 1.0, side: 5.6, h: 1.55, ahead: 0, lookSide: 0.0, lookH: 0.76 },
  },
  {
    id: 'finale', dur: 6.5, preset: 'aerial_campus', title: '本溪二高 · 太子城', sub: 'v0.15.0 · 清穿帮 · 实景合龙 · 手机可玩',
    kind: 'local',
    camA: [64, 132, 106], camB: [50, 236, 146], lookA: [68, 60, 10], lookB: [62, 54, 6],
  },
];
const sumDur = SCENES.reduce((a, s) => a + s.dur, 0);
const timeScale = seconds / sumDur;
function sceneAt(t) {
  let acc = 0;
  for (const sc of SCENES) {
    const d = sc.dur * timeScale;
    if (t < acc + d || sc === SCENES[SCENES.length - 1]) {
      return { sc, u: clamp((t - acc) / d, 0, 1), localT: (t - acc), dur: d };
    }
    acc += d;
  }
  return { sc: SCENES[SCENES.length - 1], u: 1, localT: 0, dur: 1 };
}
/** 汽车机位：相对车体（back/side/h；ahead/lookSide/lookH）→ 世界 pos/look；heading 与 cineLiaoECarView 同口径 */
function carView(car, off) {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
  const [bx, gy, bz] = car.pos;
  return {
    pos: [bx - fx * off.back + rx * off.side, gy + off.h, bz - fz * off.back + rz * off.side],
    look: [bx + fx * off.ahead + rx * off.lookSide, gy + off.lookH, bz + fz * off.ahead + rz * off.lookSide],
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// —— ffmpeg 能力探测（本地极简版只有 mjpeg；带 libx264 的完整版优先 H.264）——
let vcodecArgs = [];
let usingCodec = '';
if (!previewDir) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  if (r.error) { console.error('找不到 ffmpeg：请设置 FFMPEG_PATH（需要含 libx264 的完整构建）或把 ffmpeg 加到 PATH。', r.error.message); process.exit(3); }
  const enc = `${r.stdout || ''}\n${r.stderr || ''}`;
  if (/\blibx264\b/.test(enc)) { usingCodec = 'libx264'; vcodecArgs = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p']; }
  else if (/\bmpeg4\b/.test(enc)) { usingCodec = 'mpeg4'; vcodecArgs = ['-c:v', 'mpeg4', '-q:v', '4', '-pix_fmt', 'yuv420p']; }
  else { usingCodec = 'mjpeg'; vcodecArgs = ['-c:v', 'mjpeg', '-q:v', '3', '-pix_fmt', 'yuvj420p']; console.warn('[warn] 当前 ffmpeg 无 libx264/mpeg4，降级为 MJPEG-in-MP4（建议用完整 ffmpeg 重跑）。'); }
  console.log(`ffmpeg: ${FFMPEG}\nencoder: ${usingCodec}  target: ${width}x${height}@${fps}  ${seconds}s -> ${outPath}`);
} else {
  console.log(`trailer preview -> ${previewDir}  target ${width}x${height}@${fps} ${seconds}s`);
}

if (!previewDir) fs.mkdirSync(path.dirname(outPath), { recursive: true });
else fs.mkdirSync(previewDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: EDGE_PATH,
  headless: true,
  args: ['--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', `--window-size=${width},${height}`, '--use-gl=angle', '--use-angle=d3d11'],
});
let ff = null;
let ffClosed = null;
let ffErr = '';
let exitCode = 0;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.ready), undefined, { timeout: 180000 });
  await page.waitForFunction(() => Boolean(window.__BENXI_DEBUG__?.vrmReady && (window.__BENXI_DEBUG__?.landmarksLoaded?.length || 0) >= 2), undefined, { timeout: 20000 }).catch(() => {});
  await sleep(1200);
  await page.evaluate(() => {
    window.__BENXI_DEBUG__.setHudVisible(false);
    const st = document.createElement('style');
    st.textContent = '#trailer-cap{position:fixed;left:5.4vw;bottom:9vh;z-index:2147483647;pointer-events:none;color:#fff;font-family:"Microsoft YaHei","PingFang SC",sans-serif;text-shadow:0 2px 14px rgba(0,0,0,.85),0 0 3px rgba(0,0,0,.8);opacity:0;will-change:opacity}'
      + '#trailer-cap:before{content:"";display:block;width:44px;height:3px;border-radius:2px;background:#7dd3fc;margin-bottom:10px;box-shadow:0 0 12px rgba(125,211,252,.8)}'
      + '#trailer-cap b{display:block;font-size:clamp(22px,2.9vw,42px);font-weight:800;letter-spacing:.14em;line-height:1.15}'
      + '#trailer-cap span{display:block;margin-top:7px;font-size:clamp(11px,1.15vw,17px);letter-spacing:.12em;opacity:.92;font-weight:500}'
      + '#trailer-vig{position:fixed;inset:0;z-index:2147483646;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 58%,rgba(4,10,20,.34) 100%)}';
    document.head.appendChild(st);
    const vig = document.createElement('div'); vig.id = 'trailer-vig'; document.body.appendChild(vig);
    const cap = document.createElement('div'); cap.id = 'trailer-cap'; cap.innerHTML = '<b></b><span></span>'; document.body.appendChild(cap);
  });

  const previewFrameIdx = new Map();
  if (previewDir) {
    SCENES.forEach((sc, i) => previewFrameIdx.set(i, 0));
  }

  if (!previewDir) {
    ff = spawn(FFMPEG, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', '-',
      ...vcodecArgs, '-r', String(fps), '-movflags', '+faststart',
      '-metadata', 'title=Benxi Ergao 3D - v0.15.0 Trailer',
      outPath,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    ff.stderr.on('data', (d) => { ffErr += d.toString(); if (ffErr.length > 6000) ffErr = ffErr.slice(-3000); });
    ffClosed = new Promise((resolve) => ff.on('close', (code) => resolve(code)));
  }

  const frameCount = previewDir ? 0 : Math.round(seconds * fps);
  let currentScene = -1;
  let car = null;
  async function frameAt(t, frameIndex) {
    const { sc, u, localT, dur } = sceneAt(t);
    const si = SCENES.indexOf(sc);
    if (si !== currentScene) {
      currentScene = si;
      const init = await page.evaluate((preset) => {
        const d = window.__BENXI_DEBUG__;
        d.setPreset(preset);
        return d.getCam();
      }, sc.preset);
      if (sc.kind === 'car') {
        if (!init.car) throw new Error(`预告片机位 ${sc.id} 需要辽E 车体，但 getCam().car 为空`);
        car = init.car;
      }
    }
    const e = ease(u);
    let pos, look;
    if (sc.kind === 'car') {
      const g = carView(car, sc.offA);
      const h = carView(car, sc.offB);
      pos = lerp3(g.pos, h.pos, e); look = lerp3(g.look, h.look, e);
    } else if (sc.kind === 'local') {
      pos = worldTriple(lerp3(sc.camA, sc.camB, e)); look = worldTriple(lerp3(sc.lookA, sc.lookB, e));
    } else {
      pos = lerp3(sc.camA, sc.camB, e); look = lerp3(sc.lookA, sc.lookB, e);
    }
    const capIn = clamp(localT / 0.5, 0, 1), capOut = clamp((dur - localT) / 0.55, 0, 1);
    const capOpacity = Math.min(capIn, capOut, 1) * 0.96;
    await page.evaluate(({ pos, look, title, sub, capOpacity }) => {
      const d = window.__BENXI_DEBUG__;
      d.setCineCamera(pos, look);
      const cap = document.getElementById('trailer-cap');
      if (cap) {
        const b = cap.querySelector('b'), s = cap.querySelector('span');
        if (b && b.textContent !== title) b.textContent = title;
        if (s && s.textContent !== sub) s.textContent = sub;
        cap.style.opacity = String(capOpacity);
      }
    }, { pos, look, title: sc.title, sub: sc.sub, capOpacity });
    await sleep(12);
    const buf = await page.screenshot({ type: 'jpeg', quality: 88, animations: 'allow' });
    if (previewDir) {
      const key = previewFrameIdx.get(si);
      const file = path.join(previewDir, `${String(si + 1).padStart(2, '0')}_${sc.id}_${key}.jpg`);
      fs.writeFileSync(file, buf);
      console.log('preview', file, buf.length);
      previewFrameIdx.set(si, key + 1);
    } else {
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    }
  }

  if (previewDir) {
    // 每段抽 3 帧（首/中/末附近）检查运镜与构图，不做完整编码
    for (let si = 0; si < SCENES.length; si++) {
      let acc = 0;
      for (let k = 0; k < si; k++) acc += SCENES[k].dur * timeScale;
      const d = SCENES[si].dur * timeScale;
      previewFrameIdx.set(si, 0);
      for (const frac of [0.06, 0.5, 0.94]) {
        currentScene = -1; // 重新执行 preset，模拟真实连续录制时每段只初始化一次
        await frameAt(acc + d * frac, 0);
      }
    }
  } else {
    const t0 = Date.now();
    for (let i = 0; i < frameCount; i++) {
      await frameAt(i / fps, i);
      if (i > 0 && i % (fps * 5) === 0) {
        const el = (Date.now() - t0) / 1000;
        console.log(`progress ${i}/${frameCount} frames  ${(i / fps).toFixed(1)}s  elapsed ${el.toFixed(0)}s  (${(i / el).toFixed(1)} fps capture)`);
      }
    }
    ff.stdin.end();
    const code = await ffClosed;
    if (code !== 0) throw new Error(`ffmpeg exit ${code}: ${ffErr.slice(-800)}`);
  }
  const st = await page.evaluate(() => window.__BENXI_DEBUG__.getStats());
  if (errors.length || (st.errors || []).length) console.warn('browser errors:', errors.slice(0, 3), (st.errors || []).slice(0, 3));
  if (previewDir) {
    console.log('preview complete');
  } else {
    const size = fs.statSync(outPath).size;
    console.log(`DONE ${outPath}  ${(size / 1048576).toFixed(2)} MB  ${frameCount} frames  ${seconds}s @ ${fps}fps  ${width}x${height}  codec=${usingCodec}`);
  }
} catch (e) {
  console.error('TRAILER FAILED:', e && e.stack ? e.stack : e);
  exitCode = 1;
  if (ff) { try { ff.stdin.destroy(); } catch { /* ignore */ } }
} finally {
  try { await Promise.race([browser.close(), sleep(4000)]); } catch { /* ignore */ }
}
process.exit(exitCode);
