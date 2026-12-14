import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { X } from './components/LucideIcons';
import { LoadingOverlay } from './components/LoadingOverlay';
import { OfflineIndicator } from './components/OfflineIndicator';
import { WebglErrorScreen } from './components/WebglErrorScreen';
import { loginAccount, logoutAccount, registerAccount, type AuthSession } from './game/chelmekAuth';
import { isValidCharacterId } from './game/chelmekCharacters';
import type { ChelmekEngine } from './game/chelmekEngine';

const ChelmekHud = lazy(() =>
  import('./components/ChelmekHud').then((m) => ({ default: m.ChelmekHud })),
);
import {
  clampLookSensitivity,
  loadUserSettings,
  saveUserSettings,
  type QualityProfileId,
  type UserSettings,
} from './game/chelmekSettings';
import type {
  ChelmekWorldData,
  HudSnapshot,
  InputState,
  ToastMessage,
  WeaponId,
} from './game/chelmekTypes';
import {
  ChelmekYoutubeMusic,
  clampLoopRange,
  clampMusicVolume,
  formatMusicTime,
  isValidYoutubeVideoId,
  type YoutubeMusicSnapshot,
} from './game/chelmekYoutubeMusic';

type AppPhase = 'menu' | 'loading' | 'playing' | 'error';

const AGE_STORAGE_KEY = 'chelmek_age_confirmed_v1';

function createEmptyInput(): InputState {
  return {
    mx: 0,
    my: 0,
    gas: 0,
    brake: 0,
    sprint: false,
    jump: false,
    act: false,
    camNext: false,
    timeNext: false,
    lookX: 0,
    lookY: 0,
    fire: false,
    aim: false,
    reload: false,
    bipodToggle: false,
    scopeCycle: false,
    selectWeapon: -1,
    abilityToggle: false,
    jetMissile: false,
    jetDescend: false,
    jetBoost: false,
  };
}

function resetInputInPlace(input: InputState): void {
  input.mx = 0;
  input.my = 0;
  input.gas = 0;
  input.brake = 0;
  input.sprint = false;
  input.jump = false;
  input.act = false;
  input.camNext = false;
  input.timeNext = false;
  input.lookX = 0;
  input.lookY = 0;
  input.fire = false;
  input.aim = false;
  input.reload = false;
  input.bipodToggle = false;
  input.scopeCycle = false;
  input.selectWeapon = -1;
  input.abilityToggle = false;
  input.jetMissile = false;
  input.jetDescend = false;
  input.jetBoost = false;
}

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || (hasTouch && window.innerWidth <= 1024) || window.innerWidth < 768;
}

export function App() {
  const [settings, setSettings] = useState<UserSettings>(loadUserSettings);
  // Keep bearer auth session strictly in React memory (never persisted in Web Storage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [ageConfirmed, setAgeConfirmed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(AGE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [musicMuted, setMusicMuted] = useState<boolean>(() => settings.muted);
  const [showMiniPlayer, setShowMiniPlayer] = useState(false);
  const [musicSnapshot, setMusicSnapshot] = useState<YoutubeMusicSnapshot>(() => ({
    mode: 'idle',
    videoId: settings.ytMusicVideoId,
    videoTitle: 'YouTube',
    currentSec: settings.ytLoopStartSec,
    durationSec: 0,
    startSec: settings.ytLoopStartSec,
    endSec: settings.ytLoopEndSec,
    errorNote: null,
  }));

  const [phase, setPhase] = useState<AppPhase>('menu');
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Przygotowywanie sceny 3D...');
  const [engineBooted, setEngineBooted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [world, setWorld] = useState<ChelmekWorldData | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileViewport);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ChelmekEngine | null>(null);
  const ytMusicRef = useRef<ChelmekYoutubeMusic | null>(null);
  const inputRef = useRef<InputState>(createEmptyInput());
  const bootIdRef = useRef(0);
  const toastIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const authSessionRef = useRef(authSession);
  authSessionRef.current = authSession;
  const musicMutedRef = useRef(musicMuted);
  musicMutedRef.current = musicMuted;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const ageConfirmedRef = useRef(ageConfirmed);
  ageConfirmedRef.current = ageConfirmed;

  const showToast = useCallback((title: string, body: string) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToast({ title, body, id });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, 4200);
  }, []);

  const disposeEngine = useCallback(() => {
    bootIdRef.current += 1;
    const eng = engineRef.current;
    engineRef.current = null;
    if (eng) {
      try {
        eng.dispose();
      } catch {
        // ignore dispose errors
      }
    }
    resetInputInPlace(inputRef.current);
    setEngineBooted(false);
    setContextLost(false);
    setHud(null);
    setWorld(null);
  }, []);

  // Persistent official YouTube IFrame loop player (survives all menu/loading view transitions)
  useEffect(() => {
    const host = ytHostRef.current;
    if (!host) return;
    const cur = settingsRef.current;
    const controller = new ChelmekYoutubeMusic(
      host,
      {
        videoId: cur.ytMusicVideoId,
        startSec: cur.ytLoopStartSec,
        endSec: cur.ytLoopEndSec,
        volume: cur.ytMusicVolume,
        muted: musicMutedRef.current || cur.muted,
      },
      (snap) => {
        setMusicSnapshot(snap);
      },
    );
    ytMusicRef.current = controller;

    if (
      ageConfirmedRef.current &&
      !musicMutedRef.current &&
      !cur.muted &&
      (phaseRef.current === 'menu' || phaseRef.current === 'loading')
    ) {
      controller.start(true);
    }

    return () => {
      controller.dispose();
      ytMusicRef.current = null;
    };
  }, []);

  // Push live YouTube loop/volume/videoId/mute changes to persistent controller
  useEffect(() => {
    ytMusicRef.current?.updateConfig({
      videoId: settings.ytMusicVideoId,
      startSec: settings.ytLoopStartSec,
      endSec: settings.ytLoopEndSec,
      volume: settings.ytMusicVolume,
      muted: musicMuted || settings.muted,
    });
  }, [
    settings.ytMusicVideoId,
    settings.ytLoopStartSec,
    settings.ytLoopEndSec,
    settings.ytMusicVolume,
    settings.muted,
    musicMuted,
  ]);

  // Play ONLY during menu and loading screens; smoothly fade out in 3D gameplay
  useEffect(() => {
    const ctrl = ytMusicRef.current;
    if (!ctrl) return;
    const inMenuOrLoading = phase === 'menu' || phase === 'loading';
    if (inMenuOrLoading && ageConfirmed && !musicMuted && !settings.muted) {
      ctrl.start(false);
    } else if (phase === 'playing') {
      ctrl.fadeOutAndPause(1.8);
    } else if (phase === 'error') {
      ctrl.pauseImmediate();
    }
  }, [phase, ageConfirmed, musicMuted, settings.muted]);

  useEffect(() => {
    const onResize = () => setIsMobile(detectMobileViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      disposeEngine();
    };
  }, [disposeEngine]);

  const autostartAttemptedRef = useRef(false);
  useEffect(() => {
    if (autostartAttemptedRef.current || typeof window === 'undefined') return;
    autostartAttemptedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const charParam = params.get('char');
    if (charParam && isValidCharacterId(charParam)) {
      setSettings((prev) => {
        const next = { ...prev, characterId: charParam };
        settingsRef.current = next;
        saveUserSettings(next);
        return next;
      });
    }
    if (params.get('autostart') === '1' && !authSessionRef.current) {
      setAgeConfirmed(true);
      ageConfirmedRef.current = true;
      try {
        window.sessionStorage.setItem(AGE_STORAGE_KEY, '1');
      } catch {
        // ignore storage errors
      }
      const guestNick = `Gracz_${Math.floor(1000 + Math.random() * 8999)}`;
      const tryAuth = async () => {
        try {
          return await registerAccount(guestNick, 'ChelmekAuto2026!');
        } catch {
          try {
            return await loginAccount(guestNick, 'ChelmekAuto2026!');
          } catch {
            return await loginAccount('TestAuto_1', 'ChelmekAuto2026!');
          }
        }
      };
      void tryAuth()
        .then((session) => {
          setAuthSession(session);
          authSessionRef.current = session;
          setAuthNotice(null);
          const container = containerRef.current;
          if (container) {
            // Defer one tick so state/refs settle before boot
            window.setTimeout(() => {
              if (!engineRef.current && authSessionRef.current) {
                bootEngineRef.current?.();
              }
            }, 50);
          }
        })
        .catch(() => {
          // Ignore silent autostart error; user can log in interactively
        });
    }
  }, []);

  const bootEngineRef = useRef<((overrideQuality?: QualityProfileId) => void) | null>(null);

  const bootEngine = useCallback(
    (overrideQuality?: QualityProfileId) => {
      const container = containerRef.current;
      const session = authSessionRef.current;
      if (!container || !session) return;

      disposeEngine();
      const myBootId = bootIdRef.current;
      const curSettings = settingsRef.current;
      const qualityProfile = overrideQuality ?? curSettings.qualityProfile;

      setErrorMsg(null);
      setContextLost(false);
      setProgress(0.02);
      setStatusText('Inicjalizacja silnika WebGL2 i terenu Chełmka...');
      setPhase('loading');

      if (!musicMutedRef.current && !curSettings.muted) {
        ytMusicRef.current?.start(false);
      }

      void (async () => {
        try {
          const { ChelmekEngine: EngineClass } = await import('./game/chelmekEngine');
          if (bootIdRef.current !== myBootId) return;
          const engine = new EngineClass(
            container,
            inputRef.current,
            {
            onProgress: (p, label) => {
              if (bootIdRef.current !== myBootId) return;
              setProgress(Math.max(0, Math.min(1, p)));
              if (label) setStatusText(label);
            },
            onReady: (loadedWorld) => {
              if (bootIdRef.current !== myBootId) return;
              setWorld(loadedWorld);
              setEngineBooted(true);
              setProgress(1);
              setPhase('playing');
              setShowMiniPlayer(false);
              if (document.activeElement && document.activeElement !== document.body) {
                (document.activeElement as HTMLElement).blur?.();
              }
              window.focus();
              engine.start();
              ytMusicRef.current?.fadeOutAndPause(1.8);
              const snap = engine.getHudSnapshot();
              if (snap) setHud(snap);
            },
            onHud: (snapshot) => {
              if (bootIdRef.current !== myBootId) return;
              setHud(snapshot);
            },
            onToast: (title, body) => {
              if (bootIdRef.current !== myBootId) return;
              showToast(title, body);
            },
            onError: (msg) => {
              if (bootIdRef.current !== myBootId) return;
              disposeEngine();
              ytMusicRef.current?.pauseImmediate();
              setErrorMsg(msg || 'Nieznany błąd inicjalizacji WebGL2.');
              setPhase('error');
            },
            onContextLost: (lost) => {
              if (bootIdRef.current !== myBootId) return;
              setContextLost(lost);
              if (lost) {
                resetInputInPlace(inputRef.current);
              }
            },
            onAuthError: (msg) => {
              if (bootIdRef.current !== myBootId) return;
              setAuthSession(null);
              setAuthNotice(msg || 'Sesja konta wygasła. Zaloguj się ponownie.');
              disposeEngine();
              setPhase('menu');
            },
          },
          {
            qualityProfile,
            muted: curSettings.muted,
            lookSensitivity: curSettings.lookSensitivity,
            authToken: session.token,
            accountNick: session.user.nick,
            characterId: curSettings.characterId,
          },
        );

          engineRef.current = engine;
          engine.start();
        } catch (err) {
          if (bootIdRef.current !== myBootId) return;
          disposeEngine();
          ytMusicRef.current?.pauseImmediate();
          setErrorMsg(err instanceof Error ? err.message : 'Nie udało się uruchomić silnika 3D.');
          setPhase('error');
        }
      })();
    },
    [disposeEngine, showToast],
  );
  bootEngineRef.current = bootEngine;

  const handleConfirmAge = useCallback((withMusic: boolean) => {
    setAgeConfirmed(true);
    try {
      window.sessionStorage.setItem(AGE_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    const nextMuted = !withMusic || settingsRef.current.muted;
    setMusicMuted(nextMuted);
    musicMutedRef.current = nextMuted;
    ytMusicRef.current?.updateConfig({ muted: nextMuted });
    if (!nextMuted) {
      // Trigger directly inside the click gesture so browser autoplay permits audio
      ytMusicRef.current?.start(true);
    }
  }, []);

  const handleToggleIntroMusic = useCallback(() => {
    setMusicMuted((prev) => {
      const next = !prev;
      musicMutedRef.current = next;
      const ctrl = ytMusicRef.current;
      if (ctrl) {
        ctrl.updateConfig({ muted: next || settingsRef.current.muted });
        if (!next && !settingsRef.current.muted && (phaseRef.current === 'menu' || phaseRef.current === 'loading')) {
          ctrl.start(false);
        }
      }
      return next;
    });
  }, []);

  const handleRestartMusicLoop = useCallback(() => {
    setMusicMuted(false);
    musicMutedRef.current = false;
    if (settingsRef.current.muted) {
      setSettings((prev) => {
        const next = { ...prev, muted: false };
        saveUserSettings(next);
        engineRef.current?.setMuted(false);
        return next;
      });
    }
    ytMusicRef.current?.restartLoop();
  }, []);

  const handleAuthSuccess = useCallback((session: AuthSession) => {
    setAuthSession(session);
    setAuthNotice(null);
  }, []);

  const handleLogout = useCallback(() => {
    const token = authSessionRef.current?.token;
    void logoutAccount(token);
    setAuthSession(null);
    setAuthNotice(null);
    disposeEngine();
    setPhase('menu');
  }, [disposeEngine]);

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const clampedLoop =
        patch.ytLoopStartSec !== undefined || patch.ytLoopEndSec !== undefined
          ? clampLoopRange(
              patch.ytLoopStartSec ?? prev.ytLoopStartSec,
              patch.ytLoopEndSec ?? prev.ytLoopEndSec,
            )
          : { startSec: prev.ytLoopStartSec, endSec: prev.ytLoopEndSec };

      const next: UserSettings = {
        ...prev,
        ...patch,
        lookSensitivity:
          patch.lookSensitivity !== undefined
            ? clampLookSensitivity(patch.lookSensitivity)
            : prev.lookSensitivity,
        ytMusicVideoId:
          patch.ytMusicVideoId !== undefined && isValidYoutubeVideoId(patch.ytMusicVideoId)
            ? patch.ytMusicVideoId
            : prev.ytMusicVideoId,
        ytLoopStartSec: clampedLoop.startSec,
        ytLoopEndSec: clampedLoop.endSec,
        ytMusicVolume:
          patch.ytMusicVolume !== undefined
            ? clampMusicVolume(patch.ytMusicVolume)
            : prev.ytMusicVolume,
      };
      saveUserSettings(next);

      const eng = engineRef.current;
      if (eng) {
        if (patch.muted !== undefined) eng.setMuted(next.muted);
        if (patch.qualityProfile !== undefined) eng.setQualityProfile(next.qualityProfile);
        if (patch.lookSensitivity !== undefined) eng.setLookSensitivity(next.lookSensitivity);
      }
      if (patch.muted !== undefined) {
        setMusicMuted(next.muted);
        musicMutedRef.current = next.muted;
      }
      return next;
    });
  }, []);

  const handleStartOrResume = useCallback(() => {
    if (!authSessionRef.current) return;
    if (engineBooted && engineRef.current) {
      resetInputInPlace(inputRef.current);
      if (document.activeElement && document.activeElement !== document.body) {
        (document.activeElement as HTMLElement).blur?.();
      }
      window.focus();
      engineRef.current.setPaused(false);
      setShowMiniPlayer(false);
      setPhase('playing');
      return;
    }
    bootEngine();
  }, [bootEngine, engineBooted]);

  const handleNewSessionChangeCharacter = useCallback(() => {
    disposeEngine();
    setPhase('menu');
  }, [disposeEngine]);

  const handleCancelLoading = useCallback(() => {
    disposeEngine();
    setPhase('menu');
  }, [disposeEngine]);

  const handleRetrySafeLow = useCallback(() => {
    handleUpdateSettings({ qualityProfile: 'low' });
    bootEngine('low');
  }, [bootEngine, handleUpdateSettings]);

  const handlePauseChanged = useCallback((paused: boolean) => {
    if (paused) {
      resetInputInPlace(inputRef.current);
    } else {
      if (document.activeElement && document.activeElement !== document.body) {
        (document.activeElement as HTMLElement).blur?.();
      }
      window.focus();
    }
    engineRef.current?.setPaused(paused);
  }, []);

  const handleReturnToMenu = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    resetInputInPlace(inputRef.current);
    if (engineRef.current && engineBooted) {
      engineRef.current.setPaused(true);
    }
    setPhase('menu');
  }, [engineBooted]);

  const handleAction = useCallback(() => {
    inputRef.current.act = true;
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleCycleTime = useCallback(() => {
    engineRef.current?.cycleTime();
  }, []);

  const handleSelectWeapon = useCallback((id: WeaponId) => {
    engineRef.current?.selectWeapon(id);
  }, []);

  const handleReload = useCallback(() => {
    engineRef.current?.reloadWeapon();
  }, []);

  const handleToggleBipod = useCallback(() => {
    engineRef.current?.toggleBipod();
  }, []);

  const handleCycleScope = useCallback(() => {
    engineRef.current?.cycleScope();
  }, []);

  const handleTeleport = useCallback((x: number, z: number, yaw?: number, label?: string) => {
    engineRef.current?.teleportTo(x, z, yaw, label);
  }, []);

  const handleToggleTerrainDebug = useCallback(() => {
    engineRef.current?.toggleTerrainDebug();
  }, []);

  const handleTriggerAbility = useCallback(() => {
    engineRef.current?.triggerAbility();
  }, []);

  const showTouchControls =
    settings.touchMode === 'show'
      ? true
      : settings.touchMode === 'hide'
        ? false
        : isMobile;

  const inMenuOrLoading = phase === 'menu' || phase === 'loading';
  const showFloatingYtDock =
    inMenuOrLoading &&
    ageConfirmed &&
    musicSnapshot.mode !== 'fallback' &&
    (showMiniPlayer || (musicSnapshot.mode === 'autoplay_blocked' && !musicMuted && !settings.muted));

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0b1014] text-[#f3ead7] select-none">
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full touch-none-zone"
        aria-label="Scena 3D Gminy Chełmek"
      />

      {phase === 'playing' && hud && (
        <Suspense fallback={null}>
          <ChelmekHud
            hud={hud}
            toast={toast}
            world={world}
            inputRef={inputRef}
            isMobile={isMobile}
            showTouchControls={showTouchControls}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onPauseChanged={handlePauseChanged}
            onReturnToMenu={handleReturnToMenu}
            onLogout={handleLogout}
            onAction={handleAction}
            onCycleCamera={handleCycleCamera}
            onCycleTime={handleCycleTime}
            onSelectWeapon={handleSelectWeapon}
            onReload={handleReload}
            onToggleBipod={handleToggleBipod}
            onCycleScope={handleCycleScope}
            onTeleport={handleTeleport}
            onToggleTerrainDebug={handleToggleTerrainDebug}
            onTriggerAbility={handleTriggerAbility}
          />
        </Suspense>
      )}

      {phase === 'playing' && contextLost && (
        <div
          role="alert"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#07090c]/88 p-4"
        >
          <div className="max-w-sm w-full rounded-lg border border-[#c6a66b]/50 bg-[#0e1116] p-5 text-center space-y-3 shadow-2xl">
            <h2 className="font-display text-lg font-bold text-[#edf0f2]">
              Przerwano kontekst WebGL
            </h2>
            <p className="text-xs text-[#9ca6b1] leading-relaxed">
              Układ graficzny zresetował scenę 3D. Możesz poczekać na przywrócenie lub uruchomić ją ponownie.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => bootEngine()}
                className="flex-1 min-h-[42px] rounded-md bg-[#bd453e] hover:bg-[#cf4e46] px-3 py-2 text-xs font-extrabold text-[#edf0f2] cursor-pointer"
              >
                Uruchom ponownie
              </button>
              <button
                type="button"
                onClick={handleRetrySafeLow}
                className="flex-1 min-h-[42px] rounded-md border border-[#2b323b] bg-[#13171c] hover:bg-[#1d242d] px-3 py-2 text-xs font-bold text-[#d5dce2] cursor-pointer"
              >
                Profil Niska
              </button>
            </div>
          </div>
        </div>
      )}

      {(phase === 'menu' || phase === 'loading') && (
        <LoadingOverlay
          phase={phase}
          progress={progress}
          statusText={statusText}
          engineBooted={engineBooted}
          settings={settings}
          authSession={authSession}
          authNotice={authNotice}
          ageConfirmed={ageConfirmed}
          musicMuted={musicMuted}
          musicSnapshot={musicSnapshot}
          showMiniPlayer={showMiniPlayer}
          onConfirmAge={handleConfirmAge}
          onToggleIntroMusic={handleToggleIntroMusic}
          onToggleMiniPlayer={() => setShowMiniPlayer((v) => !v)}
          onRestartMusicLoop={handleRestartMusicLoop}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          onUpdateSettings={handleUpdateSettings}
          onStartOrResume={handleStartOrResume}
          onNewSessionChangeCharacter={handleNewSessionChangeCharacter}
          onCancelLoading={handleCancelLoading}
          onRetrySafeLow={handleRetrySafeLow}
        />
      )}

      {phase === 'error' && (
        <WebglErrorScreen
          errorMsg={errorMsg ?? 'Nie udało się uruchomić kontekstu WebGL2.'}
          onRetry={() => bootEngine()}
          onRetryLow={handleRetrySafeLow}
          onReturnToMenu={() => {
            disposeEngine();
            setErrorMsg(null);
            setPhase('menu');
          }}
        />
      )}

      {/* Persistent YouTube IFrame container: kept mounted (never display:none) so menu/loading loop stays seamless */}
      <div
        className={
          showFloatingYtDock
            ? 'fixed bottom-3 right-3 z-[60] w-[252px] rounded-lg border border-[#c6a66b]/45 bg-[#0e1116] shadow-2xl overflow-hidden'
            : 'fixed -bottom-[260px] -right-[260px] w-[200px] h-[112px] opacity-0 pointer-events-none overflow-hidden'
        }
        aria-hidden={!showFloatingYtDock}
      >
        {showFloatingYtDock && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[#28303b] bg-[#13171c] text-[10.5px]">
            <span className="font-mono-tabular text-[#c6a66b] font-bold truncate">
              {musicSnapshot.mode === 'autoplay_blocked'
                ? 'Kliknij Play (YouTube)'
                : `YT · ${formatMusicTime(settings.ytLoopStartSec)}–${formatMusicTime(settings.ytLoopEndSec)}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowMiniPlayer(false);
                if (musicSnapshot.mode === 'autoplay_blocked') {
                  setMusicMuted(true);
                  musicMutedRef.current = true;
                }
              }}
              aria-label="Ukryj podgląd YouTube"
              className="w-6 h-6 rounded flex items-center justify-center text-[#9ca6b1] hover:text-[#edf0f2] hover:bg-[#222933] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div
          ref={ytHostRef}
          className={showFloatingYtDock ? 'w-full aspect-video bg-black' : 'w-[200px] h-[112px]'}
        />
      </div>
      <OfflineIndicator />
    </div>
  );
}

export default App;
