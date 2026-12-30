import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { BiomeId } from '../../data/biomes.ts';
import type { SkeletonArchetypeId } from '../render/skeleton_types.ts';

export const PIXELS_PER_METER = 26;
export const HEROIC_GRAVITY_PX_S2 = 680;
export const APEX_STALL_VELOCITY_PX_S = 35;
export const APEX_STALL_GRAVITY_SCALE = 0.55;
export const DESCENT_GRAVITY_MULT = 1.35;
export const DESCENT_MASS_EXPONENT = 0.22;
export const LAUNCH_MASS_EXPONENT = 0.45;
export const PUSH_MASS_EXPONENT = 0.55;
export const REFERENCE_MASS_KG = 75;
export const SKID_DIG_IN_FRACTION = 0.75;
export const SKID_DIG_IN_MU_MULT = 1.6;
export const SKIP_BOUNCE_RESTITUTION = 0.28;
export const FLOOR_IMPALEMENT_MIN_DWELL_MS = 500;

export const RUNWAY_EDGE_MARGIN_PX = 8;
export const HOVER_GRAVITY_SCALE_MIN = 0.05;
export const HOVER_GRAVITY_SCALE_MAX = 0.08;
export const SKIP_BOUNCE_MIN_HEIGHT_PX = 3;
export const SKIP_BOUNCE_MAX_HEIGHT_PX = 6;
export const PULL_TREMOR_MIN_MS = 45;
export const PULL_TREMOR_MAX_MS = 60;
export const PULL_TREMOR_MIN_AMP_PX = 1;
export const PULL_TREMOR_MAX_AMP_PX = 2;
export const ENV_IMPULSE_SLOT_COUNT = 6;

export const ARMOR_WEIGHT_TIERS = ['cloth', 'medium', 'plate'] as const;
export type ArmorWeightTier = (typeof ARMOR_WEIGHT_TIERS)[number];
export const ARMOR_MASS_MODIFIERS_KG: Readonly<Record<ArmorWeightTier, number>> = {
  cloth: 0,
  medium: 10,
  plate: 25,
};

export const FORCE_TIERS = ['normal', 'crit', 'heresy'] as const;
export type ForceTier = (typeof FORCE_TIERS)[number];
export const FORCE_TIER_BETA: Readonly<Record<ForceTier, number>> = {
  normal: 1.0,
  crit: 1.25,
  heresy: 1.5,
};

export const SURFACE_MATERIAL_IDS = [
  'damp_cobble',
  'ashlar_stone',
  'polished_marble',
  'forest_loam',
  'arcane_slate_blue',
  'arcane_obsidian_red',
  'arcane_monolith',
  'volcanic_basalt',
] as const;
export type SurfaceMaterialId = (typeof SURFACE_MATERIAL_IDS)[number];

export type LocomotionStyle =
  | 'grounded_agile'
  | 'grounded_heavy'
  | 'hover_spring'
  | 'grounded_rigid'
  | 'monumental_brace';

export interface AnatomyProfile {
  readonly archetypeId: SkeletonArchetypeId;
  readonly baseMassKg: number;
  readonly shoulderRangeRad: readonly [number, number];
  readonly minElbowFlexRad: number;
  readonly torsoLeanRangeRad: readonly [number, number];
  readonly locomotionStyle: LocomotionStyle;
  readonly canSkipBounce: boolean;
  readonly bodyHalfWidthPx: number;
}

export const SKELETON_ANATOMY_PROFILES: Readonly<Record<SkeletonArchetypeId, AnatomyProfile>> = {
  Humanoid: {
    archetypeId: 'Humanoid',
    baseMassKg: 75,
    shoulderRangeRad: [-2.55, 1.85],
    minElbowFlexRad: 0.06,
    torsoLeanRangeRad: [-0.38, 0.48],
    locomotionStyle: 'grounded_agile',
    canSkipBounce: true,
    bodyHalfWidthPx: 9,
  },
  HeavyBrute: {
    archetypeId: 'HeavyBrute',
    baseMassKg: 150,
    shoulderRangeRad: [-2.2, 1.55],
    minElbowFlexRad: 0.14,
    torsoLeanRangeRad: [-0.28, 0.36],
    locomotionStyle: 'grounded_heavy',
    canSkipBounce: false,
    bodyHalfWidthPx: 14,
  },
  FloatingCaster: {
    archetypeId: 'FloatingCaster',
    baseMassKg: 60,
    shoulderRangeRad: [-2.45, 1.95],
    minElbowFlexRad: 0.1,
    torsoLeanRangeRad: [-0.35, 0.4],
    locomotionStyle: 'hover_spring',
    canSkipBounce: true,
    bodyHalfWidthPx: 10,
  },
  ClockworkConstruct: {
    archetypeId: 'ClockworkConstruct',
    baseMassKg: 230,
    shoulderRangeRad: [-2.1, 1.5],
    minElbowFlexRad: 0.18,
    torsoLeanRangeRad: [-0.18, 0.24],
    locomotionStyle: 'grounded_rigid',
    canSkipBounce: false,
    bodyHalfWidthPx: 13,
  },
  ColossalPinnacle: {
    archetypeId: 'ColossalPinnacle',
    baseMassKg: 480,
    shoulderRangeRad: [-1.95, 1.4],
    minElbowFlexRad: 0.16,
    torsoLeanRangeRad: [-0.16, 0.22],
    locomotionStyle: 'monumental_brace',
    canSkipBounce: false,
    bodyHalfWidthPx: 17,
  },
};

export interface WeaponPhysicsProfile {
  readonly weaponId: WeaponId;
  readonly massKg: number;
  readonly comRatio: number;
  readonly wristLockCapRad: number;
  readonly whipLagMs: number;
  readonly overshootDeg: number;
  readonly swapCatchDipPx: number;
  readonly floorImpalementMinDwellMs: number;
}

const makeWeaponProfile = (
  weaponId: WeaponId,
  massKg: number,
  comRatio: number,
  wristLockCapRad: number,
  whipLagMs: number,
  overshootDeg: number,
  swapCatchDipPx: number,
): WeaponPhysicsProfile => ({
  weaponId,
  massKg,
  comRatio,
  wristLockCapRad,
  whipLagMs,
  overshootDeg,
  swapCatchDipPx,
  floorImpalementMinDwellMs: FLOOR_IMPALEMENT_MIN_DWELL_MS,
});

export const WEAPON_PHYSICS_PROFILES: Readonly<Record<WeaponId, WeaponPhysicsProfile>> = {
  throwing_daggers: makeWeaponProfile('throwing_daggers', 0.4, 0.3, 0.65, 0, 0, 1),
  wand: makeWeaponProfile('wand', 0.5, 0.42, 0.65, 0, 0, 1),
  tome: makeWeaponProfile('tome', 1.4, 0.5, 0.55, 0, 0, 2),
  bow: makeWeaponProfile('bow', 1.6, 0.48, 0.42, 6, 1.5, 2),
  sword: makeWeaponProfile('sword', 1.8, 0.32, 0.42, 14, 3.5, 3),
  astral_orb: makeWeaponProfile('astral_orb', 2.0, 0.5, 0.55, 0, 0, 2),
  spear: makeWeaponProfile('spear', 2.4, 0.54, 0.22, 18, 3.5, 5),
  gauntlets: makeWeaponProfile('gauntlets', 2.6, 0.5, 0.35, 0, 1.0, 2),
  axe: makeWeaponProfile('axe', 3.8, 0.78, 0.22, 28, 7.5, 5),
  greatsword: makeWeaponProfile('greatsword', 8.5, 0.62, 0.22, 35, 9.5, 6),
};

export type SurfaceDebrisTag =
  | 'cobble_chip'
  | 'mortar_dust'
  | 'stone_chip'
  | 'marble_shard'
  | 'loam_clod'
  | 'pine_needle'
  | 'slate_flake'
  | 'rune_spark'
  | 'obsidian_shard'
  | 'monolith_dust'
  | 'basalt_cinder'
  | 'volcanic_ash';

export interface BiomeSurfaceProfile {
  readonly id: SurfaceMaterialId;
  readonly muKinetic: number;
  readonly restitution: number;
  readonly dustGain: number;
  readonly muStatic: number;
  readonly hardness: number;
  readonly emitsMetalSparks: boolean;
  readonly debrisTags: readonly SurfaceDebrisTag[];
}

const makeSurfaceProfile = (
  id: SurfaceMaterialId,
  muKinetic: number,
  restitution: number,
  dustGain: number,
  muStatic: number,
  hardness: number,
  emitsMetalSparks: boolean,
  debrisTags: readonly SurfaceDebrisTag[],
): BiomeSurfaceProfile => ({
  id,
  muKinetic,
  restitution,
  dustGain,
  muStatic,
  hardness,
  emitsMetalSparks,
  debrisTags,
});

export const BIOME_SURFACE_PROFILES: Readonly<Record<SurfaceMaterialId, BiomeSurfaceProfile>> = {
  damp_cobble: makeSurfaceProfile('damp_cobble', 0.85, 0.38, 0.65, 1.06, 0.78, true, ['cobble_chip', 'mortar_dust']),
  ashlar_stone: makeSurfaceProfile('ashlar_stone', 0.84, 0.4, 0.8, 1.05, 0.85, true, ['stone_chip', 'mortar_dust']),
  polished_marble: makeSurfaceProfile('polished_marble', 0.72, 0.48, 0.55, 0.9, 0.96, true, ['marble_shard', 'stone_chip']),
  forest_loam: makeSurfaceProfile('forest_loam', 0.95, 0.15, 0.75, 1.18, 0.3, false, ['loam_clod', 'pine_needle']),
  arcane_slate_blue: makeSurfaceProfile('arcane_slate_blue', 0.78, 0.42, 0.6, 0.98, 0.88, true, ['slate_flake', 'rune_spark']),
  arcane_obsidian_red: makeSurfaceProfile('arcane_obsidian_red', 0.78, 0.44, 0.65, 0.98, 0.9, true, ['obsidian_shard', 'rune_spark']),
  arcane_monolith: makeSurfaceProfile('arcane_monolith', 0.76, 0.45, 0.7, 0.95, 0.94, true, ['monolith_dust', 'rune_spark']),
  volcanic_basalt: makeSurfaceProfile('volcanic_basalt', 0.82, 0.35, 1.15, 1.04, 0.72, true, ['basalt_cinder', 'volcanic_ash']),
};

export const BIOME_TO_SURFACE_MATERIAL: Readonly<Record<BiomeId, SurfaceMaterialId>> = {
  overworld_prison_cells: 'damp_cobble',
  overworld_castle_keep: 'ashlar_stone',
  overworld_inquisition_sanctum: 'polished_marble',
  overworld_spruce_forest: 'forest_loam',
  nethercore_high_spire: 'arcane_slate_blue',
  nethercore_mid_tower: 'arcane_obsidian_red',
  nethercore_tower_base: 'arcane_monolith',
  nethercore_volcanic_mountains: 'volcanic_basalt',
};

export function getBiomeSurfaceProfile(biomeId: BiomeId): BiomeSurfaceProfile {
  return BIOME_SURFACE_PROFILES[BIOME_TO_SURFACE_MATERIAL[biomeId]];
}

export const SHARED_DEFENDER_CUE_KINDS = [
  'failed_sidestep',
  'desperate_guard_break',
  'x_guard_clash',
  'resist_dig_in',
  'shield_eyes_brace',
  'scramble_rise',
  'air_flail_catch',
  'panic_backpedal',
] as const;
export type SharedDefenderCueKind = (typeof SHARED_DEFENDER_CUE_KINDS)[number];

export const HERO_ONLY_DEFENDER_CUE_KINDS = [
  'ground_drag_yank',
  'grab_and_throw',
] as const;
export type HeroOnlyDefenderCueKind = (typeof HERO_ONLY_DEFENDER_CUE_KINDS)[number];

export const DEFENDER_CUE_KINDS = [
  ...SHARED_DEFENDER_CUE_KINDS,
  ...HERO_ONLY_DEFENDER_CUE_KINDS,
] as const;
export type DefenderCueKind = SharedDefenderCueKind | HeroOnlyDefenderCueKind;

export const HERO_GUARD_CATEGORIES = [
  'hilted_hafted',
  'brawler_martial',
  'arcane_caster',
] as const;
export type HeroGuardCategory = (typeof HERO_GUARD_CATEGORIES)[number];

export function resolveHeroGuardCategory(weaponId: WeaponId): HeroGuardCategory {
  if (weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear') {
    return 'hilted_hafted';
  }
  if (weaponId === 'gauntlets' || weaponId === 'bow' || weaponId === 'throwing_daggers') {
    return 'brawler_martial';
  }
  return 'arcane_caster';
}

export type DefenderCueTargetSocket = 'weaponContactSocket' | 'torso' | 'overhead' | 'feet';

export interface DefenderCue {
  readonly tMs: number;
  readonly durationMs: number;
  readonly kind: DefenderCueKind;
  readonly hitIndex?: number | undefined;
  readonly pressForce?: number | undefined;
  readonly targetSocket?: DefenderCueTargetSocket | undefined;
}

export type EnvImpulseKind = 'shockwave' | 'slash_gust' | 'landing_thud' | 'vacuum_pull' | 'heresy_snuff';

export interface EnvImpulseSlot {
  active: boolean;
  kind: EnvImpulseKind;
  originX: number;
  originY: number;
  radiusPx: number;
  strength: number;
  directionX: number;
  ageMs: number;
  durationMs: number;
}

export type PhysicsAudioKind =
  | 'skid_scrape'
  | 'boot_dig_in'
  | 'skip_bounce'
  | 'landing_thud'
  | 'pull_strain'
  | 'floor_impale'
  | 'metal_spark'
  | 'prop_clatter';

export interface PhysicsAudioEvent {
  readonly kind: PhysicsAudioKind;
  readonly surfaceId: SurfaceMaterialId;
  readonly worldX: number;
  readonly pan: number;
  readonly intensity: number;
  readonly kineticEnergyJ: number;
  readonly atMs: number;
}

export interface PhysicsConfig {
  readonly tier1Enabled: boolean;
  readonly tier2Enabled: boolean;
  readonly tier3Enabled: boolean;
  readonly ambientPhysics: boolean;
}

export const DEFAULT_PHYSICS_CONFIG: PhysicsConfig = {
  tier1Enabled: true,
  tier2Enabled: true,
  tier3Enabled: true,
  ambientPhysics: true,
};
