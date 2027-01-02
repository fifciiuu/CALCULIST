import { DEFAULT_HERO_VFX_PROFILE } from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  DAGGERS_CRIT_OUTLINE_HEX, type DaggersAcrobaticBlurVisual, type DaggersWeaponVisual,
  type DaggersWhipArcVisual, paintDaggerBlade, renderDaggersAcrobaticBlur, renderDaggersWhipArc,
} from './daggers_fx.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowRing, isHeresyActive, renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const DAGGERS_HERESY_PINNED_COUNT = 3;
export const DAGGERS_HERESY_DETONATION_TICK_COUNT = 8;
export const DAGGERS_HERESY_DETONATION_FLECK_COUNT = 10;

export interface DaggersHeresyFlightKnifeVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2;
  readonly x: number; readonly y: number; readonly angleRad: number; readonly progress: number;
}
export interface DaggersHeresyPinnedKnifeVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2;
  readonly x: number; readonly y: number; readonly angleRad: number;
  readonly pulseIntensity: number;
}
export interface DaggersHeresySlashCrescentVisual {
  readonly active: boolean; readonly centerX: number; readonly centerY: number;
  readonly halfWidthPx: number; readonly progress: number;
}
export interface DaggersHeresyWristSnapVisual {
  readonly active: boolean;
  readonly mainX: number; readonly mainY: number;
  readonly offX: number; readonly offY: number;
  readonly progress: number;
}
export interface DaggersHeresyDetonationVisual {
  readonly active: boolean; readonly x: number; readonly y: number;
  readonly progress: number; readonly radiusScale: number;
}
export interface DaggersHeresyFxVisual {
  readonly active: boolean;
  readonly weaponVisual: DaggersWeaponVisual | null;
  readonly acrobaticBlur: DaggersAcrobaticBlurVisual | null;
  readonly whipArc: DaggersWhipArcVisual | null;
  readonly flightKnives: readonly DaggersHeresyFlightKnifeVisual[];
  readonly pinnedKnives: readonly DaggersHeresyPinnedKnifeVisual[];
  readonly tethersActive: boolean; readonly tetherPulse: number;
  readonly crossupSlash: DaggersHeresySlashCrescentVisual;
  readonly wristSnap: DaggersHeresyWristSnapVisual;
  readonly detonation: DaggersHeresyDetonationVisual;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const CRIT_OUTLINE_ABGR = hexToAbgr(DAGGERS_CRIT_OUTLINE_HEX);
const PINCH_TETHER_ANGLES: readonly [number, number, number] = [-2.42, -0.36, 1.86];
const TAU = Math.PI * 2;
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function plotClamped(c: DualBufferCompositor, x: number, y: number, col: number, a: number, minY: number, maxY: number): void {
  const sy = snapPx(y); if (sy < minY || sy > maxY) return;
  if (a >= 0.96) c.putPixel(snapPx(x), sy, col); else c.blendPixel(snapPx(x), sy, col, a);
}

function drawClampedLine(
  c: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  abgr: number, alpha: number, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    plotClamped(c, x0 + dx * u, y0 + dy * u, abgr, alpha, minY, maxY);
  }
}

function drawCrimsonTetherChain(
  c: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  seedVal: number, pulse: number, tier: HeresyVisualTier, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len; const ny = dx / len;
  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const segs = 5; const amp = (2.1 + 1.8 * pulse) * RENDER_SCALE;
  let px = x0; let py = y0;
  for (let i = 1; i <= segs; i += 1) {
    const u = i / segs;
    const h = Math.sin(seedVal * 12.9898 + i * 78.233) * 43758.5453;
    const jit = i === segs ? 0 : ((h - Math.floor(h)) * 2 - 1) * amp * Math.sin(u * Math.PI);
    const qx = x0 + dx * u + nx * jit;
    const qy = Math.min(maxY - 1, Math.max(minY + 1, y0 + dy * u + ny * jit));
    drawClampedLine(c, px, py + 1, qx, qy + 1, INK_ABGR, 0.9, minY, maxY);
    drawClampedLine(c, px, py, qx, qy, rimCol, 0.96, minY, maxY);
    if (pulse > 0.3 && (i & 1) === 1) drawClampedLine(c, px, py, qx, qy, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.85, minY, maxY);
    const mx = snapPx((px + qx) * 0.5); const my = snapPx((py + qy) * 0.5);
    if (my >= minY && my <= maxY) c.addLightPixel(mx, my, 255, cg, cb, 0.34 + pulse * 0.22);
    px = qx; py = qy;
  }
}

function renderFlightKnife(
  c: DualBufferCompositor, k: DaggersHeresyFlightKnifeVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number,
): void {
  const sx = toPx(k.x) + oxPx; const sy = Math.min(maxY - 1, Math.max(minY + 1, toPx(k.y) + oyPx));
  const cosA = Math.cos(k.angleRad); const sinA = Math.sin(k.angleRad);
  const perpX = -sinA; const perpY = cosA;
  const rimCol = resolveHeresyRimAbgr(tier);
  const wakeLen = 22 * RENDER_SCALE; const hiltBack = 4.6 * RENDER_SCALE;
  const w0x = sx - cosA * hiltBack; const w0y = sy - sinA * hiltBack;
  const w1x = w0x - cosA * wakeLen; const w1y = w0y - sinA * wakeLen;
  drawClampedLine(c, w0x, w0y, w1x, w1y, OBSIDIAN_CRIMSON_ABGR.voidCore, 0.94, minY, maxY);
  for (const sgn of [-1, 1] as const) {
    const oxS = perpX * 2.0 * sgn; const oyS = perpY * 2.0 * sgn;
    drawClampedLine(c, w0x + oxS, w0y + oyS, w0x - cosA * (wakeLen * 0.78) + oxS * 0.3, w0y - sinA * (wakeLen * 0.78) + oyS * 0.3, rimCol, 0.85, minY, maxY);
  }
  paintDaggerBlade(c, sx, sy, k.angleRad, 1.12, true, true, 1.0, DEFAULT_HERO_VFX_PROFILE, maxY, null, tier);
  renderHeresyArcCrackle(c, {
    mode: 'local', originX: k.x, originY: k.y, targetX: k.x - cosA * 12, targetY: k.y - sinA * 12,
    tier, seed: 0xd901 + k.index * 53, simTimeMs, lifeProgress: 0.1 + k.progress * 0.75,
    forkCount: 2, offsetX: ox, offsetY: oy, clampAboveFloor: true,
  });
}

function renderPinnedKnife(
  c: DualBufferCompositor, p: DaggersHeresyPinnedKnifeVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const ax = toPx(p.x) + oxPx; const ay = Math.min(maxY - 2, Math.max(minY + 2, toPx(p.y) + oyPx));
  const cosA = Math.cos(p.angleRad); const sinA = Math.sin(p.angleRad);
  const perpX = -sinA; const perpY = cosA;
  const rimCol = resolveHeresyRimAbgr(tier);
  const s = RENDER_SCALE;

  const guardX = ax - cosA * (2.6 * s); const guardY = ay - sinA * (2.6 * s);
  const pommelX = ax - cosA * (7.8 * s); const pommelY = ay - sinA * (7.8 * s);

  drawClampedLine(c, ax - perpX * 1.8, ay - perpY * 1.8, ax + perpX * 1.8, ay + perpY * 1.8, INK_ABGR, 0.96, minY, maxY);
  for (const sgn of [-1, 1] as const) {
    drawClampedLine(c, ax + perpX * 1.5 * sgn, ay + perpY * 1.5 * sgn, pommelX + perpX * 1.3 * sgn, pommelY + perpY * 1.3 * sgn, INK_ABGR, 0.92, minY, maxY);
  }
  drawClampedLine(c, ax, ay, guardX, guardY, rimCol, 1.0, minY, maxY);
  drawClampedLine(c, guardX, guardY, pommelX, pommelY, OBSIDIAN_CRIMSON_ABGR.voidCore, 1.0, minY, maxY);
  drawClampedLine(c, guardX + perpX * 0.8, guardY + perpY * 0.8, pommelX + perpX * 0.8, pommelY + perpY * 0.8, CRIT_OUTLINE_ABGR, 0.94, minY, maxY);
  drawClampedLine(c, guardX - perpX * 3.4, guardY - perpY * 3.4, guardX + perpX * 3.4, guardY + perpY * 3.4, INK_ABGR, 0.96, minY, maxY);
  drawClampedLine(c, guardX - perpX * 2.5, guardY - perpY * 2.5, guardX + perpX * 2.5, guardY + perpY * 2.5, rimCol, 1.0, minY, maxY);
  plotClamped(c, pommelX, pommelY, p.pulseIntensity > 0.45 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 1.0, minY, maxY);
  drawObsidianHotTipGlow(c, pommelX, pommelY, 0.36 + 0.36 * p.pulseIntensity, 1, maxY);
}

function renderReverseGripSlashCrescent(
  c: DualBufferCompositor, sl: DaggersHeresySlashCrescentVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  if (!sl.active) return;
  const p = clamp01(sl.progress); if (p >= 0.995) return;
  const alpha = p < 0.28 ? 1 : Math.pow(1 - (p - 0.28) / 0.72, 1.45);
  if (alpha <= 0.04) return;
  const cx = toPx(sl.centerX) + oxPx; const cy = Math.min(maxY - 4, Math.max(minY + 4, toPx(sl.centerY) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const sweepR = (sl.halfWidthPx + 14) * RENDER_SCALE * (0.78 + 0.34 * Math.min(1, p * 2.8));
  const tiltY = 0.36;
  const startA = -0.3 + p * 0.72;
  const endA = Math.PI + 0.3 - Math.max(0, p - 0.45) * 0.46;
  if (endA <= startA + 0.15) return;
  const steps = Math.max(36, snapPx(sweepR * 2.0));
  let prevX = cx + Math.cos(startA) * sweepR;
  let prevY = cy - Math.sin(startA) * sweepR * tiltY - 4 * RENDER_SCALE;
  for (let i = 1; i <= steps; i += 1) {
    const f = i / steps;
    const ang = startA + (endA - startA) * f;
    const bx = cx + Math.cos(ang) * sweepR;
    const by = cy - Math.sin(ang) * sweepR * tiltY + (f - 0.5) * 8 * RENDER_SCALE;
    const envelope = Math.sin(f * Math.PI);
    const thick = (0.9 + 4.2 * envelope * envelope) * (1 - p * 0.42);
    const lim = Math.ceil(thick);
    for (let o = -lim - 1; o <= lim + 1; o += 1) {
      const ao = Math.abs(o);
      const col = ao > thick + 0.3
        ? INK_ABGR
        : o <= -Math.max(0.5, thick * 0.55) && f > 0.16 && f < 0.94
          ? OBSIDIAN_CRIMSON_ABGR.hotTip
          : ao >= Math.max(0.5, thick - 1.5)
            ? rimCol
            : ao < thick * 0.48
              ? OBSIDIAN_CRIMSON_ABGR.voidCore
              : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      drawClampedLine(c, prevX, prevY + o, bx, by + o, col, ao > thick + 0.3 ? alpha * 0.88 : alpha, minY, maxY);
    }
    if ((i & 1) === 0 && envelope > 0.25) {
      const ly = snapPx(by - (lim + 2));
      if (ly >= minY && ly <= maxY) c.addLightPixel(snapPx(bx), ly, 255, cg, cb, 0.46 * alpha * envelope);
    }
    prevX = bx; prevY = by;
  }
  const leadX = cx + Math.cos(endA) * sweepR;
  const leadY = cy - Math.sin(endA) * sweepR * tiltY + 4 * RENDER_SCALE;
  if (leadY >= minY && leadY <= maxY) drawObsidianHotTipGlow(c, leadX, leadY, 0.65 * alpha, 2, maxY);
}

function renderWristSnapSparks(
  c: DualBufferCompositor, ws: DaggersHeresyWristSnapVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  if (!ws.active) return;
  const p = clamp01(ws.progress); const fade = Math.pow(1 - p, 1.35);
  if (fade <= 0.04) return;
  const rimCol = resolveHeresyRimAbgr(tier);
  const hands: readonly (readonly [number, number, number])[] = [[ws.mainX, ws.mainY, -1], [ws.offX, ws.offY, 1]];
  for (let h = 0; h < hands.length; h += 1) {
    const hd = hands[h]!; const cx = toPx(hd[0]) + oxPx; const cy = Math.min(maxY - 2, Math.max(minY + 2, toPx(hd[1]) + oyPx));
    const ray = toSize((6.5 + 5.0 * (1 - p)) * fade, 2); const diag = ray * 0.6;
    drawClampedLine(c, cx - ray, cy, cx + ray, cy, OBSIDIAN_CRIMSON_ABGR.hotTip, fade, minY, maxY);
    drawClampedLine(c, cx, cy - ray, cx, cy + ray, rimCol, fade, minY, maxY);
    drawClampedLine(c, cx - diag, cy - diag, cx + diag, cy + diag, rimCol, fade * 0.85, minY, maxY);
    drawClampedLine(c, cx - diag, cy + diag, cx + diag, cy - diag, rimCol, fade * 0.85, minY, maxY);
    drawObsidianHotTipGlow(c, cx, cy, 0.72 * fade, 2, maxY);
    for (let k = 0; k < 3; k += 1) {
      const ang = (hd[2] < 0 ? Math.PI : 0) + (k - 1) * 0.52;
      const dist = (4 + 12 * Math.pow(p, 0.7)) * RENDER_SCALE;
      const sx = cx + Math.cos(ang) * dist; const sy = cy + Math.sin(ang) * dist;
      drawClampedLine(c, sx, sy, sx - Math.cos(ang) * 4, sy - Math.sin(ang) * 4, k === 1 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade, minY, maxY);
    }
  }
}

// High-speed 330ms easeOutQuart fully-round obsidian-crimson circular detonation with concentric rings, crescents & 8 shock ticks
function renderCircularDetonation(
  c: DualBufferCompositor, det: DaggersHeresyDetonationVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!det.active) return;
  const p = clamp01(det.progress); if (p >= 0.995) return;
  const s = Math.max(0.7, det.radiusScale);
  const cx = toPx(det.x) + oxPx; const cy = Math.min(maxY - 3, Math.max(minY + 3, toPx(det.y) + oyPx));
  const scx = snapPx(cx); const scy = snapPx(cy);
  const rimCol = resolveHeresyRimAbgr(tier);
  const burst = 0.3 + 0.7 * (1 - Math.pow(1 - p, 4));
  const alpha = p < 0.54 ? 1 : Math.pow(1 - (p - 0.54) / 0.46, 1.55);
  const outerR = Math.max(10, snapPx((14.5 + 24.5 * burst) * s * RENDER_SCALE));
  const inkR = outerR + 1.5;
  const bandDeepR = outerR - 1.2;
  const bandRimR = outerR - 3.3;
  const bandStepR = outerR - 4.8;
  const voidR = Math.max(4, outerR * (0.48 - 0.14 * Math.max(0, p - 0.52)));
  const inkR2 = inkR * inkR; const outerR2 = outerR * outerR; const bandDeepR2 = bandDeepR * bandDeepR;
  const bandRimR2 = bandRimR * bandRimR; const bandStepR2 = bandStepR * bandStepR; const voidR2 = voidR * voidR;
  const voidBevelR2 = Math.max(2, voidR - 2.0) * Math.max(2, voidR - 2.0);
  const lim = Math.ceil(inkR);

  for (let dy = -lim; dy <= lim; dy += 1) {
    const py = scy + dy; if (py < minY || py > maxY) continue;
    const dy2 = dy * dy;
    for (let dx = -lim; dx <= lim; dx += 1) {
      const d2 = dx * dx + dy2; if (d2 > inkR2) continue;
      let col: number;
      if (d2 > outerR2) col = INK_ABGR;
      else if (d2 > bandDeepR2) col = OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      else if (d2 > bandRimR2) col = rimCol;
      else if (d2 > bandStepR2) col = OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      else if (d2 > voidR2) col = OBSIDIAN_CRIMSON_ABGR.voidDeep;
      else if (d2 > voidBevelR2) col = OBSIDIAN_CRIMSON_ABGR.voidDeep;
      else col = OBSIDIAN_CRIMSON_ABGR.voidCore;
      if (alpha >= 0.96) c.putPixel(scx + dx, py, col); else c.blendPixel(scx + dx, py, col, alpha);
    }
  }

  const rimRot = p * 1.45;
  const hiArcs: readonly (readonly [number, number])[] = [[-2.35 + rimRot, -1.35 + rimRot], [0.8 + rimRot, 1.55 + rimRot]];
  for (let h = 0; h < hiArcs.length; h += 1) {
    const arc = hiArcs[h]!; const steps = Math.max(14, snapPx(outerR * 0.9));
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps; const ang = arc[0] + (arc[1] - arc[0]) * f;
      const ca = Math.cos(ang); const sa = Math.sin(ang);
      const rHi = outerR - 1.9;
      plotClamped(c, cx + ca * rHi, cy + sa * rHi, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * Math.sin(f * Math.PI) * 1.15, minY, maxY);
      if (f > 0.2 && f < 0.8) plotClamped(c, cx + ca * (rHi - 1), cy + sa * (rHi - 1), OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.82, minY, maxY);
    }
  }

  const innerRingR = outerR * 0.68;
  const tickRot = -p * 1.65;
  for (let i = 0; i < DAGGERS_HERESY_DETONATION_TICK_COUNT; i += 1) {
    const baseA = (i / DAGGERS_HERESY_DETONATION_TICK_COUNT) * TAU + tickRot;
    const arcSpan = (TAU / DAGGERS_HERESY_DETONATION_TICK_COUNT) * 0.62;
    const segSteps = Math.max(10, snapPx(innerRingR * arcSpan * 1.25));
    for (let j = 0; j <= segSteps; j += 1) {
      const u = j / segSteps; const a = baseA + arcSpan * u;
      const ca = Math.cos(a); const sa = Math.sin(a);
      plotClamped(c, cx + ca * (innerRingR + 1.4), cy + sa * (innerRingR + 1.4), INK_ABGR, alpha * 0.88, minY, maxY);
      plotClamped(c, cx + ca * innerRingR, cy + sa * innerRingR, u > 0.82 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha, minY, maxY);
      plotClamped(c, cx + ca * (innerRingR - 1.1), cy + sa * (innerRingR - 1.1), u > 0.72 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright, alpha * 0.92, minY, maxY);
    }
    const notchA = baseA + arcSpan + 0.08;
    const nIn = innerRingR - 1.2; const nOut = Math.min(outerR - 2.6, innerRingR + 4.0 * RENDER_SCALE);
    drawClampedLine(c, cx + Math.cos(notchA) * nIn, cy + Math.sin(notchA) * nIn, cx + Math.cos(notchA) * nOut, cy + Math.sin(notchA) * nOut, i % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha * 0.95, minY, maxY);
  }

  const swirlRot = p * 4.0;
  for (let k = 0; k < 2; k += 1) {
    const crR = Math.max(4, voidR * (k === 0 ? 0.54 : 0.8));
    const startA = swirlRot + k * Math.PI; const spanA = 1.85;
    const steps = Math.max(18, snapPx(crR * spanA * 1.4));
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps; const a = startA + spanA * f;
      const ca = Math.cos(a); const sa = Math.sin(a);
      const col = f > 0.76 ? OBSIDIAN_CRIMSON_ABGR.hotTip : f > 0.28 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      const caAlpha = alpha * Math.sin(f * Math.PI * 0.92 + 0.08);
      plotClamped(c, cx + ca * crR, cy + sa * crR, col, caAlpha, minY, maxY);
      if (f > 0.25 && f < 0.9) plotClamped(c, cx + ca * (crR + 1.1), cy + sa * (crR + 1.1), f > 0.8 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, caAlpha * 0.88, minY, maxY);
    }
  }

  if (p < 0.22) {
    const pinchFade = 1 - p / 0.22;
    const reach = outerR * (0.94 - p * 1.4);
    for (let i = 0; i < PINCH_TETHER_ANGLES.length; i += 1) {
      const a = PINCH_TETHER_ANGLES[i]!;
      drawClampedLine(c, cx + Math.cos(a) * reach, cy + Math.sin(a) * reach, cx + Math.cos(a) * 3, cy + Math.sin(a) * 3, rimCol, pinchFade, minY, maxY);
      drawClampedLine(c, cx + Math.cos(a) * (reach * 0.62), cy + Math.sin(a) * (reach * 0.62), cx + Math.cos(a) * 2, cy + Math.sin(a) * 2, OBSIDIAN_CRIMSON_ABGR.hotTip, pinchFade, minY, maxY);
    }
  }

  for (let i = 0; i < DAGGERS_HERESY_DETONATION_TICK_COUNT; i += 1) {
    const ang = (i / DAGGERS_HERESY_DETONATION_TICK_COUNT) * TAU + 0.36;
    const r0 = outerR + 2.2; const r1 = r0 + (4.2 + (i % 2) * 2.8) * RENDER_SCALE * (1 - p * 0.35);
    const ca = Math.cos(ang); const sa = Math.sin(ang);
    drawClampedLine(c, cx + ca * r0, cy + sa * r0 + 1, cx + ca * r1, cy + sa * r1 + 1, INK_ABGR, alpha * 0.78, minY, maxY);
    drawClampedLine(c, cx + ca * r0, cy + sa * r0, cx + ca * r1, cy + sa * r1, i % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha * 0.92, minY, maxY);
  }
  for (let i = 0; i < DAGGERS_HERESY_DETONATION_FLECK_COUNT; i += 1) {
    const ang = (i / DAGGERS_HERESY_DETONATION_FLECK_COUNT) * TAU + ((seed + i * 19) % 7) * 0.04;
    const dist = outerR + (3.5 + 11.5 * burst * (0.55 + (i % 3) * 0.22)) * RENDER_SCALE;
    const fx = cx + Math.cos(ang) * dist; const fy = cy + Math.sin(ang) * dist;
    if (fy < minY + 1 || fy > maxY - 1) continue;
    const spin = ang + p * 7.8 * (i % 2 === 0 ? 1 : -1);
    const flen = (2.1 + (i % 2) * 1.1) * RENDER_SCALE * (1 - p * 0.38);
    const cA = Math.cos(spin) * flen; const sA = Math.sin(spin) * flen;
    drawClampedLine(c, fx - cA, fy - sA + 1, fx + cA, fy + sA + 1, INK_ABGR, alpha * 0.85, minY, maxY);
    drawClampedLine(c, fx - cA, fy - sA, fx + cA, fy + sA, i % 3 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha, minY, maxY);
  }

  if (cy + outerR >= maxY - 4) {
    const wakeHalfW = snapPx(outerR * 0.85);
    for (let dx = -wakeHalfW; dx <= wakeHalfW; dx += 1) {
      const distU = Math.abs(dx) / Math.max(1, wakeHalfW);
      const wa = alpha * (1 - distU * distU); if (wa <= 0.06) continue;
      const wx = snapPx(cx + dx);
      c.blendPixel(wx, maxY, OBSIDIAN_CRIMSON_ABGR.voidCore, wa * 0.94);
      if (maxY - 1 >= minY) c.blendPixel(wx, maxY - 1, distU < 0.5 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol, wa * 0.88);
    }
  }

  drawObsidianRimGlowRing(c, cx, cy, Math.max(4, outerR - 1.5), outerR + toSize(5.5), tier, (tier === 'arch_heresy' ? 0.6 : 0.48) * alpha, maxY);
  if (p < 0.8) {
    renderHeresyArcCrackle(c, {
      mode: 'radial', originX: det.x, originY: det.y, radiusPx: Math.max(12, (outerR / RENDER_SCALE) * 0.95),
      tier, seed: seed ^ 0x99d, simTimeMs, lifeProgress: 0.16 + p * 0.84,
      forkCount: tier === 'arch_heresy' ? 3 : 2, alpha: alpha * 0.88, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
  }
}

export function renderDaggersHeresyFx(
  compositor: DualBufferCompositor, fx: DaggersHeresyFxVisual | null | undefined, ox = 0, oy = 0,
): void {
  if (!fx || !fx.active) return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;

  if (fx.acrobaticBlur) renderDaggersAcrobaticBlur(compositor, fx.acrobaticBlur, ox, oy, DEFAULT_HERO_VFX_PROFILE, tier);
  if (fx.whipArc) renderDaggersWhipArc(compositor, fx.whipArc, ox, oy, DEFAULT_HERO_VFX_PROFILE, tier);
  for (let i = 0; i < fx.flightKnives.length; i += 1) {
    const fk = fx.flightKnives[i];
    if (fk && fk.active) renderFlightKnife(compositor, fk, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs);
  }
  if (fx.tethersActive && fx.pinnedKnives.length >= 2) {
    const bucket = Math.floor(fx.simTimeMs / 36);
    for (let i = 0; i < fx.pinnedKnives.length; i += 1) {
      const a = fx.pinnedKnives[i]!;
      const b = fx.pinnedKnives[(i + 1) % fx.pinnedKnives.length]!;
      if (fx.pinnedKnives.length === 2 && i > 0) break;
      drawCrimsonTetherChain(
        compositor,
        toPx(a.x - Math.cos(a.angleRad) * 6.2) + oxPx, toPx(a.y - Math.sin(a.angleRad) * 6.2) + oyPx,
        toPx(b.x - Math.cos(b.angleRad) * 6.2) + oxPx, toPx(b.y - Math.sin(b.angleRad) * 6.2) + oyPx,
        fx.seed + bucket * 13 + i * 29, fx.tetherPulse, tier, minY, maxY,
      );
    }
  }
  for (let i = 0; i < fx.pinnedKnives.length; i += 1) {
    const pk = fx.pinnedKnives[i];
    if (pk && pk.active) renderPinnedKnife(compositor, pk, oxPx, oyPx, minY, maxY, tier);
  }
  renderReverseGripSlashCrescent(compositor, fx.crossupSlash, oxPx, oyPx, minY, maxY, tier);
  renderWristSnapSparks(compositor, fx.wristSnap, oxPx, oyPx, minY, maxY, tier);
  renderCircularDetonation(compositor, fx.detonation, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
}
