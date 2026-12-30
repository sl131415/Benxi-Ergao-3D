import * as THREE from 'three';
import { asset } from '../assetPath';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { groundAlignModel } from './vehicleGrounding';

export interface ManifestEntry {
  id?: string;
  name?: string;
  glb?: string;
  /** 世界坐标挂载点 [x, y, z]（或本地 u/v 由导出方换算后给出） */
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  /** 挂载方式：缺省=按坐标挂载替换简模；player_ 前缀=玩家随身载具（由骑行系统接管） */
  mount?: string;
  note?: string;
}

/**
 * 轻量 manifest 加载器：只要 web/public/models/generated/manifest.json 出现豆包导出的 .glb，
 * 就自动按坐标挂载替换简模；player_ 前缀条目留给骑行系统（电动车/踏板车）作替换模型。
 */
export class GlbManifestLoader {
  /** 已按坐标挂载进场景的模型 */
  public loaded = new Map<string, THREE.Group>();
  /** 玩家随身载具替换模型（不挂场景，由骑行系统克隆使用） */
  public playerMounts = new Map<string, THREE.Group>();

  constructor(private scene: THREE.Scene) {}

  public async load(): Promise<number> {
    try {
      const res = await fetch(asset('models/generated/manifest.json'), { cache: 'no-store' });
      if (!res.ok) return 0; // 豆包尚未导出 .glb → 静默跳过，保留现有简模
      const data = await res.json();
      const entries: ManifestEntry[] = Array.isArray(data) ? data : data.models || data.entries || [];
      let n = 0;
      for (const e of entries) {
        const url = e.glb;
        if (!url) continue;
        try {
          const gltf = await new GLTFLoader().loadAsync(asset(url.startsWith('/') ? url : `models/generated/${url}`));
          const root = gltf.scene;
          if (e.position) root.position.set(e.position[0], e.position[1], e.position[2]);
          if (e.rotation) root.rotation.set(e.rotation[0], e.rotation[1], e.rotation[2]);
          const s = typeof e.scale === 'number' ? e.scale : e.scale ? e.scale[0] : 1;
          root.scale.setScalar(s);
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
          const key = e.id || e.name || url;
          if (e.mount?.startsWith('player_')) {
            // v0.15：玩家载具统一按实测包围盒 min.y 校准到「轮胎底面 = 局部 y0」。
            // 随车 glb 的 manifest 条目不写 position，原点即地面参考；静态摆件（已有 position）不在此列。
            groundAlignModel(root);
            this.playerMounts.set(key, root);
          } else {
            this.scene.add(root);
            this.loaded.set(key, root);
          }
          n++;
        } catch (err) {
          console.warn('[manifest] 加载失败:', url, err);
        }
      }
      return n;
    } catch {
      return 0; // manifest 不存在或解析失败 → 保持简模
    }
  }

  /** 按 id/name 片段取已挂载模型 */
  public getModel(idOrPart: string): THREE.Group | null {
    for (const [k, v] of this.playerMounts) if (k.includes(idOrPart)) return v;
    for (const [k, v] of this.loaded) if (k.includes(idOrPart)) return v;
    return null;
  }
}
