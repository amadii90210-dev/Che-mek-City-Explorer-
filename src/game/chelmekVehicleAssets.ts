import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type VehicleModelId = string;

export type VehicleRole = 'starter' | 'civilian' | 'sport' | 'suv' | 'van' | 'police' | 'helicopter';

export type VehicleProxyStyle = 'sport' | 'hatch' | 'suv' | 'van';

export interface ConfiguredVehicleSlot {
  id: string;
  displayName: string;
  role: VehicleRole;
  style: VehicleProxyStyle;
  length: number;
  width: number;
  wheelbase: number;
  wheelRadius: number;
  hoodH: number;
  roofH: number;
  clearance: number;
  maxSpeed: number;
  acc: number;
  defaultColor: string;
  glbUrl: string;
  yawOffsetDeg: number;
  scaleMultiplier: number;
  yOffset: number;
}

export interface VehicleManifestEntry {
  id?: string;
  name?: string;
  displayName?: string;
  file?: string;
  enabled?: boolean;
  role?: VehicleRole;
  style?: VehicleProxyStyle;
  length?: number;
  width?: number;
  wheelbase?: number;
  wheelRadius?: number;
  hoodH?: number;
  roofH?: number;
  clearance?: number;
  maxSpeed?: number;
  acc?: number;
  color?: string;
  yawOffsetDeg?: number;
  scaleMultiplier?: number;
  yOffset?: number;
}

export interface VehicleManifest {
  version?: number;
  vehicles?: VehicleManifestEntry[];
  files?: Record<string, string | VehicleManifestEntry>;
}

interface CachedPrototype {
  scene: THREE.Group;
  length: number;
  width: number;
  lightRigBounds?: {
    frontZ: number;
    rearZ: number;
    lampX: number;
    frontY: number;
    rearY: number;
  };
}

export const AUTOMOTIVE_PAINT_PALETTE: ReadonlyArray<string> = [
  '#c81e1e', // Rosso Corsa / Crimson
  '#1e3a5f', // Midnight Metallic Blue
  '#d8dde4', // Pearl Metallic Silver
  '#1f242c', // Obsidian Graphite
  '#234d3c', // British Racing Green
  '#d97706', // Burnt Amber Orange
  '#eef2f7', // Alpine Pearl White
  '#3b82f6', // Cobalt Electric Blue
  '#6b2135', // Deep Burgundy Wine
  '#525b66', // Titanium Steel Grey
  '#b48a3e', // Champagne Gold
  '#0f4c5c', // Aegean Teal Metallic
  '#312e81', // Indigo Metallic
  '#8b2635', // Carmine Metallic
  '#3d4a3d', // Moss Slate Green
  '#ca8a04', // Sunburst Yellow
];

const VEHICLES_BASE_URL = resolvePublicAssetUrl('assets/vehicles/');
const MANIFEST_URL = `${VEHICLES_BASE_URL}manifest.json`;

const ROLE_DEFAULTS: Record<
  VehicleRole,
  { style: VehicleProxyStyle; length: number; width: number; wheelbase: number; wheelRadius: number; hoodH: number; roofH: number; clearance: number; maxSpeed: number; acc: number; color: string }
> = {
  starter: { style: 'sport', length: 4.5, width: 1.82, wheelbase: 2.72, wheelRadius: 0.34, hoodH: 0.88, roofH: 1.38, clearance: 0.17, maxSpeed: 34, acc: 9.2, color: '#2b323c' },
  civilian: { style: 'hatch', length: 4.25, width: 1.78, wheelbase: 2.6, wheelRadius: 0.33, hoodH: 0.89, roofH: 1.44, clearance: 0.18, maxSpeed: 31, acc: 8.2, color: '#5c6672' },
  sport: { style: 'sport', length: 4.52, width: 1.84, wheelbase: 2.72, wheelRadius: 0.34, hoodH: 0.84, roofH: 1.32, clearance: 0.16, maxSpeed: 36, acc: 10.0, color: '#2b323c' },
  suv: { style: 'suv', length: 4.55, width: 1.9, wheelbase: 2.74, wheelRadius: 0.37, hoodH: 1.06, roofH: 1.66, clearance: 0.24, maxSpeed: 31, acc: 7.8, color: '#3b4a3e' },
  van: { style: 'van', length: 4.75, width: 1.94, wheelbase: 2.82, wheelRadius: 0.36, hoodH: 1.14, roofH: 1.88, clearance: 0.2, maxSpeed: 27, acc: 6.4, color: '#d4cfc2' },
  police: { style: 'sport', length: 4.65, width: 1.84, wheelbase: 2.78, wheelRadius: 0.35, hoodH: 0.92, roofH: 1.46, clearance: 0.18, maxSpeed: 35, acc: 9.5, color: '#eef1f5' },
  helicopter: { style: 'sport', length: 10.6, width: 2.35, wheelbase: 3.1, wheelRadius: 0.35, hoodH: 1.4, roofH: 3.05, clearance: 0.42, maxSpeed: 64, acc: 18, color: '#394048' },
};

let manifestPromise: Promise<VehicleManifest | null> | null = null;
let catalogPromise: Promise<ConfiguredVehicleSlot[]> | null = null;
let resolvedCatalog: ConfiguredVehicleSlot[] = [];
const slotById = new Map<string, ConfiguredVehicleSlot>();
const prototypePromises = new Map<string, Promise<CachedPrototype | null>>();
const loadedPrototypes = new Map<string, CachedPrototype>();
const tintedMaterialCache = new Map<string, THREE.Material>();
let sharedGltfLoader: GLTFLoader | null = null;
let sharedSimplifier: SimplifyModifier | null = null;
let csmRegistrar: ((root: THREE.Object3D) => void) | null = null;

export function setVehicleCsmRegistrar(fn: ((root: THREE.Object3D) => void) | null): void {
  csmRegistrar = fn;
}

const PRIORITY_VEHICLE_IDS: ReadonlyArray<string> = [
  '2016_bmw_m3_f80',
  '2003_ford_crown_victoria_interceptor',
  '2013_mercedes-benz_c63_amg',
  '2008_volkswagen_scirocco_20_tsi',
];

let sharedHeadlightFlareTex: THREE.CanvasTexture | null = null;
let sharedBeamPoolTex: THREE.CanvasTexture | null = null;
let sharedHeadlightBeamGeo: THREE.CylinderGeometry | null = null;
let sharedAsphaltPoolGeo: THREE.PlaneGeometry | null = null;

function getHeadlightFlareTexture(): THREE.CanvasTexture {
  if (sharedHeadlightFlareTex) return sharedHeadlightFlareTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    rad.addColorStop(0.18, 'rgba(255, 250, 232, 0.94)');
    rad.addColorStop(0.45, 'rgba(255, 234, 188, 0.42)');
    rad.addColorStop(1, 'rgba(255, 220, 160, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle crisp horizontal anamorphic headlight streak
    const streak = ctx.createLinearGradient(4, 64, 124, 64);
    streak.addColorStop(0, 'rgba(255, 248, 226, 0)');
    streak.addColorStop(0.5, 'rgba(255, 254, 246, 0.55)');
    streak.addColorStop(1, 'rgba(255, 248, 226, 0)');
    ctx.fillStyle = streak;
    ctx.fillRect(4, 60, 120, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.persistentCache = true;
  sharedHeadlightFlareTex = tex;
  return tex;
}

function getHeadlightBeamPoolTexture(): THREE.CanvasTexture {
  if (sharedBeamPoolTex) return sharedBeamPoolTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 236, 4, 64, 130, 136);
    grad.addColorStop(0, 'rgba(255, 250, 230, 0.85)');
    grad.addColorStop(0.4, 'rgba(255, 244, 214, 0.46)');
    grad.addColorStop(0.75, 'rgba(255, 236, 194, 0.14)');
    grad.addColorStop(1, 'rgba(255, 230, 180, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.persistentCache = true;
  sharedBeamPoolTex = tex;
  return tex;
}

function getHeadlightBeamGeo(): THREE.CylinderGeometry {
  if (sharedHeadlightBeamGeo) return sharedHeadlightBeamGeo;
  // Open-ended tapered beam starting at y=0 and extending +9.2m along +Z
  const geo = new THREE.CylinderGeometry(0.14, 1.38, 9.2, 14, 1, true);
  geo.translate(0, -4.6, 0);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / 9.2, 0, 1);
    const fade = Math.pow(1 - t, 1.8) * THREE.MathUtils.smoothstep(t, 0, 0.06);
    colors[i * 3] = fade;
    colors[i * 3 + 1] = fade;
    colors[i * 3 + 2] = fade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  sharedHeadlightBeamGeo = geo;
  return geo;
}

function getAsphaltPoolGeo(): THREE.PlaneGeometry {
  if (sharedAsphaltPoolGeo) return sharedAsphaltPoolGeo;
  const geo = new THREE.PlaneGeometry(3.4, 9.6);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 4.8);
  sharedAsphaltPoolGeo = geo;
  return geo;
}

export interface CarLightBounds {
  frontZ: number;
  rearZ: number;
  lampX: number;
  frontY: number;
  rearY: number;
}

/**
 * Attaches crisp xenon front headlight lens flares, volumetric forward light cones,
 * forward asphalt light projection pool, and ruby rear taillight glow sprites.
 * Safe for both GLB and procedural vehicles with zero dynamic light shadow overhead.
 */
export function attachCarLightRig(vehicleGroup: THREE.Group, bounds: CarLightBounds): void {
  const existing = vehicleGroup.getObjectByName('carLightRig');
  if (existing) {
    existing.parent?.remove(existing);
    existing.traverse((obj) => {
      const mat = (obj as THREE.Mesh | THREE.Sprite).material;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
  }

  const rig = new THREE.Group();
  rig.name = 'carLightRig';
  vehicleGroup.add(rig);

  const flareTex = getHeadlightFlareTexture();
  const poolTex = getHeadlightBeamPoolTexture();
  const beamGeo = getHeadlightBeamGeo();
  const poolGeo = getAsphaltPoolGeo();

  const frontFlareMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: '#fff6e0',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const rearFlareMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: '#ff2626',
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff3d6',
    vertexColors: true,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    color: '#ffefd0',
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const frontSprites: THREE.Sprite[] = [];
  const rearSprites: THREE.Sprite[] = [];
  const beams: THREE.Mesh[] = [];

  for (const sx of [-1, 1]) {
    const fSp = new THREE.Sprite(frontFlareMat);
    fSp.position.set(sx * bounds.lampX, bounds.frontY, bounds.frontZ + 0.06);
    fSp.scale.set(0.76, 0.42, 1);
    rig.add(fSp);
    frontSprites.push(fSp);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(sx * bounds.lampX, bounds.frontY - 0.02, bounds.frontZ + 0.04);
    beam.rotation.x = 0.075; // Aim gently downward toward road surface
    beam.renderOrder = 2;
    rig.add(beam);
    beams.push(beam);

    const rSp = new THREE.Sprite(rearFlareMat);
    rSp.position.set(sx * bounds.lampX, bounds.rearY, bounds.rearZ - 0.06);
    rSp.scale.set(0.58, 0.34, 1);
    rig.add(rSp);
    rearSprites.push(rSp);
  }

  const asphaltPool = new THREE.Mesh(poolGeo, poolMat);
  asphaltPool.position.set(0, 0.045, bounds.frontZ - 0.15);
  asphaltPool.renderOrder = 1;
  rig.add(asphaltPool);

  const setLights = (beamPower: number, brakePower = 0) => {
    const bp = THREE.MathUtils.clamp(beamPower, 0, 1.8);
    const brk = THREE.MathUtils.clamp(brakePower, 0, 1.5);
    frontFlareMat.opacity = Math.min(0.95, 0.42 + bp * 0.46);
    const fScaleX = 0.62 + bp * 0.28;
    const fScaleY = 0.34 + bp * 0.18;
    for (let i = 0; i < frontSprites.length; i++) {
      frontSprites[i].scale.set(fScaleX, fScaleY, 1);
      frontSprites[i].visible = bp > 0.02;
    }
    beamMat.opacity = bp * 0.22;
    for (let i = 0; i < beams.length; i++) {
      beams[i].visible = bp > 0.08;
    }
    poolMat.opacity = bp * 0.28;
    asphaltPool.visible = bp > 0.08;

    rearFlareMat.opacity = Math.min(0.95, 0.36 + bp * 0.24 + brk * 0.42);
    const rScaleX = 0.50 + brk * 0.26;
    const rScaleY = 0.28 + brk * 0.16;
    for (let i = 0; i < rearSprites.length; i++) {
      rearSprites[i].scale.set(rScaleX, rScaleY, 1);
      rearSprites[i].visible = bp > 0.02 || brk > 0.05;
    }
  };

  setLights(0.68, 0.15);
  vehicleGroup.userData.setLights = setLights;
}

function formatFallbackName(id: string): string {
  return id
    .replace(/\.glb$|\.gltf$/i, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function resolveAssetUrl(file: string): string {
  const trimmed = file.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return trimmed.startsWith('/') ? resolvePublicAssetUrl(trimmed) : `${VEHICLES_BASE_URL}${trimmed}`;
}

function normalizeEntry(id: string, raw: string | VehicleManifestEntry): ConfiguredVehicleSlot | null {
  if (!id) return null;
  if (typeof raw === 'string') {
    const glbUrl = resolveAssetUrl(raw);
    if (!glbUrl) return null;
    const role: VehicleRole = id === 'ah1z-super-cobra' || id.includes('hornet') ? 'helicopter' : 'civilian';
    const d = ROLE_DEFAULTS[role];
    return {
      id,
      displayName: formatFallbackName(id),
      role,
      style: d.style,
      length: d.length,
      width: d.width,
      wheelbase: d.wheelbase,
      wheelRadius: d.wheelRadius,
      hoodH: d.hoodH,
      roofH: d.roofH,
      clearance: d.clearance,
      maxSpeed: d.maxSpeed,
      acc: d.acc,
      defaultColor: d.color,
      glbUrl,
      yawOffsetDeg: 0,
      scaleMultiplier: 1,
      yOffset: 0,
    };
  }
  if (raw.enabled === false) return null;
  const file = (raw.file || `${id}.glb`).trim();
  const glbUrl = resolveAssetUrl(file);
  if (!glbUrl) return null;
  const role: VehicleRole = raw.role ?? (id === 'ah1z-super-cobra' ? 'helicopter' : 'civilian');
  const d = ROLE_DEFAULTS[role] ?? ROLE_DEFAULTS.civilian;
  const style: VehicleProxyStyle = raw.style ?? d.style;
  return {
    id,
    displayName: (raw.displayName || raw.name || formatFallbackName(id)).trim(),
    role,
    style,
    length: typeof raw.length === 'number' && raw.length > 1 ? raw.length : d.length,
    width: typeof raw.width === 'number' && raw.width > 0.8 ? raw.width : d.width,
    wheelbase: typeof raw.wheelbase === 'number' && raw.wheelbase > 1 ? raw.wheelbase : d.wheelbase,
    wheelRadius: typeof raw.wheelRadius === 'number' && raw.wheelRadius > 0.15 ? raw.wheelRadius : d.wheelRadius,
    hoodH: typeof raw.hoodH === 'number' && raw.hoodH > 0.4 ? raw.hoodH : d.hoodH,
    roofH: typeof raw.roofH === 'number' && raw.roofH > 0.8 ? raw.roofH : d.roofH,
    clearance: typeof raw.clearance === 'number' && raw.clearance >= 0.05 ? raw.clearance : d.clearance,
    maxSpeed: typeof raw.maxSpeed === 'number' && raw.maxSpeed > 5 ? raw.maxSpeed : d.maxSpeed,
    acc: typeof raw.acc === 'number' && raw.acc > 2 ? raw.acc : d.acc,
    defaultColor: typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : d.color,
    glbUrl,
    yawOffsetDeg: typeof raw.yawOffsetDeg === 'number' ? raw.yawOffsetDeg : 0,
    scaleMultiplier:
      typeof raw.scaleMultiplier === 'number' && raw.scaleMultiplier > 0.1 && raw.scaleMultiplier < 5
        ? raw.scaleMultiplier
        : 1,
    yOffset: typeof raw.yOffset === 'number' ? raw.yOffset : 0,
  };
}

async function loadVehicleManifest(): Promise<VehicleManifest | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  if (manifestPromise) return manifestPromise;

  manifestPromise = fetch(MANIFEST_URL, { cache: 'no-cache' })
    .then(async (res) => {
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('json')) return null;
      const data = (await res.json()) as VehicleManifest;
      if (!data || typeof data !== 'object') return { version: 2, vehicles: [], files: {} };
      return data;
    })
    .catch(() => null);

  return manifestPromise;
}

export async function loadVehicleCatalog(): Promise<ConfiguredVehicleSlot[]> {
  if (catalogPromise) return catalogPromise;
  catalogPromise = loadVehicleManifest().then((manifest) => {
    const slots: ConfiguredVehicleSlot[] = [];
    slotById.clear();

    if (manifest && Array.isArray(manifest.vehicles)) {
      for (let i = 0; i < manifest.vehicles.length; i++) {
        const raw = manifest.vehicles[i];
        const id = (raw?.id || raw?.file?.replace(/\.(glb|gltf)$/i, '') || `car-${i + 1}`).trim();
        const slot = normalizeEntry(id, raw);
        if (slot && !slotById.has(slot.id)) {
          slotById.set(slot.id, slot);
          slots.push(slot);
        }
      }
    }

    if (manifest && manifest.files && typeof manifest.files === 'object') {
      for (const [id, raw] of Object.entries(manifest.files)) {
        if (!raw) continue;
        const slot = normalizeEntry(id.trim(), raw);
        if (slot && !slotById.has(slot.id)) {
          slotById.set(slot.id, slot);
          slots.push(slot);
        }
      }
    }

    resolvedCatalog = slots;
    return slots;
  });
  return catalogPromise;
}

export function getLoadedVehicleCatalog(): ConfiguredVehicleSlot[] {
  return resolvedCatalog;
}

export function getVehicleSlotSpec(modelId?: string): ConfiguredVehicleSlot | undefined {
  if (!modelId) return undefined;
  return slotById.get(modelId);
}

export function getVehicleSlotsByRoles(roles: readonly VehicleRole[]): ConfiguredVehicleSlot[] {
  const roleSet = new Set(roles);
  return resolvedCatalog.filter((s) => roleSet.has(s.role));
}

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
  return sharedGltfLoader;
}

function getSimplifier(): SimplifyModifier {
  if (!sharedSimplifier) sharedSimplifier = new SimplifyModifier();
  return sharedSimplifier;
}

function isGlbMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 32) return false;
  const view = new DataView(buf);
  return view.getUint32(0, true) === 0x46546c67;
}

/**
 * Bakes any THREE.SkinnedMesh inside `root` into a rigid THREE.Mesh so
 * Object3D.clone(true) preserves skinned wheels cleanly without collapsed skeletons.
 */
function bakeSkinnedMeshesToRigid(root: THREE.Object3D): void {
  const skinnedList: THREE.SkinnedMesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedList.push(obj as THREE.SkinnedMesh);
    }
  });
  if (skinnedList.length === 0) return;

  root.updateMatrixWorld(true);
  const vPos = new THREE.Vector3();
  const vEnd = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  for (const skinned of skinnedList) {
    if (!skinned.parent || !skinned.geometry) continue;
    skinned.skeleton?.update();

    const geo = skinned.geometry.clone();
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        vPos.fromBufferAttribute(pos, i);
        if (norm) {
          vNorm.fromBufferAttribute(norm, i);
          vEnd.copy(vPos).addScaledVector(vNorm, 0.01);
          skinned.applyBoneTransform(i, vEnd);
        }
        skinned.applyBoneTransform(i, vPos);
        pos.setXYZ(i, vPos.x, vPos.y, vPos.z);
        if (norm) {
          vEnd.sub(vPos);
          if (vEnd.lengthSq() > 1e-12) {
            vEnd.normalize();
            norm.setXYZ(i, vEnd.x, vEnd.y, vEnd.z);
          }
        }
      }
      pos.needsUpdate = true;
      if (norm) norm.needsUpdate = true;
    }

    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const rigid = new THREE.Mesh(geo, skinned.material);
    rigid.name = skinned.name;
    rigid.position.copy(skinned.position);
    rigid.quaternion.copy(skinned.quaternion);
    rigid.scale.copy(skinned.scale);
    rigid.castShadow = skinned.castShadow;
    rigid.receiveShadow = skinned.receiveShadow;
    rigid.userData = { ...skinned.userData };

    const parent = skinned.parent;
    const idx = parent.children.indexOf(skinned);
    parent.add(rigid);
    if (idx >= 0) {
      parent.children.pop();
      parent.children.splice(idx, 0, rigid);
    }
    parent.remove(skinned);
    skinned.geometry.dispose();
  }
}

function getTriangleCount(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

async function optimizeHighPolyMeshes(root: THREE.Object3D): Promise<void> {
  let totalTris = 0;
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      meshes.push(m);
      totalTris += getTriangleCount(m.geometry);
    }
  });
  if (totalTris <= 28000) return;

  const simplifier = getSimplifier();
  const targetRatio = Math.max(0.16, Math.min(0.65, 22000 / Math.max(1, totalTris)));
  for (const m of meshes) {
    const tris = getTriangleCount(m.geometry);
    if (tris < 1200) continue;
    try {
      const welded = mergeVertices(m.geometry, 1e-4);
      const vCount = welded.getAttribute('position')?.count ?? 0;
      const keepCount = Math.max(420, Math.floor(vCount * targetRatio));
      const removeCount = Math.max(0, vCount - keepCount);
      if (removeCount < 200) {
        if (welded !== m.geometry) welded.dispose();
        continue;
      }
      const simplified = await Promise.resolve(
        (simplifier.modify as unknown as (g: THREE.BufferGeometry, c: number) => THREE.BufferGeometry | Promise<THREE.BufferGeometry>)(
          welded,
          removeCount,
        ),
      );
      if (welded !== m.geometry) welded.dispose();
      if (simplified && getTriangleCount(simplified) >= 120) {
        simplified.computeBoundingBox();
        simplified.computeBoundingSphere();
        m.geometry.dispose();
        m.geometry = simplified;
      } else {
        simplified?.dispose();
      }
    } catch {
      // Keep original mesh if topology cannot be welded cleanly
    }
  }
}

const WHEEL_PATTERNS: ReadonlyArray<RegExp> = [
  /wheel.*(fl|front[_-]?l|lf)|^(fl|front[_-]?left)[_-]?wheel/i,
  /wheel.*(fr|front[_-]?r|rf)|^(fr|front[_-]?right)[_-]?wheel/i,
  /wheel.*(rl|rear[_-]?l|lr|back[_-]?l)|^(rl|rear[_-]?left)[_-]?wheel/i,
  /wheel.*(rr|rear[_-]?r|back[_-]?r)|^(rr|rear[_-]?right)[_-]?wheel/i,
];

const WHEEL_NAME_RE = /wheel|tire|tyre/i;
// Note: 'arm' was intentionally removed from exclusion so SkinnedMesh NFS wheel_ARM* nodes get baked & detected cleanly!
const WHEEL_EXCLUDE_RE =
  /steering|steer|caliper|brake|hub|disc|rotor|axis|stationary|suspension|strut|spring|axle|axel|fender|arch|well/i;

function isNodeOrAncestorNamed(obj: THREE.Object3D, stopAt: THREE.Object3D): { wheelLike: boolean; excluded: boolean } {
  let cur: THREE.Object3D | null = obj;
  let wheelLike = false;
  while (cur && cur !== stopAt) {
    const n = cur.name || '';
    if (WHEEL_EXCLUDE_RE.test(n)) return { wheelLike: false, excluded: true };
    if (WHEEL_NAME_RE.test(n)) wheelLike = true;
    cur = cur.parent;
  }
  return { wheelLike, excluded: false };
}

function isGlassOrLightMaterial(mat: THREE.Material | THREE.Material[]): boolean {
  const m = Array.isArray(mat) ? mat[0] : mat;
  if (!m) return false;
  const n = (m.name || '').toLowerCase();
  if (/glass|window|windshield|transparent/i.test(n)) return true;
  if ('transparent' in m && m.transparent && 'opacity' in m && m.opacity < 0.85) return true;
  return false;
}

function buildPivotBuckets(
  root: THREE.Group,
  buckets: [THREE.Mesh[], THREE.Mesh[], THREE.Mesh[], THREE.Mesh[]],
  bucketBoxes: [THREE.Box3, THREE.Box3, THREE.Box3, THREE.Box3],
): THREE.Object3D[] {
  const pivots: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const center = new THREE.Vector3();
    bucketBoxes[i].getCenter(center);
    const pivot = new THREE.Group();
    pivot.name = `glbWheelPivot_${i}`;
    pivot.rotation.order = 'YXZ';
    pivot.position.copy(center);
    root.add(pivot);
    pivot.updateMatrixWorld(true);
    for (const mesh of buckets[i]) {
      pivot.attach(mesh);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
    }
    pivots.push(pivot);
  }
  return pivots;
}

function mountGlbWheelPivots(root: THREE.Group): THREE.Object3D[] {
  // Fast path 0: pre-built glbWheelPivot_0..3 baked during prototype normalization
  const prebuilt: Array<THREE.Object3D | null> = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const found = root.getObjectByName(`glbWheelPivot_${i}`);
    if (found) {
      found.rotation.order = 'YXZ';
      prebuilt[i] = found;
    }
  }
  if (prebuilt.every((w): w is THREE.Object3D => w !== null)) {
    return prebuilt;
  }

  // Fast path 1: explicit FL/FR/RL/RR nodes with local rotation
  const explicit: Array<THREE.Object3D | null> = [null, null, null, null];
  root.traverse((obj) => {
    if (!obj.name) return;
    for (let i = 0; i < 4; i++) {
      if (!explicit[i] && WHEEL_PATTERNS[i].test(obj.name)) {
        obj.rotation.order = 'YXZ';
        explicit[i] = obj;
      }
    }
  });
  if (explicit.every((w): w is THREE.Object3D => w !== null)) {
    return explicit;
  }

  // Pass 2: Name-based wheel detection in normalized vehicle space
  root.updateMatrixWorld(true);
  const vehBox = new THREE.Box3().setFromObject(root);
  const vehSize = new THREE.Vector3();
  vehBox.getSize(vehSize);

  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relBox = new THREE.Box3();
  const relCenter = new THREE.Vector3();
  const relSize = new THREE.Vector3();
  const relMat = new THREE.Matrix4();

  // Order matches chelmekEngine: [0]=frontL, [1]=frontR, [2]=rearL, [3]=rearR
  const namedBuckets: [THREE.Mesh[], THREE.Mesh[], THREE.Mesh[], THREE.Mesh[]] = [[], [], [], []];
  const namedBoxes: [THREE.Box3, THREE.Box3, THREE.Box3, THREE.Box3] = [
    new THREE.Box3(),
    new THREE.Box3(),
    new THREE.Box3(),
    new THREE.Box3(),
  ];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const tag = isNodeOrAncestorNamed(mesh, root);
    if (!tag.wheelLike || tag.excluded) return;

    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
    relBox.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
    relBox.getCenter(relCenter);
    relBox.getSize(relSize);

    if (
      Math.abs(relCenter.x) < vehSize.x * 0.2 ||
      Math.abs(relCenter.z) < vehSize.z * 0.16 ||
      relCenter.y > vehSize.y * 0.62 ||
      Math.max(relSize.y, relSize.z) < 0.16
    ) {
      return;
    }

    const qIdx = (relCenter.z >= 0 ? 0 : 2) + (relCenter.x >= 0 ? 1 : 0);
    namedBuckets[qIdx].push(mesh);
    namedBoxes[qIdx].union(relBox);
  });

  if (namedBuckets.every((b) => b.length > 0)) {
    return buildPivotBuckets(root, namedBuckets, namedBoxes);
  }

  // Pass 3: Geometric 4-corner wheel fallback for GLBs whose wheels are named e.g. piece_4.* or Object_41..51
  const geoBuckets: [THREE.Mesh[], THREE.Mesh[], THREE.Mesh[], THREE.Mesh[]] = [[], [], [], []];
  const geoBoxes: [THREE.Box3, THREE.Box3, THREE.Box3, THREE.Box3] = [
    new THREE.Box3(),
    new THREE.Box3(),
    new THREE.Box3(),
    new THREE.Box3(),
  ];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (isGlassOrLightMaterial(mesh.material)) return;
    const tag = isNodeOrAncestorNamed(mesh, root);
    if (tag.excluded) return;

    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
    relBox.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
    relBox.getCenter(relCenter);
    relBox.getSize(relSize);

    const diam = Math.max(relSize.y, relSize.z);
    const minYZ = Math.max(0.05, Math.min(relSize.y, relSize.z));
    const roundness = diam / minYZ;
    const inCornerX = Math.abs(relCenter.x) >= vehSize.x * 0.25;
    const inCornerZ = Math.abs(relCenter.z) >= vehSize.z * 0.18 && Math.abs(relCenter.z) <= vehSize.z * 0.48;
    const inWheelHeight = relCenter.y <= vehSize.y * 0.48 && relBox.min.y <= vehSize.y * 0.24;
    const wheelSizeMatch = diam >= 0.34 && diam <= 1.15 && relSize.x >= 0.06 && relSize.x <= 0.58 && roundness <= 1.75;

    if (!inCornerX || !inCornerZ || !inWheelHeight || !wheelSizeMatch) {
      return;
    }

    const qIdx = (relCenter.z >= 0 ? 0 : 2) + (relCenter.x >= 0 ? 1 : 0);
    geoBuckets[qIdx].push(mesh);
    geoBoxes[qIdx].union(relBox);
  });

  if (geoBuckets.every((b) => b.length > 0)) {
    return buildPivotBuckets(root, geoBuckets, geoBoxes);
  }

  return [];
}

/**
 * Merges static non-wheel / non-rotor opaque submeshes that share identical material and attribute layout
 * to slash draw calls (e.g. Ferrari Testarossa 82 meshes -> ~12 meshes).
 */
function mergeStaticVehicleMeshes(root: THREE.Group, isHelicopter: boolean): void {
  const protectedObjs = new Set<THREE.Object3D>();
  for (let i = 0; i < 4; i++) {
    const pivot = root.getObjectByName(`glbWheelPivot_${i}`);
    if (pivot) {
      pivot.traverse((c) => protectedObjs.add(c));
    }
  }
  root.traverse((obj) => {
    if (isHelicopter && obj.name && /main.?rotor|rotor.?main|top.?rotor|tail.?rotor|rear.?rotor/i.test(obj.name)) {
      obj.traverse((c) => protectedObjs.add(c));
    }
    if (obj.name && WHEEL_PATTERNS.some((re) => re.test(obj.name))) {
      obj.traverse((c) => protectedObjs.add(c));
    }
  });

  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  interface Bucket {
    mat: THREE.Material;
    meshes: THREE.Mesh[];
  }
  const groups = new Map<string, Bucket>();

  root.traverse((obj) => {
    if (protectedObjs.has(obj)) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || Array.isArray(mesh.material)) return;
    const mat = mesh.material;
    if (!mat) return;
    const attrKeys = Object.keys(mesh.geometry.attributes).sort().join(',');
    const key = `${mat.uuid}|${attrKeys}`;
    let b = groups.get(key);
    if (!b) {
      b = { mat, meshes: [] };
      groups.set(key, b);
    }
    b.meshes.push(mesh);
  });

  for (const bucket of groups.values()) {
    if (bucket.meshes.length < 2) continue;
    const prepared: THREE.BufferGeometry[] = [];
    for (const m of bucket.meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMat.multiplyMatrices(rootInv, m.matrixWorld);
      g.applyMatrix4(relMat);
      prepared.push(g);
    }
    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(merged, bucket.mat);
    mergedMesh.name = `merged_${bucket.mat.name || 'part'}`;
    mergedMesh.castShadow = true;
    mergedMesh.receiveShadow = true;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.updateMatrix();
    root.add(mergedMesh);

    for (const old of bucket.meshes) {
      old.parent?.remove(old);
      old.geometry.dispose();
    }
  }
}

const EXCLUDE_PAINT_RE =
  /glass|window|windshield|black|tire|tyre|wheel|chrome|chrom|interior|engine|doorjam|misc|bottom|grille|grill|brake|disc|disk|caliper|light|lamp|redcover|lit\b|badge|decal|shadow|carbon|plastic|rubber|leather|metal_swatch|mirror|exhaust|plate/i;
const EXPLICIT_PAINT_RE = /^(carpaint|skin_0|carskin|white|chassis|paint|body|mat_.*body|mat_.*paint)/i;

const LIGHT_MAT_RE = /headlight|frontlight|brakelight|taillight|redcover|light|lamp|foglight|indicator|signal|turn|\blit\b/i;

function makeXenonHeadlightMat(baseName: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: `${baseName}_headlight_xenon`,
    color: 0xffffff,
    emissive: new THREE.Color(0xfff5dc),
    emissiveIntensity: 5.2,
    roughness: 0.08,
    metalness: 0.1,
    envMapIntensity: 1.8,
  });
}

function makeRubyTaillightMat(baseName: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: `${baseName}_taillight_ruby`,
    color: 0xd91818,
    emissive: new THREE.Color(0xff1b1b),
    emissiveIntensity: 3.6,
    roughness: 0.12,
    metalness: 0.1,
    envMapIntensity: 1.5,
  });
}

/**
 * Classifies light lens submeshes in normalized vehicle space (+Z forward, -Z rear) BEFORE merging,
 * splitting shared `lights` materials into bright Xenon front headlights and Ruby rear taillights.
 */
function splitAndEnhanceVehicleLights(root: THREE.Group, halfLen: number, halfW: number, vehH: number): CarLightBounds {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const relBox = new THREE.Box3();
  const relCenter = new THREE.Vector3();
  const relSize = new THREE.Vector3();

  let frontZSum = 0;
  let frontYSum = 0;
  let frontXSum = 0;
  let frontCount = 0;
  let rearZSum = 0;
  let rearYSum = 0;
  let rearCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) return;

    const meshName = mesh.name || '';
    const matName = mat.name || '';
    const isLightCandidate = LIGHT_MAT_RE.test(matName) || LIGHT_MAT_RE.test(meshName);
    if (!isLightCandidate) return;

    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
    relBox.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
    relBox.getCenter(relCenter);
    relBox.getSize(relSize);

    const isExplicitRear = /brakelight|taillight|redcover|rear_?light/i.test(matName) || /brakelight|taillight|redcover/i.test(meshName);
    const isExplicitFront = /headlight|frontlight|foglight|head_?lamp/i.test(matName) || /headlight|frontlight/i.test(meshName);

    // If a single mesh doesn't span across front & rear, assign front vs rear by Z position directly
    if (relSize.z < halfLen * 0.9 || isExplicitFront || isExplicitRear) {
      const isFront = isExplicitFront || (!isExplicitRear && relCenter.z >= 0);
      if (isFront && relCenter.z > halfLen * 0.15) {
        mesh.material = makeXenonHeadlightMat(matName || meshName || 'car');
        frontZSum += relBox.max.z;
        frontYSum += relCenter.y;
        frontXSum += Math.abs(relCenter.x);
        frontCount++;
      } else if (!isFront && relCenter.z < -halfLen * 0.15) {
        mesh.material = makeRubyTaillightMat(matName || meshName || 'car');
        rearZSum += relBox.min.z;
        rearYSum += relCenter.y;
        rearCount++;
      }
      return;
    }

    // Combined front+rear light mesh (common in exported Audi/C63 models): split geometry triangles by local Z > 0
    const nonIdx = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const pos = nonIdx.getAttribute('position');
    const norm = nonIdx.getAttribute('normal');
    const uv = nonIdx.getAttribute('uv');
    if (!pos) return;

    const frontPos: number[] = [];
    const frontNorm: number[] = [];
    const frontUv: number[] = [];
    const rearPos: number[] = [];
    const rearNorm: number[] = [];
    const rearUv: number[] = [];

    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();

    for (let i = 0; i + 2 < pos.count; i += 3) {
      v0.fromBufferAttribute(pos, i).applyMatrix4(relMat);
      v1.fromBufferAttribute(pos, i + 1).applyMatrix4(relMat);
      v2.fromBufferAttribute(pos, i + 2).applyMatrix4(relMat);
      const avgZ = (v0.z + v1.z + v2.z) / 3;
      const dstP = avgZ >= 0 ? frontPos : rearPos;
      const dstN = avgZ >= 0 ? frontNorm : rearNorm;
      const dstU = avgZ >= 0 ? frontUv : rearUv;

      for (let k = 0; k < 3; k++) {
        dstP.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
        if (norm) dstN.push(norm.getX(i + k), norm.getY(i + k), norm.getZ(i + k));
        if (uv) dstU.push(uv.getX(i + k), uv.getY(i + k));
      }
      if (avgZ >= 0) {
        frontZSum += Math.max(v0.z, v1.z, v2.z);
        frontYSum += (v0.y + v1.y + v2.y) / 3;
        frontXSum += Math.abs((v0.x + v1.x + v2.x) / 3);
        frontCount++;
      } else {
        rearZSum += Math.min(v0.z, v1.z, v2.z);
        rearYSum += (v0.y + v1.y + v2.y) / 3;
        rearCount++;
      }
    }

    if (frontPos.length > 0 && rearPos.length > 0 && mesh.parent) {
      const buildSub = (pArr: number[], nArr: number[], uArr: number[], subMat: THREE.Material, suffix: string) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
        if (nArr.length === pArr.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
        else g.computeVertexNormals();
        if (uArr.length > 0) g.setAttribute('uv', new THREE.Float32BufferAttribute(uArr, 2));
        g.computeBoundingBox();
        g.computeBoundingSphere();
        const subMesh = new THREE.Mesh(g, subMat);
        subMesh.name = `${mesh.name || 'lights'}_${suffix}`;
        subMesh.position.copy(mesh.position);
        subMesh.quaternion.copy(mesh.quaternion);
        subMesh.scale.copy(mesh.scale);
        return subMesh;
      };
      const parent = mesh.parent;
      parent.add(buildSub(frontPos, frontNorm, frontUv, makeXenonHeadlightMat(matName), 'front'));
      parent.add(buildSub(rearPos, rearNorm, rearUv, makeRubyTaillightMat(matName), 'rear'));
      parent.remove(mesh);
      mesh.geometry.dispose();
    } else if (frontPos.length > 0) {
      mesh.material = makeXenonHeadlightMat(matName);
    } else {
      mesh.material = makeRubyTaillightMat(matName);
    }
    if (nonIdx !== mesh.geometry) nonIdx.dispose();
  });

  const clampLampX = (avgX: number) =>
    frontCount > 0 && avgX > halfW * 0.35 && avgX < halfW * 0.98 ? avgX : halfW * 0.72;

  return {
    frontZ: frontCount > 0 ? Math.min(halfLen + 0.04, frontZSum / frontCount) : halfLen,
    rearZ: rearCount > 0 ? Math.max(-halfLen - 0.04, rearZSum / rearCount) : -halfLen,
    lampX: clampLampX(frontCount > 0 ? frontXSum / frontCount : 0),
    frontY: frontCount > 0 ? THREE.MathUtils.clamp(frontYSum / frontCount, 0.38, vehH * 0.72) : vehH * 0.48,
    rearY: rearCount > 0 ? THREE.MathUtils.clamp(rearYSum / rearCount, 0.42, vehH * 0.78) : vehH * 0.56,
  };
}

function annotateCarMaterials(root: THREE.Group, spec: ConfiguredVehicleSlot): void {
  if (spec.role === 'helicopter') return;

  const triCountByMat = new Map<THREE.Material, number>();
  const nonWheelMats = new Set<THREE.Material>();

  const wheelMeshes = new Set<THREE.Object3D>();
  for (let i = 0; i < 4; i++) {
    root.getObjectByName(`glbWheelPivot_${i}`)?.traverse((c) => wheelMeshes.add(c));
  }

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const tris = getTriangleCount(mesh.geometry);
    const inWheel = wheelMeshes.has(mesh);

    for (const m of mats) {
      if (!m) continue;
      if (!inWheel) nonWheelMats.add(m);
      triCountByMat.set(m, (triCountByMat.get(m) ?? 0) + tris);

      // Polish glass, chrome, lights & metallic trims on prototype once
      const mName = m.name || '';
      if (m instanceof THREE.MeshStandardMaterial) {
        if (mName.endsWith('_headlight_xenon') || /headlight|frontlight/i.test(mName)) {
          m.emissive.setHex(0xfff5dc);
          m.emissiveIntensity = Math.max(m.emissiveIntensity, 5.2);
          m.roughness = 0.08;
          m.envMapIntensity = 1.85;
        } else if (mName.endsWith('_taillight_ruby') || /brakelight|taillight|redcover/i.test(mName)) {
          m.emissive.setHex(0xff1b1b);
          m.emissiveIntensity = Math.max(m.emissiveIntensity, 3.6);
          m.roughness = 0.12;
          m.envMapIntensity = 1.5;
        } else if (/glass|window|windshield|clearglass/i.test(mName)) {
          m.roughness = Math.min(0.06, m.roughness);
          m.metalness = Math.max(0.24, m.metalness);
          m.envMapIntensity = 1.95;
        } else if (/chrom/i.test(mName)) {
          m.metalness = 0.98;
          m.roughness = 0.065;
          m.envMapIntensity = 2.05;
        } else if (/tire|tyre/i.test(mName)) {
          m.roughness = 0.86;
          m.metalness = 0.05;
        } else if (!/light|lamp/i.test(mName)) {
          m.envMapIntensity = Math.max(m.envMapIntensity || 1, 1.35);
        }
      }
    }
  });

  // Pass A: Explicit untextured carpaint material names (or Explorer untextured Material.024)
  let foundExplicit = 0;
  for (const m of nonWheelMats) {
    if (!(m instanceof THREE.MeshStandardMaterial)) continue;
    const name = (m.name || '').trim();
    if (EXCLUDE_PAINT_RE.test(name)) continue;
    const isExplicit =
      (!m.map && EXPLICIT_PAINT_RE.test(name)) ||
      (spec.id === '2010_ford_explorer' && !m.map && name === 'Material.024');
    if (isExplicit) {
      m.userData.isBodyPaint = true;
      m.userData.isTexturedPaint = Boolean(m.map);
      foundExplicit++;
    }
  }

  // Pass B: For cars baked into textured atlas materials or numbered materials, pick the top body materials
  if (foundExplicit === 0) {
    const candidates = Array.from(nonWheelMats)
      .filter((m): m is THREE.MeshStandardMaterial => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return false;
        const name = (m.name || '').trim();
        if (EXCLUDE_PAINT_RE.test(name)) return false;
        if (m.transparent && m.opacity < 0.92) return false;
        return (triCountByMat.get(m) ?? 0) >= 1400;
      })
      .sort((a, b) => (triCountByMat.get(b) ?? 0) - (triCountByMat.get(a) ?? 0));

    const maxBodyMats = spec.id === '2005_ford_fiesta' ? 2 : 1;
    for (let i = 0; i < Math.min(maxBodyMats, candidates.length); i++) {
      const m = candidates[i];
      m.userData.isBodyPaint = true;
      m.userData.isTexturedPaint = Boolean(m.map);
    }
  }
}

const _paintTintTmp = new THREE.Color();
const _paintWhite = new THREE.Color(0xffffff);

function getOrCreatePaintedMaterial(
  specId: string,
  origMat: THREE.MeshStandardMaterial,
  paintColor: string,
  isPolice: boolean,
): THREE.Material {
  const effectiveColor = isPolice ? 'police_stock' : paintColor.toLowerCase();
  const cacheKey = `${specId}|${origMat.uuid}|${effectiveColor}`;
  const cached = tintedMaterialCache.get(cacheKey);
  if (cached) return cached;

  const isTextured = Boolean(origMat.userData.isTexturedPaint || origMat.map);
  const phys = new THREE.MeshPhysicalMaterial({
    name: origMat.name,
    map: origMat.map,
    normalMap: origMat.normalMap,
    normalScale: origMat.normalScale.clone(),
    roughnessMap: origMat.roughnessMap,
    metalnessMap: origMat.metalnessMap,
    aoMap: origMat.aoMap,
    aoMapIntensity: origMat.aoMapIntensity,
    emissive: origMat.emissive.clone(),
    emissiveMap: origMat.emissiveMap,
    emissiveIntensity: origMat.emissiveIntensity,
    side: origMat.side,
    vertexColors: origMat.vertexColors,
    clearcoat: 1.0,
    clearcoatRoughness: 0.045,
    roughness: 0.14,
    metalness: isTextured ? 0.36 : 0.62,
    ior: 1.56,
    specularIntensity: 1.0,
    envMapIntensity: 1.95,
  });

  if (isPolice) {
    phys.color.copy(origMat.color);
  } else if (isTextured) {
    // Keep baked atlas details (headlight trim/grilles) crisp by brightening tint slightly toward white
    _paintTintTmp.set(paintColor).lerp(_paintWhite, 0.24);
    phys.color.copy(_paintTintTmp);
  } else {
    phys.color.set(paintColor);
  }

  tintedMaterialCache.set(cacheKey, phys);
  return phys;
}

async function normalizePrototype(
  rawScene: THREE.Group,
  spec: ConfiguredVehicleSlot,
): Promise<CachedPrototype | null> {
  const isHelicopter = spec.role === 'helicopter' || spec.id === 'ah1z-super-cobra' || spec.id.includes('hornet');

  // 1. Bake any SkinnedMeshes (e.g. NFS wheel_ARM* wheels) BEFORE computing bounds or scaling
  bakeSkinnedMeshesToRigid(rawScene);

  // 2. Simplify oversized meshes (e.g. 171k-tri Testarossa) to keep 60-90 FPS silky smooth
  if (!isHelicopter) {
    await optimizeHighPolyMeshes(rawScene);
  }

  const holder = new THREE.Group();
  holder.name = `proto_${spec.id}`;
  if (spec.yawOffsetDeg !== 0) {
    rawScene.rotation.y += THREE.MathUtils.degToRad(spec.yawOffsetDeg);
  }
  holder.add(rawScene);
  holder.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(holder);
  if (box.isEmpty()) return null;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const longest = Math.max(size.z, size.x);
  if (!Number.isFinite(longest) || longest < 0.05) return null;

  if (spec.yawOffsetDeg === 0 && size.x > size.z * 1.25) {
    rawScene.rotation.y += Math.PI / 2;
    holder.updateMatrixWorld(true);
    box.setFromObject(holder);
    box.getSize(size);
    box.getCenter(center);
  }

  const targetLen = spec.length * spec.scaleMultiplier;
  const scale = targetLen / Math.max(size.z, 0.1);
  rawScene.scale.multiplyScalar(scale);
  rawScene.position.set(
    -center.x * scale,
    -box.min.y * scale + spec.yOffset,
    -center.z * scale,
  );
  holder.updateMatrixWorld(true);

  holder.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      if (m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0) {
        m.transmission = 0;
        m.transparent = true;
        m.opacity = Math.max(0.75, m.opacity);
        m.roughness = Math.max(0.14, m.roughness);
        m.needsUpdate = true;
      }
    }
  });

  // 3. Build wheel pivots once on the prototype (before static submesh merging!)
  let lightRigBounds: CarLightBounds | undefined;
  if (!isHelicopter) {
    mountGlbWheelPivots(holder);
    const normBox = new THREE.Box3().setFromObject(holder);
    const normSize = new THREE.Vector3();
    normBox.getSize(normSize);
    lightRigBounds = splitAndEnhanceVehicleLights(
      holder,
      normSize.z * 0.5,
      normSize.x * 0.5,
      normSize.y,
    );
  }

  // 4. Merge static non-wheel meshes by material & attributes (slashes draw calls by 4-7x)
  mergeStaticVehicleMeshes(holder, isHelicopter);

  // 5. Tag exterior carpaint materials & polish glass/chrome/lights
  annotateCarMaterials(holder, spec);

  const finalBox = new THREE.Box3().setFromObject(holder);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);
  return { scene: holder, length: finalSize.z, width: finalSize.x, lightRigBounds };
}

async function loadPrototype(spec: ConfiguredVehicleSlot): Promise<CachedPrototype | null> {
  const cacheKey = `${spec.id}|${spec.glbUrl}|${spec.yawOffsetDeg}|${spec.scaleMultiplier}|${spec.yOffset}`;
  const existing = loadedPrototypes.get(cacheKey);
  if (existing) return existing;

  const inflight = prototypePromises.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async (): Promise<CachedPrototype | null> => {
    try {
      const res = await fetch(spec.glbUrl);
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) return null;

      const lowerUrl = spec.glbUrl.toLowerCase();
      const gltfLoader = getGltfLoader();

      const parsedScene = await new Promise<THREE.Group | null>((resolve) => {
        if (lowerUrl.endsWith('.gltf')) {
          res
            .text()
            .then((text) => {
              if (!text.trim().startsWith('{')) {
                resolve(null);
                return;
              }
              gltfLoader.parse(
                text,
                VEHICLES_BASE_URL,
                (gltf) => resolve(gltf.scene),
                () => resolve(null),
              );
            })
            .catch(() => resolve(null));
        } else {
          res
            .arrayBuffer()
            .then((buf) => {
              if (!isGlbMagic(buf)) {
                resolve(null);
                return;
              }
              gltfLoader.parse(
                buf,
                VEHICLES_BASE_URL,
                (gltf) => resolve(gltf.scene),
                () => resolve(null),
              );
            })
            .catch(() => resolve(null));
        }
      });

      if (!parsedScene) return null;
      const proto = await normalizePrototype(parsedScene, spec);
      if (!proto) return null;
      loadedPrototypes.set(cacheKey, proto);
      return proto;
    } catch {
      return null;
    }
  })();

  prototypePromises.set(cacheKey, promise);
  return promise;
}

/**
 * Fast non-blocking boot preload: loads starter, police, and the 6 primary showcase/traffic models first
 * (~1.5-2.5s total) so boot never hangs or starves WebGL shader linking.
 */
export async function preloadPriorityVehiclePrototypes(
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  const catalog = await loadVehicleCatalog();
  if (catalog.length === 0) return;

  const prioritySet = new Set(PRIORITY_VEHICLE_IDS);
  const priority = catalog.filter((s) => prioritySet.has(s.id));
  const queue = priority.length > 0 ? priority : catalog.slice(0, 8);

  let done = 0;
  const concurrency = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const slot = queue[cursor++];
      await loadPrototype(slot);
      done++;
      onProgress?.(done, queue.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
}

/**
 * Streams remaining secondary vehicles gently in the background after entering gameplay
 * with idle spacing so frame pacing stays locked at 60-90 FPS.
 */
export function preloadRemainingVehiclePrototypesBackground(isCancelled: () => boolean): void {
  void (async () => {
    const catalog = await loadVehicleCatalog();
    for (let i = 0; i < catalog.length; i++) {
      if (isCancelled()) return;
      const spec = catalog[i];
      const cacheKey = `${spec.id}|${spec.glbUrl}|${spec.yawOffsetDeg}|${spec.scaleMultiplier}|${spec.yOffset}`;
      if (loadedPrototypes.has(cacheKey) || prototypePromises.has(cacheKey)) continue;
      await loadPrototype(spec);
      await new Promise((r) => setTimeout(r, 260));
    }
  })();
}

export async function preloadAllVehiclePrototypes(onProgress?: (loaded: number, total: number) => void): Promise<void> {
  return preloadPriorityVehiclePrototypes(onProgress);
}

/**
 * Checks the local manifest (/assets/vehicles/manifest.json).
 * If a configured .glb/.gltf entry exists for `modelId`, downloads & caches it once,
 * hides the lightweight placeholder body, preserves physics/collisions/contact shadow/lightbar,
 * applies clearcoat paint variation, and hooks GLB wheel nodes into `userData.wheels`.
 * When no entry exists, performs zero GLB network requests (zero 404s).
 */
export function attachOptionalVehicleGlb(
  vehicleGroup: THREE.Group,
  modelId: VehicleModelId,
  options?: { castShadow?: boolean; paintColor?: string; isPolice?: boolean },
): void {
  const attachProtoSync = (spec: ConfiguredVehicleSlot, proto: CachedPrototype) => {
    if (vehicleGroup.userData.disposed) return;

    const visualClone = proto.scene.clone(true);
    visualClone.name = 'glbVehicleVisual';
    const allowShadow = options?.castShadow ?? true;
    const isPolice = Boolean(options?.isPolice || spec.role === 'police');
    const paintColor = options?.paintColor || spec.defaultColor;

    const isHelicopter = spec.role === 'helicopter' || modelId === 'ah1z-super-cobra' || modelId.includes('hornet');
    let glbMainRotor: THREE.Object3D | null = null;
    let glbTailRotor: THREE.Object3D | null = null;

    visualClone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = allowShadow;
        mesh.receiveShadow = true;
        if (!isHelicopter && mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) =>
              m instanceof THREE.MeshStandardMaterial && m.userData.isBodyPaint
                ? getOrCreatePaintedMaterial(spec.id, m, paintColor, isPolice)
                : m,
            );
          } else if (mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.userData.isBodyPaint) {
            mesh.material = getOrCreatePaintedMaterial(spec.id, mesh.material, paintColor, isPolice);
          }
        }
      }
      if (isHelicopter && obj.name) {
        if (!glbMainRotor && /main.?rotor|rotor.?main|top.?rotor/i.test(obj.name)) {
          glbMainRotor = obj;
        } else if (!glbTailRotor && /tail.?rotor|rear.?rotor/i.test(obj.name)) {
          glbTailRotor = obj;
        }
      }
    });

    if (csmRegistrar) {
      csmRegistrar(visualClone);
    }

    const proceduralBody = vehicleGroup.userData.proceduralBody as THREE.Object3D | undefined;
    if (proceduralBody) {
      proceduralBody.visible = false;
    }

    vehicleGroup.add(visualClone);
    vehicleGroup.userData.assetSource = 'glb';
    vehicleGroup.userData.glbUrl = spec.glbUrl;

    if (!isHelicopter) {
      const glbWheels = mountGlbWheelPivots(visualClone);
      const wheelsRef = vehicleGroup.userData.wheels as THREE.Object3D[] | undefined;
      if (glbWheels.length === 4 && Array.isArray(wheelsRef)) {
        wheelsRef.length = 0;
        for (const w of glbWheels) wheelsRef.push(w);
      }
    } else {
      vehicleGroup.userData.glbMainRotor = glbMainRotor;
      vehicleGroup.userData.glbTailRotor = glbTailRotor;
    }

    // 6. Refresh or attach visible 3D headlights, beam cones, asphalt pool, and taillights on GLB
    if (!isHelicopter && proto.lightRigBounds) {
      attachCarLightRig(vehicleGroup, proto.lightRigBounds);
    }

    // Freeze matrix recomputation on static GLB submeshes for 60-90 FPS performance
    const activeRotors = new Set<THREE.Object3D>();
    if (glbMainRotor) activeRotors.add(glbMainRotor);
    if (glbTailRotor) activeRotors.add(glbTailRotor);
    const activeWheels = new Set<THREE.Object3D>(
      Array.isArray(vehicleGroup.userData.wheels) ? (vehicleGroup.userData.wheels as THREE.Object3D[]) : [],
    );

    visualClone.traverse((obj) => {
      if (obj === visualClone || activeWheels.has(obj) || activeRotors.has(obj)) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
      }
    });
  };

  // Synchronous fast path when preloadAllVehiclePrototypes() has finished
  const cachedSpec = slotById.get(modelId);
  if (cachedSpec) {
    const cacheKey = `${cachedSpec.id}|${cachedSpec.glbUrl}|${cachedSpec.yawOffsetDeg}|${cachedSpec.scaleMultiplier}|${cachedSpec.yOffset}`;
    const cachedProto = loadedPrototypes.get(cacheKey);
    if (cachedProto) {
      attachProtoSync(cachedSpec, cachedProto);
      return;
    }
  }

  void (async () => {
    await loadVehicleCatalog();
    if (vehicleGroup.userData.disposed) return;
    const spec = slotById.get(modelId);
    if (!spec) return;
    const proto = await loadPrototype(spec);
    if (!proto || vehicleGroup.userData.disposed) return;
    attachProtoSync(spec, proto);
  })();
}

export function getLoadedVehicleGlbIds(): string[] {
  return Array.from(loadedPrototypes.keys()).map((k) => k.split('|')[0]);
}

export function disposeVehicleAssetCache(): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  for (const m of tintedMaterialCache.values()) {
    if (!seenMat.has(m)) {
      seenMat.add(m);
      m.dispose();
    }
  }
  tintedMaterialCache.clear();

  for (const proto of loadedPrototypes.values()) {
    proto.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
        seenGeo.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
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
    });
  }
  loadedPrototypes.clear();
  prototypePromises.clear();
  slotById.clear();
  resolvedCatalog = [];
  manifestPromise = null;
  catalogPromise = null;
  sharedGltfLoader = null;
  sharedSimplifier = null;
  csmRegistrar = null;
  sharedHeadlightFlareTex?.dispose();
  sharedHeadlightFlareTex = null;
  sharedBeamPoolTex?.dispose();
  sharedBeamPoolTex = null;
  sharedHeadlightBeamGeo?.dispose();
  sharedHeadlightBeamGeo = null;
  sharedAsphaltPoolGeo?.dispose();
  sharedAsphaltPoolGeo = null;
}
