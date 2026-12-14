import { ChelmekIntroMusic, INTRO_TRACK_TITLE } from './chelmekIntroMusic';

export const DEFAULT_YT_VIDEO_ID = '6VewzN781wQ';
export const DEFAULT_YT_LOOP_START = 18;
export const DEFAULT_YT_LOOP_END = 52;
export const DEFAULT_YT_VOLUME = 0.65;
export const MIN_YT_LOOP_LEN = 5;
export const FALLBACK_MAX_DURATION = 300;
const HARD_MAX_DURATION = 7200;

const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export type YoutubeMusicMode =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'autoplay_blocked'
  | 'fallback';

export interface YoutubeMusicSnapshot {
  mode: YoutubeMusicMode;
  videoId: string;
  videoTitle: string;
  currentSec: number;
  durationSec: number;
  startSec: number;
  endSec: number;
  errorNote: string | null;
}

export interface YoutubeMusicConfig {
  videoId: string;
  startSec: number;
  endSec: number;
  volume: number; // 0..1
  muted: boolean;
}

export function isValidYoutubeVideoId(id: unknown): id is string {
  return typeof id === 'string' && YT_ID_REGEX.test(id);
}

/**
 * Strictly parses a user-supplied YouTube URL or 11-char ID.
 * Allows only https: URLs on official YouTube hostnames.
 */
export function parseYoutubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;

  let normalized = trimmed;
  if (
    /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(normalized)
  ) {
    normalized = `https://${normalized}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) return null;

  let candidate: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    candidate = seg ?? null;
  } else {
    const vParam = parsed.searchParams.get('v');
    if (vParam) {
      candidate = vParam;
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')
      ) {
        candidate = parts[1];
      }
    }
  }

  return isValidYoutubeVideoId(candidate) ? candidate : null;
}

export function formatYoutubeUrl(videoId: string): string {
  const safeId = isValidYoutubeVideoId(videoId) ? videoId : DEFAULT_YT_VIDEO_ID;
  return `https://www.youtube.com/watch?v=${safeId}`;
}

export function formatMusicTime(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function clampMusicVolume(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_YT_VOLUME;
  return Math.max(0, Math.min(1, Math.round(v * 100) / 100));
}

export function clampLoopRange(
  startRaw: unknown,
  endRaw: unknown,
  maxDurationRaw?: number,
): { startSec: number; endSec: number } {
  const maxDur =
    typeof maxDurationRaw === 'number' && Number.isFinite(maxDurationRaw) && maxDurationRaw >= MIN_YT_LOOP_LEN + 2
      ? Math.min(HARD_MAX_DURATION, Math.floor(maxDurationRaw))
      : HARD_MAX_DURATION;

  let start =
    typeof startRaw === 'number' && Number.isFinite(startRaw)
      ? Math.floor(startRaw)
      : DEFAULT_YT_LOOP_START;
  let end =
    typeof endRaw === 'number' && Number.isFinite(endRaw)
      ? Math.floor(endRaw)
      : DEFAULT_YT_LOOP_END;

  start = Math.max(0, Math.min(maxDur - MIN_YT_LOOP_LEN, start));
  end = Math.max(start + MIN_YT_LOOP_LEN, Math.min(maxDur, end));
  return { startSec: start, endSec: end };
}

interface YtPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; video_id?: string };
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

interface YtNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      width?: string | number;
      height?: string | number;
      host?: string;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (ev: { data: number }) => void;
        onError?: (ev: { data: number }) => void;
      };
    },
  ) => YtPlayerInstance;
}

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YtNamespace> | null = null;

function loadYoutubeIframeApi(timeoutMs = 8500): Promise<YtNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('No browser environment'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YtNamespace>((resolve, reject) => {
    let settled = false;
    const finishOk = (ns: YtNamespace) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ns);
    };
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      ytApiPromise = null;
      reject(err);
    };

    const timer = window.setTimeout(() => {
      finishErr(new Error('Przekroczono czas ładowania odtwarzacza YouTube.'));
    }, timeoutMs);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // ignore external handler error
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        finishOk(window.YT);
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => finishErr(new Error('Nie udało się pobrać skryptu YouTube IFrame API.'));
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function describeYtError(code: number): string {
  switch (code) {
    case 2:
      return `Nieprawidłowy link YouTube — gra zapasowo ${INTRO_TRACK_TITLE}.`;
    case 100:
      return `Film YouTube jest niedostępny lub prywatny — gra zapasowo ${INTRO_TRACK_TITLE}.`;
    case 101:
    case 150:
      return `Właściciel filmu wyłączył osadzanie zewnętrzne — gra zapasowo ${INTRO_TRACK_TITLE}. Możesz wkleić inny link.`;
    default:
      return `Nie udało się odtworzyć filmu z YouTube — gra zapasowo ${INTRO_TRACK_TITLE}.`;
  }
}

export class ChelmekYoutubeMusic {
  private hostEl: HTMLElement;
  private mountEl: HTMLDivElement;
  private player: YtPlayerInstance | null = null;
  private playerReady = false;
  private fallback: ChelmekIntroMusic;
  private usingFallback = false;

  private config: YoutubeMusicConfig;
  private shouldPlay = false;
  private disposed = false;

  private mode: YoutubeMusicMode = 'idle';
  private videoTitle = 'YouTube';
  private durationSec = 0;
  private currentSec = DEFAULT_YT_LOOP_START;
  private errorNote: string | null = null;

  private loopTimer: number | null = null;
  private fadeTimer: number | null = null;
  private autoplayTimer: number | null = null;
  private fadingOut = false;
  private fadeGain = 1;
  private lastSeekAt = 0;
  private lastSnapshotEmit = 0;

  private onSnapshot: (snap: YoutubeMusicSnapshot) => void;

  private onVisibilityChange = () => {
    if (this.disposed) return;
    if (document.hidden) {
      if (this.player && this.playerReady) {
        try {
          this.player.pauseVideo();
        } catch {
          // ignore
        }
      }
      return;
    }
    if (this.shouldPlay && !this.config.muted && !this.fadingOut && !this.usingFallback) {
      if (this.player && this.playerReady) {
        try {
          this.player.unMute();
          this.player.playVideo();
        } catch {
          // ignore
        }
      }
    }
  };

  constructor(
    hostEl: HTMLElement,
    initialConfig: YoutubeMusicConfig,
    onSnapshot: (snap: YoutubeMusicSnapshot) => void,
  ) {
    this.hostEl = hostEl;
    this.onSnapshot = onSnapshot;
    const clamped = clampLoopRange(initialConfig.startSec, initialConfig.endSec);
    this.config = {
      videoId: isValidYoutubeVideoId(initialConfig.videoId)
        ? initialConfig.videoId
        : DEFAULT_YT_VIDEO_ID,
      startSec: clamped.startSec,
      endSec: clamped.endSec,
      volume: clampMusicVolume(initialConfig.volume),
      muted: Boolean(initialConfig.muted),
    };
    this.currentSec = this.config.startSec;

    this.fallback = new ChelmekIntroMusic(this.config.muted);

    this.mountEl = document.createElement('div');
    this.mountEl.className = 'w-full h-full';
    this.hostEl.replaceChildren(this.mountEl);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    this.initPlayer();
    this.emitSnapshot(true);
  }

  private initPlayer(): void {
    this.mode = 'loading';
    this.playerReady = false;

    void loadYoutubeIframeApi()
      .then((YT) => {
        if (this.disposed) return;
        const origin =
          typeof window !== 'undefined' && window.location.origin.startsWith('http')
            ? window.location.origin
            : undefined;

        const playerVars: Record<string, string | number> = {
          autoplay: 0,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          fs: 0,
          disablekb: 1,
          enablejsapi: 1,
          start: Math.floor(this.config.startSec),
        };
        if (origin) playerVars.origin = origin;

        this.player = new YT.Player(this.mountEl, {
          width: '100%',
          height: '100%',
          host: 'https://www.youtube.com',
          videoId: this.config.videoId,
          playerVars,
          events: {
            onReady: () => {
              if (this.disposed) return;
              this.playerReady = true;
              this.refreshMetadata();
              this.applyVolumeNow();
              if (this.shouldPlay && !this.config.muted && !this.fadingOut && !this.usingFallback) {
                this.startYoutubePlayback(true);
              } else {
                this.mode = 'paused';
                this.emitSnapshot(true);
              }
            },
            onStateChange: (ev) => {
              if (this.disposed || this.usingFallback) return;
              // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              const state = ev.data;
              if (state === 1) {
                this.clearAutoplayTimer();
                this.refreshMetadata();
                this.mode = 'playing';
                this.errorNote = null;
                this.startLoopMonitor();
                this.emitSnapshot(true);
              } else if (state === 0) {
                if (this.shouldPlay && !this.config.muted && !this.fadingOut && this.player) {
                  this.lastSeekAt = performance.now();
                  try {
                    this.player.seekTo(this.config.startSec, true);
                    this.player.playVideo();
                  } catch {
                    // ignore
                  }
                }
              } else if (state === 2) {
                if (!this.fadingOut) {
                  this.mode = 'paused';
                  this.emitSnapshot(true);
                }
              } else if (state === 3) {
                this.mode = 'loading';
                this.emitSnapshot(true);
              }
            },
            onError: (ev) => {
              if (this.disposed) return;
              this.activateFallback(describeYtError(ev.data));
            },
          },
        });
      })
      .catch(() => {
        if (this.disposed) return;
        this.activateFallback(
          `Brak dostępu do YouTube IFrame — gra zapasowo ${INTRO_TRACK_TITLE}.`,
        );
      });
  }

  private activateFallback(reason: string): void {
    this.usingFallback = true;
    this.clearAutoplayTimer();
    this.stopLoopMonitor();
    this.cancelFade();
    this.mode = 'fallback';
    this.errorNote = reason;

    if (this.player && this.playerReady) {
      try {
        this.player.pauseVideo();
      } catch {
        // ignore
      }
    }

    this.fallback.setMuted(this.config.muted);
    if (this.shouldPlay && !this.config.muted) {
      const level = Math.max(0.08, Math.min(0.65, this.config.volume * 0.58));
      this.fallback.start(level, 1.0);
    }
    this.emitSnapshot(true);
  }

  private refreshMetadata(): void {
    if (!this.player || !this.playerReady) return;
    try {
      const d = this.player.getDuration();
      if (Number.isFinite(d) && d > MIN_YT_LOOP_LEN + 2) {
        this.durationSec = Math.floor(d);
        const clamped = clampLoopRange(this.config.startSec, this.config.endSec, this.durationSec);
        this.config.startSec = clamped.startSec;
        this.config.endSec = clamped.endSec;
      }
      const data = this.player.getVideoData?.();
      if (data?.title && data.title.trim().length > 0) {
        this.videoTitle = data.title.trim();
      }
    } catch {
      // ignore
    }
  }

  private startYoutubePlayback(seekToStart: boolean): void {
    if (!this.player || !this.playerReady || this.disposed) return;
    this.cancelFade();
    this.fadingOut = false;
    this.fadeGain = 1;

    try {
      if (seekToStart) {
        this.lastSeekAt = performance.now();
        this.currentSec = this.config.startSec;
        this.player.seekTo(this.config.startSec, true);
      }
      this.player.unMute();
      this.player.setVolume(Math.round(this.config.volume * 20));
      this.player.playVideo();
    } catch {
      // ignore
    }

    this.mode = 'loading';
    this.startLoopMonitor();
    this.scheduleAutoplayCheck();
    this.emitSnapshot(true);
  }

  private scheduleAutoplayCheck(): void {
    this.clearAutoplayTimer();
    this.autoplayTimer = window.setTimeout(() => {
      this.autoplayTimer = null;
      if (this.disposed || !this.shouldPlay || this.config.muted || this.usingFallback) return;
      if (!this.player || !this.playerReady) return;
      try {
        const st = this.player.getPlayerState();
        if (st !== 1 && st !== 3) {
          this.mode = 'autoplay_blocked';
          this.errorNote =
            'Przeglądarka wstrzymała autoodtwarzanie — kliknij Play na minipodglądzie YouTube.';
          this.emitSnapshot(true);
        }
      } catch {
        // ignore
      }
    }, 2800);
  }

  private clearAutoplayTimer(): void {
    if (this.autoplayTimer !== null) {
      window.clearTimeout(this.autoplayTimer);
      this.autoplayTimer = null;
    }
  }

  private startLoopMonitor(): void {
    if (this.loopTimer !== null) return;
    this.loopTimer = window.setInterval(() => this.tickLoop(), 140);
  }

  private stopLoopMonitor(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private tickLoop(): void {
    if (this.disposed || this.usingFallback || !this.player || !this.playerReady) return;
    if (!this.shouldPlay || this.config.muted || document.hidden) return;

    let st = -1;
    let cur = this.currentSec;
    try {
      st = this.player.getPlayerState();
      cur = this.player.getCurrentTime();
    } catch {
      return;
    }

    if (st !== 1) return;
    if (!Number.isFinite(cur)) return;

    this.currentSec = cur;
    const { startSec, endSec, volume } = this.config;
    const span = Math.max(MIN_YT_LOOP_LEN, endSec - startSec);
    const now = performance.now();
    const recentlySeeked = now - this.lastSeekAt < 900;

    if (!recentlySeeked && (cur >= endSec - 0.14 || cur < startSec - 2.0)) {
      this.lastSeekAt = now;
      this.currentSec = startSec;
      try {
        this.player.setVolume(Math.round(volume * 10 * this.fadeGain));
        this.player.seekTo(startSec, true);
      } catch {
        // ignore
      }
      this.emitSnapshot(false);
      return;
    }

    // Soft envelope at loop edges so repeats feel musical and click-free
    const fadeInLen = Math.min(1.0, span * 0.2);
    const fadeOutLen = Math.min(1.2, span * 0.22);
    const intoLoop = Math.max(0, cur - startSec);
    const toEnd = Math.max(0, endSec - cur);

    let env = 1;
    if (intoLoop < fadeInLen) {
      env = Math.max(0.08, intoLoop / fadeInLen);
    } else if (toEnd < fadeOutLen) {
      env = Math.max(0.08, toEnd / fadeOutLen);
    }

    const targetVol = Math.round(Math.max(0, Math.min(100, volume * 100 * env * this.fadeGain)));
    try {
      this.player.setVolume(targetVol);
    } catch {
      // ignore
    }

    this.emitSnapshot(false);
  }

  private applyVolumeNow(): void {
    if (!this.player || !this.playerReady) return;
    try {
      if (this.config.muted) {
        this.player.mute();
        this.player.setVolume(0);
      } else {
        this.player.unMute();
        this.player.setVolume(Math.round(this.config.volume * 100 * this.fadeGain));
      }
    } catch {
      // ignore
    }
  }

  private cancelFade(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.fadingOut = false;
  }

  private emitSnapshot(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastSnapshotEmit < 260) return;
    this.lastSnapshotEmit = now;
    this.onSnapshot({
      mode: this.mode,
      videoId: this.config.videoId,
      videoTitle: this.usingFallback ? INTRO_TRACK_TITLE : this.videoTitle,
      currentSec: this.currentSec,
      durationSec: this.durationSec,
      startSec: this.config.startSec,
      endSec: this.config.endSec,
      errorNote: this.errorNote,
    });
  }

  start(seekToStart = false): void {
    if (this.disposed) return;
    this.shouldPlay = true;
    this.cancelFade();
    this.fadeGain = 1;

    if (this.config.muted) {
      this.mode = 'paused';
      this.emitSnapshot(true);
      return;
    }

    if (this.usingFallback) {
      this.fallback.setMuted(false);
      this.fallback.start(Math.max(0.08, Math.min(0.65, this.config.volume * 0.58)), 0.9);
      this.mode = 'fallback';
      this.emitSnapshot(true);
      return;
    }

    if (this.player && this.playerReady) {
      const outside =
        this.currentSec < this.config.startSec || this.currentSec >= this.config.endSec - 0.5;
      this.startYoutubePlayback(seekToStart || outside);
    } else {
      this.mode = 'loading';
      this.emitSnapshot(true);
    }
  }

  restartLoop(): void {
    if (this.disposed) return;
    this.shouldPlay = true;
    this.config.muted = false;
    this.fallback.setMuted(false);
    if (this.usingFallback) {
      this.fallback.start(Math.max(0.08, Math.min(0.65, this.config.volume * 0.58)), 0.4);
      this.emitSnapshot(true);
      return;
    }
    if (this.player && this.playerReady) {
      this.startYoutubePlayback(true);
    }
  }

  fadeOutAndPause(durationSec = 1.8): void {
    if (this.disposed) return;
    this.shouldPlay = false;
    this.clearAutoplayTimer();

    if (this.usingFallback) {
      this.fallback.fadeOutAndStop(durationSec);
      this.emitSnapshot(true);
      return;
    }

    if (!this.player || !this.playerReady) {
      this.mode = 'paused';
      this.emitSnapshot(true);
      return;
    }

    this.cancelFade();
    this.fadingOut = true;
    const totalMs = Math.max(250, durationSec * 1000);
    const startAt = performance.now();
    const startGain = this.fadeGain;

    this.fadeTimer = window.setInterval(() => {
      if (this.disposed || !this.player) {
        this.cancelFade();
        return;
      }
      const p = Math.min(1, (performance.now() - startAt) / totalMs);
      this.fadeGain = startGain * (1 - p);
      try {
        this.player.setVolume(Math.round(this.config.volume * 100 * this.fadeGain));
      } catch {
        // ignore
      }
      if (p >= 1) {
        this.cancelFade();
        this.stopLoopMonitor();
        try {
          this.player.pauseVideo();
        } catch {
          // ignore
        }
        this.fadeGain = 1;
        this.mode = 'paused';
        this.emitSnapshot(true);
      }
    }, 60);
  }

  pauseImmediate(): void {
    this.shouldPlay = false;
    this.clearAutoplayTimer();
    this.cancelFade();
    this.stopLoopMonitor();
    this.fallback.stopImmediate();
    if (this.player && this.playerReady) {
      try {
        this.player.pauseVideo();
      } catch {
        // ignore
      }
    }
    this.mode = this.usingFallback ? 'fallback' : 'paused';
    this.emitSnapshot(true);
  }

  updateConfig(patch: Partial<YoutubeMusicConfig>): void {
    if (this.disposed) return;
    const prevId = this.config.videoId;
    const prevMuted = this.config.muted;

    const nextId =
      patch.videoId !== undefined && isValidYoutubeVideoId(patch.videoId)
        ? patch.videoId
        : this.config.videoId;

    const maxDur = nextId === prevId && this.durationSec > 0 ? this.durationSec : undefined;
    const nextRange = clampLoopRange(
      patch.startSec !== undefined ? patch.startSec : this.config.startSec,
      patch.endSec !== undefined ? patch.endSec : this.config.endSec,
      maxDur,
    );

    const nextVol =
      patch.volume !== undefined ? clampMusicVolume(patch.volume) : this.config.volume;
    const nextMuted = patch.muted !== undefined ? Boolean(patch.muted) : this.config.muted;

    this.config = {
      videoId: nextId,
      startSec: nextRange.startSec,
      endSec: nextRange.endSec,
      volume: nextVol,
      muted: nextMuted,
    };

    if (nextId !== prevId) {
      this.usingFallback = false;
      this.fallback.stopImmediate();
      this.errorNote = null;
      this.durationSec = 0;
      this.videoTitle = 'YouTube';
      this.currentSec = this.config.startSec;

      if (this.player && this.playerReady) {
        this.lastSeekAt = performance.now();
        try {
          if (this.shouldPlay && !this.config.muted) {
            this.player.loadVideoById({
              videoId: nextId,
              startSeconds: this.config.startSec,
            });
            this.player.unMute();
            this.startLoopMonitor();
            this.scheduleAutoplayCheck();
            this.mode = 'loading';
          } else {
            this.player.cueVideoById({
              videoId: nextId,
              startSeconds: this.config.startSec,
            });
            this.mode = 'paused';
          }
        } catch {
          this.initPlayer();
        }
      } else {
        this.initPlayer();
      }
      this.emitSnapshot(true);
      return;
    }

    if (this.usingFallback) {
      this.fallback.setMuted(nextMuted);
      if (this.shouldPlay && !nextMuted && prevMuted) {
        this.fallback.start(Math.max(0.08, Math.min(0.65, nextVol * 0.58)), 0.7);
      }
      this.emitSnapshot(true);
      return;
    }

    if (nextMuted !== prevMuted) {
      if (nextMuted) {
        this.clearAutoplayTimer();
        this.stopLoopMonitor();
        if (this.player && this.playerReady) {
          try {
            this.player.mute();
            this.player.pauseVideo();
          } catch {
            // ignore
          }
        }
        this.mode = 'paused';
      } else if (this.shouldPlay && this.player && this.playerReady) {
        this.startYoutubePlayback(false);
      }
    } else {
      this.applyVolumeNow();
      if (
        this.shouldPlay &&
        !nextMuted &&
        this.player &&
        this.playerReady &&
        (this.currentSec < nextRange.startSec || this.currentSec >= nextRange.endSec)
      ) {
        this.lastSeekAt = performance.now();
        this.currentSec = nextRange.startSec;
        try {
          this.player.seekTo(nextRange.startSec, true);
        } catch {
          // ignore
        }
      }
    }

    this.emitSnapshot(true);
  }

  getSnapshot(): YoutubeMusicSnapshot {
    return {
      mode: this.mode,
      videoId: this.config.videoId,
      videoTitle: this.usingFallback ? INTRO_TRACK_TITLE : this.videoTitle,
      currentSec: this.currentSec,
      durationSec: this.durationSec,
      startSec: this.config.startSec,
      endSec: this.config.endSec,
      errorNote: this.errorNote,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.shouldPlay = false;
    this.clearAutoplayTimer();
    this.cancelFade();
    this.stopLoopMonitor();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.fallback.dispose();
    if (this.player) {
      try {
        this.player.destroy();
      } catch {
        // ignore
      }
      this.player = null;
    }
    this.hostEl.replaceChildren();
  }
}
