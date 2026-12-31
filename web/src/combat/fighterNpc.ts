import * as THREE from 'three';
import { localToWorld, type CampusFrame } from '../types';
import { toonMat } from '../render/toonMaterials';
import { buildAnimeCharacter, type AnimeCharRig } from '../player/animeCharacter';

export type FighterKind = 'spirit' | 'sanda' | 'coach' | 'master';
export type FighterState = 'idle' | 'alert' | 'windup' | 'strike' | 'stun' | 'down';
export interface Fighter { id: FighterKind; name: string; kind: FighterKind; mesh: THREE.Object3D; rig: AnimeCharRig; x: number; z: number; y: number; homeX: number; homeZ: number; facing: number; hp: number; maxHp: number; state: FighterState; timer: number; cooldown: number; stars: number; block: boolean; hits: number; provoked: boolean; label: HTMLDivElement; }

/** 4 类零血腥动漫切磋 NPC：5 态 AI（待机挑衅→警戒逼近→0.35s 红光蓄力→出招→硬直/冒星倒地 5s 复位） */
export class FighterNpc {
  public fighters: Fighter[] = [];
  private overlay: HTMLDivElement;
  constructor(scene: THREE.Scene, frame: CampusFrame, getHeight: (x: number, z: number) => number, private onStrike: (f: Fighter) => void, private onTalk: () => void) {
    this.overlay = document.createElement('div'); this.overlay.className = 'cb-fighter-labels'; document.body.appendChild(this.overlay);
    const defs: Array<{ id: FighterKind; name: string; u: number; v: number; hp: number; color: string; scale: number }> = [
      { id: 'spirit', name: '鬼火精神小伙', u: 155.2, v: 105.0, hp: 90, color: '#f97316', scale: 1.0 },
      { id: 'sanda', name: '散打社切磋学长', u: 54.0, v: 63.0, hp: 120, color: '#3b82f6', scale: 1.04 },
      { id: 'coach', name: '体育课搏击教练（切磋模式）', u: 61.0, v: 76.5, hp: 170, color: '#e11d48', scale: 1.16 },
      { id: 'master', name: '太极扫地僧老大爷', u: 186.0, v: 70.0, hp: 150, color: '#16a34a', scale: .9 },
    ];
    defs.forEach((d) => {
      const p = localToWorld(d.u, d.v, frame); const y = Math.max(.2, getHeight(p.x, p.z));
      // v1.0.0-rc1：彻底删除 CapsuleGeometry 药丸——复用 buildAnimeCharacter 真多关节人形（头/脸/发/躯干/双臂大小臂/双腿大小腿/鞋）
      const look = d.id === 'spirit' ? { hairColor: '#facc15', jacketColor: '#18181b', shirtColor: '#fb923c', pantsColor: '#111827', accentColor: '#f97316', eyeColor: '#f97316' } : d.id === 'sanda' ? { hairColor: '#0f172a', jacketColor: '#2563eb', shirtColor: '#f8fafc', pantsColor: '#e2e8f0', accentColor: '#ef4444', eyeColor: '#1d4ed8' } : d.id === 'coach' ? { hairColor: '#111827', jacketColor: '#dc2626', shirtColor: '#fee2e2', pantsColor: '#1f2937', accentColor: '#fbbf24', eyeColor: '#b91c1c' } : { hairColor: '#e5e7eb', jacketColor: '#d1fae5', shirtColor: '#f8fafc', pantsColor: '#475569', accentColor: '#99f6e4', eyeColor: '#0f766e', isFemaleHair: true, hairStyle: 'ponytail' as const };
      const rig = buildAnimeCharacter({ ...look, hasBag: false, outline: true, scale: d.scale, uniformStyle: null }); const mesh = rig.root;
      mesh.position.set(p.x, y, p.z); mesh.name = `fighter_${d.id}`; scene.add(mesh);
      if (d.id === 'sanda') { for (const arm of [rig.forearmL, rig.forearmR]) { const glove = new THREE.Mesh(new THREE.SphereGeometry(.095, 8, 6), toonMat('#ef4444')); glove.position.y = -.28; arm.add(glove); } }
      if (d.id === 'coach') { for (const arm of [rig.forearmL, rig.forearmR]) { const guard = new THREE.Mesh(new THREE.CylinderGeometry(.09, .1, .2, 8), toonMat('#1f2937')); guard.position.y = -.18; arm.add(guard); } }
      if (d.id === 'master') { const beard = new THREE.Mesh(new THREE.ConeGeometry(.105, .3, 8), toonMat('#f1f5f9')); beard.position.set(0, -.28, .1); beard.rotation.x = Math.PI; rig.headGroup.add(beard); }
      const label = document.createElement('div'); label.className = 'cb-fighter-tag'; this.overlay.appendChild(label);
      this.fighters.push({ id: d.id, name: d.name, kind: d.id, mesh, rig, x: p.x, z: p.z, y, homeX: p.x, homeZ: p.z, facing: 0, hp: d.hp, maxHp: d.hp, state: 'idle', timer: 0, cooldown: 1 + Math.random() * 2, stars: 0, block: d.id === 'coach', hits: 0, provoked: false, label });
    });
  }
  public resetAll(): void { this.fighters.forEach((f) => { f.hp = f.maxHp; f.state = 'idle'; f.stars = 0; f.timer = 0; f.x = f.homeX; f.z = f.homeZ; f.provoked = false; f.mesh.position.set(f.x, f.y, f.z); }); }
  public setVisible(v: boolean): void { this.overlay.style.display = v ? '' : 'none'; }
  public hit(f: Fighter, dmg: number, knock: number, stun: number, dirX: number, dirZ: number, breakBlock = false, isBlocked?: (x: number, z: number) => boolean): void {
    if (f.state === 'down' && f.timer > 3.4) { /* still can juggle? no */ }
    f.provoked = true; f.hp = Math.max(0, f.hp - (f.block && !breakBlock ? dmg * .3 : dmg)); f.hits++;
    if (f.kind === 'master' && !breakBlock && Math.random() < .32) { f.state = 'idle'; f.timer = .12; return; }
    f.stars = Math.max(f.stars, stun); f.timer = Math.max(f.timer, 0); if (f.hp <= 0 || breakBlock || stun > .6) { f.state = f.hp <= 0 ? 'down' : 'stun'; if (f.state === 'stun') f.timer = Math.max(f.timer, stun); }
    const len = Math.hypot(dirX, dirZ) || 1; const nx = f.x + dirX / len * knock, nz = f.z + dirZ / len * knock;
    if (f.kind === 'master' && !breakBlock) { /* agile master slides less */ } else if (!isBlocked || !isBlocked(nx, nz)) { f.x = nx; f.z = nz; }
    f.mesh.position.x = f.x; f.mesh.position.z = f.z;
  }
  public update(dt: number, player: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    for (const f of this.fighters) {
      const dx = player.x - f.x, dz = player.z - f.z, dist = Math.hypot(dx, dz);
      if (f.state === 'down') { f.timer += dt; f.mesh.rotation.z += dt * 2.2; f.mesh.position.y = f.y + .45; if (f.timer >= 5) { f.hp = f.maxHp; f.state = 'idle'; f.timer = 0; f.stars = 0; f.x = f.homeX; f.z = f.homeZ; f.provoked = false; f.mesh.position.set(f.x, f.y, f.z); f.mesh.rotation.set(0, 0, 0); } }
      else if (f.state === 'stun') { f.timer -= dt; f.stars = Math.max(f.stars, f.timer > 0 ? f.timer : 0); f.mesh.rotation.y += dt * 7; if (f.timer <= 0) { f.state = 'idle'; f.timer = 0; f.stars = 0; } }
      else if (f.state === 'windup') { f.timer -= dt; if (f.timer <= 0) { f.state = 'strike'; f.timer = .22; this.onStrike(f); } }
      else if (f.state === 'strike') { f.timer -= dt; if (f.timer <= 0) { f.state = 'idle'; f.cooldown = f.kind === 'spirit' ? 1.2 : f.kind === 'master' ? .8 : 1.6; } }
      else {
        f.cooldown -= dt;
        if (f.provoked && dist < 14) { f.state = 'alert'; f.facing = Math.atan2(dx, dz); f.mesh.rotation.y = f.facing; } else { f.state = 'idle'; if (Math.random() < dt * .25) this.onTalk(); }
        const range = f.kind === 'master' ? 9.2 : 1.55;
        if (f.state === 'alert') { if (dist > range && dist < 14) { const sp = f.kind === 'master' ? 1.5 : f.kind === 'coach' ? 2.0 : 2.3; const nx = f.x + dx / dist * sp * dt, nz = f.z + dz / dist * sp * dt; f.x = nx; f.z = nz; f.mesh.position.x = nx; f.mesh.position.z = nz; } if (dist <= range && f.cooldown <= 0) { f.state = 'windup'; f.timer = .35; } }
      }
      // label projection
      const p = new THREE.Vector3(f.x, f.mesh.position.y + 1.05, f.z).project(camera); const sx = (p.x * .5 + .5) * innerWidth, sy = (-p.y * .5 + .5) * innerHeight; const vis = p.z < 1 && sx > -80 && sx < innerWidth + 80 && sy > 0 && sy < innerHeight;
      f.label.style.display = vis ? 'block' : 'none'; f.label.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-100%)`;
      f.label.innerHTML = `<b>${f.name}</b><span class="cb-hp"><i style="width:${Math.max(0, f.hp / f.maxHp * 100)}%"></i></span><em class="cb-st">${f.state === 'windup' ? '⚠ 红光蓄力 0.35s' : f.state === 'stun' ? '💫 眩晕 ' + f.stars.toFixed(1) + 's' : f.state === 'down' ? '🏳️ 认输拍土 ' + Math.max(0, 5 - f.timer).toFixed(1) + 's' : f.block ? '🛡 可格挡 · 切磋模式' : '警戒'}</em>`;
    }
  }
}
