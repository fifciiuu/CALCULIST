import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const TOME_IDLE_ANGLE_RAD = -0.26;
export const TOME_NORMAL_CAST_ANGLE_RAD = -0.06;
export const TOME_CRIT_MANDALA_START_MS = 680;
export const TOME_CRIT_MANDALA_END_MS = 1070;
export const TOME_CRIT_GUARD_BREAK_START_MS = 930;
export const TOME_CRIT_GUARD_BREAK_DURATION_MS = 165;
export const TOME_VICTORY_DURATION_MS = 2000;
export const TOME_BACKLASH_DURATION_MS = 780;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface TomeKeyInput {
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

// Forward-kinematics scholar builder obeying <= 0.55 rad wrist-lock cap and strict 2-bone IK reach on both arms
function tomeKf(k: TomeKeyInput): WeaponAnimKeyframe {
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
  let offX = k.offHandLocalX ?? 9.2;
  let offY = k.offHandLocalY ?? -16.8;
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

export const TOME_IDLE_CLIP: WeaponAnimClip = {
  id: 'tome_idle',
  durationMs: 667,
  keyframes: [
    tomeKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: -0.44, elbowFlexRad: 1.34, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.08, pelvisDropPx: 1.5, torsoLeanRad: 0.07, headNodRad: 0.05, weaponAngleRad: -0.4, elbowFlexRad: 1.3, wristOffsetRad: -0.05, offHandLocalX: 9.4, offHandLocalY: -16.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.36 }),
    tomeKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 1.7, torsoLeanRad: 0.08, headNodRad: 0.06, weaponAngleRad: -0.38, elbowFlexRad: 1.26, wristOffsetRad: -0.04, offHandLocalX: 9.5, offHandLocalY: -16.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    tomeKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 1.3, torsoLeanRad: 0.06, headNodRad: 0.05, weaponAngleRad: -0.42, elbowFlexRad: 1.31, wristOffsetRad: -0.05, offHandLocalX: 9.3, offHandLocalY: -16.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    tomeKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: -0.44, elbowFlexRad: 1.34, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_NORMAL_CLIP: WeaponAnimClip = {
  id: 'tome_normal',
  verdictKey: 'normal',
  durationMs: 1440,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 1440, laneT: 0 },
    ],
  },
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 160, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.7, pelvisDropPx: 1.7, torsoLeanRad: -0.07, headNodRad: -0.02, weaponAngleRad: -0.64, elbowFlexRad: 1.74, wristOffsetRad: -0.14, offHandLocalX: 10.2, offHandLocalY: -18.2, trailActive: false, clothSwayBias: 0.9 }),
    tomeKf({ tMs: 270, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.9, torsoLeanRad: -0.1, headNodRad: -0.04, weaponAngleRad: -0.72, elbowFlexRad: 1.8, wristOffsetRad: -0.16, offHandLocalX: 10.6, offHandLocalY: -18.6, trailActive: false, clothSwayBias: 1.2 }),
    tomeKf({ tMs: 340, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: TOME_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.42, wristOffsetRad: 0.1, offHandLocalX: 9.8, offHandLocalY: -17.4, trailActive: true, clothSwayBias: -1.6 }),
    tomeKf({ tMs: 470, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 1.8, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.12, elbowFlexRad: 0.62, wristOffsetRad: 0.04, offHandLocalX: 9.5, offHandLocalY: -17.0, trailActive: true, clothSwayBias: 0.7 }),
    tomeKf({ tMs: 740, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.5, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.18, elbowFlexRad: 0.96, wristOffsetRad: -0.02, offHandLocalX: 9.4, offHandLocalY: -16.9, trailActive: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 1080, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.03, weaponAngleRad: -0.24, elbowFlexRad: 1.32, wristOffsetRad: -0.05, offHandLocalX: 9.3, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    tomeKf({ tMs: 1440, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_CRIT_CLIP: WeaponAnimClip = {
  id: 'tome_crit',
  verdictKey: 'crit',
  durationMs: 2540,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: TOME_CRIT_GUARD_BREAK_START_MS,
      durationMs: TOME_CRIT_GUARD_BREAK_DURATION_MS,
      kind: 'desperate_guard_break',
      pressForce: 1.4,
      targetSocket: 'overhead',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 2540, laneT: 0 },
    ],
  },
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8, torsoLeanRad: -0.06, headNodRad: -0.04, weaponAngleRad: -0.68, elbowFlexRad: 1.44, wristOffsetRad: -0.1, offHandLocalX: 10.6, offHandLocalY: -16.4, trailActive: false, clothSwayBias: 1.0 }),
    tomeKf({ tMs: 320, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.7, torsoLeanRad: 0.14, headNodRad: 0.02, weaponAngleRad: -0.28, elbowFlexRad: 0.56, wristOffsetRad: 0.06, offHandLocalX: 12.6, offHandLocalY: -18.2, trailActive: true, clothSwayBias: -1.4 }),
    tomeKf({ tMs: 420, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.9, torsoLeanRad: -0.03, headNodRad: 0.01, weaponAngleRad: -0.52, elbowFlexRad: 1.28, wristOffsetRad: -0.08, offHandLocalX: 10.4, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.8 }),
    tomeKf({ tMs: 500, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 1.7, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: 0.12, elbowFlexRad: 0.48, wristOffsetRad: 0.1, offHandLocalX: 12.8, offHandLocalY: -15.6, trailActive: true, clothSwayBias: -1.5 }),
    tomeKf({ tMs: TOME_CRIT_MANDALA_START_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.3, torsoLeanRad: -0.08, headNodRad: -0.1, weaponAngleRad: -0.82, elbowFlexRad: 0.92, wristOffsetRad: -0.06, offHandLocalX: 11.8, offHandLocalY: -17.4, trailActive: false, clothSwayBias: 1.5 }),
    tomeKf({ tMs: 880, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.0, pelvisDropPx: 2.5, torsoLeanRad: -0.1, headNodRad: -0.12, weaponAngleRad: -0.9, elbowFlexRad: 0.82, wristOffsetRad: -0.06, offHandLocalX: 12.2, offHandLocalY: -17.6, trailActive: false, clothSwayBias: 2.0 }),
    tomeKf({ tMs: TOME_CRIT_MANDALA_END_MS, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.4, torsoLeanRad: 0.1, headNodRad: -0.04, weaponAngleRad: -0.44, elbowFlexRad: 0.62, wristOffsetRad: 0.02, offHandLocalX: 12.8, offHandLocalY: -17.0, trailActive: true, clothSwayBias: -1.4 }),
    tomeKf({ tMs: 1110, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.5, pelvisDropPx: 2.8, torsoLeanRad: 0.2, headNodRad: 0.08, weaponAngleRad: 0.34, elbowFlexRad: 0.44, wristOffsetRad: 0.14, offHandLocalX: 12.4, offHandLocalY: -15.8, trailActive: true, clothSwayBias: 2.5 }),
    tomeKf({ tMs: 1340, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 2.5, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: 0.18, elbowFlexRad: 0.68, wristOffsetRad: 0.06, offHandLocalX: 11.2, offHandLocalY: -16.0, trailActive: false, clothSwayBias: 1.8 }),
    tomeKf({ tMs: 1740, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.7, torsoLeanRad: 0.02, headNodRad: 0.02, weaponAngleRad: -0.14, elbowFlexRad: 1.12, wristOffsetRad: -0.02, offHandLocalX: 9.8, offHandLocalY: -16.6, trailActive: false, clothSwayBias: 0.7 }),
    tomeKf({ tMs: 2140, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.3, torsoLeanRad: 0.04, headNodRad: 0.03, weaponAngleRad: -0.23, elbowFlexRad: 1.38, wristOffsetRad: -0.05, offHandLocalX: 9.3, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    tomeKf({ tMs: 2540, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_GRAZE_CLIP: WeaponAnimClip = {
  id: 'tome_graze',
  verdictKey: 'graze',
  durationMs: 1240,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.06, headNodRad: -0.01, weaponAngleRad: -0.58, elbowFlexRad: 1.66, wristOffsetRad: -0.14, offHandLocalX: 10.0, offHandLocalY: -17.6, trailActive: false, clothSwayBias: 0.85 }),
    tomeKf({ tMs: 330, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.6, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: 0.06, elbowFlexRad: 0.5, wristOffsetRad: 0.14, offHandLocalX: 9.6, offHandLocalY: -17.0, trailActive: true, clothSwayBias: -1.3 }),
    tomeKf({ tMs: 580, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.03, weaponAngleRad: -0.1, elbowFlexRad: 0.82, wristOffsetRad: 0.04, offHandLocalX: 9.4, offHandLocalY: -16.9, trailActive: false, clothSwayBias: 0.5 }),
    tomeKf({ tMs: 880, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.3, torsoLeanRad: 0.05, headNodRad: 0.03, weaponAngleRad: -0.22, elbowFlexRad: 1.24, wristOffsetRad: -0.04, offHandLocalX: 9.3, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.25 }),
    tomeKf({ tMs: 1240, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_WHIFF_CLIP: WeaponAnimClip = {
  id: 'tome_whiff',
  verdictKey: 'whiff',
  durationMs: 1120,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 1.6, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -0.54, elbowFlexRad: 1.62, wristOffsetRad: -0.12, offHandLocalX: 9.8, offHandLocalY: -17.4, trailActive: false, clothSwayBias: 0.65 }),
    tomeKf({ tMs: 310, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 1.9, torsoLeanRad: 0.15, headNodRad: 0.09, weaponAngleRad: 0.22, elbowFlexRad: 0.62, wristOffsetRad: 0.22, offHandLocalX: 9.6, offHandLocalY: -16.4, trailActive: true, clothSwayBias: -1.0 }),
    tomeKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 1.8, torsoLeanRad: 0.11, headNodRad: 0.12, weaponAngleRad: 0.06, elbowFlexRad: 1.48, wristOffsetRad: 0.06, offHandLocalX: 8.4, offHandLocalY: -16.2, trailActive: false, clothSwayBias: -0.35 }),
    tomeKf({ tMs: 820, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.3, torsoLeanRad: 0.06, headNodRad: 0.06, weaponAngleRad: -0.18, elbowFlexRad: 1.46, wristOffsetRad: -0.04, offHandLocalX: 9.0, offHandLocalY: -16.6, trailActive: false, clothSwayBias: 0.15 }),
    tomeKf({ tMs: 1120, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'tome_backlash',
  verdictKey: 'backlash',
  durationMs: TOME_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 155, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.8, torsoLeanRad: 0.12, headNodRad: 0.08, weaponAngleRad: -0.12, elbowFlexRad: 1.24, wristOffsetRad: -0.04, offHandLocalX: 9.8, offHandLocalY: -18.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 255, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: -0.25, headNodRad: -0.24, weaponAngleRad: -0.82, elbowFlexRad: 1.88, wristOffsetRad: -0.16, offHandLocalX: 6.4, offHandLocalY: -20.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.5 }),
    tomeKf({ tMs: 440, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.5, torsoLeanRad: -0.12, headNodRad: -0.1, weaponAngleRad: -0.58, elbowFlexRad: 1.66, wristOffsetRad: -0.1, offHandLocalX: 7.8, offHandLocalY: -18.0, trailActive: false, allowFullExtension: false, clothSwayBias: 1.4 }),
    tomeKf({ tMs: 620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.5, torsoLeanRad: 0.02, headNodRad: 0.01, weaponAngleRad: -0.36, elbowFlexRad: 1.52, wristOffsetRad: -0.07, offHandLocalX: 8.8, offHandLocalY: -17.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: TOME_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'tome_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: TOME_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeKf({ tMs: 320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 1.4, torsoLeanRad: -0.04, headNodRad: 0.06, weaponAngleRad: -0.68, elbowFlexRad: 1.74, wristOffsetRad: -0.14, offHandLocalX: 8.6, offHandLocalY: -16.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 520, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.2, pelvisDropPx: 1.7, torsoLeanRad: 0.08, headNodRad: 0.1, weaponAngleRad: -0.16, elbowFlexRad: 1.56, wristOffsetRad: 0.06, offHandLocalX: 8.0, offHandLocalY: -16.0, trailActive: true, allowFullExtension: false, clothSwayBias: -0.6 }),
    tomeKf({ tMs: 580, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.4, pelvisDropPx: 2.2, torsoLeanRad: 0.12, headNodRad: 0.14, weaponAngleRad: 0.14, elbowFlexRad: 1.42, wristOffsetRad: 0.12, offHandLocalX: 7.4, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: -1.1 }),
    tomeKf({ tMs: 860, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.2, torsoLeanRad: -0.04, headNodRad: -0.04, weaponAngleRad: 0.04, elbowFlexRad: 1.52, wristOffsetRad: 0.04, offHandLocalX: 7.0, offHandLocalY: -15.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    tomeKf({ tMs: 1460, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.1, torsoLeanRad: -0.03, headNodRad: -0.03, weaponAngleRad: 0.02, elbowFlexRad: 1.54, wristOffsetRad: 0.02, offHandLocalX: 7.2, offHandLocalY: -16.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    tomeKf({ tMs: 1740, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.02, headNodRad: 0.02, weaponAngleRad: -0.18, elbowFlexRad: 1.52, wristOffsetRad: -0.04, offHandLocalX: 8.6, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    tomeKf({ tMs: TOME_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.05, headNodRad: 0.04, weaponAngleRad: TOME_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const TOME_CLIP_SET = {
  idle: TOME_IDLE_CLIP,
  normal: TOME_NORMAL_CLIP,
  crit: TOME_CRIT_CLIP,
  graze: TOME_GRAZE_CLIP,
  whiff: TOME_WHIFF_CLIP,
  victory_flourish: TOME_VICTORY_FLOURISH_CLIP,
} as const;
