import { DEFAULT_HERO_VFX_PROFILE } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, hexToAbgr, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import { type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianRimGlowRing, isHeresyActive, resolveHeresyRimAbgr } from './heresy_vfx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const TOME_BASE_PALETTE = {
  leatherDarkHex: '#1e1418',
  leatherMidHex: '#331e24',
  leatherLitHex: '#4a2c34',
  brassDarkHex: '#7c5829',
  brassMidHex: '#b8894c',
  brassLitHex: '#dfba78',
  parchmentDarkHex: '#d8cbb4',
  parchmentMidHex: '#f3ead8',
  parchmentLitHex: '#fbf6eb',
  pageInkHex: '#1c1917',
  sigilDarkHex: '#881337',
  sigilCoreHex: '#be123c',
  sigilGoldHex: '#fbbf24',
  sigilHotHex: '#fffbeb',
  sigilGlowHex: '#e11d48',
  inkHex: INK_CONTOUR_HEX,
} as const;

export const TOME_FORWARD_OFFSET_OPEN_PX = 4.6;
export const TOME_FORWARD_OFFSET_CRIT_PX = 4.6;
export const TOME_FORWARD_OFFSET_CLOSED_PX = 4.0;
export const TOME_FLOURISH_DURATION_MS = 2000;
export const TOME_FLOURISH_SNAP_MS = 560;
export const TOME_FLOURISH_DUST_END_MS = 1220;
export const TOME_FLOURISH_TUCK_HOLD_END_MS = 1520;
export const TOME_FLOURISH_EMBER_COUNT = 8;

const LEATHER_DARK = hexToAbgr(TOME_BASE_PALETTE.leatherDarkHex);
const LEATHER_MID = hexToAbgr(TOME_BASE_PALETTE.leatherMidHex);
const LEATHER_LIT = hexToAbgr(TOME_BASE_PALETTE.leatherLitHex);
const BRASS_DARK = hexToAbgr(TOME_BASE_PALETTE.brassDarkHex);
const BRASS_MID = hexToAbgr(TOME_BASE_PALETTE.brassMidHex);
const BRASS_LIT = hexToAbgr(TOME_BASE_PALETTE.brassLitHex);
const PAGE_DARK = hexToAbgr(TOME_BASE_PALETTE.parchmentDarkHex);
const PAGE_MID = hexToAbgr(TOME_BASE_PALETTE.parchmentMidHex);
const PAGE_LIT = hexToAbgr(TOME_BASE_PALETTE.parchmentLitHex);
const PAGE_INK = hexToAbgr(TOME_BASE_PALETTE.pageInkHex);
const SIGIL_CORE = hexToAbgr(TOME_BASE_PALETTE.sigilCoreHex);
const OVERDRIVE_RIM = hexToAbgr('#48d6ff');
const OVERDRIVE_CORE = hexToAbgr('#f8fafc');
const BACKLASH_CRIMSON = hexToAbgr('#dc2626');
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type TomeBookState = 'open' | 'closed' | 'back_holster';

export interface TomeGrimoireVisual {
  readonly x: number; readonly y: number; readonly hoverLiftPx: number;
  readonly state: TomeBookState; readonly pageFrame: number; readonly flutterActive: boolean;
  readonly glowIntensity: number; readonly isCritOverdrive: boolean; readonly isBacklashFlare: boolean;
  readonly flatLayT?: number | undefined;
  readonly closeT?: number | undefined;
}
export interface TomeWeaponRenderOptions {
  readonly sockets: SkeletonSockets; readonly facing: FacingDirection; readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster'; readonly grimoire?: TomeGrimoireVisual | null | undefined;
  readonly customOriginX?: number | undefined; readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined; readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined; readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined;
}
export interface TomeFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number;
  readonly bookX: number; readonly bookY: number; readonly facing: FacingDirection;
}
export interface TomeDustPuffSample {
  readonly x: number; readonly y: number; readonly sizePx: number; readonly colorHex: string; readonly alpha: number;
}
export interface TomeGoldenEmberSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Native 640x360 dark-leather & burnished-brass grimoire with warm-ivory pages and 1px dark-ink scribbles
export function rasterizeTomeState(
  state: TomeBookState,
  pageFrame = 0,
  scale = 1,
  isCritOverdrive = false,
  isBacklashFlare = false,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const f = ((Math.floor(pageFrame) % 4) + 4) % 4;
  if (state === 'closed' || state === 'back_holster') {
    const tilt = state === 'back_holster' ? -0.32 : -0.18;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    plotWeaponRotRect(c, s, -5.0, 4.6, -6.0, 6.0, LEATHER_DARK, scale);
    plotWeaponRotRect(c, s, -4.3, 3.4, -5.2, 5.2, LEATHER_MID, scale);
    plotWeaponRotRect(c, s, -4.5, -3.1, -5.3, 5.3, LEATHER_LIT, scale);
    plotWeaponRotRect(c, s, 3.1, 4.5, -5.0, 5.0, PAGE_DARK, scale);
    plotWeaponRotRect(c, s, 3.5, 4.2, -4.4, 4.4, PAGE_MID, scale);
    plotWeaponRotRect(c, s, -4.7, -3.2, -5.7, -4.4, BRASS_MID, scale);
    plotWeaponRotRect(c, s, -4.7, -3.2, 4.4, 5.7, BRASS_DARK, scale);
    plotWeaponRotRect(c, s, 1.9, 3.3, -5.6, -4.4, BRASS_LIT, scale);
    plotWeaponRotRect(c, s, 1.9, 3.3, 4.4, 5.6, BRASS_DARK, scale);
    plotWeaponRotRect(c, s, -4.5, -3.0, -0.5, 0.5, BRASS_MID, scale);
    plotWeaponRotRect(c, s, -1.0, 1.2, -1.1, 1.1, BRASS_MID, scale);
    plotWeaponRotRect(c, s, -0.3, 0.5, -0.4, 0.4, isHeresyActive(heresyTier) ? resolveHeresyRimAbgr(heresyTier) : SIGIL_CORE, scale);
    return;
  }

  const c = Math.cos(-0.12);
  const s = Math.sin(-0.12);
  const hOn = isHeresyActive(heresyTier);
  const marginAccent = isBacklashFlare ? BACKLASH_CRIMSON : hOn ? resolveHeresyRimAbgr(heresyTier) : isCritOverdrive ? OVERDRIVE_RIM : SIGIL_CORE;
  const marginGold = isBacklashFlare ? BACKLASH_CRIMSON : hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : isCritOverdrive ? OVERDRIVE_CORE : BRASS_MID;

  plotWeaponRotRect(c, s, -7.4, 7.4, -1.5, 4.3, LEATHER_DARK, scale);
  plotWeaponRotRect(c, s, -6.9, -0.7, -0.9, 3.6, LEATHER_MID, scale);
  plotWeaponRotRect(c, s, 0.7, 6.9, -0.9, 3.6, LEATHER_MID, scale);
  plotWeaponRotRect(c, s, 5.8, 6.9, -0.9, 3.5, LEATHER_LIT, scale);

  plotWeaponRotRect(c, s, -7.4, -6.1, 2.9, 4.2, BRASS_DARK, scale);
  plotWeaponRotRect(c, s, 6.1, 7.4, 2.9, 4.2, BRASS_MID, scale);
  plotWeaponRotRect(c, s, -7.4, -6.2, -1.5, -0.4, BRASS_MID, scale);
  plotWeaponRotRect(c, s, 6.2, 7.4, -1.5, -0.4, BRASS_LIT, scale);
  plotWeaponRotRect(c, s, -0.8, 0.8, 2.7, 4.3, BRASS_MID, scale);

  plotWeaponRotRect(c, s, -6.5, -0.5, -3.7, 2.4, PAGE_DARK, scale);
  plotWeaponRotRect(c, s, -6.2, -0.6, -3.6, 1.7, PAGE_MID, scale);
  plotWeaponRotRect(c, s, -6.0, -0.9, -3.6, -2.8, PAGE_LIT, scale);
  plotWeaponRotRect(c, s, 0.5, 6.5, -3.7, 2.4, PAGE_DARK, scale);
  plotWeaponRotRect(c, s, 0.6, 6.2, -3.6, 1.7, PAGE_MID, scale);
  plotWeaponRotRect(c, s, 0.9, 6.0, -3.6, -2.8, PAGE_LIT, scale);
  plotWeaponRotRect(c, s, -0.45, 0.45, -3.3, 2.8, LEATHER_DARK, scale, false);

  plotWeaponRotRect(c, s, -3.8, -1.3, -2.65, -2.5, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, -5.4, -1.4, -1.05, -0.9, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, -4.9, -1.8, 0.55, 0.7, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, 1.3, 3.8, -2.65, -2.5, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, 1.4, 5.4, -1.05, -0.9, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, 1.8, 4.9, 0.55, 0.7, PAGE_INK, scale, false);

  plotWeaponRotRect(c, s, -5.5, -4.7, -2.85, -2.15, marginAccent, scale, false);
  plotWeaponRotRect(c, s, 4.7, 5.5, -2.85, -2.15, marginGold, scale, false);

  if (f === 0) {
    plotWeaponRotRect(c, s, 0.9, 5.0, -4.5, -3.3, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 1.7, 4.2, -4.0, -3.65, PAGE_INK, scale, false);
  } else if (f === 1) {
    plotWeaponRotRect(c, s, -0.4, 1.5, -5.8, -3.0, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 0.1, 0.9, -5.0, -3.5, PAGE_DARK, scale, false);
  } else if (f === 2) {
    plotWeaponRotRect(c, s, -4.6, -0.8, -5.1, -3.3, PAGE_MID, scale);
    plotWeaponRotRect(c, s, -3.8, -1.5, -4.3, -3.9, PAGE_INK, scale, false);
  } else {
    plotWeaponRotRect(c, s, -5.4, -1.8, -4.0, -3.2, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 2.2, 5.4, -4.0, -3.2, PAGE_MID, scale);
  }
}

export function rasterizeClosingTome(
  closeT: number, pageFrame = 0, scale = 1, heresyTier: HeresyVisualTier = 'none',
): void {
  const ct = clamp01(closeT);
  if (ct <= 0.04) { rasterizeTomeState('open', pageFrame, scale, true, false, heresyTier); return; }
  if (ct >= 0.96) { rasterizeTomeState('closed', 0, scale, true, false, heresyTier); return; }
  const tilt = -0.12 - 0.06 * ct;
  const c = Math.cos(tilt); const s = Math.sin(tilt);
  const hw = 7.4 - 2.6 * ct;
  const topY = -1.5 - 4.3 * ct;
  const botY = 4.3 + 1.5 * ct;
  const hOn = isHeresyActive(heresyTier);
  const accent = hOn ? resolveHeresyRimAbgr(heresyTier) : SIGIL_CORE;
  plotWeaponRotRect(c, s, -hw, hw, topY, botY, LEATHER_DARK, scale);
  plotWeaponRotRect(c, s, -hw + 0.6, hw - 0.6, topY + 0.6, botY - 0.6, LEATHER_MID, scale);
  const pageHalfW = Math.max(0.9, (6.4 - 5.2 * ct));
  plotWeaponRotRect(c, s, -pageHalfW, pageHalfW, topY + 0.4, botY - 1.2, PAGE_DARK, scale);
  plotWeaponRotRect(c, s, -pageHalfW + 0.4, pageHalfW - 0.4, topY + 0.6, botY - 1.6, PAGE_MID, scale);
  plotWeaponRotRect(c, s, -0.5, 0.5, topY + 0.3, botY - 0.3, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : LEATHER_DARK, scale, false);
  plotWeaponRotRect(c, s, -hw, -hw + 1.3, topY, topY + 1.2, BRASS_MID, scale);
  plotWeaponRotRect(c, s, hw - 1.3, hw, topY, topY + 1.2, BRASS_LIT, scale);
  plotWeaponRotRect(c, s, -hw, -hw + 1.3, botY - 1.2, botY, BRASS_DARK, scale);
  plotWeaponRotRect(c, s, hw - 1.3, hw, botY - 1.2, botY, BRASS_DARK, scale);
  if (ct >= 0.42) plotWeaponRotRect(c, s, -0.6, 0.6, (topY + botY) * 0.5 - 1.2, (topY + botY) * 0.5 + 1.2, accent, scale, false);
}

export function rasterizeFlatClosedTome(flatT = 1, scale = 1): void {
  const f = clamp01(flatT);
  if (f <= 0.04) {
    rasterizeTomeState('closed', 0, scale, false, false);
    return;
  }
  const tilt = -0.18 * (1 - f);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const hw = 4.8 + 1.6 * f;
  const hh = 6.0 - 3.7 * f;
  plotWeaponRotRect(c, s, -hw, hw, -hh, hh, LEATHER_DARK, scale);
  plotWeaponRotRect(c, s, -hw + 0.5, hw - 0.5, -hh + 0.4, -0.35 * f + (1 - f) * (hh - 0.6), LEATHER_MID, scale);
  plotWeaponRotRect(c, s, -hw + 0.7, hw - 0.7, -hh + 0.4, -hh + 1.2, LEATHER_LIT, scale);
  plotWeaponRotRect(c, s, -hw + 0.7, hw - 0.6, -0.25 * f, Math.max(0.2, hh - 0.8), PAGE_DARK, scale);
  plotWeaponRotRect(c, s, -hw + 1.0, hw - 0.9, -0.05 * f, Math.max(0.1, hh - 1.2), PAGE_MID, scale);
  plotWeaponRotRect(c, s, -hw + 1.1, hw - 1.1, 0.4 * f, 0.65 * f, PAGE_INK, scale, false);
  plotWeaponRotRect(c, s, -hw, -hw + 1.5, -hh, -hh + 1.2, BRASS_MID, scale);
  plotWeaponRotRect(c, s, hw - 1.5, hw, -hh, -hh + 1.2, BRASS_LIT, scale);
  plotWeaponRotRect(c, s, -hw, -hw + 1.4, hh - 1.1, hh, BRASS_DARK, scale);
  plotWeaponRotRect(c, s, hw - 1.4, hw, hh - 1.1, hh, BRASS_DARK, scale);
  plotWeaponRotRect(c, s, -0.9, 0.9, -hh + 0.2, hh - 0.2, BRASS_MID, scale);
  plotWeaponRotRect(c, s, -0.4, 0.4, -0.4, 0.4, SIGIL_CORE, scale);
}

export function renderTomeWeapon(
  compositor: DualBufferCompositor,
  options: TomeWeaponRenderOptions,
): void {
  const oxPx = toPx(options.offsetX ?? 0);
  const oyPx = toPx(options.offsetY ?? 0);
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;

  const hitFlash = options.hitFlashHex ?? null;
  const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;
  const glowMixHex = options.glowMixHex ?? null;
  const glowMixAmount = options.glowMixAmount ?? 0;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x - 2 * options.facing + sway;
    const hy = holster.y + 4 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    rasterizeTomeState('back_holster', 0, BACK_HOLSTER_SCALE, false, false);
    flushWeaponBuffer(
      compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS,
      hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
    );
    return;
  }

  const grimoire = options.grimoire ?? null;
  const handOff = options.sockets.hand_off;
  const originX = options.customOriginX ?? grimoire?.x ?? (handOff.x + TOME_FORWARD_OFFSET_OPEN_PX * options.facing);
  const originY = options.customOriginY ?? grimoire?.y ?? (handOff.y - 2.5);
  const bookState: TomeBookState = grimoire?.state ?? 'open';
  const pageFrame = grimoire?.pageFrame ?? 0;
  const overdrive = grimoire?.isCritOverdrive === true || options.isCritOverdrive === true;
  const backlash = grimoire?.isBacklashFlare === true;

  const hTier: HeresyVisualTier = options.heresyTier ?? 'none';
  resetWeaponBuffer();
  const flatLayT = grimoire?.flatLayT ?? 0;
  const closeT = grimoire?.closeT ?? 0;
  if (bookState === 'closed' && flatLayT > 0.04) {
    rasterizeFlatClosedTome(flatLayT, 1.0);
  } else if (closeT > 0.04 && closeT < 0.96) {
    rasterizeClosingTome(closeT, pageFrame, 1.0, hTier);
  } else {
    rasterizeTomeState(bookState, pageFrame, 1.0, overdrive, backlash, hTier);
  }
  flushWeaponBuffer(
    compositor, toPx(originX) + oxPx, toPx(originY) + oyPx, options.facing, options.biomeRimHex, 1.0,
    hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
  );

  if (!ghostTint && opacity > 0.45 && bookState === 'open') {
    const glowInt = grimoire?.glowIntensity ?? 0.22;
    if (isHeresyActive(hTier) && !backlash) {
      drawObsidianRimGlowRing(compositor, toPx(originX) + oxPx, toPx(originY - 3) + oyPx, 3, toSize(overdrive ? 11 : 8), hTier, Math.max(0.32, glowInt) * opacity);
    } else {
      const glowHex = backlash
        ? '#dc2626'
        : overdrive
          ? DEFAULT_HERO_VFX_PROFILE.critGlow
          : TOME_BASE_PALETTE.sigilGlowHex;
      compositor.drawQuantizedGlow(
        toPx(originX) + oxPx, toPx(originY - 3) + oyPx, toSize(overdrive ? 10 : 7), glowHex, glowInt * opacity, overdrive ? 3 : 2,
      );
    }
  }
}

export function sampleTomeBookSnapDust(input: TomeFlourishFxInput): readonly TomeDustPuffSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < TOME_FLOURISH_SNAP_MS || elapsed > TOME_FLOURISH_DUST_END_MS) return [];
  const u = clamp01((elapsed - TOME_FLOURISH_SNAP_MS) / (TOME_FLOURISH_DUST_END_MS - TOME_FLOURISH_SNAP_MS));
  const fade = clamp01(1 - u * u);
  if (fade <= 0.04) return [];

  const colors = ['#fbf6eb', '#f3ead8', '#d8cbb4', '#c8b494'] as const;
  const result: TomeDustPuffSample[] = [];
  for (let i = 0; i < 12; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const lane = Math.floor(i / 2);
    const spreadX = side * (6 + lane * 3.6) * (0.35 + 0.65 * Math.sin(u * Math.PI * 0.5)) * input.facing;
    const driftY = -2 - (lane % 3) * 3.8 - u * (7 + lane * 1.5);
    result.push({
      x: input.bookX + spreadX,
      y: input.bookY + driftY,
      sizePx: u < 0.55 && i < 8 ? 3 : 2,
      colorHex: colors[i % colors.length] ?? '#f3ead8',
      alpha: clamp01(fade * (i < 8 ? 1.0 : 0.84)),
    });
  }
  return result;
}

export function sampleTomeBookSnapEmbers(input: TomeFlourishFxInput): readonly TomeGoldenEmberSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < TOME_FLOURISH_SNAP_MS || elapsed > TOME_FLOURISH_DUST_END_MS) return [];
  const u = clamp01((elapsed - TOME_FLOURISH_SNAP_MS) / (TOME_FLOURISH_DUST_END_MS - TOME_FLOURISH_SNAP_MS));
  const fade = clamp01(1 - u);
  if (fade <= 0.04) return [];

  const prevU = Math.max(0, u - 0.11);
  const result: TomeGoldenEmberSample[] = [];
  for (let i = 0; i < TOME_FLOURISH_EMBER_COUNT; i += 1) {
    const ang = -Math.PI * 0.88 + (i / Math.max(1, TOME_FLOURISH_EMBER_COUNT - 1)) * Math.PI * 0.76;
    const spd = 16 + (i % 3) * 5.2 + i * 1.4;
    const sway = (t: number) => Math.sin(t * 7.5 + i * 1.4) * 2.6;
    const x = input.bookX + (Math.cos(ang) * spd * u + sway(u)) * input.facing;
    const y = input.bookY + Math.sin(ang) * spd * u - u * 10;
    const prevX = input.bookX + (Math.cos(ang) * spd * prevU + sway(prevU)) * input.facing;
    const prevY = input.bookY + Math.sin(ang) * spd * prevU - prevU * 10;
    result.push({
      x,
      y,
      prevX,
      prevY,
      colorHex: u < 0.35 ? '#fffbeb' : i % 2 === 0 ? '#fbbf24' : '#f59e0b',
      glowHex: '#fbbf24',
      alpha: clamp01(fade * (i % 2 === 0 ? 1.0 : 0.92)),
    });
  }
  return result;
}

export function renderTomeFlourishFx(
  compositor: DualBufferCompositor,
  input: TomeFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : TOME_FLOURISH_DURATION_MS);
  if (elapsed < TOME_FLOURISH_SNAP_MS || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const dust = sampleTomeBookSnapDust(input);
  for (let i = 0; i < dust.length; i += 1) {
    const d = dust[i];
    if (!d) continue;
    const sx = toPx(d.x) + oxPx;
    const sy = toPx(d.y) + oyPx;
    const sz = d.sizePx >= 3 ? toSize(d.sizePx) : d.sizePx;
    compositor.blendPixel(sx, sy + sz, INK_ABGR, d.alpha * 0.45);
    compositor.fillRectAlpha(sx - (sz >> 1), sy - (sz >> 1), sz, sz, hexToAbgr(d.colorHex), d.alpha);
  }

  const embers = sampleTomeBookSnapEmbers(input);
  for (let i = 0; i < embers.length; i += 1) {
    const em = embers[i];
    if (!em) continue;
    const sx = toPx(em.x) + oxPx;
    const sy = toPx(em.y) + oyPx;
    compositor.blendPixel(sx, sy + 1, INK_ABGR, em.alpha * 0.85);
    if (em.alpha > 0.28) {
      compositor.drawLineAlpha(toPx(em.prevX) + oxPx, toPx(em.prevY) + oyPx, sx, sy, hexToAbgr(em.colorHex), em.alpha);
    } else {
      compositor.blendPixel(sx, sy, hexToAbgr(em.colorHex), em.alpha);
    }
    compositor.drawQuantizedGlow(sx, sy, toSize(5), em.glowHex, 0.36 * em.alpha, 2);
  }

  if (elapsed <= TOME_FLOURISH_SNAP_MS + 90) {
    const p = clamp01((elapsed - TOME_FLOURISH_SNAP_MS) / 90);
    renderControlledFinisherGlint(compositor, input.bookX, input.bookY - 2, p, offsetX, offsetY, '#fbbf24');
  }
}
