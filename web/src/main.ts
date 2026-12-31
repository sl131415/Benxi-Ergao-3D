import './styles.css';
import { asset } from './assetPath';
import * as THREE from 'three';
import type { GpsPhotoPin } from './geo/gps';
import type { MemoryItem, ParcelData, SatelliteMeta } from './types';
import { localToWorld, worldToLocal } from './types';
import { ChunkManager, GeoProjection } from './geo/projection';
import { SkySystem } from './render/skySystem';
import { PostFxPipeline } from './render/postFx';
import { installLightPool, updateLightPool, getLightPoolStats } from './render/lightPool';
import { pruneShadowCasters, updateRegionCulling, getShadowPruneStats, getCullStats } from './render/performance';
import { createNameTagSprite } from './render/toonMaterials';
import { buildTerrainAndCity, createElevationSampler } from './world/terrainAndCity';
import { buildOvertureCity } from './world/overtureCityBuilder';
import { buildCloudSea } from './world/cloudSea';
import { loadBlenderLandmarks } from './world/landmarksLoader';
import { buildCampus } from './world/campusBuilder';
import { buildStreetAndCommunity } from './world/streetAndCommunityBuilder';
import { buildDayuDistrict, createDayuHeightSampler } from './world/dayuDistrict';
import { buildDayuRoad, createRoadAwareHeightSampler } from './world/dayuRoad';
import { buildTaizichengRiverside } from './world/taizichengRiverside';
import { buildTaizichengDistrict } from './world/taizichengDistrict';
import { buildRegionalSatBasemaps } from './world/satBasemap';
import type { RegionalSatLayerSpec, RegionalSatMeta } from './world/satBasemap';
import { createRiverCarvedHeightSampler } from './world/riverCarve';
import { GlbManifestLoader } from './world/manifestLoader';
import { buildStylizedGrass } from './world/stylizedGrass';
import { PlayerController } from './player/controller';
import { buildNpcsAndMemories } from './interaction/npcsAndMemories';
import { BasketballGame } from './interaction/basketballGame';
import { StorySystem } from './interaction/storySystem';
import { CampusHUD } from './ui/hud';
import { initTouchControls } from './ui/touchControls';
import { TeleportModal, injectTeleportStyles } from './ui/teleportModal';
import { getTeleport, type TeleportPoint } from './world/teleportRegistry';
import { CombatSystem, injectCombatStyles } from './combat/combatSystem';
import type { TouchControlsHandle } from './ui/touchControls';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function createLoadingOverlay() {
  const div = document.createElement('div');
  div.id = 'loading-overlay';
  div.innerHTML = `
    <div class="spinner"></div>
    <div style="font-size:16px;font-weight:800;">正在加载本溪二高 · 太子城开放世界 v1.0.0…</div>
    <div style="font-size:12px;color:#94a3b8;" id="load-status">加载 6km 本溪地图、真实 GPS 图钉与轻原神渲染管线</div>
  `;
  document.getElementById('app')!.appendChild(div);
  return {
    setText: (t: string) => {
      const el = document.getElementById('load-status');
      if (el) el.textContent = t;
    },
    hide: () => {
      div.classList.add('hidden');
      setTimeout(() => div.remove(), 450);
    },
  };
}

async function boot() {
  const loader = createLoadingOverlay();
  const app = document.getElementById('app')!;

  try {
    const __bt0 = performance.now();
    const mark = (name: string) => { if (new URLSearchParams(location.search).get('bootlog') === '1') console.info('[boot-ms]', name, Math.round(performance.now() - __bt0)); };
    mark('start');
    const chunkMgr = new ChunkManager();
    const [chunk, parcelRes, memRes, satRes, macroRes, gpsRes, detailRes, overtureRes, satDayuRes, satRiverRes] = await Promise.all([
      chunkMgr.loadChunk('0_0'),
      fetch(asset('static-data/parcel_benxi_ergao_taizicheng.json')),
      fetch(asset('static-data/memories_data.json')),
      fetch(asset('static-data/satellite_meta.json')).catch(() => null),
      fetch(asset('static-data/gis_macro.json')).catch(() => null),
      fetch(asset('static-data/gps_pins.json')).catch(() => null),
      fetch(asset('static-data/gis_details.json')).catch(() => null),
      fetch(asset('static-data/gis_overture.json')).catch(() => null),
      fetch(asset('static-data/sat_dayu_meta.json')).catch(() => null),
      fetch(asset('static-data/sat_riverside_meta.json')).catch(() => null),
    ]);
    if (!parcelRes.ok) throw new Error('未能加载 v1.0.0 校区蓝图数据');
    const parcel = (await parcelRes.json()) as ParcelData;
    // 可选数据源全部容错解析：公开克隆没有卫星底图/回忆/宏观数据，任何 404/HTML 都静默回退
    const safeJson = async (r: Response | null): Promise<any> => {
      try {
        return r && r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    };
    const memories: MemoryItem[] = ((await safeJson(memRes))?.memories || []) as MemoryItem[];
    const satMeta: SatelliteMeta | null = (await safeJson(satRes)) as SatelliteMeta | null;
    const macroData: any = await safeJson(macroRes);
    const gpsPins: GpsPhotoPin[] = ((await safeJson(gpsRes))?.pins || []) as GpsPhotoPin[];
    const gisDetails: any = await safeJson(detailRes);
    const overtureData: any = await safeJson(overtureRes);
    const satDayuMeta = (await safeJson(satDayuRes)) as RegionalSatMeta | null;
    const satRiversideMeta = (await safeJson(satRiverRes)) as RegionalSatMeta | null;
    mark('json');

    loader.setText('组装风动草地、柔和泛光、6 片篮球场与 2024届 5/13 班…');

    const scene = new THREE.Scene();
    (window as any).__BENXI_SCENE__ = scene;
    (window as any).__BENXI_THREE__ = THREE;
    scene.fog = new THREE.FogExp2('#cbe8fc', 0.00055);

    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 6500);
    (window as any).__BENXI_CAM__ = camera;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    // v0.15.5 Phase 1：同步着色器校验会经 ANGLE→D3D11 FXC 卡死主线程；仅 ?debugShader=1 时打开
    renderer.debug.checkShaderErrors = new URLSearchParams(location.search).get('debugShader') === '1';
    renderer.domElement.className = 'webgl';
    app.appendChild(renderer.domElement);

    // 真实环境反射贴图：玻璃幕墙 / 水面 / 载具车窗呈现高级反光质感
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();

    const postFx = new PostFxPipeline(renderer, scene, camera);
    // v0.15.5 Phase 1：全场景只创建 6 盏真 PointLight；所有业务灯位改为虚拟池（原 104 盏）
    installLightPool(scene, { size: 6 });
    const proj = new GeoProjection(chunk.origin);
    const sky = new SkySystem(scene);
    // 高程链（自下而上）：真 DEM → 太子河河床压低（防绿三角戳穿水面）→ 大峪台地融合；道路面层由 dayuRoad 最后叠加。
    const rawElevation = createElevationSampler(chunk);
    const carvedElevation = createRiverCarvedHeightSampler(rawElevation, macroData?.waterways);
    const baseHeight = createDayuHeightSampler(carvedElevation);

    const campus = buildCampus(scene, parcel);
    mark('campus');
    const city = buildTerrainAndCity(scene, chunk, parcel, baseHeight, satMeta, macroData, campus.physics, Boolean(overtureData?.buildings?.length));
    mark('city');
    const street = buildStreetAndCommunity(campus.campusGroup, campus.physics, city.nightCallbacks, gisDetails);
    mark('street');
    buildTaizichengDistrict(campus.campusGroup, campus.physics, city.nightCallbacks);
    mark('district');
    // 过滤与自建校区 / 道路 / 停车场冲突的 Overture 真实建筑（bbox 相交即剔除）。
    // v0.15：大峪片区以东已并入 Overture 真实轮廓（+348 栋）；自建大峪一中的校舍、四条路、停车场位置由本工程
    // 重新建模，落在这些矩形里的真实轮廓（含同源的 6 栋教学楼、检察院、2 栋育龙路旁楼）不重复渲染。
    const selfBuiltRects: Array<[number, number, number, number]> = [
      [1170, 1500, 1395, 1705], // 大峪一中校园（含 OSM 明德楼/格物楼等真实轮廓，由 campusKit 重建）
      [900, 1700, 1325, 1347], // 滨河南路（含人行道）
      [1290, 1700, 1380, 1396], // 一中街
      [1520, 1536, 1388, 1740], // 育龙路
    [1282, 1298, 1336, 1388], // 一中街西连接段
    [1560, 1592, 1352, 1372], // 停车场
    // v0.15.5 Phase 1：补全滨河自建地标，Overture 真楼不再穿插富虹酒店/富虹广场/枫叶广场
    [-181, -139, 249, 291], // 富虹国际饭店主楼（halfW20.46/halfD21）
    [-326, -256, 168, 252], // 富虹广场商业裙楼（69×83.4m）
    [-461, -399, 367, 413], // 枫叶广场 glb 主体（60×45m）
  ];
    if (overtureData?.buildings?.length) {
      overtureData.buildings = overtureData.buildings.filter((b: [number, string, number[]]) => {
        const pts = b[2] || [];
        if (pts.length < 6) return true;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i + 1 < pts.length; i += 2) {
          minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]);
          minZ = Math.min(minZ, pts[i + 1]); maxZ = Math.max(maxZ, pts[i + 1]);
        }
        return !selfBuiltRects.some(([x0, x1, z0, z1]) => maxX >= x0 && minX <= x1 && maxZ >= z0 && minZ <= z1);
      });
      overtureData.count = overtureData.buildings.length;
    }
    const overtureCity = overtureData?.count ? buildOvertureCity(scene, overtureData, baseHeight, city.nightCallbacks) : null;
    mark('overture');
    // 大峪片区：地形补片 + 大峪一中校区 + 一中街/育龙路/滨河南路 + 周边实景楼碰撞（12 栋示意盒子已删，改成 Overture 真实轮廓）
    const dayu = buildDayuDistrict(scene, campus.physics, parcel.frame, city.nightCallbacks, baseHeight, overtureData?.buildings);
    mark('dayu');
    // 连线道路：二高东门 → 翠溪路 → 峪溪桥 → 滨河南路 → 大峪一中北门（2692m），并把沿路高度并入采样器
    const dayuRoad = buildDayuRoad(scene, baseHeight, parcel.frame, city.nightCallbacks);
    mark('dayuRoad');
    const getHeight = createRoadAwareHeightSampler(baseHeight, dayuRoad);
    // 滨河人工景观（翠溪路/滨河步道/护栏/长椅/花坛）是 v0.13 按原始地形设计的：河床压低只改「地形+水面」，
    // 这里给滨河构建器保留压低前的原始采样（否则 z≈471 的步道/护栏会跟着河床沉到水下 1.8m）。
    const riversideLegacyHeight = createRoadAwareHeightSampler(rawElevation, dayuRoad);
    // v0.15 区域卫星正射底图：大峪补片（贴台地/坡面）+ 太子城滨河片区（贴 18m 地形网格，避开校园 z18 底图区）。
    // 用未叠加道路抬升的 baseHeight 采样，保证底图永远在路面 / 铺装之下。
    const satSpecs: RegionalSatLayerSpec[] = [];
    if (satDayuMeta?.boundsENU?.widthM && satDayuMeta.file) {
      satSpecs.push({ meta: satDayuMeta, imageUrl: asset(`static-data/${satDayuMeta.file}`) });
    }
    if (satRiversideMeta?.boundsENU?.widthM && satRiversideMeta.file) {
      satSpecs.push({ meta: satRiversideMeta, imageUrl: asset(`static-data/${satRiversideMeta.file}`) });
    }
    const satBasemaps = buildRegionalSatBasemaps(scene, baseHeight, satSpecs, city.nightCallbacks);
    mark('satbase');
    // v0.15 实景合龙：默认开启「自建区遮罩版」卫星底图——自建校区/路网/景观带处 alpha=0 露出手绘/铺装地面，
    // 其余区域铺真实 Esri z17 影像（由 satBasemap.ts 的 alphaMap 完成）。自建布局与卫片未完全配准的部分被遮罩隔离，
    // 不再出现「真实学校底图叠在自建操场上」的重影；?satregional=0 或 __BENXI_DEBUG__.setRegionalSat(false) 可关回纯手绘。
    if (satBasemaps) satBasemaps.group.visible = true;
    // 太子城滨河片区：翠溪路 / 滨河步道 + 护栏 + 行道树 / 富虹广场裙楼 / 枫叶广场与富虹饭店周边铺装
    const riverside = buildTaizichengRiverside(scene, riversideLegacyHeight, parcel.frame, city.nightCallbacks, (x, z) => carvedElevation.distanceToWater(x, z) <= 60);
    mark('riverside');
    const cloudSea = buildCloudSea(scene);
    mark('cloud');
    const grass = buildStylizedGrass(scene, parcel.frame, getHeight);
    // v1.0.0 三档画质：极速 DPR1/关Bloom/草减半；均衡默认 DPR≤1.5/半强度Bloom；轻原神 DPR≤2/满Bloom/全草
    type QualityTier = 'low' | 'med' | 'high';
    const qUrl = new URLSearchParams(location.search).get('quality');
    let quality: QualityTier = qUrl === 'low' || qUrl === 'med' || qUrl === 'high' ? qUrl : ((localStorage.getItem('benxi3d.quality') as QualityTier) || 'med');
    if (quality !== 'low' && quality !== 'med' && quality !== 'high') quality = 'med';
    const grassInst = (grass as unknown as { mesh: THREE.InstancedMesh }).mesh; const grassMax = grassInst.count || 2600;
    const applyQuality = (q: QualityTier) => {
      quality = q; try { localStorage.setItem('benxi3d.quality', q); } catch { /* private mode */ }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : q === 'med' ? 1.5 : 2));
      postFx.bloomPass.enabled = q !== 'low'; postFx.bloomPass.strength = q === 'high' ? .34 : q === 'med' ? .15 : 0;
      if (grassInst && typeof grassInst.count === 'number') grassInst.count = q === 'low' ? Math.floor(grassMax / 2) : q === 'med' ? Math.floor(grassMax * .75) : grassMax;
      window.dispatchEvent(new Event('resize'));
      document.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((b) => { b.style.background = b.dataset.quality === q ? '#0ea5e9' : 'rgba(51,65,85,.65)'; b.style.color = b.dataset.quality === q ? '#fff' : '#cbd5e1'; });
    };
    mark('grass');
    let landmarksLoaded: string[] = [];
    void loadBlenderLandmarks(scene, campus.campusGroup, parcel, parcel.frame).then((list) => { landmarksLoaded = list; });
    const bball = new BasketballGame(scene, campus.hoopWorldPositions);

    // Place tiny cyan photo-pins at exact EXIF GPS locations from uploaded phone photos!
    const pinMeshes: Array<{ pin: GpsPhotoPin; worldPos: THREE.Vector3 }> = [];
    const pinGroup = new THREE.Group();
    for (const pin of gpsPins) {
      const py = Math.max(0.18, getHeight(pin.x, pin.z));
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.65, 6),
        new THREE.MeshBasicMaterial({ color: '#22d3ee' })
      );
      cone.rotation.x = Math.PI;
      cone.position.set(pin.x, py + 0.65, pin.z);
      pinGroup.add(cone);
      const t = createNameTagSprite('实景原图点', pin.filename.slice(-11, -5), '#22d3ee');
      t.position.set(pin.x, py + 1.3, pin.z);
      t.scale.set(1.5, 0.34, 1);
      pinGroup.add(t);
      pinMeshes.push({ pin, worldPos: new THREE.Vector3(pin.x, py, pin.z) });
    }
    scene.add(pinGroup);

    sky.onModeChange((isNight, isRainy) => {
      city.nightCallbacks.forEach((cb) => cb(isNight, isRainy));
      campus.nightCallbacks.forEach((cb) => cb(isNight, isRainy));
      postFx.setRainyMood(isRainy, isNight);
      cloudSea.setMood(isNight, isRainy, sky.currentHour);
    });

    const interactables = buildNpcsAndMemories(scene, parcel.frame, parcel.npcs, memories, getHeight);
    mark('interactables');

    let hud: CampusHUD;
    let isSatLayer = Boolean(satMeta);
    if (satBasemaps) {
      const satParam = new URLSearchParams(location.search).get('satregional');
      if (satParam === '0') satBasemaps.group.visible = false;
    }
    const player = new PlayerController(
      scene,
      camera,
      renderer.domElement,
      parcel.frame,
      campus.physics,
      getHeight,
      chunk,
      (isAerial) => hud?.setModeLabel(isAerial),
      (mode) => {
        hud?.setViewModeLabel(mode);
        const labels: Record<string, string> = { tpp: '第三人称', fpp: '第一人称', orbit: '环视镜头' };
        hud?.showToast(`视角切换 → ${labels[mode]}`);
      },
      (riding, type) => {
        hud?.setKeyBar(riding);
        if (riding) {
          hud?.showToast(
            type === 'ninebot'
              ? '骑上浅青白九号电动车 🛴'
              : type === 'scooter'
                ? '骑上橙色鬼火踏板 🏍️'
                : '开上辽E 微型电车 🚗'
          );
        }
      }
    );

    const defaultSpawn = parcel.spawnPoints[0];
    player.teleportLocal(defaultSpawn.u, defaultSpawn.v, defaultSpawn.yaw ?? -1.35, false);
    player.pitch = 0.14;
    player.camDist = 6.2;
    // v0.15 手机触屏层：粗指针触屏设备自动启用（?touch=1 强制开 / ?touch=0 关），桌面键鼠零影响
    const touch: TouchControlsHandle | null = initTouchControls(player);

    // 豆包 Blender .glb manifest 加载器：有 manifest.json 就自动按坐标挂载替换简模，
    // player_ 前缀条目注入为骑行载具替换模型；无文件/404 时静默保留简模
    const manifestLoader = new GlbManifestLoader(scene, campus.physics, parcel.frame);
    player.bikeOverride = (type) =>
      manifestLoader.getModel(type === 'ninebot' ? 'ninebot' : type === 'scooter' ? 'scooter' : 'liao_e_car');
    void manifestLoader.load().then((n) => {
      if (n > 0) hud?.showToast(`已接入豆包导出的 ${n} 个 .glb 模型 ✓`);
    });

    hud = new CampusHUD(chunk, parcel, proj, satMeta, {
      onHourChange: (hour) => {
        const st = sky.setHour(hour);
        cloudSea.setMood(st.isNight, st.isRainy, hour);
        return st.label;
      },
      onToggleRainy: () => sky.setRainyNight(!sky.isRainy),
      onToggleMapLayer: () => {
        isSatLayer = !isSatLayer;
        if (city.satellitePlane) city.satellitePlane.visible = isSatLayer;
        city.roadGroup.visible = !isSatLayer;
        return isSatLayer;
      },
      onToggleBloom: () => {
        postFx.enabled = !postFx.enabled;
        return postFx.enabled;
      },
      onToggleOutline: () => postFx.toggleOutline(),
      onSwitchVrm: async (urlOrFile: string | File) => {
        const ok = await player.switchVrmModel(urlOrFile);
        hud.showToast(ok ? '已切换真 .vrm 动漫角色（含头发物理与表情）！' : 'VRM 文件加载失败，请检查格式');
        return ok;
      },
      onTeleport: (id) => {
        const sp = parcel.spawnPoints.find((x) => x.id === id);
        if (!sp) return;
        let cy: number | undefined;
        if (id === 'b1_art') cy = campus.artCenterSpawn.y;
        else if (id === 'b2_canteen') cy = campus.canteenSpawn.y;
        else if (id === 'rooftop') cy = 19.0;
        player.teleportLocal(sp.u, sp.v, sp.yaw ?? 0, Boolean(sp.aerial), cy);
        if (id === 'class_2022_12') {
          player.camDist = 2.6;
          player.pitch = 0.12;
        } else if (id === 'photo_spot') {
          player.camDist = 6.2;
          player.pitch = 0.14;
        }
      },
      onTeleportLatLon: (lat, lon, aerial = true) => {
        const enu = proj.latLonToENU(lat, lon);
        player.teleportWorld(enu.x, enu.z, 0, aerial);
        hud.showToast(`已空降至 ${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E`);
      },
      onToggleMode: () => player.setAerial(!player.isAerial),
      onCycleView: () => player.cycleViewMode(),
      onMemoryAdded: (mem) => interactables.addMemoryMesh(mem),
      getPlayerPos: () => ({ x: player.position.x, z: player.position.z }),
      getGpsPinCount: () => gpsPins.length,
    }, sky.currentHour);

    hud.setKeyBar(false);
    {
      const bar = document.createElement('div'); bar.id = 'quality-switch'; bar.style.cssText = 'display:flex;align-items:center;gap:4px;margin:6px 0 2px;font-size:11px;color:#cbd5e1';
      bar.innerHTML = '<span>画质</span>' + ([['low', '极速'], ['med', '均衡'], ['high', '轻原神']] as const).map(([v, l]) => `<button data-quality="${v}" style="border:1px solid rgba(148,163,184,.45);border-radius:7px;padding:3px 7px;cursor:pointer;font-size:11px">${l}</button>`).join('');
      bar.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((b) => b.addEventListener('click', () => applyQuality(b.dataset.quality as QualityTier)));
      const panel = document.getElementById('hud-top-right'); (panel || document.body).appendChild(bar); applyQuality(quality); window.setTimeout(() => applyQuality(quality), 0);
    }
    mark('hud');
    injectTeleportStyles();
    const teleportTo = (p: TeleportPoint) => {
      let u = p.u ?? 84, v = p.v ?? 146.5, yaw = p.yaw ?? 0, yy: number | undefined = p.y;
      if (p.world) { const l = worldToLocal(p.world[0], p.world[1], parcel.frame); u = l.u; v = l.v; }
      if (p.id === 'b1_art') yy = campus.artCenterSpawn.y;
      if (p.id === 'rooftop') yy = 19.0;
      player.teleportLocal(u, v, yaw, false, yy);
      hud.showToast(`🚌 已传送：${p.name}（${p.sub}）`);
    };
    const teleport = new TeleportModal({ currentRegion: 'mingshan', onPick: teleportTo, onCrossRegion: (p) => { document.body.style.transition = 'opacity .4s'; document.body.style.opacity = '0'; window.setTimeout(() => { location.href = `./pingshan.html?from=mingshan&spawn=${p.spawn || 'hub'}`; }, 400); } });
    const spawnParam = new URLSearchParams(location.search).get('spawn');
    if (spawnParam) {
      const legacy: Record<string, string> = { main_gate: 'ergao_gate' };
      const tp = getTeleport(legacy[spawnParam] || spawnParam);
      if (tp && tp.region !== 'pingshan') window.setTimeout(() => teleportTo(tp), 80);
    }

    // 第 5 轮：GTA 风「本溪爆梗」分支对话 + 摊位消费 + 5 个互动点（自建 DOM 弹窗，不占用 hud 的 modal）
    const story = new StorySystem(scene, parcel, player, { toast: (msg) => hud.showToast(msg) });
    let combat: CombatSystem | null = null;
    injectCombatStyles();
    combat = new CombatSystem(scene, camera, player, campus.physics, parcel.frame, getHeight, { onToast: (s) => hud.showToast(s), onMoney: (n) => story.grantMoney(n) });
    combat.attachWorld({ hitPeds: (px, pz, fx, fz, range, arc, knock, launch) => street.pedestrians.hitInArea(px, pz, fx, fz, range, arc, knock, launch), hitNpcs: (px, pz, fx, fz, range, arc, knock, launch) => interactables.hitInArea(px, pz, fx, fz, range, arc, knock, launch) });

    // 第 5 轮：任务链 2.0 —— ?story=N 跳关 + 阶段奖励发放（零花钱 → story，buff → 加速）
    const storyParam = new URLSearchParams(location.search).get('story');
    if (storyParam && Number.isFinite(Number(storyParam))) hud.questJump(Number(storyParam) - 1);
    hud.setQuestRewardHandler((reward) => {
      if (reward.money) story.grantMoney(reward.money);
      if (reward.buff) player.setSpeedBoost(reward.buff.seconds, reward.buff.mult);
    });

    city.nightCallbacks.forEach((cb) => cb(false, false));
    campus.nightCallbacks.forEach((cb) => cb(false, false));
    postFx.setRainyMood(false, false);

    let pendingAction: (() => void) | null = null;
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.code === 'KeyE' && !hud.isModalOpen()) {
        if (story.isOpen()) return; // 爆梗对话弹窗自己处理 E（跳过打字机/推进）
        if (player.isSitting) player.standUp();
        else if (!player.isAerial && story.interact(player.position)) {
          /* 已触发爆梗分支对话 / 摊位消费 */
          hud.questNotifyInteractAt(player.position.x, player.position.z, player.position.y);
        } else if (pendingAction) pendingAction();
      } else if (e.code === 'Escape' && hud.isModalOpen()) {
        hud.closeModal();
      } else if (e.code === 'KeyT' && !hud.isModalOpen() && hud.isQuestFailed()) {
        hud.questRetry();
      } else if (e.code === 'KeyU' && !hud.isModalOpen()) {
        if (!player.isVrmLoaded()) {
          hud.showToast('当前是原生动漫角色，默认穿着二高校服；导入 .vrm 后按 U 可切换外套');
        } else {
          const on = player.toggleUniformOverlay();
          hud.showToast(on ? '已穿上本溪二高紫色校服外套 🟣' : '已脱下紫色校服外套');
        }
      }
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      postFx.resize(window.innerWidth, window.innerHeight);
    });

    const flagGeo = campus.flagMesh.geometry as THREE.PlaneGeometry;
    const flagBasePos = new Float32Array((flagGeo.attributes.position as THREE.BufferAttribute).array);

    const seatWorld = campus.seatLocal ? localToWorld(campus.seatLocal.u, campus.seatLocal.v, parcel.frame) : null;
    const seatLook = campus.seatLocal ? localToWorld(campus.seatLocal.lookU, campus.seatLocal.lookV, parcel.frame) : null;

    const clock = new THREE.Clock();
    let budgetTick = 0;
    const animate = () => {
      requestAnimationFrame(animate);
      const rawDt = Math.min(clock.getDelta(), 0.05);
      const dt = rawDt * (combat?.timeScale ?? 1);
      const elapsed = clock.elapsedTime;

      if (!hud.isModalOpen() && !story.isOpen() && !combat?.isHitstop) player.update(dt);
      updateLightPool(player.position);
      sky.updateRain(dt, player.position);
      updateRegionCulling(scene, camera);
      combat?.update(rawDt);
      // 异步资产（manifest GLB / AI 车流精模 / 地标）加载后 castShadow 会回升，每 ~40 帧（约 0.7–1.2s）重新压回 140 预算
      if (++budgetTick % 40 === 0) pruneShadowCasters(scene, 110);
      if (city.updateWater) city.updateWater(elapsed);
      cloudSea.update(elapsed, dt);
      grass.update(elapsed);
      interactables.update(elapsed, dt, player.position);
      story.update(dt);
      // 「活城市」AI 车流 + 人行道 NPC
      street.traffic.update(dt, elapsed);
      street.pedestrians.update(dt);
      if (city.traffic) city.traffic.update(dt, elapsed);

      const shotMsg = bball.update(dt);
      if (shotMsg) hud.showToast(shotMsg);

      for (const t of campus.treeCrowns) {
        t.mesh.rotation.z = t.baseRotZ + Math.sin(elapsed * 1.15 + t.phase) * 0.032;
      }
      for (const fan of campus.ceilingFans) fan.rotation.y += dt * 2.2;

      const blinkOn = Math.sin(elapsed * 3.1) > 0.2;
      for (let i = 0; i < city.beaconLights.length; i++) {
        city.beaconLights[i].visible = i % 2 === 0 ? blinkOn : !blinkOn;
      }

      const fPos = flagGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fPos.count; i++) {
        const bx = flagBasePos[i * 3];
        const by = flagBasePos[i * 3 + 1];
        const factor = (bx + 1.5) / 3.0;
        fPos.setZ(i, Math.sin(elapsed * 4.5 + bx * 2.2) * 0.24 * factor);
        fPos.setY(i, by + Math.cos(elapsed * 3.0 + bx * 1.8) * 0.05 * factor);
      }
      fPos.needsUpdate = true;

      pendingAction = null;
      let promptLabel: string | null = null;
      if (player.isSitting) {
        promptLabel = '正在 2024届 高三(13)班 听课 · 按 E 或 WASD 起身';
      } else if (!player.isAerial) {
        let bestDist = 5.4;
        // 第 5 轮：爆梗分支对话 / 摊位消费优先（命中时把 bestDist 压到 0.01，后续普通交互不再覆盖提示）
        const storyPrompt = story.getPrompt(player.position);
        if (storyPrompt) {
          promptLabel = storyPrompt;
          pendingAction = () => story.interact(player.position);
          bestDist = 0.01;
        }
        for (const npc of interactables.npcs) {
          const d = player.position.distanceTo(npc.worldPos);
          if (d < bestDist) {
            bestDist = d;
            promptLabel = `按 E 和「${npc.spec.name}」聊天`;
            pendingAction = () => hud.openNpcChat(npc.spec);
          }
        }
        for (const mem of interactables.memoryMarkers) {
          const d = player.position.distanceTo(mem.worldPos);
          if (d < bestDist) {
            bestDist = d;
            promptLabel = `按 E 查看回忆「${mem.item.title}」`;
            pendingAction = () => hud.openMemoryModal(mem.item);
          }
        }
        for (const pm of pinMeshes) {
          const d = player.position.distanceTo(pm.worldPos);
          if (d < 4.0 && d < bestDist) {
            bestDist = d;
            promptLabel = '按 E 查看该 GPS 点的实景原图';
            pendingAction = () => window.open(pm.pin.url, '_blank');
          }
        }
        if (seatWorld && seatLook) {
          const sd = Math.hypot(player.position.x - seatWorld.x, player.position.z - seatWorld.z);
          if (sd < 3.6 && sd < bestDist) {
            bestDist = sd;
            promptLabel = '按 E 坐下听课（看崇德尚美黑板）';
            pendingAction = () =>
              player.sitAtSeat(
                new THREE.Vector3(seatWorld.x, 0.18, seatWorld.z),
                new THREE.Vector3(seatLook.x, 1.78, seatLook.z)
              );
          }
        }
        if (!promptLabel) {
          const hoop = bball.findNearestHoop(player.position, 11.5);
          if (hoop) {
            promptLabel = `按 E 投篮！（当前 ${bball.score}/${bball.attempts}）`;
            pendingAction = () => bball.shoot(player.position, hoop);
          }
        }
        if (campus.doorToggle) {
          const localP = worldToLocal(player.position.x, player.position.z, parcel.frame);
          const dd = Math.hypot(localP.u - campus.doorToggle.position.x, localP.v - campus.doorToggle.position.z);
          if (dd < 4.0 && dd < bestDist) {
            promptLabel = campus.doorToggle.isOpen() ? '按 E 关上13班教室门' : '按 E 推开13班教室门';
            pendingAction = () => campus.doorToggle?.toggle();
          }
        }
      }
      hud.setPrompt(promptLabel, pendingAction ?? undefined);
      hud.update(player.position.x, player.position.z, player.position.y, player.yaw, dt);
      hud.updateSpeed(
        player.kmh,
        player.isRiding,
        player.bikeType === 'ninebot' ? '浅青白九号电动车' : player.bikeType === 'scooter' ? '橙色鬼火踏板' : '辽E 微型电车',
        player.bikeType === 'car' ? 120 : 70
      );

      postFx.render();
    };

    // v1.0.0 收口1：Progressive Reveal —— 首帧只画操场/近景校舍，重资产分组先隐藏，首屏 ready 后每帧揭示1组
    const deferredGroups: THREE.Object3D[] = [];
    ['underground_b1_b2', 'pubg_full_walkable_complex', 'dayu_district', 'dayu_road', 'taizicheng_riverside_v1', 'overture_benxi_buildings', 'regional_sat_basemaps', 'genshin_cloud_sea'].forEach((nm) => { const o = scene.getObjectByName(nm); if (o) { o.visible = false; deferredGroups.push(o); } });
    mark('preprune');
    pruneShadowCasters(scene, 110);
    mark('pruned');
    hud.update(player.position.x, player.position.z, player.position.y, player.yaw);
    postFx.render();
    mark('firstrender');

    const runtimeErrors: string[] = [];
    window.addEventListener('error', (ev) => runtimeErrors.push(String(ev.message || ev.error || 'unknown error')));
    window.addEventListener('unhandledrejection', (ev) => runtimeErrors.push(String(ev.reason || 'unhandledrejection')));

    let debugCamOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
    const setLocalView = (
      camU: number, camV: number, camY: number,
      lookU: number, lookV: number, lookY: number,
      rainy: boolean, hour?: number
    ) => {
      sky.setRainyNight(rainy);
      if (hour !== undefined && !rainy) sky.setHour(hour);
      const cp = localToWorld(camU, camV, parcel.frame);
      const lp = localToWorld(lookU, lookV, parcel.frame);
      debugCamOverride = { pos: new THREE.Vector3(cp.x, camY, cp.z), look: new THREE.Vector3(lp.x, lookY, lp.z) };
      player.avatar.visible = false;
      camera.position.copy(debugCamOverride.pos);
      camera.lookAt(debugCamOverride.look);
      hud.update(cp.x, cp.z, camY, Math.atan2(cp.x - lp.x, cp.z - lp.z));
      postFx.render();
    };

    // 预告片/运镜用：强制指定世界坐标机位（位置 + 注视点），主循环里 debugCamOverride 会保持它不被覆盖
    const setCineCamera = (pos: [number, number, number], look: [number, number, number]) => {
      debugCamOverride = {
        pos: new THREE.Vector3(pos[0], pos[1], pos[2]),
        look: new THREE.Vector3(look[0], look[1], look[2]),
      };
      player.avatar.visible = false;
      camera.position.copy(debugCamOverride.pos);
      camera.lookAt(debugCamOverride.look);
      postFx.render();
      return true;
    };

    // 电影机位辅助：辽E 微型电车停在峪溪街 (143, 96)，按「车尾/车侧/车前」相对量摆机位
    // back: 相机沿车尾方向退后米数（负值=在车头前方）；side: 车右侧偏移；ahead: 注视点在车头前方的米数
    const cineLiaoECarView = (
      back: number, side: number, camH: number,
      ahead: number, lookSide: number, lookH: number,
      hour = 16.4
    ) => {
      if (player.isRiding) player.toggleMount();
      player.teleportLocal(143.0, 96.0, -Math.PI, false);
      if (!player.bike || player.bikeType !== 'car') {
        player.bikeType = 'scooter';
        player.summonOrSwitchBike(); // scooter → car（辽E 四轮微型电车）
      }
      const g = player.bike?.group;
      const bx = g ? g.position.x : 0;
      const bz = g ? g.position.z : 0;
      const heading = g ? g.rotation.y : 0;
      // 与 PlayerController.rideSurfaceY 同口径：街区沥青面在本地 y≈0.13~0.16，轮胎底面要踩在路面上（旧 0.05 会埋胎）
      const gy = Math.max(0.16, getHeight(bx, bz) + 0.06);
      if (g) g.position.y = gy;
      const fx = Math.sin(heading), fz = Math.cos(heading);
      const rx = Math.cos(heading), rz = -Math.sin(heading);
      sky.setRainyNight(false);
      sky.setHour(hour);
      cloudSea.setMood(false, false, hour);
      return setCineCamera(
        [bx - fx * back + rx * side, gy + camH, bz - fz * back + rz * side],
        [bx + fx * ahead + rx * lookSide, gy + lookH, bz + fz * ahead + rz * lookSide]
      );
    };

    const setPreset = (name: string) => {
      // v0.15：每个机位先恢复街区 AI 车流；只有需要清场的 hero 机位在分支里临时隐藏
      street.traffic.setVisible(true);
    if (name === 'east_gate_day') setLocalView(143.0, 67.2, 1.75, 126.4, 66.8, 4.6, false, 14.5);
    else if (name === 'east_gate_close') setLocalView(136.5, 65.5, 1.7, 126.1, 63.5, 5.6, false, 14.5);
    else if (name === 'east_gate_rain') setLocalView(139.0, 67.0, 1.72, 126.4, 67.0, 4.0, true, 20.5);
    else if (name === 'photo_day') setLocalView(22, 74, 2.2, 92, 46, 10.5, false, 14.5);
      else if (name === 'photo_rain') setLocalView(22, 74, 2.2, 92, 46, 10.5, true);
      else if (name === 'class12_front' || name === 'class13_front') setLocalView(88.8, 68.0, 1.85, 78.6, 68.0, 1.75, false, 15.0);
      else if (name === 'class12_back' || name === 'class13_back') setLocalView(80.5, 68.0, 1.85, 89.2, 68.0, 1.7, false, 15.0);
      else if (name === 'corridor_pubg') setLocalView(79.5, 61.8, 1.9, 109.0, 61.8, 1.6, false, 15.5);
      else if (name === 'b1_art_center') setLocalView(26.0, 40.0, -2.0, 64.0, 32.0, -2.3, false, 15.5);
      else if (name === 'b2_canteen') setLocalView(14.0, 92.0, -5.95, 56.0, 92.0, -6.25, false, 15.5);
      else if (name === 'b2_gym') setLocalView(50.0, 96.0, -5.6, 80.0, 102.0, -5.9, false, 15.5);
      else if (name === 'character_closeup') {
        const cp = localToWorld(41.5, 60.5, parcel.frame);
        const lp = localToWorld(44.0, 58.0, parcel.frame);
        debugCamOverride = { pos: new THREE.Vector3(cp.x, 1.75, cp.z), look: new THREE.Vector3(lp.x, 1.15, lp.z) };
        player.avatar.visible = false;
        sky.setRainyNight(false);
        sky.setHour(15.5);
        camera.position.copy(debugCamOverride.pos);
        camera.lookAt(debugCamOverride.look);
        postFx.render();
      } else if (name === 'aerial_campus') setLocalView(66, 132, 128, 66, 56, 0, false, 14.5);
      else if (name === 'street_gate') setLocalView(74, 144, 6.5, 96, 98, 7.5, false, 16.8);
      else if (name === 'underground_entrances') setLocalView(22.0, 138.0, 42.0, 14.0, 50.0, 0.0, false, 14.8);
      else if (name === 'street_community') setLocalView(132.5, 124, 5.2, 168, 94, 4.0, false, 16.0);
      else if (name === 'wall_south') setLocalView(56.0, 156.0, 3.2, 76.0, 140.6, 1.8, false, 16.2);
      else if (name === 'wall_west') setLocalView(-17.0, 40.0, 3.0, 0.0, 62.0, 1.9, false, 15.8);
      else if (name === 'taizicheng_west') setLocalView(-10.0, 120.0, 60.0, -42.0, 90.0, 0.0, false, 15.5);
      else if (name === 'taizicheng_north') setLocalView(10.0, -2.0, 22.0, 70.0, -26.0, 5.0, false, 15.5);
      else if (name === 'vrm_hero_closeup') {
        player.teleportLocal(28.0, 72.0, 0.0, false);
        player.avatar.visible = true;
        player.avatar.position.copy(player.position);
        player.avatar.rotation.y = parcel.frame.rotationY;
        if (player.vrmManager.loaded) player.vrmManager.update(0.016, 0, true, false);
        const cp = localToWorld(28.0, 74.5, parcel.frame);
        const lp = localToWorld(28.0, 72.0, parcel.frame);
        debugCamOverride = { pos: new THREE.Vector3(cp.x, 1.32, cp.z), look: new THREE.Vector3(lp.x, 1.15, lp.z) };
        sky.setRainyNight(false);
        sky.setHour(14.5);
        cloudSea.setMood(false, false, 14.5);
        camera.position.copy(debugCamOverride.pos);
        camera.lookAt(debugCamOverride.look);
        postFx.render();
      } else if (name === 'blender_landmark') {
        setLocalView(59.0, 88.5, 4.6, 68.5, 78.0, 3.8, false, 15.2);
      } else if (name === 'player_ninebot' || name === 'player_scooter') {
        // 第 2 轮：Blender 精模载具 3/4 前侧特写（把玩家挪到操场边空地并召唤对应载具）
        const wantType = name === 'player_ninebot' ? 'ninebot' : 'scooter';
        if (player.isRiding) player.toggleMount();
        player.teleportLocal(42.0, 104.0, 0.0, false);
        // summonOrSwitchBike 的循环是 ninebot→scooter→car→ninebot：要直达目标，先把当前类型设成它的前驱。
        // v0.14 这里写反了（要 ninebot 却设 scooter），结果玩家点 player_ninebot 机位实际开到的是辽E 四轮。
        player.bikeType = wantType === 'ninebot' ? 'car' : 'ninebot';
        player.summonOrSwitchBike();
        const bp = player.bike?.group.position;
        const bl = bp ? worldToLocal(bp.x, bp.z, parcel.frame) : { u: 42, v: 104 };
        setLocalView(bl.u + 2.4, bl.v - 2.9, 1.42, bl.u, bl.v, 0.62, false, 15.2);
      } else if (name === 'stall_west_street') {
        // 第 2 轮：西街外摆 —— 煎饼果子早餐车 + 炭火烤串摊同框
        setLocalView(-3.6, 47.0, 2.1, -10.9, 54.0, 1.35, false, 15.6);
      } else if (name === 'player_liao_e_car') {
        // 第 3 轮：辽E 四轮微型电车 —— 停在峪溪街商业街路段，3/4 前侧特写
        if (player.isRiding) player.toggleMount();
        player.teleportLocal(143.0, 96.0, -Math.PI, false);
        player.bikeType = 'scooter';
        player.summonOrSwitchBike(); // scooter → car
        // v0.15：hero 机位清场——暂时隐藏街区 AI 车流，避免绿色/蓝色轿车抢镜或挡住辽E 车身；下一机位自动恢复
        street.traffic.setVisible(false);
        const cp = player.bike?.group.position;
        const cl = cp ? worldToLocal(cp.x, cp.z, parcel.frame) : { u: 140.2, v: 96.0 };
        setLocalView(cl.u - 4.3, cl.v + 6.2, 1.85, cl.u, cl.v, 0.72, false, 15.4);
      } else if (name === 'street_crowd') {
        // 第 3/4 轮：峪溪街商业街 —— 人群 + 门头烟火气 + 遮阳棚/灯笼/护栏
        setLocalView(148.6, 133.5, 3.3, 157.2, 112.0, 2.3, false, 15.6);
      } else if (name === 'street_awning') {
        // 第 4 轮：商业街店面近景 —— 条纹遮阳棚 + 红灯笼 + 橱窗暖光
        setLocalView(153.0, 131.6, 2.5, 157.4, 125.6, 2.9, false, 15.6);
      } else if (name === 'cine_chase') {
        // 预告片机位 1：辽E 追尾低机位 —— 相机在车后 5.5m、高 1.6m，看向车头前方 12m
        cineLiaoECarView(5.5, 0.0, 1.6, 12.0, 0.0, 0.85, 16.4);
        street.traffic.setVisible(false); // hero 车拍清场：避免白色 AI 车恰好从镜头前穿过挡住主角
      } else if (name === 'cine_side') {
        // 预告片机位 2：小车侧面低机位跟拍 —— 车侧 4.5m、高 1.2m，看向车身
        cineLiaoECarView(0.3, 4.5, 1.2, 0.0, 0.0, 0.72, 16.4);
        street.traffic.setVisible(false);
      } else if (name === 'cine_front') {
        // 预告片机位 3：车头前视 —— 车前 6m、高 0.9m 回看车头
        cineLiaoECarView(-6.0, 0.9, 0.9, 0.0, 0.0, 0.72, 16.4);
        street.traffic.setVisible(false);
      } else if (name === 'cine_aerial') {
        // 预告片机位 4：商业街高空拉升俯拍 —— 峪溪街 u≈150~157 段
        const cp = localToWorld(130, 102, parcel.frame);
        const lp = localToWorld(157, 118, parcel.frame);
        sky.setRainyNight(false);
        sky.setHour(16.2);
        cloudSea.setMood(false, false, 16.2);
        setCineCamera([cp.x, 55, cp.z], [lp.x, 2.0, lp.z]);
      } else if (name === 'cine_sunset') {
        // 预告片机位 5：17:12 晚霞下的商业街门头 —— 低机位贴近遮阳棚与灯笼
        setLocalView(154.8, 132.2, 1.35, 157.6, 125.4, 2.45, false, 17.2);
      } else if (name === 'riverside_aerial') {
        // 调试：太子城滨河片区高空俯瞰（枫叶广场 + 富虹酒店 + 翠溪路）
        sky.setRainyNight(false);
        sky.setHour(16.0);
        cloudSea.setMood(false, false, 16.0);
        setCineCamera([-520, 130, 520], [-330, -15, 320]);
      } else if (name === 'maple_plaza') {
        // 第 6 轮：太子城滨河片区 —— 枫叶广场（红枫雕塑/喷泉/舞台）+ 富虹国际饭店
        sky.setRainyNight(false);
        sky.setHour(17.0);
        cloudSea.setMood(false, false, 17.0);
        setCineCamera([-388, 6.5, 352], [-432, -10.5, 392]);
      } else if (name === 'fuhong_hotel') {
        // 第 6 轮：富虹国际饭店（塔楼 + 裙楼 + 顶部招牌）
        setLocalView(-212, 112, 12.0, -236, 167, 34.0, false, 17.0);
      } else if (name === 'dayu_campus') {
        // 第 6 轮：大峪一中（本溪市第一中学大峪校区）航拍
        setLocalView(6, 2020, 92, 41, 2112, 22, false, 15.6);
      } else if (name === 'dayu_road_bridge') {
        // 第 6 轮：二高 → 大峪 连线道路 · 峪溪桥（红桥）段
        setLocalView(112, 492, 26, 166, 562, -2, false, 16.2);
      } else if (name === 'overture_cloud_aerial') {
        // High panoramic shot looking across campus, Taizi River Cable Bridge & Pingshan Overture skyline!
        debugCamOverride = { pos: new THREE.Vector3(460, 260, -320), look: new THREE.Vector3(-420, 12, 320) };
        player.avatar.visible = false;
        sky.setRainyNight(false);
        sky.setHour(16.2);
        cloudSea.setMood(false, false, 16.2);
        camera.position.copy(debugCamOverride.pos);
        camera.lookAt(debugCamOverride.look);
        postFx.render();
      } else {
        debugCamOverride = null;
        player.avatar.visible = !player.isAerial;
      }
      return true;
    };

    const origUpdate = player.update.bind(player);
    player.update = (dt: number) => {
      if (debugCamOverride) {
        camera.position.copy(debugCamOverride.pos);
        camera.lookAt(debugCamOverride.look);
        return;
      }
      origUpdate(dt);
    };

    (window as any).__BENXI_DEBUG__ = {
      ready: true,
      errors: runtimeErrors,
      presets: [
        'photo_day',
        'east_gate_day',
        'east_gate_close',
        'east_gate_rain',
        'photo_rain',
        'class13_front',
        'class13_back',
        'corridor_pubg',
        'b1_art_center',
        'b2_canteen',
        'b2_gym',
        'underground_entrances',
        'street_community',
        'wall_south',
        'wall_west',
        'taizicheng_west',
        'taizicheng_north',
        'vrm_hero_closeup',
        'blender_landmark',
        'overture_cloud_aerial',
        'character_closeup',
        'player_ninebot',
        'stall_west_street',
        'player_liao_e_car',
        'street_crowd',
        'street_awning',
        'cine_chase',
        'cine_side',
        'cine_front',
        'cine_aerial',
        'cine_sunset',
        'maple_plaza',
        'fuhong_hotel',
        'dayu_campus',
        'dayu_road_bridge',
        'riverside_aerial',
      ],
      get vrmReady() { return player.isVrmLoaded(); },
      get overtureCount() { return overtureCity?.count || 0; },
      get landmarksLoaded() { return landmarksLoaded; },
      get dayuDistrict() { return dayu.stats; },
      get satBasemaps() { return satBasemaps ? satBasemaps.layers.map((l) => ({ name: l.name, ready: l.isReady(), visible: l.mesh.visible && satBasemaps.group.visible })) : []; },
      get regionalSatVisible() { return Boolean(satBasemaps?.group.visible); },
      /** 区域卫星底图（v0.15 默认开：自建区 alpha 遮罩 + 外围真实影像；false 可回纯手绘，见 satBasemap.ts 顶部说明） */
      setRegionalSat: (visible: boolean) => {
        if (!satBasemaps) return false;
        satBasemaps.group.visible = visible;
        return satBasemaps.group.visible;
      },
      /** 手机触屏层状态（桌面为 null；?touch=1 可在桌面强制启用做验收） */
      get touch() { return touch ? touch.getState() : null; },
      /** v0.15.5：GLB 模板缓存命中/唯一加载数 + 自动注册的静态摆件碰撞盒数 */
      get manifestStats() { return { cacheHits: manifestLoader.cacheHits, uniqueLoads: manifestLoader.uniqueLoads, staticColliders: manifestLoader.staticColliders }; },
      /** 验收探针：给定世界 x,z 返回地形采样（baseHeight 已含河床压低；getHeight 另含道路面层走廊） */
      sampleTerrain: (x: number, z: number) => ({
        baseHeight: Number(baseHeight(x, z).toFixed(2)),
        roadAwareHeight: Number(getHeight(x, z).toFixed(2)),
      }),
      /** 验收用：把玩家送回出生点（触屏/骑行自动化测试各段之间复位，避免走到墙边影响下一段） */
      resetToSpawn: () => {
        if (player.isRiding) player.toggleMount();
        const sp = parcel.spawnPoints[0];
        player.teleportLocal(sp.u, sp.v, sp.yaw ?? -1.35, false);
        player.pitch = 0.14;
        player.camDist = 6.2;
        return true;
      },
      getPlayerState: () => ({
        x: Number(player.position.x.toFixed(2)),
        y: Number(player.position.y.toFixed(2)),
        z: Number(player.position.z.toFixed(2)),
        yaw: Number(player.yaw.toFixed(3)),
        pitch: Number(player.pitch.toFixed(3)),
        kmh: player.kmh,
        riding: player.isRiding,
        bikeType: player.bikeType,
        viewMode: player.viewMode,
        aerial: player.isAerial,
        sitting: player.isSitting,
        virtualMove: player.getVirtualMove(),
      }),
      blockersAt: (u: number, v: number, y = 0.16) => campus.physics.colliders.filter((c) => y + 1.68 > c.minY && y + 0.38 < c.maxY && u > c.minU - .34 && u < c.maxU + .34 && v > c.minV - .34 && v < c.maxV + .34).map((c) => ({ label: c.label, minU: +c.minU.toFixed(2), maxU: +c.maxU.toFixed(2), minV: +c.minV.toFixed(2), maxV: +c.maxV.toFixed(2) })),
      get combat() { return combat ? combat.debugState() : null; },
      combatTrigger: (move: string) => combat?.trigger(move) ?? false,
      combatSetRage: (v: number) => combat?.setRage(v),
      combatTeleportNear: (id: string, side = 1.9) => combat?.teleportNear(id, side) ?? false,
      combatReset: () => combat?.fighters.resetAll(),
      combatCloseCam: (angle = .85, dist = 3.4, height = 1.45, lookY = 1.12) => {
        const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw); const rx = -fz, rz = fx;
        const cp = new THREE.Vector3(player.position.x - fx * Math.cos(angle) * dist + rx * Math.sin(angle) * dist, player.position.y + height, player.position.z - fz * Math.cos(angle) * dist + rz * Math.sin(angle) * dist);
        const lp = new THREE.Vector3(player.position.x + fx * .65, player.position.y + lookY, player.position.z + fz * .65);
        debugCamOverride = { pos: cp, look: lp }; player.avatar.visible = true; camera.position.copy(cp); camera.lookAt(lp); postFx.render(); return true;
      },
      combatLineup: () => { combat?.lineup(); return combat?.debugState() ?? null; },
      combatVisible: (v: boolean) => { combat?.setVisible(v); },
      teleportLocal: (u: number, v: number, yaw = 0) => { player.teleportLocal(u, v, yaw, false); },
      worldProbe: (range = 8) => { combat?.worldProbe(range); return combat?.debugState() ?? null; },
      pedestrianPositions: () => street.pedestrians.debugPositions(),
      setLocalView,
      setPreset,
      setCineCamera,
      getCam: () => ({
        pos: camera.position.toArray() as [number, number, number],
        look: debugCamOverride ? (debugCamOverride.look.toArray() as [number, number, number]) : null,
        car: player.bike && player.bikeType === 'car'
          ? { pos: player.bike.group.position.toArray() as [number, number, number], heading: player.bike.group.rotation.y }
          : null,
      }),
      testWalkPath: (waypoints: Array<{ u: number; v: number; y?: number }>) => {        if (!Array.isArray(waypoints) || waypoints.length < 2) {
          return { ok: false, blockedSteps: 0, error: '需要至少 2 个路径点' };
        }
        let curU = waypoints[0].u;
        let curV = waypoints[0].v;
        let curY = waypoints[0].y ?? 0.16;
        let minY = curY;
        let maxY = curY;
        let blockedSteps = 0;
        let firstBlock: { u: number; v: number; y: number; segment: number } | null = null;
        const stepSize = 0.35;

        for (let s = 1; s < waypoints.length; s++) {
          const tgt = waypoints[s];
          const dist = Math.hypot(tgt.u - curU, tgt.v - curV);
          const steps = Math.max(1, Math.ceil(dist / stepSize));
          const du = (tgt.u - curU) / steps;
          const dv = (tgt.v - curV) / steps;
          for (let i = 0; i < steps; i++) {
            const nu = curU + du;
            const nv = curV + dv;
            const wp = localToWorld(nu, nv, parcel.frame);
            const terrainY = Math.max(0.16, getHeight(wp.x, wp.z));
            const nextY = campus.physics.resolveSurfaceHeight(nu, nv, curY, terrainY);
            if (campus.physics.isBlocked(nu, nv, nextY)) {
              blockedSteps++;
              if (!firstBlock) {
                firstBlock = { u: Number(nu.toFixed(2)), v: Number(nv.toFixed(2)), y: Number(nextY.toFixed(2)), segment: s };
              }
            }
            curU = nu;
            curV = nv;
            curY = nextY;
            if (curY < minY) minY = curY;
            if (curY > maxY) maxY = curY;
          }
        }
        return {
          ok: blockedSteps === 0,
          blockedSteps,
          minY: Number(minY.toFixed(2)),
          maxY: Number(maxY.toFixed(2)),
          endPos: { u: Number(curU.toFixed(2)), v: Number(curV.toFixed(2)), y: Number(curY.toFixed(2)) },
          firstBlock,
        };
      },
      setHudVisible: (visible: boolean) => {
        ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'interact-prompt', 'hud-speedo', 'hud-toast', 'hud-keys', 'region-jump', 'quality-switch'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.style.setProperty('opacity', visible ? '1' : '0', 'important');
        });
        teleport.setButtonVisible(visible);
        combat?.setVisible(visible);
      },
      clearOverride: () => {
        debugCamOverride = null;
        player.avatar.visible = !player.isAerial;
      },
      getStats: () => ({
        ready: true,
        errors: runtimeErrors,
        triangles: renderer.info.render.triangles,
        calls: renderer.info.render.calls,
        lightPool: getLightPoolStats(),
        shadowPrune: getShadowPruneStats(),
        cull: getCullStats(),
      }),
      getQuality: () => ({ tier: quality, dpr: renderer.getPixelRatio(), bloom: postFx.bloomPass.enabled, bloomStrength: postFx.bloomPass.strength, grassCount: grassInst.count || grassMax }),
      setQuality: (q: QualityTier) => applyQuality(q),
    };

    // Phase 1：阴影投射体瘦身改为下一宏任务执行（首次 boundingSphere 计算/排序约 5.5s，不能堵住首屏 ready）；
    // 先让玩家<3s进场，首次 prune 在 ~30ms 后跑完，之后 animate 每 40 帧维持 140 预算。地下城在 animate 中按相机高度显隐。
    window.setTimeout(() => { pruneShadowCasters(scene, 110); }, 30);
    loader.hide();
    animate();
    // 首帧已出画：后续逐帧揭示（延后到 rAF 回调链，不阻塞 ready 观测）
    let revealIdx = 0;
    const revealNext = () => { if (revealIdx >= deferredGroups.length) return; deferredGroups[revealIdx++].visible = true; window.requestAnimationFrame(() => window.setTimeout(revealNext, 34)); };
    window.requestAnimationFrame(() => window.setTimeout(revealNext, 50));
  } catch (err: any) {
    console.error('[Benxi3D] Boot failed:', err);
    loader.setText(`加载失败：${err?.message || err}`);
  }
}

boot();
