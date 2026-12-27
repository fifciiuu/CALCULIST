import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH, type BiomeId } from '../../data/biomes.ts';
import type { FacingDirection } from '../render/skeleton_types.ts';
import {
  ENV_IMPULSE_SLOT_COUNT,
  getBiomeSurfaceProfile,
  type EnvImpulseKind,
  type EnvImpulseSlot,
  type SurfaceDebrisTag,
  type SurfaceMaterialId,
} from './physics_types.ts';
import { HITSTOP_CREEP_SCALE, SECONDARY_MICRO_STEP_MS } from './secondary_springs.ts';
import {
  DEBRIS_MAX_LIFETIME_MS,
  DebrisPool,
  resolveDebrisBuffer,
  type AirFieldSampler,
  type CeilingFallDescriptor,
  type DebrisVisualKind,
  type PhysicsRng,
  type Vec2,
} from './env_debris_audio.ts';

export * from './env_debris_audio.ts';

export const WALKING_DUST_MAX_HEIGHT_PX = 8;
export const STAIR_GRIT_MIN_MASS_KG = 70;
export const STAIR_GRIT_HEAVY_MASS_KG = 140;
export const CEILING_FALL_EK_THRESHOLD_J = 350;
export const CEILING_FALL_MIN_DELAY_MS = 60;
export const CEILING_FALL_MAX_DELAY_MS = 110;
export const RIM_LIGHT_OVERHEAD_DEADZONE_PX = 8;
export const RIM_LIGHT_FALLOFF_SIGMA_PX = 110;
export const RIM_LIGHT_SIDE_SOFTNESS_PX = 18;
export const DEFAULT_LIGHT_SNUFF_FLARE_PEAK = 1.65;
export const DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS = 260;

export type EnvWearState = 'complete' | 'disheveled' | 'tattered';
export type EnvLightSnuffPhase = 'idle' | 'snuffed' | 'reigniting';
export type RimDominantSide = 'front' | 'back' | 'overhead';

export interface BiomeWindProfile {
  readonly biomeId: BiomeId; readonly baseVxPxS: number; readonly baseVyPxS: number;
  readonly gustAmpVxPxS: number; readonly gustAmpVyPxS: number;
  readonly primaryFreqHz: number; readonly secondaryFreqHz: number;
  readonly spatialFreqRadPerPx: number; readonly thermalUpdraftPxS: number;
}

const makeWindProfile = (
  biomeId: BiomeId, baseVxPxS: number, baseVyPxS: number, gustAmpVxPxS: number, gustAmpVyPxS: number,
  primaryFreqHz: number, secondaryFreqHz: number, spatialFreqRadPerPx: number, thermalUpdraftPxS: number,
): BiomeWindProfile => ({
  biomeId, baseVxPxS, baseVyPxS, gustAmpVxPxS, gustAmpVyPxS,
  primaryFreqHz, secondaryFreqHz, spatialFreqRadPerPx, thermalUpdraftPxS,
});

export const BIOME_WIND_PROFILES: Readonly<Record<BiomeId, BiomeWindProfile>> = {
  overworld_prison_cells: makeWindProfile('overworld_prison_cells', 12, -1, 8, 2, 0.24, 0.57, 0.014, 0),
  overworld_castle_keep: makeWindProfile('overworld_castle_keep', 22, -2, 14, 3, 0.34, 0.79, 0.017, 0),
  overworld_inquisition_sanctum: makeWindProfile('overworld_inquisition_sanctum', 16, -3, 10, 3, 0.2, 0.49, 0.012, 0),
  overworld_spruce_forest: makeWindProfile('overworld_spruce_forest', -48, 4, 28, 6, 0.52, 1.13, 0.022, 0),
  nethercore_high_spire: makeWindProfile('nethercore_high_spire', -56, -6, 32, 8, 0.62, 1.31, 0.025, 4),
  nethercore_mid_tower: makeWindProfile('nethercore_mid_tower', 28, -14, 16, 6, 0.41, 0.89, 0.018, 12),
  nethercore_tower_base: makeWindProfile('nethercore_tower_base', 6, -2, 5, 1.5, 0.16, 0.39, 0.01, 0),
  nethercore_volcanic_mountains: makeWindProfile('nethercore_volcanic_mountains', -36, -44, 24, 14, 0.48, 1.07, 0.02, 52),
};

export interface EnvFieldImpulseSlot extends EnvImpulseSlot {
  directionY: number; spawnSeq: number;
}

export interface EnvImpulseInput {
  readonly kind: EnvImpulseKind; readonly originX: number; readonly originY: number;
  readonly radiusPx: number; readonly strength: number;
  readonly directionX?: number | undefined; readonly directionY?: number | undefined;
  readonly durationMs: number;
}

export interface FlameBlowbackSample {
  leanX: number; stretchY: number; flickerSpeed: number; intensity: number;
}

export interface EnvLightSnuffState {
  phase: EnvLightSnuffPhase; intensity: number; elapsedMs: number;
  snuffDurationMs: number; flareDurationMs: number; flarePeak: number;
}

export interface NearestLightRimSample {
  frontRimIntensity: number; backRimIntensity: number; nearestDx: number;
  dominantSide: RimDominantSide; proximity: number;
}

export interface WalkingDustParams {
  stepEnergy: number; effectiveStepEnergy: number; wearBoost: number; puffHeightPx: number;
  puffCount: number; driftSpeedPxS: number; lifetimeMs: number; surfaceId: SurfaceMaterialId;
}

const TWO_PI = Math.PI * 2;
const STEP_EPSILON_MS = 1e-6;
const MAX_DT_PER_CALL_MS = 1000;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);

export function windField(biomeId: BiomeId, x: number, elapsedMs: number, out?: Vec2): Vec2 {
  const p = BIOME_WIND_PROFILES[biomeId];
  const sx = sanitizeFinite(x, 0);
  const tSec = Math.max(0, sanitizeFinite(elapsedMs, 0)) * 0.001;
  const phase1 = TWO_PI * p.primaryFreqHz * tSec + sx * p.spatialFreqRadPerPx;
  const phase2 = TWO_PI * p.secondaryFreqHz * tSec - sx * p.spatialFreqRadPerPx * 0.65;
  const target = out ?? { x: 0, y: 0 };
  target.x = p.baseVxPxS + (0.68 * Math.sin(phase1) + 0.32 * Math.cos(phase2)) * p.gustAmpVxPxS;
  target.y = p.baseVyPxS - p.thermalUpdraftPxS * 0.35 + (0.62 * Math.cos(phase1 * 0.85) + 0.38 * Math.sin(phase2 * 1.15)) * p.gustAmpVyPxS;
  return target;
}

export function createFlameBlowbackSample(): FlameBlowbackSample {
  return { leanX: 0, stretchY: 1, flickerSpeed: 1, intensity: 1 };
}

export function createNearestLightRimSample(): NearestLightRimSample {
  return { frontRimIntensity: 0, backRimIntensity: 0, nearestDx: 0, dominantSide: 'overhead', proximity: 0 };
}

export function sampleNearestLightRim(
  fighterX: number, facing: FacingDirection, lightXs: ArrayLike<number>, out?: NearestLightRimSample,
): NearestLightRimSample {
  const result = out ?? createNearestLightRimSample();
  const fx = sanitizeFinite(fighterX, LOGICAL_ARENA_WIDTH * 0.5);
  const faceSign = facing < 0 ? -1 : 1;

  let bestAbsDx = Number.POSITIVE_INFINITY;
  let bestDx = 0;
  let found = false;

  for (let i = 0; i < lightXs.length; i += 1) {
    const lx = lightXs[i];
    if (lx === undefined || !Number.isFinite(lx)) continue;
    const dx = lx - fx;
    const absDx = Math.abs(dx);
    if (absDx < bestAbsDx) { bestAbsDx = absDx; bestDx = dx; found = true; }
  }

  if (!found) {
    result.frontRimIntensity = 0; result.backRimIntensity = 0; result.nearestDx = 0;
    result.dominantSide = 'overhead'; result.proximity = 0;
    return result;
  }

  const proximity = Math.exp(-(bestAbsDx * bestAbsDx) / (2 * RIM_LIGHT_FALLOFF_SIGMA_PX * RIM_LIGHT_FALLOFF_SIGMA_PX));
  const signedFrontDx = bestDx * faceSign;
  const frontShare = 0.5 + 0.5 * (signedFrontDx / (Math.abs(signedFrontDx) + RIM_LIGHT_SIDE_SOFTNESS_PX));
  result.nearestDx = bestDx;
  result.proximity = proximity;
  result.frontRimIntensity = proximity * frontShare;
  result.backRimIntensity = proximity * (1 - frontShare);
  result.dominantSide = bestAbsDx <= RIM_LIGHT_OVERHEAD_DEADZONE_PX ? 'overhead' : signedFrontDx > 0 ? 'front' : 'back';
  return result;
}

export function computeWalkingDustParams(
  totalMassKg: number, strideSpeedPxS: number, biomeId: BiomeId, wearState: EnvWearState = 'complete', out?: WalkingDustParams,
): WalkingDustParams {
  const surface = getBiomeSurfaceProfile(biomeId);
  const wearBoost = wearState === 'tattered' ? 1.3 : wearState === 'disheveled' ? 1.1 : 1.0;
  const stepEnergy = Math.max(0, sanitizeFinite(totalMassKg, 0)) * Math.abs(sanitizeFinite(strideSpeedPxS, 0)) * surface.dustGain;
  const effectiveStepEnergy = stepEnergy * wearBoost;

  const result: WalkingDustParams = out ?? {
    stepEnergy: 0, effectiveStepEnergy: 0, wearBoost: 1, puffHeightPx: 0,
    puffCount: 0, driftSpeedPxS: 0, lifetimeMs: 0, surfaceId: surface.id,
  };
  result.stepEnergy = stepEnergy; result.effectiveStepEnergy = effectiveStepEnergy;
  result.wearBoost = wearBoost; result.surfaceId = surface.id;

  if (effectiveStepEnergy <= 1e-3) {
    result.puffHeightPx = 0; result.puffCount = 0; result.driftSpeedPxS = 0; result.lifetimeMs = 0;
    return result;
  }

  const norm = clamp01(effectiveStepEnergy / 12000);
  result.puffHeightPx = clamp(2 + norm * (WALKING_DUST_MAX_HEIGHT_PX - 2), 0, WALKING_DUST_MAX_HEIGHT_PX);
  result.puffCount = clamp(1 + Math.floor(norm * 3), 1, 4);
  result.driftSpeedPxS = 14 + norm * 32;
  result.lifetimeMs = clamp(190 + norm * 210, 180, 420);
  return result;
}

export function shouldEmitStairTreadGrit(stepIndex: number, totalMassKg: number): boolean {
  if (!Number.isFinite(stepIndex) || !Number.isFinite(totalMassKg)) return false;
  const idx = Math.floor(stepIndex);
  if (idx <= 0 || totalMassKg < STAIR_GRIT_MIN_MASS_KG) return false;
  return idx % (totalMassKg >= STAIR_GRIT_HEAVY_MASS_KG ? 2 : 3) === 0;
}

export function computeCeilingFallSchedule(landingEk: number, biomeId: BiomeId, rng: PhysicsRng): CeilingFallDescriptor[] {
  const safeEk = sanitizeFinite(landingEk, 0);
  if (safeEk <= CEILING_FALL_EK_THRESHOLD_J) return [];

  const surface = getBiomeSurfaceProfile(biomeId);
  const intensity = clamp01((safeEk - CEILING_FALL_EK_THRESHOLD_J) / 4150);
  const isForest = surface.id === 'forest_loam';
  const isVolcanic = surface.id === 'volcanic_basalt';
  const count = isForest
    ? clamp(2 + Math.floor(intensity * 2 + rng.next()), 2, 4)
    : clamp(4 + Math.floor(intensity * 4 + rng.next()), 4, 8);

  const descriptors: CeilingFallDescriptor[] = [];
  for (let i = 0; i < count; i += 1) {
    let kind: DebrisVisualKind = 'dust';
    let tag: SurfaceDebrisTag = surface.debrisTags[1] ?? surface.debrisTags[0] ?? 'mortar_dust';
    if (isForest) { kind = 'needle'; tag = 'pine_needle'; }
    else if (isVolcanic) {
      const isHotCinder = i % 3 === 0;
      kind = isHotCinder ? 'cinder' : 'dust';
      tag = isHotCinder ? 'basalt_cinder' : 'volcanic_ash';
    } else if (i % 2 === 0) {
      kind = 'chip'; tag = surface.debrisTags[0] ?? 'stone_chip';
    }
    descriptors.push({
      delayMs: rng.range(CEILING_FALL_MIN_DELAY_MS, CEILING_FALL_MAX_DELAY_MS),
      x: rng.range(24, LOGICAL_ARENA_WIDTH - 24), y: rng.range(4, 18),
      vx: rng.range(-18, 18), vy: rng.range(18, isForest ? 42 : 68),
      kind, tag, buffer: resolveDebrisBuffer(kind),
      lifetimeMs: clamp(rng.range(420, 680), 40, DEBRIS_MAX_LIFETIME_MS),
      sizePx: kind === 'chip' ? 2 : 1.5,
    });
  }
  return descriptors;
}

export class EnvFieldState implements AirFieldSampler {
  private readonly slots: readonly EnvFieldImpulseSlot[];
  private readonly scratchAir: Vec2 = { x: 0, y: 0 };
  private elapsedMs = 0;
  private microAccumulatorMs = 0;
  private microStepCount = 0;
  private nextSpawnSeq = 1;
  private ambientEnabled = true;

  private snuffPhase: EnvLightSnuffPhase = 'idle';
  private snuffElapsedMs = 0;
  private snuffDurationMs = 0;
  private snuffFlareDurationMs = DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS;
  private snuffFlarePeak = DEFAULT_LIGHT_SNUFF_FLARE_PEAK;
  private snuffIntensity = 1;

  constructor() {
    this.slots = Array.from({ length: ENV_IMPULSE_SLOT_COUNT }, () => ({
      active: false, kind: 'shockwave' as EnvImpulseKind, originX: 0, originY: ARENA_FLOOR_Y,
      radiusPx: 48, strength: 0, directionX: 0, directionY: 0, ageMs: 0, durationMs: 200, spawnSeq: 0,
    }));
  }

  injectImpulse(input: EnvImpulseInput): number {
    let slotIdx = -1;
    for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
      if (this.slots[i]?.active === false) { slotIdx = i; break; }
    }
    if (slotIdx < 0) {
      let weakestScore = Number.POSITIVE_INFINITY;
      let oldestSeq = Number.POSITIVE_INFINITY;
      slotIdx = 0;
      for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
        const s = this.slots[i];
        if (!s) continue;
        const score = Math.abs(s.strength) * clamp01(1 - s.ageMs / Math.max(1, s.durationMs));
        if (score < weakestScore - 1e-6 || (Math.abs(score - weakestScore) <= 1e-6 && s.spawnSeq < oldestSeq)) {
          weakestScore = score; oldestSeq = s.spawnSeq; slotIdx = i;
        }
      }
    }
    const slot = this.slots[slotIdx];
    if (!slot) return 0;
    slot.active = true; slot.kind = input.kind;
    slot.originX = sanitizeFinite(input.originX, LOGICAL_ARENA_WIDTH * 0.5);
    slot.originY = sanitizeFinite(input.originY, ARENA_FLOOR_Y);
    slot.radiusPx = clamp(sanitizePositive(input.radiusPx, 48), 4, 480);
    slot.strength = clamp(sanitizeFinite(input.strength, 0), -1200, 1200);
    slot.directionX = sanitizeFinite(input.directionX ?? 0, 0);
    slot.directionY = sanitizeFinite(input.directionY ?? 0, 0);
    slot.ageMs = 0;
    slot.durationMs = clamp(sanitizePositive(input.durationMs, 240), 16, 4000);
    slot.spawnSeq = this.nextSpawnSeq;
    this.nextSpawnSeq += 1;
    return slotIdx;
  }

  triggerLightSnuff(
    durationMs: number, flarePeak = DEFAULT_LIGHT_SNUFF_FLARE_PEAK, flareDurationMs = DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS,
  ): void {
    this.snuffPhase = 'snuffed'; this.snuffElapsedMs = 0;
    this.snuffDurationMs = clamp(sanitizePositive(durationMs, 240), 20, 3000);
    this.snuffFlarePeak = clamp(sanitizePositive(flarePeak, DEFAULT_LIGHT_SNUFF_FLARE_PEAK), 1.05, 2.5);
    this.snuffFlareDurationMs = clamp(sanitizePositive(flareDurationMs, DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS), 40, 1200);
    this.snuffIntensity = 0;
  }

  step(dtMs: number, inHitstop = false, ambientPhysics = true): void {
    this.stepCoupled(undefined, undefined, dtMs, inHitstop, ambientPhysics);
  }

  stepCoupled(
    debrisPool: DebrisPool | undefined, biomeId: BiomeId | undefined, dtMs: number, inHitstop = false, ambientPhysics = true,
  ): void {
    this.ambientEnabled = ambientPhysics;
    const rawDt = clamp(sanitizeFinite(dtMs, 0), 0, MAX_DT_PER_CALL_MS);
    if (rawDt <= 0) return;

    this.microAccumulatorMs += rawDt * (inHitstop ? HITSTOP_CREEP_SCALE : 1);
    while (this.microAccumulatorMs + STEP_EPSILON_MS >= SECONDARY_MICRO_STEP_MS) {
      this.microAccumulatorMs -= SECONDARY_MICRO_STEP_MS;
      if (this.microAccumulatorMs < 0) this.microAccumulatorMs = 0;
      this.microStepCount += 1;
      this.stepLightSnuffMicro(SECONDARY_MICRO_STEP_MS);
      if (!ambientPhysics) continue;

      this.elapsedMs += SECONDARY_MICRO_STEP_MS;
      for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
        const s = this.slots[i];
        if (!s || !s.active) continue;
        s.ageMs += SECONDARY_MICRO_STEP_MS;
        if (s.ageMs >= s.durationMs) { s.active = false; s.ageMs = s.durationMs; }
      }
      if (debrisPool !== undefined && biomeId !== undefined) debrisPool.stepMicroTick(biomeId, this);
    }
  }

  private stepLightSnuffMicro(stepMs: number): void {
    if (this.snuffPhase === 'idle') { this.snuffIntensity = 1; return; }
    this.snuffElapsedMs += stepMs;
    if (this.snuffPhase === 'snuffed') {
      if (this.snuffElapsedMs < this.snuffDurationMs) { this.snuffIntensity = 0; return; }
      this.snuffPhase = 'reigniting';
      this.snuffElapsedMs -= this.snuffDurationMs;
    }
    if (this.snuffPhase === 'reigniting') {
      const u = clamp01(this.snuffElapsedMs / Math.max(1, this.snuffFlareDurationMs));
      const decay = (1 - u) * (1 - u);
      this.snuffIntensity = 1 + (this.snuffFlarePeak - 1) * decay;
      if (u >= 1) { this.snuffPhase = 'idle'; this.snuffIntensity = 1; this.snuffElapsedMs = 0; }
    }
  }

  sampleAirVelocity(biomeId: BiomeId, x: number, y: number, out: Vec2): Vec2 {
    if (!this.ambientEnabled) { out.x = 0; out.y = 0; return out; }
    const sx = sanitizeFinite(x, 0);
    const sy = sanitizeFinite(y, ARENA_FLOOR_Y);
    windField(biomeId, sx, this.elapsedMs, out);

    // Exact V_air(x,y,t) = W_biome(x,t) + sum_i I_i * (1 - age/tau) * exp(-||p - p_i||^2 / (2 R_i^2))
    for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
      const s = this.slots[i];
      if (!s || !s.active) continue;
      const temporal = 1 - s.ageMs / Math.max(1, s.durationMs);
      if (temporal <= 0) continue;
      const dx = sx - s.originX;
      const dy = sy - s.originY;
      const distSq = dx * dx + dy * dy;
      const gain = s.strength * temporal * Math.exp(-distSq / (2 * s.radiusPx * s.radiusPx));
      let ix = s.directionX;
      let iy = s.directionY;
      if (ix === 0 && iy === 0 && distSq > 1e-8) {
        const invDist = 1 / Math.sqrt(distSq);
        const radialSign = s.kind === 'vacuum_pull' ? -1 : 1;
        ix = dx * invDist * radialSign; iy = dy * invDist * radialSign;
      }
      out.x += ix * gain; out.y += iy * gain;
    }
    return out;
  }

  sampleFlameBlowback(biomeId: BiomeId, x: number, y: number, out?: FlameBlowbackSample): FlameBlowbackSample {
    const result = out ?? createFlameBlowbackSample();
    this.sampleAirVelocity(biomeId, x, y, this.scratchAir);
    const speed = Math.hypot(this.scratchAir.x, this.scratchAir.y);
    result.leanX = clamp(this.scratchAir.x * 0.09, -12, 12);
    result.stretchY = clamp(1 - this.scratchAir.y * 0.008 + speed * 0.0025, 0.45, 1.85);
    result.flickerSpeed = clamp(1 + speed * 0.012, 1, 3.2);
    result.intensity = this.snuffIntensity;
    return result;
  }

  getLightSnuffState(out?: EnvLightSnuffState): EnvLightSnuffState {
    const target: EnvLightSnuffState = out ?? {
      phase: 'idle', intensity: 1, elapsedMs: 0, snuffDurationMs: 0,
      flareDurationMs: DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS, flarePeak: DEFAULT_LIGHT_SNUFF_FLARE_PEAK,
    };
    target.phase = this.snuffPhase; target.intensity = this.snuffIntensity; target.elapsedMs = this.snuffElapsedMs;
    target.snuffDurationMs = this.snuffDurationMs; target.flareDurationMs = this.snuffFlareDurationMs; target.flarePeak = this.snuffFlarePeak;
    return target;
  }

  getActiveImpulseCount(): number {
    let count = 0;
    for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) if (this.slots[i]?.active === true) count += 1;
    return count;
  }

  getImpulseSlots(): readonly EnvFieldImpulseSlot[] { return this.slots; }
  getElapsedMs(): number { return this.elapsedMs; }
  getMicroStepCount(): number { return this.microStepCount; }

  reset(): void {
    this.elapsedMs = 0; this.microAccumulatorMs = 0; this.microStepCount = 0;
    this.nextSpawnSeq = 1; this.ambientEnabled = true;
    this.snuffPhase = 'idle'; this.snuffElapsedMs = 0; this.snuffDurationMs = 0;
    this.snuffFlareDurationMs = DEFAULT_LIGHT_SNUFF_FLARE_DURATION_MS;
    this.snuffFlarePeak = DEFAULT_LIGHT_SNUFF_FLARE_PEAK; this.snuffIntensity = 1;
    for (let i = 0; i < ENV_IMPULSE_SLOT_COUNT; i += 1) {
      const s = this.slots[i];
      if (!s) continue;
      s.active = false; s.ageMs = 0; s.strength = 0; s.directionX = 0; s.directionY = 0; s.spawnSeq = 0;
    }
  }
}
