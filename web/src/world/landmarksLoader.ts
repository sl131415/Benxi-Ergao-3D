import * as THREE from 'three';
import { asset } from '../assetPath';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CampusFrame, ParcelData } from '../types';
import { createNameTagSprite } from '../render/toonMaterials';

/**
 * Loads the 3 bespoke Blender 4.2.9 LTS sculpted `.glb` landmarks:
 * 1. benxi_maple_monument.glb (Campus crimson maple sculpture plaza)
 * 2. benxi_ergao_emblem_arch.glb (European granite gate arch crown & emblem over South Main Gate)
 * 3. taizi_river_cable_bridge.glb (Grand crimson A-frame cable-stayed bridge across Taizi River)
 */
export async function loadBlenderLandmarks(
  scene: THREE.Scene,
  campusGroup: THREE.Group,
  parcel: ParcelData,
  _frame: CampusFrame
) {
  const loader = new GLTFLoader();
  const loaded: string[] = [];

  const loadSafe = async (url: string) => {
    try {
      const gltf = await loader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      return gltf.scene;
    } catch (err) {
      console.warn('[Landmarks] failed to load:', url, err);
      return null;
    }
  };

  // 1. Campus Crimson Maple Monument (mid plaza clear of track & gate paths!)
  const maple = await loadSafe(asset('models/landmarks/benxi_maple_monument.glb'));
  if (maple) {
    maple.position.set(68.5, 0.16, 78.0);
    maple.scale.setScalar(1.0);
    campusGroup.add(maple);
    const tag = createNameTagSprite('本溪·枫叶雕塑', 'Blender 4.2 实雕地标', '#ef4444');
    tag.position.set(68.5, 7.6, 78.0);
    tag.scale.set(4.8, 1.05, 1);
    campusGroup.add(tag);
    loaded.push('benxi_maple_monument.glb');
  }

  // 2. European Emblem Archway Crown over South Main Gate (15.6m clear span, ZERO walk blocking!)
  const arch = await loadSafe(asset('models/landmarks/benxi_ergao_emblem_arch.glb'));
  if (arch) {
    arch.position.set(parcel.gate.u, 0.0, parcel.gate.v);
    arch.scale.setScalar(1.0);
    campusGroup.add(arch);
    loaded.push('benxi_ergao_emblem_arch.glb');
  }

  // 3. Taizi River Crimson Cable-Stayed Bridge (southeast river crossing visible from sky & rooftops!)
  const bridge = await loadSafe(asset('models/landmarks/taizi_river_cable_bridge.glb'));
  if (bridge) {
    bridge.position.set(245.0, -0.5, 325.0);
    bridge.rotation.y = -0.68;
    bridge.scale.setScalar(1.15);
    scene.add(bridge);
    const bTag = createNameTagSprite('太子河斜拉大桥', 'Blender 4.2 地标', '#ef4444');
    bTag.position.set(245.0, 62.0, 325.0);
    bTag.scale.set(48, 10.5, 1);
    scene.add(bTag);
    loaded.push('taizi_river_cable_bridge.glb');
  }

  return loaded;
}
