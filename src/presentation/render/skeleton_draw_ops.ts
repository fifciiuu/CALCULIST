import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  RENDER_SCALE,
  hexToAbgr,
  mixAbgr,
  snapPx,
  toPx,
  toPxSpan,
} from './compositor.ts';
import type {
  ClothNode,
  MaterialRamp,
  SkeletonRenderOptions,
  SolvedSkeletonFrame,
} from './skeleton_types.ts';

const SCRATCH_W = 224;
const SCRATCH_H = 196;
const SCRATCH_OX = 112;
const SCRATCH_OY = 168;
const SCRATCH_SIZE = SCRATCH_W * SCRATCH_H;

const ALPHA_REGION_MAX_W = 240;
const ALPHA_REGION_MAX_H = 220;
const alphaRegionBg = new Uint32Array(ALPHA_REGION_MAX_W * ALPHA_REGION_MAX_H);

const scratchSubPart = new Uint8Array(SCRATCH_SIZE);
const scratchTone = new Uint8Array(SCRATCH_SIZE);
const scratchRampId = new Uint8Array(SCRATCH_SIZE);
const scratchFixedColor = new Uint32Array(SCRATCH_SIZE);
const scratchNormX = new Int8Array(SCRATCH_SIZE);
const scratchNormY = new Int8Array(SCRATCH_SIZE);
const scratchTouched = new Int32Array(SCRATCH_SIZE);
let scratchTouchedCount = 0;
let scratchLiftPx = 0;

export interface CompiledRamps {
  readonly ramps: readonly (readonly [number, number, number, number])[];
  readonly inkAbgr: number;
  readonly seamAbgr: number;
  readonly rimAbgr: number;
  readonly eyeAbgr: number;
  readonly offsetPxX: number;
  readonly offsetPxY: number;
  readonly hitFlashAbgr: number;
  readonly ghostAbgr: number;
  readonly ghostAlpha: number;
  readonly phaseTintAbgr: number;
  readonly phaseTintMix: number;
}

function compileRamp(r: MaterialRamp): readonly [number, number, number, number] {
  return [hexToAbgr(r.lit), hexToAbgr(r.mid), hexToAbgr(r.dark), hexToAbgr(r.deep)];
}

export function buildCompiledRamps(frame: SolvedSkeletonFrame, options: SkeletonRenderOptions): CompiledRamps {
  const pal = frame.archetype.palette;
  return {
    ramps: [
      compileRamp(pal.primaryArmor),
      compileRamp(pal.secondaryCloth),
      compileRamp(pal.trimMetal),
      compileRamp(pal.underSuit),
    ],
    inkAbgr: hexToAbgr(INK_CONTOUR_HEX),
    seamAbgr: hexToAbgr('#12101c'),
    rimAbgr: hexToAbgr(options.biomeRimHex),
    eyeAbgr: hexToAbgr(pal.eyeGlowHex),
    offsetPxX: toPx(options.offsetX ?? 0),
    offsetPxY: toPx(options.offsetY ?? 0),
    hitFlashAbgr: options.hitFlashHex ? hexToAbgr(options.hitFlashHex) : 0,
    ghostAbgr: options.ghostTintHex ? hexToAbgr(options.ghostTintHex) : 0,
    ghostAlpha: options.ghostAlpha ?? 0.5,
    phaseTintAbgr: options.phaseTintHex ? hexToAbgr(options.phaseTintHex) : 0,
    phaseTintMix: Math.max(0, Math.min(1, options.phaseTintMix ?? 0)),
  };
}

// Single-pass uniform alpha compositing over a bounded fighter region prevents double-blended seams and ink halos
export function withCompositorAlphaRegion(
  compositor: DualBufferCompositor,
  centerLocalPxX: number,
  centerLocalPxY: number,
  halfW: number,
  topH: number,
  botH: number,
  alpha: number,
  drawFn: () => void,
): void {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  if (safeAlpha >= 0.996) {
    drawFn();
    return;
  }
  if (safeAlpha <= 0.004) return;
  const wLimit = compositor.width;
  const hLimit = compositor.height;
  const cx = snapPx(centerLocalPxX);
  const cy = snapPx(centerLocalPxY);
  const clampedHalfW = Math.min(halfW, (ALPHA_REGION_MAX_W >> 1) - 1);
  const clampedTopH = Math.min(topH, ALPHA_REGION_MAX_H - 36);
  const clampedBotH = Math.min(botH, ALPHA_REGION_MAX_H - clampedTopH - 1);
  const x0 = Math.max(0, cx - clampedHalfW);
  const x1 = Math.min(wLimit, cx + clampedHalfW);
  const y0 = Math.max(0, cy - clampedTopH);
  const y1 = Math.min(hLimit, cy + clampedBotH);
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw <= 0 || rh <= 0 || rw * rh > alphaRegionBg.length) {
    drawFn();
    return;
  }
  const pixels = compositor.colorPixels;
  for (let row = 0; row < rh; row += 1) {
    const srcOff = (y0 + row) * wLimit + x0;
    const dstOff = row * rw;
    for (let col = 0; col < rw; col += 1) {
      alphaRegionBg[dstOff + col] = pixels[srcOff + col] ?? 0;
    }
  }
  drawFn();
  for (let row = 0; row < rh; row += 1) {
    const srcOff = (y0 + row) * wLimit + x0;
    const dstOff = row * rw;
    for (let col = 0; col < rw; col += 1) {
      const idx = srcOff + col;
      const bg = alphaRegionBg[dstOff + col] ?? 0;
      const cur = pixels[idx] ?? 0;
      if (cur !== bg) pixels[idx] = mixAbgr(bg, cur, safeAlpha);
    }
  }
}

export function resetScratch(liftPx = 0): void {
  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    scratchSubPart[idx] = 0;
    scratchFixedColor[idx] = 0;
  }
  scratchTouchedCount = 0;
  scratchLiftPx = liftPx > 0 ? liftPx : 0;
}

export function plotScratchPx(
  lxPx: number,
  lyPx: number,
  subPart: number,
  rampId: number,
  nx: number,
  ny: number,
  dimStep = 0,
  fixedAbgr = 0,
  clipFloor = true,
): void {
  if (clipFloor && lyPx > 0) return;
  const gx = SCRATCH_OX + lxPx;
  const gy = SCRATCH_OY + lyPx + scratchLiftPx;
  if (gx < 1 || gx >= SCRATCH_W - 1 || gy < 1 || gy >= SCRATCH_H - 1) return;
  const idx = gy * SCRATCH_W + gx;

  if ((scratchSubPart[idx] ?? 0) === 0) {
    scratchTouched[scratchTouchedCount] = idx;
    scratchTouchedCount += 1;
  }

  const lightDot = nx * -0.45 + ny * -0.72 + 0.34;
  let tone = lightDot > 0.62 ? 0 : lightDot > 0.22 ? 1 : lightDot > -0.18 ? 2 : 3;
  tone = Math.min(3, tone + dimStep);

  scratchSubPart[idx] = subPart;
  scratchRampId[idx] = rampId;
  scratchTone[idx] = tone;
  scratchFixedColor[idx] = fixedAbgr;
  scratchNormX[idx] = snapPx(nx * 64);
  scratchNormY[idx] = snapPx(ny * 64);
}

export function plotScratchLogical(
  lx: number,
  ly: number,
  subPart: number,
  rampId: number,
  nx: number,
  ny: number,
  dimStep = 0,
  fixedAbgr = 0,
  clipFloor = true,
): void {
  plotScratchPx(toPx(lx), toPx(ly), subPart, rampId, nx, ny, dimStep, fixedAbgr, clipFloor);
}

export function drawDisc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
  fixedAbgr = 0,
): void {
  const scx = cx * RENDER_SCALE;
  const scy = cy * RENDER_SCALE;
  const srx = rx * RENDER_SCALE;
  const sry = ry * RENDER_SCALE;
  const x0 = Math.floor(scx - srx - 0.5);
  const x1 = Math.ceil(scx + srx + 0.5);
  const y0 = Math.floor(scy - sry - 0.5);
  const y1 = Math.ceil(scy + sry + 0.5);
  const invRx = 1 / Math.max(0.6, srx);
  const invRy = 1 / Math.max(0.6, sry);

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const dx = (px - scx) * invRx;
      const dy = (py - scy) * invRy;
      if (dx * dx + dy * dy <= 1) {
        plotScratchPx(px, py, subPart, rampId, dx, dy, dimStep, fixedAbgr);
      }
    }
  }
}

export function drawCapsule(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ra: number,
  rb: number,
  subPart: number,
  rampId: number,
  bulge = 0,
  dimStep = 0,
): void {
  const distPx = Math.hypot((bx - ax) * RENDER_SCALE, (by - ay) * RENDER_SCALE);
  const steps = Math.max(2, Math.ceil(distPx * 2));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const r = ra + (rb - ra) * u + Math.sin(u * Math.PI) * bulge;
    drawDisc(ax + (bx - ax) * u, ay + (by - ay) * u, r, r, subPart, rampId, dimStep);
  }
}

export function drawBoxLocal(
  x0: number,
  y0: number,
  w: number,
  h: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
  fixedAbgr = 0,
): void {
  const sx = toPxSpan(x0, x0 + w);
  const sy = toPxSpan(y0, y0 + h);
  const iw = Math.max(1, sx.size);
  const ih = Math.max(1, sy.size);
  const cx = sx.start + (iw - 1) * 0.5;
  const cy = sy.start + (ih - 1) * 0.5;
  const invW = 2 / Math.max(1, iw);
  const invH = 2 / Math.max(1, ih);

  for (let py = sy.start; py < sy.start + ih; py += 1) {
    for (let px = sx.start; px < sx.start + iw; px += 1) {
      plotScratchPx(px, py, subPart, rampId, (px - cx) * invW, (py - cy) * invH, dimStep, fixedAbgr);
    }
  }
}

export function drawClothStrip(
  nodes: readonly ClothNode[],
  rootRadius: number,
  tipRadius: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
): void {
  const denom = Math.max(1, nodes.length - 1);
  for (let i = 1; i < nodes.length; i += 1) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    if (!prev || !curr) continue;
    const r0 = rootRadius + (tipRadius - rootRadius) * ((i - 1) / denom);
    const r1 = rootRadius + (tipRadius - rootRadius) * (i / denom);
    drawCapsule(prev.x, prev.y, curr.x, curr.y, r0, r1, subPart, rampId, 0, dimStep);
  }
}

// Flushes one layered anatomical group with lone-pixel cleanup, native 1px #08070d contour, and 1px biome rim
export function flushScratchLayer(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  compiled: CompiledRamps,
  enableRimLight: boolean,
): void {
  if (scratchTouchedCount === 0) return;

  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    if ((scratchFixedColor[idx] ?? 0) !== 0) continue;
    const sp = scratchSubPart[idx] ?? 0;
    const myTone = scratchTone[idx] ?? 1;
    let sameNeighbor = false;
    const votes = [0, 0, 0, 0];
    const neighbors = [idx - 1, idx + 1, idx - SCRATCH_W, idx + SCRATCH_W];

    for (let n = 0; n < 4; n += 1) {
      const nIdx = neighbors[n] ?? 0;
      if ((scratchSubPart[nIdx] ?? 0) !== sp) continue;
      const nt = scratchTone[nIdx] ?? 1;
      votes[nt] = (votes[nt] ?? 0) + 1;
      if (nt === myTone) sameNeighbor = true;
    }
    if (!sameNeighbor) {
      let bestTone = myTone;
      let bestVotes = 0;
      for (let t = 0; t < 4; t += 1) {
        const count = votes[t] ?? 0;
        if (count > bestVotes) { bestVotes = count; bestTone = t; }
      }
      if (bestVotes > 0) scratchTone[idx] = bestTone;
    }
  }

  const rootPxX = toPx(frame.rootX) + compiled.offsetPxX;
  const floorPxY = toPx(frame.floorY) + compiled.offsetPxY;

  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    const lx = (idx % SCRATCH_W) - SCRATCH_OX;
    const ly = Math.floor(idx / SCRATCH_W) - SCRATCH_OY - scratchLiftPx;
    const sp = scratchSubPart[idx] ?? 0;
    const fixed = scratchFixedColor[idx] ?? 0;
    const ramp = compiled.ramps[scratchRampId[idx] ?? 0] ?? compiled.ramps[0];
    let color = fixed !== 0 ? fixed : (ramp?.[scratchTone[idx] ?? 1] ?? compiled.inkAbgr);

    const upEmpty = (scratchSubPart[idx - SCRATCH_W] ?? 0) === 0;
    const fwdEmpty = (scratchSubPart[idx + 1] ?? 0) === 0;
    if (enableRimLight && fixed === 0 && (upEmpty || fwdEmpty)) {
      if ((scratchNormY[idx] ?? 0) <= -14 || (scratchNormX[idx] ?? 0) >= 18) {
        const rimWeight = compiled.phaseTintAbgr !== 0 ? 0.56 + 0.22 * compiled.phaseTintMix : 0.56;
        color = mixAbgr(color, compiled.rimAbgr, rimWeight);
      }
    }

    const downSp = scratchSubPart[idx + SCRATCH_W] ?? 0;
    const rightSp = scratchSubPart[idx + 1] ?? 0;
    if (fixed === 0 && ((downSp !== 0 && downSp > sp + 1) || (rightSp !== 0 && rightSp > sp + 1))) {
      color = compiled.seamAbgr;
    }
    if (fixed === 0 && compiled.phaseTintAbgr !== 0 && compiled.phaseTintMix > 0.01) {
      color = mixAbgr(color, compiled.phaseTintAbgr, 0.22 * compiled.phaseTintMix);
    }

    const wx = rootPxX + lx * frame.facing;
    const wy = floorPxY + ly;

    if (compiled.ghostAbgr !== 0) {
      compositor.ditherPixel(wx, wy, compiled.ghostAbgr, compiled.ghostAlpha);
      continue;
    }

    const finalColor = compiled.hitFlashAbgr !== 0 ? compiled.hitFlashAbgr : color;
    compositor.putPixel(wx, wy, finalColor);

    const neighbors: readonly (readonly [number, number, number])[] = [
      [idx - 1, lx - 1, ly],
      [idx + 1, lx + 1, ly],
      [idx - SCRATCH_W, lx, ly - 1],
      [idx + SCRATCH_W, lx, ly + 1],
    ];
    for (let k = 0; k < 4; k += 1) {
      const entry = neighbors[k];
      if (!entry) continue;
      const [nIdx, nlx, nly] = entry;
      if (nly <= 0 && (scratchSubPart[nIdx] ?? 0) === 0) {
        compositor.putPixel(rootPxX + nlx * frame.facing, floorPxY + nly, compiled.inkAbgr);
      }
    }
  }
  resetScratch();
}
