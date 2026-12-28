import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const TOME_BASE_PALETTE = {
  leatherDarkHex: '#25171d',
  leatherMidHex: '#3f242c',
  leatherLitHex: '#633841',
  brassDarkHex: '#8a652d',
  brassMidHex: '#d4a346',
  brassLitHex: '#f6d887',
  parchmentDarkHex: '#c8b494',
  parchmentMidHex: '#eadbc0',
  parchmentLitHex: '#faf2e1',
  sigilDarkHex: '#881337',
  sigilCoreHex: '#be123c',
  sigilGoldHex: '#fbbf24',
  sigilHotHex: '#fffbeb',
  sigilGlowHex: '#e11d48',
  inkHex: INK_CONTOUR_HEX,
} as const;

export const TOME_NORMAL_SEAL_DIAMETER_PX = 26;
export const TOME_FLANK_SEAL_DIAMETER_PX = 24;
export const TOME_GRAND_MANDALA_DIAMETER_PX = 38;
export const TOME_NORMAL_PARCHMENT_STRIP_COUNT = 4;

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
const SIGIL_CORE = hexToAbgr(TOME_BASE_PALETTE.sigilCoreHex);
const SIGIL_GOLD = hexToAbgr(TOME_BASE_PALETTE.sigilGoldHex);
const OVERDRIVE_RIM = hexToAbgr('#48d6ff');
const OVERDRIVE_CORE = hexToAbgr('#f8fafc');
const BACKLASH_DARK = hexToAbgr('#1a0812');
const BACKLASH_CRIMSON = hexToAbgr('#dc2626');
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type TomeBookState = 'open' | 'closed' | 'back_holster';
export type TomeSealKind = 'tome_normal_seal' | 'tome_flank_seal' | 'tome_graze_seal' | 'tome_whiff_seal';

export interface TomeGrimoireVisual {
  readonly x: number; readonly y: number; readonly hoverLiftPx: number;
  readonly state: TomeBookState; readonly pageFrame: number; readonly flutterActive: boolean;
  readonly glowIntensity: number; readonly isCritOverdrive: boolean; readonly isBacklashFlare: boolean;
}
export interface TomeSealVisual {
  readonly kind: TomeSealKind; readonly x: number; readonly y: number; readonly angleRad: number;
  readonly progress: number; readonly diameterPx: number; readonly spinRad: number;
  readonly isCritOverdrive: boolean; readonly flankSide?: -1 | 1 | undefined;
}
export interface TomeParchmentStripVisual {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly angleRad: number; readonly progress: number; readonly alpha: number; readonly isCritOverdrive: boolean;
}
export interface TomeMandalaVisual {
  readonly x: number; readonly y: number; readonly startY: number; readonly targetY: number;
  readonly diameterPx: number; readonly phase: 'bloom' | 'slam';
  readonly progress: number; readonly spinRad: number; readonly isCritOverdrive: boolean;
}
export interface TomeImpactBurstVisual {
  readonly x: number; readonly y: number; readonly progress: number;
  readonly radiusPx: number; readonly isCritOverdrive: boolean;
}
export interface TomeSceneSnapshot {
  readonly grimoire: TomeGrimoireVisual | null; readonly seals: readonly TomeSealVisual[];
  readonly parchmentStrips: readonly TomeParchmentStripVisual[];
  readonly mandala: TomeMandalaVisual | null; readonly impactBursts: readonly TomeImpactBurstVisual[];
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

export function rasterizeTomeState(
  state: TomeBookState,
  pageFrame = 0,
  scale = 1,
  isCritOverdrive = false,
  isBacklashFlare = false,
): void {
  const f = ((Math.floor(pageFrame) % 4) + 4) % 4;
  if (state === 'closed' || state === 'back_holster') {
    const tilt = state === 'back_holster' ? -0.32 : -0.18;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    plotWeaponRotRect(c, s, -5.2, 4.8, -6.2, 6.2, LEATHER_DARK, scale);
    plotWeaponRotRect(c, s, -4.4, 3.6, -5.4, 5.4, LEATHER_MID, scale);
    plotWeaponRotRect(c, s, -4.6, -2.6, -5.6, 5.6, LEATHER_LIT, scale);
    plotWeaponRotRect(c, s, 3.3, 4.8, -5.2, 5.2, PAGE_DARK, scale);
    plotWeaponRotRect(c, s, 3.7, 4.5, -4.6, 4.6, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, -4.8, -2.8, -5.9, -4.1, BRASS_MID, scale);
    plotWeaponRotRect(c, s, -4.8, -2.8, 4.1, 5.9, BRASS_MID, scale);
    plotWeaponRotRect(c, s, 1.8, 3.6, -5.8, -4.1, BRASS_LIT, scale);
    plotWeaponRotRect(c, s, 1.8, 3.6, 4.1, 5.8, BRASS_DARK, scale);
    plotWeaponRotRect(c, s, -1.2, 1.6, -1.5, 1.5, BRASS_LIT, scale);
    plotWeaponRotRect(c, s, -0.5, 0.9, -0.8, 0.8, SIGIL_CORE, scale);
    return;
  }

  const c = Math.cos(-0.14);
  const s = Math.sin(-0.14);
  const sigilMain = isBacklashFlare ? BACKLASH_CRIMSON : isCritOverdrive ? OVERDRIVE_RIM : SIGIL_CORE;
  const sigilHot = isBacklashFlare ? BACKLASH_DARK : isCritOverdrive ? OVERDRIVE_CORE : SIGIL_GOLD;

  // Heavy dark-leather open outer covers with brass corner clasps
  plotWeaponRotRect(c, s, -7.8, 7.8, -1.8, 4.6, LEATHER_DARK, scale);
  plotWeaponRotRect(c, s, -7.2, -0.8, -1.2, 3.8, LEATHER_MID, scale);
  plotWeaponRotRect(c, s, 0.8, 7.2, -1.2, 3.8, LEATHER_LIT, scale);
  plotWeaponRotRect(c, s, -7.8, -5.9, 2.5, 4.5, BRASS_DARK, scale);
  plotWeaponRotRect(c, s, 5.9, 7.8, 2.5, 4.5, BRASS_LIT, scale);
  plotWeaponRotRect(c, s, -7.8, -6.1, -1.8, -0.3, BRASS_MID, scale);
  plotWeaponRotRect(c, s, 6.1, 7.8, -1.8, -0.3, BRASS_LIT, scale);

  plotWeaponRotRect(c, s, -6.6, -0.6, -3.5, 2.4, PAGE_DARK, scale);
  plotWeaponRotRect(c, s, -6.2, -0.9, -3.2, 1.8, PAGE_MID, scale);
  plotWeaponRotRect(c, s, 0.6, 6.6, -3.5, 2.4, PAGE_MID, scale);
  plotWeaponRotRect(c, s, 0.9, 6.2, -3.2, 1.8, PAGE_LIT, scale);
  plotWeaponRotRect(c, s, -0.8, 0.8, -2.6, 3.4, LEATHER_DARK, scale);

  plotWeaponRotRect(c, s, -5.0, -2.0, -2.2, -1.1, sigilMain, scale);
  plotWeaponRotRect(c, s, -4.6, -2.4, -0.4, 0.6, sigilHot, scale);
  plotWeaponRotRect(c, s, 2.0, 5.2, -2.2, -1.1, sigilMain, scale);
  plotWeaponRotRect(c, s, 2.4, 4.8, -0.4, 0.6, sigilHot, scale);

  // 12 FPS fluttering leaf fanning cleanly across the open spine
  if (f === 0) {
    plotWeaponRotRect(c, s, 1.2, 5.4, -4.8, -2.8, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 2.2, 4.4, -4.3, -3.4, sigilHot, scale);
  } else if (f === 1) {
    plotWeaponRotRect(c, s, -0.6, 2.0, -6.4, -2.4, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 0.0, 1.2, -5.4, -3.4, sigilMain, scale);
  } else if (f === 2) {
    plotWeaponRotRect(c, s, -4.8, -0.8, -5.6, -2.8, PAGE_MID, scale);
    plotWeaponRotRect(c, s, -3.6, -1.6, -4.8, -3.6, sigilHot, scale);
  } else {
    plotWeaponRotRect(c, s, -5.6, -1.8, -4.2, -2.6, PAGE_LIT, scale);
    plotWeaponRotRect(c, s, 2.6, 5.8, -4.1, -2.8, PAGE_MID, scale);
  }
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
  const originX = options.customOriginX ?? grimoire?.x ?? (handOff.x + 2.5 * options.facing);
  const originY = options.customOriginY ?? grimoire?.y ?? (handOff.y - 2.5);
  const bookState: TomeBookState = grimoire?.state ?? 'open';
  const pageFrame = grimoire?.pageFrame ?? 0;
  const overdrive = grimoire?.isCritOverdrive === true || options.isCritOverdrive === true;
  const backlash = grimoire?.isBacklashFlare === true;

  resetWeaponBuffer();
  rasterizeTomeState(bookState, pageFrame, 1.0, overdrive, backlash);
  flushWeaponBuffer(
    compositor, toPx(originX) + oxPx, toPx(originY) + oyPx, options.facing, options.biomeRimHex, 1.0,
    hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
  );

  if (!ghostTint && opacity > 0.45 && bookState === 'open') {
    const glowInt = grimoire?.glowIntensity ?? 0.36;
    const glowHex = backlash
      ? '#dc2626'
      : overdrive
        ? DEFAULT_HERO_VFX_PROFILE.critGlow
        : TOME_BASE_PALETTE.sigilGlowHex;
    compositor.drawQuantizedGlow(
      toPx(originX) + oxPx, toPx(originY - 3) + oyPx, toSize(overdrive ? 11 : 8), glowHex, glowInt * opacity, overdrive ? 3 : 2,
    );
  }
}

function drawInkBackedRing(
  compositor: DualBufferCompositor,
  cx: number,
  cy: number,
  radius: number,
  steps: number,
  colorAbgr: number,
  alpha: number,
  tickAbgr: number,
  spinRad: number,
  tickEvery: number,
): void {
  const safeR = Math.max(2, radius);
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const px = snapPx(cx + Math.cos(a) * safeR);
    const py = snapPx(cy + Math.sin(a) * safeR);
    compositor.blendPixel(px, py + 1, INK_ABGR, alpha * 0.92);
    compositor.blendPixel(px + 1, py, INK_ABGR, alpha * 0.65);
  }
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const px = snapPx(cx + Math.cos(a) * safeR);
    const py = snapPx(cy + Math.sin(a) * safeR);
    const isTick = tickEvery > 0 && i % tickEvery === 0;
    compositor.blendPixel(px, py, isTick ? tickAbgr : colorAbgr, alpha);
    if (isTick) {
      const tx = snapPx(cx + Math.cos(a) * (safeR + 1.4));
      const ty = snapPx(cy + Math.sin(a) * (safeR + 1.4));
      compositor.blendPixel(tx, ty + 1, INK_ABGR, alpha * 0.85);
      compositor.blendPixel(tx, ty, tickAbgr, alpha);
    }
  }
}

function drawInscribedPolygon(
  compositor: DualBufferCompositor,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  spinRad: number,
  colorAbgr: number,
  alpha: number,
): void {
  for (let i = 0; i < sides; i += 1) {
    const a0 = spinRad + (i / sides) * Math.PI * 2;
    const a1 = spinRad + ((i + 1) / sides) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * radius;
    const y0 = cy + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius;
    const y1 = cy + Math.sin(a1) * radius;
    compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, alpha * 0.78);
    compositor.drawLineAlpha(x0, y0, x1, y1, colorAbgr, alpha);
  }
}

export function renderTomeSeal(
  compositor: DualBufferCompositor,
  seal: TomeSealVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const cx = toPx(seal.x) + toPx(ox);
  const cy = toPx(seal.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, seal.isCritOverdrive ? 'hero_overdrive' : 'base');

  if (seal.kind === 'tome_whiff_seal') {
    const fade = clamp01(1 - seal.progress * 0.78);
    const outerR = Math.max(5, seal.diameterPx * 0.36 * RENDER_SCALE);
    const wobble = Math.sin(seal.progress * 18) * 1.6 * RENDER_SCALE;
    drawInkBackedRing(
      compositor, cx + wobble, cy, outerR, 22,
      hexToAbgr('#736c82'), fade * 0.88, hexToAbgr('#b4aec2'), seal.spinRad, 6,
    );
    drawInscribedPolygon(compositor, cx, cy, outerR * 0.55, 4, -seal.spinRad, hexToAbgr('#9b93a8'), fade * 0.72);
    compositor.drawQuantizedGlow(cx, cy, outerR + toSize(3), TOME_BASE_PALETTE.sigilGlowHex, 0.16 * fade, 2);
    return;
  }

  const overdrive = seal.isCritOverdrive;
  const outerCol = hexToAbgr(overdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
  const innerCol = hexToAbgr(overdrive ? '#f8fafc' : TOME_BASE_PALETTE.sigilGoldHex);
  const hotCol = hexToAbgr(overdrive ? '#ffffff' : TOME_BASE_PALETTE.sigilHotHex);
  const glowHex = overdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGlowHex;

  const isGraze = seal.kind === 'tome_graze_seal';
  const flicker = isGraze && seal.progress > 0.6 ? 0.76 : 1;
  const outerR = Math.max(10, (seal.diameterPx * 0.5 - 1) * RENDER_SCALE);
  const innerR = Math.max(6, outerR * 0.64);
  const outerSteps = Math.max(36, snapPx(outerR * 3.2));
  const innerSteps = Math.max(24, snapPx(innerR * 3.0));

  drawInkBackedRing(compositor, cx, cy, outerR, outerSteps, outerCol, flicker, innerCol, seal.spinRad, Math.max(3, Math.floor(outerSteps / 8)));
  drawInkBackedRing(compositor, cx, cy, innerR, innerSteps, innerCol, flicker, hotCol, -seal.spinRad * 1.45, Math.max(3, Math.floor(innerSteps / 4)));
  drawInscribedPolygon(compositor, cx, cy, innerR - 0.5, 4, -seal.spinRad * 1.15, overdrive ? hotCol : outerCol, flicker);
  drawInscribedPolygon(compositor, cx, cy, innerR * 0.62, 4, seal.spinRad * 0.85 + Math.PI * 0.25, innerCol, flicker * 0.92);

  compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, INK_ABGR, 0.85 * flicker);
  compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, innerCol, flicker);
  compositor.blendPixel(cx, cy, hotCol, flicker);
  compositor.drawQuantizedGlow(cx, cy, outerR + toSize(5), glowHex, (overdrive ? 0.52 : 0.42) * flicker, 3);
}

export function renderTomeParchmentStrip(
  compositor: DualBufferCompositor,
  strip: TomeParchmentStripVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const alpha = clamp01(strip.alpha);
  if (alpha <= 0.04) return;
  const sx = toPx(strip.x) + toPx(ox);
  const sy = toPx(strip.y) + toPx(oy);
  const cosA = Math.cos(strip.angleRad);
  const sinA = Math.sin(strip.angleRad);
  const halfLen = 3.2 * RENDER_SCALE;
  const x0 = sx - cosA * halfLen;
  const y0 = sy - sinA * halfLen;
  const x1 = sx + cosA * halfLen;
  const y1 = sy + sinA * halfLen;
  const perpX = -sinA;
  const perpY = cosA;

  const pal = resolveSlashPalette(profile, strip.isCritOverdrive ? 'hero_overdrive' : 'base');
  const inkGlyph = hexToAbgr(strip.isCritOverdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
  const glowHex = strip.isCritOverdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGoldHex;

  compositor.drawLineAlpha(x0 + perpX, y0 + perpY + 1, x1 + perpX, y1 + perpY + 1, INK_ABGR, alpha * 0.88);
  compositor.drawLineAlpha(x0, y0, x1, y1, PAGE_LIT, alpha);
  compositor.drawLineAlpha(x0 + perpX, y0 + perpY, x1 + perpX, y1 + perpY, PAGE_MID, alpha * 0.92);
  compositor.blendPixel(sx, sy, inkGlyph, alpha);
  compositor.drawQuantizedGlow(sx, sy, toSize(5), glowHex, 0.28 * alpha, 2);
}

export function renderTomeMandala(
  compositor: DualBufferCompositor,
  mandala: TomeMandalaVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(mandala.progress);
  const fade = mandala.phase === 'bloom' ? 1 : p < 0.28 ? 1 : clamp01(1 - (p - 0.28) / 0.72);
  if (fade <= 0.04) return;

  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const cx = toPx(mandala.x) + oxPx;
  const cy = toPx(mandala.y) + oyPx;
  const pal = resolveSlashPalette(profile, mandala.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hexToAbgr(pal.rimHex);
  const midCol = hexToAbgr(pal.midHex);
  const coreCol = hexToAbgr('#ffffff');
  const goldCol = hexToAbgr(pal.glintHex);

  const scale = mandala.phase === 'bloom' ? 0.44 + 0.56 * Math.sin(p * Math.PI * 0.5) : 1 + p * 0.14;
  const outerR = Math.max(9, (mandala.diameterPx * 0.5 - 1) * scale * RENDER_SCALE);
  const midR = Math.max(6, outerR * 0.72);
  const innerR = Math.max(4, outerR * 0.4);

  if (mandala.phase === 'slam' && p < 0.55) {
    const streakAlpha = fade * (1 - p / 0.55);
    const topY = toPx(mandala.startY) + oyPx;
    const lane = toSize(4);
    compositor.drawLineAlpha(cx - lane, topY, cx - lane, cy, rimCol, streakAlpha * 0.72);
    compositor.drawLineAlpha(cx, topY, cx, cy, coreCol, streakAlpha * 0.92);
    compositor.drawLineAlpha(cx + lane, topY, cx + lane, cy, rimCol, streakAlpha * 0.72);
  }

  for (let i = 0; i < 8; i += 1) {
    const a = mandala.spinRad * 0.65 + (i / 8) * Math.PI * 2;
    const x0 = cx + Math.cos(a) * innerR;
    const y0 = cy + Math.sin(a) * innerR;
    const x1 = cx + Math.cos(a) * outerR;
    const y1 = cy + Math.sin(a) * outerR;
    compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.75);
    compositor.drawLineAlpha(x0, y0, x1, y1, i % 2 === 0 ? midCol : goldCol, fade * 0.9);
  }

  drawInkBackedRing(compositor, cx, cy, outerR, 56, rimCol, fade, coreCol, mandala.spinRad, 4);
  drawInkBackedRing(compositor, cx, cy, midR, 42, coreCol, fade, goldCol, -mandala.spinRad * 1.35, 4);
  drawInkBackedRing(compositor, cx, cy, innerR, 24, goldCol, fade, coreCol, mandala.spinRad * 1.9, 5);
  drawInscribedPolygon(compositor, cx, cy, midR - 0.5, 4, mandala.spinRad * 0.9, coreCol, fade);
  drawInscribedPolygon(compositor, cx, cy, midR - 0.5, 4, mandala.spinRad * 0.9 + Math.PI * 0.25, rimCol, fade);

  compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, INK_ABGR, 0.85 * fade);
  compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, coreCol, fade);
  compositor.drawQuantizedGlow(cx, cy, outerR + toSize(7), pal.glowHex, (mandala.phase === 'slam' ? 0.62 : 0.46) * fade, 3);

  if (mandala.phase === 'bloom' && p >= 0.36) {
    renderControlledFinisherGlint(
      compositor, mandala.x, mandala.y, clamp01((p - 0.36) / 0.64), ox, oy, pal.glintHex,
    );
  }
}

export function renderTomeImpactBurst(
  compositor: DualBufferCompositor,
  burst: TomeImpactBurstVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(burst.progress);
  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const cx = toPx(burst.x) + toPx(ox);
  const cy = toPx(burst.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, burst.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hexToAbgr(burst.isCritOverdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
  const goldCol = hexToAbgr(burst.isCritOverdrive ? '#ffffff' : TOME_BASE_PALETTE.sigilGoldHex);
  const glowHex = burst.isCritOverdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGlowHex;

  const r = Math.max(5, burst.radiusPx * (0.45 + p * 0.85) * RENDER_SCALE);
  drawInkBackedRing(compositor, cx, cy, r, 30, rimCol, fade, goldCol, p * 3.2, 4);

  const shardCount = burst.radiusPx >= 14 ? 8 : 6;
  const shardHalf = 2 * RENDER_SCALE;
  for (let i = 0; i < shardCount; i += 1) {
    const a = (i / shardCount) * Math.PI * 2 + p * 2.2;
    const dist = r * (0.72 + (i % 2) * 0.25);
    const sx = snapPx(cx + Math.cos(a) * dist);
    const sy = snapPx(cy + Math.sin(a) * dist);
    const dx = Math.cos(a + 0.7) * shardHalf;
    const dy = Math.sin(a + 0.7) * shardHalf;
    compositor.drawLineAlpha(sx - dx, sy - dy + 1, sx + dx, sy + dy + 1, INK_ABGR, fade * 0.8);
    compositor.drawLineAlpha(sx - dx, sy - dy, sx + dx, sy + dy, i % 2 === 0 ? goldCol : rimCol, fade);
  }
  compositor.drawQuantizedGlow(cx, cy, r + toSize(5), glowHex, 0.42 * fade, 2);
}

export function renderTomeBattleLayer(
  compositor: DualBufferCompositor,
  tome: TomeSceneSnapshot | null | undefined,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  if (!tome) return;
  for (let i = 0; i < tome.parchmentStrips.length; i += 1) {
    const st = tome.parchmentStrips[i];
    if (st) renderTomeParchmentStrip(compositor, st, ox, oy, profile);
  }
  for (let i = 0; i < tome.seals.length; i += 1) {
    const seal = tome.seals[i];
    if (seal) renderTomeSeal(compositor, seal, ox, oy, profile);
  }
  if (tome.mandala) renderTomeMandala(compositor, tome.mandala, ox, oy, profile);
  for (let i = 0; i < tome.impactBursts.length; i += 1) {
    const burst = tome.impactBursts[i];
    if (burst) renderTomeImpactBurst(compositor, burst, ox, oy, profile);
  }
}

export function sampleTomeBookSnapDust(input: TomeFlourishFxInput): readonly TomeDustPuffSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < TOME_FLOURISH_SNAP_MS || elapsed > TOME_FLOURISH_DUST_END_MS) return [];
  const u = clamp01((elapsed - TOME_FLOURISH_SNAP_MS) / (TOME_FLOURISH_DUST_END_MS - TOME_FLOURISH_SNAP_MS));
  const fade = clamp01(1 - u * u);
  if (fade <= 0.04) return [];

  const colors = ['#faf2e1', '#eadbc0', '#d6c7ae', '#c8b494'] as const;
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
      colorHex: colors[i % colors.length] ?? '#eadbc0',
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
