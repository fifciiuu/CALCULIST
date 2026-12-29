import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianCrimsonDisc,
  drawObsidianRimGlowRing,
  isHeresyActive,
  renderHeresyArcCrackle,
  renderHeresyFinisherGlint,
  resolveHeresyRimAbgr,
  resolveHeresyRimHex,
} from './heresy_vfx.ts';
import { TOME_BASE_PALETTE, type TomeGrimoireVisual } from './tome_book_fx.ts';

export * from './tome_book_fx.ts';

export const TOME_NORMAL_SEAL_DIAMETER_PX = 26;
export const TOME_FLANK_SEAL_DIAMETER_PX = 24;
export const TOME_GRAND_MANDALA_DIAMETER_PX = 38;

const PAGE_INK = hexToAbgr(TOME_BASE_PALETTE.pageInkHex);
const SIGIL_GOLD = hexToAbgr(TOME_BASE_PALETTE.sigilGoldHex);
const BACKLASH_DARK = hexToAbgr('#1a0812');
const BACKLASH_CRIMSON = hexToAbgr('#dc2626');
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type TomeSealKind = 'tome_normal_seal' | 'tome_flank_seal' | 'tome_graze_seal' | 'tome_whiff_seal';
export type TomeRunicMoteKind = 'ember' | 'ink_mote' | 'page_glint' | 'seal_scatter';

export interface TomeSealVisual {
  readonly kind: TomeSealKind; readonly x: number; readonly y: number; readonly angleRad: number;
  readonly progress: number; readonly diameterPx: number; readonly spinRad: number;
  readonly isCritOverdrive: boolean; readonly flankSide?: -1 | 1 | undefined;
}
export interface TomeRunicMoteVisual {
  readonly kind: TomeRunicMoteKind; readonly x: number; readonly y: number;
  readonly prevX: number; readonly prevY: number; readonly alpha: number;
  readonly sizePx: number; readonly ageMs: number; readonly maxLifeMs: number;
  readonly isCritOverdrive: boolean; readonly isBacklash: boolean; readonly dissolving: boolean;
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
export interface TomeBacklashGlyphVisual {
  readonly phase: 'overload' | 'detonate'; readonly x: number; readonly y: number; readonly progress: number;
}
export interface TomeSceneSnapshot {
  readonly grimoire: TomeGrimoireVisual | null; readonly seals: readonly TomeSealVisual[];
  readonly runicMotes: readonly TomeRunicMoteVisual[];
  readonly mandala: TomeMandalaVisual | null; readonly impactBursts: readonly TomeImpactBurstVisual[];
  readonly backlashGlyph: TomeBacklashGlyphVisual | null;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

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
  doubleInkBorder = false,
): void {
  const safeR = Math.max(2, radius);
  const effSteps = doubleInkBorder ? Math.max(steps, snapPx(safeR * 7.4)) : steps;
  const effTickEvery = tickEvery > 0 ? Math.max(2, Math.floor((tickEvery * effSteps) / Math.max(1, steps))) : 0;
  for (let i = 0; i < effSteps; i += 1) {
    const a = spinRad + (i / effSteps) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    if (doubleInkBorder) {
      compositor.blendPixel(snapPx(cx + ca * (safeR + 1.25)), snapPx(cy + sa * (safeR + 1.25)), INK_ABGR, alpha);
      compositor.blendPixel(snapPx(cx + ca * (safeR - 1.25)), snapPx(cy + sa * (safeR - 1.25)), INK_ABGR, alpha);
    } else {
      const px = snapPx(cx + ca * safeR);
      const py = snapPx(cy + sa * safeR);
      compositor.blendPixel(px, py + 1, INK_ABGR, alpha * 0.92);
      compositor.blendPixel(px + 1, py, INK_ABGR, alpha * 0.65);
    }
  }
  for (let i = 0; i < effSteps; i += 1) {
    const a = spinRad + (i / effSteps) * Math.PI * 2;
    const px = snapPx(cx + Math.cos(a) * safeR);
    const py = snapPx(cy + Math.sin(a) * safeR);
    const isTick = effTickEvery > 0 && i % effTickEvery === 0;
    compositor.blendPixel(px, py, isTick ? tickAbgr : colorAbgr, alpha);
    if (isTick) {
      const tx = snapPx(cx + Math.cos(a) * (safeR + 1.5));
      const ty = snapPx(cy + Math.sin(a) * (safeR + 1.5));
      compositor.blendPixel(tx, ty + 1, INK_ABGR, alpha * 0.9);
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
  doubleInkBorder = false,
): void {
  for (let i = 0; i < sides; i += 1) {
    const a0 = spinRad + (i / sides) * Math.PI * 2;
    const a1 = spinRad + ((i + 1) / sides) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * radius;
    const y0 = cy + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius;
    const y1 = cy + Math.sin(a1) * radius;
    if (doubleInkBorder) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const invLen = 1 / Math.max(1e-4, Math.hypot(dx, dy));
      const nx = -dy * invLen;
      const ny = dx * invLen;
      compositor.drawLineAlpha(x0 + nx, y0 + ny, x1 + nx, y1 + ny, INK_ABGR, alpha);
      compositor.drawLineAlpha(x0 - nx, y0 - ny, x1 - nx, y1 - ny, INK_ABGR, alpha);
    } else {
      compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, alpha * 0.78);
    }
    compositor.drawLineAlpha(x0, y0, x1, y1, colorAbgr, alpha);
  }
}

export function renderTomeSeal(
  compositor: DualBufferCompositor,
  seal: TomeSealVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const cx = toPx(seal.x) + toPx(ox);
  const cy = toPx(seal.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, seal.isCritOverdrive ? 'hero_overdrive' : 'base');
  const hOn = isHeresyActive(heresyTier);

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
  const outerCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(overdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
  const innerCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr(overdrive ? '#f8fafc' : TOME_BASE_PALETTE.sigilGoldHex);
  const hotCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr(overdrive ? '#ffffff' : TOME_BASE_PALETTE.sigilHotHex);
  const glowHex = hOn ? resolveHeresyRimHex(heresyTier) : overdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGlowHex;

  const isGraze = seal.kind === 'tome_graze_seal';
  const flicker = isGraze && seal.progress > 0.6 ? 0.76 : 1;
  const outerR = Math.max(10, (seal.diameterPx * 0.5 - 1) * RENDER_SCALE);
  const innerR = Math.max(6, outerR * 0.64);
  const outerSteps = Math.max(36, snapPx(outerR * 3.2));
  const innerSteps = Math.max(24, snapPx(innerR * 3.0));

  if (hOn) {
    drawObsidianCrimsonDisc(compositor, cx, cy, Math.max(4, innerR * 0.72), heresyTier, 0.92 * flicker, false);
  }
  drawInkBackedRing(compositor, cx, cy, outerR, outerSteps, outerCol, flicker, hotCol, seal.spinRad, Math.max(3, Math.floor(outerSteps / 8)), true);
  drawInkBackedRing(compositor, cx, cy, innerR, innerSteps, innerCol, flicker, hotCol, -seal.spinRad * 1.45, Math.max(3, Math.floor(innerSteps / 4)));
  drawInscribedPolygon(compositor, cx, cy, innerR - 0.5, 4, -seal.spinRad * 1.15, overdrive && !hOn ? hotCol : outerCol, flicker);
  drawInscribedPolygon(compositor, cx, cy, innerR * 0.62, 4, seal.spinRad * 0.85 + Math.PI * 0.25, innerCol, flicker * 0.92);

  compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, INK_ABGR, 0.9 * flicker);
  compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : innerCol, flicker);
  compositor.blendPixel(cx, cy, hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hotCol, flicker);
  if (hOn) {
    drawObsidianRimGlowRing(compositor, cx, cy, Math.max(4, innerR * 0.8), outerR + toSize(4.5), heresyTier, 0.48 * flicker);
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: seal.x, originY: seal.y, radiusPx: seal.diameterPx * 0.55, tier: heresyTier, seed: 0x70e5, simTimeMs: seal.spinRad * 90, lifeProgress: 0.06 + seal.progress * 0.72, forkCount: 2, alpha: flicker, offsetX: ox, offsetY: oy });
    return;
  }
  compositor.drawQuantizedGlow(cx, cy, outerR + toSize(4), glowHex, (overdrive ? 0.44 : 0.36) * flicker, 3);
}

export function renderTomeRunicMote(
  compositor: DualBufferCompositor,
  mote: TomeRunicMoteVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const alpha = clamp01(mote.alpha);
  if (alpha <= 0.03) return;
  const sx = toPx(mote.x) + toPx(ox);
  const sy = toPx(mote.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, mote.isCritOverdrive ? 'hero_overdrive' : 'base');

  if (mote.kind === 'page_glint') {
    const core = hexToAbgr(mote.isBacklash ? '#dc2626' : hOn ? '#fff1f2' : mote.isCritOverdrive ? '#e0f2fe' : TOME_BASE_PALETTE.sigilHotHex);
    const arm = hexToAbgr(mote.isBacklash ? '#991b1b' : hOn ? resolveHeresyRimHex(heresyTier) : mote.isCritOverdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilGoldHex);
    compositor.blendPixel(sx, sy + 1, INK_ABGR, alpha * 0.72);
    compositor.blendPixel(sx - 1, sy, arm, alpha * 0.85);
    compositor.blendPixel(sx + 1, sy, arm, alpha * 0.85);
    compositor.blendPixel(sx, sy - 1, arm, alpha * 0.85);
    compositor.blendPixel(sx, sy, core, alpha);
    compositor.drawQuantizedGlow(sx, sy, toSize(3), hOn ? resolveHeresyRimHex(heresyTier) : mote.isCritOverdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGoldHex, 0.2 * alpha, 2);
    return;
  }

  if (mote.kind === 'ink_mote') {
    const accent = hexToAbgr(mote.isBacklash ? '#dc2626' : hOn ? resolveHeresyRimHex(heresyTier) : mote.isCritOverdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
    const sz = mote.sizePx >= 2 ? 2 : 1;
    compositor.fillRectAlpha(sx, sy, sz, sz, PAGE_INK, alpha * 0.94);
    compositor.blendPixel(sx, sy - 1, accent, alpha * 0.78);
    if (mote.isBacklash) compositor.blendPixel(sx + 1, sy, BACKLASH_DARK, alpha * 0.8);
    return;
  }

  const col = hexToAbgr(
    mote.isBacklash
      ? '#dc2626'
      : hOn
        ? (mote.kind === 'seal_scatter' ? '#fff1f2' : resolveHeresyRimHex(heresyTier))
        : mote.isCritOverdrive
          ? (mote.kind === 'seal_scatter' ? '#ffffff' : pal.rimHex)
          : (mote.kind === 'seal_scatter' ? TOME_BASE_PALETTE.sigilGoldHex : TOME_BASE_PALETTE.sigilCoreHex),
  );
  const glowHex = mote.isBacklash ? '#dc2626' : hOn ? resolveHeresyRimHex(heresyTier) : mote.isCritOverdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGlowHex;
  const sz = mote.sizePx >= 2 ? 2 : 1;
  compositor.blendPixel(sx, sy + sz, INK_ABGR, alpha * 0.88);
  compositor.fillRectAlpha(sx, sy, sz, sz, col, alpha);
  if (mote.kind === 'seal_scatter' && alpha > 0.35) {
    compositor.blendPixel(sx, sy, hexToAbgr('#fffbeb'), alpha * 0.82);
  }
  compositor.drawQuantizedGlow(sx, sy, toSize(4), glowHex, 0.26 * alpha, 2);
}

// Grand Mandala wrapped in dual #08070d ink ring separation so geometry pops crisply over solid cyan hit-flash
export function renderTomeMandala(
  compositor: DualBufferCompositor,
  mandala: TomeMandalaVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const p = clamp01(mandala.progress);
  const fade = mandala.phase === 'bloom' ? 1 : p < 0.28 ? 1 : clamp01(1 - (p - 0.28) / 0.72);
  if (fade <= 0.04) return;

  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const cx = toPx(mandala.x) + oxPx;
  const cy = toPx(mandala.y) + oyPx;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, mandala.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
  const midCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr(pal.midHex);
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr('#ffffff');
  const goldCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : hexToAbgr(pal.glintHex);

  const scale = mandala.phase === 'bloom' ? 0.44 + 0.56 * Math.sin(p * Math.PI * 0.5) : 1 + p * 0.14;
  const outerR = Math.max(9, (mandala.diameterPx * 0.5 - 1) * scale * RENDER_SCALE);
  const midR = Math.max(6, outerR * 0.72);
  const innerR = Math.max(4, outerR * 0.4);

  if (mandala.phase === 'slam') {
    const scrimR = snapPx(midR * 0.92);
    for (let dy = -scrimR; dy <= scrimR; dy += 1) {
      for (let dx = -scrimR; dx <= scrimR; dx += 1) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= scrimR * scrimR) {
          const scrimAlpha = d2 <= innerR * innerR ? 0.5 : 0.3;
          compositor.blendPixel(cx + dx, cy + dy, INK_ABGR, scrimAlpha * fade);
        }
      }
    }
    if (p < 0.55) {
      const streakAlpha = fade * (1 - p / 0.55);
      const topY = toPx(mandala.startY) + oyPx;
      const lane = toSize(4);
      compositor.drawLineAlpha(cx - lane - 1, topY, cx - lane - 1, cy, INK_ABGR, streakAlpha * 0.72);
      compositor.drawLineAlpha(cx + lane + 1, topY, cx + lane + 1, cy, INK_ABGR, streakAlpha * 0.72);
      compositor.drawLineAlpha(cx - lane, topY, cx - lane, cy, rimCol, streakAlpha * 0.75);
      compositor.drawLineAlpha(cx, topY, cx, cy, coreCol, streakAlpha * 0.92);
      compositor.drawLineAlpha(cx + lane, topY, cx + lane, cy, rimCol, streakAlpha * 0.75);
    }
  }

  for (let i = 0; i < 8; i += 1) {
    const a = mandala.spinRad * 0.65 + (i / 8) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x0 = cx + ca * innerR;
    const y0 = cy + sa * innerR;
    const x1 = cx + ca * outerR;
    const y1 = cy + sa * outerR;
    compositor.drawLineAlpha(x0 - sa, y0 + ca, x1 - sa, y1 + ca, INK_ABGR, fade);
    compositor.drawLineAlpha(x0 + sa, y0 - ca, x1 + sa, y1 - ca, INK_ABGR, fade);
    compositor.drawLineAlpha(x0, y0, x1, y1, i % 2 === 0 ? goldCol : midCol, fade);
  }

  drawInkBackedRing(compositor, cx, cy, outerR, 60, rimCol, fade, coreCol, mandala.spinRad, 5, true);
  drawInkBackedRing(compositor, cx, cy, midR, 44, coreCol, fade, goldCol, -mandala.spinRad * 1.35, 4, true);
  drawInkBackedRing(compositor, cx, cy, innerR, 26, goldCol, fade, coreCol, mandala.spinRad * 1.9, 5, true);
  drawInscribedPolygon(compositor, cx, cy, midR - 0.5, 4, mandala.spinRad * 0.9, coreCol, fade, true);
  drawInscribedPolygon(compositor, cx, cy, midR - 0.5, 4, mandala.spinRad * 0.9 + Math.PI * 0.25, goldCol, fade, true);

  if (hOn) {
    drawObsidianCrimsonDisc(compositor, cx, cy, Math.max(5, innerR * 0.92), heresyTier, fade, false);
    compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, OBSIDIAN_CRIMSON_ABGR.voidCore, fade);
    drawObsidianRimGlowRing(compositor, cx, cy, Math.max(4, innerR), outerR + toSize(6), heresyTier, (mandala.phase === 'slam' ? 0.44 : 0.52) * fade);
    renderHeresyArcCrackle(compositor, { mode: 'radial', originX: mandala.x, originY: mandala.y, radiusPx: mandala.diameterPx * 0.56, tier: heresyTier, seed: 0x70a4, simTimeMs: mandala.spinRad * 85, lifeProgress: mandala.phase === 'bloom' ? 0.04 + p * 0.68 : 0.52 + p * 0.48, alpha: fade, offsetX: ox, offsetY: oy });
    if (mandala.phase === 'bloom' && p >= 0.36) {
      renderHeresyFinisherGlint(compositor, mandala.x, mandala.y, clamp01((p - 0.36) / 0.64), heresyTier, ox, oy, p * 400);
    }
    return;
  }
  compositor.fillRectAlpha(cx - 3, cy - 3, 7, 7, INK_ABGR, fade);
  compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, goldCol, fade);
  compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, coreCol, fade);
  compositor.drawQuantizedGlow(cx, cy, outerR + toSize(6), pal.glowHex, (mandala.phase === 'slam' ? 0.34 : 0.42) * fade, 3);

  if (mandala.phase === 'bloom' && p >= 0.36) {
    renderControlledFinisherGlint(
      compositor, mandala.x, mandala.y, clamp01((p - 0.36) / 0.64), ox, oy, pal.glintHex,
    );
  }
}

export function renderTomeBacklashGlyph(
  compositor: DualBufferCompositor,
  glyph: TomeBacklashGlyphVisual,
  ox = 0,
  oy = 0,
): void {
  const p = clamp01(glyph.progress);
  const cx = toPx(glyph.x) + toPx(ox);
  const cy = toPx(glyph.y) + toPx(oy);

  if (glyph.phase === 'overload') {
    const jitterX = Math.sin(p * 42) * 1.3;
    const jitterY = Math.cos(p * 37) * 1.1;
    const r = (3.6 + p * 4.4) * RENDER_SCALE;
    drawInkBackedRing(compositor, cx + jitterX, cy + jitterY, r, 24, BACKLASH_CRIMSON, 0.92, SIGIL_GOLD, p * 4.5, 4, true);
    drawInscribedPolygon(compositor, cx + jitterX, cy + jitterY, r * 0.68, 4, -p * 5.2, BACKLASH_CRIMSON, 0.88, true);
    compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, BACKLASH_DARK, 0.94);
    compositor.blendPixel(cx, cy, hexToAbgr('#ef4444'), 0.95);
    compositor.drawQuantizedGlow(cx, cy, r + toSize(5), '#dc2626', 0.34 + p * 0.24, 2);
    return;
  }

  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const r = (5.2 + p * 12.0) * RENDER_SCALE;
  const puffColors = [INK_ABGR, BACKLASH_DARK, hexToAbgr('#2e2638'), hexToAbgr('#47405c')] as const;
  for (let i = 0; i < 7; i += 1) {
    const ang = (i / 7) * Math.PI * 2 + p * 0.75 + (i % 2) * 0.22;
    const dist = r * (0.36 + (i % 3) * 0.24);
    const px = snapPx(cx + Math.cos(ang) * dist);
    const py = snapPx(cy + Math.sin(ang) * dist - p * 5);
    const rad = Math.max(2, snapPx((3.0 - p * 1.4) * RENDER_SCALE));
    const pCol = puffColors[i % puffColors.length] ?? BACKLASH_DARK;
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (dx * dx + dy * dy <= rad * rad) compositor.blendPixel(px + dx, py + dy, pCol, fade * 0.68);
      }
    }
  }
  drawInkBackedRing(compositor, cx, cy, r, 32, BACKLASH_CRIMSON, fade * 0.92, SIGIL_GOLD, p * 3.8, 5, true);
  drawInscribedPolygon(compositor, cx, cy, r * 0.78, 4, -p * 4.6, BACKLASH_CRIMSON, fade * 0.88, true);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + p * 1.6;
    const x0 = cx + Math.cos(a) * (r * 0.45);
    const y0 = cy + Math.sin(a) * (r * 0.45);
    const x1 = cx + Math.cos(a) * (r * 1.18);
    const y1 = cy + Math.sin(a) * (r * 1.18);
    compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.92);
    compositor.drawLineAlpha(x0, y0, x1, y1, i % 2 === 0 ? BACKLASH_CRIMSON : SIGIL_GOLD, fade);
  }
  if (p < 0.45) {
    const coreFade = clamp01(1 - p / 0.45);
    compositor.fillRectAlpha(cx - 2, cy - 2, 5, 5, INK_ABGR, coreFade * 0.94);
    compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, hexToAbgr('#ef4444'), coreFade);
  }
  compositor.drawQuantizedGlow(cx, cy, r + toSize(4), '#dc2626', 0.36 * fade, 2);
}

export function renderTomeImpactBurst(
  compositor: DualBufferCompositor,
  burst: TomeImpactBurstVisual,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const p = clamp01(burst.progress);
  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const cx = toPx(burst.x) + toPx(ox);
  const cy = toPx(burst.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, burst.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(burst.isCritOverdrive ? pal.rimHex : TOME_BASE_PALETTE.sigilCoreHex);
  const goldCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr(burst.isCritOverdrive ? '#ffffff' : TOME_BASE_PALETTE.sigilGoldHex);
  const glowHex = hOn ? resolveHeresyRimHex(heresyTier) : burst.isCritOverdrive ? pal.glowHex : TOME_BASE_PALETTE.sigilGlowHex;

  const r = Math.max(5, burst.radiusPx * (0.45 + p * 0.85) * RENDER_SCALE);
  drawInkBackedRing(compositor, cx, cy, r, 30, rimCol, fade, goldCol, p * 3.2, 4, burst.isCritOverdrive || hOn);

  const shardCount = burst.radiusPx >= 14 ? 8 : 6;
  const shardHalf = 2 * RENDER_SCALE;
  for (let i = 0; i < shardCount; i += 1) {
    const a = (i / shardCount) * Math.PI * 2 + p * 2.2;
    const dist = r * (0.72 + (i % 2) * 0.25);
    const sx = snapPx(cx + Math.cos(a) * dist);
    const sy = snapPx(cy + Math.sin(a) * dist);
    const dx = Math.cos(a + 0.7) * shardHalf;
    const dy = Math.sin(a + 0.7) * shardHalf;
    compositor.drawLineAlpha(sx - dx, sy - dy + 1, sx + dx, sy + dy + 1, INK_ABGR, fade * 0.82);
    compositor.drawLineAlpha(sx - dx, sy - dy, sx + dx, sy + dy, i % 2 === 0 ? goldCol : rimCol, fade);
  }
  if (hOn) drawObsidianRimGlowRing(compositor, cx, cy, Math.max(2, r - 1), r + toSize(4), heresyTier, 0.45 * fade);
  else compositor.drawQuantizedGlow(cx, cy, r + toSize(4), glowHex, 0.36 * fade, 2);
}

export function renderTomeBattleLayer(
  compositor: DualBufferCompositor,
  tome: TomeSceneSnapshot | null | undefined,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  skipMandala = false,
  heresyTier: HeresyVisualTier = 'none',
): void {
  if (!tome) return;
  for (let i = 0; i < tome.runicMotes.length; i += 1) {
    const m = tome.runicMotes[i];
    if (m) renderTomeRunicMote(compositor, m, ox, oy, profile, heresyTier);
  }
  for (let i = 0; i < tome.seals.length; i += 1) {
    const seal = tome.seals[i];
    if (seal) renderTomeSeal(compositor, seal, ox, oy, profile, heresyTier);
  }
  for (let i = 0; i < tome.impactBursts.length; i += 1) {
    const burst = tome.impactBursts[i];
    if (burst) renderTomeImpactBurst(compositor, burst, ox, oy, profile, heresyTier);
  }
  if (tome.backlashGlyph) renderTomeBacklashGlyph(compositor, tome.backlashGlyph, ox, oy);
  if (!skipMandala && tome.mandala) renderTomeMandala(compositor, tome.mandala, ox, oy, profile, heresyTier);
}
