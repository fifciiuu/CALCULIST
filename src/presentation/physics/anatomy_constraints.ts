import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SkeletonArchetypeId } from '../render/skeleton_types.ts';
import {
  REFERENCE_MASS_KG,
  SKELETON_ANATOMY_PROFILES,
  WEAPON_PHYSICS_PROFILES,
  type AnatomyProfile,
  type WeaponPhysicsProfile,
} from './physics_types.ts';

export const GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD = 0.05;
export const MAX_ANATOMY_ELBOW_FLEX_RAD = 2.45;
export const EXPRESSIVE_SWING_SHOULDER_RANGE_RAD: readonly [number, number] = [-3.05, 2.45];
export const EXPRESSIVE_SWING_WRIST_CAP_RAD = 1.15;
export const WHIP_LAG_MAX_MS = 35;
export const IDLE_CARRY_SAG_MAX_PX = 2;
export const HOLSTER_STRAP_SWAY_MAX_PX = 2;
export const GLOW_SWAP_STANDARD_MS = 600;
export const GLOW_SWAP_HERESY_QUICK_MS = 85;
export const GLOW_SWAP_HERESY_DIP_SCALE = 0.55;

const DEG_TO_RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const VIOLATION_EPSILON = 1e-6;

export type AnatomyViolationJoint =
  | 'shoulder'
  | 'elbow'
  | 'torsoPitch'
  | 'wrist'
  | 'gripReach';

export interface AnatomyViolation {
  readonly joint: AnatomyViolationJoint;
  readonly rawRad: number;
  readonly clampedRad: number;
  readonly excessRad: number;
}

export interface AnatomyPoseInput {
  readonly shoulderRad: number;
  readonly elbowFlexRad: number;
  readonly torsoPitchRad: number;
  readonly backShoulderRad?: number | undefined;
  readonly backElbowFlexRad?: number | undefined;
  readonly weaponAngleRad?: number | undefined;
  readonly leadForearmAxisRad?: number | undefined;
  readonly gripSlidePx?: number | undefined;
  readonly maxGripReachPx?: number | undefined;
  readonly expressiveSwing?: boolean | undefined;
}

export interface ClampedAnatomyPose {
  readonly shoulderRad: number;
  readonly elbowFlexRad: number;
  readonly torsoPitchRad: number;
  readonly backShoulderRad: number | undefined;
  readonly backElbowFlexRad: number | undefined;
  readonly weaponAngleRad: number | undefined;
  readonly gripSlidePx: number | undefined;
  readonly violated: boolean;
}

export type GlowSwapMode = 'standard' | 'heresy_quick';

export type GlowSwapPhase =
  | 'dissolve_old'
  | 'stance_interp'
  | 'materialize_new'
  | 'settle'
  | 'done';

export interface GlowSwapSample {
  readonly phase: GlowSwapPhase;
  readonly durationMs: number;
  readonly progress: number;
  readonly oldWeaponAlpha: number;
  readonly newWeaponAlpha: number;
  readonly holsterOldAlpha: number;
  readonly holsterNewAlpha: number;
  readonly stanceBlendT: number;
  readonly glowIntensity: number;
  readonly catchDipPx: number;
  readonly isCrimsonLightning: boolean;
}

export interface PhysicsTuningScales {
  readonly gravityScale: number;
  readonly frictionScale: number;
  readonly whipLagScale: number;
  readonly overshootScale: number;
}

export const DEFAULT_PHYSICS_TUNING_SCALES: PhysicsTuningScales = {
  gravityScale: 1,
  frictionScale: 1,
  whipLagScale: 1,
  overshootScale: 1,
};

export interface FighterPhysicsTelemetry {
  archetypeId: SkeletonArchetypeId;
  totalMassKg: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  landingEk: number;
  idleCarrySagPx: number;
  activeWhipLagMs: number;
  activeOvershootRad: number;
  activeCatchDipPx: number;
  holsterSwayPx: number;
}

export interface PhysicsTelemetryFrame {
  readonly hero: FighterPhysicsTelemetry;
  readonly target: FighterPhysicsTelemetry;
  readonly violations: AnatomyViolation[];
  violationCount: number;
  physicsMs: number;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

export function wrapAngleRad(angleRad: number): number {
  let a = sanitizeFinite(angleRad, 0);
  while (a > Math.PI) a -= TAU;
  while (a <= -Math.PI) a += TAU;
  return a;
}

export function getEffectiveMinElbowFlexRad(
  archetype: SkeletonArchetypeId,
  weaponId?: WeaponId,
): number {
  if (archetype === 'Humanoid' && weaponId === 'gauntlets') {
    return GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD;
  }
  return SKELETON_ANATOMY_PROFILES[archetype].minElbowFlexRad;
}

export function createEmptyFighterTelemetry(archetypeId: SkeletonArchetypeId): FighterPhysicsTelemetry {
  return {
    archetypeId,
    totalMassKg: SKELETON_ANATOMY_PROFILES[archetypeId].baseMassKg,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    landingEk: 0,
    idleCarrySagPx: 0,
    activeWhipLagMs: 0,
    activeOvershootRad: 0,
    activeCatchDipPx: 0,
    holsterSwayPx: 0,
  };
}

export function createEmptyPhysicsTelemetry(
  heroArch: SkeletonArchetypeId = 'Humanoid',
  targetArch: SkeletonArchetypeId = 'Humanoid',
): PhysicsTelemetryFrame {
  return {
    hero: createEmptyFighterTelemetry(heroArch),
    target: createEmptyFighterTelemetry(targetArch),
    violations: [],
    violationCount: 0,
    physicsMs: 0,
  };
}

function recordViolation(
  out: AnatomyViolation[] | undefined,
  joint: AnatomyViolationJoint,
  rawRad: number,
  clampedRad: number,
  excessRad: number,
): boolean {
  if (excessRad <= VIOLATION_EPSILON) return false;
  out?.push({ joint, rawRad, clampedRad, excessRad });
  return true;
}

export function clampAnatomyPose(
  archetype: SkeletonArchetypeId,
  weaponId: WeaponId,
  pose: AnatomyPoseInput,
  outViolations?: AnatomyViolation[],
): ClampedAnatomyPose {
  const anatomy: AnatomyProfile = SKELETON_ANATOMY_PROFILES[archetype];
  const weapon: WeaponPhysicsProfile = WEAPON_PHYSICS_PROFILES[weaponId];
  const expressive = pose.expressiveSwing === true;
  const shMin = expressive
    ? Math.min(anatomy.shoulderRangeRad[0], EXPRESSIVE_SWING_SHOULDER_RANGE_RAD[0])
    : anatomy.shoulderRangeRad[0];
  const shMax = expressive
    ? Math.max(anatomy.shoulderRangeRad[1], EXPRESSIVE_SWING_SHOULDER_RANGE_RAD[1])
    : anatomy.shoulderRangeRad[1];
  const [torsoMin, torsoMax] = anatomy.torsoLeanRangeRad;
  const minElbow = getEffectiveMinElbowFlexRad(archetype, weaponId);

  let violated = false;

  const rawShoulder = sanitizeFinite(pose.shoulderRad, 0);
  const shoulderRad = clamp(rawShoulder, shMin, shMax);
  if (recordViolation(outViolations, 'shoulder', rawShoulder, shoulderRad, Math.abs(rawShoulder - shoulderRad))) {
    violated = true;
  }

  const rawElbow = sanitizeFinite(pose.elbowFlexRad, minElbow);
  const elbowFlexRad = clamp(rawElbow, minElbow, MAX_ANATOMY_ELBOW_FLEX_RAD);
  if (recordViolation(outViolations, 'elbow', rawElbow, elbowFlexRad, Math.abs(rawElbow - elbowFlexRad))) {
    violated = true;
  }

  let backShoulderRad: number | undefined = undefined;
  if (pose.backShoulderRad !== undefined) {
    const rawBackSh = sanitizeFinite(pose.backShoulderRad, 0);
    backShoulderRad = clamp(rawBackSh, shMin, shMax);
    if (recordViolation(outViolations, 'shoulder', rawBackSh, backShoulderRad, Math.abs(rawBackSh - backShoulderRad))) {
      violated = true;
    }
  }

  let backElbowFlexRad: number | undefined = undefined;
  if (pose.backElbowFlexRad !== undefined) {
    const rawBackEl = sanitizeFinite(pose.backElbowFlexRad, minElbow);
    backElbowFlexRad = clamp(rawBackEl, minElbow, MAX_ANATOMY_ELBOW_FLEX_RAD);
    if (recordViolation(outViolations, 'elbow', rawBackEl, backElbowFlexRad, Math.abs(rawBackEl - backElbowFlexRad))) {
      violated = true;
    }
  }

  const rawTorso = sanitizeFinite(pose.torsoPitchRad, 0);
  const torsoPitchRad = clamp(rawTorso, torsoMin, torsoMax);
  if (recordViolation(outViolations, 'torsoPitch', rawTorso, torsoPitchRad, Math.abs(rawTorso - torsoPitchRad))) {
    violated = true;
  }

  let weaponAngleRad: number | undefined = pose.weaponAngleRad;
  if (pose.weaponAngleRad !== undefined && pose.leadForearmAxisRad !== undefined) {
    const rawWeapon = sanitizeFinite(pose.weaponAngleRad, 0);
    const forearmAxis = sanitizeFinite(pose.leadForearmAxisRad, 0);
    const delta = wrapAngleRad(rawWeapon - forearmAxis);
    const cap = expressive
      ? Math.max(weapon.wristLockCapRad, EXPRESSIVE_SWING_WRIST_CAP_RAD)
      : weapon.wristLockCapRad;
    const clampedDelta = clamp(delta, -cap, cap);
    weaponAngleRad = forearmAxis + clampedDelta;
    const excess = Math.abs(delta) - cap;
    if (recordViolation(outViolations, 'wrist', rawWeapon, weaponAngleRad, excess)) {
      violated = true;
    }
  }

  let gripSlidePx: number | undefined = pose.gripSlidePx;
  if (pose.gripSlidePx !== undefined && pose.maxGripReachPx !== undefined) {
    const rawSlide = sanitizeFinite(pose.gripSlidePx, 0);
    const maxReach = Math.max(0, sanitizeFinite(pose.maxGripReachPx, 0));
    gripSlidePx = clamp(rawSlide, -maxReach, maxReach);
    if (recordViolation(outViolations, 'gripReach', rawSlide, gripSlidePx, Math.abs(rawSlide - gripSlidePx))) {
      violated = true;
    }
  }

  return {
    shoulderRad,
    elbowFlexRad,
    torsoPitchRad,
    backShoulderRad,
    backElbowFlexRad,
    weaponAngleRad,
    gripSlidePx,
    violated,
  };
}

export function computeIdleCarrySagPx(totalMassKg: number, weaponId: WeaponId): number {
  const safeMass = Math.max(0, sanitizeFinite(totalMassKg, REFERENCE_MASS_KG));
  const weapon = WEAPON_PHYSICS_PROFILES[weaponId];
  const weaponTerm = clamp(weapon.massKg / 8.5, 0, 1) * 1.15;
  const bodyTerm = clamp((safeMass - 60) / 420, 0, 1) * 0.85;
  return clamp(weaponTerm + bodyTerm, 0, IDLE_CARRY_SAG_MAX_PX);
}

export function computeFormulaWhipLagMs(massKg: number, comRatio: number): number {
  const safeMass = Math.max(0, sanitizeFinite(massKg, 0));
  const safeCom = Math.max(0, sanitizeFinite(comRatio, 0));
  return clamp(4.0 * safeMass * safeCom, 0, WHIP_LAG_MAX_MS);
}

export function computeWhipLagSampleMs(
  elapsedMs: number,
  weaponId: WeaponId,
  phaseWeight: number,
  whipLagScale = 1,
): number {
  const safeElapsed = Math.max(0, sanitizeFinite(elapsedMs, 0));
  const weight = clamp01(sanitizeFinite(phaseWeight, 0));
  const scale = clamp(sanitizeFinite(whipLagScale, 1), 0, 1.5);
  const lagMs = clamp(WEAPON_PHYSICS_PROFILES[weaponId].whipLagMs, 0, WHIP_LAG_MAX_MS) * scale;
  return Math.max(0, safeElapsed - lagMs * weight);
}

// Critically-damped impulse response (t/tau)*e^(1 - t/tau) peaks at t=tau without altering hit.t (t <= 0 -> 0)
export function computeFollowThroughOvershootRad(
  postPeakMs: number,
  weaponId: WeaponId,
  swingSign: 1 | -1,
  overshootScale = 1,
): number {
  const safeMs = sanitizeFinite(postPeakMs, 0);
  if (safeMs <= 0) return 0;
  const profile = WEAPON_PHYSICS_PROFILES[weaponId];
  if (profile.overshootDeg <= 0) return 0;
  const scale = clamp(sanitizeFinite(overshootScale, 1), 0, 1.5);
  if (scale <= 0) return 0;
  const tauMs = 34 + profile.massKg * 2.4;
  const u = safeMs / tauMs;
  if (u >= 9) return 0;
  const env = u * Math.exp(1 - u);
  return profile.overshootDeg * DEG_TO_RAD * scale * env * swingSign;
}

export function getGlowSwapDurationMs(mode: GlowSwapMode): number {
  return mode === 'heresy_quick' ? GLOW_SWAP_HERESY_QUICK_MS : GLOW_SWAP_STANDARD_MS;
}

export function sampleGlowSwapState(
  elapsedMs: number,
  mode: GlowSwapMode,
  fromWeaponId: WeaponId,
  toWeaponId: WeaponId,
): GlowSwapSample {
  const durationMs = getGlowSwapDurationMs(mode);
  const safeMs = Math.max(0, sanitizeFinite(elapsedMs, 0));
  const u = clamp01(safeMs / durationMs);
  const isCrimsonLightning = mode === 'heresy_quick';
  const showOldOnHolster = fromWeaponId !== 'gauntlets';
  const showNewOnHolster = toWeaponId !== 'gauntlets';
  const maxDip =
    WEAPON_PHYSICS_PROFILES[toWeaponId].swapCatchDipPx *
    (isCrimsonLightning ? GLOW_SWAP_HERESY_DIP_SCALE : 1);

  if (u >= 1) {
    return {
      phase: 'done',
      durationMs,
      progress: 1,
      oldWeaponAlpha: 0,
      newWeaponAlpha: 1,
      holsterOldAlpha: showOldOnHolster ? 1 : 0,
      holsterNewAlpha: 0,
      stanceBlendT: 1,
      glowIntensity: 0,
      catchDipPx: 0,
      isCrimsonLightning,
    };
  }

  if (u < 0.25) {
    const t = u / 0.25;
    return {
      phase: 'dissolve_old',
      durationMs,
      progress: u,
      oldWeaponAlpha: 1 - t,
      newWeaponAlpha: 0,
      holsterOldAlpha: showOldOnHolster ? t : 0,
      holsterNewAlpha: showNewOnHolster ? 1 - t : 0,
      stanceBlendT: 0,
      glowIntensity: 0.35 + 0.65 * t,
      catchDipPx: 0,
      isCrimsonLightning,
    };
  }

  if (u < 0.6) {
    const t = (u - 0.25) / 0.35;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5;
    return {
      phase: 'stance_interp',
      durationMs,
      progress: u,
      oldWeaponAlpha: 0,
      newWeaponAlpha: 0,
      holsterOldAlpha: showOldOnHolster ? 1 : 0,
      holsterNewAlpha: 0,
      stanceBlendT: ease,
      glowIntensity: 1,
      catchDipPx: 0,
      isCrimsonLightning,
    };
  }

  if (u < 0.85) {
    const t = (u - 0.6) / 0.25;
    return {
      phase: 'materialize_new',
      durationMs,
      progress: u,
      oldWeaponAlpha: 0,
      newWeaponAlpha: t,
      holsterOldAlpha: showOldOnHolster ? 1 : 0,
      holsterNewAlpha: 0,
      stanceBlendT: 1,
      glowIntensity: 1 - 0.45 * t,
      catchDipPx: maxDip * t * t,
      isCrimsonLightning,
    };
  }

  const t = (u - 0.85) / 0.15;
  const damp = (1 - t) * (1 - t);
  return {
    phase: 'settle',
    durationMs,
    progress: u,
    oldWeaponAlpha: 0,
    newWeaponAlpha: 1,
    holsterOldAlpha: showOldOnHolster ? 1 : 0,
    holsterNewAlpha: 0,
    stanceBlendT: 1,
    glowIntensity: 0.55 * (1 - t),
    catchDipPx: maxDip * damp,
    isCrimsonLightning,
  };
}

export interface PopulatePhysicsTelemetryInput {
  readonly simDtMs: number;
  readonly physicsMs: number;
  readonly heroArch: SkeletonArchetypeId;
  readonly targetArch: SkeletonArchetypeId;
  readonly heroMassKg: number;
  readonly targetMassKg: number;
  readonly heroWeaponId: WeaponId;
  readonly targetWeaponId: WeaponId | null;
  readonly heroX: number;
  readonly heroY: number;
  readonly prevHeroX: number;
  readonly prevHeroY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly prevTargetX: number;
  readonly prevTargetY: number;
  readonly heroLandingEk: number;
  readonly targetLandingEk: number;
  readonly activeWhipLagMs: number;
  readonly activeOvershootRad: number;
  readonly activeCatchDipPx: number;
  readonly holsterSwayPx: number;
  readonly frameViolations: readonly AnatomyViolation[];
  readonly injectedViolations: readonly AnatomyViolation[];
}

export function populatePhysicsTelemetryFrame(
  out: PhysicsTelemetryFrame,
  input: PopulatePhysicsTelemetryInput,
): void {
  const dtSec = input.simDtMs > 0 ? input.simDtMs / 1000 : 0;
  out.hero.archetypeId = input.heroArch;
  out.hero.totalMassKg = input.heroMassKg;
  out.hero.x = input.heroX;
  out.hero.y = input.heroY;
  out.hero.vx = dtSec > 0 ? (input.heroX - input.prevHeroX) / dtSec : 0;
  out.hero.vy = dtSec > 0 ? (input.heroY - input.prevHeroY) / dtSec : 0;
  out.hero.landingEk = input.heroLandingEk;
  out.hero.idleCarrySagPx = computeIdleCarrySagPx(input.heroMassKg, input.heroWeaponId);
  out.hero.activeWhipLagMs = input.activeWhipLagMs;
  out.hero.activeOvershootRad = input.activeOvershootRad;
  out.hero.activeCatchDipPx = input.activeCatchDipPx;
  out.hero.holsterSwayPx = input.holsterSwayPx;

  out.target.archetypeId = input.targetArch;
  out.target.totalMassKg = input.targetMassKg;
  out.target.x = input.targetX;
  out.target.y = input.targetY;
  out.target.vx = dtSec > 0 ? (input.targetX - input.prevTargetX) / dtSec : 0;
  out.target.vy = dtSec > 0 ? (input.targetY - input.prevTargetY) / dtSec : 0;
  out.target.landingEk = input.targetLandingEk;
  out.target.idleCarrySagPx = input.targetWeaponId
    ? computeIdleCarrySagPx(input.targetMassKg, input.targetWeaponId)
    : 0;
  out.target.activeWhipLagMs = 0;
  out.target.activeOvershootRad = 0;
  out.target.activeCatchDipPx = 0;
  out.target.holsterSwayPx = 0;

  out.violations.length = 0;
  for (let i = 0; i < input.frameViolations.length; i += 1) {
    const v = input.frameViolations[i];
    if (v) out.violations.push(v);
  }
  for (let i = 0; i < input.injectedViolations.length; i += 1) {
    const v = input.injectedViolations[i];
    if (v) out.violations.push(v);
  }
  out.violationCount = out.violations.length;
  out.physicsMs = input.physicsMs;
}

export function computeHolsterStrapSwayPx(
  elapsedMs: number,
  velocityX: number,
  massKg: number,
): number {
  const safeMs = Math.max(0, sanitizeFinite(elapsedMs, 0));
  const safeVx = sanitizeFinite(velocityX, 0);
  const safeMass = Math.max(0, sanitizeFinite(massKg, 1.8));
  const massFactor = clamp(0.65 + (safeMass / 8.5) * 0.35, 0.5, 1);
  const velDrag = clamp(-safeVx / 140, -1.35, 1.35) * massFactor;
  const idleBreathe = Math.sin((safeMs / 1000) * TAU * 1.1) * (0.4 + 0.25 * massFactor);
  return clamp(velDrag + idleBreathe, -HOLSTER_STRAP_SWAY_MAX_PX, HOLSTER_STRAP_SWAY_MAX_PX);
}
