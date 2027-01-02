import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const ASTRAL_ORB_IDLE_ANGLE_RAD = 0.06;
export const ASTRAL_ORB_IDLE_ELBOW_FLEX_RAD = 0.78;
export const ASTRAL_ORB_NORMAL_CAST_ANGLE_RAD = -0.04;
export const ASTRAL_ORB_CRIT_INHALE_START_MS = 1500;
export const ASTRAL_ORB_CRIT_INHALE_END_MS = 2460;
export const ASTRAL_ORB_CRIT_SHIELD_EYES_START_MS = 1540;
export const ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS = 440;
export const ASTRAL_ORB_CRIT_GUARD_BREAK_START_MS = 1995;
export const ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS = 445;
export const ASTRAL_ORB_VICTORY_DURATION_MS = 2000;
export const ASTRAL_ORB_BACKLASH_DURATION_MS = 780;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface OrbKeyInput {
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
  readonly expressiveSwing?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics conductor builder obeying <= 0.55 rad wrist-lock cap and strict 2-bone IK reach on both arms
function orbKf(k: OrbKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const clampedWrist = Math.max(-0.28, Math.min(0.28, k.wristOffsetRad ?? 0));
  const foreAxis = k.weaponAngleRad - clampedWrist;
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.25 ? 2.25 : rawShAng < -1.6 ? -1.6 : rawShAng;
  const effForeAng = shAng + k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX ?? 17.4;
  let offY = k.offHandLocalY ?? -18.8;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 15.2;
  const minOffReach = 7.0;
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
    expressiveSwing: k.expressiveSwing,
    clothSwayBias: k.clothSwayBias,
  };
}

function orbIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return orbKf({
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

export const ASTRAL_ORB_IDLE_CLIP: WeaponAnimClip = {
  id: 'astral_orb_idle',
  durationMs: 667,
  keyframes: [
    orbIdleAnchorKf(0, 'land'),
    orbKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 2.1, torsoLeanRad: 0.075, headNodRad: 0.03, weaponAngleRad: 0.08, elbowFlexRad: 0.75, wristOffsetRad: -0.03, offHandLocalX: 14.0, offHandLocalY: -14.5, trailActive: false, allowFullExtension: false, clothSwayBias: 0.34 }),
    orbKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.3, torsoLeanRad: 0.085, headNodRad: 0.04, weaponAngleRad: 0.09, elbowFlexRad: 0.72, wristOffsetRad: -0.02, offHandLocalX: 14.2, offHandLocalY: -14.3, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    orbKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.05, pelvisDropPx: 2.0, torsoLeanRad: 0.07, headNodRad: 0.03, weaponAngleRad: 0.07, elbowFlexRad: 0.76, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    orbIdleAnchorKf(667, 'land', 'easeInOutCubic'),
  ],
};

export const ASTRAL_ORB_NORMAL_CLIP: WeaponAnimClip = {
  id: 'astral_orb_normal',
  verdictKey: 'normal',
  durationMs: 1500,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 1500, laneT: 0 },
    ],
  },
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 180, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.7, pelvisDropPx: 2.1, torsoLeanRad: -0.07, headNodRad: -0.03, weaponAngleRad: -0.58, elbowFlexRad: 1.24, wristOffsetRad: -0.1, offHandLocalX: 14.2, offHandLocalY: -22.2, trailActive: false, clothSwayBias: 0.95 }),
    orbKf({ tMs: 280, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.25, torsoLeanRad: -0.09, headNodRad: -0.04, weaponAngleRad: -0.64, elbowFlexRad: 1.32, wristOffsetRad: -0.12, offHandLocalX: 14.0, offHandLocalY: -22.8, trailActive: false, clothSwayBias: 1.2 }),
    orbKf({ tMs: 380, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 1.9, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: ASTRAL_ORB_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.48, wristOffsetRad: 0.08, offHandLocalX: 14.8, offHandLocalY: -14.8, trailActive: true, clothSwayBias: -1.6 }),
    orbKf({ tMs: 560, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.5, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -0.06, elbowFlexRad: 0.58, wristOffsetRad: 0.04, offHandLocalX: 14.4, offHandLocalY: -14.8, trailActive: true, clothSwayBias: 0.6 }),
    orbKf({ tMs: 840, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.95, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: -0.02, elbowFlexRad: 0.68, wristOffsetRad: -0.01, offHandLocalX: 14.0, offHandLocalY: -14.8, trailActive: false, clothSwayBias: 0.38 }),
    orbKf({ tMs: 1180, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: 0.03, elbowFlexRad: 0.75, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    orbIdleAnchorKf(1500, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_CRIT_CLIP: WeaponAnimClip = {
  id: 'astral_orb_crit',
  verdictKey: 'crit',
  durationMs: 5190,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: ASTRAL_ORB_CRIT_SHIELD_EYES_START_MS,
      durationMs: ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS,
      kind: 'shield_eyes_brace',
      hitIndex: 2,
      pressForce: 1.15,
      targetSocket: 'feet',
    },
    {
      tMs: ASTRAL_ORB_CRIT_GUARD_BREAK_START_MS,
      durationMs: ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 2,
      pressForce: 1.45,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 5190, laneT: 0 },
    ],
  },
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 440, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.2, torsoLeanRad: 0.08, headNodRad: 0.04, weaponAngleRad: 0.34, elbowFlexRad: 0.74, wristOffsetRad: 0.06, offHandLocalX: 14.2, offHandLocalY: -13.2, trailActive: false, clothSwayBias: 1.1 }),
    orbKf({ tMs: 680, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.85, pelvisDropPx: 1.95, torsoLeanRad: -0.04, headNodRad: -0.04, weaponAngleRad: -0.34, elbowFlexRad: 0.52, wristOffsetRad: -0.06, offHandLocalX: 15.8, offHandLocalY: -20.6, trailActive: true, clothSwayBias: -1.4 }),
    orbKf({ tMs: 960, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 2.05, torsoLeanRad: -0.08, headNodRad: -0.1, weaponAngleRad: -0.84, elbowFlexRad: 0.82, wristOffsetRad: -0.08, offHandLocalX: 15.0, offHandLocalY: -25.8, trailActive: false, clothSwayBias: 1.2 }),
    orbKf({ tMs: 1150, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 2.15, torsoLeanRad: 0.14, headNodRad: 0.06, weaponAngleRad: 0.2, elbowFlexRad: 0.54, wristOffsetRad: 0.1, offHandLocalX: 15.8, offHandLocalY: -15.4, trailActive: true, clothSwayBias: -1.5 }),
    orbKf({ tMs: ASTRAL_ORB_CRIT_INHALE_START_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.4, torsoLeanRad: 0.08, headNodRad: 0.08, weaponAngleRad: 0.32, elbowFlexRad: 0.68, wristOffsetRad: 0.06, offHandLocalX: 14.8, offHandLocalY: -13.2, trailActive: false, clothSwayBias: 1.2 }),
    orbKf({ tMs: 1820, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.75, torsoLeanRad: 0.12, headNodRad: 0.1, weaponAngleRad: 0.42, elbowFlexRad: 0.62, wristOffsetRad: 0.08, offHandLocalX: 15.2, offHandLocalY: -12.6, trailActive: false, clothSwayBias: 1.7 }),
    orbKf({ tMs: 2150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.85, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.08, weaponAngleRad: 0.34, elbowFlexRad: 0.66, wristOffsetRad: 0.06, offHandLocalX: 15.0, offHandLocalY: -12.8, trailActive: false, clothSwayBias: 2.1 }),
    orbKf({ tMs: 2405, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 2.2, torsoLeanRad: -0.04, headNodRad: -0.04, weaponAngleRad: -0.44, elbowFlexRad: 0.62, wristOffsetRad: -0.04, offHandLocalX: 15.4, offHandLocalY: -19.2, trailActive: true, expressiveSwing: true, clothSwayBias: -1.4 }),
    orbKf({ tMs: 2485, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.6, pelvisDropPx: 1.9, torsoLeanRad: -0.14, headNodRad: -0.12, weaponAngleRad: -1.04, elbowFlexRad: 0.56, wristOffsetRad: -0.08, offHandLocalX: 15.8, offHandLocalY: -24.6, trailActive: true, expressiveSwing: true, clothSwayBias: 2.6 }),
    orbKf({ tMs: 2980, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.15, torsoLeanRad: -0.06, headNodRad: -0.04, weaponAngleRad: -0.52, elbowFlexRad: 0.68, wristOffsetRad: -0.04, offHandLocalX: 14.8, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 1.4 }),
    orbKf({ tMs: 3720, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.05, torsoLeanRad: 0.03, headNodRad: 0.02, weaponAngleRad: 0.12, elbowFlexRad: 0.74, wristOffsetRad: -0.02, offHandLocalX: 14.0, offHandLocalY: -15.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.6 }),
    orbKf({ tMs: 4480, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.88, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: 0.08, elbowFlexRad: 0.77, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    orbIdleAnchorKf(5190, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_GRAZE_CLIP: WeaponAnimClip = {
  id: 'astral_orb_graze',
  verdictKey: 'graze',
  durationMs: 1220,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.05, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: -0.48, elbowFlexRad: 1.18, wristOffsetRad: -0.12, offHandLocalX: 14.4, offHandLocalY: -18.8, trailActive: false, clothSwayBias: 0.8 }),
    orbKf({ tMs: 320, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.95, torsoLeanRad: 0.14, headNodRad: 0.05, weaponAngleRad: 0.08, elbowFlexRad: 0.54, wristOffsetRad: 0.12, offHandLocalX: 14.4, offHandLocalY: -15.2, trailActive: true, clothSwayBias: -1.3 }),
    orbKf({ tMs: 600, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 1.95, torsoLeanRad: 0.08, headNodRad: 0.03, weaponAngleRad: 0.02, elbowFlexRad: 0.68, wristOffsetRad: 0.03, offHandLocalX: 14.1, offHandLocalY: -15.0, trailActive: false, clothSwayBias: 0.45 }),
    orbKf({ tMs: 900, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.88, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: 0.04, elbowFlexRad: 0.74, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    orbIdleAnchorKf(1220, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_WHIFF_CLIP: WeaponAnimClip = {
  id: 'astral_orb_whiff',
  verdictKey: 'whiff',
  durationMs: 1080,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 200, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.0, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -0.44, elbowFlexRad: 1.12, wristOffsetRad: -0.1, offHandLocalX: 14.4, offHandLocalY: -18.2, trailActive: false, clothSwayBias: 0.6 }),
    orbKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.1, torsoLeanRad: 0.14, headNodRad: 0.08, weaponAngleRad: 0.22, elbowFlexRad: 0.62, wristOffsetRad: 0.18, offHandLocalX: 14.2, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -0.95 }),
    orbKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.09, weaponAngleRad: 0.12, elbowFlexRad: 0.86, wristOffsetRad: 0.04, offHandLocalX: 14.0, offHandLocalY: -14.9, trailActive: false, clothSwayBias: -0.3 }),
    orbKf({ tMs: 800, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.07, headNodRad: 0.04, weaponAngleRad: 0.08, elbowFlexRad: 0.8, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    orbIdleAnchorKf(1080, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'astral_orb_backlash',
  verdictKey: 'backlash',
  durationMs: ASTRAL_ORB_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 140, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.13, headNodRad: 0.06, weaponAngleRad: -0.18, elbowFlexRad: 0.84, wristOffsetRad: -0.06, offHandLocalX: 15.8, offHandLocalY: -22.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    orbKf({ tMs: 235, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.1, torsoLeanRad: 0.17, headNodRad: 0.1, weaponAngleRad: -0.26, elbowFlexRad: 0.9, wristOffsetRad: -0.08, offHandLocalX: 14.8, offHandLocalY: -23.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.72 }),
    orbKf({ tMs: 268, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.34, headNodRad: -0.3, weaponAngleRad: -0.78, elbowFlexRad: 1.56, wristOffsetRad: -0.16, offHandLocalX: 11.2, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.8 }),
    orbKf({ tMs: 450, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: -0.16, headNodRad: -0.13, weaponAngleRad: -0.42, elbowFlexRad: 1.16, wristOffsetRad: -0.1, offHandLocalX: 12.6, offHandLocalY: -18.0, trailActive: false, allowFullExtension: false, clothSwayBias: 1.45 }),
    orbKf({ tMs: 625, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.98, torsoLeanRad: 0.02, headNodRad: -0.01, weaponAngleRad: -0.08, elbowFlexRad: 0.88, wristOffsetRad: -0.06, offHandLocalX: 13.4, offHandLocalY: -15.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.4 }),
    orbIdleAnchorKf(ASTRAL_ORB_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'astral_orb_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: ASTRAL_ORB_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbIdleAnchorKf(0, 'anticipation'),
    orbKf({ tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.95, torsoLeanRad: -0.05, headNodRad: -0.04, weaponAngleRad: -0.44, elbowFlexRad: 0.92, wristOffsetRad: -0.12, offHandLocalX: 13.4, offHandLocalY: -14.2, trailActive: true, allowFullExtension: false, clothSwayBias: 0.55 }),
    orbKf({ tMs: 560, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: -0.06, weaponAngleRad: -0.22, elbowFlexRad: 0.74, wristOffsetRad: 0.1, offHandLocalX: 14.0, offHandLocalY: -14.4, trailActive: true, allowFullExtension: false, clothSwayBias: -0.45 }),
    orbKf({ tMs: 880, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.95, torsoLeanRad: -0.04, headNodRad: -0.04, weaponAngleRad: -0.48, elbowFlexRad: 0.88, wristOffsetRad: -0.1, offHandLocalX: 14.6, offHandLocalY: -15.2, trailActive: true, allowFullExtension: false, clothSwayBias: 0.4 }),
    orbKf({ tMs: 1050, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.3, pelvisDropPx: 2.25, torsoLeanRad: 0.08, headNodRad: -0.02, weaponAngleRad: -0.26, elbowFlexRad: 0.68, wristOffsetRad: 0.14, offHandLocalX: 15.2, offHandLocalY: -16.0, trailActive: true, allowFullExtension: false, clothSwayBias: -0.85 }),
    orbKf({ tMs: 1280, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.0, torsoLeanRad: 0.02, headNodRad: 0.0, weaponAngleRad: -0.1, elbowFlexRad: 0.74, wristOffsetRad: 0.02, offHandLocalX: 14.4, offHandLocalY: -15.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.28 }),
    orbKf({ tMs: 1680, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.88, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: 0.02, elbowFlexRad: 0.77, wristOffsetRad: -0.03, offHandLocalX: 13.9, offHandLocalY: -14.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    orbIdleAnchorKf(ASTRAL_ORB_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const ASTRAL_ORB_CLIP_SET = {
  idle: ASTRAL_ORB_IDLE_CLIP,
  normal: ASTRAL_ORB_NORMAL_CLIP,
  crit: ASTRAL_ORB_CRIT_CLIP,
  graze: ASTRAL_ORB_GRAZE_CLIP,
  whiff: ASTRAL_ORB_WHIFF_CLIP,
  victory_flourish: ASTRAL_ORB_VICTORY_FLOURISH_CLIP,
} as const;
