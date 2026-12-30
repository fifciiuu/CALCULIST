import type { WeaponAnimClip, WeaponAnimKeyframe } from '../anim_clip.ts';
import {
  GREATSWORD_CRIT_CLIP,
  GREATSWORD_CRIT_GUARD_DURATION_MS,
  GREATSWORD_CRIT_GUARD_START_MS,
  GREATSWORD_IDLE_ANGLE_RAD,
  GREATSWORD_IDLE_PX,
  GREATSWORD_IDLE_PY,
} from './greatsword_clips.ts';
import {
  gsIdleGuardKf,
  gsPoseKf,
  unwrapClipWristNeutral,
} from './greatsword_flourish_clip.ts';

export const GREATSWORD_HERESY_DURATION_MS = 4620;
export const GREATSWORD_HERESY_PREFIX_END_MS = 2060;
export const GREATSWORD_HERESY_HIT2_ABS_MS = 1500;
export const GREATSWORD_HERESY_PRY_START_MS = 2060;
export const GREATSWORD_HERESY_PRY_END_MS = 2150;
export const GREATSWORD_HERESY_STEPBACK_START_MS = 2120;
export const GREATSWORD_HERESY_STEPBACK_END_MS = 2475;
export const GREATSWORD_HERESY_SCRAMBLE_START_MS = 2080;
export const GREATSWORD_HERESY_SCRAMBLE_DURATION_MS = 700;
export const GREATSWORD_HERESY_BRACE_START_MS = 2780;
export const GREATSWORD_HERESY_BRACE_DURATION_MS = 185;
export const GREATSWORD_HERESY_GLINT_START_MS = 2470;
export const GREATSWORD_HERESY_GLINT_END_MS = 2795;
export const GREATSWORD_HERESY_WAVE_LAUNCH_MS = 2905;
export const GREATSWORD_HERESY_HIT3_ABS_MS = 2965;
export const GREATSWORD_HERESY_RETREAT_START_MS = 3640;
export const GREATSWORD_HERESY_RETREAT_END_MS = 4480;

const GREATSWORD_CRIT_PREFIX_KEYFRAMES = GREATSWORD_CRIT_CLIP.keyframes.filter(
  (kf) => kf.tMs <= GREATSWORD_HERESY_PREFIX_END_MS,
);

const GREATSWORD_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  gsPoseKf({
    tMs: GREATSWORD_HERESY_PRY_END_MS, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.4, pelvisDropPx: 3.6,
    torsoLeanRad: 0.25, headNodRad: 0.08, px: 11.8, py: -15.8, angleRad: 0.4,
    gripOffDist: -10.8, allowFloorBurial: true, fullExt: true, expressive: true, cloth: -0.9,
  }),
  gsPoseKf({
    tMs: 2220, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 3.0, pelvisDropPx: 2.9,
    torsoLeanRad: 0.17, headNodRad: 0.04, px: 12.2, py: -19.6, angleRad: 0.04,
    gripOffDist: -11.6, fullExt: true, expressive: true, cloth: 0.1,
  }),
  gsPoseKf({
    tMs: 2295, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 2.5,
    torsoLeanRad: 0.12, headNodRad: 0.02, px: 11.8, py: -26.8, angleRad: -0.68,
    gripOffDist: -11.8, fullExt: true, expressive: true, cloth: 0.8,
  }),
  gsPoseKf({
    tMs: 2365, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.4,
    torsoLeanRad: 0.02, headNodRad: -0.01, px: 10.2, py: -32.2, angleRad: -1.36,
    gripOffDist: -11.6, fullExt: true, expressive: true, cloth: 1.2,
  }),
  gsPoseKf({
    tMs: 2425, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.6,
    torsoLeanRad: -0.18, headNodRad: -0.04, px: 2.6, py: -38.6, angleRad: -2.02,
    gripOffDist: -10.2, fullExt: true, expressive: true, cloth: 1.7,
  }),
  gsPoseKf({
    tMs: 2460, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.5,
    torsoLeanRad: -0.1, headNodRad: -0.01, px: 1.2, py: -30.8, angleRad: -2.5,
    gripOffDist: -9.6, fullExt: true, expressive: true, cloth: 1.5,
  }),
  gsPoseKf({
    tMs: 2495, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 3.1,
    torsoLeanRad: 0.12, headNodRad: 0.03, px: -0.6, py: -19.6, angleRad: -3.02,
    gripOffDist: -9.4, fullExt: true, expressive: true, cloth: 1.0,
  }),
  gsPoseKf({
    tMs: 2645, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.9, pelvisDropPx: 3.4,
    torsoLeanRad: 0.15, headNodRad: 0.04, px: -0.9, py: -19.2, angleRad: -3.08,
    gripOffDist: -9.4, fullExt: true, expressive: true, cloth: 1.25,
  }),
  gsPoseKf({
    tMs: 2790, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.1, pelvisDropPx: 3.6,
    torsoLeanRad: 0.17, headNodRad: 0.05, px: -1.0, py: -18.8, angleRad: -3.12,
    gripOffDist: -9.4, fullExt: true, expressive: true, cloth: 1.45,
  }),
  gsPoseKf({
    tMs: 2818, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.5, pelvisDropPx: 2.7,
    torsoLeanRad: -0.06, headNodRad: -0.01, px: 1.2, py: -28.8, angleRad: -2.52,
    gripOffDist: -9.6, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.9,
  }),
  gsPoseKf({
    tMs: 2844, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.6,
    torsoLeanRad: -0.18, headNodRad: -0.04, px: 2.6, py: -37.8, angleRad: -2.02,
    gripOffDist: -10.2, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.8,
  }),
  gsPoseKf({
    tMs: 2866, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 2.4,
    torsoLeanRad: 0.04, headNodRad: 0.0, px: 10.0, py: -31.8, angleRad: -1.34,
    gripOffDist: -11.6, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.6,
  }),
  gsPoseKf({
    tMs: 2886, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 2.4,
    torsoLeanRad: 0.16, headNodRad: 0.04, px: 11.4, py: -25.4, angleRad: -0.58,
    gripOffDist: -11.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.8,
  }),
  gsPoseKf({
    tMs: GREATSWORD_HERESY_WAVE_LAUNCH_MS, phase: 'contact', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 2.6,
    torsoLeanRad: 0.24, headNodRad: 0.06, px: 11.6, py: -19.2, angleRad: 0.04,
    gripOffDist: -11.6, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
  }),
  gsPoseKf({
    tMs: GREATSWORD_HERESY_HIT3_ABS_MS, phase: 'contact', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 2.7,
    torsoLeanRad: 0.25, headNodRad: 0.07, px: 11.5, py: -18.8, angleRad: 0.08,
    gripOffDist: -11.6, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.7,
  }),
  gsPoseKf({
    tMs: 3220, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 2.8,
    torsoLeanRad: 0.24, headNodRad: 0.07, px: 11.2, py: -18.6, angleRad: 0.12,
    gripOffDist: -11.6, perspective: 'horizontal_forehand', fullExt: true, expressive: true, cloth: -1.8,
  }),
  gsPoseKf({
    tMs: 3360, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 2.5,
    torsoLeanRad: 0.14, headNodRad: 0.03, px: 11.6, py: -26.2, angleRad: -0.68,
    gripOffDist: -11.8, fullExt: true, expressive: true, cloth: -0.4,
  }),
  gsPoseKf({
    tMs: 3500, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.4,
    torsoLeanRad: 0.04, headNodRad: 0.0, px: 10.0, py: -32.2, angleRad: -1.36,
    gripOffDist: -11.6, fullExt: true, expressive: true, cloth: 0.6,
  }),
  gsPoseKf({
    tMs: GREATSWORD_HERESY_RETREAT_START_MS, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.6,
    torsoLeanRad: -0.16, headNodRad: -0.03, px: 2.6, py: -38.6, angleRad: -2.02,
    gripOffDist: -10.2, fullExt: true, expressive: true, cloth: 1.5,
  }),
  gsPoseKf({
    tMs: 3860, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.6,
    torsoLeanRad: -0.1, headNodRad: -0.01, px: 1.4, py: -31.8, angleRad: -2.48,
    gripOffDist: -9.6, fullExt: true, expressive: true, cloth: 1.6,
  }),
  gsPoseKf({
    tMs: 4140, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.7,
    torsoLeanRad: 0.08, headNodRad: 0.02, px: -0.8, py: -19.2, angleRad: -3.02,
    gripOffDist: -9.4, fullExt: false, cloth: 1.2,
  }),
  gsPoseKf({
    tMs: GREATSWORD_HERESY_RETREAT_END_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.5,
    torsoLeanRad: 0.11, headNodRad: 0.03, px: GREATSWORD_IDLE_PX - 0.2, py: GREATSWORD_IDLE_PY - 0.3,
    angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.06, gripOffDist: -9.4, fullExt: false, cloth: 0.6,
  }),
  gsIdleGuardKf(GREATSWORD_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const GREATSWORD_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'greatsword_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: GREATSWORD_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  hitSlashStyles: ['greatsword_rising', 'greatsword_overhead', 'greatsword_sweep'],
  defenderCues: [
    {
      tMs: GREATSWORD_CRIT_GUARD_START_MS,
      durationMs: GREATSWORD_CRIT_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 1,
      pressForce: 1.65,
      targetSocket: 'overhead',
    },
    {
      tMs: GREATSWORD_HERESY_SCRAMBLE_START_MS,
      durationMs: GREATSWORD_HERESY_SCRAMBLE_DURATION_MS,
      kind: 'scramble_rise',
      hitIndex: 2,
      pressForce: 1.0,
      targetSocket: 'torso',
    },
    {
      tMs: GREATSWORD_HERESY_BRACE_START_MS,
      durationMs: GREATSWORD_HERESY_BRACE_DURATION_MS,
      kind: 'shield_eyes_brace',
      hitIndex: 2,
      pressForce: 1.4,
      targetSocket: 'torso',
    },
  ],
  glintWindows: [
    {
      startMs: GREATSWORD_HERESY_GLINT_START_MS,
      endMs: GREATSWORD_HERESY_GLINT_END_MS,
      airPullIntervalMs: 36,
    },
  ],
  slashCues: [
    {
      tMs: GREATSWORD_HERESY_WAVE_LAUNCH_MS,
      style: 'greatsword_sweep',
      hitIndex: 2,
      radiusScale: 0.62,
      maxLifeMs: 170,
      offsetY: 0,
      anchorMode: 'hand_main',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 400, laneT: 0, easing: 'easeInQuad' },
      { tMs: 680, laneT: 1, easing: 'easeOutQuad' },
      { tMs: GREATSWORD_HERESY_RETREAT_START_MS, laneT: 1, easing: 'linear' },
      { tMs: GREATSWORD_HERESY_RETREAT_END_MS, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
      { tMs: GREATSWORD_HERESY_DURATION_MS, laneT: 0, yOffsetPx: 0, easing: 'linear' },
    ],
  },
  keyframes: unwrapClipWristNeutral([
    ...GREATSWORD_CRIT_PREFIX_KEYFRAMES,
    ...GREATSWORD_HERESY_FINALE_KEYFRAMES,
  ]),
};
