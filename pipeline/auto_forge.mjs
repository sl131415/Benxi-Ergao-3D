import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callGdouChat } from './gdou_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const FORGE_DIR = path.join(ROOT_DIR, 'forge_runs');
const STATE_FILE = path.join(FORGE_DIR, 'state.json');
const CONTROL_FILE = path.join(FORGE_DIR, 'control.json');
const LESSONS_FILE = path.join(FORGE_DIR, 'lessons.md');
const LOG_FILE = path.join(FORGE_DIR, 'forge.log');
const INBOX_SAT = path.join(ROOT_DIR, 'inbox', 'satellite');
const SAT_ORTHO = path.join(ROOT_DIR, 'data', 'satellite', 'taizicheng_z18.jpg');
const PYTHON_EXE = process.env.PYTHON_BIN || 'python';

// Strict whitelist: Auto-Forge may ONLY edit visual/scene/data files, NEVER server/, pipeline/, or .env.local
const WHITELIST_PATHS = new Set([
  'web/src/world/campusBuilder.ts',
  'web/src/world/fullInteriorBuilder.ts',
  'web/src/world/undergroundBuilder.ts',
  'web/src/world/streetAndCommunityBuilder.ts',
  'web/src/world/terrainAndCity.ts',
  'web/src/world/overtureCityBuilder.ts',
  'web/src/world/cloudSea.ts',
  'web/src/world/landmarksLoader.ts',
  'web/src/world/stylizedGrass.ts',
  'web/src/render/toonMaterials.ts',
  'web/src/render/skySystem.ts',
  'web/src/render/postFx.ts',
  'web/src/player/animeCharacter.ts',
  'web/src/player/vrmCharacter.ts',
  'web/src/player/controller.ts',
  'web/src/interaction/npcsAndMemories.ts',
  'web/src/interaction/basketballGame.ts',
  'web/src/ui/hud.ts',
  'web/src/styles.css',
  'data/parcels/benxi_ergao_taizicheng.json',
  'data/memories.json',
]);

const TRACKS = [
  {
    id: 't1_vrm_hero',
    name: '真 VRM 动漫主角表情/动作/光照与轮廓质感升级',
    files: ['web/src/player/vrmCharacter.ts', 'web/src/render/postFx.ts'],
    previewPreset: 'vrm_hero_closeup',
    refPresets: ['vrm_hero_closeup', 'photo_day'],
    refImages: ['20261229152441_IMG_6185.jpeg'],
  },
  {
    id: 't2_b2_canteen',
    name: '地下 -2F 学生食堂打饭窗口、灯箱与用餐氛围精修',
    files: ['web/src/world/undergroundBuilder.ts'],
    previewPreset: 'b2_canteen',
    refPresets: ['b2_canteen', 'b1_art_center'],
    refImages: [],
  },
  {
    id: 't3_b1_art',
    name: '地下 -1F 艺术中心画廊、画架素描区与钢琴厅精修',
    files: ['web/src/world/undergroundBuilder.ts'],
    previewPreset: 'b1_art_center',
    refPresets: ['b1_art_center', 'b2_canteen'],
    refImages: [],
  },
  {
    id: 't4_pubg_corridor',
    name: 'PUBG 全通 1-5F 楼道、门框与教室光照质感升级',
    files: ['web/src/world/fullInteriorBuilder.ts'],
    previewPreset: 'corridor_pubg',
    refPresets: ['corridor_pubg', 'class13_front'],
    refImages: ['20261229152442_IMG_6193.jpeg'],
  },
  {
    id: 't5_facade_towers',
    name: '红砖白顶教学楼与黑绿玻璃楼梯塔外立面精修',
    files: ['web/src/world/campusBuilder.ts', 'web/src/world/fullInteriorBuilder.ts'],
    previewPreset: 'photo_day',
    refPresets: ['photo_day', 'photo_rain'],
    refImages: ['20261229152441_IMG_6185.jpeg'],
  },
  {
    id: 't6_class13_5',
    name: '2024届 高三(13)班与(5)班教室 1:1 细节雕琢',
    files: ['web/src/world/fullInteriorBuilder.ts'],
    previewPreset: 'class13_front',
    refPresets: ['class13_front', 'class13_back'],
    refImages: ['20261229152442_IMG_6193.jpeg', '20261229152443_IMG_6194.jpeg'],
  },
  {
    id: 't7_overture_cloud',
    name: 'Overture 5126 栋本溪城景、Blender 地标与 3D 立体云海精修',
    files: ['web/src/world/cloudSea.ts', 'web/src/world/overtureCityBuilder.ts'],
    previewPreset: 'overture_cloud_aerial',
    refPresets: ['overture_cloud_aerial', 'photo_day'],
    refImages: ['20261229152441_IMG_6183.jpeg'],
  },
  {
    id: 't8_outline_postfx',
    name: '轻原神 3D 动画黑描边、柔和泛光与天空云海联动优化',
    files: ['web/src/render/postFx.ts', 'web/src/render/skySystem.ts'],
    previewPreset: 'photo_day',
    refPresets: ['photo_day', 'blender_landmark'],
    refImages: ['20261229152441_IMG_6185.jpeg'],
  },
  {
    id: 't9_street_community',
    name: '校外街道、商业街(狮子托管/文具小卖部)与太子城社区细节升级',
    files: ['web/src/world/streetAndCommunityBuilder.ts', 'web/src/world/terrainAndCity.ts'],
    previewPreset: 'street_community',
    refPresets: ['street_community', 'photo_day'],
    refImages: ['20261229152441_IMG_6188.jpeg'],
  },
  {
    id: 't10_underground_entrances',
    name: '操场双地下入口井口、护栏雨棚与连通楼梯精修',
    files: ['web/src/world/undergroundBuilder.ts', 'web/src/world/campusBuilder.ts'],
    previewPreset: 'underground_entrances',
    refPresets: ['underground_entrances', 'b2_canteen'],
    refImages: [],
  },
];

function parseArgs() {
  const args = process.argv.slice(2);
  let maxIters = 0; // 0 = run indefinitely all night
  let cooldownSec = 5;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--max-iters' && args[i + 1]) maxIters = Number(args[++i]) || 0;
    else if (args[i] === '--cooldown-sec' && args[i + 1]) cooldownSec = Math.max(2, Number(args[++i]) || 5);
  }
  return { maxIters, cooldownSec };
}

function log(msg) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(FORGE_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch {
    // ignore
  }
}

function loadJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function saveJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), 'utf8');
}

function loadLessons() {
  if (!fs.existsSync(LESSONS_FILE)) return '（暂无失败教训）';
  const lines = fs.readFileSync(LESSONS_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
  return lines.slice(-12).join('\n') || '（暂无失败教训）';
}

function appendLesson(text) {
  const line = `- [${new Date().toISOString().slice(0, 16)}] ${text.replace(/\s+/g, ' ').slice(0, 260)}`;
  fs.appendFileSync(LESSONS_FILE, line + '\n', 'utf8');
}

function imgToDataUrl(filePath, maxDim = 960) {
  const tmpOut = path.join(FORGE_DIR, `_tmp_${Math.random().toString(36).slice(2)}.jpg`);
  try {
    const py = `
from PIL import Image, ImageOps
im = Image.open(${JSON.stringify(filePath)})
im = ImageOps.exif_transpose(im).convert('RGB')
im.thumbnail((${maxDim}, ${maxDim}))
im.save(${JSON.stringify(tmpOut)}, format='JPEG', quality=80, optimize=True)
`;
    execFileSync(PYTHON_EXE, ['-c', py]);
    const buf = fs.readFileSync(tmpOut);
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } finally {
    try { fs.unlinkSync(tmpOut); } catch { /* ignore */ }
  }
}

function runCapture(outDir) {
  execFileSync(process.execPath, [path.join(__dirname, 'capture_views.mjs'), '--out', outDir], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    timeout: 240000,
  });
  return JSON.parse(fs.readFileSync(path.join(outDir, 'capture_report.json'), 'utf8'));
}

function runBuild() {
  try {
    execSync('npx tsc --noEmit && npm run build', {
      cwd: path.join(ROOT_DIR, 'web'),
      encoding: 'utf8',
      timeout: 120000,
      stdio: 'pipe',
    });
    return { ok: true, output: '' };
  } catch (err) {
    return { ok: false, output: `${err.stdout || ''}\n${err.stderr || ''}`.slice(-3000) };
  }
}

function gitRollback() {
  try {
    execSync('git checkout -- .', { cwd: ROOT_DIR, stdio: 'pipe' });
    execSync('git clean -fd web/src data/parcels', { cwd: ROOT_DIR, stdio: 'pipe' });
  } catch (e) {
    log(`WARN git rollback error: ${e.message}`);
  }
}

function gitCommit(message) {
  execSync('git add -A', { cwd: ROOT_DIR, stdio: 'pipe' });
  // Extra guard: never commit .env*
  const staged = execSync('git diff --cached --name-only', { cwd: ROOT_DIR, encoding: 'utf8' });
  if (/\.env/i.test(staged)) {
    throw new Error('SECURITY STOP: .env file detected in git staging');
  }
  execFileSync('git', ['commit', '-m', message], { cwd: ROOT_DIR, stdio: 'pipe' });
}

function applyEdits(relPath, edits) {
  if (!WHITELIST_PATHS.has(relPath)) {
    return { ok: false, error: `路径 ${relPath} 不在允许修改的白名单内` };
  }
  const abs = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(abs)) {
    return { ok: false, error: `文件不存在：${relPath}` };
  }
  let raw = fs.readFileSync(abs, 'utf8');
  const hadCRLF = raw.includes('\r\n');
  let content = raw.replace(/\r\n/g, '\n');
  const orig = content;
  const failures = [];
  for (let i = 0; i < edits.length; i++) {
    let { target, replacement } = edits[i] || {};
    if (typeof target !== 'string' || !target.length || typeof replacement !== 'string') {
      failures.push(`edit[${i}] 缺少有效的 target/replacement`);
      continue;
    }
    target = target.replace(/\r\n/g, '\n');
    replacement = replacement.replace(/\r\n/g, '\n');
    const idx = content.indexOf(target);
    if (idx === -1) {
      failures.push(`edit[${i}] 的 target 未在文件中精确匹配（前60字: ${target.slice(0, 60).replace(/\n/g, '\\n')}）`);
      continue;
    }
    content = content.slice(0, idx) + replacement + content.slice(idx + target.length);
  }
  if (failures.length > 0 && content === orig) {
    return { ok: false, error: failures.join('；') };
  }
  if (content === orig) {
    return { ok: false, error: '补丁没有产生任何内容变化' };
  }
  fs.writeFileSync(abs, hadCRLF ? content.replace(/\n/g, '\r\n') : content, 'utf8');
  return { ok: true, applied: edits.length - failures.length, warnings: failures };
}

const CRITIC_TOOL = {
  type: 'function',
  function: {
    name: 'submit_visual_critique',
    description: '对本溪二高太子城校区当前 3D 渲染图进行对比打分，并制定本轮只改 1 个文件的精准改进计划',
    parameters: {
      type: 'object',
      properties: {
        overall_score: { type: 'integer', description: '0-100 综合视觉还原度与美感分' },
        top_defects: { type: 'array', items: { type: 'string' }, description: '最多3条最刺眼的真实缺陷' },
        target_file: { type: 'string', description: '本轮要修改的 1 个白名单相对路径' },
        goal: { type: 'string', description: '本轮聚焦完成的具体小目标（中文，可执行）' },
        edit_instructions: { type: 'string', description: '给工程师模型的具体代码修改说明（材质/几何/颜色/坐标细节）' },
      },
      required: ['overall_score', 'top_defects', 'target_file', 'goal', 'edit_instructions'],
    },
  },
};

const EDIT_TOOL = {
  type: 'function',
  function: {
    name: 'propose_code_edits',
    description: '提交针对目标文件的精准搜索替换补丁（target 必须一字不差出现在原文件中）',
    parameters: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        edits: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              target: { type: 'string', description: '原文件中的精确原文片段（包含足够上下文确保唯一）' },
              replacement: { type: 'string', description: '替换后的完整新代码' },
            },
            required: ['target', 'replacement'],
          },
        },
      },
      required: ['summary', 'edits'],
    },
  },
};

const JUDGE_TOOL = {
  type: 'function',
  function: {
    name: 'submit_ab_verdict',
    description: '对比修改前后 3D 截图与真实照片，决定是否晋级保留本轮改动',
    parameters: {
      type: 'object',
      properties: {
        verdict: { type: 'string', enum: ['accept', 'rollback'] },
        after_score: { type: 'integer' },
        reason: { type: 'string', description: '一句话说明晋级或回滚理由（中文）' },
      },
      required: ['verdict', 'after_score', 'reason'],
    },
  },
};

function addUsage(state, usage) {
  state.totalTokens = (state.totalTokens || 0) + (usage?.total_tokens || 0);
  state.reasoningTokens = (state.reasoningTokens || 0) + (usage?.reasoning_tokens || 0);
  return usage?.total_tokens || 0;
}

async function runSingleIteration(state, control) {
  const iter = (state.currentIter || 0) + 1;
  const dirName = `iter_${String(iter).padStart(3, '0')}`;
  const iterDir = path.join(FORGE_DIR, dirName);
  const beforeDir = path.join(iterDir, 'before');
  const afterDir = path.join(iterDir, 'after');

  // Check if user queued a custom task via /forge
  let userTask = null;
  if (Array.isArray(control.userQueue) && control.userQueue.length > 0) {
    userTask = control.userQueue.shift();
    saveJson(CONTROL_FILE, control);
  }
  const track = TRACKS[(iter - 1) % TRACKS.length];
  let iterTokens = 0;

  state.currentIter = iter;
  state.status = 'running';
  state.currentPhase = `第 ${iter} 轮 · Stage 1/4：正在截取修改前 6 视角 3D 画面…`;
  state.updatedAt = new Date().toISOString();
  saveJson(STATE_FILE, state);

  log(`=== ITER ${iter} START [${track.name}]${userTask ? ` (USER TASK: ${userTask})` : ''} ===`);

  // Stage 1: Capture before
  const beforeCap = runCapture(beforeDir);
  if (beforeCap.shots.some((s) => s.blackScreen)) {
    throw new Error('修改前截图出现黑屏，跳过本轮防止误判');
  }

  // Stage 2: Critic (Vision + Highest Thinking)
  state.currentPhase = `第 ${iter} 轮 · Stage 2/4：学校最高思考视觉导演正在对比真实照片审图立项…`;
  saveJson(STATE_FILE, state);

  const allowedFiles = userTask ? Array.from(WHITELIST_PATHS) : track.files;
  let webRefHint = '';
  const webRefPath = path.join(ROOT_DIR, 'data', 'analysis', 'web_refs_report.json');
  if (fs.existsSync(webRefPath)) {
    try {
      const wr = JSON.parse(fs.readFileSync(webRefPath, 'utf8'));
      if (wr?.analysis) webRefHint = `\n【公开网图/紫色校服分析摘要】：${String(wr.analysis).slice(0, 600)}\n`;
    } catch { /* ignore */ }
  }

  const criticContent = [
    {
      type: 'text',
      text:
        `你是「本溪市第二高级中学（太子城校区）3D 校园世界」的资深美术与 3D 导演。` +
        `本轮打磨轨道：【${track.name}】。允许修改的文件仅限：${allowedFiles.join(', ')}。` +
        (userTask ? `\n【用户插队最高优先级需求】：${userTask}\n` : '') +
        webRefHint +
        `\n近期失败/回滚教训（避免重犯）：\n${loadLessons()}\n` +
        `\n请对比下面提供的「真实参考照片/卫星图」与「当前 3D 实机渲染截图」，打分(0-100)，找出最多 3 条最刺眼的视觉或细节缺陷，并选择 **1 个** 最合适的文件提出本轮**小步、高收益、编译安全**的具体改进计划（如材质纹理丰富度、几何结构层次、颜色校正、门窗框线、教室家具细节、灯光氛围等），调用 submit_visual_critique。注意不要要求删除现有核心结构或引入外部网络图片/新 npm 包。`,
    },
  ];

  // Attach real reference photo(s)
  for (const rf of track.refImages) {
    const full = rf === '__SAT_ORTHO__' ? SAT_ORTHO : path.join(INBOX_SAT, rf);
    if (fs.existsSync(full)) {
      criticContent.push({ type: 'text', text: `[真实参考图: ${rf === '__SAT_ORTHO__' ? 'Z18卫星俯视图' : rf}]` });
      criticContent.push({ type: 'image_url', image_url: { url: imgToDataUrl(full, 900) } });
    }
  }
  // Attach current 3D renders
  for (const preset of track.refPresets) {
    const full = path.join(beforeDir, `${preset}.jpg`);
    if (fs.existsSync(full)) {
      criticContent.push({ type: 'text', text: `[当前3D渲染图: ${preset}]` });
      criticContent.push({ type: 'image_url', image_url: { url: imgToDataUrl(full, 960) } });
    }
  }

  const criticResp = await callGdouChat({
    task: `forge_iter_${iter}_critic`,
    messages: [{ role: 'user', content: criticContent }],
    tools: [CRITIC_TOOL],
    temperature: 0.25,
    maxTokens: 16384,
    reasoningEffort: 'high',
  });
  iterTokens += addUsage(state, criticResp.usage);

  let critique = null;
  try {
    critique = JSON.parse(criticResp.toolCalls?.[0]?.function?.arguments || 'null');
  } catch {
    critique = null;
  }
  if (!critique || !critique.target_file) {
    log(`ITER ${iter} critic did not return valid tool call, aborting round cleanly.`);
    appendLesson(`iter ${iter} 导演未返回有效工具参数`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    state.history.push({ iter, dirName, trackName: track.name, verdict: 'rollback', goal: '导演规划解析失败', tokensUsed: iterTokens });
    saveJson(STATE_FILE, state);
    return;
  }

  let targetFile = String(critique.target_file).replace(/\\/g, '/').trim();
  if (!WHITELIST_PATHS.has(targetFile)) {
    targetFile = track.files[0];
  }
  log(`Critic score=${critique.overall_score} | file=${targetFile} | goal=${critique.goal}`);

  // Stage 3: Builder (High Thinking + Tool Calling precise edits)
  state.currentPhase = `第 ${iter} 轮 · Stage 3/4：学校最高思考工程师正在修改 ${targetFile}…`;
  saveJson(STATE_FILE, state);

  const origCode = fs.readFileSync(path.join(ROOT_DIR, targetFile), 'utf8');
  const builderPrompt =
    `你要修改本溪二高太子城校区 3D 工程的文件 \`${targetFile}\`。\n` +
    `【本轮目标】：${critique.goal}\n` +
    `【具体改造说明】：${critique.edit_instructions}\n` +
    `【硬性要求】：\n` +
    `1. 思考保持简洁直奔方案，不要在草稿里逐行复述原文件。调用 propose_code_edits 提交精确搜索替换补丁；每个 target 必须一字不差出现在下方原代码中（建议 1-3 个小而稳的 edits，总替换行数控制在 100 行以内，切勿重写无关代码）。\n` +
    `2. 严禁引入新 npm 依赖或外部网络 URL，严禁删除已有公开导出类型/函数签名，保持地下 -1F 艺术中心 / -2F 食堂连通与 1-5F 全通楼道结构完整，确保 TypeScript 严格模式 0 错误。\n` +
    `3. 保持所有中文名称、2024届 高三(13)班与高三(5)班（绝对不要写成 2022级12班！）、崇德尚美/开智养正等真实设定准确无误。\n` +
    `\n【当前完整文件内容】：\n\`\`\`\n${origCode}\n\`\`\``;

  const builderResp = await callGdouChat({
    task: `forge_iter_${iter}_builder`,
    messages: [{ role: 'user', content: builderPrompt }],
    tools: [EDIT_TOOL],
    temperature: 0.15,
    maxTokens: 49152,
    reasoningEffort: 'high',
    timeoutMs: 540000,
    retries: 1,
  });
  iterTokens += addUsage(state, builderResp.usage);

  let patchObj = null;
  try {
    patchObj = JSON.parse(builderResp.toolCalls?.[0]?.function?.arguments || 'null');
  } catch {
    patchObj = null;
  }
  if (!patchObj || !Array.isArray(patchObj.edits) || patchObj.edits.length === 0) {
    log(`ITER ${iter} builder returned no valid edits -> skipping.`);
    appendLesson(`iter ${iter} (${targetFile}) 工程师未生成有效补丁`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    state.history.push({ iter, dirName, trackName: track.name, file: targetFile, beforeScore: critique.overall_score, verdict: 'rollback', goal: critique.goal, judgeReason: '工程师未生成有效补丁', tokensUsed: iterTokens });
    saveJson(STATE_FILE, state);
    return;
  }

  const applyRes = applyEdits(targetFile, patchObj.edits);
  if (!applyRes.ok) {
    log(`ITER ${iter} applyEdits failed: ${applyRes.error}`);
    gitRollback();
    appendLesson(`iter ${iter} (${targetFile}) target 未匹配：${applyRes.error}`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    state.history.push({ iter, dirName, trackName: track.name, file: targetFile, beforeScore: critique.overall_score, verdict: 'rollback', goal: critique.goal, judgeReason: applyRes.error, tokensUsed: iterTokens });
    saveJson(STATE_FILE, state);
    return;
  }
  log(`Applied ${applyRes.applied} edit(s) to ${targetFile}`);

  // Stage 4a: Build + up to 2 automatic self-heal attempts
  state.currentPhase = `第 ${iter} 轮 · Stage 4/4：正在编译验证与自愈…`;
  saveJson(STATE_FILE, state);

  let buildRes = runBuild();
  for (let heal = 1; !buildRes.ok && heal <= 2; heal++) {
    log(`Build failed (heal ${heal}/2), asking ds-stu to fix...`);
    const curCode = fs.readFileSync(path.join(ROOT_DIR, targetFile), 'utf8');
    const healResp = await callGdouChat({
      task: `forge_iter_${iter}_heal_${heal}`,
      messages: [
        {
          role: 'user',
          content:
            `刚刚修改 \`${targetFile}\` 后编译报错，请简洁思考并立即调用 propose_code_edits 修复以下 TypeScript/Vite 错误：\n` +
            `\`\`\`\n${buildRes.output}\n\`\`\`\n\n当前 \`${targetFile}\` 全文：\n\`\`\`\n${curCode}\n\`\`\``,
        },
      ],
      tools: [EDIT_TOOL],
      temperature: 0.1,
      maxTokens: 32768,
      reasoningEffort: 'high',
      timeoutMs: 360000,
    });
    iterTokens += addUsage(state, healResp.usage);
    try {
      const hObj = JSON.parse(healResp.toolCalls?.[0]?.function?.arguments || 'null');
      if (hObj?.edits?.length) applyEdits(targetFile, hObj.edits);
    } catch {
      // ignore
    }
    buildRes = runBuild();
  }

  if (!buildRes.ok) {
    log(`ITER ${iter} build still failing after 2 heals -> ROLLBACK.`);
    gitRollback();
    runBuild(); // restore clean dist!
    appendLesson(`iter ${iter} (${targetFile}) 编译失败：${buildRes.output.slice(0, 180)}`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    state.history.push({ iter, dirName, trackName: track.name, file: targetFile, beforeScore: critique.overall_score, verdict: 'rollback', goal: critique.goal, judgeReason: '编译失败已自动回滚', tokensUsed: iterTokens });
    saveJson(STATE_FILE, state);
    return;
  }

  // Stage 4b: Capture After & check zero errors + no black screen
  state.currentPhase = `第 ${iter} 轮 · Stage 4/4：复拍修改后 6 视角并由学校视觉裁判 A/B 验收…`;
  saveJson(STATE_FILE, state);

  const afterCap = runCapture(afterDir);
  const fatalErrs = [...afterCap.pageErrors, ...afterCap.debugErrors];
  if (fatalErrs.length > 0 || afterCap.shots.some((s) => s.blackScreen)) {
    const why = fatalErrs.length ? `运行报错: ${fatalErrs[0].slice(0, 140)}` : '截图出现黑屏';
    log(`ITER ${iter} runtime check FAILED (${why}) -> ROLLBACK.`);
    gitRollback();
    runBuild();
    appendLesson(`iter ${iter} (${targetFile}) ${why}`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    state.history.push({ iter, dirName, trackName: track.name, file: targetFile, beforeScore: critique.overall_score, verdict: 'rollback', goal: critique.goal, judgeReason: why, previewPreset: track.previewPreset, hasAfterShots: true, tokensUsed: iterTokens });
    saveJson(STATE_FILE, state);
    return;
  }

  // Stage 4c: A/B Visual Judge (Vision + Highest Thinking, dual-view to prevent false rollbacks!)
  const pv = track.previewPreset;
  const judgePresets = Array.from(new Set([pv, ...(track.refPresets || [])])).slice(0, 2);
  const judgeContent = [
    {
      type: 'text',
      text:
        `你是严格的 3D 校园改造验收裁判。本轮修改了 \`${targetFile}\`，目标是：「${critique.goal}」，修改前自评分 ${critique.overall_score}。\n` +
        `请仔细对比以下 ${judgePresets.length} 组【修改前截图】和【修改后截图】以及【真实参考图】，只要任一相关视角显示目标改动**已落地且有肉眼可见的提升或更丰富细腻、且没有穿模/黑块/明显退步/错位**，请调用 submit_ab_verdict 返回 verdict="accept"；如果变差、出现严重遮挡或全部视角均毫无变化，返回 verdict="rollback"。`,
    },
  ];
  for (const jp of judgePresets) {
    const bp = path.join(beforeDir, `${jp}.jpg`);
    const ap = path.join(afterDir, `${jp}.jpg`);
    if (fs.existsSync(bp) && fs.existsSync(ap)) {
      judgeContent.push({ type: 'text', text: `[修改前 ${jp}]` });
      judgeContent.push({ type: 'image_url', image_url: { url: imgToDataUrl(bp, 900) } });
      judgeContent.push({ type: 'text', text: `[修改后 ${jp}]` });
      judgeContent.push({ type: 'image_url', image_url: { url: imgToDataUrl(ap, 900) } });
    }
  }
  const ref0 = track.refImages?.[0];
  if (ref0) {
    const refPath = ref0 === '__SAT_ORTHO__' ? SAT_ORTHO : path.join(INBOX_SAT, ref0);
    if (fs.existsSync(refPath)) {
      judgeContent.push({ type: 'text', text: '[真实参考图]' });
      judgeContent.push({ type: 'image_url', image_url: { url: imgToDataUrl(refPath, 800) } });
    }
  }

  const judgeResp = await callGdouChat({
    task: `forge_iter_${iter}_judge`,
    messages: [{ role: 'user', content: judgeContent }],
    tools: [JUDGE_TOOL],
    temperature: 0.15,
    maxTokens: 32768,
    reasoningEffort: 'high',
    timeoutMs: 360000,
  });
  iterTokens += addUsage(state, judgeResp.usage);

  let verdict = { verdict: 'rollback', after_score: critique.overall_score, reason: '裁判未返回有效结构' };
  try {
    const parsed = JSON.parse(judgeResp.toolCalls?.[0]?.function?.arguments || 'null');
    if (parsed && (parsed.verdict === 'accept' || parsed.verdict === 'rollback')) verdict = parsed;
  } catch {
    // keep default
  }

  if (verdict.verdict === 'accept') {
    gitCommit(`forge(iter-${String(iter).padStart(3, '0')}): ${critique.goal.slice(0, 60)}`);
    state.accepted = (state.accepted || 0) + 1;
    log(`ITER ${iter} ACCEPTED ✅ (${critique.overall_score} → ${verdict.after_score}) | ${verdict.reason}`);
  } else {
    gitRollback();
    runBuild();
    appendLesson(`iter ${iter} (${targetFile}) 裁判驳回: ${verdict.reason}`);
    state.rolledBack = (state.rolledBack || 0) + 1;
    log(`ITER ${iter} ROLLED BACK ↩️ (${critique.overall_score} → ${verdict.after_score}) | ${verdict.reason}`);
  }

  state.history.push({
    iter,
    dirName,
    trackName: track.name,
    file: targetFile,
    goal: critique.goal,
    beforeScore: critique.overall_score,
    afterScore: verdict.after_score,
    verdict: verdict.verdict,
    judgeReason: verdict.reason,
    previewPreset: pv,
    hasAfterShots: true,
    tokensUsed: iterTokens,
    finishedAt: new Date().toISOString(),
  });
  // Keep latest 60 rounds in state.json
  if (state.history.length > 60) state.history = state.history.slice(-60);
  state.updatedAt = new Date().toISOString();
  saveJson(STATE_FILE, state);
}

async function main() {
  fs.mkdirSync(FORGE_DIR, { recursive: true });
  const { maxIters, cooldownSec } = parseArgs();
  const state = loadJson(STATE_FILE, {
    status: 'idle',
    currentIter: 0,
    accepted: 0,
    rolledBack: 0,
    totalTokens: 0,
    reasoningTokens: 0,
    history: [],
    currentPhase: '启动中…',
    updatedAt: new Date().toISOString(),
  });
  if (!fs.existsSync(CONTROL_FILE)) {
    saveJson(CONTROL_FILE, { paused: false, userQueue: [] });
  }

  log(`Auto-Forge engine started (maxIters=${maxIters || 'INFINITE'}, cooldown=${cooldownSec}s, ALWAYS reasoning_effort=high)`);
  let doneThisRun = 0;

  while (maxIters === 0 || doneThisRun < maxIters) {
    const control = loadJson(CONTROL_FILE, { paused: false, userQueue: [] });
    if (control.paused) {
      state.status = 'paused';
      state.currentPhase = '已被网页端暂停，点击「恢复继续跑」即可继续…';
      state.updatedAt = new Date().toISOString();
      saveJson(STATE_FILE, state);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }

    try {
      await runSingleIteration(state, control);
      doneThisRun++;
      if (maxIters === 0 || doneThisRun < maxIters) {
        state.currentPhase = `本轮结束，冷却 ${cooldownSec} 秒后自动开启下一轮…`;
        saveJson(STATE_FILE, state);
        await new Promise((r) => setTimeout(r, cooldownSec * 1000));
      }
    } catch (err) {
      const msg = String(err?.message || err);
      log(`ERROR in iteration: ${msg}`);
      gitRollback();
      const isQuotaOrLimit = /429|quota|budget|limit|rate/i.test(msg);
      const waitSec = isQuotaOrLimit ? 600 : 30;
      state.status = isQuotaOrLimit ? 'cooldown' : 'running';
      state.currentPhase = isQuotaOrLimit
        ? `触发限流/预算保护，${waitSec / 60} 分钟后自动探测续跑`
        : `遇异常已安全回滚，${waitSec} 秒后自动重试：${msg.slice(0, 80)}`;
      state.updatedAt = new Date().toISOString();
      saveJson(STATE_FILE, state);
      if (maxIters > 0) {
        doneThisRun++;
        break;
      }
      await new Promise((r) => setTimeout(r, waitSec * 1000));
    }
  }

  state.status = 'idle';
  state.currentPhase = `已完成指定 ${doneThisRun} 轮迭代（可随时双击启动夜航工厂继续挂机）`;
  state.updatedAt = new Date().toISOString();
  saveJson(STATE_FILE, state);
  log('Auto-Forge engine finished cleanly.');
}

main().catch((err) => {
  log(`FATAL: ${err.message}`);
  process.exit(1);
});
