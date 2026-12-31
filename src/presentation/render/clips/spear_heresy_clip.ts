import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { unwrapClipWristNeutral } from './greatsword_flourish_clip.ts';
import { SPEAR_CRIT_CLIP, SPEAR_IDLE_ANGLE_RAD } from './spear_clips.ts';
import { spearKf } from './spear_flourish_clip.ts';

export const SPEAR_HERESY_DURATION_MS = 4920;
export const SPEAR_HERESY_PREFIX_END_MS = 696;
export const SPEAR_HERESY_HIT3_ABS_MS = 1130;
export const SPEAR_HERESY_BACKHOP_START_MS = 1310;
export const SPEAR_HERESY_BACKHOP_END_MS = 1850;
export const SPEAR_HERESY_SCRAMBLE_START_MS = 1700;
export const SPEAR_HERESY_SCRAMBLE_DURATION_MS = 720;
export const SPEAR_HERESY_GUARD_START_MS = 2420;
export const SPEAR_HERESY_GUARD_DURATION_MS = 320;
export const SPEAR_HERESY_GLINT_START_MS = 2080;
export const SPEAR_HERESY_GLINT_END_MS = 2420;
export const SPEAR_HERESY_THROW_RELEASE_MS = 2560;
export const SPEAR_HERESY_HIT4_ABS_MS = 2740;
export const SPEAR_HERESY_RECALL_START_MS = 3600;
export const SPEAR_HERESY_RECALL_DURATION_MS = 110;
export const SPEAR_HERESY_RECALL_MID_MS = SPEAR_HERESY_RECALL_START_MS + 55;
export const SPEAR_HERESY_RECALL_END_MS = SPEAR_HERESY_RECALL_START_MS + SPEAR_HERESY_RECALL_DURATION_MS;
export const SPEAR_HERESY_CATCH_DIP_PEAK_MS = 3725;
export const SPEAR_HERESY_CATCH_DIP_END_MS = 3855;
export const SPEAR_HERESY_BRACE_END_MS = 4060;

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
  readonly perspective?: WeaponPerspectiveState | undefined;
  readonly trail?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly cloth: number;
}

// Computes exact wristNeutralOffsetRad for strict <= 0.22 rad wrist lock on overhead sight, throw & catch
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
    gripOffDist: 10.5,
    handSlide: 0,
    perspectiveState: k.perspective ?? 'profile',
    trailActive: k.trail === true,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: true,
    allowFullExtension: fullExt,
    clothSwayBias: k.cloth,
  };
}

const SPEAR_CRIT_PREFIX_KEYFRAMES = SPEAR_CRIT_CLIP.keyframes.filter(
  (kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS,
);

const SPEAR_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  spearKf({
    tMs: 740, phase: 'anticipation', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 3.1,
    torsoLeanRad: 0.12, headNodRad: 0.03, weaponAngleRad: -0.18, elbowFlexRad: 1.24,
    handSlide: 1.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.3,
  }),
  spearKf({
    tMs: 880, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -2.2, pelvisDropPx: 3.8,
    torsoLeanRad: -0.18, headNodRad: -0.05, weaponAngleRad: -0.52, elbowFlexRad: 2.18,
    handSlide: 3.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.6,
  }),
  spearKf({
    tMs: 1010, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.8, pelvisDropPx: 4.1,
    torsoLeanRad: -0.22, headNodRad: -0.06, weaponAngleRad: -0.58, elbowFlexRad: 2.22,
    handSlide: 3.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.0,
  }),
  spearKf({
    tMs: 1085, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.4, pelvisDropPx: 3.5,
    torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: -0.1, elbowFlexRad: 1.04,
    handSlide: 0.0, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -1.6,
  }),
  spearKf({
    tMs: SPEAR_HERESY_HIT3_ABS_MS, phase: 'contact', easing: 'linear', rootOffsetX: 5.2, pelvisDropPx: 3.3,
    torsoLeanRad: 0.34, headNodRad: 0.09, weaponAngleRad: 0.12, elbowFlexRad: 0.28,
    handSlide: -2.6, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -3.0,
  }),
  spearKf({
    tMs: 1195, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.6, pelvisDropPx: 3.4,
    torsoLeanRad: 0.3, headNodRad: 0.08, weaponAngleRad: 0.14, elbowFlexRad: 0.42,
    handSlide: -2.2, perspectiveState: 'horizontal_forehand', trailActive: false, clothSwayBias: -2.2,
  }),
  spearKf({
    tMs: SPEAR_HERESY_BACKHOP_START_MS, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 4.4,
    torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.22, elbowFlexRad: 1.82,
    handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8,
  }),
  spearKf({
    tMs: 1390, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.8,
    torsoLeanRad: 0.1, headNodRad: 0.02, weaponAngleRad: -0.25, elbowFlexRad: 1.8,
    handSlide: 0.3, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.8,
  }),
  spearKf({
    tMs: 1620, phase: 'backHop', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.0,
    torsoLeanRad: 0.06, headNodRad: 0.01, weaponAngleRad: -0.26, elbowFlexRad: 1.78,
    handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.2,
  }),
  spearKf({
    tMs: 1760, phase: 'land', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 4.2,
    torsoLeanRad: 0.12, headNodRad: 0.03, weaponAngleRad: -0.24, elbowFlexRad: 1.76,
    handSlide: 0.1, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_BACKHOP_END_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 3.1, torsoLeanRad: -0.02, headNodRad: 0.02,
    px: -2.0, py: -27.2, offX: 9.2, offY: -29.8, angleRad: -0.22, gripShiftPx: 4.5, cloth: 0.6,
  }),
  spearDualKf({
    tMs: 1935, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.4, pelvisDropPx: 3.0, torsoLeanRad: -0.11, headNodRad: 0.05,
    px: -4.8, py: -31.8, offX: 10.6, offY: -34.2, angleRad: -0.15, gripShiftPx: 7.5, cloth: 1.0,
  }),
  spearDualKf({
    tMs: 2020, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.8, pelvisDropPx: 3.0, torsoLeanRad: -0.2, headNodRad: 0.08,
    px: -7.2, py: -35.6, offX: 11.6, offY: -37.2, angleRad: -0.09, gripShiftPx: 10.0, cloth: 1.4,
  }),
  spearDualKf({
    tMs: 2260, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.1, pelvisDropPx: 3.3, torsoLeanRad: -0.23, headNodRad: 0.09,
    px: -7.6, py: -35.8, offX: 11.8, offY: -37.6, angleRad: -0.09, gripShiftPx: 10.5, cloth: 1.7,
  }),
  spearDualKf({
    tMs: 2450, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.2, pelvisDropPx: 3.4, torsoLeanRad: -0.24, headNodRad: 0.09,
    px: -7.8, py: -35.8, offX: 11.8, offY: -37.6, angleRad: -0.09, gripShiftPx: 10.5, cloth: 1.8,
  }),
  spearDualKf({
    tMs: 2510, phase: 'swingArc', easing: 'easeInQuad',
    rootOffsetX: 0.8, pelvisDropPx: 2.8, torsoLeanRad: 0.08, headNodRad: 0.04,
    px: 2.2, py: -36.6, offX: 12.2, offY: -38.6, angleRad: -0.2, gripShiftPx: 10.0,
    perspective: 'thrust_lunge', trail: false, cloth: -0.8,
  }),
  spearDualKf({
    tMs: SPEAR_HERESY_THROW_RELEASE_MS, phase: 'contact', easing: 'linear',
    rootOffsetX: 3.8, pelvisDropPx: 3.2, torsoLeanRad: 0.34, headNodRad: 0.08,
    px: 9.8, py: -31.2, offX: 14.2, offY: -32.2, angleRad: -0.22, gripShiftPx: 10.0,
    perspective: 'thrust_lunge', trail: false, cloth: -2.6,
  }),
  spearDualKf({
    tMs: 2615, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 3.6, pelvisDropPx: 3.3, torsoLeanRad: 0.31, headNodRad: 0.07,
    px: 10.0, py: -29.0, offX: 12.6, offY: -26.8, angleRad: -0.2, gripShiftPx: 0, cloth: -2.2,
  }),
  spearDualKf({
    tMs: 2660, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 3.4, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.06,
    px: 10.2, py: -27.2, offX: 11.4, offY: -24.2, angleRad: -0.18, gripShiftPx: 0, cloth: -1.8,
  }),
  spearDualKf({
    tMs: 2860, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0.4, pelvisDropPx: 2.5, torsoLeanRad: 0.14, headNodRad: 0.03,
    px: 5.4, py: -23.8, offX: 10.8, offY: -25.4, angleRad: -0.22, gripShiftPx: 0, fullExt: false, cloth: 0.2,
  }),
  spearDualKf({
    tMs: 3360, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0.2, pelvisDropPx: 2.4, torsoLeanRad: 0.12, headNodRad: 0.02,
    px: 5.2, py: -24.2, offX: 11.0, offY: -25.8, angleRad: -0.22, gripShiftPx: 0, fullExt: false, cloth: 0.3,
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
  spearKf({
    tMs: 4380, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.1,
    torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72,
    handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  }),
  spearKf({
    tMs: SPEAR_HERESY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0,
    torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72,
    handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  }),
];

export const SPEAR_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'spear_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: SPEAR_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  hitSlashStyles: ['spear_thrust', 'spear_thrust', 'spear_broadside_sweep', null],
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
