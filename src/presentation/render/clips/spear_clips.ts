import type { WeaponAnimClip } from '../anim_clip.ts';
import {
  SPEAR_IDLE_ANGLE_RAD,
  SPEAR_VICTORY_DURATION_MS,
  SPEAR_VICTORY_FLOURISH_CLIP,
  SPEAR_VICTORY_PLANT_ANGLE_RAD,
  SPEAR_VICTORY_PLANT_MS,
  SPEAR_VICTORY_SPIN_END_MS,
  SPEAR_VICTORY_SPIN_START_MS,
  spearKf,
} from './spear_flourish_clip.ts';

export {
  SPEAR_IDLE_ANGLE_RAD,
  SPEAR_VICTORY_DURATION_MS,
  SPEAR_VICTORY_FLOURISH_CLIP,
  SPEAR_VICTORY_PLANT_ANGLE_RAD,
  SPEAR_VICTORY_PLANT_MS,
  SPEAR_VICTORY_SPIN_END_MS,
  SPEAR_VICTORY_SPIN_START_MS,
};

export const SPEAR_NORMAL_THRUST_ANGLE_RAD = -0.04;
export const SPEAR_CRIT_HIT1_LOW_ANGLE_RAD = 0.08;
export const SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD = -0.08;
export const SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD = -0.04;
export const SPEAR_CRIT_SIDESTEP_START_MS = 990;
export const SPEAR_CRIT_SIDESTEP_DURATION_MS = 120;
export const SPEAR_BACKLASH_DURATION_MS = 780;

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
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.6, torsoLeanRad: 0.36, headNodRad: 0.08, weaponAngleRad: -0.24, elbowFlexRad: 1.66, handSlide: 0.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.6 }),
    spearKf({ tMs: 265, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.5, pelvisDropPx: 4.1, torsoLeanRad: 0.43, headNodRad: 0.1, weaponAngleRad: -0.22, elbowFlexRad: 1.68, handSlide: 0.9, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.2 }),
    spearKf({ tMs: 350, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.9, torsoLeanRad: 0.41, headNodRad: 0.09, weaponAngleRad: -0.2, elbowFlexRad: 1.76, handSlide: 1.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.0 }),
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
      hitIndex: 2,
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
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.6, torsoLeanRad: 0.36, headNodRad: 0.08, weaponAngleRad: -0.24, elbowFlexRad: 1.66, handSlide: 0.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.6 }),
    spearKf({ tMs: 260, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.5, pelvisDropPx: 4.1, torsoLeanRad: 0.43, headNodRad: 0.1, weaponAngleRad: -0.22, elbowFlexRad: 1.68, handSlide: 1.0, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.2 }),
    spearKf({ tMs: 344, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 3.9, torsoLeanRad: 0.41, headNodRad: 0.09, weaponAngleRad: -0.18, elbowFlexRad: 1.78, handSlide: 1.8, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.9 }),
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
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.5, torsoLeanRad: 0.35, headNodRad: 0.08, weaponAngleRad: -0.24, elbowFlexRad: 1.66, handSlide: 0.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.5 }),
    spearKf({ tMs: 245, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.3, pelvisDropPx: 4.0, torsoLeanRad: 0.41, headNodRad: 0.09, weaponAngleRad: -0.22, elbowFlexRad: 1.68, handSlide: 0.9, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.0 }),
    spearKf({ tMs: 318, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 3.8, torsoLeanRad: 0.4, headNodRad: 0.09, weaponAngleRad: -0.19, elbowFlexRad: 1.78, handSlide: 1.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.8 }),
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
    spearKf({ tMs: 140, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 3.5, torsoLeanRad: 0.35, headNodRad: 0.08, weaponAngleRad: -0.24, elbowFlexRad: 1.66, handSlide: 0.5, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.5 }),
    spearKf({ tMs: 232, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.3, pelvisDropPx: 4.0, torsoLeanRad: 0.42, headNodRad: 0.09, weaponAngleRad: -0.22, elbowFlexRad: 1.68, handSlide: 0.9, perspectiveState: 'profile', trailActive: false, clothSwayBias: -2.0 }),
    spearKf({ tMs: 296, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.0, pelvisDropPx: 3.8, torsoLeanRad: 0.4, headNodRad: 0.09, weaponAngleRad: -0.19, elbowFlexRad: 1.78, handSlide: 1.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: -1.8 }),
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
    spearKf({ tMs: 90, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.0, weaponAngleRad: -0.08, elbowFlexRad: 2.08, handSlide: 3.4, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.8 }),
    spearKf({ tMs: 175, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 2.9, torsoLeanRad: 0.24, headNodRad: 0.06, weaponAngleRad: -0.02, elbowFlexRad: 0.92, handSlide: -0.8, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -1.3 }),
    spearKf({ tMs: 222, phase: 'contact', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 3.2, torsoLeanRad: 0.34, headNodRad: 0.09, weaponAngleRad: 0.04, elbowFlexRad: 0.34, handSlide: -2.8, perspectiveState: 'thrust_lunge', trailActive: true, clothSwayBias: -2.2 }),
    spearKf({ tMs: 240, phase: 'contact', easing: 'linear', rootOffsetX: 0, pelvisDropPx: 3.7, torsoLeanRad: 0.04, headNodRad: -0.08, weaponAngleRad: -0.22, elbowFlexRad: 1.24, handSlide: 0.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.3 }),
    spearKf({ tMs: 256, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 4.1, torsoLeanRad: -0.24, headNodRad: -0.22, weaponAngleRad: -0.46, elbowFlexRad: 2.02, handSlide: 3.6, perspectiveState: 'profile', trailActive: false, clothSwayBias: 2.5 }),
    spearKf({ tMs: 405, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.18, headNodRad: -0.14, weaponAngleRad: -0.42, elbowFlexRad: 1.94, handSlide: 2.2, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.8 }),
    spearKf({ tMs: 595, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.4, torsoLeanRad: 0.06, headNodRad: 0.01, weaponAngleRad: -0.32, elbowFlexRad: 1.78, handSlide: 0.5, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.6 }),
    spearKf({ tMs: SPEAR_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04, weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0, perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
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
