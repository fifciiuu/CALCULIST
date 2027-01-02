import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, MAX_LIGHT_CHANNEL_VALUE,
  RENDER_SCALE, hexToAbgr, packAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianRimGlowRing,
  isHeresyActive, renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const ASTRAL_ORB_HERESY_ORB_COUNT = 3;
export const ASTRAL_ORB_HERESY_TRAIL_CAP = 10;
export const ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT = 16;

export interface AstralOrbHeresyEclipseOrbVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2; readonly x: number; readonly y: number;
  readonly radiusPx: number; readonly spinRad: number; readonly alpha: number;
  readonly trailX: Float32Array; readonly trailY: Float32Array; readonly trailCount: number;
}
export interface AstralOrbHeresySingularityVisual {
  readonly active: boolean; readonly x: number; readonly y: number; readonly radiusPx: number;
  readonly spinRad: number; readonly inhaleProgress: number; readonly pinpointProgress: number;
  readonly glintProgress: number; readonly safeCeilingY: number;
}
export interface AstralOrbHeresySupernovaVisual {
  readonly active: boolean; readonly x: number; readonly y: number; readonly progress: number;
  readonly radiusScale: number; readonly safeCeilingY: number;
}
export interface AstralOrbHeresyFxVisual {
  readonly active: boolean; readonly heroWakeX: number; readonly heroWakeIntensity: number;
  readonly orbs: readonly AstralOrbHeresyEclipseOrbVisual[];
  readonly singularity: AstralOrbHeresySingularityVisual;
  readonly supernova: AstralOrbHeresySupernovaVisual;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const STONE_FLECK_ABGR = hexToAbgr('#9da7bd');
const NEEDLE_ANGLES: readonly number[] = [
  0.22, 0.56, 0.94, 1.32, 1.84, 2.22, 2.58, 2.94, -0.24, -0.58, -0.96, -1.34, -1.82, -2.2, -2.56, -2.92,
];
const NEEDLE_SCALES: readonly number[] = [
  1.0, 0.72, 0.88, 0.64, 0.92, 0.74, 0.86, 0.68, 0.96, 0.7, 0.84, 0.62, 0.9, 0.76, 0.82, 0.66,
];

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

function plotClamped(
  compositor: DualBufferCompositor, px: number, py: number, abgr: number, alpha: number, minCeilY: number, maxFloorY: number,
): void {
  const sy = snapPx(py);
  if (sy >= minCeilY && sy <= maxFloorY) compositor.blendPixel(snapPx(px), sy, abgr, alpha);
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
        const f = ((i + 1) / orb.trailCount) * a;
        drawClampedLine(compositor, ax, ay + 1, bx, by + 1, INK_ABGR, f * 0.92, minCeilY, maxFloorY);
        drawClampedLine(compositor, ax, ay - 1, bx, by - 1, INK_ABGR, f * 0.72, minCeilY, maxFloorY);
        drawClampedLine(compositor, ax, ay, bx, by, f > 0.62 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid, f, minCeilY, maxFloorY);
      }
    }
    const cx = toPx(orb.x) + oxPx;
    const cy = Math.max(minCeilY + 4, Math.min(maxFloorY - 4, toPx(orb.y) + oyPx));
    const rOut = Math.max(4, snapPx(orb.radiusPx * RENDER_SCALE));
    const rRim = Math.max(3, rOut - 1); const rVoid = Math.max(2, snapPx(rOut * 0.62));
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

function drawTiltedAccretionHalf(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  tiltRad: number, spinRad: number, drawBackHalf: boolean, rimCol: number,
  alpha: number, minCeilY: number, maxFloorY: number,
): void {
  const ct = Math.cos(tiltRad); const st = Math.sin(tiltRad);
  const steps = Math.max(56, snapPx((rx + ry) * 4.4));
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2; const sa = Math.sin(a);
    if (drawBackHalf ? sa >= 0 : sa < 0) continue;
    const lx = Math.cos(a) * rx; const ly = sa * ry;
    const px = cx + lx * ct - ly * st; const py = cy + lx * st + ly * ct;
    plotClamped(compositor, px, py + 1.2, INK_ABGR, alpha * 0.92, minCeilY, maxFloorY);
    plotClamped(compositor, px, py - 1.2, INK_ABGR, alpha * 0.85, minCeilY, maxFloorY);
    plotClamped(compositor, px, py, i % 9 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : i % 3 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid, alpha, minCeilY, maxFloorY);
  }
}

function renderPinpointGlint(
  compositor: DualBufferCompositor, cx: number, cy: number, progress: number,
  tier: HeresyVisualTier, minCeilY: number, maxFloorY: number,
): void {
  const p = clamp01(progress);
  const env = p < 0.22 ? Math.sin((p / 0.22) * Math.PI * 0.5) : p <= 0.85 ? 1 : Math.sin(((1 - p) / 0.15) * Math.PI * 0.5);
  if (env <= 0.04) return;
  const rimCol = resolveHeresyRimAbgr(tier);
  const armH = (12 + 24 * env) * RENDER_SCALE; const armV = (9 + 18 * env) * RENDER_SCALE;
  const diag = (3 + 6 * env) * RENDER_SCALE;
  drawClampedLine(compositor, cx - armH - 1, cy + 1, cx + armH + 1, cy + 1, INK_ABGR, env * 0.9, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx + 1, cy - armV - 1, cx + 1, cy + armV + 1, INK_ABGR, env * 0.9, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx - armH, cy, cx + armH, cy, rimCol, env, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx, cy - armV, cx, cy + armV, rimCol, env, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx - armH * 0.65, cy, cx + armH * 0.65, cy, OBSIDIAN_CRIMSON_ABGR.hotTip, env, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx, cy - armV * 0.65, cx, cy + armV * 0.65, OBSIDIAN_CRIMSON_ABGR.hotTip, env, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx - diag, cy - diag, cx + diag, cy + diag, rimCol, env * 0.85, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx - diag, cy + diag, cx + diag, cy - diag, rimCol, env * 0.85, minCeilY, maxFloorY);
  compositor.fillRectAlpha(snapPx(cx) - 2, Math.max(minCeilY, Math.min(maxFloorY - 3, snapPx(cy) - 2)), 5, 5, INK_ABGR, env);
  compositor.fillRectAlpha(snapPx(cx) - 1, Math.max(minCeilY, Math.min(maxFloorY - 2, snapPx(cy) - 1)), 3, 3, OBSIDIAN_CRIMSON_ABGR.hotTip, env);
  drawObsidianRimGlowRing(compositor, cx, cy, 2, armV * 0.55, tier, 0.48 * env, maxFloorY);
}

function renderSingularity(
  compositor: DualBufferCompositor, sing: AstralOrbHeresySingularityVisual,
  tier: HeresyVisualTier, simTimeMs: number, ox: number, oy: number, oxPx: number, oyPx: number, maxFloorY: number,
): void {
  if (!sing.active) return;
  const minCeilY = Math.max(0, toPx(sing.safeCeilingY) + oyPx);
  const cx = toPx(sing.x) + oxPx; const cy = Math.max(minCeilY + 4, Math.min(maxFloorY - 4, toPx(sing.y) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier); const pin = clamp01(sing.pinpointProgress);

  if (pin < 0.56) {
    const collapseU = clamp01(pin / 0.56);
    const rPx = Math.max(2.5, sing.radiusPx * (1 - collapseU * collapseU * 0.92) * RENDER_SCALE);
    const rVoid = Math.max(2, snapPx(rPx * 0.84));
    const accRx = rPx * 1.68; const accRy = Math.max(3.5, rPx * 0.44); const tilt = -0.26;
    const ringAlpha = clamp01((1 - collapseU * 0.85) * (0.55 + sing.inhaleProgress * 0.45));

    drawTiltedAccretionHalf(compositor, cx, cy, accRx * 1.16, accRy * 1.14, tilt, sing.spinRad * 0.75, true, OBSIDIAN_CRIMSON_ABGR.backGlowBright, ringAlpha * 0.85, minCeilY, maxFloorY);
    drawTiltedAccretionHalf(compositor, cx, cy, accRx, accRy, tilt, sing.spinRad, true, rimCol, ringAlpha, minCeilY, maxFloorY);

    for (let i = 0; i < 12; i += 1) {
      const cycle = (simTimeMs * 0.0017 + i * 0.0833) % 1;
      const dist = rPx * (0.95 + (1 - cycle) * 1.75);
      const ang = sing.spinRad * 1.35 + (i / 12) * Math.PI * 2 + cycle * 2.4;
      const fx = cx + Math.cos(ang) * dist * 1.25; const fy = cy + Math.sin(ang) * dist * 0.78;
      const fx2 = cx + Math.cos(ang - 0.16) * (dist + 4.5) * 1.25; const fy2 = cy + Math.sin(ang - 0.16) * (dist + 4.5) * 0.78;
      const fa = Math.sin(cycle * Math.PI) * ringAlpha;
      if (fa <= 0.08) continue;
      drawClampedLine(compositor, fx, fy + 1, fx2, fy2 + 1, INK_ABGR, fa * 0.85, minCeilY, maxFloorY);
      drawClampedLine(compositor, fx, fy, fx2, fy2, i % 3 === 0 ? STONE_FLECK_ABGR : i % 2 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.hotTip, fa, minCeilY, maxFloorY);
    }

    const rOuter = snapPx(rPx + 2.2); const rOut2 = rOuter * rOuter; const rMid2 = rPx * rPx; const rVoid2 = rVoid * rVoid;
    for (let dy = -rOuter; dy <= rOuter; dy += 1) {
      const py = cy + dy;
      if (py < minCeilY || py > maxFloorY) continue;
      const dy2 = dy * dy;
      for (let dx = -rOuter; dx <= rOuter; dx += 1) {
        const d2 = dx * dx + dy2;
        if (d2 > rOut2) continue;
        if (d2 <= rVoid2) compositor.putPixel(cx + dx, py, OBSIDIAN_CRIMSON_ABGR.voidCore);
        else if (d2 <= rMid2) compositor.blendPixel(cx + dx, py, Math.abs(dy) >= rVoid * 0.62 && Math.abs(dx) <= rVoid * 0.75 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 1);
        else compositor.blendPixel(cx + dx, py, OBSIDIAN_CRIMSON_ABGR.backGlowMid, 0.92);
      }
    }

    drawTiltedAccretionHalf(compositor, cx, cy, accRx, accRy, tilt, sing.spinRad, false, rimCol, ringAlpha, minCeilY, maxFloorY);
    drawTiltedAccretionHalf(compositor, cx, cy, accRx * 1.16, accRy * 1.14, tilt, sing.spinRad * 0.75, false, OBSIDIAN_CRIMSON_ABGR.backGlowBright, ringAlpha * 0.85, minCeilY, maxFloorY);
    drawObsidianRimGlowRing(compositor, cx, cy, rVoid + 1.5, rPx + toSize(7.5), tier, (tier === 'arch_heresy' ? 0.6 : 0.48) * ringAlpha, maxFloorY);

    if (pin < 0.4) {
      renderHeresyArcCrackle(compositor, {
        mode: 'radial', originX: sing.x, originY: sing.y, radiusPx: sing.radiusPx * 1.35, tier, seed: 0xe701,
        simTimeMs, lifeProgress: 0.15 + sing.inhaleProgress * 0.7, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
      });
    }
  }

  if (pin > 0.15) {
    const pullAlpha = clamp01((pin - 0.15) / 0.85); const reach = (30 * (1 - pin) + 4) * RENDER_SCALE;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + pin * 1.2;
      drawClampedLine(compositor, cx + Math.cos(a) * reach, cy + Math.sin(a) * reach * 0.72, cx + Math.cos(a) * (reach * 0.25), cy + Math.sin(a) * (reach * 0.18), i % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, pullAlpha * 0.88, minCeilY, maxFloorY);
    }
    if (sing.glintProgress > 0.01) renderPinpointGlint(compositor, cx, cy, sing.glintProgress, tier, minCeilY, maxFloorY);
  }
}

function addSupernovaOuterLight(
  compositor: DualBufferCompositor, px: number, py: number, cx: number, cy: number,
  voidGuard2: number, cg: number, cb: number, weight: number, minCeilY: number, maxFloorY: number,
): void {
  const sx = snapPx(px); const sy = snapPx(py);
  if (sy < minCeilY || sy > maxFloorY) return;
  const dx = sx - cx; const dy = sy - cy;
  if (dx * dx + dy * dy > voidGuard2) compositor.addLightPixel(sx, sy, 255, cg, cb, weight);
}

function renderSupernova(
  compositor: DualBufferCompositor, sup: AstralOrbHeresySupernovaVisual,
  tier: HeresyVisualTier, simTimeMs: number, ox: number, oy: number, oxPx: number, oyPx: number, maxFloorY: number,
): void {
  if (!sup.active) return;
  const p = clamp01(sup.progress); const fade = p < 0.25 ? 1 : clamp01(1 - (p - 0.25) / 0.75);
  if (fade <= 0.03) return;
  const minCeilY = Math.max(0, toPx(sup.safeCeilingY) + oyPx);
  const cx = toPx(sup.x) + oxPx; const cy = Math.max(minCeilY + 6, Math.min(maxFloorY - 6, toPx(sup.y) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier); const scale = sup.radiusScale;
  const burst = 0.36 + 0.64 * (1 - Math.pow(1 - Math.min(1, p * 2.15), 4));
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const rCore = Math.max(3, snapPx((10.5 * (1 - p * 0.52) + 2.5) * scale * RENDER_SCALE));
  const voidGuard2 = (rCore + 1.5) * (rCore + 1.5);

  const shockRx = (22 + 94 * burst) * scale * RENDER_SCALE; const shockRy = (12 + 46 * burst) * scale * RENDER_SCALE;
  const ringSegs = 48;
  for (let i = 0; i < ringSegs; i += 1) {
    const a0 = (i / ringSegs) * Math.PI * 2; const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * shockRx; const y0 = cy + Math.sin(a0) * shockRy;
    const x1 = cx + Math.cos(a1) * shockRx; const y1 = cy + Math.sin(a1) * shockRy;
    drawClampedLine(compositor, x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.85, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0, y0 - 1, x1, y1 - 1, INK_ABGR, fade * 0.75, minCeilY, maxFloorY);
    const col = i % 6 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : i % 2 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
    drawClampedLine(compositor, x0, y0, x1, y1, col, fade, minCeilY, maxFloorY);
    if ((i & 1) === 0) addSupernovaOuterLight(compositor, x0, y0, cx, cy, voidGuard2, cg, cb, 0.42 * fade, minCeilY, maxFloorY);
  }

  for (let i = 0; i < ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT; i += 1) {
    const ang = NEEDLE_ANGLES[i] ?? 0; const nScale = NEEDLE_SCALES[i] ?? 0.8;
    const r0 = rCore + (8 + 38 * burst) * nScale * RENDER_SCALE; const r1 = r0 + (16 + 44 * burst) * nScale * RENDER_SCALE;
    const x0 = cx + Math.cos(ang) * r0; const y0 = cy + Math.sin(ang) * r0 * 0.68;
    const x1 = cx + Math.cos(ang) * r1; const y1 = cy + Math.sin(ang) * r1 * 0.68;
    drawClampedLine(compositor, x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.9, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0, y0, x1, y1, i % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade, minCeilY, maxFloorY);
  }

  const leftLenX = snapPx((72 + 106 * burst) * scale * RENDER_SCALE);
  const rightLenX = snapPx((96 + 150 * burst) * scale * RENDER_SCALE);
  const maxHalfH = Math.max(2, (7.4 * fade + 1.2) * scale * RENDER_SCALE);
  for (let dx = -leftLenX; dx <= rightLenX; dx += 1) {
    const span = dx < 0 ? leftLenX : rightLenX;
    const taper = Math.pow(1 - Math.abs(dx) / Math.max(1, span), 1.55);
    const hh = Math.max(0, snapPx(maxHalfH * taper)); const px = cx + dx;
    plotClamped(compositor, px, cy - hh - 1, INK_ABGR, fade, minCeilY, maxFloorY);
    plotClamped(compositor, px, cy + hh + 1, INK_ABGR, fade, minCeilY, maxFloorY);
    for (let dy = -hh; dy <= hh; dy += 1) {
      const ad = hh > 0 ? Math.abs(dy) / hh : 0;
      plotClamped(compositor, px, cy + dy, ad <= 0.34 ? OBSIDIAN_CRIMSON_ABGR.hotTip : ad <= 0.72 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright, fade, minCeilY, maxFloorY);
    }
    if ((dx & 1) === 0 && hh >= 1) {
      addSupernovaOuterLight(compositor, px, cy - hh - 2, cx, cy, voidGuard2, cg, cb, 0.44 * fade * taper, minCeilY, maxFloorY);
      addSupernovaOuterLight(compositor, px, cy + hh + 2, cx, cy, voidGuard2, cg, cb, 0.44 * fade * taper, minCeilY, maxFloorY);
    }
  }

  const halfLenV = snapPx((58 + 76 * burst) * scale * RENDER_SCALE);
  const upSpan = Math.min(Math.max(12, cy - minCeilY - 3), halfLenV);
  const downSpan = Math.min(Math.max(12, maxFloorY - cy - 2), halfLenV);
  const maxHalfW = Math.max(2, (6.8 * fade + 1.1) * scale * RENDER_SCALE);
  for (let dy = -upSpan; dy <= downSpan; dy += 1) {
    const py = cy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    const spanV = dy < 0 ? upSpan : downSpan;
    const taper = Math.pow(1 - Math.min(1, Math.abs(dy) / Math.max(1, spanV)), 1.55);
    const hw = Math.max(0, snapPx(maxHalfW * taper));
    compositor.blendPixel(cx - hw - 1, py, INK_ABGR, fade);
    compositor.blendPixel(cx + hw + 1, py, INK_ABGR, fade);
    for (let dx = -hw; dx <= hw; dx += 1) {
      const ad = hw > 0 ? Math.abs(dx) / hw : 0;
      compositor.blendPixel(cx + dx, py, ad <= 0.34 ? OBSIDIAN_CRIMSON_ABGR.hotTip : ad <= 0.72 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright, fade);
    }
    if ((dy & 1) === 0 && hw >= 1) {
      addSupernovaOuterLight(compositor, cx - hw - 2, py, cx, cy, voidGuard2, cg, cb, 0.42 * fade * taper, minCeilY, maxFloorY);
      addSupernovaOuterLight(compositor, cx + hw + 2, py, cx, cy, voidGuard2, cg, cb, 0.42 * fade * taper, minCeilY, maxFloorY);
    }
  }

  const diagSpan = snapPx((26 + 38 * burst) * scale * RENDER_SCALE);
  drawClampedLine(compositor, cx - diagSpan, cy - diagSpan, cx + diagSpan, cy + diagSpan, rimCol, fade * 0.85, minCeilY, maxFloorY);
  drawClampedLine(compositor, cx - diagSpan, cy + diagSpan, cx + diagSpan, cy - diagSpan, rimCol, fade * 0.85, minCeilY, maxFloorY);

  const rRim = rCore + 2; const rRim2 = rRim * rRim; const rCore2 = rCore * rCore;
  for (let dy = -rRim; dy <= rRim; dy += 1) {
    const py = cy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    const dy2 = dy * dy;
    for (let dx = -rRim; dx <= rRim; dx += 1) {
      const d2 = dx * dx + dy2;
      if (d2 > rRim2) continue;
      if (d2 <= rCore2) compositor.putPixel(cx + dx, py, OBSIDIAN_CRIMSON_ABGR.voidCore);
      else compositor.blendPixel(cx + dx, py, d2 <= (rCore + 1) * (rCore + 1) ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade);
    }
  }
  drawObsidianRimGlowRing(compositor, cx, cy, rCore + 1.5, rCore + toSize(9), tier, (tier === 'arch_heresy' ? 0.62 : 0.52) * fade, maxFloorY);
  renderHeresyArcCrackle(compositor, {
    mode: 'radial', originX: sup.x, originY: sup.y, radiusPx: (24 + 44 * burst) * scale,
    tier, seed: 0xe750, simTimeMs, lifeProgress: p, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
  });
}

export function renderAstralOrbHeresyFx(compositor: DualBufferCompositor, fx: AstralOrbHeresyFxVisual, ox = 0, oy = 0): void {
  if (!fx.active || !isHeresyActive(fx.tier)) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const minCeilY = Math.max(0, toPx(fx.singularity.safeCeilingY) + oyPx);
  if (fx.heroWakeIntensity > 0.04) renderHeroHoverWake(compositor, fx.heroWakeX, fx.heroWakeIntensity, fx.tier, fx.simTimeMs, oxPx, maxFloorY);
  renderEclipseOrbs(compositor, fx.orbs, fx.tier, oxPx, oyPx, minCeilY, maxFloorY);
  if (fx.singularity.active) renderSingularity(compositor, fx.singularity, fx.tier, fx.simTimeMs, ox, oy, oxPx, oyPx, maxFloorY);
  if (fx.supernova.active) renderSupernova(compositor, fx.supernova, fx.tier, fx.simTimeMs, ox, oy, oxPx, oyPx, maxFloorY);
}
