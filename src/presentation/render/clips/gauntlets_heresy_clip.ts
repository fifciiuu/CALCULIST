import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import { ECLIPSE_WARP_CROSSUP_MS } from '../heresy_warp.ts';
import {
  GAUNTLETS_CRIT_CLIP,
  GAUNTLETS_CRIT_GUARD_BREAK_DURATION_MS,
  GAUNTLETS_CRIT_GUARD_BREAK_START_MS,
} from './gauntlets_clips.ts';

export const GAUNTLETS_HERESY_PREFIX_END_MS = 1460;
export const GAUNTLETS_HERESY_HIT1_ABS_MS = 450;
export const GAUNTLETS_HERESY_HIT2_ABS_MS = 670;
export const GAUNTLETS_HERESY_HIT3_ABS_MS = 890;
export const GAUNTLETS_HERESY_HIT4_ABS_MS = 1340;
export const GAUNTLETS_HERESY_WARP_START_MS = 1760;
export const GAUNTLETS_HERESY_WARP_DURATION_MS = ECLIPSE_WARP_CROSSUP_MS;
export const GAUNTLETS_HERESY_WARP_MID_MS = GAUNTLETS_HERESY_WARP_START_MS + GAUNTLETS_HERESY_WARP_DURATION_MS * 0.5;
export const GAUNTLETS_HERESY_WARP_END_MS = GAUNTLETS_HERESY_WARP_START_MS + GAUNTLETS_HERESY_WARP_DURATION_MS;
export const GAUNTLETS_HERESY_GLINT_START_MS = 1930;
export const GAUNTLETS_HERESY_GLINT_END_MS = 2105;
export const GAUNTLETS_HERESY_HIT5_ABS_MS = 2170;
export const GAUNTLETS_HERESY_LAND_MS = 2480;
export const GAUNTLETS_HERESY_COMPRESS_END_MS = 2720;
export const GAUNTLETS_HERESY_BACKHOP_START_MS = 3080;
export const GAUNTLETS_HERESY_DURATION_MS = 3740;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface HeresyGauntletKeyInput {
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

// Dual-hand forward-kinematics builder matching GAUNTLETS_CRIT_CLIP (0 wrist error, VIOL 0 across 4ms)
function heresyGauntletKf(k: HeresyGauntletKeyInput): WeaponAnimKeyframe {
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

const GAUNTLETS_CRIT_PREFIX_KEYFRAMES: readonly WeaponAnimKeyframe[] = GAUNTLETS_CRIT_CLIP.keyframes.filter(
  (kf) => kf.tMs <= GAUNTLETS_HERESY_PREFIX_END_MS,
);

const GAUNTLETS_HERESY_FINALE_KEYFRAMES: readonly WeaponAnimKeyframe[] = [
  heresyGauntletKf({
    tMs: 1560, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: 4.5, pelvisDropPx: 2.8, torsoLeanRad: 0.14, headNodRad: -0.1,
    frontShRad: 0.52, frontElRad: 1.66, backShRad: 0.96, backElRad: 1.74,
    trailActive: false, clothSwayBias: 0.4,
  }),
  heresyGauntletKf({
    tMs: 1690, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 1.2, pelvisDropPx: 4.4, torsoLeanRad: 0.18, headNodRad: -0.22,
    frontShRad: 0.18, frontElRad: 1.84, backShRad: 0.88, backElRad: 1.78,
    trailActive: false, clothSwayBias: 1.4,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_WARP_START_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: 0.8, pelvisDropPx: 4.8, torsoLeanRad: 0.22, headNodRad: -0.24,
    frontShRad: 0.14, frontElRad: 1.86, backShRad: 0.86, backElRad: 1.8,
    trailActive: false, clothSwayBias: 1.8,
  }),
  heresyGauntletKf({
    tMs: 1792, phase: 'anticipation', easing: 'linear',
    rootOffsetX: 0.4, pelvisDropPx: 3.8, torsoLeanRad: 0.08, headNodRad: -0.1,
    frontShRad: 0.86, frontElRad: 1.42, backShRad: 1.38, backElRad: 1.74,
    trailActive: false, clothSwayBias: 1.5,
  }),
  heresyGauntletKf({
    tMs: 1824, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -0.3, pelvisDropPx: 2.2, torsoLeanRad: -0.08, headNodRad: 0.06,
    frontShRad: 1.54, frontElRad: 1.02, backShRad: 1.82, backElRad: 1.7,
    trailActive: false, clothSwayBias: 1.9,
  }),
  heresyGauntletKf({
    tMs: 1852, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -1.0, pelvisDropPx: 1.2, torsoLeanRad: -0.2, headNodRad: 0.18,
    frontShRad: 2.0, frontElRad: 0.7, backShRad: 2.13, backElRad: 1.67,
    trailActive: false, clothSwayBias: 2.2,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_WARP_END_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -1.0, pelvisDropPx: 1.0, torsoLeanRad: -0.22, headNodRad: 0.2,
    frontShRad: 2.0, frontElRad: 0.7, backShRad: 2.13, backElRad: 1.67,
    trailActive: false, clothSwayBias: 2.5,
  }),
  heresyGauntletKf({
    tMs: 2110, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.4, pelvisDropPx: 0.8, torsoLeanRad: -0.24, headNodRad: 0.22,
    frontShRad: 2.03, frontElRad: 0.72, backShRad: 2.15, backElRad: 1.68,
    trailActive: false, clothSwayBias: 2.8,
  }),
  heresyGauntletKf({
    tMs: 2140, phase: 'swingArc', easing: 'linear',
    rootOffsetX: 1.4, pelvisDropPx: 1.6, torsoLeanRad: 0.12, headNodRad: 0.2,
    frontShRad: 1.48, frontElRad: 0.36, backShRad: 0.65, backElRad: 2.23,
    trailActive: true, clothSwayBias: -1.6,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_HIT5_ABS_MS, phase: 'contact', easing: 'linear',
    rootOffsetX: 3.2, pelvisDropPx: 2.2, torsoLeanRad: 0.36, headNodRad: 0.22,
    frontShRad: 0.52, frontElRad: 0.72, backShRad: -0.62, backElRad: 1.82,
    trailActive: true, clothSwayBias: -3.0,
  }),
  heresyGauntletKf({
    tMs: 2260, phase: 'contact', easing: 'linear',
    rootOffsetX: 3.0, pelvisDropPx: 2.4, torsoLeanRad: 0.34, headNodRad: 0.2,
    frontShRad: 0.48, frontElRad: 0.78, backShRad: -0.6, backElRad: 1.84,
    trailActive: true, clothSwayBias: -2.4,
  }),
  heresyGauntletKf({
    tMs: 2360, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 1.4, pelvisDropPx: 2.6, torsoLeanRad: 0.24, headNodRad: 0.14,
    frontShRad: 0.12, frontElRad: 1.62, backShRad: 0.76, backElRad: 1.72,
    trailActive: false, clothSwayBias: -1.0,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_LAND_MS, phase: 'crouch', easing: 'easeInQuad',
    rootOffsetX: 0.6, pelvisDropPx: 4.8, torsoLeanRad: 0.3, headNodRad: 0.12,
    frontShRad: -0.08, frontElRad: 1.72, backShRad: 0.92, backElRad: 1.68,
    trailActive: false, clothSwayBias: 0.4,
  }),
  heresyGauntletKf({
    tMs: 2600, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: 0.4, pelvisDropPx: 5.4, torsoLeanRad: 0.32, headNodRad: 0.1,
    frontShRad: -0.14, frontElRad: 1.76, backShRad: 0.96, backElRad: 1.66,
    trailActive: false, clothSwayBias: 0.9,
  }),
  heresyGauntletKf({
    tMs: 2840, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: 0.2, pelvisDropPx: 3.1, torsoLeanRad: 0.18, headNodRad: 0.06,
    frontShRad: 0.32, frontElRad: 1.76, backShRad: 1.0, backElRad: 1.72,
    trailActive: false, clothSwayBias: 0.3,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_BACKHOP_START_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: 0.0, pelvisDropPx: 3.2, torsoLeanRad: 0.14, headNodRad: 0.05,
    frontShRad: 0.36, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72,
    trailActive: false, clothSwayBias: 0.9,
  }),
  heresyGauntletKf({
    tMs: 3340, phase: 'backHop', easing: 'easeOutQuad',
    rootOffsetX: -0.8, pelvisDropPx: 2.0, torsoLeanRad: 0.1, headNodRad: 0.03,
    frontShRad: 0.3, frontElRad: 1.8, backShRad: 1.04, backElRad: 1.72,
    trailActive: false, clothSwayBias: 2.1,
  }),
  heresyGauntletKf({
    tMs: 3580, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: -0.2, pelvisDropPx: 2.7, torsoLeanRad: 0.16, headNodRad: 0.06,
    frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.7,
  }),
  heresyGauntletKf({
    tMs: GAUNTLETS_HERESY_DURATION_MS, phase: 'land', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05,
    frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
  }),
];

export const GAUNTLETS_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'gauntlets_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: GAUNTLETS_HERESY_DURATION_MS,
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
  ],
  glintWindows: [
    { startMs: 965, endMs: 1310, airPullIntervalMs: 42 },
    { startMs: GAUNTLETS_HERESY_GLINT_START_MS, endMs: GAUNTLETS_HERESY_GLINT_END_MS, airPullIntervalMs: 36 },
  ],
  hitSlashStyles: ['gauntlet_jab', 'gauntlet_jab', 'gauntlet_jab', 'gauntlet_uppercut', null],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: 160, laneT: 0, easing: 'easeInQuad' },
      { tMs: 360, laneT: 1, easing: 'easeOutQuad' },
      { tMs: GAUNTLETS_HERESY_WARP_START_MS, laneT: 1, easing: 'linear' },
      { tMs: GAUNTLETS_HERESY_WARP_END_MS, laneT: 1, yOffsetPx: -105, easing: 'linear' },
      { tMs: GAUNTLETS_HERESY_HIT5_ABS_MS, laneT: 1, yOffsetPx: -90, easing: 'easeInQuad' },
      { tMs: GAUNTLETS_HERESY_LAND_MS, laneT: 1, yOffsetPx: 0, easing: 'easeInQuad' },
      { tMs: GAUNTLETS_HERESY_BACKHOP_START_MS, laneT: 1, yOffsetPx: 0, easing: 'linear' },
      { tMs: 3600, laneT: 0, yOffsetPx: -12, easing: 'easeOutQuad' },
      { tMs: GAUNTLETS_HERESY_DURATION_MS, laneT: 0, yOffsetPx: 0, easing: 'easeInOutCubic' },
    ],
  },
  keyframes: [...GAUNTLETS_CRIT_PREFIX_KEYFRAMES, ...GAUNTLETS_HERESY_FINALE_KEYFRAMES],
};
