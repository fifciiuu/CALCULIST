import type { WeaponAnimClip } from '../anim_clip.ts';
import {
  AXE_IDLE_ANGLE_RAD,
  AXE_IDLE_OFF_X,
  AXE_IDLE_OFF_Y,
  AXE_IDLE_PX,
  AXE_IDLE_PY,
  AXE_VICTORY_DURATION_MS,
  AXE_VICTORY_FLOURISH_CLIP,
  axeIdleGuardKf,
  axePoseKf,
} from './axe_flourish_clip.ts';

export {
  AXE_IDLE_ANGLE_RAD,
  AXE_VICTORY_DURATION_MS,
  AXE_VICTORY_FLOURISH_CLIP,
};

export const AXE_BACKLASH_DURATION_MS = 780;
export const AXE_CRIT_CLASH_START_MS = 1640;
export const AXE_CRIT_CLASH_BEAT_A_MS = 270;
export const AXE_CRIT_CLASH_DURATION_MS = 620;
export const AXE_CRIT_GLINT_START_MS = 1250;
export const AXE_CRIT_GLINT_END_MS = 1565;

export const AXE_IDLE_CLIP: WeaponAnimClip = {
  id: 'axe_idle',
  durationMs: 667,
  keyframes: [
    axeIdleGuardKf(0, 'land'),
    axePoseKf({
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 1.9,
      torsoLeanRad: 0.135, headNodRad: 0.03, px: AXE_IDLE_PX + 0.12, py: AXE_IDLE_PY + 0.25,
      offX: AXE_IDLE_OFF_X + 0.2, offY: AXE_IDLE_OFF_Y + 0.25, angleRad: AXE_IDLE_ANGLE_RAD + 0.025, cloth: 0.56,
    }),
    axePoseKf({
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.26, pelvisDropPx: 2.05,
      torsoLeanRad: 0.145, headNodRad: 0.035, px: AXE_IDLE_PX + 0.2, py: AXE_IDLE_PY + 0.35,
      offX: AXE_IDLE_OFF_X + 0.35, offY: AXE_IDLE_OFF_Y + 0.35, angleRad: AXE_IDLE_ANGLE_RAD + 0.035, cloth: 0.38,
    }),
    axePoseKf({
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.7,
      torsoLeanRad: 0.125, headNodRad: 0.025, px: AXE_IDLE_PX + 0.06, py: AXE_IDLE_PY + 0.12,
      offX: AXE_IDLE_OFF_X + 0.1, offY: AXE_IDLE_OFF_Y + 0.12, angleRad: AXE_IDLE_ANGLE_RAD - 0.015, cloth: 0.14,
    }),
    axeIdleGuardKf(667, 'land', 'easeInOutCubic'),
  ],
};

export const AXE_NORMAL_CLIP: WeaponAnimClip = {
  id: 'axe_normal',
  verdictKey: 'normal',
  durationMs: 1550,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 340, laneT: 0, easing: 'easeInQuad' },
      { tMs: 590, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 930, laneT: 1, easing: 'linear' },
      { tMs: 1430, laneT: 0, yOffsetPx: -11, easing: 'easeOutQuad' },
      { tMs: 1550, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    axeIdleGuardKf(0, 'dashCarry'),
    axePoseKf({
      tMs: 340, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.9,
      torsoLeanRad: 0.34, headNodRad: 0.07, px: 4.8, py: -24.8, offX: 9.8, offY: -13.2,
      angleRad: AXE_IDLE_ANGLE_RAD - 0.02, fullExt: false, cloth: -1.5,
    }),
    axePoseKf({
      tMs: 446, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 3.3,
      torsoLeanRad: 0.4, headNodRad: 0.09, px: 5.5, py: -24.2, offX: 15.2, offY: -14.2,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.02, fullExt: false, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 552, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.3,
      torsoLeanRad: 0.39, headNodRad: 0.08, px: 5.4, py: -24.3, offX: 7.4, offY: -13.4,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.04, fullExt: false, cloth: -2.2,
    }),
    axePoseKf({
      tMs: 590, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.3, pelvisDropPx: 2.1,
      torsoLeanRad: 0.02, headNodRad: 0.0, px: 2.0, py: -30.5, offX: -0.6, offY: -16.4,
      angleRad: -2.38, fullExt: true, expressive: true, cloth: 0.4,
    }),
    axePoseKf({
      tMs: 655, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.8,
      torsoLeanRad: -0.2, headNodRad: -0.06, px: 1.75, py: -40.6, offX: -4.0, offY: -17.8,
      angleRad: -2.42, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.9,
    }),
    axePoseKf({
      tMs: 688, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.4, pelvisDropPx: 1.7,
      torsoLeanRad: 0.14, headNodRad: 0.02, px: 12.4, py: -32.1, offX: -3.2, offY: -17.6,
      angleRad: -0.72, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.6,
    }),
    axePoseKf({
      tMs: 720, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 3.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.3, headNodRad: 0.08, px: 14.3, py: -22.0, offX: -2.4, offY: -17.4,
      angleRad: 0.18, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.5,
    }),
    axePoseKf({
      tMs: 775, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 1.9,
      torsoLeanRad: 0.34, headNodRad: 0.09, px: 13.7, py: -19.0, offX: -2.2, offY: -17.2,
      angleRad: 0.44, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.4,
    }),
    axePoseKf({
      tMs: 855, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.9, pelvisDropPx: 2.0,
      torsoLeanRad: 0.32, headNodRad: 0.08, px: 13.6, py: -19.2, offX: -1.8, offY: -17.0,
      angleRad: 0.42, fullExt: true, expressive: true, cloth: -1.9,
    }),
    axePoseKf({
      tMs: 930, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 2.2,
      torsoLeanRad: 0.2, headNodRad: 0.05, px: 9.8, py: -25.4, offX: 4.2, offY: -14.8,
      angleRad: -0.35, fullExt: true, expressive: true, cloth: 0.1,
    }),
    axePoseKf({
      tMs: 1120, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 3.3, py: -27.2, offX: 9.8, offY: -13.4,
      angleRad: -2.06, fullExt: false, cloth: 2.2,
    }),
    axePoseKf({
      tMs: 1390, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.7,
      torsoLeanRad: 0.13, headNodRad: 0.03, px: 2.8, py: -26.9, offX: 11.0, offY: -12.8,
      angleRad: -2.18, fullExt: false, cloth: 0.9,
    }),
    axeIdleGuardKf(1550, 'land', 'easeOutQuad'),
  ],
};

export const AXE_CRIT_CLIP: WeaponAnimClip = {
  id: 'axe_crit',
  verdictKey: 'crit',
  durationMs: 3250,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: AXE_CRIT_CLASH_START_MS,
      durationMs: AXE_CRIT_CLASH_DURATION_MS,
      kind: 'x_guard_clash',
      hitIndex: 2,
      pressForce: 1.65,
      targetSocket: 'weaponContactSocket',
    },
  ],
  contactHolds: [
    { hitIndex: 2, startMs: AXE_CRIT_CLASH_START_MS, endMs: 2258, bypassBridgeMs: 28 },
  ],
  glintWindows: [
    { startMs: AXE_CRIT_GLINT_START_MS, endMs: AXE_CRIT_GLINT_END_MS, airPullIntervalMs: 40 },
  ],
  slashCues: [
    {
      tMs: AXE_CRIT_CLASH_START_MS - 14,
      style: 'axe_clash_drop',
      hitIndex: 2,
      radiusScale: 1.06,
      maxLifeMs: 140,
      offsetY: -3,
      anchorMode: 'hand_main',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 260, laneT: 0, easing: 'easeInQuad' },
      { tMs: 500, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 2700, laneT: 1, easing: 'linear' },
      { tMs: 3130, laneT: 0, yOffsetPx: -13, easing: 'easeOutQuad' },
      { tMs: 3250, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    axeIdleGuardKf(0, 'dashCarry'),
    axePoseKf({
      tMs: 260, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.9,
      torsoLeanRad: 0.34, headNodRad: 0.07, px: 4.8, py: -24.8, offX: 9.8, offY: -13.2,
      angleRad: AXE_IDLE_ANGLE_RAD - 0.02, fullExt: false, cloth: -1.5,
    }),
    axePoseKf({
      tMs: 362, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 3.3,
      torsoLeanRad: 0.4, headNodRad: 0.09, px: 5.5, py: -24.2, offX: 15.2, offY: -14.2,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.02, fullExt: false, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 464, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.3,
      torsoLeanRad: 0.39, headNodRad: 0.08, px: 5.4, py: -24.3, offX: 7.4, offY: -13.4,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.04, fullExt: false, cloth: -2.2,
    }),
    axePoseKf({
      tMs: 500, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.02, headNodRad: 0.0, px: 2.0, py: -30.5, offX: -0.6, offY: -16.4,
      angleRad: -2.38, fullExt: true, expressive: true, cloth: 0.4,
    }),
    axePoseKf({
      tMs: 570, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.8,
      torsoLeanRad: -0.2, headNodRad: -0.06, px: 1.75, py: -40.6, offX: -4.0, offY: -17.8,
      angleRad: -2.42, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.9,
    }),
    axePoseKf({
      tMs: 606, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 1.7,
      torsoLeanRad: 0.14, headNodRad: 0.02, px: 12.4, py: -32.1, offX: -3.2, offY: -17.6,
      angleRad: -0.74, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.6,
    }),
    axePoseKf({
      tMs: 640, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 3.8, pelvisDropPx: 1.8,
      torsoLeanRad: 0.3, headNodRad: 0.08, px: 14.3, py: -22.0, offX: -2.4, offY: -17.4,
      angleRad: 0.18, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.5,
    }),
    axePoseKf({
      tMs: 720, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 1.9,
      torsoLeanRad: 0.32, headNodRad: 0.09, px: 13.7, py: -19.2, offX: -2.0, offY: -17.2,
      angleRad: 0.42, perspective: 'diagonal_forehand', fullExt: true, expressive: true, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 805, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 1.6,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 2.6, py: -16.0, offX: 6.4, offY: -16.2,
      angleRad: 1.62, flipEdge: true, fullExt: true, expressive: true, cloth: -0.2,
    }),
    axePoseKf({
      tMs: 880, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 1.8,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: -10.2, py: -15.8, offX: 12.2, offY: -19.5,
      angleRad: 2.26, perspective: 'diagonal_backhand', flipEdge: true, fullExt: true, expressive: true, cloth: 1.8,
    }),
    axePoseKf({
      tMs: 908, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.0,
      torsoLeanRad: 0.12, headNodRad: 0.02, px: -0.8, py: -15.6, offX: 8.2, offY: -18.4,
      angleRad: 1.42, perspective: 'diagonal_backhand', trail: true, flipEdge: true, fullExt: true, expressive: true, cloth: 0.6,
    }),
    axePoseKf({
      tMs: 938, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.18, headNodRad: 0.03, px: 8.6, py: -16.2, offX: 4.0, offY: -17.5,
      angleRad: 0.54, perspective: 'diagonal_backhand', trail: true, flipEdge: true, fullExt: true, expressive: true, cloth: -0.6,
    }),
    axePoseKf({
      tMs: 990, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 4.4, pelvisDropPx: 1.5,
      torsoLeanRad: 0.06, headNodRad: -0.02, px: 10.6, py: -33.6, offX: -3.2, offY: -17.8,
      angleRad: -0.82, perspective: 'diagonal_backhand', trail: true, flipEdge: true, fullExt: true, expressive: true, cloth: -2.2,
    }),
    axePoseKf({
      tMs: 1105, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 2.2, pelvisDropPx: 1.7,
      torsoLeanRad: -0.08, headNodRad: -0.04, px: 5.8, py: -38.4, offX: 2.2, offY: -22.0,
      angleRad: -1.42, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 0.6,
    }),
    axePoseKf({
      tMs: 1275, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.2,
      torsoLeanRad: -0.18, headNodRad: -0.05, px: 2.4, py: -39.6, offX: 8.8, offY: -28.4,
      angleRad: -2.04, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.8,
    }),
    axePoseKf({
      tMs: 1445, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.3, pelvisDropPx: 1.4,
      torsoLeanRad: -0.24, headNodRad: -0.07, px: 1.6, py: -40.1, offX: 10.2, offY: -30.6,
      angleRad: -2.26, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.3,
    }),
    axePoseKf({
      tMs: 1550, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.7, pelvisDropPx: 2.3,
      torsoLeanRad: -0.28, headNodRad: -0.09, px: 1.2, py: -39.2, offX: 10.6, offY: -29.6,
      angleRad: -2.34, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.6,
    }),
    axePoseKf({
      tMs: 1600, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.2, pelvisDropPx: 1.9,
      torsoLeanRad: 0.06, headNodRad: 0.0, px: 10.2, py: -34.2, offX: 2.0, offY: -22.8,
      angleRad: -1.16, perspective: 'overhead_hoist', trail: true, fullExt: true, expressive: true, cloth: -0.8,
    }),
    axePoseKf({
      tMs: AXE_CRIT_CLASH_START_MS, phase: 'contact', easing: 'linear', rootOffsetX: 3.4, pelvisDropPx: 2.2,
      torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.8, py: -29.4, offX: -2.0, offY: -18.2,
      angleRad: -0.44, perspective: 'overhead_hoist', trail: true, fullExt: true, expressive: true, cloth: -1.6,
    }),
    axePoseKf({
      tMs: AXE_CRIT_CLASH_START_MS + AXE_CRIT_CLASH_BEAT_A_MS, phase: 'anticipation', easing: 'linear', rootOffsetX: 3.4, pelvisDropPx: 2.2,
      torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.8, py: -29.4, offX: -2.0, offY: -18.2,
      angleRad: -0.44, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -1.6,
    }),
    axePoseKf({
      tMs: 2050, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 4.2, pelvisDropPx: 3.3,
      torsoLeanRad: 0.28, headNodRad: 0.07, px: 14.2, py: -28.0, offX: 2.6, offY: -20.2,
      angleRad: -0.34, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 2200, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: 4.9, pelvisDropPx: 4.4,
      torsoLeanRad: 0.35, headNodRad: 0.1, px: 14.6, py: -26.4, offX: 5.8, offY: -21.2,
      angleRad: -0.22, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -2.5,
    }),
    axePoseKf({
      tMs: 2258, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 2.5,
      torsoLeanRad: 0.35, headNodRad: 0.1, px: 14.4, py: -22.2, offX: -1.8, offY: -17.6,
      angleRad: 0.14, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.7,
    }),
    axePoseKf({
      tMs: 2280, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 2.1,
      torsoLeanRad: 0.36, headNodRad: 0.11, px: 13.6, py: -18.8, offX: -2.2, offY: -17.4,
      angleRad: 0.42, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.8,
    }),
    axePoseKf({
      tMs: 2355, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.6, pelvisDropPx: 2.0,
      torsoLeanRad: 0.36, headNodRad: 0.11, px: 13.2, py: -18.2, offX: -2.0, offY: -17.2,
      angleRad: 0.48, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
    }),
    axePoseKf({
      tMs: 2510, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.33, headNodRad: 0.09, px: 13.2, py: -18.4, offX: -1.8, offY: -17.0,
      angleRad: 0.46, fullExt: true, expressive: true, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 2610, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 2.2,
      torsoLeanRad: 0.22, headNodRad: 0.06, px: 10.4, py: -24.6, offX: 4.2, offY: -14.8,
      angleRad: -0.46, fullExt: true, expressive: true, cloth: 0.0,
    }),
    axePoseKf({
      tMs: 2700, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.16, headNodRad: 0.04, px: 3.4, py: -27.2, offX: 9.4, offY: -13.6,
      angleRad: -2.04, fullExt: false, cloth: 0.6,
    }),
    axePoseKf({
      tMs: 2920, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 1.8,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 3.0, py: -27.0, offX: 10.6, offY: -13.2,
      angleRad: -2.14, fullExt: false, cloth: 2.3,
    }),
    axePoseKf({
      tMs: 3130, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.8,
      torsoLeanRad: 0.13, headNodRad: 0.03, px: 2.75, py: -26.9, offX: 11.2, offY: -12.7,
      angleRad: -2.2, fullExt: false, cloth: 0.9,
    }),
    axeIdleGuardKf(3250, 'land', 'easeOutQuad'),
  ],
};

export const AXE_GRAZE_CLIP: WeaponAnimClip = {
  id: 'axe_graze',
  verdictKey: 'graze',
  durationMs: 1290,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeIdleGuardKf(0, 'dashCarry'),
    axePoseKf({
      tMs: 280, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.9,
      torsoLeanRad: 0.33, headNodRad: 0.07, px: 4.7, py: -24.8, offX: 9.8, offY: -13.2,
      angleRad: AXE_IDLE_ANGLE_RAD - 0.02, fullExt: false, cloth: -1.4,
    }),
    axePoseKf({
      tMs: 360, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.5, pelvisDropPx: 3.2,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 5.3, py: -24.4, offX: 14.8, offY: -14.2,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.02, fullExt: false, cloth: -1.9,
    }),
    axePoseKf({
      tMs: 441, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.7, pelvisDropPx: 3.2,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 5.3, py: -24.4, offX: 7.8, offY: -13.6,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.03, fullExt: false, cloth: -2.0,
    }),
    axePoseKf({
      tMs: 470, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.04, headNodRad: 0.01, px: 2.2, py: -30.0, offX: 0.4, offY: -16.2,
      angleRad: -2.26, fullExt: true, expressive: true, cloth: 0.2,
    }),
    axePoseKf({
      tMs: 520, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.9,
      torsoLeanRad: -0.14, headNodRad: -0.04, px: 2.2, py: -39.4, offX: -3.2, offY: -17.2,
      angleRad: -2.18, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.4,
    }),
    axePoseKf({
      tMs: 552, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.9,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 10.6, py: -31.8, offX: -4.0, offY: -16.8,
      angleRad: -0.68, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.5,
    }),
    axePoseKf({
      tMs: 580, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 1.4, pelvisDropPx: 1.9,
      torsoLeanRad: 0.24, headNodRad: 0.06, px: 12.6, py: -22.2, offX: -4.8, offY: -16.5,
      angleRad: 0.12, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.6,
    }),
    axePoseKf({
      tMs: 650, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.28, headNodRad: 0.08, px: 13.0, py: -20.6, offX: -4.2, offY: -16.2,
      angleRad: 0.28, fullExt: true, expressive: true, cloth: -1.4,
    }),
    axePoseKf({
      tMs: 760, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.1,
      torsoLeanRad: 0.18, headNodRad: 0.05, px: 9.0, py: -25.6, offX: 4.5, offY: -14.8,
      angleRad: -0.42, fullExt: true, expressive: true, cloth: 0.2,
    }),
    axePoseKf({
      tMs: 960, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 3.3, py: -27.2, offX: 9.8, offY: -13.4,
      angleRad: -2.06, fullExt: false, cloth: 2.1,
    }),
    axePoseKf({
      tMs: 1170, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.7,
      torsoLeanRad: 0.13, headNodRad: 0.02, px: 2.8, py: -26.9, offX: 11.1, offY: -12.7,
      angleRad: -2.18, fullExt: false, cloth: 0.8,
    }),
    axeIdleGuardKf(1290, 'land', 'easeOutQuad'),
  ],
};

export const AXE_WHIFF_CLIP: WeaponAnimClip = {
  id: 'axe_whiff',
  verdictKey: 'whiff',
  durationMs: 1260,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeIdleGuardKf(0, 'dashCarry'),
    axePoseKf({
      tMs: 260, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.9,
      torsoLeanRad: 0.33, headNodRad: 0.07, px: 4.7, py: -24.8, offX: 9.8, offY: -13.2,
      angleRad: AXE_IDLE_ANGLE_RAD - 0.02, fullExt: false, cloth: -1.4,
    }),
    axePoseKf({
      tMs: 332, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.5, pelvisDropPx: 3.2,
      torsoLeanRad: 0.39, headNodRad: 0.08, px: 5.4, py: -24.3, offX: 15.0, offY: -14.2,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.02, fullExt: false, cloth: -1.9,
    }),
    axePoseKf({
      tMs: 404, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.2,
      torsoLeanRad: 0.38, headNodRad: 0.08, px: 5.3, py: -24.4, offX: 7.6, offY: -13.5,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.04, fullExt: false, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 430, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.02, headNodRad: 0.0, px: 2.0, py: -30.5, offX: -0.4, offY: -16.4,
      angleRad: -2.38, fullExt: true, expressive: true, cloth: 0.3,
    }),
    axePoseKf({
      tMs: 488, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.8,
      torsoLeanRad: -0.2, headNodRad: -0.06, px: 1.75, py: -40.5, offX: -4.0, offY: -17.8,
      angleRad: -2.4, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.8,
    }),
    axePoseKf({
      tMs: 528, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 1.6,
      torsoLeanRad: 0.16, headNodRad: 0.03, px: 13.8, py: -30.5, offX: -3.0, offY: -17.6,
      angleRad: -0.62, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.0,
    }),
    axePoseKf({
      tMs: 572, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 4.4, pelvisDropPx: 1.9,
      torsoLeanRad: 0.36, headNodRad: 0.1, px: 14.4, py: -18.8, offX: -2.0, offY: -17.2,
      angleRad: 0.48, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.5,
    }),
    axePoseKf({
      tMs: 655, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 2.0,
      torsoLeanRad: 0.36, headNodRad: 0.1, px: 13.5, py: -19.0, offX: -1.8, offY: -17.0,
      angleRad: 0.46, fullExt: true, expressive: true, cloth: -2.1,
    }),
    axePoseKf({
      tMs: 745, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 2.2,
      torsoLeanRad: 0.2, headNodRad: 0.06, px: 9.6, py: -25.4, offX: 4.2, offY: -14.8,
      angleRad: -0.35, fullExt: true, expressive: true, cloth: 0.2,
    }),
    axePoseKf({
      tMs: 950, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 3.3, py: -27.2, offX: 9.8, offY: -13.4,
      angleRad: -2.06, fullExt: false, cloth: 2.1,
    }),
    axePoseKf({
      tMs: 1150, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.7,
      torsoLeanRad: 0.13, headNodRad: 0.02, px: 2.8, py: -26.9, offX: 11.1, offY: -12.7,
      angleRad: -2.18, fullExt: false, cloth: 0.8,
    }),
    axeIdleGuardKf(1260, 'land', 'easeOutQuad'),
  ],
};

export const AXE_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'axe_backlash',
  verdictKey: 'backlash',
  durationMs: AXE_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeIdleGuardKf(0, 'anticipation'),
    axePoseKf({
      tMs: 95, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.9,
      torsoLeanRad: 0.16, headNodRad: 0.02, px: 4.8, py: -31.8, offX: 7.2, offY: -14.8,
      angleRad: -1.42, fullExt: true, expressive: true, cloth: -0.4,
    }),
    axePoseKf({
      tMs: 168, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 2.4,
      torsoLeanRad: 0.28, headNodRad: 0.06, px: 12.6, py: -27.4, offX: -2.6, offY: -16.8,
      angleRad: -0.26, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.5,
    }),
    axePoseKf({
      tMs: 222, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 3.1,
      torsoLeanRad: 0.34, headNodRad: 0.1, px: 14.3, py: -23.8, offX: -2.4, offY: -17.2,
      angleRad: 0.72, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.2,
    }),
    axePoseKf({
      tMs: 262, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.6,
      torsoLeanRad: -0.26, headNodRad: -0.22, px: 2.2, py: -30.2, offX: 13.8, offY: -18.8,
      angleRad: -1.56, perspective: 'diagonal_backhand', fullExt: true, expressive: true, cloth: 2.6,
    }),
    axePoseKf({
      tMs: 410, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.1,
      torsoLeanRad: -0.2, headNodRad: -0.15, px: 1.4, py: -27.6, offX: 12.2, offY: -16.4,
      angleRad: -1.82, fullExt: true, expressive: true, cloth: 1.9,
    }),
    axePoseKf({
      tMs: 600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0,
      torsoLeanRad: 0.02, headNodRad: -0.02, px: 2.6, py: -27.4, offX: 11.4, offY: -13.6,
      angleRad: -2.08, fullExt: false, cloth: 0.7,
    }),
    axeIdleGuardKf(AXE_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const AXE_CLIP_SET = {
  idle: AXE_IDLE_CLIP,
  normal: AXE_NORMAL_CLIP,
  crit: AXE_CRIT_CLIP,
  graze: AXE_GRAZE_CLIP,
  whiff: AXE_WHIFF_CLIP,
  victory_flourish: AXE_VICTORY_FLOURISH_CLIP,
} as const;
