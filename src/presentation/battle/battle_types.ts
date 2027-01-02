import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { ActionScript } from '../../core/timing/action_schema.ts';
import type { DefenderCueArchetypeAdapter } from '../physics/contact_solver.ts';
import type { DefenderCueKind } from '../physics/physics_types.ts';
import type { DefenderReactionKind } from '../render/melee_poses.ts';
import type { HeresyImpactBurstVisual, HeresyVisualTier } from '../render/heresy_vfx.ts';
import type { GreatswordCrescentWaveVisual } from '../render/greatsword_heresy_fx.ts';
import type { GauntletsHeresyFxVisual } from '../render/gauntlets_heresy_fx.ts';
import type { SpearHeresyFxVisual } from '../render/spear_heresy_fx.ts';
import type { AstralOrbHeresyFxVisual } from '../render/astral_orb_heresy_fx.ts';
import type { BowHeresyFxVisual } from '../render/bow_heresy_fx.ts';
import type { DaggersHeresyFxVisual } from '../render/daggers_heresy_fx.ts';
import type { TomeHeresyFxVisual } from '../render/tome_heresy_fx.ts';
import type { WandHeresyFxVisual } from '../render/wand_heresy_fx.ts';
import type { EclipseWarpVisualState } from '../render/heresy_warp.ts';
import type { RangedSceneSnapshot } from '../render/ranged_renderer.ts';
import type { SecondaryMotionSceneSnapshot } from '../render/secondary_motion_renderer.ts';
import type {
  FacingDirection,
  SkeletonArchetypeId,
  SolvedSkeletonFrame,
} from '../render/skeleton_types.ts';
import type {
  ActiveSlashArc,
  WeaponPerspectiveState,
} from '../render/weapon_renderer.ts';
import type { BattleCameraSnapshot } from './camera.ts';

export const BATTLE_DRAW_ORDER = [
  'biomeBG',
  'contactShadows',
  'fallenBodies',
  'backHolster',
  'backCape',
  'defenderBody',
  'groundDust',
  'attackerBody',
  'mainWeapon',
  'slashArcs',
  'impacts',
  'additiveLightBuf',
  'foregroundMotes',
  'floatingNumbers',
] as const;

export type BattleDrawLayer = (typeof BATTLE_DRAW_ORDER)[number];

export type MeleeVerdict = 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';

export type LanePreset = 'desktop' | 'portrait';

export type DeathBeat = 'none' | 'freeze' | 'reel' | 'kneel_hang' | 'flat';

export type FloorSlamPancakePhase = 'none' | 'slam_down' | 'grounded_pancake' | 'kneel_rise' | 'stand_up';

export interface FloorBurialVisualState {
  readonly active: boolean;
  readonly allowFloorBurial: boolean;
  readonly entryX: number;
  readonly floorY: number;
  readonly buriedDepthPx: number;
  readonly pryTremorPx: number;
  readonly slitHalfWidthPx: number;
}

export interface PinnedWorldWeaponState {
  readonly weaponId: WeaponId;
  readonly worldX: number;
  readonly worldY: number;
  readonly angleRad: number;
  readonly facing: FacingDirection;
  readonly allowFloorBurial: boolean;
  readonly buriedDepthPx: number;
  readonly pryTremorPx: number;
  readonly floorY: number;
  readonly gripShiftPx?: number | undefined;
}

export type SurrenderStatus = 'idle' | 'queued' | 'blending' | 'playing' | 'held';

export interface SurrenderSnapshot {
  readonly pendingSurrender: boolean;
  readonly active: boolean;
  readonly held: boolean;
  readonly status: SurrenderStatus;
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly blendProgress: number;
  readonly blackBars: boolean;
  readonly canceledByLethal: boolean;
}

export interface DodgeGhostState {
  readonly frame: SolvedSkeletonFrame;
  readonly weaponId: WeaponId | null;
  ageMs: number;
  readonly maxLifeMs: number;
  readonly tintHex: string;
}

export interface DroppedWeaponState {
  readonly weaponId: WeaponId;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly angleRad: number;
  readonly facing: FacingDirection;
  readonly bounceCount: number;
  readonly settled: boolean;
}

export interface GlintEffectState {
  readonly x: number;
  readonly y: number;
  readonly progress: number;
}

export interface EquipGlintState {
  readonly x: number;
  readonly y: number;
  readonly progress: number;
  readonly isGauntletBurst: boolean;
  readonly isCrimsonLightning?: boolean | undefined;
}

export interface FighterRenderState {
  readonly role: 'attacker' | 'defender';
  readonly archetypeId: SkeletonArchetypeId;
  readonly facing: FacingDirection;
  readonly homeX: number;
  readonly x: number;
  readonly velocityX?: number | undefined;
  readonly airborneLiftPx: number;
  readonly collapseProgress: number;
  readonly isFallen: boolean;
  readonly frame: SolvedSkeletonFrame;
  readonly weaponId: WeaponId | null;
  readonly holsterWeaponId: WeaponId | null;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly customWeaponOrigin: { readonly x: number; readonly y: number } | null;
  readonly swingAngleOffsetRad: number;
  readonly aimElevationRad: number;
  readonly flipWeaponEdge?: boolean | undefined;
  readonly heresySteelAlpha?: number | undefined;
  readonly hitFlashHex: string | null;
  readonly renderAlpha?: number | undefined;
  readonly phaseRimHex?: string | null | undefined;
  readonly phaseTintHex?: string | null | undefined;
  readonly phaseTintMix?: number | undefined;
  readonly weaponOpacity?: number | undefined;
  readonly weaponGlowHex?: string | null | undefined;
  readonly weaponGlowMix?: number | undefined;
  readonly holsterOpacity?: number | undefined;
  readonly holsterGlowHex?: string | null | undefined;
  readonly holsterGlowMix?: number | undefined;
  readonly holsterSwayPx?: number | undefined;
  readonly catchDipPx?: number | undefined;
  readonly droppedWeapon: DroppedWeaponState | null;
  readonly dodgeGhosts: readonly DodgeGhostState[];
}

export interface TriggeredHitGateLog {
  readonly hitIndex: number;
  readonly scriptHitT: number;
  readonly firedAtActionMs: number;
  readonly freezeMs: number;
  readonly shakePx: number;
  readonly impactFlash: boolean;
  readonly damage: number;
  readonly dodged: boolean;
  readonly lethal: boolean;
}

export interface MeleeActionRequest {
  readonly weaponId: WeaponId;
  readonly verdict: MeleeVerdict;
  readonly damageType?: DamageType | undefined;
  readonly totalDamage?: number | undefined;
  readonly targetHp?: number | undefined;
  readonly targetMaxHp?: number | undefined;
  readonly forceDodge?: boolean | undefined;
  readonly dodgedHitIndices?: readonly number[] | undefined;
  readonly forceLethal?: boolean | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined;
}

export interface DefenderCueVisualState {
  readonly active: boolean;
  readonly kind: DefenderCueKind | null;
  readonly archetypeAdapter: DefenderCueArchetypeAdapter;
  readonly guardBroken: boolean;
  readonly normalizedT: number;
  readonly emitsRawSparks: boolean;
  readonly emitsCrackingWardPane: boolean;
  readonly emitsSilverDome: false;
  readonly emitsSilverGhosts: false;
  readonly contactX: number;
  readonly contactY: number;
  readonly tremorPx: number;
  readonly clashBeat?: 'stalemate' | 'surge' | 'break' | undefined;
  readonly heroSurgeIntensity?: number | undefined;
  readonly defenderCrackIntensity?: number | undefined;
}

export interface BattleSceneSnapshot {
  readonly lanePreset: LanePreset;
  readonly heresyTier: HeresyVisualTier;
  readonly simTimeMs?: number | undefined;
  readonly activeScript: ActionScript | null;
  readonly activeVerdict: MeleeVerdict | null;
  readonly actionRunning: boolean;
  readonly equipSwapRunning: boolean;
  readonly victoryFlourishRunning: boolean;
  readonly victoryFlourishElapsedMs: number;
  readonly victoryFlourishDurationMs: number;
  readonly pendingSurrender: boolean;
  readonly surrenderRunning: boolean;
  readonly surrenderHeld: boolean;
  readonly surrenderElapsedMs: number;
  readonly surrenderDurationMs: number;
  readonly blackBars: boolean;
  readonly surrender: SurrenderSnapshot;
  readonly actionElapsedMs: number;
  readonly actionDurationMs: number;
  readonly dashX: number;
  readonly camera: BattleCameraSnapshot;
  readonly cameraLeadX: number;
  readonly shakeOffsetX: number;
  readonly shakeOffsetY: number;
  readonly shakeAmplitudePx: number;
  readonly attacker: FighterRenderState;
  readonly defender: FighterRenderState;
  readonly activeDefenderCue: DefenderCueVisualState | null;
  readonly defenderSkidDistancePx: number;
  readonly defenderPancakePhase?: FloorSlamPancakePhase | undefined;
  readonly floorBurial?: FloorBurialVisualState | null | undefined;
  readonly pinnedWorldWeapon?: PinnedWorldWeaponState | null | undefined;
  readonly slashArcs: readonly ActiveSlashArc[];
  readonly activeGlint: GlintEffectState | null;
  readonly equipGlint: EquipGlintState | null;
  readonly ranged?: RangedSceneSnapshot | null | undefined;
  readonly secondaryMotion?: SecondaryMotionSceneSnapshot | null | undefined;
  readonly eclipseWarp?: EclipseWarpVisualState | null | undefined;
  readonly greatswordCrescent?: GreatswordCrescentWaveVisual | null | undefined;
  readonly spearHeresy?: SpearHeresyFxVisual | null | undefined;
  readonly gauntletsHeresy?: GauntletsHeresyFxVisual | null | undefined;
  readonly wandHeresy?: WandHeresyFxVisual | null | undefined;
  readonly tomeHeresy?: TomeHeresyFxVisual | null | undefined;
  readonly bowHeresy?: BowHeresyFxVisual | null | undefined;
  readonly daggersHeresy?: DaggersHeresyFxVisual | null | undefined;
  readonly astralOrbHeresy?: AstralOrbHeresyFxVisual | null | undefined;
  readonly envLightSnuff?: number | undefined;
  readonly envLightReignite?: number | undefined;
  readonly heresyBursts?: readonly HeresyImpactBurstVisual[] | undefined;
  readonly defenderHp: number;
  readonly defenderMaxHp: number;
  readonly defenderLaunched: boolean;
  readonly dodgeStepCount: number;
  readonly lastDodgePoseKind: DefenderReactionKind | null;
  readonly deathBeat: DeathBeat;
  readonly defenderFlinchActive?: boolean | undefined;
  readonly defenderFlinchCount?: number | undefined;
  readonly triggeredGates: readonly TriggeredHitGateLog[];
}
