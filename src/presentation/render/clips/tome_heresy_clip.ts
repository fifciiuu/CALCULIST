import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import {
  TOME_CRIT_CLIP,
  TOME_IDLE_ANGLE_RAD,
  TOME_IDLE_ELBOW_FLEX_RAD,
} from './tome_clips.ts';

export const TOME_HERESY_PREFIX_END_MS = 1010;
export const TOME_HERESY_SEAL1_LAUNCH_MS = 560;
export const TOME_HERESY_HIT1_ABS_MS = 820;
export const TOME_HERESY_SEAL2_LAUNCH_MS = 1010;
export const TOME_HERESY_HIT2_ABS_MS = 1270;
export const TOME_HERESY_SEAL3_LAUNCH_MS = 1460;
export const TOME_HERESY_HIT3_ABS_MS = 1720;
export const TOME_HERESY_RESIST_START_MS = TOME_HERESY_HIT3_ABS_MS;
export const TOME_HERESY_RESIST_DURATION_MS = 210;
export const TOME_HERESY_HOIST_START_MS = TOME_HERESY_RESIST_START_MS + TOME_HERESY_RESIST_DURATION_MS;
export const TOME_HERESY_GLINT_START_MS = 2140;
export const TOME_HERESY_GLINT_END_MS = 2490;
export const TOME_HERESY_SNAP_START_MS = 2500;
export const TOME_HERESY_HIT4_ABS_MS = 2600;
export const TOME_HERESY_IMPLOSION_DURATION_MS = 340;
export const TOME_HERESY_SNAP_BURST_DURATION_MS = 340;
export const TOME_HERESY_HOLD_END_MS = 3550;
export const TOME_HERESY_SETTLE_CLOSED_MS = 4450;
export const TOME_HERESY_REOPEN_START_MS = 4900;
export const TOME_HERESY_REOPEN_END_MS = 5500;
export const TOME_HERESY_DURATION_MS = 6320;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface TomeHeresyKeyInput {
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
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics scholar builder obeying <= 0.55 rad Tome wrist cap and strict >= 6.0px off-hand reach across upward boss aim
function tomeHeresyKf(k: TomeHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const clampedWrist = Math.max(-0.24, Math.min(0.24, k.wristOffsetRad ?? 0));
  const foreAxis = k.weaponAngleRad - clampedWrist;
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.2 ? 2.2 : rawShAng < -1.6 ? -1.6 : rawShAng;
  const effForeAng = shAng + k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX ?? 14.0;
  let offY = k.offHandLocalY ?? -16.2;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.8;
  const minOffReach = 6.2;
  if (odist > maxOffReach && odist > 1e-4) {
    const s = maxOffReach / odist;
    offX = backShX + odx * s - k.rootOffsetX;
    offY = backShY + ody * s;
  } else if (odist < minOffReach && odist > 1e-4) {
    const s = minOffReach / odist;
    offX = backShX + odx * s - k.rootOffsetX;
    offY = backShY + ody * s;
  }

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
    offHandLocalX: offX,
    offHandLocalY: offY,
    weaponAngleRad: k.weaponAngleRad,
    gripMainDist: 0,
    gripOffDist: null,
    handSlide: 0,
    perspectiveState: k.perspectiveState ?? 'profile',
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

function tomeHeresyIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return tomeHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.8,
    torsoLeanRad: 0.07,
    headNodRad: 0.03,
    weaponAngleRad: TOME_IDLE_ANGLE_RAD,
    elbowFlexRad: TOME_IDLE_ELBOW_FLEX_RAD,
    wristOffsetRad: -0.05,
    offHandLocalX: 14.0,
    offHandLocalY: -16.2,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.16,
  });
}

const TOME_HERESY_PREFIX_KEYS: readonly WeaponAnimKeyframe[] = TOME_CRIT_CLIP.keyframes.filter(
  (k) => k.tMs <= TOME_HERESY_PREFIX_END_MS,
);

const TOME_HERESY_POST_PREFIX_KEYS: readonly WeaponAnimKeyframe[] = [
  tomeHeresyKf({
    tMs: 1240, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.5, pelvisDropPx: 2.3, torsoLeanRad: -0.05, headNodRad: -0.03,
    weaponAngleRad: -0.34, elbowFlexRad: 0.9, wristOffsetRad: -0.06,
    offHandLocalX: 13.8, offHandLocalY: -17.4, trailActive: false, clothSwayBias: 1.05,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_SEAL3_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 0.5, pelvisDropPx: 1.6, torsoLeanRad: -0.08, headNodRad: -0.09,
    weaponAngleRad: -0.58, elbowFlexRad: 0.62, wristOffsetRad: -0.06,
    offHandLocalX: 14.6, offHandLocalY: -22.2, trailActive: true, clothSwayBias: -1.65,
  }),
  tomeHeresyKf({
    tMs: 1650, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 0.1, pelvisDropPx: 1.9, torsoLeanRad: -0.04, headNodRad: -0.05,
    weaponAngleRad: -0.46, elbowFlexRad: 0.68, wristOffsetRad: -0.05,
    offHandLocalX: 14.6, offHandLocalY: -20.8, trailActive: false, clothSwayBias: 0.75,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_RESIST_START_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.4, pelvisDropPx: 2.5, torsoLeanRad: 0.06, headNodRad: 0.0,
    weaponAngleRad: -0.24, elbowFlexRad: 0.74, wristOffsetRad: -0.04,
    offHandLocalX: 14.8, offHandLocalY: -18.8, trailActive: false, clothSwayBias: 1.2,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_HOIST_START_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.7, pelvisDropPx: 2.35, torsoLeanRad: -0.05, headNodRad: -0.06,
    weaponAngleRad: -0.44, elbowFlexRad: 0.74, wristOffsetRad: -0.06,
    offHandLocalX: 14.6, offHandLocalY: -20.6, trailActive: false, clothSwayBias: 1.65,
  }),
  tomeHeresyKf({
    tMs: 2150, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.95, pelvisDropPx: 1.95, torsoLeanRad: -0.1, headNodRad: -0.1,
    weaponAngleRad: -0.6, elbowFlexRad: 0.66, wristOffsetRad: -0.06,
    offHandLocalX: 14.4, offHandLocalY: -23.6, trailActive: false, clothSwayBias: 2.15,
  }),
  tomeHeresyKf({
    tMs: 2360, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.1, pelvisDropPx: 1.7, torsoLeanRad: -0.13, headNodRad: -0.12,
    weaponAngleRad: -0.66, elbowFlexRad: 0.62, wristOffsetRad: -0.06,
    offHandLocalX: 14.2, offHandLocalY: -24.8, trailActive: false, clothSwayBias: 2.6,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_SNAP_START_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -1.15, pelvisDropPx: 1.65, torsoLeanRad: -0.14, headNodRad: -0.13,
    weaponAngleRad: -0.68, elbowFlexRad: 0.6, wristOffsetRad: -0.06,
    offHandLocalX: 14.2, offHandLocalY: -25.2, trailActive: false, clothSwayBias: 2.85,
  }),
  tomeHeresyKf({
    tMs: 2555, phase: 'swingArc', easing: 'easeOutQuad',
    rootOffsetX: 0.1, pelvisDropPx: 2.35, torsoLeanRad: 0.06, headNodRad: -0.01,
    weaponAngleRad: -0.28, elbowFlexRad: 0.68, wristOffsetRad: 0.02,
    offHandLocalX: 13.4, offHandLocalY: -21.2, trailActive: true, clothSwayBias: -1.9,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_HIT4_ABS_MS, phase: 'contact', easing: 'easeOutExpo',
    rootOffsetX: 1.2, pelvisDropPx: 3.1, torsoLeanRad: 0.22, headNodRad: 0.08,
    weaponAngleRad: 0.08, elbowFlexRad: 0.72, wristOffsetRad: 0.08,
    offHandLocalX: 12.2, offHandLocalY: -19.6, trailActive: true, clothSwayBias: 3.2,
  }),
  tomeHeresyKf({
    tMs: 2960, phase: 'contact', easing: 'easeOutQuad',
    rootOffsetX: 0.7, pelvisDropPx: 2.8, torsoLeanRad: 0.14, headNodRad: 0.06,
    weaponAngleRad: 0.04, elbowFlexRad: 0.74, wristOffsetRad: 0.06,
    offHandLocalX: 12.6, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 2.2,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_HOLD_END_MS, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: 0.2, pelvisDropPx: 2.2, torsoLeanRad: 0.05, headNodRad: 0.02,
    weaponAngleRad: -0.04, elbowFlexRad: 0.76, wristOffsetRad: 0.02,
    offHandLocalX: 13.4, offHandLocalY: -17.6, trailActive: false, clothSwayBias: 1.1,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_SETTLE_CLOSED_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.04, headNodRad: 0.03,
    weaponAngleRad: -0.1, elbowFlexRad: 0.76, wristOffsetRad: -0.02,
    offHandLocalX: 13.8, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_REOPEN_START_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.05, headNodRad: 0.03,
    weaponAngleRad: -0.16, elbowFlexRad: 0.72, wristOffsetRad: -0.03,
    offHandLocalX: 14.0, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3,
  }),
  tomeHeresyKf({
    tMs: TOME_HERESY_REOPEN_END_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 1.82, torsoLeanRad: 0.065, headNodRad: 0.03,
    weaponAngleRad: -0.24, elbowFlexRad: 0.7, wristOffsetRad: -0.04,
    offHandLocalX: 14.0, offHandLocalY: -16.3, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  }),
  tomeHeresyIdleAnchorKf(TOME_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const TOME_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'tome_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: TOME_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: TOME_HERESY_RESIST_START_MS,
      durationMs: TOME_HERESY_RESIST_DURATION_MS,
      kind: 'resist_dig_in',
      hitIndex: 3,
      pressForce: 0,
      targetSocket: 'torso',
    },
  ],
  glintWindows: [
    { startMs: TOME_HERESY_GLINT_START_MS, endMs: TOME_HERESY_GLINT_END_MS, airPullIntervalMs: 36 },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: TOME_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: [...TOME_HERESY_PREFIX_KEYS, ...TOME_HERESY_POST_PREFIX_KEYS],
};
