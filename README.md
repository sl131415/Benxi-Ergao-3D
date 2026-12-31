<div align="center">

<img src="./docs/images/app-icon.png" width="112" height="112" alt="Benxi-Ergao-3D 风格化纪念徽标" />

# 本溪二高太子城 3D 开放世界（Benxi-Ergao-3D）

**把一座真实可走、可进、可开、可打的东北高中双区五校山城，装进浏览器**

*1:1 东临街真校门 · 1–5F 教学楼与 -2F/-1F 地下互通 · 5,440 栋 Overture 真楼 + AWS 真 DEM · 三车驾驶 · GTA × 轻原神无双校园格斗 · 18 点全城传送*

[![Version](https://img.shields.io/badge/Version-v1.0.0-7C3AED?style=flat-square&logo=github)](https://github.com/sl131415/Benxi-Ergao-3D/releases/tag/v1.0.0)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-06B6D4?style=flat-square&logo=githubpages&logoColor=white)](https://sl131415.github.io/Benxi-Ergao-3D/)
[![FPS](https://img.shields.io/badge/WebGL-73--84%20FPS-10B981?style=flat-square&logo=webgl&logoColor=white)](#实测性能与三档画质)
[![Overture](https://img.shields.io/badge/Overture%20Maps-5%2C440%20Buildings-F59E0B?style=flat-square)](#核心特性)
[![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/sl131415/Benxi-Ergao-3D/actions)
[![Pages](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/pages.yml?branch=main&style=flat-square&label=Pages)](https://github.com/sl131415/Benxi-Ergao-3D/actions/workflows/pages.yml)
[![License](https://img.shields.io/badge/License-MIT-34D399?style=flat-square)](LICENSE)
[![Author](https://img.shields.io/badge/Author-SLZ-1C1C1E?style=flat-square&logo=github&logoColor=white)](#作者与联系)
[![Contact](https://img.shields.io/badge/Contact-3179382863%40qq.com-0A84FF?style=flat-square&logo=maildotru&logoColor=white)](mailto:3179382863@qq.com)

[**简体中文**](README.md) · [**English**](README_EN.md) · [**在线试玩**](https://sl131415.github.io/Benxi-Ergao-3D/) · [**架构说明**](docs/ARCHITECTURE.md) · [**更新日志**](docs/CHANGELOG.md) · [**Releases**](https://github.com/sl131415/Benxi-Ergao-3D/releases)

<br />

<img src="./docs/images/hero-banner.png" width="100%" alt="本溪开放世界 3D v1.0.0 Hero Banner" />

</div>

---

## 为什么做这个项目？

很多校园 3D 演示只是「远看一圈盒子」，**进不去教室、走不出校门、也没有真实城市地形和互动玩法**。**Benxi-Ergao-3D `v1.0.0`** 以 **本溪市第二高级中学（太子城校区）** 为起点，打通 **明山区（本溪二高 · 太子城 · 滨河 · 大峪一中）⇄ 平山区三校片区（本溪高中 · 本溪市实验中学 · 本溪市展望学校）**，融合 **OSM + Overture Maps + AWS Terrarium 真 DEM + Blender 4.2 + `@pixiv/three-vrm`**，做出一个打开浏览器就能 **走、飞、开、打、传送** 的开源 3D 开放世界。

| 对比维度 | 普通校园 3D 网页 | 封闭引擎 Demo | **Benxi-Ergao-3D v1.0.0** |
| :--- | :---: | :---: | :---: |
| 部署与试玩门槛 | ✅ 浏览器打开 | ❌ 数 GB 客户端 | ✅ **纯静态 GitHub Pages 直开 / 本地一键起** |
| 覆盖校区规模 | 单一简化盒子 | 单一小场景 | ✅ **双区五校 + 6×5.5 km 真山谷 + 2,692m 连线** |
| 1–5F 室内与地下 | ❌ 实心方块 | ⚠️ 部分可进 | ✅ **全楼道教室 + -2F 食堂/篮球馆 ↔ -1F 艺术中心** |
| 城景与真实地形 | ❌ 虚构平地 | ⚠️ 手工远景 | ✅ **AWS 真 DEM + 5,440 栋 Overture 真楼单 DrawCall** |
| 载具与传送 | ❌ 纯步行 | ⚠️ 简易移动 | ✅ **九号/鬼火/辽E 三车驾驶 + 18 点全城传送 (`M`)** |
| 动作与战斗玩法 | ❌ 无 | ⚠️ 单调交互 | ✅ **无双校园格斗 2.0 + 全城行人/剧情 NPC 均可受击** |
| 性能与画质控制 | 易卡顿掉帧 | 依赖独显 | ✅ **6 真灯虚拟池 · 73–84 FPS · 三档画质切换** |
| 开源与隐私安全 | — | — | ✅ **MIT · 零密钥 · 零个人隐私入库** |

---

## 实机渲染画廊

> 以下全部画面均直接截取自本仓库 Three.js 实时渲染（无 PS · 无概念图）。楼体建筑、可步入教室、地下空间、真实山城与特色玩法分区大画幅全量展示：

### 1. 校园楼体与 1:1 真校门
![校园楼体与 1:1 真校门](./docs/images/showcase-architecture.png)

### 2. 可步入教室与地下双层空间
![可步入教室与地下双层空间](./docs/images/showcase-interiors.png)

### 3. 双区五校真 DEM 与本溪山城
![双区五校真 DEM 与本溪山城](./docs/images/showcase-city.png)

### 4. 特色玩法：无双校园格斗 2.0 与三车驾驶
![特色玩法：无双校园格斗 2.0 与三车驾驶](./docs/images/showcase-gameplay.png)

<details>
<summary>点击展开 12 张独立 1280×720 原图画廊</summary>

<br />

| 晴空红砖主楼 · 1–5F 全楼道教室可进入 | 雨夜霓虹教学楼 · 发光玻璃楼梯塔 |
| :---: | :---: |
| ![晴空红砖主楼](./docs/images/gallery/01_campus_day.jpg) | ![雨夜霓虹教学楼](./docs/images/gallery/02_campus_rain.jpg) |
| **东临街 1:1 真校门（白天）** | **东临街 1:1 真校门（雨夜灯箱）** |
| ![东临街 1:1 真校门白天](./docs/images/gallery/03_east_gate_day.jpg) | ![东临街 1:1 真校门雨夜](./docs/images/gallery/04_east_gate_rain.jpg) |
| **高三(13)班实景教室（前视）** | **高三(13)班实景教室（后视 · 储物柜/班主任）** |
| ![高三13班教室前视](./docs/images/gallery/05_class13_front.jpg) | ![高三13班教室后视](./docs/images/gallery/06_class13_back.jpg) |
| **地下 -1F 艺术中心 · 画架 / 油画 / 三角钢琴** | **地下 -2F 室内篮球馆 · 精装桁架与记分牌** |
| ![地下 -1F 艺术中心](./docs/images/gallery/07_b1_art_center.jpg) | ![地下 -2F 室内篮球馆](./docs/images/gallery/08_b2_gym.jpg) |
| **平山三校片区 · 真 DEM 山城全景** | **金色晚霞 · 枫叶广场与 Blender 红枫碑** |
| ![平山三校真 DEM 山城全景](./docs/images/gallery/09_pingshan_dem.jpg) | ![金色晚霞枫叶广场](./docs/images/gallery/10_maple_plaza.jpg) |
| **辽E 微型电车 · 峪溪街烟火商业街** | **无双校园格斗 2.0 · 紫气东来终极奥义** |
| ![辽E 微型电车与商业街](./docs/images/gallery/11_liao_e_street.jpg) | ![无双校园格斗紫气东来](./docs/images/gallery/12_combat_ult.jpg) |

</details>

---

## 核心特性

1. **1:1 东临街真校门 & PUBG 式立体校园**：
   - 按实拍照片精准复刻东临街正门（`u=125.8, v=67`，14m 门洞真正贯通 1F 外墙与围墙）：花岗岩双石柱 + 红底金边竖排灯箱、不锈钢交叉伸缩门、7 颗球形石墩、黄色禁停网格、红砖教学楼东立面与 6F 米白收冠、深蓝灰玻璃楼梯塔及钢拉杆透明玻璃雨棚。
   - **1–5F 全楼道与教室可步行进入**；**地下 -2F 学生食堂·标准室内篮球馆 ↔ -1F 艺术中心**（画廊、画架、三角钢琴）通过内部大楼梯无缝互通，`verify_paths.mjs` 实走 **5/5 全 PASS**。
2. **双区五校真城级 GIS 开放世界**：
   - **明山区（主入口 `index.html`）**：6 km × 5.5 km 真实山谷，接入 **AWS Terrarium 256×256 真 DEM**（太子河床压低至定水位 `-11.85m` 以下 + 法线滚动水面）、Esri z17 遮罩卫星底图、**5,474 栋 Overture Maps 真实建筑轮廓**（剔除冲突 34 栋后渲染 **5,440 栋**，单 DrawCall 合并并带白天/夜间窗格贴图），并经 **2,692m** 连线道路与峪溪桥直达 **大峪一中**。
   - **平山区三校片区（独立入口 `pingshan.html`）**：涵盖 **本溪市高级中学**、**本溪市实验中学**、**本溪市展望学校** 共 13 栋风格化校舍 + 3 座跑道操场，已接入 `pingshan_dem.json` 真起伏地形、`sat_pingshan.jpg` 正射贴图与 `open_osm_pingshan.json` 单 DrawCall 周边城景。
3. **18 点全城统一传送系统（`M` 键）**：
   - 三页签统一面板覆盖 **明山校园 8 点 / 太子城与大峪 6 点 / 平山三校 4 点**，支持右上按钮、`M` 键、点击小地图与 URL `?spawn=` 直降；明山 ⇄ 平山通过校车过渡动画无缝跨区切换（不硬拼地形瓦片）。
4. **GTA × 轻原神「无双校园格斗 2.0」**：
   - **全员多关节真人形 + 零血腥动漫切磋**：鬼火精神小伙、散打社学长、体育课搏击教练、太极扫地僧老大爷 4 名对手全部采用 `buildAnimeCharacter()` 真多关节骨骼驱动（待机/迈步/蓄力/挥拳/眩晕/倒地）。
   - **全城人人可打**：33 名 `InstancedMesh` 街头行人 + 6 名剧情 NPC 均可被击飞、冒星、吐槽并在 5 秒后自动复位，不破坏 `E` 对话与主线任务。
   - **爽感连招与默认无双模式**：`J`/左键疯狂拳击、`K`/右键扇大嘴巴子破防、`1` 木叶旋风踢、`2` 螺旋丸/千鸟突刺、`3` 终极奥义「二高紫气东来」（6 道冲天紫色雷柱 + 单 `K.O.!!`）、`L` 瞬身闪避、`Alt` 格挡/完美弹反；默认开启 **「⚡ 无双模式」**（无限血/精力/怒气，极速 CD），可一键切回竞技模式。
5. **辽E / 九号 / 鬼火三车驾驶 + 烟火商业街 + 9 阶段主线**：
   - `Q` 循环召唤 **九号电动车 / 鬼火踏板 / 辽E 微型纯电小车**，四轮独立滚动转向、四角碰撞、侧倾悬挂、转向灯、刹车灯、`H` 喇叭与引擎声。
   - 峪溪街 8 块招牌、条纹遮阳棚、红灯笼与 5 个消费摊位（吃烤豆皮/煎饼果子得加速 buff），搭配 9 阶段限时主线任务与手机横竖屏完整触屏层（`verify_touch.mjs` **27/27 PASS**）。
6. **深度 WebGL 性能治理与三档画质**：
   - 虚拟灯池（`lightPool.ts`）将 **104 盏常驻点光源压至固定 6 盏物理 `PointLight`**，单遍深度 `AnimeOutlinePass` 描边 + 半分辨率 `UnrealBloomPass` + 静态合批 + 阴影预算 ≤110。
   - 右上角内置 **「极速 / 均衡 / 轻原神」** 三档画质开关（`localStorage` 持久化 + `?quality=low|med|high`）。
7. **Blender 4.2 原创 `.glb` + 真 VRoid `.vrm` + 可选 AI NPC**：
   - 内置 Blender 4.2 精雕地标与载具/摊位 `.glb`；支持 `@pixiv/three-vrm` 实时头发物理与网页热导入（缺省自动回退内置动漫角色）；本地可选配置任意 OpenAI 兼容接口解锁 6 位 AI 校园 NPC 对话。

---

## 实测性能与三档画质

> 测试环境：无头 Edge 1280×720（ANGLE D3D11），全量 `scene.traverse` 统计；相比 `v0.15.0` 的 `71.2s / 18.1 FPS` 已实现质变。

| 指标 | v0.15.0 优化前 | **v1.0.0 正式版** | 门禁 / 说明 |
| :--- | :---: | :---: | :--- |
| 物理 `PointLight` | 104 盏 | **6 盏** | ✅ ≤ 8（虚拟灯池按距调度） |
| 投射阴影物体 `shadowCasters` | 948 | **110** | ✅ ≤ 120（动态预算裁剪） |
| 平均稳态帧率 `FPS` | 18.1 | **73–84 FPS** | ✅ ≥ 55（流畅 60+ 体验） |
| 新增战斗 `PointLight` / `CanvasTexture` | — | **0 / 0** | ✅ 预分配对象池复用 |
| 自动化回归 | — | **paths 5/5 · touch 27/27 · pingshan 16/16** | ✅ 0 runtime errors |

| 画质档位 | URL 参数 | 渲染 DPR | 泛光 Bloom | 草地密度 | 适用场景 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| 极速 | `?quality=low` | `1.0` | 关闭 | 50% | 核显笔记本 / 老旧手机 |
| 均衡（默认） | `?quality=med` | `≤ 1.5` | 半分辨率中等 | 75% | 主流电脑与平板 |
| 轻原神 | `?quality=high` | `≤ 2.0` | 全强度柔和泛光 | 100% | 独显 PC 高清截图与体验 |

---

## 系统架构

```mermaid
flowchart LR
    GIS["真实 GIS 数据源<br/>OSM + Overture Maps + AWS DEM"] --> SD["web/public/static-data/<br/>5,440 栋真楼 + DEM + 卫星瓦片"]
    BLD["Blender 4.2 LTS<br/>地标 / 载具 / 摊位脚本"] --> GLB["web/public/models/**/*.glb<br/>manifest.json 自动挂载"]
    SD --> MAIN["明山区入口 index.html<br/>(6×5.5 km · 真校门 · 地下双层 · 大峪)"]
    SD --> PS["平山区入口 pingshan.html<br/>(真 DEM · 本高 / 实验 / 展望)"]
    GLB --> MAIN
    MAIN <--> TP["18 点统一传送 teleportRegistry<br/>校车跨区 + ?spawn="]
    TP <--> PS
    MAIN --> CORE["LightPool(6 真灯) · 单遍 PostFx<br/>静态合批 · 三档画质 · Combat 2.0"]
    CORE --> PAGES["GitHub Pages 纯静态托管<br/>(.github/workflows/pages.yml)"]
```

---

## 在线试玩 & 5 分钟本地运行

### 在线直开（GitHub Pages）

- **明山区（本溪二高 + 大峪一中 + 格斗/三车）**：`https://sl131415.github.io/Benxi-Ergao-3D/`
- **平山区（本溪高中 / 实验中学 / 展望学校）**：`https://sl131415.github.io/Benxi-Ergao-3D/pingshan.html`

> *提示：仓库已配置 `.github/workflows/pages.yml`。首次在 GitHub 网页端启用 **Settings → Pages → Source: GitHub Actions** 后，每次推送 `main` 均会自动构建并发布最新版。*

### 本地安装与启动

```bash
# 1. 克隆仓库
git clone https://github.com/sl131415/Benxi-Ergao-3D.git
cd Benxi-Ergao-3D

# 2. 安装前后端依赖（Node.js >= 20，推荐 22 / 24）
npm ci
npm --prefix web ci

# 3. （可选）配置 AI NPC 接口密钥；不配置也能 100% 纯前端畅玩
cp .env.example .env.local

# 4. 构建生产包并启动本地服务
npm run build
npm start
```

浏览器打开 **`http://127.0.0.1:3880/`** 即可开玩！

### 常用脚本与 URL 参数

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev:web` | 启动 Vite 前端热更新开发服务器 |
| `npm run build` | 执行 `tsc --noEmit` + 双入口 `vite build` 生产构建 |
| `npm start` | 启动 Express 本地服务（默认端口 `3880`） |
| `npm run check:public` | 开源零泄露安全扫描（密钥、隐私路径、超大文件门禁） |
| `node pipeline/verify_paths.mjs` | 校门/地下/楼梯实走路径验收（5/5） |
| `node pipeline/verify_touch.mjs` | 手机触屏与摇杆自动化验收（27/27） |
| `node pipeline/verify_pingshan.mjs` | 平山三校与跨区传送验收（16/16） |

常用 URL 直达参数：`?quality=low|med|high`（画质）、`?spawn=east_gate|maple_plaza|benxi_high|experimental|zhanwang`（落地出生点）、`?story=1..9`（跳主线阶段）、`?touch=1`（桌面预览手机触屏键位）、`?satregional=0`（关闭外围卫星底图）。

---

## 操控键位表

### 基础漫游、载具与传送

| 按键 | 功能 |
| :--- | :--- |
| `W` `A` `S` `D` | 前后左右移动（支持 1–5F 楼梯、教室与地下 B1/B2 通行） |
| `Shift` | 3 倍速冲刺跑（无限体力） |
| `Space` | 跳跃 / 空中二段展开「风之翼」滑翔 |
| `Q` | 召唤 / 循环切换载具（九号电动车 ↔ 鬼火踏板 ↔ 辽E 微型电车） |
| `F` / `H` | 上车 / 下车；行驶中按 `H` 鸣笛 |
| `M` | 打开 / 关闭 **18 点全城统一传送面板**（也可点右上按钮或小地图） |
| `V` / `U` | 切换视角（第三人称 → 第一人称 → 环视）；`U` 切换紫色校服外套 |
| `E` | 与 NPC 对话、推门、坐下听课、投篮、消费摊位、打卡回忆 |
| `鼠标拖拽` / `滚轮` | 旋转观察视角 / 缩放镜头 |

### 无双校园格斗 2.0

| 按键 | 招式 / 功能 |
| :--- | :--- |
| `J` / `鼠标左键` | 疯狂拳击（连按 / 长按触发高速欧拉连打） |
| `K` / `鼠标右键短击` | 扇大嘴巴子（破防 + 眩晕 1.8s 冒星） |
| `1` | 技能 1：木叶旋风踢（突进击退） |
| `2` | 技能 2：螺旋丸 / 千鸟突刺（粉笔天女散花） |
| `3` | 终极奥义：二高紫气东来（6 道冲天紫雷柱 + 单 `K.O.!!`） |
| `L` / `Alt` | 瞬身闪避（无敌帧）/ 格挡与完美弹反 |
| `⚡ 无双模式` 按钮 | 默认开启（无限血/体力/怒气，0.2s 极速 CD），点击可切回竞技模式 |

> **手机端**：检测到触屏设备时自动启用虚拟摇杆、独立冲刺键、骑行控制键与格斗技能按钮，横竖屏均保留小地图与传送入口。

---

## 路线图（Roadmap）

- [x] **V0.1–V0.15**：真实 OSM 太子城、AWS 真 DEM、`5,440` 栋 Overture 真楼、1–5F 全室内、地下 B1/B2 互通、九号/鬼火/辽E 三车驾驶、商业街烟火气、大峪一中 2,692m 连线、手机触屏完整版
- [x] **V0.16**：明山 Phase 1 性能治理（104→6 真灯、单遍 PostFx、静态合批）、平山三校独立开图、校车跨区传送
- [x] **V0.17**：东临街 1:1 真校门、全城 18 点统一传送面板、校园格斗 1.0
- [x] **V1.0.0（当前正式版 ✅）**：无双校园格斗 2.0（真多关节对手 + 全城 33 行人 & 6 剧情 NPC 均可受击 + 6 道紫雷柱 + 默认无双模式）、平山真 DEM 起伏与单 DrawCall 周边城景、HUD 三档画质开关、旗舰中英 GitHub 主页与 GitHub Pages 自动部署
- [ ] **V1.1.0（规划中）**：平山区接入共用 `PlayerController` / 载具（九号/鬼火/辽E）/ 无双格斗 / 昼夜天气与后处理；四校近景实拍取证与细部建筑精修

---

## 版本更新日志

### v1.0.0 · 2026-12-31「明山满配 · 无双格斗 · 平山真山」
- **双区五校正式封版**：明山区满配开放世界 + 无双校园格斗 2.0（全员可受击）+ 东临街 1:1 真校门 + 18 点传送；平山区真 DEM 地形 + 三校 13 栋校舍 + 单 DrawCall OSM 周边城景。
- **三档画质与触屏避让**：上线 `极速 / 均衡 / 轻原神` 切换（`?quality=low|med|high` + `localStorage` 持久化），校准触屏下无双按钮布局。
- **开源门面与自动部署**：全面重构中英双语 README、重绘 v1.0.0 Hero Banner 与 8 张高清独立画廊图，新增 `.github/workflows/pages.yml` 实现推送即自动发布 GitHub Pages。
- 详尽条目见 [docs/CHANGELOG.md](docs/CHANGELOG.md)。

<details>
<summary>展开历史版本公告（v0.6.0 – v0.17.0）</summary>

- **v0.17.0（2026-12-31）**：东临街真校门 1:1 复刻（`u=125.8, v=67` 开 14m 门洞）、全城 18 点传送面板（`M` 键 + 小地图点击）、校园格斗 1.0（78.14 FPS）。
- **v0.16.0（2026-12-31）**：明山 `PointLight` 104→6 虚拟灯池、单遍 PostFx、静态合批；平山区三校独立开图与校车跨区传送。
- **v0.15.0（2026-12-31）**：删 18 座圆锥假山、载具贴地校准、太子河床压低与法线滚动水面、Overture 白天窗格与卫星底图遮罩、手机触屏完整化。
- **v0.13.0–v0.14.0（2026-12-30）**：枫叶广场 + 富虹饭店 + 大峪一中 2,692m 连线、9 阶段主线任务链、纯静态化改造、AWS 256×256 真 DEM 地形。
- **v0.11.0–v0.12.0（2026-12-30）**：辽E 四轮电车与 AI 精模车流、商业街烟火气、33 人 InstancedMesh 行人、Blender 4.2 载具与摊位 `.glb`。
- **v0.6.0–v0.10.0（2026-12-30）**：首个公开开源版、本溪二高紫色校服 1:1、地下 B1/B2 大扩张、校园围墙 2.0、红砖摩尔纹根治与晚霞环境反射。

</details>

---

## 开源致谢与免责声明

- 地理数据：[OpenStreetMap](https://www.openstreetmap.org/) 贡献者、[Overture Maps Foundation](https://overturemaps.org/)、AWS Terrarium / Copernicus DEM、Esri World Imagery
- 3D 与渲染生态：[Three.js](https://threejs.org/)、[`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm)、[Blender](https://www.blender.org/)、[DuckDB](https://duckdb.org/)、[Vite](https://vitejs.dev/)

> 本项目为非官方校园纪念与 WebGL 图形技术学习开源项目，与任何机构无隶属关系。页面展示的 3D 棱镜风格化纪念徽标为面向非商业开源项目的原创艺术二创（无官方校名文字），并非学校官方原版校徽。格斗玩法为纯动漫风零血腥趣味切磋。如涉及地标/商标相关反馈，欢迎通过 Issue 或邮件联系处理。

---

## 作者与联系

- **Author**：**SLZ**
- **Email**：`3179382863@qq.com`
- **License**：[MIT License](LICENSE)

如果这个项目让你想起了自己的高中校园或家乡街道，欢迎点一颗 **Star ⭐** 支持一下！
