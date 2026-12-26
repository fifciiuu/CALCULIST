import { dispatch } from '../core/combat/combat_engine.ts';
import {
  applyEnemyWaveStartHooks,
  createBattleState,
} from '../core/combat/combat_factory.ts';
import type { OwnedSigilMap } from '../core/progression/sigil_draft.ts';
import type {
  BattlePhase,
  BattleState,
  Combatant,
  EdictId,
  StatusInstance,
} from '../core/types.ts';
import {
  SCHEMA_VERSION,
  hasForbiddenOwnKey,
  isForbiddenRecordKey,
  isPlainObject,
  resolveQuitFallbackAnchor,
  type ActiveRunRecord,
  type PendingDraftSnapshot,
  type PendingStairsNextRound,
  type QuitFallbackOutcome,
  type ResumeAnchor,
  type RunCheckpointKind,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
} from './save_schema.ts';

export function serializeOwnedSigils(owned: OwnedSigilMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of Object.keys(owned).sort()) {
    if (key.length === 0 || isForbiddenRecordKey(key)) continue;
    const raw = owned[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && Math.floor(raw) > 0) {
      out[key] = Math.floor(raw);
    }
  }
  return out;
}

export function deserializeOwnedSigils(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw) || hasForbiddenOwnKey(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (
      key.length > 0 &&
      !isForbiddenRecordKey(key) &&
      typeof val === 'number' &&
      Number.isFinite(val) &&
      Math.floor(val) > 0
    ) {
      out[key] = Math.floor(val);
    }
  }
  return out;
}

export function serializeStatusEntry(entry: StatusInstance): SerializedStatusEntry {
  return {
    id: entry.id,
    stacks: entry.stacks,
    remainingTurns: entry.remainingTurns,
    sourceAtk: entry.sourceAtk,
    sourceRole: entry.sourceRole,
    flatDamagePerStack: entry.flatDamagePerStack,
    hasCovenant: entry.hasCovenant,
  };
}

export function deserializeStatusEntry(entry: SerializedStatusEntry): StatusInstance {
  return {
    id: entry.id,
    stacks: entry.stacks,
    remainingTurns: entry.remainingTurns,
    sourceAtk: entry.sourceAtk,
    sourceRole: entry.sourceRole,
    flatDamagePerStack: entry.flatDamagePerStack,
    hasCovenant: entry.hasCovenant,
  };
}

export function serializeCombatantSnapshot(unit: Combatant): SerializedCombatantSnapshot {
  return {
    id: unit.id,
    hp: unit.hp,
    maxHp: unit.maxHp,
    shield: unit.shield,
    tempo: unit.tempo,
    guard: unit.guard,
    guardStacks: unit.guardStacks,
    maxGuardStacks: unit.maxGuardStacks,
    staggered: unit.staggered,
    pendingGuardRefill: unit.pendingGuardRefill,
    agility: unit.agility,
    combo: unit.combo,
    cleanSolveCount: unit.cleanSolveCount,
    activeWeaponSlot: unit.activeWeaponSlot,
    previousWeaponSlot: unit.previousWeaponSlot,
    consecutiveWeaponTurns: unit.consecutiveWeaponTurns,
    switchedWeaponThisTurn: unit.switchedWeaponThisTurn,
    hardCcCooldownTurns: unit.hardCcCooldownTurns,
    momentumStacks: unit.momentumStacks,
    bulwarkPrimed: unit.bulwarkPrimed,
    temperedMarrowBonus: unit.temperedMarrowBonus,
    axiomTriangles: unit.axiomTriangles,
    invulnerableTurns: unit.invulnerableTurns,
    lastMoveId: unit.lastMoveId,
    ultimateCounter: unit.ultimateCounter,
    chargingUltimate: unit.chargingUltimate,
    desperationTriggered: unit.desperationTriggered,
    desperationSurgePending: unit.desperationSurgePending,
    crownUsed: unit.crownUsed,
    haltingSealUsed: unit.haltingSealUsed,
    lastRitesCharges: unit.lastRitesCharges,
    lastRitesSpent: unit.lastRitesSpent,
    crucibleUsed: unit.crucibleUsed,
    ownedSigils: serializeOwnedSigils(unit.ownedSigils),
    battleStartShield: unit.battleStartShield,
    battleStartAgility: unit.battleStartAgility,
    shieldGainPct: unit.shieldGainPct,
    dodgeCapBonus: unit.dodgeCapBonus,
    critLifestealRatio: unit.critLifestealRatio,
    extraCritWindow: unit.extraCritWindow,
    extraHeresyChance: unit.extraHeresyChance,
    archHeresyChance: unit.archHeresyChance,
    cleanSolveStreak: unit.cleanSolveStreak,
    playerTurnCount: unit.playerTurnCount,
    cinderVesselStored: unit.cinderVesselStored,
    quicksilverNextSolveBonus: unit.quicksilverNextSolveBonus,
    rerolledThisTurn: unit.rerolledThisTurn,
    crucibleDmgTurns: unit.crucibleDmgTurns,
    waveStartHooksApplied: unit.waveStartHooksApplied,
    goldenWardHits: unit.goldenWardHits,
    statuses: unit.statuses.map(serializeStatusEntry),
  };
}

export function hydrateCombatantSnapshot(
  template: Combatant,
  snap: SerializedCombatantSnapshot,
): Combatant {
  return {
    ...template,
    id: snap.id,
    hp: snap.hp,
    maxHp: snap.maxHp,
    shield: snap.shield,
    tempo: snap.tempo,
    guard: snap.guard,
    guardStacks: snap.guardStacks,
    maxGuardStacks: snap.maxGuardStacks,
    staggered: snap.staggered,
    pendingGuardRefill: snap.pendingGuardRefill,
    agility: snap.agility,
    combo: snap.combo,
    cleanSolveCount: snap.cleanSolveCount,
    activeWeaponSlot: snap.activeWeaponSlot,
    previousWeaponSlot: snap.previousWeaponSlot,
    consecutiveWeaponTurns: snap.consecutiveWeaponTurns,
    switchedWeaponThisTurn: snap.switchedWeaponThisTurn,
    hardCcCooldownTurns: snap.hardCcCooldownTurns,
    momentumStacks: snap.momentumStacks,
    bulwarkPrimed: snap.bulwarkPrimed,
    temperedMarrowBonus: snap.temperedMarrowBonus,
    axiomTriangles: snap.axiomTriangles,
    invulnerableTurns: snap.invulnerableTurns,
    lastMoveId: snap.lastMoveId,
    ultimateCounter: snap.ultimateCounter,
    chargingUltimate: snap.chargingUltimate,
    desperationTriggered: snap.desperationTriggered ?? false,
    desperationSurgePending: snap.desperationSurgePending ?? false,
    crownUsed: snap.crownUsed,
    haltingSealUsed: snap.haltingSealUsed,
    lastRitesCharges: snap.lastRitesCharges,
    lastRitesSpent: snap.lastRitesSpent,
    crucibleUsed: snap.crucibleUsed,
    ownedSigils: deserializeOwnedSigils(snap.ownedSigils),
    battleStartShield: snap.battleStartShield,
    battleStartAgility: snap.battleStartAgility,
    shieldGainPct: snap.shieldGainPct,
    dodgeCapBonus: snap.dodgeCapBonus,
    critLifestealRatio: snap.critLifestealRatio,
    extraCritWindow: snap.extraCritWindow,
    extraHeresyChance: snap.extraHeresyChance,
    archHeresyChance: snap.archHeresyChance,
    cleanSolveStreak: snap.cleanSolveStreak,
    playerTurnCount: snap.playerTurnCount,
    cinderVesselStored: snap.cinderVesselStored,
    quicksilverNextSolveBonus: snap.quicksilverNextSolveBonus,
    rerolledThisTurn: snap.rerolledThisTurn,
    crucibleDmgTurns: snap.crucibleDmgTurns,
    waveStartHooksApplied: snap.waveStartHooksApplied,
    goldenWardHits: snap.goldenWardHits,
    statuses: snap.statuses.map(deserializeStatusEntry),
  };
}

export interface CanonicalBoundarySaveResult {
  readonly state: BattleState;
  readonly anchor: ResumeAnchor | 'DELETE_ACTIVE_RUN';
}

export function canonicalizeBattleStateForBoundarySave(
  state: BattleState,
): CanonicalBoundarySaveResult {
  let cur = state;

  if (cur.phase === 'DOT_TICK') {
    cur = dispatch(cur, { type: 'RESOLVE_DOT_TICK' }).nextState;
  }

  if (cur.phase === 'WEAPON_SWAP') {
    cur = dispatch(cur, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
  }

  if (cur.phase === 'VERDICT_HOLD') {
    cur = dispatch(cur, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
  }

  if (cur.phase === 'ACTION_CINEMATIC') {
    if (cur.pendingResolution !== null) {
      const totalHits = cur.pendingResolution.resolution.hits.length;
      for (let idx = cur.pendingResolution.committedHitCount; idx < totalHits; idx += 1) {
        cur = dispatch(cur, { type: 'COMMIT_HIT_GATE', hitIndex: idx }).nextState;
      }
    }
    cur = dispatch(cur, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
  }

  const outcome: QuitFallbackOutcome =
    cur.outcome === 'SURRENDERED' || cur.phase === 'SURRENDER'
      ? 'SURRENDERED'
      : cur.player.hp <= 0 || cur.outcome === 'DEFEAT'
        ? 'HERO_DEFEATED'
        : cur.enemy.hp <= 0 || cur.outcome === 'VICTORY'
          ? 'ENEMY_DEFEATED'
          : 'ONGOING';

  return {
    state: cur,
    anchor: resolveQuitFallbackAnchor(cur.phase, {
      round: cur.wave,
      outcome,
      victoryFlourishVictor: cur.victoryFlourishVictor,
    }),
  };
}

export interface SerializeActiveRunInput {
  readonly state: BattleState;
  readonly checkpointKind: RunCheckpointKind;
  readonly savedAtMs: number;
  readonly runicGoldEarned: number;
  readonly remainingRedraws: number;
  readonly maxRerolls: number;
  readonly maxSkips: number;
  readonly pendingDraft?: PendingDraftSnapshot | null | undefined;
  readonly resumeAnchor?: ResumeAnchor | undefined;
  readonly lastPaidRound?: number | undefined;
  readonly previousLastPaidRound?: number | undefined;
  readonly pendingStairsNextRound?: PendingStairsNextRound | undefined;
  readonly pendingChapterOpening?: boolean | undefined;
}

function defaultAnchorForCheckpoint(checkpointKind: RunCheckpointKind): ResumeAnchor {
  if (checkpointKind === 'WAVE_VICTORY') return 'WAVE_CLEARED_DRAFT';
  if (checkpointKind === 'CORRIDOR_ENTRY') return 'POST_DRAFT_CORRIDOR';
  return 'TURN_BOUNDARY';
}

export function serializeBattleStateToActiveRun(input: SerializeActiveRunInput): ActiveRunRecord {
  let effectiveState = input.state;
  let effectiveCheckpointKind = input.checkpointKind;
  let effectiveAnchor: ResumeAnchor =
    input.resumeAnchor ?? defaultAnchorForCheckpoint(input.checkpointKind);

  if (input.checkpointKind === 'TURN_BOUNDARY') {
    const canonical = canonicalizeBattleStateForBoundarySave(input.state);
    if (canonical.anchor === 'DELETE_ACTIVE_RUN') {
      throw new Error(
        'Cannot serialize TURN_BOUNDARY active run after lethal hero defeat; delete activeRun instead',
      );
    }
    effectiveState = canonical.state;
    if (
      canonical.anchor === 'WAVE_CLEARED_DRAFT' ||
      canonical.anchor === 'R30_OUTRO_PENDING'
    ) {
      effectiveAnchor = canonical.anchor;
      effectiveCheckpointKind = 'WAVE_VICTORY';
    } else if (input.resumeAnchor === undefined) {
      effectiveAnchor = canonical.anchor;
    }
  }

  const ownedSigils = serializeOwnedSigils(effectiveState.player.ownedSigils);
  const sigilIds: string[] = [];
  for (const [id, count] of Object.entries(ownedSigils)) {
    for (let i = 0; i < count; i += 1) sigilIds.push(id);
  }

  const isWaveClearAnchor =
    effectiveCheckpointKind === 'WAVE_VICTORY' ||
    effectiveAnchor === 'WAVE_CLEARED_DRAFT' ||
    effectiveAnchor === 'R30_OUTRO_PENDING';
  const lastPaidRound = Math.max(
    Math.max(0, Math.floor(input.previousLastPaidRound ?? 0)),
    Math.max(0, Math.floor(input.lastPaidRound ?? 0)),
    isWaveClearAnchor ? effectiveState.wave : 0,
  );

  return {
    schemaVersion: SCHEMA_VERSION,
    checkpointKind: effectiveCheckpointKind,
    savedAtMs: input.savedAtMs,
    realm: effectiveState.realm,
    difficulty: effectiveState.difficulty,
    heroId: effectiveState.player.heroId ?? 'vagrant_bladesman',
    edictIds: [...effectiveState.edictIds],
    wave: effectiveState.wave,
    isEndless: effectiveState.isEndless,
    turnNumber: effectiveState.turnNumber,
    rngState: effectiveState.rngState >>> 0,
    runicGoldEarned: input.runicGoldEarned,
    sigilIds,
    ownedSigils,
    relicIds: [...effectiveState.player.relicIds],
    remainingRedraws: input.remainingRedraws,
    activeVerbs: {
      rerolls: effectiveState.activeVerbs.rerolls,
      skips: effectiveState.activeVerbs.skips,
    },
    maxRerolls: input.maxRerolls,
    maxSkips: input.maxSkips,
    activeActorId: effectiveState.activeActorId,
    lastActorId: effectiveState.lastActorId,
    consecutiveActorTurns: effectiveState.consecutiveActorTurns,
    queuedBonusTurnActorId: effectiveState.queuedBonusTurnActorId,
    previousTurnWasHeresy: effectiveState.previousTurnWasHeresy,
    lockedProblemSeed: effectiveState.lockedProblemSeed,
    problemHistoryKeys: [...effectiveState.problemHistory],
    hero: serializeCombatantSnapshot(effectiveState.player),
    enemy:
      effectiveCheckpointKind === 'TURN_BOUNDARY'
        ? serializeCombatantSnapshot(effectiveState.enemy)
        : null,
    pendingDraft: input.pendingDraft ?? null,
    resumeAnchor: effectiveAnchor,
    lastPaidRound,
    pendingStairsNextRound: input.pendingStairsNextRound ?? null,
    pendingChapterOpening: input.pendingChapterOpening ?? false,
  };
}

export function resumeBattleStateFromActiveRun(input: {
  readonly record: ActiveRunRecord;
  readonly heroTemplate: Combatant;
  readonly enemyTemplate: Combatant;
}): BattleState {
  const { record } = input;
  const edictIds = record.edictIds as EdictId[];
  const player = hydrateCombatantSnapshot(input.heroTemplate, record.hero);
  const enemy = record.enemy
    ? hydrateCombatantSnapshot(input.enemyTemplate, record.enemy)
    : applyEnemyWaveStartHooks(input.enemyTemplate, edictIds);

  const phase: BattlePhase =
    record.resumeAnchor === 'R1_INTRO'
      ? 'INTRO'
      : record.resumeAnchor === 'PENDING_STAIRS'
        ? 'STAIRS'
        : record.resumeAnchor === 'R30_OUTRO_PENDING'
          ? 'OUTRO'
          : record.resumeAnchor === 'WAVE_CLEARED_DRAFT' ||
              record.checkpointKind === 'WAVE_VICTORY'
            ? 'REWARD_MODAL'
            : record.resumeAnchor === 'POST_DRAFT_CORRIDOR' ||
                record.checkpointKind === 'CORRIDOR_ENTRY'
              ? 'CORRIDOR'
              : record.lockedProblemSeed !== null
                ? 'PLAYER_TURN'
                : 'TURN_STEP';

  return createBattleState({
    phase,
    realm: record.realm,
    difficulty: record.difficulty,
    wave: record.wave,
    isEndless: record.isEndless,
    turnNumber: record.turnNumber,
    rngSeed: record.rngState,
    edictIds: record.edictIds as EdictId[],
    player,
    enemy,
    activeActorId: record.activeActorId,
    lastActorId: record.lastActorId,
    consecutiveActorTurns: record.consecutiveActorTurns,
    queuedBonusTurnActorId: record.queuedBonusTurnActorId,
    problemHistory: [...record.problemHistoryKeys],
    previousTurnWasHeresy: record.previousTurnWasHeresy,
    lockedProblemSeed: record.lockedProblemSeed,
    activeVerbs: {
      rerolls: record.activeVerbs.rerolls,
      skips: record.activeVerbs.skips,
    },
    applyWaveStartHooks: false,
  });
}
