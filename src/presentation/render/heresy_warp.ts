import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type ContractLanePreset, resolveAnchorTargetX } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INTERNAL_FLOOR_Y, snapPx, toPx, toSize } from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowSegment, isHeresyActive, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';

export const ECLIPSE_WARP_CROSSUP_MS = 160;
export const ECLIPSE_WARP_RETURN_MS = 110;
export const ECLIPSE_WARP_PREVIEW_HOLD_MS = 160;
export const ECLIPSE_WARP_PREVIEW_TOTAL_MS = ECLIPSE_WARP_CROSSUP_MS + ECLIPSE_WARP_PREVIEW_HOLD_MS + ECLIPSE_WARP_RETURN_MS;
export const ECLIPSE_WARP_SHRED_END_T = 0.25;
export const ECLIPSE_WARP_PINCH_END_T = 0.53;
export const ECLIPSE_WARP_HIDE_START_T = 0.25;
export const ECLIPSE_WARP_HIDE_END_T = 0.72;
export const ECLIPSE_WARP_MAX_STRIPS = 10;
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
  x: number; topY: number; bottomY: number; widthPx: number; alpha: number; hotTipAlpha: number; anchorGroup: 0 | 1;
}
export interface EclipseWarpWispSample {
  x: number; y: number; widthPx: number; heightPx: number; alpha: number;
}
export interface EclipseWarpSample {
  active: boolean; kind: EclipseWarpKind; phase: EclipseWarpPhase; progress: number; durationMs: number;
  fighterAlpha: number; isShredded: boolean; atDestination: boolean;
  threadVisible: boolean; threadAlpha: number;
  threadStartX: number; threadStartY: number; threadEndX: number; threadEndY: number;
  secondaryThreadVisible: boolean;
  secondaryThreadStartX: number; secondaryThreadStartY: number; secondaryThreadEndX: number; secondaryThreadEndY: number;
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
    strips.push({ x: 0, topY: 0, bottomY: 0, widthPx: 1, alpha: 0, hotTipAlpha: 0, anchorGroup: 0 });
  }
  const wisps: EclipseWarpWispSample[] = [];
  for (let i = 0; i < ECLIPSE_WARP_MAX_WISPS; i += 1) wisps.push({ x: 0, y: 0, widthPx: 2, heightPx: 3, alpha: 0 });
  return {
    active: false, kind: 'crossup', phase: 'inactive', progress: 0, durationMs: ECLIPSE_WARP_CROSSUP_MS,
    fighterAlpha: 1, isShredded: false, atDestination: false, threadVisible: false, threadAlpha: 0,
    threadStartX: 0, threadStartY: 0, threadEndX: 0, threadEndY: 0,
    secondaryThreadVisible: false, secondaryThreadStartX: 0, secondaryThreadStartY: 0, secondaryThreadEndX: 0, secondaryThreadEndY: 0,
    stripCount: 0, strips, wispCount: 0, wisps, tier: 'heresy',
  };
}

const RENDER_SCRATCH_SAMPLE = createEclipseWarpSample();

function populateStripsForAnchor(
  out: EclipseWarpSample, startIdx: number, stripCount: number, phase: EclipseWarpPhase, progress: number,
  originX: number, originY: number, destX: number, destY: number, bodyW: number, bodyH: number, seed: number, anchorGroup: 0 | 1,
): number {
  const safeOriginY = Math.min(ARENA_FLOOR_Y, originY);
  const safeDestY = Math.min(ARENA_FLOOR_Y, destY);
  const count = Math.max(6, Math.min(ECLIPSE_WARP_MAX_STRIPS, stripCount));
  for (let i = 0; i < count; i += 1) {
    const slot = out.strips[startIdx + i];
    if (!slot) continue;
    const normIdx = (i + 0.5) / count;
    const laneFrac = count > 1 ? i / (count - 1) - 0.5 : 0;
    const silhouetteArch = Math.pow(Math.sin(normIdx * Math.PI), 0.62);
    const hRand = stripHash01(seed + anchorGroup * 31, i);
    const hScale = (0.48 + 0.54 * silhouetteArch) * (0.86 + hRand * 0.22);
    const baseFootX = laneFrac * bodyW * 1.15;
    const footLift = (1 - silhouetteArch) * 5.5;
    slot.anchorGroup = anchorGroup;
    if (phase === 'vertical_shred') {
      const u = clamp01(progress / ECLIPSE_WARP_SHRED_END_T);
      const botY = Math.min(safeOriginY, safeOriginY - footLift * u - u * (1.5 + hRand * 3.5));
      const topY = botY - bodyH * hScale * (0.94 + u * 0.36);
      slot.x = originX + baseFootX * (0.92 + u * 0.32);
      slot.topY = topY;
      slot.bottomY = Math.min(ARENA_FLOOR_Y, Math.max(topY + 5, botY));
      slot.widthPx = Math.max(1, 2.2 - u * 0.8);
      slot.alpha = clamp01(0.62 + u * 0.38);
      slot.hotTipAlpha = clamp01(0.25 + u * 0.75);
    } else if (phase === 'stretch_pinch') {
      const u = clamp01((progress - ECLIPSE_WARP_SHRED_END_T) / (ECLIPSE_WARP_PINCH_END_T - ECLIPSE_WARP_SHRED_END_T));
      const dep = u < 0.5; const lu = dep ? u * 2 : (u - 0.5) * 2;
      const pinch = dep ? 1 - lu * 0.84 : 0.16 + lu * 0.84;
      const ax = dep ? originX : destX; const ay = dep ? safeOriginY : safeDestY;
      const sh = bodyH * hScale * (dep ? 1.28 - lu * 0.42 : 0.88 + lu * 0.38);
      const liftY = footLift + (dep ? lu : 1 - lu) * 6.5;
      slot.x = ax + baseFootX * pinch;
      slot.bottomY = Math.min(ARENA_FLOOR_Y, ay - liftY);
      slot.topY = Math.min(slot.bottomY - 5, slot.bottomY - sh);
      slot.widthPx = dep ? Math.max(1, 1.8 - lu * 0.8) : Math.max(1, 1.0 + lu * 0.9);
      slot.alpha = dep ? clamp01(1 - lu * 0.25) : clamp01(0.72 + lu * 0.28);
      slot.hotTipAlpha = 1.0;
    } else {
      const u = clamp01((progress - ECLIPSE_WARP_PINCH_END_T) / (1 - ECLIPSE_WARP_PINCH_END_T));
      const snapU = 1 - Math.pow(1 - u, 2.2);
      slot.x = destX + baseFootX * (1.24 - snapU * 0.3);
      slot.bottomY = Math.min(ARENA_FLOOR_Y, safeDestY - footLift * (1 - snapU));
      slot.topY = Math.min(slot.bottomY - 4, slot.bottomY - bodyH * hScale * (1.22 - snapU * 0.26));
      slot.widthPx = Math.max(1, 1.5 + snapU * 1.0);
      slot.alpha = u < 0.52 ? 0.96 : clamp01(1 - (u - 0.52) / 0.48);
      slot.hotTipAlpha = clamp01(1 - u * 1.45);
    }
  }
  return count;
}

// Pure closed-form scrub-safe 3-phase eclipse_warp_strips sampler (0 heap allocs when `out` provided)
export function sampleEclipseWarpStrips(
  params: EclipseWarpParams, out: EclipseWarpSample = createEclipseWarpSample(),
): EclipseWarpSample {
  const durationMs = Math.max(1, Number.isFinite(params.durationMs ?? 0) && (params.durationMs ?? 0) > 0 ? params.durationMs! : getEclipseWarpDefaultDurationMs(params.kind));
  const safeElapsed = Number.isFinite(params.elapsedMs) ? params.elapsedMs : -1;
  const tier: HeresyVisualTier = isHeresyActive(params.tier) ? params.tier! : 'heresy';
  out.kind = params.kind; out.durationMs = durationMs; out.tier = tier;
  if (safeElapsed < 0 || safeElapsed >= durationMs) {
    out.active = false; out.phase = 'inactive'; out.progress = safeElapsed >= durationMs ? 1 : 0;
    out.fighterAlpha = 1; out.isShredded = false; out.atDestination = safeElapsed >= durationMs;
    out.threadVisible = false; out.threadAlpha = 0; out.secondaryThreadVisible = false; out.stripCount = 0; out.wispCount = 0;
    return out;
  }
  const p = clamp01(safeElapsed / durationMs);
  const phase: EclipseWarpPhase = p < ECLIPSE_WARP_SHRED_END_T ? 'vertical_shred' : p < ECLIPSE_WARP_PINCH_END_T ? 'stretch_pinch' : 'reverse_materialize';
  out.active = true; out.phase = phase; out.progress = p; out.atDestination = p >= 0.39;
  if (p < 0.14) { out.fighterAlpha = clamp01(1 - p / 0.14); out.isShredded = p >= 0.06; }
  else if (p < ECLIPSE_WARP_HIDE_END_T) { out.fighterAlpha = 0; out.isShredded = true; }
  else { out.fighterAlpha = clamp01((p - ECLIPSE_WARP_HIDE_END_T) / 0.2); out.isShredded = out.fighterAlpha < 0.92; }

  const bodyW = Math.max(10, Number.isFinite(params.bodyWidthPx ?? 16) ? (params.bodyWidthPx ?? 16) : 16);
  const bodyH = Math.max(24, Number.isFinite(params.bodyHeightPx ?? 40) ? (params.bodyHeightPx ?? 40) : 40);
  const seed = params.seed ?? 0xec11;
  let totalStrips = populateStripsForAnchor(out, 0, tier === 'arch_heresy' ? 10 : 8, phase, p, params.originX, params.originY, params.destX, params.destY, bodyW, bodyH, seed, 0);
  if (params.secondaryAnchor) {
    const sa = params.secondaryAnchor;
    totalStrips += populateStripsForAnchor(out, totalStrips, 6, phase, p, sa.originX, sa.originY, sa.destX, sa.destY, bodyW * 0.72, bodyH * 0.72, seed + 97, 1);
  }
  out.stripCount = totalStrips;

  // ~20ms crisp 1px electric-crimson connecting thread during stretch_pinch window
  const threadCenterMs = durationMs * 0.39;
  const threadHalfMs = Math.min(11, durationMs * 0.11);
  const threadDistMs = Math.abs(safeElapsed - threadCenterMs);
  out.threadVisible = phase === 'stretch_pinch' && threadDistMs <= threadHalfMs;
  out.threadAlpha = out.threadVisible ? clamp01(1 - (threadDistMs / Math.max(1, threadHalfMs)) * 0.38) : 0;
  out.threadStartX = params.originX; out.threadStartY = Math.min(ARENA_FLOOR_Y - 6, params.originY - bodyH * 0.52);
  out.threadEndX = params.destX; out.threadEndY = Math.min(ARENA_FLOOR_Y - 6, params.destY - bodyH * 0.52);
  if (params.secondaryAnchor && out.threadVisible) {
    const sa = params.secondaryAnchor;
    out.secondaryThreadVisible = true;
    out.secondaryThreadStartX = sa.originX; out.secondaryThreadStartY = Math.min(ARENA_FLOOR_Y - 6, sa.originY - bodyH * 0.45);
    out.secondaryThreadEndX = sa.destX; out.secondaryThreadEndY = Math.min(ARENA_FLOOR_Y - 6, sa.destY - bodyH * 0.45);
  } else out.secondaryThreadVisible = false;

  if (phase === 'reverse_materialize') {
    const u = clamp01((p - ECLIPSE_WARP_PINCH_END_T) / (1 - ECLIPSE_WARP_PINCH_END_T));
    const wFade = clamp01(1 - u);
    const wCount = tier === 'arch_heresy' ? 4 : 3;
    const travelSign = params.destX >= params.originX ? 1 : -1;
    const safeDestY = Math.min(ARENA_FLOOR_Y, params.destY);
    out.wispCount = wFade > 0.04 ? wCount : 0;
    for (let i = 0; i < out.wispCount; i += 1) {
      const w = out.wisps[i];
      if (!w) continue;
      const frac = (i + 0.5) / wCount;
      w.x = params.destX - travelSign * (4 + u * (11 + i * 3.2));
      w.y = Math.min(ARENA_FLOOR_Y - 2, safeDestY - (8 + frac * (bodyH * 0.62)) - u * (4 + (i % 2) * 3.5));
      w.widthPx = Math.max(1.5, 4.2 - u * 2.4); w.heightPx = Math.max(1.5, 3.4 - u * 1.4);
      w.alpha = clamp01(wFade * (i % 2 === 0 ? 1.0 : 0.85));
    }
  } else out.wispCount = 0;
  return out;
}

function drawConnectingThread(
  compositor: DualBufferCompositor, sx0: number, sy0: number, sx1: number, sy1: number,
  tier: HeresyVisualTier, alpha: number, maxFloorY: number,
): void {
  const x0 = snapPx(sx0); const y0 = Math.min(maxFloorY, snapPx(sy0));
  const x1 = snapPx(sx1); const y1 = Math.min(maxFloorY, snapPx(sy1));
  const rimCol = resolveHeresyRimAbgr(tier);
  compositor.drawLineAlpha(x0, Math.min(maxFloorY, y0 + 1), x1, Math.min(maxFloorY, y1 + 1), OBSIDIAN_CRIMSON_ABGR.backGlowDeep, alpha * 0.9);
  compositor.drawLineAlpha(x0, y0, x1, y1, rimCol, alpha);
  compositor.blendPixel(x0, y0, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
  compositor.blendPixel(x1, y1, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
  drawObsidianRimGlowSegment(compositor, x0, y0, x1, y1, 0.5, 2.2, tier, 0.45 * alpha, maxFloorY);
  drawObsidianHotTipGlow(compositor, x0, y0, 0.72 * alpha, 2, maxFloorY);
  drawObsidianHotTipGlow(compositor, x1, y1, 0.72 * alpha, 2, maxFloorY);
}

export function renderEclipseWarpStrips(
  compositor: DualBufferCompositor, state: EclipseWarpVisualState | null | undefined, offsetX = 0, offsetY = 0,
): void {
  if (!state || !state.active) return;
  const sample = sampleEclipseWarpStrips(state, RENDER_SCRATCH_SAMPLE);
  if (!sample.active) return;
  const oxPx = toPx(offsetX); const oyPx = toPx(offsetY); const maxFloorY = INTERNAL_FLOOR_Y + oyPx;
  const rimCol = resolveHeresyRimAbgr(sample.tier);

  if (sample.threadVisible && sample.threadAlpha > 0.04) {
    drawConnectingThread(compositor, toPx(sample.threadStartX) + oxPx, toPx(sample.threadStartY) + oyPx, toPx(sample.threadEndX) + oxPx, toPx(sample.threadEndY) + oyPx, sample.tier, sample.threadAlpha, maxFloorY);
    if (sample.secondaryThreadVisible) {
      drawConnectingThread(compositor, toPx(sample.secondaryThreadStartX) + oxPx, toPx(sample.secondaryThreadStartY) + oyPx, toPx(sample.secondaryThreadEndX) + oxPx, toPx(sample.secondaryThreadEndY) + oyPx, sample.tier, sample.threadAlpha * 0.9, maxFloorY);
    }
  }
  for (let i = 0; i < sample.stripCount; i += 1) {
    const st = sample.strips[i];
    if (!st || st.alpha <= 0.04) continue;
    const cx = toPx(st.x) + oxPx;
    const topY = Math.min(maxFloorY - 4, toPx(st.topY) + oyPx);
    const botY = Math.min(maxFloorY, toPx(st.bottomY) + oyPx);
    const h = Math.max(4, botY - topY);
    const w = Math.max(1, Math.min(3, snapPx(st.widthPx)));
    const halfW = w >> 1;
    const bodyTop = topY + 2;
    const bodyH = Math.max(1, h - 4);
    compositor.fillRectAlpha(cx - halfW - 1, bodyTop, 1, bodyH, rimCol, st.alpha);
    compositor.fillRectAlpha(cx + halfW + (w % 2 === 0 ? 0 : 1), bodyTop, 1, bodyH, rimCol, st.alpha);
    compositor.fillRectAlpha(cx - halfW, bodyTop, w, bodyH, OBSIDIAN_CRIMSON_ABGR.voidCore, st.alpha);
    compositor.blendPixel(cx, topY, st.hotTipAlpha > 0.2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha);
    compositor.fillRectAlpha(cx - halfW, topY + 1, w, 1, rimCol, st.alpha);
    if (botY - 1 <= maxFloorY) compositor.blendPixel(cx, botY - 1, st.hotTipAlpha > 0.2 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, st.alpha);
    if (botY - 2 <= maxFloorY) compositor.fillRectAlpha(cx - halfW, botY - 2, w, 1, rimCol, st.alpha * 0.9);
    if (st.hotTipAlpha > 0.14) {
      drawObsidianHotTipGlow(compositor, cx, topY, 0.62 * st.alpha * st.hotTipAlpha, 1, maxFloorY);
    }
    drawObsidianRimGlowSegment(compositor, cx, bodyTop, cx, bodyTop + bodyH, Math.max(1, halfW + 0.5), halfW + 2, sample.tier, (sample.tier === 'arch_heresy' ? 0.48 : 0.34) * st.alpha, maxFloorY);
  }
  for (let i = 0; i < sample.wispCount; i += 1) {
    const wisp = sample.wisps[i];
    if (!wisp || wisp.alpha <= 0.04) continue;
    const wx = toPx(wisp.x) + oxPx; const wy = Math.min(maxFloorY - 2, toPx(wisp.y) + oyPx);
    const ww = Math.max(3, toSize(wisp.widthPx) + 2); const ch = Math.min(Math.max(2, toSize(wisp.heightPx)), Math.max(1, maxFloorY - wy));
    const tailDir = state.destX >= state.originX ? -1 : 1;
    compositor.fillRectAlpha(wx - 1, wy - 1, ww + 2, Math.min(ch + 1, maxFloorY - wy + 1), OBSIDIAN_CRIMSON_ABGR.voidCore, wisp.alpha * 0.85);
    compositor.fillRectAlpha(wx, wy, ww, ch, OBSIDIAN_CRIMSON_ABGR.backGlowBright, wisp.alpha);
    compositor.drawLineAlpha(wx, wy, wx + tailDir * (ww + 3), Math.min(maxFloorY, wy - 1), rimCol, wisp.alpha);
    compositor.blendPixel(wx, wy, OBSIDIAN_CRIMSON_ABGR.hotTip, wisp.alpha * 0.9);
    compositor.addLightPixel(wx, wy, 255, sample.tier === 'arch_heresy' ? 0 : 23, sample.tier === 'arch_heresy' ? 40 : 43, 0.42 * wisp.alpha);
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
    tier: state.tier, seed, fighterAlpha: sample.fighterAlpha, isShredded: sample.isShredded, threadVisible: sample.threadVisible,
  };
  return {
    active: true,
    rootX: sample.atDestination ? toX : fromX,
    facing: sample.atDestination ? (isRet ? 1 : -1) : baseFacing,
    fighterAlpha: sample.fighterAlpha,
    visual: state.visual,
  };
}
