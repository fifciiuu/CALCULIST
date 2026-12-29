import type { FighterSlotIndex, SecondaryChainKind, SecondaryWearState, SecondaryZLayer } from '../physics/secondary_motion.ts';
import type { SteppedMotionBlurEcho } from '../physics/secondary_springs.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, mixAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderSolvedSkeleton } from './skeleton_painter.ts';
import type { ArchetypePalette, FacingDirection, MaterialRamp, SkeletonArchetypeId, SolvedSkeletonFrame } from './skeleton_types.ts';

export type SecondaryChainRole = 'back_cape' | 'caster_robe' | 'helmet_plume' | 'front_sash' | 'cowl_tail' | 'belt_pendulum';

export interface SecondaryChainSnapshot {
  readonly role: SecondaryChainRole; readonly kind: SecondaryChainKind; readonly zLayer: SecondaryZLayer;
  readonly nodeCount: number; readonly wearState: SecondaryWearState; readonly isTatteredSplitActive: boolean;
  readonly anchorX: number; readonly anchorY: number; readonly nodesXY: Float32Array; readonly hemSplitXY: Float32Array;
}

export interface FloatingCasterSecondaryVisual {
  readonly active: boolean; readonly altitudePx: number; readonly worldY: number;
  readonly suspensionDisabled: boolean; readonly suspensionStrength: number;
  readonly reignitionActive: boolean; readonly reignitionProgress: number;
  readonly palmPulseActive: boolean; readonly palmPulseProgress: number;
  readonly robeHemLiftProgress: number; readonly groundWakeOffsetPx: number; readonly groundWakeIntensity: number;
  readonly emitsBootDust: false; readonly hoverRenderOffsetY: number;
}

export interface FighterMotionBlurSnapshot {
  readonly echoCount: 0 | 1 | 2; readonly speedPxS: number;
  readonly echoes: readonly [SteppedMotionBlurEcho, SteppedMotionBlurEcho];
}

export interface FighterSecondaryMotionSnapshot {
  readonly fighterIndex: FighterSlotIndex; readonly archetypeId: SkeletonArchetypeId; readonly facing: FacingDirection;
  readonly wearState: SecondaryWearState; readonly usedNodes: number; readonly deadFrozen: boolean;
  readonly chains: readonly SecondaryChainSnapshot[]; readonly hover: FloatingCasterSecondaryVisual;
  readonly motionBlur: FighterMotionBlurSnapshot;
}

export interface SecondaryMotionSceneSnapshot {
  readonly ambientPhysics: boolean; readonly clothStepCount: number; readonly microStepCount: number;
  readonly attacker: FighterSecondaryMotionSnapshot; readonly defender: FighterSecondaryMotionSnapshot;
}

export interface SecondaryRenderFighterContext {
  readonly frame: SolvedSkeletonFrame; readonly facing: FacingDirection;
  readonly hitFlashHex: string | null; readonly renderAlpha?: number | undefined; readonly isFallen: boolean;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const WAKE_DUST_LIGHT = hexToAbgr('#c6d4e1');
const WAKE_DUST_MID = hexToAbgr('#9b93a8');
const WAKE_DUST_DARK = hexToAbgr('#635c73');
const REIGNITE_CORE = hexToAbgr('#ffffff');
const REIGNITE_CYAN = hexToAbgr('#3fd2e8');
const REIGNITE_DEEP = hexToAbgr('#155e75');
const MOTION_ECHO_CORE_HEX = '#141026';
const MOTION_ECHO_RIM_HEX = '#4a537f';
const CLOAK_SCRATCH_DIM = 96;
const cloakMaskBuf = new Uint8Array(CLOAK_SCRATCH_DIM * CLOAK_SCRATCH_DIM);
const cloakColorBuf = new Uint32Array(CLOAK_SCRATCH_DIM * CLOAK_SCRATCH_DIM);
const cloakBfsQueue = new Int16Array(CLOAK_SCRATCH_DIM * CLOAK_SCRATCH_DIM);
const rampScratch = new Uint32Array(4);
const spineX = new Float32Array(4);
const spineY = new Float32Array(4);
const ptScratch = { x: 0, y: 0 };
const ptNextScratch = { x: 0, y: 0 };
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function fillRampAbgr(ramp: MaterialRamp, biomeRimHex: string, hitFlashHex: string | null): Uint32Array {
  if (hitFlashHex) {
    const f = hexToAbgr(hitFlashHex);
    rampScratch[0] = f; rampScratch[1] = f; rampScratch[2] = f; rampScratch[3] = f;
    return rampScratch;
  }
  const rim = hexToAbgr(biomeRimHex);
  rampScratch[0] = mixAbgr(hexToAbgr(ramp.lit), rim, 0.22);
  rampScratch[1] = hexToAbgr(ramp.mid);
  rampScratch[2] = hexToAbgr(ramp.dark);
  rampScratch[3] = hexToAbgr(ramp.deep);
  return rampScratch;
}

function plotClampedPixel(c: DualBufferCompositor, px: number, py: number, abgr: number, alpha: number, floorPxY: number): void {
  if (py > floorPxY) return;
  if (alpha >= 0.996) c.putPixel(px, py, abgr);
  else c.blendPixel(px, py, abgr, alpha);
}

function evalSpinePoint(t: number, out: { x: number; y: number }): void {
  const s = clamp01(t); const omt = 1 - s;
  const b0 = omt * omt * omt; const b1 = 3 * omt * omt * s;
  const b2 = 3 * omt * s * s; const b3 = s * s * s;
  out.x = b0 * spineX[0]! + b1 * spineX[1]! + b2 * spineX[2]! + b3 * spineX[3]!;
  out.y = b0 * spineY[0]! + b1 * spineY[1]! + b2 * spineY[2]! + b3 * spineY[3]!;
}

function isInsideWearCutoutHole(wear: SecondaryWearState, u: number, v: number): boolean {
  if (wear === 'complete') return false;
  if (wear === 'disheveled') {
    const h1x = (u - 0.46) / 0.135; const h1y = (v - 0.60) / 0.21;
    if (h1x * h1x + h1y * h1y < 1.0) return true;
    const h2x = (u - 0.72) / 0.115; const h2y = (v - 0.68) / 0.19;
    return h2x * h2x + h2y * h2y < 1.0;
  }
  const t1x = (u - 0.30) / 0.115; const t1y = (v - 0.62) / 0.22;
  if (t1x * t1x + t1y * t1y < 1.0) return true;
  const t2x = (u - 0.49) / 0.135; const t2y = (v - 0.46) / 0.22;
  if (t2x * t2x + t2y * t2y < 1.0) return true;
  const t3x = (u - 0.56) / 0.135; const t3y = (v - 0.70) / 0.19;
  if (t3x * t3x + t3y * t3y < 1.0) return true;
  const t4x = (u - 0.71) / 0.115; const t4y = (v - 0.54) / 0.20;
  return t4x * t4x + t4y * t4y < 1.0;
}

function wearHemLimit(wear: SecondaryWearState, v: number): number {
  if (wear === 'complete') return 1.0;
  if (wear === 'disheveled') {
    return 1.0 - Math.max(0, 1 - Math.abs(v - 0.50) / 0.095) * 0.11 - Math.max(0, 1 - Math.abs(v - 0.80) / 0.095) * 0.10;
  }
  return (
    1.0 -
    Math.max(0, 1 - Math.abs(v - 0.36) / 0.10) * 0.26 -
    Math.max(0, 1 - Math.abs(v - 0.66) / 0.11) * 0.30 -
    Math.max(0, 1 - Math.abs(v - 0.90) / 0.10) * 0.28
  );
}

// Prunes any disconnected corner nubs from the scratch cloak mask via zero-alloc 4-connected BFS from the collar
function keepRootConnectedCloakMask(bw: number, bh: number, rootLx: number, rootLy: number): void {
  let seedIdx = -1;
  let bestDist = 1e9;
  for (let ly = 1; ly < bh - 1; ly += 1) {
    const row = ly * CLOAK_SCRATCH_DIM;
    const dy = ly - rootLy;
    for (let lx = 1; lx < bw - 1; lx += 1) {
      const idx = row + lx;
      if (cloakMaskBuf[idx] !== 1) continue;
      const dx = lx - rootLx;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; seedIdx = idx; }
    }
  }
  if (seedIdx < 0) return;
  let head = 0;
  let tail = 0;
  cloakMaskBuf[seedIdx] = 2;
  cloakBfsQueue[tail] = seedIdx;
  tail += 1;
  while (head < tail) {
    const cur = cloakBfsQueue[head] ?? 0;
    head += 1;
    const lx = cur % CLOAK_SCRATCH_DIM;
    const ly = Math.floor(cur / CLOAK_SCRATCH_DIM);
    if (lx > 1 && cloakMaskBuf[cur - 1] === 1) { cloakMaskBuf[cur - 1] = 2; cloakBfsQueue[tail] = cur - 1; tail += 1; }
    if (lx + 2 < bw && cloakMaskBuf[cur + 1] === 1) { cloakMaskBuf[cur + 1] = 2; cloakBfsQueue[tail] = cur + 1; tail += 1; }
    if (ly > 1 && cloakMaskBuf[cur - CLOAK_SCRATCH_DIM] === 1) { cloakMaskBuf[cur - CLOAK_SCRATCH_DIM] = 2; cloakBfsQueue[tail] = cur - CLOAK_SCRATCH_DIM; tail += 1; }
    if (ly + 2 < bh && cloakMaskBuf[cur + CLOAK_SCRATCH_DIM] === 1) { cloakMaskBuf[cur + CLOAK_SCRATCH_DIM] = 2; cloakBfsQueue[tail] = cur + CLOAK_SCRATCH_DIM; tail += 1; }
  }
}

// 2-pass unified cloak silhouette rasterizer (1px #08070d perimeter + dark-rimmed cutout tear holes, colorBuf ONLY)
function renderClothChain(
  c: DualBufferCompositor, chain: SecondaryChainSnapshot, pal: ArchetypePalette, arch: SkeletonArchetypeId,
  facing: FacingDirection, hover: FloatingCasterSecondaryVisual, biomeRimHex: string, hitFlashHex: string | null,
  alpha: number, oxPx: number, oyPx: number, floorPxY: number,
): void {
  const count = Math.min(4, chain.nodeCount);
  if (count < 2) return;
  const isRobe = chain.role === 'caster_robe';
  const colors = fillRampAbgr(pal.secondaryCloth, biomeRimHex, hitFlashHex);
  const c0 = colors[0] ?? INK_ABGR; const c1 = colors[1] ?? INK_ABGR;
  const c2 = colors[2] ?? INK_ABGR; const c3 = colors[3] ?? INK_ABGR;
  const trimAbgr = arch === 'ColossalPinnacle' && !hitFlashHex ? hexToAbgr(pal.trimMetal.lit) : 0;
  const xy = chain.nodesXY; const floorLogicalY = (floorPxY - oyPx) / RENDER_SCALE;

  let minPx = 1e9; let maxPx = -1e9; let minPy = 1e9; let maxPy = -1e9;
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.min(count - 1, i);
    const rawY = xy[idx * 2 + 1] ?? floorLogicalY;
    const ly = isRobe && hover.active && hover.robeHemLiftProgress < 0.99 && idx >= 2
      ? rawY + (floorLogicalY - rawY) * (1 - hover.robeHemLiftProgress) * (idx === count - 1 ? 1 : 0.55)
      : rawY;
    const sx = toPx(xy[idx * 2] ?? 0) + oxPx;
    const sy = Math.min(floorPxY, toPx(Math.min(floorLogicalY, ly)) + oyPx);
    spineX[i] = sx; spineY[i] = sy;
    if (sx < minPx) minPx = sx; if (sx > maxPx) maxPx = sx;
    if (sy < minPy) minPy = sy; if (sy > maxPy) maxPy = sy;
  }

  const baseTop = (arch === 'ColossalPinnacle' ? 2.6 : arch === 'HeavyBrute' ? 1.9 : 1.45) * RENDER_SCALE;
  const hemTop = (arch === 'ColossalPinnacle' ? 5.6 : arch === 'HeavyBrute' ? 4.2 : isRobe ? 4.0 : 3.8) * RENDER_SCALE;
  const baseBot = (arch === 'ColossalPinnacle' ? 3.2 : arch === 'HeavyBrute' ? 2.4 : 1.8) * RENDER_SCALE;
  const hemBot = (arch === 'ColossalPinnacle' ? 7.2 : arch === 'HeavyBrute' ? 5.2 : isRobe ? 4.8 : 4.9) * RENDER_SCALE;
  const pad = Math.ceil(Math.max(hemTop, hemBot) + 4);
  const bx0 = Math.floor(minPx) - pad; const by0 = Math.floor(minPy) - pad;
  const bw = Math.min(CLOAK_SCRATCH_DIM, Math.max(4, Math.ceil(maxPx) + pad - bx0 + 1));
  const bh = Math.min(CLOAK_SCRATCH_DIM, Math.max(4, Math.ceil(maxPy) + pad - by0 + 1));

  for (let y = 0; y < bh; y += 1) {
    const row = y * CLOAK_SCRATCH_DIM;
    for (let x = 0; x < bw; x += 1) cloakMaskBuf[row + x] = 0;
  }

  const totalLen = Math.hypot(spineX[1]! - spineX[0]!, spineY[1]! - spineY[0]!)
    + Math.hypot(spineX[2]! - spineX[1]!, spineY[2]! - spineY[1]!)
    + Math.hypot(spineX[3]! - spineX[2]!, spineY[3]! - spineY[2]!);
  const uSteps = Math.max(14, Math.ceil(totalLen * 2.2));
  const wear: SecondaryWearState = chain.isTatteredSplitActive ? 'tattered' : chain.wearState;

  for (let s = 0; s <= uSteps; s += 1) {
    const u = s / uSteps;
    evalSpinePoint(u, ptScratch);
    evalSpinePoint(u > 0.96 ? u - 0.03 : Math.min(1, u + 0.03), ptNextScratch);
    const tx = u > 0.96 ? ptScratch.x - ptNextScratch.x : ptNextScratch.x - ptScratch.x;
    const ty = u > 0.96 ? ptScratch.y - ptNextScratch.y : ptNextScratch.y - ptScratch.y;
    const tMag = Math.hypot(tx, ty);
    let nx = tMag > 1e-4 ? -ty / tMag : -facing; let ny = tMag > 1e-4 ? tx / tMag : 0.2;
    if (nx * -facing + ny * 0.35 < 0) { nx = -nx; ny = -ny; }

    const flare = Math.pow(u, 0.82);
    const wTop = baseTop + (hemTop - baseTop) * flare; const wBot = baseBot + (hemBot - baseBot) * flare;
    const vSteps = Math.max(8, Math.ceil((wTop + wBot) * 2.1));
    for (let k = 0; k <= vSteps; k += 1) {
      const v = k / vSteps;
      if (wear !== 'complete' && (u > wearHemLimit(wear, v) || isInsideWearCutoutHole(wear, u, v))) continue;
      const off = -wTop + (wTop + wBot) * v;
      const lx = snapPx(ptScratch.x + nx * off) - bx0;
      const ly = Math.min(floorPxY, snapPx(ptScratch.y + ny * off)) - by0;
      if (lx < 1 || lx >= bw - 1 || ly < 1 || ly >= bh - 1) continue;
      const idx = ly * CLOAK_SCRATCH_DIM + lx;
      cloakMaskBuf[idx] = 1;
      let col = v < 0.24 ? c0 : v < 0.56 ? c1 : v < 0.82 ? c2 : c3;
      if (v > 0.44 && v < 0.54 && u > 0.22) col = c2;
      if (wear === 'complete' && trimAbgr !== 0 && u > 0.86) col = trimAbgr;
      cloakColorBuf[idx] = col;
    }
  }

  keepRootConnectedCloakMask(bw, bh, snapPx(spineX[0] ?? bx0) - bx0, snapPx(spineY[0] ?? by0) - by0);

  for (let ly = 0; ly < bh; ly += 1) {
    const py = by0 + ly;
    if (py > floorPxY) continue;
    const row = ly * CLOAK_SCRATCH_DIM;
    for (let lx = 0; lx < bw; lx += 1) {
      const idx = row + lx;
      if (cloakMaskBuf[idx] === 2) {
        plotClampedPixel(c, bx0 + lx, py, cloakColorBuf[idx] ?? c1, alpha, floorPxY);
      } else if (
        (lx > 0 && cloakMaskBuf[idx - 1] === 2) || (lx + 1 < bw && cloakMaskBuf[idx + 1] === 2) ||
        (ly > 0 && cloakMaskBuf[idx - CLOAK_SCRATCH_DIM] === 2) || (ly + 1 < bh && cloakMaskBuf[idx + CLOAK_SCRATCH_DIM] === 2)
      ) {
        plotClampedPixel(c, bx0 + lx, py, INK_ABGR, alpha, floorPxY);
      }
    }
  }
}

function drawClampedInkCapsule(
  c: DualBufferCompositor, axPx: number, ayPx: number, bxPx: number, byPx: number,
  raPx: number, rbPx: number, colors: Uint32Array, alpha: number, floorPxY: number,
): void {
  const c0 = colors[0] ?? INK_ABGR; const c1 = colors[1] ?? INK_ABGR;
  const c2 = colors[2] ?? INK_ABGR; const c3 = colors[3] ?? INK_ABGR;
  const steps = Math.max(2, Math.ceil(Math.hypot(bxPx - axPx, byPx - ayPx) * 1.45));
  for (let pass = 0; pass < 2; pass += 1) {
    const isInk = pass === 0;
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps;
      const cx = axPx + (bxPx - axPx) * u; const cy = Math.min(floorPxY, ayPx + (byPx - ayPx) * u);
      const rBase = Math.max(0.8, raPx + (rbPx - raPx) * u);
      const r = isInk ? rBase + 1.05 : rBase; const r2 = r * r;
      const x0 = Math.floor(cx - r); const x1 = Math.ceil(cx + r);
      const y0 = Math.floor(cy - r); const y1 = Math.min(floorPxY, Math.ceil(cy + r));
      for (let py = y0; py <= y1; py += 1) {
        const dy = py - cy;
        for (let px = x0; px <= x1; px += 1) {
          const dx = px - cx;
          if (dx * dx + dy * dy > r2) continue;
          if (isInk) plotClampedPixel(c, px, py, INK_ABGR, alpha, floorPxY);
          else {
            const norm = dy / Math.max(1, rBase);
            plotClampedPixel(c, px, py, norm < -0.35 ? c0 : norm < 0.2 ? c1 : norm < 0.65 ? c2 : c3, alpha, floorPxY);
          }
        }
      }
    }
  }
}

function drawClampedLineWithInk(
  c: DualBufferCompositor, axPx: number, ayPx: number, bxPx: number, byPx: number,
  coreAbgr: number, litAbgr: number, alpha: number, floorPxY: number,
): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(bxPx - axPx, byPx - ayPx) * 1.4));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps;
      const px = snapPx(axPx + (bxPx - axPx) * u); const py = Math.min(floorPxY, snapPx(ayPx + (byPx - ayPx) * u));
      if (pass === 0) {
        plotClampedPixel(c, px - 1, py, INK_ABGR, alpha, floorPxY); plotClampedPixel(c, px + 1, py, INK_ABGR, alpha, floorPxY);
        plotClampedPixel(c, px, py - 1, INK_ABGR, alpha, floorPxY); plotClampedPixel(c, px, py + 1, INK_ABGR, alpha, floorPxY);
      } else { plotClampedPixel(c, px, py, s % 2 === 0 ? litAbgr : coreAbgr, alpha, floorPxY); }
    }
  }
}

function renderRibbonChain(
  c: DualBufferCompositor, chain: SecondaryChainSnapshot, pal: ArchetypePalette, arch: SkeletonArchetypeId,
  biomeRimHex: string, hitFlashHex: string | null, alpha: number, oxPx: number, oyPx: number, floorPxY: number,
): void {
  const count = chain.nodeCount;
  if (count < 2) return;
  const isPlume = chain.role === 'helmet_plume';
  const useTrim = chain.role === 'front_sash' && (arch === 'ColossalPinnacle' || arch === 'FloatingCaster');
  const colors = fillRampAbgr(useTrim ? pal.trimMetal : pal.secondaryCloth, biomeRimHex, hitFlashHex);
  const rootR = (isPlume ? 2.0 : arch === 'ColossalPinnacle' ? 2.1 : 1.4) * RENDER_SCALE;
  const tipR = Math.max(0.8, (isPlume ? 0.72 : 0.82) * RENDER_SCALE);
  const xy = chain.nodesXY;
  for (let i = 1; i < count; i += 1) {
    const ax = toPx(xy[(i - 1) * 2] ?? 0) + oxPx; const ay = Math.min(floorPxY, toPx(xy[(i - 1) * 2 + 1] ?? 0) + oyPx);
    const bx = toPx(xy[i * 2] ?? 0) + oxPx; const by = Math.min(floorPxY, toPx(xy[i * 2 + 1] ?? 0) + oyPx);
    drawClampedInkCapsule(c, ax, ay, bx, by, rootR + (tipR - rootR) * ((i - 1) / (count - 1)), rootR + (tipR - rootR) * (i / (count - 1)), colors, alpha, floorPxY);
  }
}

export function renderPendulumChain(
  c: DualBufferCompositor, chain: SecondaryChainSnapshot, pal: ArchetypePalette, arch: SkeletonArchetypeId,
  biomeRimHex: string, hitFlashHex: string | null, alpha: number, oxPx: number, oyPx: number, floorPxY: number,
): void {
  const count = chain.nodeCount;
  if (count < 1) return;
  const colors = fillRampAbgr(arch === 'ClockworkConstruct' ? pal.primaryArmor : pal.trimMetal, biomeRimHex, hitFlashHex);
  const xy = chain.nodesXY;
  let prevX = toPx(chain.anchorX) + oxPx; let prevY = Math.min(floorPxY, toPx(chain.anchorY) + oyPx);
  for (let i = 0; i < count; i += 1) {
    const nx = toPx(xy[i * 2] ?? chain.anchorX) + oxPx; const ny = Math.min(floorPxY, toPx(xy[i * 2 + 1] ?? chain.anchorY) + oyPx);
    drawClampedLineWithInk(c, prevX, prevY, nx, ny, colors[1] ?? INK_ABGR, colors[0] ?? INK_ABGR, alpha, floorPxY);
    prevX = nx; prevY = ny;
  }
  const bobR = (arch === 'ColossalPinnacle' ? 2.4 : 1.9) * RENDER_SCALE;
  drawClampedInkCapsule(c, prevX, prevY, prevX, Math.min(floorPxY, prevY + 1), bobR, bobR * 0.9, colors, alpha, floorPxY);
}

function renderFighterGroundWake(
  c: DualBufferCompositor, sec: FighterSecondaryMotionSnapshot, ctx: SecondaryRenderFighterContext,
  microStepCount: number, oxPx: number, floorPxY: number,
): void {
  if (ctx.isFallen || !sec.hover.active || sec.hover.groundWakeIntensity <= 0.04) return;
  const intensity = clamp01(sec.hover.groundWakeIntensity);
  const basePx = toPx(ctx.frame.rootX + sec.hover.groundWakeOffsetPx) + oxPx;
  const spread = toSize(7 + intensity * 6, 4);
  for (let i = 0; i < 6; i += 1) {
    const side = i % 2 === 0 ? -1 : 1; const tier = (i >> 1) + 1;
    const px = snapPx(basePx + side * (spread * (0.45 + tier * 0.25) + Math.sin(microStepCount * 0.08 + i * 1.3) * 2));
    const py = Math.min(floorPxY, floorPxY - tier);
    const col = tier === 1 ? WAKE_DUST_LIGHT : tier === 2 ? WAKE_DUST_MID : WAKE_DUST_DARK;
    const a = intensity * (tier === 1 ? 0.65 : tier === 2 ? 0.5 : 0.36);
    plotClampedPixel(c, px, py, col, a, floorPxY);
    if (tier <= 2) plotClampedPixel(c, px + side, py, col, a * 0.65, floorPxY);
  }
  if (sec.hover.reignitionActive || sec.hover.palmPulseActive) {
    const rp = clamp01(sec.hover.palmPulseActive ? sec.hover.palmPulseProgress : sec.hover.reignitionProgress);
    const fade = clamp01(1 - rp); const ringRx = toSize(6 + rp * 11, 4);
    for (let i = 0; i < 20; i += 1) {
      const ang = (i / 20) * Math.PI * 2;
      plotClampedPixel(c, snapPx(basePx + Math.cos(ang) * ringRx), Math.min(floorPxY, snapPx(floorPxY - 1 + Math.sin(ang) * 2.2)), i % 3 === 0 ? REIGNITE_CORE : REIGNITE_CYAN, 0.78 * fade, floorPxY);
    }
  }
}

export function renderSecondaryGroundWake(
  compositor: DualBufferCompositor, secondary: SecondaryMotionSceneSnapshot | null | undefined,
  attacker: SecondaryRenderFighterContext, defender: SecondaryRenderFighterContext, ox = 0, oy = 0,
): void {
  if (!secondary || !secondary.ambientPhysics) return;
  const oxPx = toPx(ox); const floorPxY = INTERNAL_FLOOR_Y + toPx(oy);
  renderFighterGroundWake(compositor, secondary.defender, defender, secondary.microStepCount, oxPx, floorPxY);
  renderFighterGroundWake(compositor, secondary.attacker, attacker, secondary.microStepCount, oxPx, floorPxY);
}

export function computeSteppedMotionEchoOffsetPx(echo: SteppedMotionBlurEcho): { readonly dx: number; readonly dy: number } {
  const sx = echo.offsetX === 0 ? 0 : echo.offsetX < 0 ? -1 : 1;
  const magX = echo.offsetX === 0 ? 0 : Math.min(4, Math.max(3, Math.abs(echo.offsetX) * 2));
  return { dx: sx * magX, dy: Math.max(-2, Math.min(2, snapPx(echo.offsetY))) };
}

function renderFighterMotionBlur(
  c: DualBufferCompositor, sec: FighterSecondaryMotionSnapshot, ctx: SecondaryRenderFighterContext,
  biomeRimHex: string, ox: number, oy: number,
): void {
  if (ctx.isFallen || sec.motionBlur.echoCount <= 0) return;
  for (let eIdx = sec.motionBlur.echoCount - 1; eIdx >= 0; eIdx -= 1) {
    const echo = sec.motionBlur.echoes[eIdx];
    if (!echo || echo.alpha <= 0.02) continue;
    const { dx, dy } = computeSteppedMotionEchoOffsetPx(echo);
    if (echo.isDarkTrailingEdge) {
      renderSolvedSkeleton(c, ctx.frame, {
        biomeRimHex, offsetX: ox + dx + (dx < 0 ? -1 : dx > 0 ? 1 : 0), offsetY: oy + dy,
        ghostTintHex: MOTION_ECHO_RIM_HEX, ghostAlpha: Math.min(0.48, echo.alpha * 1.45),
        skipContactShadow: true, skipBackCape: true, emitCharacterGlow: false,
      });
    }
    renderSolvedSkeleton(c, ctx.frame, {
      biomeRimHex, offsetX: ox + dx, offsetY: oy + dy,
      ghostTintHex: echo.isDarkTrailingEdge ? MOTION_ECHO_CORE_HEX : '#334155',
      ghostAlpha: Math.min(0.58, echo.alpha * 1.75),
      skipContactShadow: true, skipBackCape: true, emitCharacterGlow: false,
    });
  }
}

// Q57C: tight velocity-gated stepped integer pixel echoes (colorBuf ONLY, 0 GPU blur, 0 lightBuf bloat)
export function renderSecondaryMotionBlur(
  compositor: DualBufferCompositor, secondary: SecondaryMotionSceneSnapshot | null | undefined,
  attacker: SecondaryRenderFighterContext, defender: SecondaryRenderFighterContext, biomeRimHex: string, ox = 0, oy = 0,
): void {
  if (!secondary || !secondary.ambientPhysics) return;
  renderFighterMotionBlur(compositor, secondary.defender, defender, biomeRimHex, ox, oy);
  renderFighterMotionBlur(compositor, secondary.attacker, attacker, biomeRimHex, ox, oy);
}

export function renderSecondaryBackLayer(
  compositor: DualBufferCompositor, sec: FighterSecondaryMotionSnapshot,
  fighter: SecondaryRenderFighterContext, biomeRimHex: string, ox = 0, oy = 0,
): void {
  const alpha = fighter.renderAlpha ?? 1;
  if (alpha <= 0.02) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy); const floorPxY = INTERNAL_FLOOR_Y + oyPx;
  const pal = fighter.frame.archetype.palette;
  for (let i = 0; i < sec.chains.length; i += 1) {
    const ch = sec.chains[i];
    if (!ch) continue;
    if (ch.zLayer === 'back_cape' && ch.kind === 'cloth') {
      renderClothChain(compositor, ch, pal, sec.archetypeId, sec.facing, sec.hover, biomeRimHex, fighter.hitFlashHex, alpha, oxPx, oyPx, floorPxY);
    } else if (ch.role === 'helmet_plume' || ch.role === 'cowl_tail') {
      renderRibbonChain(compositor, ch, pal, sec.archetypeId, biomeRimHex, fighter.hitFlashHex, alpha, oxPx, oyPx, floorPxY);
    }
  }
}

export function renderSecondaryFrontLayer(
  compositor: DualBufferCompositor, sec: FighterSecondaryMotionSnapshot,
  fighter: SecondaryRenderFighterContext, biomeRimHex: string, ox = 0, oy = 0,
): void {
  const alpha = fighter.renderAlpha ?? 1;
  if (alpha <= 0.02) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy); const floorPxY = INTERNAL_FLOOR_Y + oyPx;
  const pal = fighter.frame.archetype.palette;
  for (let i = 0; i < sec.chains.length; i += 1) {
    const ch = sec.chains[i];
    if (!ch) continue;
    if (ch.role === 'front_sash') renderRibbonChain(compositor, ch, pal, sec.archetypeId, biomeRimHex, fighter.hitFlashHex, alpha, oxPx, oyPx, floorPxY);
    else if (ch.kind === 'pendulum') renderPendulumChain(compositor, ch, pal, sec.archetypeId, biomeRimHex, fighter.hitFlashHex, alpha, oxPx, oyPx, floorPxY);
  }
  if (sec.hover.active && (sec.hover.palmPulseActive || sec.hover.reignitionActive) && !fighter.isFallen) {
    const p = clamp01(sec.hover.palmPulseActive ? sec.hover.palmPulseProgress : sec.hover.reignitionProgress);
    const fade = clamp01(1 - p * 0.9);
    if (fade <= 0.05) return;
    drawCasterPalmPulse(compositor, fighter.frame.sockets.hand_main.x, fighter.frame.sockets.hand_main.y, p, fade, oxPx, oyPx, floorPxY);
    drawCasterPalmPulse(compositor, fighter.frame.sockets.hand_off.x, fighter.frame.sockets.hand_off.y, p, fade, oxPx, oyPx, floorPxY);
  }
}

function drawCasterPalmPulse(
  c: DualBufferCompositor, handX: number, handY: number, p: number, fade: number,
  oxPx: number, oyPx: number, floorPxY: number,
): void {
  const hx = toPx(handX) + oxPx; const hy = Math.min(floorPxY, toPx(handY + 2.5) + oyPx);
  const r = Math.max(3, (3.2 + p * 4.5) * RENDER_SCALE);
  for (let k = 0; k < 14; k += 1) {
    const a = (k / 14) * Math.PI * 2;
    const px = snapPx(hx + Math.cos(a) * r); const py = Math.min(floorPxY, snapPx(hy + Math.sin(a) * (r * 0.42)));
    plotClampedPixel(c, px, py + 1, INK_ABGR, fade * 0.85, floorPxY);
    plotClampedPixel(c, px, py, k % 3 === 0 ? REIGNITE_CORE : k % 2 === 0 ? REIGNITE_CYAN : REIGNITE_DEEP, fade, floorPxY);
  }
  c.drawQuantizedGlow(hx, hy, toSize(6 + p * 3), '#3fd2e8', 0.34 * fade, 2);
}
