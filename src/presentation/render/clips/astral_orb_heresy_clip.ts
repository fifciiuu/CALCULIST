import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { ASTRAL_ORB_IDLE_ANGLE_RAD, ASTRAL_ORB_IDLE_ELBOW_FLEX_RAD } from './astral_orb_clips.ts';

export const ASTRAL_ORB_HERESY_DURATION_MS = 6860;
export const ASTRAL_ORB_HERESY_ORB_RELEASE_MS = 240;
export const ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS = 420;
export const ASTRAL_ORB_HERESY_ORBIT1_LAUNCH_MS = 640;
export const ASTRAL_ORB_HERESY_HIT1_ABS_MS = 1040;
export const ASTRAL_ORB_HERESY_ORBIT2_LAUNCH_MS = 1140;
export const ASTRAL_ORB_HERESY_HIT2_ABS_MS = 1540;
export const ASTRAL_ORB_HERESY_ORBIT3_LAUNCH_MS = 1660;
export const ASTRAL_ORB_HERESY_HIT3_ABS_MS = 2060;
export const ASTRAL_ORB_HERESY_SINGULARITY_START_MS = 2060;
export const ASTRAL_ORB_HERESY_MERGE_END_MS = 2250;
export const ASTRAL_ORB_HERESY_RESIST_SNAG_MS = 56;
export const ASTRAL_ORB_HERESY_DRAG_START_MS = ASTRAL_ORB_HERESY_MERGE_END_MS + ASTRAL_ORB_HERESY_RESIST_SNAG_MS;
export const ASTRAL_ORB_HERESY_DRAG_END_MS = 2900;
export const ASTRAL_ORB_HERESY_PINPOINT_START_MS = 2900;
export const ASTRAL_ORB_HERESY_HIT4_ABS_MS = 3120;
export const ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS = 380;
export const ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS = 240;
export const ASTRAL_ORB_HERESY_DESCENT_START_MS = 4350;
export const ASTRAL_ORB_HERESY_TOUCHDOWN_MS = 5100;
export const ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS = 5360;
export const ASTRAL_ORB_HERESY_REFORM_START_MS = 5480;
export const ASTRAL_ORB_HERESY_REFORM_END_MS = 5720;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface OrbHeresyKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponAngleRad?: number | undefined;
  readonly frontShAngRad?: number | undefined;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly expressiveSwing?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics conductor builder supporting explicit Arm-Spread frontShAngRad w/ <= 0.55 rad wrist cap
function orbHeresyKf(k: OrbHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const clampedWrist = Math.max(-0.22, Math.min(0.22, k.wristOffsetRad ?? 0));

  let shAng: number;
  let effForeAng: number;
  let weaponAngleRad: number;
  if (k.frontShAngRad !== undefined) {
    shAng = Math.max(-2.25, Math.min(2.25, k.frontShAngRad));
    effForeAng = shAng + k.elbowFlexRad;
    weaponAngleRad = Math.PI * 0.5 - effForeAng + clampedWrist;
  } else {
    weaponAngleRad = k.weaponAngleRad ?? ASTRAL_ORB_IDLE_ANGLE_RAD;
    const foreAxis = weaponAngleRad - clampedWrist;
    const foreAng = Math.PI * 0.5 - foreAxis;
    const rawShAng = foreAng - k.elbowFlexRad;
    shAng = rawShAng > 2.25 ? 2.25 : rawShAng < -1.85 ? -1.85 : rawShAng;
    effForeAng = shAng + k.elbowFlexRad;
  }
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX ?? 14.0;
  let offY = k.offHandLocalY ?? -15.0;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.8;
  const minOffReach = 7.4;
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
    weaponAngleRad,
    gripMainDist: 0,
    gripOffDist: null,
    handSlide: 0,
    perspectiveState: k.perspectiveState ?? 'profile',
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    expressiveSwing: k.expressiveSwing,
    clothSwayBias: k.clothSwayBias,
  };
}

function idleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return orbHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.8,
    torsoLeanRad: 0.06,
    headNodRad: 0.02,
    weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD,
    elbowFlexRad: ASTRAL_ORB_IDLE_ELBOW_FLEX_RAD,
    wristOffsetRad: -0.04,
    offHandLocalX: 13.8,
    offHandLocalY: -14.8,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.14,
  });
}

export const ASTRAL_ORB_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'astral_orb_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: ASTRAL_ORB_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: ASTRAL_ORB_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: [
    idleAnchorKf(0, 'anticipation'),
    orbHeresyKf({ tMs: 240, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 1.2, torsoLeanRad: -0.06, headNodRad: -0.06, weaponAngleRad: -0.46, elbowFlexRad: 0.86, wristOffsetRad: -0.06, offHandLocalX: 14.8, offHandLocalY: -22.8, trailActive: false, expressiveSwing: true, clothSwayBias: 1.2 }),
    orbHeresyKf({ tMs: 420, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 0.6, torsoLeanRad: -0.08, headNodRad: -0.08, weaponAngleRad: -0.68, elbowFlexRad: 0.78, wristOffsetRad: -0.06, offHandLocalX: 15.2, offHandLocalY: -25.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.5 }),
    orbHeresyKf({ tMs: 680, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 0.7, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: 0.34, elbowFlexRad: 0.72, wristOffsetRad: 0.06, offHandLocalX: 14.4, offHandLocalY: -13.6, trailActive: false, expressiveSwing: true, clothSwayBias: 1.1 }),
    orbHeresyKf({ tMs: 1020, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 0.6, torsoLeanRad: -0.06, headNodRad: -0.04, weaponAngleRad: -0.38, elbowFlexRad: 0.54, wristOffsetRad: -0.06, offHandLocalX: 16.0, offHandLocalY: -21.8, trailActive: true, expressiveSwing: true, clothSwayBias: -1.4 }),
    orbHeresyKf({ tMs: 1220, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 0.5, torsoLeanRad: -0.1, headNodRad: -0.08, weaponAngleRad: -0.82, elbowFlexRad: 0.76, wristOffsetRad: -0.06, offHandLocalX: 15.6, offHandLocalY: -26.0, trailActive: false, expressiveSwing: true, clothSwayBias: 1.3 }),
    orbHeresyKf({ tMs: 1520, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 0.7, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: 0.18, elbowFlexRad: 0.54, wristOffsetRad: 0.08, offHandLocalX: 15.8, offHandLocalY: -15.4, trailActive: true, expressiveSwing: true, clothSwayBias: -1.5 }),
    orbHeresyKf({ tMs: 1760, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 0.7, torsoLeanRad: -0.04, headNodRad: 0.0, weaponAngleRad: -0.32, elbowFlexRad: 0.94, wristOffsetRad: -0.04, offHandLocalX: 14.2, offHandLocalY: -19.2, trailActive: false, expressiveSwing: true, clothSwayBias: 1.2 }),
    orbHeresyKf({ tMs: 2040, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 0.6, torsoLeanRad: 0.14, headNodRad: 0.02, weaponAngleRad: -0.06, elbowFlexRad: 0.52, wristOffsetRad: 0.06, offHandLocalX: 16.4, offHandLocalY: -18.6, trailActive: true, expressiveSwing: true, clothSwayBias: -1.6 }),
    orbHeresyKf({ tMs: 2300, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 0.5, torsoLeanRad: -0.06, headNodRad: -0.05, weaponAngleRad: -0.46, elbowFlexRad: 0.68, wristOffsetRad: -0.04, offHandLocalX: 16.6, offHandLocalY: -22.2, trailActive: false, expressiveSwing: true, clothSwayBias: 1.9 }),
    orbHeresyKf({ tMs: 2660, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 0.4, torsoLeanRad: -0.1, headNodRad: -0.06, weaponAngleRad: -0.58, elbowFlexRad: 0.66, wristOffsetRad: -0.04, offHandLocalX: 16.4, offHandLocalY: -23.4, trailActive: false, expressiveSwing: true, clothSwayBias: 2.3 }),
    orbHeresyKf({ tMs: 2900, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 0.7, torsoLeanRad: 0.06, headNodRad: 0.04, frontShAngRad: 0.48, elbowFlexRad: 1.18, wristOffsetRad: 0.0, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, expressiveSwing: true, clothSwayBias: 1.5 }),
    orbHeresyKf({ tMs: 3040, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.3, pelvisDropPx: 0.9, torsoLeanRad: 0.1, headNodRad: 0.06, frontShAngRad: 0.36, elbowFlexRad: 1.38, wristOffsetRad: 0.0, offHandLocalX: 10.6, offHandLocalY: -21.2, trailActive: false, expressiveSwing: true, clothSwayBias: 1.0 }),
    orbHeresyKf({ tMs: 3080, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: -0.4, pelvisDropPx: 0.7, torsoLeanRad: 0.0, headNodRad: -0.02, frontShAngRad: -0.42, elbowFlexRad: 0.86, wristOffsetRad: 0.0, offHandLocalX: 14.4, offHandLocalY: -23.8, trailActive: true, expressiveSwing: true, clothSwayBias: -1.8 }),
    orbHeresyKf({ tMs: 3106, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.6, pelvisDropPx: 0.5, torsoLeanRad: -0.08, headNodRad: -0.08, frontShAngRad: -1.22, elbowFlexRad: 0.56, wristOffsetRad: 0.0, offHandLocalX: 17.2, offHandLocalY: -26.2, trailActive: true, expressiveSwing: true, clothSwayBias: -2.4 }),
    orbHeresyKf({ tMs: 3136, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.9, pelvisDropPx: 0.4, torsoLeanRad: -0.14, headNodRad: -0.12, frontShAngRad: -1.78, elbowFlexRad: 0.42, wristOffsetRad: 0.0, offHandLocalX: 18.2, offHandLocalY: -27.2, trailActive: true, expressiveSwing: true, clothSwayBias: 2.8 }),
    orbHeresyKf({ tMs: 3580, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 0.5, torsoLeanRad: -0.13, headNodRad: -0.11, frontShAngRad: -1.74, elbowFlexRad: 0.44, wristOffsetRad: 0.0, offHandLocalX: 18.0, offHandLocalY: -27.0, trailActive: false, expressiveSwing: true, clothSwayBias: 2.4 }),
    orbHeresyKf({ tMs: 3960, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 0.6, torsoLeanRad: -0.1, headNodRad: -0.08, frontShAngRad: -1.58, elbowFlexRad: 0.5, wristOffsetRad: 0.0, offHandLocalX: 17.2, offHandLocalY: -25.8, trailActive: false, expressiveSwing: true, clothSwayBias: 1.8 }),
    orbHeresyKf({ tMs: 4240, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 0.8, torsoLeanRad: -0.04, headNodRad: -0.04, frontShAngRad: -0.92, elbowFlexRad: 0.72, wristOffsetRad: 0.0, offHandLocalX: 15.8, offHandLocalY: -22.2, trailActive: false, expressiveSwing: true, clothSwayBias: 1.2 }),
    orbHeresyKf({ tMs: 4520, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.0, torsoLeanRad: 0.02, headNodRad: 0.0, frontShAngRad: -0.14, elbowFlexRad: 0.9, wristOffsetRad: 0.0, offHandLocalX: 14.6, offHandLocalY: -18.4, trailActive: false, expressiveSwing: true, clothSwayBias: 0.8 }),
    orbHeresyKf({ tMs: 4920, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.3, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: 0.14, elbowFlexRad: 0.82, wristOffsetRad: -0.02, offHandLocalX: 14.2, offHandLocalY: -16.2, trailActive: false, expressiveSwing: true, clothSwayBias: 0.45 }),
    orbHeresyKf({ tMs: 5220, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.1, torsoLeanRad: 0.1, headNodRad: 0.05, weaponAngleRad: 0.18, elbowFlexRad: 0.88, wristOffsetRad: -0.02, offHandLocalX: 14.0, offHandLocalY: -14.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.55 }),
    orbHeresyKf({ tMs: 5480, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.06, elbowFlexRad: 0.78, wristOffsetRad: -0.04, offHandLocalX: 14.4, offHandLocalY: -15.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    orbHeresyKf({ tMs: 5760, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: 0.04, elbowFlexRad: 0.76, wristOffsetRad: -0.04, offHandLocalX: 14.0, offHandLocalY: -15.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    idleAnchorKf(ASTRAL_ORB_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};
