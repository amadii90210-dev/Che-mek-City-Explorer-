import * as THREE from 'three';
import { distToSeg, hashNoise, polyArea, smoothNoise2D, WORLD_BOUNDS } from './chelmekData';
import { buildHypsometryDemGrid, isQuarryCliff, sampleDemBicubic } from './chelmekHypsometry';
import type { ChelmekWorldData, SharedUniforms } from './chelmekTypes';

export const Surf = {
  FIELD: 0,
  FARM: 1,
  MEADOW: 2,
  GRASS: 3,
  FOREST: 4,
  SCRUB: 5,
  YARD: 6,
  PAVED: 7,
  PARK: 8,
  CEMETERY: 9,
  ALLOT: 10,
  PITCH: 11,
  WETLAND: 13,
  WATER: 14,
  ROAD: 15,
  WALK: 16,
  PARKING: 17,
  BUILDING: 18,
  RAIL: 19,
  DIRT: 20,
  PLAY: 21,
  SHOULDER: 22,
} as const;

const AREA_TO_SURF: Record<string, number> = {
  forest: Surf.FOREST,
  meadow: Surf.MEADOW,
  residential: Surf.YARD,
  parking: Surf.PARKING,
  scrub: Surf.SCRUB,
  wetland: Surf.WETLAND,
  grass: Surf.GRASS,
  farm: Surf.FARM,
  playground: Surf.PLAY,
  pitch: Surf.PITCH,
  industrial: Surf.PAVED,
  paved: Surf.PAVED,
  park: Surf.PARK,
  institution: Surf.GRASS,
  commercial: Surf.PAVED,
  sand: 12,
  rock: Surf.DIRT,
  railway: Surf.RAIL,
  cemetery: Surf.CEMETERY,
  allotments: Surf.ALLOT,
  farmyard: Surf.DIRT,
  flowerbed: Surf.GRASS,
  orchard: Surf.ALLOT,
  dirt: Surf.DIRT,
  sports: Surf.GRASS,
  pedestrian: Surf.WALK,
  platform: Surf.WALK,
};

// Documentary-realist Central-European olive-moss greens, damp brown earth & weathered stone
const SURF_COLORS: number[][] = [
  [82, 98, 44],    // 0 FIELD
  [98, 86, 54],    // 1 FARM
  [66, 88, 38],    // 2 MEADOW
  [62, 86, 36],    // 3 GRASS
  [38, 56, 26],    // 4 FOREST
  [54, 74, 34],    // 5 SCRUB
  [66, 86, 40],    // 6 YARD
  [126, 124, 118], // 7 PAVED
  [60, 84, 38],    // 8 PARK
  [68, 86, 46],    // 9 CEMETERY
  [68, 88, 40],    // 10 ALLOT
  [54, 96, 40],    // 11 PITCH
  [132, 120, 92],  // 12 SAND (natural river/pond bank)
  [52, 74, 42],    // 13 WETLAND
  [38, 62, 68],    // 14 WATER
  [56, 59, 64],    // 15 ROAD
  [128, 126, 120], // 16 WALK
  [62, 65, 70],    // 17 PARKING
  [104, 102, 96],  // 18 BUILDING
  [92, 85, 76],    // 19 RAIL
  [76, 64, 44],    // 20 DIRT
  [128, 108, 76],  // 21 PLAY
  [112, 108, 98],  // 22 SHOULDER (gravel shoulder / concrete curb buffer)
];

const GRASS_MASK_ALPHA: number[] = [
  255, 45, 255, 240, 165, 210, 225, 0, 240, 200, 220, 40, 0, 235, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];

const TERRAIN_ROUGH_AMP: number[] = [
  0.38, 0.14, 0.38, 0.16, 0.58, 0.48, 0.04, 0, 0.14, 0, 0.06, 0, 0.22, 0.28, 0, 0, 0, 0, 0, 0, 0.08, 0, 0,
];

export interface WaterBody {
  p: number[];
  holes?: number[][];
  level: number;
}

export interface RoadMaskStroke {
  p: number[];
  half: number;
  val: number;
  bridge: boolean;
  buffer: number; // 1.25m for drive roads/curbs, 0.85m for sidewalks/paths
}

export class ChelmekTerrain {
  x0 = WORLD_BOUNDS.x0;
  z0 = WORLD_BOUNDS.z0;
  cell = 10;
  nx: number;
  nz: number;
  hU: Float32Array;
  hC: Float32Array;
  hBase = 0;
  /** Zaktualizowana siatka DEM 20 m po filtrze Gaussa (źródło do diagnostyki T8 i fizyki). */
  demH: Float32Array;
  demX0: number;
  demZ0: number;
  demCell: number;
  demNx: number;
  demNz: number;
  vertexCount = 0;
  mc = 3;
  mw: number;
  mh: number;
  mask: Uint8Array;
  sdfGrassFade: Uint8Array;
  sdfRoadDist: Uint8Array; // Quantized distance to nearest road/path/building edge (0..6.0m -> 0..255)
  waters: WaterBody[] = [];

  constructor(world: ChelmekWorldData) {
    this.nx = Math.round((WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0) / this.cell) + 1;
    this.nz = Math.round((WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0) / this.cell) + 1;
    this.hU = new Float32Array(this.nx * this.nz);
    const dem = world.dem;
    this.demX0 = dem.x0;
    this.demZ0 = dem.z0;
    this.demCell = dem.cell;
    this.demNx = dem.nx;
    this.demNz = dem.nz;

    // Krok 2: pełne zastąpienie siatki DEM 20 m funkcją analityczną hypsometry(x, z)
    // z separowalnym filtrem Gaussa σ ≈ 1,2 komórki (omija klif kamieniołomu SE na Skale).
    // Stara ręczna korekta radialna Skały (293,4 m / 120 m) została usunięta — jedno źródło prawdy.
    this.demH = buildHypsometryDemGrid(dem.x0, dem.z0, dem.cell, dem.nx, dem.nz);

    // Krok 4: upsampling DEM 20 m -> siatka 10 m interpolacją dwusześcienną Catmull-Rom (bicubic)
    for (let z = 0; z < this.nz; z++) {
      const gz = (this.z0 + z * this.cell - dem.z0) / dem.cell;
      const row = z * this.nx;
      for (let x = 0; x < this.nx; x++) {
        const gx = (this.x0 + x * this.cell - dem.x0) / dem.cell;
        this.hU[row + x] = sampleDemBicubic(this.demH, dem.nx, dem.nz, gx, gz);
      }
    }

    this.hC = new Float32Array(this.hU);
    this.mw = Math.ceil((WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0) / this.mc);
    this.mh = Math.ceil((WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0) / this.mc);
    this.mask = new Uint8Array(this.mw * this.mh);
    this.sdfGrassFade = new Uint8Array(this.mw * this.mh).fill(255);
    this.sdfRoadDist = new Uint8Array(this.mw * this.mh).fill(255);
  }

  raster(
    outer: number[],
    holes: number[][] | undefined,
    cell: number,
    nx: number,
    nz: number,
    centerOff: number,
    cb: (idx: number) => void,
  ): void {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 1; i < outer.length; i += 2) {
      if (outer[i] < minZ) minZ = outer[i];
      if (outer[i] > maxZ) maxZ = outer[i];
    }
    const zStart = Math.max(0, Math.ceil((minZ - this.z0) / cell - centerOff));
    const zEnd = Math.min(nz - 1, Math.floor((maxZ - this.z0) / cell - centerOff));
    const rings = holes ? [outer, ...holes] : [outer];
    const xs: number[] = [];

    for (let gz = zStart; gz <= zEnd; gz++) {
      const z = this.z0 + (gz + centerOff) * cell;
      xs.length = 0;
      for (const ring of rings) {
        const m = ring.length;
        for (let i = 0, j = m - 2; i < m; j = i, i += 2) {
          const z1 = ring[j + 1];
          const z2 = ring[i + 1];
          if ((z1 > z) !== (z2 > z)) {
            xs.push(ring[j] + ((z - z1) / (z2 - z1)) * (ring[i] - ring[j]));
          }
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xStart = Math.max(0, Math.ceil((xs[i] - this.x0) / cell - centerOff));
        const xEnd = Math.min(nx - 1, Math.floor((xs[i + 1] - this.x0) / cell - centerOff));
        for (let gx = xStart; gx <= xEnd; gx++) {
          cb(gz * nx + gx);
        }
      }
    }
  }

  strokeCells(
    pts: number[],
    radius: number,
    cell: number,
    nx: number,
    nz: number,
    centerOff: number,
    cb: (idx: number, dist: number) => void,
  ): void {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = pts[i];
      const az = pts[i + 1];
      const bx = pts[i + 2];
      const bz = pts[i + 3];
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - radius - this.x0) / cell));
      const x1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + radius - this.x0) / cell));
      const z0 = Math.max(0, Math.floor((Math.min(az, bz) - radius - this.z0) / cell));
      const z1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + radius - this.z0) / cell));
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const d = distToSeg(this.x0 + (gx + centerOff) * cell, this.z0 + (gz + centerOff) * cell, ax, az, bx, bz);
          if (d <= radius) {
            cb(gz * nx + gx, d);
          }
        }
      }
    }
  }

  buildMask(world: ChelmekWorldData, strokes: RoadMaskStroke[]): void {
    const mask = this.mask;
    const fade = this.sdfGrassFade;
    const roadDist = this.sdfRoadDist;
    const mc = this.mc;
    const mw = this.mw;
    const mh = this.mh;

    const sortedAreas = world.areas
      .filter((a) => a.k !== 'water')
      .map((a) => ({ a, s: Math.abs(polyArea(a.p)) }))
      .sort((a, b) => b.s - a.s);

    for (const item of sortedAreas) {
      const sVal = AREA_TO_SURF[item.a.k];
      if (sVal !== undefined) {
        this.raster(item.a.p, item.a.holes, mc, mw, mh, 0.5, (idx) => {
          mask[idx] = sVal;
        });
      }
    }

    for (const area of world.areas) {
      if (area.k === 'water') {
        this.raster(area.p, area.holes, mc, mw, mh, 0.5, (idx) => {
          mask[idx] = Surf.WATER;
          fade[idx] = 0;
          roadDist[idx] = 0;
        });
      }
    }

    // Natural sandy-earth shoreline edge around water polygons (where touching greenery)
    const shoreCells: number[] = [];
    for (let gz = 1; gz < mh - 1; gz++) {
      for (let gx = 1; gx < mw - 1; gx++) {
        const idx = gz * mw + gx;
        const cur = mask[idx];
        if (
          cur === Surf.WATER ||
          cur === Surf.ROAD ||
          cur === Surf.WALK ||
          cur === Surf.BUILDING ||
          cur === Surf.RAIL ||
          cur === Surf.PARKING ||
          cur === Surf.PAVED
        ) {
          continue;
        }
        if (
          mask[idx - 1] === Surf.WATER ||
          mask[idx + 1] === Surf.WATER ||
          mask[idx - mw] === Surf.WATER ||
          mask[idx + mw] === Surf.WATER
        ) {
          shoreCells.push(idx);
        }
      }
    }
    for (const idx of shoreCells) {
      mask[idx] = hashNoise(idx, 19) > 0.42 ? 12 : Surf.DIRT;
      fade[idx] = 0;
    }

    // Spline SDF Geometry Separation:
    // 1. Core road/path/rail footprint -> strict zero grass (fade = 0, roadDist = 0)
    // 2. Shoulder / curb / path buffer (1.25m road / 0.85m path) -> Surf.SHOULDER (if natural), fade = 0
    // 3. Smoothstep transition skirt (+1.2m beyond buffer) -> fade smoothly ramps 0 -> 255
    const fadeMargin = 1.2;
    for (const s of strokes) {
      const coreR = Math.max(s.half, 1.1);
      const bufR = s.half + s.buffer;
      const totalR = bufR + fadeMargin;
      this.strokeCells(s.p, totalR, mc, mw, mh, 0.5, (idx, dist) => {
        const clearance = dist - bufR;
        const qDist = clearance <= 0 ? 0 : Math.min(255, Math.round((clearance / 6.0) * 255));
        if (qDist < roadDist[idx]) roadDist[idx] = qDist;

        if (dist <= coreR) {
          mask[idx] = s.val;
          fade[idx] = 0;
        } else if (dist <= bufR) {
          fade[idx] = 0;
          const cur = mask[idx];
          if (cur !== Surf.ROAD && cur !== Surf.WALK && cur !== Surf.RAIL && cur !== Surf.BUILDING && cur !== Surf.WATER) {
            mask[idx] = Surf.SHOULDER;
          }
        } else {
          const t = Math.max(0, Math.min(1, (dist - bufR) / fadeMargin));
          const sm = Math.round(t * t * (3 - 2 * t) * 255);
          if (sm < fade[idx]) fade[idx] = sm;
        }
      });
    }

    for (const b of world.buildings) {
      this.raster(b.p, b.holes, mc, mw, mh, 0.5, (idx) => {
        mask[idx] = Surf.BUILDING;
        fade[idx] = 0;
        roadDist[idx] = 0;
      });
    }
  }

  carve(world: ChelmekWorldData, strokes: RoadMaskStroke[]): void {
    const nx = this.nx;
    const nz = this.nz;
    const cell = this.cell;
    const waterDepth = new Float32Array(nx * nz).fill(1e9);
    const roadLock = new Uint8Array(nx * nz);
    const roadCorridor = new Uint8Array(nx * nz);

    for (const s of strokes) {
      if (!s.bridge) {
        this.strokeCells(s.p, s.half + 15, cell, nx, nz, 0, (idx) => {
          roadLock[idx] = 1;
        });
        this.strokeCells(s.p, s.half + 1.1, cell, nx, nz, 0, (idx) => {
          roadCorridor[idx] = 1;
        });
      }
    }

    const buildLock = new Uint8Array(roadLock);
    for (const b of world.buildings) {
      this.strokeCells(b.p.concat([b.p[0], b.p[1]]), 14, cell, nx, nz, 0, (idx) => {
        buildLock[idx] = 1;
      });
    }

    // Nasypy kolejowe (stosowane przed projekcją spadków dróg, aby przejazdy kolejowe nie przekraczały 6%/8%)
    const railFill = new Float32Array(nx * nz);
    const crossings = (world.points || []).filter((p) => p.k === 'level_crossing');
    for (const rail of world.rails || []) {
      if (rail.br) continue;
      const p = rail.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i];
        const az = p[i + 1];
        const bx = p[i + 2];
        const bz = p[i + 3];
        const w = 12;
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - w - this.x0) / cell));
        const x1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + w - this.x0) / cell));
        const z0 = Math.max(0, Math.floor((Math.min(az, bz) - w - this.z0) / cell));
        const z1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + w - this.z0) / cell));
        for (let gz = z0; gz <= z1; gz++) {
          for (let gx = x0; gx <= x1; gx++) {
            const wx = this.x0 + gx * cell;
            const wz = this.z0 + gz * cell;
            const d = distToSeg(wx, wz, ax, az, bx, bz);
            if (d <= w) {
              let damp = 1;
              for (const cr of crossings) {
                const cd = Math.hypot(wx - cr.x, wz - cr.z);
                if (cd < 32) damp = Math.min(damp, Math.max(0.15, cd / 32));
              }
              const hLift = 1.15 * (d < 3.5 ? 1 : Math.max(0, 1 - (d - 3.5) / (w - 3.5))) * damp;
              const idx = gz * nx + gx;
              if (hLift > railFill[idx]) railFill[idx] = hLift;
            }
          }
        }
      }
    }
    for (let i = 0; i < railFill.length; i++) {
      if (railFill[i] > 0) {
        this.hU[i] += railFill[i];
        this.hC[i] += railFill[i];
      }
    }

    // Krok 3a: ciągła 2D projekcja Lipschitza na korytarzach dróg (≤ 6% główne, ≤ 8% gminne).
    // Działa bezpośrednio na siatce hU (także na przejazdach kolejowych), zapewniając pełną ciągłość skrzyżowań.
    const mainKinds = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
    const localKinds = new Set(['residential', 'living_street', 'unclassified', 'service']);
    const roadGradeLim = new Float32Array(nx * nz);
    const roadActive: number[] = [];
    const skirtMask = new Uint8Array(nx * nz);
    const markRoadLim = (idx: number, lim: number) => {
      const prev = roadGradeLim[idx];
      if (prev === 0) {
        roadGradeLim[idx] = lim;
        roadActive.push(idx);
      } else if (lim < prev) {
        roadGradeLim[idx] = lim;
      }
    };
    for (const r of world.roads || []) {
      if (r.br || r.p.length < 4) continue;
      const isMain = mainKinds.has(r.k);
      const isLocal = localKinds.has(r.k);
      if (!isMain && !isLocal) continue;
      const lim = isMain ? 0.055 : 0.070;
      const rCore = isMain ? 16 : 15;
      this.strokeCells(r.p, rCore, cell, nx, nz, 0, (idx) => {
        markRoadLim(idx, lim);
      });
    }
    if (roadActive.length > 0) {
      const hOrigRoad = new Float32Array(this.hU);
      const maxOrthoFactor = 1.0 / Math.SQRT2;
      const diagDist = cell * Math.SQRT2;
      const dirtyStamp = new Int32Array(nx * nz);
      const bufSize = roadActive.length;
      let activeBuf = new Int32Array(roadActive);
      let activeLen = bufSize;
      let nextBuf = new Int32Array(bufSize);
      const hU = this.hU;

      for (let pass = 1; pass <= 1400; pass++) {
        let maxExcess = 0;
        let nextLen = 0;
        const rev = (pass & 1) === 0;
        for (let k = 0; k < activeLen; k++) {
          const idx = activeBuf[rev ? activeLen - 1 - k : k];
          const limA = roadGradeLim[idx];
          const gx = idx % nx;
          const gz = (idx / nx) | 0;
          let changed = false;

          if (gx + 1 < nx) {
            const nb = idx + 1;
            const limB = roadGradeLim[nb];
            if (limB > 0) {
              const maxD = (limA < limB ? limA : limB) * maxOrthoFactor * cell;
              const diff = hU[nb] - hU[idx];
              const ad = diff < 0 ? -diff : diff;
              if (ad > maxD) {
                const ex = ad - maxD;
                if (ex > maxExcess) maxExcess = ex;
                const step = ex * 0.495 * (diff > 0 ? 1 : -1);
                hU[idx] += step;
                hU[nb] -= step;
                changed = true;
                if (dirtyStamp[nb] !== pass) { dirtyStamp[nb] = pass; nextBuf[nextLen++] = nb; }
              }
            }
          }
          if (gz + 1 < nz) {
            const nb = idx + nx;
            const limB = roadGradeLim[nb];
            if (limB > 0) {
              const maxD = (limA < limB ? limA : limB) * maxOrthoFactor * cell;
              const diff = hU[nb] - hU[idx];
              const ad = diff < 0 ? -diff : diff;
              if (ad > maxD) {
                const ex = ad - maxD;
                if (ex > maxExcess) maxExcess = ex;
                const step = ex * 0.495 * (diff > 0 ? 1 : -1);
                hU[idx] += step;
                hU[nb] -= step;
                changed = true;
                if (dirtyStamp[nb] !== pass) { dirtyStamp[nb] = pass; nextBuf[nextLen++] = nb; }
              }
            }
          }
          if (gz + 1 < nz && gx + 1 < nx) {
            const nb = idx + nx + 1;
            const limB = roadGradeLim[nb];
            if (limB > 0) {
              const maxD = (limA < limB ? limA : limB) * diagDist;
              const diff = hU[nb] - hU[idx];
              const ad = diff < 0 ? -diff : diff;
              if (ad > maxD) {
                const ex = ad - maxD;
                if (ex > maxExcess) maxExcess = ex;
                const step = ex * 0.42 * (diff > 0 ? 1 : -1);
                hU[idx] += step;
                hU[nb] -= step;
                changed = true;
                if (dirtyStamp[nb] !== pass) { dirtyStamp[nb] = pass; nextBuf[nextLen++] = nb; }
              }
            }
          }
          if (gz + 1 < nz && gx > 0) {
            const nb = idx + nx - 1;
            const limB = roadGradeLim[nb];
            if (limB > 0) {
              const maxD = (limA < limB ? limA : limB) * diagDist;
              const diff = hU[nb] - hU[idx];
              const ad = diff < 0 ? -diff : diff;
              if (ad > maxD) {
                const ex = ad - maxD;
                if (ex > maxExcess) maxExcess = ex;
                const step = ex * 0.42 * (diff > 0 ? 1 : -1);
                hU[idx] += step;
                hU[nb] -= step;
                changed = true;
                if (dirtyStamp[nb] !== pass) { dirtyStamp[nb] = pass; nextBuf[nextLen++] = nb; }
              }
            }
          }

          if (changed) {
            const x0 = gx > 1 ? gx - 2 : 0;
            const x1 = gx + 2 < nx ? gx + 2 : nx - 1;
            const z0 = gz > 0 ? gz - 1 : 0;
            const z1 = gz + 2 < nz ? gz + 2 : nz - 1;
            for (let zz = z0; zz <= z1; zz++) {
              const row = zz * nx;
              for (let xx = x0; xx <= x1; xx++) {
                const ni = row + xx;
                if (roadGradeLim[ni] > 0 && dirtyStamp[ni] !== pass) {
                  dirtyStamp[ni] = pass;
                  nextBuf[nextLen++] = ni;
                }
              }
            }
          }
        }
        if (maxExcess < 0.004 || nextLen === 0) break;
        const swap = activeBuf;
        activeBuf = nextBuf;
        nextBuf = swap;
        activeLen = nextLen;
      }

      // Miękkie wtopienie skarpy (30 m) wokół skorygowanych komórek dróg
      const skirtCells: number[] = [];
      for (let k = 0; k < roadActive.length; k++) {
        const idx = roadActive[k];
        if (Math.abs(this.hU[idx] - hOrigRoad[idx]) < 0.08) continue;
        const gx = idx % nx;
        const gz = (idx / nx) | 0;
        for (let oz = -3; oz <= 3; oz++) {
          const nz2 = gz + oz;
          if (nz2 <= 0 || nz2 >= nz - 1) continue;
          for (let ox = -3; ox <= 3; ox++) {
            const nx2 = gx + ox;
            if (nx2 <= 0 || nx2 >= nx - 1) continue;
            const ni = nz2 * nx + nx2;
            if (roadGradeLim[ni] === 0 && !skirtMask[ni]) {
              const wx = this.x0 + nx2 * cell;
              const wz = this.z0 + nz2 * cell;
              if (!isQuarryCliff(wx, wz)) {
                skirtMask[ni] = 1;
                skirtCells.push(ni);
              }
            }
          }
        }
      }
      if (skirtCells.length > 0) {
        const tmp = new Float32Array(skirtCells.length);
        for (let sp = 0; sp < 4; sp++) {
          for (let i = 0; i < skirtCells.length; i++) {
            const ci = skirtCells[i];
            tmp[i] = (this.hU[ci - 1] + this.hU[ci + 1] + this.hU[ci - nx] + this.hU[ci + nx] + this.hU[ci] * 2) / 6;
          }
          for (let i = 0; i < skirtCells.length; i++) {
            this.hU[skirtCells[i]] = tmp[i];
          }
        }
      }
      this.hC.set(this.hU);
    }

    // Delikatna mikrorzeźba poza strefą ochronną 15 m od dróg, 14 m od budynków i poza klifem Skały
    // (hypsometry() dostarcza już pełny fBm + starorzecza, więc amplituda jest subtelna, bez bąbli)
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const idx = z * nx + x;
        if (buildLock[idx]) continue;
        const wx = this.x0 + x * cell;
        const wz = this.z0 + z * cell;
        if (isQuarryCliff(wx, wz)) continue;
        const amp = (TERRAIN_ROUGH_AMP[this.surf(wx, wz)] || 0) * 0.28;
        if (!amp) continue;
        const delta =
          ((smoothNoise2D(wx / 80, wz / 80, 41) - 0.5) * 2 + (smoothNoise2D(wx / 28, wz / 28, 42) - 0.5)) * amp;
        this.hU[idx] += delta;
        this.hC[idx] += delta;
      }
    }

    // Krok 3b: wyrównywanie terenu pod budynkami (obrys + 1,5 m marginesu -> min w obrysie, przejście 6 m)
    const padWeight = new Float32Array(nx * nz);
    const padSum = new Float32Array(nx * nz);
    const flatMargin = 1.5;
    const falloffDist = 6.0;
    const totalPadR = flatMargin + falloffDist;
    for (const b of world.buildings) {
      const p = b.p;
      if (p.length < 6) continue;
      let minH = Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let cx = 0;
      let cz = 0;
      const vCount = p.length / 2;
      for (let i = 0; i < p.length; i += 2) {
        const vx = p[i];
        const vz = p[i + 1];
        cx += vx;
        cz += vz;
        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
        const y = this.sampleTri(this.hU, vx, vz);
        if (y < minH) minH = y;
      }
      const cy = this.sampleTri(this.hU, cx / vCount, cz / vCount);
      if (cy < minH) minH = cy;

      this.raster(p, b.holes, cell, nx, nz, 0, (idx) => {
        if (roadCorridor[idx]) return;
        padSum[idx] += minH;
        padWeight[idx] += 1.0;
      });

      const gx0 = Math.max(0, Math.floor((minX - totalPadR - this.x0) / cell));
      const gx1 = Math.min(nx - 1, Math.ceil((maxX + totalPadR - this.x0) / cell));
      const gz0 = Math.max(0, Math.floor((minZ - totalPadR - this.z0) / cell));
      const gz1 = Math.min(nz - 1, Math.ceil((maxZ + totalPadR - this.z0) / cell));
      for (let gz = gz0; gz <= gz1; gz++) {
        const wz = this.z0 + gz * cell;
        const row = gz * nx;
        for (let gx = gx0; gx <= gx1; gx++) {
          const idx = row + gx;
          if (roadCorridor[idx]) continue;
          const wx = this.x0 + gx * cell;
          let minD = totalPadR + 1;
          for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
            const d = distToSeg(wx, wz, p[j], p[j + 1], p[i], p[i + 1]);
            if (d < minD) minD = d;
          }
          if (minD <= totalPadR) {
            let w = 1.0;
            if (minD > flatMargin) {
              const t = (minD - flatMargin) / falloffDist;
              w = 1 - t * t * (3 - 2 * t);
            }
            if (w > 0.001) {
              padSum[idx] += minH * w;
              padWeight[idx] += w;
            }
          }
        }
      }
    }
    for (let i = 0; i < padWeight.length; i++) {
      const w = padWeight[i];
      if (w > 0) {
        const target = padSum[i] / w;
        const blend = Math.min(1, w);
        this.hC[i] = this.hC[i] * (1 - blend) + target * blend;
        if (!roadLock[i]) {
          this.hU[i] = this.hU[i] * (1 - blend * 0.5) + target * (blend * 0.5);
        }
      }
    }

    // Terrain Mesh Conforming: depress terrain bed slightly under non-bridge road/path corridors
    // so 10m DEM triangulation never pokes above +0.088m asphalt or +0.095m sidewalk ribbons
    for (let i = 0; i < roadCorridor.length; i++) {
      if (roadCorridor[i]) {
        const targetBed = this.hU[i] - 0.05;
        if (this.hC[i] > targetBed) this.hC[i] = targetBed;
      }
    }

    // Krok 3c: zbiorniki wodne — tafla = min(obrys + wnętrze) - 0,15 m, wykop dna bez wystających garbów
    for (const area of world.areas) {
      if (area.k !== 'water') continue;
      let minH = Infinity;
      for (let i = 0; i < area.p.length; i += 2) {
        const y = this.hu(area.p[i], area.p[i + 1]);
        if (y < minH) minH = y;
      }
      this.raster(area.p, area.holes, cell, nx, nz, 0, (idx) => {
        if (this.hU[idx] < minH) minH = this.hU[idx];
      });
      const level = minH - 0.15;
      this.waters.push({ p: area.p, holes: area.holes, level });
      this.raster(area.p, area.holes, cell, nx, nz, 0, (idx) => {
        if (level - 1.45 < waterDepth[idx]) waterDepth[idx] = level - 1.45;
      });
    }

    for (let i = 0; i < waterDepth.length; i++) {
      if (waterDepth[i] < 1e8 && !roadCorridor[i] && waterDepth[i] < this.hC[i]) {
        this.hC[i] = waterDepth[i];
      }
    }

    let minTerrain = Infinity;
    for (let i = 0; i < this.hC.length; i++) {
      if (this.hC[i] < minTerrain) minTerrain = this.hC[i];
    }
    this.hBase = minTerrain;
  }

  private sampleTri(arr: Float32Array, wx: number, wz: number): number {
    let gx = (wx - this.x0) / this.cell;
    let gz = (wz - this.z0) / this.cell;
    if (gx < 0) gx = 0;
    else if (gx > this.nx - 1.001) gx = this.nx - 1.001;
    if (gz < 0) gz = 0;
    else if (gz > this.nz - 1.001) gz = this.nz - 1.001;
    const ix = gx | 0;
    const iz = gz | 0;
    const fx = gx - ix;
    const fz = gz - iz;
    const idx = iz * this.nx + ix;
    const h00 = arr[idx];
    const h10 = arr[idx + 1];
    const h01 = arr[idx + this.nx];
    const h11 = arr[idx + this.nx + 1];
    return fx + fz <= 1
      ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
      : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  h(wx: number, wz: number): number {
    return this.sampleTri(this.hC, wx, wz);
  }

  hu(wx: number, wz: number): number {
    return this.sampleTri(this.hU, wx, wz);
  }

  surf(wx: number, wz: number): number {
    const gx = Math.floor((wx - this.x0) / this.mc);
    const gz = Math.floor((wz - this.z0) / this.mc);
    if (gx < 0 || gz < 0 || gx >= this.mw || gz >= this.mh) return 0;
    return this.mask[gz * this.mw + gx];
  }

  grassFadeAt(wx: number, wz: number): number {
    const gx = Math.floor((wx - this.x0) / this.mc);
    const gz = Math.floor((wz - this.z0) / this.mc);
    if (gx < 0 || gz < 0 || gx >= this.mw || gz >= this.mh) return 0;
    const idx = gz * this.mw + gx;
    return ((GRASS_MASK_ALPHA[this.mask[idx]] || 0) / 255) * (this.sdfGrassFade[idx] / 255);
  }

  roadClearanceAt(wx: number, wz: number): number {
    const gx = Math.floor((wx - this.x0) / this.mc);
    const gz = Math.floor((wz - this.z0) / this.mc);
    if (gx < 0 || gz < 0 || gx >= this.mw || gz >= this.mh) return 6;
    return (this.sdfRoadDist[gz * this.mw + gx] / 255) * 6.0;
  }

  meshes(material: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const nx = this.nx;
    const nz = this.nz;
    const cell = this.cell;
    const hC = this.hC;

    let totalVerts = 0;
    for (let z0 = 0; z0 < nz - 1; z0 += 32) {
      for (let x0 = 0; x0 < nx - 1; x0 += 32) {
        const w = Math.min(32, nx - 1 - x0);
        const h = Math.min(32, nz - 1 - z0);
        const stride = w + 1;
        totalVerts += stride * (h + 1);
        const pos = new Float32Array(stride * (h + 1) * 3);
        const nor = new Float32Array(pos.length);
        const idx = new Uint16Array(w * h * 6);

        let pOff = 0;
        for (let dz = 0; dz <= h; dz++) {
          for (let dx = 0; dx <= w; dx++) {
            const gx = x0 + dx;
            const gz = z0 + dz;
            pos[pOff] = this.x0 + gx * cell;
            pos[pOff + 1] = hC[gz * nx + gx];
            pos[pOff + 2] = this.z0 + gz * cell;

            const hL = hC[gz * nx + Math.max(0, gx - 1)];
            const hR = hC[gz * nx + Math.min(nx - 1, gx + 1)];
            const hD = hC[Math.max(0, gz - 1) * nx + gx];
            const hU = hC[Math.min(nz - 1, gz + 1) * nx + gx];
            const nxv = hL - hR;
            const nyv = 2 * cell;
            const nzv = hD - hU;
            const len = Math.hypot(nxv, nyv, nzv);
            nor[pOff] = nxv / len;
            nor[pOff + 1] = nyv / len;
            nor[pOff + 2] = nzv / len;
            pOff += 3;
          }
        }

        let iOff = 0;
        for (let dz = 0; dz < h; dz++) {
          for (let dx = 0; dx < w; dx++) {
            const a = dz * stride + dx;
            const b = a + 1;
            const c = a + stride;
            const d = c + 1;
            idx[iOff++] = a;
            idx[iOff++] = c;
            idx[iOff++] = b;
            idx[iOff++] = b;
            idx[iOff++] = c;
            idx[iOff++] = d;
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, material);
        mesh.userData.chunkX = this.x0 + (x0 + w * 0.5) * cell;
        mesh.userData.chunkZ = this.z0 + (z0 + h * 0.5) * cell;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
      }
    }
    this.vertexCount = totalVerts;
    return group;
  }

  groundTexture(): THREE.DataTexture {
    const total = this.mw * this.mh;
    const data = new Uint8Array(total * 4);
    for (let i = 0; i < total; i++) {
      const s = this.mask[i];
      const col = SURF_COLORS[s] || SURF_COLORS[0];
      const jitter = 0.88 + 0.24 * hashNoise(i, 7);
      data[i * 4] = Math.min(255, col[0] * jitter);
      data[i * 4 + 1] = Math.min(255, col[1] * jitter);
      data[i * 4 + 2] = Math.min(255, col[2] * jitter);
      const baseAlpha = GRASS_MASK_ALPHA[s] || 0;
      data[i * 4 + 3] = Math.round((baseAlpha * this.sdfGrassFade[i]) / 255);
    }
    const tex = new THREE.DataTexture(data, this.mw, this.mh, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  heightTexture(): THREE.DataTexture {
    const data = new Uint16Array(this.nx * this.nz);
    for (let i = 0; i < data.length; i++) {
      data[i] = THREE.DataUtils.toHalfFloat(this.hC[i] - this.hBase);
    }
    const tex = new THREE.DataTexture(data, this.nx, this.nz, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  waterGeometry(): THREE.BufferGeometry {
    const pos: number[] = [];
    const toVecs = (pts: number[]) => {
      const arr: THREE.Vector2[] = [];
      for (let i = 0; i < pts.length; i += 2) arr.push(new THREE.Vector2(pts[i], pts[i + 1]));
      return arr;
    };
    for (const w of this.waters) {
      const outer = toVecs(w.p);
      const holes = (w.holes || []).map(toVecs);
      let tris: number[][] = [];
      try {
        tris = THREE.ShapeUtils.triangulateShape(outer, holes);
      } catch {
        tris = [];
      }
      let all = outer;
      for (const h of holes) all = all.concat(h);
      for (const tri of tris) {
        const a = all[tri[0]];
        const b = all[tri[1]];
        const c = all[tri[2]];
        if (!a || !b || !c) continue;
        const ccw = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) >= 0;
        pos.push(a.x, w.level, a.y);
        if (ccw) pos.push(b.x, w.level, b.y, c.x, w.level, c.y);
        else pos.push(c.x, w.level, c.y, b.x, w.level, b.y);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const nor = new Float32Array(pos.length);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  waterMeshes(material: THREE.Material, chunkSize = 384): THREE.Group {
    const group = new THREE.Group();
    const buckets = new Map<number, number[]>();
    const toVecs = (pts: number[]) => {
      const arr: THREE.Vector2[] = [];
      for (let i = 0; i < pts.length; i += 2) arr.push(new THREE.Vector2(pts[i], pts[i + 1]));
      return arr;
    };
    for (const w of this.waters) {
      const outer = toVecs(w.p);
      const holes = (w.holes || []).map(toVecs);
      let tris: number[][] = [];
      try {
        tris = THREE.ShapeUtils.triangulateShape(outer, holes);
      } catch {
        tris = [];
      }
      let all = outer;
      for (const h of holes) all = all.concat(h);
      for (const tri of tris) {
        const a = all[tri[0]];
        const b = all[tri[1]];
        const c = all[tri[2]];
        if (!a || !b || !c) continue;
        const cx = (a.x + b.x + c.x) / 3;
        const cz = (a.y + b.y + c.y) / 3;
        const key = (Math.floor(cx / chunkSize) + 512) * 1024 + Math.floor(cz / chunkSize) + 512;
        let arr = buckets.get(key);
        if (!arr) {
          arr = [];
          buckets.set(key, arr);
        }
        const ccw = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) >= 0;
        arr.push(a.x, w.level, a.y);
        if (ccw) arr.push(b.x, w.level, b.y, c.x, w.level, c.y);
        else arr.push(c.x, w.level, c.y, b.x, w.level, b.y);
      }
    }
    for (const [key, pos] of buckets) {
      if (!pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const nor = new Float32Array(pos.length);
      for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material);
      mesh.userData.chunkX = (Math.floor(key / 1024) - 512 + 0.5) * chunkSize;
      mesh.userData.chunkZ = ((key % 1024) - 512 + 0.5) * chunkSize;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    return group;
  }
}

export function createTerrainMaterial(
  terrain: ChelmekTerrain,
  groundTex: THREE.DataTexture,
  detailTex: THREE.DataTexture,
  ortho?: { texture: THREE.Texture; readyUniform: { value: number } },
  debugHypsUniform?: { value: number },
  photoGrass?: { texture: THREE.Texture; readyUniform: { value: number } },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  const dummyOrtho = ortho?.texture ?? groundTex;
  const dummyReady = ortho?.readyUniform ?? { value: 0 };
  const debugUniform = debugHypsUniform ?? { value: 0 };
  const grassTex = photoGrass?.texture ?? groundTex;
  const grassReady = photoGrass?.readyUniform ?? { value: 0 };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGround = { value: groundTex };
    shader.uniforms.uDetail = { value: detailTex };
    shader.uniforms.uOrtho = { value: dummyOrtho };
    shader.uniforms.uOrthoReady = dummyReady;
    shader.uniforms.uPhotoGrass = { value: grassTex };
    shader.uniforms.uPhotoGrassReady = grassReady;
    shader.uniforms.uDebugHyps = debugUniform;
    shader.uniforms.uGO = {
      value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / (terrain.mw * terrain.mc), 1 / (terrain.mh * terrain.mc)),
    };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vGxz;
varying float vGy;
varying vec3 vWNor;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGxz = position.xz; vGy = position.y; vWNor = normal;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uGround;
uniform sampler2D uDetail;
uniform sampler2D uOrtho;
uniform float uOrthoReady;
uniform sampler2D uPhotoGrass;
uniform float uPhotoGrassReady;
uniform float uDebugHyps;
uniform vec4 uGO;
varying vec2 vGxz;
varying float vGy;
varying vec3 vWNor;
vec3 hypsometryRamp(float elevM) {
  float t = clamp((elevM - 221.0) / 75.0, 0.0, 1.0);
  vec3 cBlue = vec3(0.06, 0.24, 0.78);
  vec3 cTeal = vec3(0.04, 0.62, 0.42);
  vec3 cGreen = vec3(0.42, 0.74, 0.14);
  vec3 cYellow = vec3(0.92, 0.76, 0.10);
  vec3 cOrange = vec3(0.92, 0.38, 0.06);
  vec3 cRed = vec3(0.82, 0.08, 0.08);
  if (t < 0.16) return mix(cBlue, cTeal, t / 0.16);
  if (t < 0.34) return mix(cTeal, cGreen, (t - 0.16) / 0.18);
  if (t < 0.56) return mix(cGreen, cYellow, (t - 0.34) / 0.22);
  if (t < 0.78) return mix(cYellow, cOrange, (t - 0.56) / 0.22);
  return mix(cOrange, cRed, (t - 0.78) / 0.22);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 gUv = ( vGxz - uGO.xy ) * uGO.zw;
vec4 gCol = texture2D( uGround, gUv );
float gd1 = texture2D( uDetail, vGxz * 0.11 ).r;
float gd2 = texture2D( uDetail, vGxz * 0.038 ).g;
float gd3 = texture2D( uDetail, vGxz * 0.0072 ).b;
float gdMicro = texture2D( uDetail, vGxz * 0.34 ).a;
float gdFine = texture2D( uDetail, vGxz * 0.85 + vec2(0.37, 0.19) ).r;
float furrow = 0.965 + 0.035 * sin( vGxz.x * 1.15 + vGxz.y * 0.48 + gd2 * 3.6 );
vec3 dryStraw = vec3( 0.96, 0.89, 0.65 );
vec3 dampLoam = vec3( 0.30, 0.24, 0.16 );
vec3 wornTrack = vec3( 0.44, 0.37, 0.27 );
vec3 mossTurf = vec3( 0.72, 0.98, 0.58 );
vec3 soilTint = mix( dryStraw, mossTurf, smoothstep( 0.18, 0.76, gd2 * 0.7 + gd3 * 0.3 ) );
vec3 gBase = gCol.rgb * soilTint * ( 0.78 + 0.22 * gd1 + 0.20 * gd2 ) * ( 0.88 + 0.24 * gd3 ) * ( 0.90 + 0.20 * gdMicro ) * furrow;
// Tri-octave rotated photographic meadow grass blend visible far across the valley (zero close pop-in ring or tiling)
float isNatural = smoothstep( 0.16, 0.62, gCol.a );
if ( uPhotoGrassReady > 0.001 && isNatural > 0.01 ) {
  vec2 gUvA = vGxz * 0.165;
  vec2 gUvB = mat2( 0.80, -0.60, 0.60, 0.80 ) * ( vGxz * 0.048 ) + vec2( 0.31, 0.73 );
  vec2 gUvC = mat2( 0.54, 0.84, -0.84, 0.54 ) * ( vGxz * 0.018 ) + vec2( 0.62, 0.19 );
  vec3 pgNear = texture2D( uPhotoGrass, gUvA ).rgb;
  vec3 pgMid = texture2D( uPhotoGrass, gUvB ).rgb;
  vec3 pgFar = texture2D( uPhotoGrass, gUvC ).rgb;
  float viewDist = length( vViewPosition );
  float nearMix = 1.0 - smoothstep( 85.0, 340.0, viewDist );
  float midMix = 1.0 - smoothstep( 240.0, 760.0, viewDist );
  vec3 photoCol = mix( pgFar, mix( pgMid, pgNear, nearMix * 0.64 + 0.24 ), midMix * 0.78 + 0.22 );
  // Tint gently by underlying landuse brightness so forests stay deeper than sunny parks/fields
  float landLum = clamp( dot( gCol.rgb, vec3( 0.299, 0.587, 0.114 ) ) * 2.25, 0.56, 1.32 );
  float pgWeight = uPhotoGrassReady * isNatural * mix( 0.56, 0.78, nearMix );
  gBase = mix( gBase, photoCol * landLum * vec3( 0.94, 0.99, 0.88 ), pgWeight );
}
// Organic meandering worn dirt patches, leaf-litter & damp loam ruts inside natural meadows/forests
float rutWave = abs( sin( vGxz.x * 0.095 + gd3 * 4.8 ) * cos( vGxz.y * 0.072 - gd3 * 3.9 ) );
float trackMask = ( 1.0 - smoothstep( 0.02, 0.18, rutWave ) ) * smoothstep( 0.36, 0.78, gd2 ) * isNatural;
float earthPatch = smoothstep( 0.58, 0.89, gd3 ) * isNatural * ( 1.0 - gd1 * 0.32 );
float fineDirt = smoothstep( 0.68, 0.94, gd2 * 0.58 + gd1 * 0.42 ) * isNatural;
vec3 soilCol = mix( dampLoam, wornTrack, gd1 * 0.6 + gdMicro * 0.4 ) * ( 0.84 + 0.32 * gdFine );
gBase = mix( gBase, soilCol, clamp( earthPatch * 0.38 + fineDirt * 0.22 + trackMask * 0.34, 0.0, 0.62 ) );
// Subtle dry straw mottling across open meadow
float strawPatch = smoothstep( 0.60, 0.90, 1.0 - gd2 ) * smoothstep( 0.38, 0.78, gd1 ) * isNatural;
gBase = mix( gBase, vec3( 0.42, 0.38, 0.22 ) * ( 0.86 + 0.28 * gdMicro ), strawPatch * 0.26 );
// Tiny gravel micro-specks tucked into worn dirt & shoulder areas visible well ahead of avatar
float closeDist = 1.0 - smoothstep( 42.0, 145.0, length( vViewPosition ) );
float grit = smoothstep( 0.80, 0.96, gdFine ) * closeDist;
gBase = mix( gBase, vec3( 0.46, 0.45, 0.42 ), grit * ( 0.14 + 0.22 * clamp( trackMask + earthPatch, 0.0, 1.0 ) ) );
// Blend real Geoportal orthophoto aerial imagery with grounded documentary olive-earth tones
if ( uOrthoReady > 0.001 ) {
  vec3 orthoRaw = texture2D( uOrtho, gUv ).rgb;
  float oLum = dot( orthoRaw, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 orthoCol = mix( vec3( oLum ), orthoRaw, 1.04 ) * vec3( 0.92, 0.95, 0.88 );
  vec3 orthoLit = orthoCol * ( 0.84 + 0.20 * gd1 + 0.12 * gd2 ) * ( 0.92 + 0.16 * gdMicro );
  float orthoWeight = uOrthoReady * mix( 0.22, 0.56, smoothstep( 0.08, 0.5, gCol.a ) );
  gBase = mix( gBase, orthoLit, orthoWeight );
}
// Clean sunlit Jurassic limestone on steep slopes (Wzgórze Skała & quarry cliff)
float gRock = ( 1.0 - smoothstep( 0.885, 0.968, vWNor.y ) ) * smoothstep( 0.15, 0.55, gCol.a );
vec3 limestone = mix( vec3( 0.44, 0.43, 0.39 ), vec3( 0.78, 0.75, 0.67 ), gd1 * 0.56 + gd2 * 0.26 + gdMicro * 0.18 );
// Subtle micro-cavity darkening in damp earth & deep forest floor crevices
float cavityOccl = 1.0 - ( 1.0 - gd2 ) * 0.12 * isNatural;
gBase = mix( gBase * cavityOccl, limestone, gRock );
// Shoreline / valley dampness (adjusted to match realistic 226-232 m terrace)
float gWet = 1.0 - smoothstep( 226.4, 229.8, vGy );
gBase *= mix( 1.0, 0.68, gWet );
// Tryb diagnostyczny hipsometrii (F9 / ?terrainDebug=1): rampa 221–296 m + warstwice co 5 m i 20 m
vec3 debugHypsCol = vec3( 0.0 );
if ( uDebugHyps > 0.5 ) {
  vec3 ramp = hypsometryRamp( vGy );
  float shade = 0.72 + 0.38 * clamp( dot( normalize( vWNor ), normalize( vec3( -0.45, 0.78, -0.42 ) ) ), 0.0, 1.0 );
  float dy = max( fwidth( vGy ), 0.035 );
  float c5Dist = abs( fract( vGy / 5.0 + 0.5 ) - 0.5 ) * 5.0;
  float c5Line = 1.0 - smoothstep( dy * 0.55, dy * 1.55, c5Dist );
  float c20Dist = abs( fract( vGy / 20.0 + 0.5 ) - 0.5 ) * 20.0;
  float c20Line = 1.0 - smoothstep( dy * 1.1, dy * 2.6, c20Dist );
  debugHypsCol = ramp * shade;
  debugHypsCol = mix( debugHypsCol, vec3( 0.04, 0.05, 0.07 ), clamp( c5Line * 0.58 + c20Line * 0.42, 0.0, 0.92 ) );
  gBase = mix( gBase, debugHypsCol, 0.88 );
}
diffuseColor.rgb *= gBase;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float hBump = ( gd2 * 0.58 + gd1 * 0.28 + gdMicro * 0.22 + gRock * 1.12 );
vec3 dPosX = dFdx( -vViewPosition );
vec3 dPosY = dFdy( -vViewPosition );
vec3 r1 = cross( dPosY, normal );
vec3 r2 = cross( normal, dPosX );
float fDet = dot( dPosX, r1 );
vec3 vSurfGrad = ( fDet < 0.0 ? -1.0 : 1.0 ) * ( dFdx( hBump ) * r1 + dFdy( hBump ) * r2 );
float bumpDist = 1.0 - smoothstep( 24.0, 102.0, length( vViewPosition ) );
float bumpScale = ( 0.062 + gRock * 0.23 ) * ( 1.0 - gWet * 0.65 ) * bumpDist * ( 1.0 - uDebugHyps * 0.85 );
normal = normalize( max( abs( fDet ), 1e-6 ) * normal - vSurfGrad * bumpScale );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix( 0.95 - 0.09 * gd1 - 0.05 * gdMicro, 0.76, gRock );
roughnessFactor = mix( roughnessFactor, 0.19, gWet * 0.88 );
roughnessFactor = mix( roughnessFactor, 0.92, uDebugHyps );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if ( uDebugHyps > 0.5 ) {
  totalEmissiveRadiance += debugHypsCol * 0.26;
}`,
      );
  };
  mat.customProgramCacheKey = () => 'chelmek_terrain_pbr_v8';
  return mat;
}

export function createWaterMaterial(uniforms: SharedUniforms, isStream = false): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x163d48,
    roughness: isStream ? 0.11 : 0.075,
    metalness: 0.14,
    polygonOffset: isStream,
    polygonOffsetFactor: isStream ? -2 : 0,
    polygonOffsetUnits: isStream ? -8 : 0,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.time;
    shader.uniforms.uSunDir = uniforms.sunDir;
    shader.uniforms.uNight = uniforms.night;
    shader.uniforms.uStream = { value: isStream ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec3 uSunDir;
varying vec2 vWxz;
varying vec3 vViewRight;
varying vec3 vViewUp;
varying vec3 vViewFwd;
varying vec3 vSunView;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vWxz = position.xz;
transformed.y += sin( position.x * 0.34 + uTime * 1.65 ) * 0.022 + cos( position.z * 0.41 - uTime * 1.35 ) * 0.016;
vViewRight = normalize( ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
vViewUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
vViewFwd = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );
vSunView = normalize( ( viewMatrix * vec4( uSunDir, 0.0 ) ).xyz );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uNight;
uniform float uStream;
varying vec2 vWxz;
varying vec3 vViewRight;
varying vec3 vViewUp;
varying vec3 vViewFwd;
varying vec3 vSunView;
float wWave(vec2 p, float t, float flow, out vec2 grad) {
  vec2 q = p + vec2( t * 0.55, t * 0.25 ) * flow;
  float a1 = q.x * 0.72 + q.y * 0.38 + t * 1.55;
  float a2 = q.x * 0.48 - q.y * 0.86 - t * 1.32;
  float a3 = (q.x - q.y) * 1.62 + t * 2.25;
  float a4 = (q.x * 1.35 + q.y * 1.92) - t * 2.75;
  float s1 = sin(a1), c1 = cos(a1);
  float c2 = cos(a2), s2 = sin(a2);
  float s3 = sin(a3), c3 = cos(a3);
  float s4 = sin(a4), c4 = cos(a4);
  grad.x = 0.26 * (0.72 * c1 - 0.48 * s2 + 0.648 * c3 + 0.3375 * c4);
  grad.y = 0.26 * (0.38 * c1 + 0.86 * s2 - 0.648 * c3 + 0.48 * c4);
  return (s1 + c2 + s3 * 0.40 + s4 * 0.25) * 0.28;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 wGrad;
float wv = wWave(vWxz, uTime, uStream, wGrad);
float rippleHi = sin(vWxz.x * 3.4 - vWxz.y * 2.9 + uTime * 3.1) * cos(vWxz.x * 2.7 + vWxz.y * 3.8 - uTime * 2.6);
float distFade = 1.0 - smoothstep( 55.0, 310.0, length( vViewPosition ) );
vec3 deepDay = vec3(0.038, 0.225, 0.365);
vec3 shallowDay = vec3(0.118, 0.465, 0.515);
vec3 deepNight = vec3(0.020, 0.052, 0.112);
vec3 shallowNight = vec3(0.044, 0.104, 0.180);
float waveDepthMix = clamp(0.46 + 0.44 * wv + 0.12 * rippleHi * distFade, 0.0, 1.0);
vec3 waterBody = mix(
  mix(deepDay, shallowDay, waveDepthMix),
  mix(deepNight, shallowNight, waveDepthMix),
  smoothstep(0.15, 0.95, uNight)
);
// Subtle aerated ripple streaks in flowing streams/rivers
float streamCrest = uStream * smoothstep(0.42, 0.76, wv + length(wGrad) * 0.38 + rippleHi * 0.14) * distFade * (1.0 - uNight * 0.7);
diffuseColor.rgb = mix(waterBody, vec3(0.72, 0.83, 0.87), streamCrest * 0.32);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float waveAmp = mix(0.085, 0.24 + uStream * 0.09, distFade);
vec2 microGrad = vec2(
  cos(vWxz.x * 3.4 - vWxz.y * 2.9 + uTime * 3.1),
  -sin(vWxz.x * 2.7 + vWxz.y * 3.8 - uTime * 2.6)
) * (0.045 * distFade);
normal = normalize( vViewRight * (-(wGrad.x * waveAmp + microGrad.x)) + vViewUp + vViewFwd * (-(wGrad.y * waveAmp + microGrad.y)) );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
vec3 vDir = normalize(vViewPosition);
float ndv = max(dot(normal, vDir), 0.0);
float fres = 0.04 + 0.96 * pow(1.0 - ndv, 3.85);
vec3 daySky = vec3(0.50, 0.76, 0.96);
vec3 duskSky = vec3(0.88, 0.59, 0.42);
vec3 nightSky = vec3(0.11, 0.21, 0.38);
float duskMix = smoothstep(0.24, 0.48, uNight) * (1.0 - smoothstep(0.55, 0.95, uNight));
vec3 skyRefl = mix(daySky, nightSky, smoothstep(0.32, 0.95, uNight));
skyRefl = mix(skyRefl, duskSky, duskMix);
vec3 sunV = normalize(vSunView);
vec3 reflV = reflect(-vDir, normal);
float rds = max(dot(reflV, sunV), 0.0);
float sunBroad = pow(rds, 18.0);
float sunGlint = pow(rds, 110.0);
vec3 glintCol = mix(vec3(0.96, 0.94, 0.89), vec3(0.58, 0.74, 1.0), smoothstep(0.55, 0.95, uNight));
glintCol = mix(glintCol, vec3(0.96, 0.70, 0.48), duskMix);
float glintGain = mix(0.38, 0.24, smoothstep(0.55, 0.95, uNight));
totalEmissiveRadiance += skyRefl * fres * (0.38 - 0.12 * uNight)
  + glintCol * (sunBroad * 0.028 + sunGlint * 0.19 * (0.45 + 0.55 * distFade)) * glintGain;`,
      );
  };
  mat.customProgramCacheKey = () => `chelmek_water_pbr_v5_${isStream ? 1 : 0}`;
  return mat;
}
