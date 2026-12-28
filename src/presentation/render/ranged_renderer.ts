import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { RangedWeaponId } from '../physics/ranged_contact_solver.ts';
import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, snapPx, toPx, toSize } from './compositor.ts';
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import {
  ASTRAL_ORB_BASE_PALETTE,
  type AstralOrbSceneSnapshot,
  type AstralOrbWeaponVisual,
  renderAstralOrbBattleLayer,
  renderAstralOrbWeapon,
} from './astral_orb_fx.ts';
import {
  type BowSceneSnapshot,
  type BowWeaponVisual,
  renderBowBattleLayer,
  renderBowWeapon,
} from './bow_fx.ts';
import {
  type DaggersSceneSnapshot,
  type DaggersWeaponVisual,
  renderDaggersBattleLayer,
  renderDaggersWeapon,
} from './daggers_fx.ts';
import {
  TOME_BASE_PALETTE, type TomeGrimoireVisual, type TomeSceneSnapshot,
  renderTomeBattleLayer, renderTomeWeapon,
} from './tome_fx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS, BACK_HOLSTER_SCALE, type WeaponGripRailBounds,
  flushWeaponBuffer, plotWeaponRotRect, resetWeaponBuffer,
} from './weapon_states.ts';

export const WAND_MUZZLE_LENGTH_PX = 16.5;
export const WAND_GRIP_RAIL_BOUNDS: WeaponGripRailBounds = {
  gripMinX: -3.5, gripMaxX: 0, guardMinX: 0.5, bladeMinX: 2.8,
};
export const WAND_BASE_PALETTE = {
  hotCoreHex: '#ffedd5', coreHex: '#f97316', midHex: '#fb923c',
  sootHex: '#7c2d12', glowHex: '#f97316', inkHex: INK_CONTOUR_HEX,
} as const;

export const WAND_FLOURISH_WHIP_START_MS = 320;
export const WAND_FLOURISH_WHIP_END_MS = 900;
export const WAND_FLOURISH_SMOKE_START_MS = 960;
export const WAND_FLOURISH_SMOKE_END_MS = 1640;
export const WAND_FLOURISH_EMBER_COUNT = 12;

const WAND_WOOD_DARK = hexToAbgr('#2b1e1b');
const WAND_WOOD_MID = hexToAbgr('#4a332b');
const WAND_WOOD_LIT = hexToAbgr('#735243');
const WAND_BRASS_DARK = hexToAbgr('#7a592d');
const WAND_BRASS_MID = hexToAbgr('#c49449');
const WAND_BRASS_LIT = hexToAbgr('#f2c872');
const WAND_EMBER_DARK = hexToAbgr('#9a3412');
const WAND_EMBER_CORE = hexToAbgr('#f97316');
const WAND_EMBER_HOT = hexToAbgr('#ffedd5');
const WAND_TIP_DIM = hexToAbgr('#5b4d57');

export type RangedProjectileVisualKind = 'wand_bolt' | 'wand_spark' | 'wand_whiff_spark';

export interface RangedProjectileVisual {
  readonly kind: RangedProjectileVisualKind;
  readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly angleRad: number; readonly progress: number;
  readonly motionBlurStreakPx: number; readonly isCritOverdrive: boolean;
}
export interface RangedVortexVisual {
  readonly x: number; readonly y: number; readonly progress: number;
  readonly angleRad: number; readonly isCritOverdrive: boolean;
}
export interface RangedBeamBoltVisual {
  readonly startX: number; readonly startY: number;
  readonly targetX: number; readonly targetY: number;
  readonly exitX: number; readonly exitY: number;
  readonly progress: number; readonly isCritOverdrive: boolean;
}
export interface RangedTargetRingVisual {
  readonly x: number; readonly y: number; readonly progress: number; readonly isCritOverdrive: boolean;
}
export interface RangedShatterShardVisual {
  readonly x: number; readonly y: number; readonly angleRad: number;
  readonly alpha: number; readonly isCritOverdrive: boolean;
  readonly isTomeRune?: boolean | undefined;
  readonly isAstralOrb?: boolean | undefined;
}
export interface RangedTipSmokeVisual {
  readonly x: number; readonly y: number; readonly progress: number;
}
export interface RangedSceneSnapshot {
  readonly weaponId: RangedWeaponId;
  readonly aimAngleRad: number; readonly recoilOffsetX: number;
  readonly muzzleX: number; readonly muzzleY: number;
  readonly projectiles: readonly RangedProjectileVisual[];
  readonly vortex: RangedVortexVisual | null;
  readonly beamBolt: RangedBeamBoltVisual | null;
  readonly targetRings: readonly RangedTargetRingVisual[];
  readonly shatterShards: readonly RangedShatterShardVisual[];
  readonly tipSmoke: RangedTipSmokeVisual | null;
  readonly tome?: TomeSceneSnapshot | null | undefined;
  readonly bow?: BowSceneSnapshot | null | undefined;
  readonly daggers?: DaggersSceneSnapshot | null | undefined;
  readonly astralOrb?: AstralOrbSceneSnapshot | null | undefined;
}
export interface RangedWeaponRenderOptions {
  readonly weaponId: RangedWeaponId; readonly sockets: SkeletonSockets;
  readonly facing: FacingDirection; readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster'; readonly angleRad: number;
  readonly customOriginX?: number | undefined; readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined; readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
  readonly ghostTintHex?: string | null | undefined; readonly ghostAlpha?: number | undefined;
  readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined; readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined;
  readonly tipEmberIntensity?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
  readonly tomeGrimoire?: TomeGrimoireVisual | null | undefined;
  readonly bowState?: BowWeaponVisual | null | undefined;
  readonly daggersState?: DaggersWeaponVisual | null | undefined;
  readonly astralOrbState?: AstralOrbWeaponVisual | null | undefined;
}
export interface WandFlourishFxInput {
  readonly elapsedMs: number; readonly durationMs: number;
  readonly muzzleX: number; readonly muzzleY: number; readonly facing: FacingDirection;
}
export interface WandEmberSparkSample {
  readonly x: number; readonly y: number; readonly prevX: number; readonly prevY: number;
  readonly colorHex: string; readonly glowHex: string; readonly alpha: number;
}
export interface WandSmokeCurlSample {
  readonly x: number; readonly y: number; readonly colorHex: string; readonly alpha: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function isRangedWeaponId(id: string): id is RangedWeaponId {
  return id === 'wand' || id === 'tome' || id === 'bow' || id === 'throwing_daggers' || id === 'astral_orb';
}

export function getWandMuzzleWorld(
  originX: number, originY: number, angleRad: number, facing: FacingDirection,
): { readonly x: number; readonly y: number } {
  return {
    x: originX + Math.cos(angleRad) * WAND_MUZZLE_LENGTH_PX * facing,
    y: originY + Math.sin(angleRad) * WAND_MUZZLE_LENGTH_PX,
  };
}

export function getRangedMuzzleWorld(
  weaponId: WeaponId, originX: number, originY: number, angleRad: number, facing: FacingDirection,
): { readonly x: number; readonly y: number } {
  if (weaponId === 'wand') return getWandMuzzleWorld(originX, originY, angleRad, facing);
  return { x: originX + Math.cos(angleRad) * 14 * facing, y: originY + Math.sin(angleRad) * 14 };
}

export function rasterizeWandState(
  angleRad: number, scale = 1, tipEmberIntensity = 1, isCritOverdrive = false,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const ember = clamp01(tipEmberIntensity);

  // Law 1 grip rail: handle strictly <= 0 inside hand_main; ferrule collar & tapered carved shaft forward
  plotWeaponRotRect(c, s, -3.5, -2.5, -1.05, 1.05, WAND_BRASS_DARK, scale);
  plotWeaponRotRect(c, s, -3.2, -2.7, -0.7, 0.7, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, -2.6, 0.0, -0.85, 0.85, WAND_WOOD_DARK, scale, false);
  plotWeaponRotRect(c, s, -2.2, -0.2, -0.85, -0.1, WAND_WOOD_MID, scale, false);
  plotWeaponRotRect(c, s, 0.5, 2.8, -1.35, 1.35, WAND_BRASS_DARK, scale);
  plotWeaponRotRect(c, s, 0.9, 2.4, -1.1, 0.35, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, 1.1, 2.1, -1.2, -0.45, WAND_BRASS_LIT, scale);
  plotWeaponRotRect(c, s, 2.8, 9.5, -0.92, 0.92, WAND_WOOD_DARK, scale);
  plotWeaponRotRect(c, s, 2.8, 9.5, -0.92, -0.05, WAND_WOOD_MID, scale);
  plotWeaponRotRect(c, s, 3.6, 8.6, -0.9, -0.38, WAND_WOOD_LIT, scale);
  plotWeaponRotRect(c, s, 7.6, 8.5, -1.05, 1.05, WAND_BRASS_MID, scale);
  plotWeaponRotRect(c, s, 9.5, 14.2, -0.72, 0.72, WAND_WOOD_DARK, scale);
  plotWeaponRotRect(c, s, 9.5, 14.2, -0.72, -0.08, WAND_WOOD_MID, scale);
  plotWeaponRotRect(c, s, 13.4, 14.3, -1.0, 1.0, WAND_BRASS_LIT, scale);

  const tipOuter = ember < 0.25 ? WAND_TIP_DIM : isCritOverdrive ? hexToAbgr('#48d6ff') : WAND_EMBER_DARK;
  const tipMid = ember < 0.25 ? WAND_WOOD_LIT : isCritOverdrive ? hexToAbgr('#f8fafc') : WAND_EMBER_CORE;
  const tipCore = ember < 0.25 ? WAND_TIP_DIM : isCritOverdrive ? hexToAbgr('#ffffff') : WAND_EMBER_HOT;
  plotWeaponRotRect(c, s, 14.2, 16.8, -1.0, 1.0, tipOuter, scale);
  plotWeaponRotRect(c, s, 14.7, 16.5, -0.7, 0.7, tipMid, scale);
  plotWeaponRotRect(c, s, 15.4, 16.4, -0.35, 0.35, tipCore, scale);
}

export function renderRangedWeapon(compositor: DualBufferCompositor, options: RangedWeaponRenderOptions): void {
  if ((options.opacity ?? 1) <= 0.02) return;
  if (options.weaponId === 'astral_orb') {
    renderAstralOrbWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      orbState: options.astralOrbState, customOriginX: options.customOriginX, customOriginY: options.customOriginY,
      offsetX: options.offsetX, offsetY: options.offsetY, hitFlashHex: options.hitFlashHex,
      ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha, opacity: options.opacity,
      glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive,
    });
    return;
  }
  if (options.weaponId === 'throwing_daggers') {
    renderDaggersWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      daggersState: options.daggersState, angleRad: options.angleRad, offsetX: options.offsetX, offsetY: options.offsetY,
      hitFlashHex: options.hitFlashHex, ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha,
      opacity: options.opacity, glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive,
    });
    return;
  }
  if (options.weaponId === 'bow') {
    renderBowWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      bowState: options.bowState, angleRad: options.angleRad, offsetX: options.offsetX, offsetY: options.offsetY,
      hitFlashHex: options.hitFlashHex, ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha,
      opacity: options.opacity, glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive,
    });
    return;
  }
  if (options.weaponId === 'tome') {
    renderTomeWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      grimoire: options.tomeGrimoire, customOriginX: options.customOriginX, customOriginY: options.customOriginY,
      offsetX: options.offsetX, offsetY: options.offsetY, hitFlashHex: options.hitFlashHex,
      ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha, opacity: options.opacity,
      glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive,
    });
    return;
  }
  const oxPx = toPx(options.offsetX ?? 0); const oyPx = toPx(options.offsetY ?? 0);
  const opacity = options.opacity ?? 1;
  if (opacity <= 0.02) return;
  const hitFlash = options.hitFlashHex ?? null;
  const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;
  const glowMixHex = options.glowMixHex ?? null;
  const glowMixAmount = options.glowMixAmount ?? 0;

  if (options.slot === 'back_holster') {
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x + Math.cos(localAng) * -3 * options.facing + sway;
    const hy = holster.y + Math.sin(localAng) * -3 + 4 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    rasterizeWandState(localAng, BACK_HOLSTER_SCALE, 0.35, false);
    flushWeaponBuffer(
      compositor, toPx(hx) + oxPx, toPx(hy) + oyPx, options.facing, options.biomeRimHex, BACK_HOLSTER_BRIGHTNESS,
      hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
    );
    return;
  }

  const hand = options.sockets.hand_main;
  const originX = options.customOriginX !== undefined ? options.customOriginX : hand.x;
  const originY = options.customOriginY !== undefined ? options.customOriginY : hand.y;
  const ember = options.tipEmberIntensity ?? 1;
  const overdrive = options.isCritOverdrive === true;

  resetWeaponBuffer();
  rasterizeWandState(options.angleRad, 1.0, ember, overdrive);
  flushWeaponBuffer(
    compositor, toPx(originX) + oxPx, toPx(originY) + oyPx, options.facing, options.biomeRimHex, 1.0,
    hitFlash, ghostTint, ghostAlpha, null, opacity, glowMixHex, glowMixAmount,
  );

  if (!ghostTint && opacity > 0.45 && ember > 0.2) {
    const muzzle = getWandMuzzleWorld(originX, originY, options.angleRad, options.facing);
    const glowHex = overdrive ? DEFAULT_HERO_VFX_PROFILE.critGlow : WAND_BASE_PALETTE.glowHex;
    compositor.drawQuantizedGlow(toPx(muzzle.x) + oxPx, toPx(muzzle.y) + oyPx, toSize(overdrive ? 9 : 6), glowHex, (overdrive ? 0.48 : 0.32) * ember * opacity, 2);
  }
}

export function renderRangedProjectile(
  compositor: DualBufferCompositor, proj: RangedProjectileVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const sx = toPx(proj.x) + toPx(ox); const sy = toPx(proj.y) + toPx(oy);
  const cosA = Math.cos(proj.angleRad); const sinA = Math.sin(proj.angleRad);
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  if (proj.kind === 'wand_whiff_spark') {
    const fade = clamp01(1 - proj.progress * 0.72);
    compositor.fillRectAlpha(sx - 1, sy - 1, 3, 3, ink, fade * 0.85);
    compositor.putPixel(sx, sy, hexToAbgr(WAND_BASE_PALETTE.midHex));
    compositor.ditherPixel(sx - snapPx(cosA * 3), sy - snapPx(sinA * 3), hexToAbgr('#736c82'), fade);
    compositor.drawQuantizedGlow(sx, sy, toSize(4), WAND_BASE_PALETTE.glowHex, 0.2 * fade, 2);
    return;
  }

  const overdrive = proj.isCritOverdrive;
  const pal = resolveSlashPalette(profile, overdrive ? 'hero_overdrive' : 'base');
  const coreCol = hexToAbgr(overdrive ? pal.coreHex : WAND_BASE_PALETTE.hotCoreHex);
  const rimCol = hexToAbgr(overdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const trailCol = hexToAbgr(overdrive ? pal.trailHex : WAND_BASE_PALETTE.sootHex);
  const glowHex = overdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;

  const tailLen = (proj.kind === 'wand_spark'
    ? Math.max(7, Math.min(13, proj.motionBlurStreakPx + 6))
    : Math.max(10, Math.min(18, proj.motionBlurStreakPx + 8))) * RENDER_SCALE;
  const perpX = -sinA; const perpY = cosA;
  const tailX = sx - cosA * tailLen; const tailY = sy - sinA * tailLen;

  compositor.drawLine(tailX + perpX, tailY + perpY, sx + cosA * 3 + perpX, sy + sinA * 3 + perpY, ink);
  compositor.drawLine(tailX - perpX, tailY - perpY, sx + cosA * 3 - perpX, sy + sinA * 3 - perpY, ink);
  compositor.drawLine(tailX, tailY, sx - cosA * 4, sy - sinA * 4, trailCol);
  compositor.drawLine(sx - cosA * (tailLen * 0.75), sy - sinA * (tailLen * 0.75), sx + cosA * 3, sy + sinA * 3, rimCol);

  if (proj.kind === 'wand_bolt') {
    compositor.fillRect(sx - 2, sy - 2, 5, 5, ink);
    compositor.fillRect(sx - 1, sy - 1, 3, 3, rimCol);
    compositor.putPixel(sx, sy, coreCol);
    compositor.putPixel(sx + snapPx(cosA), sy + snapPx(sinA), coreCol);
    const zig = Math.sin(proj.progress * 26) > 0 ? 1 : -1;
    compositor.putPixel(sx - snapPx(cosA * 5) + snapPx(perpX * zig * 2.5), sy - snapPx(sinA * 5) + snapPx(perpY * zig * 2.5), rimCol);
    compositor.putPixel(sx - snapPx(cosA * 9) - snapPx(perpX * zig * 2.5), sy - snapPx(sinA * 9) - snapPx(perpY * zig * 2.5), trailCol);
    compositor.drawQuantizedGlow(sx, sy, toSize(10), glowHex, 0.46, 3);
  } else {
    compositor.fillRect(sx - 1, sy - 1, 3, 3, rimCol);
    compositor.putPixel(sx, sy, coreCol);
    compositor.drawLine(sx - cosA * 7, sy - sinA * 7, sx + cosA * 3, sy + sinA * 3, coreCol);
    compositor.drawQuantizedGlow(sx, sy, toSize(9), glowHex, 0.56, 3);
  }
}

export function renderRangedVortex(
  compositor: DualBufferCompositor, vortex: RangedVortexVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(vortex.progress);
  const cx = toPx(vortex.x) + toPx(ox); const cy = toPx(vortex.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, vortex.isCritOverdrive ? 'hero_overdrive' : 'base');
  const ink = hexToAbgr(INK_CONTOUR_HEX);
  const rimCol = hexToAbgr(vortex.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const midCol = hexToAbgr(vortex.isCritOverdrive ? pal.midHex : WAND_BASE_PALETTE.midHex);
  const coreCol = hexToAbgr('#ffffff');
  const glowHex = vortex.isCritOverdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;

  const outerR = Math.max(4, (13.5 - p * 8.5) * RENDER_SCALE);
  const spin = p * Math.PI * 5.2;
  for (let arm = 0; arm < 3; arm += 1) {
    const baseAng = spin + (arm * Math.PI * 2) / 3;
    for (let step = 0; step < 7; step += 1) {
      const frac = step / 6;
      const r = outerR * (1 - frac * 0.72);
      const a = baseAng + frac * 1.45;
      const px = cx + Math.cos(a) * r; const py = cy + Math.sin(a) * r;
      compositor.putPixel(px, py + 1, ink);
      compositor.putPixel(px, py, step >= 5 ? midCol : rimCol);
    }
  }

  const coreR = p > 0.65 ? 3 : 2;
  compositor.fillRect(cx - coreR - 1, cy - coreR - 1, (coreR + 1) * 2 + 1, (coreR + 1) * 2 + 1, ink);
  compositor.fillRect(cx - coreR, cy - coreR, coreR * 2 + 1, coreR * 2 + 1, rimCol);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, coreCol);
  compositor.drawQuantizedGlow(cx, cy, toSize(8 + p * 8), glowHex, 0.36 + p * 0.34, 3);
  if (p >= 0.42) renderControlledFinisherGlint(compositor, vortex.x, vortex.y, clamp01((p - 0.42) / 0.58), ox, oy, pal.glintHex);
}

export function renderRangedBeamBolt(
  compositor: DualBufferCompositor, beam: RangedBeamBoltVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(beam.progress);
  const fade = p < 0.45 ? 1 : clamp01(1 - (p - 0.45) / 0.55);
  if (fade <= 0.04) return;

  const pal = resolveSlashPalette(profile, beam.isCritOverdrive ? 'hero_overdrive' : 'base');
  const ink = hexToAbgr(INK_CONTOUR_HEX);
  const rimCol = hexToAbgr(beam.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const midCol = hexToAbgr(beam.isCritOverdrive ? pal.midHex : WAND_BASE_PALETTE.midHex);
  const coreCol = hexToAbgr('#ffffff');
  const glowHex = beam.isCritOverdrive ? pal.glowHex : WAND_BASE_PALETTE.glowHex;

  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const x0 = toPx(beam.startX) + oxPx; const y0 = toPx(beam.startY) + oyPx;
  const extendU = clamp01(p / 0.14);
  const x1 = x0 + (toPx(beam.exitX) + oxPx - x0) * extendU; const y1 = y0 + (toPx(beam.exitY) + oyPx - y0) * extendU;
  const dx = x1 - x0; const dy = y1 - y0;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len; const ny = dx / len;
  const widthScale = p < 0.38 ? 1 : 0.45 + 0.55 * fade;
  const outerHalf = toSize(3.6 * widthScale, 2);
  const innerHalf = toSize(1.8 * widthScale, 1);

  compositor.drawLineAlpha(x0 + nx * (outerHalf + 1), y0 + ny * (outerHalf + 1), x1 + nx * (outerHalf + 1), y1 + ny * (outerHalf + 1), ink, fade);
  compositor.drawLineAlpha(x0 - nx * (outerHalf + 1), y0 - ny * (outerHalf + 1), x1 - nx * (outerHalf + 1), y1 - ny * (outerHalf + 1), ink, fade);
  for (let w = -outerHalf; w <= outerHalf; w += 1) {
    const col = Math.abs(w) <= innerHalf ? coreCol : Math.abs(w) === innerHalf + 1 ? midCol : rimCol;
    compositor.drawLineAlpha(x0 + nx * w, y0 + ny * w, x1 + nx * w, y1 + ny * w, col, fade);
  }
  for (let i = 0; i <= 5; i += 1) {
    const gx = x0 + (dx * i) / 5; const gy = y0 + (dy * i) / 5;
    compositor.drawQuantizedGlow(gx, gy, toSize(11 * widthScale), glowHex, 0.38 * fade, 2);
    if (i > 0 && i < 5 && widthScale > 0.65) {
      const zig = (i % 2 === 0 ? 1 : -1) * (outerHalf + 3);
      compositor.drawLineAlpha(gx - nx * zig * 0.4, gy - ny * zig * 0.4, gx + nx * zig, gy + ny * zig, rimCol, fade);
    }
  }
  const flareR = toSize(6 * widthScale, 2);
  compositor.drawLineAlpha(x0 + nx * flareR, y0 + ny * flareR, x0 - nx * flareR, y0 - ny * flareR, coreCol, fade);
  compositor.drawQuantizedGlow(x0, y0, toSize(12), glowHex, 0.58 * fade, 3);

  if (extendU >= 0.72) {
    const tx = toPx(beam.targetX) + oxPx; const ty = toPx(beam.targetY) + oyPx;
    const cross = toSize(8 * fade, 3);
    compositor.drawLineAlpha(tx - cross, ty - cross, tx + cross, ty + cross, rimCol, fade);
    compositor.drawLineAlpha(tx - cross, ty + cross, tx + cross, ty - cross, rimCol, fade);
    compositor.fillRectAlpha(tx - 2, ty - 2, 5, 5, coreCol, fade);
    compositor.drawQuantizedGlow(tx, ty, toSize(14), glowHex, 0.62 * fade, 3);
  }
}

export function renderRangedTargetRing(
  compositor: DualBufferCompositor, ring: RangedTargetRingVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(ring.progress); const alpha = clamp01(1 - p);
  if (alpha <= 0.04) return;
  const cx = toPx(ring.x) + toPx(ox); const cy = toPx(ring.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, ring.isCritOverdrive ? 'hero_overdrive' : 'base');
  const rimCol = hexToAbgr(ring.isCritOverdrive ? pal.rimHex : WAND_BASE_PALETTE.coreHex);
  const coreCol = hexToAbgr('#ffffff');
  const r = toSize(4 + p * 7, 3);
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    compositor.blendPixel(cx + Math.cos(a) * r, cy + Math.sin(a) * r, i % 5 === 0 ? coreCol : rimCol, alpha);
  }
  compositor.drawQuantizedGlow(cx, cy, r + toSize(4), pal.glowHex, 0.34 * alpha, 2);
}

export function renderRangedShatterShard(
  compositor: DualBufferCompositor, shard: RangedShatterShardVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const alpha = clamp01(shard.alpha);
  if (alpha <= 0.04) return;
  const sx = toPx(shard.x) + toPx(ox); const sy = toPx(shard.y) + toPx(oy);
  const pal = resolveSlashPalette(profile, shard.isCritOverdrive ? 'hero_overdrive' : 'base');
  const col = hexToAbgr(
    shard.isCritOverdrive
      ? pal.rimHex
      : shard.isAstralOrb
        ? ASTRAL_ORB_BASE_PALETTE.coreHex
        : shard.isTomeRune
          ? TOME_BASE_PALETTE.sigilCoreHex
          : WAND_BASE_PALETTE.coreHex,
  );
  const core = hexToAbgr(
    shard.isCritOverdrive
      ? '#ffffff'
      : shard.isAstralOrb
        ? ASTRAL_ORB_BASE_PALETTE.hotHex
        : shard.isTomeRune
          ? TOME_BASE_PALETTE.sigilGoldHex
          : WAND_BASE_PALETTE.hotCoreHex,
  );
  const glow = shard.isCritOverdrive
    ? pal.glowHex
    : shard.isAstralOrb
      ? ASTRAL_ORB_BASE_PALETTE.glowHex
      : shard.isTomeRune
        ? TOME_BASE_PALETTE.sigilGlowHex
        : WAND_BASE_PALETTE.glowHex;
  const seg = (shard.isTomeRune ? 2.5 : 2) * RENDER_SCALE;
  const dx = Math.cos(shard.angleRad) * seg; const dy = Math.sin(shard.angleRad) * seg;
  compositor.blendPixel(sx, sy + 1, hexToAbgr(INK_CONTOUR_HEX), alpha);
  compositor.drawLineAlpha(sx - dx, sy - dy, sx + dx, sy + dy, col, alpha);
  compositor.blendPixel(sx, sy, core, alpha);
  compositor.drawQuantizedGlow(sx, sy, toSize(5), glow, 0.28 * alpha, 2);
}

export function renderRangedTipSmoke(compositor: DualBufferCompositor, smoke: RangedTipSmokeVisual, ox = 0, oy = 0): void {
  const p = clamp01(smoke.progress); const fade = clamp01(1 - p);
  if (fade <= 0.04) return;
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const palette = ['#d4d0de', '#9b93a8', '#6e687d'] as const;
  for (let i = 0; i < 6; i += 1) {
    const rise = p * 12 + i * 2.1;
    const sway = Math.sin(p * 6 + i * 1.1) * 2.2;
    compositor.ditherPixel(toPx(smoke.x + sway) + oxPx, toPx(smoke.y - rise) + oyPx, hexToAbgr(palette[i % palette.length] ?? '#9b93a8'), fade * (1 - i * 0.1));
  }
}

export function renderRangedBattleLayer(
  compositor: DualBufferCompositor, ranged: RangedSceneSnapshot | null | undefined, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  if (!ranged) return;
  if (ranged.tipSmoke) renderRangedTipSmoke(compositor, ranged.tipSmoke, ox, oy);
  if (ranged.vortex) renderRangedVortex(compositor, ranged.vortex, ox, oy, profile);
  for (let i = 0; i < ranged.projectiles.length; i += 1) {
    const proj = ranged.projectiles[i];
    if (proj) renderRangedProjectile(compositor, proj, ox, oy, profile);
  }
  if (ranged.beamBolt) renderRangedBeamBolt(compositor, ranged.beamBolt, ox, oy, profile);
  for (let i = 0; i < ranged.targetRings.length; i += 1) {
    const ring = ranged.targetRings[i];
    if (ring) renderRangedTargetRing(compositor, ring, ox, oy, profile);
  }
  if (ranged.tome) renderTomeBattleLayer(compositor, ranged.tome, ox, oy, profile);
  if (ranged.bow) renderBowBattleLayer(compositor, ranged.bow, ox, oy, profile);
  if (ranged.daggers) renderDaggersBattleLayer(compositor, ranged.daggers, ox, oy, profile);
  if (ranged.astralOrb) renderAstralOrbBattleLayer(compositor, ranged.astralOrb, ox, oy, profile);
  for (let i = 0; i < ranged.shatterShards.length; i += 1) {
    const shard = ranged.shatterShards[i];
    if (shard) renderRangedShatterShard(compositor, shard, ox, oy, profile);
  }
}

export function sampleWandEmberWhipSparks(input: WandFlourishFxInput): readonly WandEmberSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < WAND_FLOURISH_WHIP_START_MS || elapsed > WAND_FLOURISH_WHIP_END_MS) return [];
  const u = clamp01((elapsed - WAND_FLOURISH_WHIP_START_MS) / (WAND_FLOURISH_WHIP_END_MS - WAND_FLOURISH_WHIP_START_MS));
  const fade = clamp01(1 - u);
  if (fade <= 0.04) return [];

  const result: WandEmberSparkSample[] = [];
  const prevU = Math.max(0, u - 0.12);
  for (let i = 0; i < WAND_FLOURISH_EMBER_COUNT; i += 1) {
    const ang = -0.78 + i * 0.145;
    const speedPx = 14 + (i % 4) * 5.2 + i * 1.4;
    const gravPx = 15 + (i % 3) * 4.5;
    const dx = Math.cos(ang) * speedPx * input.facing;
    const dy = Math.sin(ang) * speedPx;
    const colorHex = u < 0.3 ? (i % 2 === 0 ? '#fff3b0' : '#ffedd5') : u < 0.65 ? (i % 2 === 0 ? '#f97316' : '#fb923c') : '#7c2d12';
    result.push({
      x: input.muzzleX + dx * u, y: input.muzzleY + dy * u + gravPx * u * u,
      prevX: input.muzzleX + dx * prevU, prevY: input.muzzleY + dy * prevU + gravPx * prevU * prevU,
      colorHex, glowHex: u < 0.65 ? '#f97316' : '#b91c1c', alpha: clamp01(fade * (i % 3 === 0 ? 1.05 : 0.92)),
    });
  }
  return result;
}

export function sampleWandCoolingSmokeCurl(input: WandFlourishFxInput): readonly WandSmokeCurlSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < WAND_FLOURISH_SMOKE_START_MS || elapsed > WAND_FLOURISH_SMOKE_END_MS) return [];
  const u = clamp01((elapsed - WAND_FLOURISH_SMOKE_START_MS) / (WAND_FLOURISH_SMOKE_END_MS - WAND_FLOURISH_SMOKE_START_MS));
  const env = Math.sin(u * Math.PI);
  if (env <= 0.04) return [];

  const result: WandSmokeCurlSample[] = [];
  const colors = ['#e2dfeb', '#c7c2d4', '#9b93a8', '#736c82'] as const;
  for (let i = 0; i < 10; i += 1) {
    const segU = i / 9;
    const risePx = 1.5 + segU * (8 + u * 8);
    const curlX = Math.sin(segU * Math.PI * 2.1 + u * 5.2) * (1.2 + segU * 2.0) * input.facing;
    result.push({
      x: input.muzzleX + curlX, y: input.muzzleY - risePx,
      colorHex: colors[Math.min(colors.length - 1, Math.floor(segU * colors.length))] ?? '#9b93a8',
      alpha: clamp01(env * (1 - segU * 0.62)),
    });
  }
  return result;
}

export function renderWandFlourishFx(
  compositor: DualBufferCompositor, input: WandFlourishFxInput, offsetX = 0, offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 1850);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX); const oyPx = toPx(offsetY);
  const sparks = sampleWandEmberWhipSparks(input);
  if (sparks.length > 0) {
    const u = clamp01((elapsed - WAND_FLOURISH_WHIP_START_MS) / (WAND_FLOURISH_WHIP_END_MS - WAND_FLOURISH_WHIP_START_MS));
    const fade = clamp01(1 - u);
    const ink = hexToAbgr(INK_CONTOUR_HEX);
    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const sx = toPx(sp.x) + oxPx; const sy = toPx(sp.y) + oyPx;
      const col = hexToAbgr(sp.colorHex);
      compositor.blendPixel(sx, sy + 1, ink, sp.alpha * 0.85);
      if (i % 2 === 0 && sp.alpha > 0.24) compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, col, sp.alpha);
      else compositor.blendPixel(sx, sy, col, sp.alpha);
      if (i % 3 === 0) compositor.drawQuantizedGlow(sx, sy, toSize(5), sp.glowHex, 0.34 * sp.alpha, 2);
    }
    compositor.drawQuantizedGlow(toPx(input.muzzleX) + oxPx, toPx(input.muzzleY) + oyPx, toSize(10), '#f97316', 0.45 * fade, 2);
  }

  const smoke = sampleWandCoolingSmokeCurl(input);
  for (let i = 0; i < smoke.length; i += 1) {
    const pt = smoke[i];
    if (pt) compositor.blendPixel(toPx(pt.x) + oxPx, toPx(pt.y) + oyPx, hexToAbgr(pt.colorHex), pt.alpha);
  }
}
