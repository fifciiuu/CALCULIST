import {
  type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianRimGlowRing,
  renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT = 18;

export interface AstralOrbHeresySingularityVisual {
  readonly active: boolean; readonly x: number; readonly y: number; readonly radiusPx: number;
  readonly spinRad: number; readonly inhaleProgress: number; readonly compressProgress?: number | undefined;
  readonly pinpointProgress: number; readonly glintProgress: number; readonly safeCeilingY: number;
}
export interface AstralOrbHeresySupernovaVisual {
  readonly active: boolean; readonly x: number; readonly y: number; readonly progress: number;
  readonly radiusScale: number; readonly safeCeilingY: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const RUBY_DEEP_ABGR = hexToAbgr('#7f1d1d');
const RUBY_MID_ABGR = hexToAbgr('#b91c1c');
const PLASMA_ORANGE_ABGR = hexToAbgr('#ef4444');
const STONE_FLECK_ABGR = hexToAbgr('#9da7bd');

const TAU = Math.PI * 2;
const FLARE_LUT_SIZE = 192;
const FLARE_R_LUT = new Float32Array(FLARE_LUT_SIZE);
const INV_TAU_LUT = FLARE_LUT_SIZE / TAU;

const NEEDLE_ANGLES = new Float32Array([
  0.14, 0.42, 0.74, 1.08, 1.98, 2.34, 2.68, 2.98,
  -0.16, -0.44, -0.76, -1.1, -1.42, -1.72, -2.02, -2.36, -2.68, -2.98,
]);
const NEEDLE_SCALES = new Float32Array([
  1.0, 0.78, 0.88, 0.62, 0.64, 0.86, 0.74, 0.94,
  0.98, 0.76, 0.9, 0.72, 0.68, 0.66, 0.74, 0.88, 0.72, 0.92,
]);
const KNOT_PHASES = new Float32Array([0.0, 1.95, 3.85, 5.15]);

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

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

function addOuterLight(
  compositor: DualBufferCompositor, px: number, py: number, cx: number, cy: number,
  voidGuard2: number, cg: number, cb: number, weight: number, minCeilY: number, maxFloorY: number,
): void {
  const sx = snapPx(px); const sy = snapPx(py);
  if (sy < minCeilY || sy > maxFloorY) return;
  const dx = sx - cx; const dy = sy - cy;
  if (dx * dx + dy * dy > voidGuard2) compositor.addLightPixel(sx, sy, 255, cg, cb, weight);
}

function wrapDeltaAngle(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

function drawSpinningAccretionHalf(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  tiltRad: number, spinRad: number, drawBackHalf: boolean, rimCol: number,
  alpha: number, thicknessPx: number, minCeilY: number, maxFloorY: number,
): void {
  const ct = Math.cos(tiltRad); const st = Math.sin(tiltRad);
  const steps = Math.max(64, snapPx((rx + ry) * 4.8));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * TAU; const sa = Math.sin(a);
    if (drawBackHalf ? sa >= 0 : sa < 0) continue;
    const lx = Math.cos(a) * rx; const ly = sa * ry;
    const px = cx + lx * ct - ly * st; const py = cy + lx * st + ly * ct;
    let knotPeak = 0;
    for (let k = 0; k < KNOT_PHASES.length; k += 1) {
      const d = wrapDeltaAngle(a, spinRad + (KNOT_PHASES[k] ?? 0));
      const g = Math.max(0, 1 - Math.abs(d) / (d >= 0 ? 0.24 : 0.62));
      if (g > knotPeak) knotPeak = g;
    }
    const swirlBand = 0.5 + 0.5 * Math.sin(a * 2 - spinRad * 2);
    const col = knotPeak > 0.72 ? OBSIDIAN_CRIMSON_ABGR.hotTip
      : knotPeak > 0.36 ? rimCol
        : swirlBand > 0.58 ? PLASMA_ORANGE_ABGR : swirlBand > 0.24 ? RUBY_MID_ABGR : RUBY_DEEP_ABGR;
    const bandA = alpha * (0.48 + 0.52 * Math.max(knotPeak, swirlBand * 0.75));
    const halfT = knotPeak > 0.55 ? thicknessPx : Math.max(0, thicknessPx - 1);
    plotClamped(compositor, px, py + halfT + 1, INK_ABGR, bandA * 0.9, minCeilY, maxFloorY);
    plotClamped(compositor, px, py - halfT - 1, INK_ABGR, bandA * 0.85, minCeilY, maxFloorY);
    for (let t = -halfT; t <= halfT; t += 1) {
      plotClamped(compositor, px, py + t, t === 0 ? col : knotPeak > 0.5 ? rimCol : RUBY_MID_ABGR, bandA, minCeilY, maxFloorY);
    }
  }
}

function drawEinsteinLensingArch(
  compositor: DualBufferCompositor, cx: number, cy: number, rPx: number, spinRad: number,
  rimCol: number, alpha: number, minCeilY: number, maxFloorY: number,
): void {
  const archR = rPx + 2.4 * RENDER_SCALE;
  const steps = Math.max(36, snapPx(archR * 3.4));
  for (let i = 0; i <= steps; i += 1) {
    const a = -Math.PI + (i / steps) * Math.PI;
    const px = cx + Math.cos(a) * archR * 1.06; const py = cy + Math.sin(a) * archR * 0.96;
    const wave = 0.5 + 0.5 * Math.sin(a * 2 + spinRad * 1.6);
    const la = alpha * (0.38 + 0.55 * wave) * Math.sin((i / steps) * Math.PI);
    if (la <= 0.06) continue;
    plotClamped(compositor, px, py - 1, INK_ABGR, la * 0.85, minCeilY, maxFloorY);
    plotClamped(compositor, px, py, wave > 0.8 ? OBSIDIAN_CRIMSON_ABGR.hotTip : wave > 0.42 ? rimCol : RUBY_MID_ABGR, la, minCeilY, maxFloorY);
  }
}

function drawSpiralingInfallStreams(
  compositor: DualBufferCompositor, cx: number, cy: number, rPx: number, rVoid: number,
  spinRad: number, simTimeMs: number, rimCol: number, alpha: number, minCeilY: number, maxFloorY: number,
): void {
  for (let i = 0; i < 12; i += 1) {
    const cycle = (simTimeMs * 0.0021 + i / 12) % 1;
    const streamA = Math.sin(cycle * Math.PI) * alpha;
    if (streamA <= 0.08) continue;
    const col = i % 4 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : i % 3 === 0 ? STONE_FLECK_ABGR : rimCol;
    const baseAng = spinRad * 1.15 + (i / 12) * TAU;
    let prevX = 0; let prevY = 0;
    for (let s = 0; s < 4; s += 1) {
      const u = clamp01(cycle - s * 0.085);
      const dist = rVoid + (rPx * 1.65 + 4 * RENDER_SCALE) * Math.pow(1 - u, 1.35);
      const ang = baseAng + u * 2.55;
      const sx = cx + Math.cos(ang) * dist * 1.24; const sy = cy + Math.sin(ang) * dist * 0.72;
      if (s > 0) {
        const segA = streamA * (1 - s * 0.22);
        drawClampedLine(compositor, prevX, prevY + 1, sx, sy + 1, INK_ABGR, segA * 0.82, minCeilY, maxFloorY);
        drawClampedLine(compositor, prevX, prevY, sx, sy, s === 1 ? col : RUBY_MID_ABGR, segA, minCeilY, maxFloorY);
      }
      prevX = sx; prevY = sy;
    }
  }
}

function renderDeadAirPinpoint(
  compositor: DualBufferCompositor, cx: number, cy: number, pinU: number,
  tier: HeresyVisualTier, minCeilY: number, maxFloorY: number,
): void {
  const rimCol = resolveHeresyRimAbgr(tier);
  const breath = 1 + Math.sin(pinU * TAU) * 0.08;
  const tipH = 7.4 * breath * RENDER_SCALE; const tipV = 6.2 * breath * RENDER_SCALE;
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const scx = snapPx(cx); const scy = snapPx(cy);
  const spanX = snapPx(tipH) + 1; const spanY = snapPx(tipV) + 1;

  for (let dy = -spanY; dy <= spanY; dy += 1) {
    const py = scy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    const pyPow = Math.pow(Math.abs(dy) / Math.max(1, tipV), 0.52);
    for (let dx = -spanX; dx <= spanX; dx += 1) {
      const val = Math.pow(Math.abs(dx) / Math.max(1, tipH), 0.52) + pyPow;
      if (val > 1.18) continue;
      if (val > 1.0) compositor.blendPixel(scx + dx, py, INK_ABGR, 0.82);
      else compositor.blendPixel(scx + dx, py, val < 0.55 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, clamp01(1.08 - val * 0.45));
    }
  }
  for (let dy = -2; dy <= 2; dy += 1) {
    const py = scy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    for (let dx = -2; dx <= 2; dx += 1) {
      const d2 = dx * dx + dy * dy;
      if (d2 > 5) continue;
      if (d2 === 0) compositor.putPixel(scx, py, OBSIDIAN_CRIMSON_ABGR.voidCore);
      else compositor.blendPixel(scx + dx, py, d2 <= 2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, d2 <= 2 ? 1 : 0.95);
    }
  }
  const glowR = snapPx(10.5 * RENDER_SCALE);
  for (let dy = -glowR; dy <= glowR; dy += 1) {
    const py = scy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    for (let dx = -glowR; dx <= glowR; dx += 1) {
      const d2 = dx * dx + dy * dy;
      if (d2 > 2 && d2 <= glowR * glowR) compositor.addLightPixel(scx + dx, py, 255, cg, cb, (1 - Math.sqrt(d2) / glowR) * 0.42);
    }
  }
}

// Back accretion + Einstein arch -> unwashed #08070d void core -> front plasma bands & 12 infall streams
export function renderSpinningEventHorizon(
  compositor: DualBufferCompositor, sing: AstralOrbHeresySingularityVisual,
  tier: HeresyVisualTier, simTimeMs: number, ox: number, oy: number, oxPx: number, oyPx: number, maxFloorY: number,
): void {
  if (!sing.active) return;
  const minCeilY = Math.max(0, toPx(sing.safeCeilingY) + oyPx);
  const cx = toPx(sing.x) + oxPx;
  const cy = Math.max(minCeilY + 4, Math.min(maxFloorY - 4, toPx(sing.y) + oyPx));
  const pin = clamp01(sing.pinpointProgress);
  if (pin > 0.001) { renderDeadAirPinpoint(compositor, cx, cy, pin, tier, minCeilY, maxFloorY); return; }
  if (sing.radiusPx <= 0.35) return;

  const rPx = Math.max(1.5, sing.radiusPx * RENDER_SCALE);
  const rVoid = Math.max(2, snapPx(rPx * 0.84));
  const rimCol = resolveHeresyRimAbgr(tier);
  const accRx = rPx * 1.84; const accRy = Math.max(3.2, rPx * 0.46);
  const tilt = -0.26; const ringAlpha = clamp01(0.42 + sing.inhaleProgress * 0.58);
  const bandThick = rPx >= 14 ? 2 : 1;

  drawSpinningAccretionHalf(compositor, cx, cy, accRx * 1.22, accRy * 1.18, tilt, sing.spinRad * 0.72 + 1.1, true, RUBY_MID_ABGR, ringAlpha * 0.78, 1, minCeilY, maxFloorY);
  drawSpinningAccretionHalf(compositor, cx, cy, accRx, accRy, tilt, sing.spinRad, true, rimCol, ringAlpha, bandThick, minCeilY, maxFloorY);
  if (rPx >= 6) drawEinsteinLensingArch(compositor, cx, cy, rPx, sing.spinRad, rimCol, ringAlpha * 0.9, minCeilY, maxFloorY);

  const rOuter = snapPx(rPx + 1.8);
  const rOut2 = rOuter * rOuter; const rMid2 = rPx * rPx; const rVoid2 = rVoid * rVoid;
  const shimA = sing.spinRad * 1.35; const shimB = shimA + Math.PI;
  for (let dy = -rOuter; dy <= rOuter; dy += 1) {
    const py = cy + dy;
    if (py < minCeilY || py > maxFloorY) continue;
    const dy2 = dy * dy;
    for (let dx = -rOuter; dx <= rOuter; dx += 1) {
      const d2 = dx * dx + dy2;
      if (d2 > rOut2) continue;
      if (d2 <= rVoid2) compositor.putPixel(cx + dx, py, OBSIDIAN_CRIMSON_ABGR.voidCore);
      else if (d2 <= rMid2) {
        const ang = Math.atan2(dy, dx);
        const dA = Math.abs(wrapDeltaAngle(ang, shimA)); const dB = Math.abs(wrapDeltaAngle(ang, shimB));
        compositor.blendPixel(cx + dx, py, dA < 0.56 ? OBSIDIAN_CRIMSON_ABGR.hotTip : dA < 1.05 || dB < 0.45 ? rimCol : RUBY_MID_ABGR, 1);
      } else compositor.blendPixel(cx + dx, py, RUBY_DEEP_ABGR, 0.88);
    }
  }

  drawSpinningAccretionHalf(compositor, cx, cy, accRx, accRy, tilt, sing.spinRad, false, rimCol, ringAlpha, bandThick, minCeilY, maxFloorY);
  drawSpinningAccretionHalf(compositor, cx, cy, accRx * 1.22, accRy * 1.18, tilt, sing.spinRad * 0.72 + 1.1, false, PLASMA_ORANGE_ABGR, ringAlpha * 0.82, 1, minCeilY, maxFloorY);
  drawSpiralingInfallStreams(compositor, cx, cy, rPx, rVoid, sing.spinRad, simTimeMs, rimCol, ringAlpha, minCeilY, maxFloorY);
  drawObsidianRimGlowRing(compositor, cx, cy, rVoid + 1.5, rPx + toSize(7.5), tier, (tier === 'arch_heresy' ? 0.58 : 0.46) * ringAlpha, maxFloorY);
  if (rPx >= 8) {
    renderHeresyArcCrackle(compositor, {
      mode: 'radial', originX: sing.x, originY: sing.y, radiusPx: sing.radiusPx * 1.38, tier, seed: 0xe701,
      simTimeMs, lifeProgress: 0.14 + (sing.compressProgress ?? sing.inhaleProgress) * 0.72, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
    });
  }
}

function drawTiltedShockRing(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  tiltRad: number, colHot: number, colRim: number, colDeep: number, fade: number,
  voidGuard2: number, cg: number, cb: number, minCeilY: number, maxFloorY: number,
): void {
  const ct = Math.cos(tiltRad); const st = Math.sin(tiltRad);
  for (let i = 0; i < 56; i += 1) {
    const a0 = (i / 56) * TAU; const a1 = ((i + 1) / 56) * TAU;
    const lx0 = Math.cos(a0) * rx; const ly0 = Math.sin(a0) * ry;
    const lx1 = Math.cos(a1) * rx; const ly1 = Math.sin(a1) * ry;
    const x0 = cx + lx0 * ct - ly0 * st; const y0 = cy + lx0 * st + ly0 * ct;
    const x1 = cx + lx1 * ct - ly1 * st; const y1 = cy + lx1 * st + ly1 * ct;
    if (y0 > maxFloorY - 1 && y1 > maxFloorY - 1) continue;
    drawClampedLine(compositor, x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.84, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0, y0 - 1, x1, y1 - 1, INK_ABGR, fade * 0.72, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0, y0, x1, y1, i % 7 === 0 ? colHot : i % 2 === 0 ? colRim : colDeep, fade, minCeilY, maxFloorY);
    if ((i & 1) === 0 && y0 <= maxFloorY) addOuterLight(compositor, x0, y0, cx, cy, voidGuard2, cg, cb, 0.36 * fade, minCeilY, maxFloorY);
  }
}

function renderFloorDeflectedPlumes(
  compositor: DualBufferCompositor, cx: number, cy: number, shockRx: number, shockRy: number,
  burst: number, fade: number, rimCol: number, voidGuard2: number, cg: number, cb: number, minCeilY: number, maxFloorY: number,
): void {
  const dyFloor = maxFloorY - cy;
  if (shockRy <= dyFloor - 2 || dyFloor <= 2) return;
  const normY = clamp01(dyFloor / Math.max(1, shockRy));
  const hitHalfX = Math.sqrt(Math.max(0, 1 - normY * normY)) * shockRx;
  const plumeLen = (28 + 52 * burst) * RENDER_SCALE;
  const plumeLift = (9 + 12 * burst) * RENDER_SCALE;

  for (const dir of [-1, 1] as const) {
    const startX = cx + dir * Math.max(6, hitHalfX * 0.42);
    for (let s = 0; s < 26; s += 1) {
      const u0 = s / 26; const u1 = (s + 1) / 26;
      const x0 = startX + dir * u0 * plumeLen; const x1 = startX + dir * u1 * plumeLen;
      const y0 = maxFloorY - 1 - Math.pow(u0, 1.55) * plumeLift;
      const y1 = maxFloorY - 1 - Math.pow(u1, 1.55) * plumeLift;
      const a = fade * (1 - u0 * 0.68);
      if (a <= 0.05) continue;
      drawClampedLine(compositor, x0, maxFloorY, x1, maxFloorY, u0 < 0.55 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, a, minCeilY, maxFloorY);
      drawClampedLine(compositor, x0, maxFloorY - 1, x1, maxFloorY - 1, u0 < 0.35 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, a * 0.9, minCeilY, maxFloorY);
      drawClampedLine(compositor, x0, y0 - 3, x1, y1 - 3, INK_ABGR, a * 0.85, minCeilY, maxFloorY);
      drawClampedLine(compositor, x0, y0 - 2, x1, y1 - 2, RUBY_MID_ABGR, a * 0.9, minCeilY, maxFloorY);
      drawClampedLine(compositor, x0, y0 - 1, x1, y1 - 1, u0 < 0.4 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, a, minCeilY, maxFloorY);
      drawClampedLine(compositor, x0, y0, x1, y1, u0 < 0.55 ? OBSIDIAN_CRIMSON_ABGR.hotTip : PLASMA_ORANGE_ABGR, a * 0.92, minCeilY, maxFloorY);
      if ((s & 1) === 0) addOuterLight(compositor, x0, y0 - 2, cx, cy, voidGuard2, cg, cb, 0.42 * a, minCeilY, maxFloorY);
    }
    for (let d = 0; d < 6; d += 1) {
      const du = (d + 0.4) / 6;
      const dx = startX + dir * (du * plumeLen * 1.18);
      const py = Math.min(maxFloorY, snapPx(maxFloorY - (3 + Math.sin(du * Math.PI) * plumeLift * 1.3)));
      if (py >= minCeilY) compositor.blendPixel(snapPx(dx), py, (d & 1) === 0 ? STONE_FLECK_ABGR : OBSIDIAN_CRIMSON_ABGR.hotTip, fade * 0.9);
    }
  }
}

function concaveWingLobe(phi: number, axisAng: number, halfWidthRad: number, sharpness: number): number {
  const d = Math.abs(wrapDeltaAngle(phi, axisAng));
  return d >= halfWidthRad ? 0 : Math.pow(1 - d / halfWidthRad, sharpness);
}

// Smooth linearly-interpolated concave astroid star-flare + floor-deflected shock plumes (0 void washout, 0 sub-floor bleed)
export function renderSmoothConcaveSupernova(
  compositor: DualBufferCompositor, sup: AstralOrbHeresySupernovaVisual,
  tier: HeresyVisualTier, simTimeMs: number, ox: number, oy: number, oxPx: number, oyPx: number, maxFloorY: number, heroWakeX = 114,
): void {
  if (!sup.active) return;
  const p = clamp01(sup.progress);
  const fade = p < 0.24 ? 1 : clamp01(1 - (p - 0.24) / 0.76);
  if (fade <= 0.03) return;
  const minCeilY = Math.max(0, toPx(sup.safeCeilingY) + oyPx);
  const cx = toPx(sup.x) + oxPx;
  const cy = Math.max(minCeilY + 6, Math.min(maxFloorY - 6, toPx(sup.y) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier); const scale = sup.radiusScale;
  const burst = 0.32 + 0.68 * (1 - Math.pow(1 - Math.min(1, p * 2.1), 4));
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const corePulse = p < 0.22 ? 0.65 + (p / 0.22) * 0.45 : Math.max(0.24, 1.1 - ((p - 0.22) / 0.78) * 0.86);
  const rCore = Math.max(3, snapPx(11.0 * corePulse * scale * RENDER_SCALE));
  const voidGuard2 = (rCore + 1.5) * (rCore + 1.5);

  const shockRx = (26 + 96 * burst) * scale * RENDER_SCALE;
  const shockRy = (16 + 52 * burst) * scale * RENDER_SCALE;
  drawTiltedShockRing(compositor, cx, cy, shockRx, shockRy, -0.14, OBSIDIAN_CRIMSON_ABGR.hotTip, rimCol, RUBY_MID_ABGR, fade, voidGuard2, cg, cb, minCeilY, maxFloorY);
  drawTiltedShockRing(compositor, cx, cy, shockRx * 0.84, shockRy * 1.18, 0.28, rimCol, RUBY_MID_ABGR, RUBY_DEEP_ABGR, fade * 0.85, voidGuard2, cg, cb, minCeilY, maxFloorY);
  renderFloorDeflectedPlumes(compositor, cx, cy, shockRx, shockRy, burst, fade, rimCol, voidGuard2, cg, cb, minCeilY, maxFloorY);

  for (let i = 0; i < ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT; i += 1) {
    const ang = NEEDLE_ANGLES[i] ?? 0; const nScale = NEEDLE_SCALES[i] ?? 0.8;
    const r0 = rCore + (10 + 30 * burst) * nScale * RENDER_SCALE;
    const r1 = r0 + (16 + 40 * burst) * nScale * RENDER_SCALE;
    const x0 = cx + Math.cos(ang) * r0; const y0 = cy + Math.sin(ang) * r0 * 0.68;
    const x1 = cx + Math.cos(ang) * r1; const y1 = cy + Math.sin(ang) * r1 * 0.68;
    drawClampedLine(compositor, x0, y0 + 1, x1, y1 + 1, INK_ABGR, fade * 0.86, minCeilY, maxFloorY);
    drawClampedLine(compositor, x0, y0, x1, y1, (i & 1) === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade, minCeilY, maxFloorY);
  }

  const coreBelly = rCore * (1.28 + 0.16 * fade);
  const heroClearPx = Math.max(18, cx - (toPx(heroWakeX + 28) + oxPx) - coreBelly);
  const leftSpan = Math.min((54 + 78 * burst) * scale * RENDER_SCALE, heroClearPx);
  const rightSpan = (84 + 128 * burst) * scale * RENDER_SCALE;
  const diagSpan = (40 + 62 * burst) * scale * RENDER_SCALE;
  const upSpan = Math.min(Math.max(12, cy - minCeilY - 5 - coreBelly), (38 + 54 * burst) * scale * RENDER_SCALE);
  const downSpan = Math.max(0, Math.min((maxFloorY - cy - 11) - coreBelly, (10 + 12 * burst) * scale * RENDER_SCALE));
  let maxLeft = 0; let maxRight = 0; let maxUp = 0; let maxDown = 0;

  for (let i = 0; i < FLARE_LUT_SIZE; i += 1) {
    const phi = -Math.PI + (i / FLARE_LUT_SIZE) * TAU;
    const lR = rightSpan * concaveWingLobe(phi, 0, 0.54, 2.55);
    const lL = leftSpan * concaveWingLobe(phi, Math.PI, 0.52, 2.55);
    const lDR = diagSpan * concaveWingLobe(phi, -0.58, 0.36, 2.75);
    const lDL = diagSpan * 0.88 * concaveWingLobe(phi, -(Math.PI - 0.58), 0.36, 2.75);
    const lU = upSpan * concaveWingLobe(phi, -Math.PI * 0.5, 0.38, 2.65);
    const lD = downSpan * concaveWingLobe(phi, Math.PI * 0.5, 0.44, 2.2);
    const maxR = coreBelly + Math.sqrt(lR * lR + lL * lL + lDR * lDR + lDL * lDL + lU * lU + lD * lD);
    FLARE_R_LUT[i] = maxR;
    const ex = Math.cos(phi) * maxR; const ey = Math.sin(phi) * maxR;
    if (-ex > maxLeft) maxLeft = -ex;
    if (ex > maxRight) maxRight = ex;
    if (-ey > maxUp) maxUp = -ey;
    if (ey > maxDown) maxDown = ey;
  }

  const yMin = Math.max(minCeilY, snapPx(cy - maxUp - 2)); const yMax = Math.min(maxFloorY, snapPx(cy + maxDown + 2));
  const xMin = snapPx(cx - maxLeft - 2); const xMax = snapPx(cx + maxRight + 2);
  const rCore2 = rCore * rCore; const rInnerRing2 = (rCore + 2.2) * (rCore + 2.2);

  for (let py = yMin; py <= yMax; py += 1) {
    const dy = py - cy; const dy2 = dy * dy;
    for (let px = xMin; px <= xMax; px += 1) {
      const dx = px - cx; const d2 = dx * dx + dy2;
      if (d2 <= rCore2) { compositor.putPixel(px, py, OBSIDIAN_CRIMSON_ABGR.voidCore); continue; }
      const fIdx = (Math.atan2(dy, dx) + Math.PI) * INV_TAU_LUT;
      const base = Math.floor(fIdx);
      const idx0 = ((base % FLARE_LUT_SIZE) + FLARE_LUT_SIZE) % FLARE_LUT_SIZE;
      const r0Lut = FLARE_R_LUT[idx0] ?? coreBelly;
      const maxR = r0Lut + ((FLARE_R_LUT[(idx0 + 1) % FLARE_LUT_SIZE] ?? coreBelly) - r0Lut) * (fIdx - base);
      const inkR = maxR + 1.35;
      if (d2 > inkR * inkR) continue;
      const r = Math.sqrt(d2);
      if (r > maxR) {
        compositor.blendPixel(px, py, INK_ABGR, fade * 0.94);
        if (((px ^ py) & 1) === 0 && d2 > voidGuard2) compositor.addLightPixel(px, py, 255, cg, cb, 0.36 * fade);
      } else if (d2 <= rInnerRing2) {
        compositor.blendPixel(px, py, OBSIDIAN_CRIMSON_ABGR.hotTip, fade);
      } else {
        const u = (r - rCore) / Math.max(1, maxR - rCore);
        const col = u <= 0.36 ? OBSIDIAN_CRIMSON_ABGR.hotTip : u <= 0.68 ? rimCol : u <= 0.88 ? PLASMA_ORANGE_ABGR : RUBY_MID_ABGR;
        compositor.blendPixel(px, py, col, fade * (u > 0.84 ? 0.9 : 1));
      }
    }
  }

  drawObsidianRimGlowRing(compositor, cx, cy, rCore + 1.5, rCore + toSize(9.5), tier, (tier === 'arch_heresy' ? 0.6 : 0.5) * fade, maxFloorY);
  renderHeresyArcCrackle(compositor, {
    mode: 'radial', originX: sup.x, originY: sup.y, radiusPx: (24 + 44 * burst) * scale,
    tier, seed: 0xe750, simTimeMs, lifeProgress: p, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
  });
}
