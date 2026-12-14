/**
 * "Chełmek Nocturne" — w 100% autorska, proceduralna kompozycja Web Audio
 * inspirowana mrocznym, wschodnioeuropejskim klimatem orkiestrowego boom-bapu (styl GTA IV).
 * Tonacja: d-moll harmoniczny (D E F G A Bb C#), tempo: 84 BPM, pętla 16-taktowa.
 * Zero zewnętrznych plików audio, zero praw autorskich osób trzecich, płynny fade-in/fade-out.
 */

const BPM = 84;
const SIXTEENTH_SEC = 60 / BPM / 4; // ~0.17857 s
const STEPS_PER_BAR = 16;
const TOTAL_BARS = 16;
const TOTAL_STEPS = STEPS_PER_BAR * TOTAL_BARS; // 256 kroków (~45.7 s pełny cykl)

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Progresja 4-taktowa w d-moll harmonicznym: Dm -> Bbmaj7/D -> Gm -> A7(b9)
const BAR_ROOTS = [
  38, 38, 34, 34, // D2, D2, Bb1, Bb1
  43, 43, 45, 45, // G2, G2, A2, A2
  38, 34, 43, 45, // Dm -> Bb -> Gm -> A (gęstsza zmiana w 2. połowie)
  38, 34, 41, 45, // Dm -> Bb -> F -> A
];

const BAR_CHORDS: number[][] = [
  [50, 53, 57], // Dm
  [50, 53, 57, 62],
  [46, 50, 53], // Bb
  [46, 50, 57],
  [43, 46, 50, 55], // Gm
  [43, 46, 53],
  [45, 49, 52, 55], // A7 (C# = 49!)
  [45, 49, 52, 58], // A7b9 napięcie
  [50, 53, 57, 60],
  [46, 50, 53, 57],
  [43, 46, 50, 55],
  [45, 49, 52, 58],
  [50, 53, 57, 62],
  [46, 50, 53, 58],
  [48, 53, 57], // F/C
  [45, 49, 52, 55], // A7 powrót na Dm
];

interface MelodyNote {
  step: number; // 0..255
  midi: number;
  len: number; // w szesnastkach
  vel: number;
}

// Oryginalna, mroczna, słowiańsko-noirowa fraza skrzypcowa w d-moll harmonicznym
const VIOLIN_PHRASE: MelodyNote[] = [
  // Taktu 0–3: oszczędne wejście (tylko długie nuty smyczkowe i fortepian)
  // Takty 4–7: temat główny A (niski, surowy rejestr skrzypiec)
  { step: 64, midi: 62, len: 6, vel: 0.78 }, // D4
  { step: 70, midi: 65, len: 4, vel: 0.74 }, // F4
  { step: 74, midi: 64, len: 6, vel: 0.72 }, // E4
  { step: 80, midi: 62, len: 4, vel: 0.76 }, // D4
  { step: 84, midi: 61, len: 4, vel: 0.84 }, // C#4 (charakterystyczna sekunda zwiększona!)
  { step: 88, midi: 62, len: 8, vel: 0.8 }, // D4
  { step: 96, midi: 67, len: 6, vel: 0.85 }, // G4
  { step: 102, midi: 70, len: 4, vel: 0.88 }, // Bb4
  { step: 106, midi: 69, len: 6, vel: 0.82 }, // A4
  { step: 112, midi: 67, len: 4, vel: 0.76 }, // G4
  { step: 116, midi: 65, len: 4, vel: 0.74 }, // F4
  { step: 120, midi: 64, len: 4, vel: 0.8 }, // E4
  { step: 124, midi: 61, len: 4, vel: 0.86 }, // C#4

  // Takty 8–11: temat B (oktawa wyżej, dramatyczny akcent)
  { step: 128, midi: 74, len: 6, vel: 0.92 }, // D5
  { step: 134, midi: 73, len: 2, vel: 0.78 }, // C#5
  { step: 136, midi: 74, len: 4, vel: 0.88 }, // D5
  { step: 140, midi: 77, len: 4, vel: 0.9 }, // F5
  { step: 144, midi: 70, len: 6, vel: 0.86 }, // Bb4
  { step: 150, midi: 69, len: 4, vel: 0.82 }, // A4
  { step: 154, midi: 67, len: 6, vel: 0.84 }, // G4
  { step: 160, midi: 70, len: 4, vel: 0.88 }, // Bb4
  { step: 164, midi: 69, len: 4, vel: 0.82 }, // A4
  { step: 168, midi: 67, len: 4, vel: 0.8 }, // G4
  { step: 172, midi: 65, len: 4, vel: 0.78 }, // F4
  { step: 176, midi: 64, len: 8, vel: 0.88 }, // E4
  { step: 184, midi: 61, len: 8, vel: 0.9 }, // C#4

  // Takty 12–15: kulminacja i opadające wyciszenie
  { step: 192, midi: 74, len: 4, vel: 0.95 }, // D5
  { step: 196, midi: 76, len: 4, vel: 0.86 }, // E5
  { step: 200, midi: 77, len: 8, vel: 0.96 }, // F5
  { step: 208, midi: 76, len: 4, vel: 0.84 }, // E5
  { step: 212, midi: 74, len: 4, vel: 0.86 }, // D5
  { step: 216, midi: 70, len: 8, vel: 0.9 }, // Bb4
  { step: 224, midi: 69, len: 6, vel: 0.82 }, // A4
  { step: 230, midi: 65, len: 4, vel: 0.76 }, // F4
  { step: 234, midi: 64, len: 6, vel: 0.74 }, // E4
  { step: 240, midi: 69, len: 6, vel: 0.85 }, // A4
  { step: 246, midi: 67, len: 2, vel: 0.74 }, // G4
  { step: 248, midi: 65, len: 4, vel: 0.72 }, // F4
  { step: 252, midi: 61, len: 4, vel: 0.84 }, // C#4
];

const PIANO_PINGS: MelodyNote[] = [
  { step: 0, midi: 62, len: 4, vel: 0.55 },
  { step: 6, midi: 69, len: 4, vel: 0.45 },
  { step: 12, midi: 65, len: 4, vel: 0.4 },
  { step: 16, midi: 62, len: 4, vel: 0.5 },
  { step: 24, midi: 61, len: 6, vel: 0.48 },
  { step: 32, midi: 58, len: 4, vel: 0.52 },
  { step: 38, midi: 65, len: 4, vel: 0.45 },
  { step: 48, midi: 62, len: 4, vel: 0.48 },
  { step: 56, midi: 69, len: 6, vel: 0.42 },
];

export const INTRO_TRACK_TITLE = 'Chełmek Nocturne';

export class ChelmekIntroMusic {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private vinylNode: AudioBufferSourceNode | null = null;
  private vinylGain: GainNode | null = null;

  private timerId: number | null = null;
  private fadeStopTimer: number | null = null;
  private stepIndex = 0;
  private nextNoteTime = 0;

  private running = false;
  private muted = false;
  private targetLevel = 0.42;
  private disposed = false;

  private melodyByStep = new Map<number, MelodyNote[]>();
  private pianoByStep = new Map<number, MelodyNote[]>();

  private onVisibilityChange = () => {
    if (!this.ctx || !this.masterGain || this.disposed) return;
    const now = this.ctx.currentTime;
    if (document.hidden) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.running && !this.muted) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.nextNoteTime = Math.max(this.nextNoteTime, this.ctx.currentTime + 0.05);
      this.masterGain.gain.setTargetAtTime(this.targetLevel, now, 0.35);
    }
  };

  constructor(initialMuted = false) {
    this.muted = initialMuted;
    for (const n of VIOLIN_PHRASE) {
      const arr = this.melodyByStep.get(n.step) ?? [];
      arr.push(n);
      this.melodyByStep.set(n.step, arr);
    }
    for (const n of PIANO_PINGS) {
      const arr = this.pianoByStep.get(n.step) ?? [];
      arr.push(n);
      this.pianoByStep.set(n.step, arr);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private ensureContext(): boolean {
    if (this.disposed || typeof window === 'undefined') return false;
    if (this.ctx) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.masterGain = master;

      // Ciemny, analogowy stereo delay (dub/noir pogłos dla skrzypiec i fortepianu)
      const send = ctx.createGain();
      send.gain.value = 0.34;
      const dL = ctx.createDelay(1.0);
      const dR = ctx.createDelay(1.0);
      dL.delayTime.value = SIXTEENTH_SEC * 3; // kropkowana ósemka
      dR.delayTime.value = SIXTEENTH_SEC * 4.5;
      const lpL = ctx.createBiquadFilter();
      const lpR = ctx.createBiquadFilter();
      lpL.type = 'lowpass';
      lpR.type = 'lowpass';
      lpL.frequency.value = 2100;
      lpR.frequency.value = 1800;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.42;
      fbR.gain.value = 0.38;
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.48;
      panR.pan.value = 0.48;

      send.connect(dL);
      send.connect(dR);
      dL.connect(lpL);
      lpL.connect(panL);
      panL.connect(master);
      lpL.connect(fbL);
      fbL.connect(dR);

      dR.connect(lpR);
      lpR.connect(panR);
      panR.connect(master);
      lpR.connect(fbR);
      fbR.connect(dL);
      this.delaySend = send;

      // Bufor szumu (werbel, hi-hat, tekstura winylu)
      const sr = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;

      // Subtelny szum i trzask winylu
      const vBuf = ctx.createBuffer(1, sr * 4, sr);
      const vData = vBuf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < vData.length; i++) {
        const w = Math.random() * 2 - 1;
        lp = lp * 0.94 + w * 0.06;
        const pop = Math.random() < 0.00055 ? (Math.random() * 2 - 1) * 0.55 : 0;
        vData[i] = lp * 0.14 + pop;
      }
      const vSrc = ctx.createBufferSource();
      vSrc.buffer = vBuf;
      vSrc.loop = true;
      const vHp = ctx.createBiquadFilter();
      vHp.type = 'highpass';
      vHp.frequency.value = 650;
      const vGain = ctx.createGain();
      vGain.gain.value = 0.045;
      vSrc.connect(vHp);
      vHp.connect(vGain);
      vGain.connect(master);
      vSrc.start();
      this.vinylNode = vSrc;
      this.vinylGain = vGain;

      return true;
    } catch {
      return false;
    }
  }

  start(level = 0.42, fadeInSec = 1.2): void {
    if (this.disposed) return;
    this.targetLevel = Math.max(0.05, Math.min(0.8, level));
    if (this.fadeStopTimer !== null) {
      window.clearTimeout(this.fadeStopTimer);
      this.fadeStopTimer = null;
    }
    if (!this.ensureContext() || !this.ctx || !this.masterGain) return;

    if (this.ctx.state === 'suspended' && !document.hidden) {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    if (!this.running) {
      this.running = true;
      this.nextNoteTime = now + 0.06;
      this.timerId = window.setInterval(() => this.scheduler(), 45);
    }

    const goal = this.muted || document.hidden ? 0.0001 : this.targetLevel;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(goal, now, Math.max(0.08, fadeInSec * 0.35));
  }

  fadeOutAndStop(durationSec = 2.2): void {
    if (!this.running || !this.ctx || !this.masterGain) return;
    if (this.fadeStopTimer !== null) {
      window.clearTimeout(this.fadeStopTimer);
      this.fadeStopTimer = null;
    }
    const now = this.ctx.currentTime;
    const cur = Math.max(0.0001, this.masterGain.gain.value);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(cur, now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.25, durationSec));

    this.fadeStopTimer = window.setTimeout(() => {
      this.fadeStopTimer = null;
      this.stopImmediate();
    }, Math.ceil(durationSec * 1000) + 120);
  }

  stopImmediate(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.fadeStopTimer !== null) {
      window.clearTimeout(this.fadeStopTimer);
      this.fadeStopTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0.0001, now);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    if (muted || !this.running || document.hidden) {
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    } else {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.setTargetAtTime(this.targetLevel, now, 0.2);
    }
  }

  isPlaying(): boolean {
    return this.running && !this.muted;
  }

  dispose(): void {
    this.disposed = true;
    this.stopImmediate();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    try {
      this.vinylNode?.stop();
      this.vinylNode?.disconnect();
      this.vinylGain?.disconnect();
    } catch {
      // ignore
    }
    this.vinylNode = null;
    this.vinylGain = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.delaySend = null;
    this.noiseBuf = null;
  }

  private scheduler(): void {
    if (!this.running || !this.ctx || this.ctx.state !== 'running') return;
    const lookAhead = 0.14;
    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      const swing = this.stepIndex % 2 === 1 ? SIXTEENTH_SEC * 0.08 : 0;
      this.scheduleStep(this.stepIndex, this.nextNoteTime + swing);
      this.nextNoteTime += SIXTEENTH_SEC;
      this.stepIndex = (this.stepIndex + 1) % TOTAL_STEPS;
    }
  }

  private scheduleStep(step: number, t: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const root = BAR_ROOTS[bar % BAR_ROOTS.length];
    const chord = BAR_CHORDS[bar % BAR_CHORDS.length];

    // 1. Ciemny podkład smyczkowy (wiolonczela + altówka) na początku każdego taktu
    if (s === 0) {
      this.playCelloDrone(midiToHz(root), t, SIXTEENTH_SEC * 16.2, bar >= 8 ? 0.24 : 0.19);
      this.playStringPad(chord, t, SIXTEENTH_SEC * 16.2, bar >= 8 ? 0.085 : 0.055);
    }

    // 2. Pulsujący niski bas boom-bap (wchodzi od 2. taktu)
    if (bar >= 1 && (s === 0 || s === 10 || (bar % 2 === 1 && s === 14))) {
      const note = s === 14 ? root + 7 : root;
      this.playSubBass(midiToHz(note), t, SIXTEENTH_SEC * (s === 0 ? 5.5 : 3.2), 0.26);
    }

    // 3. Perkusja boom-bap (ciężka stopa, surowy werbel, hi-hat) — wchodzi pełną parą od taktu 2
    if (bar >= 2) {
      if (s === 0 || s === 7 || s === 10 || (bar % 4 === 3 && s === 15)) {
        this.playKick(t, s === 0 ? 0.56 : 0.42);
      }
      if (s === 4 || s === 12) {
        this.playSnare(t, s === 12 ? 0.34 : 0.3);
      }
      if (s % 2 === 0 || (bar >= 8 && s === 11)) {
        const vel = s % 4 === 0 ? 0.095 : 0.055;
        this.playHat(t, vel, s === 14 && bar % 2 === 1 ? 0.11 : 0.035);
      }
    } else if (s === 0 || s === 8) {
      // Mroczne, stłumione bicie serca/stopy we wstępie
      this.playKick(t, 0.24);
    }

    // 4. Krótkie, ciężkie akcenty dęte (brass stabs) w drugiej połowie pętli
    if (bar >= 8 && (s === 0 || (bar % 2 === 1 && s === 12))) {
      this.playBrassStab(chord, t, SIXTEENTH_SEC * 3.4, 0.13);
    }

    // 5. Mroczny fortepian (powtarzany co 4 takty w cichszych rejestrach)
    const pNotes = this.pianoByStep.get(step % 64);
    if (pNotes) {
      for (const pn of pNotes) {
        const shift = bar >= 8 ? -12 : 0;
        this.playDarkPiano(midiToHz(pn.midi + shift), t, pn.len * SIXTEENTH_SEC, pn.vel * (bar < 4 ? 0.22 : 0.14));
      }
    }

    // 6. Główna melodia skrzypcowa (wschodnioeuropejski noir)
    const vNotes = this.melodyByStep.get(step);
    if (vNotes) {
      for (const vn of vNotes) {
        this.playNoirViolin(midiToHz(vn.midi), t, vn.len * SIXTEENTH_SEC, vn.vel * 0.18);
      }
    }
  }

  private playKick(t: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.28);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  private playSnare(t: number, vel: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf) return;
    // Warstwa szumowa (surowy werbel z taśmy)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.Q.value = 0.85;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(vel, t + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    if (this.delaySend) ng.connect(this.delaySend);
    src.start(t, Math.random() * 0.6, 0.22);

    // Korpus werbla
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(185, t);
    body.frequency.exponentialRampToValueAtTime(92, t + 0.08);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(vel * 0.55, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    body.connect(bg);
    bg.connect(this.masterGain);
    body.start(t);
    body.stop(t + 0.12);
  }

  private playHat(t: number, vel: number, dur: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random(), dur + 0.02);
  }

  private playSubBass(hz: number, t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz, t);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, t);
    lp.frequency.exponentialRampToValueAtTime(105, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.02);
    g.gain.setValueAtTime(vel * 0.85, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private playCelloDrone(hz: number, t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(hz, t);
    o2.frequency.setValueAtTime(hz * 1.0045, t);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, t);
    lp.frequency.linearRampToValueAtTime(480, t + dur * 0.45);
    lp.frequency.linearRampToValueAtTime(260, t + dur);
    lp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.35);
    g.gain.setValueAtTime(vel * 0.9, t + Math.max(0.4, dur - 0.45));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.04);
    o2.stop(t + dur + 0.04);
  }

  private playStringPad(chord: number[], t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, t);
    lp.frequency.linearRampToValueAtTime(1450, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(860, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.45);
    g.gain.setValueAtTime(vel * 0.88, t + Math.max(0.5, dur - 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    g.connect(this.masterGain);
    for (const m of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(m), t);
      osc.detune.value = (Math.random() - 0.5) * 9;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }
  }

  private playNoirViolin(hz: number, t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(hz * 0.992, t);
    o1.frequency.exponentialRampToValueAtTime(hz, t + 0.055);
    o2.frequency.setValueAtTime(hz * 1.003, t);

    // Ekspresyjne vibrato smyczka
    const vib = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    vib.frequency.value = 5.4;
    vibGain.gain.setValueAtTime(0, t);
    vibGain.gain.linearRampToValueAtTime(hz * 0.009, t + Math.min(0.28, dur * 0.45));
    vib.connect(vibGain);
    vibGain.connect(o1.frequency);
    vibGain.connect(o2.frequency);

    // Filtr formantowy skrzypiec (ciepły, lekko szorstki)
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(2600, hz * 2.4), t);
    bp.Q.value = 0.95;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);

    const g = this.ctx.createGain();
    const atk = Math.min(0.14, dur * 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + atk);
    g.gain.setValueAtTime(vel * 0.82, t + Math.max(atk, dur - 0.12));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.14);

    o1.connect(bp);
    o2.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    if (this.delaySend) g.connect(this.delaySend);

    vib.start(t);
    o1.start(t);
    o2.start(t);
    const stopAt = t + dur + 0.18;
    vib.stop(stopAt);
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  private playDarkPiano(hz: number, t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o1.type = 'triangle';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(hz, t);
    o2.frequency.setValueAtTime(hz * 2, t);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, t);
    lp.frequency.exponentialRampToValueAtTime(520, t + dur + 0.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.55);
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    if (this.delaySend) g.connect(this.delaySend);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.6);
  }

  private playBrassStab(chord: number[], t: number, dur: number, vel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(280, t);
    lp.frequency.exponentialRampToValueAtTime(1650, t + 0.055);
    lp.frequency.exponentialRampToValueAtTime(420, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    lp.connect(g);
    g.connect(this.masterGain);
    for (let i = 0; i < Math.min(3, chord.length); i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(chord[i] - 12), t);
      osc.detune.value = (i - 1) * 7;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.12);
    }
  }
}
