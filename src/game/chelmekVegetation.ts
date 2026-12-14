import * as THREE from 'three';
import { hashNoise, subdivideLine } from './chelmekData';
import { ChelmekTerrain, Surf } from './chelmekTerrain';
import type { NaturePhotoAtlases } from './chelmekNaturePhotos';
import type { ChelmekWorldData, QualityConfig, SharedUniforms } from './chelmekTypes';
import { loadForestLandscapePack, loadGrassPack, type BakedPrefab } from './chelmekWorldPack';
import { loadConfiguredFoliagePack } from './chelmekFoliageAssets';

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const hasIndex = geos[0].index !== null;
  const attrs = Object.keys(geos[0].attributes);
  const out = new THREE.BufferGeometry();
  for (const attrName of attrs) {
    const first = geos[0].attributes[attrName] as THREE.BufferAttribute;
    let totalCount = 0;
    for (const g of geos) totalCount += g.attributes[attrName].array.length;
    const TypedArray = first.array.constructor as new (len: number) => Float32Array;
    const merged = new TypedArray(totalCount);
    let offset = 0;
    for (const g of geos) {
      const arr = g.attributes[attrName].array as Float32Array;
      merged.set(arr, offset);
      offset += arr.length;
    }
    out.setAttribute(attrName, new THREE.BufferAttribute(merged, first.itemSize, first.normalized));
  }
  if (hasIndex) {
    const indices: number[] = [];
    let vertOffset = 0;
    for (const g of geos) {
      const idx = g.index!;
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + vertOffset);
      vertOffset += g.attributes.position.count;
    }
    out.setIndex(indices);
  }
  return out;
}

const rgb = (hex: string): [number, number, number] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// Documentary-realist Central-European Polish bark & mossy granite palette
const BARK_OAK = rgb('#3a2e23');
const BARK_PINE_BOT = rgb('#443023');
const BARK_PINE_TOP = rgb('#6c4a34');
const BARK_PINE_TWIG = rgb('#3b2b20');
const BARK_BIRCH = rgb('#dbdcd6');
const BARK_SPRUCE = rgb('#362920');
const ROCK_TOP = rgb('#8c8d86');
const ROCK_BOT = rgb('#4a4b45');

// Deterministic PRNG for procedural foliage card textures (100% consistent, zero external assets)
function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Flood transparent background RGB with dark-olive foliage color so mipmaps and bilinear filtering
 * NEVER produce bright white or black halo fringes against the pale overcast sky.
 */
function bleedTransparentEdges(
  ctx: CanvasRenderingContext2D,
  size: number,
  bgR: number,
  bgG: number,
  bgB: number,
): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) {
      d[i] = bgR;
      d[i + 1] = bgG;
      d[i + 2] = bgB;
    } else if (a < 180) {
      // Un-premultiply fringe softly toward matte olive edge
      const t = a / 180;
      d[i] = Math.round(bgR * (1 - t) + d[i] * t);
      d[i + 1] = Math.round(bgG * (1 - t) + d[i + 1] * t);
      d[i + 2] = Math.round(bgB * (1 - t) + d[i + 2] * t);
    }
  }
  ctx.putImageData(img, 0, 0);
}

function finalizeCardTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

type LeafCardKind = 'oak' | 'pine' | 'birch';

interface FoliageCardBundle {
  textures: Record<LeafCardKind, THREE.CanvasTexture>;
  canvases: Record<LeafCardKind, HTMLCanvasElement>;
}

function createFoliageCardTextures(): FoliageCardBundle {
  const size = 512;

  // 1. Scots Pine & Spruce needle bough card (~45% open sky gaps, thin dark twigs + crisp radiating needles)
  const pineCanvas = document.createElement('canvas');
  pineCanvas.width = size;
  pineCanvas.height = size;
  const pCtx = pineCanvas.getContext('2d', { willReadFrequently: true })!;
  const pRng = makeSeededRng(104729);
  pCtx.clearRect(0, 0, size, size);

  // Inner woody dark branches fanning across the bough
  pCtx.lineCap = 'round';
  const pineTwigs: Array<[number, number, number, number, number]> = [
    [256, 320, 256, 155, 7.5],
    [256, 285, 118, 225, 5.5],
    [256, 282, 392, 218, 5.5],
    [256, 240, 145, 138, 4.5],
    [256, 236, 368, 132, 4.5],
    [192, 258, 76, 290, 3.6],
    [320, 252, 436, 288, 3.6],
    [215, 198, 185, 86, 3.2],
    [298, 194, 332, 82, 3.2],
    [256, 298, 165, 378, 3.4],
    [256, 298, 350, 372, 3.4],
  ];
  for (const [x0, y0, x1, y1, w] of pineTwigs) {
    pCtx.strokeStyle = '#3a2b1f';
    pCtx.lineWidth = w;
    pCtx.beginPath();
    pCtx.moveTo(x0, y0);
    pCtx.quadraticCurveTo((x0 + x1) * 0.5 + (pRng() - 0.5) * 28, (y0 + y1) * 0.5 + (pRng() - 0.5) * 24, x1, y1);
    pCtx.stroke();
  }

  // Sub-twigs
  for (let i = 0; i < 48; i++) {
    const ang = pRng() * Math.PI * 2;
    const dist = 35 + pRng() * 145;
    const bx = 256 + Math.cos(ang) * dist;
    const by = 250 + Math.sin(ang) * dist * 0.84;
    const ex = bx + (pRng() - 0.5) * 76;
    const ey = by + (pRng() - 0.5) * 58;
    pCtx.strokeStyle = pRng() > 0.4 ? '#35271d' : '#4a3525';
    pCtx.lineWidth = 1.6 + pRng() * 2.1;
    pCtx.beginPath();
    pCtx.moveTo(bx, by);
    pCtx.lineTo(ex, ey);
    pCtx.stroke();
  }

  // Pine needle rosettes: deep documentary earthy Central-European olive-pine needles
  const pinePalette = ['#1d2a14', '#26361a', '#2f4220', '#384e26', '#41572b', '#495e2f'];
  const drawNeedleTuft = (cx: number, cy: number, rad: number, count: number, shadeMin: number, shadeMax: number) => {
    for (let n = 0; n < count; n++) {
      const a = pRng() * Math.PI * 2;
      const len = rad * (0.48 + pRng() * 0.68);
      const ox = cx + (pRng() - 0.5) * rad * 0.25;
      const oy = cy + (pRng() - 0.5) * rad * 0.25;
      const colIdx = Math.min(pinePalette.length - 1, Math.floor(shadeMin + pRng() * (shadeMax - shadeMin)));
      pCtx.strokeStyle = pinePalette[colIdx];
      pCtx.lineWidth = 1.9 + pRng() * 1.9;
      pCtx.beginPath();
      pCtx.moveTo(ox, oy);
      pCtx.lineTo(ox + Math.cos(a) * len, oy + Math.sin(a) * len * 0.9);
      pCtx.stroke();
    }
  };

  // Organic irregular flat-ish pine spray with intentional sky windows
  const pineCenters: Array<[number, number, number]> = [];
  for (let i = 0; i < 62; i++) {
    const a = pRng() * Math.PI * 2;
    const r = Math.pow(pRng(), 0.68) * 195;
    const cx = 256 + Math.cos(a) * r;
    const cy = 256 + Math.sin(a) * r * 0.82;
    // Leave subtle sky notches around perimeter and a few small interior pinholes
    const notch = Math.sin(a * 5.0 + 0.7) * 0.5 + 0.5;
    if (r > 130 && notch < 0.26) continue;
    if (cx < 38 || cx > size - 38 || cy < 48 || cy > size - 48) continue;
    pineCenters.push([cx, cy, 18 + pRng() * 24]);
  }
  for (const [cx, cy, rad] of pineCenters) drawNeedleTuft(cx, cy, rad, 18, 0, 2.5);
  for (const [cx, cy, rad] of pineCenters) drawNeedleTuft(cx + (pRng() - 0.5) * 10, cy - 4, rad * 0.92, 16, 2, 4.8);
  for (const [cx, cy, rad] of pineCenters) {
    if (cy < 305 || pRng() > 0.48) drawNeedleTuft(cx, cy - 7, rad * 0.78, 10, 3.5, 6);
  }
  bleedTransparentEdges(pCtx, size, 38, 54, 25);

  // 2. Oak / Deciduous leaf-cluster card (~38% open sky gaps, serrated lobed olive leaves)
  const oakCanvas = document.createElement('canvas');
  oakCanvas.width = size;
  oakCanvas.height = size;
  const oCtx = oakCanvas.getContext('2d', { willReadFrequently: true })!;
  const oRng = makeSeededRng(229937);
  oCtx.clearRect(0, 0, size, size);

  oCtx.lineCap = 'round';
  for (let i = 0; i < 28; i++) {
    const a = oRng() * Math.PI * 2;
    const r0 = oRng() * 65;
    const r1 = 90 + oRng() * 110;
    oCtx.strokeStyle = '#33281d';
    oCtx.lineWidth = 2.0 + (1 - r0 / 90) * 3.0;
    oCtx.beginPath();
    oCtx.moveTo(256 + Math.cos(a) * r0, 266 + Math.sin(a) * r0);
    oCtx.lineTo(256 + Math.cos(a + (oRng() - 0.5) * 0.45) * r1, 256 + Math.sin(a + (oRng() - 0.5) * 0.45) * r1 * 0.9);
    oCtx.stroke();
  }

  const oakPalette = ['#223215', '#2b3e1a', '#354b20', '#3f5725', '#49612a', '#52692e', '#5a7032'];
  const drawOakLeaf = (x: number, y: number, len: number, wid: number, ang: number, col: string) => {
    oCtx.save();
    oCtx.translate(x, y);
    oCtx.rotate(ang);
    oCtx.fillStyle = col;
    oCtx.beginPath();
    oCtx.moveTo(-len * 0.5, 0);
    oCtx.quadraticCurveTo(-len * 0.2, -wid * 0.95, 0, -wid * 0.58);
    oCtx.quadraticCurveTo(len * 0.22, -wid * 1.05, len * 0.5, 0);
    oCtx.quadraticCurveTo(len * 0.22, wid * 1.05, 0, wid * 0.58);
    oCtx.quadraticCurveTo(-len * 0.2, wid * 0.95, -len * 0.5, 0);
    oCtx.fill();
    oCtx.restore();
  };

  // Build 11 irregular sub-clusters so light passes naturally between leaf bunches
  const oakBunches: Array<[number, number, number]> = [
    [256, 256, 78],
    [168, 224, 68],
    [344, 228, 68],
    [212, 152, 64],
    [308, 156, 62],
    [152, 314, 60],
    [354, 310, 62],
    [258, 356, 58],
    [256, 118, 52],
    [110, 260, 48],
    [398, 262, 48],
  ];
  for (let pass = 0; pass < 3; pass++) {
    const shadeLo = pass === 0 ? 0 : pass === 1 ? 2 : 4;
    const shadeHi = pass === 0 ? 3 : pass === 1 ? 5 : 7;
    const leavesPerBunch = pass === 0 ? 22 : pass === 1 ? 20 : 14;
    for (const [bx, by, brad] of oakBunches) {
      for (let l = 0; l < leavesPerBunch; l++) {
        const a = oRng() * Math.PI * 2;
        const r = Math.pow(oRng(), 0.72) * brad;
        const lx = bx + Math.cos(a) * r;
        const ly = by + Math.sin(a) * r - pass * 4;
        if (lx < 26 || lx > size - 26 || ly < 26 || ly > size - 26) continue;
        const len = 18 + oRng() * 21 - pass * 2;
        const wid = len * (0.42 + oRng() * 0.16);
        const colIdx = Math.min(oakPalette.length - 1, Math.floor(shadeLo + oRng() * (shadeHi - shadeLo)));
        drawOakLeaf(lx, ly, len, wid, oRng() * Math.PI * 2, oakPalette[colIdx]);
      }
    }
  }
  bleedTransparentEdges(oCtx, size, 48, 66, 28);

  // 3. Silver Birch card (~52% open sky gaps, delicate drooping twigs & small airy diamond leaves)
  const birchCanvas = document.createElement('canvas');
  birchCanvas.width = size;
  birchCanvas.height = size;
  const bCtx = birchCanvas.getContext('2d', { willReadFrequently: true })!;
  const bRng = makeSeededRng(418271);
  bCtx.clearRect(0, 0, size, size);

  bCtx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const sx = 140 + bRng() * 232;
    const sy = 80 + bRng() * 140;
    const ex = sx + (bRng() - 0.5) * 120;
    const ey = sy + 140 + bRng() * 180;
    bCtx.strokeStyle = bRng() > 0.35 ? '#3a332b' : '#585046';
    bCtx.lineWidth = 1.1 + bRng() * 1.4;
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.quadraticCurveTo((sx + ex) * 0.5 + (bRng() - 0.5) * 40, sy + 60, ex, Math.min(size - 28, ey));
    bCtx.stroke();
  }

  const birchPalette = ['#2d421b', '#385121', '#445f27', '#506d2e', '#5d7a34', '#6d853b'];
  for (let i = 0; i < 420; i++) {
    const a = bRng() * Math.PI * 2;
    const r = Math.pow(bRng(), 0.72) * 204;
    const lx = 256 + Math.cos(a) * r * 0.88;
    const ly = 256 + Math.sin(a) * r * 1.02;
    if (lx < 24 || lx > size - 24 || ly < 24 || ly > size - 24) continue;
    // Slight feathery horizontal band breakup for airy birch look
    if (r > 95 && Math.sin(lx * 0.09 + ly * 0.04) < -0.35) continue;
    const len = 11 + bRng() * 13;
    const wid = len * 0.56;
    const topBias = Math.max(0, 1 - ly / size);
    const colIdx = Math.min(birchPalette.length - 1, Math.floor((bRng() * 0.72 + topBias * 0.28) * birchPalette.length));
    bCtx.save();
    bCtx.translate(lx, ly);
    bCtx.rotate(bRng() * Math.PI * 2);
    bCtx.fillStyle = birchPalette[colIdx];
    bCtx.beginPath();
    bCtx.moveTo(0, -len * 0.55);
    bCtx.quadraticCurveTo(wid * 0.8, -len * 0.08, 0, len * 0.55);
    bCtx.quadraticCurveTo(-wid * 0.8, -len * 0.08, 0, -len * 0.55);
    bCtx.fill();
    bCtx.restore();
  }
  bleedTransparentEdges(bCtx, size, 58, 78, 34);

  return {
    textures: {
      oak: finalizeCardTexture(oakCanvas),
      pine: finalizeCardTexture(pineCanvas),
      birch: finalizeCardTexture(birchCanvas),
    },
    canvases: {
      oak: oakCanvas,
      pine: pineCanvas,
      birch: birchCanvas,
    },
  };
}

function makeRockCluster(
  radius: number,
  detail: number,
  sx: number,
  sy: number,
  sz: number,
  ox: number,
  oy: number,
  oz: number,
  colTop: [number, number, number],
  colBot: [number, number, number],
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len;
    const uy = y / len;
    const uz = z / len;
    const n = hashNoise(Math.round(x * 36), Math.round(y * 36) + seed, Math.round(z * 36)) - 0.5;
    const wave = Math.sin(ux * 3.4 + seed) * Math.cos(uz * 3.1 - seed) * 0.14;
    const facet = Math.cos(ux * 6.2 - uz * 5.0 + seed) * 0.065;
    const k = 1 + 0.22 * n + wave + facet;
    x *= k * sx;
    // Slightly flatten bottom so boulder seats organically into meadow turf
    y *= k * sy * (uy < 0 ? 0.65 : 1.0);
    z *= k * sz;
    pos.setXYZ(i, x + ox, y + oy, z + oz);
    const ao = Math.max(0.32, Math.min(1, 0.44 + 0.66 * (uy + 0.45)));
    const mix = Math.max(0, Math.min(1, 0.44 + 0.56 * uy)) * ao;
    col[i * 3] = colBot[0] + (colTop[0] - colBot[0]) * mix;
    col[i * 3 + 1] = colBot[1] + (colTop[1] - colBot[1]) * mix;
    col[i * 3 + 2] = colBot[2] + (colTop[2] - colBot[2]) * mix;
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute('uv');
  return geo.index ? geo.toNonIndexed() : geo;
}

function colorizeGeo(
  geo: THREE.BufferGeometry,
  colorFn: (y: number) => [number, number, number],
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIdx.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = colorFn(pos.getY(i));
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(col, 3));
  nonIdx.deleteAttribute('uv');
  return nonIdx;
}

function makeTrunk(
  rBot: number,
  rTop: number,
  h: number,
  segs: number,
  botCol: [number, number, number],
  topCol: [number, number, number] = botCol,
  crook = 0.0,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 5, true);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const yNorm = (pos.getY(i) + h / 2) / h;
    let x = pos.getX(i);
    let z = pos.getZ(i);
    // Subtle organic root buttress flare near ground so trunks feel firmly planted
    if (yNorm < 0.14) {
      const flare = 1 + Math.pow(1 - yNorm / 0.14, 1.35) * 0.34;
      x *= flare;
      z *= flare;
    }
    if (crook > 0) {
      x += Math.sin(yNorm * Math.PI * 1.35) * crook;
      z += Math.cos(yNorm * Math.PI * 1.1) * crook * 0.55 - crook * 0.55;
    }
    pos.setX(i, x);
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  geo.translate(0, h / 2, 0);
  return colorizeGeo(geo, (y) => {
    const t = Math.max(0, Math.min(1, y / h));
    const rootAo = 0.52 + 0.48 * Math.min(1, y / Math.max(0.85, h * 0.14));
    return [
      (botCol[0] + (topCol[0] - botCol[0]) * t) * rootAo,
      (botCol[1] + (topCol[1] - botCol[1]) * t) * rootAo,
      (botCol[2] + (topCol[2] - botCol[2]) * t) * rootAo,
    ];
  });
}

function makeBranch(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  r0: number,
  r1: number,
  col: [number, number, number],
  segs = 5,
): THREE.BufferGeometry {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  const geo = new THREE.CylinderGeometry(r1, r0, len, segs, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(dx / len, dy / len, dz / len),
  );
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  return colorizeGeo(geo, () => col);
}

/**
 * Create a single slightly-cupped alpha-tested foliage quad with smooth spherical outward normals
 * centered on the crown core so overcast light wraps naturally without harsh flat-card creases.
 */
function makeLeafCard(
  w: number,
  h: number,
  cx: number,
  cy: number,
  cz: number,
  rotX: number,
  rotY: number,
  rotZ: number,
  crownCenter: [number, number, number],
  crownRadiusY: number,
  brightMul = 1.0,
): THREE.BufferGeometry {
  // Single 2-triangle quad per card with smooth spherical outward normals (4x fewer tris than 2x2)
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const euler = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(euler);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);

  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const p = nonIdx.getAttribute('position');
  const n = nonIdx.getAttribute('normal');
  const col = new Float32Array(p.count * 3);

  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    // Outward spherical normal biased gently upward for soft overcast dome lighting
    const dx = vx - crownCenter[0];
    const dy = (vy - (crownCenter[1] - crownRadiusY * 0.35)) / Math.max(0.6, crownRadiusY * 0.65);
    const dz = vz - crownCenter[2];
    const nl = Math.hypot(dx, dy + 0.45, dz) || 1;
    n.setXYZ(i, dx / nl, (dy + 0.45) / nl, dz / nl);

    // Subtle vertical crown AO (textures carry real olive/brown hues; vertex color modulates shading only)
    const hNorm = Math.max(0, Math.min(1, (vy - (crownCenter[1] - crownRadiusY)) / (crownRadiusY * 2)));
    const radDist = Math.hypot(vx - crownCenter[0], vz - crownCenter[2]);
    const outerAO = Math.min(1.08, 0.72 + radDist * 0.12);
    const shade = (0.54 + 0.62 * hNorm) * outerAO * brightMul;
    col[i * 3] = shade * (0.98 + 0.04 * hNorm);
    col[i * 3 + 1] = shade * 1.01;
    col[i * 3 + 2] = shade * (0.94 + 0.04 * (1 - hNorm));
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return nonIdx;
}

/** Scatter a layered shell of tilted alpha-tested foliage cards forming an airy natural crown. */
function makeCanopyCardCloud(
  cards: number,
  center: [number, number, number],
  rx: number,
  ry: number,
  rz: number,
  cardW: number,
  cardH: number,
  seed: number,
  flatBias = 0.0,
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) {
    const u = (i + 0.5) / cards;
    const phi = i * 2.3999632 + seed * 1.7;
    const r = Math.sqrt(u) * (0.35 + 0.65 * hashNoise(i, seed, 1));
    const elev = (hashNoise(i, seed, 2) - 0.5) * 2.0;
    const cx = center[0] + Math.cos(phi) * rx * r;
    const cy = center[1] + elev * ry * (1.0 - r * 0.25);
    const cz = center[2] + Math.sin(phi) * rz * r;
    const tiltBase = flatBias > 0 ? Math.PI * 0.5 - (0.32 + 0.42 * hashNoise(i, seed, 3)) * (1 - flatBias * 0.45) : (hashNoise(i, seed, 3) - 0.5) * 1.35;
    const rotX = i % 3 === 0 ? (hashNoise(i, seed, 4) - 0.5) * 0.55 : tiltBase * (hashNoise(i, seed, 8) > 0.5 ? 1 : -1);
    const rotY = phi + (hashNoise(i, seed, 5) - 0.5) * 0.9;
    const rotZ = (hashNoise(i, seed, 6) - 0.5) * 0.65;
    const sc = 0.84 + 0.42 * hashNoise(i, seed, 7);
    const lum = 0.88 + 0.24 * hashNoise(i, seed, 9);
    out.push(makeLeafCard(cardW * sc, cardH * sc, cx, cy, cz, rotX, rotY, rotZ, center, Math.max(ry, cardH * 0.6), lum));
  }
  return out;
}

interface TreePrototype {
  solidNear: THREE.BufferGeometry | null;
  solidFar: THREE.BufferGeometry | null;
  leafNear: THREE.BufferGeometry | null;
  leafFar: THREE.BufferGeometry | null;
  leafKind: LeafCardKind | null;
}

function buildTreePrototypes(): TreePrototype[] {
  // 0: Deciduous Oak / Hornbeam (furrowed dark trunk, crooked spreading limbs, airy alpha-card crown)
  const oakSolidNear = mergeGeometries([
    makeTrunk(0.32, 0.14, 4.4, 7, BARK_OAK, BARK_OAK, 0.11),
    makeBranch(0, 2.65, 0, 1.65, 4.75, 0.65, 0.12, 0.045, BARK_OAK),
    makeBranch(0, 2.85, 0, -1.42, 4.9, -0.82, 0.11, 0.042, BARK_OAK),
    makeBranch(0, 3.15, 0, 0.35, 5.25, -1.35, 0.095, 0.038, BARK_OAK),
    makeBranch(0, 3.35, 0, -0.45, 5.55, 1.18, 0.09, 0.035, BARK_OAK),
    makeBranch(0.9, 3.8, 0.35, 2.05, 5.15, -0.25, 0.055, 0.022, BARK_OAK, 4),
    makeBranch(-0.75, 3.95, -0.42, -1.85, 5.35, 0.35, 0.052, 0.02, BARK_OAK, 4),
  ]);
  const oakSolidFar = makeTrunk(0.27, 0.13, 4.1, 4, BARK_OAK, BARK_OAK, 0.06);
  const oakLeafNear = mergeGeometries([
    ...makeCanopyCardCloud(11, [0, 5.8, 0], 2.25, 1.6, 2.15, 3.45, 3.1, 11, 0.15),
    makeLeafCard(3.6, 3.3, 0.1, 6.9, 0.1, Math.PI * 0.42, 0.4, 0.1, [0, 5.8, 0], 2.2, 1.08),
  ]);
  const oakLeafFar = mergeGeometries([
    makeLeafCard(5.9, 5.0, 0, 5.7, 0, 0, 0, 0, [0, 5.7, 0], 2.5, 1.0),
    makeLeafCard(5.9, 5.0, 0, 5.7, 0, 0, Math.PI / 3, 0, [0, 5.7, 0], 2.5, 1.0),
    makeLeafCard(5.9, 5.0, 0, 5.7, 0, 0, (2 * Math.PI) / 3, 0, [0, 5.7, 0], 2.5, 1.0),
  ]);

  // 1: Tall Polish Scots Pine — signature photo look!
  // Bare tall fissured reddish-brown trunk, 7 dry lower/mid branch stubs + tiny twigs, ragged flat-topped umbrella crown
  const pineSolidNear = mergeGeometries([
    makeTrunk(0.25, 0.095, 12.1, 7, BARK_PINE_BOT, BARK_PINE_TOP, 0.12),
    // Characteristic dry dead lower/mid branch stubs + forked twigs silhouetted against pale sky
    makeBranch(0, 4.1, 0, 0.72, 4.18, 0.24, 0.032, 0.01, BARK_PINE_TWIG, 4),
    makeBranch(0, 5.25, 0, -0.82, 5.18, -0.2, 0.034, 0.01, BARK_PINE_TWIG, 4),
    makeBranch(-0.45, 5.21, -0.11, -0.78, 5.42, 0.16, 0.016, 0.007, BARK_PINE_TWIG, 3),
    makeBranch(0, 6.35, 0, 0.64, 6.42, -0.46, 0.031, 0.01, BARK_PINE_TWIG, 4),
    makeBranch(0, 7.4, 0, -0.76, 7.56, 0.38, 0.035, 0.011, BARK_PINE_TWIG, 4),
    makeBranch(0, 8.35, 0, 0.96, 8.58, 0.28, 0.042, 0.013, BARK_PINE_TWIG, 4),
    makeBranch(0.55, 8.48, 0.16, 1.02, 8.32, -0.22, 0.018, 0.008, BARK_PINE_TWIG, 3),
    makeBranch(0, 9.2, 0, -0.92, 9.48, -0.45, 0.046, 0.014, BARK_PINE_TOP, 4),
    // Upper living forked limbs supporting the flat-topped umbrella crown
    makeBranch(0, 10.05, 0, 1.65, 11.15, 0.55, 0.072, 0.026, BARK_PINE_TOP, 4),
    makeBranch(0, 10.35, 0, -1.52, 11.42, -0.62, 0.068, 0.024, BARK_PINE_TOP, 4),
    makeBranch(0, 10.8, 0, 0.42, 11.88, -1.48, 0.062, 0.022, BARK_PINE_TOP, 4),
    makeBranch(0, 10.95, 0, -0.36, 11.96, 1.38, 0.058, 0.02, BARK_PINE_TOP, 4),
  ]);
  const pineSolidFar = makeTrunk(0.22, 0.1, 11.8, 4, BARK_PINE_BOT, BARK_PINE_TOP, 0.06);
  const pineLeafNear = mergeGeometries([
    // Flat-topped ragged layered umbrella crown with sky gaps peeking through
    ...makeCanopyCardCloud(10, [0, 12.15, 0], 2.45, 0.92, 2.35, 3.85, 2.45, 29, 0.85),
    // Two wider side shelf boughs echoing real mature Pinus sylvestris
    makeLeafCard(3.25, 2.05, 1.85, 11.2, 0.65, Math.PI * 0.44, 0.3, -0.14, [0, 12.15, 0], 1.4, 0.96),
    makeLeafCard(3.1, 1.95, -1.7, 11.45, -0.68, Math.PI * 0.46, 2.4, 0.12, [0, 12.15, 0], 1.4, 0.94),
  ]);
  const pineLeafFar = mergeGeometries([
    makeLeafCard(6.4, 3.1, 0, 12.05, 0, 0, 0, 0, [0, 12.05, 0], 1.5, 1.0),
    makeLeafCard(6.4, 3.1, 0, 12.05, 0, 0, Math.PI / 3, 0, [0, 12.05, 0], 1.5, 1.0),
    makeLeafCard(6.4, 3.1, 0, 12.05, 0, 0, (2 * Math.PI) / 3, 0, [0, 12.05, 0], 1.5, 1.0),
  ]);

  // 2: Silver Birch (slender chalk-white trunk with high-contrast black lenticel bands + airy weeping leaf crown)
  const birchSolidNear = mergeGeometries([
    makeTrunk(0.155, 0.055, 9.2, 6, BARK_BIRCH, BARK_BIRCH, 0.14),
    makeBranch(0, 4.7, 0, 0.88, 6.15, 0.32, 0.042, 0.015, BARK_BIRCH, 4),
    makeBranch(0, 5.4, 0, -0.82, 6.85, -0.36, 0.04, 0.014, BARK_BIRCH, 4),
    makeBranch(0, 6.3, 0, 0.28, 7.65, -0.78, 0.032, 0.012, BARK_BIRCH, 4),
    makeBranch(0, 6.9, 0, -0.32, 8.2, 0.68, 0.028, 0.011, BARK_BIRCH, 4),
  ]);
  const birchSolidFar = makeTrunk(0.135, 0.055, 8.8, 4, BARK_BIRCH, BARK_BIRCH, 0.07);
  const birchLeafNear = mergeGeometries(
    makeCanopyCardCloud(10, [0, 7.75, 0], 1.48, 2.4, 1.42, 2.75, 3.25, 43, 0.0),
  );
  const birchLeafFar = mergeGeometries([
    makeLeafCard(3.9, 5.5, 0, 7.65, 0, 0, 0, 0, [0, 7.65, 0], 2.7, 1.0),
    makeLeafCard(3.9, 5.5, 0, 7.65, 0, 0, Math.PI / 2, 0, [0, 7.65, 0], 2.7, 1.0),
  ]);

  // 3: Norway Spruce (dark central spire trunk + tiered drooping radiating alpha-tested pine boughs)
  const spruceSolidNear = makeTrunk(0.21, 0.04, 9.6, 5, BARK_SPRUCE, BARK_SPRUCE, 0.03);
  const spruceSolidFar = makeTrunk(0.18, 0.05, 9.2, 4, BARK_SPRUCE, BARK_SPRUCE, 0.0);
  const spruceCardsNear: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 2.35, r: 1.55, w: 2.8, h: 2.05, n: 4 },
    { y: 4.05, r: 1.28, w: 2.45, h: 1.9, n: 4 },
    { y: 5.7, r: 0.98, w: 2.1, h: 1.75, n: 3 },
    { y: 7.3, r: 0.65, w: 1.7, h: 1.55, n: 3 },
  ];
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let i = 0; i < tier.n; i++) {
      const a = (i / tier.n) * Math.PI * 2 + t * 0.78;
      const cx = Math.cos(a) * tier.r * 0.58;
      const cz = Math.sin(a) * tier.r * 0.58;
      spruceCardsNear.push(
        makeLeafCard(
          tier.w,
          tier.h,
          cx,
          tier.y,
          cz,
          Math.PI * 0.33,
          -a + Math.PI * 0.5,
          0,
          [0, 5.4, 0],
          4.2,
          0.86 + t * 0.055,
        ),
      );
    }
  }
  spruceCardsNear.push(
    makeLeafCard(1.5, 2.1, 0, 8.95, 0, 0, 0, 0, [0, 5.4, 0], 4.2, 1.05),
    makeLeafCard(1.5, 2.1, 0, 8.95, 0, 0, Math.PI * 0.5, 0, [0, 5.4, 0], 4.2, 1.05),
  );
  const spruceLeafNear = mergeGeometries(spruceCardsNear);
  const spruceLeafFar = mergeGeometries([
    makeLeafCard(4.3, 7.6, 0, 5.3, 0, 0, 0, 0, [0, 5.3, 0], 3.8, 0.94),
    makeLeafCard(4.3, 7.6, 0, 5.3, 0, 0, Math.PI / 2, 0, [0, 5.3, 0], 3.8, 0.94),
  ]);

  // 4: Low Woodland Shrub / Bush (airy layered leafy sprays, zero solid blob)
  const shrubLeafNear = mergeGeometries(
    makeCanopyCardCloud(5, [0, 0.62, 0], 0.65, 0.34, 0.62, 1.68, 1.32, 67, 0.28),
  );
  const shrubLeafFar = mergeGeometries([
    makeLeafCard(2.15, 1.45, 0, 0.58, 0, 0, 0, 0, [0, 0.58, 0], 0.85, 0.95),
    makeLeafCard(2.15, 1.45, 0, 0.58, 0, 0, Math.PI * 0.5, 0, [0, 0.58, 0], 0.85, 0.95),
  ]);

  // 5: Mossy Granite Meadow Boulder (embedded firmly into turf with dark base AO + companion stone)
  const rockNear = mergeGeometries([
    makeRockCluster(0.92, 2, 1.38, 0.66, 1.12, 0, 0.22, 0, ROCK_TOP, ROCK_BOT, 13),
    makeRockCluster(0.38, 1, 1.22, 0.58, 0.96, 0.96, 0.06, 0.42, ROCK_TOP, ROCK_BOT, 31),
  ]);
  const rockFar = makeRockCluster(0.9, 1, 1.36, 0.66, 1.1, 0, 0.22, 0, ROCK_TOP, ROCK_BOT, 14);

  return [
    { solidNear: oakSolidNear, solidFar: oakSolidFar, leafNear: oakLeafNear, leafFar: oakLeafFar, leafKind: 'oak' },
    { solidNear: pineSolidNear, solidFar: pineSolidFar, leafNear: pineLeafNear, leafFar: pineLeafFar, leafKind: 'pine' },
    { solidNear: birchSolidNear, solidFar: birchSolidFar, leafNear: birchLeafNear, leafFar: birchLeafFar, leafKind: 'birch' },
    { solidNear: spruceSolidNear, solidFar: spruceSolidFar, leafNear: spruceLeafNear, leafFar: spruceLeafFar, leafKind: 'pine' },
    { solidNear: null, solidFar: null, leafNear: shrubLeafNear, leafFar: shrubLeafFar, leafKind: 'oak' },
    { solidNear: rockNear, solidFar: rockFar, leafNear: null, leafFar: null, leafKind: null },
  ];
}

function createLeafCardMaterial(
  tex: THREE.CanvasTexture,
  uniforms: SharedUniforms,
  cacheTag: string,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    vertexColors: true,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.91,
    metalness: 0.0,
    envMapIntensity: 0.52,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.time;
    shader.uniforms.uWind = uniforms.wind;
    shader.uniforms.uSunDir = uniforms.sunDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWind;
uniform vec3 uSunDir;
varying float vLeafH;
varying vec3 vLeafSunView;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLeafH = clamp((position.y - 0.8) * 0.16, 0.0, 1.0);
vLeafSunView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
#ifdef USE_INSTANCING
float wPh = uTime * 1.2 + instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.13;
float wK = max(0.0, position.y - 0.5) * 0.036 * uWind;
transformed.x += (sin(wPh) + 0.35 * sin(wPh * 2.5 + position.y * 0.9 + position.z)) * wK;
transformed.z += (cos(wPh * 0.82) + 0.3 * sin(wPh * 2.9 + position.x * 1.6)) * wK * 0.78;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vLeafH;
varying vec3 vLeafSunView;`,
      )
      .replace(
        '#include <alphatest_fragment>',
        `// Preserve silhouette density across distant mip levels so horizon pines never thin away
float mipBoost = 1.0 + clamp((length(vViewPosition) - 38.0) * 0.0038, 0.0, 0.62);
diffuseColor.a *= mipBoost;
#include <alphatest_fragment>`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
// Gentle neutral-olive overcast canopy translucency (no neon-yellow blowouts)
vec3 lViewDir = normalize(vViewPosition);
float lSss = pow(clamp(dot(lViewDir, -vLeafSunView), 0.0, 1.0), 3.0) * vLeafH;
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.92, 0.96, 0.72) * (lSss * 0.065);`,
      );
  };
  mat.customProgramCacheKey = () => `chelmek_veg_leaf_v4_${cacheTag}`;
  return mat;
}

interface PhotoBillboardUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uAtlas: { value: THREE.DataArrayTexture };
  uTime: { value: number };
  uWind: { value: number };
  uCamPos: { value: THREE.Vector3 };
  uKeyCol: { value: THREE.Color };
  uHemiSky: { value: THREE.Color };
  uHemiGnd: { value: THREE.Color };
  uNight: { value: number };
  uFogCol: { value: THREE.Color };
  uFogDen: { value: number };
  uFadeStart: { value: number };
  uFadeEnd: { value: number };
  uSwayAmt: { value: number };
}

function createChunkPhotoFloraMaterial(
  atlas: THREE.DataArrayTexture,
  uniforms: SharedUniforms,
  fadeStart: number,
  fadeEnd: number,
  swayAmt: number,
): { mat: THREE.ShaderMaterial; u: PhotoBillboardUniforms } {
  const u: PhotoBillboardUniforms = {
    uAtlas: { value: atlas },
    uTime: uniforms.time,
    uWind: uniforms.wind,
    uCamPos: { value: new THREE.Vector3() },
    uKeyCol: { value: new THREE.Color(0xf7dfc2) },
    uHemiSky: { value: new THREE.Color(0xc2cad2) },
    uHemiGnd: { value: new THREE.Color(0x414830) },
    uNight: uniforms.night,
    uFogCol: { value: new THREE.Color(0xbab7ae) },
    uFogDen: { value: 0.00045 },
    uFadeStart: { value: fadeStart },
    uFadeEnd: { value: fadeEnd },
    uSwayAmt: { value: swayAmt },
  };
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: u,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      precision highp float;
      in vec4 aPosScale;   // xyz = world base position, w = width
      in vec4 aMeta;       // x = height, y = atlas slice, z = tint/hash [0..1], w = maxDist override (0=use default)

      uniform float uTime;
      uniform float uWind;
      uniform vec3 uCamPos;
      uniform float uFogDen;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      uniform float uSwayAmt;

      out vec2 vUv;
      out float vSlice;
      out float vTint;
      out float vFog;
      out float vDist;

      void main() {
        vec3 base = aPosScale.xyz;
        vec2 toCam = uCamPos.xz - base.xz;
        float dist = length(toCam);
        float maxD = aMeta.w > 1.0 ? aMeta.w : uFadeEnd;
        float startD = aMeta.w > 1.0 ? aMeta.w * 0.58 : uFadeStart;
        float keepProb = 1.0 - smoothstep(startD, maxD, dist);
        if (dist > maxD || aMeta.z > keepProb) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        // Cylindrical horizontal billboard so trees/shrubs/reeds/mushrooms always stay upright
        vec2 fwd = dist > 0.001 ? toCam / dist : vec2(0.0, 1.0);
        vec3 right = vec3(fwd.y, 0.0, -fwd.x);
        float w = aPosScale.w;
        float h = aMeta.x;
        // Shrink smoothly just before distance pop-out
        float edgeScl = smoothstep(maxD, max(startD, maxD - 18.0), dist);
        float ph = uTime * 1.18 + base.x * 0.13 + base.z * 0.11;
        float sway = uv.y * uv.y * uWind * uSwayAmt * min(h, 9.0) * (sin(ph) * 0.72 + sin(ph * 2.1 + aMeta.z * 12.0) * 0.28);
        vec3 wp = base + right * (position.x * w * edgeScl + sway) + vec3(0.0, position.y * h * edgeScl, sway * 0.35);

        float flipX = step(0.5, fract(aMeta.z * 37.13));
        vUv = vec2(mix(uv.x, 1.0 - uv.x, flipX), uv.y);
        vSlice = aMeta.y;
        vTint = aMeta.z;
        vDist = dist;
        float fTerm = uFogDen * dist;
        vFog = clamp(1.0 - exp(-fTerm * fTerm), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      precision highp sampler2DArray;

      uniform sampler2DArray uAtlas;
      uniform vec3 uKeyCol;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGnd;
      uniform float uNight;
      uniform vec3 uFogCol;

      in vec2 vUv;
      in float vSlice;
      in float vTint;
      in float vFog;
      in float vDist;

      out vec4 fragColor;
      #define gl_FragColor fragColor

      void main() {
        if (vUv.x < 0.035 || vUv.x > 0.965 || vUv.y < 0.02 || vUv.y > 0.965) discard;
        vec4 tex = texture(uAtlas, vec3(vUv, floor(vSlice + 0.5)));
        if (tex.a < 0.48) discard;

        // Subtle documentary Central-European olive-earth per-instance variation
        float warm = fract(vTint * 19.7);
        vec3 varCol = vec3(0.84 + 0.20 * warm, 0.88 + 0.18 * vTint, 0.80 + 0.16 * (1.0 - warm));
        vec3 albedo = tex.rgb * varCol * (0.80 + 0.28 * vTint);

        float hemiMix = clamp(vUv.y * 0.86 + 0.14, 0.0, 1.0);
        vec3 hemi = mix(uHemiGnd, uHemiSky, hemiMix);
        // Grounded dark contact AO near roots/soil matching GTAO mood
        float baseAo = mix(0.46, 1.0, smoothstep(0.0, 0.26, vUv.y));
        vec3 lit = albedo * (hemi * 0.68 + uKeyCol * 0.42) * baseAo;
        lit = mix(lit, lit * vec3(0.38, 0.48, 0.72), uNight * 0.68);
        vec3 outCol = mix(lit, uFogCol, vFog);
        fragColor = vec4(outCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return { mat, u };
}

function buildPhotoBillboardMesh(
  baseQuad: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  data: number[],
): THREE.InstancedMesh {
  const count = Math.floor(data.length / 8);
  const geo = baseQuad.clone();
  const posScale = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const o = i * 8;
    const x = data[o], y = data[o + 1], z = data[o + 2];
    const w = data[o + 3], h = data[o + 4];
    posScale[i * 4] = x;
    posScale[i * 4 + 1] = y;
    posScale[i * 4 + 2] = z;
    posScale[i * 4 + 3] = w;
    meta[i * 4] = h;
    meta[i * 4 + 1] = data[o + 5];
    meta[i * 4 + 2] = data[o + 6];
    meta[i * 4 + 3] = data[o + 7];
    const hw = w * 0.6;
    if (x - hw < minX) minX = x - hw;
    if (x + hw > maxX) maxX = x + hw;
    if (y < minY) minY = y;
    if (y + h > maxY) maxY = y + h;
    if (z - hw < minZ) minZ = z - hw;
    if (z + hw > maxZ) maxZ = z + hw;
  }
  geo.setAttribute('aPosScale', new THREE.InstancedBufferAttribute(posScale, 4));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  geo.boundingSphere = new THREE.Sphere();
  geo.boundingBox.getBoundingSphere(geo.boundingSphere);

  const im = new THREE.InstancedMesh(geo, mat, count);
  im.castShadow = false;
  im.receiveShadow = false;
  im.visible = false;
  im.matrixAutoUpdate = false;
  im.updateMatrix();
  im.userData.gtaoIgnore = true;
  return im;
}

export interface VegetationSystem {
  group: THREE.Group;
  count: number;
  photoCount: number;
  speciesCount: number;
  update: (camX: number, camZ: number) => void;
  setDistances: (near: number, far: number) => void;
  setLight: (keyHex: number, keyInt: number, hemiSkyHex: number, hemiGndHex: number, night: number) => void;
  setFog: (fogHex: number, fogDensity: number) => void;
  upgradeTreeCard: (kind: 'oak' | 'pine' | 'birch', rgba: Uint8ClampedArray, size: number) => void;
  push: (x: number, z: number, radius: number, out: [number, number]) => boolean;
  countRoadOverlaps: () => number;
  dispose: () => void;
}

export function buildInstancedVegetation(
  world: ChelmekWorldData,
  terrain: ChelmekTerrain,
  uniforms: SharedUniforms,
  opts: { near: number; far: number; density: number },
  natureAtlases?: NaturePhotoAtlases,
): VegetationSystem {
  const chunkMap = new Map<number, number[][]>();
  const photoMacroMap = new Map<number, number[]>();
  const photoLowMap = new Map<number, number[]>();
  const VEG_CHUNK_SIZE = 224;
  const chunkKey = (x: number, z: number) =>
    (Math.floor(x / VEG_CHUNK_SIZE) + 128) * 512 + Math.floor(z / VEG_CHUNK_SIZE) + 128;
  let totalCount = 0;
  let photoCount = 0;
  let roadOverlapCount = 0;

  const blockedSurf: Record<number, number> = {
    [Surf.BUILDING]: 1,
    [Surf.ROAD]: 1,
    [Surf.WALK]: 1,
    [Surf.RAIL]: 1,
    [Surf.DIRT]: 1,
    [Surf.WATER]: 1,
    [Surf.PARKING]: 1,
    [Surf.SHOULDER]: 1,
  };
  const naturalSurf: Record<number, number> = {
    [Surf.FOREST]: 1,
    [Surf.MEADOW]: 1,
    [Surf.FIELD]: 1,
    [Surf.SCRUB]: 1,
    [Surf.GRASS]: 1,
  };
  const clearAround = (x: number, z: number, r: number) =>
    !(
      blockedSurf[terrain.surf(x, z)] ||
      blockedSurf[terrain.surf(x + r, z)] ||
      blockedSurf[terrain.surf(x - r, z)] ||
      blockedSurf[terrain.surf(x, z + r)] ||
      blockedSurf[terrain.surf(x, z - r)]
    );

  const addInst = (kind: number, x: number, z: number, scale: number, forceClearCheck = true) => {
    if (x < -2595 || x > 2795 || z < -4135 || z > 4195) return;
    if (forceClearCheck) {
      const clearance = terrain.roadClearanceAt(x, z);
      const minClear = kind === 4 || kind === 5 ? 0.55 : 1.15;
      if (clearance < minClear || blockedSurf[terrain.surf(x, z)]) return;
    }
    if (terrain.roadClearanceAt(x, z) <= 0.01 || blockedSurf[terrain.surf(x, z)]) {
      roadOverlapCount++;
    }
    const k = chunkKey(x, z);
    let buckets = chunkMap.get(k);
    if (!buckets) {
      buckets = [[], [], [], [], [], []];
      chunkMap.set(k, buckets);
    }
    buckets[kind].push(x, terrain.h(x, z) - 0.12, z, scale, hashNoise(Math.round(x * 7), Math.round(z * 3), 5) * Math.PI * 2);
    totalCount++;
  };

  const addPhotoInst = (
    target: Map<number, number[]>,
    x: number,
    z: number,
    w: number,
    h: number,
    slice: number,
    tint: number,
    minClear: number,
    maxDist = 0,
    sinkY = 0.08,
  ) => {
    if (!natureAtlases) return;
    if (x < -2595 || x > 2795 || z < -4135 || z > 4195) return;
    if (blockedSurf[terrain.surf(x, z)] || terrain.roadClearanceAt(x, z) < minClear) return;
    const k = chunkKey(x, z);
    let arr = target.get(k);
    if (!arr) {
      arr = [];
      target.set(k, arr);
    }
    arr.push(x, terrain.h(x, z) - sinkY, z, w, h, slice, tint, maxDist);
    photoCount++;
    totalCount++;
  };

  // Curated biome slice lists matching verified Wikimedia Commons catalog (shrubs/ferns: macro 15..22, reeds/mushrooms: ground 4..6, 18..22)
  // All mature & secondary trees use slender 3D trunks + multi-card airy crowns upgraded with real Wikimedia leaf/needle photos (zero square cards!).
  const forestShrubs = [15, 16, 18, 19, 20, 21, 22, 22];
  const scrubShrubs = [15, 16, 17, 18, 19, 20, 21];
  const parkShrubs = [15, 16, 17, 18, 19, 22];
  const allotShrubs = [15, 16, 17, 19, 21];
  const yardShrubs = [16, 17, 18, 19];
  const reeds = [4, 4, 5, 6];
  const mushrooms = [18, 19, 20, 21, 22];

  const step = 6;
  const pick = (arr: number[], r: number) => arr[Math.min(arr.length - 1, (r * arr.length) | 0)];
  for (let z = -4140 + step; z < 4200 - step; z += step) {
    for (let x = -2600 + step; x < 2800 - step; x += step) {
      const wx = x + (hashNoise(x, z, 1) - 0.5) * step * 0.9;
      const wz = z + (hashNoise(x, z, 2) - 0.5) * step * 0.9;
      const s = terrain.surf(wx, wz);
      if (s === Surf.FARM || s === Surf.ROAD || s === Surf.BUILDING || s === Surf.WATER || s === Surf.SHOULDER || s === Surf.WALK) continue;
      if (terrain.roadClearanceAt(wx, wz) < 0.7) continue;
      const r3 = hashNoise(x, z, 3);
      const r4 = hashNoise(x, z, 4);
      const r8 = hashNoise(x, z, 8);
      const sc = 0.78 + 0.58 * hashNoise(x, z, 6);

      if (s === Surf.FOREST) {
        if (r3 < 0.58 * opts.density && clearAround(wx, wz, 2.3)) {
          addInst(r4 < 0.54 ? 1 : r4 < 0.76 ? 2 : r4 < 0.90 ? 0 : 3, wx, wz, sc);
        } else if (r8 > 0.986 && clearAround(wx, wz, 1.5)) {
          addInst(5, wx, wz, 0.6 + r4 * 1.2);
        }
        // Rich secondary 3D saplings + real-photo understory shrubs, ferns & forest mushrooms (zero flat square tree quads)
        if (natureAtlases) {
          for (let sub = 0; sub < 3; sub++) {
            const sr = hashNoise(x + sub * 17, z - sub * 11, 41 + sub);
            if (sr > (sub === 0 ? 0.56 : 0.44) * opts.density + 0.14) continue;
            const px = x + (hashNoise(x, z, 51 + sub * 3) - 0.5) * step * 1.05;
            const pz = z + (hashNoise(x, z, 52 + sub * 3) - 0.5) * step * 1.05;
            const pKind = hashNoise(x, z, 53 + sub * 3);
            const tint = hashNoise(x + sub * 7, z, 71 + sub);
            if (sub === 0 && pKind < 0.30) {
              if (!clearAround(px, pz, 2.3)) continue;
              const tKind = pKind < 0.11 ? 1 : pKind < 0.19 ? 2 : pKind < 0.25 ? 0 : 3;
              addInst(tKind, px, pz, 0.58 + tint * 0.52);
            } else {
              const sl = pick(forestShrubs, hashNoise(x, z, 89 + sub));
              const isFern = sl === 22;
              const h = isFern ? 0.65 + tint * 0.55 : 1.05 + tint * 1.45;
              const w = h * (isFern ? 1.38 : 1.18);
              addPhotoInst(photoMacroMap, px, pz, w, h, sl, tint, 1.0, isFern ? 185 : 310, 0.1);
            }
          }
          // Real-photo forest-floor mushrooms (5 Polish species, quiet small clusters)
          if (r8 < 0.30) {
            const mx = x + (hashNoise(x, z, 97) - 0.5) * step * 0.9;
            const mz = z + (hashNoise(x, z, 99) - 0.5) * step * 0.9;
            const sl = pick(mushrooms, hashNoise(x, z, 101));
            const tint = hashNoise(x, z, 103);
            const mh = 0.22 + tint * 0.16;
            addPhotoInst(photoLowMap, mx, mz, mh * 1.15, mh, sl, tint, 1.0, 95, 0.02);
          }
        }
      } else if (s === Surf.SCRUB) {
        if (r3 < 0.3 && clearAround(wx, wz, 1.6)) addInst(4, wx, wz, sc);
        else if (r3 < 0.42 && clearAround(wx, wz, 2.4)) addInst(r4 < 0.65 ? 2 : 0, wx, wz, sc * 0.78);
        if (natureAtlases) {
          for (let sub = 0; sub < 3; sub++) {
            if (hashNoise(x, z, 111 + sub) > 0.46) continue;
            const px = x + (hashNoise(x, z, 115 + sub * 2) - 0.5) * step;
            const pz = z + (hashNoise(x, z, 116 + sub * 2) - 0.5) * step;
            const tint = hashNoise(x + sub * 5, z, 123);
            if (sub === 0 && hashNoise(x, z, 127) < 0.2 && clearAround(px, pz, 2.2)) {
              addInst(tint < 0.55 ? 2 : 0, px, pz, 0.56 + tint * 0.36);
            } else {
              const sl = pick(scrubShrubs, hashNoise(x, z, 129 + sub));
              const h = 1.0 + tint * 1.45;
              addPhotoInst(photoMacroMap, px, pz, h * 1.2, h, sl, tint, 1.1, 300, 0.12);
            }
          }
        }
      } else if (s === Surf.YARD) {
        if (r3 < 0.11 && clearAround(wx, wz, 3.5)) addInst(r4 < 0.38 ? 0 : r4 < 0.65 ? 3 : r4 < 0.8 ? 2 : 4, wx, wz, sc * 0.85);
        if (natureAtlases && r3 > 0.12 && r3 < 0.24 && clearAround(wx, wz, 2.2)) {
          const sl = pick(yardShrubs, r4);
          const h = 0.95 + r8 * 0.95;
          addPhotoInst(photoMacroMap, wx, wz, h * 1.18, h, sl, r8, 1.5, 240, 0.1);
        }
      } else if (s === Surf.PARK || s === Surf.CEMETERY) {
        if (r3 < 0.26 && clearAround(wx, wz, 2.8)) addInst(r4 < 0.55 ? 0 : r4 < 0.8 ? 2 : r4 < 0.92 ? 3 : 1, wx, wz, sc);
        if (natureAtlases && r3 > 0.28 && r3 < 0.56) {
          const sl = pick(parkShrubs, r8);
          const h = 0.95 + r8 * 1.15;
          addPhotoInst(photoMacroMap, wx, wz, h * 1.2, h, sl, r8, 1.4, 260, 0.12);
        }
      } else if (s === Surf.ALLOT) {
        if (r3 < 0.28 && clearAround(wx, wz, 2.4)) addInst(r4 < 0.62 ? 0 : 4, wx, wz, r4 < 0.62 ? 0.54 + r8 * 0.18 : 0.9);
        if (natureAtlases && r3 > 0.3 && r3 < 0.66) {
          const sl = pick(allotShrubs, r4);
          const h = 0.95 + r8 * 1.0;
          addPhotoInst(photoMacroMap, wx, wz, h * 1.18, h, sl, r8, 1.2, 245, 0.1);
        }
      } else if (s === Surf.WETLAND) {
        if (r3 < 0.18 && clearAround(wx, wz, 2.0)) addInst(r4 < 0.42 ? 4 : r4 < 0.78 ? 0 : 2, wx, wz, sc * 0.78);
        if (natureAtlases) {
          if (r3 > 0.19 && r3 < 0.34 && clearAround(wx, wz, 2.0)) {
            const sl = pick([15, 16, 22], r8);
            const h = 1.0 + r8 * 1.1;
            addPhotoInst(photoMacroMap, wx, wz, h * 1.22, h, sl, r8, 1.2, 260, 0.12);
          }
          // Dense riparian reeds, cattails & rushes along Przemsza wetlands
          for (let sub = 0; sub < 3; sub++) {
            if (hashNoise(x, z, 141 + sub) > 0.60) continue;
            const rx = x + (hashNoise(x, z, 145 + sub * 2) - 0.5) * step;
            const rz = z + (hashNoise(x, z, 146 + sub * 2) - 0.5) * step;
            const tint = hashNoise(x + sub * 3, z, 151);
            const sl = pick(reeds, hashNoise(x, z, 155 + sub));
            const rh = 1.15 + tint * 1.15;
            addPhotoInst(photoLowMap, rx, rz, rh * 0.92, rh, sl, tint, 0.95, 255, 0.08);
          }
        }
      } else if (s === 12) {
        // Sparse shoreline reeds/rushes along river/pond sand banks
        if (natureAtlases && r3 < 0.32) {
          const sl = pick(reeds, r4);
          const rh = 1.05 + r8 * 1.0;
          addPhotoInst(photoLowMap, wx, wz, rh * 0.9, rh, sl, r8, 1.0, 240, 0.08);
        }
      } else if (s === Surf.MEADOW || s === Surf.FIELD || s === Surf.GRASS) {
        // Scattered tall 3D Scots pines, silver birches, oaks & mossy granite boulders matching Zagórcze reference frame
        const meadowTreeRate = s === Surf.FIELD ? 0.010 : 0.024;
        if (r3 < meadowTreeRate && clearAround(wx, wz, 3.0)) {
          const kind = r4 < 0.48 ? 1 : r4 < 0.72 ? 2 : r4 < 0.9 ? 0 : 4;
          addInst(kind, wx, wz, sc * (kind === 1 ? 1.04 : 0.94));
        } else if (r8 > 0.989 && clearAround(wx, wz, 1.6)) {
          addInst(5, wx, wz, 0.55 + r4 * 1.05);
        }
        // Subtle scattered real-photo field shrubs (keeps wide open meadow sightlines, zero flat square tree billboards)
        if (natureAtlases && r3 > 0.035 && r3 < (s === Surf.FIELD ? 0.058 : 0.088)) {
          const sl = pick([17, 18, 19, 20, 21], r8);
          const h = 0.78 + r8 * 0.92;
          addPhotoInst(photoMacroMap, wx, wz, h * 1.2, h, sl, r8, 1.3, 250, 0.1);
        }
      }
      if (naturalSurf[s] && r8 < 0.35 && clearAround(wx, wz, 1.8) && Math.abs(terrain.h(wx + 3, wz) - terrain.h(wx - 3, wz)) + Math.abs(terrain.h(wx, wz + 3) - terrain.h(wx, wz - 3)) > 1.8) {
        addInst(5, wx, wz, 0.75 + r4 * 1.6);
      }
    }
  }

  for (const pt of world.points) {
    if (pt.k === 'tree') addInst(pt.v === 'needleleaved' ? 3 : 0, pt.x, pt.z, 1.05, true);
  }
  for (const row of world.treeRows) {
    const pts = subdivideLine(row, 9);
    for (let i = 0; i < pts.length; i += 2) addInst(0, pts[i], pts[i + 1], 0.95, true);
  }

  const cardBundle = createFoliageCardTextures();
  const cardTextures = cardBundle.textures;
  const leafMats: Record<LeafCardKind, THREE.MeshStandardMaterial> = {
    oak: createLeafCardMaterial(cardTextures.oak, uniforms, 'oak'),
    pine: createLeafCardMaterial(cardTextures.pine, uniforms, 'pine'),
    birch: createLeafCardMaterial(cardTextures.birch, uniforms, 'birch'),
  };

  // Blend genuine Wikimedia Commons leaf/needle photograph softly inside procedural sky-gap crown cards
  const upgradeTreeCard = (kind: LeafCardKind, rgba: Uint8ClampedArray, size: number) => {
    const targetCanvas = cardBundle.canvases[kind];
    const tCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
    if (!tCtx) return;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = size;
    srcCanvas.height = size;
    const sCtx = srcCanvas.getContext('2d');
    if (!sCtx) return;
    const imgData = sCtx.createImageData(size, size);
    const out = imgData.data;
    // Strip any pale sky pixels so only rich real foliage pigments blend inside the jagged alpha silhouette
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const a = rgba[i + 3];
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      const isSky = a < 90 || lum > 165 || (b > g + 4 && lum > 95);
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = isSky ? 0 : Math.min(255, a);
    }
    sCtx.putImageData(imgData, 0, 0);

    tCtx.save();
    tCtx.globalCompositeOperation = 'source-atop';
    tCtx.globalAlpha = kind === 'pine' ? 0.48 : 0.52;
    const tw = targetCanvas.width;
    const th = targetCanvas.height;
    // Softly scale past edges so zero cutout border seam enters the leaf card interior
    tCtx.drawImage(srcCanvas, -tw * 0.12, -th * 0.12, tw * 1.24, th * 1.24);
    tCtx.globalAlpha = 0.26;
    tCtx.translate(tw * 0.5, th * 0.5);
    tCtx.rotate(1.1);
    tCtx.drawImage(srcCanvas, -tw * 0.62, -th * 0.62, tw * 1.24, th * 1.24);
    tCtx.restore();

    const bleedRgb: Record<LeafCardKind, [number, number, number]> = {
      pine: [38, 54, 25],
      oak: [48, 66, 28],
      birch: [58, 78, 34],
    };
    const [br, bg, bb] = bleedRgb[kind];
    bleedTransparentEdges(tCtx, tw, br, bg, bb);
    cardTextures[kind].needsUpdate = true;
  };

  const protos = buildTreePrototypes();
  const solidMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.01,
    envMapIntensity: 0.5,
  });
  solidMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.time;
    shader.uniforms.uWind = uniforms.wind;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWind;
varying vec3 vVegLocal;
varying vec3 vVegNor;
varying float vInstSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vVegLocal = position;
vVegNor = normal;
vInstSeed = 0.0;
#ifdef USE_INSTANCING
vInstSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 19.0;
float wPh = uTime * 1.2 + instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.13;
float wK = max(0.0, position.y - 1.4) * 0.028 * uWind;
transformed.x += sin(wPh) * wK;
transformed.z += cos(wPh * 0.82) * wK * 0.78;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vVegLocal;
varying vec3 vVegNor;
varying float vInstSeed;
float vegH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vegN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegH(i), vegH(i + vec2(1.0, 0.0)), f.x), mix(vegH(i + vec2(0.0, 1.0)), vegH(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// High-detail procedural fissured Scots-pine & oak bark, white silver-birch lenticels, and mossy granite boulders
float vDistFade = 1.0 - smoothstep(55.0, 195.0, length(vViewPosition));
if (vDistFade > 0.01) {
  float cR = diffuseColor.r;
  float cG = diffuseColor.g;
  float cB = diffuseColor.b;
  float satSpan = max(cR, max(cG, cB)) - min(cR, min(cG, cB));
  float birchMask = smoothstep(0.30, 0.56, min(cR, cB)) * (1.0 - smoothstep(0.03, 0.12, satSpan)) * smoothstep(0.35, 1.1, vVegLocal.y + 0.45);
  float rockMask = (1.0 - birchMask) * (1.0 - smoothstep(0.025, 0.085, satSpan)) * (1.0 - smoothstep(1.15, 2.0, vVegLocal.y));
  float barkMask = clamp(1.0 - birchMask - rockMask, 0.0, 1.0);
  float ang = atan(vVegLocal.z, vVegLocal.x);
  if (birchMask > 0.02) {
    // Crisp white Polish silver birch bark with high-contrast charcoal horizontal lenticel bands & rough dark base
    float band = vegN(vec2(ang * 1.7 + vInstSeed, vVegLocal.y * 10.5));
    float bandFine = vegN(vec2(ang * 4.2 - vInstSeed, vVegLocal.y * 22.0));
    float knot = vegN(vec2(ang * 3.5 + vInstSeed * 2.1, vVegLocal.y * 3.2));
    float lenticel = smoothstep(0.62, 0.76, band) * 0.85 + smoothstep(0.76, 0.88, knot) * 0.78 + smoothstep(0.74, 0.86, bandFine) * 0.42;
    float darkBase = (1.0 - smoothstep(0.25, 1.65, vVegLocal.y)) * (0.52 + 0.48 * vegN(vec2(ang * 7.0, vVegLocal.y * 3.5)));
    float darkAmt = clamp(max(lenticel, darkBase), 0.0, 0.94);
    vec3 birchCol = mix(diffuseColor.rgb * (0.94 + 0.07 * band), vec3(0.032, 0.030, 0.028), darkAmt);
    diffuseColor.rgb = mix(diffuseColor.rgb, birchCol, birchMask * vDistFade);
  }
  if (barkMask > 0.02) {
    // Deep vertical Scots-pine bark plates & oak fissures + damp mossy dark base AO
    float ridge = vegN(vec2(ang * 7.2 + vInstSeed, vVegLocal.y * 1.7));
    float crack = smoothstep(0.28, 0.56, vegN(vec2(ang * 14.5 - vInstSeed, vVegLocal.y * 4.8)));
    float plate = vegN(vec2(ang * 4.2 + vInstSeed * 0.7, vVegLocal.y * 6.5));
    float rootAo = mix(0.38, 1.0, smoothstep(0.0, 1.05, vVegLocal.y));
    float barkMul = mix(0.42, 1.24, ridge * 0.48 + crack * 0.34 + plate * 0.18) * rootAo;
    vec3 barkCol = diffuseColor.rgb * barkMul;
    // Faint damp olive-grey lichen/moss creeping up lowest 0.9m of trunk
    float trunkMoss = (1.0 - smoothstep(0.05, 0.95, vVegLocal.y)) * smoothstep(0.55, 0.82, plate);
    barkCol = mix(barkCol, vec3(0.075, 0.095, 0.042), trunkMoss * 0.42);
    diffuseColor.rgb = mix(diffuseColor.rgb, barkCol, barkMask * vDistFade);
  }
  if (rockMask > 0.02) {
    // Weathered cool-grey granite boulder with dark crevices, pale lichen flecks & olive-moss cap
    float gr1 = vegN(vVegLocal.xz * 4.2 + vVegLocal.y * 3.0 + vInstSeed);
    float gr2 = vegN(vVegLocal.xz * 12.5 - vVegLocal.y * 8.8);
    float gr3 = vegN(vVegLocal.xz * 26.0 + vVegLocal.y * 19.0);
    float baseAo = mix(0.36, 1.0, smoothstep(-0.08, 0.46, vVegLocal.y));
    vec3 stone = diffuseColor.rgb * mix(0.56, 1.24, gr1 * 0.52 + gr2 * 0.30 + gr3 * 0.18) * baseAo;
    float lichen = smoothstep(0.72, 0.86, gr2 * 0.65 + gr3 * 0.35) * smoothstep(0.18, 0.68, vVegNor.y);
    stone = mix(stone, vec3(0.28, 0.30, 0.25) * baseAo, lichen * 0.45);
    float moss = smoothstep(0.36, 0.82, vVegNor.y) * smoothstep(0.34, 0.68, gr1);
    vec3 mossCol = vec3(0.095, 0.135, 0.045) * (0.76 + 0.48 * gr2);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(stone, mossCol, moss * 0.72), rockMask * vDistFade);
  }
}`,
      );
  };
  solidMat.customProgramCacheKey = () => 'chelmek_veg_solid_v4';

  const group = new THREE.Group();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const colSolid = new THREE.Color();
  const colLeaf = new THREE.Color();

  interface ChunkNode {
    key: number;
    x: number;
    z: number;
    near: THREE.InstancedMesh[];
    far: Array<THREE.InstancedMesh | null>;
    counts: number[];
    kinds: number[];
    photoMacro: THREE.InstancedMesh | null;
    photoLow: THREE.InstancedMesh | null;
  }
  const nodes: ChunkNode[] = [];

  const baseQuad = new THREE.PlaneGeometry(1, 1, 1, 1);
  baseQuad.translate(0, 0.5, 0);
  const macroShader = natureAtlases
    ? createChunkPhotoFloraMaterial(natureAtlases.macro, uniforms, opts.near * 1.35, opts.far + 140, 0.042)
    : null;
  const lowShader = natureAtlases
    ? createChunkPhotoFloraMaterial(natureAtlases.ground, uniforms, 130, 260, 0.068)
    : null;

  const allChunkKeys = new Set<number>([
    ...chunkMap.keys(),
    ...photoMacroMap.keys(),
    ...photoLowMap.keys(),
  ]);

  allChunkKeys.forEach((key) => {
    const buckets = chunkMap.get(key);
    const node: ChunkNode = {
      key,
      x: (Math.floor(key / 512) - 128 + 0.5) * VEG_CHUNK_SIZE,
      z: ((key % 512) - 128 + 0.5) * VEG_CHUNK_SIZE,
      near: [],
      far: [],
      counts: [],
      kinds: [],
      photoMacro: null,
      photoLow: null,
    };
    if (buckets) {
      for (let k = 0; k < 6; k++) {
        const arr = buckets[k];
        const n = arr.length / 5;
        if (!n) continue;
        const proto = protos[k];

        const imSolidNear = proto.solidNear ? new THREE.InstancedMesh(proto.solidNear, solidMat, n) : null;
        const imSolidFar = proto.solidFar ? new THREE.InstancedMesh(proto.solidFar, solidMat, n) : null;
        const lMat = proto.leafKind ? leafMats[proto.leafKind] : null;
        const imLeafNear = proto.leafNear && lMat ? new THREE.InstancedMesh(proto.leafNear, lMat, n) : null;
        const imLeafFar = proto.leafFar && lMat ? new THREE.InstancedMesh(proto.leafFar, lMat, n) : null;

        for (let i = 0; i < n; i++) {
          const o = i * 5;
          pos.set(arr[o], arr[o + 1], arr[o + 2]);
          const tiltAmt = k === 5 ? 0.14 : k === 1 ? 0.055 : 0.075;
          const tiltX = (hashNoise(i, key, 13) - 0.5) * tiltAmt;
          const tiltZ = (hashNoise(i, key, 17) - 0.5) * tiltAmt;
          euler.set(tiltX, arr[o + 4], tiltZ, 'YXZ');
          quat.setFromEuler(euler);
          const sBase = arr[o + 3];
          const sx = sBase * (0.93 + 0.14 * hashNoise(i, key, 19));
          const sy = sBase * (0.92 + 0.18 * hashNoise(i, key, 23));
          scl.set(sx, sy, sx);
          mat4.compose(pos, quat, scl);

          const lum = 0.78 + 0.28 * hashNoise(i, k, key);
          const rVar = 0.95 + 0.09 * hashNoise(i, key, 7);
          const gVar = 0.95 + 0.08 * hashNoise(i, key, 9);
          colSolid.setRGB(lum * rVar, lum * gVar, lum * 0.93);

          const leafLum = 0.78 + 0.30 * hashNoise(i, k + 11, key);
          const warmShift = hashNoise(i, key, 29);
          colLeaf.setRGB(
            leafLum * (0.86 + 0.16 * warmShift),
            leafLum * (0.98 + 0.10 * (1 - warmShift * 0.35)),
            leafLum * (0.78 + 0.10 * (1 - warmShift)),
          );

          if (imSolidNear && imSolidFar) {
            imSolidNear.setMatrixAt(i, mat4);
            imSolidFar.setMatrixAt(i, mat4);
            imSolidNear.setColorAt(i, colSolid);
            imSolidFar.setColorAt(i, colSolid);
          }
          if (imLeafNear && imLeafFar) {
            imLeafNear.setMatrixAt(i, mat4);
            imLeafFar.setMatrixAt(i, mat4);
            imLeafNear.setColorAt(i, colLeaf);
            imLeafFar.setColorAt(i, colLeaf);
          }
        }

        const registerPair = (nearM: THREE.InstancedMesh, farM: THREE.InstancedMesh, castSh: boolean, recvSh: boolean, kindIdx: number) => {
          nearM.castShadow = castSh;
          nearM.receiveShadow = recvSh;
          nearM.visible = false;
          nearM.computeBoundingBox();
          nearM.computeBoundingSphere();
          nearM.matrixAutoUpdate = false;
          nearM.updateMatrix();
          farM.castShadow = false;
          farM.receiveShadow = false;
          farM.visible = false;
          farM.computeBoundingBox();
          farM.computeBoundingSphere();
          farM.matrixAutoUpdate = false;
          farM.updateMatrix();
          group.add(nearM, farM);
          node.near.push(nearM);
          node.far.push(farM);
          node.counts.push(n);
          node.kinds.push(kindIdx);
        };

        if (imSolidNear && imSolidFar) {
          registerPair(imSolidNear, imSolidFar, k < 4 || k === 5, true, k);
        }
        if (imLeafNear && imLeafFar) {
          registerPair(imLeafNear, imLeafFar, k < 4, k < 4, k);
        }
      }
    }

    const pmData = photoMacroMap.get(key);
    if (pmData && pmData.length >= 8 && macroShader) {
      node.photoMacro = buildPhotoBillboardMesh(baseQuad, macroShader.mat, pmData);
      group.add(node.photoMacro);
    }
    const plData = photoLowMap.get(key);
    if (plData && plData.length >= 8 && lowShader) {
      node.photoLow = buildPhotoBillboardMesh(baseQuad, lowShader.mat, plData);
      group.add(node.photoLow);
    }
    nodes.push(node);
  });

  const chunkHalfDiag = VEG_CHUNK_SIZE * 0.7071;
  let nearDist = opts.near;
  let farDist = opts.far;
  let maxFarVis = farDist + 220;
  let lastCamX = 0;
  let lastCamZ = 0;
  let disposedVeg = false;

  const update = (camX: number, camZ: number) => {
    lastCamX = camX;
    lastCamZ = camZ;
    if (macroShader) macroShader.u.uCamPos.value.set(camX, 0, camZ);
    if (lowShader) lowShader.u.uCamPos.value.set(camX, 0, camZ);
    for (const node of nodes) {
      const dist = Math.max(0, Math.hypot(node.x - camX, node.z - camZ) - chunkHalfDiag);
      for (let i = 0; i < node.near.length; i++) {
        const isShrub = node.kinds[i] === 4;
        const nearLim = isShrub ? Math.min(nearDist, 85) : nearDist;
        const farLim = isShrub ? Math.min(maxFarVis, 230) : maxFarVis;
        const isNear = dist < nearLim;
        const inRange = dist < farLim;
        node.near[i].visible = isNear;
        const farMesh = node.far[i];
        if (farMesh) {
          farMesh.visible = !isNear && inRange;
          if (farMesh.visible) {
            farMesh.count = dist < farDist ? node.counts[i] : Math.ceil(node.counts[i] / 2.4);
          }
        }
      }
      if (node.photoMacro) {
        node.photoMacro.visible = dist < farDist + 145;
      }
      if (node.photoLow) {
        node.photoLow.visible = dist < 270;
      }
    }
  };

  const addGlbKindToNode = (
    node: ChunkNode,
    kindIdx: number,
    arr: number[],
    prefab: BakedPrefab,
    pickMask: (i: number) => boolean,
    baseScaleMul: number,
    castShadow: boolean,
    scaleMinMul = 0.92,
    scaleMaxMul = 1.08,
  ) => {
    const total = arr.length / 5;
    const indices: number[] = [];
    for (let i = 0; i < total; i++) {
      if (pickMask(i)) indices.push(i);
    }
    const n = indices.length;
    if (!n) return;
    for (let pIdx = 0; pIdx < prefab.parts.length; pIdx++) {
      const part = prefab.parts[pIdx];
      const matArg = part.mats.length === 1 ? part.mats[0] : part.mats;
      const imNear = new THREE.InstancedMesh(part.geo, matArg, n);
      for (let j = 0; j < n; j++) {
        const i = indices[j];
        const o = i * 5;
        pos.set(arr[o], arr[o + 1], arr[o + 2]);
        const tiltAmt = kindIdx === 1 || kindIdx === 3 ? 0.045 : 0.065;
        const tiltX = (hashNoise(i, node.key, 13) - 0.5) * tiltAmt;
        const tiltZ = (hashNoise(i, node.key, 17) - 0.5) * tiltAmt;
        euler.set(tiltX, arr[o + 4], tiltZ, 'YXZ');
        quat.setFromEuler(euler);
        const sVar = scaleMinMul + (scaleMaxMul - scaleMinMul) * hashNoise(i, node.key, 19);
        const s = arr[o + 3] * baseScaleMul * sVar;
        scl.set(s, s, s);
        mat4.compose(pos, quat, scl);
        imNear.setMatrixAt(j, mat4);
      }
      imNear.castShadow = castShadow;
      imNear.receiveShadow = true;
      imNear.visible = false;
      imNear.computeBoundingBox();
      imNear.computeBoundingSphere();
      imNear.matrixAutoUpdate = false;
      imNear.updateMatrix();

      let imFar: THREE.InstancedMesh | null = null;
      const farProto = protos[kindIdx];
      if (farProto) {
        if (pIdx === 0 && farProto.leafFar) {
          const farLeafMat = farProto.leafKind ? leafMats[farProto.leafKind] : leafMats.oak;
          imFar = new THREE.InstancedMesh(farProto.leafFar, farLeafMat, n);
        } else if (pIdx === 1 && farProto.solidFar) {
          imFar = new THREE.InstancedMesh(farProto.solidFar, solidMat, n);
        }
        if (imFar) {
          imFar.instanceMatrix = imNear.instanceMatrix;
          imFar.castShadow = false;
          imFar.receiveShadow = false;
          imFar.visible = false;
          imFar.boundingBox = imNear.boundingBox;
          imFar.boundingSphere = imNear.boundingSphere;
          imFar.matrixAutoUpdate = false;
          imFar.updateMatrix();
        }
      }

      if (imFar) group.add(imNear, imFar);
      else group.add(imNear);
      node.near.push(imNear);
      node.far.push(imFar);
      node.counts.push(n);
      node.kinds.push(kindIdx);
    }
  };

  const removeKindFromNodes = (kindIdx: number) => {
    for (const node of nodes) {
      for (let i = node.near.length - 1; i >= 0; i--) {
        if (node.kinds[i] === kindIdx) {
          const farMesh = node.far[i];
          if (farMesh) group.remove(node.near[i], farMesh);
          else group.remove(node.near[i]);
          node.near.splice(i, 1);
          node.far.splice(i, 1);
          node.counts.splice(i, 1);
          node.kinds.splice(i, 1);
        }
      }
    }
  };

  loadForestLandscapePack()
    .then((pack) => {
      if (disposedVeg) return;
      removeKindFromNodes(3);
      for (const node of nodes) {
        const buckets = chunkMap.get(node.key);
        if (!buckets || !buckets[3].length) continue;
        addGlbKindToNode(node, 3, buckets[3], pack.firTreeB, () => true, 1.02, true);
      }
      update(lastCamX, lastCamZ);
    })
    .catch((err) => {
      console.warn('[ChelmekVeg] Optional forest/landscape pack unavailable, keeping procedural vegetation:', err instanceof Error ? err.message : err);
    });

  loadConfiguredFoliagePack()
    .then((customPack) => {
      if (disposedVeg) return;
      let changed = false;
      const customBushes = customPack.byCategory.bush;
      if (customBushes.length > 0) {
        removeKindFromNodes(4);
        for (const node of nodes) {
          const buckets = chunkMap.get(node.key);
          if (!buckets || !buckets[4].length) continue;
          for (let bi = 0; bi < customBushes.length; bi++) {
            const entry = customBushes[bi];
            addGlbKindToNode(
              node,
              4,
              buckets[4],
              entry.prefab,
              (idx) => idx % customBushes.length === bi,
              entry.spec.scaleMultiplier,
              entry.spec.castShadow,
              entry.spec.minScale,
              entry.spec.maxScale,
            );
          }
        }
        changed = true;
      }

      const customTrees = customPack.byCategory.tree;
      if (customTrees.length > 0) {
        removeKindFromNodes(0);
        for (const node of nodes) {
          const buckets = chunkMap.get(node.key);
          if (!buckets || !buckets[0].length) continue;
          for (let ti = 0; ti < customTrees.length; ti++) {
            const entry = customTrees[ti];
            addGlbKindToNode(
              node,
              0,
              buckets[0],
              entry.prefab,
              (idx) => idx % customTrees.length === ti,
              entry.spec.scaleMultiplier,
              entry.spec.castShadow,
              entry.spec.minScale,
              entry.spec.maxScale,
            );
          }
        }
        changed = true;
      }

      if (changed) update(lastCamX, lastCamZ);
    })
    .catch((err) => {
      console.warn('[ChelmekVeg] Optional custom foliage manifest unavailable:', err instanceof Error ? err.message : err);
    });

  const collidableKinds = [0, 1, 2, 3, 5];
  const push = (x: number, z: number, radius: number, out: [number, number]): boolean => {
    const buckets = chunkMap.get(chunkKey(x, z));
    let hit = false;
    if (buckets) {
      for (const k of collidableKinds) {
        const arr = buckets[k];
        const colR = k === 5 ? 0.75 : 0.26;
        for (let i = 0; i < arr.length; i += 5) {
          const dx = x - arr[i];
          const dz = z - arr[i + 2];
          if (dx > 3.5 || dx < -3.5 || dz > 3.5 || dz < -3.5) continue;
          const minR = radius + colR * arr[i + 3];
          const dSq = dx * dx + dz * dz;
          if (dSq < minR * minR && dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            x = arr[i] + (dx / d) * minR;
            z = arr[i + 2] + (dz / d) * minR;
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
    count: totalCount,
    photoCount,
    speciesCount: natureAtlases ? 46 : 6,
    update,
    push,
    countRoadOverlaps: () => roadOverlapCount,
    upgradeTreeCard,
    setDistances: (nextNear: number, nextFar: number) => {
      nearDist = nextNear;
      farDist = nextFar;
      maxFarVis = nextFar + 220;
      if (macroShader) {
        macroShader.u.uFadeStart.value = nextNear * 1.35;
        macroShader.u.uFadeEnd.value = nextFar + 140;
      }
    },
    setLight: (keyHex, keyInt, hemiSkyHex, hemiGndHex, night) => {
      const kScale = Math.min(1.85, Math.max(0.28, keyInt * 0.62));
      for (const s of [macroShader, lowShader]) {
        if (!s) continue;
        s.u.uKeyCol.value.setHex(keyHex).multiplyScalar(kScale);
        s.u.uHemiSky.value.setHex(hemiSkyHex);
        s.u.uHemiGnd.value.setHex(hemiGndHex);
        s.u.uNight.value = night;
      }
    },
    setFog: (fogHex, fogDensity) => {
      for (const s of [macroShader, lowShader]) {
        if (!s) continue;
        s.u.uFogCol.value.setHex(fogHex);
        s.u.uFogDen.value = fogDensity;
      }
    },
    dispose: () => {
      disposedVeg = true;
      baseQuad.dispose();
      cardTextures.oak.dispose();
      cardTextures.pine.dispose();
      cardTextures.birch.dispose();
      leafMats.oak.dispose();
      leafMats.pine.dispose();
      leafMats.birch.dispose();
      solidMat.dispose();
      macroShader?.mat.dispose();
      lowShader?.mat.dispose();
    },
  };
}

function makeGrassTuftGeometry(blades: number, spread: number, tall = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  // Documentary-realist deep dark-moss root AO fading into muted olive & dry-straw blade tips
  const cBot = tall ? [0.048, 0.068, 0.022] : [0.042, 0.072, 0.020];
  const cTop = tall ? [0.33, 0.30, 0.135] : [0.22, 0.295, 0.095];
  const shape = [
    [-spread, 0],
    [spread, 0],
    [-spread * 0.54, 0.52],
    [spread * 0.54, 0.52],
    [0, 1],
  ];

  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + 0.35 + (hashNoise(i, 7) - 0.5) * 0.5;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const rad = (0.14 + 0.62 * hashNoise(i, 4)) * (tall ? 1.18 : 1.0);
    const ox = Math.cos(ang + 0.65) * rad;
    const oz = Math.sin(ang + 0.65) * rad;
    const bend = (0.44 + 0.64 * hashNoise(i, 3)) * (tall ? 1.12 : 0.82);
    const hMul = 0.64 + 0.62 * hashNoise(i, 9);
    const dryMix = hashNoise(i, tall ? 31 : 19) > (tall ? 0.42 : 0.72) ? 1.0 : 0.0;
    const tipR = cTop[0] + dryMix * 0.095;
    const tipG = cTop[1] + dryMix * 0.025;
    const tipB = cTop[2] + dryMix * 0.028;
    const base = pos.length / 3;
    for (const pt of shape) {
      const h = pt[1] * hMul;
      const arch = bend * pt[1] * pt[1];
      pos.push(ox + c * pt[0] + arch * s, h, oz + s * pt[0] - arch * c);
      nor.push(s * 0.25, 0.94, -c * 0.25);
      col.push(
        cBot[0] + (tipR - cBot[0]) * pt[1],
        cBot[1] + (tipG - cBot[1]) * pt[1],
        cBot[2] + (tipB - cBot[2]) * pt[1],
      );
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  return geo;
}

/** Broadleaf meadow weed / plantain / clover rosette nestled in grass & bare dirt patches. */
function makeBroadleafWeedGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const leaves = 5;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + (hashNoise(i, 53) - 0.5) * 0.38;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const len = 0.52 + 0.34 * hashNoise(i, 61);
    const wid = len * 0.44;
    const rise = 0.16 + 0.22 * hashNoise(i, 67);
    const base = pos.length / 3;

    // 4-vert diamond/ovate cupped leaf (stem -> left -> right -> arched tip)
    pos.push(
      0, 0.03, 0,
      ca * len * 0.48 + px * wid, rise * 0.85, sa * len * 0.48 + pz * wid,
      ca * len * 0.48 - px * wid, rise * 0.85, sa * len * 0.48 - pz * wid,
      ca * len, rise * 0.62, sa * len,
    );
    nor.push(
      0, 1, 0,
      px * 0.22, 0.96, pz * 0.22,
      -px * 0.22, 0.96, -pz * 0.22,
      ca * 0.18, 0.96, sa * 0.18,
    );
    const shade = 0.8 + 0.28 * hashNoise(i, 71);
    col.push(
      0.042 * shade, 0.068 * shade, 0.018 * shade,
      0.115 * shade, 0.172 * shade, 0.042 * shade,
      0.108 * shade, 0.165 * shade, 0.04 * shade,
      0.148 * shade, 0.212 * shade, 0.052 * shade,
    );
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  return geo;
}

function makeFlowerGeometry(): THREE.BufferGeometry {
  const pos = [-0.07, 0, 0, 0.07, 0, 0, 0, 1, 0, 0, 1.03, 0];
  const col = [0.06, 0.16, 0.04, 0.06, 0.16, 0.04, 0.09, 0.22, 0.05, 0.78, 0.72, 0.34];
  const nor = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const idx = [0, 1, 2];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.48, 1 + 0.07 * Math.sin(a * 2), Math.sin(a) * 0.48);
    col.push(0.92, 0.92, 0.88);
    nor.push(0, 1, 0);
  }
  for (let i = 0; i < 6; i++) idx.push(3, 4 + i, 4 + ((i + 1) % 6));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

function applyGrassWrapShader(
  mat: THREE.MeshLambertMaterial,
  uniformsObj: Record<string, { value: unknown }>,
  swayScale: number,
  alphaThresh: number,
  tintWithGround = true,
  allowSss = true,
): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformsObj);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uCam;
uniform float uSize;
uniform float uTime;
uniform float uWind;
uniform vec3 uSunDir;
uniform sampler2D uGround;
uniform sampler2D uHeight;
uniform vec4 uGO;
uniform vec4 uHO;
uniform vec2 uHN;
varying float vTipH;
varying vec3 vGrassSunView;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vec2 gB = instanceMatrix[3].xz;
vec2 gW = mod( gB - uCam.xz, uSize ) - 0.5 * uSize + uCam.xz;
vec4 gSample = texture2D( uGround, ( gW - uGO.xy ) * uGO.zw );
float gTip = clamp(position.y, 0.0, 1.0);
#ifdef USE_INSTANCING_COLOR
  ${tintWithGround ? 'vColor.rgb *= mix( gSample.rgb * 1.55, vec3(0.88, 0.90, 0.80), 0.34 + 0.24 * gTip );' : ''}
#endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTipH = gTip;
vGrassSunView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 gp = instanceMatrix * vec4( transformed, 1.0 );
float gM = gSample.a;
float gD = length( gW - uCam.xz ) / ( 0.5 * uSize );
// Smooth long-range GPU distance thinning keeps dense meadow visible far ahead of the avatar at 90 FPS
float gHash = fract( sin( dot( gB, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
float gKeep = 1.0 - smoothstep( 0.58, 0.98, gD ) * 0.58;
float gS = smoothstep( ${alphaThresh.toFixed(2)}, ${(alphaThresh + 0.2).toFixed(2)}, gM ) * ( 1.0 - smoothstep( 0.78, 0.99, gD ) );
if ( gS < 0.02 || gHash > gKeep ) {
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  return;
}
vec3 gL = ( gp.xyz - vec3( gB.x, 0.0, gB.y ) ) * gS;
float gH = texture2D( uHeight, ( ( gW - uHO.xy ) * uHO.z + 0.5 ) * uHN ).r + uHO.w;
float gP = uTime * 1.55 + gW.x * 0.35 + gW.y * 0.27;
float gK = position.y * position.y * uWind * ${swayScale.toFixed(2)} * gS;
gL.x += ( sin( gP ) * 0.11 + sin( gP * 2.3 + gW.y ) * 0.048 ) * gK;
gL.z += cos( gP * 0.9 ) * 0.085 * gK;
gp = vec4( gW.x + gL.x, gH + gL.y, gW.y + gL.z, 1.0 );
vec4 mvPosition = viewMatrix * gp;
gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = gp;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vTipH;
varying vec3 vGrassSunView;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
normal = normalize( vNormal ); nonPerturbedNormal = normal;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        allowSss
          ? `#include <emissivemap_fragment>
// Soft neutral-olive overcast translucency (avoids harsh yellow/neon highlights)
vec3 gViewDir = normalize(vViewPosition);
float gSss = pow(clamp(dot(gViewDir, -vGrassSunView), 0.0, 1.0), 3.0) * vTipH;
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.88, 0.92, 0.62) * (gSss * 0.055);`
          : `#include <emissivemap_fragment>`,
      );
  };
  mat.customProgramCacheKey = () =>
    `chelmek_wrap_v3_${swayScale}_${alphaThresh}_${tintWithGround ? 1 : 0}_${allowSss ? 1 : 0}`;
}

function makePebbleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.15, 0);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const j = 0.78 + 0.38 * hashNoise(Math.round(x * 80) + 7, Math.round(y * 80), Math.round(z * 80));
    pos.setXYZ(i, x * 1.28 * j, y * 0.54 * j + 0.028, z * 0.94 * j);
    // Dark grounded soil base AO transitioning to weathered pale grey top
    const shade = 0.34 + 0.66 * Math.max(0, Math.min(1, y / 0.14 + 0.45));
    col[i * 3] = 0.46 * shade;
    col[i * 3 + 1] = 0.465 * shade;
    col[i * 3 + 2] = 0.44 * shade;
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute('uv');
  return geo;
}

function makeWrappedInstancedField(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  count: number,
  areaSize: number,
  seed: number,
  sxMin: number,
  sxMax: number,
  syMin: number,
  syMax: number,
  palette: number[][],
  clusterSize = 1,
  clusterSpread = 0,
): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    if (clusterSize > 1 && clusterSpread > 0) {
      const grp = Math.floor(i / clusterSize);
      const bx = hashNoise(grp, seed, 1) * areaSize;
      const bz = hashNoise(grp, seed, 2) * areaSize;
      const ang = hashNoise(i, seed, 11) * Math.PI * 2;
      const rad = Math.pow(hashNoise(i, seed, 12), 0.75) * clusterSpread;
      p.set((bx + Math.cos(ang) * rad + areaSize) % areaSize, 0, (bz + Math.sin(ang) * rad + areaSize) % areaSize);
    } else {
      p.set(hashNoise(i, seed, 1) * areaSize, 0, hashNoise(i, seed, 2) * areaSize);
    }
    q.setFromAxisAngle(up, hashNoise(i, seed, 3) * Math.PI * 2);
    const sx = sxMin + (sxMax - sxMin) * hashNoise(i, seed, 4);
    s.set(sx, syMin + (syMax - syMin) * hashNoise(i, seed, 5), sx);
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
    const rgbCol = palette[(hashNoise(i, seed, 6) * palette.length) | 0];
    c.setRGB(rgbCol[0], rgbCol[1], rgbCol[2]);
    im.setColorAt(i, c);
  }
  im.frustumCulled = false;
  im.castShadow = false;
  im.receiveShadow = false;
  im.matrixAutoUpdate = false;
  im.updateMatrix();
  im.computeBoundingBox();
  im.computeBoundingSphere();
  return im;
}

interface WrappedPhotoGroundUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uAtlas: { value: THREE.DataArrayTexture };
  uCam: { value: THREE.Vector3 };
  uSize: { value: number };
  uTime: { value: number };
  uWind: { value: number };
  uGround: { value: THREE.DataTexture };
  uHeight: { value: THREE.DataTexture };
  uGO: { value: THREE.Vector4 };
  uHO: { value: THREE.Vector4 };
  uHN: { value: THREE.Vector2 };
  uKeyCol: { value: THREE.Color };
  uHemiSky: { value: THREE.Color };
  uHemiGnd: { value: THREE.Color };
  uNight: { value: number };
  uFogCol: { value: THREE.Color };
  uFogDen: { value: number };
  uAlphaMin: { value: number };
  uSway: { value: number };
  uTintGround: { value: number };
}

function makeWrappedPhotoGroundLayer(
  atlas: THREE.DataArrayTexture,
  terrain: ChelmekTerrain,
  groundTex: THREE.DataTexture,
  heightTex: THREE.DataTexture,
  sharedUniforms: SharedUniforms,
  camUniform: { value: THREE.Vector3 },
  count: number,
  areaSize: number,
  seed: number,
  slices: number[],
  wMin: number,
  wMax: number,
  hMin: number,
  hMax: number,
  alphaMin: number,
  sway: number,
  tintGround: boolean,
  clusterSize = 1,
  clusterSpread = 0,
): { im: THREE.InstancedMesh; u: WrappedPhotoGroundUniforms; mat: THREE.ShaderMaterial } {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  geo.translate(0, 0.5, 0);
  const aBase = new Float32Array(count * 4); // x, z, width, height
  const aMeta = new Float32Array(count * 4); // slice, hash, tint, flip
  for (let i = 0; i < count; i++) {
    let bx: number;
    let bz: number;
    let sl: number;
    if (clusterSize > 1 && clusterSpread > 0) {
      const grp = Math.floor(i / clusterSize);
      const gx = hashNoise(grp, seed, 1) * areaSize;
      const gz = hashNoise(grp, seed, 2) * areaSize;
      const ang = hashNoise(i, seed, 11) * Math.PI * 2;
      const rad = Math.pow(hashNoise(i, seed, 12), 0.72) * clusterSpread;
      bx = (gx + Math.cos(ang) * rad + areaSize) % areaSize;
      bz = (gz + Math.sin(ang) * rad + areaSize) % areaSize;
      sl = slices[(hashNoise(grp, seed, 17) * slices.length) | 0];
    } else {
      bx = hashNoise(i, seed, 1) * areaSize;
      bz = hashNoise(i, seed, 2) * areaSize;
      sl = slices[(hashNoise(i, seed, 17) * slices.length) | 0];
    }
    const rw = hashNoise(i, seed, 4);
    const rh = hashNoise(i, seed, 5);
    aBase[i * 4] = bx;
    aBase[i * 4 + 1] = bz;
    aBase[i * 4 + 2] = wMin + (wMax - wMin) * rw;
    aBase[i * 4 + 3] = hMin + (hMax - hMin) * rh;
    aMeta[i * 4] = sl;
    aMeta[i * 4 + 1] = hashNoise(i, seed, 23);
    aMeta[i * 4 + 2] = hashNoise(i, seed, 29);
    aMeta[i * 4 + 3] = hashNoise(i, seed, 31) > 0.5 ? 1 : 0;
  }
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(aMeta, 4));

  const u: WrappedPhotoGroundUniforms = {
    uAtlas: { value: atlas },
    uCam: camUniform,
    uSize: { value: areaSize },
    uTime: sharedUniforms.time,
    uWind: sharedUniforms.wind,
    uGround: { value: groundTex },
    uHeight: { value: heightTex },
    uGO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / (terrain.mw * terrain.mc), 1 / (terrain.mh * terrain.mc)) },
    uHO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / terrain.cell, terrain.hBase) },
    uHN: { value: new THREE.Vector2(1 / terrain.nx, 1 / terrain.nz) },
    uKeyCol: { value: new THREE.Color(0xf7dfc2) },
    uHemiSky: { value: new THREE.Color(0xc2cad2) },
    uHemiGnd: { value: new THREE.Color(0x414830) },
    uNight: sharedUniforms.night,
    uFogCol: { value: new THREE.Color(0xbab7ae) },
    uFogDen: { value: 0.00045 },
    uAlphaMin: { value: alphaMin },
    uSway: { value: sway },
    uTintGround: { value: tintGround ? 1.0 : 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: u,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      precision highp float;
      in vec4 aBase;
      in vec4 aMeta;

      uniform vec3 uCam;
      uniform float uSize;
      uniform float uTime;
      uniform float uWind;
      uniform sampler2D uGround;
      uniform sampler2D uHeight;
      uniform vec4 uGO;
      uniform vec4 uHO;
      uniform vec2 uHN;
      uniform float uFogDen;
      uniform float uAlphaMin;
      uniform float uSway;

      out vec2 vUv;
      out float vSlice;
      out float vTint;
      out vec3 vGndCol;
      out float vFog;

      void main() {
        vec2 gW = mod(aBase.xy - uCam.xz, uSize) - 0.5 * uSize + uCam.xz;
        float dNorm = length(uCam.xz - gW) / (0.5 * uSize);
        float keep = 1.0 - smoothstep(0.56, 0.98, dNorm) * 0.62;
        if (dNorm > 0.99 || aMeta.y > keep) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec4 gSample = texture(uGround, (gW - uGO.xy) * uGO.zw);
        float mask = smoothstep(uAlphaMin, uAlphaMin + 0.18, gSample.a) * (1.0 - smoothstep(0.76, 0.99, dNorm));
        if (mask < 0.04) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float gh = texture(uHeight, ((gW - uHO.xy) * uHO.z + 0.5) * uHN).r + uHO.w;
        vec2 toRealCam = cameraPosition.xz - gW;
        float realDist = length(toRealCam);
        vec2 fwd = realDist > 0.001 ? toRealCam / realDist : vec2(0.0, 1.0);
        vec3 right = vec3(fwd.y, 0.0, -fwd.x);
        float ph = uTime * 1.48 + gW.x * 0.31 + gW.y * 0.25;
        float sw = uv.y * uv.y * uWind * uSway * (sin(ph) * 0.09 + sin(ph * 2.2 + aMeta.z * 9.0) * 0.04) * mask;
        vec3 wp = vec3(gW.x, gh - 0.04, gW.y) + right * (position.x * aBase.z * mask + sw) + vec3(0.0, position.y * aBase.w * mask, sw * 0.4);

        vUv = vec2(mix(uv.x, 1.0 - uv.x, aMeta.w), uv.y);
        vSlice = aMeta.x;
        vTint = aMeta.z;
        vGndCol = gSample.rgb;
        float fTerm = uFogDen * realDist;
        vFog = clamp(1.0 - exp(-fTerm * fTerm), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      precision highp sampler2DArray;

      uniform sampler2DArray uAtlas;
      uniform vec3 uKeyCol;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGnd;
      uniform float uNight;
      uniform vec3 uFogCol;
      uniform float uTintGround;

      in vec2 vUv;
      in float vSlice;
      in float vTint;
      in vec3 vGndCol;
      in float vFog;

      out vec4 fragColor;
      #define gl_FragColor fragColor

      void main() {
        if (vUv.x < 0.035 || vUv.x > 0.965 || vUv.y < 0.02 || vUv.y > 0.965) discard;
        vec4 tex = texture(uAtlas, vec3(vUv, floor(vSlice + 0.5)));
        if (tex.a < 0.48) discard;
        vec3 albedo = tex.rgb * (0.82 + 0.28 * vTint);
        if (uTintGround > 0.5) {
          albedo *= mix(vGndCol * 1.65, vec3(0.88, 0.90, 0.80), 0.52 + 0.24 * vUv.y);
        } else {
          // Slightly ground bright wildflower petals into documentary overcast light
          albedo *= vec3(0.88, 0.88, 0.84);
        }
        float baseAo = mix(0.42, 1.0, smoothstep(0.0, 0.34, vUv.y));
        vec3 hemi = mix(uHemiGnd, uHemiSky, clamp(vUv.y * 0.85 + 0.15, 0.0, 1.0));
        vec3 lit = albedo * (hemi * 0.72 + uKeyCol * 0.44) * baseAo;
        lit = mix(lit, lit * vec3(0.38, 0.48, 0.72), uNight * 0.68);
        fragColor = vec4(mix(lit, uFogCol, vFog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.frustumCulled = false;
  im.castShadow = false;
  im.receiveShadow = false;
  im.matrixAutoUpdate = false;
  im.updateMatrix();
  im.userData.gtaoIgnore = true;
  return { im, u, mat };
}

export interface EnvironmentEffectsSystem {
  group: THREE.Group;
  emitSmoke: (x: number, y: number, z: number, mult?: number) => void;
  markSkid: (ax: number, az: number, bx: number, bz: number, y: number) => void;
  step: (dt: number) => void;
  update: (camPos: THREE.Vector3, mix: [number, number, number], viewportH: number, lookX?: number, lookZ?: number) => void;
  setLight: (cloudRgb: [number, number, number]) => void;
  setPhotoLight: (keyHex: number, keyInt: number, hemiSkyHex: number, hemiGndHex: number, night: number) => void;
  setFog: (fogHex: number, fogDensity: number) => void;
  setDensity: (scale: number) => void;
  setQualityCaps: (maxGrass: number, maxFlowers: number) => void;
  dispose: () => void;
}

export function buildEnvironmentDetails(
  terrain: ChelmekTerrain,
  groundTex: THREE.DataTexture,
  heightTex: THREE.DataTexture,
  quality: QualityConfig,
  sharedUniforms: SharedUniforms,
  natureAtlases?: NaturePhotoAtlases,
): EnvironmentEffectsSystem {
  const group = new THREE.Group();
  const grassUniforms = {
    uCam: { value: new THREE.Vector3() },
    uSize: { value: quality.gsize },
    uTime: sharedUniforms.time,
    uWind: sharedUniforms.wind,
    uSunDir: sharedUniforms.sunDir,
    uGround: { value: groundTex },
    uHeight: { value: heightTex },
    uGO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / (terrain.mw * terrain.mc), 1 / (terrain.mh * terrain.mc)) },
    uHO: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / terrain.cell, terrain.hBase) },
    uHN: { value: new THREE.Vector2(1 / terrain.nx, 1 / terrain.nz) },
  };

  // Layer 1: Dense primary arched olive-moss & dry-straw meadow clumps (6 blades per tuft)
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  applyGrassWrapShader(grassMat, grassUniforms, 0.95, 0.25, true, true);
  const grassIm = makeWrappedInstancedField(
    makeGrassTuftGeometry(6, 0.2, false),
    grassMat,
    quality.grass,
    quality.gsize,
    11,
    0.18,
    0.35,
    0.2,
    0.52,
    [
      [0.86, 0.9, 0.78],
      [0.98, 0.91, 0.68],
      [0.76, 0.85, 0.7],
      [1.04, 0.92, 0.62],
      [0.82, 0.84, 0.74],
    ],
  );
  grassIm.userData.gtaoIgnore = true;
  group.add(grassIm);

  // Layer 2: Taller wild sedge & dry ochre straw tufts for layered foreground depth
  const tallGrassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  applyGrassWrapShader(tallGrassMat, grassUniforms, 1.2, 0.52, true, true);
  const tallGrassCount = Math.max(420, Math.round(quality.grass * 0.26));
  const tallGrassIm = makeWrappedInstancedField(
    makeGrassTuftGeometry(5, 0.17, true),
    tallGrassMat,
    tallGrassCount,
    quality.gsize,
    17,
    0.19,
    0.36,
    0.36,
    0.84,
    [
      [0.96, 0.88, 0.66],
      [0.82, 0.84, 0.66],
      [1.04, 0.9, 0.6],
      [0.78, 0.82, 0.68],
    ],
  );
  tallGrassIm.userData.gtaoIgnore = true;
  group.add(tallGrassIm);

  // Layer 3: Low broadleaf meadow weeds / clover rosettes tucked into grass & dirt pockets
  const weedMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  applyGrassWrapShader(weedMat, grassUniforms, 0.22, 0.22, false, false);
  const weedCount = Math.max(260, Math.min(1800, Math.round(quality.grass * 0.16)));
  const weedIm = makeWrappedInstancedField(
    makeBroadleafWeedGeometry(),
    weedMat,
    weedCount,
    quality.gsize,
    59,
    0.22,
    0.48,
    0.18,
    0.42,
    [
      [0.94, 1.0, 0.84],
      [0.84, 0.92, 0.76],
      [1.02, 1.04, 0.82],
      [0.76, 0.86, 0.7],
    ],
    3,
    1.15,
  );
  weedIm.userData.gtaoIgnore = true;
  group.add(weedIm);

  // Layer 4: Subtle tiny white yarrow / daisy & pale-buttercup Polish meadow wildflowers
  const flowerMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  applyGrassWrapShader(flowerMat, grassUniforms, 0.5, 0.66, false, false);
  const flowerIm = makeWrappedInstancedField(
    makeFlowerGeometry(),
    flowerMat,
    quality.flowers,
    quality.gsize,
    23,
    0.075,
    0.145,
    0.2,
    0.42,
    [
      [0.92, 0.92, 0.88],
      [0.88, 0.88, 0.84],
      [0.9, 0.82, 0.42],
      [0.95, 0.94, 0.9],
      [0.84, 0.78, 0.46],
      [0.9, 0.89, 0.84],
    ],
    2,
    0.9,
  );
  flowerIm.userData.gtaoIgnore = true;
  group.add(flowerIm);

  // Layer 5: Abundant weathered grey field stones & micro-gravel pebbles grounding dirt & turf (screenshot look)
  const pebbleMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  applyGrassWrapShader(pebbleMat, grassUniforms, 0.0, 0.14, false, false);
  const pebbleCount = Math.max(420, Math.min(2400, Math.round(quality.grass * 0.24)));
  const pebbleIm = makeWrappedInstancedField(
    makePebbleGeometry(),
    pebbleMat,
    pebbleCount,
    quality.gsize,
    37,
    0.42,
    1.58,
    0.38,
    1.3,
    [
      [0.84, 0.84, 0.81],
      [0.68, 0.68, 0.64],
      [0.94, 0.93, 0.89],
      [0.54, 0.55, 0.51],
      [0.76, 0.75, 0.71],
    ],
    4,
    1.45,
  );
  pebbleIm.userData.gtaoIgnore = true;
  group.add(pebbleIm);

  // Layer 6: Real Wikimedia Commons photo-cutout grasses, fescue, sedge & white clover (5x biodiversity + density)
  const photoGrassCount = natureAtlases ? Math.max(900, Math.round(quality.grass * 0.45)) : 0;
  const photoGrassLayer = natureAtlases
    ? makeWrappedPhotoGroundLayer(
        natureAtlases.ground,
        terrain,
        groundTex,
        heightTex,
        sharedUniforms,
        grassUniforms.uCam,
        photoGrassCount,
        quality.gsize,
        83,
        [0, 1, 2, 3, 7, 0, 2, 7],
        0.34,
        0.72,
        0.26,
        0.64,
        0.28,
        0.85,
        true,
        2,
        1.1,
      )
    : null;
  if (photoGrassLayer) group.add(photoGrassLayer.im);

  // Layer 7: Real Wikimedia Commons photo-cutout Polish meadow wildflowers (all 10 verified species,
  // weighted toward subtle white daisy/yarrow & pale buttercup matching the documentary screenshot)
  const photoFlowerCount = natureAtlases ? Math.max(360, Math.round(quality.flowers * 1.35)) : 0;
  const photoFlowerLayer = natureAtlases
    ? makeWrappedPhotoGroundLayer(
        natureAtlases.ground,
        terrain,
        groundTex,
        heightTex,
        sharedUniforms,
        grassUniforms.uCam,
        photoFlowerCount,
        quality.gsize,
        97,
        [8, 8, 8, 9, 9, 9, 8, 9, 10, 10, 11, 11, 12, 13, 14, 15, 16, 17],
        0.22,
        0.46,
        0.22,
        0.52,
        0.58,
        0.62,
        false,
        3,
        1.25,
      )
    : null;
  if (photoFlowerLayer) group.add(photoFlowerLayer.im);

  // Atmospheric floating pollen & leaves (subtler under overcast documentary sky)
  const seeds = new Float32Array(quality.parts * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = hashNoise(i, 77, 5);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quality.parts * 3), 3));
  pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const pUniforms = {
    uCam: grassUniforms.uCam,
    uTime: sharedUniforms.time,
    uBox: { value: new THREE.Vector3(50, 16, 50) },
    uMix: { value: new THREE.Vector3(0, 1, 0) },
    uScale: { value: 600 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec4 aSeed;
uniform vec3 uCam; uniform float uTime; uniform vec3 uBox; uniform vec3 uMix; uniform float uScale; uniform vec3 uTint;
varying vec3 vCol; varying float vA;
void main() {
  float kind = aSeed.w;
  vec3 vel = kind < 0.4 ? vec3( 0.55, -0.85, 0.25 ) : kind < 0.75 ? vec3( 0.42, 0.1, 0.18 ) : vec3( 0.22, 0.03, 0.1 );
  vec3 p = aSeed.xyz * uBox + vel * uTime + vec3( sin( uTime * 0.7 + aSeed.x * 40.0 ), 0.0, cos( uTime * 0.6 + aSeed.z * 40.0 ) ) * 0.8;
  p = mod( p - uCam, uBox ) - 0.5 * uBox + uCam;
  float w = kind < 0.4 ? uMix.x : kind < 0.75 ? uMix.y : uMix.z;
  vCol = ( kind < 0.4 ? mix( vec3( 0.62, 0.46, 0.2 ), vec3( 0.42, 0.5, 0.22 ), fract( aSeed.x * 7.0 ) ) : kind < 0.75 ? vec3( 0.9, 0.9, 0.86 ) : vec3( 0.78, 0.76, 0.7 ) ) * uTint;
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  float d = -mv.z;
  vA = w * ( 1.0 - smoothstep( 0.35 * uBox.x, 0.5 * uBox.x, d ) ) * smoothstep( 0.5, 1.8, d ) * ( kind < 0.4 ? 0.65 : kind < 0.75 ? 0.34 : 0.22 );
  gl_PointSize = ( kind < 0.4 ? 0.075 : 0.032 ) * uScale / max( d, 0.1 );
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `varying vec3 vCol; varying float vA;
void main() {
  float r = length( gl_PointCoord - 0.5 );
  if ( r > 0.5 ) discard;
  gl_FragColor = vec4( vCol, vA * ( 1.0 - smoothstep( 0.18, 0.5, r ) ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const pts = new THREE.Points(pGeo, pMat);
  pts.frustumCulled = false;
  pts.userData.gtaoIgnore = true;
  group.add(pts);

  // Soft documentary broken-cumulus / overcast Polish afternoon sky deck (1 draw call)
  const cloudUniforms = {
    uCam: grassUniforms.uCam,
    uTime: sharedUniforms.time,
    uSunDir: sharedUniforms.sunDir,
    uCol: { value: new THREE.Vector3(1.52, 1.49, 1.43) },
    uCover: { value: 0.22 },
  };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `uniform vec3 uCam;
varying vec3 vWPos;
void main() {
  vec3 p = vec3( uCam.x + position.x * 16500.0, uCam.y + 780.0, uCam.z + position.y * 16500.0 );
  vWPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  gl_Position.z = gl_Position.w * 0.9999;
}`,
    fragmentShader: `uniform vec3 uCam; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uCol; uniform float uCover;
varying vec3 vWPos;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h( i + vec2( 0.0, 1.0 ) ), h( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float fbm4( vec2 p ) {
  float a = 0.5, s = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    s += a * n( p );
    p = mat2( 1.62, -1.21, 1.21, 1.62 ) * p + vec2( 13.7, 9.2 );
    a *= 0.5;
  }
  return s;
}
void main() {
  vec2 drift = vec2( uTime * 0.0042, uTime * 0.0018 );
  vec2 p = vWPos.xz * 0.00034 + drift;
  float w = n( p * 1.35 - drift * 0.5 );
  float base = fbm4( p + vec2( w * 0.58, -w * 0.36 ) );
  float mid = fbm4( vWPos.xz * 0.00072 + drift * 1.25 + 6.1 );
  float wisp = n( vWPos.xz * 0.0016 + drift * 1.9 + 2.4 );
  float d = mix( base, mid, 0.32 ) * 0.92 + wisp * 0.08;
  float c = smoothstep( uCover, uCover + 0.32, d );
  float strat = smoothstep( 0.34, 0.78, mid ) * 0.42;
  float alpha = clamp( c + strat * ( 1.0 - c ), 0.0, 1.0 );
  // Subtle directional overcast self-shadowing: cool slate-grey bellies & pale silver-cream sunlit breaks
  vec2 sunStep = normalize( uSunDir.xz + vec2( 0.001 ) ) * 0.18;
  float towardSun = fbm4( p + sunStep + vec2( w * 0.58, -w * 0.36 ) );
  float edgeLit = clamp( 0.62 + ( d - towardSun ) * 1.75, 0.20, 1.18 );
  vec3 ray = normalize( vWPos - uCam );
  float silver = pow( clamp( dot( ray, normalize( uSunDir ) ), 0.0, 1.0 ), 3.0 );
  float horizDist = length( vWPos.xz - uCam.xz );
  float fade = 1.0 - smoothstep( 4200.0, 14800.0, horizDist );
  vec3 bellyCol = uCol * vec3( 0.61, 0.64, 0.69 );
  vec3 litCol = uCol * vec3( 0.98, 0.975, 0.955 );
  float thick = smoothstep( uCover + 0.06, uCover + 0.54, d );
  vec3 col = mix( bellyCol, litCol, clamp( edgeLit * ( 1.0 - thick * 0.48 ), 0.0, 1.0 ) );
  col += uCol * vec3( 0.042, 0.038, 0.032 ) * silver * ( 1.0 - c * 0.6 );
  gl_FragColor = vec4( col, alpha * fade * 0.95 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cloudMat);
  cloudPlane.frustumCulled = false;
  cloudPlane.renderOrder = -10;
  cloudPlane.userData.gtaoIgnore = true;
  group.add(cloudPlane);

  // Tire smoke & skidmarks
  const maxSmoke = Math.max(24, Math.min(120, Math.floor(quality.parts * 0.24)));
  const sPos = new Float32Array(maxSmoke * 3);
  const sLife = new Float32Array(maxSmoke);
  const sSize = new Float32Array(maxSmoke);
  const sVel = new Float32Array(maxSmoke * 3);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aLife', new THREE.BufferAttribute(sLife, 1));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  const smokePts = new THREE.Points(
    sGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float aLife; attribute float aSize; varying float vLife;
void main(){ vLife=aLife; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*210.0/max(-mv.z,1.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vLife;
void main(){ float r=length(gl_PointCoord-0.5); if(r>0.5)discard; float soft=1.0-smoothstep(0.08,0.5,r); gl_FragColor=vec4(0.46,0.44,0.40,vLife*vLife*0.42*soft); }`,
    }),
  );
  smokePts.frustumCulled = false;
  smokePts.userData.gtaoIgnore = true;
  group.add(smokePts);

  const maxSkid = Math.max(20, Math.min(80, Math.floor(quality.parts * 0.16)));
  const kPos = new Float32Array(maxSkid * 6);
  const kVertLife = new Float32Array(maxSkid * 2);
  const kSegLife = new Float32Array(maxSkid);
  const kGeo = new THREE.BufferGeometry();
  kGeo.setAttribute('position', new THREE.BufferAttribute(kPos, 3));
  kGeo.setAttribute('aLife', new THREE.BufferAttribute(kVertLife, 1));
  const skidLines = new THREE.LineSegments(
    kGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'attribute float aLife; varying float vLife; void main(){ vLife=aLife; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying float vLife; void main(){ gl_FragColor=vec4(0.07,0.06,0.055,vLife*0.34); }',
    }),
  );
  skidLines.frustumCulled = false;
  skidLines.userData.gtaoIgnore = true;
  group.add(skidLines);

  // Wrapped lightweight grass layer (realistics_grass_06.glb) + dynamic custom foliage manifest layers
  const extTuftSize = Math.min(quality.gsize, 42);
  const extTuftUniforms = {
    ...grassUniforms,
    uCam: { value: new THREE.Vector3() },
    uSize: { value: extTuftSize },
  };

  const applyExternalGrassWrapShader = (
    baseMat: THREE.Material,
    uObj: Record<string, { value: unknown }>,
    swayScale: number,
    alphaThresh: number,
    tag: string,
  ): THREE.Material => {
    const mat = baseMat.clone();
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uObj);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uCam;
uniform float uSize;
uniform float uTime;
uniform float uWind;
uniform sampler2D uGround;
uniform sampler2D uHeight;
uniform vec4 uGO;
uniform vec4 uHO;
uniform vec2 uHN;`,
        )
        .replace(
          '#include <project_vertex>',
          `vec2 gB = instanceMatrix[3].xz;
vec2 gW = mod( gB - uCam.xz, uSize ) - 0.5 * uSize + uCam.xz;
vec4 gSample = texture2D( uGround, ( gW - uGO.xy ) * uGO.zw );
float gM = gSample.a;
float gD = length( gW - uCam.xz ) / ( 0.5 * uSize );
float gHash = fract( sin( dot( gB, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
float gKeep = 1.0 - smoothstep( 0.56, 0.98, gD ) * 0.55;
float gS = smoothstep( ${alphaThresh.toFixed(2)}, ${(alphaThresh + 0.18).toFixed(2)}, gM ) * ( 1.0 - smoothstep( 0.76, 0.99, gD ) );
if ( gS < 0.02 || gHash > gKeep ) {
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  return;
}
vec4 gp = instanceMatrix * vec4( transformed, 1.0 );
vec3 gL = ( gp.xyz - vec3( gB.x, 0.0, gB.y ) ) * gS;
float gH = texture2D( uHeight, ( ( gW - uHO.xy ) * uHO.z + 0.5 ) * uHN ).r + uHO.w;
float gP = uTime * 1.45 + gW.x * 0.31 + gW.y * 0.25;
float gY = max( 0.0, transformed.y );
float gK = gY * gY * uWind * ${swayScale.toFixed(2)} * gS;
gL.x += ( sin( gP ) * 0.10 + sin( gP * 2.1 + gW.y ) * 0.045 ) * gK;
gL.z += cos( gP * 0.88 ) * 0.075 * gK;
gp = vec4( gW.x + gL.x, gH + gL.y - 0.02, gW.y + gL.z, 1.0 );
vec4 mvPosition = viewMatrix * gp;
gl_Position = projectionMatrix * mvPosition;`,
        )
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = gp;');
    };
    mat.customProgramCacheKey = () => `chelmek_ext_grass_v1_${tag}_${alphaThresh}`;
    return mat;
  };

  let disposedEnv = false;
  const extTuftMeshes: THREE.InstancedMesh[] = [];
  const customFlowerMeshes: THREE.InstancedMesh[] = [];
  const extClonedMats: THREE.Material[] = [];
  const extTuftMax = Math.max(72, Math.min(180, Math.round(quality.grass * 0.08)));
  const customFlowerMax = Math.max(48, Math.min(140, Math.round(quality.flowers * 0.35)));

  let smokeCursor = 0;
  let skidCursor = 0;
  let smokeDirty = false;
  let skidDirty = false;
  const smoothMix = new THREE.Vector3(0, 1, 0);

  let grassCap = quality.grass;
  let tallGrassCap = tallGrassCount;
  let weedCap = weedCount;
  let flowerCap = quality.flowers;
  let pebbleCap = pebbleCount;
  let photoGrassCap = photoGrassCount;
  let photoFlowerCap = photoFlowerCount;
  let extTuftCap = extTuftMax;
  let customFlowerCap = customFlowerMax;
  let densityScale = 1;

  const applyCounts = () => {
    grassIm.count = Math.max(400, Math.min(quality.grass, Math.round(grassCap * densityScale)));
    tallGrassIm.count = Math.max(140, Math.min(tallGrassCount, Math.round(tallGrassCap * densityScale)));
    weedIm.count = Math.max(90, Math.min(weedCount, Math.round(weedCap * densityScale)));
    flowerIm.count = Math.max(80, Math.min(quality.flowers, Math.round(flowerCap * densityScale)));
    pebbleIm.count = Math.max(180, Math.min(pebbleCount, Math.round(pebbleCap * densityScale)));
    if (photoGrassLayer) {
      photoGrassLayer.im.count = Math.max(240, Math.min(photoGrassCount, Math.round(photoGrassCap * densityScale)));
    }
    if (photoFlowerLayer) {
      photoFlowerLayer.im.count = Math.max(120, Math.min(photoFlowerCount, Math.round(photoFlowerCap * densityScale)));
    }
    const tuftCount = Math.max(48, Math.min(extTuftMax, Math.round(extTuftCap * densityScale)));
    for (const im of extTuftMeshes) im.count = tuftCount;
    const custFlowerCount = Math.max(24, Math.min(customFlowerMax, Math.round(customFlowerCap * densityScale)));
    for (const im of customFlowerMeshes) im.count = custFlowerCount;
  };

  const buildExtField = (
    prefab: BakedPrefab,
    count: number,
    areaSize: number,
    seed: number,
    sMin: number,
    sMax: number,
    uObj: Record<string, { value: unknown }>,
    swayScale: number,
    alphaThresh: number,
    tagPrefix: string,
    clusterSize: number,
    clusterSpread: number,
  ): THREE.InstancedMesh[] => {
    const matsMatrix = new Float32Array(count * 16);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      if (clusterSize > 1 && clusterSpread > 0) {
        const grp = Math.floor(i / clusterSize);
        const bx = hashNoise(grp, seed, 1) * areaSize;
        const bz = hashNoise(grp, seed, 2) * areaSize;
        const ang = hashNoise(i, seed, 11) * Math.PI * 2;
        const rad = Math.pow(hashNoise(i, seed, 12), 0.72) * clusterSpread;
        p.set((bx + Math.cos(ang) * rad + areaSize) % areaSize, 0, (bz + Math.sin(ang) * rad + areaSize) % areaSize);
      } else {
        p.set(hashNoise(i, seed, 1) * areaSize, 0, hashNoise(i, seed, 2) * areaSize);
      }
      q.setFromAxisAngle(up, hashNoise(i, seed, 3) * Math.PI * 2);
      const sv = sMin + (sMax - sMin) * hashNoise(i, seed, 4);
      s.set(sv, sv, sv);
      m.compose(p, q, s);
      m.toArray(matsMatrix, i * 16);
    }

    const outMeshes: THREE.InstancedMesh[] = [];
    for (let pi = 0; pi < prefab.parts.length; pi++) {
      const part = prefab.parts[pi];
      const wrappedMats = part.mats.map((orig, mi) => {
        const wm = applyExternalGrassWrapShader(orig, uObj, swayScale, alphaThresh, `${tagPrefix}_${pi}_${mi}`);
        extClonedMats.push(wm);
        return wm;
      });
      const matArg = wrappedMats.length === 1 ? wrappedMats[0] : wrappedMats;
      const im = new THREE.InstancedMesh(part.geo, matArg, count);
      im.instanceMatrix.array.set(matsMatrix);
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      im.userData.gtaoIgnore = true;
      group.add(im);
      outMeshes.push(im);
    }
    return outMeshes;
  };

  const loadFallbackGrassPack = () => {
    loadGrassPack()
      .then((pack) => {
        if (disposedEnv) return;
        const tuftMeshes = buildExtField(
          pack.tuft,
          extTuftMax,
          extTuftSize,
          131,
          0.72,
          1.28,
          extTuftUniforms,
          0.85,
          0.26,
          'tuft',
          3,
          1.4,
        );
        extTuftMeshes.push(...tuftMeshes);
        grassIm.visible = false;
        tallGrassIm.visible = false;
        weedIm.visible = false;
        if (photoGrassLayer) photoGrassLayer.im.visible = false;
        applyCounts();
      })
      .catch((err) => {
        console.warn('[ChelmekEnvFx] Optional grass models unavailable, keeping procedural grass:', err instanceof Error ? err.message : err);
      });
  };

  loadConfiguredFoliagePack()
    .then((customPack) => {
      if (disposedEnv) return;
      const customGrass = customPack.byCategory.grass;
      if (customGrass.length > 0) {
        const perGrass = Math.max(48, Math.round(extTuftMax / customGrass.length));
        customGrass.forEach((entry, idx) => {
          extTuftMeshes.push(
            ...buildExtField(
              entry.prefab,
              Math.min(extTuftMax, Math.round(perGrass * entry.spec.density)),
              extTuftSize,
              211 + idx * 17,
              entry.spec.minScale,
              entry.spec.maxScale,
              extTuftUniforms,
              entry.spec.windSway,
              0.24,
              `cgrass_${idx}`,
              3,
              1.35,
            ),
          );
        });
        grassIm.visible = false;
        tallGrassIm.visible = false;
        weedIm.visible = false;
        if (photoGrassLayer) photoGrassLayer.im.visible = false;
      } else {
        loadFallbackGrassPack();
      }

      const customFlowers = customPack.byCategory.flower;
      if (customFlowers.length > 0) {
        const perFlower = Math.max(32, Math.round(customFlowerMax / customFlowers.length));
        customFlowers.forEach((entry, idx) => {
          customFlowerMeshes.push(
            ...buildExtField(
              entry.prefab,
              Math.min(customFlowerMax, Math.round(perFlower * entry.spec.density)),
              extTuftSize,
              307 + idx * 19,
              entry.spec.minScale,
              entry.spec.maxScale,
              extTuftUniforms,
              entry.spec.windSway,
              0.38,
              `cflower_${idx}`,
              2,
              0.95,
            ),
          );
        });
        flowerIm.visible = false;
        if (photoFlowerLayer) photoFlowerLayer.im.visible = false;
      }

      if (customGrass.length > 0 || customFlowers.length > 0) {
        applyCounts();
      }
    })
    .catch((err) => {
      console.warn('[ChelmekEnvFx] Optional custom foliage manifest unavailable:', err instanceof Error ? err.message : err);
      loadFallbackGrassPack();
    });

  return {
    group,
    emitSmoke: (x, y, z, mult = 1) => {
      const n = mult > 1.4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const idx = smokeCursor++ % maxSmoke;
        const o = idx * 3;
        sPos[o] = x + (hashNoise(idx, smokeCursor, 1) - 0.5) * 0.25;
        sPos[o + 1] = y + hashNoise(idx, smokeCursor, 2) * 0.15;
        sPos[o + 2] = z + (hashNoise(idx, smokeCursor, 3) - 0.5) * 0.25;
        sLife[idx] = 1;
        sSize[idx] = 0.65 + hashNoise(idx, smokeCursor, 4) * 0.6 * mult;
        sVel[o] = (hashNoise(idx, smokeCursor, 5) - 0.5) * 0.5;
        sVel[o + 1] = 0.5 + hashNoise(idx, smokeCursor, 6) * 0.55;
        sVel[o + 2] = (hashNoise(idx, smokeCursor, 7) - 0.5) * 0.5;
      }
      smokeDirty = true;
    },
    markSkid: (ax, az, bx, bz, y) => {
      if (Math.hypot(bx - ax, bz - az) < 0.035) return;
      const idx = skidCursor++ % maxSkid;
      const po = idx * 6;
      const lo = idx * 2;
      kPos[po] = ax;
      kPos[po + 1] = y + 0.012;
      kPos[po + 2] = az;
      kPos[po + 3] = bx;
      kPos[po + 4] = y + 0.012;
      kPos[po + 5] = bz;
      kSegLife[idx] = 1.6;
      kVertLife[lo] = 1;
      kVertLife[lo + 1] = 1;
      skidDirty = true;
    },
    step: (dt) => {
      let anySmoke = false;
      for (let i = 0; i < maxSmoke; i++) {
        if (sLife[i] <= 0) continue;
        anySmoke = true;
        const o = i * 3;
        sLife[i] = Math.max(0, sLife[i] - dt / 0.85);
        sPos[o] += sVel[o] * dt;
        sPos[o + 1] += sVel[o + 1] * dt;
        sPos[o + 2] += sVel[o + 2] * dt;
        sVel[o + 1] *= 0.992;
        sSize[i] += dt * 0.42;
      }
      let anySkid = false;
      for (let i = 0; i < maxSkid; i++) {
        if (kSegLife[i] <= 0) continue;
        anySkid = true;
        kSegLife[i] = Math.max(0, kSegLife[i] - dt);
        kVertLife[i * 2] = kVertLife[i * 2 + 1] = Math.min(1, kSegLife[i]);
      }
      if (anySmoke || smokeDirty) {
        sGeo.attributes.position.needsUpdate = true;
        sGeo.attributes.aLife.needsUpdate = true;
        sGeo.attributes.aSize.needsUpdate = true;
        smokeDirty = anySmoke;
      }
      if (anySkid || skidDirty) {
        kGeo.attributes.position.needsUpdate = true;
        kGeo.attributes.aLife.needsUpdate = true;
        skidDirty = anySkid;
      }
    },
    update: (camPos, mix, viewportH, lookX = 0, lookZ = 0) => {
      // Shift wrap center forward along camera view direction (+24% of wrap size) so grass & wildflowers
      // extend ~50% further ahead of the avatar without wasting GPU instances behind the camera
      const fwdLen = Math.hypot(lookX, lookZ);
      const lead = fwdLen > 0.01 ? (grassUniforms.uSize.value * 0.24) / fwdLen : 0;
      grassUniforms.uCam.value.set(camPos.x + lookX * lead, camPos.y, camPos.z + lookZ * lead);
      const leadTuft = fwdLen > 0.01 ? (extTuftSize * 0.24) / fwdLen : 0;
      extTuftUniforms.uCam.value.set(camPos.x + lookX * leadTuft, camPos.y, camPos.z + lookZ * leadTuft);
      smoothMix.x += (mix[0] - smoothMix.x) * 0.03;
      smoothMix.y += (mix[1] - smoothMix.y) * 0.03;
      smoothMix.z += (mix[2] - smoothMix.z) * 0.03;
      pUniforms.uMix.value.copy(smoothMix);
      pUniforms.uScale.value = viewportH * 0.866;
    },
    setLight: (cloudRgb) => {
      cloudUniforms.uCol.value.set(cloudRgb[0], cloudRgb[1], cloudRgb[2]);
      const avg = Math.min(1, (cloudRgb[0] + cloudRgb[1] + cloudRgb[2]) / 6.3);
      pUniforms.uTint.value.set(0.25 + 0.75 * avg, 0.25 + 0.75 * avg, 0.3 + 0.7 * avg);
    },
    setPhotoLight: (keyHex, keyInt, hemiSkyHex, hemiGndHex, night) => {
      const kScale = Math.min(1.85, Math.max(0.28, keyInt * 0.62));
      for (const layer of [photoGrassLayer, photoFlowerLayer]) {
        if (!layer) continue;
        layer.u.uKeyCol.value.setHex(keyHex).multiplyScalar(kScale);
        layer.u.uHemiSky.value.setHex(hemiSkyHex);
        layer.u.uHemiGnd.value.setHex(hemiGndHex);
        layer.u.uNight.value = night;
      }
    },
    setFog: (fogHex, fogDensity) => {
      for (const layer of [photoGrassLayer, photoFlowerLayer]) {
        if (!layer) continue;
        layer.u.uFogCol.value.setHex(fogHex);
        layer.u.uFogDen.value = fogDensity;
      }
    },
    setDensity: (scale) => {
      densityScale = Math.max(0.25, Math.min(1, scale));
      applyCounts();
    },
    setQualityCaps: (maxGrass, maxFlowers) => {
      grassCap = Math.max(400, Math.min(quality.grass, maxGrass));
      tallGrassCap = Math.max(140, Math.min(tallGrassCount, Math.round(grassCap * 0.26)));
      weedCap = Math.max(90, Math.min(weedCount, Math.round(grassCap * 0.16)));
      flowerCap = Math.max(80, Math.min(quality.flowers, maxFlowers));
      pebbleCap = Math.max(180, Math.min(pebbleCount, Math.round(grassCap * 0.24)));
      photoGrassCap = Math.max(240, Math.min(photoGrassCount, Math.round(grassCap * 0.45)));
      photoFlowerCap = Math.max(120, Math.min(photoFlowerCount, Math.round(flowerCap * 1.35)));
      const gRatio = quality.grass > 0 ? grassCap / quality.grass : 1;
      const fRatio = quality.flowers > 0 ? flowerCap / quality.flowers : 1;
      extTuftCap = Math.max(48, Math.min(extTuftMax, Math.round(extTuftMax * gRatio)));
      customFlowerCap = Math.max(24, Math.min(customFlowerMax, Math.round(customFlowerMax * fRatio)));
      applyCounts();
    },
    dispose: () => {
      disposedEnv = true;
      photoGrassLayer?.im.geometry.dispose();
      photoGrassLayer?.mat.dispose();
      photoFlowerLayer?.im.geometry.dispose();
      photoFlowerLayer?.mat.dispose();
      for (const m of extClonedMats) m.dispose();
    },
  };
}
