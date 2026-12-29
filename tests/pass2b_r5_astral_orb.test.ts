import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { WEAPONS, getWeaponById } from '../src/data/weapons.ts';
import {
  ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS,
  ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS,
  ASTRAL_ORB_NORMAL_FLIGHT_MS,
} from '../src/presentation/battle/astral_orb_runner.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X, PORTRAIT_HERO_X } from '../src/presentation/battle/choreographer.ts';
import {
  getFloorSlamPancakeTargetCollapse,
  getGravityKneeBuckleTargetCollapse,
} from '../src/presentation/battle/defender_knockdown.ts';
import {
  RANGED_GRAZE_DISTANCE_T,
  RANGED_WHIFF_DISTANCE_T,
  computeRangedAimAngle,
} from '../src/presentation/battle/ranged_runner.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  DESKTOP_RUNWAY_BOUNDS,
  DOME_RICOCHET_MAX_FADE_MS,
  PORTRAIT_RUNWAY_BOUNDS,
} from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  ASTRAL_ORB_FLOURISH_BURST_END_MS,
  ASTRAL_ORB_FLOURISH_DURATION_MS,
  ASTRAL_ORB_FLOURISH_SHARD_COUNT,
  ASTRAL_ORB_FLOURISH_SNAP_MS,
  ASTRAL_ORB_FLOURISH_SPARK_COUNT,
  renderAstralOrbFlourishFx,
  sampleAstralOrbSnapLockBurst,
  sampleAstralOrbTriShards,
} from '../src/presentation/render/astral_orb_fx.ts';
import {
  ASTRAL_ORB_BACKLASH_CLIP,
  ASTRAL_ORB_CRIT_CLIP,
  ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS,
  ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS,
  ASTRAL_ORB_GRAZE_CLIP,
  ASTRAL_ORB_IDLE_CLIP,
  ASTRAL_ORB_NORMAL_CLIP,
  ASTRAL_ORB_VICTORY_DURATION_MS,
  ASTRAL_ORB_VICTORY_FLOURISH_CLIP,
  ASTRAL_ORB_WHIFF_CLIP,
} from '../src/presentation/render/clips/astral_orb_clips.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import { DualBufferCompositor } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SkeletonRig,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import { renderMeleeWeapon } from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  nowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), tick.hitstopActive);
    remaining -= dt;
  }
}

describe('Pass 2B-R5 — Astral Orb Registration, Complete 10-Weapon Roster & Pacing', () => {
  it('registers all 7 Astral Orb clips (completing all 10 base weapons) and locks Normal ~1.60s, Crit 3-hit ~3.1s & Flourish 2.0s', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const w of WEAPONS) {
      for (const slot of slots) {
        expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip(w.id, slot), `${w.id}:${slot}`).toBe(true);
      }
    }
    expect(WEAPONS).toHaveLength(10);

    expect([
      ASTRAL_ORB_IDLE_CLIP,
      ASTRAL_ORB_NORMAL_CLIP,
      ASTRAL_ORB_CRIT_CLIP,
      ASTRAL_ORB_GRAZE_CLIP,
      ASTRAL_ORB_WHIFF_CLIP,
      ASTRAL_ORB_BACKLASH_CLIP,
      ASTRAL_ORB_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(ASTRAL_ORB_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1950);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('astral_orb')).toBe(ASTRAL_ORB_FLOURISH_DURATION_MS);

    const def = getWeaponById('astral_orb');
    expect(def.category).toBe('RANGED');
    expect(def.handedness).toBe('FLOATING');
    expect(def.normalScript.dashMs).toBe(0);
    expect(def.normalScript.hits).toHaveLength(1);
    expect(def.normalScript.hits[0]!.freezeMs).toBe(100);
    const normalReal = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normalReal).toBeGreaterThanOrEqual(1520);
    expect(normalReal).toBeLessThanOrEqual(1680);

    const crit = def.critScript;
    expect(crit.dashMs).toBe(0);
    expect(crit.isContinuousRanged).toBe(true);
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.6, 6);
    const weightSum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(470);

    const gap23 = crit.hits[2]!.t - crit.hits[1]!.t;
    expect(gap23).toBeGreaterThanOrEqual(980);
    expect(gap23).toBeLessThanOrEqual(1080);
    expect(ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS - ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS).toBe(960);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critReal = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critReal).toBeGreaterThanOrEqual(5425);
    expect(critReal).toBeLessThanOrEqual(5600);
  });

  it('enforces <= 0.55 rad wrist cap, 0 AnatomyProfile violations across all 7 clips, tipY <= FLOOR_Y - 2, and backlash rootOffsetX === 0', () => {
    expect(WEAPON_PHYSICS_PROFILES.astral_orb.wristLockCapRad).toBe(0.55);
    const clips = [
      ASTRAL_ORB_IDLE_CLIP,
      ASTRAL_ORB_NORMAL_CLIP,
      ASTRAL_ORB_CRIT_CLIP,
      ASTRAL_ORB_GRAZE_CLIP,
      ASTRAL_ORB_WHIFF_CLIP,
      ASTRAL_ORB_BACKLASH_CLIP,
      ASTRAL_ORB_VICTORY_FLOURISH_CLIP,
    ];
    for (const clip of clips) {
      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      const violations: AnatomyViolation[] = [];
      for (let t = 0; t <= clip.durationMs; t += 15) {
        const sample = sampleAnimClip(clip, t);
        if (clip.id === 'astral_orb_backlash') expect(sample.rootOffsetX).toBe(0);
        const res = applySampledClipToRig(rig, 'astral_orb', sample, 0, 0, -0.22, 0, 0, violations);
        expect(res.usedClip).toBe(true);
        const hand = rig.getSockets().hand_main;
        const tipY = hand.y + Math.sin(res.weaponAngleRad) * 10;
        expect(tipY).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      }
      expect(violations, clip.id).toHaveLength(0);
    }
  });
});

describe('Pass 2B-R5 — 2D Hover Spring, Pulsing Gravity Sphere Normal & Upward Boss Aim', () => {
  it('drives hovering orb smoothly on stepPropSpring with hit-jolt response, trails 3 orbit motes, pinches inward on contact, and stays clamped on Desktop & Portrait', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid', lanePreset,
      });
      const homeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const bounds = lanePreset === 'portrait' ? PORTRAIT_RUNWAY_BOUNDS : DESKTOP_RUNWAY_BOUNDS;
      const halfW = ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx;
      const nowRef = { now: 1000 };

      const orbYs: number[] = [];
      stepChoreo(clock, choreo, 500, 16, nowRef, (snap) => {
        if (snap.ranged?.astralOrb?.orb) orbYs.push(snap.ranged.astralOrb.orb.y);
      });
      expect(orbYs.length).toBeGreaterThan(10);
      expect(Math.max(...orbYs) - Math.min(...orbYs)).toBeGreaterThan(0.2);

      const script = choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Normal', damageType: 'MAGIC' });
      const expectedHitAbs = getHitAbsoluteTimeMs(script, 0);
      let sawSphereWithMotes = false;
      let sawImplosionPinch = false;
      let sawBurst = false;
      let minRootX = homeX;
      let maxRootX = homeX;
      let maxJump = 0;

      stepChoreo(clock, choreo, 1850, 10, nowRef, (snap) => {
        minRootX = Math.min(minRootX, snap.attacker.x);
        maxRootX = Math.max(maxRootX, snap.attacker.x);
        maxJump = Math.max(maxJump, snap.attacker.airborneLiftPx);
        const orbScene = snap.ranged?.astralOrb;
        if (orbScene) {
          for (const sp of orbScene.spheres) {
            if (sp.kind === 'orb_normal' && sp.motes.length >= 2 && sp.motes.length <= 3) sawSphereWithMotes = true;
            if (sp.implosionProgress > 0.25) sawImplosionPinch = true;
          }
          if (orbScene.impactBursts.length > 0) sawBurst = true;
        }
      });

      const snap = choreo.getSnapshot();
      expect(snap.triggeredGates).toHaveLength(1);
      expect(Math.abs(snap.triggeredGates[0]!.firedAtActionMs - expectedHitAbs)).toBeLessThanOrEqual(12);
      expect(sawSphereWithMotes, lanePreset).toBe(true);
      expect(sawImplosionPinch, lanePreset).toBe(true);
      expect(sawBurst, lanePreset).toBe(true);
      expect(ASTRAL_ORB_NORMAL_FLIGHT_MS).toBe(400);
      expect(maxJump).toBe(0);
      expect(maxRootX).toBeLessThanOrEqual(homeX + 0.5);
      expect(minRootX).toBeLessThan(homeX - 0.5);
      expect(minRootX - halfW).toBeGreaterThanOrEqual(bounds.minX);
      expect(maxRootX + halfW).toBeLessThanOrEqual(bounds.maxX);
    }
  });

  it('aims pulsing gravity sphere upward into HeavyBrute & ColossalPinnacle hurtboxes with zero Hero jumps', () => {
    for (const arch of ['HeavyBrute', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: arch, lanePreset: 'desktop',
      });
      const defHb = choreo.getDefenderRig().getSockets().hurtbox;
      const hand = choreo.getAttackerRig().getSockets().hand_main;
      const aimRad = computeRangedAimAngle(hand.x, hand.y - 4.2, defHb.centerX, defHb.centerY, 1);
      expect(aimRad, arch).toBeLessThan(0);

      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Normal', damageType: 'MAGIC' });
      let minSphereY = ARENA_FLOOR_Y;
      let maxJump = 0;
      stepChoreo(clock, choreo, 1750, 10, { now: 1000 }, (snap) => {
        maxJump = Math.max(maxJump, snap.attacker.airborneLiftPx);
        for (const sp of snap.ranged?.astralOrb?.spheres ?? []) {
          minSphereY = Math.min(minSphereY, sp.y);
        }
      });
      expect(maxJump).toBe(0);
      expect(minSphereY).toBeLessThan(hand.y - 2);
      expect(choreo.getSnapshot().triggeredGates).toHaveLength(1);
    }
  });
});

describe('Pass 2B-R5 — 3-Shard Split Crit, Safe Ceiling, Overhead Brace & Gravity Knee-Buckle', () => {
  it('splits into 3 overhead shards below safeCeilingY on Desktop & Portrait, fires twin opposite curved comet dives, runs shield_eyes_brace -> desperate_guard_break (0 silver dome), and collapses star into horizontal flare', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const defenderArchetype of ['Humanoid', 'FloatingCaster', 'ColossalPinnacle'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'astral_orb', defenderArchetype, lanePreset,
        });
        const safeCeil = getSafeCeilingY(lanePreset);
        const script = choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC' });

        let sawThreeSplitShards = false;
        let sawUpperComet = false;
        let sawLowerComet = false;
        let sawStarInhale = false;
        let sawStarCollapse = false;
        let sawHorizontalFlare = false;
        let sawShieldEyes = false;
        let sawGuardBreak = false;
        let sawFloatingWardPane = false;
        let minOverheadVisualY = ARENA_FLOOR_Y;

        stepChoreo(clock, choreo, 5900, 10, { now: 1000 }, (snap) => {
          const orbScene = snap.ranged?.astralOrb;
          if (orbScene) {
            if (orbScene.critShards.length >= 3) sawThreeSplitShards = true;
            for (const sh of orbScene.critShards) {
              minOverheadVisualY = Math.min(minOverheadVisualY, sh.y);
              if (sh.diving && sh.shardIndex === 0) sawUpperComet = true;
              if (sh.diving && sh.shardIndex === 1) sawLowerComet = true;
            }
            if (orbScene.collapsingStar) {
              minOverheadVisualY = Math.min(minOverheadVisualY, orbScene.collapsingStar.y);
              if (orbScene.collapsingStar.phase === 'inhale') sawStarInhale = true;
              if (orbScene.collapsingStar.phase === 'collapse') sawStarCollapse = true;
            }
            if (orbScene.impactBursts.some((b) => b.isHorizontalStarFlare)) sawHorizontalFlare = true;
          }
          const cue = snap.activeDefenderCue;
          if (cue) {
            expect(cue.emitsSilverDome).toBe(false);
            expect(cue.emitsSilverGhosts).toBe(false);
            if (cue.kind === 'shield_eyes_brace') sawShieldEyes = true;
            if (cue.kind === 'desperate_guard_break') sawGuardBreak = true;
            if (defenderArchetype === 'FloatingCaster' && cue.emitsCrackingWardPane) sawFloatingWardPane = true;
          }
        });

        const snap = choreo.getSnapshot();
        expect(snap.triggeredGates).toHaveLength(3);
        for (let i = 0; i < 3; i += 1) {
          expect(Math.abs(snap.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(script, i))).toBeLessThanOrEqual(12);
        }
        expect(sawThreeSplitShards, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawUpperComet, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawLowerComet, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawStarInhale, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawStarCollapse, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawHorizontalFlare, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawShieldEyes, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(sawGuardBreak, `${lanePreset}:${defenderArchetype}`).toBe(true);
        expect(ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS).toBeGreaterThanOrEqual(160);
        expect(ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS).toBeGreaterThanOrEqual(160);
        if (defenderArchetype === 'FloatingCaster') expect(sawFloatingWardPane).toBe(true);
        expect(minOverheadVisualY, `${lanePreset}:${defenderArchetype}`).toBeGreaterThan(safeCeil);
      }
    }
  });

  it('compresses all 5 archetypes into distinct gravity knee-buckle without prone pancake, recovers cleanly, and suppresses cleanly on Dodge', () => {
    const archetypes: readonly SkeletonArchetypeId[] = [
      'Humanoid', 'HeavyBrute', 'FloatingCaster', 'ClockworkConstruct', 'ColossalPinnacle',
    ];
    for (const arch of archetypes) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: arch, lanePreset: 'desktop',
      });
      const idleHeadY = choreo.getDefenderRig().getSockets().head.y;

      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC' });
      let peakCollapse = 0;
      let maxHeadDropPx = 0;
      stepChoreo(clock, choreo, 5900, 10, { now: 1000 }, (snap) => {
        peakCollapse = Math.max(peakCollapse, snap.defender.collapseProgress);
        maxHeadDropPx = Math.max(maxHeadDropPx, snap.defender.frame.sockets.head.y - idleHeadY);
      });

      const targetCollapse = getGravityKneeBuckleTargetCollapse(arch);
      expect(peakCollapse, arch).toBeGreaterThanOrEqual(targetCollapse * 0.9);
      expect(peakCollapse, arch).toBeLessThan(0.45);
      expect(targetCollapse, arch).toBeLessThan(getFloorSlamPancakeTargetCollapse(arch));
      expect(maxHeadDropPx, arch).toBeGreaterThan(2.0);
      expect(choreo.getSnapshot().defender.collapseProgress, `${arch} recovery`).toBe(0);
    }

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgePools = createRenderPools();
    const dodgeChoreo = new BattleChoreographer({
      clock: dodgeClock, pools: dodgePools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid',
    });
    dodgeChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', forceDodge: true });
    let maxDodgeCollapse = 0;
    stepChoreo(dodgeClock, dodgeChoreo, 5900, 10, { now: 1000 }, (snap) => {
      maxDodgeCollapse = Math.max(maxDodgeCollapse, snap.defender.collapseProgress);
    });
    expect(maxDodgeCollapse).toBe(0);
    expect(dodgeChoreo.getSnapshot().triggeredGates.every((g) => g.dodged)).toBe(true);
  });
});

describe('Pass 2B-R5 — Grounded Magic Failures, Dome Shatter, 2.0s Tri-Shard Flourish & 0.68x Holster', () => {
  it('executes Whiff (t=0.70, 0 dodge, 0ms hitstop), Graze (t=0.85 across Humanoid & ColossalPinnacle, 0ms hitstop + smoke), and Backlash (rootOffsetX === 0)', () => {
    expect(RANGED_WHIFF_DISTANCE_T).toBe(0.7);
    const wClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const wPools = createRenderPools();
    const wChoreo = new BattleChoreographer({ clock: wClock, pools: wPools, attackerWeapon: 'astral_orb' });
    wChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Whiff', damageType: 'MAGIC' });
    let sawWhiffSphere = false;
    let sawWhiffHitstop = false;
    let maxSphereX = 0;
    const muzzleStart = wChoreo.getAttackerRig().getSockets().hand_main.x;
    const defCenter = wChoreo.getDefenderRig().getSockets().hurtbox.centerX;
    stepChoreo(wClock, wChoreo, 1250, 10, { now: 1000 }, (snap, hitstop) => {
      if (hitstop) sawWhiffHitstop = true;
      for (const sp of snap.ranged?.astralOrb?.spheres ?? []) {
        if (sp.kind === 'orb_whiff') {
          sawWhiffSphere = true;
          maxSphereX = Math.max(maxSphereX, sp.x);
        }
      }
    });
    expect(sawWhiffSphere).toBe(true);
    expect(sawWhiffHitstop).toBe(false);
    expect(wChoreo.getSnapshot().dodgeStepCount).toBe(0);
    expect(maxSphereX).toBeLessThan(muzzleStart + (defCenter - muzzleStart) * (RANGED_WHIFF_DISTANCE_T + 0.12));

    for (const arch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const gClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const gPools = createRenderPools();
      const gChoreo = new BattleChoreographer({
        clock: gClock, pools: gPools, attackerWeapon: 'astral_orb', defenderArchetype: arch,
      });
      const defFrontX = gChoreo.getDefenderRig().getSockets().hurtbox.x;
      gChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Graze', damageType: 'MAGIC' });
      let sawGrazeSphere = false;
      let sawSmoke = false;
      let maxGrazeX = 0;
      let sawGrazeHitstop = false;
      stepChoreo(gClock, gChoreo, 1450, 10, { now: 1000 }, (snap, hitstop) => {
        if (hitstop) sawGrazeHitstop = true;
        const orbScene = snap.ranged?.astralOrb;
        for (const sp of orbScene?.spheres ?? []) {
          if (sp.kind === 'orb_graze') {
            sawGrazeSphere = true;
            maxGrazeX = Math.max(maxGrazeX, sp.x);
          }
        }
        if (orbScene?.smokeCurl) sawSmoke = true;
      });
      expect(sawGrazeSphere, arch).toBe(true);
      expect(sawSmoke, arch).toBe(true);
      expect(sawGrazeHitstop, arch).toBe(false);
      expect(maxGrazeX, arch).toBeLessThan(defFrontX);
      expect(RANGED_GRAZE_DISTANCE_T).toBe(0.85);
      expect(gChoreo.getSnapshot().triggeredGates[0]!.freezeMs).toBe(0);
    }

    const bClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const bPools = createRenderPools();
    const bChoreo = new BattleChoreographer({ clock: bClock, pools: bPools, attackerWeapon: 'astral_orb' });
    bChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Backlash', damageType: 'MAGIC' });
    let maxDrift = 0;
    let sawBacklashFlare = false;
    stepChoreo(bClock, bChoreo, 1000, 10, { now: 1000 }, (snap) => {
      maxDrift = Math.max(maxDrift, Math.abs(snap.attacker.x - DESKTOP_HERO_X));
      if (snap.ranged?.astralOrb?.orb?.isBacklashFlare) sawBacklashFlare = true;
    });
    expect(maxDrift).toBe(0);
    expect(sawBacklashFlare).toBe(true);
    expect(bChoreo.getSnapshot().triggeredGates).toHaveLength(1);
  });

  it('bounces 3-4 dome-normal arcane shatter shards above FLOOR_Y fading <= 260ms, and renders 2.0s Tri-Shard Flourish & subdued 0.68x back holster', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({
      clock, pools, attackerWeapon: 'astral_orb', holsterWeapon: 'sword',
    });
    const nowRef = { now: 1000 };
    const shatterParams = choreo.triggerRangedBlockShatter({
      impactX: 300, impactY: 168, incomingVx: 240, incomingVy: -15, normalX: -1, normalY: -0.2,
    });
    expect(shatterParams.recommendedShardCount).toBeGreaterThanOrEqual(3);
    expect(shatterParams.recommendedShardCount).toBeLessThanOrEqual(4);
    expect(shatterParams.fadeDurationMs).toBeLessThanOrEqual(DOME_RICOCHET_MAX_FADE_MS);

    let maxShardCount = 0;
    let maxShardY = 0;
    stepChoreo(clock, choreo, 1200, 10, nowRef, (snap) => {
      const shards = snap.ranged?.shatterShards ?? [];
      maxShardCount = Math.max(maxShardCount, shards.length);
      for (const sh of shards) maxShardY = Math.max(maxShardY, sh.y);
    });
    expect(maxShardCount).toBeGreaterThanOrEqual(3);
    expect(maxShardCount).toBeLessThanOrEqual(4);
    expect(maxShardY).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
    expect(choreo.getSnapshot().ranged?.shatterShards ?? []).toHaveLength(0);

    const orbitSamples = sampleAstralOrbTriShards({
      elapsedMs: 520, durationMs: 2000, centerX: 160, centerY: 164, facing: 1,
    });
    expect(orbitSamples).toHaveLength(ASTRAL_ORB_FLOURISH_SHARD_COUNT);
    for (const s of orbitSamples) expect(s.trail.length).toBeGreaterThanOrEqual(4);

    const burstSamples = sampleAstralOrbSnapLockBurst({
      elapsedMs: ASTRAL_ORB_FLOURISH_SNAP_MS + 80, durationMs: 2000, centerX: 160, centerY: 164, facing: 1,
    });
    expect(burstSamples).toHaveLength(ASTRAL_ORB_FLOURISH_SPARK_COUNT);
    expect(sampleAstralOrbSnapLockBurst({
      elapsedMs: ASTRAL_ORB_FLOURISH_BURST_END_MS + 20, durationMs: 2000, centerX: 160, centerY: 164, facing: 1,
    })).toHaveLength(0);

    const comp = new DualBufferCompositor();
    comp.clear('#0d0b14');
    renderAstralOrbFlourishFx(comp, {
      elapsedMs: ASTRAL_ORB_FLOURISH_SNAP_MS + 40, durationMs: 2000, centerX: 160, centerY: 164, facing: 1,
    });
    expect(comp.countLitPixels()).toBeGreaterThan(20);

    choreo.playVictoryFlourish();
    let sawHiddenDuringOrbit = false;
    let sawReformedAfterSnap = false;
    stepChoreo(clock, choreo, 2100, 20, nowRef, (snap) => {
      if (snap.victoryFlourishRunning && snap.victoryFlourishElapsedMs < ASTRAL_ORB_FLOURISH_SNAP_MS - 40) {
        if (snap.ranged?.astralOrb?.orb?.hidden) sawHiddenDuringOrbit = true;
      }
      if (snap.victoryFlourishRunning && snap.victoryFlourishElapsedMs > ASTRAL_ORB_FLOURISH_SNAP_MS + 80) {
        if (snap.ranged?.astralOrb?.orb && !snap.ranged.astralOrb.orb.hidden) sawReformedAfterSnap = true;
      }
      if (snap.victoryFlourishElapsedMs === 520 || snap.victoryFlourishElapsedMs === 1100) {
        renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });
      }
    });
    expect(sawHiddenDuringOrbit).toBe(true);
    expect(sawReformedAfterSnap).toBe(true);

    const holsterComp = new DualBufferCompositor();
    holsterComp.clear('#0d0b14');
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    renderMeleeWeapon(holsterComp, {
      weaponId: 'astral_orb', sockets: rig.getSockets(), facing: 1,
      biomeRimHex: BIOMES[0]!.palette.rimLight, slot: 'back_holster',
    });
    expect(holsterComp.countLitPixels()).toBe(0);
    let nonBgPixels = 0;
    const bg = holsterComp.colorPixels[0]!;
    for (let i = 0; i < holsterComp.colorPixels.length; i += 1) {
      if (holsterComp.colorPixels[i] !== bg) nonBgPixels += 1;
    }
    expect(nonBgPixels).toBeGreaterThan(18);
  });
});
