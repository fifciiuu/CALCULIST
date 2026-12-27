import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from './compositor.ts';
import type { FacingDirection } from './skeleton_types.ts';

export interface SpearThrustFxInput {
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly axisAngleRad: number;
  readonly progress: number;
  readonly isImpale: boolean;
  readonly isCrit: boolean;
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
  const steps = Math.max(28, snapPx(ring.radiusPerpAxis * 5));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const u = ca * ring.radiusAlongAxis;
    const v = sa * ring.radiusPerpAxis;
    const wx = ring.centerX + dx * u + px * v;
    const wy = ring.centerY + dy * u + py * v;
    const col = i % 3 === 0 ? primaryCol : accentCol;
    compositor.ditherPixel(wx - dx * 1.0, wy - dy * 1.0, inkCol, ring.alpha * 0.65);
    compositor.ditherPixel(wx, wy, col, ring.alpha);
    if (thick || Math.abs(sa) > 0.35) {
      compositor.ditherPixel(wx + dx * 0.9, wy + dy * 0.9, primaryCol, ring.alpha * 0.85);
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

  const geom = resolveSpearThrustFxGeometry(input);
  const dx = Math.cos(input.axisAngleRad) * input.facing;
  const dy = Math.sin(input.axisAngleRad);
  const px = -dy;
  const py = dx;

  const coreCol = hexToAbgr('#ffffff');
  const midCol = hexToAbgr(input.isImpale ? '#48d6ff' : input.isCrit ? '#dce8f8' : '#c6d4e1');
  const rimCol = hexToAbgr(input.isImpale ? '#f2c14e' : input.isCrit ? '#29b6f6' : '#5e6b85');
  const inkCol = hexToAbgr(INK_CONTOUR_HEX);

  for (let s = -geom.coneHalfSpreadPx; s <= geom.coneHalfSpreadPx; s += 0.6) {
    const ratio = Math.abs(s) / Math.max(0.5, geom.coneHalfSpreadPx);
    const col = ratio < 0.24 ? coreCol : ratio < 0.68 ? midCol : rimCol;
    const startShift = ratio * (input.isImpale ? 7.5 : 5.2);
    const x0 = geom.tailX + px * s + dx * startShift;
    const y0 = geom.tailY + py * s + dy * startShift;
    const x1 = geom.tipX + px * (s * 0.12);
    const y1 = geom.tipY + py * (s * 0.12);
    if (fade > 0.42) {
      compositor.drawLine(x0, y0, x1, y1, col);
    } else {
      compositor.drawLineAlpha(x0, y0, x1, y1, col, fade * 1.45);
    }
  }

  if (fade > 0.35) {
    const edgeS = geom.coneHalfSpreadPx + 0.8;
    compositor.drawLineAlpha(
      geom.tailX + px * edgeS + dx * 6,
      geom.tailY + py * edgeS + dy * 6,
      geom.tipX + px * 0.8,
      geom.tipY + py * 0.8,
      inkCol,
      fade * 0.72,
    );
    compositor.drawLineAlpha(
      geom.tailX - px * edgeS + dx * 6,
      geom.tailY - py * edgeS + dy * 6,
      geom.tipX - px * 0.8,
      geom.tipY - py * 0.8,
      inkCol,
      fade * 0.72,
    );
  }

  const chevBack = input.isImpale ? 9.5 : 6.5;
  const chevHalf = input.isImpale ? 6.4 : 4.2;
  const tipBaseX = geom.tipX - dx * 2;
  const tipBaseY = geom.tipY - dy * 2;
  compositor.drawLineAlpha(
    tipBaseX,
    tipBaseY,
    tipBaseX - dx * chevBack + px * chevHalf,
    tipBaseY - dy * chevBack + py * chevHalf,
    coreCol,
    fade,
  );
  compositor.drawLineAlpha(
    tipBaseX,
    tipBaseY,
    tipBaseX - dx * chevBack - px * chevHalf,
    tipBaseY - dy * chevBack - py * chevHalf,
    coreCol,
    fade,
  );

  drawOrientedSonicRing(
    compositor,
    geom.rings[0],
    dx,
    dy,
    px,
    py,
    coreCol,
    input.isImpale ? midCol : rimCol,
    inkCol,
    input.isImpale,
  );
  drawOrientedSonicRing(
    compositor,
    geom.rings[1],
    dx,
    dy,
    px,
    py,
    input.isImpale ? rimCol : coreCol,
    midCol,
    inkCol,
    false,
  );

  const glowHex = input.isImpale ? '#29b6f6' : input.isCrit ? '#48d6ff' : '#c6d4e1';
  compositor.drawQuantizedGlow(
    input.originX + (input.offsetX ?? 0),
    input.originY + (input.offsetY ?? 0),
    input.isImpale ? 16 : 10,
    glowHex,
    (input.isImpale ? 0.56 : 0.42) * fade,
    input.isImpale ? 3 : 2,
  );
}
