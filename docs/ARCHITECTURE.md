# Architecture / 架构说明（v1.0.0）

## 目录结构

```text
Benxi-Ergao-3D/
├── .github/workflows/
│   ├── ci.yml                # 双 Node (22/24) CI：check:public + build + diff check
│   └── pages.yml             # GitHub Pages 自动构建与发布（托管 web/dist）
├── data/
│   ├── gis/                  # OSM 路网、细粒度 POI、6×5.5 km 大地图、Overture 建筑、AWS DEM
│   └── parcels/              # 校园建筑蓝图参数 JSON（含东临街正门/围墙豁口）
├── docs/
│   ├── images/               # 风格化纪念徽标、Hero Banner、全景拼图及 gallery/ 高清实机单图
│   ├── research/             # 平山三校片区调研底稿
│   ├── ARCHITECTURE.md       # 本文档
│   └── CHANGELOG.md          # 全版本更新日志
├── pipeline/                 # 离线数据处理、Blender 雕模与自动化验收脚本
│   ├── blender_build_landmarks.py
│   ├── fetch_open_geo.py     # AWS Terrarium DEM + OSM Overpass + Esri 正射抓取
│   ├── fetch_pingshan_geo.py # 平山三校 DEM + OSM + Esri z17 正射抓取
│   ├── fetch_overture_buildings.mjs
│   ├── merge_overture_east.mjs
│   ├── verify_paths.mjs      # 地下/校门/楼梯实走验收（5/5）
│   ├── verify_touch.mjs      # 手机触屏与摇杆验收（27/27）
│   ├── verify_pingshan.mjs   # 平山三校与跨区传送验收（16/16）
│   ├── capture_views.mjs     # 多机位自动化截图与黑屏检测
│   └── rec_trailer.mjs       # 可选预告片录制脚本
├── scripts/
│   └── check_public.mjs      # 零密钥 / 零隐私 / 大文件门禁扫描
├── server/
│   ├── server.mjs            # Express 静态托管 + GIS API + 记忆打卡 + 可选 AI NPC
│   └── public/               # 本地工具页面
└── web/
    ├── index.html            # 入口 1：明山区（本溪二高 · 太子城 · 滨河 · 大峪一中）
    ├── pingshan.html         # 入口 2：平山区三校片区（本溪高中 · 实验中学 · 展望学校）
    ├── public/
    │   ├── models/           # Blender 4.2 地标与载具 .glb + manifest.json + 可选 .vrm
    │   └── static-data/      # 纯静态化 GIS/DEM/卫星瓦片（支持 GitHub Pages 无后端运行）
    └── src/
        ├── combat/           # 校园格斗 2.0（连招状态机、骨骼动作、4 类人形对手、WebAudio 音效）
        ├── geo/              # 坐标转换与 GPS 纠偏工具
        ├── interaction/      # 篮球投篮、6 名剧情 NPC、分支对话与摊位消费 buff
        ├── player/           # 多层行走物理、三车控制器、VRM 与内置多关节动漫角色
        ├── render/           # LightPool（6 真灯池）、PostFx 单遍深度描边、静态合批、三档画质、天空
        ├── ui/               # GTA 风 HUD、18 点传送面板、9 阶段主线任务、手机触屏
        └── world/            # 东临街 1:1 真校门、全室内、地下双层、Overture 城市、真 DEM/河床、大峪连线
```

## 关键架构设计

1. **双区五校独立入口 + 纯静态 GitHub Pages 托管**：
   - `vite.config.ts` 采用多页构建（`base: './'`），同时输出 `index.html`（明山区）与 `pingshan.html`（平山区三校片区）。
   - 全量运行期数据（DEM、OSM、Overture 建筑、正射底图、GLB 模型）均位于 `web/public/` 并经相对路径加载，无后端依赖即可直接部署至 GitHub Pages。
   - 两区之间通过 `world/teleportRegistry.ts`（18 个统一传送点）与 `ui/teleportModal.ts`（`M` 键 / 小地图点击 / 跨区 `?spawn=`）衔接，避免硬拼不同坐标系的巨大地形瓦片。

2. **四层地面开洞与多层物理碰撞**：
   - `campusFloor`（Shape holes）+ `terrain` / `satellite` / `track` `alphaMap` 同步开洞，配合 `player/walkPhysics.ts`（20m × 20m 空间哈希）支持地上 1–5F 楼道教室、地下 `-1F` 艺术中心与 `-2F` 食堂·室内篮球馆无缝步行通行。
   - `world/eastFrontGate.ts` 按实拍坐标对正 `u=125.8, v=67`，1F 东外墙与东围墙精准开 14m 门洞，保留上层封闭与两侧围墙碰撞。

3. **真实地理数据管线（真 DEM + 单 DrawCall 城景）**：
   - 明山区：`fetch_open_geo.py` 拉取 256×256 AWS Terrarium 真 DEM，`riverCarve.ts` 将太子河床压低至固定水位 `-11.85m` 以下，`waterSurface.ts` 使用滚动法线贴图呈现连续水面；`overtureCityBuilder.ts` 将 5,474 栋（渲染 5,440 栋）Overture 真实建筑合并为单 DrawCall 并附白天/夜间窗格贴图。
   - 平山区：`pingshan.ts` 接入 `pingshan_dem.json` 真起伏地形与 `sat_pingshan.jpg` 正射影像，`open_osm_pingshan.json` 周边真实建筑以单合并几何（≤2 DrawCall）渲染并严格避开三校红线。

4. **深度 WebGL 性能治理与三档画质**：
   - **虚拟灯池（`render/lightPool.ts`）**：将 104 个常驻点光源压至全场景固定 **6 盏物理 `PointLight`**，彻底消除首帧 D3D11 HLSL 着色器编译卡死（从 `71s / 18 FPS` 提升至 `~6.7–7.0s / 73–84 FPS`）。
   - **单遍后处理（`render/postFx.ts`）**：EffectComposer RT 自带 DepthTexture 做单遍 `AnimeOutlinePass` 描边 + 半分辨率 `UnrealBloomPass`。
   - **静态合批与阴影预算（`render/staticBatcher.ts` & `render/performance.ts`）**：合批教学楼/街景/地下城静态小件，并将全局 `castShadow` 实时控制在 **≤110**。
   - **三档画质**：支持右上角切换、`localStorage`（`benxi3d.quality`）持久化与 `?quality=low|med|high`。

5. **校园格斗 2.0（`web/src/combat/`）**：
   - 预分配特效对象池（**0 新增 PointLight / 0 新增 CanvasTexture**），含 6 道冲天紫色雷柱（`InstancedMesh`）、弧形掌风、查克拉螺旋丸与动态锯齿闪电。
   - `fighterNpc.ts` 4 名对手全部复用 `buildAnimeCharacter()` 真多关节人形骨架，`combatAnimator.ts` 驱动全关节连招/受击/眩晕/倒地动画；并通过 `worldHooks` 接入全城 33 名 `InstancedMesh` 行人与 6 名剧情 NPC，实现零破坏原主线的全员可受击互动。

6. **可选外部能力优雅降级**：
   - 无 `.vrm` 文件时自动使用内置程序化动漫主角 `animeCharacter.ts`；
   - 无 AI 接口 Key 或在纯静态 GitHub Pages 环境下，全功能漫游、主线任务、三车驾驶、格斗与 18 点传送均可 100% 离线/纯前端运行。
