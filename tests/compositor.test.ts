import { describe, expect, it } from 'vitest';
import { BIOMES } from '../src/data/biomes.ts';
import { drawParallaxArenaBackdrop } from '../src/presentation/battle/battle_renderer.ts';
import { createNeutralCameraSnapshot } from '../src/presentation/battle/camera.ts';
import {
  ADAPTIVE_MAX_INTERNAL_WIDTH,
  ADAPTIVE_MAX_LOGICAL_WIDTH,
  ADAPTIVE_MIN_INTERNAL_WIDTH,
  ADAPTIVE_MIN_LOGICAL_WIDTH,
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  INTERNAL_HEIGHT,
  INTERNAL_WIDTH,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LIGHT_BUFFER_ALPHA,
  MAX_LIGHT_CHANNEL_VALUE,
  OBSIDIAN_VOID_HEX,
  PORTRAIT_CROP_HEIGHT,
  PORTRAIT_CROP_WIDTH,
  PORTRAIT_DEFAULT_CROP_Y,
  PORTRAIT_INTERNAL_HEIGHT,
  PORTRAIT_INTERNAL_WIDTH,
  clampLightAlpha,
  computeAdaptiveLogicalWidth,
  computeViewportLayout,
  hexToAbgr,
  logicalWidthToInternalWidth,
  snapPx,
  toPx,
  unpackRgba,
} from '../src/presentation/render/compositor.ts';

describe('DualBufferCompositor & snapPx()', () => {
  it('snaps half-way floats symmetrically via Math.floor(v + 0.5)', () => {
    expect(snapPx(0)).toBe(0);
    expect(snapPx(10.49)).toBe(10);
    expect(snapPx(10.5)).toBe(11);
    expect(snapPx(-10.5)).toBe(-10);
    expect(snapPx(-10.51)).toBe(-11);
  });

  it('clamps lightBuf composite alpha strictly to <= 0.72', () => {
    expect(clampLightAlpha(-0.4)).toBe(0);
    expect(clampLightAlpha(Number.NaN)).toBe(0);
    expect(clampLightAlpha(0.45)).toBe(0.45);
    expect(clampLightAlpha(0.72)).toBe(MAX_LIGHT_BUFFER_ALPHA);
    expect(clampLightAlpha(1.0)).toBe(MAX_LIGHT_BUFFER_ALPHA);
    expect(clampLightAlpha(9.9)).toBe(MAX_LIGHT_BUFFER_ALPHA);

    const compositor = new DualBufferCompositor({ lightAlpha: 1.5, createCanvas: null });
    expect(compositor.getLightAlpha()).toBe(MAX_LIGHT_BUFFER_ALPHA);
    compositor.setLightAlpha(0.95);
    expect(compositor.getLightAlpha()).toBe(MAX_LIGHT_BUFFER_ALPHA);
  });

  it('renders quantized 2-band and 3-band pixel glow rings without neon white-out', () => {
    const compositor = new DualBufferCompositor({ createCanvas: null });
    compositor.clear('#0b0a10');

    compositor.drawQuantizedGlow(240, 135, 18, '#ff9b42', 1.0, 3);
    expect(compositor.countLitPixels()).toBeGreaterThan(0);

    const distinctRedValues = new Set<number>();
    for (let dx = 0; dx <= 18; dx += 1) {
      const abgr = compositor.lightPixels[135 * compositor.width + (240 + dx)] ?? 0;
      const [r, g, b] = unpackRgba(abgr);
      if (r > 0) distinctRedValues.add(r);
      expect(r).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
      expect(g).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
      expect(b).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    }
    expect(distinctRedValues.size).toBe(3);

    for (let k = 0; k < 12; k += 1) {
      compositor.drawQuantizedGlow(240, 135, 18, '#ffffff', 1.0, 2);
    }
    const centerLight = compositor.lightPixels[135 * compositor.width + 240] ?? 0;
    const [lr, lg, lb] = unpackRgba(centerLight);
    expect(lr).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    expect(lg).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    expect(lb).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);

    const [cr, cg, cb] = compositor.sampleCompositedRgba(240, 135);
    expect(cr).toBeLessThan(200);
    expect(cg).toBeLessThan(200);
    expect(cb).toBeLessThan(200);
  });

  it('computes integer cover-fill on non-16:9 desktops (zero sidebars) and 428x280 Portrait crop', () => {
    const desktop16x10 = computeViewportLayout(1440, 900, 'desktop-cover');
    expect(Number.isInteger(desktop16x10.scale)).toBe(true);
    expect(desktop16x10.sourceWidth).toBe(INTERNAL_WIDTH);
    expect(desktop16x10.sourceHeight).toBe(INTERNAL_HEIGHT);
    expect(desktop16x10.displayWidthPx).toBeGreaterThanOrEqual(1440);
    expect(desktop16x10.displayHeightPx).toBeGreaterThanOrEqual(900);
    expect(desktop16x10.offsetLeftPx).toBeLessThanOrEqual(0);
    expect(desktop16x10.offsetLeftPx + desktop16x10.displayWidthPx).toBeGreaterThanOrEqual(1440);
    expect(desktop16x10.offsetTopPx).toBeLessThanOrEqual(0);
    expect(desktop16x10.offsetTopPx + desktop16x10.displayHeightPx).toBeGreaterThanOrEqual(900);

    const ultrawide = computeViewportLayout(2560, 1080, 'desktop-cover');
    expect(Number.isInteger(ultrawide.scale)).toBe(true);
    expect(ultrawide.displayWidthPx).toBeGreaterThanOrEqual(2560);
    expect(ultrawide.displayHeightPx).toBeGreaterThanOrEqual(1080);

    const portrait = computeViewportLayout(390, 844, 'portrait-crop');
    expect(Number.isInteger(portrait.scale)).toBe(true);
    expect(portrait.sourceWidth).toBe(PORTRAIT_INTERNAL_WIDTH);
    expect(portrait.sourceHeight).toBe(PORTRAIT_INTERNAL_HEIGHT);
    expect(portrait.sourceX).toBe(106);
    expect(portrait.sourceY).toBeLessThanOrEqual(INTERNAL_FLOOR_Y);
    expect(portrait.sourceY + portrait.sourceHeight).toBeGreaterThan(INTERNAL_FLOOR_Y);
  });

  it('fills 100% of available stage at exact 16:9 in fit-16x9 mode (1280x520 laptop, rail-open stage, 1080p exact 3x, and portrait crop)', () => {
    const laptopFull = computeViewportLayout(1280, 520, 'fit-16x9');
    expect(laptopFull.mode).toBe('fit-16x9');
    expect(laptopFull.sourceWidth).toBe(INTERNAL_WIDTH);
    expect(laptopFull.sourceHeight).toBe(INTERNAL_HEIGHT);
    expect(laptopFull.displayHeightPx).toBe(520);
    expect(laptopFull.displayWidthPx).toBe(924);
    expect(laptopFull.offsetTopPx).toBe(0);
    expect(laptopFull.offsetLeftPx).toBe(178);

    const laptopWithRail = computeViewportLayout(1032, 492, 'fit-16x9');
    expect(laptopWithRail.displayHeightPx).toBe(492);
    expect(laptopWithRail.displayWidthPx).toBe(875);
    expect(laptopWithRail.offsetTopPx).toBe(0);

    const fullHd = computeViewportLayout(1920, 1080, 'fit-16x9');
    expect(fullHd.scale).toBe(3);
    expect(fullHd.displayWidthPx).toBe(1920);
    expect(fullHd.displayHeightPx).toBe(1080);
    expect(fullHd.offsetLeftPx).toBe(0);
    expect(fullHd.offsetTopPx).toBe(0);

    const portraitFit = computeViewportLayout(1280, 520, 'fit-16x9', LOGICAL_WIDTH * 0.5, {
      width: PORTRAIT_CROP_WIDTH,
      height: PORTRAIT_CROP_HEIGHT,
      y: 36,
    });
    expect(portraitFit.sourceWidth).toBe(PORTRAIT_INTERNAL_WIDTH);
    expect(portraitFit.sourceHeight).toBe(PORTRAIT_INTERNAL_HEIGHT);
    expect(portraitFit.displayHeightPx).toBe(520);
    expect(portraitFit.displayWidthPx).toBe(795);
    expect(portraitFit.offsetTopPx).toBe(0);
  });

  it('computes adaptive-wide even logicalW in [480..640] -> internalW in [640..854] with zero sidebars and resizes buffers only on width change', () => {
    const cases: readonly (readonly [number, number, number, number, number])[] = [
      [1920, 1080, 480, 1920, 0],
      [1280, 720, 480, 1280, 0],
      [1032, 552, 504, 1032, 0],
      [1280, 580, 596, 1280, 0],
      [1280, 540, 640, 1280, 0],
      [2560, 1080, 640, 2560, 0],
    ];
    for (const [w, h, expectedLogicalW, expectedDisplayW, expectedOffsetLeft] of cases) {
      const expectedInternalW = logicalWidthToInternalWidth(expectedLogicalW);
      const layout = computeViewportLayout(w, h, 'adaptive-wide');
      expect(layout.mode).toBe('adaptive-wide');
      expect(layout.logicalHeight).toBe(LOGICAL_HEIGHT);
      expect(layout.sourceHeight).toBe(INTERNAL_HEIGHT);
      expect(layout.logicalWidth).toBe(expectedLogicalW);
      expect(layout.internalWidth).toBe(expectedInternalW);
      expect(layout.sourceWidth).toBe(expectedInternalW);
      expect(layout.logicalWidth % 2).toBe(0);
      expect(layout.internalWidth % 2).toBe(0);
      expect(layout.logicalWidth).toBeGreaterThanOrEqual(ADAPTIVE_MIN_LOGICAL_WIDTH);
      expect(layout.logicalWidth).toBeLessThanOrEqual(ADAPTIVE_MAX_LOGICAL_WIDTH);
      expect(layout.internalWidth).toBeGreaterThanOrEqual(ADAPTIVE_MIN_INTERNAL_WIDTH);
      expect(layout.internalWidth).toBeLessThanOrEqual(ADAPTIVE_MAX_INTERNAL_WIDTH);
      expect(layout.displayWidthPx).toBe(expectedDisplayW);
      expect(layout.displayHeightPx).toBe(h);
      expect(layout.offsetLeftPx).toBe(expectedOffsetLeft);
      expect(layout.offsetTopPx).toBe(0);
      expect(layout.viewOriginOffsetX).toBe((expectedLogicalW - LOGICAL_WIDTH) / 2);
      expect(layout.internalViewOriginOffsetX).toBe((expectedInternalW - INTERNAL_WIDTH) / 2);
      expect(layout.visibleMinX).toBe(-layout.viewOriginOffsetX);
      expect(layout.visibleMaxX).toBe(LOGICAL_WIDTH + layout.viewOriginOffsetX);
    }

    const superWide = computeViewportLayout(1280, 520, 'adaptive-wide');
    expect(superWide.logicalWidth).toBe(640);
    expect(superWide.internalWidth).toBe(ADAPTIVE_MAX_INTERNAL_WIDTH);
    expect(superWide.displayHeightPx).toBe(520);
    expect(superWide.displayWidthPx).toBe(1234);
    expect(superWide.offsetLeftPx).toBe(23);
    expect(superWide.offsetTopPx).toBe(0);

    const narrow16x10 = computeViewportLayout(1280, 800, 'adaptive-wide');
    expect(narrow16x10.logicalWidth).toBe(480);
    expect(narrow16x10.internalWidth).toBe(INTERNAL_WIDTH);
    expect(narrow16x10.viewOriginOffsetX).toBe(0);
    expect(narrow16x10.displayWidthPx).toBe(1280);
    expect(narrow16x10.displayHeightPx).toBe(720);
    expect(narrow16x10.offsetLeftPx).toBe(0);
    expect(narrow16x10.offsetTopPx).toBe(40);

    expect(computeAdaptiveLogicalWidth(1280, 580)).toBe(596);
    expect(computeAdaptiveLogicalWidth(3440, 1440)).toBe(640);

    const compositor = new DualBufferCompositor({ createCanvas: null });
    expect(compositor.width).toBe(INTERNAL_WIDTH);
    expect(compositor.height).toBe(INTERNAL_HEIGHT);
    expect(compositor.logicalWidth).toBe(480);
    expect(compositor.getResizeCount()).toBe(0);

    compositor.syncViewport(1280, 720, 'adaptive-wide');
    expect(compositor.width).toBe(INTERNAL_WIDTH);
    expect(compositor.getResizeCount()).toBe(0);

    compositor.syncViewport(1280, 580, 'adaptive-wide');
    expect(compositor.logicalWidth).toBe(596);
    expect(compositor.width).toBe(logicalWidthToInternalWidth(596));
    expect(compositor.viewOriginOffsetX).toBe(58);
    expect(compositor.visibleMinX).toBe(-58);
    expect(compositor.visibleMaxX).toBe(538);
    expect(compositor.colorPixels.length).toBe(compositor.width * INTERNAL_HEIGHT);
    expect(compositor.lightPixels.length).toBe(compositor.width * INTERNAL_HEIGHT);
    expect(compositor.getResizeCount()).toBe(1);

    compositor.syncViewport(1280, 580, 'adaptive-wide');
    expect(compositor.getResizeCount()).toBe(1);

    compositor.syncViewport(2560, 1080, 'adaptive-wide');
    expect(compositor.logicalWidth).toBe(640);
    expect(compositor.width).toBe(ADAPTIVE_MAX_INTERNAL_WIDTH);
    expect(compositor.viewOriginOffsetX).toBe(80);
    expect(compositor.getResizeCount()).toBe(2);
  });

  it('snaps float coordinates strictly at draw calls', () => {
    const compositor = new DualBufferCompositor({ createCanvas: null });
    compositor.clear('#0b0a10');
    const gold = hexToAbgr('#e2b144');
    compositor.putPixel(12.6, 44.4, gold);
    expect(compositor.colorPixels[44 * compositor.width + 13]).toBe(gold);
  });

  it('renders wall and floor edge-to-edge across portrait (428x280) -> adaptive-wide (rail open) -> adaptive-wide (rail hidden, 854x360)', () => {
    const biome = BIOMES[0]!;
    const clearAbgr = hexToAbgr(biome.palette.skyTop);
    const voidAbgr = hexToAbgr(OBSIDIAN_VOID_HEX);
    const floorBaseAbgr = hexToAbgr(biome.palette.floorBase);
    const compositor = new DualBufferCompositor({ createCanvas: null });

    const phases = [
      {
        cw: 1032,
        ch: 497,
        mode: 'fit-16x9' as const,
        crop: { width: PORTRAIT_CROP_WIDTH, height: PORTRAIT_CROP_HEIGHT, y: PORTRAIT_DEFAULT_CROP_Y },
        expectedLogicalW: 480,
        expectedBufferW: PORTRAIT_INTERNAL_WIDTH,
        expectedBufferH: PORTRAIT_INTERNAL_HEIGHT,
      },
      {
        cw: 1032,
        ch: 497,
        mode: 'adaptive-wide' as const,
        crop: undefined,
        expectedLogicalW: 560,
        expectedBufferW: logicalWidthToInternalWidth(560),
        expectedBufferH: INTERNAL_HEIGHT,
      },
      {
        cw: 1280,
        ch: 525,
        mode: 'adaptive-wide' as const,
        crop: undefined,
        expectedLogicalW: 640,
        expectedBufferW: ADAPTIVE_MAX_INTERNAL_WIDTH,
        expectedBufferH: INTERNAL_HEIGHT,
      },
    ];

    for (const phase of phases) {
      const layout = compositor.syncViewport(phase.cw, phase.ch, phase.mode, LOGICAL_WIDTH * 0.5, phase.crop);
      expect(layout.logicalWidth).toBe(phase.expectedLogicalW);
      expect(compositor.width).toBe(phase.expectedBufferW);
      expect(compositor.height).toBe(phase.expectedBufferH);

      drawParallaxArenaBackdrop(compositor, biome, false, createNeutralCameraSnapshot(layout.viewOriginOffsetX));

      const bufW = compositor.width;
      const wallLocalY = toPx(140) - compositor.bufferOriginY;
      const floorLocalY = INTERNAL_FLOOR_Y + 8 - compositor.bufferOriginY;
      const sampleXs = [16, bufW - 16];
      for (const sx of sampleXs) {
        const wallPx = compositor.colorPixels[wallLocalY * bufW + sx] ?? 0;
        const floorPx = compositor.colorPixels[floorLocalY * bufW + sx] ?? 0;
        expect(wallPx).not.toBe(0);
        expect(wallPx).not.toBe(clearAbgr);
        expect(wallPx).not.toBe(voidAbgr);
        expect(floorPx).not.toBe(0);
        expect(floorPx).not.toBe(clearAbgr);
        expect(floorPx).not.toBe(voidAbgr);

        const nearFloorSample = [
          compositor.colorPixels[floorLocalY * bufW + sx - 1] ?? 0,
          floorPx,
          compositor.colorPixels[floorLocalY * bufW + sx + 1] ?? 0,
        ];
        expect(nearFloorSample).toContain(floorBaseAbgr);
      }

      if (bufW > INTERNAL_WIDTH) {
        expect(compositor.colorPixels[wallLocalY * bufW + INTERNAL_WIDTH]).not.toBe(clearAbgr);
        expect(compositor.colorPixels[floorLocalY * bufW + INTERNAL_WIDTH]).not.toBe(clearAbgr);
      }
    }
  });
});
