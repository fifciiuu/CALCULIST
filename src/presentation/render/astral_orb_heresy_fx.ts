import {
  ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT,
  type AstralOrbHeresySingularityVisual,
  type AstralOrbHeresySupernovaVisual,
  renderSmoothConcaveSupernova,
  renderSpinningEventHorizon,
} from './astral_orb_blackhole_fx.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, MAX_LIGHT_CHANNEL_VALUE,
  RENDER_SCALE, hexToAbgr, packAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow, drawObsidianRimGlowRing,
  isHeresyActive, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export {
  ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT,
  type AstralOrbHeresySingularityVisual,
  type AstralOrbHeresySupernovaVisual,
};

export const ASTRAL_ORB_HERESY_ORB_COUNT = 3;
export const ASTRAL_ORB_HERESY_TRAIL_CAP = 12;
export const ASTRAL_ORB_HERESY_HAND_TRAIL_CAP = 9;

export interface AstralOrbHeresyEclipseOrbVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2; readonly x: number; readonly y: number;
  readonly radiusPx: number; readonly spinRad: number; readonly alpha: number;
  readonly trailX: Float32Array; readonly trailY: Float32Array; readonly trailCount: number;
}
export interface AstralOrbHeresyFxVisual {
  readonly active: boolean; readonly heroWakeX: number; readonly heroWakeIntensity: number;
  readonly mainHandTrailXY?: Float32Array | undefined; readonly mainHandTrailCount?: number | undefined;
  readonly offHandTrailXY?: Float32Array | undefined; readonly offHandTrailCount?: number | undefined;
  readonly handTrailAlpha?: number | undefined;
  readonly claspStrainX?: number | undefined; readonly claspStrainY?: number | undefined;
  readonly claspStrainIntensity?: number | undefined;
  readonly orbs: readonly AstralOrbHeresyEclipseOrbVisual[];
  readonly singularity: AstralOrbHeresySingularityVisual;
  readonly supernova: AstralOrbHeresySupernovaVisual;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Smooth zero-alloc backdrop atmosphere pass for envLightSnuff (0..1) and explosive 1.35x re-ignition
export function renderEnvLightSnuffBackdropPass(
  compositor: DualBufferCompositor, envLightSnuff: number, envLightReignite: number,
): void {
  const s = clamp01(envLightSnuff); const r = clamp01(envLightReignite);
  if (s <= 0.004 && r <= 0.004) return;
  const w = compositor.width; const h = compositor.height;
  const color = compositor.colorPixels; const light = compositor.lightPixels;
  const floorRow = Math.min(h - 1, Math.max(0, INTERNAL_FLOOR_Y - compositor.bufferOriginY));

  if (s > 0.004) {
    const keep = 1 - s * 0.72; const floorR = 6 * s; const floorG = 5 * s; const floorB = 10 * s;
    for (let i = 0; i < color.length; i += 1) {
      const px = color[i] ?? 0;
      color[i] = packAbgr(
        Math.min(255, snapPx((px & 255) * keep + floorR)),
        Math.min(255, snapPx(((px >>> 8) & 255) * keep + floorG)),
        Math.min(255, snapPx(((px >>> 16) & 255) * keep + floorB)),
        255,
      );
    }
    const dirty = compositor.getLightDirtyRect();
    if (dirty) {
      const lKeep = Math.max(0, 1 - s);
      const yEnd = Math.min(h, dirty.y + dirty.height); const xEnd = Math.min(w, dirty.x + dirty.width);
      for (let py = dirty.y; py < yEnd; py += 1) {
        const row = py * w;
        for (let px = dirty.x; px < xEnd; px += 1) {
          const idx = row + px; const lp = light[idx] ?? 0;
          if (lp === 0) continue;
          if (lKeep <= 0.004) { light[idx] = 0; continue; }
          light[idx] = packAbgr(snapPx((lp & 255) * lKeep), snapPx(((lp >>> 8) & 255) * lKeep), snapPx(((lp >>> 16) & 255) * lKeep), 255);
        }
      }
    }
  }

  if (r > 0.004) {
    const dirty = compositor.getLightDirtyRect();
    if (dirty) {
      const boost = 1 + 0.35 * r;
      const yEnd = Math.min(floorRow + 1, dirty.y + dirty.height); const xEnd = Math.min(w, dirty.x + dirty.width);
      for (let py = dirty.y; py < yEnd; py += 1) {
        const row = py * w;
        for (let px = dirty.x; px < xEnd; px += 1) {
          const idx = row + px; const lp = light[idx] ?? 0;
          if (lp === 0) continue;
          light[idx] = packAbgr(
            Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx((lp & 255) * boost)),
            Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((lp >>> 8) & 255) * boost)),
            Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((lp >>> 16) & 255) * boost)),
            255,
          );
        }
      }
    }
    const addR = snapPx(22 * r); const addG = snapPx(11 * r); const addB = snapPx(8 * r);
    const limit = (floorRow + 1) * w;
    for (let i = 0; i < limit; i += 1) {
      const px = color[i] ?? 0;
      color[i] = packAbgr(Math.min(255, (px & 255) + addR), Math.min(255, ((px >>> 8) & 255) + addG), Math.min(255, ((px >>> 16) & 255) + addB), 255);
    }
  }
}

function drawClampedLine(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  abgr: number, alpha: number, minCeilY: number, maxFloorY: number,
): void {
  if ((y0 < minCeilY && y1 < minCeilY) || (y0 > maxFloorY && y1 > maxFloorY)) return;
  compositor.drawLineAlpha(x0, Math.max(minCeilY, Math.min(maxFloorY, y0)), x1, Math.max(minCeilY, Math.min(maxFloorY, y1)), abgr, alpha);
}

function renderHeroHoverWake(
  compositor: DualBufferCompositor, wakeX: number, intensity: number,
  tier: HeresyVisualTier, simTimeMs: number, oxPx: number, maxFloorY: number,
): void {
  const w = clamp01(intensity);
  if (w <= 0.04) return;
  const cx = toPx(wakeX) + oxPx; const cy = maxFloorY - 1;
  const rimCol = resolveHeresyRimAbgr(tier);
  const pulse = 1 + Math.sin(simTimeMs * 0.011) * 0.08;
  const rx = (8.5 + w * 4.5) * pulse * RENDER_SCALE; const ry = Math.max(1.8, 2.2 * RENDER_SCALE);
  const steps = Math.max(32, snapPx((rx + ry) * 3.6));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2 + simTimeMs * 0.004;
    const fx = snapPx(cx + Math.cos(a) * rx); const fy = snapPx(cy + Math.sin(a) * ry);
    if (fy > maxFloorY) continue;
    compositor.blendPixel(fx, Math.min(maxFloorY, fy + 1), INK_ABGR, 0.78 * w);
    compositor.blendPixel(fx, fy, i % 4 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid, 0.85 * w);
  }
  for (let i = 0; i < 4; i += 1) {
    const u = (simTimeMs * 0.0022 + i * 0.25) % 1; const side = i % 2 === 0 ? -1 : 1;
    const px = snapPx(cx + side * (4 + i * 2.4 + u * 4) * RENDER_SCALE);
    const py = snapPx(cy - (1.5 + u * 7.5) * RENDER_SCALE);
    if (py <= maxFloorY) {
      compositor.blendPixel(px, py + 1 <= maxFloorY ? py + 1 : py, INK_ABGR, (1 - u) * 0.8 * w);
      compositor.blendPixel(px, py, i === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, (1 - u) * 0.92 * w);
    }
  }
  drawObsidianRimGlowRing(compositor, cx, cy, 3, rx + toSize(3), tier, 0.26 * w, maxFloorY);
}

function renderClaspStrainSparks(
  compositor: DualBufferCompositor, sxLog: number, syLog: number, intensity: number,
  tier: HeresyVisualTier, simTimeMs: number, oxPx: number, oyPx: number, minCeilY: number, maxFloorY: number,
): void {
  const s = clamp01(intensity);
  if (s <= 0.04) return;
  const cx = toPx(sxLog) + oxPx;
  const cy = Math.max(minCeilY + 2, Math.min(maxFloorY - 2, toPx(syLog) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const bucket = Math.floor(simTimeMs / 34);

  for (let i = 0; i < 5; i += 1) {
    const h = Math.sin((bucket * 17.3 + i * 41.7)) * 43758.5453;
    const f = h - Math.floor(h);
    const ang = f * Math.PI * 2;
    const len = (2.8 + 4.8 * s * (0.4 + 0.6 * ((i * 37) % 10) / 10)) * RENDER_SCALE;
    const mx = cx + Math.cos(ang + 0.35) * (len * 0.55);
    const my = cy + Math.sin(ang + 0.35) * (len * 0.55);
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    drawClampedLine(compositor, cx, cy + 1, mx, my + 1, INK_ABGR, s * 0.8, minCeilY, maxFloorY);
    drawClampedLine(compositor, cx, cy, mx, my, i % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, s, minCeilY, maxFloorY);
    drawClampedLine(compositor, mx, my, ex, ey, rimCol, s * 0.85, minCeilY, maxFloorY);
  }
  drawObsidianRimGlowRing(compositor, cx, cy, 1.5, toSize(4.5 + s * 3.5), tier, 0.34 * s, maxFloorY);
}

function renderEclipseOrbs(
  compositor: DualBufferCompositor, orbs: readonly AstralOrbHeresyEclipseOrbVisual[],
  tier: HeresyVisualTier, oxPx: number, oyPx: number, minCeilY: number, maxFloorY: number,
): void {
  const rimCol = resolveHeresyRimAbgr(tier);
  for (let idx = 0; idx < orbs.length; idx += 1) {
    const orb = orbs[idx];
    if (!orb || !orb.active || orb.alpha <= 0.03) continue;
    const a = clamp01(orb.alpha);
    if (orb.trailCount >= 2) {
      for (let i = 0; i < orb.trailCount - 1; i += 1) {
        const ax = toPx(orb.trailX[i] ?? orb.x) + oxPx; const ay = toPx(orb.trailY[i] ?? orb.y) + oyPx;
        const bx = toPx(orb.trailX[i + 1] ?? orb.x) + oxPx; const by = toPx(orb.trailY[i + 1] ?? orb.y) + oyPx;
        const frac = (i + 1) / (orb.trailCount - 1);
        const f = frac * a;
        const dx = bx - ax; const dy = by - ay;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len; const ny = dx / len;
        const halfW = frac > 0.72 ? 2 : frac > 0.36 ? 1 : 0;
        drawClampedLine(compositor, ax + nx * (halfW + 1), ay + ny * (halfW + 1), bx + nx * (halfW + 1), by + ny * (halfW + 1), INK_ABGR, f * 0.88, minCeilY, maxFloorY);
        drawClampedLine(compositor, ax - nx * (halfW + 1), ay - ny * (halfW + 1), bx - nx * (halfW + 1), by - ny * (halfW + 1), INK_ABGR, f * 0.82, minCeilY, maxFloorY);
        for (let o = -halfW; o <= halfW; o += 1) {
          const col = o === 0 && halfW >= 2 ? OBSIDIAN_CRIMSON_ABGR.voidCore
            : Math.abs(o) === halfW ? (frac > 0.78 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol)
              : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
          drawClampedLine(compositor, ax + nx * o, ay + ny * o, bx + nx * o, by + ny * o, col, f, minCeilY, maxFloorY);
        }
      }
    }
    const cx = toPx(orb.x) + oxPx;
    const cy = Math.max(minCeilY + 4, Math.min(maxFloorY - 4, toPx(orb.y) + oyPx));
    const rOut = Math.max(3, snapPx(orb.radiusPx * RENDER_SCALE));
    const rRim = Math.max(2, rOut - 1); const rVoid = Math.max(1, snapPx(rOut * 0.62));
    const rOut2 = (rOut + 1) * (rOut + 1); const rRim2 = rRim * rRim; const rVoid2 = rVoid * rVoid;
    for (let dy = -(rOut + 1); dy <= rOut + 1; dy += 1) {
      const py = cy + dy;
      if (py < minCeilY || py > maxFloorY) continue;
      const dy2 = dy * dy;
      for (let dx = -(rOut + 1); dx <= rOut + 1; dx += 1) {
        const d2 = dx * dx + dy2;
        if (d2 > rOut2) continue;
        const col = d2 <= rVoid2 ? OBSIDIAN_CRIMSON_ABGR.voidCore
          : d2 <= rRim2 ? ((dx + dy) < -rVoid * 0.65 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol)
            : d2 > rOut * rOut ? INK_ABGR : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
        compositor.blendPixel(cx + dx, py, col, a);
      }
    }
    drawObsidianRimGlowRing(compositor, cx, cy, rVoid + 1, rOut + toSize(4.5), tier, (tier === 'arch_heresy' ? 0.54 : 0.44) * a, maxFloorY);
  }
}

// Sleek tapered obsidian-crimson conductor ribbon trailing Hero's open palms across Hits 1-3
function renderHandConductorRibbon(
  compositor: DualBufferCompositor, pts: Float32Array | undefined, count: number, alpha: number,
  tier: HeresyVisualTier, oxPx: number, oyPx: number, minCeilY: number, maxFloorY: number,
): void {
  const safeA = clamp01(alpha);
  if (!pts || count < 2 || safeA <= 0.04) return;
  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  for (let i = 1; i < count; i += 1) {
    const frac = i / Math.max(1, count - 1);
    const segA = safeA * (0.22 + 0.78 * frac);
    const x0 = toPx(pts[(i - 1) * 2] ?? 0) + oxPx; const y0 = toPx(pts[(i - 1) * 2 + 1] ?? 0) + oyPx;
    const x1 = toPx(pts[i * 2] ?? 0) + oxPx; const y1 = toPx(pts[i * 2 + 1] ?? 0) + oyPx;
    const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len; const ny = dx / len;
    const halfW = frac >= 0.65 ? 1 : 0;
    drawClampedLine(compositor, x0 + nx * (halfW + 1), y0 + ny * (halfW + 1), x1 + nx * (halfW + 1), y1 + ny * (halfW + 1), OBSIDIAN_CRIMSON_ABGR.backGlowDeep, segA * 0.85, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0 - nx * (halfW + 1), y0 - ny * (halfW + 1), x1 - nx * (halfW + 1), y1 - ny * (halfW + 1), OBSIDIAN_CRIMSON_ABGR.backGlowDeep, segA * 0.85, minCeilY, maxFloorY);
    for (let o = -halfW; o <= halfW; o += 1) {
      const col = o === 0 && frac > 0.75 ? OBSIDIAN_CRIMSON_ABGR.hotTip : o === 0 && halfW >= 1 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol;
      drawClampedLine(compositor, x0 + nx * o, y0 + ny * o, x1 + nx * o, y1 + ny * o, col, segA, minCeilY, maxFloorY);
    }
    if (frac >= 0.5) {
      const py = snapPx((y0 + y1) * 0.5 + ny * 1.5);
      if (py >= minCeilY && py <= maxFloorY) compositor.addLightPixel(snapPx((x0 + x1) * 0.5 + nx * 1.5), py, 255, cg, cb, 0.34 * segA);
    }
  }
  const tx = toPx(pts[(count - 1) * 2] ?? 0) + oxPx;
  const ty = Math.min(maxFloorY, Math.max(minCeilY, toPx(pts[(count - 1) * 2 + 1] ?? 0) + oyPx));
  compositor.fillRectAlpha(tx - 1, ty - 1, 2, 2, OBSIDIAN_CRIMSON_ABGR.hotTip, safeA);
  drawObsidianHotTipGlow(compositor, tx, ty, 0.45 * safeA, 1, maxFloorY);
}

export function renderAstralOrbHeresyFx(compositor: DualBufferCompositor, fx: AstralOrbHeresyFxVisual, ox = 0, oy = 0): void {
  if (!fx.active || !isHeresyActive(fx.tier)) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const minCeilY = Math.max(0, toPx(fx.singularity.safeCeilingY) + oyPx);
  if (fx.heroWakeIntensity > 0.04) renderHeroHoverWake(compositor, fx.heroWakeX, fx.heroWakeIntensity, fx.tier, fx.simTimeMs, oxPx, maxFloorY);
  const trailA = fx.handTrailAlpha ?? 0;
  if (trailA > 0.04) {
    renderHandConductorRibbon(compositor, fx.offHandTrailXY, fx.offHandTrailCount ?? 0, trailA, fx.tier, oxPx, oyPx, minCeilY, maxFloorY);
    renderHandConductorRibbon(compositor, fx.mainHandTrailXY, fx.mainHandTrailCount ?? 0, trailA, fx.tier, oxPx, oyPx, minCeilY, maxFloorY);
  }
  if ((fx.claspStrainIntensity ?? 0) > 0.04) {
    renderClaspStrainSparks(compositor, fx.claspStrainX ?? 0, fx.claspStrainY ?? 0, fx.claspStrainIntensity ?? 0, fx.tier, fx.simTimeMs, oxPx, oyPx, minCeilY, maxFloorY);
  }
  renderEclipseOrbs(compositor, fx.orbs, fx.tier, oxPx, oyPx, minCeilY, maxFloorY);
  if (fx.singularity.active) renderSpinningEventHorizon(compositor, fx.singularity, fx.tier, fx.simTimeMs, ox, oy, oxPx, oyPx, maxFloorY);
  if (fx.supernova.active) renderSmoothConcaveSupernova(compositor, fx.supernova, fx.tier, fx.simTimeMs, ox, oy, oxPx, oyPx, maxFloorY, fx.heroWakeX);
}
