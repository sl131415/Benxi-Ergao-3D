import * as THREE from 'three';
import { toonMat } from '../render/toonMaterials';

export type BikeType = 'ninebot' | 'scooter' | 'car';

export interface BikeRig {
  type: BikeType;
  group: THREE.Group;
  /** 前/后轮旋转节点（绕轮轴自转） */
  wheelFront: THREE.Group;
  wheelRear: THREE.Group;
  /** 车把转向组（整体偏转） */
  steerGroup: THREE.Group;
  maxSpeedKmh: number;
  accel: number;
  brake: number;
  drag: number;
  wheelRadius: number;
  /** 载具类别：'bike' 两轮（缺省） / 'car' 四轮轿车 */
  kind?: 'bike' | 'car';
  /** 四轮独立节点（原点在各自轮心；glb 精模为 wheel_fl/fr/rl/rr 节点） */
  wheelNodes?: { fl?: THREE.Object3D; fr?: THREE.Object3D; rl?: THREE.Object3D; rr?: THREE.Object3D };
  /** 最大转向角（弧度），缺省 0.42 */
  maxSteer?: number;
  /** 车灯材质缓存（按材质名：car_headlight / car_taillight / car_turn_l / car_turn_r） */
  carLights?: Record<string, THREE.MeshStandardMaterial>;
}

const TIRE_DARK = '#14161a';
const HUB_LIGHT = '#cbd5e1';
const BODY_CYAN = '#dff4f8';
const BODY_CYAN_DEEP = '#9fd7df';
const DECK_GRAY = '#3c4148';
const ORANGE = '#f97316';
const ORANGE_DEEP = '#d75e0a';

function makeWheel(r: number, w: number): { group: THREE.Group; spin: THREE.Group } {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), toonMat(TIRE_DARK));
  tire.rotation.z = Math.PI / 2;
  spin.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, w + 0.02, 10), toonMat(HUB_LIGHT));
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, r * 0.84, 0.03), toonMat('#8a9199'));
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = (i / 5) * Math.PI;
    spin.add(spoke);
  }
  return { group, spin };
}

function addLight(parent: THREE.Object3D, x: number, y: number, z: number, color: string, w = 0.10, h = 0.055): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, 0.03),
    new THREE.MeshBasicMaterial({ color })
  );
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/**
 * 浅青白「九号」风格电动踏板车（LED 环灯 + 后视镜 + 碟刹双轮 + 尾箱 + 绿牌框）。
 * 车头朝向局部 +Z。
 */
function buildNinebot(): BikeRig {
  const g = new THREE.Group();
  const body = toonMat(BODY_CYAN);
  const bodyDeep = toonMat(BODY_CYAN_DEEP);
  const dark = toonMat(DECK_GRAY);
  const black = toonMat('#20242a');

  // 踏板甲板
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 1.06), dark);
  deck.position.set(0, 0.30, -0.10);
  deck.castShadow = true;
  g.add(deck);
  // 电池仓侧板
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.5), body);
  sideL.position.set(-0.195, 0.36, -0.10);
  g.add(sideL);
  const sideR = sideL.clone();
  sideR.position.x = 0.195;
  g.add(sideR);

  // 前叉立管（略后倾）+ 车把
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0.30, 0.52);
  g.add(steerGroup);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.78, 8), bodyDeep);
  stem.position.y = 0.39;
  stem.rotation.x = -0.22;
  stem.castShadow = true;
  steerGroup.add(stem);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.62, 8), black);
  bar.position.y = 0.80;
  bar.rotation.z = Math.PI / 2;
  steerGroup.add(bar);
  // 圆形 LED 环灯（前照）
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.014, 8, 18),
    new THREE.MeshBasicMaterial({ color: '#7df3ff' })
  );
  ring.position.set(0, 0.80, 0.02);
  steerGroup.add(ring);
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: '#eafcff' }));
  headlight.position.set(0, 0.62, 0.03);
  steerGroup.add(headlight);
  // 后视镜
  [-1, 1].forEach((s) => {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), black);
    mir.position.set(s * 0.33, 0.86, 0.02);
    steerGroup.add(mir);
  });

  // 座椅柱 + 座垫
  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.30, 8), bodyDeep);
  seatPost.position.set(0, 0.60, -0.52);
  g.add(seatPost);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.07, 0.40), black);
  seat.position.set(0, 0.79, -0.52);
  seat.castShadow = true;
  g.add(seat);

  // 后尾箱
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.26, 0.34), bodyDeep);
  box.position.set(0, 0.72, -0.98);
  box.castShadow = true;
  g.add(box);

  // 绿牌框（本溪牌照）
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.02), toonMat('#0f766e'));
  plate.position.set(0, 0.47, -1.16);
  g.add(plate);

  // 前后轮（碟刹）
  const fw = makeWheel(0.17, 0.09);
  fw.group.position.set(0, 0.17, 0.52);
  g.add(fw.group);
  const rw = makeWheel(0.17, 0.09);
  rw.group.position.set(0, 0.17, -0.95);
  g.add(rw.group);

  // 尾灯
  addLight(g, 0, 0.42, -1.17, '#ff5a5a');

  return {
    type: 'ninebot',
    group: g,
    wheelFront: fw.spin,
    wheelRear: rw.spin,
    steerGroup,
    maxSpeedKmh: 42,
    accel: 6.5,
    brake: 15,
    drag: 0.55,
    wheelRadius: 0.17,
  };
}

/**
 * 橙色「鬼火」都市踏板车（大板车身 + 座桶 + 排气 + 后视镜 + 前叉）。
 * 车头朝向局部 +Z。
 */
function buildScooter(): BikeRig {
  const g = new THREE.Group();
  const paint = toonMat(ORANGE);
  const paintDeep = toonMat(ORANGE_DEEP);
  const black = toonMat('#20242a');
  const seatMat = toonMat('#2b2f36');
  const chrome = toonMat('#cbd5e1');

  // 主体车壳（流线大板）
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.34, 1.62), paint);
  shell.position.set(0, 0.47, -0.05);
  shell.castShadow = true;
  g.add(shell);
  // 车头前脸斜面
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.3), paintDeep);
  nose.position.set(0, 0.58, 0.78);
  nose.rotation.x = 0.5;
  nose.castShadow = true;
  g.add(nose);
  // 座桶 + 座垫
  const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.62), paintDeep);
  seatBase.position.set(0, 0.66, -0.30);
  g.add(seatBase);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.60), seatMat);
  seat.position.set(0, 0.76, -0.28);
  seat.castShadow = true;
  g.add(seat);
  // 脚踏板
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.44), black);
  foot.position.set(0, 0.26, 0.28);
  g.add(foot);

  // 车把 + 后视镜 + 大灯
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0.78, 0.78);
  g.add(steerGroup);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.58, 8), black);
  bar.rotation.z = Math.PI / 2;
  steerGroup.add(bar);
  [-1, 1].forEach((s) => {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.028, 0.055), chrome);
    mir.position.set(s * 0.32, 0.10, 0.02);
    steerGroup.add(mir);
  });
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.04), new THREE.MeshBasicMaterial({ color: '#fff2d9' }));
  headlight.position.set(0, 0.28, 0.22);
  g.add(headlight);

  // 排气筒
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 8), chrome);
  exhaust.position.set(0.19, 0.32, -0.92);
  exhaust.rotation.x = Math.PI / 2 - 0.16;
  g.add(exhaust);
  // 绿牌框
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.02), toonMat('#0f766e'));
  plate.position.set(0, 0.40, -0.88);
  plate.rotation.x = 0.1;
  g.add(plate);

  // 前后轮（大轮）
  const fw = makeWheel(0.23, 0.11);
  fw.group.position.set(0, 0.23, 0.78);
  g.add(fw.group);
  const rw = makeWheel(0.23, 0.11);
  rw.group.position.set(0, 0.23, -0.80);
  g.add(rw.group);

  // 尾灯
  addLight(g, 0, 0.60, -0.90, '#ff3b30', 0.14, 0.07);

  return {
    type: 'scooter',
    group: g,
    wheelFront: fw.spin,
    wheelRear: rw.spin,
    steerGroup,
    maxSpeedKmh: 58,
    accel: 8.5,
    brake: 18,
    drag: 0.5,
    wheelRadius: 0.23,
  };
}

/** 四轮小车车灯材质（与 glb 精模同名，controller 按名字找材质做发光动画） */
function carLightMat(name: string, color: string, emissive: string, intensity: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.35 });
  m.name = name;
  return m;
}

/**
 * 本溪「辽E」微型纯电小车 —— 程序化简模兜底（3.3 × 1.55 × 1.58m，奶白 + 薄荷青双色）。
 * 车头朝向局部 +Z；4 个车轮为独立 Group（原点在轮心），存入 rig.wheelNodes。
 */
function buildLiaoECar(): BikeRig {
  const g = new THREE.Group();
  const paint = toonMat('#f1f5f9');
  const accent = toonMat('#2dd4bf');
  const trim = toonMat('#20262e');
  const plateMat = toonMat('#1d4ed8');
  const tireMat = toonMat('#101216');
  const rimMat = toonMat('#dbe2ea');
  const glass = new THREE.MeshStandardMaterial({ color: '#0e1b26', roughness: 0.12, metalness: 0.5 });
  glass.name = 'car_glass';
  const headMat = carLightMat('car_headlight', '#fffbe8', '#fff6dc', 2.2);
  const tailMat = carLightMat('car_taillight', '#b91c1c', '#ff2a2a', 1.2);
  const turnLMat = carLightMat('car_turn_l', '#b45309', '#ff9a1f', 0.15);
  const turnRMat = carLightMat('car_turn_r', '#b45309', '#ff9a1f', 0.15);

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material
  ): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // 车身下半段（z 0.30..1.02）+ 座舱（1.02..1.58）
  addBox(g, 1.55, 0.72, 3.3, 0, 0.66, 0, paint);
  addBox(g, 1.42, 0.56, 1.9, 0, 1.3, -0.05, paint);
  addBox(g, 1.46, 0.07, 1.94, 0, 1.555, -0.05, accent);
  addBox(g, 1.18, 0.045, 0.14, 0, 1.5, -1.0, accent); // 小尾翼

  // 玻璃：前挡 / 后挡 / 两侧
  const ws = addBox(g, 1.26, 0.46, 0.03, 0, 1.31, 0.905, glass);
  ws.rotation.x = -0.3;
  const rw = addBox(g, 1.26, 0.44, 0.03, 0, 1.31, -1.005, glass);
  rw.rotation.x = 0.25;
  addBox(g, 0.03, 0.38, 1.5, 0.713, 1.31, -0.05, glass);
  addBox(g, 0.03, 0.38, 1.5, -0.713, 1.31, -0.05, glass);

  // 侧面薄荷青腰线 + 门把手 + 后视镜
  for (const s of [-1, 1]) {
    addBox(g, 0.02, 0.1, 2.4, s * 0.772, 0.62, 0, accent);
    addBox(g, 0.03, 0.032, 0.13, s * 0.778, 0.88, 0.05, trim);
    addBox(g, 0.03, 0.032, 0.13, s * 0.778, 0.88, -0.62, trim);
    addBox(g, 0.12, 0.08, 0.09, s * 0.845, 1.07, 0.72, accent);
  }

  // 前脸：圆形大灯 + 转向灯 + 深色保险杠 + 蓝牌（车头 +Z）
  for (const s of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), trim);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(s * 0.47, 0.74, 1.635);
    g.add(bezel);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 16), headMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(s * 0.47, 0.74, 1.655);
    g.add(lens);
  }
  addBox(g, 0.12, 0.075, 0.05, 0.62, 0.52, 1.63, turnLMat); // 左前（+X = 车左侧）
  addBox(g, 0.12, 0.075, 0.05, -0.62, 0.52, 1.63, turnRMat); // 右前
  addBox(g, 1.15, 0.13, 0.08, 0, 0.34, 1.6, trim);
  addBox(g, 0.44, 0.14, 0.03, 0, 0.47, 1.66, plateMat);

  // 车尾：尾灯 + 转向灯 + 深色保险杠 + 蓝牌
  addBox(g, 0.18, 0.17, 0.05, 0.58, 0.8, -1.63, tailMat);
  addBox(g, 0.18, 0.17, 0.05, -0.58, 0.8, -1.63, tailMat);
  addBox(g, 0.09, 0.09, 0.05, 0.66, 0.61, -1.62, turnLMat);
  addBox(g, 0.09, 0.09, 0.05, -0.66, 0.61, -1.62, turnRMat);
  addBox(g, 1.15, 0.11, 0.08, 0, 0.34, -1.6, trim);
  addBox(g, 0.44, 0.14, 0.03, 0, 0.56, -1.66, plateMat);

  // 4 个独立车轮（Group 原点在轮心，rotation.x 滚动 / 前轮 rotation.y 转向）
  const mkCarWheel = (name: string, x: number, z: number) => {
    const wg = new THREE.Group();
    wg.name = name;
    wg.position.set(x, 0.27, z);
    const spin = new THREE.Group();
    wg.add(spin);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.17, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spin.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    g.add(wg);
    return { wg, spin };
  };
  const wfl = mkCarWheel('wheel_fl', 0.705, 1.05);
  const wfr = mkCarWheel('wheel_fr', -0.705, 1.05);
  const wrl = mkCarWheel('wheel_rl', 0.705, -1.05);
  const wrr = mkCarWheel('wheel_rr', -0.705, -1.05);

  return {
    type: 'car',
    group: g,
    wheelFront: wfl.spin,
    wheelRear: wrl.spin,
    steerGroup: new THREE.Group(),
    maxSpeedKmh: 105,
    accel: 7.5,
    brake: 16,
    drag: 0.9,
    wheelRadius: 0.27,
    kind: 'car',
    maxSteer: 0.45,
    wheelNodes: { fl: wfl.wg, fr: wfr.wg, rl: wrl.wg, rr: wrr.wg },
    carLights: { car_headlight: headMat, car_taillight: tailMat, car_turn_l: turnLMat, car_turn_r: turnRMat },
  };
}

export function buildBikeModel(type: BikeType): BikeRig {
  const rig = type === 'ninebot' ? buildNinebot() : type === 'scooter' ? buildScooter() : buildLiaoECar();
  rig.group.name = `bike_${type}`;
  rig.group.traverse((o) => {
    o.frustumCulled = false;
  });
  return rig;
}
