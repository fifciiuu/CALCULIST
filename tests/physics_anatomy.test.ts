import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  type AnatomyViolation,
  GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD,
  GLOW_SWAP_HERESY_DIP_SCALE,
  GLOW_SWAP_HERESY_QUICK_MS,
  GLOW_SWAP_STANDARD_MS,
  HOLSTER_STRAP_SWAY_MAX_PX,
  IDLE_CARRY_SAG_MAX_PX,
  MAX_ANATOMY_ELBOW_FLEX_RAD,
  clampAnatomyPose,
  computeFollowThroughOvershootRad,
  computeFormulaWhipLagMs,
  computeHolsterStrapSwayPx,
  computeIdleCarrySagPx,
  computeWhipLagSampleMs,
  getEffectiveMinElbowFlexRad,
  sampleGlowSwapState,
} from '../src/presentation/physics/anatomy_constraints.ts';
import { computeTotalMassKg } from '../src/presentation/physics/kinematics_solver.ts';
import {
  SKELETON_ANATOMY_PROFILES,
  WEAPON_PHYSICS_PROFILES,
} from '../src/presentation/physics/physics_types.ts';
import { SWORD_CLIP_SET } from '../src/presentation/render/clips/sword_clips.ts';
import { FLOOR_Y } from '../src/presentation/render/compositor.ts';
import { solveTwoBoneIK, solveWeaponGripHands } from '../src/presentation/render/ik_solver.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import { BACK_HOLSTER_SCALE } from '../src/presentation/render/weapon_states.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  nowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot());
    remaining -= dt;
  }
}

describe('Pass 2B-PHYS-2 — 5-Skeleton AnatomyProfile Caps & Tiered Wrist-Lock', () => {
  it('enforces exact shoulder, elbow, and torso pitch caps across all 5 skeletons and unlocks 0.05 rad only for Humanoid Gauntlets', () => {
    expect(GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD).toBe(0.05);
    expect(getEffectiveMinElbowFlexRad('Humanoid', 'gauntlets')).toBe(0.05);
    expect(getEffectiveMinElbowFlexRad('Humanoid', 'sword')).toBe(0.06);
    expect(getEffectiveMinElbowFlexRad('HeavyBrute', 'gauntlets')).toBe(0.14);
    expect(getEffectiveMinElbowFlexRad('FloatingCaster', 'wand')).toBe(0.1);
    expect(getEffectiveMinElbowFlexRad('ClockworkConstruct', 'axe')).toBe(0.18);
    expect(getEffectiveMinElbowFlexRad('ColossalPinnacle', 'greatsword')).toBe(0.16);

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const profile = SKELETON_ANATOMY_PROFILES[arch];
      const [shMin, shMax] = profile.shoulderRangeRad;
      const [tMin, tMax] = profile.torsoLeanRangeRad;

      const lowViolations: AnatomyViolation[] = [];
      const lowClamped = clampAnatomyPose(
        arch,
        'sword',
        { shoulderRad: shMin - 0.8, elbowFlexRad: 0.01, torsoPitchRad: tMin - 0.5 },
        lowViolations,
      );
      expect(lowClamped.violated).toBe(true);
      expect(lowClamped.shoulderRad).toBeCloseTo(shMin, 9);
      expect(lowClamped.elbowFlexRad).toBeCloseTo(profile.minElbowFlexRad, 9);
      expect(lowClamped.torsoPitchRad).toBeCloseTo(tMin, 9);
      expect(lowViolations.map((v) => v.joint)).toEqual(['shoulder', 'elbow', 'torsoPitch']);
      expect(lowViolations[0]!.excessRad).toBeCloseTo(0.8, 6);
      expect(lowViolations[1]!.excessRad).toBeCloseTo(profile.minElbowFlexRad - 0.01, 6);
      expect(lowViolations[2]!.excessRad).toBeCloseTo(0.5, 6);

      const highViolations: AnatomyViolation[] = [];
      const highClamped = clampAnatomyPose(
        arch,
        'sword',
        { shoulderRad: shMax + 0.6, elbowFlexRad: MAX_ANATOMY_ELBOW_FLEX_RAD + 0.4, torsoPitchRad: tMax + 0.45 },
        highViolations,
      );
      expect(highClamped.shoulderRad).toBeCloseTo(shMax, 9);
      expect(highClamped.elbowFlexRad).toBeCloseTo(MAX_ANATOMY_ELBOW_FLEX_RAD, 9);
      expect(highClamped.torsoPitchRad).toBeCloseTo(tMax, 9);
      expect(highViolations.map((v) => v.joint)).toEqual(['shoulder', 'elbow', 'torsoPitch']);
    }

    const gauntletOk: AnatomyViolation[] = [];
    const gPose = clampAnatomyPose(
      'Humanoid',
      'gauntlets',
      { shoulderRad: -1.1, elbowFlexRad: 0.05, torsoPitchRad: 0.2 },
      gauntletOk,
    );
    expect(gPose.violated).toBe(false);
    expect(gPose.elbowFlexRad).toBe(0.05);
    expect(gauntletOk).toHaveLength(0);

    const pinnacleViol: AnatomyViolation[] = [];
    const pPose = clampAnatomyPose(
      'ColossalPinnacle',
      'greatsword',
      { shoulderRad: -2.4, elbowFlexRad: 0.1, torsoPitchRad: 0.35 },
      pinnacleViol,
    );
    expect(pPose.shoulderRad).toBe(-1.95);
    expect(pPose.elbowFlexRad).toBe(0.16);
    expect(pPose.torsoPitchRad).toBe(0.22);
    expect(pinnacleViol).toHaveLength(3);
  });

  it('enforces exact tiered wrist-lock caps across all 10 weapons and emits wrist violation telemetry', () => {
    const expectedCaps: Readonly<Record<WeaponId, number>> = {
      greatsword: 0.22,
      axe: 0.22,
      spear: 0.22,
      gauntlets: 0.35,
      sword: 0.42,
      bow: 0.42,
      tome: 0.55,
      astral_orb: 0.55,
      wand: 0.65,
      throwing_daggers: 0.65,
    };

    for (const weaponId of WEAPON_IDS) {
      const cap = expectedCaps[weaponId];
      expect(WEAPON_PHYSICS_PROFILES[weaponId].wristLockCapRad).toBe(cap);

      const cleanViol: AnatomyViolation[] = [];
      const clean = clampAnatomyPose(
        'Humanoid',
        weaponId,
        {
          shoulderRad: -0.5,
          elbowFlexRad: 0.8,
          torsoPitchRad: 0.1,
          leadForearmAxisRad: 0.4,
          weaponAngleRad: 0.4 + cap * 0.9,
        },
        cleanViol,
      );
      expect(clean.violated).toBe(false);
      expect(cleanViol).toHaveLength(0);

      const badViol: AnatomyViolation[] = [];
      const rawAngle = 0.4 + cap + 0.35;
      const clamped = clampAnatomyPose(
        'Humanoid',
        weaponId,
        {
          shoulderRad: -0.5,
          elbowFlexRad: 0.8,
          torsoPitchRad: 0.1,
          leadForearmAxisRad: 0.4,
          weaponAngleRad: rawAngle,
        },
        badViol,
      );
      expect(clamped.violated).toBe(true);
      expect(clamped.weaponAngleRad).toBeCloseTo(0.4 + cap, 6);
      expect(badViol).toHaveLength(1);
      expect(badViol[0]!.joint).toBe('wrist');
      expect(badViol[0]!.rawRad).toBeCloseTo(rawAngle, 6);
      expect(badViol[0]!.clampedRad).toBeCloseTo(0.4 + cap, 6);
      expect(badViol[0]!.excessRad).toBeCloseTo(0.35, 6);
    }

    const gripViol: AnatomyViolation[] = [];
    const gripClamped = clampAnatomyPose(
      'Humanoid',
      'spear',
      { shoulderRad: 0, elbowFlexRad: 0.5, torsoPitchRad: 0, gripSlidePx: 14, maxGripReachPx: 8 },
      gripViol,
    );
    expect(gripClamped.gripSlidePx).toBe(8);
    expect(gripViol).toHaveLength(1);
    expect(gripViol[0]!.joint).toBe('gripReach');
  });

  it('enforces AnatomyProfile caps, handSlide grip-reach clamp, and optional wrist-lock inside ik_solver', () => {
    const pinnacleSpec = ARCHETYPE_SPECS.ColossalPinnacle;
    const pinnacleProfile = SKELETON_ANATOMY_PROFILES.ColossalPinnacle;
    const ikViol: AnatomyViolation[] = [];
    const ik = solveTwoBoneIK({
      shoulderX: -10,
      shoulderY: -55,
      targetX: -18,
      targetY: -98,
      upperLen: pinnacleSpec.upperArmLengthPx,
      foreLen: pinnacleSpec.foreArmLengthPx,
      options: {
        allowOverheadReach: true,
        allowFullExtension: true,
        anatomyProfile: pinnacleProfile,
        weaponId: 'greatsword',
        outViolations: ikViol,
      },
    });
    expect(ik.shoulderRad).toBeLessThanOrEqual(-pinnacleProfile.shoulderRangeRad[0] + 1e-6);
    expect(ik.shoulderRad).toBeGreaterThanOrEqual(-pinnacleProfile.shoulderRangeRad[1] - 1e-6);
    expect(ik.elbowFlexRad).toBeGreaterThanOrEqual(pinnacleProfile.minElbowFlexRad - 1e-6);
    expect(ik.violations.length).toBeGreaterThan(0);
    expect(ikViol.some((v) => v.joint === 'gripReach' || v.joint === 'shoulder')).toBe(true);

    const gripViol: AnatomyViolation[] = [];
    const grip = solveWeaponGripHands({
      weaponPivot: { x: 120, y: FLOOR_Y - 26 },
      weaponAngleRad: 1.4,
      gripMainDist: 2,
      gripOffDist: -4,
      handSlide: 22,
      maxHandSlidePx: 8,
      facing: 1,
      rootX: 114,
      floorY: FLOOR_Y,
      frontShoulderLocal: { x: -4.8, y: -28.8 },
      backShoulderLocal: { x: 4.3, y: -28.8 },
      spec: ARCHETYPE_SPECS.Humanoid,
      bladeLengthPx: 36,
      anatomyProfile: SKELETON_ANATOMY_PROFILES.Humanoid,
      weaponId: 'greatsword',
      enforceWristLock: true,
      outViolations: gripViol,
    });
    expect(grip.clampedHandSlide).toBe(8);
    expect(gripViol.some((v) => v.joint === 'gripReach')).toBe(true);
    expect(gripViol.some((v) => v.joint === 'wrist')).toBe(true);
  });
});

describe('Pass 2B-PHYS-2 — Whip-Lag, Overshoot, Idle Carry Sag, Holster Sway & Glow-Swap', () => {
  it('computes scrub-safe whip-lag (0-35ms), critically-damped overshoot, idle carry sag (0-2px), and holster sway', () => {
    expect(BACK_HOLSTER_SCALE).toBe(0.68);
    expect(computeFormulaWhipLagMs(8.5, 0.62)).toBeCloseTo(21.08, 4);
    expect(computeFormulaWhipLagMs(20, 1)).toBe(35);

    expect(computeWhipLagSampleMs(100, 'throwing_daggers', 1)).toBe(100);
    expect(computeWhipLagSampleMs(100, 'sword', 1)).toBe(86);
    expect(computeWhipLagSampleMs(100, 'axe', 1)).toBe(72);
    expect(computeWhipLagSampleMs(100, 'greatsword', 1)).toBe(65);
    expect(computeWhipLagSampleMs(10, 'greatsword', 1)).toBe(0);
    expect(computeWhipLagSampleMs(100, 'greatsword', 0)).toBe(100);

    expect(computeFollowThroughOvershootRad(0, 'greatsword', 1)).toBe(0);
    expect(computeFollowThroughOvershootRad(-15, 'greatsword', 1)).toBe(0);
    expect(computeFollowThroughOvershootRad(40, 'throwing_daggers', 1)).toBe(0);
    const gsTau = 34 + WEAPON_PHYSICS_PROFILES.greatsword.massKg * 2.4;
    const gsPeakRad = computeFollowThroughOvershootRad(gsTau, 'greatsword', 1);
    const swTau = 34 + WEAPON_PHYSICS_PROFILES.sword.massKg * 2.4;
    const swPeakRad = computeFollowThroughOvershootRad(swTau, 'sword', 1);
    expect((gsPeakRad * 180) / Math.PI).toBeCloseTo(9.5, 5);
    expect((swPeakRad * 180) / Math.PI).toBeCloseTo(3.5, 5);
    expect(gsPeakRad).toBeGreaterThan(swPeakRad);
    expect(Math.abs(computeFollowThroughOvershootRad(gsTau * 9, 'greatsword', 1))).toBe(0);
    expect(computeFollowThroughOvershootRad(gsTau, 'axe', -1)).toBeLessThan(0);

    const lightSag = computeIdleCarrySagPx(computeTotalMassKg('FloatingCaster', 'cloth', 'wand'), 'wand');
    const medSag = computeIdleCarrySagPx(computeTotalMassKg('Humanoid', 'medium', 'sword'), 'sword');
    const heavySag = computeIdleCarrySagPx(computeTotalMassKg('ColossalPinnacle', 'plate', 'greatsword'), 'greatsword');
    expect(lightSag).toBeGreaterThanOrEqual(0);
    expect(medSag).toBeGreaterThan(lightSag);
    expect(heavySag).toBeGreaterThan(medSag);
    expect(heavySag).toBeLessThanOrEqual(IDLE_CARRY_SAG_MAX_PX);

    for (const vx of [-280, -80, 0, 80, 280]) {
      const sway = computeHolsterStrapSwayPx(250, vx, 8.5);
      expect(Math.abs(sway)).toBeLessThanOrEqual(HOLSTER_STRAP_SWAY_MAX_PX + 1e-6);
    }
    expect(Math.abs(computeHolsterStrapSwayPx(0, 220, 8.5))).toBeGreaterThanOrEqual(1);
  });

  it('samples Two-Tier Glow-Materialize Swap (600ms standard vs 85ms heresy_quick) with complementary alphas & mass-scaled catchDipPx', () => {
    expect(GLOW_SWAP_STANDARD_MS).toBe(600);
    expect(GLOW_SWAP_HERESY_QUICK_MS).toBe(85);

    const stdStart = sampleGlowSwapState(0, 'standard', 'sword', 'greatsword');
    expect(stdStart.phase).toBe('dissolve_old');
    expect(stdStart.oldWeaponAlpha).toBe(1);
    expect(stdStart.newWeaponAlpha).toBe(0);
    expect(stdStart.holsterOldAlpha).toBe(0);
    expect(stdStart.holsterNewAlpha).toBe(1);
    expect(stdStart.isCrimsonLightning).toBe(false);

    const stdDissolve = sampleGlowSwapState(75, 'standard', 'sword', 'greatsword');
    expect(stdDissolve.phase).toBe('dissolve_old');
    expect(stdDissolve.oldWeaponAlpha + stdDissolve.holsterOldAlpha).toBeCloseTo(1, 6);
    expect(stdDissolve.catchDipPx).toBe(0);

    const stdInterp = sampleGlowSwapState(230, 'standard', 'sword', 'greatsword');
    expect(stdInterp.phase).toBe('stance_interp');
    expect(stdInterp.oldWeaponAlpha).toBe(0);
    expect(stdInterp.newWeaponAlpha).toBe(0);
    expect(stdInterp.glowIntensity).toBe(1);

    const stdSolidDagger = sampleGlowSwapState(600 * 0.76, 'standard', 'sword', 'throwing_daggers');
    const stdSolidGs = sampleGlowSwapState(600 * 0.76, 'standard', 'sword', 'greatsword');
    expect(stdSolidDagger.phase).toBe('settle');
    expect(stdSolidDagger.newWeaponAlpha).toBe(1);
    expect(stdSolidDagger.catchDipPx).toBeCloseTo(1, 5);
    expect(stdSolidGs.catchDipPx).toBeCloseTo(6, 5);
    expect(stdSolidGs.catchDipPx).toBeGreaterThan(stdSolidDagger.catchDipPx);

    const stdDone = sampleGlowSwapState(600, 'standard', 'sword', 'greatsword');
    expect(stdDone.phase).toBe('done');
    expect(stdDone.catchDipPx).toBe(0);
    expect(stdDone.newWeaponAlpha).toBe(1);
    expect(stdDone.glowIntensity).toBe(0);

    const heresySolidGs = sampleGlowSwapState(85 * 0.76, 'heresy_quick', 'sword', 'greatsword');
    expect(heresySolidGs.durationMs).toBe(85);
    expect(heresySolidGs.isCrimsonLightning).toBe(true);
    expect(heresySolidGs.catchDipPx).toBeCloseTo(6 * GLOW_SWAP_HERESY_DIP_SCALE, 5);

    const forward = sampleGlowSwapState(325, 'standard', 'axe', 'greatsword');
    const backward = sampleGlowSwapState(325, 'standard', 'axe', 'greatsword');
    expect(backward).toEqual(forward);
  });

  it('drives glow-materialize swap in BattleChoreographer with zero behind-the-back customOrigin and live catchDipPx', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword', holsterWeapon: 'greatsword' });
    choreo.setPhysicsTelemetryEnabled(true);

    choreo.playEquipSwap('greatsword', true, 'standard');
    let peakCatchDip = 0;
    let sawDissolveGlow = false;
    stepChoreo(clock, choreo, 660, 10, { now: 1000 }, (snap) => {
      expect(snap.attacker.customWeaponOrigin).toBeNull();
      if ((snap.attacker.weaponGlowMix ?? 0) > 0.2) sawDissolveGlow = true;
      const dip = snap.attacker.catchDipPx ?? 0;
      if (dip > peakCatchDip) peakCatchDip = dip;
    });

    expect(sawDissolveGlow).toBe(true);
    expect(peakCatchDip).toBeGreaterThanOrEqual(4.5);
    expect(peakCatchDip).toBeLessThanOrEqual(6.01);
    expect(choreo.getAttackerWeapon()).toBe('greatsword');
    expect(choreo.getHolsterWeapon()).toBe('sword');
    expect(choreo.getPhysicsTelemetry().hero.activeCatchDipPx).toBe(0);
  });
});

describe('Pass 2B-PHYS-2 — Zero Violations Across All 6 Existing Sword Clips & Telemetry Overhead', () => {
  it('produces zero AnatomyProfile violations on every solved frame of all 6 Sword clips', () => {
    expect(Object.keys(SWORD_CLIP_SET)).toHaveLength(6);

    const checkSolvedFrame = (arch: SkeletonArchetypeId, snap: ReturnType<BattleChoreographer['getSnapshot']>): void => {
      const f = snap.attacker.frame;
      const front = f.frontArmLocal;
      const back = f.backArmLocal;
      const violations: AnatomyViolation[] = [];
      clampAnatomyPose(
        arch,
        'sword',
        {
          shoulderRad: -front.upperAngleRad,
          elbowFlexRad: front.foreAngleRad - front.upperAngleRad,
          backShoulderRad: -back.upperAngleRad,
          backElbowFlexRad: back.foreAngleRad - back.upperAngleRad,
          torsoPitchRad: f.pose.torsoLeanRad,
        },
        violations,
      );
      expect(violations).toHaveLength(0);
    };

    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idlePools = createRenderPools();
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: idlePools, attackerWeapon: 'sword' });
    stepChoreo(idleClock, idleChoreo, 700, 16, { now: 1000 }, (snap) => checkSolvedFrame('Humanoid', snap));

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
      choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 300, targetMaxHp: 300 });
      stepChoreo(clock, choreo, 2500, 16, { now: 1000 }, (snap) => checkSolvedFrame('Humanoid', snap));
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicPools = createRenderPools();
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: vicPools, attackerWeapon: 'sword' });
    vicChoreo.playVictoryFlourish();
    stepChoreo(vicClock, vicChoreo, 1700, 16, { now: 1000 }, (snap) => checkSolvedFrame('Humanoid', snap));
  });

  it('reuses zero-allocation PhysicsTelemetryFrame and reports injected over-limit violations cleanly', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({
      clock,
      pools,
      attackerWeapon: 'greatsword',
      defenderArchetype: 'ColossalPinnacle',
      defenderWeapon: null,
    });
    choreo.setPhysicsTelemetryEnabled(true);

    const refA = choreo.getPhysicsTelemetry();
    const injected = choreo.injectAnatomyViolationTest();
    expect(injected.length).toBeGreaterThanOrEqual(4);
    const refB = choreo.getPhysicsTelemetry();
    expect(refB).toBe(refA);
    expect(refB.violationCount).toBe(injected.length);
    expect(refB.hero.totalMassKg).toBeCloseTo(computeTotalMassKg('Humanoid', 'medium', 'greatsword'), 6);
    expect(refB.target.totalMassKg).toBeCloseTo(computeTotalMassKg('ColossalPinnacle', 'medium'), 6);

    choreo.clearInjectedViolations();
    expect(choreo.getPhysicsTelemetry().violationCount).toBe(0);
  });
});
