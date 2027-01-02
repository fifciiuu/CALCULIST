import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { ASTRAL_ORB_IDLE_ANGLE_RAD, ASTRAL_ORB_IDLE_ELBOW_FLEX_RAD } from './astral_orb_clips.ts';

export const ASTRAL_ORB_HERESY_DURATION_MS = 7950;
export const ASTRAL_ORB_HERESY_ORB_RELEASE_MS = 240;
export const ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS = 420;
export const ASTRAL_ORB_HERESY_ORBIT1_LAUNCH_MS = 500;
export const ASTRAL_ORB_HERESY_HIT1_ABS_MS = 1060;
export const ASTRAL_ORB_HERESY_ORBIT2_LAUNCH_MS = 1060;
export const ASTRAL_ORB_HERESY_HIT2_ABS_MS = 1580;
export const ASTRAL_ORB_HERESY_ORBIT3_LAUNCH_MS = 1580;
export const ASTRAL_ORB_HERESY_HIT3_ABS_MS = 2100;
export const ASTRAL_ORB_HERESY_SINGULARITY_START_MS = 2100;
export const ASTRAL_ORB_HERESY_MERGE_END_MS = 2500;
export const ASTRAL_ORB_HERESY_COMPRESS_START_MS = ASTRAL_ORB_HERESY_MERGE_END_MS;
export const ASTRAL_ORB_HERESY_RESIST_SNAG_MS = 56;
export const ASTRAL_ORB_HERESY_DRAG_START_MS = ASTRAL_ORB_HERESY_MERGE_END_MS + ASTRAL_ORB_HERESY_RESIST_SNAG_MS;
export const ASTRAL_ORB_HERESY_DRAG_END_MS = 3480;
export const ASTRAL_ORB_HERESY_PINPOINT_START_MS = ASTRAL_ORB_HERESY_DRAG_END_MS;
export const ASTRAL_ORB_HERESY_SILENCE_DURATION_MS = 500;
export const ASTRAL_ORB_HERESY_HIT4_ABS_MS = ASTRAL_ORB_HERESY_PINPOINT_START_MS + ASTRAL_ORB_HERESY_SILENCE_DURATION_MS;
export const ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS = 440;
export const ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS = 260;
export const ASTRAL_ORB_HERESY_DESCENT_START_MS = 5250;
export const ASTRAL_ORB_HERESY_TOUCHDOWN_MS = 6000;
export const ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS = 6260;
export const ASTRAL_ORB_HERESY_REFORM_START_MS = 6380;
export const ASTRAL_ORB_HERESY_REFORM_END_MS = 6620;

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Slow grinding resistance for first 70%, then rapid inward collapse in final 30% as Hero overpowers gravity
export function sampleEventHorizonCompression(compressU: number): number {
  const c = clamp01(compressU);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  if (c < 0.7) return 0.35 * Math.pow(c / 0.7, 1.35);
  return clamp01(0.35 + 0.65 * Math.pow((c - 0.7) / 0.3, 1.65));
}

interface OrbHeresyKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponAngleRad?: number | undefined;
  readonly frontShAngRad?: number | undefined;
  readonly mainHandLocalX?: number | undefined;
  readonly mainHandLocalY?: number | undefined;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly expressiveSwing?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

function orbHeresyKf(k: OrbHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;
  const clampedWrist = Math.max(-0.22, Math.min(0.22, k.wristOffsetRad ?? 0));

  let mainX: number;
  let mainY: number;
  let weaponAngleRad: number;
  if (k.mainHandLocalX !== undefined && k.mainHandLocalY !== undefined) {
    let mdx = k.mainHandLocalX + k.rootOffsetX - shX;
    let mdy = k.mainHandLocalY - shY;
    const mdist = Math.hypot(mdx, mdy);
    const maxMain = 15.7;
    const minMain = 7.2;
    if (mdist > maxMain && mdist > 1e-4) { const s = maxMain / mdist; mdx *= s; mdy *= s; }
    else if (mdist < minMain && mdist > 1e-4) { const s = minMain / mdist; mdx *= s; mdy *= s; }
    mainX = shX + mdx;
    mainY = shY + mdy;
    const d = Math.max(minMain, Math.min(maxMain, Math.hypot(mdx, mdy)));
    const l1 = HUMANOID_UPPER_ARM;
    const l2 = HUMANOID_FORE_ARM;
    const cosPhi = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const cosEl = Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
    const targetAng = Math.atan2(mdx, mdy);
    const shAng = targetAng - Math.acos(cosPhi);
    const effForeAng = shAng + (Math.PI - Math.acos(cosEl));
    weaponAngleRad = Math.PI * 0.5 - effForeAng + clampedWrist;
  } else if (k.frontShAngRad !== undefined) {
    const shAng = Math.max(-2.35, Math.min(2.25, k.frontShAngRad));
    const effForeAng = shAng + k.elbowFlexRad;
    weaponAngleRad = Math.PI * 0.5 - effForeAng + clampedWrist;
    mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
    mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  } else {
    weaponAngleRad = k.weaponAngleRad ?? ASTRAL_ORB_IDLE_ANGLE_RAD;
    const foreAxis = weaponAngleRad - clampedWrist;
    const foreAng = Math.PI * 0.5 - foreAxis;
    const rawShAng = foreAng - k.elbowFlexRad;
    const shAng = rawShAng > 2.25 ? 2.25 : rawShAng < -1.85 ? -1.85 : rawShAng;
    const effForeAng = shAng + k.elbowFlexRad;
    mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
    mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  }

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  let offX = k.offHandLocalX ?? 14.0;
  let offY = k.offHandLocalY ?? -15.0;
  const odx = offX + k.rootOffsetX - backShX;
  const ody = offY - backShY;
  const odist = Math.hypot(odx, ody);
  const maxOffReach = 15.6;
  const minOffReach = 7.4;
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

function idleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return orbHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.8,
    torsoLeanRad: 0.06,
    headNodRad: 0.02,
    weaponAngleRad: ASTRAL_ORB_IDLE_ANGLE_RAD,
    elbowFlexRad: ASTRAL_ORB_IDLE_ELBOW_FLEX_RAD,
    wristOffsetRad: -0.04,
    offHandLocalX: 13.8,
    offHandLocalY: -14.8,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.14,
  });
}

// Phase A clasp_struggle: high-frequency alternating strain tremor converging nonlinearly 1:1 with Event Horizon
function buildClaspStruggleKeyframes(): readonly WeaponAnimKeyframe[] {
  const frames: WeaponAnimKeyframe[] = [];
  const startMs = ASTRAL_ORB_HERESY_COMPRESS_START_MS;
  const spanMs = ASTRAL_ORB_HERESY_DRAG_END_MS - startMs;
  const steps = 21;
  const startMainX = 0.6; const startMainY = -24.4;
  const startOffX = 18.2; const startOffY = -26.4;
  const lockMainX = 10.2; const lockMainY = -25.4;
  const lockOffX = 10.8; const lockOffY = -25.4;

  for (let i = 0; i < steps; i += 1) {
    const u = i / steps;
    const tMs = Math.floor(startMs + u * spanMs);
    const shrink = sampleEventHorizonCompression(u);
    const sign = i % 2 === 0 ? 1 : -1;
    const tremorFade = i === 0 ? 0.55 : i >= steps - 1 ? 0.65 : 1.0;
    const amp = (1.42 + 0.3 * Math.sin(u * Math.PI)) * tremorFade;
    const mainX = startMainX + (lockMainX - startMainX) * shrink + sign * amp * 0.92;
    const mainY = startMainY + (lockMainY - startMainY) * shrink - sign * amp * 0.54;
    const offX = startOffX + (lockOffX - startOffX) * shrink - sign * amp * 0.92;
    const offY = startOffY + (lockOffY - startOffY) * shrink + sign * amp * 0.54;
    frames.push(
      orbHeresyKf({
        tMs,
        phase: 'land',
        easing: 'linear',
        rootOffsetX: -0.45 + sign * 0.14,
        pelvisDropPx: 0.65 + u * 0.25,
        torsoLeanRad: 0.04 + u * 0.04 + sign * 0.016,
        headNodRad: 0.02 + u * 0.03 - sign * 0.014,
        mainHandLocalX: mainX,
        mainHandLocalY: mainY,
        elbowFlexRad: 0.95,
        offHandLocalX: offX,
        offHandLocalY: offY,
        trailActive: false,
        expressiveSwing: true,
        clothSwayBias: 1.9 + u * 0.65,
      }),
    );
  }
  return frames;
}

function claspLockKf(tMs: number, easing?: AnimEasingId): WeaponAnimKeyframe {
  return orbHeresyKf({
    tMs,
    phase: 'land',
    easing,
    rootOffsetX: -0.35,
    pelvisDropPx: 0.9,
    torsoLeanRad: 0.08,
    headNodRad: 0.05,
    mainHandLocalX: 10.3,
    mainHandLocalY: -25.4,
    elbowFlexRad: 0.88,
    offHandLocalX: 10.7,
    offHandLocalY: -25.4,
    trailActive: false,
    expressiveSwing: true,
    clothSwayBias: 0.85,
  });
}

function wideAscensionSpreadKf(tMs: number, easing: AnimEasingId, trailActive: boolean): WeaponAnimKeyframe {
  return orbHeresyKf({
    tMs,
    phase: 'land',
    easing,
    rootOffsetX: -0.85,
    pelvisDropPx: 0.3,
    torsoLeanRad: -0.1,
    headNodRad: -0.16,
    frontShAngRad: -1.89,
    elbowFlexRad: 0.14,
    wristOffsetRad: 0.0,
    offHandLocalX: 16.0,
    offHandLocalY: -35.8,
    trailActive,
    expressiveSwing: true,
    clothSwayBias: 3.4,
  });
}

export const ASTRAL_ORB_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'astral_orb_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: ASTRAL_ORB_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: ASTRAL_ORB_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: [
    idleAnchorKf(0, 'anticipation'),
    orbHeresyKf({ tMs: 240, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 1.2, torsoLeanRad: -0.06, headNodRad: -0.06, weaponAngleRad: -0.46, elbowFlexRad: 0.86, wristOffsetRad: -0.06, offHandLocalX: 14.8, offHandLocalY: -22.8, trailActive: false, expressiveSwing: true, clothSwayBias: 1.2 }),
    orbHeresyKf({ tMs: 460, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.5, pelvisDropPx: 0.6, torsoLeanRad: -0.08, headNodRad: -0.08, weaponAngleRad: -0.78, elbowFlexRad: 0.72, wristOffsetRad: -0.06, offHandLocalX: 15.8, offHandLocalY: -27.2, trailActive: false, expressiveSwing: true, clothSwayBias: 1.5 }),
    orbHeresyKf({ tMs: 680, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.1, pelvisDropPx: 0.7, torsoLeanRad: 0.08, headNodRad: 0.02, mainHandLocalX: 10.4, mainHandLocalY: -13.6, elbowFlexRad: 0.72, offHandLocalX: 16.4, offHandLocalY: -16.8, trailActive: true, expressiveSwing: true, clothSwayBias: 1.2 }),
    orbHeresyKf({ tMs: 880, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.5, pelvisDropPx: 0.6, torsoLeanRad: 0.04, headNodRad: -0.02, mainHandLocalX: 12.2, mainHandLocalY: -22.4, elbowFlexRad: 0.56, offHandLocalX: 12.4, offHandLocalY: -29.2, trailActive: true, expressiveSwing: true, clothSwayBias: -0.8 }),
    orbHeresyKf({ tMs: 1040, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.8, pelvisDropPx: 0.55, torsoLeanRad: -0.08, headNodRad: -0.06, mainHandLocalX: 4.8, mainHandLocalY: -31.8, elbowFlexRad: 0.6, offHandLocalX: 18.2, offHandLocalY: -28.6, trailActive: true, expressiveSwing: true, clothSwayBias: -1.6 }),
    orbHeresyKf({ tMs: 1320, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.5, torsoLeanRad: -0.08, headNodRad: -0.06, mainHandLocalX: 11.6, mainHandLocalY: -30.2, elbowFlexRad: 0.62, offHandLocalX: 11.8, offHandLocalY: -20.8, trailActive: true, expressiveSwing: true, clothSwayBias: 1.4 }),
    orbHeresyKf({ tMs: 1560, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 0.7, torsoLeanRad: 0.12, headNodRad: 0.04, mainHandLocalX: 9.8, mainHandLocalY: -13.8, elbowFlexRad: 0.64, offHandLocalX: 18.0, offHandLocalY: -16.2, trailActive: true, expressiveSwing: true, clothSwayBias: -1.6 }),
    orbHeresyKf({ tMs: 1820, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 0.65, torsoLeanRad: -0.04, headNodRad: 0.0, mainHandLocalX: 1.6, mainHandLocalY: -22.8, elbowFlexRad: 0.86, offHandLocalX: 14.2, offHandLocalY: -31.2, trailActive: true, expressiveSwing: true, clothSwayBias: 1.3 }),
    orbHeresyKf({ tMs: 2080, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 0.9, pelvisDropPx: 0.6, torsoLeanRad: 0.12, headNodRad: 0.02, mainHandLocalX: 12.6, mainHandLocalY: -23.6, elbowFlexRad: 0.52, offHandLocalX: 18.4, offHandLocalY: -21.2, trailActive: true, expressiveSwing: true, clothSwayBias: -1.7 }),
    orbHeresyKf({ tMs: 2320, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 0.6, torsoLeanRad: 0.0, headNodRad: -0.02, mainHandLocalX: 0.8, mainHandLocalY: -24.4, elbowFlexRad: 1.0, offHandLocalX: 18.0, offHandLocalY: -26.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.6 }),
    ...buildClaspStruggleKeyframes(),
    claspLockKf(ASTRAL_ORB_HERESY_PINPOINT_START_MS, 'easeOutExpo'),
    claspLockKf(ASTRAL_ORB_HERESY_HIT4_ABS_MS - 36, 'linear'),
    orbHeresyKf({ tMs: ASTRAL_ORB_HERESY_HIT4_ABS_MS - 18, phase: 'land', easing: 'easeOutQuad', rootOffsetX: -0.55, pelvisDropPx: 0.6, torsoLeanRad: -0.04, headNodRad: -0.06, frontShAngRad: -0.96, elbowFlexRad: 0.54, wristOffsetRad: 0.0, offHandLocalX: 14.2, offHandLocalY: -29.2, trailActive: true, expressiveSwing: true, clothSwayBias: -2.2 }),
    wideAscensionSpreadKf(ASTRAL_ORB_HERESY_HIT4_ABS_MS, 'easeOutExpo', true),
    wideAscensionSpreadKf(4620, 'easeOutQuad', false),
    orbHeresyKf({ tMs: 4960, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 0.7, torsoLeanRad: -0.06, headNodRad: -0.06, frontShAngRad: -1.12, elbowFlexRad: 0.62, wristOffsetRad: 0.0, offHandLocalX: 15.8, offHandLocalY: -24.4, trailActive: false, expressiveSwing: true, clothSwayBias: 1.6 }),
    orbHeresyKf({ tMs: 5340, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 1.0, torsoLeanRad: 0.02, headNodRad: 0.0, frontShAngRad: -0.18, elbowFlexRad: 0.88, wristOffsetRad: 0.0, offHandLocalX: 14.6, offHandLocalY: -18.8, trailActive: false, expressiveSwing: true, clothSwayBias: 0.9 }),
    orbHeresyKf({ tMs: 5780, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.35, torsoLeanRad: 0.04, headNodRad: 0.02, weaponAngleRad: 0.14, elbowFlexRad: 0.82, wristOffsetRad: -0.02, offHandLocalX: 14.2, offHandLocalY: -16.2, trailActive: false, expressiveSwing: true, clothSwayBias: 0.45 }),
    orbHeresyKf({ tMs: 6120, phase: 'crouch', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 3.1, torsoLeanRad: 0.1, headNodRad: 0.05, weaponAngleRad: 0.18, elbowFlexRad: 0.88, wristOffsetRad: -0.02, offHandLocalX: 14.0, offHandLocalY: -14.0, trailActive: false, allowFullExtension: false, clothSwayBias: 0.55 }),
    orbHeresyKf({ tMs: 6380, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: -0.04, elbowFlexRad: 0.78, wristOffsetRad: -0.04, offHandLocalX: 14.2, offHandLocalY: -15.4, trailActive: false, allowFullExtension: false, clothSwayBias: 0.3 }),
    orbHeresyKf({ tMs: 6680, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1.88, torsoLeanRad: 0.06, headNodRad: 0.02, weaponAngleRad: 0.05, elbowFlexRad: 0.77, wristOffsetRad: -0.04, offHandLocalX: 13.9, offHandLocalY: -14.9, trailActive: false, allowFullExtension: false, clothSwayBias: 0.18 }),
    idleAnchorKf(ASTRAL_ORB_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};
