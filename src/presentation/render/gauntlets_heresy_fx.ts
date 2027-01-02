import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  isHeresyActive, renderHeresyArcCrackle, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const GAUNTLETS_HERESY_CRATER_FISSURE_COUNT = 8;
export const GAUNTLETS_HERESY_CRATER_GRAVEL_COUNT = 12;

export interface GauntletsHeresyFxVisual {
  readonly active: boolean; readonly pillarActive: boolean;
  readonly pillarX: number; readonly pillarTopY: number; readonly pillarBottomY: number;
  readonly pillarProgress: number; readonly pillarHalfWidthPx: number;
  readonly craterActive: boolean; readonly craterX: number; readonly craterFloorY: number;
  readonly craterProgress: number; readonly craterRadiusScale: number;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const STONE_LIP_ABGR = hexToAbgr('#9da7bd');
const STONE_LIGHT_ABGR = hexToAbgr('#c6d4e1');
const STONE_MID_ABGR = hexToAbgr('#6b6378');
const STONE_DARK_ABGR = hexToAbgr('#3c364a');

const FISSURE_SPECS: readonly (readonly [number, number, number])[] = [
  [-1, 11.5, 4.4], [1, 12.0, 4.0], [-1, 20.5, 5.8], [1, 21.2, 5.4],
  [-1, 29.0, 4.0], [1, 29.8, 3.8], [-1, 36.0, 2.2], [1, 36.8, 2.0],
];
const GRAVEL_SPECS: readonly (readonly [number, number, number, number, number])[] = [
  [-1, 5.2, 34, 62, 0.0], [1, 5.5, 36, 66, 0.02], [-1, 9.8, 48, 54, 0.04], [1, 10.2, 50, 58, 0.03],
  [-1, 14.2, 58, 46, 0.06], [1, 14.8, 56, 48, 0.05], [-1, 7.2, 26, 74, 0.02], [1, 7.8, 28, 70, 0.04],
  [-1, 18.5, 64, 36, 0.08], [1, 19.0, 62, 38, 0.07], [-1, 12.0, 42, 50, 0.1], [1, 12.6, 44, 52, 0.09],
];
const STRIKE_LINE_FRACS = new Float32Array([-0.55, -0.22, 0.0, 0.24, 0.56]);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function drawClampedLine(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  abgr: number, alpha: number, maxY: number, minY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const py = snapPx(y0 + dy * u);
    if (py > maxY || py < minY) continue;
    const px = snapPx(x0 + dx * u);
    if (alpha >= 0.96) compositor.putPixel(px, py, abgr);
    else compositor.ditherPixel(px, py, abgr, alpha);
  }
}

function renderMeteorShockPillar(
  compositor: DualBufferCompositor, fx: GauntletsHeresyFxVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(fx.pillarProgress);
  const fade = p < 0.12 ? 0.85 + (p / 0.12) * 0.15 : Math.pow(clamp01(1 - (p - 0.12) / 0.88), 1.35);
  if (fade <= 0.04) return;
  const cxPx = toPx(fx.pillarX) + oxPx;
  const topPx = Math.max(minY, toPx(fx.pillarTopY) + oyPx);
  const botPx = Math.min(maxY, toPx(fx.pillarBottomY > 0 ? fx.pillarBottomY : ARENA_FLOOR_Y) + oyPx);
  const spanPx = Math.max(8, botPx - topPx);
  const headBaseHw = Math.max(4, fx.pillarHalfWidthPx * RENDER_SCALE * (1 - p * 0.42));
  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const bloomBase = (tier === 'arch_heresy' ? 0.62 : 0.48) * fade;
  const activeBotPx = Math.min(botPx, snapPx(topPx + spanPx * clamp01(p < 0.12 ? 0.84 + (p / 0.12) * 0.16 : 1)));
  const isMidAirTip = activeBotPx < botPx - 2;
  const tipTaperPx = isMidAirTip ? toSize(18, 12) : 0;

  for (let py = topPx; py <= activeBotPx; py += 1) {
    const v = (py - topPx) / Math.max(1, spanPx);
    const tipScale = tipTaperPx > 0 && activeBotPx - py < tipTaperPx ? Math.max(0.14, (activeBotPx - py) / tipTaperPx) : 1;
    const hw = Math.max(2, snapPx(headBaseHw * (0.38 + v * 1.18) * tipScale));
    const voidHw = Math.max(1, snapPx(hw * (p < 0.65 ? 0.56 : 0.36)));
    const rimHw = Math.max(voidHw + 1, snapPx(hw * 0.78));
    const backHw = Math.max(rimHw + 1, hw);
    for (let dx = -backHw; dx <= backHw; dx += 1) {
      const adx = Math.abs(dx); const px = cxPx + dx;
      let col: number; let alpha = fade;
      if (adx <= voidHw) { col = adx >= voidHw - 1 && voidHw >= 3 ? OBSIDIAN_CRIMSON_ABGR.voidDeep : OBSIDIAN_CRIMSON_ABGR.voidCore; alpha = Math.min(1, fade * 1.15); }
      else if (adx <= rimHw) { col = rimCol; }
      else if (adx < backHw) { col = OBSIDIAN_CRIMSON_ABGR.backGlowBright; alpha = fade * 0.9; }
      else { col = OBSIDIAN_CRIMSON_ABGR.backGlowMid; alpha = fade * 0.72; }
      if (alpha >= 0.95) compositor.putPixel(px, py, col); else compositor.ditherPixel(px, py, col, alpha);
    }
    // Outer lightBuf rim bloom strictly outside voidHw (0 void-core washout)
    const rimEnv = bloomBase * (0.65 + v * 0.35);
    if (rimEnv > 0.02) {
      for (let step = 1; step <= 4; step += 1) {
        const w = step === 1 ? 0.85 : step === 2 ? 0.5 : step === 3 ? 0.24 : 0.1;
        compositor.addLightPixel(cxPx - (backHw + step), py, 255, cg, cb, rimEnv * w);
        compositor.addLightPixel(cxPx + (backHw + step), py, 255, cg, cb, rimEnv * w);
      }
    }
  }

  const streakAlpha = clamp01(fade * 1.15);
  for (let i = 0; i < STRIKE_LINE_FRACS.length; i += 1) {
    const frac = STRIKE_LINE_FRACS[i] ?? 0;
    const y0 = topPx + snapPx(((i * 0.17 + p * 0.45) % 0.35) * spanPx * 0.4);
    const y1 = Math.min(activeBotPx, y0 + snapPx(spanPx * (0.58 - Math.abs(frac) * 0.24)));
    drawClampedLine(
      compositor, cxPx + snapPx(frac * headBaseHw * 0.82), y0, cxPx + snapPx(frac * headBaseHw * 1.65), y1,
      i === 2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, i === 2 ? streakAlpha : streakAlpha * 0.85, maxY, minY,
    );
  }
  if (p < 0.55) {
    const chevU = 1 - p / 0.55;
    const tipY = Math.min(activeBotPx, snapPx(topPx + spanPx * (0.28 + p * 1.1)));
    const wingY = Math.max(topPx, tipY - toSize(11, 8)); const wingW = toSize(9 + p * 7, 8);
    drawClampedLine(compositor, cxPx - wingW, wingY, cxPx, tipY, OBSIDIAN_CRIMSON_ABGR.hotTip, chevU, maxY, minY);
    drawClampedLine(compositor, cxPx + wingW, wingY, cxPx, tipY, OBSIDIAN_CRIMSON_ABGR.hotTip, chevU, maxY, minY);
    drawClampedLine(compositor, cxPx - wingW + 1, wingY, cxPx, tipY - 1, rimCol, chevU * 0.9, maxY, minY);
    drawClampedLine(compositor, cxPx + wingW - 1, wingY, cxPx, tipY - 1, rimCol, chevU * 0.9, maxY, minY);
    drawObsidianHotTipGlow(compositor, cxPx, topPx + 2, 0.72 * chevU, 2, maxY);
  }
  if (fade > 0.2) {
    renderHeresyArcCrackle(compositor, {
      mode: 'local', originX: fx.pillarX - fx.pillarHalfWidthPx * 0.55, originY: fx.pillarTopY + 4,
      targetX: fx.pillarX + fx.pillarHalfWidthPx * 0.65, targetY: Math.min(ARENA_FLOOR_Y - 2, fx.pillarBottomY - 3),
      tier, seed: fx.seed, simTimeMs: fx.simTimeMs, lifeProgress: p, forkCount: tier === 'arch_heresy' ? 2 : 1,
      alpha: fade, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
  }
}

function renderMeteorCrater(
  compositor: DualBufferCompositor, fx: GauntletsHeresyFxVisual,
  oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(fx.craterProgress);
  const fade = p < 0.08 ? p / 0.08 : p < 0.58 ? 1 : Math.pow(clamp01(1 - (p - 0.58) / 0.42), 1.35);
  if (fade <= 0.03) return;
  const cx = toPx(fx.craterX) + oxPx;
  const fy = Math.min(maxY, toPx(fx.craterFloorY > 0 ? fx.craterFloorY : ARENA_FLOOR_Y) + oyPx);
  const rScale = Math.max(0.75, Math.min(1.65, fx.craterRadiusScale));
  const rimCol = resolveHeresyRimAbgr(tier);
  const emberFade = fade * Math.pow(clamp01(1 - p * 1.15), 1.1);
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;

  const basinHw = toSize(22 * rScale * (0.8 + Math.min(1, p * 4) * 0.2), 14);
  compositor.fillRectAlpha(cx - basinHw, fy - 2, basinHw * 2 + 1, 3, INK_ABGR, Math.min(1, fade * 1.15));
  const lipHw = Math.max(8, basinHw - 2);
  if (fy - 3 >= minY) compositor.fillRectAlpha(cx - lipHw, fy - 3, lipHw * 2 + 1, 1, STONE_LIP_ABGR, fade * 0.94);
  for (let side = -1; side <= 1; side += 2) {
    const ridgeX = cx + side * (basinHw - 3);
    if (fy - 5 >= minY) {
      compositor.fillRectAlpha(ridgeX - 3, fy - 4, 7, 4, INK_ABGR, fade * 0.95);
      compositor.fillRectAlpha(ridgeX - 2, fy - 4, 5, 2, STONE_LIGHT_ABGR, fade * 0.92);
      compositor.fillRectAlpha(ridgeX - 2, fy - 2, 5, 2, STONE_MID_ABGR, fade * 0.9);
    }
  }
  if (emberFade > 0.06) {
    const emberHw = Math.max(5, basinHw - 6);
    compositor.drawLineAlpha(cx - basinHw, fy - 1, cx - emberHw, fy - 2, rimCol, emberFade * 0.95);
    compositor.drawLineAlpha(cx + emberHw, fy - 2, cx + basinHw, fy - 1, rimCol, emberFade * 0.95);
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 5; k += 1) compositor.addLightPixel(cx + s * (emberHw + k * 2), fy - 2, 255, cg, cb, 0.42 * emberFade);
    }
  }

  const crackGrow = Math.min(1, 0.42 + p * 5.2);
  for (let i = 0; i < FISSURE_SPECS.length; i += 1) {
    const sp = FISSURE_SPECS[i];
    if (!sp) continue;
    const [side, spanLog, riseLog] = sp;
    const reachPx = toSize(spanLog * rScale * crackGrow, 6);
    const stepUp = Math.min(9, Math.max(3, snapPx(riseLog * rScale * RENDER_SCALE * Math.min(1, 0.6 + p * 3))));
    const x0 = cx + side * 4; const midX = cx + side * Math.max(6, snapPx(reachPx * 0.54)); const endX = cx + side * reachPx;
    const yMid = Math.max(minY, fy - stepUp); const yEnd = Math.min(maxY, fy - 1);
    drawClampedLine(compositor, x0, fy, midX, yMid, INK_ABGR, fade, maxY, minY);
    drawClampedLine(compositor, x0, fy - 1, midX, Math.max(minY, yMid - 1), STONE_LIGHT_ABGR, fade * 0.92, maxY, minY);
    drawClampedLine(compositor, midX, yMid, endX, yEnd, INK_ABGR, fade, maxY, minY);
    drawClampedLine(
      compositor, midX, Math.max(minY, yMid - 1), endX, Math.max(minY, yEnd - 1),
      emberFade > 0.14 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : STONE_LIP_ABGR, fade * 0.9, maxY, minY,
    );
    if (emberFade > 0.14 && yMid - 1 >= minY) compositor.blendPixel(midX, yMid - 1, rimCol, emberFade * 0.95);
  }

  if (p < 0.38) {
    const waveU = p / 0.38; const waveA = (1 - waveU) * (1 - waveU);
    const rx = toSize((12 + waveU * 26) * rScale, 8); const ry = toSize((6 + waveU * 12) * rScale, 4);
    const steps = Math.max(24, rx * 2);
    for (let i = 0; i <= steps; i += 1) {
      const ang = Math.PI + (i / steps) * Math.PI;
      const px = snapPx(cx + Math.cos(ang) * rx); const py = snapPx(fy + Math.sin(ang) * ry);
      if (py > maxY || py < minY) continue;
      compositor.ditherPixel(px, py, i % 4 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, waveA);
      if (py + 1 <= maxY) compositor.ditherPixel(px, py + 1, INK_ABGR, waveA * 0.85);
    }
  }

  for (let g = 0; g < GRAVEL_SPECS.length; g += 1) {
    const gs = GRAVEL_SPECS[g];
    if (!gs) continue;
    const [side, baseOffLog, vxLog, vyLog, delayU] = gs;
    const localU = (p - delayU) / Math.max(0.15, 0.72 - delayU);
    if (localU <= 0 || localU >= 1) continue;
    const sec = localU * 0.44;
    const liftLog = Math.max(0, vyLog * sec - 0.5 * 240 * sec * sec);
    const gAlpha = fade * (1 - localU * localU);
    if (gAlpha <= 0.06) continue;
    const gx = snapPx(cx + side * (baseOffLog + vxLog * sec) * (0.82 + 0.18 * rScale) * RENDER_SCALE);
    const gy = Math.min(maxY, snapPx(fy - liftLog * RENDER_SCALE));
    if (gy < minY) continue;
    const col = g % 3 === 0 ? STONE_LIGHT_ABGR : g % 2 === 0 ? STONE_LIP_ABGR : STONE_MID_ABGR;
    const w = g % 3 === 0 ? 3 : 2; const topG = Math.min(maxY - 1, gy - 1);
    compositor.fillRectAlpha(gx - 1, Math.min(maxY - 2, topG), w + 1, 2, INK_ABGR, gAlpha * 0.88);
    compositor.fillRectAlpha(gx, topG, w, 2, col, gAlpha);
    if (topG + 1 <= maxY) compositor.blendPixel(gx + w - 1, topG + 1, STONE_DARK_ABGR, gAlpha * 0.8);
  }
}

// Zero-alloc 640x360 Meteor Spike downward shock-pillar & obsidian-stone crater (0 sub-floor pixels, 0 void washout)
export function renderGauntletsHeresyFx(
  compositor: DualBufferCompositor, fx: GauntletsHeresyFxVisual | null | undefined, ox = 0, oy = 0,
): void {
  if (!fx || !fx.active) return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;
  if (fx.craterActive) renderMeteorCrater(compositor, fx, oxPx, oyPx, minY, maxY, tier);
  if (fx.pillarActive) renderMeteorShockPillar(compositor, fx, ox, oy, oxPx, oyPx, minY, maxY, tier);
}
