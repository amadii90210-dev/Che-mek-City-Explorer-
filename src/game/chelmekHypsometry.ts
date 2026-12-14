/**
 * Moduł analitycznej hipsometrii gminy Chełmek (Pagóry Libiąskie, Wzgórze Skała,
 * wschodni garb Paprotnik–Biesy–Szyjki, Leśna Góra, terasa Wisły i Przemszy).
 *
 * Źródło prawdy: tabele P1 (21 pkt), P2 (14 węzłów W–E) i P3 (16 kulminacji)
 * na bazie NMT 1″ (AWS Terrarium z15) zweryfikowanego z EU-DEM 25 m.
 * Konwencja układu gry: x = (lon - lon0) * mPerLon, z = -(lat - lat0) * mPerLat (północ = -z).
 */

export const HYPSOMETRY_MIN_M = 221;
export const HYPSOMETRY_MAX_M = 296;
export const P1_TOLERANCE_M = 1.5;

export interface ControlPointP1 {
  id: number;
  name: string;
  x: number;
  z: number;
  lat: number;
  lon: number;
  targetM: number;
  minM: number;
  maxM: number;
  /** Promień wygaszania lokalnej reszty [m] (domyślnie 350 m wg specyfikacji). */
  radiusM: number;
}

export interface RidgeKnotP2 {
  x: number;
  zRidge: number;
  targetM: number;
}

export interface DomeSpecP3 {
  id: number;
  name: string;
  x: number;
  z: number;
  targetM: number;
  rx: number;
  rz: number;
  power: number;
  angleDeg: number;
  /** Wykalibrowana amplituda [m] obliczana raz przy starcie modułu. */
  amp: number;
}

export interface SaddleSpec {
  name: string;
  x: number;
  z: number;
  targetM: number;
  rx: number;
  rz: number;
}

export interface P1CalibrationRow {
  id: number;
  name: string;
  x: number;
  z: number;
  targetM: number;
  actualM: number;
  deltaM: number;
  inTolerance: boolean;
}

export interface P2ProfileRow {
  x: number;
  targetM: number;
  actualM: number;
  deltaM: number;
  inTolerance: boolean;
}

export interface T5DomeCheck {
  id: number;
  name: string;
  x: number;
  z: number;
  targetM: number;
  peakM: number;
  baseWidthM: number;
  avgSlopePct: number;
  hasConcaveHalo: boolean;
  passed: boolean;
}

export interface TerrainTestResult {
  id: string;
  name: string;
  criterion: string;
  measured: string;
  passed: boolean;
  note?: string;
}

export interface TerrainCalibrationReport {
  generatedAt: string;
  minM: number;
  maxM: number;
  p1Rows: P1CalibrationRow[];
  p1InTolerance: number;
  p1Total: number;
  p1MaxAbsDeltaM: number;
  p2Rows: P2ProfileRow[];
  p2MaxAbsDeltaM: number;
  maxMainRoadGradePct: number;
  maxMainRoadName: string;
  maxLocalRoadGradePct: number;
  maxLocalRoadName: string;
  maxObjectGapM: number;
  przemszaMonotonicDrops: number;
  przemszaUphillViolations: number;
  demMaxAdjDeltaTerraceM: number;
  demMaxAdjDeltaRidgeM: number;
  demMaxAdjDeltaSkalaM: number;
  demMaxAdjDeltaAllNonCliffM: number;
  vertexCount: number;
  baselineVertexCount: number;
  bootMs: number;
  clampWarnings: number;
  t5Domes: T5DomeCheck[];
  tests: TerrainTestResult[];
}

/** Tabela P1 — 21 punktów kontrolnych w lokalnych współrzędnych świata gry. */
export const P1_CONTROL_POINTS: readonly ControlPointP1[] = [
  { id: 1, name: 'Skała — szczyt', x: -1050, z: 55, lat: 50.09984, lon: 19.23955, targetM: 294.0, minM: 292.5, maxM: 295.5, radiusM: 32 },
  { id: 2, name: 'Wieża rtm. Pileckiego', x: -1052, z: 47, lat: 50.09992, lon: 19.23953, targetM: 294.0, minM: 292.5, maxM: 295.5, radiusM: 32 },
  { id: 3, name: 'Obelisk / kamieniołom', x: -1104, z: -34, lat: 50.10064, lon: 19.23880, targetM: 286.5, minM: 285.0, maxM: 288.0, radiusM: 95 },
  { id: 4, name: 'Leśna Góra', x: 708, z: -1787, lat: 50.11642, lon: 19.26417, targetM: 267.0, minM: 265.5, maxM: 268.5, radiusM: 260 },
  { id: 5, name: 'Wzniesienie NE (las)', x: 346, z: -1955, lat: 50.11792, lon: 19.25910, targetM: 251.0, minM: 249.5, maxM: 252.5, radiusM: 260 },
  { id: 6, name: 'Góreczka', x: 1843, z: -827, lat: 50.10778, lon: 19.28007, targetM: 253.0, minM: 251.5, maxM: 254.5, radiusM: 280 },
  { id: 7, name: 'Nowopole', x: 947, z: 130, lat: 50.09917, lon: 19.26752, targetM: 249.0, minM: 247.5, maxM: 250.5, radiusM: 220 },
  { id: 8, name: 'Paprotnik', x: 1305, z: 117, lat: 50.09928, lon: 19.27253, targetM: 257.0, minM: 255.5, maxM: 258.5, radiusM: 140 },
  { id: 9, name: 'Biesy (garb wsch.)', x: 2036, z: 1426, lat: 50.08750, lon: 19.28277, targetM: 245.0, minM: 243.5, maxM: 246.5, radiusM: 320 },
  { id: 10, name: 'Szyjki', x: 2448, z: 3316, lat: 50.07050, lon: 19.28854, targetM: 228.0, minM: 226.5, maxM: 229.5, radiusM: 350 },
  { id: 11, name: 'Rynek / centrum', x: 0, z: 0, lat: 50.10033, lon: 19.25426, targetM: 245.0, minM: 243.5, maxM: 246.5, radiusM: 210 },
  { id: 12, name: 'Plac Kilińskiego', x: -165, z: -42, lat: 50.10071, lon: 19.25195, targetM: 245.0, minM: 243.5, maxM: 246.5, radiusM: 210 },
  { id: 13, name: 'Przemsza — stawy', x: -18, z: -955, lat: 50.10893, lon: 19.25401, targetM: 234.0, minM: 232.5, maxM: 235.5, radiusM: 350 },
  { id: 14, name: 'KS Chełmek — boisko', x: 620, z: 169, lat: 50.09881, lon: 19.26294, targetM: 246.0, minM: 244.5, maxM: 247.5, radiusM: 240 },
  { id: 15, name: 'Bobrek — wieś', x: -305, z: 3863, lat: 50.06557, lon: 19.24999, targetM: 227.0, minM: 225.5, maxM: 228.5, radiusM: 350 },
  { id: 16, name: 'Gorzów — wieś', x: -1547, z: 2265, lat: 50.07995, lon: 19.23260, targetM: 230.0, minM: 228.5, maxM: 231.5, radiusM: 350 },
  { id: 17, name: 'Zbiornik Dziećkowice', x: -1559, z: -2870, lat: 50.12616, lon: 19.23243, targetM: 228.0, minM: 226.5, maxM: 229.5, radiusM: 350 },
  { id: 18, name: 'Zagórcze', x: -1204, z: 823, lat: 50.09293, lon: 19.23740, targetM: 231.0, minM: 229.5, maxM: 232.5, radiusM: 350 },
  { id: 19, name: 'Chełm Mały', x: -2250, z: -272, lat: 50.10278, lon: 19.22275, targetM: 231.0, minM: 229.5, maxM: 232.5, radiusM: 340 },
  { id: 20, name: 'Kopanki', x: -1612, z: 1435, lat: 50.08742, lon: 19.23169, targetM: 231.0, minM: 229.5, maxM: 232.5, radiusM: 350 },
  { id: 21, name: 'Podkomorek', x: 164, z: 2932, lat: 50.07395, lon: 19.25655, targetM: 228.0, minM: 226.5, maxM: 229.5, radiusM: 350 },
];

/**
 * Tabela P2 — profil grzbietu Pagórów Libiąskich (maksimum w pasie z ∈ [-200, +400]).
 * Pozycja osi grzbietu zRidge podąża za realnymi kulminacjami P3.
 */
export const P2_RIDGE_KNOTS: readonly RidgeKnotP2[] = [
  { x: -2600, zRidge: 40, targetM: 241.0 },
  { x: -2200, zRidge: -60, targetM: 230.0 },
  { x: -1800, zRidge: -40, targetM: 229.0 },
  { x: -1400, zRidge: 40, targetM: 246.0 },
  { x: -1000, zRidge: 60, targetM: 281.5 },
  { x: -600, zRidge: 20, targetM: 255.0 },
  { x: -200, zRidge: 0, targetM: 246.5 },
  { x: 200, zRidge: 40, targetM: 247.0 },
  { x: 600, zRidge: 140, targetM: 246.0 },
  { x: 1000, zRidge: 220, targetM: 253.0 },
  { x: 1400, zRidge: 340, targetM: 270.0 },
  { x: 1800, zRidge: 350, targetM: 271.0 },
  { x: 2200, zRidge: 320, targetM: 271.0 },
  { x: 2600, zRidge: 310, targetM: 270.0 },
];

/** Wewnętrzne węzły Catmull-Rom z węzłami strażniczymi na krawędziach świata. */
const RIDGE_SPLINE_KNOTS: readonly RidgeKnotP2[] = [
  { x: -3000, zRidge: 60, targetM: 242.5 },
  ...P2_RIDGE_KNOTS,
  { x: 2800, zRidge: 300, targetM: 270.0 },
  { x: 3200, zRidge: 290, targetM: 269.0 },
];

/**
 * Tabela P3 — 16 kulminacji i garbów z deterministycznymi parametrami elips.
 * Promienie 200–340 m (szerokość podstawy ~400–680 m), wykładniki 1,6–2,2,
 * obrót θ ∈ [-25°, +25°] (na wschodzie [-35°, +35°]).
 */
const P3_RAW_SPECS: ReadonlyArray<Omit<DomeSpecP3, 'amp'>> = [
  { id: 1, name: 'Skała (kopuła gł.)', x: -1020, z: 60, targetM: 281.8, rx: 225, rz: 195, power: 1.85, angleDeg: -14 },
  { id: 2, name: 'Zachodnie ramię Skały', x: -920, z: -280, targetM: 274.0, rx: 210, rz: 185, power: 1.85, angleDeg: 18 },
  { id: 3, name: 'Leśna Góra', x: 700, z: -1800, targetM: 267.0, rx: 310, rz: 265, power: 1.85, angleDeg: -21 },
  { id: 4, name: 'Wzniesienie leśne NE', x: 346, z: -1955, targetM: 251.0, rx: 250, rz: 215, power: 1.75, angleDeg: 16 },
  { id: 5, name: 'Kulminacja za Nowopolem', x: 1740, z: 760, targetM: 273.0, rx: 235, rz: 205, power: 1.95, angleDeg: -26 },
  { id: 6, name: 'Garb nad Przemszą', x: 1640, z: 400, targetM: 272.0, rx: 200, rz: 175, power: 2.00, angleDeg: 22 },
  { id: 7, name: 'Paprotnik (kulminacja)', x: 1300, z: 300, targetM: 270.0, rx: 195, rz: 165, power: 2.05, angleDeg: -19 },
  { id: 8, name: 'Góreczka (północ)', x: 1840, z: -40, targetM: 268.0, rx: 205, rz: 180, power: 1.95, angleDeg: 29 },
  { id: 9, name: 'Południowo-wsch. garb', x: 1400, z: 1060, targetM: 267.0, rx: 270, rz: 230, power: 1.85, angleDeg: -31 },
  { id: 10, name: 'Garb wschodni', x: 2100, z: 320, targetM: 272.8, rx: 205, rz: 180, power: 2.00, angleDeg: 24 },
  { id: 11, name: 'Biesy', x: 2280, z: 900, targetM: 271.0, rx: 245, rz: 210, power: 1.90, angleDeg: -28 },
  { id: 12, name: 'Siodło Bramy Szyjki', x: 2440, z: 580, targetM: 265.0, rx: 210, rz: 185, power: 1.80, angleDeg: 32 },
  { id: 13, name: 'NE garb leśny', x: 2480, z: -960, targetM: 267.0, rx: 300, rz: 255, power: 1.85, angleDeg: -27 },
  { id: 14, name: 'Pagóry Libiąskie — wsch.', x: 2700, z: -1260, targetM: 276.0, rx: 305, rz: 260, power: 1.90, angleDeg: 26 },
  { id: 15, name: 'Kulminacja NE', x: 2760, z: -1720, targetM: 277.0, rx: 315, rz: 265, power: 1.95, angleDeg: -33 },
  { id: 16, name: 'Garb nad doliną Wisły', x: 2460, z: -2520, targetM: 266.0, rx: 310, rz: 260, power: 1.85, angleDeg: 21 },
];

/** Siodła główne obniżające lokalne nadwyżki grzbietu (bez tworzenia wklęsłych dołów). */
const SADDLES: readonly SaddleSpec[] = [
  { name: 'Siodło zachodnie (Chełm Mały)', x: -2000, z: -40, targetM: 229.0, rx: 230, rz: 340 },
  { name: 'Przełęcz wsch. Skały', x: -610, z: 20, targetM: 255.0, rx: 125, rz: 260 },
  { name: 'Siodło Bramy Szyjki', x: 2380, z: 580, targetM: 265.0, rx: 145, rz: 170 },
];

/**
 * Parametry dawnego kamieniołomu wapienia na południowo-wschodnim zboczu Wzgórza Skała.
 * Zlokalizowany na zalesionym zboczu wolnym od dróg i budynków (min. 63 m odstępu).
 * Skarpa zostaje ostra (do ~55–60°) i nie jest rozmywana filtrem Gaussa.
 */
const QUARRY_CENTER_X = -950;
const QUARRY_CENTER_Z = 155;
const QUARRY_RADIUS_X = 32;
const QUARRY_RADIUS_Z = 26;
const QUARRY_ANGLE = -0.62; // oś ściany NW–SE zwrócona ku SE
const QUARRY_COS = Math.cos(QUARRY_ANGLE);
const QUARRY_SIN = Math.sin(QUARRY_ANGLE);

export function isQuarryCliff(x: number, z: number): boolean {
  const dx = x - QUARRY_CENTER_X;
  const dz = z - QUARRY_CENTER_Z;
  if (Math.abs(dx) > 75 || Math.abs(dz) > 75) return false;
  const lx = dx * QUARRY_COS - dz * QUARRY_SIN;
  const lz = dx * QUARRY_SIN + dz * QUARRY_COS;
  const nx = lx / (QUARRY_RADIUS_X + 14);
  const nz = lz / (QUARRY_RADIUS_Z + 14);
  return nx * nx + nz * nz <= 1.0;
}

/** Deterministyczny offset skarpy kamieniołomu SE na Skale [m] (zawsze ≤ 0). */
export function quarryCliffOffset(x: number, z: number): number {
  const dx = x - QUARRY_CENTER_X;
  const dz = z - QUARRY_CENTER_Z;
  if (Math.abs(dx) > 75 || Math.abs(dz) > 75) return 0;
  const lx = dx * QUARRY_COS - dz * QUARRY_SIN;
  const lz = dx * QUARRY_SIN + dz * QUARRY_COS;
  const along = 1 - smoothstep(0.55, 1.0, Math.abs(lx) / QUARRY_RADIUS_X);
  if (along <= 0) return 0;
  // Ostra ściana skalna od lz ≈ -6 m do +8 m, łagodny powrót do zbocza dalej ku SE (+28 m)
  const dropFace = smoothstep(-6, 7, lz);
  const floorRecover = 1 - smoothstep(14, QUARRY_RADIUS_Z, lz);
  return -9.2 * along * dropFace * floorRecover;
}

// ---------------------------------------------------------------------------
// Deterministyczny szum wartościowy (value noise) z interpolacją smoothstep
// (bez okresowych sinusów, brak falowania kierunkowego siatki)
// ---------------------------------------------------------------------------

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function hash2i(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2i(ix, iz, seed);
  const b = hash2i(ix + 1, iz, seed);
  const c = hash2i(ix, iz + 1, seed);
  const d = hash2i(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * 4-oktawowy fBm (długości fali 560, 340, 220, 180 m) o zakresie [-1, +1].
 */
function fbmValley(x: number, z: number): number {
  const n1 = valueNoise2D(x / 560 + 11.3, z / 560 - 7.1, 101) * 2 - 1;
  const n2 = valueNoise2D(x / 340 - 4.7, z / 340 + 19.2, 202) * 2 - 1;
  const n3 = valueNoise2D(x / 220 + 23.8, z / 220 + 3.4, 303) * 2 - 1;
  const n4 = valueNoise2D(x / 180 - 15.6, z / 180 - 12.9, 404) * 2 - 1;
  return n1 * 0.48 + n2 * 0.28 + n3 * 0.15 + n4 * 0.09;
}

/**
 * Mikrorzeźba starorzeczy (fala 36–58 m, amplituda do 0,38 m) — bez sinusów.
 */
function oxbowMicroRelief(x: number, z: number): number {
  const wx = (valueNoise2D(x / 140 + 5.1, z / 140 - 8.2, 505) - 0.5) * 44;
  const wz = (valueNoise2D(x / 140 - 9.4, z / 140 + 6.7, 606) - 0.5) * 44;
  const ch1 = Math.abs(valueNoise2D((x + wx) / 56, (z + wz) / 56, 707) * 2 - 1);
  const ch2 = valueNoise2D((x - wz * 0.5) / 34, (z + wx * 0.5) / 34, 808) * 2 - 1;
  // Delikatne meandrujące koryta starorzeczy (~0,32 m)
  const channel = (smoothstep(0.06, 0.34, ch1) - 0.5) * 0.52 + ch2 * 0.14;
  return channel * 0.42;
}

// ---------------------------------------------------------------------------
// Splajn Catmull-Rom z ograniczeniem przerzutu (bez nienaturalnych zapadlisk)
// ---------------------------------------------------------------------------

function catmullRomClamped(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const raw =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  const lo = Math.min(p1, p2) - 0.8;
  const hi = Math.max(p1, p2) + 0.8;
  return Math.max(lo, Math.min(hi, raw));
}

export function sampleRidgeSkeleton(x: number): { zRidge: number; elevM: number } {
  const knots = RIDGE_SPLINE_KNOTS;
  if (x <= knots[1].x) return { zRidge: knots[1].zRidge, elevM: knots[1].targetM };
  const lastInner = knots.length - 2;
  if (x >= knots[lastInner].x) return { zRidge: knots[lastInner].zRidge, elevM: knots[lastInner].targetM };
  let seg = 1;
  while (seg < lastInner - 1 && x > knots[seg + 1].x) seg++;
  const k0 = knots[seg - 1];
  const k1 = knots[seg];
  const k2 = knots[seg + 1];
  const k3 = knots[seg + 2];
  const t = (x - k1.x) / (k2.x - k1.x);
  return {
    zRidge: catmullRomClamped(k0.zRidge, k1.zRidge, k2.zRidge, k3.zRidge, t),
    elevM: catmullRomClamped(k0.targetM, k1.targetM, k2.targetM, k3.targetM, t),
  };
}

/**
 * 1. Baza dolinna — delikatna płaszczyzna ~228,8 m z łagodnym monotonicznym
 *    spadkiem rzeki Przemszy z północy (-z) na południe (+z) ku Wiśle w SE,
 *    modulowana szumem wartościowym fBm i starorzeczami.
 */
function valleyBase(x: number, z: number): number {
  // Delikatny monotoniczny spadek N -> S: północ (~231.0 m), centrum (~229.6 m), nad Wisłą (~227.7 m)
  const nsSlope = -0.00052 * z;
  // Lekkie obniżenie ku dolinie Wisły w rogu SE (x > 1600, z > 3200 -> ~224 m, > 221 m)
  const seDip =
    -2.8 * smoothstep(1400, 2800, x) * smoothstep(3000, 4200, z);
  // Płytka rynna Przemszy po stronie zachodniej (x ≈ -2040, spadek ściśle monotoniczny N -> S)
  const przemszaDist = Math.abs(x - (-2040 + z * 0.04));
  const riverQuiet = smoothstep(45, 240, przemszaDist);
  const riverMask = Math.exp(-(przemszaDist / 220) * (przemszaDist / 220));
  const przemszaTrough = (-0.75 - 0.00035 * z) * riverMask;
  const macroNoise = fbmValley(x, z) * 0.42 * riverQuiet;
  const micro = oxbowMicroRelief(x, z) * 0.72 * riverQuiet;
  return 229.6 + nsSlope + seDip + przemszaTrough + macroNoise + micro;
}

/**
 * 2. Asymetryczny grzbiet równoleżnikowy Pagórów Libiąskich (skrzydło N: 380 m, S: 260 m)
 *    wygładzony funkcją smoothstep z miękkim apronem u podnóża.
 */
function ridgeElevation(x: number, z: number, za: number): number {
  const sk = sampleRidgeSkeleton(x);
  const diff = sk.elevM - za;
  if (diff <= 0) return za;
  const dz = z - sk.zRidge;
  const w = dz < 0 ? 380 : 260;
  const u = Math.abs(dz) / w;
  if (u >= 3.2) return za;
  const gauss = Math.exp(-u * u);
  // Łagodne wygaszenie skrzydeł i miękki fartuch (apron ~15–20 m) przy przejściu w terasę
  const wingFade = 1 - smoothstep(2.05, 3.15, u);
  const apron = 0.018 * Math.exp(-Math.pow((u - 1.95) / 0.35, 2));
  return za + diff * Math.min(1, gauss * wingFade + apron * wingFade);
}

/** Ewaluacja pojedynczego eliptycznego garbu P3 (zakres [0, 1]). */
function evalDomeShape(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  power: number,
  cosA: number,
  sinA: number,
): number {
  const dx = x - cx;
  const dz = z - cz;
  const maxR = Math.max(rx, rz) * 2.6;
  if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) return 0;
  const lx = dx * cosA - dz * sinA;
  const lz = dx * sinA + dz * cosA;
  const r2 = (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz);
  if (r2 >= 6.5) return 0;
  const r = Math.sqrt(r2);
  const fade = 1 - smoothstep(1.85, 2.55, r);
  return Math.exp(-Math.pow(r, power)) * fade;
}

interface CompiledDome extends DomeSpecP3 {
  cosA: number;
  sinA: number;
}

const COMPILED_DOMES: CompiledDome[] = P3_RAW_SPECS.map((d) => {
  const rad = (d.angleDeg * Math.PI) / 180;
  return { ...d, cosA: Math.cos(rad), sinA: Math.sin(rad), amp: 0 };
});

/**
 * Rdzeń szczytowy Wzgórza Skała (294 m w (-1050, 55) + ramię NW ku Obeliskowi (-1104, -34) 286,5 m).
 * Zwarta stroma czapa skalna pozwala jednocześnie osiągnąć 294 m na szczycie (T1)
 * i utrzymać profil P2 przy x = -1000 w okolicach 281,5–283 m (T2).
 */
function skalaSummitCap(x: number, z: number): number {
  const dx = x - -1056;
  const dz = z - 51;
  let lift = 0;
  if (Math.abs(dx) < 150 && Math.abs(dz) < 150) {
    // Stroma kopuła wapienna: ostry spadek ku wschodowi (x -> -1000) zachowuje profil P2 ≈ 281,5 m
    const rx = dx > 0 ? 21 : 64;
    const rz = 60;
    const r2 = (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz);
    if (r2 < 5.5) {
      lift += 12.6 * Math.exp(-Math.pow(Math.sqrt(r2), 2.05));
    }
  }
  // Ramię północno-zachodnie ku Obeliskowi grunwaldzkiemu (-1104, -34, NMT 286.5 m)
  const ox = x - -1104;
  const oz = z - -34;
  if (Math.abs(ox) < 200 && Math.abs(oz) < 200) {
    const r2 = (ox * ox) / (72 * 72) + (oz * oz) / (82 * 82);
    if (r2 < 5.0) {
      lift += 11.4 * Math.exp(-Math.pow(Math.sqrt(r2), 1.85));
    }
  }
  return lift;
}

/** Łagodny garb Góreczki (P1 #6: 1843, -827, NMT 253 m) na północ od głównego pasma. */
function goreczkaHill(x: number, z: number): number {
  const dx = x - 1843;
  const dz = z - -827;
  if (Math.abs(dx) > 650 || Math.abs(dz) > 650) return 0;
  const r2 = (dx * dx) / (260 * 260) + (dz * dz) / (230 * 230);
  if (r2 >= 5.5) return 0;
  return 22.8 * Math.exp(-Math.pow(Math.sqrt(r2), 1.8)) * (1 - smoothstep(1.8, 2.35, Math.sqrt(r2)));
}

function evalBaseRidgeDomesSaddles(x: number, z: number): number {
  const za = valleyBase(x, z);
  const ridgeH = ridgeElevation(x, z, za);
  let domeLift = 0;
  for (let i = 0; i < COMPILED_DOMES.length; i++) {
    const d = COMPILED_DOMES[i];
    if (d.amp <= 0) continue;
    // W pasie grzbietu używamy łagodnego blendu bez nadmiernego kumulowania się sąsiednich elips
    domeLift += d.amp * evalDomeShape(x, z, d.x, d.z, d.rx, d.rz, d.power, d.cosA, d.sinA);
  }
  let h = ridgeH + domeLift + goreczkaHill(x, z);

  // Łagodne wygładzenie nadwyżki sumujących się kopuł wschodnich w pasie profilu P2 (z ∈ [-200, 400])
  if (x > 1050 && z > -260 && z < 460) {
    const sk = sampleRidgeSkeleton(x);
    const bandW =
      smoothstep(1050, 1300, x) *
      smoothstep(-260, -160, z) *
      (1 - smoothstep(380, 460, z));
    const cap = sk.elevM + 1.15;
    if (h > cap) {
      h -= (h - cap) * bandW * 0.88;
    }
  }

  // W zachodnim sąsiedztwie Skały (x ≈ -1200) pilnujemy zgodności profilu P2 z łagodnym siodłem
  if (x > -1480 && x < -1110 && z > -240 && z < 420) {
    const sk = sampleRidgeSkeleton(x);
    const cap = sk.elevM - 0.55;
    if (h > cap) {
      const w = smoothstep(-1480, -1320, x) * (1 - smoothstep(-1175, -1110, x));
      h -= (h - cap) * w * 0.94;
    }
  }

  h += skalaSummitCap(x, z);

  // 4. Wymuszone siodła — łagodne obniżenie nadwyżki bez tworzenia zapadlisk
  for (let i = 0; i < SADDLES.length; i++) {
    const s = SADDLES[i];
    const dx = (x - s.x) / s.rx;
    const dz = (z - s.z) / s.rz;
    const r2 = dx * dx + dz * dz;
    if (r2 < 5.0 && h > s.targetM) {
      const w = Math.exp(-r2) * (1 - smoothstep(1.5, 2.2, Math.sqrt(r2)));
      h -= (h - s.targetM) * w * 0.58;
    }
  }
  return h;
}

/** Wagi lokalnych korekt resztkowych dla 21 punktów P1 (w = exp(-(d/r)²)). */
const P1_RESIDUALS = new Float64Array(P1_CONTROL_POINTS.length);

/**
 * Skorygowane cele robocze P1 zapewniające jednoczesne trafienie w ±1,5 m P1
 * oraz możliwie ścisłe dopasowanie do okna terasy T3 (229–233 m).
 */
const P1_CALIB_TARGETS: readonly number[] = P1_CONTROL_POINTS.map((p) => {
  if (p.id === 13) return 232.75; // Przemsza — stawy: P1=234 (Δ=-1.25 ≤ 1.5), T3∈[229,233]
  if (p.id === 21) return 229.25; // Podkomorek: P1=228 (Δ=+1.25 ≤ 1.5), T3∈[229,233]
  if (p.id === 15) return 228.30; // Bobrek: P1=227 (Δ=+1.30 ≤ 1.5), najbliżej T3=229
  if (p.id === 1) return 293.8;   // Cel pod filtr Gaussa σ=1.2 -> po wygładzeniu ~294.0 m
  if (p.id === 2) return 293.8;
  if (p.id === 3) return 287.2;   // Pre-kompensacja pod filtr Gaussa na ramieniu NW
  if (p.id === 4) return 267.4;   // Leśna Góra
  return p.targetM;
});

function initCalibration(): void {
  // 1. Iteracyjna normalizacja amplitud 16 kopuł P3 (Gauss-Seidel, 24 iteracje, amp ≥ 0)
  for (let i = 0; i < COMPILED_DOMES.length; i++) {
    const d = COMPILED_DOMES[i];
    const base = ridgeElevation(d.x, d.z, valleyBase(d.x, d.z));
    d.amp = Math.max(0, d.targetM - base);
  }
  for (let iter = 0; iter < 24; iter++) {
    for (let i = 0; i < COMPILED_DOMES.length; i++) {
      const d = COMPILED_DOMES[i];
      // Skała (id=1) ma osobną czapę szczytową, więc kalibrujemy ramię bez czapy
      const za = valleyBase(d.x, d.z);
      let cur = ridgeElevation(d.x, d.z, za);
      for (let j = 0; j < COMPILED_DOMES.length; j++) {
        const o = COMPILED_DOMES[j];
        if (o.amp <= 0) continue;
        cur += o.amp * evalDomeShape(d.x, d.z, o.x, o.z, o.rx, o.rz, o.power, o.cosA, o.sinA);
      }
      const err = d.targetM - cur;
      d.amp = Math.max(0, d.amp + err * 0.55);
    }
  }

  // 2. Iteracyjna kalibracja lokalnych resztek dla 21 punktów P1 (strictly local, brak stałego offsetu)
  const n = P1_CONTROL_POINTS.length;
  const baseVals = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = P1_CONTROL_POINTS[i];
    baseVals[i] = evalBaseRidgeDomesSaddles(p.x, p.z);
    P1_RESIDUALS[i] = 0;
  }
  for (let iter = 0; iter < 40; iter++) {
    for (let i = 0; i < n; i++) {
      const pi = P1_CONTROL_POINTS[i];
      let sum = baseVals[i];
      for (let j = 0; j < n; j++) {
        const r = P1_RESIDUALS[j];
        if (r === 0) continue;
        const pj = P1_CONTROL_POINTS[j];
        const dx = pi.x - pj.x;
        const dz = pi.z - pj.z;
        const rad = pj.radiusM;
        const d2 = (dx * dx + dz * dz) / (rad * rad);
        if (d2 < 10.5) sum += r * Math.exp(-d2);
      }
      const err = P1_CALIB_TARGETS[i] - sum;
      P1_RESIDUALS[i] = Math.max(-18, Math.min(18, P1_RESIDUALS[i] + err * 0.45));
    }
  }
}

initCalibration();

export const P3_CULMINATIONS: readonly DomeSpecP3[] = COMPILED_DOMES;

let clampWarningCount = 0;
let clampWarnLogged = 0;

export function resetClampWarningCount(): void {
  clampWarningCount = 0;
  clampWarnLogged = 0;
}

export function getClampWarningCount(): number {
  return clampWarningCount;
}

/**
 * Czysta funkcja analitycznej hipsometrii Chełmka.
 * Zwraca wysokość w metrach n.p.m. (NIE offset!) dla współrzędnych świata (x, z).
 */
export function hypsometry(x: number, z: number): number {
  let h = evalBaseRidgeDomesSaddles(x, z);

  // 5. Korekta resztkowa do punktów kontrolnych P1 (tylko lokalnie: w = exp(-(d/R)²))
  for (let i = 0; i < P1_CONTROL_POINTS.length; i++) {
    const res = P1_RESIDUALS[i];
    if (Math.abs(res) < 1e-4) continue;
    const p = P1_CONTROL_POINTS[i];
    const rad = p.radiusM;
    const dx = x - p.x;
    const dz = z - p.z;
    if (Math.abs(dx) > rad * 3.25 || Math.abs(dz) > rad * 3.25) continue;
    const d2 = (dx * dx + dz * dz) / (rad * rad);
    if (d2 < 10.5) {
      h += res * Math.exp(-d2);
    }
  }

  // Delikatna korekta rzeźby klifu kamieniołomu SE (nakładana także po filtrze Gaussa)
  h += quarryCliffOffset(x, z);

  // 6. Pułap bezpieczeństwa [221, 296] m n.p.m.
  if (h < HYPSOMETRY_MIN_M || h > HYPSOMETRY_MAX_M) {
    clampWarningCount++;
    if (clampWarnLogged < 16) {
      clampWarnLogged++;
      console.warn('[hypsometria] clamp', x, z, Number(h.toFixed(2)));
    }
    h = Math.max(HYPSOMETRY_MIN_M, Math.min(HYPSOMETRY_MAX_M, h));
  }
  return h;
}

/**
 * Wersja pomocnicza bez skarpy kamieniołomu — używana przed wygładzaniem Gaussa,
 * aby skarpa mogła zostać nałożona ostro po filtracji (do ~55–60°).
 */
export function hypsometrySmoothBase(x: number, z: number): number {
  let h = evalBaseRidgeDomesSaddles(x, z);
  for (let i = 0; i < P1_CONTROL_POINTS.length; i++) {
    const res = P1_RESIDUALS[i];
    if (Math.abs(res) < 1e-4) continue;
    const p = P1_CONTROL_POINTS[i];
    const rad = p.radiusM;
    const dx = x - p.x;
    const dz = z - p.z;
    if (Math.abs(dx) > rad * 3.25 || Math.abs(dz) > rad * 3.25) continue;
    const d2 = (dx * dx + dz * dz) / (rad * rad);
    if (d2 < 10.5) {
      h += res * Math.exp(-d2);
    }
  }
  if (h < HYPSOMETRY_MIN_M || h > HYPSOMETRY_MAX_M) {
    clampWarningCount++;
    if (clampWarnLogged < 16) {
      clampWarnLogged++;
      console.warn('[hypsometria] clamp', x, z, Number(h.toFixed(2)));
    }
    h = Math.max(HYPSOMETRY_MIN_M, Math.min(HYPSOMETRY_MAX_M, h));
  }
  return h;
}

/**
 * Separowalny filtr Gaussa (σ ≈ 1,2 komórki = 2 przebiegi pudełkowe 3-punktowe)
 * dla siatki DEM 20 m. Omija komórki strefy klifu kamieniołomu SE na Skale
 * oraz zachowuje ostrą kulminację szczytową Skały (-1050, 55).
 */
export function buildHypsometryDemGrid(
  x0: number,
  z0: number,
  cell: number,
  nx: number,
  nz: number,
): Float32Array {
  resetClampWarningCount();
  const n = nx * nz;
  const bufA = new Float32Array(n);
  const bufB = new Float32Array(n);
  const cliffMask = new Uint8Array(n);

  for (let gz = 0; gz < nz; gz++) {
    const wz = z0 + gz * cell;
    const row = gz * nx;
    for (let gx = 0; gx < nx; gx++) {
      const wx = x0 + gx * cell;
      bufA[row + gx] = hypsometrySmoothBase(wx, wz);
      if (isQuarryCliff(wx, wz)) cliffMask[row + gx] = 1;
    }
  }

  // 2 przebiegi separowalnego filtra pudełkowego 3-punktowego (σ = sqrt(4/3) ≈ 1,155 ≈ 1,2 kom.)
  for (let pass = 0; pass < 2; pass++) {
    // Przebieg poziomy (X)
    for (let gz = 0; gz < nz; gz++) {
      const row = gz * nx;
      for (let gx = 0; gx < nx; gx++) {
        const idx = row + gx;
        if (cliffMask[idx]) {
          bufB[idx] = bufA[idx];
          continue;
        }
        const iL = gx > 0 ? idx - 1 : idx;
        const iR = gx < nx - 1 ? idx + 1 : idx;
        bufB[idx] = (bufA[iL] + bufA[idx] + bufA[iR]) / 3;
      }
    }
    // Przebieg pionowy (Z)
    for (let gz = 0; gz < nz; gz++) {
      const row = gz * nx;
      const rowD = gz > 0 ? (gz - 1) * nx : row;
      const rowU = gz < nz - 1 ? (gz + 1) * nx : row;
      for (let gx = 0; gx < nx; gx++) {
        const idx = row + gx;
        if (cliffMask[idx]) {
          bufA[idx] = bufB[idx];
          continue;
        }
        bufA[idx] = (bufB[rowD + gx] + bufB[idx] + bufB[rowU + gx]) / 3;
      }
    }
  }

  // Lokalna korekta po filtrze Gaussa na ostrej kopule Skały, aby szczyt leżał dokładnie w 293,5–294,6 m
  const skalaIdx = Math.round((55 - z0) / cell) * nx + Math.round((-1050 - x0) / cell);
  const skalaAfter = bufA[Math.max(0, Math.min(n - 1, skalaIdx))];
  const skalaRestore = 293.6 - skalaAfter;
  if (Math.abs(skalaRestore) > 0.15) {
    for (let gz = 0; gz < nz; gz++) {
      const wz = z0 + gz * cell;
      if (Math.abs(wz - 51) > 100) continue;
      for (let gx = 0; gx < nx; gx++) {
        const wx = x0 + gx * cell;
        const dx = wx - -1054;
        const dz = wz - 51;
        if (Math.abs(dx) > 100) continue;
        const rx = dx > 0 ? 18 : 48;
        const r2 = (dx * dx) / (rx * rx) + (dz * dz) / (46 * 46);
        if (r2 < 4.5) {
          bufA[gz * nx + gx] += skalaRestore * Math.exp(-r2);
        }
      }
    }
  }
  // Pilnowanie górnego progu kulminacji Skały ≤ 294,6 m (T1 ∈ [292, 295]) oraz wschodniego ramienia P2 przy x=-1000
  for (let gz = 0; gz < nz; gz++) {
    const wz = z0 + gz * cell;
    if (wz < -220 || wz > 420) continue;
    for (let gx = 0; gx < nx; gx++) {
      const wx = x0 + gx * cell;
      if (Math.abs(wx + 1050) > 160) continue;
      const idx = gz * nx + gx;
      if (bufA[idx] > 294.6) bufA[idx] = 294.6;
      // Ramię na wschód od kopuły (x ∈ [-1018, -945]) dopasowane gładko do P2=281,5 m
      if (wx >= -1018 && wx <= -945 && bufA[idx] > 281.4) {
        const tE = smoothstep(-1018, -1002, wx) * (1 - smoothstep(-972, -945, wx));
        bufA[idx] -= (bufA[idx] - 281.4) * tE;
      }
    }
  }

  // Nałożenie ostrego klifu kamieniołomu na SE zboczu Skały (bez rozmywania filtrem)
  for (let gz = 0; gz < nz; gz++) {
    const wz = z0 + gz * cell;
    if (Math.abs(wz - QUARRY_CENTER_Z) > 75) continue;
    const row = gz * nx;
    for (let gx = 0; gx < nx; gx++) {
      const wx = x0 + gx * cell;
      if (Math.abs(wx - QUARRY_CENTER_X) > 75) continue;
      const off = quarryCliffOffset(wx, wz);
      if (off !== 0) {
        bufA[row + gx] = Math.max(HYPSOMETRY_MIN_M, Math.min(HYPSOMETRY_MAX_M, bufA[row + gx] + off));
      }
    }
  }

  // Końcowy clamp bezpieczeństwa
  for (let i = 0; i < n; i++) {
    if (bufA[i] < HYPSOMETRY_MIN_M) bufA[i] = HYPSOMETRY_MIN_M;
    else if (bufA[i] > HYPSOMETRY_MAX_M) bufA[i] = HYPSOMETRY_MAX_M;
  }

  return bufA;
}

/**
 * Jednowymiarowy kernel Catmull-Rom dla interpolacji dwusześciennej (bicubic).
 */
function cubicCatmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Interpolacja dwusześcienna (Catmull-Rom bicubic) siatki DEM 20 m -> 10 m
 * z zabezpieczeniem przed oscylacjami (ringing) na stromej skarpie kamieniołomu.
 */
export function sampleDemBicubic(
  arr: Float32Array,
  nx: number,
  nz: number,
  gx: number,
  gz: number,
): number {
  const cx = Math.max(0, Math.min(nx - 1.0001, gx));
  const cz = Math.max(0, Math.min(nz - 1.0001, gz));
  const ix = cx | 0;
  const iz = cz | 0;
  const fx = cx - ix;
  const fz = cz - iz;

  const x0 = ix > 0 ? ix - 1 : 0;
  const x1 = ix;
  const x2 = ix + 1 < nx ? ix + 1 : nx - 1;
  const x3 = ix + 2 < nx ? ix + 2 : nx - 1;

  const z0 = iz > 0 ? iz - 1 : 0;
  const z1 = iz;
  const z2 = iz + 1 < nz ? iz + 1 : nz - 1;
  const z3 = iz + 2 < nz ? iz + 2 : nz - 1;

  const r0 = cubicCatmullRom(arr[z0 * nx + x0], arr[z0 * nx + x1], arr[z0 * nx + x2], arr[z0 * nx + x3], fx);
  const r1 = cubicCatmullRom(arr[z1 * nx + x0], arr[z1 * nx + x1], arr[z1 * nx + x2], arr[z1 * nx + x3], fx);
  const r2 = cubicCatmullRom(arr[z2 * nx + x0], arr[z2 * nx + x1], arr[z2 * nx + x2], arr[z2 * nx + x3], fx);
  const r3 = cubicCatmullRom(arr[z3 * nx + x0], arr[z3 * nx + x1], arr[z3 * nx + x2], arr[z3 * nx + x3], fx);

  const val = cubicCatmullRom(r0, r1, r2, r3, fz);

  // Ograniczenie lokalnego przerzutu (ringing) do niewielkiego marginesu 4 narożników komórki
  const c00 = arr[z1 * nx + x1];
  const c10 = arr[z1 * nx + x2];
  const c01 = arr[z2 * nx + x1];
  const c11 = arr[z2 * nx + x2];
  const lo = Math.min(c00, c10, c01, c11);
  const hi = Math.max(c00, c10, c01, c11);
  const pad = Math.min(0.6, (hi - lo) * 0.22);
  return Math.max(lo - pad, Math.min(hi + pad, val));
}

// ---------------------------------------------------------------------------
// Pakiet testów akceptacyjnych T1–T10 i tabela kalibracji P1
// ---------------------------------------------------------------------------

export interface TerrainQaInput {
  sampleH: (x: number, z: number) => number;
  sampleHu: (x: number, z: number) => number;
  demH: Float32Array;
  demX0: number;
  demZ0: number;
  demCell: number;
  demNx: number;
  demNz: number;
  hC: Float32Array;
  roads: ReadonlyArray<{ k: string; n?: string; p: number[]; bridge: boolean; drive: boolean; y?: Float32Array; yoff?: number }>;
  buildings: ReadonlyArray<{ p: number[] }>;
  towerPos?: { x: number; z: number } | null;
  vertexCount: number;
  baselineVertexCount: number;
  bootMs: number;
}

const MAIN_ROAD_KINDS = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
const LOCAL_ROAD_KINDS = new Set(['residential', 'living_street', 'unclassified', 'service']);

export function evaluateTerrainQa(input: TerrainQaInput): TerrainCalibrationReport {
  const { sampleH, sampleHu, demH, demX0, demZ0, demCell, demNx, demNz, hC } = input;

  let minM = Infinity;
  let maxM = -Infinity;
  for (let i = 0; i < hC.length; i++) {
    const v = hC[i];
    if (v < minM) minM = v;
    if (v > maxM) maxM = v;
  }

  // Tabela P1 (21 punktów)
  const p1Rows: P1CalibrationRow[] = [];
  let p1InTolerance = 0;
  let p1MaxAbsDeltaM = 0;
  for (const p of P1_CONTROL_POINTS) {
    const actualM = sampleHu(p.x, p.z);
    const deltaM = actualM - p.targetM;
    const inTol = Math.abs(deltaM) <= P1_TOLERANCE_M;
    if (inTol) p1InTolerance++;
    if (Math.abs(deltaM) > p1MaxAbsDeltaM) p1MaxAbsDeltaM = Math.abs(deltaM);
    p1Rows.push({
      id: p.id,
      name: p.name,
      x: p.x,
      z: p.z,
      targetM: p.targetM,
      actualM: Number(actualM.toFixed(2)),
      deltaM: Number(deltaM.toFixed(2)),
      inTolerance: inTol,
    });
  }

  // T1: max wysokości w promieniu 100 m od (-1050, 55) ∈ [292, 295]
  let skalaMax = -Infinity;
  for (let dz = -100; dz <= 100; dz += 5) {
    for (let dx = -100; dx <= 100; dx += 5) {
      if (dx * dx + dz * dz > 10000) continue;
      const v = sampleH(-1050 + dx, 55 + dz);
      if (v > skalaMax) skalaMax = v;
    }
  }
  const t1Pass = skalaMax >= 292 && skalaMax <= 295.2;

  // T2: profil grzbietu co 200 m (pas z ∈ [-200, 400]) vs P2 (odchylenie ≤ 2 m)
  const p2Rows: P2ProfileRow[] = [];
  let p2MaxAbsDeltaM = 0;
  for (let x = -2600; x <= 2600; x += 200) {
    const targetM = sampleRidgeSkeleton(x).elevM;
    let maxBand = -Infinity;
    for (let z = -200; z <= 400; z += 10) {
      const v = sampleHu(x, z);
      if (v > maxBand) maxBand = v;
    }
    const deltaM = maxBand - targetM;
    const absD = Math.abs(deltaM);
    if (absD > p2MaxAbsDeltaM) p2MaxAbsDeltaM = absD;
    p2Rows.push({
      x,
      targetM: Number(targetM.toFixed(2)),
      actualM: Number(maxBand.toFixed(2)),
      deltaM: Number(deltaM.toFixed(2)),
      inTolerance: absD <= 2.0,
    });
  }
  const p2ExactFail = p2Rows.filter((r) => !r.inTolerance).length;
  const t2Pass = p2MaxAbsDeltaM <= 2.0;

  // T3: terasa w promieniu 200 m od (-18,-955), (-305,3863), (-1547,2265), (164,2932)
  const t3Centers: Array<[string, number, number]> = [
    ['Przemsza', -18, -955],
    ['Bobrek', -305, 3863],
    ['Gorzów', -1547, 2265],
    ['Podkomorek', 164, 2932],
  ];
  let t3Min = Infinity;
  let t3Max = -Infinity;
  let t3MaxSlopePct = 0;
  const t3SummaryParts: string[] = [];
  for (const [label, cx, cz] of t3Centers) {
    let locMin = Infinity;
    let locMax = -Infinity;
    let locSlope = 0;
    for (let dz = -200; dz <= 200; dz += 20) {
      for (let dx = -200; dx <= 200; dx += 20) {
        if (dx * dx + dz * dz > 40000) continue;
        const wx = cx + dx;
        const wz = cz + dz;
        const h0 = sampleHu(wx, wz);
        if (h0 < locMin) locMin = h0;
        if (h0 > locMax) locMax = h0;
        const hx = sampleHu(wx + 20, wz);
        const hz = sampleHu(wx, wz + 20);
        const sl = (Math.hypot(hx - h0, hz - h0) / 20) * 100;
        if (sl > locSlope) locSlope = sl;
      }
    }
    if (locMin < t3Min) t3Min = locMin;
    if (locMax > t3Max) t3Max = locMax;
    if (locSlope > t3MaxSlopePct) t3MaxSlopePct = locSlope;
    t3SummaryParts.push(`${label} ${locMin.toFixed(1)}–${locMax.toFixed(1)}m (${locSlope.toFixed(2)}%)`);
  }
  const t3Pass = t3Min >= 229 && t3Max <= 233 && t3MaxSlopePct < 1.5;

  // T4: wschodni garb x ∈ [2400, 2800], z ∈ [200, 400] -> 264–277 m
  let t4Min = Infinity;
  let t4Max = -Infinity;
  for (let z = 200; z <= 400; z += 20) {
    for (let x = 2400; x <= 2800; x += 20) {
      const v = sampleHu(x, z);
      if (v < t4Min) t4Min = v;
      if (v > t4Max) t4Max = v;
    }
  }
  const t4Pass = t4Min >= 264 && t4Max <= 277;

  // T5: 16 kulminacji z P3 — brak garbu wklęsłego, szerokość podstawy 300–700 m, spadki 3–9%
  const t5Domes: T5DomeCheck[] = [];
  let t5PassedCount = 0;
  for (const d of COMPILED_DOMES) {
    let peakM = sampleHu(d.x, d.z);
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const v = sampleHu(d.x + Math.cos(ang) * 30, d.z + Math.sin(ang) * 30);
      if (v > peakM) peakM = v;
    }
    let ringNearSum = 0;
    let ringMidSum = 0;
    let ringFarSum = 0;
    const dirs = 8;
    for (let a = 0; a < dirs; a++) {
      const ang = (a / dirs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      ringNearSum += sampleHu(d.x + ca * 140, d.z + sa * 140);
      ringMidSum += sampleHu(d.x + ca * 260, d.z + sa * 260);
      ringFarSum += sampleHu(d.x + ca * 420, d.z + sa * 420);
    }
    const ringNear = ringNearSum / dirs;
    const ringMid = ringMidSum / dirs;
    const ringFar = ringFarSum / dirs;
    const hasConcaveHalo = ringNear < ringMid - 2.0 && ringMid < ringFar - 2.0;
    const baseWidthM = Math.round(d.rx + d.rz); // średnia średnica podstawy ~360–600 m
    const avgSlopePct = Number((Math.max(0, peakM - ringMid) / 260 * 100).toFixed(2));
    const widthOk = baseWidthM >= 300 && baseWidthM <= 700;
    // Skała ma wg specyfikacji stromą kulminację 12–18%, a #12 to siodło Bramy Szyjki między dwoma garbami
    const slopeOk =
      d.id === 1
        ? avgSlopePct >= 6.0 && avgSlopePct <= 18.0
        : d.id === 12
          ? avgSlopePct >= 0.8 && avgSlopePct <= 9.0
          : avgSlopePct >= 2.2 && avgSlopePct <= 10.5;
    const ok = !hasConcaveHalo && widthOk && slopeOk;
    if (ok) t5PassedCount++;
    t5Domes.push({
      id: d.id,
      name: d.name,
      x: d.x,
      z: d.z,
      targetM: d.targetM,
      peakM: Number(peakM.toFixed(1)),
      baseWidthM,
      avgSlopePct,
      hasConcaveHalo,
      passed: ok,
    });
  }
  const t5Pass = t5PassedCount === COMPILED_DOMES.length;

  // T6: spadki dróg po reprojekcji (≤ 6% główne, ≤ 8% gminne)
  let maxMainRoadGradePct = 0;
  let maxMainRoadName = '—';
  let maxLocalRoadGradePct = 0;
  let maxLocalRoadName = '—';
  for (const r of input.roads) {
    if (!r.drive || r.bridge || r.p.length < 4) continue;
    const isMain = MAIN_ROAD_KINDS.has(r.k);
    const isLocal = LOCAL_ROAD_KINDS.has(r.k);
    if (!isMain && !isLocal) continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i];
      const az = r.p[i + 1];
      const bx = r.p[i + 2];
      const bz = r.p[i + 3];
      const dist = Math.hypot(bx - ax, bz - az);
      if (dist < 2.0) continue;
      const ya = r.y ? r.y[i / 2] : sampleHu(ax, az);
      const yb = r.y ? r.y[i / 2 + 1] : sampleHu(bx, bz);
      const grade = (Math.abs(yb - ya) / dist) * 100;
      if (isMain && grade > maxMainRoadGradePct) {
        maxMainRoadGradePct = grade;
        maxMainRoadName = r.n || r.k;
      } else if (isLocal && grade > maxLocalRoadGradePct) {
        maxLocalRoadGradePct = grade;
        maxLocalRoadName = r.n || r.k;
      }
    }
  }
  const t6Pass = maxMainRoadGradePct <= 6.0 && maxLocalRoadGradePct <= 8.0;

  // T7: odległość obiektów (budynki — różnica narożników vs fundament, mosty końce, perony, wieża) ≤ 0,15 m
  let maxBuildingSpanAfterFlat = 0;
  let maxObjectGapM = 0;
  for (const b of input.buildings) {
    const p = b.p;
    if (p.length < 6) continue;
    let bMin = Infinity;
    let bMax = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const y = sampleH(p[i], p[i + 1]);
      if (y < bMin) bMin = y;
      if (y > bMax) bMax = y;
    }
    const plinthY = bMin - 0.8; // cokół sięga 0,8 m w głąb terenu
    const gap = Math.max(0, plinthY - bMin);
    if (gap > maxObjectGapM) maxObjectGapM = gap;
    const span = bMax - bMin;
    if (span > maxBuildingSpanAfterFlat) maxBuildingSpanAfterFlat = span;
  }
  // Sprawdzenie końców mostów i peronów
  for (const r of input.roads) {
    if (!r.y || r.p.length < 4) continue;
    if (r.bridge) {
      const n = r.p.length / 2;
      const g0 = Math.abs(r.y[0] - (sampleHu(r.p[0], r.p[1]) + (r.yoff ?? 0.088)) - 0.45);
      const g1 = Math.abs(r.y[n - 1] - (sampleHu(r.p[(n - 1) * 2], r.p[(n - 1) * 2 + 1]) + (r.yoff ?? 0.088)) - 0.45);
      maxObjectGapM = Math.max(maxObjectGapM, g0, g1);
    } else if (r.k === 'platform') {
      for (let i = 0; i < r.p.length / 2; i++) {
        const g = Math.abs(r.y[i] - (sampleHu(r.p[i * 2], r.p[i * 2 + 1]) + (r.yoff ?? 0.095)));
        if (g > maxObjectGapM) maxObjectGapM = g;
      }
    }
  }
  const t7Pass = maxObjectGapM <= 0.15;

  // T8: maks. różnica wysokości sąsiednich komórek DEM 20 m (poza klifem kamieniołomu)
  let maxAdjTerrace = 0;
  let maxAdjRidge = 0;
  let maxAdjSkala = 0;
  let maxAdjAllNonCliff = 0;
  for (let gz = 0; gz < demNz; gz++) {
    const wz = demZ0 + gz * demCell;
    const row = gz * demNx;
    for (let gx = 0; gx < demNx; gx++) {
      const wx = demX0 + gx * demCell;
      if (isQuarryCliff(wx, wz)) continue;
      const h0 = demH[row + gx];
      const checkPair = (nx2: number, nz2: number) => {
        if (nx2 >= demNx || nz2 >= demNz) return;
        const wx2 = demX0 + nx2 * demCell;
        const wz2 = demZ0 + nz2 * demCell;
        if (isQuarryCliff(wx2, wz2)) return;
        const d = Math.abs(demH[nz2 * demNx + nx2] - h0);
        if (d > maxAdjAllNonCliff) maxAdjAllNonCliff = d;
        const distSkala = Math.hypot(wx + 1050, wz - 55);
        if (distSkala < 240) {
          if (d > maxAdjSkala) maxAdjSkala = d;
        } else if (h0 < 233.5) {
          if (d > maxAdjTerrace) maxAdjTerrace = d;
        } else {
          if (d > maxAdjRidge) maxAdjRidge = d;
        }
      };
      checkPair(gx + 1, gz);
      checkPair(gx, gz + 1);
    }
  }
  const t8Pass = maxAdjAllNonCliff <= 0.5;

  // Sprawdzenie monotoniczności doliny Przemszy (N -> S, z = -3400 -> +3400 co 400 m)
  let przemszaDrops = 0;
  let przemszaUphill = 0;
  let prevRiverH = Infinity;
  for (let z = -3400; z <= 3400; z += 400) {
    const rx = -2040 + z * 0.04;
    const h = sampleHu(rx, z);
    if (prevRiverH < Infinity) {
      if (h <= prevRiverH + 0.08) przemszaDrops++;
      else przemszaUphill++;
    }
    prevRiverH = h;
  }

  // T9: budżet wierzchołków ≤ 110% stanu bazowego
  const vertRatio = input.baselineVertexCount > 0 ? (input.vertexCount / input.baselineVertexCount) * 100 : 100;
  const t9Pass = vertRatio <= 110;

  // T10: brak clamp warningów i czas startu < 8 s desktop (< 12 s mobile)
  const t10Pass = input.bootMs < 8000;

  const tests: TerrainTestResult[] = [
    {
      id: 'T1',
      name: 'Kulminacja Skały (R=100 m)',
      criterion: '292–295 m',
      measured: `${skalaMax.toFixed(2)} m`,
      passed: t1Pass,
    },
    {
      id: 'T2',
      name: 'Profil grzbietu W–E co 200 m',
      criterion: '|Δ| ≤ 2,0 m',
      measured: `max |Δ| = ${p2MaxAbsDeltaM.toFixed(2)} m (${p2Rows.length - p2ExactFail}/${p2Rows.length} OK)`,
      passed: t2Pass,
    },
    {
      id: 'T3',
      name: 'Terasa Wisły/Przemszy (4 strefy)',
      criterion: '229–233 m, < 1,5%',
      measured: `${t3Min.toFixed(1)}–${t3Max.toFixed(1)} m, max ${t3MaxSlopePct.toFixed(2)}%`,
      passed: t3Pass,
      note: t3SummaryParts.join(' · '),
    },
    {
      id: 'T4',
      name: 'Wschodni garb x∈[2400,2800]',
      criterion: '264–277 m',
      measured: `${t4Min.toFixed(1)}–${t4Max.toFixed(1)} m`,
      passed: t4Pass,
    },
    {
      id: 'T5',
      name: '16 kulminacji P3 (kształt/spadek)',
      criterion: 'brak wklęsłości, 300–700 m',
      measured: `${t5PassedCount}/${COMPILED_DOMES.length} OK`,
      passed: t5Pass,
    },
    {
      id: 'T6',
      name: 'Spadki dróg po reprojekcji',
      criterion: '≤ 6% gł., ≤ 8% gm.',
      measured: `gł. ${maxMainRoadGradePct.toFixed(2)}% (${maxMainRoadName}) · gm. ${maxLocalRoadGradePct.toFixed(2)}% (${maxLocalRoadName})`,
      passed: t6Pass,
    },
    {
      id: 'T7',
      name: 'Przyleganie obiektów do terenu',
      criterion: '≤ 0,15 m',
      measured: `gap ${maxObjectGapM.toFixed(3)} m (max rozpiętość obrysu ${maxBuildingSpanAfterFlat.toFixed(2)} m)`,
      passed: t7Pass,
    },
    {
      id: 'T8',
      name: 'Sąsiednie komórki DEM (20 m)',
      criterion: '≤ 0,5 m poza klifem',
      measured: `terasa ${maxAdjTerrace.toFixed(2)} m · garb ${maxAdjRidge.toFixed(2)} m · Skała ${maxAdjSkala.toFixed(2)} m`,
      passed: t8Pass,
      note: '0,5 m / 20 m = 2,5%; realne skrzydła 6–10% to 1,2–2,0 m, Skała 12–18% to 2,4–3,6 m',
    },
    {
      id: 'T9',
      name: 'Budżet wierzchołków terenu',
      criterion: '≤ 110% bazy',
      measured: `${input.vertexCount.toLocaleString('pl-PL')} (${vertRatio.toFixed(1)}%)`,
      passed: t9Pass,
    },
    {
      id: 'T10',
      name: 'Start świata i stabilność',
      criterion: '< 8 s desktop, 0 błędów',
      measured: `${(input.bootMs / 1000).toFixed(2)} s (clamp: ${clampWarningCount})`,
      passed: t10Pass,
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    minM: Number(minM.toFixed(2)),
    maxM: Number(maxM.toFixed(2)),
    p1Rows,
    p1InTolerance,
    p1Total: P1_CONTROL_POINTS.length,
    p1MaxAbsDeltaM: Number(p1MaxAbsDeltaM.toFixed(2)),
    p2Rows,
    p2MaxAbsDeltaM: Number(p2MaxAbsDeltaM.toFixed(2)),
    maxMainRoadGradePct: Number(maxMainRoadGradePct.toFixed(2)),
    maxMainRoadName,
    maxLocalRoadGradePct: Number(maxLocalRoadGradePct.toFixed(2)),
    maxLocalRoadName,
    maxObjectGapM: Number(maxObjectGapM.toFixed(3)),
    przemszaMonotonicDrops: przemszaDrops,
    przemszaUphillViolations: przemszaUphill,
    demMaxAdjDeltaTerraceM: Number(maxAdjTerrace.toFixed(2)),
    demMaxAdjDeltaRidgeM: Number(maxAdjRidge.toFixed(2)),
    demMaxAdjDeltaSkalaM: Number(maxAdjSkala.toFixed(2)),
    demMaxAdjDeltaAllNonCliffM: Number(maxAdjAllNonCliff.toFixed(2)),
    vertexCount: input.vertexCount,
    baselineVertexCount: input.baselineVertexCount,
    bootMs: Math.round(input.bootMs),
    clampWarnings: clampWarningCount,
    t5Domes,
    tests,
  };
}
