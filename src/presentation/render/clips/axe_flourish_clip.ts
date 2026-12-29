import type { AnimEasingId, WeaponAnimClip, WeaponAnimKeyframe, WeaponClipPhase } from '../anim_clip.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';

export const AXE_IDLE_ANGLE_RAD = -2.22;
export const AXE_VICTORY_DURATION_MS = 2100;
export const AXE_IDLE_PX = 2.6;
export const AXE_IDLE_PY = -26.8;
export const AXE_IDLE_OFF_X = 11.4;
export const AXE_IDLE_OFF_Y = -12.6;

const HUM_UPPER_ARM = 8.4;
const HUM_FORE_ARM = 8.2;
const HUM_PELVIS_H = 18;
const HUM_TORSO_L = 12;
const HUM_FRONT_SH_X = -4.8;
const HUM_SH_Y = 1.2;
const TAU = Math.PI * 2;

export interface AxeKfInput {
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
  readonly flipEdge?: boolean | undefined;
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

// Analytical Humanoid front-forearm axis for explicit 1H grips under strict <= 0.22 rad wrist lock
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

export function axeKf(k: AxeKfInput): WeaponAnimKeyframe {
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
    gripOffDist: k.gripOffDist === undefined ? null : k.gripOffDist,
    handSlide: 0,
    perspectiveState: k.perspective ?? 'profile',
    trailActive: k.trail === true,
    flipWeaponEdge: k.flipEdge === true,
    allowOverheadReach: k.overhead !== false,
    allowFullExtension: k.fullExt === true,
    expressiveSwing: k.expressive === true,
    clothSwayBias: k.cloth,
  };
}

export function axePoseKf(k: AxeKfInput): WeaponAnimKeyframe {
  const foreAxis = computeHumanoidForeAxis(k.pelvisDropPx, k.torsoLeanRad, k.px, k.py, k.fullExt === true);
  const wristNeutral = k.wristNeutral ?? wrapRad(k.angleRad - foreAxis);
  return axeKf({ ...k, wristNeutral });
}

export function axeIdleGuardKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return axePoseKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.5,
    torsoLeanRad: 0.12,
    headNodRad: 0.02,
    px: AXE_IDLE_PX,
    py: AXE_IDLE_PY,
    offX: AXE_IDLE_OFF_X,
    offY: AXE_IDLE_OFF_Y,
    angleRad: AXE_IDLE_ANGLE_RAD,
    gripOffDist: null,
    overhead: true,
    fullExt: false,
    cloth: 0.28,
  });
}

export const AXE_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'axe_victory_flourish',
  verdictKey: 'victory_flourish',
  durationMs: AXE_VICTORY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'axe', swapSpeed: 'standard', swapFx: 'none' }],
  keyframes: [
    axeIdleGuardKf(0, 'anticipation'),
    axePoseKf({
      tMs: 145, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.7,
      torsoLeanRad: 0.02, headNodRad: -0.02, px: 3.4, py: -31.8, offX: 8.6, offY: -14.2,
      angleRad: -1.82, fullExt: true, expressive: true, cloth: 0.72,
    }),
    axePoseKf({
      tMs: 255, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 1.8,
      torsoLeanRad: -0.06, headNodRad: -0.04, px: 6.4, py: -36.8, offX: 2.2, offY: -16.8,
      angleRad: -1.18, fullExt: true, expressive: true, cloth: 1.05,
    }),
    axePoseKf({
      tMs: 340, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 0.8, pelvisDropPx: 2.1,
      torsoLeanRad: 0.14, headNodRad: 0.03, px: 12.6, py: -28.4, offX: -1.4, offY: -17.0,
      angleRad: -0.08, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -0.9,
    }),
    axePoseKf({
      tMs: 420, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 1.8, pelvisDropPx: 2.2,
      torsoLeanRad: 0.22, headNodRad: 0.06, px: 13.8, py: -24.4, offX: -2.4, offY: -16.8,
      angleRad: 0.88, perspective: 'diagonal_forehand', trail: true, fullExt: true, expressive: true, cloth: -1.65,
    }),
    axePoseKf({
      tMs: 740, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 1.3, pelvisDropPx: 2.0,
      torsoLeanRad: 0.18, headNodRad: 0.04, px: 13.4, py: -24.6, offX: -1.4, offY: -16.4,
      angleRad: 0.72, fullExt: true, expressive: true, cloth: -0.95,
    }),
    axePoseKf({
      tMs: 930, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 2.2,
      torsoLeanRad: 0.12, headNodRad: 0.02, px: 10.6, py: -26.8, offX: 4.5, offY: -14.8,
      angleRad: -0.32, fullExt: true, expressive: true, cloth: -0.1,
    }),
    axePoseKf({
      tMs: 1110, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: -0.2, pelvisDropPx: 2.1,
      torsoLeanRad: 0.06, headNodRad: 0.0, px: 4.8, py: -28.4, offX: 9.2, offY: -13.6,
      angleRad: -1.52, fullExt: true, expressive: true, cloth: 0.55,
    }),
    axePoseKf({
      tMs: 1260, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 2.45,
      torsoLeanRad: 0.14, headNodRad: 0.04, px: AXE_IDLE_PX + 0.1, py: AXE_IDLE_PY + 0.6,
      offX: AXE_IDLE_OFF_X, offY: AXE_IDLE_OFF_Y + 0.4,
      angleRad: AXE_IDLE_ANGLE_RAD - 0.04, fullExt: false, cloth: 0.5,
    }),
    axePoseKf({
      tMs: 1420, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.0, pelvisDropPx: 1.65,
      torsoLeanRad: 0.12, headNodRad: 0.02, px: AXE_IDLE_PX, py: AXE_IDLE_PY + 0.1,
      offX: AXE_IDLE_OFF_X, offY: AXE_IDLE_OFF_Y,
      angleRad: AXE_IDLE_ANGLE_RAD, fullExt: false, cloth: 0.32,
    }),
    axePoseKf({
      tMs: 1840, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.05, pelvisDropPx: 1.75,
      torsoLeanRad: 0.125, headNodRad: 0.025, px: AXE_IDLE_PX + 0.05, py: AXE_IDLE_PY + 0.15,
      offX: AXE_IDLE_OFF_X + 0.1, offY: AXE_IDLE_OFF_Y + 0.1,
      angleRad: AXE_IDLE_ANGLE_RAD + 0.015, fullExt: false, cloth: 0.34,
    }),
    axeIdleGuardKf(AXE_VICTORY_DURATION_MS, 'land', 'easeOutQuad'),
  ],
};
