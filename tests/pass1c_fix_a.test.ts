import { describe, expect, it } from 'vitest';
import {
  applyEnemyWaveStartHooks,
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import { precomputeEnemyTurn } from '../src/core/combat/enemy_resolver.ts';
import { applyStatus } from '../src/core/combat/statuses.ts';
import { precomputePlayerTurn } from '../src/core/combat/turn_resolver.ts';
import {
  ENDLESS_DUPLICATE_RELIC_RG,
  computeDebriefPayoutBreakdown,
  computeWaveBaseGoldPayout,
} from '../src/core/progression/economy.ts';
import { SeededRng } from '../src/core/rng.ts';
import {
  createDefaultCareerMilestones,
  evaluateCareerSeals,
  getDisplayEndlessCycle,
} from '../src/core/seals.ts';
import type { ActionScript } from '../src/core/timing/action_schema.ts';
import type { BattleState, MathProblem, WeaponSlotConfig } from '../src/core/types.ts';
import { MOVE_PRIMITIVES } from '../src/data/enemies/move_primitives.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { isPlainObject } from '../src/storage/save_schema.ts';
import {
  SaveService,
  canonicalizeBattleStateForBoundarySave,
  createDefaultProfile,
  hydrateProfileRecord,
  isValidActiveRunRecord,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  type SerializeActiveRunInput,
} from '../src/storage/save_service.ts';
import {
  runAstGuardrailProbe,
  runSecretGuardrailProbe,
} from '../scripts/guardrail_test_harness.mjs';

const TWO_HIT_SCRIPT: ActionScript = {
  id: 'test_two_hit',
  windupMs: 80,
  dashMs: 60,
  activeMs: 200,
  recoveryMs: 100,
  isContinuousRanged: false,
  hits: [
    { t: 0, freezeMs: 30, shakePx: 2, impactFlash: false, dmgWeight: 0.5, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 120, freezeMs: 50, shakePx: 3, impactFlash: true, dmgWeight: 0.5, vfxId: 'impact_crit', sfxId: 'sword_crit' },
  ],
};

const THREE_HIT_SCRIPT: ActionScript = {
  id: 'test_three_hit',
  windupMs: 80,
  dashMs: 60,
  activeMs: 240,
  recoveryMs: 100,
  isContinuousRanged: false,
  hits: [
    { t: 0, freezeMs: 30, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 100, freezeMs: 30, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 200, freezeMs: 80, shakePx: 4, impactFlash: true, dmgWeight: 0.5, vfxId: 'impact_crit', sfxId: 'sword_crit' },
  ],
};

function makeProblem(heresyTier: 'NONE' | 'HERESY' | 'ARCH_HERESY'): MathProblem {
  return {
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    op: 'ADD',
    prompt: '6 + 9',
    displayBadge: null,
    bitWidth: null,
    inputMode: 'INTEGER',
    maxInputLength: 12,
    expectedRaw: '15',
    expectedValue: 15,
    timeLimitSec: heresyTier === 'NONE' ? 15 : 20,
    heresyTier,
    dedupKey: `FIXA:${heresyTier}`,
    operands: [6, 9],
    intermediateSteps: [15],
    termCount: 2,
    tags: {
      isChained: false,
      isDecimal: false,
      isCipher: false,
      isMod: false,
      isHeresy: heresyTier !== 'NONE',
      isArchHeresy: heresyTier === 'ARCH_HERESY',
      isRunicVeil: false,
      isUltimateChargeHeresy: false,
    },
  };
}

function makeHero(overrides?: Partial<Parameters<typeof createCombatant>[0]>) {
  const sword = getWeaponById('sword');
  return createCombatant({
    id: 'hero_fix_a',
    name: 'Vagrant Bladesman',
    role: 'HERO',
    heroId: 'vagrant_bladesman',
    maxHp: 100,
    hp: 100,
    atk: 30,
    def: 10,
    res: 10,
    spd: 110,
    weapons: [
      {
        weaponId: 'sword',
        damageType: 'PHYSICAL',
        actionScript: THREE_HIT_SCRIPT,
        critActionScript: THREE_HIT_SCRIPT,
        grazeActionScript: sword.grazeScript,
        whiffActionScript: sword.whiffScript,
        backlashActionScript: sword.backlashScript,
      },
    ],
    ...overrides,
  });
}

function makeBoss(overrides?: Partial<Parameters<typeof createCombatant>[0]>) {
  return createCombatant({
    id: 'boss_fix_a',
    name: 'Executioner Vane',
    role: 'PURSUER',
    rank: 'CHAMPION',
    maxHp: 500,
    hp: 500,
    atk: 30,
    def: 10,
    res: 10,
    spd: 90,
    maxGuardStacks: 6,
    movePool: [MOVE_PRIMITIVES.ironSlash],
    ultimateMove: MOVE_PRIMITIVES.championJudgment,
    ...overrides,
  });
}

function saveRun(state: BattleState, overrides?: Partial<SerializeActiveRunInput>) {
  return serializeBattleStateToActiveRun({
    state,
    checkpointKind: 'TURN_BOUNDARY',
    savedAtMs: 1_760_000_000_000,
    runicGoldEarned: 50,
    remainingRedraws: 2,
    maxRerolls: 1,
    maxSkips: 1,
    ...overrides,
  });
}

describe('P0-1: Structural Mid-Turn TURN_BOUNDARY Canonicalization', () => {
  it('finalizes VERDICT_HOLD backlash and partial ACTION_CINEMATIC via dispatch with zero save-scum or dropped pendingResolution', () => {
    const hero = makeHero({ hp: 100, combo: 5 });
    const boss = makeBoss({ hp: 500 });
    let st = createBattleState({
      phase: 'WEAPON_SWAP',
      wave: 10,
      player: hero,
      enemy: boss,
      activeActorId: hero.id,
      rngSeed: 10101,
      activeVerbs: { rerolls: 0, skips: 0 },
      applyWaveStartHooks: false,
    });
    st = dispatch(st, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: '999', elapsedSec: st.activeProblem!.timeLimitSec * 0.95 }).nextState;
    expect(st.phase).toBe('VERDICT_HOLD');
    expect(st.pendingResolution?.resolution.kind).toBe('PLAYER_BACKLASH');
    expect(st.player.hp).toBe(100);

    const record = saveRun(st);
    expect(isValidActiveRunRecord(record)).toBe(true);
    expect(record.hero.hp).toBeLessThan(100);
    expect(record.hero.combo).toBe(0);
    expect(record.lockedProblemSeed).toBeNull();
    expect(record.resumeAnchor).toBe('TURN_BOUNDARY');

    const resumed = resumeBattleStateFromActiveRun({ record, heroTemplate: hero, enemyTemplate: boss });
    expect(resumed.phase).toBe('TURN_STEP');
    expect(resumed.player.hp).toBe(record.hero.hp);
    expect(resumed.player.combo).toBe(0);

    let fatalSt = createBattleState({
      phase: 'WEAPON_SWAP',
      wave: 10,
      player: makeHero({ hp: 5 }),
      enemy: boss,
      activeActorId: hero.id,
      rngSeed: 20202,
      activeVerbs: { rerolls: 0, skips: 0 },
      applyWaveStartHooks: false,
    });
    fatalSt = dispatch(fatalSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    fatalSt = dispatch(fatalSt, { type: 'SUBMIT_SOLVE', rawInput: '999', elapsedSec: fatalSt.activeProblem!.timeLimitSec * 0.95 }).nextState;
    expect(fatalSt.phase).toBe('VERDICT_HOLD');

    const canonicalDead = canonicalizeBattleStateForBoundarySave(fatalSt);
    expect(canonicalDead.anchor).toBe('DELETE_ACTIVE_RUN');
    expect(canonicalDead.state.player.hp).toBe(0);
    expect(() => saveRun(fatalSt)).toThrow();

    let partialSt = createBattleState({
      phase: 'WEAPON_SWAP',
      wave: 30,
      player: makeHero({ atk: 200 }),
      enemy: makeBoss({ hp: 320, maxHp: 1000, def: 0 }),
      activeActorId: hero.id,
      rngSeed: 30303,
      applyWaveStartHooks: false,
    });
    partialSt = dispatch(partialSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    partialSt = dispatch(partialSt, { type: 'SUBMIT_SOLVE', rawInput: partialSt.activeProblem!.expectedRaw, elapsedSec: 0.5 }).nextState;
    partialSt = dispatch(partialSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    partialSt = dispatch(partialSt, { type: 'COMMIT_HIT_GATE', hitIndex: 0 }).nextState;
    expect(partialSt.pendingResolution?.committedHitCount).toBe(1);

    const expectedUninterrupted = dispatch(partialSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    const canonicalPartial = canonicalizeBattleStateForBoundarySave(partialSt);
    expect(canonicalPartial.state.enemy.hp).toBe(expectedUninterrupted.enemy.hp);
    expect(canonicalPartial.state.enemy.desperationTriggered).toBe(true);
    expect(canonicalPartial.anchor).toBe('TURN_BOUNDARY');

    let lethalR30 = createBattleState({
      phase: 'WEAPON_SWAP',
      wave: 30,
      player: makeHero({ atk: 500 }),
      enemy: makeBoss({ rank: 'PINNACLE', hp: 50, maxHp: 1000, def: 0 }),
      activeActorId: hero.id,
      rngSeed: 40404,
      applyWaveStartHooks: false,
    });
    lethalR30 = dispatch(lethalR30, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    lethalR30 = dispatch(lethalR30, { type: 'SUBMIT_SOLVE', rawInput: lethalR30.activeProblem!.expectedRaw, elapsedSec: 0.5 }).nextState;
    const canonicalR30 = canonicalizeBattleStateForBoundarySave(lethalR30);
    expect(canonicalR30.anchor).toBe('R30_OUTRO_PENDING');
    expect(canonicalR30.state.enemy.hp).toBe(0);

    const savedR30 = saveRun(lethalR30, { runicGoldEarned: 300 });
    expect(savedR30.resumeAnchor).toBe('R30_OUTRO_PENDING');
    expect(savedR30.enemy).toBeNull();
  });

  it('canonicalizes non-lethal DOT_TICK and WEAPON_SWAP without double-turn, double-tick, or dropping Crown bonus turns', () => {
    const heroBase = makeHero({ hp: 30, maxHp: 100, relicIds: ['crown_of_stolen_hours'] });
    const burningHero = applyStatus(heroBase, 'blaze', { stacks: 1, flatDamagePerStack: 10, sourceRole: 'PURSUER' }).unit;
    const boss = makeBoss({ spd: 80 });

    let st = createBattleState({ phase: 'TURN_STEP', player: burningHero, enemy: boss, rngSeed: 50505, applyWaveStartHooks: false });
    st = dispatch(st, { type: 'STEP_TURN' }).nextState;
    expect(st.phase).toBe('DOT_TICK');
    expect(st.activeActorId).toBe(burningHero.id);
    expect(st.consecutiveActorTurns).toBe(1);

    const saved = saveRun(st);
    expect(saved.lockedProblemSeed).not.toBeNull();
    expect(saved.queuedBonusTurnActorId).toBe(burningHero.id);
    expect(saved.hero.crownUsed).toBe(true);
    expect(saved.consecutiveActorTurns).toBe(1);

    const resumed = resumeBattleStateFromActiveRun({ record: saved, heroTemplate: heroBase, enemyTemplate: boss });
    expect(resumed.phase).toBe('PLAYER_TURN');
    expect(resumed.activeProblem).not.toBeNull();
    expect(resumed.consecutiveActorTurns).toBe(1);
    expect(resumed.queuedBonusTurnActorId).toBe(burningHero.id);
    expect(resumed.player.hp).toBe(saved.hero.hp);

    let swapSt = createBattleState({ phase: 'TURN_STEP', player: makeHero({ hp: 90 }), enemy: boss, rngSeed: 60606, applyWaveStartHooks: false });
    swapSt = dispatch(swapSt, { type: 'STEP_TURN' }).nextState;
    swapSt = dispatch(swapSt, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(swapSt.phase).toBe('WEAPON_SWAP');
    const savedSwap = saveRun(swapSt);
    const resumedSwap = resumeBattleStateFromActiveRun({ record: savedSwap, heroTemplate: heroBase, enemyTemplate: boss });
    expect(resumedSwap.phase).toBe('PLAYER_TURN');
    expect(resumedSwap.lockedProblemSeed).not.toBeNull();
    expect(resumedSwap.consecutiveActorTurns).toBe(1);
  });
});

describe('P1-1..P1-6: Economy Banking Cap, Endless Cycles, Torpor Heresy, Corridor Edicts & Stairs', () => {
  it('P1-1: caps Easy wave pre-banking at 0.75x, adds Endless duplicate Relic +100 RG, enforces monotonic lastPaidRound, and exposes debriefDeltaRg', async () => {
    expect(computeWaveBaseGoldPayout(1, 0, 'EASY')).toBe(6);
    expect(computeWaveBaseGoldPayout(5, 4, 'EASY')).toBe(36);
    expect(computeWaveBaseGoldPayout(30, 29, 'EASY')).toBe(124);
    expect(computeWaveBaseGoldPayout(30, 29, 'NIGHTMARE')).toBe(166);
    expect(computeWaveBaseGoldPayout(40, 39, 'HARD', ENDLESS_DUPLICATE_RELIC_RG)).toBe(188);
    expect(computeWaveBaseGoldPayout(40, 40, 'HARD', ENDLESS_DUPLICATE_RELIC_RG)).toBe(0);

    const easyDebrief = computeDebriefPayoutBreakdown(166, 'EASY', []);
    expect(easyDebrief.preBankedGold).toBe(124);
    expect(easyDebrief.totalRg).toBe(125);
    expect(easyDebrief.debriefDeltaRg).toBe(1);

    const nmDebrief = computeDebriefPayoutBreakdown(166, 'NIGHTMARE', ['blood_tithe']);
    expect(nmDebrief.preBankedGold).toBe(166);
    expect(nmDebrief.totalRg).toBe(Math.round(166 * 2.0 * 1.4));
    expect(nmDebrief.debriefDeltaRg).toBe(nmDebrief.totalRg - 166);

    const service = new SaveService({ idbFactory: null });
    const easyState = createBattleState({ phase: 'TURN_STEP', difficulty: 'EASY', wave: 5, player: makeHero(), enemy: makeBoss(), applyWaveStartHooks: false });
    const easyRun = saveRun(easyState, { runicGoldEarned: 0 });
    const easyCommit = await service.commitWaveClearAnchor(5, 'WAVE_CLEARED_DRAFT', easyRun);
    expect(easyCommit.goldBanked).toBe(36);
    expect(easyCommit.profile.runicGold).toBe(36);
    expect(easyCommit.activeRun.lastPaidRound).toBe(5);

    const redrawResave = saveRun(easyState, {
      checkpointKind: 'WAVE_VICTORY',
      runicGoldEarned: 36,
      remainingRedraws: 1,
      lastPaidRound: 0,
      previousLastPaidRound: 5,
    });
    expect(redrawResave.lastPaidRound).toBe(5);

    const endlessService = new SaveService({ idbFactory: null });
    const r40State = createBattleState({
      phase: 'TURN_STEP',
      realm: 'OVERWORLD',
      difficulty: 'HARD',
      wave: 40,
      isEndless: true,
      player: makeHero({ relicIds: ['iron_pendulum'] }),
      enemy: makeBoss(),
      applyWaveStartHooks: false,
    });
    const r40Run = saveRun(r40State, { runicGoldEarned: 0, lastPaidRound: 39 });
    const r40First = await endlessService.commitWaveClearAnchor(40, 'WAVE_CLEARED_DRAFT', r40Run);
    expect(r40First.goldBanked).toBe(88 + ENDLESS_DUPLICATE_RELIC_RG);
    const r40Dup = await endlessService.commitWaveClearAnchor(40, 'WAVE_CLEARED_DRAFT', { ...r40Run, lastPaidRound: 0 });
    expect(r40Dup.goldBanked).toBe(0);
    expect(r40Dup.activeRun.lastPaidRound).toBe(40);
  });

  it('P1-2: computes infinite 1-based getDisplayEndlessCycle and binds the_hunt_continues strictly to clearedRound60', () => {
    expect([1, 30, 31, 60, 61, 91, 121, 151].map(getDisplayEndlessCycle)).toEqual([1, 1, 2, 2, 3, 4, 5, 6]);

    const r60Cleared = createDefaultCareerMilestones();
    r60Cleared.bestCycleOW = getDisplayEndlessCycle(60);
    r60Cleared.flags.clearedRound60 = true;
    const evalR60 = evaluateCareerSeals(r60Cleared, 1_000);
    expect(evalR60.newlyUnlocked).toContain('the_hunt_continues');
    expect(evalR60.newlyUnlocked).not.toContain('blood_moon_witness');

    const r61NoFlag = createDefaultCareerMilestones();
    r61NoFlag.bestCycleOW = getDisplayEndlessCycle(61);
    r61NoFlag.bestCycleNC = getDisplayEndlessCycle(61);
    const evalR61 = evaluateCareerSeals(r61NoFlag, 2_000);
    expect(evalR61.newlyUnlocked).toContain('blood_moon_witness');
    expect(evalR61.newlyUnlocked).toContain('ashen_eclipse_witness');
    expect(evalR61.newlyUnlocked).not.toContain('the_hunt_continues');
  });

  it('P1-4: makes Torpor-guaranteed Heresy Crits undodgeable at Normal and Graze timing', () => {
    const hero = makeHero();
    const torpidEvasive = applyStatus(makeBoss({ agility: 10, extraDodgeChance: 1.0, dodgeCapBonus: 0.4 }), 'torpor').unit;
    const timelineCtx = { player: hero, enemy: torpidEvasive, lastActorId: null, consecutiveActorTurns: 0, queuedBonusTurnActorId: null };

    for (const elapsedSec of [10.0, 19.0]) {
      for (let seed = 1; seed <= 15; seed += 1) {
        const res = precomputePlayerTurn({
          actor: hero,
          target: torpidEvasive,
          problem: makeProblem('HERESY'),
          rawInput: '15',
          elapsedSec,
          timedOut: false,
          edictIds: [],
          rng: new SeededRng(seed),
          timelineCtx,
          actorIsPlayerSlot: true,
        });
        expect(res.resolution.isCrit).toBe(true);
        expect(res.resolution.undodgeable).toBe(true);
        expect(res.resolution.dodged).toBe(false);
        expect(res.resolution.totalDamage).toBeGreaterThan(0);
      }
    }
  });

  it('P1-5: preserves Edict of Titans buffs on Milestone enemies when resuming CORRIDOR_ENTRY with enemy=null', () => {
    const hero = makeHero();
    const bossTemplate = makeBoss({ maxHp: 400, hp: 400, maxGuardStacks: 6 });
    const state = createBattleState({ phase: 'CORRIDOR', wave: 10, edictIds: ['edict_of_titans'], player: hero, enemy: bossTemplate });
    const record = saveRun(state, { checkpointKind: 'CORRIDOR_ENTRY', runicGoldEarned: 100 });
    expect(record.enemy).toBeNull();

    const resumed = resumeBattleStateFromActiveRun({ record, heroTemplate: hero, enemyTemplate: bossTemplate });
    expect(resumed.phase).toBe('CORRIDOR');
    expect(resumed.enemy.maxHp).toBe(500);
    expect(resumed.enemy.hp).toBe(500);
    expect(resumed.enemy.maxGuardStacks).toBe(8);
    expect(resumed.enemy.guardStacks).toBe(8);
    expect(resumed.enemy.guard).toBe(800);

    const idempotent = applyEnemyWaveStartHooks(resumed.enemy, ['edict_of_titans']);
    expect(idempotent.maxHp).toBe(500);
    expect(idempotent.maxGuardStacks).toBe(8);
  });

  it('P1-6: makes COMPLETE_STAIRS the sole owner of staircase wave transitions and wave-clear heal', () => {
    const hero = makeHero({ hp: 60, maxHp: 120, ownedSigils: { covenant_leech_2: 1 } });
    const w11Enemy = makeBoss({ id: 'w11_enemy', rank: 'REGULAR', maxGuardStacks: 0 });
    const rewardState = createBattleState({
      phase: 'REWARD_MODAL',
      wave: 10,
      player: hero,
      enemy: makeBoss({ id: 'w10_boss' }),
      applyWaveStartHooks: false,
    });

    const atStairs = dispatch(rewardState, { type: 'COMPLETE_REWARD_MODAL', useStairs: true, nextEnemy: w11Enemy }).nextState;
    expect(atStairs.phase).toBe('STAIRS');
    expect(atStairs.wave).toBe(10);
    expect(atStairs.player.hp).toBe(60);

    const afterStairs = dispatch(atStairs, { type: 'COMPLETE_STAIRS', nextEnemy: w11Enemy }).nextState;
    expect(afterStairs.phase).toBe('CORRIDOR');
    expect(afterStairs.wave).toBe(11);
    expect(afterStairs.enemy.id).toBe('w11_enemy');
    expect(afterStairs.player.hp).toBe(66);
  });
});

describe('P1-7 & P1-8: Direct Hydration Sanitization, Strict isPlainObject & AST Guardrail Closure', () => {
  it('P1-7: sanitizes prototype-pollution keys directly in hydrateProfileRecord and rejects non-plain objects in isPlainObject', () => {
    class CustomBox {
      x = 1;
    }
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject(new Map())).toBe(false);
    expect(isPlainObject(new Set())).toBe(false);
    expect(isPlainObject(/abc/)).toBe(false);
    expect(isPlainObject(new CustomBox())).toBe(false);

    const poisonedRaw = JSON.parse(
      JSON.stringify(createDefaultProfile()).replace('{', '{"__proto__":{"polluted":true},'),
    ) as Record<string, unknown>;
    poisonedRaw['equippedCharacterSkinByHero'] = JSON.parse(
      '{"__proto__":"evil","constructor":"evil","prototype":"evil","vagrant_bladesman":"alden_asc"}',
    );
    poisonedRaw['equippedWeaponSkinsByHero'] = JSON.parse('{"__proto__":["evil"],"spellblade_heretic":["sword_a","tome_b"]}');
    poisonedRaw['seenBossIntros'] = JSON.parse('{"__proto__":true,"constructor":true,"malakor":true}');
    (poisonedRaw['careerMilestones'] as Record<string, unknown>)['sealUnlockedAt'] = JSON.parse('{"__proto__":999,"boss_kill_malakor":1234}');
    poisonedRaw['stats'] = JSON.parse(
      '{"__proto__":{"runsStarted":99},"overworld":{"__proto__":1,"runsStarted":4},"nethercore":{"constructor":2,"runsStarted":2}}',
    );

    const hydrated = hydrateProfileRecord(poisonedRaw as unknown as ReturnType<typeof createDefaultProfile>);
    expect(Object.prototype.hasOwnProperty.call(hydrated, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hydrated.equippedCharacterSkinByHero, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hydrated.equippedCharacterSkinByHero, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hydrated.equippedCharacterSkinByHero, 'prototype')).toBe(false);
    expect(hydrated.equippedCharacterSkinByHero).toEqual({ vagrant_bladesman: 'alden_asc' });
    expect(hydrated.equippedWeaponSkinsByHero).toEqual({ spellblade_heretic: ['sword_a', 'tome_b'] });
    expect(hydrated.seenBossIntros).toEqual({ malakor: true });
    expect(hydrated.careerMilestones.sealUnlockedAt).toEqual({ boss_kill_malakor: 1234 });
    expect(Object.prototype.hasOwnProperty.call(hydrated.stats, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hydrated.stats.overworld, '__proto__')).toBe(false);
    expect(hydrated.stats.overworld.runsStarted).toBe(4);
    expect(hydrated.stats.nethercore.runsStarted).toBe(2);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('P1-8: catches destructuring bypasses, aliased Function/document.write, computed access, .constructor, C0/concat javascript:, non-literal import, and Stripe secret prefixes', () => {
    const probeSource = [
      'const { eval: r, setTimeout: s, localStorage: l, AudioContext: a } = globalThis;',
      'const F = Function; new F("return 1");',
      'const d = document; d.write("x");',
      'const { writeln } = document;',
      'const ev = window["ev" + "al"];',
      'const af = (async () => {}).constructor("return 1");',
      'const u1 = "\\u0001javascript:alert(1)";',
      'const u2 = "java" + "script:void(0)";',
      'async function dyn(x: string) {',
      '  await import(x);',
      '  await import(`./dev/${x}`);',
      '  return import.meta.glob("./dev/*.ts");',
      '}',
      'void [r, s, l, a, writeln, ev, af, u1, u2, dyn];',
    ].join('\n');

    const astViolations = runAstGuardrailProbe(probeSource, 'src/probe.ts');
    const rules = astViolations.map((v) => v.rule);
    expect(rules).toContain('NO_RAW_TIMERS');
    expect(rules).toContain('NO_WEB_STORAGE');
    expect(rules).toContain('AUDIO_API_CONFINEMENT');
    expect(rules.filter((r) => r === 'NO_DYNAMIC_CODE_EXEC').length).toBeGreaterThanOrEqual(8);
    expect(rules.filter((r) => r === 'NO_PROD_DEVLAB_IMPORT').length).toBeGreaterThanOrEqual(3);

    const secretViolations = runSecretGuardrailProbe(
      ['const a = "' + 'sk' + '_live_abc123";', 'const b = "' + 'sk' + '_test_xyz789";'].join('\n'),
      'tests/secret_probe.txt',
    );
    expect(secretViolations).toHaveLength(2);
    expect(secretViolations.every((v) => v.rule === 'NO_HARDCODED_SECRETS')).toBe(true);
  });
});

describe('Block 4: TurnResolution Provenance & P2 Combat Cleanups', () => {
  it('populates heresyTier, weaponId, and switchedWeaponThisTurn on player turns and null/NONE/false on enemy turns', () => {
    const sword = getWeaponById('sword');
    const tome = getWeaponById('tome');
    const hybridWeapons: readonly WeaponSlotConfig[] = [
      { weaponId: 'sword', damageType: 'PHYSICAL', actionScript: sword.normalScript },
      { weaponId: 'tome', damageType: 'MAGIC', actionScript: tome.normalScript },
    ];
    const swappedHybrid = {
      ...makeHero({ heroId: 'spellblade_heretic', weapons: hybridWeapons, activeWeaponSlot: 1 }),
      switchedWeaponThisTurn: true,
    };
    const boss = makeBoss();
    const timelineCtx = { player: swappedHybrid, enemy: boss, lastActorId: null, consecutiveActorTurns: 0, queuedBonusTurnActorId: null };

    const archHit = precomputePlayerTurn({
      actor: swappedHybrid,
      target: boss,
      problem: makeProblem('ARCH_HERESY'),
      rawInput: '15',
      elapsedSec: 1.0,
      timedOut: false,
      edictIds: [],
      rng: new SeededRng(11),
      timelineCtx,
      actorIsPlayerSlot: true,
    });
    expect(archHit.resolution.heresyTier).toBe('ARCH_HERESY');
    expect(archHit.resolution.weaponId).toBe('tome');
    expect(archHit.resolution.switchedWeaponThisTurn).toBe(true);

    const whiff = precomputePlayerTurn({
      actor: swappedHybrid,
      target: boss,
      problem: makeProblem('HERESY'),
      rawInput: '999',
      elapsedSec: 2.0,
      timedOut: false,
      edictIds: [],
      rng: new SeededRng(12),
      timelineCtx,
      actorIsPlayerSlot: true,
    });
    expect(whiff.resolution.kind).toBe('PLAYER_WHIFF');
    expect(whiff.resolution.heresyTier).toBe('HERESY');
    expect(whiff.resolution.weaponId).toBe('tome');
    expect(whiff.resolution.switchedWeaponThisTurn).toBe(true);

    const enemyTurn = precomputeEnemyTurn({
      enemy: boss,
      player: swappedHybrid,
      edictIds: [],
      rng: new SeededRng(13),
      queuedBonusTurnActorId: null,
    });
    expect(enemyTurn.resolution.heresyTier).toBe('NONE');
    expect(enemyTurn.resolution.weaponId).toBeNull();
    expect(enemyTurn.resolution.switchedWeaponThisTurn).toBe(false);
  });

  it('tracks titansBurstDamage separately, enforces strict COMMIT_HIT_GATE order, fixes Bulwark partial-ward, and clears desperationSurgePending on Ultimate Charge', () => {
    const hero = makeHero({ atk: 30 });
    const lowGuardBoss = makeBoss({ maxHp: 500, hp: 500, guard: 40, maxGuardStacks: 6 });

    let noTitansSt = createBattleState({
      phase: 'WEAPON_SWAP',
      edictIds: ['soul_bleed'],
      player: hero,
      enemy: lowGuardBoss,
      activeActorId: hero.id,
      rngSeed: 70707,
      applyWaveStartHooks: false,
    });
    noTitansSt = dispatch(noTitansSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    noTitansSt = dispatch(noTitansSt, { type: 'SUBMIT_SOLVE', rawInput: noTitansSt.activeProblem!.expectedRaw, elapsedSec: 0.5 }).nextState;
    expect(noTitansSt.pendingResolution?.resolution.guardBroken).toBe(true);
    expect(noTitansSt.pendingResolution?.resolution.bonusTrueDamage).toBe(15);
    expect(noTitansSt.pendingResolution?.resolution.titansBurstDamage).toBe(0);
    noTitansSt = dispatch(noTitansSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;

    const outOfOrder = dispatch(noTitansSt, { type: 'COMMIT_HIT_GATE', hitIndex: 2 });
    expect(outOfOrder.nextState.pendingResolution?.committedHitCount).toBe(0);
    expect(outOfOrder.events).toHaveLength(0);

    const hit0 = dispatch(noTitansSt, { type: 'COMMIT_HIT_GATE', hitIndex: 0 });
    expect(hit0.nextState.pendingResolution?.committedHitCount).toBe(1);

    const finished = dispatch(hit0.nextState, { type: 'COMPLETE_ACTION_CINEMATIC' });
    const breakEvt = finished.events.find((e) => e.type === 'GUARD_BROKEN');
    expect(breakEvt).toBeDefined();
    expect(breakEvt && breakEvt.type === 'GUARD_BROKEN' ? breakEvt.titansBurstDamage : -1).toBe(0);

    const warden = {
      ...makeHero({ heroId: 'bastion_warden', maxHp: 135, hp: 100, def: 0, res: 0, shield: 0, goldenWardHits: 1 }),
      bulwarkPrimed: true,
    };
    const twoHitFoe = makeBoss({
      atk: 40,
      movePool: [{ id: 'two_hit_strike', name: 'Twin Cleave', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: TWO_HIT_SCRIPT }],
    });
    const wardRes = precomputeEnemyTurn({
      enemy: twoHitFoe,
      player: warden,
      edictIds: [],
      rng: new SeededRng(10),
      queuedBonusTurnActorId: null,
    });
    expect(wardRes.resolution.hits[0]?.isImmune).toBe(true);
    expect(wardRes.resolution.hits[1]?.isImmune).toBe(false);
    expect(wardRes.resolution.hits[1]?.damage).toBe(10);
    expect(wardRes.resolvedPlayer.hp).toBe(90);
    expect(wardRes.resolvedPlayer.shield).toBe(10);
    expect(wardRes.resolvedPlayer.bulwarkPrimed).toBe(false);

    const chargingBoss = makeBoss({
      hp: 100,
      maxHp: 500,
      ultimateCounter: 3,
      chargingUltimate: false,
      desperationTriggered: true,
      desperationSurgePending: true,
    });
    const chargeSt = createBattleState({
      phase: 'DOT_TICK',
      player: hero,
      enemy: chargingBoss,
      activeActorId: chargingBoss.id,
      rngSeed: 80808,
      applyWaveStartHooks: false,
    });
    const chargeOut = dispatch(chargeSt, { type: 'RESOLVE_DOT_TICK' });
    expect(chargeOut.nextState.phase).toBe('ACTION_CINEMATIC');
    expect(chargeOut.nextState.enemy.chargingUltimate).toBe(true);
    expect(chargeOut.nextState.enemy.desperationSurgePending).toBe(false);
    expect(chargeOut.events.some((e) => e.type === 'BOSS_DESPERATION_SURGE')).toBe(true);
    expect(chargeOut.events.some((e) => e.type === 'ULTIMATE_CHARGE_STARTED')).toBe(true);
  });
});
