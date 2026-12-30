<div align="center">

<img src="docs/images/app-icon.png" width="112" height="112" alt="Benxi-Ergao-3D Icon" />

# 本溪二高太子城 3D 开放世界（Benxi-Ergao-3D）

**把一座真实可走、可进、可飞的东北高中与 6 km × 5.5 km 山城，装进浏览器**

*1–5F 教学楼全楼道与教室可进入 · 地下 -2F 食堂 ↔ -1F 艺术中心互通 · Overture 5,126 栋本溪真实建筑 · 真 VRoid `.vrm` 物理主角 · Blender 4.2 原创地标 · 轻原神描边与云海*

[![Version](https://img.shields.io/badge/Version-v0.6.0-06B6D4?style=flat-square&logo=github)](https://github.com/sl131415/Benxi-Ergao-3D/releases/tag/v0.6.0)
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
| `Shift` | 冲刺跑 |
| `Space` | 跳跃 / 空中二段展开「风之翼」滑翔 |
| `鼠标拖拽` / `滚轮` | 旋转观察视角 / 缩放镜头 |
| `F` | 自由航拍飞行模式切换 |
| `E` | 与 NPC 对话、推门、坐下听课、打卡回忆 |

---

## 路线图（Roadmap）

- [x] **V0.1–V0.3**：真实 OSM 太子城围墙、6×5.5 km 大地图、1–5F 全楼道/教室、轻原神泛光与风动草地
- [x] **V0.5**：地下 `-2F 食堂 ↔ -1F 艺术中心` 精准开洞互通、敞开双校门、峪溪街商业街与社区广场（`5/5` 实走全 PASS）
- [x] **V0.6（当前版本）**：Overture Maps `5,126` 栋真实建筑、真 VRoid `.vrm` 双主角 + 无缝回退、Blender 4.2 三座地标 `.glb`、`AnimeOutlinePass` 描边 + 3 层立体云海
- [ ] **V0.7（规划中）**：本溪二高 1:1 校服配色还原（白肩双黑袖条 + 葡萄紫横带 + 纯黑衣身与裤侧白条）
- [ ] **V0.8（规划中）**：GTA 风格电动踏板车骑行（`Q` 召唤 / `F` 上下车 / `KM/H` 速度表）、圆形旋转小地图导航与主线任务栏
- [ ] **V0.9（规划中）**：AI 移动车流、红绿灯、蓝底路牌、5,126 栋城景夜间亮窗 Shader 与更多 Blender 4.2 校园/街景精细 `.glb`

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
