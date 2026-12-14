import { CHARACTER_LIST, type CharacterId } from './chelmekCharacters';

export const NEO_SUPER_JUMP_VY = 22.4;
export const NEO_SUPER_JUMP_FORWARD_BOOST = 9.5;
export const NEO_SUPER_JUMP_WINDUP_SEC = 0.095;
export const NEO_FLIGHT_MAX_ALT_AGL = 240;
export const NEO_FLIGHT_CRUISE_SPD = 34;
export const NEO_FLIGHT_BOOST_SPD = 68;

export const WW_SPRINT_MULT = 2.35;
export const WW_GROUND_JUMP_VY = 17.6;
export const WW_DOUBLE_JUMP_VY = 15.2;
export const WW_JUMP_FORWARD_BOOST = 7.4;

export interface NeoJumpLaunchResult {
  vy: number;
  forwardBoost: number;
  shockwaveRadius: number;
}

export function computeNeoSuperJumpLaunch(isMoving: boolean, hasAbilityBoost: boolean): NeoJumpLaunchResult {
  const mult = hasAbilityBoost ? 1.1 : 1.0;
  return {
    vy: NEO_SUPER_JUMP_VY * mult,
    forwardBoost: isMoving ? NEO_SUPER_JUMP_FORWARD_BOOST * mult : 0,
    shockwaveRadius: 5.5,
  };
}

export function computeNeoBulletTimeScale(
  isNeo: boolean,
  isAirborneNotFlying: boolean,
  vy: number,
  altitudeAgl: number,
): number {
  if (!isNeo || !isAirborneNotFlying) return 1.0;
  // Subtle dramatic Matrix bullet-time near the apex of high leaps (agl > 3.2m, |vy| < 5.5)
  if (altitudeAgl > 3.2 && Math.abs(vy) < 5.5) {
    const apexFactor = 1 - Math.abs(vy) / 5.5;
    return 1.0 - 0.36 * apexFactor;
  }
  return 1.0;
}

export interface NeoFlightStepInput {
  dt: number;
  mx: number;
  my: number;
  climb: boolean;
  descend: boolean;
  boost: boolean;
  yaw: number;
  speed: number;
  pitchRad: number;
  bankRad: number;
  px: number;
  py: number;
  pz: number;
  floorY: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface NeoFlightStepOutput {
  yaw: number;
  speed: number;
  pitchRad: number;
  bankRad: number;
  vx: number;
  vy: number;
  vz: number;
  nextX: number;
  nextY: number;
  nextZ: number;
  shouldAutoLand: boolean;
}

function dampVal(cur: number, target: number, lambda: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

export function stepNeoFlight(inp: NeoFlightStepInput): NeoFlightStepOutput {
  const { dt, mx, my, climb, descend, boost } = inp;
  const turnRate = boost ? 1.85 : 2.35;
  const yaw = inp.yaw - mx * turnRate * dt;

  let targetSpd = 0;
  if (boost) {
    targetSpd = my < -0.15 ? 16 : NEO_FLIGHT_BOOST_SPD;
  } else if (my > 0.1) {
    targetSpd = NEO_FLIGHT_CRUISE_SPD * Math.min(1, my);
  } else if (my < -0.1) {
    targetSpd = -14 * Math.min(1, -my);
  }

  const spdLambda = Math.abs(targetSpd) > Math.abs(inp.speed) ? 4.8 : 6.2;
  let speed = dampVal(inp.speed, targetSpd, spdLambda, dt);
  if (Math.abs(speed) < 0.08 && Math.abs(targetSpd) < 0.01) speed = 0;

  const agl = Math.max(0, inp.py - inp.floorY);
  let targetVy = 0;
  if (climb && agl < NEO_FLIGHT_MAX_ALT_AGL) {
    targetVy = boost ? 26 : 18;
  } else if (descend) {
    targetVy = boost ? -28 : -19;
  }

  const vy = targetVy;
  const minAlt = inp.floorY + 0.55;
  const maxAlt = inp.floorY + NEO_FLIGHT_MAX_ALT_AGL;
  const rawNextY = inp.py + vy * dt;
  const nextY = Math.max(minAlt, Math.min(maxAlt, rawNextY));

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const vx = sinY * speed;
  const vz = cosY * speed;
  const nextX = Math.max(inp.bounds.minX, Math.min(inp.bounds.maxX, inp.px + vx * dt));
  const nextZ = Math.max(inp.bounds.minZ, Math.min(inp.bounds.maxZ, inp.pz + vz * dt));

  const absSpd = Math.abs(speed);
  const targetBank = Math.max(-0.68, Math.min(0.68, -mx * (0.28 + Math.min(0.4, absSpd / 55))));
  const targetPitch = Math.max(
    -0.65,
    Math.min(0.65, (vy * 0.022) + (absSpd > 6 ? 0.18 * Math.min(1, absSpd / NEO_FLIGHT_BOOST_SPD) : 0)),
  );

  const pitchRad = dampVal(inp.pitchRad, targetPitch, 7.2, dt);
  const bankRad = dampVal(inp.bankRad, targetBank, 8.0, dt);

  const shouldAutoLand = descend && rawNextY <= inp.floorY + 0.6 && agl < 1.2;

  return {
    yaw,
    speed,
    pitchRad,
    bankRad,
    vx,
    vy,
    vz,
    nextX,
    nextY,
    nextZ,
    shouldAutoLand,
  };
}

export interface WonderWomanMobilityInput {
  dt: number;
  sprintRequested: boolean;
  isMoving: boolean;
  stamina: number; // 0..1
  auraActive: boolean;
  onGround: boolean;
  jumpJustPressed: boolean;
  airJumpsUsed: number;
}

export interface WonderWomanMobilityOutput {
  stamina: number;
  isSuperSprinting: boolean;
  speedMultiplier: number;
  fovBoostDeg: number;
  triggeredJumpKind: 'none' | 'ground' | 'double';
  jumpVy: number;
  jumpForwardBoost: number;
  airJumpsUsed: number;
}

export function stepWonderWomanMobility(inp: WonderWomanMobilityInput): WonderWomanMobilityOutput {
  let stamina = inp.stamina;
  const canSprint = stamina > 0.04 || inp.auraActive;
  const isSuperSprinting = inp.sprintRequested && inp.isMoving && canSprint;

  if (inp.auraActive) {
    stamina = Math.min(1.0, stamina + 0.85 * inp.dt);
  } else if (isSuperSprinting) {
    stamina = Math.max(0, stamina - 0.24 * inp.dt);
  } else {
    stamina = Math.min(1.0, stamina + 0.48 * inp.dt);
  }

  const auraMult = inp.auraActive ? 1.22 : 1.0;
  const speedMultiplier = (isSuperSprinting ? WW_SPRINT_MULT : 1.0) * auraMult;
  const fovBoostDeg = isSuperSprinting ? (inp.auraActive ? 11.5 : 9.0) : 0;

  let triggeredJumpKind: 'none' | 'ground' | 'double' = 'none';
  let jumpVy = 0;
  let jumpForwardBoost = 0;
  let airJumpsUsed = inp.onGround ? 0 : inp.airJumpsUsed;

  if (inp.jumpJustPressed) {
    if (inp.onGround) {
      triggeredJumpKind = 'ground';
      jumpVy = WW_GROUND_JUMP_VY * (inp.auraActive ? 1.12 : 1.0);
      jumpForwardBoost = inp.isMoving ? WW_JUMP_FORWARD_BOOST : 0;
      airJumpsUsed = 0;
    } else if (airJumpsUsed < 1) {
      triggeredJumpKind = 'double';
      jumpVy = WW_DOUBLE_JUMP_VY * (inp.auraActive ? 1.1 : 1.0);
      jumpForwardBoost = inp.isMoving ? WW_JUMP_FORWARD_BOOST * 1.15 : 0;
      airJumpsUsed = 1;
    }
  }

  return {
    stamina,
    isSuperSprinting,
    speedMultiplier,
    fovBoostDeg,
    triggeredJumpKind,
    jumpVy,
    jumpForwardBoost,
    airJumpsUsed,
  };
}

export function getPlayableCharacterIds(): CharacterId[] {
  return CHARACTER_LIST.map((c) => c.id);
}
