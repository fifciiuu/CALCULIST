import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WEAPON_IDS } from '../src/core/combat/combat_types.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import {
  ARCANE_SHATTER_PROJECTILES,
  BOW_SNAP_CURL_DURATION_MS,
  BOW_STRING_RELEASE_DURATION_MS,
  DEFAULT_BOW_LIMB_FLEX_K_PX,
  DESKTOP_RUNWAY_BOUNDS,
  DOME_RICOCHET_FADE_MS,
  DOME_RICOCHET_MAX_FADE_MS,
  DOME_RICOCHET_RESTITUTION,
  DOME_RICOCHET_SPIN_MAX_RAD_S,
  DOME_RICOCHET_SPIN_MIN_RAD_S,
  PORTRAIT_RUNWAY_BOUNDS,
  RANGED_WEAPON_IDS,
  SOLID_RICOCHET_PROJECTILES,
  sampleArcaneDomeShatterShard,
  sampleAstralOrbShatterShard,
  sampleBallisticProjectile,
  sampleBowStringRelease,
  sampleCastRecoil,
  sampleDomeRicochet,
  sampleDroppedProp,
  sampleTomeFlutterPage,
  solveBallisticProjectileParams,
  solveBowTensionState,
  solveCastRecoilParams,
  solveDomeRicochetParams,
  solveDroppedPropParams,
} from '../src/presentation/physics/ranged_contact_solver.ts';
import {
  FORCE_TIERS,
  SKELETON_ANATOMY_PROFILES,
  SURFACE_MATERIAL_IDS,
} from '../src/presentation/physics/physics_types.ts';
import { SKELETON_ARCHETYPE_IDS } from '../src/presentation/render/skeleton_types.ts';

const REFRESH_RATES_HZ = [30, 60, 90, 120, 144] as const;

describe('Pass 2B-PHYS-5 — A. Coupled Bowstring Flex & Standing-Wave Release', () => {
  it('obeys exact quadratic d^2 limb flex, anchors 2-segment V-string symmetrically across +X/-X, decays release wave monotonically, and curls detached ends when snapped', () => {
    const flex0 = solveBowTensionState({ gripX: 160, gripY: 180, aimAngleRad: 0, draw: 0, handMainX: 156, handMainY: 180 });
    const flexHalf = solveBowTensionState({ gripX: 160, gripY: 180, aimAngleRad: 0, draw: 0.5, handMainX: 148, handMainY: 180 });
    const flexFull = solveBowTensionState({ gripX: 160, gripY: 180, aimAngleRad: 0, draw: 1.0, handMainX: 140, handMainY: 180 });
    const flexClamped = solveBowTensionState({ gripX: 160, gripY: 180, aimAngleRad: 0, draw: 2.5, handMainX: 140, handMainY: 180 });

    expect(flex0.limbFlexPx).toBe(0);
    expect(flexFull.limbFlexPx).toBeCloseTo(DEFAULT_BOW_LIMB_FLEX_K_PX, 9);
    expect(flexFull.limbFlexPx).toBeCloseTo(4 * flexHalf.limbFlexPx, 9);
    expect(flexClamped.limbFlexPx).toBeCloseTo(flexFull.limbFlexPx, 9);
    expect(flexFull.upperTipX).toBeLessThan(flex0.upperTipX);
    expect(flexFull.lowerTipX).toBeLessThan(flex0.lowerTipX);
    expect(flexFull.upperTipY).toBeLessThan(180);
    expect(flexFull.lowerTipY).toBeGreaterThan(180);

    expect(flexFull.nockX).toBe(140);
    expect(flexFull.nockY).toBe(180);
    expect(flexFull.upperStringLenPx).toBeCloseTo(Math.hypot(flexFull.upperTipX - 140, flexFull.upperTipY - 180), 9);
    expect(flexFull.lowerStringLenPx).toBeCloseTo(Math.hypot(flexFull.lowerTipX - 140, flexFull.lowerTipY - 180), 9);
    expect(flexFull.upperStringLenPx).toBeCloseTo(flexFull.lowerStringLenPx, 9);

    const mirrorLeft = solveBowTensionState({ gripX: 320, gripY: 180, aimAngleRad: Math.PI, draw: 1.0, handMainX: 340, handMainY: 180 });
    expect(mirrorLeft.limbFlexPx).toBeCloseTo(flexFull.limbFlexPx, 9);
    expect(mirrorLeft.upperTipX).toBeCloseTo(LOGICAL_ARENA_WIDTH - flexFull.upperTipX, 9);
    expect(mirrorLeft.upperTipY).toBeCloseTo(flexFull.upperTipY, 9);
    expect(mirrorLeft.lowerTipY).toBeCloseTo(flexFull.lowerTipY, 9);
    expect(mirrorLeft.upperStringLenPx).toBeCloseTo(flexFull.upperStringLenPx, 9);

    let prevEnv = Number.POSITIVE_INFINITY;
    let sawPositive = false;
    let sawNegative = false;
    for (let ms = 0; ms <= BOW_STRING_RELEASE_DURATION_MS; ms += 4) {
      const rel = sampleBowStringRelease(ms, 1.0, false);
      expect(rel.active).toBe(true);
      expect(rel.isSnapped).toBe(false);
      expect(rel.envelopePx).toBeLessThanOrEqual(prevEnv + 1e-12);
      prevEnv = rel.envelopePx;
      if (rel.standingWaveOffsetPx > 0.2) sawPositive = true;
      if (rel.standingWaveOffsetPx < -0.2) sawNegative = true;
    }
    expect(sawPositive).toBe(true);
    expect(sawNegative).toBe(true);
    expect(sampleBowStringRelease(BOW_STRING_RELEASE_DURATION_MS + 10, 1.0, false).active).toBe(false);

    const snapMid = sampleBowStringRelease(BOW_SNAP_CURL_DURATION_MS * 0.5, 0.9, true);
    const snapEnd = sampleBowStringRelease(BOW_SNAP_CURL_DURATION_MS, 0.9, true);
    expect(snapMid.isSnapped).toBe(true);
    expect(snapMid.upperCurlProgress).toBeGreaterThan(0);
    expect(snapEnd.upperCurlProgress).toBeCloseTo(1, 9);
    expect(snapEnd.lowerCurlProgress).toBeCloseTo(1, 9);
    expect(snapEnd.upperDetachedEndOffsetY).toBeLessThan(-8);
    expect(snapEnd.lowerDetachedEndOffsetY).toBeGreaterThan(8);
    expect(snapEnd.upperDetachedEndOffsetY).toBeCloseTo(-snapEnd.lowerDetachedEndOffsetY, 9);
  });
});

describe('Pass 2B-PHYS-5 — B. Ballistic Projectile Tangents & Continuous Spin', () => {
  it('arrives at (targetX, targetY) at flightMs, aligns tangent arrows to atan2(vy, vx) across +X/-X/upward-boss arcs, spins daggers continuously, and clamps y <= ARENA_FLOOR_Y', () => {
    const rightArrow = solveBallisticProjectileParams({
      startX: 150, startY: 185, targetX: 340, targetY: 140, flightMs: 220, mode: 'tangent', arcHeightPx: 26,
    });
    const leftArrow = solveBallisticProjectileParams({
      startX: 330, startY: 185, targetX: 140, targetY: 140, flightMs: 220, mode: 'tangent', arcHeightPx: 26,
    });

    const rightEnd = sampleBallisticProjectile(rightArrow, 220);
    const leftEnd = sampleBallisticProjectile(leftArrow, 220);
    expect(rightEnd.arrived).toBe(true);
    expect(rightEnd.progress).toBe(1);
    expect(rightEnd.x).toBeCloseTo(340, 9);
    expect(rightEnd.y).toBeCloseTo(140, 9);
    expect(leftEnd.x).toBeCloseTo(140, 9);
    expect(leftEnd.y).toBeCloseTo(140, 9);

    for (let ms = 0; ms <= 220; ms += 11) {
      const rs = sampleBallisticProjectile(rightArrow, ms);
      const ls = sampleBallisticProjectile(leftArrow, ms);
      expect(rs.angleRad).toBeCloseTo(Math.atan2(rs.vy, rs.vx), 9);
      expect(ls.angleRad).toBeCloseTo(Math.atan2(ls.vy, ls.vx), 9);
      expect(rs.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-9);
      expect(ls.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-9);
      expect(ls.x).toBeCloseTo(LOGICAL_ARENA_WIDTH - rs.x, 9);
      expect(ls.y).toBeCloseTo(rs.y, 9);
      expect(ls.speedPxS).toBeCloseTo(rs.speedPxS, 9);
      expect(ls.motionBlurStreakPx).toBeCloseTo(rs.motionBlurStreakPx, 9);
    }

    const dagger = solveBallisticProjectileParams({
      startX: 150, startY: 188, targetX: 330, targetY: 192, flightMs: 200, mode: 'spin', initialAngleRad: 0.2, spinOmegaRadS: 30,
    });
    let prevAngle = -Infinity;
    for (let ms = 0; ms <= 200; ms += 20) {
      const ds = sampleBallisticProjectile(dagger, ms);
      expect(ds.angleRad).toBeCloseTo(0.2 + 30 * (ms * 0.001), 9);
      expect(ds.angleRad).toBeGreaterThan(prevAngle);
      expect(ds.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-9);
      prevAngle = ds.angleRad;
    }

    fc.assert(
      fc.property(
        fc.double({ min: 40, max: 440, noNaN: true }),
        fc.double({ min: 80, max: ARENA_FLOOR_Y, noNaN: true }),
        fc.double({ min: 40, max: 440, noNaN: true }),
        fc.double({ min: 80, max: ARENA_FLOOR_Y, noNaN: true }),
        fc.double({ min: 60, max: 500, noNaN: true }),
        fc.double({ min: 0, max: 60, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (sx, sy, tx, ty, flightMs, arcH, u) => {
          const p = solveBallisticProjectileParams({
            startX: sx, startY: sy, targetX: tx, targetY: ty, flightMs, mode: 'tangent', arcHeightPx: arcH,
          });
          const s = sampleBallisticProjectile(p, u * flightMs);
          expect(Number.isFinite(s.x)).toBe(true);
          expect(Number.isFinite(s.y)).toBe(true);
          expect(s.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('Pass 2B-PHYS-5 — C. Dome-Normal Block Ricochets & Arcane Shatter Shards', () => {
  it('obeys exact e = 0.45 dome reflection, [35, 65] deg/60Hz spin, 1 ARENA_FLOOR_Y bounce, 220ms fade, and 3-4 arcane shards', () => {
    expect(DOME_RICOCHET_RESTITUTION).toBe(0.45);
    expect(DOME_RICOCHET_FADE_MS).toBeLessThanOrEqual(DOME_RICOCHET_MAX_FADE_MS);

    for (const kind of SOLID_RICOCHET_PROJECTILES) {
      const nx = -0.8;
      const ny = -0.6;
      const vxIn = 280;
      const vyIn = 25;
      const dotIn = vxIn * nx + vyIn * ny;
      expect(dotIn).toBeLessThan(0);

      const p = solveDomeRicochetParams({
        projectileKind: kind,
        impactX: 300,
        impactY: ARENA_FLOOR_Y - 26,
        incomingVx: vxIn,
        incomingVy: vyIn,
        normalX: nx,
        normalY: ny,
        surfaceId: 'ashlar_stone',
        impactSeed: 42,
      });

      const dotOut = p.vxOut * p.normalX + p.vyOut * p.normalY;
      expect(dotOut).toBeGreaterThan(0);
      expect(dotOut).toBeCloseTo(-DOME_RICOCHET_RESTITUTION * dotIn, 9);
      expect(Math.abs(p.spinOmegaRadS)).toBeGreaterThanOrEqual(DOME_RICOCHET_SPIN_MIN_RAD_S - 1e-9);
      expect(Math.abs(p.spinOmegaRadS)).toBeLessThanOrEqual(DOME_RICOCHET_SPIN_MAX_RAD_S + 1e-9);

      const preBounce = sampleDomeRicochet(p, Math.max(0, p.bounceTimeMs - 2));
      const atBounce = sampleDomeRicochet(p, p.bounceTimeMs + 1);
      const midFade = sampleDomeRicochet(p, p.bounceTimeMs + DOME_RICOCHET_FADE_MS * 0.5);
      const endFade = sampleDomeRicochet(p, p.bounceTimeMs + DOME_RICOCHET_FADE_MS);

      expect(preBounce.bounceTriggered).toBe(false);
      expect(preBounce.bounceEnergy).toBe(0);
      expect(preBounce.alpha).toBe(1);
      expect(atBounce.bounceTriggered).toBe(true);
      expect(atBounce.bounceEnergy).toBeGreaterThan(0);
      expect(atBounce.bounceEnergy).toBeLessThan(p.preBounceEnergy);
      expect(midFade.alpha).toBeGreaterThan(0.3);
      expect(midFade.alpha).toBeLessThan(0.7);
      expect(endFade.alpha).toBe(0);
      expect(endFade.expired).toBe(true);

      for (let ms = 0; ms <= p.totalDurationMs + 40; ms += 10) {
        const s = sampleDomeRicochet(p, ms);
        expect(s.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        expect(Number.isFinite(s.angleRad)).toBe(true);
      }

      const mirror = solveDomeRicochetParams({
        projectileKind: kind,
        impactX: 180,
        impactY: ARENA_FLOOR_Y - 26,
        incomingVx: -vxIn,
        incomingVy: vyIn,
        normalX: -nx,
        normalY: ny,
        surfaceId: 'ashlar_stone',
        impactSeed: 42,
      });
      expect(mirror.vxOut).toBeCloseTo(-p.vxOut, 9);
      expect(mirror.vyOut).toBeCloseTo(p.vyOut, 9);
      expect(mirror.spinOmegaRadS).toBeCloseTo(-p.spinOmegaRadS, 9);
      expect(mirror.bounceTimeMs).toBeCloseTo(p.bounceTimeMs, 9);
    }

    for (const kind of ARCANE_SHATTER_PROJECTILES) {
      const p = solveDomeRicochetParams({
        projectileKind: kind,
        impactX: 300,
        impactY: ARENA_FLOOR_Y - 24,
        incomingVx: 260,
        incomingVy: 10,
        normalX: -0.9,
        normalY: -0.43589,
        surfaceId: 'polished_marble',
      });
      expect(p.isArcaneShatter).toBe(true);
      expect(p.recommendedShardCount).toBeGreaterThanOrEqual(3);
      expect(p.recommendedShardCount).toBeLessThanOrEqual(4);

      const xSpread: number[] = [];
      for (let i = 0; i < p.recommendedShardCount; i += 1) {
        const early = sampleArcaneDomeShatterShard(p, i, p.recommendedShardCount, 35);
        xSpread.push(early.x);
        expect(early.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        const faded = sampleArcaneDomeShatterShard(p, i, p.recommendedShardCount, early.bounceTimeMs + DOME_RICOCHET_FADE_MS);
        expect(faded.bounceTriggered).toBe(true);
        expect(faded.alpha).toBe(0);
        expect(faded.expired).toBe(true);
        expect(faded.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
      }
      expect(new Set(xSpread.map((v) => v.toFixed(3))).size).toBe(p.recommendedShardCount);
    }
  });
});

describe('Pass 2B-PHYS-5 — D. Newton 3rd Law Cast Recoil & Runway Clamping', () => {
  it('pushes opposite firing direction, scales with ForceTier and inversely with totalMassKg, hits -8..-12px on Wand Heresy Rail, and stays 1-4px on light normal casts', () => {
    for (const weaponId of RANGED_WEAPON_IDS) {
      const normalPos = solveCastRecoilParams({
        weaponId, tier: 'normal', archetype: 'Humanoid', totalMassKg: 75, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1,
      });
      const critPos = solveCastRecoilParams({
        weaponId, tier: 'crit', archetype: 'Humanoid', totalMassKg: 75, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1,
      });
      const heresyPos = solveCastRecoilParams({
        weaponId, tier: 'heresy', archetype: 'Humanoid', totalMassKg: 75, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1,
      });
      const heavyPos = solveCastRecoilParams({
        weaponId, tier: 'normal', archetype: 'HeavyBrute', totalMassKg: 150, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1,
      });
      const normalNeg = solveCastRecoilParams({
        weaponId, tier: 'normal', archetype: 'Humanoid', totalMassKg: 75, surfaceId: 'ashlar_stone', casterX: 320, fireDirection: -1,
      });

      const sNorm = sampleCastRecoil(normalPos, normalPos.skid.totalDurationMs + 10);
      const sCrit = sampleCastRecoil(critPos, critPos.skid.totalDurationMs + 10);
      const sHere = sampleCastRecoil(heresyPos, heresyPos.skid.totalDurationMs + 10);
      const sHeavy = sampleCastRecoil(heavyPos, heavyPos.skid.totalDurationMs + 10);
      const sNeg = sampleCastRecoil(normalNeg, normalNeg.skid.totalDurationMs + 10);

      expect(sNorm.offsetX).toBeLessThan(0);
      expect(sNeg.offsetX).toBeGreaterThan(0);
      expect(sNeg.offsetX).toBeCloseTo(-sNorm.offsetX, 9);
      expect(Math.abs(sNorm.offsetX)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(sNorm.offsetX)).toBeLessThanOrEqual(4);
      expect(Math.abs(sCrit.offsetX)).toBeGreaterThan(Math.abs(sNorm.offsetX));
      expect(Math.abs(sHere.offsetX)).toBeGreaterThan(Math.abs(sCrit.offsetX));
      expect(Math.abs(sHeavy.offsetX)).toBeLessThan(Math.abs(sNorm.offsetX));
    }

    for (const surfaceId of SURFACE_MATERIAL_IDS) {
      const rail = solveCastRecoilParams({
        weaponId: 'wand', tier: 'heresy', archetype: 'Humanoid', totalMassKg: 75.5, surfaceId, casterX: 160, fireDirection: 1,
      });
      const settled = sampleCastRecoil(rail, rail.skid.totalDurationMs + 10);
      expect(settled.offsetX).toBeLessThanOrEqual(-8);
      expect(settled.offsetX).toBeGreaterThanOrEqual(-12);
    }
  });

  it('never overshoots 480x270 Desktop or 320x210 Portrait runway bounds under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...RANGED_WEAPON_IDS),
        fc.constantFrom(...FORCE_TIERS),
        fc.constantFrom(...SKELETON_ARCHETYPE_IDS),
        fc.constantFrom(...SURFACE_MATERIAL_IDS),
        fc.constantFrom<1 | -1>(1, -1),
        fc.constantFrom(DESKTOP_RUNWAY_BOUNDS, PORTRAIT_RUNWAY_BOUNDS),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 800, noNaN: true }),
        (weaponId, tier, archetype, surfaceId, fireDir, bounds, posU, tMs) => {
          const halfW = SKELETON_ANATOMY_PROFILES[archetype].bodyHalfWidthPx;
          const mass = SKELETON_ANATOMY_PROFILES[archetype].baseMassKg;
          const casterX = bounds.minX + posU * (bounds.maxX - bounds.minX);
          const params = solveCastRecoilParams({
            weaponId, tier, archetype, totalMassKg: mass, surfaceId, casterX, fireDirection: fireDir,
            minBoundX: bounds.minX, maxBoundX: bounds.maxX, bodyHalfWidthPx: halfW,
          });
          const sample = sampleCastRecoil(params, tMs);
          expect(Number.isFinite(sample.worldX)).toBe(true);
          expect(sample.worldX).toBeGreaterThanOrEqual(bounds.minX - 1e-6);
          expect(sample.worldX).toBeLessThanOrEqual(bounds.maxX + 1e-6);
          expect(Math.sign(sample.offsetX)).not.toBe(fireDir);
        },
      ),
      { numRuns: 250 },
    );
  });
});

describe('Pass 2B-PHYS-5 — E. comRatio Dropped Prop Clatter, Astral Orb Shatter & Tome Page Flutter', () => {
  it('pitches top-heavy weapons (axe, greatsword) tip-first relative to balanced weapons (sword, throwing_daggers), monotonically decays bounce energy across 1-3 bounces, and clamps y <= ARENA_FLOOR_Y', () => {
    const axe = solveDroppedPropParams({ weaponId: 'axe', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });
    const greatsword = solveDroppedPropParams({ weaponId: 'greatsword', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });
    const sword = solveDroppedPropParams({ weaponId: 'sword', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });
    const daggers = solveDroppedPropParams({ weaponId: 'throwing_daggers', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });

    const axeFall = sampleDroppedProp(axe, 160);
    const gsFall = sampleDroppedProp(greatsword, 160);
    const swFall = sampleDroppedProp(sword, 160);
    const dgFall = sampleDroppedProp(daggers, 160);
    expect(axeFall.tipPitchDownRad).toBeGreaterThan(gsFall.tipPitchDownRad);
    expect(gsFall.tipPitchDownRad).toBeGreaterThan(0);
    expect(swFall.tipPitchDownRad).toBeLessThan(0);
    expect(dgFall.tipPitchDownRad).toBeLessThan(0);

    for (const weaponId of WEAPON_IDS) {
      for (const surfaceId of ['forest_loam', 'ashlar_stone', 'polished_marble'] as const) {
        const p = solveDroppedPropParams({ weaponId, surfaceId, startX: 220, startY: ARENA_FLOOR_Y - 28, facing: 1 });
        expect(p.bounceCount).toBeGreaterThanOrEqual(1);
        expect(p.bounceCount).toBeLessThanOrEqual(3);
        for (let i = 1; i < p.bounceEnergies.length; i += 1) {
          expect(p.bounceEnergies[i]!).toBeLessThan(p.bounceEnergies[i - 1]!);
        }
        for (let ms = 0; ms <= p.settleTimeMs + 50; ms += 15) {
          const s = sampleDroppedProp(p, ms);
          expect(s.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
          expect(Number.isFinite(s.angleRad)).toBe(true);
        }
        const finalS = sampleDroppedProp(p, p.settleTimeMs + 20);
        expect(finalS.settled).toBe(true);
        expect(finalS.y).toBe(ARENA_FLOOR_Y);
      }
    }

    const orbIn = { originX: 240, originY: ARENA_FLOOR_Y - 26, surfaceId: 'polished_marble' as const, seed: 7 };
    for (let i = 0; i < 6; i += 1) {
      const early = sampleAstralOrbShatterShard(orbIn, i, 6, 20);
      expect(Number.isFinite(early.x)).toBe(true);
      expect(early.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
      const done = sampleAstralOrbShatterShard(orbIn, i, 6, early.bounceTimeMs + 260);
      expect(done.bounced).toBe(true);
      expect(done.alpha).toBe(0);
      expect(done.expired).toBe(true);
      expect(done.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
    }

    const tomeIn = { originX: 240, originY: ARENA_FLOOR_Y - 32, driftDirection: 1 as const, seed: 11 };
    const tomeMirror = { originX: 240, originY: ARENA_FLOOR_Y - 32, driftDirection: -1 as const, seed: 11 };
    for (let i = 0; i < 4; i += 1) {
      let prevY = -Infinity;
      for (let ms = 0; ms <= 2200; ms += 40) {
        const pg = sampleTomeFlutterPage(tomeIn, i, 4, ms);
        const pgM = sampleTomeFlutterPage(tomeMirror, i, 4, ms);
        expect(Number.isFinite(pg.x)).toBe(true);
        expect(pg.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        expect(pg.y).toBeGreaterThanOrEqual(prevY - 1e-9);
        expect(pgM.x - 240).toBeCloseTo(-(pg.x - 240), 9);
        expect(pgM.angleRad).toBeCloseTo(-pg.angleRad, 9);
        prevY = pg.y;
      }
      const landed = sampleTomeFlutterPage(tomeIn, i, 4, 2200);
      expect(landed.settled).toBe(true);
      expect(landed.y).toBe(ARENA_FLOOR_Y);
      expect(landed.angleRad).toBe(0);
    }
  });
});

describe('Pass 2B-PHYS-5 — 30/60/90/120/144 Hz Closed-Form Invariance & Performance Benchmark', () => {
  it('achieves < 1e-9 parity across 30/60/90/120/144 Hz and forward/backward scrubbing across all 5 solvers', () => {
    const proj = solveBallisticProjectileParams({ startX: 150, startY: 185, targetX: 340, targetY: 155, flightMs: 220, mode: 'tangent', arcHeightPx: 22 });
    const rico = solveDomeRicochetParams({ projectileKind: 'arrow', impactX: 300, impactY: ARENA_FLOOR_Y - 26, incomingVx: 260, incomingVy: 15, normalX: -0.85, normalY: -0.5268 });
    const recoil = solveCastRecoilParams({ weaponId: 'wand', tier: 'heresy', archetype: 'Humanoid', totalMassKg: 75.5, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1 });
    const prop = solveDroppedPropParams({ weaponId: 'axe', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });

    const targetMs = 1000 / 6;
    const bowRef = sampleBowStringRelease(targetMs, 0.85, false);
    const projRef = sampleBallisticProjectile(proj, targetMs);
    const ricoRef = sampleDomeRicochet(rico, targetMs);
    const recoilRef = sampleCastRecoil(recoil, targetMs);
    const propRef = sampleDroppedProp(prop, targetMs);

    for (const hz of REFRESH_RATES_HZ) {
      const dt = 1000 / hz;
      const steps = Math.round(targetMs / dt);
      let accMs = 0;
      for (let k = 0; k < steps; k += 1) accMs += dt;

      const bowS = sampleBowStringRelease(accMs, 0.85, false);
      expect(Math.abs(bowS.standingWaveOffsetPx - bowRef.standingWaveOffsetPx)).toBeLessThan(1e-9);

      const projS = sampleBallisticProjectile(proj, accMs);
      expect(Math.abs(projS.x - projRef.x) + Math.abs(projS.y - projRef.y) + Math.abs(projS.angleRad - projRef.angleRad)).toBeLessThan(1e-9);

      const ricoS = sampleDomeRicochet(rico, accMs);
      expect(Math.abs(ricoS.x - ricoRef.x) + Math.abs(ricoS.y - ricoRef.y) + Math.abs(ricoS.angleRad - ricoRef.angleRad)).toBeLessThan(1e-9);

      const recoilS = sampleCastRecoil(recoil, accMs);
      expect(Math.abs(recoilS.offsetX - recoilRef.offsetX) + Math.abs(recoilS.vx - recoilRef.vx)).toBeLessThan(1e-9);

      const propS = sampleDroppedProp(prop, accMs);
      expect(Math.abs(propS.x - propRef.x) + Math.abs(propS.y - propRef.y) + Math.abs(propS.angleRad - propRef.angleRad)).toBeLessThan(1e-9);
    }

    const fwd = sampleDroppedProp(prop, 140);
    sampleDroppedProp(prop, 520);
    const back = sampleDroppedProp(prop, 140);
    expect(Math.abs(fwd.x - back.x) + Math.abs(fwd.y - back.y) + Math.abs(fwd.angleRad - back.angleRad)).toBeLessThan(1e-9);
  });

  it('evaluates 1,000 full ranged-contact solver frames strictly below 1.0 ms per 2-fighter frame', () => {
    const bowIn = { gripX: 160, gripY: 180, aimAngleRad: -0.15, draw: 0.9, handMainX: 142, handMainY: 182 };
    const proj = solveBallisticProjectileParams({ startX: 150, startY: 185, targetX: 340, targetY: 155, flightMs: 220, mode: 'tangent', arcHeightPx: 22 });
    const rico = solveDomeRicochetParams({ projectileKind: 'arrow', impactX: 300, impactY: ARENA_FLOOR_Y - 26, incomingVx: 260, incomingVy: 15, normalX: -0.85, normalY: -0.5268 });
    const arcane = solveDomeRicochetParams({ projectileKind: 'tome_rune', impactX: 300, impactY: ARENA_FLOOR_Y - 24, incomingVx: 260, incomingVy: 10, normalX: -0.9, normalY: -0.43589 });
    const recoil = solveCastRecoilParams({ weaponId: 'wand', tier: 'heresy', archetype: 'Humanoid', totalMassKg: 75.5, surfaceId: 'ashlar_stone', casterX: 160, fireDirection: 1 });
    const prop = solveDroppedPropParams({ weaponId: 'axe', surfaceId: 'polished_marble', startX: 200, startY: ARENA_FLOOR_Y - 30, facing: 1 });
    const orbIn = { originX: 240, originY: ARENA_FLOOR_Y - 26, surfaceId: 'polished_marble' as const, seed: 7 };
    const tomeIn = { originX: 240, originY: ARENA_FLOOR_Y - 32, driftDirection: 1 as const, seed: 11 };

    const bowOut = solveBowTensionState(bowIn);
    const relOut = sampleBowStringRelease(0, 0.9, false);
    const projOut = sampleBallisticProjectile(proj, 0);
    const ricoOut = sampleDomeRicochet(rico, 0);
    const shardOut = sampleArcaneDomeShatterShard(arcane, 0, 4, 0);
    const recoilOut = sampleCastRecoil(recoil, 0);
    const propOut = sampleDroppedProp(prop, 0);
    const orbOut = sampleAstralOrbShatterShard(orbIn, 0, 6, 0);
    const tomeOut = sampleTomeFlutterPage(tomeIn, 0, 4, 0);

    const t0 = performance.now();
    let checksum = 0;
    for (let i = 0; i < 1000; i += 1) {
      const ms = (i * 0.6) % 600;
      solveBowTensionState(bowIn, bowOut);
      sampleBowStringRelease(ms * 0.4, 0.9, false, relOut);
      sampleBallisticProjectile(proj, ms * 0.35, projOut);
      sampleDomeRicochet(rico, ms, ricoOut);
      sampleArcaneDomeShatterShard(arcane, i & 3, 4, ms, shardOut);
      sampleCastRecoil(recoil, ms, recoilOut);
      sampleDroppedProp(prop, ms, propOut);
      sampleAstralOrbShatterShard(orbIn, i % 6, 6, ms, orbOut);
      sampleTomeFlutterPage(tomeIn, i & 3, 4, ms, tomeOut);
      checksum +=
        bowOut.upperStringLenPx + relOut.standingWaveOffsetPx + projOut.angleRad +
        ricoOut.y + shardOut.alpha + recoilOut.offsetX + propOut.angleRad + orbOut.y + tomeOut.y;
    }
    const totalMs = performance.now() - t0;
    const per2FighterFrameMs = (totalMs / 1000) * 2;
    console.log(
      `[bench] 1,000 ranged-contact evals (bow+proj+ricochet+arcane+recoil+prop+orb+tome): total=${totalMs.toFixed(4)}ms, 2-fighter-frame=${per2FighterFrameMs.toFixed(6)}ms`,
    );
    expect(Number.isFinite(checksum)).toBe(true);
    expect(per2FighterFrameMs).toBeLessThan(1.0);
  });
});
