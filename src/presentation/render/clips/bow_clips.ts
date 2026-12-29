import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const BOW_IDLE_ANGLE_RAD = -0.14;
export const BOW_DRAW_ANGLE_RAD = -0.12;
export const BOW_CRIT_DRAW_START_MS = 1110;
export const BOW_CRIT_RELEASE_MS = 1880;
export const BOW_CRIT_SIDESTEP_START_MS = 1840;
export const BOW_CRIT_SIDESTEP_DURATION_MS = 320;
export const BOW_VICTORY_DURATION_MS = 1950;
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
  readonly bowArmPitchRad: number;
  readonly bowElbowFlexRad: number;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly expressiveSwing?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics warbow builder: straight extended front bow arm (hand_off) + deep rear draw elbow past back shoulder (hand_main)
function bowKf(k: BowKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;

  const shAng = Math.max(-1.65, Math.min(2.15, k.frontShAngRad));
  const elbowFlex = Math.max(0.28, Math.min(2.38, k.elbowFlexRad));
  const effForeAng = shAng + elbowFlex;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  const foreAxis = Math.PI * 0.5 - effForeAng;
  const clampedWrist = Math.max(-0.14, Math.min(0.14, k.wristOffsetRad ?? 0));
  const weaponAngleRad = foreAxis + clampedWrist;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  const bowFlex = Math.max(0.1, Math.min(1.88, k.bowElbowFlexRad));
  const bowDist = Math.sqrt(
    HUMANOID_UPPER_ARM * HUMANOID_UPPER_ARM +
      HUMANOID_FORE_ARM * HUMANOID_FORE_ARM +
      2 * HUMANOID_UPPER_ARM * HUMANOID_FORE_ARM * Math.cos(bowFlex),
  );
  const offX = backShX + Math.cos(k.bowArmPitchRad) * bowDist - k.rootOffsetX;
  const offY = backShY + Math.sin(k.bowArmPitchRad) * bowDist;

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

function bowIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return bowKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.9,
    torsoLeanRad: 0.05,
    headNodRad: 0.02,
    frontShAngRad: 0.18,
    elbowFlexRad: 1.38,
    bowArmPitchRad: 0.34,
    bowElbowFlexRad: 0.28,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.14,
  });
}

export const BOW_IDLE_CLIP: WeaponAnimClip = {
  id: 'bow_idle',
  durationMs: 667,
  keyframes: [
    bowIdleAnchorKf(0, 'land'),
    bowKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.08, pelvisDropPx: 2.25, torsoLeanRad: 0.07, headNodRad: 0.03, frontShAngRad: 0.2, elbowFlexRad: 1.35, bowArmPitchRad: 0.36, bowElbowFlexRad: 0.27, trailActive: false, allowFullExtension: false, clothSwayBias: 0.34 }),
    bowKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.12, pelvisDropPx: 2.45, torsoLeanRad: 0.08, headNodRad: 0.03, frontShAngRad: 0.22, elbowFlexRad: 1.33, bowArmPitchRad: 0.37, bowElbowFlexRad: 0.26, trailActive: false, allowFullExtension: false, clothSwayBias: 0.24 }),
    bowKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.06, pelvisDropPx: 2.1, torsoLeanRad: 0.06, headNodRad: 0.02, frontShAngRad: 0.19, elbowFlexRad: 1.36, bowArmPitchRad: 0.35, bowElbowFlexRad: 0.27, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    bowIdleAnchorKf(667, 'land', 'easeInOutCubic'),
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
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 110, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.25, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.24, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.35 }),
    bowKf({ tMs: 225, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 2.05, torsoLeanRad: -0.03, headNodRad: 0.0, frontShAngRad: -0.34, elbowFlexRad: 1.96, bowArmPitchRad: 0.21, bowElbowFlexRad: 0.32, trailActive: false, clothSwayBias: 0.72 }),
    bowKf({ tMs: 365, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.9, pelvisDropPx: 2.1, torsoLeanRad: -0.08, headNodRad: -0.02, frontShAngRad: -0.82, elbowFlexRad: 2.3, bowArmPitchRad: 0.18, bowElbowFlexRad: 0.14, trailActive: false, expressiveSwing: true, clothSwayBias: 1.25 }),
    bowKf({ tMs: 395, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -1.1, pelvisDropPx: 2.2, torsoLeanRad: -0.11, headNodRad: -0.03, frontShAngRad: -0.96, elbowFlexRad: 2.1, bowArmPitchRad: 0.16, bowElbowFlexRad: 0.14, trailActive: true, expressiveSwing: true, clothSwayBias: 1.7 }),
    bowKf({ tMs: 580, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 2.0, torsoLeanRad: -0.05, headNodRad: 0.0, frontShAngRad: -0.76, elbowFlexRad: 1.92, bowArmPitchRad: 0.2, bowElbowFlexRad: 0.18, trailActive: false, clothSwayBias: 0.9 }),
    bowKf({ tMs: 900, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.95, torsoLeanRad: 0.02, headNodRad: 0.01, frontShAngRad: -0.14, elbowFlexRad: 1.54, bowArmPitchRad: 0.28, bowElbowFlexRad: 0.24, trailActive: false, clothSwayBias: 0.35 }),
    bowIdleAnchorKf(1300, 'land', 'easeOutQuad'),
  ],
};

export const BOW_CRIT_CLIP: WeaponAnimClip = {
  id: 'bow_crit',
  verdictKey: 'crit',
  durationMs: 4820,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: BOW_CRIT_SIDESTEP_START_MS,
      durationMs: BOW_CRIT_SIDESTEP_DURATION_MS,
      kind: 'failed_sidestep',
      hitIndex: 2,
      pressForce: 1.3,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 4820, laneT: 0 },
    ],
  },
  keyframes: [
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 150, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.25, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.23, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.32 }),
    bowKf({ tMs: 360, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.45, pelvisDropPx: 2.05, torsoLeanRad: -0.03, headNodRad: 0.0, frontShAngRad: -0.34, elbowFlexRad: 1.98, bowArmPitchRad: 0.21, bowElbowFlexRad: 0.32, trailActive: false, clothSwayBias: 0.72 }),
    bowKf({ tMs: 520, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.65, pelvisDropPx: 2.1, torsoLeanRad: -0.06, headNodRad: 0.0, frontShAngRad: -0.78, elbowFlexRad: 2.26, bowArmPitchRad: 0.2, bowElbowFlexRad: 0.15, trailActive: false, expressiveSwing: true, clothSwayBias: 1.05 }),
    bowKf({ tMs: 560, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.9, pelvisDropPx: 2.1, torsoLeanRad: -0.09, headNodRad: -0.01, frontShAngRad: -0.94, elbowFlexRad: 2.06, bowArmPitchRad: 0.18, bowElbowFlexRad: 0.15, trailActive: true, expressiveSwing: true, clothSwayBias: 1.45 }),
    bowKf({ tMs: 670, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 2.05, torsoLeanRad: 0.03, headNodRad: 0.02, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.22, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.28 }),
    bowKf({ tMs: 825, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.48, pelvisDropPx: 2.08, torsoLeanRad: -0.03, headNodRad: 0.0, frontShAngRad: -0.36, elbowFlexRad: 1.98, bowArmPitchRad: 0.2, bowElbowFlexRad: 0.3, trailActive: false, clothSwayBias: 0.76 }),
    bowKf({ tMs: 950, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.68, pelvisDropPx: 2.12, torsoLeanRad: -0.06, headNodRad: 0.0, frontShAngRad: -0.8, elbowFlexRad: 2.28, bowArmPitchRad: 0.19, bowElbowFlexRad: 0.14, trailActive: false, expressiveSwing: true, clothSwayBias: 1.1 }),
    bowKf({ tMs: 995, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.92, pelvisDropPx: 2.15, torsoLeanRad: -0.09, headNodRad: -0.01, frontShAngRad: -0.95, elbowFlexRad: 2.08, bowArmPitchRad: 0.17, bowElbowFlexRad: 0.14, trailActive: true, expressiveSwing: true, clothSwayBias: 1.5 }),
    bowKf({ tMs: 1140, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.25, pelvisDropPx: 2.1, torsoLeanRad: 0.03, headNodRad: 0.01, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.2, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.34 }),
    bowKf({ tMs: 1420, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.95, pelvisDropPx: 2.25, torsoLeanRad: -0.08, headNodRad: -0.02, frontShAngRad: -0.78, elbowFlexRad: 2.26, bowArmPitchRad: 0.17, bowElbowFlexRad: 0.15, trailActive: false, expressiveSwing: true, clothSwayBias: 1.45 }),
    bowKf({ tMs: 1660, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -1.2, pelvisDropPx: 2.38, torsoLeanRad: -0.11, headNodRad: -0.03, frontShAngRad: -0.86, elbowFlexRad: 2.32, bowArmPitchRad: 0.15, bowElbowFlexRad: 0.14, trailActive: false, expressiveSwing: true, clothSwayBias: 1.95 }),
    bowKf({ tMs: 1860, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.35, pelvisDropPx: 2.5, torsoLeanRad: -0.13, headNodRad: -0.04, frontShAngRad: -0.92, elbowFlexRad: 2.35, bowArmPitchRad: 0.14, bowElbowFlexRad: 0.13, trailActive: false, expressiveSwing: true, clothSwayBias: 2.35 }),
    bowKf({ tMs: BOW_CRIT_RELEASE_MS + 18, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -1.5, pelvisDropPx: 2.4, torsoLeanRad: -0.15, headNodRad: -0.06, frontShAngRad: -1.04, elbowFlexRad: 2.1, bowArmPitchRad: 0.12, bowElbowFlexRad: 0.13, trailActive: true, expressiveSwing: true, clothSwayBias: 2.8 }),
    bowKf({ tMs: 2320, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 2.2, torsoLeanRad: -0.1, headNodRad: -0.03, frontShAngRad: -0.86, elbowFlexRad: 1.94, bowArmPitchRad: 0.18, bowElbowFlexRad: 0.16, trailActive: false, clothSwayBias: 2.0 }),
    bowKf({ tMs: 3140, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 2.05, torsoLeanRad: -0.02, headNodRad: 0.0, frontShAngRad: -0.34, elbowFlexRad: 1.66, bowArmPitchRad: 0.26, bowElbowFlexRad: 0.22, trailActive: false, clothSwayBias: 0.9 }),
    bowKf({ tMs: 4020, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 1.95, torsoLeanRad: 0.03, headNodRad: 0.01, frontShAngRad: 0.04, elbowFlexRad: 1.44, bowArmPitchRad: 0.32, bowElbowFlexRad: 0.26, trailActive: false, clothSwayBias: 0.3 }),
    bowIdleAnchorKf(4820, 'land', 'easeOutQuad'),
  ],
};

export const BOW_GRAZE_CLIP: WeaponAnimClip = {
  id: 'bow_graze',
  verdictKey: 'graze',
  durationMs: 1150,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 95, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.15, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.25, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.28 }),
    bowKf({ tMs: 260, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.3, pelvisDropPx: 2.0, torsoLeanRad: 0.01, headNodRad: 0.02, frontShAngRad: -0.42, elbowFlexRad: 1.96, bowArmPitchRad: 0.24, bowElbowFlexRad: 0.18, trailActive: false, clothSwayBias: 0.65 }),
    bowKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: -0.6, pelvisDropPx: 2.05, torsoLeanRad: -0.03, headNodRad: 0.03, frontShAngRad: -0.62, elbowFlexRad: 1.82, bowArmPitchRad: 0.26, bowElbowFlexRad: 0.18, trailActive: true, clothSwayBias: 0.9 }),
    bowKf({ tMs: 560, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 1.95, torsoLeanRad: 0.02, headNodRad: 0.02, frontShAngRad: -0.32, elbowFlexRad: 1.62, bowArmPitchRad: 0.3, bowElbowFlexRad: 0.22, trailActive: false, clothSwayBias: 0.45 }),
    bowKf({ tMs: 840, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.92, torsoLeanRad: 0.04, headNodRad: 0.02, frontShAngRad: 0.02, elbowFlexRad: 1.46, bowArmPitchRad: 0.32, bowElbowFlexRad: 0.26, trailActive: false, clothSwayBias: 0.22 }),
    bowIdleAnchorKf(1150, 'land', 'easeOutQuad'),
  ],
};

export const BOW_WHIFF_CLIP: WeaponAnimClip = {
  id: 'bow_whiff',
  verdictKey: 'whiff',
  durationMs: 1120,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 95, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.1, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: 0.03, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.28, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.25 }),
    bowKf({ tMs: 255, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.2, pelvisDropPx: 2.0, torsoLeanRad: 0.03, headNodRad: 0.04, frontShAngRad: -0.2, elbowFlexRad: 1.72, bowArmPitchRad: 0.32, bowElbowFlexRad: 0.22, trailActive: false, clothSwayBias: 0.45 }),
    bowKf({ tMs: 300, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.2, torsoLeanRad: 0.1, headNodRad: 0.09, frontShAngRad: -0.34, elbowFlexRad: 1.62, bowArmPitchRad: 0.44, bowElbowFlexRad: 0.24, trailActive: true, clothSwayBias: -0.4 }),
    bowKf({ tMs: 560, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.1, pelvisDropPx: 2.05, torsoLeanRad: 0.09, headNodRad: 0.1, frontShAngRad: -0.06, elbowFlexRad: 1.5, bowArmPitchRad: 0.42, bowElbowFlexRad: 0.26, trailActive: false, clothSwayBias: -0.2 }),
    bowKf({ tMs: 840, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.95, torsoLeanRad: 0.06, headNodRad: 0.05, frontShAngRad: 0.1, elbowFlexRad: 1.42, bowArmPitchRad: 0.36, bowElbowFlexRad: 0.27, trailActive: false, clothSwayBias: 0.1 }),
    bowIdleAnchorKf(1120, 'land', 'easeOutQuad'),
  ],
};

export const BOW_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'bow_backlash',
  verdictKey: 'backlash',
  durationMs: BOW_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 85, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: 0.01, frontShAngRad: 1.12, elbowFlexRad: 0.44, bowArmPitchRad: 0.22, bowElbowFlexRad: 1.66, trailActive: false, clothSwayBias: 0.3 }),
    bowKf({ tMs: 185, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: -0.06, headNodRad: -0.02, frontShAngRad: -0.74, elbowFlexRad: 2.26, bowArmPitchRad: 0.18, bowElbowFlexRad: 0.15, trailActive: false, clothSwayBias: 0.85 }),
    bowKf({ tMs: 250, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.15, torsoLeanRad: -0.09, headNodRad: -0.03, frontShAngRad: -0.86, elbowFlexRad: 2.34, bowArmPitchRad: 0.15, bowElbowFlexRad: 0.14, trailActive: false, expressiveSwing: true, clothSwayBias: 1.2 }),
    bowKf({ tMs: 285, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: 0, pelvisDropPx: 3.15, torsoLeanRad: -0.32, headNodRad: -0.26, frontShAngRad: -0.48, elbowFlexRad: 1.9, bowArmPitchRad: 0.48, bowElbowFlexRad: 0.36, trailActive: false, allowFullExtension: false, clothSwayBias: 2.75 }),
    bowKf({ tMs: 480, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.55, torsoLeanRad: -0.14, headNodRad: -0.1, frontShAngRad: -0.18, elbowFlexRad: 1.66, bowArmPitchRad: 0.42, bowElbowFlexRad: 0.32, trailActive: false, allowFullExtension: false, clothSwayBias: 1.4 }),
    bowKf({ tMs: 665, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: 0.01, headNodRad: 0.0, frontShAngRad: 0.08, elbowFlexRad: 1.46, bowArmPitchRad: 0.38, bowElbowFlexRad: 0.3, trailActive: false, allowFullExtension: false, clothSwayBias: 0.45 }),
    bowIdleAnchorKf(BOW_BACKLASH_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};

export const BOW_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'bow_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: BOW_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    bowIdleAnchorKf(0, 'anticipation'),
    bowKf({ tMs: 330, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.08, headNodRad: 0.04, frontShAngRad: 1.04, elbowFlexRad: 0.67, bowArmPitchRad: 0.28, bowElbowFlexRad: 1.82, trailActive: false, allowFullExtension: false, clothSwayBias: 0.22 }),
    bowKf({ tMs: 580, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.05, torsoLeanRad: 0.06, headNodRad: 0.05, frontShAngRad: 0.38, elbowFlexRad: 1.72, bowArmPitchRad: 0.28, bowElbowFlexRad: 1.82, trailActive: false, allowFullExtension: false, clothSwayBias: 0.38 }),
    bowKf({ tMs: 635, phase: 'contact', easing: 'easeOutExpo', rootOffsetX: -0.2, pelvisDropPx: 1.98, torsoLeanRad: 0.02, headNodRad: 0.03, frontShAngRad: -0.22, elbowFlexRad: 1.72, bowArmPitchRad: 0.26, bowElbowFlexRad: 1.72, trailActive: true, allowFullExtension: false, clothSwayBias: 0.65 }),
    bowKf({ tMs: 980, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.4, torsoLeanRad: -0.02, headNodRad: 0.08, frontShAngRad: 0.12, elbowFlexRad: 1.44, bowArmPitchRad: 0.38, bowElbowFlexRad: 0.45, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    bowKf({ tMs: 1460, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.45, torsoLeanRad: -0.01, headNodRad: 0.08, frontShAngRad: 0.16, elbowFlexRad: 1.4, bowArmPitchRad: 0.39, bowElbowFlexRad: 0.34, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    bowKf({ tMs: 1720, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.08, torsoLeanRad: 0.03, headNodRad: 0.04, frontShAngRad: 0.17, elbowFlexRad: 1.39, bowArmPitchRad: 0.36, bowElbowFlexRad: 0.29, trailActive: false, allowFullExtension: false, clothSwayBias: 0.14 }),
    bowIdleAnchorKf(BOW_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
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
