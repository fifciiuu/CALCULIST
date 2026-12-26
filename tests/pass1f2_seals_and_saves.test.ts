import { describe, expect, it } from 'vitest';
import { createBattleState, createCombatant } from '../src/core/combat/combat_engine.ts';
import { isNightmareUnlocked } from '../src/core/progression/economy.ts';
import {
  ALL_DOT_FUSION_IDS,
  HERO_TRUE_NAMES,
  LAUNCH_SEAL_IDS,
  LAUNCH_SEALS,
  MILESTONE_BOSS_IDS,
  SEALS_BY_ID,
  createDefaultCareerMilestones,
  evaluateCareerSeals,
  getAscendantSealIdForHero,
  getUnlockedBossPortraitIds,
  getUnlockedHeroTrueName,
  recordBossVictory,
  sortSealsForDisplay,
  toggleFeaturedSeal,
  type SealId,
} from '../src/core/seals.ts';
import {
  ALL_HERO_IDS,
  BATTLE_FSM_STATES,
  type BattlePhase,
  type DifficultyId,
  type HeroId,
} from '../src/core/types.ts';
import {
  RESUME_ANCHORS,
  SaveService,
  createDefaultProfile,
  isValidActiveRunRecord,
  isValidProfileRecord,
  pushRecentHero,
  resolveActiveRunAnchorDefaults,
  resolveQuitFallbackAnchor,
  resolveSurrenderPolicy,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  type ActiveRunRecord,
  type ResumeAnchor,
  type SurrenderPolicy,
} from '../src/storage/save_service.ts';

function makeActiveRunForWave(wave: number, overrides?: Partial<ActiveRunRecord>): ActiveRunRecord {
  const hero = createCombatant({
    id: 'vagrant_bladesman',
    name: 'Vagrant Bladesman',
    role: 'HERO',
    heroId: 'vagrant_bladesman',
    maxHp: 105,
    atk: 22,
    def: 10,
    res: 8,
    spd: 108,
  });
  const enemy = createCombatant({
    id: 'malakor',
    name: 'Warden Malakor',
    role: 'PURSUER',
    rank: 'TITAN',
    maxHp: 320,
    atk: 24,
    def: 14,
    res: 12,
    spd: 84,
    maxGuardStacks: 3,
  });
  const state = createBattleState({
    phase: 'TURN_STEP',
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    wave,
    rngSeed: 123_456,
    player: hero,
    enemy,
    applyWaveStartHooks: false,
  });
  const base = serializeBattleStateToActiveRun({
    state,
    checkpointKind: 'TURN_BOUNDARY',
    savedAtMs: 1_760_000_000_000,
    runicGoldEarned: 0,
    remainingRedraws: 2,
    maxRerolls: 1,
    maxSkips: 1,
  });
  return { ...base, ...overrides };
}

describe('Pass 1F-2 Item 1: 56 Launch Seals Catalog, Spoiler-Free Law & 15 Hero True Names', () => {
  it('contains exactly 56 unique seals (16 Bronze, 17 Silver, 23 Gold) with valid categories, silhouettes, and zero boss-name spoilers', () => {
    expect(LAUNCH_SEALS).toHaveLength(56);
    expect(LAUNCH_SEAL_IDS).toHaveLength(56);

    const uniqueIds = new Set(LAUNCH_SEALS.map((s) => s.id));
    expect(uniqueIds.size).toBe(56);

    const bronze = LAUNCH_SEALS.filter((s) => s.tier === 'bronze');
    const silver = LAUNCH_SEALS.filter((s) => s.tier === 'silver');
    const gold = LAUNCH_SEALS.filter((s) => s.tier === 'gold');
    expect(bronze).toHaveLength(16);
    expect(silver).toHaveLength(17);
    expect(gold).toHaveLength(23);

    const expectedSilhouetteByCategory = {
      GENERAL: 'wax_seal',
      BOSSES: 'boss_crest',
      HEROES: 'winged_emblem',
    } as const;

    for (const seal of LAUNCH_SEALS) {
      expect(seal.title.length).toBeGreaterThan(0);
      expect(seal.title).not.toContain('???');
      expect(seal.description.length).toBeGreaterThan(0);
      expect(seal.iconSilhouette).toBe(expectedSilhouetteByCategory[seal.category]);
      expect(SEALS_BY_ID[seal.id]).toBe(seal);
    }

    const bossSeals = LAUNCH_SEALS.filter((s) => s.category === 'BOSSES');
    expect(bossSeals).toHaveLength(24);
    for (const seal of bossSeals) {
      const lowerDesc = seal.description.toLowerCase();
      const lowerTitle = seal.title.toLowerCase();
      for (const bossName of MILESTONE_BOSS_IDS) {
        expect(lowerDesc).not.toContain(bossName);
        expect(lowerTitle).not.toContain(bossName);
      }
    }

    const heroSeals = LAUNCH_SEALS.filter((s) => s.category === 'HEROES');
    expect(heroSeals).toHaveLength(15);
    const trueNames = ALL_HERO_IDS.map((id) => HERO_TRUE_NAMES[id]);
    expect(new Set(trueNames).size).toBe(15);
    expect(HERO_TRUE_NAMES.vagrant_bladesman).toBe('Alden');
    expect(HERO_TRUE_NAMES.cinder_apostate).toBe('Ignis');
    expect(HERO_TRUE_NAMES.gallows_marksman).toBe('Blanche');
    expect(HERO_TRUE_NAMES.gilded_cutthroat).toBe('Deus');
    expect(HERO_TRUE_NAMES.void_architect).toBe('Null-Zero');
  });

  it('enforces the Medium+ Boss Portrait gate while still unlocking Boss First-Kill seals on Easy', () => {
    let m = createDefaultCareerMilestones();
    m = recordBossVictory(m, 'malakor', 'EASY');
    expect(m.vanquishedBossIds).toEqual(['malakor']);
    expect(getUnlockedBossPortraitIds(m)).toEqual([]);

    const evalEasy = evaluateCareerSeals(m, 1_000);
    expect(evalEasy.newlyUnlocked).toEqual(['boss_kill_malakor']);
    expect(evalEasy.milestones.unlockedSealIds).toContain('boss_kill_malakor');
    expect(getUnlockedBossPortraitIds(evalEasy.milestones)).toEqual([]);

    const mediumPlus: readonly [string, DifficultyId][] = [
      ['malakor', 'MEDIUM'],
      ['vane', 'HARD'],
      ['aurelius', 'NIGHTMARE'],
    ];
    let progressed = evalEasy.milestones;
    for (const [bossId, difficulty] of mediumPlus) {
      progressed = recordBossVictory(progressed, bossId, difficulty);
    }
    expect(getUnlockedBossPortraitIds(progressed)).toEqual(['malakor', 'vane', 'aurelius']);
    expect(recordBossVictory(progressed, 'malakor', 'MEDIUM').vanquishedBossMediumPlusIds).toEqual([
      'malakor',
      'vane',
      'aurelius',
    ]);
  });

  it('gates all 15 Hero True Names strictly behind each Hero Gold Ascendant seal', () => {
    let milestones = createDefaultCareerMilestones();
    for (const heroId of ALL_HERO_IDS) {
      expect(getUnlockedHeroTrueName(heroId, milestones)).toBeNull();
    }

    milestones = {
      ...milestones,
      ascendedHeroIds: ['vagrant_bladesman', 'void_architect'],
    };
    expect(getUnlockedHeroTrueName('vagrant_bladesman', milestones)).toBeNull();

    const evaluated = evaluateCareerSeals(milestones, 5_000);
    expect(evaluated.newlyUnlocked).toEqual([
      'ascendant_vagrant_bladesman',
      'ascendant_void_architect',
    ]);
    expect(getUnlockedHeroTrueName('vagrant_bladesman', evaluated.milestones)).toBe('Alden');
    expect(getUnlockedHeroTrueName('void_architect', evaluated.milestones)).toBe('Null-Zero');
    expect(getUnlockedHeroTrueName('cinder_apostate', evaluated.milestones)).toBeNull();

    const allAscended = evaluateCareerSeals(
      { ...evaluated.milestones, ascendedHeroIds: [...ALL_HERO_IDS] },
      9_000,
    );
    expect(allAscended.milestones.sealUnlockedAt['ascendant_vagrant_bladesman']).toBe(5_000);
    for (const heroId of ALL_HERO_IDS) {
      expect(allAscended.milestones.unlockedSealIds).toContain(getAscendantSealIdForHero(heroId));
      expect(getUnlockedHeroTrueName(heroId, allAscended.milestones)).toBe(HERO_TRUE_NAMES[heroId]);
    }
  });

  it('evaluates all 56 seals deterministically without overwriting existing timestamps, sorts Gold->Silver->Bronze->newest->Locked, and caps featured seals at 3', () => {
    const maxed = {
      ...createDefaultCareerMilestones(),
      triggeredFusions: [...ALL_DOT_FUSION_IDS],
      maxConsecutiveCrits: 10,
      vanquishedBossIds: [...MILESTONE_BOSS_IDS],
      vanquishedBossMediumPlusIds: [...MILESTONE_BOSS_IDS],
      guardBrokenBossIds: [...MILESTONE_BOSS_IDS],
      ascendedHeroIds: [...ALL_HERO_IDS],
      purchasedHeroCount: 5,
      bestCycleOW: 3,
      bestCycleNC: 3,
      maxEdictEscape: 5,
      encounteredPursuerCount: 60,
      heresyNoBacklashRunBest: 5,
      flags: {
        threeFoldCovenant: true,
        shatteredDogma: true,
        lastBreathDefiant: true,
        flawlessEscape: true,
        untouchedChampion: true,
        untouchedPinnacle: true,
        hardR30Cleared: true,
        nightmareR30Cleared: true,
        clearedRound60: true,
      },
    };
    const allUnlocked = evaluateCareerSeals(maxed, 10_000);
    expect(allUnlocked.newlyUnlocked).toHaveLength(56);
    expect(allUnlocked.milestones.unlockedSealIds).toHaveLength(56);

    const repeatEval = evaluateCareerSeals(allUnlocked.milestones, 99_999);
    expect(repeatEval.newlyUnlocked).toEqual([]);
    expect(repeatEval.milestones.sealUnlockedAt['sovereign_of_nightmares']).toBe(10_000);

    let m = createDefaultCareerMilestones();
    m = { ...m, flags: { ...m.flags, hardR30Cleared: true } };
    m = evaluateCareerSeals(m, 1_000).milestones;
    m = { ...m, flags: { ...m.flags, nightmareR30Cleared: true } };
    m = evaluateCareerSeals(m, 3_000).milestones;
    m = { ...m, purchasedHeroCount: 5 };
    m = evaluateCareerSeals(m, 2_000).milestones;
    m = { ...m, flags: { ...m.flags, flawlessEscape: true } };
    m = evaluateCareerSeals(m, 4_000).milestones;
    m = { ...m, flags: { ...m.flags, threeFoldCovenant: true } };
    m = evaluateCareerSeals(m, 5_000).milestones;

    const sorted = sortSealsForDisplay(LAUNCH_SEALS, m);
    expect(sorted.slice(0, 5).map((s) => s.id)).toEqual([
      'sovereign_of_nightmares',
      'nightmare_unsealed',
      'flawless_ledger',
      'ever_expanding_roster',
      'three_fold_covenant',
    ]);
    const unlockedSet = new Set(m.unlockedSealIds);
    for (let i = 5; i < sorted.length; i += 1) {
      expect(unlockedSet.has(sorted[i]!.id)).toBe(false);
    }

    const unlocked: SealId[] = [
      'nightmare_unsealed',
      'sovereign_of_nightmares',
      'flawless_ledger',
      'three_fold_covenant',
    ];
    let featured: SealId[] = [];
    featured = toggleFeaturedSeal(featured, 'boss_kill_malakor', unlocked);
    expect(featured).toEqual([]);

    featured = toggleFeaturedSeal(featured, 'nightmare_unsealed', unlocked);
    featured = toggleFeaturedSeal(featured, 'flawless_ledger', unlocked);
    featured = toggleFeaturedSeal(featured, 'sovereign_of_nightmares', unlocked);
    expect(featured).toEqual([
      'nightmare_unsealed',
      'flawless_ledger',
      'sovereign_of_nightmares',
    ]);

    featured = toggleFeaturedSeal(featured, 'three_fold_covenant', unlocked);
    expect(featured).toEqual([
      'nightmare_unsealed',
      'flawless_ledger',
      'sovereign_of_nightmares',
    ]);

    featured = toggleFeaturedSeal(featured, 'flawless_ledger', unlocked);
    expect(featured).toEqual(['nightmare_unsealed', 'sovereign_of_nightmares']);

    featured = toggleFeaturedSeal(featured, 'three_fold_covenant', unlocked);
    expect(featured).toEqual([
      'nightmare_unsealed',
      'sovereign_of_nightmares',
      'three_fold_covenant',
    ]);
  });
});

describe('Pass 1F-2 Item 2: 6 Canonical Resume Anchors & 16-State Quit/Surrender Matrix', () => {
  it('exports the 6 canonical Resume Anchors and resolves all 16 BattlePhase states for quit/crash fallback', () => {
    expect(RESUME_ANCHORS).toEqual([
      'R1_INTRO',
      'POST_DRAFT_CORRIDOR',
      'TURN_BOUNDARY',
      'WAVE_CLEARED_DRAFT',
      'PENDING_STAIRS',
      'R30_OUTRO_PENDING',
    ]);
    expect(BATTLE_FSM_STATES).toHaveLength(16);

    const ongoingExpected: Readonly<Record<BattlePhase, ResumeAnchor | 'DELETE_ACTIVE_RUN'>> = {
      INTRO: 'R1_INTRO',
      CORRIDOR: 'POST_DRAFT_CORRIDOR',
      NAMEPLATE: 'POST_DRAFT_CORRIDOR',
      ENEMY_INTRO: 'POST_DRAFT_CORRIDOR',
      TURN_STEP: 'TURN_BOUNDARY',
      DOT_TICK: 'TURN_BOUNDARY',
      WEAPON_SWAP: 'TURN_BOUNDARY',
      PLAYER_TURN: 'TURN_BOUNDARY',
      VERDICT_HOLD: 'TURN_BOUNDARY',
      ACTION_CINEMATIC: 'TURN_BOUNDARY',
      DEATH_COLLAPSE: 'WAVE_CLEARED_DRAFT',
      SURRENDER: 'DELETE_ACTIVE_RUN',
      VICTORY_FLOURISH: 'WAVE_CLEARED_DRAFT',
      REWARD_MODAL: 'WAVE_CLEARED_DRAFT',
      STAIRS: 'PENDING_STAIRS',
      OUTRO: 'R30_OUTRO_PENDING',
    };

    for (const phase of BATTLE_FSM_STATES) {
      expect(resolveQuitFallbackAnchor(phase, { round: 12, outcome: 'ONGOING' })).toBe(
        ongoingExpected[phase],
      );
      expect(resolveQuitFallbackAnchor(phase, { round: 12, outcome: 'HERO_DEFEATED' })).toBe(
        'DELETE_ACTIVE_RUN',
      );
      expect(resolveQuitFallbackAnchor(phase, { round: 12, outcome: 'SURRENDERED' })).toBe(
        'DELETE_ACTIVE_RUN',
      );
    }

    const enemyDefeatedPhases: readonly BattlePhase[] = [
      'DOT_TICK',
      'ACTION_CINEMATIC',
      'DEATH_COLLAPSE',
      'VICTORY_FLOURISH',
    ];
    for (const phase of enemyDefeatedPhases) {
      expect(resolveQuitFallbackAnchor(phase, { round: 10, outcome: 'ENEMY_DEFEATED' })).toBe(
        'WAVE_CLEARED_DRAFT',
      );
      expect(resolveQuitFallbackAnchor(phase, { round: 30, outcome: 'ENEMY_DEFEATED' })).toBe(
        'R30_OUTRO_PENDING',
      );
    }
  });

  it('resolves the exact 16-state Surrender gating policy (8 disabled, 6 immediate, 2 queued)', () => {
    const expected: Readonly<Record<BattlePhase, SurrenderPolicy>> = {
      INTRO: 'DISABLED',
      CORRIDOR: 'DISABLED',
      STAIRS: 'DISABLED',
      REWARD_MODAL: 'DISABLED',
      DEATH_COLLAPSE: 'DISABLED',
      SURRENDER: 'DISABLED',
      VICTORY_FLOURISH: 'DISABLED',
      OUTRO: 'DISABLED',
      PLAYER_TURN: 'IMMEDIATE_BLEND',
      NAMEPLATE: 'IMMEDIATE_BLEND',
      ENEMY_INTRO: 'IMMEDIATE_BLEND',
      TURN_STEP: 'IMMEDIATE_BLEND',
      WEAPON_SWAP: 'IMMEDIATE_BLEND',
      DOT_TICK: 'IMMEDIATE_BLEND',
      VERDICT_HOLD: 'QUEUED_PENDING_SURRENDER',
      ACTION_CINEMATIC: 'QUEUED_PENDING_SURRENDER',
    };

    for (const phase of BATTLE_FSM_STATES) {
      expect(resolveSurrenderPolicy(phase)).toBe(expected[phase]);
    }
  });
});

describe('Pass 1F-2 Item 3: SaveService v2.6 Atomic Commits, Hydration & Prototype-Pollution Parity', () => {
  it('idempotently banks wave base gold in commitWaveClearAnchor and preserves gold on commitRunTermination', async () => {
    const service = new SaveService({ idbFactory: null });
    const initial = await service.loadProfile();
    expect(initial.runicGold).toBe(0);
    expect(initial.settings.ambientPhysics).toBe(true);
    expect(initial.clearedHardOverworld).toBe(false);
    expect(initial.clearedHardNethercore).toBe(false);
    expect(isNightmareUnlocked('OVERWORLD', initial)).toBe(false);

    const runR5 = makeActiveRunForWave(5, { lastPaidRound: 0 });
    const firstCommit = await service.commitWaveClearAnchor(5, 'WAVE_CLEARED_DRAFT', runR5);
    expect(firstCommit.goldBanked).toBe(48);
    expect(firstCommit.profile.runicGold).toBe(48);
    expect(firstCommit.activeRun.resumeAnchor).toBe('WAVE_CLEARED_DRAFT');
    expect(firstCommit.activeRun.lastPaidRound).toBe(5);

    const duplicateCommit = await service.commitWaveClearAnchor(5, 'WAVE_CLEARED_DRAFT', runR5);
    expect(duplicateCommit.goldBanked).toBe(0);
    expect(duplicateCommit.profile.runicGold).toBe(48);
    expect(duplicateCommit.activeRun.lastPaidRound).toBe(5);

    const r30Run = makeActiveRunForWave(30, { lastPaidRound: 5 });
    const r30Commit = await service.commitWaveClearAnchor(30, 'R30_OUTRO_PENDING', r30Run);
    expect(r30Commit.goldBanked).toBe(166);
    expect(r30Commit.profile.runicGold).toBe(214);
    expect(r30Commit.activeRun.resumeAnchor).toBe('R30_OUTRO_PENDING');
    expect(r30Commit.activeRun.lastPaidRound).toBe(30);

    const terminated = await service.commitRunTermination('SURRENDERED');
    expect(terminated.outcome).toBe('SURRENDERED');
    expect(terminated.profile.runicGold).toBe(214);
    expect(await service.loadActiveRun()).toBeNull();
    expect((await service.loadProfile()).runicGold).toBe(214);
  });

  it('maintains pushRecentHero max-5 uniqueness, settings.ambientPhysics boolean round-trip, skin loadouts, and zero wearState bloat', async () => {
    let recent: HeroId[] = [];
    const sequence: HeroId[] = [
      'vagrant_bladesman',
      'flagellant_reaver',
      'bastion_warden',
      'aether_lancer',
      'runefist_ascetic',
      'cinder_apostate',
      'bastion_warden',
    ];
    for (const heroId of sequence) {
      recent = pushRecentHero(recent, heroId);
    }
    expect(recent).toEqual([
      'bastion_warden',
      'cinder_apostate',
      'runefist_ascetic',
      'aether_lancer',
      'flagellant_reaver',
    ]);
    expect(recent).toHaveLength(5);

    const service = new SaveService({ idbFactory: null });
    const profile = await service.loadProfile();
    profile.clearedHardOverworld = true;
    profile.recentHeroIds = recent;
    profile.unlockedCharacterSkinIds = ['alden_ascended_char'];
    profile.unlockedWeaponSkinIds = ['alden_ascended_sword', 'veyra_ascended_tome'];
    profile.equippedCharacterSkinByHero = { vagrant_bladesman: 'alden_ascended_char' };
    profile.equippedWeaponSkinsByHero = {
      spellblade_heretic: ['veyra_base_sword', 'veyra_ascended_tome'],
    };
    profile.settings.ambientPhysics = false;
    await service.saveProfile(profile);

    const reloaded = await service.loadProfile();
    expect(reloaded.settings.ambientPhysics).toBe(false);
    expect(reloaded.clearedHardOverworld).toBe(true);
    expect(isNightmareUnlocked('OVERWORLD', reloaded)).toBe(true);
    expect(isNightmareUnlocked('NETHERCORE', reloaded)).toBe(false);
    expect(reloaded.recentHeroIds).toEqual(recent);
    expect(reloaded.equippedCharacterSkinByHero).toEqual({
      vagrant_bladesman: 'alden_ascended_char',
    });
    expect(reloaded.equippedWeaponSkinsByHero).toEqual({
      spellblade_heretic: ['veyra_base_sword', 'veyra_ascended_tome'],
    });

    const run = makeActiveRunForWave(11, {
      resumeAnchor: 'PENDING_STAIRS',
      pendingStairsNextRound: 11,
      pendingChapterOpening: true,
    });
    expect(isValidActiveRunRecord(run)).toBe(true);
    expect(resolveActiveRunAnchorDefaults(run)).toEqual({
      resumeAnchor: 'PENDING_STAIRS',
      lastPaidRound: 0,
      pendingStairsNextRound: 11,
      pendingChapterOpening: true,
    });
    expect(JSON.stringify(reloaded)).not.toContain('wearState');
    expect(JSON.stringify(run)).not.toContain('wearState');

    const hero = createCombatant({
      id: 'vagrant_bladesman',
      name: 'Vagrant Bladesman',
      role: 'HERO',
      heroId: 'vagrant_bladesman',
      maxHp: 105,
      atk: 22,
      def: 10,
      res: 8,
      spd: 108,
    });
    const enemy = createCombatant({
      id: 'malakor',
      name: 'Warden Malakor',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 320,
      atk: 24,
      def: 14,
      res: 12,
      spd: 84,
      maxGuardStacks: 3,
    });
    const resumedStairs = resumeBattleStateFromActiveRun({
      record: run,
      heroTemplate: hero,
      enemyTemplate: enemy,
    });
    expect(resumedStairs.phase).toBe('STAIRS');
  });

  it('rejects non-boolean ambientPhysics, invalid anchors, and JSON.parse prototype pollution across sealUnlockedAt and Skin loadout maps', () => {
    const baseJson = JSON.stringify(createDefaultProfile());

    const badAmbient = JSON.parse(baseJson) as Record<string, unknown>;
    (badAmbient['settings'] as Record<string, unknown>)['ambientPhysics'] = 'reduced';
    expect(isValidProfileRecord(badAmbient)).toBe(false);

    const poisonKeys = ['__proto__', 'constructor', 'prototype'] as const;
    for (const key of poisonKeys) {
      const poisonedSealMap = JSON.parse(baseJson) as Record<string, unknown>;
      (poisonedSealMap['careerMilestones'] as Record<string, unknown>)['sealUnlockedAt'] =
        JSON.parse(`{"${key}": 12345}`);
      expect(isValidProfileRecord(poisonedSealMap)).toBe(false);

      const poisonedFlags = JSON.parse(baseJson) as Record<string, unknown>;
      (poisonedFlags['careerMilestones'] as Record<string, unknown>)['flags'] = JSON.parse(
        `{"${key}": true, "threeFoldCovenant": false, "shatteredDogma": false, "lastBreathDefiant": false, "flawlessEscape": false, "untouchedChampion": false, "untouchedPinnacle": false, "hardR30Cleared": false, "nightmareR30Cleared": false}`,
      );
      expect(isValidProfileRecord(poisonedFlags)).toBe(false);

      const poisonedCharSkins = JSON.parse(baseJson) as Record<string, unknown>;
      poisonedCharSkins['equippedCharacterSkinByHero'] = JSON.parse(
        `{"${key}": "skin_evil"}`,
      );
      expect(isValidProfileRecord(poisonedCharSkins)).toBe(false);

      const poisonedWeaponSkins = JSON.parse(baseJson) as Record<string, unknown>;
      poisonedWeaponSkins['equippedWeaponSkinsByHero'] = JSON.parse(
        `{"${key}": ["weapon_evil"]}`,
      );
      expect(isValidProfileRecord(poisonedWeaponSkins)).toBe(false);
    }

    const badRunAnchor = {
      ...makeActiveRunForWave(5),
      resumeAnchor: 'INVALID_ANCHOR' as unknown as ResumeAnchor,
    };
    expect(isValidActiveRunRecord(badRunAnchor)).toBe(false);

    const badStairs = {
      ...makeActiveRunForWave(11),
      pendingStairsNextRound: 15 as unknown as 11,
    };
    expect(isValidActiveRunRecord(badStairs)).toBe(false);
  });
});
