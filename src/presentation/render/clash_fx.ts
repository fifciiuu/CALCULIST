import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  hexToAbgr,
  snapPx,
  toPx,
  toSize,
} from './compositor.ts';
import { type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, isHeresyActive, resolveHeresyRimAbgr } from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';

export interface HeroSurgeAuraInput {
  readonly rootX: number;
  readonly floorY: number;
  readonly facing: FacingDirection;
  readonly intensity: number;
  readonly progress: number;
  readonly heresyTier: HeresyVisualTier;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

export interface DefenderBootCracksInput {
  readonly rootX: number;
  readonly floorY: number;
  readonly facing: FacingDirection;
  readonly intensity: number;
  readonly progress: number;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

const WISP_SPEC: readonly (readonly [number, number, number, number])[] = [
  [-6.8, 2, 7.5, 0.0],
  [6.4, 3, 8.2, 0.16],
  [-8.6, 10, 6.8, 0.32],
  [8.2, 12, 7.2, 0.48],
  [-5.2, 19, 6.2, 0.64],
  [5.8, 21, 6.0, 0.8],
];

const CRACK_BRANCHES: readonly (readonly [number, number, number])[] = [
  [-1, 7.5, 2.5],
  [1, 8.2, 2.0],
  [-1, 15.0, 3.6],
  [1, 15.8, 3.2],
  [-1, 20.5, 1.8],
  [1, 21.2, 1.6],
];

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const GOLD_CORE_ABGR = hexToAbgr('#ffffff');
const GOLD_MID_ABGR = hexToAbgr('#fff3b0');
const GOLD_RIM_ABGR = hexToAbgr('#f2c14e');
const CRACK_MID_ABGR = hexToAbgr('#2b2738');
const CRACK_LIP_ABGR = hexToAbgr('#9da7bd');
const CRACK_RIM_ABGR = hexToAbgr('#6b6378');
const GRIT_LIGHT_ABGR = hexToAbgr('#c6d4e1');
const GRIT_DARK_ABGR = hexToAbgr('#4e475c');

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

// Stepped 2-3px silhouette-hugging Hero power-surge rim-wisps + boot pressure pulse (zero blob, zero blade star)
export function renderHeroClashSurgeAura(
  compositor: DualBufferCompositor,
  input: HeroSurgeAuraInput,
): void {
  const env = clamp01(Number.isFinite(input.intensity) ? input.intensity : 0);
  if (env <= 0.04) return;
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const oxPx = toPx(input.offsetX ?? 0);
  const oyPx = toPx(input.offsetY ?? 0);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(input.rootX) + oxPx;
  const fy = Math.min(maxY, toPx(input.floorY) + oyPx);
  const f = input.facing;
  const hOn = isHeresyActive(input.heresyTier);
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : GOLD_CORE_ABGR;
  const midCol = hOn ? resolveHeresyRimAbgr(input.heresyTier) : GOLD_MID_ABGR;
  const rimCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : GOLD_RIM_ABGR;
  const lr = hOn ? 255 : 242;
  const lg = hOn ? (input.heresyTier === 'arch_heresy' ? 0 : 23) : 193;
  const lb = hOn ? (input.heresyTier === 'arch_heresy' ? 40 : 43) : 78;

  const ringInner = toSize(3.5 + p * 4.5, 3);
  const ringOuter = toSize(10.5 + p * 6.5, 7);
  for (let side = -1; side <= 1; side += 2) {
    const x0 = cx + side * ringInner;
    const x1 = cx + side * ringOuter;
    compositor.drawLineAlpha(x0, fy, x1, fy, INK_ABGR, env * 0.95);
    compositor.drawLineAlpha(x0, fy - 1, x1, fy - 1, midCol, env * 0.95);
    compositor.drawLineAlpha(x0, fy - 2, snapPx((x0 + x1) * 0.5), fy - 2, coreCol, env * 0.72);
    compositor.addLightPixel(snapPx((x0 + x1) * 0.5), fy - 1, lr, lg, lb, 0.38 * env);
  }

  for (let i = 0; i < WISP_SPEC.length; i += 1) {
    const spec = WISP_SPEC[i];
    if (!spec) continue;
    const [dxLog, baseUpLog, hLog, phaseOff] = spec;
    const localU = (p * 1.55 + phaseOff) % 1;
    const wispEnv = env * Math.sin(localU * Math.PI);
    if (wispEnv <= 0.08) continue;

    const risePx = (baseUpLog + localU * 11) * RENDER_SCALE;
    const tipY = snapPx(fy - risePx - hLog * RENDER_SCALE);
    const botY = Math.min(maxY, snapPx(fy - risePx));
    const hPx = Math.max(4, botY - tipY);
    const inward = (1 - localU * 0.18) * dxLog;
    const wx = snapPx(cx + inward * f * RENDER_SCALE);

    for (let dy = 0; dy < hPx; dy += 1) {
      const py = botY - dy;
      if (py > maxY) continue;
      const u = dy / Math.max(1, hPx - 1);
      const sway = (u > 0.55 ? 1 : 0) * (dxLog < 0 ? 1 : -1) * f;
      const px = wx + sway;
      const w = u > 0.68 ? 1 : u > 0.24 ? 2 : 3;
      const col = u > 0.72 ? coreCol : u > 0.3 ? midCol : rimCol;
      const half = w >> 1;
      compositor.blendPixel(px - half - 1, py, INK_ABGR, wispEnv * 0.9);
      compositor.blendPixel(px - half + w, py, INK_ABGR, wispEnv * 0.9);
      for (let k = 0; k < w; k += 1) {
        compositor.blendPixel(px - half + k, py, col, wispEnv);
      }
      if (dy % 2 === 0) {
        compositor.addLightPixel(px, py, lr, lg, lb, 0.34 * wispEnv);
      }
    }
  }
}

export function renderDefenderBootCracks(
  compositor: DualBufferCompositor,
  input: DefenderBootCracksInput,
): void {
  const env = clamp01(Number.isFinite(input.intensity) ? input.intensity : 0);
  if (env <= 0.04) return;
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const oxPx = toPx(input.offsetX ?? 0);
  const oyPx = toPx(input.offsetY ?? 0);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(input.rootX) + oxPx;
  const fy = Math.min(maxY, toPx(input.floorY) + oyPx);
  const hOn = isHeresyActive(input.heresyTier ?? 'none');
  const fissureRimCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : CRACK_MID_ABGR;

  const seamHw = toSize(10 + env * 10, 6);
  compositor.fillRectAlpha(cx - seamHw, fy - 1, seamHw * 2 + 1, 2, INK_ABGR, Math.min(1, env * 1.15));
  compositor.fillRectAlpha(cx - Math.max(3, seamHw - 2), fy - 2, Math.max(7, (seamHw - 2) * 2 + 1), 1, CRACK_LIP_ABGR, env * 0.78);

  for (let i = 0; i < CRACK_BRANCHES.length; i += 1) {
    const b = CRACK_BRANCHES[i];
    if (!b) continue;
    const [side, spanLog, riseLog] = b;
    const reachPx = toSize(spanLog * (0.4 + env * 0.6), 4);
    const stepUp = Math.min(5, Math.max(2, snapPx(riseLog * env * RENDER_SCALE)));
    const xStart = cx + side * 2;
    const midX = cx + side * Math.max(3, snapPx(reachPx * 0.52));
    const endX = cx + side * reachPx;
    const yMid = Math.max(fy - stepUp, fy - 5);
    const yEnd = Math.min(maxY, fy - 1);
    compositor.drawLineAlpha(xStart, fy, midX, yMid, INK_ABGR, env);
    compositor.drawLineAlpha(xStart, fy - 1, midX, Math.max(yMid - 1, fy - 6), CRACK_LIP_ABGR, env * 0.85);
    compositor.drawLineAlpha(midX, yMid, endX, yEnd, INK_ABGR, env);
    compositor.drawLineAlpha(midX, yMid - 1, endX, Math.max(yEnd - 1, fy - 2), fissureRimCol, env * 0.9);
    if (yMid - 1 <= maxY) compositor.blendPixel(midX, yMid - 1, hOn ? resolveHeresyRimAbgr(input.heresyTier ?? 'heresy') : GRIT_LIGHT_ABGR, env * 0.9);
    if (yEnd - 1 <= maxY) compositor.blendPixel(endX, yEnd - 1, CRACK_LIP_ABGR, env * 0.82);
  }

  for (let g = 0; g < 10; g += 1) {
    const phase = (p * 1.7 + g * 0.11) % 1;
    const gAlpha = env * Math.sin(phase * Math.PI);
    if (gAlpha <= 0.08) continue;
    const side = g % 2 === 0 ? -1 : 1;
    const spread = (4.0 + (g >> 1) * 3.4 + phase * 4.2) * RENDER_SCALE;
    const lift = Math.sin(phase * Math.PI) * (4.2 + (g % 3) * 2.8) * RENDER_SCALE;
    const gx = snapPx(cx + side * spread);
    const gy = Math.min(maxY, snapPx(fy - lift));
    const col = g % 3 === 0 ? GRIT_LIGHT_ABGR : g % 2 === 0 ? CRACK_LIP_ABGR : CRACK_RIM_ABGR;
    compositor.fillRectAlpha(gx, Math.min(maxY - 1, gy - 1), 2, 2, col, gAlpha);
    if (gy <= maxY) compositor.blendPixel(gx - side, gy, INK_ABGR, gAlpha * 0.85);
    if (gy - 1 <= maxY) compositor.blendPixel(gx + 1, gy - 1, GRIT_DARK_ABGR, gAlpha * 0.78);
  }
}
