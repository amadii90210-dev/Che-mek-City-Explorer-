import * as THREE from 'three';
import { distToSeg, hashNoise, subdivideLine } from './chelmekData';
import { createChelmekCar, createCitizenFactory, type CarStyle, type CitizenFactory, type CitizenRig } from './chelmekModels';
import {
  AUTOMOTIVE_PAINT_PALETTE,
  getVehicleSlotSpec,
  getVehicleSlotsByRoles,
  type VehicleModelId,
} from './chelmekVehicleAssets';
import { ChelmekTerrain, Surf } from './chelmekTerrain';
import type { EntityTextureSet } from './chelmekTextures';
import type { EnvironmentEffectsSystem } from './chelmekVegetation';
import type { RoadNetwork } from './chelmekWorldMeshes';

interface WalkNode {
  x: number;
  z: number;
  edges: number[];
}

interface WalkEdge {
  a: number;
  b: number;
  len: number;
}

type CitizenState = 'patrol' | 'panic' | 'knocked';

interface SimCitizen {
  rig: CitizenRig;
  seed: number;
  state: CitizenState;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  walkPhase: number;
  edgeIdx: number;
  edgeDir: 1 | -1;
  edgeT: number;
  prevNodeIdx: number;
  avoidOffset: number;
  walkMix: number;
  panicTimer: number;
  panicTurnRate: number;
  panicFlipTimer: number;
  panicMix: number;
  knockedTimer: number;
  knockedMix: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
}

interface DriveNode {
  x: number;
  z: number;
  edges: number[];
}

interface DriveEdge {
  from: number;
  to: number;
  len: number;
  dirX: number;
  dirZ: number;
  rightX: number;
  rightZ: number;
  laneOff: number;
  speedLimit: number;
}

type TrafficState = 'drive' | 'wrecked';

interface SimTrafficCar {
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  wr: number;
  state: TrafficState;
  edgeIdx: number;
  edgeT: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  steer: number;
  avoidBias: number;
  stuckTimer: number;
  panicTimer: number;
  wreckTimer: number;
  smokeTimer: number;
  vx: number;
  vy: number;
  vz: number;
  roll: number;
  pitch: number;
  angVel: number;
  hp: number;
}

export interface PlayerObstacle {
  x: number;
  z: number;
  radius: number;
  speed: number;
  inVehicle: boolean;
}

export interface RayHitResult {
  kind: 'citizen' | 'traffic';
  index: number;
  distance: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export const CITY_AI_CONFIG = {
  densityMultiplier: 2.6,
  desktopCitizens: 74,
  mobileCitizens: 46,
  softwareGlCitizens: 28,
  desktopTraffic: 11,
  mobileTraffic: 8,
  softwareGlTraffic: 5,
  spawnRadiusMin: 36,
  spawnRadiusMax: 126,
  despawnRadius: 155,
  cullDistDesktop: 132,
  cullDistMobile: 102,
  poseDistDesktop: 108,
  poseDistMobile: 78,
};

export type CityCrimeEvent =
  | 'hit_pedestrian'
  | 'kill_pedestrian'
  | 'ram_vehicle'
  | 'damage_vehicle'
  | 'wreck_vehicle';

export interface CityAiOptions {
  citizenCount: number;
  trafficCount: number;
  isMobile: boolean;
  isSoftwareGl: boolean;
  net: RoadNetwork;
  terrain: ChelmekTerrain;
  textures: EntityTextureSet;
  envFx: EnvironmentEffectsSystem;
  groundAt: (x: number, z: number, curY: number) => number;
  resolveWorldCollision: (x: number, z: number, r: number) => boolean;
  pushOutBuf: [number, number];
  onCrimeEvent?: (type: CityCrimeEvent, x: number, z: number) => void;
}

const DISTRICT_HUBS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 520],        // Centrum Chełmka
  [-165, -42, 320],   // Kolonia Bata
  [375, -195, 340],   // Park Rodzinny & MOKSiR
  [685, 28, 320],     // Nowopole
  [-18, -955, 260],   // Stawy
  [-1042, 56, 260],   // Wzgórze Skała
  [-1480, 2260, 360], // Gorzów
  [-290, 3780, 360],  // Bobrek
];

function inPopulatedHub(x: number, z: number): boolean {
  for (let i = 0; i < DISTRICT_HUBS.length; i++) {
    const [hx, hz, hr] = DISTRICT_HUBS[i];
    const dx = x - hx;
    const dz = z - hz;
    if (dx * dx + dz * dz <= hr * hr) return true;
  }
  return false;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class ChelmekCityAi {
  readonly group = new THREE.Group();
  private citizenFactory: CitizenFactory;
  private citizens: SimCitizen[] = [];
  private traffic: SimTrafficCar[] = [];

  private walkNodes: WalkNode[] = [];
  private walkEdges: WalkEdge[] = [];
  private spawnWalkEdges: number[] = [];
  private walkBuckets = new Map<number, number[]>();

  private driveNodes: DriveNode[] = [];
  private driveEdges: DriveEdge[] = [];
  private spawnDriveEdges: number[] = [];

  private opts: CityAiOptions;

  constructor(opts: CityAiOptions) {
    this.opts = opts;
    const maxExtra = opts.isSoftwareGl ? 0 : opts.isMobile ? 2 : 5;
    this.citizenFactory = createCitizenFactory(opts.textures, false, maxExtra);
    this.buildWalkGraph();
    this.buildDriveGraph();
    this.spawnCitizens(opts.citizenCount);
    this.spawnTraffic(opts.trafficCount);
  }

  private isPointOnDrivingLane(x: number, z: number, margin = 0.42): boolean {
    const { net } = this.opts;
    let hit = false;
    const s = net.drive.s;
    net.drive.near(x, z, 8, (segIdx) => {
      if (hit) return;
      const off = segIdx * 5;
      const rid = Math.floor(s[off + 4] / 4096);
      const road = net.roads[rid];
      if (!road || road.k === 'track') return;
      if (distToSeg(x, z, s[off], s[off + 1], s[off + 2], s[off + 3]) < road.half + margin) {
        hit = true;
      }
    });
    return hit;
  }

  private buildWalkGraph(): void {
    const { net, terrain } = this.opts;
    const cell = 2.6;
    const nodeHash = new Map<number, number>();
    const edgeSet = new Set<string>();

    const onDrivingLane = (x: number, z: number): boolean => this.isPointOnDrivingLane(x, z, 0.42);

    const getOrCreateNode = (x: number, z: number): number => {
      const gx = Math.round(x / cell);
      const gz = Math.round(z / cell);
      const key = (gx + 4096) * 8192 + (gz + 4096);
      const existing = nodeHash.get(key);
      if (existing !== undefined) return existing;
      const idx = this.walkNodes.length;
      this.walkNodes.push({ x, z, edges: [] });
      nodeHash.set(key, idx);
      return idx;
    };

    const tryLinkNodes = (aIdx: number, bIdx: number, minLen: number, maxLen: number, checkLane: boolean): boolean => {
      if (aIdx === bIdx) return false;
      const lo = aIdx < bIdx ? aIdx : bIdx;
      const hi = aIdx < bIdx ? bIdx : aIdx;
      const eKey = `${lo}_${hi}`;
      if (edgeSet.has(eKey)) return false;

      const na = this.walkNodes[aIdx];
      const nb = this.walkNodes[bIdx];
      const len = Math.hypot(nb.x - na.x, nb.z - na.z);
      if (len < minLen || len > maxLen) return false;

      const mx = (na.x + nb.x) * 0.5;
      const mz = (na.z + nb.z) * 0.5;
      const mSurf = terrain.surf(mx, mz);
      if (mSurf === Surf.WATER || mSurf === Surf.BUILDING) return false;
      if (checkLane) {
        if (
          onDrivingLane(mx, mz) ||
          this.isPointOnDrivingLane(na.x + (nb.x - na.x) * 0.25, na.z + (nb.z - na.z) * 0.25, 0.3) ||
          this.isPointOnDrivingLane(na.x + (nb.x - na.x) * 0.75, na.z + (nb.z - na.z) * 0.75, 0.3)
        ) {
          return false;
        }
      }

      const eIdx = this.walkEdges.length;
      this.walkEdges.push({ a: aIdx, b: bIdx, len });
      na.edges.push(eIdx);
      nb.edges.push(eIdx);
      edgeSet.add(eKey);
      return true;
    };

    const addWalkChain = (rawPts: number[], checkLane: boolean) => {
      if (rawPts.length < 4) return;
      const pts = subdivideLine(rawPts, 12);
      const count = pts.length / 2;
      let prevNode = -1;
      for (let i = 0; i < count; i++) {
        const x = pts[i * 2];
        const z = pts[i * 2 + 1];
        const surf = terrain.surf(x, z);
        if (surf === Surf.WATER || surf === Surf.BUILDING) {
          prevNode = -1;
          continue;
        }
        if (checkLane && onDrivingLane(x, z)) {
          prevNode = -1;
          continue;
        }
        const nIdx = getOrCreateNode(x, z);
        if (prevNode >= 0 && prevNode !== nIdx) {
          tryLinkNodes(prevNode, nIdx, 1.0, 26, checkLane);
        }
        prevNode = nIdx;
      }
    };

    for (const r of net.roads) {
      if (r.bridge) continue;
      if (!r.drive) {
        if (
          r.k === 'pedestrian' ||
          r.k === 'footway' ||
          r.k === 'path' ||
          r.k === 'bridleway' ||
          r.k === 'cycleway' ||
          r.k === 'steps' ||
          r.k === 'platform'
        ) {
          addWalkChain(r.p, false);
        }
      } else if (r.k === 'track') {
        addWalkChain(r.p, true);
      } else if (
        r.k === 'trunk' ||
        r.k === 'primary' ||
        r.k === 'secondary' ||
        r.k === 'tertiary' ||
        r.k === 'residential' ||
        r.k === 'living_street' ||
        r.k === 'unclassified' ||
        (r.k === 'service' && r.sv !== 'driveway')
      ) {
        const sub = subdivideLine(r.p, 12);
        const n = sub.length / 2;
        if (n < 2) continue;
        const off = r.half + 1.05;
        for (const side of [-1, 1]) {
          const swPts: number[] = [];
          for (let i = 0; i < n; i++) {
            const x = sub[i * 2];
            const z = sub[i * 2 + 1];
            const ax = i > 0 ? sub[i * 2 - 2] : x;
            const az = i > 0 ? sub[i * 2 - 1] : z;
            const bx = i < n - 1 ? sub[i * 2 + 2] : x;
            const bz = i < n - 1 ? sub[i * 2 + 3] : z;
            let dx = bx - ax;
            let dz = bz - az;
            const dlen = Math.hypot(dx, dz) || 1;
            dx /= dlen;
            dz /= dlen;
            const sx = x - dz * off * side;
            const sz = z + dx * off * side;
            const surf = terrain.surf(sx, sz);
            if (surf !== Surf.BUILDING && surf !== Surf.WATER && !onDrivingLane(sx, sz)) {
              swPts.push(sx, sz);
            } else if (swPts.length >= 4) {
              addWalkChain(swPts, true);
              swPts.length = 0;
            } else {
              swPts.length = 0;
            }
          }
          if (swPts.length >= 4) addWalkChain(swPts, true);
        }
      }
    }

    // Stitch nearby disconnected sidewalk & footpath nodes at intersections/corners without crossing driving lanes
    const stitchCell = 6.5;
    const stitchGrid = new Map<number, number[]>();
    for (let i = 0; i < this.walkNodes.length; i++) {
      const wn = this.walkNodes[i];
      if (wn.edges.length === 0) continue;
      const gx = Math.floor(wn.x / stitchCell) + 2048;
      const gz = Math.floor(wn.z / stitchCell) + 2048;
      const key = gx * 4096 + gz;
      let list = stitchGrid.get(key);
      if (!list) {
        list = [];
        stitchGrid.set(key, list);
      }
      list.push(i);
    }
    for (let i = 0; i < this.walkNodes.length; i++) {
      const wn = this.walkNodes[i];
      if (wn.edges.length === 0 || wn.edges.length >= 4) continue;
      const gx = Math.floor(wn.x / stitchCell) + 2048;
      const gz = Math.floor(wn.z / stitchCell) + 2048;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = stitchGrid.get((gx + ox) * 4096 + (gz + oz));
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            if (this.walkNodes[j].edges.length >= 4) continue;
            tryLinkNodes(i, j, 1.0, 6.2, true);
          }
        }
      }
    }

    // Filter out isolated short dead-end stubs so pedestrians always spawn on continuous walkable networks
    const compId = new Int32Array(this.walkNodes.length).fill(-1);
    const compEdgeCount: number[] = [];
    const compTotalLen: number[] = [];
    const bfsQueue: number[] = [];
    let nextComp = 0;

    for (let i = 0; i < this.walkNodes.length; i++) {
      if (compId[i] >= 0 || this.walkNodes[i].edges.length === 0) continue;
      const cid = nextComp++;
      compId[i] = cid;
      let edgeCnt = 0;
      let lenSum = 0;
      let qHead = 0;
      bfsQueue.length = 0;
      bfsQueue.push(i);
      const seenEdges = new Set<number>();
      while (qHead < bfsQueue.length) {
        const cur = bfsQueue[qHead++];
        const node = this.walkNodes[cur];
        for (const eIdx of node.edges) {
          if (!seenEdges.has(eIdx)) {
            seenEdges.add(eIdx);
            edgeCnt++;
            lenSum += this.walkEdges[eIdx].len;
          }
          const e = this.walkEdges[eIdx];
          const other = e.a === cur ? e.b : e.a;
          if (compId[other] < 0) {
            compId[other] = cid;
            bfsQueue.push(other);
          }
        }
      }
      compEdgeCount.push(edgeCnt);
      compTotalLen.push(lenSum);
    }

    for (let eIdx = 0; eIdx < this.walkEdges.length; eIdx++) {
      const e = this.walkEdges[eIdx];
      const cid = compId[e.a];
      if (cid < 0) continue;
      if (compEdgeCount[cid] < 3 || compTotalLen[cid] < 30) continue;
      const na = this.walkNodes[e.a];
      const nb = this.walkNodes[e.b];
      const mx = (na.x + nb.x) * 0.5;
      const mz = (na.z + nb.z) * 0.5;
      const bx = Math.floor(mx / 128) + 2048;
      const bz = Math.floor(mz / 128) + 2048;
      const bKey = bx * 4096 + bz;
      let bucket = this.walkBuckets.get(bKey);
      if (!bucket) {
        bucket = [];
        this.walkBuckets.set(bKey, bucket);
      }
      bucket.push(eIdx);
      if (inPopulatedHub(na.x, na.z)) {
        this.spawnWalkEdges.push(eIdx);
      }
    }

    if (this.spawnWalkEdges.length === 0) {
      for (let eIdx = 0; eIdx < this.walkEdges.length; eIdx++) {
        const cid = compId[this.walkEdges[eIdx].a];
        if (cid >= 0 && compEdgeCount[cid] >= 2) this.spawnWalkEdges.push(eIdx);
      }
    }
    if (this.spawnWalkEdges.length === 0) {
      for (let i = 0; i < this.walkEdges.length; i++) this.spawnWalkEdges.push(i);
    }
  }

  private buildDriveGraph(): void {
    const { net } = this.opts;
    const cell = 3.6;
    const nodeHash = new Map<number, number>();
    const getOrCreateNode = (x: number, z: number): number => {
      const gx = Math.round(x / cell);
      const gz = Math.round(z / cell);
      const key = (gx + 4096) * 8192 + (gz + 4096);
      const existing = nodeHash.get(key);
      if (existing !== undefined) return existing;
      const idx = this.driveNodes.length;
      this.driveNodes.push({ x, z, edges: [] });
      nodeHash.set(key, idx);
      return idx;
    };

    for (const r of net.roads) {
      if (!r.drive) continue;
      if (r.k === 'track' || r.k === 'service') continue;
      const n = r.p.length / 2;
      if (n < 2) continue;

      let prevNode = -1;
      for (let i = 0; i < n; i++) {
        const x = r.p[i * 2];
        const z = r.p[i * 2 + 1];
        const nIdx = getOrCreateNode(x, z);
        if (prevNode >= 0 && prevNode !== nIdx) {
          const na = this.driveNodes[prevNode];
          const nb = this.driveNodes[nIdx];
          const dx = nb.x - na.x;
          const dz = nb.z - na.z;
          const len = Math.hypot(dx, dz);
          if (len >= 1.2 && len <= 40) {
            const dirX = dx / len;
            const dirZ = dz / len;
            const laneOff = r.ow ? 0 : Math.min(1.85, Math.max(0.85, r.half * 0.45));
            const speedLimit = Math.min(14.5, Math.max(7.5, r.speed * 0.88));

            const fwdIdx = this.driveEdges.length;
            this.driveEdges.push({
              from: prevNode,
              to: nIdx,
              len,
              dirX,
              dirZ,
              rightX: -dirZ,
              rightZ: dirX,
              laneOff,
              speedLimit,
            });
            na.edges.push(fwdIdx);
            if (inPopulatedHub(na.x, na.z)) {
              this.spawnDriveEdges.push(fwdIdx);
            }

            if (!r.ow) {
              const revIdx = this.driveEdges.length;
              this.driveEdges.push({
                from: nIdx,
                to: prevNode,
                len,
                dirX: -dirX,
                dirZ: -dirZ,
                rightX: dirZ,
                rightZ: -dirX,
                laneOff,
                speedLimit,
              });
              nb.edges.push(revIdx);
              if (inPopulatedHub(nb.x, nb.z)) {
                this.spawnDriveEdges.push(revIdx);
              }
            }
          }
        }
        prevNode = nIdx;
      }
    }

    if (this.spawnDriveEdges.length === 0) {
      for (let i = 0; i < this.driveEdges.length; i++) this.spawnDriveEdges.push(i);
    }
  }

  private spawnCitizens(count: number): void {
    if (this.spawnWalkEdges.length === 0) return;
    const localPool: number[] = [];
    const cbx = Math.floor(0 / 128) + 2048;
    const cbz = Math.floor(0 / 128) + 2048;
    for (let ox = -2; ox <= 2; ox++) {
      for (let oz = -2; oz <= 2; oz++) {
        const list = this.walkBuckets.get((cbx + ox) * 4096 + (cbz + oz));
        if (list) {
          for (let k = 0; k < list.length; k++) localPool.push(list[k]);
        }
      }
    }
    const pool = localPool.length >= 24 ? localPool : this.spawnWalkEdges;
    for (let i = 0; i < count; i++) {
      const rig = this.citizenFactory.create(i + 1);
      const eIdx = pool[Math.floor(hashNoise(i, 31, 7) * pool.length)];
      const edge = this.walkEdges[eIdx];
      const na = this.walkNodes[edge.a];
      const nb = this.walkNodes[edge.b];
      const t = hashNoise(i, 41, 3);
      const x = na.x + (nb.x - na.x) * t;
      const z = na.z + (nb.z - na.z) * t;
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const yaw = Math.atan2((nb.x - na.x) * dir, (nb.z - na.z) * dir);
      const y = this.opts.groundAt(x, z, 1e9);

      rig.g.position.set(x, y, z);
      rig.g.rotation.y = yaw;
      this.group.add(rig.g);

      this.citizens.push({
        rig,
        seed: i + 1,
        state: 'patrol',
        x,
        y,
        z,
        yaw,
        speed: 1.3 + hashNoise(i, 19, 2) * 0.45,
        walkPhase: hashNoise(i, 11, 5) * Math.PI * 2,
        edgeIdx: eIdx,
        edgeDir: dir,
        edgeT: t,
        prevNodeIdx: dir === 1 ? edge.a : edge.b,
        avoidOffset: 0,
        walkMix: 1,
        panicTimer: 0,
        panicTurnRate: (i % 2 === 0 ? 1 : -1) * (1.8 + hashNoise(i, 61, 9) * 1.1),
        panicFlipTimer: 1.4,
        panicMix: 0,
        knockedTimer: 0,
        knockedMix: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        hp: 100,
      });
    }
  }

  private spawnTraffic(count: number): void {
    if (this.spawnDriveEdges.length === 0) return;
    const configuredTraffic = getVehicleSlotsByRoles(['civilian', 'sport', 'suv', 'van', 'starter']);
    const fallbackMix: ReadonlyArray<{ style: CarStyle; modelId?: VehicleModelId; color?: string }> = [
      { style: 'hatch' },
      { style: 'sport' },
      { style: 'suv' },
      { style: 'van' },
    ];
    const baseMix =
      configuredTraffic.length > 0
        ? configuredTraffic.map((s) => ({
            style: s.style as CarStyle,
            modelId: s.id as VehicleModelId,
            color: s.defaultColor,
          }))
        : [...fallbackMix];
    // Deterministic permutation so all 13 car models appear evenly with distinct paint hues
    const trafficMix = [...baseMix];
    for (let k = trafficMix.length - 1; k > 0; k--) {
      const swapIdx = Math.floor(hashNoise(k, 73, 19) * (k + 1));
      const tmp = trafficMix[k];
      trafficMix[k] = trafficMix[swapIdx];
      trafficMix[swapIdx] = tmp;
    }

    for (let i = 0; i < count; i++) {
      const slot = trafficMix[i % trafficMix.length];
      const palIdx = Math.floor(hashNoise(i, 47, 11) * AUTOMOTIVE_PAINT_PALETTE.length);
      const color = i % 4 === 0 && slot.color
        ? slot.color
        : AUTOMOTIVE_PAINT_PALETTE[(palIdx + i * 3) % AUTOMOTIVE_PAINT_PALETTE.length];
      const mesh = createChelmekCar(color, '#13171d', slot.style, false, this.opts.textures, this.opts.isSoftwareGl, slot.modelId);
      const eIdx = this.spawnDriveEdges[Math.floor(hashNoise(i, 97, 13) * this.spawnDriveEdges.length)];
      const edge = this.driveEdges[eIdx];
      const na = this.driveNodes[edge.from];
      const nb = this.driveNodes[edge.to];
      const t = 0.25 + hashNoise(i, 53, 8) * 0.5;
      const x = na.x + (nb.x - na.x) * t + edge.rightX * edge.laneOff;
      const z = na.z + (nb.z - na.z) * t + edge.rightZ * edge.laneOff;
      const yaw = Math.atan2(edge.dirX, edge.dirZ);
      const y = this.opts.groundAt(x, z, 1e9);

      mesh.position.set(x, y, z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = yaw;
      this.group.add(mesh);

      this.traffic.push({
        mesh,
        wheels: (mesh.userData.wheels as THREE.Object3D[]) || [],
        wr: (mesh.userData.wr as number) || 0.35,
        state: 'drive',
        edgeIdx: eIdx,
        edgeT: t,
        x,
        y,
        z,
        yaw,
        speed: edge.speedLimit * 0.75,
        maxSpeed: edge.speedLimit * (0.9 + hashNoise(i, 29, 4) * 0.2),
        steer: 0,
        avoidBias: 0,
        stuckTimer: 0,
        panicTimer: 0,
        wreckTimer: 0,
        smokeTimer: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        roll: 0,
        pitch: 0,
        angVel: 0,
        hp: 160,
      });
    }
  }

  private findNearestWalkEdge(x: number, z: number): number {
    let bestIdx = 0;
    let bestD = Infinity;
    const bx = Math.floor(x / 128) + 2048;
    const bz = Math.floor(z / 128) + 2048;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = this.walkBuckets.get((bx + ox) * 4096 + (bz + oz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          const e = this.walkEdges[i];
          const na = this.walkNodes[e.a];
          const d = Math.hypot(na.x - x, na.z - z);
          if (d < bestD) {
            bestD = d;
            bestIdx = i;
          }
        }
      }
    }
    if (bestD < Infinity) return bestIdx;
    for (let i = 0; i < this.walkEdges.length; i++) {
      const e = this.walkEdges[i];
      const na = this.walkNodes[e.a];
      const d = Math.hypot(na.x - x, na.z - z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private respawnCitizenNear(c: SimCitizen, px: number, pz: number): void {
    const edgePool = this.walkEdges.length > 0 ? this.walkEdges : null;
    if (!edgePool || this.spawnWalkEdges.length === 0) return;

    const minRSq = CITY_AI_CONFIG.spawnRadiusMin * CITY_AI_CONFIG.spawnRadiusMin;
    const maxRSq = CITY_AI_CONFIG.spawnRadiusMax * CITY_AI_CONFIG.spawnRadiusMax;
    const bx = Math.floor(px / 128) + 2048;
    const bz = Math.floor(pz / 128) + 2048;

    const ringEdges: number[] = [];
    const nearEdges: number[] = [];
    for (let ox = -2; ox <= 2; ox++) {
      for (let oz = -2; oz <= 2; oz++) {
        const list = this.walkBuckets.get((bx + ox) * 4096 + (bz + oz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const eIdx = list[k];
          const e = edgePool[eIdx];
          const na = this.walkNodes[e.a];
          const dx = na.x - px;
          const dz = na.z - pz;
          const dSq = dx * dx + dz * dz;
          if (dSq >= minRSq && dSq <= maxRSq) {
            ringEdges.push(eIdx);
          } else if (dSq <= maxRSq * 1.6) {
            nearEdges.push(eIdx);
          }
        }
      }
    }

    let chosenEdge = -1;
    if (ringEdges.length > 0) {
      chosenEdge = ringEdges[Math.floor(Math.random() * ringEdges.length)];
    } else if (nearEdges.length > 0) {
      chosenEdge = nearEdges[Math.floor(Math.random() * nearEdges.length)];
    } else {
      for (let tries = 0; tries < 24; tries++) {
        const eIdx = this.spawnWalkEdges[Math.floor(Math.random() * this.spawnWalkEdges.length)];
        const e = edgePool[eIdx];
        const na = this.walkNodes[e.a];
        const dSq = (na.x - px) ** 2 + (na.z - pz) ** 2;
        if (dSq <= maxRSq * 2.2 || tries === 23) {
          chosenEdge = eIdx;
          break;
        }
      }
    }

    if (chosenEdge < 0) return;
    const e = edgePool[chosenEdge];
    const na = this.walkNodes[e.a];
    const nb = this.walkNodes[e.b];
    c.edgeIdx = chosenEdge;
    c.edgeDir = Math.random() > 0.5 ? 1 : -1;
    c.prevNodeIdx = c.edgeDir === 1 ? e.a : e.b;
    c.avoidOffset = 0;
    c.walkMix = 1;
    c.edgeT = 0.2 + Math.random() * 0.6;
    c.x = na.x + (nb.x - na.x) * c.edgeT;
    c.z = na.z + (nb.z - na.z) * c.edgeT;
    c.y = this.opts.groundAt(c.x, c.z, 1e9);
    c.yaw = Math.atan2((nb.x - na.x) * c.edgeDir, (nb.z - na.z) * c.edgeDir);
    c.state = 'patrol';
    c.panicTimer = 0;
    c.panicMix = 0;
    c.knockedTimer = 0;
    c.knockedMix = 0;
    c.hp = 100;
    c.vx = c.vy = c.vz = 0;
  }

  private respawnCitizenFar(c: SimCitizen, px: number, pz: number): void {
    this.respawnCitizenNear(c, px, pz);
  }

  private respawnTrafficCarFar(car: SimTrafficCar, px: number, pz: number): void {
    if (this.spawnDriveEdges.length === 0) return;
    for (let tries = 0; tries < 12; tries++) {
      const eIdx = this.spawnDriveEdges[Math.floor(Math.random() * this.spawnDriveEdges.length)];
      const e = this.driveEdges[eIdx];
      const na = this.driveNodes[e.from];
      const nb = this.driveNodes[e.to];
      const x = (na.x + nb.x) * 0.5 + e.rightX * e.laneOff;
      const z = (na.z + nb.z) * 0.5 + e.rightZ * e.laneOff;
      if (Math.hypot(x - px, z - pz) < 95 && tries < 11) continue;
      car.state = 'drive';
      car.edgeIdx = eIdx;
      car.edgeT = 0.5;
      car.x = x;
      car.z = z;
      car.y = this.opts.groundAt(x, z, 1e9);
      car.yaw = Math.atan2(e.dirX, e.dirZ);
      car.speed = e.speedLimit * 0.65;
      car.avoidBias = 0;
      car.stuckTimer = 0;
      car.panicTimer = 0;
      car.wreckTimer = 0;
      car.roll = 0;
      car.pitch = 0;
      car.angVel = 0;
      car.vx = car.vy = car.vz = 0;
      car.hp = 160;
      return;
    }
  }

  notifyNoise(x: number, z: number, radius: number, isExplosion: boolean): void {
    const rSq = radius * radius;
    for (const c of this.citizens) {
      if (c.state === 'knocked') continue;
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz <= rSq) {
        this.triggerCitizenPanic(c, x, z, isExplosion ? 11 : 8);
      }
    }
    for (const car of this.traffic) {
      if (car.state === 'wrecked') continue;
      const dx = car.x - x;
      const dz = car.z - z;
      if (dx * dx + dz * dz <= rSq) {
        car.panicTimer = Math.max(car.panicTimer, isExplosion ? 6.5 : 4.2);
      }
    }
  }

  private triggerCitizenPanic(c: SimCitizen, threatX: number, threatZ: number, duration: number): void {
    if (c.state === 'knocked') return;
    if (c.state !== 'panic') {
      const awayYaw = Math.atan2(c.x - threatX, c.z - threatZ);
      c.yaw = awayYaw + (Math.random() - 0.5) * 0.65;
      c.panicTurnRate = (Math.random() > 0.5 ? 1 : -1) * (1.75 + Math.random() * 1.25);
      c.panicFlipTimer = 1.1 + Math.random() * 1.2;
    }
    c.state = 'panic';
    c.panicTimer = Math.max(c.panicTimer, duration);
  }

  applyExplosion(x: number, y: number, z: number, playerX: number, playerZ: number): void {
    this.notifyNoise(x, z, 65, true);

    const citizenBlastR = 14;
    let blastedCitizens = 0;
    for (const c of this.citizens) {
      const dx = c.x - x;
      const dz = c.z - z;
      const d = Math.hypot(dx, dyDiff(c.y, y), dz);
      if (d < citizenBlastR) {
        const power = (1 - d / citizenBlastR) * 14 + 4;
        const nx = d > 0.1 ? dx / Math.max(0.5, Math.hypot(dx, dz)) : 1;
        const nz = d > 0.1 ? dz / Math.max(0.5, Math.hypot(dx, dz)) : 0;
        c.state = 'knocked';
        c.knockedTimer = 6.5;
        c.hp = 0;
        c.vx = nx * power;
        c.vy = 5.5 + (1 - d / citizenBlastR) * 6;
        c.vz = nz * power;
        blastedCitizens++;
      }
    }
    if (blastedCitizens > 0) {
      this.opts.onCrimeEvent?.('kill_pedestrian', x, z);
    }

    const carBlastR = 15;
    let blastedCars = 0;
    for (const car of this.traffic) {
      const dx = car.x - x;
      const dz = car.z - z;
      const d = Math.hypot(dx, car.y - y, dz);
      if (d < carBlastR) {
        const horiz = Math.max(0.5, Math.hypot(dx, dz));
        const falloff = 1 - d / carBlastR;
        const impulse = 7 + falloff * 13;
        car.state = 'wrecked';
        car.wreckTimer = 18;
        car.hp = 0;
        car.speed = 0;
        car.vx += (dx / horiz) * impulse;
        car.vy = Math.max(car.vy, 3.8 + falloff * 5.8);
        car.vz += (dz / horiz) * impulse;
        car.angVel = (Math.random() > 0.5 ? 1 : -1) * (1.8 + falloff * 2.8);
        car.roll = (Math.random() - 0.5) * 0.4;
        blastedCars++;
      } else if (d < 36) {
        car.panicTimer = 6;
      }
    }
    if (blastedCars > 0) {
      this.opts.onCrimeEvent?.('wreck_vehicle', x, z);
    }

    // Also keep respawn safety reference
    void playerX;
    void playerZ;
  }

  raycastEntities(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): RayHitResult | null {
    let best: RayHitResult | null = null;
    let bestDist = maxDist;

    // 1. Ray-vs-capsule/sphere test for citizens
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      if (c.state === 'knocked') continue;
      const cx = c.x;
      const cy = c.y + 0.95;
      const cz = c.z;
      const toX = cx - ox;
      const toY = cy - oy;
      const toZ = cz - oz;
      const proj = toX * dx + toY * dy + toZ * dz;
      if (proj < 0.5 || proj > bestDist) continue;
      const hx = ox + dx * proj;
      const hy = oy + dy * proj;
      const hz = oz + dz * proj;
      const horizD = Math.hypot(hx - cx, hz - cz);
      const vertD = Math.abs(hy - cy);
      if (horizD <= 0.42 && vertD <= 0.92) {
        bestDist = proj;
        best = { kind: 'citizen', index: i, distance: proj, hitX: hx, hitY: hy, hitZ: hz };
      }
    }

    // 2. Ray-vs-sphere/OBB proxy for AI traffic cars
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      const cx = car.x;
      const cy = car.y + 0.82;
      const cz = car.z;
      const toX = cx - ox;
      const toY = cy - oy;
      const toZ = cz - oz;
      const proj = toX * dx + toY * dy + toZ * dz;
      if (proj < 0.5 || proj > bestDist) continue;
      const hx = ox + dx * proj;
      const hy = oy + dy * proj;
      const hz = oz + dz * proj;
      const relX = hx - cx;
      const relZ = hz - cz;
      const cosY = Math.cos(car.yaw);
      const sinY = Math.sin(car.yaw);
      const localZ = relX * sinY + relZ * cosY;
      const localX = relX * cosY - relZ * sinY;
      if (Math.abs(localX) <= 0.98 && Math.abs(localZ) <= 2.2 && Math.abs(hy - cy) <= 0.85) {
        bestDist = proj;
        best = { kind: 'traffic', index: i, distance: proj, hitX: hx, hitY: hy, hitZ: hz };
      }
    }

    return best;
  }

  checkPointCollision(x: number, y: number, z: number): boolean {
    for (const c of this.citizens) {
      if (c.state === 'knocked') continue;
      if (Math.hypot(x - c.x, z - c.z) < 0.65 && y >= c.y && y <= c.y + 1.85) return true;
    }
    for (const car of this.traffic) {
      if (Math.hypot(x - car.x, z - car.z) < 1.9 && y >= car.y - 0.2 && y <= car.y + 1.8) return true;
    }
    return false;
  }

  applyBulletHit(hit: RayHitResult, dirX: number, dirZ: number, damage: number): void {
    if (hit.kind === 'citizen') {
      const c = this.citizens[hit.index];
      if (!c) return;
      c.hp -= damage;
      if (c.hp <= 0) {
        c.state = 'knocked';
        c.knockedTimer = 6.0;
        c.vx = dirX * 5.2;
        c.vy = 2.6;
        c.vz = dirZ * 5.2;
        this.opts.onCrimeEvent?.('kill_pedestrian', c.x, c.z);
      } else {
        this.triggerCitizenPanic(c, hit.hitX - dirX * 4, hit.hitZ - dirZ * 4, 10);
        this.opts.onCrimeEvent?.('hit_pedestrian', c.x, c.z);
      }
    } else {
      const car = this.traffic[hit.index];
      if (!car) return;
      car.hp -= damage;
      car.panicTimer = 6.0;
      this.opts.envFx.emitSmoke(hit.hitX, hit.hitY + 0.1, hit.hitZ, 1.2);
      if (car.hp <= 0 && car.state !== 'wrecked') {
        car.state = 'wrecked';
        car.wreckTimer = 16;
        car.speed = 0;
        car.vy = 1.6;
        car.vx = dirX * 3.2;
        car.vz = dirZ * 3.2;
        this.opts.onCrimeEvent?.('wreck_vehicle', car.x, car.z);
      } else {
        this.opts.onCrimeEvent?.('damage_vehicle', car.x, car.z);
      }
    }
  }

  getCitizenCount(): number {
    return this.citizens.length;
  }

  getActiveCitizenCountNear(px: number, pz: number, radius: number): number {
    const rSq = radius * radius;
    let n = 0;
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      const dx = c.x - px;
      const dz = c.z - pz;
      if (dx * dx + dz * dz <= rSq) n++;
    }
    return n;
  }

  getWalkDiagnostics(): {
    walkNodes: number;
    walkEdges: number;
    spawnWalkEdges: number;
    citizens: Array<{
      seed: number;
      x: number;
      y: number;
      z: number;
      yaw: number;
      state: CitizenState;
      walkMix: number;
      panicMix: number;
      avoidOffset: number;
      visible: boolean;
    }>;
  } {
    return {
      walkNodes: this.walkNodes.length,
      walkEdges: this.walkEdges.length,
      spawnWalkEdges: this.spawnWalkEdges.length,
      citizens: this.citizens.map((c) => ({
        seed: c.seed,
        x: c.x,
        y: c.y,
        z: c.z,
        yaw: c.yaw,
        state: c.state,
        walkMix: c.walkMix,
        panicMix: c.panicMix,
        avoidOffset: c.avoidOffset,
        visible: c.rig.g.visible,
      })),
    };
  }

  findNearestTrafficCar(x: number, z: number, maxDist = 4.8): { car: SimTrafficCar; index: number; dist: number } | null {
    let best: { car: SimTrafficCar; index: number; dist: number } | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.traffic.length; i++) {
      const c = this.traffic[i];
      if (c.state === 'wrecked') continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = { car: c, index: i, dist: d };
      }
    }
    return best;
  }

  hijackTrafficCar(index: number, playerX: number, playerZ: number): {
    mesh: THREE.Group;
    name: string;
    maxSpeed: number;
    acc: number;
    wr: number;
    wb: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
  } | null {
    const car = this.traffic[index];
    if (!car) return null;

    // Remove mesh from CityAi group so it transfers cleanly to the main scene
    this.group.remove(car.mesh);

    const modelId = car.mesh.userData.modelId as string | undefined;
    const spec = getVehicleSlotSpec(modelId);
    const name = spec?.displayName || 'Skradzione auto miejskie';
    const maxSpeed = spec?.maxSpeed ?? 32;
    const acc = spec?.acc ?? 8.5;
    const wr = car.wr;
    const wb = (car.mesh.userData.wb as number) || 2.6;

    // Alert surrounding NPCs from door-force / engine rev noise (wantedSystem reports crime in engine)
    this.notifyNoise(car.x, car.z, 32, false);

    const info = {
      mesh: car.mesh,
      name,
      maxSpeed,
      acc,
      wr,
      wb,
      x: car.x,
      y: car.y,
      z: car.z,
      yaw: car.yaw,
      speed: car.speed,
    };

    // Remove from active AI traffic array
    this.traffic.splice(index, 1);
    return info;
  }

  step(dt: number, time: number, playerObs: PlayerObstacle, nightFactor = 0.25): void {
    this.stepCitizens(dt, time, playerObs);
    this.stepTraffic(dt, playerObs, nightFactor);
  }

  private stepCitizens(dt: number, time: number, playerObs: PlayerObstacle): void {
    const { terrain, groundAt, resolveWorldCollision, pushOutBuf, isMobile, isSoftwareGl } = this.opts;
    const cullDist = isMobile || isSoftwareGl ? CITY_AI_CONFIG.cullDistMobile : CITY_AI_CONFIG.cullDistDesktop;
    const cullDistSq = cullDist * cullDist;
    const poseDist = isMobile || isSoftwareGl ? CITY_AI_CONFIG.poseDistMobile : CITY_AI_CONFIG.poseDistDesktop;
    const poseDistSq = poseDist * poseDist;
    const despawnSq = CITY_AI_CONFIG.despawnRadius * CITY_AI_CONFIG.despawnRadius;
    const trafficCheckSq = 72 * 72;

    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      if (c.state === 'knocked') {
        c.knockedTimer -= dt;
        c.knockedMix = Math.min(1, c.knockedMix + dt * 7.5);
        c.vy -= 18 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        c.vx *= Math.exp(-3.5 * dt);
        c.vz *= Math.exp(-3.5 * dt);
        const floor = groundAt(c.x, c.z, c.y + 0.5);
        if (c.y <= floor) {
          c.y = floor;
          c.vy = 0;
          c.vx *= 0.85;
          c.vz *= 0.85;
        }
        c.rig.g.position.set(c.x, c.y, c.z);
        c.rig.g.rotation.y = c.yaw;
        c.rig.pose(c.walkPhase, 0, 0, c.knockedMix, time);

        if (c.knockedTimer <= 0) {
          if (c.hp <= 0) {
            this.respawnCitizenNear(c, playerObs.x, playerObs.z);
          } else {
            c.state = 'panic';
            c.knockedMix = 0;
            c.panicTimer = 7.5;
            c.edgeIdx = this.findNearestWalkEdge(c.x, c.z);
          }
        }
        continue;
      }

      // Check player proximity or fast vehicle collision
      const pdx = c.x - playerObs.x;
      const pdz = c.z - playerObs.z;
      const pDistSq = pdx * pdx + pdz * pdz;

      // Dynamic streaming: relocate distant citizens into the active neighborhood around player
      if (pDistSq > despawnSq) {
        this.respawnCitizenNear(c, playerObs.x, playerObs.z);
        c.rig.g.visible = false;
        continue;
      }

      c.rig.g.visible = pDistSq < cullDistSq;
      const nearCitizen = pDistSq < poseDistSq;
      if (pDistSq < 100) {
        const pDist = Math.sqrt(pDistSq);
        if (playerObs.inVehicle && pDist < 2.25 && Math.abs(playerObs.speed) > 4.2) {
          c.state = 'knocked';
          c.knockedTimer = 5.5;
          c.hp = 40;
          const nx = pDist > 0.05 ? pdx / pDist : 1;
          const nz = pDist > 0.05 ? pdz / pDist : 0;
          c.vx = nx * (Math.abs(playerObs.speed) * 0.55 + 3);
          c.vy = 3.8;
          c.vz = nz * (Math.abs(playerObs.speed) * 0.55 + 3);
          this.opts.onCrimeEvent?.('hit_pedestrian', c.x, c.z);
          continue;
        }
        if (playerObs.inVehicle && pDist < 6.4 && Math.abs(playerObs.speed) > 5.5) {
          this.triggerCitizenPanic(c, playerObs.x, playerObs.z, 6.5);
        }
      }

      // Check AI vehicle collision / near-miss panic ONLY for nearby citizens (huge CPU savings)
      if (pDistSq < trafficCheckSq) {
        for (let tIdx = 0; tIdx < this.traffic.length; tIdx++) {
          const car = this.traffic[tIdx];
          if (car.state === 'wrecked') continue;
          const cdx = c.x - car.x;
          const cdz = c.z - car.z;
          const cDistSq = cdx * cdx + cdz * cdz;
          if (cDistSq < 1.95 * 1.95 && Math.abs(car.speed) > 5.5) {
            const cDist = Math.sqrt(cDistSq);
            c.state = 'knocked';
            c.knockedTimer = 5.2;
            c.hp = 40;
            c.vx = (cdx / Math.max(0.1, cDist)) * 5.5;
            c.vy = 3.2;
            c.vz = (cdz / Math.max(0.1, cDist)) * 5.5;
            break;
          } else if (cDistSq < 2.65 * 2.65 && Math.abs(car.speed) > 7.5) {
            this.triggerCitizenPanic(c, car.x, car.z, 5.5);
          }
        }
        if (c.state === 'knocked') continue;
      }

      const prevX = c.x;
      const prevZ = c.z;

      if (c.state === 'panic') {
        c.panicTimer -= dt;
        c.panicMix = Math.min(1, c.panicMix + dt * 6);
        c.panicFlipTimer -= dt;
        if (c.panicFlipTimer <= 0) {
          c.panicFlipTimer = 0.85 + Math.random() * 1.15;
          if (Math.random() < 0.45) c.panicTurnRate = -c.panicTurnRate;
          else c.panicTurnRate = Math.sign(c.panicTurnRate) * (1.85 + Math.random() * 1.35);
        }
        c.yaw = wrapAngle(c.yaw + c.panicTurnRate * dt);
        const runSpd = 5.1;
        const nx = c.x + Math.sin(c.yaw) * runSpd * dt;
        const nz = c.z + Math.cos(c.yaw) * runSpd * dt;

        const hitWall = resolveWorldCollision(nx, nz, 0.42);
        const rx = pushOutBuf[0];
        const rz = pushOutBuf[1];
        if (hitWall || terrain.surf(rx, rz) === Surf.WATER) {
          c.yaw = wrapAngle(c.yaw + Math.PI * 0.72 + (Math.random() - 0.5) * 0.6);
        } else {
          c.x = rx;
          c.z = rz;
        }
        const gy = groundAt(c.x, c.z, c.y + 0.6);
        if (Math.abs(gy - c.y) < 1.6) {
          c.y += (gy - c.y) * (1 - Math.exp(-16 * dt));
        } else {
          c.y = gy;
        }

        const movedDist = Math.hypot(c.x - prevX, c.z - prevZ);
        const instSpeed = dt > 1e-4 ? movedDist / dt : runSpd;
        const targetMix = THREE.MathUtils.clamp(instSpeed / 1.8, 0, 1);
        c.walkMix += (targetMix - c.walkMix) * (1 - Math.exp(-12 * dt));
        c.walkPhase += dt * Math.min(runSpd * 2.5, instSpeed * 2.45);

        if (c.rig.g.visible) {
          c.rig.g.position.set(c.x, c.y, c.z);
          c.rig.g.rotation.y = c.yaw;
          if (nearCitizen) c.rig.pose(c.walkPhase, c.walkMix, c.panicMix, 0, time);
        }

        if (c.panicTimer <= 0) {
          c.state = 'patrol';
          c.edgeIdx = this.findNearestWalkEdge(c.x, c.z);
          c.edgeT = 0.5;
          const re = this.walkEdges[c.edgeIdx];
          if (re) c.prevNodeIdx = c.edgeDir === 1 ? re.a : re.b;
          c.avoidOffset = 0;
        }
      } else {
        c.panicMix = Math.max(0, c.panicMix - dt * 3.5);
        const edge = this.walkEdges[c.edgeIdx];
        if (edge) {
          // Gentle speed modulation when player walks directly in front of the citizen
          let speedScale = 1.0;
          let targetAvoid = 0;
          if (pDistSq < 12.25) {
            const na0 = this.walkNodes[edge.a];
            const nb0 = this.walkNodes[edge.b];
            const eLen0 = Math.max(0.5, edge.len);
            const dirX0 = ((nb0.x - na0.x) * c.edgeDir) / eLen0;
            const dirZ0 = ((nb0.z - na0.z) * c.edgeDir) / eLen0;
            const latX0 = -dirZ0;
            const latZ0 = dirX0;
            const toPlayerX = playerObs.x - c.x;
            const toPlayerZ = playerObs.z - c.z;
            const pDist = Math.sqrt(pDistSq);
            const avoidRadius = playerObs.inVehicle ? 2.8 : 1.75;
            if (pDist < avoidRadius + 1.15) {
              const playerLat = toPlayerX * latX0 + toPlayerZ * latZ0;
              const playerFwd = toPlayerX * dirX0 + toPlayerZ * dirZ0;
              const awaySign = playerLat >= 0 ? -1 : 1;
              const strength = THREE.MathUtils.clamp((avoidRadius + 1.15 - pDist) / 1.5, 0, 1);
              targetAvoid = awaySign * 0.78 * strength;
              if (playerFwd > 0.1 && playerFwd < 1.35 && Math.abs(playerLat) < 0.7) {
                speedScale = 0.72;
              }
            }
          }
          c.avoidOffset += (targetAvoid - c.avoidOffset) * (1 - Math.exp(-6.5 * dt));

          let remainingAdvance = c.speed * speedScale * dt;
          let hops = 0;
          while (remainingAdvance > 0 && hops < 4) {
            hops++;
            const curEdge = this.walkEdges[c.edgeIdx];
            if (!curEdge) break;
            const eLen = Math.max(0.5, curEdge.len);
            const distToEnd = c.edgeDir === 1 ? (1 - c.edgeT) * eLen : c.edgeT * eLen;
            if (remainingAdvance < distToEnd) {
              c.edgeT += (remainingAdvance / eLen) * c.edgeDir;
              remainingAdvance = 0;
            } else {
              remainingAdvance -= Math.max(0, distToEnd);
              const arrivedNodeIdx = c.edgeDir === 1 ? curEdge.b : curEdge.a;
              const departedNodeIdx = c.edgeDir === 1 ? curEdge.a : curEdge.b;
              const node = this.walkNodes[arrivedNodeIdx];
              const curDirX = ((this.walkNodes[arrivedNodeIdx].x - this.walkNodes[departedNodeIdx].x)) / eLen;
              const curDirZ = ((this.walkNodes[arrivedNodeIdx].z - this.walkNodes[departedNodeIdx].z)) / eLen;

              let nextEdgeIdx = c.edgeIdx;
              if (node.edges.length > 1) {
                // Prefer forward-continuing sidewalk/path edges instead of turning back
                const candidates: Array<{ idx: number; dot: number }> = [];
                for (const candIdx of node.edges) {
                  if (candIdx === c.edgeIdx) continue;
                  const ce = this.walkEdges[candIdx];
                  const otherIdx = ce.a === arrivedNodeIdx ? ce.b : ce.a;
                  const on = this.walkNodes[otherIdx];
                  const ndx = (on.x - node.x) / Math.max(0.5, ce.len);
                  const ndz = (on.z - node.z) / Math.max(0.5, ce.len);
                  candidates.push({ idx: candIdx, dot: curDirX * ndx + curDirZ * ndz });
                }
                const forwardCands = candidates.filter((cand) => cand.dot > -0.25);
                const pool = forwardCands.length > 0 ? forwardCands : candidates;
                if (pool.length > 0) {
                  nextEdgeIdx = pool[Math.floor(Math.random() * pool.length)].idx;
                }
              } else if (node.edges.length === 1) {
                nextEdgeIdx = node.edges[0];
              }

              const nextEdge = this.walkEdges[nextEdgeIdx];
              c.prevNodeIdx = arrivedNodeIdx;
              c.edgeIdx = nextEdgeIdx;
              if (nextEdge.a === arrivedNodeIdx) {
                c.edgeDir = 1;
                c.edgeT = 0;
              } else {
                c.edgeDir = -1;
                c.edgeT = 1;
              }
            }
          }

          const curE = this.walkEdges[c.edgeIdx];
          const pA = this.walkNodes[curE.a];
          const pB = this.walkNodes[curE.b];
          const eLen = Math.max(0.5, curE.len);
          const dirX = ((pB.x - pA.x) * c.edgeDir) / eLen;
          const dirZ = ((pB.z - pA.z) * c.edgeDir) / eLen;
          const latX = -dirZ;
          const latZ = dirX;

          const baseTx = pA.x + (pB.x - pA.x) * c.edgeT;
          const baseTz = pA.z + (pB.z - pA.z) * c.edgeT;
          let candTx = baseTx + latX * c.avoidOffset;
          let candTz = baseTz + latZ * c.avoidOffset;
          if (Math.abs(c.avoidOffset) > 0.02 && this.isPointOnDrivingLane(candTx, candTz, 0.28)) {
            candTx = baseTx;
            candTz = baseTz;
            c.avoidOffset *= 0.5;
          }

          const followK = 1 - Math.exp(-9 * dt);
          const nextX = c.x + (candTx - c.x) * followK;
          const nextZ = c.z + (candTz - c.z) * followK;

          const hitObs = resolveWorldCollision(nextX, nextZ, 0.34);
          if (hitObs) {
            c.avoidOffset *= 0.65;
            c.x = pushOutBuf[0];
            c.z = pushOutBuf[1];
          } else {
            c.x = nextX;
            c.z = nextZ;
          }

          const moveDx = c.x - prevX;
          const moveDz = c.z - prevZ;
          const movedDist = Math.hypot(moveDx, moveDz);
          const targetYaw =
            movedDist > 0.004
              ? Math.atan2(moveDx, moveDz)
              : Math.atan2((pB.x - pA.x) * c.edgeDir, (pB.z - pA.z) * c.edgeDir);
          c.yaw = wrapAngle(c.yaw + wrapAngle(targetYaw - c.yaw) * (1 - Math.exp(-8.5 * dt)));

          const gy = groundAt(c.x, c.z, c.y + 0.6);
          if (Math.abs(gy - c.y) < 1.6) {
            c.y += (gy - c.y) * (1 - Math.exp(-14 * dt));
          } else {
            c.y = gy;
          }

          const instSpeed = dt > 1e-4 ? movedDist / dt : c.speed;
          const targetMix = THREE.MathUtils.clamp(instSpeed / Math.max(0.5, c.speed * 0.6), 0, 1);
          c.walkMix += (targetMix - c.walkMix) * (1 - Math.exp(-10 * dt));
          c.walkPhase += dt * Math.min(c.speed * 2.5, instSpeed * 2.25);
        }

        if (c.rig.g.visible) {
          c.rig.g.position.set(c.x, c.y, c.z);
          c.rig.g.rotation.y = c.yaw;
          if (nearCitizen) c.rig.pose(c.walkPhase, c.walkMix, c.panicMix, 0, time);
        }
      }
    }
  }

  private stepTraffic(dt: number, playerObs: PlayerObstacle, nightFactor: number): void {
    const { groundAt, envFx, resolveWorldCollision, pushOutBuf } = this.opts;

    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];

      if (car.state === 'wrecked') {
        (car.mesh.userData.setLights as ((b: number, br: number) => void) | undefined)?.(0, 0);
        car.wreckTimer -= dt;
        car.vy -= 18 * dt;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        car.z += car.vz * dt;
        car.vx *= Math.exp(-2.8 * dt);
        car.vz *= Math.exp(-2.8 * dt);
        car.yaw = wrapAngle(car.yaw + car.angVel * dt);
        car.angVel *= Math.exp(-3.2 * dt);

        const floor = groundAt(car.x, car.z, car.y + 1);
        if (car.y <= floor) {
          car.y = floor;
          car.vy = Math.abs(car.vy) > 2.2 ? -car.vy * 0.28 : 0;
          car.vx *= 0.82;
          car.vz *= 0.82;
        }
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.set(car.pitch, car.yaw, car.roll);

        car.smokeTimer -= dt;
        if (car.smokeTimer <= 0) {
          car.smokeTimer = 0.14;
          envFx.emitSmoke(car.x, car.y + 0.85, car.z, 1.45);
        }

        if (car.wreckTimer <= 0) {
          this.respawnTrafficCarFar(car, playerObs.x, playerObs.z);
        }
        continue;
      }

      if (car.panicTimer > 0) car.panicTimer -= dt;
      const edge = this.driveEdges[car.edgeIdx];
      if (!edge) continue;

      // Forward obstacle scanning (other traffic cars, wrecks, player)
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      const rx = -fz;
      const rz = fx;
      let minAhead = 18;
      let blockedByStatic = false;
      let obstacleSide = 0;

      // Player obstacle check
      {
        const dx = playerObs.x - car.x;
        const dz = playerObs.z - car.z;
        const fwd = dx * fx + dz * fz;
        const lat = dx * rx + dz * rz;
        const latLim = playerObs.inVehicle ? 2.25 : 1.55;
        if (fwd > 0.4 && fwd < minAhead && Math.abs(lat) < latLim) {
          minAhead = fwd;
          blockedByStatic = Math.abs(playerObs.speed) < 1.2;
          obstacleSide = lat >= 0 ? 1 : -1;
        }
      }

      // Other AI cars (including wrecked roadblocks!)
      for (let j = 0; j < this.traffic.length; j++) {
        if (i === j) continue;
        const other = this.traffic[j];
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        if (Math.abs(dx) > 20 || Math.abs(dz) > 20) continue;
        const fwd = dx * fx + dz * fz;
        const lat = dx * rx + dz * rz;
        if (fwd > 0.5 && fwd < minAhead && Math.abs(lat) < 2.25) {
          minAhead = fwd;
          blockedByStatic = other.state === 'wrecked' || other.speed < 1.0;
          obstacleSide = lat >= 0 ? 1 : -1;
        }
      }

      // Crossing/panicking citizens directly in front (only check near traffic cars)
      const carDistSqToPlayer = (car.x - playerObs.x) ** 2 + (car.z - playerObs.z) ** 2;
      if (carDistSqToPlayer > 235 * 235) {
        this.respawnTrafficCarFar(car, playerObs.x, playerObs.z);
        continue;
      }
      if (carDistSqToPlayer < 95 * 95) {
        for (let cIdx = 0; cIdx < this.citizens.length; cIdx++) {
          const cit = this.citizens[cIdx];
          if (cit.state === 'knocked') continue;
          const dx = cit.x - car.x;
          const dz = cit.z - car.z;
          if (Math.abs(dx) > 13 || Math.abs(dz) > 13) continue;
          const fwd = dx * fx + dz * fz;
          const lat = dx * rx + dz * rz;
          if (fwd > 0.4 && fwd < minAhead && Math.abs(lat) < 1.45) {
            minAhead = fwd;
            blockedByStatic = false;
            obstacleSide = lat >= 0 ? 1 : -1;
          }
        }
      }

      // Target speed & lateral swerve around static roadblocks
      let targetSpeed = car.panicTimer > 0 ? car.maxSpeed * 1.35 : car.maxSpeed;
      let targetAvoid = 0;
      if (minAhead < 16) {
        if (minAhead < 5.2) {
          targetSpeed = 0;
        } else {
          targetSpeed = Math.min(targetSpeed, ((minAhead - 5.2) / 10.8) * car.maxSpeed);
        }
        if (blockedByStatic && minAhead < 13) {
          targetAvoid = (obstacleSide >= 0 ? -1 : 1) * 1.95;
          if (minAhead > 6.2) targetSpeed = Math.max(targetSpeed, 4.2);
        }
      }

      car.avoidBias += (targetAvoid - car.avoidBias) * (1 - Math.exp(-5 * dt));
      const accel = targetSpeed > car.speed ? 6.5 : 14.0;
      car.speed += (targetSpeed - car.speed) * (1 - Math.exp(-accel * 0.42 * dt));
      if (car.speed < 0.08 && targetSpeed === 0) car.speed = 0;

      // Handle prolonged deadlock (e.g. narrow street blocked by wrecked car)
      if (car.speed < 0.4 && minAhead < 7.5) {
        car.stuckTimer += dt;
        if (car.stuckTimer > 3.2) {
          car.stuckTimer = 0;
          const revCandidates = this.driveNodes[edge.from].edges;
          if (revCandidates.length > 0) {
            car.edgeIdx = revCandidates[Math.floor(Math.random() * revCandidates.length)];
            car.edgeT = 0.05;
            car.speed = 2.8;
          }
        }
      } else {
        car.stuckTimer = Math.max(0, car.stuckTimer - dt);
      }

      // Advance along road graph edge
      const na = this.driveNodes[edge.from];
      const nb = this.driveNodes[edge.to];
      const lookAheadT = Math.min(1, car.edgeT + 4.8 / Math.max(2, edge.len));
      const tx = na.x + (nb.x - na.x) * lookAheadT + edge.rightX * (edge.laneOff + car.avoidBias);
      const tz = na.z + (nb.z - na.z) * lookAheadT + edge.rightZ * (edge.laneOff + car.avoidBias);

      const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
      const yawDiff = wrapAngle(desiredYaw - car.yaw);
      car.steer += (Math.max(-0.6, Math.min(0.6, yawDiff)) - car.steer) * (1 - Math.exp(-7 * dt));
      const turnLambda = Math.min(4.8, Math.abs(car.speed) * 0.55 + 1.2);
      const maxTurn = Math.min(2.8, Math.abs(car.speed) * 0.45 + 0.55) * dt;
      const smoothTurn = yawDiff * (1 - Math.exp(-turnLambda * dt));
      car.yaw = wrapAngle(car.yaw + Math.max(-maxTurn, Math.min(maxTurn, smoothTurn)));

      const nx = car.x + Math.sin(car.yaw) * car.speed * dt;
      const nz = car.z + Math.cos(car.yaw) * car.speed * dt;
      if (resolveWorldCollision(nx, nz, 1.15)) {
        car.x = pushOutBuf[0];
        car.z = pushOutBuf[1];
        car.speed *= 0.4;
      } else {
        car.x = nx;
        car.z = nz;
      }

      // Update edgeT projection & transition at intersection (zero-alloc)
      const projT = ((car.x - na.x) * edge.dirX + (car.z - na.z) * edge.dirZ) / Math.max(0.5, edge.len);
      car.edgeT = projT;
      if (projT >= 0.92) {
        const destNode = this.driveNodes[edge.to];
        if (destNode.edges.length > 0) {
          const pick = Math.floor(Math.random() * destNode.edges.length);
          let nextIdx = destNode.edges[pick];
          if (destNode.edges.length > 1 && this.driveEdges[nextIdx].to === edge.from) {
            nextIdx = destNode.edges[(pick + 1) % destNode.edges.length];
          }
          car.edgeIdx = nextIdx;
          car.edgeT = 0.02;
        }
      }

      // Ground pitch & wheel spin (distance-throttled)
      const carDistSq = carDistSqToPlayer;
      car.mesh.visible = carDistSq < 175 * 175;
      const setLights = car.mesh.userData.setLights as ((b: number, br: number) => void) | undefined;
      if (carDistSq < 115 * 115) {
        const yf = groundAt(car.x + fx * 1.3, car.z + fz * 1.3, car.y + 1);
        const yb = groundAt(car.x - fx * 1.3, car.z - fz * 1.3, car.y + 1);
        const yc = (yf + yb) * 0.5;
        car.y += (yc - car.y) * (1 - Math.exp(-13 * dt));
        const targetPitch = -Math.atan2(yf - yb, 2.6);
        car.pitch += (targetPitch - car.pitch) * (1 - Math.exp(-11 * dt));
        car.roll += (-car.steer * Math.min(0.14, car.speed * 0.01) - car.roll) * (1 - Math.exp(-9 * dt));

        if (car.mesh.rotation.order !== 'YXZ') car.mesh.rotation.order = 'YXZ';
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.set(car.pitch, car.yaw, car.roll);
        for (let w = 0; w < car.wheels.length; w++) {
          car.wheels[w].rotation.x += (car.speed * dt) / car.wr;
          if (w < 2) car.wheels[w].rotation.y = car.steer * 0.45;
        }
        if (setLights) {
          const headPow = 0.65 + nightFactor * 0.65;
          const brakePow = targetSpeed < car.speed - 0.8 || car.speed < 0.8 ? 1.0 : 0.35 + nightFactor * 0.35;
          setLights(headPow, brakePow);
        }
      } else if (car.mesh.visible) {
        const yc = groundAt(car.x, car.z, car.y + 1);
        const relaxK = 1 - Math.exp(-8 * dt);
        car.y += (yc - car.y) * relaxK;
        car.pitch *= Math.exp(-6 * dt);
        car.roll *= Math.exp(-6 * dt);
        if (car.mesh.rotation.order !== 'YXZ') car.mesh.rotation.order = 'YXZ';
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.set(car.pitch, car.yaw, car.roll);
        if (setLights) {
          setLights(0.45 + nightFactor * 0.55, 0.3 + nightFactor * 0.3);
        }
      }
    }
  }

  checkPlayerVehicleRam(px: number, pz: number, pSpeed: number): { hit: boolean; hitSpeed: number } {
    let hit = false;
    let maxHitSpeed = 0;
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      const dx = car.x - px;
      const dz = car.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq > 2.55 * 2.55) continue;
      const dist = Math.sqrt(dSq);
      const nx = dist > 0.05 ? dx / dist : 1;
      const nz = dist > 0.05 ? dz / dist : 0;
      const overlap = 2.55 - dist;
      car.x += nx * overlap * 0.6;
      car.z += nz * overlap * 0.6;
      const impact = Math.abs(pSpeed - car.speed * 0.4);
      hit = true;
      maxHitSpeed = Math.max(maxHitSpeed, impact);
      if (impact > 6.8) {
        car.panicTimer = 6.5;
        car.hp -= impact * 2.8;
        this.opts.envFx.emitSmoke(car.x, car.y + 0.85, car.z, 1.3);
        if (car.hp <= 0 && car.state !== 'wrecked') {
          car.state = 'wrecked';
          car.wreckTimer = 16;
          car.speed = 0;
          car.vx = nx * impact * 0.45;
          car.vy = 2.6;
          car.vz = nz * impact * 0.45;
          this.opts.onCrimeEvent?.('wreck_vehicle', car.x, car.z);
        } else {
          this.opts.onCrimeEvent?.('ram_vehicle', car.x, car.z);
        }
      }
    }
    return { hit, hitSpeed: maxHitSpeed };
  }

  dispose(): void {
    this.citizenFactory.dispose();
  }
}

function dyDiff(a: number, b: number): number {
  return a - b;
}
