import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type LightDirtyBounds, type LightDirtyRect, type MutableLightDirtyRect,
  clearCinemaBarLightRows, clearDirtyLightSpan, countDirtyLitPixels, createLightDirtyBounds,
  expandLightDirtyBox, expandLightDirtyPoint, getClampedLightDirtyRect,
  intersectLightDirtyWithViewport, resetLightDirtyBounds,
} from './light_dirty_rect.ts';
import { type PixelFontVariant, measurePixelTextWidth, rasterizePixelText } from './pixel_font.ts';
import {
  INTERNAL_HEIGHT,
  INTERNAL_WIDTH,
  PORTRAIT_INTERNAL_HEIGHT,
  PORTRAIT_INTERNAL_WIDTH,
  computeCinemaBarHeightPx,
  logicalWidthToInternalWidth,
  snapPx,
  toPx,
} from './pixel_grid.ts';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PORTRAIT_INTERNAL_CROP_Y,
  type ViewportCropOverride,
  type ViewportLayout,
  type ViewportProjection,
  type ViewportScaleMode,
  clampAdaptiveLogicalWidth,
  computeViewportLayout,
  computeViewportProjection,
} from './viewport_layout.ts';

export * from './pixel_grid.ts';
export type { LightDirtyRect } from './light_dirty_rect.ts';
export {
  ADAPTIVE_MAX_LOGICAL_WIDTH,
  ADAPTIVE_MIN_LOGICAL_WIDTH,
  DESKTOP_COVER_FOCUS_Y,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PORTRAIT_CROP_HEIGHT,
  PORTRAIT_CROP_WIDTH,
  PORTRAIT_DEFAULT_CROP_Y,
  PORTRAIT_INTERNAL_CROP_Y,
  type ViewportCropOverride,
  type ViewportLayout,
  type ViewportProjection,
  type ViewportScaleMode,
  clampAdaptiveLogicalWidth,
  computeAdaptiveLogicalWidth,
  computeViewportLayout,
  computeViewportProjection,
} from './viewport_layout.ts';

export const FLOOR_Y = ARENA_FLOOR_Y;
export const MAX_LIGHT_BUFFER_ALPHA = 0.72;
export const MAX_LIGHT_CHANNEL_VALUE = 236;
export const INK_CONTOUR_HEX = '#08070d';
export const OBSIDIAN_VOID_HEX = '#0b0a10';

export type BufferDebugView = 'composited' | 'color-only' | 'light-only';
export type CompositorBufferPreset = 'desktop' | 'portrait';

export interface PixelTextOptions {
  readonly align?: 'left' | 'center' | 'right' | undefined;
  readonly outlineHex?: string | undefined;
  readonly dropShadowHex?: string | undefined;
  readonly topHighlightHex?: string | undefined;
  readonly variant?: PixelFontVariant | undefined;
  readonly scale?: number | undefined;
  readonly alpha?: number | undefined;
}

export interface CompositorOptions {
  readonly lightAlpha?: number | undefined;
  readonly preset?: CompositorBufferPreset | undefined;
  readonly createCanvas?: ((width: number, height: number) => HTMLCanvasElement) | null | undefined;
}

const BAYER_4X4: readonly number[] = [
  0.03125, 0.53125, 0.15625, 0.65625,
  0.78125, 0.28125, 0.90625, 0.40625,
  0.21875, 0.71875, 0.09375, 0.59375,
  0.96875, 0.46875, 0.84375, 0.34375,
];

const HEX_ABGR_CACHE = new Map<string, number>();
const TEXT_SCRATCH_W = 256;
const TEXT_SCRATCH_H = 48;
const textScratchPixels = new Uint32Array(TEXT_SCRATCH_W * TEXT_SCRATCH_H);
const textScratchTouched = new Int32Array(TEXT_SCRATCH_W * TEXT_SCRATCH_H);

export function clampLightAlpha(alpha: number): number {
  if (!Number.isFinite(alpha) || alpha <= 0) return 0;
  return alpha > MAX_LIGHT_BUFFER_ALPHA ? MAX_LIGHT_BUFFER_ALPHA : alpha;
}

export function packAbgr(r: number, g: number, b: number, a = 255): number {
  return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

export function unpackRgba(abgr: number): readonly [number, number, number, number] {
  return [abgr & 255, (abgr >>> 8) & 255, (abgr >>> 16) & 255, (abgr >>> 24) & 255];
}

export function hexToAbgr(hex: string): number {
  const cached = HEX_ABGR_CACHE.get(hex);
  if (cached !== undefined) return cached;

  let clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 3) {
    const c0 = clean[0] ?? '0';
    const c1 = clean[1] ?? '0';
    const c2 = clean[2] ?? '0';
    clean = c0 + c0 + c1 + c1 + c2 + c2;
  }
  const num = Number.parseInt(clean.slice(0, 6), 16);
  const safe = Number.isFinite(num) ? num : 0;
  const packed = packAbgr((safe >> 16) & 255, (safe >> 8) & 255, safe & 255, 255);
  if (HEX_ABGR_CACHE.size > 2048) HEX_ABGR_CACHE.clear();
  HEX_ABGR_CACHE.set(hex, packed);
  return packed;
}

export function mixAbgr(a: number, b: number, t: number): number {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const inv = 1 - k;
  const r = snapPx((a & 255) * inv + (b & 255) * k);
  const g = snapPx(((a >>> 8) & 255) * inv + ((b >>> 8) & 255) * k);
  const bl = snapPx(((a >>> 16) & 255) * inv + ((b >>> 16) & 255) * k);
  return packAbgr(r, g, bl, 255);
}

function clampInt(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function defaultCanvasFactory(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.imageRendering = 'pixelated';
  return canvas;
}

function syncOffscreenCanvas(canvas: HTMLCanvasElement | null, w: number, h: number): CanvasRenderingContext2D | null {
  if (!canvas) return null;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.style.imageRendering = 'pixelated';
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) ctx.imageSmoothingEnabled = false;
  return ctx;
}

export class DualBufferCompositor {
  readonly colorBuf: HTMLCanvasElement | null;
  readonly lightBuf: HTMLCanvasElement | null;

  private _width: number;
  private _height: number;
  private _logicalWidth: number = LOGICAL_WIDTH;
  private _bufferOriginX: number;
  private _bufferOriginY: number;
  private _colorPixels!: Uint32Array;
  private _lightPixels!: Uint32Array;
  private colorBytes!: Uint8ClampedArray<ArrayBuffer>;
  private lightBytes!: Uint8ClampedArray<ArrayBuffer>;
  private colorCtx: CanvasRenderingContext2D | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private colorImageData: ImageData | null = null;
  private lightImageData: ImageData | null = null;

  private lightAlpha: number;
  private debugView: BufferDebugView = 'composited';
  private lastLayout: ViewportLayout;
  private resizeCount = 0;
  private readonly lightDirty: LightDirtyBounds;
  private readonly lightPresentRect: MutableLightDirtyRect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(options?: CompositorOptions) {
    const isPortrait = options?.preset === 'portrait';
    this._width = isPortrait ? PORTRAIT_INTERNAL_WIDTH : INTERNAL_WIDTH;
    this._height = isPortrait ? PORTRAIT_INTERNAL_HEIGHT : INTERNAL_HEIGHT;
    this._bufferOriginX = isPortrait ? snapPx((INTERNAL_WIDTH - PORTRAIT_INTERNAL_WIDTH) * 0.5) : 0;
    this._bufferOriginY = isPortrait ? PORTRAIT_INTERNAL_CROP_Y : 0;
    this.lightAlpha = clampLightAlpha(options?.lightAlpha ?? MAX_LIGHT_BUFFER_ALPHA);
    this.lightDirty = createLightDirtyBounds(this._width, this._height);

    const factory = options?.createCanvas === null ? null : (options?.createCanvas ?? defaultCanvasFactory);
    this.colorBuf = factory ? factory(this._width, this._height) : null;
    this.lightBuf = factory ? factory(this._width, this._height) : null;
    this.allocateStorage(this._width, this._height, false);
    this.lastLayout = computeViewportLayout(this._width, this._height, isPortrait ? 'portrait-crop' : 'integer-fit');
  }

  get width(): number { return this._width; }
  get height(): number { return this._height; }
  get logicalWidth(): number { return this._logicalWidth; }
  get logicalHeight(): number { return LOGICAL_HEIGHT; }
  get bufferOriginX(): number { return this._bufferOriginX; }
  get bufferOriginY(): number { return this._bufferOriginY; }
  get colorPixels(): Uint32Array { return this._colorPixels; }
  get lightPixels(): Uint32Array { return this._lightPixels; }
  get lightBufDirty(): boolean { return this.lightDirty.dirty; }
  getLightDirtyRect(): LightDirtyRect | null { return getClampedLightDirtyRect(this.lightDirty, this._width, this._height); }
  get viewOriginOffsetX(): number { return (this._logicalWidth - LOGICAL_WIDTH) * 0.5; }
  get internalViewOriginOffsetX(): number { return toPx(this.viewOriginOffsetX); }
  get visibleMinX(): number { return -this.viewOriginOffsetX; }
  get visibleMaxX(): number { return LOGICAL_WIDTH + this.viewOriginOffsetX; }
  getProjection(): ViewportProjection { return computeViewportProjection(this._logicalWidth); }
  getResizeCount(): number { return this.resizeCount; }

  private allocateStorage(width: number, height: number, countResize: boolean): void {
    this._width = width;
    this._height = height;
    const pixelCount = width * height;
    const colorBuffer = new ArrayBuffer(pixelCount * 4);
    const lightBuffer = new ArrayBuffer(pixelCount * 4);
    this._colorPixels = new Uint32Array(colorBuffer);
    this._lightPixels = new Uint32Array(lightBuffer);
    this.colorBytes = new Uint8ClampedArray(colorBuffer);
    this.lightBytes = new Uint8ClampedArray(lightBuffer);
    this.colorCtx = syncOffscreenCanvas(this.colorBuf, width, height);
    this.lightCtx = syncOffscreenCanvas(this.lightBuf, width, height);
    this.colorImageData = typeof ImageData !== 'undefined' ? new ImageData(this.colorBytes, width, height) : null;
    this.lightImageData = typeof ImageData !== 'undefined' ? new ImageData(this.lightBytes, width, height) : null;
    resetLightDirtyBounds(this.lightDirty, width, height);
    if (countResize) this.resizeCount += 1;
  }

  private resizeInternalBuffer(w: number, h: number, logicalW: number, ox: number, oy: number): boolean {
    this._logicalWidth = clampAdaptiveLogicalWidth(logicalW);
    this._bufferOriginX = snapPx(ox);
    this._bufferOriginY = snapPx(oy);
    if (w === this._width && h === this._height) return false;
    this.allocateStorage(w, h, true);
    return true;
  }

  resizeLogicalWidth(nextLogicalWidth: number): boolean {
    const clampedLogical = clampAdaptiveLogicalWidth(nextLogicalWidth);
    return this.resizeInternalBuffer(logicalWidthToInternalWidth(clampedLogical), INTERNAL_HEIGHT, clampedLogical, 0, 0);
  }

  syncViewport(
    containerWidth: number,
    containerHeight: number,
    mode: ViewportScaleMode,
    cameraCenterX: number = LOGICAL_WIDTH * 0.5,
    cropOverride?: ViewportCropOverride,
  ): ViewportLayout {
    const layout = computeViewportLayout(containerWidth, containerHeight, mode, cameraCenterX, cropOverride);
    this.resizeInternalBuffer(layout.sourceWidth, layout.sourceHeight, layout.logicalWidth, layout.sourceX, layout.sourceY);
    this.lastLayout = layout;
    return layout;
  }

  getLightAlpha(): number { return this.lightAlpha; }
  setLightAlpha(alpha: number): void { this.lightAlpha = clampLightAlpha(alpha); }
  getDebugView(): BufferDebugView { return this.debugView; }
  setDebugView(view: BufferDebugView): void { this.debugView = view; }
  getLastLayout(): ViewportLayout { return this.lastLayout; }

  clear(bgHex: string | null = OBSIDIAN_VOID_HEX): void {
    this._colorPixels.fill(bgHex === null ? 0 : hexToAbgr(bgHex));
    clearDirtyLightSpan(this._lightPixels, this._width, this._height, this.lightDirty);
  }

  private blendLocalPixel(lx: number, ly: number, abgr: number, alpha: number): void {
    if (lx < 0 || ly < 0 || lx >= this._width || ly >= this._height) return;
    const idx = ly * this._width + lx;
    if (alpha >= 0.996) {
      this._colorPixels[idx] = abgr;
      return;
    }
    const dst = this._colorPixels[idx] ?? 0;
    const inv = 1 - alpha;
    const r = snapPx((abgr & 255) * alpha + (dst & 255) * inv);
    const g = snapPx(((abgr >>> 8) & 255) * alpha + ((dst >>> 8) & 255) * inv);
    const b = snapPx(((abgr >>> 16) & 255) * alpha + ((dst >>> 16) & 255) * inv);
    this._colorPixels[idx] = packAbgr(r, g, b, 255);
  }

  putPixel(x: number, y: number, abgr: number): void {
    if (abgr === 0) return;
    const lx = snapPx(x) - this._bufferOriginX;
    const ly = snapPx(y) - this._bufferOriginY;
    if (lx < 0 || ly < 0 || lx >= this._width || ly >= this._height) return;
    this._colorPixels[ly * this._width + lx] = abgr;
  }

  ditherPixel(x: number, y: number, abgr: number, alpha: number): void {
    if (abgr === 0 || alpha <= 0) return;
    const gx = snapPx(x);
    const gy = snapPx(y);
    const lx = gx - this._bufferOriginX;
    const ly = gy - this._bufferOriginY;
    if (lx < 0 || ly < 0 || lx >= this._width || ly >= this._height) return;
    if (alpha < 1 && alpha <= (BAYER_4X4[((gy & 3) << 2) | (gx & 3)] ?? 0.5)) return;
    this._colorPixels[ly * this._width + lx] = abgr;
  }

  blendPixel(x: number, y: number, abgr: number, alpha: number): void {
    if (abgr === 0 || alpha <= 0.004) return;
    this.blendLocalPixel(snapPx(x) - this._bufferOriginX, snapPx(y) - this._bufferOriginY, abgr, alpha);
  }

  fillRect(x: number, y: number, width: number, height: number, abgr: number): void {
    if (abgr === 0) return;
    const x0 = clampInt(snapPx(x) - this._bufferOriginX, 0, this._width);
    const y0 = clampInt(snapPx(y) - this._bufferOriginY, 0, this._height);
    const x1 = clampInt(snapPx(x + width) - this._bufferOriginX, 0, this._width);
    const y1 = clampInt(snapPx(y + height) - this._bufferOriginY, 0, this._height);
    for (let py = y0; py < y1; py += 1) {
      const rowOffset = py * this._width;
      for (let px = x0; px < x1; px += 1) this._colorPixels[rowOffset + px] = abgr;
    }
  }

  fillRectAlpha(x: number, y: number, width: number, height: number, abgr: number, alpha: number): void {
    if (abgr === 0 || alpha <= 0.004) return;
    if (alpha >= 0.996) { this.fillRect(x, y, width, height, abgr); return; }
    const x0 = clampInt(snapPx(x) - this._bufferOriginX, 0, this._width);
    const y0 = clampInt(snapPx(y) - this._bufferOriginY, 0, this._height);
    const x1 = clampInt(snapPx(x + width) - this._bufferOriginX, 0, this._width);
    const y1 = clampInt(snapPx(y + height) - this._bufferOriginY, 0, this._height);
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) this.blendLocalPixel(px, py, abgr, alpha);
    }
  }

  strokeRect(x: number, y: number, width: number, height: number, abgr: number): void {
    const x0 = snapPx(x);
    const y0 = snapPx(y);
    const x1 = x0 + Math.max(1, snapPx(width)) - 1;
    const y1 = y0 + Math.max(1, snapPx(height)) - 1;
    this.drawLine(x0, y0, x1, y0, abgr);
    this.drawLine(x0, y1, x1, y1, abgr);
    this.drawLine(x0, y0, x0, y1, abgr);
    this.drawLine(x1, y0, x1, y1, abgr);
  }

  private traceLine(x0: number, y0: number, x1: number, y1: number, abgr: number, alpha: number): void {
    let sx = snapPx(x0) - this._bufferOriginX;
    let sy = snapPx(y0) - this._bufferOriginY;
    const ex = snapPx(x1) - this._bufferOriginX;
    const ey = snapPx(y1) - this._bufferOriginY;
    const dx = Math.abs(ex - sx);
    const dy = -Math.abs(ey - sy);
    const stepX = sx < ex ? 1 : -1;
    const stepY = sy < ey ? 1 : -1;
    let err = dx + dy;
    const opaque = alpha >= 0.996;
    for (;;) {
      if (sx >= 0 && sy >= 0 && sx < this._width && sy < this._height) {
        if (opaque) this._colorPixels[sy * this._width + sx] = abgr;
        else this.blendLocalPixel(sx, sy, abgr, alpha);
      }
      if (sx === ex && sy === ey) break;
      const e2 = err * 2;
      if (e2 >= dy) { err += dy; sx += stepX; }
      if (e2 <= dx) { err += dx; sy += stepY; }
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, abgr: number): void {
    if (abgr !== 0) this.traceLine(x0, y0, x1, y1, abgr, 1);
  }

  drawLineAlpha(x0: number, y0: number, x1: number, y1: number, abgr: number, alpha: number): void {
    if (abgr !== 0 && alpha > 0.004) this.traceLine(x0, y0, x1, y1, abgr, alpha);
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, abgr: number, ditherAlpha = 1): void {
    if (abgr === 0 || rx <= 0 || ry <= 0 || ditherAlpha <= 0) return;
    const scx = snapPx(cx);
    const scy = snapPx(cy);
    const irx = Math.max(1, snapPx(rx));
    const iry = Math.max(1, snapPx(ry));
    const invRx2 = 1 / (irx * irx);
    const invRy2 = 1 / (iry * iry);
    const minY = this._bufferOriginY;
    const maxY = minY + this._height;
    for (let dy = -iry; dy <= iry; dy += 1) {
      const py = scy + dy;
      if (py < minY || py >= maxY) continue;
      for (let dx = -irx; dx <= irx; dx += 1) {
        if (dx * dx * invRx2 + dy * dy * invRy2 <= 1) this.ditherPixel(scx + dx, py, abgr, ditherAlpha);
      }
    }
  }

  private writeLocalLightPixel(lx: number, ly: number, r: number, g: number, b: number, weight: number): void {
    const idx = ly * this._width + lx;
    const dst = this._lightPixels[idx] ?? 0;
    const nr = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx((dst & 255) + r * weight));
    const ng = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((dst >>> 8) & 255) + g * weight));
    const nb = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((dst >>> 16) & 255) + b * weight));
    this._lightPixels[idx] = packAbgr(nr, ng, nb, 255);
  }

  addLightPixel(x: number, y: number, r: number, g: number, b: number, weight = 1): void {
    if (weight <= 0.004) return;
    const lx = snapPx(x) - this._bufferOriginX;
    const ly = snapPx(y) - this._bufferOriginY;
    if (lx < 0 || ly < 0 || lx >= this._width || ly >= this._height) return;
    this.writeLocalLightPixel(lx, ly, r, g, b, weight);
    expandLightDirtyPoint(this.lightDirty, lx, ly);
  }

  // Quantized 2-band or 3-band discrete pixel glow rings prevent airbrushed gradients and white-out
  drawQuantizedGlow(x: number, y: number, radiusPx: number, colorHex: string, intensity = 0.65, bandCount: 2 | 3 = 3): void {
    const safeIntensity = intensity <= 0 ? 0 : intensity > 1 ? 1 : intensity;
    const rPx = snapPx(radiusPx);
    if (rPx < 1 || safeIntensity <= 0.004) return;
    const lcx = snapPx(x) - this._bufferOriginX;
    const lcy = snapPx(y) - this._bufferOriginY;
    const abgr = hexToAbgr(colorHex);
    const cr = abgr & 255;
    const cg = (abgr >>> 8) & 255;
    const cb = (abgr >>> 16) & 255;
    const rSq = rPx * rPx;
    const innerEdgeSq = bandCount === 3 ? rSq * 0.14 : rSq * 0.23;
    const midEdgeSq = rSq * 0.47;
    const x0 = clampInt(lcx - rPx, 0, this._width - 1);
    const x1 = clampInt(lcx + rPx, 0, this._width - 1);
    const y0 = clampInt(lcy - rPx, 0, this._height - 1);
    const y1 = clampInt(lcy + rPx, 0, this._height - 1);
    if (lcx + rPx < 0 || lcx - rPx >= this._width || lcy + rPx < 0 || lcy - rPx >= this._height) return;

    let bMinX = this._width;
    let bMinY = this._height;
    let bMaxX = -1;
    let bMaxY = -1;
    for (let ly = y0; ly <= y1; ly += 1) {
      const dy = ly - lcy;
      const dy2 = dy * dy;
      for (let lx = x0; lx <= x1; lx += 1) {
        const dx = lx - lcx;
        const dSq = dx * dx + dy2;
        if (dSq > rSq) continue;
        const bandWeight = bandCount === 3
          ? (dSq <= innerEdgeSq ? 0.76 : dSq <= midEdgeSq ? 0.42 : 0.18)
          : (dSq <= innerEdgeSq ? 0.7 : 0.25);
        this.writeLocalLightPixel(lx, ly, cr, cg, cb, bandWeight * safeIntensity);
        if (lx < bMinX) bMinX = lx;
        if (lx > bMaxX) bMaxX = lx;
        if (ly < bMinY) bMinY = ly;
        if (ly > bMaxY) bMaxY = ly;
      }
    }
    if (bMaxX >= bMinX) expandLightDirtyBox(this.lightDirty, bMinX, bMinY, bMaxX, bMaxY);
  }

  drawCinemaBars(progress = 1, barHex: string = INK_CONTOUR_HEX): number {
    const barH = computeCinemaBarHeightPx(this._height, progress);
    if (barH <= 0) return 0;
    const abgr = hexToAbgr(barHex);
    const topEnd = Math.min(this._height, barH);
    const botStart = Math.max(0, this._height - barH);
    for (let py = 0; py < this._height; py += 1) {
      if (py >= topEnd && py < botStart) continue;
      const row = py * this._width;
      this._colorPixels.fill(abgr, row, row + this._width);
    }
    clearCinemaBarLightRows(this._lightPixels, this._width, this._height, topEnd, botStart, this.lightDirty);
    return barH;
  }

  drawPixelText(text: string, x: number, y: number, colorHex: string, options?: PixelTextOptions): void {
    const upper = text.toUpperCase();
    if (upper.length === 0) return;
    const rawAlpha = options?.alpha ?? 1;
    const alpha = !Number.isFinite(rawAlpha) ? 1 : rawAlpha <= 0 ? 0 : rawAlpha >= 1 ? 1 : rawAlpha;
    if (alpha <= 0.004) return;
    const variant: PixelFontVariant = options?.variant ?? 'mini_3x5';
    const scale = Math.max(1, snapPx(options?.scale ?? 1));
    const totalWidth = measurePixelTextWidth(upper, variant, scale);
    const align = options?.align ?? 'left';
    const startX = snapPx(align === 'center' ? x - totalWidth * 0.5 : align === 'right' ? x - totalWidth : x);
    const startY = snapPx(y);
    const fg = hexToAbgr(colorHex);
    const outline = options?.outlineHex !== undefined ? hexToAbgr(options.outlineHex) : 0;
    const shadow = options?.dropShadowHex !== undefined ? hexToAbgr(options.dropShadowHex) : 0;
    const topHi = options?.topHighlightHex !== undefined ? hexToAbgr(options.topHighlightHex) : 0;

    if (alpha >= 0.996) {
      if (shadow !== 0) rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh) => this.fillRect(bx, by + 2, bw + 1, bh + 1, shadow));
      if (outline !== 0) rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh) => this.fillRect(bx - 1, by - 1, bw + 2, bh + 2, outline));
      rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh, rowIdx) => this.fillRect(bx, by, bw, bh, topHi !== 0 && rowIdx <= 1 ? topHi : fg));
      return;
    }

    const ox = startX - 2;
    const oy = startY - 2;
    let touched = 0;
    const stampScratch = (bx: number, by: number, bw: number, bh: number, col: number): void => {
      if (col === 0) return;
      const lx0 = clampInt(snapPx(bx) - ox, 0, TEXT_SCRATCH_W);
      const ly0 = clampInt(snapPx(by) - oy, 0, TEXT_SCRATCH_H);
      const lx1 = clampInt(snapPx(bx + bw) - ox, 0, TEXT_SCRATCH_W);
      const ly1 = clampInt(snapPx(by + bh) - oy, 0, TEXT_SCRATCH_H);
      for (let py = ly0; py < ly1; py += 1) {
        const row = py * TEXT_SCRATCH_W;
        for (let px = lx0; px < lx1; px += 1) {
          const idx = row + px;
          if ((textScratchPixels[idx] ?? 0) === 0) { textScratchTouched[touched] = idx; touched += 1; }
          textScratchPixels[idx] = col;
        }
      }
    };
    if (shadow !== 0) rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh) => stampScratch(bx, by + 2, bw + 1, bh + 1, shadow));
    if (outline !== 0) rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh) => stampScratch(bx - 1, by - 1, bw + 2, bh + 2, outline));
    rasterizePixelText(upper, startX, startY, variant, scale, (bx, by, bw, bh, rowIdx) => stampScratch(bx, by, bw, bh, topHi !== 0 && rowIdx <= 1 ? topHi : fg));

    for (let i = 0; i < touched; i += 1) {
      const idx = textScratchTouched[i] ?? 0;
      const col = textScratchPixels[idx] ?? 0;
      textScratchPixels[idx] = 0;
      if (col !== 0) this.blendPixel(ox + (idx % TEXT_SCRATCH_W), oy + Math.floor(idx / TEXT_SCRATCH_W), col, alpha);
    }
  }

  countLitPixels(): number { return countDirtyLitPixels(this._lightPixels, this._width, this._height, this.lightDirty); }

  sampleCompositedRgba(x: number, y: number): readonly [number, number, number, number] {
    const lx = snapPx(x) - this._bufferOriginX;
    const ly = snapPx(y) - this._bufferOriginY;
    if (lx < 0 || ly < 0 || lx >= this._width || ly >= this._height) return [0, 0, 0, 0];
    const idx = ly * this._width + lx;
    const c = this.debugView === 'light-only' ? hexToAbgr(OBSIDIAN_VOID_HEX) : (this._colorPixels[idx] ?? 0);
    const l = this.debugView === 'color-only' ? 0 : (this._lightPixels[idx] ?? 0);
    const k = clampLightAlpha(this.lightAlpha);
    return [
      Math.min(255, snapPx((c & 255) + (l & 255) * k)),
      Math.min(255, snapPx(((c >>> 8) & 255) + ((l >>> 8) & 255) * k)),
      Math.min(255, snapPx(((c >>> 16) & 255) + ((l >>> 16) & 255) * k)),
      (c >>> 24) & 255,
    ];
  }

  flushOffscreenBuffers(): void {
    if (this.colorCtx && this.colorImageData) {
      this.colorCtx.imageSmoothingEnabled = false;
      this.colorCtx.putImageData(this.colorImageData, 0, 0);
    }
    if (
      this.lightCtx && this.lightImageData &&
      intersectLightDirtyWithViewport(this.lightDirty, this._width, this._height, 0, 0, this._width, this._height, this.lightPresentRect)
    ) {
      const r = this.lightPresentRect;
      this.lightCtx.imageSmoothingEnabled = false;
      this.lightCtx.putImageData(this.lightImageData, 0, 0, r.x, r.y, r.width, r.height);
    }
  }

  present(
    targetCanvas: HTMLCanvasElement,
    containerWidth: number,
    containerHeight: number,
    mode: ViewportScaleMode,
    cameraCenterX: number = LOGICAL_WIDTH * 0.5,
    cropOverride?: ViewportCropOverride,
  ): ViewportLayout {
    const layout = computeViewportLayout(containerWidth, containerHeight, mode, cameraCenterX, cropOverride);
    const fitsExisting =
      layout.sourceX >= this._bufferOriginX &&
      layout.sourceY >= this._bufferOriginY &&
      layout.sourceX + layout.sourceWidth <= this._bufferOriginX + this._width &&
      layout.sourceY + layout.sourceHeight <= this._bufferOriginY + this._height;
    if (!fitsExisting) {
      this.resizeInternalBuffer(layout.sourceWidth, layout.sourceHeight, layout.logicalWidth, layout.sourceX, layout.sourceY);
    }
    this.flushOffscreenBuffers();
    this.lastLayout = layout;

    const srcX = layout.sourceX - this._bufferOriginX;
    const srcY = layout.sourceY - this._bufferOriginY;
    if (targetCanvas.width !== layout.sourceWidth) targetCanvas.width = layout.sourceWidth;
    if (targetCanvas.height !== layout.sourceHeight) targetCanvas.height = layout.sourceHeight;
    targetCanvas.style.imageRendering = 'pixelated';
    targetCanvas.style.width = `${layout.displayWidthPx}px`;
    targetCanvas.style.height = `${layout.displayHeightPx}px`;
    targetCanvas.style.left = `${layout.offsetLeftPx}px`;
    targetCanvas.style.top = `${layout.offsetTopPx}px`;

    const ctx = targetCanvas.getContext('2d', { alpha: false });
    if (!ctx) return layout;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (this.debugView === 'light-only' || !this.colorBuf) {
      ctx.fillStyle = OBSIDIAN_VOID_HEX;
      ctx.fillRect(0, 0, layout.sourceWidth, layout.sourceHeight);
    } else {
      ctx.drawImage(this.colorBuf, srcX, srcY, layout.sourceWidth, layout.sourceHeight, 0, 0, layout.sourceWidth, layout.sourceHeight);
    }

    const clampedAlpha = clampLightAlpha(this.lightAlpha);
    if (
      this.lightDirty.dirty &&
      this.debugView !== 'color-only' &&
      this.lightBuf &&
      clampedAlpha > 0 &&
      intersectLightDirtyWithViewport(
        this.lightDirty, this._width, this._height,
        srcX, srcY, layout.sourceWidth, layout.sourceHeight,
        this.lightPresentRect,
      )
    ) {
      const r = this.lightPresentRect;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clampedAlpha;
      ctx.drawImage(this.lightBuf, r.x, r.y, r.width, r.height, r.x - srcX, r.y - srcY, r.width, r.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    return layout;
  }
}
