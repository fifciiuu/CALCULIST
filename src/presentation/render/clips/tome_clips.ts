import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const TOME_IDLE_ANGLE_RAD = -0.28;
export const TOME_IDLE_ELBOW_FLEX_RAD = 0.68;
export const TOME_NORMAL_CAST_ANGLE_RAD = -0.04;
export const TOME_CRIT_MANDALA_START_MS = 1370;
export const TOME_CRIT_MANDALA_END_MS = 2225;
export const TOME_CRIT_GUARD_BREAK_START_MS = 1910;
export const TOME_CRIT_GUARD_BREAK_DURATION_MS = 330;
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
  let offX = k.offHandLocalX ?? 14.0;
  let offY = k.offHandLocalY ?? -16.2;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 15.2;
  const minOffReach = 4.6;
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

function tomeIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return tomeKf({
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

export const TOME_IDLE_CLIP: WeaponAnimClip = {
  id: 'tome_idle',
  durationMs: 667,
  keyframes: [
    tomeIdleAnchorKf(0, 'land'),
    tomeKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.08, pelvisDropPx: 2.15, torsoLeanRad: 0.085, headNodRad: 0.04, weaponAngleRad: -0.25, elbowFlexRad: 0.65, wristOffsetRad: -0.04, offHandLocalX: 14.2, offHandLocalY: -15.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.36 }),
    tomeKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 2.35, torsoLeanRad: 0.095, headNodRad: 0.05, weaponAngleRad: -0.23, elbowFlexRad: 0.63, wristOffsetRad: -0.03, offHandLocalX: 14.3, offHandLocalY: -15.7, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    tomeKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 2.0, torsoLeanRad: 0.08, headNodRad: 0.04, weaponAngleRad: -0.26, elbowFlexRad: 0.66, wristOffsetRad: -0.04, offHandLocalX: 14.1, offHandLocalY: -16.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    tomeIdleAnchorKf(667, 'land', 'easeInOutCubic'),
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
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 160, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.7, pelvisDropPx: 2.1, torsoLeanRad: -0.05, headNodRad: -0.02, weaponAngleRad: -0.36, elbowFlexRad: 0.94, wristOffsetRad: -0.1, offHandLocalX: 13.8, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.9 }),
    tomeKf({ tMs: 270, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.25, torsoLeanRad: -0.08, headNodRad: -0.03, weaponAngleRad: -0.44, elbowFlexRad: 1.04, wristOffsetRad: -0.12, offHandLocalX: 14.0, offHandLocalY: -17.0, trailActive: false, clothSwayBias: 1.2 }),
    tomeKf({ tMs: 340, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 2.0, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: TOME_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.44, wristOffsetRad: 0.08, offHandLocalX: 15.0, offHandLocalY: -16.4, trailActive: true, clothSwayBias: -1.6 }),
    tomeKf({ tMs: 470, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.1, torsoLeanRad: 0.09, headNodRad: 0.02, weaponAngleRad: -0.1, elbowFlexRad: 0.54, wristOffsetRad: 0.03, offHandLocalX: 14.6, offHandLocalY: -16.3, trailActive: true, clothSwayBias: 0.7 }),
    tomeKf({ tMs: 740, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.95, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.18, elbowFlexRad: 0.62, wristOffsetRad: -0.02, offHandLocalX: 14.3, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 1080, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.07, headNodRad: 0.03, weaponAngleRad: -0.24, elbowFlexRad: 0.66, wristOffsetRad: -0.04, offHandLocalX: 14.1, offHandLocalY: -16.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    tomeIdleAnchorKf(1440, 'land', 'easeOutQuad'),
  ],
};

export const TOME_CRIT_CLIP: WeaponAnimClip = {
  id: 'tome_crit',
  verdictKey: 'crit',
  durationMs: 4790,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: TOME_CRIT_GUARD_BREAK_START_MS,
      durationMs: TOME_CRIT_GUARD_BREAK_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 2,
      pressForce: 1.4,
      targetSocket: 'overhead',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 4790, laneT: 0 },
    ],
  },
  keyframes: [
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 380, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.1, torsoLeanRad: -0.05, headNodRad: -0.02, weaponAngleRad: -0.44, elbowFlexRad: 0.96, wristOffsetRad: -0.08, offHandLocalX: 14.2, offHandLocalY: -17.0, trailActive: false, clothSwayBias: 1.0 }),
    tomeKf({ tMs: 560, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.02, weaponAngleRad: -0.18, elbowFlexRad: 0.5, wristOffsetRad: 0.06, offHandLocalX: 15.0, offHandLocalY: -17.2, trailActive: true, clothSwayBias: -1.4 }),
    tomeKf({ tMs: 820, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.45, pelvisDropPx: 2.2, torsoLeanRad: -0.03, headNodRad: 0.01, weaponAngleRad: -0.36, elbowFlexRad: 0.9, wristOffsetRad: -0.06, offHandLocalX: 14.2, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.85 }),
    tomeKf({ tMs: 1010, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 2.0, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: 0.08, elbowFlexRad: 0.46, wristOffsetRad: 0.09, offHandLocalX: 15.2, offHandLocalY: -16.4, trailActive: true, clothSwayBias: -1.5 }),
    tomeKf({ tMs: TOME_CRIT_MANDALA_START_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.65, pelvisDropPx: 2.4, torsoLeanRad: -0.05, headNodRad: -0.06, weaponAngleRad: -0.58, elbowFlexRad: 0.82, wristOffsetRad: -0.06, offHandLocalX: 14.6, offHandLocalY: -17.2, trailActive: false, clothSwayBias: 1.35 }),
    tomeKf({ tMs: 1660, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.9, pelvisDropPx: 2.58, torsoLeanRad: -0.08, headNodRad: -0.09, weaponAngleRad: -0.69, elbowFlexRad: 0.76, wristOffsetRad: -0.06, offHandLocalX: 14.8, offHandLocalY: -17.5, trailActive: false, clothSwayBias: 1.85 }),
    tomeKf({ tMs: 1960, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.1, pelvisDropPx: 2.72, torsoLeanRad: -0.1, headNodRad: -0.11, weaponAngleRad: -0.78, elbowFlexRad: 0.68, wristOffsetRad: -0.06, offHandLocalX: 15.0, offHandLocalY: -17.8, trailActive: false, clothSwayBias: 2.25 }),
    tomeKf({ tMs: TOME_CRIT_MANDALA_END_MS, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.55, torsoLeanRad: 0.1, headNodRad: -0.04, weaponAngleRad: -0.36, elbowFlexRad: 0.56, wristOffsetRad: 0.02, offHandLocalX: 15.2, offHandLocalY: -17.0, trailActive: true, clothSwayBias: -1.4 }),
    tomeKf({ tMs: 2265, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.08, weaponAngleRad: 0.24, elbowFlexRad: 0.46, wristOffsetRad: 0.12, offHandLocalX: 15.0, offHandLocalY: -16.4, trailActive: true, clothSwayBias: 2.5 }),
    tomeKf({ tMs: 2760, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 2.55, torsoLeanRad: -0.05, headNodRad: -0.02, weaponAngleRad: 0.08, elbowFlexRad: 0.58, wristOffsetRad: 0.05, offHandLocalX: 14.4, offHandLocalY: -16.6, trailActive: false, clothSwayBias: 1.8 }),
    tomeKf({ tMs: 3460, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.05, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.14, elbowFlexRad: 0.64, wristOffsetRad: -0.02, offHandLocalX: 14.2, offHandLocalY: -16.4, trailActive: false, clothSwayBias: 0.7 }),
    tomeKf({ tMs: 4120, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.06, headNodRad: 0.03, weaponAngleRad: -0.22, elbowFlexRad: 0.66, wristOffsetRad: -0.04, offHandLocalX: 14.1, offHandLocalY: -16.3, trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    tomeIdleAnchorKf(4790, 'land', 'easeOutQuad'),
  ],
};

export const TOME_GRAZE_CLIP: WeaponAnimClip = {
  id: 'tome_graze',
  verdictKey: 'graze',
  durationMs: 1240,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.1, torsoLeanRad: -0.05, headNodRad: -0.01, weaponAngleRad: -0.38, elbowFlexRad: 0.92, wristOffsetRad: -0.1, offHandLocalX: 14.0, offHandLocalY: -16.6, trailActive: false, clothSwayBias: 0.85 }),
    tomeKf({ tMs: 330, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: 0.06, elbowFlexRad: 0.48, wristOffsetRad: 0.12, offHandLocalX: 14.8, offHandLocalY: -16.3, trailActive: true, clothSwayBias: -1.3 }),
    tomeKf({ tMs: 580, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 2.0, torsoLeanRad: 0.09, headNodRad: 0.03, weaponAngleRad: -0.08, elbowFlexRad: 0.6, wristOffsetRad: 0.04, offHandLocalX: 14.5, offHandLocalY: -16.3, trailActive: false, clothSwayBias: 0.5 }),
    tomeKf({ tMs: 880, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.9, torsoLeanRad: 0.07, headNodRad: 0.03, weaponAngleRad: -0.2, elbowFlexRad: 0.65, wristOffsetRad: -0.03, offHandLocalX: 14.2, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.25 }),
    tomeIdleAnchorKf(1240, 'land', 'easeOutQuad'),
  ],
};

export const TOME_WHIFF_CLIP: WeaponAnimClip = {
  id: 'tome_whiff',
  verdictKey: 'whiff',
  durationMs: 1120,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.05, torsoLeanRad: -0.04, headNodRad: -0.01, weaponAngleRad: -0.36, elbowFlexRad: 0.9, wristOffsetRad: -0.1, offHandLocalX: 14.0, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.65 }),
    tomeKf({ tMs: 310, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.25, torsoLeanRad: 0.14, headNodRad: 0.07, weaponAngleRad: 0.16, elbowFlexRad: 0.56, wristOffsetRad: 0.16, offHandLocalX: 14.8, offHandLocalY: -16.4, trailActive: true, clothSwayBias: -1.0 }),
    tomeKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.1, torsoLeanRad: 0.1, headNodRad: 0.08, weaponAngleRad: -0.16, elbowFlexRad: 0.78, wristOffsetRad: 0.04, offHandLocalX: 14.2, offHandLocalY: -16.4, trailActive: false, clothSwayBias: -0.35 }),
    tomeKf({ tMs: 820, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.08, headNodRad: 0.04, weaponAngleRad: -0.18, elbowFlexRad: 0.72, wristOffsetRad: -0.03, offHandLocalX: 14.1, offHandLocalY: -16.3, trailActive: false, clothSwayBias: 0.18 }),
    tomeIdleAnchorKf(1120, 'land', 'easeOutQuad'),
  ],
};

export const TOME_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'tome_backlash',
  verdictKey: 'backlash',
  durationMs: TOME_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 140, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.75, torsoLeanRad: 0.13, headNodRad: 0.06, weaponAngleRad: -0.36, elbowFlexRad: 0.82, wristOffsetRad: -0.06, offHandLocalX: 14.6, offHandLocalY: -20.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 235, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.16, headNodRad: 0.09, weaponAngleRad: -0.44, elbowFlexRad: 0.88, wristOffsetRad: -0.08, offHandLocalX: 14.8, offHandLocalY: -21.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.72 }),
    tomeKf({ tMs: 268, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.34, headNodRad: -0.3, weaponAngleRad: -0.82, elbowFlexRad: 1.44, wristOffsetRad: -0.16, offHandLocalX: 12.2, offHandLocalY: -21.4, trailActive: false, allowFullExtension: false, clothSwayBias: 2.8 }),
    tomeKf({ tMs: 450, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.65, torsoLeanRad: -0.17, headNodRad: -0.14, weaponAngleRad: -0.52, elbowFlexRad: 1.06, wristOffsetRad: -0.1, offHandLocalX: 13.2, offHandLocalY: -18.8, trailActive: false, allowFullExtension: false, clothSwayBias: 1.55 }),
    tomeKf({ tMs: 625, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.02, headNodRad: -0.01, weaponAngleRad: -0.36, elbowFlexRad: 0.78, wristOffsetRad: -0.06, offHandLocalX: 13.8, offHandLocalY: -17.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeIdleAnchorKf(TOME_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const TOME_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'tome_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: TOME_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'tome', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    tomeIdleAnchorKf(0, 'anticipation'),
    tomeKf({ tMs: 320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.0, torsoLeanRad: -0.04, headNodRad: 0.05, weaponAngleRad: -0.46, elbowFlexRad: 0.98, wristOffsetRad: -0.12, offHandLocalX: 13.8, offHandLocalY: -17.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    tomeKf({ tMs: 520, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.2, pelvisDropPx: 2.2, torsoLeanRad: 0.08, headNodRad: 0.09, weaponAngleRad: -0.12, elbowFlexRad: 0.82, wristOffsetRad: 0.06, offHandLocalX: 13.6, offHandLocalY: -16.8, trailActive: true, allowFullExtension: false, clothSwayBias: -0.6 }),
    tomeKf({ tMs: 580, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.4, pelvisDropPx: 2.5, torsoLeanRad: 0.12, headNodRad: 0.12, weaponAngleRad: 0.1, elbowFlexRad: 0.72, wristOffsetRad: 0.1, offHandLocalX: 13.4, offHandLocalY: -16.4, trailActive: false, allowFullExtension: false, clothSwayBias: -1.1 }),
    tomeKf({ tMs: 860, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.85, torsoLeanRad: -0.03, headNodRad: -0.03, weaponAngleRad: -0.04, elbowFlexRad: 0.8, wristOffsetRad: 0.02, offHandLocalX: 13.4, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    tomeKf({ tMs: 1460, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: -0.02, weaponAngleRad: -0.06, elbowFlexRad: 0.8, wristOffsetRad: 0.0, offHandLocalX: 13.6, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    tomeKf({ tMs: 1740, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: -0.18, elbowFlexRad: 0.72, wristOffsetRad: -0.04, offHandLocalX: 13.8, offHandLocalY: -16.5, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    tomeIdleAnchorKf(TOME_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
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
