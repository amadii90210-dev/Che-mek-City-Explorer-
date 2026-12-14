import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Maximize2, Rocket, RotateCcw, Shield, Sparkles, ZoomIn } from './LucideIcons';
import { CHARACTER_SPECS, type CharacterId } from '../game/chelmekCharacters';
import { createPlayableCharacterRig } from '../game/chelmekCharacterRigs';
import {
  getGlbLoadStatus,
  preloadCharacterGlb,
  retryCharacterGlb,
  subscribeGlbLoadStatus,
  type GlbLoadStatus,
} from '../game/chelmekGlbCharacterRig';
import { detectSoftwareWebGL } from '../game/chelmekGlUtils';
import type { ChelmekPlayerRig } from '../game/chelmekModels';
import { buildEntityTextures, type EntityTextureSet } from '../game/chelmekTextures';

interface CharacterPreviewStageProps {
  characterId: CharacterId;
}

type ZoomMode = 'full' | 'close';

const HERO_YAW = 0.36;
const HERO_PITCH = 0.14;

export function CharacterPreviewStage({ characterId }: CharacterPreviewStageProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  const [zoomMode, setZoomMode] = useState<ZoomMode>('full');
  const [flightPreview, setFlightPreview] = useState(false);
  const [unibeamPreview, setUnibeamPreview] = useState(false);
  const [resetSeq, setResetSeq] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [modelStatus, setModelStatus] = useState<GlbLoadStatus>(() =>
    characterId === 'ironman' ? 'loaded' : getGlbLoadStatus(characterId),
  );

  // Refs allow switching characters/modes without recreating the WebGL context
  const charIdRef = useRef<CharacterId>(characterId);
  const zoomRef = useRef<ZoomMode>(zoomMode);
  const flightRef = useRef<boolean>(flightPreview);
  const unibeamRef = useRef<boolean>(unibeamPreview);
  const resetSeqRef = useRef<number>(resetSeq);

  charIdRef.current = characterId;
  zoomRef.current = zoomMode;
  flightRef.current = (characterId === 'ironman' || characterId === 'neo') ? flightPreview : false;
  unibeamRef.current = unibeamPreview;
  resetSeqRef.current = resetSeq;

  // Preload GLB characters, track load status, and reset incompatible preview toggles on switch
  useEffect(() => {
    setFlightPreview(false);
    setUnibeamPreview(false);
    if (characterId === 'neo' || characterId === 'wonderwoman') {
      setModelStatus(getGlbLoadStatus(characterId));
      const unsub = subscribeGlbLoadStatus(characterId, setModelStatus);
      void preloadCharacterGlb(characterId);
      return unsub;
    }
    setModelStatus('loaded');
    return undefined;
  }, [characterId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    void preloadCharacterGlb('neo');
    void preloadCharacterGlb('wonderwoman');

    let disposed = false;
    let rafId = 0;
    let swTimer: number | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let entityTex: EntityTextureSet | null = null;
    let pmrem: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    const rigCache = new Map<CharacterId, ChelmekPlayerRig>();
    const ownedGeos: THREE.BufferGeometry[] = [];
    const ownedMats: THREE.Material[] = [];

    const isSw = detectSoftwareWebGL();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSw,
        alpha: false,
        depth: true,
        powerPreference: isSw ? 'default' : 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl || gl.isContextLost()) {
      renderer.dispose();
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.shadowMap.enabled = !isSw;
    if (!isSw) {
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }

    const initW = Math.max(120, container.clientWidth || 560);
    const initH = Math.max(120, container.clientHeight || 480);
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (renderer) renderer.debug.checkShaderErrors = false;
      if (!disposed) setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      if (renderer) renderer.debug.checkShaderErrors = true;
      if (!disposed) setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    // Scene & neo-noir studio atmosphere
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a0c10');
    scene.fog = new THREE.FogExp2('#0a0c10', 0.068);

    // RoomEnvironment PMREM softened slightly for cohesive satin-metallic reflections across all heroes
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.055);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.96;
      roomEnv.dispose();
    } catch {
      // Continue with direct 3-point rig lighting if PMREM fails
    }

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 55);
    camera.position.set(0, 1.35, 3.2);

    // Unified 3-point neo-noir studio lighting rig balanced for skin, fabric, and painted armor
    const hemi = new THREE.HemisphereLight('#adc3db', '#11161e', 0.58);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff1da', 2.08);
    keyLight.position.set(3.4, 5.2, 4.0);
    if (!isSw) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.8;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -3.8;
      keyLight.shadow.camera.right = 3.8;
      keyLight.shadow.camera.top = 3.8;
      keyLight.shadow.camera.bottom = -3.8;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#84c0ed', 2.28);
    rimLight.position.set(-3.8, 3.6, -3.2);
    scene.add(rimLight);

    const frontFill = new THREE.DirectionalLight('#cbd8e6', 0.46);
    frontFill.position.set(-1.6, 2.2, 3.4);
    scene.add(frontFill);

    const accentPoint = new THREE.PointLight('#bd453e', 0.62, 7.2, 1.75);
    accentPoint.position.set(2.0, 0.72, -1.75);
    scene.add(accentPoint);

    // Seamless dark studio floor that smoothly fades into background (eliminates horizon line cut)
    const floorGeo = new THREE.CircleGeometry(6.8, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorAlphaCanvas = document.createElement('canvas');
    floorAlphaCanvas.width = 256;
    floorAlphaCanvas.height = 256;
    const fctx = floorAlphaCanvas.getContext('2d');
    if (fctx) {
      const fgrad = fctx.createRadialGradient(128, 128, 12, 128, 128, 126);
      fgrad.addColorStop(0, '#ffffff');
      fgrad.addColorStop(0.32, '#c8c8c8');
      fgrad.addColorStop(0.68, '#383838');
      fgrad.addColorStop(1, '#000000');
      fctx.fillStyle = fgrad;
      fctx.fillRect(0, 0, 256, 256);
    }
    const floorAlphaTex = new THREE.CanvasTexture(floorAlphaCanvas);
    floorAlphaTex.colorSpace = THREE.NoColorSpace;
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0e1217',
      alphaMap: floorAlphaTex,
      transparent: true,
      depthWrite: false,
      roughness: 0.84,
      metalness: 0.14,
    });
    ownedGeos.push(floorGeo);
    ownedMats.push(floorMat);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.14;
    floorMesh.receiveShadow = !isSw;
    scene.add(floorMesh);

    const plinthGroup = new THREE.Group();
    const baseGeo = new THREE.CylinderGeometry(1.18, 1.32, 0.14, 56);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#151920',
      roughness: 0.68,
      metalness: 0.34,
    });
    ownedGeos.push(baseGeo);
    ownedMats.push(baseMat);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.07;
    baseMesh.receiveShadow = !isSw;
    plinthGroup.add(baseMesh);

    const innerTopGeo = new THREE.CylinderGeometry(1.06, 1.06, 0.01, 56);
    const innerTopMat = new THREE.MeshStandardMaterial({
      color: '#11151b',
      roughness: 0.56,
      metalness: 0.25,
    });
    ownedGeos.push(innerTopGeo);
    ownedMats.push(innerTopMat);
    const innerTop = new THREE.Mesh(innerTopGeo, innerTopMat);
    innerTop.position.y = -0.002;
    innerTop.receiveShadow = !isSw;
    plinthGroup.add(innerTop);

    const rimRingGeo = new THREE.TorusGeometry(1.18, 0.01, 10, 64);
    rimRingGeo.rotateX(Math.PI / 2);
    const rimRingMat = new THREE.MeshStandardMaterial({
      color: '#3c4550',
      roughness: 0.38,
      metalness: 0.72,
    });
    ownedGeos.push(rimRingGeo);
    ownedMats.push(rimRingMat);
    const rimRing = new THREE.Mesh(rimRingGeo, rimRingMat);
    rimRing.position.y = -0.001;
    plinthGroup.add(rimRing);

    const accentRingGeo = new THREE.RingGeometry(0.955, 0.972, 64);
    accentRingGeo.rotateX(-Math.PI / 2);
    const accentRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(CHARACTER_SPECS[charIdRef.current].accentHex),
      transparent: true,
      opacity: 0.78,
    });
    ownedGeos.push(accentRingGeo);
    ownedMats.push(accentRingMat);
    const accentRing = new THREE.Mesh(accentRingGeo, accentRingMat);
    accentRing.position.y = 0.004;
    plinthGroup.add(accentRing);

    // Subtle matte cardinal tick marks on plinth rim
    const tickGeo = new THREE.BoxGeometry(0.018, 0.006, 0.09);
    const tickMat = new THREE.MeshStandardMaterial({
      color: '#5a6674',
      roughness: 0.45,
      metalness: 0.65,
    });
    ownedGeos.push(tickGeo);
    ownedMats.push(tickMat);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(Math.sin(a) * 1.11, 0.002, Math.cos(a) * 1.11);
      tick.rotation.y = a;
      plinthGroup.add(tick);
    }
    scene.add(plinthGroup);

    // Subtle soft background halo plane behind silhouette for figure-ground separation
    const backdropGeo = new THREE.PlaneGeometry(8.8, 8.8);
    const backdropCanvas = document.createElement('canvas');
    backdropCanvas.width = 256;
    backdropCanvas.height = 256;
    const bctx = backdropCanvas.getContext('2d');
    if (bctx) {
      const grad = bctx.createRadialGradient(128, 128, 8, 128, 128, 126);
      grad.addColorStop(0, 'rgba(131,152,168,0.14)');
      grad.addColorStop(0.55, 'rgba(38,45,54,0.05)');
      grad.addColorStop(1, 'rgba(10,12,16,0)');
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, 256, 256);
    }
    const backdropTex = new THREE.CanvasTexture(backdropCanvas);
    backdropTex.colorSpace = THREE.SRGBColorSpace;
    const backdropMat = new THREE.MeshBasicMaterial({
      map: backdropTex,
      transparent: true,
      depthWrite: false,
    });
    ownedGeos.push(backdropGeo);
    ownedMats.push(backdropMat);
    const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    backdropMesh.position.set(0, 1.55, -5.6);
    scene.add(backdropMesh);

    // Build shared procedural PBR entity textures (disposed on unmount)
    const maxAniso = isSw ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    entityTex = buildEntityTextures(maxAniso);

    const sharedUniforms = {
      time: { value: 0 },
      night: { value: 0.25 },
      wind: { value: 0.18 },
      sunDir: { value: new THREE.Vector3(0.5, 0.78, 0.58).normalize() },
    };

    const rigRoot = new THREE.Group();
    scene.add(rigRoot);

    const ensureRig = (id: CharacterId): ChelmekPlayerRig => {
      const existing = rigCache.get(id);
      if (existing) return existing;
      const rig = createPlayableCharacterRig(id, entityTex!, sharedUniforms);
      rig.g.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = !isSw;
          obj.receiveShadow = !isSw;
        }
      });
      rig.g.visible = false;
      rigRoot.add(rig.g);
      rigCache.set(id, rig);
      return rig;
    };

    let activeCharId: CharacterId = charIdRef.current;
    let activeRig = ensureRig(activeCharId);
    activeRig.g.visible = true;

    // Turntable interaction state
    let targetYaw = HERO_YAW;
    let curYaw = HERO_YAW;
    let targetPitch = HERO_PITCH;
    let curPitch = HERO_PITCH;
    let autoRotate = !isSw && !reducedMotion;
    let dragging = false;
    let activePointerId = -1;
    let lastX = 0;
    let lastY = 0;
    let seenResetSeq = resetSeqRef.current;

    const initSpec = CHARACTER_SPECS[activeCharId];
    let curDist = initSpec.previewFullDist;
    let curTargetY = initSpec.previewFullY;
    let curFlightMix = 0;
    let curUnibeamMix = 0;
    const targetAccent = new THREE.Color(initSpec.accentHex);
    const lookTarget = new THREE.Vector3(0, curTargetY, 0);
    const eyeLookVec = new THREE.Vector3(0, 1.55, 4);

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      activePointerId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      autoRotate = false;
      try {
        renderer?.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture error
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetYaw += dx * 0.0095;
      targetPitch = Math.max(-0.14, Math.min(0.46, targetPitch + dy * 0.0055));
    };
    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      dragging = false;
      activePointerId = -1;
      try {
        renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    const handleResize = () => {
      if (!renderer || disposed) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(120, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);
    window.addEventListener('resize', handleResize);

    // Software WebGL frame pacing (prevents headless/SwiftShader browser starvation)
    const scheduleNextSw = (cb: () => void) => {
      if (disposed || !renderer) return;
      const gl2 = renderer.getContext();
      if (typeof WebGL2RenderingContext !== 'undefined' && gl2 instanceof WebGL2RenderingContext) {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl2.flush();
          const poll = () => {
            if (disposed) {
              gl2.deleteSync(sync);
              return;
            }
            const status = gl2.clientWaitSync(sync, 0, 0);
            if (status === gl2.TIMEOUT_EXPIRED) {
              swTimer = window.setTimeout(poll, 16);
              return;
            }
            gl2.deleteSync(sync);
            swTimer = window.setTimeout(cb, 95);
          };
          swTimer = window.setTimeout(poll, 16);
          return;
        }
      }
      swTimer = window.setTimeout(cb, 110);
    };

    let lastNow = performance.now();
    let elapsed = 0;

    const renderFrame = () => {
      if (disposed || !renderer || renderer.getContext().isContextLost()) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      elapsed += dt;
      sharedUniforms.time.value = elapsed;

      // Sync selected character without recreating WebGL
      const desiredId = charIdRef.current;
      if (desiredId !== activeCharId) {
        activeRig.g.visible = false;
        activeCharId = desiredId;
        activeRig = ensureRig(activeCharId);
        activeRig.g.visible = true;
        targetAccent.set(CHARACTER_SPECS[activeCharId].accentHex);
        // Reset gentle yaw angle to show front 3/4 silhouette cleanly
        targetYaw = HERO_YAW;
        targetPitch = HERO_PITCH;
        if (!isSw && !reducedMotion) autoRotate = true;
      }

      // Sync reset trigger
      if (resetSeqRef.current !== seenResetSeq) {
        seenResetSeq = resetSeqRef.current;
        targetYaw = HERO_YAW;
        targetPitch = HERO_PITCH;
        if (!isSw && !reducedMotion) autoRotate = true;
      }

      if (autoRotate && !dragging) {
        targetYaw += dt * 0.22;
      }

      curYaw = THREE.MathUtils.damp(curYaw, targetYaw, 10, dt);
      curPitch = THREE.MathUtils.damp(curPitch, targetPitch, 10, dt);

      const spec = CHARACTER_SPECS[activeCharId];
      const wantFlight = (activeCharId === 'ironman' || activeCharId === 'neo') && flightRef.current;
      const targetFlight = wantFlight ? 1 : 0;
      curFlightMix = THREE.MathUtils.damp(curFlightMix, targetFlight, wantFlight ? 4.8 : 5.2, dt);
      if (Math.abs(curFlightMix - targetFlight) < 0.002) curFlightMix = targetFlight;

      const wantUnibeam = unibeamRef.current;
      const targetUnibeam = wantUnibeam ? 1 : 0;
      curUnibeamMix = THREE.MathUtils.damp(curUnibeamMix, targetUnibeam, 7.5, dt);
      if (Math.abs(curUnibeamMix - targetUnibeam) < 0.002) curUnibeamMix = targetUnibeam;

      // Camera framing adapts cleanly for silhouette, close-up portrait, and hovering flight
      let goalDist = zoomRef.current === 'close' ? spec.previewCloseDist : spec.previewFullDist;
      let goalY = zoomRef.current === 'close' ? spec.previewCloseY : spec.previewFullY;
      if ((activeCharId === 'ironman' || activeCharId === 'neo') && curFlightMix > 0.02) {
        const flightDist = zoomRef.current === 'close' ? 2.15 : 4.25;
        const flightY = zoomRef.current === 'close' ? 1.55 : 1.25;
        goalDist = THREE.MathUtils.lerp(goalDist, flightDist, curFlightMix);
        goalY = THREE.MathUtils.lerp(goalY, flightY, curFlightMix);
      }

      // Adjust distance gently for narrow aspect ratios so suit parts never clip
      const aspect = Math.max(0.55, camera.aspect);
      const minAspect = 0.92;
      const aspectBoost = aspect < minAspect ? 1 + (minAspect - aspect) * 0.68 : 1;
      curDist = THREE.MathUtils.damp(curDist, goalDist * aspectBoost, 7.5, dt);
      curTargetY = THREE.MathUtils.damp(curTargetY, goalY, 7.5, dt);

      const cp = Math.cos(curPitch);
      const sp = Math.sin(curPitch);
      camera.position.set(0, curTargetY + sp * curDist, cp * curDist);
      lookTarget.set(0, curTargetY, 0);
      camera.lookAt(lookTarget);

      // Update turntable orientation & rig animation
      rigRoot.rotation.y = curYaw;
      plinthGroup.rotation.y = curYaw;

      if (activeCharId === 'ironman') {
        const hoverLift = 0.38 + Math.sin(elapsed * 2.5) * 0.05;
        activeRig.g.position.set(0, curFlightMix * hoverLift, 0);
        activeRig.g.rotation.set(0, 0, 0);
        activeRig.setFlightState?.(curFlightMix, 0.06, Math.sin(elapsed * 1.4) * 0.08, curFlightMix * 0.32, curFlightMix * 0.55, elapsed);
        const repulse = wantFlight ? 0.46 + 0.14 * Math.sin(elapsed * 6.0) : 0;
        activeRig.setRepulsorFx?.(repulse, repulse, curUnibeamMix * 1.05, elapsed);
        activeRig.pose(0, 0, 0, elapsed, 0, 0, 0, 0, 0);
        accentPoint.intensity = THREE.MathUtils.damp(accentPoint.intensity, 0.62 + curFlightMix * 0.85 + curUnibeamMix * 1.0, 6, dt);
      } else if (activeCharId === 'neo') {
        const hoverLift = 0.36 + Math.sin(elapsed * 2.4) * 0.05;
        activeRig.g.position.set(0, curFlightMix * hoverLift, 0);
        activeRig.g.rotation.set(0, 0, 0);
        activeRig.setAirborneState?.({
          vy: 0,
          agl: curFlightMix * 1.8,
          isFlying: curFlightMix > 0.12,
          windup: 0,
          pitchRad: 0.08 * curFlightMix,
          bankRad: Math.sin(elapsed * 1.3) * 0.12 * curFlightMix,
          speedNorm: curFlightMix * 0.48,
          time: elapsed,
        });
        activeRig.pose(0, 0, 0, elapsed, 0, 0, 0, 0, 0, undefined, eyeLookVec, 0);
        activeRig.setAbilityFx?.(curFlightMix * 0.75 + curUnibeamMix * 0.85, elapsed);
        accentPoint.intensity = THREE.MathUtils.damp(accentPoint.intensity, 0.62 + curFlightMix * 0.7 + curUnibeamMix * 0.8, 6, dt);
      } else {
        const sprintPreviewMix = curUnibeamMix;
        activeRig.g.position.set(0, 0, 0);
        activeRig.g.rotation.z = 0;
        activeRig.setAirborneState?.({
          vy: 0,
          agl: 0,
          isFlying: false,
          windup: 0,
          pitchRad: 0,
          bankRad: 0,
          speedNorm: sprintPreviewMix,
          time: elapsed,
        });
        activeRig.pose(elapsed * 7.2 * sprintPreviewMix, sprintPreviewMix, sprintPreviewMix, elapsed, 0, 0, 0, 0, 0, undefined, eyeLookVec, sprintPreviewMix);
        activeRig.setAbilityFx?.(sprintPreviewMix, elapsed);
        accentPoint.intensity = THREE.MathUtils.damp(accentPoint.intensity, 0.62 + sprintPreviewMix * 0.95, 6, dt);
      }

      accentRingMat.color.lerp(targetAccent, Math.min(1, dt * 8));
      accentPoint.color.lerp(targetAccent, Math.min(1, dt * 8));
      backdropMesh.lookAt(camera.position);

      renderer.render(scene, camera);

      if (isSw) {
        scheduleNextSw(renderFrame);
      } else {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    // Paint initial frame immediately
    renderFrame();

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (swTimer !== null) window.clearTimeout(swTimer);
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', endDrag);
      dom.removeEventListener('pointercancel', endDrag);
      dom.removeEventListener('webglcontextlost', onContextLost);
      dom.removeEventListener('webglcontextrestored', onContextRestored);

      for (const rig of rigCache.values()) {
        rigRoot.remove(rig.g);
        rig.dispose?.();
      }
      rigCache.clear();

      for (const geo of ownedGeos) geo.dispose();
      for (const mat of ownedMats) mat.dispose();
      floorAlphaTex.dispose();
      backdropTex.dispose();
      entityTex?.dispose();
      envRT?.dispose();
      pmrem?.dispose();

      renderer?.dispose();
      try {
        renderer?.forceContextLoss();
      } catch {
        // ignore if already lost
      }
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  const spec = CHARACTER_SPECS[characterId];
  const isIronMan = characterId === 'ironman';
  const isNeo = characterId === 'neo';
  const isWonderWoman = characterId === 'wonderwoman';

  return (
    <div
      data-testid="character-preview-stage"
      className="relative w-full h-full min-h-[340px] sm:min-h-[420px] lg:min-h-0 rounded-lg border border-[#2b323b] bg-[#0b0d10] overflow-hidden select-none"
    >
      {/* Dedicated WebGL canvas mount — React renders no children inside */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={`Obrotowy podgląd 3D postaci ${spec.name}`}
      />

      {/* Graceful fallback if WebGL context is unavailable */}
      {webglUnavailable && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0d1014]">
          <div className="w-16 h-16 rounded-lg border border-[#2b323b] bg-[#13171c] flex items-center justify-center mb-3 text-[#c6a66b] font-display text-2xl font-bold">
            {spec.indexLabel}
          </div>
          <div className="font-display text-xl font-bold text-[#edf0f2]">{spec.name}</div>
          <div className="text-xs text-[#c6a66b] mt-0.5">{spec.role}</div>
          <p className="text-xs text-[#9ca6b1] max-w-xs mt-3 leading-relaxed">
            Podgląd 3D w menu wymaga aktywnego WebGL. Możesz nadal wybrać postać i uruchomić grę.
          </p>
        </div>
      )}

      {/* Non-blocking GLB download indicator / retry prompt */}
      {!webglUnavailable && (isNeo || isWonderWoman) && modelStatus === 'loading' && (
        <div
          role="status"
          data-testid="preview-model-loading"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center px-4"
        >
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#2b323b] bg-[#0b0d10]/85 px-3.5 py-2 text-xs font-medium text-[#d4dce5] shadow-lg">
            <span className="h-3.5 w-3.5 rounded-full border-2 border-[#c6a66b] border-t-transparent animate-spin" aria-hidden="true" />
            <span>Ładowanie modelu 3D ({spec.name})…</span>
          </div>
        </div>
      )}

      {!webglUnavailable && (isNeo || isWonderWoman) && modelStatus === 'error' && (
        <div
          data-testid="preview-model-error"
          className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0b0d10]/80"
        >
          <p className="text-xs font-medium text-[#fca5a5] max-w-xs">
            Nie udało się pobrać modelu 3D postaci {spec.name}.
          </p>
          <button
            type="button"
            onClick={() => void retryCharacterGlb(characterId)}
            className="mt-3 min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#c6a66b]/60 bg-[#181d24] text-xs font-semibold text-[#f3ead7] hover:bg-[#222832] transition cursor-pointer"
          >
            Ponów ładowanie
          </button>
        </div>
      )}

      {/* Top overlay: responsive orbit hint & active form readout (never overlaps on mobile) */}
      {!webglUnavailable && (
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <div className="text-[11px] font-medium tracking-wide text-[#9ca6b1] bg-[#0b0d10]/85 px-2.5 py-1 rounded border border-[#2b323b] shrink-0">
            <span className="sm:hidden">Obróć 360°</span>
            <span className="hidden sm:inline">Przeciągnij, aby obrócić 360°</span>
          </div>

          {(isIronMan || isNeo || isWonderWoman) && (
            <div
              className="text-[11px] font-mono-tabular uppercase tracking-wider bg-[#0b0d10]/85 px-2.5 py-1 rounded border border-[#2b323b] text-right truncate max-w-[64%]"
              style={{ color: spec.accentHex }}
            >
              {isIronMan
                ? flightPreview
                  ? 'Mark VII · Tryb Lotu'
                  : 'Mark VII · Pancerz'
                : isNeo
                  ? flightPreview
                    ? 'Matrix · Tryb Lotu'
                    : 'Wybraniec · Gotowość'
                  : unibeamPreview
                    ? 'Amazonka · Super Sprint'
                    : 'Amazonka · Postawa'}
            </div>
          )}
        </div>
      )}

      {/* Compact bottom viewport controls dock */}
      <div className="absolute inset-x-0 bottom-0 p-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none bg-gradient-to-t from-[#0b0d10] via-[#0b0d10]/70 to-transparent">
        <div className="pointer-events-auto inline-flex items-center rounded-md border border-[#2b323b] bg-[#13171c] overflow-hidden">
          <button
            type="button"
            data-testid="preview-zoom-full"
            onClick={() => setZoomMode('full')}
            aria-pressed={zoomMode === 'full'}
            className={`min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
              zoomMode === 'full'
                ? 'bg-[#222830] text-[#edf0f2]'
                : 'text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Sylwetka
          </button>
          <span aria-hidden="true" className="w-px h-5 bg-[#2b323b]" />
          <button
            type="button"
            data-testid="preview-zoom-close"
            onClick={() => setZoomMode('close')}
            aria-pressed={zoomMode === 'close'}
            className={`min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
              zoomMode === 'close'
                ? 'bg-[#222830] text-[#edf0f2]'
                : 'text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
            Zbliżenie
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {(isIronMan || isNeo) && (
            <div className="inline-flex items-center rounded-md border border-[#f59e0b]/55 bg-[#13171c] overflow-hidden">
              <button
                type="button"
                data-testid="preview-mode-ground"
                onClick={() => setFlightPreview(false)}
                aria-pressed={!flightPreview}
                className={`min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                  !flightPreview
                    ? isNeo
                      ? 'bg-[#15803d] text-[#edf0f2]'
                      : 'bg-[#bd453e] text-[#edf0f2]'
                    : 'text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                {isNeo ? 'Pieszo' : 'Pancerz'}
              </button>
              <span aria-hidden="true" className="w-px h-5 bg-[#2b323b]" />
              <button
                type="button"
                data-testid="preview-mode-flight"
                onClick={() => setFlightPreview(true)}
                aria-pressed={flightPreview}
                className={`min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                  flightPreview
                    ? isNeo
                      ? 'bg-[#15803d] text-[#edf0f2]'
                      : 'bg-[#bd453e] text-[#edf0f2]'
                    : 'text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
                }`}
              >
                <Rocket className="w-3.5 h-3.5" />
                Lot
              </button>
            </div>
          )}

          {isIronMan && (
            <button
              type="button"
              data-testid="preview-unibeam-toggle"
              onClick={() => setUnibeamPreview((u) => !u)}
              aria-pressed={unibeamPreview}
              className={`min-h-[40px] px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                unibeamPreview
                  ? 'border-[#38bdf8]/80 bg-[#0c2738] text-[#7dd3fc]'
                  : 'border-[#2b323b] bg-[#13171c] text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Reaktor: {unibeamPreview ? 'MAX' : 'CZUW.'}
            </button>
          )}

          {isWonderWoman && (
            <button
              type="button"
              data-testid="preview-sprint-toggle"
              onClick={() => setUnibeamPreview((u) => !u)}
              aria-pressed={unibeamPreview}
              className={`min-h-[40px] px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                unibeamPreview
                  ? 'border-[#f59e0b]/80 bg-[#3a2608] text-[#fde68a]'
                  : 'border-[#2b323b] bg-[#13171c] text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {unibeamPreview ? 'Super Sprint: ON' : 'Super Sprint'}
            </button>
          )}

          <button
            type="button"
            data-testid="preview-reset-btn"
            onClick={() => {
              setZoomMode('full');
              setResetSeq((n) => n + 1);
            }}
            aria-label="Resetuj kąt kamery"
            className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#2b323b] bg-[#13171c] text-xs font-semibold text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#191e24] inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}
