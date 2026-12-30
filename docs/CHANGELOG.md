# Changelog / 更新日志

## v0.6.0 — 2026-12-30（首个公开开源版本）
- **真城级 GIS 扩展**：新增 DuckDB 查询 Overture Maps GeoParquet 管线，落盘明山 + 平山区 `5,126` 栋真实建筑轮廓并单 DrawCall 渲染。
- **VRoid `.vrm` 角色系统**：集成 `@pixiv/three-vrm`，支持 SpringBone 头发物理、自动眨眼/微笑、跑跳滑翔骨骼动画及本地 `.vrm` 热导入；缺省自动回退至内置程序化动漫主角。
- **Blender 4.2 原创地标**：导出 `benxi_maple_monument.glb`、`benxi_ergao_emblem_arch.glb`、`taizi_river_cable_bridge.glb`。
- **轻原神氛围升级**：上线 `AnimeOutlinePass` 柔和动画描边、3 层 FBM 立体流动云海与 36 组云团。
- **开源工程化**：完成跨平台环境变量脱敏、中英双语旗舰 README 与画廊、零泄露门禁 `check:public` 与 GitHub Actions CI。

## v0.5.x
- 四层地面精准开洞，实现地下 `-2F 学生食堂 ↔ -1F 艺术中心` 互通。
- 敞开南主校门与东临街门，接通峪溪街/翠溪路商业街与社区广场；修复楼梯塔穿模，`verify_paths.mjs` 实走 5/5 PASS。

## v0.1–v0.3
- 基于 OSM 与 Copernicus DEM 构建 6 km × 5.5 km 基础地形、1–5F 全楼道/教室、昼夜雨夜天气、柔和泛光、2,600 簇风动草地与 AI NPC 对话底座。
