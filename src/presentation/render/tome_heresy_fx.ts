import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowRing, isHeresyActive, renderHeresyArcCrackle,
  renderHeresyFinisherGlint, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const TOME_HERESY_SEAL_COUNT = 3;
export const TOME_HERESY_SHARD_COUNT = 8;
export const TOME_HERESY_IMPLOSION_PEAK_VOID_LOGICAL_PX = 16.5;

export interface TomeHeresySealVisual {
  readonly index: 0 | 1 | 2;
  readonly x: number; readonly y: number; readonly diameterPx: number;
  readonly spinRad: number; readonly alpha: number; readonly scale: number;
  readonly inFlight: boolean; readonly flightProgress: number;
}
export interface TomeHeresyFxVisual {
  readonly active: boolean;
  readonly seals: readonly TomeHeresySealVisual[];
  readonly tethersActive: boolean;
  readonly tetherIntensity: number;
  readonly cageCenterX: number; readonly cageCenterY: number;
  readonly bookX: number; readonly bookY: number;
  readonly glintActive: boolean; readonly glintProgress: number;
  readonly snapBurstActive: boolean; readonly snapBurstX: number; readonly snapBurstY: number; readonly snapBurstProgress: number;
  readonly implosionActive: boolean; readonly implosionX: number; readonly implosionY: number;
  readonly implosionProgress: number; readonly implosionRadiusScale: number;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}
export interface TomeHeresyImplosionGeometry {
  readonly visible: boolean; readonly phase: 'pinch' | 'expand' | 'dissolve';
  readonly voidRadiusPx: number; readonly outerRadiusPx: number; readonly alpha: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const PARCHMENT_LIT_ABGR = hexToAbgr('#f3ead8');
const PARCHMENT_DARK_ABGR = hexToAbgr('#d8cbb4');
const ASH_DARK_ABGR = hexToAbgr('#3e202c');
const ASH_MID_ABGR = hexToAbgr('#5c1d2e');
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function drawClampedLine(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  abgr: number, alpha: number, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const py = snapPx(y0 + dy * u);
    if (py < minY || py > maxY) continue;
    const px = snapPx(x0 + dx * u);
    if (alpha >= 0.96) compositor.putPixel(px, py, abgr);
    else compositor.blendPixel(px, py, abgr, alpha);
  }
}

function drawClampedRing(
  compositor: DualBufferCompositor, cx: number, cy: number, radius: number, steps: number,
  colorAbgr: number, alpha: number, tickAbgr: number, spinRad: number, tickEvery: number,
  minY: number, maxY: number, doubleInk = false,
): void {
  const safeR = Math.max(2, radius);
  const effSteps = doubleInk ? Math.max(steps, snapPx(safeR * 6.8)) : steps;
  const effTick = tickEvery > 0 ? Math.max(2, Math.floor((tickEvery * effSteps) / Math.max(1, steps))) : 0;
  for (let i = 0; i < effSteps; i += 1) {
    const a = spinRad + (i / effSteps) * Math.PI * 2;
    const ca = Math.cos(a); const sa = Math.sin(a);
    if (doubleInk) {
      const pyO = snapPx(cy + sa * (safeR + 1.2)); const pyI = snapPx(cy + sa * (safeR - 1.2));
      if (pyO >= minY && pyO <= maxY) compositor.blendPixel(snapPx(cx + ca * (safeR + 1.2)), pyO, INK_ABGR, alpha);
      if (pyI >= minY && pyI <= maxY) compositor.blendPixel(snapPx(cx + ca * (safeR - 1.2)), pyI, INK_ABGR, alpha);
    } else {
      const py = snapPx(cy + sa * safeR);
      if (py + 1 >= minY && py + 1 <= maxY) compositor.blendPixel(snapPx(cx + ca * safeR), py + 1, INK_ABGR, alpha * 0.9);
    }
  }
  for (let i = 0; i < effSteps; i += 1) {
    const a = spinRad + (i / effSteps) * Math.PI * 2;
    const px = snapPx(cx + Math.cos(a) * safeR); const py = snapPx(cy + Math.sin(a) * safeR);
    if (py < minY || py > maxY) continue;
    const isTick = effTick > 0 && i % effTick === 0;
    compositor.blendPixel(px, py, isTick ? tickAbgr : colorAbgr, alpha);
    if (isTick) {
      const tx = snapPx(cx + Math.cos(a) * (safeR + 1.5)); const ty = snapPx(cy + Math.sin(a) * (safeR + 1.5));
      if (ty >= minY && ty <= maxY) compositor.blendPixel(tx, ty, tickAbgr, alpha);
    }
  }
}

function drawClampedPolygon(
  compositor: DualBufferCompositor, cx: number, cy: number, radius: number, sides: number,
  spinRad: number, colorAbgr: number, alpha: number, minY: number, maxY: number,
): void {
  for (let i = 0; i < sides; i += 1) {
    const a0 = spinRad + (i / sides) * Math.PI * 2;
    const a1 = spinRad + ((i + 1) / sides) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * radius; const y0 = cy + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius; const y1 = cy + Math.sin(a1) * radius;
    drawClampedLine(compositor, x0, y0 + 1, x1, y1 + 1, INK_ABGR, alpha * 0.8, minY, maxY);
    drawClampedLine(compositor, x0, y0, x1, y1, colorAbgr, alpha, minY, maxY);
  }
}

function drawClampedVoidCore(
  compositor: DualBufferCompositor, cx: number, cy: number, voidR: number, rimR: number,
  rimCol: number, alpha: number, minY: number, maxY: number,
): void {
  const outer = Math.max(2, snapPx(rimR + 1));
  const rOut2 = outer * outer; const rRim2 = rimR * rimR; const rVoid2 = voidR * voidR;
  const rDeep2 = voidR * voidR * 0.62;
  const scx = snapPx(cx); const scy = snapPx(cy);
  for (let dy = -outer; dy <= outer; dy += 1) {
    const py = scy + dy; if (py < minY || py > maxY) continue;
    const dy2 = dy * dy;
    for (let dx = -outer; dx <= outer; dx += 1) {
      const d2 = dx * dx + dy2; if (d2 > rOut2) continue;
      const col = d2 <= rVoid2
        ? (d2 <= rDeep2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep)
        : d2 <= rRim2 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      if (alpha >= 0.96) compositor.putPixel(scx + dx, py, col);
      else compositor.blendPixel(scx + dx, py, col, alpha);
    }
  }
}

function renderHeresySeal(
  compositor: DualBufferCompositor, seal: TomeHeresySealVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number,
): void {
  const alpha = clamp01(seal.alpha); if (alpha <= 0.04) return;
  const cx = toPx(seal.x) + oxPx; const cy = toPx(seal.y) + oyPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  const outerR = Math.max(6, (seal.diameterPx * 0.5 - 1) * seal.scale * RENDER_SCALE);
  const innerR = Math.max(3.5, outerR * 0.62);
  const voidR = Math.max(2.5, innerR * 0.64);

  drawClampedVoidCore(compositor, cx, cy, voidR, voidR + 2.0, rimCol, alpha * 0.95, minY, maxY);
  drawClampedRing(compositor, cx, cy, outerR, Math.max(34, snapPx(outerR * 3.1)), rimCol, alpha, OBSIDIAN_CRIMSON_ABGR.hotTip, seal.spinRad, 5, minY, maxY, true);
  drawClampedRing(compositor, cx, cy, innerR, Math.max(22, snapPx(innerR * 2.8)), OBSIDIAN_CRIMSON_ABGR.backGlowBright, alpha, OBSIDIAN_CRIMSON_ABGR.hotTip, -seal.spinRad * 1.4, 4, minY, maxY, false);
  drawClampedPolygon(compositor, cx, cy, innerR - 0.5, 4, -seal.spinRad * 1.1, rimCol, alpha * 0.94, minY, maxY);
  drawClampedPolygon(compositor, cx, cy, innerR * 0.72, 3, seal.spinRad * 0.9 + seal.index * 0.8, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.86, minY, maxY);

  for (let p = 0; p < 3; p += 1) {
    const a = seal.spinRad * 0.85 + (p / 3) * Math.PI * 2 + seal.index * 0.7;
    const flutter = Math.sin(simTimeMs * 0.018 + p * 2.1 + seal.index) * 2.4;
    const sx = cx + Math.cos(a) * (outerR + 2.0); const sy = cy + Math.sin(a) * (outerR + 2.0);
    const ex = sx + Math.cos(a + 0.55) * 6.5 - Math.sin(a) * flutter;
    const ey = sy + Math.sin(a + 0.55) * 6.5 + Math.cos(a) * flutter;
    drawClampedLine(compositor, sx, sy + 1, ex, ey + 1, INK_ABGR, alpha * 0.85, minY, maxY);
    drawClampedLine(compositor, sx, sy - 1, ex, ey - 1, rimCol, alpha * 0.88, minY, maxY);
    drawClampedLine(compositor, sx, sy, ex, ey, p === 0 ? PARCHMENT_LIT_ABGR : PARCHMENT_DARK_ABGR, alpha * 0.94, minY, maxY);
  }

  drawObsidianRimGlowRing(compositor, cx, cy, voidR + 1.5, outerR + toSize(4.5), tier, 0.46 * alpha, maxY);
  renderHeresyArcCrackle(compositor, {
    mode: 'local', originX: seal.x, originY: seal.y, radiusPx: seal.diameterPx * 0.52 * seal.scale,
    tier, seed: 0x7a11 + seal.index * 37, simTimeMs, lifeProgress: 0.25 + (seal.inFlight ? seal.flightProgress * 0.5 : 0.35),
    forkCount: 1, alpha, offsetX: ox, offsetY: oy, clampAboveFloor: true,
  });
}

function drawLightningChain(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  segments: number, ampPx: number, phaseSeed: number, alpha: number,
  tier: HeresyVisualTier, minY: number, maxY: number, boldOuter = false,
): void {
  const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len; const ny = dx / len;
  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  let px = x0; let py = y0;
  for (let i = 1; i <= segments; i += 1) {
    const u = i / segments;
    const hash = Math.sin(phaseSeed * 12.9898 + i * 78.233) * 43758.5453;
    const jitter = i === segments ? 0 : ((hash - Math.floor(hash)) * 2 - 1) * ampPx * Math.sin(u * Math.PI);
    const nxPt = x0 + dx * u + nx * jitter;
    const nyPt = Math.min(maxY - 1, Math.max(minY + 1, y0 + dy * u + ny * jitter));
    drawClampedLine(compositor, px, py + 1.5, nxPt, nyPt + 1.5, INK_ABGR, alpha * 0.94, minY, maxY);
    drawClampedLine(compositor, px, py - 1.5, nxPt, nyPt - 1.5, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, alpha * 0.82, minY, maxY);
    drawClampedLine(compositor, px, py, nxPt, nyPt, rimCol, alpha, minY, maxY);
    if (boldOuter) {
      drawClampedLine(compositor, px + nx * 1.1, py + ny * 1.1, nxPt + nx * 1.1, nyPt + ny * 1.1, rimCol, alpha * 0.88, minY, maxY);
      if (i % 2 === 1) drawClampedLine(compositor, px, py, nxPt, nyPt, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.72, minY, maxY);
      const midX = snapPx((px + nxPt) * 0.5); const midY = snapPx((py + nyPt) * 0.5);
      if (midY >= minY && midY <= maxY) compositor.addLightPixel(midX, midY, 255, cg, cb, 0.36 * alpha);
    }
    if (i < segments) {
      const vx = snapPx(nxPt); const vy = snapPx(nyPt);
      if (vy >= minY && vy <= maxY) {
        compositor.fillRectAlpha(vx - (boldOuter ? 1 : 0), vy - (boldOuter ? 1 : 0), boldOuter ? 2 : 1, boldOuter ? 2 : 1, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
        compositor.addLightPixel(vx, vy, 255, cg, cb, 0.56 * alpha);
      }
    }
    px = nxPt; py = nyPt;
  }
}

function renderBookSnapClapBurst(
  compositor: DualBufferCompositor, fx: TomeHeresyFxVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(fx.snapBurstProgress); const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const pEff = 0.14 + 0.86 * p;
  const cx = toPx(fx.snapBurstX) + oxPx; const cy = Math.min(maxY - 2, Math.max(minY + 2, toPx(fx.snapBurstY) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  if (p < 0.5) {
    const clapU = p / 0.5; const clapA = clamp01(1 - clapU * 0.85);
    const spreadX = (6.5 + clapU * 15) * RENDER_SCALE; const arcH = (9.5 + clapU * 7) * RENDER_SCALE;
    for (let side = -1; side <= 1; side += 2) {
      for (let k = -9; k <= 9; k += 1) {
        const u = k / 9; const px = cx + side * (spreadX * (1 - u * u * 0.42));
        const py = snapPx(cy + u * arcH);
        if (py < minY || py > maxY) continue;
        compositor.blendPixel(px + side * 1.4, py, INK_ABGR, clapA * 0.9);
        compositor.blendPixel(px, py, Math.abs(u) < 0.52 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, clapA);
        compositor.blendPixel(px - side, py, rimCol, clapA * 0.78);
      }
    }
    if (p < 0.16) drawObsidianRimGlowRing(compositor, cx, cy, 3, toSize(12), tier, 0.52 * clapA, maxY);
  }
  for (let i = 0; i < 12; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const ang = (side > 0 ? -0.9 : Math.PI + 0.9) + ((i >> 1) - 2.5) * 0.34;
    const spd = (11 + (i % 4) * 5.2 + i * 0.9) * RENDER_SCALE;
    const sx = snapPx(cx + Math.cos(ang) * spd * Math.pow(pEff, 0.72));
    const sy = snapPx(cy + Math.sin(ang) * spd * Math.pow(pEff, 0.72) - pEff * 9);
    if (sy < minY || sy > maxY) continue;
    const isEmber = i % 3 === 0;
    const col = isEmber ? (p < 0.35 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol) : (i % 4 === 1 ? PARCHMENT_DARK_ABGR : i % 2 === 0 ? ASH_MID_ABGR : ASH_DARK_ABGR);
    const sz = isEmber ? 2 : p < 0.5 ? 3 : 2;
    compositor.fillRectAlpha(sx - (sz >> 1), sy - (sz >> 1), sz, sz, col, fade * (isEmber ? 1 : 0.86));
    if (isEmber) drawObsidianHotTipGlow(compositor, sx, sy, 0.42 * fade, 1, maxY);
  }
}

// Closed-form 3-phase Implosion Shock-Sphere geometry (pinch -> unwashed void expansion -> smooth dissolve)
export function sampleTomeHeresyImplosionGeometry(progress: number, radiusScale = 1): TomeHeresyImplosionGeometry {
  const p = clamp01(progress);
  if (p >= 0.995) return { visible: false, phase: 'dissolve', voidRadiusPx: 0, outerRadiusPx: 0, alpha: 0 };
  const s = Math.max(0.65, radiusScale);
  if (p < 0.14) {
    const u = p / 0.14;
    const voidR = Math.max(5, snapPx((6.5 + 5.5 * u) * s * RENDER_SCALE));
    return { visible: true, phase: 'pinch', voidRadiusPx: voidR, outerRadiusPx: voidR + toSize(9 * s), alpha: 1 };
  }
  if (p < 0.74) {
    const u = (p - 0.14) / 0.6;
    const ease = 1 - Math.pow(1 - u, 2.6);
    const voidR = snapPx((11 + (TOME_HERESY_IMPLOSION_PEAK_VOID_LOGICAL_PX - 11) * ease) * s * RENDER_SCALE);
    const outerR = voidR + toSize((7 + u * 11) * s);
    return { visible: true, phase: 'expand', voidRadiusPx: voidR, outerRadiusPx: outerR, alpha: 1 };
  }
  const u = (p - 0.74) / 0.26;
  const alpha = Math.pow(1 - u, 1.45);
  const voidR = Math.max(0, snapPx(TOME_HERESY_IMPLOSION_PEAK_VOID_LOGICAL_PX * s * (1 - u * 0.85) * RENDER_SCALE));
  const outerR = snapPx((TOME_HERESY_IMPLOSION_PEAK_VOID_LOGICAL_PX + 18 + u * 8) * s * RENDER_SCALE);
  return { visible: alpha > 0.03, phase: 'dissolve', voidRadiusPx: voidR, outerRadiusPx: outerR, alpha };
}

function renderImplosionShockSphere(
  compositor: DualBufferCompositor, fx: TomeHeresyFxVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const geom = sampleTomeHeresyImplosionGeometry(fx.implosionProgress, fx.implosionRadiusScale);
  if (!geom.visible) return;
  const p = clamp01(fx.implosionProgress);
  const cx = toPx(fx.implosionX) + oxPx; const cy = Math.min(maxY - 2, Math.max(minY + 2, toPx(fx.implosionY) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const { voidRadiusPx, outerRadiusPx, alpha } = geom;

  if (geom.phase === 'pinch') {
    const spikeR = outerRadiusPx + toSize(8 * fx.implosionRadiusScale);
    drawClampedLine(compositor, cx - spikeR, cy, cx + spikeR, cy, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha, minY, maxY);
    drawClampedLine(compositor, cx, cy - spikeR, cx, cy + spikeR, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha, minY, maxY);
    drawClampedLine(compositor, cx - spikeR * 0.65, cy - spikeR * 0.65, cx + spikeR * 0.65, cy + spikeR * 0.65, rimCol, alpha * 0.9, minY, maxY);
    drawClampedLine(compositor, cx - spikeR * 0.65, cy + spikeR * 0.65, cx + spikeR * 0.65, cy - spikeR * 0.65, rimCol, alpha * 0.9, minY, maxY);
  }
  if (voidRadiusPx >= 2) {
    drawClampedVoidCore(compositor, cx, cy, voidRadiusPx, voidRadiusPx + 3.2, rimCol, alpha, minY, maxY);
    drawClampedRing(compositor, cx, cy, voidRadiusPx + 2.2, Math.max(36, snapPx(voidRadiusPx * 3.8)), OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.94, rimCol, p * 4.2, 6, minY, maxY, false);
  }
  const midRingR = voidRadiusPx + (outerRadiusPx - voidRadiusPx) * 0.56;
  drawClampedRing(compositor, cx, cy, midRingR, Math.max(40, snapPx(midRingR * 3.2)), OBSIDIAN_CRIMSON_ABGR.backGlowBright, alpha * 0.88, OBSIDIAN_CRIMSON_ABGR.hotTip, -p * 3.4, 5, minY, maxY, true);
  drawClampedRing(compositor, cx, cy, outerRadiusPx, Math.max(48, snapPx(outerRadiusPx * 3.0)), rimCol, alpha * 0.95, OBSIDIAN_CRIMSON_ABGR.hotTip, p * 2.5, 4, minY, maxY, true);

  const shardAlpha = clamp01(alpha * (p < 0.85 ? 1 : (1 - p) / 0.15));
  if (shardAlpha > 0.05) {
    for (let i = 0; i < TOME_HERESY_SHARD_COUNT; i += 1) {
      const baseAng = (i / TOME_HERESY_SHARD_COUNT) * Math.PI * 2 + (i % 2) * 0.18;
      const dist = voidRadiusPx + 3 + (outerRadiusPx - voidRadiusPx + 14 * RENDER_SCALE) * Math.pow(p, 0.72) * (0.72 + (i % 3) * 0.16);
      const sx = cx + Math.cos(baseAng) * dist; const sy = cy + Math.sin(baseAng) * dist;
      if (sy < minY + 1 || sy > maxY - 1) continue;
      const spin = baseAng + p * 7.5 * (i % 2 === 0 ? 1 : -1);
      const len = (3.8 + (i % 2) * 1.4) * RENDER_SCALE * (1 - p * 0.35);
      const cA = Math.cos(spin) * len; const sA = Math.sin(spin) * len;
      const pX = -Math.sin(spin) * (len * 0.42); const pY = Math.cos(spin) * (len * 0.42);
      drawClampedLine(compositor, sx - cA, sy - sA + 1, sx + cA, sy + sA + 1, INK_ABGR, shardAlpha, minY, maxY);
      drawClampedLine(compositor, sx - cA, sy - sA, sx + cA, sy + sA, i % 2 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.hotTip, shardAlpha, minY, maxY);
      drawClampedLine(compositor, sx - pX, sy - pY, sx + pX, sy + pY, OBSIDIAN_CRIMSON_ABGR.voidCore, shardAlpha * 0.92, minY, maxY);
    }
  }

  drawObsidianRimGlowRing(compositor, cx, cy, Math.max(2, voidRadiusPx + 1.5), outerRadiusPx + toSize(6), tier, (tier === 'arch_heresy' ? 0.64 : 0.52) * alpha, maxY);
  if (p < 0.88) {
    renderHeresyArcCrackle(compositor, {
      mode: 'radial', originX: fx.implosionX, originY: fx.implosionY,
      radiusPx: Math.max(10, (outerRadiusPx / RENDER_SCALE) * 0.95),
      tier, seed: fx.seed ^ 0x77, simTimeMs: fx.simTimeMs, lifeProgress: 0.2 + p * 0.8,
      forkCount: tier === 'arch_heresy' ? 3 : 2, alpha, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
  }
}

// Zero-alloc 640x360 Tome Heresy 3-seal triangle cage, crimson lightning tethers, Book-Snap burst & Implosion Shock-Sphere
export function renderTomeHeresyFx(
  compositor: DualBufferCompositor, fx: TomeHeresyFxVisual | null | undefined, ox = 0, oy = 0,
): void {
  if (!fx || !fx.active) return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;

  if (fx.tethersActive && fx.seals.length === 3 && fx.tetherIntensity > 0.04) {
    const bucket = Math.floor(fx.simTimeMs / 40);
    const s0 = fx.seals[0]!; const s1 = fx.seals[1]!; const s2 = fx.seals[2]!;
    const x0 = toPx(s0.x) + oxPx; const y0 = toPx(s0.y) + oyPx;
    const x1 = toPx(s1.x) + oxPx; const y1 = toPx(s1.y) + oyPx;
    const x2 = toPx(s2.x) + oxPx; const y2 = toPx(s2.y) + oyPx;
    const amp = 4.6 * fx.tetherIntensity * RENDER_SCALE;
    drawLightningChain(compositor, x0, y0, x1, y1, 6, amp, fx.seed + bucket * 7, fx.tetherIntensity, tier, minY, maxY, true);
    drawLightningChain(compositor, x1, y1, x2, y2, 6, amp, fx.seed + bucket * 11 + 19, fx.tetherIntensity, tier, minY, maxY, true);
    drawLightningChain(compositor, x2, y2, x0, y0, 6, amp, fx.seed + bucket * 13 + 37, fx.tetherIntensity, tier, minY, maxY, true);
    const ccx = toPx(fx.cageCenterX) + oxPx; const ccy = Math.min(maxY - 2, Math.max(minY + 2, toPx(fx.cageCenterY) + oyPx));
    drawLightningChain(compositor, x0, y0, ccx, ccy, 4, amp * 0.55, fx.seed + bucket * 5 + 51, fx.tetherIntensity * 0.68, tier, minY, maxY);
    drawLightningChain(compositor, x1, y1, ccx, ccy, 4, amp * 0.55, fx.seed + bucket * 5 + 67, fx.tetherIntensity * 0.68, tier, minY, maxY);
    drawLightningChain(compositor, x2, y2, ccx, ccy, 4, amp * 0.55, fx.seed + bucket * 5 + 83, fx.tetherIntensity * 0.68, tier, minY, maxY);
  }
  for (let i = 0; i < fx.seals.length; i += 1) {
    const s = fx.seals[i];
    if (s) renderHeresySeal(compositor, s, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs);
  }
  if (fx.glintActive) renderHeresyFinisherGlint(compositor, fx.bookX, fx.bookY, clamp01(fx.glintProgress), tier, ox, oy, fx.simTimeMs);
  if (fx.snapBurstActive) renderBookSnapClapBurst(compositor, fx, oxPx, oyPx, minY, maxY, tier);
  if (fx.implosionActive) renderImplosionShockSphere(compositor, fx, ox, oy, oxPx, oyPx, minY, maxY, tier);
}
