import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterId } from './chelmekCharacters';
import type { EntityTextureSet } from './chelmekTextures';
import type { SharedUniforms } from './chelmekTypes';
import {
  attachCarLightRig,
  attachOptionalVehicleGlb,
  getVehicleSlotSpec,
  type VehicleModelId,
} from './chelmekVehicleAssets';
import {
  disposeExtraCitizensCache,
  preloadExtraCitizensBackground,
  tryCreateExtraCitizenInstance,
  type ExtraCitizenInstance,
} from './chelmekExtraCitizens';

export type { VehicleModelId };

interface MergePart {
  geo: THREE.BufferGeometry;
  px?: number;
  py?: number;
  pz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

const _mPos = new THREE.Vector3();
const _mQuat = new THREE.Quaternion();
const _mEuler = new THREE.Euler();
const _mScale = new THREE.Vector3(1, 1, 1);
const _mMat = new THREE.Matrix4();

function mergeParts(parts: MergePart[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (p.geo.index) p.geo.dispose();
    else p.geo.dispose();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (p.px || p.py || p.pz || p.rx || p.ry || p.rz) {
      _mPos.set(p.px ?? 0, p.py ?? 0, p.pz ?? 0);
      _mEuler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      _mQuat.setFromEuler(_mEuler);
      _mMat.compose(_mPos, _mQuat, _mScale);
      g.applyMatrix4(_mMat);
    }
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  return merged || new THREE.BoxGeometry(0.1, 0.1, 0.1);
}

interface ColoredMergePart extends MergePart {
  color: string;
}

const _tmpColor = new THREE.Color();

function mergeColoredParts(parts: ColoredMergePart[], cloneOnly = false): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (!cloneOnly) p.geo.dispose();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (p.px || p.py || p.pz || p.rx || p.ry || p.rz) {
      _mPos.set(p.px ?? 0, p.py ?? 0, p.pz ?? 0);
      _mEuler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      _mQuat.setFromEuler(_mEuler);
      _mMat.compose(_mPos, _mQuat, _mScale);
      g.applyMatrix4(_mMat);
    }
    const count = g.getAttribute('position').count;
    _tmpColor.set(p.color);
    const colors = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      colors[k * 3] = _tmpColor.r;
      colors[k * 3 + 1] = _tmpColor.g;
      colors[k * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  return merged || new THREE.BoxGeometry(0.1, 0.1, 0.1);
}

export interface PlayerInspectMeta {
  hasSssSkin: boolean;
  morphCount: number;
  hasTwoLayerEyes: boolean;
  hasHairCards: boolean;
  isMech?: boolean;
  hasTransformRig?: boolean;
  hasGlbAnimator?: boolean;
  getFootWorldY: () => [number, number];
}

export interface ChelmekPlayerRig {
  g: THREE.Group;
  weaponMount: THREE.Group;
  characterId?: CharacterId;
  inspectMeta: PlayerInspectMeta;
  pose: (
    walkPhase: number,
    walkMix: number,
    sprintMix: number,
    time: number,
    aimMix?: number,
    aimPitch?: number,
    recoil?: number,
    footOffsetL?: number,
    footOffsetR?: number,
    leftGripWorld?: THREE.Vector3 | null,
    lookAtTarget?: THREE.Vector3 | null,
    exertion?: number,
  ) => void;
  ride: (pedalPhase: number) => void;
  setJacket: (hex: string) => void;
  setFlightState?: (
    flightMix: number,
    pitchRad: number,
    bankRad: number,
    speedNorm: number,
    boost: number,
    time: number,
  ) => void;
  setAirborneState?: (state: {
    vy: number;
    agl: number;
    isFlying: boolean;
    windup?: number;
    pitchRad: number;
    bankRad: number;
    speedNorm: number;
    time: number;
  }) => void;
  setRepulsorFx?: (leftInt: number, rightInt: number, unibeamInt: number, time?: number) => void;
  getRepulsorWorldPos?: (side: -1 | 1, out: THREE.Vector3) => THREE.Vector3;
  getUnibeamWorldPos?: (out: THREE.Vector3) => THREE.Vector3;
  setAbilityFx?: (intensity: number, time?: number) => void;
  dispose?: () => void;
}

const _ikShoulderWorld = new THREE.Vector3();
const _ikTorsoInvQuat = new THREE.Quaternion();
const _ikTargetLocal = new THREE.Vector3();
const _ikShPos = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikSide = new THREE.Vector3();
const _ikBendDir = new THREE.Vector3();
const _ikElbowTarget = new THREE.Vector3();
const _ikVecA = new THREE.Vector3();
const _ikVecNeg = new THREE.Vector3();
const _ikVecB = new THREE.Vector3();
const _ikQuat = new THREE.Quaternion();
const _ikMat = new THREE.Matrix4();
const _ikUp = new THREE.Vector3(0, 1, 0);
const _eyeLocalTarget = new THREE.Vector3();
const _footPosL = new THREE.Vector3();
const _footPosR = new THREE.Vector3();

export function makeRoundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh - r);
  shape.lineTo(hw, -hh - r);
  shape.quadraticCurveTo(hw + r, -hh - r, hw + r, -hh);
  shape.lineTo(hw + r, hh);
  shape.quadraticCurveTo(hw + r, hh + r, hw, hh + r);
  shape.lineTo(-hw, hh + r);
  shape.quadraticCurveTo(-hw - r, hh + r, -hw - r, hh);
  shape.lineTo(-hw - r, -hh);
  shape.quadraticCurveTo(-hw - r, -hh - r, -hw, -hh - r);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, d - r * 2),
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  return geo;
}

export function makeSculptedTorso(w: number, h: number, d: number): THREE.BufferGeometry {
  const geo = makeRoundedBox(w, h, d, 0.048);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y + h * 0.5) / h));
    const widthScale = 0.86 + 0.24 * Math.sin(t * Math.PI * 0.65);
    const depthScale = 0.88 + 0.16 * Math.sin(t * Math.PI * 0.8);
    const shoulderDrop = Math.max(0, Math.abs(x) / (w * 0.5) - 0.35) * (t > 0.72 ? (t - 0.72) * 0.12 : 0);
    pos.setXYZ(i, x * widthScale, y - shoulderDrop, z * depthScale);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeHelmetGeo(r: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    z *= 1.1;
    x *= 0.99;
    // Raise front brow slightly to expose eyes & brow expressions cleanly
    if (z > 0.02 && y < 0.03) y += 0.018;
    if (y < 0.015 && z < 0) y -= 0.02;
    if (y < 0.015 && Math.abs(x) > r * 0.72 && z > -0.02 && z < 0.04) y += 0.024;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeSculptedHeadGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.114, 24, 20);
  const pos = geo.getAttribute('position');
  const count = pos.count;

  const basePositions = new Float32Array(count * 3);
  const blinkArr = new Float32Array(count * 3);
  const squintArr = new Float32Array(count * 3);
  const effortArr = new Float32Array(count * 3);
  const breathArr = new Float32Array(count * 3);
  const browArr = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i) * 0.88;
    let y = pos.getY(i) * 1.1;
    let z = pos.getZ(i) * 0.98;

    // Anatomical jaw & cheekbone sculpting
    if (y < -0.02 && z > 0) {
      const jawT = Math.min(1, (-y - 0.02) / 0.095);
      x *= 1 - jawT * 0.24;
      z += jawT * 0.008;
    }
    // Cheekbones & eye sockets
    if (z > 0.05 && y > -0.015 && y < 0.035 && Math.abs(x) > 0.018 && Math.abs(x) < 0.055) {
      z -= 0.011; // Subtle orbital recess for realistic eye depth
    }
    if (z > 0.04 && y > -0.035 && y < 0.005 && Math.abs(x) >= 0.042) {
      z += 0.007; // Zygomatic cheek ridge
    }
    // Brow ridge
    if (z > 0.055 && y >= 0.028 && y <= 0.052 && Math.abs(x) < 0.055) {
      z += 0.008;
    }

    pos.setXYZ(i, x, y, z);
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    // 0: blink (upper orbital skin drops slightly)
    let bx = x,
      by = y,
      bz = z;
    if (z > 0.05 && y > 0.008 && y < 0.04 && Math.abs(x) > 0.014 && Math.abs(x) < 0.058) {
      by -= 0.008;
    }
    blinkArr[i * 3] = bx;
    blinkArr[i * 3 + 1] = by;
    blinkArr[i * 3 + 2] = bz;

    // 1: aimSquint (cheek raise + brow narrow)
    let sx = x,
      sy = y,
      sz = z;
    if (z > 0.05 && y > -0.025 && y < 0.015 && Math.abs(x) > 0.015 && Math.abs(x) < 0.06) {
      sy += 0.0045;
      sz += 0.002;
    }
    if (z > 0.055 && y >= 0.025 && y <= 0.052 && Math.abs(x) < 0.052) {
      sy -= 0.004;
    }
    squintArr[i * 3] = sx;
    squintArr[i * 3 + 1] = sy;
    squintArr[i * 3 + 2] = sz;

    // 2: sprintEffort (nostril flare + lower lip/jaw tension)
    let ex = x,
      ey = y,
      ez = z;
    if (z > 0.055 && y < -0.04 && y > -0.095) {
      ey -= 0.006;
      ez += 0.003;
    }
    effortArr[i * 3] = ex;
    effortArr[i * 3 + 1] = ey;
    effortArr[i * 3 + 2] = ez;

    // 3: jawBreath (subtle jaw open/close cycle)
    let jx = x,
      jy = y,
      jz = z;
    if (y < -0.045 && z > 0.01) {
      jy -= 0.0055 * Math.min(1, (-y - 0.045) / 0.06);
    }
    breathArr[i * 3] = jx;
    breathArr[i * 3 + 1] = jy;
    breathArr[i * 3 + 2] = jz;

    // 4: browFurrow (glabella frown inward)
    let fx = x,
      fy = y,
      fz = z;
    if (z > 0.055 && y >= 0.024 && y <= 0.055 && Math.abs(x) < 0.036) {
      fx -= Math.sign(x) * 0.0035;
      fy -= 0.0045;
      fz += 0.0025;
    }
    browArr[i * 3] = fx;
    browArr[i * 3 + 1] = fy;
    browArr[i * 3 + 2] = fz;
  }

  geo.computeVertexNormals();
  geo.morphTargetsRelative = false;
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(blinkArr, 3),
    new THREE.BufferAttribute(squintArr, 3),
    new THREE.BufferAttribute(effortArr, 3),
    new THREE.BufferAttribute(breathArr, 3),
    new THREE.BufferAttribute(browArr, 3),
  ];
  return geo;
}

export function makeFrontalEyeGeo(radius: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 18, 14);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z >= 0) {
      // Map front hemisphere directly onto center iris disc of irisMap
      const u = 0.5 + (x / radius) * 0.44;
      const v = 0.5 + (y / radius) * 0.44;
      uv.setXY(i, u, v);
    } else {
      // Back hemisphere stays white sclera edge
      uv.setXY(i, 0.08, 0.08);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function makeCurvedHairCard(width: number, height: number, curveZ: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 4, 4);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (width * 0.5);
    const ny = y / (height * 0.5);
    const z = (1 - nx * nx * 0.85) * curveZ - Math.max(0, -ny) * curveZ * 0.35;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createChelmekPlayer(textures: EntityTextureSet, uniforms?: SharedUniforms): ChelmekPlayerRig {
  const g = new THREE.Group();

  const sunDirVec = uniforms ? uniforms.sunDir.value : new THREE.Vector3(0.35, 0.75, 0.56);
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: '#e7bfa6',
    map: textures.skinMap,
    bumpMap: textures.skinBumpMap,
    bumpScale: 0.0085,
    roughnessMap: textures.skinRoughnessMap,
    roughness: 0.62,
    metalness: 0.02,
    sheen: 0.14,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#f4b59d'),
  });
  skinMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssSunDir = { value: sunDirVec };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSssWorldNormal;')
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nvSssWorldNormal = normalize(mat3(modelMatrix) * objectNormal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSssSunDir;\nvarying vec3 vSssWorldNormal;')
      .replace(
        '#include <opaque_fragment>',
        `
        float sssNdotL = dot(normalize(vSssWorldNormal), normalize(uSssSunDir));
        float sssWrap = clamp((sssNdotL + 0.45) / 1.45, 0.0, 1.0);
        float sssTerminator = smoothstep(-0.42, 0.22, sssNdotL) * (1.0 - smoothstep(0.18, 0.68, sssNdotL));
        outgoingLight += diffuseColor.rgb * vec3(0.95, 0.28, 0.16) * (sssTerminator * 0.28 + sssWrap * 0.07);
        #include <opaque_fragment>
        `,
      );
  };
  skinMat.customProgramCacheKey = () => 'chelmek_sss_skin_v1';

  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: '#4b5b3e',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.018,
    roughness: 0.86,
    metalness: 0.02,
    sheen: 0.5,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color('#758765'),
  });
  const collarMat = new THREE.MeshPhysicalMaterial({
    color: '#2b3326',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.015,
    roughness: 0.9,
    sheen: 0.35,
  });
  const vestMat = new THREE.MeshPhysicalMaterial({
    color: '#34392f',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.022,
    roughness: 0.82,
    metalness: 0.06,
    sheen: 0.25,
  });
  const pantsMat = new THREE.MeshPhysicalMaterial({
    color: '#32383e',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.016,
    roughness: 0.89,
    metalness: 0.02,
    sheen: 0.28,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#332319',
    map: textures.leatherMap,
    bumpMap: textures.leatherBumpMap,
    bumpScale: 0.018,
    roughness: 0.66,
    metalness: 0.05,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: '#232421',
    map: textures.leatherMap,
    bumpMap: textures.leatherBumpMap,
    bumpScale: 0.014,
    roughness: 0.76,
    metalness: 0.04,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.94 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#281e18', roughness: 0.78 });

  const hairCardMat = new THREE.MeshStandardMaterial({
    color: '#35271f',
    map: textures.hairStrandMap,
    alphaMap: textures.hairAlphaMap,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.1,
  });
  hairCardMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms ? uniforms.time : { value: 0 };
    shader.uniforms.uWind = uniforms ? uniforms.wind : { value: 1 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nvarying vec2 vHairUv;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vHairUv = uv;
        float swayAmp = max(0.0, 1.0 - uv.y) * 0.006 * uWind;
        transformed.x += sin(uTime * 3.4 + position.y * 18.0 + position.z * 14.0) * swayAmp;
        transformed.z += cos(uTime * 2.7 + position.x * 16.0) * swayAmp * 0.6;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHairUv;')
      .replace(
        '#include <opaque_fragment>',
        `
        // Anisotropic specular highlight band across hair strand curvature
        float anisoBand = pow(max(0.0, 1.0 - abs(vHairUv.y - 0.62) * 2.8), 4.0);
        outgoingLight += vec3(0.28, 0.21, 0.16) * anisoBand;
        #include <opaque_fragment>
        `,
      );
  };
  hairCardMat.customProgramCacheKey = () => 'chelmek_aniso_hair_card_v1';

  const eyeIrisMat = new THREE.MeshStandardMaterial({
    map: textures.irisMap,
    roughness: 0.34,
    metalness: 0.02,
  });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.02,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.4,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const tearlineMat = new THREE.MeshPhysicalMaterial({
    color: '#e6c9c2',
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const helmetMat = new THREE.MeshStandardMaterial({
    color: '#3a4234',
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.008,
    roughness: 0.58,
    metalness: 0.14,
  });
  const goggleLensMat = new THREE.MeshPhysicalMaterial({
    color: '#1b262e',
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 0.9,
  });
  const packMat = new THREE.MeshPhysicalMaterial({
    color: '#584e38',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.022,
    roughness: 0.88,
    metalness: 0.03,
    sheen: 0.35,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: '#20221e',
    map: textures.leatherMap,
    bumpMap: textures.leatherBumpMap,
    bumpScale: 0.012,
    roughness: 0.74,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#9aa2aa', roughness: 0.32, metalness: 0.84 });
  const rollMat = new THREE.MeshPhysicalMaterial({
    color: '#2d473a',
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.015,
    roughness: 0.9,
  });
  const flaskMat = new THREE.MeshStandardMaterial({ color: '#4c6258', roughness: 0.38, metalness: 0.55 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 1.02),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  g.add(shadow);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  g.add(pelvis);

  const hipMesh = new THREE.Mesh(makeRoundedBox(0.31, 0.155, 0.205, 0.042), pantsMat);
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  const belt = new THREE.Mesh(makeRoundedBox(0.33, 0.046, 0.222, 0.012), strapMat);
  belt.position.y = 0.06;
  pelvis.add(belt);
  const buckle = new THREE.Mesh(makeRoundedBox(0.058, 0.04, 0.022, 0.004), metalMat);
  buckle.position.set(0, 0.06, 0.114);
  pelvis.add(buckle);

  const hipPouch = new THREE.Mesh(makeRoundedBox(0.064, 0.115, 0.095, 0.018), packMat);
  hipPouch.position.set(-0.178, 0.025, 0.01);
  hipPouch.castShadow = true;
  pelvis.add(hipPouch);
  const rightHolster = new THREE.Mesh(makeRoundedBox(0.055, 0.125, 0.088, 0.015), strapMat);
  rightHolster.position.set(0.175, -0.02, 0.015);
  pelvis.add(rightHolster);

  const torso = new THREE.Group();
  torso.position.y = 0.08;
  pelvis.add(torso);

  const chest = new THREE.Mesh(makeSculptedTorso(0.37, 0.48, 0.23), jacketMat);
  chest.position.y = 0.24;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  const lowerHem = new THREE.Mesh(makeRoundedBox(0.355, 0.095, 0.225, 0.03), jacketMat);
  lowerHem.position.y = 0.028;
  lowerHem.castShadow = true;
  torso.add(lowerHem);

  const gilet = new THREE.Mesh(makeSculptedTorso(0.365, 0.31, 0.242), vestMat);
  gilet.position.y = 0.265;
  gilet.castShadow = true;
  torso.add(gilet);

  for (const sx of [-1, 1]) {
    const chestPouch = new THREE.Mesh(makeRoundedBox(0.095, 0.11, 0.036, 0.01), packMat);
    chestPouch.position.set(sx * 0.088, 0.26, 0.122);
    torso.add(chestPouch);
    const hipPocket = new THREE.Mesh(makeRoundedBox(0.1, 0.105, 0.032, 0.01), jacketMat);
    hipPocket.position.set(sx * 0.092, 0.105, 0.114);
    torso.add(hipPocket);
    const shPad = new THREE.Mesh(makeRoundedBox(0.075, 0.032, 0.18, 0.01), collarMat);
    shPad.position.set(sx * 0.118, 0.468, 0);
    torso.add(shPad);
  }

  const radio = new THREE.Mesh(makeRoundedBox(0.048, 0.095, 0.032, 0.008), strapMat);
  radio.position.set(-0.12, 0.36, 0.115);
  torso.add(radio);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.18, 6), strapMat);
  antenna.position.set(-0.132, 0.48, 0.11);
  antenna.rotation.z = 0.12;
  torso.add(antenna);

  const stormFlap = new THREE.Mesh(makeRoundedBox(0.034, 0.43, 0.022, 0.006), collarMat);
  stormFlap.position.set(0, 0.24, 0.121);
  torso.add(stormFlap);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.41, 0.012), metalMat);
  zip.position.set(0, 0.24, 0.129);
  torso.add(zip);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.036, 10, 18), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.5;
  torso.add(collar);

  const pack = new THREE.Group();
  pack.position.set(0, 0.255, -0.185);
  torso.add(pack);

  const packBody = new THREE.Mesh(makeSculptedTorso(0.295, 0.41, 0.175), packMat);
  packBody.castShadow = true;
  packBody.receiveShadow = true;
  pack.add(packBody);

  const packLid = new THREE.Mesh(makeRoundedBox(0.305, 0.09, 0.19, 0.032), collarMat);
  packLid.position.set(0, 0.185, 0.004);
  packLid.castShadow = true;
  pack.add(packLid);

  const packPouch = new THREE.Mesh(makeRoundedBox(0.21, 0.18, 0.078, 0.025), packMat);
  packPouch.position.set(0, -0.055, -0.095);
  packPouch.castShadow = true;
  pack.add(packPouch);

  for (const sx of [-0.075, 0.075]) {
    const lidStrap = new THREE.Mesh(makeRoundedBox(0.026, 0.25, 0.016, 0.004), strapMat);
    lidStrap.position.set(sx, 0.09, -0.092);
    pack.add(lidStrap);
    const clip = new THREE.Mesh(makeRoundedBox(0.032, 0.024, 0.022, 0.004), metalMat);
    clip.position.set(sx, 0.008, -0.098);
    pack.add(clip);
  }

  const sideBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.155, 12), flaskMat);
  sideBottle.position.set(0.168, -0.05, -0.01);
  sideBottle.castShadow = true;
  pack.add(sideBottle);
  const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.025, 10), strapMat);
  bottleCap.position.set(0.168, 0.038, -0.01);
  pack.add(bottleCap);

  const sidePouchL = new THREE.Mesh(makeRoundedBox(0.055, 0.14, 0.09, 0.016), packMat);
  sidePouchL.position.set(-0.165, -0.055, -0.01);
  pack.add(sidePouchL);

  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.31, 14), rollMat);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, -0.228, -0.014);
  roll.castShadow = true;
  pack.add(roll);
  for (const sx of [-0.095, 0.095]) {
    const rollStrap = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.007, 6, 14), strapMat);
    rollStrap.rotation.y = Math.PI / 2;
    rollStrap.position.set(sx, -0.228, -0.014);
    pack.add(rollStrap);
  }

  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(makeRoundedBox(0.044, 0.41, 0.27, 0.014), strapMat);
    strap.position.set(sx * 0.104, 0.27, 0.01);
    torso.add(strap);
  }

  // MetaHuman Head + Morphs + Two-layer Eyes + Strand Hair Cards + Helmet
  const head = new THREE.Group();
  head.position.y = 0.56;
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.066, 0.09, 14), skinMat);
  neck.position.y = -0.015;
  head.add(neck);

  const skullGeo = makeSculptedHeadGeo();
  const skull = new THREE.Mesh(skullGeo, skinMat);
  skull.position.y = 0.115;
  skull.castShadow = true;
  skull.updateMorphTargets();
  head.add(skull);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.036, 8), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.106, 0.108);
  head.add(nose);

  const browL = new THREE.Mesh(makeRoundedBox(0.032, 0.007, 0.012, 0.003), hairMat);
  browL.position.set(-0.033, 0.145, 0.101);
  browL.rotation.z = 0.06;
  head.add(browL);
  const browR = new THREE.Mesh(makeRoundedBox(0.032, 0.007, 0.012, 0.003), hairMat);
  browR.position.set(0.033, 0.145, 0.101);
  browR.rotation.z = -0.06;
  head.add(browR);

  // Two-layer eyes (iris/sclera inner + glossy clearcoat cornea outer + tearline + blinking eyelids)
  const irisGeo = makeFrontalEyeGeo(0.0145);
  const corneaGeo = new THREE.SphereGeometry(0.0157, 16, 12);
  const eyelidGeo = new THREE.SphereGeometry(0.0172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const tearGeo = new THREE.BoxGeometry(0.022, 0.0024, 0.006);

  const makeEye = (sx: number) => {
    const socket = new THREE.Group();
    socket.position.set(sx * 0.034, 0.123, 0.092);

    const eyeball = new THREE.Group();
    const irisMesh = new THREE.Mesh(irisGeo, eyeIrisMat);
    const corneaMesh = new THREE.Mesh(corneaGeo, corneaMat);
    eyeball.add(irisMesh, corneaMesh);
    socket.add(eyeball);

    const tearline = new THREE.Mesh(tearGeo, tearlineMat);
    tearline.position.set(0, -0.009, 0.011);
    socket.add(tearline);

    const upperLid = new THREE.Mesh(eyelidGeo, skinMat);
    upperLid.rotation.x = -0.82;
    socket.add(upperLid);

    head.add(socket);
    return { socket, eyeball, upperLid };
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), skinMat);
    ear.scale.set(0.42, 1, 0.72);
    ear.position.set(sx * 0.1, 0.108, 0);
    head.add(ear);
  }

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.116, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
  hairBack.position.y = 0.125;
  hairBack.rotation.x = -0.4;
  head.add(hairBack);

  // Strand-based hair & beard/stubble cards with alphaTest + anisotropic wind sway
  const hairCardsGroup = new THREE.Group();
  const templeCardGeo = makeCurvedHairCard(0.048, 0.085, 0.012);
  const napeCardGeo = makeCurvedHairCard(0.135, 0.095, 0.022);
  const beardCardGeo = makeCurvedHairCard(0.095, 0.056, 0.018);

  const napeCard = new THREE.Mesh(napeCardGeo, hairCardMat);
  napeCard.position.set(0, 0.088, -0.105);
  napeCard.rotation.y = Math.PI;
  napeCard.rotation.x = 0.14;
  hairCardsGroup.add(napeCard);

  for (const sx of [-1, 1]) {
    const templeCard = new THREE.Mesh(templeCardGeo, hairCardMat);
    templeCard.position.set(sx * 0.094, 0.122, 0.016);
    templeCard.rotation.y = sx * (Math.PI * 0.45);
    hairCardsGroup.add(templeCard);

    const cheekStubble = new THREE.Mesh(makeCurvedHairCard(0.062, 0.055, 0.012), hairCardMat);
    cheekStubble.position.set(sx * 0.068, 0.048, 0.062);
    cheekStubble.rotation.y = sx * 0.78;
    cheekStubble.rotation.x = 0.24;
    hairCardsGroup.add(cheekStubble);
  }
  const chinBeard = new THREE.Mesh(beardCardGeo, hairCardMat);
  chinBeard.position.set(0, 0.032, 0.096);
  chinBeard.rotation.x = 0.34;
  hairCardsGroup.add(chinBeard);
  head.add(hairCardsGroup);

  // Tactical expedition helmet raised cleanly on brow + resting goggles
  const helmetShell = new THREE.Mesh(makeHelmetGeo(0.126), helmetMat);
  helmetShell.position.set(0, 0.142, -0.008);
  helmetShell.rotation.x = -0.14;
  helmetShell.castShadow = true;
  head.add(helmetShell);

  const nvgMount = new THREE.Mesh(makeRoundedBox(0.036, 0.036, 0.018, 0.004), strapMat);
  nvgMount.position.set(0, 0.198, 0.122);
  nvgMount.rotation.x = -0.3;
  head.add(nvgMount);

  const goggleBand = new THREE.Mesh(new THREE.TorusGeometry(0.123, 0.011, 6, 20), strapMat);
  goggleBand.rotation.x = Math.PI / 2 - 0.14;
  goggleBand.position.set(0, 0.175, -0.004);
  head.add(goggleBand);

  const goggleFrame = new THREE.Mesh(makeRoundedBox(0.155, 0.04, 0.032, 0.012), strapMat);
  goggleFrame.position.set(0, 0.178, 0.114);
  goggleFrame.rotation.x = -0.28;
  head.add(goggleFrame);

  const goggleLens = new THREE.Mesh(makeRoundedBox(0.138, 0.028, 0.012, 0.008), goggleLensMat);
  goggleLens.position.set(0, 0.178, 0.128);
  goggleLens.rotation.x = -0.28;
  head.add(goggleLens);

  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(makeRoundedBox(0.014, 0.022, 0.105, 0.004), strapMat);
    rail.position.set(sx * 0.12, 0.155, -0.006);
    head.add(rail);
  }

  // Articulated arms
  interface ArmRig {
    sh: THREE.Group;
    el: THREE.Group;
  }
  const makeArm = (sx: number): ArmRig => {
    const sh = new THREE.Group();
    sh.position.set(sx * 0.242, 0.435, 0);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 10), jacketMat);
    shoulderCap.castShadow = true;
    sh.add(shoulderCap);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.051, 0.17, 6, 14), jacketMat);
    upper.position.y = -0.135;
    upper.castShadow = true;
    sh.add(upper);

    const patch = new THREE.Mesh(makeRoundedBox(0.016, 0.065, 0.05, 0.004), vestMat);
    patch.position.set(sx * 0.048, -0.1, 0);
    sh.add(patch);

    const el = new THREE.Group();
    el.position.y = -0.27;
    sh.add(el);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.047, 10, 8), collarMat);
    el.add(elbowCap);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.16, 6, 14), jacketMat);
    forearm.position.y = -0.125;
    forearm.castShadow = true;
    el.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.032, 12), strapMat);
    cuff.position.y = -0.23;
    el.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.041, 12, 10), gloveMat);
    hand.scale.set(0.84, 1.15, 0.96);
    hand.position.y = -0.275;
    el.add(hand);

    torso.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.275, 0.02);
  weaponMount.rotation.x = Math.PI / 2;
  armR.el.add(weaponMount);

  // Articulated legs + Ankle group for Two-Bone Foot IK
  interface LegRig {
    hip: THREE.Group;
    knee: THREE.Group;
    ankle: THREE.Group;
    soleMarker: THREE.Object3D;
  }
  const makeLeg = (sx: number): LegRig => {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.095, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.27, 6, 14), pantsMat);
    thigh.position.y = -0.205;
    thigh.castShadow = true;
    hip.add(thigh);

    const cargoPocket = new THREE.Mesh(makeRoundedBox(0.034, 0.14, 0.105, 0.01), pantsMat);
    cargoPocket.position.set(sx * 0.068, -0.21, 0.01);
    hip.add(cargoPocket);

    const knee = new THREE.Group();
    knee.position.y = -0.41;
    hip.add(knee);

    const kneePad = new THREE.Mesh(makeRoundedBox(0.092, 0.105, 0.038, 0.016), vestMat);
    kneePad.position.set(0, 0, 0.052);
    knee.add(kneePad);
    const kneeStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.028, 12), strapMat);
    knee.add(kneeStrap);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.27, 6, 14), pantsMat);
    shin.position.y = -0.195;
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.y = -0.41;
    knee.add(ankle);

    const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.059, 0.125, 14), bootMat);
    bootAnkle.position.y = 0.045;
    bootAnkle.castShadow = true;
    ankle.add(bootAnkle);

    const bootUpper = new THREE.Mesh(makeRoundedBox(0.114, 0.082, 0.24, 0.028), bootMat);
    bootUpper.position.set(0, 0.0, 0.042);
    bootUpper.castShadow = true;
    ankle.add(bootUpper);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), bootMat);
    toeCap.scale.set(0.95, 0.68, 1.15);
    toeCap.position.set(0, -0.012, 0.128);
    ankle.add(toeCap);

    const bootSole = new THREE.Mesh(makeRoundedBox(0.124, 0.036, 0.258, 0.012), soleMat);
    bootSole.position.set(0, -0.046, 0.046);
    ankle.add(bootSole);

    const soleMarker = new THREE.Object3D();
    soleMarker.position.set(0, -0.064, 0.04);
    ankle.add(soleMarker);

    pelvis.add(hip);
    return { hip, knee, ankle, soleMarker };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Two-bone analytic left arm IK solver in torso space (Zero-GC)
  const solveLeftArmIK = (gripWorldPos: THREE.Vector3, blend: number) => {
    if (blend <= 0.02) return;
    torso.updateMatrixWorld(true);
    armL.sh.getWorldPosition(_ikShoulderWorld);
    torso.getWorldQuaternion(_ikTorsoInvQuat);
    _ikTorsoInvQuat.invert();

    _ikShPos.copy(armL.sh.position);
    _ikTargetLocal.subVectors(gripWorldPos, _ikShoulderWorld).applyQuaternion(_ikTorsoInvQuat);

    const l1 = 0.27;
    const l2 = 0.275;
    const dist = Math.max(0.12, Math.min(l1 + l2 - 0.015, _ikTargetLocal.length()));
    _ikDir.copy(_ikTargetLocal).normalize();

    const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const angleA = Math.acos(cosA);

    // Pole vector: elbow points down & slightly outward (-X, -Y)
    _ikSide.set(-0.55, -0.82, -0.15).normalize();
    _ikBendDir.copy(_ikSide).addScaledVector(_ikDir, -_ikSide.dot(_ikDir));
    if (_ikBendDir.lengthSq() < 1e-4) _ikBendDir.set(0, -1, 0);
    else _ikBendDir.normalize();

    _ikElbowTarget
      .copy(_ikDir)
      .multiplyScalar(Math.cos(angleA) * l1)
      .addScaledVector(_ikBendDir, Math.sin(angleA) * l1);

    // Upper arm bone rests along -Y
    _ikVecA.copy(_ikElbowTarget).normalize();
    _ikVecNeg.copy(_ikVecA).negate();
    _ikQuat.setFromUnitVectors(_ikUp, _ikVecNeg);
    armL.sh.quaternion.slerp(_ikQuat, blend);

    // Compute elbow flexion angle via cosine rule
    const cosElbow = THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1);
    const flex = Math.PI - Math.acos(cosElbow);
    _ikMat.makeRotationX(-flex);
    _ikQuat.setFromRotationMatrix(_ikMat);
    armL.el.quaternion.slerp(_ikQuat, blend);
  };

  return {
    g,
    weaponMount,
    inspectMeta: {
      hasSssSkin: true,
      morphCount: skullGeo.morphAttributes.position?.length ?? 0,
      hasTwoLayerEyes: true,
      hasHairCards: true,
      getFootWorldY: () => {
        legL.soleMarker.getWorldPosition(_footPosL);
        legR.soleMarker.getWorldPosition(_footPosR);
        return [_footPosL.y, _footPosR.y];
      },
    },
    pose: (
      walkPhase,
      walkMix,
      sprintMix,
      time,
      aimMix = 0,
      aimPitch = 0,
      recoil = 0,
      footOffsetL = 0,
      footOffsetR = 0,
      leftGripWorld = null,
      lookAtTarget = null,
      exertion = 0,
    ) => {
      const stride = Math.sin(walkPhase) * (0.58 + 0.36 * sprintMix) * walkMix;
      const bounce = Math.abs(Math.cos(walkPhase)) * (0.04 + 0.05 * sprintMix) * walkMix;
      const idleBreath = Math.sin(time * 2.1) * 0.015 * (1 - walkMix);

      // Two-Bone Foot IK + Pelvis Height Adaptation on terrain slopes
      const offL = THREE.MathUtils.clamp(footOffsetL, -0.28, 0.28);
      const offR = THREE.MathUtils.clamp(footOffsetR, -0.28, 0.28);
      const minFootOff = Math.min(offL, offR);
      const ikFade = 1 - walkMix * 0.68;
      pelvis.position.y = 0.92 + minFootOff * 0.78 * ikFade + bounce;

      const solveLegLift = (lift: number): [number, number] => {
        if (lift <= 0.005) return [0, 0];
        const L1 = 0.41;
        const L2 = 0.41;
        const targetDist = Math.max(0.32, L1 + L2 - lift * ikFade);
        const cosK = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - targetDist * targetDist) / (2 * L1 * L2), -1, 1);
        const kneeBend = Math.PI - Math.acos(cosK);
        const hipFlex = -kneeBend * 0.52;
        return [hipFlex, kneeBend];
      };
      const [ikHipL, ikKneeL] = solveLegLift(Math.max(0, offL - minFootOff));
      const [ikHipR, ikKneeR] = solveLegLift(Math.max(0, offR - minFootOff));

      const walkTorsoX = (0.06 + 0.16 * sprintMix) * walkMix + idleBreath;
      torso.rotation.x = THREE.MathUtils.lerp(walkTorsoX, 0.05 + aimPitch * 0.25, aimMix);
      torso.rotation.y = THREE.MathUtils.lerp(Math.cos(walkPhase) * 0.08 * walkMix, 0.14, aimMix);
      head.rotation.x = -torso.rotation.x * 0.55 + aimPitch * 0.35 * aimMix;
      head.rotation.y = -torso.rotation.y * 0.85;

      legL.hip.rotation.x = stride + ikHipL;
      legR.hip.rotation.x = -stride + ikHipR;
      legL.knee.rotation.x = Math.max(0, -Math.cos(walkPhase)) * (0.55 + 0.35 * sprintMix) * walkMix + ikKneeL;
      legR.knee.rotation.x = Math.max(0, Math.cos(walkPhase)) * (0.55 + 0.35 * sprintMix) * walkMix + ikKneeR;
      legL.ankle.rotation.x = -(ikHipL + ikKneeL * 0.65) * 0.55;
      legR.ankle.rotation.x = -(ikHipR + ikKneeR * 0.65) * 0.55;

      // Facial morphs + blinking eyelids + eye Look-At
      const blinkCycle = time % 4.3;
      const blinkVal = blinkCycle > 4.14 ? Math.sin(((blinkCycle - 4.14) / 0.16) * Math.PI) : 0;
      const influences = skull.morphTargetInfluences;
      if (influences && influences.length >= 5) {
        influences[0] = blinkVal;
        influences[1] = aimMix * 0.85;
        influences[2] = Math.min(1, sprintMix * 0.8 + exertion * 0.5);
        influences[3] = (0.5 + 0.5 * Math.sin(time * (2.4 + sprintMix * 4.0))) * (0.25 + 0.6 * sprintMix);
        influences[4] = Math.max(aimMix * 0.7, sprintMix * 0.45);
      }

      const lidRot = -0.82 + blinkVal * 0.96 + aimMix * 0.18;
      eyeL.upperLid.rotation.x = lidRot;
      eyeR.upperLid.rotation.x = lidRot;

      let eyeYaw = 0;
      let eyePitch = 0;
      if (lookAtTarget) {
        head.worldToLocal(_eyeLocalTarget.copy(lookAtTarget));
        _eyeLocalTarget.y -= 0.123;
        const len = Math.max(0.1, _eyeLocalTarget.length());
        eyeYaw = THREE.MathUtils.clamp(Math.atan2(_eyeLocalTarget.x, Math.max(0.05, _eyeLocalTarget.z)), -0.34, 0.34);
        eyePitch = THREE.MathUtils.clamp(-Math.asin(THREE.MathUtils.clamp(_eyeLocalTarget.y / len, -0.9, 0.9)), -0.2, 0.22);
      } else {
        eyeYaw = THREE.MathUtils.clamp(Math.sin(time * 0.7) * 0.08 * (1 - aimMix), -0.3, 0.3);
        eyePitch = THREE.MathUtils.clamp(aimPitch * 0.28, -0.2, 0.2);
      }
      eyeL.eyeball.rotation.set(eyePitch, eyeYaw, 0);
      eyeR.eyeball.rotation.set(eyePitch, eyeYaw, 0);

      const walkArmLx = -stride * 0.85;
      const walkArmRx = stride * 0.85;
      const walkElx = (-0.28 - 0.65 * sprintMix) * walkMix - 0.15;

      armL.sh.rotation.set(
        THREE.MathUtils.lerp(walkArmLx, -0.78 + aimPitch * 0.5, aimMix),
        THREE.MathUtils.lerp(0, -0.35, aimMix),
        THREE.MathUtils.lerp(-0.07, -0.22, aimMix),
      );
      armL.el.rotation.set(THREE.MathUtils.lerp(walkElx, -0.62, aimMix), 0, 0);

      armR.sh.rotation.set(
        THREE.MathUtils.lerp(walkArmRx, -Math.PI / 2 + aimPitch * 0.72 - recoil * 0.28, aimMix),
        THREE.MathUtils.lerp(0, -0.14, aimMix),
        THREE.MathUtils.lerp(0.07, -0.08, aimMix),
      );
      armR.el.rotation.set(THREE.MathUtils.lerp(walkElx, -0.06 - recoil * 0.15, aimMix), 0, 0);
      weaponMount.position.z = 0.02 - recoil * 0.035;

      if (leftGripWorld && aimMix > 0.15) {
        solveLeftArmIK(leftGripWorld, aimMix);
      }
    },
    ride: (pedalPhase) => {
      pelvis.position.y = 0.86;
      torso.rotation.x = 0.34;
      torso.rotation.y = 0;
      head.rotation.x = -0.26;
      head.rotation.y = 0;
      armL.sh.rotation.set(-0.85, 0, -0.08);
      armR.sh.rotation.set(-0.85, 0, 0.08);
      armL.el.rotation.set(-0.28, 0, 0);
      armR.el.rotation.set(-0.28, 0, 0);
      legL.hip.rotation.x = -0.55 + Math.sin(pedalPhase) * 0.38;
      legR.hip.rotation.x = -0.55 - Math.sin(pedalPhase) * 0.38;
      legL.knee.rotation.x = 0.62 + Math.cos(pedalPhase) * 0.34;
      legR.knee.rotation.x = 0.62 - Math.cos(pedalPhase) * 0.34;
      legL.ankle.rotation.x = 0;
      legR.ankle.rotation.x = 0;
    },
    setJacket: (hex) => {
      jacketMat.color.set(hex);
    },
  };
}

export interface CitizenRig {
  g: THREE.Group;
  pose: (walkPhase: number, walkMix: number, panicMix: number, knockedMix: number, time: number) => void;
}

export interface CitizenFactory {
  create: (seed: number) => CitizenRig;
  dispose: () => void;
}

export function createCitizenFactory(
  textures: EntityTextureSet,
  castShadows = false,
  maxExtraCitizens = 5,
): CitizenFactory {
  const shadowGeo = new THREE.PlaneGeometry(0.88, 0.88);
  const baseHipGeo = makeRoundedBox(0.29, 0.135, 0.195, 0.036);
  const baseChestGeo = mergeParts([
    { geo: makeSculptedTorso(0.34, 0.45, 0.21) },
    { geo: new THREE.TorusGeometry(0.075, 0.028, 6, 10), py: 0.24, rx: Math.PI / 2 },
  ]);
  const baseHeadGeo = new THREE.SphereGeometry(0.106, 10, 8);
  baseHeadGeo.scale(0.92, 1.05, 0.96);
  const baseHairGeo = new THREE.SphereGeometry(0.112, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const baseUpperArmGeo = new THREE.CapsuleGeometry(0.045, 0.22, 3, 6);
  const baseHandGeo = new THREE.SphereGeometry(0.037, 6, 5);
  const baseLegGeo = new THREE.CapsuleGeometry(0.06, 0.34, 3, 6);
  const baseShoeGeo = makeRoundedBox(0.102, 0.072, 0.21, 0.024);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  // Single shared PBR material for ALL citizens (vertexColors encodes skin/jacket/pants/hair/shoe)
  const citizenMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.01,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 1.24,
    emissive: '#585854',
    emissiveIntensity: 0.14,
  });

  const skinColors = ['#e0b496', '#d2a182', '#e8c4aa', '#c49275', '#d4a889'];
  const jacketColors = [
    '#466c88',
    '#a65341',
    '#c6954b',
    '#527054',
    '#6c587c',
    '#c2bbae',
    '#45586b',
    '#8f5e44',
    '#56667c',
    '#8d4c56',
    '#3b6359',
    '#9e8a66',
  ];
  const pantsColors = ['#3c4754', '#4e4944', '#343b45', '#58626b', '#435045', '#49535e'];
  const hairColors = ['#38281e', '#684831', '#c49c52', '#29292e', '#888784', '#7d4d34'];

  // Pre-build 8 vertex-colored geometry bundles (8 draw calls per citizen instead of 13)
  const variantCount = 8;
  const variants: Array<{
    hipGeo: THREE.BufferGeometry;
    chestGeo: THREE.BufferGeometry;
    headGeo: THREE.BufferGeometry;
    armGeo: THREE.BufferGeometry;
    legGeo: THREE.BufferGeometry;
  }> = [];
  const allGeos: THREE.BufferGeometry[] = [
    shadowGeo,
    baseHipGeo,
    baseChestGeo,
    baseHeadGeo,
    baseHairGeo,
    baseUpperArmGeo,
    baseHandGeo,
    baseLegGeo,
    baseShoeGeo,
  ];

  for (let v = 0; v < variantCount; v++) {
    const skin = skinColors[v % skinColors.length];
    const jacket = jacketColors[(v * 3 + 1) % jacketColors.length];
    const pants = pantsColors[(v * 5 + 2) % pantsColors.length];
    const hair = hairColors[(v * 7 + 3) % hairColors.length];

    const hipGeo = mergeColoredParts([{ geo: baseHipGeo, color: pants }], true);
    const chestGeo = mergeColoredParts([{ geo: baseChestGeo, color: jacket }], true);
    const headGeo = mergeColoredParts(
      [
        { geo: baseHeadGeo, color: skin, py: 0.1 },
        { geo: baseHairGeo, color: hair, py: 0.115, rx: -0.25 },
      ],
      true,
    );
    const armGeo = mergeColoredParts(
      [
        { geo: baseUpperArmGeo, color: jacket, py: -0.18 },
        { geo: baseHandGeo, color: skin, py: -0.38 },
      ],
      true,
    );
    const legGeo = mergeColoredParts(
      [
        { geo: baseLegGeo, color: pants, py: -0.34 },
        { geo: baseShoeGeo, color: '#25211f', py: -0.76, pz: 0.04 },
      ],
      true,
    );
    variants.push({ hipGeo, chestGeo, headGeo, armGeo, legGeo });
    allGeos.push(hipGeo, chestGeo, headGeo, armGeo, legGeo);
  }

  preloadExtraCitizensBackground(maxExtraCitizens);
  let extraSlotsRemaining = 14;

  return {
    create: (seed: number): CitizenRig => {
      const g = new THREE.Group();
      const kit = variants[seed % variants.length];

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.015;
      g.add(shadow);

      const bodyPivot = new THREE.Group();
      g.add(bodyPivot);

      const pelvis = new THREE.Group();
      pelvis.position.y = 0.88;
      bodyPivot.add(pelvis);

      const hip = new THREE.Mesh(kit.hipGeo, citizenMat);
      hip.castShadow = castShadows;
      pelvis.add(hip);

      const torso = new THREE.Group();
      torso.position.y = 0.07;
      pelvis.add(torso);

      const chest = new THREE.Mesh(kit.chestGeo, citizenMat);
      chest.position.y = 0.22;
      chest.castShadow = castShadows;
      torso.add(chest);

      const head = new THREE.Mesh(kit.headGeo, citizenMat);
      head.position.y = 0.52;
      torso.add(head);

      const armL = new THREE.Mesh(kit.armGeo, citizenMat);
      armL.position.set(-0.22, 0.41, 0);
      torso.add(armL);

      const armR = new THREE.Mesh(kit.armGeo, citizenMat);
      armR.position.set(0.22, 0.41, 0);
      torso.add(armR);

      const legL = new THREE.Mesh(kit.legGeo, citizenMat);
      legL.position.set(-0.09, -0.04, 0);
      pelvis.add(legL);

      const legR = new THREE.Mesh(kit.legGeo, citizenMat);
      legR.position.set(0.09, -0.04, 0);
      pelvis.add(legR);

      const heightScale = 0.94 + ((seed * 17) % 13) * 0.01;
      bodyPivot.scale.setScalar(heightScale);

      let extraInstance: ExtraCitizenInstance | null = null;
      let triedExtra = seed % 5 === 0; // Keep ~20% classic varied + ~80% upgraded Drive FBX models

      return {
        g,
        pose: (walkPhase, walkMix, panicMix, knockedMix, time) => {
          if (!triedExtra && extraSlotsRemaining > 0) {
            const inst = tryCreateExtraCitizenInstance(seed, castShadows);
            if (inst) {
              triedExtra = true;
              extraSlotsRemaining--;
              extraInstance = inst;
              bodyPivot.visible = false;
              g.add(inst.group);
            }
          }

          if (extraInstance) {
            shadow.visible = knockedMix < 0.6;
            extraInstance.pose(walkPhase, walkMix, panicMix, knockedMix, time, seed);
            return;
          }

          if (knockedMix > 0.01) {
            bodyPivot.rotation.x = -knockedMix * (Math.PI * 0.48);
            bodyPivot.position.y = knockedMix * 0.16;
            shadow.visible = knockedMix < 0.6;
            armL.rotation.set(-0.6, 0, -0.45);
            armR.rotation.set(-0.4, 0, 0.5);
            legL.rotation.x = 0.18;
            legR.rotation.x = -0.14;
            return;
          }
          bodyPivot.rotation.x = 0;
          bodyPivot.position.y = 0;
          shadow.visible = true;

          const stride = Math.sin(walkPhase) * (0.52 + 0.42 * panicMix) * walkMix;
          const bounce = Math.abs(Math.cos(walkPhase)) * (0.006 + 0.014 * panicMix) * walkMix;
          pelvis.position.y = 0.88 + bounce;
          torso.rotation.x = (0.05 + 0.12 * panicMix) * walkMix;
          torso.rotation.y = Math.cos(walkPhase) * (0.06 + 0.1 * panicMix) * walkMix;
          head.rotation.y = panicMix > 0.1 ? Math.sin(time * 9.5 + seed) * 0.35 * panicMix : 0;

          legL.rotation.x = stride;
          legR.rotation.x = -stride;

          const calmArmL = -stride * 0.78;
          const calmArmR = stride * 0.78;
          const wave = Math.sin(time * 14 + seed * 1.7);
          const panicArmL = -2.55 + wave * 0.38;
          const panicArmR = -2.55 - wave * 0.38;

          armL.rotation.x = THREE.MathUtils.lerp(calmArmL, panicArmL, panicMix);
          armR.rotation.x = THREE.MathUtils.lerp(calmArmR, panicArmR, panicMix);
          armL.rotation.z = THREE.MathUtils.lerp(-0.07, -0.44 - wave * 0.14, panicMix);
          armR.rotation.z = THREE.MathUtils.lerp(0.07, 0.44 - wave * 0.14, panicMix);
        },
      };
    },
    dispose: () => {
      for (const g of allGeos) g.dispose();
      shadowMat.dispose();
      citizenMat.dispose();
      disposeExtraCitizensCache();
    },
  };
}

export interface PoliceOfficerRig {
  g: THREE.Group;
  pose: (walkPhase: number, runMix: number, aimMix: number, knockedMix: number, time: number) => void;
}

export interface PoliceOfficerFactory {
  create: (seed: number) => PoliceOfficerRig;
  dispose: () => void;
}

export function createPoliceOfficerFactory(textures: EntityTextureSet, castShadows = false): PoliceOfficerFactory {
  const shadowGeo = new THREE.PlaneGeometry(0.98, 0.98);
  const navy = '#1f304a';
  const baseHipGeo = makeRoundedBox(0.31, 0.14, 0.21, 0.036);
  const hipGeo = mergeColoredParts([
    { geo: baseHipGeo, color: navy },
    { geo: makeRoundedBox(0.34, 0.048, 0.232, 0.012), color: '#101216', py: 0.055 },
  ]);

  const chestGeo = mergeColoredParts([
    { geo: makeSculptedTorso(0.36, 0.46, 0.22), color: navy },
    { geo: new THREE.TorusGeometry(0.078, 0.028, 6, 10), color: navy, py: 0.24, rx: Math.PI / 2 },
    // Dual high-visibility neon-yellow & silver reflective horizontal torso bands (matches Polish patrol vest/jacket)
    { geo: makeRoundedBox(0.382, 0.052, 0.242, 0.012), color: '#dcf230', py: 0.055 },
    { geo: makeRoundedBox(0.386, 0.022, 0.246, 0.008), color: '#dce4ec', py: 0.006 },
    { geo: makeRoundedBox(0.378, 0.056, 0.238, 0.012), color: '#dcf230', py: -0.085 },
    // Tactical lower utility belt
    { geo: makeRoundedBox(0.368, 0.044, 0.232, 0.01), color: '#101216', py: -0.19 },
  ]);

  const headRaw = new THREE.SphereGeometry(0.106, 10, 8);
  headRaw.scale(0.92, 1.05, 0.96);
  const headGeo = mergeColoredParts([
    { geo: headRaw, color: '#d4a383', py: 0.1 },
    { geo: new THREE.CylinderGeometry(0.116, 0.108, 0.078, 12), color: navy, py: 0.2, pz: 0.005 },
    { geo: new THREE.CylinderGeometry(0.111, 0.111, 0.014, 12), color: '#3b82f6', py: 0.168, pz: 0.005 },
    { geo: makeRoundedBox(0.172, 0.016, 0.112, 0.006), color: '#0e1014', py: 0.163, pz: 0.095, rx: 0.18 },
    { geo: new THREE.BoxGeometry(0.036, 0.038, 0.012), color: '#e2e8f0', py: 0.206, pz: 0.116 },
  ]);

  const upperArmL = new THREE.CapsuleGeometry(0.047, 0.23, 3, 6);
  const handL = new THREE.SphereGeometry(0.038, 6, 5);
  const armLGeo = mergeColoredParts([
    { geo: upperArmL, color: navy, py: -0.18 },
    { geo: new THREE.CylinderGeometry(0.051, 0.05, 0.032, 8), color: '#dcf230', py: -0.28 },
    { geo: handL, color: '#d4a383', py: -0.38 },
  ]);

  const armRGeo = mergeColoredParts([
    { geo: new THREE.CapsuleGeometry(0.047, 0.23, 3, 6), color: navy, py: -0.18 },
    { geo: new THREE.CylinderGeometry(0.051, 0.05, 0.032, 8), color: '#dcf230', py: -0.28 },
    { geo: new THREE.SphereGeometry(0.038, 6, 5), color: '#d4a383', py: -0.38 },
    { geo: makeRoundedBox(0.035, 0.11, 0.19, 0.008), color: '#1b2028', py: -0.4, pz: 0.09, rx: Math.PI * 0.42 },
  ]);

  const legGeo = mergeColoredParts([
    { geo: new THREE.CapsuleGeometry(0.062, 0.34, 3, 6), color: navy, py: -0.34 },
    { geo: makeRoundedBox(0.106, 0.076, 0.22, 0.024), color: '#111316', py: -0.76, pz: 0.04 },
  ]);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const officerMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: textures.fabricMap,
    bumpMap: textures.fabricBumpMap,
    bumpScale: 0.011,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 1.26,
    emissive: '#3e4e64',
    emissiveIntensity: 0.16,
  });

  const allGeos = [shadowGeo, hipGeo, chestGeo, headGeo, armLGeo, armRGeo, legGeo];

  return {
    create: (seed: number): PoliceOfficerRig => {
      const g = new THREE.Group();
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.015;
      g.add(shadow);

      const bodyPivot = new THREE.Group();
      g.add(bodyPivot);

      const pelvis = new THREE.Group();
      pelvis.position.y = 0.88;
      bodyPivot.add(pelvis);

      const hip = new THREE.Mesh(hipGeo, officerMat);
      hip.castShadow = castShadows;
      pelvis.add(hip);

      const torso = new THREE.Group();
      torso.position.y = 0.07;
      pelvis.add(torso);

      const chest = new THREE.Mesh(chestGeo, officerMat);
      chest.position.y = 0.22;
      chest.castShadow = castShadows;
      torso.add(chest);

      const head = new THREE.Mesh(headGeo, officerMat);
      head.position.y = 0.52;
      torso.add(head);

      const armL = new THREE.Mesh(armLGeo, officerMat);
      armL.position.set(-0.23, 0.41, 0);
      torso.add(armL);

      const armR = new THREE.Mesh(armRGeo, officerMat);
      armR.position.set(0.23, 0.41, 0);
      torso.add(armR);

      const legL = new THREE.Mesh(legGeo, officerMat);
      legL.position.set(-0.095, -0.04, 0);
      pelvis.add(legL);

      const legR = new THREE.Mesh(legGeo, officerMat);
      legR.position.set(0.095, -0.04, 0);
      pelvis.add(legR);

      return {
        g,
        pose: (walkPhase, runMix, aimMix, knockedMix, time) => {
          if (knockedMix > 0.01) {
            bodyPivot.rotation.x = -knockedMix * (Math.PI * 0.48);
            bodyPivot.position.y = knockedMix * 0.16;
            shadow.visible = knockedMix < 0.6;
            armL.rotation.set(-0.55, 0, -0.45);
            armR.rotation.set(-0.4, 0, 0.5);
            legL.rotation.x = 0.16;
            legR.rotation.x = -0.14;
            return;
          }
          bodyPivot.rotation.x = 0;
          bodyPivot.position.y = 0;
          shadow.visible = true;

          const stride = Math.sin(walkPhase) * (0.48 + 0.36 * runMix);
          const bounce = Math.abs(Math.cos(walkPhase)) * (0.008 + 0.014 * runMix);
          pelvis.position.y = 0.88 + bounce;
          torso.rotation.x = 0.06 + 0.1 * runMix;
          head.rotation.y = Math.sin(time * 2.2 + seed) * 0.12 * (1 - aimMix);
          legL.rotation.x = stride;
          legR.rotation.x = -stride;
          armL.rotation.x = THREE.MathUtils.lerp(-stride * 0.72, -1.1, aimMix);
          armL.rotation.z = THREE.MathUtils.lerp(-0.07, 0.25, aimMix);
          armR.rotation.x = THREE.MathUtils.lerp(stride * 0.72, -1.48, aimMix);
          armR.rotation.z = THREE.MathUtils.lerp(0.07, -0.1, aimMix);
        },
      };
    },
    dispose: () => {
      for (const g of allGeos) g.dispose();
      shadowMat.dispose();
      officerMat.dispose();
    },
  };
}

export type CarStyle = 'sport' | 'hatch' | 'suv' | 'van';

function makeSimpleWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group();
  grp.rotation.order = 'YXZ';
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 14),
    tireMat,
  );
  tire.rotation.z = Math.PI / 2;
  tire.receiveShadow = true;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 1.03, 12),
    rimMat,
  );
  rim.rotation.z = Math.PI / 2;
  grp.add(tire, rim);
  return grp;
}

interface SharedCarMaterials {
  trimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  wheelMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  paintMats: Map<string, THREE.MeshPhysicalMaterial>;
}

const sharedCarMatCache = new WeakMap<EntityTextureSet, SharedCarMaterials>();

function getSharedCarMaterials(textures: EntityTextureSet): SharedCarMaterials {
  const existing = sharedCarMatCache.get(textures);
  if (existing) return existing;

  const bundle: SharedCarMaterials = {
    trimMat: new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.65, metalness: 0.22 }),
    glassMat: new THREE.MeshStandardMaterial({ color: '#141e28', roughness: 0.06, metalness: 0.28, envMapIntensity: 1.9 }),
    wheelMat: new THREE.MeshStandardMaterial({ color: '#222220', roughness: 0.88, metalness: 0.05 }),
    rimMat: new THREE.MeshStandardMaterial({ color: '#d0d6dc', roughness: 0.18, metalness: 0.86, envMapIntensity: 1.7 }),
    headlightMat: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff5dc', emissiveIntensity: 4.8, roughness: 0.08 }),
    taillightMat: new THREE.MeshStandardMaterial({ color: '#d91818', emissive: '#ff1b1b', emissiveIntensity: 3.4, roughness: 0.12 }),
    shadowMat: new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
    paintMats: new Map(),
  };

  sharedCarMatCache.set(textures, bundle);
  return bundle;
}

export function createChelmekCar(
  bodyColor: string,
  _trimColor: string,
  style: CarStyle,
  isPolice: boolean,
  textures: EntityTextureSet,
  _isSoftwareGl = false,
  modelId?: VehicleModelId,
): THREE.Group {
  const g = new THREE.Group();
  const spec = getVehicleSlotSpec(modelId);

  const isSuv = spec ? spec.style === 'suv' : style === 'suv';
  const isVan = spec ? spec.style === 'van' : style === 'van';
  const isHatch = spec ? spec.style === 'hatch' : style === 'hatch';

  const bodyLen = spec ? spec.length : isVan ? 4.68 : isSuv ? 4.44 : isHatch ? 4.05 : 4.35;
  const bodyW = spec ? spec.width : isVan ? 1.92 : isSuv ? 1.88 : 1.78;
  const wr = spec ? spec.wheelRadius : isSuv || isVan ? 0.36 : 0.34;
  const wb = spec ? spec.wheelbase : isVan ? 2.75 : isSuv ? 2.68 : isHatch ? 2.48 : 2.62;
  const hoodH = spec ? spec.hoodH : isVan ? 1.12 : isSuv ? 1.04 : isHatch ? 0.9 : 0.86;
  const roofH = spec ? spec.roofH : isVan ? 1.86 : isSuv ? 1.64 : isHatch ? 1.44 : 1.34;
  const clearance = spec ? spec.clearance : isSuv ? 0.24 : 0.18;

  const shared = getSharedCarMaterials(textures);
  let paintMat = shared.paintMats.get(bodyColor);
  if (!paintMat) {
    paintMat = new THREE.MeshPhysicalMaterial({
      color: bodyColor,
      roughness: isPolice ? 0.22 : 0.16,
      metalness: 0.46,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.85,
    });
    shared.paintMats.set(bodyColor, paintMat);
  }

  // Ground contact shadow stays outside proceduralBody so uploaded GLBs keep it automatically
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW + 1.1, bodyLen + 1.1),
    shared.shadowMat,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.matrixAutoUpdate = false;
  shadow.updateMatrix();
  g.add(shadow);

  // Lightweight placeholder chassis hidden automatically once a matching .glb loads from manifest.json
  const proceduralBody = new THREE.Group();
  proceduralBody.name = 'proceduralBody';
  g.add(proceduralBody);

  const halfL = bodyLen * 0.5;
  const lowerH = Math.max(0.42, hoodH - clearance);
  const cabinH = Math.max(0.36, roofH - hoodH);
  const cabinLen = bodyLen * (isVan ? 0.72 : isHatch || isSuv ? 0.54 : 0.44);
  const cabinZ = isVan ? 0.08 : isHatch || isSuv ? -0.22 : -0.18;

  const lowerHull = new THREE.Mesh(
    makeRoundedBox(bodyW, lowerH, bodyLen, 0.08),
    paintMat,
  );
  lowerHull.position.set(0, clearance + lowerH * 0.5, 0);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;

  const cabinMesh = new THREE.Mesh(
    makeRoundedBox(bodyW * 0.86, cabinH, cabinLen, 0.08),
    paintMat,
  );
  cabinMesh.position.set(0, hoodH + cabinH * 0.48, cabinZ);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;

  const glassBand = new THREE.Mesh(
    makeRoundedBox(bodyW * 0.87, cabinH * 0.72, cabinLen * 0.92, 0.04),
    shared.glassMat,
  );
  glassBand.position.set(0, hoodH + cabinH * 0.44, cabinZ);

  const bumperF = new THREE.Mesh(makeRoundedBox(bodyW * 0.96, 0.16, 0.14, 0.03), shared.trimMat);
  bumperF.position.set(0, clearance + 0.1, halfL + 0.02);
  const bumperR = new THREE.Mesh(makeRoundedBox(bodyW * 0.96, 0.16, 0.14, 0.03), shared.trimMat);
  bumperR.position.set(0, clearance + 0.1, -halfL - 0.02);

  const lampsF = new THREE.Mesh(
    mergeParts([
      { geo: new THREE.BoxGeometry(0.28, 0.09, 0.04), px: -bodyW * 0.34, py: clearance + lowerH * 0.65, pz: halfL + 0.01 },
      { geo: new THREE.BoxGeometry(0.28, 0.09, 0.04), px: bodyW * 0.34, py: clearance + lowerH * 0.65, pz: halfL + 0.01 },
    ]),
    shared.headlightMat,
  );
  const lampsR = new THREE.Mesh(
    mergeParts([
      { geo: new THREE.BoxGeometry(0.3, 0.09, 0.04), px: -bodyW * 0.34, py: clearance + lowerH * 0.68, pz: -halfL - 0.01 },
      { geo: new THREE.BoxGeometry(0.3, 0.09, 0.04), px: bodyW * 0.34, py: clearance + lowerH * 0.68, pz: -halfL - 0.01 },
    ]),
    shared.taillightMat,
  );
  proceduralBody.add(lowerHull, cabinMesh, glassBand, bumperF, bumperR, lampsF, lampsR);

  let barRed: THREE.Mesh | undefined;
  let barBlue: THREE.Mesh | undefined;
  if (isPolice) {
    const lightbarZ = cabinZ + 0.1;
    const lightbarBase = new THREE.Mesh(makeRoundedBox(0.94, 0.04, 0.22, 0.01), shared.trimMat);
    lightbarBase.position.set(0, roofH + 0.02, lightbarZ);
    barRed = new THREE.Mesh(
      makeRoundedBox(0.36, 0.08, 0.18, 0.02),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 2.3, roughness: 0.18 }),
    );
    barRed.position.set(-0.27, roofH + 0.07, lightbarZ);
    barBlue = new THREE.Mesh(
      makeRoundedBox(0.36, 0.08, 0.18, 0.02),
      new THREE.MeshStandardMaterial({ color: '#2563eb', emissive: '#3b82f6', emissiveIntensity: 2.3, roughness: 0.18 }),
    );
    barBlue.position.set(0.27, roofH + 0.07, lightbarZ);
    g.add(lightbarBase, barRed, barBlue);
  }

  const wheelW = isSuv || isVan ? 0.24 : 0.21;
  const trackX = bodyW * 0.47;
  const frontZ = wb * 0.5;
  const rearZ = -wb * 0.5;
  const wheelOffsets: Array<[number, number]> = [
    [-trackX, frontZ],
    [trackX, frontZ],
    [-trackX, rearZ],
    [trackX, rearZ],
  ];
  const wheels: THREE.Group[] = [];
  for (const [wx, wz] of wheelOffsets) {
    const w = makeSimpleWheel(wr, wheelW, shared.wheelMat, shared.rimMat);
    w.position.set(wx, wr, wz);
    proceduralBody.add(w);
    wheels.push(w);
  }

  g.userData = {
    wheels,
    wr,
    wb,
    barRed,
    barBlue,
    modelId: modelId ?? style,
    proceduralBody,
    assetSource: 'procedural',
  };

  attachCarLightRig(g, {
    frontZ: halfL,
    rearZ: -halfL,
    lampX: bodyW * 0.34,
    frontY: clearance + lowerH * 0.65,
    rearY: clearance + lowerH * 0.68,
  });

  if (modelId) {
    attachOptionalVehicleGlb(g, modelId, {
      castShadow: true,
      paintColor: bodyColor,
      isPolice,
    });
  }

  return g;
}



export function createChelmekBike(color: string, textures: EntityTextureSet): THREE.Group {
  const g = new THREE.Group();
  const wr = 0.36;
  const wb = 1.1;

  const frameMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.34,
    metalness: 0.5,
    clearcoat: 0.42,
    clearcoatRoughness: 0.38,
    envMapIntensity: 0.72,
  });
  const alloyMat = new THREE.MeshStandardMaterial({ color: '#b4bac0', roughness: 0.36, metalness: 0.8, envMapIntensity: 0.72 });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1b1d20',
    map: textures.leatherMap,
    bumpMap: textures.leatherBumpMap,
    bumpScale: 0.01,
    roughness: 0.72,
    metalness: 0.1,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#191b1e',
    map: textures.tireMap,
    bumpMap: textures.tireBumpMap,
    bumpScale: 0.022,
    roughness: 0.88,
  });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff8e4', emissive: '#ffe9b0', emissiveIntensity: 1.6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#a81c18', emissive: '#ef4444', emissiveIntensity: 1.3 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 1.85),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);

  const makeBikeWheel = () => {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(wr - 0.032, 0.034, 10, 20), tireMat);
    tire.rotation.y = Math.PI / 2;
    w.add(tire);
    const alloyParts: MergePart[] = [
      { geo: new THREE.TorusGeometry(wr - 0.064, 0.015, 6, 18), ry: Math.PI / 2 },
      { geo: new THREE.CylinderGeometry(0.025, 0.025, 0.08, 8), rz: Math.PI / 2 },
      { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.008, 12), px: -0.028, rz: Math.PI / 2 },
    ];
    for (let i = 0; i < 8; i++) {
      alloyParts.push({
        geo: new THREE.CylinderGeometry(0.0035, 0.0035, (wr - 0.065) * 2, 4),
        rx: (i / 8) * Math.PI,
      });
    }
    w.add(new THREE.Mesh(mergeParts(alloyParts), alloyMat));
    return w;
  };

  const makeTubeGeo = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    const geo = new THREE.CylinderGeometry(r, r, len, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx / len, dy / len, dz / len),
    );
    const m = new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, _mScale);
    geo.applyMatrix4(m);
    return geo;
  };

  const rearWheel = makeBikeWheel();
  rearWheel.position.set(0, wr, -wb / 2);
  g.add(rearWheel);

  const frontForkPivot = new THREE.Group();
  frontForkPivot.position.set(0, wr, wb / 2);
  g.add(frontForkPivot);

  const frontWheel = makeBikeWheel();
  frontForkPivot.add(frontWheel);

  const forkAlloyParts: MergePart[] = [
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.64, 8), py: 0.68, pz: -0.14, rz: Math.PI / 2 },
  ];
  for (const sx of [-0.045, 0.045]) {
    forkAlloyParts.push({ geo: makeTubeGeo(sx, 0, 0, sx * 0.72, 0.44, -0.085, 0.017) });
  }
  const forkDarkParts: MergePart[] = [
    { geo: new THREE.TorusGeometry(wr + 0.024, 0.022, 6, 14, Math.PI * 0.68), ry: Math.PI / 2, rz: 0.35 },
    { geo: makeRoundedBox(0.11, 0.028, 0.04, 0.008), py: 0.43, pz: -0.085 },
  ];
  for (const sx of [-0.26, 0.26]) {
    forkDarkParts.push({ geo: new THREE.CylinderGeometry(0.02, 0.02, 0.11, 8), px: sx, py: 0.68, pz: -0.14, rz: Math.PI / 2 });
    forkAlloyParts.push({ geo: new THREE.BoxGeometry(0.08, 0.012, 0.03), px: sx * 0.72, py: 0.665, pz: -0.11 });
  }
  const forkStem = new THREE.Mesh(makeTubeGeo(0, 0.44, -0.085, 0, 0.68, -0.14, 0.018), frameMat);
  forkStem.castShadow = true;
  frontForkPivot.add(forkStem);
  frontForkPivot.add(new THREE.Mesh(mergeParts(forkAlloyParts), alloyMat));
  frontForkPivot.add(new THREE.Mesh(mergeParts(forkDarkParts), darkMat));

  const frontLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.05, 8), lampMat);
  frontLamp.rotation.x = Math.PI / 2;
  frontLamp.position.set(0, 0.67, -0.08);
  frontForkPivot.add(frontLamp);

  const bbZ = -0.06;
  const bbY = 0.29;
  const seatTopZ = -0.22;
  const seatTopY = 0.82;
  const headZ = wb / 2 - 0.14;
  const headY = 0.76;

  const frameParts: MergePart[] = [
    { geo: makeTubeGeo(0, bbY, bbZ, 0, seatTopY, seatTopZ, 0.022) },
    { geo: makeTubeGeo(0, bbY, bbZ, 0, headY - 0.12, headZ, 0.025) },
    { geo: makeTubeGeo(0, seatTopY - 0.06, seatTopZ, 0, headY, headZ, 0.021) },
  ];
  for (const sx of [-0.04, 0.04]) {
    frameParts.push(
      { geo: makeTubeGeo(0, bbY, bbZ, sx, wr, -wb / 2, 0.014) },
      { geo: makeTubeGeo(0, seatTopY - 0.08, seatTopZ, sx, wr, -wb / 2, 0.013) },
    );
  }
  const frameMesh = new THREE.Mesh(mergeParts(frameParts), frameMat);
  frameMesh.castShadow = true;
  g.add(frameMesh);

  const staticAlloyParts: MergePart[] = [
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8), py: seatTopY + 0.06, pz: seatTopZ - 0.02 },
  ];
  const staticDarkParts: MergePart[] = [
    { geo: new THREE.TorusGeometry(wr + 0.024, 0.022, 6, 14, Math.PI * 0.85), py: wr, pz: -wb / 2, ry: Math.PI / 2, rz: -0.15 },
    { geo: makeRoundedBox(0.135, 0.048, 0.26, 0.022), py: seatTopY + 0.15, pz: seatTopZ - 0.03 },
    { geo: makeRoundedBox(0.14, 0.018, 0.34, 0.006), py: wr + 0.42, pz: -wb / 2 - 0.04 },
    { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12), px: 0.055, py: bbY, pz: bbZ, rz: Math.PI / 2 },
  ];
  for (const sx of [-0.075, 0.075]) {
    staticAlloyParts.push({
      geo: new THREE.BoxGeometry(0.016, 0.16, 0.024),
      px: sx,
      py: bbY + (sx > 0 ? -0.07 : 0.07),
      pz: bbZ,
    });
    staticDarkParts.push({
      geo: makeRoundedBox(0.085, 0.02, 0.06, 0.005),
      px: sx + Math.sign(sx) * 0.03,
      py: bbY + (sx > 0 ? -0.14 : 0.14),
      pz: bbZ,
    });
  }
  g.add(new THREE.Mesh(mergeParts(staticAlloyParts), alloyMat));
  g.add(new THREE.Mesh(mergeParts(staticDarkParts), darkMat));

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.018), tailMat);
  tailLight.position.set(0, wr + 0.42, -wb / 2 - 0.22);
  g.add(tailLight);

  g.userData = { wheels: [frontWheel, rearWheel], frontForkPivot, wr, wb };
  return g;
}
