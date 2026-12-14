import * as THREE from 'three';
import {
  createChelmekCar,
  createPoliceOfficerFactory,
  type CarStyle,
  type PoliceOfficerFactory,
  type PoliceOfficerRig,
} from './chelmekModels';
import { getVehicleSlotsByRoles } from './chelmekVehicleAssets';
import { ChelmekTerrain, Surf } from './chelmekTerrain';
import type { EntityTextureSet } from './chelmekTextures';
import type { PoliceMarker, WantedStar } from './chelmekTypes';
import type { EnvironmentEffectsSystem } from './chelmekVegetation';
import type { RoadNetwork } from './chelmekWorldMeshes';
import type { WantedAwarenessInput } from './chelmekWanted';

export const POLICE_CONFIG = {
  // Scaling per Wanted star (0..5) — reduced ~60% for smoother mobile FPS & balanced chases
  cruisersByStar: [0, 1, 1, 1, 2, 2] as const,
  officersByStar: [0, 0, 1, 2, 2, 3] as const,
  cruiserSpeedByStar: [0, 13.5, 19.5, 23.5, 26.5, 29.5] as const,
  officerSpeedByStar: [0, 3.6, 5.2, 6.2, 6.8, 7.2] as const,
  officerFireMinStar: 3 as WantedStar,
  officerFireIntervalByStar: [99, 99, 99, 1.45, 1.05, 0.78] as const,
  officerDamageByStar: [0, 0, 0, 6, 8, 10] as const,
  spawnRadiusMin: 42,
  spawnRadiusMax: 105,
  despawnRadius: 175,
  awarenessSightRadius: 88,
  chaseAwarenessRadius: 115,
  cruiserMaxHp: 210,
  officerMaxHp: 110,
};

interface DriveNodeRef {
  x: number;
  z: number;
  edges: number[];
}

interface DriveEdgeRef {
  from: number;
  to: number;
  len: number;
  dirX: number;
  dirZ: number;
  rightX: number;
  rightZ: number;
  laneOff: number;
}

interface PoliceCruiser {
  active: boolean;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  barRed?: THREE.Mesh;
  barBlue?: THREE.Mesh;
  wr: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  pitch: number;
  roll: number;
  hp: number;
  wrecked: boolean;
  wreckTimer: number;
  smokeTimer: number;
  ramCooldown: number;
  aware: boolean;
  vx: number;
  vy: number;
  vz: number;
}

interface PoliceOfficer {
  active: boolean;
  rig: PoliceOfficerRig;
  seed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  hp: number;
  knocked: boolean;
  knockedMix: number;
  knockedTimer: number;
  fireCooldown: number;
  aware: boolean;
  vx: number;
  vy: number;
  vz: number;
}

export interface PoliceRayHit {
  kind: 'police_car' | 'police_officer';
  index: number;
  distance: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface PoliceStepPlayer {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  inVehicle: boolean;
  wantedLevel: WantedStar;
}

export interface PoliceCallbacks {
  onPlayerDamaged?: (amount: number, source: 'ram' | 'gunfire', dirX: number, dirZ: number) => void;
  onPoliceShotFx?: (ox: number, oy: number, oz: number, tx: number, ty: number, tz: number) => void;
  onUnitDestroyed?: (kind: 'car' | 'officer', x: number, z: number) => void;
}

export interface PoliceManagerOptions {
  isMobile: boolean;
  isSoftwareGl: boolean;
  net: RoadNetwork;
  terrain: ChelmekTerrain;
  textures: EntityTextureSet;
  envFx: EnvironmentEffectsSystem;
  groundAt: (x: number, z: number, curY: number) => number;
  resolveWorldCollision: (x: number, z: number, r: number) => boolean;
  pushOutBuf: [number, number];
  callbacks: PoliceCallbacks;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class PoliceManager {
  readonly group = new THREE.Group();
  private opts: PoliceManagerOptions;
  private officerFactory: PoliceOfficerFactory;
  private cruisers: PoliceCruiser[] = [];
  private officers: PoliceOfficer[] = [];
  private driveNodes: DriveNodeRef[] = [];
  private driveEdges: DriveEdgeRef[] = [];
  private markersBuf: PoliceMarker[] = [];
  private nearestDist = Infinity;

  constructor(opts: PoliceManagerOptions) {
    this.opts = opts;
    this.officerFactory = createPoliceOfficerFactory(opts.textures, !opts.isMobile && !opts.isSoftwareGl);
    this.buildDriveGraph();
    this.allocatePool();
  }

  private buildDriveGraph(): void {
    const cell = 4.0;
    const nodeHash = new Map<number, number>();
    const getOrCreate = (x: number, z: number): number => {
      const gx = Math.round(x / cell);
      const gz = Math.round(z / cell);
      const key = (gx + 4096) * 8192 + (gz + 4096);
      const ex = nodeHash.get(key);
      if (ex !== undefined) return ex;
      const idx = this.driveNodes.length;
      this.driveNodes.push({ x, z, edges: [] });
      nodeHash.set(key, idx);
      return idx;
    };

    for (const r of this.opts.net.roads) {
      if (!r.drive) continue;
      const n = r.p.length / 2;
      if (n < 2) continue;
      let prev = -1;
      for (let i = 0; i < n; i++) {
        const idx = getOrCreate(r.p[i * 2], r.p[i * 2 + 1]);
        if (prev >= 0 && prev !== idx) {
          const na = this.driveNodes[prev];
          const nb = this.driveNodes[idx];
          const dx = nb.x - na.x;
          const dz = nb.z - na.z;
          const len = Math.hypot(dx, dz);
          if (len >= 1.5 && len <= 45) {
            const dirX = dx / len;
            const dirZ = dz / len;
            const laneOff = r.ow ? 0 : Math.min(1.8, Math.max(0.8, r.half * 0.42));
            const eIdx = this.driveEdges.length;
            this.driveEdges.push({
              from: prev,
              to: idx,
              len,
              dirX,
              dirZ,
              rightX: -dirZ,
              rightZ: dirX,
              laneOff,
            });
            na.edges.push(eIdx);
          }
        }
        prev = idx;
      }
    }
  }

  private allocatePool(): void {
    const maxCruisers = POLICE_CONFIG.cruisersByStar[5];
    const maxOfficers = POLICE_CONFIG.officersByStar[5];
    const policeSlots = getVehicleSlotsByRoles(['police']);

    for (let i = 0; i < maxCruisers; i++) {
      const slot = policeSlots.length > 0 ? policeSlots[i % policeSlots.length] : undefined;
      const style: CarStyle = slot ? slot.style : i % 2 === 0 ? 'sport' : 'suv';
      const mesh = createChelmekCar(
        slot?.defaultColor || '#f4f6f8',
        '#154784',
        style,
        true,
        this.opts.textures,
        this.opts.isSoftwareGl,
        slot?.id,
      );
      if (this.opts.isMobile || this.opts.isSoftwareGl) {
        mesh.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = false;
        });
      }
      mesh.visible = false;
      this.group.add(mesh);
      this.cruisers.push({
        active: false,
        mesh,
        wheels: (mesh.userData.wheels as THREE.Object3D[]) || [],
        barRed: mesh.userData.barRed as THREE.Mesh | undefined,
        barBlue: mesh.userData.barBlue as THREE.Mesh | undefined,
        wr: (mesh.userData.wr as number) || 0.35,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        speed: 0,
        steer: 0,
        pitch: 0,
        roll: 0,
        hp: POLICE_CONFIG.cruiserMaxHp,
        wrecked: false,
        wreckTimer: 0,
        smokeTimer: 0,
        ramCooldown: 0,
        aware: false,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }

    for (let i = 0; i < maxOfficers; i++) {
      const rig = this.officerFactory.create(i + 1);
      rig.g.visible = false;
      this.group.add(rig.g);
      this.officers.push({
        active: false,
        rig,
        seed: i + 1,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        walkPhase: 0,
        hp: POLICE_CONFIG.officerMaxHp,
        knocked: false,
        knockedMix: 0,
        knockedTimer: 0,
        fireCooldown: 1.2,
        aware: false,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
  }

  private findSpawnPoint(px: number, pz: number, playerYaw: number, preferAhead: boolean, isRoad: boolean): [number, number, number] {
    const { terrain, resolveWorldCollision, pushOutBuf } = this.opts;
    const minR = POLICE_CONFIG.spawnRadiusMin;
    const maxR = POLICE_CONFIG.spawnRadiusMax;

    if (isRoad && this.driveEdges.length > 0) {
      let bestX = px + Math.sin(playerYaw) * 65;
      let bestZ = pz + Math.cos(playerYaw) * 65;
      let bestYaw = playerYaw + Math.PI;
      let bestScore = Infinity;

      // Sample 28 road edges to find one in spawn ring (optionally ahead of moving player)
      const fwdX = Math.sin(playerYaw);
      const fwdZ = Math.cos(playerYaw);
      for (let t = 0; t < 28; t++) {
        const edge = this.driveEdges[Math.floor(Math.random() * this.driveEdges.length)];
        const na = this.driveNodes[edge.from];
        const dx = na.x - px;
        const dz = na.z - pz;
        const d = Math.hypot(dx, dz);
        if (d < minR || d > maxR + 25) continue;
        if (terrain.surf(na.x, na.z) === Surf.WATER) continue;
        const dot = (dx * fwdX + dz * fwdZ) / Math.max(1, d);
        const score = Math.abs(d - (minR + maxR) * 0.5) - (preferAhead ? dot * 32 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestX = na.x + edge.rightX * edge.laneOff;
          bestZ = na.z + edge.rightZ * edge.laneOff;
          bestYaw = Math.atan2(px - bestX, pz - bestZ);
        }
      }
      if (bestScore < Infinity) {
        resolveWorldCollision(bestX, bestZ, 1.3);
        return [pushOutBuf[0], pushOutBuf[1], bestYaw];
      }
    }

    for (let tries = 0; tries < 14; tries++) {
      const ang = preferAhead ? playerYaw + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
      const dist = minR + Math.random() * (maxR - minR) * (isRoad ? 1 : 0.65);
      const sx = px + Math.sin(ang) * dist;
      const sz = pz + Math.cos(ang) * dist;
      const surf = terrain.surf(sx, sz);
      if (surf === Surf.WATER || surf === Surf.BUILDING) continue;
      resolveWorldCollision(sx, sz, isRoad ? 1.3 : 0.5);
      return [pushOutBuf[0], pushOutBuf[1], Math.atan2(px - pushOutBuf[0], pz - pushOutBuf[1])];
    }

    const fallbackX = px + 55;
    const fallbackZ = pz + 55;
    return [fallbackX, fallbackZ, Math.atan2(-55, -55)];
  }

  private activateCruiser(c: PoliceCruiser, player: PoliceStepPlayer, preferAhead: boolean): void {
    const [sx, sz, yaw] = this.findSpawnPoint(player.x, player.z, player.yaw, preferAhead, true);
    c.active = true;
    c.wrecked = false;
    c.wreckTimer = 0;
    c.hp = POLICE_CONFIG.cruiserMaxHp;
    c.x = sx;
    c.z = sz;
    c.y = this.opts.groundAt(sx, sz, 1e9);
    c.yaw = yaw;
    c.speed = 6;
    c.steer = 0;
    c.pitch = 0;
    c.roll = 0;
    c.ramCooldown = 0;
    c.aware = true;
    c.vx = c.vy = c.vz = 0;
    c.mesh.visible = true;
    c.mesh.position.set(c.x, c.y, c.z);
    c.mesh.rotation.set(0, c.yaw, 0);
  }

  private activateOfficer(o: PoliceOfficer, player: PoliceStepPlayer): void {
    const [sx, sz, yaw] = this.findSpawnPoint(player.x, player.z, player.yaw, false, false);
    o.active = true;
    o.knocked = false;
    o.knockedMix = 0;
    o.knockedTimer = 0;
    o.hp = POLICE_CONFIG.officerMaxHp;
    o.x = sx;
    o.z = sz;
    o.y = this.opts.groundAt(sx, sz, 1e9);
    o.yaw = yaw;
    o.fireCooldown = 1.1 + Math.random() * 0.7;
    o.aware = true;
    o.vx = o.vy = o.vz = 0;
    o.rig.g.visible = true;
    o.rig.g.position.set(o.x, o.y, o.z);
    o.rig.g.rotation.y = o.yaw;
  }

  raycastPolice(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): PoliceRayHit | null {
    let best: PoliceRayHit | null = null;
    let bestDist = maxDist;

    for (let i = 0; i < this.officers.length; i++) {
      const o = this.officers[i];
      if (!o.active || o.knocked) continue;
      const cx = o.x;
      const cy = o.y + 0.95;
      const cz = o.z;
      const proj = (cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz;
      if (proj < 0.5 || proj > bestDist) continue;
      const hx = ox + dx * proj;
      const hy = oy + dy * proj;
      const hz = oz + dz * proj;
      if (Math.hypot(hx - cx, hz - cz) <= 0.45 && Math.abs(hy - cy) <= 0.95) {
        bestDist = proj;
        best = { kind: 'police_officer', index: i, distance: proj, hitX: hx, hitY: hy, hitZ: hz };
      }
    }

    for (let i = 0; i < this.cruisers.length; i++) {
      const c = this.cruisers[i];
      if (!c.active) continue;
      const cx = c.x;
      const cy = c.y + 0.85;
      const cz = c.z;
      const proj = (cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz;
      if (proj < 0.5 || proj > bestDist) continue;
      const hx = ox + dx * proj;
      const hy = oy + dy * proj;
      const hz = oz + dz * proj;
      const relX = hx - cx;
      const relZ = hz - cz;
      const cosY = Math.cos(c.yaw);
      const sinY = Math.sin(c.yaw);
      const localZ = relX * sinY + relZ * cosY;
      const localX = relX * cosY - relZ * sinY;
      if (Math.abs(localX) <= 1.04 && Math.abs(localZ) <= 2.25 && Math.abs(hy - cy) <= 0.92) {
        bestDist = proj;
        best = { kind: 'police_car', index: i, distance: proj, hitX: hx, hitY: hy, hitZ: hz };
      }
    }

    return best;
  }

  applyBulletHit(hit: PoliceRayHit, dirX: number, dirZ: number, damage: number): void {
    if (hit.kind === 'police_officer') {
      const o = this.officers[hit.index];
      if (!o || !o.active) return;
      o.hp -= damage;
      o.aware = true;
      if (o.hp <= 0 && !o.knocked) {
        o.knocked = true;
        o.knockedTimer = 6.5;
        o.vx = dirX * 5.0;
        o.vy = 2.8;
        o.vz = dirZ * 5.0;
        this.opts.callbacks.onUnitDestroyed?.('officer', o.x, o.z);
      }
    } else {
      const c = this.cruisers[hit.index];
      if (!c || !c.active) return;
      c.hp -= damage;
      c.aware = true;
      this.opts.envFx.emitSmoke(hit.hitX, hit.hitY + 0.12, hit.hitZ, 1.3);
      if (c.hp <= 0 && !c.wrecked) {
        c.wrecked = true;
        c.wreckTimer = 14;
        c.speed = 0;
        c.vy = 2.2;
        c.vx = dirX * 4;
        c.vz = dirZ * 4;
        this.opts.callbacks.onUnitDestroyed?.('car', c.x, c.z);
      }
    }
  }

  applyExplosion(x: number, y: number, z: number): boolean {
    let hitAny = false;
    for (const o of this.officers) {
      if (!o.active || o.knocked) continue;
      const dx = o.x - x;
      const dz = o.z - z;
      const d = Math.hypot(dx, o.y - y, dz);
      if (d < 14) {
        hitAny = true;
        const nx = dx / Math.max(0.5, Math.hypot(dx, dz));
        const nz = dz / Math.max(0.5, Math.hypot(dx, dz));
        o.knocked = true;
        o.knockedTimer = 7.0;
        o.hp = 0;
        o.vx = nx * 11;
        o.vy = 6.2;
        o.vz = nz * 11;
        this.opts.callbacks.onUnitDestroyed?.('officer', o.x, o.z);
      }
    }
    for (const c of this.cruisers) {
      if (!c.active || c.wrecked) continue;
      const dx = c.x - x;
      const dz = c.z - z;
      const d = Math.hypot(dx, c.y - y, dz);
      if (d < 16) {
        hitAny = true;
        const nx = dx / Math.max(0.5, Math.hypot(dx, dz));
        const nz = dz / Math.max(0.5, Math.hypot(dx, dz));
        c.wrecked = true;
        c.wreckTimer = 15;
        c.hp = 0;
        c.speed = 0;
        c.vx = nx * 12;
        c.vy = 5.2;
        c.vz = nz * 12;
        this.opts.callbacks.onUnitDestroyed?.('car', c.x, c.z);
      }
    }
    return hitAny;
  }

  step(dt: number, time: number, player: PoliceStepPlayer): WantedAwarenessInput {
    const level = player.wantedLevel;
    const desiredCruisers = POLICE_CONFIG.cruisersByStar[level] ?? 0;
    const desiredOfficers = POLICE_CONFIG.officersByStar[level] ?? 0;

    let anyAware = false;
    let anyChase = false;
    let nearestDist = Infinity;
    let activeCount = 0;

    // 1. Reconcile active cruiser pool
    for (let i = 0; i < this.cruisers.length; i++) {
      const c = this.cruisers[i];
      const shouldBeActive = i < desiredCruisers;
      if (!shouldBeActive) {
        if (c.active) {
          c.active = false;
          c.mesh.visible = false;
        }
        continue;
      }
      if (!c.active) {
        this.activateCruiser(c, player, level >= 4);
      }
      activeCount++;

      if (c.wrecked) {
        c.wreckTimer -= dt;
        c.vy -= 18 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        c.vx *= Math.exp(-3 * dt);
        c.vz *= Math.exp(-3 * dt);
        const floor = this.opts.groundAt(c.x, c.z, c.y + 1);
        if (c.y <= floor) {
          c.y = floor;
          c.vy = 0;
          c.vx *= 0.8;
          c.vz *= 0.8;
        }
        c.mesh.position.set(c.x, c.y, c.z);
        c.mesh.rotation.set(0.08, c.yaw, 0.14);
        c.smokeTimer -= dt;
        if (c.smokeTimer <= 0) {
          c.smokeTimer = 0.15;
          this.opts.envFx.emitSmoke(c.x, c.y + 0.9, c.z, 1.4);
        }
        if (c.wreckTimer <= 0) {
          this.activateCruiser(c, player, level >= 4);
        }
        continue;
      }

      const dx = player.x - c.x;
      const dz = player.z - c.z;
      let d2pSq = dx * dx + dz * dz;
      if (d2pSq > POLICE_CONFIG.despawnRadius * POLICE_CONFIG.despawnRadius) {
        this.activateCruiser(c, player, level >= 3);
        const rdx = player.x - c.x;
        const rdz = player.z - c.z;
        d2pSq = rdx * rdx + rdz * rdz;
      }

      const d2p = Math.sqrt(d2pSq);
      nearestDist = Math.min(nearestDist, d2p);
      c.aware = d2p <= POLICE_CONFIG.awarenessSightRadius;
      if (c.aware) anyAware = true;
      if (d2p <= POLICE_CONFIG.chaseAwarenessRadius) anyChase = true;

      // Pursuit steering & intercept lead
      const leadSec = Math.min(1.6, d2p / 24);
      const leadX = player.x + Math.sin(player.yaw) * Math.abs(player.speed) * leadSec * (level >= 3 ? 0.65 : 0.2);
      const leadZ = player.z + Math.cos(player.yaw) * Math.abs(player.speed) * leadSec * (level >= 3 ? 0.65 : 0.2);

      // Stand-off radius at 1 star (warning/observation), tight ramming at 3..5 stars
      const desiredStopDist = level === 1 ? 10.5 : level === 2 ? 5.2 : 2.2;
      const maxSpd = POLICE_CONFIG.cruiserSpeedByStar[level] || 14;
      let targetSpd = d2p > desiredStopDist ? maxSpd : level >= 3 ? maxSpd * 0.72 : 0;
      if (d2p < 18 && level <= 2 && targetSpd > 0) {
        targetSpd = Math.min(targetSpd, 10 + (d2p - desiredStopDist) * 0.8);
      }

      const targetYaw = Math.atan2(leadX - c.x, leadZ - c.z);
      const yawDiff = wrapAngle(targetYaw - c.yaw);
      c.steer += (Math.max(-0.65, Math.min(0.65, yawDiff)) - c.steer) * (1 - Math.exp(-7 * dt));
      const maxTurn = Math.min(2.9, Math.abs(c.speed) * 0.35 + 0.95) * dt;
      const turnLambda = Math.min(5.2, Math.abs(c.speed) * 0.45 + 1.8);
      const smoothTurn = yawDiff * (1 - Math.exp(-turnLambda * dt));
      c.yaw = wrapAngle(c.yaw + Math.max(-maxTurn, Math.min(maxTurn, smoothTurn)));

      const accelRate = targetSpd > c.speed ? 6.5 : 11.0;
      c.speed += (targetSpd - c.speed) * (1 - Math.exp(-accelRate * 0.52 * dt));

      const nx = c.x + Math.sin(c.yaw) * c.speed * dt;
      const nz = c.z + Math.cos(c.yaw) * c.speed * dt;
      if (this.opts.resolveWorldCollision(nx, nz, 1.25)) {
        c.x = this.opts.pushOutBuf[0];
        c.z = this.opts.pushOutBuf[1];
        c.speed *= 0.48;
      } else {
        c.x = nx;
        c.z = nz;
      }

      // Ram collision vs player
      c.ramCooldown = Math.max(0, c.ramCooldown - dt);
      const postDx = player.x - c.x;
      const postDz = player.z - c.z;
      const postDist = Math.hypot(postDx, postDz);
      const hitRad = player.inVehicle ? 2.65 : 1.75;
      if (postDist < hitRad) {
        const pushOut = hitRad - postDist + 0.25;
        const pnx = postDist > 0.05 ? postDx / postDist : Math.sin(c.yaw);
        const pnz = postDist > 0.05 ? postDz / postDist : Math.cos(c.yaw);
        c.x -= pnx * pushOut * 0.55;
        c.z -= pnz * pushOut * 0.55;
        if (c.ramCooldown <= 0 && c.speed > 4.5) {
          c.ramCooldown = 1.25;
          const dmg = level >= 3 ? (player.inVehicle ? 6 : 14) : 4;
          this.opts.callbacks.onPlayerDamaged?.(dmg, 'ram', pnx, pnz);
          c.speed *= 0.45;
        }
      }

      // Terrain alignment & lightbar strobe
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      const yf = this.opts.groundAt(c.x + fx * 1.3, c.z + fz * 1.3, c.y + 1);
      const yb = this.opts.groundAt(c.x - fx * 1.3, c.z - fz * 1.3, c.y + 1);
      c.y += ((yf + yb) * 0.5 - c.y) * (1 - Math.exp(-13 * dt));
      c.pitch += (-Math.atan2(yf - yb, 2.6) - c.pitch) * (1 - Math.exp(-11 * dt));
      c.roll += (-c.steer * Math.min(0.14, c.speed * 0.01) - c.roll) * (1 - Math.exp(-9 * dt));
      c.mesh.visible = d2p < 185;
      c.mesh.position.set(c.x, c.y, c.z);
      if (c.mesh.rotation.order !== 'YXZ') c.mesh.rotation.order = 'YXZ';
      c.mesh.rotation.set(c.pitch, c.yaw, c.roll);

      for (let w = 0; w < c.wheels.length; w++) {
        c.wheels[w].rotation.x += (c.speed * dt) / c.wr;
        if (w < 2) c.wheels[w].rotation.y = c.steer * 0.45;
      }

      if (c.barRed && c.barBlue) {
        const strobe = Math.floor(time * (level >= 3 ? 11 : 7)) % 2 === 0;
        (c.barRed.material as THREE.MeshStandardMaterial).emissiveIntensity = strobe ? 3.5 : 0.25;
        (c.barBlue.material as THREE.MeshStandardMaterial).emissiveIntensity = strobe ? 0.25 : 3.5;
      }
    }

    // 2. Reconcile active foot officer pool
    for (let i = 0; i < this.officers.length; i++) {
      const o = this.officers[i];
      const shouldBeActive = i < desiredOfficers;
      if (!shouldBeActive) {
        if (o.active) {
          o.active = false;
          o.rig.g.visible = false;
        }
        continue;
      }
      if (!o.active) {
        this.activateOfficer(o, player);
      }
      activeCount++;

      if (o.knocked) {
        o.knockedTimer -= dt;
        o.knockedMix = Math.min(1, o.knockedMix + dt * 7);
        o.vy -= 18 * dt;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.z += o.vz * dt;
        o.vx *= Math.exp(-3.5 * dt);
        o.vz *= Math.exp(-3.5 * dt);
        const floor = this.opts.groundAt(o.x, o.z, o.y + 0.5);
        if (o.y <= floor) {
          o.y = floor;
          o.vy = 0;
        }
        o.rig.g.position.set(o.x, o.y, o.z);
        o.rig.pose(o.walkPhase, 0, 0, o.knockedMix, time);
        if (o.knockedTimer <= 0) {
          this.activateOfficer(o, player);
        }
        continue;
      }

      const dx = player.x - o.x;
      const dz = player.z - o.z;
      let dist = Math.hypot(dx, dz);
      if (dist > 140) {
        this.activateOfficer(o, player);
        dist = Math.hypot(player.x - o.x, player.z - o.z);
      }

      // Knocked down if rammed hard by player's vehicle
      if (player.inVehicle && dist < 2.2 && Math.abs(player.speed) > 5.0) {
        const nx = dist > 0.05 ? -dx / dist : 1;
        const nz = dist > 0.05 ? -dz / dist : 0;
        o.knocked = true;
        o.knockedTimer = 5.5;
        o.hp = 0;
        o.vx = nx * (Math.abs(player.speed) * 0.5 + 3.5);
        o.vy = 4.2;
        o.vz = nz * (Math.abs(player.speed) * 0.5 + 3.5);
        this.opts.callbacks.onUnitDestroyed?.('officer', o.x, o.z);
        continue;
      }

      nearestDist = Math.min(nearestDist, dist);
      o.aware = dist <= POLICE_CONFIG.awarenessSightRadius;
      if (o.aware) anyAware = true;
      if (dist <= POLICE_CONFIG.chaseAwarenessRadius) anyChase = true;

      const stopRange = level >= POLICE_CONFIG.officerFireMinStar ? 14 : 4.2;
      const maxSpd = POLICE_CONFIG.officerSpeedByStar[level] || 4.0;
      const targetYaw = Math.atan2(dx, dz);
      o.yaw = wrapAngle(o.yaw + wrapAngle(targetYaw - o.yaw) * (1 - Math.exp(-9 * dt)));

      let moving = 0;
      if (dist > stopRange) {
        moving = 1;
        const nx = o.x + Math.sin(o.yaw) * maxSpd * dt;
        const nz = o.z + Math.cos(o.yaw) * maxSpd * dt;
        if (this.opts.resolveWorldCollision(nx, nz, 0.45)) {
          o.x = this.opts.pushOutBuf[0];
          o.z = this.opts.pushOutBuf[1];
        } else {
          o.x = nx;
          o.z = nz;
        }
        o.walkPhase += dt * maxSpd * 2.5;
      }

      // Officer gunfire at Wanted 3..5★
      const aiming = level >= POLICE_CONFIG.officerFireMinStar && dist < 44 ? 1 : 0;
      if (aiming && o.aware) {
        o.fireCooldown -= dt;
        if (o.fireCooldown <= 0) {
          o.fireCooldown = (POLICE_CONFIG.officerFireIntervalByStar[level] || 1.2) * (0.85 + Math.random() * 0.4);
          const ox = o.x + Math.sin(o.yaw) * 0.35;
          const oy = o.y + 1.42;
          const oz = o.z + Math.cos(o.yaw) * 0.35;
          const spread = (Math.random() - 0.5) * 1.4;
          const tx = player.x + spread;
          const ty = player.y + 1.15;
          const tz = player.z + (Math.random() - 0.5) * 1.4;
          this.opts.callbacks.onPoliceShotFx?.(ox, oy, oz, tx, ty, tz);
          // Probabilistic hit scaled by distance so player can dodge by moving/taking cover
          const hitProb = Math.max(0.15, 0.72 - dist / 55);
          if (Math.random() < hitProb) {
            const dmg = POLICE_CONFIG.officerDamageByStar[level] || 6;
            const dLen = Math.max(1, dist);
            this.opts.callbacks.onPlayerDamaged?.(dmg, 'gunfire', dx / dLen, dz / dLen);
          }
        }
      }

      const gy = this.opts.groundAt(o.x, o.z, o.y + 0.6);
      o.y += (gy - o.y) * (1 - Math.exp(-15 * dt));
      o.rig.g.visible = dist < 130;
      if (o.rig.g.visible) {
        o.rig.g.position.set(o.x, o.y, o.z);
        o.rig.g.rotation.y = o.yaw;
        o.rig.pose(o.walkPhase, moving * (level >= 2 ? 1 : 0.45), aiming, 0, time);
      }
    }

    this.nearestDist = nearestDist;
    return {
      anyPoliceAware: anyAware,
      anyPoliceInChaseRadius: anyChase,
      nearestPoliceDist: nearestDist,
      activePoliceCount: activeCount,
    };
  }

  getNearestDist(): number {
    return this.nearestDist;
  }

  getMarkers(): PoliceMarker[] {
    this.markersBuf.length = 0;
    for (const c of this.cruisers) {
      if (c.active && !c.wrecked) {
        this.markersBuf.push({ x: c.x, z: c.z, kind: 'car', aware: c.aware });
      }
    }
    for (const o of this.officers) {
      if (o.active && !o.knocked) {
        this.markersBuf.push({ x: o.x, z: o.z, kind: 'officer', aware: o.aware });
      }
    }
    return this.markersBuf;
  }

  dispose(): void {
    this.officerFactory.dispose();
  }
}
