# Architecture / 架构说明

## 目录结构

```text
Benxi-Ergao-3D/
├── data/
│   ├── gis/                  # OSM 路网、细粒度 POI、6×5.5 km 大地图、5,126 栋 Overture 建筑
│   └── parcels/              # 校园建筑蓝图参数 JSON
├── docs/
│   ├── images/               # README 徽标、Hero Banner、实机渲染画廊
│   ├── ARCHITECTURE.md       # 本文档
│   └── CHANGELOG.md          # 版本更新日志
├── pipeline/                 # 离线数据处理、Blender 雕模与自动化验收脚本
│   ├── blender_build_landmarks.py
│   ├── fetch_gis.mjs
│   ├── fetch_overture_buildings.mjs
│   ├── verify_paths.mjs
│   ├── capture_views.mjs
│   ├── auto_forge.mjs
│   └── gdou_client.mjs       # 通用 OpenAI 兼容推理客户端（支持环境变量覆盖）
├── scripts/
│   └── check_public.mjs      # 零密钥 / 零隐私 / 大文件门禁扫描
├── server/
│   ├── server.mjs            # Express 静态托管 + GIS API + 记忆打卡 + 可选 AI NPC
│   └── public/               # /inbox 与 /forge 工具页
└── web/
    ├── public/models/
    │   ├── landmarks/        # Blender 4.2 导出的 3 座原创地标 .glb
    │   └── vrm/              # 可选 VRoid .vrm 放置目录（缺省自动回退）
    └── src/
        ├── geo/              # 坐标转换与 GPS 纠偏工具
        ├── hud/              # HUD、小地图与 NPC 对话面板
        ├── interaction/      # 篮球物理、回忆打卡等互动玩法
        ├── player/           # 多层行走物理、控制器、VRM 与内置动漫主角
        ├── render/           # 后处理（AnimeOutlinePass / Bloom）与昼夜天空系统
        └── world/            # 教学楼、全室内、地下双层、商业街、Overture 城市、云海与草地
```

## 关键设计

1. **四层地面开洞与多层碰撞**：`campusFloor`（Shape holes）+ `terrain` / `satellite` / `track` `alphaMap` 同步开洞，配合 `walkPhysics.ts` 分层高度场支持地上 1–5F 与地下 `-1F/-2F` 无缝通行。
2. **大规模城景性能**：`overtureCityBuilder.ts` 将 5,126 栋 Overture 建筑几何体合并为单 DrawCall 渲染，兼顾真实天际线与浏览器帧率。
3. **可选外部能力优雅降级**：
   - 无 `.vrm` 文件 → 自动使用内置程序化动漫主角 `animeCharacter.ts`；
   - 无 LLM API Key → 3D 校园、教室、地下空间、城市漫游与物理交互 100% 正常可用。
