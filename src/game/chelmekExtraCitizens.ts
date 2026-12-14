import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';

const EXTRA_CITIZEN_DIR = resolvePublicAssetUrl('assets/models/characters-extras/');
const EXTRA_CITIZEN_TEX_DIR = resolvePublicAssetUrl('assets/models/characters-extras/textures/');

const EXTRA_CITIZEN_FILES: ReadonlyArray<string> = [
  'Character_Male_46.fbx',
  'Character_47_Female.fbx',
  'Character_Male_47.fbx',
  'Character_48_Female.fbx',
  'Character_Male_48.fbx',
  'Character_49_Female.fbx',
  'Character_Male_49.fbx',
  'Character_50_Female.fbx',
  'Character_Male_50.fbx',
  'Character_51_Female.fbx',
];

interface CachedExtraCitizen {
  proto: THREE.Group;
}

const loadedExtraCitizens: CachedExtraCitizen[] = [];
let preloadStarted = false;
let preloadDisposed = false;

interface BoundMixamoBone {
  bone: THREE.Object3D;
  bindQuat: THREE.Quaternion;
  axisX: THREE.Vector3;
  axisY: THREE.Vector3;
  axisZ: THREE.Vector3;
}

function bindMixamoBone(root: THREE.Object3D, name: string): BoundMixamoBone | null {
  const bone = root.getObjectByName(name);
  if (!bone) return null;
  const wq = new THREE.Quaternion();
  bone.getWorldQuaternion(wq);
  const invWq = wq.clone().invert();
  return {
    bone,
    bindQuat: bone.quaternion.clone(),
    axisX: new THREE.Vector3(1, 0, 0).applyQuaternion(invWq).normalize(),
    axisY: new THREE.Vector3(0, 1, 0).applyQuaternion(invWq).normalize(),
    axisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invWq).normalize(),
  };
}

const _qX = new THREE.Quaternion();
const _qY = new THREE.Quaternion();
const _qZ = new THREE.Quaternion();

function rotateMixamoBone(
  ctrl: BoundMixamoBone | null,
  pitchX: number,
  yawY: number,
  rollZ: number,
): void {
  if (!ctrl) return;
  ctrl.bone.quaternion.copy(ctrl.bindQuat);
  if (Math.abs(yawY) > 1e-4) {
    _qY.setFromAxisAngle(ctrl.axisY, yawY);
    ctrl.bone.quaternion.multiply(_qY);
  }
  if (Math.abs(rollZ) > 1e-4) {
    _qZ.setFromAxisAngle(ctrl.axisZ, rollZ);
    ctrl.bone.quaternion.multiply(_qZ);
  }
  if (Math.abs(pitchX) > 1e-4) {
    _qX.setFromAxisAngle(ctrl.axisX, pitchX);
    ctrl.bone.quaternion.multiply(_qX);
  }
}

function isValidFbx(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 32) return false;
  const bytes = new Uint8Array(buf, 0, 32);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s.startsWith('Kaydara FBX Binary') || s.trimStart().startsWith('; FBX');
}

function normalizeSkinWeightsToMax4(geometry: THREE.BufferGeometry): void {
  const skinIndexAttr = geometry.getAttribute('skinIndex');
  const skinWeightAttr = geometry.getAttribute('skinWeight');
  if (!skinIndexAttr || !skinWeightAttr) return;
  const itemCount = skinIndexAttr.count;
  const itemSize = skinIndexAttr.itemSize;
  if (itemSize <= 4) return;
  const newIndices = new Float32Array(itemCount * 4);
  const newWeights = new Float32Array(itemCount * 4);
  const indices = skinIndexAttr.array;
  const weights = skinWeightAttr.array;
  for (let i = 0; i < itemCount; i++) {
    const baseSrc = i * itemSize;
    const baseDst = i * 4;
    const pairs: Array<{ idx: number; w: number }> = [];
    for (let k = 0; k < itemSize; k++) {
      const w = weights[baseSrc + k];
      if (w > 1e-5) pairs.push({ idx: indices[baseSrc + k], w });
    }
    pairs.sort((a, b) => b.w - a.w);
    const top4 = pairs.slice(0, 4);
    let sumW = 0;
    for (const p of top4) sumW += p.w;
    for (let k = 0; k < 4; k++) {
      if (k < top4.length) {
        newIndices[baseDst + k] = top4[k].idx;
        newWeights[baseDst + k] = sumW > 1e-5 ? top4[k].w / sumW : 0;
      } else {
        newIndices[baseDst + k] = 0;
        newWeights[baseDst + k] = 0;
      }
    }
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(newIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(newWeights, 4));
}

async function loadExtraCitizenProto(file: string): Promise<CachedExtraCitizen | null> {
  try {
    const res = await fetch(`${EXTRA_CITIZEN_DIR}${file}`);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    if (!isValidFbx(buf) || preloadDisposed) return null;

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const clean = url.split('?')[0];
      if (/\.(png|jpe?g|tga|webp)$/i.test(clean)) {
        const base = clean.split(/[/\\]/).pop() || clean;
        return `${EXTRA_CITIZEN_TEX_DIR}${base}`;
      }
      return url;
    });

    const loader = new FBXLoader(manager);
    const fbx = loader.parse(buf, EXTRA_CITIZEN_TEX_DIR);
    if (preloadDisposed) return null;

    fbx.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(fbx);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const safeH = Math.max(0.2, size.y);
    const scale = 1.72 / safeH;

    const wrapper = new THREE.Group();
    wrapper.name = `extra_citizen_${file.replace(/\.fbx$/i, '')}`;
    fbx.scale.multiplyScalar(scale);
    fbx.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    fbx.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh && mesh.geometry) {
        normalizeSkinWeightsToMax4(mesh.geometry);
      }
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = mats.map((orig) => {
        const phong = orig as THREE.MeshPhongMaterial;
        if (!phong) {
          return new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.8 });
        }
        if (phong.map) {
          phong.map.colorSpace = THREE.SRGBColorSpace;
          phong.map.userData.persistentCache = true;
        }
        const std = new THREE.MeshStandardMaterial({
          name: phong.name,
          color: new THREE.Color('#ffffff'),
          map: phong.map ?? null,
          roughness: 0.78,
          metalness: 0.04,
          envMapIntensity: 1.15,
          emissive: new THREE.Color('#2a2a28'),
          emissiveIntensity: 0.14,
        });
        std.userData.persistentCache = true;
        phong.dispose();
        return std;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    });

    wrapper.add(fbx);
    wrapper.updateMatrixWorld(true);
    return { proto: wrapper };
  } catch {
    return null;
  }
}

export function preloadExtraCitizensBackground(maxCount = 5, delayMs = 650): void {
  if (preloadStarted || maxCount <= 0) return;
  preloadStarted = true;
  preloadDisposed = false;
  const limit = Math.min(EXTRA_CITIZEN_FILES.length, maxCount);

  void (async () => {
    await new Promise((r) => setTimeout(r, delayMs));
    for (let i = 0; i < limit; i++) {
      if (preloadDisposed) return;
      const item = await loadExtraCitizenProto(EXTRA_CITIZEN_FILES[i]);
      if (item && !preloadDisposed) {
        loadedExtraCitizens.push(item);
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  })();
}

export interface ExtraCitizenInstance {
  group: THREE.Group;
  pose: (walkPhase: number, walkMix: number, panicMix: number, knockedMix: number, time: number, seed: number) => void;
}

export function tryCreateExtraCitizenInstance(seed: number, castShadows: boolean): ExtraCitizenInstance | null {
  if (loadedExtraCitizens.length === 0) return null;
  const pick = loadedExtraCitizens[seed % loadedExtraCitizens.length];
  const cloned = SkeletonUtils.clone(pick.proto) as THREE.Group;
  const bodyPivot = new THREE.Group();
  bodyPivot.add(cloned);

  const heightScale = 0.95 + ((seed * 17) % 11) * 0.01;
  bodyPivot.scale.setScalar(heightScale);
  cloned.updateMatrixWorld(true);

  cloned.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = castShadows;
      m.receiveShadow = true;
    }
  });

  const hips = cloned.getObjectByName('mixamorigHips') ?? null;
  const hipsBindY = hips ? hips.position.y : 0;

  const fbxRoot = cloned.children[0];
  const localPerWorldY = fbxRoot && Math.abs(fbxRoot.scale.y) > 1e-4 ? 1 / fbxRoot.scale.y : 1;

  const bones = {
    spine: bindMixamoBone(cloned, 'mixamorigSpine'),
    chest: bindMixamoBone(cloned, 'mixamorigSpine2'),
    head: bindMixamoBone(cloned, 'mixamorigHead'),
    armL: bindMixamoBone(cloned, 'mixamorigLeftArm'),
    forearmL: bindMixamoBone(cloned, 'mixamorigLeftForeArm'),
    armR: bindMixamoBone(cloned, 'mixamorigRightArm'),
    forearmR: bindMixamoBone(cloned, 'mixamorigRightForeArm'),
    legL: bindMixamoBone(cloned, 'mixamorigLeftUpLeg'),
    shinL: bindMixamoBone(cloned, 'mixamorigLeftLeg'),
    legR: bindMixamoBone(cloned, 'mixamorigRightUpLeg'),
    shinR: bindMixamoBone(cloned, 'mixamorigRightLeg'),
  };

  return {
    group: bodyPivot,
    pose: (walkPhase, walkMix, panicMix, knockedMix, time, poseSeed) => {
      if (knockedMix > 0.01) {
        bodyPivot.rotation.x = -knockedMix * (Math.PI * 0.48);
        bodyPivot.position.y = knockedMix * 0.16;
        rotateMixamoBone(bones.armL, -0.5, 0, -0.45);
        rotateMixamoBone(bones.armR, -0.35, 0, 0.5);
        rotateMixamoBone(bones.legL, 0.18, 0, 0);
        rotateMixamoBone(bones.legR, -0.14, 0, 0);
        return;
      }
      bodyPivot.rotation.x = 0;
      bodyPivot.position.y = 0;

      const stride = Math.sin(walkPhase) * (0.48 + 0.34 * panicMix) * walkMix;
      const bounce = Math.abs(Math.cos(walkPhase)) * (0.005 + 0.012 * panicMix) * walkMix;
      if (hips) hips.position.y = hipsBindY + bounce * localPerWorldY;

      rotateMixamoBone(bones.spine, (0.04 + 0.1 * panicMix) * walkMix, 0, 0);
      rotateMixamoBone(bones.chest, 0, Math.cos(walkPhase) * (0.05 + 0.08 * panicMix) * walkMix, 0);
      rotateMixamoBone(bones.head, 0, panicMix > 0.1 ? Math.sin(time * 9.5 + poseSeed) * 0.32 * panicMix : 0, 0);

      rotateMixamoBone(bones.legL, -stride, 0, 0);
      rotateMixamoBone(bones.legR, stride, 0, 0);
      const kneeL = Math.max(0, Math.sin(walkPhase + 0.55)) * (0.58 + 0.32 * panicMix) * walkMix;
      const kneeR = Math.max(0, -Math.sin(walkPhase + 0.55)) * (0.58 + 0.32 * panicMix) * walkMix;
      rotateMixamoBone(bones.shinL, kneeL, 0, 0);
      rotateMixamoBone(bones.shinR, kneeR, 0, 0);

      const calmArmL = -stride * 0.68;
      const calmArmR = stride * 0.68;
      const wave = Math.sin(time * 14 + poseSeed * 1.7);
      const panicArmL = -2.1 + wave * 0.35;
      const panicArmR = -2.1 - wave * 0.35;

      rotateMixamoBone(
        bones.armL,
        THREE.MathUtils.lerp(calmArmL, panicArmL, panicMix),
        0,
        THREE.MathUtils.lerp(-0.24, 0.25, panicMix),
      );
      rotateMixamoBone(
        bones.armR,
        THREE.MathUtils.lerp(calmArmR, panicArmR, panicMix),
        0,
        THREE.MathUtils.lerp(0.24, -0.25, panicMix),
      );
      rotateMixamoBone(bones.forearmL, -0.28 - Math.max(0, -calmArmL) * 0.35, 0, 0);
      rotateMixamoBone(bones.forearmR, -0.28 - Math.max(0, -calmArmR) * 0.35, 0, 0);
    },
  };
}

export function disposeExtraCitizensCache(): void {
  preloadDisposed = true;
  preloadStarted = false;
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  for (const item of loadedExtraCitizens) {
    item.proto.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry && !seenGeo.has(m.geometry)) {
        seenGeo.add(m.geometry);
        m.geometry.dispose();
      }
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (!mat || seenMat.has(mat)) continue;
        seenMat.add(mat);
        const rec = mat as unknown as Record<string, unknown>;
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
        mat.dispose();
      }
    });
  }
  loadedExtraCitizens.length = 0;
}
