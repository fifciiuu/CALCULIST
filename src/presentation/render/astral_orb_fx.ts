import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, mixAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import { type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianRimGlowRing, isHeresyActive, renderHeresyCollapsingStar, renderHeresyOrbBurst, renderHeresyOrbSphere, resolveHeresyRimAbgr, resolveHeresyRimHex } from './heresy_vfx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const ASTRAL_ORB_BASE_PALETTE = {
  deepHex: '#14532d', midHex: '#3f8f29', coreHex: '#84cc16', hotHex: '#ecfccb',
  dustHex: '#bef264', glowHex: '#84cc16', inkHex: INK_CONTOUR_HEX,
} as const;

export const ASTRAL_ORB_FLOURISH_DURATION_MS = 2000;
export const ASTRAL_ORB_FLOURISH_SNAP_MS = 1050;
export const ASTRAL_ORB_FLOURISH_BURST_END_MS = 1600;
export const ASTRAL_ORB_FLOURISH_SHARD_COUNT = 3;
export const ASTRAL_ORB_FLOURISH_SPARK_COUNT = 8;

const ORB_DEEP = hexToAbgr(ASTRAL_ORB_BASE_PALETTE.deepHex);
const ORB_MID = hexToAbgr(ASTRAL_ORB_BASE_PALETTE.midHex);
const ORB_CORE = hexToAbgr(ASTRAL_ORB_BASE_PALETTE.coreHex);
const ORB_HOT = hexToAbgr(ASTRAL_ORB_BASE_PALETTE.hotHex);
const ORB_DUST = hexToAbgr(ASTRAL_ORB_BASE_PALETTE.dustHex);
const ORB_DIM_DEEP = hexToAbgr('#123622');
const ORB_DIM_MID = hexToAbgr('#2b5c34');
const ORB_DIM_CORE = hexToAbgr('#588142');
const OVERDRIVE_RIM = hexToAbgr('#48d6ff');
const OVERDRIVE_MID = hexToAbgr('#bae6fd');
const OVERDRIVE_CORE = hexToAbgr('#ffffff');
const BACKLASH_DARK = hexToAbgr('#7f1d1d');
const BACKLASH_VOID = hexToAbgr('#1a0812');
const BACKLASH_CORE = hexToAbgr('#dc2626');
const BACKLASH_HOT = hexToAbgr('#fecaca');
const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export type AstralOrbSphereKind = 'orb_normal' | 'orb_graze' | 'orb_whiff';
export type AstralOrbCosmicMoteKind = 'orbit_dust' | 'comet_ember' | 'star_mote';

export interface AstralOrbWeaponVisual {
  readonly x: number; readonly y: number; readonly phaseRad: number; readonly bobFrame: number;
  readonly glowIntensity: number; readonly isCritOverdrive: boolean;
  readonly isBacklashFlare: boolean; readonly hidden: boolean;
  readonly surrenderDimT?: number | undefined;
}
export interface AstralOrbMoteSample {
  readonly x: number; readonly y: number; readonly sizePx: number; readonly isBright: boolean;
}
export interface AstralOrbCosmicMoteVisual {
  readonly kind: AstralOrbCosmicMoteKind; readonly x: number; readonly y: number;
  readonly prevX: number; readonly prevY: number; readonly alpha: number;
  readonly sizePx: number; readonly ageMs: number; readonly maxLifeMs: number;
  readonly isCritOverdrive: boolean; readonly isBacklash: boolean; readonly dissolving: boolean;
}
export interface AstralOrbBacklashPulseVisual {
  readonly phase: 'pinch' | 'implode'; readonly x: number; readonly y: number; readonly progress: number;
}
export interface AstralOrbGravitySphereVisual {
  readonly kind: AstralOrbSphereKind; readonly x: number; readonly y: number; readonly progress: number;
  readonly pulsePhaseRad: number; readonly implosionProgress: number; readonly radiusPx: number;
  readonly motes: readonly AstralOrbMoteSample[];
}
export interface AstralOrbTrailPoint { readonly x: number; readonly y: number; }
export interface AstralOrbCritShardVisual {
  readonly shardIndex: 0 | 1 | 2; readonly x: number; readonly y: number; readonly angleRad: number;
  readonly scale: number; readonly diving: boolean; readonly trail: readonly AstralOrbTrailPoint[];
}
export interface AstralOrbCollapsingStarVisual {
  readonly x: number; readonly y: number; readonly startY: number; readonly targetY: number;
  readonly phase: 'inhale' | 'collapse'; readonly progress: number; readonly spinRad: number;
}
export interface AstralOrbImpactBurstVisual {
  readonly x: number; readonly y: number; readonly progress: number; readonly radiusPx: number;
  readonly isCritOverdrive: boolean; readonly isHorizontalStarFlare: boolean;
}
export interface AstralOrbSmokeCurlVisual { readonly x: number; readonly y: number; readonly progress: number; }
export interface AstralOrbReformVisual {
  readonly x: number; readonly y: number; readonly progress: number; readonly isCritOverdrive: boolean;
}
export interface AstralOrbSceneSnapshot {
  readonly orb: AstralOrbWeaponVisual | null; readonly spheres: readonly AstralOrbGravitySphereVisual[];
  readonly critShards: readonly AstralOrbCritShardVisual[]; readonly collapsingStar: AstralOrbCollapsingStarVisual | null;
  readonly impactBursts: readonly AstralOrbImpactBurstVisual[]; readonly cosmicMotes: readonly AstralOrbCosmicMoteVisual[];
  readonly backlashPulse: AstralOrbBacklashPulseVisual | null; readonly smokeCurl: AstralOrbSmokeCurlVisual | null;
  readonly reform?: AstralOrbReformVisual | null | undefined;
}
export interface AstralOrbWeaponRenderOptions {
  readonly sockets: SkeletonSockets; readonly facing: FacingDirection; readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster'; readonly orbState?: AstralOrbWeaponVisual | null | undefined;
  readonly customOriginX?: number | undefined; readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined; readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined; readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined; readonly isCritOverdrive?: boolean | undefined; readonly heresyTier?: HeresyVisualTier | undefined;
}
export interface AstralOrbFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number; readonly centerX: number; readonly centerY: number; readonly facing: FacingDirection;
}
export interface AstralOrbTriShardSample {
  readonly shardIndex: 0 | 1 | 2; readonly x: number; readonly y: number;
  readonly angleRad: number; readonly scale: number; readonly trail: readonly AstralOrbTrailPoint[];
}
export interface AstralOrbSnapSparkSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function rasterizeAstralOrbState(
  scale = 1, dimmedHolster = false, isCritOverdrive = false, isBacklashFlare = false, surrenderDimT = 0, heresyTier: HeresyVisualTier = 'none',
): void {
  const dt = clamp01(surrenderDimT);
  const hOn = isHeresyActive(heresyTier) && dt <= 0.01 && !dimmedHolster && !isBacklashFlare;
  const deep = dt > 0.01 ? mixAbgr(ORB_DEEP, hexToAbgr('#0b1812'), dt) : dimmedHolster ? ORB_DIM_DEEP : isBacklashFlare ? BACKLASH_DARK : hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : isCritOverdrive ? OVERDRIVE_RIM : ORB_DEEP;
  const mid = dt > 0.01 ? mixAbgr(ORB_MID, hexToAbgr('#162d21'), dt) : dimmedHolster ? ORB_DIM_MID : isBacklashFlare ? BACKLASH_CORE : hOn ? resolveHeresyRimAbgr(heresyTier) : isCritOverdrive ? OVERDRIVE_MID : ORB_MID;
  const core = dt > 0.01 ? mixAbgr(ORB_CORE, hexToAbgr('#26482b'), dt) : dimmedHolster ? ORB_DIM_CORE : isBacklashFlare ? BACKLASH_CORE : hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : isCritOverdrive ? OVERDRIVE_CORE : ORB_CORE;
  const hot = dt > 0.01 ? mixAbgr(ORB_HOT, hexToAbgr('#86b84b'), dt) : dimmedHolster ? ORB_DIM_CORE : isBacklashFlare ? BACKLASH_HOT : hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : OVERDRIVE_CORE;

  // Octagonal pixel sphere so flushWeaponBuffer emits a crisp 1px #08070d contour
  plotWeaponRotRect(1, 0, -4.2, 4.2, -2.2, 2.2, deep, scale);
  plotWeaponRotRect(1, 0, -2.2, 2.2, -4.2, 4.2, deep, scale);
  plotWeaponRotRect(1, 0, -3.4, 3.4, -3.4, 3.4, deep, scale);
  plotWeaponRotRect(1, 0, -3.2, 2.8, -2.2, 2.0, mid, scale);
  plotWeaponRotRect(1, 0, -2.2, 2.0, -3.2, 2.6, mid, scale);
  plotWeaponRotRect(1, 0, -2.2, 1.4, -2.2, 1.2, core, scale);
  plotWeaponRotRect(1, 0, -2.0, -0.3, -2.2, -0.5, hot, scale);
}

function drawOrbDustRingHalf(
  compositor: DualBufferCompositor, cxPx: number, cyPx: number, phaseRad: number,
  drawBackHalf: boolean, isCritOverdrive: boolean, isBacklashFlare: boolean, opacity: number, heresyTier: HeresyVisualTier = 'none',
): void {
  const rx = 8.8 * RENDER_SCALE; const ry = 3.3 * RENDER_SCALE; const ct = Math.cos(-0.26); const st = Math.sin(-0.26);
  const hOn = isHeresyActive(heresyTier) && !isBacklashFlare;
  const hotCol = isBacklashFlare ? BACKLASH_HOT : hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : isCritOverdrive ? OVERDRIVE_CORE : ORB_HOT;
  const brightCol = isBacklashFlare ? BACKLASH_CORE : hOn ? resolveHeresyRimAbgr(heresyTier) : isCritOverdrive ? OVERDRIVE_MID : ORB_DUST;
  const midCol = isBacklashFlare ? BACKLASH_DARK : hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : isCritOverdrive ? OVERDRIVE_RIM : ORB_CORE;

  for (let i = 0; i < 6; i += 1) {
    const a = phaseRad + (i / 6) * Math.PI * 2;
    const depth = Math.sin(a);
    if (drawBackHalf ? depth >= 0 : depth < 0) continue;
    const lx = Math.cos(a) * rx; const ly = depth * ry;
    const px = snapPx(cxPx + lx * ct - ly * st); const py = snapPx(cyPx + lx * st + ly * ct);
    const alpha = opacity * (drawBackHalf ? 0.8 : 1.0);
    const isLead = i % 2 === 0;
    compositor.fillRectAlpha(px - 1, py - 1, isLead ? 4 : 3, 3, INK_ABGR, alpha * 0.9);
    if (isLead) {
      compositor.blendPixel(px, py, hotCol, alpha);
      compositor.blendPixel(px + 1, py, brightCol, alpha);
    } else {
      compositor.blendPixel(px, py, midCol, alpha);
    }
  }
}

export function renderAstralOrbWeapon(compositor: DualBufferCompositor, options: AstralOrbWeaponRenderOptions): void {
  const oxPx = toPx(options.offsetX ?? 0); const oyPx = toPx(options.offsetY ?? 0);
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;
  const hitFlash = options.hitFlashHex ?? null; const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;
  const glowMixHex = options.glowMixHex ?? null; const glowMixAmount = options.glowMixAmount ?? 0;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster; const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x - 3 * options.facing + sway; const hy = holster.y + 3 + Math.abs(sway) * 0.25;
    resetWeaponBuffer(); rasterizeAstralOrbState(BACK_HOLSTER_SCALE, true, false, false);
    flushWeaponBuffer(compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS, hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount);
    return;
  }

  const orb = options.orbState ?? null;
  if (orb?.hidden) return;
  const hand = options.sockets.hand_main;
  const sx = toPx(options.customOriginX ?? orb?.x ?? (hand.x + 2.8 * options.facing)) + oxPx;
  const sy = toPx(options.customOriginY ?? orb?.y ?? (hand.y - 4.2)) + oyPx;
  const overdrive = orb?.isCritOverdrive === true || options.isCritOverdrive === true;
  const backlash = orb?.isBacklashFlare === true; const phaseRad = orb?.phaseRad ?? 0;
  const dimT = clamp01(orb?.surrenderDimT ?? 0);
  const ringOpacity = opacity * clamp01(1 - dimT * 1.15);

  const hTier: HeresyVisualTier = options.heresyTier ?? 'none';
  if (!ghostTint && ringOpacity > 0.03) drawOrbDustRingHalf(compositor, sx, sy, phaseRad, true, overdrive, backlash, ringOpacity, hTier);
  resetWeaponBuffer(); rasterizeAstralOrbState(1.0, false, overdrive, backlash, dimT, hTier);
  flushWeaponBuffer(compositor, sx, sy, options.facing, options.biomeRimHex, 1.0, hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount);
  if (!ghostTint && opacity > 0.35) {
    if (ringOpacity > 0.03) drawOrbDustRingHalf(compositor, sx, sy, phaseRad, false, overdrive, backlash, ringOpacity, hTier);
    const glowInt = orb?.glowIntensity ?? 0.38;
    if (isHeresyActive(hTier) && !backlash && dimT <= 0.01) drawObsidianRimGlowRing(compositor, sx, sy, 3.5, toSize(overdrive ? 11 : 8), hTier, Math.max(0.36, glowInt) * opacity);
    else compositor.drawQuantizedGlow(sx, sy, toSize(overdrive ? 11 : dimT > 0.5 ? 5 : 8), backlash ? '#dc2626' : overdrive ? DEFAULT_HERO_VFX_PROFILE.critGlow : ASTRAL_ORB_BASE_PALETTE.glowHex, glowInt * opacity, overdrive ? 3 : 2);
  }
}

function drawInkPixelCircle(
  compositor: DualBufferCompositor, cx: number, cy: number, radius: number,
  fillAbgr: number, coreAbgr: number, hotAbgr: number, alpha: number,
): void {
  const r = Math.max(2, snapPx(radius));
  const rInk2 = (r + 1) * (r + 1); const rFill2 = r * r;
  const rCore2 = Math.max(1, (r - 1.4) * (r - 1.4));
  for (let dy = -(r + 1); dy <= r + 1; dy += 1) {
    for (let dx = -(r + 1); dx <= r + 1; dx += 1) {
      const d2 = dx * dx + dy * dy;
      if (d2 > rInk2) continue;
      if (d2 > rFill2) compositor.blendPixel(cx + dx, cy + dy, INK_ABGR, alpha);
      else if (d2 <= rCore2) compositor.blendPixel(cx + dx, cy + dy, dx <= 0 && dy <= 0 && d2 <= Math.max(1, rCore2 * 0.45) ? hotAbgr : coreAbgr, alpha);
      else compositor.blendPixel(cx + dx, cy + dy, fillAbgr, alpha);
    }
  }
}

export function renderAstralOrbGravitySphere(compositor: DualBufferCompositor, sphere: AstralOrbGravitySphereVisual, ox = 0, oy = 0, heresyTier: HeresyVisualTier = 'none'): void {
  if (isHeresyActive(heresyTier) && sphere.kind !== 'orb_whiff') { renderHeresyOrbSphere(compositor, sphere, ox, oy, heresyTier); return; }
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const sx = toPx(sphere.x) + oxPx; const sy = toPx(sphere.y) + oyPx;
  const isWhiff = sphere.kind === 'orb_whiff';
  const fade = isWhiff ? clamp01(1 - sphere.progress * 0.72) : 1;
  if (fade <= 0.04) return;
  const pinch = clamp01(sphere.implosionProgress);
  const effRadius = Math.max(3, (sphere.radiusPx + Math.sin(sphere.pulsePhaseRad) * 0.65) * (1 - pinch * 0.56) * RENDER_SCALE);

  if (isWhiff) {
    const jitter = Math.sin(sphere.pulsePhaseRad * 2.4) * 1.4 * RENDER_SCALE;
    drawInkPixelCircle(compositor, snapPx(sx + jitter), sy, Math.max(3, effRadius * 0.78), hexToAbgr('#4e485c'), hexToAbgr('#8f889e'), hexToAbgr('#d4d0de'), fade);
    compositor.drawQuantizedGlow(sx, sy, toSize(6), ASTRAL_ORB_BASE_PALETTE.glowHex, 0.16 * fade, 2);
    return;
  }

  for (let i = 0; i < sphere.motes.length; i += 1) {
    const m = sphere.motes[i];
    if (!m) continue;
    const mx = toPx(m.x) + oxPx; const my = toPx(m.y) + oyPx; const sz = Math.max(1, m.sizePx);
    compositor.fillRectAlpha(mx - 1, my - 1, sz + 2, sz + 2, INK_ABGR, 0.9);
    compositor.fillRectAlpha(mx, my, sz, sz, m.isBright ? ORB_HOT : ORB_DUST, 1);
  }
  if (pinch > 0.06) {
    const ringR = toSize((sphere.radiusPx + 5) * (1 - pinch * 0.68), 4);
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * Math.PI * 2 + sphere.pulsePhaseRad;
      compositor.blendPixel(sx + Math.cos(a) * ringR, sy + Math.sin(a) * ringR + 1, INK_ABGR, 0.85);
      compositor.blendPixel(sx + Math.cos(a) * ringR, sy + Math.sin(a) * ringR, i % 2 === 0 ? ORB_HOT : ORB_CORE, 1);
    }
  }
  drawInkPixelCircle(compositor, sx, sy, effRadius, ORB_DEEP, pinch > 0.45 ? ORB_HOT : ORB_CORE, pinch > 0.35 ? OVERDRIVE_CORE : ORB_HOT, fade);
  compositor.drawQuantizedGlow(sx, sy, effRadius + toSize(6), ASTRAL_ORB_BASE_PALETTE.glowHex, (0.44 + pinch * 0.24) * fade, 3);
}

function drawGeometricShard(
  compositor: DualBufferCompositor, cxPx: number, cyPx: number, angleRad: number, scale: number,
  rimAbgr: number, coreAbgr: number, hotAbgr: number, glowHex: string, alpha = 1,
): void {
  const len = Math.max(4, 5.2 * scale * RENDER_SCALE); const wid = Math.max(2.5, 2.7 * scale * RENDER_SCALE);
  const ca = Math.cos(angleRad); const sa = Math.sin(angleRad);
  const px = -sa; const py = ca;
  const tipX = cxPx + ca * len; const tipY = cyPx + sa * len;
  const tailX = cxPx - ca * (len * 0.85); const tailY = cyPx - sa * (len * 0.85);
  const sideAX = cxPx + px * wid; const sideAY = cyPx + py * wid;
  const sideBX = cxPx - px * wid; const sideBY = cyPx - py * wid;
  const edges: readonly (readonly [number, number, number, number])[] = [
    [tipX, tipY, sideAX, sideAY], [sideAX, sideAY, tailX, tailY],
    [tailX, tailY, sideBX, sideBY], [sideBX, sideBY, tipX, tipY],
  ];
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]!;
    compositor.drawLineAlpha(e[0], e[1] + 1, e[2], e[3] + 1, INK_ABGR, alpha);
    compositor.drawLineAlpha(e[0], e[1] - 1, e[2], e[3] - 1, INK_ABGR, alpha);
    compositor.drawLineAlpha(e[0] + 1, e[1], e[2] + 1, e[3], INK_ABGR, alpha);
    compositor.drawLineAlpha(e[0] - 1, e[1], e[2] - 1, e[3], INK_ABGR, alpha);
  }
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i]!;
    compositor.drawLineAlpha(e[0], e[1], e[2], e[3], rimAbgr, alpha);
  }
  compositor.drawLineAlpha(tailX * 0.4 + cxPx * 0.6, tailY * 0.4 + cyPx * 0.6, tipX * 0.72 + cxPx * 0.28, tipY * 0.72 + cyPx * 0.28, coreAbgr, alpha);
  compositor.drawLineAlpha(sideAX * 0.55 + cxPx * 0.45, sideAY * 0.55 + cyPx * 0.45, sideBX * 0.55 + cxPx * 0.45, sideBY * 0.55 + cyPx * 0.45, coreAbgr, alpha);
  compositor.fillRectAlpha(snapPx(cxPx) - 1, snapPx(cyPx) - 1, 3, 3, hotAbgr, alpha);
  compositor.drawQuantizedGlow(cxPx, cyPx, Math.max(8, len + toSize(4)), glowHex, 0.48 * alpha, 2);
}

export function renderAstralOrbCritShard(
  compositor: DualBufferCompositor, shard: AstralOrbCritShardVisual, ox = 0, oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, 'hero_overdrive');
  const rimAbgr = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
  const coreAbgr = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr('#f8fafc');
  const glowHex = hOn ? resolveHeresyRimHex(heresyTier) : pal.glowHex;
  if (shard.trail.length >= 2) {
    for (let i = 0; i < shard.trail.length - 1; i += 1) {
      const a = shard.trail[i]!; const b = shard.trail[i + 1]!;
      const ax = toPx(a.x) + oxPx; const ay = toPx(a.y) + oyPx;
      const bx = toPx(b.x) + oxPx; const by = toPx(b.y) + oyPx;
      const frac = (i + 1) / shard.trail.length;
      compositor.drawLineAlpha(ax, ay + 1, bx, by + 1, INK_ABGR, frac * 0.85);
      compositor.drawLineAlpha(ax, ay, bx, by, frac > 0.6 ? coreAbgr : rimAbgr, frac);
      if (shard.diving && i % 2 === 0 && !hOn) compositor.drawQuantizedGlow(bx, by, toSize(6), glowHex, 0.32 * frac, 2);
    }
  }
  drawGeometricShard(compositor, toPx(shard.x) + oxPx, toPx(shard.y) + oyPx, shard.angleRad, shard.scale, rimAbgr, coreAbgr, hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : OVERDRIVE_CORE, glowHex, 1);
}

function drawInkBackedEllipse(
  compositor: DualBufferCompositor, cx: number, cy: number, rx: number, ry: number,
  coreCol: number, rimCol: number, goldCol: number, fade: number, spinRad = 0,
): void {
  const steps = Math.max(56, snapPx((rx + ry) * 4.4));
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const ca = Math.cos(a); const sa = Math.sin(a);
    compositor.blendPixel(snapPx(cx + ca * (rx + 1.25)), snapPx(cy + sa * (ry + 1.25)), INK_ABGR, fade);
    compositor.blendPixel(snapPx(cx + ca * Math.max(1, rx - 1.25)), snapPx(cy + sa * Math.max(1, ry - 1.25)), INK_ABGR, fade);
  }
  for (let i = 0; i < steps; i += 1) {
    const a = spinRad + (i / steps) * Math.PI * 2;
    const fx = snapPx(cx + Math.cos(a) * rx); const fy = snapPx(cy + Math.sin(a) * ry);
    compositor.blendPixel(fx, fy, i % 4 === 0 ? coreCol : i % 2 === 0 ? rimCol : goldCol, fade);
  }
}

function drawInkBackedCross(
  compositor: DualBufferCompositor, cx: number, cy: number, halfX: number, halfY: number,
  coreCol: number, fade: number,
): void {
  const hx = Math.max(2, snapPx(halfX)); const hy = Math.max(2, snapPx(halfY));
  compositor.drawLineAlpha(cx - hx - 1, cy - 1, cx + hx + 1, cy - 1, INK_ABGR, fade);
  compositor.drawLineAlpha(cx - hx - 1, cy + 1, cx + hx + 1, cy + 1, INK_ABGR, fade);
  compositor.drawLineAlpha(cx - 1, cy - hy - 1, cx - 1, cy + hy + 1, INK_ABGR, fade);
  compositor.drawLineAlpha(cx + 1, cy - hy - 1, cx + 1, cy + hy + 1, INK_ABGR, fade);
  compositor.blendPixel(cx - hx - 1, cy, INK_ABGR, fade);
  compositor.blendPixel(cx + hx + 1, cy, INK_ABGR, fade);
  compositor.blendPixel(cx, cy - hy - 1, INK_ABGR, fade);
  compositor.blendPixel(cx, cy + hy + 1, INK_ABGR, fade);
  compositor.drawLineAlpha(cx - hx, cy, cx + hx, cy, coreCol, fade);
  compositor.drawLineAlpha(cx, cy - hy, cx, cy + hy, coreCol, fade);
}

export function renderAstralOrbCollapsingStar(compositor: DualBufferCompositor, star: AstralOrbCollapsingStarVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none'): void {
  if (isHeresyActive(heresyTier)) { renderHeresyCollapsingStar(compositor, star, ox, oy, heresyTier); return; }
  const p = clamp01(star.progress);
  const fade = star.phase === 'inhale' ? 1 : p < 0.3 ? 1 : clamp01(1 - (p - 0.3) / 0.7);
  if (fade <= 0.04) return;
  const pal = resolveSlashPalette(profile, 'hero_overdrive');
  const rimCol = hexToAbgr(pal.rimHex); const midCol = hexToAbgr(pal.midHex); const goldCol = hexToAbgr(pal.glintHex);
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const cx = toPx(star.x) + oxPx; const cy = toPx(star.y) + oyPx;

  if (star.phase === 'inhale') {
    const outerR = Math.max(6, 11 * (0.48 + 0.52 * Math.sin(p * Math.PI * 0.5)) * RENDER_SCALE);
    for (let i = 0; i < 8; i += 1) {
      const a = star.spinRad + (i / 8) * Math.PI * 2;
      const ca = Math.cos(a); const sa = Math.sin(a);
      const dOut = outerR + 12 * RENDER_SCALE * (1 - p * 0.65); const dIn = outerR * 0.75;
      const x0 = cx + ca * dOut; const y0 = cy + sa * dOut;
      const x1 = cx + ca * dIn; const y1 = cy + sa * dIn;
      compositor.drawLineAlpha(x0 - sa, y0 + ca, x1 - sa, y1 + ca, INK_ABGR, 0.92);
      compositor.drawLineAlpha(x0 + sa, y0 - ca, x1 + sa, y1 - ca, INK_ABGR, 0.92);
      compositor.drawLineAlpha(x0, y0, x1, y1, i % 2 === 0 ? rimCol : midCol, 0.96);
    }
    drawInkPixelCircle(compositor, cx, cy, outerR * 0.62, rimCol, midCol, OVERDRIVE_CORE, 1);
    const ray = Math.max(6, snapPx(outerR * 1.25));
    drawInkBackedCross(compositor, cx, cy, ray, ray, OVERDRIVE_CORE, 0.98);
    compositor.drawQuantizedGlow(cx, cy, outerR + toSize(9), pal.glowHex, 0.52 + p * 0.14, 3);
    if (p >= 0.34) renderControlledFinisherGlint(compositor, star.x, star.y, clamp01((p - 0.34) / 0.66), ox, oy, pal.glintHex);
    return;
  }

  // Dark obsidian scrim + unbroken #08070d borders make Collapsing Star pop cleanly above solid cyan hit-flash
  const scrimR = snapPx((13 + p * 7) * RENDER_SCALE);
  for (let dy = -scrimR; dy <= scrimR; dy += 1) {
    for (let dx = -scrimR; dx <= scrimR; dx += 1) {
      const d2 = dx * dx + dy * dy;
      if (d2 <= scrimR * scrimR) compositor.blendPixel(cx + dx, cy + dy, INK_ABGR, (d2 <= scrimR * scrimR * 0.36 ? 0.62 : 0.34) * fade);
    }
  }
  const topY = toPx(star.startY) + oyPx;
  const beamAlpha = fade * clamp01(1 - p * 0.72);
  const beamHalf = toSize(4);
  if (beamAlpha > 0.05) {
    compositor.drawLineAlpha(cx - beamHalf - 1, topY, cx - beamHalf - 1, cy, INK_ABGR, beamAlpha);
    compositor.drawLineAlpha(cx + beamHalf + 1, topY, cx + beamHalf + 1, cy, INK_ABGR, beamAlpha);
    for (let dx = -beamHalf; dx <= beamHalf; dx += 1) {
      compositor.drawLineAlpha(cx + dx, topY, cx + dx, cy, Math.abs(dx) <= 1 ? OVERDRIVE_CORE : Math.abs(dx) <= 3 ? midCol : rimCol, beamAlpha);
    }
  }
  const flareRx = (14 + p * 22) * RENDER_SCALE; const flareRy = (4.2 + p * 3.5) * RENDER_SCALE;
  drawInkBackedEllipse(compositor, cx, cy, flareRx, flareRy, OVERDRIVE_CORE, rimCol, goldCol, fade);
  const shardDist = (7 + p * 12) * RENDER_SCALE;
  for (let i = 0; i < 4; i += 1) {
    const sa = star.spinRad * 0.45 + (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    drawGeometricShard(
      compositor, cx + Math.cos(sa) * shardDist, cy + Math.sin(sa) * (shardDist * 0.68),
      sa, Math.max(0.58, 0.92 - p * 0.28), rimCol, midCol, OVERDRIVE_CORE, pal.glowHex, fade,
    );
  }
  drawInkPixelCircle(compositor, cx, cy, Math.max(4, (7.5 - p * 2.5) * RENDER_SCALE), rimCol, midCol, OVERDRIVE_CORE, fade);
  drawInkBackedCross(compositor, cx, cy, flareRx * 1.12, toSize(8.5), OVERDRIVE_CORE, fade);
  compositor.drawQuantizedGlow(cx, cy, flareRx * 0.72 + toSize(6), pal.glowHex, 0.54 * fade, 3);
}

export function renderAstralOrbImpactBurst(compositor: DualBufferCompositor, burst: AstralOrbImpactBurstVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none'): void {
  if (isHeresyActive(heresyTier)) { renderHeresyOrbBurst(compositor, burst, ox, oy, heresyTier); return; }
  const p = clamp01(burst.progress); const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const cx = toPx(burst.x) + toPx(ox); const cy = toPx(burst.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, burst.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hexToAbgr(burst.isCritOverdrive ? pal.rimHex : ASTRAL_ORB_BASE_PALETTE.coreHex);
  const coreCol = hexToAbgr(burst.isCritOverdrive ? '#ffffff' : ASTRAL_ORB_BASE_PALETTE.hotHex);
  const goldCol = hexToAbgr(burst.isCritOverdrive ? pal.glintHex : ASTRAL_ORB_BASE_PALETTE.dustHex);
  const glowHex = burst.isCritOverdrive ? pal.glowHex : ASTRAL_ORB_BASE_PALETTE.glowHex;

  if (burst.isHorizontalStarFlare) {
    const rx = Math.max(10, burst.radiusPx * (0.55 + p * 0.95) * RENDER_SCALE); const ry = Math.max(4.5, rx * 0.24);
    drawInkBackedEllipse(compositor, cx, cy, rx, ry, coreCol, rimCol, goldCol, fade);
    drawInkBackedCross(compositor, cx, cy, rx * 1.08, Math.max(5, ry * 0.95), coreCol, fade);
    compositor.drawQuantizedGlow(cx, cy, rx * 0.62 + toSize(5), glowHex, 0.48 * fade, 3);
    return;
  }

  const r = Math.max(5, burst.radiusPx * (0.4 + p * 0.9) * RENDER_SCALE);
  drawInkBackedEllipse(compositor, cx, cy, r, r, coreCol, rimCol, goldCol, fade, p * 2.4);
  drawInkBackedCross(compositor, cx, cy, r * 0.85, r * 0.85, coreCol, fade);
  compositor.drawQuantizedGlow(cx, cy, r + toSize(5), glowHex, 0.44 * fade, 2);
}

export function renderAstralOrbCosmicMote(compositor: DualBufferCompositor, mote: AstralOrbCosmicMoteVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none'): void {
  const alpha = clamp01(mote.alpha);
  if (alpha <= 0.03) return;
  const sx = toPx(mote.x) + toPx(ox); const sy = toPx(mote.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, mote.isCritOverdrive ? 'hero_overdrive' : 'base');
  const col = hexToAbgr(mote.isBacklash ? '#dc2626' : hOn ? (mote.kind === 'star_mote' ? '#fff1f2' : resolveHeresyRimHex(heresyTier)) : mote.isCritOverdrive ? (mote.kind === 'star_mote' ? '#ffffff' : pal.rimHex) : (mote.kind === 'orbit_dust' ? ASTRAL_ORB_BASE_PALETTE.dustHex : ASTRAL_ORB_BASE_PALETTE.hotHex));
  const glowHex = mote.isBacklash ? '#dc2626' : hOn ? resolveHeresyRimHex(heresyTier) : mote.isCritOverdrive ? pal.glowHex : ASTRAL_ORB_BASE_PALETTE.glowHex;
  const sz = mote.sizePx >= 2 ? 2 : 1;
  compositor.fillRectAlpha(sx - 1, sy - 1, sz + 2, sz + 2, INK_ABGR, alpha * 0.9);
  compositor.fillRectAlpha(sx, sy, sz, sz, col, alpha);
  if (mote.kind === 'star_mote' && alpha > 0.35) compositor.blendPixel(sx, sy, OVERDRIVE_CORE, alpha * 0.85);
  compositor.drawQuantizedGlow(sx, sy, toSize(4), glowHex, 0.24 * alpha, 2);
}

export function renderAstralOrbBacklashPulse(
  compositor: DualBufferCompositor, pulse: AstralOrbBacklashPulseVisual, ox = 0, oy = 0,
): void {
  const p = clamp01(pulse.progress);
  const cx = toPx(pulse.x) + toPx(ox); const cy = toPx(pulse.y) + toPx(oy);
  if (pulse.phase === 'pinch') {
    const jx = Math.sin(p * 46) * 1.4; const jy = Math.cos(p * 39) * 1.2;
    const r = (4.2 + (1 - p) * 3.8) * RENDER_SCALE;
    drawInkBackedEllipse(compositor, cx + jx, cy + jy, r, r, BACKLASH_HOT, BACKLASH_CORE, BACKLASH_DARK, 0.95, p * 5.2);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + p * 4.0;
      const x0 = cx + jx + Math.cos(a) * (r + 5 * RENDER_SCALE * (1 - p * 0.6));
      const y0 = cy + jy + Math.sin(a) * (r + 5 * RENDER_SCALE * (1 - p * 0.6));
      const x1 = cx + jx + Math.cos(a) * (r * 0.45); const y1 = cy + jy + Math.sin(a) * (r * 0.45);
      compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, 0.9);
      compositor.drawLineAlpha(x0, y0, x1, y1, i % 2 === 0 ? BACKLASH_CORE : BACKLASH_HOT, 0.92);
    }
    drawInkPixelCircle(compositor, snapPx(cx + jx), snapPx(cy + jy), Math.max(2, (2.2 + p * 1.6) * RENDER_SCALE), BACKLASH_VOID, BACKLASH_DARK, BACKLASH_CORE, 0.96);
    compositor.drawQuantizedGlow(cx, cy, r + toSize(5), '#dc2626', 0.36 + p * 0.28, 2);
    return;
  }

  const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const r = (5.0 + p * 13.0) * RENDER_SCALE;
  for (let i = 0; i < 6; i += 1) {
    const ang = (i / 6) * Math.PI * 2 + p * 0.8;
    const px = snapPx(cx + Math.cos(ang) * r * 0.55); const py = snapPx(cy + Math.sin(ang) * r * 0.55 - p * 4);
    const rad = Math.max(2, snapPx((2.8 - p * 1.3) * RENDER_SCALE));
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (dx * dx + dy * dy <= rad * rad) compositor.blendPixel(px + dx, py + dy, i % 2 === 0 ? INK_ABGR : BACKLASH_VOID, fade * 0.74);
      }
    }
  }
  drawInkBackedEllipse(compositor, cx, cy, r, r * 0.72, BACKLASH_HOT, BACKLASH_CORE, BACKLASH_DARK, fade, p * 4.2);
  drawInkBackedCross(compositor, cx, cy, r * 0.92, r * 0.62, BACKLASH_HOT, fade);
  if (p < 0.55) {
    drawInkPixelCircle(compositor, cx, cy, Math.max(2, (4.4 - p * 4.5) * RENDER_SCALE), BACKLASH_VOID, BACKLASH_DARK, BACKLASH_CORE, clamp01(1 - p / 0.55));
  }
  compositor.drawQuantizedGlow(cx, cy, r + toSize(5), '#dc2626', 0.44 * fade, 2);
}

export function renderAstralOrbSmokeCurl(
  compositor: DualBufferCompositor, smoke: AstralOrbSmokeCurlVisual, ox = 0, oy = 0,
): void {
  const p = clamp01(smoke.progress); const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const palette = ['#d4d0de', '#9b93a8', '#6e687d'] as const;
  for (let i = 0; i < 7; i += 1) {
    const rise = p * 13 + i * 2.1; const sway = Math.sin(p * 6.2 + i * 1.15) * 2.4;
    compositor.ditherPixel(toPx(smoke.x + sway) + oxPx, toPx(smoke.y - rise) + oyPx, hexToAbgr(palette[i % palette.length] ?? '#9b93a8'), fade * (1 - i * 0.09));
  }
}

export function renderAstralOrbReformCondensation(
  compositor: DualBufferCompositor, reform: AstralOrbReformVisual, ox = 0, oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(reform.progress);
  if (p <= 0.01 || p >= 0.995) return;
  const cx = toPx(reform.x) + toPx(ox); const cy = toPx(reform.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, reform.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hexToAbgr(reform.isCritOverdrive ? pal.rimHex : ASTRAL_ORB_BASE_PALETTE.coreHex);
  const dustCol = hexToAbgr(reform.isCritOverdrive ? '#bae6fd' : ASTRAL_ORB_BASE_PALETTE.dustHex);
  const hotCol = hexToAbgr(reform.isCritOverdrive ? '#ffffff' : ASTRAL_ORB_BASE_PALETTE.hotHex);
  const glowHex = reform.isCritOverdrive ? pal.glowHex : ASTRAL_ORB_BASE_PALETTE.glowHex;
  if (p < 0.65) {
    const u = clamp01(p / 0.65); const ease = u * u;
    const ringR = Math.max(3, (11.2 - ease * 8.0) * RENDER_SCALE);
    drawInkBackedEllipse(compositor, cx, cy, ringR, ringR * 0.88, hotCol, rimCol, dustCol, 0.45 + 0.55 * u, u * 3.8);
    const moteDist = (13.5 * (1 - ease) + 1.4) * RENDER_SCALE;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + u * 2.8;
      const mx = snapPx(cx + Math.cos(a) * moteDist); const my = snapPx(cy + Math.sin(a) * moteDist * 0.82);
      const sz = i % 2 === 0 ? 2 : 1;
      compositor.fillRectAlpha(mx - 1, my - 1, sz + 2, sz + 2, INK_ABGR, 0.92);
      compositor.fillRectAlpha(mx, my, sz, sz, i % 2 === 0 ? hotCol : dustCol, 1);
    }
    if (u > 0.35) drawInkPixelCircle(compositor, cx, cy, Math.max(2, (1.4 + u * 2.1) * RENDER_SCALE), rimCol, dustCol, hotCol, u);
    compositor.drawQuantizedGlow(cx, cy, toSize(6 + u * 5), glowHex, (0.22 + u * 0.28), 2);
    return;
  }
  const su = clamp01((p - 0.65) / 0.35); const fade = clamp01(1 - su * su);
  const pulseR = (4.8 + su * 6.2) * RENDER_SCALE;
  drawInkBackedEllipse(compositor, cx, cy, pulseR, pulseR * 0.85, hotCol, rimCol, dustCol, fade * 0.9);
  drawInkBackedCross(compositor, cx, cy, Math.max(3, (7.5 - su * 4.2) * RENDER_SCALE), Math.max(3, (7.5 - su * 4.2) * RENDER_SCALE), hotCol, fade);
  compositor.drawQuantizedGlow(cx, cy, toSize(9 + su * 3), glowHex, 0.44 * fade, 2);
}

export function renderAstralOrbBattleLayer(
  compositor: DualBufferCompositor, orbScene: AstralOrbSceneSnapshot | null | undefined, ox = 0, oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, skipImpactOverlay = false, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!orbScene) return;
  if (orbScene.smokeCurl) renderAstralOrbSmokeCurl(compositor, orbScene.smokeCurl, ox, oy);
  if (orbScene.reform) renderAstralOrbReformCondensation(compositor, orbScene.reform, ox, oy, profile);
  for (let i = 0; i < orbScene.cosmicMotes.length; i += 1) { const m = orbScene.cosmicMotes[i]; if (m) renderAstralOrbCosmicMote(compositor, m, ox, oy, profile, heresyTier); }
  for (let i = 0; i < orbScene.spheres.length; i += 1) { const s = orbScene.spheres[i]; if (s) renderAstralOrbGravitySphere(compositor, s, ox, oy, heresyTier); }
  for (let i = 0; i < orbScene.critShards.length; i += 1) { const sh = orbScene.critShards[i]; if (sh) renderAstralOrbCritShard(compositor, sh, ox, oy, profile, heresyTier); }
  if (orbScene.backlashPulse) renderAstralOrbBacklashPulse(compositor, orbScene.backlashPulse, ox, oy);
  if (!skipImpactOverlay && orbScene.collapsingStar) renderAstralOrbCollapsingStar(compositor, orbScene.collapsingStar, ox, oy, profile, heresyTier);
  for (let i = 0; i < orbScene.impactBursts.length; i += 1) { const b = orbScene.impactBursts[i]; if (b && (!skipImpactOverlay || !b.isHorizontalStarFlare)) renderAstralOrbImpactBurst(compositor, b, ox, oy, profile, heresyTier); }
}

export function renderAstralOrbImpactOverlay(
  compositor: DualBufferCompositor, orbScene: AstralOrbSceneSnapshot | null | undefined, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  if (!orbScene) return;
  if (orbScene.collapsingStar) renderAstralOrbCollapsingStar(compositor, orbScene.collapsingStar, ox, oy, profile, heresyTier);
  for (let i = 0; i < orbScene.impactBursts.length; i += 1) { const b = orbScene.impactBursts[i]; if (b && b.isHorizontalStarFlare) renderAstralOrbImpactBurst(compositor, b, ox, oy, profile, heresyTier); }
}

export function sampleAstralOrbTriShards(input: AstralOrbFlourishFxInput): readonly AstralOrbTriShardSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < 0 || elapsed > ASTRAL_ORB_FLOURISH_SNAP_MS + 90) return [];
  const inSnapIn = elapsed > ASTRAL_ORB_FLOURISH_SNAP_MS;
  const snapU = inSnapIn ? clamp01((elapsed - ASTRAL_ORB_FLOURISH_SNAP_MS) / 90) : 0;
  const orbitScale = inSnapIn ? Math.pow(1 - snapU, 2) : clamp01(elapsed / 160);
  const rx = 14.5 * orbitScale; const ry = 9.5 * orbitScale;
  const baseAngle = (elapsed / 1000) * Math.PI * 3.1 * input.facing;
  const result: AstralOrbTriShardSample[] = [];
  for (let i = 0; i < ASTRAL_ORB_FLOURISH_SHARD_COUNT; i += 1) {
    const phase = baseAngle + (i * Math.PI * 2) / 3;
    const x = input.centerX + Math.cos(phase) * rx; const y = input.centerY + Math.sin(phase) * ry;
    const trail: AstralOrbTrailPoint[] = [];
    for (let k = 4; k >= 1; k -= 1) { const tp = phase - k * 0.24 * input.facing; trail.push({ x: input.centerX + Math.cos(tp) * rx, y: input.centerY + Math.sin(tp) * ry }); }
    trail.push({ x, y });
    result.push({ shardIndex: i as 0 | 1 | 2, x, y, angleRad: phase + Math.PI * 0.5 * input.facing, scale: inSnapIn ? 0.75 * (1 - snapU * 0.4) : 0.78, trail });
  }
  return result;
}

export function sampleAstralOrbSnapLockBurst(input: AstralOrbFlourishFxInput): readonly AstralOrbSnapSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < ASTRAL_ORB_FLOURISH_SNAP_MS || elapsed > ASTRAL_ORB_FLOURISH_BURST_END_MS) return [];
  const u = clamp01((elapsed - ASTRAL_ORB_FLOURISH_SNAP_MS) / (ASTRAL_ORB_FLOURISH_BURST_END_MS - ASTRAL_ORB_FLOURISH_SNAP_MS));
  const fade = clamp01(1 - u * u);
  if (fade <= 0.04) return [];
  const prevU = Math.max(0, u - 0.14); const result: AstralOrbSnapSparkSample[] = [];
  for (let i = 0; i < ASTRAL_ORB_FLOURISH_SPARK_COUNT; i += 1) {
    const isCardinal = i % 2 === 0; const ang = (i / ASTRAL_ORB_FLOURISH_SPARK_COUNT) * Math.PI * 2;
    const dist = (isCardinal ? 16 : 10.5) * Math.sin(u * Math.PI * 0.55); const prevDist = (isCardinal ? 16 : 10.5) * Math.sin(prevU * Math.PI * 0.55);
    result.push({ x: input.centerX + Math.cos(ang) * dist, y: input.centerY + Math.sin(ang) * dist, prevX: input.centerX + Math.cos(ang) * prevDist, prevY: input.centerY + Math.sin(ang) * prevDist, colorHex: isCardinal ? '#ecfccb' : '#84cc16', glowHex: ASTRAL_ORB_BASE_PALETTE.glowHex, alpha: clamp01(fade * (isCardinal ? 1.0 : 0.88)) });
  }
  return result;
}

export function renderAstralOrbFlourishFx(compositor: DualBufferCompositor, input: AstralOrbFlourishFxInput, offsetX = 0, offsetY = 0): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : ASTRAL_ORB_FLOURISH_DURATION_MS);
  if (elapsed < 0 || elapsed > duration) return;
  const oxPx = toPx(offsetX); const oyPx = toPx(offsetY); const shards = sampleAstralOrbTriShards(input);
  if (shards.length === 3) {
    for (let i = 0; i < 3; i += 1) { const a = shards[i]!; const b = shards[(i + 1) % 3]!; compositor.drawLineAlpha(toPx(a.x) + oxPx, toPx(a.y) + oyPx, toPx(b.x) + oxPx, toPx(b.y) + oyPx, ORB_MID, 0.42); }
    for (let i = 0; i < shards.length; i += 1) {
      const sh = shards[i]!;
      for (let t = 0; t < sh.trail.length - 1; t += 1) {
        const p0 = sh.trail[t]!; const p1 = sh.trail[t + 1]!; const frac = (t + 1) / sh.trail.length;
        const x0 = toPx(p0.x) + oxPx; const y0 = toPx(p0.y) + oyPx; const x1 = toPx(p1.x) + oxPx; const y1 = toPx(p1.y) + oyPx;
        compositor.drawLineAlpha(x0, y0 + 1, x1, y1 + 1, INK_ABGR, frac * 0.8);
        compositor.drawLineAlpha(x0, y0, x1, y1, frac > 0.55 ? ORB_HOT : ORB_CORE, frac);
      }
      drawGeometricShard(compositor, toPx(sh.x) + oxPx, toPx(sh.y) + oyPx, sh.angleRad, sh.scale, ORB_CORE, ORB_DUST, ORB_HOT, ASTRAL_ORB_BASE_PALETTE.glowHex, 1);
    }
  }
  const sparks = sampleAstralOrbSnapLockBurst(input);
  if (sparks.length > 0) {
    const u = clamp01((elapsed - ASTRAL_ORB_FLOURISH_SNAP_MS) / (ASTRAL_ORB_FLOURISH_BURST_END_MS - ASTRAL_ORB_FLOURISH_SNAP_MS));
    const fade = clamp01(1 - u * u); const cx = toPx(input.centerX) + oxPx; const cy = toPx(input.centerY) + oyPx;
    const rayLen = toSize(16 * Math.sin(Math.min(1, u * 1.45) * Math.PI * 0.5) * fade, 6); const innerRay = Math.max(2, snapPx(rayLen * 0.45));
    drawInkBackedCross(compositor, cx, cy, rayLen, rayLen, ORB_CORE, fade);
    compositor.drawLineAlpha(cx - innerRay, cy, cx + innerRay, cy, ORB_HOT, fade);
    compositor.drawLineAlpha(cx, cy - innerRay, cx, cy + innerRay, ORB_HOT, fade);
    compositor.fillRectAlpha(cx - 1, cy - 1, 3, 3, OVERDRIVE_CORE, fade);
    for (let i = 0; i < sparks.length; i += 1) { const sp = sparks[i]!; compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx + 1, toPx(sp.x) + oxPx, toPx(sp.y) + oyPx + 1, INK_ABGR, sp.alpha * 0.9); }
    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i]!; const sx = toPx(sp.x) + oxPx; const sy = toPx(sp.y) + oyPx;
      compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, hexToAbgr(sp.colorHex), sp.alpha);
      if (i % 2 === 0) compositor.drawQuantizedGlow(sx, sy, toSize(5), sp.glowHex, 0.36 * sp.alpha, 2);
    }
    compositor.drawQuantizedGlow(cx, cy, toSize(14), ASTRAL_ORB_BASE_PALETTE.glowHex, 0.62 * fade, 3);
  }
}
