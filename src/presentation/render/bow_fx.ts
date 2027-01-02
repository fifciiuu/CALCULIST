import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  BOW_STRING_RELEASE_DURATION_MS, DEFAULT_BOW_HALF_SPAN_PX, DEFAULT_BOW_LIMB_FLEX_K_PX,
  sampleBowStringRelease, solveBowTensionState,
} from '../physics/ranged_contact_solver.ts';
import type { SteppedMotionBlurSample } from '../physics/secondary_springs.ts';
import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, mixAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import { HERESY_STEEL_INFUSION, HERESY_STEEL_INFUSION_ABGR, type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow, drawObsidianRimGlowSegment, isHeresyActive, renderHeresyArcCrackle, renderHeresyFinisherGlint, resolveHeresyRimAbgr } from './heresy_vfx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const BOW_HALF_SPAN_PX = DEFAULT_BOW_HALF_SPAN_PX;
export const BOW_LIMB_FLEX_K_PX = DEFAULT_BOW_LIMB_FLEX_K_PX;
export const BOW_BRACE_OFFSET_PX = 3.5;
export const BOW_CRIT_OUTLINE_HEX = '#450a0a';
export const BOW_CRIT_ARROW_SCALE = 1.2;
export const BOW_SUMMON_CONDENSE_MS = 90;
export const BOW_FLOURISH_DURATION_MS = 1950;
export const BOW_FLOURISH_PLUCK_MS = 580;
export const BOW_FLOURISH_PLUCK_END_MS = BOW_FLOURISH_PLUCK_MS + BOW_STRING_RELEASE_DURATION_MS;
export const BOW_FLOURISH_SPARK_COUNT = 10;

export const BOW_BASE_PALETTE = {
  woodDarkHex: '#3a2318', woodMidHex: '#6e4429', woodLitHex: '#a46e42',
  gripHex: '#25171d', brassHex: '#d4a346', hornHex: '#e8dec8',
  stringHex: '#e8e1d5', stringShadowHex: '#9b93a8', steelHex: '#e5e7eb',
  steelHotHex: '#ffffff', fletchHex: '#d8d2c5', shaftHex: '#6a4427',
  critOutlineHex: BOW_CRIT_OUTLINE_HEX, inkHex: INK_CONTOUR_HEX,
} as const;

const WOOD_DARK = hexToAbgr(BOW_BASE_PALETTE.woodDarkHex);
const WOOD_MID = hexToAbgr(BOW_BASE_PALETTE.woodMidHex);
const WOOD_LIT = hexToAbgr(BOW_BASE_PALETTE.woodLitHex);
const GRIP_DARK = hexToAbgr(BOW_BASE_PALETTE.gripHex);
const BRASS_LIT = hexToAbgr(BOW_BASE_PALETTE.brassHex);
const HORN_TIP = hexToAbgr(BOW_BASE_PALETTE.hornHex);
const STRING_MAIN = hexToAbgr(BOW_BASE_PALETTE.stringHex);
const STRING_DIM = hexToAbgr(BOW_BASE_PALETTE.stringShadowHex);
const STEEL_MAIN = hexToAbgr(BOW_BASE_PALETTE.steelHex);
const STEEL_HOT = hexToAbgr(BOW_BASE_PALETTE.steelHotHex);
const FLETCH_MAIN = hexToAbgr(BOW_BASE_PALETTE.fletchHex);
const SHAFT_WOOD = hexToAbgr(BOW_BASE_PALETTE.shaftHex);
const CRIT_OUTLINE = hexToAbgr(BOW_CRIT_OUTLINE_HEX);
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type BowArrowKind = 'bow_normal' | 'bow_crit_rapid' | 'bow_crit_heavy' | 'bow_graze' | 'bow_whiff';

export interface BowWeaponVisual {
  readonly gripX: number; readonly gripY: number; readonly handMainX: number; readonly handMainY: number;
  readonly aimAngleRad: number; readonly draw: number; readonly drawPx?: number | undefined;
  readonly stringHooked?: boolean | undefined; readonly limbFlexPx: number;
  readonly upperTipX: number; readonly upperTipY: number; readonly lowerTipX: number; readonly lowerTipY: number;
  readonly nockX: number; readonly nockY: number;
  readonly releaseActive: boolean; readonly releaseWaveOffsetPx: number; readonly releaseEnvelopePx: number;
  readonly isSnapped: boolean; readonly nockedArrowVisible: boolean; readonly summonProgress: number;
  readonly isCritOverdrive: boolean; readonly isHeavyCritArrow: boolean; readonly broadheadGlintProgress: number;
}
export interface BowArrowVisual {
  readonly kind: BowArrowKind; readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly angleRad: number; readonly progress: number; readonly isHeavyCrit: boolean;
  readonly isCritOverdrive: boolean; readonly blur: SteppedMotionBlurSample;
}
export interface BowPinnedArrowVisual {
  readonly x: number; readonly y: number; readonly baseAngleRad: number; readonly angleOffsetRad: number;
  readonly envelopeRad: number; readonly motionBlurIntensity: number; readonly progress: number;
  readonly isHeavyCrit: boolean; readonly blur: SteppedMotionBlurSample;
}
export interface BowStuckGroundArrowVisual {
  readonly x: number; readonly y: number; readonly angleRad: number; readonly alpha: number; readonly quiverRad: number;
  readonly isHeavyCrit?: boolean | undefined; readonly isCritOverdrive?: boolean | undefined;
}
export interface BowRicochetArrowVisual {
  readonly x: number; readonly y: number; readonly angleRad: number; readonly alpha: number;
  readonly isCritOverdrive: boolean; readonly isHeavyCrit: boolean;
}
export interface BowSceneSnapshot {
  readonly weapon: BowWeaponVisual | null; readonly arrows: readonly BowArrowVisual[];
  readonly pinnedArrow: BowPinnedArrowVisual | null; readonly groundArrows: readonly BowStuckGroundArrowVisual[];
  readonly ricochetArrows: readonly BowRicochetArrowVisual[];
}
export interface BowWeaponRenderOptions {
  readonly sockets: SkeletonSockets; readonly facing: FacingDirection; readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster'; readonly bowState?: BowWeaponVisual | null | undefined;
  readonly angleRad?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined; readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined; readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined; readonly heresySteelAlpha?: number | undefined;
}
export interface BowFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number;
  readonly stringMidX: number; readonly stringMidY: number;
  readonly aimAngleRad: number; readonly facing: FacingDirection;
}
export interface BowPluckSparkSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const evalQuad = (p0: number, p1: number, p2: number, t: number): number => (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
const clampAboveFloor = (y: number): number => (y > ARENA_FLOOR_Y - 2 ? ARENA_FLOOR_Y - 2 : y);

export function rasterizeHolsteredWarbow(angleRad: number, scale = BACK_HOLSTER_SCALE): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  plotWeaponRotRect(c, s, -1.1, 1.1, -2.5, 2.5, GRIP_DARK, scale);
  plotWeaponRotRect(c, s, -0.8, 0.9, -0.8, 0.8, BRASS_LIT, scale);
  plotWeaponRotRect(c, s, -1.3, 0.5, -7.2, -2.5, WOOD_DARK, scale);
  plotWeaponRotRect(c, s, -0.8, 0.3, -7.0, -2.5, WOOD_MID, scale);
  plotWeaponRotRect(c, s, -1.3, 0.5, 2.5, 7.2, WOOD_DARK, scale);
  plotWeaponRotRect(c, s, -0.8, 0.3, 2.5, 7.0, WOOD_MID, scale);
  plotWeaponRotRect(c, s, -2.7, -0.9, -11.4, -7.0, WOOD_DARK, scale);
  plotWeaponRotRect(c, s, -2.2, -1.1, -11.0, -7.2, WOOD_LIT, scale);
  plotWeaponRotRect(c, s, -2.7, -0.9, 7.0, 11.4, WOOD_DARK, scale);
  plotWeaponRotRect(c, s, -2.2, -1.1, 7.2, 11.0, WOOD_LIT, scale);
  plotWeaponRotRect(c, s, -3.2, -2.1, -12.2, -11.0, HORN_TIP, scale);
  plotWeaponRotRect(c, s, -3.2, -2.1, 11.0, 12.2, HORN_TIP, scale);
  plotWeaponRotRect(c, s, -2.7, -2.3, -11.0, 11.0, STRING_DIM, scale);
}

function buildFallbackBowVisual(
  sockets: SkeletonSockets, facing: FacingDirection, angleRad: number, isCritOverdrive: boolean,
): BowWeaponVisual {
  const gripX = sockets.hand_off.x; const gripY = sockets.hand_off.y;
  const aim = facing === 1 ? angleRad : Math.PI - angleRad;
  const t = solveBowTensionState({
    gripX, gripY, aimAngleRad: aim, draw: 0, handMainX: sockets.hand_main.x, handMainY: sockets.hand_main.y,
    halfSpanPx: BOW_HALF_SPAN_PX, kBowPx: BOW_LIMB_FLEX_K_PX, braceOffsetPx: BOW_BRACE_OFFSET_PX,
  });
  return {
    gripX, gripY, handMainX: sockets.hand_main.x, handMainY: sockets.hand_main.y, aimAngleRad: aim,
    draw: t.drawClamped, limbFlexPx: t.limbFlexPx, upperTipX: t.upperTipX, upperTipY: t.upperTipY,
    lowerTipX: t.lowerTipX, lowerTipY: t.lowerTipY, nockX: t.nockX, nockY: t.nockY,
    releaseActive: false, releaseWaveOffsetPx: 0, releaseEnvelopePx: 0, isSnapped: false,
    nockedArrowVisible: false, summonProgress: 0, isCritOverdrive, isHeavyCritArrow: false, broadheadGlintProgress: 0,
  };
}

function drawWarbowStave(
  compositor: DualBufferCompositor, bow: BowWeaponVisual, oxPx: number, oyPx: number, alpha: number, flashAbgr: number | null, heresySteelAlpha = 0,
): void {
  const gx = toPx(bow.gripX) + oxPx; const gy = toPx(clampAboveFloor(bow.gripY)) + oyPx;
  const ux = toPx(bow.upperTipX) + oxPx; const uy = toPx(clampAboveFloor(bow.upperTipY)) + oyPx;
  const lx = toPx(bow.lowerTipX) + oxPx; const ly = toPx(clampAboveFloor(bow.lowerTipY)) + oyPx;
  const cosA = Math.cos(bow.aimAngleRad); const sinA = Math.sin(bow.aimAngleRad);
  const perpSign = cosA < 0 ? -1 : 1;
  const upX = perpSign * sinA; const upY = -perpSign * cosA;
  const bellyShift = 2.6 + bow.limbFlexPx * 0.16;
  const staveInfA = flashAbgr === null && heresySteelAlpha > 0.01 ? clamp01(heresySteelAlpha) : 0;
  const maxLightY = INTERNAL_FLOOR_Y + oyPx;

  const uCtrlX = toPx(bow.gripX + cosA * bellyShift + upX * (BOW_HALF_SPAN_PX * 0.56)) + oxPx;
  const uCtrlY = toPx(clampAboveFloor(bow.gripY + sinA * bellyShift + upY * (BOW_HALF_SPAN_PX * 0.56))) + oyPx;
  const lCtrlX = toPx(bow.gripX + cosA * bellyShift - upX * (BOW_HALF_SPAN_PX * 0.56)) + oxPx;
  const lCtrlY = toPx(clampAboveFloor(bow.gripY + sinA * bellyShift - upY * (BOW_HALF_SPAN_PX * 0.56))) + oyPx;

  const steps = 14;
  const upperPts: Array<readonly [number, number]> = [];
  const lowerPts: Array<readonly [number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    upperPts.push([evalQuad(gx, uCtrlX, ux, t), evalQuad(gy, uCtrlY, uy, t)]);
    lowerPts.push([evalQuad(gx, lCtrlX, lx, t), evalQuad(gy, lCtrlY, ly, t)]);
  }

  const drawLimbPass = (pts: ReadonlyArray<readonly [number, number]>, pass: 'ink' | 'wood'): void => {
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i]; const b = pts[i + 1];
      if (!a || !b) continue;
      if (pass === 'ink') {
        compositor.drawLineAlpha(a[0] - 1, a[1], b[0] - 1, b[1], INK_ABGR, alpha);
        compositor.drawLineAlpha(a[0] + 1, a[1], b[0] + 1, b[1], INK_ABGR, alpha);
        compositor.drawLineAlpha(a[0], a[1] - 1, b[0], b[1] - 1, INK_ABGR, alpha);
        compositor.drawLineAlpha(a[0], a[1] + 1, b[0], b[1] + 1, INK_ABGR, alpha);
        compositor.drawLineAlpha(a[0] + cosA * 2, a[1] + sinA * 2, b[0] + cosA * 2, b[1] + sinA * 2, INK_ABGR, alpha);
      } else {
        const isTip = i >= pts.length - 3; const isRiser = i <= 2;
        const isWoodBody = !isTip && !isRiser;
        const baseMain = isTip ? HORN_TIP : isRiser ? GRIP_DARK : i <= 6 ? WOOD_MID : WOOD_DARK;
        const baseLit = isTip ? STEEL_HOT : isRiser ? BRASS_LIT : WOOD_LIT;
        const isSpecCrest = i >= 5 && i <= 8;
        const mainCol = flashAbgr ?? (isWoodBody && staveInfA > 0
          ? mixAbgr(baseMain, i <= 7 ? HERESY_STEEL_INFUSION_ABGR.mid : HERESY_STEEL_INFUSION_ABGR.shadow, staveInfA)
          : baseMain);
        const litCol = flashAbgr ?? (isWoodBody && staveInfA > 0
          ? mixAbgr(baseLit, isSpecCrest ? HERESY_STEEL_INFUSION_ABGR.edge : HERESY_STEEL_INFUSION_ABGR.mid, staveInfA)
          : baseLit);
        compositor.drawLineAlpha(a[0], a[1], b[0], b[1], mainCol, alpha);
        compositor.drawLineAlpha(a[0] + cosA, a[1] + sinA, b[0] + cosA, b[1] + sinA, litCol, alpha);
        if (isWoodBody && staveInfA > 0) {
          const lxPx = (a[0] + b[0]) * 0.5 + cosA * 2;
          const lyPx = (a[1] + b[1]) * 0.5 + sinA * 2;
          if (snapPx(lyPx) <= maxLightY) {
            const lr = isSpecCrest ? 251 : 239;
            const lg = isSpecCrest ? 113 : 68;
            const lb = isSpecCrest ? 133 : 68;
            compositor.addLightPixel(lxPx, lyPx, lr, lg, lb, HERESY_STEEL_INFUSION.lightGleamAlpha * staveInfA * alpha);
          }
        }
      }
    }
  };

  drawLimbPass(upperPts, 'ink'); drawLimbPass(lowerPts, 'ink');
  drawLimbPass(upperPts, 'wood'); drawLimbPass(lowerPts, 'wood');
  if (Math.abs(sinA) > 0.7) {
    compositor.fillRectAlpha(gx - 3, gy - 2, 7, 4, flashAbgr ?? GRIP_DARK, alpha);
    compositor.blendPixel(gx - 1, snapPx(gy + sinA), flashAbgr ?? BRASS_LIT, alpha);
  } else {
    compositor.fillRectAlpha(gx - 2, gy - 3, 4, 7, flashAbgr ?? GRIP_DARK, alpha);
    compositor.blendPixel(snapPx(gx + cosA), gy - 1, flashAbgr ?? BRASS_LIT, alpha);
  }
}

function drawBowString(
  compositor: DualBufferCompositor, bow: BowWeaponVisual, oxPx: number, oyPx: number, alpha: number, flashAbgr: number | null,
): void {
  const ux = toPx(bow.upperTipX) + oxPx; const uy = toPx(clampAboveFloor(bow.upperTipY)) + oyPx;
  const lx = toPx(bow.lowerTipX) + oxPx; const ly = toPx(clampAboveFloor(bow.lowerTipY)) + oyPx;
  const strCol = flashAbgr ?? STRING_MAIN; const dimCol = flashAbgr ?? STRING_DIM;

  if (bow.draw > 0.04) {
    const nx = toPx(bow.nockX) + oxPx; const ny = toPx(clampAboveFloor(bow.nockY)) + oyPx;
    compositor.drawLineAlpha(ux, uy, nx, ny, strCol, alpha);
    compositor.drawLineAlpha(nx, ny, lx, ly, strCol, alpha);
    compositor.blendPixel(nx, ny, flashAbgr ?? BRASS_LIT, alpha);
    return;
  }

  if (bow.releaseActive) {
    const cosA = Math.cos(bow.aimAngleRad); const sinA = Math.sin(bow.aimAngleRad);
    const midX = (ux + lx) * 0.5; const midY = (uy + ly) * 0.5;
    const rawWave = bow.releaseWaveOffsetPx * RENDER_SCALE * 1.35;
    const waveOff = Math.sign(rawWave || 1) * Math.max(2.2, Math.abs(rawWave));
    const waveX = midX + cosA * waveOff; const waveY = midY + sinA * waveOff;
    const env = Math.max(3.0, bow.releaseEnvelopePx * 1.05 * RENDER_SCALE);
    compositor.drawLineAlpha(ux, uy, midX + cosA * env, midY + sinA * env, flashAbgr ?? BRASS_LIT, alpha * 0.65);
    compositor.drawLineAlpha(midX + cosA * env, midY + sinA * env, lx, ly, flashAbgr ?? BRASS_LIT, alpha * 0.65);
    compositor.drawLineAlpha(ux, uy, midX - cosA * env, midY - sinA * env, dimCol, alpha * 0.68);
    compositor.drawLineAlpha(midX - cosA * env, midY - sinA * env, lx, ly, dimCol, alpha * 0.68);
    compositor.drawLineAlpha(ux, uy, waveX + cosA, waveY + sinA, INK_ABGR, alpha * 0.72);
    compositor.drawLineAlpha(waveX + cosA, waveY + sinA, lx, ly, INK_ABGR, alpha * 0.72);
    compositor.drawLineAlpha(ux, uy, waveX, waveY, flashAbgr ?? STEEL_HOT, alpha);
    compositor.drawLineAlpha(waveX, waveY, lx, ly, flashAbgr ?? STEEL_HOT, alpha);
    compositor.blendPixel(snapPx(waveX), snapPx(waveY), flashAbgr ?? BRASS_LIT, alpha);
    return;
  }
  if (Math.abs(Math.sin(bow.aimAngleRad)) > 0.7) {
    compositor.drawLineAlpha(ux, uy + 1, lx, ly + 1, INK_ABGR, alpha * 0.85);
    compositor.drawLineAlpha(ux, uy, lx, ly, strCol, alpha);
    return;
  }
  compositor.drawLineAlpha(ux, uy, lx, ly, dimCol, alpha * 0.9);
}

function paintArrowCore(
  compositor: DualBufferCompositor, tipPxX: number, tipPxY: number, angleRad: number, lengthLogicalPx: number,
  isHeavyCrit: boolean, isCritOverdrive: boolean, alpha: number, profile: HeroVfxProfile, clipPxY: number | null,
  heresyTier: HeresyVisualTier = 'none', steelInfusionAlpha = 0,
): void {
  const cosA = Math.cos(angleRad); const sinA = Math.sin(angleRad);
  const perpX = -sinA; const perpY = cosA;
  const lengthPx = lengthLogicalPx * RENDER_SCALE;
  const tailX = tipPxX - cosA * lengthPx; const tailY = tipPxY - sinA * lengthPx;
  const hOn = isHeresyActive(heresyTier);
  const infA = steelInfusionAlpha > 0.01 ? clamp01(steelInfusionAlpha) : 0;
  const useSteelOnly = infA > 0 && !hOn;
  const pal = resolveSlashPalette(profile, isCritOverdrive ? 'hero_overdrive' : 'base');
  const outlineCol = hOn ? resolveHeresyRimAbgr(heresyTier) : isHeavyCrit ? CRIT_OUTLINE : INK_ABGR;
  const outlineThickness = isHeavyCrit || hOn ? 2 : 1;

  const plotSafe = (x: number, y: number, col: number, a: number): void => {
    const sy = snapPx(y);
    if (clipPxY !== null && sy > clipPxY) return;
    compositor.blendPixel(snapPx(x), sy, col, a);
  };

  const steps = Math.max(12, snapPx(lengthPx * 1.45));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    const halfW = u > 0.78 ? (isHeavyCrit ? 2.5 : 1.6) * (1 - (u - 0.78) / 0.28) : u < 0.2 ? (isHeavyCrit ? 2.1 : 1.35) : 0.45;
    const outW = Math.ceil(halfW) + outlineThickness;
    for (let o = -outW; o <= outW; o += 1) {
      if (Math.abs(o) > halfW) {
        const px = bx + perpX * o; const py = by + perpY * o;
        plotSafe(px, py, outlineCol, alpha);
        if (useSteelOnly && u > 0.76 && Math.abs(o) === Math.ceil(halfW) + 1 && (clipPxY === null || snapPx(py) <= clipPxY)) {
          compositor.addLightPixel(px, py, 251, 113, 133, HERESY_STEEL_INFUSION.lightGleamAlpha * infA * alpha);
        }
      }
    }
    if (i === steps) {
      for (let d = 1; d <= outlineThickness; d += 1) {
        plotSafe(bx + cosA * d, by + sinA * d, outlineCol, alpha);
        plotSafe(bx + cosA * d + perpX, by + sinA * d + perpY, outlineCol, alpha);
        plotSafe(bx + cosA * d - perpX, by + sinA * d - perpY, outlineCol, alpha);
      }
    }
  }

  const baseHeadCol = isCritOverdrive ? STEEL_HOT : STEEL_MAIN;
  const baseHeadRim = isCritOverdrive ? hexToAbgr(pal.rimHex) : STEEL_HOT;
  const headCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : useSteelOnly ? mixAbgr(baseHeadCol, HERESY_STEEL_INFUSION_ABGR.edge, infA) : baseHeadCol;
  const headRim = hOn ? resolveHeresyRimAbgr(heresyTier) : useSteelOnly ? mixAbgr(baseHeadRim, HERESY_STEEL_INFUSION_ABGR.mid, infA) : baseHeadRim;
  const shaftCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : isHeavyCrit ? hexToAbgr(pal.rimHex) : isCritOverdrive ? STEEL_MAIN : SHAFT_WOOD;
  const fletchCol = hOn ? resolveHeresyRimAbgr(heresyTier) : isHeavyCrit ? STEEL_HOT : isCritOverdrive ? hexToAbgr(pal.rimHex) : FLETCH_MAIN;

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    if (u > 0.76) {
      plotSafe(bx, by, hOn && u < 0.9 ? OBSIDIAN_CRIMSON_ABGR.voidCore : headCol, alpha);
      const wing = u < 0.9 ? (isHeavyCrit ? 2.0 : 1.2) : 0;
      if (wing > 0) {
        plotSafe(bx + perpX * wing, by + perpY * wing, headRim, alpha);
        plotSafe(bx - perpX * wing, by - perpY * wing, headRim, alpha);
      }
    } else if (u < 0.22) {
      plotSafe(bx, by, shaftCol, alpha);
      const fw = isHeavyCrit ? 2.0 : 1.3;
      plotSafe(bx + perpX * fw, by + perpY * fw, fletchCol, alpha);
      plotSafe(bx - perpX * fw, by - perpY * fw, fletchCol, alpha);
    } else {
      plotSafe(bx, by, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : isHeavyCrit ? STEEL_HOT : shaftCol, alpha);
      if (isHeavyCrit || hOn) {
        plotSafe(bx + perpX, by + perpY, hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : shaftCol, alpha);
        plotSafe(bx - perpX, by - perpY, hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : shaftCol, alpha);
      }
    }
  }
  const fSpan = (isHeavyCrit ? 5.6 : 4.2) * RENDER_SCALE;
  const fWing = (isHeavyCrit ? 3.4 : 2.3) * RENDER_SCALE;
  const fSteps = Math.max(5, snapPx(fSpan * 1.2));
  const vaneEdgeCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : isCritOverdrive ? STEEL_HOT : STEEL_MAIN;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= fSteps; i += 1) {
      const t = i / fSteps;
      const along = 2.4 * RENDER_SCALE - t * fSpan;
      const vx = tailX + cosA * along; const vy = tailY + sinA * along;
      const spread = 1.1 + t * fWing;
      for (let side = -1; side <= 1; side += 2) {
        const px = vx + perpX * spread * side; const py = vy + perpY * spread * side;
        if (pass === 0) {
          plotSafe(px + perpX * side, py + perpY * side, INK_ABGR, alpha);
          plotSafe(px - cosA, py - sinA, INK_ABGR, alpha);
          if (isHeavyCrit || hOn) plotSafe(px + perpX * 1.6 * side, py + perpY * 1.6 * side, CRIT_OUTLINE, alpha * 0.9);
        } else {
          plotSafe(px, py, t < 0.45 ? vaneEdgeCol : fletchCol, alpha);
          plotSafe(px - perpX * 0.7 * side, py - perpY * 0.7 * side, fletchCol, alpha * 0.92);
        }
      }
    }
  }
  if (hOn) {
    drawObsidianRimGlowSegment(compositor, tailX, tailY, tipPxX, tipPxY, 1.5, toSize(isHeavyCrit ? 4.5 : 3), heresyTier, (isHeavyCrit ? 0.56 : 0.4) * alpha);
    drawObsidianHotTipGlow(compositor, tipPxX, tipPxY, 0.7 * alpha, 2);
  } else if (isHeavyCrit || isCritOverdrive) {
    compositor.drawQuantizedGlow(tipPxX, tipPxY, toSize(isHeavyCrit ? 11 : 7), pal.glowHex, (isHeavyCrit ? 0.56 : 0.36) * alpha, isHeavyCrit ? 3 : 2);
  }
}

function drawNockedArrow(
  compositor: DualBufferCompositor, bow: BowWeaponVisual, ox: number, oy: number, oxPx: number, oyPx: number, alpha: number, profile: HeroVfxProfile, heresyTier: HeresyVisualTier = 'none', heresySteelAlpha = 0,
): void {
  if (!bow.nockedArrowVisible || bow.summonProgress <= 0.02) return;
  const cond = clamp01(bow.summonProgress);
  const nx = bow.nockX; const ny = clampAboveFloor(bow.nockY);
  const gx = bow.gripX; const gy = clampAboveFloor(bow.gripY);
  const dx = gx - nx; const dy = gy - ny;
  const dist = Math.hypot(dx, dy);
  const arrowAngle = dist > 1.5 ? Math.atan2(dy, dx) : bow.aimAngleRad;
  const baseLen = bow.isHeavyCritArrow ? 18 * BOW_CRIT_ARROW_SCALE : 15;
  const arrowLen = Math.max(dist + 4.5, baseLen) * (0.45 + 0.55 * cond);
  const tipX = nx + Math.cos(arrowAngle) * arrowLen;
  const tipY = ny + Math.sin(arrowAngle) * arrowLen;
  const tipPxX = toPx(tipX) + oxPx;
  const tipPxY = toPx(tipY) + oyPx;
  const hOn = isHeresyActive(heresyTier);

  paintArrowCore(
    compositor, tipPxX, tipPxY, arrowAngle, arrowLen, bow.isHeavyCritArrow, bow.isCritOverdrive,
    alpha * (0.35 + 0.65 * cond), profile, toPx(ARENA_FLOOR_Y - 2) + oyPx, 'none', heresySteelAlpha,
  );

  // Summoned arrow condensation spark flash (~90ms)
  if (cond < 0.98) {
    const flashEnv = Math.sin(cond * Math.PI);
    const pal = resolveSlashPalette(profile, bow.isCritOverdrive ? 'hero_overdrive' : 'base');
    const flashCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(bow.isCritOverdrive ? pal.rimHex : BOW_BASE_PALETTE.brassHex);
    const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr(bow.isCritOverdrive ? '#ffffff' : BOW_BASE_PALETTE.steelHex);
    const midPxX = toPx(nx + (tipX - nx) * cond) + oxPx;
    const midPxY = toPx(ny + (tipY - ny) * cond) + oyPx;
    const ray = toSize(4.5 * flashEnv, 2);
    compositor.drawLineAlpha(midPxX - ray, midPxY, midPxX + ray, midPxY, coreCol, flashEnv);
    compositor.drawLineAlpha(midPxX, midPxY - ray, midPxX, midPxY + ray, flashCol, flashEnv);
    if (hOn) drawObsidianHotTipGlow(compositor, midPxX, midPxY, 0.68 * flashEnv, 2);
    else compositor.drawQuantizedGlow(midPxX, midPxY, toSize(8), bow.isCritOverdrive ? pal.glowHex : BOW_BASE_PALETTE.brassHex, 0.52 * flashEnv, 2);
  }

  if (bow.broadheadGlintProgress > 0.02) {
    if (hOn) renderHeresyFinisherGlint(compositor, tipX, tipY, clamp01(bow.broadheadGlintProgress), heresyTier, ox, oy);
    else renderControlledFinisherGlint(compositor, tipX, tipY, clamp01(bow.broadheadGlintProgress), ox, oy, '#f2c14e');
  }
}

export function renderBowWeapon(compositor: DualBufferCompositor, options: BowWeaponRenderOptions): void {
  const ox = options.offsetX ?? 0; const oy = options.offsetY ?? 0;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x + Math.cos(localAng) * -3 * options.facing + sway;
    const hy = holster.y + Math.sin(localAng) * -3 + 4 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    rasterizeHolsteredWarbow(localAng, BACK_HOLSTER_SCALE);
    flushWeaponBuffer(
      compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS,
      options.hitFlashHex ?? null, options.ghostTintHex ?? null, options.ghostAlpha ?? 0.5,
      null, opacity, options.glowMixHex ?? null, options.glowMixAmount ?? 0,
    );
    return;
  }

  const bow = options.bowState ?? buildFallbackBowVisual(options.sockets, options.facing, options.angleRad ?? 0, options.isCritOverdrive === true);
  const flashAbgr = options.hitFlashHex
    ? hexToAbgr(options.hitFlashHex)
    : options.ghostTintHex
      ? hexToAbgr(options.ghostTintHex)
      : (options.glowMixAmount ?? 0) > 0.35 && options.glowMixHex ? hexToAbgr(options.glowMixHex) : null;
  const drawAlpha = options.ghostTintHex ? (options.ghostAlpha ?? 0.5) * opacity : opacity;

  drawBowString(compositor, bow, oxPx, oyPx, drawAlpha, flashAbgr);
  drawWarbowStave(compositor, bow, oxPx, oyPx, drawAlpha, flashAbgr, options.ghostTintHex ? 0 : (options.heresySteelAlpha ?? 0));
  if (!options.ghostTintHex) drawNockedArrow(compositor, bow, ox, oy, oxPx, oyPx, drawAlpha, DEFAULT_HERO_VFX_PROFILE, options.heresyTier ?? 'none', options.heresySteelAlpha ?? 0);
}

export function renderBowArrow(
  compositor: DualBufferCompositor, arrow: BowArrowVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const tipPxX = toPx(arrow.x) + toPx(ox); const tipPxY = toPx(arrow.y) + toPx(oy);
  const len = arrow.isHeavyCrit ? 17 * BOW_CRIT_ARROW_SCALE : 15;
  const lenPx = len * RENDER_SCALE;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, arrow.isCritOverdrive ? 'hero_overdrive' : 'base');

  for (let i = 0; i < arrow.blur.echoCount; i += 1) {
    const echo = arrow.blur.echoes[i];
    if (!echo || echo.alpha <= 0.04) continue;
    const ex = tipPxX + echo.offsetX * RENDER_SCALE; const ey = tipPxY + echo.offsetY * RENDER_SCALE;
    const tailX = ex - Math.cos(arrow.angleRad) * (lenPx * 0.72);
    const tailY = ey - Math.sin(arrow.angleRad) * (lenPx * 0.72);
    const col = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(arrow.isHeavyCrit ? pal.rimHex : arrow.isCritOverdrive ? pal.midHex : BOW_BASE_PALETTE.steelHex);
    compositor.drawLineAlpha(tailX, tailY, ex, ey, col, echo.alpha * 0.75);
  }

  // Trailing HERO_OVERDRIVE wind-tunnel rings on 1.2x Crit Hit 3 arrow
  if (arrow.isHeavyCrit) {
    const cosA = Math.cos(arrow.angleRad); const sinA = Math.sin(arrow.angleRad);
    const perpX = -sinA; const perpY = cosA;
    const ringCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
    const hotCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr('#ffffff');
    for (let r = 0; r < 2; r += 1) {
      const back = (7 + r * 8) * RENDER_SCALE; const rad = (4.2 + r * 2.2) * RENDER_SCALE;
      const cx = tipPxX - cosA * back; const cy = tipPxY - sinA * back;
      const a = 0.78 - r * 0.25;
      compositor.drawLineAlpha(cx - perpX * rad, cy - perpY * rad, cx + perpX * rad, cy + perpY * rad, r === 0 ? hotCol : ringCol, a);
      compositor.blendPixel(snapPx(cx - perpX * (rad + 1)), snapPx(cy - perpY * (rad + 1)), CRIT_OUTLINE, a * 0.9);
      compositor.blendPixel(snapPx(cx + perpX * (rad + 1)), snapPx(cy + perpY * (rad + 1)), CRIT_OUTLINE, a * 0.9);
    }
  }
  paintArrowCore(compositor, tipPxX, tipPxY, arrow.angleRad, len, arrow.isHeavyCrit, arrow.isCritOverdrive, 1.0, profile, null, heresyTier);
  if (hOn) {
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: arrow.x, originY: arrow.y, targetX: arrow.x - Math.cos(arrow.angleRad) * 14, targetY: arrow.y - Math.sin(arrow.angleRad) * 14, tier: heresyTier, seed: 0xb00a, simTimeMs: arrow.progress * 260, lifeProgress: 0.06 + arrow.progress * 0.72, forkCount: 2, offsetX: ox, offsetY: oy });
  }
}

export function renderBowPinnedArrow(
  compositor: DualBufferCompositor, pin: BowPinnedArrowVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const tipPxX = toPx(pin.x) + toPx(ox); const tipPxY = toPx(pin.y) + toPx(oy);
  const ang = pin.baseAngleRad + pin.angleOffsetRad;
  const len = pin.isHeavyCrit ? 18 * BOW_CRIT_ARROW_SCALE : 15;
  const lenPx = len * RENDER_SCALE;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, 'hero_overdrive');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
  const tailX = tipPxX - Math.cos(ang) * lenPx; const tailY = tipPxY - Math.sin(ang) * lenPx;
  const pivotX = tipPxX - Math.cos(ang) * 4; const pivotY = tipPxY - Math.sin(ang) * 4;

  // Stepped 1px pixel motion-blur twang fan around the vibrating fletching tail
  const envRad = Math.max(0.03, pin.envelopeRad);
  const echoLevels: readonly (readonly [number, number])[] = [[0.82, 0.52], [0.44, 0.72]];
  for (let e = 0; e < echoLevels.length; e += 1) {
    const lvl = echoLevels[e]!;
    const aScale = lvl[0]; const alpha = lvl[1] * (0.45 + 0.55 * pin.motionBlurIntensity);
    for (const sign of [-1, 1] as const) {
      const ea = pin.baseAngleRad + sign * envRad * aScale;
      const ex = tipPxX - Math.cos(ea) * lenPx;
      const ey = tipPxY - Math.sin(ea) * lenPx;
      const perpX = -Math.sin(ea); const perpY = Math.cos(ea);
      compositor.drawLineAlpha(pivotX, pivotY, ex + perpX, ey + perpY, CRIT_OUTLINE, alpha * 0.86);
      compositor.drawLineAlpha(pivotX, pivotY, ex - perpX, ey - perpY, INK_ABGR, alpha * 0.6);
      compositor.drawLineAlpha(pivotX, pivotY, ex, ey, e === 0 ? rimCol : STEEL_HOT, alpha);
      compositor.blendPixel(snapPx(ex + perpX * 2), snapPx(ey + perpY * 2), rimCol, alpha * 0.9);
      compositor.blendPixel(snapPx(ex - perpX * 2), snapPx(ey - perpY * 2), rimCol, alpha * 0.9);
      compositor.blendPixel(snapPx(ex + perpX * 3), snapPx(ey + perpY * 3), CRIT_OUTLINE, alpha * 0.85);
      compositor.blendPixel(snapPx(ex - perpX * 3), snapPx(ey - perpY * 3), CRIT_OUTLINE, alpha * 0.85);
    }
  }
  for (let i = 0; i < pin.blur.echoCount; i += 1) {
    const echo = pin.blur.echoes[i];
    if (!echo || echo.alpha <= 0.04) continue;
    const exOff = echo.offsetX * RENDER_SCALE; const eyOff = echo.offsetY * RENDER_SCALE;
    compositor.drawLineAlpha(pivotX, pivotY, tailX + exOff, tailY + eyOff, rimCol, echo.alpha * 0.78);
    compositor.drawLineAlpha(pivotX, pivotY, tailX - exOff, tailY - eyOff, CRIT_OUTLINE, echo.alpha * 0.72);
  }

  // Crisp #08070d entry socket notch on chest so the embedded shaft never washes out over white hit-flash
  compositor.fillRectAlpha(tipPxX - 2, tipPxY - 2, 5, 5, INK_ABGR, 0.92);
  paintArrowCore(compositor, tipPxX, tipPxY, ang, len, pin.isHeavyCrit, true, 1.0, profile, null, heresyTier);
  if (!hOn) compositor.drawQuantizedGlow(tipPxX, tipPxY, toSize(9), pal.glowHex, 0.42 * (1 - pin.progress * 0.45), 2);
}

export function renderBowBattleLayer(
  compositor: DualBufferCompositor, bow: BowSceneSnapshot | null | undefined, ox = 0, oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, skipPinned = false, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!bow) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const floorClipY = INTERNAL_FLOOR_Y + oyPx;
  for (let i = 0; i < bow.groundArrows.length; i += 1) {
    const ga = bow.groundArrows[i];
    if (ga && ga.alpha > 0.04) {
      const len = ga.isHeavyCrit ? 17 * BOW_CRIT_ARROW_SCALE : 14;
      paintArrowCore(
        compositor, toPx(ga.x) + oxPx, toPx(ga.y + 2) + oyPx, ga.angleRad + ga.quiverRad, len,
        ga.isHeavyCrit === true, ga.isCritOverdrive === true, ga.alpha, profile, floorClipY, heresyTier,
      );
    }
  }
  for (let i = 0; i < bow.ricochetArrows.length; i += 1) {
    const ra = bow.ricochetArrows[i];
    if (ra && ra.alpha > 0.04) paintArrowCore(compositor, toPx(ra.x) + oxPx, toPx(ra.y) + oyPx, ra.angleRad, ra.isHeavyCrit ? 16 * BOW_CRIT_ARROW_SCALE : 14, ra.isHeavyCrit, ra.isCritOverdrive, ra.alpha, profile, floorClipY, heresyTier);
  }
  for (let i = 0; i < bow.arrows.length; i += 1) {
    const arrow = bow.arrows[i];
    if (arrow) renderBowArrow(compositor, arrow, ox, oy, profile, heresyTier);
  }
  if (!skipPinned && bow.pinnedArrow) renderBowPinnedArrow(compositor, bow.pinnedArrow, ox, oy, profile, heresyTier);
}

export function sampleBowFlourishPluckWave(elapsedMs: number): { readonly active: boolean; readonly waveOffsetPx: number; readonly envelopePx: number } {
  const s = sampleBowStringRelease(elapsedMs - BOW_FLOURISH_PLUCK_MS, 0.88, false);
  return { active: s.active, waveOffsetPx: s.standingWaveOffsetPx, envelopePx: s.envelopePx };
}

export function sampleBowFlourishPluckSparks(input: BowFlourishFxInput): readonly BowPluckSparkSample[] {
  const relMs = input.elapsedMs - BOW_FLOURISH_PLUCK_MS;
  if (relMs < 0 || relMs > 280) return [];
  const u = clamp01(relMs / 280); const fade = clamp01(1 - u);
  if (fade <= 0.04) return [];

  const result: BowPluckSparkSample[] = [];
  const easeOut = (t: number): number => 1 - (1 - t) * (1 - t) * (1 - t);
  const posU = easeOut(u);
  const prevU = easeOut(Math.max(0, u - 0.14));
  for (let i = 0; i < BOW_FLOURISH_SPARK_COUNT; i += 1) {
    const ang = -Math.PI * 0.78 + (i / (BOW_FLOURISH_SPARK_COUNT - 1)) * Math.PI * 1.56;
    const spd = 14 + (i % 3) * 5.2;
    const dx = Math.cos(ang) * spd * input.facing; const dy = Math.sin(ang) * spd;
    result.push({
      x: input.stringMidX + dx * posU, y: input.stringMidY + dy * posU + 5 * u * u,
      prevX: input.stringMidX + dx * prevU, prevY: input.stringMidY + dy * prevU + 5 * Math.max(0, u - 0.14) * Math.max(0, u - 0.14),
      colorHex: i % 2 === 0 ? '#ffffff' : '#f2c14e', glowHex: '#f2c14e', alpha: fade,
    });
  }
  return result;
}

export function renderBowFlourishFx(compositor: DualBufferCompositor, input: BowFlourishFxInput, ox = 0, oy = 0): void {
  const sparks = sampleBowFlourishPluckSparks(input);
  if (sparks.length === 0) return;

  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const relMs = input.elapsedMs - BOW_FLOURISH_PLUCK_MS;
  const u = clamp01(relMs / 280);
  const env = u < 0.12 ? 0.72 + 0.28 * (u / 0.12) : Math.pow(1 - (u - 0.12) / 0.88, 1.3);
  for (let i = 0; i < sparks.length; i += 1) {
    const sp = sparks[i];
    if (!sp) continue;
    const sx = toPx(sp.x) + oxPx; const sy = toPx(sp.y) + oyPx;
    compositor.blendPixel(sx, sy + 1, INK_ABGR, sp.alpha * 0.9);
    if (i % 2 === 0) compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, hexToAbgr(sp.colorHex), sp.alpha);
    else compositor.blendPixel(sx, sy, hexToAbgr(sp.colorHex), sp.alpha);
  }
  const cx = toPx(input.stringMidX) + oxPx; const cy = toPx(input.stringMidY) + oyPx;
  const ray = toSize(7.6 * env, 2);
  const diag = toSize(4.4 * env, 1);
  compositor.drawLineAlpha(cx - ray - 1, cy + 1, cx + ray + 1, cy + 1, INK_ABGR, env * 0.92);
  compositor.drawLineAlpha(cx + 1, cy - ray - 1, cx + 1, cy + ray + 1, INK_ABGR, env * 0.92);
  compositor.drawLineAlpha(cx - diag, cy - diag, cx + diag, cy + diag, BRASS_LIT, env * 0.92);
  compositor.drawLineAlpha(cx - diag, cy + diag, cx + diag, cy - diag, BRASS_LIT, env * 0.92);
  compositor.drawLineAlpha(cx - ray, cy, cx + ray, cy, STEEL_HOT, env);
  compositor.drawLineAlpha(cx, cy - ray, cx, cy + ray, STEEL_HOT, env);
  compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, STEEL_HOT, env);
  compositor.drawQuantizedGlow(cx, cy, toSize(11), '#f2c14e', 0.62 * env, 2);
}
