import * as THREE from 'three';
import { createMachJetPlume, type MachJetPlumeHandle } from './chelmekIronManModel';
import type { EntityTextureSet } from './chelmekTextures';
import { attachOptionalVehicleGlb } from './chelmekVehicleAssets';

export interface HelicopterRigHandle {
  root: THREE.Group;
  stepVisual: (
    dt: number,
    timeSec: number,
    rotorRpm: number,
    barrelSpinSpeed: number,
    aimYawOffset: number,
    aimPitchOffset: number,
    searchlightOn: boolean,
    agl: number,
  ) => void;
  getCannonMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getRocketPodWorldPos: (side: -1 | 1, out: THREE.Vector3) => THREE.Vector3;
  getCockpitEyeWorldPos: (out: THREE.Vector3) => THREE.Vector3;
}

function createFuselageTexture(baseHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);

  // Subtle composite panel variation & rivet grid
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const shade = ((x * 13 + y * 29) % 15) - 7;
      g.fillStyle = shade >= 0 ? `rgba(255,255,255,${shade * 0.004})` : `rgba(0,0,0,${-shade * 0.005})`;
      g.fillRect(x + 1, y + 1, 62, 62);
      g.strokeStyle = 'rgba(12, 16, 22, 0.34)';
      g.lineWidth = 1.4;
      g.strokeRect(x + 0.5, y + 0.5, 63, 63);
    }
  }

  // Fastener rivets along panel seams
  g.fillStyle = 'rgba(205, 215, 226, 0.14)';
  for (let y = 6; y < 512; y += 64) {
    for (let x = 8; x < 512; x += 16) {
      g.fillRect(x, y, 1.5, 1.5);
    }
  }

  // Subtle exhaust/oil weathering streaks
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createRotorBlurTexture(innerRadiusRatio: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  const rad = g.createRadialGradient(cx, cy, 128 * innerRadiusRatio, cx, cy, 126);
  rad.addColorStop(0, 'rgba(22, 26, 30, 0.0)');
  rad.addColorStop(0.18, 'rgba(26, 30, 36, 0.34)');
  rad.addColorStop(0.75, 'rgba(32, 37, 44, 0.24)');
  rad.addColorStop(0.92, 'rgba(220, 200, 110, 0.32)');
  rad.addColorStop(0.97, 'rgba(235, 212, 110, 0.44)');
  rad.addColorStop(1, 'rgba(22, 26, 30, 0.0)');

  g.fillStyle = rad;
  g.beginPath();
  g.arc(cx, cy, 126, 0, Math.PI * 2);
  g.fill();

  // Four subtle blade sweep streaks
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    const sweep = g.createLinearGradient(0, -18, 0, 18);
    sweep.addColorStop(0, 'rgba(20, 24, 28, 0.0)');
    sweep.addColorStop(0.5, 'rgba(20, 24, 28, 0.36)');
    sweep.addColorStop(1, 'rgba(20, 24, 28, 0.0)');
    g.fillStyle = sweep;
    g.fillRect(18, -16, 104, 32);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createChelmekHelicopter(
  bodyHex: string,
  entityTex: EntityTextureSet,
  lowPerf = false,
  modelId = 'ah1z-super-cobra',
): THREE.Group {
  const root = new THREE.Group();
  root.name = modelId;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'proceduralBody';
  root.add(bodyGroup);
  root.userData.proceduralBody = bodyGroup;
  root.userData.wheels = [];
  root.userData.wr = 0.35;
  root.userData.wb = 3.1;

  const cast = !lowPerf;
  const hullTex = createFuselageTexture(bodyHex);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hullTex,
    roughness: 0.48,
    metalness: 0.32,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: 0x22272e,
    roughness: 0.56,
    metalness: 0.42,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e24,
    roughness: 0.34,
    metalness: 0.84,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x4b535e,
    roughness: 0.28,
    metalness: 0.88,
  });
  const exhaustHeatMat = new THREE.MeshStandardMaterial({
    color: 0x3b3532,
    roughness: 0.32,
    metalness: 0.9,
  });
  const canopyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x16242d,
    roughness: 0.1,
    metalness: 0.35,
    transparent: true,
    opacity: 0.68,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x14171b,
    roughness: 0.78,
    metalness: 0.16,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.44,
    metalness: 0.36,
  });
  const bladeTipMat = new THREE.MeshStandardMaterial({
    color: 0xd1ad45,
    roughness: 0.42,
    metalness: 0.15,
  });
  const missileBodyMat = new THREE.MeshStandardMaterial({
    color: 0x3c433a,
    roughness: 0.48,
    metalness: 0.32,
  });
  const warningBandMat = new THREE.MeshStandardMaterial({
    color: 0xc29232,
    roughness: 0.45,
    metalness: 0.2,
  });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const greenBeaconMat = new THREE.MeshBasicMaterial({ color: 0x30d158 });
  const whiteBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = cast,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Ground contact shadow plane under landing skids (auto-scaled/faded by AGL)
  const contactShadowGeo = new THREE.PlaneGeometry(7.6, 10.6);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: entityTex.contactShadowMap,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.position.set(0, 0.03, -0.3);
  root.add(contactShadow);

  // 1. PRIMARY FUSELAGE SILHOUETTE (Extruded Viper side profile along X -> extruded width, rotated so +Z is nose)
  const sideShape = new THREE.Shape();
  sideShape.moveTo(4.25, 0.88); // nose tip
  sideShape.lineTo(3.55, 1.24); // nose upper deck
  sideShape.lineTo(2.45, 1.38); // front cockpit sill
  sideShape.lineTo(1.75, 1.72); // rear cockpit sill
  sideShape.lineTo(0.82, 2.28); // rotor mast fairing front
  sideShape.lineTo(-1.15, 2.24); // twin T700 engine cowling deck
  sideShape.lineTo(-1.95, 1.76); // tailboom transition
  sideShape.lineTo(-4.85, 1.56); // tapered tailboom top
  sideShape.lineTo(-5.05, 1.22); // tailboom end
  sideShape.lineTo(-1.85, 0.92); // tailboom belly
  sideShape.lineTo(-1.35, 0.56); // aft fuselage belly
  sideShape.lineTo(2.95, 0.56); // forward belly keel
  sideShape.lineTo(4.02, 0.72); // chin turret mount
  sideShape.closePath();

  const fuselageGeo = new THREE.ExtrudeGeometry(sideShape, {
    depth: 0.68,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 2,
    curveSegments: 4,
  });
  fuselageGeo.translate(0, 0, -0.34);
  fuselageGeo.rotateY(-Math.PI / 2); // local +X becomes +Z (nose forward!)
  addMesh(bodyGroup, fuselageGeo, hullMat);

  // Faceted cheek armor & avionics sponsons (signature narrow Viper cross-section widening at waist)
  const sponsonGeo = new THREE.BoxGeometry(0.42, 0.58, 3.65);
  addMesh(bodyGroup, sponsonGeo, hullMat, -0.54, 1.02, 0.25, 0, 0, 0.22);
  addMesh(bodyGroup, sponsonGeo, hullMat, 0.54, 1.02, 0.25, 0, 0, -0.22);

  // Lower keel armor spine & radar warning pods
  addMesh(bodyGroup, new THREE.BoxGeometry(0.68, 0.22, 3.8), darkSlateMat, 0, 0.54, 0.75);
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8), darkSlateMat, 0, 0.85, 4.18, Math.PI / 2, 0, 0);

  // 2. TWIN T700 TURBOSHAFT ENGINE NACELLES & HIRSS EXHAUST SHROUDS
  const nacelleGeo = new THREE.CylinderGeometry(0.28, 0.31, 2.35, 10);
  nacelleGeo.rotateX(Math.PI / 2);
  addMesh(bodyGroup, nacelleGeo, hullMat, -0.46, 1.88, -0.22);
  addMesh(bodyGroup, nacelleGeo, hullMat, 0.46, 1.88, -0.22);

  // Air intakes (front-angled black grilles)
  const intakeGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.42, 10);
  intakeGeo.rotateX(Math.PI / 2);
  addMesh(bodyGroup, intakeGeo, gunmetalMat, -0.46, 1.9, 1.02);
  addMesh(bodyGroup, intakeGeo, gunmetalMat, 0.46, 1.9, 1.02);
  // Intake particle separator lips
  addMesh(bodyGroup, new THREE.TorusGeometry(0.22, 0.038, 6, 12), titaniumMat, -0.46, 1.9, 1.22);
  addMesh(bodyGroup, new THREE.TorusGeometry(0.22, 0.038, 6, 12), titaniumMat, 0.46, 1.9, 1.22);

  // Upturned IR-suppressing HIRSS exhaust cowls
  const exhaustGeo = new THREE.CylinderGeometry(0.24, 0.19, 0.72, 10);
  addMesh(bodyGroup, exhaustGeo, exhaustHeatMat, -0.5, 1.96, -1.42, -Math.PI * 0.34, 0, -0.26);
  addMesh(bodyGroup, exhaustGeo, exhaustHeatMat, 0.5, 1.96, -1.42, -Math.PI * 0.34, 0, 0.26);

  // 3. STEPPED TANDEM TWO-SEAT COCKPIT & ARMORED CANOPY
  const canopyGroup = new THREE.Group();
  bodyGroup.add(canopyGroup);

  // Interior cockpit tub, instrument glareshields & two armored crew seats
  addMesh(canopyGroup, new THREE.BoxGeometry(0.68, 0.36, 2.35), interiorMat, 0, 1.46, 1.72, 0, 0, 0, false);
  // Front gunner seat + headrest
  addMesh(canopyGroup, new THREE.BoxGeometry(0.42, 0.56, 0.34), interiorMat, 0, 1.62, 2.15, -0.14, 0, 0, false);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.26, 0.22, 0.14), darkSlateMat, 0, 1.94, 2.06, 0, 0, 0, false);
  // Rear pilot seat (stepped higher) + headrest + glowing MFD panel
  addMesh(canopyGroup, new THREE.BoxGeometry(0.44, 0.62, 0.36), interiorMat, 0, 1.82, 1.24, -0.14, 0, 0, false);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.26, 0.22, 0.14), darkSlateMat, 0, 2.16, 1.15, 0, 0, 0, false);
  const mfdGlowMat = new THREE.MeshBasicMaterial({ color: 0x3fa97f });
  addMesh(canopyGroup, new THREE.PlaneGeometry(0.32, 0.14), mfdGlowMat, 0, 1.78, 1.72, -0.35, Math.PI, 0, false);

  // Front sloped armored windscreen + tandem canopy enclosure
  addMesh(canopyGroup, new THREE.BoxGeometry(0.74, 0.44, 1.12), canopyGlassMat, 0, 1.74, 2.46, 0.44, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.78, 0.52, 1.46), canopyGlassMat, 0, 2.02, 1.42, 0.1, 0, 0);
  // Canopy structural struts (dark matte frame)
  addMesh(canopyGroup, new THREE.BoxGeometry(0.8, 0.08, 0.1), darkSlateMat, 0, 1.98, 2.02, 0.25, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.82, 0.09, 0.12), darkSlateMat, 0, 2.26, 1.18, 0.08, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.07, 0.46, 0.07), darkSlateMat, -0.37, 1.74, 2.46, 0.44, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.07, 0.46, 0.07), darkSlateMat, 0.37, 1.74, 2.46, 0.44, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.07, 0.52, 0.07), darkSlateMat, -0.39, 2.02, 1.54, 0.1, 0, 0);
  addMesh(canopyGroup, new THREE.BoxGeometry(0.07, 0.52, 0.07), darkSlateMat, 0.39, 2.02, 1.54, 0.1, 0, 0);

  // Wire-strike protection cutters above & below nose
  addMesh(bodyGroup, new THREE.BoxGeometry(0.04, 0.34, 0.14), gunmetalMat, 0, 2.4, 1.85, -0.45, 0, 0);
  addMesh(bodyGroup, new THREE.BoxGeometry(0.04, 0.28, 0.12), gunmetalMat, 0, 0.5, 3.25, 0.42, 0, 0);

  // 4. TUBULAR SKID LANDING GEAR (bottom flush at y = 0)
  const skidGeo = new THREE.CylinderGeometry(0.055, 0.055, 4.15, 8);
  skidGeo.rotateX(Math.PI / 2);
  addMesh(bodyGroup, skidGeo, darkSlateMat, -1.04, 0.055, 0.58);
  addMesh(bodyGroup, skidGeo, darkSlateMat, 1.04, 0.055, 0.58);

  // Upturned front skid toes
  const toeGeo = new THREE.CylinderGeometry(0.052, 0.055, 0.52, 8);
  addMesh(bodyGroup, toeGeo, darkSlateMat, -1.04, 0.18, 2.82, Math.PI * 0.32, 0, 0);
  addMesh(bodyGroup, toeGeo, darkSlateMat, 1.04, 0.18, 2.82, Math.PI * 0.32, 0, 0);

  // Angled cross-struts connecting skids to keel
  const strutGeo = new THREE.CylinderGeometry(0.045, 0.052, 0.86, 8);
  const strutZ = [1.55, -0.45];
  for (const sz of strutZ) {
    addMesh(bodyGroup, strutGeo, darkSlateMat, -0.74, 0.34, sz, 0, 0, -0.66);
    addMesh(bodyGroup, strutGeo, darkSlateMat, 0.74, 0.34, sz, 0, 0, 0.66);
  }

  // 5. STUB WINGS, WINGTIP MISSILE RAILS & HYDRA-70 19-TUBE ROCKET PODS
  const wingGeo = new THREE.BoxGeometry(1.55, 0.14, 0.92);
  addMesh(bodyGroup, wingGeo, hullMat, -1.12, 1.38, -0.05, 0.05, 0, -0.06);
  addMesh(bodyGroup, wingGeo, hullMat, 1.12, 1.38, -0.05, 0.05, 0, 0.06);

  // Wingtip AIM-9 / Sidewinder anti-air rails & dummy missiles
  for (const side of [-1, 1] as const) {
    const wx = side * 1.92;
    addMesh(bodyGroup, new THREE.BoxGeometry(0.08, 0.24, 1.25), darkSlateMat, wx, 1.44, -0.08);
    // Navigation lights on wingtips (red port = +X or -X; in local +Z forward: +X is left/port, -X is right/starboard)
    addMesh(
      bodyGroup,
      new THREE.SphereGeometry(0.065, 8, 6),
      side > 0 ? redBeaconMat : greenBeaconMat,
      wx + side * 0.06,
      1.48,
      0.42,
      0,
      0,
      0,
      false,
    );

    // Pylon + 19-tube LAU-61 Hydra-70 rocket pod
    addMesh(bodyGroup, new THREE.BoxGeometry(0.11, 0.26, 0.62), darkSlateMat, side * 1.25, 1.18, -0.04);
    const podBodyGeo = new THREE.CylinderGeometry(0.21, 0.21, 1.56, 12);
    podBodyGeo.rotateX(Math.PI / 2);
    addMesh(bodyGroup, podBodyGeo, missileBodyMat, side * 1.25, 0.98, 0.05);
    // Pod front cone face & rocket nozzle cluster
    addMesh(bodyGroup, new THREE.CylinderGeometry(0.19, 0.21, 0.14, 12), gunmetalMat, side * 1.25, 0.98, 0.86, Math.PI / 2, 0, 0);
    // Warning band
    const bandGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.1, 12);
    bandGeo.rotateX(Math.PI / 2);
    addMesh(bodyGroup, bandGeo, warningBandMat, side * 1.25, 0.98, 0.58);

    // Dual AGM-114 Hellfire rail rack outboard
    addMesh(bodyGroup, new THREE.BoxGeometry(0.09, 0.22, 0.56), darkSlateMat, side * 1.62, 1.2, -0.05);
    const agmGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.38, 8);
    agmGeo.rotateX(Math.PI / 2);
    addMesh(bodyGroup, agmGeo, darkSlateMat, side * 1.62, 1.02, 0.05);
    addMesh(bodyGroup, new THREE.ConeGeometry(0.065, 0.18, 8), warningBandMat, side * 1.62, 1.02, 0.82, Math.PI / 2, 0, 0);
  }

  // Left & right rocket muzzle anchors
  const leftPodMuzzle = new THREE.Object3D();
  leftPodMuzzle.position.set(1.25, 0.98, 0.98);
  bodyGroup.add(leftPodMuzzle);
  const rightPodMuzzle = new THREE.Object3D();
  rightPodMuzzle.position.set(-1.25, 0.98, 0.98);
  bodyGroup.add(rightPodMuzzle);

  // 6. SWEPT TAIL FIN, HORIZONTAL STABILIZERS & SCISSOR TAIL ROTOR
  // Vertical tail fin (swept back)
  const finShape = new THREE.Shape();
  finShape.moveTo(-4.15, 1.48);
  finShape.lineTo(-5.02, 2.86);
  finShape.lineTo(-5.68, 2.84);
  finShape.lineTo(-5.08, 1.26);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  finGeo.translate(0, 0, -0.07);
  finGeo.rotateY(-Math.PI / 2);
  addMesh(bodyGroup, finGeo, hullMat);

  // Horizontal tailplane stabilizers
  addMesh(bodyGroup, new THREE.BoxGeometry(2.15, 0.08, 0.56), hullMat, 0, 1.46, -4.42, 0.06, 0, 0);
  addMesh(bodyGroup, new THREE.BoxGeometry(0.07, 0.34, 0.52), darkSlateMat, -1.07, 1.5, -4.42);
  addMesh(bodyGroup, new THREE.BoxGeometry(0.07, 0.34, 0.52), darkSlateMat, 1.07, 1.5, -4.42);
  // Tail strobe beacon
  const tailBeacon = addMesh(bodyGroup, new THREE.SphereGeometry(0.07, 8, 6), whiteBeaconMat, 0, 2.92, -5.42, 0, 0, 0, false);

  // 4-blade Scissor Tail Rotor assembly
  const tailRotorGroup = new THREE.Group();
  tailRotorGroup.position.set(-0.22, 2.52, -5.24);
  bodyGroup.add(tailRotorGroup);
  addMesh(tailRotorGroup, new THREE.CylinderGeometry(0.11, 0.12, 0.24, 10), titaniumMat, 0.04, 0, 0, 0, 0, Math.PI / 2);

  const tailBladeGeo = new THREE.BoxGeometry(0.03, 0.78, 0.13);
  const tailAngles = [0, 0.52, Math.PI, Math.PI + 0.52]; // authentic AH-1Z asymmetric scissor angles
  for (const ang of tailAngles) {
    const arm = new THREE.Group();
    arm.rotation.x = ang;
    addMesh(arm, tailBladeGeo, bladeMat, -0.05, 0.44, 0, 0, 0.18, 0, false);
    addMesh(arm, new THREE.BoxGeometry(0.032, 0.12, 0.132), bladeTipMat, -0.05, 0.78, 0, 0, 0.18, 0, false);
    tailRotorGroup.add(arm);
  }

  const tailBlurMat = new THREE.MeshBasicMaterial({
    map: createRotorBlurTexture(0.16),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tailBlurGeo = new THREE.CircleGeometry(0.88, 24);
  tailBlurGeo.rotateY(Math.PI / 2);
  const tailBlurMesh = new THREE.Mesh(tailBlurGeo, tailBlurMat);
  tailBlurMesh.position.set(-0.06, 0, 0);
  tailRotorGroup.add(tailBlurMesh);

  // 7. 4-BLADE BEARINGLESS COMPOSITE MAIN ROTOR + BLUR DISC
  // Mast hub housing
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.22, 0.28, 0.46, 12), titaniumMat, 0, 2.48, 0.05);
  const mainRotorGroup = new THREE.Group();
  mainRotorGroup.position.set(0, 2.74, 0.05);
  bodyGroup.add(mainRotorGroup);

  // Rotor hub cap & swashplate collar
  addMesh(mainRotorGroup, new THREE.CylinderGeometry(0.24, 0.28, 0.18, 12), gunmetalMat, 0, 0, 0);
  addMesh(mainRotorGroup, new THREE.SphereGeometry(0.22, 10, 8), darkSlateMat, 0, 0.08, 0);

  const mainBladeGeo = new THREE.BoxGeometry(0.32, 0.038, 3.35);
  const mainTipGeo = new THREE.BoxGeometry(0.325, 0.04, 0.34);
  for (let i = 0; i < 4; i++) {
    const bladeArm = new THREE.Group();
    bladeArm.rotation.y = (i * Math.PI) / 2;
    // Root yoke cuff
    addMesh(bladeArm, new THREE.BoxGeometry(0.18, 0.08, 0.62), titaniumMat, 0, 0.01, 0.36);
    // Main composite airfoil blade (with subtle pitch angle)
    addMesh(bladeArm, mainBladeGeo, bladeMat, 0, 0.02, 2.08, 0, 0, 0.06);
    // High-visibility yellow safety tip
    addMesh(bladeArm, mainTipGeo, bladeTipMat, 0, 0.02, 3.62, 0, 0, 0.06);
    mainRotorGroup.add(bladeArm);
  }

  const mainBlurMat = new THREE.MeshBasicMaterial({
    map: createRotorBlurTexture(0.12),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mainBlurGeo = new THREE.CircleGeometry(3.8, 36);
  mainBlurGeo.rotateX(-Math.PI / 2);
  const mainBlurMesh = new THREE.Mesh(mainBlurGeo, mainBlurMat);
  mainBlurMesh.position.set(0, 0.04, 0);
  mainRotorGroup.add(mainBlurMesh);

  // 8. CHIN AAQ-30 TSS FLIR SENSOR + M197 20 MM 3-BARREL GATLING TURRET
  // Nose-mounted FLIR / electro-optical ball turret
  addMesh(bodyGroup, new THREE.BoxGeometry(0.34, 0.26, 0.38), darkSlateMat, 0, 0.96, 4.35);
  addMesh(bodyGroup, new THREE.SphereGeometry(0.24, 12, 10), gunmetalMat, 0, 0.88, 4.52);
  const flirLensMat = new THREE.MeshStandardMaterial({
    color: 0x0f2f3f,
    emissive: 0x164e63,
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.85,
  });
  addMesh(bodyGroup, new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), flirLensMat, 0, 0.88, 4.72, Math.PI / 2, 0, 0, false);

  // Under-chin articulated M197 20 mm 3-barrel rotary turret
  const turretYawGroup = new THREE.Group();
  turretYawGroup.position.set(0, 0.52, 3.85);
  bodyGroup.add(turretYawGroup);
  addMesh(turretYawGroup, new THREE.CylinderGeometry(0.22, 0.24, 0.18, 10), gunmetalMat, 0, 0.05, 0);

  const cannonElevGroup = new THREE.Group();
  cannonElevGroup.position.set(0, -0.06, 0.06);
  turretYawGroup.add(cannonElevGroup);
  addMesh(cannonElevGroup, new THREE.BoxGeometry(0.28, 0.22, 0.48), gunmetalMat, 0, 0, 0.18);

  const barrelCluster = new THREE.Group();
  barrelCluster.position.set(0, 0, 0.42);
  cannonElevGroup.add(barrelCluster);
  const barrelGeo = new THREE.CylinderGeometry(0.024, 0.026, 1.18, 8);
  barrelGeo.rotateX(Math.PI / 2);
  for (let b = 0; b < 3; b++) {
    const ba = (b * Math.PI * 2) / 3;
    addMesh(barrelCluster, barrelGeo, titaniumMat, Math.cos(ba) * 0.048, Math.sin(ba) * 0.048, 0.56);
  }
  addMesh(barrelCluster, new THREE.CylinderGeometry(0.082, 0.082, 0.09, 10), gunmetalMat, 0, 0, 0.92, Math.PI / 2, 0, 0);
  const cannonMuzzle = new THREE.Object3D();
  cannonMuzzle.position.set(0, 0, 1.18);
  barrelCluster.add(cannonMuzzle);

  // 9. TACTICAL NIGHT SEARCHLIGHT (SpotLight + Armored Gimbal + Volumetric Beam Cone)
  const searchlightMount = new THREE.Group();
  searchlightMount.position.set(0, 0.48, 2.75);
  bodyGroup.add(searchlightMount);
  addMesh(searchlightMount, new THREE.CylinderGeometry(0.13, 0.15, 0.22, 10), gunmetalMat, 0, 0, 0, Math.PI * 0.35, 0, 0);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x263240 });
  const searchlightLens = addMesh(
    searchlightMount,
    new THREE.CircleGeometry(0.115, 12),
    lensMat,
    0,
    -0.06,
    0.1,
    0.42,
    0,
    0,
    false,
  );

  const spotLight = new THREE.SpotLight(0xfff1d6, 0, 95, Math.PI * 0.16, 0.45, 1.35);
  spotLight.castShadow = false; // Zero shadow-map overhead for smooth FPS
  spotLight.position.set(0, -0.06, 0.12);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -18, 34);
  searchlightMount.add(spotLight);
  searchlightMount.add(spotTarget);
  spotLight.target = spotTarget;

  const beamConeGeo = new THREE.ConeGeometry(7.2, 40, 16, 1, true);
  beamConeGeo.translate(0, -20, 0);
  beamConeGeo.rotateX(-Math.PI / 2 + 0.48); // points forward and downward toward spotTarget
  const beamConeMat = new THREE.MeshBasicMaterial({
    color: 0xffe8bf,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamCone = new THREE.Mesh(beamConeGeo, beamConeMat);
  beamCone.visible = false;
  searchlightMount.add(beamCone);

  // 10. COCKPIT EYE ANCHOR (for FPP cockpit camera)
  const cockpitEye = new THREE.Object3D();
  cockpitEye.position.set(0, 2.02, 1.48);
  bodyGroup.add(cockpitEye);

  // Optional external .glb swap support (e.g. Boeing F/A-18E/F Super Hornet or AH-1Z Super Cobra in manifest.json)
  attachOptionalVehicleGlb(root, modelId, { castShadow: cast });

  const afterburners: MachJetPlumeHandle[] = [];
  if (modelId === 'boeing-fa-18ef-super-hornet') {
    for (const sx of [-0.34, 0.34]) {
      const ab = createMachJetPlume(0.26, 2.8, { boostHueShift: 1.0, intensityBoost: 1.15 });
      ab.group.position.set(sx, 1.15, -4.65);
      ab.group.rotation.x = Math.PI * 0.5; // -Y plume aims toward -Z (aft)
      root.add(ab.group);
      afterburners.push(ab);
    }
  }

  let mainAngle = 0;
  let tailAngle = 0;
  let barrelAngle = 0;

  const rig: HelicopterRigHandle = {
    root,
    stepVisual: (dt, timeSec, rotorRpm, barrelSpinSpeed, aimYawOffset, aimPitchOffset, searchlightOn, agl) => {
      const clampedRpm = Math.max(0, Math.min(1.2, rotorRpm));
      mainAngle = (mainAngle + dt * (0.4 + clampedRpm * 28.5)) % (Math.PI * 2);
      tailAngle = (tailAngle + dt * (0.4 + clampedRpm * 42.0)) % (Math.PI * 2);

      mainRotorGroup.rotation.y = mainAngle;
      tailRotorGroup.rotation.x = tailAngle;

      // Cross-fade solid blades slightly and ramp up spinning blur disc above 38% RPM (hidden for external GLBs without rotors, e.g. jets)
      const isExternalGlb = root.userData.assetSource === 'glb';
      const glbMain = root.userData.glbMainRotor as THREE.Object3D | null | undefined;
      const glbTail = root.userData.glbTailRotor as THREE.Object3D | null | undefined;
      const blurAlpha = THREE.MathUtils.clamp((clampedRpm - 0.35) / 0.55, 0, 1);
      mainBlurMat.opacity = blurAlpha * 0.78;
      tailBlurMat.opacity = blurAlpha * 0.72;
      mainBlurMesh.visible = (!isExternalGlb || Boolean(glbMain)) && blurAlpha > 0.02;
      tailBlurMesh.visible = (!isExternalGlb || Boolean(glbTail)) && blurAlpha > 0.02;

      if (glbMain) glbMain.rotation.y = mainAngle;
      if (glbTail) glbTail.rotation.x = tailAngle;

      if (afterburners.length > 0) {
        const abPow = clampedRpm > 0.08 ? Math.min(1.25, clampedRpm * 1.05) : 0;
        const abBoost = THREE.MathUtils.clamp((clampedRpm - 0.7) / 0.4, 0, 1);
        for (let i = 0; i < afterburners.length; i++) {
          afterburners[i].update(abPow, abBoost, timeSec + i * 0.21);
        }
      }

      // Spin 3-barrel M197 20mm cluster when firing
      if (barrelSpinSpeed > 0.01) {
        barrelAngle = (barrelAngle + dt * barrelSpinSpeed) % (Math.PI * 2);
        barrelCluster.rotation.z = barrelAngle;
      }

      // Articulated chin turret tracking
      turretYawGroup.rotation.y = THREE.MathUtils.clamp(aimYawOffset, -0.78, 0.78);
      cannonElevGroup.rotation.x = THREE.MathUtils.clamp(aimPitchOffset, -0.25, 0.55);

      // Searchlight state
      spotLight.intensity = searchlightOn ? 18 : 0;
      beamCone.visible = searchlightOn;
      searchlightLens.visible = true;
      lensMat.color.setHex(searchlightOn ? 0xfff7e2 : 0x263240);

      // Subtle tail strobe pulse when engines/rotors are active
      const strobeOn = clampedRpm > 0.15 && Math.sin(timeSec * 6.5) > 0.72;
      tailBeacon.scale.setScalar(strobeOn ? 1.55 : 0.85);
      whiteBeaconMat.color.setHex(strobeOn ? 0xffffff : 0x9aa4b2);

      // Ground contact shadow shrinks and softens as helicopter climbs
      const shadowScale = Math.max(0.4, 1 - agl * 0.012);
      contactShadow.position.y = Math.max(-agl + 0.03, -24);
      contactShadow.scale.setScalar(shadowScale);
      contactShadowMat.opacity = Math.max(0, 0.62 * (1 - agl / 28));
      contactShadow.visible = agl < 28;
    },
    getCannonMuzzleWorldPos: (out) => {
      cannonMuzzle.getWorldPosition(out);
      return out;
    },
    getRocketPodWorldPos: (side, out) => {
      (side < 0 ? rightPodMuzzle : leftPodMuzzle).getWorldPosition(out);
      return out;
    },
    getCockpitEyeWorldPos: (out) => {
      cockpitEye.getWorldPosition(out);
      return out;
    },
  };

  root.userData.helicopterRig = rig;
  return root;
}
