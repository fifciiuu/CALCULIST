import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SkeletonArchetypeId } from '../render/skeleton_types.ts';
import {
  APEX_STALL_GRAVITY_SCALE,
  APEX_STALL_VELOCITY_PX_S,
  ARMOR_MASS_MODIFIERS_KG,
  BIOME_SURFACE_PROFILES,
  DESCENT_GRAVITY_MULT,
  DESCENT_MASS_EXPONENT,
  FORCE_TIER_BETA,
  HEROIC_GRAVITY_PX_S2,
  HOVER_GRAVITY_SCALE_MAX,
  HOVER_GRAVITY_SCALE_MIN,
  LAUNCH_MASS_EXPONENT,
  PIXELS_PER_METER,
  PULL_TREMOR_MAX_AMP_PX,
  PULL_TREMOR_MAX_MS,
  PULL_TREMOR_MIN_AMP_PX,
  PULL_TREMOR_MIN_MS,
  PUSH_MASS_EXPONENT,
  REFERENCE_MASS_KG,
  RUNWAY_EDGE_MARGIN_PX,
  SKELETON_ANATOMY_PROFILES,
  SKID_DIG_IN_FRACTION,
  SKID_DIG_IN_MU_MULT,
  SKIP_BOUNCE_MAX_HEIGHT_PX,
  SKIP_BOUNCE_MIN_HEIGHT_PX,
  SKIP_BOUNCE_RESTITUTION,
  WEAPON_PHYSICS_PROFILES,
  type ArmorWeightTier,
  type ForceTier,
  type SurfaceMaterialId,
} from './physics_types.ts';

export type AirbornePhase = 'ascent' | 'apex' | 'descent' | 'landed';
export type SkidPhase = 'skip' | 'slide' | 'dig_in' | 'settled';
export type PullPhase = 'tremor' | 'slide' | 'settled';

export interface LandingFeedback {
  readonly cameraThudPx: 0 | 1 | 2 | 3;
  readonly dustIntensity: number;
}

export interface AirborneInput {
  readonly totalMassKg: number;
  readonly liftImpulsePxS: number;
  readonly tier: ForceTier;
  readonly hoverGravityScale?: number | undefined;
  readonly hoverDurationMs?: number | undefined;
}

export interface AirborneParams {
  readonly totalMassKg: number;
  readonly vy0: number;
  readonly gAscent: number;
  readonly gApexUp: number;
  readonly gApexDown: number;
  readonly gDescent: number;
  readonly tAscentEndSec: number;
  readonly yAtAscentEnd: number;
  readonly vAtAscentEnd: number;
  readonly tPeakSec: number;
  readonly yAtPeak: number;
  readonly tApexEndSec: number;
  readonly yAtApexEnd: number;
  readonly vAtApexEnd: number;
  readonly tLandSec: number;
  readonly totalDurationMs: number;
  readonly peakHeightPx: number;
  readonly impactVelocityPxS: number;
  readonly landingEk: number;
}

export interface AirborneSample {
  offsetY: number;
  vy: number;
  phase: AirbornePhase;
  bodyPitchRad: number;
  impactVelocityPxS: number;
  landingEk: number;
  totalDurationMs: number;
}

export interface CoulombSkidInput {
  readonly archetype: SkeletonArchetypeId;
  readonly totalMassKg: number;
  readonly pushImpulsePxS: number;
  readonly tier: ForceTier;
  readonly surfaceId: SurfaceMaterialId;
  readonly startX: number;
  readonly boundX: number;
  readonly direction: 1 | -1;
  readonly bodyHalfWidthPx?: number | undefined;
}

export interface CoulombSkidParams {
  readonly direction: 1 | -1;
  readonly availableRunwayPx: number;
  readonly muKinetic: number;
  readonly muEffective: number;
  readonly decelStage1PxS2: number;
  readonly decelStage2PxS2: number;
  readonly vxRawPxS: number;
  readonly vx0PxS: number;
  readonly vSplitPxS: number;
  readonly distStage1Px: number;
  readonly totalDistancePx: number;
  readonly tDigInSec: number;
  readonly tDigInMs: number;
  readonly totalDurationSec: number;
  readonly totalDurationMs: number;
  readonly skipRestitution: number;
  readonly skipHeightPx: number;
  readonly skipDurationSec: number;
  readonly skipDurationMs: number;
}

export interface CoulombSkidSample {
  offsetX: number;
  offsetY: number;
  vx: number;
  vy: number;
  phase: SkidPhase;
  bootDigInActive: boolean;
  decelerationPxS2: number;
  totalDurationMs: number;
}

export interface PullBreakawayInput {
  readonly archetype: SkeletonArchetypeId;
  readonly totalMassKg: number;
  readonly pullImpulsePxS: number;
  readonly tier: ForceTier;
  readonly surfaceId: SurfaceMaterialId;
  readonly startX: number;
  readonly pullerBoundX: number;
  readonly direction: 1 | -1;
  readonly bodyHalfWidthPx?: number | undefined;
  readonly tremorDurationMs?: number | undefined;
}

export interface PullBreakawayParams {
  readonly direction: 1 | -1;
  readonly availableRunwayPx: number;
  readonly muStatic: number;
  readonly muKinetic: number;
  readonly tremorDurationMs: number;
  readonly tremorAmplitudePx: number;
  readonly vx0PxS: number;
  readonly decelPxS2: number;
  readonly slideDurationSec: number;
  readonly slideDurationMs: number;
  readonly totalDistancePx: number;
  readonly totalDurationMs: number;
}

export interface PullBreakawaySample {
  offsetX: number;
  vx: number;
  phase: PullPhase;
  staticFrictionBroken: boolean;
  totalDurationMs: number;
}

const MAX_BODY_PITCH_RAD = 0.45;
const BODY_PITCH_VEL_SCALE = 480;
const LANDING_EK_FULL_DUST_J = 6000;
const LANDING_EK_THUD_1_J = 350;
const LANDING_EK_THUD_2_J = 1800;
const LANDING_EK_THUD_3_J = 4500;
const MOTION_VELOCITY_EPSILON = 1e-6;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizeNonNegative = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);

export function computeTotalMassKg(
  archetype: SkeletonArchetypeId,
  armorTier: ArmorWeightTier,
  weaponId?: WeaponId,
): number {
  const base = SKELETON_ANATOMY_PROFILES[archetype].baseMassKg;
  const armor = ARMOR_MASS_MODIFIERS_KG[armorTier];
  const weapon = weaponId !== undefined ? WEAPON_PHYSICS_PROFILES[weaponId].massKg : 0;
  return base + armor + weapon;
}

export function computeLaunchVelocityY(liftImpulse: number, totalMassKg: number, tier: ForceTier): number {
  const safeImpulse = sanitizeNonNegative(liftImpulse);
  if (safeImpulse === 0) return 0;
  const safeMass = sanitizePositive(totalMassKg, REFERENCE_MASS_KG);
  return -(safeImpulse * FORCE_TIER_BETA[tier]) / Math.pow(safeMass / REFERENCE_MASS_KG, LAUNCH_MASS_EXPONENT);
}

export function computePushVelocityX(pushImpulse: number, totalMassKg: number, tier: ForceTier): number {
  const safeImpulse = sanitizeNonNegative(pushImpulse);
  if (safeImpulse === 0) return 0;
  const safeMass = sanitizePositive(totalMassKg, REFERENCE_MASS_KG);
  return (safeImpulse * FORCE_TIER_BETA[tier]) / Math.pow(safeMass / REFERENCE_MASS_KG, PUSH_MASS_EXPONENT);
}

export function computeDescentGravity(totalMassKg: number): number {
  const safeMass = sanitizePositive(totalMassKg, REFERENCE_MASS_KG);
  return DESCENT_GRAVITY_MULT * HEROIC_GRAVITY_PX_S2 * Math.pow(safeMass / REFERENCE_MASS_KG, DESCENT_MASS_EXPONENT);
}

export function computeLandingKineticEnergy(totalMassKg: number, impactVelocityPxS: number): number {
  const safeMass = sanitizePositive(totalMassKg, REFERENCE_MASS_KG);
  const speedMetersPerSec = (Number.isFinite(impactVelocityPxS) ? Math.abs(impactVelocityPxS) : 0) / PIXELS_PER_METER;
  return 0.5 * safeMass * speedMetersPerSec * speedMetersPerSec;
}

export function computeLandingFeedback(landingEk: number): LandingFeedback {
  const safeEk = sanitizeNonNegative(landingEk);
  const cameraThudPx: 0 | 1 | 2 | 3 =
    safeEk >= LANDING_EK_THUD_3_J ? 3 : safeEk >= LANDING_EK_THUD_2_J ? 2 : safeEk >= LANDING_EK_THUD_1_J ? 1 : 0;
  return { cameraThudPx, dustIntensity: clamp01(safeEk / LANDING_EK_FULL_DUST_J) };
}

export function computeAvailableRunwayPx(
  startX: number,
  boundX: number,
  bodyHalfWidthPx: number,
  direction?: 1 | -1,
): number {
  const sx = sanitizeFinite(startX, 0);
  const bx = sanitizeFinite(boundX, sx);
  const halfW = sanitizeNonNegative(bodyHalfWidthPx);
  const span = direction !== undefined ? (bx - sx) * direction : Math.abs(bx - sx);
  return Math.max(0, span - halfW - RUNWAY_EDGE_MARGIN_PX);
}

// Effective mu so D = vx0^2 / (2 * muEff * g0) matches 0..75% muK and 75..100% 1.6*muK duration split exactly
export function computeEffectiveSkidMu(muKinetic: number): number {
  const safeMu = sanitizePositive(muKinetic, 0.8);
  const f = SKID_DIG_IN_FRACTION;
  const r = 1 - f;
  const k = SKID_DIG_IN_MU_MULT;
  const avgScale = f + r * k;
  return (safeMu * avgScale * avgScale) / (f * (avgScale + r * k) + r * r * k);
}

function solveFloorImpactSec(y0: number, v0: number, g: number): number {
  if (y0 >= 0) return 0;
  return Math.max(0, (-v0 + Math.sqrt(Math.max(0, v0 * v0 - 2 * g * y0))) / g);
}

export function solveAirborneParams(input: AirborneInput): AirborneParams {
  const safeMass = sanitizePositive(input.totalMassKg, REFERENCE_MASS_KG);
  const vy0 = computeLaunchVelocityY(input.liftImpulsePxS, safeMass, input.tier);
  const gAscent = HEROIC_GRAVITY_PX_S2;
  const gDescent = computeDescentGravity(safeMass);
  const rawHoverScale = input.hoverGravityScale;
  const hasHoverScale = rawHoverScale !== undefined && Number.isFinite(rawHoverScale);
  const clampedHoverScale = hasHoverScale
    ? clamp(rawHoverScale, HOVER_GRAVITY_SCALE_MIN, HOVER_GRAVITY_SCALE_MAX)
    : APEX_STALL_GRAVITY_SCALE;
  const rawHoverDur = input.hoverDurationMs;
  const hasTimedHover = hasHoverScale && rawHoverDur !== undefined && Number.isFinite(rawHoverDur) && rawHoverDur > 0;
  const gApexUp = (hasHoverScale && !hasTimedHover ? clampedHoverScale : APEX_STALL_GRAVITY_SCALE) * gAscent;
  const gApexDown = (hasHoverScale ? clampedHoverScale : APEX_STALL_GRAVITY_SCALE) * gAscent;

  if (vy0 >= -MOTION_VELOCITY_EPSILON) {
    return {
      totalMassKg: safeMass, vy0: 0, gAscent, gApexUp, gApexDown, gDescent,
      tAscentEndSec: 0, yAtAscentEnd: 0, vAtAscentEnd: 0, tPeakSec: 0, yAtPeak: 0,
      tApexEndSec: 0, yAtApexEnd: 0, vAtApexEnd: 0, tLandSec: 0, totalDurationMs: 0,
      peakHeightPx: 0, impactVelocityPxS: 0, landingEk: 0,
    };
  }

  let tAscentEndSec = 0;
  let yAtAscentEnd = 0;
  let vAtAscentEnd = vy0;
  if (vy0 < -APEX_STALL_VELOCITY_PX_S) {
    tAscentEndSec = (-APEX_STALL_VELOCITY_PX_S - vy0) / gAscent;
    yAtAscentEnd = vy0 * tAscentEndSec + 0.5 * gAscent * tAscentEndSec * tAscentEndSec;
    vAtAscentEnd = -APEX_STALL_VELOCITY_PX_S;
  }

  const dtApexUpSec = -vAtAscentEnd / gApexUp;
  const tPeakSec = tAscentEndSec + dtApexUpSec;
  const yAtPeak = yAtAscentEnd + vAtAscentEnd * dtApexUpSec + 0.5 * gApexUp * dtApexUpSec * dtApexUpSec;
  const targetApexDownSec = hasTimedHover ? rawHoverDur / 1000 : APEX_STALL_VELOCITY_PX_S / gApexDown;
  const dtApexDownSec = Math.min(targetApexDownSec, solveFloorImpactSec(yAtPeak, 0, gApexDown));
  const tApexEndSec = tPeakSec + dtApexDownSec;
  const yAtApexEnd = Math.min(0, yAtPeak + 0.5 * gApexDown * dtApexDownSec * dtApexDownSec);
  const vAtApexEnd = gApexDown * dtApexDownSec;

  let tLandSec = tApexEndSec;
  let impactVelocityPxS = vAtApexEnd;
  if (yAtApexEnd < -1e-9) {
    const dtDescentSec = solveFloorImpactSec(yAtApexEnd, vAtApexEnd, gDescent);
    tLandSec = tApexEndSec + dtDescentSec;
    impactVelocityPxS = vAtApexEnd + gDescent * dtDescentSec;
  }

  return {
    totalMassKg: safeMass, vy0, gAscent, gApexUp, gApexDown, gDescent,
    tAscentEndSec, yAtAscentEnd, vAtAscentEnd, tPeakSec, yAtPeak,
    tApexEndSec, yAtApexEnd, vAtApexEnd, tLandSec,
    totalDurationMs: tLandSec * 1000,
    peakHeightPx: Math.max(0, -yAtPeak),
    impactVelocityPxS,
    landingEk: computeLandingKineticEnergy(safeMass, impactVelocityPxS),
  };
}

export function sampleAirborneTrajectory(
  params: AirborneParams,
  elapsedMs: number,
  out?: AirborneSample,
): AirborneSample {
  const sample: AirborneSample = out ?? {
    offsetY: 0, vy: 0, phase: 'landed', bodyPitchRad: 0,
    impactVelocityPxS: 0, landingEk: 0, totalDurationMs: 0,
  };
  sample.impactVelocityPxS = params.impactVelocityPxS;
  sample.landingEk = params.landingEk;
  sample.totalDurationMs = params.totalDurationMs;

  const safeMs = sanitizeNonNegative(elapsedMs);
  if (params.totalDurationMs <= 0 || safeMs >= params.totalDurationMs) {
    sample.offsetY = 0;
    sample.vy = 0;
    sample.phase = 'landed';
    sample.bodyPitchRad = 0;
    return sample;
  }

  const tSec = safeMs / 1000;
  let y = 0;
  let vy = 0;
  let phase: AirbornePhase = 'descent';

  if (tSec < params.tAscentEndSec) {
    y = params.vy0 * tSec + 0.5 * params.gAscent * tSec * tSec;
    vy = params.vy0 + params.gAscent * tSec;
    phase = 'ascent';
  } else if (tSec < params.tPeakSec) {
    const dt = tSec - params.tAscentEndSec;
    y = params.yAtAscentEnd + params.vAtAscentEnd * dt + 0.5 * params.gApexUp * dt * dt;
    vy = params.vAtAscentEnd + params.gApexUp * dt;
    phase = 'apex';
  } else if (tSec < params.tApexEndSec) {
    const dt = tSec - params.tPeakSec;
    y = params.yAtPeak + 0.5 * params.gApexDown * dt * dt;
    vy = params.gApexDown * dt;
    phase = 'apex';
  } else {
    const dt = tSec - params.tApexEndSec;
    y = params.yAtApexEnd + params.vAtApexEnd * dt + 0.5 * params.gDescent * dt * dt;
    vy = params.vAtApexEnd + params.gDescent * dt;
    phase = 'descent';
  }

  sample.offsetY = y > 0 ? 0 : y;
  sample.vy = vy;
  sample.phase = phase;
  sample.bodyPitchRad = clamp(vy / BODY_PITCH_VEL_SCALE, -MAX_BODY_PITCH_RAD, MAX_BODY_PITCH_RAD);
  return sample;
}

export function solveCoulombSkidParams(input: CoulombSkidInput): CoulombSkidParams {
  const anatomy = SKELETON_ANATOMY_PROFILES[input.archetype];
  const surface = BIOME_SURFACE_PROFILES[input.surfaceId];
  const bodyHalfW = input.bodyHalfWidthPx !== undefined ? sanitizeNonNegative(input.bodyHalfWidthPx) : anatomy.bodyHalfWidthPx;
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, input.boundX, bodyHalfW, input.direction);
  const muKinetic = surface.muKinetic;
  const muEffective = computeEffectiveSkidMu(muKinetic);
  const decelStage1PxS2 = muKinetic * HEROIC_GRAVITY_PX_S2;
  const decelStage2PxS2 = SKID_DIG_IN_MU_MULT * decelStage1PxS2;
  const vxRawPxS = computePushVelocityX(input.pushImpulsePxS, input.totalMassKg, input.tier);
  const vx0PxS = Math.min(vxRawPxS, Math.sqrt(2 * muEffective * HEROIC_GRAVITY_PX_S2 * availableRunwayPx));

  if (vx0PxS <= MOTION_VELOCITY_EPSILON || availableRunwayPx <= 0) {
    return {
      direction: input.direction, availableRunwayPx, muKinetic, muEffective,
      decelStage1PxS2, decelStage2PxS2, vxRawPxS, vx0PxS: 0, vSplitPxS: 0,
      distStage1Px: 0, totalDistancePx: 0, tDigInSec: 0, tDigInMs: 0,
      totalDurationSec: 0, totalDurationMs: 0,
      skipRestitution: 0, skipHeightPx: 0, skipDurationSec: 0, skipDurationMs: 0,
    };
  }

  const avgScale = SKID_DIG_IN_FRACTION + (1 - SKID_DIG_IN_FRACTION) * SKID_DIG_IN_MU_MULT;
  const totalDurationSec = vx0PxS / (avgScale * decelStage1PxS2);
  const totalDurationMs = totalDurationSec * 1000;
  const tDigInSec = totalDurationSec * SKID_DIG_IN_FRACTION;
  const tDigInMs = totalDurationMs * SKID_DIG_IN_FRACTION;
  const vSplitPxS = decelStage2PxS2 * (totalDurationSec - tDigInSec);
  const distStage1Px = vx0PxS * tDigInSec - 0.5 * decelStage1PxS2 * tDigInSec * tDigInSec;
  const totalDistancePx = Math.min(availableRunwayPx, distStage1Px + 0.5 * vSplitPxS * (totalDurationSec - tDigInSec));

  let skipRestitution = 0;
  let skipHeightPx = 0;
  let skipDurationSec = 0;
  if (input.tier === 'heresy' && anatomy.canSkipBounce) {
    skipRestitution = SKIP_BOUNCE_RESTITUTION;
    const rawBounceVy = vx0PxS * skipRestitution;
    skipHeightPx = clamp((rawBounceVy * rawBounceVy) / (2 * HEROIC_GRAVITY_PX_S2), SKIP_BOUNCE_MIN_HEIGHT_PX, SKIP_BOUNCE_MAX_HEIGHT_PX);
    skipDurationSec = Math.min(2 * Math.sqrt((2 * skipHeightPx) / HEROIC_GRAVITY_PX_S2), tDigInSec);
  }

  return {
    direction: input.direction, availableRunwayPx, muKinetic, muEffective,
    decelStage1PxS2, decelStage2PxS2, vxRawPxS, vx0PxS, vSplitPxS,
    distStage1Px, totalDistancePx, tDigInSec, tDigInMs,
    totalDurationSec, totalDurationMs,
    skipRestitution, skipHeightPx, skipDurationSec, skipDurationMs: skipDurationSec * 1000,
  };
}

export function sampleCoulombSkid(
  params: CoulombSkidParams,
  elapsedMs: number,
  out?: CoulombSkidSample,
): CoulombSkidSample {
  const sample: CoulombSkidSample = out ?? {
    offsetX: 0, offsetY: 0, vx: 0, vy: 0, phase: 'settled',
    bootDigInActive: false, decelerationPxS2: 0, totalDurationMs: 0,
  };
  sample.totalDurationMs = params.totalDurationMs;

  const safeMs = sanitizeNonNegative(elapsedMs);
  if (params.totalDurationMs <= 0 || safeMs >= params.totalDurationMs) {
    sample.offsetX = params.direction * params.totalDistancePx;
    sample.offsetY = 0;
    sample.vx = 0;
    sample.vy = 0;
    sample.phase = 'settled';
    sample.bootDigInActive = false;
    sample.decelerationPxS2 = 0;
    return sample;
  }

  const tSec = safeMs / 1000;
  let dist = 0;
  let speed = 0;
  const bootDigInActive = safeMs >= params.tDigInMs;
  const decel = bootDigInActive ? params.decelStage2PxS2 : params.decelStage1PxS2;

  if (!bootDigInActive) {
    dist = params.vx0PxS * tSec - 0.5 * params.decelStage1PxS2 * tSec * tSec;
    speed = Math.max(0, params.vx0PxS - params.decelStage1PxS2 * tSec);
  } else {
    const dt = Math.max(0, (safeMs - params.tDigInMs) / 1000);
    dist = params.distStage1Px + params.vSplitPxS * dt - 0.5 * params.decelStage2PxS2 * dt * dt;
    speed = Math.max(0, params.vSplitPxS - params.decelStage2PxS2 * dt);
  }

  let offsetY = 0;
  let vy = 0;
  let phase: SkidPhase = bootDigInActive ? 'dig_in' : 'slide';
  if (params.skipDurationSec > 0 && safeMs < params.skipDurationMs) {
    const u = safeMs / params.skipDurationMs;
    offsetY = -4 * params.skipHeightPx * u * (1 - u);
    vy = (-4 * params.skipHeightPx * (1 - 2 * u)) / params.skipDurationSec;
    phase = 'skip';
  }

  sample.offsetX = params.direction * clamp(dist, 0, params.availableRunwayPx);
  sample.offsetY = offsetY > 0 ? 0 : offsetY;
  sample.vx = params.direction * speed;
  sample.vy = vy;
  sample.phase = phase;
  sample.bootDigInActive = bootDigInActive;
  sample.decelerationPxS2 = decel;
  return sample;
}

export function solvePullBreakawayParams(input: PullBreakawayInput): PullBreakawayParams {
  const anatomy = SKELETON_ANATOMY_PROFILES[input.archetype];
  const surface = BIOME_SURFACE_PROFILES[input.surfaceId];
  const safeMass = sanitizePositive(input.totalMassKg, anatomy.baseMassKg);
  const bodyHalfW = input.bodyHalfWidthPx !== undefined ? sanitizeNonNegative(input.bodyHalfWidthPx) : anatomy.bodyHalfWidthPx;
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, input.pullerBoundX, bodyHalfW, input.direction);
  const muStatic = surface.muStatic;
  const muKinetic = surface.muKinetic;
  const decelPxS2 = muKinetic * HEROIC_GRAVITY_PX_S2;
  const vxRaw = computePushVelocityX(input.pullImpulsePxS, safeMass, input.tier);
  const vx0PxS = Math.min(vxRaw, Math.sqrt(2 * decelPxS2 * availableRunwayPx));
  const defaultTremorMs =
    PULL_TREMOR_MIN_MS +
    (PULL_TREMOR_MAX_MS - PULL_TREMOR_MIN_MS) *
      clamp01(((muStatic - 0.85) / 0.4) * 0.5 + ((safeMass - 60) / 420) * 0.5);
  const tremorDurationMs =
    input.tremorDurationMs !== undefined && Number.isFinite(input.tremorDurationMs)
      ? clamp(input.tremorDurationMs, PULL_TREMOR_MIN_MS, PULL_TREMOR_MAX_MS)
      : defaultTremorMs;

  if (vx0PxS <= MOTION_VELOCITY_EPSILON || availableRunwayPx <= 0) {
    return {
      direction: input.direction, availableRunwayPx, muStatic, muKinetic,
      tremorDurationMs, tremorAmplitudePx: 0, vx0PxS: 0, decelPxS2,
      slideDurationSec: 0, slideDurationMs: 0, totalDistancePx: 0, totalDurationMs: 0,
    };
  }

  const rawAmp =
    PULL_TREMOR_MIN_AMP_PX +
    (PULL_TREMOR_MAX_AMP_PX - PULL_TREMOR_MIN_AMP_PX) *
      clamp01((FORCE_TIER_BETA[input.tier] - 1) * 0.8 + (muStatic - 0.9) * 1.2);
  const slideDurationSec = vx0PxS / decelPxS2;
  const slideDurationMs = slideDurationSec * 1000;

  return {
    direction: input.direction, availableRunwayPx, muStatic, muKinetic,
    tremorDurationMs, tremorAmplitudePx: Math.min(rawAmp, availableRunwayPx),
    vx0PxS, decelPxS2, slideDurationSec, slideDurationMs,
    totalDistancePx: Math.min(availableRunwayPx, (vx0PxS * vx0PxS) / (2 * decelPxS2)),
    totalDurationMs: tremorDurationMs + slideDurationMs,
  };
}

export function samplePullBreakaway(
  params: PullBreakawayParams,
  elapsedMs: number,
  out?: PullBreakawaySample,
): PullBreakawaySample {
  const sample: PullBreakawaySample = out ?? {
    offsetX: 0, vx: 0, phase: 'settled', staticFrictionBroken: false, totalDurationMs: 0,
  };
  sample.totalDurationMs = params.totalDurationMs;

  const safeMs = sanitizeNonNegative(elapsedMs);
  if (params.totalDurationMs <= 0 || safeMs >= params.totalDurationMs) {
    sample.offsetX = params.direction * params.totalDistancePx;
    sample.vx = 0;
    sample.phase = 'settled';
    sample.staticFrictionBroken = params.totalDistancePx > 0;
    return sample;
  }

  if (safeMs < params.tremorDurationMs) {
    const u = safeMs / params.tremorDurationMs;
    sample.offsetX = params.direction * Math.sin(u * Math.PI * 4) * params.tremorAmplitudePx;
    sample.vx = 0;
    sample.phase = 'tremor';
    sample.staticFrictionBroken = false;
    return sample;
  }

  const dtSec = (safeMs - params.tremorDurationMs) / 1000;
  const dist = clamp(params.vx0PxS * dtSec - 0.5 * params.decelPxS2 * dtSec * dtSec, 0, params.availableRunwayPx);
  sample.offsetX = params.direction * dist;
  sample.vx = params.direction * Math.max(0, params.vx0PxS - params.decelPxS2 * dtSec);
  sample.phase = 'slide';
  sample.staticFrictionBroken = true;
  return sample;
}
