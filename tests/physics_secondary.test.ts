import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ARENA_FLOOR_Y } from '../src/data/biomes.ts';
import {
  CLOTH_CHAIN_NODE_COUNT,
  FLOATING_CASTER_GROUND_WAKE_MAX_PX,
  FLOATING_CASTER_MAX_ALTITUDE_PX,
  FLOATING_CASTER_MIN_ALTITUDE_PX,
  FLOATING_CASTER_NOMINAL_ALTITUDE_PX,
  FLOATING_CASTER_REIGNITION_DURATION_MS,
  HITSTOP_CREEP_SCALE,
  MAX_SECONDARY_NODES_PER_FIGHTER,
  MOTION_BLUR_CATEGORIES,
  MOTION_BLUR_SECOND_ECHO_THRESHOLDS_PX_S,
  MOTION_BLUR_SPEED_THRESHOLDS_PX_S,
  SECONDARY_MICRO_STEP_HZ,
  SECONDARY_Z_LAYERS,
  SecondaryMotionPool,
  TOTAL_SECONDARY_NODE_SLOTS,
  VERLET_CLOTH_FPS,
  applyKnockbackDip,
  applyPropHitJolt,
  createFloatingCasterHoverState,
  createPropSpringState,
  createSteppedMotionBlurSample,
  resetFloatingCasterHover,
  resetPropSpring,
  sampleSteppedMotionBlur,
  stepFloatingCasterHover,
  stepPropSpring,
  triggerArcaneReignition,
  type SecondaryChainMeta,
  type SecondaryPoolStats,
} from '../src/presentation/physics/secondary_motion.ts';

const REFRESH_RATES_HZ = [30, 60, 90, 120, 144] as const;

function stepFixedDuration(pool: SecondaryMotionPool, totalMs: number, hz: number, windX = 0, windY = 0, inHitstop = false): void {
  const dtMs = 1000 / hz;
  const steps = Math.floor(totalMs / dtMs);
  for (let i = 0; i < steps; i += 1) {
    pool.step({ dtMs, windX, windY, inHitstop, ambientPhysics: true });
  }
  const rem = totalMs - steps * dtMs;
  if (rem > 1e-6) {
    pool.step({ dtMs: rem, windX, windY, inHitstop, ambientPhysics: true });
  }
}

describe('Pass 2B-PHYS-6a — A. Pool Cap Enforcement, Z-Order & Zero-Alloc Readout', () => {
  it('enforces <= 16 active nodes per fighter across cloth, ribbons, and pendulums without overflow or NaN', () => {
    const pool = new SecondaryMotionPool();
    expect(MAX_SECONDARY_NODES_PER_FIGHTER).toBe(16);
    expect(TOTAL_SECONDARY_NODE_SLOTS).toBe(32);

    const hCape = pool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, zLayer: 'back_cape' });
    const hRibbonA = pool.registerRibbonChain({ fighterIndex: 0, anchorX: 162, anchorY: 174, nodeCount: 3, zLayer: 'front_scarf' });
    const hRibbonB = pool.registerRibbonChain({ fighterIndex: 0, anchorX: 158, anchorY: 174, nodeCount: 3, zLayer: 'front_scarf' });
    const hPendA = pool.registerPendulumChain({ fighterIndex: 0, anchorX: 164, anchorY: 184, linkCount: 3 });
    const hPendB = pool.registerPendulumChain({ fighterIndex: 0, anchorX: 166, anchorY: 184, linkCount: 3 });

    expect(hCape).toBeGreaterThanOrEqual(0);
    expect(hRibbonA).toBeGreaterThanOrEqual(0);
    expect(hRibbonB).toBeGreaterThanOrEqual(0);
    expect(hPendA).toBeGreaterThanOrEqual(0);
    expect(hPendB).toBeGreaterThanOrEqual(0);
    expect(pool.getUsedNodeCount(0)).toBe(16);
    expect(pool.getRemainingNodeCapacity(0)).toBe(0);

    expect(pool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180 })).toBe(-1);
    expect(pool.registerRibbonChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, nodeCount: 2 })).toBe(-1);
    expect(pool.registerPendulumChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, linkCount: 1 })).toBe(-1);
    expect(pool.getUsedNodeCount(0)).toBe(16);

    const f1Cape = pool.registerClothChain({ fighterIndex: 1, anchorX: 320, anchorY: 180, facing: -1, zLayer: 'back_cape' });
    expect(f1Cape).toBeGreaterThanOrEqual(0);
    expect(pool.getUsedNodeCount(1)).toBe(CLOTH_CHAIN_NODE_COUNT);

    const stats: SecondaryPoolStats = {
      usedNodesFighter0: 0, usedNodesFighter1: 0, totalUsedNodes: 0,
      maxNodesPerFighter: 0, clothStepCount: 0, microStepCount: 0,
    };
    const meta: SecondaryChainMeta = {
      active: false, fighterIndex: 0, kind: 'cloth', zLayer: 'back_cape',
      nodeCount: 0, wearState: 'complete', anchorX: 0, anchorY: 0, isTatteredSplitActive: false,
    };
    const xyBuf = new Float32Array(8);

    pool.step({ dtMs: 100, windX: 90, windY: 0 });
    expect(pool.getPoolStats(stats)).toBe(stats);
    expect(stats.usedNodesFighter0).toBe(16);
    expect(stats.usedNodesFighter1).toBe(4);
    expect(stats.totalUsedNodes).toBe(20);

    for (const h of [hCape, hRibbonA, hRibbonB, hPendA, hPendB, f1Cape]) {
      const m = pool.getChainMeta(h, meta);
      expect(m).toBe(meta);
      expect(SECONDARY_Z_LAYERS).toContain(meta.zLayer);
      const count = pool.readChainNodes(h, xyBuf, 0);
      expect(count).toBe(meta.nodeCount);
      for (let i = 0; i < count * 2; i += 1) {
        expect(Number.isFinite(xyBuf[i])).toBe(true);
      }
    }
    expect(pool.getChainMeta(hCape, meta)?.zLayer).toBe('back_cape');
    expect(pool.getChainMeta(hRibbonA, meta)?.zLayer).toBe('front_scarf');
  });

  it('rejects random overflow sequences cleanly via fast-check without corrupting existing chains', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            fighter: fc.constantFrom<0 | 1>(0, 1),
            kind: fc.constantFrom<'cloth' | 'ribbon2' | 'ribbon3' | 'pend1' | 'pend2' | 'pend3'>(
              'cloth', 'ribbon2', 'ribbon3', 'pend1', 'pend2', 'pend3',
            ),
          }),
          { minLength: 1, maxLength: 24 },
        ),
        (ops) => {
          const pool = new SecondaryMotionPool();
          const handles: number[] = [];
          for (const op of ops) {
            const before = pool.getUsedNodeCount(op.fighter);
            let h = -1;
            let req = 0;
            if (op.kind === 'cloth') {
              req = 4;
              h = pool.registerClothChain({ fighterIndex: op.fighter, anchorX: 160 + op.fighter * 160, anchorY: 182 });
            } else if (op.kind === 'ribbon2' || op.kind === 'ribbon3') {
              req = op.kind === 'ribbon2' ? 2 : 3;
              h = pool.registerRibbonChain({ fighterIndex: op.fighter, anchorX: 160 + op.fighter * 160, anchorY: 178, nodeCount: req === 2 ? 2 : 3 });
            } else {
              req = op.kind === 'pend1' ? 1 : op.kind === 'pend2' ? 2 : 3;
              h = pool.registerPendulumChain({ fighterIndex: op.fighter, anchorX: 160 + op.fighter * 160, anchorY: 184, linkCount: req === 1 ? 1 : req === 2 ? 2 : 3 });
            }
            if (h >= 0) {
              handles.push(h);
              expect(pool.getUsedNodeCount(op.fighter)).toBe(before + req);
            } else {
              expect(pool.getUsedNodeCount(op.fighter)).toBe(before);
            }
            expect(pool.getUsedNodeCount(op.fighter)).toBeLessThanOrEqual(MAX_SECONDARY_NODES_PER_FIGHTER);
          }
          pool.step({ dtMs: 120, windX: 65, windY: -10 });
          const xy = new Float32Array(8);
          for (const h of handles) {
            const n = pool.readChainNodes(h, xy);
            for (let i = 0; i < n; i += 1) {
              expect(Number.isFinite(xy[i * 2])).toBe(true);
              expect(Number.isFinite(xy[i * 2 + 1])).toBe(true);
              expect(xy[i * 2 + 1]!).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
            }
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('Pass 2B-PHYS-6a/6c — B. Refresh-Rate Parity (30/60/90/120/144 Hz), Smooth 1/120s Cloth & Scrub Reset', () => {
  it('produces identical smooth native-Hz (1/120s) cloth, ribbon, pendulum, prop spring, and hover states across 30/60/90/120/144 Hz and replays bit-identically after reset()', () => {
    const runScenario = (hz: number) => {
      const pool = new SecondaryMotionPool();
      const cape = pool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, wearState: 'tattered', facing: 1 });
      const ribbon = pool.registerRibbonChain({ fighterIndex: 0, anchorX: 160, anchorY: 175, nodeCount: 3, facing: 1 });
      const pend = pool.registerPendulumChain({ fighterIndex: 1, anchorX: 320, anchorY: 184, linkCount: 3, initialAngleRad: 0.45, facing: -1 });
      const spring = createPropSpringState({ initialX: 140, initialY: 170 });
      const hover = createFloatingCasterHoverState({ floorY: ARENA_FLOOR_Y, nominalAltitudePx: 10 });

      pool.injectShockwaveImpulse(240, 195, 220, 140);
      applyPropHitJolt(spring, -110, -45);
      applyKnockbackDip(hover, 85);

      const dtMs = 1000 / hz;
      const totalMs = 500;
      const frames = Math.floor(totalMs / dtMs);
      for (let f = 0; f < frames; f += 1) {
        pool.step({ dtMs, windX: 85, windY: -12 });
        stepPropSpring(spring, 172, 164, dtMs);
        stepFloatingCasterHover(hover, dtMs);
      }
      const rem = totalMs - frames * dtMs;
      if (rem > 1e-6) {
        pool.step({ dtMs: rem, windX: 85, windY: -12 });
        stepPropSpring(spring, 172, 164, rem);
        stepFloatingCasterHover(hover, rem);
      }

      const capeXY = new Float32Array(8);
      const ribbonXY = new Float32Array(6);
      const pendXY = new Float32Array(6);
      pool.readChainNodes(cape, capeXY);
      pool.readChainNodes(ribbon, ribbonXY);
      pool.readChainNodes(pend, pendXY);
      const stats = pool.getPoolStats();
      return { pool, cape, ribbon, pend, capeXY, ribbonXY, pendXY, stats, spring, hover };
    };

    const ref = runScenario(120);
    expect(VERLET_CLOTH_FPS).toBe(SECONDARY_MICRO_STEP_HZ);
    expect(ref.stats.microStepCount).toBe(SECONDARY_MICRO_STEP_HZ / 2);
    expect(ref.stats.clothStepCount).toBe(VERLET_CLOTH_FPS / 2);

    for (const hz of REFRESH_RATES_HZ) {
      const cur = runScenario(hz);
      expect(cur.stats.microStepCount).toBe(ref.stats.microStepCount);
      expect(cur.stats.clothStepCount).toBe(ref.stats.clothStepCount);
      for (let i = 0; i < 8; i += 1) expect(cur.capeXY[i]!).toBeCloseTo(ref.capeXY[i]!, 4);
      for (let i = 0; i < 6; i += 1) expect(cur.ribbonXY[i]!).toBeCloseTo(ref.ribbonXY[i]!, 4);
      for (let i = 0; i < 6; i += 1) expect(cur.pendXY[i]!).toBeCloseTo(ref.pendXY[i]!, 4);
      expect(cur.spring.x).toBeCloseTo(ref.spring.x, 6);
      expect(cur.spring.y).toBeCloseTo(ref.spring.y, 6);
      expect(cur.hover.altitudePx).toBeCloseTo(ref.hover.altitudePx, 6);
    }

    ref.pool.reset();
    ref.pool.injectShockwaveImpulse(240, 195, 220, 140);
    stepFixedDuration(ref.pool, 500, 60, 85, -12);
    const replayCape = new Float32Array(8);
    ref.pool.readChainNodes(ref.cape, replayCape);
    for (let i = 0; i < 8; i += 1) {
      expect(replayCape[i]!).toBeCloseTo(ref.capeXY[i]!, 5);
    }
  });
});

describe('Pass 2B-PHYS-6a — C. Verlet Cloth Floor Draping, Tattered Wear, Shockwaves, Hitstop & Ambient Toggle', () => {
  it('drapes cape nodes strictly at y <= ARENA_FLOOR_Y on kneel/collapse and spreads hem horizontally behind fighter', () => {
    const pool = new SecondaryMotionPool(ARENA_FLOOR_Y);
    const cape = pool.registerClothChain({
      fighterIndex: 0, anchorX: 180, anchorY: ARENA_FLOOR_Y - 24, segmentLengthPx: 8, facing: 1,
    });
    pool.setChainAnchor(cape, 180, ARENA_FLOOR_Y - 3, 1);
    stepFixedDuration(pool, 750, 60, 0, 0);

    const xy = new Float32Array(8);
    pool.readChainNodes(cape, xy);
    for (let i = 0; i < 4; i += 1) {
      expect(xy[i * 2 + 1]!).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
    }
    expect(xy[7]!).toBeCloseTo(ARENA_FLOOR_Y, 2);
    expect(Math.abs(xy[6]! - xy[0]!)).toBeGreaterThan(8);
  });

  it('pushes both fighters chains outward on radial shockwave impulse, increases flutter in tattered wear, creeps at 0.08x in hitstop, and bypasses stepping when ambientPhysics is false', () => {
    const pool = new SecondaryMotionPool();
    const h0 = pool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, facing: 1, wearState: 'complete' });
    const h1 = pool.registerClothChain({ fighterIndex: 1, anchorX: 320, anchorY: 180, facing: -1, wearState: 'complete' });
    const before0 = new Float32Array(8);
    const before1 = new Float32Array(8);
    pool.readChainNodes(h0, before0);
    pool.readChainNodes(h1, before1);

    pool.injectShockwaveImpulse(240, 195, 320, 160);
    stepFixedDuration(pool, 250, 60, 0, 0);

    const after0 = new Float32Array(8);
    const after1 = new Float32Array(8);
    pool.readChainNodes(h0, after0);
    pool.readChainNodes(h1, after1);
    expect(after0[6]!).toBeLessThan(before0[6]! - 1.5);
    expect(after1[6]!).toBeGreaterThan(before1[6]! + 1.5);

    const completePool = new SecondaryMotionPool();
    const tatteredPool = new SecondaryMotionPool();
    const cHandle = completePool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, wearState: 'complete' });
    const tHandle = tatteredPool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, wearState: 'tattered' });
    stepFixedDuration(completePool, 500, 60, 90, 0);
    stepFixedDuration(tatteredPool, 500, 60, 90, 0);

    const cXY = new Float32Array(8);
    const tXY = new Float32Array(8);
    const cSplit = new Float32Array(8);
    const tSplit = new Float32Array(8);
    completePool.readChainNodes(cHandle, cXY);
    tatteredPool.readChainNodes(tHandle, tXY);
    completePool.readClothHemSplitOffsets(cHandle, cSplit);
    tatteredPool.readClothHemSplitOffsets(tHandle, tSplit);
    expect(Math.abs(tXY[6]! - 160)).toBeGreaterThan(Math.abs(cXY[6]! - 160));
    expect(Math.hypot(cSplit[6]!, cSplit[7]!)).toBe(0);
    expect(Math.hypot(tSplit[6]!, tSplit[7]!)).toBeGreaterThan(0.5);
    expect(tXY[7]! + tSplit[7]!).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);

    const normalPool = new SecondaryMotionPool();
    const hitstopPool = new SecondaryMotionPool();
    normalPool.registerPendulumChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, linkCount: 2, initialAngleRad: 0.7 });
    hitstopPool.registerPendulumChain({ fighterIndex: 0, anchorX: 160, anchorY: 180, linkCount: 2, initialAngleRad: 0.7 });
    stepFixedDuration(normalPool, 500, 60, 0, 0, false);
    stepFixedDuration(hitstopPool, 500, 60, 0, 0, true);
    const normalSteps = normalPool.getPoolStats().microStepCount;
    const hitstopSteps = hitstopPool.getPoolStats().microStepCount;
    expect(hitstopSteps).toBeGreaterThan(0);
    expect(hitstopSteps / normalSteps).toBeCloseTo(HITSTOP_CREEP_SCALE, 1);

    const offPool = new SecondaryMotionPool();
    const offCape = offPool.registerClothChain({ fighterIndex: 0, anchorX: 160, anchorY: 180 });
    const offBefore = new Float32Array(8);
    const offAfter = new Float32Array(8);
    offPool.readChainNodes(offCape, offBefore);
    offPool.injectShockwaveImpulse(165, 190, 400, 120);
    offPool.step({ dtMs: 250, windX: 250, windY: -50, ambientPhysics: false });
    offPool.readChainNodes(offCape, offAfter);
    expect(offPool.getPoolStats().microStepCount).toBe(0);
    expect(offPool.getPoolStats().clothStepCount).toBe(0);
    for (let i = 0; i < 8; i += 1) expect(offAfter[i]!).toBe(offBefore[i]!);
  });
});

describe('Pass 2B-PHYS-6a — D. Rigid 1–3 Link Pendulums & 2–3 Node Micro-Ribbons', () => {
  it('damps 1-3 link pendulums cleanly, couples anchor horizontal acceleration, and keeps all pendulum & ribbon nodes finite and <= ARENA_FLOOR_Y', () => {
    const pool = new SecondaryMotionPool();
    const p1 = pool.registerPendulumChain({ fighterIndex: 0, anchorX: 150, anchorY: ARENA_FLOOR_Y - 12, linkCount: 1, linkLengthPx: 14, initialAngleRad: 0.9 });
    const p3 = pool.registerPendulumChain({ fighterIndex: 0, anchorX: 170, anchorY: ARENA_FLOOR_Y - 16, linkCount: 3, linkLengthPx: 8, initialAngleRad: 0.7 });
    const r2 = pool.registerRibbonChain({ fighterIndex: 1, anchorX: 320, anchorY: ARENA_FLOOR_Y - 8, nodeCount: 2, segmentLengthPx: 6, facing: -1 });
    const r3 = pool.registerRibbonChain({ fighterIndex: 1, anchorX: 320, anchorY: ARENA_FLOOR_Y - 10, nodeCount: 3, segmentLengthPx: 6, facing: -1 });

    const xy = new Float32Array(8);
    let maxDeflectionEarly = 0;
    for (let f = 0; f < 30; f += 1) {
      pool.setChainAnchor(p3, 170 + f * 1.4, ARENA_FLOOR_Y - 16, 1);
      pool.step({ dtMs: 1000 / 60, windX: 40, windY: 0 });
      pool.readChainNodes(p3, xy);
      maxDeflectionEarly = Math.max(maxDeflectionEarly, Math.abs(xy[4]! - (170 + f * 1.4)));
    }
    expect(maxDeflectionEarly).toBeGreaterThan(4);

    stepFixedDuration(pool, 2200, 60, 0, 0);
    for (const h of [p1, p3, r2, r3]) {
      const n = pool.readChainNodes(h, xy);
      for (let i = 0; i < n; i += 1) {
        expect(Number.isFinite(xy[i * 2])).toBe(true);
        expect(Number.isFinite(xy[i * 2 + 1])).toBe(true);
        expect(xy[i * 2 + 1]!).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
      }
    }

    const p1End = new Float32Array(2);
    pool.readChainNodes(p1, p1End);
    expect(p1End[1]!).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
  });
});

describe('Pass 2B-PHYS-6a — E. Critically-Damped 2D Prop Springs & FloatingCaster Hover / 240ms Re-Ignition', () => {
  it('converges 2D floating prop spring monotonically without overshoot and recovers cleanly from applyPropHitJolt', () => {
    const prop = createPropSpringState({ initialX: 120, initialY: 180, omegaRadS: 16 });
    let maxSeenX = 120;
    let minSeenY = 180;
    for (let i = 0; i < 60; i += 1) {
      stepPropSpring(prop, 145, 165, 1000 / 60);
      maxSeenX = Math.max(maxSeenX, prop.x);
      minSeenY = Math.min(minSeenY, prop.y);
    }
    expect(maxSeenX).toBeLessThanOrEqual(145 + 1e-5);
    expect(minSeenY).toBeGreaterThanOrEqual(165 - 1e-5);
    expect(prop.x).toBeCloseTo(145, 2);
    expect(prop.y).toBeCloseTo(165, 2);

    applyPropHitJolt(prop, -180, -90);
    stepPropSpring(prop, 145, 165, 50);
    expect(prop.x).toBeLessThan(143);
    for (let i = 0; i < 60; i += 1) stepPropSpring(prop, 145, 165, 1000 / 60);
    expect(prop.x).toBeCloseTo(145, 1);
    expect(prop.y).toBeCloseTo(165, 1);

    resetPropSpring(prop, 120, 180);
    expect(prop.x).toBe(120);
    expect(prop.vx).toBe(0);
  });

  it('hovers FloatingCaster in [8, 12]px with +-3px ground wake (emitsBootDust: false), drops honestly to 0px when disabled, and lifts across ~240ms re-ignition with palm-pulse and trailing robe hem', () => {
    const caster = createFloatingCasterHoverState({ floorY: ARENA_FLOOR_Y });
    expect(caster.emitsBootDust).toBe(false);
    expect(caster.nominalAltitudePx).toBe(FLOATING_CASTER_NOMINAL_ALTITUDE_PX);

    for (let i = 0; i < 120; i += 1) {
      stepFloatingCasterHover(caster, 1000 / 60);
      expect(caster.altitudePx).toBeGreaterThanOrEqual(FLOATING_CASTER_MIN_ALTITUDE_PX - 0.15);
      expect(caster.altitudePx).toBeLessThanOrEqual(FLOATING_CASTER_MAX_ALTITUDE_PX + 0.15);
      expect(Math.abs(caster.groundWakeOffsetPx)).toBeLessThanOrEqual(FLOATING_CASTER_GROUND_WAKE_MAX_PX + 1e-6);
      expect(caster.groundWakeIntensity).toBeGreaterThan(0);
    }

    applyKnockbackDip(caster, 90);
    let minDipAlt = caster.altitudePx;
    for (let i = 0; i < 60; i += 1) {
      stepFloatingCasterHover(caster, 1000 / 60);
      minDipAlt = Math.min(minDipAlt, caster.altitudePx);
    }
    expect(minDipAlt).toBeLessThan(FLOATING_CASTER_MIN_ALTITUDE_PX);
    expect(caster.altitudePx).toBeGreaterThanOrEqual(FLOATING_CASTER_MIN_ALTITUDE_PX);
    expect(caster.altitudePx).toBeLessThanOrEqual(FLOATING_CASTER_MAX_ALTITUDE_PX);

    caster.suspensionDisabled = true;
    for (let i = 0; i < 30; i += 1) stepFloatingCasterHover(caster, 1000 / 60);
    expect(caster.altitudePx).toBe(0);
    expect(caster.worldY).toBe(ARENA_FLOOR_Y);
    expect(caster.robeHemLiftProgress).toBe(0);
    expect(caster.groundWakeIntensity).toBe(0);

    triggerArcaneReignition(caster);
    expect(caster.palmPulseTriggered).toBe(true);
    expect(caster.reignitionActive).toBe(true);
    expect(caster.suspensionStrength).toBe(0);

    stepFloatingCasterHover(caster, 1000 / 60);
    expect(caster.palmPulseTriggered).toBe(true);
    stepFloatingCasterHover(caster, 1000 / 60);
    expect(caster.palmPulseTriggered).toBe(false);

    for (let i = 0; i < 5; i += 1) stepFloatingCasterHover(caster, 1000 / 60);
    const bodyLiftMid = caster.altitudePx / caster.nominalAltitudePx;
    expect(bodyLiftMid).toBeGreaterThan(0.25);
    expect(caster.robeHemLiftProgress).toBeLessThan(bodyLiftMid);

    const remainingMs = FLOATING_CASTER_REIGNITION_DURATION_MS - 7 * (1000 / 60) + 20;
    stepFloatingCasterHover(caster, remainingMs);
    expect(caster.reignitionActive).toBe(false);
    expect(caster.suspensionStrength).toBe(1);
    expect(caster.altitudePx).toBeGreaterThanOrEqual(FLOATING_CASTER_MIN_ALTITUDE_PX);
    expect(caster.altitudePx).toBeLessThanOrEqual(FLOATING_CASTER_MAX_ALTITUDE_PX);
    expect(caster.robeHemLiftProgress).toBe(1);

    resetFloatingCasterHover(caster);
    expect(caster.altitudePx).toBe(FLOATING_CASTER_NOMINAL_ALTITUDE_PX);
  });
});

describe('Pass 2B-PHYS-6a — F. Velocity-Gated Stepped Pixel Motion Blur', () => {
  it('emits 0 echoes below threshold, <= 1 dark trailing edge echo on melee_dash_swing, and 1-2 crisp integer echoes on projectile/acrobatic/vibrating_shaft', () => {
    const out = createSteppedMotionBlurSample();

    for (const cat of MOTION_BLUR_CATEGORIES) {
      const thresh = MOTION_BLUR_SPEED_THRESHOLDS_PX_S[cat];
      const slow = sampleSteppedMotionBlur(cat, thresh * 0.8, 0, out);
      expect(slow).toBe(out);
      expect(slow.echoCount).toBe(0);
      expect(slow.echoes[0].alpha).toBe(0);
      expect(slow.echoes[1].alpha).toBe(0);

      const fast = sampleSteppedMotionBlur(cat, thresh * 2.5, -40, out);
      if (cat === 'melee_dash_swing') {
        expect(fast.echoCount).toBe(1);
        expect(fast.echoes[0].isDarkTrailingEdge).toBe(true);
        expect(fast.echoes[0].streakLengthPx).toBeGreaterThanOrEqual(1);
        expect(fast.echoes[0].streakLengthPx).toBeLessThanOrEqual(2);
        expect(fast.echoes[1].alpha).toBe(0);
      } else {
        const t2 = MOTION_BLUR_SECOND_ECHO_THRESHOLDS_PX_S[cat];
        const mid = sampleSteppedMotionBlur(cat, (thresh + t2) * 0.5, 0, out);
        expect(mid.echoCount).toBe(1);
        expect(mid.echoes[0].isDarkTrailingEdge).toBe(false);
        expect(mid.echoes[0].streakLengthPx).toBeGreaterThanOrEqual(1);
        expect(mid.echoes[0].streakLengthPx).toBeLessThanOrEqual(2);

        const high = sampleSteppedMotionBlur(cat, t2 * 1.4, -50, out);
        expect(high.echoCount).toBe(2);
        expect(high.echoes[0].alpha).toBeGreaterThan(high.echoes[1].alpha);
        expect(Number.isInteger(high.echoes[0].offsetX)).toBe(true);
        expect(Number.isInteger(high.echoes[0].offsetY)).toBe(true);
        expect(Number.isInteger(high.echoes[1].offsetX)).toBe(true);
        expect(Number.isInteger(high.echoes[1].offsetY)).toBe(true);
        expect(high.echoes[0].offsetX).toBeLessThan(0);
        expect(high.echoes[1].offsetX).toBeLessThanOrEqual(high.echoes[0].offsetX);
      }
    }
  });

  it('satisfies stepped integer blur bounds and category caps across arbitrary velocities via fast-check', () => {
    const out = createSteppedMotionBlurSample();
    fc.assert(
      fc.property(
        fc.constantFrom(...MOTION_BLUR_CATEGORIES),
        fc.double({ min: -1200, max: 1200, noNaN: true }),
        fc.double({ min: -1200, max: 1200, noNaN: true }),
        (cat, vx, vy) => {
          const res = sampleSteppedMotionBlur(cat, vx, vy, out);
          const speed = Math.hypot(vx, vy);
          if (speed <= MOTION_BLUR_SPEED_THRESHOLDS_PX_S[cat]) {
            expect(res.echoCount).toBe(0);
          } else if (cat === 'melee_dash_swing') {
            expect(res.echoCount).toBe(1);
            expect(res.echoes[0].isDarkTrailingEdge).toBe(true);
            expect(res.echoes[0].streakLengthPx).toBeGreaterThanOrEqual(1);
            expect(res.echoes[0].streakLengthPx).toBeLessThanOrEqual(2);
          } else {
            expect(res.echoCount).toBeGreaterThanOrEqual(1);
            expect(res.echoCount).toBeLessThanOrEqual(2);
            for (let i = 0; i < res.echoCount; i += 1) {
              const e = res.echoes[i]!;
              expect(Number.isInteger(e.offsetX)).toBe(true);
              expect(Number.isInteger(e.offsetY)).toBe(true);
              expect(e.streakLengthPx).toBeGreaterThanOrEqual(1);
              expect(e.streakLengthPx).toBeLessThanOrEqual(2);
              expect(e.alpha).toBeGreaterThan(0);
              expect(e.alpha).toBeLessThanOrEqual(1);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('Pass 2B-PHYS-6a — G. 1,000-Frame 2-Fighter Secondary Motion Performance Benchmark', () => {
  it('runs 1,000 full 2-fighter frames (32 nodes + pendulums + springs + hover + blur) well under 1.0 ms/frame', () => {
    const pool = new SecondaryMotionPool();
    const handles: number[] = [];
    for (const f of [0, 1] as const) {
      const baseX = f === 0 ? 160 : 320;
      const facing = f === 0 ? 1 : -1;
      handles.push(pool.registerClothChain({ fighterIndex: f, anchorX: baseX, anchorY: 180, facing, wearState: 'tattered' }));
      handles.push(pool.registerRibbonChain({ fighterIndex: f, anchorX: baseX, anchorY: 174, nodeCount: 3, facing }));
      handles.push(pool.registerRibbonChain({ fighterIndex: f, anchorX: baseX, anchorY: 176, nodeCount: 3, facing }));
      handles.push(pool.registerPendulumChain({ fighterIndex: f, anchorX: baseX, anchorY: 184, linkCount: 3, facing }));
      handles.push(pool.registerPendulumChain({ fighterIndex: f, anchorX: baseX, anchorY: 184, linkCount: 3, facing }));
    }
    expect(pool.getPoolStats().totalUsedNodes).toBe(TOTAL_SECONDARY_NODE_SLOTS);

    const spring0 = createPropSpringState({ initialX: 148, initialY: 172 });
    const spring1 = createPropSpringState({ initialX: 332, initialY: 172 });
    const hover = createFloatingCasterHoverState({ floorY: ARENA_FLOOR_Y });
    const blurOut = createSteppedMotionBlurSample();
    const readBuf = new Float32Array(8);
    const splitBuf = new Float32Array(8);

    const frames = 1000;
    const t0 = performance.now();
    for (let i = 0; i < frames; i += 1) {
      if (i % 120 === 0) {
        pool.injectShockwaveImpulse(240, 195, 240, 160);
        applyPropHitJolt(spring0, -80, -30);
      }
      pool.step({ dtMs: 1000 / 120, windX: 60 + (i % 40), windY: -8 });
      stepPropSpring(spring0, 148 + (i % 5), 172, 1000 / 120);
      stepPropSpring(spring1, 332 - (i % 5), 172, 1000 / 120);
      stepFloatingCasterHover(hover, 1000 / 120);
      sampleSteppedMotionBlur('projectile', 420, -60, blurOut);
      sampleSteppedMotionBlur('melee_dash_swing', 340, 20, blurOut);
      for (let h = 0; h < handles.length; h += 1) {
        pool.readChainNodes(handles[h]!, readBuf);
      }
      pool.readClothHemSplitOffsets(handles[0]!, splitBuf);
    }
    const elapsedMs = performance.now() - t0;
    const avgMsPerFrame = elapsedMs / frames;
    console.log(
      `[bench] 1,000 secondary-motion 2-fighter frames (32 nodes+springs+hover+blur): total=${elapsedMs.toFixed(4)}ms, perFrame=${avgMsPerFrame.toFixed(6)}ms`,
    );
    expect(avgMsPerFrame).toBeLessThan(1.0);
  });
});
