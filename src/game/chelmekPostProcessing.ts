import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { LightingPreset, PostProcessingTier } from './chelmekTypes';

const CinematicGradingShader = {
  name: 'ChelmekCinematicGrading',
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uVignette: { value: 0.13 },
    uGrain: { value: 0.0055 },
    uChroma: { value: 0.00018 },
    uContrast: { value: 1.065 },
    uSaturation: { value: 1.02 },
    uVibrance: { value: 0.14 },
    uWarmTint: { value: new THREE.Vector3(1.008, 1.004, 0.988) },
    uSpeedFx: { value: 0.0 },
    uLowHp: { value: 0.0 },
    uSharpness: { value: 0.30 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVibrance;
    uniform vec3 uWarmTint;
    uniform float uSpeedFx;
    uniform float uLowHp;
    uniform float uSharpness;
    varying vec2 vUv;

    float filmHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      float dynChroma = uChroma + uSpeedFx * 0.00055;
      vec3 col;
      if (dynChroma > 0.00001) {
        vec2 shift = centered * (r2 * dynChroma * 4.0);
        float cr = texture2D(tDiffuse, clamp(vUv + shift, 0.001, 0.999)).r;
        float cg = texture2D(tDiffuse, vUv).g;
        float cb = texture2D(tDiffuse, clamp(vUv - shift, 0.001, 0.999)).b;
        col = vec3(cr, cg, cb);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Single-pass 5-tap LumaSharpen with overshoot clamp (crisps foliage, masonry & cars at zero extra render passes)
      if (uSharpness > 0.001) {
        vec2 texel = 1.0 / max(uResolution, vec2(320.0));
        vec3 nCol = texture2D(tDiffuse, clamp(vUv + vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 sCol = texture2D(tDiffuse, clamp(vUv - vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 eCol = texture2D(tDiffuse, clamp(vUv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 wCol = texture2D(tDiffuse, clamp(vUv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 blurAvg = 0.25 * (nCol + sCol + eCol + wCol);
        float cLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float bLum = dot(blurAvg, vec3(0.2126, 0.7152, 0.0722));
        float sharpDelta = clamp((cLum - bLum) * uSharpness, -0.055, 0.055);
        // Protect bright sky silhouettes & dark shadow floors from ringing
        float edgeAtten = smoothstep(0.04, 0.20, cLum) * (1.0 - smoothstep(0.84, 0.99, cLum));
        col = clamp(col + sharpDelta * edgeAtten, 0.0, 1.0);
      }

      // Refined natural AAA color grade: selective vibrance, crisp shadow-highlight separation & soft roll-off
      col *= uWarmTint;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Selective vibrance lifts muted tones (foliage, facades, sky, roads) while protecting skin & vivid reds
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float chroma = maxC - minC;
      float skinGuard = 1.0 - 0.45 * clamp((col.r - col.b) * 2.2, 0.0, 1.0) * smoothstep(0.18, 0.72, luma);
      float vibBoost = uVibrance * (1.0 - smoothstep(0.08, 0.58, chroma)) * skinGuard * (1.0 - uLowHp * 0.4);
      col = mix(vec3(luma), col, uSaturation * (1.0 - uLowHp * 0.22) + vibBoost);
      // Documentary-cinema split-tone: grounded neutral-slate shadows, earthy midtones, soft ivory cloud highs
      float shW = 1.0 - smoothstep(0.0, 0.42, luma);
      float hiW = smoothstep(0.62, 0.98, luma);
      float midW = clamp(1.0 - shW - hiW, 0.0, 1.0);
      col *= vec3(0.972, 0.988, 1.008) * shW + vec3(1.012, 1.004, 0.982) * midW + vec3(1.008, 1.004, 0.992) * hiW;
      // Subtle toe lift preserving deep contact AO shadows under vehicles, boulders & trunks
      col += vec3(0.0035, 0.004, 0.0045) * (1.0 - smoothstep(0.0, 0.30, luma));
      // Soft highlight shoulder so sunny clouds & white POLICJA hood never clip harsh white
      col = mix(col, col / (0.86 + col * 0.2), hiW * 0.44);
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, clamp(uContrast - 1.0, 0.0, 0.24) * 2.05);

      // Deep optical vignette + high-speed focus & crimson low-HP rim cue
      float edgeMask = smoothstep(0.14, 0.84, r2 * 1.52);
      float vig = 1.0 - edgeMask * (uVignette + uSpeedFx * 0.14);
      col *= vig;
      if (uLowHp > 0.001) {
        float pulse = 0.78 + 0.22 * sin(uTime * 4.5);
        col = mix(col, vec3(0.46, 0.04, 0.04), edgeMask * uLowHp * 0.48 * pulse);
      }

      // Fine high-frequency organic grain (clamped so darks stay clean)
      if (uGrain > 0.0001) {
        float g = (filmHash(gl_FragCoord.xy + fract(uTime * 17.3) * 193.0) - 0.5) * uGrain;
        col += g * (0.45 + 0.55 * (1.0 - luma));
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface ChelmekPostConfig {
  tier: PostProcessingTier;
  aoEnabled: boolean;
  smaaEnabled: boolean;
  supportsHalfFloat?: boolean;
  width: number;
  height: number;
}

export class ChelmekPostPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private smaaPass: SMAAPass | null = null;
  private outputPass: OutputPass;
  private gradingPass: ShaderPass;
  private gtaoBypassObjects: THREE.Object3D[] = [];
  private gtaoSavedVisible: boolean[] = [];
  private activeTier: PostProcessingTier = 'off';
  private aoActive = false;
  private smaaActive = false;
  private supportsHalfFloat: boolean;
  private pipelineBroken = false;
  private width: number;
  private height: number;
  private bloomMaxLumaUniform: { value: number } | null = null;
  private lastPreset: LightingPreset | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    config: ChelmekPostConfig,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.supportsHalfFloat = config.supportsHalfFloat !== false;
    this.width = Math.max(2, Math.round(config.width));
    this.height = Math.max(2, Math.round(config.height));

    const rt = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: this.supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(this.width, this.height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.outputPass = new OutputPass();
    this.gradingPass = new ShaderPass(CinematicGradingShader);

    // Pass order: Render -> GTAO (0.65x HDR) -> Bloom (0.5x HDR) -> OutputPass (tone-map + sRGB) -> SMAA (sRGB) -> Grading
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.gradingPass);

    this.refreshGtaoBypassList();
    this.configure(config.tier, config.aoEnabled, config.smaaEnabled);
  }

  /** Cache non-mesh & custom-wrapped objects once so GTAOPass never runs scene.traverse per frame. */
  refreshGtaoBypassList(): void {
    this.gtaoBypassObjects.length = 0;
    this.scene.traverse((obj) => {
      const anyObj = obj as THREE.Object3D & { isPoints?: boolean; isLine?: boolean; isLine2?: boolean };
      if (anyObj.isPoints || anyObj.isLine || anyObj.isLine2 || obj.userData.gtaoIgnore === true) {
        this.gtaoBypassObjects.push(obj);
      }
    });
  }

  private ensureGtaoPass(): GTAOPass {
    if (this.gtaoPass) return this.gtaoPass;
    const gw = Math.max(2, Math.round(this.width * 0.65));
    const gh = Math.max(2, Math.round(this.height * 0.65));
    const gtao = new GTAOPass(this.scene, this.camera, gw, gh);
    gtao.updateGtaoMaterial({
      radius: 0.86,
      distanceExponent: 1.2,
      thickness: 1.25,
      distanceFallOff: 1.0,
      scale: 1.0,
      samples: 8,
    });
    gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 8,
    });
    gtao.blendIntensity = 0.44;
    gtao.output = GTAOPass.OUTPUT.Default;

    // Eliminate per-frame scene.traverse inside GTAOPass and exclude vertex-wrapped grass/clouds
    const internal = gtao as unknown as {
      _overrideVisibility: () => void;
      _restoreVisibility: () => void;
    };
    internal._overrideVisibility = () => {
      this.gtaoSavedVisible.length = this.gtaoBypassObjects.length;
      for (let i = 0; i < this.gtaoBypassObjects.length; i++) {
        const obj = this.gtaoBypassObjects[i];
        this.gtaoSavedVisible[i] = obj.visible;
        obj.visible = false;
      }
    };
    internal._restoreVisibility = () => {
      for (let i = 0; i < this.gtaoBypassObjects.length; i++) {
        this.gtaoBypassObjects[i].visible = this.gtaoSavedVisible[i];
      }
    };

    // Insert right after RenderPass (index 1)
    this.composer.insertPass(gtao, 1);
    gtao.setSize(gw, gh);
    this.gtaoPass = gtao;
    return gtao;
  }

  private ensureBloomPass(): UnrealBloomPass {
    if (this.bloomPass) return this.bloomPass;
    const bw = Math.max(2, Math.round(this.width * 0.5));
    const bh = Math.max(2, Math.round(this.height * 0.5));
    const bloom = new UnrealBloomPass(new THREE.Vector2(bw, bh), 0.04, 0.2, 2.9);

    // Patch high-pass filter directly (0 extra passes) to extract only excess HDR energy
    // with a smooth firefly cap so sun reflections on chrome/glass/water never flood the screen
    const maxLumaUniform = { value: 1.35 };
    const hpMat = bloom.materialHighPassFilter;
    hpMat.uniforms.uBloomMaxLuma = maxLumaUniform;
    if (hpMat.uniforms.smoothWidth) {
      hpMat.uniforms.smoothWidth.value = 0.28;
    }
    hpMat.fragmentShader = hpMat.fragmentShader
      .replace(
        'uniform float smoothWidth;',
        `uniform float smoothWidth;
uniform float uBloomMaxLuma;`,
      )
      .replace(
        'gl_FragColor = mix( outputColor, texel, alpha );',
        `float excessLuma = max( 0.0, v - luminosityThreshold );
float maxCap = max( uBloomMaxLuma, 0.25 );
float cappedLuma = excessLuma / ( 1.0 + excessLuma / maxCap );
vec3 safeRgb = v > 0.0001 ? texel.rgb * ( cappedLuma / v ) : vec3( 0.0 );
gl_FragColor = vec4( safeRgb * alpha, alpha );`,
      );
    hpMat.needsUpdate = true;
    this.bloomMaxLumaUniform = maxLumaUniform;

    const idx = this.gtaoPass ? 2 : 1;
    this.composer.insertPass(bloom, idx);
    bloom.setSize(bw, bh);
    this.bloomPass = bloom;
    return bloom;
  }

  private ensureSmaaPass(): SMAAPass {
    if (this.smaaPass) return this.smaaPass;
    const smaa = new SMAAPass();
    // Place SMAA AFTER OutputPass so edge detection runs in perceptual sRGB LDR space
    const outIdx = this.composer.passes.indexOf(this.outputPass);
    this.composer.insertPass(smaa, Math.max(1, outIdx + 1));
    smaa.setSize(this.width, this.height);
    this.smaaPass = smaa;
    return smaa;
  }

  configure(tier: PostProcessingTier, aoEnabled: boolean, smaaEnabled: boolean): void {
    if (this.pipelineBroken || tier === 'off') {
      this.activeTier = 'off';
      this.aoActive = false;
      this.smaaActive = false;
      if (this.gtaoPass) this.gtaoPass.enabled = false;
      if (this.bloomPass) this.bloomPass.enabled = false;
      if (this.smaaPass) this.smaaPass.enabled = false;
      this.outputPass.enabled = false;
      this.gradingPass.enabled = false;
      return;
    }

    this.activeTier = tier;
    this.aoActive = tier === 'full' && aoEnabled && this.supportsHalfFloat;
    this.smaaActive = smaaEnabled;

    if (this.aoActive) {
      try {
        const g = this.ensureGtaoPass();
        g.enabled = true;
      } catch {
        this.aoActive = false;
        if (this.gtaoPass) this.gtaoPass.enabled = false;
      }
    } else if (this.gtaoPass) {
      this.gtaoPass.enabled = false;
    }

    if (tier === 'full') {
      try {
        const b = this.ensureBloomPass();
        b.enabled = true;
      } catch {
        if (this.bloomPass) this.bloomPass.enabled = false;
      }
    } else if (this.bloomPass) {
      this.bloomPass.enabled = false;
    }

    if (this.smaaActive) {
      try {
        const s = this.ensureSmaaPass();
        s.enabled = true;
      } catch {
        this.smaaActive = false;
        if (this.smaaPass) this.smaaPass.enabled = false;
      }
    } else if (this.smaaPass) {
      this.smaaPass.enabled = false;
    }

    this.outputPass.enabled = true;
    this.gradingPass.enabled = true;

    const gu = this.gradingPass.uniforms;
    if (tier === 'light') {
      gu.uVignette.value = 0.11;
      gu.uGrain.value = 0.003;
      gu.uChroma.value = 0.0;
      gu.uContrast.value = 1.055;
      gu.uSaturation.value = 1.01;
      gu.uVibrance.value = 0.12;
      gu.uSharpness.value = 0.22;
    } else {
      gu.uVignette.value = 0.135;
      gu.uGrain.value = 0.0055;
      gu.uChroma.value = 0.00014;
      gu.uContrast.value = 1.065;
      gu.uSaturation.value = 1.02;
      gu.uVibrance.value = 0.14;
      gu.uSharpness.value = 0.34;
    }
    if (this.lastPreset) {
      this.setLightingPreset(this.lastPreset);
    }
  }

  setAoEnabled(enabled: boolean): void {
    this.configure(this.activeTier, enabled, this.smaaActive);
  }

  isAoEnabled(): boolean {
    return this.aoActive;
  }

  getTier(): PostProcessingTier {
    return this.activeTier;
  }

  setLightingPreset(preset: LightingPreset): void {
    this.lastPreset = preset;
    const gu = this.gradingPass.uniforms;
    if (preset.night >= 0.85) {
      // Ciepła noc: readable deep-indigo evening with warm glowing streetlamps & clean reflections
      if (this.bloomPass) {
        this.bloomPass.strength = 0.28;
        this.bloomPass.radius = 0.42;
        this.bloomPass.threshold = 1.02;
      }
      if (this.bloomMaxLumaUniform) this.bloomMaxLumaUniform.value = 3.2;
      gu.uWarmTint.value.set(0.955, 0.985, 1.045);
      gu.uVignette.value = this.activeTier === 'full' ? 0.17 : 0.13;
      gu.uContrast.value = this.activeTier === 'full' ? 1.075 : 1.055;
      gu.uSaturation.value = this.activeTier === 'full' ? 1.04 : 1.01;
      gu.uVibrance.value = this.activeTier === 'full' ? 0.16 : 0.13;
    } else if (preset.night >= 0.42) {
      // Złota godzina: iconic documentary overcast-golden Polish afternoon (matches reference frame)
      if (this.bloomPass) {
        this.bloomPass.strength = 0.06;
        this.bloomPass.radius = 0.24;
        this.bloomPass.threshold = 2.35;
      }
      if (this.bloomMaxLumaUniform) this.bloomMaxLumaUniform.value = 1.45;
      gu.uWarmTint.value.set(1.022, 1.004, 0.974);
      gu.uVignette.value = this.activeTier === 'full' ? 0.145 : 0.115;
      gu.uContrast.value = this.activeTier === 'full' ? 1.068 : 1.055;
      gu.uSaturation.value = this.activeTier === 'full' ? 1.03 : 1.0;
      gu.uVibrance.value = this.activeTier === 'full' ? 0.15 : 0.12;
    } else if (preset.night >= 0.15) {
      // Letnie chmury: cool moody overcast Polish afternoon, glare-free visibility
      if (this.bloomPass) {
        this.bloomPass.strength = 0.035;
        this.bloomPass.radius = 0.2;
        this.bloomPass.threshold = 2.8;
      }
      if (this.bloomMaxLumaUniform) this.bloomMaxLumaUniform.value = 1.3;
      gu.uWarmTint.value.set(0.992, 1.004, 1.014);
      gu.uVignette.value = this.activeTier === 'full' ? 0.14 : 0.11;
      gu.uContrast.value = this.activeTier === 'full' ? 1.062 : 1.05;
      gu.uSaturation.value = this.activeTier === 'full' ? 0.98 : 0.96;
      gu.uVibrance.value = this.activeTier === 'full' ? 0.12 : 0.1;
    } else {
      // Słoneczny dzień: documentary soft-cloud natural Polish daylight with zero blinding bloom
      if (this.bloomPass) {
        this.bloomPass.strength = 0.038;
        this.bloomPass.radius = 0.2;
        this.bloomPass.threshold = 2.9;
      }
      if (this.bloomMaxLumaUniform) this.bloomMaxLumaUniform.value = 1.3;
      gu.uWarmTint.value.set(1.008, 1.004, 0.988);
      gu.uVignette.value = this.activeTier === 'full' ? 0.13 : 0.105;
      gu.uContrast.value = this.activeTier === 'full' ? 1.065 : 1.052;
      gu.uSaturation.value = this.activeTier === 'full' ? 1.03 : 1.0;
      gu.uVibrance.value = this.activeTier === 'full' ? 0.15 : 0.12;
    }
  }

  setDynamicFeedback(speedFx: number, lowHp: number): void {
    const gu = this.gradingPass.uniforms;
    gu.uSpeedFx.value = Math.max(0, Math.min(1, speedFx));
    gu.uLowHp.value = Math.max(0, Math.min(1, lowHp));
  }

  setSize(drawW: number, drawH: number): void {
    const w = Math.max(2, Math.round(drawW));
    const h = Math.max(2, Math.round(drawH));
    this.width = w;
    this.height = h;
    this.composer.setSize(w, h);
    // Keep Bloom at 0.5x and GTAO at 0.65x resolution after composer.setSize broadcasts full size
    if (this.gtaoPass) {
      this.gtaoPass.setSize(Math.max(2, Math.round(w * 0.65)), Math.max(2, Math.round(h * 0.65)));
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(2, Math.round(w * 0.5)), Math.max(2, Math.round(h * 0.5)));
    }
    this.gradingPass.uniforms.uResolution.value.set(w, h);
  }

  render(timeSec: number): void {
    if (this.pipelineBroken || this.activeTier === 'off') {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.gradingPass.uniforms.uTime.value = timeSec;
    try {
      this.composer.render();
    } catch {
      this.pipelineBroken = true;
      this.configure('off', false, false);
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    if (this.gtaoPass) {
      this.gtaoPass.gtaoMaterial.dispose();
      this.gtaoPass.blendMaterial.dispose();
      this.gtaoPass.dispose();
      this.gtaoPass = null;
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.smaaPass) {
      this.smaaPass.dispose();
      this.smaaPass = null;
    }
    this.outputPass.dispose();
    this.gradingPass.dispose();
    this.composer.dispose();
  }
}
