import { describe, expect, it } from 'vitest';
import { createBattleState, createCombatant, dispatch } from '../src/core/combat/combat_engine.ts';
import { resolveDotTick } from '../src/core/combat/dot_tick.ts';
import { planEnemyTurn } from '../src/core/combat/enemy_ai.ts';
import { precomputeEnemyTurn } from '../src/core/combat/enemy_resolver.ts';
import { applyStatus, isInDesperation } from '../src/core/combat/statuses.ts';
import { applyMilestoneGuardDamage, precomputePlayerTurn } from '../src/core/combat/turn_resolver.ts';
import { generateProblem } from '../src/core/math/math_engine.ts';
import {
  createTrialLedger,
  recordTrialAttempt,
  resolveTrialLedgerStatus,
  summarizeTrialLedger,
} from '../src/core/progression/analytics.ts';
import {
  DIFFICULTY_RG_MULTIPLIERS,
  ENDLESS_DUPLICATE_RELIC_RG,
  RUN_OUTCOMES,
  computeDebriefPayoutBreakdown,
  computeWaveBaseGoldPayout,
  computeWaveRunicGoldPayout,
  isNightmareUnlocked,
  resolveMilestoneRelicDrop,
  type RunOutcome,
} from '../src/core/progression/economy.ts';
import { SeededRng } from '../src/core/rng.ts';
import type { DifficultyId, EdictId, MathProblem, RealmId } from '../src/core/types.ts';
import { MOVE_PRIMITIVES } from '../src/data/enemies/move_primitives.ts';
import { createWaveEnemyStub, getGuardStacksForWave } from '../src/data/enemies/scaling_curves.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import {
  isValidActiveRunRecord,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
} from '../src/storage/save_service.ts';

function makeProblem(heresyTier: 'NONE' | 'HERESY' | 'ARCH_HERESY'): MathProblem {
  return {
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    op: 'ADD',
    prompt: '7 + 8',
    displayBadge: null,
    bitWidth: null,
    inputMode: 'INTEGER',
    maxInputLength: 12,
    expectedRaw: '15',
    expectedValue: 15,
    timeLimitSec: heresyTier === 'NONE' ? 15 : 20,
    heresyTier,
    dedupKey: `TEST:${heresyTier}`,
    operands: [7, 8],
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

function makeChampion(overrides?: Partial<Parameters<typeof createCombatant>[0]>) {
  return createCombatant({
    id: 'champ_boss',
    name: 'Executioner Vane',
    role: 'PURSUER',
    rank: 'CHAMPION',
    maxHp: 1000,
    hp: 1000,
    atk: 40,
    def: 10,
    res: 10,
    spd: 100,
    maxGuardStacks: 6,
    movePool: [MOVE_PRIMITIVES.crimsonSiphon],
    ultimateMove: MOVE_PRIMITIVES.championJudgment,
    ...overrides,
  });
}

describe('Pass 1F-1 Item 1: Nightmare 2.00x RG, per-realm Hard R30 unseal, and compact-digit math', () => {
  it('uses 2.00x Nightmare multiplier and enforces per-realm Hard R30 Nightmare unlock', () => {
    expect(DIFFICULTY_RG_MULTIPLIERS.NIGHTMARE).toBe(2.0);
    expect(computeWaveRunicGoldPayout({ wave: 1, difficulty: 'NIGHTMARE', edictIds: [] }).totalRg).toBe(16);
    expect(computeWaveRunicGoldPayout({ wave: 30, difficulty: 'NIGHTMARE', edictIds: [] }).totalRg).toBe(332);
    expect(
      computeWaveRunicGoldPayout({ wave: 30, difficulty: 'NIGHTMARE', edictIds: ['blood_tithe'] }).totalRg,
    ).toBe(Math.round(166 * 2.0 * 1.4));

    expect(isNightmareUnlocked('OVERWORLD', { clearedHardOverworld: false, clearedHardNethercore: false })).toBe(false);
    expect(isNightmareUnlocked('OVERWORLD', { clearedHardOverworld: true, clearedHardNethercore: false })).toBe(true);
    expect(isNightmareUnlocked('NETHERCORE', { clearedHardOverworld: true, clearedHardNethercore: false })).toBe(false);
    expect(isNightmareUnlocked('NETHERCORE', { clearedHardOverworld: false, clearedHardNethercore: true })).toBe(true);
    expect(isNightmareUnlocked('OVERWORLD', { clearedHardOverworld: false, clearedHardNethercore: true })).toBe(false);
  });

  it('keeps Overworld Nightmare math on 3-digit ×/÷ chains and Hard+ chains without pure +/- slogs', () => {
    const rng = new SeededRng(262626);
    let sawFourTerm = false;
    let sawThreeDigitMulDiv = false;
    for (let i = 0; i < 200; i += 1) {
      const p = generateProblem({ realm: 'OVERWORLD', difficulty: 'NIGHTMARE', rng });
      expect(p.expectedValue).toBeGreaterThan(0);
      expect(/[×÷%]/.test(p.prompt)).toBe(true);
      for (const step of p.intermediateSteps) expect(step).toBeGreaterThan(0);
      if (p.tags.isChained) {
        expect(p.termCount).toBeGreaterThanOrEqual(3);
        expect(p.termCount).toBeLessThanOrEqual(5);
        if (p.termCount >= 4) sawFourTerm = true;
        if (p.operands.some((o) => o >= 100 && o <= 999)) sawThreeDigitMulDiv = true;
        for (const operand of p.operands) expect(operand).toBeLessThanOrEqual(999);
      }
    }
    expect(sawFourTerm).toBe(true);
    expect(sawThreeDigitMulDiv).toBe(true);
  });
});

describe('Pass 1F-1 Item 2: Heresy Crit undodgeable bypass', () => {
  it('bypasses 10-pip Agility dodge on Heresy Crits while keeping normal Crits and non-Crit Heresy dodgeable', () => {
    const hero = createCombatant({
      id: 'hero',
      name: 'Vagrant',
      role: 'HERO',
      heroId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 30,
      def: 10,
      res: 10,
      spd: 110,
    });
    const evasiveEnemy = createCombatant({
      id: 'evasive',
      name: 'Phantom',
      role: 'PURSUER',
      rank: 'REGULAR',
      maxHp: 500,
      atk: 20,
      def: 10,
      res: 10,
      spd: 100,
      agility: 10,
      extraDodgeChance: 1.0,
      dodgeCapBonus: 0.4,
    });
    const timelineCtx = {
      player: hero,
      enemy: evasiveEnemy,
      lastActorId: null,
      consecutiveActorTurns: 0,
      queuedBonusTurnActorId: null,
    };

    for (const tier of ['HERESY', 'ARCH_HERESY'] as const) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const res = precomputePlayerTurn({
          actor: hero,
          target: evasiveEnemy,
          problem: makeProblem(tier),
          rawInput: '15',
          elapsedSec: 1.0,
          timedOut: false,
          edictIds: [],
          rng: new SeededRng(seed),
          timelineCtx,
          actorIsPlayerSlot: true,
        });
        expect(res.resolution.verdict).toBe('CRIT');
        expect(res.resolution.undodgeable).toBe(true);
        expect(res.resolution.dodged).toBe(false);
        expect(res.resolution.totalDamage).toBeGreaterThan(0);
        expect(res.resolvedEnemy.agility).toBe(10);
      }
    }

    let normalCritDodged = 0;
    let heresyNormalDodged = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const normalCrit = precomputePlayerTurn({
        actor: hero,
        target: evasiveEnemy,
        problem: makeProblem('NONE'),
        rawInput: '15',
        elapsedSec: 1.0,
        timedOut: false,
        edictIds: [],
        rng: new SeededRng(seed),
        timelineCtx,
        actorIsPlayerSlot: true,
      });
      expect(normalCrit.resolution.verdict).toBe('CRIT');
      expect(normalCrit.resolution.undodgeable).toBe(false);
      if (normalCrit.resolution.dodged) normalCritDodged += 1;

      const heresyNormal = precomputePlayerTurn({
        actor: hero,
        target: evasiveEnemy,
        problem: makeProblem('HERESY'),
        rawInput: '15',
        elapsedSec: 12.0,
        timedOut: false,
        edictIds: [],
        rng: new SeededRng(seed),
        timelineCtx,
        actorIsPlayerSlot: true,
      });
      expect(heresyNormal.resolution.verdict).toBe('NORMAL');
      expect(heresyNormal.resolution.undodgeable).toBe(false);
      if (heresyNormal.resolution.dodged) heresyNormalDodged += 1;
    }

    expect(normalCritDodged).toBeGreaterThan(20);
    expect(heresyNormalDodged).toBeGreaterThan(20);

    const ultRes = precomputeEnemyTurn({
      enemy: makeChampion({ chargingUltimate: true }),
      player: { ...hero, agility: 10, extraDodgeChance: 1.0, dodgeCapBonus: 0.4 },
      edictIds: [],
      rng: new SeededRng(99),
      queuedBonusTurnActorId: null,
    });
    expect(ultRes.resolution.isUltimate).toBe(true);
    expect(ultRes.resolution.undodgeable).toBe(true);
    expect(ultRes.resolution.dodged).toBe(false);
  });
});

describe('Pass 1F-1 Item 3: Permanent Boss Desperation latch, 1.0s surge flag, and save round-trip', () => {
  it('latches permanently on Champion/Pinnacle <= 30% HP, fires surge strictly once after healing 25% -> 45% HP, and ignores Regular/Titan', () => {
    const sword = getWeaponById('sword');
    const hero = createCombatant({
      id: 'hero',
      name: 'Warden',
      role: 'HERO',
      heroId: 'bastion_warden',
      maxHp: 1000,
      hp: 1000,
      atk: 80,
      def: 0,
      res: 0,
      spd: 100,
      weapons: [
        {
          weaponId: 'sword',
          damageType: 'PHYSICAL',
          actionScript: sword.normalScript,
          critActionScript: sword.critScript,
          grazeActionScript: sword.grazeScript,
        },
      ],
    });
    const siphonBoss = makeChampion({
      hp: 340,
      maxHp: 1000,
      atk: 180,
      def: 0,
      res: 0,
      shield: 0,
      movePool: [
        {
          id: 'huge_siphon',
          name: 'Crimson Drain',
          damageType: 'PHYSICAL',
          powerMult: 1.0,
          actionScript: MOVE_PRIMITIVES.crimsonSiphon.actionScript,
          effects: { siphonRatio: 0.85, selfHeal: 40 },
        },
      ],
    });

    const timelineCtx = {
      player: hero,
      enemy: siphonBoss,
      lastActorId: null,
      consecutiveActorTurns: 0,
      queuedBonusTurnActorId: null,
    };

    const hitTo25 = precomputePlayerTurn({
      actor: hero,
      target: siphonBoss,
      problem: makeProblem('NONE'),
      rawInput: '15',
      elapsedSec: 7.0,
      timedOut: false,
      edictIds: [],
      rng: new SeededRng(7),
      timelineCtx,
      actorIsPlayerSlot: true,
    });
    expect(hitTo25.resolvedEnemy.hp).toBeLessThanOrEqual(300);
    expect(hitTo25.resolvedEnemy.hp).toBeGreaterThan(0);
    expect(hitTo25.resolvedEnemy.desperationTriggered).toBe(true);
    expect(hitTo25.resolvedEnemy.desperationSurgePending).toBe(true);

    let st = createBattleState({
      phase: 'DOT_TICK',
      player: hero,
      enemy: { ...siphonBoss, hp: 250, desperationTriggered: true, desperationSurgePending: true },
      activeActorId: siphonBoss.id,
      rngSeed: 12345,
      applyWaveStartHooks: false,
    });
    const turn1 = dispatch(st, { type: 'RESOLVE_DOT_TICK' });
    expect(turn1.events.some((e) => e.type === 'BOSS_DESPERATION_SURGE')).toBe(true);
    expect(turn1.nextState.pendingResolution?.resolution.desperationSurgeTriggered).toBe(true);
    st = dispatch(turn1.nextState, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;

    expect(st.enemy.hp).toBeGreaterThan(400);
    expect(st.enemy.desperationTriggered).toBe(true);
    expect(st.enemy.desperationSurgePending).toBe(false);
    expect(isInDesperation(st.enemy)).toBe(true);

    const ccOnHealed = applyStatus({ ...st.enemy, shield: 100 }, 'stun', { sourceRole: 'HERO' });
    expect(ccOnHealed.convertedByDesperation).toBe(true);
    expect(ccOnHealed.appliedStatus).toBeNull();
    expect(ccOnHealed.tempoDelayApplied).toBe(20);
    expect(ccOnHealed.shieldShredded).toBe(20);

    const cadencePlan = planEnemyTurn({ ...st.enemy, ultimateCounter: 2, chargingUltimate: false }, new SeededRng(42));
    expect(cadencePlan.kind).toBe('BEGIN_ULTIMATE_CHARGE');

    const turn2 = dispatch(
      createBattleState({
        phase: 'DOT_TICK',
        player: hero,
        enemy: st.enemy,
        activeActorId: st.enemy.id,
        rngSeed: 54321,
        applyWaveStartHooks: false,
      }),
      { type: 'RESOLVE_DOT_TICK' },
    );
    expect(turn2.events.some((e) => e.type === 'BOSS_DESPERATION_SURGE')).toBe(false);
    expect(turn2.nextState.pendingResolution?.resolution.desperationSurgeTriggered).toBe(false);

    const dropAgain = precomputePlayerTurn({
      actor: { ...hero, atk: 250 },
      target: { ...st.enemy, hp: 450, shield: 0 },
      problem: makeProblem('NONE'),
      rawInput: '15',
      elapsedSec: 7.0,
      timedOut: false,
      edictIds: [],
      rng: new SeededRng(11),
      timelineCtx,
      actorIsPlayerSlot: true,
    });
    expect(dropAgain.resolvedEnemy.hp).toBeLessThanOrEqual(300);
    expect(dropAgain.resolvedEnemy.desperationTriggered).toBe(true);
    expect(dropAgain.resolvedEnemy.desperationSurgePending).toBe(false);

    for (const rank of ['REGULAR', 'TITAN'] as const) {
      const lowNonBoss = createCombatant({
        id: `low_${rank}`,
        name: rank,
        role: 'PURSUER',
        rank,
        maxHp: 500,
        hp: 160,
        atk: 20,
        def: 0,
        res: 0,
        spd: 90,
        maxGuardStacks: rank === 'TITAN' ? 3 : 0,
      });
      const hitLow = precomputePlayerTurn({
        actor: { ...hero, atk: 50 },
        target: lowNonBoss,
        problem: makeProblem('NONE'),
        rawInput: '15',
        elapsedSec: 7.0,
        timedOut: false,
        edictIds: [],
        rng: new SeededRng(19),
        timelineCtx,
        actorIsPlayerSlot: true,
      });
      expect(hitLow.resolvedEnemy.hp).toBeLessThanOrEqual(150);
      expect(hitLow.resolvedEnemy.desperationTriggered).toBe(false);
      expect(hitLow.resolvedEnemy.desperationSurgePending).toBe(false);
      expect(isInDesperation(hitLow.resolvedEnemy)).toBe(false);
    }
  });

  it('latches on non-lethal DOT_TICK, ignores lethal DOT_TICK, and round-trips through SaveService cleanly', () => {
    let pinnacle = createCombatant({
      id: 'pinn_1',
      name: 'Aurelius',
      role: 'PURSUER',
      rank: 'PINNACLE',
      maxHp: 1000,
      hp: 310,
      atk: 50,
      def: 10,
      res: 10,
      spd: 102,
      maxGuardStacks: 10,
      ultimateMove: MOVE_PRIMITIVES.pinnacleSingularity,
    });
    pinnacle = applyStatus(pinnacle, 'blight', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO' }).unit;

    const nonLethalTick = resolveDotTick(pinnacle);
    expect(nonLethalTick.resolution.abortedLethal).toBe(false);
    expect(nonLethalTick.unit.hp).toBe(290);
    expect(nonLethalTick.unit.desperationTriggered).toBe(true);
    expect(nonLethalTick.unit.desperationSurgePending).toBe(true);

    const lethalTick = resolveDotTick({ ...pinnacle, hp: 15 });
    expect(lethalTick.resolution.abortedLethal).toBe(true);
    expect(lethalTick.unit.hp).toBe(0);
    expect(lethalTick.unit.desperationTriggered).toBe(false);
    expect(lethalTick.unit.desperationSurgePending).toBe(false);

    const hero = createCombatant({
      id: 'hero_save',
      name: 'Hero',
      role: 'HERO',
      heroId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 25,
      def: 10,
      res: 10,
      spd: 100,
    });
    const record = serializeBattleStateToActiveRun({
      state: createBattleState({
        phase: 'TURN_STEP',
        player: hero,
        enemy: nonLethalTick.unit,
        applyWaveStartHooks: false,
      }),
      checkpointKind: 'TURN_BOUNDARY',
      savedAtMs: 1_760_000_000_000,
      runicGoldEarned: 120,
      remainingRedraws: 2,
      maxRerolls: 1,
      maxSkips: 1,
    });
    expect(record.enemy?.desperationTriggered).toBe(true);
    expect(record.enemy?.desperationSurgePending).toBe(true);
    expect(isValidActiveRunRecord(record)).toBe(true);

    const resumed = resumeBattleStateFromActiveRun({ record, heroTemplate: hero, enemyTemplate: pinnacle });
    expect(resumed.enemy.desperationTriggered).toBe(true);
    expect(resumed.enemy.desperationSurgePending).toBe(true);

    const legacyRecord = structuredClone(record);
    delete legacyRecord.enemy?.desperationTriggered;
    delete legacyRecord.enemy?.desperationSurgePending;
    expect(isValidActiveRunRecord(legacyRecord)).toBe(true);
    const resumedLegacy = resumeBattleStateFromActiveRun({
      record: legacyRecord,
      heroTemplate: hero,
      enemyTemplate: pinnacle,
    });
    expect(resumedLegacy.enemy.desperationTriggered).toBe(false);
    expect(resumedLegacy.enemy.desperationSurgePending).toBe(false);

    expect(
      isValidActiveRunRecord({
        ...record,
        enemy: { ...record.enemy!, desperationTriggered: 'yes' as unknown as boolean },
      }),
    ).toBe(false);
  });
});

describe('Pass 1F-1 Item 4: Titan Guard 3/4/4 and Milestone Guard verification', () => {
  it('enforces 3/4/4 Titan, 6/8 Champion, 10 Pinnacle, and 0 Regular Guard pips across both realms and Endless cycles', () => {
    const rng = new SeededRng(4444);
    const milestones: ReadonlyArray<readonly [number, number]> = [
      [5, 3], [10, 6], [15, 4], [20, 8], [25, 4], [30, 10],
      [35, 3], [40, 6], [45, 4], [50, 8], [55, 4], [60, 10],
    ];
    for (const realm of ['OVERWORLD', 'NETHERCORE'] as const) {
      for (const [wave, expectedGuard] of milestones) {
        expect(getGuardStacksForWave(wave)).toBe(expectedGuard);
        const enemy = createWaveEnemyStub(wave, realm, rng);
        expect(enemy.maxGuardStacks).toBe(expectedGuard);
        expect(enemy.guardStacks).toBe(expectedGuard);
        expect(enemy.guard).toBe(expectedGuard * 100);
      }
      for (const regWave of [1, 4, 11, 19, 29, 31, 44]) {
        expect(getGuardStacksForWave(regWave)).toBe(0);
        const reg = createWaveEnemyStub(regWave, realm, rng);
        expect(reg.maxGuardStacks).toBe(0);
        expect(reg.guard).toBe(0);
      }
    }

    const hero = createCombatant({
      id: 'breaker',
      name: 'Breaker',
      role: 'HERO',
      maxHp: 120,
      atk: 30,
      def: 10,
      res: 10,
      spd: 100,
    });
    const broken = applyMilestoneGuardDamage(hero, createWaveEnemyStub(5, 'OVERWORLD', rng), 300, []);
    expect(broken.guardBroken).toBe(true);
    expect(broken.target.guard).toBe(0);
    expect(broken.target.staggered).toBe(true);
  });
});

describe('Pass 1F-1 Item 5: Canonical SURRENDERED, lastPaidRound banking, Debrief breakdown, Endless Relic auto-skip & Trial Ledger', () => {
  it('exports canonical RunOutcome union and idempotent lastPaidRound wave gold banking', () => {
    const outcomes: readonly RunOutcome[] = RUN_OUTCOMES;
    expect(outcomes).toEqual(['ESCAPED', 'DEFEATED', 'SURRENDERED']);
    expect(outcomes).not.toContain('ABANDONED');
    expect(outcomes).not.toContain('ENDLESS_CONCLUDED');

    expect(computeWaveBaseGoldPayout(1, 0)).toBe(8);
    expect(computeWaveBaseGoldPayout(1, 1)).toBe(0);
    expect(computeWaveBaseGoldPayout(5, 4)).toBe(48);
    expect(computeWaveBaseGoldPayout(5, 5)).toBe(0);
    expect(computeWaveBaseGoldPayout(4, 5)).toBe(0);
    expect(computeWaveBaseGoldPayout(10, 9)).toBe(88);
    expect(computeWaveBaseGoldPayout(15, 14)).toBe(52);
    expect(computeWaveBaseGoldPayout(25, 24)).toBe(56);
    expect(computeWaveBaseGoldPayout(30, 29)).toBe(166);
    expect(computeWaveBaseGoldPayout(0, 0)).toBe(0);
  });

  it('produces ordered Debrief wax-seal breakdown matching computeWaveRunicGoldPayout 1:1', () => {
    const difficulties: readonly DifficultyId[] = ['EASY', 'MEDIUM', 'HARD', 'NIGHTMARE'];
    const edictSets: readonly (readonly EdictId[])[] = [
      [],
      ['vigil_of_the_sleepless'],
      ['blood_tithe'],
      ['blood_tithe', 'vigil_of_the_sleepless', 'trial_of_chains'],
      ['vigil_of_the_sleepless', 'vigil_of_the_sleepless', 'blood_tithe'],
    ];

    for (const difficulty of difficulties) {
      for (const edicts of edictSets) {
        const base = computeWaveBaseGoldPayout(30, 29);
        const wavePayout = computeWaveRunicGoldPayout({ wave: 30, difficulty, edictIds: edicts });
        const debrief = computeDebriefPayoutBreakdown(base, difficulty, edicts);

        expect(debrief.steps[0]?.kind).toBe('DIFFICULTY');
        expect(debrief.steps[0]?.id).toBe(difficulty);
        expect(debrief.difficultyMult).toBe(wavePayout.difficultyMult);
        expect(debrief.edictMult).toBeCloseTo(wavePayout.edictMult, 9);
        expect(debrief.totalRg).toBe(wavePayout.totalRg);
        expect(debrief.steps[debrief.steps.length - 1]?.runningTotalRg).toBe(wavePayout.totalRg);
      }
    }

    const detailed = computeDebriefPayoutBreakdown(166, 'NIGHTMARE', ['vigil_of_the_sleepless', 'blood_tithe']);
    expect(detailed.steps.map((s) => s.id)).toEqual(['NIGHTMARE', 'vigil_of_the_sleepless', 'blood_tithe']);
    expect(detailed.steps[1]?.additiveBonus).toBeCloseTo(0.1, 9);
    expect(detailed.steps[2]?.additiveBonus).toBeCloseTo(0.4, 9);
    expect(detailed.totalRg).toBe(Math.round(166 * 2.0 * 1.5));
  });

  it('auto-skips owned Endless R31+ Relics for +100 RG across both realms', () => {
    const realmFixtures: ReadonlyArray<{
      readonly realm: RealmId;
      readonly owned:
        | readonly ['iron_pendulum', 'quicksilver_spur', 'crown_of_stolen_hours']
        | readonly ['voltaic_censer', 'automatons_heart', 'oracles_halting_seal'];
    }> = [
      { realm: 'OVERWORLD', owned: ['iron_pendulum', 'quicksilver_spur', 'crown_of_stolen_hours'] },
      { realm: 'NETHERCORE', owned: ['voltaic_censer', 'automatons_heart', 'oracles_halting_seal'] },
    ];

    for (const fixture of realmFixtures) {
      for (const wave of [40, 50, 60]) {
        const res = resolveMilestoneRelicDrop({
          realm: fixture.realm,
          wave,
          ownedRelicIds: fixture.owned,
          keepRunningEndless: true,
        });
        expect(res.grantedRelic).toBeNull();
        expect(res.skipRelicModal).toBe(true);
        expect(res.duplicateGoldBonus).toBe(ENDLESS_DUPLICATE_RELIC_RG);
      }
    }
  });

  it('distinguishes NO_EQUATIONS_RECORDED vs FLAWLESS_LEDGER vs ERRORS_RECORDED in Trial Ledger', () => {
    expect(resolveTrialLedgerStatus(0, 0)).toBe('NO_EQUATIONS_RECORDED');
    expect(resolveTrialLedgerStatus(1, 0)).toBe('FLAWLESS_LEDGER');
    expect(resolveTrialLedgerStatus(0, 1)).toBe('ERRORS_RECORDED');
    expect(resolveTrialLedgerStatus(5, 1)).toBe('ERRORS_RECORDED');

    const empty = summarizeTrialLedger(createTrialLedger());
    expect(empty.totalSolved).toBe(0);
    expect(empty.totalErrors).toBe(0);
    expect(empty.overallAccuracyPct).toBe(0);
    expect(empty.ledgerStatus).toBe('NO_EQUATIONS_RECORDED');
    expect(empty.overworld.ledgerStatus).toBe('NO_EQUATIONS_RECORDED');
    expect(empty.nethercore.ledgerStatus).toBe('NO_EQUATIONS_RECORDED');

    const flawless = summarizeTrialLedger(
      recordTrialAttempt(createTrialLedger(), {
        realm: 'OVERWORLD',
        wave: 1,
        op: 'ADD',
        prompt: '7 + 8',
        expectedRaw: '15',
        submittedRaw: '15',
        verdict: 'CRIT',
        elapsedSec: 2.1,
        timeLimitSec: 15,
      }),
    );
    expect(flawless.ledgerStatus).toBe('FLAWLESS_LEDGER');
    expect(flawless.overworld.ledgerStatus).toBe('FLAWLESS_LEDGER');
    expect(flawless.nethercore.ledgerStatus).toBe('NO_EQUATIONS_RECORDED');
    expect(flawless.overallAccuracyPct).toBe(100);

    const errored = summarizeTrialLedger(
      recordTrialAttempt(createTrialLedger(), {
        realm: 'NETHERCORE',
        wave: 1,
        op: 'BIT_AND',
        prompt: '1010 & 1100',
        expectedRaw: '1000',
        submittedRaw: '0000',
        verdict: 'BACKLASH',
        elapsedSec: 25,
        timeLimitSec: 25,
      }),
    );
    expect(errored.overallAccuracyPct).toBe(0);
    expect(errored.totalSolved).toBe(0);
    expect(errored.totalErrors).toBe(1);
    expect(errored.ledgerStatus).toBe('ERRORS_RECORDED');
    expect(errored.nethercore.ledgerStatus).toBe('ERRORS_RECORDED');
  });
});
