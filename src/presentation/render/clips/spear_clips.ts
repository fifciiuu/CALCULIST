import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const SPEAR_IDLE_ANGLE_RAD = -0.26;
export const SPEAR_NORMAL_THRUST_ANGLE_RAD = -0.04;
export const SPEAR_CRIT_HIT1_LOW_ANGLE_RAD = 0.08;
export const SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD = -0.08;
export const SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD = -0.04;
export const SPEAR_CRIT_SIDESTEP_START_MS = 990;
export const SPEAR_CRIT_SIDESTEP_DURATION_MS = 120;
export const SPEAR_VICTORY_DURATION_MS = 1850;
export const SPEAR_VICTORY_PLANT_MS = 620;
export const SPEAR_VICTORY_PLANT_ANGLE_RAD = -1.42;
export const SPEAR_BACKLASH_DURATION_MS = 780;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_SH_Y = 1.2;
const SPEAR_GUIDE_BASE_DIST = 11.0;

interface SpearKeyInput {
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
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics polearm builder locking rear hand_main forearm within <= 0.22 rad of shaft axis
function spearKf(k: SpearKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const foreAxis = k.weaponAngleRad - (k.wristOffsetRad ?? 0);
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.35 ? 2.35 : rawShAng < -1.75 ? -1.75 : rawShAng;
  const effForeAng = shAng + k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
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
    weaponAngleRad: k.weaponAngleRad,
    gripMainDist: 0,
    gripOffDist: SPEAR_GUIDE_BASE_DIST,
    handSlide: k.handSlide,
    perspectiveState: k.perspectiveState,
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

export const SPEAR_IDLE_CLIP: WeaponAnimClip = {
  id: 'spear_idle',
  durationMs: 667,
  keyframes: [
    spearKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.25, pelvisDropPx: 2.5, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -0.24, elbowFlexRad: 1.7, handSlide: 0.3, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.48 }),
    spearKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 2.8, torsoLeanRad: 0.17, headNodRad: 0.06, weaponAngleRad: -0.23, elbowFlexRad: 1.68, handSlide: 0.4, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.26 }),
    spearKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 2.3, torsoLeanRad: 0.15, headNodRad: 0.04, weaponAngleRad: -0.25, elbowFlexRad: 1.7, handSlide: 0.15, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.1 }),
    spearKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_NORMAL_CLIP: WeaponAnimClip = {
  id: 'spear_normal',
  verdictKey: 'normal',
  durationMs: 1350,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 140, laneT: 0, easing: 'easeInQuad' },
      { tMs: 390, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 750, laneT: 1, easing: 'linear' },
      { tMs: 1210, laneT: 0, yOffsetPx: -11, easing: 'easeOutQuad' },
      { tMs: 1350, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    spearKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 3.1, torsoLeanRad: 0.26, headNodRad: 0.07, weaponAngleRad: -0.22, elbowFlexRad: 1.66, handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.3 }),
    spearKf({ tMs: 302, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.08, weaponAngleRad: -0.17, elbowFlexRad: 1.76, handSlide: 1.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.9 }),
    spearKf({ tMs: 350, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.1, elbowFlexRad: 1.96, handSlide: 2.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.8 }),
    spearKf({ tMs: 390, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.4, pelvisDropPx: 2.7, torsoLeanRad: 0.02, headNodRad: 0.0, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.12, handSlide: 3.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8 }),
    spearKf({ tMs: 478, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.0, pelvisDropPx: 3.0, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.18, handSlide: 4.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.3 }),
    spearKf({ tMs: 496, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.8, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 1.12, handSlide: 0.4, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.2 }),
    spearKf({ tMs: 510, phase: 'contact', easing: 'linear', rootOffsetX: 5.2, pelvisDropPx: 3.1, torsoLeanRad: 0.32, headNodRad: 0.08, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.28, handSlide: -3.0, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.6 }),
    spearKf({ tMs: 568, phase: 'contact', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 3.1, torsoLeanRad: 0.31, headNodRad: 0.08, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.3, handSlide: -2.8, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.2 }),
    spearKf({ tMs: 582, phase: 'followThrough', easing: 'linear', rootOffsetX: 4.5, pelvisDropPx: 3.0, torsoLeanRad: 0.28, headNodRad: 0.07, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.44, handSlide: -2.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.5 }),
    spearKf({ tMs: 665, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 2.6, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.12, elbowFlexRad: 1.54, handSlide: 2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 750, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.8, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.18, elbowFlexRad: 1.72, handSlide: 1.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 960, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.22, elbowFlexRad: 1.78, handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.0 }),
    spearKf({ tMs: 1180, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -0.25, elbowFlexRad: 1.74, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.8 }),
    spearKf({ tMs: 1350, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_CRIT_CLIP: WeaponAnimClip = {
  id: 'spear_crit',
  verdictKey: 'crit',
  durationMs: 2050,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: SPEAR_CRIT_SIDESTEP_START_MS,
      durationMs: SPEAR_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      pressForce: 1.25,
      targetSocket: 'weaponContactSocket',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 140, laneT: 0, easing: 'easeInQuad' },
      { tMs: 380, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 1470, laneT: 1, easing: 'linear' },
      { tMs: 1920, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 2050, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    spearKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 3.0, torsoLeanRad: 0.26, headNodRad: 0.07, weaponAngleRad: -0.2, elbowFlexRad: 1.66, handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.3 }),
    spearKf({ tMs: 296, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.08, weaponAngleRad: -0.12, elbowFlexRad: 1.78, handSlide: 1.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.8 }),
    spearKf({ tMs: 344, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.1, pelvisDropPx: 3.0, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -0.02, elbowFlexRad: 1.98, handSlide: 3.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.6 }),
    spearKf({ tMs: 380, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.2, pelvisDropPx: 3.1, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD, elbowFlexRad: 2.1, handSlide: 3.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: 465, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.6, pelvisDropPx: 3.3, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD, elbowFlexRad: 2.14, handSlide: 4.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 478, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.2, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD, elbowFlexRad: 1.15, handSlide: 0.4, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.2 }),
    spearKf({ tMs: 490, phase: 'contact', easing: 'linear', rootOffsetX: 4.4, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.08, weaponAngleRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD, elbowFlexRad: 0.32, handSlide: -2.6, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.2 }),
    spearKf({ tMs: 536, phase: 'contact', easing: 'linear', rootOffsetX: 4.2, pelvisDropPx: 3.3, torsoLeanRad: 0.29, headNodRad: 0.08, weaponAngleRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD, elbowFlexRad: 0.35, handSlide: -2.4, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.9 }),
    spearKf({ tMs: 548, phase: 'anticipation', easing: 'linear', rootOffsetX: 2.8, pelvisDropPx: 3.0, torsoLeanRad: 0.2, headNodRad: 0.05, weaponAngleRad: 0.02, elbowFlexRad: 0.96, handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.6 }),
    spearKf({ tMs: 604, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 2.5, torsoLeanRad: 0.0, headNodRad: -0.01, weaponAngleRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD, elbowFlexRad: 2.08, handSlide: 3.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 626, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.6, pelvisDropPx: 2.5, torsoLeanRad: -0.02, headNodRad: -0.02, weaponAngleRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD, elbowFlexRad: 2.1, handSlide: 4.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    spearKf({ tMs: 638, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD, elbowFlexRad: 1.1, handSlide: 0.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.2 }),
    spearKf({ tMs: 650, phase: 'contact', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 2.8, torsoLeanRad: 0.28, headNodRad: 0.07, weaponAngleRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD, elbowFlexRad: 0.28, handSlide: -2.8, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.4 }),
    spearKf({ tMs: 696, phase: 'contact', easing: 'linear', rootOffsetX: 4.6, pelvisDropPx: 2.8, torsoLeanRad: 0.27, headNodRad: 0.07, weaponAngleRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD, elbowFlexRad: 0.32, handSlide: -2.6, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.0 }),
    spearKf({ tMs: 710, phase: 'anticipation', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 2.8, torsoLeanRad: 0.18, headNodRad: 0.04, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 0.98, handSlide: 0.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.5 }),
    spearKf({ tMs: 825, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -3.2, pelvisDropPx: 3.6, torsoLeanRad: -0.1, headNodRad: -0.04, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 2.2, handSlide: 4.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.9 }),
    spearKf({ tMs: 990, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -3.8, pelvisDropPx: 3.9, torsoLeanRad: -0.14, headNodRad: -0.05, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 2.24, handSlide: 5.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.3 }),
    spearKf({ tMs: 1082, phase: 'anticipation', easing: 'linear', rootOffsetX: -3.6, pelvisDropPx: 4.0, torsoLeanRad: -0.12, headNodRad: -0.04, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 2.22, handSlide: 4.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.1 }),
    spearKf({ tMs: 1096, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.4, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 1.06, handSlide: 0.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.4 }),
    spearKf({ tMs: 1110, phase: 'contact', easing: 'linear', rootOffsetX: 6.8, pelvisDropPx: 3.3, torsoLeanRad: 0.36, headNodRad: 0.1, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 0.18, handSlide: -3.4, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -3.2 }),
    spearKf({ tMs: 1190, phase: 'contact', easing: 'linear', rootOffsetX: 6.6, pelvisDropPx: 3.3, torsoLeanRad: 0.35, headNodRad: 0.1, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 0.22, handSlide: -3.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.8 }),
    spearKf({ tMs: 1205, phase: 'followThrough', easing: 'linear', rootOffsetX: 5.8, pelvisDropPx: 3.2, torsoLeanRad: 0.3, headNodRad: 0.08, weaponAngleRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD, elbowFlexRad: 0.44, handSlide: -2.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.0 }),
    spearKf({ tMs: 1340, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 2.7, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.14, elbowFlexRad: 1.56, handSlide: 2.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.3 }),
    spearKf({ tMs: 1470, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.9, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.2, elbowFlexRad: 1.74, handSlide: 1.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    spearKf({ tMs: 1690, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.24, elbowFlexRad: 1.78, handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.2 }),
    spearKf({ tMs: 1900, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -0.25, elbowFlexRad: 1.74, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.8 }),
    spearKf({ tMs: 2050, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_GRAZE_CLIP: WeaponAnimClip = {
  id: 'spear_graze',
  verdictKey: 'graze',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    spearKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.22, elbowFlexRad: 1.66, handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.1 }),
    spearKf({ tMs: 276, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 3.1, torsoLeanRad: 0.26, headNodRad: 0.07, weaponAngleRad: -0.15, elbowFlexRad: 1.78, handSlide: 1.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.5 }),
    spearKf({ tMs: 350, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.0, pelvisDropPx: 2.8, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.1, handSlide: 3.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: 432, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 2.9, torsoLeanRad: 0.0, headNodRad: 0.0, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.14, handSlide: 3.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 446, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 2.9, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 1.14, handSlide: 0.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -0.9 }),
    spearKf({ tMs: 460, phase: 'contact', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 3.1, torsoLeanRad: 0.3, headNodRad: 0.08, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.28, handSlide: -2.8, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.9 }),
    spearKf({ tMs: 510, phase: 'contact', easing: 'linear', rootOffsetX: 2.8, pelvisDropPx: 3.1, torsoLeanRad: 0.28, headNodRad: 0.08, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.32, handSlide: -2.4, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.5 }),
    spearKf({ tMs: 525, phase: 'followThrough', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.9, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.56, handSlide: -1.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.9 }),
    spearKf({ tMs: 630, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.7, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -0.18, elbowFlexRad: 1.72, handSlide: 1.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.7 }),
    spearKf({ tMs: 850, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.23, elbowFlexRad: 1.76, handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.8 }),
    spearKf({ tMs: 1015, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.4, torsoLeanRad: 0.15, headNodRad: 0.04, weaponAngleRad: -0.25, elbowFlexRad: 1.74, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    spearKf({ tMs: 1150, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_WHIFF_CLIP: WeaponAnimClip = {
  id: 'spear_whiff',
  verdictKey: 'whiff',
  durationMs: 1130,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    spearKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.22, elbowFlexRad: 1.66, handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.1 }),
    spearKf({ tMs: 260, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 3.1, torsoLeanRad: 0.26, headNodRad: 0.07, weaponAngleRad: -0.15, elbowFlexRad: 1.78, handSlide: 1.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.5 }),
    spearKf({ tMs: 325, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.1, pelvisDropPx: 2.8, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.1, handSlide: 3.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: 398, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.5, pelvisDropPx: 2.9, torsoLeanRad: 0.0, headNodRad: 0.0, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 2.14, handSlide: 3.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 416, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 3.1, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 1.02, handSlide: -0.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.4 }),
    spearKf({ tMs: 438, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.8, pelvisDropPx: 3.8, torsoLeanRad: 0.36, headNodRad: 0.11, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.22, handSlide: -3.2, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.6 }),
    spearKf({ tMs: 502, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 6.2, pelvisDropPx: 4.3, torsoLeanRad: 0.38, headNodRad: 0.13, weaponAngleRad: SPEAR_NORMAL_THRUST_ANGLE_RAD, elbowFlexRad: 0.32, handSlide: -2.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.1 }),
    spearKf({ tMs: 610, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.18, elbowFlexRad: 1.72, handSlide: 1.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: 830, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.23, elbowFlexRad: 1.76, handSlide: 0.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.8 }),
    spearKf({ tMs: 995, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.4, torsoLeanRad: 0.15, headNodRad: 0.04, weaponAngleRad: -0.25, elbowFlexRad: 1.74, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    spearKf({ tMs: 1130, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'spear_backlash',
  verdictKey: 'backlash',
  durationMs: SPEAR_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    spearKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 155, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.8, torsoLeanRad: -0.02, headNodRad: -0.05, weaponAngleRad: -0.34, elbowFlexRad: 1.82, handSlide: -1.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 1.0 }),
    spearKf({ tMs: 255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.9, torsoLeanRad: -0.2, headNodRad: -0.2, weaponAngleRad: -0.44, elbowFlexRad: 1.94, handSlide: -2.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 2.3 }),
    spearKf({ tMs: 440, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.2, torsoLeanRad: -0.1, headNodRad: -0.1, weaponAngleRad: -0.36, elbowFlexRad: 1.84, handSlide: -1.1, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 1.5 }),
    spearKf({ tMs: 620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.4, torsoLeanRad: 0.08, headNodRad: 0.0, weaponAngleRad: -0.3, elbowFlexRad: 1.76, handSlide: -0.3, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: SPEAR_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'spear_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: SPEAR_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'spear', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    spearKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, wristOffsetRad: 0.0, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.2 }),
    spearKf({ tMs: 140, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 1.8, torsoLeanRad: 0.1, headNodRad: 0.02, weaponAngleRad: -0.58, elbowFlexRad: 1.9, wristOffsetRad: -0.02, handSlide: -0.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.5 }),
    spearKf({ tMs: 280, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 1.4, torsoLeanRad: 0.04, headNodRad: -0.02, weaponAngleRad: -1.04, elbowFlexRad: 2.16, wristOffsetRad: -0.06, handSlide: -1.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8 }),
    spearKf({ tMs: 420, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 1.2, torsoLeanRad: 0.1, headNodRad: -0.02, weaponAngleRad: -1.32, elbowFlexRad: 2.28, wristOffsetRad: -0.14, handSlide: -2.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    spearKf({ tMs: 530, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 1.1, pelvisDropPx: 1.2, torsoLeanRad: 0.14, headNodRad: -0.02, weaponAngleRad: SPEAR_VICTORY_PLANT_ANGLE_RAD, elbowFlexRad: 2.32, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: SPEAR_VICTORY_PLANT_MS, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 1.2, pelvisDropPx: 4.3, torsoLeanRad: 0.18, headNodRad: 0.04, weaponAngleRad: SPEAR_VICTORY_PLANT_ANGLE_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.7 }),
    spearKf({ tMs: 730, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.1, pelvisDropPx: 4.1, torsoLeanRad: 0.17, headNodRad: 0.02, weaponAngleRad: SPEAR_VICTORY_PLANT_ANGLE_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.2 }),
    spearKf({ tMs: 1340, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 4.0, torsoLeanRad: 0.16, headNodRad: 0.01, weaponAngleRad: SPEAR_VICTORY_PLANT_ANGLE_RAD, elbowFlexRad: 2.34, wristOffsetRad: -0.18, handSlide: -2.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.25 }),
    spearKf({ tMs: 1490, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.01, weaponAngleRad: -1.2, elbowFlexRad: 2.24, wristOffsetRad: -0.1, handSlide: -2.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.4 }),
    spearKf({ tMs: 1650, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.2, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -0.72, elbowFlexRad: 1.98, wristOffsetRad: -0.04, handSlide: -1.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.3 }),
    spearKf({ tMs: SPEAR_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, wristOffsetRad: 0.0, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const SPEAR_CLIP_SET = {
  idle: SPEAR_IDLE_CLIP,
  normal: SPEAR_NORMAL_CLIP,
  crit: SPEAR_CRIT_CLIP,
  graze: SPEAR_GRAZE_CLIP,
  whiff: SPEAR_WHIFF_CLIP,
  victory_flourish: SPEAR_VICTORY_FLOURISH_CLIP,
} as const;
