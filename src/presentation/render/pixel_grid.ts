import {
  ARENA_FLOOR_Y,
  LOGICAL_ARENA_HEIGHT,
  LOGICAL_ARENA_WIDTH,
} from '../../data/biomes.ts';

export const RENDER_SCALE = 4 / 3;

export const INTERNAL_WIDTH = 640;
export const INTERNAL_HEIGHT = 360;
export const INTERNAL_FLOOR_Y = 288;

export const PORTRAIT_INTERNAL_WIDTH = 428;
export const PORTRAIT_INTERNAL_HEIGHT = 280;

export const ADAPTIVE_MIN_INTERNAL_WIDTH = INTERNAL_WIDTH;
export const ADAPTIVE_MAX_INTERNAL_WIDTH = 854;

export const CINEMA_BAR_HEIGHT_RATIO = 0.11;
export const CINEMA_BAR_INTERNAL_HEIGHT = 40;

export interface PixelSpan {
  readonly start: number;
  readonly size: number;
}

export function snapPx(v: number): number {
  return Math.floor(v + 0.5);
}

export function toPx(logicalVal: number): number {
  return snapPx(logicalVal * RENDER_SCALE);
}

export function toSize(logicalDim: number, minPx = 1): number {
  return Math.max(minPx, snapPx(logicalDim * RENDER_SCALE));
}

export function toPxSpan(startLogical: number, endLogical: number): PixelSpan {
  const start = toPx(startLogical);
  const end = toPx(endLogical);
  return { start, size: Math.max(0, end - start) };
}

export function logicalWidthToInternalWidth(logicalWidth: number): number {
  if (!Number.isFinite(logicalWidth)) return INTERNAL_WIDTH;
  const evenLogical = Math.max(
    LOGICAL_ARENA_WIDTH,
    Math.min(640, snapPx(logicalWidth * 0.5) * 2),
  );
  const halfExtraPx = toPx((evenLogical - LOGICAL_ARENA_WIDTH) * 0.5);
  const raw = INTERNAL_WIDTH + halfExtraPx * 2;
  return Math.max(
    ADAPTIVE_MIN_INTERNAL_WIDTH,
    Math.min(ADAPTIVE_MAX_INTERNAL_WIDTH, raw),
  );
}

export function logicalCropWidthToInternal(logicalCropWidth: number): number {
  if (!Number.isFinite(logicalCropWidth)) return INTERNAL_WIDTH;
  const snapped = snapPx(logicalCropWidth);
  if (snapped === 320) return PORTRAIT_INTERNAL_WIDTH;
  if (snapped === LOGICAL_ARENA_WIDTH) return INTERNAL_WIDTH;
  const raw = toPx(logicalCropWidth);
  const even = Math.ceil(raw / 2) * 2;
  return Math.max(2, Math.min(INTERNAL_WIDTH, even));
}

export function logicalCropHeightToInternal(logicalCropHeight: number): number {
  if (!Number.isFinite(logicalCropHeight)) return INTERNAL_HEIGHT;
  const snapped = snapPx(logicalCropHeight);
  if (snapped === 210) return PORTRAIT_INTERNAL_HEIGHT;
  if (snapped === LOGICAL_ARENA_HEIGHT) return INTERNAL_HEIGHT;
  return Math.max(1, Math.min(INTERNAL_HEIGHT, toPx(logicalCropHeight)));
}

export function computeCinemaBarHeightPx(
  viewportHeightPx: number = INTERNAL_HEIGHT,
  progress = 1,
): number {
  const p = !Number.isFinite(progress) || progress <= 0 ? 0 : progress >= 1 ? 1 : progress;
  if (p <= 0) return 0;
  const fullHeight =
    viewportHeightPx === INTERNAL_HEIGHT
      ? CINEMA_BAR_INTERNAL_HEIGHT
      : snapPx(viewportHeightPx * CINEMA_BAR_HEIGHT_RATIO);
  return snapPx(fullHeight * p);
}

export function assertLogicalGridInvariants(): boolean {
  return (
    LOGICAL_ARENA_WIDTH === 480 &&
    LOGICAL_ARENA_HEIGHT === 270 &&
    ARENA_FLOOR_Y === 216 &&
    toPx(ARENA_FLOOR_Y) === INTERNAL_FLOOR_Y
  );
}
