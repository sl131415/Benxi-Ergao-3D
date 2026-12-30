import * as THREE from 'three';
import type { ChunkData, ParcelData } from '../types';
import { worldToLocal } from '../types';
import { toonMat } from '../render/toonMaterials';

/**
 * v0.9 校园围墙 2.0 —— 真·学校围墙（不再是 9 毛黑栏杆）：
 *   蘑菇石墙裙 0.40m + 米白实体墙 0.95m + 混凝土压顶 0.08m + 黑色矛尖铁艺栅栏 1.36m + 顶横梁
 *   每 ~4.8m 一根红砖方柱（带压顶帽），转角加粗，两个校门 & 地下食堂南口楼梯豁口精确留口。
 * 全部用 InstancedMesh + 合并平面栅栏，新增 draw call 约 6 个。
 */

const PLINTH_H = 0.4;
const BODY_H = 0.95;
const COPING_H = 0.08;
const FENCE_H = 1.36;
const TOPRAIL_H = 0.07;
const WALL_TOP_Y = PLINTH_H + BODY_H + COPING_H; // 1.43

function createPicketFenceTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256; // 一块贴图 = 1.2m 宽 × 1.36m 高
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#111827';
  // 7 根竖向矛尖栏杆
  const bars = 7;
  const bw = 7;
  for (let i = 0; i < bars; i++) {
    const x = (i + 0.5) * (w / bars);
    ctx.fillRect(x - bw / 2, h * 0.14, bw, h * 0.86);
    ctx.beginPath();
    ctx.moveTo(x - bw, h * 0.14);
    ctx.lineTo(x, 2);
    ctx.lineTo(x + bw, h * 0.14);
    ctx.closePath();
    ctx.fill();
  }
  // 上 / 中 / 下横梁
  ctx.fillRect(0, h * 0.14 - 4, w, 8);
  ctx.fillRect(0, h * 0.5, w, 5);
  ctx.fillRect(0, h - 22, w, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

interface WallRun {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  len: number;
}

export function buildCampusPerimeterWall(group: THREE.Group, chunk: ChunkData, parcel: ParcelData): void {
  const pts = chunk.campusBoundary.points.map((p) => worldToLocal(p.x, p.z, parcel.frame));

  // 精确豁口（与 campusBuilder 的碰撞体完全对齐）
  const gaps: Array<{ kind: 'h' | 'v'; at: number; a: number; b: number }> = [
    { kind: 'h', at: parcel.gate.v, a: parcel.gate.u - 8.9, b: parcel.gate.u + 8.9 }, // 南主校门（16m）
    { kind: 'h', at: 125.3, a: 0.4, b: 8.6 }, // 西南凹墙：地下食堂南口下穿楼梯豁口
  ];
  if (parcel.eastGate) {
    gaps.push({ kind: 'v', at: parcel.eastGate.u, a: parcel.eastGate.v - 6.9, b: parcel.eastGate.v + 6.9 }); // 东门（12m）
  }

  const runs: WallRun[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const ex = q.u - p.u;
    const ev = q.v - p.v;
    const len = Math.hypot(ex, ev);
    if (len < 0.3) continue;
    const dx = ex / len;
    const dv = ev / len;
    const isH = Math.abs(ev) < 0.3;
    const isV = Math.abs(ex) < 0.3;

    const cuts: Array<[number, number]> = [];
    for (const gp of gaps) {
      if (gp.kind === 'h' && isH && Math.abs(p.v - gp.at) < 0.9) {
        const t0 = (gp.a - p.u) / dx;
        const t1 = (gp.b - p.u) / dx;
        cuts.push([Math.min(t0, t1), Math.max(t0, t1)]);
      } else if (gp.kind === 'v' && isV && Math.abs(p.u - gp.at) < 0.9) {
        const t0 = (gp.a - p.v) / dv;
        const t1 = (gp.b - p.v) / dv;
        cuts.push([Math.min(t0, t1), Math.max(t0, t1)]);
      }
    }
    cuts.sort((a, b) => a[0] - b[0]);

    const edgeRuns: Array<[number, number]> = [];
    let cur = 0;
    for (const [c0, c1] of cuts) {
      const a = Math.max(0, c0);
      const b = Math.min(len, c1);
      if (b <= 0 || a >= len) continue;
      if (a - cur > 0.7) edgeRuns.push([cur, a]);
      cur = Math.max(cur, b);
    }
    if (len - cur > 0.7) edgeRuns.push([cur, len]);

    for (const [a, b] of edgeRuns) {
      runs.push({
        u0: p.u + dx * a,
        v0: p.v + dv * a,
        u1: p.u + dx * b,
        v1: p.v + dv * b,
        len: b - a,
      });
    }
  }

  const localGroup = new THREE.Group();
  localGroup.name = 'campus_perimeter_wall_v9';
  localGroup.position.set(parcel.frame.originX, 0, parcel.frame.originZ);
  localGroup.rotation.y = parcel.frame.rotationY;
  group.add(localGroup);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const vecPos = new THREE.Vector3();
  const vecScl = new THREE.Vector3();

  type Item = { u: number; v: number; y: number; sx: number; sy: number; sz: number; rot?: number };
  const makeInstanced = (mat: THREE.Material, items: Item[], castShadow = false) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(unitBox, mat, items.length);
    items.forEach((it, idx) => {
      vecPos.set(it.u, it.y, it.v);
      euler.set(0, it.rot ?? 0, 0);
      quat.setFromEuler(euler);
      vecScl.set(it.sx, it.sy, it.sz);
      mat4.compose(vecPos, quat, vecScl);
      im.setMatrixAt(idx, mat4);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    localGroup.add(im);
  };

  const plinthItems: Item[] = [];
  const bodyItems: Item[] = [];
  const copingItems: Item[] = [];
  const railItems: Item[] = [];

  // 栅栏合并网格（每个 run 一块竖直面，UV 按米数平铺，1 块贴图 = 1.2m）
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fNorm: number[] = [];
  const fIdx: number[] = [];
  let fVert = 0;
  const Y0 = WALL_TOP_Y - 0.02;
  const Y1 = WALL_TOP_Y + FENCE_H;

  for (const r of runs) {
    const du = r.u1 - r.u0;
    const dv = r.v1 - r.v0;
    const L = r.len;
    const mu = (r.u0 + r.u1) / 2;
    const mv = (r.v0 + r.v1) / 2;
    const rot = -Math.atan2(dv, du);

    plinthItems.push({ u: mu, v: mv, y: PLINTH_H / 2, sx: L, sy: PLINTH_H, sz: 0.5, rot });
    bodyItems.push({ u: mu, v: mv, y: PLINTH_H + BODY_H / 2, sx: L, sy: BODY_H, sz: 0.36, rot });
    copingItems.push({ u: mu, v: mv, y: PLINTH_H + BODY_H + COPING_H / 2, sx: L, sy: COPING_H, sz: 0.52, rot });
    railItems.push({ u: mu, v: mv, y: Y1 + TOPRAIL_H / 2 - 0.02, sx: L, sy: TOPRAIL_H, sz: 0.09, rot });

    // 镂空栅栏面（法线朝两侧由 DoubleSide 处理）
    const nx = -dv;
    const nv = du;
    fPos.push(r.u0, Y0, r.v0, r.u1, Y0, r.v1, r.u1, Y1, r.v1, r.u0, Y1, r.v0);
    const uMax = L / 1.2;
    fUv.push(0, 0, uMax, 0, uMax, 1, 0, 1);
    for (let k = 0; k < 4; k++) fNorm.push(nx, 0, nv);
    fIdx.push(fVert, fVert + 1, fVert + 2, fVert, fVert + 2, fVert + 3);
    fVert += 4;
  }

  const fenceGeo = new THREE.BufferGeometry();
  fenceGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fenceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  fenceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(fNorm, 3));
  fenceGeo.setIndex(fIdx);
  const fenceTex = createPicketFenceTexture();
  const fenceMat = toonMat('#ffffff', {
    map: fenceTex,
    alphaTest: 0.45,
    transparent: false,
    side: THREE.DoubleSide,
  });
  const fenceMesh = new THREE.Mesh(fenceGeo, fenceMat);
  fenceMesh.name = 'campus_wall_picket_fence';
  fenceMesh.receiveShadow = false;
  localGroup.add(fenceMesh);

  // 红砖方柱（每 ~4.8m 一根，转角/墙端自动对齐，去重）
  const pillarItems: Item[] = [];
  const capItems: Item[] = [];
  const seen = new Set<string>();
  const PILLAR_H = 2.86;
  for (const r of runs) {
    const du = r.u1 - r.u0;
    const dv = r.v1 - r.v0;
    const n = Math.max(1, Math.round(r.len / 4.8));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const pu = r.u0 + du * t;
      const pv = r.v0 + dv * t;
      const key = `${Math.round(pu * 10)}_${Math.round(pv * 10)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pillarItems.push({ u: pu, v: pv, y: PILLAR_H / 2, sx: 0.62, sy: PILLAR_H, sz: 0.62 });
      capItems.push({ u: pu, v: pv, y: PILLAR_H + 0.07, sx: 0.8, sy: 0.14, sz: 0.8 });
    }
  }

  makeInstanced(toonMat('#8f8b82'), plinthItems);
  makeInstanced(toonMat('#ece5d6'), bodyItems);
  makeInstanced(toonMat('#c9c2b4'), copingItems);
  makeInstanced(toonMat('#18202c'), railItems);
  makeInstanced(toonMat('#6f3d31'), pillarItems, true);
  makeInstanced(toonMat('#d8d1c2'), capItems);
}
