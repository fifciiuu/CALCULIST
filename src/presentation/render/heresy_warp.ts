import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type ContractLanePreset, resolveAnchorTargetX } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INTERNAL_FLOOR_Y, RENDER_SCALE, toPx, toSize } from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  isHeresyActive, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';

export const ECLIPSE_WARP_CROSSUP_MS = 224;
export const ECLIPSE_WARP_RETURN_MS = 154;
export const ECLIPSE_WARP_PREVIEW_HOLD_MS = 180;
export const ECLIPSE_WARP_PREVIEW_TOTAL_MS = ECLIPSE_WARP_CROSSUP_MS + ECLIPSE_WARP_PREVIEW_HOLD_MS + ECLIPSE_WARP_RETURN_MS;
export const ECLIPSE_WARP_DEPART_END_T = 0.48;
export const ECLIPSE_WARP_ARRIVE_START_T = 0.52;
export const ECLIPSE_WARP_SHRED_END_T = 0.3;
export const ECLIPSE_WARP_PINCH_END_T = 0.6;
export const ECLIPSE_WARP_HIDE_START_T = 0.3;
export const ECLIPSE_WARP_HIDE_END_T = 0.68;
export const ECLIPSE_WARP_MIN_STRIPS = 10;
export const ECLIPSE_WARP_MAX_STRIPS = 14;
export const ECLIPSE_WARP_MAX_WISPS = 4;

export type EclipseWarpKind = 'crossup' | 'return';
export type EclipseWarpPhase = 'inactive' | 'vertical_shred' | 'stretch_pinch' | 'reverse_materialize';

export interface EclipseWarpAnchorPair {
  readonly originX: number; readonly originY: number; readonly destX: number; readonly destY: number;
}
export interface EclipseWarpParams {
  readonly kind: EclipseWarpKind; readonly elapsedMs: number; readonly durationMs?: number | undefined;
  readonly originX: number; readonly originY: number; readonly destX: number; readonly destY: number;
  readonly bodyWidthPx?: number | undefined; readonly bodyHeightPx?: number | undefined;
  readonly facing?: FacingDirection | undefined; readonly tier?: HeresyVisualTier | undefined;
  readonly seed?: number | undefined; readonly secondaryAnchor?: EclipseWarpAnchorPair | undefined;
}
export interface EclipseWarpStripSample {
  x: number; topY: number; bottomY: number; widthPx: number; alpha: number; hotTipAlpha: number;
  phaseOffset: number; anchorGroup: 0 | 1;
}
export interface EclipseWarpWispSample {
  x: number; y: number; widthPx: number; heightPx: number; alpha: number;
}
export interface EclipseWarpSample {
  active: boolean; kind: EclipseWarpKind; phase: EclipseWarpPhase; progress: number; durationMs: number;
  fighterAlpha: number; isShredded: boolean; atDestination: boolean;
  threadVisible: false; threadAlpha: 0;
  secondaryThreadVisible: false;
  stripCount: number; readonly strips: readonly EclipseWarpStripSample[];
  wispCount: number; readonly wisps: readonly EclipseWarpWispSample[]; tier: HeresyVisualTier;
}
export interface EclipseWarpVisualState {
  readonly active: boolean; readonly kind: EclipseWarpKind; readonly phase: EclipseWarpPhase;
  readonly progress: number; readonly elapsedMs: number; readonly durationMs: number;
  readonly originX: number; readonly originY: number; readonly destX: number; readonly destY: number;
  readonly bodyWidthPx: number; readonly bodyHeightPx: number; readonly facing: FacingDirection;
  readonly tier: HeresyVisualTier; readonly seed: number; readonly fighterAlpha: number;
  readonly isShredded: boolean; readonly threadVisible: boolean;
  readonly secondaryAnchor?: EclipseWarpAnchorPair | undefined;
}
export interface EclipseWarpPreviewState {
  active: boolean; totalElapsedMs: number; originX: number; destX: number;
  tier: HeresyVisualTier; seed: number; readonly sampleScratch: EclipseWarpSample;
  visual: EclipseWarpVisualState | null;
}

const SILHOUETTE_ZONES: readonly (readonly [number, number, number, number])[] = [
  [0.8, 0.9, 0.34, 0],
  [0.64, 0.78, 0.56, 0],
  [0.44, 0.62, 0.64, -0.14],
  [0.14, 0.36, 0.5, -0.06],
  [0.6, 0.74, 0.58, -0.1],
  [0.36, 0.54, 0.66, -0.18],
  [0.1, 0.28, 0.48, 0.04],
  [0.78, 0.88, 0.38, -0.04],
  [0.48, 0.66, 0.6, 0.06],
  [0.22, 0.42, 0.56, -0.12],
  [0.54, 0.72, 0.54, 0.08],
  [0.3, 0.48, 0.62, -0.16],
  [0.16, 0.34, 0.52, 0.06],
  [0.72, 0.84, 0.44, -0.08],
];

const STREAK_HEIGHT_TIERS_NATIVE: readonly (readonly [number, number])[] = [
  [6.0, 9.0],
  [10.5, 14.0],
  [15.0, 19.5],
];

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function stripHash01(seed: number, idx: number): number {
  let x = ((seed | 0) ^ Math.imul(idx + 1, 0x9e3779b1)) | 0;
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

export function getEclipseWarpDefaultDurationMs(kind: EclipseWarpKind): number {
  return kind === 'return' ? ECLIPSE_WARP_RETURN_MS : ECLIPSE_WARP_CROSSUP_MS;
}

export function createEclipseWarpSample(): EclipseWarpSample {
  const strips: EclipseWarpStripSample[] = [];
  for (let i = 0; i < ECLIPSE_WARP_MAX_STRIPS * 2; i += 1) {
    strips.push({ x: 0, topY: 0, bottomY: 0, widthPx: 1, alpha: 0, hotTipAlpha: 0, phaseOffset: 0, anchorGroup: 0 });
  }
  const wisps: EclipseWarpWispSample[] = [];
  for (let i = 0; i < ECLIPSE_WARP_MAX_WISPS; i += 1) wisps.push({ x: 0, y: 0, widthPx: 2, heightPx: 1, alpha: 0 });
  return {
    active: false, kind: 'crossup', phase: 'inactive', progress: 0, durationMs: ECLIPSE_WARP_CROSSUP_MS,
    fighterAlpha: 1, isShredded: false, atDestination: false,
    threadVisible: false, threadAlpha: 0, secondaryThreadVisible: false,
    stripCount: 0, strips, wispCount: 0, wisps, tier: 'heresy',
  };
}

const RENDER_SCRATCH_SAMPLE = createEclipseWarpSample();

function populateScatteredStreaksForAnchor(
  out: EclipseWarpSample, startIdx: number, stripCount: number, progress: number,
  originX: number, originY: number, destX: number, destY: number,
  bodyW: number, bodyH: number, facing: FacingDirection, seed: number, anchorGroup: 0 | 1,
): number {
  const safeOriginY = Math.min(ARENA_FLOOR_Y, originY);
  const safeDestY = Math.min(ARENA_FLOOR_Y, destY);
  const count = Math.max(ECLIPSE_WARP_MIN_STRIPS, Math.min(ECLIPSE_WARP_MAX_STRIPS, stripCount));
  const isDeparture = progress < 0.5;
  const anchorX = isDeparture ? originX : destX;
  const anchorY = isDeparture ? safeOriginY : safeDestY;
  const travelFacing = isDeparture ? facing : (-facing as FacingDirection);

  for (let i = 0; i < count; i += 1) {
    const slot = out.strips[startIdx + i];
    if (!slot) continue;
    const zone = SILHOUETTE_ZONES[i % SILHOUETTE_ZONES.length]!;
    const hSeed = seed + anchorGroup * 101;
    const rX = stripHash01(hSeed, i * 7 + 1);
    const rY = stripHash01(hSeed, i * 7 + 2);
    const rH = stripHash01(hSeed, i * 7 + 3);
    const rW = stripHash01(hSeed, i * 7 + 4);
    const stagger = stripHash01(hSeed, i * 7 + 5) * 0.16;

    const tierRange = STREAK_HEIGHT_TIERS_NATIVE[i % 3]!;
    const nativeH = tierRange[0] + rH * (tierRange[1] - tierRange[0]);
    const logicalH = nativeH / RENDER_SCALE;
    const laneNorm = count > 1 ? ((i * 5 + 2) % count) / (count - 1) - 0.5 : 0;
    const jitterX = (rX - 0.5) * (0.28 / Math.max(1, count * 0.14));
    const baseOffsetX = ((laneNorm * 1.1 + jitterX) * zone[2] * 1.45 + zone[3] * travelFacing) * bodyW;
    const yFrac = zone[0] + rY * (zone[1] - zone[0]);
    const baseCenterY = anchorY - bodyH * yFrac;

    slot.anchorGroup = anchorGroup;
    slot.phaseOffset = stagger;
    slot.widthPx = i % 3 === 1 || rW > 0.56 ? 2 : 1;

    if (isDeparture) {
      const winStart = stagger * 0.55;
      const winDur = 0.4;
      const du = (progress - winStart) / winDur;
      if (du <= 0 || du >= 1) {
        slot.x = anchorX + baseOffsetX;
        slot.bottomY = Math.min(ARENA_FLOOR_Y, baseCenterY + logicalH * 0.5);
        slot.topY = slot.bottomY - logicalH;
        slot.alpha = 0;
        slot.hotTipAlpha = 0;
        continue;
      }
      const envA = du < 0.2 ? du / 0.2 : du > 0.68 ? (1 - du) / 0.32 : 1;
      const stretch = 0.86 + Math.sin(du * Math.PI) * 0.2;
      const curH = Math.min(20 / RENDER_SCALE, Math.max(5.5 / RENDER_SCALE, logicalH * stretch));
      const lift = du * (2.0 + rY * 3.2);
      const spreadX = 1 + du * 0.18;
      const botY = Math.min(ARENA_FLOOR_Y, baseCenterY + curH * 0.5 - lift);
      slot.x = anchorX + baseOffsetX * spreadX;
      slot.bottomY = botY;
      slot.topY = botY - curH;
      slot.alpha = clamp01(envA * (0.86 + rW * 0.14));
      slot.hotTipAlpha = du > 0.14 && du < 0.84 && (i % 2 === 0 || rW > 0.5) ? clamp01(Math.sin(du * Math.PI)) : 0;
    } else {
      const winStart = ECLIPSE_WARP_ARRIVE_START_T + stagger * 0.55;
      const winDur = 0.4;
      const au = (progress - winStart) / winDur;
      if (au <= 0 || au >= 1) {
        slot.x = anchorX + baseOffsetX;
        slot.bottomY = Math.min(ARENA_FLOOR_Y, baseCenterY + logicalH * 0.5);
        slot.topY = slot.bottomY - logicalH;
        slot.alpha = 0;
        slot.hotTipAlpha = 0;
        continue;
      }
      const snapU = 1 - Math.pow(1 - au, 2.1);
      const envA = au < 0.22 ? au / 0.22 : au > 0.66 ? (1 - au) / 0.34 : 1;
      const stretch = 1.06 - snapU * 0.22;
      const curH = Math.min(20 / RENDER_SCALE, Math.max(5.5 / RENDER_SCALE, logicalH * stretch));
      const settleLift = (1 - snapU) * (2.2 + rY * 3.0);
      const spreadX = 1.18 - snapU * 0.2;
      const botY = Math.min(ARENA_FLOOR_Y, baseCenterY + curH * 0.5 - settleLift);
      slot.x = anchorX + baseOffsetX * spreadX;
      slot.bottomY = botY;
      slot.topY = botY - curH;
      slot.alpha = clamp01(envA * (0.88 + rW * 0.12));
      slot.hotTipAlpha = au < 0.76 && (i % 2 === 0 || rW > 0.48) ? clamp01(1 - au * 1.15) : 0;
    }
  }
  return count;
}

// Pure closed-form scrub-safe scattered silhouette-streak eclipse_warp_strips sampler (0 heap allocs when `out` provided)
export function sampleEclipseWarpStrips(
  params: EclipseWarpParams, out: EclipseWarpSample = createEclipseWarpSample(),
): EclipseWarpSample {
  const durationMs = Math.max(1, Number.isFinite(params.durationMs ?? 0) && (params.durationMs ?? 0) > 0 ? params.durationMs! : getEclipseWarpDefaultDurationMs(params.kind));
  const safeElapsed = Number.isFinite(params.elapsedMs) ? params.elapsedMs : -1;
  const tier: HeresyVisualTier = isHeresyActive(params.tier) ? params.tier! : 'heresy';
  out.kind = params.kind; out.durationMs = durationMs; out.tier = tier;
  out.threadVisible = false; out.threadAlpha = 0; out.secondaryThreadVisible = false;
  if (safeElapsed < 0 || safeElapsed >= durationMs) {
    out.active = false; out.phase = 'inactive'; out.progress = safeElapsed >= durationMs ? 1 : 0;
    out.fighterAlpha = 1; out.isShredded = false; out.atDestination = safeElapsed >= durationMs;
    out.stripCount = 0; out.wispCount = 0;
    return out;
  }
  const p = clamp01(safeElapsed / durationMs);
  const phase: EclipseWarpPhase = p < ECLIPSE_WARP_SHRED_END_T ? 'vertical_shred' : p < ECLIPSE_WARP_PINCH_END_T ? 'stretch_pinch' : 'reverse_materialize';
  out.active = true; out.phase = phase; out.progress = p; out.atDestination = p >= 0.5;
  if (p < ECLIPSE_WARP_HIDE_START_T) {
    out.fighterAlpha = clamp01(1 - p / 0.28);
    out.isShredded = p >= 0.06;
  } else if (p < ECLIPSE_WARP_HIDE_END_T) {
    out.fighterAlpha = 0;
    out.isShredded = true;
  } else {
    out.fighterAlpha = clamp01((p - ECLIPSE_WARP_HIDE_END_T) / 0.24);
    out.isShredded = out.fighterAlpha < 0.92;
  }

  const bodyW = Math.max(10, Number.isFinite(params.bodyWidthPx ?? 16) ? (params.bodyWidthPx ?? 16) : 16);
  const bodyH = Math.max(24, Number.isFinite(params.bodyHeightPx ?? 40) ? (params.bodyHeightPx ?? 40) : 40);
  const facing: FacingDirection = params.facing ?? (params.destX >= params.originX ? 1 : -1);
  const seed = params.seed ?? 0xec11;
  const primaryCount = tier === 'arch_heresy' ? 14 : 11;
  let totalStrips = populateScatteredStreaksForAnchor(
    out, 0, primaryCount, p, params.originX, params.originY, params.destX, params.destY, bodyW, bodyH, facing, seed, 0,
  );
  if (params.secondaryAnchor) {
    const sa = params.secondaryAnchor;
    totalStrips += populateScatteredStreaksForAnchor(
      out, totalStrips, 10, p, sa.originX, sa.originY, sa.destX, sa.destY, bodyW * 0.72, bodyH * 0.72, facing, seed + 97, 1,
    );
  }
  out.stripCount = totalStrips;

  if (p >= ECLIPSE_WARP_ARRIVE_START_T) {
    const u = clamp01((p - ECLIPSE_WARP_ARRIVE_START_T) / (1 - ECLIPSE_WARP_ARRIVE_START_T));
    const wFade = u < 0.14 ? u / 0.14 : clamp01(1 - (u - 0.14) / 0.86);
    const wCount = tier === 'arch_heresy' ? 4 : 3;
    const travelSign = params.destX >= params.originX ? 1 : -1;
    const safeDestY = Math.min(ARENA_FLOOR_Y, params.destY);
    out.wispCount = wFade > 0.04 ? wCount : 0;
    for (let i = 0; i < out.wispCount; i += 1) {
      const w = out.wisps[i];
      if (!w) continue;
      const frac = (i + 0.45) / wCount;
      w.x = params.destX - travelSign * (3.5 + u * (9.5 + i * 2.4));
      w.y = Math.min(ARENA_FLOOR_Y - 2, safeDestY - (7 + frac * (bodyH * 0.68)) - u * (3 + (i % 2) * 2.5));
      w.widthPx = Math.max(1.2, 3.2 - u * 1.8);
      w.heightPx = i % 2 === 0 ? 1 : 2;
      w.alpha = clamp01(wFade * (i % 2 === 0 ? 0.95 : 0.78));
    }
  } else {
    out.wispCount = 0;
  }
  return out;
}

export function renderEclipseWarpStrips(
  compositor: DualBufferCompositor, state: EclipseWarpVisualState | null | undefined, offsetX = 0, offsetY = 0,
): void {
  if (!state || !state.active) return;
  const sample = sampleEclipseWarpStrips(state, RENDER_SCRATCH_SAMPLE);
  if (!sample.active) return;
  const oxPx = toPx(offsetX); const oyPx = toPx(offsetY); const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const rimCol = resolveHeresyRimAbgr(sample.tier);
  const rimSide = state.destX >= state.originX ? 1 : -1;
  const cg = sample.tier === 'arch_heresy' ? 0 : 23;
  const cb = sample.tier === 'arch_heresy' ? 40 : 43;
  const glowScale = sample.tier === 'arch_heresy' ? 0.46 : 0.34;

  for (let i = 0; i < sample.stripCount; i += 1) {
    const st = sample.strips[i];
    if (!st || st.alpha <= 0.04) continue;
    const cx = toPx(st.x) + oxPx;
    const botY = Math.min(maxFloorY, toPx(st.bottomY) + oyPx);
    const rawH = Math.max(5, Math.min(20, botY - (toPx(st.topY) + oyPx)));
    const topY = botY - rawH;
    const w = st.widthPx >= 2 ? 2 : 1;
    const hotTop = st.hotTipAlpha > 0.22;

    if (w === 1) {
      const coreTop = topY + 2;
      const coreH = Math.max(1, rawH - 4);
      compositor.blendPixel(cx, topY, hotTop ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha);
      if (topY + 1 <= maxFloorY) compositor.blendPixel(cx, topY + 1, rimCol, st.alpha);
      compositor.fillRectAlpha(cx, coreTop, 1, Math.min(coreH, Math.max(0, maxFloorY - coreTop + 1)), OBSIDIAN_CRIMSON_ABGR.voidCore, st.alpha);
      if (botY - 2 <= maxFloorY && botY - 2 > coreTop) compositor.blendPixel(cx, botY - 2, rimCol, st.alpha * 0.92);
      if (botY - 1 <= maxFloorY) compositor.blendPixel(cx, botY - 1, hotTop && rawH >= 10 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha * 0.9);
      for (let py = topY + 1; py <= Math.min(maxFloorY, botY - 1); py += 1) {
        compositor.addLightPixel(cx + rimSide, py, 255, cg, cb, glowScale * st.alpha);
        compositor.addLightPixel(cx - rimSide, py, 255, cg, cb, glowScale * 0.4 * st.alpha);
      }
    } else {
      const rimX = cx + rimSide;
      const coreTop = topY + 1;
      const coreH = Math.max(1, rawH - 2);
      const clampedH = Math.min(coreH, Math.max(0, maxFloorY - coreTop + 1));
      compositor.blendPixel(cx, topY, rimCol, st.alpha * 0.9);
      compositor.fillRectAlpha(cx, coreTop, 1, clampedH, OBSIDIAN_CRIMSON_ABGR.voidCore, st.alpha);
      if (botY - 1 <= maxFloorY) compositor.blendPixel(cx, botY - 1, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, st.alpha * 0.9);
      compositor.blendPixel(rimX, topY, hotTop ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha);
      compositor.fillRectAlpha(rimX, coreTop, 1, clampedH, rimCol, st.alpha * 0.95);
      if (botY - 1 <= maxFloorY) compositor.blendPixel(rimX, botY - 1, hotTop && rawH >= 11 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha * 0.9);
      for (let py = coreTop; py <= Math.min(maxFloorY, botY - 1); py += 1) {
        compositor.addLightPixel(rimX + rimSide, py, 255, cg, cb, glowScale * st.alpha);
      }
    }
    if (hotTop) {
      drawObsidianHotTipGlow(compositor, w === 2 ? cx + rimSide : cx, topY, 0.56 * st.alpha * st.hotTipAlpha, 1, maxFloorY);
    }
  }

  for (let i = 0; i < sample.wispCount; i += 1) {
    const wisp = sample.wisps[i];
    if (!wisp || wisp.alpha <= 0.04) continue;
    const wx = toPx(wisp.x) + oxPx; const wy = Math.min(maxFloorY - 1, toPx(wisp.y) + oyPx);
    const tailLen = Math.max(3, toSize(wisp.widthPx) + 1);
    const tailDir = state.destX >= state.originX ? -1 : 1;
    if (wy + 1 <= maxFloorY) compositor.drawLineAlpha(wx, wy + 1, wx + tailDir * tailLen, Math.min(maxFloorY, wy), OBSIDIAN_CRIMSON_ABGR.voidCore, wisp.alpha * 0.85);
    compositor.drawLineAlpha(wx, wy, wx + tailDir * tailLen, Math.max(0, wy - 1), rimCol, wisp.alpha);
    compositor.blendPixel(wx, wy, OBSIDIAN_CRIMSON_ABGR.hotTip, wisp.alpha * 0.9);
    compositor.addLightPixel(wx, wy, 255, cg, cb, 0.36 * wisp.alpha);
  }
}

export function createEclipseWarpPreview(): EclipseWarpPreviewState {
  return { active: false, totalElapsedMs: 0, originX: 114, destX: 396, tier: 'heresy', seed: 0xec11, sampleScratch: createEclipseWarpSample(), visual: null };
}

export function startEclipseWarpPreview(
  state: EclipseWarpPreviewState,
  input: { readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number; readonly defenderBodyHalfW: number; readonly lanePreset: ContractLanePreset; readonly tier: HeresyVisualTier },
): void {
  const crossup = resolveAnchorTargetX('crossup', {
    attackerHomeX: input.attackerHomeX, dashX: input.dashX, targetFootX: input.defenderHomeX,
    targetBodyHalfW: input.defenderBodyHalfW, attackerBodyHalfW: 9, facing: 1, lanePreset: input.lanePreset,
  });
  state.active = true; state.totalElapsedMs = 0; state.originX = input.attackerHomeX; state.destX = crossup.x;
  state.tier = isHeresyActive(input.tier) ? input.tier : 'heresy'; state.seed = 0xec11; state.visual = null;
}

export function clearEclipseWarpPreview(state: EclipseWarpPreviewState): void {
  state.active = false; state.totalElapsedMs = 0; state.visual = null;
}

export function stepEclipseWarpPreview(
  state: EclipseWarpPreviewState, simDtMs: number, bodyWidthPx: number, bodyHeightPx: number,
): { readonly active: boolean; readonly rootX: number; readonly facing: FacingDirection; readonly fighterAlpha: number; readonly visual: EclipseWarpVisualState | null } | null {
  if (!state.active) return null;
  state.totalElapsedMs += Math.max(0, simDtMs);
  const t = state.totalElapsedMs;
  const crossEnd = ECLIPSE_WARP_CROSSUP_MS;
  const holdEnd = crossEnd + ECLIPSE_WARP_PREVIEW_HOLD_MS;
  if (t >= holdEnd + ECLIPSE_WARP_RETURN_MS) {
    clearEclipseWarpPreview(state);
    return { active: false, rootX: state.originX, facing: 1, fighterAlpha: 1, visual: null };
  }
  if (t >= crossEnd && t < holdEnd) {
    state.visual = null;
    return { active: true, rootX: state.destX, facing: -1, fighterAlpha: 1, visual: null };
  }
  const isRet = t >= holdEnd;
  const localMs = isRet ? t - holdEnd : t;
  const durMs = isRet ? ECLIPSE_WARP_RETURN_MS : ECLIPSE_WARP_CROSSUP_MS;
  const fromX = isRet ? state.destX : state.originX;
  const toX = isRet ? state.originX : state.destX;
  const baseFacing: FacingDirection = isRet ? -1 : 1;
  const seed = isRet ? state.seed + 53 : state.seed;
  const sample = sampleEclipseWarpStrips(
    { kind: isRet ? 'return' : 'crossup', elapsedMs: localMs, durationMs: durMs, originX: fromX, originY: ARENA_FLOOR_Y, destX: toX, destY: ARENA_FLOOR_Y, bodyWidthPx, bodyHeightPx, facing: baseFacing, tier: state.tier, seed },
    state.sampleScratch,
  );
  state.visual = {
    active: true, kind: isRet ? 'return' : 'crossup', phase: sample.phase, progress: sample.progress, elapsedMs: localMs, durationMs: durMs,
    originX: fromX, originY: ARENA_FLOOR_Y, destX: toX, destY: ARENA_FLOOR_Y, bodyWidthPx, bodyHeightPx, facing: baseFacing,
    tier: state.tier, seed, fighterAlpha: sample.fighterAlpha, isShredded: sample.isShredded, threadVisible: false,
  };
  return {
    active: true,
    rootX: sample.atDestination ? toX : fromX,
    facing: sample.atDestination ? (isRet ? 1 : -1) : baseFacing,
    fighterAlpha: sample.fighterAlpha,
    visual: state.visual,
  };
}
