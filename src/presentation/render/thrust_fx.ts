import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  RENDER_SCALE,
  hexToAbgr,
  snapPx,
  toPx,
  toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianHotTipGlow,
  drawObsidianRimGlowSegment,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';

export interface SpearThrustFxInput {
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly axisAngleRad: number;
  readonly progress: number;
  readonly isImpale: boolean;
  readonly isCrit: boolean;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

export interface SpearSonicRingGeometry {
  readonly centerX: number;
  readonly centerY: number;
  readonly radiusAlongAxis: number;
  readonly radiusPerpAxis: number;
  readonly alpha: number;
}

export interface SpearThrustFxGeometry {
  readonly tipX: number;
  readonly tipY: number;
  readonly tailX: number;
  readonly tailY: number;
  readonly coneLengthPx: number;
  readonly coneHalfSpreadPx: number;
  readonly rings: readonly [SpearSonicRingGeometry, SpearSonicRingGeometry];
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function resolveSpearThrustFxGeometry(input: SpearThrustFxInput): SpearThrustFxGeometry {
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const fade = Math.max(0, 1 - p);
  const ox = input.originX + (input.offsetX ?? 0);
  const oy = input.originY + (input.offsetY ?? 0);
  const dx = Math.cos(input.axisAngleRad) * input.facing;
  const dy = Math.sin(input.axisAngleRad);

  const coneLengthPx = input.isImpale ? 36 : input.isCrit ? 26 : 23;
  const coneHalfSpreadPx = input.isImpale ? 5.2 : input.isCrit ? 3.5 : 3.0;
  const tipX = ox + dx * (coneLengthPx * 0.46);
  const tipY = oy + dy * (coneLengthPx * 0.46);
  const tailX = ox - dx * (coneLengthPx * 0.54);
  const tailY = oy - dy * (coneLengthPx * 0.54);

  const ring1Expand = 0.65 + p * 0.72;
  const ring2Expand = 0.52 + p * 0.82;
  const ring1Shift = input.isImpale ? -11.5 : -9.5;
  const ring2Shift = input.isImpale ? -21.5 : -17.5;

  const ring1: SpearSonicRingGeometry = {
    centerX: ox + dx * ring1Shift,
    centerY: oy + dy * ring1Shift,
    radiusAlongAxis: (input.isImpale ? 3.4 : 2.5) * ring1Expand,
    radiusPerpAxis: (input.isImpale ? 13.0 : 8.5) * ring1Expand,
    alpha: clamp01(fade * 1.12),
  };
  const ring2: SpearSonicRingGeometry = {
    centerX: ox + dx * ring2Shift,
    centerY: oy + dy * ring2Shift,
    radiusAlongAxis: (input.isImpale ? 2.7 : 2.0) * ring2Expand,
    radiusPerpAxis: (input.isImpale ? 9.8 : 6.4) * ring2Expand,
    alpha: clamp01(fade * 0.94),
  };

  return {
    tipX,
    tipY,
    tailX,
    tailY,
    coneLengthPx,
    coneHalfSpreadPx,
    rings: [ring1, ring2],
  };
}

function drawOrientedSonicRing(
  compositor: DualBufferCompositor,
  ring: SpearSonicRingGeometry,
  oxPx: number,
  oyPx: number,
  dx: number,
  dy: number,
  px: number,
  py: number,
  primaryCol: number,
  accentCol: number,
  inkCol: number,
  thick: boolean,
): void {
  if (ring.alpha <= 0.05) return;
  const cx = toPx(ring.centerX) + oxPx;
  const cy = toPx(ring.centerY) + oyPx;
  const rAlong = ring.radiusAlongAxis * RENDER_SCALE;
  const rPerp = ring.radiusPerpAxis * RENDER_SCALE;
  const steps = Math.max(32, snapPx(rPerp * 5));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const u = ca * rAlong;
    const v = sa * rPerp;
    const wx = cx + dx * u + px * v;
    const wy = cy + dy * u + py * v;
    const col = i % 3 === 0 ? primaryCol : accentCol;
    compositor.ditherPixel(wx - dx, wy - dy, inkCol, ring.alpha * 0.65);
    compositor.ditherPixel(wx, wy, col, ring.alpha);
    if (thick || Math.abs(sa) > 0.35) {
      compositor.ditherPixel(wx + dx, wy + dy, primaryCol, ring.alpha * 0.85);
    }
  }
}

export function renderSpearThrustFx(
  compositor: DualBufferCompositor,
  input: SpearThrustFxInput,
): void {
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.05) return;

  const oxPx = toPx(input.offsetX ?? 0);
  const oyPx = toPx(input.offsetY ?? 0);
  const geom = resolveSpearThrustFxGeometry({ ...input, offsetX: 0, offsetY: 0 });
  const dx = Math.cos(input.axisAngleRad) * input.facing;
  const dy = Math.sin(input.axisAngleRad);
  const px = -dy;
  const py = dx;

  const tipPxX = toPx(geom.tipX) + oxPx;
  const tipPxY = toPx(geom.tipY) + oyPx;
  const tailPxX = toPx(geom.tailX) + oxPx;
  const tailPxY = toPx(geom.tailY) + oyPx;
  const halfSpreadPx = geom.coneHalfSpreadPx * RENDER_SCALE;

  const heresyTier: HeresyVisualTier = input.heresyTier ?? 'none';
  const heresyOn = isHeresyActive(heresyTier);
  const heresyRim = resolveHeresyRimAbgr(heresyTier);
  const coreCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr('#ffffff');
  const midCol = heresyOn
    ? heresyRim
    : hexToAbgr(input.isImpale ? '#48d6ff' : input.isCrit ? '#dce8f8' : '#c6d4e1');
  const rimCol = heresyOn
    ? OBSIDIAN_CRIMSON_ABGR.backGlowBright
    : hexToAbgr(input.isImpale ? '#f2c14e' : input.isCrit ? '#29b6f6' : '#5e6b85');
  const inkCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr(INK_CONTOUR_HEX);
  const tipCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : coreCol;

  for (let s = -halfSpreadPx; s <= halfSpreadPx; s += 0.6) {
    const ratio = Math.abs(s) / Math.max(0.5, halfSpreadPx);
    const col = heresyOn
      ? (ratio < 0.42 ? coreCol : ratio < 0.78 ? midCol : rimCol)
      : (ratio < 0.24 ? coreCol : ratio < 0.68 ? midCol : rimCol);
    const startShift = ratio * (input.isImpale ? 7.5 : 5.2) * RENDER_SCALE;
    const x0 = tailPxX + px * s + dx * startShift;
    const y0 = tailPxY + py * s + dy * startShift;
    const x1 = tipPxX + px * (s * 0.12);
    const y1 = tipPxY + py * (s * 0.12);
    if (fade > 0.42) {
      compositor.drawLine(x0, y0, x1, y1, col);
    } else {
      compositor.drawLineAlpha(x0, y0, x1, y1, col, fade * 1.45);
    }
  }

  if (fade > 0.35) {
    const edgeS = halfSpreadPx + 1;
    const edgeShift = 6 * RENDER_SCALE;
    compositor.drawLineAlpha(
      tailPxX + px * edgeS + dx * edgeShift,
      tailPxY + py * edgeS + dy * edgeShift,
      tipPxX + px,
      tipPxY + py,
      inkCol,
      fade * 0.72,
    );
    compositor.drawLineAlpha(
      tailPxX - px * edgeS + dx * edgeShift,
      tailPxY - py * edgeS + dy * edgeShift,
      tipPxX - px,
      tipPxY - py,
      inkCol,
      fade * 0.72,
    );
  }

  const chevBack = (input.isImpale ? 9.5 : 6.5) * RENDER_SCALE;
  const chevHalf = (input.isImpale ? 6.4 : 4.2) * RENDER_SCALE;
  const tipBaseX = tipPxX - dx * 2.5;
  const tipBaseY = tipPxY - dy * 2.5;
  compositor.drawLineAlpha(
    tipBaseX,
    tipBaseY,
    tipBaseX - dx * chevBack + px * chevHalf,
    tipBaseY - dy * chevBack + py * chevHalf,
    tipCol,
    fade,
  );
  compositor.drawLineAlpha(
    tipBaseX,
    tipBaseY,
    tipBaseX - dx * chevBack - px * chevHalf,
    tipBaseY - dy * chevBack - py * chevHalf,
    tipCol,
    fade,
  );

  drawOrientedSonicRing(
    compositor,
    geom.rings[0],
    oxPx,
    oyPx,
    dx,
    dy,
    px,
    py,
    heresyOn ? midCol : coreCol,
    heresyOn ? tipCol : input.isImpale ? midCol : rimCol,
    heresyOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : inkCol,
    input.isImpale,
  );
  drawOrientedSonicRing(
    compositor,
    geom.rings[1],
    oxPx,
    oyPx,
    dx,
    dy,
    px,
    py,
    heresyOn ? rimCol : input.isImpale ? rimCol : coreCol,
    midCol,
    heresyOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : inkCol,
    false,
  );

  if (heresyOn) {
    drawObsidianRimGlowSegment(
      compositor, tailPxX, tailPxY, tipPxX, tipPxY,
      Math.max(1.5, halfSpreadPx * 0.45), halfSpreadPx + toSize(3.5),
      heresyTier, (input.isImpale ? 0.56 : 0.44) * fade,
    );
    drawObsidianHotTipGlow(compositor, tipPxX, tipPxY, 0.72 * fade, 2);
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: geom.tailX,
      originY: geom.tailY,
      targetX: geom.tipX,
      targetY: geom.tipY,
      tier: heresyTier,
      seed: 0x59ea + snapPx(input.originX),
      simTimeMs: p * 140,
      lifeProgress: 0.08 + p * 0.92,
      alpha: fade,
      offsetX: input.offsetX,
      offsetY: input.offsetY,
    });
    return;
  }

  const glowHex = input.isImpale ? '#29b6f6' : input.isCrit ? '#48d6ff' : '#c6d4e1';
  compositor.drawQuantizedGlow(
    toPx(input.originX) + oxPx,
    toPx(input.originY) + oyPx,
    toSize(input.isImpale ? 16 : 10),
    glowHex,
    (input.isImpale ? 0.56 : 0.42) * fade,
    input.isImpale ? 3 : 2,
  );
}
