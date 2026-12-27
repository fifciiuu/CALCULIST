import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const BOW_IDLE_ANGLE_RAD = -0.14;
export const BOW_DRAW_ANGLE_RAD = -0.12;
export const BOW_CRIT_DRAW_START_MS = 470;
export const BOW_CRIT_RELEASE_MS = 800;
export const BOW_CRIT_SIDESTEP_START_MS = 830;
export const BOW_CRIT_SIDESTEP_DURATION_MS = 190;
export const BOW_VICTORY_DURATION_MS = 1850;
export const BOW_BACKLASH_DURATION_MS = 820;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface BowKeyInput {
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

// Forward-kinematics archer builder obeying <= 0.42 rad wrist cap and strict 2-bone IK reach on riser (hand_off) & string (hand_main)
function bowKf(k: BowKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;

  const shAng = Math.max(-1.45, Math.min(2.15, k.frontShAngRad));
  const elbowFlex = Math.max(0.32, Math.min(2.22, k.elbowFlexRad));
  const effForeAng = shAng + elbowFlex;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  const foreAxis = Math.PI * 0.5 - effForeAng;
  const clampedWrist = Math.max(-0.16, Math.min(0.16, k.wristOffsetRad ?? 0));
  const weaponAngleRad = foreAxis + clampedWrist;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX;
  let offY = k.offHandLocalY;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.8;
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

export const BOW_IDLE_CLIP: WeaponAnimClip = {
  id: 'bow_idle',
  durationMs: 667,
  keyframes: [
    bowKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.08, pelvisDropPx: 1.6, torsoLeanRad: 0.07, headNodRad: 0.03, frontShAngRad: 0.26, elbowFlexRad: 1.28, offHandLocalX: 12.4, offHandLocalY: -20.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.34 }),
    bowKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 1.8, torsoLeanRad: 0.08, headNodRad: 0.03, frontShAngRad: 0.28, elbowFlexRad: 1.26, offHandLocalX: 12.5, offHandLocalY: -20.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    bowKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 1.4, torsoLeanRad: 0.06, headNodRad: 0.02, frontShAngRad: 0.25, elbowFlexRad: 1.3, offHandLocalX: 12.3, offHandLocalY: -20.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    bowKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_NORMAL_CLIP: WeaponAnimClip = {
  id: 'bow_normal',
  verdictKey: 'normal',
  durationMs: 1300,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 1300, laneT: 0 },
    ],
  },
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 170, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.7, torsoLeanRad: -0.02, headNodRad: 0.0, frontShAngRad: -0.1, elbowFlexRad: 1.82, offHandLocalX: 14.2, offHandLocalY: -23.0, trailActive: false, clothSwayBias: 0.65 }),
    bowKf({ tMs: 360, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: -0.07, headNodRad: -0.01, frontShAngRad: -0.34, elbowFlexRad: 2.06, offHandLocalX: 14.8, offHandLocalY: -23.6, trailActive: false, clothSwayBias: 1.15 }),
    bowKf({ tMs: 390, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -1.1, pelvisDropPx: 2.1, torsoLeanRad: -0.1, headNodRad: -0.02, frontShAngRad: -0.58, elbowFlexRad: 1.88, offHandLocalX: 14.6, offHandLocalY: -23.8, trailActive: true, clothSwayBias: 1.6 }),
    bowKf({ tMs: 560, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 1.8, torsoLeanRad: -0.04, headNodRad: 0.0, frontShAngRad: -0.42, elbowFlexRad: 1.72, offHandLocalX: 14.0, offHandLocalY: -23.2, trailActive: false, clothSwayBias: 0.85 }),
    bowKf({ tMs: 880, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.5, torsoLeanRad: 0.02, headNodRad: 0.01, frontShAngRad: 0.06, elbowFlexRad: 1.46, offHandLocalX: 12.8, offHandLocalY: -21.6, trailActive: false, clothSwayBias: 0.35 }),
    bowKf({ tMs: 1300, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_CRIT_CLIP: WeaponAnimClip = {
  id: 'bow_crit',
  verdictKey: 'crit',
  durationMs: 2540,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: BOW_CRIT_SIDESTEP_START_MS,
      durationMs: BOW_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      pressForce: 1.3,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 2540, laneT: 0 },
    ],
  },
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 260, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.8, torsoLeanRad: -0.05, headNodRad: 0.0, frontShAngRad: -0.28, elbowFlexRad: 2.0, offHandLocalX: 14.5, offHandLocalY: -23.4, trailActive: false, clothSwayBias: 0.95 }),
    bowKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.9, pelvisDropPx: 1.9, torsoLeanRad: -0.08, headNodRad: -0.01, frontShAngRad: -0.5, elbowFlexRad: 1.84, offHandLocalX: 14.4, offHandLocalY: -23.4, trailActive: true, clothSwayBias: 1.35 }),
    bowKf({ tMs: 420, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.9, torsoLeanRad: -0.05, headNodRad: 0.0, frontShAngRad: -0.3, elbowFlexRad: 2.02, offHandLocalX: 14.6, offHandLocalY: -23.6, trailActive: false, clothSwayBias: 1.0 }),
    bowKf({ tMs: 460, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.9, pelvisDropPx: 2.0, torsoLeanRad: -0.08, headNodRad: -0.01, frontShAngRad: -0.52, elbowFlexRad: 1.84, offHandLocalX: 14.5, offHandLocalY: -23.6, trailActive: true, clothSwayBias: 1.4 }),
    bowKf({ tMs: 600, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.1, pelvisDropPx: 2.4, torsoLeanRad: -0.1, headNodRad: -0.03, frontShAngRad: -0.36, elbowFlexRad: 2.1, offHandLocalX: 15.0, offHandLocalY: -24.6, trailActive: false, clothSwayBias: 1.6 }),
    bowKf({ tMs: 785, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.3, pelvisDropPx: 2.6, torsoLeanRad: -0.12, headNodRad: -0.04, frontShAngRad: -0.4, elbowFlexRad: 2.14, offHandLocalX: 15.2, offHandLocalY: -25.0, trailActive: false, clothSwayBias: 2.1 }),
    bowKf({ tMs: BOW_CRIT_RELEASE_MS + 20, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -1.5, pelvisDropPx: 2.5, torsoLeanRad: -0.16, headNodRad: -0.06, frontShAngRad: -0.68, elbowFlexRad: 1.86, offHandLocalX: 14.8, offHandLocalY: -25.4, trailActive: true, clothSwayBias: 2.7 }),
    bowKf({ tMs: 1050, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.2, torsoLeanRad: -0.1, headNodRad: -0.03, frontShAngRad: -0.56, elbowFlexRad: 1.76, offHandLocalX: 14.4, offHandLocalY: -24.4, trailActive: false, clothSwayBias: 2.1 }),
    bowKf({ tMs: 1480, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: 0.0, frontShAngRad: -0.16, elbowFlexRad: 1.56, offHandLocalX: 13.4, offHandLocalY: -22.6, trailActive: false, clothSwayBias: 0.9 }),
    bowKf({ tMs: 2020, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.4, torsoLeanRad: 0.03, headNodRad: 0.01, frontShAngRad: 0.14, elbowFlexRad: 1.38, offHandLocalX: 12.6, offHandLocalY: -21.2, trailActive: false, clothSwayBias: 0.3 }),
    bowKf({ tMs: 2540, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_GRAZE_CLIP: WeaponAnimClip = {
  id: 'bow_graze',
  verdictKey: 'graze',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 260, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.3, pelvisDropPx: 1.7, torsoLeanRad: 0.02, headNodRad: 0.02, frontShAngRad: -0.08, elbowFlexRad: 1.74, offHandLocalX: 13.8, offHandLocalY: -21.8, trailActive: false, clothSwayBias: 0.65 }),
    bowKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.6, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: 0.03, frontShAngRad: -0.34, elbowFlexRad: 1.66, offHandLocalX: 13.6, offHandLocalY: -21.4, trailActive: true, clothSwayBias: 0.9 }),
    bowKf({ tMs: 560, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 1.6, torsoLeanRad: 0.02, headNodRad: 0.02, frontShAngRad: -0.14, elbowFlexRad: 1.54, offHandLocalX: 13.0, offHandLocalY: -21.2, trailActive: false, clothSwayBias: 0.45 }),
    bowKf({ tMs: 840, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.4, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: 0.12, elbowFlexRad: 1.4, offHandLocalX: 12.5, offHandLocalY: -21.0, trailActive: false, clothSwayBias: 0.22 }),
    bowKf({ tMs: 1150, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_WHIFF_CLIP: WeaponAnimClip = {
  id: 'bow_whiff',
  verdictKey: 'whiff',
  durationMs: 1120,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 255, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 1.6, torsoLeanRad: 0.04, headNodRad: 0.04, frontShAngRad: 0.04, elbowFlexRad: 1.6, offHandLocalX: 13.4, offHandLocalY: -21.2, trailActive: false, clothSwayBias: 0.45 }),
    bowKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 1.9, torsoLeanRad: 0.1, headNodRad: 0.09, frontShAngRad: -0.18, elbowFlexRad: 1.54, offHandLocalX: 13.0, offHandLocalY: -20.2, trailActive: true, clothSwayBias: -0.4 }),
    bowKf({ tMs: 560, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 1.7, torsoLeanRad: 0.09, headNodRad: 0.1, frontShAngRad: 0.06, elbowFlexRad: 1.44, offHandLocalX: 12.4, offHandLocalY: -20.0, trailActive: false, clothSwayBias: -0.2 }),
    bowKf({ tMs: 840, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.4, torsoLeanRad: 0.06, headNodRad: 0.05, frontShAngRad: 0.18, elbowFlexRad: 1.36, offHandLocalX: 12.3, offHandLocalY: -20.5, trailActive: false, clothSwayBias: 0.1 }),
    bowKf({ tMs: 1120, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'bow_backlash',
  verdictKey: 'backlash',
  durationMs: BOW_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 240, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: -0.06, headNodRad: -0.02, frontShAngRad: -0.36, elbowFlexRad: 2.1, offHandLocalX: 14.6, offHandLocalY: -23.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.85 }),
    bowKf({ tMs: 285, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.24, headNodRad: -0.22, frontShAngRad: 0.42, elbowFlexRad: 1.88, offHandLocalX: 9.2, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.6 }),
    bowKf({ tMs: 470, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.5, torsoLeanRad: -0.12, headNodRad: -0.1, frontShAngRad: 0.34, elbowFlexRad: 1.66, offHandLocalX: 10.6, offHandLocalY: -21.4, trailActive: false, allowFullExtension: false, clothSwayBias: 1.4 }),
    bowKf({ tMs: 650, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.02, headNodRad: 0.0, frontShAngRad: 0.28, elbowFlexRad: 1.42, offHandLocalX: 11.8, offHandLocalY: -21.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    bowKf({ tMs: BOW_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'bow_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: BOW_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: 360, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.5, torsoLeanRad: 0.08, headNodRad: 0.06, frontShAngRad: 0.42, elbowFlexRad: 1.24, offHandLocalX: 11.6, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    bowKf({ tMs: 540, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.07, headNodRad: 0.07, frontShAngRad: 0.2, elbowFlexRad: 1.48, offHandLocalX: 11.6, offHandLocalY: -19.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.28 }),
    bowKf({ tMs: 590, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.2, pelvisDropPx: 1.5, torsoLeanRad: 0.03, headNodRad: 0.04, frontShAngRad: -0.08, elbowFlexRad: 1.66, offHandLocalX: 11.7, offHandLocalY: -19.3, trailActive: true, allowFullExtension: false, clothSwayBias: 0.55 }),
    bowKf({ tMs: 920, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: 0.08, frontShAngRad: 0.18, elbowFlexRad: 1.38, offHandLocalX: 11.4, offHandLocalY: -18.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    bowKf({ tMs: 1380, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: -0.01, headNodRad: 0.09, frontShAngRad: 0.22, elbowFlexRad: 1.34, offHandLocalX: 11.4, offHandLocalY: -18.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    bowKf({ tMs: 1640, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.5, torsoLeanRad: 0.03, headNodRad: 0.04, frontShAngRad: 0.23, elbowFlexRad: 1.33, offHandLocalX: 11.9, offHandLocalY: -20.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowKf({ tMs: BOW_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.05, headNodRad: 0.02, frontShAngRad: 0.24, elbowFlexRad: 1.32, offHandLocalX: 12.2, offHandLocalY: -20.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
  ],
};

export const BOW_CLIP_SET = {
  idle: BOW_IDLE_CLIP,
  normal: BOW_NORMAL_CLIP,
  crit: BOW_CRIT_CLIP,
  graze: BOW_GRAZE_CLIP,
  whiff: BOW_WHIFF_CLIP,
  victory_flourish: BOW_VICTORY_FLOURISH_CLIP,
} as const;
