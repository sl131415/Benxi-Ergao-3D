<div align="center">

<img src="./docs/images/app-icon.png" width="112" height="112" alt="Benxi-Ergao-3D Stylized Crest" />

# 本溪二高太子城 3D 开放世界（Benxi-Ergao-3D）

**A walkable, enterable, drivable, and playable 3D dual-district five-campus open world in the browser**

*1:1 East Main Gate · Enterable 1–5F Classrooms & Connected B2/B1 · 5,440 Real Overture Buildings + AWS DEM · 3 Vehicles · Anime Campus Combat 2.0 · 18-Point Teleport*

[![Version](https://img.shields.io/badge/Version-v1.0.0-7C3AED?style=flat-square&logo=github)](https://github.com/sl131415/Benxi-Ergao-3D/releases/tag/v1.0.0)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-06B6D4?style=flat-square&logo=githubpages&logoColor=white)](https://sl131415.github.io/Benxi-Ergao-3D/)
[![FPS](https://img.shields.io/badge/WebGL-73--84%20FPS-10B981?style=flat-square&logo=webgl&logoColor=white)](#performance--quality-presets)
[![Overture](https://img.shields.io/badge/Overture%20Maps-5%2C440%20Buildings-F59E0B?style=flat-square)](#key-features)
[![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/sl131415/Benxi-Ergao-3D/actions)
[![Pages](https://img.shields.io/github/actions/workflow/status/sl131415/Benxi-Ergao-3D/pages.yml?branch=main&style=flat-square&label=Pages)](https://github.com/sl131415/Benxi-Ergao-3D/actions/workflows/pages.yml)
[![License](https://img.shields.io/badge/License-MIT-34D399?style=flat-square)](LICENSE)
[![Author](https://img.shields.io/badge/Author-SLZ-1C1C1E?style=flat-square&logo=github&logoColor=white)](#author--contact)
[![Contact](https://img.shields.io/badge/Contact-3179382863%40qq.com-0A84FF?style=flat-square&logo=maildotru&logoColor=white)](mailto:3179382863@qq.com)

[**简体中文**](README.md) · [**English**](README_EN.md) · [**Live Demo**](https://sl131415.github.io/Benxi-Ergao-3D/) · [**Architecture**](docs/ARCHITECTURE.md) · [**Changelog**](docs/CHANGELOG.md) · [**Releases**](https://github.com/sl131415/Benxi-Ergao-3D/releases)

<br />

<img src="./docs/images/hero-banner.png" width="100%" alt="Benxi-Ergao-3D v1.0.0 Hero Banner" />

</div>

---

## Why This Project?

Most browser-based campus demos are hollow exterior boxes—**you cannot enter classrooms, drive out into a real city, or enjoy interactive gameplay**. **Benxi-Ergao-3D `v1.0.0`** connects **Mingshan District** (Benxi No. 2 High School · Taizicheng · Riverside · Dayu No. 1 High School) with **Pingshan Three-Campus District** (Benxi Senior High School · Experimental Middle School · Zhanwang School), built from **OSM + Overture Maps + AWS Terrarium DEM + Blender 4.2 + `@pixiv/three-vrm`**.

| Comparison | Typical Campus Web Demo | Closed Engine Build | **Benxi-Ergao-3D v1.0.0** |
| :--- | :---: | :---: | :---: |
| Deployment | ✅ Browser-based | ❌ Multi-GB download | ✅ **Zero-backend GitHub Pages / 1-command local run** |
| Coverage | Single simplified box | Single small scene | ✅ **2 districts · 5 campuses · 6×5.5 km valley · 2.69 km link road** |
| Interiors & underground | ❌ Solid blocks | ⚠️ Partial | ✅ **1–5F corridors/classrooms + B2 Canteen/Gym ↔ B1 Art Center** |
| City & elevation data | ❌ Flat fictional ground | ⚠️ Hand-made backdrop | ✅ **Real AWS DEM + 5,440 Overture buildings (1 DrawCall)** |
| Vehicles & travel | ❌ Walk only | ⚠️ Basic movement | ✅ **E-bike / scooter / mini EV + 18-point teleport (`M`)** |
| Combat & interactivity | ❌ None | ⚠️ Limited | ✅ **Anime Combat 2.0 + all peds & story NPCs react** |
| Performance & presets | Heavy / choppy | Needs dGPU | ✅ **6 real PointLights · 73–84 FPS · 3 quality tiers** |
| Open Source & Privacy | — | — | ✅ **MIT · Zero secrets · Zero private media committed** |

---

## Real-Time WebGL Gallery

> Every screenshot below is captured directly from this repository's live Three.js renderer (no concept art). Full-width showcases covering architecture, enterable classrooms, underground levels, real-DEM city views, and gameplay features:

### 1. Campus Architecture & 1:1 East Main Gate
![Campus Architecture & 1:1 East Main Gate](./docs/images/showcase-architecture.png)

### 2. Enterable Classrooms & B1/B2 Underground
![Enterable Classrooms & B1/B2 Underground](./docs/images/showcase-interiors.png)

### 3. Dual-District Real DEM & Benxi Open World
![Dual-District Real DEM & Benxi Open World](./docs/images/showcase-city.png)

### 4. Gameplay: Anime Combat 2.0, Vehicles & Street Life
![Gameplay: Anime Combat 2.0, Vehicles & Street Life](./docs/images/showcase-gameplay.png)

<details>
<summary>Expand 12 standalone 1280×720 screenshots</summary>

<br />

| Clear-Day Main Building · Enterable 1–5F | Rainy-Night Main Building · Glowing Glass Towers |
| :---: | :---: |
| ![Main Teaching Building](./docs/images/gallery/01_campus_day.jpg) | ![Rainy-Night Teaching Building](./docs/images/gallery/02_campus_rain.jpg) |
| **1:1 East Main Gate (Day)** | **1:1 East Main Gate (Rainy Night)** |
| ![East Main Gate Day](./docs/images/gallery/03_east_gate_day.jpg) | ![East Main Gate Rain](./docs/images/gallery/04_east_gate_rain.jpg) |
| **Class 13 Interior (Front View)** | **Class 13 Interior (Back · Lockers / Teacher)** |
| ![Class 13 Front](./docs/images/gallery/05_class13_front.jpg) | ![Class 13 Back](./docs/images/gallery/06_class13_back.jpg) |
| **B1 Art Center · Easels / Gallery / Piano** | **B2 Underground Indoor Basketball Arena** |
| ![B1 Art Center](./docs/images/gallery/07_b1_art_center.jpg) | ![B2 Basketball Arena](./docs/images/gallery/08_b2_gym.jpg) |
| **Pingshan 3-Campus · Real DEM Panorama** | **Golden Sunset · Maple Plaza & Monument** |
| ![Pingshan DEM Overview](./docs/images/gallery/09_pingshan_dem.jpg) | ![Maple Plaza Sunset](./docs/images/gallery/10_maple_plaza.jpg) |
| **Liao-E Mini EV · Yuxi Commercial Street** | **Anime Combat 2.0 · 6 Purple Lightning Pillars** |
| ![Liao-E Mini EV](./docs/images/gallery/11_liao_e_street.jpg) | ![Ultimate Lightning Pillars](./docs/images/gallery/12_combat_ult.jpg) |

</details>

---

## Key Features

1. **1:1 East Main Gate & Multi-Floor Seamless Campus**: Rebuilt from real photos at `u=125.8, v=67` with a true 14m wall opening, granite gate pillars, glowing red-gold couplet lightboxes, animated stainless folding gate, bollards, glass staircase tower, and rod-supported canopy. Walk freely across 1–5F classrooms and descend into the connected **B2 Canteen / Indoor Basketball Arena ↔ B1 Art Center** (`verify_paths.mjs` **5/5 PASS**).
2. **Dual-District Real GIS World**:
   - **Mingshan (`index.html`)**: 6 km × 5.5 km **AWS Terrarium 256×256 DEM**, carved Taizi River bed with scrolling normal-map water, masked Esri z17 satellite basemaps, **5,440 rendered Overture Maps buildings** (single DrawCall with day/night windows), and a **2,692m** link road across Yuxi Bridge to Dayu No. 1 High School.
   - **Pingshan Three-Campus (`pingshan.html`)**: Benxi Senior High School, Experimental Middle School, and Zhanwang School (13 buildings + 3 running tracks) sitting on real `pingshan_dem.json` elevation and a single-DrawCall `open_osm_pingshan.json` city context (`verify_pingshan.mjs` **16/16 PASS**).
3. **18-Point Unified Teleport (`M`)**: Tabbed modal covering Mingshan Campus (8), Taizicheng/Dayu (6), and Pingshan (4), clickable from the HUD button, `M`, or minimap, with smooth cross-district `?spawn=` transitions.
4. **Anime Campus Combat 2.0 (Non-Lethal Sparring)**: 4 articulated `buildAnimeCharacter()` opponents with skeletal animation, plus **33 InstancedMesh pedestrians and 6 story NPCs** who react, show dizzy stars, quip, and reset after 5 seconds without breaking quests. Features rapid flurry punches, guard-breaking slap, spinning kick, Rasengan/Chidori volley, 6-pillar purple lightning ultimate, dodge i-frames, block/parry, and default **Musou Mode** (infinite HP/stamina/rage, toggleable to Challenge Mode).
5. **3 Drivable Vehicles, Street Life & 9-Stage Quest Chain**: Cycle between Ninebot e-bike, orange scooter, and **Liao-E mini EV** (4-wheel steering/rolling, turn signals, brake lights, horn, engine audio). Includes animated street crowds, food stall buffs, 9 timed story stages, and full mobile touch controls (`verify_touch.mjs` **27/27 PASS**).
6. **WebGL Performance Engineering & 3 Quality Presets**: `lightPool.ts` cuts **104 permanent PointLights down to 6**, paired with single-pass depth `AnimeOutlinePass`, half-res Bloom, static batching, and a 110 shadow-caster cap—boosting performance from `71.2s / 18.1 FPS` to **`73–84 FPS` with 0 runtime errors**. Switch between `Low / Balanced / High` in the HUD (`localStorage` + `?quality=low|med|high`).
7. **Blender 4.2 `.glb`, VRoid `.vrm` & Optional AI NPCs**: Ships procedural landmarks/vehicles/stalls, hot-loads local `.vrm` avatars with SpringBone physics (seamless built-in fallback), and optionally connects to any OpenAI-compatible LLM locally.

---

## Performance & Quality Presets

| Metric | Before (v0.15.0) | **v1.0.0 Release** | Target |
| :--- | :---: | :---: | :--- |
| Physical `PointLight` count | 104 | **6** | ✅ ≤ 8 |
| `shadowCasters` | 948 | **110** | ✅ ≤ 120 |
| Steady-state average FPS | 18.1 | **73–84 FPS** | ✅ ≥ 55 |
| Combat added lights / textures | — | **0 / 0** | ✅ Pooled FX |
| Automated checks | — | **paths 5/5 · touch 27/27 · pingshan 16/16** | ✅ 0 errors |

| Preset | URL Param | DPR | Bloom | Grass | Recommended For |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Fast (`极速`) | `?quality=low` | `1.0` | Off | 50% | Integrated GPUs / older phones |
| Balanced (`均衡`, default) | `?quality=med` | `≤ 1.5` | Half-res | 75% | Everyday laptops & tablets |
| High (`轻原神`) | `?quality=high` | `≤ 2.0` | Full soft bloom | 100% | Discrete GPUs & crisp captures |

---

## Live Demo & Quick Start

- **Mingshan District**: `https://sl131415.github.io/Benxi-Ergao-3D/`
- **Pingshan Three-Campus**: `https://sl131415.github.io/Benxi-Ergao-3D/pingshan.html`

> *Enable **Settings → Pages → Source: GitHub Actions** once on GitHub; `.github/workflows/pages.yml` automatically deploys every push to `main`.*

```bash
git clone https://github.com/sl131415/Benxi-Ergao-3D.git
cd Benxi-Ergao-3D

npm ci
npm --prefix web ci

# Optional: configure an OpenAI-compatible API locally (100% playable without keys)
cp .env.example .env.local

npm run build
npm start
```

Open **`http://127.0.0.1:3880/`** in any modern WebGL2 browser.

---

## Controls

| Keys | Action |
| :--- | :--- |
| `W` `A` `S` `D` / `Shift` | Move & unlimited 3× sprint |
| `Space` | Jump / mid-air Wind Glider |
| `Q` / `F` / `H` | Summon & cycle 3 vehicles / mount-dismount / horn |
| `M` | Open **18-point Teleport Modal** (also clickable via HUD or minimap) |
| `V` / `U` / `E` | Cycle camera / toggle purple uniform / interact (NPCs, doors, basketball, stalls) |
| `J` or Left Click | Rapid punch combo (hold for flurry) |
| `K` or Right Short-Click | Guard-breaking slap (1.8s dizzy stars) |
| `1` / `2` / `3` | Spinning kick / Rasengan-Chidori volley / 6-pillar Purple Lightning Ultimate |
| `L` / `Alt` | Dodge (i-frames) / Block & perfect parry |

---

## Roadmap

- [x] **V0.1–V0.15**: Real OSM, AWS DEM, 5,440 Overture buildings, 1–5F interiors, B1/B2 underground loop, 3 vehicles, Dayu link road, mobile touch controls
- [x] **V0.16–V0.17**: LightPool (104→6), static batching, Pingshan 3-campus map, 1:1 East Main Gate, 18-point teleport, Combat 1.0
- [x] **V1.0.0 (Current ✅)**: Combat 2.0 (articulated fighters + all pedestrians/story NPCs react + 6 lightning pillars + Musou Mode), Pingshan real DEM & city context, 3 quality presets, flagship README & GitHub Pages workflow
- [ ] **V1.1.0 (Planned)**: Shared `PlayerController`, vehicles, combat, sky/post-fx in Pingshan District; close-range reference refinements across all campuses

---

## Credits & Disclaimer

- Geo data: [OpenStreetMap](https://www.openstreetmap.org/) contributors, [Overture Maps Foundation](https://overturemaps.org/), AWS Terrarium / Copernicus DEM, Esri World Imagery
- Stack: [Three.js](https://threejs.org/), [`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm), [Blender](https://www.blender.org/), [DuckDB](https://duckdb.org/), [Vite](https://vitejs.dev/)

This is an unofficial open-source educational and commemorative WebGL project and is not affiliated with any institution. The stylized prismatic 3D crest emblem shown on this page is an original non-commercial fan-art reinterpretation (with no official school lettering) and is not an official institutional emblem. All combat is non-lethal anime-style sparring.

## Author & Contact

- **Author**: **SLZ**
- **Email**: `3179382863@qq.com`
- **License**: [MIT License](LICENSE)
