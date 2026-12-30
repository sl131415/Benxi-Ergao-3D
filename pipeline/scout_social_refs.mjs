import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callGdouChat } from './gdou_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CAND_FILE = 'C:/Users/34540/.gemini/antigravity/brain/f33df697-59b2-4492-a69b-8045ae799ae2/scratch/ergao_refs/candidates.json';
const OUT_DIR = path.join(ROOT_DIR, 'inbox', 'web_refs');
const REPORT_FILE = path.join(ROOT_DIR, 'data', 'analysis', 'web_refs_report.json');
const PYTHON_EXE = 'D:\\python.exe';

function imgToDataUrl(filePath, maxDim = 900) {
  const tmp = path.join(OUT_DIR, `_tmp_${Math.random().toString(36).slice(2)}.jpg`);
  try {
    const py = `
from PIL import Image, ImageOps
im = Image.open(${JSON.stringify(filePath)})
im = ImageOps.exif_transpose(im).convert('RGB')
im.thumbnail((${maxDim}, ${maxDim}))
im.save(${JSON.stringify(tmp)}, format='JPEG', quality=82, optimize=True)
`;
    execFileSync(PYTHON_EXE, ['-c', py]);
    return `data:image/jpeg;base64,${fs.readFileSync(tmp).toString('base64')}`;
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(REPORT_FILE), { recursive: true });

  let cands = [];
  if (fs.existsSync(CAND_FILE)) {
    cands = JSON.parse(fs.readFileSync(CAND_FILE, 'utf8'));
  }
  // Filter to genuine 本溪二高 / 太子城 / 太极拳比赛 public images (avoid unrelated schools)
  const filtered = cands.filter(
    (c) => /本溪市第二高级中学|本溪二高|太子城/.test(c.title) && !/丽水|当阳|第二十四中学|市高级中学/.test(c.title)
  );

  const saved = [];
  for (let i = 0; i < filtered.length && saved.length < 8; i++) {
    const item = filtered[i];
    const ext = /\.(png)(\?|$)/i.test(item.url) ? '.png' : '.jpg';
    const dest = path.join(OUT_DIR, `ref_${String(saved.length + 1).padStart(2, '0')}${ext}`);
    try {
      execFileSync(
        'curl.exe',
        ['-sS', '-L', '-A', 'Mozilla/5.0', '--max-time', '15', '-o', dest, item.url],
        { stdio: 'pipe' }
      );
      const sz = fs.statSync(dest).size;
      if (sz > 15000) {
        saved.push({ file: path.basename(dest), path: dest, title: item.title, url: item.url, sizeKB: Math.round(sz / 1024) });
      } else {
        fs.unlinkSync(dest);
      }
    } catch {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
    }
  }
  console.log(`[Scout] Downloaded ${saved.length} valid public reference image(s) to ${OUT_DIR}`);

  // Always run school's free highest-thinking Vision model (0 main-agent tokens!)
  const content = [
    {
      type: 'text',
      text:
        `你是本溪市第二高级中学（太子城校区）3D 校园项目的美术参考分析员。` +
        `请检查下面抓回来的公开网络参考图，用简洁 JSON 描述：` +
        `1) 哪些图真实拍到了本溪二高学生校服（尤其是紫色校服）及可见颜色/条纹/立领/拉链/校徽细节；` +
        `2) 哪些图拍到了太子城校区教学楼/操场/校门的特征；` +
        `3) 如果当前公开图仍未拍到清晰紫色校服近景，请明确标注"未获清晰近景"，并给出符合辽宁高中紫色运动校服风格的 3D 建模色值建议。`,
    },
  ];
  for (const s of saved) {
    try {
      content.push({ type: 'text', text: `[${s.file}] ${s.title}` });
      content.push({ type: 'image_url', image_url: { url: imgToDataUrl(s.path, 860) } });
    } catch {
      // skip corrupt image
    }
  }

  let analysisText = '未抓到有效图片';
  let usage = null;
  try {
    const resp = await callGdouChat({
      task: 'scout_web_refs_ergao',
      messages: [{ role: 'user', content }],
      temperature: 0.2,
      maxTokens: 8192,
      reasoningEffort: 'high',
      timeoutMs: 240000,
    });
    analysisText = resp.content || '';
    usage = resp.usage || null;
  } catch (e) {
    analysisText = `学校模型看图失败: ${e.message}`;
  }

  const report = {
    fetchedAt: new Date().toISOString(),
    source: 'Bing public image index (no login/CAPTCHA bypass)',
    images: saved.map((s) => ({ file: s.file, title: s.title, url: s.url, sizeKB: s.sizeKB })),
    analysis: analysisText,
    usage,
  };
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[Scout] Saved report -> ${REPORT_FILE} | reasoning_tokens=${usage?.reasoning_tokens ?? 0}`);
}

main().catch((err) => {
  console.error('[Scout] FATAL:', err.message || err);
  process.exit(1);
});
