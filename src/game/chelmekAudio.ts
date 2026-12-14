import type { WeaponId } from './chelmekTypes';

export interface AmbientZones {
  water: number; // 0..1 proximity to rivers/ponds/water bodies
  stream: number; // 0..1 proximity to flowing streams/shorelines
  forest: number; // 0..1 tree canopy & park density
  meadow: number; // 0..1 open grass/meadow/wetland density
  wind: number; // 0..1 altitude, exposure, and movement breeze
  night: number; // 0..1 (0 = day, ~0.35 = dusk, 1 = night)
  birdActivity: number; // 0..1 higher at morning / golden hour
  speed: number; // m/s vehicle or walking speed
  inCar: boolean;
}

function createNoiseBuffers(ctx: AudioContext): { pink: AudioBuffer; brown: AudioBuffer } {
  const duration = 4;
  const len = Math.floor(ctx.sampleRate * duration);
  const fadeSamples = Math.floor(ctx.sampleRate * 0.1);
  const pink = ctx.createBuffer(2, len, ctx.sampleRate);
  const brown = ctx.createBuffer(2, len, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const pData = pink.getChannelData(ch);
    const bData = brown.getChannelData(ch);

    // Paul Kellet pink noise filter + leaky integrator brown noise
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastOut = 0;

    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;

      lastOut = (lastOut + 0.02 * white) / 1.02;
      bData[i] = lastOut * 2.2;
    }

    // Seamless crossfade loop ends so buffer loops without clicks
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const wA = Math.sin(t * Math.PI * 0.5);
      const wB = Math.cos(t * Math.PI * 0.5);
      const tailIdx = len - fadeSamples + i;
      const pStart = pData[i];
      const pEnd = pData[tailIdx];
      pData[i] = pStart * wA + pEnd * wB;
      pData[tailIdx] = pEnd * wA + pStart * wB;

      const bStart = bData[i];
      const bEnd = bData[tailIdx];
      bData[i] = bStart * wA + bEnd * wB;
      bData[tailIdx] = bEnd * wA + bStart * wB;
    }
  }

  return { pink, brown };
}

export class ChelmekAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private foliageGain: GainNode | null = null;
  private foliageFilter: BiquadFilterNode | null = null;
  private waterBodyGain: GainNode | null = null;
  private waterBodyFilter: BiquadFilterNode | null = null;
  private streamGain: GainNode | null = null;
  private streamFilter: BiquadFilterNode | null = null;
  private wildlifeBus: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenSubOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainIntensity = 0;
  private heliRotorGain: GainNode | null = null;
  private heliRotorFilter: BiquadFilterNode | null = null;
  private heliRotorLfo: OscillatorNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliTurbineGain: GainNode | null = null;

  private sources: AudioScheduledSourceNode[] = [];
  private disposed = false;
  private started = false;
  private muted = false;
  private pausedAudio = false;
  private birdTimer = 1.4;
  private cricketTimer = 0.8;

  private onVisibilityChange = () => {
    if (!this.ctx || !this.masterGain || !this.started) return;
    const now = this.ctx.currentTime;
    if (document.hidden || this.muted || this.pausedAudio) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.setTargetAtTime(0.85, now, 0.4);
    }
  };

  constructor(initialMuted = false) {
    this.muted = initialMuted;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.releaseContext();
      return;
    }
    if (!this.disposed && this.started && !this.pausedAudio && !document.hidden) {
      this.start();
    }
  }

  setPaused(paused: boolean): void {
    this.pausedAudio = paused;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (paused || this.muted || document.hidden) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.started) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.setTargetAtTime(0.85, now, 0.35);
    }
  }

  releaseContext(): void {
    for (const s of this.sources) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    this.sources = [];
    this.noiseBufferCache = null;
    this.masterGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.foliageGain = null;
    this.foliageFilter = null;
    this.waterBodyGain = null;
    this.waterBodyFilter = null;
    this.streamGain = null;
    this.streamFilter = null;
    this.wildlifeBus = null;
    this.sirenOsc = null;
    this.sirenSubOsc = null;
    this.sirenGain = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.heliRotorGain = null;
    this.heliRotorFilter = null;
    this.heliRotorLfo = null;
    this.heliTurbineOsc = null;
    this.heliTurbineGain = null;
    if (this.ctx) {
      const prev = this.ctx;
      this.ctx = null;
      void prev.close().catch(() => {});
    }
  }

  start(): void {
    if (this.disposed) return;
    this.started = true;
    if (this.muted || this.pausedAudio) return;
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended' && !document.hidden) {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && this.masterGain && !document.hidden) {
      this.masterGain.gain.setTargetAtTime(0.85, this.ctx.currentTime, 0.8);
    }
  }

  unlock(): void {
    if (this.disposed || !this.started || this.muted || this.pausedAudio) return;
    if (!this.ctx) {
      this.start();
      return;
    }
    if (this.ctx.state === 'suspended' && !document.hidden) {
      void this.ctx.resume().catch(() => {});
    }
  }

  private isAudible(): boolean {
    return (
      !this.disposed &&
      this.started &&
      !this.muted &&
      !this.pausedAudio &&
      !document.hidden &&
      Boolean(this.ctx && this.masterGain) &&
      this.ctx!.state !== 'suspended'
    );
  }

  private ensureContext(): void {
    if (this.ctx || this.disposed) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const { pink, brown } = createNoiseBuffers(ctx);

      const startLoop = (buffer: AudioBuffer, dest: AudioNode, offset: number) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(dest);
        src.start(0, offset);
        this.sources.push(src);
      };

      const startLfo = (freq: number, depth: number, target: AudioParam) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.value = depth;
        osc.connect(g);
        g.connect(target);
        osc.start();
        this.sources.push(osc);
      };

      // 1. Atmospheric wind pressure (brown noise -> lowpass + slow gust LFO)
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 220;
      windFilter.Q.value = 0.7;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.04;
      windFilter.connect(windGain);
      windGain.connect(master);
      startLoop(brown, windFilter, 0);
      startLfo(0.11, 85, windFilter.frequency);
      this.windFilter = windFilter;
      this.windGain = windGain;

      // 2. Tree foliage rustle (pink noise -> bandpass + tamed highshelf + gust LFO)
      const foliageFilter = ctx.createBiquadFilter();
      foliageFilter.type = 'bandpass';
      foliageFilter.frequency.value = 1250;
      foliageFilter.Q.value = 0.85;
      const foliageTame = ctx.createBiquadFilter();
      foliageTame.type = 'highshelf';
      foliageTame.frequency.value = 4200;
      foliageTame.gain.value = -5;
      const foliageGain = ctx.createGain();
      foliageGain.gain.value = 0.02;
      foliageFilter.connect(foliageTame);
      foliageTame.connect(foliageGain);
      foliageGain.connect(master);
      startLoop(pink, foliageFilter, 0.7);
      startLfo(0.17, 320, foliageFilter.frequency);
      this.foliageFilter = foliageFilter;
      this.foliageGain = foliageGain;

      // 3. River & lake water body (brown noise -> warm lowpass + lapping wave LFO)
      const waterBodyFilter = ctx.createBiquadFilter();
      waterBodyFilter.type = 'lowpass';
      waterBodyFilter.frequency.value = 420;
      waterBodyFilter.Q.value = 0.65;
      const waterWaveGain = ctx.createGain();
      waterWaveGain.gain.value = 0.85;
      const waterBodyGain = ctx.createGain();
      waterBodyGain.gain.value = 0;
      waterBodyFilter.connect(waterWaveGain);
      waterWaveGain.connect(waterBodyGain);
      waterBodyGain.connect(master);
      startLoop(brown, waterBodyFilter, 1.9);
      startLfo(0.22, 0.16, waterWaveGain.gain);
      this.waterBodyFilter = waterBodyFilter;
      this.waterBodyGain = waterBodyGain;

      // 4. Stream / shoreline sparkle (pink noise -> bandpass + damped highshelf)
      const streamFilter = ctx.createBiquadFilter();
      streamFilter.type = 'bandpass';
      streamFilter.frequency.value = 1550;
      streamFilter.Q.value = 0.78;
      const streamTame = ctx.createBiquadFilter();
      streamTame.type = 'highshelf';
      streamTame.frequency.value = 4600;
      streamTame.gain.value = -6;
      const streamGain = ctx.createGain();
      streamGain.gain.value = 0;
      streamFilter.connect(streamTame);
      streamTame.connect(streamGain);
      streamGain.connect(master);
      startLoop(pink, streamFilter, 2.4);
      startLfo(0.31, 240, streamFilter.frequency);
      this.streamFilter = streamFilter;
      this.streamGain = streamGain;

      // 5. Wildlife bus (birds + crickets with gentle highpass/lowpass warmth)
      const wildlifeBus = ctx.createGain();
      wildlifeBus.gain.value = 0.9;
      wildlifeBus.connect(master);
      this.wildlifeBus = wildlifeBus;

      // 6. Police two-tone / wail siren bus (silent until Wanted >= 1 & unit within 165m)
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 1850;
      sirenFilter.Q.value = 1.1;
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenFilter.connect(sirenGain);
      sirenGain.connect(master);

      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'sawtooth';
      sirenOsc.frequency.value = 740;
      const sirenOscGain = ctx.createGain();
      sirenOscGain.gain.value = 0.55;
      sirenOsc.connect(sirenOscGain);
      sirenOscGain.connect(sirenFilter);
      sirenOsc.start();
      this.sources.push(sirenOsc);

      const sirenSubOsc = ctx.createOscillator();
      sirenSubOsc.type = 'triangle';
      sirenSubOsc.frequency.value = 985;
      const sirenSubGain = ctx.createGain();
      sirenSubGain.gain.value = 0.45;
      sirenSubOsc.connect(sirenSubGain);
      sirenSubGain.connect(sirenFilter);
      sirenSubOsc.start();
      this.sources.push(sirenSubOsc);

      this.sirenOsc = sirenOsc;
      this.sirenSubOsc = sirenSubOsc;
      this.sirenGain = sirenGain;

      // 7. Soft noir rain bed (pink noise -> warm bandpass + gentle highshelf)
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.52;
      const rainShelf = ctx.createBiquadFilter();
      rainShelf.type = 'highshelf';
      rainShelf.frequency.value = 5200;
      rainShelf.gain.value = -7;
      const rainGain = ctx.createGain();
      rainGain.gain.value = this.rainIntensity * 0.14;
      rainFilter.connect(rainShelf);
      rainShelf.connect(rainGain);
      rainGain.connect(master);
      startLoop(pink, rainFilter, 1.35);
      this.rainFilter = rainFilter;
      this.rainGain = rainGain;

      // 8. AH-1Z Super Cobra 4-blade rotor slap + twin T700 turbine whine (silent unless rotor active)
      const heliRotorFilter = ctx.createBiquadFilter();
      heliRotorFilter.type = 'lowpass';
      heliRotorFilter.frequency.value = 145;
      heliRotorFilter.Q.value = 1.6;
      const heliChopGain = ctx.createGain();
      heliChopGain.gain.value = 0.55;
      const heliRotorGain = ctx.createGain();
      heliRotorGain.gain.value = 0;
      heliRotorFilter.connect(heliChopGain);
      heliChopGain.connect(heliRotorGain);
      heliRotorGain.connect(master);
      startLoop(brown, heliRotorFilter, 0.85);

      const heliRotorLfo = ctx.createOscillator();
      heliRotorLfo.type = 'triangle';
      heliRotorLfo.frequency.value = 14;
      const heliLfoDepth = ctx.createGain();
      heliLfoDepth.gain.value = 0.44;
      heliRotorLfo.connect(heliLfoDepth);
      heliLfoDepth.connect(heliChopGain.gain);
      heliRotorLfo.start();
      this.sources.push(heliRotorLfo);

      const heliTurbineOsc = ctx.createOscillator();
      heliTurbineOsc.type = 'sawtooth';
      heliTurbineOsc.frequency.value = 380;
      const heliTurbineFilter = ctx.createBiquadFilter();
      heliTurbineFilter.type = 'bandpass';
      heliTurbineFilter.frequency.value = 720;
      heliTurbineFilter.Q.value = 1.4;
      const heliTurbineGain = ctx.createGain();
      heliTurbineGain.gain.value = 0;
      heliTurbineOsc.connect(heliTurbineFilter);
      heliTurbineFilter.connect(heliTurbineGain);
      heliTurbineGain.connect(master);
      heliTurbineOsc.start();
      this.sources.push(heliTurbineOsc);

      this.heliRotorFilter = heliRotorFilter;
      this.heliRotorGain = heliRotorGain;
      this.heliRotorLfo = heliRotorLfo;
      this.heliTurbineOsc = heliTurbineOsc;
      this.heliTurbineGain = heliTurbineGain;
    } catch {
      this.ctx = null;
    }
  }

  update(dt: number, zones: AmbientZones): void {
    if (!this.isAudible() || !this.ctx) return;

    const now = this.ctx.currentTime;
    const cabinDamp = zones.inCar ? 0.56 : 1;
    const speedFactor = Math.min(1, zones.speed / 24);
    const windMix = Math.min(1.35, zones.wind + speedFactor * (zones.inCar ? 0.35 : 0.45));

    // Wind & leaves rustling in trees
    if (this.windGain && this.windFilter) {
      const targetWind = (0.045 + 0.16 * windMix) * (zones.inCar ? 0.72 : 1);
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.45);
      this.windFilter.frequency.setTargetAtTime(175 + 240 * Math.min(1, windMix), now, 0.5);
    }
    if (this.foliageGain && this.foliageFilter) {
      const treePresence = 0.15 + 0.85 * zones.forest;
      const targetLeaves = (0.012 + 0.125 * treePresence * (0.35 + 0.65 * zones.wind)) * cabinDamp;
      this.foliageGain.gain.setTargetAtTime(targetLeaves, now, 0.45);
      this.foliageFilter.frequency.setTargetAtTime(1020 + 620 * Math.min(1, zones.wind), now, 0.5);
    }

    // Water bodies & flowing streams
    if (this.waterBodyGain && this.waterBodyFilter) {
      const targetWater = 0.24 * zones.water * cabinDamp;
      this.waterBodyGain.gain.setTargetAtTime(targetWater, now, 0.45);
      this.waterBodyFilter.frequency.setTargetAtTime(340 + 280 * zones.water, now, 0.45);
    }
    if (this.streamGain && this.streamFilter) {
      const targetStream = 0.11 * zones.stream * cabinDamp;
      this.streamGain.gain.setTargetAtTime(targetStream, now, 0.45);
      this.streamFilter.frequency.setTargetAtTime(1350 + 480 * zones.stream, now, 0.45);
    }
    if (this.rainGain && this.rainFilter) {
      const targetRain = this.rainIntensity * 0.15 * (zones.inCar ? 0.52 : 1);
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.35);
      this.rainFilter.frequency.setTargetAtTime(zones.inCar ? 920 : 1750 + this.rainIntensity * 520, now, 0.35);
    }

    // Procedural daytime birds
    const dayFactor = Math.max(0, 1 - zones.night * 1.25);
    const birdDensity = Math.min(1, 0.18 + 0.72 * zones.forest + 0.42 * zones.meadow + 0.25 * zones.water);
    if (dayFactor > 0.1 && zones.birdActivity > 0.1) {
      this.birdTimer -= dt * (0.55 + 0.85 * birdDensity * zones.birdActivity);
      if (this.birdTimer <= 0) {
        this.triggerBirdCall(dayFactor * zones.birdActivity * (0.45 + 0.55 * birdDensity) * cabinDamp);
        this.birdTimer = 1.6 + Math.random() * 3.2;
      }
    }

    // Procedural dusk & night crickets
    const cricketActivity = Math.max(0, (zones.night - 0.15) / 0.85);
    const cricketHabitat = Math.min(1, 0.25 + 0.75 * Math.max(zones.meadow, zones.forest * 0.85));
    if (cricketActivity > 0.05) {
      this.cricketTimer -= dt * (0.65 + 0.9 * cricketActivity * cricketHabitat);
      if (this.cricketTimer <= 0) {
        this.triggerCricketBurst(cricketActivity * cricketHabitat * cabinDamp);
        this.cricketTimer = 0.55 + Math.random() * 1.35;
      }
    }
  }

  private triggerBirdCall(intensity: number): void {
    const ctx = this.ctx;
    const bus = this.wildlifeBus;
    if (!ctx || !bus || intensity <= 0.03) return;

    const now = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() * 2 - 1) * 0.72;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3900;
    pan.connect(lp);
    lp.connect(bus);

    const style = Math.floor(Math.random() * 3);
    const notes = style === 0 ? 2 : style === 1 ? 3 + Math.floor(Math.random() * 2) : 2;
    const baseFreq = style === 2 ? 1650 + Math.random() * 450 : 2250 + Math.random() * 1150;
    const vol = (0.018 + Math.random() * 0.018) * Math.min(1, intensity);

    let t = now + 0.02;
    for (let i = 0; i < notes; i++) {
      const dur = style === 2 ? 0.14 + Math.random() * 0.07 : 0.065 + Math.random() * 0.045;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const harmGain = ctx.createGain();
      const env = ctx.createGain();

      const f0 = baseFreq * (style === 1 ? 1 + (notes - i) * 0.07 : 1 + (Math.random() - 0.5) * 0.14);
      const f1 = style === 0 ? f0 * (1.14 + Math.random() * 0.14) : f0 * (0.86 + Math.random() * 0.12);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(400, f1), t + dur);

      harm.type = 'sine';
      harm.frequency.setValueAtTime(f0 * 2, t);
      harm.frequency.exponentialRampToValueAtTime(Math.max(800, f1 * 2), t + dur);
      harmGain.gain.value = 0.16;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(env);
      harm.connect(harmGain);
      harmGain.connect(env);
      env.connect(pan);

      osc.start(t);
      harm.start(t);
      osc.stop(t + dur + 0.015);
      harm.stop(t + dur + 0.015);

      t += dur + 0.055 + Math.random() * 0.06;
    }

    const totalMs = Math.ceil((t - now + 0.15) * 1000);
    window.setTimeout(() => {
      try {
        pan.disconnect();
        lp.disconnect();
      } catch {
        // ignore already closed
      }
    }, totalMs);
  }

  private triggerCricketBurst(intensity: number): void {
    const ctx = this.ctx;
    const bus = this.wildlifeBus;
    if (!ctx || !bus || intensity <= 0.03) return;

    const now = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() * 2 - 1) * 0.8;
    pan.connect(bus);

    const carrier = 3950 + Math.random() * 650;
    const pulses = 3 + Math.floor(Math.random() * 2);
    const vol = (0.01 + Math.random() * 0.009) * Math.min(1, intensity);

    let t = now + 0.02;
    for (let i = 0; i < pulses; i++) {
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.value = carrier;
      mod.type = 'sine';
      mod.frequency.value = 46;
      modGain.gain.value = 110;

      mod.connect(modGain);
      modGain.connect(osc.frequency);

      const dur = 0.026;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(env);
      env.connect(pan);

      osc.start(t);
      mod.start(t);
      osc.stop(t + dur + 0.01);
      mod.stop(t + dur + 0.01);

      t += 0.052;
    }

    const totalMs = Math.ceil((t - now + 0.15) * 1000);
    window.setTimeout(() => {
      try {
        pan.disconnect();
      } catch {
        // ignore already closed
      }
    }, totalMs);
  }

  private noiseBufferCache: AudioBuffer | null = null;

  private getBurstNoise(ctx: AudioContext): AudioBuffer {
    if (this.noiseBufferCache) return this.noiseBufferCache;
    const len = Math.floor(ctx.sampleRate * 0.8);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBufferCache = buf;
    return buf;
  }

  setListener(
    px: number,
    py: number,
    pz: number,
    fx: number,
    fy: number,
    fz: number,
    ux = 0,
    uy = 1,
    uz = 0,
  ): void {
    const ctx = this.ctx;
    if (this.disposed || !ctx || document.hidden || ctx.state === 'suspended') return;
    const l = ctx.listener;
    const t = ctx.currentTime;
    if ('positionX' in l && l.positionX) {
      l.positionX.setValueAtTime(px, t);
      l.positionY.setValueAtTime(py, t);
      l.positionZ.setValueAtTime(pz, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(fy, t);
      l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(ux, t);
      l.upY.setValueAtTime(uy, t);
      l.upZ.setValueAtTime(uz, t);
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  private createSpatialOut(
    ctx: AudioContext,
    master: GainNode,
    wx?: number,
    wy?: number,
    wz?: number,
    maxDistance = 160,
    cleanupMs = 800,
  ): AudioNode {
    if (wx === undefined || wy === undefined || wz === undefined) return master;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1.1;
    const t = ctx.currentTime;
    if ('positionX' in panner && panner.positionX) {
      panner.positionX.setValueAtTime(wx, t);
      panner.positionY.setValueAtTime(wy, t);
      panner.positionZ.setValueAtTime(wz, t);
    } else {
      panner.setPosition(wx, wy, wz);
    }
    panner.connect(master);
    window.setTimeout(() => {
      try {
        panner.disconnect();
      } catch {
        // ignore
      }
    }, cleanupMs);
    return panner;
  }

  playShot(weaponId: WeaponId, wx?: number, wy?: number, wz?: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const out = this.createSpatialOut(ctx, master, wx, wy, wz, weaponId === 8 ? 45 : 180, 500);

    if (weaponId === 8) {
      // HK MP7A2 Suppressed: subsonic thwip + bolt action click
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.04);
      oscGain.gain.setValueAtTime(0.12, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      osc.connect(oscGain);
      oscGain.connect(out);
      osc.start(t);
      osc.stop(t + 0.05);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getBurstNoise(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1450, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.11, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(out);
      noise.start(t);
      noise.stop(t + 0.06);
      return;
    }

    if (weaponId === 9) {
      // RGP-40 Grenade launcher: hollow pneumatic tube thump
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      oscGain.gain.setValueAtTime(0.38, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
      osc.connect(oscGain);
      oscGain.connect(out);
      osc.start(t);
      osc.stop(t + 0.22);

      const noise = ctx.createBufferSource();
      noise.buffer = this.getBurstNoise(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.26, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(out);
      noise.start(t);
      noise.stop(t + 0.17);
      return;
    }

    // Calibrated firearm synthesis across pistols, SMGs, rifles, shotgun & .338
    const isHeavySniper = weaponId === 6;
    const isShotgun = weaponId === 4;
    const isDmrOrLmg = weaponId === 5 || weaponId === 7;
    const isRifle = weaponId === 2 || weaponId === 3;

    const fStart = isHeavySniper ? 140 : isShotgun ? 130 : isDmrOrLmg ? 165 : isRifle ? 195 : 215;
    const fEnd = isHeavySniper ? 34 : isShotgun ? 38 : isDmrOrLmg ? 44 : 58;
    const bodyDur = isHeavySniper ? 0.24 : isShotgun ? 0.18 : isDmrOrLmg ? 0.13 : isRifle ? 0.095 : 0.065;
    const bodyAmp = isHeavySniper ? 0.44 : isShotgun ? 0.4 : isDmrOrLmg ? 0.3 : isRifle ? 0.24 : 0.2;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = isRifle || weaponId === 1 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(fEnd, t + bodyDur);
    oscGain.gain.setValueAtTime(bodyAmp, t);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t + bodyDur + 0.02);
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(t);
    osc.stop(t + bodyDur + 0.03);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const bpStart = isHeavySniper ? 1200 : isShotgun ? 950 : isRifle ? 2100 : 1750;
    const nDur = isHeavySniper ? 0.34 : isShotgun ? 0.26 : isDmrOrLmg ? 0.19 : 0.11;
    const nAmp = isHeavySniper ? 0.54 : isShotgun ? 0.48 : isDmrOrLmg ? 0.38 : 0.28;
    bp.frequency.setValueAtTime(bpStart, t);
    bp.frequency.exponentialRampToValueAtTime(380, t + nDur);
    bp.Q.value = isHeavySniper ? 0.55 : 0.85;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(nAmp, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + nDur);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(t);
    noise.stop(t + nDur + 0.02);
  }

  playBoltCycle(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const steps: Array<[number, number, number]> = [
      [0.05, 880, 0.04],
      [0.24, 620, 0.05],
      [0.48, 980, 0.045],
    ];
    for (const [offset, freq, dur] of steps) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + offset + dur);
      g.gain.setValueAtTime(0.055, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t + offset);
      osc.stop(t + offset + dur + 0.01);
    }
  }

  playShellBounce(wx?: number, wy?: number, wz?: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime + 0.18;
    const out = this.createSpatialOut(ctx, master, wx, wy, wz, 22, 400);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3400 + Math.random() * 600, t);
    g.gain.setValueAtTime(0.024, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  playExplosion(distanceM = 10, wx?: number, wy?: number, wz?: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const atten = Math.max(0.15, Math.min(1, 1 - (distanceM - 8) / 110));
    const out = this.createSpatialOut(ctx, master, wx, wy, wz, 240, 1000);

    // Sub-bass shockwave
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.45);
    subGain.gain.setValueAtTime(0.55 * atten, t);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(t);
    sub.stop(t + 0.58);

    // Filtered explosion rumble
    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600 * atten + 240, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.72);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.58 * atten, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.76);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(out);
    noise.start(t);
    noise.stop(t + 0.78);
  }

  setRainIntensity(level: number): void {
    this.rainIntensity = Math.max(0, Math.min(1, level));
    if (this.ctx && this.rainGain && this.isAudible()) {
      this.rainGain.gain.setTargetAtTime(this.rainIntensity * 0.15, this.ctx.currentTime, 0.4);
    }
  }

  playVulcanShot(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    // Punchy low rotary buzz (M61A2 20 mm)
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145 + (Math.random() - 0.5) * 14, t);
    osc.frequency.exponentialRampToValueAtTime(54, t + 0.048);
    og.gain.setValueAtTime(0.18, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.056);

    // Crisp propellant crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1480, t);
    bp.Q.value = 0.75;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.19, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    noise.start(t);
    noise.stop(t + 0.06);
  }

  playMissileLaunch(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    // Ignition thump
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(180, t);
    sub.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    sg.gain.setValueAtTime(0.28, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    sub.connect(sg);
    sg.connect(master);
    sub.start(t);
    sub.stop(t + 0.21);

    // Sweeping rocket exhaust whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(460, t + 0.56);
    bp.Q.value = 0.68;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.01, t);
    ng.gain.linearRampToValueAtTime(0.32, t + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    noise.start(t);
    noise.stop(t + 0.6);
  }

  playReload(stage: 'start' | 'finish'): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    if (stage === 'start') {
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.045);
    } else {
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(980, t + 0.055);
    }
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  playHitMarker(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, t);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.035);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  updateSiren(dt: number, wantedLevel: number, nearestPoliceDist: number, inCar: boolean): void {
    const ctx = this.ctx;
    if (!this.isAudible() || !ctx || !this.sirenGain || !this.sirenOsc || !this.sirenSubOsc) return;
    const now = ctx.currentTime;

    if (wantedLevel <= 0 || nearestPoliceDist > 165) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.25);
      return;
    }

    const prox = Math.max(0, Math.min(1, 1 - (nearestPoliceDist - 12) / 150));
    const levelMul = 0.45 + wantedLevel * 0.11;
    const cabinDamp = inCar ? 0.52 : 1;
    const targetVol = 0.068 * prox * prox * levelMul * cabinDamp;

    this.sirenPhase += dt * (wantedLevel >= 3 ? 2.4 : 1.75);
    const hiLo = Math.sin(this.sirenPhase * Math.PI) >= 0;
    const wail = wantedLevel >= 3 ? 720 + Math.sin(this.sirenPhase * Math.PI * 0.5) * 260 : hiLo ? 960 : 710;

    this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.045);
    this.sirenSubOsc.frequency.setTargetAtTime(wail * 1.33, now, 0.045);
    this.sirenGain.gain.setTargetAtTime(targetVol, now, 0.12);
  }

  updateHelicopter(rotorRpm: number, speed: number, climbing: boolean, inCabin: boolean): void {
    const ctx = this.ctx;
    if (
      !this.isAudible() ||
      !ctx ||
      !this.heliRotorGain ||
      !this.heliRotorFilter ||
      !this.heliRotorLfo ||
      !this.heliTurbineOsc ||
      !this.heliTurbineGain
    ) {
      return;
    }
    const now = ctx.currentTime;
    const rpm = Math.max(0, Math.min(1.2, rotorRpm));
    if (rpm < 0.03) {
      this.heliRotorGain.gain.setTargetAtTime(0, now, 0.18);
      this.heliTurbineGain.gain.setTargetAtTime(0, now, 0.18);
      return;
    }

    const load = Math.min(1, Math.abs(speed) / 48) * 0.45 + (climbing ? 0.38 : 0);
    const cabinDamp = inCabin ? 0.65 : 1;
    const bladeHz = 4.5 + rpm * 15.5 + load * 2.5;
    const filterHz = 95 + rpm * 155 + load * 90;
    const rotorVol = (0.04 + rpm * 0.19 + load * 0.06) * cabinDamp;

    this.heliRotorLfo.frequency.setTargetAtTime(bladeHz, now, 0.08);
    this.heliRotorFilter.frequency.setTargetAtTime(filterHz, now, 0.09);
    this.heliRotorGain.gain.setTargetAtTime(rotorVol, now, 0.1);

    const turbineHz = 210 + rpm * 290 + load * 65;
    const turbineVol = rpm * (0.016 + load * 0.014) * cabinDamp;
    this.heliTurbineOsc.frequency.setTargetAtTime(turbineHz, now, 0.09);
    this.heliTurbineGain.gain.setTargetAtTime(turbineVol, now, 0.12);
  }

  playWantedChange(level: number, raised: boolean): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    if (raised) {
      const notes = [520 + level * 55, 760 + level * 70];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const start = t + idx * 0.09;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.085, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(start + 0.19);
      });
    } else if (level === 0) {
      const notes = [660, 880];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const start = t + idx * 0.075;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.06, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(start + 0.23);
      });
    }
  }

  playNeoSuperJump(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.34);
    sg.gain.setValueAtTime(0.32, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    sub.connect(sg);
    sg.connect(master);
    sub.start(t);
    sub.stop(t + 0.38);

    const pulse = ctx.createOscillator();
    const pg = ctx.createGain();
    pulse.type = 'triangle';
    pulse.frequency.setValueAtTime(180, t);
    pulse.frequency.exponentialRampToValueAtTime(740, t + 0.24);
    pg.gain.setValueAtTime(0.11, t);
    pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    pulse.connect(pg);
    pg.connect(master);
    pulse.start(t);
    pulse.stop(t + 0.28);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.25);
    bp.Q.value = 0.85;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    noise.start(t);
    noise.stop(t + 0.34);
  }

  playSonicWhoosh(intensity = 1): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(0.32, 0.22 * intensity));

    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(1850, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(340, t + 0.42);
    bp.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(vol, t + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    noise.start(t);
    noise.stop(t + 0.46);
  }

  playWonderWomanJump(isDouble: boolean): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;

    const chime = ctx.createOscillator();
    const cg = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(isDouble ? 520 : 340, t);
    chime.frequency.exponentialRampToValueAtTime(isDouble ? 980 : 620, t + 0.16);
    cg.gain.setValueAtTime(0.14, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    chime.connect(cg);
    cg.connect(master);
    chime.start(t);
    chime.stop(t + 0.22);

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isDouble ? 160 : 120, t);
    sub.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    sg.gain.setValueAtTime(0.22, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    sub.connect(sg);
    sg.connect(master);
    sub.start(t);
    sub.stop(t + 0.22);
  }

  playGroundShockwave(intensity = 1): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!this.isAudible() || !ctx || !master) return;
    const t = ctx.currentTime;
    const atten = Math.max(0.25, Math.min(1.2, intensity));

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.42);
    sg.gain.setValueAtTime(0.36 * atten, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    sub.connect(sg);
    sg.connect(master);
    sub.start(t);
    sub.stop(t + 0.46);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getBurstNoise(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980 * atten + 220, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.36);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.25 * atten, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(master);
    noise.start(t);
    noise.stop(t + 0.4);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.releaseContext();
  }
}
