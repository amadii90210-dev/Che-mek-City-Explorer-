import * as THREE from 'three';
import {
  distToSeg,
  hashNoise,
  insetPoly,
  lastSegT,
  minOrientedBox,
  pointInPoly,
  polyArea,
  polyCentroid,
  SpatialSegmentGrid,
  subdivideLine,
  type OrientedBox,
} from './chelmekData';
import { ChelmekTerrain, type RoadMaskStroke, Surf } from './chelmekTerrain';
import { TexLayer } from './chelmekTextures';
import type { ChelmekWorldData, OsmBuilding, OsmPoint, SharedUniforms } from './chelmekTypes';
import type { FencePack } from './chelmekWorldPack';

export class SurfaceAccumulator {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  lay: number[] = [];
  tint: number[] = [];
  idx: number[] = [];

  v(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    layer: number,
    tint: number[],
  ): void {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    this.lay.push(layer);
    this.tint.push(tint[0], tint[1], tint[2]);
  }

  quad4(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
    nx: number,
    ny: number,
    nz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    u3: number,
    v3: number,
    layer: number,
    tint: number[],
  ): void {
    const base = this.pos.length / 3;
    this.v(x0, y0, z0, nx, ny, nz, u0, v0, layer, tint);
    this.v(x1, y1, z1, nx, ny, nz, u1, v1, layer, tint);
    this.v(x2, y2, z2, nx, ny, nz, u2, v2, layer, tint);
    this.v(x3, y3, z3, nx, ny, nz, u3, v3, layer, tint);
    const ax = x1 - x0;
    const ay = y1 - y0;
    const az = z1 - z0;
    const bx = x2 - x0;
    const by = y2 - y0;
    const bz = z2 - z0;
    const dot = (ay * bz - az * by) * nx + (az * bx - ax * bz) * ny + (ax * by - ay * bx) * nz;
    if (dot >= 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  quad(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
    nx: number,
    ny: number,
    nz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    layer: number,
    tint: number[],
  ): void {
    this.quad4(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, u0, v0, u1, v0, u1, v1, u0, v1, layer, tint);
  }

  tri(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    nx: number,
    ny: number,
    nz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    layer: number,
    tint: number[],
  ): void {
    const base = this.pos.length / 3;
    this.v(x0, y0, z0, nx, ny, nz, u0, v0, layer, tint);
    this.v(x1, y1, z1, nx, ny, nz, u1, v1, layer, tint);
    this.v(x2, y2, z2, nx, ny, nz, u2, v2, layer, tint);
    const ax = x1 - x0;
    const ay = y1 - y0;
    const az = z1 - z0;
    const bx = x2 - x0;
    const by = y2 - y0;
    const bz = z2 - z0;
    const dot = (ay * bz - az * by) * nx + (az * bx - ax * bz) * ny + (ax * by - ay * bx) * nz;
    if (dot >= 0) this.idx.push(base, base + 1, base + 2);
    else this.idx.push(base, base + 2, base + 1);
  }

  geometry(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('fUv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('fLayer', new THREE.Float32BufferAttribute(this.lay, 1));
    geo.setAttribute('fTint', new THREE.Float32BufferAttribute(this.tint, 3));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

export class ChunkedMeshBuilder {
  size: number;
  map = new Map<number, SurfaceAccumulator>();

  constructor(size: number) {
    this.size = size;
  }

  at(x: number, z: number): SurfaceAccumulator {
    const key = (Math.floor(x / this.size) + 512) * 1024 + Math.floor(z / this.size) + 512;
    let acc = this.map.get(key);
    if (!acc) {
      acc = new SurfaceAccumulator();
      this.map.set(key, acc);
    }
    return acc;
  }

  meshes(material: THREE.Material, castShadow: boolean, receiveShadow: boolean): THREE.Group {
    const group = new THREE.Group();
    for (const [key, acc] of this.map) {
      const geo = acc.geometry();
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, material);
      mesh.userData.chunkX = (Math.floor(key / 1024) - 512 + 0.5) * this.size;
      mesh.userData.chunkZ = ((key % 1024) - 512 + 0.5) * this.size;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    return group;
  }
}

export function createWorldSurfaceMaterial(
  facadeTex: THREE.DataArrayTexture,
  uniforms: SharedUniforms,
  polygonOffset = 0,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
  });

  if (polygonOffset) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -polygonOffset;
    mat.polygonOffsetUnits = -4 * polygonOffset;
  }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFacade = { value: facadeTex };
    shader.uniforms.uNight = uniforms.night;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 fUv;
attribute float fLayer;
attribute vec3 fTint;
varying vec2 vFUv;
varying float vFLayer;
varying vec3 vFTint;
varying vec3 vWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFUv = fUv; vFLayer = fLayer; vFTint = fTint; vWorldPos = position;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2DArray uFacade;
uniform float uNight;
varying vec2 vFUv;
varying float vFLayer;
varying vec3 vFTint;
varying vec3 vWorldPos;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec4 fTex = texture( uFacade, vec3( vFUv, floor( vFLayer + 0.5 ) ) );
float fTintW = clamp( fTex.a * 2.0 - 1.0, 0.0, 1.0 );
float fGlassW = clamp( 1.0 - fTex.a * 2.0, 0.0, 1.0 );
float fLit = step( 0.42, fract( sin( dot( floor( vFUv ) + vFTint.xy * 57.0, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) );
float fLum = dot( fTex.rgb, vec3( 0.3, 0.59, 0.11 ) );
// World-space weathering macro breakup so long asphalt roads & plaster walls feel authentically aged
float wMacro = wNoise( vWorldPos.xz * 0.095 + vWorldPos.y * 0.14 );
float wMicro = wNoise( vWorldPos.xz * 0.42 - vWorldPos.y * 0.28 );
float weatherMul = mix( 0.91, 1.11, wMacro * 0.68 + wMicro * 0.32 );
float isRoadLayer = step( 17.5, vFLayer ) * step( vFLayer, 24.5 );
vec3 baseCol = fTex.rgb * mix( vec3( 1.0 ), vFTint, fTintW );
baseCol *= mix( weatherMul, mix( 0.88, 1.14, wMacro * 0.6 + wMicro * 0.4 ), isRoadLayer );
// Subtle dusty road micro-variation without darkening crisp photographic asphalt
float dustPatch = isRoadLayer * smoothstep( 0.64, 0.92, wMacro ) * ( 1.0 - fGlassW );
baseCol = mix( baseCol, vec3( 0.34, 0.33, 0.29 ), dustPatch * 0.11 );
diffuseColor.rgb *= baseCol;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec2 dL = vec2( dFdx( fLum ), dFdy( fLum ) ) * ( 1.0 - fGlassW );
normal = normalize( normal + vec3( -dL.x * 5.2, -dL.y * 2.4, -dL.y * 5.2 ) );`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
float isRoof = step(14.5, vFLayer) * step(vFLayer, 17.5);
float isMetalRoof = step(16.5, vFLayer) * step(vFLayer, 17.5);
float isRoadOrPave = step(17.5, vFLayer) * step(vFLayer, 21.5);
roughnessFactor = mix( roughnessFactor - 0.12 * (1.0 - fLum), 0.70, isRoof * 0.65 );
roughnessFactor = mix( roughnessFactor, 0.48, isMetalRoof * 0.72 );
roughnessFactor = mix( roughnessFactor, 0.90 - 0.12 * fLum, isRoadOrPave * 0.85 );
roughnessFactor = mix( roughnessFactor, 0.16, fGlassW );
metalnessFactor = mix( metalnessFactor, 0.42, isMetalRoof * 0.8 );
metalnessFactor = mix( metalnessFactor, 0.58, fGlassW );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3( 1.0, 0.74, 0.38 ) * ( fGlassW * fLit * uNight * 3.4 );`,
      );
  };
  mat.customProgramCacheKey = () => `chelmek_world_pbr_v3_${polygonOffset}`;
  return mat;
}

const SURFACE_TO_LAYER: Record<string, number> = {
  asphalt: TexLayer.ASPHALT,
  paved: TexLayer.ASPHALT,
  concrete: TexLayer.CONCRETE,
  'concrete:plates': TexLayer.CONCRETE,
  paving_stones: TexLayer.PAVING,
  sett: TexLayer.PAVING,
  cobblestone: TexLayer.PAVING,
  gravel: TexLayer.GRAVEL,
  fine_gravel: TexLayer.GRAVEL,
  compacted: TexLayer.GRAVEL,
  pebblestone: TexLayer.GRAVEL,
  ground: TexLayer.DIRT,
  dirt: TexLayer.DIRT,
  earth: TexLayer.DIRT,
  mud: TexLayer.DIRT,
  grass: TexLayer.DIRT,
  unpaved: TexLayer.DIRT,
  sand: TexLayer.DIRT,
  wood: TexLayer.PLANKS,
};

const TINT_WHITE = [1, 1, 1];
const TINT_PAVING = [0.96, 0.95, 0.93];
const TINT_BRIDGE = [0.82, 0.81, 0.78];
const TINT_RAIL_TOP = [0.32, 0.42, 0.52];
const TINT_BALLAST = [0.88, 0.85, 0.82];
const TINT_RAIL_STEEL = [0.76, 0.78, 0.82];

export interface RoadEntry {
  id: number;
  p: number[];
  y: Float32Array;
  cum: Float32Array;
  half: number;
  k: string;
  sv?: string;
  name?: string;
  drive: boolean;
  bridge: boolean;
  ow: boolean;
  speed: number;
  layer: number;
  yoff: number;
  vlen: number;
  full: boolean;
  val: number;
  tint: number[];
}

export interface BridgeDeck {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ya: number;
  yb: number;
  half: number;
}

export interface RoadNetwork {
  roads: RoadEntry[];
  drive: SpatialSegmentGrid;
  all: SpatialSegmentGrid;
  walk: SpatialSegmentGrid;
  decks: BridgeDeck[];
  deckGrid: SpatialSegmentGrid;
  strokes: RoadMaskStroke[];
}

function cumDistances(pts: number[]): Float32Array {
  const n = pts.length / 2;
  const out = new Float32Array(n);
  let sum = 0;
  for (let i = 1; i < n; i++) {
    sum += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    out[i] = sum;
  }
  return out;
}

export function buildRoadNetwork(world: ChelmekWorldData): RoadNetwork {
  const roads: RoadEntry[] = [];
  for (const r of world.roads) {
    const k = r.k;
    let half = 0;
    let layer: number = TexLayer.ASPHALT;
    let drive = false;
    let yoff = 0.08;
    let vlen = 4;
    let full = false;
    let val: number = Surf.WALK;
    let speed = 5;
    const sf = r.sf !== undefined ? SURFACE_TO_LAYER[r.sf] : undefined;

    if (k === 'secondary' || k === 'primary' || k === 'trunk') {
      half = (r.ln && r.ln >= 3 ? 10 : 7) / 2;
      layer = TexLayer.ASPHALT_E;
      drive = true;
      yoff = 0.088;
      vlen = 8;
      full = true;
      val = Surf.ROAD;
      speed = 14;
    } else if (k === 'tertiary') {
      half = 3;
      layer = TexLayer.ASPHALT_C;
      drive = true;
      yoff = 0.088;
      vlen = 8;
      full = true;
      val = Surf.ROAD;
      speed = 12.5;
    } else if (k === 'residential' || k === 'unclassified' || k === 'living_street') {
      half = 2.5;
      layer = sf ?? TexLayer.ASPHALT;
      drive = true;
      yoff = 0.088;
      val = Surf.ROAD;
      speed = 9;
    } else if (k === 'service') {
      half = r.sv === 'driveway' ? 1.4 : r.sv === 'parking_aisle' ? 2.3 : 1.7;
      layer = sf ?? TexLayer.ASPHALT;
      drive = true;
      yoff = 0.088;
      val = Surf.ROAD;
      speed = 5;
    } else if (k === 'track') {
      half = 1.4;
      layer = sf ?? TexLayer.DIRT;
      drive = true;
      yoff = 0.08;
      val = Surf.DIRT;
      speed = 5;
    } else if (k === 'pedestrian') {
      half = 2.5;
      layer = sf ?? TexLayer.PAVING;
      yoff = 0.095;
    } else if (k === 'footway') {
      if (r.ft === 'crossing') continue;
      half = (r.w || 1.9) / 2;
      layer = sf ?? TexLayer.PAVING;
      yoff = 0.095;
    } else if (k === 'path' || k === 'bridleway') {
      half = (r.w || 1.3) / 2;
      layer = sf ?? TexLayer.DIRT;
      yoff = 0.08;
      val = Surf.DIRT;
    } else if (k === 'cycleway') {
      half = 1.2;
      layer = TexLayer.CYCLE;
      yoff = 0.095;
    } else if (k === 'steps') {
      half = 0.9;
      layer = TexLayer.STEPS;
      yoff = 0.095;
      vlen = 2.4;
      full = true;
    } else if (k === 'platform') {
      half = 1.5;
      layer = TexLayer.CONCRETE;
      yoff = 0.45;
    } else if (k === 'pier') {
      half = 1.2;
      layer = TexLayer.PLANKS;
      yoff = 0.5;
    } else {
      continue;
    }

    if (half < 0.35) half = 0.35;
    if (layer === TexLayer.DIRT) {
      full = true;
      vlen = 4;
      if (val === Surf.ROAD) val = Surf.DIRT;
    }

    const pts = subdivideLine(r.p, 6);
    const n = pts.length / 2;
    if (n < 2) continue;
    const tintVal = 0.9 + 0.2 * (((roads.length * 37) % 10) / 10);
    roads.push({
      id: roads.length,
      p: pts,
      y: new Float32Array(n),
      cum: new Float32Array(n),
      half,
      k,
      sv: r.sv,
      name: r.n,
      drive,
      bridge: !!r.br || k === 'pier',
      ow: !!r.ow,
      speed: r.ms ? r.ms / 3.6 : speed,
      layer,
      yoff,
      vlen,
      full,
      val,
      tint: [tintVal, tintVal, tintVal],
    });
  }

  const strokes: RoadMaskStroke[] = [];
  for (const r of roads) if (!r.drive) strokes.push({ p: r.p, half: r.half, val: r.val, bridge: r.bridge, buffer: 0.85 });
  for (const r of world.rails) strokes.push({ p: r.p, half: 2.8, val: Surf.RAIL, bridge: !!r.br, buffer: 1.25 });
  for (const r of roads) if (r.drive) strokes.push({ p: r.p, half: r.half, val: r.val, bridge: r.bridge, buffer: 1.25 });

  return {
    roads,
    drive: new SpatialSegmentGrid(48),
    all: new SpatialSegmentGrid(48),
    walk: new SpatialSegmentGrid(48),
    decks: [],
    deckGrid: new SpatialSegmentGrid(48),
    strokes,
  };
}

function buildRibbon(
  chunks: ChunkedMeshBuilder,
  pts: number[],
  ys: Float32Array,
  half: number,
  layer: number,
  tint: number[],
  vlen: number,
  fullU: boolean,
  terrain: ChelmekTerrain | null,
  yoff: number,
  cum: Float32Array,
): void {
  const n = pts.length / 2;
  if (n < 2) return;
  let plx = 0,
    plz = 0,
    prx = 0,
    prz = 0,
    ply = 0,
    pry = 0;
  const uSpan = fullU ? 1 : (2 * half) / 4;

  for (let i = 0; i < n; i++) {
    const x = pts[i * 2];
    const z = pts[i * 2 + 1];
    const ax = i > 0 ? pts[i * 2 - 2] : x;
    const az = i > 0 ? pts[i * 2 - 1] : z;
    const bx = i < n - 1 ? pts[i * 2 + 2] : x;
    const bz = i < n - 1 ? pts[i * 2 + 3] : z;
    let tx = bx - ax;
    let tz = bz - az;
    const tlen = Math.hypot(tx, tz) || 1;
    tx /= tlen;
    tz /= tlen;
    let miter = 1;
    if (i > 0 && i < n - 1) {
      let d1x = x - ax;
      let d1z = z - az;
      const l1 = Math.hypot(d1x, d1z) || 1;
      d1x /= l1;
      d1z /= l1;
      miter = 1 / Math.max(0.5, d1x * tx + d1z * tz);
    }
    const nx = -tz * half * miter;
    const nz = tx * half * miter;
    const lx = x + nx;
    const lz = z + nz;
    const rx = x - nx;
    const rz = z - nz;
    const ly = terrain ? terrain.hu(lx, lz) + yoff : ys[i];
    const ry = terrain ? terrain.hu(rx, rz) + yoff : ys[i];
    if (i > 0) {
      chunks
        .at((x + ax) / 2, (z + az) / 2)
        .quad(plx, ply, plz, prx, pry, prz, rx, ry, rz, lx, ly, lz, 0, 1, 0, 0, cum[i - 1] / vlen, uSpan, cum[i] / vlen, layer, tint);
    }
    plx = lx;
    plz = lz;
    prx = rx;
    prz = rz;
    ply = ly;
    pry = ry;
  }
}

/**
 * Buduje klinowe przejścia (1,5 m) na poboczach dróg, wtapiając krawędź jezdni/pobocza
 * miękko w nachylony teren po reprojekcji hipsometrii.
 */
function buildRoadShoulderWedges(
  chunks: ChunkedMeshBuilder,
  pts: number[],
  innerHalf: number,
  wedgeWidth: number,
  layer: number,
  tint: number[],
  vlen: number,
  terrain: ChelmekTerrain,
  innerYoff: number,
  cum: Float32Array,
): void {
  const n = pts.length / 2;
  const outerHalf = innerHalf + wedgeWidth;
  for (const side of [-1, 1]) {
    let pix = 0,
      piz = 0,
      piy = 0,
      pox = 0,
      poz = 0,
      poy = 0;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2];
      const z = pts[i * 2 + 1];
      const ax = i > 0 ? pts[(i - 1) * 2] : x;
      const az = i > 0 ? pts[(i - 1) * 2 + 1] : z;
      const bx = i < n - 1 ? pts[(i + 1) * 2] : x;
      const bz = i < n - 1 ? pts[(i + 1) * 2 + 1] : z;
      let tx = bx - ax;
      let tz = bz - az;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const nx = -tz * side;
      const nz = tx * side;
      const ix = x + nx * innerHalf;
      const iz = z + nz * innerHalf;
      const ox = x + nx * outerHalf;
      const oz = z + nz * outerHalf;
      const iy = terrain.hu(ix, iz) + innerYoff;
      const oy = Math.min(iy - 0.08, terrain.h(ox, oz) - 0.14);
      if (i > 0) {
        const acc = chunks.at((x + ax) * 0.5, (z + az) * 0.5);
        if (side > 0) {
          acc.quad(pix, piy, piz, pox, poy, poz, ox, oy, oz, ix, iy, iz, 0, 1, 0, 0, cum[i - 1] / vlen, 0.5, cum[i] / vlen, layer, tint);
        } else {
          acc.quad(pox, poy, poz, pix, piy, piz, ix, iy, iz, ox, oy, oz, 0, 1, 0, 0, cum[i - 1] / vlen, 0.5, cum[i] / vlen, layer, tint);
        }
      }
      pix = ix;
      piz = iz;
      piy = iy;
      pox = ox;
      poz = oz;
      poy = oy;
    }
  }
}

function buildBridgeStructure(
  chunks: ChunkedMeshBuilder,
  pts: number[],
  ys: Float32Array,
  half: number,
  cum: Float32Array,
  terrain: ChelmekTerrain,
  isRail = false,
): void {
  const n = pts.length / 2;
  if (n < 2) return;
  const depth = isRail ? 0.85 : 0.68;
  const railH = isRail ? 1.25 : 1.1;
  const edge = half + 0.38;
  const totalLen = cum[n - 1];
  const hasSteelArch = totalLen > 22;

  for (let i = 1; i < n; i++) {
    const ax = pts[(i - 1) * 2];
    const az = pts[(i - 1) * 2 + 1];
    const bx = pts[i * 2];
    const bz = pts[i * 2 + 1];
    const ya = ys[i - 1];
    const yb = ys[i];
    let dx = bx - ax;
    let dz = bz - az;
    const dlen = Math.hypot(dx, dz) || 1;
    dx /= dlen;
    dz /= dlen;
    const nx = -dz;
    const nz = dx;
    const acc = chunks.at((ax + bx) / 2, (az + bz) / 2);
    const v0 = cum[i - 1] / 3;
    const v1 = cum[i] / 3;

    for (const s of [1, -1]) {
      const ox = nx * edge * s;
      const oz = nz * edge * s;
      // Primary deck fascia edge beam
      acc.quad(ax + ox, ya - depth, az + oz, bx + ox, yb - depth, bz + oz, bx + ox, yb + 0.08, bz + oz, ax + ox, ya + 0.08, az + oz, nx * s, 0, nz * s, 0, v0, 0.3, v1, TexLayer.CONCRETE, TINT_BRIDGE);
      // Top handrail & safety mesh
      acc.quad(ax + ox, ya + railH - 0.12, az + oz, bx + ox, yb + railH - 0.12, bz + oz, bx + ox, yb + railH, bz + oz, ax + ox, ya + railH, az + oz, nx * s, 0, nz * s, 0, v0, 0.1, v1, TexLayer.CONCRETE, TINT_RAIL_TOP);
      acc.quad(ax + ox, ya + railH - 0.12, az + oz, ax + ox, ya + railH, az + oz, bx + ox, yb + railH, bz + oz, bx + ox, yb + railH - 0.12, bz + oz, -nx * s, 0, -nz * s, 0, v0, 0.1, v1, TexLayer.CONCRETE, TINT_RAIL_TOP);
      // Continuous crash barrier plinth
      acc.quad(ax + ox, ya + 0.05, az + oz, bx + ox, yb + 0.05, bz + oz, bx + ox, yb + 0.35, bz + oz, ax + ox, ya + 0.35, az + oz, nx * s, 0, nz * s, 0, v0, 0.15, v1, TexLayer.CONCRETE, TINT_BRIDGE);

      // Inner Jersey safety barrier between driving deck and pedestrian walkway
      const jx = nx * (edge - 0.28) * s;
      const jz = nz * (edge - 0.28) * s;
      acc.quad(ax + jx, ya + 0.05, az + jz, bx + jx, yb + 0.05, bz + jz, bx + jx, yb + 0.58, bz + jz, ax + jx, ya + 0.58, az + jz, nx * s, 0, nz * s, 0, v0, 0.25, v1, TexLayer.CONCRETE, TINT_BRIDGE);

      // Heavy longitudinal steel box girder beneath the deck
      const gx = nx * (edge - 0.5) * s;
      const gz = nz * (edge - 0.5) * s;
      acc.quad(ax + gx, ya - depth - 0.35, az + gz, bx + gx, yb - depth - 0.35, bz + gz, bx + gx, yb - depth, bz + gz, ax + gx, ya - depth, az + gz, nx * s, 0, nz * s, 0, v0, 0.35, v1, TexLayer.CONCRETE, TINT_RAIL_STEEL);

      // Steel arch truss superstructure for spans > 22m
      if (hasSteelArch) {
        const t0 = cum[i - 1] / totalLen;
        const t1 = cum[i] / totalLen;
        const archY0 = ya + 1.1 + Math.sin(t0 * Math.PI) * 4.8;
        const archY1 = yb + 1.1 + Math.sin(t1 * Math.PI) * 4.8;
        // Upper arch steel tubular chord
        acc.quad(ax + ox, archY0, az + oz, bx + ox, archY1, bz + oz, bx + ox, archY1 + 0.26, bz + oz, ax + ox, archY0 + 0.26, az + oz, nx * s, 0, nz * s, 0, v0, 0.2, v1, TexLayer.CONCRETE, TINT_RAIL_STEEL);
        acc.quad(bx + ox, archY1, bz + oz, ax + ox, archY0, az + oz, ax + ox, archY0 + 0.26, az + oz, bx + ox, archY1 + 0.26, bz + oz, -nx * s, 0, -nz * s, 0, v0, 0.2, v1, TexLayer.CONCRETE, TINT_RAIL_STEEL);
        // Vertical steel hanger cable/rod every ~3m
        if (cum[i] % 3.2 < 1.5 && archY1 - yb > 1.4) {
          const rx = bx + ox;
          const rz = bz + oz;
          const rw = 0.05;
          acc.quad(rx - rw, yb + 0.2, rz - rw, rx + rw, yb + 0.2, rz + rw, rx + rw, archY1, rz + rw, rx - rw, archY1, rz - rw, 0, 0, 1, 0, 0, 0.1, 1, TexLayer.CONCRETE, TINT_RAIL_STEEL);
        }
      }
    }
    // Bottom soffit slab
    acc.quad(ax - nx * edge, ya - depth, az - nz * edge, ax + nx * edge, ya - depth, az + nz * edge, bx + nx * edge, yb - depth, bz + nz * edge, bx - nx * edge, yb - depth, bz - nz * edge, 0, -1, 0, 0, v0, 1, v1, TexLayer.CONCRETE, TINT_BRIDGE);

    // Bridge approach pylons with safety beacons at bridge abutments (start & end)
    if (i === 1 || i === n - 1) {
      const px = i === 1 ? ax : bx;
      const pz = i === 1 ? az : bz;
      const py = i === 1 ? ya : yb;
      for (const s of [1, -1]) {
        const pox = px + nx * (edge + 0.25) * s;
        const poz = pz + nz * (edge + 0.25) * s;
        const pw = 0.28;
        // Pylon body
        acc.quad(pox - pw, py, poz - pw, pox + pw, py, poz + pw, pox + pw, py + 2.3, poz + pw, pox - pw, py + 2.3, poz - pw, 0, 0, 1, 0, 0, 0.5, 2, TexLayer.CONCRETE, TINT_BRIDGE);
        // Warning beacon reflector top
        acc.quad(pox - pw * 0.7, py + 2.3, poz - pw * 0.7, pox + pw * 0.7, py + 2.3, poz + pw * 0.7, pox + pw * 0.7, py + 2.6, poz + pw * 0.7, pox - pw * 0.7, py + 2.6, poz - pw * 0.7, 0, 0, 1, 0, 0, 0.3, 0.3, TexLayer.CONCRETE, [1.0, 0.82, 0.15]);
      }
    }
  }

  // Reinforced concrete bridge piers with hydrodynamic cutwaters
  const pierStep = totalLen > 28 ? 16 : 10;
  let nextDist = Math.min(8, totalLen * 0.35);
  for (let i = 0; i < n; i++) {
    if (i > 0 && i < n - 1 && cum[i] < nextDist) continue;
    if (i > 0 && i < n - 1) nextDist = cum[i] + pierStep;
    const px = pts[i * 2];
    const pz = pts[i * 2 + 1];
    const topY = ys[i] - depth + 0.05;
    const botY = terrain.h(px, pz) - 1.6;
    if (topY - botY < 0.4) continue;
    const ax = i > 0 ? pts[i * 2 - 2] : px;
    const az = i > 0 ? pts[i * 2 - 1] : pz;
    const bx = i < n - 1 ? pts[i * 2 + 2] : px;
    const bz = i < n - 1 ? pts[i * 2 + 3] : pz;
    let dx = bx - ax;
    let dz = bz - az;
    const dlen = Math.hypot(dx, dz) || 1;
    dx /= dlen;
    dz /= dlen;
    const nx = -dz;
    const nz = dx;
    const pw = Math.max(0.55, half * 0.7);
    const pd = 0.52;
    const acc = chunks.at(px, pz);
    // Pier cap head (bearing pads)
    const capY = topY - 0.25;
    const cw = pw + 0.22;
    const cd = pd + 0.15;
    acc.quad(px - nx * cw - dx * cd, capY, pz - nz * cw - dz * cd, px + nx * cw - dx * cd, capY, pz + nz * cw - dz * cd, px + nx * cw + dx * cd, topY, pz + nz * cw + dz * cd, px - nx * cw + dx * cd, topY, pz - nz * cw + dz * cd, 0, 1, 0, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_BRIDGE);

    // Main octagonal/cutwater pier shaft
    const x0 = px - nx * pw - dx * pd;
    const z0 = pz - nz * pw - dz * pd;
    const x1 = px + nx * pw - dx * pd;
    const z1 = pz + nz * pw - dz * pd;
    const x2 = px + nx * pw + dx * pd;
    const z2 = pz + nz * pw + dz * pd;
    const x3 = px - nx * pw + dx * pd;
    const z3 = pz - nz * pw + dz * pd;
    acc.quad(x0, botY, z0, x1, botY, z1, x1, topY, z1, x0, topY, z0, -dx, 0, -dz, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_BRIDGE);
    acc.quad(x1, botY, z1, x2, botY, z2, x2, topY, z2, x1, topY, z1, nx, 0, nz, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_BRIDGE);
    acc.quad(x2, botY, z2, x3, botY, z3, x3, topY, z3, x2, topY, z2, dx, 0, dz, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_BRIDGE);
    acc.quad(x3, botY, z3, x0, botY, z0, x0, topY, z0, x3, topY, z3, -nx, 0, -nz, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_BRIDGE);
  }
}

function buildRailBallastAndRails(
  chunks: ChunkedMeshBuilder,
  pts: number[],
  ys: Float32Array,
  cum: Float32Array,
  terrain: ChelmekTerrain,
  isBridge: boolean,
): void {
  const n = pts.length / 2;
  if (n < 2) return;
  const inner = 1.75;
  const outer = 4.2;

  for (let i = 1; i < n; i++) {
    const ax = pts[(i - 1) * 2];
    const az = pts[(i - 1) * 2 + 1];
    const bx = pts[i * 2];
    const bz = pts[i * 2 + 1];
    let dx = bx - ax;
    let dz = bz - az;
    const dlen = Math.hypot(dx, dz) || 1;
    dx /= dlen;
    dz /= dlen;
    const nx = -dz;
    const nz = dx;
    const ya = isBridge ? ys[i - 1] : terrain.hu(ax, az) + 0.34;
    const yb = isBridge ? ys[i] : terrain.hu(bx, bz) + 0.34;
    const acc = chunks.at((ax + bx) / 2, (az + bz) / 2);
    const v0 = cum[i - 1] / 3;
    const v1 = cum[i] / 3;

    if (!isBridge) {
      for (const s of [1, -1]) {
        const ix0 = ax + nx * inner * s;
        const iz0 = az + nz * inner * s;
        const ix1 = bx + nx * inner * s;
        const iz1 = bz + nz * inner * s;
        const ox0 = ax + nx * outer * s;
        const oz0 = az + nz * outer * s;
        const ox1 = bx + nx * outer * s;
        const oz1 = bz + nz * outer * s;
        const oy0 = Math.min(ya - 0.3, terrain.hu(ox0, oz0) - 0.15);
        const oy1 = Math.min(yb - 0.3, terrain.hu(ox1, oz1) - 0.15);
        acc.quad(ox0, oy0, oz0, ox1, oy1, oz1, ix1, yb - 0.02, iz1, ix0, ya - 0.02, iz0, nx * s * 0.6, 0.8, nz * s * 0.6, 0, v0, 1, v1, TexLayer.BALLAST, TINT_BALLAST);
      }
    }
    for (const rOff of [-0.72, 0.72]) {
      const rx0 = ax + nx * rOff;
      const rz0 = az + nz * rOff;
      const rx1 = bx + nx * rOff;
      const rz1 = bz + nz * rOff;
      const rw = 0.045;
      const rh = 0.09;
      acc.quad(rx0 - nx * rw, ya + rh, rz0 - nz * rw, rx0 + nx * rw, ya + rh, rz0 + nz * rw, rx1 + nx * rw, yb + rh, rz1 + nz * rw, rx1 - nx * rw, yb + rh, rz1 - nz * rw, 0, 1, 0, 0, v0, 0.1, v1, TexLayer.CONCRETE, TINT_RAIL_STEEL);
    }
  }
}

const SIDEWALK_SURFS: Record<number, number> = {
  [Surf.YARD]: 1,
  [Surf.PAVED]: 1,
  [Surf.PARKING]: 1,
  [Surf.BUILDING]: 1,
  [Surf.PARK]: 1,
  [Surf.PLAY]: 1,
  [Surf.PITCH]: 1,
  [Surf.CEMETERY]: 1,
};

export function buildRoadsAndRails(
  net: RoadNetwork,
  world: ChelmekWorldData,
  terrain: ChelmekTerrain,
  chunks: ChunkedMeshBuilder,
  shoulderChunks?: ChunkedMeshBuilder,
  pathChunks?: ChunkedMeshBuilder,
): void {
  const drive = net.drive;
  const all = net.all;
  const walk = net.walk;
  const shC = shoulderChunks ?? chunks;
  const paC = pathChunks ?? chunks;

  for (const r of net.roads) {
    const n = r.p.length / 2;
    r.cum = cumDistances(r.p);
    const total = r.cum[n - 1];
    const y0 = terrain.hu(r.p[0], r.p[1]);
    const y1 = terrain.hu(r.p[n * 2 - 2], r.p[n * 2 - 1]);
    for (let i = 0; i < n; i++) {
      const t = total > 0 ? r.cum[i] / total : 0;
      const arch = r.bridge ? Math.sin(t * Math.PI) * Math.min(1.4, total * 0.03) + 0.45 : 0;
      r.y[i] = (r.bridge ? y0 + (y1 - y0) * t + arch : terrain.hu(r.p[i * 2], r.p[i * 2 + 1])) + r.yoff;
    }
    for (let i = 0; i + 1 < n; i++) {
      const p = i * 2;
      const id = r.id * 4096 + i;
      all.add(r.p[p], r.p[p + 1], r.p[p + 2], r.p[p + 3], id);
      if (r.drive) drive.add(r.p[p], r.p[p + 1], r.p[p + 2], r.p[p + 3], id);
      else walk.add(r.p[p], r.p[p + 1], r.p[p + 2], r.p[p + 3], id);
      if (r.bridge) {
        net.decks.push({
          ax: r.p[p],
          az: r.p[p + 1],
          bx: r.p[p + 2],
          bz: r.p[p + 3],
          ya: r.y[i],
          yb: r.y[i + 1],
          half: r.half + 0.35,
        });
        net.deckGrid.add(r.p[p], r.p[p + 1], r.p[p + 2], r.p[p + 3], net.decks.length - 1);
      }
    }
    const targetChunk = r.drive ? chunks : r.yoff >= 0.095 ? paC : shC;
    buildRibbon(targetChunk, r.p, r.y, r.half, r.layer, r.tint, r.vlen, r.full, r.bridge ? null : terrain, r.yoff, r.cum);
    if (!r.bridge && r.drive && (r.k === 'secondary' || r.k === 'primary' || r.k === 'trunk' || r.k === 'tertiary' || r.k === 'residential')) {
      buildRibbon(shC, r.p, r.y, r.half + 1.1, TexLayer.GRAVEL, TINT_BALLAST, 4, true, terrain, 0.08, r.cum);
      buildRoadShoulderWedges(shC, r.p, r.half + 1.05, 1.5, TexLayer.GRAVEL, TINT_BALLAST, 4, terrain, 0.075, r.cum);
    } else if (!r.bridge && r.drive && (r.k === 'unclassified' || r.k === 'living_street')) {
      buildRoadShoulderWedges(shC, r.p, r.half, 1.5, TexLayer.GRAVEL, TINT_BALLAST, 4, terrain, r.yoff - 0.01, r.cum);
    }
    if (r.bridge) buildBridgeStructure(chunks, r.p, r.y, r.half, r.cum, terrain, false);
  }

  // Round road endcaps
  for (const r of net.roads) {
    if (!r.drive || r.bridge) continue;
    if (r.layer !== TexLayer.ASPHALT && r.layer !== TexLayer.ASPHALT_C && r.layer !== TexLayer.ASPHALT_E) continue;
    for (const endIdx of [0, r.p.length / 2 - 1]) {
      const cx = r.p[endIdx * 2];
      const cz = r.p[endIdx * 2 + 1];
      const cy = terrain.hu(cx, cz) + r.yoff;
      const acc = chunks.at(cx, cz);
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2;
        const a1 = ((i + 1) / 12) * Math.PI * 2;
        const ax = cx + Math.cos(a0) * r.half;
        const az = cz + Math.sin(a0) * r.half;
        const bx = cx + Math.cos(a1) * r.half;
        const bz = cz + Math.sin(a1) * r.half;
        acc.tri(
          cx,
          cy,
          cz,
          ax,
          terrain.hu(ax, az) + r.yoff,
          az,
          bx,
          terrain.hu(bx, bz) + r.yoff,
          bz,
          0,
          1,
          0,
          cx / 4,
          cz / 4,
          ax / 4,
          az / 4,
          bx / 4,
          bz / 4,
          TexLayer.ASPHALT,
          r.tint,
        );
      }
    }
  }

  // Sidewalks & concrete curbs (Priority 2/3)
  const swW = 1.85;
  const curbH = 0.14;
  for (const r of net.roads) {
    if (
      r.bridge ||
      !(r.k === 'secondary' || r.k === 'tertiary' || r.k === 'residential' || r.k === 'living_street' || r.k === 'unclassified')
    ) {
      continue;
    }
    const n = r.p.length / 2;
    for (const s of [1, -1]) {
      let prev: number[] | null = null;
      for (let i = 0; i < n; i++) {
        const x = r.p[i * 2];
        const z = r.p[i * 2 + 1];
        const ax = i > 0 ? r.p[i * 2 - 2] : x;
        const az = i > 0 ? r.p[i * 2 - 1] : z;
        const bx = i < n - 1 ? r.p[i * 2 + 2] : x;
        const bz = i < n - 1 ? r.p[i * 2 + 3] : z;
        let dx = bx - ax;
        let dz = bz - az;
        const dlen = Math.hypot(dx, dz) || 1;
        dx /= dlen;
        dz /= dlen;
        const nx = -dz * s;
        const nz = dx * s;
        const ix = x + nx * r.half;
        const iz = z + nz * r.half;
        const ox = x + nx * (r.half + swW);
        const oz = z + nz * (r.half + swW);
        const mx = x + nx * (r.half + swW / 2);
        const mz = z + nz * (r.half + swW / 2);

        let allow = !!(
          SIDEWALK_SURFS[terrain.surf(x + nx * (r.half + 9), z + nz * (r.half + 9))] ||
          SIDEWALK_SURFS[terrain.surf(x + nx * (r.half + 4.5), z + nz * (r.half + 4.5))]
        );
        if (allow && walk.nearest(mx, mz, 3.2) >= 0) allow = false;
        if (allow) {
          drive.near(mx, mz, 8, (segIdx) => {
            if (!allow) return;
            const off = segIdx * 5;
            const rid = Math.floor(drive.s[off + 4] / 4096);
            if (rid !== r.id && distToSeg(mx, mz, drive.s[off], drive.s[off + 1], drive.s[off + 2], drive.s[off + 3]) < net.roads[rid].half + 0.5) {
              allow = false;
            }
          });
        }
        if (!allow) {
          prev = null;
          continue;
        }
        const iy = terrain.hu(ix, iz) + r.yoff;
        const oy = terrain.hu(ox, oz) + r.yoff + curbH;
        if (prev) {
          const acc = paC.at(x, z);
          const curbAcc = shC.at(x, z);
          const v0 = r.cum[i - 1] / 2;
          const v1 = r.cum[i] / 2;
          acc.quad(prev[0], prev[2] + curbH, prev[1], prev[3], prev[5], prev[4], ox, oy, oz, ix, iy + curbH, iz, 0, 1, 0, 0, v0, swW / 2, v1, TexLayer.PAVING, TINT_PAVING);
          curbAcc.quad(prev[0], prev[2], prev[1], prev[0], prev[2] + curbH, prev[1], ix, iy + curbH, iz, ix, iy, iz, -nx, 0, -nz, 0, v0, 0.1, v1, TexLayer.CONCRETE, TINT_WHITE);
        }
        prev = [ix, iz, iy, ox, oz, oy];
      }
    }
  }

  // Zebra crossings
  for (const pt of world.points) {
    if (pt.k !== 'crossing') continue;
    const segIdx = drive.nearest(pt.x, pt.z, 5);
    if (segIdx < 0) continue;
    const off = segIdx * 5;
    const r = net.roads[Math.floor(drive.s[off + 4] / 4096)];
    if (r.layer === TexLayer.DIRT) continue;
    let dx = drive.s[off + 2] - drive.s[off];
    let dz = drive.s[off + 3] - drive.s[off + 1];
    const dlen = Math.hypot(dx, dz) || 1;
    dx /= dlen;
    dz /= dlen;
    const cx = drive.s[off] + (drive.s[off + 2] - drive.s[off]) * drive.nt;
    const cz = drive.s[off + 1] + (drive.s[off + 3] - drive.s[off + 1]) * drive.nt;
    const hx = -dz * r.half;
    const hz = dx * r.half;
    const zx = dx * 1.8;
    const zz = dz * 1.8;
    const zy = terrain.hu(cx, cz) + r.yoff + 0.01;
    paC
      .at(cx, cz)
      .quad(cx + hx - zx, zy, cz + hz - zz, cx - hx - zx, zy, cz - hz - zz, cx - hx + zx, zy, cz - hz + zz, cx + hx + zx, zy, cz + hz + zz, 0, 1, 0, 0, 0, 1, 1, TexLayer.ZEBRA, TINT_WHITE);
  }

  // Railways
  for (const rail of world.rails) {
    const pts = subdivideLine(rail.p, 8);
    const n = pts.length / 2;
    if (n < 2) continue;
    const cum = cumDistances(pts);
    const ys = new Float32Array(n);
    const y0 = terrain.hu(pts[0], pts[1]);
    const y1 = terrain.hu(pts[n * 2 - 2], pts[n * 2 - 1]);
    if (rail.br) {
      for (let i = 0; i < n; i++) {
        ys[i] = y0 + (y1 - y0) * (cum[i] / (cum[n - 1] || 1)) + 0.4;
      }
      for (let i = 0; i + 1 < n; i++) {
        const p = i * 2;
        net.decks.push({
          ax: pts[p],
          az: pts[p + 1],
          bx: pts[p + 2],
          bz: pts[p + 3],
          ya: ys[i],
          yb: ys[i + 1],
          half: 2.2,
        });
        net.deckGrid.add(pts[p], pts[p + 1], pts[p + 2], pts[p + 3], net.decks.length - 1);
      }
      buildBridgeStructure(chunks, pts, ys, 1.8, cum, terrain, true);
    }
    buildRibbon(chunks, pts, ys, 1.75, TexLayer.RAIL, TINT_WHITE, 2.4, true, rail.br ? null : terrain, 0.34, cum);
    buildRailBallastAndRails(chunks, pts, ys, cum, terrain, !!rail.br);
  }
}

export function buildStreamsGeometry(world: ChelmekWorldData, terrain: ChelmekTerrain): THREE.BufferGeometry | null {
  const acc = new SurfaceAccumulator();
  for (const st of world.streams) {
    if (st.tn) continue;
    const half = st.k === 'stream' ? 1.15 : st.k === 'ditch' || st.k === 'drain' ? 0.55 : 2.8;
    const pts = subdivideLine(st.p, 6);
    const n = pts.length / 2;
    let plx = 0,
      plz = 0,
      prx = 0,
      prz = 0,
      prevOk = false;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2];
      const z = pts[i * 2 + 1];
      const ax = i > 0 ? pts[i * 2 - 2] : x;
      const az = i > 0 ? pts[i * 2 - 1] : z;
      const bx = i < n - 1 ? pts[i * 2 + 2] : x;
      const bz = i < n - 1 ? pts[i * 2 + 3] : z;
      let dx = bx - ax;
      let dz = bz - az;
      const dlen = Math.hypot(dx, dz) || 1;
      dx /= dlen;
      dz /= dlen;
      const lx = x - dz * half;
      const lz = z + dx * half;
      const rx = x + dz * half;
      const rz = z - dx * half;
      const s = terrain.surf(x, z);
      const ok = s !== Surf.WATER && s !== Surf.ROAD && s !== Surf.BUILDING;
      if (i > 0 && ok && prevOk) {
        acc.quad(
          plx,
          terrain.h(plx, plz) + 0.06,
          plz,
          prx,
          terrain.h(prx, prz) + 0.06,
          prz,
          rx,
          terrain.h(rx, rz) + 0.06,
          rz,
          lx,
          terrain.h(lx, lz) + 0.06,
          lz,
          0,
          1,
          0,
          0,
          0,
          1,
          1,
          0,
          TINT_WHITE,
        );
      }
      plx = lx;
      plz = lz;
      prx = rx;
      prz = rz;
      prevOk = ok;
    }
  }
  return acc.geometry();
}

export function buildStreamMeshes(
  world: ChelmekWorldData,
  terrain: ChelmekTerrain,
  material: THREE.Material,
  chunkSize = 384,
): THREE.Group {
  const chunks = new ChunkedMeshBuilder(chunkSize);
  for (const st of world.streams) {
    if (st.tn) continue;
    const half = st.k === 'stream' ? 1.15 : st.k === 'ditch' || st.k === 'drain' ? 0.55 : 2.8;
    const pts = subdivideLine(st.p, 6);
    const n = pts.length / 2;
    let plx = 0,
      plz = 0,
      prx = 0,
      prz = 0,
      prevOk = false;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2];
      const z = pts[i * 2 + 1];
      const ax = i > 0 ? pts[i * 2 - 2] : x;
      const az = i > 0 ? pts[i * 2 - 1] : z;
      const bx = i < n - 1 ? pts[i * 2 + 2] : x;
      const bz = i < n - 1 ? pts[i * 2 + 3] : z;
      let dx = bx - ax;
      let dz = bz - az;
      const dlen = Math.hypot(dx, dz) || 1;
      dx /= dlen;
      dz /= dlen;
      const lx = x - dz * half;
      const lz = z + dx * half;
      const rx = x + dz * half;
      const rz = z - dx * half;
      const s = terrain.surf(x, z);
      const ok = s !== Surf.WATER && s !== Surf.ROAD && s !== Surf.BUILDING;
      if (i > 0 && ok && prevOk) {
        chunks.at(x, z).quad(
          plx,
          terrain.h(plx, plz) + 0.06,
          plz,
          prx,
          terrain.h(prx, prz) + 0.06,
          prz,
          rx,
          terrain.h(rx, rz) + 0.06,
          rz,
          lx,
          terrain.h(lx, lz) + 0.06,
          lz,
          0,
          1,
          0,
          0,
          0,
          1,
          1,
          0,
          TINT_WHITE,
        );
      }
      plx = lx;
      plz = lz;
      prx = rx;
      prz = rz;
      prevOk = ok;
    }
  }
  return chunks.meshes(material, false, false);
}

export function queryBridgeDeckHeight(net: RoadNetwork, x: number, z: number, curY: number): number {
  let best = -1e9;
  const s = net.deckGrid.s;
  net.deckGrid.near(x, z, 1.5, (segIdx) => {
    const deck = net.decks[s[segIdx * 5 + 4]];
    if (distToSeg(x, z, deck.ax, deck.az, deck.bx, deck.bz) <= deck.half + 0.35) {
      const y = deck.ya + (deck.yb - deck.ya) * lastSegT;
      if (y > best && curY > y - 2.4) best = y;
    }
  });
  return best;
}

const hexRgb = (hex: string): number[] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const PALETTES = {
  house: ['#cfc8ba', '#c4ba9f', '#b5ab90', '#afb4a3', '#c9bfb0', '#d1cec6', '#bfa991', '#b9bdc0', '#c4b484', '#b89b86'].map(hexRgb),
  block: ['#b2aea4', '#a19c90', '#bdb8ac', '#c5beaa', '#b1b6a7', '#bfa98f', '#adb5bc'].map(hexRgb),
  ind: ['#868b90', '#9ea3a8', '#6b7176', '#aaafb4', '#7d858c'].map(hexRgb),
  shop: ['#cec7b9', '#c6c2b7', '#bab5a9', '#c2b39c'].map(hexRgb),
  civic: ['#d0cdc3', '#c8c2b2', '#c3bbb0'].map(hexRgb),
  church: ['#d4d0c6'].map(hexRgb),
  shed: ['#b3aea3', '#9f9a8f', '#8c867a', '#b9b4a8', '#7d7a73'].map(hexRgb),
};

const ROOF_COLORS = ['#6e3a2c', '#613327', '#54392c', '#32353a', '#3d4045', '#5a3126', '#484c52', '#643d30'].map(hexRgb);
const TINT_CONC = [0.72, 0.72, 0.70];
const TINT_SOFFIT = [0.48, 0.46, 0.42];
const TINT_CHURCH_ROOF = hexRgb('#3d5b4f');
const TINT_BRICK_PILLAR = hexRgb('#6e3a2b');

const SHOP_VALS = new Set(['restaurant', 'cafe', 'fast_food', 'pub', 'bank', 'pharmacy', 'post_office', 'fuel', 'biergarten', 'cinema', 'kiosk']);
const isShopPoi = (p: OsmPoint) => !!p.v && (p.v.startsWith('shop:') || SHOP_VALS.has(p.v));

function shapeTriangulate(
  acc: SurfaceAccumulator,
  outer: number[],
  holes: number[][] | undefined,
  y: number,
  layer: number,
  tint: number[],
  uvScale: number,
): void {
  const toVecs = (pts: number[]) => {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < pts.length; i += 2) out.push(new THREE.Vector2(pts[i], pts[i + 1]));
    return out;
  };
  const outerV = toVecs(outer);
  const holesV = (holes || []).map(toVecs);
  let tris: number[][];
  try {
    tris = THREE.ShapeUtils.triangulateShape(outerV, holesV);
  } catch {
    return;
  }
  let all = outerV;
  for (const h of holesV) all = all.concat(h);
  for (const tri of tris) {
    const a = all[tri[0]];
    const b = all[tri[1]];
    const c = all[tri[2]];
    if (!a || !b || !c) continue;
    acc.tri(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y, 0, 1, 0, a.x * uvScale, a.y * uvScale, b.x * uvScale, b.y * uvScale, c.x * uvScale, c.y * uvScale, layer, tint);
  }
}

function flatRoof(acc: SurfaceAccumulator, poly: number[], holes: number[][] | undefined, topY: number, tint: number[]): void {
  const rim = insetPoly(poly, -0.14);
  const cap = insetPoly(poly, -0.2);
  const n = rim.length;
  const y0 = topY - 0.05;
  const y1 = topY + 0.34;
  const yCap = topY + 0.42;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const dx = rim[j] - rim[i];
    const dz = rim[j + 1] - rim[i + 1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    acc.quad(rim[i], y0, rim[i + 1], rim[j], y0, rim[j + 1], rim[j], y1, rim[j + 1], rim[i], y1, rim[i + 1], nx, 0, nz, 0, 0, len / 3, 0.12, TexLayer.CONCRETE, TINT_CONC);
    // Chamfered concrete parapet coping lip catching top light
    const cLen = Math.hypot(cap[j] - cap[i], cap[j + 1] - cap[i + 1]) || 1;
    acc.quad(rim[i], y1, rim[i + 1], rim[j], y1, rim[j + 1], cap[j], yCap, cap[j + 1], cap[i], yCap, cap[i + 1], nx * 0.55, 0.83, nz * 0.55, 0, 0, cLen / 3, 0.08, TexLayer.CONCRETE, TINT_CONC);
  }
  shapeTriangulate(acc, cap, holes, yCap, TexLayer.ROOF_FLAT, tint, 1 / 3);
}

function gableRoof(
  acc: SurfaceAccumulator,
  box: OrientedBox,
  baseY: number,
  h: number,
  roofLayer: number,
  roofTint: number[],
  gableLayer: number,
  gableTint: number[],
): void {
  const { cx, cz, ux, uz, a, b } = box;
  const nx = -uz;
  const nz = ux;
  const ea = a + 0.42;
  const eb = b + 0.42;
  const eaveY = baseY - (0.42 * h) / b;
  const ridgeY = baseY + h;
  const c0x = cx - ux * ea + nx * eb;
  const c0z = cz - uz * ea + nz * eb;
  const c1x = cx + ux * ea + nx * eb;
  const c1z = cz + uz * ea + nz * eb;
  const c2x = cx + ux * ea - nx * eb;
  const c2z = cz + uz * ea - nz * eb;
  const c3x = cx - ux * ea - nx * eb;
  const c3z = cz - uz * ea - nz * eb;
  const r0x = cx - ux * ea;
  const r0z = cz - uz * ea;
  const r1x = cx + ux * ea;
  const r1z = cz + uz * ea;
  const dy = ridgeY - eaveY;
  const inv = 1 / Math.hypot(dy, eb);
  const slopeU = Math.hypot(dy, eb) / 2;

  acc.quad(c0x, eaveY, c0z, c1x, eaveY, c1z, r1x, ridgeY, r1z, r0x, ridgeY, r0z, nx * dy * inv, eb * inv, nz * dy * inv, 0, 0, ea, slopeU, roofLayer, roofTint);
  acc.quad(c2x, eaveY, c2z, c3x, eaveY, c3z, r0x, ridgeY, r0z, r1x, ridgeY, r1z, -nx * dy * inv, eb * inv, -nz * dy * inv, 0, 0, ea, slopeU, roofLayer, roofTint);
  acc.quad(c1x, eaveY, c1z, c0x, eaveY, c0z, r0x, ridgeY - 0.08, r0z, r1x, ridgeY - 0.08, r1z, 0, -1, 0, 0, 0, 1, 1, TexLayer.WOOD, TINT_SOFFIT);
  acc.quad(c3x, eaveY, c3z, c2x, eaveY, c2z, r1x, ridgeY - 0.08, r1z, r0x, ridgeY - 0.08, r0z, 0, -1, 0, 0, 0, 1, 1, TexLayer.WOOD, TINT_SOFFIT);

  // Chamfered ridge cap beam + deterministic masonry chimney stack on pitched houses
  const ridgeCapTint = [roofTint[0] * 0.85, roofTint[1] * 0.85, roofTint[2] * 0.85];
  addBoxPrism(acc, cx, cz, ux, uz, ea + 0.04, 0.11, ridgeY - 0.04, ridgeY + 0.11, roofLayer, ridgeCapTint, 2);
  if (a > 3.2 && b > 2.6 && hashNoise(Math.round(cx), Math.round(cz), 19) > 0.42) {
    const chOffA = (hashNoise(Math.round(cx), Math.round(cz), 23) - 0.5) * a * 0.8;
    const chOffB = b * 0.34;
    const chX = cx + ux * chOffA + nx * chOffB;
    const chZ = cz + uz * chOffA + nz * chOffB;
    addBoxPrism(acc, chX, chZ, ux, uz, 0.28, 0.24, baseY + h * 0.4, ridgeY + 0.65, TexLayer.BRICK, TINT_CONC, 1);
    addBoxPrism(acc, chX, chZ, ux, uz, 0.34, 0.3, ridgeY + 0.65, ridgeY + 0.77, TexLayer.CONCRETE, TINT_CONC, 1);
  }

  for (const s of [1, -1]) {
    const gx = cx + ux * a * s;
    const gz = cz + uz * a * s;
    acc.tri(gx + nx * b, baseY, gz + nz * b, gx - nx * b, baseY, gz - nz * b, gx, ridgeY, gz, ux * s, 0, uz * s, 0, 0, (2 * b) / 3, 0, b / 3, h / 3, gableLayer, gableTint);
  }
}

function hipRoof(acc: SurfaceAccumulator, box: OrientedBox, baseY: number, h: number, roofLayer: number, roofTint: number[]): void {
  const { cx, cz, ux, uz, a, b } = box;
  const nx = -uz;
  const nz = ux;
  const ea = a + 0.42;
  const eb = b + 0.42;
  const eaveY = baseY - (0.42 * h) / b;
  const ridgeY = baseY + h;
  const ridgeHalf = Math.max(0, a - b);
  const c0x = cx - ux * ea + nx * eb;
  const c0z = cz - uz * ea + nz * eb;
  const c1x = cx + ux * ea + nx * eb;
  const c1z = cz + uz * ea + nz * eb;
  const c2x = cx + ux * ea - nx * eb;
  const c2z = cz + uz * ea - nz * eb;
  const c3x = cx - ux * ea - nx * eb;
  const c3z = cz - uz * ea - nz * eb;
  const r0x = cx - ux * ridgeHalf;
  const r0z = cz - uz * ridgeHalf;
  const r1x = cx + ux * ridgeHalf;
  const r1z = cz + uz * ridgeHalf;
  const dy = ridgeY - eaveY;
  const inv = 1 / Math.hypot(dy, eb);
  const slopeU = Math.hypot(dy, eb) / 2;

  acc.quad4(c0x, eaveY, c0z, c1x, eaveY, c1z, r1x, ridgeY, r1z, r0x, ridgeY, r0z, nx * dy * inv, eb * inv, nz * dy * inv, 0, 0, ea, 0, (ea + ridgeHalf) / 2, slopeU, (ea - ridgeHalf) / 2, slopeU, roofLayer, roofTint);
  acc.quad4(c2x, eaveY, c2z, c3x, eaveY, c3z, r0x, ridgeY, r0z, r1x, ridgeY, r1z, -nx * dy * inv, eb * inv, -nz * dy * inv, 0, 0, ea, 0, (ea + ridgeHalf) / 2, slopeU, (ea - ridgeHalf) / 2, slopeU, roofLayer, roofTint);
  acc.tri(c1x, eaveY, c1z, c2x, eaveY, c2z, r1x, ridgeY, r1z, ux * dy * inv, eb * inv, uz * dy * inv, 0, 0, eb, 0, eb / 2, slopeU, roofLayer, roofTint);
  acc.tri(c3x, eaveY, c3z, c0x, eaveY, c0z, r0x, ridgeY, r0z, -ux * dy * inv, eb * inv, -uz * dy * inv, 0, 0, eb, 0, eb / 2, slopeU, roofLayer, roofTint);

  if (ridgeHalf > 0.3) {
    const ridgeCapTint = [roofTint[0] * 0.85, roofTint[1] * 0.85, roofTint[2] * 0.85];
    addBoxPrism(acc, cx, cz, ux, uz, ridgeHalf + 0.08, 0.11, ridgeY - 0.04, ridgeY + 0.11, roofLayer, ridgeCapTint, 2);
  }
}

function insetRoof(acc: SurfaceAccumulator, poly: number[], baseY: number, layer: number, tint: number[]): number {
  const area = Math.abs(polyArea(poly));
  let perim = 0;
  for (let i = 0; i < poly.length; i += 2) {
    const j = (i + 2) % poly.length;
    perim += Math.hypot(poly[j] - poly[i], poly[j + 1] - poly[i + 1]);
  }
  const insetDist = Math.min(3.2, (0.45 * 2 * area) / (perim || 1));
  const slope = 0.75;
  const outer = insetPoly(poly, -0.35);
  const inner = insetPoly(poly, insetDist);
  const y0 = baseY - 0.35 * slope;
  const y1 = baseY + insetDist * slope;
  const inv = 1 / Math.hypot(slope, 1);
  for (let i = 0; i < poly.length; i += 2) {
    const j = (i + 2) % poly.length;
    const dx = poly[j] - poly[i];
    const dz = poly[j + 1] - poly[i + 1];
    const w = Math.hypot(dx, dz) || 1;
    acc.quad(outer[i], y0, outer[i + 1], outer[j], y0, outer[j + 1], inner[j], y1, inner[j + 1], inner[i], y1, inner[i + 1], (dz / w) * slope * inv, inv, (-dx / w) * slope * inv, 0, 0, w / 2, (insetDist + 0.35) * 0.625, layer, tint);
  }
  shapeTriangulate(acc, inner, undefined, y1, layer, tint, 0.5);
  return y1;
}

const BOX_CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

function addBoxPrism(
  acc: SurfaceAccumulator,
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  hx: number,
  hz: number,
  y0: number,
  y1: number,
  layer: number,
  tint: number[],
  uvTile: number,
): void {
  const nx = -uz;
  const nz = ux;
  for (let i = 0; i < 4; i++) {
    const a = BOX_CORNERS[i];
    const b = BOX_CORNERS[(i + 1) % 4];
    const ax = cx + ux * hx * a[0] + nx * hz * a[1];
    const az = cz + uz * hx * a[0] + nz * hz * a[1];
    const bx = cx + ux * hx * b[0] + nx * hz * b[1];
    const bz = cz + uz * hx * b[0] + nz * hz * b[1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    let fnx = dz / len;
    let fnz = -dx / len;
    if (((ax + bx) / 2 - cx) * fnx + ((az + bz) / 2 - cz) * fnz < 0) {
      fnx = -fnx;
      fnz = -fnz;
    }
    acc.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, fnx, 0, fnz, 0, 0, Math.max(1, Math.round(len / uvTile)), Math.max(1, Math.round((y1 - y0) / 3)), layer, tint);
  }
}

function addPyramidSpire(
  acc: SurfaceAccumulator,
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  hx: number,
  hz: number,
  y0: number,
  y1: number,
  layer: number,
  tint: number[],
): void {
  const nx = -uz;
  const nz = ux;
  const h = y1 - y0;
  for (let i = 0; i < 4; i++) {
    const a = BOX_CORNERS[i];
    const b = BOX_CORNERS[(i + 1) % 4];
    const ax = cx + ux * hx * a[0] + nx * hz * a[1];
    const az = cz + uz * hx * a[0] + nz * hz * a[1];
    const bx = cx + ux * hx * b[0] + nx * hz * b[1];
    const bz = cz + uz * hx * b[0] + nz * hz * b[1];
    const mx = (ax + bx) / 2 - cx;
    const mz = (az + bz) / 2 - cz;
    const md = Math.hypot(mx, mz) || 1;
    const inv = 1 / Math.hypot(h, md);
    acc.tri(ax, y0, az, bx, y0, bz, cx, y1, cz, (mx / md) * h * inv, md * inv, (mz / md) * h * inv, 0, 0, 1, 0, 0.5, 1, layer, tint);
  }
}

function addFenceSpan(
  acc: SurfaceAccumulator,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  terrain: ChelmekTerrain,
  h: number,
  layer: number,
  tint: number[],
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const nx = dz / len;
  const nz = -dx / len;
  const ya = terrain.h(ax, az) - 0.1;
  const yb = terrain.h(bx, bz) - 0.1;

  if (layer === TexLayer.FENCE_HEDGE) {
    const hw = 0.28;
    const topH = Math.max(0.75, h);
    // Front face
    acc.quad(ax + nx * hw, ya, az + nz * hw, bx + nx * hw, yb, bz + nz * hw, bx + nx * hw, yb + topH, bz + nz * hw, ax + nx * hw, ya + topH, az + nz * hw, nx, 0, nz, 0, 0, Math.max(1, len / 2), 1, layer, tint);
    // Back face
    acc.quad(bx - nx * hw, yb, bz - nz * hw, ax - nx * hw, ya, az - nz * hw, ax - nx * hw, ya + topH, az - nz * hw, bx - nx * hw, yb + topH, bz - nz * hw, -nx, 0, -nz, 0, 0, Math.max(1, len / 2), 1, layer, tint);
    // Top face
    acc.quad(ax + nx * hw, ya + topH, az + nz * hw, ax - nx * hw, ya + topH, az - nz * hw, bx - nx * hw, yb + topH, bz - nz * hw, bx + nx * hw, yb + topH, bz + nz * hw, 0, 1, 0, 0, 0, hw * 2, Math.max(1, len / 2), layer, tint);
    return;
  }

  const rep = Math.max(1, Math.round(len / 2.6));
  // Infill panels (front and back)
  acc.quad(ax, ya, az, bx, yb, bz, bx, yb + h, bz, ax, ya + h, az, nx, 0, nz, 0, 0, rep, 1, layer, tint);
  acc.quad(bx, yb, bz, ax, ya, az, ax, ya + h, az, bx, yb + h, bz, -nx, 0, -nz, 0, 0, rep, 1, layer, tint);

  // Concrete foundation base plinth
  const plinthH = 0.18;
  const pw = 0.09;
  acc.quad(ax + nx * pw, ya - 0.05, az + nz * pw, bx + nx * pw, yb - 0.05, bz + nz * pw, bx + nx * pw, yb + plinthH, bz + nz * pw, ax + nx * pw, ya + plinthH, az + nz * pw, nx, 0, nz, 0, 0, rep, 0.2, TexLayer.CONCRETE, TINT_CONC);
  acc.quad(bx - nx * pw, yb - 0.05, bz - nz * pw, ax - nx * pw, ya - 0.05, az - nz * pw, ax - nx * pw, ya + plinthH, az - nz * pw, bx - nx * pw, yb + plinthH, bz - nz * pw, -nx, 0, -nz, 0, 0, rep, 0.2, TexLayer.CONCRETE, TINT_CONC);
  acc.quad(ax + nx * pw, ya + plinthH, az + nz * pw, ax - nx * pw, ya + plinthH, az - nz * pw, bx - nx * pw, yb + plinthH, bz - nz * pw, bx + nx * pw, yb + plinthH, bz + nz * pw, 0, 1, 0, 0, 0, 0.18, rep, TexLayer.CONCRETE, TINT_CONC);

  // Top coping rail cap
  const rw = 0.05;
  acc.quad(ax + nx * rw, ya + h - 0.04, az + nz * rw, bx + nx * rw, yb + h - 0.04, bz + nz * rw, bx + nx * rw, yb + h + 0.04, bz + nz * rw, ax + nx * rw, ya + h + 0.04, az + nz * rw, nx, 0, nz, 0, 0, rep, 0.1, TexLayer.CONCRETE, TINT_CONC);
  acc.quad(bx - nx * rw, yb + h - 0.04, bz - nz * rw, ax - nx * rw, ya + h - 0.04, az - nz * rw, ax - nx * rw, ya + h + 0.04, az - nz * rw, bx - nx * rw, yb + h + 0.04, bz - nz * rw, -nx, 0, -nz, 0, 0, rep, 0.1, TexLayer.CONCRETE, TINT_CONC);
  acc.quad(ax + nx * rw, ya + h + 0.04, az + nz * rw, ax - nx * rw, ya + h + 0.04, az - nz * rw, bx - nx * rw, yb + h + 0.04, bz - nz * rw, bx + nx * rw, yb + h + 0.04, bz + nz * rw, 0, 1, 0, 0, 0, 0.1, rep, TexLayer.CONCRETE, TINT_CONC);
}

export interface BuildingColliderItem {
  p: number[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
  kind: string;
  isWood: boolean;
}

export interface WoodFenceSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  topY: number;
}

export interface ShopSignSpec {
  text: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
}

export interface FenceSpanSpec {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  h: number;
  style: number;
}

export class BuildingColliderGrid {
  cell = 32;
  map = new Map<number, number[]>();
  list: BuildingColliderItem[];

  constructor(list: BuildingColliderItem[]) {
    this.list = list;
    list.forEach((b, idx) => {
      const c = this.cell;
      for (let gx = Math.floor((b.x0 - 3) / c); gx <= Math.floor((b.x1 + 3) / c); gx++) {
        for (let gz = Math.floor((b.z0 - 3) / c); gz <= Math.floor((b.z1 + 3) / c); gz++) {
          const key = (gx + 512) * 1024 + gz + 512;
          let arr = this.map.get(key);
          if (!arr) {
            arr = [];
            this.map.set(key, arr);
          }
          arr.push(idx);
        }
      }
    });
  }

  push(x: number, z: number, radius: number, out: [number, number]): boolean {
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      const arr = this.map.get((Math.floor(x / this.cell) + 512) * 1024 + Math.floor(z / this.cell) + 512);
      if (!arr) break;
      let moved = false;
      for (const idx of arr) {
        const b = this.list[idx];
        if (x + radius < b.x0 || x - radius > b.x1 || z + radius < b.z0 || z - radius > b.z1) continue;
        const p = b.p;
        const n = p.length;
        let minD = Infinity;
        let cx = 0;
        let cz = 0;
        let nx = 0;
        let nz = 0;
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          const d = distToSeg(x, z, p[i], p[i + 1], p[j], p[j + 1]);
          if (d < minD) {
            minD = d;
            const dx = p[j] - p[i];
            const dz = p[j + 1] - p[i + 1];
            const sl = Math.hypot(dx, dz) || 1;
            cx = p[i] + dx * lastSegT;
            cz = p[i + 1] + dz * lastSegT;
            nx = dz / sl;
            nz = -dx / sl;
          }
        }
        if (pointInPoly(x, z, p)) {
          x = cx + nx * (radius + 0.02);
          z = cz + nz * (radius + 0.02);
          moved = hit = true;
        } else if (minD < radius) {
          let dx = x - cx;
          let dz = z - cz;
          const dl = Math.hypot(dx, dz);
          if (dl > 1e-4) {
            dx /= dl;
            dz /= dl;
          } else {
            dx = nx;
            dz = nz;
          }
          x = cx + dx * radius;
          z = cz + dz * radius;
          moved = hit = true;
        }
      }
      if (!moved) break;
    }
    out[0] = x;
    out[1] = z;
    return hit;
  }
}

export function buildBuildingsAndFences(
  world: ChelmekWorldData,
  terrain: ChelmekTerrain,
  driveGrid: SpatialSegmentGrid,
  chunks: ChunkedMeshBuilder,
  roads?: RoadEntry[],
  opts?: { use3dFences?: boolean },
): { list: BuildingColliderItem[]; signs: ShopSignSpec[]; woodFenceGrid: SpatialSegmentGrid; fenceSpans: FenceSpanSpec[] } {
  const list: BuildingColliderItem[] = [];
  const signs: ShopSignSpec[] = [];
  const fenceSpans: FenceSpanSpec[] = [];
  const use3dFences = Boolean(opts?.use3dFences);
  const woodFenceGrid = new SpatialSegmentGrid(32);
  const cellKey = (gx: number, gz: number) => (gx + 512) * 1024 + gz + 512;
  const spatial = new Map<number, number[]>();
  const polys: number[][] = [];

  world.buildings.forEach((b, idx) => {
    let p = b.p;
    if (polyArea(p) < 0) {
      const rev: number[] = [];
      for (let i = p.length - 2; i >= 0; i -= 2) rev.push(p[i], p[i + 1]);
      p = rev;
    }
    polys.push(p);
    const c = polyCentroid(p);
    const key = cellKey(Math.floor(c[0] / 40), Math.floor(c[1] / 40));
    let arr = spatial.get(key);
    if (!arr) {
      arr = [];
      spatial.set(key, arr);
    }
    arr.push(idx);
  });

  const buildingPois: OsmPoint[][] = world.buildings.map(() => []);
  for (const pt of world.points) {
    if (pt.k !== 'poi' || !pt.n) continue;
    const gx = Math.floor(pt.x / 40);
    const gz = Math.floor(pt.z / 40);
    let bestIdx = -1;
    let bestDist = 9;
    for (let dx = gx - 1; dx <= gx + 1; dx++) {
      for (let dz = gz - 1; dz <= gz + 1; dz++) {
        const arr = spatial.get(cellKey(dx, dz));
        if (!arr) continue;
        for (const bIdx of arr) {
          const p = polys[bIdx];
          if (pointInPoly(pt.x, pt.z, p)) {
            bestIdx = bIdx;
            bestDist = -1;
            continue;
          }
          for (let i = 0; i < p.length; i += 2) {
            const j = (i + 2) % p.length;
            const d = distToSeg(pt.x, pt.z, p[i], p[i + 1], p[j], p[j + 1]);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = bIdx;
            }
          }
        }
      }
    }
    if (bestIdx >= 0) buildingPois[bestIdx].push(pt);
  }

  const overlapsOther = (x: number, z: number, skipIdx: number): boolean => {
    const gx = Math.floor(x / 40);
    const gz = Math.floor(z / 40);
    for (let dx = gx - 1; dx <= gx + 1; dx++) {
      for (let dz = gz - 1; dz <= gz + 1; dz++) {
        const arr = spatial.get(cellKey(dx, dz));
        if (!arr) continue;
        for (const bIdx of arr) {
          if (bIdx === skipIdx) continue;
          if (pointInPoly(x, z, polys[bIdx])) return true;
        }
      }
    }
    return false;
  };

  const fencePointBlocked = (x: number, z: number, skipIdx: number): boolean => {
    const s = terrain.surf(x, z);
    if (
      s === Surf.ROAD ||
      s === Surf.SHOULDER ||
      s === Surf.WALK ||
      s === Surf.PARKING ||
      s === Surf.RAIL ||
      s === Surf.WATER ||
      s === Surf.DIRT ||
      s === Surf.BUILDING
    ) {
      return true;
    }
    if (overlapsOther(x, z, skipIdx)) return true;
    const seg = driveGrid.nearest(x, z, 14);
    if (seg >= 0) {
      const road = roads ? roads[Math.floor(driveGrid.s[seg * 5 + 4] / 4096)] : undefined;
      const rHalf = road ? road.half : 3.5;
      const hasSw =
        road &&
        !road.bridge &&
        (road.k === 'secondary' ||
          road.k === 'tertiary' ||
          road.k === 'residential' ||
          road.k === 'living_street' ||
          road.k === 'unclassified');
      const clearance = rHalf + (hasSw ? 2.15 : 1.15);
      if (driveGrid.nd < clearance) return true;
    }
    return false;
  };

  const fenceEdgeClear = (ax: number, az: number, bx: number, bz: number, skipIdx: number): boolean => {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(3, Math.ceil(len / 0.65));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (fencePointBlocked(ax + (bx - ax) * t, az + (bz - az) * t, skipIdx)) return false;
    }
    return true;
  };

  const processBuilding = (b: OsmBuilding, poly: number[], pois: OsmPoint[], bIdx: number) => {
    const area = Math.abs(polyArea(poly));
    if (area < 5) return;
    const center = polyCentroid(poly);
    const obb = minOrientedBox(poly);
    const id = b.id | 0;
    const nLen = poly.length;
    const r1 = hashNoise(id, 11);
    const r2 = hashNoise(id, 23);
    const r3 = hashNoise(id, 37);

    let surround: number = Surf.FIELD;
    for (const dir of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const s = terrain.surf(
        obb.cx + obb.ux * (obb.a + 5) * dir[0] - obb.uz * (obb.b + 5) * dir[1],
        obb.cz + obb.uz * (obb.a + 5) * dir[0] + obb.ux * (obb.b + 5) * dir[1],
      );
      if (s !== Surf.BUILDING && s !== Surf.ROAD && s !== Surf.WALK) {
        surround = s;
        if (s === Surf.YARD || s === Surf.PAVED || s === Surf.ALLOT) break;
      }
    }

    const t = b.t || '';
    let kind = 'house';
    if (t === 'church' || t === 'chapel') kind = t;
    else if (t === 'roof' || t === 'carport') kind = 'roof';
    else if (
      t === 'shed' ||
      t === 'garage' ||
      t === 'garages' ||
      t === 'hut' ||
      t === 'outbuilding' ||
      t === 'barn' ||
      t === 'farm_auxiliary' ||
      t === 'service' ||
      t === 'greenhouse'
    )
      kind = 'shed';
    else if (t === 'industrial' || t === 'warehouse' || t === 'manufacture' || t === 'hangar') kind = 'ind';
    else if (t === 'retail' || t === 'supermarket' || t === 'commercial' || t === 'shop' || t === 'kiosk') kind = 'shop';
    else if (t === 'apartments' || t === 'dormitory') kind = 'block';
    else if (
      t === 'school' ||
      t === 'kindergarten' ||
      t === 'office' ||
      t === 'public' ||
      t === 'government' ||
      t === 'fire_station' ||
      t === 'train_station' ||
      t === 'civic' ||
      t === 'hospital'
    )
      kind = 'civic';
    else if (t === 'house' || t === 'detached' || t === 'bungalow' || t === 'semidetached_house' || t === 'terrace' || t === 'farm')
      kind = 'house';
    else if (area < 38) kind = 'shed';
    else if (surround === Surf.ALLOT) kind = 'allot';
    else if (area > 260 && surround === Surf.PAVED) kind = 'ind';
    else if (area > 300) {
      kind = surround === Surf.YARD ? 'block' : surround === Surf.FIELD || surround === Surf.FARM || surround === Surf.MEADOW ? 'ind' : 'civic';
    } else if (area < 62 && !b.ad) kind = 'shed';

    if (
      b.am === 'school' ||
      b.am === 'kindergarten' ||
      b.am === 'townhall' ||
      b.am === 'police' ||
      b.am === 'community_centre' ||
      b.am === 'library' ||
      b.am === 'fire_station'
    ) {
      kind = 'civic';
    }

    const inHistoricBata = center[0] > -310 && center[0] < 30 && center[1] > -210 && center[1] < 110 && r1 < 0.45;
    const isBrick = (b.mat === 'brick' || inHistoricBata) && kind !== 'shed' && kind !== 'allot' && kind !== 'roof';
    const shopPois = pois.filter(isShopPoi);
    if (shopPois.length && (kind === 'shed' || kind === 'allot')) kind = 'shop';

    let levels = 1;
    let floorH = 2.95;
    let roofType = 'flat';
    let roofSlope = 0.78;
    let upperLayer: number = TexLayer.H_WIN;
    let groundLayer: number = TexLayer.H_WIN;
    let doorLayer = -1;
    let solidLayer: number = TexLayer.PLASTER;
    let bayW = 3.1;
    let winRep = 1;
    let wallTint = TINT_WHITE;
    let roofLayer: number = TexLayer.ROOF_FLAT;
    let roofTint = TINT_WHITE;
    const pickPal = (k: keyof typeof PALETTES) => PALETTES[k][(r3 * PALETTES[k].length) | 0];

    if (kind === 'house') {
      levels = b.lv ? b.lv : area > 75 && r1 < 0.62 ? 2 : 1;
      roofType = area / obb.area < 0.7 ? 'inset' : r2 < 0.68 ? 'gable' : 'hip';
      doorLayer = TexLayer.H_DOOR;
      wallTint = pickPal('house');
      roofLayer = TexLayer.ROOF_TILE;
      roofTint = ROOF_COLORS[(r1 * ROOF_COLORS.length) | 0];
    } else if (kind === 'block') {
      levels = b.lv ? b.lv : 4 + (r1 < 0.45 ? 1 : 0);
      upperLayer = groundLayer = TexLayer.B_WIN;
      winRep = 0.5;
      doorLayer = TexLayer.H_DOOR;
      wallTint = pickPal('block');
    } else if (kind === 'shop') {
      levels = b.lv ? b.lv : 1;
      floorH = levels === 1 ? 3.85 : 3.45;
      groundLayer = levels === 1 && !shopPois.length ? TexLayer.CIVIC_WIN : TexLayer.PLASTER;
      bayW = 3.2;
      wallTint = pickPal('shop');
    } else if (kind === 'ind') {
      floorH = 6.5 + r1 * 3;
      upperLayer = groundLayer = TexLayer.IND;
      doorLayer = TexLayer.IND_GATE;
      bayW = 6;
      wallTint = pickPal('ind');
      roofLayer = TexLayer.ROOF_SHEET;
      roofTint = TINT_CONC;
      if (area < 600 && r2 < 0.4) {
        roofType = 'gable';
        roofSlope = 0.22;
      }
    } else if (kind === 'shed') {
      floorH = t === 'barn' ? 4.2 : 2.55;
      const shedTex = r1 < 0.28 ? TexLayer.WOOD : r1 < 0.48 ? TexLayer.CONCRETE : TexLayer.PLASTER;
      upperLayer = groundLayer = solidLayer = shedTex;
      wallTint = shedTex === TexLayer.PLASTER ? pickPal('shed') : TINT_WHITE;
      if (t === 'garage' || t === 'garages') doorLayer = TexLayer.GARAGE;
      if (area > 42 && r2 < 0.45) {
        roofType = 'gable';
        roofSlope = 0.46;
        roofLayer = TexLayer.ROOF_SHEET;
        roofTint = TINT_CONC;
      }
    } else if (kind === 'allot') {
      floorH = 2.4;
      const allotTex = r1 < 0.52 ? TexLayer.WOOD : TexLayer.PLASTER;
      upperLayer = groundLayer = solidLayer = allotTex;
      wallTint = allotTex === TexLayer.PLASTER ? pickPal('house') : TINT_WHITE;
      roofType = 'gable';
      roofSlope = 0.62;
      roofLayer = TexLayer.ROOF_SHEET;
      roofTint = ROOF_COLORS[(r2 * ROOF_COLORS.length) | 0];
    } else if (kind === 'civic') {
      levels = b.lv ? b.lv : 2 + (r1 < 0.45 ? 1 : 0);
      floorH = 3.35;
      upperLayer = groundLayer = TexLayer.CIVIC_WIN;
      doorLayer = TexLayer.SHOP_DOOR;
      bayW = 3.6;
      wallTint = pickPal('civic');
    } else if (kind === 'church' || kind === 'chapel') {
      floorH = kind === 'church' ? 9.2 : 4.6;
      upperLayer = groundLayer = TexLayer.CHURCH_WIN;
      bayW = 4.2;
      wallTint = pickPal('church');
      roofType = 'gable';
      roofSlope = 1.2;
      roofLayer = TexLayer.ROOF_SHEET;
      roofTint = kind === 'church' ? TINT_CHURCH_ROOF : ROOF_COLORS[1];
      doorLayer = TexLayer.H_DOOR;
    }

    if (isBrick) {
      upperLayer = groundLayer = TexLayer.BRICK_WIN;
      solidLayer = TexLayer.BRICK;
      wallTint = TINT_WHITE;
      winRep = 1;
      bayW = 3;
      if (kind === 'house') roofType = 'flat';
    }
    if (b.roof === 'flat') roofType = 'flat';
    else if ((b.roof === 'gabled' || b.roof === 'hipped') && roofType === 'flat') {
      roofType = b.roof === 'gabled' ? 'gable' : 'hip';
      roofLayer = TexLayer.ROOF_TILE;
      roofTint = ROOF_COLORS[(r1 * ROOF_COLORS.length) | 0];
    }

    levels = Math.max(1, Math.min(12, Math.round(levels)));
    let wallH = levels * floorH;
    if (b.ht && b.ht > 2) {
      wallH = roofType === 'flat' ? b.ht : Math.max(2.2, b.ht - 2);
      floorH = wallH / levels;
    }

    let minY = Infinity,
      maxY = -Infinity,
      minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < nLen; i += 2) {
      const y = terrain.h(poly[i], poly[i + 1]);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (poly[i] < minX) minX = poly[i];
      if (poly[i] > maxX) maxX = poly[i];
      if (poly[i + 1] < minZ) minZ = poly[i + 1];
      if (poly[i + 1] > maxZ) maxZ = poly[i + 1];
    }

    const baseY = minY + 0.75 * (maxY - minY) + 0.12;
    const plinthY = minY - 0.8;
    const eaveY = baseY + wallH;
    const acc = chunks.at(center[0], center[1]);

    if (kind === 'roof') {
      flatRoof(acc, poly, undefined, baseY + 4.2, TINT_WHITE);
      for (let i = 0; i < nLen; i += 2) {
        addBoxPrism(acc, poly[i] + (center[0] - poly[i]) * 0.1, poly[i + 1] + (center[1] - poly[i + 1]) * 0.1, 1, 0, 0.14, 0.14, plinthY, baseY + 4.2, TexLayer.CONCRETE, TINT_CONC, 3);
      }
      return;
    }

    let frontEdge = 0;
    let bestScore = -1;
    let roadDirX = 0;
    let roadDirZ = 0;
    const nearSeg = driveGrid.nearest(center[0], center[1], 70);
    if (nearSeg >= 0) {
      const off = nearSeg * 5;
      roadDirX = driveGrid.s[off] + (driveGrid.s[off + 2] - driveGrid.s[off]) * driveGrid.nt - center[0];
      roadDirZ = driveGrid.s[off + 1] + (driveGrid.s[off + 3] - driveGrid.s[off + 1]) * driveGrid.nt - center[1];
      const rl = Math.hypot(roadDirX, roadDirZ) || 1;
      roadDirX /= rl;
      roadDirZ /= rl;
    }

    for (let i = 0; i < nLen; i += 2) {
      const j = (i + 2) % nLen;
      const dx = poly[j] - poly[i];
      const dz = poly[j + 1] - poly[i + 1];
      const elen = Math.hypot(dx, dz);
      if (elen < 2) continue;
      const sc = (nearSeg >= 0 ? Math.max(0.05, (dz * roadDirX - dx * roadDirZ) / elen) : 1) * Math.sqrt(elen);
      if (sc > bestScore) {
        bestScore = sc;
        frontEdge = i / 2;
      }
    }

    // Household yard fences (per-side setback fitting + full edge road/sidewalk clearance)
    if ((kind === 'house' || kind === 'allot') && area < 240 && obb.a < 15 && obb.b < 13) {
      const fx = kind === 'allot' ? 2.6 : 4.2 + r1 * 1.8;
      const fz = kind === 'allot' ? 2.4 : 3.6 + r2 * 1.6;
      const nx = -obb.uz;
      const nz = obb.ux;
      const toW = (u: number, v: number): [number, number] => [
        obb.cx + obb.ux * u + nx * v,
        obb.cz + obb.uz * u + nz * v,
      ];
      let uMin = -(obb.a + fx);
      let uMax = obb.a + fx;
      let vMin = -(obb.b + fz);
      let vMax = obb.b + fz;
      const fxTries = [fx, 2.8, 1.8, 1.15];
      const fzTries = [fz, 2.5, 1.7, 1.1];
      for (const m of fzTries) {
        const c = -(obb.b + m);
        const p0 = toW(uMin, c);
        const p1 = toW(uMax, c);
        if (fenceEdgeClear(p0[0], p0[1], p1[0], p1[1], bIdx)) {
          vMin = c;
          break;
        }
        vMin = c;
      }
      for (const m of fzTries) {
        const c = obb.b + m;
        const p0 = toW(uMax, c);
        const p1 = toW(uMin, c);
        if (fenceEdgeClear(p0[0], p0[1], p1[0], p1[1], bIdx)) {
          vMax = c;
          break;
        }
        vMax = c;
      }
      for (const m of fxTries) {
        const c = -(obb.a + m);
        const p0 = toW(c, vMax);
        const p1 = toW(c, vMin);
        if (fenceEdgeClear(p0[0], p0[1], p1[0], p1[1], bIdx)) {
          uMin = c;
          break;
        }
        uMin = c;
      }
      for (const m of fxTries) {
        const c = obb.a + m;
        const p0 = toW(c, vMin);
        const p1 = toW(c, vMax);
        if (fenceEdgeClear(p0[0], p0[1], p1[0], p1[1], bIdx)) {
          uMax = c;
          break;
        }
        uMax = c;
      }
      const corners = [toW(uMin, vMin), toW(uMax, vMin), toW(uMax, vMax), toW(uMin, vMax)];
      let valid = true;
      for (let i = 0; i < 4; i++) {
        const p0 = corners[i];
        const p1 = corners[(i + 1) % 4];
        if (!fenceEdgeClear(p0[0], p0[1], p1[0], p1[1], bIdx)) {
          valid = false;
          break;
        }
      }
      if (valid) {
        const fenceTex =
          r3 < 0.26
            ? TexLayer.FENCE_WOOD
            : r3 < 0.48
              ? TexLayer.FENCE_METAL
              : r3 < 0.70
                ? TexLayer.FENCE_SLAT
                : r3 < 0.86
                  ? TexLayer.FENCE_STONE
                  : TexLayer.FENCE_HEDGE;
        const fenceH = kind === 'allot' ? 1.25 : 1.48;
        const styleIdx = Math.floor((r1 * 5 + r2 * 7 + r3 * 11) * 3) % 6;
        let gateSide = 0;
        let maxAlign = -2;
        for (let i = 0; i < 4; i++) {
          const p0 = corners[i];
          const p1 = corners[(i + 1) % 4];
          const mx = (p0[0] + p1[0]) / 2 - obb.cx;
          const mz = (p0[1] + p1[1]) / 2 - obb.cz;
          const ml = Math.hypot(mx, mz) || 1;
          const align = (mx / ml) * roadDirX + (mz / ml) * roadDirZ;
          if (align > maxAlign) {
            maxAlign = align;
            gateSide = i;
          }
        }
        const use3dSpan = use3dFences && fenceTex !== TexLayer.FENCE_HEDGE;
        for (let i = 0; i < 4; i++) {
          const p0 = corners[i];
          const p1 = corners[(i + 1) % 4];
          const py = terrain.h(p0[0], p0[1]) - 0.15;
          if (!use3dSpan) {
            addBoxPrism(acc, p0[0], p0[1], obb.ux, obb.uz, 0.18, 0.18, py, py + fenceH + 0.12, TexLayer.BRICK, TINT_BRICK_PILLAR, 1);
          }
          if (i === gateSide) {
            const g0x = p0[0] + (p1[0] - p0[0]) * 0.34;
            const g0z = p0[1] + (p1[1] - p0[1]) * 0.34;
            const g1x = p0[0] + (p1[0] - p0[0]) * 0.66;
            const g1z = p0[1] + (p1[1] - p0[1]) * 0.66;
            if (use3dSpan) {
              fenceSpans.push({ ax: p0[0], az: p0[1], bx: g0x, bz: g0z, h: fenceH, style: styleIdx });
              fenceSpans.push({ ax: g1x, az: g1z, bx: p1[0], bz: p1[1], h: fenceH, style: styleIdx });
            } else {
              addFenceSpan(acc, p0[0], p0[1], g0x, g0z, terrain, fenceH, fenceTex, TINT_WHITE);
              addFenceSpan(acc, g1x, g1z, p1[0], p1[1], terrain, fenceH, fenceTex, TINT_WHITE);
            }
            if (fenceTex === TexLayer.FENCE_WOOD) {
              woodFenceGrid.add(p0[0], p0[1], g0x, g0z, py + fenceH);
              woodFenceGrid.add(g1x, g1z, p1[0], p1[1], py + fenceH);
            }
            const yA = terrain.h(g0x, g0z) - 0.15;
            const yB = terrain.h(g1x, g1z) - 0.15;
            addBoxPrism(acc, g0x, g0z, obb.ux, obb.uz, 0.2, 0.2, yA, yA + fenceH + 0.18, TexLayer.BRICK, TINT_BRICK_PILLAR, 1);
            addBoxPrism(acc, g1x, g1z, obb.ux, obb.uz, 0.2, 0.2, yB, yB + fenceH + 0.18, TexLayer.BRICK, TINT_BRICK_PILLAR, 1);
          } else {
            if (use3dSpan) {
              fenceSpans.push({ ax: p0[0], az: p0[1], bx: p1[0], bz: p1[1], h: fenceH, style: styleIdx });
            } else {
              addFenceSpan(acc, p0[0], p0[1], p1[0], p1[1], terrain, fenceH, fenceTex, TINT_WHITE);
            }
            if (fenceTex === TexLayer.FENCE_WOOD) {
              woodFenceGrid.add(p0[0], p0[1], p1[0], p1[1], py + fenceH);
            }
          }
        }
      }
    }

    const edgePois = new Map<number, OsmPoint[]>();
    const seenPoiNames: Record<string, number> = {};
    for (const pt of pois) {
      if (!pt.n || seenPoiNames[pt.n]) continue;
      seenPoiNames[pt.n] = 1;
      let targetEdge = frontEdge;
      let minD = 2.5;
      for (let i = 0; i < nLen; i += 2) {
        const j = (i + 2) % nLen;
        const d = distToSeg(pt.x, pt.z, poly[i], poly[i + 1], poly[j], poly[j + 1]);
        if (d < minD && Math.hypot(poly[j] - poly[i], poly[j + 1] - poly[i + 1]) > 2.2) {
          minD = d;
          targetEdge = i / 2;
        }
      }
      let arr = edgePois.get(targetEdge);
      if (!arr) {
        arr = [];
        edgePois.set(targetEdge, arr);
      }
      arr.push(pt);
    }

    const shopEdges = new Set<number>();
    edgePois.forEach((arr, edgeIdx) => {
      if (arr.some(isShopPoi)) shopEdges.add(edgeIdx);
    });
    if (kind === 'shop' && !shopEdges.size) shopEdges.add(frontEdge);

    const extrudeRing = (ring: number[], flipNormal: boolean, allowDoors: boolean) => {
      const m = ring.length;
      for (let i = 0; i < m; i += 2) {
        const j = (i + 2) % m;
        const edgeIdx = i / 2;
        const ax = ring[i];
        const az = ring[i + 1];
        const dx = ring[j] - ax;
        const dz = ring[j + 1] - az;
        const elen = Math.hypot(dx, dz);
        if (elen < 0.08) continue;
        const sign = flipNormal ? -1 : 1;
        const fnx = (dz / elen) * sign;
        const fnz = (-dx / elen) * sign;
        const wall = (t0: number, t1: number, y0: number, y1: number, layer: number, uRep: number, vRep: number) => {
          acc.quad(ax + dx * t0, y0, az + dz * t0, ax + dx * t1, y0, az + dz * t1, ax + dx * t1, y1, az + dz * t1, ax + dx * t0, y1, az + dz * t0, fnx, 0, fnz, 0, 0, uRep, vRep, layer, wallTint);
        };
        acc.quad(ax, plinthY, az, ax + dx, plinthY, az + dz, ax + dx, baseY, az + dz, ax, baseY, az, fnx, 0, fnz, 0, 0, elen / 3, (baseY - plinthY) / 3, TexLayer.CONCRETE, TINT_CONC);

        const narrow = elen < 1.7;
        const bays = Math.max(1, Math.round(elen / bayW));
        const f1Top = baseY + floorH;
        if (narrow) {
          wall(0, 1, baseY, f1Top, solidLayer, elen / 3, 1);
        } else if (allowDoors && shopEdges.has(edgeIdx)) {
          const shopBays = Math.max(1, Math.round(elen / 3.2));
          if (shopBays === 1) {
            wall(0, 1, baseY, f1Top, TexLayer.SHOP_DOOR, 1, 1);
          } else {
            const mid = shopBays >> 1;
            wall(0, mid / shopBays, baseY, f1Top, TexLayer.SHOP, mid, 1);
            wall(mid / shopBays, (mid + 1) / shopBays, baseY, f1Top, TexLayer.SHOP_DOOR, 1, 1);
            if (mid + 1 < shopBays) wall((mid + 1) / shopBays, 1, baseY, f1Top, TexLayer.SHOP, shopBays - mid - 1, 1);
          }
        } else if (allowDoors && edgeIdx === frontEdge && doorLayer >= 0 && elen > 2.4) {
          if (doorLayer === TexLayer.GARAGE && elen < 7) {
            wall(0, 1, baseY, f1Top, TexLayer.GARAGE, Math.max(1, Math.round(elen / 3)), 1);
          } else {
            const mid = bays >> 1;
            if (mid > 0) wall(0, mid / bays, baseY, f1Top, groundLayer, mid * winRep, 1);
            wall(mid / bays, (mid + 1) / bays, baseY, f1Top, doorLayer, 1, 1);
            if (mid + 1 < bays) wall((mid + 1) / bays, 1, baseY, f1Top, groundLayer, (bays - mid - 1) * winRep, 1);
          }
        } else {
          wall(0, 1, baseY, f1Top, groundLayer, bays * winRep, 1);
        }
        if (levels > 1) {
          wall(0, 1, f1Top, baseY + wallH, narrow ? solidLayer : upperLayer, narrow ? elen / 3 : bays * winRep, levels - 1);
        }
        // Storefront cantilevered canopy awning for commercial ground floors
        if ((shopEdges.has(edgeIdx) || kind === 'shop') && elen > 2.8) {
          const canopyY = f1Top - 0.25;
          const proj = 0.95;
          acc.quad(ax, canopyY, az, ax + dx, canopyY, az + dz, ax + dx + fnx * proj, canopyY, az + dz + fnz * proj, ax + fnx * proj, canopyY, az + fnz * proj, 0, 1, 0, 0, 0, elen / 2, 1, TexLayer.CONCRETE, [0.22, 0.24, 0.28]);
          acc.quad(ax + fnx * proj, canopyY - 0.12, az + fnz * proj, ax + dx + fnx * proj, canopyY - 0.12, az + dz + fnz * proj, ax + dx + fnx * proj, canopyY, az + dz + fnz * proj, ax + fnx * proj, canopyY, az + fnz * proj, fnx, 0, fnz, 0, 0, elen / 2, 0.1, TexLayer.CONCRETE, [0.18, 0.20, 0.24]);
        }
        // Modern cantilevered balconies on apartment blocks
        if (levels >= 3 && edgeIdx === frontEdge && elen > 5.0 && !narrow) {
          const balBays = Math.min(3, Math.floor(elen / 3.2));
          for (let lvl = 1; lvl < levels; lvl++) {
            const by = baseY + lvl * floorH;
            for (let bIdx = 0; bIdx < balBays; bIdx++) {
              const t0 = (bIdx + 0.2) / balBays;
              const t1 = (bIdx + 0.8) / balBays;
              const p0x = ax + dx * t0;
              const p0z = az + dz * t0;
              const p1x = ax + dx * t1;
              const p1z = az + dz * t1;
              const bProj = 0.85;
              const balH = 0.95;
              acc.quad(p0x, by, p0z, p1x, by, p1z, p1x + fnx * bProj, by, p1z + fnz * bProj, p0x + fnx * bProj, by, p0z + fnz * bProj, 0, 1, 0, 0, 0, 1, 1, TexLayer.CONCRETE, TINT_CONC);
              acc.quad(p0x + fnx * bProj, by, p0z + fnz * bProj, p1x + fnx * bProj, by, p1z + fnz * bProj, p1x + fnx * bProj, by + balH, p1z + fnz * bProj, p0x + fnx * bProj, by + balH, p0z + fnz * bProj, fnx, 0, fnz, 0, 0, 1, 1, TexLayer.FENCE_METAL, TINT_WHITE);
              acc.quad(p0x, by, p0z, p0x + fnx * bProj, by, p0z + fnz * bProj, p0x + fnx * bProj, by + balH, p0z + fnz * bProj, p0x, by + balH, p0z, -dx / elen, 0, -dz / elen, 0, 0, 1, 1, TexLayer.FENCE_METAL, TINT_WHITE);
              acc.quad(p1x + fnx * bProj, by, p1z + fnz * bProj, p1x, by, p1z, p1x, by + balH, p1z, p1x + fnx * bProj, by + balH, p1z + fnz * bProj, dx / elen, 0, dz / elen, 0, 0, 1, 1, TexLayer.FENCE_METAL, TINT_WHITE);
            }
          }
        }
      }
    };

    extrudeRing(poly, false, true);
    if (b.holes) {
      for (const h of b.holes) extrudeRing(h, polyArea(h) > 0, false);
    }

    let topY = eaveY;
    if (roofType === 'flat') {
      flatRoof(acc, poly, b.holes, eaveY, TINT_WHITE);
      topY = eaveY + 0.34;
      if (obb.a > 4.5 && obb.b > 3.5) {
        addBoxPrism(acc, obb.cx, obb.cz, obb.ux, obb.uz, 1.4, 1.2, topY, topY + 1.8, TexLayer.CONCRETE, TINT_CONC, 2);
        const hvacX = obb.cx + obb.ux * (obb.a * 0.45);
        const hvacZ = obb.cz + obb.uz * (obb.a * 0.45);
        addBoxPrism(acc, hvacX, hvacZ, obb.ux, obb.uz, 0.85, 0.65, topY, topY + 1.1, TexLayer.CONCRETE, [0.35, 0.38, 0.42], 1);
      }
    } else if (roofType === 'inset') {
      topY = insetRoof(acc, poly, eaveY, roofLayer, roofTint);
    } else {
      const roofH = Math.min(kind === 'church' ? 9.2 : 4.8, Math.max(0.55, obb.b * roofSlope));
      topY = eaveY + roofH;
      if (roofType === 'hip') hipRoof(acc, obb, eaveY, roofH, roofLayer, roofTint);
      else gableRoof(acc, obb, eaveY, roofH, roofLayer, roofTint, solidLayer, wallTint);
      if ((kind === 'house' || kind === 'civic') && r3 < 0.85) {
        const chx = obb.cx + obb.ux * obb.a * 0.38 - obb.uz * obb.b * 0.22;
        const chz = obb.cz + obb.uz * obb.a * 0.38 + obb.ux * obb.b * 0.22;
        addBoxPrism(acc, chx, chz, obb.ux, obb.uz, 0.32, 0.32, eaveY, eaveY + roofH + 0.65, TexLayer.BRICK, TINT_WHITE, 3);
        addBoxPrism(acc, chx, chz, obb.ux, obb.uz, 0.38, 0.38, eaveY + roofH + 0.65, eaveY + roofH + 0.74, TexLayer.CONCRETE, TINT_CONC, 1);
      }
      if (kind === 'church') {
        const s = obb.ux * roadDirX + obb.uz * roadDirZ >= 0 ? 1 : -1;
        const tx = obb.cx + obb.ux * (obb.a - 2.2) * s;
        const tz = obb.cz + obb.uz * (obb.a - 2.2) * s;
        const towerTop = eaveY + roofH + 7.5;
        addBoxPrism(acc, tx, tz, obb.ux, obb.uz, 2.75, 2.75, baseY, towerTop, TexLayer.PLASTER, wallTint, 3);
        addPyramidSpire(acc, tx, tz, obb.ux, obb.uz, 3, 3, towerTop, towerTop + 8, TexLayer.ROOF_SHEET, TINT_CHURCH_ROOF);
        topY = towerTop + 8;
      }
    }

    const isWoodBld = (kind === 'shed' || kind === 'allot') && solidLayer === TexLayer.WOOD;
    list.push({ p: poly, x0: minX, x1: maxX, z0: minZ, z1: maxZ, top: topY, kind, isWood: isWoodBld });

    edgePois.forEach((arr, edgeIdx) => {
      const i = edgeIdx * 2;
      const j = (i + 2) % nLen;
      const dx = poly[j] - poly[i];
      const dz = poly[j + 1] - poly[i + 1];
      const elen = Math.hypot(dx, dz);
      if (elen < 1.8) return;
      const fnx = dz / elen;
      const fnz = -dx / elen;
      arr.sort((a, b2) => {
        distToSeg(a.x, a.z, poly[i], poly[i + 1], poly[j], poly[j + 1]);
        const ta = lastSegT;
        distToSeg(b2.x, b2.z, poly[i], poly[i + 1], poly[j], poly[j + 1]);
        return ta - lastSegT;
      });
      arr.forEach((pt, pIdx) => {
        const txt = pt.n || '';
        const frac = (pIdx + 0.5) / arr.length;
        const w = Math.min(elen / arr.length - 0.3, Math.max(1.6, 0.34 * txt.length + 0.7), 7);
        if (w < 1) return;
        const sy = levels === 1 ? baseY + Math.min(wallH - 0.45, 3.25) : baseY + Math.min(floorH - 0.42, 3.05);
        signs.push({ text: txt, x: poly[i] + dx * frac, y: sy, z: poly[i + 1] + dz * frac, nx: fnx, nz: fnz, w });
      });
    });
  };

  world.buildings.forEach((b, idx) => processBuilding(b, polys[idx], buildingPois[idx], idx));

  // World barriers (walls / fences — clipped cleanly at roads, shoulders, rail, and water)
  const isBarrierBlocked = (x: number, z: number): boolean => {
    const s = terrain.surf(x, z);
    if (s === Surf.ROAD || s === Surf.SHOULDER || s === Surf.RAIL || s === Surf.WATER) return true;
    const seg = driveGrid.nearest(x, z, 14);
    if (seg >= 0) {
      const road = roads ? roads[Math.floor(driveGrid.s[seg * 5 + 4] / 4096)] : undefined;
      const rHalf = road ? road.half : 3.5;
      if (driveGrid.nd < rHalf + 0.65) return true;
    }
    return false;
  };
  for (let i = 0; i < (world.barriers || []).length; i++) {
    const bar = world.barriers[i];
    const p = bar.p;
    const layer =
      bar.k === 'wall'
        ? (i % 2 === 0 ? TexLayer.CONCRETE : TexLayer.FENCE_STONE)
        : (i % 4 === 0 ? TexLayer.FENCE_SLAT : i % 4 === 1 ? TexLayer.FENCE_METAL : i % 4 === 2 ? TexLayer.FENCE_WOOD : TexLayer.FENCE_HEDGE);
    const h = bar.k === 'wall' ? 1.85 : 1.55;
    const use3dBarrier = use3dFences && bar.k !== 'wall' && layer !== TexLayer.FENCE_HEDGE;
    const barrierStyle = i % 6;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const ax = p[j];
      const az = p[j + 1];
      const bx = p[j + 2];
      const bz = p[j + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.4) continue;
      const steps = Math.max(3, Math.ceil(len / 0.6));
      let startT = -1;
      const emitSpan = (t0: number, t1: number) => {
        const sx = ax + (bx - ax) * t0;
        const sz = az + (bz - az) * t0;
        const ex = ax + (bx - ax) * t1;
        const ez = az + (bz - az) * t1;
        if (Math.hypot(ex - sx, ez - sz) < 0.85) return;
        if (use3dBarrier) {
          fenceSpans.push({ ax: sx, az: sz, bx: ex, bz: ez, h, style: barrierStyle });
        } else {
          addFenceSpan(chunks.at((sx + ex) * 0.5, (sz + ez) * 0.5), sx, sz, ex, ez, terrain, h, layer, TINT_WHITE);
        }
        if (layer === TexLayer.FENCE_WOOD) {
          woodFenceGrid.add(sx, sz, ex, ez, terrain.h((sx + ex) * 0.5, (sz + ez) * 0.5) + h);
        }
      };
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const blocked = isBarrierBlocked(ax + (bx - ax) * t, az + (bz - az) * t);
        if (!blocked) {
          if (startT < 0) startT = t;
        } else if (startT >= 0) {
          const prevT = Math.max(startT, (k - 1) / steps);
          emitSpan(startT, prevT);
          startT = -1;
        }
      }
      if (startT >= 0) emitSpan(startT, 1);
    }
  }

  return { list, signs, woodFenceGrid, fenceSpans };
}

export function buildInstancedFencesGroup(
  spans: FenceSpanSpec[],
  terrain: ChelmekTerrain,
  pack: FencePack,
  castShadow = true,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'instanced_3d_fences';
  if (!spans.length || !pack.panels.length) return group;

  const CHUNK_SIZE = 256;
  interface FenceChunkBucket {
    cx: number;
    cz: number;
    panelMatrices: THREE.Matrix4[][];
    poleMatrices: THREE.Matrix4[][];
  }
  const chunks = new Map<number, FenceChunkBucket>();
  const getChunk = (wx: number, wz: number): FenceChunkBucket => {
    const gix = Math.floor(wx / CHUNK_SIZE) + 512;
    const giz = Math.floor(wz / CHUNK_SIZE) + 512;
    const key = gix * 1024 + giz;
    let bucket = chunks.get(key);
    if (!bucket) {
      bucket = {
        cx: (gix - 512 + 0.5) * CHUNK_SIZE,
        cz: (giz - 512 + 0.5) * CHUNK_SIZE,
        panelMatrices: pack.panels.map(() => []),
        poleMatrices: pack.poles.map(() => []),
      };
      chunks.set(key, bucket);
    }
    return bucket;
  };

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let sIdx = 0; sIdx < spans.length; sIdx++) {
    const span = spans[sIdx];
    const dx = span.bx - span.ax;
    const dz = span.bz - span.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.45) continue;

    const pStyle = ((span.style % pack.panels.length) + pack.panels.length) % pack.panels.length;
    const panelPrefab = pack.panels[pStyle];
    const poleStyle = Math.floor(pStyle / 2) % pack.poles.length;
    const polePrefab = pack.poles[poleStyle];

    const panelW = Math.max(0.8, panelPrefab.size.x || 2.25);
    const panelH = Math.max(0.6, panelPrefab.size.y || 1.25);
    const poleH = Math.max(0.6, polePrefab.size.y || 1.3);

    const segs = Math.max(1, Math.round(len / panelW));
    const segLen = len / segs;
    const yaw = Math.atan2(-dz, dx);
    quat.setFromAxisAngle(up, yaw);

    const syPanel = THREE.MathUtils.clamp(span.h / panelH, 0.78, 1.45);
    const sxPanel = segLen / panelW;
    const szPanel = 1.18;
    const syPole = THREE.MathUtils.clamp((span.h + 0.08) / poleH, 0.82, 1.48);

    for (let k = 0; k < segs; k++) {
      const tMid = (k + 0.5) / segs;
      const mx = span.ax + dx * tMid;
      const mz = span.az + dz * tMid;
      const my = terrain.h(mx, mz) - 0.06;
      pos.set(mx, my, mz);
      scale.set(sxPanel, syPanel, szPanel);
      getChunk(mx, mz).panelMatrices[pStyle].push(new THREE.Matrix4().compose(pos, quat, scale));
    }

    for (let k = 0; k <= segs; k++) {
      const tP = k / segs;
      const px = span.ax + dx * tP;
      const pz = span.az + dz * tP;
      const py = terrain.h(px, pz) - 0.08;
      pos.set(px, py, pz);
      scale.set(1.15, syPole, 1.15);
      getChunk(px, pz).poleMatrices[poleStyle].push(new THREE.Matrix4().compose(pos, quat, scale));
    }
  }

  const emitBatched = (
    prefabs: typeof pack.panels,
    matLists: THREE.Matrix4[][],
    cx: number,
    cz: number,
  ) => {
    for (let i = 0; i < prefabs.length; i++) {
      const mats = matLists[i];
      if (!mats.length) continue;
      for (const part of prefabs[i].parts) {
        const im = new THREE.InstancedMesh(part.geo, part.mats.length === 1 ? part.mats[0] : part.mats, mats.length);
        im.castShadow = castShadow;
        im.receiveShadow = true;
        im.frustumCulled = true;
        im.matrixAutoUpdate = false;
        im.updateMatrix();
        im.userData.chunkX = cx;
        im.userData.chunkZ = cz;
        im.userData.castShadowBase = castShadow;
        for (let mIdx = 0; mIdx < mats.length; mIdx++) {
          im.setMatrixAt(mIdx, mats[mIdx]);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingBox();
        im.computeBoundingSphere();
        group.add(im);
      }
    }
  };

  for (const bucket of chunks.values()) {
    emitBatched(pack.panels, bucket.panelMatrices, bucket.cx, bucket.cz);
    emitBatched(pack.poles, bucket.poleMatrices, bucket.cx, bucket.cz);
  }
  return group;
}

const BRAND_COLORS: Array<[string, string, string]> = [
  ['żabka', '#1c8f3f', '#ffffff'],
  ['biedronka', '#f6c300', '#d21f1f'],
  ['lidl', '#0050aa', '#ffe500'],
  ['rossmann', '#ffffff', '#c8102e'],
  ['pko', '#0b2a5b', '#ffffff'],
  ['poczta', '#d81e05', '#ffd200'],
  ['avia', '#d2001a', '#ffffff'],
  ['delikatesy', '#c8102e', '#ffffff'],
  ['abc', '#e30613', '#ffed00'],
  ['ruch', '#00843d', '#ffffff'],
  ['apteka', '#0a8f4f', '#ffffff'],
  ['kino', '#1b1b1f', '#f2c14e'],
  ['ptyś', '#5a2d18', '#f7e3b5'],
  ['kafka', '#1e2e26', '#f4c868'],
];

const SIGN_FALLBACK_COLORS: Array<[string, string]> = [
  ['#22303f', '#f3ead7'],
  ['#7a1f1f', '#ffffff'],
  ['#f3ead7', '#22262c'],
  ['#1f5f4a', '#ffffff'],
  ['#2d3e8f', '#ffffff'],
  ['#e2a04a', '#12151b'],
];

export function buildShopSignsMesh(signs: ShopSignSpec[], anisotropy: number): THREE.Mesh | null {
  if (!signs.length) return null;
  const cw = 512;
  const ch = 64;
  const cols = 4;
  const rows = 36;
  const cv = document.createElement('canvas');
  cv.width = cols * cw;
  cv.height = rows * ch;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#333';
  ctx.fillRect(0, 0, cv.width, cv.height);

  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];

  signs.slice(0, cols * rows).forEach((s, i) => {
    const ox = (i % cols) * cw;
    const oy = ((i / cols) | 0) * ch;
    const low = s.text.toLowerCase();
    let hash = 0;
    for (let k = 0; k < s.text.length; k++) hash = (hash * 31 + s.text.charCodeAt(k)) | 0;
    let pal: [string, string] = SIGN_FALLBACK_COLORS[Math.abs(hash) % SIGN_FALLBACK_COLORS.length];
    for (const br of BRAND_COLORS) {
      if (low.includes(br[0])) {
        pal = [br[1], br[2]];
        break;
      }
    }
    ctx.fillStyle = pal[0];
    ctx.fillRect(ox, oy, cw, ch);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + 2, oy + 2, cw - 4, ch - 4);
    ctx.fillStyle = pal[1];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fz = 42;
    ctx.font = `bold ${fz}px system-ui, Arial, sans-serif`;
    const mw = ctx.measureText(s.text).width;
    if (mw > cw - 28) {
      fz = Math.max(14, Math.floor((fz * (cw - 28)) / mw));
      ctx.font = `bold ${fz}px system-ui, Arial, sans-serif`;
    }
    ctx.fillText(s.text, ox + cw / 2, oy + ch / 2 + 2);

    const rx = -s.nz;
    const rz = s.nx;
    const hw = s.w / 2;
    const hh = s.w / 16;
    const cx = s.x + s.nx * 0.07;
    const cz = s.z + s.nz * 0.07;
    const base = pos.length / 3;
    pos.push(
      cx - rx * hw,
      s.y - hh,
      cz - rz * hw,
      cx + rx * hw,
      s.y - hh,
      cz + rz * hw,
      cx + rx * hw,
      s.y + hh,
      cz + rz * hw,
      cx - rx * hw,
      s.y + hh,
      cz - rz * hw,
    );
    const u0 = ox / cv.width;
    const u1 = (ox + cw) / cv.width;
    const v1 = 1 - oy / cv.height;
    const v0 = 1 - (oy + ch) / cv.height;
    uv.push(u1, v0, u0, v0, u0, v1, u1, v1);
    for (let k = 0; k < 4; k++) nor.push(s.nx, 0, s.nz);
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  });

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const signsMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 }));
  signsMesh.matrixAutoUpdate = false;
  signsMesh.updateMatrix();
  return signsMesh;
}
