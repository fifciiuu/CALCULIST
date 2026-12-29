import type { WeaponAnimClip, WeaponAnimKeyframe } from '../anim_clip.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS } from '../heresy_warp.ts';
import {
  GRIP_OFF_VOM_TAG,
  swordPoseKf,
  vomTagGuardKf,
} from './sword_flourish_clip.ts';

export const SWORD_HERESY_DURATION_MS = 4780;
export const SWORD_HERESY_GUARD_START_MS = 1080;
export const SWORD_HERESY_GUARD_DURATION_MS = 420;
export const SWORD_HERESY_BLINK1_START_MS = 2940;
export const SWORD_HERESY_BLINK1_END_MS = SWORD_HERESY_BLINK1_START_MS + ECLIPSE_WARP_CROSSUP_MS;
export const SWORD_HERESY_PANIC_START_MS = 3500;
export const SWORD_HERESY_PANIC_DURATION_MS = 240;
export const SWORD_HERESY_HIT4_ABS_MS = 3740;
export const SWORD_HERESY_BLINK2_START_MS = 4320;
export const SWORD_HERESY_BLINK2_END_MS = SWORD_HERESY_BLINK2_START_MS + ECLIPSE_WARP_RETURN_MS;

const TAU = Math.PI * 2;

// Unwraps adjacent wristNeutralOffsetRad values continuously across +-PI so linear interpolation never takes the long way around
function unwrapContinuousWristTrack(raw: readonly WeaponAnimKeyframe[]): readonly WeaponAnimKeyframe[] {
  const out: WeaponAnimKeyframe[] = [];
  let prevWn = raw[0]?.wristNeutralOffsetRad ?? 0;
  for (let i = 0; i < raw.length; i += 1) {
    const kf = raw[i]!;
    let wn = kf.wristNeutralOffsetRad ?? 0;
    if (i > 0) {
      while (wn - prevWn > Math.PI) wn -= TAU;
      while (wn - prevWn < -Math.PI) wn += TAU;
    }
    prevWn = wn;
    out.push(wn === kf.wristNeutralOffsetRad ? kf : { ...kf, wristNeutralOffsetRad: wn });
  }
  return out;
}

const RAW_SWORD_HERESY_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  vomTagGuardKf(0, 'dashCarry'),
  swordPoseKf({
    tMs: 280, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.1,
    torsoLeanRad: 0.36, headNodRad: 0.07, px: 9.6, py: -21.8, angleRad: -2.42,
    gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -1.6,
  }),
  swordPoseKf({
    tMs: 410, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.5,
    torsoLeanRad: 0.43, headNodRad: 0.09, px: 10.3, py: -21.1, angleRad: -2.4,
    gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
  }),
  swordPoseKf({
    tMs: 505, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.9, pelvisDropPx: 3.4,
    torsoLeanRad: 0.42, headNodRad: 0.08, px: 10.2, py: -21.3, angleRad: -2.38,
    gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: -2.2,
  }),
  swordPoseKf({
    tMs: 540, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 2.2,
    torsoLeanRad: -0.02, headNodRad: -0.01, px: 3.8, py: -31.5, angleRad: -2.44,
    fullExt: true, cloth: 0.5,
  }),
  swordPoseKf({
    tMs: 625, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.6,
    torsoLeanRad: -0.2, headNodRad: -0.05, px: 2.2, py: -39.8, angleRad: -2.46,
    gripOffDist: -6.2, fullExt: true, cloth: 1.8,
  }),
  swordPoseKf({
    tMs: 658, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.8,
    torsoLeanRad: 0.06, headNodRad: 0.0, px: 10.0, py: -35.2, angleRad: -0.92,
    perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: 0.2,
  }),
  swordPoseKf({
    tMs: 690, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.8, pelvisDropPx: 1.5,
    torsoLeanRad: 0.24, headNodRad: 0.05, px: 14.5, py: -27.2, angleRad: 0.22,
    perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: 720, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 1.1,
    torsoLeanRad: 0.32, headNodRad: 0.08, px: 15.2, py: -25.6, angleRad: 0.98,
    perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -2.6,
  }),
  swordPoseKf({
    tMs: 815, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.6, pelvisDropPx: 1.2,
    torsoLeanRad: 0.28, headNodRad: 0.07, px: 14.2, py: -24.2, angleRad: 0.92,
    perspective: 'diagonal_forehand', gripOffDist: -6.0, fullExt: true, cloth: -2.0,
  }),
  swordPoseKf({
    tMs: 920, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 1.4,
    torsoLeanRad: 0.18, headNodRad: 0.04, px: 12.6, py: -21.8, angleRad: 0.56,
    perspective: 'profile', gripOffDist: -5.8, fullExt: true, cloth: -0.8,
  }),
  swordPoseKf({
    tMs: 1030, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 1.6,
    torsoLeanRad: 0.05, headNodRad: 0.01, px: 10.6, py: -29.2, angleRad: -0.68,
    gripOffDist: -6.0, fullExt: true, cloth: 0.3,
  }),
  swordPoseKf({
    tMs: 1145, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 1.5,
    torsoLeanRad: -0.12, headNodRad: -0.03, px: 4.6, py: -37.8, angleRad: -1.86,
    gripOffDist: -6.2, fullExt: true, cloth: 1.2,
  }),
  swordPoseKf({
    tMs: 1240, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.3, pelvisDropPx: 1.4,
    torsoLeanRad: -0.2, headNodRad: -0.05, px: 2.2, py: -39.6, angleRad: -2.3,
    gripOffDist: -6.2, fullExt: true, cloth: 2.0,
  }),
  swordPoseKf({
    tMs: 1330, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.5, pelvisDropPx: 1.4,
    torsoLeanRad: -0.22, headNodRad: -0.06, px: 1.9, py: -40.0, angleRad: -2.36,
    gripOffDist: -6.2, fullExt: true, cloth: 2.2,
  }),
  swordPoseKf({
    tMs: 1372, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.9, pelvisDropPx: 1.6,
    torsoLeanRad: 0.06, headNodRad: 0.01, px: 9.8, py: -35.6, angleRad: -0.88,
    perspective: 'diagonal_backhand', trail: true, fullExt: true, cloth: 0.2,
  }),
  swordPoseKf({
    tMs: 1408, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.8, pelvisDropPx: 1.5,
    torsoLeanRad: 0.24, headNodRad: 0.05, px: 14.2, py: -27.5, angleRad: 0.22,
    perspective: 'diagonal_backhand', trail: true, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: 1440, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 1.3,
    torsoLeanRad: 0.32, headNodRad: 0.08, px: 15.2, py: -25.4, angleRad: 0.94,
    perspective: 'diagonal_backhand', trail: true, fullExt: true, cloth: -2.6,
  }),
  swordPoseKf({
    tMs: 1535, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.2, pelvisDropPx: 1.4,
    torsoLeanRad: 0.24, headNodRad: 0.06, px: 13.6, py: -22.2, angleRad: 0.72,
    perspective: 'diagonal_backhand', gripOffDist: -5.8, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: 1660, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.6,
    torsoLeanRad: 0.12, headNodRad: 0.03, px: 8.6, py: -18.2, angleRad: 0.24,
    perspective: 'profile', gripOffDist: -5.6, fullExt: true, cloth: -0.4,
  }),
  swordPoseKf({
    tMs: 1785, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.8,
    torsoLeanRad: 0.04, headNodRad: 0.01, px: 0.2, py: -18.2, angleRad: -0.82,
    gripOffDist: -5.6, fullExt: true, cloth: 0.6,
  }),
  swordPoseKf({
    tMs: 1915, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.1, pelvisDropPx: 2.0,
    torsoLeanRad: -0.05, headNodRad: -0.01, px: -6.4, py: -17.6, angleRad: -2.14,
    gripOffDist: -5.8, fullExt: true, cloth: 1.6,
  }),
  swordPoseKf({
    tMs: 2040, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.5, pelvisDropPx: 2.1,
    torsoLeanRad: -0.08, headNodRad: -0.02, px: -10.8, py: -16.8, angleRad: -2.84,
    gripOffDist: -6.4, fullExt: true, cloth: 2.2,
  }),
  swordPoseKf({
    tMs: 2260, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.7, pelvisDropPx: 2.3,
    torsoLeanRad: -0.1, headNodRad: -0.02, px: -11.4, py: -16.6, angleRad: -2.94,
    gripOffDist: -6.4, trail: true, fullExt: true, cloth: 2.5,
  }),
  swordPoseKf({
    tMs: 2305, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 2.1,
    torsoLeanRad: 0.14, headNodRad: 0.03, px: 2.4, py: -19.8, angleRad: -1.62,
    gripOffDist: -5.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, cloth: 0.4,
  }),
  swordPoseKf({
    tMs: 2345, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.6, pelvisDropPx: 2.0,
    torsoLeanRad: 0.28, headNodRad: 0.06, px: 12.4, py: -23.6, angleRad: -0.4,
    gripOffDist: -5.8, perspective: 'horizontal_forehand', trail: true, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: 2380, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.2, pelvisDropPx: 2.0,
    torsoLeanRad: 0.36, headNodRad: 0.09, px: 15.6, py: -25.2, angleRad: 0.08,
    perspective: 'horizontal_forehand', trail: true, fullExt: true, cloth: -2.8,
  }),
  swordPoseKf({
    tMs: 2510, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 2.0,
    torsoLeanRad: 0.34, headNodRad: 0.08, px: 14.8, py: -25.6, angleRad: 0.3,
    perspective: 'horizontal_forehand', gripOffDist: -6.0, fullExt: true, cloth: -2.2,
  }),
  swordPoseKf({
    tMs: 2720, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 3.4, pelvisDropPx: 1.9,
    torsoLeanRad: 0.24, headNodRad: 0.06, px: 13.8, py: -24.2, angleRad: 0.18,
    perspective: 'profile', gripOffDist: -5.8, fullExt: true, cloth: -1.4,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_START_MS, phase: 'followThrough', easing: 'linear', rootOffsetX: 2.6, pelvisDropPx: 1.8,
    torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.0, py: -23.4, angleRad: 0.04,
    perspective: 'profile', gripOffDist: -5.8, fullExt: true, cloth: -1.0,
  }),
  swordPoseKf({
    tMs: 3015, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.9, pelvisDropPx: 1.5,
    torsoLeanRad: 0.02, headNodRad: 0.0, px: 9.2, py: -31.5, angleRad: -1.08,
    gripOffDist: -6.0, fullExt: true, cloth: 0.4,
  }),
  swordPoseKf({
    tMs: 3085, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.2,
    torsoLeanRad: -0.18, headNodRad: -0.05, px: 2.4, py: -39.6, angleRad: -2.36,
    gripOffDist: -6.2, fullExt: true, cloth: 1.8,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_END_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 1.2,
    torsoLeanRad: -0.2, headNodRad: -0.06, px: 2.2, py: -39.9, angleRad: -2.4,
    gripOffDist: -6.2, fullExt: true, cloth: 2.0,
  }),
  swordPoseKf({
    tMs: 3420, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.5, pelvisDropPx: 1.2,
    torsoLeanRad: -0.22, headNodRad: -0.06, px: 1.9, py: -40.2, angleRad: -2.44,
    gripOffDist: -6.2, fullExt: true, cloth: 2.3,
  }),
  swordPoseKf({
    tMs: 3624, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.6, pelvisDropPx: 1.3,
    torsoLeanRad: -0.24, headNodRad: -0.07, px: 1.8, py: -40.3, angleRad: -2.46,
    gripOffDist: -6.2, trail: true, fullExt: true, cloth: 2.5,
  }),
  swordPoseKf({
    tMs: 3662, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 1.7,
    torsoLeanRad: 0.04, headNodRad: 0.0, px: 9.0, py: -37.2, angleRad: -1.28,
    perspective: 'profile', trail: true, fullExt: true, cloth: 0.3,
  }),
  swordPoseKf({
    tMs: 3702, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.4, pelvisDropPx: 2.1,
    torsoLeanRad: 0.24, headNodRad: 0.06, px: 14.2, py: -30.2, angleRad: -0.08,
    perspective: 'profile', trail: true, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_HIT4_ABS_MS, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.0, pelvisDropPx: 2.6,
    torsoLeanRad: 0.36, headNodRad: 0.1, px: 15.2, py: -25.6, angleRad: 0.92,
    perspective: 'profile', trail: true, fullExt: true, cloth: -2.8,
  }),
  swordPoseKf({
    tMs: 3860, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 2.4,
    torsoLeanRad: 0.32, headNodRad: 0.08, px: 14.6, py: -24.4, angleRad: 0.94,
    perspective: 'profile', gripOffDist: -6.0, fullExt: true, cloth: -2.2,
  }),
  swordPoseKf({
    tMs: 4040, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 3.2, pelvisDropPx: 1.9,
    torsoLeanRad: 0.22, headNodRad: 0.06, px: 13.6, py: -23.0, angleRad: 0.72,
    perspective: 'profile', gripOffDist: -5.8, fullExt: true, cloth: -1.3,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_START_MS, phase: 'followThrough', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 1.7,
    torsoLeanRad: 0.18, headNodRad: 0.04, px: 12.6, py: -22.2, angleRad: 0.42,
    perspective: 'profile', gripOffDist: -5.8, fullExt: true, cloth: -0.9,
  }),
  swordPoseKf({
    tMs: 4370, phase: 'land', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 1.6,
    torsoLeanRad: 0.1, headNodRad: 0.03, px: 10.6, py: -25.4, angleRad: -0.82,
    gripOffDist: -6.2, fullExt: true, cloth: 0.2,
  }),
  swordPoseKf({
    tMs: 4420, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.2, pelvisDropPx: 1.5,
    torsoLeanRad: 0.07, headNodRad: 0.02, px: 7.8, py: -24.8, angleRad: -2.28,
    gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.5,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_END_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 1.45,
    torsoLeanRad: 0.065, headNodRad: 0.015, px: 7.65, py: -24.4, angleRad: -2.36,
    gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.35,
  }),
  vomTagGuardKf(SWORD_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

// 4-Hit "The Ping-Pong Cross-Up" (~5.40s real incl. 620ms hitstops; zero back-hop, dual eclipse_warp_strips)
export const SWORD_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'sword_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: SWORD_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  hitSlashStyles: ['sword_horiz', 'sword_backhand', 'sword_deep_cleave', 'sword_vertical_cleave'],
  defenderCues: [
    {
      tMs: SWORD_HERESY_GUARD_START_MS,
      durationMs: SWORD_HERESY_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 1,
      pressForce: 1.5,
      targetSocket: 'weaponContactSocket',
    },
    {
      tMs: SWORD_HERESY_PANIC_START_MS,
      durationMs: SWORD_HERESY_PANIC_DURATION_MS,
      kind: 'panic_backpedal',
      hitIndex: 3,
      pressForce: 0.25,
      targetSocket: 'torso',
    },
  ],
  warpCues: [
    {
      kind: 'crossup',
      startMs: SWORD_HERESY_BLINK1_START_MS,
      durationMs: ECLIPSE_WARP_CROSSUP_MS,
      fromTarget: 'dash',
      toTarget: 'crossup',
      fromFacing: 1,
      toFacing: -1,
      seed: 0xec11,
    },
    {
      kind: 'return',
      startMs: SWORD_HERESY_BLINK2_START_MS,
      durationMs: ECLIPSE_WARP_RETURN_MS,
      fromTarget: 'crossup',
      toTarget: 'home',
      fromFacing: -1,
      toFacing: 1,
      seed: 0xec55,
    },
  ],
  glintWindows: [
    { startMs: 1760, endMs: 2300, airPullIntervalMs: 40 },
    { startMs: 3180, endMs: 3680, airPullIntervalMs: 38 },
  ],
  shoveCues: [
    {
      hitIndex: 2,
      direction: 1,
      desktopTargetPx: 38,
      portraitTargetPx: 19,
      reserveCrossupRoom: true,
      holdAfterSkid: true,
    },
    {
      hitIndex: 3,
      direction: -1,
      desktopTargetPx: 38,
      portraitTargetPx: 19,
      returnToHome: true,
      holdAfterSkid: false,
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 280, laneT: 0, easing: 'easeInQuad' },
      { tMs: 540, laneT: 1, easing: 'easeOutQuad' },
      { tMs: SWORD_HERESY_BLINK1_START_MS, laneT: 1, easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK1_START_MS + 112, laneT: 'crossup', easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK2_START_MS, laneT: 'crossup', easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK2_START_MS + 77, laneT: 0, easing: 'linear' },
      { tMs: SWORD_HERESY_DURATION_MS, laneT: 0, easing: 'linear' },
    ],
  },
  keyframes: unwrapContinuousWristTrack(RAW_SWORD_HERESY_KEYFRAMES),
};
