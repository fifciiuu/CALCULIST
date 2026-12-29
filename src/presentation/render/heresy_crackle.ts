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

export const HERESY_CRACKLE_CADENCE_MS = 48;
export const HERESY_CRACKLE_PILOT_END_U = 0.22;
export const HERESY_CRACKLE_ESCALATE_END_U = 0.48;
export const HERESY_CRACKLE_PEAK_END_U = 0.76;

const MAX_BOLT_PTS = 12;
const boltX = new Float32Array(MAX_BOLT_PTS);
const boltY = new Float32Array(MAX_BOLT_PTS);
const branchX = new Float32Array(6);
const branchY = new Float32Array(6);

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
      stage: 'pilot', u: rawU, alpha: 0.75 * Math.pow(t, 0.52), reachScale: 0.2 + 0.16 * t,
      forkScale: 0.5, segCountOverride: 1, branchEnabled: false, rimBloomScale: 0.34 * t,
      sparkOnly: true, sparkCount: isArch ? 3 : 2,
    };
  }
  if (rawU <= HERESY_CRACKLE_ESCALATE_END_U) {
    const t = (rawU - HERESY_CRACKLE_PILOT_END_U) / (HERESY_CRACKLE_ESCALATE_END_U - HERESY_CRACKLE_PILOT_END_U);
    return {
      stage: 'escalating', u: rawU, alpha: 0.75 + 0.25 * t, reachScale: 0.5 + 0.3 * t,
      forkScale: 0.68 + 0.24 * t, segCountOverride: isArch ? 4 : 3, branchEnabled: t >= 0.45,
      rimBloomScale: 0.48 + 0.34 * t, sparkOnly: false, sparkCount: 0,
    };
  }
  if (rawU <= HERESY_CRACKLE_PEAK_END_U) {
    return {
      stage: 'peak', u: rawU, alpha: 1, reachScale: 1, forkScale: 1,
      segCountOverride: 0, branchEnabled: true, rimBloomScale: isArch ? 1.18 : 1,
      sparkOnly: false, sparkCount: 0,
    };
  }
  const t = (rawU - HERESY_CRACKLE_PEAK_END_U) / (1 - HERESY_CRACKLE_PEAK_END_U);
  return {
    stage: 'decay', u: rawU, alpha: Math.pow(1 - t, 1.05) * 0.88, reachScale: 0.4 * (1 - t * 0.5),
    forkScale: 0.5, segCountOverride: 1, branchEnabled: false, rimBloomScale: 0.36 * (1 - t),
    sparkOnly: true, sparkCount: isArch ? 4 : 3,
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

function buildSparkSegment(
  params: HeresyArcCrackleParams, f: number, sparkCount: number, baseSeed: number,
  env: HeresyCrackleEnvelope, oxPx: number, oyPx: number, maxPxY: number, scaleToPx: boolean,
): void {
  const rawOx = Number.isFinite(params.originX) ? params.originX : 0;
  const rawOy = Number.isFinite(params.originY) ? params.originY : 0;
  const sx0 = scaleToPx ? toPx(rawOx) + oxPx : rawOx;
  const sy0 = Math.min(maxPxY, scaleToPx ? toPx(rawOy) + oyPx : rawOy);
  const scale = scaleToPx ? RENDER_SCALE : 1;
  const hasTarget = params.targetX !== undefined && params.targetY !== undefined;
  const isDecay = env.stage === 'decay';
  const decayT = isDecay ? (env.u - HERESY_CRACKLE_PEAK_END_U) / (1 - HERESY_CRACKLE_PEAK_END_U) : 0;
  const baseRadius = Math.max(4, Number.isFinite(params.radiusPx ?? 14) ? (params.radiusPx ?? 14) : 14);

  let ax: number; let ay: number;
  if (hasTarget) {
    const tx = scaleToPx ? toPx(Number.isFinite(params.targetX!) ? params.targetX! : rawOx) + oxPx : (Number.isFinite(params.targetX!) ? params.targetX! : rawOx);
    const ty = scaleToPx ? toPx(Number.isFinite(params.targetY!) ? params.targetY! : rawOy) + oyPx : (Number.isFinite(params.targetY!) ? params.targetY! : rawOy);
    const along = 0.16 + hashFloat01(baseSeed, f, 31) * 0.72;
    const dxT = tx - sx0; const dyT = ty - sy0;
    const lenT = Math.max(1, Math.hypot(dxT, dyT));
    const sideSign = f % 2 === 0 ? 1 : -1;
    const perpDist = (isDecay ? 4.2 + decayT * 5.5 : 3.2 + hashFloat01(baseSeed, f, 32) * 3.0) * scale;
    ax = sx0 + dxT * along + (-dyT / lenT) * sideSign * perpDist;
    ay = Math.min(maxPxY, sy0 + dyT * along + (dxT / lenT) * sideSign * perpDist);
  } else {
    const ang = (f / Math.max(1, sparkCount)) * Math.PI * 2 + (hashFloat01(baseSeed, f, 31) - 0.5) * 1.1;
    const ringR = isDecay
      ? Math.min(baseRadius * 0.62, 3.8 + decayT * 5.8) * scale
      : Math.min(baseRadius * 0.34, 2.5 + hashFloat01(baseSeed, f, 32) * 3.0) * scale;
    ax = sx0 + Math.cos(ang) * ringR;
    ay = Math.min(maxPxY, sy0 + Math.sin(ang) * ringR);
  }
  const tickAng = hashFloat01(baseSeed, f, 35) * Math.PI * 2;
  const tickNativePx = isDecay
    ? (3.0 + hashFloat01(baseSeed, f, 36) * 2.4) * (1 - decayT * 0.4)
    : 3.4 + hashFloat01(baseSeed, f, 36) * 2.0;
  const tickLen = scaleToPx ? tickNativePx : tickNativePx / RENDER_SCALE;
  boltX[0] = scaleToPx ? snapPx(ax) : ax;
  boltY[0] = Math.min(maxPxY, scaleToPx ? snapPx(ay) : ay);
  boltX[1] = scaleToPx ? snapPx(ax + Math.cos(tickAng) * tickLen) : ax + Math.cos(tickAng) * tickLen;
  boltY[1] = Math.min(maxPxY, scaleToPx ? snapPx(ay + Math.sin(tickAng) * tickLen) : ay + Math.sin(tickAng) * tickLen);
}

function buildCrackleFork(
  params: HeresyArcCrackleParams, f: number, forkCount: number, segCount: number, baseSeed: number,
  isArch: boolean, reachScale: number, oxPx: number, oyPx: number, maxPxY: number, scaleToPx: boolean,
): { readonly dist: number; readonly dx: number; readonly dy: number } {
  const rawOx = Number.isFinite(params.originX) ? params.originX : 0;
  const rawOy = Number.isFinite(params.originY) ? params.originY : 0;
  const sx0 = scaleToPx ? toPx(rawOx) + oxPx : rawOx;
  const sy0 = Math.min(maxPxY, scaleToPx ? toPx(rawOy) + oyPx : rawOy);
  const hasTarget = params.targetX !== undefined && params.targetY !== undefined;
  const baseRadius = Math.max(4, Number.isFinite(params.radiusPx ?? 14) ? (params.radiusPx ?? 14) : 14);
  const radius = (scaleToPx ? baseRadius * RENDER_SCALE : baseRadius) * reachScale;
  let ex: number; let ey: number;
  if (hasTarget) {
    const rawTx = scaleToPx ? toPx(Number.isFinite(params.targetX!) ? params.targetX! : rawOx) + oxPx : (Number.isFinite(params.targetX!) ? params.targetX! : rawOx);
    const rawTy = scaleToPx ? toPx(Number.isFinite(params.targetY!) ? params.targetY! : rawOy) + oyPx : (Number.isFinite(params.targetY!) ? params.targetY! : rawOy);
    const tx = sx0 + (rawTx - sx0) * reachScale;
    const ty = sy0 + (rawTy - sy0) * reachScale;
    const sp = (isArch ? 7 : 5) * (scaleToPx ? RENDER_SCALE : 1) * reachScale;
    ex = tx + (hashFloat01(baseSeed, f, 1) - 0.5) * sp;
    ey = Math.min(maxPxY, ty + (hashFloat01(baseSeed, f, 2) - 0.5) * sp);
  } else {
    const baseAng = params.mode === 'radial'
      ? (f / forkCount) * Math.PI * 2 + (hashFloat01(baseSeed, f, 3) - 0.5) * 0.55
      : hashFloat01(baseSeed, f, 4) * Math.PI * 2;
    const len = radius * (0.68 + hashFloat01(baseSeed, f, 5) * (isArch ? 0.55 : 0.38));
    ex = sx0 + Math.cos(baseAng) * len;
    ey = Math.min(maxPxY, sy0 + Math.sin(baseAng) * len);
  }
  const dx = ex - sx0; const dy = ey - sy0; const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / dist; const ny = dx / dist;
  const jagAmp = Math.min((scaleToPx ? 8.5 : 6.5) * reachScale, dist * (isArch ? 0.28 : 0.22));
  for (let s = 0; s <= segCount; s += 1) {
    const u = s / segCount;
    const envSin = s === 0 || s === segCount ? 0 : Math.sin(u * Math.PI);
    const jitter = (hashFloat01(baseSeed, f * 17 + s, 9) - 0.5) * 2 * jagAmp * envSin;
    boltX[s] = scaleToPx ? snapPx(sx0 + dx * u + nx * jitter) : sx0 + dx * u + nx * jitter;
    const py = scaleToPx ? snapPx(sy0 + dy * u + ny * jitter) : sy0 + dy * u + ny * jitter;
    boltY[s] = py > maxPxY ? maxPxY : py;
  }
  return { dist, dx, dy };
}

export function sampleHeresyArcCrackle(params: HeresyArcCrackleParams, outPoints?: HeresyCrackleSamplePoint[]): number {
  if (!isHeresyActive(params.tier)) return 0;
  const env = evaluateHeresyCrackleEnvelope(params.lifeProgress, params.tier);
  if (env.stage === 'inactive' || env.alpha <= 0.02) return 0;
  const isArch = params.tier === 'arch_heresy';
  const bucket = Math.floor(Math.max(0, Number.isFinite(params.simTimeMs ?? 0) ? (params.simTimeMs ?? 0) : 0) / HERESY_CRACKLE_CADENCE_MS);
  const baseSeed = mixHash32((params.seed | 0) ^ Math.imul(bucket + 1, 0x9e3779b1));
  const maxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y / RENDER_SCALE : 270;

  if (env.sparkOnly) {
    let total = 0;
    for (let f = 0; f < env.sparkCount; f += 1) {
      buildSparkSegment(params, f, env.sparkCount, baseSeed, env, 0, 0, maxY, false);
      if (outPoints) {
        outPoints.push({ x: boltX[0]!, y: boltY[0]!, isHotVertex: env.stage === 'pilot', forkIndex: f });
        outPoints.push({ x: boltX[1]!, y: boltY[1]!, isHotVertex: true, forkIndex: f });
      }
      total += 2;
    }
    return total;
  }

  const rawForks = Math.max(1, Math.min(6, params.forkCount ?? (params.mode === 'radial' ? (isArch ? 5 : 4) : (isArch ? 3 : 2))));
  const forkCount = Math.max(1, Math.min(rawForks, Math.ceil(rawForks * env.forkScale)));
  const fullSegs = Math.min(MAX_BOLT_PTS - 1, params.mode === 'radial' ? (isArch ? 6 : 5) : (isArch ? 5 : 4));
  const segCount = env.segCountOverride > 0 ? Math.min(fullSegs, env.segCountOverride) : fullSegs;
  let total = 0;
  for (let f = 0; f < forkCount; f += 1) {
    buildCrackleFork(params, f, forkCount, segCount, baseSeed, isArch, env.reachScale, 0, 0, maxY, false);
    for (let s = 0; s <= segCount; s += 1) {
      if (outPoints) outPoints.push({ x: boltX[s]!, y: boltY[s]!, isHotVertex: s === segCount || (s > 0 && s % 2 === 0), forkIndex: f });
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
  const bucket = Math.floor(Math.max(0, Number.isFinite(params.simTimeMs ?? 0) ? (params.simTimeMs ?? 0) : 0) / HERESY_CRACKLE_CADENCE_MS);
  const baseSeed = mixHash32((params.seed | 0) ^ Math.imul(bucket + 1, 0x9e3779b1));
  const oxPx = toPx(params.offsetX ?? 0); const oyPx = toPx(params.offsetY ?? 0);
  const maxPxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y + oyPx : compositor.bufferOriginY + compositor.height - 1;
  const rimAbgr = resolveHeresyRimAbgr(params.tier);
  const cg = isArch ? 0 : 23; const cb = isArch ? 40 : 43;

  if (env.sparkOnly) {
    const isPilot = env.stage === 'pilot';
    let drawn = 0;
    for (let f = 0; f < env.sparkCount; f += 1) {
      buildSparkSegment(params, f, env.sparkCount, baseSeed, env, oxPx, oyPx, maxPxY, true);
      const ax = boltX[0]!; const ay = boltY[0]!; const bx = boltX[1]!; const by = boltY[1]!;
      compositor.drawLineAlpha(ax, Math.min(maxPxY, ay + 1), bx, Math.min(maxPxY, by + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.92);
      compositor.drawLineAlpha(ax, ay, bx, by, isPilot || f % 2 === 0 ? rimAbgr : OBSIDIAN_CRIMSON_ABGR.backGlowBright, alpha);
      const hotX = isPilot ? ax : bx; const hotY = isPilot ? ay : by;
      compositor.blendPixel(hotX, hotY, OBSIDIAN_CRIMSON_ABGR.hotTip, Math.min(1, alpha * (isPilot ? 1.12 : 0.88)));
      if (isPilot) {
        if (hotY - 1 >= 0) compositor.blendPixel(hotX, hotY - 1, rimAbgr, alpha * 0.9);
        if (hotY + 1 <= maxPxY) compositor.blendPixel(hotX, hotY + 1, rimAbgr, alpha * 0.9);
        compositor.blendPixel(hotX - 1, hotY, rimAbgr, alpha * 0.9);
        compositor.blendPixel(hotX + 1, hotY, rimAbgr, alpha * 0.9);
      } else {
        const ex = snapPx(bx + (bx - ax) * 0.75);
        const ey = Math.min(maxPxY, snapPx(by + (by - ay) * 0.75));
        compositor.blendPixel(ex, Math.min(maxPxY, ey + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.78);
        compositor.blendPixel(ex, ey, f === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimAbgr, Math.min(1, alpha * 0.95));
      }
      drawObsidianHotTipGlow(compositor, hotX, hotY, (isPilot ? 0.52 : 0.34) * alpha, 1, maxPxY);
      drawn += 1;
    }
    return drawn;
  }

  const rawForks = Math.max(1, Math.min(6, params.forkCount ?? (params.mode === 'radial' ? (isArch ? 5 : 4) : (isArch ? 3 : 2))));
  const forkCount = Math.max(1, Math.min(rawForks, Math.ceil(rawForks * env.forkScale)));
  const fullSegs = Math.min(MAX_BOLT_PTS - 1, params.mode === 'radial' ? (isArch ? 6 : 5) : (isArch ? 5 : 4));
  const segCount = env.segCountOverride > 0 ? Math.min(fullSegs, env.segCountOverride) : fullSegs;
  const lightW = (isArch ? 0.54 : 0.4) * alpha * env.rimBloomScale;
  const vertexHotAlpha = env.stage === 'peak' ? alpha : alpha * 0.82;
  let segmentsDrawn = 0;

  for (let f = 0; f < forkCount; f += 1) {
    const { dist, dx, dy } = buildCrackleFork(params, f, forkCount, segCount, baseSeed, isArch, env.reachScale, oxPx, oyPx, maxPxY, true);
    for (let s = 0; s < segCount; s += 1) {
      const ax = boltX[s]!; const ay = boltY[s]!; const bx = boltX[s + 1]!; const by = boltY[s + 1]!;
      compositor.drawLineAlpha(ax, Math.min(maxPxY, ay + 1), bx, Math.min(maxPxY, by + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.9);
      compositor.drawLineAlpha(ax, ay, bx, by, rimAbgr, alpha);
      const mx = snapPx((ax + bx) * 0.5); const my = snapPx((ay + by) * 0.5);
      compositor.addLightPixel(mx + 1, my, 255, cg, cb, lightW);
      compositor.addLightPixel(mx - 1, my, 255, cg, cb, lightW);
      compositor.addLightPixel(mx, Math.min(maxPxY, my + 1), 255, cg, cb, lightW * 0.8);
      compositor.addLightPixel(mx, my - 1, 255, cg, cb, lightW * 0.8);
      segmentsDrawn += 1;
    }
    for (let s = 1; s <= segCount; s += 1) {
      if (s === segCount || s % 2 === 0) {
        compositor.blendPixel(boltX[s]!, boltY[s]!, OBSIDIAN_CRIMSON_ABGR.hotTip, vertexHotAlpha);
        drawObsidianHotTipGlow(compositor, boltX[s]!, boltY[s]!, 0.52 * vertexHotAlpha * env.rimBloomScale, 1, maxPxY);
      }
    }
    if (env.branchEnabled && segCount >= 3 && (isArch || f % 2 === 0)) {
      const midIdx = segCount >> 1; const b0x = boltX[midIdx]!; const b0y = boltY[midIdx]!;
      const side = f % 2 === 0 ? 1 : -1; const bLen = dist * (env.stage === 'peak' ? 0.34 : 0.26);
      const bAng = Math.atan2(dy, dx) + side * (0.55 + hashFloat01(baseSeed, f, 23) * 0.45);
      branchX[0] = b0x; branchY[0] = b0y;
      branchX[1] = snapPx(b0x + Math.cos(bAng) * (bLen * 0.55));
      branchY[1] = Math.min(maxPxY, snapPx(b0y + Math.sin(bAng) * (bLen * 0.55)));
      branchX[2] = snapPx(b0x + Math.cos(bAng + side * 0.3) * bLen);
      branchY[2] = Math.min(maxPxY, snapPx(b0y + Math.sin(bAng + side * 0.3) * bLen));
      for (let k = 0; k < 2; k += 1) {
        compositor.drawLineAlpha(branchX[k]!, Math.min(maxPxY, branchY[k]! + 1), branchX[k + 1]!, Math.min(maxPxY, branchY[k + 1]! + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.85);
        compositor.drawLineAlpha(branchX[k]!, branchY[k]!, branchX[k + 1]!, branchY[k + 1]!, rimAbgr, alpha * 0.9);
      }
      compositor.blendPixel(branchX[2]!, branchY[2]!, OBSIDIAN_CRIMSON_ABGR.hotTip, vertexHotAlpha * 0.9);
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
    radiusPx: 13, tier, seed: 0x3e1e + (facing > 0 ? 7 : 19), simTimeMs, lifeProgress,
    forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
  });
}
