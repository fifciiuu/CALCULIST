import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import {
  BATTLE_FSM_STATES,
  canTransition,
  resolveSurrenderPolicy,
  verifyFsmIntegrity,
} from '../src/core/combat/fsm.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import type { BattlePhase, BattleState } from '../src/core/types.ts';
import { MOVE_PRIMITIVES } from '../src/data/enemies/move_primitives.ts';
import {
  canonicalizeBattleStateForBoundarySave,
  resolveQuitFallbackAnchor,
  serializeBattleStateToActiveRun,
} from '../src/storage/save_service.ts';

function makeHero(overrides?: Partial<Parameters<typeof createCombatant>[0]>) {
  return createCombatant({
    id: 'hero_fix_b',
    name: 'Vagrant Bladesman',
    role: 'HERO',
    heroId: 'vagrant_bladesman',
    maxHp: 120,
    hp: 120,
    atk: 26,
    def: 10,
    res: 10,
    spd: 108,
    ...overrides,
  });
}

function makeEnemy(overrides?: Partial<Parameters<typeof createCombatant>[0]>) {
  return createCombatant({
    id: 'foe_fix_b',
    name: 'Warden Malakor',
    role: 'PURSUER',
    rank: 'TITAN',
    maxHp: 400,
    hp: 400,
    atk: 24,
    def: 12,
    res: 12,
    spd: 90,
    maxGuardStacks: 3,
    movePool: [MOVE_PRIMITIVES.ironSlash],
    ...overrides,
  });
}

function makeStateInPhase(phase: BattlePhase, extra?: Partial<BattleState>): BattleState {
  const base = createBattleState({
    phase,
    wave: 10,
    player: makeHero(),
    enemy: makeEnemy(),
    rngSeed: 16_016,
    applyWaveStartHooks: false,
  });
  return { ...base, ...extra };
}

describe('Pass 1C-FIX-B: 16-State Symmetric Battle FSM & Surrender Gating', () => {
  it('enforces exact 8 Disabled / 6 Immediate / 2 Queued Surrender states via dispatch and FSM integrity', () => {
    expect(BATTLE_FSM_STATES).toHaveLength(16);
    expect(verifyFsmIntegrity().valid).toBe(true);

    const disabledPhases: readonly BattlePhase[] = [
      'INTRO',
      'CORRIDOR',
      'STAIRS',
      'REWARD_MODAL',
      'DEATH_COLLAPSE',
      'SURRENDER',
      'VICTORY_FLOURISH',
      'OUTRO',
    ];
    const immediatePhases: readonly BattlePhase[] = [
      'NAMEPLATE',
      'ENEMY_INTRO',
      'TURN_STEP',
      'DOT_TICK',
      'WEAPON_SWAP',
      'PLAYER_TURN',
    ];
    const queuedPhases: readonly BattlePhase[] = [
      'VERDICT_HOLD',
      'ACTION_CINEMATIC',
    ];

    expect(disabledPhases.length + immediatePhases.length + queuedPhases.length).toBe(16);

    for (const phase of disabledPhases) {
      expect(resolveSurrenderPolicy(phase)).toBe('DISABLED');
      expect(canTransition(phase, 'SURRENDER')).toBe(false);
      const st = makeStateInPhase(phase);
      const res = dispatch(st, { type: 'REQUEST_SURRENDER' });
      expect(res.nextState).toBe(st);
      expect(res.events).toHaveLength(0);
    }

    for (const phase of immediatePhases) {
      expect(resolveSurrenderPolicy(phase)).toBe('IMMEDIATE_BLEND');
      expect(canTransition(phase, 'SURRENDER')).toBe(true);
      const st = makeStateInPhase(phase);
      const res = dispatch(st, { type: 'REQUEST_SURRENDER' });
      expect(res.nextState.phase).toBe('SURRENDER');
      expect(res.nextState.pendingSurrender).toBe(false);
      expect(res.nextState.outcome).toBe('SURRENDERED');
      expect(res.nextState.activeProblem).toBeNull();
      expect(res.nextState.lockedProblemSeed).toBeNull();
      expect(res.nextState.enemy.hp).toBeGreaterThan(0);
      expect(res.events).toContainEqual({
        type: 'PHASE_CHANGED',
        from: phase,
        to: 'SURRENDER',
      });
    }

    for (const phase of queuedPhases) {
      expect(resolveSurrenderPolicy(phase)).toBe('QUEUED_PENDING_SURRENDER');
      const st = makeStateInPhase(phase);
      const res = dispatch(st, { type: 'REQUEST_SURRENDER' });
      expect(res.nextState.phase).toBe(phase);
      expect(res.nextState.pendingSurrender).toBe(true);
      expect(res.nextState.outcome).toBe('ONGOING');
      expect(res.events).toContainEqual({ type: 'SURRENDER_QUEUED', phase });

      const repeat = dispatch(res.nextState, { type: 'REQUEST_SURRENDER' });
      expect(repeat.nextState).toBe(res.nextState);
      expect(repeat.events).toHaveLength(0);
    }

    const deadEnemyDot = makeStateInPhase('DOT_TICK', {
      enemy: makeEnemy({ hp: 0 }),
    });
    const ignoredDeadDot = dispatch(deadEnemyDot, { type: 'REQUEST_SURRENDER' });
    expect(ignoredDeadDot.nextState.phase).toBe('DOT_TICK');
    expect(ignoredDeadDot.events).toHaveLength(0);
  });

  it('executes all 3 symmetric linear endings with zero bypasses', () => {
    const hero = makeHero();
    const enemy = makeEnemy();

    const enemyDefeated = makeStateInPhase('DEATH_COLLAPSE', {
      enemy: { ...enemy, hp: 0 },
      outcome: 'VICTORY',
    });
    const heroFlourish = dispatch(enemyDefeated, { type: 'COMPLETE_DEATH_COLLAPSE' }).nextState;
    expect(heroFlourish.phase).toBe('VICTORY_FLOURISH');
    expect(heroFlourish.victoryFlourishVictor).toBe('hero');
    expect(dispatch(heroFlourish, { type: 'COMPLETE_VICTORY_FLOURISH' }).nextState.phase).toBe('REWARD_MODAL');
    expect(
      dispatch(heroFlourish, { type: 'COMPLETE_VICTORY_FLOURISH', directVictoryOutro: true }).nextState.phase,
    ).toBe('OUTRO');

    const heroDefeated = makeStateInPhase('DEATH_COLLAPSE', {
      player: { ...hero, hp: 0 },
      outcome: 'DEFEAT',
    });
    const enemyFlourishFromDefeat = dispatch(heroDefeated, { type: 'COMPLETE_DEATH_COLLAPSE' }).nextState;
    expect(enemyFlourishFromDefeat.phase).toBe('VICTORY_FLOURISH');
    expect(enemyFlourishFromDefeat.victoryFlourishVictor).toBe('enemy');
    const defeatOutro = dispatch(enemyFlourishFromDefeat, {
      type: 'COMPLETE_VICTORY_FLOURISH',
      directVictoryOutro: false,
    }).nextState;
    expect(defeatOutro.phase).toBe('OUTRO');
    expect(defeatOutro.outcome).toBe('DEFEAT');

    const surrendered = dispatch(makeStateInPhase('PLAYER_TURN'), { type: 'REQUEST_SURRENDER' }).nextState;
    expect(surrendered.phase).toBe('SURRENDER');
    expect(surrendered.outcome).toBe('SURRENDERED');
    const enemyFlourishFromSurrender = dispatch(surrendered, { type: 'COMPLETE_SURRENDER' }).nextState;
    expect(enemyFlourishFromSurrender.phase).toBe('VICTORY_FLOURISH');
    expect(enemyFlourishFromSurrender.victoryFlourishVictor).toBe('enemy');
    expect(enemyFlourishFromSurrender.outcome).toBe('SURRENDERED');
    const surrenderOutro = dispatch(enemyFlourishFromSurrender, {
      type: 'COMPLETE_VICTORY_FLOURISH',
      directVictoryOutro: false,
    }).nextState;
    expect(surrenderOutro.phase).toBe('OUTRO');
    expect(surrenderOutro.outcome).toBe('SURRENDERED');
  });

  it('commits queued pendingSurrender after non-lethal ACTION_CINEMATIC but lets lethal DEATH_COLLAPSE win priority', () => {
    const hero = makeHero({ atk: 24 });
    const tankEnemy = makeEnemy({ hp: 400, maxHp: 400 });

    let nonLethal = createBattleState({
      phase: 'WEAPON_SWAP',
      player: hero,
      enemy: tankEnemy,
      activeActorId: hero.id,
      rngSeed: 7001,
      applyWaveStartHooks: false,
    });
    nonLethal = dispatch(nonLethal, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    nonLethal = dispatch(nonLethal, {
      type: 'SUBMIT_SOLVE',
      rawInput: nonLethal.activeProblem!.expectedRaw,
      elapsedSec: 5.0,
    }).nextState;
    expect(nonLethal.phase).toBe('VERDICT_HOLD');

    nonLethal = dispatch(nonLethal, { type: 'REQUEST_SURRENDER' }).nextState;
    expect(nonLethal.phase).toBe('VERDICT_HOLD');
    expect(nonLethal.pendingSurrender).toBe(true);

    nonLethal = dispatch(nonLethal, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    expect(nonLethal.phase).toBe('ACTION_CINEMATIC');
    expect(nonLethal.pendingSurrender).toBe(true);

    nonLethal = dispatch(nonLethal, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(nonLethal.phase).toBe('SURRENDER');
    expect(nonLethal.pendingSurrender).toBe(false);
    expect(nonLethal.outcome).toBe('SURRENDERED');
    expect(nonLethal.enemy.hp).toBeGreaterThan(0);

    let lethalEnemy = createBattleState({
      phase: 'WEAPON_SWAP',
      player: makeHero({ atk: 300 }),
      enemy: makeEnemy({ hp: 10, maxHp: 400, def: 0 }),
      activeActorId: hero.id,
      rngSeed: 7002,
      applyWaveStartHooks: false,
    });
    lethalEnemy = dispatch(lethalEnemy, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    lethalEnemy = dispatch(lethalEnemy, {
      type: 'SUBMIT_SOLVE',
      rawInput: lethalEnemy.activeProblem!.expectedRaw,
      elapsedSec: 0.5,
    }).nextState;
    lethalEnemy = dispatch(lethalEnemy, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    lethalEnemy = dispatch(lethalEnemy, { type: 'REQUEST_SURRENDER' }).nextState;
    expect(lethalEnemy.pendingSurrender).toBe(true);

    lethalEnemy = dispatch(lethalEnemy, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(lethalEnemy.phase).toBe('DEATH_COLLAPSE');
    expect(lethalEnemy.outcome).toBe('VICTORY');
    expect(lethalEnemy.pendingSurrender).toBe(false);

    const victorFlourish = dispatch(lethalEnemy, { type: 'COMPLETE_DEATH_COLLAPSE' }).nextState;
    expect(victorFlourish.phase).toBe('VICTORY_FLOURISH');
    expect(victorFlourish.victoryFlourishVictor).toBe('hero');

    let lethalHero = createBattleState({
      phase: 'WEAPON_SWAP',
      player: makeHero({ hp: 4, maxHp: 120 }),
      enemy: tankEnemy,
      activeActorId: hero.id,
      rngSeed: 7003,
      activeVerbs: { rerolls: 0, skips: 0 },
      applyWaveStartHooks: false,
    });
    lethalHero = dispatch(lethalHero, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    lethalHero = dispatch(lethalHero, {
      type: 'SUBMIT_SOLVE',
      rawInput: '99999',
      elapsedSec: lethalHero.activeProblem!.timeLimitSec * 0.95,
    }).nextState;
    lethalHero = dispatch(lethalHero, { type: 'REQUEST_SURRENDER' }).nextState;
    lethalHero = dispatch(lethalHero, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    lethalHero = dispatch(lethalHero, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(lethalHero.phase).toBe('DEATH_COLLAPSE');
    expect(lethalHero.outcome).toBe('DEFEAT');
    expect(lethalHero.pendingSurrender).toBe(false);
  });

  it('maps SURRENDER and enemy VICTORY_FLOURISH to DELETE_ACTIVE_RUN in save anchors, serializer, and MasterClock', () => {
    expect(
      resolveQuitFallbackAnchor('SURRENDER', { round: 10, outcome: 'ONGOING' }),
    ).toBe('DELETE_ACTIVE_RUN');
    expect(
      resolveQuitFallbackAnchor('VICTORY_FLOURISH', {
        round: 10,
        outcome: 'ONGOING',
        victoryFlourishVictor: 'enemy',
      }),
    ).toBe('DELETE_ACTIVE_RUN');
    expect(
      resolveQuitFallbackAnchor('VICTORY_FLOURISH', {
        round: 10,
        outcome: 'ENEMY_DEFEATED',
        victoryFlourishVictor: 'hero',
      }),
    ).toBe('WAVE_CLEARED_DRAFT');
    expect(
      resolveQuitFallbackAnchor('VICTORY_FLOURISH', {
        round: 30,
        outcome: 'ENEMY_DEFEATED',
        victoryFlourishVictor: 'hero',
      }),
    ).toBe('R30_OUTRO_PENDING');

    const hero = makeHero();
    let queuedSt = createBattleState({
      phase: 'WEAPON_SWAP',
      wave: 10,
      player: hero,
      enemy: makeEnemy(),
      activeActorId: hero.id,
      rngSeed: 8008,
      applyWaveStartHooks: false,
    });
    queuedSt = dispatch(queuedSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    queuedSt = dispatch(queuedSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: queuedSt.activeProblem!.expectedRaw,
      elapsedSec: 5.0,
    }).nextState;
    queuedSt = dispatch(queuedSt, { type: 'REQUEST_SURRENDER' }).nextState;

    const canonical = canonicalizeBattleStateForBoundarySave(queuedSt);
    expect(canonical.state.phase).toBe('SURRENDER');
    expect(canonical.state.outcome).toBe('SURRENDERED');
    expect(canonical.anchor).toBe('DELETE_ACTIVE_RUN');
    expect(() =>
      serializeBattleStateToActiveRun({
        state: queuedSt,
        checkpointKind: 'TURN_BOUNDARY',
        savedAtMs: 1_760_000_000_000,
        runicGoldEarned: 50,
        remainingRedraws: 2,
        maxRerolls: 1,
        maxSkips: 1,
      }),
    ).toThrow();

    const clock = new MasterClock({ initialPhase: 'PLAYER_TURN' });
    clock.setPhase('SURRENDER');
    expect(clock.getPhase()).toBe('SURRENDER');
  });
});
