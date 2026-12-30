import type { ChunkData } from '../types';
import { asset } from '../assetPath';

export interface GeoOrigin {
  lat: number;
  lon: number;
  metersPerDegLat: number;
  metersPerDegLon: number;
}

export class GeoProjection {
  constructor(public origin: GeoOrigin) {}

  enuToLatLon(x: number, z: number): { lat: number; lon: number } {
    return {
      lat: this.origin.lat - z / this.origin.metersPerDegLat,
      lon: this.origin.lon + x / this.origin.metersPerDegLon,
    };
  }

  latLonToENU(lat: number, lon: number): { x: number; z: number } {
    return {
      x: (lon - this.origin.lon) * this.origin.metersPerDegLon,
      z: -(lat - this.origin.lat) * this.origin.metersPerDegLat,
    };
  }
}

/**
 * Multi-district chunk loader interface.
 * V1.0 loads chunk 0_0 (Taizicheng). Future Pingshan + Mingshan expansion
 * plugs additional chunk JSONs into this exact registry without rewriting the engine.
 */
export class ChunkManager {
  private loaded = new Map<string, ChunkData>();

  async loadChunk(key: string): Promise<ChunkData> {
    const cached = this.loaded.get(key);
    if (cached) return cached;
    const res = await fetch(asset(`static-data/gis_chunk_${encodeURIComponent(key)}.json`));
    if (!res.ok) throw new Error(`加载地图分块 ${key} 失败（HTTP ${res.status}）`);
    const data = (await res.json()) as ChunkData;
    this.loaded.set(key, data);
    return data;
  }

  getChunk(key: string): ChunkData | undefined {
    return this.loaded.get(key);
  }
}
