import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianRimGlowRing, drawObsidianRimGlowSegment,
  isHeresyActive, renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX = 7.4;
export const ASTRAL_ORB_RAY_MAX_HALF_WIDTH_PX = 11.0;

export interface AstralOrbCollapsingStarVisual {
  readonly x: number; readonly y: number; readonly startY: number; readonly targetY: number;
  readonly focusY?: number | undefined; readonly beamHalfWidthPx?: number | undefined;
  readonly direction?: 'up' | 'down' | undefined;
  readonly phase: 'inhale' | 'collapse'; readonly progress: number; readonly spinRad: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const WHITE_CORE = hexToAbgr('#ffffff'); const IVORY_CORE = hexToAbgr('#f8fafc');
const VERDIGRIS_MID = hexToAbgr('#67e8f9'); const VERDIGRIS_RIM = hexToAbgr('#22d3ee');
const CHARTREUSE_BAND = hexToAbgr('#84cc16'); const CHARTREUSE_HOT = hexToAbgr('#ecfccb');

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function computeAstralOrbRayHalfWidthPx(defenderHalfWidthPx: number): number {
  const safeHalf = Number.isFinite(defenderHalfWidthPx) ? defenderHalfWidthPx : 9;
  const scaled = safeHalf * 0.78;
  return scaled < ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX
    ? ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX
    : scaled > ASTRAL_ORB_RAY_MAX_HALF_WIDTH_PX ? ASTRAL_ORB_RAY_MAX_HALF_WIDTH_PX : scaled;
}

function addFloorClippedGlow(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  r: number, g: number, b: number, intensity: number, maxFloorY: number,
): void {
  const safeInt = clamp01(intensity);
  const irx = Math.max(2, snapPx(rx)); const iry = Math.max(2, snapPx(ry));
  if (safeInt <= 0.01) return;
  const scx = snapPx(cx); const scy = snapPx(cy);
  const invRx2 = 1 / (irx * irx); const invRy2 = 1 / (iry * iry);
  for (let dy = -iry; dy <= iry; dy += 1) {
    const py = scy + dy;
    if (py > maxFloorY) continue;
    const ny2 = dy * dy * invRy2;
    for (let dx = -irx; dx <= irx; dx += 1) {
      const d2 = dx * dx * invRx2 + ny2;
      if (d2 <= 1) compositor.addLightPixel(scx + dx, py, r, g, b, (d2 <= 0.36 ? 0.75 : d2 <= 0.72 ? 0.42 : 0.18) * safeInt);
    }
  }
}

function drawFloorClippedRing(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  colA: number, colB: number, alpha: number, maxFloorY: number, spinRad: number,
): void {
  const steps = Math.max(52, snapPx((rx + ry) * 4.4));
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const ca = Math.cos(a); const sa = Math.sin(a);
    const pyOut = snapPx(cy + sa * (ry + 1.25));
    const pyIn = snapPx(cy + sa * Math.max(1, ry - 1.25));
    if (pyOut <= maxFloorY) compositor.blendPixel(snapPx(cx + ca * (rx + 1.25)), pyOut, INK_ABGR, alpha);
    if (pyIn <= maxFloorY) compositor.blendPixel(snapPx(cx + ca * Math.max(1, rx - 1.25)), pyIn, INK_ABGR, alpha);
  }
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const py = snapPx(cy + Math.sin(a) * ry);
    if (py <= maxFloorY) compositor.blendPixel(snapPx(cx + Math.cos(a) * rx), py, i % 4 === 0 ? colA : colB, alpha);
  }
}

function drawFloorClippedScrim(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number, alpha: number, maxFloorY: number,
): void {
  const irx = Math.max(3, snapPx(rx)); const iry = Math.max(2, snapPx(ry));
  const invRx2 = 1 / (irx * irx); const invRy2 = 1 / (iry * iry);
  for (let dy = -iry; dy <= iry; dy += 1) {
    const py = snapPx(cy) + dy;
    if (py > maxFloorY) continue;
    const ny2 = dy * dy * invRy2;
    for (let dx = -irx; dx <= irx; dx += 1) {
      const d2 = dx * dx * invRx2 + ny2;
      if (d2 <= 1) compositor.blendPixel(snapPx(cx) + dx, py, INK_ABGR, (d2 <= 0.4 ? 0.65 : 0.36) * alpha);
    }
  }
}

function drawClippedLine(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  col: number, alpha: number, maxFloorY: number,
): void {
  if (y0 > maxFloorY && y1 > maxFloorY) return;
  compositor.drawLineAlpha(x0, Math.min(maxFloorY, y0), x1, Math.min(maxFloorY, y1), col, alpha);
}

function drawFloorClippedGlint(
  compositor: DualBufferCompositor, xLog: number, yLog: number, progress: number,
  oxPx: number, oyPx: number, rimCol: number, hOn: boolean, heresyTier: HeresyVisualTier, maxFloorY: number,
): void {
  const p = clamp01(progress);
  const env = p < 0.24 ? Math.sin((p / 0.24) * Math.PI * 0.5)
    : p <= 0.66 ? 1 : Math.sin(((1 - p) / 0.34) * Math.PI * 0.5);
  if (env <= 0.04) return;
  const cx = toPx(xLog) + oxPx;
  const cy = Math.min(maxFloorY - 2, toPx(yLog) + oyPx);
  const longL = (5.5 + 8.5 * env) * RENDER_SCALE;
  const diagL = (2.8 + 4.5 * env) * RENDER_SCALE;
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : WHITE_CORE;
  drawClippedLine(compositor, cx - longL - 1, cy, cx + longL + 1, cy, INK_ABGR, env * 0.9, maxFloorY);
  drawClippedLine(compositor, cx, cy - longL - 1, cx, cy + longL + 1, INK_ABGR, env * 0.9, maxFloorY);
  drawClippedLine(compositor, cx - longL, cy, cx + longL, cy, rimCol, env, maxFloorY);
  drawClippedLine(compositor, cx, cy - longL, cx, cy + longL, rimCol, env, maxFloorY);
  drawClippedLine(compositor, cx - diagL, cy - diagL, cx + diagL, cy + diagL, coreCol, env * 0.92, maxFloorY);
  drawClippedLine(compositor, cx - diagL, cy + diagL, cx + diagL, cy - diagL, coreCol, env * 0.92, maxFloorY);
  compositor.fillRectAlpha(snapPx(cx) - 1, Math.min(maxFloorY - 2, snapPx(cy) - 1), 3, 3, coreCol, env);
  if (hOn) drawObsidianRimGlowRing(compositor, cx, cy, 2, longL * 1.15, heresyTier, 0.44 * env, maxFloorY);
  else addFloorClippedGlow(compositor, cx, cy, longL * 1.1, longL * 0.9, 255, 232, 160, 0.48 * env, maxFloorY);
}

function renderGravityWellInhale(
  compositor: DualBufferCompositor, star: AstralOrbCollapsingStarVisual,
  ox: number, oy: number, profile: HeroVfxProfile, heresyTier: HeresyVisualTier,
): void {
  const p = clamp01(star.progress);
  const hOn = isHeresyActive(heresyTier);
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(star.x) + oxPx;
  const ringCy = Math.min(maxFloorY, toPx(ARENA_FLOOR_Y) + oyPx) - 2;
  const beamHalfLog = star.beamHalfWidthPx ?? ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX;
  const pal = resolveSlashPalette(profile, 'hero_overdrive');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : VERDIGRIS_RIM;
  const bandCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : CHARTREUSE_BAND;
  const hotCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : WHITE_CORE;

  const impactP = 260 / 960;
  if (p < impactP - 0.025) return;
  // Seamless impact-flatten morph as spinning Shard 3 kisses stone -> expands into Gravity-Well Ring over ~180ms
  if (p < impactP + 0.09) {
    const fU = clamp01((p - (impactP - 0.025)) / 0.115);
    const fAlpha = Math.sin(fU * Math.PI);
    const flashRx = (3.5 + 11.5 * fU) * RENDER_SCALE;
    const flashRy = Math.max(1.4, (3.2 * (1 - fU * 0.55)) * RENDER_SCALE);
    drawFloorClippedRing(compositor, cx, ringCy, flashRx, flashRy, hotCol, rimCol, fAlpha, maxFloorY, star.spinRad * 1.8);
    if (!hOn) addFloorClippedGlow(compositor, cx, ringCy, flashRx + toSize(4), toSize(5), 140, 232, 255, 0.5 * fAlpha, maxFloorY);
  }
  const openU = clamp01((p - impactP) / (180 / 960));
  if (openU <= 0.02) return;
  const easeOpen = 1 - Math.pow(1 - openU, 3);
  const rx = (beamHalfLog + 9.5) * easeOpen * (1 + Math.sin(p * Math.PI * 6) * 0.06) * RENDER_SCALE;
  const ry = Math.max(2.0, 4.2 * easeOpen * RENDER_SCALE);

  drawFloorClippedScrim(compositor, cx, ringCy, rx * 0.96, ry * 0.96, 0.92, maxFloorY);
  drawFloorClippedRing(compositor, cx, ringCy, rx, ry, hotCol, bandCol, 0.98, maxFloorY, star.spinRad);
  const innerScale = 0.74 - p * 0.3;
  drawFloorClippedRing(compositor, cx, ringCy, rx * innerScale, ry * innerScale * 0.9, hotCol, rimCol, 0.94, maxFloorY, -star.spinRad * 1.4);

  for (let i = 0; i < 8; i += 1) {
    const a = star.spinRad * 1.2 + (i / 8) * Math.PI * 2;
    const tx = snapPx(cx + Math.cos(a) * (rx + 1.5));
    const ty = snapPx(ringCy + Math.sin(a) * (ry + 0.8));
    if (ty <= maxFloorY) {
      compositor.fillRectAlpha(tx - 1, Math.min(maxFloorY - 1, ty - 1), 3, 2, INK_ABGR, 0.92);
      compositor.blendPixel(tx, ty, i % 2 === 0 ? hotCol : rimCol, 1);
    }
    const pullU = (p * 2.2 + i * 0.13) % 1;
    const spread = (beamHalfLog + 7.5) * (1 - pullU * 0.78) * RENDER_SCALE;
    const lift = (18 * (1 - pullU) + 1.5) * RENDER_SCALE;
    const sAlpha = Math.sin(pullU * Math.PI) * easeOpen;
    if (sAlpha > 0.08) {
      const sx = cx + Math.cos(a) * spread; const sy = Math.min(maxFloorY, ringCy - lift);
      const ex = cx + Math.cos(a) * (spread * 0.62); const ey = Math.min(maxFloorY, ringCy - lift * 0.56);
      drawClippedLine(compositor, sx, sy + 1, ex, ey + 1, INK_ABGR, sAlpha * 0.85, maxFloorY);
      drawClippedLine(compositor, sx, sy, ex, ey, i % 2 === 0 ? rimCol : bandCol, sAlpha, maxFloorY);
    }
  }

  if (hOn) {
    drawObsidianRimGlowRing(compositor, cx, ringCy, rx * 0.35, rx + toSize(4), heresyTier, 0.46 * easeOpen, maxFloorY);
    renderHeresyArcCrackle(compositor, {
      mode: 'local', originX: star.x - beamHalfLog * 0.8, originY: ARENA_FLOOR_Y - 7,
      targetX: star.x + beamHalfLog * 0.8, targetY: ARENA_FLOOR_Y - 8,
      tier: heresyTier, seed: 0x57a9, simTimeMs: p * 960, lifeProgress: 0.08 + p * 0.72, offsetX: ox, offsetY: oy,
    });
  } else {
    addFloorClippedGlow(compositor, cx, ringCy, rx + toSize(6), ry + toSize(5), 116, 224, 152, (0.44 + p * 0.2) * easeOpen, maxFloorY);
  }
  if (p >= 0.44) {
    const glintRim = hOn ? rimCol : hexToAbgr(pal.glintHex);
    drawFloorClippedGlint(compositor, star.x, ARENA_FLOOR_Y - 7, (p - 0.44) / 0.56, oxPx, oyPx, glintRim, hOn, heresyTier, maxFloorY);
  }
}

function renderRisingCosmicPillar(
  compositor: DualBufferCompositor, star: AstralOrbCollapsingStarVisual,
  ox: number, oy: number, profile: HeroVfxProfile, heresyTier: HeresyVisualTier,
): void {
  const p = clamp01(star.progress);
  const fade = p < 0.32 ? 1 : clamp01(1 - (p - 0.32) / 0.68);
  if (fade <= 0.04) return;
  const hOn = isHeresyActive(heresyTier);
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(star.x) + oxPx;
  const rawStartPx = Math.min(maxFloorY, toPx(star.startY) + oyPx);
  const rawEndPx = Math.min(maxFloorY, Math.max(0, toPx(star.targetY) + oyPx));
  const floorPx = Math.max(rawStartPx, rawEndPx);
  const rawTopPx = Math.min(rawStartPx, rawEndPx);
  const focusPx = Math.min(maxFloorY - 2, toPx(star.focusY ?? star.y) + oyPx);
  const riseU = p < 0.14 ? 1 - Math.pow(1 - p / 0.14, 3) : 1;
  const topPx = snapPx(floorPx - (floorPx - rawTopPx) * riseU);

  const baseHalfLog = star.beamHalfWidthPx ?? ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX;
  const widthScale = p < 0.09 ? 0.78 + (p / 0.09) * 0.22
    : p < 0.46 ? 1 + Math.sin(((p - 0.09) / 0.37) * Math.PI) * 0.08
      : Math.max(0.14, 1 - ((p - 0.46) / 0.54) * 0.86);
  const halfW = Math.max(2, snapPx(baseHalfLog * widthScale * RENDER_SCALE));
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : VERDIGRIS_RIM;
  const pal = resolveSlashPalette(profile, 'hero_overdrive');

  const colAlpha = Math.min(1, fade * 1.15);
  const crownH = Math.min(24, Math.max(8, snapPx((floorPx - topPx) * 0.14)));
  const bodyTop = Math.min(floorPx, topPx + crownH);
  compositor.drawLineAlpha(cx - halfW - 1, bodyTop, cx - halfW - 1, floorPx, INK_ABGR, colAlpha);
  compositor.drawLineAlpha(cx + halfW + 1, bodyTop, cx + halfW + 1, floorPx, INK_ABGR, colAlpha);
  const invHalf = 1 / Math.max(1, halfW);
  for (let dx = -halfW; dx <= halfW; dx += 1) {
    const ad = Math.abs(dx) * invHalf;
    const col = hOn
      ? (ad <= 0.46 ? OBSIDIAN_CRIMSON_ABGR.voidCore : ad <= 0.68 ? rimCol : ad <= 0.86 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.backGlowMid)
      : (ad <= 0.42 ? (ad <= 0.2 ? WHITE_CORE : IVORY_CORE) : ad <= 0.72 ? VERDIGRIS_MID : ad <= 0.88 ? VERDIGRIS_RIM : CHARTREUSE_BAND);
    const aBody = hOn && ad <= 0.46 ? colAlpha : ad > 0.84 ? colAlpha * 0.88 : colAlpha;
    compositor.drawLineAlpha(cx + dx, bodyTop, cx + dx, floorPx, col, aBody);
    const capFrac = 1 - ad * 0.55;
    const capY = Math.max(topPx, snapPx(bodyTop - crownH * capFrac));
    if (bodyTop > capY) {
      const midY = snapPx((bodyTop + capY) * 0.5);
      compositor.drawLineAlpha(cx + dx, midY, cx + dx, bodyTop, col, aBody * 0.62);
      compositor.drawLineAlpha(cx + dx, capY, cx + dx, midY, col, aBody * 0.26);
    }
  }

  const colH = Math.max(12, floorPx - topPx);
  for (let s = 0; s < 8; s += 1) {
    const side = s % 2 === 0 ? -1 : 1;
    const laneFrac = hOn ? 0.56 + (s % 3) * 0.12 : 0.16 + (s % 4) * 0.21;
    const sx = snapPx(cx + side * halfW * laneFrac);
    const yBot = Math.min(floorPx, snapPx(floorPx - ((p * 2.4 + s * 0.17) % 1) * colH));
    const yTop = Math.max(topPx, yBot - Math.max(6, toSize(10 + (s % 3) * 5)));
    if (yBot > yTop) {
      compositor.drawLineAlpha(sx, yBot, sx, yTop, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : (s % 2 === 0 ? WHITE_CORE : CHARTREUSE_HOT), fade * 0.95);
    }
  }

  const baseRx = halfW * 1.95 + p * 12 * RENDER_SCALE;
  const baseRy = Math.max(3, (4.4 + p * 1.8) * RENDER_SCALE);
  drawFloorClippedRing(compositor, cx, floorPx - 2, baseRx, baseRy, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : WHITE_CORE, hOn ? rimCol : CHARTREUSE_BAND, fade, maxFloorY, star.spinRad);
  const focusRx = Math.max(halfW * 1.45, (14 + p * 18) * RENDER_SCALE);
  const focusRy = Math.max(4, (4.2 + p * 3.0) * RENDER_SCALE);
  drawFloorClippedRing(compositor, cx, focusPx, focusRx, focusRy, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : WHITE_CORE, rimCol, fade, maxFloorY, -star.spinRad * 0.8);

  if (hOn) {
    drawObsidianRimGlowSegment(compositor, cx, topPx, cx, floorPx, Math.max(2, halfW * 0.54), halfW + toSize(5), heresyTier, 0.52 * fade, maxFloorY);
    drawObsidianRimGlowRing(compositor, cx, floorPx - 2, Math.max(2, halfW * 0.5), baseRx + toSize(4), heresyTier, 0.5 * fade, maxFloorY);
    const edgeOffLog = (halfW / RENDER_SCALE) + 2;
    const crackTopY = Math.max(star.targetY + 10, (star.focusY ?? star.y) - 18);
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: star.x - edgeOffLog, originY: ARENA_FLOOR_Y - 6, targetX: star.x - edgeOffLog - 2, targetY: crackTopY, tier: heresyTier, seed: 0xc011, simTimeMs: p * 420, lifeProgress: 0.45 + p * 0.55, offsetX: ox, offsetY: oy });
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: star.x + edgeOffLog, originY: ARENA_FLOOR_Y - 8, targetX: star.x + edgeOffLog + 2, targetY: crackTopY + 4, tier: heresyTier, seed: 0xc019, simTimeMs: p * 420, lifeProgress: 0.45 + p * 0.55, offsetX: ox, offsetY: oy });
    return;
  }

  const bloomOuter = halfW + toSize(5.5);
  for (let py = bodyTop; py <= floorPx; py += 2) {
    for (let w = halfW; w <= bloomOuter; w += 1) {
      const k = (w <= halfW + 2 ? 0.52 : 0.24) * fade;
      compositor.addLightPixel(cx + w, py, 96, 224, 178, k);
      compositor.addLightPixel(cx - w, py, 96, 224, 178, k);
    }
  }
  addFloorClippedGlow(compositor, cx, floorPx - 2, baseRx + toSize(6), baseRy + toSize(5), 132, 218, 130, 0.52 * fade, maxFloorY);
  addFloorClippedGlow(compositor, cx, focusPx, focusRx * 0.72 + toSize(5), toSize(10), 72, 214, 255, 0.46 * fade, maxFloorY);
  if (p < 0.55) {
    const crossHalfX = snapPx(focusRx * 0.85);
    compositor.drawLineAlpha(cx - crossHalfX, focusPx - 1, cx + crossHalfX, focusPx - 1, INK_ABGR, fade);
    compositor.drawLineAlpha(cx - crossHalfX, focusPx + 1, cx + crossHalfX, focusPx + 1, INK_ABGR, fade);
    compositor.drawLineAlpha(cx - crossHalfX, focusPx, cx + crossHalfX, focusPx, hexToAbgr(pal.coreHex), fade);
  }
}

export function renderAstralOrbGravityRay(
  compositor: DualBufferCompositor, star: AstralOrbCollapsingStarVisual, ox = 0, oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  if (star.phase === 'inhale') renderGravityWellInhale(compositor, star, ox, oy, profile, heresyTier);
  else renderRisingCosmicPillar(compositor, star, ox, oy, profile, heresyTier);
}
