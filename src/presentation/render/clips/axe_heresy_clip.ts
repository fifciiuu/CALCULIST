import type { WeaponAnimClip, WeaponAnimKeyframe } from '../anim_clip.ts';
import { AXE_CRIT_CLIP } from './axe_clips.ts';
import { axeIdleGuardKf, axePoseKf } from './axe_flourish_clip.ts';

export const AXE_HERESY_DURATION_MS = 4620;
export const AXE_HERESY_PANIC_START_MS = 1080;
export const AXE_HERESY_PANIC_DURATION_MS = 280;
export const AXE_HERESY_RESIST_START_MS = 1510;
export const AXE_HERESY_RESIST_DURATION_MS = 130;
export const AXE_HERESY_YANK_HIT_ABS_MS = 1640;
export const AXE_HERESY_GLINT_START_MS = 2270;
export const AXE_HERESY_GLINT_END_MS = 2600;
export const AXE_HERESY_CLASH_START_MS = 2690;
export const AXE_HERESY_CLASH_BEAT_A_MS = 331;
export const AXE_HERESY_CLASH_DURATION_MS = 760;
export const AXE_HERESY_HIT4_ABS_MS = 3470;

const PREFIX_END_MS = 990;
const AXE_CRIT_PREFIX_KEYFRAMES = AXE_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= PREFIX_END_MS);

const AXE_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  axePoseKf({
    tMs: 1060, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 1.8,
    torsoLeanRad: 0.02, headNodRad: -0.01, px: 8.6, py: -33.6, offX: -1.4, offY: -17.0,
    angleRad: -0.96, perspective: 'diagonal_backhand', flipEdge: true, fullExt: true, expressive: true, cloth: -0.6,
  }),
  axePoseKf({
    tMs: 1160, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 2.4,
    torsoLeanRad: 0.22, headNodRad: 0.04, px: 8.2, py: -29.2, offX: 2.8, offY: -15.6,
    angleRad: -1.12, fullExt: true, expressive: true, cloth: -0.4,
  }),
  axePoseKf({
    tMs: 1320, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 2.2,
    torsoLeanRad: 0.3, headNodRad: 0.06, px: 13.4, py: -31.4, offX: -1.6, offY: -17.0,
    angleRad: -0.5, perspective: 'profile', trail: true, fullExt: true, expressive: true, cloth: -1.4,
  }),
  axePoseKf({
    tMs: 1470, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 3.4, pelvisDropPx: 2.1,
    torsoLeanRad: 0.32, headNodRad: 0.07, px: 14.6, py: -29.2, offX: -2.4, offY: -17.2,
    angleRad: -0.2, perspective: 'profile', fullExt: true, expressive: true, cloth: -1.8,
  }),
  axePoseKf({
    tMs: AXE_HERESY_RESIST_START_MS, phase: 'anticipation', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 2.6,
    torsoLeanRad: 0.22, headNodRad: 0.04, px: 14.2, py: -28.6, offX: -1.6, offY: -17.2,
    angleRad: -0.22, perspective: 'profile', fullExt: true, expressive: true, cloth: -1.1,
  }),
  axePoseKf({
    tMs: 1585, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 3.2,
    torsoLeanRad: 0.02, headNodRad: 0.0, px: 12.0, py: -27.6, offX: 0.8, offY: -17.4,
    angleRad: -0.24, perspective: 'profile', fullExt: true, expressive: true, cloth: 0.4,
  }),
  axePoseKf({
    tMs: AXE_HERESY_YANK_HIT_ABS_MS, phase: 'contact', easing: 'easeInQuad', rootOffsetX: -0.8, pelvisDropPx: 2.5,
    torsoLeanRad: -0.18, headNodRad: -0.05, px: 6.4, py: -27.2, offX: 5.2, offY: -16.8,
    angleRad: -0.68, perspective: 'diagonal_backhand', trail: true, fullExt: true, expressive: true, cloth: 2.0,
  }),
  axePoseKf({
    tMs: 1775, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.9,
    torsoLeanRad: -0.2, headNodRad: -0.06, px: 3.8, py: -34.6, offX: 4.6, offY: -20.2,
    angleRad: -1.48, perspective: 'overhead_hoist', trail: true, fullExt: true, expressive: true, cloth: 2.2,
  }),
  axePoseKf({
    tMs: 1930, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.2,
    torsoLeanRad: -0.19, headNodRad: -0.05, px: 2.4, py: -39.4, offX: 8.6, offY: -28.0,
    angleRad: -2.02, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 1.9,
  }),
  axePoseKf({
    tMs: 2150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 1.4,
    torsoLeanRad: -0.25, headNodRad: -0.07, px: 1.5, py: -40.2, offX: 10.2, offY: -30.6,
    angleRad: -2.22, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.2,
  }),
  axePoseKf({
    tMs: 2390, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.4, pelvisDropPx: 1.5,
    torsoLeanRad: -0.25, headNodRad: -0.07, px: 1.5, py: -40.1, offX: 10.2, offY: -30.5,
    angleRad: -2.28, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.4,
  }),
  axePoseKf({
    tMs: 2590, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.7, pelvisDropPx: 2.3,
    torsoLeanRad: -0.28, headNodRad: -0.09, px: 1.2, py: -39.2, offX: 10.6, offY: -29.6,
    angleRad: -2.35, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 2.7,
  }),
  axePoseKf({
    tMs: 2648, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.2, pelvisDropPx: 1.9,
    torsoLeanRad: 0.06, headNodRad: 0.0, px: 10.2, py: -34.2, offX: 2.0, offY: -22.8,
    angleRad: -1.16, perspective: 'overhead_hoist', trail: true, fullExt: true, expressive: true, cloth: -0.8,
  }),
  axePoseKf({
    tMs: AXE_HERESY_CLASH_START_MS, phase: 'contact', easing: 'linear', rootOffsetX: 3.4, pelvisDropPx: 2.2,
    torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.8, py: -29.4, offX: -2.0, offY: -18.2,
    angleRad: -0.44, perspective: 'overhead_hoist', trail: true, fullExt: true, expressive: true, cloth: -1.6,
  }),
  axePoseKf({
    tMs: AXE_HERESY_CLASH_START_MS + AXE_HERESY_CLASH_BEAT_A_MS, phase: 'anticipation', easing: 'linear', rootOffsetX: 3.4, pelvisDropPx: 2.2,
    torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.8, py: -29.4, offX: -2.0, offY: -18.2,
    angleRad: -0.44, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -1.6,
  }),
  axePoseKf({
    tMs: 3190, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 4.3, pelvisDropPx: 3.4,
    torsoLeanRad: 0.29, headNodRad: 0.07, px: 14.2, py: -27.8, offX: 2.8, offY: -20.2,
    angleRad: -0.33, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -2.1,
  }),
  axePoseKf({
    tMs: 3340, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: 5.0, pelvisDropPx: 4.5,
    torsoLeanRad: 0.36, headNodRad: 0.1, px: 14.6, py: -26.2, offX: 5.8, offY: -21.2,
    angleRad: -0.21, perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: -2.5,
  }),
  axePoseKf({
    tMs: 3440, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 2.5,
    torsoLeanRad: 0.35, headNodRad: 0.1, px: 14.4, py: -22.2, offX: -1.8, offY: -17.6,
    angleRad: 0.14, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.7,
  }),
  axePoseKf({
    tMs: AXE_HERESY_HIT4_ABS_MS, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 2.1,
    torsoLeanRad: 0.36, headNodRad: 0.11, px: 13.6, py: -18.8, offX: -2.2, offY: -17.4,
    angleRad: 0.42, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.8,
  }),
  axePoseKf({
    tMs: 3560, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.6, pelvisDropPx: 2.0,
    torsoLeanRad: 0.36, headNodRad: 0.11, px: 13.2, py: -18.2, offX: -2.0, offY: -17.2,
    angleRad: 0.48, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -2.6,
  }),
  axePoseKf({
    tMs: 3750, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 2.1,
    torsoLeanRad: 0.33, headNodRad: 0.09, px: 13.2, py: -18.4, offX: -1.8, offY: -17.0,
    angleRad: 0.46, fullExt: true, expressive: true, cloth: -2.1,
  }),
  axePoseKf({
    tMs: 3860, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 2.2,
    torsoLeanRad: 0.22, headNodRad: 0.06, px: 10.4, py: -24.6, offX: 4.2, offY: -14.8,
    angleRad: -0.46, fullExt: true, expressive: true, cloth: 0.0,
  }),
  axePoseKf({
    tMs: 3980, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.0,
    torsoLeanRad: 0.16, headNodRad: 0.04, px: 3.4, py: -27.2, offX: 9.4, offY: -13.6,
    angleRad: -2.04, fullExt: false, cloth: 0.6,
  }),
  axePoseKf({
    tMs: 4240, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 1.8,
    torsoLeanRad: 0.14, headNodRad: 0.03, px: 3.0, py: -27.0, offX: 10.6, offY: -13.2,
    angleRad: -2.14, fullExt: false, cloth: 2.3,
  }),
  axePoseKf({
    tMs: 4500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.8,
    torsoLeanRad: 0.13, headNodRad: 0.03, px: 2.75, py: -26.9, offX: 11.2, offY: -12.7,
    angleRad: -2.2, fullExt: false, cloth: 0.9,
  }),
  axeIdleGuardKf(AXE_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const AXE_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'axe_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: AXE_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  hitSlashStyles: ['axe_diag_down', 'axe_diag_up', 'axe_diag_up', 'axe_cleave'],
  defenderCues: [
    {
      tMs: AXE_HERESY_PANIC_START_MS,
      durationMs: AXE_HERESY_PANIC_DURATION_MS,
      kind: 'panic_backpedal',
      hitIndex: 2,
      pressForce: 0.35,
      targetSocket: 'torso',
    },
    {
      tMs: AXE_HERESY_RESIST_START_MS,
      durationMs: AXE_HERESY_RESIST_DURATION_MS,
      kind: 'resist_dig_in',
      hitIndex: 2,
      pressForce: 1.35,
      targetSocket: 'torso',
    },
    {
      tMs: AXE_HERESY_CLASH_START_MS,
      durationMs: AXE_HERESY_CLASH_DURATION_MS,
      kind: 'x_guard_clash',
      hitIndex: 3,
      pressForce: 1.95,
      targetSocket: 'weaponContactSocket',
    },
  ],
  contactHolds: [
    { hitIndex: 3, startMs: AXE_HERESY_CLASH_START_MS, endMs: 3440, bypassBridgeMs: 28 },
  ],
  glintWindows: [
    { startMs: AXE_HERESY_GLINT_START_MS, endMs: AXE_HERESY_GLINT_END_MS, airPullIntervalMs: 38 },
  ],
  slashCues: [
    {
      tMs: AXE_HERESY_CLASH_START_MS - 14,
      style: 'axe_clash_drop',
      hitIndex: 3,
      radiusScale: 1.08,
      maxLifeMs: 145,
      offsetY: -3,
      anchorMode: 'hand_main',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 260, laneT: 0, easing: 'easeInQuad' },
      { tMs: 500, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 3860, laneT: 1, easing: 'linear' },
      { tMs: 4480, laneT: 0, yOffsetPx: -14, easing: 'easeOutQuad' },
      { tMs: AXE_HERESY_DURATION_MS, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    ...AXE_CRIT_PREFIX_KEYFRAMES,
    ...AXE_HERESY_FINALE_KEYFRAMES,
  ],
};
