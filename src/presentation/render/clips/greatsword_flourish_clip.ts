import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const GREATSWORD_IDLE_ANGLE_RAD = -3.43;
export const GREATSWORD_IDLE_PX = -2.4;
export const GREATSWORD_IDLE_PY = -13.6;
export const GREATSWORD_IDLE_GRIP_OFF = -9.4;

export const GREATSWORD_VICTORY_DURATION_MS = 3500;
export const GREATSWORD_VICTORY_PLANT_X = 20.0;
export const GREATSWORD_VICTORY_PLANT_Y = -28.0;
export const GREATSWORD_VICTORY_PLANT_MS = 760;
export const GREATSWORD_VICTORY_RELEASE_MS = 820;
export const GREATSWORD_VICTORY_REGRIP_MS = 2840;

const HUM_UPPER_ARM = 8.4;
const HUM_FORE_ARM = 8.2;
const HUM_PELVIS_H = 18;
const HUM_TORSO_L = 12;
const HUM_FRONT_SH_X = -4.8;
const HUM_SH_Y = 1.2;
const TAU = Math.PI * 2;

export interface GreatswordPoseKeyInput {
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
  readonly allowFloorBurial?: boolean | undefined;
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

// Unwraps consecutive wristNeutralOffsetRad values across +-PI so linear interpolation never crosses a branch cut
export function unwrapClipWristNeutral(
  keyframes: readonly WeaponAnimKeyframe[],
): readonly WeaponAnimKeyframe[] {
  const out: WeaponAnimKeyframe[] = [];
  let prev: number | null = null;
  for (let i = 0; i < keyframes.length; i += 1) {
    const kf = keyframes[i];
    if (!kf) continue;
    let w = kf.wristNeutralOffsetRad ?? 0;
    if (prev !== null) {
      while (w - prev > Math.PI) w -= TAU;
      while (w - prev < -Math.PI) w += TAU;
    }
    prev = w;
    out.push({ ...kf, wristNeutralOffsetRad: w });
  }
  return out;
}

// Analytical Humanoid front-forearm axis for explicit-hand 2H grips under strict <= 0.22 rad wrist lock
export function computeGreatswordForeAxis(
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

export function gsPoseKf(k: GreatswordPoseKeyInput): WeaponAnimKeyframe {
  const foreAxis = computeGreatswordForeAxis(k.pelvisDropPx, k.torsoLeanRad, k.px, k.py, k.fullExt === true);
  const wristNeutral = k.wristNeutral ?? wrapRad(k.angleRad - foreAxis);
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
    wristNeutralOffsetRad: wristNeutral,
    gripMainDist: 0,
    gripOffDist: k.gripOffDist === undefined ? GREATSWORD_IDLE_GRIP_OFF : k.gripOffDist,
    handSlide: 0,
    perspectiveState: k.perspective ?? 'profile',
    trailActive: k.trail === true,
    allowFloorContact: k.allowFloorBurial === true,
    allowFloorBurial: k.allowFloorBurial === true,
    allowOverheadReach: k.overhead !== false,
    allowFullExtension: k.fullExt === true,
    expressiveSwing: k.expressive === true,
    clothSwayBias: k.cloth,
  };
}

export function gsIdleGuardKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return gsPoseKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 2.2,
    torsoLeanRad: 0.12,
    headNodRad: 0.03,
    px: GREATSWORD_IDLE_PX,
    py: GREATSWORD_IDLE_PY,
    angleRad: GREATSWORD_IDLE_ANGLE_RAD,
    gripOffDist: GREATSWORD_IDLE_GRIP_OFF,
    fullExt: false,
    expressive: false,
    cloth: 0.24,
  });
}

const PLANT_ROOT_X = 8.5;
const PLANT_LOCAL_X = GREATSWORD_VICTORY_PLANT_X - PLANT_ROOT_X;
const PLANT_ANGLE_RAD = Math.PI * 0.5;
const DUST_ROOT_X = -5.5;

export const GREATSWORD_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'greatsword_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: GREATSWORD_VICTORY_DURATION_MS,
  weaponCues: [
    { tMs: 0, mainSlot: 'greatsword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
    {
      tMs: GREATSWORD_VICTORY_RELEASE_MS,
      mainSlot: null,
      pinnedWorldWeapon: {
        weaponId: 'greatsword',
        worldX: GREATSWORD_VICTORY_PLANT_X,
        worldY: GREATSWORD_VICTORY_PLANT_Y,
        angleRad: PLANT_ANGLE_RAD,
        buriedDepthPx: 10.0,
        isActorRelative: true,
      },
      swapSpeed: 'standard',
      swapFx: 'none',
    },
    { tMs: GREATSWORD_VICTORY_REGRIP_MS, mainSlot: 'greatsword', pinnedWorldWeapon: null, swapSpeed: 'standard', swapFx: 'none' },
  ],
  keyframes: unwrapClipWristNeutral([
    gsIdleGuardKf(0, 'anticipation'),
    gsPoseKf({
      tMs: 180, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.0, pelvisDropPx: 2.6,
      torsoLeanRad: 0.08, headNodRad: 0.02, px: 1.6, py: -17.5, angleRad: -2.8, gripOffDist: -9.0,
      fullExt: true, expressive: true, cloth: 0.55,
    }),
    gsPoseKf({
      tMs: 320, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 2.2, pelvisDropPx: 2.2,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: 6.2, py: -24.5, angleRad: -2.18, gripOffDist: -8.4,
      fullExt: true, expressive: true, cloth: 0.85,
    }),
    gsPoseKf({
      tMs: 440, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 3.8, pelvisDropPx: 1.8,
      torsoLeanRad: -0.02, headNodRad: -0.03, px: 6.8, py: -34.2, angleRad: -1.42, gripOffDist: -8.0,
      perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 0.95,
    }),
    gsPoseKf({
      tMs: 540, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 5.2, pelvisDropPx: 1.6,
      torsoLeanRad: 0.04, headNodRad: -0.02, px: 6.4, py: -39.2, angleRad: -0.68, gripOffDist: -7.8,
      perspective: 'overhead_hoist', fullExt: true, expressive: true, cloth: 0.65,
    }),
    gsPoseKf({
      tMs: 620, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 7.4, pelvisDropPx: 1.4,
      torsoLeanRad: 0.12, headNodRad: 0.01, px: 10.8, py: -34.2, angleRad: 0.72, gripOffDist: -8.0,
      trail: true, fullExt: true, expressive: true, cloth: -0.45,
    }),
    gsPoseKf({
      tMs: 695, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: PLANT_ROOT_X, pelvisDropPx: 1.3,
      torsoLeanRad: 0.14, headNodRad: 0.02, px: PLANT_LOCAL_X, py: -33.2, angleRad: PLANT_ANGLE_RAD, gripOffDist: -8.4,
      trail: true, fullExt: true, expressive: true, cloth: -1.1,
    }),
    gsPoseKf({
      tMs: GREATSWORD_VICTORY_PLANT_MS, phase: 'contact', easing: 'easeInQuad', rootOffsetX: PLANT_ROOT_X, pelvisDropPx: 1.6,
      torsoLeanRad: 0.16, headNodRad: 0.05, px: PLANT_LOCAL_X, py: GREATSWORD_VICTORY_PLANT_Y, angleRad: PLANT_ANGLE_RAD, gripOffDist: -8.5,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: -1.5,
    }),
    gsPoseKf({
      tMs: GREATSWORD_VICTORY_RELEASE_MS, phase: 'contact', easing: 'linear', rootOffsetX: PLANT_ROOT_X, pelvisDropPx: 1.6,
      torsoLeanRad: 0.16, headNodRad: 0.05, px: PLANT_LOCAL_X, py: GREATSWORD_VICTORY_PLANT_Y, angleRad: PLANT_ANGLE_RAD, gripOffDist: -8.5,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: -1.1,
    }),
    gsPoseKf({
      tMs: 960, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 1.5, pelvisDropPx: 1.5,
      torsoLeanRad: 0.09, headNodRad: 0.03, px: 9.2, py: -27.2, offX: 12.2, offY: -30.0, angleRad: 0.25, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: -0.2,
    }),
    gsPoseKf({
      tMs: 1120, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.2,
      torsoLeanRad: 0.04, headNodRad: 0.02, px: 7.4, py: -24.0, offX: 13.2, offY: -30.2, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.28,
    }),
    gsPoseKf({
      tMs: 1320, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.25,
      torsoLeanRad: 0.04, headNodRad: 0.02, px: 7.4, py: -23.6, offX: 13.4, offY: -30.6, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.34,
    }),
    gsPoseKf({
      tMs: 1440, phase: 'followThrough', easing: 'easeInQuad', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.5,
      torsoLeanRad: 0.06, headNodRad: 0.05, px: 10.6, py: -27.2, offX: 11.2, offY: -27.5, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.14,
    }),
    gsPoseKf({
      tMs: 1620, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.2,
      torsoLeanRad: 0.03, headNodRad: 0.02, px: 8.2, py: -30.2, offX: 13.4, offY: -23.6, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.36,
    }),
    gsPoseKf({
      tMs: 1860, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.15,
      torsoLeanRad: 0.03, headNodRad: 0.02, px: 8.0, py: -30.4, offX: 13.6, offY: -23.4, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.38,
    }),
    gsPoseKf({
      tMs: 2000, phase: 'followThrough', easing: 'easeInQuad', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.5,
      torsoLeanRad: 0.06, headNodRad: 0.05, px: 10.6, py: -27.2, offX: 11.2, offY: -27.5, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.14,
    }),
    gsPoseKf({
      tMs: 2220, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.15,
      torsoLeanRad: 0.03, headNodRad: 0.01, px: 7.2, py: -24.8, offX: 12.6, offY: -26.8, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.3,
    }),
    gsPoseKf({
      tMs: 2550, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: DUST_ROOT_X, pelvisDropPx: 1.2,
      torsoLeanRad: 0.04, headNodRad: 0.02, px: 7.2, py: -25.0, offX: 12.4, offY: -26.8, angleRad: 0.0, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: 0.28,
    }),
    gsPoseKf({
      tMs: 2700, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 2.0, pelvisDropPx: 1.4,
      torsoLeanRad: 0.1, headNodRad: 0.03, px: 9.8, py: -27.2, offX: 12.0, offY: -33.2, angleRad: 1.15, gripOffDist: null,
      allowFloorBurial: true, fullExt: false, cloth: -0.25,
    }),
    gsPoseKf({
      tMs: 2815, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: PLANT_ROOT_X, pelvisDropPx: 1.6,
      torsoLeanRad: 0.16, headNodRad: 0.05, px: PLANT_LOCAL_X, py: GREATSWORD_VICTORY_PLANT_Y, angleRad: PLANT_ANGLE_RAD, gripOffDist: -8.5,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: -0.65,
    }),
    gsPoseKf({
      tMs: GREATSWORD_VICTORY_REGRIP_MS, phase: 'anticipation', easing: 'linear', rootOffsetX: PLANT_ROOT_X, pelvisDropPx: 1.6,
      torsoLeanRad: 0.16, headNodRad: 0.05, px: PLANT_LOCAL_X, py: GREATSWORD_VICTORY_PLANT_Y, angleRad: PLANT_ANGLE_RAD, gripOffDist: -8.5,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: -0.7,
    }),
    gsPoseKf({
      tMs: 2960, phase: 'anticipation', easing: 'linear', rootOffsetX: 7.4, pelvisDropPx: 2.4,
      torsoLeanRad: 0.06, headNodRad: 0.02, px: 11.2, py: -29.2, angleRad: 1.48, gripOffDist: -8.5,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: -0.2,
    }),
    gsPoseKf({
      tMs: 3005, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 6.0, pelvisDropPx: 2.0,
      torsoLeanRad: 0.08, headNodRad: 0.01, px: 11.4, py: -26.0, angleRad: 0.62, gripOffDist: -8.0,
      allowFloorBurial: true, fullExt: true, expressive: true, cloth: 0.35,
    }),
    gsPoseKf({
      tMs: 3075, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 1.8,
      torsoLeanRad: 0.04, headNodRad: -0.01, px: 11.8, py: -23.2, angleRad: 0.04, gripOffDist: -8.0,
      fullExt: true, expressive: true, cloth: 0.75,
    }),
    gsPoseKf({
      tMs: 3185, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 2.4, pelvisDropPx: 1.9,
      torsoLeanRad: 0.04, headNodRad: 0.0, px: 8.4, py: -24.2, angleRad: -1.05, gripOffDist: -8.0,
      fullExt: true, expressive: true, cloth: 0.95,
    }),
    gsPoseKf({
      tMs: 3300, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.8, pelvisDropPx: 2.1,
      torsoLeanRad: 0.06, headNodRad: 0.01, px: 4.8, py: -24.6, angleRad: -2.25, gripOffDist: -8.6,
      fullExt: true, expressive: true, cloth: 0.65,
    }),
    gsPoseKf({
      tMs: 3405, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 2.3,
      torsoLeanRad: 0.1, headNodRad: 0.02, px: 0.8, py: -17.0, angleRad: -3.02, gripOffDist: -9.2,
      fullExt: false, cloth: 0.4,
    }),
    gsIdleGuardKf(GREATSWORD_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
  ]),
};
