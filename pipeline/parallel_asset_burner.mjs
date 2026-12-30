import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callGdouChat } from './gdou_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'generated');
const LOG_FILE = path.join(ROOT_DIR, 'forge_runs', 'burner.log');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });

function log(msg) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch {
    // ignore
  }
}

const TOPICS = [
  {
    id: 'npcs_ergao_2024',
    file: 'ergao_deep_npcs.json',
    prompt:
      '为「本溪市第二高级中学（太子城校区）3D开放世界」设计 20 位极具真实东北校园烟火气的 NPC 档案（JSON数组）：涵盖 2024届高三(13)班与(5)班同学、各科老师、地下-2F食堂1-6号窗阿姨/大叔、地下-1F艺术中心老师、校门保安、狮子托管与二高文具小卖部老板、太子城社区居民。每人含 id/name/role/location/purpleUniformNotes(二高紫色校服穿搭细节)/personality/greeting/topics(5个可聊话题)/hiddenMemoryQuest(1条校园回忆小任务)。只输出合法JSON或Markdown代码块。',
  },
  {
    id: 'benxi_landmarks_lore',
    file: 'benxi_landmarks_80.json',
    prompt:
      '为「本溪市明山区 & 平山区 6km×5.5km 开放世界」生成 40 个真实地标与街区探索点百科（JSON数组），涵盖太子城1/2/4期、太子城别墅区、峪溪街、翠溪路、华溪路、滨河北/南路、太子河斜拉大桥、枫叶广场、富虹国际酒店、消防路二高老校区、本溪站、平山商业圈、沈丹铁路等。每条含 id/name/district/category/description(150字内真实人文介绍)/gameplayEvent/lightingMood/npcRumor/collectibleItem。',
  },
  {
    id: 'purple_uniform_design',
    file: 'purple_uniform_spec.json',
    prompt:
      '基于辽宁省高中典型紫色运动校服与「本溪市第二高级中学（崇德尚美·开智养正）」校风，输出一套可供 Three.js / VRoid Studio / Blender 复用的完整《二高紫色校服 3D 材质与四季穿搭技术规格书》（JSON），含春夏/秋冬/礼服三套的精确HEX色值、领口袖口下摆条纹几何比例、校徽SVG绘制指令、布料PBR参数(roughness/metalness/normal起伏)及 5 条与紫色校服相关的校园支线任务剧本。',
  },
  {
    id: 'campus_quests_2024',
    file: 'campus_quests_chain.json',
    prompt:
      '设计一套「重返2024届高三(5)班与(13)班」大型开放世界剧情任务链（JSON，15个主线+支线任务，串起操场6片绿篮球场投篮→地下-2F食堂→地下-1F艺术中心弹钢琴/素描→1-5F教学楼PUBG探索→天台风之翼滑翔→东临街门买二高文具小卖部烤肠→狮子托管回忆→富虹太子城社区→太子河斜拉大桥看晚霞）。每条含 id/title/chapter/startNpc/location/steps(3-5步)/dialogues/reward/easterEgg。',
  },
  {
    id: 'benxi_building_blueprints',
    file: 'overture_city_upgrade_blueprints.json',
    prompt:
      '为本溪 5,126 栋 Overture Maps 城景建筑群设计程序化立面分类着色与夜景亮窗升级方案（JSON）：按住宅多层/富虹欧式高层/商业底商/学校医院/工业铁路/沿河地标 6 大类，给出白天墙顶配色盘、夜间随机亮窗概率与色温分布、屋顶附属物（水箱/女儿墙/航空障碍灯/招牌）、GLSL  shader 窗格算法伪代码及性能优化参数（保持 Single DrawCall 60FPS）。',
  },
  {
    id: 'audio_ambience_script',
    file: 'ambient_audio_and_radio.json',
    prompt:
      '为本溪二高太子城开放世界设计校园广播站台本与分区域环境音效配置（JSON）：含早读铃声/课间操广播/午休食堂电台/晚自习放学铃/雨夜太子城城市环境音/商业街叫卖与车流/太子河流水声，附带 Web Audio API 零外部素材程序化合成参数与 12 段温暖幽默的「2024届校友校园广播稿」。',
  },
];

async function runWorker(workerId, startIndex) {
  let round = 0;
  while (true) {
    const topic = TOPICS[(startIndex + round) % TOPICS.length];
    round++;
    const tag = `${topic.id}_w${workerId}_r${round}`;
    log(`[W${workerId}] START ${tag} (reasoning_effort=high, maxTokens=32768)`);
    try {
      const resp = await callGdouChat({
        task: `asset_burner_${tag}`,
        messages: [
          {
            role: 'system',
            content:
              '你是《本溪二高·太子城》3D开放世界的首席策划、美术总监与世界观编剧。务必深度思考并输出极度详实、结构严谨、可直接被游戏工程读取的高质量内容。',
          },
          {
            role: 'user',
            content: `${topic.prompt}\n（这是第 ${round} 轮扩展细化版本，请继续深挖更细腻、不重复的新鲜细节与真实东北本溪高三生活质感。）`,
          },
        ],
        temperature: 0.65,
        maxTokens: 32768,
        reasoningEffort: 'high',
        timeoutMs: 420000,
        retries: 1,
      });

      const outPath = path.join(OUT_DIR, topic.file);
      const record = {
        updatedAt: new Date().toISOString(),
        worker: workerId,
        round,
        topicId: topic.id,
        reasoningEffort: 'high',
        usage: resp.usage || {},
        elapsedMs: resp.elapsedMs || 0,
        content: resp.content || '',
      };
      // Save latest canonical + append history archive
      fs.writeFileSync(outPath, JSON.stringify(record, null, 2), 'utf8');
      const histFile = path.join(OUT_DIR, '_history', `${tag}.json`);
      fs.mkdirSync(path.dirname(histFile), { recursive: true });
      fs.writeFileSync(histFile, JSON.stringify(record, null, 2), 'utf8');

      const u = resp.usage || {};
      log(
        `[W${workerId}] DONE ${tag} | total=${u.total_tokens || 0} (reasoning=${u.reasoning_tokens || 0}) | ${(resp.elapsedMs / 1000).toFixed(1)}s -> ${topic.file}`
      );
      await new Promise((r) => setTimeout(r, 3000));
    } catch (err) {
      const msg = String(err?.message || err);
      log(`[W${workerId}] ERR ${tag}: ${msg}`);
      const isLimit = /429|quota|budget|limit|rate/i.test(msg);
      await new Promise((r) => setTimeout(r, (isLimit ? 60 : 12) * 1000));
    }
  }
}

log('Parallel Asset Burner STARTED (2 concurrent workers, ALWAYS reasoning_effort=high, zero main-agent tokens!)');
Promise.all([runWorker(1, 0), runWorker(2, 3)]).catch((e) => {
  log(`FATAL: ${e.message}`);
  process.exit(1);
});
