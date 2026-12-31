import * as THREE from 'three';
import { asset } from '../assetPath';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { groundAlignModel } from './vehicleGrounding';
import { worldToLocal, type CampusFrame } from '../types';
import type { WalkPhysics } from '../player/walkPhysics';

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
  /** v0.15.5：同一 .glb URL 只下载/解析一次，后续条目 clone(true) 复用 geometry/material */
  private readonly glbTemplates = new Map<string, Promise<THREE.Group>>();
  public cacheHits = 0;
  public uniqueLoads = 0;
  public staticColliders = 0;

  constructor(private scene: THREE.Scene, private physics?: WalkPhysics, private frame?: CampusFrame) {}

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
          const resolvedUrl = asset(url.startsWith('/') ? url : `models/generated/${url}`);
          let pending = this.glbTemplates.get(resolvedUrl);
          if (!pending) {
            pending = new GLTFLoader().loadAsync(resolvedUrl).then((g) => g.scene);
            this.glbTemplates.set(resolvedUrl, pending);
            this.uniqueLoads++;
          } else {
            this.cacheHits++;
          }
          const template = await pending;
          const root = template.clone(true);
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
            root.updateMatrixWorld(true);
            // v0.15.5 Phase 1：非玩家 GLB 摆件（摊位/停放电动车/轿车…）按真实包围盒自动注册校园局部坐标碰撞盒
            if (this.physics && this.frame) {
              const box = new THREE.Box3().setFromObject(root);
              if (box.isEmpty() === false && Number.isFinite(box.min.x)) {
                const pts = [
                  worldToLocal(box.min.x, box.min.z, this.frame),
                  worldToLocal(box.max.x, box.min.z, this.frame),
                  worldToLocal(box.min.x, box.max.z, this.frame),
                  worldToLocal(box.max.x, box.max.z, this.frame),
                ];
                const us = pts.map((p) => p.u), vs = pts.map((p) => p.v);
                const minU = Math.min(...us), maxU = Math.max(...us), minV = Math.min(...vs), maxV = Math.max(...vs);
                this.physics.addBoxCollider((minU + maxU) / 2, (minV + maxV) / 2, maxU - minU, maxV - minV, box.min.y, box.max.y, `GLB:${key}`);
                this.staticColliders++;
              }
            }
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
