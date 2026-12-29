export interface Vec2 {
  x: number;
  z: number;
}

export interface ChunkData {
  chunkKey: string;
  district: string;
  origin: {
    lat: number;
    lon: number;
    metersPerDegLat: number;
    metersPerDegLon: number;
  };
  bbox: { south: number; west: number; north: number; east: number };
  source: string;
  campusBoundary: {
    osmId: string;
    name: string;
    points: Vec2[];
    bounds: {
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      widthM: number;
      depthM: number;
      centerX: number;
      centerZ: number;
    };
  };
  roads: Array<{ id: number; name: string; highway: string; oneway: boolean; points: Vec2[] }>;
  railways: Array<{ id: number; name: string; railway: string; points: Vec2[] }>;
  waterways: Array<{ id: number; name: string; kind: string; points: Vec2[] }>;
  landuse: Array<{ id: number; name: string; landuse: string; points: Vec2[] }>;
  osmBuildings: Array<{ id: number; name: string; building: string; levels: number; points: Vec2[] }>;
  elevation: {
    source: string;
    size: number;
    bbox: { south: number; west: number; north: number; east: number };
    baseElevationM: number;
    values: number[][];
  };
}

export interface SatelliteMeta {
  source: string;
  zoom: number;
  pixelSize: number;
  imageUrl: string;
  boundsLatLon: { north: number; south: number; west: number; east: number };
  boundsENU: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    widthM: number;
    depthM: number;
    centerX: number;
    centerZ: number;
  };
}

export interface WingSpec {
  id: string;
  name: string;
  u: number;
  v: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  hasInterior?: boolean;
  tower: {
    u: number;
    v: number;
    width: number;
    depth: number;
    extraHeight: number;
    slopeDir: number;
  };
}

export interface SurroundingTowerSpec {
  u: number;
  v: number;
  w: number;
  d: number;
  floors: number;
  hasSpire?: boolean;
  hasGreenLift?: boolean;
}

export interface NpcSpec {
  id: string;
  name: string;
  role: string;
  u: number;
  v: number;
  y?: number;
  isFemale?: boolean;
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  greeting: string;
}

export interface SpawnPoint {
  id: string;
  label: string;
  u: number;
  v: number;
  yaw?: number;
  aerial?: boolean;
}

export interface ParcelData {
  id: string;
  version: string;
  name: string;
  district: string;
  note: string;
  frame: {
    originX: number;
    originZ: number;
    rotationY: number;
    widthU: number;
    depthV: number;
  };
  gate: {
    u: number;
    v: number;
    width: number;
    depth: number;
    signText: string;
    subText: string;
  };
  eastGate?: {
    u: number;
    v: number;
    width: number;
    signText: string;
    subText: string;
  };
  sports: {
    track: {
      u: number;
      v: number;
      length: number;
      width: number;
      lanes: number;
      courtCols: number;
      courtRows: number;
    };
    flagpole: { u: number; v: number };
    bleachers: { u: number; v: number; length: number; depth: number };
  };
  eComplex: {
    wallBrickColor: string;
    wallTopWhiteColor: string;
    beltWhiteColor: string;
    roofColor: string;
    towerGlassColor: string;
    spine: { u: number; v: number; width: number; depth: number; floors: number; floorHeight: number };
    wings: WingSpec[];
    curvedWing: {
      name: string;
      u: number;
      v: number;
      width: number;
      depth: number;
      rotundaU: number;
      rotundaV: number;
      rotundaRadius: number;
      floors: number;
      floorHeight: number;
      slogans: string[];
    };
    atrium: {
      name: string;
      u: number;
      v: number;
      width: number;
      depth: number;
      floors: number;
      floorHeight: number;
      bannerText: string;
    };
  };
  guardHouse: { u: number; v: number; width: number; depth: number };
  surroundingTowers: SurroundingTowerSpec[];
  commercialStrip: { u: number; v: number; width: number; length: number; floors: number; shopSign: string };
  spawnPoints: SpawnPoint[];
  npcs: NpcSpec[];
  trees: Array<[number, number]>;
  lamps: Array<[number, number]>;
}

export interface MemoryItem {
  id: string;
  landmarkId?: string | null;
  title: string;
  author: string;
  text: string;
  u?: number;
  v?: number;
  x?: number;
  z?: number;
  createdAt: string;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface CampusFrame {
  originX: number;
  originZ: number;
  rotationY: number;
}

export function localToWorld(u: number, v: number, frame: CampusFrame): { x: number; z: number } {
  const c = Math.cos(frame.rotationY);
  const s = Math.sin(frame.rotationY);
  return {
    x: frame.originX + u * c + v * s,
    z: frame.originZ - u * s + v * c,
  };
}

export function worldToLocal(x: number, z: number, frame: CampusFrame): { u: number; v: number } {
  const dx = x - frame.originX;
  const dz = z - frame.originZ;
  const c = Math.cos(frame.rotationY);
  const s = Math.sin(frame.rotationY);
  return {
    u: dx * c - dz * s,
    v: dx * s + dz * c,
  };
}
