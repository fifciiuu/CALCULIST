import {
  ALL_DOT_FUSION_IDS,
  LAUNCH_SEAL_IDS,
  MAX_FEATURED_SEALS,
  createDefaultCareerMilestones,
  type CareerMilestoneFlags,
  type CareerMilestones,
  type SealId,
} from '../core/seals.ts';
import {
  ALL_HERO_IDS,
  type BattlePhase,
  type DotFusionId,
  type HeroId,
} from '../core/types.ts';

export const RESUME_ANCHORS = [
  'R1_INTRO',
  'POST_DRAFT_CORRIDOR',
  'TURN_BOUNDARY',
  'WAVE_CLEARED_DRAFT',
  'PENDING_STAIRS',
  'R30_OUTRO_PENDING',
] as const;

export type ResumeAnchor = (typeof RESUME_ANCHORS)[number];
export type WaveClearAnchor = 'WAVE_CLEARED_DRAFT' | 'R30_OUTRO_PENDING';
export type PendingStairsNextRound = 11 | 21 | null;

export type QuitFallbackOutcome = 'ONGOING' | 'ENEMY_DEFEATED' | 'HERO_DEFEATED';

export interface QuitFallbackContext {
  readonly round: number;
  readonly outcome: QuitFallbackOutcome;
}

export type SurrenderPolicy =
  | 'DISABLED'
  | 'IMMEDIATE_BLEND'
  | 'QUEUED_PENDING_SURRENDER';

export const MAX_RECENT_HEROES = 5 as const;

const VALID_RESUME_ANCHORS = new Set<string>(RESUME_ANCHORS);
const VALID_HERO_IDS = new Set<string>(ALL_HERO_IDS);
const VALID_SEAL_IDS = new Set<string>(LAUNCH_SEAL_IDS);
const VALID_DOT_FUSION_IDS = new Set<string>(ALL_DOT_FUSION_IDS);
const FORBIDDEN_RECORD_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
]);

export function resolveQuitFallbackAnchor(
  phase: BattlePhase,
  ctx: QuitFallbackContext,
): ResumeAnchor | 'DELETE_ACTIVE_RUN' {
  if (ctx.outcome === 'HERO_DEFEATED') {
    return 'DELETE_ACTIVE_RUN';
  }
  const enemyClearedAnchor: WaveClearAnchor =
    ctx.round === 30 ? 'R30_OUTRO_PENDING' : 'WAVE_CLEARED_DRAFT';

  switch (phase) {
    case 'INTRO':
      return 'R1_INTRO';
    case 'CORRIDOR':
    case 'NAMEPLATE':
    case 'ENEMY_INTRO':
      return 'POST_DRAFT_CORRIDOR';
    case 'TURN_STEP':
    case 'WEAPON_SWAP':
    case 'PLAYER_TURN':
      return 'TURN_BOUNDARY';
    case 'DOT_TICK':
    case 'VERDICT_HOLD':
    case 'ACTION_CINEMATIC':
      return ctx.outcome === 'ENEMY_DEFEATED' ? enemyClearedAnchor : 'TURN_BOUNDARY';
    case 'DEATH_COLLAPSE':
    case 'VICTORY_FLOURISH':
      return enemyClearedAnchor;
    case 'REWARD_MODAL':
      return 'WAVE_CLEARED_DRAFT';
    case 'STAIRS':
      return 'PENDING_STAIRS';
    case 'OUTRO':
      return 'R30_OUTRO_PENDING';
  }
}

export function resolveSurrenderPolicy(phase: BattlePhase): SurrenderPolicy {
  switch (phase) {
    case 'INTRO':
    case 'CORRIDOR':
    case 'STAIRS':
    case 'DEATH_COLLAPSE':
    case 'VICTORY_FLOURISH':
    case 'OUTRO':
      return 'DISABLED';
    case 'PLAYER_TURN':
    case 'NAMEPLATE':
    case 'ENEMY_INTRO':
    case 'TURN_STEP':
    case 'WEAPON_SWAP':
    case 'REWARD_MODAL':
    case 'DOT_TICK':
      return 'IMMEDIATE_BLEND';
    case 'VERDICT_HOLD':
    case 'ACTION_CINEMATIC':
      return 'QUEUED_PENDING_SURRENDER';
  }
}

export function pushRecentHero(
  recentHeroIds: readonly HeroId[],
  heroId: HeroId,
): HeroId[] {
  const next: HeroId[] = [heroId];
  for (const id of recentHeroIds) {
    if (next.length >= MAX_RECENT_HEROES) break;
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next;
}

export function isForbiddenRecordKey(key: string): boolean {
  return FORBIDDEN_RECORD_KEYS.has(key);
}

export function hasForbiddenOwnKey(obj: Record<string, unknown>): boolean {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (FORBIDDEN_RECORD_KEYS.has(key)) return true;
  }
  return false;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasForbiddenOwnKey(v as Record<string, unknown>);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function isFiniteNonNegative(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isNonEmptyStringArray(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.every((item) => typeof item === 'string' && item.length > 0)
  );
}

export function isValidResumeAnchor(v: unknown): v is ResumeAnchor {
  return typeof v === 'string' && VALID_RESUME_ANCHORS.has(v);
}

export function isValidPendingStairsNextRound(
  v: unknown,
): v is PendingStairsNextRound {
  return v === null || v === 11 || v === 21;
}

export function isValidRecentHeroIds(v: unknown): v is HeroId[] {
  if (!Array.isArray(v) || v.length > MAX_RECENT_HEROES) return false;
  const seen = new Set<string>();
  for (const item of v) {
    if (typeof item !== 'string' || !VALID_HERO_IDS.has(item) || seen.has(item)) {
      return false;
    }
    seen.add(item);
  }
  return true;
}

export function isValidSkinStringMap(v: unknown): v is Record<string, string> {
  if (!isPlainObject(v)) return false;
  return Object.entries(v).every(
    ([key, val]) =>
      key.length > 0 &&
      !isForbiddenRecordKey(key) &&
      typeof val === 'string' &&
      val.length > 0,
  );
}

export function isValidWeaponSkinMap(
  v: unknown,
): v is Record<string, readonly string[]> {
  if (!isPlainObject(v)) return false;
  return Object.entries(v).every(
    ([key, val]) =>
      key.length > 0 &&
      !isForbiddenRecordKey(key) &&
      isNonEmptyStringArray(val),
  );
}

function isValidCareerMilestoneFlags(v: unknown): v is CareerMilestoneFlags {
  if (!isPlainObject(v)) return false;
  return (
    typeof v['threeFoldCovenant'] === 'boolean' &&
    typeof v['shatteredDogma'] === 'boolean' &&
    typeof v['lastBreathDefiant'] === 'boolean' &&
    typeof v['flawlessEscape'] === 'boolean' &&
    typeof v['untouchedChampion'] === 'boolean' &&
    typeof v['untouchedPinnacle'] === 'boolean' &&
    typeof v['hardR30Cleared'] === 'boolean' &&
    typeof v['nightmareR30Cleared'] === 'boolean' &&
    (v['clearedRound60'] === undefined || typeof v['clearedRound60'] === 'boolean')
  );
}

export function isValidCareerMilestones(v: unknown): v is CareerMilestones {
  if (!isPlainObject(v)) return false;
  if (
    !Array.isArray(v['triggeredFusions']) ||
    !v['triggeredFusions'].every(
      (item) => typeof item === 'string' && VALID_DOT_FUSION_IDS.has(item),
    )
  ) {
    return false;
  }
  if (!isNonNegativeInt(v['maxConsecutiveCrits'])) return false;
  if (!isNonEmptyStringArray(v['vanquishedBossIds'])) return false;
  if (!isNonEmptyStringArray(v['vanquishedBossMediumPlusIds'])) return false;
  if (!isNonEmptyStringArray(v['guardBrokenBossIds'])) return false;
  if (
    !Array.isArray(v['ascendedHeroIds']) ||
    !v['ascendedHeroIds'].every(
      (item) => typeof item === 'string' && VALID_HERO_IDS.has(item),
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(v['unlockedSealIds']) ||
    !v['unlockedSealIds'].every(
      (item) => typeof item === 'string' && VALID_SEAL_IDS.has(item),
    )
  ) {
    return false;
  }
  const featured = v['featuredSealIds'];
  if (!Array.isArray(featured) || featured.length > MAX_FEATURED_SEALS) {
    return false;
  }
  const seenFeatured = new Set<string>();
  for (const item of featured) {
    if (
      typeof item !== 'string' ||
      !VALID_SEAL_IDS.has(item) ||
      seenFeatured.has(item)
    ) {
      return false;
    }
    seenFeatured.add(item);
  }

  const unlockedAt = v['sealUnlockedAt'];
  if (!isPlainObject(unlockedAt)) return false;
  for (const [key, val] of Object.entries(unlockedAt)) {
    if (
      key.length === 0 ||
      isForbiddenRecordKey(key) ||
      !isFiniteNonNegative(val)
    ) {
      return false;
    }
  }

  if (
    !isNonNegativeInt(v['purchasedHeroCount']) ||
    !isNonNegativeInt(v['bestCycleOW']) ||
    !isNonNegativeInt(v['bestCycleNC']) ||
    !isNonNegativeInt(v['maxEdictEscape']) ||
    !isNonNegativeInt(v['encounteredPursuerCount']) ||
    !isNonNegativeInt(v['heresyNoBacklashRunBest'])
  ) {
    return false;
  }

  return isValidCareerMilestoneFlags(v['flags']);
}

export function isValidProfileV26Fields(v: Record<string, unknown>): boolean {
  if (
    v['clearedHardOverworld'] !== undefined &&
    typeof v['clearedHardOverworld'] !== 'boolean'
  ) {
    return false;
  }
  if (
    v['clearedHardNethercore'] !== undefined &&
    typeof v['clearedHardNethercore'] !== 'boolean'
  ) {
    return false;
  }
  if (v['recentHeroIds'] !== undefined && !isValidRecentHeroIds(v['recentHeroIds'])) {
    return false;
  }
  if (
    v['unlockedCharacterSkinIds'] !== undefined &&
    (!Array.isArray(v['unlockedCharacterSkinIds']) ||
      !v['unlockedCharacterSkinIds'].every((item) => typeof item === 'string'))
  ) {
    return false;
  }
  if (
    v['unlockedWeaponSkinIds'] !== undefined &&
    (!Array.isArray(v['unlockedWeaponSkinIds']) ||
      !v['unlockedWeaponSkinIds'].every((item) => typeof item === 'string'))
  ) {
    return false;
  }
  if (
    v['equippedCharacterSkinByHero'] !== undefined &&
    !isValidSkinStringMap(v['equippedCharacterSkinByHero'])
  ) {
    return false;
  }
  if (
    v['equippedWeaponSkinsByHero'] !== undefined &&
    !isValidWeaponSkinMap(v['equippedWeaponSkinsByHero'])
  ) {
    return false;
  }
  if (
    v['careerMilestones'] !== undefined &&
    !isValidCareerMilestones(v['careerMilestones'])
  ) {
    return false;
  }
  return true;
}

export function isValidActiveRunV26Fields(v: Record<string, unknown>): boolean {
  if (v['resumeAnchor'] !== undefined && !isValidResumeAnchor(v['resumeAnchor'])) {
    return false;
  }
  if (v['lastPaidRound'] !== undefined && !isNonNegativeInt(v['lastPaidRound'])) {
    return false;
  }
  if (
    v['pendingStairsNextRound'] !== undefined &&
    !isValidPendingStairsNextRound(v['pendingStairsNextRound'])
  ) {
    return false;
  }
  if (
    v['pendingChapterOpening'] !== undefined &&
    typeof v['pendingChapterOpening'] !== 'boolean'
  ) {
    return false;
  }
  return true;
}

export interface ResolvedActiveRunAnchors {
  readonly resumeAnchor: ResumeAnchor;
  readonly lastPaidRound: number;
  readonly pendingStairsNextRound: PendingStairsNextRound;
  readonly pendingChapterOpening: boolean;
}

export function resolveActiveRunAnchorDefaults(record: {
  readonly resumeAnchor?: ResumeAnchor | undefined;
  readonly lastPaidRound?: number | undefined;
  readonly pendingStairsNextRound?: PendingStairsNextRound | undefined;
  readonly pendingChapterOpening?: boolean | undefined;
}): ResolvedActiveRunAnchors {
  return {
    resumeAnchor: record.resumeAnchor ?? 'TURN_BOUNDARY',
    lastPaidRound: record.lastPaidRound ?? 0,
    pendingStairsNextRound: record.pendingStairsNextRound ?? null,
    pendingChapterOpening: record.pendingChapterOpening ?? false,
  };
}

export function sanitizeStringMap(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.length === 0 || isForbiddenRecordKey(key)) continue;
    const val = obj[key];
    if (typeof val === 'string' && val.length > 0) {
      out[key] = val;
    }
  }
  return out;
}

export function sanitizeWeaponSkinMap(raw: unknown): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.length === 0 || isForbiddenRecordKey(key)) continue;
    const val = obj[key];
    if (isNonEmptyStringArray(val)) {
      out[key] = [...val];
    }
  }
  return out;
}

export function sanitizeBooleanMap(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.length === 0 || isForbiddenRecordKey(key)) continue;
    const val = obj[key];
    if (typeof val === 'boolean') {
      out[key] = val;
    }
  }
  return out;
}

export function sanitizeSealUnlockedAt(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.length === 0 || isForbiddenRecordKey(key)) continue;
    const val = obj[key];
    if (isFiniteNonNegative(val)) {
      out[key] = val;
    }
  }
  return out;
}

function readSafeInt(raw: unknown, fallback: number): number {
  return isNonNegativeInt(raw) ? raw : fallback;
}

function readSafeBool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

export function sanitizeCareerMilestones(raw: unknown): CareerMilestones {
  const defaults = createDefaultCareerMilestones();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  const rawFlags =
    typeof obj['flags'] === 'object' && obj['flags'] !== null && !Array.isArray(obj['flags'])
      ? (obj['flags'] as Record<string, unknown>)
      : {};

  const triggeredFusions: DotFusionId[] = Array.isArray(obj['triggeredFusions'])
    ? obj['triggeredFusions'].filter(
        (item): item is DotFusionId => typeof item === 'string' && VALID_DOT_FUSION_IDS.has(item),
      )
    : [];
  const ascendedHeroIds: HeroId[] = Array.isArray(obj['ascendedHeroIds'])
    ? obj['ascendedHeroIds'].filter(
        (item): item is HeroId => typeof item === 'string' && VALID_HERO_IDS.has(item),
      )
    : [];
  const unlockedSealIds: SealId[] = Array.isArray(obj['unlockedSealIds'])
    ? obj['unlockedSealIds'].filter(
        (item): item is SealId => typeof item === 'string' && VALID_SEAL_IDS.has(item),
      )
    : [];
  const featuredSealIds: SealId[] = Array.isArray(obj['featuredSealIds'])
    ? obj['featuredSealIds']
        .filter((item): item is SealId => typeof item === 'string' && VALID_SEAL_IDS.has(item))
        .slice(0, MAX_FEATURED_SEALS)
    : [];

  return {
    triggeredFusions,
    maxConsecutiveCrits: readSafeInt(obj['maxConsecutiveCrits'], 0),
    vanquishedBossIds: isNonEmptyStringArray(obj['vanquishedBossIds'])
      ? [...obj['vanquishedBossIds']]
      : [],
    vanquishedBossMediumPlusIds: isNonEmptyStringArray(obj['vanquishedBossMediumPlusIds'])
      ? [...obj['vanquishedBossMediumPlusIds']]
      : [],
    guardBrokenBossIds: isNonEmptyStringArray(obj['guardBrokenBossIds'])
      ? [...obj['guardBrokenBossIds']]
      : [],
    ascendedHeroIds,
    unlockedSealIds,
    featuredSealIds,
    sealUnlockedAt: sanitizeSealUnlockedAt(obj['sealUnlockedAt']),
    purchasedHeroCount: readSafeInt(obj['purchasedHeroCount'], 0),
    bestCycleOW: readSafeInt(obj['bestCycleOW'], 0),
    bestCycleNC: readSafeInt(obj['bestCycleNC'], 0),
    maxEdictEscape: readSafeInt(obj['maxEdictEscape'], 0),
    encounteredPursuerCount: readSafeInt(obj['encounteredPursuerCount'], 0),
    heresyNoBacklashRunBest: readSafeInt(obj['heresyNoBacklashRunBest'], 0),
    flags: {
      threeFoldCovenant: readSafeBool(rawFlags['threeFoldCovenant'], false),
      shatteredDogma: readSafeBool(rawFlags['shatteredDogma'], false),
      lastBreathDefiant: readSafeBool(rawFlags['lastBreathDefiant'], false),
      flawlessEscape: readSafeBool(rawFlags['flawlessEscape'], false),
      untouchedChampion: readSafeBool(rawFlags['untouchedChampion'], false),
      untouchedPinnacle: readSafeBool(rawFlags['untouchedPinnacle'], false),
      hardR30Cleared: readSafeBool(rawFlags['hardR30Cleared'], false),
      nightmareR30Cleared: readSafeBool(rawFlags['nightmareR30Cleared'], false),
      clearedRound60: readSafeBool(rawFlags['clearedRound60'], false),
    },
  };
}
