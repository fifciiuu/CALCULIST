import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const SWORD_IDLE_ANGLE_RAD = -2.4;
export const SWORD_VICTORY_DURATION_MS = 2700;
export const SWORD_VICTORY_PLANT_X = 8.6;
export const SWORD_VICTORY_PLANT_Y = -25.5;
export const GRIP_OFF_2H = -6.6;
export const GRIP_OFF_VOM_TAG = -7.0;

const HUM_UPPER_ARM = 8.4;
const HUM_FORE_ARM = 8.2;
const HUM_PELVIS_H = 18;
const HUM_TORSO_L = 12;
const HUM_FRONT_SH_X = -4.8;
const HUM_SH_Y = 1.2;
const TAU = Math.PI * 2;

export interface SwordKfInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly px: number;
  readonly py: number;
  readonly offX?: number | undefined;
  readonly offY?: number | undefined;
  readonly angleRad: number;
  readonly wristNeutral?: number | undefined;
  readonly gripOffDist?: number | null | undefined;
  readonly perspective?: WeaponPerspectiveState | undefined;
  readonly trail?: boolean | undefined;
  readonly floorContact?: boolean | undefined;
  readonly overhead?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly expressive?: boolean | undefined;
  readonly cloth: number;
}

export interface SwordFkInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly angleRad: number;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly gripOffDist?: number | null | undefined;
  readonly offX?: number | undefined;
  readonly offY?: number | undefined;
  readonly perspective?: WeaponPerspectiveState | undefined;
  readonly trail?: boolean | undefined;
  readonly floorContact?: boolean | undefined;
  readonly overhead?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly expressive?: boolean | undefined;
  readonly cloth: number;
}

function wrapRad(a: number): number {
  let v = a;
  while (v > Math.PI) v -= TAU;
  while (v <= -Math.PI) v += TAU;
  return v;
}

export function swordKf(k: SwordKfInput): WeaponAnimKeyframe {
  return {
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    weaponPivotLocalX: k.px,
    weaponPivotLocalY: k.py,
    offHandLocalX: k.offX,
    offHandLocalY: k.offY,
    weaponAngleRad: k.angleRad,
    wristNeutralOffsetRad: k.wristNeutral ?? 0,
    gripMainDist: 0,
    gripOffDist: k.gripOffDist === undefined ? GRIP_OFF_2H : k.gripOffDist,
    handSlide: 0,
    perspectiveState: k.perspective ?? 'profile',
    trailActive: k.trail === true,
    allowFloorContact: k.floorContact === true,
    allowOverheadReach: k.overhead !== false,
    allowFullExtension: k.fullExt === true,
    expressiveSwing: k.expressive === true,
    clothSwayBias: k.cloth,
  };
}

// Analytical Humanoid front-forearm axis for explicit-hand hammer/reverse-grip poses (zero wrist snap)
function computeHumanoidForeAxis(
  pelvisDropPx: number,
  torsoLeanRad: number,
  px: number,
  py: number,
  allowFullExt: boolean,
): number {
  const pelvisY = -HUM_PELVIS_H + pelvisDropPx;
  const chestX = Math.sin(torsoLeanRad) * HUM_TORSO_L;
  const chestY = pelvisY - Math.cos(torsoLeanRad) * HUM_TORSO_L;
  const shX = chestX + HUM_FRONT_SH_X;
  const shY = chestY + HUM_SH_Y;
  const dx = px - shX;
  const dy = py - shY;
  const minFlex = allowFullExt ? 0.06 : 0.18;
  const maxR = Math.sqrt(HUM_UPPER_ARM * HUM_UPPER_ARM + HUM_FORE_ARM * HUM_FORE_ARM + 2 * HUM_UPPER_ARM * HUM_FORE_ARM * Math.cos(minFlex));
  const minR = Math.sqrt(HUM_UPPER_ARM * HUM_UPPER_ARM + HUM_FORE_ARM * HUM_FORE_ARM + 2 * HUM_UPPER_ARM * HUM_FORE_ARM * Math.cos(2.45));
  const dist = Math.max(minR, Math.min(maxR, Math.hypot(dx, dy)));
  const targetAng = Math.atan2(dx, dy);
  const cosB = Math.max(-1, Math.min(1, (dist * dist - HUM_UPPER_ARM * HUM_UPPER_ARM - HUM_FORE_ARM * HUM_FORE_ARM) / (2 * HUM_UPPER_ARM * HUM_FORE_ARM)));
  const flex = Math.acos(cosB);
  const phi = Math.atan2(HUM_FORE_ARM * Math.sin(flex), HUM_UPPER_ARM + HUM_FORE_ARM * Math.cos(flex));
  const foreAng = targetAng - phi + flex;
  return Math.PI * 0.5 - foreAng;
}

export function swordPoseKf(k: SwordKfInput): WeaponAnimKeyframe {
  const foreAxis = computeHumanoidForeAxis(k.pelvisDropPx, k.torsoLeanRad, k.px, k.py, k.fullExt === true);
  const wristNeutral = k.wristNeutral ?? wrapRad(k.angleRad - foreAxis);
  return swordKf({ ...k, wristNeutral });
}

// Forward-kinematics helper aligning lead forearm inline to weaponAngleRad within <= 0.42 rad wrist lock
export function swordFk(k: SwordFkInput): WeaponAnimKeyframe {
  const pelvisY = -HUM_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUM_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUM_TORSO_L;
  const shX = chestX + HUM_FRONT_SH_X;
  const shY = chestY + HUM_SH_Y;
  const foreAng = Math.PI * 0.5 - (k.angleRad + (k.wristOffsetRad ?? 0));
  const shAng = foreAng - k.elbowFlexRad;
  const mainX = shX + Math.sin(shAng) * HUM_UPPER_ARM + Math.sin(foreAng) * HUM_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUM_UPPER_ARM + Math.cos(foreAng) * HUM_FORE_ARM;
  return swordKf({
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    px: mainX - k.rootOffsetX,
    py: mainY,
    offX: k.offX,
    offY: k.offY,
    angleRad: k.angleRad,
    wristNeutral: 0,
    gripOffDist: k.gripOffDist,
    perspective: k.perspective,
    trail: k.trail,
    floorContact: k.floorContact,
    overhead: k.overhead,
    fullExt: k.fullExt,
    expressive: k.expressive,
    cloth: k.cloth,
  });
}

export function vomTagGuardKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return swordPoseKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.4,
    torsoLeanRad: 0.06,
    headNodRad: 0.01,
    px: 7.6,
    py: -24.2,
    angleRad: SWORD_IDLE_ANGLE_RAD,
    gripOffDist: GRIP_OFF_VOM_TAG,
    overhead: true,
    fullExt: false,
    cloth: 0.28,
  });
}

export const SWORD_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'sword_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: SWORD_VICTORY_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'sword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: 1440,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'sword',
        worldX: SWORD_VICTORY_PLANT_X,
        worldY: SWORD_VICTORY_PLANT_Y,
        angleRad: Math.PI * 0.5,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
    { tMs: 2150, mainSlot: 'sword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
  ],
  keyframes: [
    vomTagGuardKf(0, 'anticipation'),
    swordPoseKf({
      tMs: 140, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.3, pelvisDropPx: 1.6,
      torsoLeanRad: 0.0, headNodRad: -0.01, px: 5.4, py: -29.8, offX: -2.2, offY: -19.8,
      angleRad: -1.78, gripOffDist: null, fullExt: true, cloth: 0.55,
    }),
    swordFk({
      tMs: 240, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 1.8,
      torsoLeanRad: -0.04, headNodRad: -0.03, angleRad: -1.24, elbowFlexRad: 1.06, wristOffsetRad: 0.04,
      gripOffDist: null, offX: -4.4, offY: -19.0, fullExt: true, cloth: 0.85,
    }),
    swordFk({
      tMs: 340, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0.2, pelvisDropPx: 2.0,
      torsoLeanRad: 0.08, headNodRad: 0.0, angleRad: -0.44, elbowFlexRad: 0.62, wristOffsetRad: 0.0,
      gripOffDist: null, offX: -4.8, offY: -18.5, perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -0.6,
    }),
    swordFk({
      tMs: 440, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 2.2,
      torsoLeanRad: 0.16, headNodRad: 0.03, angleRad: 0.26, elbowFlexRad: 0.36, wristOffsetRad: -0.02,
      gripOffDist: null, offX: -5.0, offY: -18.4, perspective: 'diagonal_forehand', trail: true, fullExt: true, cloth: -1.3,
    }),
    swordFk({
      tMs: 650, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.7, pelvisDropPx: 1.8,
      torsoLeanRad: 0.1, headNodRad: 0.01, angleRad: 0.18, elbowFlexRad: 0.56, wristOffsetRad: 0.0,
      gripOffDist: null, offX: -3.2, offY: -20.2, fullExt: true, cloth: -0.75,
    }),
    swordPoseKf({
      tMs: 775, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 1.0,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: 7.4, py: -31.8, offX: -2.0, offY: -21.2,
      angleRad: -0.58, gripOffDist: null, fullExt: true, cloth: -0.25,
    }),
    swordPoseKf({
      tMs: 900, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.2, pelvisDropPx: 0.6,
      torsoLeanRad: 0.02, headNodRad: -0.02, px: 6.8, py: -34.0, offX: -0.6, offY: -22.5,
      angleRad: -1.42, gripOffDist: null, fullExt: true, cloth: 0.05,
    }),
    swordPoseKf({
      tMs: 1025, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.1, pelvisDropPx: 0.4,
      torsoLeanRad: 0.02, headNodRad: 0.0, px: 7.6, py: -34.2, offX: 2.0, offY: -24.5,
      angleRad: -0.44, gripOffDist: null, fullExt: true, cloth: 0.15,
    }),
    swordPoseKf({
      tMs: 1150, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.0, pelvisDropPx: 0.3,
      torsoLeanRad: 0.01, headNodRad: 0.01, px: 8.4, py: -33.4, offX: 4.8, offY: -27.2,
      angleRad: 0.58, gripOffDist: null, fullExt: true, cloth: 0.2,
    }),
    swordPoseKf({
      tMs: 1280, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 0.2,
      torsoLeanRad: 0.0, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: -31.5, offX: 7.2, offY: -29.8,
      angleRad: Math.PI * 0.5, gripOffDist: null, fullExt: true, cloth: 0.2,
    }),
    swordPoseKf({
      tMs: 1440, phase: 'contact', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 0.2,
      torsoLeanRad: 0.0, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: SWORD_VICTORY_PLANT_Y, offX: 8.8, offY: -32.8,
      angleRad: Math.PI * 0.5, gripOffDist: null, floorContact: true, fullExt: true, cloth: 0.2,
    }),
    swordPoseKf({
      tMs: 1560, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 0.2,
      torsoLeanRad: 0.0, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: -34.2, offX: 8.4, offY: -33.2,
      angleRad: Math.PI * 0.5, gripOffDist: null, floorContact: true, fullExt: true, cloth: 0.18,
    }),
    swordPoseKf({
      tMs: 2040, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 0.3,
      torsoLeanRad: 0.0, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: -34.0, offX: 8.4, offY: -33.0,
      angleRad: Math.PI * 0.5, gripOffDist: null, floorContact: true, fullExt: true, cloth: 0.22,
    }),
    swordPoseKf({
      tMs: 2150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 0.2,
      torsoLeanRad: 0.0, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: SWORD_VICTORY_PLANT_Y, offX: 8.8, offY: -32.8,
      angleRad: Math.PI * 0.5, gripOffDist: null, floorContact: true, fullExt: true, cloth: 0.2,
    }),
    swordPoseKf({
      tMs: 2260, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 0.4,
      torsoLeanRad: 0.02, headNodRad: 0.02, px: SWORD_VICTORY_PLANT_X, py: -31.5, offX: 7.4, offY: -28.0,
      angleRad: 1.5, gripOffDist: null, fullExt: true, cloth: 0.22,
    }),
    swordPoseKf({
      tMs: 2350, phase: 'land', easing: 'linear', rootOffsetX: 0.1, pelvisDropPx: 0.7,
      torsoLeanRad: 0.04, headNodRad: 0.01, px: 8.4, py: -32.5, offX: 6.2, offY: -24.5,
      angleRad: 0.52, gripOffDist: null, fullExt: true, cloth: 0.24,
    }),
    swordPoseKf({
      tMs: 2470, phase: 'land', easing: 'linear', rootOffsetX: 0.1, pelvisDropPx: 1.0,
      torsoLeanRad: 0.05, headNodRad: 0.01, px: 7.6, py: -30.5,
      angleRad: -0.62, gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.26,
    }),
    swordPoseKf({
      tMs: 2590, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.05, pelvisDropPx: 1.2,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: 7.4, py: -27.0,
      angleRad: -1.68, gripOffDist: GRIP_OFF_VOM_TAG, fullExt: true, cloth: 0.27,
    }),
    vomTagGuardKf(SWORD_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};
