import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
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

export const DAGGERS_SUMMON_CONDENSE_MS = 60;
export const DAGGERS_CRIT_OUTLINE_HEX = '#450a0a';
export const DAGGERS_CRIT_HEAVY_SCALE = 1.25;
export const DAGGERS_FLOURISH_DURATION_MS = 1800;
export const DAGGERS_FLOURISH_TOSS_START_MS = 90;
export const DAGGERS_FLOURISH_TOSS_END_MS = 850;
export const DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX = 15;
export const DAGGERS_FLOURISH_CROSS_MS = 1040;
export const DAGGERS_FLOURISH_CROSS_SPARK_DUR_MS = 340;
export const DAGGERS_FLOURISH_SPARK_COUNT = 9;

export const DAGGERS_BASE_PALETTE = {
  bladeHotHex: '#ffffff', bladeLitHex: '#e2e8f0', bladeMidHex: '#94a3b8', bladeDarkHex: '#64748b',
  hiltHex: '#241d2b', wrapHex: '#3c3248', pommelRingHex: '#cbd5e1',
  critOutlineHex: DAGGERS_CRIT_OUTLINE_HEX, inkHex: INK_CONTOUR_HEX,
} as const;

const BLADE_HOT = hexToAbgr(DAGGERS_BASE_PALETTE.bladeHotHex);
const BLADE_LIT = hexToAbgr(DAGGERS_BASE_PALETTE.bladeLitHex);
const BLADE_MID = hexToAbgr(DAGGERS_BASE_PALETTE.bladeMidHex);
const BLADE_DARK = hexToAbgr(DAGGERS_BASE_PALETTE.bladeDarkHex);
const HILT_DARK = hexToAbgr(DAGGERS_BASE_PALETTE.hiltHex);
const WRAP_MID = hexToAbgr(DAGGERS_BASE_PALETTE.wrapHex);
const POMMEL_RING = hexToAbgr(DAGGERS_BASE_PALETTE.pommelRingHex);
const CRIT_OUTLINE = hexToAbgr(DAGGERS_CRIT_OUTLINE_HEX);
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type DaggerProjectileKind = 'dagger_normal' | 'dagger_crit_fan' | 'dagger_crit_heavy' | 'dagger_graze' | 'dagger_whiff';

export interface DaggersWeaponVisual {
  readonly mainVisible: boolean; readonly offVisible: boolean;
  readonly mainAngleRad: number; readonly offAngleRad: number;
  readonly mainReverseGrip: boolean; readonly offReverseGrip: boolean;
  readonly mainSummonProgress: number; readonly offSummonProgress: number;
  readonly mainIsHeavyCrit: boolean; readonly isCritOverdrive: boolean; readonly heavyGlintProgress: number;
}
export interface DaggersProjectileVisual {
  readonly kind: DaggerProjectileKind; readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly angleRad: number; readonly progress: number; readonly isHeavyCrit: boolean;
  readonly isCritOverdrive: boolean; readonly blur: SteppedMotionBlurSample;
}
export interface DaggersGroundBladeVisual {
  readonly x: number; readonly y: number; readonly angleRad: number; readonly alpha: number; readonly quiverRad: number;
}
export interface DaggersRicochetBladeVisual {
  readonly x: number; readonly y: number; readonly angleRad: number; readonly alpha: number;
  readonly isCritOverdrive: boolean; readonly isHeavyCrit: boolean;
}
export interface DaggersAcrobaticBlurVisual {
  readonly active: boolean; readonly centerX: number; readonly centerY: number;
  readonly facing: FacingDirection; readonly spinRad: number; readonly blur: SteppedMotionBlurSample;
}
export interface DaggersWhipArcVisual {
  readonly active: boolean; readonly centerX: number; readonly centerY: number;
  readonly radiusPx: number; readonly startAngleRad: number; readonly endAngleRad: number;
  readonly progress: number; readonly isCritOverdrive: boolean;
}
export interface DaggersSceneSnapshot {
  readonly weapon: DaggersWeaponVisual | null; readonly projectiles: readonly DaggersProjectileVisual[];
  readonly groundBlades: readonly DaggersGroundBladeVisual[]; readonly ricochetBlades: readonly DaggersRicochetBladeVisual[];
  readonly acrobaticBlur: DaggersAcrobaticBlurVisual | null;
  readonly whipArc?: DaggersWhipArcVisual | null | undefined;
}
export interface DaggersWeaponRenderOptions {
  readonly sockets: SkeletonSockets; readonly facing: FacingDirection; readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster'; readonly daggersState?: DaggersWeaponVisual | null | undefined;
  readonly angleRad?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined; readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined; readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined; readonly heresySteelAlpha?: number | undefined;
}
export interface DaggersFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number;
  readonly tossOriginX: number; readonly tossOriginY: number;
  readonly crossCenterX: number; readonly crossCenterY: number; readonly facing: FacingDirection;
}
export interface DaggersFlourishTossSample {
  readonly active: boolean; readonly x: number; readonly y: number; readonly angleRad: number; readonly apexGlintAlpha: number;
}
export interface DaggersCrossSparkSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function rasterizeSingleHolsterDagger(angleRad: number, scale: number): void {
  const c = Math.cos(angleRad); const s = Math.sin(angleRad);
  plotWeaponRotRect(c, s, -4.4, -2.8, -0.9, 0.9, POMMEL_RING, scale);
  plotWeaponRotRect(c, s, -2.8, 0.4, -0.8, 0.8, HILT_DARK, scale);
  plotWeaponRotRect(c, s, 0.3, 1.4, -1.6, 1.6, BLADE_DARK, scale);
  plotWeaponRotRect(c, s, 1.4, 7.6, -1.1, 1.1, BLADE_DARK, scale);
  plotWeaponRotRect(c, s, 1.8, 7.8, -0.95, 0.1, BLADE_LIT, scale);
  plotWeaponRotRect(c, s, 7.6, 10.6, -0.65, 0.65, BLADE_MID, scale);
}

export function rasterizeHolsteredTwinDaggers(baseAngleRad: number, scale = BACK_HOLSTER_SCALE): void {
  rasterizeSingleHolsterDagger(baseAngleRad - 0.58, scale);
  rasterizeSingleHolsterDagger(baseAngleRad + 0.58, scale);
}

// Paints an assassin dagger centered on native grip origin; 1px #08070d contour or 2px #450a0a Crit heavy outline
export function paintDaggerBlade(
  compositor: DualBufferCompositor, originPxX: number, originPxY: number, worldAngleRad: number, scale: number,
  isHeavyCrit: boolean, isCritOverdrive: boolean, alpha: number, profile: HeroVfxProfile,
  clipPxY: number | null, flashAbgr: number | null = null, heresyTier: HeresyVisualTier = 'none', steelInfusionAlpha = 0,
  isHeldBlade = false,
): void {
  if (alpha <= 0.04) return;
  const effScale = scale * RENDER_SCALE;
  const cosA = Math.cos(worldAngleRad); const sinA = Math.sin(worldAngleRad);
  const perpX = -sinA; const perpY = cosA;
  const hOn = isHeresyActive(heresyTier);
  const infA = steelInfusionAlpha > 0.01 && flashAbgr === null ? clamp01(steelInfusionAlpha) : 0;
  const heldRuby = hOn && isHeldBlade;
  const useSteelOnly = infA > 0 && !hOn;
  const pal = resolveSlashPalette(profile, isCritOverdrive ? 'hero_overdrive' : 'base');
  const outlineCol = flashAbgr ?? (heldRuby ? (isHeavyCrit ? CRIT_OUTLINE : INK_ABGR) : hOn ? resolveHeresyRimAbgr(heresyTier) : isHeavyCrit ? CRIT_OUTLINE : INK_ABGR);
  const outlineThickness = isHeavyCrit || (hOn && !heldRuby) ? 2 : 1;

  const minU = -4.2 * effScale; const maxU = 10.6 * effScale;
  const span = maxU - minU;
  const steps = Math.max(16, snapPx(span * 1.45));
  const halfWidthAt = (uPx: number): number => {
    const u = uPx / effScale;
    if (u < -2.7) return 0.9 * effScale;
    if (u < 0.2) return 0.72 * effScale;
    if (u < 1.35) return (isHeavyCrit ? 1.95 : 1.55) * effScale;
    if (u < 4.8) return (isHeavyCrit ? 1.55 : 1.18) * effScale;
    return Math.max(0.3, (isHeavyCrit ? 1.5 : 1.12) * clamp01(1 - (u - 4.8) / 5.8) * effScale);
  };
  const plotSafe = (x: number, y: number, col: number, a: number): void => {
    const sy = snapPx(y);
    if (clipPxY !== null && sy > clipPxY) return;
    compositor.blendPixel(snapPx(x), sy, col, a);
  };

  for (let i = 0; i <= steps; i += 1) {
    const uPx = minU + (span * i) / steps; const u = uPx / effScale;
    const bx = originPxX + cosA * uPx; const by = originPxY + sinA * uPx;
    const hw = halfWidthAt(uPx); const outW = Math.ceil(hw) + outlineThickness;
    for (let o = -outW; o <= outW; o += 1) {
      if (Math.abs(o) > hw) {
        const px = bx + perpX * o; const py = by + perpY * o;
        plotSafe(px, py, outlineCol, alpha);
        if ((useSteelOnly || heldRuby) && u >= 1.35 && Math.abs(o) === Math.ceil(hw) + 1 && (clipPxY === null || snapPx(py) <= clipPxY)) {
          const gleamA = heldRuby ? Math.max(0.35, infA) : infA;
          compositor.addLightPixel(px, py, 251, 113, 133, HERESY_STEEL_INFUSION.lightGleamAlpha * gleamA * alpha);
        }
      }
    }
    if (i === steps || i === 0) {
      const dir = i === steps ? 1 : -1;
      for (let d = 1; d <= outlineThickness; d += 1) {
        plotSafe(bx + cosA * dir * d, by + sinA * dir * d, outlineCol, alpha);
        plotSafe(bx + cosA * dir * d + perpX, by + sinA * dir * d + perpY, outlineCol, alpha);
        plotSafe(bx + cosA * dir * d - perpX, by + sinA * dir * d - perpY, outlineCol, alpha);
      }
    }
  }

  const baseLit = isCritOverdrive && !hOn && !useSteelOnly ? hexToAbgr('#f8fafc') : BLADE_LIT;
  const baseRim = isCritOverdrive && !hOn && !useSteelOnly ? hexToAbgr(pal.rimHex) : BLADE_MID;
  const baseDark = isHeavyCrit && !hOn && !useSteelOnly ? hexToAbgr(pal.midHex) : BLADE_DARK;
  const hotCol = flashAbgr ?? (hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : useSteelOnly ? mixAbgr(BLADE_HOT, HERESY_STEEL_INFUSION_ABGR.edge, infA) : BLADE_HOT);
  const litCol = flashAbgr ?? (heldRuby ? HERESY_STEEL_INFUSION_ABGR.edge : hOn ? OBSIDIAN_CRIMSON_ABGR.voidDeep : useSteelOnly ? mixAbgr(baseLit, HERESY_STEEL_INFUSION_ABGR.mid, infA) : baseLit);
  const rimCol = flashAbgr ?? (heldRuby ? HERESY_STEEL_INFUSION_ABGR.mid : hOn ? resolveHeresyRimAbgr(heresyTier) : baseRim);
  const bladeRimCol = heldRuby ? resolveHeresyRimAbgr(heresyTier) : useSteelOnly ? mixAbgr(baseRim, HERESY_STEEL_INFUSION_ABGR.mid, infA) : rimCol;
  const darkCol = flashAbgr ?? (heldRuby ? (isHeavyCrit ? OBSIDIAN_CRIMSON_ABGR.voidCore : HERESY_STEEL_INFUSION_ABGR.shadow) : hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : baseDark);
  const bladeDarkCol = heldRuby ? (isHeavyCrit ? OBSIDIAN_CRIMSON_ABGR.voidCore : HERESY_STEEL_INFUSION_ABGR.shadow) : useSteelOnly ? mixAbgr(baseDark, HERESY_STEEL_INFUSION_ABGR.shadow, infA) : darkCol;
  const hiltCol = flashAbgr ?? HILT_DARK;
  const wrapCol = flashAbgr ?? (hOn || useSteelOnly ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : isCritOverdrive ? hexToAbgr(pal.rimHex) : WRAP_MID);
  const ringCol = flashAbgr ?? (hOn || useSteelOnly ? OBSIDIAN_CRIMSON_ABGR.hotTip : isCritOverdrive ? BLADE_HOT : POMMEL_RING);

  for (let i = 0; i <= steps; i += 1) {
    const uPx = minU + (span * i) / steps; const u = uPx / effScale;
    const bx = originPxX + cosA * uPx; const by = originPxY + sinA * uPx;
    const wInt = Math.floor(halfWidthAt(uPx));
    for (let o = -wInt; o <= wInt; o += 1) {
      let col = bladeDarkCol;
      if (u < -2.7) col = Math.abs(o) >= 1 ? ringCol : hiltCol;
      else if (u < 0.2) col = o < 0 ? wrapCol : hiltCol;
      else if (u < 1.35) col = o <= 0 ? rimCol : darkCol;
      else if (o === 0 && u > 2.0) col = heldRuby ? (u > 8.2 ? hotCol : isHeavyCrit ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol) : hOn ? (u > 8.4 ? hotCol : darkCol) : isCritOverdrive || u > 6.5 ? hotCol : litCol;
      else if (o < 0) col = litCol;
      else col = isHeavyCrit ? bladeRimCol : bladeDarkCol;
      plotSafe(bx + perpX * o, by + perpY * o, col, alpha);
    }
  }
  if (flashAbgr === null && hOn) {
    drawObsidianRimGlowSegment(compositor, originPxX + cosA * minU, originPxY + sinA * minU, originPxX + cosA * maxU, originPxY + sinA * maxU, 1.5, toSize(isHeavyCrit ? 4 : 3), heresyTier, (isHeavyCrit ? 0.56 : heldRuby ? 0.36 : 0.42) * alpha, clipPxY ?? undefined);
    drawObsidianHotTipGlow(compositor, originPxX + cosA * maxU, originPxY + sinA * maxU, (heldRuby ? 0.56 : 0.7) * alpha, 1, clipPxY ?? undefined);
  } else if (flashAbgr === null && !useSteelOnly && (isHeavyCrit || isCritOverdrive)) {
    compositor.drawQuantizedGlow(
      originPxX + cosA * (maxU * 0.72), originPxY + sinA * (maxU * 0.72),
      toSize(isHeavyCrit ? 11 : 7), pal.glowHex, (isHeavyCrit ? 0.56 : 0.34) * alpha, isHeavyCrit ? 3 : 2,
    );
  }
}

function drawSummonedHandDagger(
  compositor: DualBufferCompositor, handX: number, handY: number, localAngleRad: number,
  facing: FacingDirection, reverseGrip: boolean, summonProgress: number, isHeavyCrit: boolean,
  isCritOverdrive: boolean, alpha: number, oxPx: number, oyPx: number, flashAbgr: number | null, profile: HeroVfxProfile,
  heresyTier: HeresyVisualTier = 'none', heresySteelAlpha = 0,
): void {
  const cond = clamp01(summonProgress);
  if (cond <= 0.02 || alpha <= 0.02) return;
  const effLocal = reverseGrip ? localAngleRad + Math.PI : localAngleRad;
  const worldAngle = facing === 1 ? effLocal : Math.PI - effLocal;
  const baseScale = isHeavyCrit ? DAGGERS_CRIT_HEAVY_SCALE : 1.0;
  const scale = baseScale * (0.48 + 0.52 * cond);
  const hOn = isHeresyActive(heresyTier);
  const effHeresyTier: HeresyVisualTier = hOn && (isCritOverdrive || heresySteelAlpha > 0.01) ? heresyTier : 'none';

  paintDaggerBlade(
    compositor, toPx(handX) + oxPx, toPx(handY) + oyPx, worldAngle, scale, isHeavyCrit, isCritOverdrive,
    alpha * (0.4 + 0.6 * cond), profile, toPx(ARENA_FLOOR_Y - 2) + oyPx, flashAbgr, effHeresyTier, heresySteelAlpha, true,
  );
  if (flashAbgr === null && cond < 0.98) {
    const env = Math.sin(cond * Math.PI);
    const pal = resolveSlashPalette(profile, isCritOverdrive ? 'hero_overdrive' : 'base');
    const fx = toPx(handX + Math.cos(worldAngle) * (5.5 * scale * cond)) + oxPx;
    const fy = toPx(handY + Math.sin(worldAngle) * (5.5 * scale * cond)) + oyPx;
    const ray = toSize(6.0 * env, 3); const diag = toSize(3.5 * env, 2);
    compositor.drawLineAlpha(fx - ray, fy, fx + ray, fy, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : BLADE_HOT, env);
    compositor.drawLineAlpha(fx, fy - ray, fx, fy + ray, hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(isCritOverdrive ? pal.rimHex : DAGGERS_BASE_PALETTE.bladeLitHex), env);
    compositor.drawLineAlpha(fx - diag, fy - diag, fx + diag, fy + diag, hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : BLADE_LIT, env * 0.85);
    compositor.drawLineAlpha(fx - diag, fy + diag, fx + diag, fy - diag, hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : BLADE_LIT, env * 0.85);
    if (hOn) drawObsidianHotTipGlow(compositor, fx, fy, 0.72 * env, 2);
    else compositor.drawQuantizedGlow(fx, fy, toSize(isHeavyCrit ? 10 : 8), isCritOverdrive ? pal.glowHex : DAGGERS_BASE_PALETTE.bladeLitHex, 0.56 * env, 2);
  }
}

export function renderDaggersWeapon(compositor: DualBufferCompositor, options: DaggersWeaponRenderOptions): void {
  const ox = options.offsetX ?? 0; const oy = options.offsetY ?? 0;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x - 4.2 * options.facing + sway;
    const hy = holster.y + 1.2 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    rasterizeHolsteredTwinDaggers(localAng, BACK_HOLSTER_SCALE);
    flushWeaponBuffer(
      compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS,
      options.hitFlashHex ?? null, options.ghostTintHex ?? null, options.ghostAlpha ?? 0.5,
      null, opacity, options.glowMixHex ?? null, options.glowMixAmount ?? 0,
    );
    return;
  }

  const ds = options.daggersState;
  const flashAbgr = options.hitFlashHex
    ? hexToAbgr(options.hitFlashHex)
    : options.ghostTintHex
      ? hexToAbgr(options.ghostTintHex)
      : (options.glowMixAmount ?? 0) > 0.35 && options.glowMixHex ? hexToAbgr(options.glowMixHex) : null;
  const drawAlpha = options.ghostTintHex ? (options.ghostAlpha ?? 0.5) * opacity : opacity;
  const overdrive = ds ? ds.isCritOverdrive : options.isCritOverdrive === true;

  const hTier: HeresyVisualTier = options.heresyTier ?? 'none';
  const steelInfA = options.heresySteelAlpha ?? 0;
  if (ds ? ds.offVisible : true) {
    drawSummonedHandDagger(
      compositor, options.sockets.hand_off.x, options.sockets.hand_off.y,
      ds ? ds.offAngleRad : 1.18, options.facing, ds ? ds.offReverseGrip : true,
      ds ? ds.offSummonProgress : 1, false, overdrive, drawAlpha, oxPx, oyPx, flashAbgr, DEFAULT_HERO_VFX_PROFILE, hTier, steelInfA,
    );
  }
  if (ds ? ds.mainVisible : true) {
    const mainAng = ds ? ds.mainAngleRad : (options.angleRad ?? -0.05);
    const mainRev = ds ? ds.mainReverseGrip : false;
    drawSummonedHandDagger(
      compositor, options.sockets.hand_main.x, options.sockets.hand_main.y,
      mainAng, options.facing, mainRev, ds ? ds.mainSummonProgress : 1,
      ds ? ds.mainIsHeavyCrit : false, overdrive, drawAlpha, oxPx, oyPx, flashAbgr, DEFAULT_HERO_VFX_PROFILE, hTier, steelInfA,
    );
    if (!options.ghostTintHex && ds && ds.heavyGlintProgress > 0.02) {
      const worldAng = options.facing === 1 ? (mainRev ? mainAng + Math.PI : mainAng) : Math.PI - (mainRev ? mainAng + Math.PI : mainAng);
      const gx = options.sockets.hand_main.x + Math.cos(worldAng) * (10.5 * DAGGERS_CRIT_HEAVY_SCALE);
      const gy = options.sockets.hand_main.y + Math.sin(worldAng) * (10.5 * DAGGERS_CRIT_HEAVY_SCALE);
      if (isHeresyActive(hTier)) renderHeresyFinisherGlint(compositor, gx, gy, clamp01(ds.heavyGlintProgress), hTier, ox, oy);
      else renderControlledFinisherGlint(compositor, gx, gy, clamp01(ds.heavyGlintProgress), ox, oy, '#f2c14e');
    }
  }
}

export function renderDaggerProjectile(
  compositor: DualBufferCompositor, proj: DaggersProjectileVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const sx = toPx(proj.x) + toPx(ox); const sy = toPx(proj.y) + toPx(oy);
  const scale = proj.isHeavyCrit ? DAGGERS_CRIT_HEAVY_SCALE : 1.0;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, proj.isCritOverdrive ? 'hero_overdrive' : 'base');
  const cosA = Math.cos(proj.angleRad); const sinA = Math.sin(proj.angleRad);
  const perpX = -sinA; const perpY = cosA;

  // Tapered point-first speed-streaks aligned strictly along flight tangent (-cosA, -sinA)
  const wakeLen = (proj.isHeavyCrit ? 24 : proj.isCritOverdrive ? 19 : 16) * RENDER_SCALE;
  const hiltBack = 4.2 * scale * RENDER_SCALE;
  const coreStreakCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : proj.isCritOverdrive ? BLADE_HOT : BLADE_LIT;
  const sideStreakCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(proj.isHeavyCrit ? pal.rimHex : proj.isCritOverdrive ? pal.midHex : DAGGERS_BASE_PALETTE.bladeMidHex);
  const darkEdgeCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : proj.isHeavyCrit ? CRIT_OUTLINE : INK_ABGR;
  const wStartX = sx - cosA * hiltBack; const wStartY = sy - sinA * hiltBack;
  const wEndX = wStartX - cosA * wakeLen; const wEndY = wStartY - sinA * wakeLen;
  compositor.drawLineAlpha(wStartX, wStartY, wEndX, wEndY, coreStreakCol, proj.isHeavyCrit ? 0.92 : 0.78);
  const sideLen = wakeLen * 0.72;
  const sideSpread = proj.isHeavyCrit ? 2.4 : 1.6;
  for (const sign of [-1, 1] as const) {
    const oxS = perpX * sideSpread * sign; const oyS = perpY * sideSpread * sign;
    compositor.drawLineAlpha(wStartX + oxS, wStartY + oyS, wStartX - cosA * sideLen + oxS * 0.35, wStartY - sinA * sideLen + oyS * 0.35, sideStreakCol, 0.62);
    if (proj.isHeavyCrit) {
      compositor.drawLineAlpha(
        wStartX + oxS * 1.45, wStartY + oyS * 1.45,
        wStartX - cosA * (sideLen * 0.78) + oxS * 0.55, wStartY - sinA * (sideLen * 0.78) + oyS * 0.55,
        darkEdgeCol, 0.68,
      );
    }
  }

  const echoLimit = Math.min(2, proj.blur.echoCount);
  for (let i = 0; i < echoLimit; i += 1) {
    const echo = proj.blur.echoes[i];
    if (!echo || echo.alpha <= 0.04) continue;
    const stepBack = (5.2 + i * 4.8) * scale * RENDER_SCALE;
    const ex = sx - cosA * stepBack; const ey = sy - sinA * stepBack;
    const echoHalf = (proj.isHeavyCrit ? 6.6 : 4.8) * scale * RENDER_SCALE;
    const col = hOn
      ? (i === 0 ? resolveHeresyRimAbgr(heresyTier) : OBSIDIAN_CRIMSON_ABGR.backGlowBright)
      : hexToAbgr(proj.isHeavyCrit ? pal.rimHex : proj.isCritOverdrive ? pal.midHex : DAGGERS_BASE_PALETTE.bladeLitHex);
    compositor.drawLineAlpha(ex - cosA * echoHalf, ey - sinA * echoHalf, ex + cosA * echoHalf, ey + sinA * echoHalf, col, echo.alpha * 0.66);
    if (proj.isHeavyCrit) {
      compositor.drawLineAlpha(
        ex - cosA * (echoHalf + 1.5) + perpX, ey - sinA * (echoHalf + 1.5) + perpY,
        ex + cosA * (echoHalf + 1.5) + perpX, ey + sinA * (echoHalf + 1.5) + perpY,
        hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : CRIT_OUTLINE, echo.alpha * 0.55,
      );
    }
  }

  if (proj.isHeavyCrit) {
    const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
    for (let c = 0; c < 2; c += 1) {
      const apexBack = (4.8 + c * 6.5) * RENDER_SCALE;
      const wingBack = apexBack + (5.2 + c * 1.8) * RENDER_SCALE;
      const wingSpread = (4.6 + c * 1.6) * RENDER_SCALE;
      const ax = sx - cosA * apexBack; const ay = sy - sinA * apexBack;
      const a = 0.82 - c * 0.24;
      for (const sign of [-1, 1] as const) {
        const wx = sx - cosA * wingBack + perpX * wingSpread * sign;
        const wy = sy - sinA * wingBack + perpY * wingSpread * sign;
        compositor.drawLineAlpha(ax + perpX * sign, ay + perpY * sign, wx + perpX * sign, wy + perpY * sign, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : CRIT_OUTLINE, a * 0.72);
        compositor.drawLineAlpha(ax, ay, wx, wy, c === 0 ? (hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : BLADE_HOT) : rimCol, a);
      }
    }
  }
  paintDaggerBlade(compositor, sx, sy, proj.angleRad, scale, proj.isHeavyCrit, proj.isCritOverdrive, 1.0, profile, null, null, heresyTier);
  if (hOn) {
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: proj.x, originY: proj.y, targetX: proj.x - cosA * 12, targetY: proj.y - sinA * 12, tier: heresyTier, seed: 0xda99, simTimeMs: proj.progress * 260, lifeProgress: 0.06 + proj.progress * 0.72, forkCount: 2, offsetX: ox, offsetY: oy });
  }
}

export function renderDaggersAcrobaticBlur(
  compositor: DualBufferCompositor, acro: DaggersAcrobaticBlurVisual | null | undefined,
  ox = 0, oy = 0, _profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!acro || !acro.active || acro.blur.echoCount === 0) return;
  const cx = toPx(acro.centerX) + toPx(ox); const cy = toPx(acro.centerY) + toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const darkCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr(DAGGERS_BASE_PALETTE.bladeDarkHex);
  const midCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr(DAGGERS_BASE_PALETTE.bladeMidHex);
  const litCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(DAGGERS_BASE_PALETTE.bladeLitHex);
  const echoLimit = Math.min(2, acro.blur.echoCount);
  const isHorizontalDash = Math.abs(Math.sin(acro.spinRad)) < 0.25;
  for (let i = 0; i < echoLimit; i += 1) {
    const echo = acro.blur.echoes[i];
    if (!echo || echo.alpha <= 0.04) continue;
    const ex = cx + echo.offsetX * RENDER_SCALE * 0.9;
    const ey = cy + echo.offsetY * RENDER_SCALE * 0.9;
    if (isHorizontalDash) {
      const dir = Math.cos(acro.spinRad) >= 0 ? -1 : 1;
      const len = (11 + i * 5) * RENDER_SCALE;
      const offsets: readonly number[] = [-7, 0, 7];
      for (let k = 0; k < offsets.length; k += 1) {
        const ly = snapPx(ey + offsets[k]! * RENDER_SCALE);
        if (ly > maxY) continue;
        const lx0 = ex + dir * (3 + k * 2) * RENDER_SCALE;
        const lx1 = lx0 + dir * len * (k === 1 ? 1.15 : 0.85);
        compositor.drawLineAlpha(lx0, ly + 1, lx1, ly + 1, darkCol, echo.alpha * 0.82);
        compositor.drawLineAlpha(lx0, ly, lx1, ly, i === 0 && k === 1 ? litCol : midCol, echo.alpha * 0.86);
      }
      continue;
    }
    const r = (9.5 + i * 2.2) * RENDER_SCALE;
    const baseA = acro.spinRad + Math.PI - 0.6;
    for (let s = 0; s < 10; s += 1) {
      const t0 = baseA + (1.2 * s) / 10; const t1 = baseA + (1.2 * (s + 1)) / 10;
      const y0 = ey + Math.sin(t0) * r * 0.72; const y1 = ey + Math.sin(t1) * r * 0.72;
      if (snapPx(y0) > maxY && snapPx(y1) > maxY) continue;
      compositor.drawLineAlpha(
        ex + Math.cos(t0) * r, Math.min(maxY, y0),
        ex + Math.cos(t1) * r, Math.min(maxY, y1),
        i === 0 ? (s % 2 === 0 ? litCol : midCol) : darkCol, echo.alpha * 0.78,
      );
    }
  }
}

export function renderDaggersWhipArc(
  compositor: DualBufferCompositor, whip: DaggersWhipArcVisual | null | undefined,
  ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!whip || !whip.active) return;
  const p = clamp01(whip.progress); const fade = Math.pow(1 - p, 1.3);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy); const maxY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(whip.centerX) + oxPx; const cy = toPx(whip.centerY) + oyPx;
  const r = whip.radiusPx * RENDER_SCALE;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, whip.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : whip.isCritOverdrive ? hexToAbgr(pal.rimHex) : BLADE_LIT;
  const hotCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : BLADE_HOT;
  const backCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : INK_ABGR;
  const cg = heresyTier === 'arch_heresy' ? 0 : 23; const cb = heresyTier === 'arch_heresy' ? 40 : 43;
  const tailFrac = Math.min(0.62, p * 0.85);
  const headFrac = Math.min(1, 0.42 + p * 1.35);
  const span = whip.endAngleRad - whip.startAngleRad;
  const steps = Math.max(24, snapPx(r * Math.abs(span) * 1.25));
  let prevA = whip.startAngleRad + span * tailFrac;
  for (let i = 1; i <= steps; i += 1) {
    const f = i / steps;
    const u = tailFrac + (headFrac - tailFrac) * f;
    const ang = whip.startAngleRad + span * u;
    const env = Math.sin(f * Math.PI);
    const thick = (0.7 + 1.8 * env) * (1 - p * 0.35);
    const lim = Math.ceil(thick);
    const ca0 = Math.cos(prevA); const sa0 = Math.sin(prevA);
    const ca1 = Math.cos(ang); const sa1 = Math.sin(ang);
    for (let o = -lim - 1; o <= lim + 1; o += 1) {
      const rr = r + o;
      const y0 = cy + sa0 * rr; const y1 = cy + sa1 * rr;
      if (snapPx(y0) > maxY && snapPx(y1) > maxY) continue;
      const ao = Math.abs(o);
      const col = ao > thick ? backCol : f > 0.68 && o >= 0 ? hotCol : hOn && o < 0 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol;
      compositor.drawLineAlpha(cx + ca0 * rr, Math.min(maxY, y0), cx + ca1 * rr, Math.min(maxY, y1), col, ao > thick ? fade * 0.85 : fade);
    }
    if (hOn && (i & 1) === 0) {
      const ly = snapPx(cy + sa1 * (r + lim + 1.5));
      if (ly <= maxY) compositor.addLightPixel(snapPx(cx + ca1 * (r + lim + 1.5)), ly, 255, cg, cb, 0.36 * fade);
    }
    prevA = ang;
  }
}

export function renderDaggersBattleLayer(
  compositor: DualBufferCompositor, daggers: DaggersSceneSnapshot | null | undefined,
  ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!daggers) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const floorClipY = INTERNAL_FLOOR_Y + oyPx;
  if (daggers.acrobaticBlur) renderDaggersAcrobaticBlur(compositor, daggers.acrobaticBlur, ox, oy, profile, heresyTier);
  if (daggers.whipArc) renderDaggersWhipArc(compositor, daggers.whipArc, ox, oy, profile, heresyTier);
  for (let i = 0; i < daggers.groundBlades.length; i += 1) {
    const gb = daggers.groundBlades[i];
    if (gb && gb.alpha > 0.04) paintDaggerBlade(compositor, toPx(gb.x) + oxPx, toPx(gb.y - 6) + oyPx, gb.angleRad + gb.quiverRad, 0.98, false, false, gb.alpha, profile, floorClipY, null, heresyTier);
  }
  for (let i = 0; i < daggers.ricochetBlades.length; i += 1) {
    const rb = daggers.ricochetBlades[i];
    if (rb && rb.alpha > 0.04) {
      paintDaggerBlade(compositor, toPx(rb.x) + oxPx, toPx(rb.y) + oyPx, rb.angleRad, rb.isHeavyCrit ? DAGGERS_CRIT_HEAVY_SCALE : 1.0, rb.isHeavyCrit, rb.isCritOverdrive, rb.alpha, profile, floorClipY, null, heresyTier);
    }
  }
  for (let i = 0; i < daggers.projectiles.length; i += 1) {
    const proj = daggers.projectiles[i];
    if (proj) renderDaggerProjectile(compositor, proj, ox, oy, profile, heresyTier);
  }
}

export function sampleDaggersFlourishToss(input: DaggersFlourishFxInput): DaggersFlourishTossSample {
  const t = input.elapsedMs;
  if (t < DAGGERS_FLOURISH_TOSS_START_MS || t > DAGGERS_FLOURISH_TOSS_END_MS) {
    return { active: false, x: input.tossOriginX, y: input.tossOriginY, angleRad: 0, apexGlintAlpha: 0 };
  }
  const u = clamp01((t - DAGGERS_FLOURISH_TOSS_START_MS) / (DAGGERS_FLOURISH_TOSS_END_MS - DAGGERS_FLOURISH_TOSS_START_MS));
  const apexDist = Math.abs(u - 0.5);
  return {
    active: true,
    x: input.tossOriginX + Math.sin(u * Math.PI) * 1.5 * input.facing,
    y: input.tossOriginY - 4 * u * (1 - u) * DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX,
    angleRad: -Math.PI * 0.5 + u * Math.PI * 5.0 * input.facing,
    apexGlintAlpha: apexDist < 0.22 ? clamp01(1 - apexDist / 0.22) : 0,
  };
}

export function sampleDaggersFlourishCrossSparks(input: DaggersFlourishFxInput): readonly DaggersCrossSparkSample[] {
  const relMs = input.elapsedMs - DAGGERS_FLOURISH_CROSS_MS;
  if (relMs < 0 || relMs > DAGGERS_FLOURISH_CROSS_SPARK_DUR_MS) return [];
  const u = clamp01(relMs / DAGGERS_FLOURISH_CROSS_SPARK_DUR_MS);
  const fade = clamp01(1 - u);
  if (fade <= 0.04) return [];

  const result: DaggersCrossSparkSample[] = [];
  const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
  const posU = easeOut(u); const prevRaw = Math.max(0, u - 0.14); const prevU = easeOut(prevRaw);
  for (let i = 0; i < DAGGERS_FLOURISH_SPARK_COUNT; i += 1) {
    const ang = -Math.PI * 0.88 + (i / (DAGGERS_FLOURISH_SPARK_COUNT - 1)) * Math.PI * 1.76;
    const spd = 22 + (i % 3) * 6.5 + (i % 2) * 3.5;
    const dx = Math.cos(ang) * spd * input.facing; const dy = Math.sin(ang) * spd;
    result.push({
      x: input.crossCenterX + dx * posU, y: input.crossCenterY + dy * posU + 8 * u * u,
      prevX: input.crossCenterX + dx * prevU, prevY: input.crossCenterY + dy * prevU + 8 * prevRaw * prevRaw,
      colorHex: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#e2e8f0' : '#f2c14e',
      glowHex: i % 3 === 2 ? '#f2c14e' : '#e2e8f0', alpha: fade,
    });
  }
  return result;
}

export function renderDaggersFlourishFx(compositor: DualBufferCompositor, input: DaggersFlourishFxInput, ox = 0, oy = 0): void {
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const toss = sampleDaggersFlourishToss(input);
  if (toss.active) {
    const gx = toPx(toss.x) + oxPx; const gy = toPx(toss.y) + oyPx;
    paintDaggerBlade(compositor, gx, gy, toss.angleRad, 1.0, false, false, 1.0, DEFAULT_HERO_VFX_PROFILE, null);
    if (toss.apexGlintAlpha > 0.04) {
      const ray = toSize(5.5 * toss.apexGlintAlpha, 2);
      compositor.drawLineAlpha(gx - ray, gy, gx + ray, gy, BLADE_HOT, toss.apexGlintAlpha);
      compositor.drawLineAlpha(gx, gy - ray, gx, gy + ray, BLADE_LIT, toss.apexGlintAlpha);
      compositor.drawQuantizedGlow(gx, gy, toSize(8), DAGGERS_BASE_PALETTE.bladeLitHex, 0.52 * toss.apexGlintAlpha, 2);
    }
  }
  const sparks = sampleDaggersFlourishCrossSparks(input);
  if (sparks.length === 0) return;

  // 2-pass #08070d ink backing so steel cross-check sparks pop crisply off dark armor
  for (let i = 0; i < sparks.length; i += 1) {
    const sp = sparks[i];
    if (!sp) continue;
    const sx = toPx(sp.x) + oxPx; const sy = toPx(sp.y) + oyPx;
    compositor.blendPixel(sx, sy + 1, INK_ABGR, sp.alpha * 0.92);
    compositor.blendPixel(sx + 1, sy, INK_ABGR, sp.alpha * 0.85);
    compositor.blendPixel(sx - 1, sy, INK_ABGR, sp.alpha * 0.85);
    compositor.blendPixel(sx, sy - 1, INK_ABGR, sp.alpha * 0.85);
  }
  for (let i = 0; i < sparks.length; i += 1) {
    const sp = sparks[i];
    if (!sp) continue;
    const sx = toPx(sp.x) + oxPx; const sy = toPx(sp.y) + oyPx;
    const col = hexToAbgr(sp.colorHex);
    if (i % 2 === 0) compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, col, sp.alpha);
    else compositor.blendPixel(sx, sy, col, sp.alpha);
  }
  const flashEnv = Math.sin(clamp01((input.elapsedMs - DAGGERS_FLOURISH_CROSS_MS) / 240) * Math.PI);
  if (flashEnv > 0.04) {
    const cx = toPx(input.crossCenterX) + oxPx; const cy = toPx(input.crossCenterY) + oyPx;
    const ray = toSize(5 * flashEnv, 2);
    compositor.drawLineAlpha(cx - ray, cy - ray, cx + ray, cy + ray, BLADE_HOT, flashEnv);
    compositor.drawLineAlpha(cx - ray, cy + ray, cx + ray, cy - ray, BLADE_LIT, flashEnv);
    compositor.drawQuantizedGlow(cx, cy, toSize(9), '#e2e8f0', 0.56 * flashEnv, 2);
  }
}
