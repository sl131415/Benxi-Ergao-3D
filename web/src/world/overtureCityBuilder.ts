import * as THREE from 'three';

export interface OvertureBuildingPayload {
  count: number;
  source?: string;
  buildings: Array<[number, string, number[]]>; // [heightM, classChar, [x0,z0,x1,z1,...]]
}

/**
 * Renders THOUSANDS of real Overture Maps building footprints across Benxi Mingshan & Pingshan
 * in ONLY 1 DrawCall using merged indexed BufferGeometry with per-vertex colors!
 */
export function buildOvertureCity(
  scene: THREE.Scene,
  payload: OvertureBuildingPayload,
  getHeight: (x: number, z: number) => number,
  nightCallbacks: Array<(isNight: boolean, isRainy: boolean) => void>
) {
  if (!payload?.buildings?.length) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cWallTmp = new THREE.Color();
  const cRoofTmp = new THREE.Color();

  // Soft anime-friendly architectural palette for Benxi city skyline
  const wallPalette = ['#e7dfd3', '#d8d4cc', '#cfd6dc', '#e2d7c8', '#cbd5e1'];
  const roofPalette = ['#b8664e', '#8b95a3', '#a65a44', '#7b8794', '#c27153'];

  let vOffset = 0;

  for (let bi = 0; bi < payload.buildings.length; bi++) {
    const [rawH, cls, flat] = payload.buildings[bi];
    const n = Math.floor(flat.length / 2);
    if (n < 3) continue;

    // Centroid for ground elevation anchor
    let cx = 0;
    let cz = 0;
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < n; i++) {
      const px = flat[i * 2];
      const pz = flat[i * 2 + 1];
      cx += px;
      cz += pz;
      contour.push(new THREE.Vector2(px, pz));
    }
    cx /= n;
    cz /= n;

    // Clamp to macro map radius
    if (Math.hypot(cx, cz) > 3400) continue;

    const baseY = getHeight(cx, cz) - 0.5;
    const h = Math.max(4.0, Math.min(130, rawH || 14));
    const topY = baseY + h;
    let perimeterUv = 0;

    // Subtle color variation based on height & class
    const pIdx = bi % wallPalette.length;
    cWallTmp.set(h > 36 ? '#cbd5e1' : wallPalette[pIdx]);
    if (cls === 'c' || cls === 'p') cRoofTmp.set('#64748b');
    else cRoofTmp.set(h > 36 ? '#7f544a' : roofPalette[pIdx]);

    // 1. Extruded side walls with simple directional fake-shading in vertex color for crisp form!
    for (let i = 0; i < n; i++) {
      const a = contour[i];
      const b = contour[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const len = Math.hypot(dx, dz);
      if (len < 0.25) continue;
      const nx = -dz / len;
      const nz = dx / len;
      // Soft gradient: bottom slightly darker (AO grounding), top brighter
      const sunMul = 0.78 + 0.22 * Math.max(0, nx * 0.6 + nz * 0.5 + 0.35);

      const br = cWallTmp.r * sunMul * 0.74;
      const bg = cWallTmp.g * sunMul * 0.74;
      const bb = cWallTmp.b * sunMul * 0.74;
      const tr = cWallTmp.r * sunMul;
      const tg = cWallTmp.g * sunMul;
      const tb = cWallTmp.b * sunMul;

      positions.push(
        a.x, baseY, a.y,
        b.x, baseY, b.y,
        b.x, topY, b.y,
        a.x, topY, a.y
      );
      normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
      colors.push(br, bg, bb, br, bg, bb, tr, tg, tb, tr, tg, tb);
      // 夜窗贴图 UV：u=沿墙米数/3.2（每 3.2m 一扇窗），v=层高 2.6m 一行
      const wallLenUv = (perimeterUv + len) / 3.2;
      const u0 = perimeterUv / 3.2;
      const v0 = 0;
      const v1 = Math.max(0.6, Math.min(4, h / 2.6));
      uvs.push(u0, v0, wallLenUv, v0, wallLenUv, v1, u0, v1);
      perimeterUv += len;

      indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
      vOffset += 4;
    }

    // 2. Triangulated flat roof cap
    try {
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      if (tris.length > 0) {
        const roofBase = vOffset;
        for (let i = 0; i < n; i++) {
          positions.push(contour[i].x, topY, contour[i].y);
          normals.push(0, 1, 0);
          colors.push(cRoofTmp.r, cRoofTmp.g, cRoofTmp.b);
          uvs.push(0, 0);
        }
        for (let t = 0; t < tris.length; t++) {
          const [i0, i1, i2] = tris[t];
          indices.push(roofBase + i0, roofBase + i2, roofBase + i1);
        }
        vOffset += n;
      }
    } catch {
      // skip degenerate polygon roof
    }
  }

  if (positions.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // 夜间亮窗贴图：确定性窗格（暖黄/冷蓝随机亮灯），墙面 UV 平铺
  const winTex = createNightWindowTexture();
  // v0.15 白天窗格：同一个 merge geometry / 同一个材质，仅多一张 map（零额外 draw call）。
  // 墙面 UV 已按 3.2m×2.6m 一窗排好；屋顶顶点 UV=(0,0) 正好落在贴图墙色留白处，不会染窗格。
  const dayWinTex = createDayWindowTexture();

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: dayWinTex,
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
    emissiveMap: winTex,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'overture_benxi_buildings';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);

  nightCallbacks.push((isNight, isRainy) => {
    if (isRainy) {
      mat.color.set('#556070');
      mat.emissive.set('#d9b26a');
      mat.emissiveIntensity = 0.30;
    } else if (isNight) {
      mat.color.set('#64748b');
      mat.emissive.set('#ffd9a0');
      mat.emissiveIntensity = 0.62;
    } else {
      mat.color.set('#f8fafc');
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
    }
  });

  return { mesh, count: payload.buildings.length };
}

/** 白天建筑立面：16 列 × 8 行蓝灰玻璃窗格 + 浅色窗台/竖梃，与夜间 emissiveMap 对齐平铺 */
function createDayWindowTexture(): THREE.CanvasTexture {
  const cw = 512;
  const ch = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  // 墙底色近白，由 vertexColors 的暖米/灰蓝调子乘出立面颜色
  ctx.fillStyle = '#f4f5f6';
  ctx.fillRect(0, 0, cw, ch);
  const cols = 16;
  const rows = 8;
  const cwpx = cw / cols;
  const chpx = ch / rows;
  const glass = ['#24394d', '#2c475e', '#1e3144', '#36536a'];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // 每层一条浅色楼板线/窗台
      ctx.fillStyle = '#d9dde1';
      ctx.fillRect(c * cwpx, r * chpx + chpx - 5, cwpx, 3);
      // 玻璃：上浅下深的天空反光渐变
      const hash = Math.sin(r * 17.13 + c * 51.77) * 23841.134;
      const hf = hash - Math.floor(hash);
      const x = c * cwpx + 4.5;
      const y = r * chpx + 5.5;
      const w = cwpx - 9;
      const h = chpx - 11;
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#8fb1c9');
      g.addColorStop(0.35, glass[Math.floor(hf * glass.length)]);
      g.addColorStop(1, '#172838');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      // 竖梃 + 横梃
      ctx.fillStyle = 'rgba(232,238,242,0.75)';
      ctx.fillRect(c * cwpx + cwpx / 2 - 1.2, y, 2.4, h);
      ctx.fillRect(x, y + h * 0.45, w, 1.6);
      // 极少数窗拉着暖色窗帘
      if (hf > 0.86) {
        ctx.fillStyle = 'rgba(226,196,150,0.55)';
        ctx.fillRect(x + w * 0.55, y + 2, w * 0.4, h - 4);
      }
      // 玻璃四角高光
      ctx.strokeStyle = 'rgba(10,18,26,0.35)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** 5126 栋城景夜间亮窗贴图（8 行 × 16 列窗格，约 1/4 随机亮灯） */
function createNightWindowTexture(): THREE.CanvasTexture {
  const cw = 512;
  const ch = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101218';
  ctx.fillRect(0, 0, cw, ch);
  const cols = 16;
  const rows = 8;
  const cwpx = cw / cols;
  const chpx = ch / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
      const hf = hash - Math.floor(hash);
      if (hf < 0.24) {
        ctx.fillStyle = hf < 0.08 ? '#ffe3a0' : hf < 0.16 ? '#cfe8ff' : '#ffd9a0';
      } else {
        ctx.fillStyle = '#151a22';
      }
      ctx.fillRect(c * cwpx + 3, r * chpx + 3, cwpx - 6, chpx - 6);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
