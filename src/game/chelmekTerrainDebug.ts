import * as THREE from 'three';
import {
  P1_TOLERANCE_M,
  P3_CULMINATIONS,
  sampleRidgeSkeleton,
  type TerrainCalibrationReport,
} from './chelmekHypsometry';
import type { ChelmekTerrain } from './chelmekTerrain';

export interface TerrainDebugOverlay {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Tworzy czytelną teksturę etykiety Canvas 2D dla punktu diagnostycznego 3D.
 */
function makeLabelSprite(
  title: string,
  sub: string,
  accentHex: string,
  scaleW: number,
  scaleH: number,
  textures: THREE.Texture[],
  materials: THREE.Material[],
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(11, 16, 20, 0.90)';
    ctx.fillRect(6, 6, 500, 116);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = accentHex;
    ctx.fillRect(6, 6, 12, 116);

    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f3ead7';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 28), 32, 46);

    ctx.font = '600 26px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(sub.slice(0, 34), 32, 88);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textures.push(tex);

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  materials.push(mat);

  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleW, scaleH, 1);
  return sprite;
}

/**
 * Leniwie budowana warstwa 3D trybu debug hipsometrii (F9 / ?terrainDebug=1):
 * - 21 znaczników P1 + etykiety + pionowe wektory różnicy gra–NMT (strzałki)
 * - 16 kulminacji P3 + etykiety wysokości
 * - linia grzbietu W–E (P2) z etykietami rzędnej co 400 m
 */
export function buildTerrainDebugOverlay(
  terrain: ChelmekTerrain,
  report: TerrainCalibrationReport,
): TerrainDebugOverlay {
  const group = new THREE.Group();
  group.name = 'ChelmekTerrainDebugOverlay';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const poleGeo = new THREE.CylinderGeometry(0.45, 0.45, 18, 8);
  const headP1Geo = new THREE.OctahedronGeometry(2.1, 0);
  const headP3Geo = new THREE.ConeGeometry(2.2, 4.4, 4);
  const arrowShaftGeo = new THREE.CylinderGeometry(0.65, 0.65, 1, 8);
  const arrowConeGeo = new THREE.ConeGeometry(1.85, 3.6, 8);
  geometries.push(poleGeo, headP1Geo, headP3Geo, arrowShaftGeo, arrowConeGeo);

  const matOk = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const matWarn = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const matErr = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const matPole = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const matP3 = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  materials.push(matOk, matWarn, matErr, matPole, matP3);

  // 1. Punkty kontrolne P1 + strzałki różnicy gra–NMT
  for (const row of report.p1Rows) {
    const gy = terrain.h(row.x, row.z);
    const absD = Math.abs(row.deltaM);
    const statusMat = absD <= P1_TOLERANCE_M ? matOk : absD <= 2.5 ? matWarn : matErr;
    const accentHex = absD <= P1_TOLERANCE_M ? '#34d399' : absD <= 2.5 ? '#f59e0b' : '#ef4444';

    const pole = new THREE.Mesh(poleGeo, matPole);
    pole.position.set(row.x, gy + 9, row.z);
    group.add(pole);

    const head = new THREE.Mesh(headP1Geo, statusMat);
    head.position.set(row.x, gy + 19, row.z);
    group.add(head);

    // Wektor różnicy gra–NMT (skalowany 6× dla widoczności z dystansu, min. 2 m)
    const dir = row.deltaM >= 0 ? 1 : -1;
    const arrowLen = Math.max(2.2, Math.min(24, absD * 6));
    const shaft = new THREE.Mesh(arrowShaftGeo, statusMat);
    shaft.scale.set(1, arrowLen, 1);
    shaft.position.set(row.x + 3.2, gy + 10 + dir * (arrowLen * 0.5), row.z);
    group.add(shaft);

    const cone = new THREE.Mesh(arrowConeGeo, statusMat);
    cone.position.set(row.x + 3.2, gy + 10 + dir * (arrowLen + 1.8), row.z);
    if (dir < 0) cone.rotation.x = Math.PI;
    group.add(cone);

    const sign = row.deltaM >= 0 ? '+' : '';
    const sprite = makeLabelSprite(
      `#${row.id} ${row.name}`,
      `${row.actualM.toFixed(1)}m / NMT ${row.targetM.toFixed(1)}m (${sign}${row.deltaM.toFixed(2)}m)`,
      accentHex,
      46,
      11.5,
      textures,
      materials,
    );
    sprite.position.set(row.x, gy + 29, row.z);
    group.add(sprite);
  }

  // 2. Kulminacje P3
  for (const d of P3_CULMINATIONS) {
    const gy = terrain.h(d.x, d.z);
    const pin = new THREE.Mesh(headP3Geo, matP3);
    pin.position.set(d.x, gy + 14, d.z);
    pin.rotation.x = Math.PI;
    group.add(pin);

    const sprite = makeLabelSprite(
      `P3·${d.id} ${d.name}`,
      `gra ${gy.toFixed(1)}m · NMT ${d.targetM.toFixed(0)}m`,
      '#38bdf8',
      38,
      9.5,
      textures,
      materials,
    );
    sprite.position.set(d.x, gy + 22, d.z);
    group.add(sprite);
  }

  // 3. Oś grzbietu W–E (P2) + etykiety wysokości co 400 m
  const ridgePts: number[] = [];
  for (let x = -2600; x <= 2600; x += 100) {
    const sk = sampleRidgeSkeleton(x);
    const gy = terrain.hu(x, sk.zRidge);
    ridgePts.push(x, gy + 3.5, sk.zRidge);
    if (x % 400 === 0) {
      const tag = makeLabelSprite(
        `Grzbiet x=${x}`,
        `${gy.toFixed(1)}m (P2 ${sk.elevM.toFixed(1)}m)`,
        '#f59e0b',
        34,
        8.5,
        textures,
        materials,
      );
      tag.position.set(x, gy + 14, sk.zRidge);
      group.add(tag);
    }
  }
  const ridgeGeo = new THREE.BufferGeometry();
  ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ridgePts, 3));
  geometries.push(ridgeGeo);
  const ridgeMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
  materials.push(ridgeMat);
  const ridgeLine = new THREE.Line(ridgeGeo, ridgeMat);
  group.add(ridgeLine);

  return {
    group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
