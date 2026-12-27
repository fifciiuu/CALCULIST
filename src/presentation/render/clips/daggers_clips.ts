import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const DAGGERS_CRIT_TUCK_START_MS = 165;
export const DAGGERS_CRIT_TUCK_END_MS = 535;
export const DAGGERS_CRIT_CROUCH_START_MS = 525;
export const DAGGERS_CRIT_HEAVY_RELEASE_MS = 720;
export const DAGGERS_CRIT_SIDESTEP_START_MS = 680;
export const DAGGERS_CRIT_SIDESTEP_DURATION_MS = 200;
export const DAGGERS_VICTORY_DURATION_MS = 1800;
export const DAGGERS_BACKLASH_DURATION_MS = 800;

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
  const elbowFlex = Math.max(0.28, Math.min(2.25, k.elbowFlexRad));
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
    clothSwayBias: k.clothSwayBias,
  };
}

export const DAGGERS_IDLE_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_idle',
  durationMs: 667,
  keyframes: [
    daggerKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.06, elbowFlexRad: 1.38, offHandLocalX: 12.6, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.14, pelvisDropPx: 3.1, torsoLeanRad: 0.19, headNodRad: 0.05, frontShAngRad: 0.1, elbowFlexRad: 1.34, offHandLocalX: 12.9, offHandLocalY: -21.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.36 }),
    daggerKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 3.3, torsoLeanRad: 0.21, headNodRad: 0.06, frontShAngRad: 0.12, elbowFlexRad: 1.32, offHandLocalX: 13.0, offHandLocalY: -21.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.28 }),
    daggerKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.18, headNodRad: 0.05, frontShAngRad: 0.08, elbowFlexRad: 1.36, offHandLocalX: 12.8, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    daggerKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.06, elbowFlexRad: 1.38, offHandLocalX: 12.6, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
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
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 130, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.9, pelvisDropPx: 4.1, torsoLeanRad: -0.14, headNodRad: 0.06, frontShAngRad: -0.58, elbowFlexRad: 1.98, offHandLocalX: 13.4, offHandLocalY: -19.8, trailActive: false, clothSwayBias: 1.25 }),
    daggerKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 4.3, torsoLeanRad: -0.18, headNodRad: 0.05, frontShAngRad: -0.76, elbowFlexRad: 2.06, offHandLocalX: 14.0, offHandLocalY: -20.2, trailActive: false, clothSwayBias: 1.7 }),
    daggerKf({ tMs: 285, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.2, pelvisDropPx: 3.4, torsoLeanRad: 0.34, headNodRad: 0.08, frontShAngRad: 1.06, elbowFlexRad: 0.56, wristOffsetRad: 0.12, offHandLocalX: 2.2, offHandLocalY: -18.4, trailActive: true, clothSwayBias: -2.2 }),
    daggerKf({ tMs: 495, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.8, pelvisDropPx: 3.0, torsoLeanRad: 0.28, headNodRad: 0.06, frontShAngRad: 0.86, elbowFlexRad: 0.78, offHandLocalX: 5.4, offHandLocalY: -18.8, trailActive: false, clothSwayBias: -1.3 }),
    daggerKf({ tMs: 790, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 2.8, torsoLeanRad: 0.2, headNodRad: 0.05, frontShAngRad: 0.42, elbowFlexRad: 1.24, offHandLocalX: 9.6, offHandLocalY: -19.0, trailActive: false, clothSwayBias: -0.3 }),
    daggerKf({ tMs: 1150, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
  ],
};

export const DAGGERS_CRIT_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_crit',
  verdictKey: 'crit',
  durationMs: 2240,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: DAGGERS_CRIT_SIDESTEP_START_MS,
      durationMs: DAGGERS_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      pressForce: 1.35,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 2240, laneT: 0 },
    ],
  },
  keyframes: [
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 140, phase: 'crouch', easing: 'easeInQuad', rootOffsetX: -0.6, pelvisDropPx: 4.5, torsoLeanRad: 0.24, headNodRad: 0.08, frontShAngRad: -0.34, elbowFlexRad: 1.92, offHandLocalX: 6.8, offHandLocalY: -17.2, trailActive: false, clothSwayBias: 0.9 }),
    daggerKf({ tMs: 220, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.4, pelvisDropPx: 1.4, torsoLeanRad: 0.28, headNodRad: 0.04, frontShAngRad: -0.52, elbowFlexRad: 1.94, offHandLocalX: 14.6, offHandLocalY: -22.8, trailActive: true, clothSwayBias: -1.8 }),
    daggerKf({ tMs: 350, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.2, torsoLeanRad: 0.32, headNodRad: 0.05, frontShAngRad: 1.1, elbowFlexRad: 0.56, wristOffsetRad: 0.14, offHandLocalX: 3.0, offHandLocalY: -19.6, trailActive: true, clothSwayBias: -2.4 }),
    daggerKf({ tMs: 535, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -1.0, pelvisDropPx: 4.8, torsoLeanRad: 0.24, headNodRad: 0.02, frontShAngRad: -0.78, elbowFlexRad: 2.08, offHandLocalX: 14.4, offHandLocalY: -19.4, trailActive: false, clothSwayBias: 1.8 }),
    daggerKf({ tMs: 695, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.3, pelvisDropPx: 5.0, torsoLeanRad: 0.22, headNodRad: 0.0, frontShAngRad: -0.88, elbowFlexRad: 2.12, offHandLocalX: 14.8, offHandLocalY: -19.6, trailActive: false, clothSwayBias: 2.3 }),
    daggerKf({ tMs: DAGGERS_CRIT_HEAVY_RELEASE_MS + 25, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.5, pelvisDropPx: 3.5, torsoLeanRad: 0.38, headNodRad: 0.06, frontShAngRad: 1.2, elbowFlexRad: 0.48, wristOffsetRad: 0.16, offHandLocalX: 1.4, offHandLocalY: -18.2, trailActive: true, clothSwayBias: -2.8 }),
    daggerKf({ tMs: 960, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.9, pelvisDropPx: 3.1, torsoLeanRad: 0.3, headNodRad: 0.05, frontShAngRad: 0.96, elbowFlexRad: 0.72, offHandLocalX: 4.6, offHandLocalY: -18.6, trailActive: false, clothSwayBias: -1.8 }),
    daggerKf({ tMs: 1460, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.3, pelvisDropPx: 2.9, torsoLeanRad: 0.22, headNodRad: 0.04, frontShAngRad: 0.44, elbowFlexRad: 1.22, offHandLocalX: 9.2, offHandLocalY: -19.0, trailActive: false, clothSwayBias: -0.5 }),
    daggerKf({ tMs: 1860, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.7, torsoLeanRad: 0.18, headNodRad: 0.04, frontShAngRad: 0.24, elbowFlexRad: 1.44, offHandLocalX: 10.8, offHandLocalY: -19.1, trailActive: false, clothSwayBias: 0.05 }),
    daggerKf({ tMs: 2240, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
  ],
};

export const DAGGERS_GRAZE_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_graze',
  verdictKey: 'graze',
  durationMs: 1020,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 185, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 3.6, torsoLeanRad: 0.04, headNodRad: 0.05, frontShAngRad: -0.44, elbowFlexRad: 1.84, offHandLocalX: 12.6, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 0.85 }),
    daggerKf({ tMs: 245, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.6, pelvisDropPx: 3.1, torsoLeanRad: 0.26, headNodRad: 0.06, frontShAngRad: 0.82, elbowFlexRad: 0.72, offHandLocalX: 5.8, offHandLocalY: -18.4, trailActive: true, clothSwayBias: -1.3 }),
    daggerKf({ tMs: 510, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 2.9, torsoLeanRad: 0.22, headNodRad: 0.05, frontShAngRad: 0.54, elbowFlexRad: 1.06, offHandLocalX: 8.6, offHandLocalY: -18.8, trailActive: false, clothSwayBias: -0.5 }),
    daggerKf({ tMs: 760, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.7, torsoLeanRad: 0.18, headNodRad: 0.04, frontShAngRad: 0.28, elbowFlexRad: 1.38, offHandLocalX: 10.6, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 0.05 }),
    daggerKf({ tMs: 1020, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
  ],
};

export const DAGGERS_WHIFF_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_whiff',
  verdictKey: 'whiff',
  durationMs: 1000,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 175, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.4, pelvisDropPx: 3.2, torsoLeanRad: 0.08, headNodRad: 0.06, frontShAngRad: -0.36, elbowFlexRad: 1.76, offHandLocalX: 12.2, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 0.65 }),
    daggerKf({ tMs: 240, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.8, pelvisDropPx: 3.4, torsoLeanRad: 0.34, headNodRad: 0.14, frontShAngRad: 0.72, elbowFlexRad: 0.66, offHandLocalX: 6.2, offHandLocalY: -17.8, trailActive: true, clothSwayBias: -1.1 }),
    daggerKf({ tMs: 520, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 3.0, torsoLeanRad: 0.24, headNodRad: 0.1, frontShAngRad: 0.44, elbowFlexRad: 1.14, offHandLocalX: 9.2, offHandLocalY: -18.4, trailActive: false, clothSwayBias: -0.35 }),
    daggerKf({ tMs: 760, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.8, torsoLeanRad: 0.18, headNodRad: 0.06, frontShAngRad: 0.24, elbowFlexRad: 1.4, offHandLocalX: 10.8, offHandLocalY: -19.0, trailActive: false, clothSwayBias: 0.08 }),
    daggerKf({ tMs: 1000, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
  ],
};

export const DAGGERS_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_backlash',
  verdictKey: 'backlash',
  durationMs: DAGGERS_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: 0.02, headNodRad: 0.02, frontShAngRad: -0.46, elbowFlexRad: 1.94, offHandLocalX: 12.6, offHandLocalY: -19.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.85 }),
    daggerKf({ tMs: 255, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 4.6, torsoLeanRad: -0.26, headNodRad: -0.22, frontShAngRad: 0.54, elbowFlexRad: 1.96, offHandLocalX: 8.6, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 2.6 }),
    daggerKf({ tMs: 450, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.6, torsoLeanRad: -0.1, headNodRad: -0.08, frontShAngRad: 0.34, elbowFlexRad: 1.72, offHandLocalX: 10.0, offHandLocalY: -19.8, trailActive: false, allowFullExtension: false, clothSwayBias: 1.3 }),
    daggerKf({ tMs: 630, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.08, headNodRad: 0.01, frontShAngRad: 0.22, elbowFlexRad: 1.58, offHandLocalX: 11.0, offHandLocalY: -19.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.4 }),
    daggerKf({ tMs: DAGGERS_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
  ],
};

export const DAGGERS_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: DAGGERS_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    daggerKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
    daggerKf({ tMs: 110, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.1, pelvisDropPx: 2.1, torsoLeanRad: 0.04, headNodRad: -0.06, frontShAngRad: 0.56, elbowFlexRad: 1.36, offHandLocalX: 10.6, offHandLocalY: -19.8, trailActive: true, allowFullExtension: false, clothSwayBias: 0.35 }),
    daggerKf({ tMs: 470, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: -0.04, headNodRad: -0.14, frontShAngRad: 0.44, elbowFlexRad: 1.48, offHandLocalX: 10.4, offHandLocalY: -20.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    daggerKf({ tMs: 850, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.04, headNodRad: -0.02, frontShAngRad: 0.32, elbowFlexRad: 1.62, offHandLocalX: 11.0, offHandLocalY: -20.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    daggerKf({ tMs: 960, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.1, pelvisDropPx: 2.5, torsoLeanRad: 0.02, headNodRad: 0.02, frontShAngRad: -0.18, elbowFlexRad: 1.72, offHandLocalX: 13.4, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    daggerKf({ tMs: 1045, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0.2, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.06, frontShAngRad: 0.58, elbowFlexRad: 1.56, offHandLocalX: 4.8, offHandLocalY: -22.2, trailActive: true, allowFullExtension: false, clothSwayBias: -0.7 }),
    daggerKf({ tMs: 1380, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.8, torsoLeanRad: 0.12, headNodRad: 0.05, frontShAngRad: 0.52, elbowFlexRad: 1.56, offHandLocalX: 5.4, offHandLocalY: -22.0, trailActive: false, allowFullExtension: false, clothSwayBias: -0.2 }),
    daggerKf({ tMs: 1620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.7, torsoLeanRad: 0.15, headNodRad: 0.04, frontShAngRad: 0.26, elbowFlexRad: 1.54, offHandLocalX: 9.6, offHandLocalY: -19.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    daggerKf({ tMs: DAGGERS_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, frontShAngRad: 0.16, elbowFlexRad: 1.52, offHandLocalX: 11.4, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.16 }),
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
