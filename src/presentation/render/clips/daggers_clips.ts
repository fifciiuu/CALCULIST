import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const DAGGERS_CRIT_TUCK_START_MS = 310;
export const DAGGERS_CRIT_TUCK_END_MS = 1020;
export const DAGGERS_CRIT_CROUCH_START_MS = 1020;
export const DAGGERS_CRIT_HEAVY_RELEASE_MS = 1730;
export const DAGGERS_CRIT_SIDESTEP_START_MS = 1610;
export const DAGGERS_CRIT_SIDESTEP_DURATION_MS = 320;
export const DAGGERS_VICTORY_DURATION_MS = 1800;
export const DAGGERS_BACKLASH_DURATION_MS = 800;
export const DAGGERS_IDLE_MAIN_ANGLE_RAD = Math.PI * 0.5 - (0.16 + 1.18) - 0.28;
export const DAGGERS_IDLE_OFF_ANGLE_RAD = 1.18;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface DaggerKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly frontShAngRad: number;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly offHandLocalX: number;
  readonly offHandLocalY: number;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly expressiveSwing?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics assassin builder obeying <= 0.65 rad wrist cap and strict 2-bone IK reach on dual throwing hands
function daggerKf(k: DaggerKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;

  const shAng = Math.max(-1.45, Math.min(2.15, k.frontShAngRad));
  const elbowFlex = Math.max(0.24, Math.min(2.25, k.elbowFlexRad));
  const effForeAng = shAng + elbowFlex;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  const foreAxis = Math.PI * 0.5 - effForeAng;
  const clampedWrist = Math.max(-0.28, Math.min(0.28, k.wristOffsetRad ?? 0));
  const weaponAngleRad = foreAxis + clampedWrist;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX;
  let offY = k.offHandLocalY;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.6;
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

function daggerIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return daggerKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 3.1,
    torsoLeanRad: 0.2,
    headNodRad: 0.05,
    frontShAngRad: 0.16,
    elbowFlexRad: 1.18,
    wristOffsetRad: -0.28,
    offHandLocalX: 14.2,
    offHandLocalY: -22.4,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.18,
  });
}

export const DAGGERS_IDLE_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_idle',
  durationMs: 667,
  keyframes: [
    daggerIdleAnchorKf(0, 'land'),
    daggerKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.14, pelvisDropPx: 3.55, torsoLeanRad: 0.23, headNodRad: 0.06, frontShAngRad: 0.2, elbowFlexRad: 1.14, wristOffsetRad: -0.28, offHandLocalX: 14.1, offHandLocalY: -21.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.38 }),
    daggerKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 3.75, torsoLeanRad: 0.25, headNodRad: 0.07, frontShAngRad: 0.22, elbowFlexRad: 1.12, wristOffsetRad: -0.28, offHandLocalX: 14.2, offHandLocalY: -21.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.28 }),
    daggerKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 3.35, torsoLeanRad: 0.22, headNodRad: 0.06, frontShAngRad: 0.18, elbowFlexRad: 1.16, wristOffsetRad: -0.28, offHandLocalX: 14.0, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerIdleAnchorKf(667, 'land', 'easeInOutCubic'),
  ],
};

export const DAGGERS_NORMAL_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_normal',
  verdictKey: 'normal',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 1150, laneT: 0 },
    ],
  },
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 115, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.9, pelvisDropPx: 4.5, torsoLeanRad: -0.06, headNodRad: 0.04, frontShAngRad: 1.15, elbowFlexRad: 1.72, wristOffsetRad: -0.1, offHandLocalX: 14.0, offHandLocalY: -20.6, trailActive: false, expressiveSwing: true, clothSwayBias: 1.15 }),
    daggerKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.5, pelvisDropPx: 4.8, torsoLeanRad: -0.18, headNodRad: 0.02, frontShAngRad: 1.68, elbowFlexRad: 1.98, wristOffsetRad: -0.08, offHandLocalX: 14.4, offHandLocalY: -20.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.75 }),
    daggerKf({ tMs: 280, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.7, pelvisDropPx: 3.6, torsoLeanRad: 0.34, headNodRad: 0.08, frontShAngRad: 1.5, elbowFlexRad: 0.96, wristOffsetRad: 0.08, offHandLocalX: 3.6, offHandLocalY: -18.8, trailActive: true, expressiveSwing: true, clothSwayBias: -2.35 }),
    daggerKf({ tMs: 390, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.2, pelvisDropPx: 3.4, torsoLeanRad: 0.32, headNodRad: 0.07, frontShAngRad: 0.44, elbowFlexRad: 0.52, wristOffsetRad: 0.1, offHandLocalX: 5.2, offHandLocalY: -19.4, trailActive: false, expressiveSwing: true, clothSwayBias: -1.55 }),
    daggerKf({ tMs: 640, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.05, frontShAngRad: 0.42, elbowFlexRad: 0.88, wristOffsetRad: -0.1, offHandLocalX: 9.8, offHandLocalY: -21.0, trailActive: false, expressiveSwing: true, clothSwayBias: -0.35 }),
    daggerKf({ tMs: 920, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 3.13, torsoLeanRad: 0.21, headNodRad: 0.05, frontShAngRad: 0.22, elbowFlexRad: 1.12, wristOffsetRad: -0.22, offHandLocalX: 12.8, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.1 }),
    daggerIdleAnchorKf(1150, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_CRIT_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_crit',
  verdictKey: 'crit',
  durationMs: 4290,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: DAGGERS_CRIT_SIDESTEP_START_MS,
      durationMs: DAGGERS_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      hitIndex: 2,
      pressForce: 1.35,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 4290, laneT: 0 },
    ],
  },
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 220, phase: 'crouch', easing: 'easeInQuad', rootOffsetX: 1.4, pelvisDropPx: 5.0, torsoLeanRad: 0.42, headNodRad: 0.12, frontShAngRad: 0.36, elbowFlexRad: 1.46, wristOffsetRad: -0.14, offHandLocalX: 0.8, offHandLocalY: -15.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.35 }),
    daggerKf({ tMs: 350, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 4.8, pelvisDropPx: 4.6, torsoLeanRad: 0.44, headNodRad: 0.14, frontShAngRad: 0.92, elbowFlexRad: 1.66, wristOffsetRad: -0.12, offHandLocalX: -0.2, offHandLocalY: -15.6, trailActive: false, expressiveSwing: true, clothSwayBias: -1.8 }),
    daggerKf({ tMs: 470, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 6.2, pelvisDropPx: 2.2, torsoLeanRad: 0.38, headNodRad: 0.12, frontShAngRad: 1.38, elbowFlexRad: 1.88, wristOffsetRad: -0.1, offHandLocalX: 16.2, offHandLocalY: -25.2, trailActive: true, expressiveSwing: true, clothSwayBias: -2.4 }),
    daggerKf({ tMs: 660, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 4.6, pelvisDropPx: 0.9, torsoLeanRad: -0.18, headNodRad: 0.04, frontShAngRad: 1.7, elbowFlexRad: 2.0, wristOffsetRad: -0.08, offHandLocalX: 8.6, offHandLocalY: -20.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.9 }),
    daggerKf({ tMs: 860, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 2.4, pelvisDropPx: 1.2, torsoLeanRad: 0.34, headNodRad: 0.1, frontShAngRad: 1.5, elbowFlexRad: 0.96, wristOffsetRad: 0.08, offHandLocalX: 2.6, offHandLocalY: -19.2, trailActive: true, expressiveSwing: true, clothSwayBias: -2.6 }),
    daggerKf({ tMs: 945, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.6, torsoLeanRad: 0.3, headNodRad: 0.08, frontShAngRad: 0.44, elbowFlexRad: 0.52, wristOffsetRad: 0.1, offHandLocalX: 6.8, offHandLocalY: -19.8, trailActive: false, expressiveSwing: true, clothSwayBias: -1.4 }),
    daggerKf({ tMs: DAGGERS_CRIT_CROUCH_START_MS, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -1.0, pelvisDropPx: 5.4, torsoLeanRad: 0.24, headNodRad: 0.06, frontShAngRad: 0.72, elbowFlexRad: 1.42, wristOffsetRad: -0.1, offHandLocalX: 13.4, offHandLocalY: -19.6, trailActive: false, expressiveSwing: true, clothSwayBias: 1.55 }),
    daggerKf({ tMs: 1260, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -1.6, pelvisDropPx: 5.55, torsoLeanRad: -0.04, headNodRad: 0.02, frontShAngRad: 1.34, elbowFlexRad: 1.84, wristOffsetRad: -0.1, offHandLocalX: 14.0, offHandLocalY: -19.8, trailActive: false, expressiveSwing: true, clothSwayBias: 1.95 }),
    daggerKf({ tMs: 1510, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.9, pelvisDropPx: 5.65, torsoLeanRad: -0.18, headNodRad: -0.01, frontShAngRad: 1.64, elbowFlexRad: 1.98, wristOffsetRad: -0.08, offHandLocalX: 14.4, offHandLocalY: -19.9, trailActive: false, expressiveSwing: true, clothSwayBias: 2.25 }),
    daggerKf({ tMs: 1700, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -2.1, pelvisDropPx: 5.5, torsoLeanRad: -0.24, headNodRad: -0.03, frontShAngRad: 1.72, elbowFlexRad: 2.02, wristOffsetRad: -0.08, offHandLocalX: 14.5, offHandLocalY: -19.9, trailActive: false, expressiveSwing: true, clothSwayBias: 2.5 }),
    daggerKf({ tMs: DAGGERS_CRIT_HEAVY_RELEASE_MS + 25, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 2.6, pelvisDropPx: 3.4, torsoLeanRad: 0.4, headNodRad: 0.08, frontShAngRad: 1.48, elbowFlexRad: 0.94, wristOffsetRad: 0.1, offHandLocalX: 1.8, offHandLocalY: -18.4, trailActive: true, expressiveSwing: true, clothSwayBias: -3.0 }),
    daggerKf({ tMs: 1870, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.7, pelvisDropPx: 3.3, torsoLeanRad: 0.34, headNodRad: 0.07, frontShAngRad: 0.4, elbowFlexRad: 0.48, wristOffsetRad: 0.1, offHandLocalX: 4.4, offHandLocalY: -19.2, trailActive: false, expressiveSwing: true, clothSwayBias: -2.1 }),
    daggerKf({ tMs: 2280, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 3.25, torsoLeanRad: 0.28, headNodRad: 0.06, frontShAngRad: 0.58, elbowFlexRad: 0.78, wristOffsetRad: -0.02, offHandLocalX: 7.4, offHandLocalY: -20.2, trailActive: false, expressiveSwing: true, clothSwayBias: -1.1 }),
    daggerKf({ tMs: 2900, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 3.2, torsoLeanRad: 0.23, headNodRad: 0.05, frontShAngRad: 0.42, elbowFlexRad: 0.98, wristOffsetRad: -0.14, offHandLocalX: 10.6, offHandLocalY: -21.2, trailActive: false, expressiveSwing: true, clothSwayBias: -0.35 }),
    daggerKf({ tMs: 3600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 3.13, torsoLeanRad: 0.21, headNodRad: 0.05, frontShAngRad: 0.24, elbowFlexRad: 1.13, wristOffsetRad: -0.24, offHandLocalX: 12.8, offHandLocalY: -21.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.08 }),
    daggerIdleAnchorKf(4290, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_GRAZE_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_graze',
  verdictKey: 'graze',
  durationMs: 1020,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 185, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 4.0, torsoLeanRad: 0.04, headNodRad: 0.05, frontShAngRad: -0.46, elbowFlexRad: 1.88, offHandLocalX: 13.6, offHandLocalY: -20.6, trailActive: false, clothSwayBias: 0.9 }),
    daggerKf({ tMs: 245, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.06, frontShAngRad: 0.9, elbowFlexRad: 0.62, offHandLocalX: 5.8, offHandLocalY: -19.2, trailActive: true, expressiveSwing: true, clothSwayBias: -1.4 }),
    daggerKf({ tMs: 510, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.35, pelvisDropPx: 3.25, torsoLeanRad: 0.24, headNodRad: 0.05, frontShAngRad: 0.54, elbowFlexRad: 0.92, wristOffsetRad: -0.1, offHandLocalX: 9.6, offHandLocalY: -20.8, trailActive: false, clothSwayBias: -0.45 }),
    daggerKf({ tMs: 760, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 3.15, torsoLeanRad: 0.21, headNodRad: 0.05, frontShAngRad: 0.28, elbowFlexRad: 1.1, wristOffsetRad: -0.22, offHandLocalX: 12.6, offHandLocalY: -21.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.06 }),
    daggerIdleAnchorKf(1020, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_WHIFF_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_whiff',
  verdictKey: 'whiff',
  durationMs: 1000,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 175, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.4, pelvisDropPx: 3.6, torsoLeanRad: 0.08, headNodRad: 0.06, frontShAngRad: -0.38, elbowFlexRad: 1.78, offHandLocalX: 13.4, offHandLocalY: -20.8, trailActive: false, clothSwayBias: 0.65 }),
    daggerKf({ tMs: 240, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 3.7, torsoLeanRad: 0.36, headNodRad: 0.14, frontShAngRad: 0.78, elbowFlexRad: 0.58, offHandLocalX: 6.2, offHandLocalY: -18.8, trailActive: true, expressiveSwing: true, clothSwayBias: -1.1 }),
    daggerKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.35, pelvisDropPx: 3.3, torsoLeanRad: 0.26, headNodRad: 0.1, frontShAngRad: 0.44, elbowFlexRad: 0.96, wristOffsetRad: -0.14, offHandLocalX: 10.2, offHandLocalY: -20.8, trailActive: false, clothSwayBias: -0.3 }),
    daggerKf({ tMs: 760, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 3.16, torsoLeanRad: 0.22, headNodRad: 0.06, frontShAngRad: 0.24, elbowFlexRad: 1.12, wristOffsetRad: -0.24, offHandLocalX: 12.8, offHandLocalY: -21.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.1 }),
    daggerIdleAnchorKf(1000, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_backlash',
  verdictKey: 'backlash',
  durationMs: DAGGERS_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 135, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.8, torsoLeanRad: 0.26, headNodRad: 0.08, frontShAngRad: -0.54, elbowFlexRad: 2.0, offHandLocalX: 14.0, offHandLocalY: -21.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.9 }),
    daggerKf({ tMs: 225, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.9, torsoLeanRad: 0.14, headNodRad: 0.04, frontShAngRad: 0.34, elbowFlexRad: 1.8, offHandLocalX: 12.6, offHandLocalY: -21.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.55 }),
    daggerKf({ tMs: 260, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 4.9, torsoLeanRad: -0.32, headNodRad: -0.26, frontShAngRad: -0.32, elbowFlexRad: 2.12, offHandLocalX: 8.2, offHandLocalY: -21.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.8 }),
    daggerKf({ tMs: 450, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.9, torsoLeanRad: -0.1, headNodRad: -0.08, frontShAngRad: -0.06, elbowFlexRad: 1.66, wristOffsetRad: -0.1, offHandLocalX: 10.8, offHandLocalY: -21.6, trailActive: false, allowFullExtension: false, clothSwayBias: 1.3 }),
    daggerKf({ tMs: 630, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: 0.1, headNodRad: 0.01, frontShAngRad: 0.08, elbowFlexRad: 1.32, wristOffsetRad: -0.22, offHandLocalX: 12.8, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.4 }),
    daggerIdleAnchorKf(DAGGERS_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: DAGGERS_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerIdleAnchorKf(0, 'anticipation'),
    daggerKf({ tMs: 110, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.1, pelvisDropPx: 2.5, torsoLeanRad: 0.06, headNodRad: -0.06, frontShAngRad: 0.56, elbowFlexRad: 1.32, offHandLocalX: 12.0, offHandLocalY: -21.4, trailActive: true, allowFullExtension: false, clothSwayBias: 0.35 }),
    daggerKf({ tMs: 470, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.4, torsoLeanRad: -0.04, headNodRad: -0.14, frontShAngRad: 0.44, elbowFlexRad: 1.44, offHandLocalX: 11.8, offHandLocalY: -21.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    daggerKf({ tMs: 850, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 3.2, torsoLeanRad: 0.06, headNodRad: -0.02, frontShAngRad: 0.32, elbowFlexRad: 1.56, offHandLocalX: 12.2, offHandLocalY: -21.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    daggerKf({ tMs: 960, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.1, pelvisDropPx: 2.8, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: -0.18, elbowFlexRad: 1.68, offHandLocalX: 13.8, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    daggerKf({ tMs: 1045, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.2, pelvisDropPx: 3.2, torsoLeanRad: 0.16, headNodRad: 0.06, frontShAngRad: 0.58, elbowFlexRad: 1.52, offHandLocalX: 5.4, offHandLocalY: -22.0, trailActive: true, allowFullExtension: false, clothSwayBias: -0.7 }),
    daggerKf({ tMs: 1360, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 3.15, torsoLeanRad: 0.16, headNodRad: 0.05, frontShAngRad: 0.48, elbowFlexRad: 1.44, wristOffsetRad: -0.1, offHandLocalX: 7.8, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: -0.15 }),
    daggerKf({ tMs: 1600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.04, pelvisDropPx: 3.12, torsoLeanRad: 0.19, headNodRad: 0.05, frontShAngRad: 0.24, elbowFlexRad: 1.24, wristOffsetRad: -0.22, offHandLocalX: 12.0, offHandLocalY: -22.1, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    daggerIdleAnchorKf(DAGGERS_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const DAGGERS_CLIP_SET = {
  idle: DAGGERS_IDLE_CLIP,
  normal: DAGGERS_NORMAL_CLIP,
  crit: DAGGERS_CRIT_CLIP,
  graze: DAGGERS_GRAZE_CLIP,
  whiff: DAGGERS_WHIFF_CLIP,
  victory_flourish: DAGGERS_VICTORY_FLOURISH_CLIP,
} as const;
