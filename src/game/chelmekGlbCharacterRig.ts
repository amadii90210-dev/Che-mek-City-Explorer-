import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';
import { detectSoftwareWebGL } from './chelmekGlUtils';
import type { ChelmekPlayerRig } from './chelmekModels';
import type { EntityTextureSet } from './chelmekTextures';
import type { SharedUniforms } from './chelmekTypes';

export type GlbPlayableCharacterId = 'neo' | 'wonderwoman';
export type GlbLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

export const GLB_MODEL_PATHS: Record<GlbPlayableCharacterId, string> = {
  neo: resolvePublicAssetUrl('assets/models/Neo.glb'),
  wonderwoman: resolvePublicAssetUrl('assets/models/Wonder_Woman.glb'),
};

interface CachedGlbEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const _footPosL = new THREE.Vector3();
const _footPosR = new THREE.Vector3();

// Shared in-memory GLB cache so scenes instantiate synchronously once preloaded
const glbCache = new Map<string, CachedGlbEntry>();
const glbLoadingPromises = new Map<string, Promise<CachedGlbEntry | null>>();
const glbStatusById = new Map<GlbPlayableCharacterId, GlbLoadStatus>();
const statusListeners = new Map<GlbPlayableCharacterId, Set<(status: GlbLoadStatus) => void>>();

function setCharStatus(charId: GlbPlayableCharacterId, status: GlbLoadStatus): void {
  glbStatusById.set(charId, status);
  const listeners = statusListeners.get(charId);
  if (listeners) {
    for (const cb of listeners) cb(status);
  }
}

export function getGlbLoadStatus(charId: GlbPlayableCharacterId): GlbLoadStatus {
  const url = GLB_MODEL_PATHS[charId];
  if (glbCache.has(url)) return 'loaded';
  return glbStatusById.get(charId) ?? 'idle';
}

export function subscribeGlbLoadStatus(
  charId: GlbPlayableCharacterId,
  listener: (status: GlbLoadStatus) => void,
): () => void {
  let set = statusListeners.get(charId);
  if (!set) {
    set = new Set();
    statusListeners.set(charId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

function isGlbMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 32) return false;
  return new DataView(buf).getUint32(0, true) === 0x46546c67;
}

function loadGlbEntry(url: string, charId?: GlbPlayableCharacterId): Promise<CachedGlbEntry | null> {
  const cached = glbCache.get(url);
  if (cached) {
    if (charId) setCharStatus(charId, 'loaded');
    return Promise.resolve(cached);
  }

  const existingPromise = glbLoadingPromises.get(url);
  if (existingPromise) return existingPromise;

  if (charId) setCharStatus(charId, 'loading');

  const loader = new GLTFLoader();
  const promise = (async (): Promise<CachedGlbEntry | null> => {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading ${url}`);
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        throw new Error(`Unexpected HTML response loading ${url}`);
      }
      const buf = await res.arrayBuffer();
      if (!isGlbMagic(buf)) {
        throw new Error(`Invalid GLB magic header for ${url}`);
      }
      const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
      const gltf = await new Promise<{ scene: THREE.Group; animations?: THREE.AnimationClip[] }>((resolve, reject) => {
        loader.parse(buf, baseDir, resolve, reject);
      });

      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.03) {
        root.position.y -= box.min.y;
      }
      const entry: CachedGlbEntry = {
        scene: root,
        animations: gltf.animations ?? [],
      };
      glbCache.set(url, entry);
      if (charId) setCharStatus(charId, 'loaded');
      return entry;
    } catch (err) {
      glbLoadingPromises.delete(url);
      if (charId) setCharStatus(charId, 'error');
      console.warn(`[chelmekGlbCharacterRig] Failed to load ${url}:`, err);
      return null;
    }
  })();

  glbLoadingPromises.set(url, promise);
  return promise;
}

/** Preloads a single character GLB into cache. */
export function preloadCharacterGlb(charId: GlbPlayableCharacterId): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return loadGlbEntry(GLB_MODEL_PATHS[charId], charId).then(() => undefined);
}

/** Clears failed promise state and retries loading a character GLB. */
export function retryCharacterGlb(charId: GlbPlayableCharacterId): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const url = GLB_MODEL_PATHS[charId];
  if (!glbCache.has(url)) {
    glbLoadingPromises.delete(url);
  }
  return preloadCharacterGlb(charId);
}

/** Preloads both GLB character models (Neo & Wonder Woman) in background. */
export function preloadAllCharacterGlbs(): void {
  if (typeof window === 'undefined') return;
  (Object.keys(GLB_MODEL_PATHS) as GlbPlayableCharacterId[]).forEach((id) => {
    void preloadCharacterGlb(id);
  });
}

type ClipSlot = 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'fly' | 'attack';

function pickClip(clips: THREE.AnimationClip[], candidates: string[]): THREE.AnimationClip | null {
  for (const name of candidates) {
    const exact = THREE.AnimationClip.findByName(clips, name);
    if (exact) return exact;
  }
  const lowerCandidates = candidates.map((c) => c.toLowerCase());
  for (const clip of clips) {
    const ln = clip.name.toLowerCase();
    if (lowerCandidates.some((c) => ln.includes(c))) return clip;
  }
  return clips[0] ?? null;
}

/**
 * Creates a rigged 3D GLB character controller for Neo (Matrix) or Wonder Woman.
 * Uses SkeletonUtils.clone for safe SkinnedMesh duplication, per-instance material clones
 * for safe disposal/emissive FX, THREE.AnimationMixer with crossfades, and dynamic coat bones on Neo.
 */
export function createGlbCharacterRig(
  charId: GlbPlayableCharacterId,
  textures?: EntityTextureSet,
  _uniforms?: SharedUniforms,
): ChelmekPlayerRig {
  const g = new THREE.Group();
  g.name = `glb_char_${charId}_root`;

  const visualPivot = new THREE.Group();
  visualPivot.name = `visual_pivot_${charId}`;
  g.add(visualPivot);

  // Fallback weapon mount if hand bone is not yet attached
  const weaponMount = new THREE.Group();
  weaponMount.name = `weapon_mount_${charId}`;
  weaponMount.position.set(0.22, 0.98, 0.22);
  weaponMount.rotation.x = Math.PI / 2;
  visualPivot.add(weaponMount);

  const footMarkerL = new THREE.Object3D();
  footMarkerL.position.set(0.16, 0.02, 0.02);
  visualPivot.add(footMarkerL);

  const footMarkerR = new THREE.Object3D();
  footMarkerR.position.set(-0.16, 0.02, 0.02);
  visualPivot.add(footMarkerR);

  let shadowGeo: THREE.PlaneGeometry | null = null;
  let shadowMat: THREE.MeshBasicMaterial | null = null;
  if (textures?.contactShadowMap) {
    shadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
    shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.012;
    g.add(shadowPlane);
  }

  let disposed = false;
  let modelGroup: THREE.Group | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  const actions: Partial<Record<ClipSlot, THREE.AnimationAction>> = {};
  let currentSlot: ClipSlot | null = null;
  let skirtFrontBone: THREE.Object3D | null = null;
  let skirtBackBone: THREE.Object3D | null = null;
  let skirtFrontBaseRotX = 0;
  let skirtBackBaseRotX = 0;

  const ownedMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: Array<{ mat: THREE.MeshStandardMaterial; color: THREE.Color; intensity: number }> = [];

  const modelUrl = GLB_MODEL_PATHS[charId];

  const crossFadeTo = (targetSlot: ClipSlot, duration = 0.16, timeScale = 1.0) => {
    const nextAction = actions[targetSlot] ?? actions.idle;
    if (!nextAction) return;
    nextAction.setEffectiveTimeScale(timeScale);

    if (currentSlot === targetSlot) {
      if (!nextAction.isRunning()) nextAction.play();
      return;
    }

    const prevAction = currentSlot ? actions[currentSlot] : null;
    currentSlot = targetSlot;

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, duration, true);
    }
  };

  const attachModelEntry = (entry: CachedGlbEntry) => {
    if (disposed || modelGroup) return;

    const cloned = cloneSkeleton(entry.scene) as THREE.Group;
    const isSw = detectSoftwareWebGL();
    modelGroup = cloned;

    cloned.traverse((obj) => {
      if (charId === 'neo') {
        if (obj.name === 'SkirtFront') {
          skirtFrontBone = obj;
          skirtFrontBaseRotX = obj.rotation.x;
        } else if (obj.name === 'SkirtBack') {
          skirtBackBone = obj;
          skirtBackBaseRotX = obj.rotation.x;
        }
      }

      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = !isSw;
      mesh.receiveShadow = !isSw;
      mesh.frustumCulled = false;

      const applyTexQuality = (mat: THREE.MeshStandardMaterial) => {
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 4;
        }
        if (mat.emissiveMap) {
          mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          mat.emissiveMap.anisotropy = 4;
        }
        for (const dataTex of [mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap]) {
          if (dataTex) {
            dataTex.colorSpace = THREE.NoColorSpace;
            dataTex.anisotropy = 4;
          }
        }
      };

      const toUnifiedPhysical = (src: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial => {
        const phys = new THREE.MeshPhysicalMaterial({
          name: src.name,
          color: src.color.clone(),
          map: src.map ?? null,
          normalMap: src.normalMap ?? null,
          normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
          roughnessMap: src.roughnessMap ?? null,
          roughness: src.roughness,
          metalnessMap: src.metalnessMap ?? null,
          metalness: src.metalness,
          aoMap: src.aoMap ?? null,
          aoMapIntensity: src.aoMapIntensity,
          alphaMap: src.alphaMap ?? null,
          alphaTest: src.alphaTest,
          transparent: src.transparent,
          opacity: src.opacity,
          depthWrite: src.depthWrite,
          side: src.side,
          vertexColors: src.vertexColors,
        });
        src.dispose();
        return phys;
      };

      const cloneMat = (m: THREE.Material): THREE.Material => {
        const clonedMat = m.clone();
        if (clonedMat instanceof THREE.MeshStandardMaterial) {
          const phys = toUnifiedPhysical(clonedMat);
          const matName = (phys.name || '').toLowerCase();

          if (charId === 'wonderwoman') {
            const hasPbrMaps = Boolean(phys.roughnessMap || phys.metalnessMap);
            if (hasPbrMaps) {
              // Preserve per-pixel metallicRoughnessTexture contrast (matte skin vs gold/steel)
              phys.metalness = 1.0;
              phys.roughness = 0.96;
              phys.normalScale.set(1.15, 1.15);
              phys.color.set('#cfc3b6');
              phys.envMapIntensity = 1.08;
              phys.sheen = 0.08;
              phys.sheenRoughness = 0.78;
              phys.sheenColor.set('#d9a98e');
              phys.clearcoat = 0.05;
              phys.clearcoatRoughness = 0.42;
            } else {
              // WonderWoman_V2_Shield_Mat: painted bronze/enamel shield
              phys.color.set('#d9d1c7');
              phys.metalness = 0.58;
              phys.roughness = 0.28;
              phys.clearcoat = 0.45;
              phys.clearcoatRoughness = 0.16;
              phys.envMapIntensity = 1.15;
            }
            phys.emissive.set('#000000');
            phys.emissiveMap = null;
            phys.emissiveIntensity = 0;
          } else if (charId === 'neo') {
            const isGlasses = matName.includes('glasses');
            const isEyes = matName.includes('eyes');
            const isTeeth = matName.includes('teeth');
            const isShoes = matName.includes('shoes');
            const isSkin =
              matName.includes('face') ||
              matName.includes('neck') ||
              matName.includes('hands');
            const isHair =
              matName.includes('hair') ||
              matName.includes('head');
            const isCoat =
              matName.includes('skirt') ||
              matName.includes('top') ||
              matName.includes('arms');
            const isPants = matName.includes('pants');

            phys.emissive.set('#000000');
            phys.emissiveMap = null;
            phys.emissiveIntensity = 0;

            if (isCoat) {
              phys.side = THREE.DoubleSide;
              phys.color.set('#565b63');
              phys.metalness = 0.04;
              phys.roughness = 0.64;
              phys.sheen = 0.22;
              phys.sheenRoughness = 0.68;
              phys.sheenColor.set('#3f4c5c');
              phys.clearcoat = 0.03;
              phys.clearcoatRoughness = 0.52;
              phys.envMapIntensity = 0.58;
            } else if (isPants) {
              phys.side = THREE.DoubleSide;
              phys.color.set('#5c616a');
              phys.metalness = 0.03;
              phys.roughness = 0.72;
              phys.sheen = 0.12;
              phys.sheenRoughness = 0.75;
              phys.sheenColor.set('#384352');
              phys.envMapIntensity = 0.52;
            } else if (isShoes) {
              phys.color.set('#b8bec7');
              phys.metalness = 0.22;
              phys.roughness = 0.26;
              phys.clearcoat = 0.55;
              phys.clearcoatRoughness = 0.20;
              phys.envMapIntensity = 1.12;
            } else if (isGlasses) {
              phys.side = THREE.DoubleSide;
              phys.color.set('#c4d0dc');
              phys.metalness = 0.85;
              phys.roughness = 0.08;
              phys.clearcoat = 1.0;
              phys.clearcoatRoughness = 0.04;
              phys.envMapIntensity = 1.25;
            } else if (isEyes) {
              phys.metalness = 0.02;
              phys.roughness = 0.14;
              phys.clearcoat = 0.85;
              phys.clearcoatRoughness = 0.08;
              phys.envMapIntensity = 1.05;
            } else if (isTeeth) {
              phys.color.set('#e2dbd2');
              phys.metalness = 0.02;
              phys.roughness = 0.28;
              phys.envMapIntensity = 0.85;
            } else if (isSkin) {
              phys.color.set('#ded0c4');
              phys.metalness = 0.02;
              phys.roughness = 0.54;
              phys.sheen = 0.10;
              phys.sheenRoughness = 0.76;
              phys.sheenColor.set('#d9a98e');
              phys.envMapIntensity = 0.72;
            } else if (isHair) {
              phys.color.set('#8d939c');
              phys.metalness = 0.04;
              phys.roughness = 0.64;
              phys.sheen = 0.12;
              phys.sheenRoughness = 0.72;
              phys.sheenColor.set('#4b5563');
              phys.envMapIntensity = 0.60;
              if (phys.transparent || phys.alphaTest > 0) {
                phys.alphaTest = Math.max(phys.alphaTest, 0.45);
              }
            } else {
              phys.envMapIntensity = 0.85;
              phys.metalness = Math.min(phys.metalness, 0.12);
              phys.roughness = Math.max(0.45, Math.min(phys.roughness, 0.70));
            }
          }

          applyTexQuality(phys);
          ownedMaterials.push(phys);
          baseEmissives.push({
            mat: phys,
            color: phys.emissive.clone(),
            intensity: phys.emissiveIntensity,
          });
          return phys;
        }
        return clonedMat;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else if (mesh.material) {
        mesh.material = cloneMat(mesh.material);
      }
    });

    visualPivot.add(cloned);

    // Bind exact GLB AnimationMixer clips
    const clips = entry.animations;
    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      if (charId === 'neo') {
        const idleC = pickClip(clips, ['Idle']);
        const walkC = pickClip(clips, ['Walk', 'Idle']);
        const runC = pickClip(clips, ['Run', 'Walk']);
        const jumpC = pickClip(clips, ['Jump', 'Fly']);
        const fallC = pickClip(clips, ['Fall', 'Jump']);
        const flyC = pickClip(clips, ['Fly', 'Jump']);
        const attackC = pickClip(clips, ['Attack', 'Idle']);
        if (idleC) actions.idle = mixer.clipAction(idleC);
        if (walkC) actions.walk = mixer.clipAction(walkC);
        if (runC) actions.run = mixer.clipAction(runC);
        if (runC) actions.sprint = mixer.clipAction(runC);
        if (jumpC) actions.jump = mixer.clipAction(jumpC);
        if (fallC) actions.fall = mixer.clipAction(fallC);
        if (flyC) actions.fly = mixer.clipAction(flyC);
        if (attackC) actions.attack = mixer.clipAction(attackC);
      } else {
        const idleC = pickClip(clips, ['Idle']);
        const walkC = pickClip(clips, ['Casual_Walk', 'Run_02', 'Idle']);
        const runC = pickClip(clips, ['Run_02', 'RunFast', 'Casual_Walk']);
        const sprintC = pickClip(clips, ['RunFast', 'Run_02']);
        const jumpC = pickClip(clips, ['Jump_Run', 'RunFast']);
        const fallC = pickClip(clips, ['Dive_Down_and_Land', 'Jump_Run']);
        const attackC = pickClip(clips, ['Charged_Spell_Cast', 'Idle']);
        if (idleC) actions.idle = mixer.clipAction(idleC);
        if (walkC) actions.walk = mixer.clipAction(walkC);
        if (runC) actions.run = mixer.clipAction(runC);
        if (sprintC) actions.sprint = mixer.clipAction(sprintC);
        if (jumpC) actions.jump = mixer.clipAction(jumpC);
        if (fallC) actions.fall = mixer.clipAction(fallC);
        if (attackC) actions.attack = mixer.clipAction(attackC);
      }

      if (actions.idle) {
        currentSlot = 'idle';
        actions.idle.play();
        mixer.update(0);
        cloned.updateMatrixWorld(true);
      }
    }
  };

  let unsubStatus: (() => void) | null = null;
  const cached = glbCache.get(modelUrl);
  if (cached) {
    attachModelEntry(cached);
  } else {
    unsubStatus = subscribeGlbLoadStatus(charId, (status) => {
      if (status === 'loaded' && !modelGroup && !disposed) {
        const entry = glbCache.get(modelUrl);
        if (entry) {
          attachModelEntry(entry);
          unsubStatus?.();
          unsubStatus = null;
        }
      }
    });
    void loadGlbEntry(modelUrl, charId).then((entry) => {
      if (entry) attachModelEntry(entry);
    });
  }

  let lastTime = -1;
  let airborneState = {
    vy: 0,
    agl: 0,
    isFlying: false,
    windup: 0,
    pitchRad: 0,
    bankRad: 0,
    speedNorm: 0,
    time: 0,
  };
  let riding = false;

  return {
    g,
    weaponMount,
    characterId: charId,
    inspectMeta: {
      hasSssSkin: false,
      morphCount: 0,
      hasTwoLayerEyes: false,
      hasHairCards: false,
      isMech: false,
      hasTransformRig: false,
      hasGlbAnimator: true,
      getFootWorldY: () => {
        footMarkerL.getWorldPosition(_footPosL);
        footMarkerR.getWorldPosition(_footPosR);
        return [_footPosL.y, _footPosR.y];
      },
    },
    setAirborneState: (state) => {
      airborneState = {
        ...state,
        windup: state.windup ?? 0,
      };
    },
    pose: (
      walkPhase,
      walkMix,
      sprintMix,
      time,
      aimMix = 0,
      aimPitch = 0,
      recoil = 0,
      _footOffsetL = 0,
      _footOffsetR = 0,
      _leftGripWorld = null,
      _lookAtTarget = null,
      exertion = 0,
    ) => {
      riding = false;
      const dt = lastTime < 0 ? 0.016 : Math.min(0.05, Math.max(0.0001, time - lastTime));
      lastTime = time;

      const windup = airborneState.windup ?? 0;
      const isFlying = charId === 'neo' && airborneState.isFlying;
      const isAirborne = !isFlying && airborneState.agl > 0.45;

      // Select animation clip and playback cadence
      if (mixer) {
        if (isFlying) {
          crossFadeTo('fly', 0.16, 0.95 + airborneState.speedNorm * 0.4);
        } else if (windup > 0.05) {
          crossFadeTo('jump', 0.08, 0.55);
        } else if (isAirborne) {
          if (airborneState.vy > 1.2) {
            crossFadeTo('jump', 0.12, 1.0);
          } else {
            crossFadeTo('fall', 0.14, 1.0);
          }
        } else if (aimMix > 0.55 && walkMix < 0.25 && recoil > 0.08) {
          crossFadeTo('attack', 0.1, 1.15);
        } else if (walkMix > 0.12) {
          if (charId === 'wonderwoman' && (sprintMix > 0.55 || exertion > 0.65)) {
            crossFadeTo('sprint', 0.14, 1.08 + sprintMix * 0.25);
          } else if (sprintMix > 0.28 || exertion > 0.4) {
            crossFadeTo('run', 0.14, 1.0 + sprintMix * 0.22);
          } else {
            crossFadeTo('walk', 0.16, 0.95 + walkMix * 0.15);
          }
        } else {
          crossFadeTo('idle', 0.2, 1.0);
        }

        mixer.update(dt);
      }

      // Dynamic Neo trenchcoat bone billowing on top of AnimationMixer
      if (charId === 'neo' && (skirtFrontBone || skirtBackBone)) {
        const airSpeedFactor = isFlying
          ? 0.45 + airborneState.speedNorm * 0.85
          : isAirborne
            ? Math.min(1.0, Math.abs(airborneState.vy) / 18 + 0.3)
            : walkMix * (0.25 + sprintMix * 0.55);
        const flutter = Math.sin(time * (8.5 + airSpeedFactor * 7.5)) * (0.04 + airSpeedFactor * 0.14);
        if (skirtBackBone) {
          skirtBackBone.rotation.x = skirtBackBaseRotX - airSpeedFactor * 0.38 + flutter;
        }
        if (skirtFrontBone) {
          skirtFrontBone.rotation.x = skirtFrontBaseRotX + airSpeedFactor * 0.2 + flutter * 0.6;
        }
      }

      // Root kinematics for grounded stride, crouch windup, and Matrix flight banking
      if (isFlying) {
        const hoverBob = Math.sin(time * 2.8) * 0.045 * (1 - Math.min(0.85, airborneState.speedNorm));
        const forwardPitch =
          0.18 + airborneState.speedNorm * 0.88 + airborneState.pitchRad * 0.55;
        visualPivot.position.set(0, hoverBob, -recoil * 0.04);
        visualPivot.rotation.set(
          THREE.MathUtils.clamp(forwardPitch, -0.45, 1.25),
          Math.sin(time * 2.1) * 0.025,
          THREE.MathUtils.clamp(-airborneState.bankRad, -0.72, 0.72),
        );
      } else if (windup > 0.02) {
        visualPivot.position.set(0, -windup * 0.22, 0);
        visualPivot.rotation.set(windup * 0.34, 0, 0);
      } else {
        const forwardLean =
          (0.05 + 0.16 * sprintMix) * walkMix +
          (isAirborne ? THREE.MathUtils.clamp(-airborneState.vy * 0.012, -0.18, 0.22) : 0);
        const strideSway = Math.sin(walkPhase) * (0.02 + 0.03 * sprintMix) * walkMix;
        visualPivot.position.set(0, 0, -recoil * 0.035);
        visualPivot.rotation.set(
          forwardLean + aimPitch * 0.24 * aimMix,
          0,
          strideSway,
        );
      }

      weaponMount.position.set(0.22, 0.98, 0.22 - recoil * 0.04);
      weaponMount.rotation.x = Math.PI / 2 + aimPitch * 0.72 * aimMix;
    },
    ride: (pedalPhase) => {
      riding = true;
      if (mixer) {
        crossFadeTo('idle', 0.18, 0.5);
        mixer.update(0.016);
      }
      visualPivot.position.set(0, -0.14, 0);
      visualPivot.rotation.set(0.26, Math.sin(pedalPhase) * 0.04, 0);
      void riding;
    },
    setJacket: (hex) => {
      ownedMaterials.forEach((m) => {
        m.color.set(hex);
      });
    },
    setAbilityFx: (intensity, time = 0) => {
      const pulse = intensity > 0.01 ? intensity * (0.78 + 0.22 * Math.sin(time * 9.0)) : 0;
      for (const entry of baseEmissives) {
        if (pulse <= 0.01) {
          entry.mat.emissive.copy(entry.color);
          entry.mat.emissiveIntensity = entry.intensity;
        } else if (charId === 'wonderwoman') {
          entry.mat.emissive.set('#f59e0b');
          entry.mat.emissiveIntensity = Math.max(entry.intensity, pulse * 0.72);
        } else if (charId === 'neo') {
          entry.mat.emissive.set('#22c55e');
          entry.mat.emissiveIntensity = Math.max(entry.intensity, pulse * 0.52);
        }
      }
    },
    dispose: () => {
      disposed = true;
      unsubStatus?.();
      unsubStatus = null;
      if (mixer && modelGroup) {
        mixer.stopAllAction();
        mixer.uncacheRoot(modelGroup);
      }
      mixer = null;
      for (const m of ownedMaterials) {
        m.dispose();
      }
      ownedMaterials.length = 0;
      baseEmissives.length = 0;
      shadowGeo?.dispose();
      shadowMat?.dispose();
    },
  };
}
