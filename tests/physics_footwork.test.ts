import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { BIOMES } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  DODGE_ARENA_MARGIN_PX,
  getArenaLeftBound,
  getArenaRightBound,
  stepDodgeGhosts,
} from '../src/presentation/battle/dodge_death.ts';
import {
  GLOW_SWAP_HERESY_QUICK_MS,
  GLOW_SWAP_STANDARD_MS,
  sampleGlowSwapState,
} from '../src/presentation/physics/anatomy_constraints.ts';
import {
  CONTACT_SHADOW_MIN_CORE_PX,
  FLINCH_HIT_WEIGHTS,
  HEAVY_STRIDE_SCALE,
  LEG_LOCOMOTION_PHASES,
  MONUMENTAL_MAX_BRACE_PX,
  RUNWAY_EDGE_MARGIN_PX,
  sampleAthleticDodgeFootwork,
  sampleFlinchFootwork,
  solveContactShadow,
  solvePhaseLegTargets,
  solveTwoBoneLegIk,
} from '../src/presentation/physics/footwork_solver.ts';
import { SKELETON_ANATOMY_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  DualBufferCompositor,
  FLOOR_Y,
  LOGICAL_WIDTH,
  hexToAbgr,
  unpackRgba,
} from '../src/presentation/render/compositor.ts';
import {
  FLOATER_FADE_START_FRACTION,
  PARTICLE_FADE_START_FRACTION,
  computeFloaterTailAlpha,
  computeParticleTailAlpha,
  createRenderPools,
} from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  SkeletonRig,
} from '../src/presentation/render/skeletons.ts';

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

describe('Pass 2B-PHYS-3 — Tiered Flinch Footwork & 5-Archetype Fidelity', () => {
  it('distinguishes setup Micro-Brace Slide (1-3px, 0 lift, sole dust) from Normal/Heavy/Finisher Catch-Step (5-10px, 2-3px lift, heel dust)', () => {
    let maxSetupSlide = 0;
    let maxSetupLift = 0;
    let sawSetupSoleDust = false;
    let sawSetupHeelDust = false;

    for (let ms = 0; ms <= 160; ms += 4) {
      const s = sampleFlinchFootwork('Humanoid', 'setup', ms, 160, 1, 75);
      expect(s.kind).toBe('micro_brace_slide');
      maxSetupSlide = Math.max(maxSetupSlide, Math.abs(s.rootSlideX));
      maxSetupLift = Math.max(maxSetupLift, s.rearBootLiftPx);
      if (s.soleFrictionDust) sawSetupSoleDust = true;
      if (s.heelStompDust) sawSetupHeelDust = true;
    }

    expect(maxSetupSlide).toBeGreaterThanOrEqual(1);
    expect(maxSetupSlide).toBeLessThanOrEqual(3);
    expect(maxSetupLift).toBe(0);
    expect(sawSetupSoleDust).toBe(true);
    expect(sawSetupHeelDust).toBe(false);

    const peakStrides: Record<string, number> = {};
    for (const weight of ['normal', 'heavy', 'finisher'] as const) {
      let maxRearStride = 0;
      let maxLift = 0;
      let sawHeelDust = false;
      let liftAtHeelStomp = -1;

      for (let ms = 0; ms <= 240; ms += 4) {
        const s = sampleFlinchFootwork('Humanoid', weight, ms, 240, 1, 75);
        expect(s.kind).toBe('catch_step');
        maxRearStride = Math.max(maxRearStride, Math.abs(s.rearBootOffsetX));
        maxLift = Math.max(maxLift, s.rearBootLiftPx);
        if (s.heelStompDust && !sawHeelDust) {
          sawHeelDust = true;
          liftAtHeelStomp = s.rearBootLiftPx;
        }
      }

      peakStrides[weight] = maxRearStride;
      expect(maxRearStride).toBeGreaterThanOrEqual(5);
      expect(maxRearStride).toBeLessThanOrEqual(10);
      expect(maxLift).toBeGreaterThanOrEqual(2);
      expect(maxLift).toBeLessThanOrEqual(3.01);
      expect(sawHeelDust).toBe(true);
      expect(liftAtHeelStomp).toBe(0);

      const endSample = sampleFlinchFootwork('Humanoid', weight, 240, 240, 1, 75);
      expect(endSample.rootSlideX).toBe(0);
      expect(endSample.rearBootOffsetX).toBe(0);
      expect(endSample.rearBootLiftPx).toBe(0);
      expect(endSample.heelStompDust).toBe(false);
    }

    expect(peakStrides.finisher!).toBeGreaterThan(peakStrides.heavy!);
    expect(peakStrides.heavy!).toBeGreaterThan(peakStrides.normal!);

    const lightStride = Math.abs(sampleFlinchFootwork('Humanoid', 'heavy', 120, 240, 1, 75).rearBootOffsetX);
    const heavyStride = Math.abs(sampleFlinchFootwork('Humanoid', 'heavy', 120, 240, 1, 110).rearBootOffsetX);
    expect(heavyStride).toBeLessThan(lightStride);

    const pos = sampleFlinchFootwork('Humanoid', 'finisher', 90, 240, 1, 75);
    const neg = sampleFlinchFootwork('Humanoid', 'finisher', 90, 240, -1, 75);
    expect(neg.rootSlideX).toBeCloseTo(-pos.rootSlideX, 6);
    expect(neg.rearBootOffsetX).toBeCloseTo(-pos.rearBootOffsetX, 6);
    expect(neg.rearBootLiftPx).toBeCloseTo(pos.rearBootLiftPx, 6);
  });

  it('respects all 5 archetype footworkMode profiles (HeavyBrute 0.65x, Clockwork stepped, FloatingCaster zero dust, Pinnacle <= 2px)', () => {
    const agilePeak = Math.abs(sampleFlinchFootwork('Humanoid', 'heavy', 132, 240, 1, 75).rearBootOffsetX);
    const heavyPeak = Math.abs(sampleFlinchFootwork('HeavyBrute', 'heavy', 132, 240, 1, 150).rearBootOffsetX);
    expect(heavyPeak / agilePeak).toBeCloseTo(HEAVY_STRIDE_SCALE, 2);

    const rigidLevels = new Set<number>();
    let rigidMaxLift = 0;
    for (let ms = 4; ms < 240; ms += 6) {
      const r = sampleFlinchFootwork('ClockworkConstruct', 'heavy', ms, 240, 1, 230);
      expect(r.footworkMode).toBe('grounded_rigid');
      expect(r.kind).toBe('rigid_brace_slide');
      rigidMaxLift = Math.max(rigidMaxLift, r.rearBootLiftPx);
      rigidLevels.add(Math.round(r.rootSlideX * 100) / 100);
    }
    expect(rigidMaxLift).toBe(0);
    expect(rigidLevels.size).toBeLessThanOrEqual(4);

    let casterPeakRecoil = 0;
    let casterPeakDip = 0;
    let casterDust = false;
    for (const weight of FLINCH_HIT_WEIGHTS) {
      for (let ms = 0; ms <= 240; ms += 8) {
        const c = sampleFlinchFootwork('FloatingCaster', weight, ms, 240, 1, 60);
        expect(c.footworkMode).toBe('hover_spring');
        expect(c.grounded).toBe(false);
        expect(c.rearBootLiftPx).toBe(0);
        if (c.soleFrictionDust || c.heelStompDust) casterDust = true;
        casterPeakRecoil = Math.max(casterPeakRecoil, Math.abs(c.aerialRecoilX));
        casterPeakDip = Math.max(casterPeakDip, c.pelvisDipPx);
      }
    }
    expect(casterPeakRecoil).toBeGreaterThan(2);
    expect(casterPeakDip).toBeGreaterThan(1);
    expect(casterDust).toBe(false);

    let pinnacleMax = 0;
    let pinnacleLift = 0;
    for (const weight of FLINCH_HIT_WEIGHTS) {
      for (let ms = 0; ms <= 240; ms += 8) {
        const p = sampleFlinchFootwork('ColossalPinnacle', weight, ms, 240, 1, 480);
        expect(p.footworkMode).toBe('monumental_brace');
        pinnacleMax = Math.max(pinnacleMax, Math.abs(p.rootSlideX));
        pinnacleLift = Math.max(pinnacleLift, p.rearBootLiftPx);
      }
    }
    expect(pinnacleMax).toBeGreaterThan(0.5);
    expect(pinnacleMax).toBeLessThanOrEqual(MONUMENTAL_MAX_BRACE_PX + 1e-6);
    expect(pinnacleLift).toBe(0);
  });
});

describe('Pass 2B-PHYS-3 — 4-Stage Athletic Dodge Footwork & Runway Fuzzing', () => {
  it('executes exact 4-stage progression (6px slip, 12px split duck, 18px sway, 4-6px tucked hop weave) symmetrically', () => {
    const s0 = sampleAthleticDodgeFootwork('Humanoid', 0, 135, 135, 1, 366, 480, 9);
    const s1 = sampleAthleticDodgeFootwork('Humanoid', 1, 135, 135, 1, 366, 480, 9);
    const s2 = sampleAthleticDodgeFootwork('Humanoid', 2, 135, 135, 1, 366, 480, 9);
    const s3Mid = sampleAthleticDodgeFootwork('Humanoid', 3, 67.5, 135, 1, 366, 480, 9);
    const s3End = sampleAthleticDodgeFootwork('Humanoid', 3, 135, 135, 1, 366, 480, 9);

    expect(s0.stage).toBe('slip_step');
    expect(s0.targetOffsetX).toBe(6);
    expect(s0.airborneLiftPx).toBe(0);

    expect(s1.stage).toBe('split_duck_step');
    expect(s1.targetOffsetX).toBe(12);
    expect(s1.pelvisDropDeltaPx).toBeGreaterThan(s0.pelvisDropDeltaPx);

    expect(s2.stage).toBe('counter_lunge_sway');
    expect(s2.targetOffsetX).toBe(18);

    expect(s3Mid.stage).toBe('tucked_hop_weave');
    expect(s3Mid.tuckedKnees).toBe(true);
    expect(s3Mid.legPhase).toBe('air_tuck');
    expect(s3Mid.airborneLiftPx).toBeGreaterThanOrEqual(4);
    expect(s3Mid.airborneLiftPx).toBeLessThanOrEqual(6);
    expect(s3End.targetOffsetX - s2.targetOffsetX).toBeGreaterThanOrEqual(4);
    expect(s3End.targetOffsetX - s2.targetOffsetX).toBeLessThanOrEqual(6);
    expect(s3End.airborneLiftPx).toBe(0);

    const neg2 = sampleAthleticDodgeFootwork('Humanoid', 2, 135, 135, -1, 114, 0, 9);
    expect(neg2.targetOffsetX).toBe(-18);
    expect(neg2.worldX).toBe(96);
  });

  it('never clips outside boundX +/- (bodyHalfW + 8) across Desktop 480x270 & Portrait 320x210 in +X and -X under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SKELETON_ARCHETYPE_IDS),
        fc.constantFrom('desktop' as const, 'portrait' as const),
        fc.constantFrom(1 as const, -1 as const),
        fc.integer({ min: 0, max: 6 }),
        fc.double({ min: 0, max: 200, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (arch, lane, evadeDir, hitIdx, elapsedMs, posRatio) => {
          const leftBound = getArenaLeftBound(lane);
          const rightBound = getArenaRightBound(lane);
          const halfW = SKELETON_ANATOMY_PROFILES[arch].bodyHalfWidthPx;
          const minSafe = leftBound + halfW + RUNWAY_EDGE_MARGIN_PX;
          const maxSafe = rightBound - halfW - RUNWAY_EDGE_MARGIN_PX;
          const startX = minSafe + (maxSafe - minSafe) * posRatio;
          const boundX = evadeDir === 1 ? rightBound : leftBound;

          const sample = sampleAthleticDodgeFootwork(arch, hitIdx, elapsedMs, 135, evadeDir, startX, boundX, halfW);
          expect(Number.isFinite(sample.worldX)).toBe(true);
          expect(Number.isFinite(sample.airborneLiftPx)).toBe(true);
          if (evadeDir === 1) {
            expect(sample.worldX).toBeLessThanOrEqual(rightBound - halfW - DODGE_ARENA_MARGIN_PX + 1e-6);
            expect(sample.worldX).toBeGreaterThanOrEqual(startX - 1e-6);
          } else {
            expect(sample.worldX).toBeGreaterThanOrEqual(leftBound + halfW + DODGE_ARENA_MARGIN_PX - 1e-6);
            expect(sample.worldX).toBeLessThanOrEqual(startX + 1e-6);
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('mutates DodgeGhostState ageMs in-place with zero per-frame object reallocation', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 366, facing: -1 });
    const ghostObj = { frame: rig.getSolvedFrame(), weaponId: 'sword' as const, ageMs: 0, maxLifeMs: 220, tintHex: '#dce8f5' };
    const ghosts = [ghostObj];
    stepDodgeGhosts(ghosts, 50);
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]).toBe(ghostObj);
    expect(ghostObj.ageMs).toBe(50);
    stepDodgeGhosts(ghosts, 180);
    expect(ghosts).toHaveLength(0);
  });
});

describe('Pass 2B-PHYS-3 — Phase-Driven 2-Bone Leg IK & Contact Shadow Solver', () => {
  it('enforces forward knee pole (zero inversion), exact bone lengths, and zero NaN even at full or degenerate reach', () => {
    const cases: readonly (readonly [number, number, number, number])[] = [
      [0, -16, -6, -2],
      [0, -16, 6, -2],
      [0, -16, 0, -2],
      [0, -16, 40, 40],
      [0, -16, -40, -60],
      [0, -16, 0, -16],
      [0, -16, Number.NaN, Number.POSITIVE_INFINITY],
    ];
    for (const [hx, hy, tx, ty] of cases) {
      const res = solveTwoBoneLegIk({
        hipX: hx,
        hipY: hy,
        targetAnkleX: tx,
        targetAnkleY: ty,
        thighLen: 8,
        shinLen: 8,
      });
      const c = res.chain;
      expect(Number.isFinite(c.kneeX)).toBe(true);
      expect(Number.isFinite(c.kneeY)).toBe(true);
      expect(Number.isFinite(c.ankleX)).toBe(true);
      expect(Number.isFinite(c.ankleY)).toBe(true);
      expect(res.kneeForwardSigned).toBeGreaterThanOrEqual(-1e-6);
      expect(res.kneeBendRad).toBeGreaterThanOrEqual(0);
      if (res.reachable && c.kneeY < -1.01) {
        expect(Math.hypot(c.kneeX - c.hipX, c.kneeY - c.hipY)).toBeCloseTo(8, 4);
        expect(Math.hypot(c.ankleX - c.kneeX, c.ankleY - c.kneeY)).toBeCloseTo(8, 4);
      }
    }
  });

  it('drives all 5 locomotion phases with landingEk scaling, FLOOR_Y grounding, acrobaticOverride opt-out, and FloatingCaster bypass', () => {
    for (const phase of LEG_LOCOMOTION_PHASES) {
      const t = solvePhaseLegTargets({
        archetype: 'Humanoid',
        phase,
        phaseProgress: 0.4,
        pelvisLocalX: 0,
        pelvisLocalY: -16,
        stanceSpreadPx: 6,
        airborneLiftPx: phase === 'air_tuck' || phase === 'landing_reach' ? 16 : 0,
        landingEk: 2400,
      });
      expect(t.bypassed).toBe(false);
      if (phase === 'crouch_load' || phase === 'landing_compress') {
        expect(t.frontGrounded).toBe(true);
        expect(t.backGrounded).toBe(true);
        expect(t.frontSoleWorldY).toBe(FLOOR_Y);
        expect(t.backSoleWorldY).toBe(FLOOR_Y);
      }
      if (phase === 'air_tuck') {
        expect(t.frontGrounded).toBe(false);
        expect(t.backGrounded).toBe(false);
        expect(t.frontSoleWorldY).toBeLessThan(FLOOR_Y - 16);
      }
    }

    const lowEk = solvePhaseLegTargets({
      archetype: 'Humanoid',
      phase: 'landing_compress',
      phaseProgress: 0.25,
      pelvisLocalX: 0,
      pelvisLocalY: -16,
      stanceSpreadPx: 6,
      airborneLiftPx: 0,
      landingEk: 200,
    });
    const highEk = solvePhaseLegTargets({
      archetype: 'Humanoid',
      phase: 'landing_compress',
      phaseProgress: 0.25,
      pelvisLocalX: 0,
      pelvisLocalY: -16,
      stanceSpreadPx: 6,
      airborneLiftPx: 0,
      landingEk: 4000,
    });
    expect(highEk.pelvisDropDeltaPx).toBeGreaterThan(lowEk.pelvisDropDeltaPx);

    const optOut = solvePhaseLegTargets({
      archetype: 'Humanoid',
      phase: 'air_tuck',
      phaseProgress: 0.5,
      pelvisLocalX: 0,
      pelvisLocalY: -16,
      stanceSpreadPx: 6,
      airborneLiftPx: 14,
      acrobaticOverride: true,
    });
    expect(optOut.bypassed).toBe(true);

    const casterBypass = solvePhaseLegTargets({
      archetype: 'FloatingCaster',
      phase: 'landing_compress',
      phaseProgress: 0.25,
      pelvisLocalX: 0,
      pelvisLocalY: -22,
      stanceSpreadPx: 5,
      airborneLiftPx: 0,
      landingEk: 3000,
    });
    expect(casterBypass.bypassed).toBe(true);
  });

  it('solves contact shadows pinned to FLOOR_Y reacting smoothly to altitude, |velocityX|, FloatingCaster hover, and >= 2px min core', () => {
    const grounded = solveContactShadow('Humanoid', 0, 0, 11, 3);
    const airborne = solveContactShadow('Humanoid', 48, 0, 11, 3);
    const dashing = solveContactShadow('Humanoid', 0, 260, 11, 3);
    const extremeHigh = solveContactShadow('Humanoid', 999, 0, 11, 3);
    const caster = solveContactShadow('FloatingCaster', 0, 0, 11, 3);

    expect(grounded.floorY).toBe(FLOOR_Y);
    expect(airborne.floorY).toBe(FLOOR_Y);
    expect(airborne.radiusX).toBeLessThan(grounded.radiusX);
    expect(airborne.radiusY).toBeLessThan(grounded.radiusY);
    expect(airborne.coreAlpha).toBeLessThan(grounded.coreAlpha);
    expect(airborne.outerAlpha).toBeLessThan(grounded.outerAlpha);

    expect(dashing.radiusX).toBeGreaterThan(grounded.radiusX);
    expect(dashing.radiusX).toBeLessThanOrEqual(grounded.radiusX * 1.3);

    expect(caster.radiusX).toBeLessThan(grounded.radiusX);
    expect(caster.coreAlpha).toBeLessThan(grounded.coreAlpha);

    expect(extremeHigh.radiusX).toBeGreaterThanOrEqual(CONTACT_SHADOW_MIN_CORE_PX);
    expect(extremeHigh.radiusY).toBeGreaterThanOrEqual(CONTACT_SHADOW_MIN_CORE_PX);
    expect(Number.isFinite(extremeHigh.coreAlpha)).toBe(true);
  });
});

describe('Pass 2B-PHYS-3 — 600ms Glow-Swap, Floater/Particle Tail Fadeouts & Live Integration', () => {
  it('enforces 600ms standard vs 85ms heresy_quick Glow-Swap timing across all 4 phases', () => {
    expect(GLOW_SWAP_STANDARD_MS).toBe(600);
    expect(GLOW_SWAP_HERESY_QUICK_MS).toBe(85);
    expect(sampleGlowSwapState(100, 'standard', 'sword', 'axe').phase).toBe('dissolve_old');
    expect(sampleGlowSwapState(220, 'standard', 'sword', 'axe').phase).toBe('stance_interp');
    expect(sampleGlowSwapState(380, 'standard', 'sword', 'axe').phase).toBe('materialize_new');
    expect(sampleGlowSwapState(520, 'standard', 'sword', 'axe').phase).toBe('settle');
    expect(sampleGlowSwapState(600, 'standard', 'sword', 'axe').phase).toBe('done');
    expect(sampleGlowSwapState(85, 'heresy_quick', 'sword', 'axe').phase).toBe('done');
  });

  it('holds floaters at 1.0 across 0-70% then fades 70-100%, holds particles 0-80% then fades 80-100%, and leaves zero alpha bleed', () => {
    expect(FLOATER_FADE_START_FRACTION).toBe(0.7);
    expect(PARTICLE_FADE_START_FRACTION).toBe(0.8);

    expect(computeFloaterTailAlpha(0, 1000)).toBe(1);
    expect(computeFloaterTailAlpha(700, 1000)).toBe(1);
    expect(computeFloaterTailAlpha(850, 1000)).toBeCloseTo(0.5, 5);
    expect(computeFloaterTailAlpha(1000, 1000)).toBe(0);

    expect(computeParticleTailAlpha(0, 1000)).toBe(1);
    expect(computeParticleTailAlpha(800, 1000)).toBe(1);
    expect(computeParticleTailAlpha(900, 1000)).toBeCloseTo(0.5, 5);
    expect(computeParticleTailAlpha(1000, 1000)).toBe(0);

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    comp.drawPixelText('88', 60, 60, '#ffffff', { alpha: 1 });
    const fullPx = unpackRgba(comp.colorPixels[60 * LOGICAL_WIDTH + 61] ?? 0);

    comp.clear('#000000');
    comp.drawPixelText('88', 60, 60, '#ffffff', { alpha: computeFloaterTailAlpha(850, 1000) });
    const fadedPx = unpackRgba(comp.colorPixels[60 * LOGICAL_WIDTH + 61] ?? 0);
    expect(fadedPx[0]).toBeGreaterThan(80);
    expect(fadedPx[0]).toBeLessThan(fullPx[0] - 80);

    comp.fillRect(10, 10, 4, 4, hexToAbgr('#ff0000'));
    const nextDraw = unpackRgba(comp.colorPixels[10 * LOGICAL_WIDTH + 10] ?? 0);
    expect(nextDraw).toEqual([255, 0, 0, 255]);
  });

  it('wires Gauntlets 4-hit Crit (setup Micro-Brace -> Hit 4 launch -> landing_compress) and FloatingCaster zero-dust flinch live', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: 'Humanoid' });
    choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 300, targetMaxHp: 300 });

    let sawLandingCompress = false;
    let sawAirTuck = false;
    let maxSetupRearLift = 0;

    stepChoreo(clock, choreo, 3600, 10, { now: 1000 }, (snap) => {
      const defLeg = choreo.getDefenderRig().getLegOverride();
      if (snap.triggeredGates.length >= 1 && snap.triggeredGates.length <= 3) {
        if (defLeg?.rearBootLiftPx) maxSetupRearLift = Math.max(maxSetupRearLift, defLeg.rearBootLiftPx);
      }
      if (defLeg?.phase === 'air_tuck') sawAirTuck = true;
      if (defLeg?.phase === 'landing_compress') sawLandingCompress = true;
    });

    expect(maxSetupRearLift).toBe(0);
    expect(sawAirTuck).toBe(true);
    expect(sawLandingCompress).toBe(true);

    const casterClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const casterPools = createRenderPools();
    const casterChoreo = new BattleChoreographer({
      clock: casterClock,
      pools: casterPools,
      attackerWeapon: 'sword',
      defenderArchetype: 'FloatingCaster',
      defenderWeapon: null,
    });
    casterChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', targetHp: 220, targetMaxHp: 220 });
    let casterBackDustAtFlinch = 0;
    const defHome = casterChoreo.getSnapshot().defender.homeX;
    stepChoreo(casterClock, casterChoreo, 1500, 10, { now: 1000 }, (snap) => {
      if (snap.triggeredGates.length === 1) {
        casterPools.combatFxPool.forEachActive((fx) => {
          if (fx.layer === 'back' && Math.abs(fx.x - defHome) < 25) casterBackDustAtFlinch += 1;
        });
      }
    });
    expect(casterBackDustAtFlinch).toBe(0);

    const comp = new DualBufferCompositor({ createCanvas: null });
    renderBattleScene(comp, casterChoreo.getSnapshot(), { biome: BIOMES[0]!, pools: casterPools });
    expect(ARCHETYPE_SPECS.FloatingCaster.isFloating).toBe(true);
  });
});
