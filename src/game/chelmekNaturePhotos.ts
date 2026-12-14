import * as THREE from 'three';
import { isStaticHost } from './chelmekAssetUrl';
import {
  NATURE_ATLAS_COUNTS,
  NATURE_PHOTO_CATALOG,
  type NatureAtlasId,
  type NatureCategory,
  type NatureCutoutMode,
  type NaturePhotoEntry,
} from './chelmekNatureCatalog';

export interface NaturePhotoAtlases {
  macro: THREE.DataArrayTexture; // 23 slices: trees (0..14), shrubs & ferns (15..22)
  ground: THREE.DataArrayTexture; // 23 slices: grasses/reeds (0..7), flowers (8..17), mushrooms (18..22)
  fauna: THREE.DataArrayTexture; // 16 slices: birds (0..5), insects (6..9), mammals (10..15)
  getLoadedCount: () => number;
  getTotalCount: () => number;
  dispose: () => void;
}

const SLICE_SIZE = 256;

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Dilate nearest opaque foreground pixel RGB outward into transparent margin pixels
 * so WebGL mipmapping and bilinear filtering NEVER create bright white/cyan halo borders.
 */
function dilateEdges(data: Uint8ClampedArray, size: number, fallbackRgb: [number, number, number]): void {
  const total = size * size;
  let alphaPrev = new Uint8Array(total);
  for (let i = 0; i < total; i++) alphaPrev[i] = data[i * 4 + 3];

  const nextR = new Uint8Array(total);
  const nextG = new Uint8Array(total);
  const nextB = new Uint8Array(total);
  const nextMask = new Uint8Array(total);

  // 4-pass 1px neighbor dilation covers mip levels cleanly without heavy CPU cost
  for (let pass = 0; pass < 4; pass++) {
    nextMask.set(alphaPrev);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const idx = row + x;
        if (alphaPrev[idx] >= 64) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        if (x > 0 && alphaPrev[idx - 1] >= 64) {
          const p = (idx - 1) * 4;
          sr += data[p]; sg += data[p + 1]; sb += data[p + 2]; cnt++;
        }
        if (x + 1 < size && alphaPrev[idx + 1] >= 64) {
          const p = (idx + 1) * 4;
          sr += data[p]; sg += data[p + 1]; sb += data[p + 2]; cnt++;
        }
        if (y > 0 && alphaPrev[idx - size] >= 64) {
          const p = (idx - size) * 4;
          sr += data[p]; sg += data[p + 1]; sb += data[p + 2]; cnt++;
        }
        if (y + 1 < size && alphaPrev[idx + size] >= 64) {
          const p = (idx + size) * 4;
          sr += data[p]; sg += data[p + 1]; sb += data[p + 2]; cnt++;
        }
        if (cnt > 0) {
          nextR[idx] = Math.round(sr / cnt);
          nextG[idx] = Math.round(sg / cnt);
          nextB[idx] = Math.round(sb / cnt);
          nextMask[idx] = 128;
        }
      }
    }
    for (let i = 0; i < total; i++) {
      if (alphaPrev[i] < 64 && nextMask[i] >= 64) {
        const p = i * 4;
        data[p] = nextR[i];
        data[p + 1] = nextG[i];
        data[p + 2] = nextB[i];
      }
    }
    alphaPrev.set(nextMask);
  }

  for (let i = 0; i < total; i++) {
    if (alphaPrev[i] < 64) {
      const p = i * 4;
      data[p] = fallbackRgb[0];
      data[p + 1] = fallbackRgb[1];
      data[p + 2] = fallbackRgb[2];
    }
  }
}

function organicHash(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Process a genuine Wikimedia Commons photograph into a halo-free, alpha-masked cutout
 * ready for GPU DataArrayTexture upload with zero rectangular card artifacts.
 */
function buildCutoutFromPhoto(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  imgW: number,
  imgH: number,
  entry: NaturePhotoEntry,
  size: number,
): Uint8ClampedArray {
  ctx.clearRect(0, 0, size, size);

  // Center-crop / cover with bottom anchor for rooted plants & ground animals
  const isRooted =
    entry.category === 'tree' ||
    entry.category === 'shrub' ||
    entry.category === 'grass' ||
    entry.category === 'flower' ||
    entry.category === 'mushroom' ||
    entry.category === 'mammal';

  const pad = entry.cutout === 'native-png' ? 6 : 0;
  const avail = size - pad * 2;
  const srcAsp = Math.max(0.25, imgW / Math.max(1, imgH));
  let dw = avail;
  let dh = avail;
  let dx = pad;
  let dy = pad;

  if (entry.cutout === 'native-png') {
    if (srcAsp > 1) {
      dh = avail / srcAsp;
      dy = isRooted ? size - pad - dh : (size - dh) * 0.5;
    } else {
      dw = avail * srcAsp;
      dx = (size - dw) * 0.5;
      dy = isRooted ? size - pad - dh : (size - dh) * 0.5;
    }
  } else {
    // Cover-crop central subject tightly
    let sx = 0;
    let sy = 0;
    let sw = imgW;
    let sh = imgH;
    if (srcAsp > 1.05) {
      sw = imgH * 1.05;
      sx = (imgW - sw) * 0.5;
    } else if (srcAsp < 0.95) {
      sh = imgW / 0.95;
      sy = isRooted ? (imgH - sh) * 0.58 : (imgH - sh) * 0.5;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
  }
  if (entry.cutout === 'native-png') {
    ctx.drawImage(img, 0, 0, imgW, imgH, dx, dy, dw, dh);
  }

  const imageData = ctx.getImageData(0, 0, size, size);
  const d = imageData.data;
  const total = size * size;

  // Check if native PNG genuinely has transparent border pixels
  let nativeTransparent = 0;
  if (entry.cutout === 'native-png') {
    for (let x = 0; x < size; x++) {
      if (d[x * 4 + 3] < 200) nativeTransparent++;
      if (d[((size - 1) * size + x) * 4 + 3] < 200) nativeTransparent++;
    }
  }

  const hasTrueNativeAlpha = entry.cutout === 'native-png' && nativeTransparent > size * 0.35;
  const mode: NatureCutoutMode = hasTrueNativeAlpha
    ? 'native-png'
    : entry.category === 'tree' || entry.id === 'bird_stork' || entry.id === 'bird_buzzard'
      ? 'sky-tree'
      : entry.category === 'shrub' || entry.category === 'grass' || entry.category === 'flower'
        ? 'meadow-plant'
        : 'bokeh-wildlife';

  if (!hasTrueNativeAlpha) {
    // 1. Sample border color statistics for adaptive background segmentation
    let br = 0;
    let bg = 0;
    let bb = 0;
    let bCnt = 0;
    const sampleBorderY = mode === 'meadow-plant' ? Math.floor(size * 0.55) : size;
    for (let x = 0; x < size; x += 2) {
      const top = x * 4;
      br += d[top]; bg += d[top + 1]; bb += d[top + 2]; bCnt++;
      if (mode === 'bokeh-wildlife') {
        const bot = ((size - 1) * size + x) * 4;
        br += d[bot]; bg += d[bot + 1]; bb += d[bot + 2]; bCnt++;
      }
    }
    for (let y = 0; y < sampleBorderY; y += 2) {
      const left = y * size * 4;
      const right = (y * size + size - 1) * 4;
      br += d[left] + d[right];
      bg += d[left + 1] + d[right + 1];
      bb += d[left + 2] + d[right + 2];
      bCnt += 2;
    }
    const meanR = br / Math.max(1, bCnt);
    const meanG = bg / Math.max(1, bCnt);
    const meanB = bb / Math.max(1, bCnt);

    // 2. Fast BFS flood-fill from image border removing connected sky / uniform backdrop
    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    const pushSeed = (idx: number) => {
      if (bgMask[idx]) return;
      bgMask[idx] = 1;
      queue[qTail++] = idx;
    };

    for (let x = 0; x < size; x++) {
      pushSeed(x);
      if (mode === 'bokeh-wildlife' || entry.category === 'bird' || entry.category === 'insect') {
        pushSeed((size - 1) * size + x);
      }
    }
    for (let y = 0; y < sampleBorderY; y++) {
      pushSeed(y * size);
      pushSeed(y * size + size - 1);
    }

    const tolGlobal = mode === 'sky-tree' ? 78 : mode === 'bokeh-wildlife' ? 62 : 56;
    const tolLocal = mode === 'sky-tree' ? 30 : 22;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % size;
      const cy = (cur - cx) / size;
      const cp = cur * 4;
      const cr = d[cp];
      const cg = d[cp + 1];
      const cb = d[cp + 2];

      const tryNbr = (nx: number, ny: number) => {
        const ni = ny * size + nx;
        if (bgMask[ni]) return;
        // Protect core center slightly for animals/mushrooms so body isn't eaten through highlights
        const u = nx / size - 0.5;
        const v = ny / size - 0.5;
        if (mode === 'bokeh-wildlife' && u * u + v * v < 0.048) return;
        const np = ni * 4;
        const nr = d[np];
        const ng = d[np + 1];
        const nb = d[np + 2];
        const luma = (nr * 0.299 + ng * 0.587 + nb * 0.114);
        const maxC = Math.max(nr, ng, nb);
        const minC = Math.min(nr, ng, nb);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        const dMean = Math.abs(nr - meanR) * 0.36 + Math.abs(ng - meanG) * 0.36 + Math.abs(nb - meanB) * 0.28;
        const dLoc = Math.abs(nr - cr) * 0.34 + Math.abs(ng - cg) * 0.36 + Math.abs(nb - cb) * 0.3;

        let isBg = dMean < tolGlobal && dLoc < tolLocal;
        if (!isBg && mode === 'sky-tree') {
          const isBlueSky = nb > nr + 14 && nb > ng + 4 && luma > 95;
          const isCloudSky = luma > 168 && sat < 0.22;
          if (isBlueSky || isCloudSky) isBg = true;
        }
        if (isBg) {
          bgMask[ni] = 1;
          queue[qTail++] = ni;
        }
      };

      if (cx > 0) tryNbr(cx - 1, cy);
      if (cx + 1 < size) tryNbr(cx + 1, cy);
      if (cy > 0) tryNbr(cx, cy - 1);
      if (cy + 1 < size) tryNbr(cx, cy + 1);
    }

    // 3. Apply flood-fill + chromatic sky-window removal + natural organic silhouette mask
    //    Guarantees ZERO hard rectangular photo edges even on dense meadow/forest shots!
    const seed = entry.slice * 13.7 + (entry.atlas === 'fauna' ? 101 : entry.atlas === 'ground' ? 53 : 7);
    let opaqueCount = 0;

    for (let y = 0; y < size; y++) {
      const ny = y / (size - 1); // 0 top, 1 bottom
      for (let x = 0; x < size; x++) {
        const nx = x / (size - 1);
        const idx = y * size + x;
        const p = idx * 4;
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const luma = r * 0.299 + g * 0.587 + b * 0.114;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        let a = bgMask[idx] ? 0 : 255;

        // Open real sky gaps & bright pale backdrops peeking between branches, shrubs, flowers & wings
        if (a > 0 && (mode === 'sky-tree' || mode === 'meadow-plant')) {
          const skyBlue = b > r + 16 && b > g + 5 && luma > 96;
          const brightCloud = luma > (mode === 'sky-tree' ? 178 : 206) && sat < 0.18;
          const paleSky = luma > 158 && sat < 0.14 && ny < (mode === 'sky-tree' ? 0.74 : 0.45);
          if (skyBlue || brightCloud || paleSky) {
            a = 0;
          } else if (mode === 'sky-tree' && luma > 146 && sat < 0.22 && b >= r) {
            a = Math.round(255 * Math.max(0, (178 - luma) / 32));
          }
        }

        // Multi-frequency organic botanical silhouette so NO rectangle or oval sticker edge EVER appears
        const dxC = (nx - 0.5) * 2.0;
        const ang = Math.atan2(ny - 0.52, nx - 0.5);
        const w1 =
          Math.sin(ang * 5.0 + seed) * 0.095 +
          Math.sin(ang * 9.0 - seed * 1.7) * 0.068 +
          Math.cos(ang * 15.0 + seed * 2.3) * 0.042;
        const w2 = (organicHash(Math.floor(x / 5), Math.floor(y / 5), seed) - 0.5) * 0.14;
        const wFine = (organicHash(Math.floor(x / 3), Math.floor(y / 3), seed + 19.3) - 0.5) * 0.11;

        let shapeAlpha = 1.0;
        if (entry.category === 'grass') {
          // Fanning airy grass/reed tuft silhouette: spiky separated blades at top, tapered rooted base
          const bladeWave =
            Math.sin(nx * 31.0 + seed) * 0.15 +
            Math.sin(nx * 59.0 - seed * 0.8) * 0.09 +
            Math.cos(nx * 87.0 + seed * 1.4) * 0.045;
          const hReach = 0.12 + Math.abs(dxC) * 0.48 + bladeWave;
          const topCut = ny < hReach ? 0 : Math.min(1, (ny - hReach) / 0.1);
          const halfW = (0.78 - (1.0 - ny) * 0.16) * (ny > 0.84 ? 1.0 - (ny - 0.84) * 2.1 : 1.0) + w2 * 0.65;
          const sideCut = Math.max(0, Math.min(1, (halfW - Math.abs(dxC)) / 0.16));
          const botFade = ny > 0.94 ? Math.max(0, (0.985 - ny) / 0.045) : 1;
          shapeAlpha = topCut * sideCut * botFade;
          // Carve airy slits between blades so grass reads as individual stems, never a solid block
          if (ny < 0.72) {
            const slit = Math.sin(nx * 46.0 + ny * 5.0 + seed) + Math.cos(nx * 73.0 - ny * 3.0) * 0.45;
            if (slit < -0.25 && (ny < 0.42 || g <= r + 14)) shapeAlpha *= 0.1;
          }
        } else if (entry.category === 'flower') {
          // Ragged organic wildflower spray with distinct leafy notches & tapered bottom stem
          const cy = (ny - 0.48) * 2.18;
          const rad = Math.hypot(dxC * 1.18, cy * 1.08) + w1 * 1.2 + w2 * 0.85 + wFine * 0.45;
          shapeAlpha = Math.max(0, Math.min(1, (0.78 - rad) / 0.16));
          if (ny > 0.54 && ny < 0.96 && Math.abs(dxC) < 0.28 + w2 * 0.5) {
            shapeAlpha = Math.max(shapeAlpha, Math.min(1, (0.30 - Math.abs(dxC)) / 0.1) * Math.min(1, (0.97 - ny) / 0.08));
          }
        } else if (entry.category === 'shrub') {
          // Irregular ragged bush/fern spray with interior sky pinholes & tapered lower edges (zero square bottom!)
          const cy = (ny - 0.56) * 2.14;
          const botPinch = ny > 0.72 ? 1.0 + (ny - 0.72) * 1.45 : 1.0;
          const rad = Math.hypot(dxC * 1.16 * botPinch, Math.min(0, cy) * 1.08 + Math.max(0, cy) * 1.32) + w1 * 1.55 + w2 * 1.25 + wFine * 0.65;
          shapeAlpha = Math.max(0, Math.min(1, (0.79 - rad) / 0.15));
          // Open subtle organic leaf gaps along outer perimeter so bush never looks like a cut oval
          if (rad > 0.46 && wFine < -0.025 && luma > 120) shapeAlpha *= 0.15;
          if (ny > 0.92) shapeAlpha *= Math.max(0, (0.975 - ny) / 0.055);
        } else if (entry.category === 'tree') {
          // Ragged airy foliage cluster silhouette with interior pinholes (used for leaf texture & cutouts)
          const cy = (ny - 0.5) * 2.18;
          const rad = Math.hypot(dxC * 1.18, cy) + w1 * 1.65 + w2 * 1.35 + wFine * 0.7;
          shapeAlpha = Math.max(0, Math.min(1, (0.78 - rad) / 0.15));
          if (rad > 0.42 && wFine < -0.02 && luma > 118) shapeAlpha = 0;
        } else if (entry.category === 'mushroom') {
          // Grounded forest-floor mushroom silhouette with soft tapered foot
          const cy = (ny - 0.55) * 2.22;
          const rad = Math.hypot(dxC * 1.26, cy) + w1 * 0.48 + w2 * 0.35;
          shapeAlpha = Math.max(0, Math.min(1, (0.76 - rad) / 0.16));
          if (ny > 0.93) shapeAlpha *= Math.max(0, (0.975 - ny) / 0.045);
        } else if (entry.category === 'bird' || entry.category === 'insect') {
          const cy = (ny - 0.5) * 2.26;
          const rad = Math.hypot(dxC * 1.18, cy) + w1 * 0.52;
          shapeAlpha = Math.max(0, Math.min(1, (0.78 - rad) / 0.18));
        } else {
          // Mammals: soft horizontal profile anchored safely inside margin
          const cy = (ny - 0.54) * 2.24;
          const rad = Math.hypot(dxC * 1.16, cy) + w1 * 0.38;
          shapeAlpha = Math.max(0, Math.min(1, (0.78 - rad) / 0.18));
        }

        // Strict transparent outer frame on ALL 4 sides so mipmaps & ClampToEdge NEVER draw a square edge!
        const padSide = 6;
        const padBot = isRooted ? 4 : 6;
        if (x < padSide || x >= size - padSide || y < padSide || y >= size - padBot) {
          shapeAlpha = 0;
        }

        const outA = Math.round(a * shapeAlpha);
        d[p + 3] = outA;
        if (outA >= 120) opaqueCount++;
      }
    }

    // Safety check: if aggressive sky removal stripped nearly the whole photo, restore soft ragged core
    if (opaqueCount < total * 0.055) {
      for (let y = 0; y < size; y++) {
        const ny = (y / (size - 1) - 0.52) * 2.3;
        for (let x = 0; x < size; x++) {
          const nx = (x / (size - 1) - 0.5) * 2.3;
          if (x < 6 || x >= size - 6 || y < 6 || y >= size - 6) {
            d[(y * size + x) * 4 + 3] = 0;
            continue;
          }
          const ang = Math.atan2(ny, nx);
          const wob = Math.sin(ang * 7.0 + seed) * 0.1 + (organicHash(Math.floor(x / 6), Math.floor(y / 6), seed) - 0.5) * 0.14;
          const r = Math.hypot(nx, ny) + wob;
          d[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (0.68 - r) / 0.2)));
        }
      }
    }
  }

  // 4. Harmonize colors subtly into Chełmek's documentary-realist Central-European olive-moss palette
  const isFloraGreen =
    entry.category === 'tree' || entry.category === 'shrub' || entry.category === 'grass';
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    let r = d[p];
    let g = d[p + 1];
    let b = d[p + 2];
    if (isFloraGreen) {
      // Gently dampen neon-cyan / harsh camera saturation toward earthy Polish olive-moss
      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      r = luma + (r - luma) * 0.86;
      g = luma + (g - luma) * 0.88;
      b = luma + (b - luma) * 0.74;
      r *= 0.94;
      g *= 0.95;
      b *= 0.80;
    } else if (entry.category === 'flower') {
      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      r = luma + (r - luma) * 0.92;
      g = luma + (g - luma) * 0.90;
      b = luma + (b - luma) * 0.86;
    } else {
      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      r = luma + (r - luma) * 0.88;
      g = luma + (g - luma) * 0.88;
      b = luma + (b - luma) * 0.85;
    }
    d[p] = Math.max(0, Math.min(255, Math.round(r)));
    d[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
    d[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }

  const fb: [number, number, number] = isFloraGreen
    ? [62, 74, 34]
    : entry.category === 'flower'
      ? [88, 92, 58]
      : entry.category === 'mushroom'
        ? [82, 66, 46]
        : [74, 72, 64];
  dilateEdges(d, size, fb);

  return d;
}

/** Paint a lightweight, documentary-toned botanical or wildlife silhouette while real proxy photo downloads. */
function paintPlaceholderSlice(ctx: CanvasRenderingContext2D, entry: NaturePhotoEntry, size: number): Uint8ClampedArray {
  ctx.clearRect(0, 0, size, size);
  const rng = seededRng(entry.slice * 997 + entry.id.charCodeAt(0) * 31);
  const cx = size * 0.5;
  const cy = size * 0.54;

  if (entry.category === 'tree' || entry.category === 'shrub') {
    const palette =
      entry.id.includes('pine') || entry.id.includes('spruce')
        ? ['#243018', '#2e3e1e', '#3a4c24', '#485b2c']
        : entry.id.includes('birch')
          ? ['#34461d', '#445925', '#556c2d', '#677f37']
          : ['#2a3719', '#364620', '#445727', '#536830'];
    const blobs = entry.category === 'shrub' ? 42 : 52;
    for (let i = 0; i < blobs; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.65) * size * (entry.category === 'shrub' ? 0.34 : 0.36);
      const bx = cx + Math.cos(a) * rad;
      const by = (entry.category === 'shrub' ? size * 0.64 : cy) + Math.sin(a) * rad * 0.78;
      const br = size * (0.045 + rng() * 0.06);
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    if (entry.id === 'shrub_elder_bloom') {
      ctx.fillStyle = '#ddd9c4';
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc(cx + (rng() - 0.5) * size * 0.48, size * (0.45 + rng() * 0.3), 7 + rng() * 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (entry.category === 'grass') {
    const isReed = entry.id.includes('reed') || entry.id.includes('cattail') || entry.id.includes('rush');
    const cols = isReed ? ['#3e4e24', '#50612d', '#6b6d39', '#7d7343'] : ['#32421d', '#435525', '#586930', '#777442'];
    const count = isReed ? 22 : 30;
    for (let i = 0; i < count; i++) {
      const bx = size * (0.2 + rng() * 0.6);
      const tx = bx + (bx - cx) * (0.45 + rng() * 0.55) + (rng() - 0.5) * 28;
      const ty = size * (0.12 + rng() * 0.38);
      ctx.strokeStyle = cols[Math.floor(rng() * cols.length)];
      ctx.lineWidth = isReed ? 4 + rng() * 3 : 3 + rng() * 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, size - 2);
      ctx.quadraticCurveTo((bx + tx) * 0.5, size * 0.56, tx, ty);
      ctx.stroke();
      if (entry.id === 'grass_cattail' && i % 4 === 0) {
        ctx.strokeStyle = '#4a311d';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(tx, ty + 14);
        ctx.lineTo(tx, ty + 42);
        ctx.stroke();
      }
    }
  } else if (entry.category === 'flower') {
    const petalMap: Record<string, string> = {
      flw_daisy: '#e8e7dc',
      flw_yarrow: '#deddd1',
      flw_dandelion: '#c9a632',
      flw_buttercup: '#c9ab38',
      flw_poppy: '#9e3326',
      flw_cornflower: '#3e5e96',
      flw_goldenrod: '#b5992d',
      flw_fireweed: '#944a72',
      flw_heather: '#7d5370',
      flw_iris: '#c7a42e',
    };
    const pCol = petalMap[entry.id] || '#e2e0d4';
    ctx.strokeStyle = '#3c4e21';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const fx = size * (0.28 + rng() * 0.44);
      const fy = size * (0.24 + rng() * 0.34);
      ctx.beginPath();
      ctx.moveTo(cx + (fx - cx) * 0.35, size - 3);
      ctx.quadraticCurveTo(fx, size * 0.65, fx, fy);
      ctx.stroke();
      ctx.fillStyle = pCol;
      ctx.beginPath();
      ctx.arc(fx, fy, 11 + rng() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (entry.category === 'mushroom') {
    const capCol = entry.id === 'mush_flyagaric' ? '#8f2920' : entry.id === 'mush_chanterelle' ? '#b88f2f' : '#63462c';
    ctx.fillStyle = '#c8beaa';
    ctx.fillRect(cx - 16, size * 0.56, 32, size * 0.42);
    ctx.fillStyle = capCol;
    ctx.beginPath();
    ctx.ellipse(cx, size * 0.54, size * 0.28, size * 0.16, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (entry.category === 'bird') {
    const isDark = entry.id === 'bird_crow' || entry.id === 'bird_buzzard';
    const isWhite = entry.id === 'bird_stork';
    ctx.fillStyle = isWhite ? '#d6d4cc' : isDark ? '#323430' : '#6e726b';
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.24, size * 0.11, -0.1, 0, Math.PI * 2);
    ctx.fill();
    if (entry.id === 'bird_stork' || entry.id === 'bird_buzzard') {
      ctx.fillStyle = isWhite ? '#222424' : '#3d372d';
      ctx.beginPath();
      ctx.ellipse(cx - size * 0.22, cy - 10, size * 0.2, size * 0.06, -0.3, 0, Math.PI * 2);
      ctx.ellipse(cx + size * 0.22, cy - 10, size * 0.2, size * 0.06, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (entry.category === 'insect') {
    const col =
      entry.id === 'ins_peacock'
        ? '#8f3a27'
        : entry.id === 'ins_brimstone'
          ? '#c4b84b'
          : entry.id === 'ins_dragonfly'
            ? '#4f6d7a'
            : '#a8842a';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(cx - 26, cy - 8, 28, 20, -0.3, 0, Math.PI * 2);
    ctx.ellipse(cx + 26, cy - 8, 28, 20, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Mammal calm side-profile silhouette
    const col =
      entry.id === 'mam_boar'
        ? '#3b332b'
        : entry.id === 'mam_fox' || entry.id === 'mam_squirrel'
          ? '#874c28'
          : '#695641';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(cx, size * 0.58, size * 0.27, size * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + size * 0.24, size * 0.42, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - size * 0.18, size * 0.66, 12, size * 0.3);
    ctx.fillRect(cx + size * 0.12, size * 0.66, 12, size * 0.3);
  }

  const d = ctx.getImageData(0, 0, size, size).data;
  dilateEdges(d, size, [56, 66, 32]);
  return d;
}

function makeArrayTexture(count: number, size: number, anisotropy: number): {
  tex: THREE.DataArrayTexture;
  buf: Uint8Array;
} {
  const buf = new Uint8Array(size * size * 4 * count);
  const tex = new THREE.DataArrayTexture(buf, size, size, count);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.flipY = false; // We flip rows explicitly on copy so v=0 is bottom (ground) and v=1 is top!
  return { tex, buf };
}

function copyFlippedIntoSlice(
  dstBuf: Uint8Array,
  sliceIdx: number,
  rgba: Uint8ClampedArray,
  size: number,
): void {
  const rowBytes = size * 4;
  const sliceOffset = sliceIdx * size * rowBytes;
  for (let y = 0; y < size; y++) {
    const srcStart = (size - 1 - y) * rowBytes;
    const dstStart = sliceOffset + y * rowBytes;
    dstBuf.set(rgba.subarray(srcStart, srcStart + rowBytes), dstStart);
  }
}

async function decodeBlob(blob: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode'));
      el.src = url;
    });
    return { src: img, w: img.naturalWidth || 256, h: img.naturalHeight || 256, close: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function createNaturePhotoAtlases(
  anisotropy: number,
  onTreeCardUpgrade?: (kind: 'oak' | 'pine' | 'birch', rgba: Uint8ClampedArray, size: number) => void,
): NaturePhotoAtlases {
  const macroArr = makeArrayTexture(NATURE_ATLAS_COUNTS.macro, SLICE_SIZE, anisotropy);
  const groundArr = makeArrayTexture(NATURE_ATLAS_COUNTS.ground, SLICE_SIZE, anisotropy);
  const faunaArr = makeArrayTexture(NATURE_ATLAS_COUNTS.fauna, SLICE_SIZE, anisotropy);

  const byAtlas: Record<NatureAtlasId, { tex: THREE.DataArrayTexture; buf: Uint8Array; dirty: boolean }> = {
    macro: { ...macroArr, dirty: false },
    ground: { ...groundArr, dirty: false },
    fauna: { ...faunaArr, dirty: false },
  };

  const canvas = document.createElement('canvas');
  canvas.width = SLICE_SIZE;
  canvas.height = SLICE_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Synchronously populate instant placeholder silhouettes (0 network wait on boot)
  if (ctx) {
    for (const entry of NATURE_PHOTO_CATALOG) {
      const rgba = paintPlaceholderSlice(ctx, entry, SLICE_SIZE);
      copyFlippedIntoSlice(byAtlas[entry.atlas].buf, entry.slice, rgba, SLICE_SIZE);
    }
  }
  macroArr.tex.needsUpdate = true;
  groundArr.tex.needsUpdate = true;
  faunaArr.tex.needsUpdate = true;

  let disposed = false;
  let loadedCount = 0;
  const abortCtrl = new AbortController();
  const loadedCategorySample = new Map<NatureCategory, Uint8ClampedArray>();
  const failedEntries: NaturePhotoEntry[] = [];

  // Prioritize key visible flora first (tree foliage cards, shrubs, grasses, daisy/yarrow), then fauna
  const priorityOrder: Record<NatureCategory, number> = {
    tree: 0,
    grass: 1,
    shrub: 2,
    flower: 3,
    bird: 4,
    mammal: 5,
    mushroom: 6,
    insect: 7,
  };
  const queue = [...NATURE_PHOTO_CATALOG].sort(
    (a, b) => priorityOrder[a.category] - priorityOrder[b.category] || a.slice - b.slice,
  );

  const flushDirty = () => {
    if (disposed) return;
    for (const key of ['macro', 'ground', 'fauna'] as const) {
      if (byAtlas[key].dirty) {
        byAtlas[key].tex.needsUpdate = true;
        byAtlas[key].dirty = false;
      }
    }
  };

  const loadAll = async () => {
    if (!ctx) return;
    let cursor = 0;
    let sinceFlush = 0;

    const worker = async () => {
      while (!disposed && cursor < queue.length) {
        const entry = queue[cursor++];
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok && !disposed; attempt++) {
          try {
            const res = await fetch(`/api/nature-photo/${encodeURIComponent(entry.id)}`, {
              signal: abortCtrl.signal,
            });
            if (res.status !== 200) continue;
            const ctype = res.headers.get('content-type') || '';
            if (!ctype.startsWith('image/')) continue;
            const blob = await res.blob();
            if (disposed || blob.size === 0) return;
            const decoded = await decodeBlob(blob);
            if (disposed) {
              decoded.close();
              return;
            }
            const rgba = buildCutoutFromPhoto(ctx, decoded.src, decoded.w, decoded.h, entry, SLICE_SIZE);
            decoded.close();

            copyFlippedIntoSlice(byAtlas[entry.atlas].buf, entry.slice, rgba, SLICE_SIZE);
            byAtlas[entry.atlas].dirty = true;
            loadedCount++;
            sinceFlush++;
            ok = true;

            if (!loadedCategorySample.has(entry.category)) {
              loadedCategorySample.set(entry.category, new Uint8ClampedArray(rgba));
            }
            if (onTreeCardUpgrade) {
              if (entry.id === 'tree_oak_2') onTreeCardUpgrade('oak', rgba, SLICE_SIZE);
              else if (entry.id === 'tree_pine_1') onTreeCardUpgrade('pine', rgba, SLICE_SIZE);
              else if (entry.id === 'tree_birch_2') onTreeCardUpgrade('birch', rgba, SLICE_SIZE);
            }

            if (sinceFlush >= 4) {
              sinceFlush = 0;
              flushDirty();
              // Yield one frame so GPU mipmap upload never causes a stutter
              await new Promise<void>((r) => window.setTimeout(r, 16));
            }
          } catch {
            // Retry once, then fall back gracefully to verified same-category photo or placeholder
          }
        }
        if (!ok && !disposed) {
          failedEntries.push(entry);
        }
      }
    };

    const workers: Promise<void>[] = [];
    for (let i = 0; i < 6; i++) workers.push(worker());
    await Promise.all(workers);

    // Copy verified real photo from the same ecological category for any temporarily unreachable image
    if (!disposed) {
      for (const entry of failedEntries) {
        const sample = loadedCategorySample.get(entry.category);
        if (sample) {
          copyFlippedIntoSlice(byAtlas[entry.atlas].buf, entry.slice, sample, SLICE_SIZE);
          byAtlas[entry.atlas].dirty = true;
        }
      }
      flushDirty();
    }
  };

  if (!isStaticHost()) {
    void loadAll();
  }

  return {
    macro: macroArr.tex,
    ground: groundArr.tex,
    fauna: faunaArr.tex,
    getLoadedCount: () => loadedCount,
    getTotalCount: () => NATURE_PHOTO_CATALOG.length,
    dispose: () => {
      disposed = true;
      abortCtrl.abort();
      macroArr.tex.dispose();
      groundArr.tex.dispose();
      faunaArr.tex.dispose();
    },
  };
}
