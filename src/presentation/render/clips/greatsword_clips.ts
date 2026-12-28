import type { WeaponAnimClip } from '../anim_clip.ts';
import {
  GREATSWORD_IDLE_ANGLE_RAD,
  GREATSWORD_IDLE_GRIP_OFF,
  GREATSWORD_IDLE_PX,
  GREATSWORD_IDLE_PY,
  GREATSWORD_VICTORY_DURATION_MS,
  GREATSWORD_VICTORY_FLOURISH_CLIP,
  GREATSWORD_VICTORY_PLANT_MS,
  GREATSWORD_VICTORY_PLANT_X,
  GREATSWORD_VICTORY_PLANT_Y,
  GREATSWORD_VICTORY_REGRIP_MS,
  GREATSWORD_VICTORY_RELEASE_MS,
  gsIdleGuardKf,
  gsPoseKf,
  unwrapClipWristNeutral,
} from './greatsword_flourish_clip.ts';

export {
  GREATSWORD_IDLE_ANGLE_RAD,
  GREATSWORD_IDLE_GRIP_OFF,
  GREATSWORD_IDLE_PX,
  GREATSWORD_IDLE_PY,
  GREATSWORD_VICTORY_DURATION_MS,
  GREATSWORD_VICTORY_FLOURISH_CLIP,
  GREATSWORD_VICTORY_PLANT_MS,
  GREATSWORD_VICTORY_PLANT_X,
  GREATSWORD_VICTORY_PLANT_Y,
  GREATSWORD_VICTORY_REGRIP_MS,
  GREATSWORD_VICTORY_RELEASE_MS,
};

export const GREATSWORD_BACKLASH_DURATION_MS = 780;
export const GREATSWORD_CRIT_GUARD_START_MS = 1340;
export const GREATSWORD_CRIT_GUARD_DURATION_MS = 160;

export const GREATSWORD_IDLE_CLIP: WeaponAnimClip = {
  id: 'greatsword_idle',
  durationMs: 667,
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'land'),
    gsPoseKf({
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 2.8,
      torsoLeanRad: 0.14, headNodRad: 0.04, px: GREATSWORD_IDLE_PX + 0.1, py: GREATSWORD_IDLE_PY + 0.45,
      angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.015, gripOffDist: GREATSWORD_IDLE_GRIP_OFF, fullExt: false, cloth: 0.48,
    }),
    gsPoseKf({
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.25, pelvisDropPx: 3.1,
      torsoLeanRad: 0.15, headNodRad: 0.045, px: GREATSWORD_IDLE_PX + 0.18, py: GREATSWORD_IDLE_PY + 0.65,
      angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.02, gripOffDist: GREATSWORD_IDLE_GRIP_OFF, fullExt: false, cloth: 0.34,
    }),
    gsPoseKf({
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.55,
      torsoLeanRad: 0.13, headNodRad: 0.035, px: GREATSWORD_IDLE_PX + 0.08, py: GREATSWORD_IDLE_PY + 0.3,
      angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.01, gripOffDist: GREATSWORD_IDLE_GRIP_OFF, fullExt: false, cloth: 0.14,
    }),
    gsIdleGuardKf(667, 'land', 'easeInOutCubic'),
  ]),
};

export const GREATSWORD_NORMAL_CLIP: WeaponAnimClip = {
  id: 'greatsword_normal',
  verdictKey: 'normal',
  durationMs: 1900,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 440, laneT: 0, easing: 'easeInQuad' },
      { tMs: 720, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 1180, laneT: 1, easing: 'linear' },
      { tMs: 1760, laneT: 0, yOffsetPx: -11, easing: 'easeOutQuad' },
      { tMs: 1900, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'dashCarry'),
    gsPoseKf({
      tMs: 440, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.2,
      torsoLeanRad: 0.34, headNodRad: 0.07, px: 0.2, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.04,
      gripOffDist: -9.4, fullExt: false, cloth: -1.7,
    }),
    gsPoseKf({
      tMs: 575, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.4, pelvisDropPx: 3.5,
      torsoLeanRad: 0.39, headNodRad: 0.09, px: 1.1, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 678, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.5, pelvisDropPx: 3.4,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 0.9, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 720, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.7,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -3.2, py: -17.5, angleRad: -2.92,
      gripOffDist: -9.0, fullExt: true, expressive: true, cloth: 0.6,
    }),
    gsPoseKf({
      tMs: 780, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.0, pelvisDropPx: 2.4,
      torsoLeanRad: -0.14, headNodRad: -0.04, px: -4.2, py: -27.2, angleRad: -2.24,
      gripOffDist: -8.2, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.9,
    }),
    gsPoseKf({
      tMs: 825, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 2.6,
      torsoLeanRad: 0.1, headNodRad: 0.02, px: 5.2, py: -26.4, angleRad: -1.16,
      gripOffDist: -8.0, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.4,
    }),
    gsPoseKf({
      tMs: 855, phase: 'swingArc', easing: 'linear', rootOffsetX: 3.6, pelvisDropPx: 2.7,
      torsoLeanRad: 0.22, headNodRad: 0.05, px: 11.2, py: -22.2, angleRad: -0.44,
      gripOffDist: -7.4, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 880, phase: 'contact', easing: 'linear', rootOffsetX: 5.4, pelvisDropPx: 2.6,
      torsoLeanRad: 0.26, headNodRad: 0.07, px: 13.45, py: -19.35, angleRad: 0.06,
      gripOffDist: -7.2, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.8,
    }),
    gsPoseKf({
      tMs: 1010, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 5.2, pelvisDropPx: 3.1,
      torsoLeanRad: 0.3, headNodRad: 0.09, px: 13.3, py: -18.2, angleRad: 0.22,
      gripOffDist: -7.2, perspective: 'horizontal_forehand', fullExt: true, expressive: true, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 1120, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 3.6, pelvisDropPx: 3.2,
      torsoLeanRad: 0.24, headNodRad: 0.07, px: 11.4, py: -19.4, angleRad: 0.02,
      gripOffDist: -7.4, fullExt: true, expressive: true, cloth: -1.1,
    }),
    gsPoseKf({
      tMs: 1210, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 2.8,
      torsoLeanRad: 0.14, headNodRad: 0.04, px: 5.4, py: -24.5, angleRad: -0.95,
      gripOffDist: -7.8, fullExt: true, expressive: true, cloth: 0.3,
    }),
    gsPoseKf({
      tMs: 1410, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.4,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: -2.2, py: -25.0, angleRad: -2.18,
      gripOffDist: -8.6, fullExt: true, expressive: true, cloth: 2.2,
    }),
    gsPoseKf({
      tMs: 1640, phase: 'backHop', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.5,
      torsoLeanRad: 0.11, headNodRad: 0.03, px: -2.5, py: -17.6, angleRad: -3.02,
      gripOffDist: -9.2, fullExt: false, cloth: 1.3,
    }),
    gsPoseKf({
      tMs: 1790, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.6,
      torsoLeanRad: 0.13, headNodRad: 0.035, px: GREATSWORD_IDLE_PX - 0.1, py: GREATSWORD_IDLE_PY - 0.6,
      angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.08, gripOffDist: -9.4, fullExt: false, cloth: 0.6,
    }),
    gsIdleGuardKf(1900, 'land', 'easeOutQuad'),
  ]),
};

export const GREATSWORD_CRIT_CLIP: WeaponAnimClip = {
  id: 'greatsword_crit',
  verdictKey: 'crit',
  durationMs: 3290,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: GREATSWORD_CRIT_GUARD_START_MS,
      durationMs: GREATSWORD_CRIT_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 1,
      pressForce: 1.65,
      targetSocket: 'overhead',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 400, laneT: 0, easing: 'easeInQuad' },
      { tMs: 680, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 2490, laneT: 1, easing: 'linear' },
      { tMs: 3130, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 3290, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'dashCarry'),
    gsPoseKf({
      tMs: 400, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.2,
      torsoLeanRad: 0.34, headNodRad: 0.07, px: 0.2, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.04,
      gripOffDist: -9.4, fullExt: false, cloth: -1.7,
    }),
    gsPoseKf({
      tMs: 536, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.4, pelvisDropPx: 3.5,
      torsoLeanRad: 0.39, headNodRad: 0.09, px: 1.1, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 638, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.5, pelvisDropPx: 3.4,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 0.9, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 680, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.7,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -3.2, py: -17.8, angleRad: -2.9,
      gripOffDist: -9.0, fullExt: true, expressive: true, cloth: 0.7,
    }),
    gsPoseKf({
      tMs: 745, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.8, pelvisDropPx: 2.4,
      torsoLeanRad: -0.12, headNodRad: -0.04, px: -3.8, py: -27.0, angleRad: -2.2,
      gripOffDist: -8.2, perspective: 'horizontal_forehand', fullExt: true, expressive: true, cloth: 1.7,
    }),
    gsPoseKf({
      tMs: 795, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 2.6,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 7.4, py: -24.2, angleRad: -0.92,
      gripOffDist: -7.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.9,
    }),
    gsPoseKf({
      tMs: 840, phase: 'contact', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 2.6,
      torsoLeanRad: 0.26, headNodRad: 0.07, px: 13.4, py: -19.4, angleRad: 0.04,
      gripOffDist: -7.2, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    gsPoseKf({
      tMs: 930, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 2.4,
      torsoLeanRad: 0.18, headNodRad: 0.04, px: 11.6, py: -24.6, angleRad: -0.62,
      gripOffDist: -7.4, perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: -1.4,
    }),
    gsPoseKf({
      tMs: 1090, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.0,
      torsoLeanRad: -0.04, headNodRad: -0.03, px: 4.4, py: -37.2, angleRad: -1.52,
      gripOffDist: -7.8, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.0,
    }),
    gsPoseKf({
      tMs: 1320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 1.6,
      torsoLeanRad: -0.18, headNodRad: -0.06, px: -1.5, py: -42.6, angleRad: -2.18,
      gripOffDist: -7.6, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.0,
    }),
    gsPoseKf({
      tMs: 1355, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: 0.4, pelvisDropPx: 1.9,
      torsoLeanRad: -0.02, headNodRad: -0.02, px: 3.4, py: -40.8, angleRad: -1.72,
      gripOffDist: -7.8, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.3,
    }),
    gsPoseKf({
      tMs: 1405, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 2.2,
      torsoLeanRad: 0.14, headNodRad: 0.02, px: 10.6, py: -35.2, angleRad: -0.82,
      gripOffDist: -6.0, trail: true, fullExt: true, expressive: true, cloth: -0.6,
    }),
    gsPoseKf({
      tMs: 1435, phase: 'swingArc', easing: 'linear', rootOffsetX: 3.8, pelvisDropPx: 2.8,
      torsoLeanRad: 0.22, headNodRad: 0.05, px: 13.8, py: -25.4, angleRad: -0.18,
      gripOffDist: -6.2, trail: true, fullExt: true, expressive: true, cloth: -1.6,
    }),
    gsPoseKf({
      tMs: 1465, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 3.5,
      torsoLeanRad: 0.28, headNodRad: 0.08, px: 13.4, py: -18.8, angleRad: 0.26,
      gripOffDist: -6.8, trail: true, fullExt: true, expressive: true, cloth: -2.3,
    }),
    gsPoseKf({
      tMs: 1484, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.6, pelvisDropPx: 3.9,
      torsoLeanRad: 0.32, headNodRad: 0.11, px: 12.2, py: -15.6, angleRad: 0.46,
      gripOffDist: -8.2, trail: true, fullExt: true, expressive: true, cloth: -2.7,
    }),
    gsPoseKf({
      tMs: 1500, phase: 'contact', easing: 'linear', rootOffsetX: 6.0, pelvisDropPx: 4.2,
      torsoLeanRad: 0.34, headNodRad: 0.12, px: 11.4, py: -13.2, angleRad: 0.62,
      gripOffDist: -8.6, trail: true, allowFloorBurial: true, fullExt: true, expressive: true, cloth: -3.0,
    }),
    gsPoseKf({
      tMs: 2060, phase: 'followThrough', easing: 'linear', rootOffsetX: 5.8, pelvisDropPx: 4.2,
      torsoLeanRad: 0.34, headNodRad: 0.12, px: 11.4, py: -13.2, angleRad: 0.62,
      gripOffDist: -8.6, allowFloorBurial: true, fullExt: true, expressive: true, cloth: -1.8,
    }),
    gsPoseKf({
      tMs: 2150, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.8, pelvisDropPx: 3.8,
      torsoLeanRad: 0.24, headNodRad: 0.08, px: 11.4, py: -15.4, angleRad: 0.44,
      gripOffDist: -8.2, allowFloorBurial: true, fullExt: true, expressive: true, cloth: -0.9,
    }),
    gsPoseKf({
      tMs: 2240, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 3.6, pelvisDropPx: 3.1,
      torsoLeanRad: 0.16, headNodRad: 0.05, px: 11.4, py: -19.2, angleRad: 0.08,
      gripOffDist: -7.6, fullExt: true, expressive: true, cloth: -0.1,
    }),
    gsPoseKf({
      tMs: 2350, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 2.8,
      torsoLeanRad: 0.1, headNodRad: 0.03, px: 8.6, py: -24.2, angleRad: -0.56,
      gripOffDist: -7.8, fullExt: true, expressive: true, cloth: 0.6,
    }),
    gsPoseKf({
      tMs: 2490, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.6,
      torsoLeanRad: 0.06, headNodRad: 0.02, px: 3.4, py: -27.4, angleRad: -1.32,
      gripOffDist: -8.2, fullExt: true, expressive: true, cloth: 1.0,
    }),
    gsPoseKf({
      tMs: 2740, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.4,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: -2.2, py: -24.2, angleRad: -2.32,
      gripOffDist: -8.8, fullExt: true, expressive: true, cloth: 2.2,
    }),
    gsPoseKf({
      tMs: 3040, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.5,
      torsoLeanRad: 0.12, headNodRad: 0.03, px: -2.5, py: -16.8, angleRad: -3.12,
      gripOffDist: -9.3, fullExt: false, cloth: 0.9,
    }),
    gsIdleGuardKf(3290, 'land', 'easeOutQuad'),
  ]),
};

export const GREATSWORD_GRAZE_CLIP: WeaponAnimClip = {
  id: 'greatsword_graze',
  verdictKey: 'graze',
  durationMs: 1390,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'dashCarry'),
    gsPoseKf({
      tMs: 320, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.1,
      torsoLeanRad: 0.32, headNodRad: 0.06, px: 0.0, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.04,
      gripOffDist: -9.4, fullExt: false, cloth: -1.5,
    }),
    gsPoseKf({
      tMs: 422, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.2, pelvisDropPx: 3.4,
      torsoLeanRad: 0.37, headNodRad: 0.08, px: 0.8, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 498, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.3, pelvisDropPx: 3.3,
      torsoLeanRad: 0.37, headNodRad: 0.08, px: 0.8, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 530, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.4, pelvisDropPx: 2.6,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -3.0, py: -18.2, angleRad: -2.86,
      gripOffDist: -9.0, fullExt: true, expressive: true, cloth: 0.5,
    }),
    gsPoseKf({
      tMs: 575, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.4,
      torsoLeanRad: -0.08, headNodRad: -0.02, px: -3.2, py: -26.4, angleRad: -2.12,
      gripOffDist: -8.2, fullExt: true, expressive: true, cloth: 1.3,
    }),
    gsPoseKf({
      tMs: 615, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 2.6,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 7.4, py: -23.6, angleRad: -0.84,
      gripOffDist: -7.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.9,
    }),
    gsPoseKf({
      tMs: 650, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 3.6, pelvisDropPx: 2.6,
      torsoLeanRad: 0.25, headNodRad: 0.06, px: 13.4, py: -19.4, angleRad: 0.02,
      gripOffDist: -7.2, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 760, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.4, pelvisDropPx: 3.0,
      torsoLeanRad: 0.28, headNodRad: 0.08, px: 13.0, py: -18.4, angleRad: 0.16,
      gripOffDist: -7.2, fullExt: true, expressive: true, cloth: -1.4,
    }),
    gsPoseKf({
      tMs: 890, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 2.8,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 7.2, py: -22.6, angleRad: -0.68,
      gripOffDist: -7.8, fullExt: true, expressive: true, cloth: -0.2,
    }),
    gsPoseKf({
      tMs: 1090, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.4,
      torsoLeanRad: 0.09, headNodRad: 0.03, px: -2.2, py: -23.5, angleRad: -2.28,
      gripOffDist: -8.8, fullExt: true, expressive: true, cloth: 1.8,
    }),
    gsPoseKf({
      tMs: 1265, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.4,
      torsoLeanRad: 0.11, headNodRad: 0.03, px: -2.5, py: -16.2, angleRad: -3.14,
      gripOffDist: -9.3, fullExt: false, cloth: 0.8,
    }),
    gsIdleGuardKf(1390, 'land', 'easeOutQuad'),
  ]),
};

export const GREATSWORD_WHIFF_CLIP: WeaponAnimClip = {
  id: 'greatsword_whiff',
  verdictKey: 'whiff',
  durationMs: 1350,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'dashCarry'),
    gsPoseKf({
      tMs: 300, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.1,
      torsoLeanRad: 0.32, headNodRad: 0.06, px: 0.0, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.04,
      gripOffDist: -9.4, fullExt: false, cloth: -1.5,
    }),
    gsPoseKf({
      tMs: 388, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.2, pelvisDropPx: 3.4,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 0.9, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 453, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.3, pelvisDropPx: 3.3,
      torsoLeanRad: 0.37, headNodRad: 0.08, px: 0.8, py: -13.6, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.05,
      gripOffDist: -9.4, fullExt: false, cloth: -1.9,
    }),
    gsPoseKf({
      tMs: 480, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.6, pelvisDropPx: 2.6,
      torsoLeanRad: 0.02, headNodRad: 0.0, px: -3.2, py: -18.4, angleRad: -2.84,
      gripOffDist: -9.0, fullExt: true, expressive: true, cloth: 0.6,
    }),
    gsPoseKf({
      tMs: 530, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 2.4,
      torsoLeanRad: -0.1, headNodRad: -0.03, px: -3.6, py: -26.8, angleRad: -2.16,
      gripOffDist: -8.2, fullExt: true, expressive: true, cloth: 1.5,
    }),
    gsPoseKf({
      tMs: 575, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.6,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 8.0, py: -23.4, angleRad: -0.78,
      gripOffDist: -7.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.2,
    }),
    gsPoseKf({
      tMs: 625, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.2, pelvisDropPx: 2.8,
      torsoLeanRad: 0.3, headNodRad: 0.09, px: 14.15, py: -18.8, angleRad: 0.14,
      gripOffDist: -7.2, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    gsPoseKf({
      tMs: 735, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 5.6, pelvisDropPx: 3.4,
      torsoLeanRad: 0.34, headNodRad: 0.11, px: 13.9, py: -17.6, angleRad: 0.22,
      gripOffDist: -7.2, fullExt: true, expressive: true, cloth: -2.3,
    }),
    gsPoseKf({
      tMs: 880, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 2.9,
      torsoLeanRad: 0.18, headNodRad: 0.05, px: 7.4, py: -22.8, angleRad: -0.66,
      gripOffDist: -7.8, fullExt: true, expressive: true, cloth: -0.3,
    }),
    gsPoseKf({
      tMs: 1080, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.4,
      torsoLeanRad: 0.09, headNodRad: 0.03, px: -2.2, py: -23.5, angleRad: -2.3,
      gripOffDist: -8.8, fullExt: true, expressive: true, cloth: 1.9,
    }),
    gsPoseKf({
      tMs: 1245, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.4,
      torsoLeanRad: 0.11, headNodRad: 0.03, px: -2.5, py: -16.2, angleRad: -3.14,
      gripOffDist: -9.3, fullExt: false, cloth: 0.8,
    }),
    gsIdleGuardKf(1350, 'land', 'easeOutQuad'),
  ]),
};

export const GREATSWORD_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'greatsword_backlash',
  verdictKey: 'backlash',
  durationMs: GREATSWORD_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'anticipation'),
    gsPoseKf({
      tMs: 95, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -3.2, py: -24.0, angleRad: -2.42,
      gripOffDist: -8.6, fullExt: true, expressive: true, cloth: 0.9,
    }),
    gsPoseKf({
      tMs: 175, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 2.8,
      torsoLeanRad: 0.24, headNodRad: 0.05, px: 8.6, py: -23.0, angleRad: -0.68,
      gripOffDist: -7.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.4,
    }),
    gsPoseKf({
      tMs: 222, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 3.1,
      torsoLeanRad: 0.32, headNodRad: 0.09, px: 13.0, py: -18.2, angleRad: 0.26,
      gripOffDist: -7.4, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.3,
    }),
    gsPoseKf({
      tMs: 235, phase: 'contact', easing: 'linear', rootOffsetX: 0, pelvisDropPx: 3.2,
      torsoLeanRad: 0.32, headNodRad: 0.09, px: 12.8, py: -18.4, angleRad: 0.22,
      gripOffDist: -7.4, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.2,
    }),
    gsPoseKf({
      tMs: 254, phase: 'contact', easing: 'linear', rootOffsetX: 0, pelvisDropPx: 3.6,
      torsoLeanRad: 0.02, headNodRad: -0.06, px: 8.6, py: -22.6, angleRad: -0.98,
      gripOffDist: -8.0, perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: 0.4,
    }),
    gsPoseKf({
      tMs: 282, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 4.0,
      torsoLeanRad: -0.26, headNodRad: -0.2, px: 3.4, py: -22.2, angleRad: -2.18,
      gripOffDist: -8.4, perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: 2.6,
    }),
    gsPoseKf({
      tMs: 425, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.5,
      torsoLeanRad: -0.16, headNodRad: -0.12, px: 1.4, py: -22.4, angleRad: -2.52,
      gripOffDist: -8.8, fullExt: true, expressive: true, cloth: 1.8,
    }),
    gsPoseKf({
      tMs: 595, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.6,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: -2.5, py: -17.4, angleRad: -3.06,
      gripOffDist: -9.2, fullExt: false, cloth: 0.7,
    }),
    gsIdleGuardKf(GREATSWORD_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ]),
};

export const GREATSWORD_CLIP_SET = {
  idle: GREATSWORD_IDLE_CLIP,
  normal: GREATSWORD_NORMAL_CLIP,
  crit: GREATSWORD_CRIT_CLIP,
  graze: GREATSWORD_GRAZE_CLIP,
  whiff: GREATSWORD_WHIFF_CLIP,
  victory_flourish: GREATSWORD_VICTORY_FLOURISH_CLIP,
} as const;
