# Changelog / 更新日志

## v1.0.0 — 2026-12-31「明山满配 · 无双格斗 · 平山真山」
- **v1.0.0 正式封版口径**：明山区满配开放世界（1:1 东临街真校门、1–5F 可走教学楼、地下 B1 艺术中心 ↔ B2 食堂·篮球馆、太子城/滨河/大峪 2,692m 连线、18 点统一传送）+ 无双校园格斗 2.0（疯狂拳击、扇大嘴巴子破防、木叶旋风踢、螺旋丸/千鸟、紫气东来 6 道冲天紫雷、4 类真多关节人形对手、全城 33 街头行人 + 6 剧情 NPC 均可击飞冒星吐槽并 5 秒复位、默认无限无双模式）；平山区接入真 DEM 起伏地形、三校 13 栋建模与单 DrawCall OSM 周边城景；明山⇄平山校车传送（无硬连）。
- **最终提交与标签**：`d4c74fd`（Annotated Tag `v1.0.0`），含三档画质实测校准与触屏无双按钮避让修复；紧接着重构升级中英双语旗舰 GitHub 主页、高清实机画廊与 `.github/workflows/pages.yml` 自动部署工作流。
- **三档画质**：极速（DPR 1.0 / 关 Bloom / 草地减半）/ 均衡（默认，DPR ≤1.5 / 半强 Bloom / 75% 草）/ 轻原神（DPR ≤2 / 满 Bloom / 全量草），右上角切换，`localStorage` `benxi3d.quality` 持久化，支持 `?quality=low|med|high`。
- **实测参考**：明山 `~73–84 FPS`、6 盏真 `PointLight`、110 `shadowCasters`、0 runtime errors；`verify_paths` 5/5、`verify_touch` 27/27、`verify_pingshan` 16/16；`check:public` 0 泄露 / 0 超大资产。
- **v1.1 Roadmap**：平山区载具（九号/鬼火/辽E）与格斗互通；平山共用 `PlayerController`/`SkySystem`/`PostFx`；四校近景实拍取证与建筑细部增强。

## v0.17.0 — 2026-12-31「东临街真校门 · 18 点传送 · 校园格斗 1.0」
- **东临街真校门 1:1 复刻（`eastFrontGate.ts`）**：按实拍照片纠偏东门位置至 `u=125.8, v=67`（宽度 14m，1F 东外墙与围墙真正开口），重建花岗岩双石柱 + 红底金边竖排灯箱、不锈钢交叉伸缩门、黄色禁停网格、7 颗球形石墩、活动铁马、校名石与家长等待区；教学楼东立面重建红砖窗格 + 6F 米白收冠 + 中央深蓝灰玻璃楼梯塔 + 钢拉杆透明玻璃雨棚，消除东门穿板草与雨夜门厅死黄光；双正面路牌修正镜像反字。
- **全城 18 点统一传送（`teleportRegistry.ts` / `teleportModal.ts`）**：三页签共 18 点（明山校园 8、太子城/大峪 6、平山三校 4），右上按钮 / `M` 键 / 小地图点击（修复 `ps-map → ps-minimap`）直达并支持跨区 `?spawn=`。
- **校园格斗系统 1.0（`combat/`）**：疯狂拳击连招、扇大嘴巴子破防眩晕、旋风踢/粉笔抛射/终极奥义、Hitstop 震屏、GTA 星级、WebAudio 纯合成音效、4 类零血腥动漫切磋 NPC 与触屏战斗按钮；预分配对象池实现 0 新增 `PointLight` / 0 新增 `CanvasTexture`。
- **实战门禁达标**：78.14 FPS、6 盏真 `PointLight`、110 `shadowCasters`、`readyMs` 7,042ms、0 runtime errors；`verify_paths` 5/5、`verify_touch` 27/27、`verify_pingshan` 16/16。

## v0.16.0 — 2026-12-31 「明山提速 · 平山开图 · 三校连通」（DSH 接手第二轮 · 可玩雏形发布）
> 说明：本版按审计总令先做 v0.15.5 Phase 1 性能与穿帮治理，同时交付平山区三校片区可玩雏形；**尚未达到完全体门禁**（见末尾），版本号提前用于存档可玩里程碑。
- **明山性能（Phase 1 部分达标）**：新建 `render/lightPool.ts` 全场景固定 6 盏真 PointLight（原 104 盏，104 个业务灯位改为虚拟灯位按玩家距离绑定最近 6 个）；`render/postFx.ts` 改为单遍深度描边（EffectComposer RT 自带 DepthTexture，删掉整场景额外深度渲染）+ 半分辨率 Bloom；`renderer.debug.checkShaderErrors` 默认关闭（`?debugShader=1` 才开）；`render/staticBatcher.ts` 把 `pubg_full_walkable_complex`（1941→93 Mesh，吊扇/13 班交互门标 dynamic 不合批）、`street_commercial_community_v5`（763→320）、`underground_b1_b2`（678→161）、`taizicheng_district_v9`（409→235）静态小件按材质烘焙合并；`toonMat` 纯参数签名缓存（MeshToonMaterial 783→216）；`manifestLoader` GLB URL 模板缓存（19 条目→11 次唯一加载、8 次 cache hit）。实测：PointLight **6**、castShadow **140**（预算140，异步加载后每40帧重压）、FPS **90.56**、独立 Mesh **2,464**、Geometry **2,231**、材质 **828**、贴图 **220**。`?bootlog=1` 可查装配阶段耗时（装配约1.6s；首次 `postFx.render` 同步编译约4.7s）。
- **明山穿帮/物理修复**：`terrainAndCity.ts` 有 Overture 真楼时跳过 `macroData.buildings` 冗余灰盒、降级模式采真实高程；宏观道路改按 `getHeight` 贴地；`main.ts selfBuiltRects` 补齐富虹国际饭店/富虹广场/枫叶广场；`walkPhysics.ts` 20m×20m 空间哈希、地下城安全网与楼层徽标仅在二高地下城平面矩形内生效（室外滨河/枫叶广场低海拔不再弹到 −4/−8m 或显示 B2/B1）；`manifestLoader` 非玩家 GLB 摆件按 Box3 自动注册 16 个校园局部碰撞盒（摊位/停放电动车/轿车）。
- **平山区三校片区（独立可玩页 `web/pingshan.html` + `web/src/pingshan.ts`）**：新建 `pipeline/fetch_pingshan_geo.py` 抓 Esri z17 正射（`static-data/pingshan/sat_pingshan.jpg` 1536×1497）、OSM 真实路网/学校用地（`open_osm_pingshan.json`，46 栋具名建筑、188 条道路、14 所学校用地；本溪高中/实验中学用 OSM amenity=school 真实轮廓）、Terrarium DEM（`pingshan_dem.json`）。三校资料调研见 `docs/research/pingshan_school_cluster.md`：本溪市高级中学（平山区东明路91号）、本溪市实验中学（平山区师范街3号）、本溪市展望学校（明山区环山路8号，原展望国际学校；OSM 无收录，据官方地址+正射影像定位环山路北侧校园，轮廓人工描摹·置信度中高）。风格化建模 14 栋：高中教学楼/实验楼/体育馆/心新书院/校史馆；实验中学教学楼/实验楼/综合楼/体育馆；展望学校教学综合楼/艺术楼（L 形体块）/实验楼/行政楼；3 个红色跑道+白分道线+绿内场足球场操场、113 棵树、校门牌/校名石/校名浮动标签。地面为 Esri 正射 + OSM 道路带，世界原点 lat41.29070/lon123.77340，x东/z南（米）。
- **明山 ⇄ 平山传送（不硬连地形）**：明山区 `index.html` 顶部 `#region-jump`「🚌 平山·三校片区｜传送」→ `pingshan.html?from=mingshan`；平山「◀ 校车返回·明山区」按钮 / 传送门按 E / 提示按钮 → 0.42s 过场回 `index.html?from=pingshan`，`sessionStorage.benxi3d.regionTransfer` 记来源/坐标/时间；`?spawn=hub|benxi_high|experimental|zhanwang` 直送校门前 9m 并朝向校门。平山页：WASD+Shift奔跑、拖拽环视、R 回枢纽、手机左摇杆+空白拖拽、右上小地图（OSM 道路+三校轮廓+玩家箭头）、PointLight 池（1真+1虚拟）、三校 26m 内弹出官方公开信息校园档案卡。
- **验收**：`npm --prefix web run build` 通过；`verify_pingshan.mjs` **16/16 PASS**（传送入口/跳转/校车返回、三校齐全、14 栋/3 操场/113 树/14 碰撞盒、平山 PointLight1、枢纽落地、W行走3.91m、三校 spawn 9.0m、三张档案卡、手机触屏层、0 console/page error）；`verify_paths.mjs` **5/5 PASS**；`verify_touch.mjs` **27/27 PASS**；`capture_views.mjs` 明山 33 机位 **0 黑屏 / 0 console / 0 page / 0 debug error**，最小 meanLuma 64.87；证据在 `forge_runs/v0.16.0_pingshan/`、`forge_runs/v0.15.5_probe/`（不入库）。
- **⚠️ 未达“完全体”**：ready 7.5s（>5s）、Mesh 2,464（>1,200）、材质828（>250）、贴图220（>80）未达 Phase1 门禁；平山未接入 DEM 起伏（仍 y=0 平面），未渲染 osm.buildings 挤出层（试做后撤回），未共用 PlayerController/第三人称/载具，无昼夜阴影泛光，建筑为风格化盒子；统一 18 点 teleportRegistry/teleportModal 未抽公共模块。以上留待后续版本。

## v0.15.0 — 2026-12-31 「清穿帮 · 实景合龙 · 手机可玩」（DSH 第二轮收口）
- **P0 清穿帮 · 去金字塔山**：`terrainAndCity.ts` 删掉 18 座 `ConeGeometry` 程序化圆锥「金字塔山」，天际线完全交给 256×256 AWS 真 DEM；远山/街区从远景到近景都只剩真实起伏。`overtureCityBuilder.ts` 同时给 5,440 栋 Overture 真楼补了程序化白天窗格贴图（16 列×8 行玻璃/窗台/竖梃/少量暖帘，同一 merge geometry + 同一材质，**仍 1 DrawCall**，屋顶 UV 落墙色留白不染窗格）。
- **P0 修埋胎 · 三处根因一起治**：新增 `world/vehicleGrounding.ts`，`manifestLoader.ts` 给玩家载具、`controller.createBikeRig` 给 clone 模型、`trafficSystem.loadTrafficModels` 给 traffic_sedan / traffic_van 全部先 `new THREE.Box3().setFromObject(model)` 实测 min.y 再 `y -= box.min.y`（实测：ninebot −0 / scooter −0 / 辽E 0 / sedan 0 / van +0.009m → 仅 van 下压 9mm）。**真正造成肉埋的是地面高度口径**：未上车召唤把车组 y 写死 0（操场橡胶面 +0.16、街面 +0.13 处埋半个胎），骑行 `Math.max(0.05,getHeight)` 又低于路面；现统一 `rideSurfaceY = h≥−0.5 ? max(0.16,h+0.06) : h+0.06`，AI 精模车流 `getHeight+0.13`（旧 +0.02，比盒子车 0.14 低 0.12m）；悬挂起伏只向上 0..0.012m。`controller.ts` 同时修了骑行中换车未继承旧位置的问题。
- **P0 修机位串台**：`main.ts` `player_ninebot / player_scooter` 机位的 `bikeType` 前驱写反（要 ninebot 却设 scooter → 循环成辽E），现按 ninebot←car、scooter←ninebot 正确直达；`player_liao_e_car` 机位临时隐藏街区 AI 车流（`TrafficSystem.setVisible(bool)`，异步加载的精模车也遵守 hidden 状态，下一机位自动恢复），并把相机拉近到 3/4 前侧。`cineLiaoECarView` 的 `gy` 同步改为 `max(0.16,getHeight+0.06)`，预告片车拍不再埋胎。
- **P1 治水 · 河床压低**：新增 `world/riverCarve.ts`，沿 `macroData.waterways` 逐点到折线距离：104m 河槽（半宽 52m）及两岸压到 **≤ −13.65m**（水面 −11.85 − 1.8），外侧 8m 平滑过渡回原 DEM，只压不抬。因地形网格 18m/格，只压到 52m 边界仍会有 410 个采样点被三角插值顶出水面，故把「安全河岸」放到 52+18+2=72m、72–80m 做 8m 缓冲；按水面 38,125 点采样验证全部 ≤ −13.65m、0 穿出。`main.ts` 高度链改为 `真 DEM → riverCarve → 大峪台地 → 道路面层`；滨河人工步道/护栏保留原设计采样（不被压低），只把河床/水面/树/桥墩交给新高度。
- **P1 治水 · 连续水面 ribbon + 新材质**：查明「绿三角戳穿蓝水面」除了河床高，还因为旧 `addRibbon` 对每段折线各画独立矩形——104m 宽水带在拐弯处外张漏出地形。新 `addWaterRibbon` 沿折线逐点平均切线/法线、左右岸共享顶点连成连续带，拐弯 0 缺口；水面仍 104m 宽、固定水位 −11.85m、UV 以 24m 一格沿程展开。新 `world/waterSurface.ts`：256² 程序化多方向波法线（DataTexture，Repeat、Mipmap、anisotropy=8、随主循环 `city.updateWater(elapsed)` 滚动 offset）；材质 `MeshStandardMaterial` blue-teal，`roughness:0.14 / metalness:0.28 / envMapIntensity:1.35`，透明 0.95，柔和青蓝高光。
- **P1 治水 · 树不进河**：`dayuRoad.ts` 行道树改为按树穴实际 `getHeight(tx,tz)` 判定，中心或树穴 ≤ −11.3m 跳过；`taizichengRiverside.ts` 10 棵滨河树按 `groundAt(tx,tz) ≤ −11.3 或 isInWaterCorridor(tx,tz)` 过滤（后者由 riverCarve 的 `distanceToWater ≤ 60m` 提供），不再「水里冒树尖」。`stylizedGrass.ts` 的 2600 株实例化草也不再被 `Math.max(0.08,h)` 强抬到水面：地面采样 ≤ −11.3m 的株位直接跳过（同 1 DrawCall，少了水里的绿色小尖刺）。
- **P1 修桥面**：`dayuRoad.ts` 新增 `createAsphaltGrainTexture`（256² 无缝灰蓝黑骨料颗粒 + 低频油渍明暗，CanvasTexture SRGB、Repeat、Mipmap 三线性、anisotropy=8、bumpMap 0.035）；`StripMesh` 增加 UV（横向按路宽归一、纵向 4m 一格）；桥面/连线道路改用沥青颗粒贴图，夜间/雨夜乘色同步改为不压黑贴图的冷灰蓝。原有双黄线/白色边线保留，并新增双侧白色车道虚线（每 9m 一段 6m 实线，路面 +0.022 防 z-fight，桥面同样连续铺设）。
- **P1 实景合龙 · 真楼轮廓**：大峪周边 12 栋手写盒楼仍按第一轮方案由 Overture 东扩真实轮廓替换（+348 → 总 5,474，过滤 34 → 渲染 5,440；大峪补片 117 栋实景楼带 AABB 碰撞，`dayuDistrict.stats {meshes:45,colliders:997,buildings:127}`）。OSM 两文件（大峪 15 栋 / 滨河 3 栋）保留为原始底数：实测盒楼区 OSM 仅检察院 1 栋且压自建滨河南路，无法填满 12 栋；故图形用同源 Overture、OSM 做交叉校验，README/CHANGELOG 如实记录。新增白天窗格贴图后周边真楼不再是素白盒。
- **P1 实景合龙 · 卫星底图默认开启（自建区遮罩版）**：`world/satBasemap.ts` 给 dayu / riverside 两张 Esri z17 贴地图生成 alphaMap：大峪自建校园 + 5 条自建路/停车场范围、滨河自建景观带（x[−690,−40], z[140,515]）从卫片抠掉（alpha=0），其余铺真实影像；`main.ts` 默认 `satBasemaps.group.visible=true`，`?satregional=0` / `setRegionalSat(false)` 可关。这样既有真实城市/河岸肌理，又不会出现「真实学校底图叠在自建操场」的重影（旧全幅叠加实测两套世界打架，故没有采用无遮罩方案）。
- **P1 实景合龙 · 铺装与绿篱**：新增 `world/pavingTextures.ts`（256² 程序化、SRGB、Repeat、Mipmap、anisotropy=8）——暖灰透水方砖（4×4 块、拼缝/骨料/四孔透水孔/细槽）与深浅灰花岗岩拼花（4 条横向带错缝混宽石板 + 颗粒）。`taizichengRiverside.ts` 枫叶广场 80×159m 大白板换 `graniteMat`（roughness .42），其余步道/前庭换 `paverMat`；`groundPatchGeometry` UV 改世界米/2.4、`stripGeometry` 增沿程 UV；广场加 **InstancedMesh 绿篱花坛**（石质花池 + 2 道绿篱，南北中轴留入口，每 3 段点缀红/黄/粉/白小花，共 3 个 draw call 级别）。`streetAndCommunityBuilder.ts` 四条人行道与三处社区广场全部换暖灰透水砖，Box/Plane UV 按真实米数重排；沥青颗粒桥面同款思路统一。
- **P1 手机可玩细化**：`touchControls.ts` 启用条件改为 `pointer: coarse || 'ontouchstart' in window`（`?touch=1/0` 可强制）；右下新增显式 **「冲刺」按住按钮**（manualSprint，按下/松开派发 ShiftLeft keydown/up，与摇杆推满 autoSprint 解耦，互不覆盖）；小地图在横屏小高度不再隐藏，缩到 88px 固定在摇杆上方（竖屏 92px），不压摇杆/按钮。`styles.css` 同步。`pipeline/verify_touch.mjs` 增补：8 个触屏按钮齐全、横屏小地图可见且不与摇杆/动作组重叠、按住冲刺 manualSprint=true+sprint=true、松开归零、自动冲刺仍生效。
- **P1 预告片 `pipeline/rec_trailer.mjs`（新，入库）**：Playwright Edge 无头逐帧（`setHudVisible(false)` 纯画面 + 左下章节字幕/轻暗角）→ 管道 JPEG → `process.env.FFMPEG_PATH || 'ffmpeg'`；默认 1280×720@30fps、48s、libx264 veryfast CRF19 yuv420p + faststart；支持 `--width/--height/--fps/--seconds/--out/--url/--preview`；输出默认 `forge_runs/trailer/benxi_ergao_trailer.mp4`（不入库）。9 段平滑运镜：校园晨光高机位缓推 → 地下篮球馆 → 峪溪街商业街航拍下降 → 辽E 车尾追拍转侧 → 17:12 晚霞门头 → 枫叶广场环绕 → 峪溪桥飞越 → 辽E 车头环拍 → 校园全景拉远定版。脚本不写死 ffmpeg/输出绝对路径。
- **公网/CI**：`index.html` 空 favicon、campus 正射改相对路径（第一轮）；`fetch_open_geo.py` docstring 去本机路径、加瓦片缓存/节流/退避；`.github/workflows/ci.yml` 的 check:public 现应通过干净树（见交付报告 commit SHA 与 Actions 状态）。测试探针 `__BENXI_DEBUG__.sampleTerrain(x,z)` 返回 `{baseHeight,roadAwareHeight}` 供验收查河床/道路高度。
- **验收（v0.15.0 终验）**：`npm --prefix web run build` 通过（0 error）；`pipeline/verify_touch.mjs` **27/27 PASS**（桌面非触屏不启用；触屏自动启用；横屏小地图 88px 可见且在视口内、不压摇杆/按钮；8 个触屏按钮齐全；按住冲刺 manualSprint=true/sprint=true、松开归零；摇杆推满自动奔跑 0.7s 走 18.56m、轻推 0.24 不冲刺、松手 drift 0；空白拖拽 yaw −0.627→−0.991；E 真投篮 0/0→0/1；Q ninebot→scooter；F 上车；油门 44km/h；转向；V tpp→fpp→tpp；飞行；设置开合；0 console error / 0 debug error）。`pipeline/verify_paths.mjs` **5/5 PASS**。干净提交树 `scripts/check_public.mjs` → `PUBLIC CHECK PASSED (145 files scanned, 0 leaks, 0 oversized assets)`。`pipeline/capture_views.mjs --out forge_runs/v0.15.0` 33 机位终验：0 黑屏 / 0 consoleErrors / 0 pageErrors / 0 debugErrors（最小 meanLuma 68.79，33 张全部非黑）；预告片 `rec_trailer.mjs` → `forge_runs/trailer/benxi_ergao_trailer.mp4`（1440 帧 / 48.00s / 30fps / 1280×720 / H.264 High yuvj420p / libx264 / 约 7.2 Mbps，最终尺寸 41.30 MB = 43,306,554 字节；无音轨）。
- **版本**：`package.json` / `web/package.json` / HUD / index 标题 → v0.15.0。
## v0.12.0 — 2026-12-30 「四轮上路 · 烟火人间」
- **辽E 微型纯电小车（`player_liao_e_car.glb`，5 节点 / 212 KB）**：奶白 + 薄荷青双色车身（3.3×1.55×1.58m）、深色反光车窗、后视镜、门把手、前后蓝牌、圆形大灯、尾灯、左右转向灯；`car_body` + `wheel_fl/fr/rl/rr` 四轮独立节点（原点在轮心），材质名 `car_paint/car_accent/car_glass/car_tire/car_rim/car_headlight/car_taillight/car_turn_l/car_turn_r/car_plate/car_trim`。
- **四轮驾驶物理（`controller.ts`）**：`BikeType` 扩为 `ninebot | scooter | car`，`Q` 三车循环；car 参数 maxSpeed 105 km/h、accel 7.5、brake 16、drag 0.9、倒车最低 -5 m/s；转向速率随速度 1.9 → 0.55 rad/s 衰减（比两轮钝），四角碰撞采样（半宽 0.72 / 半长 1.35）被挡则 `speed *= 0.2`；车身侧倾 ±0.06 + 悬挂起伏；四轮独立滚动 + 前轮转向；刹车尾灯 1.2→3.5、转向灯 2.2Hz 闪烁、头灯常亮；`F` 上车阈值 car 4.6m、`camDist` 8.8、第一人称眼高 1.35。
- **修掉一个老 Bug**：骑行转向左右反向 —— 相机在车尾时世界 +X 落在屏幕左侧，原 `heading += steer` 导致按 D 往左拐；改为 `heading -= steer`（两轮/四轮同步修正，前轮/车把视觉偏转同向修正）。
- **车辆音效（`vehicleAudio.ts` 新建）**：WebAudio 懒初始化，`setEngine(ratio, kind)` 引擎音（低频振荡 + 低通 + 增益随转速），`horn()` 双音 0.35s 喇叭（`H` 键），`blip()`；不可用时静默。
- **加速 buff**：`PlayerController.setSpeedBoost(seconds, mult)` —— 步行/骑行最大速度同乘倍率，`update()` 递减，供「吃烤豆皮加速」等玩法调用。
- **AI 车流换精模（`trafficSystem.ts`）**：异步加载 `traffic_sedan.glb` / `traffic_van.glb`（4.4×1.8×1.45m / 4.6×1.85×1.95m），按材质名 `traffic_body/glass/tire/light` 合并几何后按车型建 InstancedMesh（body 开 instanceColor 染车漆），每 4 辆 1 辆面包车；旧盒子车流退场；加载失败静默回退。
- **商业街烟火气（`streetAndCommunityBuilder.ts`）**：8 块本溪味招牌（新增「本溪烤豆皮」「小市羊汤馆」「蜜雪奶茶 · 冰城」）；5 色条纹遮阳棚（伸出 1.26m + 前缘垂帘 0.2m + 棚下暖光灯带）；卷帘门/玻璃门 + 门内暖光背板 + 橱窗玻璃 + 台阶 + 墙垛 + 招牌描边；24 对红灯笼（球体压扁 + 金盖金穗，夜间提亮）；约 50 段路边护栏（避开斑马线/路口/小卖部门口）；27 片斑驳树影贴地面片（`polygonOffset` 防 z-fight）。全部 InstancedMesh / 纯视觉零碰撞。
- **行人系统 2.0（`pedestrianSystem.ts` 新建）**：4 个原型（男/女校服学生、男/女居民）按关节拆 11 个合并部件，每原型每部件 1 个 InstancedMesh（44 draw call 撑 33 人），克隆骨架照常跑 `animateAnimeCharacter`，随机初始段/相位/±10% 步速防齐步走；人群 6 → 33 人（峪溪街两侧、南侧路、校门口、西街、北街、口袋公园、操场边、东社区）。
- **GTA 风爆梗分支对话（`storySystem.ts` 新建）**：深蓝半透明对话卡片（z-index 60、打字机、`[1][2]` 选项、Esc 关闭）；5 个摊位消费（煎饼 6 元 / 烤串 15 元 / 烤豆皮 8 元 / 水果 5 元 / 文具 10 元 → 各给 20~30s 加速 buff，25s 冷却）；老张查校牌、小陈约球、王阿姨打饭不抖勺（地下 -2F 判定）、艺术中心弹钢琴（WebAudio 现场合成旋律）；零花钱 ¥20 标签。
- **角色精修（`animeCharacter.ts`）**：512×512 动漫脸贴图（渐变虹膜/双高光/睫毛/腮红）、分层刘海 + 侧发 + 马尾/双马尾 + 发圈、本溪校服立领/拉链/紫色校徽/下摆白边、双肩包 + 肩带、白底运动鞋、Q 版头身比；6 个 NPC 专属外观（`npcsAndMemories.ts`）。
- **新道具**：`street_stall_kaodoupi.glb`（3.45×1.51×2.37m，8,288 tris，385 KB）烤豆皮 · 烤冷面摊（不锈钢推车 + 铁板豆皮/冷面/香肠 + 玻璃展示柜 + 红白条纹棚 + 3D 文字招牌 + 暖光灯泡 + 热气 + 雪糕冰柜）摆西街 v=66；峪溪街人行道边成排停放 8 辆电动车（4 九号 + 4 踏板，manifest 挂载，纯视觉）。
- **验收机位 20 → 23**：新增 `player_liao_e_car`（峪溪街四轮小车 3/4 特写）、`street_crowd`（商业街全景）、`street_awning`（条纹遮阳棚 + 红灯笼近景）；`setHudVisible(false)` 同时隐藏 toast。
- **验收**：`npm run build` 通过；`verify_paths` 5/5 PASS；`capture_views` 23 机位 0 黑屏 / 0 consoleErrors / 0 pageErrors。

## v0.11.0 — 2026-12-30 「精模入库 · 烟火二高」（冲刺 v1.0 第 2 轮）
- **Blender 4.2 精模产线开张**：新增无头批量建模脚本（`pipeline/_generated_bpy/build_round2_assets.py`，本地生成、不入库），统一「米制单位、原点在地面中心、正面朝 three.js +Z」；全部使用 Principled BSDF 4.2 合法输入（Base Color / Metallic / Roughness / IOR / Alpha / Emission Color / Emission Strength / Coat Weight），导出 glTF 2.0 Binary（+Y up、apply modifiers），7 件 `.glb` 共约 1.5 MB（单体 133–302 KB），并在 `web/public/models/generated/manifest.json` 登记（原子写：`.tmp` → rename）。
- **玩家载具精模（`mount: player_*`）**：
  - `player_ninebot.glb`（4,228 tris / 1.90m 长）：浅青白车身 + 深灰踏板，环形 LED 大灯（自发光环 + 透镜）、圆形仪表、后视镜、前碟刹盘、后减震、座垫、后货架与尾箱、红色尾灯、白框绿牌；座高约 0.84m、把高约 1.06m。
  - `player_scooter.glb`（3,228 tris / 2.11m 长）：橙色「鬼火」大板车身 + 深橙座桶与下包围、前脸斜面与风挡、后视镜、双雾灯 + 矩形大灯、排气筒、扶手、尾灯、绿牌。
  - 经 `manifestLoader` 自动替换 `bikeModels.ts` 程序化简模（`controller.createBikeRig` 的 `bikeOverride` 链路），骑行物理与速度表零改动。
- **街车精模**：`benxi_city_car.glb`（4,232 tris / 4.63m × 2.14m × 1.48m）现代三厢家用轿车——侧面轮廓挤出车身 + 同色座舱壳 + 四块深色玻璃（前挡/后挡/两侧窗）+ 车顶、镀铬腰线与格栅条、发光大灯/尾灯、蓝牌（前后）、后视镜与门把手、深色裙边；按 `localToWorld` 停进西苑停车场空位（局部 u=-17.4, v=66.4，车头朝 +u）。
- **四个烟火气摊位（纯视觉，零 collider）**：
  - `stall_breakfast_jianbing.glb`（4,696 tris / 2.16×1.50×2.45m）：不锈钢早餐车 + 红色裙板、鏊子与煎饼/鸡蛋、玻璃保温柜与叠饼、红白条纹斜棚、黄色招牌「煎饼果子」（3D 中文字）、热气团、暖光灯泡、价签。摆西街外侧人行道（u=-10.9, v=50）。
  - `stall_kebab_bbq.glb`（7,164 tris / 2.30×1.50×2.98m）：炭火烤串车——炭槽 + 发光炭火 + 烤架 + 9 串烤串（肉/青椒交替）、烟囱与烟团、暗红/米白条纹棚、招牌「炭火烤串」、暖光灯泡、酱料瓶与盘子。摆西街夜市位（u=-10.9, v=58），与煎饼摊组成西街外摆排档。
  - `stall_fruit.glb`（7,560 tris / 1.55×2.50×2.32m）：蓝色三轮车（前 1 后 2 轮 + 驾驶室 + 货厢）+ 绿黄条纹彩棚 + 四箱水果（苹果/橙子/西瓜/梨）+ 电子秤 + 价签 + 招牌「新鲜水果」。摆北街外侧人行道（u=36, v=-11.5）。
  - `stall_stationery_snack.glb`（5,084 tris / 1.95×0.98×2.32m）：折叠桌 + 红布围挡「二高文具」+ 蓝白条纹棚 + 12 盒彩色文具零食 + 作业本 + 笔筒 + 棒棒糖罐 + 招牌「文具 · 零食」。摆东门商业街二高文具店门前（u=155.6, v=94）。
- **HUD 时间显示修复 + 三档快捷时间**（`hud.ts` / `main.ts` / `styles.css`）：
  - 新增 `initialHour` 构造参数，`main.ts` 传入 `sky.currentHour`；新增 `formatHour()` / `syncTimeUI()` 作为滑杆、标签、快捷按钮的唯一出口——首次进入显示 `14:30 晴朗蓝天`、滑杆停在 14.5，不再写死「本溪晚霞 / 16.5 / 16:30」；天气按钮切回按真实 `st.hour` 格式化。
  - 新增三档快捷胶囊「☀️ 晴朗 14:30 / 🌇 晚霞 17:12 / 🌧️ 雨夜 20:30」，切换时同步滑杆、文字与天气按钮状态（含雨天态互斥）。
- **验收机位修正与扩充**（`main.ts` presets，18 → 20 张）：
  - `taizicheng_west`：原机位落进 Overture 高楼内部 → 改为西街南段上空俯瞰（u=-10, v=120, y=60 → 西苑 u=-42, v=90），可见红顶 6 层板楼、停车场、凉亭、西街与操场。
  - `taizicheng_north`：原机位同样穿楼 → 改为北街西段沿街视角（u=10, v=-2, y=22 → 北苑 u=70, v=-26），可见北街、三栋红顶板楼、校园围墙与圆厅。
  - `b1_art_center`：机位东移越过楼梯井（u=26, v=40 → u=64, v=32），画架/画廊/钢琴成为主体。
  - 新增 `player_ninebot`（操场边 3/4 前侧载具特写）与 `stall_west_street`（西街煎饼果子 + 炭火烤串两摊同框）。
- **总审计复核**：v0.10.0 第 1 轮三大项逐条读码 + 18 图复核通过；修复 2 个 P1（HUD 时间不一致、两个街区机位穿楼），复核结论 PASS。
- **验收**：`npm run build` 通过（`index-GlEZgtnX.js` 1,127.71 kB）；`verify_paths` 5/5 PASS；`capture_views` 20 机位 0 黑屏 / 0 consoleErrors / 0 pageErrors；`probe_hud` 四态（初始/晚霞/雨夜/晴朗）标签与滑杆全部一致。

## v0.10.0 — 2026-12-30 「旗舰画质 · 光影跃迁」
- **红砖校名塔「斜波纹摩尔纹」根治**（`campusBuilder.ts` `createDeepBrickTexture`）：原 16px 细砖缝 + 关闭 Mipmap + 每 2.5m 高频 repeat 导致 21.6m 塔楼远景严重斜波纹。改为砖块放大一倍（`rowH=32`/`brickW=128`）、灰缝柔和深褐 `#4a251d` 1.5px、砖面随机明暗噪点；纹理过滤改三线性 Mipmap（`LinearMipmapLinearFilter` + `generateMipmaps` + `anisotropy=8` + `SRGBColorSpace`），重复密度降为每 3.8m 一次——波纹消除、砖色更实。
- **操场侧竖排校名补齐**（`createNameTower`）：西立面 `x=-(w/2+0.08)`、`rotation.y=-π/2` 新增同款 2.4×15.4 竖排白字（与南面共用材质，photo_day 主视角可见）；`createVerticalNameTexture` 各向异性 4→8；夜间校名转微弱暖白 `#ffe9c4`（MeshBasic 不受光照，保持清晰）；塔身南/西立面 2–5F 两侧补 1.7m 短白色水平嵌条（抖音实拍细节）。
- **地下篮球馆 Bug 修复 + 精装修**（`undergroundBuilder.ts`）：
  - **穿模漏影根治**：`addWall`/`artFloor`/`canFloor`/`court`/`svcCounter`/`art_carpet` 全部 `receiveShadow=false`（露天步梯井口 `buildVisualSteps`/`buildEntranceWell` 保留受影）——地上教学楼与篮架的巨型黑影不再穿透地面印在地下白墙与木地板上；立体感改由踢脚线/墙裙层次与室内点光表达。
  - **篮圈悬空硬 Bug**：原 `rim` 在 `hx-dir*1.85, y+3.05`（飘离篮板 1.25m 且高于板心）→ 篮板前移贴臂 `hx-dir*1.05, y+3.05`（PlaneGeometry 白玻 + 红框线贴图），橙圈紧贴板前 `hx-dir*1.52, y+2.75`，下方加半透明白色网格篮网锥体；两篮架（82,1 / 50,-1）严格对齐端线。
  - **精装修（全视觉零碰撞）**：东实墙/南实墙 1.4m 深蓝灰防撞墙裙 + 0.15m 浅原木踢脚线；两篮架正后方深蓝软包护垫（东贴实墙、西为移动式软包墙带立柱——西侧实为开放空间无实墙）；东/西红底金字与深蓝白字横幅天棚吊杆悬挂；北侧高处 LED 记分牌「高三(13)班 68 : 66 高三(5)班」（深色边框+吊杆）；球场南侧两排阶梯原木看台；天花板 4 道浅灰钢桁架（上弦/下弦/腹杆 InstancedMesh）+ 5×5 工业风工矿吊灯阵列（外壳/亮面板/吊线三 InstancedMesh）。
- **全局光影跃迁**（`skySystem.ts` + `main.ts`）：
  - 默认时间 16.5→**14.5（晴朗午后）**；晴朗白天（8.5–15.8）改为通透湛蓝：天顶 `#1d4ed8`、中段 `#60a5fa`、地平线 `#dbeafe`、雾 `#cfe6f9`、阳光 `#fff7e6`×2.25、半球 `#93c5fd`/`#7c6f64`×0.95、环境光 0.36；shader 新增 `uWarmGlow` 门控——白天 duskBand/haze 降到 4%/12%（去脏灰蒙版），傍晚 16.2–18.5 渐强。
  - **金色晚霞**（15.8–18.6，峰值 17.2=17:12）：天顶柔和靛蓝 `#2e5090`→中段柔紫蓝 `#7b8cde`→地平线暖橙金 `#ff9e5e`/`#ffd28a`，阳光 `#ffcf87`×2.0，拉长阴影氛围；雨夜实景（`isRainy`）原样保留。
  - **真实环境反射**：`RoomEnvironment` + `PMREMGenerator` 生成 `scene.environment`（初始 0.45）；`applyState` 按模式动态调强度（白天 0.48/晚霞 0.38/雨夜 0.28/夜景 0.32）；楼梯塔青黑玻璃幕墙 `roughness 0.12`/`metalness 0.25`/`envMapIntensity 1.3`——玻璃、水面与后续载具车窗呈现高级反光。
- **验收**：`npm run build` 通过；`verify_paths` 5/5 PASS（物理碰撞零改动）；`capture_views` 18 机位 0 黑屏 0 console/page 报错。

## v0.9.0 — 2026-12-30 「围墙 2.0 · 富虹太子城」
- **校园围墙真墙实装（视觉 2.0）**：按真实校界 6 点坐标整圈重建，替代旧 0.9m 底座 + 1.35m 黑栏杆的“细栏杆”观感。新围墙为蘑菇石墙裙（0.4m）+ 米白墙身（0.95m）+ 混凝土压顶 + 顶部黑横梁，上沿 1.36m 镂空矛尖铁艺栅栏（canvas 贴图 alphaTest 剪裁，UV 按 1.2m 平铺），每 4.8m 一根红砖方柱带压顶帽，转角/墙端对齐去重；合并 BufferGeometry 批量出图。
- **三豁口精确让位**：南门（u84，16m 宽）、东门（u125.8，12m 宽）、西南凹墙段（u0.4..8.6）全部按门宽 + 余量切段；地下食堂南口（v126 井口）与艺术中心北口（v30..42）围墙同步让位，贴墙行走不穿模、双校门通行无阻。
- **富虹·太子城街区（西/北）开建**：西街（u-5.6）与北街（v-6.4）市政路（沥青 + 双侧人行道 + 路缘石 + 中线黄线 + 5 条斑马线 + 约 17 盏路灯 + 行道树 + 5 辆路边停车）；富虹·太子城西苑（草坪 + 2 步道 + 3 栋 6 层板楼带窗格贴图 + 停车场 5 车位 + 凉亭长椅 + 名称标牌）、北苑（3 栋板楼 + 长椅树池）、西南凹口口袋公园（铺装 + 3 花池 + 长椅 + 树，避开地下入口楼梯走道）；6 栋楼全部带碰撞，校门/楼梯/验收路径零堵点。
- **验收**：`capture_views.mjs` 机位 14→18（新增 wall_south / wall_west / taizicheng_west / taizicheng_north）；`verify_paths.mjs` / `capture_views.mjs` 等待超时 25s→150s（适配无头浏览器首次着色器编译耗时），`verify_paths` 5/5 PASS。
- **排查记录**：启动耗时与 v0.9 无关——headless Edge 的 D3D11 ANGLE 每进程首次渲染存在约 30s 着色器编译，`nodistrict` / `nowall` 二分复现，验收脚本已放宽等待而非回退代码。

## v0.8.0 — 2026-12-30 「地下城 · 双重扩张」
- **地下世界按实拍标注重做（真·大两层）**：
  - **B1 艺术中心**（`u0..74 × v0..66`，-4m，层高 3.85m）：画廊 8+4 幅油画、素描画室（12 画架环绕石膏像）、钢琴角与落地镜、暖色射灯；天花在北口井位留真实开洞。
  - **B2 食堂+体育中心**（`u0..88 × v70..134`，-8m，层高 8m）：西侧学生食堂（北墙 6 窗打饭位 + 远端岛台 6 窗 + 24 组蓝白桌椅），东侧新增**标准全场室内篮球馆**（橙色木地板标线 + 两侧篮架）、4 张乒乓台、器材室·更衣室（双门洞 + 置物架）。
- **两个入口按用户三张标注截图重定位**：南口（校门外下穿楼梯）自旧位左移并伸出西南围墙外（`u0.5..8.5 × v114..126`，入口在 `v=126` 校墙外），井口翻新「校门外步梯 · 通篮球馆」；北口艺术中心入口南移至跑道北段（`u12..20 × v30..42`，入口朝南），原标注位置维持“无门实墙”。西南围墙物理碰撞与视觉铁栅同步开出豁口。
- **修复「教学楼楼梯只能上到 2F」**：`fullInteriorBuilder` 折返楼梯物理斜坡轴向 `'u'`→`'v'`，视觉斜坡几何同步改沿南北向倾斜；实测三座塔楼 1F→2F→3F→4F→5F→天台（19m）全程可爬，2F 走廊横向衔接正常。
- **地下大循环实测走通**：`verify_paths.mjs` 路径 1 更新为「校门外南口 → -2F 食堂·篮球馆 → 内部大楼梯(u40..50) → -1F 艺术中心 → 跑道北口出地面」，5/5 全 PASS；`capture_views.mjs` 扩至 14 机位（新增 `b2_gym`）0 黑屏 0 报错。
- **细节**：王阿姨随食堂 1 号窗迁至新北墙打饭位；小地图地下分区名更新为「-2F 食堂·篮球馆 / 艺术中心 -1F」；移除临时 physicsProbe 调试口。

## v0.7.0 — 2026-12-30 「校服觉醒」
- **本溪二高紫色校服 1:1 还原**：白上胸/肩/双袖（外侧双黑细条纹）+ 葡萄紫宽横带（下缘细白嵌线）+ 纯黑立领/衣身/袖口 + 黑裤侧单白条 + 左胸紫框校徽 + 蓝白学号胸牌；学生 NPC 自动同款；VRM 主角骨骼挂载校服叠加层（`U` 切换）。
- **GTA-6 级骑行**：`Q` 召唤/切换浅青白九号电动车（42km/h）与橙色鬼火踏板（58km/h）、`F` 上下车、`W/S` 油门刹车惯性、`A/D` 速度相关压弯转向、大号 KM/H 速度表；`V` 循环第三人称/第一人称/环视；Web Audio 零素材分材质脚步声（concrete/asphalt/tile/grass/plastic_track/metal_stairs）。
- **无限体力冲刺**：移除原神风耐力条，`Shift` 3 倍速跑（7.6→22.8 m/s），细分步进碰撞防穿墙。
- **GTA-6 风格 HUD**：左上角半透明任务卡（五阶段主线：返校报到→课间补给→文体课→放学扫货→城市探索，实时距离与转向提示）、左下角 196px 带指北针圆形旋转小地图（蓝黄导航线 + 区名/路名动态标注）、底部键位胶囊栏随步行/骑行切换、右上角时间滑杆与工具条。
- **本溪「活城市」**：峪溪街（东街环路 6 车 30km/h）/翠溪路（南街环路 4 车 26km/h）/滨河北路（远山车流）InstancedMesh 低 DrawCall AI 车流、4 台电动车、2 座智能红绿灯（绿9s/黄2.5s/红11s）、黄黑隔离带、6 名走动学生/居民 NPC、3 块蓝底白字路牌与「本溪枫叶季」灯箱。
- **实景教学楼精修**：1–4F 暖红褐砖 + 白腰线、5F 整圈米白墙、6F 竖排白字红砖校名塔楼 + 白色镂空方框塔冠、青黑玻璃楼梯塔 + 青色发光条；围栏外米黄/亮蓝竖条住宅楼。
- **5,126 栋城景夜灯**：合并几何补 UV + CanvasTexture 窗格 emissiveMap，夜间/雨夜点亮成片窗户仍保持单 DrawCall；17:12 晚霞色温三段式调优。
- **豆包 Blender .glb manifest 加载器**：`web/public/models/generated/manifest.json` 存在即按坐标挂载替换简模，`player_` 前缀条目注入骑行载具替换，404 静默回退。
- **修复**：进页面不再自动加载下载的 `.vrm`（消除启动卡顿与“校服壳”角色 Bug）；版本号全站统一 `v0.7.0`；耐力系统彻底移除。
- **验收**：`npm run build` 零错误；`verify_paths.mjs` 5/5 PASS（地下双入口与双校门无堵）；`capture_views.mjs` 13 视角 0 黑屏 0 报错。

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
