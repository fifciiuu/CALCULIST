import type { WeaponAnimClip, WeaponAnimKeyframe } from '../anim_clip.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS } from '../heresy_warp.ts';
import {
  SWORD_CRIT_CLASH_DURATION_MS,
  SWORD_CRIT_CLASH_START_MS,
  SWORD_CRIT_CLIP,
} from './sword_clips.ts';
import {
  GRIP_OFF_VOM_TAG,
  SWORD_IDLE_ANGLE_RAD,
  swordKf,
  swordPoseKf,
} from './sword_flourish_clip.ts';

export const SWORD_HERESY_DURATION_MS = 3180;
export const SWORD_HERESY_GUARD_START_MS = SWORD_CRIT_CLASH_START_MS;
export const SWORD_HERESY_GUARD_DURATION_MS = SWORD_CRIT_CLASH_DURATION_MS;
export const SWORD_HERESY_BLINK1_START_MS = 2120;
export const SWORD_HERESY_BLINK1_END_MS = SWORD_HERESY_BLINK1_START_MS + ECLIPSE_WARP_CROSSUP_MS;
export const SWORD_HERESY_PANIC_START_MS = 2300;
export const SWORD_HERESY_PANIC_DURATION_MS = 240;
export const SWORD_HERESY_HIT4_ABS_MS = 2670;
export const SWORD_HERESY_BLINK2_START_MS = 2870;
export const SWORD_HERESY_BLINK2_END_MS = SWORD_HERESY_BLINK2_START_MS + ECLIPSE_WARP_RETURN_MS;

const TAU = Math.PI * 2;
const PREFIX_END_MS = 2035;
const SWORD_CRIT_PREFIX_KEYFRAMES = SWORD_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= PREFIX_END_MS);

// Continues unwrapped wristNeutralOffsetRad seamlessly out of SWORD_CRIT_CLIP's Hit-3 follow-through
function unwrapFinaleWristTrack(
  finale: readonly WeaponAnimKeyframe[],
  seedWristNeutral: number,
): readonly WeaponAnimKeyframe[] {
  const out: WeaponAnimKeyframe[] = [];
  let prevWn = seedWristNeutral;
  for (let i = 0; i < finale.length; i += 1) {
    const kf = finale[i]!;
    let wn = kf.wristNeutralOffsetRad ?? 0;
    while (wn - prevWn > Math.PI) wn -= TAU;
    while (wn - prevWn < -Math.PI) wn += TAU;
    prevWn = wn;
    out.push(wn === kf.wristNeutralOffsetRad ? kf : { ...kf, wristNeutralOffsetRad: wn });
  }
  return out;
}

const RAW_SWORD_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_START_MS, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.0, pelvisDropPx: 1.8,
    torsoLeanRad: 0.2, headNodRad: 0.05, px: 12.6, py: -31.4, angleRad: -2.34 - TAU,
    gripOffDist: -6.4, perspective: 'profile', fullExt: true, expressive: true, cloth: -1.0,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_START_MS + 55, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 1.5,
    torsoLeanRad: 0.02, headNodRad: 0.0, px: 7.4, py: -35.8, angleRad: -2.38 - TAU,
    gripOffDist: -6.2, fullExt: true, cloth: 0.5,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_START_MS + 105, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.2,
    torsoLeanRad: -0.18, headNodRad: -0.05, px: 2.4, py: -39.6, angleRad: -2.36 - TAU,
    gripOffDist: -6.2, fullExt: true, cloth: 1.8,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK1_END_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 1.2,
    torsoLeanRad: -0.2, headNodRad: -0.06, px: 2.2, py: -39.9, angleRad: -2.4 - TAU,
    gripOffDist: -6.2, fullExt: true, cloth: 2.0,
  }),
  swordPoseKf({
    tMs: 2420, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.5, pelvisDropPx: 1.2,
    torsoLeanRad: -0.22, headNodRad: -0.06, px: 1.9, py: -40.2, angleRad: -2.44 - TAU,
    gripOffDist: -6.2, fullExt: true, cloth: 2.3,
  }),
  swordPoseKf({
    tMs: 2550, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.6, pelvisDropPx: 1.3,
    torsoLeanRad: -0.24, headNodRad: -0.07, px: 1.8, py: -40.3, angleRad: -2.46 - TAU,
    gripOffDist: -6.2, trail: true, fullExt: true, cloth: 2.5,
  }),
  swordPoseKf({
    tMs: 2590, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 1.8,
    torsoLeanRad: 0.06, headNodRad: 0.0, px: 9.8, py: -35.8, angleRad: -0.86 - TAU,
    perspective: 'profile', trail: true, fullExt: true, cloth: 0.3,
  }),
  swordPoseKf({
    tMs: 2630, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.8, pelvisDropPx: 1.8,
    torsoLeanRad: 0.24, headNodRad: 0.05, px: 14.2, py: -25.4, angleRad: 0.06 - TAU,
    perspective: 'profile', trail: true, fullExt: true, cloth: -1.8,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_HIT4_ABS_MS, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 1.9,
    torsoLeanRad: 0.34, headNodRad: 0.09, px: 12.6, py: -17.2, angleRad: 0.52 - TAU,
    perspective: 'profile', trail: true, fullExt: true, cloth: -2.8,
  }),
  swordPoseKf({
    tMs: 2765, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 2.0,
    torsoLeanRad: 0.36, headNodRad: 0.09, px: 12.0, py: -16.2, angleRad: 0.56 - TAU,
    perspective: 'profile', gripOffDist: -6.6, fullExt: true, cloth: -2.2,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_START_MS, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.8, pelvisDropPx: 1.8,
    torsoLeanRad: 0.22, headNodRad: 0.05, px: 11.4, py: -18.2, angleRad: 0.34 - TAU,
    perspective: 'profile', gripOffDist: -6.4, fullExt: true, cloth: -1.1,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_START_MS + 40, phase: 'land', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 1.6,
    torsoLeanRad: 0.1, headNodRad: 0.03, px: 10.6, py: -25.4, angleRad: -0.82 - TAU,
    gripOffDist: -6.2, fullExt: true, cloth: 0.2,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_START_MS + 75, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.2, pelvisDropPx: 1.5,
    torsoLeanRad: 0.07, headNodRad: 0.02, px: 7.8, py: -24.8, angleRad: -2.28 - TAU,
    gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.5,
  }),
  swordPoseKf({
    tMs: SWORD_HERESY_BLINK2_END_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 1.45,
    torsoLeanRad: 0.065, headNodRad: 0.015, px: 7.65, py: -24.4, angleRad: -2.36 - TAU,
    gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.35,
  }),
  swordKf({
    tMs: SWORD_HERESY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.4,
    torsoLeanRad: 0.06, headNodRad: 0.01, px: 7.6, py: -24.2, angleRad: SWORD_IDLE_ANGLE_RAD - TAU,
    wristNeutral: -8.184, gripOffDist: GRIP_OFF_VOM_TAG, cloth: 0.28,
  }),
];

const LAST_PREFIX_WN = SWORD_CRIT_PREFIX_KEYFRAMES[SWORD_CRIT_PREFIX_KEYFRAMES.length - 1]?.wristNeutralOffsetRad ?? -7.46;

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
      pressForce: 1.45,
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
    { startMs: 1450, endMs: 1830, airPullIntervalMs: 42 },
    { startMs: 2290, endMs: 2590, airPullIntervalMs: 40 },
  ],
  shoveCues: [
    {
      hitIndex: 2,
      direction: 1,
      desktopTargetPx: 36,
      portraitTargetPx: 18,
      reserveCrossupRoom: true,
      holdAfterSkid: true,
    },
    {
      hitIndex: 3,
      direction: -1,
      desktopTargetPx: 36,
      portraitTargetPx: 18,
      returnToHome: true,
      holdAfterSkid: false,
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 240, laneT: 0, easing: 'easeInQuad' },
      { tMs: 480, laneT: 1, easing: 'easeOutQuad' },
      { tMs: SWORD_HERESY_BLINK1_START_MS, laneT: 1, easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK1_START_MS + ECLIPSE_WARP_CROSSUP_MS / 2, laneT: 'crossup', easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK2_START_MS, laneT: 'crossup', easing: 'linear' },
      { tMs: SWORD_HERESY_BLINK2_START_MS + ECLIPSE_WARP_RETURN_MS / 2, laneT: 0, easing: 'linear' },
      { tMs: SWORD_HERESY_DURATION_MS, laneT: 0, easing: 'linear' },
    ],
  },
  keyframes: [
    ...SWORD_CRIT_PREFIX_KEYFRAMES,
    ...unwrapFinaleWristTrack(RAW_SWORD_HERESY_FINALE_KEYFRAMES, LAST_PREFIX_WN),
  ],
};
