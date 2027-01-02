import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS } from '../heresy_warp.ts';
import type { SkeletonArchetypeId } from '../skeleton_types.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const DAGGERS_HERESY_DASH_START_MS = 120;
export const DAGGERS_HERESY_DASH_END_MS = 540;
export const DAGGERS_HERESY_VAULT_START_MS = 580;
export const DAGGERS_HERESY_VAULT_END_MS = 1420;
export const DAGGERS_HERESY_LAND_COMPRESS_END_MS = 1580;
export const DAGGERS_HERESY_TUCK_START_MS = DAGGERS_HERESY_VAULT_START_MS;
export const DAGGERS_HERESY_TUCK_END_MS = DAGGERS_HERESY_VAULT_END_MS;
export const DAGGERS_HERESY_DASH_DESKTOP_PX = 34;
export const DAGGERS_HERESY_DASH_PORTRAIT_PX = 18;
export const DAGGERS_HERESY_VAULT_PEAK_DESKTOP_PX = 24;
export const DAGGERS_HERESY_VAULT_PEAK_PORTRAIT_PX = 18;
export const DAGGERS_HERESY_KNIFE1_LAUNCH_MS = 470;
export const DAGGERS_HERESY_HIT1_ABS_MS = 680;
export const DAGGERS_HERESY_KNIFE2_LAUNCH_MS = 860;
export const DAGGERS_HERESY_HIT2_ABS_MS = 1070;
export const DAGGERS_HERESY_GUARD_START_MS = 1220;
export const DAGGERS_HERESY_KNIFE3_LAUNCH_MS = 1280;
export const DAGGERS_HERESY_HIT3_ABS_MS = 1480;
export const DAGGERS_HERESY_BLINK1_START_MS = 1760;
export const DAGGERS_HERESY_BLINK1_END_MS = DAGGERS_HERESY_BLINK1_START_MS + ECLIPSE_WARP_CROSSUP_MS;
export const DAGGERS_HERESY_GLINT_START_MS = 1950;
export const DAGGERS_HERESY_GLINT_END_MS = 2240;
export const DAGGERS_HERESY_PANIC_START_MS = 1960;
export const DAGGERS_HERESY_PANIC_END_MS = 2220;
export const DAGGERS_HERESY_HIT4_ABS_MS = 2300;
export const DAGGERS_HERESY_HIT4_SLASH_DURATION_MS = 170;
export const DAGGERS_HERESY_BLINK2_START_MS = 2640;
export const DAGGERS_HERESY_BLINK2_END_MS = DAGGERS_HERESY_BLINK2_START_MS + ECLIPSE_WARP_RETURN_MS;
export const DAGGERS_HERESY_SNAP_START_MS = 2860;
export const DAGGERS_HERESY_HIT5_ABS_MS = 2900;
export const DAGGERS_HERESY_DETONATION_DURATION_MS = 330;
export const DAGGERS_HERESY_CATCH_FOOTING_MS = 340;
export const DAGGERS_HERESY_DURATION_MS = 5380;

export const DAGGERS_HERESY_SKIP_PEAK_DESKTOP_PX = 9.0;
export const DAGGERS_HERESY_SKIP_PEAK_PORTRAIT_PX = 6.0;
export const DAGGERS_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;

export const DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 14,
  ClockworkConstruct: 14,
  FloatingCaster: 14,
  HeavyBrute: 12,
  ColossalPinnacle: 8,
};
export const DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 7,
  ClockworkConstruct: 7,
  FloatingCaster: 7,
  HeavyBrute: 6,
  ColossalPinnacle: 4,
};
export const DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 18,
  ClockworkConstruct: 18,
  FloatingCaster: 18,
  HeavyBrute: 15,
  ColossalPinnacle: 10,
};
export const DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 9,
  ClockworkConstruct: 9,
  FloatingCaster: 9,
  HeavyBrute: 7,
  ColossalPinnacle: 5,
};
export const DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 58,
  ClockworkConstruct: 58,
  FloatingCaster: 58,
  HeavyBrute: 32,
  ColossalPinnacle: 15,
};
export const DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 26,
  ClockworkConstruct: 26,
  FloatingCaster: 26,
  HeavyBrute: 15,
  ColossalPinnacle: 7,
};

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface DaggerHeresyKeyInput {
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
  readonly offHandLocalX: number;
  readonly offHandLocalY: number;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly expressiveSwing?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics assassin builder obeying <= 0.65 rad wrist cap across facing = +1 & -1
function daggerHeresyKf(k: DaggerHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;

  const shAng = Math.max(-1.45, Math.min(2.15, k.frontShAngRad));
  const elbowFlex = Math.max(0.24, Math.min(2.25, k.elbowFlexRad));
  const effForeAng = shAng + elbowFlex;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  const foreAxis = Math.PI * 0.5 - effForeAng;
  const clampedWrist = Math.max(-0.28, Math.min(0.28, k.wristOffsetRad ?? 0));
  const weaponAngleRad = foreAxis + clampedWrist;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX;
  let offY = k.offHandLocalY;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 14.6;
  const minOffReach = 4.6;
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

function daggerHeresyIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return daggerHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 3.1,
    torsoLeanRad: 0.2,
    headNodRad: 0.05,
    frontShAngRad: 0.16,
    elbowFlexRad: 1.18,
    wristOffsetRad: -0.28,
    offHandLocalX: 14.2,
    offHandLocalY: -22.4,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.18,
  });
}

const DAGGERS_HERESY_OPENING_KEYS: readonly WeaponAnimKeyframe[] = [
  daggerHeresyIdleAnchorKf(0, 'anticipation'),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_DASH_START_MS, phase: 'crouch', easing: 'easeInQuad',
    rootOffsetX: 0, pelvisDropPx: 5.4, torsoLeanRad: 0.44, headNodRad: 0.12,
    frontShAngRad: -0.22, elbowFlexRad: 1.48, wristOffsetRad: -0.14, offHandLocalX: 1.2, offHandLocalY: -15.4,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.2,
  }),
  daggerHeresyKf({
    tMs: 350, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 0.8, pelvisDropPx: 5.6, torsoLeanRad: 0.46, headNodRad: 0.14,
    frontShAngRad: 0.68, elbowFlexRad: 1.72, wristOffsetRad: -0.12, offHandLocalX: -0.5, offHandLocalY: -15.5,
    trailActive: false, expressiveSwing: true, clothSwayBias: -2.8,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_KNIFE1_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 1.2, pelvisDropPx: 5.2, torsoLeanRad: 0.42, headNodRad: 0.12,
    frontShAngRad: 1.42, elbowFlexRad: 1.92, wristOffsetRad: -0.1, offHandLocalX: 16.0, offHandLocalY: -25.2,
    trailActive: true, expressiveSwing: true, clothSwayBias: -3.0,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_DASH_END_MS, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: 0.4, pelvisDropPx: 5.6, torsoLeanRad: 0.36, headNodRad: 0.1,
    frontShAngRad: 1.56, elbowFlexRad: 1.96, wristOffsetRad: -0.08, offHandLocalX: 13.8, offHandLocalY: -23.4,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.8,
  }),
  daggerHeresyKf({
    tMs: 700, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 1.2, torsoLeanRad: -0.26, headNodRad: 0.04,
    frontShAngRad: 1.7, elbowFlexRad: 2.02, wristOffsetRad: -0.08, offHandLocalX: 8.6, offHandLocalY: -20.2,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.4,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_KNIFE2_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 0.4, pelvisDropPx: 1.0, torsoLeanRad: 0.28, headNodRad: 0.1,
    frontShAngRad: 1.5, elbowFlexRad: 0.96, wristOffsetRad: 0.08, offHandLocalX: 2.4, offHandLocalY: -19.2,
    trailActive: true, expressiveSwing: true, clothSwayBias: -2.6,
  }),
  daggerHeresyKf({
    tMs: 960, phase: 'contact', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 1.1, torsoLeanRad: 0.22, headNodRad: 0.08,
    frontShAngRad: 0.42, elbowFlexRad: 0.52, wristOffsetRad: 0.1, offHandLocalX: 6.4, offHandLocalY: -19.8,
    trailActive: false, expressiveSwing: true, clothSwayBias: -1.4,
  }),
  daggerHeresyKf({
    tMs: 1150, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.6, pelvisDropPx: 1.5, torsoLeanRad: -0.2, headNodRad: 0.04,
    frontShAngRad: -0.62, elbowFlexRad: 1.08, wristOffsetRad: -0.1, offHandLocalX: 13.6, offHandLocalY: -20.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.1,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_KNIFE3_LAUNCH_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 0.6, pelvisDropPx: 2.2, torsoLeanRad: 0.34, headNodRad: 0.08,
    frontShAngRad: 0.92, elbowFlexRad: 1.12, wristOffsetRad: 0.1, offHandLocalX: 2.2, offHandLocalY: -18.8,
    trailActive: true, expressiveSwing: true, clothSwayBias: -2.6,
  }),
  daggerHeresyKf({
    tMs: 1380, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 0.2, pelvisDropPx: 3.6, torsoLeanRad: 0.32, headNodRad: 0.07,
    frontShAngRad: 1.34, elbowFlexRad: 0.68, wristOffsetRad: 0.08, offHandLocalX: 5.4, offHandLocalY: -19.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: -1.4,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_VAULT_END_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: -0.2, pelvisDropPx: 5.4, torsoLeanRad: 0.3, headNodRad: 0.08,
    frontShAngRad: 0.88, elbowFlexRad: 0.96, wristOffsetRad: -0.06, offHandLocalX: 9.2, offHandLocalY: -20.0,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.1,
  }),
];

const DAGGERS_HERESY_FINALE_KEYS: readonly WeaponAnimKeyframe[] = [
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_LAND_COMPRESS_END_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: -0.4, pelvisDropPx: 5.0, torsoLeanRad: 0.26, headNodRad: 0.06,
    frontShAngRad: -0.24, elbowFlexRad: 1.66, offHandLocalX: 11.8, offHandLocalY: -19.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.0,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK1_START_MS, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: -0.7, pelvisDropPx: 5.0, torsoLeanRad: 0.26, headNodRad: 0.06,
    frontShAngRad: -0.48, elbowFlexRad: 1.84, offHandLocalX: 12.6, offHandLocalY: -19.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.4,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK1_START_MS + 80, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -1.0, pelvisDropPx: 4.8, torsoLeanRad: 0.08, headNodRad: 0.05,
    frontShAngRad: -0.58, elbowFlexRad: 1.84, offHandLocalX: 9.2, offHandLocalY: -19.0,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.8,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK1_END_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.4, pelvisDropPx: 4.8, torsoLeanRad: 0.02, headNodRad: 0.05,
    frontShAngRad: -0.66, elbowFlexRad: 1.88, wristOffsetRad: -0.14, offHandLocalX: 8.8, offHandLocalY: -18.8,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.0,
  }),
  daggerHeresyKf({
    tMs: 2090, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -1.7, pelvisDropPx: 4.9, torsoLeanRad: -0.04, headNodRad: 0.04,
    frontShAngRad: -0.72, elbowFlexRad: 1.92, wristOffsetRad: -0.16, offHandLocalX: 8.6, offHandLocalY: -18.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.25,
  }),
  daggerHeresyKf({
    tMs: 2235, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -1.8, pelvisDropPx: 5.0, torsoLeanRad: -0.06, headNodRad: 0.04,
    frontShAngRad: -0.76, elbowFlexRad: 1.94, wristOffsetRad: -0.16, offHandLocalX: 8.6, offHandLocalY: -18.6,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.4,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_HIT4_ABS_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 3.4, pelvisDropPx: 3.4, torsoLeanRad: 0.38, headNodRad: 0.08,
    frontShAngRad: 1.28, elbowFlexRad: 0.3, wristOffsetRad: 0.14, offHandLocalX: -1.6, offHandLocalY: -19.2,
    perspectiveState: 'horizontal_forehand', trailActive: true, expressiveSwing: true, clothSwayBias: -3.1,
  }),
  daggerHeresyKf({
    tMs: 2470, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 2.6, pelvisDropPx: 3.6, torsoLeanRad: 0.32, headNodRad: 0.06,
    frontShAngRad: 1.14, elbowFlexRad: 0.48, wristOffsetRad: 0.08, offHandLocalX: -1.0, offHandLocalY: -19.6,
    perspectiveState: 'horizontal_forehand', trailActive: false, expressiveSwing: true, clothSwayBias: -2.0,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK2_START_MS, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: 1.8, pelvisDropPx: 3.5, torsoLeanRad: 0.24, headNodRad: 0.05,
    frontShAngRad: 0.96, elbowFlexRad: 0.68, offHandLocalX: 1.4, offHandLocalY: -20.0,
    trailActive: false, expressiveSwing: true, clothSwayBias: -1.1,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK2_START_MS + 55, phase: 'anticipation', easing: 'linear',
    rootOffsetX: 0.2, pelvisDropPx: 3.4, torsoLeanRad: 0.12, headNodRad: 0.04,
    frontShAngRad: 0.46, elbowFlexRad: 1.38, offHandLocalX: 5.8, offHandLocalY: -22.0,
    trailActive: false, expressiveSwing: true, clothSwayBias: 0.2,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_BLINK2_END_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.25, pelvisDropPx: 3.4, torsoLeanRad: 0.08, headNodRad: 0.04,
    frontShAngRad: 0.34, elbowFlexRad: 1.54, wristOffsetRad: -0.1, offHandLocalX: 5.4, offHandLocalY: -22.2,
    trailActive: false, expressiveSwing: true, clothSwayBias: 0.45,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_SNAP_START_MS, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.45, pelvisDropPx: 3.5, torsoLeanRad: 0.06, headNodRad: 0.03,
    frontShAngRad: 0.28, elbowFlexRad: 1.62, wristOffsetRad: -0.12, offHandLocalX: 5.0, offHandLocalY: -22.4,
    trailActive: false, expressiveSwing: true, clothSwayBias: 0.65,
  }),
  daggerHeresyKf({
    tMs: DAGGERS_HERESY_HIT5_ABS_MS, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: 0.85, pelvisDropPx: 3.0, torsoLeanRad: 0.16, headNodRad: 0.02,
    frontShAngRad: -0.78, elbowFlexRad: 1.18, wristOffsetRad: -0.22, offHandLocalX: 15.2, offHandLocalY: -23.4,
    trailActive: true, expressiveSwing: true, clothSwayBias: -2.4,
  }),
  daggerHeresyKf({
    tMs: 3180, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: 0.6, pelvisDropPx: 3.1, torsoLeanRad: 0.14, headNodRad: 0.03,
    frontShAngRad: -0.66, elbowFlexRad: 1.24, wristOffsetRad: -0.2, offHandLocalX: 14.8, offHandLocalY: -23.0,
    trailActive: false, expressiveSwing: true, clothSwayBias: -1.4,
  }),
  daggerHeresyKf({
    tMs: 3680, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: 0.25, pelvisDropPx: 3.15, torsoLeanRad: 0.18, headNodRad: 0.04,
    frontShAngRad: -0.14, elbowFlexRad: 1.22, wristOffsetRad: -0.22, offHandLocalX: 14.4, offHandLocalY: -22.6,
    trailActive: false, allowFullExtension: false, clothSwayBias: -0.2,
  }),
  daggerHeresyIdleAnchorKf(4300, 'land', 'easeInOutCubic'),
  daggerHeresyIdleAnchorKf(DAGGERS_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const DAGGERS_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: DAGGERS_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'throwing_daggers', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: DAGGERS_HERESY_BLINK1_START_MS, laneT: 0 },
      { tMs: DAGGERS_HERESY_BLINK1_START_MS + ECLIPSE_WARP_CROSSUP_MS / 2, laneT: 'crossup' },
      { tMs: DAGGERS_HERESY_BLINK2_START_MS, laneT: 'crossup' },
      { tMs: DAGGERS_HERESY_BLINK2_START_MS + ECLIPSE_WARP_RETURN_MS / 2, laneT: 0 },
      { tMs: DAGGERS_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: [...DAGGERS_HERESY_OPENING_KEYS, ...DAGGERS_HERESY_FINALE_KEYS],
};
