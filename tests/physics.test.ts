import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { BIOME_IDS } from '../src/data/biomes.ts';
import { SKELETON_ARCHETYPE_IDS, type SkeletonArchetypeId } from '../src/presentation/render/skeleton_types.ts';
import {
  APEX_STALL_GRAVITY_SCALE,
  APEX_STALL_VELOCITY_PX_S,
  ARMOR_MASS_MODIFIERS_KG,
  ARMOR_WEIGHT_TIERS,
  BIOME_SURFACE_PROFILES,
  BIOME_TO_SURFACE_MATERIAL,
  DEFAULT_PHYSICS_CONFIG,
  DESCENT_GRAVITY_MULT,
  DESCENT_MASS_EXPONENT,
  FLOOR_IMPALEMENT_MIN_DWELL_MS,
  FORCE_TIERS,
  FORCE_TIER_BETA,
  HEROIC_GRAVITY_PX_S2,
  LAUNCH_MASS_EXPONENT,
  PIXELS_PER_METER,
  PUSH_MASS_EXPONENT,
  REFERENCE_MASS_KG,
  RUNWAY_EDGE_MARGIN_PX,
  SKELETON_ANATOMY_PROFILES,
  SKID_DIG_IN_FRACTION,
  SKID_DIG_IN_MU_MULT,
  SKIP_BOUNCE_RESTITUTION,
  SURFACE_MATERIAL_IDS,
  WEAPON_PHYSICS_PROFILES,
  getBiomeSurfaceProfile,
  type ArmorWeightTier,
  type DefenderCue,
  type EnvImpulseSlot,
  type ForceTier,
  type PhysicsAudioEvent,
  type PhysicsConfig,
  type SurfaceMaterialId,
} from '../src/presentation/physics/physics_types.ts';
import {
  computeAvailableRunwayPx,
  computeDescentGravity,
  computeEffectiveSkidMu,
  computeLandingFeedback,
  computeLandingKineticEnergy,
  computeLaunchVelocityY,
  computePushVelocityX,
  computeTotalMassKg,
  sampleAirborneTrajectory,
  sampleCoulombSkid,
  samplePullBreakaway,
  solveAirborneParams,
  solveCoulombSkidParams,
  solvePullBreakawayParams,
  type AirborneSample,
  type CoulombSkidSample,
  type PullBreakawaySample,
} from '../src/presentation/physics/kinematics_solver.ts';

const REFRESH_RATES_HZ = [30, 60, 90, 120, 144] as const;
const LIGHT_ARCHETYPES: readonly SkeletonArchetypeId[] = ['Humanoid', 'FloatingCaster'];
const HEAVY_ARCHETYPES: readonly SkeletonArchetypeId[] = ['HeavyBrute', 'ClockworkConstruct', 'ColossalPinnacle'];

describe('Physics canonical tables and contracts (Pass 2B-PHYS-1)', () => {
  it('exports exact canonical constants, modifiers, and default config', () => {
    expect(PIXELS_PER_METER).toBe(26);
    expect(HEROIC_GRAVITY_PX_S2).toBe(680);
    expect(APEX_STALL_VELOCITY_PX_S).toBe(35);
    expect(APEX_STALL_GRAVITY_SCALE).toBe(0.55);
    expect(DESCENT_GRAVITY_MULT).toBe(1.35);
    expect(DESCENT_MASS_EXPONENT).toBe(0.22);
    expect(LAUNCH_MASS_EXPONENT).toBe(0.45);
    expect(PUSH_MASS_EXPONENT).toBe(0.55);
    expect(REFERENCE_MASS_KG).toBe(75);
    expect(SKID_DIG_IN_FRACTION).toBe(0.75);
    expect(SKID_DIG_IN_MU_MULT).toBe(1.6);
    expect(SKIP_BOUNCE_RESTITUTION).toBe(0.28);
    expect(FLOOR_IMPALEMENT_MIN_DWELL_MS).toBe(500);
    expect(ARMOR_MASS_MODIFIERS_KG).toEqual({ cloth: 0, medium: 10, plate: 25 });
    expect(FORCE_TIER_BETA).toEqual({ normal: 1.0, crit: 1.25, heresy: 1.5 });
    const cfg: PhysicsConfig = DEFAULT_PHYSICS_CONFIG;
    expect(cfg).toEqual({ tier1Enabled: true, tier2Enabled: true, tier3Enabled: true, ambientPhysics: true });
  });

  it('covers all 5 skeletons, 10 weapons, 8 biomes, and downstream contracts', () => {
    expect(Object.keys(SKELETON_ANATOMY_PROFILES).sort()).toEqual([...SKELETON_ARCHETYPE_IDS].sort());
    expect(SKELETON_ANATOMY_PROFILES.Humanoid).toMatchObject({
      baseMassKg: 75, shoulderRangeRad: [-2.55, 1.85], minElbowFlexRad: 0.06,
      torsoLeanRangeRad: [-0.38, 0.48], locomotionStyle: 'grounded_agile',
    });
    expect(SKELETON_ANATOMY_PROFILES.HeavyBrute).toMatchObject({
      baseMassKg: 150, shoulderRangeRad: [-2.2, 1.55], minElbowFlexRad: 0.14,
      torsoLeanRangeRad: [-0.28, 0.36], locomotionStyle: 'grounded_heavy',
    });
    expect(SKELETON_ANATOMY_PROFILES.FloatingCaster).toMatchObject({
      baseMassKg: 60, shoulderRangeRad: [-2.45, 1.95], minElbowFlexRad: 0.1,
      torsoLeanRangeRad: [-0.35, 0.4], locomotionStyle: 'hover_spring',
    });
    expect(SKELETON_ANATOMY_PROFILES.ClockworkConstruct).toMatchObject({
      baseMassKg: 230, shoulderRangeRad: [-2.1, 1.5], minElbowFlexRad: 0.18,
      torsoLeanRangeRad: [-0.18, 0.24], locomotionStyle: 'grounded_rigid',
    });
    expect(SKELETON_ANATOMY_PROFILES.ColossalPinnacle).toMatchObject({
      baseMassKg: 480, shoulderRangeRad: [-1.95, 1.4], minElbowFlexRad: 0.16,
      torsoLeanRangeRad: [-0.16, 0.22], locomotionStyle: 'monumental_brace',
    });

    expect(Object.keys(WEAPON_PHYSICS_PROFILES).sort()).toEqual([...WEAPON_IDS].sort());
    const expectedWeapons: Record<WeaponId, readonly [number, number, number, number, number, number]> = {
      throwing_daggers: [0.4, 0.3, 0.65, 0, 0, 1],
      wand: [0.5, 0.42, 0.65, 0, 0, 1],
      tome: [1.4, 0.5, 0.55, 0, 0, 2],
      bow: [1.6, 0.48, 0.42, 6, 1.5, 2],
      sword: [1.8, 0.32, 0.42, 14, 3.5, 3],
      astral_orb: [2.0, 0.5, 0.55, 0, 0, 2],
      spear: [2.4, 0.54, 0.22, 18, 3.5, 5],
      gauntlets: [2.6, 0.5, 0.35, 0, 1.0, 2],
      axe: [3.8, 0.78, 0.22, 28, 7.5, 5],
      greatsword: [8.5, 0.62, 0.22, 35, 9.5, 6],
    };
    for (const id of WEAPON_IDS) {
      const p = WEAPON_PHYSICS_PROFILES[id];
      const [massKg, comRatio, wristLockCapRad, whipLagMs, overshootDeg, swapCatchDipPx] = expectedWeapons[id];
      expect(p).toMatchObject({ weaponId: id, massKg, comRatio, wristLockCapRad, whipLagMs, overshootDeg, swapCatchDipPx });
      expect(p.floorImpalementMinDwellMs).toBeGreaterThanOrEqual(500);
    }
    expect(computeTotalMassKg('Humanoid', 'plate', 'greatsword')).toBeCloseTo(108.5, 9);
    expect(computeTotalMassKg('FloatingCaster', 'cloth')).toBe(60);

    expect(Object.keys(BIOME_SURFACE_PROFILES).sort()).toEqual([...SURFACE_MATERIAL_IDS].sort());
    expect(Object.keys(BIOME_TO_SURFACE_MATERIAL).sort()).toEqual([...BIOME_IDS].sort());
    const expectedSurfaces: Record<SurfaceMaterialId, readonly [number, number, number, boolean]> = {
      damp_cobble: [0.85, 0.38, 0.65, true],
      ashlar_stone: [0.84, 0.4, 0.8, true],
      polished_marble: [0.72, 0.48, 0.55, true],
      forest_loam: [0.95, 0.15, 0.75, false],
      arcane_slate_blue: [0.78, 0.42, 0.6, true],
      arcane_obsidian_red: [0.78, 0.44, 0.65, true],
      arcane_monolith: [0.76, 0.45, 0.7, true],
      volcanic_basalt: [0.82, 0.35, 1.15, true],
    };
    const seen = new Set<SurfaceMaterialId>();
    for (const biomeId of BIOME_IDS) {
      const s = getBiomeSurfaceProfile(biomeId);
      seen.add(s.id);
      const [muKinetic, restitution, dustGain, emitsMetalSparks] = expectedSurfaces[s.id];
      expect(s).toMatchObject({ muKinetic, restitution, dustGain, emitsMetalSparks });
      expect(s.muStatic).toBeGreaterThan(s.muKinetic);
      expect(s.debrisTags.length).toBeGreaterThan(0);
    }
    expect(seen.size).toBe(8);

    const cue: DefenderCue = { kind: 'airborne_launch', startMs: 120, durationMs: 420, tier: 'crit', direction: 1, liftImpulsePxS: 260 };
    const slot: EnvImpulseSlot = { active: true, kind: 'landing_thud', originX: 300, originY: 216, radiusPx: 48, strength: 0.8, directionX: 1, ageMs: 0, durationMs: 240 };
    const audioEvt: PhysicsAudioEvent = { kind: 'landing_thud', surfaceId: 'ashlar_stone', worldX: 300, pan: 0.12, intensity: 0.75, kineticEnergyJ: 2400, atMs: 360 };
    expect(cue.kind).toBe('airborne_launch');
    expect(slot.kind).toBe('landing_thud');
    expect(audioEvt.pan).toBeCloseTo(0.12, 9);
  });
});

describe('Closed-form frame-rate invariance and finiteness', () => {
  it('produces zero NaN/Infinity across 30/60/90/120/144 Hz and malformed inputs', () => {
    const airParams = solveAirborneParams({ totalMassKg: 95, liftImpulsePxS: 280, tier: 'heresy' });
    const skidParams = solveCoulombSkidParams({
      archetype: 'Humanoid', totalMassKg: 95, pushImpulsePxS: 420, tier: 'heresy',
      surfaceId: 'polished_marble', startX: 280, boundX: 480, direction: 1,
    });
    const pullParams = solvePullBreakawayParams({
      archetype: 'HeavyBrute', totalMassKg: 175, pullImpulsePxS: 360, tier: 'crit',
      surfaceId: 'forest_loam', startX: 330, pullerBoundX: 150, direction: -1,
    });
    const maxMs = Math.max(airParams.totalDurationMs, skidParams.totalDurationMs, pullParams.totalDurationMs);

    for (const hz of REFRESH_RATES_HZ) {
      const dtMs = 1000 / hz;
      for (let t = 0; t <= maxMs + dtMs * 2; t += dtMs) {
        const a = sampleAirborneTrajectory(airParams, t);
        const s = sampleCoulombSkid(skidParams, t);
        const p = samplePullBreakaway(pullParams, t);
        for (const v of [a.offsetY, a.vy, a.bodyPitchRad, a.impactVelocityPxS, a.landingEk, s.offsetX, s.offsetY, s.vx, s.vy, s.decelerationPxS2, p.offsetX, p.vx]) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
    }

    const badAir = solveAirborneParams({ totalMassKg: Number.NaN, liftImpulsePxS: Number.POSITIVE_INFINITY, tier: 'normal', hoverGravityScale: Number.NaN, hoverDurationMs: -10 });
    const badSample = sampleAirborneTrajectory(badAir, Number.NaN);
    expect(Number.isFinite(badSample.offsetY)).toBe(true);
    expect(Number.isFinite(badSample.vy)).toBe(true);
    expect(Number.isFinite(badSample.landingEk)).toBe(true);
  });

  it('matches identically (< 1e-9) across 30/60/90/120/144 Hz, forward/backward scrubbing, and out reuse', () => {
    const airParams = solveAirborneParams({ totalMassKg: 110, liftImpulsePxS: 310, tier: 'crit' });
    const skidParams = solveCoulombSkidParams({
      archetype: 'FloatingCaster', totalMassKg: 62, pushImpulsePxS: 390, tier: 'heresy',
      surfaceId: 'arcane_monolith', startX: 250, boundX: 480, direction: 1,
    });
    const pullParams = solvePullBreakawayParams({
      archetype: 'Humanoid', totalMassKg: 85, pullImpulsePxS: 300, tier: 'normal',
      surfaceId: 'damp_cobble', startX: 320, pullerBoundX: 140, direction: -1,
    });

    const sharedTimesMs = [0, 25, 50, 100, 150, 250, 400, 600, 900];
    const airOut: AirborneSample = sampleAirborneTrajectory(airParams, 0);
    const skidOut: CoulombSkidSample = sampleCoulombSkid(skidParams, 0);
    const pullOut: PullBreakawaySample = samplePullBreakaway(pullParams, 0);

    for (const targetMs of sharedTimesMs) {
      const refA = sampleAirborneTrajectory(airParams, targetMs);
      const refS = sampleCoulombSkid(skidParams, targetMs);
      const refP = samplePullBreakaway(pullParams, targetMs);
      for (const hz of REFRESH_RATES_HZ) {
        const alignedMs = (Math.floor((targetMs * hz) / 1000) * 1000) / hz;
        const fwdA = sampleAirborneTrajectory(airParams, alignedMs);
        const revA = sampleAirborneTrajectory(airParams, alignedMs, airOut);
        expect(Math.abs(fwdA.offsetY - revA.offsetY)).toBeLessThan(1e-9);
        expect(Math.abs(fwdA.vy - revA.vy)).toBeLessThan(1e-9);
        expect(Math.abs(fwdA.landingEk - revA.landingEk)).toBeLessThan(1e-9);
      }
      const sA = sampleAirborneTrajectory(airParams, targetMs, airOut);
      const sS = sampleCoulombSkid(skidParams, targetMs, skidOut);
      const sP = samplePullBreakaway(pullParams, targetMs, pullOut);
      expect(Math.abs(sA.offsetY - refA.offsetY)).toBeLessThan(1e-9);
      expect(Math.abs(sA.vy - refA.vy)).toBeLessThan(1e-9);
      expect(Math.abs(sA.landingEk - refA.landingEk)).toBeLessThan(1e-9);
      expect(Math.abs(sS.offsetX - refS.offsetX)).toBeLessThan(1e-9);
      expect(Math.abs(sS.offsetY - refS.offsetY)).toBeLessThan(1e-9);
      expect(Math.abs(sS.vx - refS.vx)).toBeLessThan(1e-9);
      expect(Math.abs(sP.offsetX - refP.offsetX)).toBeLessThan(1e-9);
      expect(Math.abs(sP.vx - refP.vx)).toBeLessThan(1e-9);
    }
  });
});

describe('Asymmetric gravity, apex stall, hover envelope, and landing Ek invariants', () => {
  it('enforces heavier mass => lower launch, faster descent acceleration, and higher landingEk', () => {
    const ordered: readonly SkeletonArchetypeId[] = [
      'FloatingCaster', 'Humanoid', 'HeavyBrute', 'ClockworkConstruct', 'ColossalPinnacle',
    ];
    const solved = ordered.map((arch) => {
      const m = computeTotalMassKg(arch, 'medium', 'sword');
      return {
        mass: m,
        gFall: computeDescentGravity(m),
        params: solveAirborneParams({ totalMassKg: m, liftImpulsePxS: 260, tier: 'crit' }),
      };
    });
    for (let i = 1; i < solved.length; i += 1) {
      expect(solved[i]!.mass).toBeGreaterThan(solved[i - 1]!.mass);
      expect(solved[i]!.params.peakHeightPx).toBeLessThan(solved[i - 1]!.params.peakHeightPx);
      expect(solved[i]!.gFall).toBeGreaterThan(solved[i - 1]!.gFall);
      expect(solved[i]!.params.landingEk).toBeGreaterThan(solved[i - 1]!.params.landingEk);
    }

    fc.assert(
      fc.property(
        fc.double({ min: 60, max: 220, noNaN: true }),
        fc.double({ min: 15, max: 260, noNaN: true }),
        fc.double({ min: 140, max: 500, noNaN: true }),
        fc.constantFrom<ForceTier>(...FORCE_TIERS),
        (mLight, mDelta, impulse, tier) => {
          const mHeavy = mLight + mDelta;
          const pLight = solveAirborneParams({ totalMassKg: mLight, liftImpulsePxS: impulse, tier });
          const pHeavy = solveAirborneParams({ totalMassKg: mHeavy, liftImpulsePxS: impulse, tier });
          expect(pHeavy.peakHeightPx).toBeLessThan(pLight.peakHeightPx);
          expect(computeDescentGravity(mHeavy)).toBeGreaterThan(computeDescentGravity(mLight));
          expect(pHeavy.landingEk).toBeGreaterThan(pLight.landingEk);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('enforces Crit/Heresy mass-bypass, apex stall 0.55*g0, hover 0.05..0.08*g0, and floor clamp', () => {
    const heavyMass = computeTotalMassKg('HeavyBrute', 'plate', 'axe');
    const normal = solveAirborneParams({ totalMassKg: heavyMass, liftImpulsePxS: 240, tier: 'normal' });
    const crit = solveAirborneParams({ totalMassKg: heavyMass, liftImpulsePxS: 240, tier: 'crit' });
    const heresy = solveAirborneParams({ totalMassKg: heavyMass, liftImpulsePxS: 240, tier: 'heresy' });
    expect(Math.abs(heresy.vy0)).toBeGreaterThan(Math.abs(crit.vy0));
    expect(Math.abs(crit.vy0)).toBeGreaterThan(Math.abs(normal.vy0));
    expect(heresy.peakHeightPx).toBeGreaterThan(crit.peakHeightPx);
    expect(crit.peakHeightPx).toBeGreaterThan(normal.peakHeightPx);

    const std = solveAirborneParams({ totalMassKg: 75, liftImpulsePxS: 260, tier: 'normal' });
    const ascT1 = std.tAscentEndSec * 400;
    const ascA = (sampleAirborneTrajectory(std, ascT1 + 10).vy - sampleAirborneTrajectory(std, ascT1).vy) / 0.01;
    expect(ascA).toBeCloseTo(HEROIC_GRAVITY_PX_S2, 5);

    const apexMidMs = ((std.tAscentEndSec + std.tPeakSec) * 0.5) * 1000;
    const apexS1 = sampleAirborneTrajectory(std, apexMidMs);
    const apexS2 = sampleAirborneTrajectory(std, apexMidMs + 5);
    expect(apexS1.phase).toBe('apex');
    expect(Math.abs(apexS1.vy)).toBeLessThan(APEX_STALL_VELOCITY_PX_S);
    expect((apexS2.vy - apexS1.vy) / 0.005).toBeCloseTo(HEROIC_GRAVITY_PX_S2 * APEX_STALL_GRAVITY_SCALE, 5);

    const spearHang = solveAirborneParams({ totalMassKg: 75, liftImpulsePxS: 260, tier: 'crit', hoverGravityScale: 0.06, hoverDurationMs: 60 });
    const hangStartMs = spearHang.tPeakSec * 1000 + 10;
    const hangS1 = sampleAirborneTrajectory(spearHang, hangStartMs);
    const hangS2 = sampleAirborneTrajectory(spearHang, hangStartMs + 20);
    expect(hangS1.phase).toBe('apex');
    expect((hangS2.vy - hangS1.vy) / 0.02).toBeCloseTo(0.06 * HEROIC_GRAVITY_PX_S2, 5);

    const bowHover = solveAirborneParams({ totalMassKg: 75, liftImpulsePxS: 260, tier: 'heresy', hoverGravityScale: 0.01 });
    expect(bowHover.gApexUp).toBeCloseTo(0.05 * HEROIC_GRAVITY_PX_S2, 6);
    expect(bowHover.totalDurationMs).toBeGreaterThan(std.totalDurationMs);

    for (let i = 0; i <= 100; i += 1) {
      expect(sampleAirborneTrajectory(std, (std.totalDurationMs * i) / 100).offsetY).toBeLessThanOrEqual(0);
    }
    const landed = sampleAirborneTrajectory(std, std.totalDurationMs);
    expect(landed.offsetY).toBe(0);
    expect(landed.phase).toBe('landed');

    expect(computeLaunchVelocityY(0, 75, 'normal')).toBe(0);
    expect(computePushVelocityX(0, 75, 'normal')).toBe(0);
    expect(computeLandingKineticEnergy(75, 260)).toBeCloseTo(3750, 6);
    expect(computeLandingFeedback(0)).toEqual({ cameraThudPx: 0, dustIntensity: 0 });
    expect(computeLandingFeedback(500).cameraThudPx).toBe(1);
    expect(computeLandingFeedback(2400).cameraThudPx).toBe(2);
    expect(computeLandingFeedback(7500)).toEqual({ cameraThudPx: 3, dustIntensity: 1 });
  });
});

describe('Runway-clamped Coulomb skid, Boot Dig-In, skip-bounce, and pull breakaway', () => {
  it('fuzz-proves zero runway overshoots across 480x270 and 320x210 Portrait in +X and -X', () => {
    const boundsArb = fc.constantFrom<readonly [number, number]>([0, 480], [80, 400], [0, 320]);
    fc.assert(
      fc.property(
        fc.constantFrom<SkeletonArchetypeId>(...SKELETON_ARCHETYPE_IDS),
        fc.constantFrom<ArmorWeightTier>(...ARMOR_WEIGHT_TIERS),
        fc.constantFrom<WeaponId>(...WEAPON_IDS),
        fc.constantFrom<SurfaceMaterialId>(...SURFACE_MATERIAL_IDS),
        fc.constantFrom<ForceTier>(...FORCE_TIERS),
        fc.constantFrom<1 | -1>(1, -1),
        boundsArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        (arch, armor, weapon, surfaceId, tier, dir, [minX, maxX], posFrac, impulse) => {
          const startX = minX + (maxX - minX) * posFrac;
          const boundX = dir === 1 ? maxX : minX;
          const mass = computeTotalMassKg(arch, armor, weapon);
          const halfW = SKELETON_ANATOMY_PROFILES[arch].bodyHalfWidthPx;
          const expectedDMax = Math.max(0, Math.abs(boundX - startX) - halfW - RUNWAY_EDGE_MARGIN_PX);
          expect(computeAvailableRunwayPx(startX, boundX, halfW, dir)).toBeCloseTo(expectedDMax, 9);

          const params = solveCoulombSkidParams({
            archetype: arch, totalMassKg: mass, pushImpulsePxS: impulse,
            tier, surfaceId, startX, boundX, direction: dir,
          });
          expect(params.totalDistancePx).toBeLessThanOrEqual(expectedDMax + 1e-9);
          expect(params.muEffective).toBeCloseTo(computeEffectiveSkidMu(BIOME_SURFACE_PROFILES[surfaceId].muKinetic), 9);

          let peakAbsDisp = 0;
          for (const frac of [0, 0.25, 0.5, 0.74, 0.75, 0.85, 0.99, 1.0, 1.2]) {
            const s = sampleCoulombSkid(params, params.totalDurationMs * frac);
            peakAbsDisp = Math.max(peakAbsDisp, Math.abs(s.offsetX));
            expect(Math.abs(s.offsetX)).toBeLessThanOrEqual(expectedDMax + 1e-9);
            if (Math.abs(s.offsetX) > 1e-9) expect(Math.sign(s.offsetX)).toBe(dir);
            if (params.totalDurationMs > 0) {
              if (frac < SKID_DIG_IN_FRACTION) {
                expect(s.bootDigInActive).toBe(false);
                expect(s.decelerationPxS2).toBeCloseTo(params.decelStage1PxS2, 6);
              } else if (frac < 1.0) {
                expect(s.bootDigInActive).toBe(true);
                expect(s.decelerationPxS2).toBeCloseTo(params.decelStage1PxS2 * SKID_DIG_IN_MU_MULT, 6);
              } else {
                expect(s.phase).toBe('settled');
                expect(s.vx).toBe(0);
              }
            }
          }
          expect(peakAbsDisp).toBeLessThanOrEqual(expectedDMax + 1e-9);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('separates Heresy skip-bounce (3..6px, e=0.28) from heavy grounded trench-plow (e=0)', () => {
    for (const arch of LIGHT_ARCHETYPES) {
      const params = solveCoulombSkidParams({
        archetype: arch, totalMassKg: computeTotalMassKg(arch, 'cloth', 'sword'),
        pushImpulsePxS: 420, tier: 'heresy', surfaceId: 'polished_marble',
        startX: 200, boundX: 480, direction: 1,
      });
      expect(params.skipRestitution).toBe(SKIP_BOUNCE_RESTITUTION);
      expect(params.skipHeightPx).toBeGreaterThanOrEqual(3);
      expect(params.skipHeightPx).toBeLessThanOrEqual(6);
      const midSkip = sampleCoulombSkid(params, params.skipDurationMs * 0.5);
      expect(midSkip.phase).toBe('skip');
      expect(-midSkip.offsetY).toBeCloseTo(params.skipHeightPx, 6);
      expect(sampleCoulombSkid(params, params.skipDurationMs + 1).offsetY).toBe(0);
    }

    for (const arch of HEAVY_ARCHETYPES) {
      const params = solveCoulombSkidParams({
        archetype: arch, totalMassKg: computeTotalMassKg(arch, 'plate', 'greatsword'),
        pushImpulsePxS: 520, tier: 'heresy', surfaceId: 'ashlar_stone',
        startX: 200, boundX: 480, direction: 1,
      });
      expect(params.skipRestitution).toBe(0);
      expect(params.skipHeightPx).toBe(0);
      for (let i = 0; i <= 20; i += 1) {
        expect(sampleCoulombSkid(params, (params.totalDurationMs * i) / 20).offsetY).toBe(0);
      }
    }
  });

  it('executes 45..60ms static-friction tremor (1..2px) before breaking into runway-safe pull slide', () => {
    for (const dir of [-1, 1] as const) {
      const params = solvePullBreakawayParams({
        archetype: 'Humanoid', totalMassKg: computeTotalMassKg('Humanoid', 'medium', 'axe'),
        pullImpulsePxS: 340, tier: 'heresy', surfaceId: 'damp_cobble',
        startX: dir === -1 ? 340 : 140, pullerBoundX: dir === -1 ? 160 : 320, direction: dir,
      });
      expect(params.tremorDurationMs).toBeGreaterThanOrEqual(45);
      expect(params.tremorDurationMs).toBeLessThanOrEqual(60);
      expect(params.tremorAmplitudePx).toBeGreaterThanOrEqual(1);
      expect(params.tremorAmplitudePx).toBeLessThanOrEqual(2);

      let maxTremorAbs = 0;
      for (let t = 0; t < params.tremorDurationMs; t += 1) {
        const s = samplePullBreakaway(params, t);
        expect(s.phase).toBe('tremor');
        expect(s.staticFrictionBroken).toBe(false);
        expect(s.vx).toBe(0);
        maxTremorAbs = Math.max(maxTremorAbs, Math.abs(s.offsetX));
      }
      expect(maxTremorAbs).toBeGreaterThanOrEqual(0.95);
      expect(maxTremorAbs).toBeLessThanOrEqual(2.01);

      const midSlide = samplePullBreakaway(params, params.tremorDurationMs + params.slideDurationMs * 0.5);
      expect(midSlide.phase).toBe('slide');
      expect(midSlide.staticFrictionBroken).toBe(true);
      expect(Math.sign(midSlide.offsetX)).toBe(dir);
      expect(Math.abs(midSlide.offsetX)).toBeLessThanOrEqual(params.availableRunwayPx + 1e-9);

      const end = samplePullBreakaway(params, params.totalDurationMs + 20);
      expect(end.phase).toBe('settled');
      expect(end.vx).toBe(0);
      expect(Math.abs(end.offsetX)).toBeLessThanOrEqual(params.availableRunwayPx + 1e-9);
    }
  });
});

describe('Physics hot-path performance budget (< 1.0 ms per frame)', () => {
  it('evaluates 1,000 full airborne + skid + pull samples strictly below 1.0 ms per-frame budget', () => {
    const airParams = solveAirborneParams({ totalMassKg: 95, liftImpulsePxS: 290, tier: 'heresy' });
    const skidParams = solveCoulombSkidParams({
      archetype: 'Humanoid', totalMassKg: 95, pushImpulsePxS: 440, tier: 'heresy',
      surfaceId: 'polished_marble', startX: 260, boundX: 480, direction: 1,
    });
    const pullParams = solvePullBreakawayParams({
      archetype: 'HeavyBrute', totalMassKg: 175, pullImpulsePxS: 380, tier: 'crit',
      surfaceId: 'volcanic_basalt', startX: 340, pullerBoundX: 150, direction: -1,
    });
    const airOut = sampleAirborneTrajectory(airParams, 0);
    const skidOut = sampleCoulombSkid(skidParams, 0);
    const pullOut = samplePullBreakaway(pullParams, 0);

    let sink = 0;
    for (let i = 0; i < 3000; i += 1) {
      const t = (i * 1.7) % 600;
      sink += sampleAirborneTrajectory(airParams, t, airOut).offsetY;
      sink += sampleCoulombSkid(skidParams, t, skidOut).offsetX;
      sink += samplePullBreakaway(pullParams, t, pullOut).offsetX;
    }

    const t0 = performance.now();
    for (let i = 0; i < 1000; i += 1) {
      const t = (i * 0.73) % 650;
      sink += sampleAirborneTrajectory(airParams, t, airOut).offsetY;
      sink += sampleCoulombSkid(skidParams, t, skidOut).offsetX;
      sink += samplePullBreakaway(pullParams, t, pullOut).offsetX;
    }
    const totalMs = performance.now() - t0;
    const perEvalMs = totalMs / 1000;
    const perTwoFighterFrameMs = perEvalMs * 2;
    console.log(
      `[bench] 1,000 physics evals (airborne+skid+pull): total=${totalMs.toFixed(4)}ms, perEval=${perEvalMs.toFixed(6)}ms, 2-fighter-frame=${perTwoFighterFrameMs.toFixed(6)}ms`,
    );

    expect(Number.isFinite(sink)).toBe(true);
    expect(perTwoFighterFrameMs).toBeLessThan(1.0);
    expect(totalMs).toBeLessThan(10.0);
  });
});
