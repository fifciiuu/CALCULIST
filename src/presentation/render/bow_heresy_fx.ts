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

export const BOW_HERESY_RAIN_ARROW_COUNT = 26;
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
  readonly active: boolean; readonly heroX: number; readonly liftPx: number; readonly progress: number;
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

function drawVNotchFletching(
  compositor: DualBufferCompositor, tailX: number, tailY: number, cosA: number, sinA: number,
  isColossal: boolean, alpha: number, rimCol: number, minY: number, maxY: number,
): void {
  const perpX = -sinA; const perpY = cosA;
  const plotSafe = (x: number, y: number, col: number, a: number): void => {
    const sy = snapPx(y); if (sy < minY || sy > maxY) return;
    if (a >= 0.96) compositor.putPixel(snapPx(x), sy, col);
    else compositor.blendPixel(snapPx(x), sy, col, a);
  };
  const vaneCount = isColossal ? 2 : 1;
  for (let v = 0; v < vaneCount; v += 1) {
    const shift = v === 0 ? 0 : -4.4 * RENDER_SCALE;
    const span = (isColossal ? (v === 0 ? 8.2 : 6.6) : 4.6) * RENDER_SCALE;
    const wingMax = (isColossal ? (v === 0 ? 6.2 : 4.8) : 2.7) * RENDER_SCALE;
    const steps = Math.max(5, snapPx(span * 1.4));
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const along = (isColossal ? 3.0 : 2.1) * RENDER_SCALE + shift - t * span;
        const bx = tailX + cosA * along; const by = tailY + sinA * along;
        const spread = (isColossal ? 1.5 : 1.0) + t * wingMax;
        for (let side = -1; side <= 1; side += 2) {
          const px = bx + perpX * spread * side; const py = by + perpY * spread * side;
          if (pass === 0) {
            plotSafe(px + perpX * side, py + perpY * side, INK_ABGR, alpha);
            plotSafe(px - cosA, py - sinA, INK_ABGR, alpha);
            plotSafe(px + perpX * 1.8 * side, py + perpY * 1.8 * side, CRIT_OUTLINE_ABGR, alpha * 0.94);
          } else {
            const col = t < 0.52 ? OBSIDIAN_CRIMSON_ABGR.hotTip : t < 0.8 ? ROSE_FLETCH_ABGR : rimCol;
            plotSafe(px, py, col, alpha);
            plotSafe(px - perpX * 0.85 * side, py - perpY * 0.85 * side, t < 0.45 ? OBSIDIAN_CRIMSON_ABGR.hotTip : ROSE_FLETCH_ABGR, alpha);
            if (isColossal) plotSafe(px - perpX * 1.65 * side, py - perpY * 1.65 * side, rimCol, alpha * 0.92);
          }
        }
      }
    }
  }
}

function paintObsidianArrow(
  compositor: DualBufferCompositor, tipPxX: number, tipPxY: number, angleRad: number,
  lengthLogicalPx: number, isColossal: boolean, alpha: number, tier: HeresyVisualTier,
  minY: number, maxY: number, emitLight = true, drawFletch = true,
): void {
  const cosA = Math.cos(angleRad); const sinA = Math.sin(angleRad);
  const perpX = -sinA; const perpY = cosA;
  const lenPx = lengthLogicalPx * RENDER_SCALE;
  const tailX = tipPxX - cosA * lenPx; const tailY = tipPxY - sinA * lenPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  const plotSafe = (x: number, y: number, col: number, a: number): void => {
    const sy = snapPx(y); if (sy < minY || sy > maxY) return;
    if (a >= 0.96) compositor.putPixel(snapPx(x), sy, col);
    else compositor.blendPixel(snapPx(x), sy, col, a);
  };

  if (drawFletch) drawVNotchFletching(compositor, tailX, tailY, cosA, sinA, isColossal, alpha, rimCol, minY, maxY);
  const steps = Math.max(12, snapPx(lenPx * 1.4));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    const halfW = u > 0.74
      ? (isColossal ? 3.5 : 1.9) * Math.max(0.25, 1 - (u - 0.74) / 0.3)
      : u < 0.2 ? (isColossal ? 1.8 : 1.0) : (isColossal ? 1.15 : 0.55);
    const outW = Math.ceil(halfW) + 2;
    for (let o = -outW; o <= outW; o += 1) {
      if (Math.abs(o) > halfW) plotSafe(bx + perpX * o, by + perpY * o, CRIT_OUTLINE_ABGR, alpha);
    }
    if (i === steps) {
      for (let d = 1; d <= 2; d += 1) {
        plotSafe(bx + cosA * d, by + sinA * d, CRIT_OUTLINE_ABGR, alpha);
        plotSafe(bx + cosA * d + perpX, by + sinA * d + perpY, CRIT_OUTLINE_ABGR, alpha);
        plotSafe(bx + cosA * d - perpX, by + sinA * d - perpY, CRIT_OUTLINE_ABGR, alpha);
      }
    }
  }
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const bx = tailX + (tipPxX - tailX) * u; const by = tailY + (tipPxY - tailY) * u;
    if (u > 0.74) {
      plotSafe(bx, by, u > 0.9 ? OBSIDIAN_CRIMSON_ABGR.hotTip : isColossal ? RUBY_HEAD_ABGR : rimCol, alpha);
      const wing = u < 0.92 ? (isColossal ? 3.0 : 1.45) * (1 - (u - 0.74) / 0.26) : 0;
      for (let o = 1; o <= Math.ceil(wing); o += 1) {
        const wCol = o === Math.ceil(wing) ? rimCol : isColossal && o === 1 ? OBSIDIAN_CRIMSON_ABGR.voidCore : RUBY_HEAD_ABGR;
        plotSafe(bx + perpX * o, by + perpY * o, wCol, alpha);
        plotSafe(bx - perpX * o, by - perpY * o, wCol, alpha);
      }
    } else {
      plotSafe(bx, by, OBSIDIAN_CRIMSON_ABGR.voidCore, alpha);
      if (isColossal) {
        plotSafe(bx + perpX, by + perpY, OBSIDIAN_CRIMSON_ABGR.voidDeep, alpha);
        plotSafe(bx - perpX, by - perpY, OBSIDIAN_CRIMSON_ABGR.voidDeep, alpha);
        plotSafe(bx + perpX * 1.8, by + perpY * 1.8, rimCol, alpha * 0.9);
        plotSafe(bx - perpX * 1.8, by - perpY * 1.8, rimCol, alpha * 0.9);
      } else {
        plotSafe(bx + perpX, by + perpY, OBSIDIAN_CRIMSON_ABGR.backGlowMid, alpha * 0.88);
        plotSafe(bx - perpX, by - perpY, OBSIDIAN_CRIMSON_ABGR.backGlowMid, alpha * 0.88);
      }
    }
  }
  if (emitLight) {
    drawObsidianRimGlowSegment(compositor, tailX, tailY, tipPxX, tipPxY, isColossal ? 2.6 : 1.5, toSize(isColossal ? 5.5 : 2.8), tier, (isColossal ? 0.56 : 0.34) * alpha, maxY);
    if (snapPx(tipPxY) >= minY && snapPx(tipPxY) <= maxY) drawObsidianHotTipGlow(compositor, tipPxX, tipPxY, (isColossal ? 0.72 : 0.48) * alpha, isColossal ? 2 : 1, maxY);
  }
}

function drawJaggedCraterSpike(
  compositor: DualBufferCompositor, cx: number, cy: number, ang: number,
  innerR: number, tipR: number, halfBaseW: number, rimCol: number,
  hotTip: boolean, alpha: number, minY: number, maxY: number,
): void {
  const cosA = Math.cos(ang); const sinA = Math.sin(ang);
  const perpX = -sinA; const perpY = cosA;
  const span = Math.max(4, tipR - innerR); const steps = Math.max(7, Math.ceil(span * 1.15));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const r = innerR + span * u;
    const bx = cx + cosA * r; const by = cy + sinA * r;
    const w = halfBaseW * Math.pow(1 - u, 0.86); const iw = Math.ceil(w);
    const edgeCol = u > 0.78 && hotTip ? OBSIDIAN_CRIMSON_ABGR.hotTip : u > 0.42 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
    for (let o = -iw - 1; o <= iw + 1; o += 1) {
      const px = snapPx(bx + perpX * o); const py = snapPx(by + perpY * o);
      if (py < minY || py > maxY) continue;
      const absO = Math.abs(o);
      if (absO > w + 0.6) compositor.blendPixel(px, py, INK_ABGR, alpha * 0.88);
      else if (absO >= Math.max(0.4, w - 1.2) || u > 0.74) compositor.blendPixel(px, py, edgeCol, alpha);
      else compositor.blendPixel(px, py, u < 0.45 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep, alpha);
    }
  }
  if (hotTip) {
    const tx = snapPx(cx + cosA * tipR); const ty = snapPx(cy + sinA * tipR);
    if (ty >= minY && ty <= maxY) { compositor.blendPixel(tx, ty, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha); drawObsidianHotTipGlow(compositor, tx, ty, 0.54 * alpha, 2, maxY); }
  }
}

// Body-hugging crimson lightning arcs & stepped energy wisps wrapping Hero's entire rising silhouette (zero detached foot wire)
function renderLeapWake(
  compositor: DualBufferCompositor, wake: BowHeresyLeapWakeVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!wake.active) return;
  const rimCol = resolveHeresyRimAbgr(tier);
  const fade = clamp01(1 - Math.max(0, wake.progress - 0.55) / 0.45);
  if (fade <= 0.04) return;
  const hx = toPx(wake.headX) + oxPx; const hy = toPx(wake.headY) + oyPx;
  const tx = toPx(wake.torsoX) + oxPx; const ty = toPx(wake.torsoY) + oyPx;
  const fy = Math.min(maxY, toPx(wake.footY) + oyPx);
  const dx = wake.trailDirX; const dy = wake.trailDirY;
  const bucket = Math.floor(simTimeMs / 36);

  const wisps: readonly (readonly [number, number, number])[] = [
    [hx - 6, hy + 2, 11], [tx - 10, ty - 2, 15], [tx - 7, ty + 9, 14], [tx + 6, ty + 1, 10], [tx - 6, fy - 4, 13],
  ];
  for (let w = 0; w < wisps.length; w += 1) {
    const wp = wisps[w]!; const len = wp[2] * RENDER_SCALE * (0.65 + 0.35 * fade);
    const sx = wp[0]; const sy = wp[1]; const ex = sx + dx * len; const ey = sy + dy * len;
    drawClampedLine(compositor, sx, sy + 1, ex, ey + 1, INK_ABGR, 0.86 * fade, minY, maxY);
    drawClampedLine(compositor, sx - 1, sy, ex - 1, ey, rimCol, 0.82 * fade, minY, maxY);
    drawClampedLine(compositor, sx, sy, ex, ey, OBSIDIAN_CRIMSON_ABGR.voidCore, 0.9 * fade, minY, maxY);
    if (sy >= minY && sy <= maxY) compositor.blendPixel(snapPx(sx), snapPx(sy), OBSIDIAN_CRIMSON_ABGR.hotTip, fade);
  }

  const arcs: readonly (readonly [number, number, number, number])[] = [
    [hx - 7, hy + 1, tx - 11, ty + 5],
    [tx + 9, ty - 5, tx + 3, ty + 8],
    [tx - 10, ty - 2, tx - 8, fy - 7],
    [tx - 2, ty + 7, tx + 5, fy - 2],
    [tx - 7, fy - 9, tx - 3, fy - 1],
  ];
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  for (let a = 0; a < arcs.length; a += 1) {
    const ar = arcs[a]!;
    let px = ar[0]; let py = ar[1]; const x1 = ar[2]; const y1 = ar[3];
    const adx = x1 - px; const ady = y1 - py; const len = Math.max(1, Math.hypot(adx, ady));
    const nx = -ady / len; const ny = adx / len;
    for (let seg = 1; seg <= 4; seg += 1) {
      const u = seg / 4;
      const hash = Math.sin((seed + bucket * 17 + a * 31) * 12.9898 + seg * 78.233) * 43758.5453;
      const jit = seg === 4 ? 0 : ((hash - Math.floor(hash)) * 2 - 1) * 4.5 * Math.sin(u * Math.PI);
      const qx = ar[0] + adx * u + nx * jit; const qy = Math.min(maxY, Math.max(minY, ar[1] + ady * u + ny * jit));
      drawClampedLine(compositor, px, py + 1, qx, qy + 1, INK_ABGR, 0.88 * fade, minY, maxY);
      drawClampedLine(compositor, px, py, qx, qy, seg === 2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 0.94 * fade, minY, maxY);
      if (seg === 2 && qy >= minY && qy <= maxY) compositor.addLightPixel(snapPx(qx), snapPx(qy), 255, cg, cb, 0.45 * fade);
      px = qx; py = qy;
    }
  }
  renderHeresyArcCrackle(compositor, {
    mode: 'local', originX: wake.torsoX - 6, originY: wake.headY + 2, targetX: wake.torsoX - 4, targetY: wake.footY - 3,
    tier, seed: seed ^ 0x4b1, simTimeMs, lifeProgress: 0.25 + wake.progress * 0.65, forkCount: 2, alpha: fade * 0.9, offsetX: ox, offsetY: oy, clampAboveFloor: true,
  });
}

function renderSkyNukeArrow(
  compositor: DualBufferCompositor, nuke: BowHeresySkyNukeVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!nuke.active) return;
  const tipPxX = toPx(nuke.x) + oxPx; const tipPxY = toPx(nuke.y) + oyPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  if (nuke.nocked) {
    const cond = clamp01(nuke.summonProgress);
    paintObsidianArrow(compositor, tipPxX, tipPxY, nuke.angleRad, 18 * BOW_HERESY_NUKE_ARROW_SCALE * (0.55 + 0.45 * cond), true, 0.45 + 0.55 * cond, tier, minY, maxY, true);
    renderHeresyArcCrackle(compositor, {
      mode: 'local', originX: nuke.tailX, originY: nuke.tailY, targetX: nuke.x, targetY: nuke.y,
      tier, seed: seed ^ 0x5c2, simTimeMs, lifeProgress: 0.35 + (nuke.glintActive ? nuke.glintProgress * 0.45 : 0),
      forkCount: tier === 'arch_heresy' ? 2 : 1, alpha: 0.9, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
    if (nuke.glintActive) renderHeresyFinisherGlint(compositor, nuke.x, nuke.y, clamp01(nuke.glintProgress), tier, ox, oy, simTimeMs);
    return;
  }
  const cosA = Math.cos(nuke.angleRad); const sinA = Math.sin(nuke.angleRad);
  const perpX = -sinA; const perpY = cosA;
  const streakLenPx = (nuke.isHanging ? 18 : 42 + 34 * nuke.posProgress) * RENDER_SCALE;
  const sx = tipPxX - cosA * streakLenPx; const sy = tipPxY - sinA * streakLenPx;
  for (let o = -3; o <= 3; o += 1) {
    const col = Math.abs(o) === 3 ? CRIT_OUTLINE_ABGR : Math.abs(o) === 2 ? rimCol : OBSIDIAN_CRIMSON_ABGR.voidCore;
    drawClampedLine(compositor, sx + perpX * o, sy + perpY * o, tipPxX - cosA * 10 + perpX * o, tipPxY - sinA * 10 + perpY * o, col, Math.abs(o) <= 1 ? 0.94 : 0.85, minY, maxY);
  }
  drawObsidianRimGlowSegment(compositor, sx, sy, tipPxX, tipPxY, 3.2, toSize(6.5), tier, 0.56, maxY);
  if (!nuke.isHanging) {
    paintObsidianArrow(compositor, toPx(nuke.echo1X) + oxPx, toPx(nuke.echo1Y) + oyPx, nuke.angleRad, 17 * BOW_HERESY_NUKE_ARROW_SCALE, true, 0.44, tier, minY, maxY, false, false);
    paintObsidianArrow(compositor, toPx(nuke.echo2X) + oxPx, toPx(nuke.echo2Y) + oyPx, nuke.angleRad, 17 * BOW_HERESY_NUKE_ARROW_SCALE, true, 0.24, tier, minY, maxY, false, false);
    for (let r = 0; r < 2; r += 1) {
      const back = (11 + r * 12) * RENDER_SCALE; const rad = (6.8 + r * 3.0) * RENDER_SCALE;
      const cx = tipPxX - cosA * back; const cy = tipPxY - sinA * back;
      drawClampedLine(compositor, cx - perpX * rad, cy - perpY * rad, cx + perpX * rad, cy + perpY * rad, r === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 0.84 - r * 0.22, minY, maxY);
    }
  }
  paintObsidianArrow(compositor, tipPxX, tipPxY, nuke.angleRad, 18.5 * BOW_HERESY_NUKE_ARROW_SCALE, true, 1.0, tier, minY, maxY, true);
  if (nuke.isHanging && nuke.glintActive) renderHeresyFinisherGlint(compositor, nuke.x, nuke.y, clamp01(nuke.glintProgress), tier, ox, oy, simTimeMs);
  renderHeresyArcCrackle(compositor, {
    mode: 'local', originX: nuke.x, originY: nuke.y, targetX: nuke.tailX, targetY: nuke.tailY,
    tier, seed: seed ^ 0x91e, simTimeMs, lifeProgress: 0.25 + nuke.progress * 0.7,
    forkCount: tier === 'arch_heresy' ? 3 : 2, alpha: 1, offsetX: ox, offsetY: oy, clampAboveFloor: true,
  });
}

function renderCraterShockwave(
  compositor: DualBufferCompositor, crater: BowHeresyCraterVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number,
  tier: HeresyVisualTier, simTimeMs: number, seed: number,
): void {
  if (!crater.active) return;
  const cx = toPx(crater.x) + oxPx; const fy = Math.min(maxY, toPx(crater.floorY) + oyPx);
  const rimCol = resolveHeresyRimAbgr(tier); const s = Math.max(0.7, crater.radiusScale);
  const cp = clamp01(crater.craterProgress); const cAlpha = cp < 0.62 ? 1 : clamp01((1 - cp) / 0.38);
  if (cAlpha > 0.04) {
    const craterHalfW = snapPx(34 * s * RENDER_SCALE * Math.min(1, 0.45 + cp * 3.5));
    const emberFade = clamp01(1 - cp * 1.15);
    for (let dx = -craterHalfW; dx <= craterHalfW; dx += 1) {
      const u = Math.abs(dx) / Math.max(1, craterHalfW); const px = snapPx(cx + dx);
      compositor.blendPixel(px, fy, OBSIDIAN_CRIMSON_ABGR.voidCore, cAlpha * (1 - u * 0.45));
      if (fy - 1 >= minY) compositor.blendPixel(px, fy - 1, u < 0.58 ? OBSIDIAN_CRIMSON_ABGR.voidCore : u < 0.8 ? STONE_MID_ABGR : STONE_LIP_ABGR, cAlpha * (1 - u * 0.3));
      if (fy - 2 >= minY && (u > 0.54 || (dx & 3) === 0)) compositor.blendPixel(px, fy - 2, emberFade > 0.12 && u < 0.64 ? rimCol : STONE_LIP_ABGR, cAlpha * (u > 0.54 ? 0.92 : emberFade * 0.88));
    }
    const ridges: readonly (readonly [number, number, number])[] = [[-22, 4, 5], [-10, 3, 4], [11, 3, 4], [23, 4, 5]];
    for (let i = 0; i < ridges.length; i += 1) {
      const rg = ridges[i]!; const rx = snapPx(cx + rg[0] * s * RENDER_SCALE);
      const rw = snapPx(rg[1] * RENDER_SCALE); const top = Math.max(minY, fy - snapPx(rg[2] * RENDER_SCALE));
      compositor.fillRectAlpha(rx - 1, top, rw + 2, fy - top + 1, INK_ABGR, cAlpha * 0.9);
      compositor.fillRectAlpha(rx, top + 1, rw, Math.max(1, fy - top - 1), STONE_MID_ABGR, cAlpha * 0.95);
      compositor.fillRectAlpha(rx, top, rw, 1, STONE_LIP_ABGR, cAlpha);
    }
  }
  const bp = clamp01(crater.blastProgress);
  if (bp < 0.995) {
    const burst = 0.28 + 0.72 * (1 - Math.pow(1 - bp, 4));
    const bAlpha = bp < 0.48 ? 1 : Math.pow(1 - (bp - 0.48) / 0.52, 1.5);
    const voidR = snapPx(13.5 * s * (1 - Math.max(0, bp - 0.55) * 1.4) * RENDER_SCALE);
    const spikeReach = toSize((14 + 34 * burst) * s);
    for (let i = 0; i < BOW_HERESY_CRATER_SPIKE_COUNT; i += 1) {
      const ang = -Math.PI + 0.08 + (i / (BOW_HERESY_CRATER_SPIKE_COUNT - 1)) * (Math.PI - 0.16);
      const isPrimary = i % 2 === 0;
      const lenScale = isPrimary ? (0.86 + ((i * 5) % 4) * 0.07) : (0.58 + ((i * 3) % 3) * 0.09);
      drawJaggedCraterSpike(compositor, cx, fy - 2, ang, Math.max(2, voidR * 0.5), Math.max(8, spikeReach * lenScale), (isPrimary ? 6.2 : 4.0) * s * (1 - bp * 0.4), rimCol, isPrimary && bp < 0.72, bAlpha, minY, maxY);
    }
    if (voidR >= 3) {
      const rOut = voidR + 3; const rOut2 = rOut * rOut; const rVoid2 = voidR * voidR;
      const scx = snapPx(cx); const scy = snapPx(fy - 2);
      for (let dy = -rOut; dy <= 2; dy += 1) {
        const py = scy + dy; if (py < minY || py > maxY) continue;
        for (let dx = -rOut; dx <= rOut; dx += 1) {
          const d2 = dx * dx + dy * dy; if (d2 > rOut2) continue;
          compositor.blendPixel(scx + dx, py, d2 <= rVoid2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol, bAlpha);
        }
      }
    }
    drawObsidianRimGlowRing(compositor, cx, fy - 2, Math.max(3, voidR + 2), Math.max(6, voidR + toSize(8.5)), tier, (tier === 'arch_heresy' ? 0.62 : 0.5) * bAlpha, maxY);
    if (bp < 0.84) {
      renderHeresyArcCrackle(compositor, {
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
  renderLeapWake(compositor, fx.leapWake, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs, fx.seed);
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
