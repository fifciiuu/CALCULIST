import type { WeaponId } from '../../core/combat/combat_types.ts';
import {
  type AirborneParams, type AirborneSample, type CoulombSkidParams, type CoulombSkidSample,
  computeLandingFeedback, computeTotalMassKg, sampleAirborneTrajectory, sampleCoulombSkid, solveCoulombSkidParams,
} from '../physics/kinematics_solver.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponIdlePlayback } from '../render/clips/clip_registry.ts';
import { snapPx } from '../render/compositor.ts';
import { evaluateDefenderReactionPose, evaluateMeleeStancePose, isMeleeWeaponId } from '../render/melee_poses.ts';
import {
  ARCHETYPE_SPECS, type JointPose, type SkeletonArchetypeId, type SkeletonLegOverride,
  SkeletonRig, clampJointPose, evaluateIdleFramePose,
} from '../render/skeletons.ts';
import type { LanePreset } from './battle_types.ts';
import { getArenaRightBound } from './dodge_death.ts';

export const SWORD_CRIT_FINISHER_PUSH_IMPULSE = 140;
export const SPEAR_CRIT_DESKTOP_IMPALE_IMPULSE = 159;
export const SPEAR_CRIT_PORTRAIT_IMPALE_IMPULSE = 112;

export type ReturnLocomotionStyle = 'athletic_jog' | 'heavy_stomp' | 'mechanical_stride' | 'arcane_glide';

export interface ReturnStrideConfig {
  readonly style: ReturnLocomotionStyle; readonly speedPxS: number;
  readonly minDurationMs: number; readonly maxDurationMs: number;
  readonly stepLengthPx: number; readonly strideAmpPx: number;
  readonly liftAmpPx: number; readonly bobPx: number;
  readonly torsoLeanRad: number; readonly armSwingRad: number; readonly dustCount: number;
}

export interface ReturnStrideSample {
  readonly style: ReturnLocomotionStyle; readonly cycleRad: number; readonly ampEnvelope: number;
  readonly stepIndex: number; readonly dustCount: number;
  readonly pose: JointPose; readonly legOverride: SkeletonLegOverride | null;
}

export interface ThreeBeatGetUpSample {
  readonly beat: 1 | 2 | 3; readonly collapseProgress: number;
  readonly pose: JointPose; readonly legOverride: SkeletonLegOverride | null;
}

export interface ThreeBeatGetUpApplyResult {
  readonly sample: ThreeBeatGetUpSample; readonly done: boolean;
}

export interface DefenderSkidTracker {
  active: boolean; elapsedMs: number; params: CoulombSkidParams | null;
  startX: number; holdAtEnd: boolean;
  returning: boolean; returnElapsedMs: number; returnDurationMs: number;
  fromOffsetX: number; currentOffsetX: number; traveledPx: number;
  lastDustStepIndex: number; peakDistancePx: number; digInDustFired: boolean;
  readonly sampleScratch: CoulombSkidSample;
}

export interface VerticalLaunchState {
  active: boolean; phase: 'air' | 'landing_compress' | 'floor_down' | 'stand_up';
  elapsedMs: number; airDurationMs: number; peakHeightPx: number; landingEk: number;
  postReturnWaitMs: number; standUpDurationMs: number; lethal: boolean; riseDustFired: boolean;
  startPose: JointPose | null; airborneParams: AirborneParams | null; readonly airborneScratch: AirborneSample;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
export const smoothstep01 = (v: number): number => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const scratchIdleRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 0, facing: -1 });

export function createDefenderSkidTracker(): DefenderSkidTracker {
  return {
    active: false, elapsedMs: 0, params: null, startX: 0, holdAtEnd: false,
    returning: false, returnElapsedMs: 0, returnDurationMs: 0,
    fromOffsetX: 0, currentOffsetX: 0, traveledPx: 0, lastDustStepIndex: -1, peakDistancePx: 0, digInDustFired: false,
    sampleScratch: { offsetX: 0, offsetY: 0, vx: 0, vy: 0, phase: 'settled', bootDigInActive: false, decelerationPxS2: 0, totalDurationMs: 0 },
  };
}

export function getReturnStrideConfig(archetype: SkeletonArchetypeId): ReturnStrideConfig {
  if (archetype === 'FloatingCaster') {
    return { style: 'arcane_glide', speedPxS: 78, minDurationMs: 220, maxDurationMs: 360, stepLengthPx: 8.0, strideAmpPx: 0, liftAmpPx: 0, bobPx: 0, torsoLeanRad: 0.2, armSwingRad: 0, dustCount: 0 };
  }
  if (archetype === 'HeavyBrute') {
    return { style: 'heavy_stomp', speedPxS: 54, minDurationMs: 280, maxDurationMs: 480, stepLengthPx: 6.4, strideAmpPx: 4.8, liftAmpPx: 2.5, bobPx: 1.8, torsoLeanRad: 0.14, armSwingRad: 0.1, dustCount: 4 };
  }
  if (archetype === 'ColossalPinnacle') {
    return { style: 'heavy_stomp', speedPxS: 38, minDurationMs: 240, maxDurationMs: 460, stepLengthPx: 5.2, strideAmpPx: 4.2, liftAmpPx: 2.0, bobPx: 1.4, torsoLeanRad: 0.08, armSwingRad: 0.06, dustCount: 5 };
  }
  if (archetype === 'ClockworkConstruct') {
    return { style: 'mechanical_stride', speedPxS: 64, minDurationMs: 260, maxDurationMs: 440, stepLengthPx: 6.2, strideAmpPx: 4.8, liftAmpPx: 2.3, bobPx: 0.85, torsoLeanRad: 0.1, armSwingRad: 0.12, dustCount: 2 };
  }
  return { style: 'athletic_jog', speedPxS: 82, minDurationMs: 240, maxDurationMs: 420, stepLengthPx: 6.8, strideAmpPx: 5.4, liftAmpPx: 3.2, bobPx: 1.15, torsoLeanRad: 0.16, armSwingRad: 0.16, dustCount: 3 };
}

export function computeReturnStrideDurationMs(archetype: SkeletonArchetypeId, distancePx: number): number {
  const safeDist = Math.abs(Number.isFinite(distancePx) ? distancePx : 0);
  if (safeDist < 0.75) return 0;
  const cfg = getReturnStrideConfig(archetype);
  return clamp((safeDist / Math.max(1, cfg.speedPxS)) * 1000, cfg.minDurationMs, cfg.maxDurationMs);
}

// Extracts the exact standing idle pose (including clip-driven weapon IK angles) for zero-snap handoff
export function resolveDefenderStandingPose(
  archetype: SkeletonArchetypeId, weaponId: WeaponId | null, idleIdx: number,
): JointPose {
  if (weaponId && DEFAULT_WEAPON_CLIP_REGISTRY.hasClip(weaponId, 'idle')) {
    scratchIdleRig.setArchetypeId(archetype); scratchIdleRig.setFacing(-1); scratchIdleRig.setRootX(0);
    scratchIdleRig.setCollapseProgress(0); scratchIdleRig.setAirborneLiftPx(0); scratchIdleRig.setLegOverride(null);
    applyWeaponIdlePlayback(scratchIdleRig, weaponId, 0, idleIdx, 0);
    const f = scratchIdleRig.getSolvedFrame();
    return {
      ...f.pose,
      frontShoulderRad: f.frontArmLocal.upperAngleRad,
      frontElbowFlexRad: f.frontArmLocal.foreAngleRad - f.frontArmLocal.upperAngleRad,
      backShoulderRad: f.backArmLocal.upperAngleRad,
      backElbowFlexRad: f.backArmLocal.foreAngleRad - f.backArmLocal.upperAngleRad,
    };
  }
  return weaponId && isMeleeWeaponId(weaponId) ? evaluateMeleeStancePose(archetype, weaponId, idleIdx) : evaluateIdleFramePose(archetype, idleIdx);
}

function finalizeDefenderStandingIdle(rig: SkeletonRig, weaponId: WeaponId | null, idleIdx: number, endPose: JointPose): void {
  rig.setCollapseProgress(0);
  rig.setLegOverride(null);
  if (weaponId && DEFAULT_WEAPON_CLIP_REGISTRY.hasClip(weaponId, 'idle')) {
    applyWeaponIdlePlayback(rig, weaponId, 0, idleIdx, 0);
    return;
  }
  rig.setIKOverride(null);
  rig.setCustomPose(endPose, 35);
}

export function lerpJointPoseRaw(a: JointPose, b: JointPose, t: number, archetype: SkeletonArchetypeId): JointPose {
  const u = clamp01(t);
  return clampJointPose({
    rootOffsetX: lerp(a.rootOffsetX, b.rootOffsetX, u), pelvisDropPx: lerp(a.pelvisDropPx, b.pelvisDropPx, u),
    hoverOffsetPx: lerp(a.hoverOffsetPx, b.hoverOffsetPx, u), torsoLeanRad: lerp(a.torsoLeanRad, b.torsoLeanRad, u),
    headNodRad: lerp(a.headNodRad, b.headNodRad, u), frontShoulderRad: lerp(a.frontShoulderRad, b.frontShoulderRad, u),
    frontElbowFlexRad: lerp(a.frontElbowFlexRad, b.frontElbowFlexRad, u), backShoulderRad: lerp(a.backShoulderRad, b.backShoulderRad, u),
    backElbowFlexRad: lerp(a.backElbowFlexRad, b.backElbowFlexRad, u), frontFootOffsetX: lerp(a.frontFootOffsetX, b.frontFootOffsetX, u),
    backFootOffsetX: lerp(a.backFootOffsetX, b.backFootOffsetX, u), clothSwayBias: lerp(a.clothSwayBias, b.clothSwayBias, u),
  }, ARCHETYPE_SPECS[archetype]);
}

export function sampleReturnStrideLocomotion(
  archetype: SkeletonArchetypeId, traveledPx: number, totalDistancePx: number, progress: number, basePose: JointPose,
): ReturnStrideSample {
  const cfg = getReturnStrideConfig(archetype);
  const spec = ARCHETYPE_SPECS[archetype];
  const u = clamp01(progress);
  const ampEnvelope = smoothstep01(u / 0.16) * smoothstep01((1 - u) / 0.24);

  if (cfg.style === 'arcane_glide' || spec.isFloating) {
    const pose = clampJointPose({
      ...basePose, torsoLeanRad: basePose.torsoLeanRad + cfg.torsoLeanRad * ampEnvelope,
      headNodRad: basePose.headNodRad + 0.06 * ampEnvelope, hoverOffsetPx: basePose.hoverOffsetPx + 2.6 * ampEnvelope,
      clothSwayBias: basePose.clothSwayBias - 2.4 * ampEnvelope,
    }, spec);
    return { style: 'arcane_glide', cycleRad: 0, ampEnvelope, stepIndex: 0, dustCount: 0, pose, legOverride: null };
  }

  const safeTotal = Math.max(0.75, Math.abs(totalDistancePx));
  const effStepPx = safeTotal < cfg.stepLengthPx ? Math.max(2.6, safeTotal * 0.65) : cfg.stepLengthPx;
  const cycleRad = (Math.max(0, traveledPx) / effStepPx) * Math.PI;
  const rawSin = Math.sin(cycleRad);
  const wave = cfg.style === 'mechanical_stride' ? clamp(rawSin + 0.2 * Math.sin(cycleRad * 3), -1, 1) : rawSin;
  const strideDx = cfg.strideAmpPx * wave * ampEnvelope;
  const pose = clampJointPose({
    ...basePose, pelvisDropPx: basePose.pelvisDropPx + cfg.bobPx * Math.abs(wave) * ampEnvelope,
    torsoLeanRad: basePose.torsoLeanRad + cfg.torsoLeanRad * ampEnvelope,
    headNodRad: basePose.headNodRad + cfg.torsoLeanRad * 0.35 * ampEnvelope,
    frontShoulderRad: basePose.frontShoulderRad - cfg.armSwingRad * wave * ampEnvelope,
    backShoulderRad: basePose.backShoulderRad + cfg.armSwingRad * wave * ampEnvelope,
    clothSwayBias: basePose.clothSwayBias - 1.6 * ampEnvelope,
  }, spec);
  const legOverride: SkeletonLegOverride | null = ampEnvelope > 0.01 ? {
    frontBootOffsetDeltaX: strideDx, frontBootLiftPx: cfg.liftAmpPx * Math.max(0, Math.cos(cycleRad)) * ampEnvelope,
    rearBootOffsetDeltaX: -strideDx, rearBootLiftPx: cfg.liftAmpPx * Math.max(0, -Math.cos(cycleRad)) * ampEnvelope,
  } : null;

  return {
    style: cfg.style, cycleRad, ampEnvelope, stepIndex: Math.floor((cycleRad + Math.PI * 0.5) / Math.PI),
    dustCount: cfg.dustCount, pose, legOverride,
  };
}

export interface BidirectionalSkidOptions {
  readonly startX?: number | undefined;
  readonly boundX?: number | undefined;
  readonly direction?: 1 | -1 | undefined;
  readonly holdAtEnd?: boolean | undefined;
}

export function triggerDefenderCoulombSkid(
  tracker: DefenderSkidTracker, defenderRig: SkeletonRig, defenderHomeX: number,
  lanePreset: LanePreset, defenderWeapon: WeaponId | null, pushImpulsePxS: number = SWORD_CRIT_FINISHER_PUSH_IMPULSE,
  options?: BidirectionalSkidOptions,
): void {
  const arch = defenderRig.getArchetypeId();
  const direction: 1 | -1 = options?.direction ?? 1;
  const startX = options?.startX ?? defenderHomeX;
  const boundX = options?.boundX ?? getArenaRightBound(lanePreset);
  const params = solveCoulombSkidParams({
    archetype: arch, totalMassKg: computeTotalMassKg(arch, 'medium', defenderWeapon ?? undefined),
    pushImpulsePxS, tier: 'crit', surfaceId: 'ashlar_stone', startX,
    boundX, direction, bodyHalfWidthPx: ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx,
  });
  tracker.active = true; tracker.elapsedMs = 0; tracker.params = params;
  tracker.startX = startX; tracker.holdAtEnd = options?.holdAtEnd === true;
  tracker.returning = false; tracker.returnElapsedMs = 0; tracker.returnDurationMs = 0;
  tracker.fromOffsetX = startX - defenderHomeX; tracker.currentOffsetX = startX - defenderHomeX; tracker.traveledPx = 0;
  tracker.lastDustStepIndex = -1; tracker.peakDistancePx = Math.max(tracker.peakDistancePx, params.totalDistancePx); tracker.digInDustFired = false;
}

export function stepDefenderCoulombSkid(
  tracker: DefenderSkidTracker, defenderRig: SkeletonRig, defenderHomeX: number, defenderWeapon: WeaponId | null,
  idleIdx: number, canStartReturn: boolean, simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
): boolean {
  if (!tracker.active || !tracker.params) return false;
  if (!tracker.returning) {
    tracker.elapsedMs += simDtMs;
    const sample = sampleCoulombSkid(tracker.params, tracker.elapsedMs, tracker.sampleScratch);
    const worldX = tracker.startX + sample.offsetX;
    tracker.currentOffsetX = worldX - defenderHomeX;
    defenderRig.setRootX(worldX);
    if (sample.bootDigInActive && !tracker.digInDustFired) {
      tracker.digInDustFired = true;
      onGroundDust(worldX, 6, '#c6d4e1');
    }
    if (sample.phase === 'settled' && canStartReturn && !tracker.holdAtEnd) {
      tracker.returning = true; tracker.returnElapsedMs = 0; tracker.fromOffsetX = tracker.currentOffsetX;
      tracker.traveledPx = 0; tracker.lastDustStepIndex = -1;
      tracker.returnDurationMs = computeReturnStrideDurationMs(defenderRig.getArchetypeId(), Math.abs(tracker.fromOffsetX));
    }
    return true;
  }

  const arch = defenderRig.getArchetypeId();
  const basePose = resolveDefenderStandingPose(arch, defenderWeapon, idleIdx);
  const totalDist = Math.abs(tracker.fromOffsetX);
  if (tracker.returnDurationMs <= 0 || totalDist < 0.75) {
    tracker.active = false; tracker.returning = false; tracker.params = null; tracker.currentOffsetX = 0;
    defenderRig.setRootX(defenderHomeX);
    finalizeDefenderStandingIdle(defenderRig, defenderWeapon, idleIdx, basePose);
    return true;
  }

  tracker.returnElapsedMs += simDtMs;
  const u = clamp01(tracker.returnElapsedMs / tracker.returnDurationMs);
  const nextOffsetX = tracker.fromOffsetX * (1 - smoothstep01(u));
  tracker.traveledPx += Math.abs(nextOffsetX - tracker.currentOffsetX);
  tracker.currentOffsetX = nextOffsetX;

  const sample = sampleReturnStrideLocomotion(arch, tracker.traveledPx, totalDist, u, basePose);
  defenderRig.setIKOverride(null);
  defenderRig.setRootX(defenderHomeX + tracker.currentOffsetX);
  defenderRig.setCustomPose(sample.pose, 0);
  defenderRig.setLegOverride(sample.legOverride);
  if (sample.dustCount > 0 && sample.ampEnvelope > 0.25 && sample.stepIndex > tracker.lastDustStepIndex) {
    tracker.lastDustStepIndex = sample.stepIndex;
    onGroundDust(defenderHomeX + tracker.currentOffsetX, sample.dustCount, '#9b93a8');
  }
  if (u >= 1) {
    tracker.active = false; tracker.returning = false; tracker.params = null; tracker.currentOffsetX = 0;
    defenderRig.setRootX(defenderHomeX);
    finalizeDefenderStandingIdle(defenderRig, defenderWeapon, idleIdx, basePose);
  }
  return true;
}

// Continuous C1-smooth 3-beat rise: (1) brace push-up & leg fold -> (2) lead-boot crouch drive -> (3) standing guard
export function sampleThreeBeatGetUp(
  archetype: SkeletonArchetypeId, progress: number, startCollapse: number, startPose: JointPose, endPose: JointPose, startSingleKneeDrop = 0,
): ThreeBeatGetUpSample {
  const spec = ARCHETYPE_SPECS[archetype];
  const p = clamp01(progress);
  const safeStartC = clamp01(startCollapse);
  const depth = clamp01(safeStartC / 0.85);
  const collapse1 = safeStartC > 0.45 ? 0.38 : safeStartC * 0.56;
  const collapse2 = Math.min(collapse1, 0.08 * depth);

  const pushPose = clampJointPose(spec.isFloating ? {
    ...endPose, rootOffsetX: lerp(startPose.rootOffsetX, endPose.rootOffsetX, 0.45), pelvisDropPx: 0,
    hoverOffsetPx: endPose.hoverOffsetPx * 0.35, torsoLeanRad: lerp(endPose.torsoLeanRad, 0.24, 0.45 + 0.55 * depth),
    headNodRad: lerp(endPose.headNodRad, 0.18, 0.5 + 0.5 * depth), frontShoulderRad: lerp(endPose.frontShoulderRad, 0.22, 0.55 + 0.45 * depth),
    frontElbowFlexRad: lerp(endPose.frontElbowFlexRad, 0.36, 0.55 + 0.45 * depth), backShoulderRad: lerp(endPose.backShoulderRad, 0.38, 0.55 + 0.45 * depth),
    backElbowFlexRad: lerp(endPose.backElbowFlexRad, 0.44, 0.55 + 0.45 * depth), clothSwayBias: -0.9 * depth,
  } : {
    ...endPose, rootOffsetX: lerp(startPose.rootOffsetX, endPose.rootOffsetX, 0.4), pelvisDropPx: endPose.pelvisDropPx + (3.6 + 2.6 * depth),
    hoverOffsetPx: 0, torsoLeanRad: lerp(endPose.torsoLeanRad, 0.38, 0.5 + 0.5 * depth), headNodRad: lerp(endPose.headNodRad, 0.28, 0.5 + 0.5 * depth),
    frontShoulderRad: lerp(endPose.frontShoulderRad, 0.54, 0.45 + 0.55 * depth), frontElbowFlexRad: lerp(endPose.frontElbowFlexRad, 0.64, 0.45 + 0.55 * depth),
    backShoulderRad: lerp(endPose.backShoulderRad, 0.72, 0.45 + 0.55 * depth), backElbowFlexRad: lerp(endPose.backElbowFlexRad, 0.68, 0.45 + 0.55 * depth),
    frontFootOffsetX: -spec.stanceSpreadPx * (0.86 + 0.22 * depth), backFootOffsetX: spec.stanceSpreadPx * (0.58 - 0.14 * depth), clothSwayBias: 0.35 * depth,
  }, spec);

  const crouchPose = clampJointPose(spec.isFloating ? {
    ...endPose, rootOffsetX: lerp(startPose.rootOffsetX, endPose.rootOffsetX, 0.82), pelvisDropPx: 0,
    hoverOffsetPx: endPose.hoverOffsetPx * 0.85 + 1.4 * depth, torsoLeanRad: lerp(endPose.torsoLeanRad, 0.14, 0.6),
    headNodRad: lerp(endPose.headNodRad, 0.08, 0.6), clothSwayBias: -1.1 * depth,
  } : {
    ...endPose, rootOffsetX: lerp(startPose.rootOffsetX, endPose.rootOffsetX, 0.8), pelvisDropPx: endPose.pelvisDropPx + (2.0 + 2.0 * depth),
    hoverOffsetPx: 0, torsoLeanRad: lerp(endPose.torsoLeanRad, 0.22, 0.6 + 0.4 * depth), headNodRad: lerp(endPose.headNodRad, 0.11, 0.6 + 0.4 * depth),
    frontShoulderRad: lerp(endPose.frontShoulderRad, 0.16, 0.62), frontElbowFlexRad: lerp(endPose.frontElbowFlexRad, 1.08, 0.62),
    backShoulderRad: lerp(endPose.backShoulderRad, 0.48, 0.62), backElbowFlexRad: lerp(endPose.backElbowFlexRad, 1.12, 0.62),
    frontFootOffsetX: endPose.frontFootOffsetX - 1.1 * depth, backFootOffsetX: endPose.backFootOffsetX + 1.6 * depth, clothSwayBias: 0.45 * depth,
  }, spec);

  let beat: 1 | 2 | 3 = 1;
  let collapseProgress = 0;
  let pose = endPose;
  if (p <= 0.36) {
    const t = smoothstep01(p / 0.36);
    beat = 1; collapseProgress = lerp(safeStartC, collapse1, t); pose = lerpJointPoseRaw(startPose, pushPose, t, archetype);
  } else if (p <= 0.72) {
    const t = smoothstep01((p - 0.36) / 0.36);
    beat = 2; collapseProgress = lerp(collapse1, collapse2, t); pose = lerpJointPoseRaw(pushPose, crouchPose, t, archetype);
  } else {
    const t = smoothstep01((p - 0.72) / 0.28);
    beat = 3; collapseProgress = lerp(collapse2, 0, t); pose = lerpJointPoseRaw(crouchPose, endPose, t, archetype);
  }

  let legOverride: SkeletonLegOverride | null = null;
  const kneeDrop = !spec.isFloating && startSingleKneeDrop > 0.01 ? clamp01(startSingleKneeDrop) * (1 - smoothstep01(p / 0.64)) : 0;
  if (!spec.isFloating && ((p > 0.28 && p < 0.88 && depth > 0.08) || kneeDrop > 0.005)) {
    const plantEnv = p > 0.28 && p < 0.88 && depth > 0.08 ? Math.sin(clamp01((p - 0.34) / 0.54) * Math.PI) : 0;
    const foldLift = p >= 0.28 && p <= 0.56 && depth > 0.08 ? Math.sin(((p - 0.28) / 0.28) * Math.PI) * 1.3 * depth : 0;
    legOverride = {
      frontBootOffsetDeltaX: 1.5 * depth * plantEnv,
      frontBootLiftPx: 0,
      rearBootOffsetDeltaX: -0.9 * depth * plantEnv,
      rearBootLiftPx: foldLift,
      singleKneeDrop: kneeDrop > 0.005 ? kneeDrop : undefined,
    };
  }
  return { beat, collapseProgress, pose, legOverride };
}

export function applyThreeBeatGetUpFrame(
  rig: SkeletonRig, progress: number, startCollapse: number, startPose: JointPose, weaponId: WeaponId | null, idleIdx: number, startSingleKneeDrop = 0,
): ThreeBeatGetUpApplyResult {
  const arch = rig.getArchetypeId();
  const endPose = resolveDefenderStandingPose(arch, weaponId, idleIdx);
  const p = clamp01(progress);
  const sample = sampleThreeBeatGetUp(arch, p, startCollapse, startPose, endPose, startSingleKneeDrop);
  rig.setIKOverride(null);
  rig.setCollapseProgress(sample.collapseProgress);
  rig.setCustomPose(sample.pose, 0);
  rig.setLegOverride(sample.legOverride);
  if (p >= 1) {
    finalizeDefenderStandingIdle(rig, weaponId, idleIdx, endPose);
    return { sample, done: true };
  }
  return { sample, done: false };
}

export function stepDefenderVerticalLaunch(
  launch: VerticalLaunchState, rig: SkeletonRig, homeX: number, weaponId: WeaponId | null, idleIdx: number,
  heroReturnedHome: boolean, simDtMs: number, compressMs: number, standupDelayMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
  onAnvilDust: ((x: number, landingEk: number) => void) | undefined,
  onCameraShake: (ampPx: number, durationMs: number) => void,
  onStartCollapse: (groundedFlat?: boolean) => void,
): void {
  launch.elapsedMs += simDtMs;
  rig.setRootX(homeX);
  const arch = rig.getArchetypeId();
  const floorTarget = arch === 'ColossalPinnacle' ? 0.18 : 0.62;

  if (launch.phase === 'air') {
    const airSample = launch.airborneParams ? sampleAirborneTrajectory(launch.airborneParams, launch.elapsedMs, launch.airborneScratch) : null;
    const u = Math.min(1, launch.elapsedMs / Math.max(1, launch.airDurationMs));
    rig.setAirborneLiftPx(airSample ? Math.max(0, -airSample.offsetY) : 4 * u * (1 - u) * launch.peakHeightPx);
    if (!(airSample ? airSample.phase === 'landed' : u >= 1)) {
      if (airSample) {
        if (airSample.phase === 'ascent') rig.setLegOverride({ phase: 'toe_off', phaseProgress: Math.min(1, u / 0.35) });
        else if (airSample.phase === 'apex') rig.setLegOverride({ phase: 'air_tuck', phaseProgress: Math.min(1, Math.max(0, (u - 0.2) / 0.5)) });
        else rig.setLegOverride({ phase: 'landing_reach', phaseProgress: Math.min(1, Math.max(0, (u - 0.65) / 0.35)) });
      } else if (u < 0.18) rig.setLegOverride({ phase: 'toe_off', phaseProgress: u / 0.18 });
      else if (u < 0.72) rig.setLegOverride({ phase: 'air_tuck', phaseProgress: (u - 0.18) / 0.54 });
      else rig.setLegOverride({ phase: 'landing_reach', phaseProgress: (u - 0.72) / 0.28 });
      return;
    }
    rig.setAirborneLiftPx(0);
    const feedback = computeLandingFeedback(launch.landingEk);
    if (onAnvilDust) onAnvilDust(homeX, launch.landingEk);
    else onGroundDust(homeX, Math.max(8, snapPx(8 + feedback.dustIntensity * 6)), '#c6d4e1');
    onCameraShake(Math.max(2, feedback.cameraThudPx), 100);
    if (launch.lethal) { launch.active = false; rig.setLegOverride(null); onStartCollapse(true); return; }
    launch.phase = 'landing_compress'; launch.elapsedMs = 0; launch.postReturnWaitMs = 0;
    launch.startPose = rig.getSolvedFrame().pose; launch.riseDustFired = false;
    rig.setLegOverride({ phase: 'landing_compress', phaseProgress: 0, landingEk: launch.landingEk });
    return;
  }

  if (launch.phase === 'landing_compress') {
    const cu = clamp01(launch.elapsedMs / Math.max(1, compressMs));
    const smoothCu = smoothstep01(cu);
    const downPose = evaluateDefenderReactionPose(arch, 'floor_down', idleIdx);
    rig.setCollapseProgress(floorTarget * smoothCu);
    rig.setCustomPose(lerpJointPoseRaw(launch.startPose ?? downPose, downPose, smoothCu, arch), 0);
    rig.setLegOverride(cu < 0.45 ? { phase: 'landing_compress', phaseProgress: cu, landingEk: launch.landingEk } : null);
    if (cu >= 1) {
      launch.phase = 'floor_down'; launch.elapsedMs = 0;
      rig.setLegOverride(null); rig.setCollapseProgress(floorTarget); rig.setCustomPose(downPose, 0);
    }
    return;
  }

  if (launch.phase === 'floor_down') {
    rig.setCollapseProgress(floorTarget);
    if (heroReturnedHome) {
      launch.postReturnWaitMs += simDtMs;
      if (launch.postReturnWaitMs >= standupDelayMs) {
        launch.phase = 'stand_up'; launch.elapsedMs = 0;
        launch.standUpDurationMs = arch === 'FloatingCaster' ? 240 : arch === 'ColossalPinnacle' ? 280 : 320;
        launch.startPose = rig.getSolvedFrame().pose; launch.riseDustFired = false;
      }
    }
    return;
  }

  const standU = clamp01(launch.elapsedMs / Math.max(1, launch.standUpDurationMs));
  const res = applyThreeBeatGetUpFrame(rig, standU, floorTarget, launch.startPose ?? evaluateDefenderReactionPose(arch, 'floor_down', idleIdx), weaponId, idleIdx);
  if (!launch.riseDustFired && standU >= 0.4 && !ARCHETYPE_SPECS[arch].isFloating) {
    launch.riseDustFired = true;
    onGroundDust(homeX, 3, '#9b93a8');
  }
  if (res.done) { launch.active = false; launch.startPose = null; }
}
