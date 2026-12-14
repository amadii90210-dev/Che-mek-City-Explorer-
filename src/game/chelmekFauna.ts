import * as THREE from 'three';
import { hashNoise } from './chelmekData';
import { ChelmekTerrain, Surf } from './chelmekTerrain';
import type { SharedUniforms } from './chelmekTypes';

export interface FaunaSystem {
  group: THREE.Group;
  count: number;
  speciesCount: number;
  update: (camPos: THREE.Vector3, timeSec: number) => void;
  setLight: (keyHex: number, keyInt: number, hemiSkyHex: number, hemiGndHex: number, night: number) => void;
  setFog: (fogHex: number, fogDensity: number) => void;
  setDensity: (scale: number) => void;
  dispose: () => void;
}

// Slice indices inside `fauna` DataArrayTexture (16 verified Wikimedia Commons species):
// Birds:   0 stork, 1 heron, 2 mallard, 3 pigeon, 4 crow, 5 buzzard
// Insects: 6 peacock butterfly, 7 brimstone butterfly, 8 dragonfly, 9 bumblebee
// Mammals: 10 roe deer, 11 red deer, 12 wild boar, 13 red fox, 14 brown hare, 15 red squirrel

function createBillboardQuad(bottomAnchored: boolean): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  if (bottomAnchored) {
    geo.translate(0, 0.5, 0);
  }
  return geo;
}

interface FaunaShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uAtlas: { value: THREE.DataArrayTexture };
  uTime: { value: number };
  uCamPos: { value: THREE.Vector3 };
  uKeyCol: { value: THREE.Color };
  uHemiSky: { value: THREE.Color };
  uHemiGnd: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uNight: { value: number };
  uFogCol: { value: THREE.Color };
  uFogDen: { value: number };
  uMaxDist: { value: number };
  uMode: { value: number }; // 0=soaring bird, 1=water/ground bird, 2=mammal, 3=wrapped insect
  uWrapSize: { value: number };
  uGround: { value: THREE.DataTexture };
  uHeight: { value: THREE.DataTexture };
  uGO: { value: THREE.Vector4 };
  uHO: { value: THREE.Vector4 };
}

function makeFaunaMaterial(
  atlas: THREE.DataArrayTexture,
  sharedUniforms: SharedUniforms,
  terrain: ChelmekTerrain,
  groundTex: THREE.DataTexture,
  heightTex: THREE.DataTexture,
  mode: 0 | 1 | 2 | 3,
  maxDist: number,
  wrapSize = 54,
): { mat: THREE.ShaderMaterial; u: FaunaShaderUniforms } {
  const u: FaunaShaderUniforms = {
    uAtlas: { value: atlas },
    uTime: sharedUniforms.time,
    uCamPos: { value: new THREE.Vector3() },
    uKeyCol: { value: new THREE.Color(0xfff1d6) },
    uHemiSky: { value: new THREE.Color(0xc8d4e0) },
    uHemiGnd: { value: new THREE.Color(0x4a4f38) },
    uSunDir: sharedUniforms.sunDir,
    uNight: sharedUniforms.night,
    uFogCol: { value: new THREE.Color(0xb8c2c8) },
    uFogDen: { value: 0.0005 },
    uMaxDist: { value: maxDist },
    uMode: { value: mode },
    uWrapSize: { value: wrapSize },
    uGround: { value: groundTex },
    uHeight: { value: heightTex },
    uGO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / (terrain.mw * terrain.mc), 1 / (terrain.mh * terrain.mc)) },
    uHO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / terrain.cell, terrain.hBase) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    glslVersion: THREE.GLSL3,
    vertexShader: /* glsl */ `
      in vec4 aHome;   // xyz = home world pos, w = slice index
      in vec4 aSpec;   // x = width, y = height, z = orbit radius, w = speed
      in vec4 aRand;   // x = phase, y = tint shift, z = alt amplitude, w = base flip

      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uFogDen;
      uniform float uMaxDist;
      uniform float uMode;
      uniform float uWrapSize;
      uniform sampler2D uGround;
      uniform sampler2D uHeight;
      uniform vec4 uGO;
      uniform vec4 uHO;

      out vec2 vUv;
      out float vSlice;
      out float vFog;
      out float vTint;
      out float vCamDist;

      float sampleH(vec2 xz) {
        vec2 hUv = ((xz - uHO.xy) * uHO.z + 0.5) / vec2(textureSize(uHeight, 0));
        return texture(uHeight, clamp(hUv, 0.001, 0.999)).r + uHO.w;
      }

      void main() {
        float t = uTime * aSpec.w + aRand.x;
        vec3 center = aHome.xyz;
        vec2 velXZ = vec2(cos(t), sin(t));
        float hidden = 0.0;

        if (uMode < 0.5) {
          // 0: Calm soaring & gliding sky birds (gentle circular / figure-8 orbits)
          float r = aSpec.z;
          center.x += cos(t) * r;
          center.z += sin(t * 0.85) * r * 0.78;
          center.y += sin(t * 1.7 + aRand.x) * aRand.z;
          velXZ = vec2(-sin(t) * r, cos(t * 0.85) * r * 0.66);
        } else if (uMode < 1.5) {
          // 1: Calm waterfowl drifting on Przemsza/Stawy & shore/park birds
          float r = aSpec.z;
          center.x += sin(t) * r;
          center.z += cos(t * 0.72) * r * 0.65;
          center.y += sin(uTime * 1.8 + aRand.x) * 0.025;
          velXZ = vec2(cos(t), -sin(t * 0.72) * 0.65);
        } else if (uMode < 2.5) {
          // 2: Calm grazing & slow-strolling mammals inside natural habitat
          float r = aSpec.z;
          float pause = smoothstep(-0.25, 0.35, sin(t * 0.45 + aRand.y * 6.0));
          float walkT = t * 0.5 + sin(t * 0.45) * 0.4;
          center.x += cos(walkT) * r;
          center.z += sin(walkT * 0.7) * r * 0.75;
          center.y = sampleH(center.xz) - 0.03;
          velXZ = vec2(-sin(walkT), cos(walkT * 0.7) * 0.75) * (0.2 + 0.8 * pause);
        } else {
          // 3: GPU torus-wrapped meadow/waterside insects around camera
          vec2 rel = aHome.xz + vec2(cos(t) * aSpec.z, sin(t * 1.25) * aSpec.z);
          vec2 wrapped = mod(rel - uCamPos.xz, uWrapSize) - 0.5 * uWrapSize + uCamPos.xz;
          vec2 gUv = (wrapped - uGO.xy) * uGO.zw;
          vec4 gSample = texture(uGround, clamp(gUv, 0.001, 0.999));
          // groundTex.a holds natural vegetation mask (0 on roads/buildings/water, >0.25 on meadows/parks/forest/wetland)
          float isHabitat = gSample.a > 0.25 ? 1.0 : 0.0;
          if (aHome.w == 8.0) {
            // Dragonflies appear near damp valley/water elevations or lush meadows
            float gh = sampleH(wrapped);
            isHabitat = (gh < 234.0 || gSample.a > 0.55) ? 1.0 : 0.0;
          }
          if (isHabitat < 0.5) hidden = 1.0;
          center.xz = wrapped;
          center.y = sampleH(wrapped) + aHome.y + sin(uTime * 3.8 + aRand.x * 7.0) * aRand.z;
          velXZ = vec2(-sin(t), cos(t * 1.25));
        }

        vec3 toCam = uCamPos - center;
        float dist = length(toCam);
        float fade = 1.0 - smoothstep(uMaxDist * 0.74, uMaxDist, dist);
        if (hidden > 0.5 || fade <= 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = uv;
          vSlice = aHome.w;
          vFog = 1.0;
          vTint = 1.0;
          vCamDist = dist;
          return;
        }

        // Cylindrical billboard right vector (perpendicular to camera XZ ray)
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(0.0001, 0.0, 0.0));
        vec3 up = vec3(0.0, 1.0, 0.0);

        // Gently tilt soaring birds toward viewer slightly when overhead so they stay readable from below & F-22
        if (uMode < 0.5) {
          vec3 dir = normalize(toCam);
          up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(right, dir), 0.55));
        }

        vec3 lp = position;
        // Subtle organic animation per ecological mode
        if (uMode < 0.5) {
          // Wing-tip gentle flex on soaring birds
          float flap = sin(uTime * (4.6 + aRand.y * 2.4) + aRand.x * 9.0) * 0.14;
          lp.y += abs(lp.x) * flap;
        } else if (uMode > 2.5) {
          // Rapid flutter on butterflies/dragonflies/bees
          float flutter = sin(uTime * 15.0 + aRand.x * 13.0) * 0.24;
          lp.x *= 0.72 + 0.28 * cos(uTime * 14.0 + aRand.x * 9.0);
          lp.y += abs(lp.x) * flutter;
        } else if (uMode > 1.5) {
          // Gentle calm breathing / grazing nod for mammals
          float bob = sin(uTime * 2.1 + aRand.x * 5.0) * 0.025 * uv.y;
          lp.y += bob;
        }

        float w = aSpec.x * fade;
        float h = aSpec.y * fade;
        vec3 worldPos = center + right * (lp.x * w) + up * (lp.y * h);

        // Flip horizontal photo direction cleanly to match travel direction relative to camera
        float facing = dot(velXZ, right.xz);
        float flipX = (facing * aRand.w) < 0.0 ? 1.0 : 0.0;
        vUv = vec2(mix(uv.x, 1.0 - uv.x, flipX), uv.y);
        vSlice = aHome.w;
        vTint = aRand.y;
        vCamDist = dist;

        float fTerm = uFogDen * dist;
        vFog = clamp(1.0 - exp(-fTerm * fTerm), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      precision highp sampler2DArray;

      uniform sampler2DArray uAtlas;
      uniform vec3 uKeyCol;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGnd;
      uniform float uNight;
      uniform vec3 uFogCol;
      uniform float uMode;

      in vec2 vUv;
      in float vSlice;
      in float vFog;
      in float vTint;
      in float vCamDist;

      out vec4 fragColor;
      #define gl_FragColor fragColor

      void main() {
        if (vUv.x < 0.03 || vUv.x > 0.97 || vUv.y < 0.02 || vUv.y > 0.97) discard;
        vec4 tex = texture(uAtlas, vec3(vUv, floor(vSlice + 0.5)));
        if (tex.a < 0.46) discard;

        // Per-instance subtle natural color & brightness variation
        vec3 albedo = tex.rgb * (0.86 + 0.26 * vTint);

        // Soft vertical hemisphere shading + documentary base contact AO darkening so ground animals feel planted
        float hemiMix = clamp(vUv.y * 0.85 + 0.15, 0.0, 1.0);
        vec3 hemi = mix(uHemiGnd, uHemiSky, hemiMix);
        float baseAo = (uMode >= 1.0 && uMode < 2.5) ? mix(0.56, 1.0, smoothstep(0.0, 0.22, vUv.y)) : 1.0;

        vec3 lit = albedo * (hemi * 0.72 + uKeyCol * 0.46) * baseAo;
        // Night neo-noir cool cobalt dampening
        lit = mix(lit, lit * vec3(0.42, 0.52, 0.76), uNight * 0.65);

        vec3 finalCol = mix(lit, uFogCol, vFog);
        fragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  return { mat, u };
}

function buildInstancedFaunaLayer(
  baseGeo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  homes: number[],
  specs: number[],
  rands: number[],
): THREE.InstancedMesh {
  const count = Math.floor(homes.length / 4);
  const geo = baseGeo.clone();
  geo.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(homes), 4));
  geo.setAttribute('aSpec', new THREE.InstancedBufferAttribute(new Float32Array(specs), 4));
  geo.setAttribute('aRand', new THREE.InstancedBufferAttribute(new Float32Array(rands), 4));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  mesh.count = count;
  mesh.frustumCulled = false; // GPU shader handles distance culling & wrapped bounds cleanly
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.gtaoIgnore = true;
  const idMat = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, idMat);
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export function buildAmbientFauna(
  terrain: ChelmekTerrain,
  faunaAtlas: THREE.DataArrayTexture,
  groundTex: THREE.DataTexture,
  heightTex: THREE.DataTexture,
  sharedUniforms: SharedUniforms,
  densityMult = 1.0,
): FaunaSystem {
  const group = new THREE.Group();
  const scaleD = Math.max(0.45, Math.min(1.25, densityMult));

  // 1. Soaring & gliding sky birds (white storks, buzzards, hooded crows, pigeons)
  const skyH: number[] = [];
  const skyS: number[] = [];
  const skyR: number[] = [];
  const targetSky = Math.round(240 * scaleD);
  for (let i = 0; i < targetSky; i++) {
    const x = -2100 + hashNoise(i, 11, 1) * 4300;
    const z = -3400 + hashNoise(i, 17, 2) * 6800;
    const groundY = terrain.h(x, z);
    const kindR = hashNoise(i, 23, 3);
    // 0: stork, 5: buzzard, 4: crow, 3: pigeon
    const slice = kindR < 0.28 ? 0 : kindR < 0.56 ? 5 : kindR < 0.82 ? 4 : 3;
    const alt = slice === 5 ? 42 + hashNoise(i, 29, 4) * 58 : slice === 0 ? 28 + hashNoise(i, 29, 4) * 42 : 16 + hashNoise(i, 29, 4) * 28;
    const baseW = slice === 0 ? 2.15 : slice === 5 ? 1.55 : slice === 4 ? 0.98 : 0.72;
    const sc = 0.85 + hashNoise(i, 31, 5) * 0.35;
    skyH.push(x, groundY + alt, z, slice);
    skyS.push(baseW * sc, baseW * 0.68 * sc, 28 + hashNoise(i, 37, 6) * 65, 0.08 + hashNoise(i, 41, 7) * 0.12);
    skyR.push(hashNoise(i, 43, 8) * Math.PI * 2, hashNoise(i, 47, 9), 2.0 + hashNoise(i, 53, 10) * 4.5, hashNoise(i, 59, 11) > 0.5 ? 1 : -1);
  }

  // 2. Waterfowl, wading shorebirds & urban/park ground birds (mallards, herons, pigeons, crows, standing storks)
  const birdH: number[] = [];
  const birdS: number[] = [];
  const birdR: number[] = [];
  const maxWaterBirds = Math.round(200 * scaleD);
  const maxLandBirds = Math.round(180 * scaleD);
  let wCount = 0;
  let lCount = 0;
  for (let i = 0; i < 6500 && (wCount < maxWaterBirds || lCount < maxLandBirds); i++) {
    const x = -2300 + hashNoise(i, 101, 1) * 4700;
    const z = -3600 + hashNoise(i, 103, 2) * 7200;
    const s = terrain.surf(x, z);
    if (wCount < maxWaterBirds && (s === Surf.WATER || s === Surf.WETLAND)) {
      const isWater = s === Surf.WATER;
      const r = hashNoise(i, 107, 3);
      // Mallards on open water, grey herons & storks on wetland banks
      const slice = isWater ? 2 : r < 0.48 ? 1 : r < 0.78 ? 0 : 2;
      const w = slice === 2 ? 0.68 : slice === 1 ? 1.05 : 1.15;
      const h = slice === 2 ? 0.46 : slice === 1 ? 0.98 : 1.05;
      const sc = 0.85 + hashNoise(i, 109, 4) * 0.34;
      birdH.push(x, terrain.h(x, z) - 0.02, z, slice);
      birdS.push(w * sc, h * sc, isWater ? 3.5 + hashNoise(i, 113, 5) * 6.5 : 0.8 + hashNoise(i, 113, 5) * 1.8, isWater ? 0.14 + hashNoise(i, 127, 6) * 0.12 : 0.07);
      birdR.push(hashNoise(i, 131, 7) * Math.PI * 2, hashNoise(i, 137, 8), 0.02, 1);
      wCount++;
    } else if (
      lCount < maxLandBirds &&
      (s === Surf.PARK || s === Surf.YARD || s === Surf.MEADOW || s === Surf.GRASS || s === Surf.ALLOT) &&
      terrain.roadClearanceAt(x, z) >= 3.2
    ) {
      const r = hashNoise(i, 139, 3);
      const slice = s === Surf.MEADOW && r < 0.24 ? 0 : r < 0.58 ? 3 : 4;
      const w = slice === 0 ? 1.1 : slice === 4 ? 0.54 : 0.42;
      const h = slice === 0 ? 1.02 : slice === 4 ? 0.44 : 0.34;
      const sc = 0.88 + hashNoise(i, 149, 4) * 0.28;
      birdH.push(x, terrain.h(x, z) - 0.02, z, slice);
      birdS.push(w * sc, h * sc, 1.2 + hashNoise(i, 151, 5) * 2.8, 0.16 + hashNoise(i, 157, 6) * 0.14);
      birdR.push(hashNoise(i, 163, 7) * Math.PI * 2, hashNoise(i, 167, 8), 0.02, 1);
      lCount++;
    }
  }

  // 3. Calm habitat mammals (roe deer, red deer, wild boar, red fox, brown hare, red squirrel)
  const mamH: number[] = [];
  const mamS: number[] = [];
  const mamR: number[] = [];
  const maxMammals = Math.round(280 * scaleD);
  let mCount = 0;
  for (let i = 0; i < 8000 && mCount < maxMammals; i++) {
    const x = -2350 + hashNoise(i, 211, 1) * 4800;
    const z = -3700 + hashNoise(i, 223, 2) * 7400;
    const s = terrain.surf(x, z);
    const okBiome =
      s === Surf.FOREST || s === Surf.SCRUB || s === Surf.MEADOW || s === Surf.FIELD || s === Surf.PARK || s === Surf.ALLOT;
    if (!okBiome) continue;
    // Strict road & building setback so calm wildlife never blocks traffic
    if (terrain.roadClearanceAt(x, z) < 5.5) continue;

    const r = hashNoise(i, 227, 3);
    let slice = 10; // roe deer default
    if (s === Surf.FOREST) {
      slice = r < 0.30 ? 10 : r < 0.50 ? 11 : r < 0.72 ? 12 : r < 0.86 ? 13 : 15;
    } else if (s === Surf.SCRUB) {
      slice = r < 0.35 ? 10 : r < 0.62 ? 12 : r < 0.82 ? 13 : 14;
    } else if (s === Surf.MEADOW || s === Surf.FIELD) {
      slice = r < 0.42 ? 10 : r < 0.76 ? 14 : 13;
    } else {
      // Park / allotment: squirrels & occasional hare
      slice = r < 0.72 ? 15 : 14;
    }

    // Realistic adult European dimensions (width m, height m)
    const dims: Record<number, [number, number, number]> = {
      10: [1.35, 1.05, 5.5], // roe deer
      11: [2.05, 1.65, 6.2], // red deer stag
      12: [1.55, 0.96, 4.8], // wild boar
      13: [0.95, 0.58, 5.0], // red fox
      14: [0.62, 0.44, 3.8], // brown hare
      15: [0.36, 0.32, 1.8], // red squirrel
    };
    const [bw, bh, roam] = dims[slice] || [1.2, 0.9, 4.0];
    const sc = 0.86 + hashNoise(i, 229, 4) * 0.28;
    const y = terrain.h(x, z) - 0.03;

    // Place gentle natural pairs/trios for roe deer & boar
    const herdSize = (slice === 10 || slice === 12) && hashNoise(i, 233, 5) > 0.62 ? 2 : 1;
    for (let h = 0; h < herdSize && mCount < maxMammals; h++) {
      const ox = h === 0 ? 0 : (hashNoise(i, 239 + h, 6) - 0.5) * 5.2;
      const oz = h === 0 ? 0 : (hashNoise(i, 241 + h, 7) - 0.5) * 5.2;
      if (h > 0 && terrain.roadClearanceAt(x + ox, z + oz) < 4.5) continue;
      const hSc = sc * (h === 0 ? 1 : 0.84 + hashNoise(i, 251, 8) * 0.14);
      mamH.push(x + ox, h === 0 ? y : terrain.h(x + ox, z + oz) - 0.03, z + oz, slice);
      mamS.push(bw * hSc, bh * hSc, roam * (0.65 + hashNoise(i, 257 + h, 9) * 0.55), 0.06 + hashNoise(i, 263 + h, 10) * 0.06);
      mamR.push(hashNoise(i, 269 + h, 11) * Math.PI * 2, hashNoise(i, 271 + h, 12), 0, 1);
      mCount++;
    }
  }

  // 4. Wrapped foreground insects orbiting camera seamlessly (butterflies, dragonflies, bumblebees)
  const insH: number[] = [];
  const insS: number[] = [];
  const insR: number[] = [];
  const wrapSize = 56;
  const targetInsects = Math.round(420 * scaleD);
  for (let i = 0; i < targetInsects; i++) {
    const r = hashNoise(i, 307, 1);
    // 6 peacock, 7 brimstone, 8 dragonfly, 9 bumblebee
    const slice = r < 0.30 ? 6 : r < 0.60 ? 7 : r < 0.80 ? 8 : 9;
    const sz = slice === 8 ? 0.16 : slice === 9 ? 0.095 : 0.135;
    const sc = 0.82 + hashNoise(i, 311, 2) * 0.44;
    insH.push(
      (hashNoise(i, 313, 3) - 0.5) * wrapSize,
      0.32 + hashNoise(i, 317, 4) * 1.45,
      (hashNoise(i, 331, 5) - 0.5) * wrapSize,
      slice,
    );
    insS.push(sz * sc, sz * 0.82 * sc, 1.4 + hashNoise(i, 337, 6) * 2.8, 0.55 + hashNoise(i, 347, 7) * 0.65);
    insR.push(hashNoise(i, 349, 8) * Math.PI * 2, hashNoise(i, 353, 9), 0.14 + hashNoise(i, 359, 10) * 0.24, 1);
  }

  const quadCentered = createBillboardQuad(false);
  const quadBottom = createBillboardQuad(true);

  const skyMat = makeFaunaMaterial(faunaAtlas, sharedUniforms, terrain, groundTex, heightTex, 0, 420);
  const birdMat = makeFaunaMaterial(faunaAtlas, sharedUniforms, terrain, groundTex, heightTex, 1, 175);
  const mamMat = makeFaunaMaterial(faunaAtlas, sharedUniforms, terrain, groundTex, heightTex, 2, 230);
  const insMat = makeFaunaMaterial(faunaAtlas, sharedUniforms, terrain, groundTex, heightTex, 3, 28, wrapSize);

  const skyIm = buildInstancedFaunaLayer(quadCentered, skyMat.mat, skyH, skyS, skyR);
  const birdIm = buildInstancedFaunaLayer(quadBottom, birdMat.mat, birdH, birdS, birdR);
  const mamIm = buildInstancedFaunaLayer(quadBottom, mamMat.mat, mamH, mamS, mamR);
  const insIm = buildInstancedFaunaLayer(quadCentered, insMat.mat, insH, insS, insR);

  quadCentered.dispose();
  quadBottom.dispose();

  group.add(skyIm, birdIm, mamIm, insIm);

  const baseCounts = {
    sky: skyIm.count,
    bird: birdIm.count,
    mam: mamIm.count,
    ins: insIm.count,
  };
  const allUniforms = [skyMat.u, birdMat.u, mamMat.u, insMat.u];
  const totalCount = baseCounts.sky + baseCounts.bird + baseCounts.mam + baseCounts.ins;

  return {
    group,
    count: totalCount,
    speciesCount: 16,
    update: (camPos) => {
      for (let i = 0; i < allUniforms.length; i++) {
        allUniforms[i].uCamPos.value.copy(camPos);
      }
    },
    setLight: (keyHex, keyInt, hemiSkyHex, hemiGndHex, night) => {
      const kScale = Math.max(0.25, Math.min(1.6, keyInt * 0.62));
      for (let i = 0; i < allUniforms.length; i++) {
        const u = allUniforms[i];
        u.uKeyCol.value.setHex(keyHex).multiplyScalar(kScale);
        u.uHemiSky.value.setHex(hemiSkyHex);
        u.uHemiGnd.value.setHex(hemiGndHex);
        u.uNight.value = night;
      }
      // Butterflies & daytime insects settle down quietly at night
      insIm.visible = night < 0.78;
    },
    setFog: (fogHex, fogDensity) => {
      for (let i = 0; i < allUniforms.length; i++) {
        allUniforms[i].uFogCol.value.setHex(fogHex);
        allUniforms[i].uFogDen.value = fogDensity;
      }
    },
    setDensity: (scale) => {
      const s = Math.max(0.3, Math.min(1.0, scale));
      skyIm.count = Math.max(24, Math.round(baseCounts.sky * s));
      birdIm.count = Math.max(24, Math.round(baseCounts.bird * s));
      mamIm.count = Math.max(36, Math.round(baseCounts.mam * s));
      insIm.count = Math.max(40, Math.round(baseCounts.ins * s));
    },
    dispose: () => {
      for (const m of [skyIm, birdIm, mamIm, insIm]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    },
  };
}
