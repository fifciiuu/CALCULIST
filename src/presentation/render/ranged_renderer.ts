import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { RangedWeaponId } from '../physics/ranged_contact_solver.ts';
import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, toPx, toSize } from './compositor.ts';
import {
  ASTRAL_ORB_BASE_PALETTE,
  type AstralOrbSceneSnapshot,
  type AstralOrbWeaponVisual,
  renderAstralOrbBattleLayer,
  renderAstralOrbImpactOverlay,
  renderAstralOrbWeapon,
} from './astral_orb_fx.ts';
import {
  type BowSceneSnapshot,
  type BowWeaponVisual,
  renderBowBattleLayer,
  renderBowPinnedArrow,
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
  renderTomeBattleLayer, renderTomeMandala, renderTomeWeapon,
} from './tome_fx.ts';
import { type WandConductorTrailVisual, renderWandConductorTipTrail } from './wand_heresy_fx.ts';
import {
  type RangedBeamBoltVisual, type RangedProjectileVisual, type RangedProjectileVisualKind,
  type RangedTargetRingVisual, type RangedTipSmokeVisual, type RangedVortexVisual,
  WAND_BASE_PALETTE, WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX, WAND_FLOURISH_EMBER_COUNT,
  WAND_FLOURISH_SMOKE_END_MS, WAND_FLOURISH_SMOKE_START_MS, WAND_FLOURISH_WHIP_END_MS,
  WAND_FLOURISH_WHIP_START_MS, WAND_GRIP_RAIL_BOUNDS, WAND_MUZZLE_LENGTH_PX,
  type WandBacklashBlastVisual, type WandBeamSampleGeometry, type WandEmberSparkSample,
  type WandFlourishFxInput, type WandSmokeCurlSample,
  getWandMuzzleWorld, rasterizeWandState, renderRangedBeamBolt, renderRangedProjectile,
  renderRangedTargetRing, renderRangedTipSmoke, renderRangedVortex, renderWandBacklashBlast,
  renderWandFlourishFx, renderWandWeapon, sampleWandBeamGeometry, sampleWandCoolingSmokeCurl,
  sampleWandEmberWhipSparks,
} from './wand_fx.ts';
import {
  type PinnedRangedSurrenderPropOptions, type WandSurrenderSmokeSample,
  getAstralOrbSurrenderCoreIntensity, getAstralOrbSurrenderDimT, getAstralOrbSurrenderGlowIntensity,
  getBowSurrenderAimRad, getTomeSurrenderFlatLayT, getWandSurrenderTipEmber,
  renderHeldRangedSurrenderFx, renderPinnedRangedSurrenderProp, renderWandSurrenderSmokeCurl,
  sampleWandSurrenderSmokeCurl,
} from './ranged_surrender_fx.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  isHeresyActive,
  resolveHeresyRimAbgr,
  resolveHeresyRimHex,
} from './heresy_vfx.ts';
import type { FacingDirection, SkeletonSockets } from './skeleton_types.ts';

export {
  type PinnedRangedSurrenderPropOptions, type WandSurrenderSmokeSample,
  getAstralOrbSurrenderCoreIntensity, getAstralOrbSurrenderDimT, getAstralOrbSurrenderGlowIntensity,
  getBowSurrenderAimRad, getTomeSurrenderFlatLayT, getWandSurrenderTipEmber,
  renderHeldRangedSurrenderFx, renderPinnedRangedSurrenderProp, renderWandSurrenderSmokeCurl,
  sampleWandSurrenderSmokeCurl,
};

export {
  type RangedBeamBoltVisual, type RangedProjectileVisual, type RangedProjectileVisualKind,
  type RangedTargetRingVisual, type RangedTipSmokeVisual, type RangedVortexVisual,
  WAND_BASE_PALETTE, WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX, WAND_FLOURISH_EMBER_COUNT,
  WAND_FLOURISH_SMOKE_END_MS, WAND_FLOURISH_SMOKE_START_MS, WAND_FLOURISH_WHIP_END_MS,
  WAND_FLOURISH_WHIP_START_MS, WAND_GRIP_RAIL_BOUNDS, WAND_MUZZLE_LENGTH_PX,
  type WandBacklashBlastVisual, type WandBeamSampleGeometry, type WandEmberSparkSample,
  type WandFlourishFxInput, type WandSmokeCurlSample,
  getWandMuzzleWorld, rasterizeWandState, renderRangedBeamBolt, renderRangedProjectile,
  renderRangedTargetRing, renderRangedTipSmoke, renderRangedVortex, renderWandBacklashBlast,
  renderWandFlourishFx, sampleWandBeamGeometry, sampleWandCoolingSmokeCurl,
  sampleWandEmberWhipSparks,
};

export interface RangedShatterShardVisual {
  readonly x: number; readonly y: number; readonly angleRad: number;
  readonly alpha: number; readonly isCritOverdrive: boolean;
  readonly isTomeRune?: boolean | undefined;
  readonly isAstralOrb?: boolean | undefined;
}

export interface RangedSceneSnapshot {
  readonly weaponId: RangedWeaponId;
  readonly aimAngleRad: number; readonly recoilOffsetX: number;
  readonly muzzleX: number; readonly muzzleY: number;
  readonly projectiles: readonly RangedProjectileVisual[];
  readonly vortex: RangedVortexVisual | null;
  readonly beamBolt: RangedBeamBoltVisual | null;
  readonly backlashBlast?: WandBacklashBlastVisual | null | undefined;
  readonly targetRings: readonly RangedTargetRingVisual[];
  readonly shatterShards: readonly RangedShatterShardVisual[];
  readonly tipSmoke: RangedTipSmokeVisual | null;
  readonly conductorTrail?: WandConductorTrailVisual | null | undefined;
  readonly tome?: TomeSceneSnapshot | null | undefined;
  readonly bow?: BowSceneSnapshot | null | undefined;
  readonly daggers?: DaggersSceneSnapshot | null | undefined;
  readonly astralOrb?: AstralOrbSceneSnapshot | null | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly heresySteelAlpha?: number | undefined;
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
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly heresySteelAlpha?: number | undefined;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function isRangedWeaponId(id: string): id is RangedWeaponId {
  return id === 'wand' || id === 'tome' || id === 'bow' || id === 'throwing_daggers' || id === 'astral_orb';
}

export function getRangedMuzzleWorld(
  weaponId: WeaponId, originX: number, originY: number, angleRad: number, facing: FacingDirection,
): { readonly x: number; readonly y: number } {
  if (weaponId === 'wand') return getWandMuzzleWorld(originX, originY, angleRad, facing);
  return { x: originX + Math.cos(angleRad) * 14 * facing, y: originY + Math.sin(angleRad) * 14 };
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
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive, heresyTier: options.heresyTier,
    });
    return;
  }
  if (options.weaponId === 'throwing_daggers') {
    renderDaggersWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      daggersState: options.daggersState, angleRad: options.angleRad, offsetX: options.offsetX, offsetY: options.offsetY,
      hitFlashHex: options.hitFlashHex, ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha,
      opacity: options.opacity, glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive, heresyTier: options.heresyTier, heresySteelAlpha: options.heresySteelAlpha,
    });
    return;
  }
  if (options.weaponId === 'bow') {
    renderBowWeapon(compositor, {
      sockets: options.sockets, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: options.slot,
      bowState: options.bowState, angleRad: options.angleRad, offsetX: options.offsetX, offsetY: options.offsetY,
      hitFlashHex: options.hitFlashHex, ghostTintHex: options.ghostTintHex, ghostAlpha: options.ghostAlpha,
      opacity: options.opacity, glowMixHex: options.glowMixHex, glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive, heresyTier: options.heresyTier, heresySteelAlpha: options.heresySteelAlpha,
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
      holsterSwayPx: options.holsterSwayPx, isCritOverdrive: options.isCritOverdrive, heresyTier: options.heresyTier,
    });
    return;
  }
  renderWandWeapon(compositor, options);
}

export function renderRangedShatterShard(
  compositor: DualBufferCompositor, shard: RangedShatterShardVisual, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE, heresyTier: HeresyVisualTier = 'none',
): void {
  const alpha = clamp01(shard.alpha);
  if (alpha <= 0.04) return;
  const sx = toPx(shard.x) + toPx(ox);
  const sy = toPx(shard.y) + toPx(oy);
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, shard.isCritOverdrive ? 'hero_overdrive' : 'base');
  const col = hOn
    ? resolveHeresyRimAbgr(heresyTier)
    : hexToAbgr(
        shard.isCritOverdrive
          ? pal.rimHex
          : shard.isAstralOrb
            ? ASTRAL_ORB_BASE_PALETTE.coreHex
            : shard.isTomeRune
              ? TOME_BASE_PALETTE.sigilCoreHex
              : WAND_BASE_PALETTE.coreHex,
      );
  const core = hOn
    ? OBSIDIAN_CRIMSON_ABGR.hotTip
    : hexToAbgr(
        shard.isCritOverdrive
          ? '#ffffff'
          : shard.isAstralOrb
            ? ASTRAL_ORB_BASE_PALETTE.hotHex
            : shard.isTomeRune
              ? TOME_BASE_PALETTE.sigilGoldHex
              : WAND_BASE_PALETTE.hotCoreHex,
      );
  const glow = hOn
    ? resolveHeresyRimHex(heresyTier)
    : shard.isCritOverdrive
      ? pal.glowHex
      : shard.isAstralOrb
        ? ASTRAL_ORB_BASE_PALETTE.glowHex
        : shard.isTomeRune
          ? TOME_BASE_PALETTE.sigilGlowHex
          : WAND_BASE_PALETTE.glowHex;
  const seg = (shard.isTomeRune ? 2.5 : 2) * RENDER_SCALE;
  const dx = Math.cos(shard.angleRad) * seg;
  const dy = Math.sin(shard.angleRad) * seg;
  compositor.blendPixel(sx, sy + 1, hexToAbgr(INK_CONTOUR_HEX), alpha);
  compositor.drawLineAlpha(sx - dx, sy - dy, sx + dx, sy + dy, col, alpha);
  compositor.blendPixel(sx, sy, core, alpha);
  compositor.drawQuantizedGlow(sx, sy, toSize(5), glow, 0.28 * alpha, 2);
}

export function renderRangedBattleLayer(
  compositor: DualBufferCompositor, ranged: RangedSceneSnapshot | null | undefined, ox = 0, oy = 0, profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  skipTomeMandala = false,
  skipBowPinned = false,
  skipOrbOverlay = skipTomeMandala,
  heresyTierOverride?: HeresyVisualTier,
): void {
  if (!ranged) return;
  const hTier: HeresyVisualTier = heresyTierOverride ?? ranged.heresyTier ?? 'none';
  if (ranged.tipSmoke) renderRangedTipSmoke(compositor, ranged.tipSmoke, ox, oy);
  if (ranged.conductorTrail) renderWandConductorTipTrail(compositor, ranged.conductorTrail.xy, ranged.conductorTrail.count, ranged.conductorTrail.alpha, ox, oy, hTier, profile);
  if (ranged.vortex) renderRangedVortex(compositor, ranged.vortex, ox, oy, profile, hTier);
  for (let i = 0; i < ranged.projectiles.length; i += 1) {
    const proj = ranged.projectiles[i];
    if (proj) renderRangedProjectile(compositor, proj, ox, oy, profile, hTier);
  }
  if (ranged.beamBolt) renderRangedBeamBolt(compositor, ranged.beamBolt, ox, oy, profile, hTier);
  if (ranged.backlashBlast) renderWandBacklashBlast(compositor, ranged.backlashBlast, ox, oy);
  for (let i = 0; i < ranged.targetRings.length; i += 1) {
    const ring = ranged.targetRings[i];
    if (ring) renderRangedTargetRing(compositor, ring, ox, oy, profile, hTier);
  }
  if (ranged.tome) renderTomeBattleLayer(compositor, ranged.tome, ox, oy, profile, skipTomeMandala, hTier);
  if (ranged.bow) renderBowBattleLayer(compositor, ranged.bow, ox, oy, profile, skipBowPinned, hTier);
  if (ranged.daggers) renderDaggersBattleLayer(compositor, ranged.daggers, ox, oy, profile, hTier);
  if (ranged.astralOrb) renderAstralOrbBattleLayer(compositor, ranged.astralOrb, ox, oy, profile, skipOrbOverlay, hTier);
  for (let i = 0; i < ranged.shatterShards.length; i += 1) {
    const shard = ranged.shatterShards[i];
    if (shard) renderRangedShatterShard(compositor, shard, ox, oy, profile, hTier);
  }
}

export function renderRangedImpactOverlay(
  compositor: DualBufferCompositor,
  ranged: RangedSceneSnapshot | null | undefined,
  ox = 0,
  oy = 0,
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  heresyTierOverride?: HeresyVisualTier,
): void {
  if (!ranged) return;
  const hTier: HeresyVisualTier = heresyTierOverride ?? ranged.heresyTier ?? 'none';
  if (ranged.tome?.mandala) renderTomeMandala(compositor, ranged.tome.mandala, ox, oy, profile, hTier);
  if (ranged.bow?.pinnedArrow) renderBowPinnedArrow(compositor, ranged.bow.pinnedArrow, ox, oy, profile, hTier);
  if (ranged.astralOrb) renderAstralOrbImpactOverlay(compositor, ranged.astralOrb, ox, oy, profile, hTier);
}
