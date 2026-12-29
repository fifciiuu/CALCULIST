export interface LightDirtyRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface MutableLightDirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LightDirtyBounds {
  dirty: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function createLightDirtyBounds(width: number, height: number): LightDirtyBounds {
  return { dirty: false, minX: width, minY: height, maxX: -1, maxY: -1 };
}

export function resetLightDirtyBounds(bounds: LightDirtyBounds, width: number, height: number): void {
  bounds.dirty = false;
  bounds.minX = width;
  bounds.minY = height;
  bounds.maxX = -1;
  bounds.maxY = -1;
}

export function expandLightDirtyPoint(bounds: LightDirtyBounds, lx: number, ly: number): void {
  if (!bounds.dirty) {
    bounds.dirty = true;
    bounds.minX = lx;
    bounds.maxX = lx;
    bounds.minY = ly;
    bounds.maxY = ly;
    return;
  }
  if (lx < bounds.minX) bounds.minX = lx;
  if (lx > bounds.maxX) bounds.maxX = lx;
  if (ly < bounds.minY) bounds.minY = ly;
  if (ly > bounds.maxY) bounds.maxY = ly;
}

export function expandLightDirtyBox(
  bounds: LightDirtyBounds,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  if (x1 < x0 || y1 < y0) return;
  if (!bounds.dirty) {
    bounds.dirty = true;
    bounds.minX = x0;
    bounds.maxX = x1;
    bounds.minY = y0;
    bounds.maxY = y1;
    return;
  }
  if (x0 < bounds.minX) bounds.minX = x0;
  if (x1 > bounds.maxX) bounds.maxX = x1;
  if (y0 < bounds.minY) bounds.minY = y0;
  if (y1 > bounds.maxY) bounds.maxY = y1;
}

export function clearDirtyLightSpan(
  lightPixels: Uint32Array,
  width: number,
  height: number,
  bounds: LightDirtyBounds,
): boolean {
  if (!bounds.dirty) return false;
  const x0 = bounds.minX < 0 ? 0 : bounds.minX;
  const y0 = bounds.minY < 0 ? 0 : bounds.minY;
  const x1 = bounds.maxX >= width ? width - 1 : bounds.maxX;
  const y1 = bounds.maxY >= height ? height - 1 : bounds.maxY;
  for (let py = y0; py <= y1; py += 1) {
    const row = py * width;
    lightPixels.fill(0, row + x0, row + x1 + 1);
  }
  resetLightDirtyBounds(bounds, width, height);
  return true;
}

export function intersectLightDirtyWithViewport(
  bounds: LightDirtyBounds,
  width: number,
  height: number,
  srcX: number,
  srcY: number,
  srcW: number,
  srcH: number,
  out: MutableLightDirtyRect,
): boolean {
  if (!bounds.dirty) return false;
  const bx0 = bounds.minX < 0 ? 0 : bounds.minX;
  const by0 = bounds.minY < 0 ? 0 : bounds.minY;
  const bx1 = (bounds.maxX >= width ? width - 1 : bounds.maxX) + 1;
  const by1 = (bounds.maxY >= height ? height - 1 : bounds.maxY) + 1;
  const ix0 = bx0 > srcX ? bx0 : srcX;
  const iy0 = by0 > srcY ? by0 : srcY;
  const ix1 = bx1 < srcX + srcW ? bx1 : srcX + srcW;
  const iy1 = by1 < srcY + srcH ? by1 : srcY + srcH;
  if (ix1 <= ix0 || iy1 <= iy0) return false;
  out.x = ix0;
  out.y = iy0;
  out.width = ix1 - ix0;
  out.height = iy1 - iy0;
  return true;
}

export function getClampedLightDirtyRect(
  bounds: LightDirtyBounds,
  width: number,
  height: number,
): LightDirtyRect | null {
  const rect: MutableLightDirtyRect = { x: 0, y: 0, width: 0, height: 0 };
  return intersectLightDirtyWithViewport(bounds, width, height, 0, 0, width, height, rect)
    ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    : null;
}

export function countDirtyLitPixels(
  lightPixels: Uint32Array,
  width: number,
  height: number,
  bounds: LightDirtyBounds,
): number {
  if (!bounds.dirty) return 0;
  let count = 0;
  const x0 = bounds.minX < 0 ? 0 : bounds.minX;
  const y0 = bounds.minY < 0 ? 0 : bounds.minY;
  const x1 = bounds.maxX >= width ? width - 1 : bounds.maxX;
  const y1 = bounds.maxY >= height ? height - 1 : bounds.maxY;
  for (let py = y0; py <= y1; py += 1) {
    const row = py * width;
    for (let px = x0; px <= x1; px += 1) {
      if (((lightPixels[row + px] ?? 0) & 0xffffff) !== 0) count += 1;
    }
  }
  return count;
}

export function clearCinemaBarLightRows(
  lightPixels: Uint32Array,
  width: number,
  height: number,
  topEnd: number,
  botStart: number,
  bounds: LightDirtyBounds,
): void {
  if (!bounds.dirty) return;
  const x0 = bounds.minX < 0 ? 0 : bounds.minX;
  const x1 = bounds.maxX >= width ? width - 1 : bounds.maxX;
  const y0 = bounds.minY < 0 ? 0 : bounds.minY;
  const y1 = bounds.maxY >= height ? height - 1 : bounds.maxY;
  for (let py = y0; py <= y1; py += 1) {
    if (py >= topEnd && py < botStart) continue;
    const row = py * width;
    lightPixels.fill(0, row + x0, row + x1 + 1);
  }
  if (bounds.minY < topEnd) bounds.minY = topEnd;
  if (bounds.maxY >= botStart) bounds.maxY = botStart - 1;
  if (bounds.minY > bounds.maxY) resetLightDirtyBounds(bounds, width, height);
}
