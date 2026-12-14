import type { WantedCrimeType, WantedHudState, WantedStar } from './chelmekTypes';

export interface CrimeRule {
  heat: number;
  cooldownSec: number;
  minLevel: WantedStar;
  label: string;
}

export const WANTED_CONFIG = {
  maxLevel: 5 as WantedStar,
  maxHeat: 500,
  // Heat thresholds for stars 1..5
  starThresholds: [0, 25, 100, 195, 300, 415] as const,
  // Seconds without crime/contact needed to lose 1 star when evading outside police sight
  decayDurationByStar: [0, 14, 19, 25, 33, 42] as const,
  // Decay rate multipliers
  evadeOutOfSightMultiplier: 2.1,
  activeSightDecayMultiplier: 0.12,
  nearChaseFreezeDistM: 42,
  // Grace time after last crime before evasion decay starts
  postCrimeHoldSec: 3.5,
  // Temporal escalation window: committing multiple crimes within this window adds combo heat
  comboWindowSec: 12,
  comboHeatStep: 0.22,
  maxComboMultiplier: 1.85,
  // Debug logging toggle (off by default to keep runtime clean)
  debugLog: false,
  crimes: {
    hit_pedestrian: {
      heat: 34,
      cooldownSec: 1.8,
      minLevel: 1,
      label: 'Potrącenie / postrzelenie pieszego',
    },
    kill_pedestrian: {
      heat: 62,
      cooldownSec: 1.5,
      minLevel: 2,
      label: 'Ciężkie pobicie / eliminacja pieszego',
    },
    discharge_weapon: {
      heat: 26,
      cooldownSec: 3.5,
      minLevel: 1,
      label: 'Strzały w miejscu publicznym',
    },
    steal_vehicle: {
      heat: 42,
      cooldownSec: 4.0,
      minLevel: 1,
      label: 'Kradzież pojazdu',
    },
    ram_vehicle: {
      heat: 30,
      cooldownSec: 2.5,
      minLevel: 1,
      label: 'Celowe taranowanie pojazdu',
    },
    damage_vehicle: {
      heat: 28,
      cooldownSec: 2.2,
      minLevel: 1,
      label: 'Ostrzał pojazdu cywilnego',
    },
    wreck_vehicle: {
      heat: 75,
      cooldownSec: 3.0,
      minLevel: 2,
      label: 'Zniszczenie pojazdu',
    },
    damage_property: {
      heat: 25,
      cooldownSec: 2.8,
      minLevel: 1,
      label: 'Dewastacja ogrodzenia / mienia',
    },
    explosion: {
      heat: 95,
      cooldownSec: 2.4,
      minLevel: 2,
      label: 'Eksplozja w przestrzeni publicznej',
    },
    attack_police: {
      heat: 82,
      cooldownSec: 1.6,
      minLevel: 2,
      label: 'Atak na patrol Policji',
    },
    destroy_police_unit: {
      heat: 120,
      cooldownSec: 2.5,
      minLevel: 3,
      label: 'Zniszczenie radiowozu / jednostki',
    },
    evade_police: {
      heat: 18,
      cooldownSec: 8.0,
      minLevel: 1,
      label: 'Ucieczka przed kontrolą drogową',
    },
  } satisfies Record<WantedCrimeType, CrimeRule>,
};

export interface WantedAwarenessInput {
  anyPoliceAware: boolean;
  anyPoliceInChaseRadius: boolean;
  nearestPoliceDist: number;
  activePoliceCount: number;
}

export interface WantedSystemCallbacks {
  onLevelChange?: (newLevel: WantedStar, prevLevel: WantedStar, reason: string) => void;
}

function heatForStar(star: WantedStar): number {
  if (star <= 0) return 0;
  if (star >= 5) return WANTED_CONFIG.starThresholds[5] + 25;
  return WANTED_CONFIG.starThresholds[star] + 8;
}

function levelFromHeat(heat: number): WantedStar {
  const th = WANTED_CONFIG.starThresholds;
  for (let s = 5; s >= 1; s--) {
    if (heat >= th[s]) return s as WantedStar;
  }
  return 0;
}

export class WantedSystem {
  private level: WantedStar = 0;
  private heat = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private postCrimeHold = 0;
  private decayTimer = 0;
  private evading = false;
  private policeAware = false;
  private activePoliceCount = 0;
  private lastCrime = '';
  private bustedCount = 0;
  private debug = WANTED_CONFIG.debugLog;
  private elapsed = 0;
  private lastTriggerAt = new Map<WantedCrimeType, number>();
  private callbacks: WantedSystemCallbacks;

  constructor(callbacks: WantedSystemCallbacks = {}) {
    this.callbacks = callbacks;
  }

  getWantedLevel(): WantedStar {
    return this.level;
  }

  getHeat(): number {
    return this.heat;
  }

  setDebug(enabled: boolean): void {
    this.debug = enabled;
  }

  recordBust(): void {
    this.bustedCount += 1;
    this.clearWantedLevel('Zatrzymanie przez Policję');
  }

  setWantedLevel(targetLevel: number, reason = 'Ręczna zmiana'): void {
    const clamped = Math.max(0, Math.min(WANTED_CONFIG.maxLevel, Math.round(targetLevel))) as WantedStar;
    const prev = this.level;
    this.level = clamped;
    this.heat = heatForStar(clamped);
    this.decayTimer = 0;
    this.postCrimeHold = clamped > 0 ? WANTED_CONFIG.postCrimeHoldSec : 0;
    this.evading = false;
    if (clamped === 0) {
      this.comboCount = 0;
      this.comboTimer = 0;
      this.lastCrime = '';
      this.lastTriggerAt.clear();
    } else if (reason) {
      this.lastCrime = reason;
    }
    if (this.debug) {
      console.log(`[WantedSystem] setWantedLevel ${prev} -> ${clamped} (${reason})`);
    }
    if (prev !== clamped) {
      this.callbacks.onLevelChange?.(clamped, prev, reason);
    }
  }

  addWantedLevel(deltaStars: number, reason = 'Eskalacja'): WantedStar {
    this.setWantedLevel(this.level + deltaStars, reason);
    return this.level;
  }

  clearWantedLevel(reason = 'Ucieczka udana'): void {
    this.setWantedLevel(0, reason);
  }

  coolHeat(amount: number, reason = 'Pościg wyciszony'): void {
    if (this.level <= 0 || amount <= 0) return;
    const prev = this.level;
    this.heat = Math.max(0, this.heat - amount);
    this.postCrimeHold = Math.max(0, this.postCrimeHold - amount * 0.12);
    const next = levelFromHeat(this.heat);
    if (next < prev) {
      this.level = next;
      this.decayTimer = 0;
      if (next === 0) {
        this.comboCount = 0;
        this.comboTimer = 0;
        this.lastCrime = '';
      }
      this.callbacks.onLevelChange?.(next, prev, reason);
    }
  }

  reportCrime(type: WantedCrimeType, worldX?: number, worldZ?: number, customLabel?: string): boolean {
    const rule = WANTED_CONFIG.crimes[type];
    if (!rule) return false;

    const lastTime = this.lastTriggerAt.get(type);
    if (lastTime !== undefined && this.elapsed - lastTime < rule.cooldownSec) {
      return false;
    }
    this.lastTriggerAt.set(type, this.elapsed);

    if (this.comboTimer > 0) {
      this.comboCount = Math.min(6, this.comboCount + 1);
    } else {
      this.comboCount = 1;
    }
    this.comboTimer = WANTED_CONFIG.comboWindowSec;

    const comboMult = Math.min(
      WANTED_CONFIG.maxComboMultiplier,
      1 + Math.max(0, this.comboCount - 1) * WANTED_CONFIG.comboHeatStep,
    );
    const prevLevel = this.level;
    const addedHeat = rule.heat * comboMult;
    this.heat = Math.min(WANTED_CONFIG.maxHeat, this.heat + addedHeat);

    const minFloor = heatForStar(rule.minLevel);
    if (this.heat < minFloor) {
      this.heat = minFloor;
    }

    const nextLevel = levelFromHeat(this.heat);
    this.level = nextLevel;
    this.postCrimeHold = WANTED_CONFIG.postCrimeHoldSec;
    this.decayTimer = 0;
    this.evading = false;
    this.lastCrime = customLabel || rule.label;

    if (this.debug) {
      console.log(
        `[WantedSystem] crime=${type} (+${addedHeat.toFixed(1)} heat, combo x${comboMult.toFixed(2)}) at (${worldX?.toFixed(1) ?? '-'}, ${worldZ?.toFixed(1) ?? '-'}) -> ${nextLevel}★`,
      );
    }

    if (nextLevel !== prevLevel) {
      this.callbacks.onLevelChange?.(nextLevel, prevLevel, this.lastCrime);
    }
    return true;
  }

  step(dt: number, awareness: WantedAwarenessInput): void {
    this.elapsed += dt;
    this.policeAware = awareness.anyPoliceAware;
    this.activePoliceCount = awareness.activePoliceCount;

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboCount = 0;
    }

    if (this.level <= 0) {
      this.heat = 0;
      this.decayTimer = 0;
      this.evading = false;
      this.postCrimeHold = 0;
      return;
    }

    if (this.postCrimeHold > 0) {
      this.postCrimeHold = Math.max(0, this.postCrimeHold - dt);
      this.evading = !awareness.anyPoliceAware && !awareness.anyPoliceInChaseRadius;
      return;
    }

    const closePursuit =
      awareness.anyPoliceAware && awareness.nearestPoliceDist < WANTED_CONFIG.nearChaseFreezeDistM;

    if (closePursuit) {
      // Police have visual lock right next to player: pause evasion decay
      this.evading = false;
      this.decayTimer = Math.max(0, this.decayTimer - dt * 0.5);
      return;
    }

    this.evading = !awareness.anyPoliceAware;
    const rate = !awareness.anyPoliceAware && !awareness.anyPoliceInChaseRadius
      ? WANTED_CONFIG.evadeOutOfSightMultiplier
      : awareness.anyPoliceAware
        ? WANTED_CONFIG.activeSightDecayMultiplier
        : 1.0;

    this.decayTimer += dt * rate;
    const needed = WANTED_CONFIG.decayDurationByStar[this.level] || 18;
    if (this.decayTimer >= needed) {
      this.decayTimer = 0;
      const prev = this.level;
      const next = (prev - 1) as WantedStar;
      this.level = next;
      this.heat = next === 0 ? 0 : WANTED_CONFIG.starThresholds[next] + 15;
      if (next === 0) {
        this.lastCrime = '';
        this.evading = false;
      }
      if (this.debug) {
        console.log(`[WantedSystem] decay ${prev} -> ${next}`);
      }
      this.callbacks.onLevelChange?.(next, prev, next === 0 ? 'Zgubiono pościg' : 'Poziom poszukiwań spadł');
    }
  }

  getHudState(): WantedHudState {
    const needed = WANTED_CONFIG.decayDurationByStar[this.level] || 18;
    return {
      level: this.level,
      heat: Math.round(this.heat),
      evading: this.level > 0 && this.evading,
      policeAware: this.level > 0 && this.policeAware,
      cooldownProgress: this.level > 0 ? Math.max(0, Math.min(1, this.decayTimer / needed)) : 0,
      policeCount: this.activePoliceCount,
      lastCrime: this.lastCrime,
      bustedCount: this.bustedCount,
    };
  }
}
