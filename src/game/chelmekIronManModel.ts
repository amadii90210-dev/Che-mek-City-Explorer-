import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import type { EntityTextureSet } from './chelmekTextures';
import { resolvePublicAssetUrl } from './chelmekAssetUrl';

export const IRON_MAN_FBX_URL = resolvePublicAssetUrl('assets/models/iron-man/iron-man.fbx');
const IRON_MAN_MANIFEST_URL = resolvePublicAssetUrl('assets/models/iron-man/manifest.json');
const IRON_MAN_TEX_DIR = resolvePublicAssetUrl('assets/models/iron-man/textures/');

const STRIP_NAMES = new Set([
  'Lamp',
  'Lamp001',
  'Lamp.001',
  'Camera',
  'Sphere',
  'concrete',
  'WGTS_rig',
  'metarig',
  'Empty',
]);

const _tmpMatA = new THREE.Matrix4();
const _tmpMatB = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();

function isValidFbxBuffer(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 27) return false;
  const bytes = new Uint8Array(buf, 0, Math.min(64, buf.byteLength));
  let header = '';
  for (let i = 0; i < bytes.length; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.startsWith('Kaydara FBX Binary') || header.trimStart().startsWith('; FBX');
}

function restoreExactBindPose(fbxRoot: THREE.Object3D): void {
  const boneBindWorld = new Map<THREE.Object3D, THREE.Matrix4>();
  fbxRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton) return;
    const { bones, boneInverses } = sm.skeleton;
    for (let i = 0; i < bones.length; i++) {
      if (bones[i] && boneInverses[i] && !boneBindWorld.has(bones[i])) {
        boneBindWorld.set(bones[i], boneInverses[i].clone().invert());
      }
    }
  });
  if (boneBindWorld.size === 0) return;

  fbxRoot.updateMatrixWorld(true);

  const traverseTopDown = (node: THREE.Object3D) => {
    const targetWorld = boneBindWorld.get(node);
    if (targetWorld && node.parent) {
      node.parent.updateMatrixWorld(true);
      _tmpMatA.copy(node.parent.matrixWorld).invert();
      _tmpMatB.multiplyMatrices(_tmpMatA, targetWorld);
      _tmpMatB.decompose(_tmpPos, _tmpQuat, _tmpScale);
      node.position.copy(_tmpPos);
      node.quaternion.copy(_tmpQuat);
      node.scale.copy(_tmpScale);
      node.updateMatrixWorld(true);
    }
    for (let i = 0; i < node.children.length; i++) {
      traverseTopDown(node.children[i]);
    }
  };
  traverseTopDown(fbxRoot);

  fbxRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      sm.skeleton.update();
    }
  });
}

function makeGlowSpriteTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.28, 'rgba(130, 240, 255, 0.92)');
    g.addColorStop(0.62, 'rgba(30, 175, 255, 0.42)');
    g.addColorStop(1, 'rgba(0, 110, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Composite multi-part PBR Mark VII Iron Man armor (1.92 m tall, facing +Z).
 * Used immediately so Iron Man always renders cleanly even when external iron-man.fbx is absent.
 */
interface ProceduralArmorResult {
  group: THREE.Group;
  headNode: THREE.Group;
  torsoNode: THREE.Group;
  leftArmNode: THREE.Group;
  rightArmNode: THREE.Group;
  leftLegNode: THREE.Group;
  rightLegNode: THREE.Group;
  chestAnchor: THREE.Object3D;
  leftPalmAnchor: THREE.Object3D;
  rightPalmAnchor: THREE.Object3D;
}

/**
 * Composite high-fidelity PBR Mark 85 / VII nanotech armor (1.92 m tall, facing +Z).
 * 65+ distinct mechanical components with physical clearcoats, gold faceplate, glowing cyan eye slits,
 * tri-ring Arc Reactor, articulated limb nodes, and palm repulsor emitters.
 */
export interface MachJetPlumeHandle {
  group: THREE.Group;
  update: (power: number, boost: number, time: number) => void;
  dispose: () => void;
}

/**
 * Reusable GLSL Mach-diamond supersonic plasma jet thruster plume.
 * Shared by Iron Man Mark VII boots/palms and twin-engine jet aircraft afterburners.
 */
export function createMachJetPlume(
  baseRadius = 0.068,
  baseLength = 0.78,
  opts: { boostHueShift?: number; intensityBoost?: number } = {},
): MachJetPlumeHandle {
  const boostHueShift = opts.boostHueShift ?? 1.0;
  const intensityBoost = opts.intensityBoost ?? 1.0;
  const group = new THREE.Group();

  const outerGeo = new THREE.CylinderGeometry(baseRadius * 0.56, baseRadius * 1.18, baseLength, 16, 10, true);
  outerGeo.translate(0, -baseLength * 0.5, 0);

  const coreGeo = new THREE.CylinderGeometry(baseRadius * 0.34, baseRadius * 0.62, baseLength * 0.64, 14, 8, true);
  coreGeo.translate(0, -baseLength * 0.32, 0);

  const ringGeo = new THREE.TorusGeometry(baseRadius * 0.44, baseRadius * 0.14, 8, 16);
  ringGeo.rotateX(Math.PI * 0.5);

  const uniforms = {
    uTime: { value: 0 },
    uPower: { value: 0 },
    uBoost: { value: 0 },
    uBoostHue: { value: boostHueShift },
    uGain: { value: intensityBoost },
  };

  const makePlumeShader = (isInnerCore: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uInner: { value: isInnerCore ? 1.0 : 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        uniform float uBoost;
        uniform float uInner;
        varying vec2 vUv;
        varying vec3 vNormV;
        varying vec3 vViewV;
        varying float vAngle;
        void main() {
          vUv = uv;
          float axial = 1.0 - uv.y;
          vAngle = atan(position.z, position.x);
          vec3 p = position;
          float pulse = sin(axial * 20.0 - uTime * 46.0 + vAngle * 2.0) * 0.065;
          float shockFlare = sin(axial * 14.0) * 0.04;
          float radialScale = 1.0 + (pulse + shockFlare * (0.5 + 0.5 * uBoost)) * axial * (1.0 - uInner * 0.35);
          p.xz *= radialScale * (0.9 + uBoost * 0.22);
          p.y *= 0.85 + uPower * 0.25 + uBoost * 0.55;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vNormV = normalize(normalMatrix * normal);
          vViewV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        uniform float uBoost;
        uniform float uBoostHue;
        uniform float uGain;
        uniform float uInner;
        varying vec2 vUv;
        varying vec3 vNormV;
        varying vec3 vViewV;
        varying float vAngle;
        void main() {
          float axial = clamp(1.0 - vUv.y, 0.0, 1.0);
          float fresnel = pow(clamp(abs(dot(normalize(vNormV), normalize(vViewV))), 0.0, 1.0), uInner > 0.5 ? 0.9 : 1.55);
          float throat = smoothstep(0.0, 0.05, axial);
          float tailFade = pow(max(0.0, 1.0 - axial), uInner > 0.5 ? 1.55 : 1.18);
          float machWave = max(0.0, cos((axial * 4.4 - 0.14) * 6.2831853));
          float machDiamonds = pow(machWave, 5.0) * smoothstep(0.02, 0.14, axial) * (1.0 - smoothstep(0.55, 0.96, axial));
          float turb = 0.78 + 0.22 * sin(axial * 32.0 - uTime * 58.0 + vAngle * 3.0) * cos(axial * 21.0 - uTime * 41.0);

          vec3 colThroat = vec3(1.0, 0.99, 0.95);
          vec3 colCyan = vec3(0.24, 0.78, 1.0);
          vec3 colBoostAmber = vec3(1.0, 0.62, 0.18);
          vec3 bodyCol = mix(colCyan, colBoostAmber, clamp(uBoost * 0.65 * uBoostHue, 0.0, 0.78));
          vec3 tipCol = mix(vec3(0.05, 0.38, 0.92), vec3(0.95, 0.34, 0.08), clamp(uBoost * 0.7 * uBoostHue, 0.0, 0.85));

          vec3 col = mix(bodyCol, tipCol, smoothstep(0.25, 0.95, axial));
          col = mix(col, colThroat, smoothstep(0.32, 0.0, axial) * 0.9 + machDiamonds * 0.88 + uInner * 0.45);

          float density = throat * tailFade * fresnel * turb * (0.62 + machDiamonds * 1.15);
          float alpha = clamp(density * uPower * (uInner > 0.5 ? 1.35 : 0.95) * uGain, 0.0, 0.98);
          gl_FragColor = vec4(col * (1.15 + machDiamonds * 0.85 + uBoost * 0.35), alpha);
        }
      `,
    });

  const outerMat = makePlumeShader(false);
  const coreMat = makePlumeShader(true);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#dff8ff',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  const nozzleRing = new THREE.Mesh(ringGeo, ringMat);
  outerMesh.renderOrder = 8;
  coreMesh.renderOrder = 9;
  nozzleRing.renderOrder = 9;
  outerMesh.frustumCulled = false;
  coreMesh.frustumCulled = false;
  group.add(outerMesh, coreMesh, nozzleRing);
  group.visible = false;

  return {
    group,
    update: (power, boost, time) => {
      const p = THREE.MathUtils.clamp(power, 0, 1.35);
      const b = THREE.MathUtils.clamp(boost, 0, 1);
      group.visible = p > 0.025;
      if (!group.visible) return;
      for (const m of [outerMat, coreMat]) {
        m.uniforms.uTime.value = time;
        m.uniforms.uPower.value = p;
        m.uniforms.uBoost.value = b;
      }
      const flicker = 0.92 + 0.08 * Math.sin(time * 47.0);
      ringMat.opacity = Math.min(0.95, p * 0.85 * flicker);
      ringMat.color.setHex(b > 0.55 && boostHueShift > 0.5 ? 0xffe4b8 : 0xdff8ff);
      nozzleRing.scale.setScalar(0.85 + p * 0.3 + b * 0.25);
    },
    dispose: () => {
      outerGeo.dispose();
      coreGeo.dispose();
      ringGeo.dispose();
      outerMat.dispose();
      coreMat.dispose();
      ringMat.dispose();
    },
  };
}

function buildProceduralMark7Armor(lowPerf: boolean): ProceduralArmorResult {
  const g = new THREE.Group();
  g.name = 'iron_man_procedural_mark85';

  const crimsonMat = new THREE.MeshPhysicalMaterial({
    color: '#981417',
    roughness: 0.24,
    metalness: 0.86,
    clearcoat: 0.56,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.18,
    ior: 1.56,
    specularIntensity: 0.88,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: '#e5b84b',
    roughness: 0.22,
    metalness: 0.90,
    clearcoat: 0.56,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.22,
    ior: 1.58,
    specularIntensity: 0.90,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#252c35',
    roughness: 0.44,
    metalness: 0.78,
    envMapIntensity: 1.05,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: '#d4dbe4',
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.18,
  });
  const reactorMat = new THREE.MeshStandardMaterial({
    color: '#cffafe',
    emissive: '#38bdf8',
    emissiveIntensity: 2.1,
    roughness: 0.12,
    metalness: 0.05,
  });
  const thrusterNozzleMat = new THREE.MeshStandardMaterial({
    color: '#181b20',
    roughness: 0.42,
    metalness: 0.84,
    envMapIntensity: 1.05,
  });

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    parent: THREE.Object3D = g,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx !== 0 || ry !== 0 || rz !== 0) m.rotation.set(rx, ry, rz);
    m.castShadow = !lowPerf;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // 1. Head & Neck assembly (center y = 1.74)
  const headNode = new THREE.Group();
  headNode.name = 'ironman_head';
  headNode.position.set(0, 1.74, 0.01);
  g.add(headNode);

  // Cranial dome vault & brow ridge crest
  addPart(new THREE.SphereGeometry(0.128, 16, 14), crimsonMat, 0, 0.015, -0.012, 0, 0, 0, headNode);
  addPart(new THREE.BoxGeometry(0.145, 0.038, 0.09), crimsonMat, 0, 0.075, 0.035, -0.15, 0, 0, headNode);
  // Gold faceplate: forehead shield, cheek plates & beveled chin
  addPart(new THREE.BoxGeometry(0.155, 0.095, 0.08), goldMat, 0, 0.02, 0.065, -0.07, 0, 0, headNode);
  addPart(new THREE.BoxGeometry(0.045, 0.11, 0.07), crimsonMat, -0.075, -0.01, 0.045, 0, 0.12, 0, headNode);
  addPart(new THREE.BoxGeometry(0.045, 0.11, 0.07), crimsonMat, 0.075, -0.01, 0.045, 0, -0.12, 0, headNode);
  addPart(new THREE.BoxGeometry(0.115, 0.065, 0.08), goldMat, 0, -0.085, 0.068, 0.16, 0, 0, headNode);
  // Slanted cyan crystalline eye slits (emissive HUD glow)
  addPart(new THREE.BoxGeometry(0.046, 0.013, 0.02), reactorMat, -0.044, 0.024, 0.112, 0, 0, 0.12, headNode);
  addPart(new THREE.BoxGeometry(0.046, 0.013, 0.02), reactorMat, 0.044, 0.024, 0.112, 0, 0, -0.12, headNode);
  // Auricular ear pods left & right
  addPart(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 12), goldMat, -0.125, 0, 0, 0, 0, Math.PI / 2, headNode);
  addPart(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 12), goldMat, 0.125, 0, 0, 0, 0, Math.PI / 2, headNode);

  // Armored neck cylinder & crimson gorget collar ring
  addPart(new THREE.CylinderGeometry(0.068, 0.082, 0.12, 12), titaniumMat, 0, 1.60, 0);
  addPart(new THREE.TorusGeometry(0.115, 0.025, 8, 18), crimsonMat, 0, 1.56, 0.01, Math.PI / 2, 0, 0);

  // 2. Torso Cuirass & Arc Reactor (center y = 1.36)
  const torsoNode = new THREE.Group();
  torsoNode.name = 'ironman_torso';
  g.add(torsoNode);

  // Heavy pectoral chest cuirass
  addPart(new THREE.BoxGeometry(0.44, 0.36, 0.28), crimsonMat, 0, 1.37, 0.02, 0.05, 0, 0, torsoNode);
  // Clavicle trim bars
  addPart(new THREE.BoxGeometry(0.17, 0.04, 0.06), silverMat, -0.12, 1.51, 0.08, 0, 0, 0.14, torsoNode);
  addPart(new THREE.BoxGeometry(0.17, 0.04, 0.06), silverMat, 0.12, 1.51, 0.08, 0, 0, -0.14, torsoNode);
  // Gold pectoral strike plates
  addPart(new THREE.BoxGeometry(0.165, 0.12, 0.05), goldMat, -0.115, 1.44, 0.155, -0.12, 0.16, 0, torsoNode);
  addPart(new THREE.BoxGeometry(0.165, 0.12, 0.05), goldMat, 0.115, 1.44, 0.155, -0.12, -0.16, 0, torsoNode);

  // Tri-ring RT Arc Reactor assembly at (0, 1.41, 0.16)
  addPart(new THREE.CylinderGeometry(0.076, 0.084, 0.028, 18), titaniumMat, 0, 1.41, 0.158, Math.PI / 2, 0, 0, torsoNode);
  addPart(new THREE.CylinderGeometry(0.058, 0.062, 0.034, 18), silverMat, 0, 1.41, 0.166, Math.PI / 2, 0, 0, torsoNode);
  addPart(new THREE.CylinderGeometry(0.044, 0.044, 0.040, 18), reactorMat, 0, 1.41, 0.174, Math.PI / 2, 0, 0, torsoNode);

  const chestAnchor = new THREE.Object3D();
  chestAnchor.name = 'ironman_chest_anchor';
  chestAnchor.position.set(0, 1.41, 0.22);
  torsoNode.add(chestAnchor);

  // Dorsal spinal pack & twin gold flight stabilizer flaps
  addPart(new THREE.BoxGeometry(0.30, 0.32, 0.10), crimsonMat, 0, 1.40, -0.15, -0.06, 0, 0, torsoNode);
  addPart(new THREE.BoxGeometry(0.075, 0.24, 0.05), goldMat, -0.085, 1.42, -0.185, -0.08, 0, 0, torsoNode);
  addPart(new THREE.BoxGeometry(0.075, 0.24, 0.05), goldMat, 0.085, 1.42, -0.185, -0.08, 0, 0, torsoNode);
  // Twin dorsal micro-thruster exhaust nozzles
  addPart(new THREE.CylinderGeometry(0.032, 0.022, 0.04, 10), thrusterNozzleMat, -0.085, 1.28, -0.19, -Math.PI / 2, 0, 0, torsoNode);
  addPart(new THREE.CylinderGeometry(0.032, 0.022, 0.04, 10), thrusterNozzleMat, 0.085, 1.28, -0.19, -Math.PI / 2, 0, 0, torsoNode);

  // 3. Segmented Abdominal Nanotech Flex-Ribs & Pelvis (y = 1.13 to 0.95)
  addPart(new THREE.CylinderGeometry(0.18, 0.16, 0.24, 14), titaniumMat, 0, 1.13, 0.01, 0, 0, 0, torsoNode);
  // 3 curved horizontal nanotech abdominal armor rib bands
  for (let i = 0; i < 3; i++) {
    const ry = 1.20 - i * 0.065;
    addPart(new THREE.BoxGeometry(0.28, 0.048, 0.19), crimsonMat, 0, ry, 0.035, 0, 0, 0, torsoNode);
    addPart(new THREE.BoxGeometry(0.07, 0.048, 0.20), goldMat, 0, ry, 0.04, 0, 0, 0, torsoNode);
  }
  // Lateral rib obliques
  addPart(new THREE.BoxGeometry(0.06, 0.18, 0.12), goldMat, -0.16, 1.13, 0.02, 0, 0, 0.1, torsoNode);
  addPart(new THREE.BoxGeometry(0.06, 0.18, 0.12), goldMat, 0.16, 1.13, 0.02, 0, 0, -0.1, torsoNode);

  // Pelvic girdle & hip pod discs
  addPart(new THREE.BoxGeometry(0.34, 0.15, 0.24), crimsonMat, 0, 0.95, 0.01, 0, 0, 0, torsoNode);
  addPart(new THREE.BoxGeometry(0.12, 0.14, 0.16), crimsonMat, 0, 0.93, 0.06, 0.14, 0, 0, torsoNode);
  addPart(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12), goldMat, -0.18, 0.96, 0.02, 0, 0, Math.PI / 2, torsoNode);
  addPart(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12), goldMat, 0.18, 0.96, 0.02, 0, 0, Math.PI / 2, torsoNode);

  // 4. Arms & Palm Repulsors
  const createArm = (side: -1 | 1): { armNode: THREE.Group; palmAnchor: THREE.Object3D } => {
    const armNode = new THREE.Group();
    armNode.name = side > 0 ? 'ironman_arm_left' : 'ironman_arm_right';
    armNode.position.set(side * 0.27, 1.48, 0.01);
    g.add(armNode);

    // Shoulder gimbal sphere & layered pauldron
    addPart(new THREE.SphereGeometry(0.088, 12, 10), titaniumMat, 0, 0, 0, 0, 0, 0, armNode);
    addPart(new THREE.SphereGeometry(0.115, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), crimsonMat, side * 0.035, 0.03, 0, 0, 0, side * -0.22, armNode);
    addPart(new THREE.BoxGeometry(0.13, 0.06, 0.15), goldMat, side * 0.055, 0.06, 0, 0, 0, side * 0.25, armNode);
    addPart(new THREE.TorusGeometry(0.10, 0.016, 6, 14), silverMat, side * 0.035, 0.01, 0, Math.PI / 2, 0, 0, armNode);

    // Bicep cylinder & gold inner plate
    addPart(new THREE.CylinderGeometry(0.065, 0.058, 0.24, 12), crimsonMat, 0, -0.14, 0, 0, 0, 0, armNode);
    addPart(new THREE.BoxGeometry(0.05, 0.20, 0.06), goldMat, side * -0.04, -0.14, 0.01, 0, 0, 0, armNode);

    // Elbow articulation disc & guard plate
    addPart(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), titaniumMat, 0, -0.28, 0, 0, 0, Math.PI / 2, armNode);
    addPart(new THREE.BoxGeometry(0.08, 0.06, 0.08), crimsonMat, 0, -0.28, -0.04, 0, 0, 0, armNode);

    // Forearm gauntlet sleeve, dorsal missile pod & lateral gold fin
    addPart(new THREE.CylinderGeometry(0.068, 0.054, 0.26, 12), crimsonMat, 0, -0.43, 0.01, 0.04, 0, 0, armNode);
    addPart(new THREE.BoxGeometry(0.04, 0.18, 0.04), silverMat, 0, -0.42, 0.055, 0, 0, 0, armNode);
    addPart(new THREE.BoxGeometry(0.03, 0.16, 0.08), goldMat, side * 0.052, -0.43, 0.01, 0, 0, 0, armNode);
    addPart(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 12), goldMat, 0, -0.56, 0.01, 0, 0, 0, armNode);

    // Combat hand & articulated knuckle guards
    addPart(new THREE.BoxGeometry(0.085, 0.09, 0.07), crimsonMat, 0, -0.62, 0.015, 0, 0, 0, armNode);
    for (let f = 0; f < 4; f++) {
      const fx = (f - 1.5) * 0.019;
      addPart(new THREE.BoxGeometry(0.016, 0.06, 0.02), silverMat, fx, -0.69, 0.015, 0, 0, 0, armNode);
    }

    // Palm Repulsor emitter node (concave silver bezel + glowing cyan core)
    addPart(new THREE.CylinderGeometry(0.032, 0.024, 0.018, 12), silverMat, 0, -0.62, 0.038, Math.PI / 2, 0, 0, armNode);
    addPart(new THREE.SphereGeometry(0.022, 10, 10), reactorMat, 0, -0.62, 0.045, 0, 0, 0, armNode);

    const palmAnchor = new THREE.Object3D();
    palmAnchor.name = side > 0 ? 'ironman_left_palm_anchor' : 'ironman_right_palm_anchor';
    palmAnchor.position.set(0, -0.62, 0.05);
    armNode.add(palmAnchor);

    return { armNode, palmAnchor };
  };

  const leftArmData = createArm(1);
  const rightArmData = createArm(-1);

  // 5. Muscular Thighs, Double-hinge Knees & Armored Boots (y = 0.90 to 0)
  const createLeg = (side: -1 | 1): THREE.Group => {
    const legNode = new THREE.Group();
    legNode.name = side > 0 ? 'ironman_leg_left' : 'ironman_leg_right';
    legNode.position.set(side * 0.15, 0.90, 0.01);
    g.add(legNode);

    // Hip joint ball & muscular thigh cylinder
    addPart(new THREE.SphereGeometry(0.082, 12, 10), titaniumMat, 0, 0, 0, 0, 0, 0, legNode);
    addPart(new THREE.CylinderGeometry(0.098, 0.080, 0.44, 14), crimsonMat, 0, -0.22, 0.01, 0, 0, side * -0.05, legNode);
    addPart(new THREE.BoxGeometry(0.12, 0.32, 0.06), goldMat, 0, -0.21, 0.075, 0, 0, side * -0.05, legNode);
    addPart(new THREE.BoxGeometry(0.04, 0.22, 0.08), crimsonMat, side * 0.082, -0.22, 0.01, 0, 0, 0, legNode);

    // Articulated dual-disc knee cop with gold strike chevron
    addPart(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 12), titaniumMat, 0, -0.45, 0.01, 0, 0, Math.PI / 2, legNode);
    addPart(new THREE.BoxGeometry(0.12, 0.11, 0.085), goldMat, 0, -0.45, 0.07, 0, 0, 0, legNode);
    addPart(new THREE.ConeGeometry(0.05, 0.07, 4), crimsonMat, 0, -0.45, 0.11, -Math.PI / 2, 0, 0, legNode);

    // Shin & calf greave with gold ridge & silver achilles stabilizer
    addPart(new THREE.CylinderGeometry(0.082, 0.066, 0.40, 12), crimsonMat, 0, -0.68, 0.005, 0, 0, 0, legNode);
    addPart(new THREE.BoxGeometry(0.065, 0.34, 0.05), goldMat, 0, -0.68, 0.068, 0, 0, 0, legNode);
    addPart(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 8), silverMat, 0, -0.68, -0.065, 0, 0, 0, legNode);

    // Ankle ball joint
    addPart(new THREE.SphereGeometry(0.062, 10, 8), titaniumMat, 0, -0.88, 0.01, 0, 0, 0, legNode);

    // Armored combat boot sabaton
    addPart(new THREE.BoxGeometry(0.13, 0.10, 0.25), crimsonMat, 0, -0.93, 0.04, 0, 0, 0, legNode);
    addPart(new THREE.BoxGeometry(0.12, 0.07, 0.10), goldMat, 0, -0.94, 0.13, 0, 0, 0, legNode);
    addPart(new THREE.BoxGeometry(0.135, 0.035, 0.26), titaniumMat, 0, -0.985, 0.04, 0, 0, 0, legNode);

    // Recessed boot thruster nozzle cup & glowing cyan core
    addPart(new THREE.CylinderGeometry(0.042, 0.054, 0.03, 12), thrusterNozzleMat, 0, -0.995, 0.01, 0, 0, 0, legNode);
    addPart(new THREE.SphereGeometry(0.025, 10, 8), reactorMat, 0, -0.995, 0.01, 0, 0, 0, legNode);

    return legNode;
  };

  const leftLegNode = createLeg(1);
  const rightLegNode = createLeg(-1);

  return {
    group: g,
    headNode,
    torsoNode,
    leftArmNode: leftArmData.armNode,
    rightArmNode: rightArmData.armNode,
    leftLegNode,
    rightLegNode,
    chestAnchor,
    leftPalmAnchor: leftArmData.palmAnchor,
    rightPalmAnchor: rightArmData.palmAnchor,
  };
}

export interface IronManBonePoseInput {
  headPitch: number;
  headYaw: number;
  spinePitch: number;
  armLeftPitch: number;
  armLeftRoll: number;
  armRightPitch: number;
  armRightRoll: number;
  forearmLeftBend: number;
  forearmRightBend: number;
  legLeftPitch: number;
  legLeftRoll: number;
  legRightPitch: number;
  legRightRoll: number;
  shinLeftBend: number;
  shinRightBend: number;
}

export interface IronManVisualRig {
  root: THREE.Group;
  visualPivot: THREE.Group;
  shadowMesh: THREE.Mesh;
  chestAnchor: THREE.Object3D;
  leftPalmAnchor: THREE.Object3D;
  rightPalmAnchor: THREE.Object3D;
  headNode?: THREE.Group;
  leftArmNode?: THREE.Group;
  rightArmNode?: THREE.Group;
  leftLegNode?: THREE.Group;
  rightLegNode?: THREE.Group;
  hasExternalModel: () => boolean;
  applyBonePose: (pose: IronManBonePoseInput) => void;
  getFootOffsets: () => [number, number] | null;
  chestLight: THREE.PointLight;
  leftHandLight: THREE.PointLight;
  rightHandLight: THREE.PointLight;
  setFlightVfx: (flightMix: number, boost: number, time: number) => void;
  setCombatVfx: (leftInt: number, rightInt: number, unibeamInt: number, time: number) => void;
  setShadowOpacity: (opacity: number) => void;
  isLoaded: () => boolean;
  dispose: () => void;
}

interface CachedFbxAssets {
  buffer: ArrayBuffer;
  emissiveTex: THREE.Texture | null;
  specTex: THREE.Texture | null;
  roughTex: THREE.Texture | null;
  normalTex: THREE.Texture | null;
}

function buildRoughnessFromSpecularTex(specTex: THREE.Texture | null): THREE.Texture | null {
  const img = specTex?.image as (HTMLImageElement | HTMLCanvasElement | undefined);
  if (!img || typeof document === 'undefined') return null;
  const w = (img as HTMLImageElement).naturalWidth || img.width || 0;
  const h = (img as HTMLImageElement).naturalHeight || img.height || 0;
  if (w < 4 || h < 4) return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      const rough = Math.round(255 * THREE.MathUtils.clamp(0.72 - lum * 0.48, 0.22, 0.74));
      d[i] = rough;
      d[i + 1] = rough;
      d[i + 2] = rough;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const roughTex = new THREE.CanvasTexture(canvas);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = 4;
    roughTex.userData.persistentCache = true;
    roughTex.needsUpdate = true;
    return roughTex;
  } catch {
    return null;
  }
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
      if (w > 1e-5) {
        pairs.push({ idx: indices[baseSrc + k], w });
      }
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

let cachedFbxAssetsPromise: Promise<CachedFbxAssets | null> | null = null;

function loadCachedFbxAssets(): Promise<CachedFbxAssets | null> {
  if (cachedFbxAssetsPromise) return cachedFbxAssetsPromise;
  cachedFbxAssetsPromise = (async () => {
    try {
      if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
      const mRes = await fetch(IRON_MAN_MANIFEST_URL, { cache: 'no-cache' });
      if (!mRes.ok) return null;
      const mCt = (mRes.headers.get('content-type') || '').toLowerCase();
      if (!mCt.includes('json')) return null;
      const manifest = (await mRes.json()) as { enabled?: boolean; file?: string };
      if (!manifest?.enabled || !manifest.file) return null;

      const fbxUrl = manifest.file.startsWith('/')
        ? resolvePublicAssetUrl(manifest.file)
        : resolvePublicAssetUrl(`assets/models/iron-man/${manifest.file}`);
      const fbxRes = await fetch(fbxUrl);
      if (!fbxRes.ok) return null;
      const fbxCt = (fbxRes.headers.get('content-type') || '').toLowerCase();
      if (fbxCt.includes('text/html')) return null;

      const buffer = await fbxRes.arrayBuffer();
      if (!isValidFbxBuffer(buffer)) return null;

      const texLoader = new THREE.TextureLoader();
      const loadOptTex = (url: string, isSRGB: boolean): Promise<THREE.Texture | null> =>
        new Promise((resolve) => {
          texLoader.load(
            url,
            (tex) => {
              tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              tex.anisotropy = 4;
              tex.needsUpdate = true;
              resolve(tex);
            },
            undefined,
            () => resolve(null),
          );
        });

      const [emissiveTex, specTex, normalTex] = await Promise.all([
        loadOptTex(`${IRON_MAN_TEX_DIR}M-COC_iOS_HERO_Tony_Stark_Iron_Man_Mark_VII_Body_E.png`, true),
        loadOptTex(`${IRON_MAN_TEX_DIR}M-COC_iOS_HERO_Tony_Stark_Iron_Man_Mark_VII_Body_S.png`, false),
        loadOptTex(`${IRON_MAN_TEX_DIR}M-COC_iOS_HERO_Tony_Stark_Iron_Man_Mark_VII_Body_N.png`, false),
      ]);
      if (emissiveTex) emissiveTex.userData.persistentCache = true;
      if (specTex) specTex.userData.persistentCache = true;
      if (normalTex) normalTex.userData.persistentCache = true;
      const roughTex = buildRoughnessFromSpecularTex(specTex);

      return { buffer, emissiveTex, specTex, roughTex, normalTex };
    } catch {
      return null;
    }
  })();
  return cachedFbxAssetsPromise;
}

interface BoundBoneCtrl {
  bone: THREE.Object3D;
  bindQuat: THREE.Quaternion;
  localAxisX: THREE.Vector3;
  localAxisY: THREE.Vector3;
  localAxisZ: THREE.Vector3;
}

function bindRigifyBone(fbxRoot: THREE.Object3D, name: string): BoundBoneCtrl | null {
  const bone = fbxRoot.getObjectByName(name);
  if (!bone) return null;
  const worldQ = new THREE.Quaternion();
  bone.getWorldQuaternion(worldQ);
  const invWorldQ = worldQ.clone().invert();
  return {
    bone,
    bindQuat: bone.quaternion.clone(),
    localAxisX: new THREE.Vector3(1, 0, 0).applyQuaternion(invWorldQ).normalize(),
    localAxisY: new THREE.Vector3(0, 1, 0).applyQuaternion(invWorldQ).normalize(),
    localAxisZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invWorldQ).normalize(),
  };
}

const _qRotX = new THREE.Quaternion();
const _qRotY = new THREE.Quaternion();
const _qRotZ = new THREE.Quaternion();
const _vAnchor = new THREE.Vector3();

function rotateBoundBone(
  ctrl: BoundBoneCtrl | null,
  pitchX: number,
  yawY: number,
  rollZ: number,
): void {
  if (!ctrl) return;
  ctrl.bone.quaternion.copy(ctrl.bindQuat);
  if (Math.abs(yawY) > 1e-4) {
    _qRotY.setFromAxisAngle(ctrl.localAxisY, yawY);
    ctrl.bone.quaternion.multiply(_qRotY);
  }
  if (Math.abs(rollZ) > 1e-4) {
    _qRotZ.setFromAxisAngle(ctrl.localAxisZ, rollZ);
    ctrl.bone.quaternion.multiply(_qRotZ);
  }
  if (Math.abs(pitchX) > 1e-4) {
    _qRotX.setFromAxisAngle(ctrl.localAxisX, pitchX);
    ctrl.bone.quaternion.multiply(_qRotX);
  }
}

export function createIronManVisualRig(lowPerf: boolean, textures?: EntityTextureSet): IronManVisualRig {
  const root = new THREE.Group();
  root.name = 'iron_man_root';

  const visualPivot = new THREE.Group();
  visualPivot.name = 'iron_man_visual_pivot';
  root.add(visualPivot);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures?.contactShadowMap ?? null,
    color: '#000000',
    transparent: true,
    opacity: textures?.contactShadowMap ? 0.64 : 0.28,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.12), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.014;
  root.add(shadowMesh);

  // Procedural Mark 85 fallback armor shown immediately until external FBX resolves
  const armor = buildProceduralMark7Armor(lowPerf);
  visualPivot.add(armor.group);

  let fallbackArmorGroup: THREE.Group | null = armor.group;

  // Keep anchors attached directly to visualPivot (scale 1.0) so swap to FBX never detaches VFX/lights
  const chestAnchor = new THREE.Object3D();
  chestAnchor.name = 'ironman_chest_anchor';
  chestAnchor.position.set(0, 1.41, 0.22);
  visualPivot.add(chestAnchor);

  const leftPalmAnchor = new THREE.Object3D();
  leftPalmAnchor.name = 'ironman_left_palm_anchor';
  leftPalmAnchor.position.set(0.28, 0.88, 0.08);
  visualPivot.add(leftPalmAnchor);

  const rightPalmAnchor = new THREE.Object3D();
  rightPalmAnchor.name = 'ironman_right_palm_anchor';
  rightPalmAnchor.position.set(-0.28, 0.88, 0.08);
  visualPivot.add(rightPalmAnchor);

  // Separate external lighting & additive energy glow VFX
  const glowTex = makeGlowSpriteTex();
  const makeSprite = (scale: number) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#bfefff',
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scale, scale, 1);
    return { sp, mat };
  };

  const chestGlow = makeSprite(0.18);
  chestAnchor.add(chestGlow.sp);

  const chestUnibeamCoreMat = new THREE.MeshBasicMaterial({
    color: '#e0fbff',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const chestUnibeamCore = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), chestUnibeamCoreMat);
  chestAnchor.add(chestUnibeamCore);

  const leftPalmGlow = makeSprite(0.14);
  leftPalmAnchor.add(leftPalmGlow.sp);

  const rightPalmGlow = makeSprite(0.14);
  rightPalmAnchor.add(rightPalmGlow.sp);

  const makeBootJet = (sx: number) => {
    const jetPivot = new THREE.Group();
    jetPivot.position.set(sx * 0.21, 0.025, -0.015);
    const plume = createMachJetPlume(0.068, 0.82, { boostHueShift: 0.82, intensityBoost: 1.05 });
    const flare = makeSprite(0.28);
    flare.mat.opacity = 0;
    jetPivot.add(plume.group, flare.sp);
    jetPivot.visible = false;
    visualPivot.add(jetPivot);
    return { jetPivot, plume, flare, defaultX: sx * 0.21 };
  };
  const bootJetL = makeBootJet(1);
  const bootJetR = makeBootJet(-1);

  const palmJetL = createMachJetPlume(0.036, 0.42, { boostHueShift: 0.4, intensityBoost: 0.9 });
  palmJetL.group.position.set(0, -0.02, 0.01);
  leftPalmAnchor.add(palmJetL.group);
  const palmJetR = createMachJetPlume(0.036, 0.42, { boostHueShift: 0.4, intensityBoost: 0.9 });
  palmJetR.group.position.set(0, -0.02, 0.01);
  rightPalmAnchor.add(palmJetR.group);

  const chestLight = new THREE.PointLight('#6be6ff', 1.2, 4.8, 1.8);
  chestAnchor.add(chestLight);

  const leftHandLight = new THREE.PointLight('#67e8f9', 0, 3.8, 1.8);
  leftPalmAnchor.add(leftHandLight);

  const rightHandLight = new THREE.PointLight('#67e8f9', 0, 3.8, 1.8);
  rightPalmAnchor.add(rightHandLight);

  const bootThrusterLight = new THREE.PointLight('#38bdf8', 0, 5.5, 1.8);
  bootThrusterLight.position.set(0, -0.18, -0.02);
  visualPivot.add(bootThrusterLight);

  let fbxModelGroup: THREE.Group | null = null;
  let fbxHasWeightedLimbs = false;
  let fbxBones: {
    spine: BoundBoneCtrl | null;
    chest: BoundBoneCtrl | null;
    head: BoundBoneCtrl | null;
    upperArmL: BoundBoneCtrl | null;
    forearmL: BoundBoneCtrl | null;
    upperArmR: BoundBoneCtrl | null;
    forearmR: BoundBoneCtrl | null;
    thighL: BoundBoneCtrl | null;
    shinL: BoundBoneCtrl | null;
    thighR: BoundBoneCtrl | null;
    shinR: BoundBoneCtrl | null;
    handL: THREE.Object3D | null;
    handR: THREE.Object3D | null;
    footL: THREE.Object3D | null;
    footR: THREE.Object3D | null;
    chestBone: THREE.Object3D | null;
  } | null = null;

  let loaded = true;
  let disposed = false;

  const syncAnchorToBone = (anchor: THREE.Object3D, bone: THREE.Object3D | null, fwdOffset = 0) => {
    if (!bone || !fbxModelGroup) return;
    bone.getWorldPosition(_vAnchor);
    visualPivot.worldToLocal(_vAnchor);
    _vAnchor.z += fwdOffset;
    anchor.position.copy(_vAnchor);
  };

  void (async () => {
    try {
      const assets = await loadCachedFbxAssets();
      if (!assets || disposed) return;

      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        const clean = url.split('?')[0];
        if (clean.toLowerCase().endsWith('.png') && !clean.includes('/textures/')) {
          const fileName = clean.split(/[/\\]/).pop() || clean;
          return `${IRON_MAN_TEX_DIR}${fileName}`;
        }
        return url;
      });
      const loader = new FBXLoader(manager);
      const fbxObj = loader.parse(assets.buffer.slice(0), IRON_MAN_TEX_DIR);
      if (disposed) {
        disposeObjectTree(fbxObj);
        return;
      }

      const toRemove: THREE.Object3D[] = [];
      fbxObj.traverse((child) => {
        if (child === fbxObj) return;
        const n = child.name || '';
        if (
          STRIP_NAMES.has(n) ||
          n.startsWith('WGT-rig_') ||
          (child as THREE.Light).isLight ||
          (child as THREE.Camera).isCamera
        ) {
          toRemove.push(child);
        }
      });
      for (const node of toRemove) {
        node.parent?.remove(node);
        disposeObjectTree(node);
      }

      fbxObj.traverse((child) => {
        const sm = child as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.geometry) {
          normalizeSkinWeightsToMax4(sm.geometry);
        }
      });

      restoreExactBindPose(fbxObj);

      // Measure actual skinned vertex bounds in bind pose for exact 1.92m ground alignment
      fbxObj.updateMatrixWorld(true);
      const skBox = new THREE.Box3();
      const tmpV = new THREE.Vector3();
      fbxObj.traverse((child) => {
        const sm = child as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.geometry?.attributes?.position) {
          const posAttr = sm.geometry.attributes.position;
          for (let i = 0; i < posAttr.count; i++) {
            tmpV.fromBufferAttribute(posAttr, i);
            sm.applyBoneTransform(i, tmpV);
            tmpV.applyMatrix4(sm.matrixWorld);
            skBox.expandByPoint(tmpV);
          }
        }
      });
      const box = skBox.isEmpty() ? new THREE.Box3().setFromObject(fbxObj) : skBox;
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const safeH = Math.max(1e-3, size.y);
      const uniformScale = 1.92 / safeH;

      const modelWrapper = new THREE.Group();
      modelWrapper.name = 'iron_man_original_model';
      modelWrapper.scale.setScalar(uniformScale);
      modelWrapper.position.set(
        -center.x * uniformScale,
        -box.min.y * uniformScale,
        -center.z * uniformScale,
      );

      // Upgrade FBX Phong materials to unified AAA PBR Physical materials + Arc Reactor emissive
      const reactorEmitMat = new THREE.MeshStandardMaterial({
        color: '#dff8ff',
        emissive: '#38bdf8',
        emissiveIntensity: 2.0,
        roughness: 0.14,
        metalness: 0.08,
      });

      fbxObj.traverse((child) => {
        const m = child as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = !lowPerf;
        m.receiveShadow = true;
        m.frustumCulled = false;

        const origMats = Array.isArray(m.material) ? m.material : [m.material];
        const upgradedMats = origMats.map((om) => {
          const pMat = om as THREE.MeshPhongMaterial;
          if (!pMat) return reactorEmitMat;
          if (pMat.name.includes('Material.002') || !pMat.map) {
            pMat.dispose();
            return reactorEmitMat;
          }
          if (pMat.map) {
            pMat.map.colorSpace = THREE.SRGBColorSpace;
            pMat.map.anisotropy = 4;
          }
          const nMap = pMat.normalMap ?? assets.normalTex ?? null;
          if (nMap) {
            nMap.colorSpace = THREE.NoColorSpace;
            nMap.anisotropy = 4;
          }
          const physMat = new THREE.MeshPhysicalMaterial({
            name: pMat.name,
            color: new THREE.Color('#eaecee'),
            map: pMat.map ?? null,
            normalMap: nMap,
            normalScale: new THREE.Vector2(1.15, 1.15),
            emissiveMap: assets.emissiveTex,
            emissive: assets.emissiveTex ? new THREE.Color('#38bdf8') : new THREE.Color('#000000'),
            emissiveIntensity: assets.emissiveTex ? 1.85 : 0,
            metalnessMap: assets.specTex,
            metalness: assets.specTex ? 0.86 : 0.82,
            roughnessMap: assets.roughTex,
            roughness: assets.roughTex ? 1.0 : 0.28,
            clearcoat: 0.56,
            clearcoatRoughness: 0.15,
            envMapIntensity: 1.18,
            ior: 1.56,
            specularIntensity: 0.88,
          });
          pMat.dispose();
          return physMat;
        });
        m.material = Array.isArray(m.material) ? upgradedMats : upgradedMats[0];
      });

      modelWrapper.add(fbxObj);
      modelWrapper.updateMatrixWorld(true);

      // Verify whether Rigify limb deform bones actually carry non-zero vertex weights
      fbxHasWeightedLimbs = false;
      fbxObj.traverse((child) => {
        const sm = child as THREE.SkinnedMesh;
        if (!sm.isSkinnedMesh || !sm.skeleton || !sm.geometry) return;
        const idxArm = sm.skeleton.bones.findIndex((b) => b.name === 'DEF-upper_armL');
        if (idxArm < 0) return;
        const si = sm.geometry.getAttribute('skinIndex');
        const sw = sm.geometry.getAttribute('skinWeight');
        if (!si || !sw) return;
        for (let i = 0; i < si.count; i++) {
          for (let k = 0; k < si.itemSize; k++) {
            if (si.array[i * si.itemSize + k] === idxArm && sw.array[i * si.itemSize + k] > 0.02) {
              fbxHasWeightedLimbs = true;
              return;
            }
          }
        }
      });

      // Bind Rigify deform bones in neutral upright pose
      fbxBones = {
        spine: bindRigifyBone(fbxObj, 'DEF-spine002'),
        chest: bindRigifyBone(fbxObj, 'DEF-spine003'),
        head: bindRigifyBone(fbxObj, 'DEF-spine005'),
        upperArmL: bindRigifyBone(fbxObj, 'DEF-upper_armL'),
        forearmL: bindRigifyBone(fbxObj, 'DEF-forearmL'),
        upperArmR: bindRigifyBone(fbxObj, 'DEF-upper_armR'),
        forearmR: bindRigifyBone(fbxObj, 'DEF-forearmR'),
        thighL: bindRigifyBone(fbxObj, 'DEF-thighL'),
        shinL: bindRigifyBone(fbxObj, 'DEF-shinL'),
        thighR: bindRigifyBone(fbxObj, 'DEF-thighR'),
        shinR: bindRigifyBone(fbxObj, 'DEF-shinR'),
        handL: fbxObj.getObjectByName('DEF-handL') ?? null,
        handR: fbxObj.getObjectByName('DEF-handR') ?? null,
        footL: fbxObj.getObjectByName('DEF-footL') ?? null,
        footR: fbxObj.getObjectByName('DEF-footR') ?? null,
        chestBone: fbxObj.getObjectByName('DEF-spine003') ?? null,
      };

      visualPivot.add(modelWrapper);
      fbxModelGroup = modelWrapper;

      if (fallbackArmorGroup) {
        visualPivot.remove(fallbackArmorGroup);
        disposeObjectTree(fallbackArmorGroup);
        fallbackArmorGroup = null;
      }
      loaded = true;
    } catch {
      // Procedural Mark 85 armor remains active cleanly
    }
  })();

  return {
    root,
    visualPivot,
    shadowMesh,
    chestAnchor,
    leftPalmAnchor,
    rightPalmAnchor,
    headNode: armor.headNode,
    leftArmNode: armor.leftArmNode,
    rightArmNode: armor.rightArmNode,
    leftLegNode: armor.leftLegNode,
    rightLegNode: armor.rightLegNode,
    hasExternalModel: () => fbxModelGroup !== null,
    applyBonePose: (pose) => {
      if (fbxBones && fbxModelGroup) {
        rotateBoundBone(fbxBones.spine, pose.spinePitch * 0.5, 0, 0);
        rotateBoundBone(fbxBones.chest, pose.spinePitch * 0.5, 0, 0);
        rotateBoundBone(fbxBones.head, pose.headPitch, pose.headYaw, 0);
        if (fbxHasWeightedLimbs) {
          rotateBoundBone(fbxBones.upperArmL, pose.armLeftPitch, 0, pose.armLeftRoll);
          rotateBoundBone(fbxBones.forearmL, pose.forearmLeftBend, 0, 0);
          rotateBoundBone(fbxBones.upperArmR, pose.armRightPitch, 0, pose.armRightRoll);
          rotateBoundBone(fbxBones.forearmR, pose.forearmRightBend, 0, 0);
          rotateBoundBone(fbxBones.thighL, pose.legLeftPitch, 0, pose.legLeftRoll);
          rotateBoundBone(fbxBones.shinL, pose.shinLeftBend, 0, 0);
          rotateBoundBone(fbxBones.thighR, pose.legRightPitch, 0, pose.legRightRoll);
          rotateBoundBone(fbxBones.shinR, pose.shinRightBend, 0, 0);
        }

        visualPivot.updateMatrixWorld(true);
        syncAnchorToBone(chestAnchor, fbxBones.chestBone, 0.16);
        syncAnchorToBone(leftPalmAnchor, fbxBones.handL, 0.04);
        syncAnchorToBone(rightPalmAnchor, fbxBones.handR, 0.04);
      } else if (fallbackArmorGroup) {
        visualPivot.updateMatrixWorld(true);
        armor.chestAnchor.getWorldPosition(_vAnchor);
        visualPivot.worldToLocal(_vAnchor);
        chestAnchor.position.copy(_vAnchor);
        armor.leftPalmAnchor.getWorldPosition(_vAnchor);
        visualPivot.worldToLocal(_vAnchor);
        leftPalmAnchor.position.copy(_vAnchor);
        armor.rightPalmAnchor.getWorldPosition(_vAnchor);
        visualPivot.worldToLocal(_vAnchor);
        rightPalmAnchor.position.copy(_vAnchor);
      }
    },
    getFootOffsets: () => {
      if (!fbxBones || !fbxModelGroup) return null;
      let yL = 0;
      let yR = 0;
      if (fbxBones.footL) {
        fbxBones.footL.getWorldPosition(_vAnchor);
        yL = _vAnchor.y;
      }
      if (fbxBones.footR) {
        fbxBones.footR.getWorldPosition(_vAnchor);
        yR = _vAnchor.y;
      }
      return [yL, yR];
    },
    chestLight,
    leftHandLight,
    rightHandLight,
    setFlightVfx: (flightMix, boost, time) => {
      const f = THREE.MathUtils.clamp(flightMix, 0, 1);
      const b = THREE.MathUtils.clamp(boost, 0, 1);
      const active = f > 0.03;
      bootJetL.jetPivot.visible = active;
      bootJetR.jetPivot.visible = active;
      if (active) {
        if (fbxBones && fbxModelGroup) {
          if (fbxBones.footL) {
            fbxBones.footL.getWorldPosition(_vAnchor);
            visualPivot.worldToLocal(_vAnchor);
            bootJetL.jetPivot.position.set(_vAnchor.x, _vAnchor.y - 0.05, _vAnchor.z - 0.02);
          }
          if (fbxBones.footR) {
            fbxBones.footR.getWorldPosition(_vAnchor);
            visualPivot.worldToLocal(_vAnchor);
            bootJetR.jetPivot.position.set(_vAnchor.x, _vAnchor.y - 0.05, _vAnchor.z - 0.02);
          }
        } else {
          bootJetL.jetPivot.position.set(bootJetL.defaultX, 0.025, -0.015);
          bootJetR.jetPivot.position.set(bootJetR.defaultX, 0.025, -0.015);
        }
        const flicker = 0.9 + 0.1 * Math.sin(time * 42.0);
        const radScale = (0.88 + b * 0.35) * f;
        const lenScale = (0.82 + b * 0.95) * f * flicker;
        for (const jet of [bootJetL, bootJetR]) {
          jet.jetPivot.scale.set(radScale, lenScale, radScale);
          jet.plume.update(f * (0.78 + b * 0.55), b, time);
          jet.flare.mat.opacity = Math.min(0.95, f * (0.72 + b * 0.25) * flicker);
          jet.flare.mat.color.setHex(b > 0.55 ? 0xffe4b8 : 0xbfefff);
        }
        bootThrusterLight.intensity = f * (3.8 + b * 7.2) * flicker;
        bootThrusterLight.color.setHex(b > 0.6 ? 0x93d5ff : 0x38bdf8);
      } else {
        bootJetL.plume.update(0, 0, time);
        bootJetR.plume.update(0, 0, time);
        bootThrusterLight.intensity = 0;
      }
      const palmPow = f > 0.05 ? f * (0.48 + b * 0.42) : 0;
      palmJetL.update(palmPow, b * 0.65, time);
      palmJetR.update(palmPow, b * 0.65, time + 0.17);
      shadowMat.opacity = (textures?.contactShadowMap ? 0.64 : 0.28) * Math.max(0, 1 - f * 1.15);
      shadowMesh.visible = shadowMat.opacity > 0.02;
    },
    setCombatVfx: (leftInt, rightInt, unibeamInt, time) => {
      const pulse = 0.92 + 0.08 * Math.sin(time * 12.0);
      const l = THREE.MathUtils.clamp(leftInt, 0, 1.5);
      const r = THREE.MathUtils.clamp(rightInt, 0, 1.5);
      const u = THREE.MathUtils.clamp(unibeamInt, 0, 1.5);

      leftPalmGlow.mat.opacity = l > 0.02 ? Math.min(0.95, 0.14 + l * 0.85) : 0;
      leftPalmGlow.sp.scale.setScalar(0.08 + l * 0.32);
      leftHandLight.intensity = l > 0.02 ? 0.35 + l * 16.0 : 0;

      rightPalmGlow.mat.opacity = r > 0.02 ? Math.min(0.95, 0.14 + r * 0.85) : 0;
      rightPalmGlow.sp.scale.setScalar(0.08 + r * 0.32);
      rightHandLight.intensity = r > 0.02 ? 0.35 + r * 16.0 : 0;

      const chestIdle = 0.28 * pulse;
      chestGlow.mat.opacity = Math.min(0.95, chestIdle + u * 0.68);
      chestGlow.sp.scale.setScalar(0.12 * pulse + u * 0.48);
      chestUnibeamCoreMat.opacity = Math.min(0.96, u * 0.95);
      chestUnibeamCore.scale.setScalar(0.75 + u * 1.45);
      chestLight.intensity = 0.65 * pulse + u * 28.0 + Math.max(l, r) * 3.5;
    },
    setShadowOpacity: (opacity) => {
      shadowMat.opacity = opacity;
      shadowMesh.visible = opacity > 0.02;
    },
    isLoaded: () => loaded,
    dispose: () => {
      disposed = true;
      bootJetL.plume.dispose();
      bootJetR.plume.dispose();
      palmJetL.dispose();
      palmJetR.dispose();
      if (fallbackArmorGroup) {
        disposeObjectTree(fallbackArmorGroup);
        fallbackArmorGroup = null;
      }
      if (fbxModelGroup) {
        disposeObjectTree(fbxModelGroup);
        fbxModelGroup = null;
      }
      glowTex.dispose();
      disposeObjectTree(root);
    },
  };
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedTex = new Set<THREE.Texture>();
  const disposedMat = new Set<THREE.Material>();
  const disposedGeo = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
      disposedGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || disposedMat.has(m)) continue;
      disposedMat.add(m);
      const record = m as unknown as Record<string, unknown>;
      for (const k of Object.keys(record)) {
        const v = record[k];
        if (v && typeof v === 'object' && (v as THREE.Texture).isTexture) {
          const tex = v as THREE.Texture;
          if (!disposedTex.has(tex) && !tex.userData?.persistentCache) {
            disposedTex.add(tex);
            tex.dispose();
          }
        }
      }
      m.dispose();
    }
  });
}
