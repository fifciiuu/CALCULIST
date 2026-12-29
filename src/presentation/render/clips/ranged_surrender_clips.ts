import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { RangedWeaponId } from '../../physics/ranged_contact_solver.ts';
import { ASTRAL_ORB_IDLE_CLIP } from './astral_orb_clips.ts';
import { BOW_IDLE_CLIP } from './bow_clips.ts';
import { DAGGERS_IDLE_CLIP } from './daggers_clips.ts';
import { unwrapClipWristNeutral } from './greatsword_flourish_clip.ts';
import type { SurrenderKneelMeta } from './melee_surrender_clips.ts';
import { TOME_IDLE_CLIP } from './tome_clips.ts';
import { WAND_IDLE_CLIP } from './wand_clips.ts';

export const WAND_SURRENDER_DURATION_MS = 1850;
export const WAND_SURRENDER_EXTINGUISH_START_MS = 320;
export const WAND_SURRENDER_EXTINGUISH_END_MS = 680;
export const WAND_SURRENDER_SMOKE_START_MS = 420;
export const WAND_SURRENDER_SMOKE_END_MS = 1800;
export const WAND_SURRENDER_RELEASE_MS = 980;
export const WAND_SURRENDER_PROP_X = 16.5;
export const WAND_SURRENDER_PROP_Y = -2.8;
export const WAND_SURRENDER_PROP_ANGLE_RAD = 0.02;

export const TOME_SURRENDER_DURATION_MS = 1950;
export const TOME_SURRENDER_CLOSE_MS = 460;
export const TOME_SURRENDER_FLAT_START_MS = 520;
export const TOME_SURRENDER_FLAT_END_MS = 940;
export const TOME_SURRENDER_RELEASE_MS = 1080;
export const TOME_SURRENDER_PROP_X = 18.0;
export const TOME_SURRENDER_PROP_Y = -3.4;
export const TOME_SURRENDER_PROP_ANGLE_RAD = 0;

export const BOW_SURRENDER_DURATION_MS = 1900;
export const BOW_SURRENDER_ROTATE_START_MS = 160;
export const BOW_SURRENDER_ROTATE_END_MS = 940;
export const BOW_SURRENDER_RELEASE_MS = 1020;
export const BOW_SURRENDER_PROP_X = 25.5;
export const BOW_SURRENDER_PROP_Y = -3.4;
export const BOW_SURRENDER_PROP_ANGLE_RAD = 1.55;

export const DAGGERS_SURRENDER_DURATION_MS = 1850;
export const DAGGERS_SURRENDER_FLIP_START_MS = 100;
export const DAGGERS_SURRENDER_FLIP_END_MS = 320;
export const DAGGERS_SURRENDER_RELEASE_MS = 1000;
export const DAGGERS_SURRENDER_PROP_X = 21.5;
export const DAGGERS_SURRENDER_PROP_Y = -4.2;
export const DAGGERS_SURRENDER_PROP_ANGLE_RAD = 0.34;
export const DAGGERS_SURRENDER_CROSS_HALF_OFFSET = 3.0;

export const ASTRAL_ORB_SURRENDER_DURATION_MS = 1950;
export const ASTRAL_ORB_SURRENDER_CRADLE_END_MS = 360;
export const ASTRAL_ORB_SURRENDER_DIM_START_MS = 320;
export const ASTRAL_ORB_SURRENDER_DIM_END_MS = 1280;
export const ASTRAL_ORB_SURRENDER_EMBER_CORE = 0.18;

const HUM_UPPER_ARM = 8.4;
const HUM_FORE_ARM = 8.2;
const HUM_PELVIS_H = 18;
const HUM_TORSO_L = 12;
const HUM_FRONT_SH_X = -4.8;
const HUM_SH_Y = 1.2;
const TAU = Math.PI * 2;

function wrapRad(a: number): number {
  let v = a;
  while (v > Math.PI) v -= TAU;
  while (v <= -Math.PI) v += TAU;
  return v;
}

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

interface RangedSurrKfInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly px: number;
  readonly py: number;
  readonly offX: number;
  readonly offY: number;
  readonly angleRad: number;
  readonly floorContact?: boolean | undefined;
  readonly fullExt?: boolean | undefined;
  readonly cloth: number;
}

function rangedSurrKf(k: RangedSurrKfInput): WeaponAnimKeyframe {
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
    gripMainDist: 0,
    gripOffDist: null,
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

function idleStartKf(idleClip: WeaponAnimClip): WeaponAnimKeyframe {
  const base = idleClip.keyframes[0]!;
  const foreAxis = computeHumanoidForeAxis(
    base.pelvisDropPx,
    base.torsoLeanRad,
    base.weaponPivotLocalX,
    base.weaponPivotLocalY,
    base.allowFullExtension !== false,
  );
  return {
    ...base,
    tMs: 0,
    phase: 'anticipation',
    easing: undefined,
    wristNeutralOffsetRad: wrapRad(base.weaponAngleRad - foreAxis),
  };
}

const WAND_LAY_ROOT_X = 10.8;
const WAND_LAY_PX = WAND_SURRENDER_PROP_X - WAND_LAY_ROOT_X;

export const WAND_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'wand_surrender',
  verdictKey: 'surrender',
  durationMs: WAND_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'wand', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: WAND_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'wand',
        worldX: WAND_SURRENDER_PROP_X,
        worldY: WAND_SURRENDER_PROP_Y,
        angleRad: WAND_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    idleStartKf(WAND_IDLE_CLIP),
    rangedSurrKf({
      tMs: 280, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 2.6,
      torsoLeanRad: 0.14, headNodRad: 0.08, px: 8.6, py: -16.8, offX: 8.8, offY: -12.4,
      angleRad: -0.18, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: 540, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 5.0, pelvisDropPx: 5.4,
      torsoLeanRad: 0.28, headNodRad: 0.16, px: 7.4, py: -11.4, offX: 8.4, offY: -11.0,
      angleRad: 0.22, floorContact: true, fullExt: true, cloth: -0.18,
    }),
    rangedSurrKf({
      tMs: 760, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 8.4, pelvisDropPx: 8.2,
      torsoLeanRad: 0.36, headNodRad: 0.22, px: 6.4, py: -6.2, offX: 8.6, offY: -9.6,
      angleRad: 0.08, floorContact: true, fullExt: true, cloth: -0.36,
    }),
    rangedSurrKf({
      tMs: 910, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: WAND_LAY_ROOT_X, pelvisDropPx: 10.0,
      torsoLeanRad: 0.40, headNodRad: 0.26, px: WAND_LAY_PX, py: WAND_SURRENDER_PROP_Y, offX: 8.4, offY: -8.8,
      angleRad: WAND_SURRENDER_PROP_ANGLE_RAD, floorContact: true, fullExt: true, cloth: -0.32,
    }),
    rangedSurrKf({
      tMs: WAND_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: WAND_LAY_ROOT_X, pelvisDropPx: 10.0,
      torsoLeanRad: 0.40, headNodRad: 0.26, px: WAND_LAY_PX, py: WAND_SURRENDER_PROP_Y, offX: 8.4, offY: -8.8,
      angleRad: WAND_SURRENDER_PROP_ANGLE_RAD, floorContact: true, fullExt: true, cloth: -0.26,
    }),
    rangedSurrKf({
      tMs: 1220, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 8.6,
      torsoLeanRad: 0.28, headNodRad: 0.29, px: 6.6, py: -9.6, offX: 8.8, offY: -10.4,
      angleRad: 0.32, floorContact: true, fullExt: false, cloth: -0.04,
    }),
    rangedSurrKf({
      tMs: 1520, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.2, offX: 9.8, offY: -11.2,
      angleRad: 0.40, floorContact: true, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: WAND_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.2, offX: 9.8, offY: -11.2,
      angleRad: 0.40, floorContact: true, fullExt: false, cloth: 0.18,
    }),
  ]),
};

const TOME_LAY_ROOT_X = 10.0;
const TOME_LAY_MAIN_PX = TOME_SURRENDER_PROP_X - TOME_LAY_ROOT_X - 1.4;
const TOME_LAY_OFF_PX = TOME_SURRENDER_PROP_X - TOME_LAY_ROOT_X + 1.4;

export const TOME_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'tome_surrender',
  verdictKey: 'surrender',
  durationMs: TOME_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'tome', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: TOME_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'tome',
        worldX: TOME_SURRENDER_PROP_X,
        worldY: TOME_SURRENDER_PROP_Y,
        angleRad: TOME_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    idleStartKf(TOME_IDLE_CLIP),
    rangedSurrKf({
      tMs: 260, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.2,
      torsoLeanRad: 0.12, headNodRad: 0.08, px: 10.2, py: -18.8, offX: 13.0, offY: -16.4,
      angleRad: -0.14, fullExt: false, cloth: 0.16,
    }),
    rangedSurrKf({
      tMs: TOME_SURRENDER_CLOSE_MS, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 2.8,
      torsoLeanRad: 0.16, headNodRad: 0.14, px: 10.2, py: -16.8, offX: 12.6, offY: -15.8,
      angleRad: 0.06, fullExt: false, cloth: 0.08,
    }),
    rangedSurrKf({
      tMs: 740, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 5.4, pelvisDropPx: 6.4,
      torsoLeanRad: 0.30, headNodRad: 0.20, px: 8.2, py: -10.6, offX: 11.0, offY: -10.4,
      angleRad: 0.18, floorContact: true, fullExt: true, cloth: -0.24,
    }),
    rangedSurrKf({
      tMs: 1000, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: TOME_LAY_ROOT_X, pelvisDropPx: 10.0,
      torsoLeanRad: 0.42, headNodRad: 0.26, px: TOME_LAY_MAIN_PX, py: TOME_SURRENDER_PROP_Y,
      offX: TOME_LAY_OFF_PX, offY: TOME_SURRENDER_PROP_Y,
      angleRad: 0.22, floorContact: true, fullExt: true, cloth: -0.32,
    }),
    rangedSurrKf({
      tMs: TOME_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: TOME_LAY_ROOT_X, pelvisDropPx: 10.0,
      torsoLeanRad: 0.42, headNodRad: 0.26, px: TOME_LAY_MAIN_PX, py: TOME_SURRENDER_PROP_Y,
      offX: TOME_LAY_OFF_PX, offY: TOME_SURRENDER_PROP_Y,
      angleRad: 0.22, floorContact: true, fullExt: true, cloth: -0.26,
    }),
    rangedSurrKf({
      tMs: 1320, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 8.6,
      torsoLeanRad: 0.28, headNodRad: 0.29, px: 6.6, py: -9.8, offX: 9.2, offY: -10.4,
      angleRad: 0.30, floorContact: true, fullExt: false, cloth: -0.04,
    }),
    rangedSurrKf({
      tMs: 1620, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.38, floorContact: true, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: TOME_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.38, floorContact: true, fullExt: false, cloth: 0.18,
    }),
  ]),
};

const BOW_LAY_ROOT_X = 11.5;
const BOW_LAY_OFF_X = BOW_SURRENDER_PROP_X - BOW_LAY_ROOT_X;

export const BOW_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'bow_surrender',
  verdictKey: 'surrender',
  durationMs: BOW_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'bow', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: BOW_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'bow',
        worldX: BOW_SURRENDER_PROP_X,
        worldY: BOW_SURRENDER_PROP_Y,
        angleRad: BOW_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    idleStartKf(BOW_IDLE_CLIP),
    rangedSurrKf({
      tMs: 320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 3.0,
      torsoLeanRad: 0.14, headNodRad: 0.08, px: 7.4, py: -17.4, offX: 16.4, offY: -18.5,
      angleRad: 0.02, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: 620, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 5.8, pelvisDropPx: 6.4,
      torsoLeanRad: 0.30, headNodRad: 0.18, px: 6.8, py: -12.4, offX: 13.6, offY: -12.8,
      angleRad: 0.24, floorContact: true, fullExt: true, cloth: -0.22,
    }),
    rangedSurrKf({
      tMs: 940, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: BOW_LAY_ROOT_X, pelvisDropPx: 9.8,
      torsoLeanRad: 0.42, headNodRad: 0.26, px: 7.4, py: -6.8, offX: BOW_LAY_OFF_X, offY: BOW_SURRENDER_PROP_Y,
      angleRad: 0.36, floorContact: true, fullExt: true, cloth: -0.32,
    }),
    rangedSurrKf({
      tMs: BOW_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: BOW_LAY_ROOT_X, pelvisDropPx: 9.8,
      torsoLeanRad: 0.42, headNodRad: 0.26, px: 7.4, py: -6.8, offX: BOW_LAY_OFF_X, offY: BOW_SURRENDER_PROP_Y,
      angleRad: 0.36, floorContact: true, fullExt: true, cloth: -0.26,
    }),
    rangedSurrKf({
      tMs: 1260, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 8.6,
      torsoLeanRad: 0.28, headNodRad: 0.29, px: 6.4, py: -9.8, offX: 9.2, offY: -10.4,
      angleRad: 0.34, floorContact: true, fullExt: false, cloth: -0.04,
    }),
    rangedSurrKf({
      tMs: 1580, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.40, floorContact: true, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: BOW_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.40, floorContact: true, fullExt: false, cloth: 0.18,
    }),
  ]),
};

const DAGGERS_LAY_ROOT_X = 11.2;
const DAGGERS_GRIP_A_X = DAGGERS_SURRENDER_PROP_X - Math.cos(DAGGERS_SURRENDER_PROP_ANGLE_RAD) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
const DAGGERS_GRIP_B_X = DAGGERS_SURRENDER_PROP_X + Math.cos(DAGGERS_SURRENDER_PROP_ANGLE_RAD) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
const DAGGERS_GRIP_Y = DAGGERS_SURRENDER_PROP_Y - Math.sin(DAGGERS_SURRENDER_PROP_ANGLE_RAD) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
const DAGGERS_LAY_MAIN_PX = DAGGERS_GRIP_A_X - DAGGERS_LAY_ROOT_X;
const DAGGERS_LAY_OFF_PX = DAGGERS_GRIP_B_X - DAGGERS_LAY_ROOT_X;

export const DAGGERS_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'throwing_daggers_surrender',
  verdictKey: 'surrender',
  durationMs: DAGGERS_SURRENDER_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'throwing_daggers', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: DAGGERS_SURRENDER_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'throwing_daggers',
        worldX: DAGGERS_SURRENDER_PROP_X,
        worldY: DAGGERS_SURRENDER_PROP_Y,
        angleRad: DAGGERS_SURRENDER_PROP_ANGLE_RAD,
        buriedDepthPx: 0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
  ],
  keyframes: unwrapClipWristNeutral([
    idleStartKf(DAGGERS_IDLE_CLIP),
    rangedSurrKf({
      tMs: DAGGERS_SURRENDER_FLIP_END_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 3.6,
      torsoLeanRad: 0.18, headNodRad: 0.08, px: 7.4, py: -18.2, offX: 12.6, offY: -18.6,
      angleRad: -0.10, fullExt: false, cloth: 0.16,
    }),
    rangedSurrKf({
      tMs: 640, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 4.8, pelvisDropPx: 7.4,
      torsoLeanRad: 0.30, headNodRad: 0.18, px: 6.4, py: -10.8, offX: 11.4, offY: -10.8,
      angleRad: 0.16, floorContact: true, fullExt: true, cloth: -0.22,
    }),
    rangedSurrKf({
      tMs: 920, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: DAGGERS_LAY_ROOT_X, pelvisDropPx: 9.8,
      torsoLeanRad: 0.42, headNodRad: 0.25, px: DAGGERS_LAY_MAIN_PX, py: DAGGERS_GRIP_Y,
      offX: DAGGERS_LAY_OFF_PX, offY: DAGGERS_GRIP_Y,
      angleRad: 0.20, floorContact: true, fullExt: true, cloth: -0.32,
    }),
    rangedSurrKf({
      tMs: DAGGERS_SURRENDER_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: DAGGERS_LAY_ROOT_X, pelvisDropPx: 9.8,
      torsoLeanRad: 0.42, headNodRad: 0.25, px: DAGGERS_LAY_MAIN_PX, py: DAGGERS_GRIP_Y,
      offX: DAGGERS_LAY_OFF_PX, offY: DAGGERS_GRIP_Y,
      angleRad: 0.20, floorContact: true, fullExt: true, cloth: -0.26,
    }),
    rangedSurrKf({
      tMs: 1240, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 8.6,
      torsoLeanRad: 0.28, headNodRad: 0.29, px: 6.4, py: -9.8, offX: 9.2, offY: -10.4,
      angleRad: 0.32, floorContact: true, fullExt: false, cloth: -0.04,
    }),
    rangedSurrKf({
      tMs: 1540, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.38, floorContact: true, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: DAGGERS_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.22, headNodRad: 0.34, px: 6.8, py: -11.4, offX: 9.8, offY: -11.2,
      angleRad: 0.38, floorContact: true, fullExt: false, cloth: 0.18,
    }),
  ]),
};

export const ASTRAL_ORB_SURRENDER_CLIP: WeaponAnimClip = {
  id: 'astral_orb_surrender',
  verdictKey: 'surrender',
  durationMs: ASTRAL_ORB_SURRENDER_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'astral_orb', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: unwrapClipWristNeutral([
    idleStartKf(ASTRAL_ORB_IDLE_CLIP),
    rangedSurrKf({
      tMs: ASTRAL_ORB_SURRENDER_CRADLE_END_MS, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 2.2,
      torsoLeanRad: 0.08, headNodRad: 0.08, px: 7.4, py: -18.2, offX: 11.4, offY: -18.4,
      angleRad: 0.02, fullExt: false, cloth: 0.14,
    }),
    rangedSurrKf({
      tMs: 680, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 3.4,
      torsoLeanRad: 0.14, headNodRad: 0.16, px: 6.8, py: -16.6, offX: 10.6, offY: -16.8,
      angleRad: 0.08, fullExt: false, cloth: -0.06,
    }),
    rangedSurrKf({
      tMs: 1080, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 6.4,
      torsoLeanRad: 0.20, headNodRad: 0.24, px: 6.8, py: -13.8, offX: 10.6, offY: -14.0,
      angleRad: 0.16, fullExt: false, cloth: -0.18,
    }),
    rangedSurrKf({
      tMs: 1480, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.24, headNodRad: 0.34, px: 7.0, py: -11.4, offX: 10.8, offY: -11.6,
      angleRad: 0.22, fullExt: false, cloth: 0.12,
    }),
    rangedSurrKf({
      tMs: ASTRAL_ORB_SURRENDER_DURATION_MS, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 8.4,
      torsoLeanRad: 0.24, headNodRad: 0.34, px: 7.0, py: -11.4, offX: 10.8, offY: -11.6,
      angleRad: 0.22, fullExt: false, cloth: 0.18,
    }),
  ]),
};

export const RANGED_SURRENDER_CLIPS: Readonly<Record<RangedWeaponId, WeaponAnimClip>> = {
  wand: WAND_SURRENDER_CLIP,
  tome: TOME_SURRENDER_CLIP,
  bow: BOW_SURRENDER_CLIP,
  throwing_daggers: DAGGERS_SURRENDER_CLIP,
  astral_orb: ASTRAL_ORB_SURRENDER_CLIP,
};

export const RANGED_SURRENDER_KNEEL_META: Readonly<Record<RangedWeaponId, SurrenderKneelMeta>> = {
  wand: { mode: 'one_knee', kneelStartMs: 480, kneelCompleteMs: 1440, kneeTouchDustMs: 1380, releaseMs: WAND_SURRENDER_RELEASE_MS },
  tome: { mode: 'one_knee', kneelStartMs: 600, kneelCompleteMs: 1520, kneeTouchDustMs: 1460, releaseMs: TOME_SURRENDER_RELEASE_MS },
  bow: { mode: 'one_knee', kneelStartMs: 560, kneelCompleteMs: 1480, kneeTouchDustMs: 1420, releaseMs: BOW_SURRENDER_RELEASE_MS },
  throwing_daggers: { mode: 'one_knee', kneelStartMs: 340, kneelCompleteMs: 820, kneeTouchDustMs: 800, releaseMs: DAGGERS_SURRENDER_RELEASE_MS },
  astral_orb: { mode: 'one_knee', kneelStartMs: 680, kneelCompleteMs: 1480, kneeTouchDustMs: 1420, releaseMs: null },
};
