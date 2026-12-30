<div align="center">

<img src="docs/images/app-icon.png" width="112" height="112" alt="Benxi-Ergao-3D Icon" />

# 本溪二高太子城 3D 开放世界（Benxi-Ergao-3D）

**把一座真实可走、可进、可飞的东北高中与 6 km × 5.5 km 山城，装进浏览器**

*1–5F 教学楼全楼道与教室可进入 · 地下 -2F 食堂 ↔ -1F 艺术中心互通 · Overture 5,126 栋本溪真实建筑 · 真 VRoid `.vrm` 物理主角 · Blender 4.2 原创地标 · 轻原神描边与云海*

[![Version](https://img.shields.io/badge/Version-v0.12.0-06B6D4?style=flat-square&logo=github)](https://github.com/sl131415/Benxi-Ergao-3D/releases/tag/v0.12.0)
[![Author](https://img.shields.io/badge/Author-SLZ-1C1C1E?style=flat-square&logo=github&logoColor=white)](#作者与联系)
[![Contact](https://img.shields.io/badge/Contact-3179382863%40qq.com-0A84FF?style=flat-square&logo=maildotru&logoColor=white)](mailto:3179382863@qq.com)
[![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Overture](https://img.shields.io/badge/Overture%20Maps-5%2C126%20Buildings-F59E0B?style=flat-square)](#核心特性)
[![CI](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/sl131415/Benxi-Ergao-3D/actions)
[![License](https://img.shields.io/badge/License-MIT-34D399?style=flat-square)](LICENSE)

[**简体中文**](README.md) · [**English**](README_EN.md) · [**架构说明**](docs/ARCHITECTURE.md) · [**更新日志**](docs/CHANGELOG.md) · [**Releases**](https://github.com/sl131415/Benxi-Ergao-3D/releases)

<br />

<img src="docs/images/hero-banner.png" width="100%" alt="本溪二高太子城 3D 开放世界 Hero Banner" />

</div>

---

## 为什么做这个项目？

很多校园 3D 演示只是「远看一圈盒子」，**进不去教室、走不出校门、也没有真实的周边城市地理数据**。本项目以**本溪市第二高级中学（太子城校区）**为原点，融合 **OSM + Overture Maps + Copernicus DEM + Blender 4.2 + `@pixiv/three-vrm`**，打造一个**打开浏览器就能真正“走回母校与城市”的立体开放世界**。

| 对比维度 | 普通校园 3D 网页 | 封闭引擎 Demo | **Benxi-Ergao-3D (SLZ)** |
| :--- | :---: | :---: | :---: |
| 部署门槛 | ✅ 浏览器打开 | ❌ 动辄数 GB 客户端 | ✅ **本地一键启动，WebGL 60FPS** |
| 教学楼 1–5F 室内可探索 | ❌ 实心方块 | ⚠️ 部分可进 | ✅ **全楼道 + 教室 + 储物柜/黑板/白桌布课桌** |
| 地下空间连通 | ❌ 无 | ❌ 极少 | ✅ **四层地面开洞，-2F 食堂 ↔ -1F 艺术中心互通** |
| 校外真实街道与城市尺度 | ❌ 四周空气墙 | ⚠️ 虚构街区 | ✅ **敞开双校门 + 6×5.5 km 真实山谷 + 5,126 栋 Overture 真楼** |
| 角色表现 | 简易胶囊体 | 固定模型 | ✅ **真 `.vrm` 头发物理/眨眼/滑翔 + 无 `.vrm` 自动回退内置动漫角色** |
| AI 校园记忆 NPC | ❌ 静态牌子 | ❌ 写死台词 | ✅ **可选接入任意 OpenAI 兼容推理模型（无 Key 也能全功能漫游）** |
| 开源与隐私 | — | — | ✅ **MIT 开源 · 零密钥 · 零个人隐私入库** |

---

## 实机渲染画廊

> 以下全部截图均直接截取自本仓库 Three.js 实时渲染（无 PS · 无概念图）。

<div align="center">
<img src="docs/images/scenes-showcase.png" width="100%" alt="本溪二高太子城 3D 开放世界实机渲染画廊" />
</div>

---

## 核心特性

1. **PUBG 式全连通立体校园**：
   - **1–5F 主教学楼**：E 字形红砖白顶教学楼 + 3 座青黑玻璃斜顶楼梯塔（夜间亮竖向绿光）+ 西北半圆标语角楼，所有楼道与教室均可真实步行进入（含白桌布垂边课桌、堆叠书本、粉笔黑板、蓝橙储物柜与旋转吊扇）。
   - **双层地下空间真实开洞**：操场西侧红雨棚通往 **-2F 学生食堂**，北侧蓝灰雨棚通往 **-1F 艺术中心**（画廊墙、素描画架、三角钢琴），两层通过内部楼梯无缝互通，`verify_paths.mjs` 实走 **5/5 全 PASS**。
   - **走出校门进入社区**：南主校门与东临街门对齐真实道路与斑马线敞开，非门洞围墙保持实体防穿墙，直通商业街（「狮子托管」、可推门进入的「二高文具·校园小卖部」）与富虹·太子城社区广场。
2. **真城级 GIS 开放世界（6 km × 5.5 km）**：
   - 接入真实 OpenStreetMap 路网、水系、沈丹铁路与 Copernicus 真实海拔地形（102 m – 460 m）。
   - 通过 **DuckDB** 直查 **Overture Maps**（`2026-12-16.0` GeoParquet），一次性拉取明山区 + 平山区 **`5,126` 栋真实建筑轮廓与高度**，采用单 DrawCall 合并网格渲染（较旧 OSM 102 栋提升 **50×**）。
3. **轻原神画质与氛围系统**：
   - `AnimeOutlinePass` 柔和 1px 动画描边、调校版柔和泛光（`UnrealBloomPass`）、**3 层 FBM 立体流动云海 + 36 组蓬松云团**、2,600 簇单 DrawCall 风动草地、晴昼 / 雨夜一键切换。
4. **Blender 4.2 原创地标 `.glb`**：
   - 内置 3 座通过 `pipeline/blender_build_landmarks.py` 无头程序化精雕并导出的原创地标：`benxi_maple_monument.glb`（红枫主题雕塑）、`benxi_ergao_emblem_arch.glb`（校门徽拱）、`taizi_river_cable_bridge.glb`（太子河斜拉大桥）。
5. **真 VRoid `.vrm` 双主角 + 无缝回退**：
   - 支持 `@pixiv/three-vrm` 实时 SpringBone 头发/衣摆物理、自动眨眼与微笑、Humanoid 骨骼待机/跑跳/滑翔翼动画，并支持网页一键热导入本地 `.vrm`。
   - **开箱即用**：仓库不捆绑第三方 `.vrm` 大文件；未放置时自动无缝回退到内置程序化动漫主角（`animeCharacter.ts`）。
6. **可选 AI NPC 与校园记忆打卡**：
   - 内置保安老张、班主任李老师、老同学小陈、食堂王阿姨、美术赵老师、小卖部刘叔 6 位校园角色，可选配置任意 OpenAI 兼容接口（见 `.env.example`）开启实时深度思考对话。

---

## 系统架构

```mermaid
flowchart LR
    GIS["真实 GIS 数据源<br/>OSM + Overture Maps + DEM"] --> DATA["data/gis/*.json<br/>5,126 栋真楼 + 路网 + 地形"]
    BLD["Blender 4.2 LTS<br/>blender_build_landmarks.py"] --> GLB["web/public/models/landmarks/*.glb<br/>红枫碑 · 校门徽拱 · 斜拉大桥"]
    DATA --> WEB["Three.js + TypeScript + Vite<br/>(web/src/)"]
    GLB --> WEB
    VRM["可选 VRoid .vrm<br/>(缺省回退内置动漫角色)"] --> WEB
    WEB --> POST["AnimeOutlinePass · Bloom<br/>3 层云海 · 风动草地 · 雨夜"]
    SRV["Node.js / Express<br/>(server/server.mjs :3880)"] --> WEB
    SRV --> API["GIS API · /inbox 上传 · 记忆打卡<br/>可选 OpenAI 兼容 AI NPC"]
```

---

## 5 分钟快速开始

### 环境要求
- **Node.js** `>= 20`（推荐 `22` 或 `24`）
- 现代支持 WebGL2 的浏览器（Edge / Chrome / Firefox）

### 安装与运行

```bash
# 1. 克隆仓库
git clone https://github.com/sl131415/Benxi-Ergao-3D.git
cd Benxi-Ergao-3D

# 2. 安装前后端依赖
npm ci
npm --prefix web ci

# 3. （可选）配置 AI NPC 接口密钥；不配置也能 100% 离线漫游！
cp .env.example .env.local

# 4. 构建前端并启动本地服务
npm run build
npm start
```

打开浏览器访问：**`http://127.0.0.1:3880/`** 即可进入校园漫游！

### 常用脚本

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev:web` | 启动 Vite 前端热更新开发服务器 |
| `npm run build` | 执行 `tsc --noEmit` 类型检查 + `vite build` 生产构建 |
| `npm start` | 启动 Express 后端服务（默认端口 `3880`） |
| `npm run check:public` | 开源前零泄露安全检查（密钥、隐私路径、超大文件拦截） |
| `npm run gis` | 重新拉取 OpenStreetMap 与地形数据（需联网） |
| `npm run overture` | 通过 DuckDB 重新拉取 Overture Maps 建筑（需安装 `duckdb` CLI） |

---

## 操控键位

| 按键 | 功能 |
| :--- | :--- |
| `W` `A` `S` `D` | 前后左右移动（支持楼梯与多层建筑通行） |
| `Shift` | 3 倍速冲刺跑（无限体力） |
| `Space` | 跳跃 / 空中二段展开「风之翼」滑翔 |
| `Q` | 召唤 / 切换电动车（九号电动车 ↔ 鬼火踏板） |
| `F` | 丝滑上车 / 下车（骑行时） |
| `V` | 一键循环视角：第三人称 → 第一人称 → 环视 |
| `U` | 切换本溪二高紫色校服外套（VRM 主角） |
| `鼠标拖拽` / `滚轮` | 旋转观察视角 / 缩放镜头 |
| `E` | 与 NPC 对话、推门、坐下听课、打卡回忆 |

---

## 路线图（Roadmap）

- [x] **V0.1–V0.3**：真实 OSM 太子城围墙、6×5.5 km 大地图、1–5F 全楼道/教室、轻原神泛光与风动草地
- [x] **V0.5**：地下 `-2F 食堂 ↔ -1F 艺术中心` 精准开洞互通、敞开双校门、峪溪街商业街与社区广场（`5/5` 实走全 PASS）
- [x] **V0.6**：Overture Maps `5,126` 栋真实建筑、真 VRoid `.vrm` 双主角 + 无缝回退、Blender 4.2 三座地标 `.glb`、`AnimeOutlinePass` 描边 + 3 层立体云海
- [x] **V0.7**：本溪二高 1:1 紫色校服、双车型骑行、三视角 + 无限体力 3 倍速、GTA 风格 HUD + 主线导航 + 圆形小地图、AI 车流红绿灯行人、实景教学楼精修、5,126 栋夜灯、豆包 Blender `.glb` manifest 接入
- [x] **V0.8**：地下大两层扩建（B1 艺术中心 74m×66m / B2 食堂+体育中心 88m×64m）、双入口按实拍标注重定位、教学楼楼梯折返轴向修复、GitHub Actions CI 恢复绿灯
- [x] **V0.9**：校园围墙 2.0 真墙整圈实装（墙裙 + 铁艺栅栏 + 红砖方柱，三豁口精确让位）、富虹·太子城西苑/北苑街区 + 西街北街市政路开建
- [x] **V0.10**：红砖塔楼摩尔纹根治 + 操场侧竖排校名、地下篮球馆穿模漏影/篮圈悬空修复与精装修、晴朗蓝天 + 17:12 金色晚霞 + 环境反射
- [x] **V0.12（当前版本）**：四轮上路 · 烟火人间——辽E 微型电车（四轮驾驶 / 转向灯 / 刹车灯 / 喇叭 / 引擎声 / 加速 buff）、AI 车流换 sedan/van 精模、商业街 8 块招牌 + 条纹遮阳棚 + 卷帘门 + 红灯笼 + 护栏 + 树影、行人系统 2.0（31 人 / InstancedMesh）、GTA 风爆梗分支对话 + 5 摊位消费 buff + 零花钱、角色颜值精修、烤豆皮摊 glb、验收机位 23
- [ ] **V1.0（规划中）**：更多校园实景机位与室内精模、夜航战报面板扩展、多平台在线部署

---

## 📦 版本更新日志（火影式 · 版本公告）

<small>每次版本更新，这里都会像手游更新公告一样用小字记一笔：更新了什么、手感改了啥、修了哪些 Bug。详细长文见 [docs/CHANGELOG.md](docs/CHANGELOG.md)。</small>

### v0.12.0 · 2026-12-30 「四轮上路 · 烟火人间」
<small>
- 🚗 **辽E 微型电车真能开了**：`Q` 三车循环（九号 → 鬼火 → 辽E），四轮独立滚动 + 前轮转向、四角碰撞、侧倾 ±0.06 + 悬挂起伏；刹车尾灯加亮、打方向转向灯 2.2Hz 闪、`H` 按喇叭、引擎声随转速变化；吃摊位 buff 还能再快 25%~40%。
- 🧭 **修掉转向左右反的老毛病**：以前骑两轮按 D 往左拐（相机在车尾时 +X 在屏幕左侧），两轮/四轮一起改正。
- 🚐 **车流换真车**：`traffic_sedan.glb` / `traffic_van.glb` 按材质合并成 InstancedMesh，每 4 辆 1 辆面包车，车漆逐辆染色；红灯照停、跟车照跑。
- 🏮 **商业街有烟火气了**：8 块本溪味招牌（新增「本溪烤豆皮」「小市羊汤馆」「蜜雪奶茶 · 冰城」）、5 色条纹遮阳棚 + 前缘垂帘 + 棚下暖光灯带、卷帘门/玻璃门 + 橱窗暖光、24 对红灯笼（夜里提亮）、约 50 段护栏、27 片斑驳树影。
- 👥 **街上有人了**：行人 6 → 31 人，4 个原型 × 11 个合并部件走 InstancedMesh（44 draw call 撑起整条街），男女学生/居民混着走、速度 0.7~1.25、随机停顿不齐步。
- 💬 **GTA 风爆梗对话**：5 个摊位消费（煎饼 6 元 / 烤串 15 元 / 烤豆皮 8 元 / 水果 5 元 / 文具 10 元 → 加速 buff + 25s 冷却）、老张查校牌、小陈约球、王阿姨打饭不抖勺、艺术中心弹钢琴；零花钱 ¥20 起步。
- 🧑‍🎓 **主角和学生颜值精修**：512 动漫脸贴图、分层刘海/马尾、本溪校服立领 + 紫色校徽、双肩包、白底运动鞋。
- 🥟 **新摊位**：西街「烤豆皮 · 烤冷面」推车 + 雪糕冰柜（3.45m 宽，8,288 tris）；商业街边成排停 8 辆电动车。
- 📸 验收机位 20 → 23（新增 `player_liao_e_car` / `street_crowd` / `street_awning`）。
</small>

### v0.11.0 · 2026-12-30 「精模入库 · 烟火二高」
<small>
- 🛴 **玩家载具真精模**：Blender 4.2 无头实雕并导出 `player_ninebot.glb`（浅青白九号电动踏板：环形 LED 大灯、后视镜、前碟刹、尾箱、绿牌，约 1.9m 长）与 `player_scooter.glb`（橙色鬼火踏板：大板车身、座桶、排气筒、风挡），通过 `manifest.json` 自动替换程序化简模，`Q` 召唤 / `F` 上下车照旧。
- 🚗 **街车精模**：`benxi_city_car.glb` 现代三厢家用轿车（白漆高光、深色车窗、镀铬腰线、蓝牌、发光大灯/尾灯，约 4.6m 长）停进西苑停车场，替换原来的方块简模。
- 🥞 **太子城烟火气**：4 个 Blender 精模摊位按 `localToWorld` 摆进街区——西街「煎饼果子」早餐车（红白条纹棚、玻璃保温柜、热气、价签）、西街夜市「炭火烤串」摊（烤炉炭火、9 串烤串、烟囱冒烟、暖光灯泡、酱料瓶）、北街「新鲜水果」三轮车（绿黄彩棚 + 四箱水果 + 电子秤）、东门商业街「二高文具」小摊（红布围挡、彩色文具零食、作业本、棒棒糖罐、笔筒）。全部纯视觉零碰撞。
- ⏰ **HUD 时间不再“口是心非”**：初始时间标签/滑杆与真实天空同步（14:30 晴朗蓝天），切天气按真实小时格式化；新增「☀️ 晴朗 14:30 / 🌇 晚霞 17:12 / 🌧️ 雨夜 20:30」三档快捷时间胶囊。
- 📸 **机位修正与扩充**：修复 `taizicheng_west` / `taizicheng_north` 穿进 Overture 高楼内部的问题（现在能看清西苑红顶板楼、停车场、西街与北街三栋板楼）；`b1_art_center` 改以画架/画廊/钢琴为主体；新增 `player_ninebot` 与 `stall_west_street` 两个机位，自动截图 18 → 20 张。
- ✅ **验收**：`npm run build` 通过；`verify_paths` 5/5 PASS；`capture_views` 20 机位 0 黑屏 0 console/page 报错；页面提示「已接入豆包导出的 7 个 .glb 模型 ✓」。
</small>

### v0.10.0 · 2026-12-30 「旗舰画质 · 光影跃迁」
<small>
- 🧱 **红砖校名塔摩尔纹根治**：砖块纹理放大一倍、灰缝改柔和深褐（1.5px）、砖面加随机明暗噪点；恢复三线性 Mipmap + 8× 各向异性并降低重复密度——远景斜波纹彻底消失，砖墙更耐看。
- 🏷️ **操场侧竖排校名**：6F 塔楼西立面（朝操场）新增同款清晰竖排白字「本溪市第二高级中学」，photo_day 主视角抬头可见；校名夜间转微弱暖白保持可读；塔身南/西立面补抖音实拍同款短白色水平嵌条。
- 🏀 **地下篮球馆大修**：修复篮圈悬空飘离篮板 1.25m 硬 Bug（篮板前移贴臂、橙圈紧贴篮板、加白色网格篮网）；地上太阳影子不再穿透地面印进地下室（地下墙面/地板关闭受影，仅露天步梯保留）；体育馆精装修——防撞墙裙+原木踢脚线、篮架后方深蓝软包护垫、东西悬挂横幅、北墙 LED 记分牌、南侧两排阶梯木看台、4 道钢桁架 + 5×5 工矿吊灯。
- ☀️ **全局光影跃迁**：默认时间改为晴朗午后 14:30（通透湛蓝晴空、强阳光、白天脏灰霾蒙版归零）；16:00–18:36 全新金色晚霞（17:12 峰值：天顶靛蓝→中段紫蓝→地平线暖橙金）；雨夜实景原样保留；新增真实环境反射贴图——玻璃幕墙/水面/载具车窗呈现高级反光（白天 0.48 / 晚霞 0.38 / 雨夜 0.28 动态强度）。
</small>

### v0.9.0 · 2026-12-30 「围墙 2.0 · 富虹太子城」
<small>
- 🧱 **校园围墙真墙实装**：按真实校界 6 点坐标整圈重建——蘑菇石墙裙 + 米白墙身 + 混凝土压顶 + 顶部黑横梁，上沿 1.36m 镂空矛尖铁艺栅栏，每 4.8m 一根红砖方柱带压顶帽；南门（16m）/东门（12m）/西南凹墙与地下双入口豁口全部精确让位，贴墙行走不穿模。
- 🏘️ **富虹·太子城街区开建**：西街/北街市政路（沥青 + 双侧人行道 + 路缘石 + 中线黄线 + 5 条斑马线 + 路灯行道树 + 路边停车）、富虹·太子城西苑 3 栋 6 层板楼 + 凉亭与停车场、北苑 3 栋板楼、西南凹口口袋公园；6 栋楼全部带碰撞。
- 📸 **验收升级**：自动截图机位从 14 个增至 18 个（新增南墙/西墙/西苑/北苑 4 机位），验证脚本超时放宽以适配首次进入的着色器编译耗时。
</small>

### v0.8.0 · 2026-12-30 「地下城 · 双重扩张」
<small>
- 🕳️ **地下世界按实拍标注重做**：地下非常大——共两层。B1 艺术中心扩至 74m×66m（画廊 / 素描画室 / 钢琴厅），B2 食堂+体育中心扩至 88m×64m、层高 8m；B2 东侧新增**标准全场室内篮球馆**（两侧篮架 + 木地板标线）、乒乓区、器材室·更衣室，西侧保留 1-6 号窗口学生食堂（北墙打饭位 + 岛台 6 窗）。
- 🪜 **两个入口按图 1/2/3 标注重定位**：南口（校门外下穿楼梯）左移至西南围墙外 `v=126` 一侧，翻新「校门外步梯」井口直通 -2F；北口艺术中心入口南移到跑道北段（入口朝南），原标注处为墙、不再开门。
- 🐛 **修复“楼梯只能走到 2F”**：教学楼三座塔楼折返楼梯的物理斜坡轴向写反（`u`→`v`），视觉台阶同步改沿南北向倾斜——现已实测 1F→2F→3F→4F→5F→天台（19m）全程可爬，北塔/中塔/南塔全部走通。
- 🧱 **零堵点保障**：地下大循环路径（校门外南口→食堂·篮球馆→内部大楼梯→艺术中心→跑道北口）实测走通，`verify_paths` 5/5 全 PASS；新增 14 机位自动截图验收 0 黑屏 0 报错。
- 🐛 **CI 修复（当日晚些时候）**：`data/generated` 两份参考方案文档里残留本机绝对路径，被开源隐私门禁 `check:public` 拦截导致 GitHub Actions 全红——已全部改为相对路径，双 Node 矩阵（22/24）恢复绿灯。
</small>

### v0.7.0 · 2026-12-30 「校服觉醒」
<small>
- 🟣 **本溪二高紫色校服 1:1 实装**：纯白上胸/肩/双袖（外侧双黑细条纹）+ 葡萄紫宽横带（下缘细白嵌线）+ 纯黑立领与衣身 + 黑裤外侧单白条，左胸紫框校徽与蓝白学号胸牌；学生 NPC（小陈等）同款换装，VRM 主角可按 `U` 切换校服外套。
- 🛵 **骑行系统**：`Q` 召唤/切换浅青白九号电动车与橙色鬼火踏板，`F` 丝滑上下车，`W/S` 油门刹车惯性，`A/D` 速度相关压弯转向，右下角大号实时 KM/H 速度表。
- 🏃 **无限体力冲刺**：`Shift` 3 倍速跑，无耐力条限制；配套细分步进碰撞防穿墙、脚步声步幅自适应。
- 🗺️ **GTA-6 风格 HUD**：左上角主线任务卡（01/05，实时距离与转向提示）、左下角带指北针圆形旋转小地图（蓝黄导航线 + 区名路名）、底部键位胶囊栏随步行/骑行切换。
- 🚗 **本溪「活城市」**：峪溪街/翠溪路/滨河北路 AI 车流与电动车流、黄黑隔离带、智能红绿灯、走动学生与居民 NPC、蓝底白字路牌与「狮子托管」「二高文具」「本溪枫叶季」灯箱。
- 🏫 **实景教学楼精修**：1–4F 暖红褐砖 + 白腰线、5F 整圈米白墙、6F 竖排白字红砖校名塔楼 + 白色镂空塔冠、青黑玻璃楼梯塔；`5,126` 栋城景夜间亮窗；17:12 晚霞色温调优。
- 🧩 **豆包 Blender .glb 接入**：`models/generated/manifest.json` 自动按坐标挂载替换简模。
- 🐛 **修复**：进页面不再自动加载下载的 VRM（消除卡顿与“校服壳”角色 Bug）、版本号全站统一、耐力条彻底移除。
</small>

### v0.6.0 · 2026-12-30 「真城公开」
<small>首次公开开源：Overture Maps `5,126` 栋真实建筑单 DrawCall、VRoid `.vrm` 角色系统（SpringBone 头发物理 + 表情 + 无缝回退内置动漫主角）、Blender 4.2 三座地标 `.glb`、`AnimeOutlinePass` 描边与 3 层云海、开源工程化（`.env.example`、零泄露门禁、GitHub Actions CI）。</small>

---

## 开源致谢

- 地理数据：[OpenStreetMap](https://www.openstreetmap.org/) 贡献者、[Overture Maps Foundation](https://overturemaps.org/)、Copernicus DEM
- 3D 与渲染生态：[Three.js](https://threejs.org/)、[`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm)、[Blender](https://www.blender.org/)、[DuckDB](https://duckdb.org/)、[Vite](https://vitejs.dev/)

> 本项目为非官方校园纪念与 WebGL 图形技术学习开源项目，与任何机构无隶属关系。页面展示的 3D 液态棱镜风格化纪念徽标为面向非商业开源项目的原创艺术二创（无官方校名文字），并非学校官方原版校徽。如涉及地标/商标相关反馈，欢迎通过 Issue 或邮件联系处理。

---

## 作者与联系

- **Author**：**SLZ**
- **Email**：`3179382863@qq.com`
- **License**：[MIT License](LICENSE)

如果这个项目让你想起了自己的高中校园，欢迎点一颗 **Star ⭐** 支持一下！
