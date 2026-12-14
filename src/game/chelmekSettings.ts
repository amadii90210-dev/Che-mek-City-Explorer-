import { DEFAULT_CHARACTER_ID, normalizeCharacterId, type CharacterId } from './chelmekCharacters';
import type { QualityConfig } from './chelmekTypes';
import {
  clampLoopRange,
  clampMusicVolume,
  DEFAULT_YT_LOOP_END,
  DEFAULT_YT_LOOP_START,
  DEFAULT_YT_VIDEO_ID,
  DEFAULT_YT_VOLUME,
  isValidYoutubeVideoId,
} from './chelmekYoutubeMusic';

export type QualityProfileId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type TouchControlsMode = 'auto' | 'show' | 'hide';

export interface UserSettings {
  qualityProfile: QualityProfileId;
  muted: boolean;
  touchMode: TouchControlsMode;
  showFps: boolean;
  lookSensitivity: number;
  characterId: CharacterId;
  ytMusicVideoId: string;
  ytLoopStartSec: number;
  ytLoopEndSec: number;
  ytMusicVolume: number;
}

export interface ProfilePresetSpec extends QualityConfig {
  id: Exclude<QualityProfileId, 'auto'>;
  label: string;
  csmMaxFar: number;
  detailDist: number;
  maxDprMobile: number;
  maxDprDesktop: number;
}

export const QUALITY_PROFILE_OPTIONS: Array<{ id: QualityProfileId; label: string; hint: string }> = [
  { id: 'auto', label: 'Automatyczna', hint: 'Ultra na komputerze, lekki profil 50–60 FPS (DRS) na telefonie' },
  { id: 'low', label: 'Niska', hint: 'Maksymalna płynność na starszych telefonach (bez post-processingu)' },
  { id: 'medium', label: 'Średnia', hint: 'Zrównoważona jakość z lekkim gradingiem i antyaliasingiem SMAA' },
  { id: 'high', label: 'Wysoka', hint: 'Pełny post-processing filmowy (GTAO, Bloom, SMAA, Grading) i gęsta roślinność' },
  { id: 'ultra', label: 'Ultra', hint: 'Maksymalny realizm: gęsta trawa, chwasty, kamyki, pełne korony drzew i GTAO' },
];

export const PROFILE_SPECS: Record<Exclude<QualityProfileId, 'auto'>, ProfilePresetSpec> = {
  low: {
    id: 'low',
    label: 'Niska',
    tex: 256,
    shadow: 512,
    px: 0.9,
    far: 1200,
    near: 72,
    tfar: 380,
    dens: 0.48,
    aniso: 2,
    grass: 5400,
    flowers: 750,
    parts: 80,
    gsize: 64,
    lights: 1,
    post: false,
    postTier: 'off',
    aoEnabled: false,
    smaaEnabled: false,
    csmMaxFar: 80,
    detailDist: 140,
    maxDprMobile: 0.95,
    maxDprDesktop: 1.0,
  },
  medium: {
    id: 'medium',
    label: 'Średnia',
    tex: 256,
    shadow: 768,
    px: 1.05,
    far: 1650,
    near: 92,
    tfar: 500,
    dens: 0.58,
    aniso: 4,
    grass: 9600,
    flowers: 1250,
    parts: 120,
    gsize: 84,
    lights: 2,
    post: true,
    postTier: 'light',
    aoEnabled: false,
    smaaEnabled: true,
    csmMaxFar: 110,
    detailDist: 205,
    maxDprMobile: 1.15,
    maxDprDesktop: 1.35,
  },
  high: {
    id: 'high',
    label: 'Wysoka',
    tex: 512,
    shadow: 1536,
    px: 1.5,
    far: 2150,
    near: 120,
    tfar: 680,
    dens: 0.72,
    aniso: 4,
    grass: 22000,
    flowers: 2600,
    parts: 200,
    gsize: 112,
    lights: 2,
    post: true,
    postTier: 'full',
    aoEnabled: true,
    smaaEnabled: true,
    csmMaxFar: 150,
    detailDist: 290,
    maxDprMobile: 1.3,
    maxDprDesktop: 1.75,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    tex: 512,
    shadow: 2048,
    px: 1.75,
    far: 2500,
    near: 155,
    tfar: 820,
    dens: 0.84,
    aniso: 8,
    grass: 36000,
    flowers: 4200,
    parts: 240,
    gsize: 132,
    lights: 3,
    post: true,
    postTier: 'full',
    aoEnabled: true,
    smaaEnabled: true,
    csmMaxFar: 175,
    detailDist: 345,
    maxDprMobile: 1.35,
    maxDprDesktop: 2.0,
  },
};

const STORAGE_KEY = 'chelmek_settings_v1';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  qualityProfile: 'auto',
  muted: false,
  touchMode: 'auto',
  showFps: true,
  lookSensitivity: 1.0,
  characterId: DEFAULT_CHARACTER_ID,
  ytMusicVideoId: DEFAULT_YT_VIDEO_ID,
  ytLoopStartSec: DEFAULT_YT_LOOP_START,
  ytLoopEndSec: DEFAULT_YT_LOOP_END,
  ytMusicVolume: DEFAULT_YT_VOLUME,
};

export function clampLookSensitivity(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 1.0;
  return Math.max(0.5, Math.min(2.0, Math.round(v * 10) / 10));
}

export function loadUserSettings(): UserSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_USER_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const qp = parsed.qualityProfile;
    const tm = parsed.touchMode;
    const loop = clampLoopRange(parsed.ytLoopStartSec, parsed.ytLoopEndSec);
    return {
      qualityProfile:
        qp === 'auto' || qp === 'low' || qp === 'medium' || qp === 'high' || qp === 'ultra' ? qp : 'auto',
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      touchMode: tm === 'auto' || tm === 'show' || tm === 'hide' ? tm : 'auto',
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : true,
      lookSensitivity: clampLookSensitivity(parsed.lookSensitivity),
      characterId: normalizeCharacterId(parsed.characterId),
      ytMusicVideoId: isValidYoutubeVideoId(parsed.ytMusicVideoId)
        ? parsed.ytMusicVideoId
        : DEFAULT_YT_VIDEO_ID,
      ytLoopStartSec: loop.startSec,
      ytLoopEndSec: loop.endSec,
      ytMusicVolume: clampMusicVolume(parsed.ytMusicVolume),
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveUserSettings(settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}
