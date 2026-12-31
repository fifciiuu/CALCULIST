import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { unwrapClipWristNeutral } from './greatsword_flourish_clip.ts';
import { SPEAR_CRIT_CLIP, SPEAR_IDLE_ANGLE_RAD } from './spear_clips.ts';
import { spearKf } from './spear_flourish_clip.ts';

export const SPEAR_HERESY_DURATION_MS = 5200;
export const SPEAR_HERESY_PREFIX_END_MS = 696;
export const SPEAR_HERESY_SWEEP_CHAMBER_MS = 1025;
export const SPEAR_HERESY_SWEEP_ARC_LAUNCH_MS = 1100;
export const SPEAR_HERESY_HIT3_ABS_MS = 1140;
export const SPEAR_HERESY_BACKHOP_START_MS = 1300;
export const SPEAR_HERESY_BACKHOP_END_MS = 1820;
export const SPEAR_HERESY_GLINT_START_MS = 2140;
export const SPEAR_HERESY_GLINT_END_MS = 2520;
export const SPEAR_HERESY_SCRAMBLE_START_MS = 2360;
export const SPEAR_HERESY_SCRAMBLE_DURATION_MS = 720;
export const SPEAR_HERESY_GUARD_START_MS = 3080;
export const SPEAR_HERESY_GUARD_DURATION_MS = 120;
export const SPEAR_HERESY_THROW_RELEASE_MS = 2690;
export const SPEAR_HERESY_HIT4_ABS_MS = 3190;
export const SPEAR_HERESY_FLIGHT_DURATION_MS = SPEAR_HERESY_HIT4_ABS_MS - SPEAR_HERESY_THROW_RELEASE_MS;
export const SPEAR_HERESY_RECALL_START_MS = 3890;
export const SPEAR_HERESY_RECALL_DURATION_MS = 110;
export const SPEAR_HERESY_RECALL_MID_MS = SPEAR_HERESY_RECALL_START_MS + 55;
export const SPEAR_HERESY_RECALL_END_MS = SPEAR_HERESY_RECALL_START_MS + SPEAR_HERESY_RECALL_DURATION_MS;
export const SPEAR_HERESY_CATCH_DIP_PEAK_MS = 4015;
export const SPEAR_HERESY_CATCH_DIP_END_MS = 4145;
export const SPEAR_HERESY_BRACE_END_MS = 4350;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_SH_Y = 1.2;
const TAU = Math.PI * 2;

function wrapRad(a: number): number {
  let v = a;
  while (v > Math.PI) v -= TAU;
  while (v <= -Math.PI) v += TAU;
  return v;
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
  const phi = Math.atan2(
    HUMANOID_FORE_ARM * Math.sin(flex),
    HUMANOID_UPPER_ARM + HUMANOID_FORE_ARM * Math.cos(flex),
  );
  return Math.PI * 0.5 - (targetAng - phi + flex);
}

interface SpearDualHandKfInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly px: number;
  readonly py: number;
  readonly offX: number;
  readonly offY: number;
  readonly angleRad: number;
  readonly gripShiftPx?: number | undefined;
  readonly singleHand?: boolean | undefined;
  readonly perspective?: WeaponPerspectiveState | undefined;
  readonly trail?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly cloth: number;
}

// Continuous explicit dual-hand builder enforcing <= 0.22 rad wrist lock & zero undefined->defined hand snaps
function spearDualKf(k: SpearDualHandKfInput): WeaponAnimKeyframe {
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
    offHandLocalX: k.offX,
    offHandLocalY: k.offY,
    weaponAngleRad: k.angleRad,
    wristNeutralOffsetRad: wrapRad(k.angleRad - foreAxis),
    gripMainDist: k.gripShiftPx ?? 0,
    gripOffDist: k.singleHand === true ? null : 10.5,
    handSlide: 0,
    perspectiveState: k.perspective ?? 'profile',
    trailActive: k.trail === true,
    singleHandWeapon: k.singleHand === true,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: true,
    allowFullExtension: fullExt,
    clothSwayBias: k.cloth,
  };
}

function withExplicitRailOffHand(kf: WeaponAnimKeyframe): WeaponAnimKeyframe {
  const dist = (kf.gripOffDist ?? 11.0) + kf.handSlide;
  return {
    ...kf,
    offHandLocalX: kf.weaponPivotLocalX + Math.cos(kf.weaponAngleRad) * dist,
    offHandLocalY: kf.weaponPivotLocalY + Math.sin(kf.weaponAngleRad) * dist,
  };
}

const SPEAR_CRIT_PREFIX_KEYFRAMES = SPEAR_CRIT_CLIP.keyframes.filter(
  (kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS,
);
const PREFIX_TAIL_KF = SPEAR_CRIT_PREFIX_KEYFRAMES[SPEAR_CRIT_PREFIX_KEYFRAMES.length - 1]!;
const PREFIX_TAIL_DIST = (PREFIX_TAIL_KF.gripOffDist ?? 11.0) + PREFIX_TAIL_KF.handSlide;
const PREFIX_TAIL_OFF_X = PREFIX_TAIL_KF.weaponPivotLocalX + Math.cos(PREFIX_TAIL_KF.weaponAngleRad) * PREFIX_TAIL_DIST;
const PREFIX_TAIL_OFF_Y = PREFIX_TAIL_KF.weaponPivotLocalY + Math.sin(PREFIX_TAIL_KF.weaponAngleRad) * PREFIX_TAIL_DIST;

const SPEAR_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  spearDualKf({
    tMs: 700, phase: 'anticipation', easing: 'linear',
    rootOffsetX: PREFIX_TAIL_KF.rootOffsetX, pelvisDropPx: PREFIX_TAIL_KF.pelvisDropPx,
    torsoLeanRad: PREFIX_TAIL_KF.torsoLeanRad, headNodRad: PREFIX_TAIL_KF.headNodRad,
    px: PREFIX_TAIL_KF.weaponPivotLocalX, py: PREFIX_TAIL_KF.weaponPivotLocalY,
    offX: PREFIX_TAIL_OFF_X, offY: PREFIX_TAIL_OFF_Y,
    angleRad: PREFIX_TAIL_KF.weaponAngleRad, gripShiftPx: 0, cloth: -1.9,
  }),
  spearDualKf({
    tMs: 760, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 2.0, pelvisDropPx: 3.3, torsoLeanRad: 0.12, headNodRad: 0.03,
    px: 8.2, py: -21.6, offX: 17.2, offY: -22.2, angleRad: -0.07, gripShiftPx: 4.5,
    perspective: 'horizontal_forehand', cloth: -0.5,
  }),
  spearDualKf({
    tMs: 845, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.5, pelvisDropPx: 3.8, torsoLeanRad: -0.05, headNodRad: -0.02,
    px: 4.6, py: -18.4, offX: 6.2, offY: -17.6, angleRad: 0.05, gripShiftPx: 8.0,
    perspective: 'horizontal_forehand', cloth: 0.8,
  }),
  spearDualKf({
    tMs: 935, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -2.2, pelvisDropPx: 4.2, torsoLeanRad: -0.18, headNodRad: -0.05,
    px: 2.2, py: -16.8, offX: -3.6, offY: -15.4, angleRad: 0.14, gripShiftPx: 9.5,
    perspective: 'horizontal_forehand', cloth: 1.7,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_SWEEP_CHAMBER_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -3.2, pelvisDropPx: 4.5, torsoLeanRad: -0.24, headNodRad: -0.07,
    px: 1.4, py: -16.6, offX: -7.8, offY: -14.8, angleRad: 0.18, gripShiftPx: 10.0,
    perspective: 'horizontal_forehand', cloth: 2.3,
  }),
  spearDualKf({
    tMs: 1068, phase: 'swingArc', easing: 'easeInQuad',
    rootOffsetX: -0.4, pelvisDropPx: 4.0, torsoLeanRad: -0.02, headNodRad: 0.0,
    px: 3.8, py: -19.0, offX: -0.6, offY: -17.4, angleRad: 0.12, gripShiftPx: 9.0,
    perspective: 'horizontal_forehand', trail: true, cloth: 0.6,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_SWEEP_ARC_LAUNCH_MS, phase: 'swingArc', easing: 'linear',
    rootOffsetX: 2.4, pelvisDropPx: 3.5, torsoLeanRad: 0.18, headNodRad: 0.04,
    px: 6.4, py: -23.6, offX: 8.8, offY: -23.8, angleRad: -0.02, gripShiftPx: 6.5,
    perspective: 'horizontal_forehand', trail: true, cloth: -1.4,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_HIT3_ABS_MS, phase: 'contact', easing: 'linear',
    rootOffsetX: 5.2, pelvisDropPx: 3.3, torsoLeanRad: 0.34, headNodRad: 0.09,
    px: 10.2, py: -24.8, offX: 19.6, offY: -25.6, angleRad: -0.09, gripShiftPx: 3.0,
    perspective: 'horizontal_forehand', trail: true, cloth: -3.0,
  }),
  spearDualKf({
    tMs: 1220, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 4.4, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.07,
    px: 8.6, py: -25.6, offX: 18.0, offY: -27.5, angleRad: -0.2, gripShiftPx: 1.5,
    perspective: 'horizontal_forehand', trail: false, cloth: -2.0,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_BACKHOP_START_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: -0.2, pelvisDropPx: 4.2, torsoLeanRad: 0.14, headNodRad: 0.04,
    px: 2.2, py: -21.8, offX: 12.2, offY: -24.0, angleRad: -0.22, gripShiftPx: 0.5, cloth: 0.8,
  }),
  spearDualKf({
    tMs: 1400, phase: 'backHop', easing: 'easeOutQuad',
    rootOffsetX: -0.6, pelvisDropPx: 2.6, torsoLeanRad: 0.1, headNodRad: 0.02,
    px: 1.8, py: -23.0, offX: 11.8, offY: -25.5, angleRad: -0.24, gripShiftPx: 0.5, cloth: 1.8,
  }),
  spearDualKf({
    tMs: 1620, phase: 'backHop', easing: 'linear',
    rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.06, headNodRad: 0.01,
    px: 1.4, py: -23.6, offX: 11.4, offY: -26.2, angleRad: -0.25, gripShiftPx: 0.5, cloth: 2.2,
  }),
  spearDualKf({
    tMs: 1750, phase: 'land', easing: 'easeOutQuad',
    rootOffsetX: -0.2, pelvisDropPx: 4.0, torsoLeanRad: 0.1, headNodRad: 0.03,
    px: 1.2, py: -22.8, offX: 11.2, offY: -25.4, angleRad: -0.25, gripShiftPx: 1.0, cloth: 0.9,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_BACKHOP_END_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: 0.04, headNodRad: 0.02,
    px: 0.4, py: -24.8, offX: 10.4, offY: -27.5, angleRad: -0.26, gripShiftPx: 2.5,
    singleHand: true, cloth: 0.6,
  }),
  spearDualKf({
    tMs: 1920, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.4, pelvisDropPx: 3.1, torsoLeanRad: -0.06, headNodRad: 0.03,
    px: -3.2, py: -30.2, offX: 13.0, offY: -28.8, angleRad: -0.35, gripShiftPx: 6.0,
    singleHand: true, cloth: 1.0,
  }),
  spearDualKf({
    tMs: 2030, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.8, pelvisDropPx: 3.0, torsoLeanRad: -0.16, headNodRad: 0.05,
    px: -6.0, py: -34.8, offX: 14.8, offY: -29.8, angleRad: -0.44, gripShiftPx: 8.8,
    singleHand: true, cloth: 1.4,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_GLINT_START_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.1, pelvisDropPx: 3.2, torsoLeanRad: -0.22, headNodRad: 0.06,
    px: -6.8, py: -38.4, offX: 15.6, offY: -30.2, angleRad: -0.5, gripShiftPx: 8.5,
    singleHand: true, cloth: 1.7,
  }),
  spearDualKf({
    tMs: 2360, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.3, pelvisDropPx: 3.5, torsoLeanRad: -0.24, headNodRad: 0.07,
    px: -7.1, py: -38.6, offX: 15.8, offY: -30.4, angleRad: -0.51, gripShiftPx: 8.5,
    singleHand: true, cloth: 1.9,
  }),
  spearDualKf({
    tMs: 2580, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.4, pelvisDropPx: 3.6, torsoLeanRad: -0.25, headNodRad: 0.07,
    px: -7.3, py: -38.6, offX: 15.8, offY: -30.4, angleRad: -0.51, gripShiftPx: 8.5,
    singleHand: true, cloth: 2.0,
  }),
  spearDualKf({
    tMs: 2638, phase: 'swingArc', easing: 'easeInQuad',
    rootOffsetX: 1.0, pelvisDropPx: 2.9, torsoLeanRad: 0.08, headNodRad: 0.03,
    px: 1.2, py: -37.8, offX: 10.4, offY: -27.2, angleRad: -0.49, gripShiftPx: 9.2,
    singleHand: true, perspective: 'thrust_lunge', cloth: -0.9,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_THROW_RELEASE_MS, phase: 'contact', easing: 'linear',
    rootOffsetX: 3.8, pelvisDropPx: 3.2, torsoLeanRad: 0.34, headNodRad: 0.08,
    px: 9.8, py: -33.2, offX: 7.4, offY: -16.6, angleRad: -0.48, gripShiftPx: 10.0,
    singleHand: true, perspective: 'thrust_lunge', cloth: -2.6,
  }),
  spearDualKf({
    tMs: 2755, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 3.6, pelvisDropPx: 3.3, torsoLeanRad: 0.3, headNodRad: 0.07,
    px: 10.2, py: -27.6, offX: 7.8, offY: -17.4, angleRad: -0.34, gripShiftPx: 0,
    singleHand: true, cloth: -2.1,
  }),
  spearDualKf({
    tMs: 2840, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 2.8, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.06,
    px: 9.2, py: -25.2, offX: 8.6, offY: -19.8, angleRad: -0.28, gripShiftPx: 0,
    singleHand: true, cloth: -1.6,
  }),
  spearDualKf({
    tMs: 3040, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0.4, pelvisDropPx: 2.4, torsoLeanRad: 0.14, headNodRad: 0.03,
    px: 5.4, py: -23.6, offX: 10.8, offY: -25.2, angleRad: -0.24, gripShiftPx: 0,
    singleHand: true, fullExt: false, cloth: 0.2,
  }),
  spearDualKf({
    tMs: 3640, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0.2, pelvisDropPx: 2.4, torsoLeanRad: 0.12, headNodRad: 0.02,
    px: 5.2, py: -24.0, offX: 11.0, offY: -25.6, angleRad: -0.24, gripShiftPx: 0,
    singleHand: true, fullExt: false, cloth: 0.3,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_RECALL_START_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.2, pelvisDropPx: 2.2, torsoLeanRad: 0.04, headNodRad: 0.0,
    px: 4.8, py: -29.2, offX: 13.0, offY: -31.8, angleRad: -0.3, gripShiftPx: 4.0, cloth: 0.7,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_RECALL_MID_MS, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -0.2, pelvisDropPx: 2.2, torsoLeanRad: 0.04, headNodRad: 0.0,
    px: 4.8, py: -29.2, offX: 13.0, offY: -31.8, angleRad: -0.3, gripShiftPx: 4.0, cloth: 0.7,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_CATCH_DIP_PEAK_MS, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: 0.2, pelvisDropPx: 7.7, torsoLeanRad: 0.18, headNodRad: 0.08,
    px: 4.6, py: -23.7, offX: 12.8, offY: -26.3, angleRad: -0.3, gripShiftPx: 3.5, cloth: -1.1,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_CATCH_DIP_END_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: 0.1, pelvisDropPx: 3.2, torsoLeanRad: 0.13, headNodRad: 0.04,
    px: 4.0, py: -25.4, offX: 12.8, offY: -27.8, angleRad: -0.27, gripShiftPx: 2.2, cloth: -0.3,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_BRACE_END_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0.3, pelvisDropPx: 2.3, torsoLeanRad: 0.11, headNodRad: 0.03,
    px: 2.6, py: -24.4, offX: 12.6, offY: -27.2, angleRad: -0.27, gripShiftPx: 0.8, fullExt: false, cloth: 0.1,
  }),
  withExplicitRailOffHand(spearKf({
    tMs: 4680, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.1,
    torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72,
    handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  })),
  withExplicitRailOffHand(spearKf({
    tMs: SPEAR_HERESY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0,
    torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72,
    handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  })),
];

export const SPEAR_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'spear_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: SPEAR_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  hitSlashStyles: ['spear_thrust', 'spear_thrust', 'spear_broadside_sweep', null],
  slashCues: [
    {
      tMs: SPEAR_HERESY_SWEEP_ARC_LAUNCH_MS,
      style: 'spear_broadside_sweep',
      hitIndex: 2,
      radiusScale: 1.04,
      maxLifeMs: 145,
      offsetY: 0,
      anchorMode: 'hand_main',
    },
  ],
  defenderCues: [
    {
      tMs: SPEAR_HERESY_SCRAMBLE_START_MS,
      durationMs: SPEAR_HERESY_SCRAMBLE_DURATION_MS,
      kind: 'scramble_rise',
      hitIndex: 3,
      pressForce: 1.0,
      targetSocket: 'torso',
    },
    {
      tMs: SPEAR_HERESY_GUARD_START_MS,
      durationMs: SPEAR_HERESY_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 3,
      pressForce: 0,
      targetSocket: 'torso',
    },
  ],
  glintWindows: [
    {
      startMs: SPEAR_HERESY_GLINT_START_MS,
      endMs: SPEAR_HERESY_GLINT_END_MS,
      airPullIntervalMs: 34,
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 140, laneT: 0, easing: 'easeInQuad' },
      { tMs: 380, laneT: 1, easing: 'easeOutQuad' },
      { tMs: SPEAR_HERESY_BACKHOP_START_MS, laneT: 1, easing: 'linear' },
      { tMs: SPEAR_HERESY_BACKHOP_END_MS, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: SPEAR_HERESY_DURATION_MS, laneT: 0, yOffsetPx: 0, easing: 'linear' },
    ],
  },
  keyframes: unwrapClipWristNeutral([
    ...SPEAR_CRIT_PREFIX_KEYFRAMES,
    ...SPEAR_HERESY_FINALE_KEYFRAMES,
  ]),
};
