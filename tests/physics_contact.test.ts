import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { ARENA_FLOOR_Y } from '../src/data/biomes.ts';
import {
  BODY_PIN_MAX_MS,
  BODY_PIN_MIN_MS,
  CLOCKWORK_KNEE_SINK_SCALE,
  COLOSSAL_MAX_KNEE_SINK_PX,
  FLOOR_BURIAL_MAX_PX,
  FLOOR_BURIAL_MIN_PX,
  MELEE_PARRY_MAX_DEG,
  MELEE_PARRY_MIN_DEG,
  SPARK_FLOOR_RESTITUTION,
  X_GUARD_TREMOR_HZ,
  sampleDampedHarmonicRad,
  sampleDefenderCue,
  sampleFloorBurial,
  sampleImpactSparkArc,
  sampleMeleeParryRebound,
  samplePinnedShaftTwang,
  solveFloorBurialParams,
} from '../src/presentation/physics/contact_solver.ts';
import {
  DEFENDER_CUE_KINDS,
  type DefenderCue,
  FLOOR_IMPALEMENT_MIN_DWELL_MS,
  HERO_ONLY_DEFENDER_CUE_KINDS,
  SHARED_DEFENDER_CUE_KINDS,
  SURFACE_MATERIAL_IDS,
  resolveHeroGuardCategory,
} from '../src/presentation/physics/physics_types.ts';
import { SKELETON_ARCHETYPE_IDS } from '../src/presentation/render/skeleton_types.ts';

const REFRESH_RATES_HZ = [30, 60, 90, 120, 144] as const;
const MELEE_WEAPONS: readonly WeaponId[] = ['sword', 'axe', 'greatsword', 'spear', 'gauntlets'];
const RAD_TO_DEG = 180 / Math.PI;

describe('Pass 2B-PHYS-4 — Unified 10-Cue Bidirectional Clash Engine', () => {
  it('maps all 10 weapons to the 3 canonical HeroGuardCategory buckets and exposes all 10 DefenderCueKinds', () => {
    expect(SHARED_DEFENDER_CUE_KINDS).toHaveLength(8);
    expect(HERO_ONLY_DEFENDER_CUE_KINDS).toHaveLength(2);
    expect(DEFENDER_CUE_KINDS).toHaveLength(10);

    for (const w of ['sword', 'axe', 'greatsword', 'spear'] as const) {
      expect(resolveHeroGuardCategory(w)).toBe('hilted_hafted');
    }
    for (const w of ['gauntlets', 'bow', 'throwing_daggers'] as const) {
      expect(resolveHeroGuardCategory(w)).toBe('brawler_martial');
    }
    for (const w of ['wand', 'tome', 'astral_orb'] as const) {
      expect(resolveHeroGuardCategory(w)).toBe('arcane_caster');
    }
    expect(WEAPON_IDS).toHaveLength(10);
  });

  it('enforces Deliberateness & Visual Separation across all 10 cues x 5 archetypes x 3 HeroGuardCategories', () => {
    const heroWeapons: readonly WeaponId[] = ['sword', 'gauntlets', 'wand'];
    for (const kind of DEFENDER_CUE_KINDS) {
      const dur = kind === 'x_guard_clash' ? 380 : kind === 'desperate_guard_break' ? 140 : 120;
      const cue: DefenderCue = { tMs: 100, durationMs: dur, kind, pressForce: 1.4, targetSocket: 'weaponContactSocket' };

      const before = sampleDefenderCue(cue, 50, 'Humanoid', -1);
      const after = sampleDefenderCue(cue, 100 + dur + 10, 'Humanoid', -1);
      expect(before.active).toBe(false);
      expect(after.active).toBe(false);
      expect(before.emitsSilverDome).toBe(false);
      expect(before.emitsSilverGhosts).toBe(false);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        let maxKneeSink = 0;
        let sawHoverDip = false;
        let sawCasterDust = false;
        let sawCrackingWard = false;

        for (let t = 0; t <= dur; t += 10) {
          const s = sampleDefenderCue(cue, 100 + t, arch, -1);
          expect(s.active).toBe(true);
          expect(s.emitsSilverDome).toBe(false);
          expect(s.emitsSilverGhosts).toBe(false);
          expect(Number.isFinite(s.offsetX)).toBe(true);
          expect(Number.isFinite(s.offsetY)).toBe(true);
          expect(Number.isFinite(s.tremorPx)).toBe(true);
          maxKneeSink = Math.max(maxKneeSink, s.kneeSinkPx);
          if (s.offsetY > 0) sawHoverDip = true;
          if (s.emitsBootDust) sawCasterDust = true;
          if (s.emitsCrackingWardPane) sawCrackingWard = true;
        }

        if (arch === 'FloatingCaster') {
          expect(maxKneeSink).toBe(0);
          expect(sawCasterDust).toBe(false);
          if (kind === 'x_guard_clash' || kind === 'desperate_guard_break') {
            expect(sawHoverDip).toBe(true);
            expect(sawCrackingWard).toBe(true);
          }
        }
        if (arch === 'ColossalPinnacle') {
          expect(maxKneeSink).toBeLessThanOrEqual(COLOSSAL_MAX_KNEE_SINK_PX + 1e-6);
        }
      }

      for (const w of heroWeapons) {
        const s = sampleDefenderCue(cue, 100 + dur * 0.5, 'Humanoid', 1, {
          isHeroDefending: true,
          defenderWeaponId: w,
        });
        expect(s.emitsSilverDome).toBe(false);
        expect(s.emitsSilverGhosts).toBe(false);
        if (w === 'sword') expect(s.archetypeAdapter).toBe('hero_hilted_hafted');
        if (w === 'gauntlets') expect(s.archetypeAdapter).toBe('hero_brawler_martial');
        if (w === 'wand') {
          expect(s.archetypeAdapter).toBe('hero_arcane_ward_pane');
          if (kind === 'x_guard_clash' || kind === 'desperate_guard_break' || kind === 'shield_eyes_brace') {
            expect(s.emitsCrackingWardPane).toBe(true);
          }
        }
      }
    }
  });

  it('verifies failed_sidestep, desperate_guard_break, x_guard_clash (24-30 Hz tremor + progressive knee sink), Clockwork 0.55x, ground_drag_yank & grab_and_throw symmetry', () => {
    const sidestepCue: DefenderCue = { tMs: 0, durationMs: 120, kind: 'failed_sidestep', pressForce: 1.0 };
    const sideHero = sampleDefenderCue(sidestepCue, 78, 'Humanoid', 1);
    const sideEnemy = sampleDefenderCue(sidestepCue, 78, 'Humanoid', -1);
    expect(sideHero.offsetX).toBeLessThanOrEqual(-8);
    expect(sideHero.offsetX).toBeGreaterThanOrEqual(-12);
    expect(sideEnemy.offsetX).toBeCloseTo(-sideHero.offsetX, 6);
    expect(sideHero.emitsBootDust).toBe(true);

    const guardBreakCue: DefenderCue = { tMs: 0, durationMs: 140, kind: 'desperate_guard_break', pressForce: 1.2 };
    const gbHold = sampleDefenderCue(guardBreakCue, 70, 'Humanoid', -1);
    const gbSnap = sampleDefenderCue(guardBreakCue, 125, 'Humanoid', -1);
    expect(gbHold.guardBroken).toBe(false);
    expect(gbHold.emitsRawSparks).toBe(true);
    expect(gbSnap.guardBroken).toBe(true);

    const clashCue: DefenderCue = { tMs: 0, durationMs: 380, kind: 'x_guard_clash', pressForce: 1.5 };
    expect(X_GUARD_TREMOR_HZ).toBeGreaterThanOrEqual(24);
    expect(X_GUARD_TREMOR_HZ).toBeLessThanOrEqual(30);
    let zeroCrossings = 0;
    let prevSign = 0;
    for (let ms = 2; ms <= 300; ms += 2) {
      const s = sampleDefenderCue(clashCue, ms, 'Humanoid', -1);
      const sign = Math.sign(s.tremorPx);
      if (prevSign !== 0 && sign !== 0 && sign !== prevSign) zeroCrossings += 1;
      if (sign !== 0) prevSign = sign;
      expect(Math.abs(s.tremorPx)).toBeLessThanOrEqual(1.0001);
    }
    const measuredHz = zeroCrossings / (2 * 0.298);
    expect(measuredHz).toBeGreaterThanOrEqual(24);
    expect(measuredHz).toBeLessThanOrEqual(30);

    const clashEarly = sampleDefenderCue(clashCue, 80, 'Humanoid', -1);
    const clashLate = sampleDefenderCue(clashCue, 310, 'Humanoid', -1);
    const clashClock = sampleDefenderCue(clashCue, 310, 'ClockworkConstruct', -1);
    const clashBreak = sampleDefenderCue(clashCue, 355, 'Humanoid', -1);
    expect(clashLate.kneeSinkPx).toBeGreaterThan(clashEarly.kneeSinkPx);
    expect(clashClock.kneeSinkPx / clashLate.kneeSinkPx).toBeCloseTo(CLOCKWORK_KNEE_SINK_SCALE, 5);
    expect(clashBreak.guardBroken).toBe(true);
    expect(clashLate.emitsRawSparks).toBe(true);
    expect(clashLate.emitsBootDust).toBe(true);

    const dragCue: DefenderCue = { tMs: 0, durationMs: 260, kind: 'ground_drag_yank', pressForce: 1.0 };
    const dragSnag = sampleDefenderCue(dragCue, 25, 'Humanoid', 1);
    const dragPullPos = sampleDefenderCue(dragCue, 200, 'Humanoid', 1);
    const dragPullNeg = sampleDefenderCue(dragCue, 200, 'Humanoid', -1);
    expect(Math.abs(dragSnag.tremorPx)).toBeGreaterThan(0);
    expect(dragSnag.offsetX).toBe(0);
    expect(dragPullPos.offsetX).toBeGreaterThan(10);
    expect(dragPullNeg.offsetX).toBeCloseTo(-dragPullPos.offsetX, 6);

    const throwCue: DefenderCue = { tMs: 0, durationMs: 320, kind: 'grab_and_throw', pressForce: 1.2 };
    const grabLift = sampleDefenderCue(throwCue, 110, 'Humanoid', 1);
    const throwPos = sampleDefenderCue(throwCue, 280, 'Humanoid', 1);
    const throwNeg = sampleDefenderCue(throwCue, 280, 'Humanoid', -1);
    expect(grabLift.offsetY).toBeLessThan(-8);
    expect(throwPos.offsetX).toBeLessThan(-10);
    expect(throwNeg.offsetX).toBeCloseTo(-throwPos.offsetX, 6);
  });
});

describe('Pass 2B-PHYS-4 — Floor-Burial Penetration & Static-Friction Pry-Out', () => {
  it('scales penetration inversely with surface hardness (forest_loam > polished_marble), clamps [3, 14]px, enforces dwell >= 500ms, and runs ~90ms pry tremor', () => {
    const loam = solveFloorBurialParams({
      weaponId: 'greatsword',
      surfaceId: 'forest_loam',
      impactEnergyJ: 2400,
      allowFloorBurial: true,
      requestedDwellMs: 120,
    });
    const marble = solveFloorBurialParams({
      weaponId: 'greatsword',
      surfaceId: 'polished_marble',
      impactEnergyJ: 2400,
      allowFloorBurial: true,
      requestedDwellMs: 120,
    });

    expect(loam.allowed).toBe(true);
    expect(loam.penetrationPx).toBeGreaterThan(marble.penetrationPx);
    expect(loam.penetrationPx).toBeGreaterThanOrEqual(FLOOR_BURIAL_MIN_PX);
    expect(loam.penetrationPx).toBeLessThanOrEqual(FLOOR_BURIAL_MAX_PX);
    expect(marble.penetrationPx).toBeGreaterThanOrEqual(FLOOR_BURIAL_MIN_PX);
    expect(loam.dwellMs).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
    expect(marble.dwellMs).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
    expect(loam.pryDurationMs).toBe(90);
    expect(loam.emitsSoilClods).toBe(true);
    expect(loam.emitsMetalSparks).toBe(false);
    expect(marble.emitsMetalSparks).toBe(true);
    expect(marble.emitsSoilClods).toBe(false);

    const impactSample = sampleFloorBurial(marble, 10);
    expect(impactSample.phase).toBe('buried_dwell');
    expect(impactSample.buriedDepthPx).toBe(marble.penetrationPx);
    expect(impactSample.twinVDebrisTrigger).toBe(true);
    expect(impactSample.emitsSparks).toBe(true);

    const midDwell = sampleFloorBurial(marble, 320);
    expect(midDwell.phase).toBe('buried_dwell');
    expect(midDwell.pryTremorPx).toBe(0);
    expect(midDwell.freed).toBe(false);

    let maxPryTremor = 0;
    let sawReleaseDebris = false;
    for (let ms = marble.dwellMs; ms < marble.totalDurationMs; ms += 3) {
      const p = sampleFloorBurial(marble, ms);
      expect(p.phase).toBe('pry_tremor');
      maxPryTremor = Math.max(maxPryTremor, Math.abs(p.pryTremorPx));
      if (p.twinVDebrisTrigger) sawReleaseDebris = true;
    }
    expect(maxPryTremor).toBeGreaterThanOrEqual(1.0);
    expect(maxPryTremor).toBeLessThanOrEqual(2.01);
    expect(sawReleaseDebris).toBe(true);

    const freed = sampleFloorBurial(marble, marble.totalDurationMs + 5);
    expect(freed.phase).toBe('freed');
    expect(freed.freed).toBe(true);
    expect(freed.buriedDepthPx).toBe(0);

    const disallowed = solveFloorBurialParams({
      weaponId: 'sword',
      surfaceId: 'ashlar_stone',
      impactEnergyJ: 2400,
      allowFloorBurial: false,
    });
    expect(disallowed.allowed).toBe(false);
    expect(disallowed.penetrationPx).toBe(0);
    expect(sampleFloorBurial(disallowed, 50).phase).toBe('inactive');
  });

  it('produces strictly finite clamped depths under fast-check fuzzing across all weapons and surfaces', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...WEAPON_IDS),
        fc.constantFrom(...SURFACE_MATERIAL_IDS),
        fc.double({ min: -500, max: 50000, noNaN: false }),
        fc.double({ min: -100, max: 2000, noNaN: false }),
        (weaponId, surfaceId, energy, tMs) => {
          const params = solveFloorBurialParams({
            weaponId,
            surfaceId,
            impactEnergyJ: energy,
            allowFloorBurial: true,
          });
          expect(Number.isFinite(params.penetrationPx)).toBe(true);
          expect(params.penetrationPx).toBeGreaterThanOrEqual(FLOOR_BURIAL_MIN_PX);
          expect(params.penetrationPx).toBeLessThanOrEqual(FLOOR_BURIAL_MAX_PX);
          expect(params.dwellMs).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
          const s = sampleFloorBurial(params, tMs);
          expect(Number.isFinite(s.buriedDepthPx)).toBe(true);
          expect(Number.isFinite(s.pryTremorPx)).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Pass 2B-PHYS-4 — Damped Harmonic Twang, Melee Parry Bounce-Back & Spark Bounce', () => {
  it('decays damped harmonic envelope monotonically and achieves < 1e-9 parity across 30/60/90/120/144 Hz', () => {
    const bodyPin = samplePinnedShaftTwang({ mode: 'body_pin', durationMs: 220 }, 0);
    expect(bodyPin.dwellMs).toBeGreaterThanOrEqual(BODY_PIN_MIN_MS);
    expect(bodyPin.dwellMs).toBeLessThanOrEqual(BODY_PIN_MAX_MS);
    expect(bodyPin.gravitySagRad).toBe(0);

    const floorPin = samplePinnedShaftTwang({ mode: 'floor_pin', durationMs: 300, hangingMassKg: 90 }, 240);
    expect(floorPin.dwellMs).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
    expect(floorPin.gravitySagRad).toBeGreaterThan(0.03);
    expect(floorPin.motionBlurIntensity).toBeGreaterThan(0);

    let prevEnv = Number.POSITIVE_INFINITY;
    for (let ms = 0; ms <= 500; ms += 10) {
      const s = samplePinnedShaftTwang({ mode: 'floor_pin', durationMs: 560, hangingMassKg: 80 }, ms);
      expect(s.envelopeRad).toBeLessThanOrEqual(prevEnv + 1e-12);
      prevEnv = s.envelopeRad;
    }

    const queryMs = 100;
    const reference = sampleDampedHarmonicRad(queryMs, 0.25, 0.2, 58);
    for (const hz of REFRESH_RATES_HZ) {
      const dt = 1000 / hz;
      const steps = Math.round(queryMs / dt);
      const t = steps * dt;
      const direct = sampleDampedHarmonicRad(t, 0.25, 0.2, 58);
      const exact = 0.25 * Math.exp(-0.2 * 58 * (t * 0.001)) * Math.sin(58 * (t * 0.001));
      expect(Math.abs(direct - exact)).toBeLessThan(1e-9);
    }
    expect(Math.abs(reference - sampleDampedHarmonicRad(queryMs, 0.25, 0.2, 58))).toBe(0);
  });

  it('bounds Procedural Melee Parry Bounce-Back strictly within [10 deg, 18 deg] across all 5 melee weapons', () => {
    const peaksDeg: Record<string, number> = {};
    for (const weaponId of MELEE_WEAPONS) {
      let maxAbsDeg = 0;
      const probe = sampleMeleeParryRebound(weaponId, 1, 1);
      for (let ms = 0.5; ms <= probe.durationMs; ms += 0.5) {
        const s = sampleMeleeParryRebound(weaponId, ms, 1);
        maxAbsDeg = Math.max(maxAbsDeg, Math.abs(s.reboundAngleRad) * RAD_TO_DEG);
      }
      peaksDeg[weaponId] = maxAbsDeg;
      expect(maxAbsDeg).toBeGreaterThanOrEqual(MELEE_PARRY_MIN_DEG - 0.05);
      expect(maxAbsDeg).toBeLessThanOrEqual(MELEE_PARRY_MAX_DEG + 0.05);

      const pos = sampleMeleeParryRebound(weaponId, 25, 1);
      const neg = sampleMeleeParryRebound(weaponId, 25, -1);
      expect(neg.reboundAngleRad).toBeCloseTo(-pos.reboundAngleRad, 9);
    }
    expect(peaksDeg.sword!).toBeGreaterThan(peaksDeg.greatsword!);
  });

  it('inherits strike tangent velocity on sparks with a single e = 0.35 FLOOR_Y bounce and never penetrates below FLOOR_Y', () => {
    expect(SPARK_FLOOR_RESTITUTION).toBe(0.35);

    fc.assert(
      fc.property(
        fc.double({ min: 80, max: 400, noNaN: true }),
        fc.double({ min: 100, max: ARENA_FLOOR_Y, noNaN: true }),
        fc.double({ min: -260, max: 260, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: 0, max: 1400, noNaN: true }),
        (ox, oy, tvx, tvy, tMs) => {
          const s = sampleImpactSparkArc(
            { originX: ox, originY: oy, strikeTangentVx: tvx, strikeTangentVy: tvy, floorY: ARENA_FLOOR_Y },
            tMs,
          );
          expect(Number.isFinite(s.x)).toBe(true);
          expect(Number.isFinite(s.y)).toBe(true);
          expect(s.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        },
      ),
      { numRuns: 200 },
    );

    const sparkIn = {
      originX: 300,
      originY: ARENA_FLOOR_Y - 24,
      strikeTangentVx: 140,
      strikeTangentVy: 40,
      floorY: ARENA_FLOOR_Y,
    };
    const early = sampleImpactSparkArc(sparkIn, 10);
    expect(early.bounced).toBe(false);
    expect(early.vx).toBeGreaterThan(80);
    const bounceMs = early.bounceTimeMs;
    const preBounce = sampleImpactSparkArc(sparkIn, Math.max(0, bounceMs - 1));
    const postBounce = sampleImpactSparkArc(sparkIn, bounceMs + 1);
    expect(postBounce.bounced).toBe(true);
    expect(postBounce.vy).toBeLessThan(0);
    expect(Math.abs(postBounce.vy) / Math.max(1, preBounce.vy)).toBeCloseTo(SPARK_FLOOR_RESTITUTION, 1);
    const late = sampleImpactSparkArc(sparkIn, bounceMs + 600);
    expect(late.settled).toBe(true);
    expect(late.y).toBe(ARENA_FLOOR_Y);
  });

  it('evaluates 1,000 full contact solver frames (cue + burial + twang + parry + spark) strictly below 1.0 ms per 2-fighter frame', () => {
    const cue: DefenderCue = { tMs: 0, durationMs: 380, kind: 'x_guard_clash', pressForce: 1.3 };
    const burial = solveFloorBurialParams({
      weaponId: 'greatsword',
      surfaceId: 'ashlar_stone',
      impactEnergyJ: 2600,
      allowFloorBurial: true,
    });
    const twangIn = { mode: 'floor_pin' as const, durationMs: 560, hangingMassKg: 85 };
    const sparkIn = { originX: 300, originY: ARENA_FLOOR_Y - 20, strikeTangentVx: 120, strikeTangentVy: -40 };

    const cueOut = sampleDefenderCue(cue, 0, 'Humanoid', -1);
    const burialOut = sampleFloorBurial(burial, 0);
    const twangOut = samplePinnedShaftTwang(twangIn, 0);
    const parryOut = sampleMeleeParryRebound('greatsword', 0, 1);
    const sparkOut = sampleImpactSparkArc(sparkIn, 0);

    const t0 = performance.now();
    let checksum = 0;
    for (let i = 0; i < 1000; i += 1) {
      const ms = (i * 0.6) % 600;
      sampleDefenderCue(cue, ms, 'Humanoid', -1, undefined, cueOut);
      sampleFloorBurial(burial, ms, burialOut);
      samplePinnedShaftTwang(twangIn, ms, twangOut);
      sampleMeleeParryRebound('greatsword', ms * 0.25, 1, parryOut);
      sampleImpactSparkArc(sparkIn, ms, sparkOut);
      checksum += cueOut.kneeSinkPx + burialOut.buriedDepthPx + twangOut.angleOffsetRad + parryOut.reboundAngleRad + sparkOut.y;
    }
    const totalMs = performance.now() - t0;
    const per2FighterFrameMs = (totalMs / 1000) * 2;
    console.log(
      `[bench] 1,000 contact evals (cue+burial+twang+parry+spark): total=${totalMs.toFixed(4)}ms, 2-fighter-frame=${per2FighterFrameMs.toFixed(6)}ms`,
    );
    expect(Number.isFinite(checksum)).toBe(true);
    expect(per2FighterFrameMs).toBeLessThan(1.0);
  });
});
