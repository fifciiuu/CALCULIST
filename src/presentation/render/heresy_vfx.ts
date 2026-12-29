import type { DamageType } from '../../core/combat/combat_types.ts';
import type { HeresyTier } from '../../core/math/math_types.ts';
import {
  DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, type ResolvedSlashPalette,
  type SlashVisualTier, resolveSlashPalette as resolveBaseSlashPalette,
} from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import type { FacingDirection } from './skeleton_types.ts';

export type HeresyVisualTier = 'none' | 'heresy' | 'arch_heresy';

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

export interface ObsidianCrimsonSlashPalette extends ResolvedSlashPalette {
  readonly isHeresy: boolean; readonly heresyTier: HeresyVisualTier;
  readonly voidCoreHex: string; readonly voidDeepHex: string;
  readonly backGlowDeepHex: string; readonly backGlowMidHex: string;
  readonly backGlowBrightHex: string; readonly hotTipHex: string;
  readonly rimBloomIntensity: number;
}
export interface ObsidianProjectilePalette {
  readonly isHeresy: boolean; readonly heresyTier: HeresyVisualTier;
  readonly voidCoreHex: string; readonly backGlowDeepHex: string;
  readonly backGlowMidHex: string; readonly backGlowBrightHex: string;
  readonly rimHex: string; readonly hotTipHex: string;
  readonly lightRimHex: string; readonly rimBloomIntensity: number;
}
export interface ObsidianImpactPalette {
  readonly isHeresy: boolean; readonly heresyTier: HeresyVisualTier;
  readonly ringBackingHex: string; readonly ringMidHex: string;
  readonly rimHex: string; readonly hotTipHex: string;
  readonly sparkPrimaryHex: string; readonly sparkSecondaryHex: string;
  readonly lightRimHex: string; readonly rimBloomIntensity: number;
}
export type HeresyCrackleMode = 'local' | 'radial';
export interface HeresyArcCrackleParams {
  readonly mode: HeresyCrackleMode; readonly originX: number; readonly originY: number;
  readonly targetX?: number | undefined; readonly targetY?: number | undefined;
  readonly radiusPx?: number | undefined; readonly tier: HeresyVisualTier;
  readonly seed: number; readonly simTimeMs?: number | undefined;
  readonly forkCount?: number | undefined; readonly alpha?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly clampAboveFloor?: boolean | undefined;
}
export interface HeresyCrackleSamplePoint {
  readonly x: number; readonly y: number; readonly isHotVertex: boolean; readonly forkIndex: number;
}
export interface HeresyImpactBurstVisual {
  readonly x: number; readonly y: number; readonly ageMs: number; readonly maxLifeMs: number;
  readonly radiusPx: number; readonly tier: HeresyVisualTier; readonly seed: number;
  readonly isCritFinisher: boolean; readonly isClash: boolean;
}
export interface HeresyImpactBurstSlot {
  active: boolean; x: number; y: number; ageMs: number; maxLifeMs: number;
  radiusPx: number; tier: HeresyVisualTier; seed: number; isCritFinisher: boolean; isClash: boolean;
}
export interface HeresyImpactBurstPool {
  readonly slots: readonly HeresyImpactBurstSlot[]; readonly activeScratch: HeresyImpactBurstVisual[]; nextCursor: number;
}

export const HERESY_CRACKLE_CADENCE_MS = 48;
const MAX_HERESY_BURST_SLOTS = 6;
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

export function coreHeresyTierToVisual(tier: HeresyTier | HeresyVisualTier | null | undefined): HeresyVisualTier {
  if (tier === 'ARCH_HERESY' || tier === 'arch_heresy') return 'arch_heresy';
  if (tier === 'HERESY' || tier === 'heresy') return 'heresy';
  return 'none';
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

export function resolveSlashPalette(
  heresyTier: HeresyVisualTier = 'none', tier: SlashVisualTier = 'base', profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): ObsidianCrimsonSlashPalette {
  const base = resolveBaseSlashPalette(profile, tier);
  if (!isHeresyActive(heresyTier)) {
    return {
      ...base, isHeresy: false, heresyTier: 'none',
      voidCoreHex: OBSIDIAN_CRIMSON_PALETTE.voidCoreHex, voidDeepHex: OBSIDIAN_CRIMSON_PALETTE.voidDeepHex,
      backGlowDeepHex: OBSIDIAN_CRIMSON_PALETTE.backGlowDeepHex, backGlowMidHex: OBSIDIAN_CRIMSON_PALETTE.backGlowMidHex,
      backGlowBrightHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex, hotTipHex: OBSIDIAN_CRIMSON_PALETTE.hotTipHex, rimBloomIntensity: 0,
    };
  }
  const rimHex = resolveHeresyRimHex(heresyTier);
  return {
    tier, isHeresy: true, heresyTier, coreHex: OBSIDIAN_CRIMSON_PALETTE.voidCoreHex,
    midHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex, rimHex, trailHex: OBSIDIAN_CRIMSON_PALETTE.backGlowMidHex,
    glowHex: rimHex, glintHex: OBSIDIAN_CRIMSON_PALETTE.hotTipHex,
    voidCoreHex: OBSIDIAN_CRIMSON_PALETTE.voidCoreHex, voidDeepHex: OBSIDIAN_CRIMSON_PALETTE.voidDeepHex,
    backGlowDeepHex: OBSIDIAN_CRIMSON_PALETTE.backGlowDeepHex, backGlowMidHex: OBSIDIAN_CRIMSON_PALETTE.backGlowMidHex,
    backGlowBrightHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex, hotTipHex: OBSIDIAN_CRIMSON_PALETTE.hotTipHex,
    rimBloomIntensity: heresyTier === 'arch_heresy' ? 0.62 : 0.48,
  };
}

export function resolveProjectilePalette(
  heresyTier: HeresyVisualTier, fallbackRimHex: string, fallbackHotHex = '#ffffff', fallbackDeepHex = '#450a0a',
): ObsidianProjectilePalette {
  if (!isHeresyActive(heresyTier)) {
    return {
      isHeresy: false, heresyTier: 'none', voidCoreHex: fallbackDeepHex, backGlowDeepHex: fallbackDeepHex,
      backGlowMidHex: fallbackRimHex, backGlowBrightHex: fallbackRimHex, rimHex: fallbackRimHex,
      hotTipHex: fallbackHotHex, lightRimHex: fallbackRimHex, rimBloomIntensity: 0.4,
    };
  }
  const rimHex = resolveHeresyRimHex(heresyTier);
  return {
    isHeresy: true, heresyTier, voidCoreHex: OBSIDIAN_CRIMSON_PALETTE.voidCoreHex,
    backGlowDeepHex: OBSIDIAN_CRIMSON_PALETTE.backGlowDeepHex, backGlowMidHex: OBSIDIAN_CRIMSON_PALETTE.backGlowMidHex,
    backGlowBrightHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex, rimHex,
    hotTipHex: OBSIDIAN_CRIMSON_PALETTE.hotTipHex, lightRimHex: rimHex,
    rimBloomIntensity: heresyTier === 'arch_heresy' ? 0.64 : 0.48,
  };
}

export function resolveImpactPalette(
  heresyTier: HeresyVisualTier, damageType: DamageType, isCritFinisher: boolean,
): ObsidianImpactPalette {
  if (!isHeresyActive(heresyTier)) {
    const p = damageType === 'MAGIC' ? '#3fd2e8' : damageType === 'TRUE' ? '#f55362' : isCritFinisher ? '#f2c14e' : '#dce6f5';
    return {
      isHeresy: false, heresyTier: 'none', ringBackingHex: INK_CONTOUR_HEX, ringMidHex: p, rimHex: p,
      hotTipHex: '#ffffff', sparkPrimaryHex: p, sparkSecondaryHex: '#ffffff', lightRimHex: p,
      rimBloomIntensity: isCritFinisher ? 0.62 : 0.4,
    };
  }
  const rimHex = resolveHeresyRimHex(heresyTier);
  return {
    isHeresy: true, heresyTier, ringBackingHex: OBSIDIAN_CRIMSON_PALETTE.voidCoreHex,
    ringMidHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex, rimHex, hotTipHex: OBSIDIAN_CRIMSON_PALETTE.hotTipHex,
    sparkPrimaryHex: rimHex, sparkSecondaryHex: OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex,
    lightRimHex: rimHex, rimBloomIntensity: heresyTier === 'arch_heresy' ? 0.66 : 0.52,
  };
}

// Writes additive crimson light strictly outside voidR so the #08070d void core is never washed out
export function drawObsidianRimGlowRing(
  compositor: DualBufferCompositor, cxPx: number, cyPx: number, voidRadiusPx: number,
  outerBloomRadiusPx: number, tier: HeresyVisualTier, intensity = 0.52, maxPxY?: number,
): void {
  const safeInt = clamp01(intensity);
  const outerR = Math.max(1, snapPx(outerBloomRadiusPx));
  const innerR = Math.max(0, Math.min(outerR - 0.5, voidRadiusPx));
  if (safeInt <= 0.01) return;
  const cr = 255; const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const rOut2 = outerR * outerR; const rIn2 = innerR * innerR;
  const midR = innerR + (outerR - innerR) * 0.45; const rMid2 = midR * midR;
  const scx = snapPx(cxPx); const scy = snapPx(cyPx);
  const yLimit = maxPxY ?? Number.POSITIVE_INFINITY;
  for (let dy = -outerR; dy <= outerR; dy += 1) {
    const py = scy + dy;
    if (py > yLimit) continue;
    const dy2 = dy * dy;
    for (let dx = -outerR; dx <= outerR; dx += 1) {
      const d2 = dx * dx + dy2;
      if (d2 <= rIn2 || d2 > rOut2) continue;
      compositor.addLightPixel(scx + dx, py, cr, cg, cb, (d2 <= rMid2 ? 0.72 : 0.28) * safeInt);
    }
  }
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

// Writes outer-rim crimson light along a beam/blade segment, strictly excluding |perp| <= voidHalfPx
export function drawObsidianRimGlowSegment(
  compositor: DualBufferCompositor, x0Px: number, y0Px: number, x1Px: number, y1Px: number,
  voidHalfPx: number, bloomHalfPx: number, tier: HeresyVisualTier, intensity = 0.46, maxPxY?: number,
): void {
  const safeInt = clamp01(intensity);
  if (safeInt <= 0.01) return;
  const dx = x1Px - x0Px; const dy = y1Px - y0Px; const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const nx = -dy / len; const ny = dx / len;
  const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
  const steps = Math.max(4, Math.ceil(len / 2));
  const startW = Math.max(1, Math.ceil(voidHalfPx + 0.5));
  const endW = Math.max(startW, Math.ceil(bloomHalfPx));
  const midW = startW + (endW - startW) * 0.45;
  const yLimit = maxPxY ?? Number.POSITIVE_INFINITY;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const bx = x0Px + dx * u; const by = y0Px + dy * u;
    for (let w = startW; w <= endW; w += 1) {
      const wt = (w <= midW ? 0.64 : 0.24) * safeInt;
      const pyA = by + ny * w; const pyB = by - ny * w;
      if (snapPx(pyA) <= yLimit) compositor.addLightPixel(bx + nx * w, pyA, 255, cg, cb, wt);
      if (snapPx(pyB) <= yLimit) compositor.addLightPixel(bx - nx * w, pyB, 255, cg, cb, wt);
    }
  }
}

// Stepped crimson back-glow + pitch-black #08070d void core on colorBuf + outer-rim-only lightBuf bloom
export function drawObsidianCrimsonDisc(
  compositor: DualBufferCompositor, cxPx: number, cyPx: number, radiusPx: number,
  tier: HeresyVisualTier, alpha = 1, withHotRimHighlight = true,
): void {
  const safeA = clamp01(alpha);
  if (safeA <= 0.03) return;
  const scx = snapPx(cxPx); const scy = snapPx(cyPx);
  const rOuter = Math.max(3, snapPx(radiusPx));
  const rMid = Math.max(2, rOuter - 1); const rRim = Math.max(2, rOuter - 2);
  const rVoid = Math.max(1, snapPx(rOuter * 0.58));
  const rOut2 = (rOuter + 1) * (rOuter + 1); const rMid2 = rMid * rMid;
  const rRim2 = rRim * rRim; const rVoid2 = rVoid * rVoid;
  const rimCol = resolveHeresyRimAbgr(tier);
  for (let dy = -(rOuter + 1); dy <= rOuter + 1; dy += 1) {
    const dy2 = dy * dy;
    for (let dx = -(rOuter + 1); dx <= rOuter + 1; dx += 1) {
      const d2 = dx * dx + dy2;
      if (d2 > rOut2) continue;
      const col = d2 <= rVoid2
        ? (d2 <= rVoid2 * 0.6 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep)
        : d2 <= rRim2 ? rimCol : d2 <= rMid2 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright
          : d2 > rOuter * rOuter ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      compositor.blendPixel(scx + dx, scy + dy, col, safeA);
    }
  }
  if (withHotRimHighlight && rRim >= 2) {
    const hx = scx - snapPx(rRim * 0.65); const hy = scy - snapPx(rRim * 0.65);
    compositor.blendPixel(hx, hy, OBSIDIAN_CRIMSON_ABGR.hotTip, safeA);
    drawObsidianHotTipGlow(compositor, hx, hy, 0.52 * safeA, 1);
  }
  drawObsidianRimGlowRing(compositor, scx, scy, rVoid + 0.5, rOuter + toSize(tier === 'arch_heresy' ? 4 : 3), tier, (tier === 'arch_heresy' ? 0.58 : 0.44) * safeA);
}

function buildCrackleFork(
  params: HeresyArcCrackleParams, f: number, forkCount: number, segCount: number, baseSeed: number,
  isArch: boolean, oxPx: number, oyPx: number, maxPxY: number, scaleToPx: boolean,
): { readonly dist: number; readonly dx: number; readonly dy: number } {
  const rawOx = Number.isFinite(params.originX) ? params.originX : 0;
  const rawOy = Number.isFinite(params.originY) ? params.originY : 0;
  const sx0 = scaleToPx ? toPx(rawOx) + oxPx : rawOx;
  const sy0 = Math.min(maxPxY, scaleToPx ? toPx(rawOy) + oyPx : rawOy);
  const hasTarget = params.targetX !== undefined && params.targetY !== undefined;
  const baseRadius = Math.max(4, Number.isFinite(params.radiusPx ?? 14) ? (params.radiusPx ?? 14) : 14);
  const radius = scaleToPx ? baseRadius * RENDER_SCALE : baseRadius;
  let ex: number; let ey: number;
  if (hasTarget) {
    const tx = scaleToPx ? toPx(Number.isFinite(params.targetX!) ? params.targetX! : rawOx) + oxPx : (Number.isFinite(params.targetX!) ? params.targetX! : rawOx);
    const ty = scaleToPx ? toPx(Number.isFinite(params.targetY!) ? params.targetY! : rawOy) + oyPx : (Number.isFinite(params.targetY!) ? params.targetY! : rawOy);
    const sp = (isArch ? 7 : 5) * (scaleToPx ? RENDER_SCALE : 1);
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
  const jagAmp = Math.min(scaleToPx ? 8.5 : 6.5, dist * (isArch ? 0.28 : 0.22));
  for (let s = 0; s <= segCount; s += 1) {
    const u = s / segCount;
    const env = s === 0 || s === segCount ? 0 : Math.sin(u * Math.PI);
    const jitter = (hashFloat01(baseSeed, f * 17 + s, 9) - 0.5) * 2 * jagAmp * env;
    boltX[s] = scaleToPx ? snapPx(sx0 + dx * u + nx * jitter) : sx0 + dx * u + nx * jitter;
    const py = scaleToPx ? snapPx(sy0 + dy * u + ny * jitter) : sy0 + dy * u + ny * jitter;
    boltY[s] = py > maxPxY ? maxPxY : py;
  }
  return { dist, dx, dy };
}

export function sampleHeresyArcCrackle(params: HeresyArcCrackleParams, outPoints?: HeresyCrackleSamplePoint[]): number {
  if (!isHeresyActive(params.tier)) return 0;
  const isArch = params.tier === 'arch_heresy';
  const forkCount = Math.max(1, Math.min(6, params.forkCount ?? (params.mode === 'radial' ? (isArch ? 5 : 4) : (isArch ? 3 : 2))));
  const segCount = Math.min(MAX_BOLT_PTS - 1, params.mode === 'radial' ? (isArch ? 6 : 5) : (isArch ? 5 : 4));
  const bucket = Math.floor(Math.max(0, Number.isFinite(params.simTimeMs ?? 0) ? (params.simTimeMs ?? 0) : 0) / HERESY_CRACKLE_CADENCE_MS);
  const baseSeed = mixHash32((params.seed | 0) ^ Math.imul(bucket + 1, 0x9e3779b1));
  const maxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y / RENDER_SCALE : 270;
  let total = 0;
  for (let f = 0; f < forkCount; f += 1) {
    buildCrackleFork(params, f, forkCount, segCount, baseSeed, isArch, 0, 0, maxY, false);
    for (let s = 0; s <= segCount; s += 1) {
      if (outPoints) outPoints.push({ x: boltX[s]!, y: boltY[s]!, isHotVertex: s === segCount || (s > 0 && s % 2 === 0), forkIndex: f });
      total += 1;
    }
  }
  return total;
}

export function renderHeresyArcCrackle(compositor: DualBufferCompositor, params: HeresyArcCrackleParams): number {
  if (!isHeresyActive(params.tier)) return 0;
  const alpha = clamp01(params.alpha ?? 1);
  if (alpha <= 0.04) return 0;
  const isArch = params.tier === 'arch_heresy';
  const forkCount = Math.max(1, Math.min(6, params.forkCount ?? (params.mode === 'radial' ? (isArch ? 5 : 4) : (isArch ? 3 : 2))));
  const segCount = Math.min(MAX_BOLT_PTS - 1, params.mode === 'radial' ? (isArch ? 6 : 5) : (isArch ? 5 : 4));
  const bucket = Math.floor(Math.max(0, Number.isFinite(params.simTimeMs ?? 0) ? (params.simTimeMs ?? 0) : 0) / HERESY_CRACKLE_CADENCE_MS);
  const baseSeed = mixHash32((params.seed | 0) ^ Math.imul(bucket + 1, 0x9e3779b1));
  const oxPx = toPx(params.offsetX ?? 0); const oyPx = toPx(params.offsetY ?? 0);
  const maxPxY = params.clampAboveFloor !== false ? INTERNAL_FLOOR_Y + oyPx : compositor.bufferOriginY + compositor.height - 1;
  const rimAbgr = resolveHeresyRimAbgr(params.tier);
  const cg = isArch ? 0 : 23; const cb = isArch ? 40 : 43;
  const lightW = (isArch ? 0.54 : 0.4) * alpha;
  let segmentsDrawn = 0;

  for (let f = 0; f < forkCount; f += 1) {
    const { dist, dx, dy } = buildCrackleFork(params, f, forkCount, segCount, baseSeed, isArch, oxPx, oyPx, maxPxY, true);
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
        compositor.blendPixel(boltX[s]!, boltY[s]!, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
        drawObsidianHotTipGlow(compositor, boltX[s]!, boltY[s]!, 0.52 * alpha, 1, maxPxY);
      }
    }
    if (segCount >= 4 && (isArch || f % 2 === 0)) {
      const midIdx = segCount >> 1; const b0x = boltX[midIdx]!; const b0y = boltY[midIdx]!;
      const side = f % 2 === 0 ? 1 : -1; const bLen = dist * 0.34;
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
      compositor.blendPixel(branchX[2]!, branchY[2]!, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.9);
    }
  }
  return segmentsDrawn;
}

export function createHeresyImpactBurstPool(): HeresyImpactBurstPool {
  const slots: HeresyImpactBurstSlot[] = [];
  for (let i = 0; i < MAX_HERESY_BURST_SLOTS; i += 1) {
    slots.push({ active: false, x: 0, y: 0, ageMs: 0, maxLifeMs: 180, radiusPx: 10, tier: 'none', seed: 1, isCritFinisher: false, isClash: false });
  }
  return { slots, activeScratch: [], nextCursor: 0 };
}

export function clearHeresyImpactBurstPool(pool: HeresyImpactBurstPool): void {
  for (let i = 0; i < pool.slots.length; i += 1) { const s = pool.slots[i]; if (s) s.active = false; }
  pool.activeScratch.length = 0; pool.nextCursor = 0;
}

export function spawnHeresyImpactBurst(
  pool: HeresyImpactBurstPool,
  input: { readonly x: number; readonly y: number; readonly tier: HeresyVisualTier; readonly seed: number; readonly isCritFinisher: boolean; readonly isClash?: boolean | undefined },
): void {
  if (!isHeresyActive(input.tier)) return;
  const slot = pool.slots[pool.nextCursor % MAX_HERESY_BURST_SLOTS];
  pool.nextCursor = (pool.nextCursor + 1) % MAX_HERESY_BURST_SLOTS;
  if (!slot) return;
  slot.active = true; slot.x = input.x; slot.y = input.y; slot.ageMs = 0;
  slot.maxLifeMs = input.isClash ? 150 : input.isCritFinisher ? 240 : 180;
  slot.radiusPx = input.isClash ? 11 : input.isCritFinisher ? 17 : 12;
  slot.tier = input.tier; slot.seed = input.seed; slot.isCritFinisher = input.isCritFinisher; slot.isClash = input.isClash === true;
}

export function stepHeresyImpactBursts(pool: HeresyImpactBurstPool, displayDtMs: number): void {
  if (displayDtMs <= 0) return;
  for (let i = 0; i < pool.slots.length; i += 1) {
    const s = pool.slots[i];
    if (!s || !s.active) continue;
    s.ageMs += displayDtMs;
    if (s.ageMs >= s.maxLifeMs) s.active = false;
  }
}

export function snapshotHeresyImpactBursts(pool: HeresyImpactBurstPool): readonly HeresyImpactBurstVisual[] {
  pool.activeScratch.length = 0;
  for (let i = 0; i < pool.slots.length; i += 1) {
    const s = pool.slots[i];
    if (s && s.active) pool.activeScratch.push({ x: s.x, y: s.y, ageMs: s.ageMs, maxLifeMs: s.maxLifeMs, radiusPx: s.radiusPx, tier: s.tier, seed: s.seed, isCritFinisher: s.isCritFinisher, isClash: s.isClash });
  }
  return pool.activeScratch;
}

export function renderHeresyImpactBurst(compositor: DualBufferCompositor, burst: HeresyImpactBurstVisual, ox = 0, oy = 0): void {
  if (!isHeresyActive(burst.tier)) return;
  const p = clamp01(burst.ageMs / Math.max(1, burst.maxLifeMs));
  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy); const maxY = INTERNAL_FLOOR_Y + oyPx;
  const cx = toPx(burst.x) + oxPx; const cy = Math.min(maxY - 1, toPx(burst.y) + oyPx);
  const r = Math.max(4, burst.radiusPx * (0.45 + p * 0.95) * RENDER_SCALE);
  const rimCol = resolveHeresyRimAbgr(burst.tier);
  const steps = Math.max(28, snapPx(r * 4.2));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2; const ca = Math.cos(a); const sa = Math.sin(a);
    const pyO = snapPx(cy + sa * (r + 1.4)); const pyM = snapPx(cy + sa * r); const pyI = snapPx(cy + sa * Math.max(1, r - 1.4)); const pyI2 = snapPx(cy + sa * Math.max(1, r - 2.4));
    if (pyO <= maxY) compositor.ditherPixel(snapPx(cx + ca * (r + 1.4)), pyO, OBSIDIAN_CRIMSON_ABGR.backGlowMid, fade * 0.92);
    if (pyI2 <= maxY) compositor.ditherPixel(snapPx(cx + ca * Math.max(1, r - 2.4)), pyI2, OBSIDIAN_CRIMSON_ABGR.voidCore, fade);
    if (pyI <= maxY) compositor.ditherPixel(snapPx(cx + ca * Math.max(1, r - 1.4)), pyI, OBSIDIAN_CRIMSON_ABGR.voidCore, Math.min(1, fade * 1.18));
    if (pyM <= maxY) compositor.ditherPixel(snapPx(cx + ca * r), pyM, i % 5 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, Math.min(1, fade * 1.15));
  }
  drawObsidianRimGlowRing(compositor, cx, cy, Math.max(1, r - 1), r + toSize(burst.isCritFinisher ? 5 : 3.5), burst.tier, (burst.isCritFinisher ? 0.56 : 0.44) * fade, maxY);
  if (p < 0.72) {
    renderHeresyArcCrackle(compositor, {
      mode: 'radial', originX: burst.x, originY: burst.y, radiusPx: burst.radiusPx * (0.85 + p * 0.45),
      tier: burst.tier, seed: burst.seed, simTimeMs: burst.ageMs,
      forkCount: burst.isCritFinisher ? (burst.tier === 'arch_heresy' ? 5 : 4) : 3,
      alpha: clamp01((1 - p / 0.72) * 1.1), offsetX: ox, offsetY: oy,
    });
  }
}

export function renderHeresyFinisherGlint(
  compositor: DualBufferCompositor, x: number, y: number, progress: number, tier: HeresyVisualTier, ox = 0, oy = 0, simTimeMs = 0,
): void {
  const env = Math.sin(clamp01(progress) * Math.PI);
  if (env <= 0.04) return;
  const cx = toPx(x) + toPx(ox); const cy = toPx(y) + toPx(oy);
  const arm = toSize(4.5 + env * 10, 3); const diag = toSize(2 + env * 4.5, 1);
  const rimCol = resolveHeresyRimAbgr(tier);
  compositor.drawLine(cx - arm - 1, cy + 1, cx + arm + 1, cy + 1, OBSIDIAN_CRIMSON_ABGR.voidCore);
  compositor.drawLine(cx + 1, cy - arm - 1, cx + 1, cy + arm + 1, OBSIDIAN_CRIMSON_ABGR.voidCore);
  compositor.drawLine(cx - arm, cy, cx + arm, cy, rimCol);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, rimCol);
  compositor.drawLine(cx - diag, cy - diag, cx + diag, cy + diag, OBSIDIAN_CRIMSON_ABGR.backGlowBright);
  compositor.drawLine(cx - diag, cy + diag, cx + diag, cy - diag, OBSIDIAN_CRIMSON_ABGR.backGlowBright);
  compositor.fillRect(cx - 2, cy - 2, 5, 5, OBSIDIAN_CRIMSON_ABGR.voidCore);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, OBSIDIAN_CRIMSON_ABGR.hotTip);
  drawObsidianRimGlowRing(compositor, cx, cy, 2, toSize(10 + env * 7), tier, 0.56 * env);
  drawObsidianHotTipGlow(compositor, cx, cy, 0.72 * env, 1);
  renderHeresyArcCrackle(compositor, { mode: 'local', originX: x, originY: y, radiusPx: 11 + env * 6, tier, seed: 0x51a7 + snapPx(x), simTimeMs, alpha: env * 0.92, offsetX: ox, offsetY: oy });
}

export function renderHeresyOrbSphere(
  compositor: DualBufferCompositor,
  sphere: { readonly x: number; readonly y: number; readonly radiusPx: number; readonly pulsePhaseRad: number; readonly implosionProgress: number; readonly motes: readonly { readonly x: number; readonly y: number; readonly sizePx: number; readonly isBright: boolean }[] },
  ox: number, oy: number, tier: HeresyVisualTier,
): void {
  const oxPx = toPx(ox); const oyPx = toPx(oy); const sx = toPx(sphere.x) + oxPx; const sy = toPx(sphere.y) + oyPx;
  const effR = Math.max(3.5, (sphere.radiusPx + Math.sin(sphere.pulsePhaseRad) * 0.65) * (1 - clamp01(sphere.implosionProgress) * 0.52) * RENDER_SCALE);
  const rimCol = resolveHeresyRimAbgr(tier);
  for (let i = 0; i < sphere.motes.length; i += 1) {
    const m = sphere.motes[i];
    if (!m) continue;
    const mx = toPx(m.x) + oxPx; const my = toPx(m.y) + oyPx; const sz = Math.max(1, m.sizePx);
    compositor.fillRectAlpha(mx - 1, my - 1, sz + 2, sz + 2, OBSIDIAN_CRIMSON_ABGR.voidCore, 0.95);
    compositor.fillRectAlpha(mx, my, sz, sz, m.isBright ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, 1);
  }
  drawObsidianCrimsonDisc(compositor, sx, sy, effR, tier, 1, true);
  renderHeresyArcCrackle(compositor, { mode: 'local', originX: sphere.x, originY: sphere.y, radiusPx: sphere.radiusPx + 6, tier, seed: 0x0b51 + snapPx(sphere.pulsePhaseRad * 10), simTimeMs: sphere.pulsePhaseRad * 120, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy });
}

export function renderHeresyCollapsingStar(
  compositor: DualBufferCompositor,
  star: { readonly x: number; readonly y: number; readonly startY: number; readonly phase: 'inhale' | 'collapse'; readonly progress: number; readonly spinRad: number },
  ox: number, oy: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(star.progress);
  const fade = star.phase === 'inhale' ? 1 : p < 0.3 ? 1 : clamp01(1 - (p - 0.3) / 0.7);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy); const cx = toPx(star.x) + oxPx; const cy = toPx(star.y) + oyPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  if (star.phase === 'inhale') {
    const outerR = Math.max(6, 11 * (0.48 + 0.52 * Math.sin(p * Math.PI * 0.5)) * RENDER_SCALE);
    for (let i = 0; i < 8; i += 1) {
      const a = star.spinRad + (i / 8) * Math.PI * 2;
      const dOut = outerR + 12 * RENDER_SCALE * (1 - p * 0.65); const dIn = outerR * 0.72;
      compositor.drawLineAlpha(cx + Math.cos(a) * dOut, cy + Math.sin(a) * dOut, cx + Math.cos(a) * dIn, cy + Math.sin(a) * dIn, i % 2 === 0 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright, 0.96);
    }
    drawObsidianCrimsonDisc(compositor, cx, cy, outerR * 0.75, tier, 1, true);
    renderHeresyArcCrackle(compositor, { mode: 'local', originX: star.x, originY: star.y, radiusPx: 14, tier, seed: 0x57a9, simTimeMs: p * 400, offsetX: ox, offsetY: oy });
    return;
  }
  const topY = toPx(star.startY) + oyPx; const beamAlpha = fade * clamp01(1 - p * 0.72); const beamHalf = toSize(4);
  if (beamAlpha > 0.05) {
    for (let dx = -beamHalf - 1; dx <= beamHalf + 1; dx += 1) {
      const ad = Math.abs(dx);
      const col = ad <= 2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : ad === beamHalf ? rimCol : ad > beamHalf ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      compositor.drawLineAlpha(cx + dx, topY, cx + dx, cy, col, beamAlpha);
    }
    drawObsidianRimGlowSegment(compositor, cx, topY, cx, cy, 2.5, beamHalf + 4, tier, 0.46 * beamAlpha);
  }
  const flareRx = (14 + p * 22) * RENDER_SCALE; const flareRy = (4.2 + p * 3.5) * RENDER_SCALE;
  const steps = Math.max(48, snapPx((flareRx + flareRy) * 3.5));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2; const ca = Math.cos(a); const sa = Math.sin(a);
    compositor.blendPixel(snapPx(cx + ca * (flareRx + 1.4)), snapPx(cy + sa * (flareRy + 1.4)), OBSIDIAN_CRIMSON_ABGR.backGlowMid, fade);
    compositor.blendPixel(snapPx(cx + ca * flareRx), snapPx(cy + sa * flareRy), i % 4 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade);
    compositor.blendPixel(snapPx(cx + ca * Math.max(1, flareRx - 1.4)), snapPx(cy + sa * Math.max(1, flareRy - 1.4)), OBSIDIAN_CRIMSON_ABGR.voidCore, fade);
  }
  drawObsidianCrimsonDisc(compositor, cx, cy, Math.max(5, (8.2 - p * 2.5) * RENDER_SCALE), tier, fade, true);
  renderHeresyArcCrackle(compositor, { mode: 'radial', originX: star.x, originY: star.y, radiusPx: 18 + p * 10, tier, seed: 0xc011, simTimeMs: p * 300, alpha: fade, offsetX: ox, offsetY: oy });
}

export function renderHeresyOrbBurst(
  compositor: DualBufferCompositor,
  burst: { readonly x: number; readonly y: number; readonly progress: number; readonly radiusPx: number; readonly isHorizontalStarFlare: boolean },
  ox: number, oy: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(burst.progress); const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const cx = toPx(burst.x) + toPx(ox); const cy = toPx(burst.y) + toPx(oy);
  const rx = Math.max(6, burst.radiusPx * (0.48 + p * 0.92) * RENDER_SCALE);
  const ry = burst.isHorizontalStarFlare ? Math.max(4.5, rx * 0.26) : rx;
  const rimCol = resolveHeresyRimAbgr(tier); const steps = Math.max(36, snapPx((rx + ry) * 3.4));
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2 + p * 1.8; const ca = Math.cos(a); const sa = Math.sin(a);
    compositor.blendPixel(snapPx(cx + ca * (rx + 1.2)), snapPx(cy + sa * (ry + 1.2)), OBSIDIAN_CRIMSON_ABGR.backGlowMid, fade);
    compositor.blendPixel(snapPx(cx + ca * rx), snapPx(cy + sa * ry), i % 4 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, fade);
    compositor.blendPixel(snapPx(cx + ca * Math.max(1, rx - 1.2)), snapPx(cy + sa * Math.max(1, ry - 1.2)), OBSIDIAN_CRIMSON_ABGR.voidCore, fade);
  }
  drawObsidianRimGlowRing(compositor, cx, cy, Math.max(1, ry - 1), rx + toSize(4), tier, 0.48 * fade);
}

export function renderAttackerHeresyCrackle(
  compositor: DualBufferCompositor, tier: HeresyVisualTier, handX: number, handY: number,
  facing: FacingDirection, simTimeMs: number, ox = 0, oy = 0, targetX?: number, targetY?: number,
): void {
  if (!isHeresyActive(tier)) return;
  renderHeresyArcCrackle(compositor, {
    mode: 'local', originX: handX, originY: handY, targetX: targetX ?? handX + facing * 14, targetY: targetY ?? handY - 6,
    radiusPx: 13, tier, seed: 0x3e1e + (facing > 0 ? 7 : 19), simTimeMs, forkCount: tier === 'arch_heresy' ? 3 : 2, offsetX: ox, offsetY: oy,
  });
}
