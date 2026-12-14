import { Suspense, lazy, useEffect, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  AlertCircle,
  Compass,
  Eye,
  EyeOff,
  Gamepad2,
  Gauge,
  GitBranch,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Music,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from './LucideIcons';
const ConnectorStudioModal = lazy(() =>
  import('./ConnectorStudioModal').then((m) => ({ default: m.ConnectorStudioModal })),
);
import {
  loginAccount,
  registerAccount,
  validateNickInput,
  validatePasswordInput,
  type AuthSession,
} from '../game/chelmekAuth';
import {
  CHARACTER_LIST,
  CHARACTER_SPECS,
  normalizeCharacterId,
  type CharacterId,
} from '../game/chelmekCharacters';
import { isStaticHost, resolvePublicAssetUrl } from '../game/chelmekAssetUrl';
import { preloadAllCharacterGlbs } from '../game/chelmekGlbCharacterRig';
import { INTRO_TRACK_TITLE } from '../game/chelmekIntroMusic';
import {
  QUALITY_PROFILE_OPTIONS,
  type TouchControlsMode,
  type UserSettings,
} from '../game/chelmekSettings';
import {
  DEFAULT_YT_LOOP_END,
  DEFAULT_YT_LOOP_START,
  DEFAULT_YT_VIDEO_ID,
  FALLBACK_MAX_DURATION,
  formatMusicTime,
  formatYoutubeUrl,
  MIN_YT_LOOP_LEN,
  parseYoutubeVideoId,
  type YoutubeMusicSnapshot,
} from '../game/chelmekYoutubeMusic';
const CharacterPreviewStage = lazy(() =>
  import('./CharacterPreviewStage').then((m) => ({ default: m.CharacterPreviewStage })),
);

interface LoadingOverlayProps {
  phase: 'menu' | 'loading';
  progress: number;
  statusText: string;
  engineBooted: boolean;
  settings: UserSettings;
  authSession: AuthSession | null;
  authNotice: string | null;
  ageConfirmed: boolean;
  musicMuted: boolean;
  musicSnapshot: YoutubeMusicSnapshot;
  showMiniPlayer: boolean;
  onConfirmAge: (withMusic: boolean) => void;
  onToggleIntroMusic: () => void;
  onToggleMiniPlayer: () => void;
  onRestartMusicLoop: () => void;
  onAuthSuccess: (session: AuthSession) => void;
  onLogout: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStartOrResume: () => void;
  onNewSessionChangeCharacter: () => void;
  onCancelLoading: () => void;
  onRetrySafeLow: () => void;
}

const TOUCH_OPTIONS: Array<{ id: TouchControlsMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'show', label: 'Pokaż' },
  { id: 'hide', label: 'Ukryj' },
];

const STAT_SEGMENTS = [1, 2, 3, 4, 5] as const;

export const CHELMEK_ART = {
  // Official 3D Coat of Arms relief of Chełmek (stag antlers, cogwheel, shoemaker's boot)
  EMBLEM_3D: resolvePublicAssetUrl('assets/aistudio/67b50fb0-f64d-11f1-a4c3-012e9b964398__1__7417984f.webp'),
  // Cinematic dusk panorama over Przemsza river, highway police chase & illuminated roadside Chełmek monument
  RIVER_VISTA: resolvePublicAssetUrl('assets/aistudio/88ad9cf0-f64d-11f1-a4c3-012e9b964398_f2b08340.jpg'),
  // Rain-slicked cobblestone street at night, glowing Chełmek Szpont neon & town crest
  RAIN_STREET_JPG: resolvePublicAssetUrl('assets/aistudio/88abef40-f64d-11f1-a4c3-012e9b964398_990b1298.jpg'),
  // Legacy icons
  ICON_PNG: resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_f3037ab8.png'),
  ICON_JPG: resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_099f2234.jpg'),
} as const;

interface NoirSlide {
  index: string;
  subject: string;
  location: string;
  quote: string;
  accent: string;
  bgGradient: string;
  photoUrl: string;
  photoAlt: string;
  objectPosition: string;
}

const NOIR_LOADING_SLIDES: readonly NoirSlide[] = [
  {
    index: 'AKTA 01',
    subject: 'DOLINA PRZEMSZY · POŚCIG',
    location: 'Trasa Wojewódzka 933 · Most nad Przemszą',
    quote: '„Ciemne chmury nad doliną, ryk silnika na mokrej nawierzchni i policyjne syreny odbijające się od wody.”',
    accent: '#f59e0b',
    bgGradient: 'radial-gradient(ellipse at 40% 35%, rgba(245,158,11,0.20), rgba(7,9,12,0.92) 75%)',
    photoUrl: CHELMEK_ART.RIVER_VISTA,
    photoAlt: 'Dolina rzeki Przemszy w Chełmku o zmierzchu, pościg policyjny i podświetlony herb gminy przy trasie',
    objectPosition: '50% 40%',
  },
  {
    index: 'AKTA 02',
    subject: 'STARE MIASTO · CHEŁMEK SZPONT',
    location: 'ul. Krakowska · Rynek Miejski · Nocny deszcz',
    quote: '„Mokry bruk, lśniący neon szewskiej tradycji BATA i cienie przemykające w świetle sodowych latarni.”',
    accent: '#bd453e',
    bgGradient: 'radial-gradient(ellipse at 50% 40%, rgba(189,69,62,0.22), rgba(7,9,12,0.92) 75%)',
    photoUrl: CHELMEK_ART.RAIN_STREET_JPG,
    photoAlt: 'Mokra brukowana ulica w Chełmku nocą, neon Chełmek Szpont, oświetlony herb i radiowóz w tle',
    objectPosition: '50% 50%',
  },
  {
    index: 'AKTA 03',
    subject: 'HERB GMINY CHEŁMEK · 32-660',
    location: 'Północno-zachodnia Małopolska · Ziemia Oświęcimska',
    quote: '„Czarny jeleń na czerwonym tle, koło zębate i trzewik. Historia fabryki obuwia zaklęta w surowym reliefie.”',
    accent: '#c6a66b',
    bgGradient: 'radial-gradient(ellipse at 50% 50%, rgba(198,166,107,0.24), rgba(6,8,11,0.94) 75%)',
    photoUrl: CHELMEK_ART.EMBLEM_3D,
    photoAlt: 'Trójwymiarowy herb gminy Chełmek z porożem jelenia, kołem zębatym i szewskim trzewikiem',
    objectPosition: '50% 50%',
  },
  {
    index: 'AKTA 04',
    subject: 'IRON MAN · MARK VII',
    location: 'Wzgórze Skała (293 m n.p.m.) · Pułap 300 m AGL',
    quote: '„Złoto-czerwony pancerz Stark Industries, stabilizatory repulsora w dłoniach i ponaddźwiękowe dysze Macha.”',
    accent: '#38bdf8',
    bgGradient: 'radial-gradient(ellipse at 60% 30%, rgba(56,189,248,0.22), rgba(7,9,12,0.92) 75%)',
    photoUrl: CHELMEK_ART.RIVER_VISTA,
    photoAlt: 'Widok z wysokości przelotowej na dolinę Przemszy i panoramę Chełmka',
    objectPosition: '50% 25%',
  },
  {
    index: 'AKTA 05',
    subject: 'HISTORIA PRZEMYSŁOWA · FABRYKA BATA',
    location: 'Aleja Parkowa · Zabudowa osiedla fabrycznego',
    quote: '„W 1931 roku czeski magnat Tomáš Baťa stworzył tu modernistyczne miasto-ogród. Dzisiaj te same ulice żyją własnym życiem.”',
    accent: '#10b981',
    bgGradient: 'radial-gradient(ellipse at 35% 45%, rgba(16,185,129,0.20), rgba(7,9,12,0.92) 75%)',
    photoUrl: CHELMEK_ART.RAIN_STREET_JPG,
    photoAlt: 'Mroczna ulica z klimatycznym oświetleniem w stylu neo-noir',
    objectPosition: '50% 50%',
  },
];

function SettingsControlsGrid({
  settings,
  musicSnapshot,
  showMiniPlayer,
  onUpdateSettings,
  onToggleMiniPlayer,
  onRestartMusicLoop,
}: {
  settings: UserSettings;
  musicSnapshot: YoutubeMusicSnapshot;
  showMiniPlayer: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onToggleMiniPlayer: () => void;
  onRestartMusicLoop: () => void;
}) {
  const activeQuality = QUALITY_PROFILE_OPTIONS.find((q) => q.id === settings.qualityProfile);
  const [urlDraft, setUrlDraft] = useState<string>(() => formatYoutubeUrl(settings.ytMusicVideoId));
  const [urlError, setUrlError] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);

  useEffect(() => {
    setUrlDraft(formatYoutubeUrl(settings.ytMusicVideoId));
    setUrlError(null);
  }, [settings.ytMusicVideoId]);

  const sliderMax = Math.max(
    settings.ytLoopEndSec + 10,
    musicSnapshot.durationSec > MIN_YT_LOOP_LEN + 2
      ? musicSnapshot.durationSec
      : FALLBACK_MAX_DURATION,
  );
  const loopLen = Math.max(MIN_YT_LOOP_LEN, settings.ytLoopEndSec - settings.ytLoopStartSec);
  const startPct = Math.max(0, Math.min(100, (settings.ytLoopStartSec / sliderMax) * 100));
  const widthPct = Math.max(2, Math.min(100 - startPct, (loopLen / sliderMax) * 100));
  const playheadPct = Math.max(0, Math.min(100, (musicSnapshot.currentSec / sliderMax) * 100));

  const applyYoutubeLink = () => {
    const parsedId = parseYoutubeVideoId(urlDraft);
    if (!parsedId) {
      setUrlError('Wklej poprawny link https://youtube.com/... lub 11-znakowe ID filmu.');
      return;
    }
    setUrlError(null);
    onUpdateSettings({ ytMusicVideoId: parsedId });
  };

  const resetDefaultYoutube = () => {
    setUrlError(null);
    setUrlDraft(formatYoutubeUrl(DEFAULT_YT_VIDEO_ID));
    onUpdateSettings({
      ytMusicVideoId: DEFAULT_YT_VIDEO_ID,
      ytLoopStartSec: DEFAULT_YT_LOOP_START,
      ytLoopEndSec: DEFAULT_YT_LOOP_END,
    });
  };

  return (
    <div className="space-y-3 text-left">
      <div>
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1] mb-1.5">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#c6a66b]" />
            Jakość grafiki
          </span>
          <span className="text-[11px] font-semibold normal-case text-[#8398a8]">
            {activeQuality?.label}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {QUALITY_PROFILE_OPTIONS.map((opt) => {
            const active = settings.qualityProfile === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ qualityProfile: opt.id })}
                aria-pressed={active}
                className={`min-h-[42px] rounded-md px-2 py-1.5 text-[11px] font-bold border transition cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                  opt.id === 'auto' ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  active
                    ? 'bg-[#bd453e] text-[#edf0f2] border-[#bd453e]'
                    : 'bg-[#13171c] text-[#d5dce2] border-[#2b323b] hover:border-[#4b5563]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {activeQuality && (
          <p className="mt-1.5 text-[11px] text-[#9ca6b1]">{activeQuality.hint}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[#2b323b]">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1] mb-1.5">
            Dźwięk
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ muted: !settings.muted })}
            aria-pressed={settings.muted}
            className={`w-full min-h-[42px] rounded-md px-3 py-1.5 text-xs font-bold border inline-flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
              settings.muted
                ? 'bg-[#bd453e]/20 text-[#f3b4b0] border-[#bd453e]/60'
                : 'bg-[#191e24] text-[#edf0f2] border-[#2b323b] hover:border-[#4b5563]'
            }`}
          >
            {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#c6a66b]" />}
            {settings.muted ? 'Wyciszony' : 'Dźwięk włączony'}
          </button>
        </div>

        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1] mb-1.5">
            <Gamepad2 className="w-3.5 h-3.5 text-[#8398a8]" />
            Sterowanie dotykowe
          </div>
          <div className="grid grid-cols-3 gap-1">
            {TOUCH_OPTIONS.map((t) => {
              const active = settings.touchMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({ touchMode: t.id })}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-md px-2 py-1 text-[11px] font-bold border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                    active
                      ? 'bg-[#8398a8] text-[#0b0d10] border-[#8398a8]'
                      : 'bg-[#13171c] text-[#d5dce2] border-[#2b323b] hover:border-[#4b5563]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[#2b323b]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1] mb-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#8398a8]" />
            Licznik FPS w grze
          </div>
          <button
            type="button"
            data-testid="menu-fps-toggle"
            onClick={() => onUpdateSettings({ showFps: !settings.showFps })}
            aria-pressed={settings.showFps}
            className={`w-full min-h-[42px] rounded-md px-3 py-1.5 text-xs font-bold border inline-flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
              settings.showFps
                ? 'bg-[#191e24] text-[#edf0f2] border-[#8398a8]/70'
                : 'bg-[#13171c] text-[#9ca6b1] border-[#2b323b] hover:border-[#4b5563]'
            }`}
          >
            <Gauge className="w-4 h-4" />
            {settings.showFps ? 'Widoczny w rogu HUD' : 'Ukryty'}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1] mb-1.5">
            <span>Czułość kamery</span>
            <span className="font-mono-tabular text-[#edf0f2]">{settings.lookSensitivity.toFixed(1)}×</span>
          </div>
          <div className="min-h-[42px] rounded-md bg-[#13171c] border border-[#2b323b] px-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  lookSensitivity: Math.max(0.5, Number((settings.lookSensitivity - 0.1).toFixed(1))),
                })
              }
              aria-label="Zmniejsz czułość kamery"
              className="w-7 h-7 rounded bg-[#191e24] hover:bg-[#242b33] text-[#edf0f2] text-sm font-bold leading-none cursor-pointer"
            >
              −
            </button>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={settings.lookSensitivity}
              onChange={(e) => onUpdateSettings({ lookSensitivity: Number(e.target.value) })}
              aria-label="Czułość obrotu kamery"
              data-testid="menu-sensitivity-slider"
              className="flex-1 accent-[#bd453e] cursor-pointer"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  lookSensitivity: Math.min(2.0, Number((settings.lookSensitivity + 0.1).toFixed(1))),
                })
              }
              aria-label="Zwiększ czułość kamery"
              className="w-7 h-7 rounded bg-[#191e24] hover:bg-[#242b33] text-[#edf0f2] text-sm font-bold leading-none cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* Official YouTube IFrame Soundtrack Loop Trimmer (Menu & Loading only) */}
      <div className="pt-3 border-t border-[#2b323b] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1]">
          <span className="inline-flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-[#c6a66b]" />
            Ścieżka YouTube · menu i ładowanie
          </span>
          <span className="font-mono-tabular text-[11px] normal-case text-[#c6a66b]">
            {formatMusicTime(settings.ytLoopStartSec)} – {formatMusicTime(settings.ytLoopEndSec)} ({loopLen}s)
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-1.5">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => {
              setUrlDraft(e.target.value);
              if (urlError) setUrlError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyYoutubeLink();
              }
            }}
            placeholder="https://m.youtube.com/watch?v=6VewzN781wQ"
            aria-label="Link YouTube do ścieżki dźwiękowej"
            className="flex-1 min-w-0 min-h-[40px] rounded-md bg-[#0b0d10] border border-[#2b323b] px-2.5 py-1.5 text-xs text-[#edf0f2] placeholder:text-[#5c6672] focus:outline-none focus:border-[#c6a66b]"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={applyYoutubeLink}
              className="min-h-[40px] px-3 rounded-md bg-[#bd453e] hover:bg-[#cf4e46] text-[#edf0f2] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Zastosuj
            </button>
            <button
              type="button"
              onClick={resetDefaultYoutube}
              title="Przywróć domyślny link i wycinek 0:18–0:52"
              className="min-h-[40px] px-2.5 rounded-md border border-[#2b323b] bg-[#13171c] hover:border-[#4b5563] text-[#c7cfd6] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Domyślny
            </button>
          </div>
        </div>

        {urlError && (
          <p role="alert" className="text-[11px] text-[#f3b4b0]">
            {urlError}
          </p>
        )}

        {/* Visual snippet bar across track duration */}
        <div className="relative h-2 w-full rounded-[2px] bg-[#0b0d10] border border-[#2b323b] overflow-hidden" aria-hidden="true">
          <div
            className="absolute inset-y-0 bg-[#c6a66b]/55 border-x border-[#c6a66b]"
            style={{ left: `${startPct}%`, width: `${widthPct}%` }}
          />
          {musicSnapshot.mode === 'playing' && (
            <div
              className="absolute inset-y-0 w-0.5 bg-[#edf0f2]"
              style={{ left: `${playheadPct}%` }}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9ca6b1]">
              <span>Początek</span>
              <span className="font-mono-tabular text-[#edf0f2] font-semibold">
                {formatMusicTime(settings.ytLoopStartSec)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, sliderMax - MIN_YT_LOOP_LEN)}
              step={1}
              value={settings.ytLoopStartSec}
              onChange={(e) => {
                const nextStart = Number(e.target.value);
                const nextEnd = Math.max(nextStart + MIN_YT_LOOP_LEN, settings.ytLoopEndSec);
                onUpdateSettings({ ytLoopStartSec: nextStart, ytLoopEndSec: Math.min(sliderMax, nextEnd) });
              }}
              aria-label="Początek zapętlonego fragmentu YouTube"
              className="w-full accent-[#c6a66b] cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9ca6b1]">
              <span>Koniec</span>
              <span className="font-mono-tabular text-[#edf0f2] font-semibold">
                {formatMusicTime(settings.ytLoopEndSec)}
              </span>
            </div>
            <input
              type="range"
              min={MIN_YT_LOOP_LEN}
              max={sliderMax}
              step={1}
              value={settings.ytLoopEndSec}
              onChange={(e) => {
                const nextEnd = Number(e.target.value);
                const nextStart = Math.min(settings.ytLoopStartSec, nextEnd - MIN_YT_LOOP_LEN);
                onUpdateSettings({ ytLoopStartSec: Math.max(0, nextStart), ytLoopEndSec: nextEnd });
              }}
              aria-label="Koniec zapętlonego fragmentu YouTube"
              className="w-full accent-[#c6a66b] cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9ca6b1]">
              <span>Głośność muzyki</span>
              <span className="font-mono-tabular text-[#edf0f2] font-semibold">
                {Math.round(settings.ytMusicVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.ytMusicVolume * 100)}
              onChange={(e) => onUpdateSettings({ ytMusicVolume: Number(e.target.value) / 100 })}
              aria-label="Głośność muzyki z YouTube"
              className="w-full accent-[#bd453e] cursor-pointer"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onRestartMusicLoop}
              className="min-h-[38px] px-2.5 rounded-md border border-[#2b323b] bg-[#13171c] hover:border-[#c6a66b]/60 text-[11px] font-bold text-[#edf0f2] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3 h-3 text-[#c6a66b] fill-current" />
              Odsłuchaj od startu
            </button>
            <button
              type="button"
              onClick={onToggleMiniPlayer}
              aria-pressed={showMiniPlayer}
              className={`min-h-[38px] px-2.5 rounded-md border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                showMiniPlayer
                  ? 'border-[#c6a66b] bg-[#191e24] text-[#edf0f2]'
                  : 'border-[#2b323b] bg-[#13171c] text-[#9ca6b1] hover:text-[#edf0f2]'
              }`}
            >
              {showMiniPlayer ? 'Ukryj podgląd YT' : 'Pokaż podgląd YT'}
            </button>
          </div>

          <span className="text-[10.5px] font-mono-tabular text-[#7f8a96]">
            {musicSnapshot.mode === 'fallback'
              ? `Tryb zapasowy: ${INTRO_TRACK_TITLE}`
              : musicSnapshot.durationSec > 0
                ? `Długość filmu: ${formatMusicTime(musicSnapshot.durationSec)}`
                : `ID: ${settings.ytMusicVideoId}`}
          </span>
        </div>

        {musicSnapshot.errorNote && (
          <p className="text-[11px] text-[#e4c48a] leading-snug">{musicSnapshot.errorNote}</p>
        )}
      </div>

      <div className="pt-2.5 border-t border-[#2b323b] flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#9ca6b1]">
          Pipeline 3D i 15 repozytoriów GitHub
        </span>
        <button
          type="button"
          data-testid="open-connector-studio-menu"
          onClick={() => setStudioOpen(true)}
          className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#c6a66b]/55 bg-[#13171c] hover:bg-[#191e24] text-xs font-bold text-[#edf0f2] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <GitBranch className="w-3.5 h-3.5 text-[#c6a66b]" />
          Konektory GitHub i Studio 3D
        </button>
      </div>

      {studioOpen && (
        <Suspense fallback={null}>
          <ConnectorStudioModal open={studioOpen} onClose={() => setStudioOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}

const SZPONT_ICON_PNG = resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_f3037ab8.png');
const SZPONT_ICON_JPG = resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_099f2234.jpg');

function SzpontEmblem({
  className = 'w-12 h-12',
  alt = 'Oficjalny trójwymiarowy herb Gminy Chełmek',
  glow = false,
}: {
  className?: string;
  alt?: string;
  glow?: boolean;
}) {
  const [src, setSrc] = useState<string>(CHELMEK_ART.EMBLEM_3D);
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {glow && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] rounded-full object-contain opacity-45 blur-2xl"
        />
      )}
      <div className="relative h-full w-full overflow-hidden rounded-[24%] ring-1 ring-white/20 shadow-[0_16px_38px_rgba(0,0,0,0.7)] bg-[#0b1014]/70">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => {
            if (src === (CHELMEK_ART.EMBLEM_3D as string)) setSrc(CHELMEK_ART.ICON_PNG);
            else if (src === (CHELMEK_ART.ICON_PNG as string)) setSrc(CHELMEK_ART.ICON_JPG);
            else setFailed(true);
          }}
          className="h-full w-full object-contain p-1 scale-[1.04]"
        />
      </div>
    </div>
  );
}

export function LoadingOverlay({
  phase,
  progress,
  statusText,
  engineBooted,
  settings,
  authSession,
  authNotice,
  ageConfirmed,
  musicMuted,
  musicSnapshot,
  showMiniPlayer,
  onConfirmAge,
  onToggleIntroMusic,
  onToggleMiniPlayer,
  onRestartMusicLoop,
  onAuthSuccess,
  onLogout,
  onUpdateSettings,
  onStartOrResume,
  onNewSessionChangeCharacter,
  onCancelLoading,
  onRetrySafeLow,
}: LoadingOverlayProps) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  const selectedCharId: CharacterId = normalizeCharacterId(settings.characterId);
  const selectedChar = CHARACTER_SPECS[selectedCharId];

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [nickInput, setNickInput] = useState('');
  const [passInput, setPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [loadingElapsedSec, setLoadingElapsedSec] = useState(0);
  const [slideIdx, setSlideIdx] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    preloadAllCharacterGlbs();
  }, []);

  useEffect(() => {
    if (phase !== 'loading') {
      setLoadingElapsedSec(0);
      return;
    }
    setSettingsOpen(false);
    const charStart = CHARACTER_LIST.findIndex((c) => c.id === selectedCharId);
    setSlideIdx(charStart >= 0 ? charStart : 0);
    const startAt = Date.now();
    setLoadingElapsedSec(0);
    const id = window.setInterval(() => {
      setLoadingElapsedSec(Math.floor((Date.now() - startAt) / 1000));
    }, 1000);
    const slideTimer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % NOIR_LOADING_SLIDES.length);
    }, 4500);
    return () => {
      window.clearInterval(id);
      window.clearInterval(slideTimer);
    };
  }, [phase, selectedCharId]);

  useEffect(() => {
    if (isStaticHost()) return;
    let cancelled = false;
    fetch('/api/online')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { playersOnline?: number } | null) => {
        if (!cancelled && data && typeof data.playersOnline === 'number') {
          setOnlineCount(data.playersOnline);
        }
      })
      .catch(() => {
        // ignore online count fetch error
      });
    return () => {
      cancelled = true;
    };
  }, [authSession]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setAuthError(null);

    const nickErr = validateNickInput(nickInput);
    if (nickErr) {
      setAuthError(nickErr);
      return;
    }
    const passErr = validatePasswordInput(passInput);
    if (passErr) {
      setAuthError(passErr);
      return;
    }
    if (authTab === 'register' && passInput !== confirmPassInput) {
      setAuthError('Wpisane hasła nie są identyczne.');
      return;
    }

    setSubmitting(true);
    try {
      const cleanNick = nickInput.trim().replace(/\s+/g, ' ');
      const isStatic = isStaticHost();
      let session;
      if (isStatic) {
        const uid = `u_${cleanNick.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Math.abs(cleanNick.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0))}`;
        session = {
          token: `static_jwt_${uid}_${Date.now()}`,
          user: { id: uid, nick: cleanNick },
        };
      } else {
        session =
          authTab === 'register'
            ? await registerAccount(nickInput, passInput)
            : await loginAccount(nickInput, passInput);
      }
      setPassInput('');
      setConfirmPassInput('');
      onAuthSuccess(session);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nie udało się uwierzytelnić konta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRosterKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const curIdx = CHARACTER_LIST.findIndex((c) => c.id === selectedCharId);
    const nextIdx =
      e.key === 'ArrowDown'
        ? (curIdx + 1) % CHARACTER_LIST.length
        : (curIdx - 1 + CHARACTER_LIST.length) % CHARACTER_LIST.length;
    onUpdateSettings({ characterId: CHARACTER_LIST[nextIdx].id });
  };

  const displayError = authError || authNotice;

  const loopLabel = `${formatMusicTime(settings.ytLoopStartSec)}–${formatMusicTime(settings.ytLoopEndSec)}`;
  const activeTrackLabel =
    musicSnapshot.mode === 'fallback'
      ? `Zapas · ${INTRO_TRACK_TITLE}`
      : `YT · ${loopLabel}`;

  const musicToggleButton = (
    <button
      type="button"
      data-testid="intro-music-toggle"
      onClick={onToggleIntroMusic}
      aria-pressed={!musicMuted}
      title={musicMuted ? 'Włącz muzykę menu i ładowania' : `Wycisz: ${activeTrackLabel}`}
      className={`min-h-[42px] px-3 py-1.5 rounded-md border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
        musicMuted
          ? 'bg-[#13171c] border-[#2b323b] text-[#9ca6b1] hover:border-[#4b5563] hover:text-[#edf0f2]'
          : 'bg-[#181d24] border-[#c6a66b]/55 text-[#edf0f2] hover:border-[#c6a66b]'
      }`}
    >
      {musicMuted ? (
        <VolumeX className="w-3.5 h-3.5 text-[#7f8a96]" />
      ) : (
        <Music className="w-3.5 h-3.5 text-[#c6a66b]" />
      )}
      <span className="hidden sm:inline font-mono-tabular">
        {musicMuted ? 'Muzyka: WYŁ' : activeTrackLabel}
      </span>
      <span className="sm:hidden">{musicMuted ? 'WYŁ' : 'Muzyka'}</span>
    </button>
  );

  // 0. Mature 18+ Noir Entry Gate (unlocks Web Audio + intro theme on first click)
  if (!ageConfirmed && phase === 'menu' && !engineBooted) {
    return (
      <div
        data-testid="age-gate-screen"
        className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[#07090c] text-[#edf0f2] overflow-y-auto scroll-modal-y"
      >
        {/* Fullscreen Cinematic Vista Background */}
        <img
          src={CHELMEK_ART.RIVER_VISTA}
          alt="Dolina rzeki Przemszy w Chełmku o zmierzchu z widokiem na most i zarys miasta"
          referrerPolicy="no-referrer"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-85 scale-105 transition-transform duration-1000"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-gradient-to-t from-[#07090c] via-[#07090c]/55 to-[#07090c]/75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-radial from-transparent via-[#07090c]/40 to-[#07090c]/90"
        />

        <div className="relative z-10 w-full max-w-lg rounded-2xl border border-[#c6a66b]/40 bg-[#0c1015]/90 backdrop-blur-xl p-7 sm:p-9 text-center shadow-[0_25px_60px_rgba(0,0,0,0.9)] space-y-6 my-auto overflow-hidden">
          <div className="relative flex flex-col items-center gap-3.5">
            <SzpontEmblem className="w-28 h-28 sm:w-32 sm:h-32" glow />
            <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-[#bd453e]/20 border border-[#bd453e]/50 text-[#fca5a5] font-mono-tabular text-[11px] font-bold tracking-[0.16em]">
              <ShieldAlert className="w-3.5 h-3.5 text-[#ef4444]" />
              <span>18+ · TREŚĆ DLA DOROSŁYCH · THRILLER NOIR</span>
            </div>
          </div>

          <div className="relative space-y-1.5">
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#edf0f2] drop-shadow-md">
              CHEŁMEK EXPLORE
            </h1>
            <div className="text-xs font-bold tracking-[0.18em] text-[#c6a66b] uppercase">
              Chełmek Szpont · Edycja Neo-Noir · 32-660
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#cbd5e1] leading-relaxed">
            Swobodna eksploracja otwartego świata 3D: pościgi policyjne, dynamiczny ruch miejski,
            moce Neo (Matrix), Wonder Woman oraz zbroja Iron Mana Mark VII na realistycznym terenie gminy Chełmek.
            Wszystkie postacie i zdarzenia są fikcyjne.
          </p>

          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              data-testid="age-confirm-btn"
              onClick={() => onConfirmAge(true)}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#bd453e] via-[#c6443c] to-[#e15249] hover:brightness-110 active:scale-[0.99] px-5 py-3 text-sm font-extrabold tracking-wide text-[#ffffff] transition shadow-[0_8px_24px_rgba(189,69,62,0.45)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#edf0f2]"
            >
              <Music className="w-4 h-4 shrink-0" />
              <span>Potwierdzam, mam 18 lat — wejdź do gry</span>
            </button>

            <button
              type="button"
              data-testid="age-confirm-muted-btn"
              onClick={() => onConfirmAge(false)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#2b3542] bg-[#12161d]/85 hover:bg-[#1a212b] px-4 py-2 text-xs font-bold text-[#94a3b8] hover:text-[#edf0f2] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
            >
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
              <span>Wejdź bez muzyki wstępnej</span>
            </button>
          </div>

          <p className="text-[10.5px] font-mono-tabular text-[#64748b] tracking-wide">
            Pętla ścieżki dźwiękowej: YouTube ({loopLabel}) · zapasowo {INTRO_TRACK_TITLE}
          </p>
        </div>
      </div>
    );
  }

  // 1. Fullscreen Cinematic Noir Loading Screen (Cross-fading artworks + Bottom-Right Corner Progress Dock)
  if (phase === 'loading') {
    const slide = NOIR_LOADING_SLIDES[slideIdx % NOIR_LOADING_SLIDES.length];
    return (
      <div
        data-testid="noir-loading-screen"
        className="fixed inset-0 z-50 flex flex-col justify-between bg-[#07090c] text-[#edf0f2] overflow-hidden select-none"
      >
        {/* Fullscreen Cross-fading Slideshow Layer */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {NOIR_LOADING_SLIDES.map((s, idx) => {
            const isCurrent = idx === slideIdx % NOIR_LOADING_SLIDES.length;
            return (
              <div
                key={s.index}
                className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                  isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0'
                }`}
              >
                <img
                  src={s.photoUrl}
                  alt={s.photoAlt}
                  referrerPolicy="no-referrer"
                  style={{ objectPosition: s.objectPosition }}
                  className={`h-full w-full object-cover transition-transform duration-[7000ms] ease-out ${
                    isCurrent ? 'scale-105' : 'scale-100'
                  }`}
                />
                <div
                  className="absolute inset-0"
                  style={{ backgroundImage: s.bgGradient }}
                />
              </div>
            );
          })}
          {/* Subtle cinematic vignettes */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#07090c]/90 via-transparent to-[#07090c]/70 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#07090c]/70 via-transparent to-[#07090c]/70 pointer-events-none"
          />
        </div>

        {/* Minimalist Top Bar */}
        <header className="relative z-20 flex items-center justify-between gap-3 px-5 py-3 sm:px-8 sm:py-4">
          <div className="flex items-center gap-3.5 min-w-0 bg-[#090b0f]/75 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/10 shadow-lg">
            <SzpontEmblem className="w-10 h-10 sm:w-11 sm:h-11" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono-tabular tracking-[0.16em] text-[#c6a66b] font-bold uppercase truncate">
                18+ · CHEŁMEK SZPONT · 32-660
              </div>
              <div className="font-display text-lg sm:text-xl font-black tracking-tight text-[#edf0f2] truncate">
                CHEŁMEK EXPLORE
              </div>
            </div>
          </div>
          <div className="bg-[#090b0f]/75 backdrop-blur-md rounded-xl border border-white/10 p-1 shadow-lg">
            {musicToggleButton}
          </div>
        </header>

        {/* Center of the screen is completely OPEN so the user can clearly see the cycling artworks appearing and disappearing! */}
        <div className="flex-1 pointer-events-none" />

        {/* Combined Bottom-Corner Container: Two separate panels side-by-side (Dossier Quote & Loading Progress Dock) */}
        <aside
          data-testid="loading-bottom-container"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 max-w-[880px] w-[calc(100%-2rem)] flex flex-col lg:flex-row gap-3 pointer-events-auto"
        >
          {/* Panel 1: Dossier / Quote / Location Info */}
          <div className="flex-1 rounded-2xl border border-white/15 bg-[#090c10]/92 backdrop-blur-xl p-4 sm:p-5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular tracking-wider">
              <span style={{ color: slide.accent }} className="font-bold">
                {slide.index}
              </span>
              <span className="text-[#8398a8]">·</span>
              <span className="text-[#edf0f2] font-semibold truncate">{slide.subject}</span>
            </div>
            <blockquote className="font-display text-xs sm:text-sm md:text-base font-bold leading-snug text-[#edf0f2] drop-shadow line-clamp-3">
              {slide.quote}
            </blockquote>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 text-[10.5px] text-[#9ca6b1]">
              <div className="inline-flex items-center gap-1.5 truncate">
                <Compass className="w-3.5 h-3.5 text-[#c6a66b] shrink-0" />
                <span className="truncate">{slide.location}</span>
              </div>
              <span className="font-bold text-[#c6a66b] shrink-0">
                {selectedChar.name}
              </span>
            </div>
          </div>

          {/* Panel 2: Loading Progress & Status Dock */}
          <div className="w-full lg:w-[380px] shrink-0 rounded-2xl border border-[#c6a66b]/40 bg-[#090c10]/92 backdrop-blur-xl p-4 sm:p-5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative w-9 h-9 rounded-xl bg-[#bd453e]/20 border border-[#bd453e]/60 flex items-center justify-center shrink-0">
                  <SzpontEmblem className="w-7 h-7" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#c6a66b] font-bold">
                    Ładowanie świata 3D
                  </div>
                  <div className="text-xs font-bold text-[#edf0f2] truncate">
                    {statusText}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono-tabular text-2xl font-black text-[#edf0f2] leading-none">
                  {pct}<span className="text-sm font-bold text-[#c6a66b]">%</span>
                </div>
                <div className="text-[10px] font-mono-tabular text-[#8398a8] mt-0.5">
                  {loadingElapsedSec > 0 ? `T+${loadingElapsedSec}s` : 'Inicjalizacja'}
                </div>
              </div>
            </div>

            {/* Glowing gradient progress bar */}
            <div className="relative h-2.5 w-full rounded-full bg-[#141922] border border-[#2b3542] overflow-hidden p-[1px]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#bd453e] via-[#eab308] to-[#c6a66b] transition-all duration-300 shadow-[0_0_14px_rgba(234,179,8,0.55)]"
                style={{ width: `${pct}%` }}
              />
            </div>

            {loadingElapsedSec >= 10 && settings.qualityProfile !== 'low' && (
              <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[#f3d09a]">
                <span className="truncate">Ładowanie trwa dłużej?</span>
                <button
                  type="button"
                  onClick={onRetrySafeLow}
                  data-testid="loading-safe-low-btn"
                  className="px-2.5 py-1 rounded-md bg-[#c6a66b] text-[#0b0d10] font-bold text-[11px] hover:brightness-110 cursor-pointer shrink-0"
                >
                  Profil Niska
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#202733] text-[10.5px]">
              <span className="text-[#8398a8] truncate">
                {selectedChar.isMech
                  ? 'Iron Man: Q lot · LPM repulsory · PPM Unibeam · Shift dopalacz'
                  : selectedChar.id === 'neo'
                    ? 'Neo: Spacja Super Skok · Q / Spacja w locie Lot 3D · Shift dopalacz'
                    : 'Wonder Woman: Shift Super Sprint · Spacja 2× Skok · Q Boska Aura'}
              </span>
              <button
                type="button"
                onClick={onCancelLoading}
                data-testid="loading-cancel-btn"
                className="text-[#bd453e] hover:text-[#f87171] font-bold underline cursor-pointer shrink-0"
              >
                Anuluj
              </button>
            </div>
          </div>
        </aside>
      </div>
    );
  }

  // 2. Neo-noir Character Selection Screen (after login, before booting 3D world)
  if (phase === 'menu' && authSession && !engineBooted) {
    return (
      <div className="fixed inset-0 z-50 bg-[#080a0d] text-[#edf0f2] overflow-y-auto scroll-modal-y">
        <img
          key="vista-bg"
          src={CHELMEK_ART.RIVER_VISTA}
          alt="Dolina Przemszy w Chełmku z widokiem na panoramę gminy i zbroję Mark VII"
          referrerPolicy="no-referrer"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-50 scale-105 transition-all duration-700"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#080a0d]/75 via-[#080a0d]/55 to-[#080a0d]/85"
        />
        <div className="relative z-10 min-h-[100dvh] max-w-[1360px] mx-auto px-4 py-3 sm:px-6 sm:py-4 flex flex-col gap-3 lg:h-[100dvh] lg:overflow-hidden">
          {/* Compact Top Bar */}
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#28303b] shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              <SzpontEmblem className="w-11 h-11 sm:w-12 sm:h-12" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-[0.1em] text-[#c6a66b]">
                  <span className="font-mono-tabular font-bold text-[#bd453e]">18+</span>
                  <span aria-hidden="true" className="text-[#4a5460]">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    Chełmek 32-660
                  </span>
                  <span aria-hidden="true" className="text-[#4a5460]">·</span>
                  <span className="text-[#9ca6b1]">Wybór postaci</span>
                  {onlineCount !== null && (
                    <>
                      <span aria-hidden="true" className="text-[#4a5460]">·</span>
                      <span className="inline-flex items-center gap-1 text-[#8398a8] font-mono-tabular">
                        <Users className="w-3.5 h-3.5" />
                        Online: {onlineCount}
                      </span>
                    </>
                  )}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#edf0f2] leading-tight mt-0.5 truncate">
                  CHEŁMEK EXPLORE
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {musicToggleButton}
              <PWAInstallButton />

              <div className="px-3 py-1.5 rounded-md border border-[#2b323b] bg-[#13171c] flex items-center gap-2 min-h-[42px]">
                <UserCheck className="w-3.5 h-3.5 text-[#c6a66b] shrink-0" />
                <span data-testid="logged-in-nick" className="text-xs font-bold text-[#edf0f2] max-w-[140px] truncate">
                  {authSession.user.nick}
                </span>
              </div>

              <button
                type="button"
                data-testid="menu-settings-toggle"
                onClick={() => setSettingsOpen((o) => !o)}
                aria-expanded={settingsOpen}
                className={`min-h-[42px] px-3 py-1.5 rounded-md border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                  settingsOpen
                    ? 'bg-[#191e24] border-[#c6a66b] text-[#edf0f2]'
                    : 'bg-[#13171c] border-[#2b323b] text-[#d5dce2] hover:border-[#4b5563]'
                }`}
              >
                {settingsOpen ? <X className="w-3.5 h-3.5" /> : <SlidersHorizontal className="w-3.5 h-3.5 text-[#c6a66b]" />}
                Ustawienia
              </button>

              <button
                type="button"
                onClick={onLogout}
                data-testid="menu-logout-btn"
                className="min-h-[42px] rounded-md border border-[#2b323b] bg-[#13171c] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-[#d5dce2] hover:border-[#bd453e]/70 hover:text-[#edf0f2] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Wyloguj
              </button>
            </div>
          </header>

          {/* Collapsible Settings Drawer */}
          {settingsOpen && (
            <section
              aria-label="Ustawienia gry"
              className="rounded-lg border border-[#2b323b] bg-[#13171c] p-4 shrink-0"
            >
              <SettingsControlsGrid
                settings={settings}
                musicSnapshot={musicSnapshot}
                showMiniPlayer={showMiniPlayer}
                onUpdateSettings={onUpdateSettings}
                onToggleMiniPlayer={onToggleMiniPlayer}
                onRestartMusicLoop={onRestartMusicLoop}
              />
            </section>
          )}

          {/* Main 3-Column Character Selector Stage */}
          <main className="grid grid-cols-1 lg:grid-cols-[264px_minmax(0,1fr)_356px] gap-4 flex-1 min-h-0">
            {/* Left Column: 01–03 Roster */}
            <div
              role="listbox"
              aria-label="Lista gotowych postaci"
              onKeyDown={handleRosterKeyDown}
              className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2 lg:flex lg:flex-col lg:justify-between lg:min-h-0"
            >
              {CHARACTER_LIST.map((ch) => {
                const active = ch.id === selectedCharId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-testid={`char-card-${ch.id}`}
                    onClick={() => onUpdateSettings({ characterId: ch.id })}
                    className={`w-full text-left rounded-lg border px-3.5 py-3 lg:flex-1 flex flex-col justify-between transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                      active
                        ? 'bg-[#191e24] border-[#bd453e] text-[#edf0f2]'
                        : 'bg-[#13171c] border-[#2b323b] text-[#c7cfd6] hover:bg-[#161b21] hover:border-[#3f4955]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono-tabular text-[11px] font-bold tracking-widest ${
                          active ? 'text-[#bd453e]' : 'text-[#7f8a96]'
                        }`}
                      >
                        {ch.indexLabel}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#9ca6b1]">
                        {ch.maxHp} HP
                      </span>
                    </div>

                    <div className="mt-2 lg:mt-0">
                      <div className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#edf0f2] leading-tight">
                        {ch.name}
                      </div>
                      <div className="text-[11px] font-medium text-[#c6a66b] mt-0.5 truncate">
                        {ch.shortRole}
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-[#2b323b] flex items-center justify-between gap-1 text-[11px] text-[#9ca6b1]">
                      <span className="truncate">Q · {ch.abilityName}</span>
                      <span className="font-mono-tabular text-[10.5px] shrink-0">
                        {ch.abilityDurationSec === 0 ? '∞ VTOL' : `${ch.abilityDurationSec}s`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Center Column: Interactive 360° Three.js Turntable Preview */}
            <div className="min-h-[340px] sm:min-h-[430px] lg:min-h-0 h-full">
              <Suspense
                fallback={
                  <div className="w-full h-full rounded-lg border border-[#2b323b] bg-[#0b0e12] flex items-center justify-center text-xs text-[#9ca6b1]">
                    Ładowanie podglądu 3D…
                  </div>
                }
              >
                <CharacterPreviewStage characterId={selectedCharId} />
              </Suspense>
            </div>

            {/* Right Column: Character Dossier & Single Primary CTA */}
            <aside className="rounded-lg border border-[#2b323b] bg-[#13171c] p-4 sm:p-5 flex flex-col justify-between gap-4 lg:overflow-y-auto scroll-modal-y">
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c6a66b]">
                    {selectedChar.indexLabel} · {selectedChar.role}
                  </div>
                  <h2
                    data-testid="selected-char-name"
                    className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#edf0f2] mt-1 leading-none"
                  >
                    {selectedChar.name}
                  </h2>
                  <p className="mt-2.5 text-sm text-[#d2d8de] leading-relaxed">
                    {selectedChar.tagline}
                  </p>
                </div>

                {/* 3 Crimson Stat Bars (1..5 discrete segments) */}
                <div className="space-y-2.5 pt-3 border-t border-[#2b323b]">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#9ca6b1]">
                    <span>Parametry bojowe</span>
                    <span className="font-mono-tabular text-[#edf0f2]">{selectedChar.maxHp} HP</span>
                  </div>
                  {selectedChar.stats.map((st) => (
                    <div key={st.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#d5dce2]">{st.label}</span>
                        <span className="font-mono-tabular font-bold text-[#edf0f2]">
                          {st.value}/{st.max}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1" aria-hidden="true">
                        {STAT_SEGMENTS.map((seg) => (
                          <div
                            key={seg}
                            className={`h-1.5 rounded-[2px] ${
                              seg <= st.value ? 'bg-[#bd453e]' : 'bg-[#252c35]'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Special Ability Block */}
                <div className="rounded-md border border-[#2b323b] bg-[#191e24] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#edf0f2]">
                      <Zap className="w-3.5 h-3.5 text-[#bd453e] shrink-0" />
                      <span>{selectedChar.abilityName}</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#c6a66b] shrink-0">
                      {selectedChar.abilityDurationSec === 0
                        ? 'Q · Bez limitu · VTOL'
                        : `Q · ${selectedChar.abilityDurationSec}s / ${selectedChar.abilityCooldownSec}s CD`}
                    </span>
                  </div>
                  <p className="text-xs text-[#9ca6b1] leading-relaxed">
                    {selectedChar.abilityDescription}
                  </p>
                </div>

                {/* Gameplay Profile & Signature */}
                <div className="space-y-2 pt-3 border-t border-[#2b323b] text-xs leading-relaxed">
                  <p className="text-[#9ca6b1]">
                    <span className="font-semibold text-[#d5dce2]">Sylwetka: </span>
                    {selectedChar.signatureText}
                  </p>
                  <p className="text-[#9ca6b1]">
                    <span className="font-semibold text-[#d5dce2]">Rola: </span>
                    {selectedChar.profileText}
                  </p>
                  {selectedChar.isMech && (
                    <p className="text-[11px] text-[#38bdf8]">
                      Na ziemi i w locie: LPM repulsory · PPM / F Unibeam · Spacja ↑ · Ctrl ↓ · Shift dopalacz · Q start / lądowanie.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 space-y-2 shrink-0">
                <button
                  type="button"
                  onClick={onStartOrResume}
                  data-testid="start-game-btn"
                  className="w-full min-h-[50px] inline-flex items-center justify-center gap-2.5 rounded-md bg-[#bd453e] hover:bg-[#cf4e46] active:bg-[#a93b35] px-5 py-3 text-sm sm:text-base font-extrabold tracking-wide text-[#edf0f2] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#edf0f2]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>Rozpocznij grę jako {selectedChar.name}</span>
                </button>
                <p className="text-[11px] text-center text-[#7f8a96]">
                  Wybór postaci obowiązuje przez całą aktywną sesję.
                </p>
              </div>
            </aside>
          </main>

          {/* Compact Footer Key Hints */}
          <footer className="pt-2 border-t border-[#2b323b] text-[11px] text-[#7f8a96] text-center shrink-0">
            WASD ruch · Shift bieg · Spacja skok · Q umiejętność specjalna · E pojazd / wieża · M mapa · C kamera · F9 hipsometria · Esc menu
          </footer>
        </div>
      </div>
    );
  }

  // 3. Login Gate / Paused Mid-Session Menu (centered neo-noir card)
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto scroll-modal-y text-[#edf0f2] ${
        engineBooted ? 'bg-[#07090c]/74' : 'bg-[#07090c]'
      }`}
    >
      {!engineBooted && (
        <>
          <img
            src={CHELMEK_ART.RAIN_STREET_JPG}
            alt="Mokra brukowana ulica w Chełmku nocą, neon Chełmek Szpont i radiowóz w tle"
            referrerPolicy="no-referrer"
            className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-80 scale-105 transition-all duration-700"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-gradient-to-t from-[#07090c] via-[#07090c]/60 to-[#07090c]/75"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-radial from-transparent via-[#07090c]/40 to-[#07090c]/90"
          />
        </>
      )}
      <div
        className={`relative z-10 w-full my-auto rounded-2xl border border-[#384556] bg-[#0c1016]/92 backdrop-blur-xl shadow-[0_25px_60px_rgba(0,0,0,0.9)] overflow-hidden ${
          !engineBooted ? 'max-w-4xl lg:grid lg:grid-cols-[350px_minmax(0,1fr)] items-stretch' : 'max-w-lg'
        }`}
      >
        {!engineBooted && (
          <aside className="hidden lg:flex relative flex-col justify-between p-7 border-r border-[#26303d] bg-[#090c10]/95 overflow-hidden text-left">
            <img
              src={CHELMEK_ART.EMBLEM_3D}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-15 blur-2xl scale-125"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090c10] via-transparent to-[#090c10]/60"
            />
            <div className="relative flex items-center justify-between text-[11px] font-mono-tabular tracking-[0.16em] text-[#c6a66b] font-bold">
              <span>EDYCJA NEO-NOIR</span>
              <span>32-660</span>
            </div>
            <div className="relative my-auto py-4 flex flex-col items-center justify-center gap-3">
              <SzpontEmblem className="w-52 h-52 sm:w-56 sm:h-56" glow />
              <div className="text-center space-y-0.5">
                <div className="font-display text-base font-extrabold text-[#edf0f2] tracking-wide">
                  HERB GMINY CHEŁMEK
                </div>
                <div className="text-[11px] font-medium text-[#94a3b8]">
                  Jeleń · Koło Zębate · Szewski Trzewik
                </div>
              </div>
            </div>
            <div className="relative space-y-2 pt-4 border-t border-white/10 text-xs text-[#9ca6b1]">
              <div className="font-display text-sm font-bold text-[#edf0f2]">
                Chełmek Explore · Swobodna Jazda
              </div>
              <ul className="space-y-1.5 text-[11.5px] text-[#cbd5e1] leading-relaxed">
                <li className="flex items-center gap-2">
                  <span className="text-[#bd453e] font-bold">▸</span> Pełna swoboda ruchu i eksploracji
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-[#c6a66b] font-bold">▸</span> Otwarty Chełmek 3D (OSM, Wzgórze Skała)
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-[#38bdf8] font-bold">▸</span> Trzech bohaterów: Neo, Wonder Woman i Iron Man
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-[#eab308] font-bold">▸</span> Samochody PBR, reflektory i pościgi
                </li>
              </ul>
            </div>
          </aside>
        )}

        <div className="p-5 sm:p-7 text-center">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-[0.1em] text-[#9ca6b1]">
              <span className="font-mono-tabular font-bold text-[#bd453e]">18+</span>
              <span aria-hidden="true" className="text-[#4a5460]">·</span>
              <span className="inline-flex items-center gap-1 text-[#c6a66b]">
                <MapPin className="w-3.5 h-3.5" />
                Chełmek 32-660
              </span>
              {onlineCount !== null && (
                <>
                  <span aria-hidden="true" className="text-[#4a5460]">·</span>
                  <span className="inline-flex items-center gap-1 text-[#8398a8] font-mono-tabular">
                    <Users className="w-3.5 h-3.5" />
                    Online: {onlineCount}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <PWAInstallButton />
              {!engineBooted && musicToggleButton}
            </div>
          </div>

          <div className={`mb-3 flex justify-center ${!engineBooted ? 'lg:hidden' : ''}`}>
            <SzpontEmblem className={engineBooted ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28'} glow />
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#edf0f2] text-balance">
            CHEŁMEK EXPLORE
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#9ca6b1] leading-relaxed">
            Mroczny otwarty świat 3D na realnym terenie OSM i hipsometrii gminy Chełmek.
          </p>

        {!authSession ? (
        <div className="mt-5 space-y-3.5 text-left">
            <div className="rounded-xl border border-[#2b3542] bg-[#141922] p-4 sm:p-5 space-y-3.5 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#c6a66b]">
                  Konto gracza
                </span>
                <div className="flex items-center rounded-lg border border-[#2b3542] bg-[#0c1015] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setAuthError(null);
                    }}
                    data-testid="auth-tab-login"
                    className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                      authTab === 'login'
                        ? 'bg-[#bd453e] text-[#edf0f2]'
                        : 'text-[#9ca6b1] hover:text-[#edf0f2]'
                    }`}
                  >
                    Logowanie
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setAuthError(null);
                    }}
                    data-testid="auth-tab-register"
                    className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                      authTab === 'register'
                        ? 'bg-[#bd453e] text-[#edf0f2]'
                        : 'text-[#9ca6b1] hover:text-[#edf0f2]'
                    }`}
                  >
                    Nowe konto
                  </button>
                </div>
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="rounded-md border border-[#bd453e] bg-[#bd453e]/15 px-3 py-2 text-xs font-medium text-[#f8cbc8] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-[#bd453e] shrink-0 mt-0.5" />
                  <span>{displayError}</span>
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div>
                  <label htmlFor="auth-nick" className="block text-[11px] font-bold text-[#9ca6b1] mb-1">
                    Nick (3–18 znaków)
                  </label>
                  <input
                    id="auth-nick"
                    type="text"
                    autoComplete="username"
                    maxLength={18}
                    required
                    value={nickInput}
                    onChange={(e) => setNickInput(e.target.value)}
                    placeholder="np. KierowcaChelmek"
                    className="w-full min-h-[44px] rounded-lg bg-[#0b0d10] border border-[#2b3542] px-3 py-2 text-sm text-[#edf0f2] placeholder:text-[#5c6672] focus:outline-none focus:border-[#bd453e] transition-colors"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-[11px] font-bold text-[#9ca6b1] mb-1">
                    Hasło (min. 4 znaki)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="auth-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                      maxLength={72}
                      required
                      value={passInput}
                      onChange={(e) => setPassInput(e.target.value)}
                      placeholder="Wpisz hasło"
                      className="w-full min-h-[44px] rounded-lg bg-[#0b0d10] border border-[#2b3542] pl-3 pr-12 py-2 text-sm text-[#edf0f2] placeholder:text-[#5c6672] focus:outline-none focus:border-[#bd453e] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ukryj hasło' : 'Pokaż hasło'}
                      className="absolute right-1 min-w-[40px] min-h-[40px] rounded flex items-center justify-center text-[#9ca6b1] hover:text-[#edf0f2] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authTab === 'register' && (
                  <div>
                    <label htmlFor="auth-password-confirm" className="block text-[11px] font-bold text-[#9ca6b1] mb-1">
                      Powtórz hasło
                    </label>
                    <input
                      id="auth-password-confirm"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={72}
                      required
                      value={confirmPassInput}
                      onChange={(e) => setConfirmPassInput(e.target.value)}
                      placeholder="Powtórz hasło"
                      className="w-full min-h-[44px] rounded-lg bg-[#0b0d10] border border-[#2b3542] px-3 py-2 text-sm text-[#edf0f2] placeholder:text-[#5c6672] focus:outline-none focus:border-[#bd453e] transition-colors"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="auth-submit-btn"
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#bd453e] to-[#cf4e46] hover:brightness-110 active:scale-[0.99] px-5 py-3 text-sm font-extrabold text-[#edf0f2] transition disabled:opacity-60 cursor-pointer shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#edf0f2]"
                >
                  {authTab === 'register' ? <UserPlus className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
                  {submitting
                    ? 'Sprawdzanie…'
                    : authTab === 'register'
                      ? 'Załóż konto i przejdź do gry'
                      : 'Zaloguj się i wybierz postać'}
                </button>

                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-[#26303d]" />
                  <span className="flex-shrink mx-3 text-[10px] font-mono-tabular uppercase tracking-wider text-[#64748b]">lub natychmiast</span>
                  <div className="flex-grow border-t border-[#26303d]" />
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    if (submitting) return;
                    const randomNick = 'Kierowca_' + Math.floor(100 + Math.random() * 900);
                    const guestPass = 'chelmek2026';
                    setSubmitting(true);
                    setAuthError(null);
                    try {
                      const session = await registerAccount(randomNick, guestPass);
                      onAuthSuccess(session);
                    } catch {
                      try {
                        const session = await loginAccount(randomNick, guestPass);
                        onAuthSuccess(session);
                      } catch (err) {
                        setAuthError(err instanceof Error ? err.message : 'Błąd szybkiego startu.');
                      }
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#c6a66b]/60 bg-[#121720] hover:bg-[#1a212c] text-xs font-bold text-[#f59e0b] hover:text-[#fbbf24] transition cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-[#f59e0b]" />
                  <span>Szybki start jako Gość (1-klik)</span>
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Paused mid-session menu (character locked for active session) */
          <div className="mt-5 space-y-4 text-left">
            <div className="rounded-md border border-[#2b323b] bg-[#191e24] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c6a66b]">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Aktywna postać ({authSession.user.nick})
                </div>
                <div data-testid="logged-in-nick" className="sr-only">
                  {authSession.user.nick}
                </div>
                <div className="font-display text-lg font-bold text-[#edf0f2] mt-0.5 truncate">
                  {selectedChar.name}
                  <span className="text-xs font-normal text-[#9ca6b1] ml-2">
                    {selectedChar.shortRole} · {selectedChar.maxHp} HP
                  </span>
                </div>
                <div className="text-[11px] text-[#9ca6b1] mt-0.5">
                  Q · {selectedChar.abilityName} — zmiana postaci wymaga nowej sesji.
                </div>
              </div>
            </div>

            <div className="rounded-md border border-[#2b323b] bg-[#191e24] p-3.5">
              <SettingsControlsGrid
                settings={settings}
                musicSnapshot={musicSnapshot}
                showMiniPlayer={showMiniPlayer}
                onUpdateSettings={onUpdateSettings}
                onToggleMiniPlayer={onToggleMiniPlayer}
                onRestartMusicLoop={onRestartMusicLoop}
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onStartOrResume}
                data-testid="start-game-btn"
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-md bg-[#bd453e] hover:bg-[#cf4e46] px-5 py-3 text-sm sm:text-base font-extrabold tracking-wide text-[#edf0f2] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#edf0f2]"
              >
                <Play className="w-4 h-4 fill-current" />
                Wznów grę
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onNewSessionChangeCharacter}
                  data-testid="change-character-session-btn"
                  className="min-h-[44px] rounded-md border border-[#2b323b] bg-[#191e24] hover:bg-[#222830] px-3 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#edf0f2] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#c6a66b]" />
                  Nowa sesja (zmień postać)
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  data-testid="menu-logout-btn"
                  className="min-h-[44px] rounded-md border border-[#2b323b] bg-[#13171c] hover:border-[#bd453e]/70 px-3 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#d5dce2] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Wyloguj
                </button>
              </div>
            </div>
          </div>
        )}

          <div className="mt-4 pt-3 border-t border-[#2b323b] text-[11px] text-[#7f8a96] leading-relaxed">
            WASD ruch · Shift bieg · Spacja skok · Q umiejętność · E akcja / pojazd · M mapa · C kamera · F9 hipsometria · Esc menu
          </div>
        </div>
      </div>
    </div>
  );
}
