import { DEFAULT_HERO_VFX_PROFILE } from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  DAGGERS_CRIT_OUTLINE_HEX, type DaggersAcrobaticBlurVisual, type DaggersWeaponVisual,
  paintDaggerBlade, renderDaggersAcrobaticBlur,
} from './daggers_fx.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowRing, isHeresyActive, renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const DAGGERS_HERESY_PINNED_COUNT = 3;
export const DAGGERS_HERESY_DETONATION_SPIKE_COUNT = 12;
export const DAGGERS_HERESY_SHARD_COUNT = 12;

export interface DaggersHeresyFlightKnifeVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2;
  readonly x: number; readonly y: number; readonly angleRad: number; readonly progress: number;
}
export interface DaggersHeresyPinnedKnifeVisual {
  readonly active: boolean; readonly index: 0 | 1 | 2;
  readonly x: number; readonly y: number; readonly angleRad: number;
  readonly pulseIntensity: number;
}
export interface DaggersHeresyCutLineVisual {
  readonly active: boolean; readonly centerX: number; readonly centerY: number;
  readonly halfWidthPx: number; readonly slashProgress: number; readonly pulseIntensity: number;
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
  readonly flightKnives: readonly DaggersHeresyFlightKnifeVisual[];
  readonly pinnedKnives: readonly DaggersHeresyPinnedKnifeVisual[];
  readonly tethersActive: boolean; readonly tetherPulse: number;
  readonly cutLine: DaggersHeresyCutLineVisual;
  readonly wristSnap: DaggersHeresyWristSnapVisual;
  readonly detonation: DaggersHeresyDetonationVisual;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const CRIT_OUTLINE_ABGR = hexToAbgr(DAGGERS_CRIT_OUTLINE_HEX);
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

function drawVoidCoreDisc(
  c: DualBufferCompositor, cx: number, cy: number, voidR: number, rimR: number,
  rimCol: number, alpha: number, minY: number, maxY: number,
): void {
  const outer = Math.max(2, snapPx(rimR + 1));
  const rOut2 = outer * outer; const rRim2 = rimR * rimR; const rVoid2 = voidR * voidR;
  const scx = snapPx(cx); const scy = snapPx(cy);
  for (let dy = -outer; dy <= outer; dy += 1) {
    const py = scy + dy; if (py < minY || py > maxY) continue;
    const dy2 = dy * dy;
    for (let dx = -outer; dx <= outer; dx += 1) {
      const d2 = dx * dx + dy2; if (d2 > rOut2) continue;
      const col = d2 <= rVoid2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : d2 <= rRim2 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      if (alpha >= 0.96) c.putPixel(scx + dx, py, col); else c.blendPixel(scx + dx, py, col, alpha);
    }
  }
}

function drawJaggedSpike(
  c: DualBufferCompositor, cx: number, cy: number, ang: number, innerR: number, tipR: number,
  halfBaseW: number, rimCol: number, hotTip: boolean, alpha: number, minY: number, maxY: number,
): void {
  const cosA = Math.cos(ang); const sinA = Math.sin(ang);
  const perpX = -sinA; const perpY = cosA;
  const span = Math.max(4, tipR - innerR);
  const steps = Math.max(7, Math.ceil(span * 1.15));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const r = innerR + span * u;
    const bx = cx + cosA * r; const by = cy + sinA * r;
    const w = halfBaseW * Math.pow(1 - u, 0.85); const iw = Math.ceil(w);
    const edgeCol = u > 0.76 && hotTip ? OBSIDIAN_CRIMSON_ABGR.hotTip : u > 0.42 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
    for (let o = -iw - 1; o <= iw + 1; o += 1) {
      const px = snapPx(bx + perpX * o); const py = snapPx(by + perpY * o);
      if (py < minY || py > maxY) continue;
      const absO = Math.abs(o);
      if (absO > w + 0.6) c.blendPixel(px, py, INK_ABGR, alpha * 0.88);
      else if (absO >= Math.max(0.4, w - 1.2) || u > 0.72) c.blendPixel(px, py, edgeCol, alpha);
      else c.blendPixel(px, py, u < 0.45 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep, alpha);
    }
  }
  if (hotTip) {
    const tx = snapPx(cx + cosA * tipR); const ty = snapPx(cy + sinA * tipR);
    if (ty >= minY && ty <= maxY) {
      c.blendPixel(tx, ty, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
      drawObsidianHotTipGlow(c, tx, ty, 0.56 * alpha, 2, maxY);
    }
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

// Draws razor-sharp pinned obsidian-crimson dagger hilt sticking cleanly out of torso anchor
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

function renderCutLineAndSlash(
  c: DualBufferCompositor, cl: DaggersHeresyCutLineVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  if (!cl.active) return;
  const cx = toPx(cl.centerX) + oxPx; const cy = Math.min(maxY - 3, Math.max(minY + 3, toPx(cl.centerY) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const hw = cl.halfWidthPx * RENDER_SCALE;

  if (cl.slashProgress < 1) {
    const su = clamp01(cl.slashProgress); const sa = Math.pow(1 - su, 1.35);
    const arcHalfW = (hw + 14 * RENDER_SCALE) * (0.45 + 0.65 * Math.min(1, su * 3.2));
    const arcCurve = 4.6 * RENDER_SCALE;
    const steps = Math.max(20, snapPx(arcHalfW * 2.4));
    for (let i = 0; i <= steps; i += 1) {
      const t = (i / steps) * 2 - 1;
      const px = cx + t * arcHalfW;
      const py = cy + (1 - t * t) * arcCurve * (1 - su * 0.5);
      const thick = Math.max(0.8, (1 - t * t) * (4.4 - su * 2.6));
      for (let o = -Math.ceil(thick) - 1; o <= Math.ceil(thick) + 1; o += 1) {
        const ao = Math.abs(o);
        const col = ao > thick ? INK_ABGR : o < 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : ao < thick * 0.5 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol;
        plotClamped(c, px, py + o, col, ao > thick ? sa * 0.85 : sa, minY, maxY);
      }
    }
  }

  const pulse = clamp01(cl.pulseIntensity);
  const stretch = hw * (1.06 + pulse * 0.16);
  const x0 = cx - stretch; const x1 = cx + stretch;
  const rimSpan = stretch * 0.68;
  const hotSpan = stretch * (0.44 + 0.34 * pulse);
  drawClampedLine(c, cx - rimSpan - 2, cy - 1.5, cx + rimSpan + 2, cy - 1.5, INK_ABGR, 0.88, minY, maxY);
  drawClampedLine(c, cx - rimSpan - 2, cy + 1.5, cx + rimSpan + 2, cy + 1.5, INK_ABGR, 0.88, minY, maxY);
  drawClampedLine(c, cx - rimSpan, cy - 1, cx + rimSpan, cy - 1, rimCol, 0.92, minY, maxY);
  drawClampedLine(c, cx - rimSpan, cy + 1, cx + rimSpan, cy + 1, rimCol, 0.92, minY, maxY);
  drawClampedLine(c, x0, cy, x1, cy, rimCol, 0.96, minY, maxY);
  drawClampedLine(c, cx - rimSpan * 0.82, cy, cx + rimSpan * 0.82, cy, OBSIDIAN_CRIMSON_ABGR.voidCore, 1.0, minY, maxY);
  drawClampedLine(c, cx - hotSpan, cy, cx + hotSpan, cy, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.92 + pulse * 0.08, minY, maxY);
  drawObsidianHotTipGlow(c, x0, cy, 0.44 + 0.32 * pulse, 1, maxY);
  drawObsidianHotTipGlow(c, x1, cy, 0.44 + 0.32 * pulse, 1, maxY);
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

// Fierce 330ms jagged obsidian-crimson starburst & X-fracture chain-detonation (0 soap-bubble ring, 0 void washout)
function renderChainDetonation(
  c: DualBufferCompositor, det: DaggersHeresyDetonationVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!det.active) return;
  const p = clamp01(det.progress); if (p >= 0.995) return;
  const s = Math.max(0.7, det.radiusScale);
  const cx = toPx(det.x) + oxPx; const cy = Math.min(maxY - 3, Math.max(minY + 3, toPx(det.y) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const burst = 0.32 + 0.68 * (1 - Math.pow(1 - p, 4));
  const alpha = p < 0.52 ? 1 : Math.pow(1 - (p - 0.52) / 0.48, 1.5);
  const voidR = snapPx((13.5 * s * (p < 0.16 ? 0.72 + (p / 0.16) * 0.28 : 1 - Math.max(0, p - 0.52) * 1.45)) * RENDER_SCALE);
  const spikeReach = toSize((15 + 32 * burst) * s);

  for (let i = 0; i < DAGGERS_HERESY_DETONATION_SPIKE_COUNT; i += 1) {
    const isPrimary = i % 2 === 0;
    const jitter = (((seed + i * 31) % 11) - 5) * 0.032;
    const ang = (i / DAGGERS_HERESY_DETONATION_SPIKE_COUNT) * Math.PI * 2 + jitter + 0.12;
    const lenScale = isPrimary ? (0.86 + ((i * 5) % 4) * 0.08) : (0.56 + ((i * 3) % 3) * 0.09);
    drawJaggedSpike(c, cx, cy, ang, Math.max(2, voidR * 0.52), Math.max(10, spikeReach * lenScale), (isPrimary ? 5.8 : 3.6) * s * (1 - p * 0.42), rimCol, isPrimary && p < 0.76, alpha, minY, maxY);
  }
  const xAngles: readonly number[] = [-2.52, -0.62, 0.62, 2.52];
  for (let k = 0; k < xAngles.length; k += 1) {
    const ang = xAngles[k]!;
    drawJaggedSpike(c, cx, cy, ang, Math.max(2, voidR * 0.45), Math.max(16, spikeReach * 1.24), 4.8 * s * (1 - p * 0.45), OBSIDIAN_CRIMSON_ABGR.hotTip, p < 0.8, alpha, minY, maxY);
  }
  if (voidR >= 3) drawVoidCoreDisc(c, cx, cy, voidR, voidR + 2.6, rimCol, alpha, minY, maxY);

  const wakeHalfW = snapPx((14 + 26 * burst) * s * RENDER_SCALE);
  for (let dx = -wakeHalfW; dx <= wakeHalfW; dx += 1) {
    const distU = Math.abs(dx) / Math.max(1, wakeHalfW);
    const wa = alpha * (1 - distU * distU); if (wa <= 0.06) continue;
    const wx = snapPx(cx + dx);
    c.blendPixel(wx, maxY, OBSIDIAN_CRIMSON_ABGR.voidCore, wa * 0.95);
    if (maxY - 1 >= minY) c.blendPixel(wx, maxY - 1, distU < 0.55 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol, wa * 0.9);
    if (maxY - 2 >= minY && ((wx & 3) === 0 || distU < 0.35)) c.blendPixel(wx, maxY - 2, distU < 0.35 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, wa * 0.84);
  }

  for (let i = 0; i < DAGGERS_HERESY_SHARD_COUNT; i += 1) {
    const ang = (i / DAGGERS_HERESY_SHARD_COUNT) * Math.PI * 2 + (i % 2) * 0.25;
    const dist = voidR + 4 + (spikeReach * 0.88 + 13 * RENDER_SCALE) * burst * (0.68 + (i % 3) * 0.16);
    const sx = cx + Math.cos(ang) * dist; const sy = cy + Math.sin(ang) * dist;
    if (sy < minY + 1 || sy > maxY - 1) continue;
    const spin = ang + p * 8.6 * (i % 2 === 0 ? 1 : -1);
    const len = (4.6 + (i % 2) * 1.8) * RENDER_SCALE * (1 - p * 0.42);
    const cA = Math.cos(spin) * len; const sA = Math.sin(spin) * len;
    drawClampedLine(c, sx - cA, sy - sA + 1, sx + cA, sy + sA + 1, INK_ABGR, alpha, minY, maxY);
    drawClampedLine(c, sx - cA, sy - sA, sx + cA, sy + sA, i % 3 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha, minY, maxY);
    drawClampedLine(c, sx - cA * 0.5, sy - sA * 0.5, sx + cA * 0.5, sy + sA * 0.5, OBSIDIAN_CRIMSON_ABGR.voidCore, alpha, minY, maxY);
  }

  drawObsidianRimGlowRing(c, cx, cy, Math.max(3, voidR + 2), Math.max(6, voidR + toSize(7.5)), tier, (tier === 'arch_heresy' ? 0.62 : 0.5) * alpha, maxY);
  if (p < 0.84) {
    renderHeresyArcCrackle(c, {
      mode: 'radial', originX: det.x, originY: det.y, radiusPx: Math.max(12, (spikeReach / RENDER_SCALE) * 0.9),
      tier, seed: seed ^ 0x99d, simTimeMs, lifeProgress: 0.15 + p * 0.85,
      forkCount: tier === 'arch_heresy' ? 3 : 2, alpha, offsetX: ox, offsetY: oy, clampAboveFloor: true,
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
  renderCutLineAndSlash(compositor, fx.cutLine, oxPx, oyPx, minY, maxY, tier);
  renderWristSnapSparks(compositor, fx.wristSnap, oxPx, oyPx, minY, maxY, tier);
  renderChainDetonation(compositor, fx.detonation, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
}
