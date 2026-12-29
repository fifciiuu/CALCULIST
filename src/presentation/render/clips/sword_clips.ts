import type { WeaponAnimClip } from '../anim_clip.ts';
import {
  GRIP_OFF_VOM_TAG,
  SWORD_IDLE_ANGLE_RAD,
  SWORD_VICTORY_DURATION_MS,
  SWORD_VICTORY_FLOURISH_CLIP,
  SWORD_VICTORY_PLANT_X,
  SWORD_VICTORY_PLANT_Y,
  swordFk,
  swordKf,
  swordPoseKf,
  vomTagGuardKf,
} from './sword_flourish_clip.ts';

export {
  SWORD_IDLE_ANGLE_RAD,
  SWORD_VICTORY_DURATION_MS,
  SWORD_VICTORY_FLOURISH_CLIP,
  SWORD_VICTORY_PLANT_X,
  SWORD_VICTORY_PLANT_Y,
};

export const SWORD_BACKLASH_DURATION_MS = 780;
export const SWORD_CRIT_CLASH_START_MS = 990;
export const SWORD_CRIT_CLASH_DURATION_MS = 380;

export const SWORD_IDLE_CLIP: WeaponAnimClip = {
  id: 'sword_idle',
  durationMs: 667,
  keyframes: [
    vomTagGuardKf(0, 'land'),
    swordPoseKf({
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.14, pelvisDropPx: 1.75,
      torsoLeanRad: 0.075, headNodRad: 0.02, px: 7.75, py: -23.95, angleRad: -2.38,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.54,
    }),
    swordPoseKf({
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.24, pelvisDropPx: 1.9,
      torsoLeanRad: 0.085, headNodRad: 0.025, px: 7.85, py: -23.85, angleRad: -2.37,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.34,
    }),
    swordPoseKf({
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.6,
      torsoLeanRad: 0.07, headNodRad: 0.015, px: 7.65, py: -24.1, angleRad: -2.41,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.14,
    }),
    vomTagGuardKf(667, 'land', 'easeInOutCubic'),
  ],
};

export const SWORD_NORMAL_CLIP: WeaponAnimClip = {
  id: 'sword_normal',
  verdictKey: 'normal',
  durationMs: 1340,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 260, laneT: 0, easing: 'easeInQuad' },
      { tMs: 480, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 780, laneT: 1, easing: 'linear' },
      { tMs: 1240, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 1340, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    vomTagGuardKf(0, 'dashCarry'),
    swordPoseKf({
      tMs: 260, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.1,
      torsoLeanRad: 0.36, headNodRad: 0.07, px: 9.6, py: -21.8, angleRad: -2.42,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -1.6,
    }),
    swordPoseKf({
      tMs: 365, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.5,
      torsoLeanRad: 0.43, headNodRad: 0.09, px: 10.3, py: -21.1, angleRad: -2.4,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
    }),
    swordPoseKf({
      tMs: 447, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.4,
      torsoLeanRad: 0.42, headNodRad: 0.08, px: 10.2, py: -21.3, angleRad: -2.38,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
    }),
    swordKf({
      tMs: 480, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.2,
      torsoLeanRad: -0.02, headNodRad: -0.01, px: 3.5, py: -31.5, angleRad: -2.44,
      wristNeutral: -0.5, fullExt: true, expressive: true, cloth: 0.5,
    }),
    swordKf({
      tMs: 532, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 2.0,
      torsoLeanRad: -0.2, headNodRad: -0.05, px: 1.5, py: -40.55, angleRad: -2.48,
      wristNeutral: -0.35, gripOffDist: -6.2, fullExt: true, expressive: true, cloth: 1.8,
    }),
    swordKf({
      tMs: 552, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.06, headNodRad: 0.0, px: 9.8, py: -35.8, angleRad: -0.82,
      wristNeutral: -0.22, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.2,
    }),
    swordKf({
      tMs: 572, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.24, headNodRad: 0.05, px: 13.8, py: -26.2, angleRad: 0.04,
      wristNeutral: 0.04, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.8,
    }),
    swordKf({
      tMs: 590, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.3, pelvisDropPx: 1.9,
      torsoLeanRad: 0.32, headNodRad: 0.08, px: 12.4, py: -17.4, angleRad: 0.52,
      wristNeutral: 0.08, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    swordKf({
      tMs: 640, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.1, pelvisDropPx: 2.0,
      torsoLeanRad: 0.35, headNodRad: 0.09, px: 12.2, py: -16.4, angleRad: 0.58,
      wristNeutral: 0.08, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    swordKf({
      tMs: 740, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.34, headNodRad: 0.08, px: 12.0, py: -16.4, angleRad: 0.56,
      wristNeutral: 0.06, perspective: 'profile', fullExt: true, expressive: true, cloth: -2.0,
    }),
    swordKf({
      tMs: 805, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.4, pelvisDropPx: 1.7,
      torsoLeanRad: 0.24, headNodRad: 0.06, px: 11.4, py: -18.4, angleRad: 0.34,
      wristNeutral: 0.14, gripOffDist: -6.8, fullExt: true, expressive: true, cloth: -0.7,
    }),
    swordPoseKf({
      tMs: 880, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.8,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 10.2, py: -20.2, angleRad: -0.52,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.5,
    }),
    swordPoseKf({
      tMs: 1050, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.6,
      torsoLeanRad: 0.12, headNodRad: 0.03, px: 7.4, py: -26.8, angleRad: -1.68,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 2.4,
    }),
    swordPoseKf({
      tMs: 1240, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.5,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 7.55, py: -24.8, angleRad: -2.28,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 1.0,
    }),
    vomTagGuardKf(1340, 'land', 'easeOutQuad'),
  ],
};

export const SWORD_CRIT_CLIP: WeaponAnimClip = {
  id: 'sword_crit',
  verdictKey: 'crit',
  durationMs: 2700,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: SWORD_CRIT_CLASH_START_MS,
      durationMs: SWORD_CRIT_CLASH_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 1,
      pressForce: 1.45,
      targetSocket: 'weaponContactSocket',
    },
  ],
  contactHolds: [
    { hitIndex: 1, startMs: SWORD_CRIT_CLASH_START_MS, endMs: 1280, bypassBridgeMs: 25 },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 240, laneT: 0, easing: 'easeInQuad' },
      { tMs: 480, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 2080, laneT: 1, easing: 'linear' },
      { tMs: 2580, laneT: 0, yOffsetPx: -14, easing: 'easeOutQuad' },
      { tMs: 2700, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    vomTagGuardKf(0, 'dashCarry'),
    swordPoseKf({
      tMs: 240, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.1,
      torsoLeanRad: 0.36, headNodRad: 0.07, px: 9.6, py: -21.8, angleRad: -2.42,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -1.6,
    }),
    swordPoseKf({
      tMs: 356, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.5,
      torsoLeanRad: 0.43, headNodRad: 0.09, px: 10.3, py: -21.1, angleRad: -2.4,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
    }),
    swordPoseKf({
      tMs: 444, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.4,
      torsoLeanRad: 0.42, headNodRad: 0.08, px: 10.2, py: -21.3, angleRad: -2.38,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
    }),
    swordKf({
      tMs: 480, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.2,
      torsoLeanRad: -0.02, headNodRad: -0.01, px: 3.5, py: -31.5, angleRad: -2.44,
      wristNeutral: -0.5, fullExt: true, expressive: true, cloth: 0.5,
    }),
    swordKf({
      tMs: 532, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 2.0,
      torsoLeanRad: -0.2, headNodRad: -0.05, px: 1.5, py: -40.55, angleRad: -2.48,
      wristNeutral: -0.35, gripOffDist: -6.2, fullExt: true, expressive: true, cloth: 1.8,
    }),
    swordKf({
      tMs: 552, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.06, headNodRad: 0.0, px: 9.8, py: -35.8, angleRad: -0.82,
      wristNeutral: -0.22, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.2,
    }),
    swordKf({
      tMs: 572, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.6, pelvisDropPx: 1.8,
      torsoLeanRad: 0.24, headNodRad: 0.05, px: 14.2, py: -25.4, angleRad: 0.08,
      wristNeutral: 0.04, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.8,
    }),
    swordKf({
      tMs: 590, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 1.9,
      torsoLeanRad: 0.32, headNodRad: 0.08, px: 12.6, py: -17.2, angleRad: 0.52,
      wristNeutral: 0.08, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    swordKf({
      tMs: 655, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 2.0,
      torsoLeanRad: 0.34, headNodRad: 0.08, px: 12.2, py: -16.4, angleRad: 0.58,
      wristNeutral: 0.08, perspective: 'diagonal_forehand', fullExt: true, expressive: true, cloth: -2.2,
    }),
    swordKf({
      tMs: 735, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 1.4,
      torsoLeanRad: 0.22, headNodRad: 0.05, px: 5.4, py: -15.8, angleRad: 1.48,
      wristNeutral: 1.32, gripOffDist: -5.4, fullExt: true, expressive: true, cloth: -0.6,
    }),
    swordKf({
      tMs: 805, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 1.1,
      torsoLeanRad: 0.12, headNodRad: 0.02, px: -0.5, py: -16.8, angleRad: 2.25,
      wristNeutral: 1.6, gripOffDist: -6.2, fullExt: true, expressive: true, cloth: 0.8,
    }),
    swordKf({
      tMs: 875, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.4, pelvisDropPx: 0.6,
      torsoLeanRad: 0.04, headNodRad: 0.01, px: -12.9, py: -14.1, angleRad: 2.66,
      wristNeutral: 0.72, gripOffDist: -7.0, fullExt: true, expressive: true, cloth: 2.0,
    }),
    swordKf({
      tMs: 950, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.5, pelvisDropPx: 0.6,
      torsoLeanRad: 0.04, headNodRad: 0.01, px: -12.9, py: -14.1, angleRad: 2.68,
      wristNeutral: 0.9, gripOffDist: -7.0, fullExt: true, expressive: true, cloth: 2.2,
    }),
    swordKf({
      tMs: 972, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 2.0,
      torsoLeanRad: 0.16, headNodRad: 0.03, px: 5.8, py: -16.2, angleRad: 0.46,
      wristNeutral: 0.3, gripOffDist: -5.6, perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: 0.2,
    }),
    swordKf({
      tMs: 990, phase: 'contact', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 2.4,
      torsoLeanRad: 0.22, headNodRad: 0.05, px: 12.6, py: -22.2, angleRad: -0.44,
      perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: -1.6,
    }),
    swordKf({
      tMs: 1085, phase: 'contact', easing: 'linear', rootOffsetX: 3.6, pelvisDropPx: 2.6,
      torsoLeanRad: 0.24, headNodRad: 0.06, px: 13.0, py: -22.0, angleRad: -0.38,
      perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: -1.9,
    }),
    swordKf({
      tMs: 1175, phase: 'contact', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 2.7,
      torsoLeanRad: 0.23, headNodRad: 0.06, px: 12.6, py: -22.4, angleRad: -0.42,
      perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: -1.8,
    }),
    swordKf({
      tMs: 1255, phase: 'contact', easing: 'linear', rootOffsetX: 3.8, pelvisDropPx: 2.6,
      torsoLeanRad: 0.25, headNodRad: 0.06, px: 13.0, py: -22.0, angleRad: -0.46,
      perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: -2.0,
    }),
    swordKf({
      tMs: 1280, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 1.4,
      torsoLeanRad: 0.08, headNodRad: 0.01, px: 10.5, py: -34.0, angleRad: -1.28,
      perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: -1.2,
    }),
    swordKf({
      tMs: 1300, phase: 'contact', easing: 'linear', rootOffsetX: 4.2, pelvisDropPx: 1.0,
      torsoLeanRad: -0.06, headNodRad: -0.03, px: 1.8, py: -39.0, angleRad: -1.96,
      perspective: 'horizontal_backhand', trail: true, fullExt: true, expressive: true, cloth: 0.4,
    }),
    swordKf({
      tMs: 1360, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 3.2, pelvisDropPx: 0.8,
      torsoLeanRad: -0.16, headNodRad: -0.05, px: 2.05, py: -41.8, angleRad: -2.28,
      wristNeutral: -0.35, gripOffDist: -6.4, perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: 1.6,
    }),
    swordKf({
      tMs: 1430, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 2.4, pelvisDropPx: 1.0,
      torsoLeanRad: -0.18, headNodRad: -0.05, px: 1.8, py: -41.55, angleRad: -2.32,
      wristNeutral: -0.35, gripOffDist: -6.4, perspective: 'profile', fullExt: true, expressive: true, cloth: 1.8,
    }),
    swordKf({
      tMs: 1472, phase: 'anticipation', easing: 'linear', rootOffsetX: 1.5, pelvisDropPx: 1.4,
      torsoLeanRad: -0.05, headNodRad: -0.02, px: 6.4, py: -34.2, angleRad: -2.46,
      wristNeutral: -0.62, gripOffDist: -6.5, fullExt: true, expressive: true, cloth: 1.0,
    }),
    swordKf({
      tMs: 1515, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.7, pelvisDropPx: 1.75,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: 4.0, py: -24.8, angleRad: -2.72,
      wristNeutral: -1.42, gripOffDist: -6.6, fullExt: true, expressive: true, cloth: 0.9,
    }),
    swordKf({
      tMs: 1558, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.1, pelvisDropPx: 1.85,
      torsoLeanRad: 0.08, headNodRad: 0.01, px: -1.0, py: -17.6, angleRad: -3.04,
      wristNeutral: -2.85, gripOffDist: -6.65, fullExt: true, expressive: true, cloth: 1.3,
    }),
    swordKf({
      tMs: 1602, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 1.6,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: -7.2, py: -14.8, angleRad: -3.28,
      wristNeutral: -4.25, gripOffDist: -6.72, fullExt: true, expressive: true, cloth: 1.8,
    }),
    swordKf({
      tMs: 1650, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 1.4,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -13.0, py: -13.4, angleRad: -3.46,
      wristNeutral: -5.15, gripOffDist: -6.8, fullExt: true, expressive: true, cloth: 2.2,
    }),
    swordKf({
      tMs: 1762, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.5, pelvisDropPx: 1.4,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: -13.0, py: -13.4, angleRad: -3.48,
      wristNeutral: -5.05, gripOffDist: -6.8, trail: true, fullExt: true, expressive: true, cloth: 2.4,
    }),
    swordKf({
      tMs: 1788, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.18, headNodRad: 0.03, px: 5.8, py: -16.4, angleRad: -5.82,
      wristNeutral: -6.0, gripOffDist: -5.6, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.4,
    }),
    swordKf({
      tMs: 1810, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.28, headNodRad: 0.06, px: 14.95, py: -24.8, angleRad: -6.22,
      wristNeutral: -6.28, gripOffDist: -5.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.8,
    }),
    swordKf({
      tMs: 1830, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.4, pelvisDropPx: 2.0,
      torsoLeanRad: 0.34, headNodRad: 0.09, px: 15.68, py: -26.8, angleRad: -6.82,
      wristNeutral: -6.28, perspective: 'horizontal_forehand', fullExt: true, expressive: true, cloth: -2.8,
    }),
    swordKf({
      tMs: 1872, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 5.0, pelvisDropPx: 2.0,
      torsoLeanRad: 0.34, headNodRad: 0.09, px: 14.8, py: -30.6, angleRad: -7.7,
      wristNeutral: -6.6, gripOffDist: -6.2, perspective: 'horizontal_forehand', fullExt: true, expressive: true, cloth: -2.4,
    }),
    swordKf({
      tMs: 1940, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 2.0,
      torsoLeanRad: 0.32, headNodRad: 0.08, px: 14.5, py: -31.7, angleRad: -8.57,
      wristNeutral: -7.16, gripOffDist: -6.6, perspective: 'profile', fullExt: true, expressive: true, cloth: -1.8,
    }),
    swordKf({
      tMs: 2035, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.28, headNodRad: 0.07, px: 14.1, py: -31.8, angleRad: -8.59,
      wristNeutral: -7.46, gripOffDist: -6.6, perspective: 'profile', fullExt: true, expressive: true, cloth: -1.4,
    }),
    swordKf({
      tMs: 2180, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.8,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 8.6, py: -26.8, angleRad: SWORD_IDLE_ANGLE_RAD - Math.PI * 2,
      wristNeutral: -8.08, gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.6,
    }),
    swordKf({
      tMs: 2380, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.6,
      torsoLeanRad: 0.12, headNodRad: 0.03, px: 7.8, py: -25.4, angleRad: SWORD_IDLE_ANGLE_RAD - Math.PI * 2,
      wristNeutral: -8.14, gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 2.5,
    }),
    swordKf({
      tMs: 2585, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.5,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 7.65, py: -24.5, angleRad: SWORD_IDLE_ANGLE_RAD - Math.PI * 2,
      wristNeutral: -8.18, gripOffDist: GRIP_OFF_VOM_TAG, cloth: 1.1,
    }),
    swordKf({
      tMs: 2700, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.4,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: 7.6, py: -24.2, angleRad: SWORD_IDLE_ANGLE_RAD - Math.PI * 2,
      wristNeutral: -8.184, gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.28,
    }),
  ],
};

export const SWORD_GRAZE_CLIP: WeaponAnimClip = {
  id: 'sword_graze',
  verdictKey: 'graze',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    vomTagGuardKf(0, 'dashCarry'),
    swordPoseKf({
      tMs: 210, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.2,
      torsoLeanRad: 0.35, headNodRad: 0.08, px: 9.5, py: -21.8, angleRad: -2.42,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -1.6,
    }),
    swordPoseKf({
      tMs: 296, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.5, pelvisDropPx: 3.5,
      torsoLeanRad: 0.41, headNodRad: 0.09, px: 10.1, py: -21.2, angleRad: -2.4,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.0,
    }),
    swordPoseKf({
      tMs: 363, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.7, pelvisDropPx: 3.4,
      torsoLeanRad: 0.4, headNodRad: 0.09, px: 10.0, py: -21.3, angleRad: -2.38,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.0,
    }),
    swordPoseKf({
      tMs: 390, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 2.7,
      torsoLeanRad: 0.1, headNodRad: 0.03, px: 5.8, py: -27.2, angleRad: -2.08,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.1,
    }),
    swordFk({
      tMs: 432, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 2.6,
      torsoLeanRad: 0.04, headNodRad: 0.02, angleRad: -1.42, elbowFlexRad: 1.0, wristOffsetRad: 0.08, fullExt: true, cloth: 0.4,
    }),
    swordFk({
      tMs: 452, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.9, pelvisDropPx: 2.6,
      torsoLeanRad: 0.1, headNodRad: 0.04, angleRad: -0.94, elbowFlexRad: 0.9, wristOffsetRad: 0.04,
      perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -0.2,
    }),
    swordFk({
      tMs: 470, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.4, pelvisDropPx: 2.7,
      torsoLeanRad: 0.2, headNodRad: 0.05, angleRad: -0.44, elbowFlexRad: 0.88, wristOffsetRad: 0.02,
      perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.1,
    }),
    swordFk({
      tMs: 490, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.1, pelvisDropPx: 3.0,
      torsoLeanRad: 0.24, headNodRad: 0.08, angleRad: -0.06, elbowFlexRad: 0.96, wristOffsetRad: 0.0,
      perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.6,
    }),
    swordFk({
      tMs: 560, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.3,
      torsoLeanRad: 0.28, headNodRad: 0.09, angleRad: 0.02, elbowFlexRad: 0.92, wristOffsetRad: 0.0, fullExt: true, cloth: -1.4,
    }),
    swordFk({
      tMs: 650, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.8,
      torsoLeanRad: 0.16, headNodRad: 0.05, angleRad: -0.64, elbowFlexRad: 1.28, wristOffsetRad: 0.12, cloth: 0.5,
    }),
    swordPoseKf({
      tMs: 885, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.6,
      torsoLeanRad: 0.12, headNodRad: 0.04, px: 7.4, py: -26.8, angleRad: -1.68,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 2.3,
    }),
    swordPoseKf({
      tMs: 1055, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.5,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 7.55, py: -24.8, angleRad: -2.28,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 1.0,
    }),
    vomTagGuardKf(1150, 'land', 'easeOutQuad'),
  ],
};

export const SWORD_WHIFF_CLIP: WeaponAnimClip = {
  id: 'sword_whiff',
  verdictKey: 'whiff',
  durationMs: 1140,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    vomTagGuardKf(0, 'dashCarry'),
    swordPoseKf({
      tMs: 200, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.2,
      torsoLeanRad: 0.35, headNodRad: 0.07, px: 9.5, py: -21.8, angleRad: -2.42,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -1.6,
    }),
    swordPoseKf({
      tMs: 278, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.5,
      torsoLeanRad: 0.41, headNodRad: 0.09, px: 10.1, py: -21.2, angleRad: -2.4,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.1,
    }),
    swordPoseKf({
      tMs: 336, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.4,
      torsoLeanRad: 0.4, headNodRad: 0.08, px: 10.0, py: -21.3, angleRad: -2.38,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.1,
    }),
    swordKf({
      tMs: 360, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.3,
      torsoLeanRad: -0.02, headNodRad: -0.01, px: 3.5, py: -31.5, angleRad: -2.44,
      wristNeutral: -0.5, fullExt: true, expressive: true, cloth: 0.4,
    }),
    swordKf({
      tMs: 412, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 2.0,
      torsoLeanRad: -0.2, headNodRad: -0.05, px: 1.5, py: -40.55, angleRad: -2.48,
      wristNeutral: -0.35, gripOffDist: -6.2, fullExt: true, expressive: true, cloth: 1.8,
    }),
    swordKf({
      tMs: 440, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.06, headNodRad: 0.0, px: 9.8, py: -35.8, angleRad: -0.82,
      wristNeutral: -0.22, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: 0.2,
    }),
    swordKf({
      tMs: 468, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.6, pelvisDropPx: 1.8,
      torsoLeanRad: 0.24, headNodRad: 0.05, px: 14.2, py: -25.4, angleRad: 0.08,
      wristNeutral: 0.04, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.6,
    }),
    swordKf({
      tMs: 500, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 2.0,
      torsoLeanRad: 0.36, headNodRad: 0.09, px: 12.2, py: -16.4, angleRad: 0.58,
      wristNeutral: 0.08, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.5,
    }),
    swordKf({
      tMs: 585, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 2.1,
      torsoLeanRad: 0.38, headNodRad: 0.1, px: 12.0, py: -16.2, angleRad: 0.6,
      wristNeutral: 0.08, perspective: 'profile', fullExt: true, expressive: true, cloth: -2.1,
    }),
    swordKf({
      tMs: 640, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.4, pelvisDropPx: 1.7,
      torsoLeanRad: 0.24, headNodRad: 0.06, px: 11.4, py: -18.4, angleRad: 0.34,
      wristNeutral: 0.14, gripOffDist: -6.8, fullExt: true, expressive: true, cloth: -0.7,
    }),
    swordPoseKf({
      tMs: 705, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.8,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 10.2, py: -20.2, angleRad: -0.52,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.5,
    }),
    swordPoseKf({
      tMs: 875, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.6,
      torsoLeanRad: 0.12, headNodRad: 0.04, px: 7.4, py: -26.8, angleRad: -1.68,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 2.4,
    }),
    swordPoseKf({
      tMs: 1045, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.5,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 7.55, py: -24.8, angleRad: -2.28,
      gripOffDist: GRIP_OFF_VOM_TAG, cloth: 1.0,
    }),
    vomTagGuardKf(1140, 'land', 'easeOutQuad'),
  ],
};

export const SWORD_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'sword_backlash',
  verdictKey: 'backlash',
  durationMs: SWORD_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    vomTagGuardKf(0, 'land'),
    swordPoseKf({
      tMs: 80, phase: 'anticipation', easing: 'linear', rootOffsetX: 0, pelvisDropPx: 1.8,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 5.6, py: -28.0, angleRad: -1.86,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -0.2,
    }),
    swordFk({
      tMs: 135, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.1,
      torsoLeanRad: 0.12, headNodRad: 0.02, angleRad: -1.24, elbowFlexRad: 1.18, wristOffsetRad: 0.08, fullExt: true, cloth: -0.5,
    }),
    swordFk({
      tMs: 175, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 2.4,
      torsoLeanRad: 0.2, headNodRad: 0.05, angleRad: -0.62, elbowFlexRad: 0.72, wristOffsetRad: 0.0,
      perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.1,
    }),
    swordFk({
      tMs: 215, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 2.8,
      torsoLeanRad: 0.3, headNodRad: 0.08, angleRad: -0.04, elbowFlexRad: 0.42, wristOffsetRad: 0.0,
      perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.8,
    }),
    swordFk({
      tMs: 255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.6,
      torsoLeanRad: -0.24, headNodRad: -0.2, angleRad: -1.08, elbowFlexRad: 1.38, wristOffsetRad: 0.1,
      perspective: 'diagonal_backhand', fullExt: true, cloth: 2.5,
    }),
    swordFk({
      tMs: 375, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.2,
      torsoLeanRad: -0.2, headNodRad: -0.16, angleRad: -1.02, elbowFlexRad: 1.46, wristOffsetRad: 0.1, cloth: 2.0,
    }),
    swordPoseKf({
      tMs: 575, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0,
      torsoLeanRad: -0.02, headNodRad: -0.03, px: 7.4, py: -27.2, angleRad: -1.78,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.7,
    }),
    vomTagGuardKf(SWORD_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const SWORD_CLIP_SET = {
  idle: SWORD_IDLE_CLIP,
  normal: SWORD_NORMAL_CLIP,
  crit: SWORD_CRIT_CLIP,
  graze: SWORD_GRAZE_CLIP,
  whiff: SWORD_WHIFF_CLIP,
  victory_flourish: SWORD_VICTORY_FLOURISH_CLIP,
} as const;
