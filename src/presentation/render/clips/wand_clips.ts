import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const WAND_IDLE_ANGLE_RAD = -0.36;
export const WAND_NORMAL_CAST_ANGLE_RAD = -0.06;
export const WAND_CRIT_VORTEX_START_MS = 590;
export const WAND_CRIT_VORTEX_END_MS = 980;
export const WAND_CRIT_SIDESTEP_START_MS = 850;
export const WAND_CRIT_SIDESTEP_DURATION_MS = 140;
export const WAND_CRIT_BEAM_ANGLE_RAD = -0.04;
export const WAND_VICTORY_DURATION_MS = 1850;
export const WAND_BACKLASH_DURATION_MS = 780;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface WandKeyInput {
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
  readonly braceWrist?: boolean | undefined;
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics caster builder keeping wrist within <= 0.65 rad and off-hand inside back-arm IK reach
function wandKf(k: WandKeyInput): WeaponAnimKeyframe {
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
  let offX = k.offHandLocalX ?? 7.4;
  let offY = k.offHandLocalY ?? -15.4;
  if (k.braceWrist === true) {
    offX = mainX - k.rootOffsetX - Math.cos(foreAxis) * 2.8;
    offY = mainY - Math.sin(foreAxis) * 2.8 + 0.8;
  }
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.8;
  const minOffReach = 4.2;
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

export const WAND_IDLE_CLIP: WeaponAnimClip = {
  id: 'wand_idle',
  durationMs: 667,
  keyframes: [
    wandKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.03, weaponAngleRad: -0.34, elbowFlexRad: 1.3, wristOffsetRad: -0.07, offHandLocalX: 7.1, offHandLocalY: -15.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.42 }),
    wandKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 1.8, torsoLeanRad: 0.09, headNodRad: 0.04, weaponAngleRad: -0.33, elbowFlexRad: 1.28, wristOffsetRad: -0.06, offHandLocalX: 7.2, offHandLocalY: -14.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    wandKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.08, pelvisDropPx: 1.4, torsoLeanRad: 0.07, headNodRad: 0.03, weaponAngleRad: -0.35, elbowFlexRad: 1.3, wristOffsetRad: -0.07, offHandLocalX: 7.0, offHandLocalY: -15.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    wandKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_NORMAL_CLIP: WeaponAnimClip = {
  id: 'wand_normal',
  verdictKey: 'normal',
  durationMs: 1250,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 1250, laneT: 0 },
    ],
  },
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 1.8, torsoLeanRad: -0.08, headNodRad: -0.02, weaponAngleRad: -0.66, elbowFlexRad: 1.72, wristOffsetRad: -0.18, offHandLocalX: 5.2, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.95 }),
    wandKf({ tMs: 240, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.1, pelvisDropPx: 2.0, torsoLeanRad: -0.11, headNodRad: -0.03, weaponAngleRad: -0.74, elbowFlexRad: 1.82, wristOffsetRad: -0.22, offHandLocalX: 4.8, offHandLocalY: -16.6, trailActive: false, clothSwayBias: 1.25 }),
    wandKf({ tMs: 290, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 1.7, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.22, elbowFlexRad: 0.88, wristOffsetRad: 0.1, offHandLocalX: 7.4, offHandLocalY: -15.2, trailActive: true, clothSwayBias: -1.1 }),
    wandKf({ tMs: 320, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 1.2, pelvisDropPx: 1.6, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: WAND_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.34, wristOffsetRad: 0.14, offHandLocalX: 7.8, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -1.8 }),
    wandKf({ tMs: 420, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 1.8, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: -0.14, elbowFlexRad: 0.56, wristOffsetRad: 0.04, offHandLocalX: 7.2, offHandLocalY: -15.2, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 660, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.5, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: -0.2, elbowFlexRad: 0.82, wristOffsetRad: 0.0, offHandLocalX: 7.0, offHandLocalY: -15.3, trailActive: false, clothSwayBias: 0.45 }),
    wandKf({ tMs: 920, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.3, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.32, elbowFlexRad: 1.18, wristOffsetRad: -0.06, offHandLocalX: 6.9, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    wandKf({ tMs: 1250, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_CRIT_CLIP: WeaponAnimClip = {
  id: 'wand_crit',
  verdictKey: 'crit',
  durationMs: 2140,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: WAND_CRIT_SIDESTEP_START_MS,
      durationMs: WAND_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      pressForce: 1.25,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 2140, laneT: 0 },
    ],
  },
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 180, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.04, headNodRad: -0.01, weaponAngleRad: -0.58, elbowFlexRad: 1.62, wristOffsetRad: -0.16, offHandLocalX: 5.8, offHandLocalY: -16.0, trailActive: false, clothSwayBias: 0.8 }),
    wandKf({ tMs: 240, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 1.7, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.12, elbowFlexRad: 0.56, wristOffsetRad: 0.12, offHandLocalX: 7.4, offHandLocalY: -15.2, trailActive: true, clothSwayBias: -1.3 }),
    wandKf({ tMs: 330, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: 0.0, weaponAngleRad: -0.54, elbowFlexRad: 1.54, wristOffsetRad: -0.14, offHandLocalX: 6.0, offHandLocalY: -16.4, trailActive: false, clothSwayBias: 0.7 }),
    wandKf({ tMs: 400, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 1.7, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -0.05, elbowFlexRad: 0.44, wristOffsetRad: 0.14, offHandLocalX: 7.6, offHandLocalY: -15.6, trailActive: true, clothSwayBias: -1.5 }),
    wandKf({ tMs: 530, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.2, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -0.1, elbowFlexRad: 0.92, wristOffsetRad: 0.0, braceWrist: true, trailActive: false, clothSwayBias: 0.5 }),
    wandKf({ tMs: WAND_CRIT_VORTEX_START_MS, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.7, torsoLeanRad: 0.15, headNodRad: 0.05, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.72, wristOffsetRad: 0.0, braceWrist: true, trailActive: false, clothSwayBias: 1.2 }),
    wandKf({ tMs: 790, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.0, pelvisDropPx: 2.9, torsoLeanRad: 0.17, headNodRad: 0.06, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.66, wristOffsetRad: 0.0, braceWrist: true, trailActive: false, clothSwayBias: 1.7 }),
    wandKf({ tMs: WAND_CRIT_VORTEX_END_MS, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.8, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.36, wristOffsetRad: 0.02, braceWrist: true, trailActive: true, clothSwayBias: -1.4 }),
    wandKf({ tMs: 1040, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.6, pelvisDropPx: 2.6, torsoLeanRad: -0.12, headNodRad: -0.05, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.38, wristOffsetRad: 0.0, braceWrist: true, trailActive: true, clothSwayBias: 2.6 }),
    wandKf({ tMs: 1220, phase: 'contact', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.5, torsoLeanRad: -0.14, headNodRad: -0.06, weaponAngleRad: -0.08, elbowFlexRad: 0.44, wristOffsetRad: -0.02, braceWrist: true, trailActive: true, clothSwayBias: 2.8 }),
    wandKf({ tMs: 1380, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.4, pelvisDropPx: 2.1, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: -0.14, elbowFlexRad: 0.68, wristOffsetRad: -0.04, braceWrist: true, trailActive: false, clothSwayBias: 1.6 }),
    wandKf({ tMs: 1600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.6, torsoLeanRad: 0.03, headNodRad: 0.01, weaponAngleRad: -0.26, elbowFlexRad: 1.06, wristOffsetRad: -0.06, offHandLocalX: 6.9, offHandLocalY: -15.6, trailActive: false, clothSwayBias: 0.6 }),
    wandKf({ tMs: 1860, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.3, torsoLeanRad: 0.05, headNodRad: 0.02, weaponAngleRad: -0.34, elbowFlexRad: 1.24, wristOffsetRad: -0.07, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    wandKf({ tMs: 2140, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_GRAZE_CLIP: WeaponAnimClip = {
  id: 'wand_graze',
  verdictKey: 'graze',
  durationMs: 1160,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 1.8, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: -0.62, elbowFlexRad: 1.68, wristOffsetRad: -0.16, offHandLocalX: 5.4, offHandLocalY: -16.0, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 1.7, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: 0.02, elbowFlexRad: 0.44, wristOffsetRad: 0.18, offHandLocalX: 7.5, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -1.4 }),
    wandKf({ tMs: 540, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.12, elbowFlexRad: 0.68, wristOffsetRad: 0.04, offHandLocalX: 7.1, offHandLocalY: -15.2, trailActive: false, clothSwayBias: 0.5 }),
    wandKf({ tMs: 760, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.4, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: -0.26, elbowFlexRad: 1.04, wristOffsetRad: -0.04, offHandLocalX: 6.9, offHandLocalY: -15.4, trailActive: false, clothSwayBias: 0.3 }),
    wandKf({ tMs: 1160, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_WHIFF_CLIP: WeaponAnimClip = {
  id: 'wand_whiff',
  verdictKey: 'whiff',
  durationMs: 1050,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 1.6, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -0.58, elbowFlexRad: 1.6, wristOffsetRad: -0.14, offHandLocalX: 5.8, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 0.7 }),
    wandKf({ tMs: 290, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.7, pelvisDropPx: 1.9, torsoLeanRad: 0.16, headNodRad: 0.08, weaponAngleRad: 0.24, elbowFlexRad: 0.56, wristOffsetRad: 0.28, offHandLocalX: 7.4, offHandLocalY: -14.8, trailActive: true, clothSwayBias: -1.1 }),
    wandKf({ tMs: 470, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 1.8, torsoLeanRad: 0.12, headNodRad: 0.1, weaponAngleRad: 0.14, elbowFlexRad: 0.86, wristOffsetRad: 0.14, offHandLocalX: 7.1, offHandLocalY: -15.0, trailActive: false, clothSwayBias: -0.4 }),
    wandKf({ tMs: 740, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.4, torsoLeanRad: 0.07, headNodRad: 0.04, weaponAngleRad: -0.24, elbowFlexRad: 1.16, wristOffsetRad: -0.04, offHandLocalX: 6.9, offHandLocalY: -15.3, trailActive: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 1050, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'wand_backlash',
  verdictKey: 'backlash',
  durationMs: WAND_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 155, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.1, headNodRad: 0.04, weaponAngleRad: -0.14, elbowFlexRad: 0.94, wristOffsetRad: -0.04, offHandLocalX: 7.4, offHandLocalY: -17.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.5 }),
    wandKf({ tMs: 255, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.24, headNodRad: -0.22, weaponAngleRad: -0.78, elbowFlexRad: 1.88, wristOffsetRad: -0.22, offHandLocalX: 4.4, offHandLocalY: -20.5, trailActive: false, allowFullExtension: false, clothSwayBias: 2.5 }),
    wandKf({ tMs: 440, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: -0.12, headNodRad: -0.1, weaponAngleRad: -0.58, elbowFlexRad: 1.62, wristOffsetRad: -0.14, offHandLocalX: 5.6, offHandLocalY: -17.6, trailActive: false, allowFullExtension: false, clothSwayBias: 1.5 }),
    wandKf({ tMs: 620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.02, headNodRad: 0.0, weaponAngleRad: -0.42, elbowFlexRad: 1.42, wristOffsetRad: -0.1, offHandLocalX: 6.5, offHandLocalY: -15.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.5 }),
    wandKf({ tMs: WAND_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'wand_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: WAND_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    wandKf({ tMs: 280, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 1.5, torsoLeanRad: -0.08, headNodRad: -0.04, weaponAngleRad: -0.92, elbowFlexRad: 1.78, wristOffsetRad: -0.22, offHandLocalX: 5.4, offHandLocalY: -16.4, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 360, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 1.8, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.1, elbowFlexRad: 0.96, wristOffsetRad: 0.12, offHandLocalX: 7.4, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -1.4 }),
    wandKf({ tMs: 470, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 2.0, torsoLeanRad: 0.18, headNodRad: 0.08, weaponAngleRad: 0.34, elbowFlexRad: 0.58, wristOffsetRad: 0.24, offHandLocalX: 7.6, offHandLocalY: -14.8, trailActive: true, clothSwayBias: -1.9 }),
    wandKf({ tMs: 620, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.5, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.04, weaponAngleRad: 0.14, elbowFlexRad: 0.86, wristOffsetRad: 0.08, offHandLocalX: 7.0, offHandLocalY: -15.2, trailActive: false, clothSwayBias: -0.5 }),
    wandKf({ tMs: 920, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.0, torsoLeanRad: -0.04, headNodRad: -0.08, weaponAngleRad: -0.56, elbowFlexRad: 1.66, wristOffsetRad: -0.14, offHandLocalX: 6.2, offHandLocalY: -16.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    wandKf({ tMs: 1260, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.1, torsoLeanRad: -0.03, headNodRad: -0.07, weaponAngleRad: -0.52, elbowFlexRad: 1.62, wristOffsetRad: -0.12, offHandLocalX: 6.3, offHandLocalY: -15.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    wandKf({ tMs: 1580, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.1, torsoLeanRad: 0.01, headNodRad: -0.02, weaponAngleRad: -0.46, elbowFlexRad: 1.5, wristOffsetRad: -0.1, offHandLocalX: 6.6, offHandLocalY: -15.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    wandKf({ tMs: WAND_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: WAND_IDLE_ANGLE_RAD, elbowFlexRad: 1.32, wristOffsetRad: -0.08, offHandLocalX: 6.8, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
  ],
};

export const WAND_CLIP_SET = {
  idle: WAND_IDLE_CLIP,
  normal: WAND_NORMAL_CLIP,
  crit: WAND_CRIT_CLIP,
  graze: WAND_GRAZE_CLIP,
  whiff: WAND_WHIFF_CLIP,
  victory_flourish: WAND_VICTORY_FLOURISH_CLIP,
} as const;
