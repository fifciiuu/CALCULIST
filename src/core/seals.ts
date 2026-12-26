import { getDisplayEndlessCycle } from '../data/enemies/scaling_curves.ts';
import {
  HERO_TRUE_NAMES,
  LAUNCH_SEAL_IDS,
  LAUNCH_SEALS,
  MILESTONE_BOSS_IDS,
  SEALS_BY_ID,
  getAscendantSealIdForHero,
  getSealById,
  type BossSealCondition,
  type MilestoneBossId,
  type SealCategory,
  type SealDefinition,
  type SealIconSilhouette,
  type SealId,
  type SealTier,
} from '../data/seals_catalog.ts';
import type { DifficultyId, DotFusionId, HeroId } from './types.ts';

export {
  HERO_TRUE_NAMES,
  LAUNCH_SEAL_IDS,
  LAUNCH_SEALS,
  MILESTONE_BOSS_IDS,
  SEALS_BY_ID,
  getAscendantSealIdForHero,
  getDisplayEndlessCycle,
  getSealById,
  type BossSealCondition,
  type MilestoneBossId,
  type SealCategory,
  type SealDefinition,
  type SealIconSilhouette,
  type SealId,
  type SealTier,
};

export const ALL_DOT_FUSION_IDS: readonly DotFusionId[] = [
  'hellfire',
  'plagueburst',
  'cauterize',
  'brimstone',
  'gangrene',
  'venomblood',
] as const;

export const MAX_FEATURED_SEALS = 3 as const;

export interface CareerMilestoneFlags {
  threeFoldCovenant: boolean;
  shatteredDogma: boolean;
  lastBreathDefiant: boolean;
  flawlessEscape: boolean;
  untouchedChampion: boolean;
  untouchedPinnacle: boolean;
  hardR30Cleared: boolean;
  nightmareR30Cleared: boolean;
  clearedRound60: boolean;
}

export interface CareerMilestones {
  triggeredFusions: DotFusionId[];
  maxConsecutiveCrits: number;
  vanquishedBossIds: string[];
  vanquishedBossMediumPlusIds: string[];
  guardBrokenBossIds: string[];
  ascendedHeroIds: HeroId[];
  unlockedSealIds: SealId[];
  featuredSealIds: SealId[];
  sealUnlockedAt: Record<string, number>;
  purchasedHeroCount: number;
  bestCycleOW: number;
  bestCycleNC: number;
  maxEdictEscape: number;
  encounteredPursuerCount: number;
  heresyNoBacklashRunBest: number;
  flags: CareerMilestoneFlags;
}

export interface EvaluateSealsResult {
  readonly milestones: CareerMilestones;
  readonly newlyUnlocked: readonly SealId[];
}

const SEAL_TIER_ORDER: Readonly<Record<SealTier, number>> = {
  gold: 0,
  silver: 1,
  bronze: 2,
};

const SEAL_CATALOG_INDEX: ReadonlyMap<SealId, number> = new Map(
  LAUNCH_SEALS.map((seal, index) => [seal.id, index]),
);

function pushUniqueString(list: readonly string[], item: string): string[] {
  return list.includes(item) ? [...list] : [...list, item];
}

export function createDefaultCareerMilestones(): CareerMilestones {
  return {
    triggeredFusions: [],
    maxConsecutiveCrits: 0,
    vanquishedBossIds: [],
    vanquishedBossMediumPlusIds: [],
    guardBrokenBossIds: [],
    ascendedHeroIds: [],
    unlockedSealIds: [],
    featuredSealIds: [],
    sealUnlockedAt: {},
    purchasedHeroCount: 0,
    bestCycleOW: 0,
    bestCycleNC: 0,
    maxEdictEscape: 0,
    encounteredPursuerCount: 0,
    heresyNoBacklashRunBest: 0,
    flags: {
      threeFoldCovenant: false,
      shatteredDogma: false,
      lastBreathDefiant: false,
      flawlessEscape: false,
      untouchedChampion: false,
      untouchedPinnacle: false,
      hardR30Cleared: false,
      nightmareR30Cleared: false,
      clearedRound60: false,
    },
  };
}

export function recordBossVictory(
  milestones: CareerMilestones,
  bossId: string,
  difficulty: DifficultyId,
): CareerMilestones {
  const vanquishedBossIds = pushUniqueString(milestones.vanquishedBossIds, bossId);
  const vanquishedBossMediumPlusIds =
    difficulty !== 'EASY'
      ? pushUniqueString(milestones.vanquishedBossMediumPlusIds, bossId)
      : [...milestones.vanquishedBossMediumPlusIds];

  return {
    ...milestones,
    vanquishedBossIds,
    vanquishedBossMediumPlusIds,
    flags: { ...milestones.flags },
    sealUnlockedAt: { ...milestones.sealUnlockedAt },
  };
}

export function getUnlockedBossPortraitIds(
  milestones: CareerMilestones,
): readonly string[] {
  return [...milestones.vanquishedBossMediumPlusIds];
}

export function getUnlockedHeroTrueName(
  heroId: HeroId,
  milestones: CareerMilestones,
): string | null {
  const ascendantSealId = getAscendantSealIdForHero(heroId);
  return milestones.unlockedSealIds.includes(ascendantSealId)
    ? HERO_TRUE_NAMES[heroId]
    : null;
}

function isSealConditionMet(
  seal: SealDefinition,
  milestones: CareerMilestones,
  fusionSet: ReadonlySet<DotFusionId>,
  vanquishedSet: ReadonlySet<string>,
  guardBrokenSet: ReadonlySet<string>,
  ascendedSet: ReadonlySet<HeroId>,
): boolean {
  if (seal.bossId && seal.bossCondition === 'VANQUISH') {
    return vanquishedSet.has(seal.bossId);
  }
  if (seal.bossId && seal.bossCondition === 'GUARD_BREAK') {
    return guardBrokenSet.has(seal.bossId);
  }
  if (seal.heroId) {
    return ascendedSet.has(seal.heroId);
  }

  switch (seal.id) {
    case 'three_fold_covenant':
      return milestones.flags.threeFoldCovenant;
    case 'alchemical_heretic':
      return ALL_DOT_FUSION_IDS.every((id) => fusionSet.has(id));
    case 'shattered_dogma':
      return milestones.flags.shatteredDogma;
    case 'split_second_mind':
      return milestones.maxConsecutiveCrits >= 10;
    case 'ever_expanding_roster':
      return milestones.purchasedHeroCount >= 5;
    case 'heresy_incarnate':
      return milestones.heresyNoBacklashRunBest >= 5;
    case 'last_breath_defiant':
      return milestones.flags.lastBreathDefiant;
    case 'the_complete_ledger':
      return milestones.encounteredPursuerCount >= 60;
    case 'the_hunt_continues':
      return milestones.flags.clearedRound60;
    case 'flawless_ledger':
      return milestones.flags.flawlessEscape;
    case 'untouched_champion':
      return milestones.flags.untouchedChampion;
    case 'nightmare_unsealed':
      return milestones.flags.hardR30Cleared;
    case 'full_oath_heretic':
      return milestones.maxEdictEscape >= 5;
    case 'blood_moon_witness':
      return milestones.bestCycleOW >= 3;
    case 'ashen_eclipse_witness':
      return milestones.bestCycleNC >= 3;
    case 'untouched_pinnacle':
      return milestones.flags.untouchedPinnacle;
    case 'sovereign_of_nightmares':
      return milestones.flags.nightmareR30Cleared;
    default:
      return false;
  }
}

export function evaluateCareerSeals(
  milestones: CareerMilestones,
  nowMs: number,
): EvaluateSealsResult {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.floor(nowMs) : 0;
  const unlockedSet = new Set<SealId>(milestones.unlockedSealIds);
  const unlockedSealIds: SealId[] = [...milestones.unlockedSealIds];
  const sealUnlockedAt: Record<string, number> = { ...milestones.sealUnlockedAt };
  const newlyUnlocked: SealId[] = [];

  const fusionSet = new Set<DotFusionId>(milestones.triggeredFusions);
  const vanquishedSet = new Set<string>(milestones.vanquishedBossIds);
  const guardBrokenSet = new Set<string>(milestones.guardBrokenBossIds);
  const ascendedSet = new Set<HeroId>(milestones.ascendedHeroIds);

  for (const seal of LAUNCH_SEALS) {
    if (unlockedSet.has(seal.id)) continue;
    if (
      isSealConditionMet(
        seal,
        milestones,
        fusionSet,
        vanquishedSet,
        guardBrokenSet,
        ascendedSet,
      )
    ) {
      unlockedSet.add(seal.id);
      unlockedSealIds.push(seal.id);
      if (sealUnlockedAt[seal.id] === undefined) {
        sealUnlockedAt[seal.id] = safeNow;
      }
      newlyUnlocked.push(seal.id);
    }
  }

  return {
    milestones: {
      ...milestones,
      triggeredFusions: [...milestones.triggeredFusions],
      vanquishedBossIds: [...milestones.vanquishedBossIds],
      vanquishedBossMediumPlusIds: [...milestones.vanquishedBossMediumPlusIds],
      guardBrokenBossIds: [...milestones.guardBrokenBossIds],
      ascendedHeroIds: [...milestones.ascendedHeroIds],
      unlockedSealIds,
      featuredSealIds: [...milestones.featuredSealIds],
      sealUnlockedAt,
      flags: { ...milestones.flags },
    },
    newlyUnlocked,
  };
}

export function sortSealsForDisplay(
  seals: readonly SealDefinition[],
  milestones: CareerMilestones,
): SealDefinition[] {
  const unlockedSet = new Set<SealId>(milestones.unlockedSealIds);
  return [...seals].sort((a, b) => {
    const aUnlocked = unlockedSet.has(a.id);
    const bUnlocked = unlockedSet.has(b.id);
    if (aUnlocked !== bUnlocked) {
      return aUnlocked ? -1 : 1;
    }

    const tierDiff = SEAL_TIER_ORDER[a.tier] - SEAL_TIER_ORDER[b.tier];
    if (tierDiff !== 0) {
      return tierDiff;
    }

    if (aUnlocked && bUnlocked) {
      const aTime = milestones.sealUnlockedAt[a.id] ?? 0;
      const bTime = milestones.sealUnlockedAt[b.id] ?? 0;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
    }

    const aIdx = SEAL_CATALOG_INDEX.get(a.id) ?? 0;
    const bIdx = SEAL_CATALOG_INDEX.get(b.id) ?? 0;
    return aIdx - bIdx;
  });
}

export function toggleFeaturedSeal(
  featuredSealIds: readonly SealId[],
  sealId: SealId,
  unlockedSealIds: readonly SealId[],
): SealId[] {
  if (featuredSealIds.includes(sealId)) {
    return featuredSealIds.filter((id) => id !== sealId);
  }
  if (!unlockedSealIds.includes(sealId)) {
    return [...featuredSealIds];
  }
  if (featuredSealIds.length >= MAX_FEATURED_SEALS) {
    return [...featuredSealIds];
  }
  return [...featuredSealIds, sealId];
}
