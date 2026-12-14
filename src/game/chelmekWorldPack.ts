import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';

export const WORLD_PACK_URLS = {
  cityProps: resolvePublicAssetUrl('assets/world-pack/city_props_collection_volume_1.glb'),
  fences: resolvePublicAssetUrl('assets/world-pack/fence_pack_-_low_poly_game_ready.glb'),
  grass: resolvePublicAssetUrl('assets/world-pack/grass.glb'),
  narrowleafGrass: resolvePublicAssetUrl('assets/foliage/narrowleaf_grass.glb'),
  firTreeB: resolvePublicAssetUrl('assets/world-pack/fir_tree_b.glb'),
} as const;

export interface BakedMeshPart {
  geo: THREE.BufferGeometry;
  mats: THREE.Material[];
}

export interface BakedPrefab {
  parts: BakedMeshPart[];
  size: THREE.Vector3;
}

export interface CityPropsPack {
  lamp: BakedPrefab;
  benches: BakedPrefab[];
  bins: BakedPrefab[];
  recycling: BakedPrefab;
  bus: BakedPrefab;
  hydrant: BakedPrefab;
  postBox: BakedPrefab;
  parkingMeter: BakedPrefab;
  crossing: BakedPrefab;
  barrier1: BakedPrefab;
  barrier2: BakedPrefab;
  utility: BakedPrefab;
  atm: BakedPrefab;
  manhole: BakedPrefab;
  stormDrain: BakedPrefab;
  drain: BakedPrefab;
  grate: BakedPrefab;
  pallet1: BakedPrefab;
  pallet2: BakedPrefab;
  tarp: BakedPrefab;
  dispose: () => void;
}

export interface ForestLandscapePack {
  firTreeB: BakedPrefab;
  dispose: () => void;
}

export interface GrassPack {
  tuft: BakedPrefab; // narrowleaf_grass.glb
  reeds: BakedPrefab; // grass.glb (Grass_Reeds + GrassBase)
  dispose: () => void;
}

export interface FencePack {
  panels: BakedPrefab[]; // 6 distinct low-poly architectural fence panel prefabs (wood, white-wash, gray)
  poles: BakedPrefab[]; // 3 matching corner/intermediate post prefabs
  gates: BakedPrefab[]; // 3 matching gate leaf prefabs
  dispose: () => void;
}

const loader = new GLTFLoader();

function isGlbHeader(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 32) return false;
  return new DataView(buf).getUint32(0, true) === 0x46546c67;
}

async function loadGlb(url: string): Promise<THREE.Object3D> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) throw new Error(`HTML fallback returned for ${url}`);
  const buf = await res.arrayBuffer();
  if (!isGlbHeader(buf)) throw new Error(`Invalid GLB header for ${url}`);
  const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
  return await new Promise<THREE.Object3D>((resolve, reject) => {
    loader.parse(buf, baseDir, (gltf) => resolve(gltf.scene), reject);
  });
}

function disposePrefabList(prefabs: BakedPrefab[]): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  for (const prefab of prefabs) {
    for (const part of prefab.parts) {
      if (!seenGeo.has(part.geo)) {
        seenGeo.add(part.geo);
        part.geo.dispose();
      }
      for (const m of part.mats) {
        if (!m || seenMat.has(m)) continue;
        seenMat.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const k of Object.keys(rec)) {
          const v = rec[k];
          if (v && typeof v === 'object' && (v as THREE.Texture).isTexture) {
            const tex = v as THREE.Texture;
            if (!seenTex.has(tex)) {
              seenTex.add(tex);
              tex.dispose();
            }
          }
        }
        m.dispose();
      }
    }
  }
}

/**
 * Extracts a prefab from an Object3D subtree by baking each mesh's world matrix
 * relative to the subtree bounding center XZ and bottom Y (min.y = 0),
 * with optional uniform scale and Y-axis alignment rotation.
 * Geometry shapes, UVs, textures, colors, and PBR materials stay 100% original.
 */
const packSimplifier = new SimplifyModifier();

function countPackGeoTris(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

async function simplifyPackGeo(geo: THREE.BufferGeometry, maxTris: number): Promise<THREE.BufferGeometry> {
  const tris = countPackGeoTris(geo);
  if (tris <= maxTris) return geo;
  try {
    const welded = mergeVertices(geo, 1e-4);
    const vCount = welded.getAttribute('position')?.count ?? 0;
    const targetRatio = Math.max(0.16, Math.min(0.85, maxTris / Math.max(1, tris)));
    const keepCount = Math.max(90, Math.floor(vCount * targetRatio));
    const removeCount = Math.max(0, vCount - keepCount);
    if (removeCount < 80) {
      if (welded !== geo) welded.dispose();
      return geo;
    }
    const simplified = await Promise.resolve(
      (packSimplifier.modify as unknown as (g: THREE.BufferGeometry, c: number) => THREE.BufferGeometry | Promise<THREE.BufferGeometry>)(
        welded,
        removeCount,
      ),
    );
    if (welded !== geo) welded.dispose();
    if (simplified && countPackGeoTris(simplified) >= 48) {
      geo.dispose();
      return simplified;
    }
    simplified?.dispose();
    return geo;
  } catch {
    return geo;
  }
}

async function bakeSubtreePrefab(
  root: THREE.Object3D,
  opts: {
    uniformScale?: number;
    rotY?: number;
    groundToZero?: boolean;
    maxTrisPerPart?: number;
  } = {},
): Promise<BakedPrefab> {
  const scale = opts.uniformScale ?? 1;
  const rotY = opts.rotY ?? 0;
  const groundToZero = opts.groundToZero !== false;
  const maxTris = opts.maxTrisPerPart ?? 0;

  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) meshes.push(m);
  });

  const combinedBox = new THREE.Box3();
  const tempGeoBox = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    if (!m.geometry.boundingBox) continue;
    tempGeoBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
    combinedBox.union(tempGeoBox);
  }

  const center = new THREE.Vector3();
  combinedBox.getCenter(center);
  const shiftY = groundToZero ? -combinedBox.min.y : 0;

  const translateM = new THREE.Matrix4().makeTranslation(-center.x, shiftY, -center.z);
  const rotM = new THREE.Matrix4().makeRotationY(rotY);
  const scaleM = new THREE.Matrix4().makeScale(scale, scale, scale);
  const postM = new THREE.Matrix4().multiplyMatrices(scaleM, rotM).multiply(translateM);

  const parts: BakedMeshPart[] = [];
  const finalBox = new THREE.Box3();
  const xf = new THREE.Matrix4();

  for (const m of meshes) {
    let clonedGeo = m.geometry.clone();
    xf.multiplyMatrices(postM, m.matrixWorld);
    clonedGeo.applyMatrix4(xf);
    if (maxTris > 0) {
      clonedGeo = await simplifyPackGeo(clonedGeo, maxTris);
    }
    clonedGeo.computeBoundingBox();
    clonedGeo.computeBoundingSphere();
    if (clonedGeo.boundingBox) finalBox.union(clonedGeo.boundingBox);

    const rawMats = Array.isArray(m.material) ? m.material : [m.material];
    parts.push({
      geo: clonedGeo,
      mats: rawMats,
    });
  }

  const size = new THREE.Vector3();
  finalBox.getSize(size);
  return { parts, size };
}

let cityPropsPromise: Promise<CityPropsPack | null> | null = null;
let cityPropsResolved: CityPropsPack | null = null;
export function loadCityPropsPack(): Promise<CityPropsPack | null> {
  if (cityPropsPromise) return cityPropsPromise;
  cityPropsPromise = (async (): Promise<CityPropsPack | null> => {
    const manifestRes = await fetch(resolvePublicAssetUrl('assets/world-pack/props-manifest.json'), { cache: 'no-cache' }).catch(() => null);
    if (!manifestRes || !manifestRes.ok) return null;
    const ct = (manifestRes.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('json')) return null;
    const manifest = (await manifestRes.json().catch(() => null)) as { enabled?: boolean; file?: string } | null;
    if (!manifest?.enabled || !manifest.file) return null;
    const propsUrl = manifest.file.startsWith('/')
      ? resolvePublicAssetUrl(manifest.file)
      : resolvePublicAssetUrl(`assets/world-pack/${manifest.file}`);
    const sceneRoot = await loadGlb(propsUrl).catch(() => null);
    if (!sceneRoot) return null;
    sceneRoot.updateMatrixWorld(true);
    const byName = new Map<string, THREE.Object3D>();
    sceneRoot.traverse((obj) => {
      if (obj.name && !byName.has(obj.name)) byName.set(obj.name, obj);
    });

    const pick = async (
      name: string,
      opts: { uniformScale?: number; rotY?: number; maxTrisPerPart?: number } = {},
    ): Promise<BakedPrefab> => {
      const node = byName.get(name);
      if (!node) throw new Error(`[WorldPack] Missing node "${name}" in city_props_collection_volume_1.glb`);
      return await bakeSubtreePrefab(node, { maxTrisPerPart: opts.maxTrisPerPart ?? 650, ...opts });
    };

    const [
      lamp,
      b0,
      b1,
      b2,
      b3,
      bin0,
      bin1,
      bin2,
      bin3,
      recycling,
      bus,
      hydrant,
      postBox,
      parkingMeter,
      crossing,
      barrier1,
      barrier2,
      utility,
      atm,
      manhole,
      stormDrain,
      drain,
      grate,
      pallet1,
      pallet2,
      tarp,
    ] = await Promise.all([
      pick('Light', { uniformScale: 1.38, maxTrisPerPart: 900 }),
      pick('ParkBenchLong', { uniformScale: 0.68, rotY: -Math.PI * 0.5, maxTrisPerPart: 700 }),
      pick('ParkBenchShort', { uniformScale: 0.88, rotY: -Math.PI * 0.5 }),
      pick('ConcreteBench', { uniformScale: 0.86, rotY: Math.PI * 0.5 }),
      pick('Bench', { uniformScale: 0.92 }),
      pick('TrashCanCap', { uniformScale: 0.86, maxTrisPerPart: 550 }),
      pick('TrashCanLarge', { uniformScale: 0.92 }),
      pick('TrashCanSmall', { uniformScale: 1.0 }),
      pick('TrashCommercial', { uniformScale: 0.95 }),
      pick('Dumpster', { uniformScale: 0.85, maxTrisPerPart: 700 }),
      pick('BusStop', { uniformScale: 0.74, maxTrisPerPart: 950 }),
      pick('FireHydrant', { uniformScale: 0.92, maxTrisPerPart: 550 }),
      pick('PostBox', { uniformScale: 0.95, maxTrisPerPart: 550 }),
      pick('ParkingMeter', { uniformScale: 1.0, maxTrisPerPart: 550 }),
      pick('Crossing', { uniformScale: 1.05 }),
      pick('PostBarrier', { uniformScale: 0.88 }),
      pick('PostBarrier2', { uniformScale: 0.88 }),
      pick('Utility', { uniformScale: 0.92 }),
      pick('ATM', { uniformScale: 1.0 }),
      pick('Manhole', { uniformScale: 0.95, maxTrisPerPart: 420 }),
      pick('StormDrain', { uniformScale: 0.90, maxTrisPerPart: 450 }),
      pick('Drain', { uniformScale: 0.92, maxTrisPerPart: 450 }),
      pick('Grate', { uniformScale: 0.82, maxTrisPerPart: 480 }),
      pick('pallet1', { uniformScale: 0.85 }),
      pick('pallet2', { uniformScale: 0.85 }),
      pick('Tarp', { uniformScale: 0.85 }),
    ]);
    const benches = [b0, b1, b2, b3];
    const bins = [bin0, bin1, bin2, bin3];

    const allPrefabs = [
      lamp,
      ...benches,
      ...bins,
      recycling,
      bus,
      hydrant,
      postBox,
      parkingMeter,
      crossing,
      barrier1,
      barrier2,
      utility,
      atm,
      manhole,
      stormDrain,
      drain,
      grate,
      pallet1,
      pallet2,
      tarp,
    ];

    const pack: CityPropsPack = {
      lamp,
      benches,
      bins,
      recycling,
      bus,
      hydrant,
      postBox,
      parkingMeter,
      crossing,
      barrier1,
      barrier2,
      utility,
      atm,
      manhole,
      stormDrain,
      drain,
      grate,
      pallet1,
      pallet2,
      tarp,
      dispose: () => {
        cityPropsPromise = null;
        cityPropsResolved = null;
        disposePrefabList(allPrefabs);
      },
    };
    cityPropsResolved = pack;
    return pack;
  })();
  return cityPropsPromise;
}

let forestPackPromise: Promise<ForestLandscapePack> | null = null;
let forestPackResolved: ForestLandscapePack | null = null;
export function loadForestLandscapePack(): Promise<ForestLandscapePack> {
  if (forestPackPromise) return forestPackPromise;
  forestPackPromise = loadGlb(WORLD_PACK_URLS.firTreeB).then(async (firBScene) => {
    const firTreeB = await bakeSubtreePrefab(firBScene, { uniformScale: 1.02 });
    // Sanitize alpha foliage materials to fast opaque alpha-cutout to avoid transparency overdraw & shader validation issues
    for (const part of firTreeB.parts) {
      for (const mat of part.mats) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.transparent || (std.map && std.alphaTest < 0.05)) {
          std.transparent = false;
          std.alphaTest = 0.45;
          std.depthWrite = true;
          std.side = THREE.DoubleSide;
        }
        std.roughness = Math.max(0.45, Math.min(0.95, Number.isFinite(std.roughness) ? std.roughness : 0.78));
        std.metalness = Math.max(0, Math.min(0.3, Number.isFinite(std.metalness) ? std.metalness : 0.02));
        std.needsUpdate = true;
      }
    }
    const all = [firTreeB];
    const pack: ForestLandscapePack = {
      firTreeB,
      dispose: () => {
        forestPackPromise = null;
        forestPackResolved = null;
        disposePrefabList(all);
      },
    };
    forestPackResolved = pack;
    return pack;
  });
  return forestPackPromise;
}

let grassPackPromise: Promise<GrassPack> | null = null;
let grassPackResolved: GrassPack | null = null;
export function loadGrassPack(): Promise<GrassPack> {
  if (grassPackPromise) return grassPackPromise;
  grassPackPromise = Promise.all([
    loadGlb(WORLD_PACK_URLS.narrowleafGrass),
    loadGlb(WORLD_PACK_URLS.grass),
  ]).then(async ([tuftScene, reedsScene]) => {
    const tuft = await bakeSubtreePrefab(tuftScene, { uniformScale: 1.15, maxTrisPerPart: 220 });
    const reeds = await bakeSubtreePrefab(reedsScene, { uniformScale: 0.30, maxTrisPerPart: 260 });
    const all = [tuft, reeds];
    const pack: GrassPack = {
      tuft,
      reeds,
      dispose: () => {
        grassPackPromise = null;
        grassPackResolved = null;
        disposePrefabList(all);
      },
    };
    grassPackResolved = pack;
    return pack;
  });
  return grassPackPromise;
}

let fencePackPromise: Promise<FencePack | null> | null = null;
let fencePackResolved: FencePack | null = null;
export function loadFencePack(): Promise<FencePack | null> {
  if (fencePackPromise) return fencePackPromise;
  fencePackPromise = (async (): Promise<FencePack | null> => {
    const sceneRoot = await loadGlb(WORLD_PACK_URLS.fences).catch(() => null);
    if (!sceneRoot) return null;
    sceneRoot.updateMatrixWorld(true);

    const styleGroups = new Map<string, THREE.Object3D>();
    sceneRoot.traverse((obj) => {
      if (obj.name && !styleGroups.has(obj.name) && /^Style[124567]$/.test(obj.name)) {
        styleGroups.set(obj.name, obj);
      }
    });

    const pickFromStyle = async (
      styleName: string,
      childName: string,
      uniformScale = 0.0115,
      maxTrisPerPart = 180,
    ): Promise<BakedPrefab | null> => {
      const grp = styleGroups.get(styleName);
      if (!grp) return null;
      let target: THREE.Object3D | null = null;
      grp.traverse((c) => {
        if (!target && c.name === childName) target = c;
      });
      if (!target) return null;
      const prefab = await bakeSubtreePrefab(target, { uniformScale, maxTrisPerPart });
      for (const part of prefab.parts) {
        for (const m of part.mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.roughness = Math.max(0.45, Math.min(0.92, Number.isFinite(std.roughness) ? std.roughness : 0.72));
          std.metalness = Math.max(0, Math.min(0.25, Number.isFinite(std.metalness) ? std.metalness : 0.08));
          std.envMapIntensity = 1.05;
          std.needsUpdate = true;
        }
      }
      return prefab;
    };

    const panelDefs: Array<[string, string]> = [
      ['Style1', 'FenceStyle1Long'],
      ['Style2', 'FenceStyle2Long'],
      ['Style4', 'FenceStyle1Long'],
      ['Style5', 'FenceStyle2Long'],
      ['Style6', 'FenceStyle1Long'],
      ['Style7', 'FenceStyle2Long'],
    ];
    const poleDefs: Array<[string, string]> = [
      ['Style1', 'PoleStyle1High'],
      ['Style4', 'PoleStyle1High'],
      ['Style6', 'PoleStyle1High'],
    ];
    const gateDefs: Array<[string, string]> = [
      ['Style1', 'GateStyle1'],
      ['Style4', 'GateStyle1'],
      ['Style6', 'GateStyle1'],
    ];

    const [rawPanels, rawPoles, rawGates] = await Promise.all([
      Promise.all(panelDefs.map(([s, c]) => pickFromStyle(s, c, 0.0115, 180))),
      Promise.all(poleDefs.map(([s, c]) => pickFromStyle(s, c, 0.0115, 90))),
      Promise.all(gateDefs.map(([s, c]) => pickFromStyle(s, c, 0.0115, 180))),
    ]);
    const panels = rawPanels.filter((p): p is BakedPrefab => p !== null);
    const poles = rawPoles.filter((p): p is BakedPrefab => p !== null);
    const gates = rawGates.filter((p): p is BakedPrefab => p !== null);
    if (panels.length === 0) return null;

    const allPrefabs = [...panels, ...poles, ...gates];
    const pack: FencePack = {
      panels,
      poles: poles.length > 0 ? poles : [panels[0]],
      gates: gates.length > 0 ? gates : [panels[0]],
      dispose: () => {
        fencePackPromise = null;
        fencePackResolved = null;
        disposePrefabList(allPrefabs);
      },
    };
    fencePackResolved = pack;
    return pack;
  })();
  return fencePackPromise;
}

export function disposeWorldPackCache(): void {
  cityPropsResolved?.dispose();
  forestPackResolved?.dispose();
  grassPackResolved?.dispose();
  fencePackResolved?.dispose();
  cityPropsPromise = null;
  forestPackPromise = null;
  grassPackPromise = null;
  fencePackPromise = null;
}
