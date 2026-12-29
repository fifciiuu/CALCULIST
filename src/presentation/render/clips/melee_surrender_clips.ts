import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { MeleeWeaponId } from '../melee_poses.ts';
import { axeIdleGuardKf, axePoseKf } from './axe_flourish_clip.ts';
import {
  GREATSWORD_IDLE_ANGLE_RAD,
  GREATSWORD_IDLE_GRIP_OFF,
  gsIdleGuardKf,
  gsPoseKf,
  unwrapClipWristNeutral,
} from './greatsword_flourish_clip.ts';
import { SPEAR_IDLE_ANGLE_RAD, spearKf } from './spear_flourish_clip.ts';
import { GRIP_OFF_VOM_TAG, swordPoseKf, vomTagGuardKf } from './sword_flourish_clip.ts';

export interface SurrenderKneelMeta {
  readonly mode: 'one_knee' | 'both_knees';
  readonly kneelStartMs: number;
  readonly kneelCompleteMs: number;
  readonly kneeTouchDustMs: number;
  readonly releaseMs: number | null;
}

export const SWORD_SURRENDER_DURATION_MS = 1900;
export const SWORD_SURRENDER_RELEASE_MS = 1020;
export const SWORD_SURRENDER_PROP_X = 17.5;
export const SWORD_SURRENDER_PROP_Y = -6.0;
export const SWORD_SURRENDER_PROP_ANGLE_RAD = 0.18;

export const AXE_SURRENDER_DURATION_MS = 1900;
export const AXE_SURRENDER_RELEASE_MS = 960;
export const AXE_SURRENDER_PROP_X = 15.2;
export const AXE_SURRENDER_PROP_Y = -21.1;
export const AXE_SURRENDER_PROP_ANGLE_RAD = 1.46;

export const GREATSWORD_SURRENDER_DURATION_MS = 2000;
export const GREATSWORD_SURRENDER_RELEASE_MS = 1100;
export const GREATSWORD_SURRENDER_PROP_X = 17.5;
export const GREATSWORD_SURRENDER_PROP_Y = -6.1;
export const GREATSWORD_SURRENDER_PROP_ANGLE_RAD = 0.13;

export const SPEAR_SURRENDER_DURATION_MS = 1900;
export const SPEAR_SURRENDER_RELEASE_MS = 1020;
export const SPEAR_SURRENDER_PROP_X = 15.0;
export const SPEAR_SURRENDER_PROP_Y = -3.4;
export const SPEAR_SURRENDER_PROP_ANGLE_RAD = -0.02;
export const SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX = -13.0;

export const GAUNTLETS_SURRENDER_DURATION_MS = 1850;

const HUM_UPPER_ARM = 8.4;
const HUM_FORE_ARM = 8.2;
const HUM_PELVIS_H = 18;
const HUM_TORSO_L = 12;
const HUM_FRONT_SH_X = -4.8;
const HUM_BACK_SH_X = 4.3;
const HUM_SH_Y = 1.2;
const TAU = Math.PI * 2;

function wrapRad(a: number): number {
  let v = a;
  while (v > Math.PI) v -= TAU;
  while (v <= -Math.PI) v += TAU;
  return v;
}

const withFloorContact = (kf: WeaponAnimKeyframe): WeaponAnimKeyframe => ({ ...kf, allowFloorContact: true });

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
  return Math.PI * 0.5 - (targetAng - phi + flex);
}

interface SpearSurrKfInput {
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
  readonly gripShiftPx: number;
  readonly gripOffDist: number | null;
  readonly floorContact?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly cloth: number;
}

function spearSurrKf(k: SpearSurrKfInput): WeaponAnimKeyframe {
  const fullExt = k.fullExt !== false;
  const foreAxis = computeHumanoidForeAxis(k.pelvisDropPx, k.torsoLeanRad, k.px, k.py, fullExt);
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
    wristNeutralOffsetRad: wrapRad(k.angleRad - foreAxis),
    gripMainDist: k.gripShiftPx,
    gripOffDist: k.gripOffDist,
    handSlide: 0,
    perspectiveState: 'profile',
    trailActive: false,
    allowFloorContact: k.floorContact === true,
    allowFloorBurial: false,
    allowOverheadReach: true,
    allowFullExtension: fullExt,
    clothSwayBias: k.cloth,
  };
}

interface GauntletSurrKfInput {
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
  readonly fullExt?: boolean | undefined;
  readonly cloth: number;
}

function gauntletSurrKf(k: GauntletSurrKfInput): WeaponAnimKeyframe {
  const pelvisY = -HUM_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUM_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUM_TORSO_L;
  const fShX = chestX + HUM_FRONT_SH_X;
  const fShY = chestY + HUM_SH_Y;
  const fFore = k.frontShRad + k.frontElRad;
  const mainX = fShX + Math.sin(k.frontShRad) * HUM_UPPER_ARM + Math.sin(fFore) * HUM_FORE_ARM;
  const mainY = fShY + Math.cos(k.frontShRad) * HUM_UPPER_ARM + Math.cos(fFore) * HUM_FORE_ARM;
  const bShX = chestX + HUM_BACK_SH_X;
  const bShY = chestY + HUM_SH_Y;
  const bFore = k.backShRad + k.backElRad;
  const offX = bShX + Math.sin(k.backShRad) * HUM_UPPER_ARM + Math.sin(bFore) * HUM_FORE_ARM;
  const offY = bShY + Math.cos(k.backShRad) * HUM_UPPER_ARM + Math.cos(bFore) * HUM_FORE_ARM;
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
    weaponAngleRad: Math.PI * 0.5 - fFore,
    gripMainDist: 0,
    gripOffDist: null,
    handSlide: 0,
    perspectiveState: 'fitted_gauntlet',
    trailActive: false,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: true,
    allowFullExtension: k.fullExt ?? false,
    clothSwayBias: k.cloth,
  };
}

const SWORD_LAY_ROOT_X = 9.0;
const SWORD_LAY_PX = SWORD_SURRENDER_PROP_X - SWORD_LAY_ROOT_X;
const SWORD_LAY_OFF_X = SWORD_LAY_PX + Math.cos(SWORD_SURRENDER_PROP_ANGLE_RAD) * -6.6;
const SWORD_LAY_OFF_Y = SWORD_SURRENDER_PROP_Y + Math.sin(SWORD_SURRENDER_PROP_ANGLE_RAD) * -6.6;

export const SWORD_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'sword_surrender',
  verdictKey: 'surrender',
  durationMs: SWORD_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'sword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: SWORD_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'sword',
        worldX: SWORD_SURRENDER_PROP_X,
        worldY: SWORD_SURRENDER_PROP_Y,
        angleRad: SWORD_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    vomTagGuardKf(0, 'anticipation'),
    swordPoseKf({
      tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.2,
      torsoLeanRad: 0.12, headNodRad: 0.06, px: 9.2, py: -23.6, angleRad: -1.25,
      gripOffDist: GRIP_OFF_VOM_TAG, fullExt: false, cloth: 0.25,
    }),
    swordPoseKf({
      tMs: 520, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.5, pelvisDropPx: 4.8,
      torsoLeanRad: 0.26, headNodRad: 0.14, px: 8.6, py: -16.8, angleRad: -0.22,
      gripOffDist: -6.6, fullExt: true, cloth: -0.2,
    }),
    swordPoseKf({
      tMs: 780, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 7.4, pelvisDropPx: 7.4,
      torsoLeanRad: 0.35, headNodRad: 0.22, px: 8.4, py: -10.2,
      offX: 8.4 + Math.cos(0.08) * -6.6, offY: -10.2 + Math.sin(0.08) * -6.6, angleRad: 0.08,
      gripOffDist: null, floorContact: true, fullExt: true, cloth: -0.45,
    }),
    swordPoseKf({
      tMs: 950, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: SWORD_LAY_ROOT_X, pelvisDropPx: 8.8,
      torsoLeanRad: 0.38, headNodRad: 0.26, px: SWORD_LAY_PX, py: SWORD_SURRENDER_PROP_Y,
      offX: SWORD_LAY_OFF_X, offY: SWORD_LAY_OFF_Y, angleRad: SWORD_SURRENDER_PROP_ANGLE_RAD,
      gripOffDist: null, floorContact: true, fullExt: true, cloth: -0.35,
    }),
    swordPoseKf({
      tMs: SWORD_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: SWORD_LAY_ROOT_X, pelvisDropPx: 8.8,
      torsoLeanRad: 0.38, headNodRad: 0.26, px: SWORD_LAY_PX, py: SWORD_SURRENDER_PROP_Y,
      offX: SWORD_LAY_OFF_X, offY: SWORD_LAY_OFF_Y, angleRad: SWORD_SURRENDER_PROP_ANGLE_RAD,
      gripOffDist: null, floorContact: true, fullExt: true, cloth: -0.3,
    }),
    swordPoseKf({
      tMs: 1220, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 8.6,
      torsoLeanRad: 0.30, headNodRad: 0.29, px: 6.8, py: -9.4, offX: 7.2, offY: -10.6,
      angleRad: 0.35, gripOffDist: null, floorContact: true, fullExt: false, cloth: -0.05,
    }),
    swordPoseKf({
      tMs: 1520, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 10.2, offY: -11.2,
      angleRad: 0.42, gripOffDist: null, floorContact: true, fullExt: false, cloth: 0.15,
    }),
    swordPoseKf({
      tMs: SWORD_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 10.2, offY: -11.2,
      angleRad: 0.42, gripOffDist: null, floorContact: true, fullExt: false, cloth: 0.2,
    }),
  ]),
};

const AXE_SET_ROOT_X = 3.8;
const AXE_SET_PX = AXE_SURRENDER_PROP_X - AXE_SET_ROOT_X;

export const AXE_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'axe_surrender',
  verdictKey: 'surrender',
  durationMs: AXE_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'axe', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: AXE_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'axe',
        worldX: AXE_SURRENDER_PROP_X,
        worldY: AXE_SURRENDER_PROP_Y,
        angleRad: AXE_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    axeIdleGuardKf(0, 'anticipation'),
    axePoseKf({
      tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.0,
      torsoLeanRad: 0.14, headNodRad: 0.06, px: 8.4, py: -27.2, offX: 10.4, offY: -13.2,
      angleRad: -1.10, fullExt: false, cloth: 0.2,
    }),
    axePoseKf({
      tMs: 520, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 3.1,
      torsoLeanRad: 0.20, headNodRad: 0.12, px: 11.4, py: -25.4, offX: 9.2, offY: -13.8,
      angleRad: 0.28, fullExt: true, cloth: -0.15,
    }),
    withFloorContact(axePoseKf({
      tMs: 760, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: AXE_SET_ROOT_X, pelvisDropPx: 4.2,
      torsoLeanRad: 0.24, headNodRad: 0.18, px: AXE_SET_PX, py: -23.0, offX: 8.6, offY: -13.4,
      angleRad: 1.24, fullExt: true, cloth: -0.3,
    })),
    withFloorContact(axePoseKf({
      tMs: 895, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: AXE_SET_ROOT_X, pelvisDropPx: 4.8,
      torsoLeanRad: 0.26, headNodRad: 0.22, px: AXE_SET_PX, py: AXE_SURRENDER_PROP_Y, offX: 8.4, offY: -13.0,
      angleRad: AXE_SURRENDER_PROP_ANGLE_RAD, fullExt: true, cloth: -0.25,
    })),
    withFloorContact(axePoseKf({
      tMs: AXE_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: AXE_SET_ROOT_X, pelvisDropPx: 4.8,
      torsoLeanRad: 0.26, headNodRad: 0.22, px: AXE_SET_PX, py: AXE_SURRENDER_PROP_Y, offX: 8.4, offY: -13.0,
      angleRad: AXE_SURRENDER_PROP_ANGLE_RAD, fullExt: true, cloth: -0.2,
    })),
    withFloorContact(axePoseKf({
      tMs: 1180, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 6.8,
      torsoLeanRad: 0.24, headNodRad: 0.27, px: 7.4, py: -15.4, offX: 9.0, offY: -12.0,
      angleRad: 0.86, fullExt: false, cloth: -0.05,
    })),
    withFloorContact(axePoseKf({
      tMs: 1500, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.20, headNodRad: 0.34, px: 6.4, py: -11.4, offX: 9.6, offY: -11.2,
      angleRad: 0.48, fullExt: false, cloth: 0.16,
    })),
    withFloorContact(axePoseKf({
      tMs: AXE_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.20, headNodRad: 0.34, px: 6.4, py: -11.4, offX: 9.6, offY: -11.2,
      angleRad: 0.48, fullExt: false, cloth: 0.2,
    })),
  ]),
};

const GS_LAY_ROOT_X = 9.0;
const GS_LAY_PX = GREATSWORD_SURRENDER_PROP_X - GS_LAY_ROOT_X;
const GS_LAY_OFF_X = GS_LAY_PX + Math.cos(GREATSWORD_SURRENDER_PROP_ANGLE_RAD) * GREATSWORD_IDLE_GRIP_OFF;
const GS_LAY_OFF_Y = GREATSWORD_SURRENDER_PROP_Y + Math.sin(GREATSWORD_SURRENDER_PROP_ANGLE_RAD) * GREATSWORD_IDLE_GRIP_OFF;

export const GREATSWORD_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'greatsword_surrender',
  verdictKey: 'surrender',
  durationMs: GREATSWORD_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'greatsword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: GREATSWORD_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'greatsword',
        worldX: GREATSWORD_SURRENDER_PROP_X,
        worldY: GREATSWORD_SURRENDER_PROP_Y,
        angleRad: GREATSWORD_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'anticipation'),
    gsPoseKf({
      tMs: 220, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.6, pelvisDropPx: 2.6,
      torsoLeanRad: 0.08, headNodRad: 0.04, px: 1.4, py: -18.2, angleRad: GREATSWORD_IDLE_ANGLE_RAD + 0.68,
      gripOffDist: -9.0, fullExt: true, cloth: 0.35,
    }),
    gsPoseKf({
      tMs: 420, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.5, pelvisDropPx: 2.4,
      torsoLeanRad: 0.06, headNodRad: 0.05, px: 6.2, py: -25.4, angleRad: -1.86,
      gripOffDist: -8.6, fullExt: true, cloth: 0.45,
    }),
    gsPoseKf({
      tMs: 620, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.4, pelvisDropPx: 4.4,
      torsoLeanRad: 0.18, headNodRad: 0.12, px: 8.8, py: -19.2, angleRad: -0.76,
      gripOffDist: -8.8, fullExt: true, cloth: -0.1,
    }),
    gsPoseKf({
      tMs: 840, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 7.2, pelvisDropPx: 7.2,
      torsoLeanRad: 0.30, headNodRad: 0.20, px: 8.4, py: -11.4,
      offX: 8.4 + Math.cos(-0.12) * -9.2, offY: -11.4 + Math.sin(-0.12) * -9.2, angleRad: -0.12,
      gripOffDist: null, fullExt: true, cloth: -0.4,
    }),
    withFloorContact(gsPoseKf({
      tMs: 1030, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: GS_LAY_ROOT_X, pelvisDropPx: 8.8,
      torsoLeanRad: 0.36, headNodRad: 0.25, px: GS_LAY_PX, py: GREATSWORD_SURRENDER_PROP_Y,
      offX: GS_LAY_OFF_X, offY: GS_LAY_OFF_Y, angleRad: GREATSWORD_SURRENDER_PROP_ANGLE_RAD,
      gripOffDist: null, fullExt: true, cloth: -0.35,
    })),
    withFloorContact(gsPoseKf({
      tMs: GREATSWORD_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: GS_LAY_ROOT_X, pelvisDropPx: 8.8,
      torsoLeanRad: 0.36, headNodRad: 0.25, px: GS_LAY_PX, py: GREATSWORD_SURRENDER_PROP_Y,
      offX: GS_LAY_OFF_X, offY: GS_LAY_OFF_Y, angleRad: GREATSWORD_SURRENDER_PROP_ANGLE_RAD,
      gripOffDist: null, fullExt: true, cloth: -0.3,
    })),
    gsPoseKf({
      tMs: 1320, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 8.6,
      torsoLeanRad: 0.30, headNodRad: 0.29, px: 8.0, py: -9.4, offX: 5.2, offY: -10.2,
      angleRad: 0.28, gripOffDist: null, fullExt: false, cloth: -0.05,
    }),
    gsPoseKf({
      tMs: 1620, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.26, headNodRad: 0.34, px: 8.6, py: -11.2, offX: 11.4, offY: -11.4,
      angleRad: 0.38, gripOffDist: null, fullExt: false, cloth: 0.14,
    }),
    gsPoseKf({
      tMs: GREATSWORD_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.26, headNodRad: 0.34, px: 8.6, py: -11.2, offX: 11.4, offY: -11.4,
      angleRad: 0.38, gripOffDist: null, fullExt: false, cloth: 0.2,
    }),
  ]),
};

const SPEAR_LAY_ROOT_X = 10.5;
const SPEAR_LAY_PX = SPEAR_SURRENDER_PROP_X - SPEAR_LAY_ROOT_X;
const SPEAR_LAY_GUIDE_DIST = 8.5;
const SPEAR_LAY_OFF_X = SPEAR_LAY_PX + Math.cos(SPEAR_SURRENDER_PROP_ANGLE_RAD) * SPEAR_LAY_GUIDE_DIST;
const SPEAR_LAY_OFF_Y = SPEAR_SURRENDER_PROP_Y + Math.sin(SPEAR_SURRENDER_PROP_ANGLE_RAD) * SPEAR_LAY_GUIDE_DIST;
const SPEAR_IDLE_BASE_KF = spearKf({
  tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.0, torsoLeanRad: 0.14, headNodRad: 0.04,
  weaponAngleRad: SPEAR_IDLE_ANGLE_RAD, elbowFlexRad: 1.72, handSlide: 0.0,
  perspectiveState: 'profile', trailActive: false, allowFullExtension: false, clothSwayBias: 0.2,
});

export const SPEAR_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'spear_surrender',
  verdictKey: 'surrender',
  durationMs: SPEAR_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'spear', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: SPEAR_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'spear',
        worldX: SPEAR_SURRENDER_PROP_X,
        worldY: SPEAR_SURRENDER_PROP_Y,
        angleRad: SPEAR_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
        gripShiftPx: SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    {
      ...SPEAR_IDLE_BASE_KF,
      offHandLocalX: SPEAR_IDLE_BASE_KF.weaponPivotLocalX + Math.cos(SPEAR_IDLE_ANGLE_RAD) * 11.0,
      offHandLocalY: SPEAR_IDLE_BASE_KF.weaponPivotLocalY + Math.sin(SPEAR_IDLE_ANGLE_RAD) * 11.0,
      gripOffDist: null,
    },
    spearSurrKf({
      tMs: 280, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.8, pelvisDropPx: 2.9,
      torsoLeanRad: 0.18, headNodRad: 0.08, px: 4.8, py: -17.4,
      offX: 4.8 + Math.cos(-0.12) * 10.0, offY: -17.4 + Math.sin(-0.12) * 10.0, angleRad: -0.12,
      gripShiftPx: -6.5, gripOffDist: null, fullExt: false, cloth: 0.1,
    }),
    spearSurrKf({
      tMs: 520, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 5.5, pelvisDropPx: 5.2,
      torsoLeanRad: 0.26, headNodRad: 0.14, px: 4.4, py: -13.6,
      offX: 4.4 + Math.cos(-0.02) * 9.0, offY: -13.6 + Math.sin(-0.02) * 9.0, angleRad: -0.02,
      gripShiftPx: SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX, gripOffDist: null, fullExt: true, cloth: -0.2,
    }),
    spearSurrKf({
      tMs: 780, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 8.4, pelvisDropPx: 7.8,
      torsoLeanRad: 0.34, headNodRad: 0.20, px: 4.6, py: -7.6,
      offX: 4.6 + Math.cos(-0.02) * SPEAR_LAY_GUIDE_DIST, offY: -7.6 + Math.sin(-0.02) * SPEAR_LAY_GUIDE_DIST,
      angleRad: -0.02, gripShiftPx: SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX, gripOffDist: null,
      floorContact: true, fullExt: true, cloth: -0.4,
    }),
    spearSurrKf({
      tMs: 950, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: SPEAR_LAY_ROOT_X, pelvisDropPx: 9.2,
      torsoLeanRad: 0.36, headNodRad: 0.24, px: SPEAR_LAY_PX, py: SPEAR_SURRENDER_PROP_Y,
      offX: SPEAR_LAY_OFF_X, offY: SPEAR_LAY_OFF_Y, angleRad: SPEAR_SURRENDER_PROP_ANGLE_RAD,
      gripShiftPx: SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX, gripOffDist: null,
      floorContact: true, fullExt: true, cloth: -0.35,
    }),
    spearSurrKf({
      tMs: SPEAR_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: SPEAR_LAY_ROOT_X, pelvisDropPx: 9.2,
      torsoLeanRad: 0.36, headNodRad: 0.24, px: SPEAR_LAY_PX, py: SPEAR_SURRENDER_PROP_Y,
      offX: SPEAR_LAY_OFF_X, offY: SPEAR_LAY_OFF_Y, angleRad: SPEAR_SURRENDER_PROP_ANGLE_RAD,
      gripShiftPx: SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX, gripOffDist: null,
      floorContact: true, fullExt: true, cloth: -0.3,
    }),
    spearSurrKf({
      tMs: 1240, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.6, pelvisDropPx: 8.6,
      torsoLeanRad: 0.24, headNodRad: 0.28, px: 5.4, py: -8.6, offX: 11.2, offY: -9.2,
      angleRad: 0.28, gripShiftPx: 0, gripOffDist: null, floorContact: true, fullExt: false, cloth: -0.05,
    }),
    spearSurrKf({
      tMs: 1520, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.2,
      torsoLeanRad: 0.16, headNodRad: 0.34, px: 6.4, py: -11.4, offX: 9.8, offY: -11.3,
      angleRad: 0.44, gripShiftPx: 0, gripOffDist: null, floorContact: true, fullExt: false, cloth: 0.16,
    }),
    spearSurrKf({
      tMs: SPEAR_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.2,
      torsoLeanRad: 0.16, headNodRad: 0.34, px: 6.4, py: -11.4, offX: 9.8, offY: -11.3,
      angleRad: 0.44, gripShiftPx: 0, gripOffDist: null, floorContact: true, fullExt: false, cloth: 0.2,
    }),
  ]),
};

export const GAUNTLETS_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'gauntlets_surrender',
  verdictKey: 'surrender',
  durationMs: GAUNTLETS_SURRENDER_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'gauntlets', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    gauntletSurrKf({ tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.05, frontShRad: 0.34, frontElRad: 1.76, backShRad: 1.02, backElRad: 1.72, cloth: 0.2 }),
    gauntletSurrKf({ tMs: 360, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 2.6, torsoLeanRad: 0.10, headNodRad: 0.10, frontShRad: 0.06, frontElRad: 1.24, backShRad: 0.32, backElRad: 1.24, cloth: 0.15 }),
    gauntletSurrKf({ tMs: 680, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 5.2, torsoLeanRad: 0.14, headNodRad: 0.18, frontShRad: -0.14, frontElRad: 1.08, backShRad: -0.24, backElRad: 1.18, cloth: -0.1 }),
    gauntletSurrKf({ tMs: 1060, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 8.6, torsoLeanRad: 0.20, headNodRad: 0.26, frontShRad: -0.22, frontElRad: 1.20, backShRad: -0.54, backElRad: 1.38, cloth: -0.2 }),
    gauntletSurrKf({ tMs: 1460, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 8.6, torsoLeanRad: 0.24, headNodRad: 0.34, frontShRad: -0.22, frontElRad: 1.24, backShRad: -0.60, backElRad: 1.44, cloth: 0.14 }),
    gauntletSurrKf({ tMs: GAUNTLETS_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 8.6, torsoLeanRad: 0.24, headNodRad: 0.34, frontShRad: -0.22, frontElRad: 1.24, backShRad: -0.60, backElRad: 1.44, cloth: 0.2 }),
  ],
};

export const MELEE_SURRENDER_CLIPS: Readonly<Record<MeleeWeaponId, WeaponAnimClip>> = {
  sword: SWORD_SURRENDER_CLIP,
  axe: AXE_SURRENDER_CLIP,
  greatsword: GREATSWORD_SURRENDER_CLIP,
  spear: SPEAR_SURRENDER_CLIP,
  gauntlets: GAUNTLETS_SURRENDER_CLIP,
};

export const MELEE_SURRENDER_KNEEL_META: Readonly<Record<MeleeWeaponId, SurrenderKneelMeta>> = {
  sword: { mode: 'one_knee', kneelStartMs: 520, kneelCompleteMs: 1460, kneeTouchDustMs: 1400, releaseMs: SWORD_SURRENDER_RELEASE_MS },
  axe: { mode: 'one_knee', kneelStartMs: 960, kneelCompleteMs: 1480, kneeTouchDustMs: 1420, releaseMs: AXE_SURRENDER_RELEASE_MS },
  greatsword: { mode: 'one_knee', kneelStartMs: 620, kneelCompleteMs: 1580, kneeTouchDustMs: 1520, releaseMs: GREATSWORD_SURRENDER_RELEASE_MS },
  spear: { mode: 'one_knee', kneelStartMs: 520, kneelCompleteMs: 1480, kneeTouchDustMs: 1420, releaseMs: SPEAR_SURRENDER_RELEASE_MS },
  gauntlets: { mode: 'both_knees', kneelStartMs: 420, kneelCompleteMs: 1060, kneeTouchDustMs: 1040, releaseMs: null },
};
