import type { WeaponAnimClip } from '../anim_clip.ts';

export const SWORD_IDLE_ANGLE_RAD = -0.77;
export const SWORD_VICTORY_DURATION_MS = 1750;
export const SWORD_BACKLASH_DURATION_MS = 780;
const GRIP_OFF_2H = -3.6;

export const SWORD_IDLE_CLIP: WeaponAnimClip = {
  id: 'sword_idle',
  durationMs: 667,
  keyframes: [
    {
      tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 1.4, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponPivotLocalX: 5.5, weaponPivotLocalY: -23.8, weaponAngleRad: -0.75,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.68,
    },
    {
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 1.6, torsoLeanRad: 0.09, headNodRad: 0.03,
      weaponPivotLocalX: 5.7, weaponPivotLocalY: -23.5, weaponAngleRad: -0.74,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.4,
    },
    {
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 1.15, torsoLeanRad: 0.07, headNodRad: 0.015,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -24.1, weaponAngleRad: -0.79,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.12,
    },
    {
      tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_NORMAL_CLIP: WeaponAnimClip = {
  id: 'sword_normal',
  verdictKey: 'normal',
  durationMs: 1340,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 260, laneT: 0, easing: 'easeInQuad' },
      { tMs: 480, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 780, laneT: 1, easing: 'linear' },
      { tMs: 1240, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 1340, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 170, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.6, torsoLeanRad: 0.2, headNodRad: 0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -23.4, weaponAngleRad: -0.82,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.1,
    },
    {
      tMs: 400, phase: 'dashCarry', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.9, torsoLeanRad: 0.25, headNodRad: 0.05,
      weaponPivotLocalX: 7.0, weaponPivotLocalY: -23.0, weaponAngleRad: -0.88,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -2.0,
    },
    {
      tMs: 480, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.4, torsoLeanRad: -0.02, headNodRad: -0.01,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -28.2, weaponAngleRad: -1.24,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.4,
    },
    {
      tMs: 530, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.2, torsoLeanRad: -0.12, headNodRad: -0.04,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -33.2, weaponAngleRad: -1.56,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.5,
    },
    {
      tMs: 540, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.2, pelvisDropPx: 2.1, torsoLeanRad: -0.04, headNodRad: -0.02,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -32.6, weaponAngleRad: -1.32,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    },
    {
      tMs: 566, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.4, pelvisDropPx: 2.3, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 9.8, weaponPivotLocalY: -26.2, weaponAngleRad: -0.54,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 590, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 2.8, torsoLeanRad: 0.28, headNodRad: 0.08,
      weaponPivotLocalX: 12.6, weaponPivotLocalY: -18.2, weaponAngleRad: 0.22,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 640, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 3.1, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 11.0, weaponPivotLocalY: -16.8, weaponAngleRad: 0.26,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 710, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.07,
      weaponPivotLocalX: 9.6, weaponPivotLocalY: -17.4, weaponAngleRad: 0.2,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.9,
    },
    {
      tMs: 850, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -21.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.5,
    },
    {
      tMs: 1050, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.4, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -24.4, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.5,
    },
    {
      tMs: 1240, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.9, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponPivotLocalX: 5.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.1,
    },
    {
      tMs: 1340, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_CRIT_CLIP: WeaponAnimClip = {
  id: 'sword_crit',
  verdictKey: 'crit',
  durationMs: 2220,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: 675,
      durationMs: 175,
      kind: 'desperate_guard_break',
      pressForce: 1.35,
      targetSocket: 'weaponContactSocket',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 240, laneT: 0, easing: 'easeInQuad' },
      { tMs: 460, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 1620, laneT: 1, easing: 'linear' },
      { tMs: 2110, laneT: 0, yOffsetPx: -14, easing: 'easeOutQuad' },
      { tMs: 2220, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 160, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.6, torsoLeanRad: 0.2, headNodRad: 0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -23.4, weaponAngleRad: -0.82,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.1,
    },
    {
      tMs: 382, phase: 'dashCarry', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.9, torsoLeanRad: 0.25, headNodRad: 0.05,
      weaponPivotLocalX: 7.0, weaponPivotLocalY: -23.0, weaponAngleRad: -0.88,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -2.0,
    },
    {
      tMs: 460, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.4, torsoLeanRad: -0.02, headNodRad: -0.01,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -28.2, weaponAngleRad: -1.24,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.5,
    },
    {
      tMs: 510, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.2, torsoLeanRad: -0.12, headNodRad: -0.04,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -33.2, weaponAngleRad: -1.56,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.5,
    },
    {
      tMs: 520, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.2, pelvisDropPx: 2.1, torsoLeanRad: -0.04, headNodRad: -0.02,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -32.6, weaponAngleRad: -1.32,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    },
    {
      tMs: 546, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.4, pelvisDropPx: 2.3, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 9.8, weaponPivotLocalY: -26.2, weaponAngleRad: -0.52,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 570, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 2.8, torsoLeanRad: 0.28, headNodRad: 0.08,
      weaponPivotLocalX: 12.6, weaponPivotLocalY: -18.2, weaponAngleRad: 0.22,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 645, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.07,
      weaponPivotLocalX: 9.8, weaponPivotLocalY: -17.2, weaponAngleRad: 0.2,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.0,
    },
    {
      tMs: 755, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.0, torsoLeanRad: -0.08, headNodRad: -0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -33.4, weaponAngleRad: -1.46,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.2,
    },
    {
      tMs: 768, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 2.0, torsoLeanRad: -0.02, headNodRad: -0.02,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -32.4, weaponAngleRad: -1.22,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.3,
    },
    {
      tMs: 806, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.0, pelvisDropPx: 2.4, torsoLeanRad: 0.16, headNodRad: 0.03,
      weaponPivotLocalX: 10.2, weaponPivotLocalY: -26.8, weaponAngleRad: -0.46,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    },
    {
      tMs: 840, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 2.9, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 12.8, weaponPivotLocalY: -18.6, weaponAngleRad: 0.24,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 915, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.6, pelvisDropPx: 3.3, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 9.6, weaponPivotLocalY: -17.8, weaponAngleRad: 0.2,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 970, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.0, pelvisDropPx: 3.4, torsoLeanRad: -0.12, headNodRad: -0.02,
      weaponPivotLocalX: 4.4, weaponPivotLocalY: -20.2, weaponAngleRad: -0.26,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.5,
    },
    {
      tMs: 1160, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.6, pelvisDropPx: 3.6, torsoLeanRad: -0.15, headNodRad: -0.03,
      weaponPivotLocalX: 4.0, weaponPivotLocalY: -19.8, weaponAngleRad: -0.34,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.0,
    },
    {
      tMs: 1272, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -1.8, pelvisDropPx: 3.8, torsoLeanRad: -0.16, headNodRad: -0.04,
      weaponPivotLocalX: 3.8, weaponPivotLocalY: -19.6, weaponAngleRad: -0.38,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.2,
    },
    {
      tMs: 1285, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.4, pelvisDropPx: 3.6, torsoLeanRad: -0.04, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -20.4, weaponAngleRad: -0.24,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.4,
    },
    {
      tMs: 1314, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.2, pelvisDropPx: 3.2, torsoLeanRad: 0.2, headNodRad: 0.05,
      weaponPivotLocalX: 10.6, weaponPivotLocalY: -20.6, weaponAngleRad: -0.06,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    },
    {
      tMs: 1340, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.4, pelvisDropPx: 3.2, torsoLeanRad: 0.34, headNodRad: 0.09,
      weaponPivotLocalX: 13.6, weaponPivotLocalY: -20.4, weaponAngleRad: 0.08,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.8,
    },
    {
      tMs: 1410, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 5.0, pelvisDropPx: 3.4, torsoLeanRad: 0.34, headNodRad: 0.09,
      weaponPivotLocalX: 11.8, weaponPivotLocalY: -19.2, weaponAngleRad: 0.14,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.6,
    },
    {
      tMs: 1510, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 3.5, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 10.2, weaponPivotLocalY: -18.8, weaponAngleRad: 0.02,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.0,
    },
    {
      tMs: 1695, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -21.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.6,
    },
    {
      tMs: 1910, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.4, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -24.4, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.6,
    },
    {
      tMs: 2120, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.9, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponPivotLocalX: 5.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.2,
    },
    {
      tMs: 2220, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_GRAZE_CLIP: WeaponAnimClip = {
  id: 'sword_graze',
  verdictKey: 'graze',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 160, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.8, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -23.2, weaponAngleRad: -0.82,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.4,
    },
    {
      tMs: 328, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.8, pelvisDropPx: 3.1, torsoLeanRad: 0.27, headNodRad: 0.07,
      weaponPivotLocalX: 6.8, weaponPivotLocalY: -23.0, weaponAngleRad: -0.86,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.8,
    },
    {
      tMs: 425, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0.4, pelvisDropPx: 2.6, torsoLeanRad: 0.04, headNodRad: 0.02,
      weaponPivotLocalX: 8.2, weaponPivotLocalY: -28.0, weaponAngleRad: -1.12,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.4,
    },
    {
      tMs: 440, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.9, pelvisDropPx: 2.6, torsoLeanRad: 0.1, headNodRad: 0.04,
      weaponPivotLocalX: 8.6, weaponPivotLocalY: -27.6, weaponAngleRad: -0.92,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.2,
    },
    {
      tMs: 470, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.0, pelvisDropPx: 2.7, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponPivotLocalX: 10.0, weaponPivotLocalY: -23.6, weaponAngleRad: -0.44,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.2,
    },
    {
      tMs: 490, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 2.4, pelvisDropPx: 3.1, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponPivotLocalX: 10.2, weaponPivotLocalY: -20.0, weaponAngleRad: -0.02,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.7,
    },
    {
      tMs: 560, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 3.5, torsoLeanRad: 0.32, headNodRad: 0.1,
      weaponPivotLocalX: 9.6, weaponPivotLocalY: -19.2, weaponAngleRad: 0.06,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 650, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.05,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -21.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.5,
    },
    {
      tMs: 885, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.9, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -24.2, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.3,
    },
    {
      tMs: 1055, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.9, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponPivotLocalX: 5.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.0,
    },
    {
      tMs: 1150, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_WHIFF_CLIP: WeaponAnimClip = {
  id: 'sword_whiff',
  verdictKey: 'whiff',
  durationMs: 1140,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 155, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.7, torsoLeanRad: 0.22, headNodRad: 0.05,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -23.2, weaponAngleRad: -0.82,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.3,
    },
    {
      tMs: 304, phase: 'dashCarry', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 2.9, torsoLeanRad: 0.26, headNodRad: 0.05,
      weaponPivotLocalX: 6.8, weaponPivotLocalY: -23.0, weaponAngleRad: -0.88,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: -1.9,
    },
    {
      tMs: 410, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.3, torsoLeanRad: -0.1, headNodRad: -0.04,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -32.4, weaponAngleRad: -1.5,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.4,
    },
    {
      tMs: 422, phase: 'swingArc', easing: 'linear', rootOffsetX: -0.1, pelvisDropPx: 2.2, torsoLeanRad: -0.04, headNodRad: -0.02,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -31.8, weaponAngleRad: -1.26,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.7,
    },
    {
      tMs: 460, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.4, pelvisDropPx: 2.3, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 8.6, weaponPivotLocalY: -27.2, weaponAngleRad: -0.54,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.4,
    },
    {
      tMs: 495, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 2.9, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 12.2, weaponPivotLocalY: -18.6, weaponAngleRad: 0.2,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 555, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.8, pelvisDropPx: 3.3, torsoLeanRad: 0.32, headNodRad: 0.09,
      weaponPivotLocalX: 9.6, weaponPivotLocalY: -17.8, weaponAngleRad: 0.18,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.8,
    },
    {
      tMs: 635, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 1.6, torsoLeanRad: 0.16, headNodRad: 0.04,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -21.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.5,
    },
    {
      tMs: 875, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -24.2, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.4,
    },
    {
      tMs: 1045, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.9, torsoLeanRad: 0.12, headNodRad: 0.03,
      weaponPivotLocalX: 5.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.0,
    },
    {
      tMs: 1140, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'sword_backlash',
  verdictKey: 'backlash',
  durationMs: SWORD_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    {
      tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 160, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 1.8, torsoLeanRad: -0.06, headNodRad: -0.04,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -27.2, weaponAngleRad: -1.1,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.9,
    },
    {
      tMs: 255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: -0.24, headNodRad: -0.2,
      weaponPivotLocalX: 3.8, weaponPivotLocalY: -26.4, weaponAngleRad: -1.22,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 2.3,
    },
    {
      tMs: 420, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.0, torsoLeanRad: -0.18, headNodRad: -0.14,
      weaponPivotLocalX: 4.4, weaponPivotLocalY: -25.4, weaponAngleRad: -1.08,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.8,
    },
    {
      tMs: 610, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.8, torsoLeanRad: -0.02, headNodRad: -0.04,
      weaponPivotLocalX: 4.4, weaponPivotLocalY: -24.8, weaponAngleRad: -0.86,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.7,
    },
    {
      tMs: SWORD_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'sword_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: SWORD_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'sword', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    {
      tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 250, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 1.7, torsoLeanRad: -0.06, headNodRad: -0.04,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -28.6, weaponAngleRad: -1.18,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.95,
    },
    {
      tMs: 350, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: -0.2, pelvisDropPx: 1.9, torsoLeanRad: 0.04, headNodRad: -0.02,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -25.4, weaponAngleRad: -0.52,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.6,
    },
    {
      tMs: 430, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.02,
      weaponPivotLocalX: 10.6, weaponPivotLocalY: -18.8, weaponAngleRad: 0.24,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.3,
    },
    {
      tMs: 690, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.7, pelvisDropPx: 1.9, torsoLeanRad: 0.1, headNodRad: 0.0,
      weaponPivotLocalX: 9.4, weaponPivotLocalY: -19.8, weaponAngleRad: 0.16,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -0.8,
    },
    {
      tMs: 920, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.3, torsoLeanRad: -0.02, headNodRad: -0.05,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -27.4, weaponAngleRad: -0.96,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: true, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.45,
    },
    {
      tMs: 1140, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 1.0, torsoLeanRad: -0.05, headNodRad: -0.06,
      weaponPivotLocalX: 4.6, weaponPivotLocalY: -29.2, weaponAngleRad: -1.2,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: true, allowOverheadReach: true, allowFullExtension: false, clothSwayBias: 0.85,
    },
    {
      tMs: 1360, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 1.2, torsoLeanRad: 0.02, headNodRad: -0.02,
      weaponPivotLocalX: 4.6, weaponPivotLocalY: -26.2, weaponAngleRad: -0.94,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.4,
    },
    {
      tMs: 1560, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 1.1, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -24.2, weaponAngleRad: -0.75,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.25,
    },
    {
      tMs: SWORD_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -24.4, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: GRIP_OFF_2H, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_CLIP_SET = {
  idle: SWORD_IDLE_CLIP,
  normal: SWORD_NORMAL_CLIP,
  crit: SWORD_CRIT_CLIP,
  graze: SWORD_GRAZE_CLIP,
  whiff: SWORD_WHIFF_CLIP,
  victory_flourish: SWORD_VICTORY_FLOURISH_CLIP,
} as const;
