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
import type { FacingDirection } from './skeleton_types.ts';

export interface SwordFlourishFxInput {
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly tipX: number;
  readonly tipY: number;
  readonly guardX: number;
  readonly guardY: number;
  readonly edgeX?: number | undefined;
  readonly edgeY?: number | undefined;
  readonly facing: FacingDirection;
  readonly glintHex?: string | undefined;
}

export interface BloodFlickSparkSample {
  readonly x: number;
  readonly y: number;
  readonly prevX: number;
  readonly prevY: number;
  readonly colorHex: string;
  readonly alpha: number;
}

export interface CrackingWardPaneInput {
  readonly centerX: number;
  readonly centerY: number;
  readonly facing: FacingDirection;
  readonly normalizedT: number;
  readonly guardBroken: boolean;
  readonly isOverhead?: boolean | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

export const SWORD_BLOOD_FLICK_START_MS = 320;
export const SWORD_BLOOD_FLICK_END_MS = 680;
export const SWORD_PLANT_IMPACT_MS = 1440;
export const SWORD_PLANT_SPARK_END_MS = 1720;
export const SWORD_FLOURISH_GLINT_START_MS = 1660;
export const SWORD_FLOURISH_GLINT_END_MS = 2060;
export const AXE_GRIT_FLICK_START_MS = 380;
export const AXE_GRIT_FLICK_END_MS = 760;
export const AXE_SHOULDER_SETTLE_GLINT_START_MS = 1320;
export const AXE_SHOULDER_SETTLE_GLINT_END_MS = 1780;
export const GREATSWORD_HAND_DUST_CLAP1_MS = 1440;
export const GREATSWORD_HAND_DUST_CLAP2_MS = 2000;
export const GREATSWORD_HAND_DUST_SPAN_MS = 380;
export const GREATSWORD_FLOURISH_SHEEN_START_MS = 2220;
export const GREATSWORD_FLOURISH_SHEEN_END_MS = 2520;
export const SPEAR_SPIN_START_MS = 180;
export const SPEAR_SPIN_END_MS = 860;
export const SPEAR_BUTT_PLANT_IMPACT_MS = 1020;
export const SPEAR_BUTT_DUST_END_MS = 1420;
export const SPEAR_LEAF_GLINT_START_MS = 1260;
export const SPEAR_LEAF_GLINT_END_MS = 1660;

export interface SpearFlourishFxInput {
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly buttX: number;
  readonly floorY: number;
  readonly tipX: number;
  readonly tipY: number;
  readonly spinCenterX?: number | undefined;
  readonly spinCenterY?: number | undefined;
  readonly shaftAngleRad?: number | undefined;
  readonly facing: FacingDirection;
  readonly glintHex?: string | undefined;
}

export interface GreatswordFlourishFxInput {
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly handsCenterX: number;
  readonly handsCenterY: number;
  readonly bladeAnchorX: number;
  readonly bladeAnchorY: number;
  readonly bladePinned?: boolean | undefined;
  readonly facing: FacingDirection;
  readonly glintHex?: string | undefined;
}

export interface HandDustMoteSample {
  readonly x: number;
  readonly y: number;
  readonly sizePx: number;
  readonly colorHex: string;
  readonly alpha: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function renderControlledFinisherGlint(
  compositor: DualBufferCompositor,
  x: number,
  y: number,
  progress: number,
  offsetX = 0,
  offsetY = 0,
  glintHex = '#f2c14e',
): void {
  const p = clamp01(Number.isFinite(progress) ? progress : 0);
  const env = p < 0.24 ? Math.sin((p / 0.24) * Math.PI * 0.5) : p <= 0.66 ? 1 : Math.cos(((p - 0.66) / 0.34) * Math.PI * 0.5);
  if (env <= 0.04) return;
  const cx = toPx(x) + toPx(offsetX);
  const cy = toPx(y) + toPx(offsetY);
  const arm = toSize(4.5 + env * 10, 3);
  const diag = toSize(1.8 + env * 4.5, 1);
  const core = hexToAbgr('#ffffff');
  const steel = hexToAbgr('#dce6f5');
  const gold = hexToAbgr(glintHex);
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  compositor.drawLine(cx - arm - 1, cy + 1, cx + arm + 1, cy + 1, ink);
  compositor.drawLine(cx + 1, cy - arm - 1, cx + 1, cy + arm + 1, ink);
  compositor.drawLine(cx - arm, cy, cx + arm, cy, gold);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, gold);
  compositor.drawLine(cx - diag, cy - diag, cx + diag, cy + diag, steel);
  compositor.drawLine(cx - diag, cy + diag, cx + diag, cy - diag, steel);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, core);
  compositor.drawQuantizedGlow(cx, cy, toSize(8 + env * 7), glintHex, 0.56 * env, 3);
}

export function sampleSwordBloodFlickSparks(
  input: SwordFlourishFxInput,
): readonly BloodFlickSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < SWORD_BLOOD_FLICK_START_MS || elapsed > SWORD_BLOOD_FLICK_END_MS) return [];
  const u = clamp01((elapsed - SWORD_BLOOD_FLICK_START_MS) / (SWORD_BLOOD_FLICK_END_MS - SWORD_BLOOD_FLICK_START_MS));
  const fade = Math.max(0, 1 - u);
  if (fade <= 0.04) return [];

  const result: BloodFlickSparkSample[] = [];
  const palette = ['#d93b48', '#f28b66', '#e8eef7', '#b5202e'] as const;
  const prevU = Math.max(0, u - 0.14);

  for (let i = 0; i < 12; i += 1) {
    const ang = -0.45 + i * 0.14;
    const speedPx = 14 + i * 3.4;
    const gravityPx = 13 + (i % 3) * 3.8;
    const dx = Math.cos(ang) * speedPx * input.facing;
    const dy = Math.sin(ang) * speedPx;
    const x = input.tipX + dx * u;
    const y = input.tipY + dy * u + gravityPx * u * u;
    const prevX = input.tipX + dx * prevU;
    const prevY = input.tipY + dy * prevU + gravityPx * prevU * prevU;
    result.push({
      x,
      y,
      prevX,
      prevY,
      colorHex: palette[i % palette.length] ?? '#d93b48',
      alpha: clamp01(fade * (i % 3 === 0 ? 1.08 : 0.94)),
    });
  }
  return result;
}

export function renderSwordFlourishFx(
  compositor: DualBufferCompositor,
  input: SwordFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 1750);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const floorPxY = INTERNAL_FLOOR_Y + oyPx;
  const sparks = sampleSwordBloodFlickSparks(input);
  if (sparks.length > 0) {
    const flickU = clamp01((elapsed - SWORD_BLOOD_FLICK_START_MS) / (SWORD_BLOOD_FLICK_END_MS - SWORD_BLOOD_FLICK_START_MS));
    const fade = Math.max(0, 1 - flickU);
    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const abgr = hexToAbgr(sp.colorHex);
      const sx = toPx(sp.x) + oxPx;
      const sy = Math.min(floorPxY, toPx(sp.y) + oyPx);
      if (i < 5 && sp.alpha > 0.25) {
        compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, Math.min(floorPxY, toPx(sp.prevY) + oyPx), sx, sy, abgr, sp.alpha);
      } else {
        compositor.ditherPixel(sx, sy, abgr, sp.alpha);
      }
    }
    compositor.drawQuantizedGlow(toPx(input.tipX) + oxPx, toPx(input.tipY) + oyPx, toSize(9), '#f2a64e', 0.36 * fade, 2);
  }

  if (elapsed >= SWORD_PLANT_IMPACT_MS && elapsed <= SWORD_PLANT_SPARK_END_MS) {
    const u = clamp01((elapsed - SWORD_PLANT_IMPACT_MS) / (SWORD_PLANT_SPARK_END_MS - SWORD_PLANT_IMPACT_MS));
    const fade = Math.max(0, 1 - u);
    const tx = toPx(input.tipX) + oxPx;
    const ty = Math.min(floorPxY, toPx(input.tipY) + oyPx);
    for (let i = 0; i < 6; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (3 + (i >> 1) * 3.5) * RENDER_SCALE * u;
      const lift = Math.sin(u * Math.PI) * (2.5 + (i % 3) * 1.4) * RENDER_SCALE;
      const col = hexToAbgr(i < 2 ? '#f2c14e' : '#c6d4e1');
      compositor.ditherPixel(snapPx(tx + side * spread), Math.min(floorPxY, snapPx(ty - lift)), col, fade);
    }
    compositor.drawQuantizedGlow(tx, ty - 1, toSize(6), '#f2c14e', 0.34 * fade, 2);
  }

  if (elapsed >= SWORD_FLOURISH_GLINT_START_MS && elapsed <= SWORD_FLOURISH_GLINT_END_MS) {
    const glintU = (elapsed - SWORD_FLOURISH_GLINT_START_MS) / (SWORD_FLOURISH_GLINT_END_MS - SWORD_FLOURISH_GLINT_START_MS);
    const gx = input.guardX + (input.tipX - input.guardX) * 0.56;
    const gy = input.guardY + (input.tipY - input.guardY) * 0.56;
    renderControlledFinisherGlint(compositor, gx, gy, glintU, offsetX, offsetY, input.glintHex ?? '#f2c14e');
  }
}

export function sampleAxeGritFlickSparks(
  input: SwordFlourishFxInput,
): readonly BloodFlickSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < AXE_GRIT_FLICK_START_MS || elapsed > AXE_GRIT_FLICK_END_MS) return [];
  const u = clamp01((elapsed - AXE_GRIT_FLICK_START_MS) / (AXE_GRIT_FLICK_END_MS - AXE_GRIT_FLICK_START_MS));
  const fade = Math.max(0, 1 - u);
  if (fade <= 0.04) return [];

  const result: BloodFlickSparkSample[] = [];
  const palette = ['#d93b48', '#c6d4e1', '#f5b855', '#9b93a8'] as const;
  const prevU = Math.max(0, u - 0.14);

  for (let i = 0; i < 10; i += 1) {
    const ang = 0.18 + i * 0.1;
    const speedPx = 11 + i * 2.4;
    const gravityPx = 14 + (i % 3) * 3.6;
    const dx = Math.cos(ang) * speedPx * input.facing;
    const dy = Math.sin(ang) * speedPx;
    const x = input.tipX + dx * u;
    const y = input.tipY + dy * u + gravityPx * u * u;
    const prevX = input.tipX + dx * prevU;
    const prevY = input.tipY + dy * prevU + gravityPx * prevU * prevU;
    result.push({
      x,
      y,
      prevX,
      prevY,
      colorHex: palette[i % palette.length] ?? '#d93b48',
      alpha: clamp01(fade * (i % 3 === 0 ? 1.05 : 0.92)),
    });
  }
  return result;
}

export function renderAxeFlourishFx(
  compositor: DualBufferCompositor,
  input: SwordFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 2100);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const floorPxY = INTERNAL_FLOOR_Y + oyPx;
  const sparks = sampleAxeGritFlickSparks(input);
  if (sparks.length > 0) {
    const flickU = clamp01((elapsed - AXE_GRIT_FLICK_START_MS) / (AXE_GRIT_FLICK_END_MS - AXE_GRIT_FLICK_START_MS));
    const fade = Math.max(0, 1 - flickU);
    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const abgr = hexToAbgr(sp.colorHex);
      const sx = toPx(sp.x) + oxPx;
      const sy = Math.min(floorPxY, toPx(sp.y) + oyPx);
      if (i % 3 === 2 && sp.alpha > 0.25) {
        compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, Math.min(floorPxY, toPx(sp.prevY) + oyPx), sx, sy, abgr, sp.alpha);
      } else {
        compositor.ditherPixel(sx, sy, abgr, sp.alpha);
      }
    }
    compositor.drawQuantizedGlow(toPx(input.tipX) + oxPx, Math.min(floorPxY, toPx(input.tipY) + oyPx), toSize(8), '#f5b855', 0.3 * fade, 2);
  }

  if (elapsed >= AXE_SHOULDER_SETTLE_GLINT_START_MS && elapsed <= AXE_SHOULDER_SETTLE_GLINT_END_MS) {
    const glintU =
      (elapsed - AXE_SHOULDER_SETTLE_GLINT_START_MS) /
      (AXE_SHOULDER_SETTLE_GLINT_END_MS - AXE_SHOULDER_SETTLE_GLINT_START_MS);
    const gx = input.edgeX ?? input.guardX + (input.tipX - input.guardX) * 0.78;
    const gy = input.edgeY ?? input.guardY + (input.tipY - input.guardY) * 0.78;
    renderControlledFinisherGlint(compositor, gx, gy, glintU, offsetX, offsetY, input.glintHex ?? '#f2c14e');
  }
}

// Translucent cracking arcane ward-pane for FloatingCaster cues (strictly distinct from Silver Block domes)
export function renderCrackingWardPane(
  compositor: DualBufferCompositor,
  input: CrackingWardPaneInput,
): void {
  const u = clamp01(Number.isFinite(input.normalizedT) ? input.normalizedT : 0);
  const oxPx = toPx(input.offsetX ?? 0);
  const oyPx = toPx(input.offsetY ?? 0);
  const overhead = input.isOverhead === true;
  const cx = toPx(input.centerX + (overhead ? input.facing * 2 : input.facing * 9)) + oxPx;
  const cy = toPx(input.centerY) + oyPx;
  const fade = input.guardBroken ? Math.max(0, 1 - (u - 0.82) / 0.18) : 0.92;
  if (fade <= 0.05) return;

  const paneRim = hexToAbgr('#78d8ff');
  const paneCore = hexToAbgr('#b8ecff');
  const crackCol = hexToAbgr('#ffffff');
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  const rx = toSize(overhead ? 10 : 4);
  const ry = toSize(overhead ? 4 : 9);
  const midOff = toSize(overhead ? 4 : 3);
  const splitPx = input.guardBroken ? toSize((u - 0.82) * 28, 0) : 0;

  const drawShard = (dx: number, dy: number): void => {
    const x0 = cx + dx;
    const y0 = cy + dy;
    if (overhead) {
      compositor.drawLineAlpha(x0 - rx, y0, x0 - midOff, y0 - ry, paneRim, fade);
      compositor.drawLineAlpha(x0 - midOff, y0 - ry, x0 + midOff, y0 - ry, paneRim, fade);
      compositor.drawLineAlpha(x0 + midOff, y0 - ry, x0 + rx, y0, paneRim, fade);
      compositor.drawLineAlpha(x0 + rx, y0, x0 + midOff, y0 + ry, paneRim, fade);
      compositor.drawLineAlpha(x0 + midOff, y0 + ry, x0 - midOff, y0 + ry, paneRim, fade);
      compositor.drawLineAlpha(x0 - midOff, y0 + ry, x0 - rx, y0, paneRim, fade);
      compositor.drawLineAlpha(x0 - toSize(5), y0 - 1, x0 + toSize(5), y0 + 1, paneCore, fade * 0.7);
      return;
    }
    compositor.drawLineAlpha(x0, y0 - ry, x0 + rx, y0 - midOff, paneRim, fade);
    compositor.drawLineAlpha(x0 + rx, y0 - midOff, x0 + rx, y0 + midOff, paneRim, fade);
    compositor.drawLineAlpha(x0 + rx, y0 + midOff, x0, y0 + ry, paneRim, fade);
    compositor.drawLineAlpha(x0, y0 + ry, x0 - rx, y0 + midOff, paneRim, fade);
    compositor.drawLineAlpha(x0 - rx, y0 + midOff, x0 - rx, y0 - midOff, paneRim, fade);
    compositor.drawLineAlpha(x0 - rx, y0 - midOff, x0, y0 - ry, paneRim, fade);
    compositor.drawLineAlpha(x0 - toSize(2), y0 - toSize(4), x0 + toSize(2), y0 + toSize(4), paneCore, fade * 0.7);
  };

  if (input.guardBroken) {
    drawShard(-splitPx, -splitPx * 0.5);
    drawShard(splitPx, splitPx * 0.5);
  } else {
    drawShard(0, 0);
    if (u >= 0.35) {
      compositor.drawLineAlpha(cx - 3, cy - 4, cx + 1, cy, crackCol, fade);
      compositor.drawLineAlpha(cx + 1, cy, cx - 1, cy + 6, crackCol, fade);
      compositor.putPixel(cx + 1, cy + 1, ink);
    }
  }
  compositor.drawQuantizedGlow(cx, cy, toSize(8), '#3fd2e8', 0.32 * fade, 2);
}

// Temporary 1-2px dark stone-seam entry shadow right on INTERNAL_FLOOR_Y while buried (strictly y <= floorY)
export function renderFloorBurialEntrySlit(
  compositor: DualBufferCompositor,
  entryX: number,
  floorY: number,
  halfWidthPx = 4,
  offsetX = 0,
  offsetY = 0,
): void {
  const cx = toPx(entryX) + toPx(offsetX);
  const fy = toPx(floorY) + toPx(offsetY);
  const hw = toSize(halfWidthPx, 2);
  const ink = hexToAbgr(INK_CONTOUR_HEX);
  const rim = hexToAbgr('#2b2738');
  compositor.fillRect(cx - hw, fy, hw * 2 + 1, 1, ink);
  compositor.fillRect(cx - Math.max(1, hw - 1), fy - 1, Math.max(3, (hw - 1) * 2 + 1), 1, rim);
}

export function sampleGreatswordHandDustMotes(
  input: GreatswordFlourishFxInput,
): readonly HandDustMoteSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const result: HandDustMoteSample[] = [];
  const claps = [GREATSWORD_HAND_DUST_CLAP1_MS, GREATSWORD_HAND_DUST_CLAP2_MS] as const;
  const palette = ['#e4e0d8', '#c8c3ba', '#a39d96', '#f0ece4'] as const;

  for (let c = 0; c < claps.length; c += 1) {
    const start = claps[c] ?? 0;
    if (elapsed < start || elapsed > start + GREATSWORD_HAND_DUST_SPAN_MS) continue;
    const u = clamp01((elapsed - start) / GREATSWORD_HAND_DUST_SPAN_MS);
    const fade = Math.max(0, 1 - u);
    if (fade <= 0.04) continue;
    for (let i = 0; i < 12; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const spreadX = (2.2 + (i >> 1) * 1.95) * side * (0.32 + u * 1.02);
      const driftY = (-3.6 - (i % 4) * 1.9) * u + 8.5 * u * u;
      result.push({
        x: input.handsCenterX + spreadX,
        y: input.handsCenterY + driftY,
        sizePx: i % 2 === 0 && u < 0.72 ? 2 : 1,
        colorHex: palette[(i + c) % palette.length] ?? '#e4e0d8',
        alpha: clamp01(fade * (i % 2 === 0 ? 0.96 : 0.84)),
      });
    }
  }
  return result;
}

export function renderGreatswordFlourishFx(
  compositor: DualBufferCompositor,
  input: GreatswordFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 2300);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const floorPxY = INTERNAL_FLOOR_Y + oyPx;
  const motes = sampleGreatswordHandDustMotes(input);
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i];
    if (!m) continue;
    const abgr = hexToAbgr(m.colorHex);
    const sx = toPx(m.x) + oxPx;
    const sy = Math.min(floorPxY, toPx(m.y) + oyPx);
    if (m.sizePx >= 2) {
      compositor.fillRectAlpha(sx, sy, 2, 2, abgr, m.alpha);
    } else {
      compositor.ditherPixel(sx, sy, abgr, m.alpha);
    }
  }

  // Subtle fuller-confined steel sheen strictly on the visible upright planted blade (zero floating star)
  if (
    input.bladePinned === true &&
    elapsed >= GREATSWORD_FLOURISH_SHEEN_START_MS &&
    elapsed <= GREATSWORD_FLOURISH_SHEEN_END_MS
  ) {
    const u = clamp01(
      (elapsed - GREATSWORD_FLOURISH_SHEEN_START_MS) /
        (GREATSWORD_FLOURISH_SHEEN_END_MS - GREATSWORD_FLOURISH_SHEEN_START_MS),
    );
    const env = Math.sin(u * Math.PI);
    if (env > 0.1) {
      const bx = toPx(input.bladeAnchorX) + oxPx;
      const topY = toPx(input.bladeAnchorY + 4) + oyPx;
      const botY = floorPxY - 5;
      const sy = snapPx(topY + (botY - topY) * u);
      const sheenCol = hexToAbgr('#f0f5fc');
      if (sy >= topY && sy <= botY) {
        compositor.drawLineAlpha(bx - 1, sy + 1, bx + 1, sy - 1, sheenCol, 0.85 * env);
        compositor.putPixel(bx, sy, hexToAbgr('#ffffff'));
      }
    }
  }
}

export function sampleSpearButtPlantDust(
  input: SpearFlourishFxInput,
): readonly HandDustMoteSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < SPEAR_BUTT_PLANT_IMPACT_MS || elapsed > SPEAR_BUTT_DUST_END_MS) return [];
  const u = clamp01(
    (elapsed - SPEAR_BUTT_PLANT_IMPACT_MS) / (SPEAR_BUTT_DUST_END_MS - SPEAR_BUTT_PLANT_IMPACT_MS),
  );
  const fade = Math.max(0, 1 - u);
  if (fade <= 0.04) return [];

  const result: HandDustMoteSample[] = [];
  const palette = ['#e4e0d8', '#c6d4e1', '#9b93a8', '#f2c14e'] as const;
  for (let i = 0; i < 12; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const ringTier = i < 8 ? 1 : 2;
    const spreadX = (3.5 + (i >> 1) * 2.4) * side * (0.28 + u * 0.96);
    const liftY = ringTier === 1 ? -Math.sin(u * Math.PI) * (3.2 + (i % 3) * 1.1) : -Math.sin(u * Math.PI) * (5.2 + (i % 2) * 1.6);
    result.push({
      x: input.buttX + spreadX,
      y: Math.min(input.floorY, input.floorY + liftY),
      sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: palette[i % palette.length] ?? '#c6d4e1',
      alpha: clamp01(fade * (ringTier === 1 ? 0.94 : 0.78)),
    });
  }
  return result;
}

export function renderSpearFlourishFx(
  compositor: DualBufferCompositor,
  input: SpearFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 1850);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const floorPxY = toPx(input.floorY) + oyPx;
  if (
    elapsed >= SPEAR_SPIN_START_MS &&
    elapsed <= SPEAR_SPIN_END_MS &&
    input.spinCenterX !== undefined &&
    input.spinCenterY !== undefined &&
    input.shaftAngleRad !== undefined
  ) {
    const u = clamp01((elapsed - SPEAR_SPIN_START_MS) / (SPEAR_SPIN_END_MS - SPEAR_SPIN_START_MS));
    const env = Math.sin(u * Math.PI);
    if (env > 0.08) {
      const cx = toPx(input.spinCenterX) + oxPx;
      const cy = toPx(input.spinCenterY) + oyPx;
      const baseAng = input.shaftAngleRad;
      const inkCol = hexToAbgr(INK_CONTOUR_HEX);
      const leadCol = hexToAbgr('#f8fafc');
      const midCol = hexToAbgr('#7dd3fc');
      const tailCol = hexToAbgr('#38bdf8');
      const buttLeadCol = hexToAbgr('#e2e8f0');
      const buttTailCol = hexToAbgr('#94a3b8');
      const tipR = toSize(32.5);
      const buttR = toSize(34.0);
      for (let i = 0; i < 34; i += 1) {
        const frac = i / 33;
        const aTip = baseAng + frac * 1.18;
        const aButt = baseAng + Math.PI + frac * 0.88;
        const alpha = env * Math.pow(1 - frac, 0.85) * 0.96;
        const cosT = Math.cos(aTip) * input.facing;
        const sinT = Math.sin(aTip);
        const tx = cx + cosT * tipR;
        const ty = cy + sinT * tipR;
        if (snapPx(ty) <= floorPxY) {
          if (frac < 0.36) {
            const oxInk = tx + cosT * 1.5;
            const oyInk = ty + sinT * 1.5;
            if (snapPx(oyInk) <= floorPxY) compositor.putPixel(oxInk, oyInk, inkCol);
          }
          const tCol = frac < 0.28 ? leadCol : frac < 0.66 ? midCol : tailCol;
          compositor.ditherPixel(tx, ty, tCol, alpha);
          const innerY = ty - sinT;
          if (snapPx(innerY) <= floorPxY) {
            compositor.ditherPixel(tx - cosT, innerY, frac < 0.45 ? midCol : tailCol, alpha * 0.78);
          }
          if (frac < 0.42 && snapPx(ty - sinT * 2) <= floorPxY) {
            compositor.ditherPixel(tx - cosT * 2, ty - sinT * 2, tailCol, alpha * 0.5);
          }
        }
        const cosB = Math.cos(aButt) * input.facing;
        const sinB = Math.sin(aButt);
        const bx = cx + cosB * buttR;
        const by = cy + sinB * buttR;
        if (snapPx(by) <= floorPxY) {
          compositor.ditherPixel(bx, by, frac < 0.4 ? buttLeadCol : buttTailCol, alpha * 0.74);
          if (frac < 0.45 && snapPx(by - sinB) <= floorPxY) {
            compositor.ditherPixel(bx - cosB, by - sinB, buttTailCol, alpha * 0.46);
          }
        }
      }
      compositor.drawQuantizedGlow(cx, cy, toSize(10), '#dce6f5', 0.24 * env, 2);
    }
  }

  const dust = sampleSpearButtPlantDust(input);
  if (dust.length > 0) {
    const u = clamp01(
      (elapsed - SPEAR_BUTT_PLANT_IMPACT_MS) / (SPEAR_BUTT_DUST_END_MS - SPEAR_BUTT_PLANT_IMPACT_MS),
    );
    const fade = Math.max(0, 1 - u);
    const fy = toPx(input.floorY) + oyPx;
    const bx = toPx(input.buttX) + oxPx;
    const ringRx = toSize(5 + u * 16, 5);
    const ringBand = toSize(5);
    const ringCol = hexToAbgr('#e4e0d8');
    const sparkCol = hexToAbgr('#f2c14e');
    compositor.drawLineAlpha(bx - ringRx, fy, bx - Math.max(1, ringRx - ringBand), fy, ringCol, fade);
    compositor.drawLineAlpha(bx + Math.max(1, ringRx - ringBand), fy, bx + ringRx, fy, ringCol, fade);
    if (u < 0.35) {
      const flashFade = 1 - u / 0.35;
      compositor.fillRectAlpha(bx - 3, fy - 1, 7, 2, sparkCol, flashFade);
    }
    for (let i = 0; i < dust.length; i += 1) {
      const m = dust[i];
      if (!m) continue;
      const abgr = hexToAbgr(m.colorHex);
      const sx = toPx(m.x) + oxPx;
      const sy = Math.min(fy, toPx(m.y) + oyPx);
      if (m.sizePx >= 2) {
        compositor.fillRectAlpha(sx, Math.min(fy - 1, sy), 2, 2, abgr, m.alpha);
      } else {
        compositor.ditherPixel(sx, sy, abgr, m.alpha);
      }
    }
    compositor.drawQuantizedGlow(bx, fy - 1, toSize(10), '#f2c14e', 0.36 * fade, 2);
  }

  if (elapsed >= SPEAR_LEAF_GLINT_START_MS && elapsed <= SPEAR_LEAF_GLINT_END_MS) {
    const u = (elapsed - SPEAR_LEAF_GLINT_START_MS) / (SPEAR_LEAF_GLINT_END_MS - SPEAR_LEAF_GLINT_START_MS);
    renderControlledFinisherGlint(
      compositor,
      input.tipX,
      input.tipY,
      u,
      offsetX,
      offsetY,
      input.glintHex ?? '#f2c14e',
    );
  }
}
