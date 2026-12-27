import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const AXE_IDLE_ANGLE_RAD = -0.68;
export const AXE_VICTORY_DURATION_MS = 2000;
export const AXE_BACKLASH_DURATION_MS = 780;
export const AXE_CRIT_CLASH_START_MS = 1240;
export const AXE_CRIT_CLASH_DURATION_MS = 380;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_SH_Y = 1.2;

interface AxeKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponAngleRad: number;
  readonly elbowFlexRad: number;
  readonly gripOffDist: number;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics keyframe builder aligning lead forearm axis to weaponAngleRad (<= 0.22 rad wrist lock)
function axeKf(k: AxeKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const foreAng = Math.PI * 0.5 - k.weaponAngleRad;
  const shAng = foreAng - k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(foreAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(foreAng) * HUMANOID_FORE_ARM;
  return {
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    weaponPivotLocalX: mainX - k.rootOffsetX - Math.cos(k.weaponAngleRad) * k.handSlide,
    weaponPivotLocalY: mainY - Math.sin(k.weaponAngleRad) * k.handSlide,
    weaponAngleRad: k.weaponAngleRad,
    gripMainDist: 0,
    gripOffDist: k.gripOffDist,
    handSlide: k.handSlide,
    perspectiveState: k.perspectiveState,
    trailActive: k.trailActive,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

export const AXE_IDLE_CLIP: WeaponAnimClip = {
  id: 'axe_idle',
  durationMs: 667,
  keyframes: [
    axeKf({
      tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 2.2, torsoLeanRad: 0.1, headNodRad: 0.04,
      weaponAngleRad: -0.65, elbowFlexRad: 1.46, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.62,
    }),
    axeKf({
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 2.4, torsoLeanRad: 0.11, headNodRad: 0.05,
      weaponAngleRad: -0.64, elbowFlexRad: 1.45, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.36,
    }),
    axeKf({
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 1.9, torsoLeanRad: 0.09, headNodRad: 0.03,
      weaponAngleRad: -0.7, elbowFlexRad: 1.49, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.12,
    }),
    axeKf({
      tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_NORMAL_CLIP: WeaponAnimClip = {
  id: 'axe_normal',
  verdictKey: 'normal',
  durationMs: 1550,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 340, laneT: 0, easing: 'easeInQuad' },
      { tMs: 590, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 930, laneT: 1, easing: 'linear' },
      { tMs: 1430, laneT: 0, yOffsetPx: -11, easing: 'easeOutQuad' },
      { tMs: 1550, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    axeKf({
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 160, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponAngleRad: -0.36, elbowFlexRad: 0.84, gripOffDist: -6.8, handSlide: 3.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.9,
    }),
    axeKf({
      tMs: 270, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.26, gripOffDist: -6.4, handSlide: 0.6,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 340, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.2, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: -0.26, elbowFlexRad: 0.16, gripOffDist: -6.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    }),
    axeKf({
      tMs: 480, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.52, elbowFlexRad: 0.16, gripOffDist: -6.4, handSlide: -1.3,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 540, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 2.7, torsoLeanRad: 0.04, headNodRad: 0.01,
      weaponAngleRad: -0.88, elbowFlexRad: 0.24, gripOffDist: -7.2, handSlide: -1.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.4,
    }),
    axeKf({
      tMs: 590, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.0, pelvisDropPx: 2.5, torsoLeanRad: -0.06, headNodRad: -0.02,
      weaponAngleRad: -1.24, elbowFlexRad: 0.48, gripOffDist: -7.8, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    }),
    axeKf({
      tMs: 642, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.4, torsoLeanRad: -0.14, headNodRad: -0.05,
      weaponAngleRad: -1.46, elbowFlexRad: 0.74, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.6,
    }),
    axeKf({
      tMs: 672, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 2.5, torsoLeanRad: 0.04, headNodRad: 0.0,
      weaponAngleRad: -0.96, elbowFlexRad: 0.36, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 698, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.8, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponAngleRad: -0.38, elbowFlexRad: 0.24, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    }),
    axeKf({
      tMs: 720, phase: 'contact', easing: 'linear', rootOffsetX: 4.4, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponAngleRad: 0.14, elbowFlexRad: 0.42, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.5,
    }),
    axeKf({
      tMs: 810, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 3.9, torsoLeanRad: 0.34, headNodRad: 0.11,
      weaponAngleRad: 0.24, elbowFlexRad: 0.56, gripOffDist: -8.0, handSlide: -1.2,
      perspectiveState: 'diagonal_forehand', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    }),
    axeKf({
      tMs: 930, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 2.6, torsoLeanRad: 0.2, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.96, gripOffDist: -6.8, handSlide: 2.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.2,
    }),
    axeKf({
      tMs: 1180, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.56, elbowFlexRad: 1.34, gripOffDist: -6.8, handSlide: 3.8,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.3,
    }),
    axeKf({
      tMs: 1410, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.2, torsoLeanRad: 0.12, headNodRad: 0.04,
      weaponAngleRad: -0.62, elbowFlexRad: 1.44, gripOffDist: -6.8, handSlide: 4.1,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 1.0,
    }),
    axeKf({
      tMs: 1550, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_CRIT_CLIP: WeaponAnimClip = {
  id: 'axe_crit',
  verdictKey: 'crit',
  durationMs: 2900,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: AXE_CRIT_CLASH_START_MS,
      durationMs: AXE_CRIT_CLASH_DURATION_MS,
      kind: 'x_guard_clash',
      pressForce: 1.55,
      targetSocket: 'weaponContactSocket',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 280, laneT: 0, easing: 'easeInQuad' },
      { tMs: 540, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 2220, laneT: 1, easing: 'linear' },
      { tMs: 2770, laneT: 0, yOffsetPx: -13, easing: 'easeOutQuad' },
      { tMs: 2900, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    axeKf({
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 130, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponAngleRad: -0.36, elbowFlexRad: 0.84, gripOffDist: -6.8, handSlide: 3.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.9,
    }),
    axeKf({
      tMs: 220, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.2, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.26, gripOffDist: -6.4, handSlide: 0.6,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 280, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.2, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: -0.26, elbowFlexRad: 0.16, gripOffDist: -6.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    }),
    axeKf({
      tMs: 425, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.52, elbowFlexRad: 0.16, gripOffDist: -6.4, handSlide: -1.3,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 488, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 2.7, torsoLeanRad: 0.04, headNodRad: 0.01,
      weaponAngleRad: -0.88, elbowFlexRad: 0.24, gripOffDist: -7.2, handSlide: -1.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.4,
    }),
    axeKf({
      tMs: 540, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.0, pelvisDropPx: 2.5, torsoLeanRad: -0.06, headNodRad: -0.02,
      weaponAngleRad: -1.24, elbowFlexRad: 0.48, gripOffDist: -7.8, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    }),
    axeKf({
      tMs: 605, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.3, torsoLeanRad: -0.14, headNodRad: -0.05,
      weaponAngleRad: -1.46, elbowFlexRad: 0.74, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.6,
    }),
    axeKf({
      tMs: 636, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.6, pelvisDropPx: 2.5, torsoLeanRad: 0.04, headNodRad: 0.0,
      weaponAngleRad: -0.94, elbowFlexRad: 0.36, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 664, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.6, pelvisDropPx: 2.8, torsoLeanRad: 0.18, headNodRad: 0.05,
      weaponAngleRad: -0.4, elbowFlexRad: 0.24, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    }),
    axeKf({
      tMs: 690, phase: 'contact', easing: 'linear', rootOffsetX: 4.4, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponAngleRad: 0.14, elbowFlexRad: 0.42, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.5,
    }),
    axeKf({
      tMs: 790, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.6, pelvisDropPx: 3.8, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponAngleRad: 0.22, elbowFlexRad: 0.58, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    }),
    axeKf({
      tMs: 930, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.5, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: 0.04, elbowFlexRad: 0.56, gripOffDist: -8.0, handSlide: -1.2,
      perspectiveState: 'diagonal_backhand', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.6,
    }),
    axeKf({
      tMs: 995, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.8, pelvisDropPx: 3.0, torsoLeanRad: 0.12, headNodRad: 0.02,
      weaponAngleRad: -0.38, elbowFlexRad: 0.34, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_backhand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 1060, phase: 'contact', easing: 'linear', rootOffsetX: 4.6, pelvisDropPx: 2.4, torsoLeanRad: 0.0, headNodRad: -0.04,
      weaponAngleRad: -0.78, elbowFlexRad: 0.28, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_backhand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    }),
    axeKf({
      tMs: 1185, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.0, torsoLeanRad: -0.14, headNodRad: -0.06,
      weaponAngleRad: -1.5, elbowFlexRad: 0.78, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.7,
    }),
    axeKf({
      tMs: 1245, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.6, pelvisDropPx: 2.6, torsoLeanRad: 0.12, headNodRad: 0.04,
      weaponAngleRad: -0.78, elbowFlexRad: 0.24, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.0,
    }),
    axeKf({
      tMs: 1300, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 3.4, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.07,
      weaponAngleRad: -0.56, elbowFlexRad: 0.22, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.5,
    }),
    axeKf({
      tMs: 1580, phase: 'anticipation', easing: 'linear', rootOffsetX: 4.0, pelvisDropPx: 3.4, torsoLeanRad: 0.28, headNodRad: 0.09,
      weaponAngleRad: -0.4, elbowFlexRad: 0.24, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.9,
    }),
    axeKf({
      tMs: 1612, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 4.8, pelvisDropPx: 3.8, torsoLeanRad: 0.34, headNodRad: 0.11,
      weaponAngleRad: 0.02, elbowFlexRad: 0.36, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    }),
    axeKf({
      tMs: 1640, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.4, pelvisDropPx: 4.2, torsoLeanRad: 0.36, headNodRad: 0.12,
      weaponAngleRad: 0.2, elbowFlexRad: 0.42, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.8,
    }),
    axeKf({
      tMs: 1840, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 4.3, torsoLeanRad: 0.36, headNodRad: 0.12,
      weaponAngleRad: 0.24, elbowFlexRad: 0.56, gripOffDist: -8.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    }),
    axeKf({
      tMs: 2140, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 2.8, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.96, gripOffDist: -6.8, handSlide: 2.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.1,
    }),
    axeKf({
      tMs: 2480, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.56, elbowFlexRad: 1.34, gripOffDist: -6.8, handSlide: 3.8,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.4,
    }),
    axeKf({
      tMs: 2760, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.2, torsoLeanRad: 0.12, headNodRad: 0.04,
      weaponAngleRad: -0.62, elbowFlexRad: 1.44, gripOffDist: -6.8, handSlide: 4.1,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 1.0,
    }),
    axeKf({
      tMs: 2900, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_GRAZE_CLIP: WeaponAnimClip = {
  id: 'axe_graze',
  verdictKey: 'graze',
  durationMs: 1290,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeKf({
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 130, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponAngleRad: -0.36, elbowFlexRad: 0.84, gripOffDist: -6.8, handSlide: 3.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.9,
    }),
    axeKf({
      tMs: 220, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.26, gripOffDist: -6.4, handSlide: 0.6,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.3,
    }),
    axeKf({
      tMs: 280, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 3.1, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: -0.26, elbowFlexRad: 0.16, gripOffDist: -6.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    }),
    axeKf({
      tMs: 396, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 3.0, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.52, elbowFlexRad: 0.16, gripOffDist: -6.4, handSlide: -1.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 446, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 2.8, torsoLeanRad: 0.06, headNodRad: 0.02,
      weaponAngleRad: -0.82, elbowFlexRad: 0.24, gripOffDist: -7.2, handSlide: -1.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.5,
    }),
    axeKf({
      tMs: 490, phase: 'anticipation', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 2.7, torsoLeanRad: -0.02, headNodRad: 0.0,
      weaponAngleRad: -1.1, elbowFlexRad: 0.42, gripOffDist: -7.8, handSlide: -1.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.4,
    }),
    axeKf({
      tMs: 535, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.8, pelvisDropPx: 2.9, torsoLeanRad: 0.18, headNodRad: 0.05,
      weaponAngleRad: -0.5, elbowFlexRad: 0.26, gripOffDist: -7.8, handSlide: -1.2,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.0,
    }),
    axeKf({
      tMs: 580, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.08,
      weaponAngleRad: 0.04, elbowFlexRad: 0.56, gripOffDist: -7.8, handSlide: -1.2,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    }),
    axeKf({
      tMs: 680, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 3.6, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponAngleRad: 0.14, elbowFlexRad: 0.66, gripOffDist: -7.8, handSlide: -0.8,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 800, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.6, torsoLeanRad: 0.18, headNodRad: 0.05,
      weaponAngleRad: -0.18, elbowFlexRad: 0.96, gripOffDist: -6.8, handSlide: 2.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.4,
    }),
    axeKf({
      tMs: 1020, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.56, elbowFlexRad: 1.34, gripOffDist: -6.8, handSlide: 3.8,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.2,
    }),
    axeKf({
      tMs: 1185, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.1, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponAngleRad: -0.62, elbowFlexRad: 1.44, gripOffDist: -6.8, handSlide: 4.1,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.9,
    }),
    axeKf({
      tMs: 1290, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_WHIFF_CLIP: WeaponAnimClip = {
  id: 'axe_whiff',
  verdictKey: 'whiff',
  durationMs: 1260,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeKf({
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 120, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 2.9, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponAngleRad: -0.36, elbowFlexRad: 0.84, gripOffDist: -6.8, handSlide: 3.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.9,
    }),
    axeKf({
      tMs: 205, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponAngleRad: -0.18, elbowFlexRad: 0.26, gripOffDist: -6.4, handSlide: 0.6,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.3,
    }),
    axeKf({
      tMs: 260, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.1, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponAngleRad: -0.26, elbowFlexRad: 0.16, gripOffDist: -6.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    }),
    axeKf({
      tMs: 365, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.6, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.56, elbowFlexRad: 0.16, gripOffDist: -6.4, handSlide: -1.3,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.2,
    }),
    axeKf({
      tMs: 418, phase: 'dashCarry', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 2.7, torsoLeanRad: 0.02, headNodRad: 0.0,
      weaponAngleRad: -0.94, elbowFlexRad: 0.26, gripOffDist: -7.4, handSlide: -1.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.2,
    }),
    axeKf({
      tMs: 470, phase: 'anticipation', easing: 'linear', rootOffsetX: -0.6, pelvisDropPx: 2.5, torsoLeanRad: -0.1, headNodRad: -0.04,
      weaponAngleRad: -1.38, elbowFlexRad: 0.66, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'overhead_hoist', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.5,
    }),
    axeKf({
      tMs: 520, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 2.9, torsoLeanRad: 0.18, headNodRad: 0.05,
      weaponAngleRad: -0.48, elbowFlexRad: 0.24, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.5,
    }),
    axeKf({
      tMs: 565, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 3.8, torsoLeanRad: 0.36, headNodRad: 0.12,
      weaponAngleRad: 0.22, elbowFlexRad: 0.44, gripOffDist: -8.0, handSlide: -1.4,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.6,
    }),
    axeKf({
      tMs: 655, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 5.2, pelvisDropPx: 4.4, torsoLeanRad: 0.38, headNodRad: 0.14,
      weaponAngleRad: 0.26, elbowFlexRad: 0.58, gripOffDist: -8.0, handSlide: -1.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    }),
    axeKf({
      tMs: 760, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 2.8, torsoLeanRad: 0.22, headNodRad: 0.07,
      weaponAngleRad: -0.18, elbowFlexRad: 0.96, gripOffDist: -6.8, handSlide: 2.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.4,
    }),
    axeKf({
      tMs: 990, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: -0.56, elbowFlexRad: 1.34, gripOffDist: -6.8, handSlide: 3.8,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.2,
    }),
    axeKf({
      tMs: 1155, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 2.1, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponAngleRad: -0.62, elbowFlexRad: 1.44, gripOffDist: -6.8, handSlide: 4.1,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.9,
    }),
    axeKf({
      tMs: 1260, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'axe_backlash',
  verdictKey: 'backlash',
  durationMs: AXE_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeKf({
      tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 160, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.4, torsoLeanRad: -0.06, headNodRad: -0.04,
      weaponAngleRad: -0.82, elbowFlexRad: 1.54, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.9,
    }),
    axeKf({
      tMs: 255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.6, torsoLeanRad: -0.24, headNodRad: -0.2,
      weaponAngleRad: -0.92, elbowFlexRad: 1.62, gripOffDist: -6.8, handSlide: 4.0,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.3,
    }),
    axeKf({
      tMs: 425, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.2, torsoLeanRad: -0.18, headNodRad: -0.14,
      weaponAngleRad: -0.84, elbowFlexRad: 1.56, gripOffDist: -6.8, handSlide: 4.1,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 1.8,
    }),
    axeKf({
      tMs: 615, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: -0.02, headNodRad: -0.03,
      weaponAngleRad: -0.74, elbowFlexRad: 1.5, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.7,
    }),
    axeKf({
      tMs: AXE_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'axe_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: AXE_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeKf({
      tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
    axeKf({
      tMs: 250, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.2, torsoLeanRad: -0.02, headNodRad: -0.02,
      weaponAngleRad: -0.96, elbowFlexRad: 1.18, gripOffDist: -8.0, handSlide: 0.6,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    }),
    axeKf({
      tMs: 360, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0.8, pelvisDropPx: 2.6, torsoLeanRad: 0.12, headNodRad: 0.04,
      weaponAngleRad: -0.22, elbowFlexRad: 0.86, gripOffDist: -8.0, handSlide: 0.2,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.8,
    }),
    axeKf({
      tMs: 460, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 3.1, torsoLeanRad: 0.2, headNodRad: 0.07,
      weaponAngleRad: 0.2, elbowFlexRad: 0.72, gripOffDist: -8.0, handSlide: 0.0,
      perspectiveState: 'diagonal_forehand', trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    }),
    axeKf({
      tMs: 680, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 2.8, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponAngleRad: 0.1, elbowFlexRad: 0.94, gripOffDist: -7.8, handSlide: 1.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -0.7,
    }),
    axeKf({
      tMs: 920, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.6, torsoLeanRad: 0.02, headNodRad: -0.02,
      weaponAngleRad: -0.88, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.4,
    }),
    axeKf({
      tMs: 1180, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 2.8, torsoLeanRad: -0.1, headNodRad: -0.04,
      weaponAngleRad: -1.94, elbowFlexRad: 2.16, gripOffDist: -7.4, handSlide: 4.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 1.1,
    }),
    axeKf({
      tMs: 1380, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -1.0, pelvisDropPx: 3.3, torsoLeanRad: -0.06, headNodRad: 0.02,
      weaponAngleRad: -2.02, elbowFlexRad: 2.22, gripOffDist: -7.4, handSlide: 4.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.7,
    }),
    axeKf({
      tMs: 1620, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 2.9, torsoLeanRad: -0.04, headNodRad: 0.0,
      weaponAngleRad: -1.96, elbowFlexRad: 2.18, gripOffDist: -7.4, handSlide: 4.4,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.5,
    }),
    axeKf({
      tMs: 1820, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.0, torsoLeanRad: 0.06, headNodRad: 0.02,
      weaponAngleRad: -1.02, elbowFlexRad: 1.56, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.35,
    }),
    axeKf({
      tMs: AXE_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponAngleRad: AXE_IDLE_ANGLE_RAD, elbowFlexRad: 1.48, gripOffDist: -6.8, handSlide: 4.2,
      perspectiveState: 'profile', trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.3,
    }),
  ],
};

export const AXE_CLIP_SET = {
  idle: AXE_IDLE_CLIP,
  normal: AXE_NORMAL_CLIP,
  crit: AXE_CRIT_CLIP,
  graze: AXE_GRAZE_CLIP,
  whiff: AXE_WHIFF_CLIP,
  victory_flourish: AXE_VICTORY_FLOURISH_CLIP,
} as const;
