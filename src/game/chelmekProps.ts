import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { distToSeg, hashNoise, lastSegT, polyCentroid } from './chelmekData';
import { ChelmekTerrain, Surf } from './chelmekTerrain';
import type { ChelmekWorldData } from './chelmekTypes';
import type { BuildingColliderGrid, RoadNetwork } from './chelmekWorldMeshes';
import { loadCityPropsPack, type BakedPrefab } from './chelmekWorldPack';

function mergeColoredGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const attrs = ['position', 'normal', 'color'] as const;
  const out = new THREE.BufferGeometry();
  for (const name of attrs) {
    let total = 0;
    for (const g of geos) total += g.attributes[name].array.length;
    const merged = new Float32Array(total);
    let offset = 0;
    for (const g of geos) {
      const arr = g.attributes[name].array as Float32Array;
      merged.set(arr, offset);
      offset += arr.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(merged, 3));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function paintGeo(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < pos.count; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(col, 3));
  nonIdx.deleteAttribute('uv');
  return nonIdx;
}

function boxGeo(w: number, h: number, d: number, x: number, y: number, z: number, hex: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return paintGeo(g, hex);
}

function roundBoxGeo(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  radius = 0.025,
  segs = 2,
): THREE.BufferGeometry {
  const maxR = Math.min(w, h, d) * 0.42;
  const r = Math.max(0.004, Math.min(radius, maxR));
  const g = new RoundedBoxGeometry(w, h, d, segs, r);
  g.translate(x, y, z);
  return paintGeo(g, hex);
}

function cylGeo(
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  segs = 8,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  g.translate(x, y, z);
  return paintGeo(g, hex);
}

function coneGeo(r: number, h: number, x: number, y: number, z: number, hex: string, segs = 4): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, segs);
  g.rotateY(Math.PI / 4);
  g.translate(x, y, z);
  return paintGeo(g, hex);
}

function buildPlaySlide(): THREE.BufferGeometry {
  const wood = '#825634';
  const red = '#b83529';
  const yellow = '#d69e18';
  const blue = '#2459b8';
  const slideChute = new THREE.BoxGeometry(0.65, 0.08, 2.5);
  slideChute.rotateX(0.58);
  slideChute.translate(0, 0.82, 1.35);
  const railR = new THREE.BoxGeometry(0.06, 0.16, 2.5);
  railR.rotateX(0.58);
  railR.translate(0.31, 0.88, 1.35);
  const railL = new THREE.BoxGeometry(0.06, 0.16, 2.5);
  railL.rotateX(0.58);
  railL.translate(-0.31, 0.88, 1.35);

  return mergeColoredGeos([
    boxGeo(0.1, 2.5, 0.1, -0.55, 1.25, -0.55, wood),
    boxGeo(0.1, 2.5, 0.1, 0.55, 1.25, -0.55, wood),
    boxGeo(0.1, 2.5, 0.1, -0.55, 1.25, 0.35, wood),
    boxGeo(0.1, 2.5, 0.1, 0.55, 1.25, 0.35, wood),
    boxGeo(1.25, 0.08, 1.05, 0, 1.45, -0.1, wood),
    boxGeo(0.06, 0.65, 0.95, -0.56, 1.8, -0.1, yellow),
    boxGeo(0.06, 0.65, 0.95, 0.56, 1.8, -0.1, yellow),
    coneGeo(0.98, 0.75, 0, 2.82, -0.1, blue, 4),
    paintGeo(slideChute, red),
    paintGeo(railR, yellow),
    paintGeo(railL, yellow),
    boxGeo(0.6, 1.45, 0.08, 0, 0.72, -0.62, wood),
  ]);
}

function buildPlaySwing(): THREE.BufferGeometry {
  const steel = '#36414f';
  const beam = '#ba3026';
  const seat = '#2458b0';
  const chain = '#8c96a3';
  const makeLeg = (rx: number, tx: number, tz: number) => {
    const g = new THREE.CylinderGeometry(0.045, 0.045, 2.45, 6);
    g.rotateX(rx);
    g.translate(tx, 1.15, tz);
    return paintGeo(g, steel);
  };
  return mergeColoredGeos([
    makeLeg(0.26, -1.35, 0.3),
    makeLeg(-0.26, -1.35, -0.3),
    makeLeg(0.26, 1.35, 0.3),
    makeLeg(-0.26, 1.35, -0.3),
    boxGeo(2.85, 0.08, 0.08, 0, 2.3, 0, beam),
    cylGeo(0.012, 0.012, 1.75, -0.68, 1.4, 0, chain, 4),
    cylGeo(0.012, 0.012, 1.75, -0.32, 1.4, 0, chain, 4),
    boxGeo(0.44, 0.04, 0.22, -0.5, 0.52, 0, seat),
    cylGeo(0.012, 0.012, 1.75, 0.32, 1.4, 0, chain, 4),
    cylGeo(0.012, 0.012, 1.75, 0.68, 1.4, 0, chain, 4),
    boxGeo(0.44, 0.04, 0.22, 0.5, 0.52, 0, beam),
  ]);
}

function buildPlaySandbox(): THREE.BufferGeometry {
  const frame = '#8f5d38';
  const sand = '#d6bc82';
  const base = '#c8244a';
  const gold = '#e0b41c';
  return mergeColoredGeos([
    boxGeo(2.6, 0.24, 0.14, 0, 0.12, 1.23, frame),
    boxGeo(2.6, 0.24, 0.14, 0, 0.12, -1.23, frame),
    boxGeo(0.14, 0.24, 2.32, 1.23, 0.12, 0, frame),
    boxGeo(0.14, 0.24, 2.32, -1.23, 0.12, 0, frame),
    boxGeo(2.32, 0.14, 2.32, 0, 0.07, 0, sand),
    cylGeo(0.75, 0.75, 0.06, 2.3, 0.18, 0, base, 12),
    cylGeo(0.06, 0.06, 0.65, 2.3, 0.35, 0, gold, 8),
    cylGeo(0.32, 0.32, 0.04, 2.3, 0.66, 0, gold, 10),
  ]);
}

function buildCafeGarden(): THREE.BufferGeometry {
  const wood = '#6b472b';
  const cream = '#ede3cf';
  const valance = '#8c2222';
  const cushion = '#2d5836';
  return mergeColoredGeos([
    roundBoxGeo(3.2, 0.09, 3.2, 0, 0.045, 0, '#785536', 0.025, 1),
    cylGeo(0.04, 0.045, 0.74, 0, 0.41, 0, '#27272a', 8),
    cylGeo(0.56, 0.54, 0.045, 0, 0.78, 0, wood, 12),
    roundBoxGeo(0.42, 0.045, 0.42, 0.82, 0.45, 0, wood, 0.015, 1),
    roundBoxGeo(0.045, 0.45, 0.42, 1.01, 0.68, 0, wood, 0.015, 1),
    roundBoxGeo(0.42, 0.045, 0.42, -0.82, 0.45, 0, wood, 0.015, 1),
    roundBoxGeo(0.045, 0.45, 0.42, -1.01, 0.68, 0, wood, 0.015, 1),
    roundBoxGeo(0.42, 0.045, 0.42, 0, 0.45, 0.82, wood, 0.015, 1),
    roundBoxGeo(0.42, 0.45, 0.045, 0, 0.68, 1.01, wood, 0.015, 1),
    roundBoxGeo(0.42, 0.045, 0.42, 0, 0.45, -0.82, wood, 0.015, 1),
    roundBoxGeo(0.42, 0.45, 0.045, 0, 0.68, -1.01, wood, 0.015, 1),
    cylGeo(0.035, 0.035, 2.45, 0, 1.25, 0, wood, 8),
    coneGeo(1.55, 0.52, 0, 2.48, 0, cream, 8),
    coneGeo(1.58, 0.12, 0, 2.26, 0, valance, 8),
    roundBoxGeo(0.92, 0.42, 0.34, 1.1, 0.25, 1.38, wood, 0.03, 1),
    roundBoxGeo(0.82, 0.25, 0.24, 1.1, 0.52, 1.38, cushion, 0.05, 1),
    roundBoxGeo(0.92, 0.42, 0.34, -1.1, 0.25, 1.38, wood, 0.03, 1),
    roundBoxGeo(0.82, 0.25, 0.24, -1.1, 0.52, 1.38, cushion, 0.05, 1),
  ]);
}

function buildGazebo(): THREE.BufferGeometry {
  const wood = '#734f32';
  return mergeColoredGeos([
    roundBoxGeo(3.04, 0.13, 3.04, 0, 0.065, 0, wood, 0.03, 1),
    roundBoxGeo(0.13, 2.2, 0.13, -1.35, 1.16, -1.35, wood, 0.02, 1),
    roundBoxGeo(0.13, 2.2, 0.13, 1.35, 1.16, -1.35, wood, 0.02, 1),
    roundBoxGeo(0.13, 2.2, 0.13, -1.35, 1.16, 1.35, wood, 0.02, 1),
    roundBoxGeo(0.13, 2.2, 0.13, 1.35, 1.16, 1.35, wood, 0.02, 1),
    roundBoxGeo(2.7, 0.08, 0.7, 0, 0.78, 0, wood, 0.02, 1),
    roundBoxGeo(2.7, 0.06, 0.35, 0, 0.46, -0.7, wood, 0.015, 1),
    roundBoxGeo(2.7, 0.06, 0.35, 0, 0.46, 0.7, wood, 0.015, 1),
    coneGeo(2.38, 1.08, 0, 2.76, 0, '#6e3426', 4),
  ]);
}

function buildRailCrossing(): THREE.BufferGeometry {
  const g1 = new THREE.BoxGeometry(0.95, 0.11, 0.04);
  g1.rotateZ(0.78);
  g1.translate(0, 2.35, 0.06);
  const g2 = new THREE.BoxGeometry(0.95, 0.11, 0.04);
  g2.rotateZ(-0.78);
  g2.translate(0, 2.35, 0.06);
  return mergeColoredGeos([
    cylGeo(0.06, 0.07, 2.7, 0, 1.35, 0, '#64748b', 8),
    paintGeo(g1, '#e8e8e6'),
    paintGeo(g2, '#c82828'),
    boxGeo(0.28, 0.45, 0.28, 0, 0.9, -0.15, '#334155'),
    boxGeo(1.2, 0.09, 0.05, 0.6, 1.05, 0.12, '#c82828'),
    boxGeo(1.2, 0.09, 0.05, 1.8, 1.05, 0.12, '#e8e8e6'),
    boxGeo(1.2, 0.09, 0.05, 3, 1.05, 0.12, '#c82828'),
  ]);
}

function buildPropGeometries(): Record<string, THREE.BufferGeometry> {
  const wood = '#825634';
  const darkIron = '#2b2f34';
  const poleSteel = '#3d4248';
  return {
    lamp: mergeColoredGeos([
      cylGeo(0.06, 0.1, 6.6, 0, 3.3, 0, poleSteel, 8),
      cylGeo(0.14, 0.16, 0.35, 0, 0.18, 0, darkIron, 8),
      roundBoxGeo(0.08, 0.08, 1.32, 0, 6.56, 0.6, poleSteel, 0.015, 1),
    ]),
    head: roundBoxGeo(0.28, 0.11, 0.64, 0, 6.5, 1.15, '#e8e2d2', 0.03, 1),
    bench: mergeColoredGeos([
      roundBoxGeo(1.62, 0.045, 0.12, 0, 0.45, -0.13, wood, 0.015, 1),
      roundBoxGeo(1.62, 0.045, 0.12, 0, 0.45, 0.01, wood, 0.015, 1),
      roundBoxGeo(1.62, 0.045, 0.12, 0, 0.45, 0.15, wood, 0.015, 1),
      roundBoxGeo(1.62, 0.13, 0.045, 0, 0.68, -0.2, wood, 0.014, 1),
      roundBoxGeo(1.62, 0.13, 0.045, 0, 0.85, -0.22, wood, 0.014, 1),
      roundBoxGeo(0.06, 0.46, 0.42, 0.7, 0.23, 0, darkIron, 0.015, 1),
      roundBoxGeo(0.06, 0.46, 0.42, -0.7, 0.23, 0, darkIron, 0.015, 1),
      roundBoxGeo(0.05, 0.04, 0.42, 0.7, 0.61, 0, darkIron, 0.015, 1),
      roundBoxGeo(0.05, 0.04, 0.42, -0.7, 0.61, 0, darkIron, 0.015, 1),
    ]),
    bin: mergeColoredGeos([
      cylGeo(0.21, 0.17, 0.7, 0, 0.55, 0, '#2e5c38', 10),
      cylGeo(0.225, 0.225, 0.07, 0, 0.91, 0, darkIron, 10),
      cylGeo(0.03, 0.03, 0.96, 0, 0.48, -0.22, darkIron, 6),
    ]),
    recycling: mergeColoredGeos([
      roundBoxGeo(1.18, 1.18, 0.9, 0, 0.59, 0, '#e8e8e4', 0.14, 2),
      cylGeo(0.18, 0.24, 0.16, 0, 1.24, 0, '#2b2f34', 10),
      roundBoxGeo(0.32, 0.22, 0.08, 0, 0.82, 0.44, '#2b2f34', 0.03, 1),
    ]),
    bus: mergeColoredGeos([
      roundBoxGeo(3.26, 0.1, 1.56, 0, 2.36, 0, poleSteel, 0.025, 1),
      boxGeo(3.16, 1.9, 0.04, 0, 1.25, -0.72, '#8aa5b8'),
      boxGeo(0.04, 1.9, 1.4, 1.58, 1.25, 0, '#8aa5b8'),
      boxGeo(0.04, 1.9, 1.4, -1.58, 1.25, 0, '#8aa5b8'),
      roundBoxGeo(0.07, 2.32, 0.07, -1.58, 1.16, -0.72, darkIron, 0.015, 1),
      roundBoxGeo(0.07, 2.32, 0.07, 1.58, 1.16, -0.72, darkIron, 0.015, 1),
      roundBoxGeo(2.2, 0.065, 0.36, 0, 0.5, -0.45, wood, 0.016, 1),
      cylGeo(0.035, 0.035, 2.6, 2.1, 1.3, 0.5, darkIron, 6),
      roundBoxGeo(0.46, 0.46, 0.05, 2.1, 2.4, 0.5, '#dfb312', 0.015, 1),
      roundBoxGeo(0.36, 0.48, 0.06, 2.1, 1.42, 0.5, '#d6dee8', 0.015, 1),
    ]),
    info: mergeColoredGeos([
      roundBoxGeo(0.085, 1.9, 0.085, 0.55, 0.95, 0, '#5a4632', 0.015, 1),
      roundBoxGeo(0.085, 1.9, 0.085, -0.55, 0.95, 0, '#5a4632', 0.015, 1),
      roundBoxGeo(1.22, 0.82, 0.06, 0, 1.45, 0, '#e2dac6', 0.015, 1),
      roundBoxGeo(1.44, 0.08, 0.34, 0, 1.93, 0, '#5a4632', 0.02, 1),
    ]),
    shrine: mergeColoredGeos([
      roundBoxGeo(0.74, 0.18, 0.74, 0, 0.09, 0, '#9e978b', 0.025, 1),
      roundBoxGeo(0.6, 1.52, 0.6, 0, 0.88, 0, '#ece8dc', 0.03, 1),
      roundBoxGeo(0.3, 0.4, 0.06, 0, 1.2, 0.3, '#3d4c63', 0.015, 1),
      roundBoxGeo(0.84, 0.14, 0.84, 0, 1.68, 0, '#783b2e', 0.03, 1),
      boxGeo(0.05, 0.42, 0.05, 0, 1.95, 0, darkIron),
      boxGeo(0.22, 0.05, 0.05, 0, 2.02, 0, darkIron),
    ]),
    cross: mergeColoredGeos([
      roundBoxGeo(0.12, 2.6, 0.12, 0, 1.3, 0, '#5a4632', 0.018, 1),
      roundBoxGeo(1, 0.12, 0.12, 0, 2.1, 0, '#5a4632', 0.018, 1),
    ]),
    pole: mergeColoredGeos([
      cylGeo(0.1, 0.13, 8.5, 0, 4.25, 0, '#6a5a44', 6),
      boxGeo(1.6, 0.1, 0.1, 0, 8, 0, '#6a5a44'),
    ]),
    catenary: mergeColoredGeos([
      boxGeo(0.18, 7.5, 0.18, 0, 3.75, 0, '#6d7379'),
      boxGeo(0.08, 0.08, 2.6, 0, 6.8, 1.3, '#6d7379'),
    ]),
    pylon: mergeColoredGeos([
      cylGeo(0.25, 1.2, 24, 0, 12, 0, '#8d9399', 4),
      boxGeo(9, 0.25, 0.25, 0, 20, 0, '#8d9399'),
      boxGeo(6, 0.2, 0.2, 0, 23.5, 0, '#8d9399'),
    ]),
    locker: mergeColoredGeos([
      roundBoxGeo(3.22, 2.08, 0.66, 0, 1.04, 0, '#e3b60a', 0.035, 1),
      roundBoxGeo(3.32, 0.09, 0.78, 0, 2.1, 0.03, poleSteel, 0.02, 1),
      roundBoxGeo(3.0, 1.84, 0.03, 0, 1.04, 0.335, poleSteel, 0.01, 1),
      roundBoxGeo(0.28, 0.42, 0.04, 0, 1.15, 0.35, '#8bb5d9', 0.01, 1),
    ]),
    stone: roundBoxGeo(0.32, 0.62, 0.32, 0, 0.31, 0, '#9a968c', 0.045, 2),
    playSlide: buildPlaySlide(),
    playSwing: buildPlaySwing(),
    playSandbox: buildPlaySandbox(),
    cafeGarden: buildCafeGarden(),
    gazebo: buildGazebo(),
    railCrossing: buildRailCrossing(),
  };
}

function buildTowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const steelMainCol = '#6c757d';
  const steelDarkCol = '#495057';
  const concreteCol = '#8e949a';
  const railCol = '#adb5bd';
  const roofCol = '#343a40';
  const woodDeckCol = '#6b543e';
  const brassCol = '#d4af37';
  const beaconCol = '#ff2b2b';

  const deckY = 32;
  const roofY = 36.2;
  const half = 2.4;

  // 1. Concrete foundation pier footings with steel baseplates
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(roundBoxGeo(1.0, 0.7, 1.0, sx * half, 0.35, sz * half, concreteCol, 0.05, 3));
      parts.push(boxGeo(0.55, 0.08, 0.55, sx * half, 0.74, sz * half, steelDarkCol));
    }
  }

  // 2. Main galvanized steel corner columns (rising to deck and roof)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(boxGeo(0.24, roofY - 0.7, 0.24, sx * half, (roofY + 0.7) / 2, sz * half, steelMainCol));
    }
  }

  // 3. Multi-tier cross-bracing, horizontal ring beams, and central zigzag staircase
  for (let y = 0, bay = 0; y < deckY; y += 4, bay++) {
    const top = y + 4;
    const tilt = bay % 2 ? 0.716 : -0.716;
    for (const s of [-1, 1]) {
      // Horizontal perimeter steel channel beams
      parts.push(boxGeo(2 * half, 0.16, 0.16, 0, top, s * half, steelDarkCol));
      parts.push(boxGeo(0.16, 0.16, 2 * half, s * half, top, 0, steelDarkCol));
      // Diagonal X-bracing truss rods
      const d1 = new THREE.BoxGeometry(6.2, 0.08, 0.08);
      d1.rotateZ(tilt * s);
      d1.translate(0, y + 2, s * half);
      parts.push(paintGeo(d1, steelDarkCol));
      const d2 = new THREE.BoxGeometry(0.08, 0.08, 6.2);
      d2.rotateX(tilt * s);
      d2.translate(s * half, y + 2, 0);
      parts.push(paintGeo(d2, steelDarkCol));
    }
    // Mid-bay landing platform at y = 16
    if (y === 12) {
      parts.push(boxGeo(3.2, 0.12, 3.2, 0, 16, 0, steelDarkCol));
      for (const s of [-1, 1]) {
        parts.push(boxGeo(3.2, 0.95, 0.05, 0, 16.5, s * 1.6, railCol));
      }
    }
    // Steel stairs with steps & outer handrail
    const stair = new THREE.BoxGeometry(1.1, 0.1, 5.38);
    stair.rotateX(bay % 2 ? 0.838 : -0.838);
    stair.translate(bay % 2 ? 0.6 : -0.6, y + 2, 0);
    parts.push(paintGeo(stair, steelDarkCol));
    const handrail = new THREE.BoxGeometry(0.06, 0.06, 5.38);
    handrail.rotateX(bay % 2 ? 0.838 : -0.838);
    handrail.translate((bay % 2 ? 0.6 : -0.6) + (bay % 2 ? 0.52 : -0.52), y + 2.75, 0);
    parts.push(paintGeo(handrail, railCol));
  }

  // 4. Cantilevered observation deck at deckY = 32
  // Under-deck steel outrigger support cantilever struts
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const strut1 = new THREE.BoxGeometry(1.6, 0.12, 0.12);
      strut1.rotateZ(s * 0.55);
      strut1.translate(s * (half + 0.55), deckY - 0.45, d * (half - 0.5));
      parts.push(paintGeo(strut1, steelDarkCol));
      const strut2 = new THREE.BoxGeometry(0.12, 0.12, 1.6);
      strut2.rotateX(d * 0.55);
      strut2.translate(s * (half - 0.5), deckY - 0.45, d * (half + 0.55));
      parts.push(paintGeo(strut2, steelDarkCol));
    }
  }
  // Primary floor deck slab & wooden plank surface
  parts.push(roundBoxGeo(7.2, 0.22, 7.2, 0, deckY, 0, steelDarkCol, 0.04, 2));
  parts.push(boxGeo(6.8, 0.04, 6.8, 0, deckY + 0.12, 0, woodDeckCol));

  // Deck perimeter safety balustrade with perforated metal infill panels and top grab-rail
  for (const s of [-1, 1]) {
    // Front & rear railings
    parts.push(boxGeo(7.0, 0.06, 0.08, 0, deckY + 1.15, s * 3.48, railCol));
    parts.push(boxGeo(7.0, 0.85, 0.04, 0, deckY + 0.62, s * 3.48, steelDarkCol));
    // Side railings
    parts.push(boxGeo(0.08, 0.06, 7.0, s * 3.48, deckY + 1.15, 0, railCol));
    parts.push(boxGeo(0.04, 0.85, 7.0, s * 3.48, deckY + 0.62, 0, steelDarkCol));
    // Corner stanchion posts
    for (const sz of [-1, 1]) {
      parts.push(boxGeo(0.12, 1.25, 0.12, s * 3.48, deckY + 0.65, sz * 3.48, steelDarkCol));
    }
  }

  // 5. Panoramic swivel coin-operated tourist binoculars on north & south deck corners
  for (const s of [-1, 1]) {
    const bx = s * 2.5;
    const bz = s * 2.8;
    // Pedestal stand
    parts.push(cylGeo(0.1, 0.18, 1.05, bx, deckY + 0.65, bz, steelDarkCol, 8));
    // Swivel mount yoke
    parts.push(boxGeo(0.24, 0.18, 0.28, bx, deckY + 1.25, bz, steelMainCol));
    // Dual brass optical barrel tubes
    parts.push(cylGeo(0.065, 0.065, 0.55, bx - 0.07, deckY + 1.35, bz, brassCol, 8));
    parts.push(cylGeo(0.065, 0.065, 0.55, bx + 0.07, deckY + 1.35, bz, brassCol, 8));
  }

  // 6. Modern weather canopy shelter roof at y = roofY
  parts.push(boxGeo(7.8, 0.22, 7.8, 0, roofY, 0, roofCol));
  // Rooftop solar PV generation panels
  parts.push(boxGeo(3.8, 0.06, 3.8, 0, roofY + 0.14, 0, '#1c2838'));

  // 7. Communications / Aviation Spire with dual red warning beacons
  parts.push(cylGeo(0.08, 0.16, 7.5, 0, roofY + 3.85, 0, '#c8d0d8', 8));
  parts.push(boxGeo(0.65, 0.08, 0.08, 0, roofY + 5.2, 0, steelDarkCol));
  parts.push(boxGeo(0.08, 0.08, 0.65, 0, roofY + 6.2, 0, steelDarkCol));
  // Warning beacon light fixtures (pulsing red signal lights)
  parts.push(cylGeo(0.12, 0.12, 0.32, 0, roofY + 7.6, 0, beaconCol, 8));
  parts.push(coneGeo(0.15, 0.25, 0, roofY + 7.9, 0, steelDarkCol, 6));

  return mergeColoredGeos(parts);
}

export interface TowerCollider {
  x: number;
  z: number;
  deck: number;
  half: number;
}

export interface PropsSystem {
  group: THREE.Group;
  lamps: Float32Array;
  tower: TowerCollider | null;
  counts: Record<string, number>;
  setNight: (lampStrength: number) => void;
  updateLights: (px: number, pz: number) => void;
  updateVisibility: (cx: number, cz: number, farDist: number, detailDist: number) => void;
  setMaxLights: (count: number) => void;
  push: (x: number, z: number, radius: number, out: [number, number]) => boolean;
  dispose: () => void;
}

const RECYCLE_COLORS = ['#ffffff', '#e2b400', '#2f8f4a', '#2a62b8'];

export function buildPropsAndTower(
  world: ChelmekWorldData,
  terrain: ChelmekTerrain,
  net: RoadNetwork,
  maxPointLights: number,
  bldGrid?: BuildingColliderGrid,
): PropsSystem {
  const group = new THREE.Group();
  const protos = buildPropGeometries();
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.24 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#e9e4d6',
    emissive: '#ffcf8a',
    emissiveIntensity: 0,
    roughness: 0.28,
    metalness: 0.15,
  });

  const placements: Record<string, number[]> = {};
  const counts: Record<string, number> = {};
  const place = (kind: string, x: number, z: number, yaw: number, extra = 0) => {
    const arr = (placements[kind] ||= []);
    arr.push(x, terrain.h(x, z), z, yaw, extra);
  };

  const roadYaw = (x: number, z: number, fallback: number): number => {
    const segIdx = net.all.nearest(x, z, 35);
    if (segIdx < 0) return fallback;
    const s = net.all.s;
    const off = segIdx * 5;
    const rx = s[off] + (s[off + 2] - s[off]) * net.all.nt;
    const rz = s[off + 1] + (s[off + 3] - s[off + 1]) * net.all.nt;
    return Math.hypot(rx - x, rz - z) < 0.3 ? fallback : Math.atan2(rx - x, rz - z);
  };

  const railYaw = (x: number, z: number): number => {
    let bestD = Infinity;
    let bestYaw = 0;
    for (const r of world.rails) {
      const p = r.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const d = distToSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]);
        if (d < bestD) {
          bestD = d;
          bestYaw = Math.atan2(p[i] + (p[i + 2] - p[i]) * lastSegT - x, p[i + 1] + (p[i + 3] - p[i + 1]) * lastSegT - z);
        }
      }
    }
    return bestYaw;
  };

  const lampPoints: number[] = [];
  const placePlayground = (x: number, z: number, seed: number) => {
    const yaw = hashNoise(Math.round(x), Math.round(z), seed) * 6.28;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    place('playSlide', x - c * 2.6, z - s * 2.6, yaw);
    place('playSwing', x + c * 2.8, z + s * 2.8, yaw + 1.57);
    place('playSandbox', x - s * 2.8, z + c * 2.8, yaw + 0.5);
    place('bench', x + s * 3.8, z - c * 3.8, yaw + 3.14);
    place('bin', x + s * 3.8 + c * 1.4, z - c * 3.8 + s * 1.4, yaw + 3.14);
  };

  const tmpBld: [number, number] = [0, 0];
  const isBusBoxValid = (px: number, pz: number, yaw: number): boolean => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const samples: Array<[number, number, number]> = [
      [-1.65, -0.8, 0.3],
      [0, -0.8, 0.3],
      [1.65, -0.8, 0.3],
      [-1.65, 0, 0.3],
      [0, 0, 0.3],
      [1.65, 0, 0.3],
      [-1.65, 0.8, 0.3],
      [0, 0.8, 0.3],
      [1.65, 0.8, 0.3],
      [2.15, 0.25, 0.35],
      [2.15, 0.5, 0.35],
      [2.15, 0.75, 0.35],
    ];
    for (const [lx, lz, bldPad] of samples) {
      const wx = px + lx * c + lz * s;
      const wz = pz - lx * s + lz * c;
      const sf = terrain.surf(wx, wz);
      if (sf === Surf.ROAD || sf === Surf.BUILDING || sf === Surf.WATER || sf === Surf.RAIL) return false;
      if (bldGrid && bldGrid.push(wx, wz, bldPad, tmpBld)) return false;
      const seg = net.drive.nearest(wx, wz, 22);
      if (seg >= 0) {
        const r = net.roads[Math.floor(net.drive.s[seg * 5 + 4] / 4096)];
        if (r && (net.drive.nd < r.half + 0.55 || (r.bridge && net.drive.nd < r.half + 3))) return false;
      }
    }
    return true;
  };

  const placeBusStop = (x: number, z: number) => {
    const seg = net.drive.nearest(x, z, 45);
    if (seg < 0) {
      const yaw = roadYaw(x, z, 0);
      const px = x - Math.sin(yaw) * 2.2;
      const pz = z - Math.cos(yaw) * 2.2;
      if (isBusBoxValid(px, pz, yaw)) place('bus', px, pz, yaw);
      return;
    }
    const off = seg * 5;
    const ax = net.drive.s[off];
    const az = net.drive.s[off + 1];
    const bx = net.drive.s[off + 2];
    const bz = net.drive.s[off + 3];
    const rx = ax + (bx - ax) * net.drive.nt;
    const rz = az + (bz - az) * net.drive.nt;
    const road = net.roads[Math.floor(net.drive.s[off + 4] / 4096)];
    const rHalf = road?.half ?? 3;
    const ry = terrain.h(rx, rz);
    let tx = bx - ax;
    let tz = bz - az;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;

    const vx = x - rx;
    const vz = z - rz;
    const vd = Math.hypot(vx, vz);
    const sides: Array<[number, number]> =
      vd >= 0.45
        ? [
            [vx / vd, vz / vd],
            [-vx / vd, -vz / vd],
          ]
        : [
            [-tz, tx],
            [tz, -tx],
          ];

    const baseOut = Math.max(vd >= 0.45 ? vd : rHalf + 1.55, rHalf + 1.55);
    const distOffsets = [0, 0.55, -0.3, 1.15, -0.6, 1.9, 2.7];
    const alongOffsets = [0, 2.2, -2.2, 4.5, -4.5, 7, -7];

    for (const maxSlopeDelta of [1.8, 99]) {
      for (const [nx, nz] of sides) {
        for (const along of alongOffsets) {
          for (const doff of distOffsets) {
            const dist = Math.max(rHalf + 1.3, baseOut + doff);
            const cx = rx + tx * along + nx * dist;
            const cz = rz + tz * along + nz * dist;
            if (Math.abs(terrain.h(cx, cz) - ry) > maxSlopeDelta) continue;
            const yaw = Math.atan2(rx + tx * along - cx, rz + tz * along - cz);
            if (isBusBoxValid(cx, cz, yaw)) {
              place('bus', cx, cz, yaw);
              return;
            }
          }
        }
      }
    }
  };

  for (const pt of world.points) {
    const k = pt.k;
    const r = hashNoise(Math.round(pt.x * 10), Math.round(pt.z * 10), 3);
    if (k === 'lamp') {
      lampPoints.push(pt.x, pt.z);
    } else if (k === 'bench') {
      const yaw = roadYaw(pt.x, pt.z, r * 6.28);
      place('bench', pt.x, pt.z, yaw);
      if (r < 0.6) place('bin', pt.x + Math.cos(yaw) * 1.25, pt.z - Math.sin(yaw) * 1.25, yaw);
    } else if (k === 'bin') {
      place('bin', pt.x, pt.z, roadYaw(pt.x, pt.z, 0));
    } else if (k === 'recycling') {
      place('recycling', pt.x, pt.z, roadYaw(pt.x, pt.z, 0), 1 + ((r * 3) | 0));
    } else if (k === 'bus_stop') {
      placeBusStop(pt.x, pt.z);
    } else if (k === 'info') {
      place('info', pt.x, pt.z, roadYaw(pt.x, pt.z, 0));
    } else if (k === 'shrine') {
      place('shrine', pt.x, pt.z, roadYaw(pt.x, pt.z, 0));
    } else if (k === 'cross') {
      place('cross', pt.x, pt.z, roadYaw(pt.x, pt.z, 0));
    } else if (k === 'power_pole') {
      place('pole', pt.x, pt.z, r * 3.14);
    } else if (k === 'catenary') {
      place('catenary', pt.x, pt.z, railYaw(pt.x, pt.z));
    } else if (k === 'power_tower') {
      place('pylon', pt.x, pt.z, r * 3.14);
    } else if (k === 'parcel_locker') {
      place('locker', pt.x, pt.z, roadYaw(pt.x, pt.z, 0));
    } else if (k === 'stone') {
      place('stone', pt.x, pt.z, r * 6.28);
    } else if (k === 'playspot') {
      placePlayground(pt.x, pt.z, 17);
    } else if (k === 'shelter' || k === 'picnic') {
      place('gazebo', pt.x, pt.z, r * 6.28);
    } else if (k === 'level_crossing') {
      const yaw = roadYaw(pt.x, pt.z, 0);
      place('railCrossing', pt.x + Math.cos(yaw) * 2.8, pt.z - Math.sin(yaw) * 2.8, yaw);
      place('railCrossing', pt.x - Math.cos(yaw) * 2.8, pt.z + Math.sin(yaw) * 2.8, yaw + Math.PI);
    } else if (
      k === 'poi' &&
      (pt.v === 'cafe' ||
        pt.v === 'restaurant' ||
        pt.v === 'biergarten' ||
        pt.v === 'pub' ||
        pt.v === 'ice_cream' ||
        pt.v === 'fast_food' ||
        pt.v === 'shop:bakery')
    ) {
      const yaw = roadYaw(pt.x, pt.z, 0);
      const gx = pt.x + Math.sin(yaw) * 4.2;
      const gz = pt.z + Math.cos(yaw) * 4.2;
      if (terrain.surf(gx, gz) !== Surf.ROAD && terrain.surf(gx, gz) !== Surf.BUILDING) {
        place('cafeGarden', gx, gz, yaw);
        place('cafeGarden', gx + Math.cos(yaw) * 3.6, gz - Math.sin(yaw) * 3.6, yaw);
      }
    }
  }

  for (let i = 0; i < world.areas.length; i++) {
    const a = world.areas[i];
    if (a.k === 'playground') {
      const c = polyCentroid(a.p);
      placePlayground(c[0], c[1], i + 31);
    } else if (a.k === 'park') {
      const c = polyCentroid(a.p);
      place('gazebo', c[0] + 6, c[1] - 4, (i * 1.3) % 6.28);
      place('bench', c[0] - 4, c[1] + 3, (i * 0.7) % 6.28);
    } else if (a.k === 'allotments') {
      const c = polyCentroid(a.p);
      for (let d = -1; d <= 1; d++) {
        place('gazebo', c[0] + d * 24, c[1] + (d % 2) * 14, d * 1.1);
      }
    }
  }

  const lampCell = 44;
  const lampGrid = new Map<number, number[]>();
  const lampCoords: number[] = [];
  const lampKey = (x: number, z: number) => (Math.floor(x / lampCell) + 512) * 1024 + Math.floor(z / lampCell) + 512;
  const hasLampNear = (x: number, z: number, minDist: number) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = lampGrid.get(lampKey(x + dx * lampCell, z + dz * lampCell));
        if (arr) {
          for (let i = 0; i < arr.length; i += 2) {
            if (Math.hypot(arr[i] - x, arr[i + 1] - z) < minDist) return true;
          }
        }
      }
    }
    return false;
  };
  const addLamp = (x: number, z: number, yaw: number) => {
    place('lamp', x, z, yaw);
    const k = lampKey(x, z);
    let arr = lampGrid.get(k);
    if (!arr) {
      arr = [];
      lampGrid.set(k, arr);
    }
    arr.push(x, z);
    lampCoords.push(x + Math.sin(yaw) * 1.15, terrain.h(x, z) + 6.35, z + Math.cos(yaw) * 1.15);
  };

  for (let i = 0; i < lampPoints.length; i += 2) {
    addLamp(lampPoints[i], lampPoints[i + 1], roadYaw(lampPoints[i], lampPoints[i + 1], 0));
  }

  const urbanSurfs: Record<number, number> = {
    [Surf.YARD]: 1,
    [Surf.PAVED]: 1,
    [Surf.PARKING]: 1,
    [Surf.BUILDING]: 1,
    [Surf.PARK]: 1,
    [Surf.PLAY]: 1,
  };
  for (const r of net.roads) {
    if (r.bridge || !(r.k === 'secondary' || r.k === 'tertiary' || r.k === 'residential' || r.k === 'living_street')) continue;
    const n = r.p.length / 2;
    let nextD = 18;
    let side = (r.id % 2) * 2 - 1;
    for (let i = 1; i < n; i++) {
      if (r.cum[i] < nextD) continue;
      nextD = r.cum[i] + 40;
      side = -side;
      const x = r.p[i * 2];
      const z = r.p[i * 2 + 1];
      let dx = x - r.p[i * 2 - 2];
      let dz = z - r.p[i * 2 - 1];
      const dlen = Math.hypot(dx, dz) || 1;
      dx /= dlen;
      dz /= dlen;
      const nx = -dz * side;
      const nz = dx * side;
      const lx = x + nx * (r.half + 2.5);
      const lz = z + nz * (r.half + 2.5);
      const s = terrain.surf(lx, lz);
      if (s === Surf.BUILDING || s === Surf.ROAD || s === Surf.WATER || s === Surf.RAIL) continue;
      if (r.k === 'secondary' || urbanSurfs[s] || urbanSurfs[terrain.surf(x + nx * (r.half + 9), z + nz * (r.half + 9))]) {
        if (!hasLampNear(lx, lz, 24)) addLamp(lx, lz, Math.atan2(-nx, -nz));
      }
    }
  }

  // Additional urban street props placed from city_props_collection_volume_1.glb
  const towerPt = world.points.find((p) => p.k === 'tower');
  const isPropSpotClear = (px: number, pz: number, pad: number, allowRoad = false): boolean => {
    if (px < -2585 || px > 2785 || pz < -4125 || pz > 4185) return false;
    if (towerPt && Math.hypot(px - towerPt.x, pz - towerPt.z) < 20) return false;
    const sf = terrain.surf(px, pz);
    if (sf === Surf.BUILDING || sf === Surf.WATER || sf === Surf.RAIL) return false;
    if (!allowRoad && sf === Surf.ROAD) return false;
    if (bldGrid && bldGrid.push(px, pz, pad + 0.35, tmpBld)) return false;
    const seg = net.drive.nearest(px, pz, 20);
    if (seg >= 0) {
      const road = net.roads[Math.floor(net.drive.s[seg * 5 + 4] / 4096)];
      if (road) {
        if (road.bridge) return false;
        if (!allowRoad && net.drive.nd < road.half + pad + 0.55) return false;
      }
    }
    return true;
  };

  for (const r of net.roads) {
    if (r.bridge || !(r.k === 'secondary' || r.k === 'tertiary' || r.k === 'residential' || r.k === 'living_street')) continue;
    const n = r.p.length / 2;
    let nextDrainD = 32;
    let nextStreetPropD = 48;
    let side = (r.id % 2) * 2 - 1;
    for (let i = 1; i < n; i++) {
      const x = r.p[i * 2];
      const z = r.p[i * 2 + 1];
      let dx = x - r.p[i * 2 - 2];
      let dz = z - r.p[i * 2 - 1];
      const dlen = Math.hypot(dx, dz) || 1;
      dx /= dlen;
      dz /= dlen;
      const nx = -dz * side;
      const nz = dx * side;
      const roadYawAngle = Math.atan2(-nx, -nz);

      if (r.cum[i] >= nextDrainD) {
        nextDrainD = r.cum[i] + 78;
        const rn = hashNoise(Math.round(x), Math.round(z), 71 + r.id);
        if (rn < 0.45 && isPropSpotClear(x + nx * (r.half * 0.35), z + nz * (r.half * 0.35), 0.2, true)) {
          place('manhole', x + nx * (r.half * 0.35), z + nz * (r.half * 0.35), roadYawAngle, 0.088);
        } else if (isPropSpotClear(x + nx * (r.half - 0.35), z + nz * (r.half - 0.35), 0.2, true)) {
          const drainKind = rn < 0.7 ? 'stormDrain' : rn < 0.88 ? 'drain' : 'grate';
          place(drainKind, x + nx * (r.half - 0.35), z + nz * (r.half - 0.35), roadYawAngle, 0.082);
        }
      }

      if (r.cum[i] >= nextStreetPropD) {
        nextStreetPropD = r.cum[i] + (r.k === 'secondary' ? 92 : 128);
        side = -side;
        const sx = x + nx * (r.half + 2.35);
        const sz = z + nz * (r.half + 2.35);
        const sf = terrain.surf(sx, sz);
        if ((urbanSurfs[sf] || sf === Surf.WALK) && isPropSpotClear(sx, sz, 0.85, false) && !hasLampNear(sx, sz, 4.5)) {
          const pickR = hashNoise(Math.round(sx * 3), Math.round(sz * 3), 89);
          if (pickR < 0.28) place('hydrant', sx, sz, roadYawAngle);
          else if (pickR < 0.46) place('postBox', sx, sz, roadYawAngle);
          else if (pickR < 0.62) place('crossing', sx, sz, roadYawAngle);
          else if (pickR < 0.78) place('utility', sx + nx * 0.7, sz + nz * 0.7, roadYawAngle);
          else if (pickR < 0.90) place('barrier1', sx, sz, roadYawAngle + Math.PI * 0.5);
          else place('barrier2', sx, sz, roadYawAngle + Math.PI * 0.5);
        }
      }
    }
  }

  for (let i = 0; i < world.areas.length; i++) {
    const a = world.areas[i];
    const c = polyCentroid(a.p);
    if (a.k === 'parking') {
      const yaw = roadYaw(c[0], c[1], (i * 0.9) % 6.28);
      if (isPropSpotClear(c[0] + 3.2, c[1] + 2.5, 0.7)) place('parkingMeter', c[0] + 3.2, c[1] + 2.5, yaw);
      if (isPropSpotClear(c[0] - 4.2, c[1] - 2.8, 0.9)) place('barrier1', c[0] - 4.2, c[1] - 2.8, yaw);
    } else if (a.k === 'industrial' || a.k === 'commercial') {
      const yaw = (i * 1.17) % 6.28;
      if (isPropSpotClear(c[0] + 5.5, c[1] - 4.5, 1.3)) place('tarp', c[0] + 5.5, c[1] - 4.5, yaw);
      if (isPropSpotClear(c[0] - 5.2, c[1] + 4.8, 1.1)) place(i % 2 === 0 ? 'pallet1' : 'pallet2', c[0] - 5.2, c[1] + 4.8, yaw + 0.4);
    } else if (a.k === 'allotments') {
      if (isPropSpotClear(c[0] - 4.5, c[1] + 3.5, 1.1)) place('pallet2', c[0] - 4.5, c[1] + 3.5, 0.5);
    }
  }

  // Mount wall ATMs flush onto commercial / retail / public facades facing nearest street
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (b.t !== 'commercial' && b.t !== 'retail' && b.t !== 'public') continue;
    if (b.p.length < 6 || hashNoise(i, 43, 19) > 0.28) continue;
    const cx = b.p[0];
    const cz = b.p[1];
    const nx0 = b.p[2];
    const nz0 = b.p[3];
    const edgeLen = Math.hypot(nx0 - cx, nz0 - cz);
    if (edgeLen < 4.5) continue;
    const mx = (cx + nx0) * 0.5;
    const mz = (cz + nz0) * 0.5;
    const seg = net.drive.nearest(mx, mz, 26);
    if (seg < 0) continue;
    const tx = (nx0 - cx) / edgeLen;
    const tz = (nz0 - cz) / edgeLen;
    const n1x = -tz;
    const n1z = tx;
    const midOut = bldGrid ? !bldGrid.push(mx + n1x * 0.65, mz + n1z * 0.65, 0.15, tmpBld) : true;
    const outDir = midOut ? 1 : -1;
    const ax = mx + n1x * outDir * 0.12;
    const az = mz + n1z * outDir * 0.12;
    if (terrain.surf(ax + n1x * outDir * 0.6, az + n1z * outDir * 0.6) === Surf.ROAD) continue;
    place('atm', ax, az, Math.atan2(n1x * outDir, n1z * outDir), 1.05);
  }

  // Spatial collision grid for solid urban street furniture
  const colCell = 24;
  const colliderGrid = new Map<number, number[]>();
  const colKey = (x: number, z: number) => (Math.floor(x / colCell) + 512) * 1024 + Math.floor(z / colCell) + 512;
  const colRadii: Record<string, number> = {
    lamp: 0.22,
    bench: 0.72,
    bus: 1.45,
    recycling: 0.92,
    hydrant: 0.35,
    postBox: 0.45,
    parkingMeter: 0.25,
    crossing: 0.32,
    barrier1: 0.75,
    barrier2: 0.75,
    utility: 0.88,
    tarp: 1.1,
    info: 0.45,
    shrine: 0.45,
    cross: 0.25,
    locker: 0.85,
  };
  for (const [k, rad] of Object.entries(colRadii)) {
    const arr = placements[k];
    if (!arr) continue;
    for (let i = 0; i < arr.length; i += 5) {
      const px = arr[i];
      const pz = arr[i + 2];
      const ck = colKey(px, pz);
      let list = colliderGrid.get(ck);
      if (!list) {
        list = [];
        colliderGrid.set(ck, list);
      }
      list.push(px, pz, rad);
    }
  }

  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  const organicTiltProps = new Set(['bench', 'bin', 'stone', 'cafeGarden', 'gazebo']);

  const propChunkSize = 384;
  const microDetailProps = new Set([
    'hydrant',
    'postBox',
    'parkingMeter',
    'barrier1',
    'barrier2',
    'utility',
    'atm',
    'manhole',
    'stormDrain',
    'drain',
    'grate',
    'pallet1',
    'pallet2',
    'tarp',
  ]);
  const smallDetailProps = new Set([
    'bench',
    'bin',
    'recycling',
    'info',
    'shrine',
    'cross',
    'locker',
    'stone',
    'cafeGarden',
    'crossing',
  ]);
  interface PropChunkEntry {
    mesh: THREE.InstancedMesh;
    cx: number;
    cz: number;
    smallDetail: boolean;
    microDetail: boolean;
    castShadowBase: boolean;
    propKey: string;
  }
  const propChunks: PropChunkEntry[] = [];
  const replacedPropKeys = new Set(['lamp', 'head', 'bench', 'bin', 'recycling', 'bus']);

  const buildPropMesh = (geoKey: string, placeKey: string, mat: THREE.Material, castShadow: boolean) => {
    const arr = placements[placeKey];
    if (!arr || !arr.length) return;
    const totalN = arr.length / 5;
    counts[geoKey] = totalN;
    const buckets = new Map<number, number[]>();
    for (let i = 0; i < totalN; i++) {
      const o = i * 5;
      const x = arr[o];
      const z = arr[o + 2];
      const key = (Math.floor(x / propChunkSize) + 512) * 1024 + Math.floor(z / propChunkSize) + 512;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(o);
    }
    const isMicro = microDetailProps.has(geoKey);
    const isSmall = smallDetailProps.has(geoKey);
    const tiltEnabled = organicTiltProps.has(geoKey);
    for (const [key, offsets] of buckets) {
      const n = offsets.length;
      const im = new THREE.InstancedMesh(protos[geoKey], mat, n);
      for (let i = 0; i < n; i++) {
        const o = offsets[i];
        pos.set(arr[o], arr[o + 1], arr[o + 2]);
        const seedX = Math.round(arr[o] * 10);
        const seedZ = Math.round(arr[o + 2] * 10);
        if (tiltEnabled) {
          const tx = (hashNoise(seedX, seedZ, 31) - 0.5) * 0.048;
          const tz = (hashNoise(seedX, seedZ, 37) - 0.5) * 0.048;
          euler.set(tx, arr[o + 3], tz, 'YXZ');
          quat.setFromEuler(euler);
          const sv = 0.95 + hashNoise(seedX, seedZ, 41) * 0.1;
          scl.set(sv, sv, sv);
        } else {
          quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), arr[o + 3]);
          scl.set(1, 1, 1);
        }
        m4.compose(pos, quat, scl);
        im.setMatrixAt(i, m4);
        if (geoKey === 'recycling') {
          col.set(RECYCLE_COLORS[arr[o + 4] | 0] || '#ffffff');
          im.setColorAt(i, col);
        } else if (geoKey !== 'head') {
          const shade = 0.94 + hashNoise(seedX, seedZ, 47) * 0.11;
          col.setRGB(shade, shade, shade * (0.98 + hashNoise(seedX, seedZ, 53) * 0.04));
          im.setColorAt(i, col);
        }
      }
      const cx = (Math.floor(key / 1024) - 512 + 0.5) * propChunkSize;
      const cz = ((key % 1024) - 512 + 0.5) * propChunkSize;
      im.castShadow = castShadow;
      im.receiveShadow = true;
      im.frustumCulled = true;
      im.computeBoundingBox();
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      im.userData.chunkX = cx;
      im.userData.chunkZ = cz;
      im.userData.smallDetail = isSmall;
      group.add(im);
      propChunks.push({ mesh: im, cx, cz, smallDetail: isSmall, microDetail: isMicro, castShadowBase: castShadow, propKey: geoKey });
    }
  };

  const shadowCasterProps = new Set([
    'lamp',
    'bus',
    'gazebo',
    'playSlide',
    'playSwing',
    'cafeGarden',
  ]);
  for (const key of Object.keys(protos)) {
    if (key !== 'head') buildPropMesh(key, key, propMat, shadowCasterProps.has(key));
  }
  buildPropMesh('head', 'lamp', headMat, false);

  let disposed = false;
  let lastVisCx = 0;
  let lastVisCz = 0;
  let lastVisFar = 2200;
  let lastVisDetail = 340;
  const packLampCoords = (() => {
    const arr = placements.lamp;
    if (!arr || !arr.length) return new Float32Array(0);
    const out = new Float32Array((arr.length / 5) * 3);
    for (let i = 0, j = 0; i < arr.length; i += 5, j += 3) {
      out[j] = arr[i];
      out[j + 1] = arr[i + 1] + 5.45;
      out[j + 2] = arr[i + 2];
    }
    return out;
  })();

  const buildGlbPropChunks = (
    propKey: string,
    arr: number[] | undefined,
    pickPrefab: (idx: number, o: number) => BakedPrefab,
    castShadow: boolean,
    yOffsetIdx = false,
  ) => {
    if (!arr || !arr.length) return;
    const totalN = arr.length / 5;
    counts[propKey] = totalN;
    // Group instances by (chunkKey, variantIndex)
    const buckets = new Map<string, { ck: number; prefab: BakedPrefab; offsets: number[] }>();
    for (let i = 0; i < totalN; i++) {
      const o = i * 5;
      const x = arr[o];
      const z = arr[o + 2];
      const ck = (Math.floor(x / propChunkSize) + 512) * 1024 + Math.floor(z / propChunkSize) + 512;
      const prefab = pickPrefab(i, o);
      const vKey = `${ck}_${prefab.parts[0]?.geo.uuid ?? '0'}`;
      let entry = buckets.get(vKey);
      if (!entry) {
        entry = { ck, prefab, offsets: [] };
        buckets.set(vKey, entry);
      }
      entry.offsets.push(o);
    }
    const isMicro = microDetailProps.has(propKey);
    const isSmall = smallDetailProps.has(propKey);
    const tiltEnabled = organicTiltProps.has(propKey);
    for (const { ck, prefab, offsets } of buckets.values()) {
      const n = offsets.length;
      const cx = (Math.floor(ck / 1024) - 512 + 0.5) * propChunkSize;
      const cz = ((ck % 1024) - 512 + 0.5) * propChunkSize;
      for (const part of prefab.parts) {
        const matArg = part.mats.length === 1 ? part.mats[0] : part.mats;
        const im = new THREE.InstancedMesh(part.geo, matArg, n);
        for (let i = 0; i < n; i++) {
          const o = offsets[i];
          const py = arr[o + 1] + (yOffsetIdx ? arr[o + 4] : 0);
          pos.set(arr[o], py, arr[o + 2]);
          const seedX = Math.round(arr[o] * 10);
          const seedZ = Math.round(arr[o + 2] * 10);
          if (tiltEnabled) {
            const tx = (hashNoise(seedX, seedZ, 31) - 0.5) * 0.03;
            const tz = (hashNoise(seedX, seedZ, 37) - 0.5) * 0.03;
            euler.set(tx, arr[o + 3], tz, 'YXZ');
            quat.setFromEuler(euler);
          } else {
            quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), arr[o + 3]);
          }
          scl.set(1, 1, 1);
          m4.compose(pos, quat, scl);
          im.setMatrixAt(i, m4);
        }
        im.castShadow = castShadow;
        im.receiveShadow = true;
        im.frustumCulled = true;
        im.computeBoundingBox();
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        im.updateMatrix();
        im.userData.chunkX = cx;
        im.userData.chunkZ = cz;
        im.userData.smallDetail = isSmall;
        group.add(im);
        propChunks.push({ mesh: im, cx, cz, smallDetail: isSmall, microDetail: isMicro, castShadowBase: castShadow, propKey: `glb_${propKey}` });
      }
    }
  };

  let tower: TowerCollider | null = null;
  let towerMeshRef: THREE.Mesh | null = null;
  if (towerPt) {
    const ty = terrain.h(towerPt.x, towerPt.z);
    const towerMesh = new THREE.Mesh(buildTowerGeometry(), propMat);
    towerMesh.position.set(towerPt.x, ty, towerPt.z);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    towerMesh.geometry.computeBoundingBox();
    towerMesh.geometry.computeBoundingSphere();
    towerMesh.matrixAutoUpdate = false;
    towerMesh.updateMatrix();
    group.add(towerMesh);
    towerMeshRef = towerMesh;
    tower = { x: towerPt.x, z: towerPt.z, deck: ty + 32.08, half: 2.75 };
  }

  const pointLights: THREE.PointLight[] = [];
  let activeLightCount = Math.max(0, maxPointLights);
  for (let i = 0; i < Math.max(2, maxPointLights); i++) {
    const pl = new THREE.PointLight(0xffd79a, 0, 38, 1.65);
    pl.visible = i < activeLightCount;
    group.add(pl);
    pointLights.push(pl);
  }

  const lamps = new Float32Array(lampCoords);
  let lampLevel = 0;
  const chosenIdx: number[] = [];
  const chunkHalfDiag = propChunkSize * 0.7071;

  const updateVisibility = (cx: number, cz: number, farDist: number, detailDist: number) => {
    lastVisCx = cx;
    lastVisCz = cz;
    lastVisFar = farDist;
    lastVisDetail = detailDist;
    const farMax = Math.min(farDist, 420) + chunkHalfDiag;
    const detailMax = Math.min(detailDist, 175) + 180;
    const microMax = Math.min(detailDist, 90) + 145;
    const farSq = farMax * farMax;
    const detailSq = detailMax * detailMax;
    const microSq = microMax * microMax;
    const shadowSq = 105 * 105;
    for (let i = 0; i < propChunks.length; i++) {
      const entry = propChunks[i];
      const dx = entry.cx - cx;
      const dz = entry.cz - cz;
      const dSq = dx * dx + dz * dz;
      const limitSq = entry.microDetail ? microSq : entry.smallDetail ? detailSq : farSq;
      const vis = dSq <= limitSq;
      entry.mesh.visible = vis;
      if (vis && entry.castShadowBase) {
        entry.mesh.castShadow = dSq <= shadowSq;
      }
    }
    if (towerMeshRef && tower) {
      const dx = tower.x - cx;
      const dz = tower.z - cz;
      towerMeshRef.visible = dx * dx + dz * dz <= (farDist + 160) * (farDist + 160);
    }
  };

  loadCityPropsPack()
    .then((pack) => {
      if (disposed || !pack) return;
      // Remove procedural props replaced 1:1 by exact models from city_props_collection_volume_1.glb
      for (let i = propChunks.length - 1; i >= 0; i--) {
        if (replacedPropKeys.has(propChunks[i].propKey)) {
          group.remove(propChunks[i].mesh);
          propChunks.splice(i, 1);
        }
      }
      if (packLampCoords.length === lamps.length) {
        lamps.set(packLampCoords);
      }
      buildGlbPropChunks('lamp', placements.lamp, () => pack.lamp, true);
      buildGlbPropChunks('bench', placements.bench, (i) => pack.benches[i & 1], false);
      buildGlbPropChunks('bin', placements.bin, (i) => pack.bins[i & 1], false);
      buildGlbPropChunks('recycling', placements.recycling, () => pack.recycling, false);
      buildGlbPropChunks('bus', placements.bus, () => pack.bus, true);
      // Spawn additional city props from the pack along streets, sidewalks, parking lots, and yards
      buildGlbPropChunks('hydrant', placements.hydrant, () => pack.hydrant, false);
      buildGlbPropChunks('postBox', placements.postBox, () => pack.postBox, false);
      buildGlbPropChunks('parkingMeter', placements.parkingMeter, () => pack.parkingMeter, false);
      buildGlbPropChunks('crossing', placements.crossing, () => pack.crossing, false);
      buildGlbPropChunks('barrier1', placements.barrier1, () => pack.barrier1, false);
      buildGlbPropChunks('barrier2', placements.barrier2, () => pack.barrier2, false);
      buildGlbPropChunks('utility', placements.utility, () => pack.utility, false);
      buildGlbPropChunks('atm', placements.atm, () => pack.atm, false, true);
      buildGlbPropChunks('manhole', placements.manhole, () => pack.manhole, false, true);
      buildGlbPropChunks('stormDrain', placements.stormDrain, () => pack.stormDrain, false, true);
      buildGlbPropChunks('drain', placements.drain, () => pack.drain, false, true);
      buildGlbPropChunks('grate', placements.grate, () => pack.grate, false, true);
      buildGlbPropChunks('pallet1', placements.pallet1, () => pack.pallet1, false);
      buildGlbPropChunks('pallet2', placements.pallet2, () => pack.pallet2, false);
      buildGlbPropChunks('tarp', placements.tarp, () => pack.tarp, false);
      updateVisibility(lastVisCx, lastVisCz, lastVisFar, lastVisDetail);
    })
    .catch((err) => {
      console.warn('[ChelmekProps] Optional city_props_collection_volume_1.glb unavailable, keeping procedural props:', err instanceof Error ? err.message : err);
    });

  const push = (x: number, z: number, radius: number, out: [number, number]): boolean => {
    const cx0 = Math.floor(x / colCell) + 512;
    const cz0 = Math.floor(z / colCell) + 512;
    let hit = false;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = colliderGrid.get((cx0 + dx) * 1024 + (cz0 + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i += 3) {
          const px = list[i];
          const pz = list[i + 1];
          const minR = radius + list[i + 2];
          const rx = x - px;
          const rz = z - pz;
          const dSq = rx * rx + rz * rz;
          if (dSq < minR * minR && dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            x = px + (rx / d) * minR;
            z = pz + (rz / d) * minR;
            hit = true;
          }
        }
      }
    }
    out[0] = x;
    out[1] = z;
    return hit;
  };

  return {
    group,
    lamps,
    tower,
    counts,
    push,
    setNight: (strength) => {
      lampLevel = strength;
      headMat.emissiveIntensity = strength * 6.5;
      for (let i = 0; i < pointLights.length; i++) {
        pointLights[i].intensity = i < activeLightCount && strength > 0.05 ? 120 * strength : 0;
      }
    },
    setMaxLights: (count) => {
      activeLightCount = Math.max(0, Math.min(pointLights.length, count));
      for (let i = 0; i < pointLights.length; i++) {
        const enabled = i < activeLightCount;
        pointLights[i].visible = enabled && lampLevel > 0.05;
        pointLights[i].intensity = enabled && lampLevel > 0.05 ? 120 * lampLevel : 0;
      }
    },
    updateVisibility,
    updateLights: (px, pz) => {
      if (lampLevel < 0.05 || activeLightCount <= 0) {
        for (let i = 0; i < pointLights.length; i++) pointLights[i].visible = false;
        return;
      }
      chosenIdx.length = 0;
      for (let li = 0; li < pointLights.length; li++) {
        const pl = pointLights[li];
        if (li >= activeLightCount) {
          pl.visible = false;
          continue;
        }
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < lamps.length; i += 3) {
          if (chosenIdx.indexOf(i) >= 0) continue;
          const dx = lamps[i] - px;
          const dz = lamps[i + 2] - pz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDist) {
            bestDist = dSq;
            bestIdx = i;
          }
        }
        if (bestIdx < 0) {
          pl.visible = false;
          continue;
        }
        chosenIdx.push(bestIdx);
        pl.visible = true;
        pl.position.set(lamps[bestIdx], lamps[bestIdx + 1] - 0.3, lamps[bestIdx + 2]);
      }
    },
    dispose: () => {
      disposed = true;
      propMat.dispose();
      headMat.dispose();
      for (const g of Object.values(protos)) g.dispose();
    },
  };
}
