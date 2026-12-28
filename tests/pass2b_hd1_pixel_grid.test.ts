import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import {
  ARENA_FLOOR_Y,
  BIOMES,
  LOGICAL_ARENA_HEIGHT,
  LOGICAL_ARENA_WIDTH,
} from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  CINEMA_BAR_HEIGHT_RATIO,
  CINEMA_BAR_INTERNAL_HEIGHT,
  DualBufferCompositor,
  FLOOR_Y,
  INTERNAL_FLOOR_Y,
  INTERNAL_HEIGHT,
  INTERNAL_WIDTH,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PORTRAIT_CROP_HEIGHT,
  PORTRAIT_CROP_WIDTH,
  PORTRAIT_DEFAULT_CROP_Y,
  PORTRAIT_INTERNAL_CROP_Y,
  PORTRAIT_INTERNAL_HEIGHT,
  PORTRAIT_INTERNAL_WIDTH,
  RENDER_SCALE,
  assertLogicalGridInvariants,
  computeCinemaBarHeightPx,
  computeViewportLayout,
  hexToAbgr,
  toPx,
  toPxSpan,
  toSize,
} from '../src/presentation/render/compositor.ts';
import { renderFloorBurialEntrySlit } from '../src/presentation/render/flourish_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  SKELETON_ARCHETYPE_IDS,
  SkeletonRig,
  renderSolvedSkeleton,
} from '../src/presentation/render/skeletons.ts';
import {
  renderMeleeWeapon,
  renderPinnedWorldWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

interface SpyContext2D {
  imageSmoothingEnabled: boolean;
  globalCompositeOperation: string;
  globalAlpha: number;
  fillStyle: string;
  scaleCalls: number;
  putImageDataCalls: number;
  drawImageCalls: readonly (readonly [number, number, number, number, number, number, number, number])[];
  scale: (x: number, y: number) => void;
  putImageData: (img: ImageData, dx: number, dy: number) => void;
  clearRect: (x: number, y: number, w: number, h: number) => void;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  drawImage: (...args: unknown[]) => void;
  createImageData: (w: number, h: number) => ImageData;
}

interface SpyCanvas {
  width: number;
  height: number;
  style: {
    width: string;
    height: string;
    left: string;
    top: string;
    imageRendering: string;
  };
  readonly ctx: SpyContext2D;
  getContext: (type: string) => SpyContext2D | null;
}

function createSpyCanvas(width: number, height: number): SpyCanvas {
  const drawCalls: (readonly [number, number, number, number, number, number, number, number])[] = [];
  const ctx: SpyContext2D = {
    imageSmoothingEnabled: true,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '#000000',
    scaleCalls: 0,
    putImageDataCalls: 0,
    drawImageCalls: drawCalls,
    scale: () => {
      ctx.scaleCalls += 1;
    },
    putImageData: () => {
      ctx.putImageDataCalls += 1;
    },
    clearRect: () => {},
    fillRect: () => {},
    drawImage: (...args: unknown[]) => {
      if (args.length >= 9) {
        drawCalls.push([
          Number(args[1]),
          Number(args[2]),
          Number(args[3]),
          Number(args[4]),
          Number(args[5]),
          Number(args[6]),
          Number(args[7]),
          Number(args[8]),
        ]);
      }
    },
    createImageData: (w: number, h: number) =>
      ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4),
      }) as ImageData,
  };
  return {
    width,
    height,
    style: {
      width: '',
      height: '',
      left: '',
      top: '',
      imageRendering: '',
    },
    ctx,
    getContext: (type: string) => (type === '2d' ? ctx : null),
  };
}

function countPixelsBelowY(comp: DualBufferCompositor, maxY: number, bgAbgr: number): number {
  let count = 0;
  for (let y = maxY + 1; y < comp.height; y += 1) {
    const row = y * comp.width;
    for (let x = 0; x < comp.width; x += 1) {
      if ((comp.colorPixels[row + x] ?? 0) !== bgAbgr) count += 1;
    }
  }
  return count;
}

describe('Pass 2B-HD-1 — Resolution Constants & Immutable Logical World Space', () => {
  it('locks 640x360 Desktop & 428x280 Portrait internal grids over unchanged 480x270 logical world space', () => {
    expect(RENDER_SCALE).toBe(4 / 3);
    expect(INTERNAL_WIDTH).toBe(640);
    expect(INTERNAL_HEIGHT).toBe(360);
    expect(INTERNAL_FLOOR_Y).toBe(288);
    expect(PORTRAIT_INTERNAL_WIDTH).toBe(428);
    expect(PORTRAIT_INTERNAL_HEIGHT).toBe(280);
    expect(PORTRAIT_INTERNAL_CROP_Y).toBe(48);
    expect(CINEMA_BAR_HEIGHT_RATIO).toBe(0.11);
    expect(CINEMA_BAR_INTERNAL_HEIGHT).toBe(40);

    expect(LOGICAL_ARENA_WIDTH).toBe(480);
    expect(LOGICAL_ARENA_HEIGHT).toBe(270);
    expect(ARENA_FLOOR_Y).toBe(216);
    expect(LOGICAL_WIDTH).toBe(480);
    expect(LOGICAL_HEIGHT).toBe(270);
    expect(FLOOR_Y).toBe(216);
    expect(PORTRAIT_CROP_WIDTH).toBe(320);
    expect(PORTRAIT_CROP_HEIGHT).toBe(210);
    expect(PORTRAIT_DEFAULT_CROP_Y).toBe(36);
    expect(DESKTOP_HERO_X).toBe(114);
    expect(DESKTOP_ENEMY_X).toBe(366);

    expect(() => assertLogicalGridInvariants()).not.toThrow();
  });
});

describe('Pass 2B-HD-1 — Exact Integer Coordinate Helpers (toPx, toSize, toPxSpan)', () => {
  it('snaps canonical landmarks exactly and partitions full 0..480 and 0..270 spans with zero gaps or overlaps', () => {
    expect(toPx(0)).toBe(0);
    expect(toPx(114)).toBe(152);
    expect(toPx(216)).toBe(288);
    expect(toPx(240)).toBe(320);
    expect(toPx(270)).toBe(360);
    expect(toPx(366)).toBe(488);
    expect(toPx(480)).toBe(640);

    expect(toSize(0, 1)).toBe(1);
    expect(toSize(0.2, 1)).toBe(1);
    expect(toSize(3)).toBe(4);
    expect(toSize(12)).toBe(16);

    for (const step of [1, 3, 5, 7, 11, 16, 24, 30, 40, 48]) {
      let cursor = 0;
      for (let x = 0; x < LOGICAL_WIDTH; x += step) {
        const next = Math.min(LOGICAL_WIDTH, x + step);
        const span = toPxSpan(x, next);
        expect(Number.isInteger(span.start)).toBe(true);
        expect(Number.isInteger(span.size)).toBe(true);
        expect(span.start).toBe(cursor);
        expect(span.size).toBeGreaterThanOrEqual(1);
        cursor = span.start + span.size;
      }
      expect(cursor).toBe(INTERNAL_WIDTH);
    }

    for (const step of [1, 3, 5, 9, 13, 18, 27, 45]) {
      let cursor = 0;
      for (let y = 0; y < LOGICAL_HEIGHT; y += step) {
        const next = Math.min(LOGICAL_HEIGHT, y + step);
        const span = toPxSpan(y, next);
        expect(span.start).toBe(cursor);
        expect(span.size).toBeGreaterThanOrEqual(1);
        cursor = span.start + span.size;
      }
      expect(cursor).toBe(INTERNAL_HEIGHT);
    }

    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 479 }), { minLength: 1, maxLength: 32 }),
        (cuts) => {
          const sorted = [0, ...Array.from(new Set(cuts)).sort((a, b) => a - b), LOGICAL_WIDTH];
          let cursor = 0;
          for (let i = 0; i < sorted.length - 1; i += 1) {
            const span = toPxSpan(sorted[i]!, sorted[i + 1]!);
            expect(Number.isInteger(span.start)).toBe(true);
            expect(Number.isInteger(span.size)).toBe(true);
            expect(span.start).toBe(cursor);
            cursor = span.start + span.size;
          }
          expect(cursor).toBe(INTERNAL_WIDTH);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('Pass 2B-HD-1 — Zero Fractional ctx.scale Dual-Buffer Compositor & Cinema Bars', () => {
  it('allocates 640x360 Desktop and 428x280 Portrait buffers with imageSmoothingEnabled=false and 0 ctx.scale calls', () => {
    const created: SpyCanvas[] = [];
    const factory = (w: number, h: number): HTMLCanvasElement => {
      const c = createSpyCanvas(w, h);
      created.push(c);
      return c as unknown as HTMLCanvasElement;
    };

    const target = createSpyCanvas(640, 360);
    const desktopComp = new DualBufferCompositor({ createCanvas: factory });
    expect(desktopComp.width).toBe(640);
    expect(desktopComp.height).toBe(360);
    expect(desktopComp.bufferOriginX).toBe(0);
    expect(desktopComp.bufferOriginY).toBe(0);
    expect(created).toHaveLength(2);
    expect(created[0]!.width).toBe(640);
    expect(created[0]!.height).toBe(360);
    expect(created[1]!.width).toBe(640);
    expect(created[1]!.height).toBe(360);
    expect(created[0]!.ctx.imageSmoothingEnabled).toBe(false);
    expect(created[1]!.ctx.imageSmoothingEnabled).toBe(false);

    const layout720 = computeViewportLayout(1280, 720, 'fit-16x9');
    expect(layout720.scale).toBe(2);
    expect(layout720.displayWidthPx).toBe(1280);
    expect(layout720.displayHeightPx).toBe(720);

    const layout1080 = computeViewportLayout(1920, 1080, 'fit-16x9');
    expect(layout1080.scale).toBe(3);
    expect(layout1080.displayWidthPx).toBe(1920);
    expect(layout1080.displayHeightPx).toBe(1080);

    desktopComp.clear('#0b0a10');
    desktopComp.drawQuantizedGlow(320, 180, 24, '#e2b144', 1, 3);
    desktopComp.present(target as unknown as HTMLCanvasElement, 1920, 1080, 'fit-16x9');
    expect(target.width).toBe(640);
    expect(target.height).toBe(360);
    expect(target.style.imageRendering).toBe('pixelated');
    expect(target.ctx.imageSmoothingEnabled).toBe(false);

    desktopComp.syncViewport(390, 844, 'portrait-crop');
    expect(desktopComp.width).toBe(PORTRAIT_INTERNAL_WIDTH);
    expect(desktopComp.height).toBe(PORTRAIT_INTERNAL_HEIGHT);
    expect(desktopComp.bufferOriginX).toBe(106);
    expect(desktopComp.bufferOriginY).toBe(48);
    expect(created[0]!.width).toBe(428);
    expect(created[0]!.height).toBe(280);
    expect(created[1]!.width).toBe(428);
    expect(created[1]!.height).toBe(280);

    desktopComp.clear('#141220');
    const gold = hexToAbgr('#e2b144');
    desktopComp.putPixel(106, 48, gold);
    desktopComp.putPixel(106 + 427, 48 + 279, gold);
    expect(desktopComp.colorPixels[0]).toBe(gold);
    expect(desktopComp.colorPixels[279 * 428 + 427]).toBe(gold);

    desktopComp.present(target as unknown as HTMLCanvasElement, 390, 844, 'portrait-crop');
    expect(target.width).toBe(428);
    expect(target.height).toBe(280);
    const lastBlit = target.ctx.drawImageCalls[target.ctx.drawImageCalls.length - 1]!;
    expect(lastBlit).toEqual([0, 0, 428, 280, 0, 0, 428, 280]);

    expect(created[0]!.ctx.scaleCalls).toBe(0);
    expect(created[1]!.ctx.scaleCalls).toBe(0);
    expect(target.ctx.scaleCalls).toBe(0);
  });

  it('draws exact 40px Desktop and 31px Portrait cinema bars clearing both colorPixels and lightPixels', () => {
    expect(computeCinemaBarHeightPx(INTERNAL_HEIGHT)).toBe(40);
    expect(computeCinemaBarHeightPx(PORTRAIT_INTERNAL_HEIGHT)).toBe(31);

    const barAbgr = hexToAbgr('#08070d');
    const desktopComp = new DualBufferCompositor({ createCanvas: null });
    desktopComp.clear('#2a2838');
    desktopComp.drawQuantizedGlow(320, 12, 30, '#ff8844', 1, 3);
    desktopComp.drawQuantizedGlow(320, 350, 30, '#ff8844', 1, 3);
    desktopComp.drawCinemaBars(1, '#08070d');

    for (let y = 0; y < 40; y += 1) {
      expect(desktopComp.colorPixels[y * 640 + 320]).toBe(barAbgr);
      expect(desktopComp.lightPixels[y * 640 + 320]).toBe(0);
    }
    expect(desktopComp.colorPixels[40 * 640 + 320]).not.toBe(barAbgr);
    for (let y = 320; y < 360; y += 1) {
      expect(desktopComp.colorPixels[y * 640 + 320]).toBe(barAbgr);
      expect(desktopComp.lightPixels[y * 640 + 320]).toBe(0);
    }
    expect(desktopComp.colorPixels[319 * 640 + 320]).not.toBe(barAbgr);

    const portraitComp = new DualBufferCompositor({ preset: 'portrait', createCanvas: null });
    expect(portraitComp.width).toBe(428);
    expect(portraitComp.height).toBe(280);
    portraitComp.clear('#2a2838');
    portraitComp.drawQuantizedGlow(320, 52, 24, '#ff8844', 1, 3);
    portraitComp.drawCinemaBars(1, '#08070d');
    for (let y = 0; y < 31; y += 1) {
      expect(portraitComp.colorPixels[y * 428 + 214]).toBe(barAbgr);
      expect(portraitComp.lightPixels[y * 428 + 214]).toBe(0);
    }
    expect(portraitComp.colorPixels[31 * 428 + 214]).not.toBe(barAbgr);
    for (let y = 249; y < 280; y += 1) {
      expect(portraitComp.colorPixels[y * 428 + 214]).toBe(barAbgr);
      expect(portraitComp.lightPixels[y * 428 + 214]).toBe(0);
    }
  });
});

describe('Pass 2B-HD-1 — HD Skeletons, Weapons, Floor-Burial Scissor & Full-Arena Edge Fill', () => {
  it('grounds all 5 skeleton archetypes on INTERNAL_FLOOR_Y = 288 with 1px #08070d ink contours and 0 sub-floor bleed', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgAbgr = hexToAbgr('#000000');
    const inkAbgr = hexToAbgr('#08070d');

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({
        archetypeId: arch,
        rootX: 240,
        floorY: ARENA_FLOOR_Y,
        facing: 1,
      });
      comp.clear('#000000');
      renderSolvedSkeleton(comp, rig.getSolvedFrame(), {
        biomeRimHex: '#a3b3cc',
        skipContactShadow: true,
      });

      let minY = Number.POSITIVE_INFINITY;
      let maxY = -1;
      let inkCount = 0;
      for (let y = 0; y < comp.height; y += 1) {
        const row = y * comp.width;
        for (let x = 0; x < comp.width; x += 1) {
          const px = comp.colorPixels[row + x] ?? 0;
          if (px === bgAbgr) continue;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (px === inkAbgr) inkCount += 1;
        }
      }

      expect(inkCount).toBeGreaterThan(80);
      expect(countPixelsBelowY(comp, INTERNAL_FLOOR_Y, bgAbgr)).toBe(0);
      if (arch !== 'FloatingCaster') {
        expect(maxY).toBeGreaterThanOrEqual(INTERNAL_FLOOR_Y - 2);
        expect(maxY).toBeLessThanOrEqual(INTERNAL_FLOOR_Y);
      }
      if (arch === 'Humanoid') {
        const heightPx = maxY - minY + 1;
        expect(heightPx).toBeGreaterThanOrEqual(52);
        expect(heightPx).toBeLessThanOrEqual(72);
      }
    }
  });

  it('aligns Greatsword allowFloorBurial scissor clip strictly to INTERNAL_FLOOR_Y = 288 with 0 sub-floor pixels', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgAbgr = hexToAbgr('#000000');
    let now = 1000;
    clock.step(now);

    let buriedFrames = 0;
    for (let step = 0; step < 360; step += 1) {
      now += 10;
      const tick = clock.step(now);
      choreo.step(tick);
      const snap = choreo.getSnapshot();
      if (snap.floorBurial?.active && snap.floorBurial.buriedDepthPx > 0.2) {
        buriedFrames += 1;
        comp.clear('#000000');
        renderMeleeWeapon(comp, {
          weaponId: 'greatsword',
          sockets: snap.attacker.frame.sockets,
          frame: snap.attacker.frame,
          facing: 1,
          biomeRimHex: '#a3b3cc',
          slot: 'equipped',
          perspectiveState: snap.attacker.perspectiveState,
          allowFloorBurial: true,
          burialFloorY: ARENA_FLOOR_Y,
        });
        renderFloorBurialEntrySlit(comp, snap.floorBurial.entryX, ARENA_FLOOR_Y, snap.floorBurial.slitHalfWidthPx);
        expect(countPixelsBelowY(comp, INTERNAL_FLOOR_Y, bgAbgr)).toBe(0);
      }
    }
    expect(buriedFrames).toBeGreaterThan(5);

    comp.clear('#000000');
    renderPinnedWorldWeapon(comp, {
      weaponId: 'greatsword',
      worldX: 240,
      worldY: ARENA_FLOOR_Y - 12,
      angleRad: Math.PI * 0.5,
      facing: 1,
      biomeRimHex: '#a3b3cc',
      allowFloorBurial: true,
      floorY: ARENA_FLOOR_Y,
    });
    expect(countPixelsBelowY(comp, INTERNAL_FLOOR_Y, bgAbgr)).toBe(0);
  });

  it('fills full 640x360 battle scene edge-to-edge with zero top-left 480x270 quadrant stranding', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    const comp = new DualBufferCompositor({ createCanvas: null });
    const biome = BIOMES[0]!;
    const skyAbgr = hexToAbgr(biome.palette.skyTop);

    renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });

    const rightWallPx = comp.colorPixels[190 * 640 + 632] ?? 0;
    const rightFloorPx = comp.colorPixels[(INTERNAL_FLOOR_Y + 12) * 640 + 632] ?? 0;
    const bottomLeftFloorPx = comp.colorPixels[352 * 640 + 16] ?? 0;
    const bottomRightFloorPx = comp.colorPixels[352 * 640 + 624] ?? 0;

    expect(rightWallPx).not.toBe(0);
    expect(rightWallPx).not.toBe(skyAbgr);
    expect(rightFloorPx).not.toBe(0);
    expect(rightFloorPx).not.toBe(skyAbgr);
    expect(bottomLeftFloorPx).not.toBe(0);
    expect(bottomLeftFloorPx).not.toBe(skyAbgr);
    expect(bottomRightFloorPx).not.toBe(0);
    expect(bottomRightFloorPx).not.toBe(skyAbgr);
  });
});
