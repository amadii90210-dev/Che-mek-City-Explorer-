import * as THREE from 'three';
import { hashNoise } from './chelmekData';
import texAsphaltUrl from '../assets/images/tex_asphalt_road_1796678361688.jpg';
import texBrickUrl from '../assets/images/tex_brick_facade_1796678363207.jpg';
import texRoofTilesUrl from '../assets/images/tex_roof_tiles_1796678364284.jpg';
import texMeadowGrassUrl from '../assets/images/tex_meadow_grass_1796678366056.jpg';

interface PhotoAtlasSet {
  asphalt?: HTMLImageElement;
  brick?: HTMLImageElement;
  roof?: HTMLImageElement;
  grass?: HTMLImageElement;
}

export const TexLayer = {
  PLASTER: 0,
  H_WIN: 1,
  H_DOOR: 2,
  B_WIN: 3,
  SHOP: 4,
  SHOP_DOOR: 5,
  IND: 6,
  IND_GATE: 7,
  BRICK: 8,
  BRICK_WIN: 9,
  GARAGE: 10,
  WOOD: 11,
  CIVIC_WIN: 12,
  CHURCH_WIN: 13,
  CONCRETE: 14,
  ROOF_TILE: 15,
  ROOF_FLAT: 16,
  ROOF_SHEET: 17,
  ASPHALT: 18,
  ASPHALT_C: 19,
  ASPHALT_E: 20,
  PAVING: 21,
  DIRT: 22,
  GRAVEL: 23,
  ZEBRA: 24,
  RAIL: 25,
  CYCLE: 26,
  PLANKS: 27,
  PARKING: 28,
  STEPS: 29,
  FENCE_WOOD: 30,
  FENCE_METAL: 31,
  BALLAST: 32,
  FENCE_SLAT: 33,
  FENCE_STONE: 34,
  FENCE_HEDGE: 35,
  COUNT: 36,
} as const;

export type TexLayerType = (typeof TexLayer)[keyof typeof TexLayer];

function rgbGray(v: number): string {
  const g = Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${g},${g},${g})`;
}

export function tileNoise(size: number, freq: number, seed: number): Float32Array {
  const n = Math.max(2, Math.round(freq));
  const grid = new Float32Array(n * n);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = hashNoise(i, seed, 91);
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * n;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    const sy = fy * fy * (3 - 2 * fy);
    const row0 = (y0 % n) * n;
    const row1 = ((y0 + 1) % n) * n;
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * n;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const sx = fx * fx * (3 - 2 * fx);
      const ix0 = x0 % n;
      const ix1 = (x0 + 1) % n;
      const a = grid[row0 + ix0];
      const b = grid[row0 + ix1];
      const c = grid[row1 + ix0];
      const d = grid[row1 + ix1];
      out[y * size + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}

class AtlasPainter {
  size: number;
  c: CanvasRenderingContext2D;
  m: CanvasRenderingContext2D;
  n1: Float32Array;
  n2: Float32Array;
  n3: Float32Array;

  constructor(size: number) {
    this.size = size;
    const makeCtx = () => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('2D context unavailable');
      return ctx;
    };
    this.c = makeCtx();
    this.m = makeCtx();
    this.n1 = tileNoise(size, size / 2, 1);
    this.n2 = tileNoise(size, 12, 2);
    this.n3 = tileNoise(size, 4, 3);
  }

  base(r: number, g: number, b: number, k1: number, k2: number, k3: number, alphaMask: number): void {
    const s = this.size;
    const img = this.c.createImageData(s, s);
    const d = img.data;
    for (let i = 0; i < s * s; i++) {
      const factor = 1 + k1 * (this.n1[i] - 0.5) + k2 * (this.n2[i] - 0.5) + k3 * (this.n3[i] - 0.5);
      d[i * 4] = Math.max(0, Math.min(255, r * factor));
      d[i * 4 + 1] = Math.max(0, Math.min(255, g * factor));
      d[i * 4 + 2] = Math.max(0, Math.min(255, b * factor));
      d[i * 4 + 3] = 255;
    }
    this.c.putImageData(img, 0, 0);
    this.m.fillStyle = rgbGray(alphaMask);
    this.m.fillRect(0, 0, s, s);
  }

  rect(x: number, y: number, w: number, h: number, color: string, maskVal: number): void {
    const s = this.size;
    this.c.fillStyle = color;
    this.c.fillRect(x * s, y * s, w * s, h * s);
    this.m.fillStyle = rgbGray(maskVal);
    this.m.fillRect(x * s, y * s, w * s, h * s);
  }

  tone(x: number, y: number, w: number, h: number, color: string): void {
    const s = this.size;
    this.c.fillStyle = color;
    this.c.fillRect(x * s, y * s, w * s, h * s);
  }

  shade(x: number, y: number, w: number, h: number, alpha: number): void {
    this.tone(x, y, w, h, `rgba(0,0,0,${alpha})`);
  }

  glass(x: number, y: number, w: number, h: number): void {
    const s = this.size;
    const ctx = this.c;
    // Crisp bright sunlit summer sky reflection on architectural glass
    const grad = ctx.createLinearGradient(0, y * s, 0, (y + h) * s);
    grad.addColorStop(0, '#a6cef0');
    grad.addColorStop(0.28, '#5f90bd');
    grad.addColorStop(0.66, '#2d4459');
    grad.addColorStop(1, '#182430');
    ctx.fillStyle = grad;
    ctx.fillRect(x * s, y * s, w * s, h * s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x * s, y * s, w * s, h * s);
    ctx.clip();
    ctx.fillStyle = 'rgba(242, 248, 255, 0.30)';
    ctx.beginPath();
    ctx.moveTo((x + w * 0.04) * s, y * s);
    ctx.lineTo((x + w * 0.48) * s, y * s);
    ctx.lineTo((x + w * 0.15) * s, (y + h) * s);
    ctx.lineTo((x - w * 0.08) * s, (y + h) * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(244, 240, 228, 0.14)';
    ctx.fillRect((x + 0.01) * s, (y + 0.01) * s, w * 0.22 * s, (h - 0.02) * s);
    ctx.fillStyle = 'rgba(18, 24, 32, 0.34)';
    ctx.fillRect((x + 0.01) * s, (y + h * 0.56) * s, (w - 0.02) * s, h * 0.43 * s);
    ctx.restore();
    this.m.fillStyle = '#000';
    this.m.fillRect(x * s, y * s, w * s, h * s);
  }

  photoTiled(img: HTMLImageElement, tiles: number, alphaMask: number, brightness = 1.0, desat = 0): void {
    const s = this.size;
    const step = s / tiles;
    this.c.save();
    if (brightness !== 1.0 || desat > 0) {
      const sat = Math.max(0, Math.round((1 - desat) * 100));
      const bri = Math.round(brightness * 100);
      this.c.filter = `brightness(${bri}%) saturate(${sat}%)`;
    }
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        this.c.drawImage(img, tx * step, ty * step, step, step);
      }
    }
    this.c.restore();
    this.m.fillStyle = rgbGray(alphaMask);
    this.m.fillRect(0, 0, s, s);
  }

  photoOverlay(img: HTMLImageElement, tiles: number, alpha: number, mode: GlobalCompositeOperation = 'overlay'): void {
    const s = this.size;
    const step = s / tiles;
    this.c.save();
    this.c.globalAlpha = alpha;
    this.c.globalCompositeOperation = mode;
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        this.c.drawImage(img, tx * step, ty * step, step, step);
      }
    }
    this.c.restore();
  }

  win(x: number, y: number, w: number, h: number, panes: number): void {
    this.shade(x - 0.025, y - 0.025, w + 0.05, h + 0.052, 0.34);
    this.rect(x, y, w, h, '#e8e4d8', 128);
    this.shade(x + 0.008, y + 0.008, w - 0.016, h - 0.016, 0.16);
    const pw = (w - 0.024 * (panes + 1)) / panes;
    for (let i = 0; i < panes; i++) {
      const px = x + 0.024 + i * (pw + 0.024);
      this.glass(px, y + 0.024, pw, h - 0.048);
      this.rect(px, y + h * 0.34, pw, 0.014, '#dcd8cc', 128);
    }
    this.rect(x - 0.03, y + h, w + 0.06, 0.03, '#b8b4a8', 128);
    this.shade(x - 0.03, y + h + 0.03, w + 0.06, 0.048, 0.34);
  }

  pack(out: Uint8Array, layer: number): void {
    const s = this.size;
    const cd = this.c.getImageData(0, 0, s, s).data;
    const md = this.m.getImageData(0, 0, s, s).data;
    const base = layer * s * s * 4;
    for (let y = 0; y < s; y++) {
      const sy = s - 1 - y;
      for (let x = 0; x < s; x++) {
        const si = (sy * s + x) * 4;
        const di = base + (y * s + x) * 4;
        out[di] = cd[si];
        out[di + 1] = cd[si + 1];
        out[di + 2] = cd[si + 2];
        out[di + 3] = md[si];
      }
    }
  }
}

function paintBrick(p: AtlasPainter, photos?: PhotoAtlasSet): void {
  if (photos?.brick) {
    // Authentic Polish terracotta clay brick scan (untinted raw full color, alphaMask 128)
    p.photoTiled(photos.brick, 2, 128, 1.12, 0.0);
    p.tone(0, 0.9, 1, 0.1, 'rgba(38, 36, 28, 0.14)');
    return;
  }
  p.base(164, 156, 144, 0.14, 0.1, 0.08, 128);
  const tones = ['#964b36', '#a4553d', '#86422f', '#ae5e44', '#8f4935', '#9d513a', '#7c3c2b'];
  const rows = 40;
  const cols = 12;
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < cols; c++) {
      const u = (c + (r % 2) * 0.5) / cols;
      const bw = 1 / cols - 0.009;
      const bh = 1 / rows - 0.007;
      p.rect(u + 0.0045, r / rows + 0.0035, bw, bh, tones[(hashNoise(r, c, 5) * tones.length) | 0], 128);
      p.shade(u + 0.0045, r / rows + bh, bw, 0.0035, 0.30);
      if (hashNoise(r, c, 11) > 0.68) {
        p.shade(u + 0.0045, r / rows + 0.0035, bw, bh, 0.12);
      }
    }
  }
  p.tone(0, 0.9, 1, 0.1, 'rgba(42, 46, 28, 0.15)');
}

function paintChurchWin(p: AtlasPainter): void {
  const s = p.size;
  const drawArch = (ctx: CanvasRenderingContext2D, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0.5 * s, 0.3 * s, 0.11 * s, Math.PI, 0);
    ctx.rect(0.39 * s, 0.3 * s, 0.22 * s, 0.5 * s);
    ctx.fill();
  };
  drawArch(p.c, '#3d6285');
  drawArch(p.m, '#000');
  p.c.strokeStyle = '#ece6d8';
  p.c.lineWidth = 0.02 * s;
  p.c.beginPath();
  p.c.arc(0.5 * s, 0.3 * s, 0.11 * s, Math.PI, 0);
  p.c.lineTo(0.61 * s, 0.8 * s);
  p.c.lineTo(0.39 * s, 0.8 * s);
  p.c.closePath();
  p.c.stroke();
}

function paintLayer(p: AtlasPainter, layer: TexLayerType, photos?: PhotoAtlasSet): void {
  const paintPlaster = () => {
    p.base(226, 222, 214, 0.14, 0.11, 0.09, 255);
    if (photos?.asphalt) {
      // Fine mineral stucco micro-grain derived from real stone aggregate scan
      p.photoOverlay(photos.asphalt, 2, 0.16, 'soft-light');
    }
    p.shade(0, 0, 1, 0.05, 0.1);
    p.tone(0, 0.89, 1, 0.11, 'rgba(64, 58, 46, 0.14)');
    p.tone(0, 0.05, 1, 0.014, 'rgba(255,255,255,0.09)');
  };
  const paintAsphalt = () => {
    if (photos?.asphalt) {
      // Real photographic European mineral-aggregate asphalt scan (clean daylight visibility)
      p.photoTiled(photos.asphalt, 2, 128, 0.78, 0.08);
      p.shade(0.17, 0, 0.17, 1, 0.09);
      p.shade(0.66, 0, 0.17, 1, 0.09);
      p.tone(0, 0, 0.036, 1, 'rgba(72, 74, 56, 0.14)');
      p.tone(0.964, 0, 0.036, 1, 'rgba(72, 74, 56, 0.14)');
      return;
    }
    p.base(68, 72, 78, 0.44, 0.2, 0.14, 255);
    // Worn damp wheel tracks
    p.shade(0.17, 0, 0.17, 1, 0.12);
    p.shade(0.66, 0, 0.17, 1, 0.12);
    // Subtle dusty shoulder edges
    p.tone(0, 0, 0.045, 1, 'rgba(76, 78, 56, 0.18)');
    p.tone(0.955, 0, 0.045, 1, 'rgba(76, 78, 56, 0.18)');
    p.shade(0, 0, 0.025, 1, 0.14);
    p.shade(0.975, 0, 0.025, 1, 0.14);
    // Fine weathered hairline tar seams
    const s = p.size;
    p.c.strokeStyle = 'rgba(28, 30, 34, 0.28)';
    p.c.lineWidth = Math.max(1, s * 0.0045);
    p.c.beginPath();
    p.c.moveTo(s * 0.49, 0);
    p.c.lineTo(s * 0.505, s * 0.42);
    p.c.lineTo(s * 0.492, s);
    p.c.stroke();
    p.tone(0.046, 0, 0.012, 1, 'rgba(220,218,210,0.08)');
    p.tone(0.942, 0, 0.012, 1, 'rgba(220,218,210,0.08)');
  };
  const stripeCol = '#f2efe6';

  switch (layer) {
    case TexLayer.PLASTER:
      paintPlaster();
      break;
    case TexLayer.H_WIN:
      paintPlaster();
      p.win(0.28, 0.23, 0.44, 0.42, 2);
      break;
    case TexLayer.H_DOOR:
      paintPlaster();
      p.shade(0.31, 0.22, 0.38, 0.78, 0.26);
      p.rect(0.28, 0.2, 0.44, 0.035, '#7c7c76', 128);
      p.rect(0.34, 0.26, 0.32, 0.74, '#5a3b26', 128);
      p.rect(0.37, 0.48, 0.26, 0.21, '#6c4932', 128);
      p.rect(0.37, 0.73, 0.26, 0.21, '#6c4932', 128);
      p.glass(0.39, 0.3, 0.22, 0.14);
      p.rect(0.6, 0.62, 0.022, 0.065, '#d8c38a', 128);
      p.rect(0.28, 0.965, 0.44, 0.035, '#8f8f8a', 128);
      break;
    case TexLayer.B_WIN:
      paintPlaster();
      p.shade(0, 0, 1, 0.015, 0.22);
      p.shade(0.495, 0, 0.012, 1, 0.18);
      p.win(0.06, 0.25, 0.38, 0.4, 3);
      p.win(0.56, 0.19, 0.38, 0.62, 2);
      p.shade(0.51, 0.835, 0.47, 0.045, 0.26);
      p.rect(0.51, 0.795, 0.47, 0.04, '#a8a8a2', 128);
      p.rect(0.52, 0.55, 0.45, 0.245, '#ddd8ca', 128);
      for (let i = 0; i < 8; i++) p.shade(0.53 + i * 0.055, 0.56, 0.012, 0.23, 0.25);
      p.rect(0.51, 0.535, 0.47, 0.02, '#5a5e63', 128);
      break;
    case TexLayer.SHOP:
      paintPlaster();
      p.rect(0.03, 0.28, 0.94, 0.65, '#2b3036', 128);
      p.glass(0.05, 0.31, 0.43, 0.59);
      p.glass(0.52, 0.31, 0.43, 0.59);
      p.tone(0.07, 0.58, 0.39, 0.03, 'rgba(255,255,255,0.24)');
      p.tone(0.54, 0.64, 0.39, 0.03, 'rgba(255,255,255,0.22)');
      p.rect(0, 0.92, 1, 0.08, '#5e5e5a', 128);
      break;
    case TexLayer.SHOP_DOOR:
      paintPlaster();
      p.rect(0.03, 0.18, 0.94, 0.75, '#2b3036', 128);
      p.glass(0.07, 0.22, 0.4, 0.68);
      p.glass(0.53, 0.22, 0.4, 0.68);
      p.rect(0.44, 0.54, 0.016, 0.13, '#d8d8d2', 128);
      p.rect(0.544, 0.54, 0.016, 0.13, '#d8d8d2', 128);
      p.rect(0, 0.92, 1, 0.08, '#5e5e5a', 128);
      break;
    case TexLayer.IND:
    case TexLayer.IND_GATE:
      p.base(218, 222, 226, 0.05, 0.06, 0.06, 255);
      for (let i = 0; i < 24; i++) p.shade(i / 24, 0, 0.5 / 24, 1, 0.12);
      p.rect(0, 0.1, 1, 0.15, '#3e444a', 128);
      for (let i = 0; i < 4; i++) p.glass(0.01 + i * 0.25, 0.115, 0.23, 0.12);
      p.rect(0, 0.88, 1, 0.12, '#7d7d78', 128);
      if (layer === TexLayer.IND_GATE) {
        p.rect(0.1, 0.28, 0.8, 0.72, '#8b949c', 128);
        for (let i = 0; i < 11; i++) p.shade(0.1, 0.28 + i * 0.064, 0.8, 0.014, 0.28);
      }
      break;
    case TexLayer.BRICK:
      paintBrick(p, photos);
      break;
    case TexLayer.BRICK_WIN:
      paintBrick(p, photos);
      p.rect(0.25, 0.18, 0.5, 0.045, '#dfd9cc', 128);
      p.win(0.28, 0.23, 0.44, 0.42, 2);
      break;
    case TexLayer.GARAGE:
      paintPlaster();
      p.shade(0.08, 0.24, 0.84, 0.76, 0.22);
      p.rect(0.1, 0.26, 0.8, 0.74, '#b8bdc2', 128);
      for (let i = 0; i < 9; i++) p.shade(0.1, 0.26 + i * 0.08, 0.8, 0.012, 0.32);
      break;
    case TexLayer.WOOD:
      p.base(140, 100, 64, 0.14, 0.13, 0.1, 128);
      for (let i = 0; i < 10; i++) {
        p.shade(i / 10, 0, 0.1, 1, hashNoise(i, 77) * 0.18);
        p.shade(i / 10, 0, 0.01, 1, 0.45);
      }
      break;
    case TexLayer.CIVIC_WIN:
      paintPlaster();
      p.win(0.09, 0.19, 0.82, 0.5, 4);
      break;
    case TexLayer.CHURCH_WIN:
      paintPlaster();
      paintChurchWin(p);
      break;
    case TexLayer.CONCRETE:
      if (photos?.asphalt) {
        p.photoTiled(photos.asphalt, 2, 128, 1.56, 0.55);
      } else {
        p.base(178, 176, 170, 0.12, 0.1, 0.08, 128);
      }
      break;
    case TexLayer.ROOF_TILE:
      if (photos?.roof) {
        // Real ceramic terracotta roof tile photo with light alphaMask (166) so varied building roof tints blend naturally
        p.photoTiled(photos.roof, 2, 166, 1.14, 0.0);
      } else {
        p.base(218, 212, 206, 0.11, 0.10, 0.08, 255);
        for (let i = 0; i < 8; i++) {
          p.shade(0, i / 8 + 0.085, 1, 0.04, 0.42);
          p.tone(0, i / 8, 1, 0.018, 'rgba(255,255,255,0.18)');
          for (let j = 0; j < 10; j++) {
            const u = (j + (i % 2) * 0.5) / 10;
            p.shade(u, i / 8, 0.012, 1 / 8, 0.34);
            p.tone(u + 0.014, i / 8 + 0.012, 0.012, 1 / 8 - 0.03, 'rgba(255,255,255,0.12)');
            p.shade(u, i / 8, 1 / 10, 1 / 8, hashNoise(i, j, 3) * 0.16);
          }
        }
      }
      break;
    case TexLayer.ROOF_FLAT:
      if (photos?.asphalt) {
        p.photoTiled(photos.asphalt, 2, 128, 0.96, 0.18);
      } else {
        p.base(82, 85, 90, 0.24, 0.16, 0.12, 128);
      }
      p.shade(0, 0.5, 1, 0.012, 0.34);
      p.shade(0.5, 0, 0.012, 1, 0.34);
      p.tone(0, 0.512, 1, 0.008, 'rgba(255,255,255,0.1)');
      break;
    case TexLayer.ROOF_SHEET:
      p.base(210, 214, 218, 0.07, 0.06, 0.06, 255);
      for (let i = 0; i < 8; i++) {
        p.shade(i / 8, 0, 0.018, 1, 0.38);
        p.tone(i / 8 + 0.018, 0, 0.014, 1, 'rgba(255,255,255,0.42)');
      }
      break;
    case TexLayer.ASPHALT:
      paintAsphalt();
      break;
    case TexLayer.ASPHALT_C:
      paintAsphalt();
      p.rect(0.485, 0.24, 0.03, 0.52, stripeCol, 128);
      break;
    case TexLayer.ASPHALT_E:
      paintAsphalt();
      p.rect(0.486, 0.24, 0.028, 0.52, stripeCol, 128);
      p.rect(0.035, 0, 0.024, 1, stripeCol, 128);
      p.rect(0.941, 0, 0.024, 1, stripeCol, 128);
      break;
    case TexLayer.PAVING:
      p.base(172, 168, 160, 0.16, 0.11, 0.09, 255);
      if (photos?.asphalt) {
        p.photoOverlay(photos.asphalt, 2, 0.28, 'soft-light');
      }
      for (let i = 0; i < 10; i++) {
        p.tone(0, i / 10, 1, 0.011, 'rgba(54, 58, 42, 0.38)');
        p.tone(0, i / 10 + 0.011, 1, 0.007, 'rgba(255,255,255,0.12)');
        for (let j = 0; j < 10; j++) {
          const u = (j + (i % 2) * 0.5) / 10;
          p.tone(u, i / 10, 0.01, 0.1, 'rgba(54, 58, 42, 0.32)');
          p.tone(u + 0.01, i / 10 + 0.01, 0.007, 0.08, 'rgba(255,255,255,0.09)');
          p.shade(u + 0.01, i / 10 + 0.01, 0.085, 0.085, hashNoise(i, j, 13) * 0.13);
        }
      }
      break;
    case TexLayer.DIRT:
      p.base(124, 106, 78, 0.24, 0.18, 0.14, 128);
      if (photos?.asphalt) {
        p.photoOverlay(photos.asphalt, 2, 0.3, 'soft-light');
      }
      p.shade(0.18, 0, 0.17, 1, 0.18);
      p.shade(0.65, 0, 0.17, 1, 0.18);
      if (photos?.grass) {
        const s = p.size;
        p.c.save();
        p.c.globalAlpha = 0.82;
        p.c.drawImage(photos.grass, 0, 0, photos.grass.width * 0.2, photos.grass.height, 0, 0, s * 0.11, s);
        p.c.drawImage(photos.grass, photos.grass.width * 0.4, 0, photos.grass.width * 0.2, photos.grass.height, s * 0.41, 0, s * 0.18, s);
        p.c.drawImage(photos.grass, photos.grass.width * 0.8, 0, photos.grass.width * 0.2, photos.grass.height, s * 0.89, 0, s * 0.11, s);
        p.c.restore();
      } else {
        p.tone(0.41, 0, 0.18, 1, 'rgba(72, 114, 46, 0.68)');
        p.tone(0, 0, 0.1, 1, 'rgba(68, 110, 44, 0.72)');
        p.tone(0.9, 0, 0.1, 1, 'rgba(68, 110, 44, 0.72)');
      }
      break;
    case TexLayer.GRAVEL:
      if (photos?.asphalt) {
        p.photoTiled(photos.asphalt, 2, 128, 1.38, 0.12);
      } else {
        p.base(142, 138, 126, 0.42, 0.16, 0.12, 128);
      }
      p.tone(0, 0, 0.11, 1, 'rgba(74, 108, 48, 0.28)');
      p.tone(0.89, 0, 0.11, 1, 'rgba(74, 108, 48, 0.28)');
      break;
    case TexLayer.ZEBRA:
      paintAsphalt();
      for (let i = 0; i < 6; i++) {
        p.rect((2 * i + 0.5) / 12, 0.08, 1 / 12, 0.84, '#f0ede4', 128);
        p.shade((2 * i + 0.5) / 12, 0.25, 1 / 12, 0.18, 0.08);
        p.shade((2 * i + 0.5) / 12, 0.6, 1 / 12, 0.18, 0.08);
      }
      break;
    case TexLayer.RAIL:
      p.base(98, 92, 84, 0.38, 0.15, 0.1, 128);
      for (let i = 0; i < 4; i++) {
        p.rect(0.1, i / 4 + 0.06, 0.8, 0.12, '#4a3a2c', 128);
        p.shade(0.1, i / 4 + 0.16, 0.8, 0.025, 0.38);
      }
      p.rect(0.275, 0, 0.028, 1, '#a9aeb3', 128);
      p.rect(0.697, 0, 0.028, 1, '#a9aeb3', 128);
      break;
    case TexLayer.CYCLE:
      p.base(114, 66, 56, 0.22, 0.12, 0.08, 128);
      break;
    case TexLayer.PLANKS:
      p.base(142, 110, 76, 0.14, 0.11, 0.09, 128);
      for (let i = 0; i < 10; i++) p.shade(0, i / 10, 1, 0.015, 0.45);
      break;
    case TexLayer.PARKING:
      paintAsphalt();
      p.rect(0, 0, 1, 0.04, stripeCol, 128);
      break;
    case TexLayer.STEPS:
      p.base(152, 150, 144, 0.1, 0.08, 0.07, 128);
      for (let i = 0; i < 8; i++) p.shade(0, i / 8, 1, 0.04, 0.42);
      break;
    case TexLayer.FENCE_WOOD:
      p.base(116, 80, 50, 0.12, 0.09, 0.07, 128);
      for (let i = 0; i < 5; i++) {
        p.rect(0.12, 0.08 + i * 0.135, 0.88, 0.105, i % 2 ? '#7b5233' : '#875a38', 128);
        p.shade(0.12, 0.17 + i * 0.135, 0.88, 0.018, 0.36);
      }
      p.rect(0, 0.76, 1, 0.24, '#9a9890', 128);
      p.shade(0, 0.76, 1, 0.03, 0.3);
      p.rect(0, 0.02, 0.13, 0.98, '#8c422f', 128);
      p.rect(0, 0, 0.145, 0.045, '#6b6a65', 128);
      break;
    case TexLayer.FENCE_METAL:
      p.base(54, 58, 64, 0.07, 0.05, 0.04, 128);
      for (let i = 0; i < 10; i++) {
        p.rect(0.13 + i * 0.086, 0.08, 0.048, 0.68, '#2e333a', 128);
        p.shade(0.13 + i * 0.086 + 0.048, 0.08, 0.038, 0.68, 0.32);
      }
      p.rect(0.12, 0.14, 0.88, 0.04, '#24282e', 128);
      p.rect(0.12, 0.68, 0.88, 0.04, '#24282e', 128);
      p.rect(0, 0.75, 1, 0.25, '#a4a29a', 128);
      p.rect(0, 0.02, 0.13, 0.98, '#9c9a92', 128);
      p.rect(0, 0, 0.145, 0.045, '#4a4e54', 128);
      break;
    case TexLayer.BALLAST:
      p.base(118, 112, 104, 0.38, 0.22, 0.18, 128);
      break;
    case TexLayer.FENCE_SLAT:
      p.base(38, 42, 46, 0.08, 0.05, 0.04, 128);
      for (let i = 0; i < 9; i++) {
        p.rect(0.12, 0.08 + i * 0.076, 0.88, 0.054, i % 2 === 0 ? '#2a2e34' : '#333840', 128);
        p.shade(0.12, 0.08 + i * 0.076 + 0.045, 0.88, 0.009, 0.42);
      }
      p.rect(0, 0.76, 1, 0.24, '#9c9a92', 128);
      p.shade(0, 0.76, 1, 0.025, 0.35);
      p.rect(0, 0.02, 0.13, 0.98, '#26282d', 128);
      p.rect(0, 0, 0.145, 0.045, '#1e2024', 128);
      break;
    case TexLayer.FENCE_STONE:
      p.base(140, 134, 124, 0.24, 0.16, 0.12, 128);
      for (let row = 0; row < 6; row++) {
        const ry = 0.08 + row * 0.145;
        p.shade(0, ry, 1, 0.015, 0.48);
        for (let col = 0; col < 4; col++) {
          const shift = (row % 2) * 0.12;
          p.shade(shift + col * 0.25, ry, 0.015, 0.145, 0.42);
        }
      }
      p.rect(0, 0, 1, 0.065, '#b0aca4', 128);
      p.shade(0, 0.065, 1, 0.02, 0.35);
      break;
    case TexLayer.FENCE_HEDGE:
      p.base(46, 78, 38, 0.28, 0.22, 0.16, 128);
      for (let i = 0; i < 40; i++) {
        p.rect(((i * 17) % 100) / 100, ((i * 23) % 100) / 100, 0.08, 0.06, i % 2 ? '#3b6230' : '#274420', 128);
      }
      p.shade(0, 0.85, 1, 0.15, 0.55);
      p.shade(0, 0, 1, 0.06, 0.25);
      break;
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const PHOTO_LAYERS_TO_UPGRADE: readonly TexLayerType[] = [
  TexLayer.PLASTER,
  TexLayer.H_WIN,
  TexLayer.H_DOOR,
  TexLayer.B_WIN,
  TexLayer.SHOP,
  TexLayer.SHOP_DOOR,
  TexLayer.BRICK,
  TexLayer.BRICK_WIN,
  TexLayer.GARAGE,
  TexLayer.CIVIC_WIN,
  TexLayer.CHURCH_WIN,
  TexLayer.CONCRETE,
  TexLayer.ROOF_TILE,
  TexLayer.ROOF_FLAT,
  TexLayer.ASPHALT,
  TexLayer.ASPHALT_C,
  TexLayer.ASPHALT_E,
  TexLayer.PAVING,
  TexLayer.DIRT,
  TexLayer.GRAVEL,
  TexLayer.ZEBRA,
  TexLayer.PARKING,
];

export function buildFacadeTextureArray(size: number, anisotropy: number): THREE.DataArrayTexture {
  const painter = new AtlasPainter(size);
  const data = new Uint8Array(size * size * 4 * TexLayer.COUNT);
  for (let i = 0; i < TexLayer.COUNT; i++) {
    paintLayer(painter, i as TexLayerType);
    painter.pack(data, i);
  }
  const tex = new THREE.DataArrayTexture(data, size, size, TexLayer.COUNT);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;

  // Seamlessly upgrade facade, road, brick, and roof-tile layers with real photographic PBR scans once decoded
  let disposed = false;
  const origDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    disposed = true;
    origDispose();
  };

  void Promise.all([
    loadHtmlImage(texAsphaltUrl),
    loadHtmlImage(texBrickUrl),
    loadHtmlImage(texRoofTilesUrl),
    loadHtmlImage(texMeadowGrassUrl),
  ]).then(([asphalt, brick, roof, grass]) => {
    if (disposed || (!asphalt && !brick && !roof && !grass)) return;
    const photos: PhotoAtlasSet = {
      asphalt: asphalt ?? undefined,
      brick: brick ?? undefined,
      roof: roof ?? undefined,
      grass: grass ?? undefined,
    };
    const upPainter = new AtlasPainter(size);
    for (const layer of PHOTO_LAYERS_TO_UPGRADE) {
      paintLayer(upPainter, layer, photos);
      upPainter.pack(data, layer);
    }
    tex.needsUpdate = true;
  });

  return tex;
}

export interface PhotoGrassBinding {
  texture: THREE.Texture;
  readyUniform: { value: number };
  dispose: () => void;
}

export function createPhotoGrassTexture(anisotropy: number): PhotoGrassBinding {
  const readyUniform = { value: 0 };
  const fallbackData = new Uint8Array([92, 138, 62, 255]);
  const placeholder = new THREE.DataTexture(fallbackData, 1, 1, THREE.RGBAFormat);
  placeholder.colorSpace = THREE.SRGBColorSpace;
  placeholder.needsUpdate = true;

  const tex = new THREE.Texture();
  tex.image = placeholder.image;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;

  let disposed = false;
  void loadHtmlImage(texMeadowGrassUrl).then((img) => {
    if (disposed || !img) return;
    const dim = 512;
    const cv = document.createElement('canvas');
    cv.width = cv.height = dim;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.filter = 'brightness(116%) saturate(112%)';
    ctx.drawImage(img, 0, 0, dim, dim);
    tex.image = cv;
    tex.needsUpdate = true;
    readyUniform.value = 1;
  });

  return {
    texture: tex,
    readyUniform,
    dispose: () => {
      disposed = true;
      tex.dispose();
      placeholder.dispose();
    },
  };
}

export function buildTerrainDetailTexture(): THREE.DataTexture {
  const size = 512;
  const n1 = tileNoise(size, 176, 11);
  const n2 = tileNoise(size, 42, 12);
  const n3 = tileNoise(size, 11, 13);
  const n4 = tileNoise(size, 256, 17);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = n1[i] * 255;
    data[i * 4 + 1] = n2[i] * 255;
    data[i * 4 + 2] = n3[i] * 255;
    data[i * 4 + 3] = n4[i] * 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface EntityTextureSet {
  fabricMap: THREE.CanvasTexture;
  fabricBumpMap: THREE.CanvasTexture;
  leatherMap: THREE.CanvasTexture;
  leatherBumpMap: THREE.CanvasTexture;
  tireMap: THREE.CanvasTexture;
  tireBumpMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  skinMap: THREE.CanvasTexture;
  skinBumpMap: THREE.CanvasTexture;
  skinRoughnessMap: THREE.CanvasTexture;
  irisMap: THREE.CanvasTexture;
  hairStrandMap: THREE.CanvasTexture;
  hairAlphaMap: THREE.CanvasTexture;
  policeHoodMap: THREE.CanvasTexture;
  policeSideMap: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  glassDustMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function buildEntityTextures(anisotropy: number): EntityTextureSet {
  // 1. Ripstop / canvas weave color + bump textures for survivor field jacket, pants & backpack
  const fabC = document.createElement('canvas');
  fabC.width = fabC.height = 256;
  const fabCtx = fabC.getContext('2d')!;
  fabCtx.fillStyle = '#d4d7cf';
  fabCtx.fillRect(0, 0, 256, 256);

  const fabBC = document.createElement('canvas');
  fabBC.width = fabBC.height = 256;
  const fabBCtx = fabBC.getContext('2d')!;
  fabBCtx.fillStyle = '#808080';
  fabBCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const rip = y % 16 === 0;
    fabCtx.fillStyle = rip ? 'rgba(0,0,0,0.14)' : y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
    fabCtx.fillRect(0, y, 256, 1);
    fabBCtx.fillStyle = rip ? '#b8b8b8' : y % 4 === 0 ? '#a8a8a8' : '#585858';
    fabBCtx.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 2) {
    const rip = x % 16 === 0;
    fabCtx.fillStyle = rip ? 'rgba(0,0,0,0.12)' : x % 4 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    fabCtx.fillRect(x, 0, 1, 256);
    fabBCtx.fillStyle = rip ? 'rgba(230,230,230,0.5)' : x % 4 === 0 ? 'rgba(220,220,220,0.35)' : 'rgba(40,40,40,0.35)';
    fabBCtx.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 1600; i++) {
    const px = hashNoise(i, 21) * 256;
    const py = hashNoise(i, 22) * 256;
    fabCtx.fillStyle = hashNoise(i, 19) > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.12)';
    fabCtx.fillRect(px, py, 3, 3);
    fabBCtx.fillStyle = hashNoise(i, 19) > 0.5 ? 'rgba(235,235,235,0.24)' : 'rgba(25,25,25,0.24)';
    fabBCtx.fillRect(px, py, 2, 2);
  }
  const fabricMap = new THREE.CanvasTexture(fabC);
  fabricMap.colorSpace = THREE.SRGBColorSpace;
  fabricMap.wrapS = fabricMap.wrapT = THREE.RepeatWrapping;
  fabricMap.repeat.set(3, 3);
  fabricMap.anisotropy = anisotropy;

  const fabricBumpMap = new THREE.CanvasTexture(fabBC);
  fabricBumpMap.colorSpace = THREE.NoColorSpace;
  fabricBumpMap.wrapS = fabricBumpMap.wrapT = THREE.RepeatWrapping;
  fabricBumpMap.repeat.set(4, 4);
  fabricBumpMap.anisotropy = anisotropy;

  // 2. Worn leather grain color + bump for hiking boots, belt, straps & bike saddle
  const lthC = document.createElement('canvas');
  lthC.width = lthC.height = 128;
  const lthCtx = lthC.getContext('2d')!;
  lthCtx.fillStyle = '#d2c9be';
  lthCtx.fillRect(0, 0, 128, 128);

  const lthBC = document.createElement('canvas');
  lthBC.width = lthBC.height = 128;
  const lthBCtx = lthBC.getContext('2d')!;
  lthBCtx.fillStyle = '#808080';
  lthBCtx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 1400; i++) {
    const px = hashNoise(i, 31) * 128;
    const py = hashNoise(i, 32) * 128;
    const r = 1 + hashNoise(i, 33) * 2.2;
    const bright = hashNoise(i, 34) > 0.5;
    lthCtx.fillStyle = bright ? 'rgba(255,250,242,0.12)' : 'rgba(25,18,14,0.14)';
    lthCtx.fillRect(px, py, r, r);
    lthBCtx.fillStyle = bright ? 'rgba(235,235,235,0.34)' : 'rgba(30,30,30,0.36)';
    lthBCtx.fillRect(px, py, r, r);
  }
  const leatherMap = new THREE.CanvasTexture(lthC);
  leatherMap.colorSpace = THREE.SRGBColorSpace;
  leatherMap.wrapS = leatherMap.wrapT = THREE.RepeatWrapping;
  leatherMap.repeat.set(2, 2);
  leatherMap.anisotropy = anisotropy;

  const leatherBumpMap = new THREE.CanvasTexture(lthBC);
  leatherBumpMap.colorSpace = THREE.NoColorSpace;
  leatherBumpMap.wrapS = leatherBumpMap.wrapT = THREE.RepeatWrapping;
  leatherBumpMap.repeat.set(3, 3);
  leatherBumpMap.anisotropy = anisotropy;

  // 3. Tire tread color + linear bump (subtle dusty earthy rubber tone)
  const tireC = document.createElement('canvas');
  tireC.width = tireC.height = 256;
  const tireCtx = tireC.getContext('2d')!;
  tireCtx.fillStyle = '#292622';
  tireCtx.fillRect(0, 0, 256, 256);
  tireCtx.fillStyle = '#141311';

  const tireBC = document.createElement('canvas');
  tireBC.width = tireBC.height = 256;
  const tireBCtx = tireBC.getContext('2d')!;
  tireBCtx.fillStyle = '#d4d4d4';
  tireBCtx.fillRect(0, 0, 256, 256);
  tireBCtx.fillStyle = '#262626';

  for (let y = 0; y < 256; y += 20) {
    tireCtx.fillRect(14, y, 96, 9);
    tireCtx.fillRect(146, y + 10, 96, 9);
    tireCtx.fillRect(118, y + 4, 20, 6);
    tireBCtx.fillRect(14, y, 96, 9);
    tireBCtx.fillRect(146, y + 10, 96, 9);
    tireBCtx.fillRect(118, y + 4, 20, 6);
  }
  for (let i = 0; i < 920; i++) {
    const px = hashNoise(i, 83) * 256;
    const py = hashNoise(i, 84) * 256;
    const sz = 1.5 + hashNoise(i, 85) * 4.5;
    tireCtx.fillStyle =
      hashNoise(i, 86) > 0.36 ? 'rgba(98, 82, 58, 0.28)' : 'rgba(18, 16, 14, 0.26)';
    tireCtx.fillRect(px, py, sz, sz);
  }
  const tireMap = new THREE.CanvasTexture(tireC);
  tireMap.colorSpace = THREE.SRGBColorSpace;
  tireMap.wrapS = tireMap.wrapT = THREE.RepeatWrapping;
  tireMap.repeat.set(4, 1);
  tireMap.anisotropy = anisotropy;

  const tireBumpMap = new THREE.CanvasTexture(tireBC);
  tireBumpMap.colorSpace = THREE.NoColorSpace;
  tireBumpMap.wrapS = tireBumpMap.wrapT = THREE.RepeatWrapping;
  tireBumpMap.repeat.set(4, 1);
  tireBumpMap.anisotropy = anisotropy;

  // 4. Soft radial contact shadow
  const shadC = document.createElement('canvas');
  shadC.width = shadC.height = 256;
  const shadCtx = shadC.getContext('2d')!;
  const rad = shadCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  rad.addColorStop(0, 'rgba(6, 8, 9, 0.90)');
  rad.addColorStop(0.52, 'rgba(6, 8, 9, 0.48)');
  rad.addColorStop(1, 'rgba(6, 8, 9, 0.0)');
  shadCtx.fillStyle = rad;
  shadCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(shadC);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;

  // 5. MetaHuman Micro-Pore Skin Albedo + Pore Bump + Cavity/Sebum Roughness (256x256 seamless)
  const skinC = document.createElement('canvas');
  skinC.width = skinC.height = 256;
  const skinCtx = skinC.getContext('2d')!;
  skinCtx.fillStyle = '#d8a68a';
  skinCtx.fillRect(0, 0, 256, 256);

  const skinBC = document.createElement('canvas');
  skinBC.width = skinBC.height = 256;
  const skinBCtx = skinBC.getContext('2d')!;
  skinBCtx.fillStyle = '#848484';
  skinBCtx.fillRect(0, 0, 256, 256);

  const skinRC = document.createElement('canvas');
  skinRC.width = skinRC.height = 256;
  const skinRCtx = skinRC.getContext('2d')!;
  skinRCtx.fillStyle = '#929292'; // ~0.57 roughness base
  skinRCtx.fillRect(0, 0, 256, 256);

  // Subtle hemoglobin/melanin undertones & micro-vascular mottling
  for (let i = 0; i < 240; i++) {
    const px = hashNoise(i, 41) * 256;
    const py = hashNoise(i, 42) * 256;
    const radM = 6 + hashNoise(i, 43) * 16;
    const warm = hashNoise(i, 44) > 0.45;
    skinCtx.fillStyle = warm ? 'rgba(196, 102, 82, 0.05)' : 'rgba(235, 198, 166, 0.05)';
    skinCtx.beginPath();
    skinCtx.arc(px, py, radM, 0, Math.PI * 2);
    skinCtx.fill();
    skinRCtx.fillStyle = warm ? 'rgba(95, 95, 95, 0.12)' : 'rgba(165, 165, 165, 0.1)';
    skinRCtx.beginPath();
    skinRCtx.arc(px, py, radM * 0.7, 0, Math.PI * 2);
    skinRCtx.fill();
  }
  // Micro-pores + fine skin creases
  for (let i = 0; i < 4200; i++) {
    const px = hashNoise(i, 51) * 256;
    const py = hashNoise(i, 52) * 256;
    const r = 0.7 + hashNoise(i, 53) * 1.1;
    skinCtx.fillStyle = hashNoise(i, 54) > 0.3 ? 'rgba(155, 96, 76, 0.09)' : 'rgba(255, 236, 222, 0.06)';
    skinCtx.fillRect(px, py, r, r);
    skinBCtx.fillStyle = hashNoise(i, 54) > 0.35 ? 'rgba(38, 38, 38, 0.46)' : 'rgba(218, 218, 218, 0.25)';
    skinBCtx.fillRect(px, py, r, r);
    skinRCtx.fillStyle = hashNoise(i, 55) > 0.4 ? 'rgba(188, 188, 188, 0.3)' : 'rgba(105, 105, 105, 0.22)';
    skinRCtx.fillRect(px, py, r, r);
  }
  const skinMap = new THREE.CanvasTexture(skinC);
  skinMap.colorSpace = THREE.SRGBColorSpace;
  skinMap.wrapS = skinMap.wrapT = THREE.RepeatWrapping;
  skinMap.repeat.set(2, 2);
  skinMap.anisotropy = anisotropy;

  const skinBumpMap = new THREE.CanvasTexture(skinBC);
  skinBumpMap.colorSpace = THREE.NoColorSpace;
  skinBumpMap.wrapS = skinBumpMap.wrapT = THREE.RepeatWrapping;
  skinBumpMap.repeat.set(3, 3);
  skinBumpMap.anisotropy = anisotropy;

  const skinRoughnessMap = new THREE.CanvasTexture(skinRC);
  skinRoughnessMap.colorSpace = THREE.NoColorSpace;
  skinRoughnessMap.wrapS = skinRoughnessMap.wrapT = THREE.RepeatWrapping;
  skinRoughnessMap.repeat.set(3, 3);
  skinRoughnessMap.anisotropy = anisotropy;

  // 6. Detailed two-layer Iris & Sclera Texture (mapped to forward eye hemisphere)
  const irisC = document.createElement('canvas');
  irisC.width = irisC.height = 256;
  const iCtx = irisC.getContext('2d')!;
  iCtx.fillStyle = '#ece9e4';
  iCtx.fillRect(0, 0, 256, 256);
  // Subtle sclera capillaries toward outer border
  for (let i = 0; i < 42; i++) {
    const ang = hashNoise(i, 61) * Math.PI * 2;
    const dist = 76 + hashNoise(i, 62) * 44;
    iCtx.strokeStyle = 'rgba(182, 74, 72, 0.16)';
    iCtx.lineWidth = 0.8;
    iCtx.beginPath();
    iCtx.moveTo(128 + Math.cos(ang) * dist, 128 + Math.sin(ang) * dist);
    iCtx.lineTo(128 + Math.cos(ang + 0.12) * (dist - 16), 128 + Math.sin(ang + 0.12) * (dist - 16));
    iCtx.stroke();
  }
  // Limbal ring + radial hazel/blue-grey iris fibers + pupil
  const irisGrad = iCtx.createRadialGradient(128, 128, 12, 128, 128, 52);
  irisGrad.addColorStop(0, '#0a0c10');
  irisGrad.addColorStop(0.28, '#0b0d12');
  irisGrad.addColorStop(0.32, '#7d633e');
  irisGrad.addColorStop(0.55, '#4c6d75');
  irisGrad.addColorStop(0.88, '#28414b');
  irisGrad.addColorStop(1, '#1a272e');
  iCtx.fillStyle = irisGrad;
  iCtx.beginPath();
  iCtx.arc(128, 128, 52, 0, Math.PI * 2);
  iCtx.fill();
  for (let i = 0; i < 90; i++) {
    const ang = (i / 90) * Math.PI * 2;
    iCtx.strokeStyle = i % 2 === 0 ? 'rgba(175, 205, 196, 0.28)' : 'rgba(42, 60, 58, 0.35)';
    iCtx.lineWidth = 1.1;
    iCtx.beginPath();
    iCtx.moveTo(128 + Math.cos(ang) * 18, 128 + Math.sin(ang) * 18);
    iCtx.lineTo(128 + Math.cos(ang) * 48, 128 + Math.sin(ang) * 48);
    iCtx.stroke();
  }
  iCtx.fillStyle = '#07080a';
  iCtx.beginPath();
  iCtx.arc(128, 128, 15, 0, Math.PI * 2);
  iCtx.fill();
  const irisMap = new THREE.CanvasTexture(irisC);
  irisMap.colorSpace = THREE.SRGBColorSpace;
  irisMap.anisotropy = anisotropy;

  // 7. Anisotropic Strand-Based Hair Card Color + Alpha Mask
  const hairC = document.createElement('canvas');
  hairC.width = hairC.height = 256;
  const hCtx = hairC.getContext('2d')!;
  hCtx.fillStyle = '#2c2019';
  hCtx.fillRect(0, 0, 256, 256);

  const hairAC = document.createElement('canvas');
  hairAC.width = hairAC.height = 256;
  const haCtx = hairAC.getContext('2d')!;
  haCtx.fillStyle = '#000000';
  haCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 220; i++) {
    const x = hashNoise(i, 71) * 256;
    const w = 1.1 + hashNoise(i, 72) * 2.1;
    const len = 170 + hashNoise(i, 73) * 86;
    const shade = hashNoise(i, 74);
    hCtx.fillStyle = shade > 0.65 ? '#4c382a' : shade > 0.25 ? '#2f221a' : '#1b1410';
    hCtx.fillRect(x, 0, w, len);
    const alpha = Math.round((0.55 + 0.45 * hashNoise(i, 75)) * 255);
    haCtx.fillStyle = `rgb(${alpha},${alpha},${alpha})`;
    haCtx.fillRect(x, 0, w, len);
  }
  const hairStrandMap = new THREE.CanvasTexture(hairC);
  hairStrandMap.colorSpace = THREE.SRGBColorSpace;
  hairStrandMap.wrapS = THREE.RepeatWrapping;
  hairStrandMap.wrapT = THREE.ClampToEdgeWrapping;
  hairStrandMap.anisotropy = anisotropy;

  const hairAlphaMap = new THREE.CanvasTexture(hairAC);
  hairAlphaMap.colorSpace = THREE.NoColorSpace;
  hairAlphaMap.wrapS = THREE.RepeatWrapping;
  hairAlphaMap.wrapT = THREE.ClampToEdgeWrapping;
  hairAlphaMap.anisotropy = anisotropy;

  // 8. Polish POLICJA hood decal (satin silver-white hood + muted reflective cobalt blue band + single POLICJA)
  const phC = document.createElement('canvas');
  phC.width = 512;
  phC.height = 256;
  const phCtx = phC.getContext('2d')!;
  const phGrad = phCtx.createLinearGradient(0, 0, 0, 256);
  phGrad.addColorStop(0, '#dadde2');
  phGrad.addColorStop(1, '#c7ccd4');
  phCtx.fillStyle = phGrad;
  phCtx.fillRect(0, 0, 512, 256);

  const blueGrad = phCtx.createLinearGradient(0, 0, 0, 256);
  blueGrad.addColorStop(0, '#2c65b8');
  blueGrad.addColorStop(0.55, '#1d4d98');
  blueGrad.addColorStop(1, '#143974');
  phCtx.fillStyle = blueGrad;
  phCtx.beginPath();
  phCtx.moveTo(0, 0);
  phCtx.lineTo(54, 0);
  phCtx.lineTo(138, 198);
  phCtx.lineTo(374, 198);
  phCtx.lineTo(458, 0);
  phCtx.lineTo(512, 0);
  phCtx.lineTo(512, 256);
  phCtx.lineTo(0, 256);
  phCtx.closePath();
  phCtx.fill();

  phCtx.fillStyle = '#d4d8de';
  phCtx.beginPath();
  phCtx.moveTo(46, 0);
  phCtx.lineTo(466, 0);
  phCtx.lineTo(382, 186);
  phCtx.lineTo(130, 186);
  phCtx.closePath();
  phCtx.fill();

  phCtx.fillStyle = '#e4e7ec';
  phCtx.fillRect(0, 188, 512, 8);
  phCtx.fillStyle = '#bcc83e';
  phCtx.fillRect(0, 240, 512, 8);

  phCtx.fillStyle = '#1d4c96';
  phCtx.font = '900 54px "Inter", "Segoe UI", Arial, sans-serif';
  phCtx.textAlign = 'center';
  phCtx.textBaseline = 'middle';
  phCtx.fillText('POLICJA', 256, 118);

  // Faint road dust gradient near front lip
  const phDust = phCtx.createLinearGradient(0, 195, 0, 256);
  phDust.addColorStop(0, 'rgba(72, 62, 48, 0.0)');
  phDust.addColorStop(1, 'rgba(62, 52, 38, 0.22)');
  phCtx.fillStyle = phDust;
  phCtx.fillRect(0, 195, 512, 61);

  const policeHoodMap = new THREE.CanvasTexture(phC);
  policeHoodMap.colorSpace = THREE.SRGBColorSpace;
  policeHoodMap.anisotropy = anisotropy;

  // 9. Polish POLICJA side reflective stripe
  const psC = document.createElement('canvas');
  psC.width = 512;
  psC.height = 96;
  const psCtx = psC.getContext('2d')!;
  const psGrad = psCtx.createLinearGradient(0, 0, 0, 96);
  psGrad.addColorStop(0, '#2e6ac0');
  psGrad.addColorStop(0.5, '#1d4d98');
  psGrad.addColorStop(1, '#143872');
  psCtx.fillStyle = psGrad;
  psCtx.fillRect(0, 0, 512, 96);

  psCtx.fillStyle = '#dce0e6';
  psCtx.fillRect(0, 0, 512, 7);
  psCtx.fillRect(0, 89, 512, 7);
  psCtx.fillStyle = '#bcc83e';
  psCtx.fillRect(0, 82, 512, 6);

  psCtx.fillStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i < 3; i++) {
    const ox = 22 + i * 24;
    psCtx.fillRect(ox, 16, 10, 58);
    psCtx.fillRect(480 - ox, 16, 10, 58);
  }
  psCtx.fillStyle = '#eef1f5';
  psCtx.font = '900 50px "Inter", "Segoe UI", Arial, sans-serif';
  psCtx.textAlign = 'center';
  psCtx.textBaseline = 'middle';
  psCtx.fillText('POLICJA', 256, 48);

  const policeSideMap = new THREE.CanvasTexture(psC);
  policeSideMap.colorSpace = THREE.SRGBColorSpace;
  policeSideMap.anisotropy = anisotropy;

  // 10. Weathered Polish European license plate (PL + KOS 482K)
  const plC = document.createElement('canvas');
  plC.width = 256;
  plC.height = 64;
  const plCtx = plC.getContext('2d')!;
  plCtx.fillStyle = '#d3d4ce';
  plCtx.fillRect(0, 0, 256, 64);
  plCtx.strokeStyle = '#1b1d20';
  plCtx.lineWidth = 4;
  plCtx.strokeRect(2, 2, 252, 60);
  plCtx.fillStyle = '#1b438f';
  plCtx.fillRect(4, 4, 28, 56);
  plCtx.strokeStyle = '#d9b53b';
  plCtx.lineWidth = 1.6;
  plCtx.setLineDash([2, 2.6]);
  plCtx.beginPath();
  plCtx.arc(18, 22, 6.5, 0, Math.PI * 2);
  plCtx.stroke();
  plCtx.setLineDash([]);
  plCtx.fillStyle = '#ebedf0';
  plCtx.font = '800 14px "Inter", Arial, sans-serif';
  plCtx.textAlign = 'center';
  plCtx.textBaseline = 'middle';
  plCtx.fillText('PL', 18, 46);
  plCtx.fillStyle = '#191b1f';
  plCtx.font = '900 35px "Inter", "Segoe UI", Arial, sans-serif';
  plCtx.fillText('KOS 482K', 142, 34);
  const grimeGrad = plCtx.createLinearGradient(0, 18, 0, 64);
  grimeGrad.addColorStop(0, 'rgba(66, 54, 40, 0.04)');
  grimeGrad.addColorStop(1, 'rgba(54, 42, 28, 0.46)');
  plCtx.fillStyle = grimeGrad;
  plCtx.fillRect(0, 18, 256, 46);
  for (let i = 0; i < 65; i++) {
    plCtx.fillStyle = 'rgba(58, 46, 32, 0.25)';
    plCtx.fillRect(hashNoise(i, 95) * 256, 20 + hashNoise(i, 96) * 44, 2 + hashNoise(i, 97) * 5, 2 + hashNoise(i, 98) * 3);
  }

  const plateMap = new THREE.CanvasTexture(plC);
  plateMap.colorSpace = THREE.SRGBColorSpace;
  plateMap.anisotropy = anisotropy;

  // 11. Smudged dusty automotive glass roughness map (photographic water spots, streaks & overcast haze)
  const gdC = document.createElement('canvas');
  gdC.width = gdC.height = 256;
  const gdCtx = gdC.getContext('2d')!;
  gdCtx.fillStyle = '#9c9c9c';
  gdCtx.fillRect(0, 0, 256, 256);
  const gdRad = gdCtx.createRadialGradient(128, 138, 26, 128, 128, 146);
  gdRad.addColorStop(0, '#303030');
  gdRad.addColorStop(0.55, '#4b4b4b');
  gdRad.addColorStop(0.82, '#8b8b8b');
  gdRad.addColorStop(1, '#c8c8c8');
  gdCtx.fillStyle = gdRad;
  gdCtx.fillRect(0, 0, 256, 256);
  // Broad soft dust clouds & smudge patches matching weathered rear/side windows
  for (let i = 0; i < 360; i++) {
    const px = hashNoise(i, 91) * 256;
    const py = hashNoise(i, 92) * 256;
    const r = 4 + hashNoise(i, 93) * 18;
    const dusty = hashNoise(i, 94) > 0.38;
    gdCtx.fillStyle = dusty ? 'rgba(218,218,218,0.16)' : 'rgba(28,28,28,0.14)';
    gdCtx.beginPath();
    gdCtx.arc(px, py, r, 0, Math.PI * 2);
    gdCtx.fill();
  }
  // Subtle vertical rain-dust streaks along lower/outer window
  for (let i = 0; i < 48; i++) {
    const sx = hashNoise(i, 101) * 256;
    const sy = hashNoise(i, 102) * 180;
    const sh = 24 + hashNoise(i, 103) * 68;
    gdCtx.fillStyle = 'rgba(210,210,210,0.12)';
    gdCtx.fillRect(sx, sy, 1.5 + hashNoise(i, 104) * 2.5, sh);
  }
  const glassDustMap = new THREE.CanvasTexture(gdC);
  glassDustMap.colorSpace = THREE.NoColorSpace;
  glassDustMap.wrapS = glassDustMap.wrapT = THREE.RepeatWrapping;
  glassDustMap.anisotropy = anisotropy;

  return {
    fabricMap,
    fabricBumpMap,
    leatherMap,
    leatherBumpMap,
    tireMap,
    tireBumpMap,
    contactShadowMap,
    skinMap,
    skinBumpMap,
    skinRoughnessMap,
    irisMap,
    hairStrandMap,
    hairAlphaMap,
    policeHoodMap,
    policeSideMap,
    plateMap,
    glassDustMap,
    dispose: () => {
      fabricMap.dispose();
      fabricBumpMap.dispose();
      leatherMap.dispose();
      leatherBumpMap.dispose();
      tireMap.dispose();
      tireBumpMap.dispose();
      contactShadowMap.dispose();
      skinMap.dispose();
      skinBumpMap.dispose();
      skinRoughnessMap.dispose();
      irisMap.dispose();
      hairStrandMap.dispose();
      hairAlphaMap.dispose();
      policeHoodMap.dispose();
      policeSideMap.dispose();
      plateMap.dispose();
      glassDustMap.dispose();
    },
  };
}
