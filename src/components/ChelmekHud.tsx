import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolvePublicAssetUrl } from '../game/chelmekAssetUrl';
import {
  ArrowRightLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Gauge,
  GitBranch,
  Heart,
  Lightbulb,
  LogOut,
  Map as MapIcon,
  MapPin,
  Rocket,
  RotateCw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Sun,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from './LucideIcons';
const ConnectorStudioModal = lazy(() =>
  import('./ConnectorStudioModal').then((m) => ({ default: m.ConnectorStudioModal })),
);
import { CHELMEK_LANDMARKS, WORLD_BOUNDS } from '../game/chelmekData';
import {
  QUALITY_PROFILE_OPTIONS,
  type TouchControlsMode,
  type UserSettings,
} from '../game/chelmekSettings';
import type { ChelmekWorldData, HudSnapshot, InputState, ToastMessage, WeaponId } from '../game/chelmekTypes';
import { WEAPON_SPECS } from '../game/chelmekWeapons';

interface ChelmekHudProps {
  hud: HudSnapshot;
  toast: ToastMessage | null;
  world: ChelmekWorldData | null;
  inputRef: React.MutableRefObject<InputState>;
  isMobile: boolean;
  showTouchControls: boolean;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onPauseChanged: (paused: boolean) => void;
  onReturnToMenu: () => void;
  onLogout: () => void;
  onAction: () => void;
  onCycleCamera: () => void;
  onCycleTime: () => void;
  onSelectWeapon: (id: WeaponId) => void;
  onReload: () => void;
  onToggleBipod: () => void;
  onCycleScope: () => void;
  onTeleport: (x: number, z: number, yaw?: number, label?: string) => void;
  onToggleTerrainDebug: () => void;
  onTriggerAbility: () => void;
}

function WeaponIcon({ id, active, compact = false }: { id: WeaponId; active: boolean; compact?: boolean }) {
  const tone = active ? '#f7efe0' : '#cbbba0';
  const accent = active ? '#e2a04a' : '#8b99a8';
  const cls = compact ? 'w-7 h-3.5 shrink-0' : 'w-8 h-4 shrink-0';

  switch (id) {
    case 0: // VIS-100 Pistol
      return (
        <svg viewBox="0 0 44 20" className={cls} aria-hidden="true">
          <path d="M8 17 L11 10 L14 9 L14 5.8 L36 5.8 L36 8.6 L21 8.6 L19.5 11.2 L16 11.2 L13.5 17 Z" fill={tone} />
          <rect x="14.5" y="6.4" width="11" height="2" rx="0.5" fill={accent} />
          <rect x="33.5" y="4.7" width="2" height="1.4" fill={accent} />
        </svg>
      );
    case 1: // PM-06 Glauberyt SMG
      return (
        <svg viewBox="0 0 48 22" className={cls} aria-hidden="true">
          <path
            d="M4 7 L9 7 L11 5.5 L32 5.5 L33 6.8 L43 6.8 L43 8.6 L33 8.6 L31 11 L26 11 L25 18.5 L21.5 18.5 L22.2 11 L15 11 L12 17 L8.5 17 L10.2 10.5 L4 10.5 Z"
            fill={tone}
          />
          <rect x="14" y="4" width="12" height="1.5" rx="0.5" fill={accent} />
          <rect x="22" y="12.2" width="3" height="5.5" rx="0.4" fill={accent} />
        </svg>
      );
    case 2: // MSBS GROT C16
      return (
        <svg viewBox="0 0 52 22" className={cls} aria-hidden="true">
          <path
            d="M3 7 L14 7 L16 5.5 L36 5.5 L37 7 L49 7 L49 8.6 L37 8.6 L36 10.5 L29 10.5 L27 17.5 L23.5 17.5 L24.5 10.5 L18 10.5 L15.5 16.5 L12 16.5 L13.5 11 L3 12 Z"
            fill={tone}
          />
          <rect x="19" y="3.8" width="9" height="1.8" rx="0.6" fill={accent} />
          <rect x="24" y="12" width="3.5" height="5" rx="0.5" fill={accent} />
        </svg>
      );
    case 3: // Beryl M762
      return (
        <svg viewBox="0 0 54 22" className={cls} aria-hidden="true">
          <path
            d="M2 7.5 L13 7 L15 5.6 L34 5.6 L35 7.2 L51 7.2 L51 8.8 L35 8.8 L34 10.4 L28 10.4 L25.5 18 L22 18 L24 10.4 L17 10.4 L14.5 16.5 L11.2 16.5 L12.8 11 L2 12.6 Z"
            fill={tone}
          />
          <rect x="18" y="4.2" width="12" height="1.4" fill={accent} />
          <path d="M24 11 L27 11 L25.5 17.5 L22.5 17.5 Z" fill={accent} />
        </svg>
      );
    case 4: // KS-12 Shotgun
      return (
        <svg viewBox="0 0 54 22" className={cls} aria-hidden="true">
          <path
            d="M2 8.5 L12 8 L15 6.4 L49 6.4 L49 8.2 L38 8.2 L38 10.2 L20 10.2 L15.5 16 L11.5 16 L13.8 11.2 L2 13 Z"
            fill={tone}
          />
          <rect x="24" y="8.8" width="11" height="2.4" rx="0.8" fill={accent} />
        </svg>
      );
    case 5: // GROT 7.62N DMR
      return (
        <svg viewBox="0 0 56 22" className={cls} aria-hidden="true">
          <path
            d="M2 7.2 L14 7.2 L16 5.8 L36 5.8 L37 7.2 L54 7.2 L54 8.6 L37 8.6 L36 10.4 L28 10.4 L27 15.5 L23.5 15.5 L24 10.4 L17.5 10.4 L15 16.5 L11.8 16.5 L13.5 11 L2 12.2 Z"
            fill={tone}
          />
          <rect x="17" y="2.8" width="14" height="2.6" rx="1" fill={accent} />
          <rect x="51" y="6.7" width="3" height="2.4" fill={accent} />
        </svg>
      );
    case 6: // WKW Wilk .338
      return (
        <svg viewBox="0 0 58 22" className={cls} aria-hidden="true">
          <path
            d="M2 7.8 L15 7.2 L17 6 L34 6 L35 7.4 L55 7.4 L55 8.8 L35 8.8 L34 10.6 L21 10.6 L19 16.5 L15.5 16.5 L17 11 L2 11.5 Z"
            fill={tone}
          />
          <rect x="18" y="2.4" width="15" height="2.8" rx="1.1" fill={accent} />
          <rect x="52" y="6.6" width="4" height="3" rx="0.4" fill={accent} />
          <path d="M32 10.5 L30 16 M32 10.5 L35 16" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
    case 7: // UKM-2000P LMG
      return (
        <svg viewBox="0 0 56 22" className={cls} aria-hidden="true">
          <path
            d="M2 7.5 L13 7.2 L15 5.4 L36 5.4 L37 7.2 L53 7.2 L53 9 L37 9 L35 11.2 L19 11.2 L16.5 16.8 L13 16.8 L14.5 11.2 L2 12.5 Z"
            fill={tone}
          />
          <rect x="22" y="10.8" width="8.5" height="6.5" rx="0.8" fill={accent} />
          <path d="M35 10.5 L33 17 M35 10.5 L38.5 17" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
    case 8: // HK MP7A2 Suppressed
      return (
        <svg viewBox="0 0 50 22" className={cls} aria-hidden="true">
          <path
            d="M5 7 L29 7 L31 7.6 L47 7.6 L47 9.8 L31 9.8 L29 11 L22 11 L20.5 18 L17 18 L18.2 11 L11 11 L9 14 L5 14 Z"
            fill={tone}
          />
          <rect x="31" y="7.1" width="16" height="3" rx="1" fill={accent} />
          <rect x="14" y="4.8" width="9" height="1.8" rx="0.5" fill={accent} />
        </svg>
      );
    case 9: // RGP-40 Grenade Launcher
    default:
      return (
        <svg viewBox="0 0 50 22" className={cls} aria-hidden="true">
          <path
            d="M3 7.5 L11 7.5 L14 5.5 L34 5.5 L34 7 L46 7 L46 10.5 L34 10.5 L33 12.2 L20 12.2 L17.5 17.5 L13.8 17.5 L15.5 11.8 L10 11.8 L3 14.2 Z"
            fill={tone}
          />
          <rect x="18.5" y="5.8" width="9" height="6.2" rx="1.4" fill={accent} />
          <rect x="42.5" y="6.3" width="3.5" height="4.8" rx="0.5" fill={accent} />
        </svg>
      );
  }
}

const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function yawToCompass(yawRad: number): string {
  const deg = (((180 - (yawRad * 180) / Math.PI) % 360) + 360) % 360;
  return COMPASS_DIRS[Math.round(deg / 45) % 8];
}

const QUALITY_SHORT_LABEL: Record<UserSettings['qualityProfile'], string> = {
  auto: 'Auto',
  low: 'Niska',
  medium: 'Śred.',
  high: 'Wys.',
  ultra: 'Ultra',
};

const MAP_W = 640;
const MAP_H = 820;

function worldToCanvas(x: number, z: number): [number, number] {
  const u = (x - WORLD_BOUNDS.x0) / (WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0);
  const v = (z - WORLD_BOUNDS.z0) / (WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0);
  return [u * MAP_W, v * MAP_H];
}

function canvasToWorld(cx: number, cy: number): [number, number] {
  const x = WORLD_BOUNDS.x0 + (cx / MAP_W) * (WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0);
  const z = WORLD_BOUNDS.z0 + (cy / MAP_H) * (WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0);
  return [x, z];
}

function renderBaseMapCanvas(world: ChelmekWorldData): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = MAP_W;
  cv.height = MAP_H;
  const ctx = cv.getContext('2d')!;

  ctx.fillStyle = '#111a20';
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  // Landuse areas
  for (const a of world.areas) {
    if (a.k === 'water' || a.p.length < 6) continue;
    ctx.fillStyle =
      a.k === 'forest'
        ? '#1a3622'
        : a.k === 'meadow' || a.k === 'grass' || a.k === 'park'
          ? '#1e301d'
          : a.k === 'farm' || a.k === 'field'
            ? '#242a1b'
            : a.k === 'residential'
              ? '#1e252c'
              : '#192229';
    ctx.beginPath();
    for (let i = 0; i < a.p.length; i += 2) {
      const [px, py] = worldToCanvas(a.p[i], a.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Water bodies
  ctx.fillStyle = '#1f5373';
  for (const a of world.areas) {
    if (a.k !== 'water' || a.p.length < 6) continue;
    ctx.beginPath();
    for (let i = 0; i < a.p.length; i += 2) {
      const [px, py] = worldToCanvas(a.p[i], a.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Streams
  ctx.strokeStyle = '#2b6c91';
  ctx.lineWidth = 1.4;
  for (const st of world.streams) {
    if (st.tn || st.p.length < 4) continue;
    ctx.beginPath();
    for (let i = 0; i < st.p.length; i += 2) {
      const [px, py] = worldToCanvas(st.p[i], st.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Railways
  ctx.strokeStyle = '#6f7c8a';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  for (const rl of world.rails) {
    if (rl.p.length < 4) continue;
    ctx.beginPath();
    for (let i = 0; i < rl.p.length; i += 2) {
      const [px, py] = worldToCanvas(rl.p[i], rl.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Local roads
  ctx.strokeStyle = '#3d4a57';
  ctx.lineWidth = 1;
  for (const r of world.roads) {
    if (r.k === 'primary' || r.k === 'secondary' || r.k === 'tertiary' || r.p.length < 4) continue;
    ctx.beginPath();
    for (let i = 0; i < r.p.length; i += 2) {
      const [px, py] = worldToCanvas(r.p[i], r.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Main roads
  for (const r of world.roads) {
    if (r.k !== 'primary' && r.k !== 'secondary' && r.k !== 'tertiary') continue;
    ctx.strokeStyle = r.k === 'tertiary' ? '#91a1b5' : '#dba048';
    ctx.lineWidth = r.k === 'tertiary' ? 1.5 : 2.3;
    ctx.beginPath();
    for (let i = 0; i < r.p.length; i += 2) {
      const [px, py] = worldToCanvas(r.p[i], r.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Buildings
  ctx.fillStyle = '#6e7681';
  for (const b of world.buildings) {
    if (b.p.length < 6) continue;
    ctx.beginPath();
    for (let i = 0; i < b.p.length; i += 2) {
      const [px, py] = worldToCanvas(b.p[i], b.p[i + 1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // District watermark labels
  ctx.font = 'bold 13px Outfit, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(243, 234, 215, 0.72)';
  const labels: Array<[string, number, number]> = [
    ['CHEŁMEK', 0, -40],
    ['WZGÓRZE SKAŁA', -1050, 70],
    ['GORZÓW', -1470, 2240],
    ['BOBREK', -280, 3760],
    ['DZIEĆKOWICE', -2220, -2800],
  ];
  for (const [text, wx, wz] of labels) {
    const [px, py] = worldToCanvas(wx, wz);
    ctx.fillText(text, px, py);
  }

  return cv;
}

export function ChelmekHud({
  hud,
  toast,
  world,
  inputRef,
  isMobile,
  showTouchControls,
  settings,
  onUpdateSettings,
  onPauseChanged,
  onReturnToMenu,
  onLogout,
  onAction,
  onCycleCamera,
  onCycleTime,
  onSelectWeapon,
  onReload,
  onToggleBipod,
  onCycleScope,
  onTeleport,
  onToggleTerrainDebug,
  onTriggerAbility,
}: ChelmekHudProps) {
  const [mapOpen, setMapOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectorStudioOpen, setConnectorStudioOpen] = useState(false);
  const [mobileArsenalOpen, setMobileArsenalOpen] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);
  const [quickQualityOpen, setQuickQualityOpen] = useState(false);
  const [hudMinimal, setHudMinimal] = useState(false);
  const [jetHelpOpen, setJetHelpOpen] = useState(false);
  const [terrainTableExpanded, setTerrainTableExpanded] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [joySprinting, setJoySprinting] = useState(false);
  const joySprintingRef = useRef(false);
  const miniCanvasRef = useRef<HTMLCanvasElement>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement>(null);
  const lastMiniDrawRef = useRef<{
    px: number;
    pz: number;
    yaw: number;
    polCount: number;
    mpCount: number;
    at: number;
    canvas: HTMLCanvasElement | null;
  }>({ px: NaN, pz: NaN, yaw: NaN, polCount: -1, mpCount: -1, at: 0, canvas: null });
  const joyRef = useRef<HTMLDivElement>(null);
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const joyOriginRef = useRef<{ cx: number; cy: number; maxR: number }>({ cx: 0, cy: 0, maxR: 38 });
  const joyPointerId = useRef<number | null>(null);
  const firePointerId = useRef<number | null>(null);
  const fireLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimPointerId = useRef<number | null>(null);
  const gasPointerId = useRef<number | null>(null);
  const brakePointerId = useRef<number | null>(null);
  const jetClimbPointerId = useRef<number | null>(null);
  const jetDescendPointerId = useRef<number | null>(null);
  const jetBoostPointerId = useRef<number | null>(null);

  const baseMapCanvas = useMemo(() => (world ? renderBaseMapCanvas(world) : null), [world]);
  const activeSpec = WEAPON_SPECS[hud.weapon.activeWeapon] ?? WEAPON_SPECS[0];
  const isIronManSelected = hud.ability?.characterId === 'ironman';
  const isNeoSelected = hud.ability?.characterId === 'neo';
  const isIronManFlightHud = Boolean(isIronManSelected && hud.ability && hud.ability.transformMix > 0.1);
  const isIronManAirborne = Boolean(isIronManSelected && hud.ironman && hud.ability && hud.ability.transformMix > 0.25);
  const isNeoAirborne = Boolean(isNeoSelected && hud.neoFlying);
  const isAnyCharFlight = isIronManAirborne || isNeoAirborne;
  const isHeliActive = Boolean(hud.heli);
  const isFlightHudActive = isIronManFlightHud || isNeoAirborne || isHeliActive;
  const isIronManCombat = Boolean(isIronManSelected && !isHeliActive && (isIronManAirborne || hud.weapon.armed));
  const isHumanArmed = hud.weapon.armed && !isIronManSelected && !isAnyCharFlight && !isHeliActive;
  const isOnFootHud = !isHeliActive && hud.weapon.armed && !isAnyCharFlight;
  const pipActive =
    isHumanArmed &&
    !mapOpen &&
    !settingsOpen &&
    hud.camMode !== 3 &&
    hud.weapon.activeWeapon === 5 &&
    hud.weapon.scopeZoom > 0;

  const onPauseChangedRef = useRef(onPauseChanged);
  onPauseChangedRef.current = onPauseChanged;

  // Clear all active touch/pointer states on blur, visibilitychange, or modal open so nothing stays stuck
  const releaseAllTouchInputs = useCallback(() => {
    joyPointerId.current = null;
    firePointerId.current = null;
    aimPointerId.current = null;
    gasPointerId.current = null;
    brakePointerId.current = null;
    jetClimbPointerId.current = null;
    jetDescendPointerId.current = null;
    jetBoostPointerId.current = null;
    if (joyRef.current) joyRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    if (joySprintingRef.current) {
      joySprintingRef.current = false;
      setJoySprinting(false);
    }
    inputRef.current.mx = 0;
    inputRef.current.my = 0;
    inputRef.current.sprint = false;
    inputRef.current.fire = false;
    inputRef.current.aim = false;
    inputRef.current.gas = 0;
    inputRef.current.brake = 0;
    inputRef.current.jump = false;
    inputRef.current.jetMissile = false;
    inputRef.current.jetDescend = false;
    inputRef.current.jetBoost = false;
    inputRef.current.heliSearchlight = false;
  }, [inputRef]);

  useEffect(() => {
    const onVisOrBlur = () => {
      if (document.hidden || !document.hasFocus()) {
        releaseAllTouchInputs();
      }
    };
    const onBlur = () => releaseAllTouchInputs();
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisOrBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisOrBlur);
    };
  }, [releaseAllTouchInputs]);

  useEffect(() => {
    onPauseChangedRef.current(settingsOpen);
    if (settingsOpen) {
      setQuickQualityOpen(false);
      setJetHelpOpen(false);
      releaseAllTouchInputs();
    }
  }, [settingsOpen, releaseAllTouchInputs]);

  useEffect(() => {
    if (!isFlightHudActive) {
      setJetHelpOpen(false);
    }
  }, [isFlightHudActive]);

  // Toggle GPS Modal with M, Zen HUD with H, or Pause/Settings with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) {
        if (e.code === 'Escape') {
          setMpOpen(false);
          setQuickQualityOpen(false);
          target.blur();
        }
        return;
      }
      if (e.code === 'KeyM' && !settingsOpen) {
        e.preventDefault();
        setMapOpen((prev) => {
          const next = !prev;
          if (next) releaseAllTouchInputs();
          return next;
        });
      } else if (e.code === 'KeyH' && !settingsOpen && !mapOpen) {
        e.preventDefault();
        setHudMinimal((prev) => !prev);
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (jetHelpOpen) {
          setJetHelpOpen(false);
        } else if (quickQualityOpen) {
          setQuickQualityOpen(false);
        } else if (mpOpen) {
          setMpOpen(false);
        } else if (mapOpen) {
          setMapOpen(false);
        } else if (mobileArsenalOpen) {
          setMobileArsenalOpen(false);
        } else {
          setSettingsOpen((s) => !s);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jetHelpOpen, mapOpen, mpOpen, mobileArsenalOpen, quickQualityOpen, settingsOpen, releaseAllTouchInputs]);

  useEffect(() => {
    if (mapOpen) {
      setJetHelpOpen(false);
      releaseAllTouchInputs();
    }
  }, [mapOpen, releaseAllTouchInputs]);

  // Draw Mini GPS Radar (skip redundant redraws while completely stationary)
  useEffect(() => {
    if (hudMinimal && !showTouchControls) return;
    const cv = miniCanvasRef.current;
    if (!cv || !baseMapCanvas) return;
    const now = performance.now();
    const prev = lastMiniDrawRef.current;
    const polCount = hud.police.length;
    const mpCount = hud.multiplayer.remotePlayers.length;
    const samePose =
      prev.canvas === baseMapCanvas &&
      Math.abs(hud.px - prev.px) < 0.35 &&
      Math.abs(hud.pz - prev.pz) < 0.35 &&
      Math.abs(hud.yaw - prev.yaw) < 0.03 &&
      polCount === prev.polCount &&
      mpCount === prev.mpCount;
    if (samePose && polCount === 0 && mpCount === 0 && !hud.ability?.radarScanActive && now - prev.at < 750) {
      return;
    }
    prev.px = hud.px;
    prev.pz = hud.pz;
    prev.yaw = hud.yaw;
    prev.polCount = polCount;
    prev.mpCount = mpCount;
    prev.at = now;
    prev.canvas = baseMapCanvas;

    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const w = cv.width;
    const h = cv.height;
    ctx.fillStyle = '#111922';
    ctx.fillRect(0, 0, w, h);

    const viewSpanM = 340;
    const [px, py] = worldToCanvas(hud.px, hud.pz);
    const sx = (viewSpanM / (WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0)) * MAP_W;
    const srcW = Math.max(24, sx);
    const srcH = Math.max(20, (srcW * h) / w);

    ctx.drawImage(baseMapCanvas, px - srcW / 2, py - srcH / 2, srcW, srcH, 0, 0, w, h);

    // Vehicles within view
    for (const v of hud.vehicles) {
      const dx = ((v.x - hud.px) / viewSpanM) * w;
      const dz = ((v.z - hud.pz) / (viewSpanM * (h / w))) * h;
      const vx = w / 2 + dx;
      const vy = h / 2 + dz;
      if (vx < 2 || vx > w - 2 || vy < 2 || vy > h - 2) continue;
      if (v.kind === 2) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(vx, vy, 4.8, 0, Math.PI * 2);
        ctx.moveTo(vx - 4, vy - 4);
        ctx.lineTo(vx + 4, vy + 4);
        ctx.moveTo(vx + 4, vy - 4);
        ctx.lineTo(vx - 4, vy + 4);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = v.kind === 1 ? '#34d399' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(vx, vy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Police units within view (highlighted with steel-blue recon halo when Dealer "Układ" is active)
    const radarScan = Boolean(hud.ability?.radarScanActive);
    if (radarScan) {
      ctx.strokeStyle = 'rgba(131, 152, 168, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of hud.police) {
      const dx = ((p.x - hud.px) / viewSpanM) * w;
      const dz = ((p.z - hud.pz) / (viewSpanM * (h / w))) * h;
      const px2 = w / 2 + dx;
      const py2 = h / 2 + dz;
      if (px2 < 3 || px2 > w - 3 || py2 < 3 || py2 > h - 3) continue;
      if (radarScan) {
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px2, py2, p.kind === 'car' ? 6.8 : 5.4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = p.kind === 'car' ? '#ef4444' : '#60a5fa';
      ctx.strokeStyle = p.kind === 'car' ? '#3b82f6' : '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px2, py2, p.kind === 'car' ? 3.8 : 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Remote multiplayer peers within view
    for (const rp of hud.multiplayer.remotePlayers) {
      const dx = ((rp.x - hud.px) / viewSpanM) * w;
      const dz = ((rp.z - hud.pz) / (viewSpanM * (h / w))) * h;
      const rx = w / 2 + dx;
      const ry = h / 2 + dz;
      if (rx < 3 || rx > w - 3 || ry < 3 || ry > h - 3) continue;
      ctx.fillStyle = rp.color || '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player heading arrow at center
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(hud.yaw);
    ctx.fillStyle = '#e2a04a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-5, -6);
    ctx.lineTo(0, -3);
    ctx.lineTo(5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud, baseMapCanvas, hudMinimal, showTouchControls]);

  // Draw Fullscreen GPS Modal Map
  useEffect(() => {
    if (!mapOpen) return;
    const cv = fullCanvasRef.current;
    if (!cv || !baseMapCanvas) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, MAP_W, MAP_H);
    ctx.drawImage(baseMapCanvas, 0, 0);

    // Landmarks
    for (const lm of CHELMEK_LANDMARKS) {
      const [lx, ly] = worldToCanvas(lm.x, lm.z);
      ctx.fillStyle = 'rgba(118, 183, 216, 0.9)';
      ctx.beginPath();
      ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0d131a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Vehicles
    for (const v of hud.vehicles) {
      const [vx, vy] = worldToCanvas(v.x, v.z);
      if (v.kind === 2) {
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(vx, vy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 9px Outfit, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('H', vx, vy + 3.2);
        continue;
      }
      ctx.fillStyle = v.kind === 1 ? '#34d399' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(vx, vy, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Police units
    for (const p of hud.police) {
      const [px2, py2] = worldToCanvas(p.x, p.z);
      ctx.fillStyle = p.kind === 'car' ? '#ef4444' : '#60a5fa';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px2, py2, p.kind === 'car' ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Remote Multiplayer Players
    ctx.font = 'bold 11px Outfit, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const rp of hud.multiplayer.remotePlayers) {
      const [rx, ry] = worldToCanvas(rp.x, rp.z);
      ctx.fillStyle = rp.color || '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(11, 16, 20, 0.85)';
      ctx.fillText(rp.nick, rx + 1, ry - 9);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(rp.nick, rx, ry - 10);
    }

    // Player Marker
    const [px, py] = worldToCanvas(hud.px, hud.pz);
    ctx.fillStyle = 'rgba(226, 160, 74, 0.28)';
    ctx.beginPath();
    ctx.arc(px, py, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2a04a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [mapOpen, hud, baseMapCanvas]);

  const handleMiniMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cv = miniCanvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width - 0.5;
    const ry = (e.clientY - rect.top) / rect.height - 0.5;
    const viewSpanM = 340;
    const tx = hud.px + rx * viewSpanM;
    const tz = hud.pz + ry * (viewSpanM * (cv.height / cv.width));
    onTeleport(tx, tz);
  };

  const handleFullMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cv = fullCanvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * MAP_W;
    const cy = ((e.clientY - rect.top) / rect.height) * MAP_H;
    const [tx, tz] = canvasToWorld(cx, cy);
    onTeleport(tx, tz);
    setMapOpen(false);
  };

  // Virtual Joystick handlers (semi-floating origin + direct DOM transforms = zero React re-renders per touchmove)
  const DEAD_ZONE = 0.12;
  const AUTO_SPRINT_NORM = 0.86;
  const MAX_FLOAT_SHIFT = 24;
  const beginJoystick = (clientX: number, clientY: number) => {
    const ring = joyRef.current;
    if (!ring) return;
    ring.style.transform = 'translate3d(0px, 0px, 0px)';
    const rect = ring.getBoundingClientRect();
    const restCx = rect.left + rect.width / 2;
    const restCy = rect.top + rect.height / 2;
    const shiftX = Math.max(-MAX_FLOAT_SHIFT, Math.min(MAX_FLOAT_SHIFT, clientX - restCx));
    const shiftY = Math.max(-MAX_FLOAT_SHIFT, Math.min(MAX_FLOAT_SHIFT, clientY - restCy));
    ring.style.transform = `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0px)`;
    joyOriginRef.current = {
      cx: restCx + shiftX,
      cy: restCy + shiftY,
      maxR: Math.max(1, rect.width * 0.38),
    };
    updateJoystick(clientX, clientY);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const { cx, cy, maxR } = joyOriginRef.current;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
    }
    const norm = Math.min(1, d / maxR);
    if (norm <= DEAD_ZONE) {
      inputRef.current.mx = 0;
      inputRef.current.my = 0;
      inputRef.current.sprint = false;
      if (joySprintingRef.current) {
        joySprintingRef.current = false;
        setJoySprinting(false);
      }
      return;
    }
    const linear = (norm - DEAD_ZONE) / (1 - DEAD_ZONE);
    // Gentle blended response curve: smooth micro-walk near center, full speed at outer rim
    const scaled = linear * 0.68 + linear * linear * 0.32;
    const inv = d > 1e-4 ? scaled / d : 0;
    inputRef.current.mx = dx * inv;
    inputRef.current.my = -dy * inv;
    const wantSprint = norm >= AUTO_SPRINT_NORM && isOnFootHud && -dy > maxR * 0.3;
    inputRef.current.sprint = wantSprint;
    if (wantSprint !== joySprintingRef.current) {
      joySprintingRef.current = wantSprint;
      setJoySprinting(wantSprint);
    }
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    if (joyRef.current) joyRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    if (joySprintingRef.current) {
      joySprintingRef.current = false;
      setJoySprinting(false);
    }
    inputRef.current.mx = 0;
    inputRef.current.my = 0;
    inputRef.current.sprint = false;
  };

  const cycleWeaponStep = (delta: 1 | -1) => {
    const next = (((hud.weapon.activeWeapon + delta) % WEAPON_SPECS.length) + WEAPON_SPECS.length) % WEAPON_SPECS.length;
    onSelectWeapon(next as WeaponId);
  };

  const activeAmmo = hud.weapon.ammo[hud.weapon.activeWeapon] ?? 0;
  const activeMaxAmmo = hud.weapon.maxAmmo[hud.weapon.activeWeapon] ?? 0;
  const maxHp = Math.max(1, hud.playerMaxHp ?? 100);
  const hpPct = Math.max(0, Math.min(100, (hud.playerHp / maxHp) * 100));
  const wantedActive = hud.wanted.level > 0;
  const showHpBar = hud.playerHp < maxHp || wantedActive || Boolean(hud.ability);

  const copyRoomInvite = () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}`;
      void navigator.clipboard?.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const compassDir = yawToCompass(hud.yaw);
  const fpsVal = Math.max(0, Math.round(hud.fps));
  const fpsTone =
    fpsVal >= 50 ? 'text-[#34d399]' : fpsVal >= 30 ? 'text-[#fbbf24]' : 'text-[#f87171]';
  const fpsStateLabel = fpsVal >= 50 ? 'Płynnie' : fpsVal >= 30 ? 'Stabilnie' : 'Obciążony';
  const frameMsText =
    typeof hud.frameTimeMs === 'number' && Number.isFinite(hud.frameTimeMs)
      ? `${hud.frameTimeMs.toFixed(1)} ms`
      : '';
  const scaleText =
    typeof hud.renderScale === 'number' && Number.isFinite(hud.renderScale)
      ? `${hud.renderScale.toFixed(2)}×`
      : '';
  const minimalDesktop = hudMinimal && !showTouchControls;
  const lowHpThresh = maxHp * 0.38;
  const lowHpOverlayOpacity = hud.playerHp < lowHpThresh ? Math.min(0.56, ((lowHpThresh - hud.playerHp) / lowHpThresh) * 0.56) : 0;
  const bustedBannerActive = (hud.bustedBannerT ?? 0) > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none text-[#ece6da]">
      {/* Permanent subtle optical neo-noir edge vignette (zero backdrop-filter) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: 'radial-gradient(circle at 50% 50%, transparent 56%, rgba(4, 6, 10, 0.36) 100%)',
        }}
      />

      {/* Subtle low-health radial vignette (works even when WebGL post-processing is off) */}
      {lowHpOverlayOpacity > 0.01 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-200"
          style={{
            opacity: lowHpOverlayOpacity,
            background: 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(153, 27, 27, 0.82) 100%)',
          }}
        />
      )}

      {/* Cinematic Noir ZATRZYMANY Arrest Banner */}
      {bustedBannerActive && (
        <div
          data-testid="hud-busted-banner"
          role="status"
          aria-live="assertive"
          className="pointer-events-none fixed inset-x-0 top-1/2 -translate-y-1/2 z-40 bg-[#07090c]/92 border-y border-[#bd453e]/80 py-6 sm:py-8 px-4 text-center shadow-[0_0_60px_rgba(0,0,0,0.85)]"
        >
          <div className="font-mono-tabular text-[10px] sm:text-[11px] font-bold tracking-[0.28em] uppercase text-[#c6a66b]">
            Komenda Powiatowa · Chełmek
          </div>
          <div className="mt-1 font-display text-[36px] sm:text-[54px] font-extrabold tracking-[0.14em] uppercase leading-none text-[#e0554d]">
            ZATRZYMANY
          </div>
          <div className="mt-2 text-[12px] sm:text-[13px] font-medium text-[#cfd6dd]">
            Akta spisane · powrót do centrum Chełmka
          </div>
        </div>
      )}

      {/* Left Stack: Location + Compass + Mini GPS Radar + Multiplayer */}
      <div className="pointer-events-none absolute hud-safe-tl flex flex-col items-start gap-1.5 sm:gap-2 z-10">
        {/* Location + Compass Heading (auto-compacts to a single row while flying) */}
        <div
          data-testid="hud-location-card"
          className={
            isAnyCharFlight
              ? 'hud-panel rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 max-w-[calc(100vw-184px)] sm:max-w-[260px] opacity-90'
              : 'hud-panel rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 [@media(max-height:460px)]:py-1 [@media(max-height:460px)]:px-2.5 min-w-[118px] max-w-[calc(100vw-184px)] sm:min-w-[164px] sm:max-w-[340px]'
          }
        >
          {isAnyCharFlight ? (
            <>
              <Compass className="w-3 h-3 shrink-0 text-[#c6a66b]" aria-hidden="true" />
              <span className="font-mono-tabular text-[11px] font-bold text-[#c6a66b] shrink-0">
                {compassDir}
              </span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span className="font-display text-[12px] sm:text-[13px] font-bold leading-tight text-[#edf0f2] truncate">
                {hud.place}
              </span>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#97b0be]">
                <Compass className="w-3 h-3 shrink-0 text-[#c6a66b]" aria-hidden="true" />
                <span className="font-mono-tabular font-bold text-[#c6a66b]">{compassDir}</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="truncate">{hud.timeName}</span>
              </div>
              <div className="mt-0.5 font-display text-[13.5px] sm:text-[15px] font-bold leading-tight text-[#edf0f2] truncate">
                {hud.place}
              </div>
              {hud.street && (
                <div className="text-[11px] text-[#b8c0c8] truncate mt-0.5 [@media(max-height:460px)]:hidden">
                  {hud.street}
                </div>
              )}
              <div className="font-mono-tabular text-[9.5px] sm:text-[10.5px] text-[#c6a66b] mt-1 pt-1 border-t border-white/10 [@media(max-height:460px)]:hidden whitespace-nowrap truncate">
                {hud.lat.toFixed(4)}°N · {hud.lon.toFixed(4)}°E · {hud.alt} m
              </div>
            </>
          )}
        </div>

        {/* Mini GPS Radar (hidden in desktop Zen mode & ultra-short landscape viewports; trimmed in flight) */}
        {!minimalDesktop && (
          <div
            className={`hud-panel-amber pointer-events-auto rounded-2xl p-1.5 touch-none-zone [@media(max-height:460px)]:hidden transition-opacity duration-150 ${
              isAnyCharFlight ? 'w-[110px] sm:w-[138px] opacity-88 hover:opacity-100' : 'w-[124px] sm:w-[168px]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 px-1 mb-1">
              <span data-testid="hud-radar-title" className="text-[10px] font-bold text-[#e2a04a] whitespace-nowrap">
                Radar{!isAnyCharFlight && <span className="hidden sm:inline"> GPS</span>}
              </span>
              <button
                type="button"
                onClick={() => setMapOpen(true)}
                aria-label="Otwórz mapę GPS"
                className="inline-flex items-center gap-1 rounded-md border border-[#e2a04a]/45 bg-[#e2a04a]/20 px-2 min-h-[26px] sm:min-h-[28px] text-[10px] font-bold text-[#f7efe0] whitespace-nowrap shrink-0 hover:bg-[#e2a04a]/35 focus-visible:outline-2 focus-visible:outline-[#e2a04a] cursor-pointer"
              >
                <MapIcon className="w-2.5 h-2.5" />
                Mapa
              </button>
            </div>
            <canvas
              ref={miniCanvasRef}
              width={156}
              height={120}
              onClick={handleMiniMapClick}
              title="Kliknij na radar, aby teleportować w pobliżu"
              className={`block w-full rounded-xl bg-[#0e151d] border border-white/12 cursor-crosshair ${
                isAnyCharFlight ? 'h-[62px] sm:h-[82px]' : 'h-[76px] sm:h-[112px]'
              }`}
            />
            {!isAnyCharFlight && (
              <div className="hidden sm:block text-[9.5px] text-[#cbbba0] text-center mt-1 leading-tight">
                Kliknij radar lub naciśnij M
              </div>
            )}
            {hud.orthoActive && !isAnyCharFlight && (
              <div
                data-testid="ortho-attribution"
                className="text-[8.5px] text-[#9fb0be] text-center mt-0.5 leading-tight truncate"
                title="Ortofotomapa – Geoportal.gov.pl / Źródło: GUGiK"
              >
                Ortofotomapa – Geoportal.gov.pl / GUGiK
              </div>
            )}
          </div>
        )}

        {/* Multiplayer Online Control & Quick Popover */}
        {!minimalDesktop && (
        <div className="pointer-events-auto relative [@media(max-height:460px)]:hidden">
          <button
            type="button"
            onClick={() => setMpOpen((v) => !v)}
            data-testid="hud-mp-btn"
            aria-label="Panel trybu wieloosobowego"
            className={`hud-panel touch-none-zone ${
              showTouchControls ? 'min-h-[44px]' : isAnyCharFlight ? 'min-h-[30px]' : 'min-h-[36px]'
            } rounded-xl px-2.5 py-1 flex items-center gap-1.5 text-[10.5px] font-bold text-[#f7efe0] hover:border-[#76b7d8]/60 focus-visible:outline-2 focus-visible:outline-[#76b7d8] cursor-pointer whitespace-nowrap shrink-0 ${
              isAnyCharFlight ? 'opacity-85 hover:opacity-100' : ''
            }`}
          >
            {hud.multiplayer.connected ? (
              <Wifi className="w-3.5 h-3.5 text-[#34d399] shrink-0" aria-hidden="true" />
            ) : (
              <WifiOff
                className={`w-3.5 h-3.5 shrink-0 ${hud.multiplayer.connecting ? 'text-[#fbbf24]' : 'text-[#ef4444]'}`}
                aria-hidden="true"
              />
            )}
            <Users className="w-3.5 h-3.5 text-[#76b7d8] shrink-0" />
            <span className="font-mono-tabular">
              {isAnyCharFlight ? hud.multiplayer.playersOnline : `Online: ${hud.multiplayer.playersOnline}`}
            </span>
            {!isAnyCharFlight && (
              <>
                <span className="hidden sm:inline text-white/30">·</span>
                <span className="hidden sm:inline text-[#cbbba0] max-w-[100px] truncate">{hud.multiplayer.nick}</span>
              </>
            )}
          </button>

          {mpOpen && (
            <div className="hud-panel-amber mt-1.5 w-[252px] sm:w-[276px] rounded-2xl p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-[#e2a04a]">WSPÓLNY POKÓJ</span>
                <button
                  type="button"
                  onClick={() => setMpOpen(false)}
                  aria-label="Zamknij panel multiplayer"
                  className="min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-[#cbbba0] hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-[#f7efe0]">Gmina Chełmek — świat otwarty</div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#cbbba0]">Twoje konto:</span>
                  <span className="font-bold text-[#e2a04a] truncate max-w-[140px]">{hud.multiplayer.nick}</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#cbbba0]">Status:</span>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      hud.multiplayer.connected
                        ? 'text-[#34d399]'
                        : hud.multiplayer.connecting
                          ? 'text-[#fbbf24]'
                          : 'text-[#f87171]'
                    }`}
                  >
                    {hud.multiplayer.connected ? (
                      <>
                        <Wifi className="w-3 h-3" />
                        Połączono
                      </>
                    ) : hud.multiplayer.connecting ? (
                      <>
                        <WifiOff className="w-3 h-3" />
                        Łączenie…
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3 h-3" />
                        Rozłączono
                      </>
                    )}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={copyRoomInvite}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-[#f7efe0] cursor-pointer hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#34d399]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Skopiowano link dla znajomych' : 'Kopiuj link do gry'}
              </button>

              <div className="pt-1.5 border-t border-white/10 space-y-1 max-h-28 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#84bedb]">
                  Inni gracze online ({hud.multiplayer.remotePlayers.length})
                </div>
                {hud.multiplayer.remotePlayers.length > 0 ? (
                  hud.multiplayer.remotePlayers.map((rp) => (
                    <div key={rp.id} className="flex items-center justify-between text-[11px]">
                      <span className="truncate font-semibold text-[#f7efe0]">{rp.nick}</span>
                      <span className="font-mono-tabular text-[10px] text-[#cbbba0]">
                        {rp.wantedLevel > 0 ? `${rp.wantedLevel}★` : rp.inVehicle ? 'AUTO' : 'PIESZO'}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-[11px] text-[#9fb0be] leading-snug">
                    Brak innych graczy w tej chwili. Wyślij znajomym link powyżej — po zalogowaniu od razu się zobaczycie.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Right Stack: Default-Visible FPS Counter + Quick Quality + Speedometer + Pause/Settings + Wanted */}
      <div className="pointer-events-none absolute hud-safe-tr flex flex-col items-end gap-1.5 z-10">
        <div className="flex flex-col-reverse items-end sm:flex-row sm:items-start gap-1.5">
          {/* Dedicated FPS Counter & Quick Quality Trigger (visible by default, toggleable in settings) */}
          {settings.showFps && (
            <div className="pointer-events-auto relative">
              <button
                type="button"
                data-testid="hud-fps-counter"
                onClick={() => setQuickQualityOpen((o) => !o)}
                aria-expanded={quickQualityOpen}
                aria-label={`Wydajność: ${fpsVal} FPS (${fpsStateLabel}). Kliknij, aby zmienić jakość grafiki`}
                className="hud-panel touch-none-zone min-h-[44px] rounded-xl px-2.5 py-1 flex items-center gap-1.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 hover:border-[#e2a04a]/60 focus-visible:outline-2 focus-visible:outline-[#e2a04a] cursor-pointer"
              >
                <Gauge className={`w-3.5 h-3.5 shrink-0 ${fpsTone}`} aria-hidden="true" />
                <span className={`font-mono-tabular font-bold ${fpsTone}`}>{fpsVal} FPS</span>
                {frameMsText && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline text-white/25">·</span>
                    <span className="hidden sm:inline font-mono-tabular text-[#cbbba0]">{frameMsText}</span>
                  </>
                )}
                <span aria-hidden="true" className="hidden md:inline text-white/25">·</span>
                <span className="hidden md:inline text-[#84bedb]">
                  {QUALITY_SHORT_LABEL[settings.qualityProfile]}
                  {scaleText ? ` ${scaleText}` : ''}
                </span>
              </button>

              {quickQualityOpen && (
                <div
                  data-testid="hud-quick-quality"
                  className="hud-panel-amber absolute right-0 mt-1.5 w-[236px] rounded-2xl p-2.5 space-y-2 text-left z-30"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#f7efe0]">
                    <span>Szybka jakość grafiki</span>
                    <span className={`font-mono-tabular text-[10px] ${fpsTone}`}>{fpsStateLabel}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {QUALITY_PROFILE_OPTIONS.map((opt) => {
                      const active = settings.qualityProfile === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ qualityProfile: opt.id })}
                          aria-pressed={active}
                          className={`min-h-[38px] rounded-lg px-2 py-1 text-[11px] font-bold border whitespace-nowrap transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                            opt.id === 'auto' ? 'col-span-2' : ''
                          } ${
                            active
                              ? 'bg-[#e2a04a] text-[#11151a] border-[#e2a04a]'
                              : 'bg-white/5 text-[#f3ead7] border-white/12 hover:border-white/30'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px] text-[#cbbba0]">
                    <span className="font-mono-tabular">
                      Skala {scaleText || '1.00×'} · Post {hud.postTier ?? 'off'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickQualityOpen(false);
                        onUpdateSettings({ showFps: false });
                      }}
                      className="text-[#9fc7dc] font-semibold hover:text-white cursor-pointer whitespace-nowrap px-1 py-0.5"
                    >
                      Ukryj FPS
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-start gap-1.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              data-testid="hud-settings-btn"
              aria-label="Ustawienia i pauza [Escape]"
              className="pointer-events-auto hud-panel touch-none-zone min-w-[44px] min-h-[44px] rounded-xl px-2.5 flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold text-[#f7efe0] whitespace-nowrap shrink-0 hover:border-[#e2a04a]/60 focus-visible:outline-2 focus-visible:outline-[#e2a04a] cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#e2a04a]" />
              Menu
            </button>

            {/* Speedometer, Vehicle & Camera Mode (hidden in character flight / AH-1Z flight to avoid duplication with HUD strip) */}
            {!minimalDesktop && !isAnyCharFlight && !isHeliActive && (
              <div className="hud-panel rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 [@media(max-height:460px)]:py-1 [@media(max-height:460px)]:px-2.5 min-w-[96px] sm:min-w-[136px] text-right">
              <div className="flex items-baseline justify-end gap-1">
                <span className="font-mono-tabular text-[22px] sm:text-[29px] [@media(max-height:460px)]:text-[18px] font-extrabold leading-none text-[#f7efe0]">
                  {hud.kmh}
                </span>
                <span className="text-[10px] font-bold text-[#f3ead7]/70">km/h</span>
              </div>
              <div className="mt-0.5 text-[10.5px] font-bold text-[#e2a04a] truncate [@media(max-height:460px)]:hidden">
                {hud.vehicleLabel}
              </div>
              <div className="mt-1 h-[3px] w-full rounded-full bg-white/10 overflow-hidden [@media(max-height:460px)]:hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#d48b35] to-[#f4c06c] transition-[width] duration-100 ml-auto"
                  style={{ width: `${Math.max(8, Math.min(100, Math.round((hud.kmh / 95) * 100)))}%` }}
                />
              </div>
              <div className="mt-1 pt-1 border-t border-white/10 text-[10px] font-medium text-[#cbbba0] truncate max-w-[118px] ml-auto [@media(max-height:460px)]:hidden">
                {hud.camLabel}
              </div>
              </div>
            )}
          </div>
        </div>

        {/* GTA Wanted Level (0-5 Stars) & Player HP (compact while flying with no active pursuit) */}
        <div
          data-testid="wanted-hud"
          className={`hud-panel text-right transition ${
            isAnyCharFlight && !wantedActive
              ? 'rounded-xl px-2 py-1 min-w-[116px] sm:min-w-[130px] opacity-85'
              : 'rounded-2xl px-2.5 py-1.5 sm:px-3 sm:py-2 min-w-[136px] sm:min-w-[164px]'
          } ${
            wantedActive
              ? hud.wanted.policeAware
                ? 'wanted-siren-active border-2'
                : 'border-[#e2a04a]/75 wanted-evade-blink'
              : ''
          }`}
        >
          <div className="flex items-center justify-end gap-1">
            {wantedActive && (
              <ShieldAlert
                className={`w-3.5 h-3.5 mr-0.5 shrink-0 ${
                  hud.wanted.policeAware ? 'text-[#ef4444]' : 'text-[#fbbf24]'
                }`}
              />
            )}
            {[1, 2, 3, 4, 5].map((starIdx) => {
              const filled = hud.wanted.level >= starIdx;
              return (
                <Star
                  key={starIdx}
                  className={`w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-150 ${
                    filled
                      ? hud.wanted.policeAware
                        ? 'text-[#fbbf24] fill-[#fbbf24] scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                        : 'text-[#f59e0b] fill-[#f59e0b]/85'
                      : 'text-white/22 fill-transparent'
                  }`}
                />
              );
            })}
          </div>

          {wantedActive && (
            <div className="mt-1 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold">
                <span className={hud.wanted.policeAware ? 'text-[#f87171]' : 'text-[#fbbf24]'}>
                  {hud.wanted.policeAware ? 'POŚCIG' : 'UCIECZKA'}
                </span>
                <span className="font-mono-tabular text-[#cbbba0]">
                  Jedn.: {hud.wanted.policeCount}
                </span>
              </div>
              {hud.wanted.lastCrime && (
                <div className="text-[9.5px] font-semibold text-[#dfd3bd] truncate max-w-[152px] ml-auto">
                  {hud.wanted.lastCrime}
                </div>
              )}
              {hud.wanted.evading && (
                <div className="h-1 w-full rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-[width] duration-150"
                    style={{ width: `${Math.round(hud.wanted.cooldownProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {showHpBar && (
            <div className="mt-1.5 pt-1 border-t border-white/10 flex items-center gap-1.5">
              <Heart className="w-3 h-3 text-[#f87171] fill-[#f87171] shrink-0" />
              <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    hpPct > 45 ? 'bg-[#34d399]' : 'bg-[#ef4444]'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="font-mono-tabular text-[9.5px] font-bold text-[#f7efe0]">
                {hud.playerHp}/{maxHp}
              </span>
            </div>
          )}

          {hud.wonderWomanStamina !== undefined && (
            <div className="mt-1.5 pt-1 border-t border-white/10 space-y-0.5">
              {hud.isWonderWomanSprinting && (
                <div className="flex items-center justify-between text-[9px] font-extrabold tracking-wider text-[#fbbf24]">
                  <span>SUPER SPRINT</span>
                  <span>{hud.kmh} km/h</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Zap className={`w-3 h-3 shrink-0 ${hud.isWonderWomanSprinting ? 'text-[#fbbf24] fill-[#fbbf24] animate-pulse' : 'text-[#f59e0b] fill-[#f59e0b]'}`} />
                <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-100 ${
                      hud.isWonderWomanSprinting
                        ? 'bg-gradient-to-r from-[#fbbf24] via-[#f59e0b] to-[#ef4444]'
                        : 'bg-gradient-to-r from-[#f59e0b] to-[#ef4444]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.wonderWomanStamina * 100))}%` }}
                  />
                </div>
                <span className="font-mono-tabular text-[9.5px] font-bold text-[#f59e0b]">
                  {Math.round(hud.wonderWomanStamina * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Character Special Ability Button (Q / Tap) — solid dark panel, zero backdrop-filter */}
        {hud.ability && (() => {
          const ab = hud.ability;
          const isReady = ab.phase === 'ready';
          const isActive = ab.phase === 'active';
          const isLanding = ab.phase === 'landing';
          const isCooldown = ab.phase === 'cooldown';
          const isUnlimited = ab.durationSec <= 0;
          const barPct = isActive
            ? isUnlimited
              ? 100
              : Math.max(0, Math.min(100, (ab.remainingSec / Math.max(0.1, ab.durationSec)) * 100))
            : isCooldown
              ? Math.max(0, Math.min(100, ((ab.cooldownTotalSec - ab.cooldownSec) / Math.max(0.1, ab.cooldownTotalSec)) * 100))
              : isLanding
                ? Math.max(0, Math.min(100, ab.transformMix * 100))
                : 100;
          const statusLabel = isActive
            ? isUnlimited
              ? hud.ironman?.mode === 'hover'
                ? 'ZAWIS'
                : hud.ironman?.mode === 'afterburner'
                  ? 'DOPAL.'
                  : '∞ LOT'
              : `${ab.remainingSec.toFixed(1)}s`
            : isLanding
              ? 'Lądowanie'
              : isCooldown
                ? `${Math.ceil(ab.cooldownSec)}s`
                : isUnlimited
                  ? '∞ Gotowe'
                  : 'Gotowe';
          const barColor =
            isActive || isLanding
              ? ab.characterId === 'neo'
                ? 'bg-[#22c55e]'
                : ab.characterId === 'wonderwoman'
                  ? 'bg-[#c6a66b]'
                  : ab.characterId === 'ironman'
                    ? 'bg-[#38bdf8]'
                    : 'bg-[#bd453e]'
              : isReady
                ? 'bg-[#c6a66b]'
                : 'bg-[#4b5563]';

          if ((isIronManAirborne && ab.characterId === 'ironman') || (isNeoAirborne && ab.characterId === 'neo')) {
            const isNeoCompact = ab.characterId === 'neo';
            return (
              <button
                type="button"
                data-testid="hud-ability-btn"
                onClick={onTriggerAbility}
                disabled={isCooldown || isLanding}
                aria-label={isLanding ? 'Bezpieczne lądowanie' : 'Wyląduj bezpiecznie [Q]'}
                className={`pointer-events-auto touch-none-zone ${
                  showTouchControls ? 'min-h-[44px]' : 'min-h-[32px]'
                } rounded-lg border px-2.5 py-1 inline-flex items-center gap-1.5 text-[10.5px] font-bold whitespace-nowrap shrink-0 transition focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                  isLanding
                    ? 'bg-[#11151a]/88 border-[#2b323b] text-[#9ca6b1] cursor-default'
                    : isNeoCompact
                      ? 'bg-[#0c1610]/90 border-[#22c55e]/75 hover:border-[#4ade80] text-[#edf0f2] cursor-pointer active:scale-[0.98]'
                      : 'bg-[#13171c]/88 border-[#38bdf8]/75 hover:border-[#7dd3fc] text-[#edf0f2] cursor-pointer active:scale-[0.98]'
                }`}
              >
                {isNeoCompact ? (
                  <Zap className="w-3.5 h-3.5 shrink-0 text-[#4ade80]" aria-hidden="true" />
                ) : (
                  <Rocket className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" aria-hidden="true" />
                )}
                <span>{isLanding ? 'Lądowanie…' : 'Ląduj'}</span>
                {!showTouchControls && !isLanding && (
                  <span className="font-mono-tabular text-[10px] text-[#f59e0b]">[Q]</span>
                )}
              </button>
            );
          }

          return (
            <button
              type="button"
              data-testid="hud-ability-btn"
              onClick={onTriggerAbility}
              disabled={isCooldown || isLanding}
              aria-label={`Umiejętność specjalna ${ab.abilityName} (${statusLabel})`}
              className={`pointer-events-auto touch-none-zone min-h-[44px] min-w-[144px] sm:min-w-[164px] rounded-lg border px-2.5 py-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-[#edf0f2] ${
                isActive
                  ? ab.characterId === 'ironman'
                    ? 'bg-[#0f1722]/95 border-[#38bdf8] text-[#edf0f2] cursor-pointer'
                    : ab.characterId === 'neo'
                      ? 'bg-[#0c1610]/95 border-[#22c55e] text-[#edf0f2] cursor-pointer'
                      : 'bg-[#191e24]/95 border-[#bd453e] text-[#edf0f2] cursor-pointer'
                  : isReady
                    ? 'bg-[#13171c]/95 border-[#2b323b] hover:border-[#c6a66b] text-[#edf0f2] cursor-pointer active:scale-[0.98]'
                    : 'bg-[#11151a]/90 border-[#2b323b] text-[#9ca6b1] cursor-default'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold leading-tight">
                <span className="inline-flex items-center gap-1 truncate">
                  {ab.characterId === 'ironman' ? (
                    <Rocket className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                  ) : (
                    <Zap className={`w-3.5 h-3.5 shrink-0 ${ab.characterId === 'neo' ? 'text-[#4ade80]' : isActive ? 'text-[#bd453e]' : 'text-[#c6a66b]'}`} />
                  )}
                  <span className="truncate">{ab.abilityName}</span>
                </span>
                <span className="font-mono-tabular text-[10px] text-[#c6a66b] shrink-0">
                  {showTouchControls ? statusLabel : `[Q] ${statusLabel}`}
                </span>
              </div>
              <div className="mt-1 h-1 w-full rounded-[1px] bg-[#252c35] overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-100 ${barColor}`}
                  style={{ width: `${barPct}%` }}
                />
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[9px] text-[#9ca6b1]">
                <span className="truncate">{ab.characterName}</span>
                {isActive && ab.canToggleOff && <span className="text-[#edf0f2]">Q: ląduj</span>}
                {ab.radarScanActive && <span className="text-[#93c5fd]">Zwiad 3D</span>}
              </div>
            </button>
          );
        })()}

        {/* Mobile Compact Weapon Selector & Expandable 10-Weapon Drawer */}
        {isHumanArmed && showTouchControls && (
          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            <div className="hud-panel-amber rounded-xl p-0.5 flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => cycleWeaponStep(-1)}
                aria-label="Poprzednia broń"
                className="touch-none-zone min-w-[36px] min-h-[44px] rounded-lg bg-white/8 flex items-center justify-center text-[#f7efe0] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileArsenalOpen((o) => !o)}
                aria-label="Otwórz wybór 10 broni"
                className="touch-none-zone min-h-[44px] px-1.5 flex items-center gap-1 text-left focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
              >
                <WeaponIcon id={activeSpec.id} active compact />
                <div className="flex flex-col leading-tight">
                  <span className="text-[9.5px] font-bold text-[#f7efe0] whitespace-nowrap">
                    [{activeSpec.slotKey}] {activeSpec.shortName}
                  </span>
                  <span className="font-mono-tabular text-[9.5px] font-bold text-[#e2a04a] whitespace-nowrap">
                    {activeAmmo}/{activeMaxAmmo}
                  </span>
                </div>
                {mobileArsenalOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#cbbba0] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#cbbba0] shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => cycleWeaponStep(1)}
                aria-label="Następna broń"
                className="touch-none-zone min-w-[36px] min-h-[44px] rounded-lg bg-white/8 flex items-center justify-center text-[#f7efe0] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Mobile quick toggles for PiP scope / Bipod */}
            <div className="flex items-center gap-1.5">
              {activeSpec.hasPiP && (
                <button
                  type="button"
                  onClick={onCycleScope}
                  className={`touch-none-zone min-w-[48px] min-h-[48px] rounded-xl px-3 text-[10px] font-extrabold border focus-visible:outline-2 focus-visible:outline-[#76b7d8] ${
                    hud.weapon.scopeZoom > 0
                      ? 'bg-[#76b7d8] text-[#0d141b] border-[#76b7d8]'
                      : 'hud-panel text-[#f7efe0]'
                  }`}
                >
                  PiP {hud.weapon.scopeZoom > 0 ? `${hud.weapon.scopeZoom}×` : 'OFF'}
                </button>
              )}
              {activeSpec.bipodCapable && (
                <button
                  type="button"
                  onClick={onToggleBipod}
                  className={`touch-none-zone min-w-[48px] min-h-[48px] rounded-xl px-3 text-[10px] font-extrabold border focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                    hud.weapon.bipodDeployed
                      ? 'bg-[#e2a04a] text-[#12151b] border-[#e2a04a]'
                      : 'hud-panel text-[#f7efe0]'
                  }`}
                >
                  BIPOD {hud.weapon.bipodDeployed ? 'ON' : 'OFF'}
                </button>
              )}
            </div>

            {mobileArsenalOpen && (
              <div className="hud-panel rounded-2xl p-1.5 grid grid-cols-2 gap-1 w-[244px] max-h-[40vh] overflow-y-auto scroll-modal-y">
                {WEAPON_SPECS.map((spec) => {
                  const active = hud.weapon.activeWeapon === spec.id;
                  const ammo = hud.weapon.ammo[spec.id] ?? 0;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => {
                        onSelectWeapon(spec.id);
                        setMobileArsenalOpen(false);
                      }}
                      className={`touch-none-zone min-h-[48px] rounded-xl px-2 py-1 flex items-center gap-1.5 text-left ${
                        active ? 'bg-[#e2a04a]/25 border border-[#e2a04a]' : 'bg-white/5 border border-white/10'
                      }`}
                    >
                      <span className="font-mono-tabular text-[10px] font-extrabold text-[#e2a04a]">
                        {spec.slotKey}
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="text-[10px] font-bold text-[#f7efe0] truncate">{spec.shortName}</div>
                        <div className="font-mono-tabular text-[9.5px] text-[#cbbba0]">
                          {ammo}/{spec.magSize}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dual-Render PiP Optical Scope Bezel (GROT 7.62N DMR, slot 5) */}
      {pipActive && (
        <div
          className={`pointer-events-none fixed z-15 ${
            isMobile
              ? 'right-[16px] bottom-[196px] w-[132px] h-[132px]'
              : 'right-[16px] bottom-[112px] w-[176px] h-[176px]'
          }`}
        >
          <div className="relative w-full h-full rounded-full border-[5px] border-[#0b1014] ring-2 ring-[#e2a04a]/65 shadow-[0_0_24px_rgba(0,0,0,0.72)] overflow-hidden bg-transparent">
            <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
              <circle cx="50" cy="50" r="48.5" fill="none" stroke="rgba(11,16,20,0.85)" strokeWidth="3" />
              <line x1="8" y1="50" x2="43" y2="50" stroke="rgba(226,160,74,0.88)" strokeWidth="0.7" />
              <line x1="57" y1="50" x2="92" y2="50" stroke="rgba(226,160,74,0.88)" strokeWidth="0.7" />
              <line x1="50" y1="8" x2="50" y2="43" stroke="rgba(226,160,74,0.88)" strokeWidth="0.7" />
              <line x1="50" y1="57" x2="50" y2="92" stroke="rgba(226,160,74,0.88)" strokeWidth="0.7" />
              <circle cx="50" cy="50" r="1.2" fill="#ff6b52" />
              {[22, 30, 38, 62, 70, 78].map((p) => (
                <g key={p}>
                  <circle cx={p} cy="50" r="0.85" fill="rgba(247,239,224,0.9)" />
                  <circle cx="50" cy={p} r="0.85" fill="rgba(247,239,224,0.9)" />
                </g>
              ))}
            </svg>
            <div className="absolute top-1.5 left-1/2 -translate-x-1/2 rounded bg-[#0b1014]/85 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-extrabold text-[#e2a04a]">
              PiP {hud.weapon.scopeZoom}×
            </div>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-14 h-1 rounded-full bg-[#0b1014]/85 border border-white/15 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-75 ${
                  hud.weapon.breathHold ? 'bg-[#76b7d8]' : 'bg-[#e2a04a]'
                }`}
                style={{ width: `${Math.round(hud.weapon.breathStamina * 100)}%` }}
              />
            </div>
          </div>
          {!isMobile && (
            <button
              type="button"
              onClick={onCycleScope}
              className="pointer-events-auto absolute -top-7 right-0 rounded-md border border-[#e2a04a]/45 bg-[#0b1014]/90 px-2 py-0.5 text-[10px] font-bold text-[#f7efe0] hover:bg-[#e2a04a]/25 cursor-pointer"
            >
              [Z] Luneta {hud.weapon.scopeZoom}×
            </button>
          )}
        </div>
      )}

      {/* TPS Crosshair & Hitmarker (cyan Mark VII crosshair on ground for Iron Man, standard crosshair for others) */}
      {(isHumanArmed || (isIronManCombat && !isIronManAirborne)) && !mapOpen && hud.camMode !== 3 && (() => {
        const isIronManGround = isIronManCombat && !isIronManAirborne;
        const gap = isIronManGround ? 6 : Math.round(5 + hud.weapon.spread * 16);
        const hit = hud.weapon.hitMarker > 0;
        const tickTone = isIronManGround
          ? hud.ironman?.repulsorOverheated
            ? 'bg-[#ef4444]'
            : 'bg-[#38bdf8]/95'
          : hud.weapon.reloading
            ? 'bg-[#e2a04a]/80'
            : 'bg-[#f7efe0]/95';
        return (
          <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
            <div className="relative w-0 h-0">
              <div
                className={`absolute -left-[2px] -top-[2px] w-[4px] h-[4px] rounded-full shadow-[0_0_3px_rgba(0,0,0,0.95)] ${
                  isIronManGround ? 'bg-[#7dd3fc]' : 'bg-[#f7efe0]'
                }`}
              />
              <div
                className={`absolute -left-[1px] w-[2px] h-[7px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.9)] ${tickTone}`}
                style={{ bottom: `${gap}px` }}
              />
              <div
                className={`absolute -left-[1px] w-[2px] h-[7px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.9)] ${tickTone}`}
                style={{ top: `${gap}px` }}
              />
              <div
                className={`absolute -top-[1px] h-[2px] w-[7px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.9)] ${tickTone}`}
                style={{ right: `${gap}px` }}
              />
              <div
                className={`absolute -top-[1px] h-[2px] w-[7px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.9)] ${tickTone}`}
                style={{ left: `${gap}px` }}
              />
              {hit && (
                <>
                  <div className="absolute -left-[8px] -top-[8px] w-[7px] h-[2px] rotate-45 bg-[#ff6b52] shadow-[0_0_3px_rgba(0,0,0,0.9)]" />
                  <div className="absolute left-[1px] -top-[8px] w-[7px] h-[2px] -rotate-45 bg-[#ff6b52] shadow-[0_0_3px_rgba(0,0,0,0.9)]" />
                  <div className="absolute -left-[8px] top-[6px] w-[7px] h-[2px] -rotate-45 bg-[#ff6b52] shadow-[0_0_3px_rgba(0,0,0,0.9)]" />
                  <div className="absolute left-[1px] top-[6px] w-[7px] h-[2px] rotate-45 bg-[#ff6b52] shadow-[0_0_3px_rgba(0,0,0,0.9)]" />
                </>
              )}
              {!isIronManGround && hud.weapon.reloading && (
                <div className="absolute left-1/2 top-5 -translate-x-1/2 w-11 h-1 rounded-full bg-[#0b1014]/85 border border-white/20 overflow-hidden">
                  <div
                    className="h-full bg-[#e2a04a] origin-left"
                    style={{ width: `${Math.round(hud.weapon.reloadProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Center Interaction Hint (strips desktop 'E —' prefix on touch devices) */}
      {hud.hint && (() => {
        const touchHint = hud.hint.replace(/^E\s*[—–-]\s*/i, '');
        const hintLabel = showTouchControls
          ? touchHint.charAt(0).toUpperCase() + touchHint.slice(1)
          : hud.hint;
        return (
          <button
            type="button"
            data-testid="hud-action-hint"
            onClick={onAction}
            className={`pointer-events-auto touch-none-zone absolute left-1/2 -translate-x-1/2 rounded-xl bg-[#e2a04a] px-4 min-h-[44px] py-2 text-[13px] font-extrabold text-[#11151a] shadow-lg whitespace-nowrap shrink-0 cursor-pointer hover:brightness-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              showTouchControls
                ? 'bottom-[204px] max-w-[calc(100vw-24px)] truncate [@media(max-height:460px)]:bottom-[120px]'
                : (isHumanArmed || (isIronManCombat && !isIronManAirborne)) && !minimalDesktop
                  ? 'bottom-[142px]'
                  : 'bottom-[58px]'
            }`}
          >
            {hintLabel}
          </button>
        );
      })()}

      {/* Iron Man Mark VII Arc Flight HUD Reticle */}
      {hud.ability?.characterId === 'ironman' &&
        hud.ability.transformMix > 0.3 &&
        hud.ironman &&
        !mapOpen &&
        hud.camMode !== 3 &&
        (() => {
          const im = hud.ironman;
          const bankDeg = (-im.bankRad * 180) / Math.PI;
          const pitchPx = Math.max(-44, Math.min(44, im.pitchRad * 65));
          const hit = hud.weapon.hitMarker > 0;
          const reticleStroke = im.repulsorOverheated ? '#ef4444' : '#38bdf8';
          const modeLabel =
            im.mode === 'hover'
              ? 'ZAWIS'
              : im.mode === 'afterburner'
                ? 'DOPALACZ'
                : im.mode === 'landing'
                  ? 'LĄDOWANIE'
                  : 'LOT';
          return (
            <div
              data-testid="hud-ironman-reticle"
              aria-hidden="true"
              className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center"
            >
              {/* Left Airspeed / Mode Readout */}
              <div className="hidden sm:flex flex-col items-end pr-3 text-right font-mono-tabular leading-tight">
                <span className="text-[13px] font-bold text-[#7dd3fc] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {hud.kmh}
                </span>
                <span className="text-[9px] font-semibold tracking-wider text-[#38bdf8]/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  KM/H
                </span>
                <span
                  className={`mt-1 text-[9px] font-bold tracking-[0.14em] px-1 py-0.5 rounded-[2px] border bg-[#0b0e12]/75 ${
                    im.mode === 'afterburner'
                      ? 'border-[#f59e0b]/85 text-[#fbbf24]'
                      : im.mode === 'hover'
                        ? 'border-[#38bdf8]/75 text-[#7dd3fc]'
                        : 'border-[#38bdf8]/55 text-[#38bdf8]'
                  }`}
                >
                  {modeLabel}
                </span>
              </div>

              {/* Center Mark VII Repulsor / Unibeam Targeting HUD */}
              <div className="relative w-[164px] h-[164px] sm:w-[216px] sm:h-[216px] overflow-hidden">
                <svg
                  viewBox="-100 -100 200 200"
                  className="w-full h-full drop-shadow-[0_0_2px_rgba(0,0,0,0.95)]"
                >
                  {/* Dynamic Pitch/Bank Horizon Ladder */}
                  <g transform={`translate(0 ${pitchPx.toFixed(1)}) rotate(${bankDeg.toFixed(1)})`}>
                    <line x1="-68" y1="0" x2="-24" y2="0" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.68" />
                    <line x1="24" y1="0" x2="68" y2="0" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.68" />
                    <line x1="-68" y1="0" x2="-68" y2="6" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.68" />
                    <line x1="68" y1="0" x2="68" y2="6" stroke="#38bdf8" strokeWidth="1.2" strokeOpacity="0.68" />
                    <line x1="-38" y1="-28" x2="-20" y2="-28" stroke="#38bdf8" strokeWidth="0.95" strokeOpacity="0.45" />
                    <line x1="20" y1="-28" x2="38" y2="-28" stroke="#38bdf8" strokeWidth="0.95" strokeOpacity="0.45" />
                    <line x1="-38" y1="28" x2="-20" y2="28" stroke="#38bdf8" strokeWidth="0.95" strokeOpacity="0.45" strokeDasharray="3 3" />
                    <line x1="20" y1="28" x2="38" y2="28" stroke="#38bdf8" strokeWidth="0.95" strokeOpacity="0.45" strokeDasharray="3 3" />
                  </g>

                  {/* Gold/Cyan Corner Brackets */}
                  <path d="M -82 -52 L -82 -66 L -68 -66" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.68" />
                  <path d="M 82 -52 L 82 -66 L 68 -66" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.68" />
                  <path d="M -82 52 L -82 66 L -68 66" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.68" />
                  <path d="M 82 52 L 82 66 L 68 66" fill="none" stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.68" />

                  {/* Central Arc Reactor & Repulsor Ring */}
                  <circle cx="0" cy="0" r="16" fill="none" stroke={reticleStroke} strokeWidth="1.3" strokeOpacity="0.9" />
                  <circle
                    cx="0"
                    cy="0"
                    r="21"
                    fill="none"
                    stroke={im.unibeamReady ? '#fbbf24' : '#38bdf8'}
                    strokeWidth="1"
                    strokeOpacity={im.unibeamReady ? '0.75' : '0.28'}
                    strokeDasharray={im.unibeamReady ? '6 5' : '2 6'}
                  />
                  <line x1="-24" y1="0" x2="-11" y2="0" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="11" y1="0" x2="24" y2="0" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="0" y1="-22" x2="0" y2="-11" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="0" y1="11" x2="0" y2="22" stroke={reticleStroke} strokeWidth="1.25" />
                  <circle cx="0" cy="0" r="2.2" fill={im.unibeamReady ? '#fbbf24' : reticleStroke} />

                  {hit && (
                    <g stroke="#f59e0b" strokeWidth="2.1">
                      <line x1="-11" y1="-11" x2="-4" y2="-4" />
                      <line x1="11" y1="-11" x2="4" y2="-4" />
                      <line x1="-11" y1="11" x2="-4" y2="4" />
                      <line x1="11" y1="11" x2="4" y2="4" />
                    </g>
                  )}
                </svg>
                {im.repulsorOverheated && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 font-mono-tabular text-[9px] font-extrabold tracking-[0.14em] text-[#ef4444] bg-[#0b0e12]/88 border border-[#ef4444]/70 px-1.5 py-0.5 rounded-[2px] whitespace-nowrap">
                    PRZEGRZANIE REPULS.
                  </div>
                )}
              </div>

              {/* Right Altitude / Unibeam Status Readout */}
              <div className="hidden sm:flex flex-col items-start pl-3 text-left font-mono-tabular leading-tight">
                <span className="text-[13px] font-bold text-[#7dd3fc] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {hud.ability.altitudeAgl}
                </span>
                <span className="text-[9px] font-semibold tracking-wider text-[#38bdf8]/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  M AGL
                </span>
                <span
                  className={`mt-1 text-[9px] font-bold tracking-[0.1em] px-1 py-0.5 rounded-[2px] border bg-[#0b0e12]/80 ${
                    im.unibeamReady
                      ? 'border-[#fbbf24]/80 text-[#fbbf24]'
                      : 'border-[#38bdf8]/45 text-[#93c5fd]'
                  }`}
                >
                  {im.unibeamReady ? 'UNIBEAM' : `UNI ${im.unibeamCooldown.toFixed(1)}s`}
                </span>
              </div>
            </div>
          );
        })()}

      {/* AH-1Z Super Cobra Military Gunship HUD Reticle */}
      {hud.heli &&
        !mapOpen &&
        hud.camMode !== 3 &&
        (() => {
          const heli = hud.heli;
          const bankDeg = (-heli.bankRad * 180) / Math.PI;
          const pitchPx = Math.max(-44, Math.min(44, heli.pitchRad * 65));
          const hit = hud.weapon.hitMarker > 0;
          const reticleStroke = heli.cannonOverheated ? '#e0554d' : '#93c5a6';
          const modeLabel =
            heli.mode === 'parked'
              ? 'POSTÓJ'
              : heli.mode === 'landing'
                ? 'LĄDOWANIE'
                : heli.mode === 'hover'
                  ? 'ZAWIS'
                  : 'LOT';
          return (
            <div
              data-testid="hud-heli-reticle"
              aria-hidden="true"
              className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center"
            >
              <div className="hidden sm:flex flex-col items-end pr-3 text-right font-mono-tabular leading-tight">
                <span className="text-[13px] font-bold text-[#93c5a6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {hud.kmh}
                </span>
                <span className="text-[9px] font-semibold tracking-wider text-[#93c5a6]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  KM/H
                </span>
                <span className="mt-1 text-[9px] font-bold tracking-[0.14em] px-1 py-0.5 rounded-[2px] border border-[#93c5a6]/55 bg-[#0b0e12]/75 text-[#93c5a6]">
                  {modeLabel}
                </span>
              </div>

              <div className="relative w-[164px] h-[164px] sm:w-[216px] sm:h-[216px] overflow-hidden">
                <svg viewBox="-100 -100 200 200" className="w-full h-full drop-shadow-[0_0_2px_rgba(0,0,0,0.95)]">
                  <g transform={`translate(0 ${pitchPx.toFixed(1)}) rotate(${bankDeg.toFixed(1)})`}>
                    <line x1="-68" y1="0" x2="-24" y2="0" stroke="#93c5a6" strokeWidth="1.2" strokeOpacity="0.72" />
                    <line x1="24" y1="0" x2="68" y2="0" stroke="#93c5a6" strokeWidth="1.2" strokeOpacity="0.72" />
                    <line x1="-68" y1="0" x2="-68" y2="6" stroke="#93c5a6" strokeWidth="1.2" strokeOpacity="0.72" />
                    <line x1="68" y1="0" x2="68" y2="6" stroke="#93c5a6" strokeWidth="1.2" strokeOpacity="0.72" />
                    <line x1="-38" y1="-28" x2="-20" y2="-28" stroke="#93c5a6" strokeWidth="0.95" strokeOpacity="0.48" />
                    <line x1="20" y1="-28" x2="38" y2="-28" stroke="#93c5a6" strokeWidth="0.95" strokeOpacity="0.48" />
                    <line x1="-38" y1="28" x2="-20" y2="28" stroke="#93c5a6" strokeWidth="0.95" strokeOpacity="0.48" strokeDasharray="3 3" />
                    <line x1="20" y1="28" x2="38" y2="28" stroke="#93c5a6" strokeWidth="0.95" strokeOpacity="0.48" strokeDasharray="3 3" />
                  </g>
                  <path d="M -82 -52 L -82 -66 L -68 -66" fill="none" stroke="#93c5a6" strokeWidth="1.15" strokeOpacity="0.55" />
                  <path d="M 82 -52 L 82 -66 L 68 -66" fill="none" stroke="#93c5a6" strokeWidth="1.15" strokeOpacity="0.55" />
                  <path d="M -82 52 L -82 66 L -68 66" fill="none" stroke="#93c5a6" strokeWidth="1.15" strokeOpacity="0.55" />
                  <path d="M 82 52 L 82 66 L 68 66" fill="none" stroke="#93c5a6" strokeWidth="1.15" strokeOpacity="0.55" />
                  <circle cx="0" cy="0" r="14" fill="none" stroke={reticleStroke} strokeWidth="1.25" strokeOpacity="0.88" />
                  <line x1="-22" y1="0" x2="-10" y2="0" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="10" y1="0" x2="22" y2="0" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="0" y1="-20" x2="0" y2="-10" stroke={reticleStroke} strokeWidth="1.25" />
                  <line x1="0" y1="10" x2="0" y2="21" stroke={reticleStroke} strokeWidth="1.25" />
                  <circle cx="0" cy="0" r="2.1" fill={reticleStroke} />
                  {hit && (
                    <g stroke="#e0554d" strokeWidth="2.1">
                      <line x1="-11" y1="-11" x2="-4" y2="-4" />
                      <line x1="11" y1="-11" x2="4" y2="-4" />
                      <line x1="-11" y1="11" x2="-4" y2="4" />
                      <line x1="11" y1="11" x2="4" y2="4" />
                    </g>
                  )}
                </svg>
                {heli.cannonOverheated && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 font-mono-tabular text-[9px] font-extrabold tracking-[0.16em] text-[#e0554d] bg-[#0b0e12]/85 border border-[#bd453e]/70 px-1.5 py-0.5 rounded-[2px] whitespace-nowrap">
                    PRZEGRZANIE 20MM
                  </div>
                )}
              </div>

              <div className="hidden sm:flex flex-col items-start pl-3 text-left font-mono-tabular leading-tight">
                <span className="text-[13px] font-bold text-[#93c5a6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {heli.altitudeAgl}
                </span>
                <span className="text-[9px] font-semibold tracking-wider text-[#93c5a6]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  M AGL
                </span>
                {heli.searchlightOn && (
                  <span className="mt-1 text-[9px] font-bold tracking-[0.12em] px-1 py-0.5 rounded-[2px] border border-[#c6a66b]/75 bg-[#0b0e12]/80 text-[#c6a66b]">
                    REFLEKTOR
                  </span>
                )}
              </div>
            </div>
          );
        })()}

      {/* Touch-only Slim Single-Row Flight Telemetry Strip (Iron Man, Neo, or AH-1Z) */}
      {showTouchControls && (isIronManFlightHud || isNeoAirborne || isHeliActive) && (hud.ability || hud.heli) && (() => {
        const heli = hud.heli;
        const im = !heli && !isNeoAirborne ? hud.ironman : undefined;
        const isNeo = !heli && isNeoAirborne;
        const heatVal = heli ? heli.cannonHeat : (im?.repulsorHeat ?? 0);
        const overheated = heli ? heli.cannonOverheated : Boolean(im?.repulsorOverheated);
        const heatPct = Math.round(heatVal * 100);
        const heatTone = overheated ? 'bg-[#ef4444]' : heatPct > 68 ? 'bg-[#f59e0b]' : im ? 'bg-[#38bdf8]' : 'bg-[#93c5a6]';
        const aglVal = heli ? heli.altitudeAgl : (hud.ability?.altitudeAgl ?? 0);
        const flagText = heli
          ? heli.mode === 'parked'
            ? 'POSTÓJ'
            : heli.mode === 'hover'
              ? 'ZAWIS'
              : heli.mode === 'landing'
                ? 'LĄD.'
                : null
          : isNeo
            ? hud.kmh > 55
              ? 'DOPAL.'
              : 'LOT'
            : im?.mode === 'afterburner'
              ? 'DOPAL.'
              : im?.mode === 'hover'
                ? 'ZAWIS'
                : im?.mode === 'landing'
                  ? 'LĄD.'
                  : null;
        return (
          <div
            data-testid="hud-flight-telemetry"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[154px] min-[400px]:bottom-[160px] [@media(max-height:460px)]:bottom-2.5 rounded-lg border border-[#28303b]/90 bg-[#0b0f14]/84 px-2.5 py-1 flex items-center gap-2 text-[10px] font-mono-tabular text-[#edf0f2] whitespace-nowrap max-w-[94vw] overflow-hidden"
          >
            {im && (
              <>
                <span className="font-bold text-[#38bdf8] shrink-0">MK VII</span>
                <span aria-hidden="true" className="text-white/25">·</span>
              </>
            )}
            {isNeo && (
              <>
                <span className="font-bold text-[#4ade80] shrink-0">NEO · LOT</span>
                <span aria-hidden="true" className="text-white/25">·</span>
              </>
            )}
            <span className="font-bold text-[#edf0f2] shrink-0">{aglVal} m</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className="text-[#cfd6dd] shrink-0">{hud.kmh} km/h</span>
            {heli && (
              <>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span className={overheated ? 'font-bold text-[#e0554d]' : 'text-[#9fb0be]'}>20 mm</span>
                  <span className="w-10 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
                    <span className={`block h-full transition-[width] duration-75 ${heatTone}`} style={{ width: `${heatPct}%` }} />
                  </span>
                </span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="text-[#9fb0be]">HYDRA</span>
                  <span className={`font-bold ${heli.rockets === 0 ? 'text-[#e0554d]' : 'text-[#c6a66b]'}`}>
                    {heli.rockets}/{heli.maxRockets}
                  </span>
                </span>
              </>
            )}
            {im && (
              <>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span className={overheated ? 'font-bold text-[#ef4444]' : 'text-[#7dd3fc]'}>REP</span>
                  <span className="w-10 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
                    <span className={`block h-full transition-[width] duration-75 ${heatTone}`} style={{ width: `${heatPct}%` }} />
                  </span>
                </span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="text-[#9fb0be]">UNI</span>
                  <span className={`font-bold ${im.unibeamReady ? 'text-[#fbbf24]' : 'text-[#93c5fd]'}`}>
                    {im.unibeamReady ? 'GOT.' : `${im.unibeamCooldown.toFixed(1)}s`}
                  </span>
                </span>
              </>
            )}
            {flagText && (
              <>
                <span aria-hidden="true" className="hidden min-[400px]:inline text-white/25">·</span>
                <span
                  className={`hidden min-[400px]:inline font-bold shrink-0 ${
                    isNeo ? 'text-[#4ade80]' : im?.mode === 'afterburner' ? 'text-[#fbbf24]' : 'text-[#38bdf8]'
                  }`}
                >
                  {flagText}
                </span>
              </>
            )}
          </div>
        );
      })()}

      {/* Center Toast Notification (tucked into a discreet 1-line top whisper during F-22 / AH-1Z flight) */}
      {toast && (
        isFlightHudActive ? (
          <div className="pointer-events-none absolute left-1/2 top-2.5 sm:top-3 -translate-x-1/2 rounded-lg border border-[#28303b]/85 bg-[#0b0f14]/80 px-3 py-1 flex items-center gap-1.5 text-[11px] max-w-[70vw] sm:max-w-[52vw] z-20 whitespace-nowrap truncate">
            <span className="font-bold text-[#c6a66b] shrink-0">{toast.title}</span>
            {toast.body && (
              <>
                <span aria-hidden="true" className="text-white/25 shrink-0">·</span>
                <span className="text-[#cfd6dd] truncate">{toast.body}</span>
              </>
            )}
          </div>
        ) : (
          <div className="hud-panel absolute left-1/2 top-[292px] sm:top-[14%] -translate-x-1/2 rounded-2xl px-4 sm:px-5 py-2 sm:py-2.5 text-center max-w-[84vw] z-20 pointer-events-none">
            <div className="text-[14px] sm:text-[15px] font-extrabold text-[#c6a66b]">{toast.title}</div>
            <div className="text-[11px] sm:text-xs text-[#cfd6dd] mt-0.5">{toast.body}</div>
          </div>
        )
      )}

      {/* Desktop Iron Man Ground Repulsor / Unibeam Combat Bar */}
      {isIronManCombat && !isIronManAirborne && !showTouchControls && !minimalDesktop && hud.ironman && (
        <div
          data-testid="hud-ironman-ground-bar"
          className="pointer-events-none absolute left-1/2 bottom-10 -translate-x-1/2 flex items-center gap-2.5 hud-panel rounded-xl px-3.5 py-1.5 text-[11px] font-mono-tabular whitespace-nowrap max-w-[96vw]"
        >
          <span className="font-bold text-[#38bdf8]">MARK VII</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className={hud.ironman.repulsorOverheated ? 'font-bold text-[#ef4444]' : 'text-[#7dd3fc]'}>
              [LPM] REPULSORY
            </span>
            <span className="w-16 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
              <span
                className={`block h-full transition-[width] duration-75 ${
                  hud.ironman.repulsorOverheated
                    ? 'bg-[#ef4444]'
                    : hud.ironman.repulsorHeat > 0.68
                      ? 'bg-[#f59e0b]'
                      : 'bg-[#38bdf8]'
                }`}
                style={{ width: `${Math.round(hud.ironman.repulsorHeat * 100)}%` }}
              />
            </span>
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="inline-flex items-center gap-1.5">
            <span className={hud.ironman.unibeamReady ? 'font-bold text-[#fbbf24]' : 'text-[#93c5fd]'}>
              [PPM / F] UNIBEAM
            </span>
            <span className="w-14 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
              <span
                className={`block h-full transition-[width] duration-75 ${
                  hud.ironman.unibeamReady ? 'bg-[#fbbf24]' : 'bg-[#38bdf8]'
                }`}
                style={{ width: `${Math.round(hud.ironman.unibeamProgress * 100)}%` }}
              />
            </span>
            <span className={hud.ironman.unibeamReady ? 'text-[#fbbf24] font-bold' : 'text-[#9fb0be]'}>
              {hud.ironman.unibeamReady ? 'GOTOWY' : `${hud.ironman.unibeamCooldown.toFixed(1)}s`}
            </span>
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="text-[#c6a66b] font-semibold">[Q] Start lotu</span>
        </div>
      )}

      {/* Desktop 10-Weapon Arsenal Bar & Active Tactical Status */}
      {isHumanArmed && !showTouchControls && !minimalDesktop && (
        <div className="pointer-events-auto absolute left-1/2 bottom-10 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[96vw]">
          <div className="hud-panel rounded-xl px-3 py-1 flex items-center gap-2 text-[11px] whitespace-nowrap">
            <span className="font-bold text-[#f7efe0]">{activeSpec.name}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className="font-mono-tabular text-[#84bedb]">{activeSpec.caliber}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className={`font-mono-tabular font-bold ${activeAmmo === 0 ? 'text-[#f87171]' : 'text-[#e2a04a]'}`}>
              {activeAmmo} / {activeMaxAmmo}
              {activeAmmo === 0 ? ' (brak)' : ''}
            </span>
            {hud.weapon.fsmState !== 'idle' && (
              <>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="font-mono-tabular text-[10px] text-[#dfd3bd]">{hud.weapon.fsmState}</span>
              </>
            )}
            {activeSpec.suppressed && (
              <>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="text-[10px] font-semibold text-[#6ee7b7]">Tłumik</span>
              </>
            )}
            {activeSpec.bipodCapable && (
              <button
                type="button"
                onClick={onToggleBipod}
                className={`ml-1 rounded-md px-2 py-0.5 text-[10px] font-bold cursor-pointer border whitespace-nowrap shrink-0 transition ${
                  hud.weapon.bipodDeployed
                    ? 'bg-[#e2a04a] text-[#11151a] border-[#e2a04a]'
                    : 'bg-white/5 text-[#cbbba0] border-white/15 hover:border-[#e2a04a]/60'
                }`}
              >
                [B] Dwójnóg {hud.weapon.bipodDeployed ? 'ON' : 'OFF'}
              </button>
            )}
            {activeSpec.hasPiP && (
              <button
                type="button"
                onClick={onCycleScope}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold cursor-pointer border whitespace-nowrap shrink-0 transition ${
                  hud.weapon.scopeZoom > 0
                    ? 'bg-[#76b7d8] text-[#0d141b] border-[#76b7d8]'
                    : 'bg-white/5 text-[#cbbba0] border-white/15 hover:border-[#76b7d8]/60'
                }`}
              >
                [Z] PiP {hud.weapon.scopeZoom > 0 ? `${hud.weapon.scopeZoom}×` : 'OFF'}
              </button>
            )}
          </div>

          <div className="flex items-stretch gap-1 overflow-x-auto max-w-full px-1">
            {WEAPON_SPECS.map((spec) => {
              const active = hud.weapon.activeWeapon === spec.id;
              const ammo = hud.weapon.ammo[spec.id] ?? 0;
              const lowAmmo = ammo === 0;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => onSelectWeapon(spec.id)}
                  aria-label={`Broń ${spec.slotKey}: ${spec.name}`}
                  aria-pressed={active}
                  className={`relative overflow-hidden touch-none-zone cursor-pointer rounded-xl px-2 py-1 min-h-[44px] flex items-center gap-1.5 text-left transition whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                    active
                      ? 'hud-panel-amber border-[#e2a04a]'
                      : 'hud-panel opacity-82 hover:opacity-100'
                  }`}
                >
                  <span
                    className={`font-mono-tabular inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-extrabold shrink-0 ${
                      active ? 'bg-[#e2a04a] text-[#11151a]' : 'bg-white/10 text-[#d6c7ad]'
                    }`}
                  >
                    {spec.slotKey}
                  </span>
                  <WeaponIcon id={spec.id} active={active} compact />
                  <div className="flex flex-col leading-tight">
                    <span className={`text-[10.5px] font-bold ${active ? 'text-[#f7efe0]' : 'text-[#d6c7ad]'}`}>
                      {spec.shortName}
                    </span>
                    <span
                      className={`font-mono-tabular text-[10px] font-bold ${
                        lowAmmo ? 'text-[#f87171]' : active ? 'text-[#e2a04a]' : 'text-[#b8aa92]'
                      }`}
                    >
                      {ammo}/{spec.magSize}
                    </span>
                  </div>
                  {active && hud.weapon.reloading && (
                    <div className="absolute inset-x-0 bottom-0 h-[2.5px] bg-white/15">
                      <div
                        className="h-full bg-[#e2a04a]"
                        style={{ width: `${Math.round(hud.weapon.reloadProgress * 100)}%` }}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Desktop Bottom Bar: Slim Flight Telemetry Strip in Flight OR Key Legend on Ground + Zen [H] */}
      {!showTouchControls && (
        <div className="pointer-events-auto absolute left-1/2 bottom-2 -translate-x-1/2 flex items-center gap-1.5 max-w-[96vw] z-10">
          {!minimalDesktop && isFlightHudActive && (hud.ability || hud.heli) && (() => {
            const heli = hud.heli;
            const im = !heli && !isNeoAirborne ? hud.ironman : undefined;
            const isNeo = !heli && isNeoAirborne;
            const heatVal = heli ? heli.cannonHeat : (im?.repulsorHeat ?? 0);
            const overheated = heli ? heli.cannonOverheated : Boolean(im?.repulsorOverheated);
            const heatPct = Math.round(heatVal * 100);
            const heatTone = overheated ? 'bg-[#ef4444]' : heatPct > 68 ? 'bg-[#f59e0b]' : im ? 'bg-[#38bdf8]' : 'bg-[#93c5a6]';
            const aglVal = heli ? heli.altitudeAgl : (hud.ability?.altitudeAgl ?? 0);
            const modeFlag = heli
              ? heli.mode === 'parked'
                ? 'POSTÓJ'
                : heli.mode === 'hover'
                  ? 'ZAWIS'
                  : heli.mode === 'landing'
                    ? 'LĄD.'
                    : null
              : isNeo
                ? hud.kmh > 55
                  ? 'DOPAL.'
                  : 'SWOBODNY LOT'
                : im?.mode === 'afterburner'
                  ? 'DOPAL.'
                  : im?.mode === 'hover'
                    ? 'ZAWIS'
                    : im?.mode === 'landing'
                      ? 'LĄD.'
                      : null;
            return (
              <div
                data-testid="hud-flight-telemetry"
                className="pointer-events-auto rounded-lg border border-[#28303b]/90 bg-[#0b0f14]/84 px-3 min-h-[28px] py-1 flex items-center gap-2.5 text-[11px] font-mono-tabular text-[#edf0f2] whitespace-nowrap"
              >
                {heli && (
                  <>
                    <span className="font-bold text-[#38bdf8] shrink-0">AH-1Z</span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                  </>
                )}
                {im && (
                  <>
                    <span className="font-bold text-[#38bdf8] shrink-0">MARK VII</span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                  </>
                )}
                {isNeo && (
                  <>
                    <span className="font-bold text-[#4ade80] shrink-0">NEO · LOT</span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                  </>
                )}
                <span className="font-bold text-[#edf0f2] shrink-0">
                  {aglVal} <span className="text-[9.5px] font-medium text-[#9fb0be]">m</span>
                </span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="text-[#dce3ea] shrink-0">
                  {hud.kmh} <span className="text-[9.5px] text-[#9fb0be]">km/h</span>
                </span>
                {heli && (
                  <>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className={`text-[10px] font-semibold ${overheated ? 'text-[#e0554d]' : 'text-[#9fb0be]'}`}>
                        20 mm
                      </span>
                      <span className="w-14 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
                        <span
                          className={`block h-full transition-[width] duration-75 ${heatTone}`}
                          style={{ width: `${heatPct}%` }}
                        />
                      </span>
                      {overheated && <span className="text-[9.5px] font-bold text-[#e0554d]">PRZEGRZ.</span>}
                    </span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-semibold text-[#9fb0be]">
                        HYDRA{' '}
                        <span className={`font-bold ${heli.rockets === 0 ? 'text-[#e0554d]' : 'text-[#c6a66b]'}`}>
                          {heli.rockets}/{heli.maxRockets}
                        </span>
                      </span>
                      {heli.rockets < heli.maxRockets && (
                        <span className="w-8 h-[2px] bg-white/12 overflow-hidden inline-block">
                          <span
                            className="block h-full bg-[#93c5a6]"
                            style={{ width: `${Math.round(heli.rocketReloadProgress * 100)}%` }}
                          />
                        </span>
                      )}
                    </span>
                  </>
                )}
                {im && (
                  <>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className={`text-[10px] font-semibold ${overheated ? 'text-[#ef4444]' : 'text-[#7dd3fc]'}`}>
                        REPULSORY
                      </span>
                      <span className="w-14 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
                        <span
                          className={`block h-full transition-[width] duration-75 ${heatTone}`}
                          style={{ width: `${heatPct}%` }}
                        />
                      </span>
                      {overheated && <span className="text-[9.5px] font-bold text-[#ef4444]">PRZEGRZ.</span>}
                    </span>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className={`text-[10px] font-semibold ${im.unibeamReady ? 'text-[#fbbf24]' : 'text-[#9fb0be]'}`}>
                        UNIBEAM
                      </span>
                      <span className="w-10 h-1.5 rounded-[1px] bg-white/12 overflow-hidden inline-block">
                        <span
                          className={`block h-full transition-[width] duration-75 ${
                            im.unibeamReady ? 'bg-[#fbbf24]' : 'bg-[#38bdf8]'
                          }`}
                          style={{ width: `${Math.round(im.unibeamProgress * 100)}%` }}
                        />
                      </span>
                      <span className={`text-[10px] font-bold ${im.unibeamReady ? 'text-[#fbbf24]' : 'text-[#93c5fd]'}`}>
                        {im.unibeamReady ? 'GOTOWY' : `${im.unibeamCooldown.toFixed(1)}s`}
                      </span>
                    </span>
                  </>
                )}
                {heli && (
                  <>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        inputRef.current.heliSearchlight = true;
                      }}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold border cursor-pointer transition ${
                        heli.searchlightOn
                          ? 'bg-[#c6a66b] text-[#0e1217] border-[#c6a66b]'
                          : 'bg-white/5 text-[#b8c4ce] border-white/15 hover:border-[#c6a66b]/60'
                      }`}
                    >
                      <Lightbulb className="w-3 h-3" />
                      [L] Refl.
                    </button>
                  </>
                )}
                {modeFlag && (
                  <>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <span
                      className={`text-[10px] font-bold shrink-0 ${
                        isNeo ? 'text-[#4ade80]' : im?.mode === 'afterburner' ? 'text-[#fbbf24]' : 'text-[#38bdf8]'
                      }`}
                    >
                      {modeFlag}
                    </span>
                  </>
                )}
              </div>
            );
          })()}

          {!minimalDesktop && !isFlightHudActive && (
            <div className="hud-panel rounded-xl px-3.5 py-1 text-[11px] text-[#dfd3bd] whitespace-nowrap truncate">
              {isIronManCombat
                ? 'WASD ruch · Shift bieg · Spacja skok · Q start lotu · LPM repulsory · PPM/F Unibeam · E wsiądź · M mapa · C kamera · T pora · Esc menu'
                : isNeoSelected
                  ? 'WASD ruch · Shift sprint · Spacja Super Skok · Spacja w locie / Q Lot 3D · 1-0 broń · LPM strzał · E wsiądź · M mapa · Esc menu'
                  : hud.ability?.characterId === 'wonderwoman'
                    ? 'WASD ruch · Shift Super Sprint · Spacja Super/Podwójny Skok · Q Boska Aura · 1-0 broń · LPM strzał · E wsiądź · Esc menu'
                    : 'WASD ruch · Shift bieg · Spacja skok/hamulec · 1-0 broń · LPM strzał · PPM/Z celownik · R przeładuj · E wsiądź · M mapa · C kamera · T pora · Esc menu'}
            </div>
          )}

          {isFlightHudActive && !minimalDesktop && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="hud-jet-help-toggle"
                onClick={() => setJetHelpOpen((o) => !o)}
                aria-expanded={jetHelpOpen}
                aria-label="Pokaż skróty sterowania lotem"
                title="Sterowanie lotem"
                className={`rounded-lg border px-2 min-w-[28px] min-h-[28px] inline-flex items-center justify-center font-mono-tabular text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition focus-visible:outline-2 focus-visible:outline-[#c6a66b] ${
                  jetHelpOpen
                    ? 'bg-[#c6a66b] border-[#c6a66b] text-[#0e1217]'
                    : 'bg-[#0b0f14]/76 border-[#28303b]/90 text-[#b8c4ce] hover:text-[#edf0f2] hover:border-[#c6a66b]/60'
                }`}
              >
                ?
              </button>

              {jetHelpOpen && (
                <div
                  data-testid="hud-jet-help-popover"
                  role="dialog"
                  aria-label="Sterowanie lotem"
                  className="absolute right-0 bottom-9 w-[264px] rounded-xl border border-[#2c3540] bg-[#0b0f14]/94 px-3 py-2.5 text-[11px] text-[#dce3ea] shadow-[0_12px_32px_rgba(0,0,0,0.72)]"
                >
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10">
                    <span className="font-display text-[11.5px] font-bold text-[#edf0f2]">
                      {isHeliActive
                        ? 'Sterowanie AH-1Z Cobra'
                        : isNeoAirborne
                          ? 'Sterowanie lotem Neo'
                          : 'Sterowanie Iron Manem'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setJetHelpOpen(false)}
                      aria-label="Zamknij podpowiedź sterowania"
                      className="text-[#9fb0be] hover:text-[#edf0f2] cursor-pointer p-0.5 rounded focus-visible:outline-2 focus-visible:outline-[#c6a66b]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {(isHeliActive
                      ? [
                          ['WASD', 'Przechył / zawis'],
                          ['Spacja / Ctrl', 'W górę / w dół'],
                          ['Shift', 'Pełna moc'],
                          ['LPM', 'Działko M197 20 mm'],
                          ['PPM / F', 'Rakiety Hydra-70'],
                          ['L', 'Reflektor nocny'],
                          ['E', 'Wysiadka (< 4 m)'],
                          ['C', 'Kamera TPP / Kokpit'],
                        ]
                      : isNeoAirborne
                        ? [
                            ['WASD', 'Lot / zawis we wszystkich kier.'],
                            ['Spacja / Ctrl', 'W górę / w dół (X: obniż)'],
                            ['Shift', 'Dopalacz ponaddźwiękowy'],
                            ['Q', 'Bezpieczne lądowanie'],
                            ['C / M / H', 'Kamera / mapa / ukryj'],
                          ]
                        : [
                            ['WASD', 'Lot / zawis we wszystkich kier.'],
                            ['Spacja / Ctrl', 'W górę / w dół (X: obniż)'],
                            ['Shift', 'Dopalacz odrzutowy'],
                            ['LPM', 'Repulsory dłoni'],
                            ['PPM / F', 'Wiązka z reaktora (Unibeam)'],
                            ['Q', 'Bezpieczne lądowanie'],
                            ['C / M / H', 'Kamera / mapa / ukryj'],
                          ]
                    ).map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-2 leading-tight">
                        <span className="font-mono-tabular text-[10px] font-bold text-[#c6a66b] whitespace-nowrap">
                          {key}
                        </span>
                        <span className="text-[#cfd6dd] text-right truncate">{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            data-testid="hud-zen-toggle"
            onClick={() => setHudMinimal((v) => !v)}
            aria-pressed={minimalDesktop}
            title="Przełącz czysty widok [H]"
            className={`${
              isFlightHudActive
                ? 'rounded-lg border border-[#28303b]/90 bg-[#0b0f14]/76'
                : 'hud-panel rounded-xl'
            } px-2.5 py-1 min-h-[28px] inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#cbbba0] hover:text-[#f7efe0] hover:border-[#e2a04a]/50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]`}
          >
            {minimalDesktop ? <Eye className="w-3.5 h-3.5 text-[#e2a04a]" /> : <EyeOff className="w-3.5 h-3.5" />}
            {minimalDesktop ? 'Pokaż HUD [H]' : 'Ukryj [H]'}
          </button>
        </div>
      )}

      {/* Mobile Touch Controls (Generous Semi-Floating Joystick Zone + DOM Transform + Simultaneous Multi-Touch) */}
      {showTouchControls && (
        <>
          <div
            data-testid="touch-joystick-zone"
            onPointerDown={(e) => {
              if (joyPointerId.current !== null && joyPointerId.current !== e.pointerId) return;
              joyPointerId.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              beginJoystick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (joyPointerId.current === e.pointerId) updateJoystick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (joyPointerId.current === e.pointerId) resetJoystick();
            }}
            onPointerCancel={(e) => {
              if (joyPointerId.current === e.pointerId) resetJoystick();
            }}
            onLostPointerCapture={(e) => {
              if (joyPointerId.current === e.pointerId) resetJoystick();
            }}
            className="pointer-events-auto touch-none-zone absolute left-0 bottom-0 w-[152px] h-[156px] min-[400px]:w-[168px] min-[400px]:h-[172px] [@media(max-height:460px)]:w-[136px] [@media(max-height:460px)]:h-[136px] flex items-end justify-start pl-[10px] pb-[max(26px,calc(env(safe-area-inset-bottom,0px)+20px))] [@media(max-height:460px)]:pb-[18px]"
          >
            <div
              ref={joyRef}
              data-testid="touch-joystick"
              className={`relative will-change-transform w-[104px] h-[104px] min-[400px]:w-[116px] min-[400px]:h-[116px] [@media(max-height:460px)]:w-[96px] [@media(max-height:460px)]:h-[96px] rounded-full border-2 bg-[#0d141b]/82 shadow-xl flex items-center justify-center transition-colors ${
                joySprinting ? 'border-[#e2a04a]' : 'border-[#76b7d8]/50'
              }`}
            >
              <div className="w-[58px] h-[58px] min-[400px]:w-[64px] min-[400px]:h-[64px] rounded-full border border-white/12 pointer-events-none" />
              <div
                ref={joyKnobRef}
                className="pointer-events-none will-change-transform absolute w-[42px] h-[42px] min-[400px]:w-[44px] min-[400px]:h-[44px] rounded-full bg-gradient-to-br from-[#f3bd68] to-[#cc7d29] border-2 border-white/65 shadow-lg"
              />
              <span
                data-testid="touch-joystick-label"
                className={`pointer-events-none absolute -bottom-4 text-[9px] font-bold tracking-[0.12em] whitespace-nowrap ${
                  joySprinting ? 'text-[#e2a04a]' : 'text-[#f3ead7]/75'
                }`}
              >
                {isAnyCharFlight || isHeliActive
                  ? joySprinting
                    ? isHeliActive
                      ? 'TURBO'
                      : 'DOPAL.'
                    : 'LOT'
                  : joySprinting
                    ? 'BIEG'
                    : isOnFootHud
                      ? 'RUCH'
                      : 'Steruj'}
              </span>
            </div>
          </div>

          {isIronManCombat && (
            <>
              {/* Chest Arc Unibeam Button (works on ground and in flight) */}
              <button
                type="button"
                data-testid="touch-ironman-unibeam-btn"
                aria-label={
                  !hud.ironman || hud.ironman.unibeamReady
                    ? 'Wystrzel wiązkę Unibeam z reaktora w klatce'
                    : `Ładowanie Unibeam (${hud.ironman.unibeamCooldown.toFixed(1)}s)`
                }
                disabled={Boolean(hud.ironman && !hud.ironman.unibeamReady)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!hud.ironman || hud.ironman.unibeamReady) {
                    inputRef.current.jetMissile = true;
                  }
                }}
                className={`pointer-events-auto touch-none-zone absolute right-[126px] min-[400px]:right-[140px] [@media(max-height:460px)]:right-[184px] bottom-[88px] min-[400px]:bottom-[96px] [@media(max-height:460px)]:bottom-[78px] w-[52px] h-[52px] rounded-xl border shadow-lg flex flex-col items-center justify-center gap-0.5 text-[9px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white ${
                  !hud.ironman || hud.ironman.unibeamReady
                    ? 'bg-[#0f1c2b] border-[#fbbf24] text-[#fef3c7]'
                    : 'bg-[#101419] border-[#28303b] text-[#6d7784] opacity-75'
                }`}
              >
                <Sparkles className={`w-3.5 h-3.5 ${!hud.ironman || hud.ironman.unibeamReady ? 'text-[#fbbf24]' : 'text-[#6d7784]'}`} />
                {!hud.ironman || hud.ironman.unibeamReady ? 'Unibeam' : `${hud.ironman.unibeamCooldown.toFixed(1)}s`}
              </button>

              {/* Hand Repulsors Fire + Drag-to-Aim Button */}
              <button
                type="button"
                data-testid="touch-ironman-fire-btn"
                aria-label="Repulsory dłoni (przeciągnij, aby celować)"
                onPointerDown={(e) => {
                  firePointerId.current = e.pointerId;
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  inputRef.current.fire = true;
                }}
                onPointerMove={(e) => {
                  if (firePointerId.current !== e.pointerId) return;
                  const dx = Math.max(-70, Math.min(70, e.clientX - fireLastPosRef.current.x));
                  const dy = Math.max(-70, Math.min(70, e.clientY - fireLastPosRef.current.y));
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  inputRef.current.lookX += dx * 1.15;
                  inputRef.current.lookY += dy * 0.9;
                }}
                onPointerUp={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onPointerCancel={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onLostPointerCapture={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                className={`pointer-events-auto touch-none-zone absolute right-[120px] min-[400px]:right-[132px] [@media(max-height:460px)]:right-[176px] bottom-4 w-[62px] h-[62px] min-[400px]:w-[68px] min-[400px]:h-[68px] [@media(max-height:460px)]:w-[56px] [@media(max-height:460px)]:h-[56px] rounded-full border-2 shadow-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white ${
                  hud.ironman?.repulsorOverheated
                    ? 'bg-[#2a1718] border-[#ef4444] text-[#fca5a5]'
                    : 'bg-gradient-to-br from-[#0ea5e9] to-[#1d4ed8] border-[#7dd3fc]/80 text-[#f0f9ff]'
                }`}
              >
                <Zap className="w-5 h-5" />
                Repuls.
              </button>
            </>
          )}

          {isHeliActive && hud.heli && (
            <>
              {/* Hydra-70 Rocket Button */}
              <button
                type="button"
                data-testid="touch-jet-missile-btn"
                aria-label={`Wystrzel rakietę Hydra (${hud.heli.rockets} szt.)`}
                disabled={hud.heli.rockets <= 0}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (hud.heli && hud.heli.rockets > 0) {
                    inputRef.current.jetMissile = true;
                  }
                }}
                className={`pointer-events-auto touch-none-zone absolute right-[126px] min-[400px]:right-[140px] [@media(max-height:460px)]:right-[184px] bottom-[88px] min-[400px]:bottom-[96px] [@media(max-height:460px)]:bottom-[78px] w-[52px] h-[52px] rounded-xl border shadow-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white ${
                  hud.heli.rockets > 0
                    ? 'bg-[#171c22] border-[#c6a66b] text-[#edf0f2]'
                    : 'bg-[#101419] border-[#28303b] text-[#6d7784] opacity-70'
                }`}
              >
                <span className="font-mono-tabular text-[12px] leading-none text-[#c6a66b]">
                  {hud.heli.rockets}
                </span>
                HYDRA
              </button>

              {/* 20 mm Cannon Fire + Drag-to-Aim */}
              <button
                type="button"
                data-testid="touch-jet-fire-btn"
                aria-label="Działko 20 mm (przeciągnij, aby celować)"
                onPointerDown={(e) => {
                  firePointerId.current = e.pointerId;
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  inputRef.current.fire = true;
                }}
                onPointerMove={(e) => {
                  if (firePointerId.current !== e.pointerId) return;
                  const dx = Math.max(-70, Math.min(70, e.clientX - fireLastPosRef.current.x));
                  const dy = Math.max(-70, Math.min(70, e.clientY - fireLastPosRef.current.y));
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  inputRef.current.lookX += dx * 1.15;
                  inputRef.current.lookY += dy * 0.9;
                }}
                onPointerUp={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onPointerCancel={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onLostPointerCapture={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                className={`pointer-events-auto touch-none-zone absolute right-[120px] min-[400px]:right-[132px] [@media(max-height:460px)]:right-[176px] bottom-4 w-[62px] h-[62px] min-[400px]:w-[68px] min-[400px]:h-[68px] [@media(max-height:460px)]:w-[56px] [@media(max-height:460px)]:h-[56px] rounded-full border-2 shadow-xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white ${
                  hud.heli.cannonOverheated
                    ? 'bg-[#2a1718] border-[#bd453e] text-[#e0554d]'
                    : 'bg-[#8f2d28] border-[#e5a89f]/70 text-[#f7f2ec]'
                }`}
              >
                <Crosshair className="w-5 h-5" />
                20 mm
              </button>
            </>
          )}

          {isHumanArmed && (
            <>
              <button
                type="button"
                data-testid="touch-aim-btn"
                aria-label="Celuj"
                onPointerDown={(e) => {
                  aimPointerId.current = e.pointerId;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  inputRef.current.aim = true;
                }}
                onPointerUp={(e) => {
                  if (aimPointerId.current === e.pointerId) {
                    aimPointerId.current = null;
                    inputRef.current.aim = false;
                  }
                }}
                onPointerCancel={(e) => {
                  if (aimPointerId.current === e.pointerId) {
                    aimPointerId.current = null;
                    inputRef.current.aim = false;
                  }
                }}
                onLostPointerCapture={(e) => {
                  if (aimPointerId.current === e.pointerId) {
                    aimPointerId.current = null;
                    inputRef.current.aim = false;
                  }
                }}
                className={`pointer-events-auto touch-none-zone absolute right-[126px] min-[400px]:right-[140px] [@media(max-height:460px)]:right-[184px] bottom-[88px] min-[400px]:bottom-[96px] [@media(max-height:460px)]:bottom-[78px] w-[48px] h-[48px] min-[400px]:w-[52px] min-[400px]:h-[52px] rounded-full border shadow-lg flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white ${
                  hud.weapon.aiming
                    ? 'bg-[#76b7d8] text-[#0d141b] border-white'
                    : 'hud-panel text-[#f7efe0]'
                }`}
              >
                <Eye className="w-4 h-4" />
                Celuj
              </button>

              <button
                type="button"
                data-testid="touch-fire-btn"
                aria-label="Strzelaj (przeciągnij, aby celować)"
                onPointerDown={(e) => {
                  firePointerId.current = e.pointerId;
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  inputRef.current.fire = true;
                }}
                onPointerMove={(e) => {
                  if (firePointerId.current !== e.pointerId) return;
                  const dx = Math.max(-70, Math.min(70, e.clientX - fireLastPosRef.current.x));
                  const dy = Math.max(-70, Math.min(70, e.clientY - fireLastPosRef.current.y));
                  fireLastPosRef.current = { x: e.clientX, y: e.clientY };
                  inputRef.current.lookX += dx * 1.15;
                  inputRef.current.lookY += dy * 0.9;
                }}
                onPointerUp={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onPointerCancel={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                onLostPointerCapture={(e) => {
                  if (firePointerId.current === e.pointerId) {
                    firePointerId.current = null;
                    inputRef.current.fire = false;
                  }
                }}
                className="pointer-events-auto touch-none-zone absolute right-[120px] min-[400px]:right-[132px] [@media(max-height:460px)]:right-[176px] bottom-4 w-[62px] h-[62px] min-[400px]:w-[68px] min-[400px]:h-[68px] [@media(max-height:460px)]:w-[56px] [@media(max-height:460px)]:h-[56px] rounded-full bg-gradient-to-br from-[#f2875a] to-[#c9472c] text-[#fff6ec] border-2 border-[#ffd4bd]/70 shadow-xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Crosshair className="w-5 h-5 min-[400px]:w-6 min-[400px]:h-6" />
                Ogień
              </button>
            </>
          )}

          <div className="pointer-events-auto absolute hud-safe-br grid grid-cols-2 [@media(max-height:460px)]:grid-cols-3 gap-1.5 min-[400px]:gap-2 [@media(max-height:460px)]:gap-1.5">
            <button
              type="button"
              onClick={onCycleTime}
              aria-label="Zmień porę dnia"
              className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
            >
              <Sun className="w-4 h-4 text-[#76b7d8]" />
              Pora
            </button>
            <button
              type="button"
              onClick={onCycleCamera}
              aria-label="Zmień widok kamery"
              className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
            >
              <Camera className="w-4 h-4 text-[#76b7d8]" />
              Cam
            </button>
            {isAnyCharFlight || isHeliActive ? (
              <>
                {isHeliActive ? (
                  <>
                    <button
                      type="button"
                      onClick={onAction}
                      aria-label="Wysiądź ze śmigłowca"
                      className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl border-[#e2a04a]/55 text-[#edf0f2] flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                    >
                      <ArrowRightLeft className="w-4 h-4 text-[#e2a04a]" />
                      Wyjdź
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        inputRef.current.heliSearchlight = true;
                      }}
                      aria-label="Przełącz reflektor nocny"
                      className={`touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[8.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#c6a66b] ${
                        hud.heli?.searchlightOn
                          ? 'bg-[#c6a66b] border-[#c6a66b] text-[#0e1217]'
                          : 'hud-panel border-[#c6a66b]/55 text-[#c6a66b]'
                      }`}
                    >
                      <Lightbulb className="w-4 h-4" />
                      Refl.
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="touch-ironman-land-btn"
                      onClick={onTriggerAbility}
                      aria-label="Wyląduj bezpiecznie"
                      className={`hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl text-[#edf0f2] flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 ${
                        isNeoAirborne
                          ? 'border-[#22c55e]/70 focus-visible:outline-[#4ade80]'
                          : 'border-[#38bdf8]/70 focus-visible:outline-[#38bdf8]'
                      }`}
                    >
                      {isNeoAirborne ? (
                        <Zap className="w-4 h-4 text-[#4ade80]" />
                      ) : (
                        <Rocket className="w-4 h-4 text-[#38bdf8]" />
                      )}
                      Ląduj
                    </button>
                    <button
                      type="button"
                      data-testid="touch-ironman-boost-btn"
                      aria-label="Dopalacz lotu"
                      onPointerDown={(e) => {
                        jetBoostPointerId.current = e.pointerId;
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore
                        }
                        inputRef.current.jetBoost = true;
                      }}
                      onPointerUp={(e) => {
                        if (jetBoostPointerId.current === e.pointerId) {
                          jetBoostPointerId.current = null;
                          inputRef.current.jetBoost = false;
                        }
                      }}
                      onPointerCancel={(e) => {
                        if (jetBoostPointerId.current === e.pointerId) {
                          jetBoostPointerId.current = null;
                          inputRef.current.jetBoost = false;
                        }
                      }}
                      onLostPointerCapture={(e) => {
                        if (jetBoostPointerId.current === e.pointerId) {
                          jetBoostPointerId.current = null;
                          inputRef.current.jetBoost = false;
                        }
                      }}
                      className={`touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[8.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#fbbf24] ${
                        hud.ironman?.mode === 'afterburner'
                          ? 'bg-[#0369a1] border-[#fbbf24] text-[#f0f9ff]'
                          : isNeoAirborne
                            ? 'hud-panel border-[#22c55e]/60 text-[#4ade80]'
                            : 'hud-panel border-[#38bdf8]/55 text-[#7dd3fc]'
                      }`}
                    >
                      <Zap className="w-4 h-4" />
                      TURBO
                    </button>
                  </>
                )}
                <button
                  type="button"
                  data-testid="touch-jet-down-btn"
                  aria-label="Obniż lot"
                  onPointerDown={(e) => {
                    jetDescendPointerId.current = e.pointerId;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    inputRef.current.jetDescend = true;
                  }}
                  onPointerUp={(e) => {
                    if (jetDescendPointerId.current === e.pointerId) {
                      jetDescendPointerId.current = null;
                      inputRef.current.jetDescend = false;
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (jetDescendPointerId.current === e.pointerId) {
                      jetDescendPointerId.current = null;
                      inputRef.current.jetDescend = false;
                    }
                  }}
                  onLostPointerCapture={(e) => {
                    if (jetDescendPointerId.current === e.pointerId) {
                      jetDescendPointerId.current = null;
                      inputRef.current.jetDescend = false;
                    }
                  }}
                  className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl border-[#93c5a6]/45 text-[#edf0f2] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#93c5a6]"
                >
                  <ChevronDown className="w-4 h-4 text-[#93c5a6]" />
                  Dół
                </button>
                <button
                  type="button"
                  data-testid="touch-jet-up-btn"
                  aria-label="Wznieś się"
                  onPointerDown={(e) => {
                    jetClimbPointerId.current = e.pointerId;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    inputRef.current.jump = true;
                  }}
                  onPointerUp={(e) => {
                    if (jetClimbPointerId.current === e.pointerId) {
                      jetClimbPointerId.current = null;
                      inputRef.current.jump = false;
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (jetClimbPointerId.current === e.pointerId) {
                      jetClimbPointerId.current = null;
                      inputRef.current.jump = false;
                    }
                  }}
                  onLostPointerCapture={(e) => {
                    if (jetClimbPointerId.current === e.pointerId) {
                      jetClimbPointerId.current = null;
                      inputRef.current.jump = false;
                    }
                  }}
                  className="touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-xl bg-[#1a2722] text-[#edf0f2] border border-[#93c5a6]/75 shadow-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <ChevronUp className="w-4 h-4 text-[#93c5a6]" />
                  Góra
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onAction}
                  aria-label={hud.weapon.armed ? 'Wsiądź lub wejdź na wieżę' : 'Wysiądź z pojazdu'}
                  className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  <ArrowRightLeft className="w-4 h-4 text-[#e2a04a]" />
                  {hud.weapon.armed ? 'Akcja' : 'Wyjdź'}
                </button>
                {isIronManCombat ? (
                  <button
                    type="button"
                    data-testid="touch-ironman-takeoff-btn"
                    onClick={onTriggerAbility}
                    aria-label="Start lotu Iron Mana"
                    className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl border-[#38bdf8]/65 text-[#7dd3fc] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#38bdf8]"
                  >
                    <Rocket className="w-4 h-4 text-[#38bdf8]" />
                    Lot
                  </button>
                ) : hud.weapon.armed ? (
                  <button
                    type="button"
                    onClick={onReload}
                    aria-label="Przeładuj broń"
                    className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl border-[#e2a04a]/45 text-[#f7efe0] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                  >
                    <RotateCw className="w-4 h-4 text-[#e2a04a]" />
                    Przeł.
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Otwórz mapę GPS"
                    onClick={() => setMapOpen(true)}
                    className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                  >
                    <Compass className="w-4 h-4 text-[#76b7d8]" />
                    GPS
                  </button>
                )}
                {hud.weapon.armed ? (
                  <button
                    type="button"
                    onClick={() => setMapOpen(true)}
                    aria-label="Otwórz mapę GPS"
                    className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                  >
                    <Compass className="w-4 h-4 text-[#76b7d8]" />
                    GPS
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Hamulec"
                    onPointerDown={(e) => {
                      brakePointerId.current = e.pointerId;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                      inputRef.current.brake = 1;
                    }}
                    onPointerUp={(e) => {
                      if (brakePointerId.current === e.pointerId) {
                        brakePointerId.current = null;
                        inputRef.current.brake = 0;
                      }
                    }}
                    onPointerCancel={(e) => {
                      if (brakePointerId.current === e.pointerId) {
                        brakePointerId.current = null;
                        inputRef.current.brake = 0;
                      }
                    }}
                    onLostPointerCapture={(e) => {
                      if (brakePointerId.current === e.pointerId) {
                        brakePointerId.current = null;
                        inputRef.current.brake = 0;
                      }
                    }}
                    className="hud-panel touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl border-[#ed765d]/50 text-[#ffd5c8] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-bold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-[#ed765d]"
                  >
                    <Square className="w-4 h-4 text-[#ed765d] fill-current" />
                    Stop
                  </button>
                )}
                <button
                  type="button"
                  aria-label={isOnFootHud ? 'Bieg i skok' : 'Gaz'}
                  onPointerDown={(e) => {
                    gasPointerId.current = e.pointerId;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    inputRef.current.gas = 1;
                    if (isOnFootHud) inputRef.current.jump = true;
                  }}
                  onPointerUp={(e) => {
                    if (gasPointerId.current === e.pointerId) {
                      gasPointerId.current = null;
                      inputRef.current.gas = 0;
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (gasPointerId.current === e.pointerId) {
                      gasPointerId.current = null;
                      inputRef.current.gas = 0;
                    }
                  }}
                  onLostPointerCapture={(e) => {
                    if (gasPointerId.current === e.pointerId) {
                      gasPointerId.current = null;
                      inputRef.current.gas = 0;
                    }
                  }}
                  className="touch-none-zone w-[48px] h-[48px] min-[400px]:w-[54px] min-[400px]:h-[54px] [@media(max-height:460px)]:w-[46px] [@media(max-height:460px)]:h-[46px] rounded-2xl bg-gradient-to-br from-[#f1b45d] to-[#c87927] text-[#11151a] border border-[#ffebba]/60 shadow-lg flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-extrabold whitespace-nowrap active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <ChevronUp className="w-4 h-4" />
                  {isOnFootHud ? 'Skok' : 'Gaz'}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Pause & Settings Modal */}
      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ustawienia i pauza"
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#080b0f]/88 p-4 overflow-y-auto scroll-modal-y"
        >
          <div className="hud-panel-amber w-full max-w-md rounded-2xl p-5 space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-[22%] overflow-hidden ring-1 ring-white/15 shadow-lg shrink-0 bg-[#0b1014]">
                  <img
                    src={resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_f3037ab8.png')}
                    alt="Chełmek Szpont"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fb) {
                        img.dataset.fb = '1';
                        img.src = resolvePublicAssetUrl('assets/aistudio/chelmek_szpont_app_icon_512_099f2234.jpg');
                      } else {
                        img.style.display = 'none';
                      }
                    }}
                    className="w-full h-full object-cover scale-[1.03]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#e2a04a] shrink-0" />
                    <h2 className="font-display text-lg font-bold text-[#f7efe0] truncate">PAUZA I USTAWIENIA</h2>
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6ee7b7]">
                    <UserCheck className="w-3.5 h-3.5" />
                    Konto: {hud.multiplayer.nick}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Zamknij ustawienia"
                className="min-w-[48px] min-h-[48px] rounded-xl bg-white/8 flex items-center justify-center text-[#f7efe0] hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#e2a04a] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#cbbba0] mb-1.5">
                  Profil jakości grafiki
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {QUALITY_PROFILE_OPTIONS.map((opt) => {
                    const active = settings.qualityProfile === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ qualityProfile: opt.id })}
                        aria-pressed={active}
                        className={`min-h-[48px] rounded-xl px-3 py-2 text-xs font-bold border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                          opt.id === 'auto' ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[#e2a04a] text-[#11151a] border-[#e2a04a]'
                            : 'bg-white/5 text-[#f3ead7] border-white/12 hover:border-white/30'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-[#9fb0be]">
                  {QUALITY_PROFILE_OPTIONS.find((q) => q.id === settings.qualityProfile)?.hint}
                  {scaleText ? ` · Skala: ${scaleText}` : ''}
                </p>
              </div>

              <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[#cbbba0] mb-1.5">
                    Licznik FPS w HUD
                  </div>
                  <button
                    type="button"
                    data-testid="settings-fps-toggle"
                    onClick={() => onUpdateSettings({ showFps: !settings.showFps })}
                    aria-pressed={settings.showFps}
                    className={`w-full min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border inline-flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                      settings.showFps
                        ? 'bg-[#34d399]/15 text-[#a7f3d0] border-[#34d399]/40'
                        : 'bg-white/5 text-[#cbbba0] border-white/12 hover:border-white/30'
                    }`}
                  >
                    <Gauge className="w-4 h-4 shrink-0" />
                    {settings.showFps ? 'Widoczny' : 'Ukryty'}
                  </button>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[#cbbba0] mb-1.5">
                    Dźwięk
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ muted: !settings.muted })}
                    aria-pressed={settings.muted}
                    className={`w-full min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border inline-flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                      settings.muted
                        ? 'bg-[#ef4444]/18 text-[#fca5a5] border-[#ef4444]/50'
                        : 'bg-[#34d399]/15 text-[#a7f3d0] border-[#34d399]/40'
                    }`}
                  >
                    {settings.muted ? <VolumeX className="w-4 h-4 shrink-0" /> : <Volume2 className="w-4 h-4 shrink-0" />}
                    {settings.muted ? 'Wyciszony' : 'Włączony'}
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10">
                <div className="text-[11px] font-semibold text-[#cbbba0] mb-1.5">
                  Diagnostyka hipsometrii terenu (F9)
                </div>
                <button
                  type="button"
                  data-testid="settings-terrain-debug-toggle"
                  onClick={() => onToggleTerrainDebug()}
                  aria-pressed={Boolean(hud.terrainDebug)}
                  className={`w-full min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border inline-flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                    hud.terrainDebug
                      ? 'bg-[#e2a04a]/22 text-[#f7efe0] border-[#e2a04a]/65'
                      : 'bg-white/5 text-[#cbbba0] border-white/12 hover:border-white/30'
                  }`}
                >
                  <MapIcon className="w-4 h-4 shrink-0" />
                  {hud.terrainDebug ? 'Hipsometria i poziomice 5 m: WŁ.' : 'Hipsometria i poziomice 5 m: WYŁ.'}
                </button>
              </div>

              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#cbbba0] mb-1.5">
                  <span>Czułość obrotu kamery (mysz i dotyk)</span>
                  <span className="font-mono-tabular font-bold text-[#e2a04a]">
                    {settings.lookSensitivity.toFixed(1)}×
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Zmniejsz czułość kamery"
                    onClick={() =>
                      onUpdateSettings({
                        lookSensitivity: Math.max(0.5, Math.round((settings.lookSensitivity - 0.1) * 10) / 10),
                      })
                    }
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-white/12 bg-white/5 text-sm font-bold text-[#f7efe0] hover:bg-white/10 cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="range"
                    data-testid="settings-sensitivity-slider"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={settings.lookSensitivity}
                    aria-label="Czułość obrotu kamery"
                    onChange={(e) => onUpdateSettings({ lookSensitivity: Number(e.target.value) })}
                    className="flex-1 accent-[#e2a04a] cursor-pointer"
                  />
                  <button
                    type="button"
                    aria-label="Zwiększ czułość kamery"
                    onClick={() =>
                      onUpdateSettings({
                        lookSensitivity: Math.min(2.0, Math.round((settings.lookSensitivity + 0.1) * 10) / 10),
                      })
                    }
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-white/12 bg-white/5 text-sm font-bold text-[#f7efe0] hover:bg-white/10 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10">
                <div className="text-[11px] font-semibold text-[#cbbba0] mb-1.5">
                  Sterowanie dotykowe
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['auto', 'show', 'hide'] as TouchControlsMode[]).map((tm) => {
                    const active = settings.touchMode === tm;
                    return (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => onUpdateSettings({ touchMode: tm })}
                        aria-pressed={active}
                        className={`min-h-[44px] rounded-xl px-2 py-1 text-xs font-bold border whitespace-nowrap transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#76b7d8] ${
                          active
                            ? 'bg-[#76b7d8] text-[#0d141b] border-[#76b7d8]'
                            : 'bg-white/5 text-[#f3ead7] border-white/12 hover:border-white/30'
                        }`}
                      >
                        {tm === 'auto' ? 'Auto' : tm === 'show' ? 'Pokaż' : 'Ukryj'}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  data-testid="open-connector-studio-hud"
                  onClick={() => setConnectorStudioOpen(true)}
                  className="w-full min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border border-[#e2a04a]/45 bg-[#e2a04a]/10 hover:bg-[#e2a04a]/18 text-[#f7efe0] inline-flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  <GitBranch className="w-4 h-4 text-[#e2a04a] shrink-0" />
                  Konektory GitHub i Studio 3D (15 repozytoriów)
                </button>
              </div>
              <div className="pt-2 border-t border-white/10 text-[10px] leading-relaxed text-[#9a8f7a]">
                <span className="font-semibold text-[#cbbba0]">Zasoby 3D świata: </span>
                <span>
                  City Props — TampaJoey (Sketchfab Standard) · Grass — Georgeous (Sketchfab Standard) · Realistics Grass 06 — Digital screen official (CC-BY-4.0) · Forest in Mountains (archiwum).
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="flex-1 min-h-[48px] rounded-xl bg-gradient-to-br from-[#f2b85c] to-[#c97824] px-4 py-2.5 text-sm font-extrabold text-[#11151a] cursor-pointer hover:brightness-105 focus-visible:outline-2 focus-visible:outline-white"
                >
                  Wznów grę
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    onReturnToMenu();
                  }}
                  className="flex-1 min-h-[48px] rounded-xl border border-white/20 bg-white/8 px-4 py-2.5 text-sm font-bold text-[#f7efe0] cursor-pointer hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  Powrót do menu
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  onLogout();
                }}
                data-testid="hud-logout-btn"
                className="w-full min-h-[48px] rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/12 px-4 py-2.5 text-sm font-bold text-[#fecaca] inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[#ef4444]/20 focus-visible:outline-2 focus-visible:outline-[#ef4444]"
              >
                <LogOut className="w-4 h-4" />
                Wyloguj z konta ({hud.multiplayer.nick})
              </button>
            </div>
          </div>
        </div>
      )}

      {connectorStudioOpen && (
        <Suspense fallback={null}>
          <ConnectorStudioModal
            open={connectorStudioOpen}
            onClose={() => setConnectorStudioOpen(false)}
          />
        </Suspense>
      )}

      {/* Fullscreen GPS Teleport Map Modal */}
      {mapOpen && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#080b0f]/88 p-3">
          <div className="hud-panel-amber w-full max-w-[920px] max-h-[92vh] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#141c24]">
              <div>
                <h2 className="font-display text-base font-bold text-[#e2a04a] tracking-wide">
                  MAPA GPS GMINY CHEŁMEK (32-660)
                </h2>
                <p className="text-xs text-[#b8aa92]">
                  Kliknij dowolny punkt na mapie lub wybierz lokalizację z listy
                  {hud.orthoActive ? ' · Ortofotomapa – Geoportal.gov.pl / Źródło: GUGiK' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e2a04a] px-3 min-h-[44px] text-xs font-extrabold text-[#12151b] cursor-pointer hover:brightness-105 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="w-4 h-4" />
                Zamknij
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_290px] gap-3 p-3 overflow-y-auto scroll-modal-y">
              <div className="rounded-xl bg-[#0d131a] border border-white/10 overflow-hidden flex items-center justify-center">
                <canvas
                  ref={fullCanvasRef}
                  width={MAP_W}
                  height={MAP_H}
                  onClick={handleFullMapClick}
                  className="block w-full h-auto max-h-[68vh] object-contain cursor-crosshair"
                />
              </div>

              <div className="flex flex-col gap-1.5 max-h-[30vh] md:max-h-[68vh] overflow-y-auto scroll-modal-y pr-1">
                {CHELMEK_LANDMARKS.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => {
                      onTeleport(lm.x, lm.z, lm.yaw, lm.name);
                      setMapOpen(false);
                    }}
                    className="text-left min-h-[48px] rounded-xl bg-white/5 border border-white/10 px-3 py-2 hover:bg-[#e2a04a]/20 hover:border-[#e2a04a] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#f7efe0]">
                      <MapPin className="w-3.5 h-3.5 text-[#e2a04a] shrink-0" />
                      <span className="truncate">{lm.name}</span>
                    </div>
                    <div className="text-[11px] text-[#b8aa92] mt-0.5 pl-5 truncate">{lm.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Panel diagnostyczny hipsometrii (aktywny wyłącznie przy F9 / ?terrainDebug=1, bez backdrop-filter) */}
      {hud.terrainDebug && hud.terrainReport && !settingsOpen && !mapOpen && (
        <aside
          data-testid="terrain-debug-panel"
          aria-label="Tabela kalibracji hipsometrii"
          className="fixed z-[38] left-2 right-2 top-[132px] sm:top-auto sm:right-auto sm:bottom-4 sm:left-4 sm:w-[416px] rounded-xl bg-[#0b1014]/94 border border-white/18 text-[#f3ead7] shadow-2xl pointer-events-auto"
        >
          <div className="p-3 sm:p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold tracking-tight text-[#f7efe0] truncate">
                  Hipsometria Chełmka · F9
                </div>
                <div className="text-[11px] text-[#b8c4cf] font-mono-tabular truncate">
                  P1: {hud.terrainReport.p1InTolerance}/{hud.terrainReport.p1Total} w ±1,5 m
                  <span aria-hidden="true"> · </span>
                  max |Δ|: {hud.terrainReport.p1MaxAbsDeltaM.toFixed(2)} m
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="terrain-debug-expand"
                  onClick={() => setTerrainTableExpanded((v) => !v)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-[11px] font-semibold text-[#f3ead7] inline-flex items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  {terrainTableExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  {terrainTableExpanded ? 'Zwiń' : 'Tabela P1'}
                </button>
                <button
                  type="button"
                  aria-label="Wyłącz tryb hipsometrii"
                  onClick={onToggleTerrainDebug}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-[#cbbba0] inline-flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="text-[11px] text-[#9fb0be] font-mono-tabular flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>Zakres: {hud.terrainReport.minM.toFixed(1)}–{hud.terrainReport.maxM.toFixed(1)} m</span>
              <span aria-hidden="true">·</span>
              <span>
                Max spadek: {hud.terrainReport.maxMainRoadGradePct.toFixed(1)}% gł. / {hud.terrainReport.maxLocalRoadGradePct.toFixed(1)}% gm.
              </span>
            </div>

            {/* Legenda rampy wysokościowej 221–296 m */}
            <div className="space-y-1">
              <div className="h-2 w-full rounded-sm border border-white/15 bg-[linear-gradient(90deg,#0f3dc7_0%,#0a9e6b_16%,#6bbd24_34%,#ebc21a_56%,#eb610f_78%,#d11414_100%)]" />
              <div className="flex justify-between text-[10px] text-[#9fb0be] font-mono-tabular">
                <span>221 m</span>
                <span>235</span>
                <span>255</span>
                <span>275</span>
                <span>296 m · co 5/20 m</span>
              </div>
            </div>

            {terrainTableExpanded && (
              <div className="pt-2 border-t border-white/12 max-h-[38vh] overflow-y-auto scroll-modal-y">
                <table className="w-full text-left border-collapse text-[11px] font-mono-tabular">
                  <thead>
                    <tr className="text-[#9fb0be] border-b border-white/12">
                      <th className="py-1 pr-1 font-semibold">#</th>
                      <th className="py-1 pr-2 font-sans font-semibold">Punkt (klik = teleport)</th>
                      <th className="py-1 px-1 text-right font-semibold">NMT</th>
                      <th className="py-1 px-1 text-right font-semibold">Gra</th>
                      <th className="py-1 pl-1 text-right font-semibold">Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hud.terrainReport.p1Rows.map((row) => {
                      const sign = row.deltaM >= 0 ? '+' : '';
                      const dColor = row.inTolerance ? 'text-[#34d399]' : 'text-[#fca5a5]';
                      return (
                        <tr key={row.id} className="border-b border-white/6 hover:bg-white/6">
                          <td className="py-1 pr-1 text-[#8b99a8]">{row.id}</td>
                          <td className="py-1 pr-2 font-sans">
                            <button
                              type="button"
                              onClick={() => onTeleport(row.x, row.z, 0, row.name)}
                              className="text-left text-[#f3ead7] hover:text-[#e2a04a] truncate max-w-[175px] block cursor-pointer focus-visible:outline-1 focus-visible:outline-[#e2a04a]"
                            >
                              {row.name}
                            </button>
                          </td>
                          <td className="py-1 px-1 text-right text-[#cbd5e1]">{row.targetM.toFixed(1)}</td>
                          <td className="py-1 px-1 text-right text-[#f7efe0]">{row.actualM.toFixed(1)}</td>
                          <td className={`py-1 pl-1 text-right font-semibold ${dColor}`}>
                            {sign}
                            {row.deltaM.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
