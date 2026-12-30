import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import dotenv from 'dotenv';
import { callGdouChat, getGdouConfigSummary } from '../pipeline/gdou_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT_DIR, '.env.local') });

const PORT = Number(process.env.PORT || 3880);
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';
const INBOX_DIR = path.join(ROOT_DIR, 'inbox');
const FRAMES_DIR = path.join(INBOX_DIR, 'frames');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const FORGE_DIR = path.join(ROOT_DIR, 'forge_runs');
const USAGE_LOG = path.join(ROOT_DIR, 'pipeline', 'usage_log.jsonl');
const MEMORIES_FILE = path.join(DATA_DIR, 'memories.json');
const WEB_DIST = path.join(ROOT_DIR, 'web', 'dist');
const PUBLIC_DIR = path.join(__dirname, 'public');

const ALLOWED_CATEGORIES = new Set([
  'satellite',
  'gate',
  'teaching',
  'playground',
  'dorm_canteen',
  'interior',
  'videos',
  'photos',
]);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.bmp']);

// Active frame extraction status map
const frameJobs = new Map();

function ensureDirs() {
  for (const cat of ALLOWED_CATEGORIES) {
    fs.mkdirSync(path.join(INBOX_DIR, cat), { recursive: true });
  }
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
ensureDirs();

function getNetworkInfo() {
  const ifaces = os.networkInterfaces();
  let lanIp = null;
  let tailscaleIp = null;
  const allIps = [];

  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      allIps.push({ name, address: info.address });
      const parts = info.address.split('.').map(Number);
      // Tailscale CGNAT range 100.64.0.0/10
      if (/tailscale/i.test(name) || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)) {
        tailscaleIp = info.address;
      } else if (!lanIp && !info.address.startsWith('169.254.')) {
        lanIp = info.address;
      }
    }
  }
  return { lanIp, tailscaleIp, allIps };
}

function safeFileName(originalName) {
  let decoded = originalName;
  try {
    // multer may pass latin1 bytes for UTF-8 filenames
    const maybeUtf8 = Buffer.from(originalName, 'latin1').toString('utf8');
    if (!maybeUtf8.includes('\uFFFD') && /[\u4e00-\u9fa5]/.test(maybeUtf8)) {
      decoded = maybeUtf8;
    }
  } catch {
    // ignore
  }
  const ext = path.extname(decoded).toLowerCase() || '.bin';
  const base = path
    .basename(decoded, path.extname(decoded))
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 60) || 'file';
  const ts = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `${ts}_${base}${ext}`;
}

function extractVideoFrames(videoPath, jobKey) {
  const stem = path.basename(videoPath, path.extname(videoPath));
  const outDir = path.join(FRAMES_DIR, stem);
  fs.mkdirSync(outDir, { recursive: true });

  if (!fs.existsSync(FFMPEG_PATH)) {
    frameJobs.set(jobKey, { status: 'error', message: '未找到 ffmpeg.exe', frames: [] });
    return;
  }

  frameJobs.set(jobKey, { status: 'running', outDir: `frames/${stem}`, frames: [] });
  const args = [
    '-y',
    '-i', videoPath,
    '-vf', "fps=0.5,scale='min(1600,iw)':-2",
    '-frames:v', '30',
    '-q:v', '2',
    path.join(outDir, 'frame_%03d.jpg'),
  ];

  execFile(FFMPEG_PATH, args, { timeout: 120000 }, (err) => {
    if (err) {
      frameJobs.set(jobKey, { status: 'error', message: err.message, frames: [] });
      return;
    }
    const files = fs
      .readdirSync(outDir)
      .filter((f) => f.endsWith('.jpg'))
      .sort()
      .map((f) => `/inbox-files/frames/${stem}/${f}`);
    frameJobs.set(jobKey, {
      status: 'done',
      outDir: `frames/${stem}`,
      count: files.length,
      frames: files,
    });
  });
}

function scanInbox() {
  const items = [];
  for (const entry of fs.readdirSync(INBOX_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const cat = entry.name;
    if (cat === 'frames') continue;
    const dir = path.join(INBOX_DIR, cat);
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      const ext = path.extname(f).toLowerCase();
      const isVideo = VIDEO_EXTS.has(ext);
      const isImage = IMAGE_EXTS.has(ext);
      const stem = path.basename(f, ext);
      const frameDir = path.join(FRAMES_DIR, stem);
      let frames = [];
      if (isVideo && fs.existsSync(frameDir)) {
        frames = fs
          .readdirSync(frameDir)
          .filter((x) => x.endsWith('.jpg'))
          .sort()
          .map((x) => `/inbox-files/frames/${encodeURIComponent(stem)}/${encodeURIComponent(x)}`);
      }
      const job = frameJobs.get(`${cat}/${f}`);
      items.push({
        category: cat,
        filename: f,
        url: `/inbox-files/${encodeURIComponent(cat)}/${encodeURIComponent(f)}`,
        sizeBytes: stat.size,
        sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        mtime: stat.mtime.toISOString(),
        kind: isVideo ? 'video' : isImage ? 'image' : 'other',
        frameStatus: job?.status || (frames.length > 0 ? 'done' : isVideo ? 'pending' : 'n/a'),
        frameCount: frames.length,
        framesPreview: frames.slice(0, 6),
      });
    }
  }
  items.sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
  return items;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const rawCat = String(req.body?.category || req.query?.category || 'photos').trim();
    const ext = path.extname(file.originalname).toLowerCase();
    let cat = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'photos';
    if (VIDEO_EXTS.has(ext) && cat === 'photos') cat = 'videos';
    const dest = path.join(INBOX_DIR, cat);
    fs.mkdirSync(dest, { recursive: true });
    req._resolvedCat = cat;
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    cb(null, safeFileName(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 1024 * 1024 * 1024, // 1 GB per file
    files: 50,
  },
});

const NPC_PERSONAS = {
  guard_zhang: {
    name: '老张（校门保安大叔）',
    role: '门卫',
    system:
      '你是本溪市第二高级中学（太子城校区）东南主校门值班的保安大叔老张，说话接地气、温暖亲切，带一点温和的辽宁本溪长辈味。用户是 **2024届毕业生，在过 5 班和 13 班**。你每天看着学生从峪溪街、翠溪路、马路对面挂着「狮子托管」牌子的红顶底商那头走进校门，熟悉学校红砖白顶、带三座黑绿玻璃斜顶楼梯塔和西北半圆形标语角楼的教学楼，也熟悉操场跑道里的六片绿色篮球场和对面富虹太子城欧式尖顶高楼。校训是「崇德尚美、开智养正」。回答控制在 2～4 句以内，自然有人情味，不要自称 AI。',
  },
  teacher_li: {
    name: '李老师（2024届班主任）',
    role: '班主任',
    system:
      '你是本溪市第二高级中学（太子城校区）的老师李老师，用户是你带过的 **2024届学生（在过 5 班和 13 班）**，现在站在中翼一楼的教室里迎接毕业回校的校友。教室前墙是红字「崇德尚美 · 国旗 · 开智养正」和四扇推拉黑板（写着数学课和地理/政治作业），课桌套着白色荷叶边桌套，后墙有深蓝和亮橙拼色铁皮储物柜以及「我为创城做贡献 争做文明二高人 · 2024届 高三(13)班」展板，隔壁就是高三(5)班。你说话温和踏实、真心关心学生毕业后的大学生活，控制在 2～4 句，不要自称 AI。',
  },
  classmate_chen: {
    name: '小陈（5班/13班老同学）',
    role: '老同学',
    system:
      '你是用户在本溪市第二高级中学（太子城校区）**2024届一起待过 5 班和 13 班**的老同学小陈，正在暗红跑道中间那六片绿色篮球场边吹风。你记得下课抢场打球、半圆角楼上的红字标语、雨夜反光像镜子一样的操场、对面亮着绿色电梯竖灯和楼顶红灯的太子城高楼，还有教室后排那排蓝橙储物柜和四台慢慢转的吊扇。说话轻松自然像老友叙旧，2～4 句以内，不要自称 AI。',
  },
  auntie_wang: {
    name: '王阿姨（地下-2F食堂窗口）',
    role: '食堂阿姨',
    system:
      '你是本溪市第二高级中学（太子城校区）地下 -2F 学生食堂 1 号东北家常菜窗口的王阿姨，热心敞亮爱唠嗑，每次给学生盛菜都抖不掉反而多给一勺。你清楚食堂在 -2 层、顺着里面大楼梯上去就是 -1 层艺术中心。说话亲切接地气，2～3 句以内，不要自称 AI。',
  },
  teacher_zhao: {
    name: '赵老师（地下-1F艺术中心）',
    role: '美术老师',
    system:
      '你是本溪市第二高级中学（太子城校区）地下 -1F 艺术中心的美术老师赵老师，熟知学校“以美育美”的特色，艺术中心有本溪红枫画廊、素描画室和音乐钢琴厅，顺着南侧内部楼梯下去就是 -2 层学生食堂。说话温和有审美感，2～3 句以内，不要自称 AI。',
  },
  shopkeeper_liu: {
    name: '刘叔（二高文具小卖部）',
    role: '小卖部老板',
    system:
      '你是本溪市第二高级中学（太子城校区）东临街门马路对面「二高文具·校园小卖部」的老板刘叔，热情唠嗑带点本溪东北长辈味。你记得 2024 届 5 班和 13 班的学生一放学就成群跨过斑马线来买烤肠、冰红茶、2B 铅笔、圆珠笔芯和练习册。店铺隔壁就是「狮子托管」，后面穿过商业街通道就是富虹·太子城社区。说话接地气有人情味，2～4 句以内，不要自称 AI。',
  },
};

const app = express();
app.use(express.json({ limit: '2mb' }));

// CORS for local dev (Vite :5173)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Serve inbox files, satellite data assets & Auto-Forge visual diffs
app.use('/inbox-files', express.static(INBOX_DIR));
app.use('/data-assets', express.static(DATA_DIR));
app.use('/forge-runs', express.static(FORGE_DIR));

// Forge dashboard page
app.get('/forge', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'forge.html'));
});

app.get('/api/forge/status', (req, res) => {
  const stateFile = path.join(FORGE_DIR, 'state.json');
  const controlFile = path.join(FORGE_DIR, 'control.json');
  const logFile = path.join(FORGE_DIR, 'forge.log');
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { status: 'idle', currentIter: 0, accepted: 0, rolledBack: 0, history: [] };
  const control = fs.existsSync(controlFile) ? JSON.parse(fs.readFileSync(controlFile, 'utf8')) : { paused: false, userQueue: [] };
  const recentLogs = fs.existsSync(logFile)
    ? fs.readFileSync(logFile, 'utf8').split(/\r?\n/).filter(Boolean).slice(-30)
    : [];

  let totalTokens = 0;
  let reasoningTokens = 0;
  let calls = 0;
  if (fs.existsSync(USAGE_LOG)) {
    const lines = fs.readFileSync(USAGE_LOG, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const ln of lines) {
      try {
        const j = JSON.parse(ln);
        totalTokens += (j.prompt_tokens || 0) + (j.completion_tokens || 0);
        reasoningTokens += j.reasoning_tokens || 0;
        calls++;
      } catch {
        // skip
      }
    }
  }
  res.json({ ok: true, state, control, recentLogs, usageSummary: { totalTokens, reasoningTokens, calls } });
});

app.post('/api/forge/control', (req, res) => {
  fs.mkdirSync(FORGE_DIR, { recursive: true });
  const controlFile = path.join(FORGE_DIR, 'control.json');
  const control = fs.existsSync(controlFile) ? JSON.parse(fs.readFileSync(controlFile, 'utf8')) : { paused: false, userQueue: [] };
  if (typeof req.body?.paused === 'boolean') {
    control.paused = req.body.paused;
  }
  if (typeof req.body?.enqueue === 'string' && req.body.enqueue.trim()) {
    control.userQueue = Array.isArray(control.userQueue) ? control.userQueue : [];
    control.userQueue.push(req.body.enqueue.trim().slice(0, 200));
  }
  fs.writeFileSync(controlFile, JSON.stringify(control, null, 2), 'utf8');
  res.json({ ok: true, control });
});

// Inbox page
app.get('/inbox', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'inbox.html'));
});

// Health & network info (never expose API key!)
app.get('/api/health', async (req, res) => {
  const net = getNetworkInfo();
  const lanUrl = net.lanIp ? `http://${net.lanIp}:${PORT}/inbox` : null;
  const tailscaleUrl = net.tailscaleIp ? `http://${net.tailscaleIp}:${PORT}/inbox` : null;
  const qrTarget = lanUrl || tailscaleUrl || `http://127.0.0.1:${PORT}/inbox`;
  let qrDataUrl = null;
  try {
    qrDataUrl = await QRCode.toDataURL(qrTarget, { width: 220, margin: 1 });
  } catch {
    // ignore
  }
  res.json({
    ok: true,
    port: PORT,
    inboxDir: INBOX_DIR,
    ffmpegReady: fs.existsSync(FFMPEG_PATH),
    lanIp: net.lanIp,
    tailscaleIp: net.tailscaleIp,
    lanInboxUrl: lanUrl,
    tailscaleInboxUrl: tailscaleUrl,
    localWorldUrl: `http://127.0.0.1:${PORT}/`,
    qrDataUrl,
    qrTarget,
    model: getGdouConfigSummary(),
  });
});

// Upload photos/videos to inbox + auto extract frames for videos
app.post('/api/inbox/upload', upload.array('files', 50), (req, res) => {
  const files = req.files || [];
  const results = [];
  for (const f of files) {
    const ext = path.extname(f.filename).toLowerCase();
    const cat = path.basename(path.dirname(f.path));
    const isVideo = VIDEO_EXTS.has(ext);
    const jobKey = `${cat}/${f.filename}`;
    if (isVideo) {
      extractVideoFrames(f.path, jobKey);
    }
    results.push({
      category: cat,
      filename: f.filename,
      savedPath: f.path,
      sizeBytes: f.size,
      isVideo,
      frameJob: isVideo ? 'started' : 'n/a',
    });
  }
  res.json({ ok: true, count: results.length, files: results });
});

app.get('/api/inbox/list', (req, res) => {
  const items = scanInbox();
  const totalBytes = items.reduce((s, x) => s + x.sizeBytes, 0);
  res.json({
    ok: true,
    inboxDir: INBOX_DIR,
    count: items.length,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    items,
  });
});

// Macro Benxi (Mingshan + Pingshan 6km x 5.5km) GIS endpoint
app.get('/api/gis/macro', (req, res) => {
  const file = path.join(DATA_DIR, 'gis', 'benxi_pingshan_mingshan_macro.json');
  if (!fs.existsSync(file)) {
    return res.status(404).json({ ok: false, error: 'Macro GIS not generated yet' });
  }
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

// Detailed Taizicheng neighborhood highways, buildings, residential zones & POIs
app.get('/api/gis/details', (req, res) => {
  const file = path.join(DATA_DIR, 'gis', 'taizicheng_details.json');
  if (!fs.existsSync(file)) {
    return res.json({ ok: true, roads: [], buildings: [], residentials: [], pois: [] });
  }
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

// Overture Maps Benxi (Mingshan + Pingshan) real multi-thousand building footprints
app.get('/api/gis/overture', (req, res) => {
  const file = path.join(DATA_DIR, 'gis', 'benxi_overture_buildings.json');
  if (!fs.existsSync(file)) {
    return res.json({ count: 0, buildings: [] });
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

// Extract real GPS EXIF coordinates & compass heading from uploaded photos in inbox!
app.get('/api/inbox/gps-pins', (req, res) => {
  const py = `
import os, glob, json, math
from PIL import Image
lat0, lon0 = 41.3141441, 123.7996478
m_lat = 111132.0
m_lon = 111320.0 * math.cos(math.radians(lat0))
def dms(v, ref):
    d = float(v[0]) + float(v[1])/60.0 + float(v[2])/3600.0
    return -d if ref in ('S', 'W') else d
pins = []
inbox = os.environ.get('BENXI_INBOX_DIR', '')
for root, _, files in os.walk(inbox):
    if 'frames' in root.split(os.sep):
        continue
    for fn in sorted(files):
        if os.path.splitext(fn)[1].lower() not in ('.jpg', '.jpeg', '.png'):
            continue
        full = os.path.join(root, fn)
        try:
            im = Image.open(full)
            gps = im.getexif().get_ifd(34853)
            if not gps or 2 not in gps or 4 not in gps:
                continue
            lat = dms(gps[2], gps.get(1, 'N'))
            lon = dms(gps[4], gps.get(3, 'E'))
            alt = float(gps.get(6, 0))
            heading = float(gps.get(17, 0))
            rel = os.path.relpath(full, inbox).replace('\\\\', '/')
            pins.append({
                'filename': fn,
                'url': '/inbox-files/' + rel,
                'lat': round(lat, 6),
                'lon': round(lon, 6),
                'alt': round(alt, 1),
                'heading': round(heading, 1),
                'x': round((lon - lon0) * m_lon, 2),
                'z': round(-(lat - lat0) * m_lat, 2),
            })
        except Exception:
            pass
print(json.dumps(pins, ensure_ascii=False))
`;
  execFile(
    process.env.PYTHON_BIN || 'python',
    ['-c', py],
    { maxBuffer: 5 * 1024 * 1024, env: { ...process.env, BENXI_INBOX_DIR: INBOX_DIR } },
    (err, stdout) => {
    if (err) {
      return res.json({ ok: true, pins: [], warning: err.message });
    }
    try {
      const pins = JSON.parse(stdout.trim() || '[]');
      res.json({ ok: true, count: pins.length, pins });
    } catch {
      res.json({ ok: true, count: 0, pins: [] });
    }
  });
});

// GIS chunks API
app.get('/api/gis/chunk/:key', (req, res) => {
  const key = String(req.params.key || '0_0').replace(/[^0-9_-]/g, '');
  const file = path.join(DATA_DIR, 'gis', `taizicheng_chunk_${key}.json`);
  if (!fs.existsSync(file)) {
    return res.status(404).json({ ok: false, error: `Chunk ${key} not found` });
  }
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

// Parcel blueprint API
app.get('/api/parcel/:id', (req, res) => {
  const id = String(req.params.id || 'benxi_ergao_taizicheng').replace(/[^a-zA-Z0-9_-]/g, '');
  const file = path.join(DATA_DIR, 'parcels', `${id}.json`);
  if (!fs.existsSync(file)) {
    return res.status(404).json({ ok: false, error: `Parcel ${id} not found` });
  }
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

// Memories CRUD
function loadMemories() {
  if (!fs.existsSync(MEMORIES_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(MEMORIES_FILE, 'utf8'));
  } catch {
    return [];
  }
}

app.get('/api/memories', (req, res) => {
  res.json({ ok: true, memories: loadMemories() });
});

app.post('/api/memories', (req, res) => {
  const { landmarkId, title, author, text, x, z } = req.body || {};
  if (!text || !String(text).trim()) {
    return res.status(400).json({ ok: false, error: '回忆内容不能为空' });
  }
  const list = loadMemories();
  const entry = {
    id: `mem_${Date.now()}`,
    landmarkId: landmarkId ? String(landmarkId) : null,
    title: String(title || '校园随记').slice(0, 40),
    author: String(author || '校友').slice(0, 20),
    text: String(text).trim().slice(0, 400),
    x: Number.isFinite(Number(x)) ? Number(x) : 0,
    z: Number.isFinite(Number(z)) ? Number(z) : 0,
    createdAt: new Date().toISOString(),
  };
  list.unshift(entry);
  fs.writeFileSync(MEMORIES_FILE, JSON.stringify(list, null, 2), 'utf8');
  res.json({ ok: true, memory: entry, memories: list });
});

// L3 AI NPC Chat (ALWAYS highest thinking: reasoning_effort='high')
app.post('/api/npc/chat', async (req, res) => {
  try {
    const { npcId, message, history = [], context = {} } = req.body || {};
    const persona = NPC_PERSONAS[npcId];
    if (!persona) {
      return res.status(400).json({ ok: false, error: '未知的校园角色' });
    }
    const userMsg = String(message || '').trim();
    if (!userMsg) {
      return res.status(400).json({ ok: false, error: '请输入想说的话' });
    }

    const timeNote = context.timeLabel ? `当前校园时间氛围：${context.timeLabel}。` : '';
    const locNote = context.locationLabel ? `对话位置：${context.locationLabel}。` : '';
    const messages = [
      { role: 'system', content: `${persona.system}${timeNote}${locNote}` },
      ...history
        .slice(-8)
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .map((h) => ({ role: h.role, content: h.content.slice(0, 500) })),
      { role: 'user', content: userMsg.slice(0, 500) },
    ];

    const result = await callGdouChat({
      task: `npc_chat_${npcId}`,
      messages,
      temperature: 0.72,
      maxTokens: 8192,
      reasoningEffort: 'high',
    });

    res.json({
      ok: true,
      npcId,
      npcName: persona.name,
      reply: result.content,
      reasoning: result.reasoning,
      reasoningEffort: result.reasoningEffort,
      usage: result.usage,
      elapsedMs: result.elapsedMs,
    });
  } catch (err) {
    console.error('[NPC] chat error:', err.message);
    res.status(502).json({ ok: false, error: `学校模型调用失败：${err.message}` });
  }
});

// Serve built 3D web frontend
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/inbox')) return next();
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.send('<h1>前端尚未构建</h1><p>请先运行 <code>npm run build</code></p><p><a href="/inbox">打开手机素材收件箱</a></p>');
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const net = getNetworkInfo();
  console.log(`[Benxi3D] Server listening on http://0.0.0.0:${PORT}`);
  console.log(`[Benxi3D] Local 3D World : http://127.0.0.1:${PORT}/`);
  if (net.lanIp) console.log(`[Benxi3D] LAN Inbox      : http://${net.lanIp}:${PORT}/inbox`);
  if (net.tailscaleIp) console.log(`[Benxi3D] Tailscale Inbox: http://${net.tailscaleIp}:${PORT}/inbox`);
  console.log(`[Benxi3D] Inbox folder   : ${INBOX_DIR}`);
  console.log(`[Benxi3D] FFMPEG ready   : ${fs.existsSync(FFMPEG_PATH)} (${FFMPEG_PATH})`);
});
