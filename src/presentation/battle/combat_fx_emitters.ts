import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { getWeaponById } from '../../data/weapons.ts';
import { BIOME_SURFACE_PROFILES, type SurfaceMaterialId } from '../physics/physics_types.ts';
import { FLOOR_Y, INK_CONTOUR_HEX } from '../render/compositor.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_PALETTE,
  isHeresyActive,
  resolveImpactPalette,
} from '../render/heresy_vfx.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonRig } from '../render/skeletons.ts';
import type { SlashArcStyle } from '../render/weapon_renderer.ts';
import type { MeleeVerdict } from './battle_types.ts';

export const BLADE_FX_SPARK_TAIL_MS = 120;
export const MELEE_SPRINT_DUST_MIN_DISPLACEMENT_PX = 0.25;

export function maybeSpawnMeleeSprintDust(
  pools: RenderPools,
  rng: SeededRng,
  prevX: number,
  currX: number,
  dashElapsedMs: number,
  alreadyFired: boolean,
  floorY: number = FLOOR_Y,
): boolean {
  if (alreadyFired || dashElapsedMs <= 0 || Math.abs(currX - prevX) <= MELEE_SPRINT_DUST_MIN_DISPLACEMENT_PX) {
    return alreadyFired;
  }
  spawnGroundDustFx(pools, rng, prevX, floorY, 5, '#9b93a8');
  return true;
}

export interface ActiveSlashEntry {
  readonly style: SlashArcStyle;
  readonly anchorMode: 'hand_main' | 'hand_off' | 'spear_tip' | 'target_chin' | 'static';
  readonly offsetY: number;
  originX: number;
  originY: number;
  readonly facing: 1 | -1;
  aimElevationRad: number;
  readonly isCrit: boolean;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly radiusPx: number;
  ageMs: number;
  readonly maxLifeMs: number;
}

export function resolveSlashStyle(weaponId: WeaponId, verdict: MeleeVerdict, hitIndex: number): SlashArcStyle {
  if (verdict === 'Whiff') return 'whiff_air';
  if (verdict === 'Graze') return 'graze_clip';
  if (weaponId === 'sword') {
    if (verdict === 'Crit' && hitIndex === 1) return 'sword_backhand';
    if (verdict === 'Crit' && hitIndex >= 2) return 'sword_deep_cleave';
    return 'sword_horiz';
  }
  if (weaponId === 'axe') {
    if (verdict === 'Crit') return hitIndex === 0 ? 'axe_diag_down' : hitIndex === 1 ? 'axe_diag_up' : 'axe_cleave';
    return 'axe_diag_down';
  }
  if (weaponId === 'greatsword') {
    if (verdict === 'Crit') return hitIndex === 0 ? 'greatsword_rising' : 'greatsword_overhead';
    return 'greatsword_sweep';
  }
  if (weaponId === 'spear') return verdict === 'Crit' && hitIndex >= 2 ? 'spear_impale' : 'spear_thrust';
  return verdict === 'Crit' && hitIndex >= 3 ? 'gauntlet_uppercut' : 'gauntlet_jab';
}

export function computeHitHeightOffsetY(
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  styleOverride?: SlashArcStyle,
): number {
  if (styleOverride === 'sword_vertical_cleave') return -13;
  if (weaponId === 'sword' && verdict === 'Normal') return -6;
  if (weaponId === 'sword' && verdict === 'Crit') return hitIndex === 0 ? -7 : hitIndex === 1 ? -8 : 4;
  if (weaponId === 'axe' && verdict === 'Crit') {
    if (styleOverride === 'axe_cleave') return -18;
    return hitIndex === 0 ? -5 : hitIndex === 1 ? -2 : styleOverride ? -4 : -18;
  }
  if (weaponId === 'spear' && verdict === 'Crit') return hitIndex === 0 ? 4 : hitIndex === 1 ? -5 : 0;
  if (weaponId === 'gauntlets' && verdict === 'Crit' && hitIndex >= 3) return -10;
  return 0;
}

export function spawnGroundDustFx(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  floorY: number,
  count: number,
  colorHex: string,
): void {
  for (let i = 0; i < count; i += 1) {
    const spread = (rng.next() - 0.5) * 22;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL,
      maxLifeMs: 260 + rng.nextInt(0, 140),
      layer: 'back',
      shape: 'pixel',
      x: x + spread * 0.45,
      y: floorY - 1 - rng.next() * 3,
      vx: spread * 2.3,
      vy: -15 - rng.next() * 25,
      gravityPxPerSec2: 95,
      dragPerSec: 2.8,
      sizePx: rng.next() > 0.5 ? 2 : 1,
      colorHex,
    });
  }
}

export function spawnAirPullParticle(
  pools: RenderPools,
  rng: SeededRng,
  targetX: number,
  targetY: number,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const ang = rng.next() * Math.PI * 2;
  const dist = 16 + rng.next() * 14;
  const sx = targetX + Math.cos(ang) * dist;
  const sy = targetY + Math.sin(ang) * dist;
  const lifeMs = 150 + rng.nextInt(0, 70);
  const sec = lifeMs * 0.001;
  const hOn = isHeresyActive(heresyTier);
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH,
    maxLifeMs: lifeMs,
    layer: 'front',
    shape: 'spark_line',
    x: sx,
    y: sy,
    vx: (targetX - sx) / sec,
    vy: (targetY - sy) / sec,
    sizePx: 1,
    colorHex: hOn
      ? (rng.next() > 0.35 ? OBSIDIAN_CRIMSON_PALETTE.rimElectricHex : OBSIDIAN_CRIMSON_PALETTE.hotTipHex)
      : (rng.next() > 0.35 ? '#f2c14e' : '#e8eef7'),
    lightColorHex: hOn ? OBSIDIAN_CRIMSON_PALETTE.rimElectricHex : '#f2c14e',
    lightRadiusPx: 4,
    lightIntensity: 0.32,
    glowBands: 2,
  });
}

export function spawnBladeDissolveSparks(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  y: number,
  isCrit: boolean,
  heresyTier: HeresyVisualTier = 'none',
): void {
  const count = isCrit ? 7 : 4;
  const hOn = isHeresyActive(heresyTier);
  for (let i = 0; i < count; i += 1) {
    const ang = rng.next() * Math.PI * 2;
    const spd = 22 + rng.next() * 34;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL,
      maxLifeMs: BLADE_FX_SPARK_TAIL_MS,
      layer: 'front',
      shape: 'pixel',
      x: x + (rng.next() - 0.5) * 10,
      y: y + (rng.next() - 0.5) * 8,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 10,
      gravityPxPerSec2: 140,
      dragPerSec: 3.0,
      sizePx: 1,
      colorHex: hOn
        ? (i % 3 === 0 ? OBSIDIAN_CRIMSON_PALETTE.voidCoreHex : i % 2 === 0 ? OBSIDIAN_CRIMSON_PALETTE.rimElectricHex : OBSIDIAN_CRIMSON_PALETTE.backGlowBrightHex)
        : (isCrit && i % 2 === 0 ? '#f2c14e' : '#dce6f5'),
    });
  }
}

export function spawnImpactSparksFx(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  y: number,
  count: number,
  primaryHex: string,
  coreHex: string,
  isCritFinisher: boolean,
  risingBias = false,
): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: isCritFinisher ? 220 : 155,
    layer: 'front',
    shape: 'ring',
    x,
    y,
    vx: 0,
    vy: 0,
    sizePx: isCritFinisher ? 11 : 7,
    colorHex: coreHex,
    lightColorHex: primaryHex,
    lightRadiusPx: isCritFinisher ? 18 : 11,
    lightIntensity: isCritFinisher ? 0.65 : 0.42,
    glowBands: isCritFinisher ? 3 : 2,
  });
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH,
    maxLifeMs: isCritFinisher ? 160 : 115,
    layer: 'front',
    shape: 'ring',
    x,
    y,
    vx: 0,
    vy: 0,
    sizePx: isCritFinisher ? 6 : 4,
    colorHex: primaryHex,
  });

  for (let i = 0; i < count; i += 1) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + (rng.next() - 0.5) * 0.45;
    const spd = (isCritFinisher ? 56 : 36) + rng.next() * 60;
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH,
      maxLifeMs: 170 + rng.nextInt(0, 140),
      layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'shard',
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (risingBias ? 38 : 14),
      gravityPxPerSec2: 195,
      dragPerSec: 2.0,
      sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: i % 3 === 0 ? coreHex : primaryHex,
      lightColorHex: primaryHex,
      lightRadiusPx: 6,
      lightIntensity: 0.34,
      glowBands: 2,
    });
  }
}

const MULTI_HIT_FLOATER_STAGGER_X = [-14, 14, 0] as const;

export function computeBacklashFloaterY(attackerRig: SkeletonRig): number {
  const spec = ARCHETYPE_SPECS[attackerRig.getArchetypeId()];
  return attackerRig.getSockets().head.y - (spec.headRyPx + spec.crownExtraPx + 14);
}

export function spawnDamageFloater(
  pools: RenderPools,
  x: number,
  y: number,
  damage: number,
  verdict: MeleeVerdict,
  hitIndex: number,
  totalHits: number,
  isLethal: boolean,
): void {
  const isFinalHit = hitIndex === totalHits - 1;
  const isCritBig = (verdict === 'Crit' && isFinalHit) || isLethal;
  const isMulti = totalHits > 1;
  const staggerX = isMulti ? (MULTI_HIT_FLOATER_STAGGER_X[hitIndex % 3] ?? 0) : 6;
  const staggerY = isMulti ? (isFinalHit ? -hitIndex * 4 - 8 : -hitIndex * 3) : 0;

  if (isCritBig) {
    pools.spawnFloater({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: 920,
      x: x + staggerX,
      y: y + staggerY - 4,
      vx: isMulti ? staggerX * 0.55 : 12,
      vy: isMulti ? -62 : -84,
      gravityPxPerSec2: isMulti ? 190 : 250,
      apexHangMs: isMulti ? 110 : 175,
      text: `${damage}!`,
      colorHex: isLethal ? '#ff7d66' : '#f2c14e',
      outlineHex: INK_CONTOUR_HEX,
      dropShadowHex: INK_CONTOUR_HEX,
      topHighlightHex: '#fff5c4',
      variant: 'crit_8x11',
      critGlint: true,
      scale: 1,
    });
    return;
  }

  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: isMulti ? 720 : 820,
    x: x + staggerX,
    y: y + staggerY,
    vx: isMulti ? staggerX * 0.65 : 14,
    vy: isMulti ? -56 : -76,
    gravityPxPerSec2: isMulti ? 185 : 240,
    apexHangMs: isMulti ? 70 : 155,
    text: verdict === 'Graze' ? `${damage}` : String(damage),
    colorHex: verdict === 'Graze' ? '#d49a52' : verdict === 'Crit' ? '#f5d47a' : '#f0ece1',
    outlineHex: INK_CONTOUR_HEX,
    dropShadowHex: INK_CONTOUR_HEX,
    topHighlightHex: verdict === 'Graze' ? null : '#ffffff',
    variant: 'bold_5x7',
    scale: 1,
  });
}

export function emitHitFeedbackFx(
  pools: RenderPools,
  rng: SeededRng,
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  damageType: DamageType,
  hitIndex: number,
  totalHits: number,
  damage: number,
  isFinalHit: boolean,
  triggerLethalNow: boolean,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  dmgWeight = 1,
  heresyTier: HeresyVisualTier = 'none',
  strikeDir: 1 | -1 = 1,
): void {
  const defSockets = defenderRig.getSockets();
  const offsetY = computeHitHeightOffsetY(weaponId, verdict, hitIndex);
  const impPal = resolveImpactPalette(heresyTier, damageType, verdict === 'Crit' && isFinalHit);
  const sparkColor = impPal.sparkPrimaryHex;
  const sparkCore = impPal.isHeresy ? impPal.hotTipHex : '#ffffff';
  const risingBias =
    (weaponId === 'greatsword' && verdict === 'Crit' && hitIndex === 0) ||
    (weaponId === 'axe' && verdict === 'Crit' && hitIndex === 1) ||
    (weaponId === 'gauntlets' && verdict === 'Crit' && hitIndex === 3);
  pools.bloodPool.spawnSpray(rng, {
    weaponId,
    verdict,
    targetArchetype: defenderRig.getArchetypeId(),
    dmgWeight,
    isFinalHit,
    originX: defSockets.hurtbox.centerX - 3 * strikeDir,
    originY: defSockets.hurtbox.centerY + offsetY * 0.4,
    dirX: strikeDir,
    dirY: risingBias ? -0.62 : -0.24,
    floorY: FLOOR_Y,
  });
  spawnImpactSparksFx(
    pools,
    rng,
    defSockets.hurtbox.centerX - 4 * strikeDir,
    defSockets.hurtbox.centerY + offsetY * 0.4,
    verdict === 'Crit' && isFinalHit ? 18 : verdict === 'Graze' ? 6 : 11,
    sparkColor,
    sparkCore,
    verdict === 'Crit' && isFinalHit,
    risingBias,
  );
  if (weaponId === 'sword' && verdict === 'Crit' && isFinalHit && isHeresyActive(heresyTier)) {
    spawnGroundDustFx(pools, rng, defenderRig.getRootX(), FLOOR_Y, 12, '#c6d4e1');
  }
  if ((weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets') && verdict === 'Graze') {
    for (let s = 0; s < 4; s += 1) {
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.NORMAL,
        maxLifeMs: 260 + rng.nextInt(0, 120),
        layer: 'front',
        shape: 'pixel',
        x: defSockets.hurtbox.x - 1 + (rng.next() - 0.5) * 4,
        y: defSockets.hurtbox.centerY + (rng.next() - 0.5) * 6,
        vx: -8 - rng.next() * 14,
        vy: -14 - rng.next() * 12,
        gravityPxPerSec2: -12,
        dragPerSec: 2.2,
        sizePx: s % 2 === 0 ? 2 : 1,
        colorHex: s % 2 === 0 ? '#9b93a8' : '#736c82',
      });
    }
  }
  if (weaponId === 'greatsword' && (verdict === 'Normal' || (verdict === 'Crit' && hitIndex === 1))) {
    if (verdict === 'Crit' && hitIndex === 1) {
      spawnFloorBurialTwinVDebris(pools, rng, defenderHomeX - 10, FLOOR_Y, 'ashlar_stone', false);
    } else {
      spawnGroundDustFx(pools, rng, defenderHomeX - 10, FLOOR_Y, 9, '#c6d4e1');
    }
  } else if (weaponId === 'axe' && verdict === 'Crit' && isFinalHit) {
    spawnGroundDustFx(pools, rng, defenderHomeX - 6, FLOOR_Y, 14, '#c6d4e1');
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH,
      maxLifeMs: 240,
      layer: 'back',
      shape: 'ring',
      x: defenderHomeX,
      y: FLOOR_Y - 1,
      vx: 0,
      vy: 0,
      sizePx: 14,
      colorHex: '#c6d4e1',
      lightColorHex: '#f2c14e',
      lightRadiusPx: 14,
      lightIntensity: 0.4,
      glowBands: 2,
    });
  }
  spawnDamageFloater(pools, defSockets.hurtbox.centerX, defSockets.head.y - 12, damage, verdict, hitIndex, totalHits, triggerLethalNow);
}

export function spawnWhiffFeedback(
  slashArcs: ActiveSlashEntry[],
  pools: RenderPools,
  attackerRig: SkeletonRig,
  weaponId: WeaponId,
): void {
  const hand = attackerRig.getSockets().hand_main;
  slashArcs.push({
    style: 'whiff_air', anchorMode: 'static', offsetY: 0, originX: hand.x + 8, originY: hand.y,
    facing: 1, aimElevationRad: 0, isCrit: false, radiusPx: Math.max(20, getWeaponById(weaponId).reachPx * 0.72),
    ageMs: 0, maxLifeMs: 110,
  });
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: attackerRig.getRootX() + 18,
    y: attackerRig.getSockets().head.y - 12, vy: -22, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnDodgeFloater(
  pools: RenderPools,
  defenderHomeX: number,
  headY: number,
): void {
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: 700,
    x: defenderHomeX + 6,
    y: headY - 14,
    vy: -22,
    text: 'DODGE',
    colorHex: '#dce6f5',
    outlineHex: INK_CONTOUR_HEX,
    dropShadowHex: INK_CONTOUR_HEX,
    variant: 'bold_5x7',
    scale: 1,
  });
}

export function spawnBacklashFeedback(
  pools: RenderPools,
  rng: SeededRng,
  attackerRig: SkeletonRig,
  damage: number,
  weaponId?: WeaponId,
): void {
  const sockets = attackerRig.getSockets();
  if (
    weaponId === 'sword' ||
    weaponId === 'axe' ||
    weaponId === 'greatsword' ||
    weaponId === 'spear' ||
    weaponId === 'gauntlets'
  ) {
    const hand = sockets.hand_main;
    const anchorX = weaponId === 'spear' ? (hand.x + sockets.hand_off.x) * 0.5 : hand.x;
    const anchorY = weaponId === 'spear' ? (hand.y + sockets.hand_off.y) * 0.5 : hand.y;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: 175,
      layer: 'front',
      shape: 'ring',
      x: anchorX,
      y: anchorY,
      vx: 0,
      vy: 0,
      sizePx: weaponId === 'gauntlets' ? 7 : 6,
      colorHex: '#e03c4b',
      lightColorHex: '#e03c4b',
      lightRadiusPx: 12,
      lightIntensity: 0.56,
      glowBands: 2,
    });
    const isPolearmOrFist = weaponId === 'spear' || weaponId === 'gauntlets';
    const sparkCount = isPolearmOrFist ? 12 : 11;
    for (let i = 0; i < sparkCount; i += 1) {
      const ang = (i / sparkCount) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = (isPolearmOrFist ? 38 : 28) + rng.next() * (isPolearmOrFist ? 56 : 44);
      const isCrimson = i % 3 === 0;
      const sparkHex = isCrimson
        ? '#e03c4b'
        : weaponId === 'spear' && i % 4 === 1
          ? '#c49b6c'
          : weaponId === 'gauntlets' && i % 4 === 1
            ? '#fef3c7'
            : i % 2 === 0
              ? '#f2c14e'
              : '#dce6f5';
      pools.spawnCombatFx({
        priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH,
        maxLifeMs: (isPolearmOrFist ? 185 : 145) + rng.nextInt(0, 105),
        layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard',
        x: anchorX + (rng.next() - 0.5) * 3,
        y: anchorY + (rng.next() - 0.5) * 3,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        gravityPxPerSec2: 185,
        dragPerSec: 2.2,
        sizePx: isCrimson || (isPolearmOrFist && i % 2 === 0) ? 2 : 1,
        colorHex: sparkHex,
        lightColorHex: isCrimson ? '#e03c4b' : '#f2c14e',
        lightRadiusPx: 5,
        lightIntensity: 0.4,
        glowBands: 2,
      });
    }
  } else {
    spawnImpactSparksFx(pools, rng, sockets.torso.x, sockets.torso.y, 12, '#e03c4b', '#f2c14e', false);
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

// Twin-V angled biome dig debris + wide two-layer outward ground dust wave on floor burial / pry-out
export function spawnFloorBurialTwinVDebris(
  pools: RenderPools,
  rng: SeededRng,
  entryX: number,
  floorY: number,
  surfaceId: SurfaceMaterialId,
  isPryOut: boolean,
): void {
  const surface = BIOME_SURFACE_PROFILES[surfaceId];
  const clodCount = isPryOut ? 6 : 12;
  const chipHex = surface.emitsMetalSparks ? '#9fa7ba' : '#6e5847';
  const dustHex = surface.emitsMetalSparks ? '#c6d4e1' : '#9b8d7a';

  for (let i = 0; i < clodCount; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const speedX = side * (22 + rng.next() * (isPryOut ? 26 : 48));
    const speedY = -(36 + rng.next() * (isPryOut ? 34 : 58));
    pools.spawnCombatFx({
      priority: i < 4 ? POOL_PRIORITY.HIGH : POOL_PRIORITY.NORMAL,
      maxLifeMs: (isPryOut ? 220 : 320) + rng.nextInt(0, 140),
      layer: 'front',
      shape: i % 3 === 0 ? 'shard' : 'pixel',
      x: entryX + side * (1 + rng.next() * 3),
      y: floorY - 1,
      vx: speedX,
      vy: speedY,
      gravityPxPerSec2: 260,
      dragPerSec: 1.4,
      sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: i % 2 === 0 ? chipHex : dustHex,
    });
  }

  if (surface.emitsMetalSparks) {
    const sparkCount = isPryOut ? 3 : 6;
    for (let s = 0; s < sparkCount; s += 1) {
      const side = s % 2 === 0 ? -1 : 1;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH,
        maxLifeMs: 140 + rng.nextInt(0, 90),
        layer: 'front',
        shape: 'spark_line',
        x: entryX + side * 2,
        y: floorY - 1,
        vx: side * (36 + rng.next() * 44),
        vy: -(40 + rng.next() * 42),
        gravityPxPerSec2: 240,
        dragPerSec: 1.6,
        sizePx: 1,
        colorHex: s % 2 === 0 ? '#fff3b0' : '#f2c14e',
        lightColorHex: '#f2c14e',
        lightRadiusPx: 5,
        lightIntensity: 0.34,
        glowBands: 2,
      });
    }
  }

  if (!isPryOut) {
    for (let w = 0; w < 10; w += 1) {
      const side = w % 2 === 0 ? -1 : 1;
      const tier = w < 6 ? 1 : 2;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.NORMAL,
        maxLifeMs: (tier === 1 ? 260 : 360) + rng.nextInt(0, 100),
        layer: 'back',
        shape: 'pixel',
        x: entryX + side * (tier === 1 ? 4 : 9),
        y: floorY - (tier === 1 ? 1 : 3),
        vx: side * (tier === 1 ? 52 + rng.next() * 26 : 30 + rng.next() * 18),
        vy: -(tier === 1 ? 10 + rng.next() * 14 : 20 + rng.next() * 16),
        gravityPxPerSec2: 95,
        dragPerSec: 3.2,
        sizePx: tier === 1 ? 2 : 1,
        colorHex: tier === 1 ? dustHex : '#9b93a8',
      });
    }
  }
}
