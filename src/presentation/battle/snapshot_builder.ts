import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { ActionScript } from '../../core/timing/action_schema.ts';
import {
  type AnatomyViolation,
  type PhysicsTelemetryFrame,
  clampAnatomyPose,
  populatePhysicsTelemetryFrame,
} from '../physics/anatomy_constraints.ts';
import { computeLandingKineticEnergy, computeTotalMassKg } from '../physics/kinematics_solver.ts';
import type { DefenderReactionKind } from '../render/melee_poses.ts';
import { type HeresyImpactBurstVisual, type HeresyVisualTier, computeHeresySteelInfusionAlpha } from '../render/heresy_vfx.ts';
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
import type { SkeletonArchetypeId, SkeletonRig } from '../render/skeletons.ts';
import type { ActiveSlashArc, WeaponPerspectiveState } from '../render/weapon_renderer.ts';
import type {
  BattleSceneSnapshot,
  DeathBeat,
  DefenderCueVisualState,
  DodgeGhostState,
  DroppedWeaponState,
  EquipGlintState,
  FloorBurialVisualState,
  FloorSlamPancakePhase,
  GlintEffectState,
  LanePreset,
  MeleeVerdict,
  PinnedWorldWeaponState,
  SurrenderSnapshot,
  TriggeredHitGateLog,
} from './battle_types.ts';
import type { BattleCameraSnapshot } from './camera.ts';
import type { ActiveSlashEntry } from './combat_fx_emitters.ts';
import type { ProgressiveDodgeTracker } from './dodge_death.ts';
import type { EquipSwapVisualState } from './equip_and_arcs.ts';

export interface SnapshotBuildParams {
  readonly lanePreset: LanePreset;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly simTimeMs?: number | undefined;
  readonly activeScript: ActionScript | null;
  readonly activeVerdict: MeleeVerdict | null;
  readonly actionRunning: boolean;
  readonly equipSwapRunning: boolean;
  readonly victoryFlourishRunning: boolean;
  readonly victoryFlourishElapsedMs: number;
  readonly victoryFlourishDurationMs: number;
  readonly surrender?: SurrenderSnapshot | undefined;
  readonly actionElapsedMs: number;
  readonly actionDurationMs: number;
  readonly dashX: number;
  readonly camera: BattleCameraSnapshot;
  readonly attackerRig: SkeletonRig;
  readonly defenderRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly defenderHomeX: number;
  readonly attackerVelocityX?: number | undefined;
  readonly defenderVelocityX?: number | undefined;
  readonly attackerWeapon: WeaponId | null;
  readonly defenderWeapon: WeaponId | null;
  readonly holsterWeapon: WeaponId | null;
  readonly attackerPerspective: WeaponPerspectiveState;
  readonly attackerCustomOrigin: { readonly x: number; readonly y: number } | null;
  readonly attackerSwingAngleRad: number;
  readonly attackerAimRad: number;
  readonly attackerFlipWeaponEdge?: boolean | undefined;
  readonly attackerHitFlashHex: string | null;
  readonly attackerRenderAlpha?: number | undefined;
  readonly attackerSwapVisual?: EquipSwapVisualState | null | undefined;
  readonly attackerCatchDipPx?: number | undefined;
  readonly attackerHolsterSwayPx?: number | undefined;
  readonly defenderHitFlashHex: string | null;
  readonly defenderFallen: boolean;
  readonly defenderLaunched: boolean;
  readonly defenderDroppedWeapon: DroppedWeaponState | null;
  readonly defenderDodgeGhosts: readonly DodgeGhostState[];
  readonly activeDefenderCue: DefenderCueVisualState | null;
  readonly defenderSkidDistancePx: number;
  readonly defenderPancakePhase?: FloorSlamPancakePhase | undefined;
  readonly floorBurial?: FloorBurialVisualState | null | undefined;
  readonly pinnedWorldWeapon?: PinnedWorldWeaponState | null | undefined;
  readonly slashArcs: readonly ActiveSlashEntry[];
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
  readonly defenderDodge?: ProgressiveDodgeTracker | undefined;
  readonly dodgeStepCount?: number | undefined;
  readonly lastDodgePoseKind?: DefenderReactionKind | null | undefined;
  readonly deathBeat: DeathBeat;
  readonly defenderFlinchActive?: boolean | undefined;
  readonly defenderFlinchCount?: number | undefined;
  readonly triggeredGates: readonly TriggeredHitGateLog[];
}

export interface TelemetrySyncInput {
  readonly telemetry: PhysicsTelemetryFrame;
  readonly simDtMs: number;
  readonly physicsMs: number;
  readonly attackerRig: SkeletonRig;
  readonly defenderRig: SkeletonRig;
  readonly attackerWeapon: WeaponId;
  readonly defenderWeapon: WeaponId | null;
  readonly prevAttackerX: number;
  readonly prevAttackerY: number;
  readonly prevDefenderX: number;
  readonly prevDefenderY: number;
  readonly activeWhipLagMs: number;
  readonly activeOvershootRad: number;
  readonly activeCatchDipPx: number;
  readonly attackerHolsterSwayPx: number;
  readonly frameViolations: readonly AnatomyViolation[];
  readonly injectedViolations: readonly AnatomyViolation[];
}

export function injectSampleAnatomyViolations(
  archetype: SkeletonArchetypeId,
  weaponId: WeaponId,
  out: AnatomyViolation[],
): readonly AnatomyViolation[] {
  out.length = 0;
  clampAnatomyPose(archetype, weaponId, {
    shoulderRad: -3.2,
    elbowFlexRad: 0.01,
    torsoPitchRad: 0.88,
    weaponAngleRad: 1.65,
    leadForearmAxisRad: 0.1,
    gripSlidePx: 18,
    maxGripReachPx: 8,
  }, out);
  return out;
}

export function syncChoreoPhysicsTelemetry(input: TelemetrySyncInput): void {
  const dtSec = input.simDtMs > 0 ? input.simDtMs / 1000 : 0;
  const hArch = input.attackerRig.getArchetypeId();
  const tArch = input.defenderRig.getArchetypeId();
  const hMass = computeTotalMassKg(hArch, 'medium', input.attackerWeapon);
  const tMass = computeTotalMassKg(tArch, 'medium', input.defenderWeapon ?? undefined);
  const hy = -input.attackerRig.getAirborneLiftPx();
  const ty = -input.defenderRig.getAirborneLiftPx();
  const hVy = dtSec > 0 ? (hy - input.prevAttackerY) / dtSec : 0;
  const tVy = dtSec > 0 ? (ty - input.prevDefenderY) / dtSec : 0;
  populatePhysicsTelemetryFrame(input.telemetry, {
    simDtMs: input.simDtMs,
    physicsMs: input.physicsMs,
    heroArch: hArch,
    targetArch: tArch,
    heroMassKg: hMass,
    targetMassKg: tMass,
    heroWeaponId: input.attackerWeapon,
    targetWeaponId: input.defenderWeapon,
    heroX: input.attackerRig.getRootX(),
    heroY: hy,
    prevHeroX: input.prevAttackerX,
    prevHeroY: input.prevAttackerY,
    targetX: input.defenderRig.getRootX(),
    targetY: ty,
    prevTargetX: input.prevDefenderX,
    prevTargetY: input.prevDefenderY,
    heroLandingEk: hVy > 0 ? computeLandingKineticEnergy(hMass, hVy) : 0,
    targetLandingEk: tVy > 0 ? computeLandingKineticEnergy(tMass, tVy) : 0,
    activeWhipLagMs: input.activeWhipLagMs,
    activeOvershootRad: input.activeOvershootRad,
    activeCatchDipPx: input.activeCatchDipPx,
    holsterSwayPx: input.attackerHolsterSwayPx,
    frameViolations: input.frameViolations,
    injectedViolations: input.injectedViolations,
  });
}

export function buildBattleSceneSnapshot(p: SnapshotBuildParams): BattleSceneSnapshot {
  const heresyTier: HeresyVisualTier = p.heresyTier ?? 'none';
  const arcs: ActiveSlashArc[] = p.slashArcs.map((a) => ({
    style: a.style,
    originX: a.originX,
    originY: a.originY,
    facing: a.facing,
    aimElevationRad: a.aimElevationRad,
    progress: a.maxLifeMs > 0 ? Math.min(1, a.ageMs / a.maxLifeMs) : 1,
    isCrit: a.isCrit,
    radiusPx: a.radiusPx,
    bladeLocked: true,
    heresyTier: a.heresyTier ?? heresyTier,
  }));
  const surr: SurrenderSnapshot = p.surrender ?? {
    pendingSurrender: false,
    active: false,
    held: false,
    status: 'idle',
    elapsedMs: 0,
    durationMs: 0,
    blendProgress: 0,
    blackBars: p.actionRunning || p.victoryFlourishRunning,
    canceledByLethal: false,
  };
  const attackerHeresySteelAlpha =
    p.actionRunning && !surr.active && !p.victoryFlourishRunning
      ? computeHeresySteelInfusionAlpha(p.actionElapsedMs, p.actionDurationMs, heresyTier)
      : 0;
  return {
    lanePreset: p.lanePreset,
    heresyTier,
    simTimeMs: p.simTimeMs,
    activeScript: p.activeScript,
    activeVerdict: p.activeVerdict,
    actionRunning: p.actionRunning,
    equipSwapRunning: p.equipSwapRunning,
    victoryFlourishRunning: p.victoryFlourishRunning,
    victoryFlourishElapsedMs: p.victoryFlourishElapsedMs,
    victoryFlourishDurationMs: p.victoryFlourishDurationMs,
    pendingSurrender: surr.pendingSurrender,
    surrenderRunning: surr.active,
    surrenderHeld: surr.held,
    surrenderElapsedMs: surr.elapsedMs,
    surrenderDurationMs: surr.durationMs,
    blackBars: surr.blackBars,
    surrender: surr,
    actionElapsedMs: p.actionElapsedMs,
    actionDurationMs: p.actionDurationMs,
    dashX: p.dashX,
    camera: p.camera,
    cameraLeadX: p.camera.x,
    shakeOffsetX: p.camera.shakeX,
    shakeOffsetY: p.camera.shakeY,
    shakeAmplitudePx: p.camera.shakeAmplitudePx,
    attacker: {
      role: 'attacker',
      archetypeId: p.attackerRig.getArchetypeId(),
      facing: p.attackerRig.getFacing(),
      homeX: p.attackerHomeX,
      x: p.attackerRig.getRootX(),
      velocityX: p.attackerVelocityX,
      airborneLiftPx: p.attackerRig.getAirborneLiftPx(),
      collapseProgress: p.attackerRig.getCollapseProgress(),
      isFallen: false,
      frame: p.attackerRig.getSolvedFrame(),
      weaponId: p.attackerWeapon,
      holsterWeaponId: p.holsterWeapon === 'gauntlets' ? null : p.holsterWeapon,
      perspectiveState: p.attackerPerspective,
      customWeaponOrigin: p.attackerCustomOrigin,
      swingAngleOffsetRad: p.attackerSwingAngleRad,
      aimElevationRad: p.attackerAimRad,
      flipWeaponEdge: p.attackerFlipWeaponEdge,
      heresySteelAlpha: attackerHeresySteelAlpha,
      hitFlashHex: p.attackerHitFlashHex,
      renderAlpha: p.attackerRenderAlpha,
      weaponOpacity: p.attackerSwapVisual?.weaponOpacity,
      weaponGlowHex: p.attackerSwapVisual?.weaponGlowHex,
      weaponGlowMix: p.attackerSwapVisual?.weaponGlowMix,
      holsterOpacity: p.attackerSwapVisual?.holsterOpacity,
      holsterGlowHex: p.attackerSwapVisual?.holsterGlowHex,
      holsterGlowMix: p.attackerSwapVisual?.holsterGlowMix,
      holsterSwayPx: p.attackerHolsterSwayPx,
      catchDipPx: p.attackerSwapVisual?.catchDipPx ?? p.attackerCatchDipPx,
      droppedWeapon: null,
      dodgeGhosts: [],
    },
    defender: {
      role: 'defender',
      archetypeId: p.defenderRig.getArchetypeId(),
      facing: p.defenderRig.getFacing(),
      homeX: p.defenderHomeX,
      x: p.defenderRig.getRootX(),
      velocityX: p.defenderVelocityX,
      airborneLiftPx: p.defenderRig.getAirborneLiftPx(),
      collapseProgress: p.defenderRig.getCollapseProgress(),
      isFallen: p.defenderFallen,
      frame: p.defenderRig.getSolvedFrame(),
      weaponId: p.defenderDroppedWeapon ? null : p.defenderWeapon,
      holsterWeaponId: null,
      perspectiveState: p.defenderWeapon === 'gauntlets' ? 'fitted_gauntlet' : 'profile',
      customWeaponOrigin: null,
      swingAngleOffsetRad: 0,
      aimElevationRad: 0,
      hitFlashHex: p.defenderHitFlashHex,
      renderAlpha: p.defenderDodge ? p.defenderDodge.renderAlpha : 1,
      phaseRimHex: p.defenderDodge?.phaseRimHex ?? null,
      phaseTintHex: p.defenderDodge?.phaseTintHex ?? null,
      phaseTintMix: p.defenderDodge?.phaseRimIntensity ?? 0,
      droppedWeapon: p.defenderDroppedWeapon,
      dodgeGhosts: p.defenderDodgeGhosts,
    },
    activeDefenderCue: p.activeDefenderCue,
    defenderSkidDistancePx: p.defenderSkidDistancePx,
    defenderPancakePhase: p.defenderPancakePhase,
    floorBurial: p.floorBurial ?? null,
    pinnedWorldWeapon: p.pinnedWorldWeapon ?? null,
    slashArcs: arcs,
    activeGlint: p.activeGlint,
    equipGlint: p.equipGlint,
    ranged: p.ranged ?? null,
    secondaryMotion: p.secondaryMotion ?? null,
    eclipseWarp: p.eclipseWarp ?? null,
    greatswordCrescent: p.greatswordCrescent ?? null,
    spearHeresy: p.spearHeresy ?? null,
    gauntletsHeresy: p.gauntletsHeresy ?? null,
    wandHeresy: p.wandHeresy ?? null,
    tomeHeresy: p.tomeHeresy ?? null,
    bowHeresy: p.bowHeresy ?? null,
    daggersHeresy: p.daggersHeresy ?? null,
    astralOrbHeresy: p.astralOrbHeresy ?? null,
    envLightSnuff: p.envLightSnuff ?? 0,
    envLightReignite: p.envLightReignite ?? 0,
    heresyBursts: p.heresyBursts,
    defenderHp: p.defenderHp,
    defenderMaxHp: p.defenderMaxHp,
    defenderLaunched: p.defenderLaunched,
    dodgeStepCount: p.defenderDodge ? p.defenderDodge.stepCount : (p.dodgeStepCount ?? 0),
    lastDodgePoseKind: p.defenderDodge ? p.defenderDodge.lastPoseKind : (p.lastDodgePoseKind ?? null),
    deathBeat: p.deathBeat,
    defenderFlinchActive: p.defenderFlinchActive,
    defenderFlinchCount: p.defenderFlinchCount,
    triggeredGates: [...p.triggeredGates],
  };
}
