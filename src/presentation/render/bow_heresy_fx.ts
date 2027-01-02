import { BOW_CRIT_OUTLINE_HEX, type BowWeaponVisual } from './bow_fx.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowRing, drawObsidianRimGlowSegment, isHeresyActive,
  renderHeresyArcCrackle, renderHeresyFinisherGlint, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const BOW_HERESY_RAIN_ARROW_COUNT = 30;
export const BOW_HERESY_NUKE_ARROW_SCALE = 1.5;
export const BOW_HERESY_CRATER_SPIKE_COUNT = 11;

export interface BowHeresyArrowVisual {
  readonly active: boolean; readonly kind: 'prefix' | 'skyward' | 'rain';
  readonly x: number; readonly y: number; readonly angleRad: number;
  readonly lengthPx: number; readonly alpha: number; readonly progress: number;
}
export interface BowHeresyGroundTickVisual {
  readonly active: boolean; readonly x: number; readonly y: number; readonly angleRad: number; readonly alpha: number;
}
export interface BowHeresyLeapWakeVisual {
  readonly active: boolean; readonly takeoffX: number; readonly takeoffY: number;
  readonly heroX: number; readonly liftPx: number; readonly progress: number;
  readonly headX: number; readonly headY: number; readonly torsoX: number; readonly torsoY: number;
  readonly footY: number; readonly trailDirX: number; readonly trailDirY: number;
}
export interface BowHeresySkyNukeVisual {
  readonly active: boolean; readonly nocked: boolean;
  readonly x: number; readonly y: number; readonly tailX: number; readonly tailY: number;
  readonly angleRad: number; readonly progress: number; readonly posProgress: number;
  readonly isHanging: boolean; readonly summonProgress: number;
  readonly glintActive: boolean; readonly glintProgress: number;
  readonly echo1X: number; readonly echo1Y: number; readonly echo2X: number; readonly echo2Y: number;
}
export interface BowHeresyCraterVisual {
  readonly active: boolean; readonly x: number; readonly floorY: number;
  readonly blastProgress: number; readonly craterProgress: number; readonly radiusScale: number;
}
export interface BowHeresyFxVisual {
  readonly active: boolean; readonly weaponVisual: BowWeaponVisual | null;
  readonly nockedArrowActive: boolean; readonly nockedTipX: number; readonly nockedTipY: number;
  readonly nockedAngleRad: number; readonly nockedLengthPx: number; readonly nockedSummonProgress: number;
  readonly arrows: readonly BowHeresyArrowVisual[]; readonly groundTicks: readonly BowHeresyGroundTickVisual[];
  readonly leapWake: BowHeresyLeapWakeVisual; readonly skyNuke: BowHeresySkyNukeVisual;
  readonly crater: BowHeresyCraterVisual;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const CRIT_OUTLINE_ABGR = hexToAbgr(BOW_CRIT_OUTLINE_HEX);
const STONE_LIP_ABGR = hexToAbgr('#9da7bd');
const STONE_MID_ABGR = hexToAbgr('#6b7285');
const RUBY_HEAD_ABGR = hexToAbgr('#dc2626');
const ROSE_FLETCH_ABGR = hexToAbgr('#fb7185');
const LEAP_NODES = 11;
const LEAP_CHAIN_X = new Float32Array(LEAP_NODES);
const LEAP_CHAIN_Y = new Float32Array(LEAP_NODES);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const hash01 = (n: number): number => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

function plotClamped(c: DualBufferCompositor, x: number, y: number, col: number, a: number, minY: number, maxY: number): void {
  const sy = snapPx(y); if (sy < minY || sy > maxY) return;
  if (a >= 0.96) c.putPixel(snapPx(x), sy, col); else c.blendPixel(snapPx(x), sy, col, a);
}

function drawClampedLine(
  c: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number, abgr: number, alpha: number, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0; const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) { const u = i / steps; plotClamped(c, x0 + dx * u, y0 + dy * u, abgr, alpha, minY, maxY); }
}

function drawVNotchFletching(
  c: DualBufferCompositor, tailX: number, tailY: number, cosA: number, sinA: number,
  isColossal: boolean, alpha: number, rimCol: number, minY: number, maxY: number,
): void {
  const perpX = -sinA; const perpY = cosA; const vaneCount = isColossal ? 2 : 1;
  for (let v = 0; v < vaneCount; v += 1) {
    const shift = v === 0 ? 0 : -4.4 * RENDER_SCALE;
    const span = (isColossal ? (v === 0 ? 8.2 : 6.6) : 4.6) * RENDER_SCALE;
    const wingMax = (isColossal ? (v === 0 ? 6.2 : 4.8) : 2.7) * RENDER_SCALE;
    const steps = Math.max(5, snapPx(span * 1.4));
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps; const along = (isColossal ? 3.0 : 2.1) * RENDER_SCALE + shift - t * span;
        const bx = tailX + cosA * along; const by = tailY + sinA * along; const spread = (isColossal ? 1.5 : 1.0) + t * wingMax;
        for (let side = -1; side <= 1; side += 2) {
          const px = bx + perpX * spread * side; const py = by + perpY * spread * side;
          if (pass === 0) {
            plotClamped(c, px + perpX * side, py + perpY * side, INK_ABGR, alpha, minY, maxY);
            plotClamped(c, px - cosA, py - sinA, INK_ABGR, alpha, minY, maxY);
            plotClamped(c, px + perpX * 1.8 * side, py + perpY * 1.8 * side, CRIT_OUTLINE_ABGR, alpha * 0.94, minY, maxY);
          } else {
            const col = t < 0.52 ? OBSIDIAN_CRIMSON_ABGR.hotTip : t < 0.8 ? ROSE_FLETCH_ABGR : rimCol;
            plotClamped(c, px, py, col, alpha, minY, maxY);
            plotClamped(c, px - perpX * 0.85 * side, py - perpY * 0.85 * side, t < 0.45 ? OBSIDIAN_CRIMSON_ABGR.hotTip : ROSE_FLETCH_ABGR, alpha, minY, maxY);
            if (isColossal) plotClamped(c, px - perpX * 1.65 * side, py - perpY * 1.65 * side, rimCol, alpha * 0.92, minY, maxY);
          }
        }
      }
    }
  }
}

function paintObsidianArrow(
  c: DualBufferCompositor, tipPxX: number, tipPxY: number, angleRad: number,
  lengthLogicalPx: number, isColossal: boolean, alpha: number, tier: HeresyVisualTier,
  minY: number, maxY: number, emitLight = true, drawFletch = true,
): void {
  const cosA = Math.cos(angleRad); const sinA = Math.sin(angleRad); const perpX = -sinA; const perpY = cosA;
  const lenPx = lengthLogicalPx * RENDER_SCALE; const tailX = tipPxX - cosA * lenPx; const tailY = tipPxY - sinA * lenPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  if (drawFletch) drawVNotchFletching(c, tailX, tailY, cosA, sinA, isColossal, alpha, rimCol, minY, maxY);
  const steps = Math.max(12, snapPx(lenPx * 1.4));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    const halfW = u > 0.72 ? (isColossal ? 3.6 : 1.9) * Math.max(0.25, 1 - (u - 0.72) / 0.32) : u < 0.18 ? (isColossal ? 1.25 : 0.85) : (isColossal ? 0.75 : 0.5);
    const outW = Math.ceil(halfW) + (u > 0.7 ? 2 : isColossal ? 1 : 2);
    for (let o = -outW; o <= outW; o += 1) if (Math.abs(o) > halfW) plotClamped(c, bx + perpX * o, by + perpY * o, CRIT_OUTLINE_ABGR, alpha, minY, maxY);
    if (i === steps) {
      for (let d = 1; d <= 2; d += 1) {
        plotClamped(c, bx + cosA * d, by + sinA * d, CRIT_OUTLINE_ABGR, alpha, minY, maxY);
        plotClamped(c, bx + cosA * d + perpX, by + sinA * d + perpY, CRIT_OUTLINE_ABGR, alpha, minY, maxY);
        plotClamped(c, bx + cosA * d - perpX, by + sinA * d - perpY, CRIT_OUTLINE_ABGR, alpha, minY, maxY);
      }
    }
  }
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    if (u > 0.72) {
      plotClamped(c, bx, by, u > 0.9 ? OBSIDIAN_CRIMSON_ABGR.hotTip : isColossal ? RUBY_HEAD_ABGR : rimCol, alpha, minY, maxY);
      const wing = u < 0.93 ? (isColossal ? 3.1 : 1.45) * (1 - (u - 0.72) / 0.28) : 0;
      for (let o = 1; o <= Math.ceil(wing); o += 1) {
        const wCol = o === Math.ceil(wing) ? rimCol : isColossal && o === 1 ? OBSIDIAN_CRIMSON_ABGR.voidCore : RUBY_HEAD_ABGR;
        plotClamped(c, bx + perpX * o, by + perpY * o, wCol, alpha, minY, maxY);
        plotClamped(c, bx - perpX * o, by - perpY * o, wCol, alpha, minY, maxY);
      }
    } else {
      plotClamped(c, bx, by, OBSIDIAN_CRIMSON_ABGR.voidCore, alpha, minY, maxY);
      const edge = isColossal ? OBSIDIAN_CRIMSON_ABGR.voidDeep : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      const ea = alpha * (isColossal ? 0.92 : 0.88);
      plotClamped(c, bx + perpX, by + perpY, edge, ea, minY, maxY);
      plotClamped(c, bx - perpX, by - perpY, edge, ea, minY, maxY);
    }
  }
  if (emitLight) {
    drawObsidianRimGlowSegment(c, tailX, tailY, tipPxX, tipPxY, isColossal ? 3.0 : 1.6, toSize(isColossal ? 5.2 : 2.8), tier, (isColossal ? 0.52 : 0.34) * alpha, maxY);
    if (snapPx(tipPxY) >= minY && snapPx(tipPxY) <= maxY) drawObsidianHotTipGlow(c, tipPxX, tipPxY, (isColossal ? 0.72 : 0.48) * alpha, isColossal ? 2 : 1, maxY);
  }
}

function drawJaggedCraterSpike(
  c: DualBufferCompositor, cx: number, cy: number, ang: number, innerR: number, tipR: number,
  halfBaseW: number, rimCol: number, hotTip: boolean, alpha: number, minY: number, maxY: number,
): void {
  const cosA = Math.cos(ang); const sinA = Math.sin(ang); const perpX = -sinA; const perpY = cosA;
  const span = Math.max(4, tipR - innerR); const steps = Math.max(7, Math.ceil(span * 1.15));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const r = innerR + span * u; const bx = cx + cosA * r; const by = cy + sinA * r;
    const w = halfBaseW * Math.pow(1 - u, 0.86); const iw = Math.ceil(w);
    const edgeCol = u > 0.78 && hotTip ? OBSIDIAN_CRIMSON_ABGR.hotTip : u > 0.42 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
    for (let o = -iw - 1; o <= iw + 1; o += 1) {
      const px = snapPx(bx + perpX * o); const py = snapPx(by + perpY * o); if (py < minY || py > maxY) continue;
      const absO = Math.abs(o);
      if (absO > w + 0.6) c.blendPixel(px, py, INK_ABGR, alpha * 0.88);
      else if (absO >= Math.max(0.4, w - 1.2) || u > 0.74) c.blendPixel(px, py, edgeCol, alpha);
      else c.blendPixel(px, py, u < 0.45 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep, alpha);
    }
  }
  if (hotTip) {
    const tx = snapPx(cx + cosA * tipR); const ty = snapPx(cy + sinA * tipR);
    if (ty >= minY && ty <= maxY) { c.blendPixel(tx, ty, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha); drawObsidianHotTipGlow(c, tx, ty, 0.54 * alpha, 2, maxY); }
  }
}

function drawJaggedFork(
  c: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number, seedVal: number,
  jitterPx: number, rimCol: number, alpha: number, cg: number, cb: number, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len; const ny = dx / len; let px = x0; let py = y0;
  for (let seg = 1; seg <= 3; seg += 1) {
    const u = seg / 3; const jit = seg === 3 ? 0 : (seg === 1 ? 1 : -1) * jitterPx * (0.65 + 0.5 * hash01(seedVal + seg * 19));
    const qx = x0 + dx * u + nx * jit; const qy = Math.min(maxY, Math.max(minY, y0 + dy * u + ny * jit));
    drawClampedLine(c, px + nx, py + ny, qx + nx, qy + ny, INK_ABGR, 0.9 * alpha, minY, maxY);
    drawClampedLine(c, px, py, qx, qy, seg === 2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 0.95 * alpha, minY, maxY);
    if (seg === 2 && qy >= minY && qy <= maxY) c.addLightPixel(snapPx(qx + nx), snapPx(qy + ny), 255, cg, cb, 0.36 * alpha);
    px = qx; py = qy;
  }
}

// Cohesive jagged surging ground-to-body lightning chain rising from stone takeoff into Hero's silhouette
function renderLeapWake(
  c: DualBufferCompositor, wake: BowHeresyLeapWakeVisual, oxPx: number, oyPx: number,
  minY: number, maxY: number, tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!wake.active) return;
  const u = clamp01(wake.progress); const fade = u < 0.72 ? 1 : clamp01((1 - u) / 0.28);
  if (fade <= 0.04) return;
  const sMin = u <= 0.42 ? 0 : clamp01((u - 0.42) / 0.58) * 0.92;
  const rimCol = resolveHeresyRimAbgr(tier); const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const bucket = Math.floor(simTimeMs / 32);
  const sx0 = toPx(wake.takeoffX) + oxPx; const sy0 = Math.min(maxY, toPx(wake.takeoffY) + oyPx);
  const hx = toPx(wake.headX) + oxPx; const hy = toPx(wake.headY) + oyPx;
  const tx = toPx(wake.torsoX) + oxPx; const ty = toPx(wake.torsoY) + oyPx;
  const fy = Math.min(maxY, toPx(wake.footY) + oyPx);
  const ex1 = tx - 3 * RENDER_SCALE; const ey1 = Math.max(minY + 2, ty - 2 * RENDER_SCALE);
  const spanX = ex1 - sx0; const spanY = ey1 - sy0; const chordLen = Math.max(1, Math.hypot(spanX, spanY));
  const perpX = -spanY / chordLen; const perpY = spanX / chordLen;

  for (let i = 0; i < LEAP_NODES; i += 1) {
    const warp = i === 0 || i === LEAP_NODES - 1 ? 0 : (hash01(seed + bucket * 19 + i * 53) - 0.5) * 0.065;
    const s = sMin + (1 - sMin) * clamp01(i / (LEAP_NODES - 1) + warp);
    const pinEnd = i === LEAP_NODES - 1 || (i === 0 && sMin < 0.04);
    const r1 = hash01(seed + bucket * 23 + i * 41); const r2 = hash01(seed + bucket * 37 + i * 67);
    const side = r2 < 0.28 ? ((i & 1) === 0 ? -1 : 1) : ((i + (bucket & 1)) & 1) === 0 ? 1 : -1;
    const amp = pinEnd ? 0 : (2.6 + 6.4 * Math.sin(s * Math.PI)) * RENDER_SCALE * (0.4 + 0.6 * s) * (r1 > 0.72 ? 1.55 : r1 < 0.28 ? 0.35 : 0.95);
    LEAP_CHAIN_X[i] = sx0 + spanX * Math.pow(s, 0.84) + perpX * amp * side;
    LEAP_CHAIN_Y[i] = Math.min(maxY, Math.max(minY, sy0 + spanY * s + perpY * amp * side));
  }
  for (let i = 0; i < LEAP_NODES - 1; i += 1) {
    const x0 = LEAP_CHAIN_X[i]!; const y0 = LEAP_CHAIN_Y[i]!; const x1 = LEAP_CHAIN_X[i + 1]!; const y1 = LEAP_CHAIN_Y[i + 1]!;
    const sMid = sMin + (1 - sMin) * ((i + 0.5) / (LEAP_NODES - 1));
    const segAlpha = fade * (0.55 + 0.45 * Math.min(1, (sMid - sMin) / Math.max(0.15, 1 - sMin) + 0.25));
    const thick = sMid > 0.42;
    drawClampedLine(c, x0 + perpX * 1.5, y0 + perpY * 1.5, x1 + perpX * 1.5, y1 + perpY * 1.5, INK_ABGR, 0.92 * segAlpha, minY, maxY);
    drawClampedLine(c, x0 - perpX * 1.5, y0 - perpY * 1.5, x1 - perpX * 1.5, y1 - perpY * 1.5, INK_ABGR, 0.92 * segAlpha, minY, maxY);
    drawClampedLine(c, x0, y0, x1, y1, rimCol, segAlpha, minY, maxY);
    if (thick) drawClampedLine(c, x0 + perpX * 0.85, y0 + perpY * 0.85, x1 + perpX * 0.85, y1 + perpY * 0.85, rimCol, 0.94 * segAlpha, minY, maxY);
    if (i > 0) drawClampedLine(c, x0, y0, x0 + (x1 - x0) * 0.32, y0 + (y1 - y0) * 0.32, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.96 * segAlpha, minY, maxY);
    if (sMid > 0.38 && i % 2 === 1) {
      const off = (3.4 + 2.2 * hash01(seed + bucket * 11 + i)) * RENDER_SCALE * (i % 4 === 1 ? 1 : -1);
      const mx = (x0 + x1) * 0.5 + perpX * off; const my = Math.min(maxY, Math.max(minY, (y0 + y1) * 0.5 + perpY * off));
      drawClampedLine(c, x0, y0, mx, my, INK_ABGR, 0.78 * segAlpha, minY, maxY);
      drawClampedLine(c, x0, y0, mx, my, rimCol, 0.76 * segAlpha, minY, maxY);
      drawClampedLine(c, mx, my, x1, y1, rimCol, 0.76 * segAlpha, minY, maxY);
    }
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 0.5));
    for (let k = 0; k <= steps; k += 1) {
      const lu = k / steps; const lx = x0 + (x1 - x0) * lu + perpX * (thick ? 2.2 : 1.4); const ly = snapPx(y0 + (y1 - y0) * lu + perpY * (thick ? 2.2 : 1.4));
      if (ly >= minY && ly <= maxY) c.addLightPixel(snapPx(lx), ly, 255, cg, cb, 0.36 * segAlpha);
    }
  }
  if (sMin < 0.25) {
    const gFade = fade * (1 - sMin / 0.25);
    const sparks: readonly (readonly [number, number])[] = [[-2.62, 9.5], [-2.12, 12.5], [-1.52, 10.5], [-0.94, 12.0], [-0.42, 9.0]];
    for (let k = 0; k < sparks.length; k += 1) {
      const sp = sparks[k]!; const ang = sp[0] + (hash01(seed + bucket * 13 + k * 29) - 0.5) * 0.24;
      const len = sp[1] * RENDER_SCALE * (0.72 + 0.28 * gFade);
      drawJaggedFork(c, sx0, maxY - 1, sx0 + Math.cos(ang) * len, Math.min(maxY - 1, maxY - 1 + Math.sin(ang) * len), seed + bucket * 31 + k * 17, 2.4 * RENDER_SCALE, rimCol, gFade, cg, cb, minY, maxY);
    }
  }
  const f1x = LEAP_CHAIN_X[LEAP_NODES - 1]!; const f1y = LEAP_CHAIN_Y[LEAP_NODES - 1]!;
  const f2x = LEAP_CHAIN_X[LEAP_NODES - 2]!; const f2y = LEAP_CHAIN_Y[LEAP_NODES - 2]!;
  const f3x = LEAP_CHAIN_X[LEAP_NODES - 3]!; const f3y = LEAP_CHAIN_Y[LEAP_NODES - 3]!;
  drawJaggedFork(c, f1x, f1y, hx - 6 * RENDER_SCALE, Math.max(minY, hy - 2 * RENDER_SCALE), seed + bucket * 7 + 1, 3.2 * RENDER_SCALE, rimCol, fade, cg, cb, minY, maxY);
  drawJaggedFork(c, f1x, f1y, tx + 9 * RENDER_SCALE, Math.min(maxY, ty - 1 * RENDER_SCALE), seed + bucket * 7 + 2, 3.0 * RENDER_SCALE, rimCol, fade * 0.94, cg, cb, minY, maxY);
  drawJaggedFork(c, f2x, f2y, tx - 8 * RENDER_SCALE, Math.min(maxY, fy - 2 * RENDER_SCALE), seed + bucket * 7 + 3, 3.2 * RENDER_SCALE, rimCol, fade * 0.92, cg, cb, minY, maxY);
  drawJaggedFork(c, f3x, f3y, tx + 5 * RENDER_SCALE, Math.min(maxY, fy - 5 * RENDER_SCALE), seed + bucket * 7 + 4, 2.6 * RENDER_SCALE, rimCol, fade * 0.85, cg, cb, minY, maxY);
}

// Sleek tapered aerodynamic slipstream wake strictly trailing the crisp 1.5x Sky-Nuke arrow
function renderSkyNukeArrow(
  c: DualBufferCompositor, nuke: BowHeresySkyNukeVisual, ox: number, oy: number, oxPx: number, oyPx: number,
  minY: number, maxY: number, tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!nuke.active) return;
  const tipPxX = toPx(nuke.x) + oxPx; const tipPxY = toPx(nuke.y) + oyPx; const rimCol = resolveHeresyRimAbgr(tier);
  if (nuke.nocked) {
    const cond = clamp01(nuke.summonProgress);
    const nockedLen = Math.max(18 * BOW_HERESY_NUKE_ARROW_SCALE, Math.hypot(nuke.x - nuke.tailX, nuke.y - nuke.tailY));
    paintObsidianArrow(c, tipPxX, tipPxY, nuke.angleRad, nockedLen * (0.55 + 0.45 * cond), true, 0.45 + 0.55 * cond, tier, minY, maxY, true);
    renderHeresyArcCrackle(c, {
      mode: 'local', originX: nuke.tailX + (nuke.x - nuke.tailX) * 0.52, originY: nuke.tailY + (nuke.y - nuke.tailY) * 0.52, targetX: nuke.x, targetY: nuke.y,
      tier, seed: seed ^ 0x5c2, simTimeMs, lifeProgress: 0.35 + (nuke.glintActive ? nuke.glintProgress * 0.45 : 0),
      forkCount: tier === 'arch_heresy' ? 2 : 1, alpha: 0.85, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
    if (nuke.glintActive) renderHeresyFinisherGlint(c, nuke.x, nuke.y, clamp01(nuke.glintProgress), tier, ox, oy, simTimeMs);
    return;
  }
  const cosA = Math.cos(nuke.angleRad); const sinA = Math.sin(nuke.angleRad); const perpX = -sinA; const perpY = cosA;
  const arrowLenLogical = 18.5 * BOW_HERESY_NUKE_ARROW_SCALE; const arrowLenPx = arrowLenLogical * RENDER_SCALE;
  const wakeStartX = tipPxX - cosA * (arrowLenPx + 3.5 * RENDER_SCALE); const wakeStartY = tipPxY - sinA * (arrowLenPx + 3.5 * RENDER_SCALE);
  const wakeLenPx = (34 + 14 * nuke.posProgress) * RENDER_SCALE; const wakeSteps = Math.max(16, snapPx(wakeLenPx * 1.2));
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  for (let i = 0; i <= wakeSteps; i += 1) {
    const u = i / wakeSteps; const bx = wakeStartX - cosA * (wakeLenPx * u); const by = wakeStartY - sinA * (wakeLenPx * u);
    const halfW = 2.35 * Math.pow(1 - u, 1.18); const a = (1 - u * 0.72) * 0.94;
    if (halfW < 0.55) { plotClamped(c, bx, by, u > 0.74 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, a, minY, maxY); continue; }
    const maxO = Math.ceil(halfW);
    for (let o = -maxO; o <= maxO; o += 1) {
      const ao = Math.abs(o); const col = ao >= halfW - 0.65 ? (u < 0.25 ? rimCol : ROSE_FLETCH_ABGR) : (u < 0.48 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol);
      plotClamped(c, bx + perpX * o, by + perpY * o, col, ao >= halfW - 0.65 ? a * 0.9 : a, minY, maxY);
    }
  }
  for (let side = -1; side <= 1; side += 2) {
    const sLen = (26 + 10 * nuke.posProgress) * RENDER_SCALE; const sSteps = Math.max(12, snapPx(sLen));
    for (let i = 0; i <= sSteps; i += 1) {
      const u = i / sSteps; const along = arrowLenPx + 2.5 * RENDER_SCALE + sLen * u; const perp = (5.4 - 2.1 * u) * RENDER_SCALE * side;
      const px = snapPx(tipPxX - cosA * along + perpX * perp); const py = snapPx(tipPxY - sinA * along + perpY * perp);
      if (py < minY || py > maxY) continue;
      const a = 0.88 * (1 - u * 0.82);
      c.blendPixel(px, py, u < 0.28 ? OBSIDIAN_CRIMSON_ABGR.hotTip : u < 0.58 ? ROSE_FLETCH_ABGR : rimCol, a);
      if ((i & 1) === 0) c.addLightPixel(snapPx(px + perpX * side), py, 255, cg, cb, 0.28 * a);
    }
  }
  const embers: readonly (readonly [number, number, number])[] = [[12, 6.8, 5.2], [22, -7.2, 4.6], [31, 4.4, 4.0], [39, -3.6, 3.4]];
  for (let e = 0; e < embers.length; e += 1) {
    const em = embers[e]!; const along = arrowLenPx + (em[0] + nuke.posProgress * 6) * RENDER_SCALE; const perp = em[1] * RENDER_SCALE;
    const ex = tipPxX - cosA * along + perpX * perp; const ey = tipPxY - sinA * along + perpY * perp; const elen = em[2] * RENDER_SCALE;
    drawClampedLine(c, ex, ey + 1, ex - cosA * elen, ey - sinA * elen + 1, INK_ABGR, 0.78, minY, maxY);
    drawClampedLine(c, ex, ey, ex - cosA * elen, ey - sinA * elen, e % 2 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 0.86 - e * 0.12, minY, maxY);
  }
  paintObsidianArrow(c, tipPxX, tipPxY, nuke.angleRad, arrowLenLogical, true, 1.0, tier, minY, maxY, true);
}

function renderCraterShockwave(
  c: DualBufferCompositor, crater: BowHeresyCraterVisual, ox: number, oy: number, oxPx: number, oyPx: number,
  minY: number, maxY: number, tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!crater.active) return;
  const cx = toPx(crater.x) + oxPx; const fy = Math.min(maxY, toPx(crater.floorY) + oyPx);
  const rimCol = resolveHeresyRimAbgr(tier); const s = Math.max(0.7, crater.radiusScale);
  const cp = clamp01(crater.craterProgress); const cAlpha = cp < 0.62 ? 1 : clamp01((1 - cp) / 0.38);
  if (cAlpha > 0.04) {
    const craterHalfW = snapPx(34 * s * RENDER_SCALE * Math.min(1, 0.45 + cp * 3.5)); const emberFade = clamp01(1 - cp * 1.15);
    for (let dx = -craterHalfW; dx <= craterHalfW; dx += 1) {
      const u = Math.abs(dx) / Math.max(1, craterHalfW); const px = snapPx(cx + dx);
      c.blendPixel(px, fy, OBSIDIAN_CRIMSON_ABGR.voidCore, cAlpha * (1 - u * 0.45));
      if (fy - 1 >= minY) c.blendPixel(px, fy - 1, u < 0.58 ? OBSIDIAN_CRIMSON_ABGR.voidCore : u < 0.8 ? STONE_MID_ABGR : STONE_LIP_ABGR, cAlpha * (1 - u * 0.3));
      if (fy - 2 >= minY && (u > 0.54 || (dx & 3) === 0)) c.blendPixel(px, fy - 2, emberFade > 0.12 && u < 0.64 ? rimCol : STONE_LIP_ABGR, cAlpha * (u > 0.54 ? 0.92 : emberFade * 0.88));
    }
    const ridges: readonly (readonly [number, number, number])[] = [[-22, 4, 5], [-10, 3, 4], [11, 3, 4], [23, 4, 5]];
    for (let i = 0; i < ridges.length; i += 1) {
      const rg = ridges[i]!; const rx = snapPx(cx + rg[0] * s * RENDER_SCALE); const rw = snapPx(rg[1] * RENDER_SCALE);
      const top = Math.max(minY, fy - snapPx(rg[2] * RENDER_SCALE));
      c.fillRectAlpha(rx - 1, top, rw + 2, fy - top + 1, INK_ABGR, cAlpha * 0.9);
      c.fillRectAlpha(rx, top + 1, rw, Math.max(1, fy - top - 1), STONE_MID_ABGR, cAlpha * 0.95);
      c.fillRectAlpha(rx, top, rw, 1, STONE_LIP_ABGR, cAlpha);
    }
  }
  const bp = clamp01(crater.blastProgress);
  if (bp < 0.995) {
    const burst = 0.28 + 0.72 * (1 - Math.pow(1 - bp, 4)); const bAlpha = bp < 0.48 ? 1 : Math.pow(1 - (bp - 0.48) / 0.52, 1.5);
    const voidR = snapPx(13.5 * s * (1 - Math.max(0, bp - 0.55) * 1.4) * RENDER_SCALE); const spikeReach = toSize((14 + 34 * burst) * s);
    for (let i = 0; i < BOW_HERESY_CRATER_SPIKE_COUNT; i += 1) {
      const ang = -Math.PI + 0.08 + (i / (BOW_HERESY_CRATER_SPIKE_COUNT - 1)) * (Math.PI - 0.16); const isPrimary = i % 2 === 0;
      const lenScale = isPrimary ? (0.86 + ((i * 5) % 4) * 0.07) : (0.58 + ((i * 3) % 3) * 0.09);
      drawJaggedCraterSpike(c, cx, fy - 2, ang, Math.max(2, voidR * 0.5), Math.max(8, spikeReach * lenScale), (isPrimary ? 6.2 : 4.0) * s * (1 - bp * 0.4), rimCol, isPrimary && bp < 0.72, bAlpha, minY, maxY);
    }
    if (voidR >= 3) {
      const rOut = voidR + 3; const rOut2 = rOut * rOut; const rVoid2 = voidR * voidR; const scx = snapPx(cx); const scy = snapPx(fy - 2);
      for (let dy = -rOut; dy <= 2; dy += 1) {
        const py = scy + dy; if (py < minY || py > maxY) continue;
        for (let dx = -rOut; dx <= rOut; dx += 1) { const d2 = dx * dx + dy * dy; if (d2 <= rOut2) c.blendPixel(scx + dx, py, d2 <= rVoid2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol, bAlpha); }
      }
    }
    drawObsidianRimGlowRing(c, cx, fy - 2, Math.max(3, voidR + 2), Math.max(6, voidR + toSize(8.5)), tier, (tier === 'arch_heresy' ? 0.62 : 0.5) * bAlpha, maxY);
    if (bp < 0.84) {
      renderHeresyArcCrackle(c, {
        mode: 'radial', originX: crater.x, originY: crater.floorY - 8, radiusPx: Math.max(12, (spikeReach / RENDER_SCALE) * 0.85),
        tier, seed: seed ^ 0x8a3, simTimeMs, lifeProgress: 0.15 + bp * 0.85,
        forkCount: tier === 'arch_heresy' ? 3 : 2, alpha: bAlpha, offsetX: ox, offsetY: oy, clampAboveFloor: true,
      });
    }
  }
}

export function renderBowHeresyFx(compositor: DualBufferCompositor, fx: BowHeresyFxVisual | null | undefined, ox = 0, oy = 0): void {
  if (!fx || !fx.active) return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox); const oyPx = toPx(oy); const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;
  renderLeapWake(compositor, fx.leapWake, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
  renderCraterShockwave(compositor, fx.crater, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
  for (let i = 0; i < fx.groundTicks.length; i += 1) {
    const gt = fx.groundTicks[i];
    if (gt && gt.active && gt.alpha > 0.04) paintObsidianArrow(compositor, toPx(gt.x) + oxPx, Math.min(maxY, toPx(gt.y) + oyPx), gt.angleRad, 10, false, gt.alpha, tier, minY, maxY, false);
  }
  if (fx.nockedArrowActive && !fx.skyNuke.active) {
    const cond = clamp01(fx.nockedSummonProgress);
    paintObsidianArrow(compositor, toPx(fx.nockedTipX) + oxPx, toPx(fx.nockedTipY) + oyPx, fx.nockedAngleRad, fx.nockedLengthPx * (0.48 + 0.52 * cond), false, 0.4 + 0.6 * cond, tier, minY, maxY, true);
  }
  for (let i = 0; i < fx.arrows.length; i += 1) {
    const a = fx.arrows[i]; if (!a || !a.active || a.alpha <= 0.04) continue;
    const tx = toPx(a.x) + oxPx; const ty = toPx(a.y) + oyPx; const streakLen = (a.kind === 'rain' ? 14 : 18) * RENDER_SCALE;
    drawClampedLine(compositor, tx - Math.cos(a.angleRad) * streakLen, ty - Math.sin(a.angleRad) * streakLen, tx, ty, resolveHeresyRimAbgr(tier), a.alpha * 0.72, minY, maxY);
    paintObsidianArrow(compositor, tx, ty, a.angleRad, a.lengthPx, false, a.alpha, tier, minY, maxY, a.kind !== 'rain' || (i & 1) === 0);
  }
  renderSkyNukeArrow(compositor, fx.skyNuke, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
}
