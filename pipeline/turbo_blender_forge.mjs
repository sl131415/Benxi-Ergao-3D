import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callGdouChat } from './gdou_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BLENDER_EXE = 'E:\\Tools\\Blender\\blender.exe';
const MODELS_OUT_DIR = path.join(ROOT_DIR, 'web', 'public', 'models', 'generated');
const SCRIPTS_OUT_DIR = path.join(__dirname, '_generated_bpy');
const DATA_OUT_DIR = path.join(ROOT_DIR, 'data', 'generated');
const CODE_OUT_DIR = path.join(DATA_OUT_DIR, 'code_modules');
const WORLD_SRC_DIR = path.join(ROOT_DIR, 'web', 'src', 'world');
const MANIFEST_PATH = path.join(MODELS_OUT_DIR, 'manifest.json');
const CONTROL_PATH = path.join(ROOT_DIR, 'forge_runs', 'burner_control.json');
const LOG_FILE = path.join(ROOT_DIR, 'forge_runs', 'turbo_burner.log');

fs.mkdirSync(MODELS_OUT_DIR, { recursive: true });
fs.mkdirSync(SCRIPTS_OUT_DIR, { recursive: true });
fs.mkdirSync(DATA_OUT_DIR, { recursive: true });
fs.mkdirSync(CODE_OUT_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_OUT_DIR, '_history'), { recursive: true });
fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });

const DEFAULT_CONTROL = {
  paused: false,
  targetWorkers: 4,
  maxTokens: 65536,
};

if (!fs.existsSync(CONTROL_PATH)) {
  fs.writeFileSync(CONTROL_PATH, JSON.stringify(DEFAULT_CONTROL, null, 2), 'utf8');
}

function readControl() {
  try {
    const raw = fs.readFileSync(CONTROL_PATH, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    const targetWorkers = Math.max(1, Math.min(5, Number(parsed.targetWorkers) || 4));
    const maxTokens = Math.max(8192, Math.min(65536, Number(parsed.maxTokens) || 65536));
    return {
      paused: Boolean(parsed.paused),
      targetWorkers,
      maxTokens,
    };
  } catch {
    return { ...DEFAULT_CONTROL };
  }
}

function getWorldFilesSummary() {
  try {
    const files = fs.readdirSync(WORLD_SRC_DIR).filter((f) => /\.(ts|js)$/.test(f));
    return files.join(', ');
  } catch {
    return 'campusBuilder.ts, terrainAndCity.ts, undergroundBuilder.ts, overtureCityBuilder.ts, cloudSea.ts, stylizedGrass.ts';
  }
}

function log(msg) {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch {
    // non-fatal
  }
}

function updateManifest(entry) {
  let manifest = { updatedAt: '', items: [] };
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      const raw = fs.readFileSync(MANIFEST_PATH, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.items)) {
        manifest = parsed;
      }
    }
  } catch {
    manifest = { updatedAt: '', items: [] };
  }
  const idx = manifest.items.findIndex((x) => x.id === entry.id);
  if (idx >= 0) manifest.items[idx] = entry;
  else manifest.items.push(entry);
  manifest.updatedAt = new Date().toISOString();
  const tmpPath = `${MANIFEST_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, MANIFEST_PATH);
}

function extractPythonCode(text) {
  const s = String(text || '');
  const m = s.match(/```(?:python|py)\s*\r?\n([\s\S]*?)```/i);
  if (m && m[1].trim().length > 80) return m[1].trim();
  const m2 = s.match(/```\s*\r?\n([\s\S]*?bpy[\s\S]*?)```/i);
  if (m2 && m2[1].trim().length > 80) return m2[1].trim();
  if (s.includes('import bpy') && s.includes('export_scene.gltf')) {
    return s.trim();
  }
  return '';
}

function extractCodeBlock(text) {
  const s = String(text || '');
  const m = s.match(/```(?:typescript|ts|glsl|js)?\s*\r?\n([\s\S]*?)```/i);
  if (m && m[1].trim().length > 80) return m[1].trim();
  return s.trim();
}

function runBlender(scriptPath, timeoutMs = 180000) {
  return new Promise((resolve) => {
    const child = spawn(BLENDER_EXE, ['--background', '--python', scriptPath], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({ code: -1, stdout, stderr: `${stderr}\n[TIMEOUT after ${timeoutMs}ms]` });
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 24000) stdout = stdout.slice(-16000);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 24000) stderr = stderr.slice(-16000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -2, stdout, stderr: String(err?.message || err) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

function jittered429WaitMs() {
  return 15000 + Math.floor(Math.random() * 12000);
}

async function waitUntilAllowed(workerId) {
  while (true) {
    const ctrl = readControl();
    if (!ctrl.paused && workerId <= ctrl.targetWorkers) {
      return ctrl;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

const BLENDER_ASSETS = [
  {
    id: 'ergao_ninebot_ebike',
    title: '浅青白九号风格电动踏板车（GTA-6 级主角载具）',
    desc: '对标都市开放世界主力骑行载具：流线型浅青白+深灰双色车身壳体、圆形LED透镜前大灯与日行灯环、双后视镜、平踏板与防滑纹理、前后碟刹厚胎轮毂、单人加厚坐垫与后扶手尾箱、侧边撑架与绿色后牌照框，米制真实尺寸（长约1.75m），原点贴地 z=0，面朝 +Y。',
  },
  {
    id: 'benxi_street_traffic_car_sign',
    title: '风格化城市家用轿车与蓝底白字龙门路牌',
    desc: '本溪主干道活车流与真实街景模块：一辆低多边形风格化现代三厢轿车（流线车身、分块深色车窗、LED前后灯带、四只带轮毂车轮，贴地 z=0）以及一座独立放置的中国城市道路悬臂式蓝底白字指示牌立柱与红绿灯杆组，比例真实，原点贴地 z=0。',
  },
  {
    id: 'ergao_arch_window_motto_stone',
    title: '二高红砖拱窗立面模块与校训花岗岩刻石',
    desc: '本溪市第二高级中学（太子城校区）教学楼红砖拱形双层窗（含白色欧式窗套、拱顶楔石、窗台滴水线、深灰玻璃反射、铝合金分格）及一旁的花岗岩卧式校训刻石（基座台阶级、微倾石碑、倒角抛光边、金色校训条带装饰），米制真实尺寸，原点贴地 z=0。',
  },
  {
    id: 'ergao_basketball_hoop_scoreboard',
    title: '弧形悬臂篮球架与电子计分牌',
    desc: '操场6片绿场用竞赛级弧形悬臂篮球架（加厚方管配重箱、防撞护套、透明钢化玻璃篮板带白/红框线、橙色篮圈、立体圆环网兜编织结构）以及立柱式双面数字电子计分牌（金属遮阳檐、红黄LED分节饰板），原点在底座地面 z=0。',
  },
  {
    id: 'ergao_classroom_podium_desks',
    title: '多媒体智慧讲台与课桌椅套组（带白桌布）',
    desc: '高三(13)班教室核心家具组：现代木纹+深灰金属多媒体讲台（含斜面显示器外壳、鹅颈麦、翻盖键盘槽）+ 2套贴合二高风格的学生课桌椅（带白色垂边桌布裙边、书箱、叠放课本、不锈钢保温杯、可动木质靠背椅），米制精确尺度，原点贴地 z=0。',
  },
  {
    id: 'taizicheng_bus_shelter_lamp',
    title: '太子城公交候车亭与欧式双臂街灯',
    desc: '峪溪街/翠溪路真实比例公交候车亭（弧形磨砂玻璃雨棚、铸铁弧支撑柱、铝合金灯箱广告框、三条木质候车长椅、圆形站牌立柱）及配套的欧式雕花铸铁双臂LED路灯，原点贴地 z=0。',
  },
  {
    id: 'taizicheng_european_spire_crown',
    title: '太子城富虹高层欧式尖顶冠',
    desc: '富虹·太子城住宅高层顶部标志性欧式孟莎斜顶与圆穹尖塔冠（深蓝灰瓦面分缝、米白石材檐口线脚、老虎窗凸出体、金属宝顶与避雷针、屋顶红灯航空障碍基座），适合批量复用在高楼顶部，原点贴在底面 z=0。',
  },
  {
    id: 'canteen_table_serving_window',
    title: '地下-2F食堂长餐桌与保温打饭窗口',
    desc: '本溪二高地下-2层食堂模块化套件：6人位一体连体不锈钢快餐长桌凳（防滑脚垫、圆角浅木/白桌面、分隔小板）+ 1个保温打饭窗口（玻璃防喷挡板、下方6格不锈钢餐盘槽、上方暖色亚克力窗口标牌框架与两盏暖光金属吊灯），原点贴地 z=0。',
  },
  {
    id: 'art_center_grand_piano_easel',
    title: '地下-1F艺术中心三角钢琴与实木画架',
    desc: '二高地下-1层艺术中心核心陈设：亮黑漆面九尺三角钢琴（流线弯曲侧板、撑杆与敞开琴盖、简化黑白琴键阵列、三只带铜轮琴腿、踏板竖琴架、软皮调节琴凳）+ 1架A字实木写生画架（带托盘与带框素描画板），原点贴地 z=0。',
  },
  {
    id: 'ergao_gate_retractable_guardhouse',
    title: '二高电动伸缩门与现代保安门卫亭',
    desc: '南主校门/东临街门用不锈钢交叉电动伸缩门（双排滑轮底座、交叉斜杆桁架、红色LED顶盒机头）+ 现代感玻璃幕墙保安亭（挑檐平顶、灰色铝塑板墙裙、三面观察窗、空调外机、道闸杆），原点贴地 z=0。',
  },
  {
    id: 'ergao_honor_bulletin_board',
    title: '校园红顶宣传栏与高考光荣榜',
    desc: '教学楼前主干道双面玻璃防雨宣传栏（朱红坡檐屋顶、深褐钢柱基座、内部软木底板与错落海报卡片饰块、顶部LED灯条槽），原点贴地 z=0。',
  },
  {
    id: 'corner_shop_shelf_sausage_grill',
    title: '二高文具小卖部货架与烤肠机吧台',
    desc: '东临街门「二高文具·校园小卖部」灵魂道具：三层便利店钢木货架（错落摆放彩色文具盒/饮料瓶/方便面桶几何体）+ 小型收银吧台配透明罩滚轮烤肠机与关东煮汤锅格子，原点贴地 z=0。',
  },
];

const DESIGN_TOPICS = [
  {
    id: 'purple_uniform_spec',
    file: 'purple_uniform_spec.json',
    prompt:
      '基于辽宁省高中典型紫色运动校服与「本溪市第二高级中学（崇德尚美·开智养正）」校风，输出一套可供 Three.js / VRoid Studio / Blender 复用的《二高紫色校服 3D 材质与四季穿搭技术规格书》（JSON），含春夏/秋冬/礼服三套精确HEX色值、领口袖口下摆白/紫拼色条纹比例、校徽SVG绘制指令、布料PBR参数(roughness/metalness/sheen/normal起伏)及与VRoid/Three.js贴图通道映射方案。',
  },
  {
    id: 'genshin_shader_lighting_plan',
    file: 'genshin_shader_lighting_plan.json',
    prompt:
      '对标「海大 Blender 级质感 + 原神氛围」打造《本溪二高 Three.js 次世代轻卡通渲染升级方案》（JSON）：涵盖改进型 Toon/PBR 混合着色、晨昏丁达尔体积光柱、三层 FBM 流动云海与色温联动、操场与太子河水面菲涅耳反射/波纹法线、柔和 1px 法线+深度双通道动画描边、接触阴影与 ACES 曝光曲线、可执行 GLSL 关键片段代码及 60FPS 性能预算分配。',
  },
  {
    id: 'pubg_interaction_and_feel',
    file: 'pubg_interaction_and_feel.json',
    prompt:
      '对标 PUBG 级流畅操控与第一/第三人称沉浸体验，输出《本溪二高开放世界角色操控与交互架构方案》（JSON）：含第三人称↔第一人称(FPP)丝滑切换、蹲/趴/冲刺/翻越低矮栏杆攀爬状态机、耐力条与呼吸晃动曲线、材质区分脚步声(塑胶跑道/水泥/瓷砖/草地/金属楼梯)的 Web Audio 合成参数、准星与 E 键可交互物高亮描边、室内狭窄走廊防穿墙弹簧臂相机参数。',
  },
  {
    id: 'overture_city_upgrade_blueprints',
    file: 'overture_city_upgrade_blueprints.json',
    prompt:
      '为本溪明山+平山 5,126 栋 Overture Maps 城景建筑群设计程序化立面分类着色与夜景亮窗升级方案（JSON）：按住宅多层/富虹欧式高层/商业底商/学校医院/工业铁路/沿河地标 6 大类，给出白天墙顶配色盘、夜间随机亮窗概率与暖/冷色温分布、屋顶附属物（水箱/女儿墙/航空障碍灯/招牌）、GLSL shader 窗格算法完整代码及保持 Single DrawCall 60FPS 的 instancing 优化参数。',
  },
  {
    id: 'ergao_deep_npcs',
    file: 'ergao_deep_npcs.json',
    prompt:
      '为「本溪市第二高级中学（太子城校区）3D开放世界」设计 20 位极具真实东北校园烟火气的 NPC 档案（JSON数组）：涵盖 2024届高三(13)班与(5)班同学、各科老师、地下-2F食堂窗口阿姨/大叔、地下-1F艺术中心老师、校门保安、狮子托管与二高文具小卖部刘叔、太子城社区居民。每人含 id/name/role/location/purpleUniformNotes/personality/greeting/topics(5个)/hiddenMemoryQuest。',
  },
  {
    id: 'benxi_landmarks_80',
    file: 'benxi_landmarks_80.json',
    prompt:
      '为「本溪市明山区 & 平山区 6km×5.5km 开放世界」生成 40 个真实地标与街区探索点百科（JSON数组），涵盖太子城1/2/4期、别墅区、峪溪街、翠溪路、华溪路、滨河北/南路、太子河斜拉大桥、枫叶广场、富虹国际酒店、消防路老校区、本溪站、平山商业圈、沈丹铁路等。每条含 id/name/district/category/description(150字内真实人文介绍)/gameplayEvent/lightingMood/npcRumor/collectibleItem。',
  },
  {
    id: 'campus_quests_chain',
    file: 'campus_quests_chain.json',
    prompt:
      '设计一套「重返2024届高三(5)班与(13)班」大型开放世界剧情任务链（JSON，15个主线+支线任务，串起操场6片绿篮球场投篮→地下-2F食堂→地下-1F艺术中心弹钢琴/素描→1-5F教学楼探索→天台风之翼滑翔→东临街门小卖部烤肠→狮子托管回忆→富虹太子城社区→太子河斜拉大桥看晚霞）。每条含 id/title/chapter/startNpc/location/steps/dialogues/reward/easterEgg。',
  },
  {
    id: 'ambient_audio_and_radio',
    file: 'ambient_audio_and_radio.json',
    prompt:
      '为本溪二高太子城开放世界设计校园广播站台本与分区域环境音效配置（JSON）：含早读铃声/课间操广播/午休食堂电台/晚自习放学铃/雨夜太子城城市环境音/商业街叫卖与车流/太子河流水声，附带 Web Audio API 零外部素材程序化合成参数与 12 段温暖幽默的「2024届校友校园广播稿」。',
  },
];

const CODE_MODULES = [
  {
    id: 'gta_vehicle_and_minimap',
    file: 'gtaVehicleAndMinimap.ts',
    desc: 'GTA-6 级电动踏板车骑行物理（Q召唤/切换九号电驴与鬼火踏板、F丝滑上下车、W/S油门刹车惯性滑行、A/D速度相关车身压弯转向、KM/H实时速度与刻度条数据）+ Canvas2D 圆形旋转小地图与 N 指北针/蓝黄导航路径/动态路名渲染器。',
  },
  {
    id: 'city_traffic_manager',
    file: 'cityTrafficManager.ts',
    desc: '本溪主干道活城市 AI 车流与行人管理器：基于路网折线路径点的 InstancedMesh 移动家用汽车/电动车车流（沿双向车道循环、遇红灯减速停车）+ 人行道走动 NPC 队列，保持单/低 DrawCall 稳跑 60FPS。',
  },
  {
    id: 'overture_night_windows_shader',
    file: 'overtureNightWindowsShader.ts',
    desc: '针对 Three.js Single DrawCall 5,126 栋本溪 Overture Maps 城市建筑群的独立 ShaderMaterial 工厂：白天分 6 大类城市肌理着色，夜晚实现世界坐标网格程序化暖/冷亮窗、窗帘暗格、楼顶红灯呼吸与距离雾融合。',
  },
  {
    id: 'tyndall_godrays_pass',
    file: 'tyndallGodrays.ts',
    desc: '用于 Three.js 的轻原神风格晨昏丁达尔体积光柱与空气浮尘粒子模块，支持昼夜时间参数联动、性能友好零后期重开销，可直接挂载进校园场景。',
  },
  {
    id: 'taizi_river_stylized_water',
    file: 'stylizedWater.ts',
    desc: '太子河与雨夜操场积水通用风格化水面 Shader 模块（GLSL + TypeScript）：双层滚动波纹法线、菲涅耳天空反射、高光碎金、浅水岸边泡沫。',
  },
  {
    id: 'pubg_footstep_audio_engine',
    file: 'footstepAudioEngine.ts',
    desc: '零外部音频文件的 Web Audio API 材质区分脚步声与环境音效合成器：塑胶跑道/水泥/瓷砖/草地/金属楼梯/水洼 6 种材质、走/跑/蹲/跳落地音、校园广播钟声。',
  },
  {
    id: 'ergao_purple_uniform_texture_gen',
    file: 'purpleUniformTextureGen.ts',
    desc: '使用 HTML5 Canvas2D 程序化绘制本溪二高标志性紫色运动校服纹理与法线贴图（含校徽、白紫几何拼色、拉链、布料经纬暗纹），可直接覆盖至 VRoid 模型材质。',
  },
  {
    id: 'pubg_vault_camera_controller',
    file: 'vaultAndFppHelpers.ts',
    desc: '独立 TypeScript 辅助模块：第一/第三人称弹簧臂防穿墙射线检测、耐力条体力恢复曲线、低矮栏杆翻越弧线插值与镜头呼吸微晃数学工具。',
  },
];

function buildBlenderPrompt(asset, round, outGlbPath) {
  const escapedGlb = outGlbPath.replace(/\\/g, '/');
  return [
    `请用 Blender 4.2.9 LTS 的 \`bpy\` Python API 为「${asset.title}」编写一份**可直接无头运行并导出高质量 .glb** 的完整建模脚本。`,
    `资产细节要求：${asset.desc}`,
    `当前为第 ${round} 轮精细化迭代，请继续提升倒角细节、结构层次、材质质感与比例真实性。`,
    `硬性 Blender 4.2 API 兼容规范（务必遵守，否则运行必报错）：`,
    `1. 脚本开头清空默认场景：\`bpy.ops.wm.read_factory_settings(use_empty=True)\``,
    `2. 所有尺寸单位为米（m），最终模型底部贴地（min Z ≈ 0），面朝 +Y 或 -Y，无巨大偏离原点的悬浮散件。`,
    `3. 材质一律用节点 \`Principled BSDF\`：只使用 Blender 4.2 合法输入名 \`Base Color\`、\`Metallic\`、\`Roughness\`、\`IOR\`、\`Alpha\`、\`Emission Color\`、\`Emission Strength\`、\`Coat Weight\`；**严禁**使用 3.x 已移除的 \`Specular\`、\`Clearcoat\`、\`Subsurface Color\` 或 \`mesh.use_auto_smooth\`。`,
    `4. 平滑着色只用 \`bpy.ops.object.shade_smooth()\` 或逐面设置 \`poly.use_smooth = True\`，倒角可用 \`BEVEL\` 修改器并 \`segments=2\`。`,
    `5. 使用 \`bmesh\` 或 \`bpy.ops.mesh.primitive_*_add\` 构建多部件精细几何，适当控制总三角面数在 1,500–25,000 之间，结构精致不卡顿。`,
    `6. 避免对空选择集调用 \`bpy.ops.object.mode_set\` 或未确认上下文的 \`transform_apply\`；推荐先确保对象处于 OBJECT 模式且已选中。`,
    `7. 脚本结尾必须导出 GLB 到准确路径：`,
    `   \`os.makedirs(os.path.dirname(r"${escapedGlb}"), exist_ok=True)\``,
    `   \`bpy.ops.export_scene.gltf(filepath=r"${escapedGlb}", export_format='GLB', use_selection=False, export_apply=True, export_yup=True)\``,
    `8. **只输出一个 \`\`\`python ... \`\`\` 代码块**，不要在代码块外掺杂长段解释。`,
  ].join('\n');
}

async function runBlenderWorker(workerId, startIndex, initDelayMs = 0) {
  if (initDelayMs > 0) await new Promise((r) => setTimeout(r, initDelayMs));
  const workerTag = `W${workerId}-BLENDER`;
  let round = 0;
  while (true) {
    const ctrl = await waitUntilAllowed(workerId);
    const asset = BLENDER_ASSETS[(startIndex + round) % BLENDER_ASSETS.length];
    round++;
    const tag = `${asset.id}_w${workerId}_r${round}`;
    const outGlbPath = path.join(MODELS_OUT_DIR, `${asset.id}.glb`);
    const scriptPath = path.join(SCRIPTS_OUT_DIR, `${tag}.py`);
    log(`[${workerTag}] START ${tag} (stream=true, reasoning_effort=high, maxTokens=${ctrl.maxTokens})`);

    try {
      let messages = [
        {
          role: 'system',
          content:
            '你是顶尖 Blender 4.2.9 LTS 技术美术与硬表面程序化建模工程师。只输出零报错、结构精致、PBR材质逼真、符合 Blender 4.2 API 规范的 bpy Python 脚本。',
        },
        {
          role: 'user',
          content: buildBlenderPrompt(asset, round, outGlbPath),
        },
      ];

      let succeeded = false;
      for (let fixTry = 0; fixTry <= 1; fixTry++) {
        const resp = await callGdouChat({
          worker: workerTag,
          task: `blender_w${workerId}_${asset.id}_r${round}_t${fixTry}`,
          messages,
          temperature: fixTry === 0 ? 0.35 : 0.15,
          maxTokens: ctrl.maxTokens,
          reasoningEffort: 'high',
          stream: true,
          idleTimeoutMs: 180000,
          retries: 0,
        });

        const u = resp.usage || {};
        const code = extractPythonCode(resp.content);
        if (!code) {
          log(`[${workerTag}] WARN ${tag} try=${fixTry} 未提取到有效 Python 代码 | total=${u.total_tokens || 0} (reasoning=${u.reasoning_tokens || 0})`);
          if (fixTry === 0) {
            messages = [
              ...messages,
              { role: 'assistant', content: String(resp.content || '').slice(0, 4000) },
              { role: 'user', content: '上一条回复没有提取到完整的 ```python ... ``` bpy 脚本，请只输出一个完整的、符合 Blender 4.2 的 Python 代码块，并在结尾调用 export_scene.gltf 导出 GLB。' },
            ];
            continue;
          }
          break;
        }

        fs.writeFileSync(scriptPath, code, 'utf8');
        const tmpGlbBefore = fs.existsSync(outGlbPath) ? fs.statSync(outGlbPath).mtimeMs : 0;
        const bRes = await runBlender(scriptPath, 180000);
        const statAfter = fs.existsSync(outGlbPath) ? fs.statSync(outGlbPath) : null;
        const freshOk = bRes.code === 0 && statAfter && statAfter.size > 1024 && statAfter.mtimeMs > tmpGlbBefore;

        if (freshOk) {
          const kb = (statAfter.size / 1024).toFixed(1);
          updateManifest({
            id: asset.id,
            title: asset.title,
            glb: `/models/generated/${asset.id}.glb`,
            sizeBytes: statAfter.size,
            worker: workerId,
            round,
            script: path.basename(scriptPath),
            updatedAt: new Date().toISOString(),
          });
          log(
            `[${workerTag}] OK ${tag} -> ${asset.id}.glb (${kb} KB) | total=${u.total_tokens || 0} (reasoning=${u.reasoning_tokens || 0}) | ${(resp.elapsedMs / 1000).toFixed(1)}s`
          );
          succeeded = true;
          break;
        }

        const errTail = `${bRes.stderr || ''}\n${bRes.stdout || ''}`.trim().slice(-1800);
        log(`[${workerTag}] FAIL ${tag} try=${fixTry} code=${bRes.code} | err=${errTail.replace(/\s+/g, ' ').slice(0, 260)}`);
        if (fixTry === 0) {
          messages = [
            ...messages,
            { role: 'assistant', content: `\`\`\`python\n${code}\n\`\`\`` },
            {
              role: 'user',
              content: `刚才的脚本在 Blender 4.2.9 LTS 无头执行时失败（exit=${bRes.code}），报错日志尾部如下：\n\`\`\`\n${errTail}\n\`\`\`\n请彻底修复所有错误并重新输出完整可执行的单个 \`\`\`python ... \`\`\` 代码块（注意输出路径保持 ${outGlbPath.replace(/\\/g, '/')}）。`,
            },
          ];
        }
      }

      await new Promise((r) => setTimeout(r, succeeded ? 1200 : 5000));
    } catch (err) {
      const msg = String(err?.message || err);
      log(`[${workerTag}] ERR ${tag}: ${msg}`);
      const isLimit = /429|quota|budget|limit|rate/i.test(msg);
      await new Promise((r) => setTimeout(r, isLimit ? jittered429WaitMs() : 8000));
    }
  }
}

async function runDesignWorker(workerId, startIndex, initDelayMs = 0) {
  if (initDelayMs > 0) await new Promise((r) => setTimeout(r, initDelayMs));
  const workerTag = `W${workerId}-DESIGN`;
  let round = 0;
  while (true) {
    const ctrl = await waitUntilAllowed(workerId);
    const topic = DESIGN_TOPICS[(startIndex + round) % DESIGN_TOPICS.length];
    round++;
    const tag = `${topic.id}_w${workerId}_r${round}`;
    const worldSummary = getWorldFilesSummary();
    log(`[${workerTag}] START ${tag} (stream=true, reasoning_effort=high, maxTokens=${ctrl.maxTokens})`);
    try {
      const resp = await callGdouChat({
        worker: workerTag,
        task: `turbo_design_${tag}`,
        messages: [
          {
            role: 'system',
            content:
              '你是《本溪二高·太子城》3D开放世界的首席渲染架构师、玩法策划与美术总监。请深度思考并输出极度详实、结构严谨、可直接落地的 JSON 方案与代码片段。',
          },
          {
            role: 'user',
            content: `当前项目 E:\\Benxi3D\\web\\src\\world\\ 已有模块：${worldSummary}。\n\n${topic.prompt}\n（这是第 ${round} 轮强化深挖版本，请比上一版更细、更具工程可执行性，并避免空泛套话。）`,
          },
        ],
        temperature: 0.6,
        maxTokens: ctrl.maxTokens,
        reasoningEffort: 'high',
        stream: true,
        idleTimeoutMs: 180000,
        retries: 0,
      });

      const outPath = path.join(DATA_OUT_DIR, topic.file);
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
      const tmpOut = `${outPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpOut, JSON.stringify(record, null, 2), 'utf8');
      fs.renameSync(tmpOut, outPath);

      const histFile = path.join(DATA_OUT_DIR, '_history', `${tag}.json`);
      fs.writeFileSync(histFile, JSON.stringify(record, null, 2), 'utf8');

      const u = resp.usage || {};
      log(
        `[${workerTag}] DONE ${tag} | total=${u.total_tokens || 0} (reasoning=${u.reasoning_tokens || 0}) | ${(resp.elapsedMs / 1000).toFixed(1)}s -> ${topic.file}`
      );
      await new Promise((r) => setTimeout(r, 1200));
    } catch (err) {
      const msg = String(err?.message || err);
      log(`[${workerTag}] ERR ${tag}: ${msg}`);
      const isLimit = /429|quota|budget|limit|rate/i.test(msg);
      await new Promise((r) => setTimeout(r, isLimit ? jittered429WaitMs() : 8000));
    }
  }
}

async function runCodeWorker(workerId, initDelayMs = 0) {
  if (initDelayMs > 0) await new Promise((r) => setTimeout(r, initDelayMs));
  const workerTag = `W${workerId}-CODE`;
  let round = 0;
  while (true) {
    const ctrl = await waitUntilAllowed(workerId);
    const mod = CODE_MODULES[round % CODE_MODULES.length];
    round++;
    const tag = `${mod.id}_w${workerId}_r${round}`;
    const worldSummary = getWorldFilesSummary();
    log(`[${workerTag}] START ${tag} (stream=true, reasoning_effort=high, maxTokens=${ctrl.maxTokens})`);
    try {
      const resp = await callGdouChat({
        worker: workerTag,
        task: `turbo_code_${tag}`,
        messages: [
          {
            role: 'system',
            content:
              '你是顶尖 Three.js + TypeScript + GLSL 渲染工程师，精通原神风格化着色、PUBG 手感与 60FPS WebGL 性能优化。请输出可直接编译合入项目的完整 TypeScript 模块（仅输出一个 ```ts ... ``` 代码块）。',
          },
          {
            role: 'user',
            content: `当前项目 E:\\Benxi3D\\web\\src\\world\\ 已有模块：${worldSummary}。\n请编写独立模块 \`${mod.file}\`（第 ${round} 轮强化版本）：\n${mod.desc}\n要求：TypeScript 严格类型、零外部 CDN/贴图依赖、暴露清晰的创建/更新/dispose 方法与默认配置。`,
          },
        ],
        temperature: 0.35,
        maxTokens: ctrl.maxTokens,
        reasoningEffort: 'high',
        stream: true,
        idleTimeoutMs: 180000,
        retries: 0,
      });

      const code = extractCodeBlock(resp.content);
      const outPath = path.join(CODE_OUT_DIR, mod.file);
      const tmpOut = `${outPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpOut, code, 'utf8');
      fs.renameSync(tmpOut, outPath);

      const histPath = path.join(DATA_OUT_DIR, '_history', `${tag}.ts`);
      fs.writeFileSync(histPath, code, 'utf8');

      const u = resp.usage || {};
      log(
        `[${workerTag}] DONE ${tag} | total=${u.total_tokens || 0} (reasoning=${u.reasoning_tokens || 0}) | ${(resp.elapsedMs / 1000).toFixed(1)}s -> code_modules/${mod.file}`
      );
      await new Promise((r) => setTimeout(r, 1200));
    } catch (err) {
      const msg = String(err?.message || err);
      log(`[${workerTag}] ERR ${tag}: ${msg}`);
      const isLimit = /429|quota|budget|limit|rate/i.test(msg);
      await new Promise((r) => setTimeout(r, isLimit ? jittered429WaitMs() : 8000));
    }
  }
}

const initCtrl = readControl();
log(
  `Turbo Blender Forge V2 STARTED (5 hot-controlled slots, targetWorkers=${initCtrl.targetWorkers}, paused=${initCtrl.paused}, maxTokens=${initCtrl.maxTokens}, stream=true, ALWAYS reasoning_effort=high, blender=${fs.existsSync(BLENDER_EXE)})`
);

Promise.all([
  runBlenderWorker(1, 0, 0),
  runBlenderWorker(2, 5, 2500),
  runDesignWorker(3, 0, 5000),
  runDesignWorker(4, 4, 7500),
  runCodeWorker(5, 10000),
]).catch((e) => {
  log(`FATAL: ${e.message}`);
  process.exit(1);
});
