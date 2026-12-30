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
  geo.setIndex(indices);

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'overture_benxi_buildings';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);

  nightCallbacks.push((isNight, isRainy) => {
    if (isRainy) {
      mat.color.set('#556070');
      mat.emissive.set('#2c2419');
      mat.emissiveIntensity = 0.25;
    } else if (isNight) {
      mat.color.set('#64748b');
      mat.emissive.set('#382d1b');
      mat.emissiveIntensity = 0.35;
    } else {
      mat.color.set('#f8fafc');
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
    }
  });

  return { mesh, count: payload.buildings.length };
}
