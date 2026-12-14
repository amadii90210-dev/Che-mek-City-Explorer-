import * as THREE from 'three';
import type { CharacterAbilityPhase, CharacterId } from './chelmekCharacters';
import type { TerrainCalibrationReport } from './chelmekHypsometry';

export interface WorldBounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface DemGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  h: number[];
}

export interface OsmBuilding {
  id: number;
  p: number[];
  holes?: number[][];
  t?: string;
  n?: string;
  ad?: boolean;
  am?: string;
  mat?: string;
  lv?: number;
  ht?: number;
  roof?: string;
}

export interface OsmRoad {
  p: number[];
  k: string;
  n?: string;
  ref?: string;
  sf?: string;
  ow?: number;
  br?: number;
  ly?: number;
  ln?: number;
  ms?: number;
  sv?: string;
  ft?: string;
  w?: number;
}

export interface OsmRail {
  p: number[];
  k: string;
  br?: number;
}

export interface OsmArea {
  k: string;
  p: number[];
  holes?: number[][];
  n?: string;
}

export interface OsmStream {
  p: number[];
  k: string;
  n?: string;
  tn?: number;
}

export interface OsmBarrier {
  p: number[];
  k: string;
}

export interface OsmPoint {
  x: number;
  z: number;
  k: string;
  n?: string;
  v?: string;
}

export interface ChelmekWorldData {
  v?: number;
  bounds: WorldBounds;
  dem: DemGrid;
  buildings: OsmBuilding[];
  roads: OsmRoad[];
  rails: OsmRail[];
  areas: OsmArea[];
  streams: OsmStream[];
  barriers: OsmBarrier[];
  treeRows: number[][];
  points: OsmPoint[];
}

export interface LandmarkPoi {
  id: string;
  name: string;
  sub: string;
  x: number;
  z: number;
  yaw: number;
}

export interface VehicleMarker {
  x: number;
  z: number;
  name: string;
  kind: 0 | 1 | 2; // 0 = car, 1 = bicycle, 2 = helicopter
}

export type WantedStar = 0 | 1 | 2 | 3 | 4 | 5;

export type WantedCrimeType =
  | 'hit_pedestrian'
  | 'kill_pedestrian'
  | 'discharge_weapon'
  | 'steal_vehicle'
  | 'ram_vehicle'
  | 'damage_vehicle'
  | 'wreck_vehicle'
  | 'damage_property'
  | 'explosion'
  | 'attack_police'
  | 'destroy_police_unit'
  | 'evade_police';

export interface WantedHudState {
  level: WantedStar;
  heat: number;
  evading: boolean;
  policeAware: boolean;
  cooldownProgress: number; // 0..1 progress toward dropping 1 star
  policeCount: number;
  lastCrime: string;
  bustedCount: number;
}

export interface PoliceMarker {
  x: number;
  z: number;
  kind: 'car' | 'officer';
  aware: boolean;
}

export interface RemotePlayerMarker {
  id: string;
  nick: string;
  color: string;
  x: number;
  z: number;
  yaw: number;
  inVehicle: boolean;
  wantedLevel: number;
}

export interface MultiplayerHudState {
  connected: boolean;
  connecting: boolean;
  selfId: string | null;
  nick: string;
  room: string;
  playersOnline: number;
  remotePlayers: RemotePlayerMarker[];
}

export type WeaponId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type WeaponFsmState = 'idle' | 'equipping' | 'firing' | 'bolting' | 'reloading' | 'sprinting';

export type CameraMode = 0 | 1 | 2 | 3; // 0: Dynamic TPP, 1: FPP/Zoom, 2: Character Inspection, 3: Aerial Overview

export interface WeaponHudState {
  activeWeapon: WeaponId;
  fsmState: WeaponFsmState;
  ammo: number[];
  maxAmmo: number[];
  reloading: boolean;
  reloadProgress: number;
  spread: number;
  hitMarker: number;
  armed: boolean;
  aiming: boolean;
  bipodDeployed: boolean;
  scopeZoom: 0 | 4 | 8;
  breathHold: boolean;
  breathStamina: number;
}

export interface CharacterAbilityHudState {
  characterId: CharacterId;
  characterName: string;
  role: string;
  abilityName: string;
  phase: CharacterAbilityPhase;
  remainingSec: number;
  durationSec: number;
  cooldownSec: number;
  cooldownTotalSec: number;
  transformMix: number; // 0 = pieszo/robot, 1 = myśliwiec Raptor
  altitudeAgl: number;  // wysokość nad gruntem w metrach
  radarScanActive: boolean;
  canToggleOff: boolean;
  accentHex: string;
}

export type IronManFlightMode = 'hover' | 'cruise' | 'afterburner' | 'landing';

export interface IronManHudState {
  mode: IronManFlightMode;
  pitchRad: number;
  bankRad: number;
  repulsorHeat: number; // 0..1
  repulsorOverheated: boolean;
  unibeamReady: boolean;
  unibeamCooldown: number;
  unibeamMaxCooldown: number;
  unibeamProgress: number; // 0..1
}

export type HeliFlightMode = 'parked' | 'hover' | 'cruise' | 'landing';

export interface HeliHudState {
  mode: HeliFlightMode;
  altitudeAgl: number;
  rotorRpm: number; // 0..1
  pitchRad: number;
  bankRad: number;
  cannonHeat: number; // 0..1
  cannonOverheated: boolean;
  rockets: number;
  maxRockets: number;
  rocketReloadProgress: number; // 0..1
  searchlightOn: boolean;
}

export interface HudSnapshot {
  place: string;
  street: string;
  lat: number;
  lon: number;
  alt: number;
  kmh: number;
  vehicleLabel: string;
  hint: string;
  px: number;
  pz: number;
  yaw: number;
  timeIndex: number;
  timeName: string;
  camMode: CameraMode;
  camLabel: string;
  fps: number;
  frameTimeMs?: number;
  renderScale?: number;
  postTier?: PostProcessingTier;
  aoActive?: boolean;
  qualityProfile?: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  playerHp: number;
  playerMaxHp?: number;
  bustedBannerT?: number;
  ability?: CharacterAbilityHudState;
  ironman?: IronManHudState;
  heli?: HeliHudState;
  vehicles: VehicleMarker[];
  weapon: WeaponHudState;
  wanted: WantedHudState;
  police: PoliceMarker[];
  multiplayer: MultiplayerHudState;
  orthoActive?: boolean;
  terrainDebug?: boolean;
  terrainReport?: TerrainCalibrationReport | null;
  wonderWomanStamina?: number;
  neoFlying?: boolean;
  isWonderWomanSprinting?: boolean;
  neoWindupActive?: boolean;
}

export interface ToastMessage {
  title: string;
  body: string;
  id: number;
}

export interface InputState {
  mx: number;
  my: number;
  gas: number;
  brake: number;
  sprint: boolean;
  jump: boolean;
  act: boolean;
  camNext: boolean;
  timeNext: boolean;
  lookX: number;
  lookY: number;
  fire: boolean;
  aim: boolean;
  reload: boolean;
  bipodToggle: boolean;
  scopeCycle: boolean;
  selectWeapon: WeaponId | -1;
  abilityToggle?: boolean;
  jetMissile?: boolean;
  jetDescend?: boolean;
  jetBoost?: boolean;
  heliSearchlight?: boolean;
}

export interface QaCheckResult {
  name: string;
  passed: boolean;
  details: string;
}

export interface QaSimReport {
  ok: boolean;
  timestamp: string;
  topography: QaCheckResult[];
  avatar: QaCheckResult[];
  weapons: QaCheckResult[];
}

export interface LightingPreset {
  n: string;
  s: string;
  el: number;
  az: number;
  li: number;
  lc: number;
  he: number;
  env: number;
  ex: number;
  fog: number;
  night: number;
  lamp: number;
  rain?: number;
  cl: [number, number, number];
}

export type PostProcessingTier = 'off' | 'light' | 'full';

export interface QualityConfig {
  tex: number;
  shadow: number;
  px: number;
  far: number;
  near: number;
  tfar: number;
  dens: number;
  aniso: number;
  grass: number;
  flowers: number;
  parts: number;
  gsize: number;
  lights: number;
  post: boolean;
  postTier: PostProcessingTier;
  aoEnabled: boolean;
  smaaEnabled: boolean;
}

export interface SharedUniforms {
  time: { value: number };
  night: { value: number };
  wind: { value: number };
  sunDir: { value: THREE.Vector3 };
}
