import { FLOOR_Y } from '../render/compositor.ts';
import type { SkeletonArchetypeId, SolvedLegChain } from '../render/skeleton_types.ts';
import { computeAvailableRunwayPx } from './kinematics_solver.ts';
import {
  type LocomotionStyle,
  REFERENCE_MASS_KG,
  RUNWAY_EDGE_MARGIN_PX,
  SKELETON_ANATOMY_PROFILES,
} from './physics_types.ts';

export const FLINCH_HIT_WEIGHTS = ['setup', 'normal', 'heavy', 'finisher'] as const;
export type FlinchHitWeight = (typeof FLINCH_HIT_WEIGHTS)[number];
export type FlinchFootworkKind =
  | 'micro_brace_slide'
  | 'catch_step'
  | 'rigid_brace_slide'
  | 'hover_recoil'
  | 'monumental_brace';

export interface FlinchFootworkSample {
  kind: FlinchFootworkKind;
  footworkMode: LocomotionStyle;
  progress: number;
  rootSlideX: number;
  rearBootOffsetX: number;
  rearBootLiftPx: number;
  frontBootOffsetX: number;
  pelvisDipPx: number;
  aerialRecoilX: number;
  soleFrictionDust: boolean;
  heelStompDust: boolean;
  grounded: boolean;
}

export const ATHLETIC_DODGE_STAGES = [
  'slip_step',
  'split_duck_step',
  'counter_lunge_sway',
  'tucked_hop_weave',
] as const;
export type AthleticDodgeStage = (typeof ATHLETIC_DODGE_STAGES)[number];

export const LEG_LOCOMOTION_PHASES = [
  'crouch_load',
  'toe_off',
  'air_tuck',
  'landing_reach',
  'landing_compress',
] as const;
export type LegLocomotionPhase = (typeof LEG_LOCOMOTION_PHASES)[number];

export interface AthleticDodgeFootworkSample {
  stage: AthleticDodgeStage;
  hitIndex: number;
  progress: number;
  startOffsetX: number;
  targetOffsetX: number;
  swayOffsetX: number;
  offsetX: number;
  worldX: number;
  airborneLiftPx: number;
  pelvisDropDeltaPx: number;
  frontFootOffsetDeltaX: number;
  backFootOffsetDeltaX: number;
  tuckedKnees: boolean;
  legPhase: LegLocomotionPhase | null;
  clampedToRunway: boolean;
  availableRunwayPx: number;
  pushOffDust: boolean;
}

export interface TwoBoneLegIkInput {
  readonly hipX: number;
  readonly hipY: number;
  readonly targetAnkleX: number;
  readonly targetAnkleY: number;
  readonly thighLen: number;
  readonly shinLen: number;
  readonly kneeBendScale?: number | undefined;
  readonly floorLocalY?: number | undefined;
}

export interface SolvedTwoBoneLegResult {
  readonly chain: SolvedLegChain;
  readonly reachable: boolean;
  readonly kneeBendRad: number;
  readonly kneeForwardSigned: number;
}

export interface PhaseLegTargetInput {
  readonly archetype: SkeletonArchetypeId;
  readonly phase: LegLocomotionPhase;
  readonly phaseProgress: number;
  readonly pelvisLocalX: number;
  readonly pelvisLocalY: number;
  readonly stanceSpreadPx: number;
  readonly airborneLiftPx: number;
  readonly landingEk?: number | undefined;
  readonly acrobaticOverride?: boolean | undefined;
  readonly baseFrontFootOffsetX?: number | undefined;
  readonly baseBackFootOffsetX?: number | undefined;
  readonly floorLocalY?: number | undefined;
}

export interface PhaseLegTargets {
  readonly bypassed: boolean;
  readonly phase: LegLocomotionPhase;
  readonly pelvisDropDeltaPx: number;
  readonly frontAnkleLocalX: number;
  readonly frontAnkleLocalY: number;
  readonly backAnkleLocalX: number;
  readonly backAnkleLocalY: number;
  readonly frontGrounded: boolean;
  readonly backGrounded: boolean;
  readonly frontSoleWorldY: number;
  readonly backSoleWorldY: number;
}

export interface ContactShadowSample {
  readonly floorY: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly outerRadiusX: number;
  readonly outerRadiusY: number;
  readonly coreAlpha: number;
  readonly outerAlpha: number;
}

export const GROUNDED_ANKLE_LOCAL_Y = -2;
export const HEAVY_STRIDE_SCALE = 0.65;
export const MONUMENTAL_MAX_BRACE_PX = 2;
export const DODGE_STAGE_TARGETS_PX = [6, 12, 18] as const;
export const DODGE_WEAVE_STRIDE_PX = 5;
export const DODGE_WEAVE_HOP_AGILE_PX = 4.6;
export const DODGE_WEAVE_HOP_HEAVY_PX = 4.0;
export const CONTACT_SHADOW_MIN_CORE_PX = 2;
export { RUNWAY_EDGE_MARGIN_PX };

const LANDING_EK_FULL_COMPRESS_J = 4500;
const SHADOW_ALTITUDE_HALF_SCALE_PX = 58;
const SHADOW_MAX_VEL_STRETCH = 0.28;
const SHADOW_VEL_FULL_STRETCH_PX_S = 360;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizeNonNegative = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);
const easeOutQuad = (t: number): number => { const u = clamp01(t); return 1 - (1 - u) * (1 - u); };
const easeOutCubic = (t: number): number => { const inv = 1 - clamp01(t); return 1 - inv * inv * inv; };
const easeInOutQuad = (t: number): number => { const u = clamp01(t); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) * 0.5; };

function assignFlinch(
  out: FlinchFootworkSample,
  kind: FlinchFootworkKind,
  mode: LocomotionStyle,
  progress: number,
  rootSlideX: number,
  rearBootOffsetX: number,
  rearBootLiftPx: number,
  frontBootOffsetX: number,
  pelvisDipPx: number,
  aerialRecoilX: number,
  soleFrictionDust: boolean,
  heelStompDust: boolean,
  grounded: boolean,
): FlinchFootworkSample {
  out.kind = kind;
  out.footworkMode = mode;
  out.progress = progress;
  out.rootSlideX = rootSlideX;
  out.rearBootOffsetX = rearBootOffsetX;
  out.rearBootLiftPx = rearBootLiftPx;
  out.frontBootOffsetX = frontBootOffsetX;
  out.pelvisDipPx = pelvisDipPx;
  out.aerialRecoilX = aerialRecoilX;
  out.soleFrictionDust = soleFrictionDust;
  out.heelStompDust = heelStompDust;
  out.grounded = grounded;
  return out;
}

function getCatchStepBasePx(hitWeight: FlinchHitWeight): number {
  return hitWeight === 'finisher' ? 9.4 : hitWeight === 'heavy' ? 7.8 : hitWeight === 'normal' ? 6.2 : 2.4;
}

export function sampleFlinchFootwork(
  archetype: SkeletonArchetypeId,
  hitWeight: FlinchHitWeight,
  elapsedMs: number,
  durationMs: number,
  knockbackDir: 1 | -1,
  totalMassKg?: number,
  out?: FlinchFootworkSample,
): FlinchFootworkSample {
  const profile = SKELETON_ANATOMY_PROFILES[archetype];
  const mode = profile.locomotionStyle;
  const safeMass = sanitizePositive(totalMassKg ?? profile.baseMassKg, profile.baseMassKg);
  const safeDur = sanitizePositive(durationMs, 180);
  const safeElapsed = sanitizeNonNegative(elapsedMs);
  const u = clamp01(safeElapsed / safeDur);
  const dir = knockbackDir < 0 ? -1 : 1;
  const isSetup = hitWeight === 'setup';
  const defaultKind: FlinchFootworkKind =
    mode === 'hover_spring'
      ? 'hover_recoil'
      : mode === 'monumental_brace'
        ? 'monumental_brace'
        : mode === 'grounded_rigid'
          ? 'rigid_brace_slide'
          : isSetup
            ? 'micro_brace_slide'
            : 'catch_step';
  const sample: FlinchFootworkSample = out ?? {
    kind: defaultKind, footworkMode: mode, progress: 0, rootSlideX: 0, rearBootOffsetX: 0,
    rearBootLiftPx: 0, frontBootOffsetX: 0, pelvisDipPx: 0, aerialRecoilX: 0,
    soleFrictionDust: false, heelStompDust: false, grounded: mode !== 'hover_spring',
  };

  if (safeElapsed <= 0 || u >= 1) {
    return assignFlinch(sample, defaultKind, mode, u, 0, 0, 0, 0, 0, 0, false, false, mode !== 'hover_spring');
  }

  if (mode === 'hover_spring') {
    const massScale = clamp(Math.pow(REFERENCE_MASS_KG / safeMass, 0.26), 0.6, 1.25);
    const ampX = (isSetup ? 3.2 : hitWeight === 'normal' ? 6.0 : hitWeight === 'heavy' ? 7.6 : 9.0) * massScale;
    const dipAmp = isSetup ? 1.5 : hitWeight === 'normal' ? 2.4 : 3.2;
    const swayEnv = Math.sin(u * Math.PI * 1.45) * Math.exp(-u * 2.4) * (1 - u);
    const recoilX = dir * ampX * Math.max(-0.35, swayEnv) * 1.75;
    const dipPx = Math.sin(clamp01(u / 0.65) * Math.PI) * dipAmp;
    return assignFlinch(sample, 'hover_recoil', mode, u, recoilX, 0, 0, 0, dipPx, recoilX, false, false, false);
  }

  if (mode === 'monumental_brace') {
    const maxBrace = isSetup ? 0.75 : hitWeight === 'normal' ? 1.25 : hitWeight === 'heavy' ? 1.65 : MONUMENTAL_MAX_BRACE_PX;
    const bracePx = clamp(maxBrace * clamp(Math.pow(profile.baseMassKg / safeMass, 0.18), 0.75, 1.0), 0, MONUMENTAL_MAX_BRACE_PX);
    const env = u < 0.35 ? easeOutQuad(u / 0.35) : u < 0.65 ? 1 : 1 - easeInOutQuad((u - 0.65) / 0.35);
    const slide = dir * bracePx * env;
    return assignFlinch(sample, 'monumental_brace', mode, u, slide, slide * 0.5, 0, slide * 0.35, (isSetup ? 0.6 : 1.3) * env, 0, !isSetup && u >= 0.1 && u <= 0.4, false, true);
  }

  if (mode === 'grounded_rigid') {
    const massScale = clamp(Math.pow(profile.baseMassKg / safeMass, 0.22), 0.72, 1.12);
    const basePx = isSetup ? 1.8 : hitWeight === 'normal' ? 3.4 : hitWeight === 'heavy' ? 4.4 : 5.2;
    const maxSlide = clamp(basePx * massScale, isSetup ? 1.0 : 2.2, isSetup ? 2.6 : 5.6);
    const rawEnv = u < 0.42 ? easeOutQuad(u / 0.42) : u < 0.64 ? 1 : 1 - easeInOutQuad((u - 0.64) / 0.36);
    const steppedEnv = Math.floor(rawEnv * 3 + 0.001) / 3;
    const slide = dir * maxSlide * steppedEnv;
    return assignFlinch(sample, 'rigid_brace_slide', mode, u, slide, slide, 0, slide * 0.85, (isSetup ? 0.8 : 1.5) * steppedEnv, 0, u >= 0.08 && u <= 0.46, false, true);
  }

  const isHeavy = mode === 'grounded_heavy';
  const refMass = isHeavy ? profile.baseMassKg : REFERENCE_MASS_KG;
  const massScale = clamp(Math.pow(refMass / safeMass, 0.26), 0.68, 1.12);

  if (isSetup) {
    const rawSlide = getCatchStepBasePx('setup') * massScale * (isHeavy ? HEAVY_STRIDE_SCALE : 1);
    const maxSlide = isHeavy ? clamp(rawSlide, 1.0, 2.2) : clamp(rawSlide, 1.0, 3.0);
    const env = u < 0.38 ? easeOutQuad(u / 0.38) : u < 0.68 ? 1 : 1 - easeInOutQuad((u - 0.68) / 0.32);
    const slide = dir * maxSlide * env;
    return assignFlinch(sample, 'micro_brace_slide', mode, u, slide, slide, 0, slide * 0.75, (isHeavy ? 1.1 : 1.4) * env, 0, u >= 0.08 && u <= 0.45, false, true);
  }

  const agileStride = clamp(getCatchStepBasePx(hitWeight) * massScale, 5.0, 10.0);
  const stridePx = isHeavy ? agileStride * HEAVY_STRIDE_SCALE : agileStride;
  const liftPeak = isHeavy
    ? (hitWeight === 'finisher' ? 2.4 : 2.0)
    : (hitWeight === 'finisher' ? 3.0 : hitWeight === 'heavy' ? 2.6 : 2.2);
  const stepStart = 0.06;
  const stompU = 0.5;
  const holdEnd = 0.64;

  let bootStrideT = 0;
  let bootLift = 0;
  let rootSlideT = 0;
  let pelvisDip = 0;

  if (u < stompU) {
    const stepT = clamp01((u - stepStart) / (stompU - stepStart));
    bootStrideT = easeOutQuad(stepT);
    bootLift = u >= stepStart ? Math.sin(stepT * Math.PI) * liftPeak : 0;
    rootSlideT = easeOutQuad(u / stompU) * 0.72;
    pelvisDip = 0.8 * bootStrideT;
  } else if (u < holdEnd) {
    const settleT = clamp01((u - stompU) / (holdEnd - stompU));
    bootStrideT = 1;
    rootSlideT = 0.72 + 0.28 * easeOutCubic(settleT);
    pelvisDip = (isHeavy ? 3.0 : 2.4) * Math.sin(Math.min(1, settleT * 1.15) * Math.PI * 0.75);
  } else {
    const rem = 1 - easeInOutQuad(clamp01((u - holdEnd) / (1 - holdEnd)));
    bootStrideT = rem;
    rootSlideT = rem;
    pelvisDip = (isHeavy ? 1.6 : 1.2) * rem;
  }

  return assignFlinch(
    sample, 'catch_step', mode, u,
    dir * stridePx * 0.62 * rootSlideT,
    dir * stridePx * bootStrideT,
    bootLift,
    dir * stridePx * 0.24 * rootSlideT,
    pelvisDip,
    0,
    false,
    u >= stompU && u <= holdEnd,
    true,
  );
}

export function resolveAthleticDodgeStage(hitIndex: number): AthleticDodgeStage {
  return hitIndex <= 0 ? 'slip_step' : hitIndex === 1 ? 'split_duck_step' : hitIndex === 2 ? 'counter_lunge_sway' : 'tucked_hop_weave';
}

export function sampleAthleticDodgeFootwork(
  archetype: SkeletonArchetypeId,
  hitIndex: number,
  elapsedMs: number,
  durationMs: number,
  evadeDir: 1 | -1,
  startX: number,
  boundX: number,
  bodyHalfW?: number,
  out?: AthleticDodgeFootworkSample,
): AthleticDodgeFootworkSample {
  const profile = SKELETON_ANATOMY_PROFILES[archetype];
  const safeHalfW = sanitizeNonNegative(bodyHalfW ?? profile.bodyHalfWidthPx);
  const safeIdx = Math.max(0, Math.floor(sanitizeFinite(hitIndex, 0)));
  const safeStartX = sanitizeFinite(startX, 0);
  const safeBoundX = sanitizeFinite(boundX, safeStartX);
  const dir: 1 | -1 = evadeDir < 0 ? -1 : 1;
  const u = clamp01(sanitizeNonNegative(elapsedMs) / sanitizePositive(durationMs, 135));
  const availableRunwayPx = computeAvailableRunwayPx(safeStartX, safeBoundX, safeHalfW, dir);
  const stage = resolveAthleticDodgeStage(safeIdx);

  const rawStartMag =
    safeIdx === 0 ? 0 : safeIdx <= 2 ? (DODGE_STAGE_TARGETS_PX[safeIdx - 1] ?? 0) : DODGE_STAGE_TARGETS_PX[2] + (safeIdx - 3) * DODGE_WEAVE_STRIDE_PX;
  const rawTargetMag =
    safeIdx <= 2 ? (DODGE_STAGE_TARGETS_PX[safeIdx] ?? 18) : DODGE_STAGE_TARGETS_PX[2] + (safeIdx - 2) * DODGE_WEAVE_STRIDE_PX;
  const clampedStartMag = Math.min(rawStartMag, availableRunwayPx);
  const clampedTargetMag = Math.min(rawTargetMag, availableRunwayPx);
  const clampedToRunway = rawTargetMag > availableRunwayPx + 1e-6;
  const eased = easeOutQuad(u);
  const currentMag = clampedStartMag + (clampedTargetMag - clampedStartMag) * eased;

  const isWeave = stage === 'tucked_hop_weave';
  const isHeavyMode =
    profile.locomotionStyle === 'grounded_heavy' ||
    profile.locomotionStyle === 'grounded_rigid' ||
    profile.locomotionStyle === 'monumental_brace';
  const swayScale =
    profile.locomotionStyle === 'monumental_brace' ? 0.55 : isHeavyMode ? 0.75 : 1.0;
  const swayPeakPx =
    (stage === 'slip_step' ? 3.2 : stage === 'split_duck_step' ? 4.0 : stage === 'counter_lunge_sway' ? 4.4 : 3.0) *
    swayScale;
  const rawSwayMag = u > 0 && u < 1 ? Math.sin(u * Math.PI) * swayPeakPx : 0;
  const clampedTotalMag = Math.min(availableRunwayPx, currentMag + rawSwayMag);
  const swayOffsetX = dir * Math.max(0, clampedTotalMag - currentMag);
  const hopHeight = isWeave ? (isHeavyMode ? DODGE_WEAVE_HOP_HEAVY_PX : DODGE_WEAVE_HOP_AGILE_PX) : 0;
  const airborneLiftPx = isWeave && u > 0 && u < 1 ? 4 * u * (1 - u) * hopHeight : 0;

  let pelvisDropDeltaPx = 0;
  let frontFootOffsetDeltaX = 0;
  let backFootOffsetDeltaX = 0;
  let tuckedKnees = false;
  let legPhase: LegLocomotionPhase | null = null;

  if (stage === 'slip_step') {
    pelvisDropDeltaPx = 1.6 * eased;
    frontFootOffsetDeltaX = -2.2 * eased;
    backFootOffsetDeltaX = 1.2 * eased;
  } else if (stage === 'split_duck_step') {
    pelvisDropDeltaPx = 3.2 * eased;
    frontFootOffsetDeltaX = -3.2 * eased;
    backFootOffsetDeltaX = 2.8 * eased;
  } else if (stage === 'counter_lunge_sway') {
    pelvisDropDeltaPx = 2.6 * eased;
    frontFootOffsetDeltaX = -3.8 * eased;
    backFootOffsetDeltaX = 3.2 * eased;
  } else {
    tuckedKnees = u >= 0.14 && u <= 0.84;
    legPhase = u < 0.14 ? 'toe_off' : u <= 0.84 ? 'air_tuck' : 'landing_compress';
    pelvisDropDeltaPx = u > 0.84 ? 1.8 * (1 - (u - 0.84) / 0.16) : 0;
    frontFootOffsetDeltaX = -2.6 * eased;
    backFootOffsetDeltaX = 2.0 * eased;
  }

  const offsetX = dir * clampedTotalMag;
  const pushOffDust = profile.locomotionStyle !== 'hover_spring' && u <= 0.25 && clampedTargetMag > clampedStartMag;
  const sample: AthleticDodgeFootworkSample = out ?? {
    stage, hitIndex: safeIdx, progress: u, startOffsetX: 0, targetOffsetX: 0, swayOffsetX: 0, offsetX: 0, worldX: safeStartX,
    airborneLiftPx: 0, pelvisDropDeltaPx: 0, frontFootOffsetDeltaX: 0, backFootOffsetDeltaX: 0,
    tuckedKnees: false, legPhase: null, clampedToRunway: false, availableRunwayPx: 0, pushOffDust: false,
  };
  sample.stage = stage;
  sample.hitIndex = safeIdx;
  sample.progress = u;
  sample.startOffsetX = dir * clampedStartMag;
  sample.targetOffsetX = dir * clampedTargetMag;
  sample.swayOffsetX = swayOffsetX;
  sample.offsetX = offsetX;
  sample.worldX = safeStartX + offsetX;
  sample.airborneLiftPx = airborneLiftPx;
  sample.pelvisDropDeltaPx = pelvisDropDeltaPx;
  sample.frontFootOffsetDeltaX = frontFootOffsetDeltaX;
  sample.backFootOffsetDeltaX = backFootOffsetDeltaX;
  sample.tuckedKnees = tuckedKnees;
  sample.legPhase = legPhase;
  sample.clampedToRunway = clampedToRunway;
  sample.availableRunwayPx = availableRunwayPx;
  sample.pushOffDust = pushOffDust;
  return sample;
}

// Analytical 2-bone hip->knee->ankle IK with forward-bending (+X local) knee pole constraint
export function solveTwoBoneLegIk(input: TwoBoneLegIkInput): SolvedTwoBoneLegResult {
  const hipX = sanitizeFinite(input.hipX, 0);
  const hipY = sanitizeFinite(input.hipY, -16);
  const thighLen = sanitizePositive(input.thighLen, 8);
  const shinLen = sanitizePositive(input.shinLen, 8);
  const floorLocalY = sanitizeFinite(input.floorLocalY ?? 0, 0);
  const bendScale = clamp(sanitizeFinite(input.kneeBendScale ?? 1, 1), 0.08, 1);

  const rawTargetX = sanitizeFinite(input.targetAnkleX, hipX);
  const rawTargetY = sanitizeFinite(input.targetAnkleY, hipY + thighLen + shinLen);
  const dx = rawTargetX - hipX;
  const dy = rawTargetY - hipY;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.max(0.5, Math.abs(thighLen - shinLen) + 0.15);
  const maxDist = (thighLen + shinLen) * 0.996;
  const reachable = rawDist >= minDist - 1e-6 && rawDist <= maxDist + 1e-6;
  const dist = clamp(rawDist, minDist, maxDist);

  const ux = rawDist > 1e-6 ? dx / rawDist : 0;
  const uy = rawDist > 1e-6 ? dy / rawDist : 1;
  const ankleX = hipX + ux * dist;
  const ankleY = hipY + uy * dist;
  const along = (thighLen * thighLen - shinLen * shinLen + dist * dist) / (2 * dist);
  const perpH = Math.sqrt(Math.max(0, thighLen * thighLen - along * along)) * bendScale;

  let px = uy;
  let py = -ux;
  if (px < 0) {
    px = -px;
    py = -py;
  } else if (Math.abs(px) < 1e-6 && py > 0) {
    py = -py;
  }

  const kneeX = hipX + ux * along + px * perpH;
  const kneeY = Math.min(floorLocalY - 1, hipY + uy * along + py * perpH);
  const cosKnee = clamp((thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen), -1, 1);

  return {
    chain: { hipX, hipY, kneeX, kneeY, ankleX, ankleY },
    reachable,
    kneeBendRad: Math.max(0, Math.PI - Math.acos(cosKnee)),
    kneeForwardSigned: kneeX - (hipX + ux * along),
  };
}

export function solvePhaseLegTargets(input: PhaseLegTargetInput): PhaseLegTargets {
  const profile = SKELETON_ANATOMY_PROFILES[input.archetype];
  const spread = sanitizePositive(input.stanceSpreadPx, 6);
  const lift = sanitizeNonNegative(input.airborneLiftPx);
  const u = clamp01(sanitizeFinite(input.phaseProgress, 0));
  const groundedAnkleY = sanitizeFinite(input.floorLocalY ?? 0, 0) + GROUNDED_ANKLE_LOCAL_Y;
  const baseFrontX = sanitizeFinite(input.baseFrontFootOffsetX ?? -spread, -spread);
  const baseBackX = sanitizeFinite(input.baseBackFootOffsetX ?? spread, spread);

  if (profile.locomotionStyle === 'hover_spring' || input.acrobaticOverride === true) {
    const airY = groundedAnkleY - lift;
    const soleY = FLOOR_Y + airY - GROUNDED_ANKLE_LOCAL_Y;
    return {
      bypassed: true, phase: input.phase, pelvisDropDeltaPx: 0,
      frontAnkleLocalX: baseFrontX, frontAnkleLocalY: airY,
      backAnkleLocalX: baseBackX, backAnkleLocalY: airY,
      frontGrounded: false, backGrounded: false,
      frontSoleWorldY: soleY, backSoleWorldY: soleY,
    };
  }

  const agilityScale =
    profile.locomotionStyle === 'monumental_brace' ? 0.55 : profile.locomotionStyle === 'grounded_rigid' ? 0.68 : profile.locomotionStyle === 'grounded_heavy' ? 0.85 : 1.0;

  let pelvisDropDeltaPx = 0;
  let frontX = baseFrontX;
  let frontY = groundedAnkleY;
  let backX = baseBackX;
  let backY = groundedAnkleY;
  let frontGrounded = true;
  let backGrounded = true;

  if (input.phase === 'crouch_load') {
    const loadEnv = Math.sin(u * Math.PI * 0.5);
    pelvisDropDeltaPx = 2.4 * agilityScale * loadEnv;
    frontX = baseFrontX - spread * 0.14 * loadEnv;
    backX = baseBackX + spread * 0.14 * loadEnv;
  } else if (input.phase === 'toe_off') {
    const ext = easeOutQuad(u);
    pelvisDropDeltaPx = -0.6 * agilityScale * ext;
    frontX = baseFrontX - 1.4 * ext;
    backX = baseBackX + 1.8 * ext;
    frontY = Math.min(groundedAnkleY, groundedAnkleY - lift * 0.45);
    backY = Math.min(groundedAnkleY, groundedAnkleY - lift - 2.0 * ext);
    frontGrounded = frontY >= groundedAnkleY - 0.05;
    backGrounded = backY >= groundedAnkleY - 0.05;
  } else if (input.phase === 'air_tuck') {
    const tuckLift = (2.6 + 1.8 * agilityScale) * Math.sin(Math.min(1, u * 0.85 + 0.15) * Math.PI * 0.5);
    frontX = input.pelvisLocalX - spread * 0.42;
    backX = input.pelvisLocalX + spread * 0.56;
    frontY = Math.min(groundedAnkleY - 1, groundedAnkleY - lift - tuckLift);
    backY = Math.min(groundedAnkleY - 1, groundedAnkleY - lift - tuckLift * 0.82);
    frontGrounded = false;
    backGrounded = false;
  } else if (input.phase === 'landing_reach') {
    const reachEnv = easeOutQuad(u);
    const reachDown = (2.2 + 1.4 * agilityScale) * reachEnv;
    frontX = baseFrontX - 0.8 * reachEnv;
    backX = baseBackX + 1.5 * reachEnv;
    frontY = Math.min(groundedAnkleY, groundedAnkleY - lift + reachDown * 0.75);
    backY = Math.min(groundedAnkleY, groundedAnkleY - lift + reachDown);
    frontGrounded = frontY >= groundedAnkleY - 0.05;
    backGrounded = backY >= groundedAnkleY - 0.05;
  } else {
    const ekNorm = clamp01(Math.sqrt(sanitizeNonNegative(input.landingEk ?? 0) / LANDING_EK_FULL_COMPRESS_J));
    const compressEnv = u < 0.25 ? easeOutQuad(u / 0.25) : 1 - easeInOutQuad((u - 0.25) / 0.75);
    pelvisDropDeltaPx = (1.2 + 4.0 * ekNorm) * agilityScale * compressEnv;
    const widen = spread * (0.1 + 0.22 * ekNorm) * compressEnv;
    frontX = baseFrontX - widen;
    backX = baseBackX + widen;
  }

  return {
    bypassed: false, phase: input.phase, pelvisDropDeltaPx,
    frontAnkleLocalX: frontX, frontAnkleLocalY: frontY,
    backAnkleLocalX: backX, backAnkleLocalY: backY,
    frontGrounded, backGrounded,
    frontSoleWorldY: FLOOR_Y + (frontY - GROUNDED_ANKLE_LOCAL_Y),
    backSoleWorldY: FLOOR_Y + (backY - GROUNDED_ANKLE_LOCAL_Y),
  };
}

export function solveContactShadow(
  archetype: SkeletonArchetypeId,
  airborneLiftPx: number,
  velocityX: number,
  baseRadiusX: number,
  baseRadiusY: number,
  collapseProgress = 0,
  hoverOffsetPx = 0,
): ContactShadowSample {
  const isHover = SKELETON_ANATOMY_PROFILES[archetype].locomotionStyle === 'hover_spring';
  const safeBaseRx = Math.max(CONTACT_SHADOW_MIN_CORE_PX, sanitizePositive(baseRadiusX, 8));
  const safeBaseRy = Math.max(CONTACT_SHADOW_MIN_CORE_PX, sanitizePositive(baseRadiusY, 2));
  const lift = sanitizeNonNegative(airborneLiftPx);
  const speedX = Math.abs(sanitizeFinite(velocityX, 0));
  const collapse = clamp01(sanitizeFinite(collapseProgress, 0));
  const safeHover = sanitizeFinite(hoverOffsetPx, 0);

  const altitudeScale = clamp(1 / (1 + lift / SHADOW_ALTITUDE_HALF_SCALE_PX), 0.34, 1);
  const activeHover = isHover ? 1 - collapse : 0;
  const hoverRadiusScale = isHover
    ? 1 - activeHover * (1 - clamp(0.86 - safeHover * 0.035, 0.65, 0.94))
    : 1;
  const hoverAlphaScale = isHover
    ? 1 - activeHover * (1 - clamp(0.68 - safeHover * 0.025, 0.45, 0.78))
    : 1;
  const velRatio = clamp01(speedX / SHADOW_VEL_FULL_STRETCH_PX_S);
  const collapseStretch = isHover ? 0.95 : 0.35;

  const radiusX = Math.max(
    CONTACT_SHADOW_MIN_CORE_PX,
    safeBaseRx * altitudeScale * hoverRadiusScale * (1 + collapse * collapseStretch) * (1 + velRatio * SHADOW_MAX_VEL_STRETCH),
  );
  const radiusY = Math.max(
    CONTACT_SHADOW_MIN_CORE_PX,
    safeBaseRy * altitudeScale * hoverRadiusScale / (1 + velRatio * 0.12),
  );
  const alphaAltitude = clamp(1 / (1 + lift / 68), 0.28, 1);

  return {
    floorY: FLOOR_Y,
    radiusX,
    radiusY,
    outerRadiusX: radiusX + 2,
    outerRadiusY: radiusY + 1,
    coreAlpha: clamp(0.92 * alphaAltitude * hoverAlphaScale, 0.18, 0.92),
    outerAlpha: clamp(0.45 * alphaAltitude * hoverAlphaScale, 0.1, 0.45),
  };
}

export interface GroundedStrideLegSample {
  rearBootLiftPx: number;
  frontBootLiftPx: number;
  rearBootOffsetDeltaX: number;
  frontBootOffsetDeltaX: number;
  stepIndex: number;
}

// Distance-driven alternating 2-bone leg stride targets (+1 advance, -1 yank back-step, 0 wide brace)
export function solveGroundedStrideLegOverride(
  archetype: SkeletonArchetypeId,
  strideDirection: 1 | -1 | 0,
  progress: number,
  distancePx: number,
  out: GroundedStrideLegSample,
): GroundedStrideLegSample {
  const mode = SKELETON_ANATOMY_PROFILES[archetype].locomotionStyle;
  if (mode === 'hover_spring') {
    out.rearBootLiftPx = 0; out.frontBootLiftPx = 0;
    out.rearBootOffsetDeltaX = 0; out.frontBootOffsetDeltaX = 0; out.stepIndex = -1;
    return out;
  }
  const u = clamp01(sanitizeFinite(progress, 0));
  const agility = mode === 'monumental_brace' ? 0.55 : mode === 'grounded_rigid' ? 0.68 : mode === 'grounded_heavy' ? 0.84 : 1.0;
  if (strideDirection === 0) {
    const env = u < 0.28 ? easeOutQuad(u / 0.28) : 1;
    out.rearBootLiftPx = 0; out.frontBootLiftPx = 0;
    out.rearBootOffsetDeltaX = -2.4 * agility * env;
    out.frontBootOffsetDeltaX = 2.8 * agility * env;
    out.stepIndex = 0;
    return out;
  }
  const absDist = Math.abs(sanitizeFinite(distancePx, 0));
  const steps = absDist >= 14 ? 2 : 1;
  const cyclePos = u * steps;
  const stepIdx = Math.min(steps - 1, Math.floor(cyclePos));
  const stepU = clamp01(cyclePos - stepIdx);
  const scale = clamp(absDist / (steps * 11), 0.58, 1.15) * agility;
  const endTaper = u > 0.88 ? (1 - u) / 0.12 : 1;
  const lift = Math.sin(stepU * Math.PI) * (strideDirection === 1 ? 4.9 : 4.1) * scale * endTaper;
  const swingAmp = (strideDirection === 1 ? 4.7 : 4.3) * scale;
  const swingOffset = -Math.cos(stepU * Math.PI) * strideDirection * swingAmp * endTaper;
  const plantOffset = Math.cos(stepU * Math.PI) * strideDirection * swingAmp * 0.68 * endTaper;
  const leadSwings = strideDirection === 1 ? stepIdx % 2 === 0 : stepIdx % 2 === 1;
  out.frontBootLiftPx = leadSwings ? lift : 0;
  out.rearBootLiftPx = leadSwings ? 0 : lift;
  out.frontBootOffsetDeltaX = leadSwings ? swingOffset : plantOffset;
  out.rearBootOffsetDeltaX = leadSwings ? plantOffset : swingOffset;
  out.stepIndex = stepIdx;
  return out;
}
