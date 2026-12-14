import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import {
  CHELMEK_CALIBRATION_POINTS,
  distToSeg,
  gaussianRandom,
  hashNoise,
  loadChelmekWorld,
  polyCentroid,
  pointInPoly,
  SpatialSegmentGrid,
  worldToLatLon,
  WORLD_BOUNDS,
} from './chelmekData';
import { ChelmekAmbientAudio, type AmbientZones } from './chelmekAudio';
import { ChelmekCityAi, CITY_AI_CONFIG } from './chelmekCityAi';
import {
  CHARACTER_SPECS,
  normalizeCharacterId,
  type CharacterAbilityPhase,
  type CharacterId,
} from './chelmekCharacters';
import { createPlayableCharacterRig } from './chelmekCharacterRigs';
import { preloadCharacterGlb } from './chelmekGlbCharacterRig';
import {
  computeNeoBulletTimeScale,
  computeNeoSuperJumpLaunch,
  NEO_SUPER_JUMP_WINDUP_SEC,
  stepNeoFlight,
  stepWonderWomanMobility,
} from './chelmekPowers';
import { createChelmekHelicopter, type HelicopterRigHandle } from './chelmekHelicopter';
import { createChelmekBike, createChelmekCar, type CarStyle } from './chelmekModels';
import {
  AUTOMOTIVE_PAINT_PALETTE,
  disposeVehicleAssetCache,
  getVehicleSlotSpec,
  getVehicleSlotsByRoles,
  loadVehicleCatalog,
  preloadPriorityVehiclePrototypes,
  preloadRemainingVehiclePrototypesBackground,
  setVehicleCsmRegistrar,
  type VehicleModelId,
} from './chelmekVehicleAssets';
import { ChelmekMultiplayer } from './chelmekMultiplayer';
import { createChelmekOrthoLoader } from './chelmekOrtho';
import { PoliceManager } from './chelmekPolice';
import { ChelmekPostPipeline } from './chelmekPostProcessing';
import { buildPropsAndTower } from './chelmekProps';
import { disposeFoliageAssetCache, loadConfiguredFoliagePack } from './chelmekFoliageAssets';
import { disposeWorldPackCache, loadCityPropsPack, loadFencePack, loadForestLandscapePack } from './chelmekWorldPack';
import { evaluateTerrainQa, type TerrainCalibrationReport } from './chelmekHypsometry';
import { ChelmekTerrain, createTerrainMaterial, createWaterMaterial, Surf } from './chelmekTerrain';
import { buildTerrainDebugOverlay, type TerrainDebugOverlay } from './chelmekTerrainDebug';
import {
  buildEntityTextures,
  buildFacadeTextureArray,
  buildTerrainDetailTexture,
  createPhotoGrassTexture,
} from './chelmekTextures';
import type {
  CameraMode,
  ChelmekWorldData,
  HudSnapshot,
  InputState,
  LightingPreset,
  PostProcessingTier,
  QualityConfig,
  QaCheckResult,
  QaSimReport,
  SharedUniforms,
  VehicleMarker,
  WantedCrimeType,
  WeaponFsmState,
  WeaponId,
} from './chelmekTypes';
import { WantedSystem } from './chelmekWanted';
import { createWeaponPack, WEAPON_SPECS, WeaponFxPool, type ProjectileBullet } from './chelmekWeapons';
import { buildEnvironmentDetails, buildInstancedVegetation } from './chelmekVegetation';
import {
  buildBuildingsAndFences,
  buildInstancedFencesGroup,
  buildRoadNetwork,
  buildRoadsAndRails,
  buildShopSignsMesh,
  buildStreamMeshes,
  BuildingColliderGrid,
  ChunkedMeshBuilder,
  createWorldSurfaceMaterial,
  queryBridgeDeckHeight,
} from './chelmekWorldMeshes';
import { buildAmbientFauna } from './chelmekFauna';
import { createNaturePhotoAtlases } from './chelmekNaturePhotos';
import { PROFILE_SPECS, type ProfilePresetSpec, type QualityProfileId } from './chelmekSettings';


export const LIGHTING_PRESETS: LightingPreset[] = [
  {
    n: 'Słoneczny dzień',
    s: 'Miękkie, dokumentalne światło dzienne pod wysokimi chmurami nad Chełmkiem',
    el: 48,
    az: 152,
    li: 1.72,
    lc: 0xf6eedf,
    he: 1.18,
    env: 0.66,
    ex: 0.85,
    fog: 0xc2c8c9,
    night: 0,
    lamp: 0,
    rain: 0,
    cl: [1.54, 1.54, 1.52],
  },
  {
    n: 'Letnie chmury',
    s: 'Chłodne, pochmurne polskie popołudnie z gęstszą pokrywą chmur',
    el: 42,
    az: 214,
    li: 1.46,
    lc: 0xeaeff2,
    he: 1.12,
    env: 0.62,
    ex: 0.82,
    fog: 0xb4bcc2,
    night: 0.2,
    lamp: 0.22,
    rain: 0.28,
    cl: [1.34, 1.37, 1.4],
  },
  {
    n: 'Złota godzina',
    s: 'Dokumentalne popołudniowe niebo z ciepłymi przejaśnieniami nad Przemszą',
    el: 24,
    az: 248,
    li: 1.62,
    lc: 0xf7dfc2,
    he: 1.08,
    env: 0.62,
    ex: 0.83,
    fog: 0xbab7ae,
    night: 0.48,
    lamp: 0.45,
    rain: 0,
    cl: [1.52, 1.49, 1.43],
  },
  {
    n: 'Ciepła noc',
    s: 'Przejrzysta kobaltowa noc neo-noir, ciepłe latarnie i światła patroli',
    el: -16,
    az: 300,
    li: 0.74,
    lc: 0x9abbf0,
    he: 0.6,
    env: 0.56,
    ex: 1.06,
    fog: 0x182a48,
    night: 1,
    lamp: 1,
    rain: 0.22,
    cl: [0.22, 0.28, 0.4],
  },
];

interface SimVehicle {
  mesh: THREE.Group;
  kind: 0 | 1 | 2; // 0 = car, 1 = bicycle, 2 = helicopter
  x: number;
  z: number;
  y: number;
  h: number;
  pitch: number;
  roll: number;
  wheelSpin: number;
  v: number;
  vy?: number;
  max: number;
  acc: number;
  name: string;
  wheels: THREE.Object3D[];
  frontForkPivot?: THREE.Group;
  heliRig?: HelicopterRigHandle;
  rotorRpm?: number;
  searchlightOn?: boolean;
  steer: number;
  wr: number;
  wb: number;
  skidLx: number | null;
  skidLz: number | null;
  skidRx: number | null;
  skidRz: number | null;
  smokeT: number;
  dustT: number;
  owned?: boolean;
  isPoliceVeh?: boolean;
}

export interface EngineCallbacks {
  onProgress: (progress: number, label: string) => void;
  onReady: (world: ChelmekWorldData) => void;
  onHud: (snapshot: HudSnapshot) => void;
  onToast: (title: string, body: string) => void;
  onError: (msg: string) => void;
  onContextLost?: (lost: boolean) => void;
  onAuthError?: (msg: string) => void;
}

import { detectSoftwareWebGL } from './chelmekGlUtils';
export { detectSoftwareWebGL };

export interface EngineOptions {
  qualityProfile?: QualityProfileId;
  muted?: boolean;
  lookSensitivity?: number;
  authToken?: string;
  accountNick?: string;
  characterId?: CharacterId;
}

interface SafeWebGLResult {
  canvas: HTMLCanvasElement;
  context: WebGL2RenderingContext;
  antialias: boolean;
  isSoftwareGl: boolean;
  supportsHalfFloat: boolean;
  supportsParallelCompile: boolean;
  maxTextureSize: number;
}

function acquireWebGL2Context(preferAntialias: boolean): SafeWebGLResult | { errorReason: string } {
  if (typeof window === 'undefined' || typeof window.WebGL2RenderingContext === 'undefined') {
    return { errorReason: 'Przeglądarka nie obsługuje WebGL2.' };
  }

  let creationReason = '';
  const attempts: WebGLContextAttributes[] = [
    { antialias: preferAntialias, powerPreference: 'high-performance', alpha: false, depth: true, stencil: true },
    { antialias: false, powerPreference: 'default', alpha: false, depth: true, stencil: true, failIfMajorPerformanceCaveat: false },
    { antialias: false, alpha: false, depth: true, failIfMajorPerformanceCaveat: false },
  ];

  let selectedCanvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let usedAntialias = false;

  for (const attrs of attempts) {
    const attemptCanvas = document.createElement('canvas');
    const onCreationError = (e: Event) => {
      e.preventDefault();
      const msg = (e as WebGLContextEvent).statusMessage;
      if (msg && !creationReason) creationReason = msg;
    };
    attemptCanvas.addEventListener('webglcontextcreationerror', onCreationError, false);
    try {
      const ctx = attemptCanvas.getContext('webgl2', attrs);
      if (ctx && !ctx.isContextLost()) {
        selectedCanvas = attemptCanvas;
        gl = ctx;
        usedAntialias = Boolean(attrs.antialias);
        attemptCanvas.removeEventListener('webglcontextcreationerror', onCreationError, false);
        break;
      }
    } catch {
      // try next fallback attribute set on a fresh canvas
    }
    attemptCanvas.removeEventListener('webglcontextcreationerror', onCreationError, false);
  }

  if (!gl || !selectedCanvas) {
    return {
      errorReason: creationReason || 'WebGL2 niedostępny lub wyłączony w ustawieniach przeglądarki.',
    };
  }

  let supportsHalfFloat = false;
  let supportsParallelCompile = false;
  let maxTextureSize = 2048;
  try {
    supportsHalfFloat = Boolean(
      gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'),
    );
    supportsParallelCompile = Boolean(gl.getExtension('KHR_parallel_shader_compile'));
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
    if (Number.isFinite(maxTex) && maxTex >= 512) {
      maxTextureSize = maxTex;
    }
  } catch {
    supportsHalfFloat = false;
    supportsParallelCompile = false;
  }

  return {
    canvas: selectedCanvas,
    context: gl,
    antialias: usedAntialias,
    isSoftwareGl: detectSoftwareWebGL(gl),
    supportsHalfFloat,
    supportsParallelCompile,
    maxTextureSize,
  };
}

export class ChelmekEngine {
  private container: HTMLElement;
  private input: InputState;
  private callbacks: EngineCallbacks;
  private options: EngineOptions;
  private disposed = false;
  private rafId = 0;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;

  private pendingStart = false;
  private startFn: (() => void) | null = null;
  private setPausedFn: ((paused: boolean) => void) | null = null;
  private setMutedFn: ((muted: boolean) => void) | null = null;
  private setQualityProfileFn: ((id: QualityProfileId) => void) | null = null;
  private setLookSensitivityFn: ((sens: number) => void) | null = null;
  private cycleTimeFn: (() => void) | null = null;
  private cycleCamFn: (() => void) | null = null;
  private teleportFn: ((x: number, z: number, yaw?: number, label?: string) => void) | null = null;
  private selectWeaponFn: ((id: WeaponId) => void) | null = null;
  private reloadFn: (() => void) | null = null;
  private toggleBipodFn: (() => void) | null = null;
  private cycleScopeFn: (() => void) | null = null;
  private getHudFn: (() => HudSnapshot) | null = null;
  private testSimFn: (() => QaSimReport) | null = null;
  private setTerrainDebugFn: ((enabled: boolean) => void) | null = null;
  private toggleTerrainDebugFn: (() => void) | null = null;
  private getTerrainReportFn: (() => TerrainCalibrationReport | null) | null = null;
  private mpSetNickFn: ((nick: string) => void) | null = null;
  private mpSetRoomFn: ((room: string) => void) | null = null;
  private triggerAbilityFn: (() => void) | null = null;
  private fireJetMissileFn: (() => void) | null = null;
  private cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, input: InputState, callbacks: EngineCallbacks, options: EngineOptions = {}) {
    this.container = container;
    this.input = input;
    this.callbacks = callbacks;
    this.options = options;
    void this.boot();
  }

  start(): void {
    if (this.startFn) {
      this.pendingStart = false;
      this.startFn();
    } else {
      this.pendingStart = true;
    }
  }

  setPaused(paused: boolean): void {
    this.setPausedFn?.(paused);
  }

  setMuted(muted: boolean): void {
    this.options.muted = muted;
    this.setMutedFn?.(muted);
  }

  setQualityProfile(id: QualityProfileId): void {
    this.options.qualityProfile = id;
    this.setQualityProfileFn?.(id);
  }

  setLookSensitivity(sens: number): void {
    const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(sens) ? sens : 1.0));
    this.options.lookSensitivity = clamped;
    this.setLookSensitivityFn?.(clamped);
  }

  cycleTime(): void {
    this.cycleTimeFn?.();
  }

  cycleCamera(): void {
    this.cycleCamFn?.();
  }

  selectWeapon(id: WeaponId): void {
    this.selectWeaponFn?.(id);
  }

  reloadWeapon(): void {
    this.reloadFn?.();
  }

  toggleBipod(): void {
    this.toggleBipodFn?.();
  }

  cycleScope(): void {
    this.cycleScopeFn?.();
  }

  triggerAbility(): void {
    this.triggerAbilityFn?.();
  }

  fireJetMissile(): void {
    this.fireJetMissileFn?.();
  }

  teleportTo(x: number, z: number, yaw?: number, label?: string): void {
    this.teleportFn?.(x, z, yaw, label);
  }

  getHudSnapshot(): HudSnapshot | null {
    return this.getHudFn ? this.getHudFn() : null;
  }

  testSim(): QaSimReport | null {
    return this.testSimFn ? this.testSimFn() : null;
  }

  setTerrainDebug(enabled: boolean): void {
    this.setTerrainDebugFn?.(enabled);
  }

  toggleTerrainDebug(): void {
    this.toggleTerrainDebugFn?.();
  }

  getTerrainReport(): TerrainCalibrationReport | null {
    return this.getTerrainReportFn ? this.getTerrainReportFn() : null;
  }

  setMultiplayerNick(nick: string): void {
    this.mpSetNickFn?.(nick);
  }

  setMultiplayerRoom(room: string): void {
    this.mpSetRoomFn?.(room);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.timeoutId !== null) clearTimeout(this.timeoutId);
    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
    this.cleanupFns = [];
  }

  private async boot(): Promise<void> {
    const yieldFrame = async (p: number, msg: string) => {
      if (this.disposed) return;
      this.callbacks.onProgress(p, msg);
      await new Promise<void>((r) => {
        let done = false;
        const fin = () => {
          if (!done) {
            done = true;
            r();
          }
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => setTimeout(fin, 0));
        }
        setTimeout(fin, 45);
      });
    };

    const bootStartMs = performance.now();
    try {
      await yieldFrame(0.02, 'Sprawdzanie obsługi grafiki 3D (WebGL2)…');
      if (this.disposed) return;

      const isMobile = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 540;
      const getW = () => this.container.clientWidth || window.innerWidth;
      const getH = () => this.container.clientHeight || window.innerHeight;

      const glRes = acquireWebGL2Context(!isMobile);
      if ('errorReason' in glRes) {
        const disabledHint = /disabled/i.test(glRes.errorReason)
          ? 'WebGL jest wyłączony w tej przeglądarce. Włącz akcelerację sprzętową / WebGL w ustawieniach przeglądarki lub otwórz grę w innej przeglądarce.'
          : 'Twoja przeglądarka nie mogła utworzyć kontekstu WebGL2 wymaganego do renderowania sceny 3D.';
        this.callbacks.onError(`${disabledHint} (${glRes.errorReason})`);
        return;
      }

      let contextLost = false;
      let bootContextLost = false;
      const onBootContextLost = (e: Event) => {
        e.preventDefault();
        bootContextLost = true;
        contextLost = true;
      };
      glRes.canvas.addEventListener('webglcontextlost', onBootContextLost, false);

      await yieldFrame(0.06, 'Wczytywanie mapy OSM i rzeźby terenu Gminy Chełmek…');
      const [world] = await Promise.all([loadChelmekWorld(), loadVehicleCatalog()]);
      if (this.disposed) {
        glRes.canvas.removeEventListener('webglcontextlost', onBootContextLost, false);
        return;
      }
      if (bootContextLost || glRes.context.isContextLost()) {
        glRes.canvas.removeEventListener('webglcontextlost', onBootContextLost, false);
        this.callbacks.onError('Sterownik graficzny zresetował kontekst WebGL podczas ładowania. Spróbuj ponownie lub wybierz profil Niska.');
        return;
      }

      const isSoftwareGl = glRes.isSoftwareGl;
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: glRes.canvas,
          context: glRes.context,
          antialias: glRes.antialias,
          powerPreference: isSoftwareGl ? 'default' : 'high-performance',
        });
      } catch {
        glRes.canvas.removeEventListener('webglcontextlost', onBootContextLost, false);
        this.callbacks.onError('Nie udało się zainicjalizować renderera 3D WebGL2 w tym oknie przeglądarki.');
        return;
      }

      const resolvePreset = (id: QualityProfileId): ProfilePresetSpec => {
        if (id === 'auto') {
          if (isSoftwareGl) return PROFILE_SPECS.low;
          return isMobile ? PROFILE_SPECS.medium : PROFILE_SPECS.high;
        }
        return PROFILE_SPECS[id];
      };

      const resolvePostConfig = (id: QualityProfileId): { tier: PostProcessingTier; ao: boolean; smaa: boolean } => {
        if (isSoftwareGl || id === 'low') return { tier: 'off', ao: false, smaa: false };
        if (id === 'medium') return { tier: 'light', ao: false, smaa: true };
        if (id === 'high' || id === 'ultra') return { tier: 'full', ao: glRes.supportsHalfFloat, smaa: true };
        // Mobile Auto renders directly via hardware ACES Filmic (tier: 'off') for 60-90 FPS fill-rate headroom;
        // Desktop Auto uses light post-processing with SMAA first for locked 60-90 FPS, allowing DRS to scale up on headroom.
        return { tier: isMobile ? 'off' : 'light', ao: false, smaa: !isMobile };
      };

      let activeProfileId: QualityProfileId = this.options.qualityProfile ?? 'auto';
      let activePreset = resolvePreset(activeProfileId);
      const initPostCfg = resolvePostConfig(activeProfileId);

      const quality: QualityConfig = isSoftwareGl
        ? { ...PROFILE_SPECS.low, px: 1, post: false, postTier: 'off', aoEnabled: false, smaaEnabled: false, grass: 1800, flowers: 220, shadow: 512 }
        : {
            ...activePreset,
            ...(isMobile && activeProfileId === 'auto' ? { grass: 5200, flowers: 680, gsize: 76 } : {}),
            post: initPostCfg.tier !== 'off',
            postTier: initPostCfg.tier,
            aoEnabled: initPostCfg.ao,
            smaaEnabled: initPostCfg.smaa,
          };

      const computeDprBounds = (id: QualityProfileId, preset: ProfilePresetSpec) => {
        if (isSoftwareGl) return { minDpr: 1, maxDpr: 1, initialDpr: 1 };
        const nativeDpr = window.devicePixelRatio || 1;
        if (isMobile) {
          // Sharpness floor (0.80x) on Android so DRS targets 60 FPS without blurry HUD or edges
          const ceil = id === 'auto' ? Math.min(1.15, Math.max(0.95, nativeDpr)) : Math.min(1.5, preset.maxDprMobile);
          return {
            minDpr: 0.8,
            maxDpr: ceil,
            initialDpr: id === 'auto' ? Math.min(1.0, ceil) : Math.max(0.8, Math.min(nativeDpr, preset.maxDprMobile)),
          };
        }
        const ceil =
          id === 'auto'
            ? Math.min(1.45, Math.max(1.0, nativeDpr))
            : id === 'ultra'
              ? Math.min(1.85, Math.max(1.0, nativeDpr))
              : Math.min(1.65, preset.maxDprDesktop);
        return {
          minDpr: 0.75,
          maxDpr: ceil,
          initialDpr: Math.max(0.75, Math.min(nativeDpr, ceil)),
        };
      };

      let { minDpr, maxDpr, initialDpr: currentPx } = computeDprBounds(activeProfileId, activePreset);
      renderer.setPixelRatio(currentPx);
      renderer.setSize(getW(), getH(), false);
      // CRITICAL: because updateStyle is false, explicitly stretch canvas to 100% of its viewport container
      // so DRS scales below 1.0x NEVER shrink the visible image into the top-left corner.
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      renderer.shadowMap.enabled = quality.shadow > 0;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = LIGHTING_PRESETS[0].ex;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(60, getW() / getH(), 0.3, Math.max(quality.far + 400, 12500));
      const sunDir = new THREE.Vector3(0.335, 0.743, 0.579).normalize();
      const skySunPos = sunDir.clone();

      const makeSky = (scale: number, maxHdr: number) => {
        const sky = new Sky();
        sky.scale.setScalar(scale);
        const mat = sky.material;
        const u = mat.uniforms;
        u.turbidity.value = 2.0;
        u.rayleigh.value = 1.78;
        u.mieCoefficient.value = 0.0007;
        u.mieDirectionalG.value = 0.42;
        if (u.showSunDisc) u.showSunDisc.value = 0;
        if (u.cloudCoverage) u.cloudCoverage.value = 0.12;
        if (u.cloudDensity) u.cloudDensity.value = 0.2;
        u.sunPosition.value.copy(sunDir);
        u.uSkyMaxHdr = { value: maxHdr };
        u.uSoftSunStrength = { value: 0.0 };
        u.uSoftSunColor = { value: new THREE.Color(0xfff6e4) };
        mat.fragmentShader = mat.fragmentShader
          .replace(
            'uniform float time;',
            `uniform float time;
uniform float uSkyMaxHdr;
uniform float uSoftSunStrength;
uniform vec3 uSoftSunColor;`,
          )
          .replace(
            'cloudColor += sunColor * silver * edge * 0.6;',
            'cloudColor += sunColor * silver * edge * 0.04;',
          )
          .replace(
            'gl_FragColor = vec4( texColor, 1.0 );',
            `// Soft-knee HDR ceiling prevents Preetham sky / Mie lobe from flooding UnrealBloomPass or PMREM reflections
float skyPeak = max( texColor.r, max( texColor.g, texColor.b ) );
float skyKnee = uSkyMaxHdr * 0.72;
if ( skyPeak > skyKnee ) {
  float skySpan = max( uSkyMaxHdr - skyKnee, 0.05 );
  float excess = ( skyPeak - skyKnee ) / skySpan;
  float softPeak = skyKnee + skySpan * ( excess / ( 1.0 + excess ) );
  texColor *= softPeak / max( skyPeak, 0.0001 );
}
if ( uSoftSunStrength > 0.001 ) {
  float softCore = smoothstep( 0.99962, 0.99990, cosTheta );
  float softHalo = pow( clamp( cosTheta, 0.0, 1.0 ), 420.0 ) * 0.09;
  texColor += uSoftSunColor * ( softCore * 0.46 + softHalo ) * uSoftSunStrength;
  texColor = min( texColor, vec3( uSkyMaxHdr + 0.12 ) );
}
gl_FragColor = vec4( texColor, 1.0 );`,
          );
        mat.needsUpdate = true;
        return sky;
      };

      const mainSky = makeSky(Math.max(quality.far, 18000), 1.24);
      scene.add(mainSky);
      // Subtle atmospheric upper-sky tint veil (kept low in sunny daylight so clear blue sky shines through)
      const overcastVeilUniforms = {
        uTopCol: { value: new THREE.Color(0x7cb8e8) },
        uHorizCol: { value: new THREE.Color(0xe6eff5) },
        uOpacity: { value: 0.14 },
      };
      const makeOvercastVeil = (radius: number) => {
        const mat = new THREE.ShaderMaterial({
          uniforms: overcastVeilUniforms,
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          fog: false,
          vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
              vDir = normalize(position);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uTopCol;
            uniform vec3 uHorizCol;
            uniform float uOpacity;
            varying vec3 vDir;
            void main() {
              float h = clamp(vDir.y, 0.0, 1.0);
              vec3 col = mix(uHorizCol, uTopCol, pow(h, 0.58));
              float band = smoothstep(-0.08, 0.16, vDir.y);
              gl_FragColor = vec4(col, uOpacity * band);
            }
          `,
        });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 14), mat);
        dome.renderOrder = -12;
        dome.frustumCulled = false;
        dome.userData.gtaoIgnore = true;
        return dome;
      };
      const mainSkyVeil = makeOvercastVeil(Math.max(quality.far * 0.92, 8500));
      scene.add(mainSkyVeil);

      const pmremGen = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const envSky = makeSky(1000, 1.02);
      envScene.add(envSky);
      // Add matching overcast cloud dome + dark olive ground floor inside PMREM envScene so car & window glass mirror real clouds
      const envVeil = makeOvercastVeil(920);
      envScene.add(envVeil);
      const envGround = new THREE.Mesh(
        new THREE.SphereGeometry(860, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        new THREE.MeshBasicMaterial({ color: 0x333c22, side: THREE.BackSide }),
      );
      envScene.add(envGround);
      let envTarget: THREE.WebGLRenderTarget | null = null;
      scene.fog = new THREE.FogExp2(LIGHTING_PRESETS[0].fog, 0.5 / quality.far);

      const origLightsFragBegin = THREE.ShaderChunk.lights_fragment_begin;
      const origLightsParsBegin = THREE.ShaderChunk.lights_pars_begin;

      const csmCascades = isSoftwareGl || activeProfileId === 'low' ? 1 : 2;
      const csmMaxFar = isMobile || isSoftwareGl ? 110 : activePreset.csmMaxFar;
      const csmMapSize = isSoftwareGl
        ? 512
        : isMobile
          ? activeProfileId === 'high' || activeProfileId === 'ultra'
            ? 1024
            : 768
          : quality.shadow;
      const csmSplits = csmCascades === 1 ? [1] : [0.16, 1];
      const csmLightDir = sunDir.clone().negate();

      const csm = new CSM({
        camera,
        parent: scene,
        cascades: csmCascades,
        maxFar: csmMaxFar,
        mode: 'custom',
        customSplitsCallback: (_count, _near, _far, target) => {
          for (let i = 0; i < csmSplits.length; i++) target.push(csmSplits[i]);
        },
        shadowMapSize: csmMapSize,
        lightDirection: csmLightDir,
        lightIntensity: LIGHTING_PRESETS[0].li,
        lightNear: 1,
        lightFar: 900,
        lightMargin: 120,
      });
      csm.fade = !isSoftwareGl;

      const csmRadii = [3.1, 4.2];
      const csmBiases = [-0.0002, -0.00042];
      const csmNormalBiases = [0.02, 0.048];
      for (let i = 0; i < csm.lights.length; i++) {
        const l = csm.lights[i];
        l.color.setHex(LIGHTING_PRESETS[0].lc);
        l.shadow.radius = csmRadii[i] ?? 2.2;
        l.shadow.bias = csmBiases[i] ?? -0.00035;
        l.shadow.normalBias = csmNormalBiases[i] ?? 0.04;
      }
      csm.updateFrustums();

      const csmMaterials = new WeakSet<THREE.Material>();
      const registerCsmMaterial = (mat: THREE.Material) => {
        if (csmMaterials.has(mat)) return;
        if (
          !(
            mat instanceof THREE.MeshStandardMaterial ||
            mat instanceof THREE.MeshLambertMaterial ||
            mat instanceof THREE.MeshPhongMaterial
          )
        ) {
          return;
        }
        csmMaterials.add(mat);
        const prevCompile = mat.onBeforeCompile;
        const prevCacheKey = mat.customProgramCacheKey;
        csm.setupMaterial(mat);
        const csmCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = function (this: THREE.Material, shader, rendererRef) {
          csmCompile.call(this, shader, rendererRef);
          if (prevCompile) prevCompile.call(this, shader, rendererRef);
        };
        const baseKey = typeof prevCacheKey === 'function' ? prevCacheKey.call(mat) : '';
        mat.customProgramCacheKey = () => `${baseKey}_csm_${csmCascades}`;
        mat.needsUpdate = true;
      };
      const registerCsmObject = (root: THREE.Object3D) => {
        root.traverse((obj) => {
          const m = (obj as THREE.Mesh).material;
          if (!m) return;
          if (Array.isArray(m)) m.forEach(registerCsmMaterial);
          else registerCsmMaterial(m);
        });
      };
      setVehicleCsmRegistrar(registerCsmObject);

      const hemiLight = new THREE.HemisphereLight(0xaad8ff, 0x767558, LIGHTING_PRESETS[0].he);
      scene.add(hemiLight);

      await yieldFrame(0.14, 'Generowanie tekstur PBR i materiałów…');
      if (this.disposed) return;

      const targetTexDim =
        activeProfileId === 'high' || activeProfileId === 'ultra' || (!isMobile && activeProfileId === 'auto')
          ? quality.tex
          : Math.min(256, quality.tex);
      const safeTexDim = Math.min(targetTexDim, glRes.maxTextureSize >= 4096 ? targetTexDim : 256);
      const aniso = Math.min(quality.aniso, renderer.capabilities.getMaxAnisotropy());
      const facadeTex = buildFacadeTextureArray(safeTexDim, aniso);
      const detailTex = buildTerrainDetailTexture();
      const photoGrass = createPhotoGrassTexture(aniso);
      const entityTex = buildEntityTextures(aniso);

      await yieldFrame(0.26, 'Rzeźba terenu: Pagóry Libiąskie…');
      if (this.disposed) return;

      const terrain = new ChelmekTerrain(world);
      const net = buildRoadNetwork(world);
      terrain.buildMask(world, net.strokes);
      terrain.carve(world, net.strokes);

      const streamGrid = new SpatialSegmentGrid(64);
      for (const st of world.streams) {
        if (st.tn || st.p.length < 4) continue;
        for (let i = 0; i + 3 < st.p.length; i += 2) {
          streamGrid.add(st.p[i], st.p[i + 1], st.p[i + 2], st.p[i + 3], st.k === 'river' ? 1 : 0.65);
        }
      }
      const ambientAudio = new ChelmekAmbientAudio(Boolean(this.options.muted));
      this.setMutedFn = (muted: boolean) => {
        ambientAudio.setMuted(muted);
      };

      const roadChunks = new ChunkedMeshBuilder(384);
      const shoulderChunks = new ChunkedMeshBuilder(384);
      const pathChunks = new ChunkedMeshBuilder(384);
      const bldChunks = new ChunkedMeshBuilder(256);
      buildRoadsAndRails(net, world, terrain, roadChunks, shoulderChunks, pathChunks);

      await yieldFrame(0.42, 'Budynki, ogrodzenia 3D i mosty…');
      if (this.disposed) return;

      const worldPacksPrefetch = Promise.allSettled([
        loadForestLandscapePack(),
        loadConfiguredFoliagePack(),
        loadCityPropsPack(),
      ]);
      const fencePack = await loadFencePack().catch(() => null);
      if (this.disposed) return;

      const bldResult = buildBuildingsAndFences(world, terrain, net.drive, bldChunks, net.roads, {
        use3dFences: Boolean(fencePack),
      });
      const bldGrid = new BuildingColliderGrid(bldResult.list);
      const woodFenceGrid = bldResult.woodFenceGrid;
      const instancedFences = fencePack
        ? buildInstancedFencesGroup(bldResult.fenceSpans, terrain, fencePack, !isSoftwareGl)
        : null;

      const sharedUniforms: SharedUniforms = {
        time: { value: 0 },
        night: { value: 0 },
        wind: { value: 1 },
        sunDir: { value: sunDir },
      };

      const groundTex = terrain.groundTexture();
      const heightTex = terrain.heightTexture();
      let orthoActive = false;
      const orthoLoader = createChelmekOrthoLoader(aniso, (active) => {
        orthoActive = active;
        combat.hudDirty = true;
      });
      const terrainDebugUniform = { value: 0 };
      let terrainDebugActive = false;
      let terrainDebugOverlay: TerrainDebugOverlay | null = null;
      let terrainReport: TerrainCalibrationReport | null = null;

      const terrainMeshes = terrain.meshes(
        createTerrainMaterial(
          terrain,
          groundTex,
          detailTex,
          {
            texture: orthoLoader.texture,
            readyUniform: orthoLoader.readyUniform,
          },
          terrainDebugUniform,
          {
            texture: photoGrass.texture,
            readyUniform: photoGrass.readyUniform,
          },
        ),
      );
      scene.add(terrainMeshes);

      const shoulderMeshes = shoulderChunks.meshes(createWorldSurfaceMaterial(facadeTex, sharedUniforms, 1), false, true);
      const roadMeshes = roadChunks.meshes(createWorldSurfaceMaterial(facadeTex, sharedUniforms, 2), false, true);
      const pathMeshes = pathChunks.meshes(createWorldSurfaceMaterial(facadeTex, sharedUniforms, 3), false, true);
      const bldMeshes = bldChunks.meshes(createWorldSurfaceMaterial(facadeTex, sharedUniforms, 0), true, true);
      scene.add(shoulderMeshes, roadMeshes, pathMeshes, bldMeshes);

      const chunkGroups = [terrainMeshes, shoulderMeshes, roadMeshes, pathMeshes, bldMeshes];
      const signsMesh = buildShopSignsMesh(bldResult.signs, aniso);
      if (signsMesh) scene.add(signsMesh);
      if (instancedFences) scene.add(instancedFences);

      const waterMeshes = terrain.waterMeshes(createWaterMaterial(sharedUniforms, false));
      const streamMeshes = buildStreamMeshes(world, terrain, createWaterMaterial(sharedUniforms, true));
      scene.add(waterMeshes, streamMeshes);

      chunkGroups.push(waterMeshes, streamMeshes);
      let chunkVisRadius = isSoftwareGl ? Math.min(680, quality.far) : isMobile ? Math.min(1050, quality.far) : quality.far;
      const bldShadowSq = 210 * 210;
      let activeDetailDist = activePreset.detailDist;

      await yieldFrame(0.58, 'Fotorealistyczna flora, fauna i skały wapienne…');
      if (this.disposed) return;

      let vegUpgradeHook: ((kind: 'oak' | 'pine' | 'birch', rgba: Uint8ClampedArray, size: number) => void) | null = null;
      const natureAtlases = createNaturePhotoAtlases(aniso, (kind, rgba, size) => {
        vegUpgradeHook?.(kind, rgba, size);
      });

      const veg = buildInstancedVegetation(
        world,
        terrain,
        sharedUniforms,
        {
          near: quality.near,
          far: quality.tfar,
          density: quality.dens,
        },
        natureAtlases,
      );
      vegUpgradeHook = veg.upgradeTreeCard;
      scene.add(veg.group);

      await yieldFrame(0.74, 'Place zabaw, kawiarnie, latarnie i wieża widokowa…');
      if (this.disposed) return;

      const props = buildPropsAndTower(world, terrain, net, Math.max(2, quality.lights), bldGrid);
      props.setMaxLights(quality.lights);
      scene.add(props.group);

      const envCapsSource: QualityConfig =
        isSoftwareGl || isMobile || activeProfileId === 'low' || activeProfileId === 'medium'
          ? quality
          : activeProfileId === 'ultra'
            ? { ...quality, grass: PROFILE_SPECS.ultra.grass, flowers: PROFILE_SPECS.ultra.flowers, gsize: PROFILE_SPECS.ultra.gsize }
            : { ...quality, grass: PROFILE_SPECS.high.grass, flowers: PROFILE_SPECS.high.flowers, gsize: PROFILE_SPECS.high.gsize };
      const envFx = buildEnvironmentDetails(terrain, groundTex, heightTex, envCapsSource, sharedUniforms, natureAtlases);
      envFx.setQualityCaps(quality.grass, quality.flowers);
      scene.add(envFx.group);

      const fauna = buildAmbientFauna(terrain, natureAtlases.fauna, groundTex, heightTex, sharedUniforms, quality.dens);
      fauna.group.traverse((obj) => {
        obj.userData.gtaoIgnore = true;
      });
      scene.add(fauna.group);

      const fenceShadowSq = 105 * 105;
      const updateAllVisibility = (cx: number, cz: number) => {
        const rSq = chunkVisRadius * chunkVisRadius;
        for (const grp of chunkGroups) {
          const isBld = grp === bldMeshes;
          for (const child of grp.children) {
            const dx = (child.userData.chunkX || 0) - cx;
            const dz = (child.userData.chunkZ || 0) - cz;
            const dSq = dx * dx + dz * dz;
            child.visible = dSq < rSq;
            if (isBld) child.castShadow = dSq < bldShadowSq;
          }
        }
        if (instancedFences) {
          const fenceVisLim = Math.min(chunkVisRadius, activeDetailDist + 160) + 185;
          const fenceVisSq = fenceVisLim * fenceVisLim;
          for (const child of instancedFences.children) {
            const dx = (child.userData.chunkX || 0) - cx;
            const dz = (child.userData.chunkZ || 0) - cz;
            const dSq = dx * dx + dz * dz;
            const vis = dSq < fenceVisSq;
            child.visible = vis;
            if (vis && child.userData.castShadowBase) {
              child.castShadow = dSq < fenceShadowSq;
            }
          }
        }
        props.updateVisibility(cx, cz, chunkVisRadius, activeDetailDist);
      };
      updateAllVisibility(0, 0);

      // Off-road wheel dust particle system (zero-GC ring buffer)
      const maxDust = isSoftwareGl ? 64 : 180;
      const dustPos = new Float32Array(maxDust * 3);
      const dustCol = new Float32Array(maxDust * 3);
      const dustLife = new Float32Array(maxDust);
      const dustSize = new Float32Array(maxDust);
      const dustVel = new Float32Array(maxDust * 3);
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3));
      dustGeo.setAttribute('aLife', new THREE.BufferAttribute(dustLife, 1));
      dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));

      const dustUniforms = {
        uScale: { value: Math.max(1, renderer.domElement.height) * 0.45 },
        uTint: { value: new THREE.Vector3(1, 1, 1) },
      };
      const dustMat = new THREE.ShaderMaterial({
        uniforms: dustUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute vec3 aColor;
attribute float aLife;
attribute float aSize;
uniform float uScale;
varying vec3 vCol;
varying float vLife;
void main() {
  vCol = aColor;
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aLife > 0.001 ? clamp(aSize * uScale / max(-mv.z, 0.8), 1.0, 96.0) : 0.0;
  gl_Position = projectionMatrix * mv;
}`,
        fragmentShader: `uniform vec3 uTint;
varying vec3 vCol;
varying float vLife;
void main() {
  if (vLife <= 0.001) discard;
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  float soft = 1.0 - smoothstep(0.08, 0.5, r);
  float fadeIn = smoothstep(1.0, 0.84, vLife);
  float alpha = vLife * vLife * fadeIn * 0.52 * soft;
  gl_FragColor = vec4(vCol * uTint, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      });
      const dustPoints = new THREE.Points(dustGeo, dustMat);
      dustPoints.frustumCulled = false;
      scene.add(dustPoints);

      let dustCursor = 0;
      let dustDirty = false;
      const emitWheelDust = (
        x: number,
        y: number,
        z: number,
        backX: number,
        backZ: number,
        speed: number,
        surf: number,
      ) => {
        let cr = 0.48;
        let cg = 0.45;
        let cb = 0.32;
        if (surf === Surf.DIRT || surf === Surf.FARM || surf === Surf.RAIL) {
          cr = 0.58;
          cg = 0.47;
          cb = 0.34;
        } else if (surf === 12 || surf === Surf.PLAY) {
          cr = 0.72;
          cg = 0.65;
          cb = 0.5;
        } else if (surf === Surf.WETLAND) {
          cr = 0.38;
          cg = 0.34;
          cb = 0.26;
        }
        const count = speed > 14 ? 2 : 1;
        const speedNorm = Math.min(1.6, 0.45 + speed * 0.06);
        for (let i = 0; i < count; i++) {
          const idx = dustCursor++ % maxDust;
          const o = idx * 3;
          const j1 = Math.random() - 0.5;
          const j2 = Math.random();
          const j3 = Math.random() - 0.5;
          dustPos[o] = x + j1 * 0.32;
          dustPos[o + 1] = y + j2 * 0.14;
          dustPos[o + 2] = z + j3 * 0.32;
          const shade = 0.88 + Math.random() * 0.22;
          dustCol[o] = cr * shade;
          dustCol[o + 1] = cg * shade;
          dustCol[o + 2] = cb * shade;
          dustLife[idx] = 1;
          dustSize[idx] = (0.52 + Math.random() * 0.48) * (0.75 + speedNorm * 0.35);
          const kick = (1.1 + Math.random() * 1.4) * speedNorm;
          dustVel[o] = backX * kick + (Math.random() - 0.5) * 1.1;
          dustVel[o + 1] = (0.65 + Math.random() * 0.85) * speedNorm;
          dustVel[o + 2] = backZ * kick + (Math.random() - 0.5) * 1.1;
        }
        dustDirty = true;
      };

      const stepDust = (dt: number) => {
        let anyAlive = false;
        const drag = Math.exp(-2.4 * dt);
        for (let i = 0; i < maxDust; i++) {
          if (dustLife[i] <= 0) continue;
          anyAlive = true;
          const o = i * 3;
          dustLife[i] = Math.max(0, dustLife[i] - dt / 0.95);
          dustPos[o] += dustVel[o] * dt;
          dustPos[o + 1] += dustVel[o + 1] * dt;
          dustPos[o + 2] += dustVel[o + 2] * dt;
          dustVel[o] *= drag;
          dustVel[o + 1] = dustVel[o + 1] * drag - 0.22 * dt;
          dustVel[o + 2] *= drag;
          dustSize[i] += dt * 0.72;
        }
        if (anyAlive || dustDirty) {
          dustGeo.attributes.position.needsUpdate = true;
          dustGeo.attributes.aColor.needsUpdate = true;
          dustGeo.attributes.aLife.needsUpdate = true;
          dustGeo.attributes.aSize.needsUpdate = true;
          dustDirty = anyAlive;
        }
      };

      await yieldFrame(0.86, 'Pojazdy, postać i nawigacja GPS…');
      if (this.disposed) return;
      const earlyCharId = normalizeCharacterId(this.options.characterId);
      try {
        await Promise.all([
          preloadPriorityVehiclePrototypes(),
          earlyCharId !== 'ironman' ? preloadCharacterGlb(earlyCharId) : Promise.resolve(),
        ]);
      } catch (err) {
        console.warn('[ChelmekEngine] Non-blocking asset preload warning:', err);
      }
      if (this.disposed) return;

      const groundAt = (x: number, z: number, curY: number): number => {
        let y = terrain.h(x, z);
        const s = terrain.surf(x, z);
        if (s === Surf.ROAD) y += 0.088;
        else if (s === Surf.WALK) y += 0.095;
        else if (s === Surf.DIRT || s === Surf.SHOULDER) y += 0.08;
        if (net.decks.length) {
          const dy = queryBridgeDeckHeight(net, x, z, curY);
          if (dy > y) y = dy;
        }
        return y;
      };

      const pushOutBuf: [number, number] = [0, 0];
      const resolveWorldCollision = (x: number, z: number, r: number): boolean => {
        let hit = bldGrid.push(x, z, r, pushOutBuf);
        if (veg.push(pushOutBuf[0], pushOutBuf[1], r, pushOutBuf)) hit = true;
        if (props.push(pushOutBuf[0], pushOutBuf[1], r, pushOutBuf)) hit = true;
        pushOutBuf[0] = Math.max(WORLD_BOUNDS.x0 + 12, Math.min(WORLD_BOUNDS.x1 - 12, pushOutBuf[0]));
        pushOutBuf[1] = Math.max(WORLD_BOUNDS.z0 + 12, Math.min(WORLD_BOUNDS.z1 - 12, pushOutBuf[1]));
        return hit;
      };

      const pointInsideBuilding = (x: number, z: number, y: number, skipWood = false): { hit: boolean; isWood: boolean } => {
        const key = (Math.floor(x / 32) + 512) * 1024 + Math.floor(z / 32) + 512;
        const arr = bldGrid.map.get(key);
        if (!arr) return { hit: false, isWood: false };
        for (const idx of arr) {
          const b = bldGrid.list[idx];
          if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || y > b.top) continue;
          if (pointInPoly(x, z, b.p)) {
            if (skipWood && b.isWood) return { hit: false, isWood: true };
            return { hit: true, isWood: b.isWood };
          }
        }
        return { hit: false, isWood: false };
      };

      const pointHitsWoodFence = (x: number, y: number, z: number): boolean => {
        const idx = woodFenceGrid.nearest(x, z, 0.45);
        if (idx < 0) return false;
        const topY = woodFenceGrid.s[idx * 5 + 4];
        return y <= topY && y >= topY - 1.9;
      };

      const rayClipCamera = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
        const dx = bx - ax;
        const dy = by - ay;
        const dz = bz - az;
        const steps = Math.max(2, Math.ceil(Math.hypot(dx, dz) / 0.6));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = ax + dx * t;
          const y = ay + dy * t;
          const z = az + dz * t;
          if (pointInsideBuilding(x, z, y).hit || y < terrain.h(x, z) + 0.4) {
            return Math.max(0.12, (i - 1) / steps);
          }
        }
        return 1;
      };

      const placePts = world.points.filter((p) => p.k === 'place' && p.n && p.v !== 'town');
      const getPlaceName = (x: number, z: number): string => {
        let bestName = 'Chełmek';
        let bestD = 750;
        for (const pt of placePts) {
          const d = Math.hypot(pt.x - x, pt.z - z);
          if (d < bestD) {
            bestD = d;
            bestName = pt.n || bestName;
          }
        }
        return bestName;
      };

      const getStreetName = (x: number, z: number): string => {
        let bestName = '';
        let bestD = 48;
        const s = net.all.s;
        net.all.near(x, z, 48, (segIdx) => {
          const off = segIdx * 5;
          const road = net.roads[Math.floor(s[off + 4] / 4096)];
          if (!road.name) return;
          const d = distToSeg(x, z, s[off], s[off + 1], s[off + 2], s[off + 3]);
          if (d < bestD) {
            bestD = d;
            bestName = road.name;
          }
        });
        return bestName;
      };

      // Initial spawn anchor nearest to world center
      let spawnX = 0;
      let spawnZ = 0;
      let spawnYaw = 0;
      let bestCenterD = Infinity;
      for (const r of net.roads) {
        if (r.k !== 'tertiary' && r.k !== 'secondary' && r.k !== 'residential') continue;
        for (let i = 0; i + 1 < r.p.length / 2; i++) {
          const d = Math.hypot(r.p[i * 2], r.p[i * 2 + 1]);
          if (d < bestCenterD) {
            bestCenterD = d;
            spawnX = r.p[i * 2];
            spawnZ = r.p[i * 2 + 1];
            spawnYaw = Math.atan2(r.p[i * 2 + 2] - spawnX, r.p[i * 2 + 3] - spawnZ);
          }
        }
      }
      const fwdX = Math.sin(spawnYaw);
      const fwdZ = Math.cos(spawnYaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const state = {
        px: spawnX - rightX * 2.2,
        pz: spawnZ - rightZ * 2.2,
        py: 0,
        vy: 0,
        yaw: spawnYaw,
        speed: 0,
        veh: null as SimVehicle | null,
        cam: 0 as CameraMode,
        camYaw: spawnYaw,
        targetCamYaw: spawnYaw,
        camPitch: 0.22,
        targetCamPitch: 0.22,
        camDistCur: 3.75,
        camShoulderCur: 0.44,
        camPivotYCur: 1.54,
        camAheadCur: 3.2,
        camLookShoulderCur: 0.48,
        dragT: 0,
        isDraggingLook: false,
        moveForwardAxis: 0,
        moveMag: 0,
        impactT: 0,
        started: false,
        paused: false,
        walk: 0,
        post: quality.post,
        tower: false,
        time: 0,
        fps: 60,
        cpuWorkMs: 2.0,
        frameTimeMs: 16.6,
        grassScale: 1.0,
        playerHp: CHARACTER_SPECS[normalizeCharacterId(this.options.characterId)].maxHp,
        hpRegenDelay: 0,
        bustedBannerT: 0,
      };

      const charSpec = CHARACTER_SPECS[normalizeCharacterId(this.options.characterId)];
      const playerMaxHp = charSpec.maxHp;
      let wonderWomanStamina = 1.0;
      const ability = {
        phase: 'ready' as CharacterAbilityPhase,
        remainingSec: 0,
        cooldownSec: 0,
        transformMix: 0,
        gearMix: 1,
        jetPitch: 0,
        jetBank: 0,
        jetSpeed: 0,
        dashVx: 0,
        dashVz: 0,
        dashTimer: 0,
        scanPulseT: 0,
        afterburner: 0,
      };
      const isIronMan = charSpec.id === 'ironman';
      const isNeo = charSpec.id === 'neo';
      const isWonderWoman = charSpec.id === 'wonderwoman';
      let neoWindupTimer = 0;
      let neoFlying = false;
      let wwAirJumpsUsed = 0;
      let wwSuperSprint = false;
      let wwFovBoost = 0;
      let wwStepSparkTimer = 0;
      let wasOnGround = true;
      let prevJumpHeld = false;

      const UNIBEAM_COOLDOWN_SEC = 4.2;
      const ironManWep = {
        repulsorCooldown: 0,
        repulsorHeat: 0,
        repulsorOverheated: false,
        repulsorSide: -1 as -1 | 1,
        leftFlash: 0,
        rightFlash: 0,
        unibeamCooldown: 0,
        unibeamFlash: 0,
      };
      const isIronManAirborne = () =>
        isIronMan &&
        (ability.phase === 'active' || ability.phase === 'landing' || ability.transformMix > 0.05);
      const isNeoAirborne = () => isNeo && neoFlying && !state.veh && !state.tower;
      const isAnyFlight = () => isIronManAirborne() || isNeoAirborne();

      const HELI_MAX_ROCKETS = 14;
      const HELI_ROCKET_RELOAD_SEC = 2.2;
      const heliWep = {
        cannonCooldown: 0,
        cannonHeat: 0,
        cannonOverheated: false,
        rockets: HELI_MAX_ROCKETS,
        rocketCooldown: 0,
        rocketReloadElapsed: 0,
        nextPodSide: -1 as -1 | 1,
        barrelSpin: 0,
      };
      const isHeliActive = (): boolean => state.veh?.kind === 2;

      const keys: Record<string, boolean> = {};
      const player = createPlayableCharacterRig(charSpec.id, entityTex, sharedUniforms);
      const weaponPack = createWeaponPack();
      player.weaponMount.add(weaponPack.group);
      scene.add(player.g);
      this.cleanupFns.push(() => {
        scene.remove(player.g);
        player.dispose?.();
      });

      // Reusable 3D shockwave ring pool for Neo / Wonder Woman super abilities — zero per-frame allocations
      const SHOCKWAVE_POOL_SIZE = 6;
      const shockwaveGeo = new THREE.RingGeometry(0.76, 1.0, 40);
      shockwaveGeo.rotateX(-Math.PI / 2);
      const shockwavePool: Array<{
        active: boolean;
        mesh: THREE.Mesh;
        mat: THREE.MeshBasicMaterial;
        age: number;
        duration: number;
        maxRadius: number;
      }> = [];
      for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: '#22c55e',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(shockwaveGeo, mat);
        mesh.visible = false;
        mesh.userData.gtaoIgnore = true;
        scene.add(mesh);
        shockwavePool.push({ active: false, mesh, mat, age: 0, duration: 0.45, maxRadius: 5 });
      }
      let shockwaveCursor = 0;
      const spawnShockwaveRing = (
        x: number,
        y: number,
        z: number,
        maxRadius: number,
        colorHex: string,
        duration = 0.45,
      ) => {
        const slot = shockwavePool[shockwaveCursor++ % SHOCKWAVE_POOL_SIZE];
        slot.active = true;
        slot.age = 0;
        slot.duration = Math.max(0.15, duration);
        slot.maxRadius = maxRadius;
        slot.mat.color.set(colorHex);
        slot.mat.opacity = 0.85;
        slot.mesh.position.set(x, y + 0.08, z);
        slot.mesh.scale.set(0.45, 1, 0.45);
        slot.mesh.visible = true;
      };
      const stepShockwaveRings = (dt: number) => {
        for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
          const s = shockwavePool[i];
          if (!s.active) continue;
          s.age += dt;
          const k = s.age / s.duration;
          if (k >= 1) {
            s.active = false;
            s.mesh.visible = false;
            continue;
          }
          const eased = 1 - (1 - k) * (1 - k);
          const rad = 0.45 + (s.maxRadius - 0.45) * eased;
          s.mesh.scale.set(rad, 1, rad);
          s.mat.opacity = (1 - k) * 0.78;
        }
      };
      this.cleanupFns.push(() => {
        for (const s of shockwavePool) {
          scene.remove(s.mesh);
          s.mat.dispose();
        }
        shockwaveGeo.dispose();
      });

      const forceEndFlightInstant = (startCooldown = false) => {
        if (isNeo) {
          const wasFlying = neoFlying || ability.phase === 'active';
          neoFlying = false;
          neoWindupTimer = 0;
          ability.jetPitch = 0;
          ability.jetBank = 0;
          ability.jetSpeed = 0;
          player.g.rotation.order = 'XYZ';
          player.g.rotation.set(0, state.yaw, 0);
          player.setAirborneState?.({
            vy: state.vy,
            agl: 0,
            isFlying: false,
            windup: 0,
            pitchRad: 0,
            bankRad: 0,
            speedNorm: 0,
            time: sharedUniforms.time.value,
          });
          if (wasFlying) {
            ability.remainingSec = 0;
            if (startCooldown) {
              ability.phase = 'cooldown';
              ability.cooldownSec = charSpec.abilityCooldownSec;
            } else {
              ability.phase = 'ready';
              ability.cooldownSec = 0;
            }
          }
          return;
        }
        if (!isIronMan) return;
        const wasAir = ability.phase === 'active' || ability.phase === 'landing' || ability.transformMix > 0.001;
        ability.transformMix = 0;
        ability.gearMix = 1;
        ability.jetPitch = 0;
        ability.jetBank = 0;
        ability.jetSpeed = 0;
        ability.afterburner = 0;
        player.g.rotation.order = 'XYZ';
        player.g.rotation.set(0, state.yaw, 0);
        player.setFlightState?.(0, 0, 0, 0, 0, sharedUniforms.time.value);
        if (wasAir) {
          ability.remainingSec = 0;
          if (startCooldown) {
            ability.phase = 'cooldown';
            ability.cooldownSec = charSpec.abilityCooldownSec;
          } else {
            ability.phase = 'ready';
            ability.cooldownSec = 0;
          }
          if (!state.veh && !isIronMan) {
            weaponPack.setActive(combat.activeWeapon);
          }
        }
      };

      // Lightweight 1-draw-call 3D Noir Rain (THREE.LineSegments wrapped around camera)
      const rainCount = isSoftwareGl ? 180 : isMobile ? 320 : 680;
      const rainPositions = new Float32Array(rainCount * 6);
      const rainOffsets = new Float32Array(rainCount * 4); // x, y, z local + speed
      const rainRadius = 28;
      const rainHeight = 20;
      for (let i = 0; i < rainCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rainRadius;
        rainOffsets[i * 4] = Math.cos(a) * r;
        rainOffsets[i * 4 + 1] = Math.random() * rainHeight;
        rainOffsets[i * 4 + 2] = Math.sin(a) * r;
        rainOffsets[i * 4 + 3] = 17 + Math.random() * 8;
      }
      const rainGeo = new THREE.BufferGeometry();
      const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3);
      rainPosAttr.setUsage(THREE.DynamicDrawUsage);
      rainGeo.setAttribute('position', rainPosAttr);
      const rainMat = new THREE.LineBasicMaterial({
        color: 0xb7c6d4,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const rainLines = new THREE.LineSegments(rainGeo, rainMat);
      rainLines.frustumCulled = false;
      rainLines.userData.gtaoIgnore = true;
      rainLines.visible = false;
      scene.add(rainLines);
      let activeRainIntensity = 0;
      const stepRain = (dt: number) => {
        if (activeRainIntensity <= 0.02) {
          rainLines.visible = false;
          return;
        }
        rainLines.visible = true;
        rainMat.opacity = 0.14 + activeRainIntensity * 0.24;
        const cx = camera.position.x;
        const cy = camera.position.y;
        const cz = camera.position.z;
        const windX = 1.9;
        const windZ = 0.85;
        const dropLen = 0.58 + activeRainIntensity * 0.38;
        const activeCount = Math.max(40, Math.floor(rainCount * Math.min(1, activeRainIntensity * 1.15)));
        rainGeo.setDrawRange(0, activeCount * 2);
        for (let i = 0; i < activeCount; i++) {
          const oi = i * 4;
          const spd = rainOffsets[oi + 3];
          let lx = rainOffsets[oi] + windX * dt;
          let ly = rainOffsets[oi + 1] - spd * dt;
          let lz = rainOffsets[oi + 2] + windZ * dt;
          if (ly < -4) {
            ly += rainHeight;
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * rainRadius;
            lx = Math.cos(a) * r;
            lz = Math.sin(a) * r;
          }
          rainOffsets[oi] = lx;
          rainOffsets[oi + 1] = ly;
          rainOffsets[oi + 2] = lz;
          const wx = cx + lx;
          const wy = cy - 6 + ly;
          const wz = cz + lz;
          const pi = i * 6;
          rainPositions[pi] = wx;
          rainPositions[pi + 1] = wy;
          rainPositions[pi + 2] = wz;
          rainPositions[pi + 3] = wx - windX * 0.042;
          rainPositions[pi + 4] = wy + dropLen;
          rainPositions[pi + 5] = wz - windZ * 0.042;
        }
        rainPosAttr.needsUpdate = true;
      };
      this.cleanupFns.push(() => {
        scene.remove(rainLines);
        rainGeo.dispose();
        rainMat.dispose();
      });

      // Reusable 3D pool of rocket projectiles for AH-1Z Super Cobra (zero per-frame allocations)
      const HELI_POOL_MISSILES = 8;
      interface ActiveMissile {
        active: boolean;
        mesh: THREE.Group;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        life: number;
        smokeT: number;
      }
      const missileBodyGeo = new THREE.CylinderGeometry(0.068, 0.068, 1.38, 8);
      missileBodyGeo.rotateX(Math.PI / 2);
      const missileNoseGeo = new THREE.ConeGeometry(0.068, 0.28, 8);
      missileNoseGeo.rotateX(Math.PI / 2);
      const missileFinGeo = new THREE.BoxGeometry(0.28, 0.014, 0.22);
      const missileFlameGeo = new THREE.ConeGeometry(0.095, 0.65, 8);
      missileFlameGeo.rotateX(-Math.PI / 2);
      const missileBodyMat = new THREE.MeshStandardMaterial({ color: '#cfd5dc', roughness: 0.35, metalness: 0.45 });
      const missileDarkMat = new THREE.MeshStandardMaterial({ color: '#1c2026', roughness: 0.42, metalness: 0.72 });
      const missileFlameMat = new THREE.MeshBasicMaterial({
        color: '#ff9d3b',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const missilePool: ActiveMissile[] = [];
      for (let i = 0; i < HELI_POOL_MISSILES; i++) {
        const mg = new THREE.Group();
        mg.visible = false;
        mg.userData.gtaoIgnore = true;
        mg.add(new THREE.Mesh(missileBodyGeo, missileBodyMat));
        const nose = new THREE.Mesh(missileNoseGeo, missileDarkMat);
        nose.position.z = 0.83;
        mg.add(nose);
        const finH = new THREE.Mesh(missileFinGeo, missileDarkMat);
        finH.position.z = -0.54;
        mg.add(finH);
        const finV = new THREE.Mesh(missileFinGeo, missileDarkMat);
        finV.rotation.z = Math.PI / 2;
        finV.position.z = -0.54;
        mg.add(finV);
        const flame = new THREE.Mesh(missileFlameGeo, missileFlameMat);
        flame.position.z = -1.0;
        mg.add(flame);
        scene.add(mg);
        missilePool.push({ active: false, mesh: mg, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, smokeT: 0 });
      }
      const _jetMuzzleVec = new THREE.Vector3();
      const _jetPylonVec = new THREE.Vector3();
      const _jetAimDir = new THREE.Vector3();
      const _jetTargetVec = new THREE.Vector3();
      const _missileLookVec = new THREE.Vector3();
      this.cleanupFns.push(() => {
        for (const m of missilePool) scene.remove(m.mesh);
        missileBodyGeo.dispose();
        missileNoseGeo.dispose();
        missileFinGeo.dispose();
        missileFlameGeo.dispose();
        missileBodyMat.dispose();
        missileDarkMat.dispose();
        missileFlameMat.dispose();
      });

      const weaponFx = new WeaponFxPool();
      scene.add(weaponFx.group);

      const wantedSystem = new WantedSystem({
        onLevelChange: (newLevel, prevLevel, reason) => {
          ambientAudio.playWantedChange(newLevel, newLevel > prevLevel);
          if (newLevel > prevLevel) {
            this.callbacks.onToast(`NAKAZ · ${newLevel}★`, reason);
            multiplayer.sendEvent('wanted', state.px, state.py, state.pz, newLevel);
          } else if (newLevel === 0) {
            this.callbacks.onToast('ZGUBIONY ŚLAD', 'Patrole odpuściły. Na razie jesteś czysty.');
          }
          combat.hudDirty = true;
        },
      });

      const cityAi = new ChelmekCityAi({
        citizenCount: isSoftwareGl
          ? CITY_AI_CONFIG.softwareGlCitizens
          : isMobile
            ? CITY_AI_CONFIG.mobileCitizens
            : CITY_AI_CONFIG.desktopCitizens,
        trafficCount: isSoftwareGl
          ? CITY_AI_CONFIG.softwareGlTraffic
          : isMobile
            ? CITY_AI_CONFIG.mobileTraffic
            : CITY_AI_CONFIG.desktopTraffic,
        isMobile,
        isSoftwareGl,
        net,
        terrain,
        textures: entityTex,
        envFx,
        groundAt,
        resolveWorldCollision,
        pushOutBuf,
        onCrimeEvent: (type, cx, cz) => {
          wantedSystem.reportCrime(type, cx, cz);
          combat.hudDirty = true;
        },
      });
      scene.add(cityAi.group);

      const policeManager = new PoliceManager({
        isMobile,
        isSoftwareGl,
        net,
        terrain,
        textures: entityTex,
        envFx,
        groundAt,
        resolveWorldCollision,
        pushOutBuf,
        callbacks: {
          onPlayerDamaged: (amount, _source, dirX, dirZ) => {
            if (!state.started) return;
            const wwAuraArmor = isWonderWoman && ability.phase === 'active' ? 0.52 : 1;
            const airArmor = isAnyFlight() ? 0.55 : 1;
            const scaledAmt = amount * charSpec.passiveArmorMult * wwAuraArmor * airArmor;
            state.playerHp = Math.max(0, state.playerHp - scaledAmt);
            state.hpRegenDelay = 5.5;
            state.impactT = Math.max(state.impactT, 0.16);
            if (!state.veh && !isAnyFlight()) {
              resolveWorldCollision(state.px + dirX * 0.35, state.pz + dirZ * 0.35, 0.35);
              state.px = pushOutBuf[0];
              state.pz = pushOutBuf[1];
            }
            if (state.playerHp <= 0) {
              forceEndFlightInstant(false);
              state.playerHp = playerMaxHp;
              state.bustedBannerT = 2.4;
              state.veh = null;
              state.speed = 0;
              player.g.visible = true;
              weaponPack.setActive(isIronMan ? null : combat.activeWeapon);
              state.px = spawnX - rightX * 2.2;
              state.pz = spawnZ - rightZ * 2.2;
              state.py = groundAt(state.px, state.pz, 1e9);
              wantedSystem.recordBust();
              this.callbacks.onToast('ZATRZYMANY', 'Komenda spisała akta. Wracasz na mokry asfalt.');
            }
            combat.hudDirty = true;
          },
          onPoliceShotFx: (ox, oy, oz, tx, ty, tz) => {
            weaponFx.spawnTracer(ox, oy, oz, tx, ty, tz, true);
            ambientAudio.playShot(0, ox, oy, oz);
          },
          onUnitDestroyed: (kind, ux, uz) => {
            wantedSystem.reportCrime(kind === 'car' ? 'destroy_police_unit' : 'attack_police', ux, uz);
            combat.hudDirty = true;
          },
        },
      });
      scene.add(policeManager.group);
      this.cleanupFns.push(() => policeManager.dispose());

      const multiplayer = new ChelmekMultiplayer({
        textures: entityTex,
        isSoftwareGl,
        authToken: this.options.authToken,
        accountNick: this.options.accountNick,
        deferConnect: true,
        onPeerToast: (title, body) => {
          if (state.started) this.callbacks.onToast(title, body);
        },
        onAuthError: (msg) => {
          this.callbacks.onAuthError?.(msg);
        },
        onRemoteEvent: (evt) => {
          if (evt.kind === 'explosion') {
            weaponFx.spawnExplosion(evt.x, evt.y, evt.z);
          }
        },
      });
      scene.add(multiplayer.group);
      this.mpSetNickFn = (nick) => {
        multiplayer.setNick(nick);
        combat.hudDirty = true;
      };
      this.mpSetRoomFn = (room) => {
        multiplayer.setRoom(room);
        combat.hudDirty = true;
      };
      this.cleanupFns.push(() => multiplayer.dispose());

      const combat = {
        activeWeapon: 0 as WeaponId,
        fsmState: 'idle' as WeaponFsmState,
        ammo: WEAPON_SPECS.map((w) => w.magSize),
        maxAmmo: WEAPON_SPECS.map((w) => w.magSize),
        cooldown: 0,
        equipTimer: 0,
        boltTimer: 0,
        reloading: false,
        reloadElapsed: 0,
        recoil: 0,
        spreadBloom: 0,
        hitMarker: 0,
        aimTimer: 0,
        aimMix: 0,
        aiming: false,
        bipodDeployed: false,
        scopeZoom: 0 as 0 | 4 | 8,
        breathHold: false,
        breathStamina: 1,
        semiConsumed: false,
        hudDirty: false,
      };
      weaponPack.setActive(isIronMan ? null : 0);

      const vehicles: SimVehicle[] = [];
      const stepVehicleSuspension = (v: SimVehicle, dt: number, snap = false) => {
        if (v.kind === 2) {
          if (snap) {
            v.y = groundAt(v.x, v.z, 1e9);
            v.pitch = 0;
            v.roll = 0;
          }
          return;
        }
        const isBike = v.kind === 1;
        const halfLen = isBike ? 0.55 : 1.4;
        const halfWid = isBike ? 0 : 0.85;
        const fx = Math.sin(v.h);
        const fz = Math.cos(v.h);
        const rx = fz;
        const rz = -fx;

        const yc = groundAt(v.x, v.z, v.y + 1);
        const yf = groundAt(v.x + fx * halfLen, v.z + fz * halfLen, v.y + 1);
        const yb = groundAt(v.x - fx * halfLen, v.z - fz * halfLen, v.y + 1);
        const yr = halfWid ? groundAt(v.x + rx * halfWid, v.z + rz * halfWid, v.y + 1) : yc;
        const yl = halfWid ? groundAt(v.x - rx * halfWid, v.z - rz * halfWid, v.y + 1) : yc;
        const avgY = halfWid ? (yf + yb + yr + yl) / 4 : (yf + yb) / 2;
        const lerpK = snap ? 1 : 1 - Math.exp(-13 * dt);
        v.y += (avgY - v.y) * lerpK;

        const targetPitch = -Math.atan2(yf - yb, 2 * halfLen);
        const terrainRoll = halfWid ? Math.atan2(yr - yl, 2 * halfWid) : 0;
        const targetRoll = isBike
          ? v.steer * Math.min(0.5, Math.abs(v.v) * 0.045)
          : terrainRoll - v.steer * Math.min(0.18, Math.abs(v.v) * 0.012);

        v.pitch += (targetPitch - v.pitch) * lerpK;
        v.roll += (targetRoll - v.roll) * lerpK;
        v.wheelSpin += (v.v * dt) / v.wr;
      };

      const applyVehicleVisual = (
        v: SimVehicle,
        rx: number,
        ry: number,
        rz: number,
        rh: number,
        rPitch: number,
        rRoll: number,
        rSteer: number,
        rWheelSpin: number,
      ) => {
        const isBike = v.kind === 1;
        v.mesh.position.set(rx, ry, rz);
        if (v.mesh.rotation.order !== 'YXZ') v.mesh.rotation.order = 'YXZ';
        v.mesh.rotation.set(rPitch, rh, rRoll);

        if (v.kind === 2) return;
        for (let i = 0; i < v.wheels.length; i++) {
          v.wheels[i].rotation.x = rWheelSpin;
          if (!isBike && i < 2) {
            v.wheels[i].rotation.y = -rSteer * 0.42;
          }
        }
        if (v.frontForkPivot) {
          v.frontForkPivot.rotation.y = -rSteer * 0.42;
        }
      };

      const syncVehicleTransform = (v: SimVehicle, dt: number) => {
        stepVehicleSuspension(v, dt, dt >= 0.5);
        applyVehicleVisual(v, v.x, v.y, v.z, v.h, v.pitch, v.roll, v.steer, v.wheelSpin);
      };

      const spawnVehicle = (
        mesh: THREE.Group,
        kind: 0 | 1 | 2,
        x: number,
        z: number,
        yaw: number,
        maxSpeed: number,
        acc: number,
        name: string,
        owned = false,
        isPoliceVeh = false,
      ) => {
        mesh.rotation.order = 'YXZ';
        const veh: SimVehicle = {
          mesh,
          kind,
          x,
          z,
          y: groundAt(x, z, 1e9),
          h: yaw,
          pitch: 0,
          roll: 0,
          wheelSpin: 0,
          v: 0,
          vy: 0,
          max: maxSpeed,
          acc,
          name,
          wheels: (mesh.userData.wheels as THREE.Object3D[]) || [],
          frontForkPivot: mesh.userData.frontForkPivot as THREE.Group | undefined,
          heliRig: mesh.userData.helicopterRig as HelicopterRigHandle | undefined,
          rotorRpm: 0,
          searchlightOn: false,
          steer: 0,
          wr: (mesh.userData.wr as number) || 0.36,
          wb: (mesh.userData.wb as number) || 2.6,
          skidLx: null,
          skidLz: null,
          skidRx: null,
          skidRz: null,
          smokeT: 0,
          dustT: 0,
          owned,
          isPoliceVeh,
        };
        scene.add(mesh);
        vehicles.push(veh);
        syncVehicleTransform(veh, 1);
        return veh;
      };

      const starterSpec = getVehicleSlotsByRoles(['starter', 'sport', 'civilian'])[0];
      spawnVehicle(
        createChelmekCar(
          starterSpec?.defaultColor || '#2b323c',
          '#101318',
          starterSpec?.style || 'sport',
          false,
          entityTex,
          isSoftwareGl,
          starterSpec?.id,
        ),
        0,
        spawnX + rightX * 1.4,
        spawnZ + rightZ * 1.4,
        spawnYaw,
        starterSpec?.maxSpeed ?? 34,
        starterSpec?.acc ?? 9,
        starterSpec?.displayName || 'Auto Startowe',
        true,
        false,
      );
      spawnVehicle(createChelmekBike('#1f6f4a', entityTex), 1, spawnX + rightX * 3.8 + fwdX * 3, spawnZ + rightZ * 3.8 + fwdZ * 3, spawnYaw, 8.5, 5, 'Rower', true, false);

      // Street showcase slots populated dynamically from priority/fast-loading vehicles with varied automotive colors
      const fastShowcaseIds = new Set([
        '2013_mercedes-benz_c63_amg',
        '2008_volkswagen_scirocco_20_tsi',
        '2009_dodge_challenger_srt',
        '2010_ford_explorer',
      ]);
      const uploadedStreetCars = getVehicleSlotsByRoles(['civilian', 'sport', 'suv', 'van', 'starter']).filter(
        (s) => s.id !== starterSpec?.id,
      );
      const preferredStreetCars = uploadedStreetCars.filter((s) => fastShowcaseIds.has(s.id));
      const showcasePool = preferredStreetCars.length >= 2 ? preferredStreetCars : uploadedStreetCars;
      const showcaseFleet: Array<{
        color: string;
        trim: string;
        style: CarStyle;
        modelId?: VehicleModelId;
        name: string;
        maxV: number;
        acc: number;
        isPol?: boolean;
        alongOffset: number;
      }> =
        showcasePool.length > 0
          ? showcasePool.slice(0, 3).map((slot, idx) => ({
              color: idx % 3 === 0 ? slot.defaultColor : AUTOMOTIVE_PAINT_PALETTE[(idx * 5 + 1) % AUTOMOTIVE_PAINT_PALETTE.length],
              trim: '#14181f',
              style: slot.style,
              modelId: slot.id,
              name: slot.displayName,
              maxV: slot.maxSpeed,
              acc: slot.acc,
              alongOffset: 7.4 + idx * 7.0,
            }))
          : [
              { color: '#2b323c', trim: '#14181f', style: 'sport', name: 'Coupe', maxV: 34, acc: 9, alongOffset: 7.4 },
              { color: '#5c6672', trim: '#12151b', style: 'hatch', name: 'Auto Miejskie', maxV: 30, acc: 8.0, alongOffset: 14.2 },
            ];

      const policeShowSpec = getVehicleSlotsByRoles(['police'])[0];
      showcaseFleet.push({
        color: policeShowSpec?.defaultColor || '#f3ead7',
        trim: '#154784',
        style: policeShowSpec?.style || 'suv',
        modelId: policeShowSpec?.id,
        name: policeShowSpec?.displayName || 'Radiowóz',
        maxV: policeShowSpec?.maxSpeed ?? 32,
        acc: policeShowSpec?.acc ?? 8.5,
        isPol: true,
        alongOffset: -10.5,
      });
      showcaseFleet.forEach((item) => {
        const isPol = Boolean(item.isPol);
        spawnVehicle(
          createChelmekCar(item.color, item.trim, item.style, isPol, entityTex, isSoftwareGl, item.modelId),
          0,
          spawnX + rightX * 1.4 + fwdX * item.alongOffset,
          spawnZ + rightZ * 1.4 + fwdZ * item.alongOffset,
          spawnYaw,
          item.maxV,
          item.acc,
          item.name,
          !isPol,
          isPol,
        );
      });

      const allCarSlotsRaw = getVehicleSlotsByRoles(['civilian', 'sport', 'suv', 'van', 'starter']);
      const lightParkIds = new Set([
        '2016_bmw_m3_f80',
        '2013_mercedes-benz_c63_amg',
        '2008_volkswagen_scirocco_20_tsi',
        '2009_dodge_challenger_srt',
        '2008_volvo_c30',
        '2004_mazda_rx-8',
        '2003_bmw_m3_e46',
      ]);
      const allCarSlots =
        isMobile || isSoftwareGl || activeProfileId === 'low'
          ? allCarSlotsRaw.filter((s) => lightParkIds.has(s.id))
          : allCarSlotsRaw;
      const effectiveCarSlots = allCarSlots.length > 0 ? allCarSlots : allCarSlotsRaw;
      const shuffledParkSlots = effectiveCarSlots.map((s) => ({
        style: s.style as CarStyle,
        modelId: s.id as VehicleModelId,
        name: s.displayName,
        maxV: s.maxSpeed,
        acc: s.acc,
        color: s.defaultColor,
      }));
      for (let k = shuffledParkSlots.length - 1; k > 0; k--) {
        const swap = Math.floor(hashNoise(k, 89) * (k + 1));
        const tmp = shuffledParkSlots[k];
        shuffledParkSlots[k] = shuffledParkSlots[swap];
        shuffledParkSlots[swap] = tmp;
      }
      const parkSlots: Array<{ style: CarStyle; modelId?: VehicleModelId; name: string; maxV?: number; acc?: number; color?: string }> =
        shuffledParkSlots.length > 0
          ? shuffledParkSlots
          : [
              { style: 'hatch', name: 'Auto z parkingu' },
              { style: 'sport', name: 'Coupe z parkingu' },
              { style: 'suv', name: 'SUV z parkingu' },
              { style: 'van', name: 'Van z parkingu' },
            ];
      const maxParkingVehicles = isMobile || isSoftwareGl ? 8 : 14;
      world.areas
        .filter((a) => a.k === 'parking')
        .map((a) => polyCentroid(a.p))
        .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))
        .slice(0, maxParkingVehicles)
        .forEach((c, idx) => {
          if (Math.hypot(c[0] - spawnX, c[1] - spawnZ) < 12) return;
          const slot = parkSlots[idx % parkSlots.length];
          const color = AUTOMOTIVE_PAINT_PALETTE[(idx * 7 + 3) % AUTOMOTIVE_PAINT_PALETTE.length];
          spawnVehicle(
            createChelmekCar(color, '#0e1116', slot.style, false, entityTex, isSoftwareGl, slot.modelId),
            0,
            c[0],
            c[1],
            hashNoise(idx, 5) * 6.28,
            slot.maxV ?? 30,
            slot.acc ?? 7.5,
            slot.name,
            false,
            false,
          );
        });

      const gorzowSlot = allCarSlots[0];
      const bobrekSlot = allCarSlots[1] ?? allCarSlots[0];
      spawnVehicle(
        createChelmekCar(gorzowSlot?.defaultColor || '#2563eb', '#0f172a', gorzowSlot?.style || 'suv', false, entityTex, isSoftwareGl, gorzowSlot?.id),
        0,
        -1472,
        2255,
        0.2,
        gorzowSlot?.maxSpeed ?? 31,
        gorzowSlot?.acc ?? 8,
        gorzowSlot?.displayName || 'Gorzów SUV',
        false,
        false,
      );
      spawnVehicle(createChelmekBike('#eab308', entityTex), 1, -1478, 2262, 0.5, 9, 5.5, 'Rower Gorzów', true, false);
      spawnVehicle(
        createChelmekCar(bobrekSlot?.defaultColor || '#6c222e', '#0f172a', bobrekSlot?.style || 'sport', false, entityTex, isSoftwareGl, bobrekSlot?.id),
        0,
        -285,
        3775,
        1.1,
        bobrekSlot?.maxSpeed ?? 34,
        bobrekSlot?.acc ?? 9,
        bobrekSlot?.displayName || 'Auto Bobrek',
        false,
        false,
      );
      const bobrekVanSlot = allCarSlots[allCarSlots.length - 1] ?? allCarSlots[0];
      spawnVehicle(
        createChelmekCar(bobrekVanSlot?.defaultColor || '#15803d', '#0f172a', bobrekVanSlot?.style || 'suv', false, entityTex, isSoftwareGl, bobrekVanSlot?.id),
        0,
        245,
        3415,
        -0.5,
        bobrekVanSlot?.maxSpeed ?? 30,
        bobrekVanSlot?.acc ?? 7.5,
        bobrekVanSlot?.displayName || 'Auto Park Bobrek',
        false,
        false,
      );
      spawnVehicle(createChelmekBike('#dc2626', entityTex), 1, -1038, 52, -0.8, 9, 5.5, 'Rower Górski Skała', true, false);

      const helicopters: SimVehicle[] = [];
      const polyAreaAbs = (p: number[]): number => {
        let sum = 0;
        const n = p.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          sum += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
        }
        return Math.abs(sum) * 0.5;
      };
      const isClearHeliPad = (x: number, z: number, clearR = 4.6): boolean => {
        if (x < WORLD_BOUNDS.x0 + 40 || x > WORLD_BOUNDS.x1 - 40 || z < WORLD_BOUNDS.z0 + 40 || z > WORLD_BOUNDS.z1 - 40) {
          return false;
        }
        const surf = terrain.surf(x, z);
        if (surf === Surf.WATER || surf === Surf.BUILDING) return false;
        if (bldGrid.push(x, z, clearR, pushOutBuf)) return false;
        if (veg.push(x, z, clearR * 0.72, pushOutBuf)) return false;
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (Math.hypot(v.x - x, v.z - z) < 6.8) return false;
        }
        return true;
      };
      const heliPadGeos: THREE.BufferGeometry[] = [];
      const heliPadMats: THREE.Material[] = [];
      const addHelipadDecal = (x: number, z: number, yaw: number) => {
        const y = groundAt(x, z, 1e9) + 0.045;
        const padGroup = new THREE.Group();
        padGroup.position.set(x, y, z);
        padGroup.rotation.y = yaw;
        const markMat = new THREE.MeshStandardMaterial({
          color: 0xe6b83a,
          roughness: 0.78,
          metalness: 0.05,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const ringGeo = new THREE.RingGeometry(3.45, 3.85, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const hSideGeo = new THREE.PlaneGeometry(0.45, 2.75);
        hSideGeo.rotateX(-Math.PI / 2);
        const hCrossGeo = new THREE.PlaneGeometry(1.55, 0.45);
        hCrossGeo.rotateX(-Math.PI / 2);
        heliPadGeos.push(ringGeo, hSideGeo, hCrossGeo);
        heliPadMats.push(markMat);
        padGroup.add(new THREE.Mesh(ringGeo, markMat));
        const hl = new THREE.Mesh(hSideGeo, markMat);
        hl.position.x = -0.82;
        padGroup.add(hl);
        const hr = new THREE.Mesh(hSideGeo, markMat);
        hr.position.x = 0.82;
        padGroup.add(hr);
        padGroup.add(new THREE.Mesh(hCrossGeo, markMat));
        scene.add(padGroup);
      };
      this.cleanupFns.push(() => {
        for (const g of heliPadGeos) g.dispose();
        for (const m of heliPadMats) m.dispose();
      });

      const parkingAreas = world.areas
        .filter((a) => a.k === 'parking' && a.p.length >= 6)
        .map((a) => {
          const c = polyCentroid(a.p);
          return { x: c[0], z: c[1], area: polyAreaAbs(a.p), distToSpawn: Math.hypot(c[0] - spawnX, c[1] - spawnZ) };
        });

      // 1. Default Starting Parking Pad near player spawn
      let startHeliPos: [number, number] | null = null;
      const nearbyParking = parkingAreas
        .filter((p) => p.distToSpawn <= 85)
        .sort((a, b) => a.distToSpawn - b.distToSpawn);
      const padOffsets: ReadonlyArray<[number, number]> = [
        [0, 0],
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
        [6, 6],
        [-6, -6],
      ];
      for (const p of nearbyParking) {
        for (const [ox, oz] of padOffsets) {
          if (isClearHeliPad(p.x + ox, p.z + oz, 4.5)) {
            startHeliPos = [p.x + ox, p.z + oz];
            break;
          }
        }
        if (startHeliPos) break;
      }
      if (!startHeliPos) {
        // Guaranteed clear starter parking apron right beside spawn road
        for (let r = 10; r <= 34 && !startHeliPos; r += 3) {
          for (let a = 0; a < 16; a++) {
            const ang = (a / 16) * Math.PI * 2 + spawnYaw;
            const cx = spawnX + Math.cos(ang) * r;
            const cz = spawnZ + Math.sin(ang) * r;
            if (isClearHeliPad(cx, cz, 4.5)) {
              startHeliPos = [cx, cz];
              break;
            }
          }
        }
      }
      if (!startHeliPos) {
        startHeliPos = [spawnX - rightX * 11, spawnZ - rightZ * 11];
      }
      const heliSlots = getVehicleSlotsByRoles(['helicopter']);
      const heliSlot = getVehicleSlotSpec('ah1z-super-cobra') ?? heliSlots[0];
      const jetSlot = getVehicleSlotSpec('boeing-fa-18ef-super-hornet') ?? heliSlot;
      const heliName = heliSlot?.displayName || 'AH-1Z Śmigłowiec';
      const jetName = jetSlot?.displayName || heliName;
      addHelipadDecal(startHeliPos[0], startHeliPos[1], spawnYaw);
      helicopters.push(
        spawnVehicle(
          createChelmekHelicopter(heliSlot?.defaultColor || '#394048', entityTex, isSoftwareGl, heliSlot?.id),
          2,
          startHeliPos[0],
          startHeliPos[1],
          spawnYaw,
          heliSlot?.maxSpeed ?? 64,
          heliSlot?.acc ?? 18,
          heliName,
          true,
          false,
        ),
      );

      // 2. Largest City Parking / Helipad
      let cityHeliPos: [number, number] | null = null;
      const largestParking = parkingAreas
        .filter((p) => Math.hypot(p.x - startHeliPos![0], p.z - startHeliPos![1]) >= 65)
        .sort((a, b) => b.area - a.area);
      for (const p of largestParking) {
        for (const [ox, oz] of padOffsets) {
          if (isClearHeliPad(p.x + ox, p.z + oz, 4.8)) {
            cityHeliPos = [p.x + ox, p.z + oz];
            break;
          }
        }
        if (cityHeliPos) break;
      }
      if (cityHeliPos) {
        addHelipadDecal(cityHeliPos[0], cityHeliPos[1], 0.4);
        helicopters.push(
          spawnVehicle(
            createChelmekHelicopter(jetSlot?.defaultColor || '#2e3633', entityTex, isSoftwareGl, jetSlot?.id),
            2,
            cityHeliPos[0],
            cityHeliPos[1],
            0.4,
            jetSlot?.maxSpeed ?? 64,
            jetSlot?.acc ?? 18,
            jetName,
            true,
            false,
          ),
        );
      }

      // Extra sport car slot parked cleanly on the starting parking lot next to player spawn
      const sportParkSlot =
        getVehicleSlotsByRoles(['sport', 'starter', 'civilian']).find((s) => s.id !== starterSpec?.id) ?? starterSpec;
      let startTouringPos: [number, number] | null = null;
      const carPadOffsets: ReadonlyArray<[number, number]> = [
        [7.2, 0],
        [-7.2, 0],
        [0, 7.2],
        [0, -7.2],
        [7.2, 7.2],
        [-7.2, -7.2],
        [10.5, 0],
        [-10.5, 0],
      ];
      for (const p of nearbyParking) {
        for (const [ox, oz] of carPadOffsets) {
          if (isClearHeliPad(p.x + ox, p.z + oz, 3.0)) {
            startTouringPos = [p.x + ox, p.z + oz];
            break;
          }
        }
        if (startTouringPos) break;
      }
      if (!startTouringPos) {
        for (let r = 8; r <= 36 && !startTouringPos; r += 3) {
          for (let a = 0; a < 16; a++) {
            const ang = (a / 16) * Math.PI * 2 + spawnYaw + 0.35;
            const cx = spawnX + Math.cos(ang) * r;
            const cz = spawnZ + Math.sin(ang) * r;
            if (isClearHeliPad(cx, cz, 3.0)) {
              startTouringPos = [cx, cz];
              break;
            }
          }
        }
      }
      if (!startTouringPos) {
        startTouringPos = [spawnX - rightX * 5.6, spawnZ - rightZ * 5.6];
      }
      spawnVehicle(
        createChelmekCar(
          sportParkSlot?.defaultColor || '#dc2626',
          '#111419',
          sportParkSlot?.style || 'sport',
          false,
          entityTex,
          isSoftwareGl,
          sportParkSlot?.id,
        ),
        0,
        startTouringPos[0],
        startTouringPos[1],
        spawnYaw,
        sportParkSlot?.maxSpeed ?? 36,
        sportParkSlot?.acc ?? 10.5,
        sportParkSlot?.displayName || 'Auto Parkingowe',
        true,
        false,
      );

      state.py = groundAt(state.px, state.pz, 1e9);
      const tower = props.tower;

      let postPipeline: ChelmekPostPipeline | null = null;
      const applyLightingPreset = (idx: number, silent: boolean) => {
        state.time = idx;
        const p = LIGHTING_PRESETS[idx % LIGHTING_PRESETS.length];
        const setSpherical = (elDeg: number, azDeg: number, vec: THREE.Vector3) => {
          const el = (elDeg * Math.PI) / 180;
          const az = (azDeg * Math.PI) / 180;
          vec.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
        };
        setSpherical(p.el, p.az, skySunPos);
        if (p.night === 1) setSpherical(38, 200, sunDir);
        else sunDir.copy(skySunPos);

        sharedUniforms.sunDir.value.copy(sunDir);
        const skyParams =
          p.night >= 0.85
            ? {
                // Ciepła noc (crisp deep-cobalt evening with warm streetlamps)
                turbidity: 1.6,
                rayleigh: 0.58,
                mie: 0.001,
                mieG: 0.42,
                cloudCov: 0.12,
                cloudDen: 0.2,
                softSun: 0.0,
                softSunCol: 0x92b4eb,
                hemiSky: 0x4b74b5,
                hemiGnd: 0x243248,
                veilTop: 0x12264a,
                veilHoriz: 0x284674,
                veilOp: 0.28,
                envGnd: 0x1a2638,
                shadowInt: 0.62,
                fogMult: 0.92,
              }
            : p.night >= 0.42
              ? {
                  // Złota godzina: iconic overcast-golden documentary Polish afternoon (reference screenshot)
                  turbidity: 4.2,
                  rayleigh: 1.15,
                  mie: 0.0012,
                  mieG: 0.42,
                  cloudCov: 0.38,
                  cloudDen: 0.36,
                  softSun: 0.14,
                  softSunCol: 0xefe3d0,
                  hemiSky: 0xc9cdd0,
                  hemiGnd: 0x454932,
                  veilTop: 0x99a3ae,
                  veilHoriz: 0xe3dcd2,
                  veilOp: 0.48,
                  envGnd: 0x3b402a,
                  shadowInt: 0.74,
                  fogMult: 0.66,
                }
              : p.night >= 0.15
                ? {
                    // Letnie chmury: cool moody overcast Polish afternoon, sun disc hidden
                    turbidity: 3.8,
                    rayleigh: 0.92,
                    mie: 0.0009,
                    mieG: 0.32,
                    cloudCov: 0.44,
                    cloudDen: 0.38,
                    softSun: 0.0,
                    softSunCol: 0xe4e8ec,
                    hemiSky: 0xbcc5ce,
                    hemiGnd: 0x414a34,
                    veilTop: 0x9aa4ae,
                    veilHoriz: 0xd1d6da,
                    veilOp: 0.56,
                    envGnd: 0x38422c,
                    shadowInt: 0.66,
                    fogMult: 0.72,
                  }
                : {
                    // Słoneczny dzień: documentary soft-cloud natural Polish daylight (zero cyan glare)
                    turbidity: 3.1,
                    rayleigh: 1.18,
                    mie: 0.0008,
                    mieG: 0.38,
                    cloudCov: 0.34,
                    cloudDen: 0.34,
                    softSun: 0.08,
                    softSunCol: 0xf4eee4,
                    hemiSky: 0xc6ced6,
                    hemiGnd: 0x494f35,
                    veilTop: 0xb6c0ca,
                    veilHoriz: 0xe0e3e1,
                    veilOp: 0.44,
                    envGnd: 0x3d472c,
                    shadowInt: 0.72,
                    fogMult: 0.6,
                  };

        overcastVeilUniforms.uTopCol.value.setHex(skyParams.veilTop);
        overcastVeilUniforms.uHorizCol.value.setHex(skyParams.veilHoriz);
        overcastVeilUniforms.uOpacity.value = skyParams.veilOp;
        (envGround.material as THREE.MeshBasicMaterial).color.setHex(skyParams.envGnd);

        for (const skyObj of [mainSky, envSky]) {
          const u = skyObj.material.uniforms;
          u.sunPosition.value.copy(skySunPos);
          u.turbidity.value = skyParams.turbidity;
          u.rayleigh.value = skyParams.rayleigh;
          u.mieCoefficient.value = skyParams.mie;
          u.mieDirectionalG.value = skyParams.mieG;
          if (u.showSunDisc) u.showSunDisc.value = 0;
          if (u.cloudCoverage) u.cloudCoverage.value = skyParams.cloudCov;
          if (u.cloudDensity) u.cloudDensity.value = skyParams.cloudDen;
          if (u.uSoftSunStrength) {
            u.uSoftSunStrength.value = skyObj === mainSky ? skyParams.softSun : 0.0;
          }
          if (u.uSoftSunColor) {
            (u.uSoftSunColor.value as THREE.Color).setHex(skyParams.softSunCol);
          }
        }

        if (!glRes.context.isContextLost() && !contextLost && (!isSoftwareGl || !envTarget)) {
          try {
            const prevEnv = envTarget;
            envTarget = pmremGen.fromScene(envScene, 0.032, 0.1, 2000);
            scene.environment = envTarget.texture;
            prevEnv?.dispose();
          } catch {
            // Keep scene running without PMREM skybox if driver rejects cubemap render target
          }
        }
        scene.environmentIntensity = Math.min(1.85, Math.max(0.75, p.env * 1.28));

        csm.lightDirection.copy(sunDir).negate();
        for (let i = 0; i < csm.lights.length; i++) {
          const l = csm.lights[i];
          l.color.setHex(p.lc);
          l.intensity = p.li;
          l.shadow.intensity = skyParams.shadowInt;
        }
        hemiLight.color.setHex(skyParams.hemiSky);
        hemiLight.groundColor.setHex(skyParams.hemiGnd);
        hemiLight.intensity = p.he;
        renderer.toneMappingExposure = p.ex;
        const fogObj = scene.fog as THREE.FogExp2;
        fogObj.color.setHex(p.fog);
        fogObj.density = skyParams.fogMult / activePreset.far;
        sharedUniforms.night.value = p.night;
        props.setNight(p.lamp);
        envFx.setLight(p.cl);
        veg.setLight(p.lc, p.li, skyParams.hemiSky, skyParams.hemiGnd, p.night);
        veg.setFog(p.fog, fogObj.density);
        envFx.setPhotoLight(p.lc, p.li, skyParams.hemiSky, skyParams.hemiGnd, p.night);
        envFx.setFog(p.fog, fogObj.density);
        fauna.setLight(p.lc, p.li, skyParams.hemiSky, skyParams.hemiGnd, p.night);
        fauna.setFog(p.fog, fogObj.density);
        const dustAvg = Math.min(1, (p.cl[0] + p.cl[1] + p.cl[2]) / 6.3);
        dustUniforms.uTint.value.set(0.28 + 0.72 * dustAvg, 0.28 + 0.72 * dustAvg, 0.3 + 0.7 * dustAvg);
        activeRainIntensity = p.rain ?? 0;
        ambientAudio.setRainIntensity(activeRainIntensity);
        postPipeline?.setLightingPreset(p);

        if (!silent) this.callbacks.onToast(p.n, p.s);
      };

      await yieldFrame(0.91, 'Oświetlenie, niebo atmosferyczne i post-processing…');
      if (this.disposed) return;

      applyLightingPreset(2, true);

      const drawSize = new THREE.Vector2();
      renderer.getDrawingBufferSize(drawSize);
      try {
        postPipeline = new ChelmekPostPipeline(renderer, scene, camera, {
          tier: initPostCfg.tier,
          aoEnabled: initPostCfg.ao,
          smaaEnabled: initPostCfg.smaa,
          supportsHalfFloat: glRes.supportsHalfFloat,
          width: drawSize.x,
          height: drawSize.y,
        });
        postPipeline.setLightingPreset(LIGHTING_PRESETS[2]);
      } catch {
        postPipeline = new ChelmekPostPipeline(renderer, scene, camera, {
          tier: 'off',
          aoEnabled: false,
          smaaEnabled: false,
          supportsHalfFloat: false,
          width: drawSize.x,
          height: drawSize.y,
        });
      }

      const scopeCam = new THREE.PerspectiveCamera(12, 1, 0.4, quality.far + 400);
      const _pipDir = new THREE.Vector3();
      const _pipLook = new THREE.Vector3();

      const playerHeadlight = new THREE.SpotLight('#fff6df', 0, 75, Math.PI * 0.24, 0.55, 1.3);
      playerHeadlight.castShadow = false;
      const playerHeadlightTarget = new THREE.Object3D();
      scene.add(playerHeadlight, playerHeadlightTarget);
      playerHeadlight.target = playerHeadlightTarget;

      let userLookSensitivity = Math.max(
        0.5,
        Math.min(2.0, typeof this.options.lookSensitivity === 'number' ? this.options.lookSensitivity : 1.0),
      );
      this.setLookSensitivityFn = (sens: number) => {
        userLookSensitivity = Math.max(0.5, Math.min(2.0, Number.isFinite(sens) ? sens : 1.0));
      };
      let smoothSpeedFx = 0;
      const renderFrame = (frameDt: number) => {
        if (contextLost || this.disposed || glRes.context.isContextLost()) return;
        const speedNorm = isAnyFlight()
          ? Math.max(0, Math.min(1, (Math.abs(state.speed) - 14) / 28))
          : state.veh
            ? Math.max(0, Math.min(1, (Math.abs(state.speed) - 10) / 22))
            : isWonderWoman && wwSuperSprint
              ? Math.max(0.25, Math.min(1, (Math.abs(state.speed) - 6.5) / 11))
              : Math.max(0, Math.min(0.28, (Math.abs(state.speed) - 5.2) / 10));
        smoothSpeedFx += (speedNorm - smoothSpeedFx) * (1 - Math.exp(-8.5 * frameDt));
        const lowHpThresh = playerMaxHp * 0.4;
        const lowHpFx = state.playerHp < lowHpThresh ? Math.max(0, Math.min(1, (lowHpThresh - state.playerHp) / (playerMaxHp * 0.34))) : 0;
        postPipeline!.setDynamicFeedback(smoothSpeedFx, lowHpFx);
        postPipeline!.render(sharedUniforms.time.value);

        // Dual-Render PiP Optical Viewport for MSBS GROT 7.62N DMR (slot 5, 4x/8x)
        if (state.started && state.cam !== 3 && !state.veh && combat.activeWeapon === 5 && combat.scopeZoom > 0) {
          const sizeCss = isMobile ? 132 : 176;
          const rightCss = 16;
          const bottomCss = isMobile ? 196 : 112;
          const wCss = getW();
          const hCss = getH();
          const xCss = Math.max(8, wCss - rightCss - sizeCss);
          scopeCam.fov = combat.scopeZoom === 8 ? 6.2 : 12.5;
          scopeCam.aspect = 1;
          scopeCam.updateProjectionMatrix();
          scopeCam.position.copy(camera.position);
          camera.getWorldDirection(_pipDir);
          _pipLook.copy(scopeCam.position).addScaledVector(_pipDir, 50);
          scopeCam.lookAt(_pipLook);
          const prevAutoClear = renderer.autoClear;
          renderer.autoClear = false;
          renderer.setScissorTest(true);
          renderer.setViewport(xCss, bottomCss, sizeCss, sizeCss);
          renderer.setScissor(xCss, bottomCss, sizeCss, sizeCss);
          renderer.clearDepth();
          renderer.render(scene, scopeCam);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, wCss, hCss);
          renderer.autoClear = prevAutoClear;
        }
      };

      const afterDraw = (nextTick: () => void) => {
        if (this.disposed) return;
        if (!isSoftwareGl) {
          this.rafId = requestAnimationFrame(nextTick);
          return;
        }
        try {
          const gl = renderer.getContext();
          if ('fenceSync' in gl) {
            const gl2 = gl as WebGL2RenderingContext;
            const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
            if (sync) {
              gl2.flush();
              let settled = false;
              const finish = () => {
                if (settled) return;
                settled = true;
                if (this.timeoutId !== null) {
                  clearTimeout(this.timeoutId);
                  this.timeoutId = null;
                }
                try {
                  gl2.deleteSync(sync);
                } catch {
                  // ignore deleted context
                }
                if (!this.disposed) nextTick();
              };
              const poll = () => {
                if (settled || this.disposed) return;
                if (gl2.clientWaitSync(sync, 0, 0) === gl2.TIMEOUT_EXPIRED) {
                  this.rafId = requestAnimationFrame(poll);
                } else {
                  finish();
                }
              };
              this.timeoutId = setTimeout(finish, 80);
              this.rafId = requestAnimationFrame(poll);
              return;
            }
          }
        } catch {
          // ignore WebGL1 fallback
        }
        this.rafId = requestAnimationFrame(nextTick);
      };

      const interact = () => {
        if (isAnyFlight()) {
          this.callbacks.onToast('Lot aktywny', 'Naciśnij Q, aby bezpiecznie wylądować.');
          return;
        }
        if (state.tower && tower) {
          state.tower = false;
          state.px = tower.x + 4.5;
          state.pz = tower.z + 4.5;
          state.py = groundAt(state.px, state.pz, 1e9);
          this.callbacks.onToast('Na dole', 'Wzgórze Skała');
          return;
        }
        if (state.veh) {
          const v = state.veh;
          if (v.kind === 2) {
            const floorY = Math.max(groundAt(v.x, v.z, v.y + 1.5), roofTopAt(v.x, v.z, v.y + 1.5));
            if (v.y - floorY > 4.2) {
              this.callbacks.onToast('Za wysoko!', 'Obniż śmigłowiec (Ctrl / X) poniżej 4 m przed wysiadką.');
              return;
            }
            v.y = floorY;
            v.vy = 0;
            v.pitch = 0;
            v.roll = 0;
            v.searchlightOn = false;
          }
          const rx = Math.cos(v.h);
          const rz = -Math.sin(v.h);
          const exitOffset = v.kind === 2 ? 2.5 : 1.9;
          resolveWorldCollision(v.x + rx * exitOffset, v.z + rz * exitOffset, 0.35);
          state.px = pushOutBuf[0];
          state.pz = pushOutBuf[1];
          state.py = groundAt(state.px, state.pz, v.y + 1);
          v.v = 0;
          v.steer = 0;
          state.veh = null;
          state.speed = 0;
          player.g.visible = true;
          weaponPack.setActive(isIronMan ? null : combat.activeWeapon);
          combat.hudDirty = true;
          this.callbacks.onToast('Pieszo', v.name);
          return;
        }
        let bestVeh: SimVehicle | null = null;
        let bestD = Infinity;
        for (const v of vehicles) {
          const maxEnter = v.kind === 2 ? 5.6 : 4.2;
          const d = Math.hypot(v.x - state.px, v.z - state.pz);
          if (d < maxEnter && d < bestD) {
            bestD = d;
            bestVeh = v;
          }
        }
        const trafficMatch = cityAi.findNearestTrafficCar(state.px, state.pz, 4.6);
        if (trafficMatch && (!bestVeh || trafficMatch.dist < bestD)) {
          const hijacked = cityAi.hijackTrafficCar(trafficMatch.index, state.px, state.pz);
          if (hijacked) {
            const veh = spawnVehicle(
              hijacked.mesh,
              0,
              hijacked.x,
              hijacked.z,
              hijacked.yaw,
              hijacked.maxSpeed,
              hijacked.acc,
              hijacked.name,
              true,
              false,
            );
            veh.v = hijacked.speed * 0.45;
            state.veh = veh;
            state.vy = 0;
            weaponPack.setActive(null);
            this.input.fire = false;
            this.input.aim = false;
            combat.reloading = false;
            combat.reloadElapsed = 0;
            combat.boltTimer = 0;
            combat.equipTimer = 0;
            combat.aiming = false;
            combat.scopeZoom = 0;
            combat.bipodDeployed = false;
            weaponPack.setBipod(false);
            combat.fsmState = 'idle';
            wantedSystem.reportCrime('steal_vehicle', veh.x, veh.z, `Przejęcie pojazdu z ulicy (${veh.name})`);
            combat.hudDirty = true;
            this.callbacks.onToast('Przejęto auto z ulicy', `${veh.name} · Wsiadasz za kierownicę`);
            return;
          }
        }
        if (bestVeh) {
          state.veh = bestVeh;
          state.vy = 0;
          weaponPack.setActive(null);
          this.input.fire = false;
          this.input.aim = false;
          combat.reloading = false;
          combat.reloadElapsed = 0;
          combat.boltTimer = 0;
          combat.equipTimer = 0;
          combat.aiming = false;
          combat.scopeZoom = 0;
          combat.bipodDeployed = false;
          weaponPack.setBipod(false);
          combat.fsmState = 'idle';
          if (bestVeh.isPoliceVeh) {
            wantedSystem.reportCrime('attack_police', bestVeh.x, bestVeh.z, 'Przejęcie radiowozu służbowego');
            bestVeh.owned = true;
          } else if (!bestVeh.owned) {
            wantedSystem.reportCrime('steal_vehicle', bestVeh.x, bestVeh.z, `Kradzież pojazdu (${bestVeh.name})`);
            bestVeh.owned = true;
          }
          combat.hudDirty = true;
          this.callbacks.onToast(
            bestVeh.name,
            bestVeh.kind === 2
              ? 'Spacja w górę · Ctrl w dół · LPM 20mm · PPM rakiety · L reflektor'
              : bestVeh.kind === 1
                ? 'Wsiadasz na rower'
                : 'Wsiadasz za kierownicę',
          );
          return;
        }
        if (tower && Math.hypot(tower.x - state.px, tower.z - state.pz) < 7) {
          state.tower = true;
          state.px = tower.x;
          state.pz = tower.z;
          state.py = tower.deck;
          state.vy = 0;
          this.callbacks.onToast('Wieża widokowa', '293 m n.p.m. + 32 m · Wzgórze Skała');
        }
      };

      const startReload = () => {
        if (state.veh || combat.reloading || combat.equipTimer > 0) return;
        const spec = WEAPON_SPECS[combat.activeWeapon];
        if (combat.ammo[combat.activeWeapon] >= spec.magSize) return;
        combat.reloading = true;
        combat.reloadElapsed = 0;
        combat.boltTimer = 0;
        combat.fsmState = 'reloading';
        combat.hudDirty = true;
        ambientAudio.playReload('start');
      };

      const switchWeapon = (id: WeaponId) => {
        if (combat.activeWeapon === id) return;
        combat.activeWeapon = id;
        combat.reloading = false;
        combat.reloadElapsed = 0;
        combat.boltTimer = 0;
        combat.equipTimer = 0.18;
        combat.cooldown = Math.min(combat.cooldown, 0.12);
        combat.bipodDeployed = false;
        combat.scopeZoom = id === 5 && combat.aiming ? 4 : 0;
        weaponPack.setBipod(false);
        combat.fsmState = 'equipping';
        combat.hudDirty = true;
        if (!state.veh) {
          weaponPack.setActive(isIronMan ? null : id);
          ambientAudio.playReload('finish');
        }
      };

      const toggleBipod = () => {
        if (state.veh || combat.activeWeapon !== 7) return;
        combat.bipodDeployed = !combat.bipodDeployed;
        weaponPack.setBipod(combat.bipodDeployed);
        combat.hudDirty = true;
        this.callbacks.onToast('UKM-2000P Dwójnóg', combat.bipodDeployed ? 'Rozłożony (-65% odrzut i rozrzut)' : 'Złożony');
      };

      const cycleScope = () => {
        if (state.veh || combat.activeWeapon !== 5) return;
        combat.scopeZoom = combat.scopeZoom === 0 ? 4 : combat.scopeZoom === 4 ? 8 : 0;
        combat.aiming = combat.scopeZoom > 0;
        combat.hudDirty = true;
      };

      const aimDirVec = new THREE.Vector3();
      const aimRightVec = new THREE.Vector3();
      const aimUpVec = new THREE.Vector3();
      const muzzlePosVec = new THREE.Vector3();
      const ejectionPosVec = new THREE.Vector3();
      const leftGripVec = new THREE.Vector3();
      const shotDirVec = new THREE.Vector3();
      const lookAtVec = new THREE.Vector3();

      // LayerMask Fix: Ballistic raycast tests terrain/bridges, non-wood buildings, wood fences (penetrable by 7.62x39), and vehicles — NEVER grass or foliage canopies!
      const raycastWorldAndVehicles = (
        ox: number,
        oy: number,
        oz: number,
        dx: number,
        dy: number,
        dz: number,
        maxDist: number,
        penetratesWood = false,
      ): { dist: number; hitVeh: SimVehicle | null; piercedWood: boolean; hitFence: boolean } => {
        let bestDist = maxDist;
        let hitVeh: SimVehicle | null = null;
        let piercedWood = false;
        let hitFenceAny = false;

        for (const v of vehicles) {
          if (v === state.veh) continue;
          const cx = v.x;
          const cy = v.y + (v.kind === 2 ? 1.35 : v.kind === 1 ? 0.65 : 0.85);
          const cz = v.z;
          const proj = (cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz;
          if (proj < 1.5 || proj > bestDist) continue;
          const hx = ox + dx * proj;
          const hy = oy + dy * proj;
          const hz = oz + dz * proj;
          const rad = v.kind === 2 ? 2.6 : v.kind === 1 ? 0.75 : 1.35;
          const halfH = v.kind === 2 ? 1.45 : 0.95;
          if (Math.hypot(hx - cx, hz - cz) < rad && Math.abs(hy - cy) < halfH) {
            bestDist = proj;
            hitVeh = v;
          }
        }

        const step = 0.75;
        let woodSkipCool = 0;
        for (let d = 2.4; d <= bestDist; d += step) {
          if (woodSkipCool > 0) woodSkipCool -= step;
          const x = ox + dx * d;
          const y = oy + dy * d;
          const z = oz + dz * d;
          const bRes = pointInsideBuilding(x, z, y, penetratesWood);
          if (bRes.isWood && penetratesWood) {
            if (!piercedWood) {
              piercedWood = true;
              weaponFx.spawnImpactSparks(x, y, z, 5, 5);
            }
          }
          const hitFence = woodSkipCool <= 0 && pointHitsWoodFence(x, y, z);
          if (hitFence) {
            hitFenceAny = true;
            if (penetratesWood) {
              piercedWood = true;
              woodSkipCool = 1.6;
              weaponFx.spawnImpactSparks(x, y, z, 5, 5);
              continue;
            }
          }
          if (y <= groundAt(x, z, y + 0.6) || bRes.hit || (hitFence && !penetratesWood)) {
            let lo = Math.max(2.0, d - step);
            let hi = d;
            for (let k = 0; k < 4; k++) {
              const mid = (lo + hi) * 0.5;
              const mx = ox + dx * mid;
              const my = oy + dy * mid;
              const mz = oz + dz * mid;
              const mBld = pointInsideBuilding(mx, mz, my, penetratesWood);
              const mFence = !penetratesWood && pointHitsWoodFence(mx, my, mz);
              if (my <= groundAt(mx, mz, my + 0.6) || mBld.hit || mFence) hi = mid;
              else lo = mid;
            }
            bestDist = hi;
            hitVeh = null;
            break;
          }
        }

        return { dist: bestDist, hitVeh, piercedWood, hitFence: hitFenceAny };
      };

      const fireActiveWeapon = () => {
        if (state.veh || isIronManAirborne() || combat.equipTimer > 0 || combat.boltTimer > 0 || combat.cooldown > 0) return;
        const wid = combat.activeWeapon;
        const spec = WEAPON_SPECS[wid];

        // Interruptible shell-by-shell reload for KS-12 shotgun
        if (combat.reloading) {
          if (spec.shellByShell && combat.ammo[wid] > 0) {
            combat.reloading = false;
            combat.reloadElapsed = 0;
          } else {
            return;
          }
        }
        if (combat.ammo[wid] <= 0) {
          startReload();
          return;
        }

        combat.ammo[wid] -= 1;
        combat.cooldown = spec.fireInterval;
        const bipodMul = wid === 7 && combat.bipodDeployed ? 0.35 : 1;
        const aimMul = combat.aiming ? (combat.breathHold ? 0.25 : 0.55) : 1;
        combat.recoil = Math.min(1.6, combat.recoil + spec.recoil * bipodMul);
        combat.spreadBloom = Math.min(0.065, combat.spreadBloom + spec.recoil * 0.012 * bipodMul);
        combat.aimTimer = 2.1;
        combat.fsmState = 'firing';
        combat.hudDirty = true;

        // Perlin/harmonic horizontal camera kick for PM-06 CQB
        if (spec.perlinRecoil) {
          const t = sharedUniforms.time.value * 11;
          state.targetCamYaw += Math.sin(t) * 0.008;
          state.targetCamPitch = Math.min(1.2, state.targetCamPitch - 0.006);
        }

        state.yaw = state.camYaw;
        player.g.position.set(state.px, state.py, state.pz);
        player.g.rotation.y = state.yaw;
        player.pose(
          state.walk,
          Math.min(1, Math.abs(state.speed) / 3.2),
          Math.max(0, Math.min(1, (Math.abs(state.speed) - 3.6) / 3.5)),
          sharedUniforms.time.value,
          1,
          -Math.max(-0.55, Math.min(0.65, state.camPitch - 0.14)),
          combat.recoil,
        );
        player.g.updateMatrixWorld(true);

        weaponPack.getMuzzleWorldPos(muzzlePosVec);
        weaponPack.getEjectionWorldPos(ejectionPosVec);
        weaponPack.triggerFlash();
        weaponPack.triggerCycle(spec.boltCycleTime ?? Math.min(0.15, spec.fireInterval * 0.85));

        if (spec.casingKind) {
          const rx = -Math.cos(state.yaw);
          const rz = Math.sin(state.yaw);
          weaponFx.spawnShellCasing(ejectionPosVec.x, ejectionPosVec.y, ejectionPosVec.z, rx, rz, spec.casingKind);
          if (!spec.suppressed) ambientAudio.playShellBounce(ejectionPosVec.x, ejectionPosVec.y, ejectionPosVec.z);
        }

        ambientAudio.playShot(wid, muzzlePosVec.x, muzzlePosVec.y, muzzlePosVec.z);
        if (spec.boltCycleTime) {
          combat.boltTimer = spec.boltCycleTime;
          combat.fsmState = 'bolting';
          ambientAudio.playBoltCycle();
        }
        cityAi.notifyNoise(state.px, state.pz, spec.noiseRadius, false);
        if (
          !spec.suppressed &&
          (cityAi.getActiveCitizenCountNear(state.px, state.pz, 95) > 0 || wantedSystem.getWantedLevel() > 0)
        ) {
          wantedSystem.reportCrime('discharge_weapon', state.px, state.pz);
        }
        state.impactT = Math.max(state.impactT, wid === 9 ? 0.095 : wid === 6 || wid === 4 ? 0.075 : 0.028);

        camera.getWorldDirection(aimDirVec);
        const camOx = camera.position.x;
        const camOy = camera.position.y;
        const camOz = camera.position.z;
        aimRightVec.crossVectors(aimDirVec, camera.up).normalize();
        aimUpVec.crossVectors(aimRightVec, aimDirVec).normalize();

        const moveSpread = Math.min(0.025, Math.abs(state.speed) * 0.0028);
        const totalSpread = (spec.spreadBase + combat.spreadBloom + moveSpread) * bipodMul * aimMul * charSpec.spreadMult;
        const pellets = spec.pellets ?? 1;

        for (let p = 0; p < pellets; p++) {
          shotDirVec.copy(aimDirVec);
          if (totalSpread > 0.0002) {
            const rx = gaussianRandom() * 0.65 * totalSpread;
            const ry = gaussianRandom() * 0.65 * totalSpread;
            shotDirVec.addScaledVector(aimRightVec, rx).addScaledVector(aimUpVec, ry).normalize();
          }

          if (spec.ballistics === 'grenade') {
            const worldHit = raycastWorldAndVehicles(camOx, camOy, camOz, shotDirVec.x, shotDirVec.y, shotDirVec.z, spec.range, false);
            const gDist = Math.max(4, worldHit.dist);
            const tx = camOx + shotDirVec.x * gDist;
            const ty = camOy + shotDirVec.y * gDist;
            const tz = camOz + shotDirVec.z * gDist;
            const gDx = tx - muzzlePosVec.x;
            const gDy = ty - muzzlePosVec.y;
            const gDz = tz - muzzlePosVec.z;
            const dLen = Math.max(1, Math.hypot(gDx, gDy, gDz));
            const flightT = dLen / spec.muzzleSpeed;
            weaponFx.launchGrenade(
              muzzlePosVec.x,
              muzzlePosVec.y,
              muzzlePosVec.z,
              (gDx / dLen) * spec.muzzleSpeed,
              (gDy / dLen) * spec.muzzleSpeed + 0.5 * 14.5 * Math.min(1.8, flightT),
              (gDz / dLen) * spec.muzzleSpeed,
            );
            continue;
          }

          const immediateRange =
            spec.ballistics === 'projectile'
              ? 0
              : spec.ballistics === 'hybrid_35m'
                ? 35
                : spec.range;

          if (immediateRange > 0) {
            const worldHit = raycastWorldAndVehicles(
              camOx,
              camOy,
              camOz,
              shotDirVec.x,
              shotDirVec.y,
              shotDirVec.z,
              immediateRange,
              Boolean(spec.penetratesWood),
            );
            const entHit = cityAi.raycastEntities(
              camOx,
              camOy,
              camOz,
              shotDirVec.x,
              shotDirVec.y,
              shotDirVec.z,
              worldHit.dist,
            );
            const polHit = policeManager.raycastPolice(
              camOx,
              camOy,
              camOz,
              shotDirVec.x,
              shotDirVec.y,
              shotDirVec.z,
              entHit ? entHit.distance : worldHit.dist,
            );
            const targetDist = polHit ? polHit.distance : entHit ? entHit.distance : worldHit.dist;
            const hitSomething = Boolean(polHit || entHit || worldHit.hitVeh || worldHit.dist < immediateRange - 0.05);

            if (hitSomething || spec.ballistics === 'hitscan_drag') {
              const tx = camOx + shotDirVec.x * targetDist;
              const ty = camOy + shotDirVec.y * targetDist;
              const tz = camOz + shotDirVec.z * targetDist;
              const dragFalloff = Math.max(0.45, 1 - (targetDist / spec.range) * 0.45);
              const dmg = spec.damage * dragFalloff * (worldHit.piercedWood ? 0.58 : 1);
              weaponFx.spawnTracer(muzzlePosVec.x, muzzlePosVec.y, muzzlePosVec.z, tx, ty, tz, wid === 4 || wid === 0);
              if (polHit) {
                policeManager.applyBulletHit(polHit, shotDirVec.x, shotDirVec.z, dmg);
                wantedSystem.reportCrime('attack_police', polHit.hitX, polHit.hitZ);
                weaponFx.spawnImpactSparks(polHit.hitX, polHit.hitY, polHit.hitZ, 8, 7);
                combat.hitMarker = 0.16;
                ambientAudio.playHitMarker();
              } else if (entHit) {
                cityAi.applyBulletHit(entHit, shotDirVec.x, shotDirVec.z, dmg);
                weaponFx.spawnImpactSparks(entHit.hitX, entHit.hitY, entHit.hitZ, 7, 7);
                combat.hitMarker = 0.16;
                ambientAudio.playHitMarker();
              } else if (worldHit.hitVeh) {
                weaponFx.spawnImpactSparks(tx, ty, tz, 9, 8);
                envFx.emitSmoke(tx, ty, tz, 1.0);
                if (worldHit.hitVeh.isPoliceVeh) {
                  wantedSystem.reportCrime('attack_police', tx, tz);
                } else if (!worldHit.hitVeh.owned) {
                  wantedSystem.reportCrime('damage_vehicle', tx, tz);
                }
                combat.hitMarker = 0.14;
                ambientAudio.playHitMarker();
              } else if (targetDist < immediateRange - 0.5) {
                weaponFx.spawnImpactSparks(tx, ty, tz, 5, 5);
                envFx.emitSmoke(tx, ty, tz, 0.55);
                if (worldHit.hitFence) {
                  wantedSystem.reportCrime('damage_property', tx, tz);
                }
              }
              continue;
            }

            // Hybrid >35m transition to real gravity projectile
            const px = camOx + shotDirVec.x * 35;
            const py = camOy + shotDirVec.y * 35;
            const pz = camOz + shotDirVec.z * 35;
            weaponFx.spawnTracer(muzzlePosVec.x, muzzlePosVec.y, muzzlePosVec.z, px, py, pz, false);
            weaponFx.spawnBullet(
              wid,
              px,
              py,
              pz,
              shotDirVec.x * spec.muzzleSpeed,
              shotDirVec.y * spec.muzzleSpeed,
              shotDirVec.z * spec.muzzleSpeed,
              spec.damage * 0.85,
              spec.range - 35,
              Boolean(spec.penetratesWood),
              Boolean(spec.coriolisWind),
            );
            continue;
          }

          // Full Ballistic Projectile (Beryl M762, GROT 7.62N DMR, WKW .338, UKM-2000 LMG)
          weaponFx.spawnBullet(
            wid,
            muzzlePosVec.x,
            muzzlePosVec.y,
            muzzlePosVec.z,
            shotDirVec.x * spec.muzzleSpeed,
            shotDirVec.y * spec.muzzleSpeed,
            shotDirVec.z * spec.muzzleSpeed,
            spec.damage,
            spec.range,
            Boolean(spec.penetratesWood),
            Boolean(spec.coriolisWind),
          );
        }

        if (combat.ammo[wid] <= 0) {
          startReload();
        }
      };

      const triggerAbility = () => {
        if (!state.started || state.paused) return;
        if (ability.phase === 'active') {
          if (charSpec.abilityCanToggleOff && isIronMan) {
            ability.phase = 'landing';
            ability.remainingSec = 0;
            combat.hudDirty = true;
            this.callbacks.onToast('Iron Man · Lądowanie', 'Kontrolowane zejście na ziemię');
          } else if (isNeo && neoFlying) {
            forceEndFlightInstant(true);
            combat.hudDirty = true;
            this.callbacks.onToast('Neo · Lądowanie', 'Swobodne zejście nad Chełmkiem.');
          }
          return;
        }
        if (ability.phase !== 'ready') return;

        if (isIronMan) {
          if (state.veh || state.tower) {
            this.callbacks.onToast('Start zablokowany', 'Zejdź na otwarty grunt przed uruchomieniem silników lotu.');
            return;
          }
          combat.reloading = false;
          combat.reloadElapsed = 0;
          combat.aiming = false;
          combat.scopeZoom = 0;
          combat.bipodDeployed = false;
          weaponPack.setBipod(false);
          weaponPack.setActive(null);
          this.input.fire = false;
          this.input.aim = false;
          ability.phase = 'active';
          ability.remainingSec = charSpec.abilityDurationSec;
          ability.jetSpeed = 6;
          ability.jetPitch = 0.06;
          ability.jetBank = 0;
          ability.afterburner = 0.35;
          state.vy = 9.5;
          combat.hudDirty = true;
          this.callbacks.onToast('Iron Man · Tryb Lotu', 'Spacja ↑ · Ctrl ↓ · Shift dopalacz · LPM repulsory · PPM/F Unibeam');
          return;
        }

        if (isNeo) {
          if (state.veh || state.tower) {
            this.callbacks.onToast('Lot zablokowany', 'Wyjdź na otwartą przestrzeń, aby wzbić się w powietrze.');
            return;
          }
          neoWindupTimer = 0;
          neoFlying = true;
          ability.phase = 'active';
          ability.remainingSec = 0;
          ability.jetSpeed = Math.max(8, Math.abs(state.speed));
          ability.jetPitch = 0.08;
          ability.jetBank = 0;
          state.vy = Math.max(state.vy, 11.5);
          ambientAudio.playSonicWhoosh(1.0);
          spawnShockwaveRing(state.px, state.py + 0.14, state.pz, 4.4, '#22c55e', 0.42);
          weaponFx.spawnImpactSparks(state.px, state.py + 0.25, state.pz, 10, 8);
          combat.hudDirty = true;
          this.callbacks.onToast('Neo · Lot nad miastem', 'WASD lot · Spacja ↑ · Ctrl/X ↓ · Shift dopalacz · Q ląduj');
          return;
        }

        ability.phase = 'active';
        ability.remainingSec = charSpec.abilityDurationSec;
        combat.hudDirty = true;

        if (isWonderWoman) {
          wonderWomanStamina = 1.0;
          ambientAudio.playWonderWomanJump(false);
          spawnShockwaveRing(state.px, state.py + 0.14, state.pz, 5.2, '#f59e0b', 0.48);
          weaponFx.spawnImpactSparks(state.px, state.py + 0.3, state.pz, 14, 9);
          this.callbacks.onToast('BOSKA AURA', 'Tarcza Amazonek aktywna: pełna energia, +22% tempa i potężne skoki (8 s).');
        }
      };
      this.triggerAbilityFn = triggerAbility;

      const detonateJetMissile = (ex: number, ey: number, ez: number): void => {
        const fy = Math.max(ey, groundAt(ex, ez, ey + 1.5));
        weaponFx.spawnExplosion(ex, fy, ez);
        for (let s = 0; s < 6; s++) {
          envFx.emitSmoke(
            ex + (Math.random() - 0.5) * 2.8,
            fy + 0.5 + Math.random() * 1.4,
            ez + (Math.random() - 0.5) * 2.8,
            2.9,
          );
        }
        cityAi.applyExplosion(ex, fy, ez, state.px, state.pz);
        const hitPolice = policeManager.applyExplosion(ex, fy, ez);
        wantedSystem.reportCrime(hitPolice ? 'destroy_police_unit' : 'explosion', ex, ez);
        multiplayer.sendEvent('explosion', ex, fy, ez);
        const dist = Math.hypot(ex - state.px, ez - state.pz);
        ambientAudio.playExplosion(dist, ex, fy, ez);
        state.impactT = Math.max(state.impactT, Math.max(0.08, 0.32 - dist * 0.0022));
        combat.hitMarker = 0.28;
        ambientAudio.playHitMarker();
        combat.hudDirty = true;
      };

      const fireRepulsor = (): void => {
        if (!isIronMan || state.veh || !state.started || state.paused) return;
        if (ironManWep.repulsorOverheated || ironManWep.repulsorCooldown > 0) return;

        ironManWep.repulsorCooldown = 0.16;
        ironManWep.repulsorHeat = Math.min(1, ironManWep.repulsorHeat + 0.095);
        if (ironManWep.repulsorHeat >= 1) {
          ironManWep.repulsorOverheated = true;
          this.callbacks.onToast('REPULSORY', 'Przegrzanie emiterów — chłodzenie…');
        }

        const side = ironManWep.repulsorSide;
        ironManWep.repulsorSide = side === -1 ? 1 : -1;
        if (side > 0) ironManWep.leftFlash = 1.15;
        else ironManWep.rightFlash = 1.15;

        // Align suit smoothly with camera heading when firing on foot
        if (!isIronManAirborne()) {
          state.yaw = state.camYaw;
          player.g.rotation.y = state.yaw;
          player.g.updateMatrixWorld(true);
        }

        const camOx = camera.position.x;
        const camOy = camera.position.y;
        const camOz = camera.position.z;
        camera.getWorldDirection(_jetAimDir);
        _jetAimDir.x += (Math.random() - 0.5) * 0.006;
        _jetAimDir.y += (Math.random() - 0.5) * 0.006;
        _jetAimDir.z += (Math.random() - 0.5) * 0.006;
        _jetAimDir.normalize();

        const range = 280;
        const worldHit = raycastWorldAndVehicles(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          range,
          true,
        );
        const entHit = cityAi.raycastEntities(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          worldHit.dist,
        );
        const polHit = policeManager.raycastPolice(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          entHit ? entHit.distance : worldHit.dist,
        );
        const targetDist = polHit ? polHit.distance : entHit ? entHit.distance : worldHit.dist;
        const tx = camOx + _jetAimDir.x * targetDist;
        const ty = camOy + _jetAimDir.y * targetDist;
        const tz = camOz + _jetAimDir.z * targetDist;

        if (player.getRepulsorWorldPos) {
          player.getRepulsorWorldPos(side, _jetMuzzleVec);
        } else {
          _jetMuzzleVec.set(state.px + side * 0.45, state.py + 1.08, state.pz);
        }
        weaponFx.spawnEnergyBeam(
          _jetMuzzleVec.x,
          _jetMuzzleVec.y,
          _jetMuzzleVec.z,
          tx,
          ty,
          tz,
          1.45,
          '#38bdf8',
          '#f0fdff',
          0.11,
        );
        combat.recoil = Math.min(1, combat.recoil + 0.35);
        combat.aimTimer = 0.45;
        ambientAudio.playShot(1, _jetMuzzleVec.x, _jetMuzzleVec.y, _jetMuzzleVec.z);
        wantedSystem.reportCrime('discharge_weapon', state.px, state.pz);

        const dmg = 56;
        if (polHit) {
          policeManager.applyBulletHit(polHit, _jetAimDir.x, _jetAimDir.z, dmg);
          wantedSystem.reportCrime('attack_police', polHit.hitX, polHit.hitZ);
          weaponFx.spawnImpactSparks(polHit.hitX, polHit.hitY, polHit.hitZ, 12, 10);
          combat.hitMarker = 0.18;
          ambientAudio.playHitMarker();
        } else if (entHit) {
          cityAi.applyBulletHit(entHit, _jetAimDir.x, _jetAimDir.z, dmg);
          weaponFx.spawnImpactSparks(entHit.hitX, entHit.hitY, entHit.hitZ, 10, 9);
          combat.hitMarker = 0.18;
          ambientAudio.playHitMarker();
        } else if (worldHit.hitVeh) {
          weaponFx.spawnImpactSparks(tx, ty, tz, 14, 11);
          envFx.emitSmoke(tx, ty, tz, 1.3);
          if (worldHit.hitVeh.isPoliceVeh) {
            wantedSystem.reportCrime('attack_police', tx, tz);
          } else if (!worldHit.hitVeh.owned) {
            wantedSystem.reportCrime('damage_vehicle', tx, tz);
          }
          combat.hitMarker = 0.18;
          ambientAudio.playHitMarker();
        } else if (targetDist < range - 1) {
          weaponFx.spawnImpactSparks(tx, ty, tz, 9, 8);
          envFx.emitSmoke(tx, ty, tz, 0.85);
        }
        combat.hudDirty = true;
      };

      const fireUnibeam = (): void => {
        if (!state.started || state.paused || !isIronMan || state.veh) return;
        if (ironManWep.unibeamCooldown > 0) return;

        ironManWep.unibeamCooldown = UNIBEAM_COOLDOWN_SEC;
        ironManWep.unibeamFlash = 1.45;

        if (!isIronManAirborne()) {
          state.yaw = state.camYaw;
          player.g.rotation.y = state.yaw;
          player.g.updateMatrixWorld(true);
        }

        if (player.getUnibeamWorldPos) {
          player.getUnibeamWorldPos(_jetPylonVec);
        } else {
          _jetPylonVec.set(state.px, state.py + 1.4, state.pz);
        }

        const camOx = camera.position.x;
        const camOy = camera.position.y;
        const camOz = camera.position.z;
        camera.getWorldDirection(_jetAimDir);
        const maxRange = 360;
        const worldHit = raycastWorldAndVehicles(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          maxRange,
          true,
        );
        const entHit = cityAi.raycastEntities(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          worldHit.dist,
        );
        const polHit = policeManager.raycastPolice(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          entHit ? entHit.distance : worldHit.dist,
        );
        const hitDist = polHit ? polHit.distance : entHit ? entHit.distance : worldHit.dist;
        const tx = camOx + _jetAimDir.x * hitDist;
        const ty = camOy + _jetAimDir.y * hitDist;
        const tz = camOz + _jetAimDir.z * hitDist;

        weaponFx.spawnEnergyBeam(
          _jetPylonVec.x,
          _jetPylonVec.y,
          _jetPylonVec.z,
          tx,
          ty,
          tz,
          5.8,
          '#0ea5e9',
          '#ffffff',
          0.32,
        );

        combat.recoil = 1.0;
        combat.aimTimer = 0.65;
        state.impactT = Math.max(state.impactT, 0.22);
        ambientAudio.playExplosion(8, tx, ty, tz);

        if (polHit) {
          policeManager.applyBulletHit(polHit, _jetAimDir.x, _jetAimDir.z, 190);
          wantedSystem.reportCrime('attack_police', polHit.hitX, polHit.hitZ);
        } else if (entHit) {
          cityAi.applyBulletHit(entHit, _jetAimDir.x, _jetAimDir.z, 190);
        }
        if (hitDist < maxRange - 1) {
          detonateJetMissile(tx, ty, tz);
        }
        combat.hudDirty = true;
      };
      this.fireJetMissileFn = fireUnibeam;

      const roofTopAt = (x: number, z: number, curY: number): number => {
        const key = (Math.floor(x / 32) + 512) * 1024 + Math.floor(z / 32) + 512;
        const arr = bldGrid.map.get(key);
        if (!arr) return -1e9;
        let maxTop = -1e9;
        for (const idx of arr) {
          const b = bldGrid.list[idx];
          if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
          if (curY >= b.top - 1.35 && pointInPoly(x, z, b.p)) {
            if (b.top > maxTop) maxTop = b.top;
          }
        }
        return maxTop;
      };

      const fireHeliCannon = (): void => {
        const v = state.veh;
        if (!v || v.kind !== 2) return;
        if (heliWep.cannonOverheated || heliWep.cannonCooldown > 0) return;

        heliWep.cannonCooldown = 0.062;
        heliWep.barrelSpin = 44;
        heliWep.cannonHeat = Math.min(1, heliWep.cannonHeat + 0.032);
        if (heliWep.cannonHeat >= 1) {
          heliWep.cannonOverheated = true;
          this.callbacks.onToast('M197 20 MM', 'Przegrzanie działka dziobowego — chłodzenie…');
        }

        const camOx = camera.position.x;
        const camOy = camera.position.y;
        const camOz = camera.position.z;
        camera.getWorldDirection(_jetAimDir);
        _jetAimDir.x += (Math.random() - 0.5) * 0.01;
        _jetAimDir.y += (Math.random() - 0.5) * 0.01;
        _jetAimDir.z += (Math.random() - 0.5) * 0.01;
        _jetAimDir.normalize();

        const range = 340;
        const worldHit = raycastWorldAndVehicles(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          range,
          true,
        );
        const entHit = cityAi.raycastEntities(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          worldHit.dist,
        );
        const polHit = policeManager.raycastPolice(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          entHit ? entHit.distance : worldHit.dist,
        );
        const targetDist = polHit ? polHit.distance : entHit ? entHit.distance : worldHit.dist;
        const tx = camOx + _jetAimDir.x * targetDist;
        const ty = camOy + _jetAimDir.y * targetDist;
        const tz = camOz + _jetAimDir.z * targetDist;

        if (v.heliRig) {
          v.heliRig.getCannonMuzzleWorldPos(_jetMuzzleVec);
        } else {
          _jetMuzzleVec.set(v.x, v.y + 0.6, v.z);
        }
        weaponFx.spawnTracer(_jetMuzzleVec.x, _jetMuzzleVec.y, _jetMuzzleVec.z, tx, ty, tz, true);
        ambientAudio.playVulcanShot();
        wantedSystem.reportCrime('discharge_weapon', state.px, state.pz);

        const dmg = 28;
        if (polHit) {
          policeManager.applyBulletHit(polHit, _jetAimDir.x, _jetAimDir.z, dmg);
          wantedSystem.reportCrime('attack_police', polHit.hitX, polHit.hitZ);
          weaponFx.spawnImpactSparks(polHit.hitX, polHit.hitY, polHit.hitZ, 9, 8);
          combat.hitMarker = 0.16;
          ambientAudio.playHitMarker();
        } else if (entHit) {
          cityAi.applyBulletHit(entHit, _jetAimDir.x, _jetAimDir.z, dmg);
          weaponFx.spawnImpactSparks(entHit.hitX, entHit.hitY, entHit.hitZ, 8, 7);
          combat.hitMarker = 0.16;
          ambientAudio.playHitMarker();
        } else if (worldHit.hitVeh) {
          weaponFx.spawnImpactSparks(tx, ty, tz, 11, 9);
          envFx.emitSmoke(tx, ty, tz, 1.3);
          if (worldHit.hitVeh.isPoliceVeh) wantedSystem.reportCrime('attack_police', tx, tz);
          else if (!worldHit.hitVeh.owned) wantedSystem.reportCrime('damage_vehicle', tx, tz);
          combat.hitMarker = 0.16;
          ambientAudio.playHitMarker();
        } else if (targetDist < range - 1) {
          weaponFx.spawnImpactSparks(tx, ty, tz, 7, 6);
          envFx.emitSmoke(tx, ty, tz, 0.75);
        }
        combat.hudDirty = true;
      };

      const fireHeliRocket = (): void => {
        const v = state.veh;
        if (!state.started || state.paused || !v || v.kind !== 2) return;
        if (heliWep.rocketCooldown > 0 || heliWep.rockets <= 0) return;

        const slot = missilePool.find((m) => !m.active);
        if (!slot) return;

        heliWep.rockets -= 1;
        heliWep.rocketCooldown = 0.24;
        const side = heliWep.nextPodSide;
        heliWep.nextPodSide = side === -1 ? 1 : -1;

        if (v.heliRig) {
          v.heliRig.getRocketPodWorldPos(side, _jetPylonVec);
        } else {
          _jetPylonVec.set(v.x + side * 1.25, v.y + 1.0, v.z);
        }

        const camOx = camera.position.x;
        const camOy = camera.position.y;
        const camOz = camera.position.z;
        camera.getWorldDirection(_jetAimDir);
        const maxRange = 380;
        const worldHit = raycastWorldAndVehicles(
          camOx,
          camOy,
          camOz,
          _jetAimDir.x,
          _jetAimDir.y,
          _jetAimDir.z,
          maxRange,
          false,
        );
        const aimDist = Math.max(22, Math.min(maxRange, worldHit.dist));
        _jetTargetVec.set(camOx + _jetAimDir.x * aimDist, camOy + _jetAimDir.y * aimDist, camOz + _jetAimDir.z * aimDist);

        const dx = _jetTargetVec.x - _jetPylonVec.x;
        const dy = _jetTargetVec.y - _jetPylonVec.y;
        const dz = _jetTargetVec.z - _jetPylonVec.z;
        const len = Math.max(0.001, Math.hypot(dx, dy, dz));
        const rocketSpeed = 108;

        slot.active = true;
        slot.x = _jetPylonVec.x;
        slot.y = _jetPylonVec.y;
        slot.z = _jetPylonVec.z;
        slot.vx = (dx / len) * rocketSpeed;
        slot.vy = (dy / len) * rocketSpeed;
        slot.vz = (dz / len) * rocketSpeed;
        slot.life = 3.6;
        slot.smokeT = 0;
        slot.mesh.position.set(slot.x, slot.y, slot.z);
        _missileLookVec.set(slot.x + slot.vx, slot.y + slot.vy, slot.z + slot.vz);
        slot.mesh.lookAt(_missileLookVec);
        slot.mesh.visible = true;

        ambientAudio.playMissileLaunch();
        envFx.emitSmoke(slot.x, slot.y, slot.z, 1.15);
        state.impactT = Math.max(state.impactT, 0.045);
        combat.hudDirty = true;
      };

      const stepJetMissiles = (dt: number): void => {
        for (let i = 0; i < missilePool.length; i++) {
          const m = missilePool[i];
          if (!m.active) continue;
          m.life -= dt;
          const stepDx = m.vx * dt;
          const stepDy = m.vy * dt;
          const stepDz = m.vz * dt;
          const segLen = Math.hypot(stepDx, stepDy, stepDz);
          if (segLen > 1e-4) {
            const nx = stepDx / segLen;
            const ny = stepDy / segLen;
            const nz = stepDz / segLen;
            const wHit = raycastWorldAndVehicles(m.x, m.y, m.z, nx, ny, nz, segLen + 0.6, false);
            const eHit = cityAi.raycastEntities(m.x, m.y, m.z, nx, ny, nz, wHit.dist);
            const pHit = policeManager.raycastPolice(m.x, m.y, m.z, nx, ny, nz, eHit ? eHit.distance : wHit.dist);
            const hitD = pHit ? pHit.distance : eHit ? eHit.distance : wHit.dist;
            if (pHit || eHit || wHit.hitVeh || wHit.dist < segLen + 0.5) {
              const hx = m.x + nx * hitD;
              const hy = m.y + ny * hitD;
              const hz = m.z + nz * hitD;
              m.active = false;
              m.mesh.visible = false;
              detonateJetMissile(hx, hy, hz);
              continue;
            }
          }
          m.x += stepDx;
          m.y += stepDy;
          m.z += stepDz;
          const gY = groundAt(m.x, m.z, m.y + 4);
          if (m.y <= gY + 0.35 || m.life <= 0) {
            m.active = false;
            m.mesh.visible = false;
            detonateJetMissile(m.x, Math.max(m.y, gY), m.z);
            continue;
          }
          m.mesh.position.set(m.x, m.y, m.z);
          m.smokeT -= dt;
          if (m.smokeT <= 0) {
            m.smokeT = 0.036;
            envFx.emitSmoke(m.x, m.y, m.z, 0.9);
          }
        }
      };

      const stepPhysics = (dt: number) => {
        state.impactT = Math.max(0, state.impactT - dt);
        state.bustedBannerT = Math.max(0, state.bustedBannerT - dt);
        state.hpRegenDelay = Math.max(0, state.hpRegenDelay - dt);
        if (state.hpRegenDelay <= 0 && state.playerHp < playerMaxHp) {
          state.playerHp = Math.min(playerMaxHp, state.playerHp + dt * 6);
        }

        // Cool Iron Man hand repulsors & recharge chest Unibeam
        ironManWep.repulsorCooldown = Math.max(0, ironManWep.repulsorCooldown - dt);
        ironManWep.leftFlash = Math.max(0, ironManWep.leftFlash - dt * 6.8);
        ironManWep.rightFlash = Math.max(0, ironManWep.rightFlash - dt * 6.8);
        ironManWep.unibeamFlash = Math.max(0, ironManWep.unibeamFlash - dt * 3.8);
        if (ironManWep.unibeamCooldown > 0) {
          ironManWep.unibeamCooldown = Math.max(0, ironManWep.unibeamCooldown - dt);
        }
        if (ironManWep.repulsorHeat > 0) {
          const coolRate = ironManWep.repulsorOverheated ? 0.36 : this.input.fire && isIronMan ? 0.06 : 0.38;
          ironManWep.repulsorHeat = Math.max(0, ironManWep.repulsorHeat - coolRate * dt);
          if (ironManWep.repulsorOverheated && ironManWep.repulsorHeat <= 0.28) {
            ironManWep.repulsorOverheated = false;
          }
        }
        if (isIronMan) {
          player.setRepulsorFx?.(
            ironManWep.leftFlash,
            ironManWep.rightFlash,
            ironManWep.unibeamFlash,
            sharedUniforms.time.value,
          );
        }

        // Cool AH-1Z M197 20mm cannon & auto-reload Hydra-70 rocket pods
        heliWep.cannonCooldown = Math.max(0, heliWep.cannonCooldown - dt);
        heliWep.rocketCooldown = Math.max(0, heliWep.rocketCooldown - dt);
        heliWep.barrelSpin = Math.max(0, heliWep.barrelSpin - dt * 62);
        if (heliWep.cannonHeat > 0) {
          const hCool = heliWep.cannonOverheated ? 0.34 : this.input.fire && isHeliActive() ? 0.04 : 0.28;
          heliWep.cannonHeat = Math.max(0, heliWep.cannonHeat - hCool * dt);
          if (heliWep.cannonOverheated && heliWep.cannonHeat <= 0.32) {
            heliWep.cannonOverheated = false;
          }
        }
        if (heliWep.rockets < HELI_MAX_ROCKETS) {
          heliWep.rocketReloadElapsed += dt;
          if (heliWep.rocketReloadElapsed >= HELI_ROCKET_RELOAD_SEC) {
            heliWep.rocketReloadElapsed -= HELI_ROCKET_RELOAD_SEC;
            heliWep.rockets = Math.min(HELI_MAX_ROCKETS, heliWep.rockets + 1);
            combat.hudDirty = true;
          }
        } else {
          heliWep.rocketReloadElapsed = 0;
        }
        if (this.input.heliSearchlight) {
          this.input.heliSearchlight = false;
          if (state.veh && state.veh.kind === 2) {
            state.veh.searchlightOn = !state.veh.searchlightOn;
            combat.hudDirty = true;
          }
        }
        for (let i = 0; i < helicopters.length; i++) {
          const hv = helicopters[i];
          if (state.veh === hv) {
            hv.rotorRpm = Math.min(1, (hv.rotorRpm ?? 0) + dt * 0.92);
          } else {
            hv.rotorRpm = Math.max(0, (hv.rotorRpm ?? 0) - dt * 0.34);
          }
        }

        if (this.input.abilityToggle) {
          this.input.abilityToggle = false;
          triggerAbility();
        }

        // Advance active character ability timers & passive effects
        if (ability.phase === 'active') {
          const isUnlimited = charSpec.abilityDurationSec <= 0;
          if (!isUnlimited) {
            ability.remainingSec = Math.max(0, ability.remainingSec - dt);
          }
          if (isWonderWoman) {
            wonderWomanStamina = Math.min(1.0, wonderWomanStamina + 0.35 * dt);
          }
          if (!isUnlimited && ability.remainingSec <= 0) {
            ability.phase = 'cooldown';
            ability.cooldownSec = charSpec.abilityCooldownSec;
            combat.hudDirty = true;
          }
        } else if (ability.phase === 'cooldown') {
          ability.cooldownSec = Math.max(0, ability.cooldownSec - dt);
          if (ability.cooldownSec <= 0) {
            ability.phase = 'ready';
            combat.hudDirty = true;
          }
        }

        const fxIntensity =
          ability.phase === 'active'
            ? 1
            : ability.phase === 'landing'
              ? Math.max(0.25, ability.transformMix)
              : 0;
        player.setAbilityFx?.(fxIntensity, sharedUniforms.time.value);

        combat.cooldown = Math.max(0, combat.cooldown - dt);
        combat.equipTimer = Math.max(0, combat.equipTimer - dt);
        combat.boltTimer = Math.max(0, combat.boltTimer - dt);
        combat.recoil = Math.max(0, combat.recoil - dt * 5.2);
        combat.spreadBloom = Math.max(0, combat.spreadBloom - dt * 0.085);
        combat.hitMarker = Math.max(0, combat.hitMarker - dt);
        combat.aimTimer = Math.max(0, combat.aimTimer - dt);

        const sel = this.input.selectWeapon;
        if (sel !== -1) {
          this.input.selectWeapon = -1;
          if (!isIronMan) switchWeapon(sel);
        }
        if (this.input.bipodToggle) {
          this.input.bipodToggle = false;
          if (!isIronMan) toggleBipod();
        }
        if (this.input.scopeCycle) {
          this.input.scopeCycle = false;
          if (!isIronMan) cycleScope();
        }
        if (this.input.reload) {
          this.input.reload = false;
          if (!isIronMan) startReload();
        }
        if (combat.reloading && !state.veh && !isIronMan) {
          const spec = WEAPON_SPECS[combat.activeWeapon];
          const effReloadTime = Math.max(0.25, spec.reloadTime * charSpec.reloadMult);
          combat.reloadElapsed += dt;
          if (spec.shellByShell) {
            if (combat.reloadElapsed >= effReloadTime) {
              combat.reloadElapsed -= effReloadTime;
              combat.ammo[combat.activeWeapon] = Math.min(spec.magSize, combat.ammo[combat.activeWeapon] + 1);
              combat.hudDirty = true;
              ambientAudio.playReload('finish');
              if (combat.ammo[combat.activeWeapon] >= spec.magSize) {
                combat.reloading = false;
                combat.reloadElapsed = 0;
                combat.fsmState = 'idle';
              }
            }
          } else if (combat.reloadElapsed >= effReloadTime) {
            combat.reloading = false;
            combat.reloadElapsed = 0;
            combat.ammo[combat.activeWeapon] = spec.magSize;
            combat.fsmState = 'idle';
            combat.hudDirty = true;
            ambientAudio.playReload('finish');
          }
        }
        weaponPack.stepFlash(dt);

        if (!this.input.fire && !queuedFire) {
          combat.semiConsumed = false;
        } else if (isHeliActive()) {
          fireHeliCannon();
          queuedFire = false;
        } else if (isIronMan && !state.veh) {
          fireRepulsor();
          queuedFire = false;
        } else if (!state.veh) {
          const spec = WEAPON_SPECS[combat.activeWeapon];
          if (spec.autoFire || !combat.semiConsumed) {
            combat.semiConsumed = true;
            queuedFire = false;
            fireActiveWeapon();
          }
          queuedFire = false;
        } else {
          queuedFire = false;
        }

        if (this.input.jetMissile) {
          this.input.jetMissile = false;
          if (isHeliActive()) fireHeliRocket();
          else if (isIronMan && !state.veh) fireUnibeam();
        }
        stepJetMissiles(dt);

        let mx = this.input.mx;
        let my = this.input.my;
        if (keys.KeyW || keys.ArrowUp) my += 1;
        if (keys.KeyS || keys.ArrowDown) my -= 1;
        if (keys.KeyD || keys.ArrowRight) mx += 1;
        if (keys.KeyA || keys.ArrowLeft) mx -= 1;
        mx = Math.max(-1, Math.min(1, mx));
        my = Math.max(-1, Math.min(1, my));

        const sprintKey = this.input.sprint || keys.ShiftLeft || keys.ShiftRight || (!state.veh && this.input.gas > 0);
        combat.aiming = !state.veh && (this.input.aim || combat.scopeZoom > 0);
        if (combat.aiming && sprintKey && (combat.activeWeapon === 5 || combat.activeWeapon === 6)) {
          combat.breathHold = combat.breathStamina > 0.08;
          combat.breathStamina = Math.max(0, combat.breathStamina - dt * 0.28);
        } else {
          combat.breathHold = false;
          combat.breathStamina = Math.min(1, combat.breathStamina + dt * 0.22);
        }
        const sprint = sprintKey && !combat.aiming;

        // Look delta is polled once per rendered frame inside consumeLookInput() for jitter-free panning
        state.dragT = Math.max(0, state.dragT - dt);

        if (this.input.act) {
          this.input.act = false;
          interact();
        }
        if (this.input.camNext) {
          this.input.camNext = false;
          state.cam = ((state.cam + 1) % 4) as CameraMode;
          combat.hudDirty = true;
        }
        if (this.input.timeNext) {
          this.input.timeNext = false;
          applyLightingPreset((state.time + 1) % LIGHTING_PRESETS.length, false);
        }

        const veh = state.veh;
        if (veh && veh.kind === 2) {
          // AH-1Z Super Cobra — hybrid realistic tilt + intuitive auto-hover stabilization
          const margin = 48;
          const minX = WORLD_BOUNDS.x0 + margin;
          const maxX = WORLD_BOUNDS.x1 - margin;
          const minZ = WORLD_BOUNDS.z0 + margin;
          const maxZ = WORLD_BOUNDS.z1 - margin;

          const rpm = veh.rotorRpm ?? 0;
          const boost = sprintKey || Boolean(this.input.jetBoost) || this.input.gas > 0.5;
          let targetSpd = 0;
          if (rpm > 0.2) {
            if (boost) targetSpd = 64; // ~230 km/h tactical dash
            else if (my > 0.08) targetSpd = 46 * Math.min(1, my); // ~165 km/h cruise
            else if (my < -0.08) targetSpd = veh.v > 3.5 ? 0 : -14 * Math.min(1, -my);
          }
          const spdDamp = boost ? 2.4 : my < -0.08 ? 4.4 : my > 0.08 ? 2.6 : 2.3;
          veh.v = THREE.MathUtils.damp(veh.v, targetSpd, spdDamp, dt);
          if (Math.abs(veh.v) < 0.06 && Math.abs(targetSpd) < 0.01) veh.v = 0;

          const absSpd = Math.abs(veh.v);
          const isHover = absSpd < 7;
          const turnRate = (isHover ? 1.95 : boost ? 1.18 : 1.42) * Math.min(1, rpm * 1.4);
          veh.h -= mx * turnRate * dt;
          veh.steer += (mx - veh.steer) * (1 - Math.exp(-6.5 * dt));

          const climbKey = keys.Space || this.input.jump;
          const descendKey =
            keys.ControlLeft ||
            keys.ControlRight ||
            keys.KeyX ||
            Boolean(this.input.jetDescend) ||
            this.input.brake > 0.4;
          let targetVy = 0;
          if (climbKey && rpm > 0.22) {
            targetVy = boost ? 20 : 16;
          } else if (descendKey) {
            targetVy = -13;
          }
          veh.vy = THREE.MathUtils.damp(veh.vy ?? 0, targetVy, 5.4, dt);

          let nx = Math.max(minX, Math.min(maxX, veh.x + Math.sin(veh.h) * veh.v * dt));
          let nz = Math.max(minZ, Math.min(maxZ, veh.z + Math.cos(veh.h) * veh.v * dt));

          // Low-altitude obstacle safety against building walls and trees
          const surfGround = groundAt(nx, nz, veh.y + 1.5);
          if (pointInsideBuilding(nx, nz, veh.y + 0.5).hit) {
            bldGrid.push(nx, nz, 2.35, pushOutBuf);
            nx = pushOutBuf[0];
            nz = pushOutBuf[1];
            veh.v *= 0.45;
          }
          if (veh.y < surfGround + 7.5 && veg.push(nx, nz, 1.85, pushOutBuf)) {
            nx = pushOutBuf[0];
            nz = pushOutBuf[1];
            veh.v *= 0.6;
          }
          if (veh.y < surfGround + 6.0 && props.push(nx, nz, 1.85, pushOutBuf)) {
            nx = pushOutBuf[0];
            nz = pushOutBuf[1];
            veh.v *= 0.65;
          }

          const floorY = Math.max(groundAt(nx, nz, veh.y + 1.6), roofTopAt(nx, nz, veh.y + 1.6));
          const ceilingY = floorY + 230;
          veh.x = nx;
          veh.z = nz;
          veh.y = Math.max(floorY, Math.min(ceilingY, veh.y + (veh.vy ?? 0) * dt));
          if (veh.y <= floorY + 0.04 && (veh.vy ?? 0) < 0) veh.vy = 0;

          const agl = Math.max(0, veh.y - floorY);
          const grounded = agl <= 0.14;
          const targetPitch = grounded
            ? 0
            : THREE.MathUtils.clamp((veh.v / 55) * 0.25 + (my > 0 ? 0.04 : my < 0 ? -0.07 : 0), -0.18, 0.28);
          const targetRoll = grounded
            ? 0
            : THREE.MathUtils.clamp(mx * (isHover ? 0.14 : Math.min(0.48, 0.12 + (absSpd / 44) * 0.36)), -0.5, 0.5);
          veh.pitch = THREE.MathUtils.damp(veh.pitch, targetPitch, 5.5, dt);
          veh.roll = THREE.MathUtils.damp(veh.roll, targetRoll, 5.8, dt);

          // Rotor downwash dust / water mist particles near ground
          if (agl < 8.5 && rpm > 0.35) {
            veh.dustT -= dt;
            if (veh.dustT <= 0) {
              const ang = Math.random() * Math.PI * 2;
              const rad = 1.6 + Math.random() * 2.8;
              const surf = terrain.surf(veh.x, veh.z);
              emitWheelDust(
                veh.x + Math.cos(ang) * rad,
                floorY + 0.16,
                veh.z + Math.sin(ang) * rad,
                Math.cos(ang),
                Math.sin(ang),
                7 + (8.5 - agl) * 1.1,
                surf,
              );
              veh.dustT = 0.065;
            }
          }

          state.px = veh.x;
          state.pz = veh.z;
          state.py = veh.y;
          state.yaw = veh.h;
          state.speed = veh.v;
          state.moveMag = absSpd > 0.4 ? 1 : 0;
          state.moveForwardAxis = veh.v >= -0.2 ? 1 : -1;
        } else if (veh) {
          const isBike = veh.kind === 1;
          const gas = Math.max(this.input.gas, my > 0 ? my : 0);
          const brake = Math.max(this.input.brake, my < 0 ? -my : 0, keys.Space ? 1 : 0);
          const surf = terrain.surf(veh.x, veh.z);
          const grip =
            surf === Surf.ROAD ||
            surf === Surf.WALK ||
            surf === Surf.PARKING ||
            surf === Surf.PAVED ||
            surf === Surf.DIRT ||
            surf === Surf.RAIL
              ? 1
              : surf === Surf.WATER
                ? 0.25
                : 0.62;
          const maxV = veh.max * grip * (isBike && sprint ? 1.25 : 1);

          if (gas > 0) veh.v += veh.acc * gas * dt * (veh.v < 0 ? 2 : 1);
          if (brake > 0) {
            if (veh.v > 0.5) veh.v -= 26 * brake * dt;
            else veh.v -= (isBike ? 3 : 9) * brake * dt;
          }
          if (gas === 0 && brake === 0) {
            veh.v -= Math.sign(veh.v) * Math.min(Math.abs(veh.v), (isBike ? 2.2 : 3.5) * dt);
          }
          veh.v -= veh.v * 0.25 * dt;
          if (veh.v > maxV) veh.v = Math.max(maxV, veh.v - 30 * dt);
          if (veh.v < -6) veh.v = -6;

          const spd = Math.abs(veh.v);
          veh.steer += (mx - veh.steer) * (1 - Math.exp(-6.8 * dt));
          if (!isBike && gas > 0 && spd > 3) {
            veh.v *= Math.max(0.9, 1 - Math.abs(veh.steer) * spd * 0.004 * dt);
          }
          const turnRate = Math.min(isBike ? 2.4 : 1.9, spd / (isBike ? 1.4 : 3.2)) / (1 + spd * 0.035);
          veh.h -= veh.steer * turnRate * dt * (veh.v >= 0 ? 1 : -1);

          let nx = veh.x + Math.sin(veh.h) * veh.v * dt;
          let nz = veh.z + Math.cos(veh.h) * veh.v * dt;
          let crashed = false;
          if (isBike) {
            crashed = resolveWorldCollision(nx, nz, 0.5);
            nx = pushOutBuf[0];
            nz = pushOutBuf[1];
          } else {
            const ox = Math.sin(veh.h) * 1.25;
            const oz = Math.cos(veh.h) * 1.25;
            if (resolveWorldCollision(nx + ox, nz + oz, 1.15)) crashed = true;
            nx = pushOutBuf[0] - ox;
            nz = pushOutBuf[1] - oz;
            if (resolveWorldCollision(nx - ox, nz - oz, 1.15)) crashed = true;
            nx = pushOutBuf[0] + ox;
            nz = pushOutBuf[1] + oz;
          }

          if (crashed) {
            if (spd > 9) this.callbacks.onToast('Kraksa!', 'Uważaj na budynki i drzewa.');
            state.impactT = Math.min(0.28, 0.08 + spd * 0.006);
            if (spd > 12 && navigator.vibrate && isMobile) navigator.vibrate(18);
            veh.v *= 0.4;
          }
          if (!isBike) {
            const ram = cityAi.checkPlayerVehicleRam(nx, nz, veh.v);
            if (ram.hit) {
              veh.v *= 0.62;
              if (ram.hitSpeed > 6.8) {
                state.impactT = Math.max(state.impactT, 0.18);
              }
            }
          }
          veh.x = nx;
          veh.z = nz;

          const paved = surf === Surf.ROAD || surf === Surf.WALK || surf === Surf.PARKING || surf === Surf.PAVED;
          const sx = Math.sin(veh.h);
          const sz = Math.cos(veh.h);
          const rearOff = veh.wb * 0.5;
          const drift = !isBike && paved && spd > 4 ? Math.max(0, Math.abs(veh.steer) * spd - 3) / 12 : 0;
          const slip = Math.max(drift, !isBike && paved && brake > 0.7 && spd > 8 ? 0.85 : 0);
          if (slip > 0.12) {
            const lx = Math.cos(veh.h) * 0.72;
            const lz = -Math.sin(veh.h) * 0.72;
            const rlx = veh.x - sx * rearOff + lx;
            const rlz = veh.z - sz * rearOff + lz;
            const rrx = veh.x - sx * rearOff - lx;
            const rrz = veh.z - sz * rearOff - lz;
            if (drift > 0.12) {
              if (veh.skidLx !== null && veh.skidLz !== null) envFx.markSkid(veh.skidLx, veh.skidLz, rlx, rlz, veh.y);
              if (veh.skidRx !== null && veh.skidRz !== null) envFx.markSkid(veh.skidRx, veh.skidRz, rrx, rrz, veh.y);
              veh.skidLx = rlx;
              veh.skidLz = rlz;
              veh.skidRx = rrx;
              veh.skidRz = rrz;
            }
            veh.smokeT -= dt;
            if (veh.smokeT <= 0) {
              envFx.emitSmoke(rlx, veh.y + 0.18, rlz, 0.8 + slip);
              envFx.emitSmoke(rrx, veh.y + 0.18, rrz, 0.8 + slip);
              veh.smokeT = 0.065;
            }
          } else {
            veh.skidLx = veh.skidLz = veh.skidRx = veh.skidRz = null;
            veh.smokeT = 0;
          }

          const roughTerrain = !paved && surf !== Surf.WATER && surf !== Surf.BUILDING && veh.y <= terrain.h(veh.x, veh.z) + 0.35;
          if (roughTerrain && spd > (isBike ? 2.5 : 2.2)) {
            veh.dustT -= dt;
            if (veh.dustT <= 0) {
              const backSign = veh.v >= 0 ? -1 : 1;
              const backX = sx * backSign;
              const backZ = sz * backSign;
              if (isBike) {
                emitWheelDust(veh.x - sx * rearOff, veh.y + 0.12, veh.z - sz * rearOff, backX, backZ, spd, surf);
              } else {
                const lx = Math.cos(veh.h) * 0.72;
                const lz = -Math.sin(veh.h) * 0.72;
                emitWheelDust(veh.x - sx * rearOff + lx, veh.y + 0.14, veh.z - sz * rearOff + lz, backX, backZ, spd, surf);
                emitWheelDust(veh.x - sx * rearOff - lx, veh.y + 0.14, veh.z - sz * rearOff - lz, backX, backZ, spd, surf);
              }
              veh.dustT = Math.max(0.032, 0.13 - spd * 0.0045);
            }
          } else {
            veh.dustT = 0;
          }

          stepVehicleSuspension(veh, dt);
          state.px = veh.x;
          state.pz = veh.z;
          state.py = veh.y;
          state.yaw = veh.h;
          state.speed = veh.v;
          if (isBike) {
            state.walk += dt * (2 + spd * 1.2);
          }
        } else if (isIronManAirborne()) {
          // Iron Man Mark VII — pełny lot we wszystkich kierunkach z kolizją budynków/terenu i bezpiecznym lądowaniem
          const margin = 45;
          const minX = WORLD_BOUNDS.x0 + margin;
          const maxX = WORLD_BOUNDS.x1 - margin;
          const minZ = WORLD_BOUNDS.z0 + margin;
          const maxZ = WORLD_BOUNDS.z1 - margin;

          if (ability.phase === 'active') {
            ability.transformMix = Math.min(1, ability.transformMix + dt * 2.6);
            const boost = sprintKey || Boolean(this.input.jetBoost) || this.input.gas > 0.5;
            let targetSpd = 0; // Zawis w miejscu po puszczeniu W/S
            if (boost) {
              targetSpd = 76; // ~274 km/h dopalacz
            } else if (my > 0.1) {
              targetSpd = 42 * Math.min(1, my); // Przelot ~151 km/h
            } else if (my < -0.1) {
              targetSpd = ability.jetSpeed > 4 ? 0 : -12 * Math.min(1, -my); // Hamowanie / cofanie w zawisie
            }
            const spdDamp = boost ? 3.2 : my < -0.1 ? 6.4 : my > 0.1 ? 3.8 : 3.6;
            ability.jetSpeed = THREE.MathUtils.damp(ability.jetSpeed, targetSpd, spdDamp, dt);
            if (Math.abs(ability.jetSpeed) < 0.08 && Math.abs(targetSpd) < 0.01) {
              ability.jetSpeed = 0;
            }
            const absSpd = Math.abs(ability.jetSpeed);
            const targetBurner = boost ? 1.0 : absSpd > 14 ? 0.35 + (absSpd / 76) * 0.45 : 0.16;
            ability.afterburner = THREE.MathUtils.damp(ability.afterburner, targetBurner, 7.0, dt);

            const isHover = absSpd < 7;
            const turnRate = isHover ? 2.45 : boost ? 1.55 : 1.95;
            state.yaw -= mx * turnRate * dt;
            const bankScale = isHover ? 0.18 : Math.min(1, absSpd / 28) * 0.58;
            const targetBank = THREE.MathUtils.clamp(mx * bankScale, -0.64, 0.64);
            ability.jetBank = THREE.MathUtils.damp(ability.jetBank, targetBank, 7.8, dt);

            const climbKey = keys.Space || this.input.jump;
            const descendKey =
              keys.ControlLeft ||
              keys.ControlRight ||
              keys.KeyX ||
              Boolean(this.input.jetDescend) ||
              this.input.brake > 0.4;
            const curGround = groundAt(state.px, state.pz, 1e9);
            const curRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
            const curFloor = Math.max(curGround, curRoof > -1e8 ? curRoof : -1e9);
            const curAgl = state.py - curFloor;
            let targetVy = 0;
            if (climbKey) {
              targetVy = boost ? 26 : 19;
            } else if (descendKey) {
              targetVy = -16;
            } else if (ability.transformMix < 0.82 && curAgl < 4.5) {
              targetVy = Math.min(10, (4.5 - curAgl) * 2.8);
            } else if (absSpd > 12 && (my > 0.2 || boost) && Math.abs(state.camPitch - 0.16) > 0.09) {
              targetVy = THREE.MathUtils.clamp(-(state.camPitch - 0.16) * 20, -14, 18);
            }
            state.vy = THREE.MathUtils.damp(state.vy, targetVy, 6.0, dt);

            let nx = Math.max(minX, Math.min(maxX, state.px + Math.sin(state.yaw) * ability.jetSpeed * dt));
            let nz = Math.max(minZ, Math.min(maxZ, state.pz + Math.cos(state.yaw) * ability.jetSpeed * dt));

            // Zabezpieczenie przed utknięciem w budynkach, drzewach i terenie w locie
            const bHit = pointInsideBuilding(nx, nz, state.py + 0.9);
            const groundBelowNext = groundAt(nx, nz, state.py + 1.8);
            if (bHit.hit || state.py < groundBelowNext + 2.2) {
              resolveWorldCollision(nx, nz, 0.5);
              nx = Math.max(minX, Math.min(maxX, pushOutBuf[0]));
              nz = Math.max(minZ, Math.min(maxZ, pushOutBuf[1]));
              const stillInBld = pointInsideBuilding(nx, nz, state.py + 0.9);
              if (stillInBld.hit) {
                const safeRoof = roofTopAt(nx, nz, 1e9);
                if (safeRoof > -1e8 && state.py >= safeRoof - 1.2) {
                  state.py = Math.max(state.py, safeRoof + 0.45);
                } else {
                  nx = state.px;
                  nz = state.pz;
                  ability.jetSpeed *= 0.45;
                }
              }
            }
            state.px = nx;
            state.pz = nz;

            const nextGround = groundAt(state.px, state.pz, 1e9);
            const nextRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
            const floorSurface = Math.max(nextGround, nextRoof > -1e8 ? nextRoof : -1e9);
            const minAlt = floorSurface + (isHover ? 0.35 : 1.1 * ability.transformMix);
            const maxAlt = nextGround + 240;
            state.py = Math.max(minAlt, Math.min(maxAlt, state.py + state.vy * dt));
            if (state.py <= minAlt + 0.05 && state.vy < 0) state.vy = 0;

            const hoverPitch = isHover ? THREE.MathUtils.clamp(my * 0.14, -0.14, 0.14) : 0;
            const targetPitch = isHover
              ? hoverPitch
              : THREE.MathUtils.clamp(-state.vy * 0.022, -0.45, 0.45);
            ability.jetPitch = THREE.MathUtils.damp(ability.jetPitch, targetPitch, 6.8, dt);
            ability.gearMix = 1;

            state.speed = ability.jetSpeed;
            state.moveMag = absSpd > 0.4 ? 1 : 0;
            state.moveForwardAxis = ability.jetSpeed >= -0.2 ? 1 : -1;
          } else {
            // Kontrolowane bezpieczne lądowanie na ziemi lub dachu
            const curRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
            const curGround = groundAt(state.px, state.pz, 1e9);
            const preSurface = Math.max(curGround, curRoof > -1e8 ? curRoof : -1e9);
            const agl = Math.max(0, state.py - preSurface);
            ability.jetSpeed = THREE.MathUtils.damp(ability.jetSpeed, agl > 5 ? 4.5 : 0, 5.4, dt);
            ability.jetBank = THREE.MathUtils.damp(ability.jetBank, 0, 8, dt);
            ability.jetPitch = THREE.MathUtils.damp(ability.jetPitch, 0, 8, dt);
            ability.afterburner = THREE.MathUtils.damp(ability.afterburner, 0.1, 7, dt);

            let nx = Math.max(minX, Math.min(maxX, state.px + Math.sin(state.yaw) * ability.jetSpeed * dt));
            let nz = Math.max(minZ, Math.min(maxZ, state.pz + Math.cos(state.yaw) * ability.jetSpeed * dt));
            if (pointInsideBuilding(nx, nz, state.py + 0.6).hit) {
              resolveWorldCollision(nx, nz, 0.5);
              nx = pushOutBuf[0];
              nz = pushOutBuf[1];
            }
            state.px = nx;
            state.pz = nz;

            const landRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
            const landGround = groundAt(state.px, state.pz, 1e9);
            const landingFloor = Math.max(landGround, landRoof > -1e8 ? landRoof : -1e9);
            const descentRate = Math.max(7.5, Math.min(26, (state.py - landingFloor) * 1.9 + 5));
            state.py = Math.max(landingFloor, state.py - descentRate * dt);
            state.vy = 0;
            state.speed = ability.jetSpeed;

            if (state.py - landingFloor < 10) {
              ability.transformMix = Math.max(0, ability.transformMix - dt * 2.4);
            }

            if (state.py <= landingFloor + 0.14 && ability.transformMix <= 0.02) {
              resolveWorldCollision(state.px, state.pz, 0.45);
              state.px = pushOutBuf[0];
              state.pz = pushOutBuf[1];
              const finalRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
              const finalGround = groundAt(state.px, state.pz, 1e9);
              state.py = Math.max(finalGround, finalRoof > -1e8 ? finalRoof : -1e9);
              state.speed = 0;
              forceEndFlightInstant(true);
              combat.hudDirty = true;
              this.callbacks.onToast('IRON MAN · MARK VII', 'Bezpieczne lądowanie zakończone.');
            }
          }

          // Flight visual kinematics are applied per rendered frame inside syncFrameVisuals()
        } else if (isNeoAirborne()) {
          // Neo (Matrix) — pełny lot 3D nad Chełmkiem z bezpieczną kolizją i lądowaniem
          const margin = 45;
          const minX = WORLD_BOUNDS.x0 + margin;
          const maxX = WORLD_BOUNDS.x1 - margin;
          const minZ = WORLD_BOUNDS.z0 + margin;
          const maxZ = WORLD_BOUNDS.z1 - margin;

          const boost = sprintKey || Boolean(this.input.jetBoost) || this.input.gas > 0.5;
          const climbKey = Boolean(keys.Space || this.input.jump);
          const descendKey = Boolean(
            keys.ControlLeft ||
              keys.ControlRight ||
              keys.KeyX ||
              this.input.jetDescend ||
              this.input.brake > 0.4,
          );
          const curGround = groundAt(state.px, state.pz, 1e9);
          const curRoof = roofTopAt(state.px, state.pz, state.py + 1.5);
          const curFloor = Math.max(curGround, curRoof > -1e8 ? curRoof : -1e9);

          const stepOut = stepNeoFlight({
            dt,
            mx,
            my,
            climb: climbKey,
            descend: descendKey,
            boost,
            yaw: state.yaw,
            speed: ability.jetSpeed,
            pitchRad: ability.jetPitch,
            bankRad: ability.jetBank,
            px: state.px,
            py: state.py,
            pz: state.pz,
            floorY: curFloor,
            bounds: { minX, maxX, minZ, maxZ },
          });

          state.yaw = stepOut.yaw;
          ability.jetSpeed = stepOut.speed;
          ability.jetPitch = stepOut.pitchRad;
          ability.jetBank = stepOut.bankRad;
          state.vy = stepOut.vy;

          let nx = stepOut.nextX;
          let nz = stepOut.nextZ;
          const bHit = pointInsideBuilding(nx, nz, stepOut.nextY + 0.9);
          const groundBelowNext = groundAt(nx, nz, stepOut.nextY + 1.8);
          if (bHit.hit || stepOut.nextY < groundBelowNext + 1.6) {
            resolveWorldCollision(nx, nz, 0.45);
            nx = Math.max(minX, Math.min(maxX, pushOutBuf[0]));
            nz = Math.max(minZ, Math.min(maxZ, pushOutBuf[1]));
            if (pointInsideBuilding(nx, nz, stepOut.nextY + 0.9).hit) {
              const safeRoof = roofTopAt(nx, nz, 1e9);
              if (safeRoof > -1e8 && stepOut.nextY >= safeRoof - 1.2) {
                state.py = Math.max(stepOut.nextY, safeRoof + 0.45);
              } else {
                nx = state.px;
                nz = state.pz;
                ability.jetSpeed *= 0.45;
              }
            }
          }

          state.px = nx;
          state.pz = nz;
          const nextGround = groundAt(state.px, state.pz, 1e9);
          const nextRoof = roofTopAt(state.px, state.pz, stepOut.nextY + 1.5);
          const floorSurface = Math.max(nextGround, nextRoof > -1e8 ? nextRoof : -1e9);
          state.py = Math.max(floorSurface + 0.45, Math.min(nextGround + 240, stepOut.nextY));
          state.speed = ability.jetSpeed;
          state.moveMag = Math.abs(ability.jetSpeed) > 0.4 ? 1 : 0;
          state.moveForwardAxis = ability.jetSpeed >= -0.2 ? 1 : -1;
          wasOnGround = false;
          prevJumpHeld = climbKey;

          if (stepOut.shouldAutoLand) {
            state.py = floorSurface;
            state.vy = 0;
            forceEndFlightInstant(true);
            combat.hudDirty = true;
            this.callbacks.onToast('Neo · Lądowanie', 'Kontrolowane zejście zakończone.');
          }
        } else {
          if (ability.transformMix > 0) {
            ability.transformMix = 0;
          }

          const jumpHeld = Boolean(keys.Space || this.input.jump);
          const jumpJustPressed = jumpHeld && !prevJumpHeld;
          prevJumpHeld = jumpHeld;
          this.input.jump = false;

          const sx = Math.sin(state.camYaw);
          const sz = Math.cos(state.camYaw);
          const rx = -sz;
          const rz = sx;
          let dirX = sx * my + rx * mx;
          let dirZ = sz * my + rz * mx;
          const mag = Math.hypot(dirX, dirZ);
          state.moveForwardAxis = my;
          state.moveMag = mag;

          const curFloorY = state.tower && tower ? tower.deck : groundAt(state.px, state.pz, state.py + 0.6);
          const isOnGround = state.py <= curFloorY + 0.06 && state.vy <= 0.5;
          let speedMult = 1.0;

          if (isWonderWoman) {
            const wwOut = stepWonderWomanMobility({
              dt,
              sprintRequested: sprint && !combat.aiming,
              isMoving: mag > 0.15,
              stamina: wonderWomanStamina,
              auraActive: ability.phase === 'active',
              onGround: isOnGround,
              jumpJustPressed,
              airJumpsUsed: wwAirJumpsUsed,
            });
            wonderWomanStamina = wwOut.stamina;
            wwSuperSprint = wwOut.isSuperSprinting;
            wwFovBoost = wwOut.fovBoostDeg;
            wwAirJumpsUsed = wwOut.airJumpsUsed;
            speedMult = wwOut.speedMultiplier;

            if (wwOut.triggeredJumpKind !== 'none') {
              state.vy = wwOut.jumpVy;
              const isDouble = wwOut.triggeredJumpKind === 'double';
              ambientAudio.playWonderWomanJump(isDouble);
              if (wwOut.jumpForwardBoost > 0 && mag > 0.1) {
                const invM = 1 / mag;
                ability.dashVx = dirX * invM * wwOut.jumpForwardBoost;
                ability.dashVz = dirZ * invM * wwOut.jumpForwardBoost;
                ability.dashTimer = 0.24;
              }
              if (isDouble) {
                spawnShockwaveRing(state.px, state.py + 0.08, state.pz, 4.4, '#f59e0b', 0.36);
                weaponFx.spawnImpactSparks(state.px, state.py + 0.15, state.pz, 10, 7);
              }
            }

            if (wwSuperSprint && isOnGround) {
              wwStepSparkTimer -= dt;
              if (wwStepSparkTimer <= 0) {
                wwStepSparkTimer = 0.085;
                const surf = terrain.surf(state.px, state.pz);
                const backX = mag > 0.1 ? -dirX / mag : -Math.sin(state.yaw);
                const backZ = mag > 0.1 ? -dirZ / mag : -Math.cos(state.yaw);
                emitWheelDust(state.px, state.py + 0.1, state.pz, backX, backZ, state.speed, surf);
                weaponFx.spawnImpactSparks(state.px, state.py + 0.14, state.pz, 3, 5);
              }
            } else {
              wwStepSparkTimer = 0;
            }
          } else {
            wwSuperSprint = false;
            wwFovBoost = 0;
          }

          if (isNeo) {
            if (jumpJustPressed) {
              if (isOnGround && neoWindupTimer <= 0) {
                neoWindupTimer = NEO_SUPER_JUMP_WINDUP_SEC;
              } else if (!isOnGround && state.py > curFloorY + 1.0 && !state.veh && !state.tower) {
                neoFlying = true;
                neoWindupTimer = 0;
                ability.phase = 'active';
                ability.remainingSec = 0;
                ability.jetSpeed = Math.max(8, Math.abs(state.speed));
                ability.jetPitch = 0.08;
                ability.jetBank = 0;
                state.vy = Math.max(state.vy, 9.5);
                ambientAudio.playSonicWhoosh(0.95);
                spawnShockwaveRing(state.px, state.py + 0.12, state.pz, 4.2, '#22c55e', 0.4);
                combat.hudDirty = true;
              }
            }
            if (neoWindupTimer > 0) {
              neoWindupTimer = Math.max(0, neoWindupTimer - dt);
              if (neoWindupTimer <= 0) {
                const launch = computeNeoSuperJumpLaunch(mag > 0.15, ability.phase === 'active');
                state.vy = launch.vy;
                ambientAudio.playNeoSuperJump();
                spawnShockwaveRing(state.px, curFloorY + 0.12, state.pz, launch.shockwaveRadius, '#22c55e', 0.46);
                weaponFx.spawnImpactSparks(state.px, curFloorY + 0.2, state.pz, 14, 9);
                if (launch.forwardBoost > 0 && mag > 0.1) {
                  const invM = 1 / mag;
                  ability.dashVx = dirX * invM * launch.forwardBoost;
                  ability.dashVz = dirZ * invM * launch.forwardBoost;
                  ability.dashTimer = 0.28;
                }
              }
            }
          } else {
            neoWindupTimer = 0;
          }

          const effectiveSprint = sprint && (!isWonderWoman || wwSuperSprint || wonderWomanStamina > 0.04);
          const baseFootSpd = isWonderWoman
            ? effectiveSprint
              ? 7.5 * speedMult
              : combat.aiming
                ? 2.4 * charSpec.walkMult
                : 3.6 * charSpec.walkMult * (ability.phase === 'active' ? 1.22 : 1.0)
            : effectiveSprint
              ? 7.5 * charSpec.sprintMult
              : combat.aiming
                ? 2.4 * charSpec.walkMult
                : 3.6 * charSpec.walkMult;
          const targetSpd = mag > 0.1 ? baseFootSpd * Math.min(1, mag) : 0;
          state.speed += (targetSpd - state.speed) * (1 - Math.exp(-9.8 * dt));

          if (ability.dashTimer > 0) {
            ability.dashTimer = Math.max(0, ability.dashTimer - dt);
            const dampFactor = Math.exp(-5.8 * dt);
            const stepDx = ability.dashVx * dt;
            const stepDz = ability.dashVz * dt;
            ability.dashVx *= dampFactor;
            ability.dashVz *= dampFactor;
            if (!state.tower) {
              resolveWorldCollision(state.px + stepDx, state.pz + stepDz, 0.35);
              state.px = pushOutBuf[0];
              state.pz = pushOutBuf[1];
            }
          }

          if (mag > 0.1) {
            dirX /= mag;
            dirZ /= mag;
            if (combat.aimTimer <= 0 && !this.input.fire && !combat.aiming) {
              let dYaw = Math.atan2(dirX, dirZ) - state.yaw;
              while (dYaw > Math.PI) dYaw -= Math.PI * 2;
              while (dYaw < -Math.PI) dYaw += Math.PI * 2;
              state.yaw += dYaw * (1 - Math.exp(-13 * dt));
            }
            if (combat.bipodDeployed && Math.abs(state.speed) > 1.2) {
              combat.bipodDeployed = false;
              weaponPack.setBipod(false);
            }

            if (state.tower && tower) {
              state.px = Math.max(tower.x - tower.half, Math.min(tower.x + tower.half, state.px + dirX * state.speed * dt));
              state.pz = Math.max(tower.z - tower.half, Math.min(tower.z + tower.half, state.pz + dirZ * state.speed * dt));
            } else {
              resolveWorldCollision(state.px + dirX * state.speed * dt, state.pz + dirZ * state.speed * dt, 0.35);
              state.px = pushOutBuf[0];
              state.pz = pushOutBuf[1];
            }
            state.walk += dt * state.speed * 2.4;
          }

          if (combat.aimTimer > 0 || this.input.fire || combat.aiming) {
            let dYaw = state.camYaw - state.yaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            state.yaw += dYaw * (1 - Math.exp(-19 * dt));
          }

          // Update Weapon FSM State cleanly with zero deadlocks
          if (combat.equipTimer > 0) combat.fsmState = 'equipping';
          else if (combat.boltTimer > 0) combat.fsmState = 'bolting';
          else if (combat.reloading) combat.fsmState = 'reloading';
          else if (combat.cooldown > 0 && this.input.fire) combat.fsmState = 'firing';
          else if (sprint && mag > 0.25 && combat.aimTimer <= 0) combat.fsmState = 'sprinting';
          else combat.fsmState = 'idle';

          const targetAimMix = combat.aimTimer > 0 || this.input.fire || combat.aiming ? 1 : 0.25;
          combat.aimMix += (targetAimMix - combat.aimMix) * (1 - Math.exp(-15 * dt));

          const floorY = state.tower && tower ? tower.deck : groundAt(state.px, state.pz, state.py + 0.6);
          if (!isWonderWoman && !isNeo && jumpJustPressed && state.py <= floorY + 0.02) {
            state.vy = 4.6;
          }
          const preStepVy = state.vy;
          state.vy -= 13 * dt;
          state.py += state.vy * dt;
          let onGroundNow = false;
          if (state.py <= floorY || (state.vy <= 0 && state.py - floorY < 0.3)) {
            state.py = floorY;
            state.vy = 0;
            onGroundNow = true;
          }
          if (!wasOnGround && onGroundNow && preStepVy < -10.5) {
            const landImpact = Math.min(1.2, Math.abs(preStepVy) / 18);
            if (isWonderWoman || isNeo) {
              spawnShockwaveRing(
                state.px,
                floorY + 0.08,
                state.pz,
                3.8 + landImpact * 2.4,
                isNeo ? '#22c55e' : '#f59e0b',
                0.42,
              );
              ambientAudio.playGroundShockwave(landImpact);
              weaponFx.spawnImpactSparks(state.px, floorY + 0.18, state.pz, 12, 8);
              state.impactT = Math.max(state.impactT, Math.min(0.28, 0.1 + landImpact * 0.14));
            }
          }
          wasOnGround = onGroundNow;

          // Foot IK, weapon grip IK & rig pose run once per rendered frame inside syncFrameVisuals()
        }
      };

      const camPosVec = new THREE.Vector3();
      const camLookVec = new THREE.Vector3();
      const tmpVec = new THREE.Vector3();
      let camRollCur = 0;
      let lastCsmFov = camera.fov;
      const wrapAngle = (a: number): number => {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
      };
      const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;
      const dampAngle = (cur: number, target: number, lambda: number, dt: number): number => {
        const diff = wrapAngle(target - cur);
        return cur + diff * (1 - Math.exp(-lambda * dt));
      };

      // Pre-allocated physics->render interpolation snapshot (eliminates 60/90/120 Hz fixed-step judder)
      const interp = {
        init: false,
        px: state.px,
        py: state.py,
        pz: state.pz,
        yaw: state.yaw,
        walk: state.walk,
        speed: state.speed,
        jetPitch: 0,
        jetBank: 0,
        transformMix: 0,
        gearMix: 1,
        afterburner: 0,
        veh: null as SimVehicle | null,
        vx: 0,
        vy: 0,
        vz: 0,
        vh: 0,
        vPitch: 0,
        vRoll: 0,
        vSteer: 0,
        vWheelSpin: 0,
      };
      let renderPx = state.px;
      let renderPy = state.py;
      let renderPz = state.pz;
      let renderYaw = state.yaw;
      let prevAppliedTransformMix = -1;

      const captureInterpPrev = () => {
        interp.init = true;
        interp.px = state.px;
        interp.py = state.py;
        interp.pz = state.pz;
        interp.yaw = state.yaw;
        interp.walk = state.walk;
        interp.speed = state.speed;
        interp.jetPitch = ability.jetPitch;
        interp.jetBank = ability.jetBank;
        interp.transformMix = ability.transformMix;
        interp.gearMix = ability.gearMix;
        interp.afterburner = ability.afterburner;
        const v = state.veh;
        interp.veh = v;
        if (v) {
          interp.vx = v.x;
          interp.vy = v.y;
          interp.vz = v.z;
          interp.vh = v.h;
          interp.vPitch = v.pitch;
          interp.vRoll = v.roll;
          interp.vSteer = v.steer;
          interp.vWheelSpin = v.wheelSpin;
        }
      };

      const consumeLookInput = () => {
        if (this.input.lookX || this.input.lookY) {
          const scopeScale = combat.scopeZoom === 8 ? 0.32 : combat.scopeZoom === 4 ? 0.52 : 1;
          const aimScale = combat.aiming && combat.scopeZoom === 0 ? 0.58 : 1;
          const sensScale = scopeScale * aimScale * userLookSensitivity;
          state.targetCamYaw -= this.input.lookX * 0.005 * sensScale;
          const minPitch = state.veh ? 0.05 : -0.45;
          state.targetCamPitch = Math.max(minPitch, Math.min(1.2, state.targetCamPitch + this.input.lookY * 0.004 * sensScale));
          state.dragT = state.veh ? 1.5 : 0.45;
          this.input.lookX = 0;
          this.input.lookY = 0;
        }
      };

      let lastHeliVisualT = 0;
      const syncFrameVisuals = (alpha: number, timeSec: number) => {
        const heliDt = lastHeliVisualT > 0 ? Math.max(0.001, Math.min(0.05, timeSec - lastHeliVisualT)) : 0.016;
        lastHeliVisualT = timeSec;
        for (let i = 0; i < helicopters.length; i++) {
          const hv = helicopters[i];
          if (hv === state.veh || !hv.heliRig) continue;
          const dSq = (hv.x - camera.position.x) ** 2 + (hv.z - camera.position.z) ** 2;
          if (dSq < 185 * 185) {
            hv.heliRig.stepVisual(heliDt, timeSec, hv.rotorRpm ?? 0, 0, 0, 0, Boolean(hv.searchlightOn), 0);
          }
        }

        const dx = state.px - interp.px;
        const dy = state.py - interp.py;
        const dz = state.pz - interp.pz;
        // Auto-snap on teleports, respawns, or vehicle transitions so models never streak across the world
        const snapped = !interp.init || interp.veh !== state.veh || dx * dx + dz * dz > 25 || dy * dy > 16;
        const t = snapped ? 1 : Math.max(0, Math.min(1, alpha));
        if (snapped) captureInterpPrev();

        const veh = state.veh;
        if (veh) {
          const isBike = veh.kind === 1;
          const isHeli = veh.kind === 2;
          const rx = interp.vx + (veh.x - interp.vx) * t;
          const ry = interp.vy + (veh.y - interp.vy) * t;
          const rz = interp.vz + (veh.z - interp.vz) * t;
          const rh = lerpAngle(interp.vh, veh.h, t);
          const rPitch = interp.vPitch + (veh.pitch - interp.vPitch) * t;
          const rRoll = interp.vRoll + (veh.roll - interp.vRoll) * t;
          const rSteer = interp.vSteer + (veh.steer - interp.vSteer) * t;
          const rSpin = interp.vWheelSpin + (veh.wheelSpin - interp.vWheelSpin) * t;
          applyVehicleVisual(veh, rx, ry, rz, rh, rPitch, rRoll, rSteer, rSpin);
          renderPx = rx;
          renderPy = ry;
          renderPz = rz;
          renderYaw = rh;
          if (!isBike && !isHeli) {
            const hx = Math.sin(rh);
            const hz = Math.cos(rh);
            const nightPow = sharedUniforms.night.value;
            playerHeadlight.position.set(rx + hx * 1.95, ry + 0.72, rz + hz * 1.95);
            playerHeadlightTarget.position.set(rx + hx * 26, ry - 0.65, rz + hz * 26);
            playerHeadlightTarget.updateMatrixWorld();
            playerHeadlight.intensity = 10.5 + nightPow * 28.0;
            const braking = Math.max(this.input.brake, keys.KeyS || keys.ArrowDown ? 1 : 0, Math.abs(veh.v) < 0.8 ? 0.65 : 0.3);
            (veh.mesh.userData.setLights as ((b: number, br: number) => void) | undefined)?.(
              0.95 + nightPow * 0.45,
              braking,
            );
          } else {
            playerHeadlight.intensity = 0;
          }
          if (isHeli && veh.heliRig) {
            const agl = Math.max(0, ry - Math.max(groundAt(rx, rz, ry + 1.5), roofTopAt(rx, rz, ry + 1.5)));
            const aimYawRel = wrapAngle(state.camYaw - rh);
            const aimPitchRel = THREE.MathUtils.clamp(state.camPitch - 0.18, -0.22, 0.55);
            veh.heliRig.stepVisual(
              heliDt,
              timeSec,
              veh.rotorRpm ?? 0,
              heliWep.barrelSpin,
              aimYawRel,
              aimPitchRel,
              Boolean(veh.searchlightOn),
              agl,
            );
            player.g.visible = false;
          } else if (isBike) {
            const rWalk = interp.walk + (state.walk - interp.walk) * t;
            player.g.visible = true;
            if (player.g.rotation.order !== 'XYZ') player.g.rotation.order = 'XYZ';
            player.g.position.set(rx, ry + 0.12, rz);
            player.g.rotation.set(0, rh, 0);
            player.ride(rWalk);
          } else {
            player.g.visible = false;
          }
          return;
        }
        playerHeadlight.intensity = 0;

        renderPx = interp.px + (state.px - interp.px) * t;
        renderPy = interp.py + (state.py - interp.py) * t;
        renderPz = interp.pz + (state.pz - interp.pz) * t;
        renderYaw = lerpAngle(interp.yaw, state.yaw, t);

        if (isIronManAirborne()) {
          const rJetPitch = interp.jetPitch + (ability.jetPitch - interp.jetPitch) * t;
          const rJetBank = interp.jetBank + (ability.jetBank - interp.jetBank) * t;
          const rTransform = interp.transformMix + (ability.transformMix - interp.transformMix) * t;
          const rBurner = interp.afterburner + (ability.afterburner - interp.afterburner) * t;
          const rSpeed = interp.speed + (state.speed - interp.speed) * t;
          player.g.visible = true;
          player.g.position.set(renderPx, renderPy, renderPz);
          if (player.g.rotation.order !== 'YXZ') player.g.rotation.order = 'YXZ';
          player.g.rotation.set(0, renderYaw, 0);
          player.setFlightState?.(
            rTransform,
            rJetPitch,
            rJetBank,
            Math.min(1, Math.abs(rSpeed) / 42),
            rBurner,
            timeSec,
          );
          player.pose(0, 0, 0, timeSec, 0, 0, combat.recoil, 0, 0);
          prevAppliedTransformMix = rTransform;
        } else {
          if (player.g.rotation.order !== 'XYZ') player.g.rotation.order = 'XYZ';
          player.g.rotation.x = 0;
          player.g.rotation.z = 0;
          if (prevAppliedTransformMix !== 0) {
            player.setFlightState?.(0, 0, 0, 0, 0, timeSec);
            prevAppliedTransformMix = 0;
          }
          const rWalk = interp.walk + (state.walk - interp.walk) * t;
          const rSpeed = interp.speed + (state.speed - interp.speed) * t;
          const aimPitch = -Math.max(-0.55, Math.min(0.65, state.camPitch - 0.14));

          // Two-Bone Foot IK offsets sampled once per rendered frame at interpolated boot positions
          const prx = Math.cos(renderYaw);
          const prz = -Math.sin(renderYaw);
          const footOffL = state.tower ? 0 : groundAt(renderPx - prx * 0.11, renderPz - prz * 0.11, renderPy + 0.6) - renderPy;
          const footOffR = state.tower ? 0 : groundAt(renderPx + prx * 0.11, renderPz + prz * 0.11, renderPy + 0.6) - renderPy;

          weaponPack.getLeftHandGripWorldPos(leftGripVec);
          if (state.cam === 2) {
            lookAtVec.copy(camera.position);
          } else {
            camera.getWorldDirection(aimDirVec);
            lookAtVec.copy(camera.position).addScaledVector(aimDirVec, 20);
          }

          const renderFloorY = state.tower && tower ? tower.deck : groundAt(renderPx, renderPz, renderPy + 0.6);
          const renderAgl = Math.max(0, renderPy - renderFloorY);
          const windupFrac = isNeo && neoWindupTimer > 0 ? Math.min(1, neoWindupTimer / NEO_SUPER_JUMP_WINDUP_SEC) : 0;
          const neoFlyActive = isNeoAirborne();
          player.setAirborneState?.({
            vy: state.vy,
            agl: renderAgl,
            isFlying: neoFlyActive,
            windup: windupFrac,
            pitchRad: neoFlyActive ? interp.jetPitch + (ability.jetPitch - interp.jetPitch) * t : 0,
            bankRad: neoFlyActive ? interp.jetBank + (ability.jetBank - interp.jetBank) * t : 0,
            speedNorm: Math.min(1, Math.abs(rSpeed) / (neoFlyActive ? 45 : 16)),
            time: timeSec,
          });

          player.g.visible = state.cam !== 1;
          player.g.position.set(renderPx, renderPy, renderPz);
          player.g.rotation.y = renderYaw;
          player.pose(
            rWalk,
            Math.min(1, Math.abs(rSpeed) / 3.2),
            Math.max(0, Math.min(1, (Math.abs(rSpeed) - 3.6) / 3.5)),
            timeSec,
            combat.aimMix,
            aimPitch,
            combat.recoil,
            footOffL,
            footOffR,
            leftGripVec,
            lookAtVec,
            isWonderWoman && wwSuperSprint ? 1 : 1 - combat.breathStamina,
          );
        }
      };

      const updateCamera = (dt: number, snap: boolean) => {
        if (snap) {
          interp.init = false;
          renderPx = state.px;
          renderPy = state.py;
          renderPz = state.pz;
          renderYaw = state.yaw;
        }
        const veh = state.veh;
        const jetAir = isAnyFlight();
        const jetMix = isIronMan ? ability.transformMix : isNeoAirborne() ? 1 : 0;
        const spd = Math.abs(state.speed);

        if (!state.isDraggingLook && state.dragT <= 0 && combat.aimTimer <= 0 && !this.input.fire && state.cam !== 2) {
          if (jetAir) {
            state.targetCamYaw = dampAngle(state.targetCamYaw, renderYaw, 4.8, dt);
          } else if (veh) {
            const vehAlignLambda = 2.6 + Math.min(3.5, spd * 0.16);
            state.targetCamYaw = dampAngle(state.targetCamYaw, renderYaw, vehAlignLambda, dt);
          } else if (state.moveMag > 0.1 && spd > 0.45 && state.moveForwardAxis >= -0.25) {
            const walkAlignLambda = state.moveForwardAxis > 0.15 ? 1.9 : 0.75;
            state.targetCamYaw = dampAngle(state.targetCamYaw, renderYaw, walkAlignLambda, dt);
          }
        }

        const isHeli = veh?.kind === 2;
        const baseTppDist = isHeli
          ? 11.4 + Math.min(3.5, spd * 0.05)
          : veh
            ? (veh.kind === 1 ? 5.2 : 8.2) + spd * 0.1
            : combat.aiming
              ? 2.55
              : charSpec.isMech
                ? 4.05
                : 3.75;
        const flightDist = 5.2 + Math.min(2.6, spd * 0.035);
        const targetDist =
          state.cam === 0
            ? THREE.MathUtils.lerp(baseTppDist, flightDist, jetMix)
            : state.cam === 1
              ? (jetAir ? 3.8 : isHeli ? 0.05 : veh ? 0.65 : 0.08)
              : state.cam === 2
                ? isHeli
                  ? 8.4
                  : THREE.MathUtils.lerp(charSpec.isMech ? 2.45 : 1.95, 3.6, jetMix)
                : 62;
        const targetPitch =
          state.cam === 3
            ? 1.15
            : state.cam === 2
              ? Math.max(-0.22, Math.min(0.45, state.targetCamPitch))
              : jetAir || isHeli
                ? Math.max(-0.28, Math.min(0.72, state.targetCamPitch))
                : state.targetCamPitch;
        const mechHeightOff = charSpec.isMech ? 0.16 : 0;
        const targetPivotY =
          renderPy +
          (jetAir
            ? 1.65
            : isHeli
              ? state.cam === 1
                ? 2.02
                : 2.15
              : veh
                ? 1.3
                : state.cam === 1
                    ? 1.66 + mechHeightOff
                    : state.cam === 2
                      ? 1.48 + mechHeightOff
                      : 1.54 + mechHeightOff);
        const targetShoulder = !veh && !jetAir && state.cam === 0 ? (combat.aiming ? 0.52 : 0.44) : 0;
        const targetAhead =
          state.cam === 2
            ? 0.02
            : state.cam === 1
              ? 12
              : jetAir || isHeli
                ? 6.4
                : 2.8 + (veh ? Math.min(3, spd * 0.09) : 0.45);
        const targetLookShoulder = !veh && !jetAir && state.cam === 0 ? 0.48 : 0;

        if (snap) {
          state.camYaw = state.targetCamYaw;
          state.camPitch = targetPitch;
          state.camDistCur = targetDist;
          state.camPivotYCur = targetPivotY;
          state.camShoulderCur = targetShoulder;
          state.camAheadCur = targetAhead;
          state.camLookShoulderCur = targetLookShoulder;
        } else {
          state.camYaw = dampAngle(state.camYaw, state.targetCamYaw, 20, dt);
          state.camPitch = THREE.MathUtils.damp(state.camPitch, targetPitch, 20, dt);
          state.camDistCur = THREE.MathUtils.damp(state.camDistCur, targetDist, 10, dt);
          state.camPivotYCur = THREE.MathUtils.damp(state.camPivotYCur, targetPivotY, 15, dt);
          state.camShoulderCur = THREE.MathUtils.damp(state.camShoulderCur, targetShoulder, 10, dt);
          state.camAheadCur = THREE.MathUtils.damp(state.camAheadCur, targetAhead, 10, dt);
          state.camLookShoulderCur = THREE.MathUtils.damp(state.camLookShoulderCur, targetLookShoulder, 10, dt);
        }

        const cy = Math.sin(state.camYaw);
        const cz = Math.cos(state.camYaw);
        const rx = -cz;
        const rz = cy;
        const cp = Math.cos(state.camPitch);
        const sp = Math.sin(state.camPitch);
        const dist = state.camDistCur;
        const pivotY = state.camPivotYCur;
        const shoulderOff = state.camShoulderCur;

        if (isHeli && state.cam === 1 && veh?.heliRig) {
          veh.heliRig.getCockpitEyeWorldPos(tmpVec);
        } else if (state.cam === 2) {
          // 360° Character Inspection centered directly on head/torso face
          tmpVec.set(renderPx - cy * cp * dist, pivotY + sp * dist, renderPz - cz * cp * dist);
        } else {
          tmpVec.set(
            renderPx + rx * shoulderOff - cy * cp * dist,
            pivotY + sp * dist,
            renderPz + rz * shoulderOff - cz * cp * dist,
          );
        }

        let clipped = false;
        if (state.cam !== 3 && state.cam !== 1 && !state.tower) {
          const t = rayClipCamera(renderPx, pivotY, renderPz, tmpVec.x, tmpVec.y, tmpVec.z);
          if (t < 1) {
            clipped = true;
            tmpVec.set(
              renderPx + (tmpVec.x - renderPx) * t,
              pivotY + (tmpVec.y - pivotY) * t,
              renderPz + (tmpVec.z - renderPz) * t,
            );
          }
        }
        const minCamY = terrain.h(tmpVec.x, tmpVec.z) + (state.cam === 2 ? 0.35 : 0.7);
        if (!state.tower && tmpVec.y < minCamY) tmpVec.y = minCamY;

        if (snap || (isHeli && state.cam === 1)) camPosVec.copy(tmpVec);
        else camPosVec.lerp(tmpVec, 1 - Math.exp(-(clipped ? 24 : 16) * dt));

        if (state.cam !== 3 && state.cam !== 1 && !state.tower && pointInsideBuilding(camPosVec.x, camPosVec.z, camPosVec.y).hit) {
          camPosVec.copy(tmpVec);
        }
        if (state.impactT > 0) {
          camPosVec.y += Math.sin(state.impactT * 70) * state.impactT * 0.32;
        }

        if (state.cam === 2) {
          tmpVec.set(renderPx, pivotY + 0.04, renderPz);
        } else if (state.cam === 1) {
          if (isHeli && veh?.heliRig) {
            tmpVec.set(camPosVec.x + cy * cp * 24, camPosVec.y - sp * 24, camPosVec.z + cz * cp * 24);
          } else {
            tmpVec.set(renderPx + cy * cp * 20, pivotY - sp * 20, renderPz + cz * cp * 20);
          }
        } else {
          tmpVec.set(
            renderPx + rx * state.camLookShoulderCur + cy * state.camAheadCur,
            pivotY - (veh ? 0 : 0.08),
            renderPz + rz * state.camLookShoulderCur + cz * state.camAheadCur,
          );
        }
        if (snap || (isHeli && state.cam === 1)) camLookVec.copy(tmpVec);
        else camLookVec.lerp(tmpVec, 1 - Math.exp(-18 * dt));

        const footSprintBoost =
          !veh && !jetAir && !combat.aiming && state.cam === 0
            ? Math.max(0, Math.min(4.2, (spd - 4.0) * 1.15)) + wwFovBoost
            : 0;
        const targetFov = jetAir
          ? 64 + Math.min(15, Math.max(0, spd - 12) * 0.24)
          : veh
            ? 60 + Math.min(9.5, spd * 0.16)
              : state.cam === 1
                ? combat.aiming
                  ? 36
                  : 62
                : combat.aiming
                  ? 44
                  : 56 + footSprintBoost;
        if (Math.abs(targetFov - camera.fov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 9, dt);
          camera.updateProjectionMatrix();
          // Rebuild CSM shadow frustums only on meaningful FOV deltas (>= 0.85°) to eliminate sprint/accel micro-hitches
          if (Math.abs(camera.fov - lastCsmFov) >= 0.85 || Math.abs(targetFov - camera.fov) <= 0.06) {
            lastCsmFov = camera.fov;
            csm.updateFrustums();
          }
        }
        const targetRoll = jetAir && state.cam === 0
          ? THREE.MathUtils.clamp(-ability.jetBank * 0.16, -0.09, 0.09)
          : veh && state.cam === 0
            ? Math.max(-0.024, Math.min(0.024, -veh.steer * Math.min(1, spd / 22) * 0.045))
            : 0;
        camRollCur = snap ? 0 : THREE.MathUtils.damp(camRollCur, targetRoll, 8, dt);
        camera.position.copy(camPosVec);
        camera.lookAt(camLookVec);
        if (Math.abs(camRollCur) > 0.0002) {
          camera.rotation.z += camRollCur;
        }
      };

      const updateShadowTarget = () => {
        camera.updateMatrixWorld();
        csm.update();
      };

      this.teleportFn = (tx, tz, yaw, label) => {
        forceEndFlightInstant(false);
        state.tower = false;
        const nearSeg = net.drive.nearest(tx, tz, 22);
        let destX = tx;
        let destZ = tz;
        let destYaw = yaw;
        if (nearSeg >= 0) {
          const s = net.drive.s;
          const off = nearSeg * 5;
          destX = s[off] + (s[off + 2] - s[off]) * net.drive.nt;
          destZ = s[off + 1] + (s[off + 3] - s[off + 1]) * net.drive.nt;
          if (destYaw === undefined) {
            destYaw = Math.atan2(s[off + 2] - s[off], s[off + 3] - s[off + 1]);
          }
        }
        resolveWorldCollision(destX, destZ, state.veh ? 1.2 : 0.4);
        const rx = pushOutBuf[0];
        const rz = pushOutBuf[1];
        const ry = groundAt(rx, rz, 1e9);
        state.px = rx;
        state.pz = rz;
        state.py = ry;
        state.vy = 0;
        state.speed = 0;
        if (destYaw !== undefined) {
          state.yaw = destYaw;
          state.camYaw = destYaw;
          state.targetCamYaw = destYaw;
        }
        if (state.veh) {
          state.veh.x = rx;
          state.veh.z = rz;
          state.veh.y = ry;
          state.veh.v = 0;
          if (destYaw !== undefined) state.veh.h = destYaw;
          syncVehicleTransform(state.veh, 1);
        } else {
          player.g.position.set(rx, ry, rz);
          player.g.rotation.y = state.yaw;
        }
        updateCamera(0.016, true);
        updateAllVisibility(rx, rz);
        veg.update(rx, rz);
        lastVegX = rx;
        lastVegZ = rz;
        chunkTimer = 0.14;
        this.callbacks.onToast('Teleportacja GPS', label || `${getPlaceName(rx, rz)} ${getStreetName(rx, rz)}`);
      };

      this.startFn = () => {
        state.started = true;
        state.paused = false;
        prevTime = performance.now();
        accum = 0;
        drsWarmupSec = 1.0;
        updateAllVisibility(state.px, state.pz);
        veg.update(state.px, state.pz);
        lastVegX = state.px;
        lastVegZ = state.pz;
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          const vdx = v.x - state.px;
          const vdz = v.z - state.pz;
          v.mesh.visible = v === state.veh || vdx * vdx + vdz * vdz < 185 * 185;
        }
        updateCamera(0.016, true);
        ambientAudio.setPaused(false);
        ambientAudio.start();
        scheduleNext();
      };
      this.setPausedFn = (paused: boolean) => {
        if (state.paused === paused) return;
        state.paused = paused;
        ambientAudio.setPaused(paused);
        if (paused) {
          clearHeldInputs();
          accum = 0;
          if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
          }
          if (this.timeoutId !== null) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
          }
        } else {
          prevTime = performance.now();
          accum = 0;
          drsWarmupSec = 0.8;
          scheduleNext();
        }
      };
      this.setQualityProfileFn = (id: QualityProfileId) => {
        activeProfileId = id;
        activePreset = resolvePreset(id);
        activeDetailDist = activePreset.detailDist;
        chunkVisRadius = isSoftwareGl
          ? Math.min(680, activePreset.far)
          : isMobile
            ? Math.min(1050, activePreset.far)
            : activePreset.far;

        const targetShadow = isSoftwareGl ? 512 : isMobile ? Math.min(1024, activePreset.shadow) : activePreset.shadow;
        renderer.shadowMap.enabled = targetShadow > 0;
        csm.maxFar = isMobile || isSoftwareGl ? Math.min(110, activePreset.csmMaxFar) : activePreset.csmMaxFar;
        for (let i = 0; i < csm.lights.length; i++) {
          const l = csm.lights[i];
          if (l.shadow.mapSize.x !== targetShadow) {
            l.shadow.mapSize.set(targetShadow, targetShadow);
            if (l.shadow.map) {
              l.shadow.map.dispose();
              l.shadow.map = null;
            }
          }
        }
        camera.far = Math.max(activePreset.far + 400, 12500);
        camera.updateProjectionMatrix();
        scopeCam.far = activePreset.far + 400;
        scopeCam.updateProjectionMatrix();
        csm.updateFrustums();
        const curP = LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length];
        const fogMult =
          curP.night >= 0.85 ? 0.92 : curP.night >= 0.42 ? 0.66 : curP.night >= 0.15 ? 0.72 : 0.6;
        const nextFogDen = fogMult / activePreset.far;
        (scene.fog as THREE.FogExp2).density = nextFogDen;
        veg.setFog(curP.fog, nextFogDen);
        envFx.setFog(curP.fog, nextFogDen);
        fauna.setFog(curP.fog, nextFogDen);

        const postCfg = resolvePostConfig(id);
        postPipeline?.configure(postCfg.tier, postCfg.ao, postCfg.smaa);
        postPipeline?.setLightingPreset(LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length]);
        state.post = postCfg.tier !== 'off';

        veg.setDistances(activePreset.near, activePreset.tfar);
        veg.update(camera.position.x, camera.position.z);
        state.grassScale = 1.0;
        envFx.setQualityCaps(activePreset.grass, activePreset.flowers);
        envFx.setDensity(1.0);
        fauna.setDensity(1.0);
        props.setMaxLights(activePreset.lights);
        updateAllVisibility(camera.position.x, camera.position.z);

        const bounds = computeDprBounds(id, activePreset);
        minDpr = bounds.minDpr;
        maxDpr = bounds.maxDpr;
        currentPx = bounds.initialDpr;
        applyRenderScale(currentPx);
        overBudgetSec = 0;
        stableSec = 0;
        drsCooldown = 1.5;
        drsWarmupSec = 0.8;
      };
      this.cycleTimeFn = () => {
        applyLightingPreset((state.time + 1) % LIGHTING_PRESETS.length, false);
      };
      const CAM_LABELS: Record<CameraMode, string> = {
        0: 'TPP Taktyczna',
        1: 'FPP / Celownik',
        2: 'Inspekcja 360°',
        3: 'Lotnicza',
      };

      this.cycleCamFn = () => {
        state.cam = ((state.cam + 1) % 4) as CameraMode;
        combat.hudDirty = true;
        this.callbacks.onToast('Kamera', CAM_LABELS[state.cam]);
      };
      this.selectWeaponFn = (id: WeaponId) => {
        switchWeapon(id);
      };
      this.reloadFn = () => {
        startReload();
      };
      this.toggleBipodFn = () => {
        toggleBipod();
      };
      this.cycleScopeFn = () => {
        cycleScope();
      };

      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        ambientAudio.unlock();
        keys[e.code] = true;
        if (e.code === 'KeyE') this.input.act = true;
        if (e.code === 'KeyF') {
          if ((isIronMan && !state.veh) || isHeliActive()) this.input.jetMissile = true;
          else this.input.act = true;
        }
        if (e.code === 'KeyL' && isHeliActive()) {
          this.input.heliSearchlight = true;
        }
        if (e.code === 'KeyQ') {
          if (isHeliActive()) this.input.jetMissile = true;
          else this.input.abilityToggle = true;
        }
        if (e.code === 'KeyC') this.input.camNext = true;
        if (e.code === 'KeyT') this.input.timeNext = true;
        if (e.code === 'KeyR') this.input.reload = true;
        if (e.code === 'KeyB') this.input.bipodToggle = true;
        if (e.code === 'KeyZ') this.input.scopeCycle = true;
        if (e.code === 'Digit1') this.input.selectWeapon = 0;
        if (e.code === 'Digit2') this.input.selectWeapon = 1;
        if (e.code === 'Digit3') this.input.selectWeapon = 2;
        if (e.code === 'Digit4') this.input.selectWeapon = 3;
        if (e.code === 'Digit5') this.input.selectWeapon = 4;
        if (e.code === 'Digit6') this.input.selectWeapon = 5;
        if (e.code === 'Digit7') this.input.selectWeapon = 6;
        if (e.code === 'Digit8') this.input.selectWeapon = 7;
        if (e.code === 'Digit9') this.input.selectWeapon = 8;
        if (e.code === 'Digit0') this.input.selectWeapon = 9;
        if (e.code === 'KeyP' && !isSoftwareGl && postPipeline) {
          if (postPipeline.getTier() !== 'off') {
            postPipeline.configure('off', false, false);
            state.post = false;
            this.callbacks.onToast('Efekty', 'Tryb bezpośredni Direct PBR (bez post-processingu)');
          } else {
            const targetCfg = resolvePostConfig(activeProfileId === 'low' ? 'high' : activeProfileId);
            postPipeline.configure(targetCfg.tier, targetCfg.ao, targetCfg.smaa);
            postPipeline.setLightingPreset(LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length]);
            state.post = targetCfg.tier !== 'off';
            this.callbacks.onToast(
              'Efekty',
              targetCfg.tier === 'full' ? 'Filmowy post-processing PBR (GTAO + Bloom + SMAA)' : 'Lekki post-processing (SMAA + Grading)',
            );
          }
        }
        if (e.code === 'F9') {
          e.preventDefault();
          applyTerrainDebug(!terrainDebugActive, true);
          return;
        }
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      };
      const onKeyUp = (e: KeyboardEvent) => {
        keys[e.code] = false;
      };
      const clearHeldInputs = () => {
        for (const k of Object.keys(keys)) keys[k] = false;
        state.isDraggingLook = false;
        this.input.mx = 0;
        this.input.my = 0;
        this.input.gas = 0;
        this.input.brake = 0;
        this.input.fire = false;
        this.input.aim = false;
        this.input.jump = false;
        this.input.sprint = false;
        this.input.jetMissile = false;
        this.input.jetDescend = false;
        this.input.jetBoost = false;
        this.input.heliSearchlight = false;
        dragPointerId = -1;
        firePointerId = -1;
      };

      const onBlur = () => {
        clearHeldInputs();
      };

      const canvas = renderer.domElement;
      let dragPointerId = -1;
      let firePointerId = -1;
      let queuedFire = false;
      let lastPointerX = 0;
      let lastPointerY = 0;
      const onPointerDown = (e: PointerEvent) => {
        if (document.activeElement && document.activeElement !== document.body) {
          (document.activeElement as HTMLElement).blur?.();
        }
        window.focus();
        ambientAudio.unlock();
        const isMouseLeft = e.pointerType === 'mouse' && e.button === 0;
        const isMouseRight = e.pointerType === 'mouse' && e.button === 2;
        if (isMouseLeft && state.started && !state.paused && (!state.veh || isHeliActive())) {
          firePointerId = e.pointerId;
          this.input.fire = true;
          queuedFire = true;
        }
        if (isMouseRight && state.started && !state.paused && (!state.veh || isHeliActive())) {
          if ((isIronMan && !state.veh) || isHeliActive()) {
            this.input.jetMissile = true;
          } else {
            this.input.aim = true;
            if (combat.activeWeapon === 5) cycleScope();
          }
        }
        // Single-ID camera pointer lock: prevent a second finger from stealing & snapping the camera
        if (dragPointerId !== -1 && dragPointerId !== e.pointerId) return;
        dragPointerId = e.pointerId;
        state.isDraggingLook = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        try {
          canvas.setPointerCapture(dragPointerId);
        } catch {
          // ignore
        }
      };
      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerId !== dragPointerId) return;
        const rawDx = e.clientX - lastPointerX;
        const rawDy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        // Clamp isolated wake/resume spikes so camera never whips violently
        const dx = Math.max(-110, Math.min(110, rawDx));
        const dy = Math.max(-110, Math.min(110, rawDy));
        if (e.pointerType === 'touch') {
          // Touch-calibrated turn speed with gentle flick acceleration (precise slowly, effortless 180 deg swipe)
          const stepDist = Math.hypot(dx, dy);
          const accel = 1 + Math.min(0.65, stepDist / 46);
          this.input.lookX += dx * 1.68 * accel;
          this.input.lookY += dy * 1.22 * (1 + Math.min(0.35, stepDist / 60));
        } else {
          this.input.lookX += dx;
          this.input.lookY += dy;
        }
      };
      const onPointerEnd = (e: PointerEvent) => {
        if (e.pointerId === firePointerId) {
          firePointerId = -1;
          this.input.fire = false;
        }
        if (e.pointerType === 'mouse' && e.button === 2) {
          this.input.aim = false;
        }
        if (e.pointerId === dragPointerId) {
          dragPointerId = -1;
          state.isDraggingLook = false;
        }
      };
      const onWheel = (e: WheelEvent) => {
        if (!state.started || state.paused || state.veh) return;
        const dir = e.deltaY > 0 ? 1 : -1;
        this.input.selectWeapon = ((combat.activeWeapon + dir + 10) % 10) as WeaponId;
      };
      const onContextMenu = (e: MouseEvent) => e.preventDefault();

      const applyRenderScale = (px: number) => {
        currentPx = px;
        renderer.setPixelRatio(px);
        renderer.setSize(getW(), getH(), false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        if (postPipeline) {
          renderer.getDrawingBufferSize(drawSize);
          postPipeline.setSize(drawSize.x, drawSize.y);
        }
        dustUniforms.uScale.value = Math.max(1, renderer.domElement.height) * 0.45;
      };

      let resizeRaf = 0;
      let lastResizeW = getW();
      let lastResizeH = getH();
      const applyResizeNow = () => {
        resizeRaf = 0;
        if (this.disposed) return;
        const w = Math.max(1, getW());
        const h = Math.max(1, getH());
        if (w === lastResizeW && h === lastResizeH) return;
        lastResizeW = w;
        lastResizeH = h;
        renderer.setPixelRatio(currentPx);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        csm.updateFrustums();
        if (postPipeline) {
          renderer.getDrawingBufferSize(drawSize);
          postPipeline.setSize(drawSize.x, drawSize.y);
        }
        dustUniforms.uScale.value = Math.max(1, renderer.domElement.height) * 0.45;
      };
      const onResize = () => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(applyResizeNow);
      };
      const onOrientationChange = () => {
        lastResizeW = 0;
        lastResizeH = 0;
        onResize();
      };

      const scheduleNext = () => {
        if (!this.disposed && !state.paused && !document.hidden && !contextLost) {
          if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
          }
          if (this.timeoutId !== null) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
          }
          afterDraw(tick);
        }
      };

      const onVisibilityChange = () => {
        if (document.hidden) {
          clearHeldInputs();
          accum = 0;
          if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
          }
          if (this.timeoutId !== null) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
          }
        } else {
          prevTime = performance.now();
          accum = 0;
          drsWarmupSec = 0.8;
          if (!state.paused && !contextLost) {
            scheduleNext();
          }
        }
      };

      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
        renderer.debug.checkShaderErrors = false;
        clearHeldInputs();
        accum = 0;
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
        if (this.timeoutId !== null) {
          clearTimeout(this.timeoutId);
          this.timeoutId = null;
        }
        ambientAudio.setPaused(true);
        this.callbacks.onContextLost?.(true);
        this.callbacks.onToast('WebGL', 'Kontekst graficzny został utracony…');
      };
      const onContextRestored = () => {
        contextLost = false;
        renderer.debug.checkShaderErrors = true;
        prevTime = performance.now();
        accum = 0;
        drsWarmupSec = 1.0;
        ambientAudio.setPaused(state.paused);
        this.callbacks.onContextLost?.(false);
        this.callbacks.onToast('WebGL', 'Przywrócono renderowanie sceny 3D');
        if (!state.paused && !document.hidden) scheduleNext();
      };

      glRes.canvas.removeEventListener('webglcontextlost', onBootContextLost, false);
      if (bootContextLost || glRes.context.isContextLost()) {
        contextLost = true;
        this.callbacks.onContextLost?.(true);
        return;
      }

      const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
      resizeObs?.observe(this.container);
      window.visualViewport?.addEventListener('resize', onResize);
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onOrientationChange);
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerEnd);
      canvas.addEventListener('pointercancel', onPointerEnd);
      canvas.addEventListener('lostpointercapture', onPointerEnd);
      canvas.addEventListener('wheel', onWheel, { passive: true });
      canvas.addEventListener('contextmenu', onContextMenu);
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);

      this.cleanupFns.push(() => {
        if (resizeRaf) {
          cancelAnimationFrame(resizeRaf);
          resizeRaf = 0;
        }
        resizeObs?.disconnect();
        window.visualViewport?.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onOrientationChange);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerEnd);
        canvas.removeEventListener('pointercancel', onPointerEnd);
        canvas.removeEventListener('lostpointercapture', onPointerEnd);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('contextmenu', onContextMenu);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        cityAi.dispose();
        orthoLoader.dispose();
        entityTex.dispose();
        facadeTex.dispose();
        detailTex.dispose();
        photoGrass.dispose();
        fauna.dispose();
        veg.dispose();
        props.dispose();
        envFx.dispose();
        natureAtlases.dispose();
        groundTex.dispose();
        heightTex.dispose();
        envTarget?.dispose();
        pmremGen.dispose();
        postPipeline?.dispose();
        csm.remove();
        csm.dispose();
        THREE.ShaderChunk.lights_fragment_begin = origLightsFragBegin;
        THREE.ShaderChunk.lights_pars_begin = origLightsParsBegin;
        ambientAudio.dispose();
        scene.traverse((obj) => {
          if (obj.userData && obj.userData.proceduralBody) {
            obj.userData.disposed = true;
          }
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
            else mesh.material.dispose();
          }
        });
        disposeVehicleAssetCache();
        disposeFoliageAssetCache();
        disposeWorldPackCache();
        renderer.dispose();
        if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
      });

      await yieldFrame(0.95, 'Kompilacja shaderów PBR i przygotowanie sceny…');
      if (this.disposed) return;

      registerCsmObject(scene);

      const centerY = terrain.h(0, 0);
      camera.position.set(140, centerY + 170, 240);
      camera.lookAt(0, centerY, 0);
      updateShadowTarget();
      mainSky.position.copy(camera.position);
      mainSkyVeil.position.copy(camera.position);
      veg.update(camera.position.x, camera.position.z);
      envFx.update(camera.position, [0, 1, 0], renderer.domElement.height);
      fauna.update(camera.position, 0);

      if (!isSoftwareGl && !bootContextLost && !glRes.context.isContextLost()) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // Continue smoothly
        }
      }
      if (this.disposed) return;

      await yieldFrame(0.99, 'Uruchamianie sceny 3D…');
      if (this.disposed) return;

      const particleMixForSurf = (x: number, z: number): [number, number, number] => {
        const s = terrain.surf(x, z);
        if (s === Surf.FOREST || s === Surf.SCRUB) return [1, 0.2, 0];
        if (
          s === Surf.MEADOW ||
          s === Surf.FIELD ||
          s === Surf.GRASS ||
          s === Surf.PARK ||
          s === Surf.WETLAND ||
          s === Surf.FARM
        )
          return [0.15, 1, 0.1];
        return [0.1, 0.15, 1];
      };

      const audioProbes: Array<[number, number, number]> = [[0, 0, 2.5]];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        audioProbes.push([Math.cos(a) * 16, Math.sin(a) * 16, 1.2]);
        audioProbes.push([Math.cos(a + 0.39) * 40, Math.sin(a + 0.39) * 40, 0.7]);
      }
      const audioProbeTotalW = audioProbes.reduce((acc, p) => acc + p[2], 0);
      const ambientZones: AmbientZones = {
        water: 0,
        stream: 0,
        forest: 0,
        meadow: 0.25,
        wind: 0.25,
        night: 0,
        birdActivity: 0.72,
        speed: 0,
        inCar: false,
      };
      const sampleAmbientZones = (px: number, py: number, pz: number) => {
        let waterScore = 0;
        let forestScore = 0;
        let meadowScore = 0;
        let urbanScore = 0;
        for (let i = 0; i < audioProbes.length; i++) {
          const [dx, dz, w] = audioProbes[i];
          const s = terrain.surf(px + dx, pz + dz);
          if (s === Surf.WATER) waterScore += w;
          else if (s === Surf.WETLAND) {
            waterScore += w * 0.45;
            meadowScore += w * 0.75;
          } else if (s === Surf.FOREST) forestScore += w;
          else if (s === Surf.SCRUB) forestScore += w * 0.72;
          else if (s === Surf.PARK || s === Surf.ALLOT || s === Surf.CEMETERY) {
            forestScore += w * 0.55;
            meadowScore += w * 0.45;
          } else if (s === Surf.MEADOW || s === Surf.GRASS || s === Surf.FIELD || s === Surf.FARM) {
            meadowScore += w;
          } else if (s === Surf.BUILDING || s === Surf.ROAD || s === Surf.PAVED || s === Surf.PARKING) {
            urbanScore += w;
          }
        }
        const stIdx = streamGrid.nearest(px, pz, 75);
        const streamProx = stIdx >= 0 ? Math.max(0, 1 - streamGrid.nd / 75) : 0;
        const isRiver = stIdx >= 0 && streamGrid.s[stIdx * 5 + 4] > 0.8;
        const waterArea = Math.min(1, (waterScore / audioProbeTotalW) * 2.4);

        ambientZones.water = Math.max(waterArea, streamProx * (isRiver ? 1 : 0.78));
        ambientZones.stream = Math.max(streamProx, waterArea * 0.42);
        ambientZones.forest = Math.min(1, (forestScore / audioProbeTotalW) * 1.45);
        ambientZones.meadow = Math.min(1, (meadowScore / audioProbeTotalW) * 1.35);

        const altBoost = Math.max(0, Math.min(0.65, (py - 232) / 70)) + (state.tower ? 0.35 : 0);
        const openness = Math.max(0.25, 1 - (urbanScore / audioProbeTotalW) * 0.45);
        ambientZones.wind = Math.min(1, 0.22 * openness + altBoost + ambientZones.meadow * 0.22 + ambientZones.forest * 0.14);

        const preset = LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length];
        ambientZones.night = preset.night;
        ambientZones.birdActivity = preset.night >= 0.8 ? 0 : preset.el <= 20 && preset.el >= 10 ? 1 : preset.el < 10 ? 0.45 : 0.72;
        ambientZones.speed = Math.abs(state.speed);
        ambientZones.inCar = Boolean(state.veh && state.veh.kind === 0);
      };

      const vehicleMarkersPool: VehicleMarker[] = vehicles.map((v) => ({
        x: v.x,
        z: v.z,
        name: v.name,
        kind: v.kind,
      }));

      const buildHudSnapshot = (): HudSnapshot => {
        let hint = '';
        if (state.tower) {
          hint = 'E — zejdź z wieży';
        } else if (!state.veh) {
          for (let i = 0; i < vehicles.length; i++) {
            const v = vehicles[i];
            const enterR = v.kind === 2 ? 5.6 : 4.2;
            const dx = v.x - state.px;
            const dz = v.z - state.pz;
            if (dx * dx + dz * dz < enterR * enterR) {
              hint = `E — wsiądź: ${v.name}`;
              break;
            }
          }
          if (!hint) {
            const trafficNear = cityAi.findNearestTrafficCar(state.px, state.pz, 4.6);
            if (trafficNear) {
              const spec = getVehicleSlotSpec(trafficNear.car.mesh.userData.modelId as string);
              hint = `E — przejmij auto: ${spec?.displayName || 'Auto z ulicy'}`;
            }
          }
          if (!hint && tower) {
            const tdx = tower.x - state.px;
            const tdz = tower.z - state.pz;
            if (tdx * tdx + tdz * tdz < 49) {
              hint = 'E — wejdź na wieżę widokową';
            }
          }
        }

        const ll = worldToLatLon(state.px, state.pz);
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          const m = vehicleMarkersPool[i];
          if (m) {
            m.x = v.x;
            m.z = v.z;
          } else {
            vehicleMarkersPool.push({ x: v.x, z: v.z, name: v.name, kind: v.kind });
          }
        }
        vehicleMarkersPool.length = vehicles.length;

        const preset = LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length];
        const spec = WEAPON_SPECS[combat.activeWeapon];
        const spreadVal = Math.min(
          1,
          combat.recoil * 0.45 + Math.abs(state.speed) * 0.045 + combat.spreadBloom * 10,
        );
        const activeHeli = state.veh?.kind === 2 ? state.veh : null;
        const heliFloorY = activeHeli
          ? Math.max(groundAt(activeHeli.x, activeHeli.z, activeHeli.y + 1.6), roofTopAt(activeHeli.x, activeHeli.z, activeHeli.y + 1.6))
          : 0;
        const heliAgl = activeHeli ? Math.max(0, Math.round(activeHeli.y - heliFloorY)) : 0;
        return {
          place: getPlaceName(state.px, state.pz),
          street: getStreetName(state.px, state.pz),
          lat: ll.lat,
          lon: ll.lon,
          alt: Math.round(state.py),
          kmh: Math.round(Math.abs(state.speed) * 3.6),
          vehicleLabel: isIronManAirborne()
            ? ability.phase === 'landing'
              ? 'Iron Man · Lądowanie'
              : Math.abs(ability.jetSpeed) < 7
                ? 'Iron Man · Zawis'
                : ability.afterburner > 0.85
                  ? 'Iron Man · Dopalacz'
                  : 'Iron Man · Lot'
            : isNeoAirborne()
              ? Math.abs(ability.jetSpeed) < 6
                ? 'Neo · Zawis'
                : Math.abs(ability.jetSpeed) > 48
                  ? 'Neo · Dopalacz'
                  : 'Neo · Lot'
              : activeHeli
                ? heliAgl <= 0
                  ? 'AH-1Z · Postój'
                  : Math.abs(activeHeli.v) < 7
                    ? 'AH-1Z · Zawis'
                    : 'AH-1Z Super Cobra'
                : state.veh
                  ? state.veh.name
                  : isIronMan
                    ? 'Mark VII · Pieszo'
                    : isWonderWoman && wwSuperSprint
                      ? 'Super Sprint'
                      : 'pieszo',
          hint: isAnyFlight() ? '' : hint,
          px: state.px,
          pz: state.pz,
          yaw: state.yaw,
          timeIndex: state.time,
          timeName: preset.n,
          camMode: state.cam,
          camLabel: CAM_LABELS[state.cam],
          fps: Math.round(state.fps),
          frameTimeMs: Number(state.frameTimeMs.toFixed(1)),
          renderScale: Number(currentPx.toFixed(2)),
          postTier: postPipeline ? postPipeline.getTier() : 'off',
          aoActive: postPipeline ? postPipeline.isAoEnabled() : false,
          qualityProfile: activeProfileId,
          playerHp: Math.round(state.playerHp),
          playerMaxHp,
          wonderWomanStamina: isWonderWoman ? Number(wonderWomanStamina.toFixed(2)) : undefined,
          neoFlying: isNeoAirborne(),
          isWonderWomanSprinting: isWonderWoman && wwSuperSprint,
          neoWindupActive: isNeo && neoWindupTimer > 0,
          bustedBannerT: state.bustedBannerT > 0.01 ? Number(state.bustedBannerT.toFixed(2)) : 0,
          ability: {
            characterId: charSpec.id,
            characterName: charSpec.name,
            role: charSpec.shortRole,
            abilityName: charSpec.abilityName,
            phase: ability.phase,
            remainingSec: Number(ability.remainingSec.toFixed(1)),
            durationSec: charSpec.abilityDurationSec,
            cooldownSec: Number(ability.cooldownSec.toFixed(1)),
            cooldownTotalSec: charSpec.abilityCooldownSec,
            transformMix: Number(ability.transformMix.toFixed(3)),
            altitudeAgl: Math.max(0, Math.round(state.py - groundAt(state.px, state.pz, 1e9))),
            radarScanActive: false,
            canToggleOff: charSpec.abilityCanToggleOff,
            accentHex: charSpec.accentHex,
          },
          ironman: isIronMan
            ? {
                mode:
                  ability.phase === 'landing'
                    ? 'landing'
                    : ability.afterburner > 0.82
                      ? 'afterburner'
                      : Math.abs(ability.jetSpeed) < 7
                        ? 'hover'
                        : 'cruise',
                pitchRad: Number(ability.jetPitch.toFixed(3)),
                bankRad: Number(ability.jetBank.toFixed(3)),
                repulsorHeat: Number(ironManWep.repulsorHeat.toFixed(3)),
                repulsorOverheated: ironManWep.repulsorOverheated,
                unibeamReady: ironManWep.unibeamCooldown <= 0.02,
                unibeamCooldown: Number(ironManWep.unibeamCooldown.toFixed(1)),
                unibeamMaxCooldown: UNIBEAM_COOLDOWN_SEC,
                unibeamProgress: Number(
                  Math.max(0, Math.min(1, 1 - ironManWep.unibeamCooldown / UNIBEAM_COOLDOWN_SEC)).toFixed(2),
                ),
              }
            : undefined,
          heli: activeHeli
            ? {
                mode:
                  heliAgl <= 0
                    ? 'parked'
                    : (activeHeli.vy ?? 0) < -1.2 && heliAgl < 10
                      ? 'landing'
                      : Math.abs(activeHeli.v) < 7
                        ? 'hover'
                        : 'cruise',
                altitudeAgl: heliAgl,
                rotorRpm: Number((activeHeli.rotorRpm ?? 0).toFixed(2)),
                pitchRad: Number(activeHeli.pitch.toFixed(3)),
                bankRad: Number(activeHeli.roll.toFixed(3)),
                cannonHeat: Number(heliWep.cannonHeat.toFixed(3)),
                cannonOverheated: heliWep.cannonOverheated,
                rockets: heliWep.rockets,
                maxRockets: HELI_MAX_ROCKETS,
                rocketReloadProgress:
                  heliWep.rockets < HELI_MAX_ROCKETS
                    ? Number(Math.min(1, heliWep.rocketReloadElapsed / HELI_ROCKET_RELOAD_SEC).toFixed(2))
                    : 1,
                searchlightOn: Boolean(activeHeli.searchlightOn),
              }
            : undefined,
          vehicles: vehicleMarkersPool,
          weapon: {
            activeWeapon: combat.activeWeapon,
            fsmState: combat.fsmState,
            ammo: combat.ammo.slice(),
            maxAmmo: combat.maxAmmo.slice(),
            reloading: combat.reloading,
            reloadProgress: combat.reloading
              ? Math.min(1, combat.reloadElapsed / Math.max(0.25, spec.reloadTime * charSpec.reloadMult))
              : 0,
            spread: spreadVal,
            hitMarker: combat.hitMarker,
            armed: !state.veh && !isAnyFlight(),
            aiming: combat.aiming,
            bipodDeployed: combat.bipodDeployed,
            scopeZoom: combat.scopeZoom,
            breathHold: combat.breathHold,
            breathStamina: combat.breathStamina,
          },
          wanted: wantedSystem.getHudState(),
          police: policeManager.getMarkers(),
          multiplayer: multiplayer.getHudState(),
          orthoActive,
          terrainDebug: terrainDebugActive,
          terrainReport: terrainDebugActive ? terrainReport : null,
        };
      };
      this.getHudFn = buildHudSnapshot;

      const ensureTerrainReport = (bootMsOverride?: number): TerrainCalibrationReport => {
        if (!terrainReport) {
          // Bazowa liczba wierzchołków siatki 10 m (32×32 chunki) = identyczna geometria
          const towerPt = (world.points || []).find((p) => p.k === 'tower' || (p.n && p.n.includes('Pileckiego'))) ?? null;
          terrainReport = evaluateTerrainQa({
            sampleH: (x, z) => terrain.h(x, z),
            sampleHu: (x, z) => terrain.hu(x, z),
            demH: terrain.demH,
            demX0: terrain.demX0,
            demZ0: terrain.demZ0,
            demCell: terrain.demCell,
            demNx: terrain.demNx,
            demNz: terrain.demNz,
            hC: terrain.hC,
            roads: net.roads,
            buildings: world.buildings,
            towerPos: towerPt ? { x: towerPt.x, z: towerPt.z } : null,
            vertexCount: terrain.vertexCount,
            baselineVertexCount: terrain.vertexCount,
            bootMs: bootMsOverride ?? performance.now() - bootStartMs,
          });
        }
        return terrainReport;
      };

      const applyTerrainDebug = (enabled: boolean, showToast = false) => {
        terrainDebugActive = enabled;
        terrainDebugUniform.value = enabled ? 1 : 0;
        if (enabled) {
          const rep = ensureTerrainReport();
          if (!terrainDebugOverlay) {
            terrainDebugOverlay = buildTerrainDebugOverlay(terrain, rep);
            scene.add(terrainDebugOverlay.group);
          }
          terrainDebugOverlay.group.visible = true;
        } else if (terrainDebugOverlay) {
          terrainDebugOverlay.group.visible = false;
        }
        combat.hudDirty = true;
        this.callbacks.onHud(buildHudSnapshot());
        if (showToast) {
          this.callbacks.onToast(
            'Hipsometria (F9)',
            enabled ? 'Włączono rampę 221–296 m, poziomice 5 m i punkty P1/P3' : 'Przywrócono normalny widok terenu PBR',
          );
        }
      };

      this.setTerrainDebugFn = (enabled: boolean) => applyTerrainDebug(enabled, false);
      this.toggleTerrainDebugFn = () => applyTerrainDebug(!terrainDebugActive, true);
      this.getTerrainReportFn = () => ensureTerrainReport();
      this.cleanupFns.push(() => {
        if (terrainDebugOverlay) {
          scene.remove(terrainDebugOverlay.group);
          terrainDebugOverlay.dispose();
          terrainDebugOverlay = null;
        }
      });

      // Uniform 90 Hz fixed physics step paired with exact render-frame interpolation
      const fixedStepHz = 90;
      const fixedStep = 1 / fixedStepHz;
      const maxSubstepsPerFrame = 4;
      let accum = 0;
      let prevTime = performance.now();
      let smoothDt = 1 / 90;
      // Phase-staggered maintenance timers so heavy tasks never stack on the same frame
      let hudTimer = 0.11;
      let lampTimer = 0.13;
      let chunkTimer = 0.03;
      let vegTimer = 0.08;
      let audioTimer = 0.16;
      let lastVegX = Infinity;
      let lastVegZ = Infinity;
      let fpsFrames = 0;
      let fpsTimer = 0;
      const _listenerFwd = new THREE.Vector3();

      // Dynamic Resolution Scaling (D.2) state — targets stable 90 FPS without ping-pong RT reallocations
      let drsWarmupSec = 2.0;
      let overBudgetSec = 0;
      let stableSec = 0;
      let drsCooldown = 0;
      let emaDt = 1 / 90;
      let refreshTierHz: 60 | 90 | 120 = 90;
      let sub9Streak = 0;
      let sub12Streak = 0;

      // Pre-allocated parameter objects & hoisted callbacks to avoid per-frame GC churn
      const _aiPlayer = { x: 0, z: 0, radius: 0.45, speed: 0, inVehicle: false };
      const _polPlayer = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, inVehicle: false, wantedLevel: 0 as 0 | 1 | 2 | 3 | 4 | 5 };
      const _mpPlayer = {
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        speed: 0,
        vehKind: -1 as -1 | 0 | 1 | 2 | 3,
        vehName: 'pieszo',
        weaponId: 0 as WeaponId,
        armed: true,
        wantedLevel: 0,
      };
      const onBulletHitCheck = (px: number, py: number, pz: number, b: ProjectileBullet): boolean => {
        const dx = b.x - px;
        const dy = b.y - py;
        const dz = b.z - pz;
        const segLen = Math.hypot(dx, dy, dz);
        if (segLen < 1e-4) return false;
        const nx = dx / segLen;
        const ny = dy / segLen;
        const nz = dz / segLen;
        const entHit = cityAi.raycastEntities(px, py, pz, nx, ny, nz, segLen);
        const polHit = policeManager.raycastPolice(px, py, pz, nx, ny, nz, entHit ? entHit.distance : segLen);
        if (polHit) {
          policeManager.applyBulletHit(polHit, nx, nz, b.damage);
          wantedSystem.reportCrime('attack_police', polHit.hitX, polHit.hitZ);
          weaponFx.spawnImpactSparks(polHit.hitX, polHit.hitY, polHit.hitZ, 8, 7);
          combat.hitMarker = 0.16;
          ambientAudio.playHitMarker();
          return true;
        }
        if (entHit) {
          cityAi.applyBulletHit(entHit, nx, nz, b.damage);
          weaponFx.spawnImpactSparks(entHit.hitX, entHit.hitY, entHit.hitZ, 8, 7);
          combat.hitMarker = 0.16;
          ambientAudio.playHitMarker();
          return true;
        }
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (v === state.veh) continue;
          const vdx = b.x - v.x;
          const vdz = b.z - v.z;
          if (vdx * vdx + vdz * vdz < 1.35 * 1.35 && b.y >= v.y && b.y <= v.y + 1.65) {
            weaponFx.spawnImpactSparks(b.x, b.y, b.z, 9, 8);
            envFx.emitSmoke(b.x, b.y, b.z, 0.9);
            if (v.isPoliceVeh) {
              wantedSystem.reportCrime('attack_police', b.x, b.z);
            } else if (!v.owned) {
              wantedSystem.reportCrime('damage_vehicle', b.x, b.z);
            }
            combat.hitMarker = 0.14;
            ambientAudio.playHitMarker();
            return true;
          }
        }
        const bRes = pointInsideBuilding(b.x, b.z, b.y, b.penetratesWood);
        if (bRes.isWood && b.penetratesWood) {
          b.damage *= 0.58;
          weaponFx.spawnImpactSparks(b.x, b.y, b.z, 4, 4);
        }
        const hitFence = pointHitsWoodFence(b.x, b.y, b.z);
        if (hitFence) {
          wantedSystem.reportCrime('damage_property', b.x, b.z);
          if (b.penetratesWood) {
            b.damage *= 0.58;
            weaponFx.spawnImpactSparks(b.x, b.y, b.z, 4, 4);
            return false;
          }
        }
        const gY = groundAt(b.x, b.z, b.y + 0.6);
        if (b.y <= gY || bRes.hit || (hitFence && !b.penetratesWood)) {
          weaponFx.spawnImpactSparks(b.x, Math.max(b.y, gY), b.z, 6, 5);
          return true;
        }
        return false;
      };
      const onGrenadeHitCheck = (_px: number, _py: number, _pz: number, g: { x: number; y: number; z: number }): boolean => {
        if (g.y <= groundAt(g.x, g.z, g.y + 0.6)) return true;
        if (pointInsideBuilding(g.x, g.z, g.y).hit) return true;
        if (cityAi.checkPointCollision(g.x, g.y, g.z)) return true;
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (v === state.veh) continue;
          const vdx = g.x - v.x;
          const vdz = g.z - v.z;
          if (vdx * vdx + vdz * vdz < 1.8 * 1.8 && g.y >= v.y && g.y <= v.y + 1.8) return true;
        }
        return false;
      };
      const onGrenadeExplode = (ex: number, ey: number, ez: number): void => {
        const fy = Math.max(ey, groundAt(ex, ez, ey + 1));
        weaponFx.spawnExplosion(ex, fy, ez);
        for (let s = 0; s < 5; s++) {
          envFx.emitSmoke(
            ex + (Math.random() - 0.5) * 2.2,
            fy + 0.4 + Math.random() * 1.1,
            ez + (Math.random() - 0.5) * 2.2,
            2.4,
          );
        }
        cityAi.applyExplosion(ex, fy, ez, state.px, state.pz);
        const hitPolice = policeManager.applyExplosion(ex, fy, ez);
        wantedSystem.reportCrime(hitPolice ? 'destroy_police_unit' : 'explosion', ex, ez);
        multiplayer.sendEvent('explosion', ex, fy, ez);
        const dist = Math.hypot(ex - state.px, ez - state.pz);
        ambientAudio.playExplosion(dist, ex, fy, ez);
        state.impactT = Math.max(state.impactT, Math.max(0.08, 0.36 - dist * 0.004));
        if (dist < 16) {
          combat.hitMarker = 0.18;
        }
        combat.hudDirty = true;
      };

      const tick = () => {
        if (this.disposed || state.paused || document.hidden || contextLost) return;

        const frameStart = performance.now();
        const rawDt = Math.max(0.001, (frameStart - prevTime) / 1000);
        prevTime = frameStart;
        const dt = Math.min(0.05, rawDt);
        // Gently absorb ±1-2 ms browser rAF timer jitter so AI/NPC/camera motion feels locked & silky
        if (rawDt > 0.08) {
          smoothDt = dt;
        } else {
          smoothDt = smoothDt * 0.65 + dt * 0.35;
        }

        // Ignore pauses / tab switches > 100ms for FPS & DRS measurements
        if (rawDt <= 0.1) {
          fpsFrames++;
          fpsTimer += rawDt;
          if (fpsTimer >= 0.45) {
            state.fps = fpsFrames / fpsTimer;
            state.frameTimeMs = (fpsTimer / fpsFrames) * 1000;
            fpsFrames = 0;
            fpsTimer = 0;
          }
        }

        if (drsWarmupSec > 0) drsWarmupSec = Math.max(0, drsWarmupSec - dt);
        if (drsCooldown > 0) drsCooldown = Math.max(0, drsCooldown - dt);

        // Smooth 90 FPS target tuning: trims heavy background GPU cost first and avoids mid-walk RT realloc spikes
        if (state.started && drsWarmupSec <= 0 && rawDt <= 0.12) {
          if (rawDt <= 0.0095) {
            sub9Streak++;
            sub12Streak++;
            if (sub9Streak >= 24) refreshTierHz = 120;
          } else if (rawDt <= 0.0128) {
            sub9Streak = 0;
            sub12Streak++;
            if (sub12Streak >= 24 && refreshTierHz < 90) refreshTierHz = 90;
          } else {
            sub9Streak = 0;
            sub12Streak = 0;
          }

          if (activeProfileId === 'auto' && !isSoftwareGl) {
            const targetFps = 90;
            const budgetDt = 1 / targetFps;
            emaDt = emaDt * 0.92 + rawDt * 0.08;
            const curTier: PostProcessingTier = postPipeline ? postPipeline.getTier() : 'off';

            // Wide hysteresis prevents resize ping-pong while holding locked 60-90 FPS
            const downThreshold = isMobile ? 1 / 58 : 1 / 64;
            const upThreshold = isMobile ? 1 / 82 : 1 / 85;
            const downHoldSec = 1.6;
            const upHoldSec = 8.0;
            const cooldownNonResize = 4.0;
            const cooldownResize = 12.0;

            if (emaDt > downThreshold) {
              overBudgetSec += rawDt;
              stableSec = Math.max(0, stableSec - rawDt * 0.5);
              if (overBudgetSec >= downHoldSec && drsCooldown <= 0) {
                let resized = false;
                if (isMobile) {
                  if (postPipeline && curTier !== 'off') {
                    postPipeline.configure('off', false, false);
                    state.post = false;
                  } else if (state.grassScale > 0.55) {
                    state.grassScale = Math.max(0.55, Number((state.grassScale - 0.2).toFixed(2)));
                    envFx.setDensity(state.grassScale);
                    fauna.setDensity(state.grassScale);
                  } else if (currentPx > minDpr + 0.02) {
                    currentPx = Math.max(minDpr, Number((currentPx - 0.1).toFixed(2)));
                    applyRenderScale(currentPx);
                    resized = true;
                  }
                } else {
                  if (postPipeline && postPipeline.isAoEnabled()) {
                    postPipeline.setAoEnabled(false);
                  } else if (state.grassScale > 0.5) {
                    state.grassScale = Math.max(0.5, Number((state.grassScale - 0.25).toFixed(2)));
                    envFx.setDensity(state.grassScale);
                    fauna.setDensity(state.grassScale);
                  } else if (postPipeline && curTier === 'full') {
                    postPipeline.configure('light', false, true);
                    postPipeline.setLightingPreset(LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length]);
                  } else if (currentPx > minDpr + 0.02) {
                    currentPx = Math.max(minDpr, Number((currentPx - 0.12).toFixed(2)));
                    applyRenderScale(currentPx);
                    resized = true;
                  } else if (postPipeline && curTier === 'light') {
                    postPipeline.configure('off', false, false);
                    state.post = false;
                  }
                }
                drsCooldown = resized ? cooldownResize : cooldownNonResize;
                overBudgetSec = 0;
                stableSec = 0;
              }
            } else if (emaDt < upThreshold && rawDt <= budgetDt * 1.05) {
              stableSec += rawDt;
              overBudgetSec = Math.max(0, overBudgetSec - rawDt * 0.5);
              if (stableSec >= upHoldSec && drsCooldown <= 0) {
                let resized = false;
                if (isMobile) {
                  if (state.grassScale < 1.0) {
                    state.grassScale = Math.min(1.0, Number((state.grassScale + 0.2).toFixed(2)));
                    envFx.setDensity(state.grassScale);
                    fauna.setDensity(state.grassScale);
                  } else if (currentPx < maxDpr - 0.02) {
                    currentPx = Math.min(maxDpr, Number((currentPx + 0.08).toFixed(2)));
                    applyRenderScale(currentPx);
                    resized = true;
                  }
                } else {
                  if (postPipeline && curTier === 'off') {
                    postPipeline.configure('light', false, true);
                    postPipeline.setLightingPreset(LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length]);
                    state.post = true;
                  } else if (state.grassScale < 1.0) {
                    state.grassScale = Math.min(1.0, Number((state.grassScale + 0.2).toFixed(2)));
                    envFx.setDensity(state.grassScale);
                    fauna.setDensity(state.grassScale);
                  } else if (currentPx < maxDpr - 0.02) {
                    currentPx = Math.min(maxDpr, Number((currentPx + 0.08).toFixed(2)));
                    applyRenderScale(currentPx);
                    resized = true;
                  } else if (postPipeline && curTier === 'light' && !isMobile && currentPx >= maxDpr - 0.05) {
                    postPipeline.configure('full', false, true);
                    postPipeline.setLightingPreset(LIGHTING_PRESETS[state.time % LIGHTING_PRESETS.length]);
                    state.post = true;
                  } else if (
                    postPipeline &&
                    curTier === 'full' &&
                    !postPipeline.isAoEnabled() &&
                    currentPx >= maxDpr - 0.05
                  ) {
                    postPipeline.setAoEnabled(true);
                  }
                }
                drsCooldown = resized ? cooldownResize : cooldownNonResize;
                stableSec = 0;
                overBudgetSec = 0;
              }
            } else {
              overBudgetSec = Math.max(0, overBudgetSec - rawDt * 0.25);
              stableSec = Math.max(0, stableSec - rawDt * 0.25);
            }
          }
        }

        orthoLoader.stepFade(smoothDt);
        sharedUniforms.time.value += smoothDt;
        const valleyGust = 1 + 0.3 * Math.sin(sharedUniforms.time.value * 0.4);
        const windX = 2.8 * valleyGust;
        const windZ = 1.4 * valleyGust;

        if (state.started) {
          // 1. Poll mouse/touch camera look every rendered frame (zero skipped-substep lag)
          consumeLookInput();

          const btFloorY = state.tower && tower ? tower.deck : groundAt(state.px, state.pz, state.py + 0.6);
          const btScale = computeNeoBulletTimeScale(
            isNeo,
            isNeo && !state.veh && !isNeoAirborne() && !state.tower,
            state.vy,
            Math.max(0, state.py - btFloorY),
          );
          const simDt = smoothDt * btScale;

          // 2. Fixed 90 Hz physics accumulator with substep cap & previous-state snapshot
          accum = Math.min(accum + dt * btScale, fixedStep * maxSubstepsPerFrame);
          let stepsRun = 0;
          while (accum >= fixedStep && stepsRun < maxSubstepsPerFrame) {
            captureInterpPrev();
            stepPhysics(fixedStep);
            accum -= fixedStep;
            stepsRun++;
          }
          const alpha = accum / fixedStep;

          // 3. Single per-frame interpolated visual transform + rig pose + IK
          syncFrameVisuals(alpha, sharedUniforms.time.value);
          stepShockwaveRings(smoothDt);

          // 4. Smooth frame-rate-independent AI, police & multiplayer updates
          const inVeh = Boolean(state.veh);
          const curWanted = wantedSystem.getWantedLevel();
          _aiPlayer.x = renderPx;
          _aiPlayer.z = renderPz;
          _aiPlayer.radius = inVeh ? 1.5 : 0.45;
          _aiPlayer.speed = state.speed;
          _aiPlayer.inVehicle = inVeh;
          cityAi.step(simDt, sharedUniforms.time.value, _aiPlayer, sharedUniforms.night.value);

          _polPlayer.x = renderPx;
          _polPlayer.y = renderPy;
          _polPlayer.z = renderPz;
          _polPlayer.yaw = renderYaw;
          _polPlayer.speed = state.speed;
          _polPlayer.inVehicle = inVeh;
          _polPlayer.wantedLevel = curWanted;
          const policeAwareness = policeManager.step(simDt, sharedUniforms.time.value, _polPlayer);
          wantedSystem.step(simDt, policeAwareness);

          _mpPlayer.x = renderPx;
          _mpPlayer.y = renderPy;
          _mpPlayer.z = renderPz;
          _mpPlayer.yaw = renderYaw;
          _mpPlayer.speed = state.speed;
          _mpPlayer.vehKind = state.veh ? state.veh.kind : -1;
          _mpPlayer.vehName = state.veh ? state.veh.name : 'pieszo';
          _mpPlayer.weaponId = combat.activeWeapon;
          _mpPlayer.armed = !inVeh;
          _mpPlayer.wantedLevel = wantedSystem.getWantedLevel();
          multiplayer.step(smoothDt, sharedUniforms.time.value, _mpPlayer);

          weaponFx.step(simDt, windX, windZ, groundAt, onBulletHitCheck, onGrenadeHitCheck, onGrenadeExplode);
          updateCamera(smoothDt, false);
          updateShadowTarget();

          camera.getWorldDirection(_listenerFwd);
          ambientAudio.setListener(
            camera.position.x,
            camera.position.y,
            camera.position.z,
            _listenerFwd.x,
            _listenerFwd.y,
            _listenerFwd.z,
          );
        } else {
          const orbit = frameStart * 0.00006;
          camera.position.set(Math.sin(orbit) * 320, centerY + 150, Math.cos(orbit) * 320);
          camera.lookAt(0, centerY + 5, 0);
          updateShadowTarget();
        }

        mainSky.position.copy(camera.position);
        mainSkyVeil.position.copy(camera.position);

        // Stagger periodic maintenance buckets so at most ONE runs per frame (flat frame times!)
        chunkTimer -= dt;
        vegTimer -= dt;
        lampTimer -= dt;
        audioTimer -= dt;
        const vdxVeg = camera.position.x - lastVegX;
        const vdzVeg = camera.position.z - lastVegZ;
        const vegMovedFar = vdxVeg * vdxVeg + vdzVeg * vdzVeg > 784;
        let didMaintenance = false;

        if (vegMovedFar || vegTimer <= 0) {
          vegTimer = 0.21;
          lastVegX = camera.position.x;
          lastVegZ = camera.position.z;
          veg.update(lastVegX, lastVegZ);
          didMaintenance = true;
        }
        if (!didMaintenance && chunkTimer <= 0) {
          chunkTimer = 0.17;
          updateAllVisibility(camera.position.x, camera.position.z);
          const vehVisSq = isMobile || isSoftwareGl ? 120 * 120 : 175 * 175;
          for (let i = 0; i < vehicles.length; i++) {
            const v = vehicles[i];
            if (v === state.veh) {
              v.mesh.visible = true;
              continue;
            }
            const vdx = v.x - camera.position.x;
            const vdz = v.z - camera.position.z;
            const dSq = vdx * vdx + vdz * vdz;
            v.mesh.visible = dSq < vehVisSq;
            if (v.mesh.visible && v.kind === 0) {
              (v.mesh.userData.setLights as ((b: number, br: number) => void) | undefined)?.(
                v.owned ? 0.42 + sharedUniforms.night.value * 0.45 : 0.2 + sharedUniforms.night.value * 0.35,
                v.owned ? 0.25 : 0.1,
              );
            }
          }
          didMaintenance = true;
        }
        if (!didMaintenance && lampTimer <= 0) {
          lampTimer = 0.31;
          props.updateLights(renderPx, renderPz);
          didMaintenance = true;
        }
        if (state.started && !didMaintenance && audioTimer <= 0) {
          audioTimer = 0.19;
          sampleAmbientZones(renderPx, renderPy, renderPz);
        }

        const _camFwdX = -camera.matrixWorld.elements[8];
        const _camFwdZ = -camera.matrixWorld.elements[10];
        envFx.update(
          camera.position,
          particleMixForSurf(camera.position.x, camera.position.z),
          renderer.domElement.height,
          _camFwdX,
          _camFwdZ,
        );
        envFx.step(smoothDt);
        fauna.update(camera.position, sharedUniforms.time.value);
        stepDust(smoothDt);
        stepRain(smoothDt);

        if (state.started) {
          ambientAudio.update(smoothDt, ambientZones);
          ambientAudio.updateSiren(
            smoothDt,
            wantedSystem.getWantedLevel(),
            policeManager.getNearestDist(),
            Boolean(state.veh && state.veh.kind === 0),
          );
          let audibleHeliRpm = 0;
          let audibleHeliSpeed = 0;
          let audibleHeliClimb = false;
          if (state.veh?.kind === 2) {
            audibleHeliRpm = state.veh.rotorRpm ?? 0;
            audibleHeliSpeed = state.veh.v;
            audibleHeliClimb = (state.veh.vy ?? 0) > 1.2;
          } else {
            for (let i = 0; i < helicopters.length; i++) {
              const hv = helicopters[i];
              const rpm = hv.rotorRpm ?? 0;
              if (rpm <= 0.02) continue;
              const dist = Math.hypot(hv.x - state.px, hv.z - state.pz);
              const atten = Math.max(0, 1 - dist / 95);
              audibleHeliRpm = Math.max(audibleHeliRpm, rpm * atten);
            }
          }
          ambientAudio.updateHelicopter(audibleHeliRpm, audibleHeliSpeed, audibleHeliClimb, state.veh?.kind === 2);
        }

        renderFrame(smoothDt);

        const cpuWork = performance.now() - frameStart;
        state.cpuWorkMs = state.cpuWorkMs * 0.85 + cpuWork * 0.15;

        hudTimer -= dt;
        if ((hudTimer <= 0 || combat.hudDirty) && state.started) {
          hudTimer = combat.hudDirty ? 0.065 : isMobile ? 0.16 : 0.13;
          combat.hudDirty = false;
          this.callbacks.onHud(buildHudSnapshot());
        }

        scheduleNext();
      };

      // Automated QA Suite exposed at window.__game.testSim()
      this.testSimFn = (): QaSimReport => {
        const topography: QaCheckResult[] = [];
        const avatar: QaCheckResult[] = [];
        const weapons: QaCheckResult[] = [];

        // Test 1: Topography & Geometry Separation
        const wz = CHELMEK_CALIBRATION_POINTS.find((p) => p.id === 'wzgorze_skala')!;
        const wzH = terrain.h(wz.x, wz.z);
        topography.push({
          name: 'Wzgórze Skała Elevation (293.4m)',
          passed: Math.abs(wzH - 293.4) < 3.0,
          details: `Measured ${wzH.toFixed(2)}m at (${wz.x}, ${wz.z})`,
        });

        const treeOverlaps = veg.countRoadOverlaps();
        topography.push({
          name: 'Zero Trees on Roads/Shoulders',
          passed: treeOverlaps === 0,
          details: `Road/shoulder tree overlaps: ${treeOverlaps}`,
        });

        let grassMaxOnRoad = 0;
        for (let i = 0; i < Math.min(30, net.roads.length); i++) {
          const r = net.roads[i];
          if (!r.drive || r.p.length < 4) continue;
          const mx = (r.p[0] + r.p[2]) * 0.5;
          const mz = (r.p[1] + r.p[3]) * 0.5;
          grassMaxOnRoad = Math.max(grassMaxOnRoad, terrain.grassFadeAt(mx, mz));
        }
        topography.push({
          name: 'SDF Grass Suppression on Roads',
          passed: grassMaxOnRoad <= 0.02,
          details: `Max grassFadeAt on sampled road centerlines: ${grassMaxOnRoad.toFixed(4)}`,
        });

        const hypsRep = ensureTerrainReport();
        topography.push({
          name: 'Hypsometry P1 Control Points (±1.5m)',
          passed: hypsRep.p1InTolerance === hypsRep.p1Total,
          details: `${hypsRep.p1InTolerance}/${hypsRep.p1Total} in tolerance, max |Δ|=${hypsRep.p1MaxAbsDeltaM.toFixed(2)}m`,
        });
        topography.push({
          name: 'Eastern Ridge & Road Grades (T4/T6)',
          passed: hypsRep.maxMainRoadGradePct <= 6.0 && hypsRep.maxLocalRoadGradePct <= 8.0,
          details: `Main max=${hypsRep.maxMainRoadGradePct.toFixed(2)}%, Local max=${hypsRep.maxLocalRoadGradePct.toFixed(2)}%`,
        });

        // Test 2: Avatar Shaders, Eyes, Morphs (or Mech Transform Rig), Two-Bone Foot IK & Camera Modes
        const meta = player.inspectMeta;
        if (meta.isMech) {
          avatar.push({
            name: 'Iron Man Original FBX & Repulsor Anchors',
            passed: typeof player.getRepulsorWorldPos === 'function' && typeof player.getUnibeamWorldPos === 'function',
            details: `isMech=true, repulsor=${typeof player.getRepulsorWorldPos === 'function'}, unibeam=${typeof player.getUnibeamWorldPos === 'function'}, char=${charSpec.id}`,
          });
          avatar.push({
            name: 'Iron Man Omnidirectional Flight Ready',
            passed: typeof player.setFlightState === 'function',
            details: `setFlightState=${typeof player.setFlightState === 'function'}`,
          });
        } else if (meta.hasGlbAnimator) {
          avatar.push({
            name: `${charSpec.name} GLB Skeleton & Mixer`,
            passed: typeof player.setAirborneState === 'function' && meta.hasGlbAnimator === true,
            details: `hasGlbAnimator=${meta.hasGlbAnimator}, setAirborneState=${typeof player.setAirborneState === 'function'}, char=${charSpec.id}`,
          });
          avatar.push({
            name: `${charSpec.name} Super Mobility Ready`,
            passed: isNeo || isWonderWoman,
            details: `char=${charSpec.id}, stamina=${wonderWomanStamina.toFixed(2)}`,
          });
        } else {
          avatar.push({
            name: 'MetaHuman SSS Skin & Micro-Pores',
            passed: meta.hasSssSkin && meta.morphCount >= 5,
            details: `SSS=${meta.hasSssSkin}, Morphs=${meta.morphCount}, char=${charSpec.id}`,
          });
          avatar.push({
            name: 'Two-Layer Eyes & Strand Hair Cards',
            passed: meta.hasTwoLayerEyes && meta.hasHairCards,
            details: `Eyes=${meta.hasTwoLayerEyes}, HairCards=${meta.hasHairCards}`,
          });
        }

        // Test Foot IK on Wzgórze Skała slope (temporarily ensure grounded stance)
        forceEndFlightInstant(false);
        const prevPx = state.px,
          prevPz = state.pz,
          prevPy = state.py,
          prevCam = state.cam;
        state.px = wz.x + 18;
        state.pz = wz.z + 12;
        state.py = groundAt(state.px, state.pz, 1e9);
        stepPhysics(0.016);
        syncFrameVisuals(1, sharedUniforms.time.value);
        player.g.updateMatrixWorld(true);
        const [fL, fR] = meta.getFootWorldY();
        const gL = groundAt(state.px - Math.cos(state.yaw) * 0.11, state.pz + Math.sin(state.yaw) * 0.11, state.py + 0.6);
        const gR = groundAt(state.px + Math.cos(state.yaw) * 0.11, state.pz - Math.sin(state.yaw) * 0.11, state.py + 0.6);
        const footErr = Math.max(Math.abs(fL - gL), Math.abs(fR - gR));
        avatar.push({
          name: 'Two-Bone Foot IK Slope Grounding',
          passed: footErr < 0.22,
          details: `Max boot-to-ground delta on Wzgórze Skała slope: ${footErr.toFixed(3)}m`,
        });

        state.cam = 2;
        updateCamera(0.016, true);
        const camInspectDist = Math.hypot(camera.position.x - state.px, camera.position.z - state.pz);
        avatar.push({
          name: 'Camera Mode 2 (Inspection 360°)',
          passed: camInspectDist > 0.8 && camInspectDist < 3.2,
          details: `Inspection distance=${camInspectDist.toFixed(2)}m`,
        });

        // Restore player state
        state.px = prevPx;
        state.pz = prevPz;
        state.py = prevPy;
        state.cam = prevCam;
        updateCamera(0.016, true);

        // Test 3: All 10 Weapons + FSM + LayerMask
        const prevWantedLevel = wantedSystem.getWantedLevel();
        const prevAmmo = [...combat.ammo];
        const wasVeh = state.veh;
        state.veh = null;
        let all10Ok = WEAPON_SPECS.length === 10;
        for (let i = 0; i < 10; i++) {
          const wid = i as WeaponId;
          switchWeapon(wid);
          combat.equipTimer = 0;
          combat.boltTimer = 0;
          combat.cooldown = 0;
          const beforeAmmo = combat.ammo[wid];
          fireActiveWeapon();
          if (combat.ammo[wid] !== beforeAmmo - 1) all10Ok = false;
        }
        weaponFx.clearProjectiles();
        combat.hitMarker = 0;
        wantedSystem.setWantedLevel(prevWantedLevel, 'QA Restore');
        weapons.push({
          name: 'All 10 Weapons Select & Fire',
          passed: all10Ok,
          details: `Verified slots 1..0 (${WEAPON_SPECS.length} weapons)`,
        });

        // Test FSM switch cancellation (no reload/bolt lock)
        switchWeapon(4);
        combat.equipTimer = 0;
        startReload();
        const wasReloading = combat.reloading && combat.fsmState === 'reloading';
        switchWeapon(2);
        const cleanSwitch = !combat.reloading && combat.fsmState === 'equipping';
        combat.equipTimer = 0;
        for (let i = 0; i < combat.ammo.length; i++) combat.ammo[i] = prevAmmo[i];
        weapons.push({
          name: 'FSM Clean Switch & Reload Cancel',
          passed: wasReloading && cleanSwitch,
          details: `ReloadEntered=${wasReloading}, CleanSwitch=${cleanSwitch}`,
        });

        // Test LayerMask ignores foliage and hits terrain
        const downHit = raycastWorldAndVehicles(state.px, state.py + 5, state.pz, 0, -1, 0, 20, false);
        weapons.push({
          name: 'Ballistic LayerMask (Terrain Hit, Ignores Grass)',
          passed: downHit.dist > 4.0 && downHit.dist < 6.0,
          details: `Vertical ray from +5m hit ground at ${downHit.dist.toFixed(2)}m`,
        });

        // Test 4: WantedSystem + Police + Pedestrian Density
        wantedSystem.setWantedLevel(3, 'QA Test');
        const wantedAfterSet = wantedSystem.getWantedLevel();
        const qaAwareness = policeManager.step(0.016, 1.0, {
          x: state.px,
          y: state.py,
          z: state.pz,
          yaw: state.yaw,
          speed: 0,
          inVehicle: false,
          wantedLevel: wantedAfterSet,
        });
        const totalPedestrians = cityAi.getCitizenCount();
        weapons.push({
          name: 'Wanted 0-5★ & Police Response',
          passed: wantedAfterSet === 3 && qaAwareness.activePoliceCount >= 2 && qaAwareness.activePoliceCount <= 4 && totalPedestrians >= 28,
          details: `Wanted=${wantedAfterSet}★, PoliceUnits=${qaAwareness.activePoliceCount}, Citizens=${totalPedestrians}`,
        });
        wantedSystem.setWantedLevel(prevWantedLevel, 'QA Restore');
        policeManager.step(0.016, 1.0, {
          x: state.px,
          y: state.py,
          z: state.pz,
          yaw: state.yaw,
          speed: 0,
          inVehicle: false,
          wantedLevel: prevWantedLevel,
        });

        state.veh = wasVeh;
        switchWeapon(0);
        combat.equipTimer = 0;
        combat.cooldown = 0;
        combat.boltTimer = 0;
        combat.semiConsumed = false;
        combat.fsmState = 'idle';

        const ok = [...topography, ...avatar, ...weapons].every((c) => c.passed);
        return { ok, timestamp: new Date().toISOString(), topography, avatar, weapons };
      };

      const getPerfStats = () => ({
        targetFps: refreshTierHz >= 90 ? 90 : 60,
        refreshTierHz,
        qualityProfile: activeProfileId,
        fps: Number(state.fps.toFixed(1)),
        frameTimeMs: Number(state.frameTimeMs.toFixed(2)),
        cpuWorkMs: Number(state.cpuWorkMs.toFixed(2)),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        isSoftwareGl,
        pixelRatio: currentPx,
        grassScale: state.grassScale,
        csmCascades,
        csmFade: csm.fade,
        csmMapSize: csm.lights[0]?.shadow.mapSize.x ?? csmMapSize,
        postProcessing: postPipeline ? postPipeline.getTier() !== 'off' : state.post,
        postTier: postPipeline ? postPipeline.getTier() : 'off',
        aoActive: postPipeline ? postPipeline.isAoEnabled() : false,
        orthoActive,
        fixedStepHz,
        citizenCount: cityAi.getCitizenCount(),
      });

      const gameWindow = window as unknown as {
        __game?: {
          engine: ChelmekEngine;
          getHud: () => HudSnapshot;
          getPerfStats: () => ReturnType<typeof getPerfStats>;
          setRenderScale: (px: number) => void;
          teleportTo: (x: number, z: number, yaw?: number, label?: string) => void;
          selectWeapon: (id: WeaponId) => void;
          triggerAbility: () => void;
          fireJetMissile: () => void;
          testSim: () => QaSimReport;
          getTerrainReport: () => TerrainCalibrationReport;
          setTerrainDebug: (enabled: boolean) => void;
          wanted: {
            getWantedLevel: () => number;
            addWantedLevel: (delta: number, reason?: string) => number;
            setWantedLevel: (level: number, reason?: string) => void;
            clearWantedLevel: (reason?: string) => void;
            reportCrime: (type: WantedCrimeType, x?: number, z?: number, label?: string) => boolean;
            setDebug: (enabled: boolean) => void;
            getState: () => ReturnType<WantedSystem['getHudState']>;
          };
          multiplayer: {
            getState: () => ReturnType<ChelmekMultiplayer['getHudState']>;
            setNick: (nick: string) => void;
            setRoom: (room: string) => void;
          };
          cityAi: {
            getCitizenCount: () => number;
            getActiveCitizenCountNear: (px: number, pz: number, radius: number) => number;
            getWalkDiagnostics: () => ReturnType<ChelmekCityAi['getWalkDiagnostics']>;
          };
        };
      };
      gameWindow.__game = {
        engine: this,
        getHud: buildHudSnapshot,
        getPerfStats,
        setRenderScale: (px) => applyRenderScale(Math.max(0.5, Math.min(2, px))),
        teleportTo: (x, z, yaw, label) => this.teleportTo(x, z, yaw, label),
        selectWeapon: (id) => this.selectWeapon(id),
        triggerAbility: () => this.triggerAbility(),
        fireJetMissile: () => this.fireJetMissile(),
        testSim: () => this.testSimFn!(),
        getTerrainReport: () => ensureTerrainReport(),
        setTerrainDebug: (enabled) => applyTerrainDebug(enabled, false),
        wanted: {
          getWantedLevel: () => wantedSystem.getWantedLevel(),
          addWantedLevel: (delta, reason) => wantedSystem.addWantedLevel(delta, reason),
          setWantedLevel: (level, reason) => wantedSystem.setWantedLevel(level, reason),
          clearWantedLevel: (reason) => wantedSystem.clearWantedLevel(reason),
          reportCrime: (type, x, z, label) => wantedSystem.reportCrime(type, x, z, label),
          setDebug: (enabled) => wantedSystem.setDebug(enabled),
          getState: () => wantedSystem.getHudState(),
        },
        multiplayer: {
          getState: () => multiplayer.getHudState(),
          setNick: (nick) => multiplayer.setNick(nick),
          setRoom: (room) => multiplayer.setRoom(room),
        },
        cityAi: {
          getCitizenCount: () => cityAi.getCitizenCount(),
          getActiveCitizenCountNear: (px, pz, radius) => cityAi.getActiveCitizenCountNear(px, pz, radius),
          getWalkDiagnostics: () => cityAi.getWalkDiagnostics(),
        },
      };
      this.cleanupFns.push(() => {
        if (gameWindow.__game?.engine === this) {
          delete gameWindow.__game;
        }
      });

      // Zapis czasu startu do raportu QA i obsługa ?terrainDebug=1
      const totalBootMs = performance.now() - bootStartMs;
      ensureTerrainReport(totalBootMs);
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('terrainDebug') === '1') {
          applyTerrainDebug(true, false);
        }
      } catch {
        // ignore URL parsing error
      }

      await Promise.race([
        worldPacksPrefetch,
        new Promise<void>((resolve) => setTimeout(resolve, 9500)),
      ]);
      if (this.disposed) return;

      if (!isSoftwareGl && typeof renderer.compileAsync === 'function') {
        await yieldFrame(0.96, 'Kompilacja shaderów WebGL2…');
        if (this.disposed) return;
        try {
          await renderer.compileAsync(scene, camera);
        } catch {
          // Non-fatal fallback if browser parallel compile is unavailable
        }
        if (this.disposed) return;
      }

      multiplayer.connect();
      this.callbacks.onReady(world);
      if (this.pendingStart && !state.started) {
        this.pendingStart = false;
        this.startFn?.();
      }
      this.callbacks.onProgress(1, 'Gotowe do zwiedzania Gminy Chełmek');
      if (!isMobile && !isSoftwareGl) {
        preloadRemainingVehiclePrototypesBackground(() => this.disposed);
      }
      if (!state.paused && !document.hidden && !contextLost) scheduleNext();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nieznany błąd inicjalizacji sceny 3D';
      this.callbacks.onError(msg);
    }
  }
}
