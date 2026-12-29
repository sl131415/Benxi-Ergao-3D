import './styles.css';
import * as THREE from 'three';
import type { MemoryItem, ParcelData, SatelliteMeta } from './types';
import { localToWorld, worldToLocal } from './types';
import { ChunkManager, GeoProjection } from './geo/projection';
import { SkySystem } from './render/skySystem';
import { buildTerrainAndCity, createElevationSampler } from './world/terrainAndCity';
import { buildCampus } from './world/campusBuilder';
import { PlayerController } from './player/controller';
import { buildNpcsAndMemories } from './interaction/npcsAndMemories';
import { CampusHUD } from './ui/hud';

function createLoadingOverlay() {
  const div = document.createElement('div');
  div.id = 'loading-overlay';
  div.innerHTML = `
    <div class="spinner"></div>
    <div style="font-size:16px;font-weight:800;">正在加载本溪二高 · 太子城校区 V2.0 实景世界…</div>
    <div style="font-size:12px;color:#94a3b8;" id="load-status">读取 Z18 高清卫星图与真实建筑蓝图</div>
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
    const chunkMgr = new ChunkManager();
    const [chunk, parcelRes, memRes, satRes] = await Promise.all([
      chunkMgr.loadChunk('0_0'),
      fetch('/api/parcel/benxi_ergao_taizicheng'),
      fetch('/api/memories'),
      fetch('/data-assets/satellite/taizicheng_z18_meta.json').catch(() => null),
    ]);
    if (!parcelRes.ok) throw new Error('未能加载 V2.0 校区蓝图数据');
    const parcel = (await parcelRes.json()) as ParcelData;
    const memories: MemoryItem[] = memRes.ok ? ((await memRes.json()).memories || []) : [];
    const satMeta: SatelliteMeta | null = satRes && satRes.ok ? await satRes.json() : null;

    loader.setText('重建 E 字形红砖白顶教学楼、6 片操场篮球场与 2022级12班教室…');

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#cbe8fc', 0.00068);

    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 4200);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'webgl';
    app.appendChild(renderer.domElement);

    const proj = new GeoProjection(chunk.origin);
    const sky = new SkySystem(scene);
    const getHeight = createElevationSampler(chunk);

    const city = buildTerrainAndCity(scene, chunk, parcel, getHeight, satMeta);
    const campus = buildCampus(scene, parcel);

    sky.onModeChange((isNight, isRainy) => {
      city.nightCallbacks.forEach((cb) => cb(isNight, isRainy));
      campus.nightCallbacks.forEach((cb) => cb(isNight, isRainy));
    });

    const interactables = buildNpcsAndMemories(scene, parcel.frame, parcel.npcs, memories, getHeight);

    let hud: CampusHUD;
    let isSatLayer = Boolean(satMeta);
    const player = new PlayerController(
      scene,
      camera,
      renderer.domElement,
      parcel.frame,
      campus.colliders,
      getHeight,
      (isAerial) => hud?.setModeLabel(isAerial)
    );

    // Default V2.0 spawn: exact photo-match angle on the sports field facing the E-complex & curved rotunda!
    const defaultSpawn = parcel.spawnPoints[0];
    player.teleportLocal(defaultSpawn.u, defaultSpawn.v, defaultSpawn.yaw ?? -1.35, false);
    player.pitch = 0.08;
    player.camDist = 9.2;

    hud = new CampusHUD(chunk, parcel, proj, satMeta, {
      onHourChange: (hour) => sky.setHour(hour).label,
      onToggleRainy: () => sky.setRainyNight(!sky.isRainy),
      onToggleMapLayer: () => {
        isSatLayer = !isSatLayer;
        if (city.satellitePlane) city.satellitePlane.visible = isSatLayer;
        city.roadGroup.visible = !isSatLayer;
        return isSatLayer;
      },
      onTeleport: (id) => {
        const sp = parcel.spawnPoints.find((x) => x.id === id);
        if (!sp) return;
        player.teleportLocal(sp.u, sp.v, sp.yaw ?? 0, Boolean(sp.aerial));
        if (id === 'class_2022_12') {
          // Cozy close camera inside 2022级12班 looking directly at 崇德尚美/开智养正 & white ruffled desks!
          player.camDist = 2.8;
          player.pitch = 0.14;
        } else if (id === 'photo_spot') {
          player.camDist = 9.2;
          player.pitch = 0.08;
        }
      },
      onToggleMode: () => player.setAerial(!player.isAerial),
      onMemoryAdded: (mem) => interactables.addMemoryMesh(mem),
      getPlayerPos: () => ({ x: player.position.x, z: player.position.z }),
    });

    // Apply initial sky callbacks once
    city.nightCallbacks.forEach((cb) => cb(false, false));
    campus.nightCallbacks.forEach((cb) => cb(false, false));

    let pendingAction: (() => void) | null = null;
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.code === 'KeyE' && pendingAction && !hud.isModalOpen()) pendingAction();
      else if (e.code === 'Escape' && hud.isModalOpen()) hud.closeModal();
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const flagGeo = campus.flagMesh.geometry as THREE.PlaneGeometry;
    const flagBasePos = new Float32Array((flagGeo.attributes.position as THREE.BufferAttribute).array);

    const clock = new THREE.Clock();
    const animate = () => {
      requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      if (!hud.isModalOpen()) player.update(dt);
      sky.updateRain(dt, player.position);
      interactables.update(elapsed, player.position);

      // Gentle breeze on trees
      for (const t of campus.treeCrowns) {
        t.mesh.rotation.z = t.baseRotZ + Math.sin(elapsed * 1.15 + t.phase) * 0.032;
      }

      // Spin 4 ceiling fans inside 2022级12班
      for (const fan of campus.ceilingFans) {
        fan.rotation.y += dt * 2.2;
      }

      // Blink red rooftop beacons on Taizicheng apartment towers
      const blinkOn = Math.sin(elapsed * 3.1) > 0.2;
      for (let i = 0; i < city.beaconLights.length; i++) {
        city.beaconLights[i].visible = (i % 2 === 0 ? blinkOn : !blinkOn);
      }

      // Waving school flag
      const fPos = flagGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fPos.count; i++) {
        const bx = flagBasePos[i * 3];
        const by = flagBasePos[i * 3 + 1];
        const factor = (bx + 1.5) / 3.0;
        fPos.setZ(i, Math.sin(elapsed * 4.5 + bx * 2.2) * 0.24 * factor);
        fPos.setY(i, by + Math.cos(elapsed * 3.0 + bx * 1.8) * 0.05 * factor);
      }
      fPos.needsUpdate = true;

      // Nearest interactable prompt
      pendingAction = null;
      let promptLabel: string | null = null;
      if (!player.isAerial) {
        let bestDist = 5.4;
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
        if (campus.doorToggle) {
          const localP = worldToLocal(player.position.x, player.position.z, parcel.frame);
          const dd = Math.hypot(localP.u - campus.doorToggle.position.x, localP.v - campus.doorToggle.position.z);
          if (dd < 4.5 && dd < bestDist) {
            promptLabel = campus.doorToggle.isOpen() ? '按 E 关上12班教室门' : '按 E 推开12班教室门';
            pendingAction = () => campus.doorToggle?.toggle();
          }
        }
      }
      hud.setPrompt(promptLabel, pendingAction ?? undefined);
      hud.update(player.position.x, player.position.z, player.position.y, player.yaw);

      renderer.render(scene, camera);
    };

    hud.update(player.position.x, player.position.z, player.position.y, player.yaw);
    renderer.render(scene, camera);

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
      debugCamOverride = {
        pos: new THREE.Vector3(cp.x, camY, cp.z),
        look: new THREE.Vector3(lp.x, lookY, lp.z),
      };
      player.avatar.visible = false;
      camera.position.copy(debugCamOverride.pos);
      camera.lookAt(debugCamOverride.look);
      hud.update(cp.x, cp.z, camY, Math.atan2(cp.x - lp.x, cp.z - lp.z));
      renderer.render(scene, camera);
    };

    const setPreset = (name: string) => {
      if (name === 'photo_day') {
        setLocalView(22, 74, 2.2, 92, 46, 10.5, false, 16.3);
      } else if (name === 'photo_rain') {
        setLocalView(22, 74, 2.2, 92, 46, 10.5, true);
      } else if (name === 'class12_front') {
        setLocalView(99.6, 68.0, 1.85, 89.2, 68.0, 1.75, false, 15.0);
      } else if (name === 'class12_back') {
        setLocalView(90.5, 68.0, 1.85, 100.4, 68.0, 1.7, false, 15.0);
      } else if (name === 'aerial_campus') {
        setLocalView(66, 132, 128, 66, 56, 0, false, 14.5);
      } else if (name === 'street_gate') {
        setLocalView(74, 144, 6.5, 96, 98, 7.5, false, 16.8);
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
      presets: ['photo_day', 'photo_rain', 'class12_front', 'class12_back', 'aerial_campus', 'street_gate'],
      setPreset,
      setHudVisible: (visible: boolean) => {
        ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'interact-prompt'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.style.opacity = visible ? '1' : '0';
        });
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
      }),
    };

    loader.hide();
    animate();
  } catch (err: any) {
    console.error('[Benxi3D] Boot failed:', err);
    loader.setText(`加载失败：${err?.message || err}`);
  }
}

boot();
