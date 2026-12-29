import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import { type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, OBSIDIAN_CRIMSON_PALETTE, drawObsidianHotTipGlow, drawObsidianRimGlowRing, drawObsidianRimGlowSegment, isHeresyActive, renderHeresyArcCrackle, renderHeresyFinisherGlint, resolveHeresyRimAbgr, resolveHeresyRimHex } from './heresy_vfx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE, type WeaponGripRailBounds,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const WAND_MUZZLE_LENGTH_PX = 16.5;
export const WAND_GRIP_RAIL_BOUNDS: WeaponGripRailBounds = {
  gripMinX: -3.5, gripMaxX: 0, guardMinX: 0.5, bladeMinX: 2.8,
};
export const WAND_BASE_PALETTE = {
  hotCoreHex: '#ffedd5', coreHex: '#f97316', midHex: '#fb923c',
  sootHex: '#7c2d12', glowHex: '#f97316', inkHex: INK_CONTOUR_HEX,
} as const;
export const WAND_FLOURISH_WHIP_START_MS = 320;
export const WAND_FLOURISH_WHIP_END_MS = 900;
export const WAND_FLOURISH_SMOKE_START_MS = 960;
export const WAND_FLOURISH_SMOKE_END_MS = 1640;
export const WAND_FLOURISH_EMBER_COUNT = 12;
export const WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX = 5.4;

const WAND_WOOD_DARK = hexToAbgr('#2b1e1b');
const WAND_WOOD_MID = hexToAbgr('#4a332b');
const WAND_WOOD_LIT = hexToAbgr('#735243');
const WAND_BRASS_DARK = hexToAbgr('#7a592d');
const WAND_BRASS_MID = hexToAbgr('#c49449');
const WAND_BRASS_LIT = hexToAbgr('#f2c872');
const WAND_EMBER_DARK = hexToAbgr('#9a3412');
const WAND_EMBER_CORE = hexToAbgr('#f97316');
const WAND_EMBER_HOT = hexToAbgr('#ffedd5');
const WAND_TIP_DIM = hexToAbgr('#5b4d57');

export type RangedProjectileVisualKind = 'wand_bolt' | 'wand_spark' | 'wand_whiff_spark';
export interface RangedProjectileVisual {
  readonly kind: RangedProjectileVisualKind;
  readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly angleRad: number; readonly progress: number;
  readonly motionBlurStreakPx: number; readonly isCritOverdrive: boolean;
}
export interface RangedVortexVisual {
  readonly x: number; readonly y: number; readonly progress: number;
  readonly angleRad: number; readonly isCritOverdrive: boolean;
}
export interface RangedBeamBoltVisual {
  readonly startX: number; readonly startY: number; readonly targetX: number; readonly targetY: number;
  readonly exitX: number; readonly exitY: number; readonly progress: number;
  readonly isCritOverdrive: boolean; readonly isDodged?: boolean | undefined;
}
export interface RangedTargetRingVisual {
  readonly x: number; readonly y: number; readonly progress: number; readonly isCritOverdrive: boolean;
}
export interface RangedTipSmokeVisual {
  readonly x: number; readonly y: number; readonly progress: number;
}
export interface WandBacklashBlastVisual {
  readonly phase: 'swell' | 'detonate'; readonly x: number; readonly y: number; readonly progress: number;
}
export interface WandWeaponRenderOptions {
  readonly sockets: SkeletonSockets; readonly facing: FacingDirection;
  readonly biomeRimHex: string; readonly slot: 'equipped' | 'back_holster'; readonly angleRad: number;
  readonly customOriginX?: number | undefined; readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
  readonly ghostTintHex?: string | null | undefined; readonly ghostAlpha?: number | undefined;
  readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined;
  readonly tipEmberIntensity?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined;
}
export interface WandFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number;
  readonly muzzleX: number; readonly muzzleY: number; readonly facing: FacingDirection;
}
export interface WandEmberSparkSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}
export interface WandSmokeCurlSample {
  readonly x: number; readonly y: number; readonly colorHex: string; readonly alpha: number;
}
export interface WandBeamSampleGeometry {
  readonly visible: boolean; readonly extendU: number; readonly widthFactor: number; readonly alpha: number;
  readonly outerHalfPx: number; readonly coreHalfPx: number; readonly flareActive: boolean;
  readonly flareHalfHeightPx: number; readonly flareDepthPx: number;
  readonly tipLogicalX: number; readonly tipLogicalY: number; readonly taperRunPx: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function getWandMuzzleWorld(
  originX: number, originY: number, angleRad: number, facing: FacingDirection,
): { readonly x: number; readonly y: number } {
  return {
    x: originX + Math.cos(angleRad) * WAND_MUZZLE_LENGTH_PX * facing,
    y: originY + Math.sin(angleRad) * WAND_MUZZLE_LENGTH_PX,
  };
}

export function rasterizeWandState(
  angleRad: number, scale = 1, tipEmberIntensity = 1, isCritOverdrive = false, heresyTier: HeresyVisualTier = 'none',
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const ember = clamp01(tipEmberIntensity);
  // Law 1 grip rail: handle strictly <= 0 inside hand_main; ferrule collar & carved shaft forward
  plotWeaponRotRect(c, s, -3.5, -2.5, -1.05, 1.05, WAND_BRASS_DARK, scale);
  plotWeaponRotRect(c, s, -3.2, -2.7, -0.7, 0.7, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, -2.6, 0.0, -0.85, 0.85, WAND_WOOD_DARK, scale, false);
  plotWeaponRotRect(c, s, -2.2, -0.2, -0.85, -0.1, WAND_WOOD_MID, scale, false);
  plotWeaponRotRect(c, s, 0.5, 2.8, -1.35, 1.35, WAND_BRASS_DARK, scale);
  plotWeaponRotRect(c, s, 0.9, 2.4, -1.1, 0.35, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, 1.1, 2.1, -1.2, -0.45, WAND_BRASS_LIT, scale);
  plotWeaponRotRect(c, s, 2.8, 9.5, -0.92, 0.92, WAND_WOOD_DARK, scale);
  plotWeaponRotRect(c, s, 2.8, 9.5, -0.92, -0.05, WAND_WOOD_MID, scale);
  plotWeaponRotRect(c, s, 3.6, 8.6, -0.9, -0.38, WAND_WOOD_LIT, scale);
  plotWeaponRotRect(c, s, 7.6, 8.5, -1.05, 1.05, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, 9.5, 14.2, -0.72, 0.72, WAND_WOOD_DARK, scale);
  plotWeaponRotRect(c, s, 9.5, 14.2, -0.72, -0.08, WAND_WOOD_MID, scale);
  plotWeaponRotRect(c, s, 13.4, 14.3, -1.0, 1.0, WAND_BRASS_LIT, scale);
  const hOn = isHeresyActive(heresyTier);
  const tipOuter = ember < 0.25 ? WAND_TIP_DIM : hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : isCritOverdrive ? hexToAbgr('#48d6ff') : WAND_EMBER_DARK;
  const tipMid = ember < 0.25 ? WAND_WOOD_LIT : hOn ? resolveHeresyRimAbgr(heresyTier) : isCritOverdrive ? hexToAbgr('#f8fafc') : WAND_EMBER_CORE;
  const tipCore = ember < 0.25 ? WAND_TIP_DIM : hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : isCritOverdrive ? hexToAbgr('#ffffff') : WAND_EMBER_HOT;
  plotWeaponRotRect(c, s, 14.2, 16.8, -1.0, 1.0, tipOuter, scale);
  plotWeaponRotRect(c, s, 14.7, 16.5, -0.7, 0.7, tipMid, scale);
  plotWeaponRotRect(c, s, 15.4, 16.4, -0.35, 0.35, tipCore, scale);
}

export function renderWandWeapon(compositor: DualBufferCompositor, options: WandWeaponRenderOptions): void {
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;
  const oxPx = toPx(options.offsetX ?? 0);
  const oyPx = toPx(options.offsetY ?? 0);
  const hitFlash = options.hitFlashHex ?? null;
  const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;
  const glowMixHex = options.glowMixHex ?? null;
  const glowMixAmount = options.glowMixAmount ?? 0;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x + Math.cos(localAng) * -3 * options.facing + sway;
    const hy = holster.y + Math.sin(localAng) * -3 + 4 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    rasterizeWandState(localAng, BACK_HOLSTER_SCALE, 0.35, false);
    flushWeaponBuffer(
      compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS,
      hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
    );
    return;
  }

  const hand = options.sockets.hand_main;
  const originX = options.customOriginX !== undefined ? options.customOriginX : hand.x;
  const originY = options.customOriginY !== undefined ? options.customOriginY : hand.y;
  const ember = options.tipEmberIntensity ?? 1;
  const overdrive = options.isCritOverdrive === true;
  const hTier: HeresyVisualTier = options.heresyTier ?? 'none';
  resetWeaponBuffer();
  rasterizeWandState(options.angleRad, 1.0, ember, overdrive, hTier);
  flushWeaponBuffer(
    compositor, toPx(originX) + oxPx, toPx(originY) + oyPx, options.facing, options.biomeRimHex, 1.0,
    hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
  );
  if (!ghostTint && opacity > 0.45 && ember > 0.2) {
    const muzzle = getWandMuzzleWorld(originX, originY, options.angleRad, options.facing);
    if (isHeresyActive(hTier)) {
      drawObsidianRimGlowRing(compositor, toPx(muzzle.x) + oxPx, toPx(muzzle.y) + oyPx, 1.5, toSize(overdrive ? 9 : 7), hTier, (overdrive ? 0.54 : 0.4) * ember * opacity);
    } else {
      const glowHex = overdrive ? DEFAULT_HERO_VFX_PROFILE.critGlow : WAND_BASE_PALETTE.glowHex;
      compositor.drawQuantizedGlow(
        toPx(muzzle.x) + oxPx, toPx(muzzle.y) + oyPx,
        toSize(overdrive ? 9 : 6), glowHex, (overdrive ? 0.48 : 0.32) * ember * opacity, 2,
      );
    }
  }
}

export function renderRangedProjectile(
  compositor: DualBufferCompositor, proj: RangedProjectileVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const sx = toPx(proj.x) + toPx(ox);
  const sy = toPx(proj.y) + toPx(oy);
  const cosA = Math.cos(proj.angleRad);
  const sinA = Math.sin(proj.angleRad);
  const perpX = -sinA;
  const perpY = cosA;
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  if (proj.kind === 'wand_whiff_spark') {
    const fade = clamp01(1 - proj.progress * 0.72);
    compositor.fillRectAlpha(sx - 2, sy - 2, 4, 4, ink, fade * 0.88);
    compositor.fillRectAlpha(sx - 1, sy - 1, 2, 2, hexToAbgr(WAND_BASE_PALETTE.midHex), fade);
    compositor.ditherPixel(sx - snapPx(cosA * 4), sy - snapPx(sinA * 4), hexToAbgr('#736c82'), fade);
    compositor.drawQuantizedGlow(sx, sy, toSize(5), WAND_BASE_PALETTE.glowHex, 0.22 * fade, 2);
    return;
  }

  const overdrive = proj.isCritOverdrive;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, overdrive ? 'hero_overdrive' : 'base');
  const outerFlameCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : hexToAbgr(overdrive ? '#0284c7' : '#c2410c');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(overdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const innerHeatCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidDeep : hexToAbgr(overdrive ? '#bae6fd' : '#fde047');
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr(overdrive ? '#ffffff' : '#fffbeb');
  const sootTailCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr(overdrive ? '#0369a1' : WAND_BASE_PALETTE.sootHex);
  const glowHex = hOn ? resolveHeresyRimHex(heresyTier) : overdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;
  const isHeavyBolt = proj.kind === 'wand_bolt';
  const headRx = isHeavyBolt ? 5.2 : 4.4;
  const headRy = isHeavyBolt ? 4.6 : 3.9;
  const wakeSteps = isHeavyBolt ? 5 : 4;
  const wakeSpacing = isHeavyBolt ? 4.2 : 3.8;
  const phase = proj.progress * 28;

  for (let i = wakeSteps; i >= 1; i -= 1) {
    const frac = i / (wakeSteps + 1);
    const sway = Math.sin(phase + i * 1.45) * (1.2 + frac * 1.6);
    const r = Math.max(1.4, (headRy - 0.5) * (1 - frac * 0.72));
    compositor.fillEllipse(sx - cosA * (i * wakeSpacing) + perpX * sway, sy - sinA * (i * wakeSpacing) + perpY * sway, r + 1.0, r + 0.8, ink);
  }
  compositor.fillEllipse(sx, sy, headRx, headRy, ink);
  compositor.fillEllipse(sx + cosA * 2.2, sy + sinA * 2.2, headRx * 0.68, headRy * 0.66, ink);

  for (let i = wakeSteps; i >= 1; i -= 1) {
    const frac = i / (wakeSteps + 1);
    const sway = Math.sin(phase + i * 1.45) * (1.2 + frac * 1.6);
    const r = Math.max(1.0, (headRy - 1.3) * (1 - frac * 0.74));
    compositor.fillEllipse(
      sx - cosA * (i * wakeSpacing) + perpX * sway, sy - sinA * (i * wakeSpacing) + perpY * sway,
      r + 0.3, r, i >= wakeSteps - 1 ? sootTailCol : outerFlameCol,
    );
    if (i <= 3) {
      const side = i % 2 === 0 ? 1 : -1;
      const lx = sx - cosA * (i * wakeSpacing + 1.5) + perpX * (side * headRy * 0.78);
      const ly = sy - sinA * (i * wakeSpacing + 1.5) + perpY * (side * headRy * 0.78);
      compositor.putPixel(lx, ly + 1, ink);
      compositor.fillRect(lx - 1, ly - 1, 2, 2, outerFlameCol);
    }
  }
  compositor.fillEllipse(sx - cosA * 0.3, sy - sinA * 0.3, headRx - 1.0, headRy - 1.0, outerFlameCol);

  for (let i = Math.min(3, wakeSteps); i >= 1; i -= 1) {
    const frac = i / 4;
    const sway = Math.sin(phase + i * 1.45) * (0.9 + frac * 1.1);
    const r = Math.max(1.0, (headRy - 2.0) * (1 - frac * 0.65));
    compositor.fillEllipse(sx - cosA * (i * wakeSpacing * 0.85) + perpX * sway, sy - sinA * (i * wakeSpacing * 0.85) + perpY * sway, r, r, rimCol);
  }
  compositor.fillEllipse(sx + cosA * 0.5, sy + sinA * 0.5, headRx - 1.8, headRy - 1.7, rimCol);
  compositor.fillEllipse(sx + cosA * 1.1, sy + sinA * 1.1, headRx - 2.9, headRy - 2.6, innerHeatCol);
  compositor.fillRect(snapPx(sx + cosA * 1.5) - 1, snapPx(sy + sinA * 1.5) - 1, 3, 3, coreCol);

  const emberCount = isHeavyBolt ? 4 : 3;
  for (let e = 0; e < emberCount; e += 1) {
    const side = e % 2 === 0 ? 1 : -1;
    const dist = (7 + e * 4.5) * RENDER_SCALE * 0.78;
    const lat = side * (headRy * 0.82 + (e % 2) * 1.6 + Math.sin(phase + e * 2.1) * 0.9);
    const ex = sx - cosA * dist + perpX * lat;
    const ey = sy - sinA * dist + perpY * lat;
    compositor.putPixel(ex, ey + 1, ink);
    compositor.putPixel(ex, ey, e === 0 ? innerHeatCol : rimCol);
  }
  if (hOn) {
    const tipX = snapPx(sx + cosA * (headRx + 0.5)); const tipY = snapPx(sy + sinA * (headRy + 0.5));
    compositor.putPixel(tipX, tipY, OBSIDIAN_CRIMSON_ABGR.hotTip);
    drawObsidianHotTipGlow(compositor, tipX, tipY, 0.68, 1);
    drawObsidianRimGlowRing(compositor, sx, sy, Math.max(2, headRy - 1.5), toSize(isHeavyBolt ? 12 : 10), heresyTier, isHeavyBolt ? 0.48 : 0.54);
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: proj.x, originY: proj.y, targetX: proj.x - cosA * 12, targetY: proj.y - sinA * 12, tier: heresyTier, seed: 0x0a11, simTimeMs: proj.progress * 300, lifeProgress: 0.06 + proj.progress * 0.72, forkCount: 2, offsetX: ox, offsetY: oy });
  } else {
    compositor.drawQuantizedGlow(sx, sy, toSize(isHeavyBolt ? 13 : 11), glowHex, isHeavyBolt ? 0.46 : 0.54, 3);
    compositor.drawQuantizedGlow(sx - cosA * 8, sy - sinA * 8, toSize(isHeavyBolt ? 7 : 6), glowHex, 0.24, 2);
  }
}

export function renderRangedVortex(
  compositor: DualBufferCompositor, vortex: RangedVortexVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const p = clamp01(vortex.progress);
  const cx = toPx(vortex.x) + toPx(ox);
  const cy = toPx(vortex.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, vortex.isCritOverdrive ? 'hero_overdrive' : 'base');
  const ink = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr(INK_CONTOUR_HEX);
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(vortex.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const midCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr(vortex.isCritOverdrive ? pal.midHex : WAND_BASE_PALETTE.midHex);
  const glowHex = hOn ? resolveHeresyRimHex(heresyTier) : vortex.isCritOverdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;
  const outerR = Math.max(4, (13.5 - p * 8.5) * RENDER_SCALE);
  const spin = p * Math.PI * 5.2;

  for (let arm = 0; arm < 3; arm += 1) {
    const baseAng = spin + (arm * Math.PI * 2) / 3;
    for (let step = 0; step < 7; step += 1) {
      const frac = step / 6;
      const r = outerR * (1 - frac * 0.72);
      const a = baseAng + frac * 1.45;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      compositor.putPixel(px, py + 1, ink);
      compositor.putPixel(px, py, step >= 5 ? midCol : rimCol);
    }
  }
  const coreR = p > 0.65 ? 3 : 2;
  compositor.fillRect(cx - coreR - 1, cy - coreR - 1, (coreR + 1) * 2 + 1, (coreR + 1) * 2 + 1, ink);
  compositor.fillRect(cx - coreR, cy - coreR, coreR * 2 + 1, coreR * 2 + 1, rimCol);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr('#ffffff'));
  if (hOn) {
    drawObsidianRimGlowRing(compositor, cx, cy, 2, toSize(8 + p * 8), heresyTier, 0.4 + p * 0.25);
    if (p >= 0.42) renderHeresyFinisherGlint(compositor, vortex.x, vortex.y, clamp01((p - 0.42) / 0.58), heresyTier, ox, oy, p * 400);
    return;
  }
  compositor.drawQuantizedGlow(cx, cy, toSize(8 + p * 8), glowHex, 0.36 + p * 0.34, 3);
  if (p >= 0.42) renderControlledFinisherGlint(compositor, vortex.x, vortex.y, clamp01((p - 0.42) / 0.58), ox, oy, pal.glintHex);
}

// Monotonic corridor length & symmetrical width-collapse envelope down to 1px core spark
export function sampleWandBeamGeometry(beam: RangedBeamBoltVisual): WandBeamSampleGeometry {
  const p = clamp01(beam.progress);
  const extendU = clamp01(p / 0.12);
  let widthFactor: number;
  let alpha: number;
  if (p < 0.12) { widthFactor = 0.65 + 0.35 * extendU; alpha = 1; }
  else if (p <= 0.44) { widthFactor = 1; alpha = 1; }
  else {
    const decayU = clamp01((p - 0.44) / 0.56);
    widthFactor = Math.max(0, 1 - Math.pow(decayU, 1.25));
    alpha = decayU < 0.76 ? 1 : clamp01(1 - (decayU - 0.76) / 0.24);
  }
  const visible = alpha > 0.04 && p < 0.999;
  const peakOuterHalfPx = toSize(WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX);
  const outerHalfPx = !visible ? 0 : widthFactor <= 0.08 ? 0 : snapPx(peakOuterHalfPx * widthFactor);
  const coreHalfPx = outerHalfPx >= 6 ? 2 : outerHalfPx >= 3 ? 1 : 0;
  const flareActive = visible && widthFactor > 0.08;
  const flareHalfHeightPx = flareActive ? Math.max(4, snapPx((outerHalfPx + 8) * (0.62 + 0.38 * widthFactor))) : 0;
  const flareDepthPx = flareActive ? Math.max(4, snapPx(12.5 * widthFactor)) : 0;
  return {
    visible, extendU, widthFactor, alpha, outerHalfPx, coreHalfPx,
    flareActive, flareHalfHeightPx, flareDepthPx,
    tipLogicalX: beam.startX + (beam.exitX - beam.startX) * extendU,
    tipLogicalY: beam.startY + (beam.exitY - beam.startY) * extendU,
    taperRunPx: outerHalfPx * 2.4,
  };
}

export function renderRangedBeamBolt(
  compositor: DualBufferCompositor, beam: RangedBeamBoltVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const geom = sampleWandBeamGeometry(beam);
  if (!geom.visible) return;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, beam.isCritOverdrive ? 'hero_overdrive' : 'base');
  const ink = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr(INK_CONTOUR_HEX);
  const sheathCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : hexToAbgr(beam.isCritOverdrive ? '#0284c7' : '#c2410c');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(beam.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const midCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr(beam.isCritOverdrive ? '#e0f2fe' : WAND_BASE_PALETTE.midHex);
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr('#ffffff');
  const glowHex = hOn ? OBSIDIAN_CRIMSON_PALETTE.rimElectricHex : beam.isCritOverdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;

  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const x0 = toPx(beam.startX) + oxPx;
  const y0 = toPx(beam.startY) + oyPx;
  const x1 = toPx(geom.tipLogicalX) + oxPx;
  const y1 = toPx(geom.tipLogicalY) + oyPx;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const { outerHalfPx, coreHalfPx, alpha, widthFactor } = geom;

  if (outerHalfPx > 0) {
    const inkOff = outerHalfPx + 1;
    const inkTaper = Math.min(len * 0.45, inkOff * 2.2);
    compositor.drawLineAlpha(x0 + nx * inkOff, y0 + ny * inkOff, x1 - ux * inkTaper + nx * inkOff, y1 - uy * inkTaper + ny * inkOff, ink, alpha);
    compositor.drawLineAlpha(x0 - nx * inkOff, y0 - ny * inkOff, x1 - ux * inkTaper - nx * inkOff, y1 - uy * inkTaper - ny * inkOff, ink, alpha);
  }
  for (let w = -outerHalfPx; w <= outerHalfPx; w += 1) {
    const aw = Math.abs(w);
    const col = aw <= coreHalfPx ? coreCol : aw <= coreHalfPx + 1 && outerHalfPx >= 4 ? midCol : aw < outerHalfPx || outerHalfPx <= 2 ? rimCol : sheathCol;
    const taper = Math.min(len * 0.42, aw * 2.4);
    compositor.drawLineAlpha(x0 + nx * w, y0 + ny * w, x1 - ux * taper + nx * w, y1 - uy * taper + ny * w, col, alpha);
  }

  const glowR = Math.max(3, toSize(13 * Math.max(0.25, widthFactor)));
  if (hOn) {
    drawObsidianRimGlowSegment(compositor, x0, y0, x1, y1, coreHalfPx + 1, outerHalfPx + toSize(4), heresyTier, 0.52 * alpha * Math.max(0.3, widthFactor));
    const rimOff = (outerHalfPx + 2.5) / RENDER_SCALE;
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: beam.startX + nx * rimOff, originY: beam.startY + ny * rimOff, targetX: geom.tipLogicalX + nx * rimOff, targetY: geom.tipLogicalY + ny * rimOff, tier: heresyTier, seed: 0xbea3, simTimeMs: beam.progress * 320, lifeProgress: 0.1 + beam.progress * 0.9, forkCount: 1, alpha, offsetX: ox, offsetY: oy });
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: beam.startX - nx * rimOff, originY: beam.startY - ny * rimOff, targetX: geom.tipLogicalX - nx * rimOff, targetY: geom.tipLogicalY - ny * rimOff, tier: heresyTier, seed: 0xbea9, simTimeMs: beam.progress * 320, lifeProgress: 0.1 + beam.progress * 0.9, forkCount: heresyTier === 'arch_heresy' ? 2 : 1, alpha, offsetX: ox, offsetY: oy });
  }
  for (let i = 0; i <= 7; i += 1) {
    const gx = x0 + (dx * i) / 7;
    const gy = y0 + (dy * i) / 7;
    if (!hOn) compositor.drawQuantizedGlow(gx, gy, glowR, glowHex, 0.38 * alpha * Math.max(0.3, widthFactor), 2);
    if (i > 0 && i < 7 && outerHalfPx >= 3) {
      const side = (i + (beam.progress > 0.28 ? 1 : 0)) % 2 === 0 ? 1 : -1;
      const tooth = outerHalfPx + 2.5;
      compositor.drawLineAlpha(
        gx - ux * 3 + nx * (side * outerHalfPx), gy - uy * 3 + ny * (side * outerHalfPx),
        gx + ux * 4 + nx * (side * tooth), gy + uy * 4 + ny * (side * tooth), rimCol, alpha * 0.9,
      );
    }
  }

  if (geom.flareActive) {
    const cupH = geom.flareHalfHeightPx;
    const cupD = geom.flareDepthPx;
    const centerBack = -3.5 * widthFactor;
    for (let s = -cupH; s <= cupH; s += 1) {
      const u = s / Math.max(1, cupH);
      const along = centerBack + cupD * u * u;
      const px = x0 + ux * along + nx * s;
      const py = y0 + uy * along + ny * s;
      compositor.blendPixel(px - ux * 2.4, py - uy * 2.4, ink, alpha);
      compositor.blendPixel(px - ux * 1.4, py - uy * 1.4, ink, alpha);
      compositor.blendPixel(px - ux * 0.4, py - uy * 0.4, sheathCol, alpha);
      compositor.blendPixel(px + ux * 0.6, py + uy * 0.6, rimCol, alpha);
      compositor.blendPixel(px + ux * 1.6, py + uy * 1.6, Math.abs(u) <= 0.78 ? midCol : rimCol, alpha);
      if (Math.abs(u) <= 0.66) compositor.blendPixel(px + ux * 2.6, py + uy * 2.6, coreCol, alpha);
    }
    const rings = [
      { along: 13 + beam.progress * 10, rx: 2.2 * widthFactor, ry: outerHalfPx + 4.5 },
      { along: 25 + beam.progress * 16, rx: 1.8 * widthFactor, ry: outerHalfPx + 2.5 },
    ] as const;
    for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
      const ring = rings[rIdx]!;
      const rcx = x0 + ux * ring.along;
      const rcy = y0 + uy * ring.along;
      for (let k = 0; k < 18; k += 1) {
        const ang = (k / 18) * Math.PI * 2;
        const ca = Math.cos(ang) * ring.rx;
        const sa = Math.sin(ang) * ring.ry;
        compositor.blendPixel(rcx + ux * ca + nx * sa, rcy + uy * ca + ny * sa, k % 3 === 0 ? coreCol : rimCol, alpha * (rIdx === 0 ? 0.92 : 0.72));
      }
    }
    compositor.fillEllipse(x0 + ux * 2, y0 + uy * 2, Math.max(1.5, coreHalfPx + 1.5), Math.max(1.5, coreHalfPx + 2.2), hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : coreCol);
    if (hOn) drawObsidianRimGlowRing(compositor, x0, y0, coreHalfPx + 2, toSize(14 * Math.max(0.35, widthFactor)), heresyTier, 0.58 * alpha);
    else compositor.drawQuantizedGlow(x0, y0, toSize(15 * Math.max(0.35, widthFactor)), glowHex, 0.62 * alpha, 3);
  } else {
    compositor.fillRectAlpha(x0 - 1, y0 - 1, 3, 3, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : coreCol, alpha);
    if (!hOn) compositor.drawQuantizedGlow(x0, y0, toSize(6), glowHex, 0.34 * alpha, 2);
  }

  if (geom.extendU >= 0.68 && beam.isDodged !== true && widthFactor > 0.16) {
    const tx = toPx(beam.targetX) + oxPx;
    const ty = toPx(beam.targetY) + oyPx;
    const cross = toSize(9.5 * widthFactor, 2);
    compositor.drawLineAlpha(tx - cross, ty - cross, tx + cross, ty + cross, rimCol, alpha);
    compositor.drawLineAlpha(tx - cross, ty + cross, tx + cross, ty - cross, rimCol, alpha);
    compositor.fillRectAlpha(tx - 2, ty - 2, 5, 5, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : coreCol, alpha);
    if (hOn) drawObsidianRimGlowRing(compositor, tx, ty, 3, toSize(15 * widthFactor), heresyTier, 0.6 * alpha);
    else compositor.drawQuantizedGlow(tx, ty, toSize(15 * widthFactor), glowHex, 0.62 * alpha, 3);
  }
}

export function renderWandBacklashBlast(
  compositor: DualBufferCompositor, blast: WandBacklashBlastVisual, ox = 0, oy = 0,
): void {
  const p = clamp01(blast.progress);
  const cx = toPx(blast.x) + toPx(ox);
  const cy = toPx(blast.y) + toPx(oy);
  const ink = hexToAbgr(INK_CONTOUR_HEX);
  const sootDark = hexToAbgr('#1c1917');
  const sootMid = hexToAbgr('#47405c');
  const crimson = hexToAbgr('#dc2626');
  const orange = hexToAbgr('#f97316');
  const gold = hexToAbgr('#fde047');
  const white = hexToAbgr('#fffbeb');

  if (blast.phase === 'swell') {
    const sx = cx + snapPx(Math.sin(p * 48) * (0.8 + p * 1.4));
    const sy = cy + snapPx(Math.cos(p * 56) * (0.8 + p * 1.4));
    const r = 2.6 + p * 5.2;
    compositor.fillEllipse(sx, sy, r + 1.2, r + 1.2, ink);
    compositor.fillEllipse(sx, sy, r, r, p > 0.65 && Math.sin(p * 42) > 0 ? crimson : orange);
    compositor.fillEllipse(sx, sy, Math.max(1.4, r * 0.62), Math.max(1.4, r * 0.62), gold);
    compositor.fillRect(sx - 1, sy - 1, 3, 3, white);
    compositor.drawQuantizedGlow(sx, sy, toSize(6 + p * 9), p > 0.7 ? '#e03c4b' : '#f97316', 0.35 + p * 0.42, 3);
    return;
  }

  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const expand = 1 - (1 - p) * (1 - p);
  const outerR = 7 + expand * 10;
  const lobes = [
    { dx: 0, dy: 0, s: 1.0 }, { dx: -outerR * 0.45, dy: -outerR * 0.34, s: 0.72 },
    { dx: outerR * 0.42, dy: -outerR * 0.28, s: 0.66 }, { dx: -outerR * 0.36, dy: outerR * 0.34, s: 0.66 },
    { dx: outerR * 0.36, dy: outerR * 0.28, s: 0.62 },
  ] as const;

  if (p < 0.46) {
    const fireFade = clamp01(1 - p / 0.56);
    for (let i = 0; i < lobes.length; i += 1) compositor.fillEllipse(cx + lobes[i]!.dx, cy + lobes[i]!.dy, outerR * lobes[i]!.s + 1.2, outerR * lobes[i]!.s + 1.2, ink);
    for (let i = 0; i < lobes.length; i += 1) compositor.fillEllipse(cx + lobes[i]!.dx, cy + lobes[i]!.dy, outerR * lobes[i]!.s, outerR * lobes[i]!.s, crimson);
    compositor.fillEllipse(cx, cy, outerR * 0.74, outerR * 0.74, orange);
    compositor.fillEllipse(cx, cy, outerR * 0.48, outerR * 0.48, gold);
    if (p < 0.32) compositor.fillEllipse(cx, cy, outerR * 0.28, outerR * 0.28, white);
    compositor.drawQuantizedGlow(cx, cy, toSize(15 + expand * 7), '#f97316', 0.66 * fireFade, 3);
    return;
  }

  const sootU = clamp01((p - 0.46) / 0.54);
  const sootAlpha = clamp01((1 - sootU) * 0.85);
  const driftY = -sootU * 8;
  for (let i = 0; i < lobes.length; i += 1) {
    const l = lobes[i]!;
    const px = snapPx(cx + l.dx * (1 + sootU * 0.45));
    const py = snapPx(cy + l.dy * (1 + sootU * 0.45) + driftY);
    const sz = Math.max(2, snapPx(outerR * l.s * (0.68 - sootU * 0.36)));
    compositor.fillRectAlpha(px - (sz >> 1) - 1, py - (sz >> 1) - 1, sz + 2, sz + 2, ink, sootAlpha * 0.55);
    compositor.fillRectAlpha(px - (sz >> 1), py - (sz >> 1), sz, sz, i % 2 === 0 ? sootMid : sootDark, sootAlpha);
  }
  if (p < 0.64) {
    const emberAlpha = clamp01(1 - (p - 0.46) / 0.18);
    compositor.fillRectAlpha(cx - 3, cy - 3, 6, 6, orange, emberAlpha * 0.75);
    compositor.drawQuantizedGlow(cx, cy, toSize(9), '#f97316', 0.3 * emberAlpha, 2);
  }
}

export function renderRangedTargetRing(
  compositor: DualBufferCompositor, ring: RangedTargetRingVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const p = clamp01(ring.progress);
  const alpha = clamp01(1 - p);
  if (alpha <= 0.04) return;
  const cx = toPx(ring.x) + toPx(ox);
  const cy = toPx(ring.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, ring.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(ring.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr('#ffffff');
  const r = toSize(4.5 + p * 8, 3);
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    if (hOn) compositor.blendPixel(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha);
    compositor.blendPixel(cx + Math.cos(a) * r, cy + Math.sin(a) * r, i % 6 === 0 ? coreCol : rimCol, alpha);
  }
  if (hOn) drawObsidianRimGlowRing(compositor, cx, cy, Math.max(1, r - 1), r + toSize(4), heresyTier, 0.42 * alpha);
  else compositor.drawQuantizedGlow(cx, cy, r + toSize(4), pal.glowHex, 0.36 * alpha, 2);
}

export function renderRangedTipSmoke(compositor: DualBufferCompositor, smoke: RangedTipSmokeVisual, ox = 0, oy = 0): void {
  const p = clamp01(smoke.progress);
  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const palette = ['#d4d0de', '#9b93a8', '#6e687d'] as const;
  for (let i = 0; i < 8; i += 1) {
    const rise = p * 14 + i * 2.1;
    const sway = Math.sin(p * 6.5 + i * 1.1) * 2.4;
    compositor.ditherPixel(toPx(smoke.x + sway) + oxPx, toPx(smoke.y - rise) + oyPx, hexToAbgr(palette[i % palette.length] ?? '#9b93a8'), fade * (1 - i * 0.08));
  }
}

export function sampleWandEmberWhipSparks(input: WandFlourishFxInput): readonly WandEmberSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < WAND_FLOURISH_WHIP_START_MS || elapsed > WAND_FLOURISH_WHIP_END_MS) return [];
  const u = clamp01((elapsed - WAND_FLOURISH_WHIP_START_MS) / (WAND_FLOURISH_WHIP_END_MS - WAND_FLOURISH_WHIP_START_MS));
  const fade = clamp01(1 - u);
  if (fade <= 0.04) return [];
  const result: WandEmberSparkSample[] = [];
  const prevU = Math.max(0, u - 0.12);
  for (let i = 0; i < WAND_FLOURISH_EMBER_COUNT; i += 1) {
    const ang = -0.78 + i * 0.145;
    const speedPx = 14 + (i % 4) * 5.2 + i * 1.4;
    const gravPx = 15 + (i % 3) * 4.5;
    const dx = Math.cos(ang) * speedPx * input.facing;
    const dy = Math.sin(ang) * speedPx;
    const colorHex = u < 0.3 ? (i % 2 === 0 ? '#fff3b0' : '#ffedd5') : u < 0.65 ? (i % 2 === 0 ? '#f97316' : '#fb923c') : '#7c2d12';
    result.push({
      x: input.muzzleX + dx * u, y: input.muzzleY + dy * u + gravPx * u * u,
      prevX: input.muzzleX + dx * prevU, prevY: input.muzzleY + dy * prevU + gravPx * prevU * prevU,
      colorHex, glowHex: u < 0.65 ? '#f97316' : '#b91c1c', alpha: clamp01(fade * (i % 3 === 0 ? 1.05 : 0.92)),
    });
  }
  return result;
}

export function sampleWandCoolingSmokeCurl(input: WandFlourishFxInput): readonly WandSmokeCurlSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < WAND_FLOURISH_SMOKE_START_MS || elapsed > WAND_FLOURISH_SMOKE_END_MS) return [];
  const u = clamp01((elapsed - WAND_FLOURISH_SMOKE_START_MS) / (WAND_FLOURISH_SMOKE_END_MS - WAND_FLOURISH_SMOKE_START_MS));
  const env = Math.sin(u * Math.PI);
  if (env <= 0.04) return [];
  const result: WandSmokeCurlSample[] = [];
  const colors = ['#e2dfeb', '#c7c2d4', '#9b93a8', '#736c82'] as const;
  for (let i = 0; i < 10; i += 1) {
    const segU = i / 9;
    const risePx = 1.5 + segU * (8 + u * 8);
    const curlX = Math.sin(segU * Math.PI * 2.1 + u * 5.2) * (1.2 + segU * 2.0) * input.facing;
    result.push({
      x: input.muzzleX + curlX, y: input.muzzleY - risePx,
      colorHex: colors[Math.min(colors.length - 1, Math.floor(segU * colors.length))] ?? '#9b93a8',
      alpha: clamp01(env * (1 - segU * 0.62)),
    });
  }
  return result;
}

export function renderWandFlourishFx(
  compositor: DualBufferCompositor, input: WandFlourishFxInput, offsetX = 0, offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 1850);
  if (elapsed < 0 || elapsed > duration) return;
  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const sparks = sampleWandEmberWhipSparks(input);
  if (sparks.length > 0) {
    const u = clamp01((elapsed - WAND_FLOURISH_WHIP_START_MS) / (WAND_FLOURISH_WHIP_END_MS - WAND_FLOURISH_WHIP_START_MS));
    const fade = clamp01(1 - u);
    const ink = hexToAbgr(INK_CONTOUR_HEX);
    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const sx = toPx(sp.x) + oxPx;
      const sy = toPx(sp.y) + oyPx;
      const col = hexToAbgr(sp.colorHex);
      compositor.blendPixel(sx, sy + 1, ink, sp.alpha * 0.85);
      if (i % 2 === 0 && sp.alpha > 0.24) compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, col, sp.alpha);
      else compositor.blendPixel(sx, sy, col, sp.alpha);
      if (i % 3 === 0) compositor.drawQuantizedGlow(sx, sy, toSize(5), sp.glowHex, 0.34 * sp.alpha, 2);
    }
    compositor.drawQuantizedGlow(toPx(input.muzzleX) + oxPx, toPx(input.muzzleY) + oyPx, toSize(10), '#f97316', 0.45 * fade, 2);
  }
  const smoke = sampleWandCoolingSmokeCurl(input);
  for (let i = 0; i < smoke.length; i += 1) {
    const pt = smoke[i];
    if (pt) compositor.blendPixel(toPx(pt.x) + oxPx, toPx(pt.y) + oyPx, hexToAbgr(pt.colorHex), pt.alpha);
  }
}
