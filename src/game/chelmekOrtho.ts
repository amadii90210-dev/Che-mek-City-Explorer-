import * as THREE from 'three';
import { isStaticHost } from './chelmekAssetUrl';
import { GEO_ORIGIN, WORLD_BOUNDS } from './chelmekData';

const RAD = Math.PI / 180;

function lonToTileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * (1 << z));
}

function latToTileY(lat: number, z: number): number {
  const latRad = lat * RAD;
  return Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * (1 << z));
}

function tileXToLon(tx: number, z: number): number {
  return (tx / (1 << z)) * 360 - 180;
}

function tileYToLat(ty: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * ty) / (1 << z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function latLonToWorldX(lon: number): number {
  return (lon - GEO_ORIGIN.lon) * GEO_ORIGIN.mPerLon;
}

function latLonToWorldZ(lat: number): number {
  return (GEO_ORIGIN.lat - lat) * GEO_ORIGIN.mPerLat;
}

export interface ChelmekOrthoSystem {
  texture: THREE.CanvasTexture;
  readyUniform: { value: number };
  isActive: () => boolean;
  stepFade: (dt: number) => void;
  dispose: () => void;
}

export function createChelmekOrthoLoader(
  anisotropy: number,
  onStatusChange?: (active: boolean) => void,
): ChelmekOrthoSystem {
  const ATLAS_SIZE = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5f6f46';
    ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false; // Match DataTexture terrain UV convention: v=0 at z0 (-4140 North)
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, anisotropy);
  texture.needsUpdate = true;

  const readyUniform = { value: 0 };
  let targetReady = 0;
  let active = false;
  let disposed = false;
  const abortCtrl = new AbortController();

  const worldW = WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0;
  const worldH = WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0;

  const drawTileOnAtlas = (bmp: CanvasImageSource, z: number, tx: number, ty: number) => {
    if (!ctx || disposed) return;
    const west = latLonToWorldX(tileXToLon(tx, z));
    const east = latLonToWorldX(tileXToLon(tx + 1, z));
    const north = latLonToWorldZ(tileYToLat(ty, z));
    const south = latLonToWorldZ(tileYToLat(ty + 1, z));

    const dx = ((west - WORLD_BOUNDS.x0) / worldW) * ATLAS_SIZE;
    const dy = ((north - WORLD_BOUNDS.z0) / worldH) * ATLAS_SIZE;
    const dw = ((east - west) / worldW) * ATLAS_SIZE;
    const dh = ((south - north) / worldH) * ATLAS_SIZE;
    ctx.drawImage(bmp, dx, dy, dw, dh);
  };

  const decodeImageBlob = async (blob: Blob): Promise<{ src: CanvasImageSource; close: () => void }> => {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob);
      return { src: bmp, close: () => bmp.close() };
    }
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objUrl;
      });
      return { src: img, close: () => URL.revokeObjectURL(objUrl) };
    } catch (err) {
      URL.revokeObjectURL(objUrl);
      throw err;
    }
  };

  const buildTileQueue = (
    z: number,
    bx0: number,
    bx1: number,
    bz0: number,
    bz1: number,
  ): Array<{ z: number; x: number; y: number; distSq: number }> => {
    const minLon = GEO_ORIGIN.lon + bx0 / GEO_ORIGIN.mPerLon;
    const maxLon = GEO_ORIGIN.lon + bx1 / GEO_ORIGIN.mPerLon;
    const maxLat = GEO_ORIGIN.lat - bz0 / GEO_ORIGIN.mPerLat;
    const minLat = GEO_ORIGIN.lat - bz1 / GEO_ORIGIN.mPerLat;
    const x0 = lonToTileX(minLon, z);
    const x1 = lonToTileX(maxLon, z);
    const y0 = latToTileY(maxLat, z);
    const y1 = latToTileY(minLat, z);
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const tiles: Array<{ z: number; x: number; y: number; distSq: number }> = [];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        tiles.push({ z, x: tx, y: ty, distSq: (tx - cx) * (tx - cx) + (ty - cy) * (ty - cy) });
      }
    }
    tiles.sort((a, b) => a.distSq - b.distSq);
    return tiles;
  };

  const loadAsync = async () => {
    // 1. Zoom 14 covers entire Chelmek municipality cleanly (~20 tiles)
    // 2. Zoom 15 refines central Chelmek, Kolonia Bata, Skala, Stawy (~28 tiles)
    const queue = [
      ...buildTileQueue(14, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1),
      ...buildTileQueue(15, -1350, 1050, -1350, 1050),
    ];
    let loadedCount = 0;
    let cursor = 0;

    const runBatch = async () => {
      while (!disposed && cursor < queue.length) {
        const item = queue[cursor++];
        try {
          const res = await fetch(`/api/wmts/orto/${item.z}/${item.x}/${item.y}`, {
            signal: abortCtrl.signal,
          });
          if (res.status !== 200) continue;
          const ctype = res.headers.get('content-type') || '';
          if (!ctype.startsWith('image/')) continue;
          const blob = await res.blob();
          if (disposed) return;
          const decoded = await decodeImageBlob(blob);
          drawTileOnAtlas(decoded.src, item.z, item.x, item.y);
          decoded.close();
          loadedCount++;
          if (loadedCount === 4 || loadedCount === 16 || loadedCount === queue.length || loadedCount % 12 === 0) {
            texture.needsUpdate = true;
            if (!active && loadedCount >= 4) {
              active = true;
              targetReady = 1;
              onStatusChange?.(true);
            }
          }
        } catch {
          // Graceful procedural fallback when network/tile service unavailable
        }
      }
    };

    const workers: Promise<void>[] = [];
    for (let w = 0; w < 6; w++) {
      workers.push(runBatch());
    }
    await Promise.all(workers);
    if (!disposed && loadedCount > 0) {
      texture.needsUpdate = true;
      if (!active) {
        active = true;
        targetReady = 1;
        onStatusChange?.(true);
      }
    }
  };

  if (!isStaticHost()) {
    void loadAsync();
  }

  return {
    texture,
    readyUniform,
    isActive: () => active,
    stepFade: (dt: number) => {
      if (readyUniform.value < targetReady) {
        readyUniform.value = Math.min(targetReady, readyUniform.value + dt * 1.4);
      }
    },
    dispose: () => {
      disposed = true;
      abortCtrl.abort();
      texture.dispose();
    },
  };
}
