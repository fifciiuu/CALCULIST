import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ARENA_FLOOR_Y, BIOME_IDS, LOGICAL_ARENA_WIDTH, type BiomeId } from '../src/data/biomes.ts';
import {
  BIOME_WIND_PROFILES,
  CEILING_FALL_EK_THRESHOLD_J,
  CEILING_FALL_MAX_DELAY_MS,
  CEILING_FALL_MIN_DELAY_MS,
  DEBRIS_MAX_LIFETIME_MS,
  DEBRIS_POOL_CAPACITY,
  DEBRIS_VISUAL_KINDS,
  DebrisPool,
  EnvFieldState,
  PHYSICS_AUDIO_EVENT_KINDS,
  PHYSICS_AUDIO_MAX_COOLDOWN_MS,
  PHYSICS_AUDIO_MAX_PAN,
  PHYSICS_AUDIO_MIN_COOLDOWN_MS,
  PhysicsAudioCoalescer,
  WALKING_DUST_MAX_HEIGHT_PX,
  computeAmbientWindBedParams,
  computeAudioPitchAndWeight,
  computeCeilingFallSchedule,
  computeStereoPan,
  computeWalkingDustParams,
  createDebrisSlotView,
  createFlameBlowbackSample,
  createNearestLightRimSample,
  createPhysicsRng,
  resolveDebrisBuffer,
  sampleNearestLightRim,
  shouldEmitStairTreadGrit,
  windField,
  type CoalescedPhysicsAudioCommand,
  type EnvWearState,
  type PhysicsAudioEventKind,
  type Vec2,
} from '../src/presentation/physics/env_field.ts';
import {
  ENV_IMPULSE_SLOT_COUNT,
  SURFACE_MATERIAL_IDS,
  getBiomeSurfaceProfile,
  type SurfaceMaterialId,
} from '../src/presentation/physics/physics_types.ts';

const REFRESH_RATES_HZ = [30, 60, 90, 120, 144] as const;

function stepEnvAndDebris(env: EnvFieldState, pool: DebrisPool, biomeId: BiomeId, totalMs: number, hz: number): void {
  const dtMs = 1000 / hz;
  const steps = Math.floor(totalMs / dtMs);
  for (let i = 0; i < steps; i += 1) env.stepCoupled(pool, biomeId, dtMs, false, true);
  const rem = totalMs - steps * dtMs;
  if (rem > 1e-6) env.stepCoupled(pool, biomeId, rem, false, true);
}

describe('Pass 2D-PHYS-7a — A. Deterministic PRNG & 30-144 Hz Stepping Parity', () => {
  it('produces identical sequences for equal (turnSeed, hitIndex) and supports exact reset()', () => {
    fc.assert(
      fc.property(fc.integer({ min: -2147483648, max: 2147483647 }), fc.integer({ min: 0, max: 5000 }), (turnSeed, hitIndex) => {
        const rngA = createPhysicsRng(turnSeed, hitIndex);
        const rngB = createPhysicsRng(turnSeed, hitIndex);
        const seqA: number[] = [];
        for (let i = 0; i < 16; i += 1) {
          const a = rngA.next();
          expect(a).toBe(rngB.next());
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThan(1);
          seqA.push(a);
        }
        rngA.reset();
        for (let i = 0; i < 16; i += 1) expect(rngA.next()).toBe(seqA[i]);
      }),
      { numRuns: 80 },
    );
    expect(createPhysicsRng(42, 0).next()).not.toBe(createPhysicsRng(42, 1).next());
    expect(createPhysicsRng(42, 0).next()).not.toBe(createPhysicsRng(43, 0).next());
  });

  it('maintains 30/60/90/120/144 Hz stepping parity and clean reset() replay across env + debris', () => {
    const snapshots: { airX: number; airY: number; slotX: number; slotY: number; snuff: number }[] = [];
    for (const hz of REFRESH_RATES_HZ) {
      const env = new EnvFieldState();
      const pool = new DebrisPool();
      env.injectImpulse({
        kind: 'slash_gust', originX: 200, originY: 190, radiusPx: 90, strength: 180,
        directionX: 1, directionY: -0.25, durationMs: 600,
      });
      env.triggerLightSnuff(200, 1.7, 250);
      pool.spawnTwinVDigDebris(220, ARENA_FLOOR_Y, 'overworld_castle_keep', 1, createPhysicsRng(9001, 3));

      stepEnvAndDebris(env, pool, 'overworld_castle_keep', 250, hz);
      const air: Vec2 = { x: 0, y: 0 };
      env.sampleAirVelocity('overworld_castle_keep', 230, 195, air);
      const view = createDebrisSlotView();
      expect(pool.readSlot(0, view)).not.toBeNull();
      snapshots.push({ airX: air.x, airY: air.y, slotX: view.x, slotY: view.y, snuff: env.getLightSnuffState().intensity });

      env.reset(); pool.reset();
      expect(env.getActiveImpulseCount()).toBe(0);
      expect(env.getElapsedMs()).toBe(0);
      expect(env.getLightSnuffState().intensity).toBe(1);
      expect(pool.getActiveCount()).toBe(0);
    }
    const base = snapshots[0]!;
    for (let i = 1; i < snapshots.length; i += 1) {
      expect(snapshots[i]!.airX).toBeCloseTo(base.airX, 9);
      expect(snapshots[i]!.airY).toBeCloseTo(base.airY, 9);
      expect(snapshots[i]!.slotX).toBeCloseTo(base.slotX, 6);
      expect(snapshots[i]!.slotY).toBeCloseTo(base.slotY, 6);
      expect(snapshots[i]!.snuff).toBeCloseTo(base.snuff, 9);
    }
  });
});

describe('Pass 2D-PHYS-7a — B. 8-Biome Wind, 6-Slot Impulses, Light Snuff & Hitstop', () => {
  it('encodes distinct wind profiles across all 8 biomes including volcanic updraft and calm monolith', () => {
    const out: Vec2 = { x: 0, y: 0 };
    const seen = new Set<string>();
    for (const biomeId of BIOME_IDS) {
      expect(BIOME_WIND_PROFILES[biomeId].biomeId).toBe(biomeId);
      windField(biomeId, 240, 1250, out);
      expect(Number.isFinite(out.x) && Number.isFinite(out.y)).toBe(true);
      seen.add(`${out.x.toFixed(3)},${out.y.toFixed(3)}`);
    }
    expect(seen.size).toBe(8);
    expect(windField('nethercore_volcanic_mountains', 240, 500, { x: 0, y: 0 }).y).toBeLessThan(-35);
    const mono = windField('nethercore_tower_base', 240, 500, { x: 0, y: 0 });
    expect(Math.hypot(mono.x, mono.y)).toBeLessThan(20);
  });

  it('enforces 6-slot capacity and exact Gaussian spatial/temporal impulse decay formula', () => {
    const env = new EnvFieldState();
    for (let i = 0; i < 10; i += 1) {
      env.injectImpulse({
        kind: 'shockwave', originX: 100 + i * 20, originY: 200, radiusPx: 60,
        strength: 50 + i * 15, directionX: 1, directionY: 0, durationMs: 400,
      });
    }
    expect(env.getImpulseSlots().length).toBe(ENV_IMPULSE_SLOT_COUNT);
    expect(env.getActiveImpulseCount()).toBe(ENV_IMPULSE_SLOT_COUNT);

    env.reset();
    env.injectImpulse({
      kind: 'slash_gust', originX: 200, originY: 180, radiusPx: 50,
      strength: 200, directionX: 1, directionY: -0.5, durationMs: 400,
    });
    env.step(100, false, true);

    const x = 230; const y = 160;
    const actual: Vec2 = { x: 0, y: 0 };
    env.sampleAirVelocity('overworld_prison_cells', x, y, actual);
    const baseWind = windField('overworld_prison_cells', x, env.getElapsedMs(), { x: 0, y: 0 });
    const temporal = 1 - 100 / 400;
    const spatial = Math.exp(-((x - 200) ** 2 + (y - 180) ** 2) / (2 * 50 * 50));
    expect(actual.x).toBeCloseTo(baseWind.x + 200 * temporal * spatial, 6);
    expect(actual.y).toBeCloseTo(baseWind.y + -100 * temporal * spatial, 6);
  });

  it('executes envLightSnuff 0 -> explosive flare > 1 -> 1 curve, 0.08x hitstop creep, and ambientPhysics bypass', () => {
    const env = new EnvFieldState();
    const flame = createFlameBlowbackSample();
    env.triggerLightSnuff(150, 1.75, 200);
    expect(env.getLightSnuffState().intensity).toBe(0);
    expect(env.getLightSnuffState().phase).toBe('snuffed');

    env.step(75, false, true);
    expect(env.getLightSnuffState().intensity).toBe(0);
    env.sampleFlameBlowback('overworld_castle_keep', 200, 180, flame);
    expect(flame.intensity).toBe(0);

    env.step(85, false, true);
    const flare = env.getLightSnuffState();
    expect(flare.phase).toBe('reigniting');
    expect(flare.intensity).toBeGreaterThan(1.0);
    expect(flare.intensity).toBeLessThanOrEqual(1.75);

    env.step(250, false, true);
    expect(env.getLightSnuffState().phase).toBe('idle');
    expect(env.getLightSnuffState().intensity).toBe(1);

    env.reset();
    for (let i = 0; i < 5; i += 1) env.step(250, true, true);
    expect(env.getElapsedMs()).toBeCloseTo(1250 * 0.08, 6);

    const beforeBypassMs = env.getElapsedMs();
    env.step(200, false, false);
    expect(env.getElapsedMs()).toBe(beforeBypassMs);
    const bypassAir: Vec2 = { x: 99, y: 99 };
    env.sampleAirVelocity('overworld_spruce_forest', 200, 180, bypassAir);
    expect(bypassAir).toEqual({ x: 0, y: 0 });
  });
});

describe('Pass 2D-PHYS-7a — C. 1D Nearest-Light Dynamic Rim-Light Shift', () => {
  it('smoothly flips frontRimIntensity vs backRimIntensity as fighterX crosses lightX', () => {
    const lights = [120, 240, 360];
    const sample = createNearestLightRimSample();

    sampleNearestLightRim(190, 1, lights, sample);
    expect(sample.dominantSide).toBe('front');
    expect(sample.frontRimIntensity).toBeGreaterThan(sample.backRimIntensity);

    sampleNearestLightRim(240, 1, lights, sample);
    expect(sample.dominantSide).toBe('overhead');
    expect(sample.proximity).toBeCloseTo(1, 9);
    expect(sample.frontRimIntensity).toBeCloseTo(sample.backRimIntensity, 9);

    sampleNearestLightRim(290, 1, lights, sample);
    expect(sample.dominantSide).toBe('back');
    expect(sample.backRimIntensity).toBeGreaterThan(sample.frontRimIntensity);

    sampleNearestLightRim(290, -1, lights, sample);
    expect(sample.dominantSide).toBe('front');
    expect(sample.frontRimIntensity).toBeGreaterThan(sample.backRimIntensity);

    const empty = sampleNearestLightRim(200, 1, []);
    expect(empty).toEqual({ frontRimIntensity: 0, backRimIntensity: 0, nearestDx: 0, dominantSide: 'overhead', proximity: 0 });
  });

  it('stays finite across arbitrary light arrays via fast-check and runs < 0.002 ms/frame', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -200, max: 800, noNaN: true }),
        fc.constantFrom<1 | -1>(1, -1),
        fc.array(fc.double({ min: -200, max: 800, noNaN: true }), { minLength: 0, maxLength: 12 }),
        (fighterX, facing, lights) => {
          const s = sampleNearestLightRim(fighterX, facing, lights);
          expect(Number.isFinite(s.frontRimIntensity) && Number.isFinite(s.backRimIntensity) && Number.isFinite(s.nearestDx)).toBe(true);
          expect(s.proximity).toBeGreaterThanOrEqual(0);
          expect(s.proximity).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 100 },
    );

    const lights = [64, 160, 256, 352, 432];
    const scratch = createNearestLightRimSample();
    for (let w = 0; w < 50; w += 1) {
      sampleNearestLightRim(80 + (w % 320), (w & 1) === 0 ? 1 : -1, lights, scratch);
    }
    const iterations = 20000;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      sampleNearestLightRim(80 + (i % 320), (i & 1) === 0 ? 1 : -1, lights, scratch);
    }
    const perCallMs = (performance.now() - t0) / iterations;
    console.log(`[bench] 1D sampleNearestLightRim (${iterations} calls): perCall=${perCallMs.toFixed(6)}ms`);
    expect(perCallMs).toBeLessThan(0.002);
  });
});

describe('Pass 2D-PHYS-7a — D. Walking Dust, Sparse Stair Grit & Ceiling Fall', () => {
  it('computes exact E_step, boosts tattered wear, and hard-caps puffHeightPx <= 8px', () => {
    const complete = computeWalkingDustParams(95, 110, 'overworld_castle_keep', 'complete');
    const tattered = computeWalkingDustParams(95, 110, 'overworld_castle_keep', 'tattered');
    expect(complete.stepEnergy).toBeCloseTo(95 * 110 * getBiomeSurfaceProfile('overworld_castle_keep').dustGain, 9);
    expect(tattered.effectiveStepEnergy).toBeGreaterThan(complete.effectiveStepEnergy);
    expect(tattered.puffHeightPx).toBeLessThanOrEqual(WALKING_DUST_MAX_HEIGHT_PX);

    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.double({ min: 0, max: 800, noNaN: true }),
        fc.constantFrom<BiomeId>(...BIOME_IDS),
        fc.constantFrom<EnvWearState>('complete', 'disheveled', 'tattered'),
        (mass, speed, biomeId, wear) => {
          const p = computeWalkingDustParams(mass, speed, biomeId, wear);
          expect(p.puffHeightPx).toBeGreaterThanOrEqual(0);
          expect(p.puffHeightPx).toBeLessThanOrEqual(WALKING_DUST_MAX_HEIGHT_PX);
          expect(p.lifetimeMs).toBeLessThanOrEqual(DEBRIS_MAX_LIFETIME_MS);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('never fires sparse stair tread grit on consecutive steps and fires every 2-3 heavy steps', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 500 }), fc.double({ min: 40, max: 550, noNaN: true }), (stepIndex, massKg) => {
        expect(shouldEmitStairTreadGrit(stepIndex, massKg) && shouldEmitStairTreadGrit(stepIndex + 1, massKg)).toBe(false);
      }),
      { numRuns: 150 },
    );
    let heavyHits = 0; let mediumHits = 0;
    for (let s = 1; s <= 12; s += 1) {
      if (shouldEmitStairTreadGrit(s, 180)) heavyHits += 1;
      if (shouldEmitStairTreadGrit(s, 95)) mediumHits += 1;
      expect(shouldEmitStairTreadGrit(s, 60)).toBe(false);
    }
    expect(heavyHits).toBe(6);
    expect(mediumHits).toBe(4);
  });

  it('schedules delayed 60-110ms ceiling falls strictly above threshold with biome-accurate materials', () => {
    const rng = createPhysicsRng(77, 2);
    expect(computeCeilingFallSchedule(CEILING_FALL_EK_THRESHOLD_J, 'overworld_castle_keep', rng)).toHaveLength(0);
    expect(computeCeilingFallSchedule(100, 'overworld_spruce_forest', rng)).toHaveLength(0);

    const forestFalls = computeCeilingFallSchedule(2400, 'overworld_spruce_forest', createPhysicsRng(77, 3));
    expect(forestFalls.length).toBeGreaterThanOrEqual(2);
    expect(forestFalls.length).toBeLessThanOrEqual(4);
    for (const d of forestFalls) {
      expect(d.delayMs).toBeGreaterThanOrEqual(CEILING_FALL_MIN_DELAY_MS);
      expect(d.delayMs).toBeLessThanOrEqual(CEILING_FALL_MAX_DELAY_MS);
      expect(d.tag).toBe('pine_needle');
      expect(d.buffer).toBe('color');
      expect(d.lifetimeMs).toBeLessThanOrEqual(DEBRIS_MAX_LIFETIME_MS);
    }

    const volcanicFalls = computeCeilingFallSchedule(3800, 'nethercore_volcanic_mountains', createPhysicsRng(77, 4));
    expect(volcanicFalls.length).toBeGreaterThanOrEqual(4);
    expect(volcanicFalls.length).toBeLessThanOrEqual(8);
    expect(volcanicFalls.some((d) => d.tag === 'volcanic_ash' && d.buffer === 'color')).toBe(true);
    expect(volcanicFalls.some((d) => d.tag === 'basalt_cinder' && d.buffer === 'light')).toBe(true);

    const marbleFalls = computeCeilingFallSchedule(2600, 'overworld_inquisition_sanctum', createPhysicsRng(77, 5));
    expect(marbleFalls.length).toBeGreaterThanOrEqual(4);
    expect(marbleFalls.length).toBeLessThanOrEqual(8);
    expect(marbleFalls.every((d) => d.buffer === 'color')).toBe(true);
  });
});

describe('Pass 2D-PHYS-7a — E. 96-Slot DebrisPool, <=700ms Fade, Cold/Hot Split & Buoyancy', () => {
  it('never exceeds 96 slots, clamps lifetime <= 700ms with zero floor decals, and obeys y <= ARENA_FLOOR_Y', () => {
    const pool = new DebrisPool();
    const env = new EnvFieldState();
    const rng = createPhysicsRng(1234, 7);

    for (let i = 0; i < 200; i += 1) {
      pool.spawn({
        kind: DEBRIS_VISUAL_KINDS[i % DEBRIS_VISUAL_KINDS.length]!, tag: 'stone_chip',
        x: 200 + rng.range(-40, 40), y: ARENA_FLOOR_Y - 10, vx: rng.range(-120, 120), vy: rng.range(-180, 90),
        lifetimeMs: 5000, restitution: 0.4, bouncesRemaining: 1,
      });
    }
    expect(pool.getActiveCount()).toBe(DEBRIS_POOL_CAPACITY);

    const view = createDebrisSlotView();
    for (let step = 0; step < 30; step += 1) {
      pool.step({ dtMs: 16, biomeId: 'overworld_castle_keep', envField: env });
      for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) {
        const slot = pool.readSlot(i, view);
        if (!slot) continue;
        expect(slot.maxLifetimeMs).toBeLessThanOrEqual(DEBRIS_MAX_LIFETIME_MS);
        expect(slot.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-6);
        expect(slot.buffer).toBe(resolveDebrisBuffer(slot.kind));
      }
    }
    pool.step({ dtMs: 400, biomeId: 'overworld_castle_keep', envField: env });
    expect(pool.getActiveCount()).toBe(0);
  });

  it('enforces strict cold/hot buffer split (zero sparks on forest_loam, iron sparks on marble) and volcanic buoyancy', () => {
    const pool = new DebrisPool();
    const env = new EnvFieldState();

    pool.spawnSkidShedding(220, ARENA_FLOOR_Y, 'overworld_spruce_forest', 1, 240, createPhysicsRng(555, 1));
    expect(pool.getActiveCount()).toBeGreaterThan(0);
    expect(pool.getActiveCountByBuffer('light')).toBe(0);
    expect(pool.getActiveCountByBuffer('color')).toBe(pool.getActiveCount());

    pool.reset();
    pool.spawnSkidShedding(220, ARENA_FLOOR_Y, 'overworld_inquisition_sanctum', 1, 240, createPhysicsRng(555, 2));
    expect(pool.getActiveCountByBuffer('light')).toBeGreaterThan(0);
    expect(pool.getActiveCountByBuffer('color')).toBeGreaterThan(0);

    pool.reset();
    const idx = pool.spawn({
      kind: 'cinder', tag: 'basalt_cinder', x: 240, y: ARENA_FLOOR_Y - 12, vx: 0, vy: 0,
      lifetimeMs: 650, gravityScale: 0.15, windGain: 1.0, buoyancyPxS2: -140,
    });
    const before = createDebrisSlotView();
    pool.readSlot(idx, before);
    for (let i = 0; i < 20; i += 1) env.stepCoupled(pool, 'nethercore_volcanic_mountains', 16, false, true);
    const after = createDebrisSlotView();
    pool.readSlot(idx, after);
    expect(after.y).toBeLessThan(before.y - 10);
    expect(after.buffer).toBe('light');

    pool.reset();
    expect(pool.spawnHeavyImpactPlume(240, ARENA_FLOOR_Y, 'overworld_prison_cells', 3600, createPhysicsRng(9, 1))).toBeGreaterThanOrEqual(10);
    expect(pool.getActiveCountByBuffer('light')).toBe(0);

    const beforeSteps = pool.getMicroStepCount();
    pool.step({ dtMs: 100, biomeId: 'overworld_prison_cells', envField: env, ambientPhysics: false });
    expect(pool.getMicroStepCount()).toBe(beforeSteps);
  });
});

describe('Pass 2D-PHYS-7a — F. PhysicsAudioCoalescer & Ambient Wind Bed', () => {
  it('clamps stereo pan to [-0.45, +0.45], drops pitch -10%..-18% for heavy hits, and validates cooldowns', () => {
    fc.assert(
      fc.property(fc.double({ min: -500, max: 1200, noNaN: true }), (worldX) => {
        const pan = computeStereoPan(worldX);
        expect(pan).toBeGreaterThanOrEqual(-PHYSICS_AUDIO_MAX_PAN);
        expect(pan).toBeLessThanOrEqual(PHYSICS_AUDIO_MAX_PAN);
      }),
      { numRuns: 100 },
    );
    expect(computeStereoPan(0)).toBeCloseTo(-0.45, 9);
    expect(computeStereoPan(LOGICAL_ARENA_WIDTH * 0.5)).toBeCloseTo(0, 9);
    expect(computeStereoPan(LOGICAL_ARENA_WIDTH)).toBeCloseTo(0.45, 9);

    expect(computeAudioPitchAndWeight(120, 1.0).pitchScale).toBeCloseTo(1.0, 6);
    const heavy = computeAudioPitchAndWeight(2800, 2.2);
    expect(heavy.pitchScale).toBeLessThanOrEqual(0.9);
    expect(heavy.pitchScale).toBeGreaterThanOrEqual(0.82);
    expect(computeAudioPitchAndWeight(6000, 6.4).pitchScale).toBeCloseTo(0.82, 6);

    const coalescer = new PhysicsAudioCoalescer();
    for (const kind of PHYSICS_AUDIO_EVENT_KINDS) {
      const cd = coalescer.getCategoryCooldownMs(kind);
      expect(cd).toBeGreaterThanOrEqual(PHYSICS_AUDIO_MIN_COOLDOWN_MS);
      expect(cd).toBeLessThanOrEqual(PHYSICS_AUDIO_MAX_COOLDOWN_MS);
    }
  });

  it('enforces cooldown with energy-priority coalescing and hitstop hold for skid/bounce', () => {
    const coalescer = new PhysicsAudioCoalescer();
    const out: CoalescedPhysicsAudioCommand[] = [];

    coalescer.submit({ kind: 'impact', worldX: 300, impactEnergy: 900, massRatio: 1.5, materialId: 'ashlar_stone' });
    coalescer.flush(0, false, out);
    expect(out).toHaveLength(1);
    expect(out[0]!.impactEnergy).toBe(900);

    coalescer.submit({ kind: 'impact', worldX: 310, impactEnergy: 400, massRatio: 1.2, materialId: 'ashlar_stone' });
    coalescer.submit({ kind: 'impact', worldX: 320, impactEnergy: 2600, massRatio: 2.4, materialId: 'ashlar_stone' });
    coalescer.submit({ kind: 'impact', worldX: 330, impactEnergy: 700, massRatio: 1.3, materialId: 'ashlar_stone' });

    coalescer.flush(15, false, out);
    expect(out).toHaveLength(0);
    coalescer.flush(20, false, out);
    expect(out).toHaveLength(1);
    expect(out[0]!.impactEnergy).toBe(2600);
    expect(out[0]!.pitchScale).toBeLessThanOrEqual(0.9);
    expect(out[0]!.pitchScale).toBeGreaterThanOrEqual(0.82);

    coalescer.reset();
    coalescer.submit({ kind: 'impact', worldX: 240, impactEnergy: 2200, massRatio: 2.0, materialId: 'polished_marble' });
    coalescer.submit({ kind: 'vacuum_dip', worldX: 240, impactEnergy: 1200, massRatio: 1.5, materialId: 'arcane_monolith' });
    coalescer.submit({ kind: 'light_snuff', worldX: 240, impactEnergy: 1800, massRatio: 1.8, materialId: 'arcane_monolith' });
    coalescer.submit({ kind: 'skid', worldX: 360, impactEnergy: 800, massRatio: 1.4, materialId: 'polished_marble' });
    coalescer.submit({ kind: 'bounce', worldX: 120, impactEnergy: 600, massRatio: 1.1, materialId: 'polished_marble' });

    coalescer.flush(16, true, out);
    const during = out.map((c) => c.kind);
    expect(during).toEqual(expect.arrayContaining(['impact', 'vacuum_dip', 'light_snuff']));
    expect(during).not.toContain('skid');
    expect(during).not.toContain('bounce');
    expect(coalescer.hasPendingEvent('skid') && coalescer.hasPendingEvent('bounce')).toBe(true);

    coalescer.flush(16, false, out);
    expect(out.map((c) => c.kind)).toEqual(expect.arrayContaining(['skid', 'bounce']));

    for (const biomeId of BIOME_IDS) {
      const calm = computeAmbientWindBedParams(biomeId, 10);
      const gust = computeAmbientWindBedParams(biomeId, 160);
      expect(calm.channel).toBe('sfx');
      expect(gust.gain).toBeGreaterThan(calm.gain);
      expect(gust.gain).toBeLessThanOrEqual(0.14);
      expect(gust.lowpassHz).toBeGreaterThan(calm.lowpassHz);
    }
  });
});

describe('Pass 2D-PHYS-7a — G. 1,000-Frame Full Environment Performance Benchmark', () => {
  it('evaluates 1,000 full frames (wind + 6 impulses + 96 debris + rim + audio) well under < 1.0 ms/frame', () => {
    const env = new EnvFieldState();
    const pool = new DebrisPool();
    const coalescer = new PhysicsAudioCoalescer();
    const rng = createPhysicsRng(2026, 7);
    const airScratch: Vec2 = { x: 0, y: 0 };
    const rimScratch = createNearestLightRimSample();
    const flameScratch = createFlameBlowbackSample();
    const audioOut: CoalescedPhysicsAudioCommand[] = [];
    const lightXs = [60, 150, 240, 330, 420];
    const kinds: readonly PhysicsAudioEventKind[] = PHYSICS_AUDIO_EVENT_KINDS;
    const mats: readonly SurfaceMaterialId[] = SURFACE_MATERIAL_IDS;

    for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
      env.injectImpulse({
        kind: i % 2 === 0 ? 'shockwave' : 'slash_gust', originX: 80 + i * 60, originY: 185,
        radiusPx: 75, strength: 140, directionX: i % 2 === 0 ? 0 : 1, directionY: 0, durationMs: 2000,
      });
    }
    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) {
      pool.spawn({
        kind: i % 5 === 0 ? 'cinder' : 'dust', tag: i % 5 === 0 ? 'basalt_cinder' : 'volcanic_ash',
        x: 60 + (i % 360), y: ARENA_FLOOR_Y - 12, vx: rng.range(-60, 60), vy: rng.range(-80, -20),
        lifetimeMs: 700, restitution: 0.35, bouncesRemaining: 1,
      });
    }

    const warmEnv = new EnvFieldState();
    const warmPool = new DebrisPool();
    const warmCoalescer = new PhysicsAudioCoalescer();
    const warmRng = createPhysicsRng(99, 1);
    for (let w = 0; w < 50; w += 1) {
      warmEnv.stepCoupled(warmPool, 'nethercore_volcanic_mountains', 1000 / 120, false, true);
      warmEnv.sampleAirVelocity('nethercore_volcanic_mountains', 240, 190, airScratch);
      warmEnv.sampleFlameBlowback('nethercore_volcanic_mountains', 150, 170, flameScratch);
      sampleNearestLightRim(120 + (w % 240), 1, lightXs, rimScratch);
      warmCoalescer.submit({
        kind: kinds[w % kinds.length]!, worldX: 80 + (w % 320),
        impactEnergy: 400 + (w % 2500), massRatio: 1.0 + (w % 3), materialId: mats[w % mats.length]!,
      });
      warmCoalescer.flush(1000 / 120, false, audioOut);
      if (w === 0) warmPool.spawnHeavyImpactPlume(240, ARENA_FLOOR_Y, 'nethercore_volcanic_mountains', 3200, warmRng);
    }

    const frames = 1000;
    const t0 = performance.now();
    for (let f = 0; f < frames; f += 1) {
      if (f % 35 === 0) {
        pool.spawnHeavyImpactPlume(240, ARENA_FLOOR_Y, 'nethercore_volcanic_mountains', 3200, rng);
        env.injectImpulse({
          kind: 'landing_thud', originX: 240, originY: ARENA_FLOOR_Y, radiusPx: 85,
          strength: 160, directionX: 0, directionY: 0, durationMs: 500,
        });
      }
      env.stepCoupled(pool, 'nethercore_volcanic_mountains', 1000 / 120, false, true);
      env.sampleAirVelocity('nethercore_volcanic_mountains', 240, 190, airScratch);
      env.sampleFlameBlowback('nethercore_volcanic_mountains', 150, 170, flameScratch);
      sampleNearestLightRim(120 + (f % 240), 1, lightXs, rimScratch);
      coalescer.submit({
        kind: kinds[f % kinds.length]!, worldX: 80 + (f % 320),
        impactEnergy: 400 + (f % 2500), massRatio: 1.0 + (f % 3), materialId: mats[f % mats.length]!,
      });
      coalescer.flush(1000 / 120, false, audioOut);
    }
    const elapsedMs = performance.now() - t0;
    const avgMsPerFrame = elapsedMs / frames;
    console.log(
      `[bench] 1,000 env-field frames (wind+6 impulses+96 debris+rim+audio): total=${elapsedMs.toFixed(4)}ms, perFrame=${avgMsPerFrame.toFixed(6)}ms`,
    );
    expect(Number.isFinite(airScratch.x) && Number.isFinite(rimScratch.frontRimIntensity)).toBe(true);
    expect(avgMsPerFrame).toBeLessThan(1.0);
  });
});
