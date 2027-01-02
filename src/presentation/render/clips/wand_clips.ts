import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const WAND_IDLE_ANGLE_RAD = -0.5;
export const WAND_IDLE_ELBOW_FLEX_RAD = 1.04;
export const WAND_IDLE_WRIST_OFFSET_RAD = -0.46;
export const WAND_NORMAL_CAST_ANGLE_RAD = -0.06;
export const WAND_CRIT_VORTEX_START_MS = 1220;
export const WAND_CRIT_VORTEX_END_MS = 1940;
export const WAND_CRIT_SIDESTEP_START_MS = 1710;
export const WAND_CRIT_SIDESTEP_DURATION_MS = 280;
export const WAND_CRIT_BEAM_ANGLE_RAD = -0.02;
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
  let offX = k.offHandLocalX ?? -3.4;
  let offY = k.offHandLocalY ?? -16.2;
  if (k.braceWrist === true) {
    offX = mainX - k.rootOffsetX - Math.cos(foreAxis) * 1.0;
    offY = mainY - Math.sin(foreAxis) * 1.0 + 2.7;
  }
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.8;
  const minOffReach = 6.0;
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

function wandIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return wandKf({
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

export const WAND_IDLE_CLIP: WeaponAnimClip = {
  id: 'wand_idle',
  durationMs: 667,
  keyframes: [
    wandIdleAnchorKf(0, 'land'),
    wandKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.35, torsoLeanRad: 0.095, headNodRad: 0.03, weaponAngleRad: -0.48, elbowFlexRad: 1.02, wristOffsetRad: -0.45, offHandLocalX: -3.3, offHandLocalY: -15.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.42 }),
    wandKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.14, pelvisDropPx: 2.55, torsoLeanRad: 0.105, headNodRad: 0.04, weaponAngleRad: -0.47, elbowFlexRad: 1.0, wristOffsetRad: -0.44, offHandLocalX: -3.2, offHandLocalY: -15.7, trailActive: false, allowFullExtension: false, clothSwayBias: 0.26 }),
    wandKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.07, pelvisDropPx: 2.2, torsoLeanRad: 0.09, headNodRad: 0.03, weaponAngleRad: -0.49, elbowFlexRad: 1.02, wristOffsetRad: -0.45, offHandLocalX: -3.3, offHandLocalY: -16.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    wandIdleAnchorKf(667, 'land', 'easeInOutCubic'),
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
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.3, torsoLeanRad: -0.07, headNodRad: -0.02, weaponAngleRad: -0.74, elbowFlexRad: 1.62, wristOffsetRad: -0.34, offHandLocalX: -4.2, offHandLocalY: -17.0, trailActive: false, clothSwayBias: 0.95 }),
    wandKf({ tMs: 240, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.1, pelvisDropPx: 2.5, torsoLeanRad: -0.1, headNodRad: -0.03, weaponAngleRad: -0.82, elbowFlexRad: 1.72, wristOffsetRad: -0.34, offHandLocalX: -4.4, offHandLocalY: -17.4, trailActive: false, clothSwayBias: 1.25 }),
    wandKf({ tMs: 290, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.2, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.22, elbowFlexRad: 0.82, wristOffsetRad: 0.08, offHandLocalX: -3.2, offHandLocalY: -16.4, trailActive: true, clothSwayBias: -1.1 }),
    wandKf({ tMs: 320, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 1.2, pelvisDropPx: 2.1, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: WAND_NORMAL_CAST_ANGLE_RAD, elbowFlexRad: 0.34, wristOffsetRad: 0.12, offHandLocalX: -2.8, offHandLocalY: -16.2, trailActive: true, clothSwayBias: -1.8 }),
    wandKf({ tMs: 420, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 2.2, torsoLeanRad: 0.05, headNodRad: 0.01, weaponAngleRad: -0.16, elbowFlexRad: 0.56, wristOffsetRad: -0.06, offHandLocalX: -3.3, offHandLocalY: -16.4, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 660, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.1, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.28, elbowFlexRad: 0.8, wristOffsetRad: -0.24, offHandLocalX: -3.4, offHandLocalY: -16.3, trailActive: false, clothSwayBias: 0.45 }),
    wandKf({ tMs: 920, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: 0.07, headNodRad: 0.02, weaponAngleRad: -0.44, elbowFlexRad: 0.96, wristOffsetRad: -0.44, offHandLocalX: -3.4, offHandLocalY: -16.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    wandIdleAnchorKf(1250, 'land', 'easeOutQuad'),
  ],
};

export const WAND_CRIT_CLIP: WeaponAnimClip = {
  id: 'wand_crit',
  verdictKey: 'crit',
  durationMs: 4090,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: WAND_CRIT_SIDESTEP_START_MS,
      durationMs: WAND_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      hitIndex: 2,
      pressForce: 1.25,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 4090, laneT: 0 },
    ],
  },
  keyframes: [
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 180, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.07, headNodRad: -0.04, weaponAngleRad: -0.82, elbowFlexRad: 0.98, wristOffsetRad: -0.26, offHandLocalX: -3.6, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 0.95 }),
    wandKf({ tMs: 310, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.1, pelvisDropPx: 1.5, torsoLeanRad: -0.16, headNodRad: -0.08, weaponAngleRad: -0.98, elbowFlexRad: 0.94, wristOffsetRad: -0.22, offHandLocalX: -3.6, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 1.55 }),
    wandKf({ tMs: 460, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 1.1, pelvisDropPx: 2.8, torsoLeanRad: 0.2, headNodRad: 0.06, weaponAngleRad: 0.24, elbowFlexRad: 0.42, wristOffsetRad: 0.18, offHandLocalX: -2.4, offHandLocalY: -15.0, trailActive: true, clothSwayBias: -1.85 }),
    wandKf({ tMs: 560, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.3, pelvisDropPx: 3.4, torsoLeanRad: 0.24, headNodRad: 0.09, weaponAngleRad: 0.46, elbowFlexRad: 0.62, wristOffsetRad: 0.2, offHandLocalX: -2.0, offHandLocalY: -14.4, trailActive: false, clothSwayBias: -1.4 }),
    wandKf({ tMs: 700, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.7, pelvisDropPx: 3.5, torsoLeanRad: 0.18, headNodRad: 0.07, weaponAngleRad: 0.44, elbowFlexRad: 0.84, wristOffsetRad: 0.16, offHandLocalX: -2.4, offHandLocalY: -14.6, trailActive: false, clothSwayBias: -0.6 }),
    wandKf({ tMs: 880, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.3, pelvisDropPx: 1.6, torsoLeanRad: -0.1, headNodRad: -0.05, weaponAngleRad: -0.78, elbowFlexRad: 0.78, wristOffsetRad: -0.18, offHandLocalX: -3.4, offHandLocalY: -15.8, trailActive: true, clothSwayBias: 1.65 }),
    wandKf({ tMs: 980, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.7, torsoLeanRad: -0.1, headNodRad: -0.05, weaponAngleRad: -0.82, elbowFlexRad: 0.8, wristOffsetRad: -0.2, offHandLocalX: -3.4, offHandLocalY: -15.8, trailActive: false, clothSwayBias: 1.4 }),
    wandKf({ tMs: 1060, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.2, torsoLeanRad: 0.0, headNodRad: -0.01, weaponAngleRad: -0.36, elbowFlexRad: 0.62, wristOffsetRad: -0.12, offHandLocalX: 5.6, offHandLocalY: -13.8, trailActive: false, clothSwayBias: 0.4 }),
    wandKf({ tMs: 1140, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.45, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: -0.04, elbowFlexRad: 0.52, wristOffsetRad: -0.08, braceWrist: true, trailActive: false, clothSwayBias: 0.55 }),
    wandKf({ tMs: WAND_CRIT_VORTEX_START_MS, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.55, pelvisDropPx: 2.65, torsoLeanRad: 0.05, headNodRad: 0.01, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.4, wristOffsetRad: -0.08, braceWrist: true, trailActive: false, clothSwayBias: 1.05 }),
    wandKf({ tMs: 1460, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.75, pelvisDropPx: 2.8, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.04, elbowFlexRad: 0.34, wristOffsetRad: -0.08, braceWrist: true, trailActive: false, clothSwayBias: 1.45 }),
    wandKf({ tMs: 1720, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.95, pelvisDropPx: 2.95, torsoLeanRad: 0.06, headNodRad: 0.03, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.28, wristOffsetRad: -0.08, braceWrist: true, trailActive: false, clothSwayBias: 1.9 }),
    wandKf({ tMs: WAND_CRIT_VORTEX_END_MS, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.8, torsoLeanRad: 0.06, headNodRad: 0.01, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.22, wristOffsetRad: -0.06, braceWrist: true, trailActive: true, clothSwayBias: -1.2 }),
    wandKf({ tMs: 2040, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.5, pelvisDropPx: 2.75, torsoLeanRad: -0.07, headNodRad: -0.03, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.26, wristOffsetRad: -0.06, braceWrist: true, trailActive: true, clothSwayBias: 2.4 }),
    wandKf({ tMs: 2480, phase: 'contact', easing: 'linear', rootOffsetX: -0.75, pelvisDropPx: 2.65, torsoLeanRad: -0.08, headNodRad: -0.03, weaponAngleRad: WAND_CRIT_BEAM_ANGLE_RAD, elbowFlexRad: 0.28, wristOffsetRad: -0.06, braceWrist: true, trailActive: true, clothSwayBias: 2.6 }),
    wandKf({ tMs: 2940, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -0.35, pelvisDropPx: 2.35, torsoLeanRad: -0.03, headNodRad: -0.01, weaponAngleRad: -0.1, elbowFlexRad: 0.54, wristOffsetRad: -0.14, braceWrist: true, trailActive: false, clothSwayBias: 1.4 }),
    wandKf({ tMs: 3340, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.12, pelvisDropPx: 2.15, torsoLeanRad: 0.03, headNodRad: 0.01, weaponAngleRad: -0.32, elbowFlexRad: 0.82, wristOffsetRad: -0.34, offHandLocalX: -2.2, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.55 }),
    wandKf({ tMs: 3720, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.45, elbowFlexRad: 0.98, wristOffsetRad: -0.48, offHandLocalX: -3.2, offHandLocalY: -16.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    wandIdleAnchorKf(4090, 'land', 'easeOutQuad'),
  ],
};

export const WAND_GRAZE_CLIP: WeaponAnimClip = {
  id: 'wand_graze',
  verdictKey: 'graze',
  durationMs: 1160,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 220, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.7, pelvisDropPx: 2.3, torsoLeanRad: -0.06, headNodRad: -0.02, weaponAngleRad: -0.7, elbowFlexRad: 1.56, wristOffsetRad: -0.3, offHandLocalX: -4.1, offHandLocalY: -17.0, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: 0.02, elbowFlexRad: 0.44, wristOffsetRad: 0.14, offHandLocalX: -3.0, offHandLocalY: -16.2, trailActive: true, clothSwayBias: -1.4 }),
    wandKf({ tMs: 540, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.14, elbowFlexRad: 0.68, wristOffsetRad: -0.04, offHandLocalX: -3.2, offHandLocalY: -16.3, trailActive: false, clothSwayBias: 0.5 }),
    wandKf({ tMs: 760, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 2.05, torsoLeanRad: 0.06, headNodRad: 0.01, weaponAngleRad: -0.34, elbowFlexRad: 0.88, wristOffsetRad: -0.32, offHandLocalX: -3.4, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.3 }),
    wandIdleAnchorKf(1160, 'land', 'easeOutQuad'),
  ],
};

export const WAND_WHIFF_CLIP: WeaponAnimClip = {
  id: 'wand_whiff',
  verdictKey: 'whiff',
  durationMs: 1050,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 210, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.2, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -0.66, elbowFlexRad: 1.5, wristOffsetRad: -0.28, offHandLocalX: -4.0, offHandLocalY: -16.8, trailActive: false, clothSwayBias: 0.7 }),
    wandKf({ tMs: 290, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.7, pelvisDropPx: 2.3, torsoLeanRad: 0.16, headNodRad: 0.08, weaponAngleRad: 0.24, elbowFlexRad: 0.56, wristOffsetRad: 0.26, offHandLocalX: -3.0, offHandLocalY: -16.0, trailActive: true, clothSwayBias: -1.1 }),
    wandKf({ tMs: 470, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.3, pelvisDropPx: 2.2, torsoLeanRad: 0.12, headNodRad: 0.09, weaponAngleRad: 0.12, elbowFlexRad: 0.84, wristOffsetRad: 0.08, offHandLocalX: -3.2, offHandLocalY: -16.2, trailActive: false, clothSwayBias: -0.4 }),
    wandKf({ tMs: 740, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: 0.08, headNodRad: 0.04, weaponAngleRad: -0.32, elbowFlexRad: 0.96, wristOffsetRad: -0.34, offHandLocalX: -3.4, offHandLocalY: -16.2, trailActive: false, clothSwayBias: 0.18 }),
    wandIdleAnchorKf(1050, 'land', 'easeOutQuad'),
  ],
};

export const WAND_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'wand_backlash',
  verdictKey: 'backlash',
  durationMs: WAND_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 135, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.85, torsoLeanRad: 0.12, headNodRad: 0.06, weaponAngleRad: -0.62, elbowFlexRad: 1.48, wristOffsetRad: -0.24, offHandLocalX: -2.8, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    wandKf({ tMs: 235, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.9, torsoLeanRad: 0.14, headNodRad: 0.08, weaponAngleRad: -0.82, elbowFlexRad: 1.64, wristOffsetRad: -0.28, offHandLocalX: -0.6, offHandLocalY: -18.2, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    wandKf({ tMs: 272, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.5, torsoLeanRad: -0.34, headNodRad: -0.3, weaponAngleRad: -1.32, elbowFlexRad: 1.88, wristOffsetRad: -0.3, offHandLocalX: 4.8, offHandLocalY: -22.2, trailActive: false, allowFullExtension: false, clothSwayBias: 2.8 }),
    wandKf({ tMs: 450, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.9, torsoLeanRad: -0.18, headNodRad: -0.16, weaponAngleRad: -0.92, elbowFlexRad: 1.56, wristOffsetRad: -0.28, offHandLocalX: 0.4, offHandLocalY: -18.2, trailActive: false, allowFullExtension: false, clothSwayBias: 1.65 }),
    wandKf({ tMs: 630, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.02, headNodRad: -0.02, weaponAngleRad: -0.62, elbowFlexRad: 1.24, wristOffsetRad: -0.44, offHandLocalX: -2.4, offHandLocalY: -16.8, trailActive: false, allowFullExtension: false, clothSwayBias: 0.5 }),
    wandIdleAnchorKf(WAND_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const WAND_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'wand_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: WAND_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'wand', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    wandIdleAnchorKf(0, 'anticipation'),
    wandKf({ tMs: 280, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.1, torsoLeanRad: -0.07, headNodRad: -0.04, weaponAngleRad: -0.96, elbowFlexRad: 1.66, wristOffsetRad: -0.34, offHandLocalX: -4.1, offHandLocalY: -17.0, trailActive: false, clothSwayBias: 0.9 }),
    wandKf({ tMs: 370, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.3, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.1, elbowFlexRad: 0.88, wristOffsetRad: 0.14, offHandLocalX: -3.2, offHandLocalY: -16.3, trailActive: true, clothSwayBias: -1.4 }),
    wandKf({ tMs: 480, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 1.0, pelvisDropPx: 2.4, torsoLeanRad: 0.16, headNodRad: 0.07, weaponAngleRad: 0.3, elbowFlexRad: 0.56, wristOffsetRad: 0.24, offHandLocalX: -2.9, offHandLocalY: -16.0, trailActive: true, clothSwayBias: -1.9 }),
    wandKf({ tMs: 640, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.5, pelvisDropPx: 2.1, torsoLeanRad: 0.07, headNodRad: 0.03, weaponAngleRad: 0.08, elbowFlexRad: 0.86, wristOffsetRad: 0.02, offHandLocalX: -3.2, offHandLocalY: -16.2, trailActive: false, clothSwayBias: -0.5 }),
    wandKf({ tMs: 940, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.9, torsoLeanRad: -0.04, headNodRad: -0.07, weaponAngleRad: -0.66, elbowFlexRad: 1.48, wristOffsetRad: -0.42, offHandLocalX: -3.8, offHandLocalY: -16.6, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    wandKf({ tMs: 1280, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.9, torsoLeanRad: -0.03, headNodRad: -0.06, weaponAngleRad: -0.62, elbowFlexRad: 1.42, wristOffsetRad: -0.44, offHandLocalX: -3.7, offHandLocalY: -16.5, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    wandKf({ tMs: 1580, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.0, torsoLeanRad: 0.03, headNodRad: -0.01, weaponAngleRad: -0.54, elbowFlexRad: 1.18, wristOffsetRad: -0.5, offHandLocalX: -3.5, offHandLocalY: -16.3, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    wandIdleAnchorKf(WAND_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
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
