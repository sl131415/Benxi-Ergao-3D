import * as THREE from 'three';
import { createNameTagSprite, toonMat } from '../render/toonMaterials';
import type { WalkPhysics } from '../player/walkPhysics';
import { batchStaticMeshes } from '../render/staticBatcher';

/**
 * v0.9 「二高 · 太子城」：把校外的富虹·太子城社区从一张模糊卫星底图，补成能逛的街区。
 *   - 西侧 / 北侧两条市政街（沥青 + 人行道 + 黄线 + 斑马线 + 路灯 + 行道树 + 路边停车）
 *   - 富虹·太子城 西苑：草坪 + 步道 + 3 栋 6 层板楼 + 停车场 + 凉亭 + 长椅
 *   - 富虹·太子城 北苑：草坪 + 步道 + 3 栋 6 层板楼 + 长椅 + 行道树
 *   - 西南凹口口袋公园（校门外地下食堂楼梯旁）：铺装 + 花池 + 长椅
 * 所有坐标都是 campusGroup 的局部 (u, v) 坐标（与 streetAndCommunityBuilder 一致）。
 */

interface SlabTexSet {
  tile: THREE.Texture;
}

function createSlabTileTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  // 米黄外墙
  ctx.fillStyle = '#e8dfcf';
  ctx.fillRect(0, 0, s, s);
  // 窗
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(22, 22, 84, 70);
  ctx.fillStyle = '#25303f';
  ctx.fillRect(27, 27, 74, 60);
  ctx.fillStyle = 'rgba(190,215,235,0.35)';
  ctx.fillRect(27, 27, 74, 18);
  // 窗台 + 阳台栏板
  ctx.fillStyle = '#c9c2b3';
  ctx.fillRect(18, 92, 92, 8);
  ctx.fillStyle = '#a8a091';
  ctx.fillRect(18, 100, 92, 18);
  ctx.fillStyle = '#d6d0c2';
  for (let i = 0; i < 4; i++) ctx.fillRect(20, 102 + i * 4, 88, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildSlabBuilding(
  g: THREE.Group,
  physics: WalkPhysics,
  tile: THREE.Texture,
  u: number,
  v: number,
  wU: number,
  dV: number,
  floors: number,
  label = '太子城社区板楼'
) {
  const h = floors * 3.0 + 0.8;
  const longMat = toonMat('#ffffff', { map: tile.clone() });
  const shortMat = toonMat('#ffffff', { map: tile.clone() });
  (longMat.map as THREE.Texture).wrapS = THREE.RepeatWrapping;
  (longMat.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
  (shortMat.map as THREE.Texture).wrapS = THREE.RepeatWrapping;
  (shortMat.map as THREE.Texture).wrapT = THREE.RepeatWrapping;
  (longMat.map as THREE.Texture).repeat.set(dV / 3.0, h / 3.0);
  (shortMat.map as THREE.Texture).repeat.set(wU / 3.0, h / 3.0);
  (longMat.map as THREE.Texture).needsUpdate = true;
  (shortMat.map as THREE.Texture).needsUpdate = true;
  const roofMat = toonMat('#b0654c');
  const body = new THREE.Mesh(new THREE.BoxGeometry(wU, h, dV), [longMat, longMat, roofMat, roofMat, shortMat, shortMat]);
  body.position.set(u, h / 2, v);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // 屋顶女儿墙压顶
  const cap = new THREE.Mesh(new THREE.BoxGeometry(wU + 0.5, 0.35, dV + 0.5), toonMat('#8c4330'));
  cap.position.set(u, h + 0.15, v);
  g.add(cap);
  physics.addBoxCollider(u, v, wU, dV, 0, h, label);
}

function createTree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.2 * scale, 2.4 * scale, 7), toonMat('#6b4f3a'));
  trunk.position.y = 1.2 * scale;
  g.add(trunk);
  const greens = ['#3f7a4a', '#4c8a53', '#356b42'];
  const blobs: Array<[number, number, number, number]> = [
    [0, 3.1, 0, 1.55],
    [0.75, 2.6, 0.35, 1.1],
    [-0.65, 2.75, -0.4, 1.05],
  ];
  blobs.forEach(([bx, by, bz, r], i) => {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r * scale, 1), toonMat(greens[i % greens.length]));
    crown.position.set(bx * scale, by * scale, bz * scale);
    g.add(crown);
  });
  return g;
}

export function buildTaizichengDistrict(
  campusGroup: THREE.Group,
  physics: WalkPhysics,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
): void {
  const g = new THREE.Group();
  g.name = 'taizicheng_district_v9';

  const asphaltMat = new THREE.MeshStandardMaterial({ color: '#586270', roughness: 0.9, metalness: 0.04 });
  const sidewalkMat = toonMat('#cbd5e1');
  const curbMat = toonMat('#94a3b8');
  const yellowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  const whiteMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const lawnMat = toonMat('#5f9460');
  const pavingMat = toonMat('#d6cfc2');
  const pathMat = toonMat('#ddd3c0');
  const poleMat = toonMat('#1e293b');
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const trunkMat = toonMat('#6b4f3a');
  const benchWood = toonMat('#b45309');
  const benchIron = toonMat('#1e293b');

  nightCallbacks.push((isNight, isRainy) => {
    asphaltMat.color.set(isRainy ? '#222b36' : isNight ? '#333d4b' : '#586270');
    asphaltMat.roughness = isRainy ? 0.16 : 0.9;
    bulbMat.color.set(isNight ? '#fef08a' : '#e2e8f0');
  });

  const addPlane = (w: number, d: number, mat: THREE.Material, u: number, y: number, v: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(u, y, v);
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    u: number,
    y: number,
    v: number,
    rotY = 0
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(u, y, v);
    m.rotation.y = rotY;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  const addBench = (u: number, v: number, rotY = 0) => {
    const b = new THREE.Group();
    b.position.set(u, 0.12, v);
    b.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.52), benchWood);
    seat.position.y = 0.48;
    b.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 0.08), benchWood);
    back.position.set(0, 0.78, -0.22);
    b.add(back);
    [-0.88, 0.88].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.48), benchIron);
      leg.position.set(lx, 0.24, 0);
      b.add(leg);
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.08), benchIron);
      bk.position.set(lx, 0.72, -0.22);
      b.add(bk);
    });
    g.add(b);
  };

  const addLamp = (u: number, v: number) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 4.9, 8), poleMat);
    post.position.set(u, 2.45, v);
    g.add(post);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bulbMat);
    bulb.position.set(u, 5.05, v);
    g.add(bulb);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), poleMat);
    arm.position.set(u, 4.85, v);
    g.add(arm);
  };

  const addTree = (u: number, v: number, s = 1) => {
    const t = createTree(s);
    t.position.set(u, 0.08, v);
    g.add(t);
  };

  const addCar = (u: number, v: number, color: string, rotY = 0) => {
    const car = new THREE.Group();
    car.position.set(u, 0.13, v);
    car.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 4.1), toonMat(color));
    body.position.y = 0.6;
    body.castShadow = true;
    car.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 2.15), toonMat('#cbd5e1', { transparent: true, opacity: 0.92 }));
    cabin.position.set(0, 1.2, -0.18);
    car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 1.95), toonMat(color));
    roof.position.set(0, 1.52, -0.18);
    car.add(roof);
    const wheelMat = toonMat('#0f172a');
    [[-0.9, -1.25], [0.9, -1.25], [-0.9, 1.25], [0.9, 1.25]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 10), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.31, wz);
      car.add(w);
    });
    g.add(car);
  };

  const addTag = (title: string, sub: string, color: string, u: number, y: number, v: number, w = 6.6) => {
    const tag = createNameTagSprite(title, sub, color);
    tag.position.set(u, y, v);
    tag.scale.set(w, w * 0.21, 1);
    g.add(tag);
  };

  // ============================================================
  // 1. 西侧 · 北侧市政街（把校园包进一个真实街区）
  // ============================================================
  const WROAD_U = -5.6;
  const NROAD_V = -6.4;
  addPlane(8, 160, asphaltMat, WROAD_U, 0.13, 69); // 西街：v -11..149
  addPlane(161, 8, asphaltMat, 70.5, 0.13, NROAD_V); // 北街：u -10..151

  // 人行道（校园一侧 + 外侧）
  addBox(1.4, 0.16, 148.4, sidewalkMat, -0.9, 0.08, 71.8);
  addBox(2.3, 0.16, 148.4, sidewalkMat, -10.75, 0.07, 71.8);
  addBox(152.85, 0.16, 2.1, sidewalkMat, 74.575, 0.08, -1.3);
  addBox(161, 0.16, 2.3, sidewalkMat, 70.5, 0.07, -11.55);
  // 路缘石细条
  addBox(0.16, 0.2, 148.4, curbMat, -1.62, 0.09, 71.8);
  addBox(0.16, 0.2, 148.4, curbMat, -9.62, 0.09, 71.8);
  addBox(152.85, 0.2, 0.16, curbMat, 74.575, 0.09, -2.42);
  addBox(161, 0.2, 0.16, curbMat, 70.5, 0.09, -10.4);

  // 中心黄线
  addPlane(0.24, 156, yellowMat, WROAD_U, 0.145, 67.5);
  addPlane(158, 0.24, yellowMat, 68.5, 0.145, NROAD_V);

  // 斑马线（西街近南路口 / 北街近东路口）
  for (let i = 0; i < 5; i++) {
    addPlane(6.4, 0.62, whiteMat, WROAD_U, 0.15, 136.0 + i * 1.35);
    addPlane(0.62, 6.4, whiteMat, 127.0 + i * 1.35, 0.15, NROAD_V);
  }

  // 路灯：西街 + 北街
  [10, 34, 58, 82, 106, 130].forEach((v) => addLamp(-0.75, v));
  [6, 30, 54, 78, 102, 126].forEach((u) => addLamp(u, -1.1));
  [30, 88, 140].forEach((v) => addLamp(-10.3, v));
  [46, 96].forEach((u) => addLamp(u, -11.5));

  // 行道树（人行道上，避开车位与路口）
  [16, 44, 70, 96, 122, 146].forEach((v) => addTree(-0.85, v, 0.9));
  [14, 44, 70, 94, 118, 142].forEach((v) => addTree(-10.6, v, 0.95));
  [12, 40, 68, 96, 122].forEach((u) => addTree(u, -1.25, 0.9));
  [22, 52, 84, 112].forEach((u) => addTree(u, -11.6, 0.95));

  // 路边停车（西街外侧，车头朝北）
  addCar(-8.45, 20, '#ef4444', 0);
  addCar(-8.45, 32, '#3b82f6', 0);
  addCar(-8.45, 88, '#e2e8f0', 0);
  addCar(-8.45, 100, '#0f172a', 0);
  addCar(-8.45, 112, '#f59e0b', 0);

  // ============================================================
  // 2. 富虹·太子城 西苑（草坪 + 步道 + 3 栋板楼 + 停车场 + 凉亭）
  // ============================================================
  addPlane(61, 142, lawnMat, -43.5, 0.07, 69); // u -74..-13, v -2..140
  addPlane(61, 2.8, pathMat, -43.5, 0.1, 37.4); // 横向步道 A
  addPlane(61, 2.8, pathMat, -43.5, 0.1, 99.2); // 横向步道 B
  addPlane(2.6, 142, pathMat, -14.4, 0.1, 69); // 沿街纵向步道

  const tile = createSlabTileTexture();
  buildSlabBuilding(g, physics, tile, -42.0, 29.0, 26, 9, 6); // 西苑 A 栋（v 24.5..33.5）
  buildSlabBuilding(g, physics, tile, -42.0, 99.0, 28, 8, 6); // 西苑 B 栋（v 95..103）
  buildSlabBuilding(g, physics, tile, -42.0, 135.4, 26, 8, 6); // 西苑 C 栋（v 131.4..139.4）

  // 西苑停车场（u -25..-13.4, v 58..76）
  addPlane(11.6, 18, asphaltMat, -19.2, 0.11, 67);
  for (let i = 0; i < 5; i++) {
    addPlane(5.2, 0.12, whiteMat, -19.0, 0.13, 59.8 + i * 3.3);
  }
  addCar(-17.4, 62.8, '#e2e8f0', Math.PI / 2);
  addCar(-17.4, 69.4, '#ef4444', Math.PI / 2);
  addCar(-17.4, 72.7, '#3b82f6', Math.PI / 2);
  addTag('西苑停车场', '富虹·太子城 社区车位', '#38bdf8', -19.2, 4.2, 67.0, 4.6);

  // 西苑凉亭（u -18.5, v 50）
  const pav = new THREE.Group();
  pav.position.set(-18.6, 0.1, 50.0);
  [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 3.1, 8), toonMat('#7c2d12'));
    col.position.set(px, 1.55, pz);
    pav.add(col);
  });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 2.0, 4), toonMat('#c46246'));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 4.0;
  pav.add(roof);
  g.add(pav);

  addBench(-24.0, 35.8, 0);
  addBench(-30.0, 35.8, 0);
  addBench(-24.0, 101.0, Math.PI);
  addBench(-30.0, 101.0, Math.PI);
  addBench(-14.5, 44.0, -Math.PI / 2);
  addBench(-14.5, 56.0, -Math.PI / 2);

  // 西苑绿化树（草坪空位）
  [[-56, 22], [-54, 36], [-58, 45], [-30, 18], [-66, 58], [-28, 92], [-62, 96], [-30, 110], [-60, 128], [-26, 126]].forEach(([tu, tv]) =>
    addTree(tu, tv, 1.0)
  );
  addTag('富虹 · 太子城 西苑', '社区步道 · 凉亭 · 停车场', '#f59e0b', -30.0, 7.0, 37.4, 7.2);

  // ============================================================
  // 3. 富虹·太子城 北苑（草坪 + 步道 + 3 栋板楼 + 长椅）
  // ============================================================
  addPlane(140, 26, lawnMat, 60, 0.07, -25.6); // u -10..130, v -38.6..-12.6
  addPlane(140, 2.6, pathMat, 60, 0.1, -14.6);

  buildSlabBuilding(g, physics, tile, 34.0, -27.0, 9, 20, 6);
  buildSlabBuilding(g, physics, tile, 74.5, -27.0, 9, 20, 6);
  buildSlabBuilding(g, physics, tile, 116.5, -29.0, 9, 20, 6);

  addBench(20.0, -14.9, 0);
  addBench(48.0, -14.9, 0);
  addBench(96.0, -14.9, 0);
  [[10, -30], [12, -20], [44, -22], [64, -32], [68, -20], [88, -24], [92, -34], [104, -30], [124, -22], [128, -34]].forEach(([tu, tv]) =>
    addTree(tu, tv, 0.95)
  );
  addTag('富虹 · 太子城 北苑', '社区板楼 · 健身步道', '#22d3ee', 60.0, 7.1, -16.0, 7.0);

  // ============================================================
  // 4. 西南凹口 · 口袋公园（校门外地下食堂南口楼梯旁）
  // ============================================================
  addPlane(40.0, 13.6, pavingMat, 21.4, 0.115, 133.2); // u 1.4..41.4, v 126.4..140.0
  // 花池（远离 u 0..10 的楼梯走道）
  const planterMat = toonMat('#b8b2a6');
  const bushMat = toonMat('#3f7a4a');
  [[16.0, 129.0], [26.0, 129.0], [36.0, 129.0]].forEach(([pu, pv]) => {
    addBox(4.6, 0.55, 1.6, planterMat, pu, 0.38, pv);
    addBox(4.2, 0.45, 1.2, bushMat, pu, 0.85, pv);
  });
  addBench(16.0, 137.2, Math.PI);
  addBench(26.0, 137.2, Math.PI);
  addBench(36.0, 137.2, Math.PI);
  addTree(12.0, 135.0, 0.85);
  addTree(40.0, 134.5, 0.85);
  addTag('二高 · 西南口袋公园', '地下食堂入口 · 接送等候区', '#34d399', 26.0, 4.4, 133.4, 6.6);

  // v0.15.5 Phase 1：6 栋板楼/凉亭/停车/长椅/花池等静态件按材质合批（细节几何保持，仅减少独立 Mesh / draw call）
  g.userData.batchStats = batchStaticMeshes(g);
  campusGroup.add(g);
}
