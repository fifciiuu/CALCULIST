import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const GREATSWORD_IDLE_ANGLE_RAD = -3.4;
export const GREATSWORD_VICTORY_DURATION_MS = 2300;
export const GREATSWORD_BACKLASH_DURATION_MS = 780;
export const GREATSWORD_CRIT_GUARD_START_MS = 1350;
export const GREATSWORD_CRIT_GUARD_DURATION_MS = 160;
export const GREATSWORD_VICTORY_PLANT_X = 18;
export const GREATSWORD_VICTORY_PLANT_Y = -26.5;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_SH_Y = 1.2;

interface GreatswordKeyInput {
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
  readonly gripOffDist: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowFloorBurial?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics keyframe builder locking lead forearm within <= 0.22 rad of weaponAngleRad
function gsKf(k: GreatswordKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const foreAxis = k.weaponAngleRad - (k.wristOffsetRad ?? 0);
  const foreAng = Math.PI * 0.5 - foreAxis;
  const rawShAng = foreAng - k.elbowFlexRad;
  const shAng = rawShAng > 2.38 ? 2.38 : rawShAng < -1.8 ? -1.8 : rawShAng;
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
    gripOffDist: k.gripOffDist,
    handSlide: 0,
    perspectiveState: k.perspectiveState,
    trailActive: k.trailActive,
    allowFloorContact: k.allowFloorBurial === true,
    allowFloorBurial: k.allowFloorBurial === true,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

export const GREATSWORD_IDLE_CLIP: WeaponAnimClip = {
  id: 'greatsword_idle',
  durationMs: 667,
  keyframes: [
    gsKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.25, pelvisDropPx: 3.8, torsoLeanRad: 0.21, headNodRad: 0.07, weaponAngleRad: -3.38, elbowFlexRad: 2.36, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.52 }),
    gsKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 4.1, torsoLeanRad: 0.22, headNodRad: 0.08, weaponAngleRad: -3.37, elbowFlexRad: 2.35, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.32 }),
    gsKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 3.4, torsoLeanRad: 0.19, headNodRad: 0.06, weaponAngleRad: -3.39, elbowFlexRad: 2.37, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    gsKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_NORMAL_CLIP: WeaponAnimClip = {
  id: 'greatsword_normal',
  verdictKey: 'normal',
  durationMs: 1900,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 440, laneT: 0, easing: 'easeInQuad' },
      { tMs: 720, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 1180, laneT: 1, easing: 'linear' },
      { tMs: 1760, laneT: 0, yOffsetPx: -11, easing: 'easeOutQuad' },
      { tMs: 1900, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    gsKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 220, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 3.8, torsoLeanRad: 0.24, headNodRad: 0.08, weaponAngleRad: -3.32, elbowFlexRad: 2.3, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.8 }),
    gsKf({ tMs: 440, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 3.9, torsoLeanRad: 0.26, headNodRad: 0.08, weaponAngleRad: -3.2, elbowFlexRad: 2.2, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.6 }),
    gsKf({ tMs: 580, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.6, torsoLeanRad: 0.2, headNodRad: 0.06, weaponAngleRad: -2.92, elbowFlexRad: 1.94, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.4 }),
    gsKf({ tMs: 660, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 3.2, torsoLeanRad: 0.1, headNodRad: 0.02, weaponAngleRad: -2.52, elbowFlexRad: 1.56, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.4 }),
    gsKf({ tMs: 720, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.8, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -2.1, elbowFlexRad: 1.24, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.1 }),
    gsKf({ tMs: 785, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.4, pelvisDropPx: 2.6, torsoLeanRad: -0.12, headNodRad: -0.04, weaponAngleRad: -1.72, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'overhead_hoist', trailActive: false, clothSwayBias: 1.8 }),
    gsKf({ tMs: 825, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 2.8, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -0.96, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -0.4 }),
    gsKf({ tMs: 855, phase: 'swingArc', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.34, elbowFlexRad: 0.38, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -1.9 }),
    gsKf({ tMs: 880, phase: 'contact', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 3.6, torsoLeanRad: 0.34, headNodRad: 0.1, weaponAngleRad: 0.04, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -2.8 }),
    gsKf({ tMs: 1010, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.6, pelvisDropPx: 4.1, torsoLeanRad: 0.36, headNodRad: 0.12, weaponAngleRad: 0.14, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'horizontal_forehand', trailActive: false, clothSwayBias: -2.2 }),
    gsKf({ tMs: 1090, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.2, pelvisDropPx: 3.9, torsoLeanRad: 0.33, headNodRad: 0.1, weaponAngleRad: 0.12, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.6 }),
    gsKf({ tMs: 1150, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 3.0, pelvisDropPx: 3.4, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.24, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.6 }),
    gsKf({ tMs: 1210, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 3.0, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: -0.78, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.3 }),
    gsKf({ tMs: 1390, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.8, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -1.68, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.2 }),
    gsKf({ tMs: 1620, phase: 'backHop', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -2.72, elbowFlexRad: 1.76, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.4 }),
    gsKf({ tMs: 1780, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 3.4, torsoLeanRad: 0.2, headNodRad: 0.06, weaponAngleRad: -3.26, elbowFlexRad: 2.26, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gsKf({ tMs: 1900, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_CRIT_CLIP: WeaponAnimClip = {
  id: 'greatsword_crit',
  verdictKey: 'crit',
  durationMs: 3290,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: GREATSWORD_CRIT_GUARD_START_MS,
      durationMs: GREATSWORD_CRIT_GUARD_DURATION_MS,
      kind: 'desperate_guard_break',
      pressForce: 1.65,
      targetSocket: 'overhead',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 400, laneT: 0, easing: 'easeInQuad' },
      { tMs: 680, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 2490, laneT: 1, easing: 'linear' },
      { tMs: 3130, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 3290, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    gsKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 200, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 3.8, torsoLeanRad: 0.24, headNodRad: 0.08, weaponAngleRad: -3.3, elbowFlexRad: 2.28, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.9 }),
    gsKf({ tMs: 400, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 3.9, torsoLeanRad: 0.26, headNodRad: 0.08, weaponAngleRad: -3.16, elbowFlexRad: 2.16, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.7 }),
    gsKf({ tMs: 540, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.5, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: -2.84, elbowFlexRad: 1.86, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.3 }),
    gsKf({ tMs: 620, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 3.1, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -2.42, elbowFlexRad: 1.48, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.3 }),
    gsKf({ tMs: 680, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.8, pelvisDropPx: 2.8, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -2.02, elbowFlexRad: 1.16, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.2 }),
    gsKf({ tMs: 745, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 2.7, torsoLeanRad: -0.1, headNodRad: -0.04, weaponAngleRad: -1.66, elbowFlexRad: 0.78, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'horizontal_forehand', trailActive: false, clothSwayBias: 1.6 }),
    gsKf({ tMs: 795, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.4, pelvisDropPx: 3.0, torsoLeanRad: 0.12, headNodRad: 0.03, weaponAngleRad: -0.78, elbowFlexRad: 0.36, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -0.8 }),
    gsKf({ tMs: 840, phase: 'contact', easing: 'linear', rootOffsetX: 4.4, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.07, weaponAngleRad: 0.02, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -2.6 }),
    gsKf({ tMs: 895, phase: 'contact', easing: 'linear', rootOffsetX: 3.8, pelvisDropPx: 3.1, torsoLeanRad: 0.22, headNodRad: 0.05, weaponAngleRad: -0.34, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'diagonal_backhand', trailActive: false, clothSwayBias: -1.8 }),
    gsKf({ tMs: 950, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.2, pelvisDropPx: 2.9, torsoLeanRad: 0.16, headNodRad: 0.03, weaponAngleRad: -0.68, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'diagonal_backhand', trailActive: false, clothSwayBias: -1.2 }),
    gsKf({ tMs: 1010, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 2.6, torsoLeanRad: 0.08, headNodRad: 0.0, weaponAngleRad: -0.82, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'diagonal_backhand', trailActive: false, clothSwayBias: -0.2 }),
    gsKf({ tMs: 1120, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.2, torsoLeanRad: -0.06, headNodRad: -0.04, weaponAngleRad: -1.48, elbowFlexRad: 0.62, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'overhead_hoist', trailActive: false, clothSwayBias: 1.1 }),
    gsKf({ tMs: 1320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 1.8, torsoLeanRad: -0.12, headNodRad: -0.06, weaponAngleRad: -1.86, elbowFlexRad: 1.0, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'overhead_hoist', trailActive: false, clothSwayBias: 1.8 }),
    gsKf({ tMs: 1350, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: 0.4, pelvisDropPx: 2.1, torsoLeanRad: 0.02, headNodRad: -0.02, weaponAngleRad: -1.68, elbowFlexRad: 0.8, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'overhead_hoist', trailActive: false, clothSwayBias: 1.4 }),
    gsKf({ tMs: 1390, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 2.5, torsoLeanRad: 0.12, headNodRad: 0.02, weaponAngleRad: -1.08, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: true, clothSwayBias: -0.4 }),
    gsKf({ tMs: 1430, phase: 'swingArc', easing: 'linear', rootOffsetX: 3.4, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.44, elbowFlexRad: 0.32, wristOffsetRad: 0, gripOffDist: -7.0, perspectiveState: 'profile', trailActive: true, clothSwayBias: -1.6 }),
    gsKf({ tMs: 1465, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.5, pelvisDropPx: 3.9, torsoLeanRad: 0.33, headNodRad: 0.1, weaponAngleRad: 0.2, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: true, clothSwayBias: -2.4 }),
    gsKf({ tMs: 1500, phase: 'contact', easing: 'linear', rootOffsetX: 5.2, pelvisDropPx: 4.6, torsoLeanRad: 0.38, headNodRad: 0.14, weaponAngleRad: 0.8, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: true, allowFloorBurial: true, clothSwayBias: -3.0 }),
    gsKf({ tMs: 2060, phase: 'followThrough', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 4.6, torsoLeanRad: 0.38, headNodRad: 0.14, weaponAngleRad: 0.8, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -1.8 }),
    gsKf({ tMs: 2150, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.2, pelvisDropPx: 4.2, torsoLeanRad: 0.3, headNodRad: 0.1, weaponAngleRad: 0.62, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -1.0 }),
    gsKf({ tMs: 2220, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 3.2, pelvisDropPx: 3.5, torsoLeanRad: 0.22, headNodRad: 0.07, weaponAngleRad: 0.18, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.2 }),
    gsKf({ tMs: 2290, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 2.4, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.22, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    gsKf({ tMs: 2390, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 2.9, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -0.7, elbowFlexRad: 0.28, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8 }),
    gsKf({ tMs: 2490, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.8, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -1.16, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -7.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 2630, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 2.8, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -1.72, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.7 }),
    gsKf({ tMs: 2770, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.8, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -2.28, elbowFlexRad: 1.36, wristOffsetRad: -0.02, gripOffDist: -9.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.3 }),
    gsKf({ tMs: 3060, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 3.2, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: -3.14, elbowFlexRad: 2.16, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 3290, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_GRAZE_CLIP: WeaponAnimClip = {
  id: 'greatsword_graze',
  verdictKey: 'graze',
  durationMs: 1390,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gsKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 200, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 3.6, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: -3.26, elbowFlexRad: 2.26, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.9 }),
    gsKf({ tMs: 320, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 3.6, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: -3.1, elbowFlexRad: 2.12, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.4 }),
    gsKf({ tMs: 425, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 3.2, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -2.64, elbowFlexRad: 1.68, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.0 }),
    gsKf({ tMs: 530, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.2, pelvisDropPx: 2.9, torsoLeanRad: 0.02, headNodRad: 0.0, weaponAngleRad: -1.96, elbowFlexRad: 1.1, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    gsKf({ tMs: 595, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: -0.84, elbowFlexRad: 0.36, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -1.0 }),
    gsKf({ tMs: 650, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 3.4, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.08, weaponAngleRad: 0.02, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -1.8 }),
    gsKf({ tMs: 760, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.2, pelvisDropPx: 3.8, torsoLeanRad: 0.32, headNodRad: 0.1, weaponAngleRad: 0.12, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.4 }),
    gsKf({ tMs: 830, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.8, pelvisDropPx: 3.6, torsoLeanRad: 0.28, headNodRad: 0.08, weaponAngleRad: 0.1, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.0 }),
    gsKf({ tMs: 890, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 3.2, torsoLeanRad: 0.2, headNodRad: 0.05, weaponAngleRad: -0.3, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.2 }),
    gsKf({ tMs: 950, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.92, elbowFlexRad: 0.3, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.5 }),
    gsKf({ tMs: 1050, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -1.72, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.3 }),
    gsKf({ tMs: 1140, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.9, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -2.52, elbowFlexRad: 1.56, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.9 }),
    gsKf({ tMs: 1265, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 3.1, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -3.02, elbowFlexRad: 2.04, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    gsKf({ tMs: 1390, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_WHIFF_CLIP: WeaponAnimClip = {
  id: 'greatsword_whiff',
  verdictKey: 'whiff',
  durationMs: 1350,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gsKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 180, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 3.6, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: -3.26, elbowFlexRad: 2.26, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.9 }),
    gsKf({ tMs: 300, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 3.6, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: -3.08, elbowFlexRad: 2.1, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.4 }),
    gsKf({ tMs: 390, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 3.2, torsoLeanRad: 0.12, headNodRad: 0.03, weaponAngleRad: -2.6, elbowFlexRad: 1.64, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.8 }),
    gsKf({ tMs: 480, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.4, pelvisDropPx: 2.8, torsoLeanRad: -0.04, headNodRad: -0.02, weaponAngleRad: -1.98, elbowFlexRad: 1.12, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 515, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.9, pelvisDropPx: 2.9, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -1.4, elbowFlexRad: 0.6, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: true, clothSwayBias: -0.2 }),
    gsKf({ tMs: 550, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 3.1, torsoLeanRad: 0.2, headNodRad: 0.06, weaponAngleRad: -0.78, elbowFlexRad: 0.3, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -1.4 }),
    gsKf({ tMs: 582, phase: 'swingArc', easing: 'linear', rootOffsetX: 3.8, pelvisDropPx: 3.5, torsoLeanRad: 0.28, headNodRad: 0.09, weaponAngleRad: -0.34, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -2.1 }),
    gsKf({ tMs: 615, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 3.9, torsoLeanRad: 0.36, headNodRad: 0.12, weaponAngleRad: 0.1, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -2.7 }),
    gsKf({ tMs: 730, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 5.4, pelvisDropPx: 4.5, torsoLeanRad: 0.4, headNodRad: 0.15, weaponAngleRad: 0.16, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.4 }),
    gsKf({ tMs: 800, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.6, pelvisDropPx: 4.1, torsoLeanRad: 0.34, headNodRad: 0.11, weaponAngleRad: 0.14, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.6 }),
    gsKf({ tMs: 860, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.8, pelvisDropPx: 3.5, torsoLeanRad: 0.24, headNodRad: 0.07, weaponAngleRad: -0.24, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -0.4 }),
    gsKf({ tMs: 930, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -0.9, elbowFlexRad: 0.3, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    gsKf({ tMs: 1030, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: -1.72, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.4 }),
    gsKf({ tMs: 1120, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.9, torsoLeanRad: 0.12, headNodRad: 0.04, weaponAngleRad: -2.54, elbowFlexRad: 1.58, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.0 }),
    gsKf({ tMs: 1235, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 3.1, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: -3.02, elbowFlexRad: 2.04, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 1350, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'greatsword_backlash',
  verdictKey: 'backlash',
  durationMs: GREATSWORD_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'greatsword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gsKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 160, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.6, torsoLeanRad: 0.02, headNodRad: -0.04, weaponAngleRad: -3.22, elbowFlexRad: 2.22, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 4.5, torsoLeanRad: -0.18, headNodRad: -0.2, weaponAngleRad: -3.12, elbowFlexRad: 2.12, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 2.4 }),
    gsKf({ tMs: 440, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 4.0, torsoLeanRad: -0.1, headNodRad: -0.12, weaponAngleRad: -3.24, elbowFlexRad: 2.24, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 1.7 }),
    gsKf({ tMs: 620, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: 0.1, headNodRad: 0.0, weaponAngleRad: -3.34, elbowFlexRad: 2.32, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gsKf({ tMs: GREATSWORD_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'greatsword_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: GREATSWORD_VICTORY_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'greatsword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: 450,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'greatsword',
        worldX: GREATSWORD_VICTORY_PLANT_X,
        worldY: GREATSWORD_VICTORY_PLANT_Y,
        angleRad: Math.PI * 0.5,
        buriedDepthPx: 11.5,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
    { tMs: 1500, mainSlot: 'greatsword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
  ],
  keyframes: [
    gsKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.25 }),
    gsKf({ tMs: 40, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 2.8, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -3.02, elbowFlexRad: 2.02, wristOffsetRad: -0.04, gripOffDist: -9.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.4 }),
    gsKf({ tMs: 80, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 2.6, torsoLeanRad: 0.08, headNodRad: 0.02, weaponAngleRad: -2.62, elbowFlexRad: 1.66, wristOffsetRad: -0.02, gripOffDist: -9.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    gsKf({ tMs: 160, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 2.5, pelvisDropPx: 2.2, torsoLeanRad: -0.02, headNodRad: -0.02, weaponAngleRad: -1.82, elbowFlexRad: 0.94, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'overhead_hoist', trailActive: false, clothSwayBias: 0.9 }),
    gsKf({ tMs: 220, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.5, pelvisDropPx: 2.3, torsoLeanRad: 0.08, headNodRad: 0.01, weaponAngleRad: -1.04, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -7.8, perspectiveState: 'profile', trailActive: true, clothSwayBias: -0.1 }),
    gsKf({ tMs: 250, phase: 'swingArc', easing: 'linear', rootOffsetX: 5.5, pelvisDropPx: 2.35, torsoLeanRad: 0.12, headNodRad: 0.02, weaponAngleRad: -0.64, elbowFlexRad: 0.28, wristOffsetRad: 0, gripOffDist: -7.0, perspectiveState: 'profile', trailActive: true, clothSwayBias: -0.6 }),
    gsKf({ tMs: 280, phase: 'swingArc', easing: 'linear', rootOffsetX: 6.5, pelvisDropPx: 2.4, torsoLeanRad: 0.16, headNodRad: 0.04, weaponAngleRad: -0.25, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: true, clothSwayBias: -1.0 }),
    gsKf({ tMs: 320, phase: 'swingArc', easing: 'linear', rootOffsetX: 9.0, pelvisDropPx: 2.7, torsoLeanRad: 0.22, headNodRad: 0.06, weaponAngleRad: 0.3, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: true, clothSwayBias: -1.3 }),
    gsKf({ tMs: 360, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 11.5, pelvisDropPx: 3.0, torsoLeanRad: 0.26, headNodRad: 0.08, weaponAngleRad: 0.85, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: true, allowFloorBurial: true, clothSwayBias: -1.6 }),
    gsKf({ tMs: 405, phase: 'contact', easing: 'linear', rootOffsetX: 14.0, pelvisDropPx: 3.2, torsoLeanRad: 0.27, headNodRad: 0.09, weaponAngleRad: 1.18, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -7.6, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -1.4 }),
    gsKf({ tMs: 450, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 16.5, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.1, weaponAngleRad: 1.52, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -1.2 }),
    gsKf({ tMs: 490, phase: 'followThrough', easing: 'linear', rootOffsetX: 11.0, pelvisDropPx: 2.8, torsoLeanRad: 0.2, headNodRad: 0.08, weaponAngleRad: 1.12, elbowFlexRad: 0.38, wristOffsetRad: 0, gripOffDist: -7.8, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.7 }),
    gsKf({ tMs: 525, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 5.5, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.06, weaponAngleRad: 0.72, elbowFlexRad: 0.56, wristOffsetRad: 0, gripOffDist: -7.6, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.3 }),
    gsKf({ tMs: 562, phase: 'followThrough', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 1.7, torsoLeanRad: 0.09, headNodRad: 0.05, weaponAngleRad: 0.38, elbowFlexRad: 0.84, wristOffsetRad: 0, gripOffDist: -7.5, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.1 }),
    gsKf({ tMs: 600, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -4.0, pelvisDropPx: 1.2, torsoLeanRad: 0.04, headNodRad: 0.04, weaponAngleRad: 0.08, elbowFlexRad: 1.12, wristOffsetRad: 0, gripOffDist: -7.5, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.4 }),
    gsKf({ tMs: 720, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -4.2, pelvisDropPx: 1.5, torsoLeanRad: 0.06, headNodRad: 0.06, weaponAngleRad: -0.04, elbowFlexRad: 1.28, wristOffsetRad: 0, gripOffDist: -6.5, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.2 }),
    gsKf({ tMs: 900, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -4.0, pelvisDropPx: 1.1, torsoLeanRad: 0.03, headNodRad: 0.02, weaponAngleRad: 0.14, elbowFlexRad: 1.04, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.5 }),
    gsKf({ tMs: 1080, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: -4.2, pelvisDropPx: 1.5, torsoLeanRad: 0.06, headNodRad: 0.06, weaponAngleRad: -0.06, elbowFlexRad: 1.32, wristOffsetRad: 0, gripOffDist: -6.5, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.2 }),
    gsKf({ tMs: 1200, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 1.9, torsoLeanRad: 0.12, headNodRad: 0.06, weaponAngleRad: 0.28, elbowFlexRad: 0.68, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.1 }),
    gsKf({ tMs: 1275, phase: 'anticipation', easing: 'linear', rootOffsetX: 4.5, pelvisDropPx: 2.3, torsoLeanRad: 0.16, headNodRad: 0.06, weaponAngleRad: 0.58, elbowFlexRad: 0.48, wristOffsetRad: 0, gripOffDist: -7.4, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.35 }),
    gsKf({ tMs: 1350, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 8.5, pelvisDropPx: 2.7, torsoLeanRad: 0.2, headNodRad: 0.07, weaponAngleRad: 0.88, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -7.6, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.6 }),
    gsKf({ tMs: 1425, phase: 'anticipation', easing: 'linear', rootOffsetX: 12.5, pelvisDropPx: 3.0, torsoLeanRad: 0.24, headNodRad: 0.08, weaponAngleRad: 1.2, elbowFlexRad: 0.28, wristOffsetRad: 0, gripOffDist: -7.8, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.7 }),
    gsKf({ tMs: 1500, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 16.5, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.1, weaponAngleRad: 1.52, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.8 }),
    gsKf({ tMs: 1590, phase: 'anticipation', easing: 'linear', rootOffsetX: 14.5, pelvisDropPx: 3.8, torsoLeanRad: 0.22, headNodRad: 0.08, weaponAngleRad: 1.38, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: -0.4 }),
    gsKf({ tMs: 1650, phase: 'swingArc', easing: 'linear', rootOffsetX: 8.8, pelvisDropPx: 3.3, torsoLeanRad: 0.16, headNodRad: 0.05, weaponAngleRad: 0.84, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -7.2, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.1 }),
    gsKf({ tMs: 1705, phase: 'swingArc', easing: 'linear', rootOffsetX: 6.8, pelvisDropPx: 2.9, torsoLeanRad: 0.1, headNodRad: 0.03, weaponAngleRad: 0.34, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.4, perspectiveState: 'profile', trailActive: false, allowFloorBurial: true, clothSwayBias: 0.5 }),
    gsKf({ tMs: 1760, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 5.0, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: 0.12, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.9 }),
    gsKf({ tMs: 1810, phase: 'land', easing: 'linear', rootOffsetX: 4.0, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: -0.22, elbowFlexRad: 0.24, wristOffsetRad: 0, gripOffDist: -6.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.95 }),
    gsKf({ tMs: 1860, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 3.0, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: -0.62, elbowFlexRad: 0.26, wristOffsetRad: 0, gripOffDist: -7.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.0 }),
    gsKf({ tMs: 1910, phase: 'land', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: -1.02, elbowFlexRad: 0.34, wristOffsetRad: 0, gripOffDist: -7.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.05 }),
    gsKf({ tMs: 1960, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: -1.42, elbowFlexRad: 0.6, wristOffsetRad: 0, gripOffDist: -8.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.1 }),
    gsKf({ tMs: 2050, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.9, pelvisDropPx: 2.7, torsoLeanRad: 0.09, headNodRad: 0.02, weaponAngleRad: -2.14, elbowFlexRad: 1.24, wristOffsetRad: -0.02, gripOffDist: -8.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8 }),
    gsKf({ tMs: 2140, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: -2.86, elbowFlexRad: 1.88, wristOffsetRad: -0.04, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.6 }),
    gsKf({ tMs: GREATSWORD_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: 0.18, headNodRad: 0.05, weaponAngleRad: GREATSWORD_IDLE_ANGLE_RAD, elbowFlexRad: 2.38, wristOffsetRad: -0.06, gripOffDist: -10.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.25 }),
  ],
};

export const GREATSWORD_CLIP_SET = {
  idle: GREATSWORD_IDLE_CLIP,
  normal: GREATSWORD_NORMAL_CLIP,
  crit: GREATSWORD_CRIT_CLIP,
  graze: GREATSWORD_GRAZE_CLIP,
  whiff: GREATSWORD_WHIFF_CLIP,
  victory_flourish: GREATSWORD_VICTORY_FLOURISH_CLIP,
} as const;
