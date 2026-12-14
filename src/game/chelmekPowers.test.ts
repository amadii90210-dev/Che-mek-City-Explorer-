import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_LIST, CHARACTER_SPECS, normalizeCharacterId } from './chelmekCharacters';
import {
  computeNeoBulletTimeScale,
  computeNeoSuperJumpLaunch,
  getPlayableCharacterIds,
  NEO_FLIGHT_BOOST_SPD,
  NEO_SUPER_JUMP_VY,
  stepNeoFlight,
  stepWonderWomanMobility,
  WW_DOUBLE_JUMP_VY,
  WW_GROUND_JUMP_VY,
  WW_SPRINT_MULT,
} from './chelmekPowers';

test('character roster contains exactly Neo, Wonder Woman, and Iron Man', () => {
  const ids = getPlayableCharacterIds();
  assert.deepEqual(ids, ['neo', 'wonderwoman', 'ironman']);
  assert.equal(CHARACTER_LIST.length, 3);
  assert.equal(CHARACTER_SPECS.neo.modelPath, 'assets/models/Neo.glb');
  assert.equal(CHARACTER_SPECS.wonderwoman.modelPath, 'assets/models/Wonder_Woman.glb');
  assert.equal(CHARACTER_SPECS.ironman.modelPath, 'assets/models/iron-man/iron-man.fbx');
  assert.equal(normalizeCharacterId('marina'), 'neo');
  assert.equal(normalizeCharacterId('blackdress'), 'neo');
  assert.equal(normalizeCharacterId('wonderwoman'), 'wonderwoman');
  assert.equal(normalizeCharacterId('ironman'), 'ironman');
});

test('Neo Super Jump launches upward with forward momentum and bullet-time at apex', () => {
  const launch = computeNeoSuperJumpLaunch(true, false);
  assert.equal(launch.vy, NEO_SUPER_JUMP_VY);
  assert.ok(launch.forwardBoost > 8);
  assert.ok(launch.shockwaveRadius >= 5);

  // At apex high above ground, bullet-time slows down (< 1.0)
  const apexScale = computeNeoBulletTimeScale(true, true, 0.5, 12.0);
  assert.ok(apexScale < 0.75 && apexScale >= 0.6);

  // Near ground or while flying, bullet-time is 1.0
  assert.equal(computeNeoBulletTimeScale(true, true, 0.5, 1.5), 1.0);
  assert.equal(computeNeoBulletTimeScale(true, false, 0.5, 12.0), 1.0);
});

test('Neo Flight navigates 3D space, clamps bounds, and supports boost + auto-land', () => {
  const bounds = { minX: -500, maxX: 500, minZ: -500, maxZ: 500 };
  let res = stepNeoFlight({
    dt: 0.1,
    mx: 0,
    my: 1,
    climb: true,
    descend: false,
    boost: true,
    yaw: 0,
    speed: 20,
    pitchRad: 0,
    bankRad: 0,
    px: 0,
    py: 25,
    pz: 0,
    floorY: 10,
    bounds,
  });
  assert.ok(res.speed > 20 && res.speed <= NEO_FLIGHT_BOOST_SPD);
  assert.ok(res.nextY > 25);
  assert.ok(res.nextZ > 0);
  assert.equal(res.shouldAutoLand, false);

  // Descending near ground triggers auto-land
  res = stepNeoFlight({
    dt: 0.1,
    mx: 0,
    my: 0,
    climb: false,
    descend: true,
    boost: false,
    yaw: 0,
    speed: 0,
    pitchRad: 0,
    bankRad: 0,
    px: 0,
    py: 10.6,
    pz: 0,
    floorY: 10,
    bounds,
  });
  assert.equal(res.shouldAutoLand, true);
});

test('Wonder Woman Super Sprint & Double High Jump operate smoothly', () => {
  const sprint = stepWonderWomanMobility({
    dt: 0.1,
    sprintRequested: true,
    isMoving: true,
    stamina: 0.8,
    auraActive: false,
    onGround: true,
    jumpJustPressed: true,
    airJumpsUsed: 0,
  });
  assert.equal(sprint.isSuperSprinting, true);
  assert.equal(sprint.speedMultiplier, WW_SPRINT_MULT);
  assert.ok(sprint.fovBoostDeg >= 8);
  assert.ok(sprint.stamina < 0.8);
  assert.equal(sprint.triggeredJumpKind, 'ground');
  assert.equal(sprint.jumpVy, WW_GROUND_JUMP_VY);

  // Double jump mid-air
  const dbl = stepWonderWomanMobility({
    dt: 0.1,
    sprintRequested: false,
    isMoving: true,
    stamina: 0.7,
    auraActive: false,
    onGround: false,
    jumpJustPressed: true,
    airJumpsUsed: 0,
  });
  assert.equal(dbl.triggeredJumpKind, 'double');
  assert.equal(dbl.jumpVy, WW_DOUBLE_JUMP_VY);
  assert.equal(dbl.airJumpsUsed, 1);

  // Third air jump blocked until landing
  const blocked = stepWonderWomanMobility({
    dt: 0.1,
    sprintRequested: false,
    isMoving: true,
    stamina: 0.7,
    auraActive: false,
    onGround: false,
    jumpJustPressed: true,
    airJumpsUsed: 1,
  });
  assert.equal(blocked.triggeredJumpKind, 'none');
});
