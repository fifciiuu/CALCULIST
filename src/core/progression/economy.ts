import { HEROES_BY_ID } from '../../data/heroes.ts';
import {
  BLOOD_TITHE_EXTRA_RG_BONUS,
  EDICTS_BY_ID,
  EDICT_BASE_RG_BONUS,
} from '../../data/edicts.ts';
import {
  R30_REGULAR_EQUIVALENT,
  computeWaveCurveStats,
  getDisplayEndlessCycle,
  getEndlessCycle,
  getEnemyRankForWave,
  getSubRound,
  type EnemyRank,
  type ScaledEnemyStats,
} from '../../data/enemies/scaling_curves.ts';
import { getRelicForMilestone, type RelicDefinition } from '../../data/relics.ts';
import {
  RUN_OUTCOMES,
  type HeroId,
  type RelicId,
  type RunOutcome,
} from '../combat/combat_types.ts';
import type { DifficultyId, EdictId, RealmId } from '../types.ts';

export { RUN_OUTCOMES, getDisplayEndlessCycle, type RunOutcome };

export const DIFFICULTY_RG_MULTIPLIERS: Readonly<Record<DifficultyId, number>> = {
  EASY: 0.75,
  MEDIUM: 1.0,
  HARD: 1.3,
  NIGHTMARE: 2.0,
};

export interface NightmareUnlockProgress {
  readonly clearedHardOverworld: boolean;
  readonly clearedHardNethercore: boolean;
}

export function isNightmareUnlocked(
  realm: RealmId,
  progress: NightmareUnlockProgress,
): boolean {
  return realm === 'OVERWORLD'
    ? progress.clearedHardOverworld === true
    : progress.clearedHardNethercore === true;
}

export const STAGE_BASE_RG: Readonly<Record<1 | 2 | 3, number>> = {
  1: 8,
  2: 12,
  3: 16,
};

export const MILESTONE_BONUS_RG: Readonly<Record<EnemyRank, number>> = {
  REGULAR: 0,
  TITAN: 40,
  CHAMPION: 80,
  PINNACLE: 150,
};

export const ENDLESS_DUPLICATE_RELIC_RG = 100;

export const ROUND_CLEAR_HEAL_RATIOS: Readonly<Record<EnemyRank, number>> = {
  REGULAR: 0.25,
  TITAN: 0.6,
  CHAMPION: 0.85,
  PINNACLE: 1.0,
};

export const ENDLESS_SAWTOOTH_ANCHOR_RATIO = 0.7;
export const ENDLESS_CYCLE_HP_MULT = 1.35;
export const ENDLESS_CYCLE_ATK_MULT = 1.22;
export const ENDLESS_CYCLE_SPD_MULT = 1.08;

export interface RunicGoldPayoutBreakdown {
  readonly baseWaveRg: number;
  readonly milestoneBonusRg: number;
  readonly difficultyMult: number;
  readonly edictMult: number;
  readonly totalRg: number;
}

export function getStageBaseRg(wave: number): number {
  const sub = getSubRound(wave);
  if (sub <= 10) return STAGE_BASE_RG[1];
  if (sub <= 20) return STAGE_BASE_RG[2];
  return STAGE_BASE_RG[3];
}

export function computeEdictRgMultiplier(edictIds: readonly EdictId[]): number {
  const uniqueEdicts = new Set(edictIds);
  const hasBloodTithe = uniqueEdicts.has('blood_tithe');
  return (
    1 +
    EDICT_BASE_RG_BONUS * uniqueEdicts.size +
    (hasBloodTithe ? BLOOD_TITHE_EXTRA_RG_BONUS : 0)
  );
}

export function computeWaveRunicGoldPayout(input: {
  readonly wave: number;
  readonly difficulty: DifficultyId;
  readonly edictIds: readonly EdictId[];
  readonly rankOverride?: EnemyRank | undefined;
}): RunicGoldPayoutBreakdown {
  const rank = input.rankOverride ?? getEnemyRankForWave(input.wave);
  const baseWaveRg = getStageBaseRg(input.wave);
  const milestoneBonusRg = MILESTONE_BONUS_RG[rank];
  const difficultyMult = DIFFICULTY_RG_MULTIPLIERS[input.difficulty];
  const edictMult = computeEdictRgMultiplier(input.edictIds);
  const totalRg = Math.round((baseWaveRg + milestoneBonusRg) * difficultyMult * edictMult);

  return {
    baseWaveRg,
    milestoneBonusRg,
    difficultyMult,
    edictMult,
    totalRg,
  };
}

export function computeWaveBaseGoldPayout(
  round: number,
  lastPaidRound: number,
  difficulty: DifficultyId = 'MEDIUM',
  bonusRelicRg = 0,
  rankOverride?: EnemyRank,
): number {
  if (!Number.isFinite(round)) return 0;
  const safeRound = Math.floor(round);
  const safeLastPaid = Number.isFinite(lastPaidRound) ? Math.max(0, Math.floor(lastPaidRound)) : 0;
  if (safeRound <= 0 || safeRound <= safeLastPaid) return 0;
  const rank = rankOverride ?? getEnemyRankForWave(safeRound);
  const rawBase = getStageBaseRg(safeRound) + MILESTONE_BONUS_RG[rank];
  const preBankMult = Math.min(1.0, DIFFICULTY_RG_MULTIPLIERS[difficulty]);
  const safeBonus = Number.isFinite(bonusRelicRg) ? Math.max(0, Math.floor(bonusRelicRg)) : 0;
  return Math.floor(rawBase * preBankMult) + safeBonus;
}

export type DebriefSealKind = 'DIFFICULTY' | 'EDICT';

export interface DebriefPayoutSealStep {
  readonly kind: DebriefSealKind;
  readonly id: DifficultyId | EdictId;
  readonly label: string;
  readonly multiplierValue: number;
  readonly additiveBonus: number;
  readonly cumulativeEdictMult: number;
  readonly cumulativeTotalMult: number;
  readonly runningTotalRg: number;
}

export interface DebriefPayoutBreakdown {
  readonly baseGold: number;
  readonly preBankedGold: number;
  readonly debriefDeltaRg: number;
  readonly difficulty: DifficultyId;
  readonly difficultyMult: number;
  readonly edictMult: number;
  readonly combinedMult: number;
  readonly steps: readonly DebriefPayoutSealStep[];
  readonly totalRg: number;
}

export function computeDebriefPayoutBreakdown(
  baseGold: number,
  difficulty: DifficultyId,
  activeEdicts: readonly EdictId[],
  preBankedGoldOverride?: number,
): DebriefPayoutBreakdown {
  const safeBase = Number.isFinite(baseGold) ? Math.max(0, Math.round(baseGold)) : 0;
  const difficultyMult = DIFFICULTY_RG_MULTIPLIERS[difficulty];
  const steps: DebriefPayoutSealStep[] = [
    {
      kind: 'DIFFICULTY',
      id: difficulty,
      label: difficulty,
      multiplierValue: difficultyMult,
      additiveBonus: 0,
      cumulativeEdictMult: 1,
      cumulativeTotalMult: difficultyMult,
      runningTotalRg: Math.round(safeBase * difficultyMult),
    },
  ];

  const seen = new Set<EdictId>();
  let edictTenths = 10;
  for (const edictId of activeEdicts) {
    if (seen.has(edictId)) continue;
    seen.add(edictId);
    const def = EDICTS_BY_ID[edictId];
    const additiveBonus = def.rgBonus + def.extraRgBonus;
    edictTenths += Math.round(additiveBonus * 10);
    const cumulativeEdictMult = edictTenths / 10;
    const cumulativeTotalMult = difficultyMult * cumulativeEdictMult;
    steps.push({
      kind: 'EDICT',
      id: edictId,
      label: def.name,
      multiplierValue: cumulativeEdictMult,
      additiveBonus,
      cumulativeEdictMult,
      cumulativeTotalMult,
      runningTotalRg: Math.round(safeBase * difficultyMult * cumulativeEdictMult),
    });
  }

  const edictMult = computeEdictRgMultiplier([...seen]);
  const combinedMult = difficultyMult * edictMult;
  const totalRg = Math.round(safeBase * difficultyMult * edictMult);
  const defaultPreBanked = Math.floor(safeBase * Math.min(1.0, difficultyMult));
  const preBankedGold =
    preBankedGoldOverride !== undefined && Number.isFinite(preBankedGoldOverride)
      ? Math.max(0, Math.floor(preBankedGoldOverride))
      : defaultPreBanked;
  const debriefDeltaRg = Math.max(0, totalRg - preBankedGold);

  return {
    baseGold: safeBase,
    preBankedGold,
    debriefDeltaRg,
    difficulty,
    difficultyMult,
    edictMult,
    combinedMult,
    steps,
    totalRg,
  };
}

export type ShopPurchaseStatus =
  | 'PURCHASED'
  | 'ALREADY_UNLOCKED'
  | 'NOT_A_SHOP_HYBRID'
  | 'INSUFFICIENT_GOLD';

export interface ShopPurchaseResult {
  readonly status: ShopPurchaseStatus;
  readonly heroId: HeroId;
  readonly costRg: number;
  readonly remainingGold: number;
  readonly unlockedHeroIds: readonly HeroId[];
}

export function purchaseHybridHero(input: {
  readonly heroId: HeroId;
  readonly currentGold: number;
  readonly unlockedHeroIds: readonly HeroId[];
}): ShopPurchaseResult {
  const heroDef = HEROES_BY_ID[input.heroId];
  const safeGold = Math.max(0, Math.floor(input.currentGold));

  if (heroDef.tier !== 'HYBRID' || heroDef.costRg <= 0) {
    return {
      status: 'NOT_A_SHOP_HYBRID',
      heroId: input.heroId,
      costRg: 0,
      remainingGold: safeGold,
      unlockedHeroIds: [...input.unlockedHeroIds],
    };
  }

  if (input.unlockedHeroIds.includes(input.heroId)) {
    return {
      status: 'ALREADY_UNLOCKED',
      heroId: input.heroId,
      costRg: heroDef.costRg,
      remainingGold: safeGold,
      unlockedHeroIds: [...input.unlockedHeroIds],
    };
  }

  if (safeGold < heroDef.costRg) {
    return {
      status: 'INSUFFICIENT_GOLD',
      heroId: input.heroId,
      costRg: heroDef.costRg,
      remainingGold: safeGold,
      unlockedHeroIds: [...input.unlockedHeroIds],
    };
  }

  return {
    status: 'PURCHASED',
    heroId: input.heroId,
    costRg: heroDef.costRg,
    remainingGold: safeGold - heroDef.costRg,
    unlockedHeroIds: [...input.unlockedHeroIds, input.heroId],
  };
}

export interface MilestoneRelicDropResolution {
  readonly grantedRelic: RelicDefinition | null;
  readonly duplicateGoldBonus: number;
  readonly skipRelicModal: boolean;
}

export function resolveMilestoneRelicDrop(input: {
  readonly realm: RealmId;
  readonly wave: number;
  readonly ownedRelicIds: readonly RelicId[];
  readonly keepRunningEndless?: boolean | undefined;
}): MilestoneRelicDropResolution {
  const subRound = getSubRound(input.wave);
  const relic = getRelicForMilestone(input.realm, subRound);
  if (!relic) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  if (relic.requiresKeepRunning && input.wave === 30 && input.keepRunningEndless !== true) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  const alreadyOwned = input.ownedRelicIds.includes(relic.id);
  if (alreadyOwned && input.wave > 30) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: ENDLESS_DUPLICATE_RELIC_RG,
      skipRelicModal: true,
    };
  }

  if (alreadyOwned) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  return {
    grantedRelic: relic,
    duplicateGoldBonus: 0,
    skipRelicModal: false,
  };
}

export interface RoundClearHealResult {
  readonly healAmount: number;
  readonly hpAfter: number;
  readonly ratioApplied: number;
}

export function computeRoundClearHeal(input: {
  readonly currentHp: number;
  readonly maxHp: number;
  readonly clearedRank: EnemyRank;
  readonly edictIds: readonly EdictId[];
  readonly flatBonusHeal?: number | undefined;
}): RoundClearHealResult {
  const safeMax = Math.max(1, Math.round(input.maxHp));
  const safeHp = Math.max(0, Math.min(safeMax, Math.round(input.currentHp)));

  if (input.edictIds.includes('vigil_of_the_sleepless') || safeHp <= 0) {
    return { healAmount: 0, hpAfter: safeHp, ratioApplied: 0 };
  }

  const ratio = ROUND_CLEAR_HEAL_RATIOS[input.clearedRank];
  const missingHp = Math.max(0, safeMax - safeHp);
  const baseHeal = missingHp * ratio + Math.max(0, input.flatBonusHeal ?? 0);
  const fleetMult = input.edictIds.includes('fleet_footwork') ? 0.65 : 1.0;
  const healAmount = Math.min(missingHp, Math.max(0, Math.round(baseHeal * fleetMult)));

  return {
    healAmount,
    hpAfter: safeHp + healAmount,
    ratioApplied: ratio,
  };
}

export interface EndlessSawtoothMultipliers {
  readonly wave: number;
  readonly cycle: number;
  readonly subRound: number;
  readonly anchorHp: number;
  readonly anchorAtk: number;
  readonly anchorDef: number;
  readonly hpCycleMult: number;
  readonly atkCycleMult: number;
  readonly spdCycleMult: number;
  readonly scaledStats: ScaledEnemyStats;
}

export function computeEndlessSawtoothScaling(wave: number): EndlessSawtoothMultipliers {
  const safeWave = Math.max(31, Math.floor(wave));
  const cycle = getEndlessCycle(safeWave);
  const subRound = getSubRound(safeWave);
  const cycleExp = Math.max(0, cycle - 1);

  return {
    wave: safeWave,
    cycle,
    subRound,
    anchorHp: Math.round(R30_REGULAR_EQUIVALENT.maxHp * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    anchorAtk: Math.round(R30_REGULAR_EQUIVALENT.atk * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    anchorDef: Math.round(R30_REGULAR_EQUIVALENT.def * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    hpCycleMult: Math.pow(ENDLESS_CYCLE_HP_MULT, cycleExp),
    atkCycleMult: Math.pow(ENDLESS_CYCLE_ATK_MULT, cycleExp),
    spdCycleMult: Math.pow(ENDLESS_CYCLE_SPD_MULT, cycleExp),
    scaledStats: computeWaveCurveStats(safeWave),
  };
}
