import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BakedMeshPart, BakedPrefab } from './chelmekWorldPack';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';

export type FoliageCategory = 'grass' | 'flower' | 'bush' | 'tree';

export interface FoliageManifestEntrySpec {
  id: string;
  file: string;
  category: FoliageCategory;
  enabled: boolean;
  scaleMultiplier: number;
  minScale: number;
  maxScale: number;
  density: number;
  windSway: number;
  castShadow: boolean;
  yawOffsetDeg: number;
}

export interface LoadedFoliageEntry {
  spec: FoliageManifestEntrySpec;
  prefab: BakedPrefab;
}

export interface ConfiguredFoliagePack {
  byCategory: Record<FoliageCategory, LoadedFoliageEntry[]>;
}

const FOLIAGE_BASE_URL = resolvePublicAssetUrl('assets/foliage/');
const FOLIAGE_MANIFEST_URL = `${FOLIAGE_BASE_URL}manifest.json`;

const gltfLoader = new GLTFLoader();
let cachedPackPromise: Promise<ConfiguredFoliagePack> | null = null;
const loadedPrefabs: BakedPrefab[] = [];

function emptyPack(): ConfiguredFoliagePack {
  return {
    byCategory: {
      grass: [],
      flower: [],
      bush: [],
      tree: [],
    },
  };
}

function isGlbHeader(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 32) return false;
  return new DataView(buf).getUint32(0, true) === 0x46546c67;
}

function normalizeCategory(raw: unknown): FoliageCategory {
  if (raw === 'grass' || raw === 'flower' || raw === 'bush' || raw === 'tree') return raw;
  return 'grass';
}

const foliageSimplifier = new SimplifyModifier();

function countGeoTris(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

async function simplifyFoliageGeo(geo: THREE.BufferGeometry, maxTris: number): Promise<THREE.BufferGeometry> {
  const tris = countGeoTris(geo);
  if (tris <= maxTris) return geo;
  try {
    const welded = mergeVertices(geo, 1e-4);
    const vCount = welded.getAttribute('position')?.count ?? 0;
    const targetRatio = Math.max(0.22, Math.min(0.85, maxTris / Math.max(1, tris)));
    const keepCount = Math.max(90, Math.floor(vCount * targetRatio));
    const removeCount = Math.max(0, vCount - keepCount);
    if (removeCount < 60) {
      if (welded !== geo) welded.dispose();
      return geo;
    }
    const simplified = await Promise.resolve(
      (foliageSimplifier.modify as unknown as (g: THREE.BufferGeometry, c: number) => THREE.BufferGeometry | Promise<THREE.BufferGeometry>)(
        welded,
        removeCount,
      ),
    );
    if (welded !== geo) welded.dispose();
    if (simplified && countGeoTris(simplified) >= 40) {
      geo.dispose();
      return simplified;
    }
    simplified?.dispose();
    return geo;
  } catch {
    return geo;
  }
}

async function bakeFoliagePrefab(
  root: THREE.Object3D,
  scaleMultiplier: number,
  yawOffsetDeg: number,
  category: FoliageCategory,
): Promise<BakedPrefab> {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) meshes.push(m);
  });

  const combinedBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    if (!m.geometry.boundingBox) continue;
    tmpBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
    combinedBox.union(tmpBox);
  }

  const center = new THREE.Vector3();
  combinedBox.getCenter(center);
  const translateM = new THREE.Matrix4().makeTranslation(-center.x, -combinedBox.min.y, -center.z);
  const rotM = new THREE.Matrix4().makeRotationY((yawOffsetDeg * Math.PI) / 180);
  const scaleM = new THREE.Matrix4().makeScale(scaleMultiplier, scaleMultiplier, scaleMultiplier);
  const postM = new THREE.Matrix4().multiplyMatrices(scaleM, rotM).multiply(translateM);

  const maxTris = category === 'tree' ? 850 : category === 'bush' ? 240 : 180;
  const parts: BakedMeshPart[] = [];
  const finalBox = new THREE.Box3();
  const xf = new THREE.Matrix4();

  for (const m of meshes) {
    let geo = m.geometry.clone();
    xf.multiplyMatrices(postM, m.matrixWorld);
    geo.applyMatrix4(xf);
    geo = await simplifyFoliageGeo(geo, maxTris);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    if (geo.boundingBox) finalBox.union(geo.boundingBox);

    const rawMats = Array.isArray(m.material) ? m.material : [m.material];
    parts.push({ geo, mats: rawMats });
  }

  const size = new THREE.Vector3();
  finalBox.getSize(size);
  return { parts, size };
}

async function fetchGlbPrefab(
  url: string,
  scaleMultiplier: number,
  yawOffsetDeg: number,
  category: FoliageCategory,
): Promise<BakedPrefab | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    if (!isGlbHeader(buf)) return null;
    const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
    const sceneRoot = await new Promise<THREE.Object3D>((resolve, reject) => {
      gltfLoader.parse(buf, baseDir, (gltf) => resolve(gltf.scene), reject);
    });
    const prefab = await bakeFoliagePrefab(sceneRoot, scaleMultiplier, yawOffsetDeg, category);
    if (prefab.parts.length === 0) return null;
    loadedPrefabs.push(prefab);
    return prefab;
  } catch {
    return null;
  }
}

export async function loadConfiguredFoliagePack(): Promise<ConfiguredFoliagePack> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return emptyPack();
  if (cachedPackPromise) return cachedPackPromise;

  cachedPackPromise = (async () => {
    const out = emptyPack();
    try {
      const res = await fetch(FOLIAGE_MANIFEST_URL, { cache: 'no-cache' });
      if (!res.ok) return out;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('json')) return out;

      const json = (await res.json()) as {
        entries?: Array<Partial<FoliageManifestEntrySpec>>;
      } | null;
      const list = Array.isArray(json?.entries) ? json.entries : [];
      if (list.length === 0) return out;

      const jobs = list.map(async (raw, idx): Promise<LoadedFoliageEntry | null> => {
        if (!raw || raw.enabled === false || typeof raw.file !== 'string' || !raw.file.trim()) return null;
        const file = raw.file.trim();
        const url =
          file.startsWith('http://') || file.startsWith('https://')
            ? file
            : file.startsWith('/')
              ? resolvePublicAssetUrl(file)
              : `${FOLIAGE_BASE_URL}${file}`;
        const spec: FoliageManifestEntrySpec = {
          id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `foliage-${idx + 1}`,
          file,
          category: normalizeCategory(raw.category),
          enabled: true,
          scaleMultiplier: typeof raw.scaleMultiplier === 'number' && raw.scaleMultiplier > 0.05 ? raw.scaleMultiplier : 1,
          minScale: typeof raw.minScale === 'number' && raw.minScale > 0.1 ? raw.minScale : 0.85,
          maxScale: typeof raw.maxScale === 'number' && raw.maxScale > 0.1 ? raw.maxScale : 1.25,
          density: typeof raw.density === 'number' && raw.density > 0.05 ? raw.density : 1,
          windSway: typeof raw.windSway === 'number' && raw.windSway >= 0 ? raw.windSway : 0.12,
          castShadow: Boolean(raw.castShadow),
          yawOffsetDeg: typeof raw.yawOffsetDeg === 'number' ? raw.yawOffsetDeg : 0,
        };
        const prefab = await fetchGlbPrefab(url, spec.scaleMultiplier, spec.yawOffsetDeg, spec.category);
        if (!prefab) return null;
        return { spec, prefab };
      });

      const resolved = await Promise.all(jobs);
      for (const item of resolved) {
        if (item) out.byCategory[item.spec.category].push(item);
      }
      return out;
    } catch {
      return out;
    }
  })();

  return cachedPackPromise;
}

export function disposeFoliageAssetCache(): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  for (const prefab of loadedPrefabs) {
    for (const part of prefab.parts) {
      if (!seenGeo.has(part.geo)) {
        seenGeo.add(part.geo);
        part.geo.dispose();
      }
      for (const m of part.mats) {
        if (m && !seenMat.has(m)) {
          seenMat.add(m);
          m.dispose();
        }
      }
    }
  }
  loadedPrefabs.length = 0;
  cachedPackPromise = null;
}
