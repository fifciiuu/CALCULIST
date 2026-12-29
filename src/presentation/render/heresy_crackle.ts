import {
  type DualBufferCompositor, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx,
} from './compositor.ts';
import type { FacingDirection } from './skeleton_types.ts';

export type HeresyVisualTier = 'none' | 'heresy' | 'arch_heresy';
export type HeresyCrackleMode = 'local' | 'radial';
export type HeresyCrackleStage = 'inactive' | 'pilot' | 'escalating' | 'peak' | 'decay';

export const OBSIDIAN_CRIMSON_PALETTE = {
  voidCoreHex: '#08070d',
  voidDeepHex: '#0d0910',
  backGlowDeepHex: '#450a0a',
  backGlowMidHex: '#7f1d1d',
  backGlowBrightHex: '#b91c1c',
  rimElectricHex: '#ff172b',
  rimArchHex: '#ff0028',
  hotTipHex: '#fff1f2',
} as const;

export const OBSIDIAN_CRIMSON_ABGR = {
  voidCore: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.voidCoreHex),
  voidDeep: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.voidDeepHex),
  backGlowDeep: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.backGlowDeepHex),
  backGlowMid: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.backGlowMidHex),
  backGlowBright: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex),
  rimElectric: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.rimElectricHex),
  rimArch: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.rimArchHex),
  hotTip: hexToAbgr(OBSIDIAN_CRIMSON_PALETTE.hotTipHex),
} as const;

export interface HeresyCrackleEnvelope {
  readonly stage: HeresyCrackleStage;
  readonly u: number;
  readonly alpha: number;
  readonly reachScale: number;
  readonly forkScale: number;
  readonly segCountOverride: number;
  readonly branchEnabled: boolean;
  readonly rimBloomScale: number;
  readonly sparkOnly: boolean;
  readonly sparkCount: number;
}

export interface HeresyArcCrackleParams {
  readonly mode: HeresyCrackleMode; readonly originX: number; readonly originY: number;
  readonly targetX?: number | undefined; readonly targetY?: number | undefined;
  readonly radiusPx?: number | undefined; readonly tier: HeresyVisualTier;
  readonly seed: number; readonly simTimeMs?: number | undefined;
  readonly lifeProgress?: number | undefined;
  readonly forkCount?: number | undefined; readonly alpha?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly clampAboveFloor?: boolean | undefined;
}

export interface HeresyCrackleSamplePoint {
  readonly x: number; readonly y: number; readonly isHotVertex: boolean; readonly forkIndex: number;
}

export const HERESY_CRACKLE_CADENCE_MS = 40;
export const HERESY_CRACKLE_PILOT_END_U = 0.22;
export const HERESY_CRACKLE_ESCALATE_END_U = 0.48;
export const HERESY_CRACKLE_PEAK_END_U = 0.76;
export const HERESY_CRACKLE_MIN_ORIGIN_SEP_PX = 5.5;

const MAX_BOLT_PTS = 8;
const boltX = new Float32Array(MAX_BOLT_PTS);
const boltY = new Float32Array(MAX_BOLT_PTS);
const branchX = new Float32Array(4);
const branchY = new Float32Array(4);
const originScratchX = new Float32Array(4);
const originScratchY = new Float32Array(4);

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function mixHash32(h: number): number {
  let x = h | 0;
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

function hashFloat01(seed: number, saltA: number, saltB: number): number {
  return mixHash32((seed | 0) ^ Math.imul((saltA + 1) | 0, 0x9e3779b1) ^ Math.imul((saltB + 1) | 0, 0x7f4a7c15)) / 4294967296;
}

export function isHeresyActive(tier: HeresyVisualTier | null | undefined): boolean {
  return tier === 'heresy' || tier === 'arch_heresy';
}

export function resolveHeresyRimHex(tier: HeresyVisualTier): string {
  return tier === 'arch_heresy' ? OBSIDIAN_CRIMSON_PALETTE.rimArchHex : OBSIDIAN_CRIMSON_PALETTE.rimElectricHex;
}

export function resolveHeresyRimAbgr(tier: HeresyVisualTier): number {
  return tier === 'arch_heresy' ? OBSIDIAN_CRIMSON_ABGR.rimArch : OBSIDIAN_CRIMSON_ABGR.rimElectric;
}

export function drawObsidianHotTipGlow(
  compositor: DualBufferCompositor, px: number, py: number, intensity = 0.65, radiusPx = 2, maxPxY?: number,
): void {
  const safeInt = clamp01(intensity);
  if (safeInt <= 0.01) return;
  const scx = snapPx(px); const scy = snapPx(py);
  const r = Math.max(1, Math.min(3, snapPx(radiusPx))); const r2 = r * r;
  const yLimit = maxPxY ?? Number.POSITIVE_INFINITY;
  for (let dy = -r; dy <= r; dy += 1) {
    const ty = scy + dy;
    if (ty > yLimit) continue;
    for (let dx = -r; dx <= r; dx += 1) {
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) compositor.addLightPixel(scx + dx, ty, 255, 241, 242, (d2 === 0 ? 1 : 0.38) * safeInt);
    }
  }
}

export function evaluateHeresyCrackleEnvelope(
  lifeProgress: number | undefined,
  tier: HeresyVisualTier = 'heresy',
): HeresyCrackleEnvelope {
  const rawU = lifeProgress === undefined ? 0.6 : Number.isFinite(lifeProgress) ? lifeProgress : 0;
  if (rawU <= 0 || rawU >= 1) {
    return {
      stage: 'inactive', u: clamp01(rawU), alpha: 0, reachScale: 0, forkScale: 0,
      segCountOverride: 0, branchEnabled: false, rimBloomScale: 0, sparkOnly: true, sparkCount: 0,
    };
  }
  const isArch = tier === 'arch_heresy';
  if (rawU <= HERESY_CRACKLE_PILOT_END_U) {
    const t = rawU / HERESY_CRACKLE_PILOT_END_U;
    return {
      stage: 'pilot', u: rawU, alpha: 0.72 * Math.pow(t, 0.52), reachScale: 0.2 + 0.16 * t,
      forkScale: 0.5, segCountOverride: 1, branchEnabled: false, rimBloomScale: 0.32 * t,
      sparkOnly: true, sparkCount: isArch ? 3 : 2,
    };
  }
  if (rawU <= HERESY_CRACKLE_ESCALATE_END_U) {
    const t = (rawU - HERESY_CRACKLE_PILOT_END_U) / (HERESY_CRACKLE_ESCALATE_END_U - HERESY_CRACKLE_PILOT_END_U);
    return {
      stage: 'escalating', u: rawU, alpha: 0.74 + 0.26 * t, reachScale: 0.5 + 0.28 * t,
      forkScale: 0.65 + 0.3 * t, segCountOverride: isArch ? 3 : 2, branchEnabled: false,
      rimBloomScale: 0.48 + 0.32 * t, sparkOnly: false, sparkCount: 0,
    };
  }
  if (rawU <= HERESY_CRACKLE_PEAK_END_U) {
    return {
      stage: 'peak', u: rawU, alpha: 1, reachScale: 1, forkScale: 1,
      segCountOverride: 0, branchEnabled: isArch, rimBloomScale: isArch ? 1.05 : 0.92,
      sparkOnly: false, sparkCount: 0,
    };
  }
  const t = (rawU - HERESY_CRACKLE_PEAK_END_U) / (1 - HERESY_CRACKLE_PEAK_END_U);
  return {
    stage: 'decay', u: rawU, alpha: Math.pow(1 - t, 1.05) * 0.84, reachScale: 0.38 * (1 - t * 0.5),
    forkScale: 0.5, segCountOverride: 1, branchEnabled: false, rimBloomScale: 0.32 * (1 - t),
    sparkOnly: true, sparkCount: isArch ? 2 : 2,
  };
}

export function computeActionCrackleLifeProgress(
  elapsedMs: number, durationMs: number, windupMs = 0, activeMs = 0,
): number {
  const safeDur = Math.max(1, Number.isFinite(durationMs) ? durationMs : 1);
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  if (elapsedMs >= safeDur) return 1;
  const wEnd = Math.min(safeDur * 0.35, Math.max(120, windupMs > 0 ? windupMs : safeDur * 0.16));
  const aEnd = Math.min(safeDur - 80, Math.max(wEnd + 140, windupMs + (activeMs > 0 ? activeMs : safeDur * 0.6)));
  if (elapsedMs < wEnd) {
    const wu = elapsedMs / Math.max(1, wEnd);
    return wu < 0.55
      ? 0.02 + (wu / 0.55) * (HERESY_CRACKLE_PILOT_END_U - 0.02)
      : HERESY_CRACKLE_PILOT_END_U + ((wu - 0.55) / 0.45) * (HERESY_CRACKLE_ESCALATE_END_U - HERESY_CRACKLE_PILOT_END_U);
  }
  if (elapsedMs < aEnd) {
    const au = (elapsedMs - wEnd) / Math.max(1, aEnd - wEnd);
    return 0.62 + 0.11 * Math.sin(au * Math.PI * 3);
  }
  const ru = clamp01((elapsedMs - aEnd) / Math.max(1, safeDur - aEnd));
  return HERESY_CRACKLE_PEAK_END_U + ru * (1 - HERESY_CRACKLE_PEAK_END_U);
}

// Deterministic 40ms staccato flash/dark duty cycle: cycles 1 & 3 are clean dark-off gaps
function resolveFlickerBucket(
  seed: number, simTimeMs: number | undefined, maxCount: number, isArch: boolean,
): { readonly activeCount: number; readonly bucket: number; readonly baseSeed: number; readonly slotOffset: number } {
  const hasTime = simTimeMs !== undefined && Number.isFinite(simTimeMs);
  const bucket = hasTime ? Math.floor(Math.max(0, simTimeMs) / HERESY_CRACKLE_CADENCE_MS) : 0;
  const phase = hasTime ? mixHash32(seed) & 3 : 0;
  const cycle = (bucket + phase) & 3;
  const baseSeed = mixHash32((seed | 0) ^ Math.imul(bucket + 1, 0x9e3779b1));
  if (cycle === 1 || cycle === 3) {
    return { activeCount: 0, bucket, baseSeed, slotOffset: 0 };
  }
  const cap = Math.max(1, Math.min(isArch ? 3 : 2, maxCount));
  const activeCount = cycle === 0 ? cap : Math.max(1, cap - 1);
  return { activeCount, bucket, baseSeed, slotOffset: cycle === 2 ? 1 : 0 };
}

function computeDisconnectedOrigin(
  params: HeresyArcCrackleParams, f: number, activeCount: number, slotOffset: number,
  bucket: number, baseSeed: number, oxPx: number, oyPx: number, maxY: number, scaleToPx: boolean,
  ringScale = 1,
): { readonly ax: number; readonly ay: number; readonly dirAng: number } {
  const scale = scaleToPx ? RENDER_SCALE : 1;
  const minSep = HERESY_CRACKLE_MIN_ORIGIN_SEP_PX * scale;
  const rawOx = Number.isFinite(params.originX) ? params.originX : 0;
  const rawOy = Number.isFinite(params.originY) ? params.originY : 0;
  const sx0 = scaleToPx ? toPx(rawOx) + oxPx : rawOx;
  const sy0 = Math.min(maxY, scaleToPx ? toPx(rawOy) + oyPx : rawOy);
  const hasTarget = params.targetX !== undefined && params.targetY !== undefined;
  const baseRadius = Math.max(5.5, Number.isFinite(params.radiusPx ?? 14) ? (params.radiusPx ?? 14) : 14);
  const slotId = f + slotOffset;

  let ax: number; let ay: number; let dirAng: number;
  if (hasTarget) {
    const tx = scaleToPx ? toPx(Number.isFinite(params.targetX!) ? params.targetX! : rawOx) + oxPx : (Number.isFinite(params.targetX!) ? params.targetX! : rawOx);
    const ty = scaleToPx ? toPx(Number.isFinite(params.targetY!) ? params.targetY! : rawOy) + oyPx : (Number.isFinite(params.targetY!) ? params.targetY! : rawOy);
    const dxT = tx - sx0; const dyT = ty - sy0;
    const segLen = Math.hypot(dxT, dyT);
    const utx = segLen > 1 ? dxT / segLen : 1;
    const uty = segLen > 1 ? dyT / segLen : 0;
    const unx = -uty; const uny = utx;
    const rA = hashFloat01(baseSeed, slotId, 31);
    const rP = hashFloat01(baseSeed, slotId, 32);
    const along = activeCount === 1
      ? 0.24 + rA * 0.52
      : activeCount === 2
        ? (f === 0 ? 0.1 + rA * 0.14 : 0.72 + rA * 0.18)
        : (f === 0 ? 0.06 + rA * 0.1 : f === 1 ? 0.44 + rA * 0.12 : 0.8 + rA * 0.12);
    const side = slotId % 2 === 0 ? 1 : -1;
    const perpDist = (3.4 + rP * 2.2) * scale;
    ax = sx0 + dxT * along + unx * side * perpDist;
    ay = Math.min(maxY, sy0 + dyT * along + uny * side * perpDist);
    dirAng = Math.atan2(uty, utx) + side * (0.45 + (hashFloat01(baseSeed, slotId, 35) - 0.5) * 0.8);
  } else {
    const sector = ((f + (slotOffset * 0.5)) / Math.max(1, activeCount)) * Math.PI * 2;
    const baseAng = sector + bucket * 1.17 + (hashFloat01(baseSeed, slotId, 3) - 0.5) * 0.45;
    const minRing = ringScale < 0.7 ? 2.9 : HERESY_CRACKLE_MIN_ORIGIN_SEP_PX;
    const rawR = minRing + hashFloat01(baseSeed, slotId, 4) * (3.8 * ringScale);
    const ringR = Math.max(minRing, Math.min(baseRadius * 0.62 * ringScale, rawR)) * scale;
    ax = sx0 + Math.cos(baseAng) * ringR;
    ay = Math.min(maxY, sy0 + Math.sin(baseAng) * ringR);
    dirAng = baseAng + (hashFloat01(baseSeed, slotId, 35) - 0.5) * 0.75;
  }

  for (let pass = 0; pass < 2; pass += 1) {
    for (let p = 0; p < f; p += 1) {
      const px = originScratchX[p] ?? 0; const py = originScratchY[p] ?? 0;
      const ddx = ax - px; const ddy = ay - py;
      const d = Math.hypot(ddx, ddy);
      if (d < minSep) {
        const push = minSep - d + 0.8 * scale;
        const ux = d > 0.05 ? ddx / d : (f % 2 === 0 ? 1 : -1);
        const uy = d > 0.05 ? ddy / d : -0.35;
        ax += ux * push;
        ay = Math.min(maxY, ay + uy * push);
        if (Math.hypot(ax - px, ay - py) < minSep) {
          ax = px + (ax >= px ? 1 : -1) * (minSep + 0.5 * scale);
        }
      }
    }
  }
  originScratchX[f] = ax;
  originScratchY[f] = ay;
  return { ax, ay, dirAng };
}

function buildSparkSegment(
  params: HeresyArcCrackleParams, f: number, activeCount: number, slotOffset: number,
  bucket: number, baseSeed: number, env: HeresyCrackleEnvelope,
  oxPx: number, oyPx: number, maxY: number, scaleToPx: boolean,
): void {
  const { ax, ay, dirAng } = computeDisconnectedOrigin(
    params, f, activeCount, slotOffset, bucket, baseSeed, oxPx, oyPx, maxY, scaleToPx,
    env.stage === 'pilot' ? 0.52 : 0.72,
  );
  const isDecay = env.stage === 'decay';
  const decayT = isDecay ? (env.u - HERESY_CRACKLE_PEAK_END_U) / (1 - HERESY_CRACKLE_PEAK_END_U) : 0;
  const tickNativePx = isDecay
    ? (2.6 + hashFloat01(baseSeed, f, 36) * 1.8) * (1 - decayT * 0.4)
    : 2.6 + hashFloat01(baseSeed, f, 36) * 1.6;
  const tickLen = scaleToPx ? tickNativePx : tickNativePx / RENDER_SCALE;
  boltX[0] = scaleToPx ? snapPx(ax) : ax;
  boltY[0] = Math.min(maxY, scaleToPx ? snapPx(ay) : ay);
  boltX[1] = scaleToPx ? snapPx(ax + Math.cos(dirAng) * tickLen) : ax + Math.cos(dirAng) * tickLen;
  boltY[1] = Math.min(maxY, scaleToPx ? snapPx(ay + Math.sin(dirAng) * tickLen) : ay + Math.sin(dirAng) * tickLen);
}

function buildCrackleFork(
  params: HeresyArcCrackleParams, f: number, activeCount: number, slotOffset: number,
  segCount: number, bucket: number, baseSeed: number, isArch: boolean, reachScale: number,
  oxPx: number, oyPx: number, maxY: number, scaleToPx: boolean,
): { readonly dist: number; readonly dx: number; readonly dy: number } {
  const { ax, ay, dirAng } = computeDisconnectedOrigin(
    params, f, activeCount, slotOffset, bucket, baseSeed, oxPx, oyPx, maxY, scaleToPx,
    0.72 + 0.28 * reachScale,
  );
  const scale = scaleToPx ? RENDER_SCALE : 1;
  const baseRadius = Math.max(5, Number.isFinite(params.radiusPx ?? 14) ? (params.radiusPx ?? 14) : 14);
  const maxLen = Math.min(baseRadius * 0.68, isArch ? 12.5 : 10.5);
  const len = (5.5 + hashFloat01(baseSeed, f + slotOffset, 5) * Math.max(1.5, maxLen - 5.5)) * reachScale * scale;
  const ex = ax + Math.cos(dirAng) * len;
  const ey = Math.min(maxY, ay + Math.sin(dirAng) * len);
  const dx = ex - ax; const dy = ey - ay; const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / dist; const ny = dx / dist;
  const jagAmp = Math.min((scaleToPx ? 5.5 : 4.2) * reachScale, dist * (isArch ? 0.28 : 0.24));
  for (let s = 0; s <= segCount; s += 1) {
    const u = s / segCount;
    const envSin = s === 0 || s === segCount ? 0 : Math.sin(u * Math.PI);
    const jitter = (hashFloat01(baseSeed, (f + slotOffset) * 17 + s, 9) - 0.5) * 2 * jagAmp * envSin;
    boltX[s] = scaleToPx ? snapPx(ax + dx * u + nx * jitter) : ax + dx * u + nx * jitter;
    const py = scaleToPx ? snapPx(ay + dy * u + ny * jitter) : ay + dy * u + ny * jitter;
    boltY[s] = py > maxY ? maxY : py;
  }
  return { dist, dx, dy };
}

export function sampleHeresyArcCrackle(params: HeresyArcCrackleParams, outPoints?: HeresyCrackleSamplePoint[]): number {
  if (!isHeresyActive(params.tier)) return 0;
  const env = evaluateHeresyCrackleEnvelope(params.lifeProgress, params.tier);
  if (env.stage === 'inactive' || env.alpha <= 0.02) return 0;
  const isArch = params.tier === 'arch_heresy';
  const maxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y / RENDER_SCALE : 270;

  if (env.sparkOnly) {
    const fl = resolveFlickerBucket(params.seed, params.simTimeMs, env.sparkCount, isArch);
    if (fl.activeCount === 0) return 0;
    let total = 0;
    for (let f = 0; f < fl.activeCount; f += 1) {
      buildSparkSegment(params, f, fl.activeCount, fl.slotOffset, fl.bucket, fl.baseSeed, env, 0, 0, maxY, false);
      if (outPoints) {
        outPoints.push({ x: boltX[0]!, y: boltY[0]!, isHotVertex: env.stage === 'pilot', forkIndex: f });
        outPoints.push({ x: boltX[1]!, y: boltY[1]!, isHotVertex: true, forkIndex: f });
      }
      total += 2;
    }
    return total;
  }

  const rawMax = Math.max(1, Math.min(isArch ? 3 : 2, params.forkCount ?? (isArch ? 3 : 2)));
  const scaledMax = Math.max(1, Math.min(rawMax, Math.ceil(rawMax * env.forkScale)));
  const fl = resolveFlickerBucket(params.seed, params.simTimeMs, scaledMax, isArch);
  if (fl.activeCount === 0) return 0;
  const fullSegs = isArch ? 4 : 3;
  const segCount = env.segCountOverride > 0 ? Math.min(fullSegs, env.segCountOverride) : fullSegs;
  let total = 0;
  for (let f = 0; f < fl.activeCount; f += 1) {
    buildCrackleFork(params, f, fl.activeCount, fl.slotOffset, segCount, fl.bucket, fl.baseSeed, isArch, env.reachScale, 0, 0, maxY, false);
    for (let s = 0; s <= segCount; s += 1) {
      if (outPoints) outPoints.push({ x: boltX[s]!, y: boltY[s]!, isHotVertex: s === segCount, forkIndex: f });
      total += 1;
    }
  }
  return total;
}

export function renderHeresyArcCrackle(compositor: DualBufferCompositor, params: HeresyArcCrackleParams): number {
  if (!isHeresyActive(params.tier)) return 0;
  const env = evaluateHeresyCrackleEnvelope(params.lifeProgress, params.tier);
  const alpha = clamp01((params.alpha ?? 1) * env.alpha);
  if (env.stage === 'inactive' || alpha <= 0.03) return 0;
  const isArch = params.tier === 'arch_heresy';
  const oxPx = toPx(params.offsetX ?? 0); const oyPx = toPx(params.offsetY ?? 0);
  const maxPxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y + oyPx : compositor.bufferOriginY + compositor.height - 1;
  const rimAbgr = resolveHeresyRimAbgr(params.tier);
  const cg = isArch ? 0 : 23; const cb = isArch ? 40 : 43;

  if (env.sparkOnly) {
    const fl = resolveFlickerBucket(params.seed, params.simTimeMs, env.sparkCount, isArch);
    if (fl.activeCount === 0) return 0;
    const isPilot = env.stage === 'pilot';
    let drawn = 0;
    for (let f = 0; f < fl.activeCount; f += 1) {
      buildSparkSegment(params, f, fl.activeCount, fl.slotOffset, fl.bucket, fl.baseSeed, env, oxPx, oyPx, maxPxY, true);
      const ax = boltX[0]!; const ay = boltY[0]!; const bx = boltX[1]!; const by = boltY[1]!;
      compositor.drawLineAlpha(ax, Math.min(maxPxY, ay + 1), bx, Math.min(maxPxY, by + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.9);
      compositor.drawLineAlpha(ax, ay, bx, by, isPilot || f % 2 === 0 ? rimAbgr : OBSIDIAN_CRIMSON_ABGR.backGlowBright, alpha);
      const hotX = isPilot ? ax : bx; const hotY = isPilot ? ay : by;
      compositor.blendPixel(hotX, hotY, OBSIDIAN_CRIMSON_ABGR.hotTip, Math.min(1, alpha * 0.96));
      compositor.addLightPixel(hotX, hotY, 255, cg, cb, (isPilot ? 0.4 : 0.34) * alpha);
      drawn += 1;
    }
    return drawn;
  }

  const rawMax = Math.max(1, Math.min(isArch ? 3 : 2, params.forkCount ?? (isArch ? 3 : 2)));
  const scaledMax = Math.max(1, Math.min(rawMax, Math.ceil(rawMax * env.forkScale)));
  const fl = resolveFlickerBucket(params.seed, params.simTimeMs, scaledMax, isArch);
  if (fl.activeCount === 0) return 0;
  const fullSegs = isArch ? 4 : 3;
  const segCount = env.segCountOverride > 0 ? Math.min(fullSegs, env.segCountOverride) : fullSegs;
  const lightW = Math.min(0.48, (isArch ? 0.44 : 0.36) * alpha * env.rimBloomScale);
  const vertexHotAlpha = env.stage === 'peak' ? alpha : alpha * 0.82;
  let segmentsDrawn = 0;

  for (let f = 0; f < fl.activeCount; f += 1) {
    const { dist, dx, dy } = buildCrackleFork(
      params, f, fl.activeCount, fl.slotOffset, segCount, fl.bucket, fl.baseSeed, isArch, env.reachScale, oxPx, oyPx, maxPxY, true,
    );
    for (let s = 0; s < segCount; s += 1) {
      const ax = boltX[s]!; const ay = boltY[s]!; const bx = boltX[s + 1]!; const by = boltY[s + 1]!;
      compositor.drawLineAlpha(ax, Math.min(maxPxY, ay + 1), bx, Math.min(maxPxY, by + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.9);
      compositor.drawLineAlpha(ax, ay, bx, by, rimAbgr, alpha);
      compositor.addLightPixel(snapPx((ax + bx) * 0.5), Math.min(maxPxY, snapPx((ay + by) * 0.5)), 255, cg, cb, lightW);
      segmentsDrawn += 1;
    }
    const endX = boltX[segCount]!; const endY = boltY[segCount]!;
    compositor.blendPixel(endX, endY, OBSIDIAN_CRIMSON_ABGR.hotTip, vertexHotAlpha);
    compositor.addLightPixel(endX, endY, 255, 241, 242, Math.min(0.46, 0.42 * vertexHotAlpha));
    if (env.branchEnabled && segCount >= 3 && isArch && f === 0) {
      const midIdx = segCount >> 1; const b0x = boltX[midIdx]!; const b0y = boltY[midIdx]!;
      const bLen = dist * 0.24;
      const bAng = Math.atan2(dy, dx) + (fl.bucket % 2 === 0 ? 0.65 : -0.65);
      branchX[0] = b0x; branchY[0] = b0y;
      branchX[1] = snapPx(b0x + Math.cos(bAng) * bLen);
      branchY[1] = Math.min(maxPxY, snapPx(b0y + Math.sin(bAng) * bLen));
      compositor.drawLineAlpha(branchX[0]!, Math.min(maxPxY, branchY[0]! + 1), branchX[1]!, Math.min(maxPxY, branchY[1]! + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.84);
      compositor.drawLineAlpha(branchX[0]!, branchY[0]!, branchX[1]!, branchY[1]!, rimAbgr, alpha * 0.88);
    }
  }
  return segmentsDrawn;
}

export function renderAttackerHeresyCrackle(
  compositor: DualBufferCompositor, tier: HeresyVisualTier, handX: number, handY: number,
  facing: FacingDirection, simTimeMs: number, ox = 0, oy = 0, targetX?: number, targetY?: number,
  lifeProgress?: number,
): void {
  if (!isHeresyActive(tier)) return;
  renderHeresyArcCrackle(compositor, {
    mode: 'local', originX: handX, originY: handY, targetX: targetX ?? handX + facing * 14, targetY: targetY ?? handY - 6,
    radiusPx: 12, tier, seed: 0x3e1e + (facing > 0 ? 7 : 19), simTimeMs, lifeProgress,
    forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
  });
}
