import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { callGdouChat } from './gdou_client.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const INBOX_DIR = path.join(ROOT_DIR, 'inbox');
const SAT_IMG = path.join(ROOT_DIR, 'data', 'satellite', 'taizicheng_z18.jpg');
const OUT_REPORT = path.join(ROOT_DIR, 'data', 'analysis', 'vision_report.json');
const PYTHON_EXE = 'D:\\python.exe';
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function collectImages(dir, categoryHint = 'general', acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectImages(full, entry.name, acc);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (IMAGE_EXTS.has(ext)) {
        const stat = fs.statSync(full);
        acc.push({
          file: full,
          rel: path.relative(INBOX_DIR, full),
          category: categoryHint,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        });
      }
    }
  }
  acc.sort((a, b) => a.rel.localeCompare(b.rel));
  return acc;
}

/** Compress image via Pillow into a temp JPEG (max edge 1024px, quality 82) WITHOUT touching original inbox file */
async function resizeToDataUrl(filePath, tmpDir, idx) {
  const outPath = path.join(tmpDir, `thumb_${idx}.jpg`);
  const py = `
from PIL import Image, ImageOps
im = Image.open(${JSON.stringify(filePath)})
im = ImageOps.exif_transpose(im).convert('RGB')
im.thumbnail((1024, 1024))
im.save(${JSON.stringify(outPath)}, format='JPEG', quality=82, optimize=True)
`;
  await execFileAsync(PYTHON_EXE, ['-c', py]);
  const buf = fs.readFileSync(outPath);
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

const SURVEY_TOOL = {
  type: 'function',
  function: {
    name: 'record_campus_survey',
    description: '记录从照片或卫星图中识别到的本溪二高太子城校区建筑、教室室内与周边环境特征',
    parameters: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '这批图片整体内容概述（中文）' },
        buildings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              guess_name: { type: 'string' },
              floors: { type: 'integer' },
              wall_color_hex: { type: 'string' },
              roof_style: { type: 'string' },
              key_features: { type: 'string' },
              sign_text: { type: 'string' },
              confidence: { type: 'string' },
            },
            required: ['guess_name', 'floors', 'wall_color_hex'],
          },
        },
        interior_details: {
          type: 'array',
          items: { type: 'string' },
          description: '教室室内元素、文字标语、家具与配色细节',
        },
        surroundings_and_sports: {
          type: 'array',
          items: { type: 'string' },
        },
        blueprint_patch_notes: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['summary', 'buildings', 'blueprint_patch_notes'],
    },
  },
};

async function main() {
  const images = collectImages(INBOX_DIR);
  if (fs.existsSync(SAT_IMG)) {
    images.push({
      file: SAT_IMG,
      rel: 'data/satellite/taizicheng_z18.jpg',
      category: 'satellite_ortho',
      sizeMB: Number((fs.statSync(SAT_IMG).size / (1024 * 1024)).toFixed(2)),
    });
  }

  if (images.length === 0) {
    console.log('[Analyze] 暂时没有可分析的图片。');
    process.exit(0);
  }

  console.log(`[Analyze] Found ${images.length} images. Resizing temp copies & sending in batches (max 4/batch, reasoning_effort=high)...`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'benxi_vis_'));
  const batches = [];
  for (let i = 0; i < images.length; i += 4) {
    batches.push(images.slice(i, i + 4));
  }

  const results = [];
  try {
    for (let bi = 0; bi < batches.length; bi++) {
      const batch = batches[bi];
      const dataUrls = [];
      for (let ii = 0; ii < batch.length; ii++) {
        dataUrls.push(await resizeToDataUrl(batch[ii].file, tmpDir, bi * 10 + ii));
      }

      const content = [
        {
          type: 'text',
          text:
            `这是第 ${bi + 1}/${batches.length} 批「本溪市第二高级中学（太子城校区）」的真实素材：${batch.map((x) => `${x.category}/${path.basename(x.file)}`).join(', ')}。` +
            `请仔细观察每一张图，识别并记录：楼层数、外墙配色 Hex、楼梯塔与半圆楼造型、操场跑道与内场篮球场数量、教室内校训/展板/黑板/桌套/储物柜颜色与文字、周边高层屋顶特征及商铺文字，然后调用 record_campus_survey 工具返回结构化勘察数据。`,
        },
        ...dataUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
      ];

      const resp = await callGdouChat({
        task: `vision_survey_v2_batch_${bi + 1}`,
        messages: [{ role: 'user', content }],
        tools: [SURVEY_TOOL],
        temperature: 0.1,
        maxTokens: 16384,
        reasoningEffort: 'high',
      });

      let parsedTool = null;
      if (resp.toolCalls?.[0]?.function?.arguments) {
        try {
          parsedTool = JSON.parse(resp.toolCalls[0].function.arguments);
        } catch {
          parsedTool = { raw_arguments: resp.toolCalls[0].function.arguments };
        }
      }

      results.push({
        batchIndex: bi + 1,
        files: batch.map((b) => b.rel),
        survey: parsedTool,
        rawReply: resp.content,
        reasoningTokens: resp.usage.reasoning_tokens,
        elapsedMs: resp.elapsedMs,
      });
      console.log(`[Analyze] Batch ${bi + 1}/${batches.length} done (${resp.elapsedMs}ms, reasoning_tokens=${resp.usage.reasoning_tokens}, tool=${Boolean(parsedTool)})`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  fs.mkdirSync(path.dirname(OUT_REPORT), { recursive: true });
  fs.writeFileSync(
    OUT_REPORT,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        model: 'ds-stu',
        reasoningEffort: 'high',
        totalImages: images.length,
        batches: results,
      },
      null,
      2
    ),
    'utf8'
  );
  console.log(`[Analyze] Report saved to ${OUT_REPORT}`);
}

main().catch((err) => {
  console.error('[Analyze] ERROR:', err);
  process.exit(1);
});
