import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { unwrapClipWristNeutral } from './greatsword_flourish_clip.ts';

export const SPEAR_IDLE_ANGLE_RAD = -0.26;
export const SPEAR_VICTORY_DURATION_MS = 2150;
export const SPEAR_VICTORY_SPIN_START_MS = 180;
export const SPEAR_VICTORY_SPIN_END_MS = 860;
export const SPEAR_VICTORY_PLANT_MS = 1020;
export const SPEAR_VICTORY_PLANT_ANGLE_RAD = -1.42;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_SH_Y = 1.2;
const SPEAR_GUIDE_BASE_DIST = 11.0;
const TAU = Math.PI * 2;
const PLANT_UNWRAPPED_RAD = SPEAR_VICTORY_PLANT_ANGLE_RAD - TAU;
const IDLE_UNWRAPPED_RAD = SPEAR_IDLE_ANGLE_RAD - TAU;

function wrapRad(a: number): number {
  let v = a;
  while (v > Math.PI) v -= TAU;
  while (v <= -Math.PI) v += TAU;
  return v;
}

export interface SpearKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponAngleRad: number;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly gripMainDist?: number | undefined;
  readonly gripOffDist?: number | undefined;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

export interface SpearPoseKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly px: number;
  readonly py: number;
  readonly angleRad: number;
  readonly gripShiftPx: number;
  readonly gripOffDist: number;
  readonly trailActive?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly clothSwayBias: number;
}

function computeHumanoidForeAxis(
  pelvisDropPx: number,
  torsoLeanRad: number,
  px: number,
  py: number,
  allowFullExt: boolean,
): number {
  const pelvisY = -HUMANOID_PELVIS_H + pelvisDropPx;
  const chestX = Math.sin(torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const dx = px - shX;
  const dy = py - shY;
  const minFlex = allowFullExt ? 0.06 : 0.18;
  const maxR = Math.sqrt(
    HUMANOID_UPPER_ARM * HUMANOID_UPPER_ARM +
      HUMANOID_FORE_ARM * HUMANOID_FORE_ARM +
      2 * HUMANOID_UPPER_ARM * HUMANOID_FORE_ARM * Math.cos(minFlex),
  );
  const minR = Math.sqrt(
    HUMANOID_UPPER_ARM * HUMANOID_UPPER_ARM +
      HUMANOID_FORE_ARM * HUMANOID_FORE_ARM +
      2 * HUMANOID_UPPER_ARM * HUMANOID_FORE_ARM * Math.cos(2.45),
  );
  const dist = Math.max(minR, Math.min(maxR, Math.hypot(dx, dy)));
  const targetAng = Math.atan2(dx, dy);
  const cosB = Math.max(
    -1,
    Math.min(
      1,
      (dist * dist - HUMANOID_UPPER_ARM * HUMANOID_UPPER_ARM - HUMANOID_FORE_ARM * HUMANOID_FORE_ARM) /
        (2 * HUMANOID_UPPER_ARM * HUMANOID_FORE_ARM),
    ),
  );
  const flex = Math.acos(cosB);
  const phi = Math.atan2(HUMANOID_FORE_ARM * Math.sin(flex), HUMANOID_UPPER_ARM + HUMANOID_FORE_ARM * Math.cos(flex));
  return Math.PI * 0.5 - (targetAng - phi + flex);
}

// Forward-kinematics polearm builder locking rear hand_main forearm within <= 0.22 rad of shaft axis
export function spearKf(k: SpearKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const foreAxis = wrapRad(k.weaponAngleRad - (k.wristOffsetRad ?? 0));
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.35 ? 2.35 : rawShAng < -1.75 ? -1.75 : rawShAng;
  const effForeAng = shAng + k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  return {
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    weaponPivotLocalX: mainX - k.rootOffsetX,
    weaponPivotLocalY: mainY,
    weaponAngleRad: k.weaponAngleRad,
    wristNeutralOffsetRad: 0,
    gripMainDist: k.gripMainDist ?? 0,
    gripOffDist: k.gripOffDist ?? SPEAR_GUIDE_BASE_DIST,
    handSlide: k.handSlide,
    perspectiveState: k.perspectiveState,
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

function spearSpinKf(k: SpearPoseKeyInput): WeaponAnimKeyframe {
  const fullExt = k.fullExt !== false;
  const foreAxis = computeHumanoidForeAxis(k.pelvisDropPx, k.torsoLeanRad, k.px, k.py, fullExt);
  return {
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    weaponPivotLocalX: k.px,
    weaponPivotLocalY: k.py,
    weaponAngleRad: k.angleRad,
    wristNeutralOffsetRad: wrapRad(k.angleRad - foreAxis),
    gripMainDist: k.gripShiftPx,
    gripOffDist: k.gripOffDist,
    handSlide: 0,
    perspectiveState: 'profile',
    trailActive: k.trailActive === true,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: true,
    allowFullExtension: fullExt,
    clothSwayBias: k.clothSwayBias,
  };
}

export const SPEAR_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'spear_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: SPEAR_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: unwrapClipWristNeutral([
    spearKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, wristOffsetRad: 0.0, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearSpinKf({ tMs: 140, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 0.8, torsoLeanRad: 0.14, headNodRad: 0.0, px: 8.6, py: -33.2, angleRad: -0.78, gripShiftPx: 9.0, gripOffDist: 6.2, clothSwayBias: 0.45 }),
    spearSpinKf({ tMs: 225, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 0.2, torsoLeanRad: 0.16, headNodRad: -0.02, px: 9.1, py: -38.6, angleRad: -1.57, gripShiftPx: 11.0, gripOffDist: 4.2, trailActive: true, clothSwayBias: 0.7 }),
    spearSpinKf({ tMs: 310, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 0.1, torsoLeanRad: 0.16, headNodRad: -0.02, px: 9.0, py: -38.8, angleRad: -2.36, gripShiftPx: 11.0, gripOffDist: 4.4, trailActive: true, clothSwayBias: 0.85 }),
    spearSpinKf({ tMs: 395, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 0.0, torsoLeanRad: 0.16, headNodRad: -0.01, px: 9.2, py: -38.5, angleRad: -3.14, gripShiftPx: 11.0, gripOffDist: 4.4, trailActive: true, clothSwayBias: 0.65 }),
    spearSpinKf({ tMs: 480, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 0.0, torsoLeanRad: 0.16, headNodRad: 0.0, px: 8.9, py: -39.0, angleRad: -3.93, gripShiftPx: 11.0, gripOffDist: 4.4, trailActive: true, clothSwayBias: 0.25 }),
    spearSpinKf({ tMs: 565, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 0.0, torsoLeanRad: 0.16, headNodRad: 0.01, px: 8.5, py: -39.4, angleRad: -4.71, gripShiftPx: 11.0, gripOffDist: 4.4, trailActive: true, clothSwayBias: -0.2 }),
    spearSpinKf({ tMs: 650, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.7, pelvisDropPx: 0.1, torsoLeanRad: 0.16, headNodRad: 0.01, px: 8.4, py: -39.0, angleRad: -5.5, gripShiftPx: 11.0, gripOffDist: 4.4, trailActive: true, clothSwayBias: -0.5 }),
    spearSpinKf({ tMs: 740, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 0.3, torsoLeanRad: 0.15, headNodRad: 0.0, px: 8.4, py: -37.8, angleRad: -6.28, gripShiftPx: 10.2, gripOffDist: 5.2, trailActive: true, clothSwayBias: -0.3 }),
    spearSpinKf({ tMs: 850, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 0.8, torsoLeanRad: 0.14, headNodRad: -0.02, px: 7.4, py: -32.8, angleRad: -7.18, gripShiftPx: 4.8, gripOffDist: 7.2, clothSwayBias: 0.3 }),
    spearKf({ tMs: 940, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 1.1, pelvisDropPx: 1.2, torsoLeanRad: 0.14, headNodRad: -0.02, weaponAngleRad: PLANT_UNWRAPPED_RAD, elbowFlexRad: 2.32, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.55 }),
    spearKf({ tMs: SPEAR_VICTORY_PLANT_MS, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 1.2, pelvisDropPx: 4.3, torsoLeanRad: 0.18, headNodRad: 0.04, weaponAngleRad: PLANT_UNWRAPPED_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.7 }),
    spearKf({ tMs: 1130, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.1, pelvisDropPx: 4.1, torsoLeanRad: 0.17, headNodRad: 0.02, weaponAngleRad: PLANT_UNWRAPPED_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.2 }),
    spearKf({ tMs: 1680, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 4.0, torsoLeanRad: 0.16, headNodRad: 0.01, weaponAngleRad: PLANT_UNWRAPPED_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.25 }),
    spearKf({ tMs: 1830, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.7, pelvisDropPx: 2.6, torsoLeanRad: 0.06, headNodRad: 0.01, weaponAngleRad: -1.16 - TAU, elbowFlexRad: 2.22, wristOffsetRad: -0.1, handSlide: -1.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.4 }),
    spearKf({ tMs: 1990, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 2.2, torsoLeanRad: 0.11, headNodRad: 0.03, weaponAngleRad: -0.68 - TAU, elbowFlexRad: 1.96, wristOffsetRad: -0.04, handSlide: -0.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.3 }),
    spearKf({ tMs: SPEAR_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: IDLE_UNWRAPPED_RAD, elbowFlexRad: 1.72, wristOffsetRad: 0.0, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ]),
};
