import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const ASTRAL_ORB_IDLE_ANGLE_RAD = -0.06;
export const ASTRAL_ORB_NORMAL_CAST_ANGLE_RAD = -0.04;
export const ASTRAL_ORB_CRIT_INHALE_START_MS = 800;
export const ASTRAL_ORB_CRIT_INHALE_END_MS = 1200;
export const ASTRAL_ORB_CRIT_SHIELD_EYES_START_MS = 810;
export const ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS = 200;
export const ASTRAL_ORB_CRIT_GUARD_BREAK_START_MS = 1015;
export const ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS = 180;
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
  let offX = k.offHandLocalX ?? 6.0;
  let offY = k.offHandLocalY ?? -17.6;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.6;
  const minOffReach = 4.4;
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

export const ASTRAL_ORB_IDLE_CLIP: WeaponAnimClip = {
  id: 'astral_orb_idle',
  durationMs: 667,
  keyframes: [
    orbKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.38, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 1.4, torsoLeanRad: 0.06, headNodRad: 0.03, weaponAngleRad: -0.03, elbowFlexRad: 1.34, wristOffsetRad: -0.03, offHandLocalX: 6.1, offHandLocalY: -17.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.34 }),
    orbKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.6, torsoLeanRad: 0.07, headNodRad: 0.04, weaponAngleRad: -0.01, elbowFlexRad: 1.3, wristOffsetRad: -0.02, offHandLocalX: 6.3, offHandLocalY: -17.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    orbKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.05, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.03, weaponAngleRad: -0.04, elbowFlexRad: 1.35, wristOffsetRad: -0.03, offHandLocalX: 6.0, offHandLocalY: -17.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    orbKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.38, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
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
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 180, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.7, pelvisDropPx: 1.7, torsoLeanRad: -0.08, headNodRad: -0.03, weaponAngleRad: -0.72, elbowFlexRad: 1.66, wristOffsetRad: -0.12, offHandLocalX: 8.6, offHandLocalY: -20.8, trailActive: false, clothSwayBias: 0.95 }),
    orbKf({ tMs: 280, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.9, torsoLeanRad: -0.1, headNodRad: -0.04, weaponAngleRad: -0.78, elbowFlexRad: 1.72, wristOffsetRad: -0.14, offHandLocalX: 9.2, offHandLocalY: -21.2, trailActive: false, clothSwayBias: 1.2 }),
    orbKf({ tMs: 380, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: ASTRAL_ORB_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.42, wristOffsetRad: 0.08, offHandLocalX: 4.8, offHandLocalY: -17.8, trailActive: true, clothSwayBias: -1.6 }),
    orbKf({ tMs: 560, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.5, pelvisDropPx: 1.8, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -0.08, elbowFlexRad: 0.58, wristOffsetRad: 0.04, offHandLocalX: 5.2, offHandLocalY: -17.6, trailActive: true, clothSwayBias: 0.6 }),
    orbKf({ tMs: 820, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.5, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.2, elbowFlexRad: 0.92, wristOffsetRad: -0.02, offHandLocalX: 5.6, offHandLocalY: -17.6, trailActive: false, clothSwayBias: 0.4 }),
    orbKf({ tMs: 1160, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.3, elbowFlexRad: 1.22, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    orbKf({ tMs: 1500, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const ASTRAL_ORB_CRIT_CLIP: WeaponAnimClip = {
  id: 'astral_orb_crit',
  verdictKey: 'crit',
  durationMs: 2790,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: ASTRAL_ORB_CRIT_SHIELD_EYES_START_MS,
      durationMs: ASTRAL_ORB_CRIT_SHIELD_EYES_DURATION_MS,
      kind: 'shield_eyes_brace',
      pressForce: 1.15,
      targetSocket: 'overhead',
    },
    {
      tMs: ASTRAL_ORB_CRIT_GUARD_BREAK_START_MS,
      durationMs: ASTRAL_ORB_CRIT_GUARD_BREAK_DURATION_MS,
      kind: 'desperate_guard_break',
      pressForce: 1.45,
      targetSocket: 'overhead',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 2790, laneT: 0 },
    ],
  },
  keyframes: [
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 260, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8, torsoLeanRad: -0.08, headNodRad: -0.1, weaponAngleRad: -0.84, elbowFlexRad: 0.86, wristOffsetRad: -0.08, offHandLocalX: 11.4, offHandLocalY: -26.4, trailActive: false, clothSwayBias: 1.2 }),
    orbKf({ tMs: 430, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 1.7, torsoLeanRad: 0.14, headNodRad: 0.02, weaponAngleRad: -0.12, elbowFlexRad: 0.48, wristOffsetRad: 0.08, offHandLocalX: 9.8, offHandLocalY: -23.6, trailActive: true, clothSwayBias: -1.4 }),
    orbKf({ tMs: 560, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.9, torsoLeanRad: -0.04, headNodRad: 0.0, weaponAngleRad: -0.54, elbowFlexRad: 1.22, wristOffsetRad: -0.08, offHandLocalX: 13.6, offHandLocalY: -20.4, trailActive: false, clothSwayBias: 0.85 }),
    orbKf({ tMs: 650, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 1.7, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: 0.14, elbowFlexRad: 0.52, wristOffsetRad: 0.1, offHandLocalX: 14.4, offHandLocalY: -17.2, trailActive: true, clothSwayBias: -1.5 }),
    orbKf({ tMs: ASTRAL_ORB_CRIT_INHALE_START_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: -0.1, headNodRad: -0.18, weaponAngleRad: -1.16, elbowFlexRad: 0.56, wristOffsetRad: -0.06, offHandLocalX: 8.6, offHandLocalY: -19.6, trailActive: false, clothSwayBias: 1.7 }),
    orbKf({ tMs: 1020, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.0, pelvisDropPx: 2.1, torsoLeanRad: -0.12, headNodRad: -0.2, weaponAngleRad: -1.24, elbowFlexRad: 0.46, wristOffsetRad: -0.06, offHandLocalX: 9.0, offHandLocalY: -20.2, trailActive: false, clothSwayBias: 2.2 }),
    orbKf({ tMs: 1165, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.4, torsoLeanRad: 0.08, headNodRad: -0.04, weaponAngleRad: -0.28, elbowFlexRad: 0.56, wristOffsetRad: 0.04, offHandLocalX: 7.8, offHandLocalY: -18.2, trailActive: true, clothSwayBias: -1.5 }),
    orbKf({ tMs: 1225, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.5, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.12, weaponAngleRad: 0.5, elbowFlexRad: 0.48, wristOffsetRad: 0.14, offHandLocalX: 6.2, offHandLocalY: -15.8, trailActive: true, clothSwayBias: 2.7 }),
    orbKf({ tMs: 1520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.4, torsoLeanRad: -0.04, headNodRad: 0.0, weaponAngleRad: 0.2, elbowFlexRad: 0.76, wristOffsetRad: 0.05, offHandLocalX: 6.0, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 1.5 }),
    orbKf({ tMs: 1980, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.6, torsoLeanRad: 0.02, headNodRad: 0.02, weaponAngleRad: -0.16, elbowFlexRad: 1.08, wristOffsetRad: -0.02, offHandLocalX: 5.9, offHandLocalY: -17.4, trailActive: false, clothSwayBias: 0.6 }),
    orbKf({ tMs: 2400, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.3, elbowFlexRad: 1.26, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    orbKf({ tMs: 2790, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const ASTRAL_ORB_GRAZE_CLIP: WeaponAnimClip = {
  id: 'astral_orb_graze',
  verdictKey: 'graze',
  durationMs: 1220,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: -0.62, elbowFlexRad: 1.62, wristOffsetRad: -0.14, offHandLocalX: 7.4, offHandLocalY: -19.2, trailActive: false, clothSwayBias: 0.8 }),
    orbKf({ tMs: 320, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.6, torsoLeanRad: 0.14, headNodRad: 0.05, weaponAngleRad: 0.08, elbowFlexRad: 0.52, wristOffsetRad: 0.14, offHandLocalX: 5.2, offHandLocalY: -17.4, trailActive: true, clothSwayBias: -1.3 }),
    orbKf({ tMs: 600, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.03, weaponAngleRad: -0.12, elbowFlexRad: 0.84, wristOffsetRad: 0.04, offHandLocalX: 5.6, offHandLocalY: -17.5, trailActive: false, clothSwayBias: 0.45 }),
    orbKf({ tMs: 900, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.3, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: -0.26, elbowFlexRad: 1.18, wristOffsetRad: -0.03, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, clothSwayBias: 0.22 }),
    orbKf({ tMs: 1220, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const ASTRAL_ORB_WHIFF_CLIP: WeaponAnimClip = {
  id: 'astral_orb_whiff',
  verdictKey: 'whiff',
  durationMs: 1080,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 200, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 1.5, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -0.56, elbowFlexRad: 1.58, wristOffsetRad: -0.12, offHandLocalX: 7.0, offHandLocalY: -18.8, trailActive: false, clothSwayBias: 0.6 }),
    orbKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 1.8, torsoLeanRad: 0.14, headNodRad: 0.08, weaponAngleRad: 0.22, elbowFlexRad: 0.66, wristOffsetRad: 0.2, offHandLocalX: 5.0, offHandLocalY: -17.0, trailActive: true, clothSwayBias: -0.95 }),
    orbKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 1.7, torsoLeanRad: 0.1, headNodRad: 0.1, weaponAngleRad: 0.04, elbowFlexRad: 1.36, wristOffsetRad: 0.05, offHandLocalX: 5.4, offHandLocalY: -17.2, trailActive: false, clothSwayBias: -0.3 }),
    orbKf({ tMs: 800, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: -0.22, elbowFlexRad: 1.34, wristOffsetRad: -0.04, offHandLocalX: 5.7, offHandLocalY: -17.5, trailActive: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 1080, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const ASTRAL_ORB_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'astral_orb_backlash',
  verdictKey: 'backlash',
  durationMs: ASTRAL_ORB_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 155, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.8, torsoLeanRad: 0.12, headNodRad: 0.08, weaponAngleRad: -0.14, elbowFlexRad: 1.16, wristOffsetRad: -0.04, offHandLocalX: 7.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    orbKf({ tMs: 255, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: -0.26, headNodRad: -0.24, weaponAngleRad: -0.84, elbowFlexRad: 1.84, wristOffsetRad: -0.16, offHandLocalX: 3.6, offHandLocalY: -20.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.5 }),
    orbKf({ tMs: 440, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.4, torsoLeanRad: -0.12, headNodRad: -0.1, weaponAngleRad: -0.6, elbowFlexRad: 1.62, wristOffsetRad: -0.1, offHandLocalX: 4.8, offHandLocalY: -18.4, trailActive: false, allowFullExtension: false, clothSwayBias: 1.4 }),
    orbKf({ tMs: 620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.4, torsoLeanRad: 0.01, headNodRad: 0.01, weaponAngleRad: -0.4, elbowFlexRad: 1.42, wristOffsetRad: -0.06, offHandLocalX: 5.5, offHandLocalY: -17.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.4 }),
    orbKf({ tMs: ASTRAL_ORB_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const ASTRAL_ORB_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'astral_orb_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: ASTRAL_ORB_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    orbKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    orbKf({ tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.2, torsoLeanRad: -0.05, headNodRad: -0.04, weaponAngleRad: -0.68, elbowFlexRad: 1.26, wristOffsetRad: -0.14, offHandLocalX: 5.0, offHandLocalY: -17.4, trailActive: true, allowFullExtension: false, clothSwayBias: 0.55 }),
    orbKf({ tMs: 560, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 1.3, torsoLeanRad: 0.04, headNodRad: -0.06, weaponAngleRad: -0.22, elbowFlexRad: 1.12, wristOffsetRad: 0.12, offHandLocalX: 5.4, offHandLocalY: -17.8, trailActive: true, allowFullExtension: false, clothSwayBias: -0.45 }),
    orbKf({ tMs: 880, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.2, torsoLeanRad: -0.04, headNodRad: -0.04, weaponAngleRad: -0.64, elbowFlexRad: 1.22, wristOffsetRad: -0.12, offHandLocalX: 5.6, offHandLocalY: -18.0, trailActive: true, allowFullExtension: false, clothSwayBias: 0.4 }),
    orbKf({ tMs: 1050, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.3, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: -0.02, weaponAngleRad: -0.48, elbowFlexRad: 0.96, wristOffsetRad: 0.16, offHandLocalX: 6.0, offHandLocalY: -17.6, trailActive: true, allowFullExtension: false, clothSwayBias: -0.85 }),
    orbKf({ tMs: 1280, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 1.3, torsoLeanRad: 0.02, headNodRad: 0.0, weaponAngleRad: -0.38, elbowFlexRad: 1.18, wristOffsetRad: 0.04, offHandLocalX: 5.9, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.28 }),
    orbKf({ tMs: 1680, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.35, elbowFlexRad: 1.28, wristOffsetRad: -0.02, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    orbKf({ tMs: ASTRAL_ORB_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.0, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.04, offHandLocalX: 5.8, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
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
