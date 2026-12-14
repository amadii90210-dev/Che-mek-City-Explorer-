export type CharacterId = 'neo' | 'wonderwoman' | 'ironman';

export type CharacterAbilityPhase = 'ready' | 'active' | 'landing' | 'cooldown';

export interface CharacterStatBar {
  label: string;
  value: number; // 1..5
  max: 5;
}

export interface CharacterSpec {
  id: CharacterId;
  indexLabel: string;
  name: string;
  role: string;
  shortRole: string;
  tagline: string;
  profileText: string;
  signatureText: string;
  accentHex: string;
  goldHex: string;
  stats: [CharacterStatBar, CharacterStatBar, CharacterStatBar];
  maxHp: number;
  walkMult: number;
  sprintMult: number;
  spreadMult: number;
  reloadMult: number;
  passiveArmorMult: number;
  abilityName: string;
  abilityTag: string;
  abilityDescription: string;
  abilityDurationSec: number;
  abilityCooldownSec: number;
  abilityCanToggleOff: boolean;
  isMech: boolean;
  modelPath: string;
  previewFullDist: number;
  previewFullY: number;
  previewCloseDist: number;
  previewCloseY: number;
}

export const DEFAULT_CHARACTER_ID: CharacterId = 'neo';

export const CHARACTER_SPECS: Record<CharacterId, CharacterSpec> = {
  neo: {
    id: 'neo',
    indexLabel: '01',
    name: 'Neo (Matrix)',
    role: 'Wybraniec · Super Skok i Lot nad miastem',
    shortRole: 'Matrix',
    tagline:
      'Wybraniec z Matrixa: kinowy Super Skok z falą uderzeniową i spowolnieniem czasu oraz swobodny lot 3D nad całym miastem.',
    profileText:
      'Potężne odbicie ze Spacją wzbija Neo wysoko ponad dachy, a ponowne naciśnięcie Spacji lub Q w powietrzu uruchamia pełny lot 3D nad Chełmkiem.',
    signatureText:
      'Czarny długi płaszcz, okulary przeciwsłoneczne i szkielet z dynamiczną animacją płaszcza podczas skoku i lotu (Neo.glb).',
    accentHex: '#22c55e',
    goldHex: '#4ade80',
    stats: [
      { label: 'Lot 3D', value: 5, max: 5 },
      { label: 'Super Skok', value: 5, max: 5 },
      { label: 'Precyzja', value: 5, max: 5 },
    ],
    maxHp: 165,
    walkMult: 1.08,
    sprintMult: 1.35,
    spreadMult: 0.72,
    reloadMult: 0.82,
    passiveArmorMult: 0.78,
    abilityName: 'Lot nad miastem',
    abilityTag: 'Super Skok + Swobodny Lot 3D',
    abilityDescription:
      'Super Skok (Spacja) z falą uderzeniową i bullet-time u szczytu oraz pełny lot nad miastem (Q lub Spacja w powietrzu, Shift dopalacz).',
    abilityDurationSec: 0,
    abilityCooldownSec: 0.6,
    abilityCanToggleOff: true,
    isMech: false,
    modelPath: 'assets/models/Neo.glb',
    previewFullDist: 3.35,
    previewFullY: 0.90,
    previewCloseDist: 1.18,
    previewCloseY: 1.50,
  },
  wonderwoman: {
    id: 'wonderwoman',
    indexLabel: '02',
    name: 'Wonder Woman',
    role: 'Wojowniczka Amazonek · Super Sprint i Skok',
    shortRole: 'Amazonka',
    tagline:
      'Legendarna bohaterka o nadludzkiej szybkości i sile: błyskawiczny super-sprint ze smugą prędkości oraz potężne, dalekie skoki z falą uderzeniową.',
    profileText:
      'Super szybki sprint (Shift) zostawiający smugi pyłu i iskier oraz wysokie, dalekie skoki z możliwością podwójnego odbicia w powietrzu (Spacja).',
    signatureText:
      'Zbrojny strój Amazonek z mieczem i tarczą, pełnym szkieletem oraz animacjami biegu, skoku i lądowania (Wonder_Woman.glb).',
    accentHex: '#f59e0b',
    goldHex: '#ef4444',
    stats: [
      { label: 'Super Sprint', value: 5, max: 5 },
      { label: 'Super Skoki', value: 5, max: 5 },
      { label: 'Wytrzymałość', value: 5, max: 5 },
    ],
    maxHp: 175,
    walkMult: 1.14,
    sprintMult: 2.35,
    spreadMult: 0.68,
    reloadMult: 0.80,
    passiveArmorMult: 0.72,
    abilityName: 'Boska Aura',
    abilityTag: 'Tarcza Amazonek + Odnawianie Energii',
    abilityDescription:
      'Aktywuje tarczę Amazonek, natychmiast regeneruje energię sprintu i wzmacnia prędkość oraz skok przez 8 s.',
    abilityDurationSec: 8.0,
    abilityCooldownSec: 12.0,
    abilityCanToggleOff: false,
    isMech: false,
    modelPath: 'assets/models/Wonder_Woman.glb',
    previewFullDist: 3.45,
    previewFullY: 0.90,
    previewCloseDist: 1.24,
    previewCloseY: 1.48,
  },
  ironman: {
    id: 'ironman',
    indexLabel: '03',
    name: 'Iron Man',
    role: 'Geniusz w pancerzu · Repulsory i Lot',
    shortRole: 'Iron Man',
    tagline:
      'Zaawansowany pancerz Mark VII z systemem ponaddźwiękowego lotu, repulsorami w dłoniach i unibeamem z reaktora łukowego.',
    profileText:
      'Zapewnia pełną swobodę lotu we wszystkich kierunkach, potężne działo energetyczne oraz szybkostrzelne repulsory.',
    signatureText:
      'Złoto-czerwony pancerz z reaktorem łukowym w klatce piersiowej i projektorami repulsorów w dłoniach.',
    accentHex: '#f59e0b',
    goldHex: '#ef4444',
    stats: [
      { label: 'Wytrzymałość', value: 5, max: 5 },
      { label: 'Mobilność w locie', value: 5, max: 5 },
      { label: 'Siła ognia', value: 5, max: 5 },
    ],
    maxHp: 180,
    walkMult: 0.95,
    sprintMult: 1.0,
    spreadMult: 0.85,
    reloadMult: 0.85,
    passiveArmorMult: 0.70,
    abilityName: 'Lot i Unibeam',
    abilityTag: 'Tryb lotu + działo piersiowe',
    abilityDescription:
      'Aktywuje pełny lot we wszystkich kierunkach (Spacja / Ctrl, dopalacz Shift), repulsory dłoni (LPM) oraz potężny promień Unibeam z reaktora (PPM / F).',
    abilityDurationSec: 0,
    abilityCooldownSec: 0.8,
    abilityCanToggleOff: true,
    isMech: true,
    modelPath: 'assets/models/iron-man/iron-man.fbx',
    previewFullDist: 3.55,
    previewFullY: 0.96,
    previewCloseDist: 1.42,
    previewCloseY: 1.52,
  },
};

export const CHARACTER_LIST: readonly CharacterSpec[] = [
  CHARACTER_SPECS.neo,
  CHARACTER_SPECS.wonderwoman,
  CHARACTER_SPECS.ironman,
];

export function isValidCharacterId(v: unknown): v is CharacterId {
  return v === 'neo' || v === 'wonderwoman' || v === 'ironman';
}

export function normalizeCharacterId(v: unknown): CharacterId {
  return isValidCharacterId(v) ? v : DEFAULT_CHARACTER_ID;
}
