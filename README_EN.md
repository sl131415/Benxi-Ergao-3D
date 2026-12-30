<div align="center">

<img src="docs/images/app-icon.png" width="112" height="112" alt="Benxi-Ergao-3D Icon" />

# 本溪二高太子城 3D 开放世界（Benxi-Ergao-3D）

**A walkable, enterable, flyable 3D high school campus & 6 km × 5.5 km real-data city roaming experience in the browser**

*Enterable 1–5F Classrooms · Connected B2 Canteen ↔ B1 Art Center · 5,126 Real Overture Maps Buildings · VRoid `.vrm` Avatars · Blender 4.2 Landmarks · Stylized Outline & Cloud Sea*

[![Version](https://img.shields.io/badge/Version-v0.6.0-06B6D4?style=flat-square&logo=github)](https://github.com/sl131415/Benxi-Ergao-3D/releases/tag/v0.6.0)
[![Author](https://img.shields.io/badge/Author-SLZ-1C1C1E?style=flat-square&logo=github&logoColor=white)](#author--contact)
[![Contact](https://img.shields.io/badge/Contact-3179382863%40qq.com-0A84FF?style=flat-square&logo=maildotru&logoColor=white)](mailto:3179382863@qq.com)
[![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Overture](https://img.shields.io/badge/Overture%20Maps-5%2C126%20Buildings-F59E0B?style=flat-square)](#key-features)
[![CI](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/sl131415/Benxi-Ergao-3D/actions)
[![License](https://img.shields.io/badge/License-MIT-34D399?style=flat-square)](LICENSE)

[**简体中文**](README.md) · [**English**](README_EN.md) · [**Architecture**](docs/ARCHITECTURE.md) · [**Changelog**](docs/CHANGELOG.md) · [**Releases**](https://github.com/sl131415/Benxi-Ergao-3D/releases)

<br />

<img src="docs/images/hero-banner.png" width="100%" alt="Benxi-Ergao-3D Hero Banner" />

</div>

---

## Why This Project?

Most browser-based campus demos are just hollow exterior boxes—**you cannot enter classrooms, walk underground, or step outside into a real city**. **Benxi-Ergao-3D** combines **OpenStreetMap + Overture Maps + Copernicus DEM + Blender 4.2 + `@pixiv/three-vrm`** into an interactive WebGL open world anchored at Benxi No. 2 High School (Taizicheng Campus).

| Comparison | Typical Campus Web Demo | Closed Engine Build | **Benxi-Ergao-3D (SLZ)** |
| :--- | :---: | :---: | :---: |
| Setup | ✅ Runs in browser | ❌ Multi-GB download | ✅ **Zero-heavy-client WebGL 60 FPS** |
| Enterable 1–5F interiors | ❌ Solid blocks | ⚠️ Partial | ✅ **Full corridors, classrooms, blackboards & desks** |
| Underground levels | ❌ None | ❌ Rare | ✅ **4-layer ground cutouts: B2 Canteen ↔ B1 Art Center** |
| Outside city scale | ❌ Invisible walls | ⚠️ Fictional streets | ✅ **Open dual gates + 6×5.5 km terrain + 5,126 Overture buildings** |
| Character system | Simple capsule | Fixed mesh | ✅ **VRoid `.vrm` SpringBone + built-in anime fallback** |
| AI NPC dialogue | ❌ Static signboards | ❌ Hardcoded lines | ✅ **Optional OpenAI-compatible reasoning LLM (works offline without keys)** |
| Open Source & Privacy | — | — | ✅ **MIT · Zero secrets · Zero personal media committed** |

---

## Real-Time WebGL Gallery

> Every screenshot below is captured directly from this repository's live Three.js renderer.

<div align="center">
<img src="docs/images/scenes-showcase.png" width="100%" alt="Benxi-Ergao-3D Screenshot Gallery" />
</div>

---

## Key Features

1. **Multi-Floor Seamless Campus**: Walk through 1–5F corridors and classrooms, descend into the **B2 Student Canteen** and **B1 Art Center** connected by interior stairs (verified **5/5 PASS** by `pipeline/verify_paths.mjs`), and exit through open south/east gates onto real streets and neighborhood plazas.
2. **Real-Data City Scale (6 km × 5.5 km)**: Built from OSM roads/waterways/railways, Copernicus DEM elevation (102 m – 460 m), and **5,126 real building footprints/heights** queried directly from **Overture Maps** GeoParquet via DuckDB (single-DrawCall merged mesh).
3. **Stylized Anime Atmosphere**: Soft 1px `AnimeOutlinePass` contours, tuned `UnrealBloomPass`, **3-layer FBM animated cloud sea + 36 fluffy cloud clusters**, 2,600-instance wind-swaying grass, and instant day / rainy-night weather switching.
4. **Blender 4.2 Procedural Landmarks**: Ships 3 original `.glb` models generated headlessly by `pipeline/blender_build_landmarks.py` (crimson maple monument, emblem arch, and Taizi River cable-stayed bridge).
5. **VRoid `.vrm` Avatars with Zero-Config Fallback**: Powered by `@pixiv/three-vrm` (hair physics, blinking, idle/run/jump/glider poses, and in-browser local `.vrm` hot-loading). Automatically falls back to the built-in procedural anime character (`animeCharacter.ts`) when no `.vrm` files are present.
6. **Optional OpenAI-Compatible AI NPCs**: 6 campus characters with memory pinboards; configure any OpenAI-compatible API via `.env.local` (see `.env.example`), or explore 100% locally with zero API key.

---

## Quick Start

```bash
git clone https://github.com/sl131415/Benxi-Ergao-3D.git
cd Benxi-Ergao-3D

npm ci
npm --prefix web ci

# Optional: configure an OpenAI-compatible API for live AI NPC chat
cp .env.example .env.local

npm run build
npm start
```

Open **`http://127.0.0.1:3880/`** in any modern WebGL2 browser.

### Scripts

- `npm run dev:web` — Vite frontend dev server
- `npm run build` — `tsc --noEmit` + production `vite build`
- `npm start` — Express server on port `3880`
- `npm run check:public` — Public-release safety scan (blocks keys, private paths, and oversized assets)
- `npm run gis` / `npm run overture` — Refresh OSM / Overture Maps datasets

---

## Controls

| Key | Action |
| :--- | :--- |
| `W` `A` `S` `D` | Move across grounds, stairs, classrooms, and underground levels |
| `Shift` | Sprint |
| `Space` | Jump / press again mid-air to glide |
| `Mouse Drag` / `Wheel` | Orbit camera / zoom |
| `F` | Toggle free aerial flight |
| `E` | Interact (NPC chat, doors, seating, memory pins) |

---

## Roadmap

- [x] **V0.1–V0.3**: OSM campus parcel, 6×5.5 km terrain, 1–5F interiors, bloom & wind grass
- [x] **V0.5**: Ground cutouts connecting B2 Canteen ↔ B1 Art Center, open gates & neighborhood (`5/5` path verification PASS)
- [x] **V0.6 (Current)**: 5,126 Overture Maps buildings, VRoid `.vrm` support with fallback, 3 Blender 4.2 `.glb` landmarks, outline pass & cloud sea
- [ ] **V0.7**: Authentic campus uniform color-blocking & texture overlay
- [ ] **V0.8**: E-bike riding (`Q` summon / `F` mount / `KM/H` HUD), rotating circular minimap & quest tracker
- [ ] **V0.9**: Ambient AI street traffic, glowing city windows shader & expanded Blender `.glb` prop library

---

## Credits & Disclaimer

- Geo data: [OpenStreetMap](https://www.openstreetmap.org/) contributors, [Overture Maps Foundation](https://overturemaps.org/), Copernicus DEM
- Stack: [Three.js](https://threejs.org/), [`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm), [Blender](https://www.blender.org/), [DuckDB](https://duckdb.org/), [Vite](https://vitejs.dev/)

This is an unofficial open-source educational and commemorative WebGL project and is not affiliated with any institution. The stylized prismatic 3D crest emblem shown on this page is an original non-commercial fan-art reinterpretation (with no official school lettering) and is not an official institutional emblem.

## Author & Contact

- **Author**: **SLZ**
- **Email**: `3179382863@qq.com`
- **License**: [MIT License](LICENSE)
