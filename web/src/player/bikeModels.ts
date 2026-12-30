import * as THREE from 'three';
import { toonMat } from '../render/toonMaterials';

export type BikeType = 'ninebot' | 'scooter';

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

export function buildBikeModel(type: BikeType): BikeRig {
  const rig = type === 'ninebot' ? buildNinebot() : buildScooter();
  rig.group.name = `bike_${type}`;
  rig.group.traverse((o) => {
    o.frustumCulled = false;
  });
  return rig;
}
