import * as THREE from 'three';
import { gaussianRandom } from './chelmekData';
import type { WeaponId } from './chelmekTypes';

export type BallisticMode = 'hitscan_drag' | 'hybrid_35m' | 'projectile' | 'grenade';

export interface WeaponSpec {
  id: WeaponId;
  slotKey: string;
  name: string;
  shortName: string;
  caliber: string;
  magSize: number;
  fireInterval: number;
  reloadTime: number;
  range: number;
  spreadBase: number;
  recoil: number;
  autoFire: boolean;
  ballistics: BallisticMode;
  muzzleSpeed: number;
  damage: number;
  noiseRadius: number;
  pellets?: number;
  shellByShell?: boolean;
  penetratesWood?: boolean;
  hasPiP?: boolean;
  boltCycleTime?: number;
  coriolisWind?: boolean;
  bipodCapable?: boolean;
  suppressed?: boolean;
  perlinRecoil?: boolean;
  casingKind?: 'brass' | 'red12ga' | 'brass40';
}

export const WEAPON_SPECS: readonly WeaponSpec[] = [
  {
    id: 0,
    slotKey: '1',
    name: 'VIS-100 M1 Chełmek Tactical',
    shortName: 'VIS-100',
    caliber: '9×19mm',
    magSize: 15,
    fireInterval: 0.16,
    reloadTime: 1.3,
    range: 120,
    spreadBase: 0.004,
    recoil: 0.45,
    autoFire: false,
    ballistics: 'hitscan_drag',
    muzzleSpeed: 365,
    damage: 58,
    noiseRadius: 48,
    casingKind: 'brass',
  },
  {
    id: 1,
    slotKey: '2',
    name: 'PM-06 Glauberyt Custom CQB',
    shortName: 'PM-06',
    caliber: '9×19mm',
    magSize: 25,
    fireInterval: 0.094,
    reloadTime: 1.55,
    range: 110,
    spreadBase: 0.011,
    recoil: 0.28,
    autoFire: true,
    ballistics: 'hitscan_drag',
    muzzleSpeed: 340,
    damage: 38,
    noiseRadius: 44,
    perlinRecoil: true,
    casingKind: 'brass',
  },
  {
    id: 2,
    slotKey: '3',
    name: 'MSBS GROT C16 FB-M2',
    shortName: 'GROT C16',
    caliber: '5.56×45mm',
    magSize: 30,
    fireInterval: 0.086,
    reloadTime: 1.7,
    range: 280,
    spreadBase: 0.0045,
    recoil: 0.34,
    autoFire: true,
    ballistics: 'hybrid_35m',
    muzzleSpeed: 890,
    damage: 48,
    noiseRadius: 68,
    casingKind: 'brass',
  },
  {
    id: 3,
    slotKey: '4',
    name: 'Beryl M762 Heavy Assault',
    shortName: 'Beryl 762',
    caliber: '7.62×39mm',
    magSize: 30,
    fireInterval: 0.1,
    reloadTime: 1.85,
    range: 320,
    spreadBase: 0.006,
    recoil: 0.48,
    autoFire: true,
    ballistics: 'projectile',
    muzzleSpeed: 715,
    damage: 64,
    noiseRadius: 76,
    penetratesWood: true,
    casingKind: 'brass',
  },
  {
    id: 4,
    slotKey: '5',
    name: 'KS-12 / M590 Breacher',
    shortName: 'KS-12',
    caliber: '12/76 GA',
    magSize: 8,
    fireInterval: 0.65,
    reloadTime: 0.42,
    range: 75,
    spreadBase: 0.038,
    recoil: 1.15,
    autoFire: false,
    ballistics: 'hitscan_drag',
    muzzleSpeed: 380,
    damage: 24,
    noiseRadius: 72,
    pellets: 8,
    shellByShell: true,
    casingKind: 'red12ga',
  },
  {
    id: 5,
    slotKey: '6',
    name: 'MSBS GROT 7.62N DMR',
    shortName: 'GROT DMR',
    caliber: '7.62×51mm',
    magSize: 10,
    fireInterval: 0.32,
    reloadTime: 1.9,
    range: 550,
    spreadBase: 0.0012,
    recoil: 0.72,
    autoFire: false,
    ballistics: 'projectile',
    muzzleSpeed: 840,
    damage: 115,
    noiseRadius: 82,
    hasPiP: true,
    casingKind: 'brass',
  },
  {
    id: 6,
    slotKey: '7',
    name: 'WKW Wilk / Bor Alex-338',
    shortName: 'WKW .338',
    caliber: '.338 LM',
    magSize: 5,
    fireInterval: 0.45,
    reloadTime: 2.4,
    range: 900,
    spreadBase: 0.0005,
    recoil: 1.35,
    autoFire: false,
    ballistics: 'projectile',
    muzzleSpeed: 910,
    damage: 220,
    noiseRadius: 110,
    boltCycleTime: 0.85,
    coriolisWind: true,
    casingKind: 'brass',
  },
  {
    id: 7,
    slotKey: '8',
    name: 'UKM-2000P ZMT Support LMG',
    shortName: 'UKM-2000',
    caliber: '7.62×51mm',
    magSize: 100,
    fireInterval: 0.095,
    reloadTime: 3.2,
    range: 420,
    spreadBase: 0.013,
    recoil: 0.56,
    autoFire: true,
    ballistics: 'projectile',
    muzzleSpeed: 820,
    damage: 58,
    noiseRadius: 88,
    bipodCapable: true,
    casingKind: 'brass',
  },
  {
    id: 8,
    slotKey: '9',
    name: 'HK MP7A2 Recon Suppressed',
    shortName: 'MP7A2 SD',
    caliber: '4.6×30mm',
    magSize: 40,
    fireInterval: 0.068,
    reloadTime: 1.45,
    range: 135,
    spreadBase: 0.0065,
    recoil: 0.19,
    autoFire: true,
    ballistics: 'hitscan_drag',
    muzzleSpeed: 320,
    damage: 36,
    noiseRadius: 22,
    suppressed: true,
    casingKind: 'brass',
  },
  {
    id: 9,
    slotKey: '0',
    name: 'RGP-40 Tactical Launcher',
    shortName: 'RGP-40',
    caliber: '40×46mm',
    magSize: 6,
    fireInterval: 0.68,
    reloadTime: 2.5,
    range: 135,
    spreadBase: 0.007,
    recoil: 1.25,
    autoFire: false,
    ballistics: 'grenade',
    muzzleSpeed: 42,
    damage: 210,
    noiseRadius: 84,
    casingKind: 'brass40',
  },
] as const;

export interface WeaponModelEntry {
  mesh: THREE.Group;
  muzzle: THREE.Object3D;
  leftGrip: THREE.Object3D;
  ejectionPort: THREE.Object3D;
  animPart?: THREE.Object3D;
  animType?: 'slide' | 'bolt' | 'pump' | 'drum';
  animRestZ?: number;
  bipodLegs?: THREE.Group;
}

export interface WeaponPackRig {
  group: THREE.Group;
  setActive: (id: WeaponId | null) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getLeftHandGripWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getEjectionWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  setBipod: (deployed: boolean) => void;
  triggerFlash: () => void;
  triggerCycle: (duration: number) => void;
  stepFlash: (dt: number) => void;
}

const MAT_STEEL = new THREE.MeshStandardMaterial({ color: '#464d56', roughness: 0.3, metalness: 0.86 });
const MAT_DARK = new THREE.MeshStandardMaterial({ color: '#1d2126', roughness: 0.44, metalness: 0.72 });
const MAT_POLY = new THREE.MeshStandardMaterial({ color: '#15181c', roughness: 0.8, metalness: 0.1 });
const MAT_FDE = new THREE.MeshStandardMaterial({ color: '#8f7958', roughness: 0.64, metalness: 0.22 });
const MAT_OLIVE = new THREE.MeshStandardMaterial({ color: '#424e38', roughness: 0.62, metalness: 0.26 });
const MAT_WOOD = new THREE.MeshStandardMaterial({ color: '#6b3e24', roughness: 0.72, metalness: 0.06 });
const MAT_OPTIC = new THREE.MeshPhysicalMaterial({
  color: '#0e1b24',
  roughness: 0.08,
  metalness: 0.25,
  clearcoat: 1.0,
});
const MAT_BRASS = new THREE.MeshStandardMaterial({ color: '#d49d44', roughness: 0.3, metalness: 0.85 });

function addAnchor(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

function createPistolVis100(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.044), MAT_POLY);
  grip.position.set(0, -0.048, -0.025);
  grip.rotation.x = 0.26;
  grip.castShadow = true;

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.028, 0.175), MAT_POLY);
  frame.position.set(0, 0.012, 0.055);
  frame.castShadow = true;

  const slide = new THREE.Group();
  slide.position.set(0, 0.034, 0.05);
  const slideBody = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.032, 0.19), MAT_DARK);
  slideBody.castShadow = true;
  const rmr = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.036), MAT_STEEL);
  rmr.position.set(0, 0.024, -0.045);
  const rmrGlass = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.004), MAT_OPTIC);
  rmrGlass.position.set(0, 0.026, -0.032);
  slide.add(slideBody, rmr, rmrGlass);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 8), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.032, 0.075);

  g.add(grip, frame, slide, barrel);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.032, 0.175),
    leftGrip: addAnchor(g, 0, -0.055, -0.015),
    ejectionPort: addAnchor(g, 0.022, 0.042, 0.045),
    animPart: slide,
    animType: 'slide',
    animRestZ: 0.05,
  };
}

function createSmgPm06(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.042), MAT_POLY);
  grip.position.set(0, -0.048, -0.02);
  grip.rotation.x = 0.2;
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.17, 0.036), MAT_DARK);
  mag.position.set(0, -0.078, -0.018);
  mag.rotation.x = 0.2;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.058, 0.25), MAT_DARK);
  body.position.set(0, 0.024, 0.06);
  body.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 8), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.028, 0.23);

  const stockBar = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.02, 0.17), MAT_STEEL);
  stockBar.position.set(0, 0.024, -0.14);

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.03), MAT_BRASS);
  bolt.position.set(0.026, 0.036, 0.07);

  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.09, 8), MAT_POLY);
  foregrip.position.set(0, -0.028, 0.16);

  g.add(grip, mag, body, barrel, stockBar, bolt, foregrip);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.028, 0.315),
    leftGrip: addAnchor(g, -0.01, -0.03, 0.16),
    ejectionPort: addAnchor(g, 0.028, 0.034, 0.07),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.07,
  };
}

function createRifleGrotC16(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.042), MAT_POLY);
  grip.position.set(0, -0.048, -0.025);
  grip.rotation.x = 0.25;

  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.064, 0.42), MAT_FDE);
  upper.position.set(0, 0.03, 0.12);
  upper.castShadow = true;

  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.056, 0.26), MAT_DARK);
  handguard.position.set(0, 0.03, 0.31);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 10), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.034, 0.52);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.17, 0.058), MAT_POLY);
  mag.position.set(0, -0.075, 0.11);
  mag.rotation.x = -0.15;

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.088, 0.22), MAT_FDE);
  stock.position.set(0, 0.015, -0.19);

  const holo = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.036, 0.065), MAT_DARK);
  holo.position.set(0, 0.08, 0.1);

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.04), MAT_STEEL);
  bolt.position.set(0.028, 0.034, 0.13);

  g.add(grip, upper, handguard, barrel, mag, stock, holo, bolt);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.034, 0.64),
    leftGrip: addAnchor(g, -0.015, 0.015, 0.31),
    ejectionPort: addAnchor(g, 0.03, 0.034, 0.14),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.13,
  };
}

function createRifleBeryl762(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.042), MAT_POLY);
  grip.position.set(0, -0.048, -0.025);
  grip.rotation.x = 0.24;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.27), MAT_DARK);
  receiver.position.set(0, 0.028, 0.07);
  receiver.castShadow = true;

  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.052, 0.22), MAT_WOOD);
  handguard.position.set(0, 0.026, 0.29);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.26, 10), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.032, 0.49);

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.19, 8), MAT_STEEL);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.05, 0.32);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.2, 0.06), MAT_DARK);
  mag.position.set(0, -0.088, 0.12);
  mag.rotation.x = -0.32;

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.084, 0.23), MAT_POLY);
  stock.position.set(0, 0.012, -0.17);
  stock.rotation.x = -0.07;

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.035), MAT_STEEL);
  bolt.position.set(0.026, 0.038, 0.11);

  g.add(grip, receiver, handguard, barrel, gasTube, mag, stock, bolt);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.032, 0.63),
    leftGrip: addAnchor(g, -0.015, 0.014, 0.3),
    ejectionPort: addAnchor(g, 0.028, 0.036, 0.11),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.11,
  };
}

function createShotgunKs12(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.115, 0.048), MAT_POLY);
  grip.position.set(0, -0.045, -0.03);
  grip.rotation.x = 0.28;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.24), MAT_DARK);
  receiver.position.set(0, 0.028, 0.06);
  receiver.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.5, 10), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.044, 0.4);

  const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 10), MAT_DARK);
  magTube.rotation.x = Math.PI / 2;
  magTube.position.set(0, 0.015, 0.37);

  const pump = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.046, 0.17), MAT_POLY);
  pump.position.set(0, 0.012, 0.31);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.088, 0.24), MAT_POLY);
  stock.position.set(0, 0.008, -0.17);
  stock.rotation.x = -0.1;

  g.add(grip, receiver, barrel, magTube, pump, stock);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.044, 0.66),
    leftGrip: addAnchor(g, -0.012, 0.008, 0.31),
    ejectionPort: addAnchor(g, 0.028, 0.034, 0.08),
    animPart: pump,
    animType: 'pump',
    animRestZ: 0.31,
  };
}

function createDmrGrot762(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.044), MAT_POLY);
  grip.position.set(0, -0.048, -0.025);
  grip.rotation.x = 0.24;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.48), MAT_FDE);
  receiver.position.set(0, 0.03, 0.16);
  receiver.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.34, 10), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.034, 0.56);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.068), MAT_DARK);
  mag.position.set(0, -0.055, 0.11);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.095, 0.25), MAT_FDE);
  stock.position.set(0, 0.016, -0.2);

  // 4-8x Optical Scope
  const scopeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.26, 12), MAT_DARK);
  scopeBody.rotation.x = Math.PI / 2;
  scopeBody.position.set(0, 0.086, 0.12);
  const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.01, 12), MAT_OPTIC);
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.set(0, 0.086, 0.25);

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.045), MAT_STEEL);
  bolt.position.set(0.028, 0.035, 0.12);

  g.add(grip, receiver, barrel, mag, stock, scopeBody, scopeLens, bolt);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.034, 0.74),
    leftGrip: addAnchor(g, -0.014, 0.012, 0.34),
    ejectionPort: addAnchor(g, 0.029, 0.036, 0.13),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.12,
  };
}

function createSniperWkwWilk(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.046), MAT_POLY);
  grip.position.set(0, -0.046, -0.01);
  grip.rotation.x = 0.2;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.072, 0.56), MAT_OLIVE);
  chassis.position.set(0, 0.026, 0.04);
  chassis.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.62, 12), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.042, 0.58);

  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.075), MAT_DARK);
  brake.position.set(0, 0.042, 0.91);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.088), MAT_DARK);
  mag.position.set(0, -0.042, -0.1);

  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.021, 0.32, 12), MAT_DARK);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.092, 0.14);

  const boltHandle = new THREE.Group();
  boltHandle.position.set(0.03, 0.042, -0.02);
  const boltKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.048, 8), MAT_STEEL);
  boltKnob.rotation.z = Math.PI / 2;
  boltHandle.add(boltKnob);

  g.add(grip, chassis, barrel, brake, mag, scope, boltHandle);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.042, 0.96),
    leftGrip: addAnchor(g, -0.016, 0.01, 0.28),
    ejectionPort: addAnchor(g, 0.032, 0.042, -0.01),
    animPart: boltHandle,
    animType: 'bolt',
    animRestZ: -0.02,
  };
}

function createLmgUkm2000(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.115, 0.046), MAT_POLY);
  grip.position.set(0, -0.048, -0.025);
  grip.rotation.x = 0.22;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.084, 0.38), MAT_DARK);
  receiver.position.set(0, 0.034, 0.11);
  receiver.castShadow = true;

  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.135, 0.12), MAT_OLIVE);
  ammoBox.position.set(0.04, -0.055, 0.11);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.48, 10), MAT_STEEL);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.042, 0.52);

  const carryHandle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.14), MAT_POLY);
  carryHandle.position.set(0, 0.098, 0.32);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.09, 0.24), MAT_POLY);
  stock.position.set(0, 0.018, -0.19);

  const bipodLegs = new THREE.Group();
  bipodLegs.position.set(0, 0.005, 0.52);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 6), MAT_STEEL);
    leg.position.set(sx * 0.028, 0, -0.11);
    leg.rotation.x = Math.PI / 2;
    bipodLegs.add(leg);
  }

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.015, 0.04), MAT_STEEL);
  bolt.position.set(0.038, 0.046, 0.14);

  g.add(grip, receiver, ammoBox, barrel, carryHandle, stock, bipodLegs, bolt);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.042, 0.77),
    leftGrip: addAnchor(g, -0.02, 0.002, 0.34),
    ejectionPort: addAnchor(g, 0.04, 0.038, 0.15),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.14,
    bipodLegs,
  };
}

function createMp7Suppressed(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.042), MAT_POLY);
  grip.position.set(0, -0.048, -0.015);
  grip.rotation.x = 0.2;

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.036), MAT_DARK);
  mag.position.set(0, -0.088, -0.015);
  mag.rotation.x = 0.2;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.28), MAT_POLY);
  body.position.set(0, 0.026, 0.06);
  body.castShadow = true;

  // Integrated sound suppressor
  const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.21, 12), MAT_DARK);
  suppressor.rotation.x = Math.PI / 2;
  suppressor.position.set(0, 0.032, 0.3);

  const reflex = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.05), MAT_DARK);
  reflex.position.set(0, 0.072, 0.08);

  const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.075, 0.028), MAT_POLY);
  foregrip.position.set(0, -0.026, 0.16);

  const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.03), MAT_STEEL);
  bolt.position.set(0.024, 0.04, 0.07);

  g.add(grip, mag, body, suppressor, reflex, foregrip, bolt);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.032, 0.415),
    leftGrip: addAnchor(g, -0.01, -0.026, 0.16),
    ejectionPort: addAnchor(g, 0.026, 0.038, 0.07),
    animPart: bolt,
    animType: 'slide',
    animRestZ: 0.07,
  };
}

function createLauncherRgp40(): WeaponModelEntry {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), MAT_POLY);
  grip.position.set(0, -0.05, -0.03);
  grip.rotation.x = 0.22;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.082, 0.22), MAT_OLIVE);
  receiver.position.set(0, 0.03, 0.04);
  receiver.castShadow = true;

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.13, 12), MAT_DARK);
  drum.rotation.x = Math.PI / 2;
  drum.position.set(0, 0.034, 0.13);
  drum.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.32, 14), MAT_DARK);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.044, 0.34);
  barrel.castShadow = true;

  const muzzleRing = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.036, 14), MAT_BRASS);
  muzzleRing.rotation.x = Math.PI / 2;
  muzzleRing.position.set(0, 0.044, 0.49);

  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.11, 10), MAT_POLY);
  foregrip.position.set(0, -0.035, 0.29);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.075, 0.22), MAT_OLIVE);
  stock.position.set(0, 0.016, -0.16);
  stock.rotation.x = -0.08;

  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.09), MAT_DARK);
  sight.position.set(0, 0.084, 0.09);

  g.add(grip, receiver, drum, barrel, muzzleRing, foregrip, stock, sight);
  return {
    mesh: g,
    muzzle: addAnchor(g, 0, 0.044, 0.52),
    leftGrip: addAnchor(g, -0.01, -0.035, 0.29),
    ejectionPort: addAnchor(g, 0.04, 0.034, 0.13),
    animPart: drum,
    animType: 'drum',
    animRestZ: 0.13,
  };
}

export function createWeaponPack(): WeaponPackRig {
  const group = new THREE.Group();
  const models: WeaponModelEntry[] = [
    createPistolVis100(),
    createSmgPm06(),
    createRifleGrotC16(),
    createRifleBeryl762(),
    createShotgunKs12(),
    createDmrGrot762(),
    createSniperWkwWilk(),
    createLmgUkm2000(),
    createMp7Suppressed(),
    createLauncherRgp40(),
  ];

  for (const m of models) {
    m.mesh.visible = false;
    group.add(m.mesh);
  }
  models[0].mesh.visible = true;

  const flashMat = new THREE.MeshBasicMaterial({
    color: '#ffd77a',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), flashMat);
  flashMesh.scale.set(0.9, 0.9, 2.2);
  flashMesh.visible = false;
  group.add(flashMesh);

  let activeId: WeaponId | null = 0;
  let flashTimer = 0;
  let cycleTimer = 0;
  let cycleDuration = 0.12;
  let drumAngle = 0;

  return {
    group,
    setActive: (id) => {
      activeId = id;
      for (let i = 0; i < models.length; i++) {
        models[i].mesh.visible = id === i;
      }
      if (id === null) {
        flashMesh.visible = false;
        flashTimer = 0;
      }
    },
    getMuzzleWorldPos: (out) => {
      const idx = activeId ?? 0;
      models[idx].muzzle.getWorldPosition(out);
      return out;
    },
    getLeftHandGripWorldPos: (out) => {
      const idx = activeId ?? 0;
      models[idx].leftGrip.getWorldPosition(out);
      return out;
    },
    getEjectionWorldPos: (out) => {
      const idx = activeId ?? 0;
      models[idx].ejectionPort.getWorldPosition(out);
      return out;
    },
    setBipod: (deployed) => {
      const legs = models[7].bipodLegs;
      if (!legs) return;
      for (let i = 0; i < legs.children.length; i++) {
        const leg = legs.children[i];
        if (deployed) {
          leg.rotation.x = 0.12;
          leg.position.set((i === 0 ? -1 : 1) * 0.09, -0.11, 0);
          leg.rotation.z = (i === 0 ? -1 : 1) * 0.35;
        } else {
          leg.rotation.x = Math.PI / 2;
          leg.position.set((i === 0 ? -1 : 1) * 0.028, 0, -0.11);
          leg.rotation.z = 0;
        }
      }
    },
    triggerFlash: () => {
      const idx = activeId ?? 0;
      const spec = WEAPON_SPECS[idx];
      const m = models[idx].muzzle;
      flashMesh.position.copy(m.position);
      flashMesh.rotation.z = Math.random() * Math.PI * 2;
      const s = spec.suppressed ? 0.38 : idx === 9 ? 1.55 : idx === 6 || idx === 4 ? 1.45 : 0.95;
      flashMat.color.set(spec.suppressed ? '#b8d8ff' : '#ffd77a');
      flashMat.opacity = spec.suppressed ? 0.45 : 0.92;
      flashMesh.scale.set(s, s, s * 2.1);
      flashMesh.visible = true;
      flashTimer = spec.suppressed ? 0.028 : 0.048;
    },
    triggerCycle: (duration) => {
      cycleDuration = Math.max(0.05, duration);
      cycleTimer = cycleDuration;
      const idx = activeId ?? 0;
      if (models[idx].animType === 'drum') {
        drumAngle += Math.PI / 3;
      }
    },
    stepFlash: (dt) => {
      if (flashTimer > 0) {
        flashTimer -= dt;
        if (flashTimer <= 0) flashMesh.visible = false;
      }
      if (cycleTimer > 0 && activeId !== null) {
        cycleTimer = Math.max(0, cycleTimer - dt);
        const m = models[activeId];
        if (m.animPart) {
          const p = 1 - cycleTimer / cycleDuration;
          const pulse = Math.sin(p * Math.PI);
          if (m.animType === 'slide') {
            m.animPart.position.z = (m.animRestZ ?? 0) - pulse * 0.042;
          } else if (m.animType === 'pump') {
            m.animPart.position.z = (m.animRestZ ?? 0) - pulse * 0.075;
          } else if (m.animType === 'bolt') {
            m.animPart.rotation.z = pulse * 0.85;
            m.animPart.position.z = (m.animRestZ ?? 0) - Math.max(0, Math.sin(p * Math.PI)) * 0.055;
          } else if (m.animType === 'drum') {
            m.animPart.rotation.z += (drumAngle - m.animPart.rotation.z) * Math.min(1, dt * 14);
          }
        }
      }
    },
  };
}

interface TracerItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export interface ProjectileBullet {
  active: boolean;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  distTraveled: number;
  maxRange: number;
  penetratesWood: boolean;
  coriolisWind: boolean;
  drag: number;
}

export interface GrenadeItem {
  mesh: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface BlastWaveItem {
  fireMesh: THREE.Mesh;
  fireMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SmokePuffItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface ShellCasingItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vrz: number;
  life: number;
  kind: 'brass' | 'red12ga' | 'brass40';
}

interface SparkItem {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const _fxMid = new THREE.Vector3();
const _fxDir = new THREE.Vector3();
const _fxUp = new THREE.Vector3(0, 1, 0);
const _shellDummy = new THREE.Object3D();
const _shellColBrass = new THREE.Color('#d8a646');
const _shellColRed = new THREE.Color('#c82820');
const _shellCol40 = new THREE.Color('#9a7b38');

export class WeaponFxPool {
  readonly group = new THREE.Group();
  private tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private bullets: ProjectileBullet[] = [];
  private grenades: GrenadeItem[] = [];
  private blasts: BlastWaveItem[] = [];
  private blastCursor = 0;
  private smokePuffs: SmokePuffItem[] = [];
  private smokeCursor = 0;

  private shells: ShellCasingItem[] = [];
  private shellCursor = 0;
  private shellInstanced: THREE.InstancedMesh;

  private maxSparks = 112;
  private sparkPos = new Float32Array(this.maxSparks * 3);
  private sparkLife = new Float32Array(this.maxSparks);
  private sparks: SparkItem[] = [];
  private sparkCursor = 0;
  private sparkGeo: THREE.BufferGeometry;
  private sparkDirty = false;

  constructor() {
    const tracerGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 8);
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffe49e',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.08 });
    }

    for (let i = 0; i < 64; i++) {
      this.bullets.push({
        active: false,
        weaponId: 2,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        damage: 0,
        distTraveled: 0,
        maxRange: 300,
        penetratesWood: false,
        coriolisWind: false,
        drag: 0.001,
      });
    }

    const gBodyGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10);
    const gCapGeo = new THREE.SphereGeometry(0.06, 10, 8);
    const gBodyMat = new THREE.MeshStandardMaterial({ color: '#37482f', roughness: 0.55, metalness: 0.35 });
    const gCapMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.35, metalness: 0.7 });
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(gBodyGeo, gBodyMat);
      body.rotation.x = Math.PI / 2;
      body.castShadow = true;
      const cap = new THREE.Mesh(gCapGeo, gCapMat);
      cap.position.z = 0.07;
      g.add(body, cap);
      g.visible = false;
      this.group.add(g);
      this.grenades.push({ mesh: g, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    const fireGeo = new THREE.SphereGeometry(1, 14, 10);
    const ringGeo = new THREE.RingGeometry(0.68, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const fireMat = new THREE.MeshBasicMaterial({
        color: '#ff8a2b',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const fireMesh = new THREE.Mesh(fireGeo, fireMat);
      fireMesh.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#ffd28a',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.visible = false;
      this.group.add(fireMesh, ringMesh);
      this.blasts.push({ fireMesh, fireMat, ringMesh, ringMat, life: 0, maxLife: 0.45 });
    }

    // Volumetric multi-puff explosion smoke pool
    const puffGeo = new THREE.IcosahedronGeometry(0.95, 1);
    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#2b2d30',
        roughness: 0.96,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.smokePuffs.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 2.2, baseScale: 1 });
    }

    // Instanced pooled shell casings (brass, 12ga red, 40mm)
    const shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6);
    const shellMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.85 });
    this.shellInstanced = new THREE.InstancedMesh(shellGeo, shellMat, 48);
    this.shellInstanced.frustumCulled = false;
    this.shellInstanced.count = 0;
    for (let i = 0; i < 48; i++) {
      this.shells.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vrz: 0,
        life: 0,
        kind: 'brass',
      });
      this.shellInstanced.setColorAt(i, _shellColBrass);
    }
    this.group.add(this.shellInstanced);

    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkGeo.setAttribute('aLife', new THREE.BufferAttribute(this.sparkLife, 1));
    const sparkMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float aLife; varying float vLife;
void main() {
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aLife > 0.01 ? clamp(150.0 / max(-mv.z, 1.0), 2.0, 24.0) : 0.0;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: `varying float vLife;
void main() {
  if (vLife <= 0.01) discard;
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  vec3 col = mix(vec3(1.0, 0.35, 0.08), vec3(1.0, 0.92, 0.55), vLife);
  gl_FragColor = vec4(col, vLife * (1.0 - smoothstep(0.15, 0.5, r)));
}`,
    });
    const sparkPts = new THREE.Points(this.sparkGeo, sparkMat);
    sparkPts.frustumCulled = false;
    this.group.add(sparkPts);
  }

  spawnTracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, isHeavy: boolean): void {
    const item = this.tracers[this.tracerCursor++ % this.tracers.length];
    _fxDir.set(bx - ax, by - ay, bz - az);
    const len = _fxDir.length();
    if (len < 0.12) return;
    _fxDir.divideScalar(len);
    _fxMid.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);

    item.mesh.position.copy(_fxMid);
    item.mesh.quaternion.setFromUnitVectors(_fxUp, _fxDir);
    item.mesh.scale.set(isHeavy ? 1.45 : 0.9, len, isHeavy ? 1.45 : 0.9);
    item.mat.blending = THREE.NormalBlending;
    item.mat.color.set(isHeavy ? '#ffcf70' : '#fff0b3');
    item.mat.opacity = 0.92;
    item.maxLife = isHeavy ? 0.1 : 0.07;
    item.life = item.maxLife;
    item.mesh.visible = true;
  }

  spawnEnergyBeam(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radiusMul: number,
    outerHex: string,
    coreHex: string,
    lifeSec: number,
  ): void {
    _fxDir.set(bx - ax, by - ay, bz - az);
    const len = _fxDir.length();
    if (len < 0.12) return;
    _fxDir.divideScalar(len);
    _fxMid.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);

    const outer = this.tracers[this.tracerCursor++ % this.tracers.length];
    outer.mesh.position.copy(_fxMid);
    outer.mesh.quaternion.setFromUnitVectors(_fxUp, _fxDir);
    outer.mesh.scale.set(radiusMul * 2.2, len, radiusMul * 2.2);
    outer.mat.blending = THREE.AdditiveBlending;
    outer.mat.color.set(outerHex);
    outer.mat.opacity = 0.82;
    outer.maxLife = lifeSec;
    outer.life = lifeSec;
    outer.mesh.visible = true;

    const core = this.tracers[this.tracerCursor++ % this.tracers.length];
    core.mesh.position.copy(_fxMid);
    core.mesh.quaternion.setFromUnitVectors(_fxUp, _fxDir);
    core.mesh.scale.set(radiusMul * 0.85, len, radiusMul * 0.85);
    core.mat.blending = THREE.AdditiveBlending;
    core.mat.color.set(coreHex);
    core.mat.opacity = 0.98;
    core.maxLife = lifeSec * 0.85;
    core.life = lifeSec * 0.85;
    core.mesh.visible = true;
  }

  spawnBullet(
    weaponId: WeaponId,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    damage: number,
    maxRange: number,
    penetratesWood: boolean,
    coriolisWind: boolean,
  ): void {
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) {
        b.active = true;
        b.weaponId = weaponId;
        b.x = x;
        b.y = y;
        b.z = z;
        b.vx = vx;
        b.vy = vy;
        b.vz = vz;
        b.damage = damage;
        b.distTraveled = 0;
        b.maxRange = maxRange;
        b.penetratesWood = penetratesWood;
        b.coriolisWind = coriolisWind;
        b.drag = weaponId === 6 ? 0.00032 : 0.00075;
        return;
      }
    }
  }

  spawnShellCasing(
    x: number,
    y: number,
    z: number,
    rightX: number,
    rightZ: number,
    kind: 'brass' | 'red12ga' | 'brass40',
  ): void {
    const s = this.shells[this.shellCursor++ % this.shells.length];
    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    const ejectSpd = 1.9 + Math.random() * 1.1;
    s.vx = rightX * ejectSpd + (Math.random() - 0.5) * 0.5;
    s.vy = 2.1 + Math.random() * 0.9;
    s.vz = rightZ * ejectSpd + (Math.random() - 0.5) * 0.5;
    s.rx = Math.random() * 6.28;
    s.ry = Math.random() * 6.28;
    s.rz = Math.random() * 6.28;
    s.vrx = (Math.random() - 0.5) * 18;
    s.vrz = (Math.random() - 0.5) * 18;
    s.life = 2.6;
    s.kind = kind;
  }

  spawnImpactSparks(x: number, y: number, z: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor++ % this.maxSparks;
      const s = this.sparks[idx];
      const ang = Math.random() * Math.PI * 2;
      const elev = 0.2 + Math.random() * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.75);
      s.x = x;
      s.y = y;
      s.z = z;
      s.vx = Math.cos(ang) * Math.cos(elev) * spd;
      s.vy = Math.sin(elev) * spd + 1.5;
      s.vz = Math.sin(ang) * Math.cos(elev) * spd;
      s.life = 0.35 + Math.random() * 0.4;
    }
    this.sparkDirty = true;
  }

  spawnExplosion(x: number, y: number, z: number): void {
    const b = this.blasts[this.blastCursor++ % this.blasts.length];
    b.fireMesh.position.set(x, y + 0.5, z);
    b.fireMesh.scale.setScalar(0.8);
    b.fireMat.opacity = 0.92;
    b.fireMesh.visible = true;

    b.ringMesh.position.set(x, y + 0.12, z);
    b.ringMesh.scale.setScalar(0.6);
    b.ringMat.opacity = 0.85;
    b.ringMesh.visible = true;

    b.maxLife = 0.48;
    b.life = b.maxLife;

    // Multi-puff expanding volumetric smoke cloud
    for (let i = 0; i < 6; i++) {
      const p = this.smokePuffs[this.smokeCursor++ % this.smokePuffs.length];
      p.mesh.position.set(x + gaussianRandom() * 0.7, y + 0.4 + Math.random() * 0.6, z + gaussianRandom() * 0.7);
      p.vx = gaussianRandom() * 1.4;
      p.vy = 2.2 + Math.random() * 2.1;
      p.vz = gaussianRandom() * 1.4;
      p.maxLife = 1.6 + Math.random() * 0.9;
      p.life = p.maxLife;
      p.baseScale = 0.75 + Math.random() * 0.7;
      p.mesh.scale.setScalar(p.baseScale);
      p.mat.opacity = 0.65;
      p.mesh.visible = true;
    }

    this.spawnImpactSparks(x, y + 0.4, z, 28, 16);
  }

  launchGrenade(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    for (const g of this.grenades) {
      if (!g.active) {
        g.active = true;
        g.x = x;
        g.y = y;
        g.z = z;
        g.vx = vx;
        g.vy = vy;
        g.vz = vz;
        g.life = 3.5;
        g.mesh.position.set(x, y, z);
        g.mesh.visible = true;
        return;
      }
    }
  }

  step(
    dt: number,
    windX: number,
    windZ: number,
    groundYFn: (x: number, z: number, curY: number) => number,
    checkBulletStep: (prevX: number, prevY: number, prevZ: number, b: ProjectileBullet) => boolean,
    checkGrenadeHit: (prevX: number, prevY: number, prevZ: number, g: GrenadeItem) => boolean,
    onExplode: (x: number, y: number, z: number) => void,
  ): void {
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) t.mesh.visible = false;
      else t.mat.opacity = (t.life / t.maxLife) * 0.88;
    }

    for (const p of this.smokePuffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
      } else {
        const k = 1 - p.life / p.maxLife;
        p.mesh.position.x += (p.vx + windX * 0.25) * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += (p.vz + windZ * 0.25) * dt;
        p.vy *= Math.exp(-0.9 * dt);
        p.mesh.scale.setScalar(p.baseScale * (1 + k * 2.6));
        p.mat.opacity = (1 - k) * 0.56;
      }
    }

    for (const b of this.blasts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.fireMesh.visible = false;
        b.ringMesh.visible = false;
      } else {
        const k = 1 - b.life / b.maxLife;
        b.fireMesh.scale.setScalar(0.8 + k * 7.2);
        b.fireMat.opacity = (1 - k) * (1 - k) * 0.9;
        b.ringMesh.scale.setScalar(0.8 + k * 12.5);
        b.ringMat.opacity = (1 - k) * 0.72;
      }
    }

    for (const b of this.bullets) {
      if (!b.active) continue;
      const px = b.x;
      const py = b.y;
      const pz = b.z;
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      const dragFactor = Math.max(0.75, 1 - b.drag * spd * dt);
      b.vx *= dragFactor;
      b.vz *= dragFactor;
      b.vy -= 9.81 * dt;
      if (b.coriolisWind) {
        // Przemsza valley wind + subtle Northern-hemisphere rightward Coriolis drift (~50°N Chełmek)
        b.vx += (windX * 0.45 - b.vz * 0.00014) * dt;
        b.vz += (windZ * 0.45 + b.vx * 0.00014) * dt;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const stepDist = Math.hypot(b.x - px, b.y - py, b.z - pz);
      b.distTraveled += stepDist;
      this.spawnTracer(px, py, pz, b.x, b.y, b.z, b.weaponId === 6 || b.weaponId === 5);

      if (b.distTraveled >= b.maxRange || checkBulletStep(px, py, pz, b)) {
        b.active = false;
      }
    }

    for (const g of this.grenades) {
      if (!g.active) continue;
      const px = g.x;
      const py = g.y;
      const pz = g.z;
      g.vy -= 14.5 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      g.life -= dt;
      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += 11 * dt;
      g.mesh.rotation.z += 7 * dt;

      if (g.life <= 0 || checkGrenadeHit(px, py, pz, g)) {
        g.active = false;
        g.mesh.visible = false;
        onExplode(g.x, g.y, g.z);
      }
    }

    // Update pooled shell casings
    let shellCount = 0;
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      s.vy -= 16 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rx += s.vrx * dt;
      s.rz += s.vrz * dt;
      const gy = groundYFn(s.x, s.z, s.y + 0.5) + 0.015;
      if (s.y <= gy) {
        s.y = gy;
        s.vy = Math.abs(s.vy) > 0.7 ? Math.abs(s.vy) * 0.34 : 0;
        s.vx *= 0.55;
        s.vz *= 0.55;
        s.vrx *= 0.5;
        s.vrz *= 0.5;
      }
      _shellDummy.position.set(s.x, s.y, s.z);
      _shellDummy.rotation.set(s.rx, s.ry, s.rz);
      const scaleMul = s.kind === 'brass40' ? 2.4 : s.kind === 'red12ga' ? 1.55 : 1.0;
      _shellDummy.scale.set(scaleMul, scaleMul * 1.1, scaleMul);
      _shellDummy.updateMatrix();
      this.shellInstanced.setMatrixAt(shellCount, _shellDummy.matrix);
      this.shellInstanced.setColorAt(
        shellCount,
        s.kind === 'red12ga' ? _shellColRed : s.kind === 'brass40' ? _shellCol40 : _shellColBrass,
      );
      shellCount++;
    }
    this.shellInstanced.count = shellCount;
    if (shellCount > 0) {
      this.shellInstanced.instanceMatrix.needsUpdate = true;
      if (this.shellInstanced.instanceColor) this.shellInstanced.instanceColor.needsUpdate = true;
    }

    let anySparks = false;
    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        this.sparkLife[i] = 0;
        continue;
      }
      anySparks = true;
      s.life = Math.max(0, s.life - dt);
      s.vy -= 16 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const o = i * 3;
      this.sparkPos[o] = s.x;
      this.sparkPos[o + 1] = s.y;
      this.sparkPos[o + 2] = s.z;
      this.sparkLife[i] = Math.min(1, s.life * 2.2);
    }
    if (anySparks || this.sparkDirty) {
      this.sparkGeo.attributes.position.needsUpdate = true;
      this.sparkGeo.attributes.aLife.needsUpdate = true;
      this.sparkDirty = anySparks;
    }
  }

  clearProjectiles(): void {
    for (let i = 0; i < this.bullets.length; i++) {
      this.bullets[i].active = false;
    }
    for (let i = 0; i < this.grenades.length; i++) {
      this.grenades[i].active = false;
      this.grenades[i].mesh.visible = false;
    }
  }
}

