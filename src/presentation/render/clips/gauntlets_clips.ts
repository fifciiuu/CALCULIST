import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';

export const GAUNTLETS_CRIT_GUARD_BREAK_START_MS = 480;
export const GAUNTLETS_CRIT_GUARD_BREAK_DURATION_MS = 225;
export const GAUNTLETS_CRIT_AIR_FLAIL_START_MS = 1380;
export const GAUNTLETS_CRIT_AIR_FLAIL_DURATION_MS = 420;
export const GAUNTLETS_VICTORY_DURATION_MS = 1850;
export const GAUNTLETS_VICTORY_SLAM_MS = 460;
export const GAUNTLETS_BACKLASH_DURATION_MS = 780;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface GauntletKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly frontShRad: number;
  readonly frontElRad: number;
  readonly backShRad: number;
  readonly backElRad: number;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Dual-hand forward-kinematics builder locking both gauntlets within Humanoid caps & <= 0.35 rad wrist-lock
function gauntletKf(k: GauntletKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;

  const fShX = chestX + HUMANOID_FRONT_SH_X;
  const fShY = chestY + HUMANOID_SH_Y;
  const fFore = k.frontShRad + k.frontElRad;
  const mainX = fShX + Math.sin(k.frontShRad) * HUMANOID_UPPER_ARM + Math.sin(fFore) * HUMANOID_FORE_ARM;
  const mainY = fShY + Math.cos(k.frontShRad) * HUMANOID_UPPER_ARM + Math.cos(fFore) * HUMANOID_FORE_ARM;
  const mainForeAxis = Math.PI * 0.5 - fFore;

  const bShX = chestX + HUMANOID_BACK_SH_X;
  const bShY = chestY + HUMANOID_SH_Y;
  const bFore = k.backShRad + k.backElRad;
  const offX = bShX + Math.sin(k.backShRad) * HUMANOID_UPPER_ARM + Math.sin(bFore) * HUMANOID_FORE_ARM;
  const offY = bShY + Math.cos(k.backShRad) * HUMANOID_UPPER_ARM + Math.cos(bFore) * HUMANOID_FORE_ARM;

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
    offHandLocalX: offX - k.rootOffsetX,
    offHandLocalY: offY,
    weaponAngleRad: mainForeAxis,
    gripMainDist: 0,
    gripOffDist: null,
    handSlide: 0,
    perspectiveState: 'fitted_gauntlet',
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    clothSwayBias: k.clothSwayBias,
  };
}

export const GAUNTLETS_IDLE_CLIP: WeaponAnimClip = {
  id: 'gauntlets_idle',
  durationMs: 667,
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.3, pelvisDropPx: 2.9, torsoLeanRad: 0.16, headNodRad: 0.06, frontShRad: 0.4, frontElRad: 1.72, backShRad: 0.98, backElRad: 1.76, trailActive: false, allowFullExtension: false, clothSwayBias: 0.55 }),
    gauntletKf({ tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 3.1, torsoLeanRad: 0.17, headNodRad: 0.07, frontShRad: 0.42, frontElRad: 1.7, backShRad: 0.96, backElRad: 1.78, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    gauntletKf({ tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 2.5, torsoLeanRad: 0.15, headNodRad: 0.06, frontShRad: 0.36, frontElRad: 1.74, backShRad: 1.0, backElRad: 1.74, trailActive: false, allowFullExtension: false, clothSwayBias: 0.12 }),
    gauntletKf({ tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_NORMAL_CLIP: WeaponAnimClip = {
  id: 'gauntlets_normal',
  verdictKey: 'normal',
  durationMs: 1300,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 180, laneT: 0, easing: 'easeInQuad' },
      { tMs: 380, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 720, laneT: 1, easing: 'linear' },
      { tMs: 1170, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 1300, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 180, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 3.9, torsoLeanRad: 0.37, headNodRad: 0.09, frontShRad: 0.18, frontElRad: 1.88, backShRad: 1.14, backElRad: 1.68, trailActive: false, clothSwayBias: -1.7 }),
    gauntletKf({ tMs: 280, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.7, pelvisDropPx: 4.3, torsoLeanRad: 0.44, headNodRad: 0.11, frontShRad: 0.14, frontElRad: 1.88, backShRad: 1.18, backElRad: 1.66, trailActive: false, clothSwayBias: -2.3 }),
    gauntletKf({ tMs: 345, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 4.1, torsoLeanRad: 0.42, headNodRad: 0.1, frontShRad: 0.08, frontElRad: 1.86, backShRad: 1.16, backElRad: 1.68, trailActive: false, clothSwayBias: -2.0 }),
    gauntletKf({ tMs: 380, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.4, pelvisDropPx: 3.4, torsoLeanRad: 0.12, headNodRad: 0.04, frontShRad: -0.38, frontElRad: 1.78, backShRad: 1.1, backElRad: 1.72, trailActive: false, clothSwayBias: 0.8 }),
    gauntletKf({ tMs: 446, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.8, pelvisDropPx: 3.6, torsoLeanRad: 0.08, headNodRad: 0.03, frontShRad: -0.44, frontElRad: 1.76, backShRad: 1.06, backElRad: 1.76, trailActive: false, clothSwayBias: 1.2 }),
    gauntletKf({ tMs: 465, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.06, frontShRad: 0.66, frontElRad: 0.94, backShRad: 0.92, backElRad: 1.82, trailActive: true, clothSwayBias: -1.4 }),
    gauntletKf({ tMs: 480, phase: 'contact', easing: 'linear', rootOffsetX: 5.2, pelvisDropPx: 2.9, torsoLeanRad: 0.35, headNodRad: 0.09, frontShRad: 1.56, frontElRad: 0.06, backShRad: 0.78, backElRad: 1.88, trailActive: true, clothSwayBias: -2.6 }),
    gauntletKf({ tMs: 545, phase: 'contact', easing: 'linear', rootOffsetX: 5.0, pelvisDropPx: 2.9, torsoLeanRad: 0.34, headNodRad: 0.09, frontShRad: 1.52, frontElRad: 0.1, backShRad: 0.8, backElRad: 1.86, trailActive: true, clothSwayBias: -2.2 }),
    gauntletKf({ tMs: 565, phase: 'followThrough', easing: 'linear', rootOffsetX: 4.2, pelvisDropPx: 2.8, torsoLeanRad: 0.28, headNodRad: 0.07, frontShRad: 1.18, frontElRad: 0.56, backShRad: 0.88, backElRad: 1.82, trailActive: false, clothSwayBias: -1.4 }),
    gauntletKf({ tMs: 650, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.8, torsoLeanRad: 0.16, headNodRad: 0.05, frontShRad: 0.44, frontElRad: 1.7, backShRad: 0.98, backElRad: 1.74, trailActive: false, clothSwayBias: 0.3 }),
    gauntletKf({ tMs: 720, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 3.1, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.36, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 930, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03, frontShRad: 0.3, frontElRad: 1.8, backShRad: 1.04, backElRad: 1.72, trailActive: false, clothSwayBias: 2.0 }),
    gauntletKf({ tMs: 1140, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.7, torsoLeanRad: 0.16, headNodRad: 0.06, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 1300, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_CRIT_CLIP: WeaponAnimClip = {
  id: 'gauntlets_crit',
  verdictKey: 'crit',
  durationMs: 2220,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', swapSpeed: 'standard', swapFx: 'none' }],
  defenderCues: [
    {
      tMs: GAUNTLETS_CRIT_GUARD_BREAK_START_MS,
      durationMs: GAUNTLETS_CRIT_GUARD_BREAK_DURATION_MS,
      kind: 'desperate_guard_break',
      hitIndex: 1,
      pressForce: 1.35,
      targetSocket: 'overhead',
    },
    {
      tMs: GAUNTLETS_CRIT_AIR_FLAIL_START_MS,
      durationMs: GAUNTLETS_CRIT_AIR_FLAIL_DURATION_MS,
      kind: 'air_flail_catch',
      hitIndex: 3,
      pressForce: 1.1,
      targetSocket: 'torso',
    },
  ],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 160, laneT: 0, easing: 'easeInQuad' },
      { tMs: 360, laneT: 1, easing: 'easeOutQuad' },
      { tMs: 1640, laneT: 1, easing: 'linear' },
      { tMs: 2090, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: 2220, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 160, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.1, pelvisDropPx: 3.9, torsoLeanRad: 0.37, headNodRad: 0.09, frontShRad: 0.2, frontElRad: 1.86, backShRad: 1.12, backElRad: 1.7, trailActive: false, clothSwayBias: -1.7 }),
    gauntletKf({ tMs: 260, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.6, pelvisDropPx: 4.3, torsoLeanRad: 0.44, headNodRad: 0.11, frontShRad: 0.22, frontElRad: 1.86, backShRad: 1.08, backElRad: 1.72, trailActive: false, clothSwayBias: -2.3 }),
    gauntletKf({ tMs: 325, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.1, pelvisDropPx: 4.1, torsoLeanRad: 0.42, headNodRad: 0.1, frontShRad: 0.24, frontElRad: 1.86, backShRad: 1.0, backElRad: 1.74, trailActive: false, clothSwayBias: -2.0 }),
    gauntletKf({ tMs: 360, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.5, pelvisDropPx: 3.0, torsoLeanRad: 0.16, headNodRad: 0.04, frontShRad: 0.28, frontElRad: 1.84, backShRad: 0.78, backElRad: 1.8, trailActive: false, clothSwayBias: 0.6 }),
    gauntletKf({ tMs: 422, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.5, pelvisDropPx: 3.1, torsoLeanRad: 0.14, headNodRad: 0.04, frontShRad: 0.26, frontElRad: 1.86, backShRad: 0.72, backElRad: 1.82, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 438, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.8, pelvisDropPx: 2.7, torsoLeanRad: 0.24, headNodRad: 0.06, frontShRad: 0.22, frontElRad: 1.86, backShRad: 1.28, backElRad: 0.88, trailActive: true, clothSwayBias: -1.2 }),
    gauntletKf({ tMs: 450, phase: 'contact', easing: 'linear', rootOffsetX: 2.5, pelvisDropPx: 2.4, torsoLeanRad: 0.31, headNodRad: 0.08, frontShRad: 0.18, frontElRad: 1.86, backShRad: 1.72, backElRad: 0.06, trailActive: true, clothSwayBias: -2.2 }),
    gauntletKf({ tMs: 500, phase: 'contact', easing: 'linear', rootOffsetX: 2.5, pelvisDropPx: 2.5, torsoLeanRad: 0.29, headNodRad: 0.07, frontShRad: 0.16, frontElRad: 1.86, backShRad: 1.66, backElRad: 0.12, trailActive: true, clothSwayBias: -1.8 }),
    gauntletKf({ tMs: 525, phase: 'anticipation', easing: 'linear', rootOffsetX: 2.6, pelvisDropPx: 3.4, torsoLeanRad: 0.2, headNodRad: 0.05, frontShRad: -0.2, frontElRad: 1.84, backShRad: 1.2, backElRad: 1.48, trailActive: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 632, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 2.8, pelvisDropPx: 4.1, torsoLeanRad: 0.18, headNodRad: 0.05, frontShRad: -0.44, frontElRad: 1.82, backShRad: 1.08, backElRad: 1.76, trailActive: false, clothSwayBias: 1.1 }),
    gauntletKf({ tMs: 654, phase: 'swingArc', easing: 'linear', rootOffsetX: 4.8, pelvisDropPx: 4.2, torsoLeanRad: 0.3, headNodRad: 0.08, frontShRad: 0.56, frontElRad: 0.92, backShRad: 0.92, backElRad: 1.82, trailActive: true, clothSwayBias: -1.4 }),
    gauntletKf({ tMs: 670, phase: 'contact', easing: 'linear', rootOffsetX: 6.5, pelvisDropPx: 4.2, torsoLeanRad: 0.38, headNodRad: 0.1, frontShRad: 1.34, frontElRad: 0.06, backShRad: 0.82, backElRad: 1.86, trailActive: true, clothSwayBias: -2.4 }),
    gauntletKf({ tMs: 720, phase: 'contact', easing: 'linear', rootOffsetX: 6.5, pelvisDropPx: 4.0, torsoLeanRad: 0.36, headNodRad: 0.09, frontShRad: 1.3, frontElRad: 0.12, backShRad: 0.84, backElRad: 1.84, trailActive: true, clothSwayBias: -2.0 }),
    gauntletKf({ tMs: 745, phase: 'anticipation', easing: 'linear', rootOffsetX: 6.6, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.06, frontShRad: 0.58, frontElRad: 1.44, backShRad: 0.62, backElRad: 1.76, trailActive: false, clothSwayBias: -0.4 }),
    gauntletKf({ tMs: 852, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 6.8, pelvisDropPx: 2.8, torsoLeanRad: 0.18, headNodRad: 0.04, frontShRad: 0.24, frontElRad: 1.84, backShRad: 0.52, backElRad: 1.74, trailActive: false, clothSwayBias: 0.8 }),
    gauntletKf({ tMs: 874, phase: 'swingArc', easing: 'linear', rootOffsetX: 8.8, pelvisDropPx: 2.5, torsoLeanRad: 0.28, headNodRad: 0.06, frontShRad: 0.14, frontElRad: 1.86, backShRad: 1.24, backElRad: 0.82, trailActive: true, clothSwayBias: -1.4 }),
    gauntletKf({ tMs: 890, phase: 'contact', easing: 'linear', rootOffsetX: 10.5, pelvisDropPx: 2.4, torsoLeanRad: 0.34, headNodRad: 0.08, frontShRad: 0.04, frontElRad: 1.84, backShRad: 1.66, backElRad: 0.08, trailActive: true, clothSwayBias: -2.5 }),
    gauntletKf({ tMs: 938, phase: 'contact', easing: 'linear', rootOffsetX: 10.2, pelvisDropPx: 2.6, torsoLeanRad: 0.32, headNodRad: 0.07, frontShRad: -0.06, frontElRad: 1.8, backShRad: 1.56, backElRad: 0.24, trailActive: true, clothSwayBias: -1.9 }),
    gauntletKf({ tMs: 955, phase: 'anticipation', easing: 'linear', rootOffsetX: 8.8, pelvisDropPx: 3.6, torsoLeanRad: 0.26, headNodRad: 0.02, frontShRad: -0.28, frontElRad: 1.68, backShRad: 1.22, backElRad: 1.38, trailActive: false, clothSwayBias: 0.4 }),
    gauntletKf({ tMs: 1120, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 6.2, pelvisDropPx: 5.0, torsoLeanRad: 0.28, headNodRad: -0.04, frontShRad: -0.58, frontElRad: 1.54, backShRad: 1.06, backElRad: 1.8, trailActive: false, clothSwayBias: 1.8 }),
    gauntletKf({ tMs: 1305, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 6.0, pelvisDropPx: 5.2, torsoLeanRad: 0.29, headNodRad: -0.05, frontShRad: -0.62, frontElRad: 1.52, backShRad: 1.04, backElRad: 1.82, trailActive: false, clothSwayBias: 2.1 }),
    gauntletKf({ tMs: 1322, phase: 'swingArc', easing: 'linear', rootOffsetX: 8.2, pelvisDropPx: 2.5, torsoLeanRad: 0.06, headNodRad: -0.11, frontShRad: 0.92, frontElRad: 0.84, backShRad: 0.84, backElRad: 1.84, trailActive: true, clothSwayBias: -1.1 }),
    gauntletKf({ tMs: 1331, phase: 'swingArc', easing: 'linear', rootOffsetX: 9.2, pelvisDropPx: 1.1, torsoLeanRad: -0.07, headNodRad: -0.15, frontShRad: 1.64, frontElRad: 0.42, backShRad: 0.72, backElRad: 1.84, trailActive: true, clothSwayBias: -2.1 }),
    gauntletKf({ tMs: 1340, phase: 'contact', easing: 'linear', rootOffsetX: 10.0, pelvisDropPx: 0.0, torsoLeanRad: -0.18, headNodRad: -0.18, frontShRad: 2.24, frontElRad: 0.1, backShRad: 0.62, backElRad: 1.84, trailActive: true, clothSwayBias: -3.0 }),
    gauntletKf({ tMs: 1435, phase: 'contact', easing: 'linear', rootOffsetX: 9.8, pelvisDropPx: 0.2, torsoLeanRad: -0.16, headNodRad: -0.16, frontShRad: 2.18, frontElRad: 0.14, backShRad: 0.66, backElRad: 1.84, trailActive: true, clothSwayBias: -2.6 }),
    gauntletKf({ tMs: 1460, phase: 'followThrough', easing: 'linear', rootOffsetX: 8.6, pelvisDropPx: 1.4, torsoLeanRad: -0.04, headNodRad: -0.08, frontShRad: 1.62, frontElRad: 0.64, backShRad: 0.78, backElRad: 1.8, trailActive: false, clothSwayBias: -1.6 }),
    gauntletKf({ tMs: 1555, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 3.4, pelvisDropPx: 2.6, torsoLeanRad: 0.14, headNodRad: 0.04, frontShRad: 0.56, frontElRad: 1.64, backShRad: 0.96, backElRad: 1.74, trailActive: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 1640, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 3.1, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.36, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 1860, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03, frontShRad: 0.3, frontElRad: 1.8, backShRad: 1.04, backElRad: 1.72, trailActive: false, clothSwayBias: 2.1 }),
    gauntletKf({ tMs: 2070, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.7, torsoLeanRad: 0.16, headNodRad: 0.06, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 2220, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_GRAZE_CLIP: WeaponAnimClip = {
  id: 'gauntlets_graze',
  verdictKey: 'graze',
  durationMs: 1140,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 170, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.7, torsoLeanRad: 0.36, headNodRad: 0.09, frontShRad: 0.16, frontElRad: 1.84, backShRad: 1.12, backElRad: 1.7, trailActive: false, clothSwayBias: -1.6 }),
    gauntletKf({ tMs: 255, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.4, pelvisDropPx: 4.1, torsoLeanRad: 0.42, headNodRad: 0.1, frontShRad: 0.12, frontElRad: 1.84, backShRad: 1.14, backElRad: 1.7, trailActive: false, clothSwayBias: -2.0 }),
    gauntletKf({ tMs: 312, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.1, pelvisDropPx: 3.9, torsoLeanRad: 0.4, headNodRad: 0.09, frontShRad: 0.06, frontElRad: 1.82, backShRad: 1.12, backElRad: 1.7, trailActive: false, clothSwayBias: -1.8 }),
    gauntletKf({ tMs: 340, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.0, pelvisDropPx: 3.1, torsoLeanRad: 0.14, headNodRad: 0.04, frontShRad: -0.26, frontElRad: 1.78, backShRad: 1.08, backElRad: 1.74, trailActive: false, clothSwayBias: 0.6 }),
    gauntletKf({ tMs: 405, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 3.2, torsoLeanRad: 0.12, headNodRad: 0.04, frontShRad: -0.32, frontElRad: 1.76, backShRad: 1.06, backElRad: 1.76, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 422, phase: 'swingArc', easing: 'linear', rootOffsetX: 1.2, pelvisDropPx: 2.9, torsoLeanRad: 0.24, headNodRad: 0.06, frontShRad: 0.7, frontElRad: 0.92, backShRad: 0.92, backElRad: 1.82, trailActive: true, clothSwayBias: -1.0 }),
    gauntletKf({ tMs: 435, phase: 'contact', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 2.8, torsoLeanRad: 0.3, headNodRad: 0.08, frontShRad: 1.52, frontElRad: 0.1, backShRad: 0.82, backElRad: 1.86, trailActive: true, clothSwayBias: -1.9 }),
    gauntletKf({ tMs: 490, phase: 'contact', easing: 'linear', rootOffsetX: 3.0, pelvisDropPx: 2.8, torsoLeanRad: 0.28, headNodRad: 0.08, frontShRad: 1.46, frontElRad: 0.16, backShRad: 0.84, backElRad: 1.84, trailActive: true, clothSwayBias: -1.5 }),
    gauntletKf({ tMs: 515, phase: 'followThrough', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 2.8, torsoLeanRad: 0.22, headNodRad: 0.06, frontShRad: 0.96, frontElRad: 0.94, backShRad: 0.94, backElRad: 1.78, trailActive: false, clothSwayBias: -0.8 }),
    gauntletKf({ tMs: 600, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: -0.1, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.36, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 820, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03, frontShRad: 0.3, frontElRad: 1.8, backShRad: 1.04, backElRad: 1.72, trailActive: false, clothSwayBias: 1.8 }),
    gauntletKf({ tMs: 990, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.06, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 1140, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_WHIFF_CLIP: WeaponAnimClip = {
  id: 'gauntlets_whiff',
  verdictKey: 'whiff',
  durationMs: 1140,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 170, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 3.7, torsoLeanRad: 0.36, headNodRad: 0.09, frontShRad: 0.16, frontElRad: 1.84, backShRad: 1.12, backElRad: 1.7, trailActive: false, clothSwayBias: -1.6 }),
    gauntletKf({ tMs: 245, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.4, pelvisDropPx: 4.1, torsoLeanRad: 0.42, headNodRad: 0.1, frontShRad: 0.1, frontElRad: 1.84, backShRad: 1.14, backElRad: 1.7, trailActive: false, clothSwayBias: -2.0 }),
    gauntletKf({ tMs: 296, phase: 'dashCarry', easing: 'linear', rootOffsetX: 1.1, pelvisDropPx: 3.9, torsoLeanRad: 0.4, headNodRad: 0.09, frontShRad: 0.04, frontElRad: 1.82, backShRad: 1.12, backElRad: 1.7, trailActive: false, clothSwayBias: -1.8 }),
    gauntletKf({ tMs: 320, phase: 'anticipation', easing: 'linear', rootOffsetX: -1.2, pelvisDropPx: 3.2, torsoLeanRad: 0.12, headNodRad: 0.04, frontShRad: -0.34, frontElRad: 1.78, backShRad: 1.08, backElRad: 1.74, trailActive: false, clothSwayBias: 0.6 }),
    gauntletKf({ tMs: 392, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -1.5, pelvisDropPx: 3.4, torsoLeanRad: 0.08, headNodRad: 0.03, frontShRad: -0.4, frontElRad: 1.76, backShRad: 1.06, backElRad: 1.76, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 410, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.4, pelvisDropPx: 3.4, torsoLeanRad: 0.26, headNodRad: 0.07, frontShRad: 0.72, frontElRad: 0.86, backShRad: 0.86, backElRad: 1.82, trailActive: true, clothSwayBias: -1.5 }),
    gauntletKf({ tMs: 432, phase: 'swingArc', easing: 'linear', rootOffsetX: 6.2, pelvisDropPx: 4.1, torsoLeanRad: 0.38, headNodRad: 0.12, frontShRad: 1.48, frontElRad: 0.06, backShRad: 0.72, backElRad: 1.86, trailActive: true, clothSwayBias: -2.6 }),
    gauntletKf({ tMs: 505, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 6.4, pelvisDropPx: 4.4, torsoLeanRad: 0.39, headNodRad: 0.13, frontShRad: 1.38, frontElRad: 0.22, backShRad: 0.78, backElRad: 1.84, trailActive: false, clothSwayBias: -2.1 }),
    gauntletKf({ tMs: 600, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 3.1, torsoLeanRad: 0.16, headNodRad: 0.05, frontShRad: 0.38, frontElRad: 1.74, backShRad: 1.0, backElRad: 1.74, trailActive: false, clothSwayBias: 0.6 }),
    gauntletKf({ tMs: 820, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03, frontShRad: 0.3, frontElRad: 1.8, backShRad: 1.04, backElRad: 1.72, trailActive: false, clothSwayBias: 1.8 }),
    gauntletKf({ tMs: 990, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.06, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 1140, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_BACKLASH_CLIP: WeaponAnimClip = {
  id: 'gauntlets_backlash',
  verdictKey: 'backlash',
  durationMs: GAUNTLETS_BACKLASH_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 90, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.9, torsoLeanRad: 0.04, headNodRad: 0.02, frontShRad: -0.46, frontElRad: 1.78, backShRad: 1.12, backElRad: 1.74, trailActive: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 175, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 3.1, torsoLeanRad: 0.28, headNodRad: 0.07, frontShRad: 1.05, frontElRad: 0.62, backShRad: 0.86, backElRad: 1.84, trailActive: true, clothSwayBias: -1.5 }),
    gauntletKf({ tMs: 222, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0, pelvisDropPx: 3.3, torsoLeanRad: 0.36, headNodRad: 0.1, frontShRad: 1.66, frontElRad: 0.08, backShRad: 0.72, backElRad: 1.9, trailActive: true, clothSwayBias: -2.4 }),
    gauntletKf({ tMs: 240, phase: 'contact', easing: 'linear', rootOffsetX: 0, pelvisDropPx: 3.7, torsoLeanRad: 0.04, headNodRad: -0.06, frontShRad: 0.62, frontElRad: 1.24, backShRad: 0.98, backElRad: 1.88, trailActive: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 258, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 4.1, torsoLeanRad: -0.26, headNodRad: -0.22, frontShRad: -0.34, frontElRad: 2.08, backShRad: 1.24, backElRad: 1.86, trailActive: false, clothSwayBias: 2.6 }),
    gauntletKf({ tMs: 410, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: -0.16, headNodRad: -0.14, frontShRad: -0.12, frontElRad: 1.96, backShRad: 1.14, backElRad: 1.8, trailActive: false, clothSwayBias: 1.7 }),
    gauntletKf({ tMs: 600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.5, torsoLeanRad: 0.08, headNodRad: 0.02, frontShRad: 0.24, frontElRad: 1.82, backShRad: 1.04, backElRad: 1.74, trailActive: false, allowFullExtension: false, clothSwayBias: 0.6 }),
    gauntletKf({ tMs: GAUNTLETS_BACKLASH_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'gauntlets_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: GAUNTLETS_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gauntletKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
    gauntletKf({ tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.8, torsoLeanRad: -0.06, headNodRad: -0.04, frontShRad: -0.32, frontElRad: 1.56, backShRad: 1.18, backElRad: 1.44, trailActive: false, allowFullExtension: false, clothSwayBias: 0.9 }),
    gauntletKf({ tMs: 390, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0.4, pelvisDropPx: 2.3, torsoLeanRad: 0.04, headNodRad: 0.0, frontShRad: 0.26, frontElRad: 1.52, backShRad: 0.78, backElRad: 1.54, trailActive: false, allowFullExtension: false, clothSwayBias: -0.2 }),
    gauntletKf({ tMs: GAUNTLETS_VICTORY_SLAM_MS, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.8, pelvisDropPx: 3.1, torsoLeanRad: 0.12, headNodRad: 0.06, frontShRad: 0.82, frontElRad: 1.48, backShRad: 0.38, backElRad: 1.66, trailActive: false, allowFullExtension: false, clothSwayBias: -1.1 }),
    gauntletKf({ tMs: 660, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 2.9, torsoLeanRad: 0.1, headNodRad: 0.04, frontShRad: 0.8, frontElRad: 1.5, backShRad: 0.4, backElRad: 1.66, trailActive: false, allowFullExtension: false, clothSwayBias: -0.5 }),
    gauntletKf({ tMs: 880, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.3, pelvisDropPx: 2.0, torsoLeanRad: 0.04, headNodRad: -0.04, frontShRad: 0.32, frontElRad: 1.46, backShRad: 0.86, backElRad: 1.38, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    gauntletKf({ tMs: 1120, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 1.6, torsoLeanRad: -0.02, headNodRad: -0.06, frontShRad: 0.22, frontElRad: 1.24, backShRad: 1.32, backElRad: 1.18, trailActive: false, allowFullExtension: false, clothSwayBias: 0.7 }),
    gauntletKf({ tMs: 1360, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 1.9, torsoLeanRad: 0.06, headNodRad: -0.02, frontShRad: -0.12, frontElRad: 1.52, backShRad: 1.06, backElRad: 1.64, trailActive: false, allowFullExtension: false, clothSwayBias: -0.3 }),
    gauntletKf({ tMs: 1600, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 2.1, torsoLeanRad: 0.12, headNodRad: 0.03, frontShRad: 0.24, frontElRad: 1.7, backShRad: 1.04, backElRad: 1.7, trailActive: false, allowFullExtension: false, clothSwayBias: 0.15 }),
    gauntletKf({ tMs: GAUNTLETS_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, trailActive: false, allowFullExtension: false, clothSwayBias: 0.2 }),
  ],
};

export const GAUNTLETS_CLIP_SET = {
  idle: GAUNTLETS_IDLE_CLIP,
  normal: GAUNTLETS_NORMAL_CLIP,
  crit: GAUNTLETS_CRIT_CLIP,
  graze: GAUNTLETS_GRAZE_CLIP,
  whiff: GAUNTLETS_WHIFF_CLIP,
  victory_flourish: GAUNTLETS_VICTORY_FLOURISH_CLIP,
} as const;
