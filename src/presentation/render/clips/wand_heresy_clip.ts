import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import {
  WAND_CRIT_BEAM_ANGLE_RAD,
  WAND_IDLE_ANGLE_RAD,
  WAND_IDLE_ELBOW_FLEX_RAD,
  WAND_IDLE_WRIST_OFFSET_RAD,
} from './wand_clips.ts';

export const WAND_HERESY_DART1_LAUNCH_MS = 340;
export const WAND_HERESY_HIT1_ABS_MS = 560;
export const WAND_HERESY_DART2_LAUNCH_MS = 640;
export const WAND_HERESY_HIT2_ABS_MS = 860;
export const WAND_HERESY_DART3_LAUNCH_MS = 940;
export const WAND_HERESY_HIT3_ABS_MS = 1160;
export const WAND_HERESY_VORTEX_START_MS = 1320;
export const WAND_HERESY_GLINT_START_MS = 1910;
export const WAND_HERESY_GLINT_END_MS = 2250;
export const WAND_HERESY_GUARD_START_MS = 1950;
export const WAND_HERESY_GUARD_DURATION_MS = 360;
export const WAND_HERESY_HIT4_ABS_MS = 2310;
export const WAND_HERESY_HERO_SKID_END_MS = 2870;
export const WAND_HERESY_RAIL_DURATION_MS = 980;
export const WAND_HERESY_RAIL_END_MS = WAND_HERESY_HIT4_ABS_MS + WAND_HERESY_RAIL_DURATION_MS;
export const WAND_HERESY_SMOKE_START_MS = 3130;
export const WAND_HERESY_SMOKE_DURATION_MS = 960;
export const WAND_HERESY_HOP_START_MS = 3470;
export const WAND_HERESY_HOP_LAUNCH_MS = 3630;
export const WAND_HERESY_HOP_LAND_MS = 4010;
export const WAND_HERESY_HOP_COMPRESS_END_MS = 4230;
export const WAND_HERESY_DURATION_MS = 5260;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface WandHeresyKeyInput {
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
  readonly braceTwoHand?: boolean | undefined;
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics conductor builder keeping wrist <= 0.65 rad and off-hand inside >= 6.0px reach across upward boss aim
function wandHeresyKf(k: WandHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const foreAxis = k.weaponAngleRad - (k.wristOffsetRad ?? 0);
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.3 ? 2.3 : rawShAng < -1.65 ? -1.65 : rawShAng;
  const effForeAng = shAng + k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX ?? -3.4;
  let offY = k.offHandLocalY ?? -16.2;
  if (k.braceTwoHand === true) {
    offX = mainX - k.rootOffsetX - Math.cos(foreAxis) * 0.85;
    offY = mainY - Math.sin(foreAxis) * 0.85 + 2.4;
  }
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

function wandHeresyIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return wandHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 2.0,
    torsoLeanRad: 0.08,
    headNodRad: 0.02,
    weaponAngleRad: WAND_IDLE_ANGLE_RAD,
    elbowFlexRad: WAND_IDLE_ELBOW_FLEX_RAD,
    wristOffsetRad: WAND_IDLE_WRIST_OFFSET_RAD,
    offHandLocalX: -3.4,
    offHandLocalY: -16.2,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.16,
  });
}

const WAND_HERESY_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  wandHeresyIdleAnchorKf(0, 'anticipation'),
  wandHeresyKf({
    tMs: 130, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.06, headNodRad: -0.04,
    weaponAngleRad: -0.8, elbowFlexRad: 0.98, wristOffsetRad: -0.26,
    offHandLocalX: -3.6, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 0.9,
  }),
  wandHeresyKf({
    tMs: 220, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -1.1, pelvisDropPx: 1.5, torsoLeanRad: -0.16, headNodRad: -0.08,
    weaponAngleRad: -0.96, elbowFlexRad: 0.94, wristOffsetRad: -0.22,
    offHandLocalX: -3.6, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 1.55,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_DART1_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 1.1, pelvisDropPx: 2.8, torsoLeanRad: 0.2, headNodRad: 0.06,
    weaponAngleRad: 0.24, elbowFlexRad: 0.42, wristOffsetRad: 0.18,
    offHandLocalX: -2.4, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -1.85,
  }),
  wandHeresyKf({
    tMs: 420, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 1.3, pelvisDropPx: 3.4, torsoLeanRad: 0.24, headNodRad: 0.09,
    weaponAngleRad: 0.46, elbowFlexRad: 0.62, wristOffsetRad: 0.2,
    offHandLocalX: -2.0, offHandLocalY: -14.4, trailActive: false, clothSwayBias: -1.4,
  }),
  wandHeresyKf({
    tMs: 520, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 0.7, pelvisDropPx: 3.5, torsoLeanRad: 0.18, headNodRad: 0.07,
    weaponAngleRad: 0.44, elbowFlexRad: 0.84, wristOffsetRad: 0.16,
    offHandLocalX: -2.4, offHandLocalY: -14.6, trailActive: false, clothSwayBias: -0.6,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_DART2_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: -0.3, pelvisDropPx: 1.6, torsoLeanRad: -0.1, headNodRad: -0.05,
    weaponAngleRad: -0.78, elbowFlexRad: 0.78, wristOffsetRad: -0.18,
    offHandLocalX: -3.4, offHandLocalY: -15.8, trailActive: true, clothSwayBias: 1.65,
  }),
  wandHeresyKf({
    tMs: 740, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: -0.7, pelvisDropPx: 1.4, torsoLeanRad: -0.14, headNodRad: -0.07,
    weaponAngleRad: -0.88, elbowFlexRad: 0.84, wristOffsetRad: -0.22,
    offHandLocalX: -3.6, offHandLocalY: -16.0, trailActive: false, clothSwayBias: 1.85,
  }),
  wandHeresyKf({
    tMs: 840, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.2, pelvisDropPx: 1.3, torsoLeanRad: -0.22, headNodRad: -0.1,
    weaponAngleRad: -1.02, elbowFlexRad: 0.98, wristOffsetRad: -0.22,
    offHandLocalX: -3.6, offHandLocalY: -16.0, trailActive: false, clothSwayBias: 2.2,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_DART3_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 1.4, pelvisDropPx: 3.0, torsoLeanRad: 0.24, headNodRad: 0.07,
    weaponAngleRad: 0.16, elbowFlexRad: 0.42, wristOffsetRad: 0.16,
    offHandLocalX: -2.2, offHandLocalY: -14.6, trailActive: true, clothSwayBias: -2.2,
  }),
  wandHeresyKf({
    tMs: 1040, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 0.9, pelvisDropPx: 3.1, torsoLeanRad: 0.18, headNodRad: 0.05,
    weaponAngleRad: 0.2, elbowFlexRad: 0.44, wristOffsetRad: 0.1,
    offHandLocalX: -1.4, offHandLocalY: -15.2, trailActive: false, clothSwayBias: -1.1,
  }),
  wandHeresyKf({
    tMs: 1115, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 0.25, pelvisDropPx: 3.1, torsoLeanRad: 0.12, headNodRad: 0.03,
    weaponAngleRad: 0.08, elbowFlexRad: 0.44, wristOffsetRad: 0.02,
    offHandLocalX: 5.6, offHandLocalY: -13.8, trailActive: false, clothSwayBias: -0.2,
  }),
  wandHeresyKf({
    tMs: 1180, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.35, pelvisDropPx: 3.1, torsoLeanRad: 0.06, headNodRad: 0.01,
    weaponAngleRad: -0.04, elbowFlexRad: 0.44, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: false, clothSwayBias: 0.65,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_VORTEX_START_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -0.6, pelvisDropPx: 3.6, torsoLeanRad: 0.08, headNodRad: 0.02,
    weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.44, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: false, clothSwayBias: 1.3,
  }),
  wandHeresyKf({
    tMs: 1650, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.9, pelvisDropPx: 3.9, torsoLeanRad: 0.1, headNodRad: 0.03,
    weaponAngleRad: -0.03, elbowFlexRad: 0.4, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: false, clothSwayBias: 1.9,
  }),
  wandHeresyKf({
    tMs: 1980, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.1, pelvisDropPx: 4.1, torsoLeanRad: 0.08, headNodRad: 0.04,
    weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.46, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: false, clothSwayBias: 2.4,
  }),
  wandHeresyKf({
    tMs: 2250, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -0.5, pelvisDropPx: 4.0, torsoLeanRad: 0.06, headNodRad: 0.02,
    weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.46, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: false, clothSwayBias: 2.8,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HIT4_ABS_MS, phase: 'contact', easing: 'easeOutExpo',
    rootOffsetX: 0.2, pelvisDropPx: 3.8, torsoLeanRad: -0.08, headNodRad: -0.04,
    weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.48, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: true, clothSwayBias: 3.2,
  }),
  wandHeresyKf({
    tMs: 2570, phase: 'contact', easing: 'easeOutQuad',
    rootOffsetX: -0.6, pelvisDropPx: 3.7, torsoLeanRad: -0.14, headNodRad: -0.06,
    weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.52, wristOffsetRad: -0.06,
    braceTwoHand: true, trailActive: true, clothSwayBias: 3.5,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HERO_SKID_END_MS, phase: 'contact', easing: 'linear',
    rootOffsetX: -0.5, pelvisDropPx: 3.4, torsoLeanRad: -0.1, headNodRad: -0.04,
    weaponAngleRad: -0.03, elbowFlexRad: 0.52, wristOffsetRad: -0.08,
    braceTwoHand: true, trailActive: true, clothSwayBias: 2.8,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_RAIL_END_MS, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: -0.2, pelvisDropPx: 2.9, torsoLeanRad: -0.03, headNodRad: -0.01,
    weaponAngleRad: -0.16, elbowFlexRad: 0.6, wristOffsetRad: -0.18,
    braceTwoHand: true, trailActive: false, clothSwayBias: 1.4,
  }),
  wandHeresyKf({
    tMs: 3380, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: -0.1, pelvisDropPx: 3.1, torsoLeanRad: 0.06, headNodRad: 0.02,
    weaponAngleRad: -0.24, elbowFlexRad: 0.74, wristOffsetRad: -0.26,
    offHandLocalX: 5.6, offHandLocalY: -13.8, trailActive: false, clothSwayBias: 1.1,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HOP_START_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: 0.14, headNodRad: 0.05,
    weaponAngleRad: -0.32, elbowFlexRad: 0.86, wristOffsetRad: -0.34,
    offHandLocalX: -1.8, offHandLocalY: -14.6, trailActive: false, clothSwayBias: 0.8,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HOP_LAUNCH_MS, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: 0.2, pelvisDropPx: 3.6, torsoLeanRad: 0.18, headNodRad: 0.06,
    weaponAngleRad: -0.38, elbowFlexRad: 0.94, wristOffsetRad: -0.4,
    offHandLocalX: -2.4, offHandLocalY: -14.8, trailActive: false, clothSwayBias: -0.6,
  }),
  wandHeresyKf({
    tMs: 3820, phase: 'backHop', easing: 'easeInOutCubic',
    rootOffsetX: 0.3, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04,
    weaponAngleRad: -0.44, elbowFlexRad: 0.98, wristOffsetRad: -0.42,
    offHandLocalX: -2.8, offHandLocalY: -15.4, trailActive: false, clothSwayBias: -1.6,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HOP_LAND_MS, phase: 'land', easing: 'easeInQuad',
    rootOffsetX: 0.2, pelvisDropPx: 3.4, torsoLeanRad: 0.14, headNodRad: 0.04,
    weaponAngleRad: -0.46, elbowFlexRad: 1.0, wristOffsetRad: -0.43,
    offHandLocalX: -2.8, offHandLocalY: -15.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.4,
  }),
  wandHeresyKf({
    tMs: WAND_HERESY_HOP_COMPRESS_END_MS, phase: 'land', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 2.35, torsoLeanRad: 0.1, headNodRad: 0.03,
    weaponAngleRad: -0.49, elbowFlexRad: 1.03, wristOffsetRad: -0.45,
    offHandLocalX: -3.4, offHandLocalY: -16.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3,
  }),
  wandHeresyKf({
    tMs: 4740, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 2.1, torsoLeanRad: 0.085, headNodRad: 0.025,
    weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: WAND_IDLE_ELBOW_FLEX_RAD, wristOffsetRad: WAND_IDLE_WRIST_OFFSET_RAD,
    offHandLocalX: -3.4, offHandLocalY: -16.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  }),
  wandHeresyIdleAnchorKf(WAND_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const WAND_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'wand_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: WAND_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: WAND_HERESY_GUARD_START_MS,
      durationMs: WAND_HERESY_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 3,
      pressForce: 0,
      targetSocket: 'torso',
    },
  ],
  glintWindows: [
    { startMs: WAND_HERESY_GLINT_START_MS, endMs: WAND_HERESY_GLINT_END_MS, airPullIntervalMs: 36 },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: WAND_HERESY_HIT4_ABS_MS, laneT: 0 },
      { tMs: WAND_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: WAND_HERESY_KEYFRAMES,
};
