import type { BattlePhase, WeaponId } from '../../core/combat/combat_types.ts';
import { SeededRng } from '../../core/rng.ts';
import type { ActionHit, ActionScript } from '../../core/timing/action_schema.ts';
import type { ClockTick, MasterClock } from '../../core/timing/master_clock.ts';
import { getWeaponById } from '../../data/weapons.ts';
import { type AnatomyViolation, DEFAULT_PHYSICS_TUNING_SCALES, type GlowSwapMode, type PhysicsTelemetryFrame, type PhysicsTuningScales, computeHolsterStrapSwayPx, createEmptyPhysicsTelemetry } from '../physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../physics/physics_types.ts';
import { WeaponTipTrailBuffer } from '../render/anim_clip.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, MIN_REGISTERED_VICTORY_FLOURISH_MS, type WeaponClipRegistry, applyVictoryFlourishPlayback, applyWeaponIdlePlayback, dispatchAttackerPhasePlayback, stepIdleWeaponRig } from '../render/clips/clip_registry.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import { type HeresyVisualTier, clearHeresyImpactBurstPool, createHeresyImpactBurstPool, isHeresyActive, snapshotHeresyImpactBursts, spawnHeresyImpactBurst, stepHeresyImpactBursts } from '../render/heresy_vfx.ts';
import type { MeleePosePhase } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import { isRangedWeaponId } from '../render/ranged_renderer.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type SkeletonArchetypeId, SkeletonRig, get12FpsFrameIndex } from '../render/skeletons.ts';
import { type WeaponPerspectiveState, computeMeleeDashX } from '../render/weapon_renderer.ts';
import type { BattleSceneSnapshot, DodgeGhostState, DroppedWeaponState, EquipGlintState, GlintEffectState, LanePreset, MeleeActionRequest, TriggeredHitGateLog } from './battle_types.ts';
import { BattleCamera, DESKTOP_ENEMY_X, DESKTOP_HERO_X, MAX_CAMERA_LEAD_DESKTOP, MAX_CAMERA_LEAD_PORTRAIT, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from './camera.ts';
import { BLADE_FX_SPARK_TAIL_MS, DODGE_GHOST_DECAY_MS, EQUIP_SWAP_DURATION_MS, type FlinchTracker, HIT_FLASH_DURATION_MS, type HitFlashTracker, LETHAL_HITSTOP_MS, type LiveActionState, MAX_SHAKE_PX, POST_RETURN_STANDUP_DELAY_MS, RAPID_HIT_DARK_GAP_MS, RAPID_HIT_FLASH_DECAY_MS, VICTORY_FLOURISH_DURATION_MS, type VerticalLaunchTracker, createFlinchTracker, createHitFlashTracker, createVerticalLaunchTracker, isHitDodgedForAction, resolveHitFlashHex, spawnGroundDustFx, stepHitFlash, triggerHitFlash } from './choreographer_fx.ts';
import { maybeSpawnMeleeSprintDust } from './combat_fx_emitters.ts';
import { createDefenderCueTracker, createDefenderSkidTracker, isDefenderRecovering, stepDefenderLifecycle, triggerDefenderFinisherPostEffect } from './defender_cue_runner.ts';
import { DEATH_FREEZE_MS, DEATH_TOTAL_TRAGIC_MS, beginTragicCollapse, createCollapseTracker, createDodgeTracker, stepDodgeGhosts, stepDroppedWeaponPhysics, triggerProgressiveDodgeHit } from './dodge_death.ts';
import { type ActiveSlashEntry, type EquipSwapState, type EquipSwapVisualState, applyDefenderHitReaction, buildBladeLockedSlashEntry, createEquipSwapState, emitHitFeedbackFx, findSpearRecoilHitIndex, hasPreLaunchedSlashCue, recordAttackerWeaponTip, snapOffBladeLockedSlashEntries, spawnBacklashFeedback, spawnDodgeFloater, spawnWhiffFeedback, stepBladeLockedSlashEntries, stepClipSlashCues, stepEquipSwapState } from './equip_and_arcs.ts';
import { beginFloorBurialRuntime, clearFloorBurialRuntime, createFloorBurialRuntime, stepFloorBurialAndPinned } from './floor_burial_runtime.ts';
import { stepVictoryFlourishOverlay } from './flourish_overlay.ts';
import { HeresyCritRuntime, buildLiveActionForRequest, computeAttackerAimRad, stepActionGlintAndAirPull, stepRecoveryOrWarpReturn } from './heresy_crit_runtime.ts';
import { buildRangedSceneSnapshot, clearRangedRunnerState, createRangedRunnerState, isRangedActionSettled, onRangedImpactGate, resolveLiveRangedMuzzle, spawnRangedBacklashFx, stepRangedRunner, syncRangedWeaponOwnership, triggerArcaneDomeShatter } from './ranged_runner.ts';
import { SecondaryMotionRuntime, type SecondaryWearState } from './secondary_motion_runtime.ts';
import { buildBattleSceneSnapshot, injectSampleAnatomyViolations, syncChoreoPhysicsTelemetry } from './snapshot_builder.ts';
import { type SurrenderRequestContext, type SurrenderRequestOutcome, SurrenderRuntime } from './surrender_runtime.ts';

export {
  BLADE_FX_SPARK_TAIL_MS, DEATH_FREEZE_MS, DEATH_TOTAL_TRAGIC_MS, DESKTOP_ENEMY_X, DESKTOP_HERO_X,
  DODGE_GHOST_DECAY_MS, EQUIP_SWAP_DURATION_MS, HIT_FLASH_DURATION_MS, LETHAL_HITSTOP_MS,
  MAX_CAMERA_LEAD_DESKTOP, MAX_CAMERA_LEAD_PORTRAIT, MAX_SHAKE_PX, MIN_REGISTERED_VICTORY_FLOURISH_MS,
  PORTRAIT_ENEMY_X, PORTRAIT_HERO_X, POST_RETURN_STANDUP_DELAY_MS, RAPID_HIT_DARK_GAP_MS,
  RAPID_HIT_FLASH_DECAY_MS, VICTORY_FLOURISH_DURATION_MS,
};

export interface BattleChoreographerConfig {
  readonly clock: MasterClock; readonly pools: RenderPools;
  readonly clipRegistry?: WeaponClipRegistry | undefined;
  readonly attackerArchetype?: SkeletonArchetypeId | undefined;
  readonly defenderArchetype?: SkeletonArchetypeId | undefined;
  readonly attackerWeapon?: WeaponId | undefined;
  readonly defenderWeapon?: WeaponId | null | undefined;
  readonly holsterWeapon?: WeaponId | null | undefined;
  readonly lanePreset?: LanePreset | undefined; readonly rngSeed?: number | undefined;
}

export class BattleChoreographer {
  private readonly clock: MasterClock; private readonly pools: RenderPools;
  private readonly clipRegistry: WeaponClipRegistry; private readonly rng: SeededRng;
  private readonly camera = new BattleCamera(); private readonly tipTrail = new WeaponTipTrailBuffer(12);
  private readonly attackerRig: SkeletonRig; private readonly defenderRig: SkeletonRig;
  private lanePreset: LanePreset; private attackerWeapon: WeaponId;
  private defenderWeapon: WeaponId | null; private holsterWeapon: WeaponId | null;
  private defenderMaxHp = 180; private defenderHp = 180; private heroHp = 100;
  private attackerHomeX = DESKTOP_HERO_X; private defenderHomeX = DESKTOP_ENEMY_X;
  private currentDashX = DESKTOP_HERO_X + 60;
  private attackerPerspective: WeaponPerspectiveState = 'profile';
  private attackerCustomOrigin: { readonly x: number; readonly y: number } | null = null;
  private attackerSwingAngleRad = 0; private attackerAimRad = 0; private clipTrailActive = false; private attackerFlipWeaponEdge = false;
  private activeGlint: GlintEffectState | null = null; private equipGlint: EquipGlintState | null = null;
  private lastIdleFrameIdx = -1; private idlePhaseOffsetMs = 0; private liveAction: LiveActionState | null = null;
  private equipSwap: EquipSwapState | null = null; private swapVisualState: EquipSwapVisualState | null = null;
  private attackerHolsterSwayPx = 0; private telemetryEnabled = false;
  private tuningScales: PhysicsTuningScales = DEFAULT_PHYSICS_TUNING_SCALES;
  private readonly telemetry: PhysicsTelemetryFrame = createEmptyPhysicsTelemetry();
  private readonly frameViolations: AnatomyViolation[] = [];
  private readonly injectedViolations: AnatomyViolation[] = [];
  private activeWhipLagMs = 0; private activeOvershootRad = 0; private activeCatchDipPx = 0;
  private prevAttackerX = DESKTOP_HERO_X; private prevAttackerY = 0;
  private prevDefenderX = DESKTOP_ENEMY_X; private prevDefenderY = 0;
  private attackerVelocityX = 0; private defenderVelocityX = 0;
  private victoryFlourishElapsedMs = -1; private victoryFlourishDurationMs = VICTORY_FLOURISH_DURATION_MS;
  private readonly triggeredGates: TriggeredHitGateLog[] = [];
  private readonly slashArcs: ActiveSlashEntry[] = [];
  private readonly defenderDodgeGhosts: DodgeGhostState[] = [];
  private defenderDroppedWeapon: DroppedWeaponState | null = null;
  private attackerHitFlash: HitFlashTracker = createHitFlashTracker();
  private defenderHitFlash: HitFlashTracker = createHitFlashTracker();
  private defenderFlinch: FlinchTracker = createFlinchTracker();
  private defenderLaunch: VerticalLaunchTracker = createVerticalLaunchTracker();
  private defenderDodge = createDodgeTracker(); private defenderCollapse = createCollapseTracker();
  private defenderCue = createDefenderCueTracker(); private defenderSkid = createDefenderSkidTracker();
  private floorBurial = createFloorBurialRuntime(); private readonly ranged = createRangedRunnerState();
  private readonly secondaryMotion = new SecondaryMotionRuntime(); private readonly surrender = new SurrenderRuntime();
  private heresyTier: HeresyVisualTier = 'none'; private readonly heresyBursts = createHeresyImpactBurstPool(); private readonly heresyRuntime = new HeresyCritRuntime();
  private clipAllowFloorBurial = false; private lethalFreezePending = false; private lethalCollapseDir: 1 | -1 = 1;

  constructor(config: BattleChoreographerConfig) {
    this.clock = config.clock; this.pools = config.pools;
    this.clipRegistry = config.clipRegistry ?? DEFAULT_WEAPON_CLIP_REGISTRY;
    this.rng = new SeededRng(config.rngSeed ?? 0x2b1c0de);
    this.lanePreset = config.lanePreset ?? 'desktop';
    this.attackerWeapon = config.attackerWeapon ?? 'sword';
    this.defenderWeapon = config.defenderWeapon !== undefined ? config.defenderWeapon : 'sword';
    this.holsterWeapon = config.holsterWeapon !== undefined ? config.holsterWeapon : null;
    this.attackerHomeX = this.lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
    this.defenderHomeX = this.lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
    this.attackerRig = new SkeletonRig({ archetypeId: config.attackerArchetype ?? 'Humanoid', rootX: this.attackerHomeX, floorY: FLOOR_Y, facing: 1 });
    this.defenderRig = new SkeletonRig({ archetypeId: config.defenderArchetype ?? 'Humanoid', rootX: this.defenderHomeX, floorY: FLOOR_Y, facing: -1 });
    this.idlePhaseOffsetMs = this.clock.getSimTimeMs(); this.lastIdleFrameIdx = 0;
    this.applyWeaponIdleStances(0); this.recomputeStandoffDashX(); syncRangedWeaponOwnership(this.ranged, this.attackerWeapon);
    this.secondaryMotion.reset(this.attackerRig, this.defenderRig, this.defenderHp, this.defenderMaxHp);
  }

  getAttackerRig(): SkeletonRig { return this.attackerRig; }
  getDefenderRig(): SkeletonRig { return this.defenderRig; }
  getAttackerWeapon(): WeaponId { return this.attackerWeapon; }
  getHolsterWeapon(): WeaponId | null { return this.holsterWeapon; }
  triggerRangedBlockShatter(input: Parameters<typeof triggerArcaneDomeShatter>[1]) { return triggerArcaneDomeShatter(this.ranged, input); }
  getLanePreset(): LanePreset { return this.lanePreset; }
  getDashX(): number { return this.currentDashX; }
  getCamera(): BattleCamera { return this.camera; }
  getCameraLeadX(): number { return this.camera.x; }
  getWeaponTipTrail(): WeaponTipTrailBuffer { return this.tipTrail; }
  getClipRegistry(): WeaponClipRegistry { return this.clipRegistry; }
  getVictoryFlourishDurationMs(): number { return this.clipRegistry.getVictoryFlourishDurationMs(this.attackerWeapon); }
  isActionRunning(): boolean { return this.liveAction !== null; }
  isEquipSwapRunning(): boolean { return this.equipSwap !== null; }
  isVictoryFlourishRunning(): boolean { return this.victoryFlourishElapsedMs >= 0; }
  isPendingSurrender(): boolean { return this.surrender.isPending(); }
  isSurrenderRunning(): boolean { return this.surrender.isActive(); }
  isSurrenderHeld(): boolean { return this.surrender.isHeld(); }
  setHeresyTier(tier: HeresyVisualTier): void { this.heresyTier = tier; }
  getHeresyTier(): HeresyVisualTier { return this.heresyTier; }
  isWarpPreviewRunning(): boolean { return this.heresyRuntime.isPreviewRunning(); }
  playEclipseWarpPreview(): void {
    this.resetCombatState();
    const hb = this.attackerRig.getSockets().hurtbox;
    this.heresyRuntime.startPreview({ attackerHomeX: this.attackerHomeX, dashX: this.currentDashX, defenderHomeX: this.defenderHomeX, defenderBodyHalfW: ARCHETYPE_SPECS[this.defenderRig.getArchetypeId()].hurtboxHalfWidthPx, lanePreset: this.lanePreset, tier: this.heresyTier }, hb.width, hb.height);
  }
  setHeroHp(hp: number): void { this.heroHp = Math.max(0, Number.isFinite(hp) ? hp : 100); }
  getHeroHp(): number { return this.heroHp; }
  cancelPendingSurrender(): void { this.surrender.cancelPending(); }
  requestSurrender(phase?: BattlePhase): SurrenderRequestOutcome {
    const out = this.surrender.requestSurrender(this.buildSurrenderContext(get12FpsFrameIndex(Math.max(0, this.clock.getSimTimeMs() - this.idlePhaseOffsetMs)), phase));
    if (out === 'started') {
      this.equipSwap = null; this.swapVisualState = null; this.equipGlint = null; this.activeGlint = null; this.activeCatchDipPx = 0; this.slashArcs.length = 0;
      clearFloorBurialRuntime(this.floorBurial); this.clipAllowFloorBurial = false; this.camera.setIdleTarget();
    }
    return out;
  }
  setPhysicsTelemetryEnabled(enabled: boolean): void { this.telemetryEnabled = enabled; if (enabled) this.syncPhysicsTelemetry(0, 0); }
  getPhysicsTuningScales(): PhysicsTuningScales { return this.tuningScales; }
  setPhysicsTuningScales(patch: Partial<PhysicsTuningScales>): void { this.tuningScales = { ...this.tuningScales, ...patch }; }
  getPhysicsTelemetry(): Readonly<PhysicsTelemetryFrame> { if (!this.telemetryEnabled) this.syncPhysicsTelemetry(0, 0); return this.telemetry; }
  setAmbientPhysics(enabled: boolean): void { this.secondaryMotion.setAmbientPhysics(enabled); }
  isAmbientPhysicsEnabled(): boolean { return this.secondaryMotion.isAmbientPhysicsEnabled(); }
  setWearOverride(wear: SecondaryWearState | null): void { this.secondaryMotion.setWearOverride(wear); }
  getWearOverride(): SecondaryWearState | null { return this.secondaryMotion.getWearOverride(); }
  getSecondaryMotionRuntime(): SecondaryMotionRuntime { return this.secondaryMotion; }
  injectAnatomyViolationTest(archetype?: SkeletonArchetypeId): readonly AnatomyViolation[] {
    injectSampleAnatomyViolations(archetype ?? this.attackerRig.getArchetypeId(), this.attackerWeapon, this.injectedViolations);
    this.syncPhysicsTelemetry(0, 0); return this.injectedViolations;
  }
  clearInjectedViolations(): void { this.injectedViolations.length = 0; this.syncPhysicsTelemetry(0, 0); }

  setAttackerWeapon(weaponId: WeaponId): void {
    this.attackerWeapon = weaponId; syncRangedWeaponOwnership(this.ranged, weaponId);
    this.attackerPerspective = weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile';
    this.recomputeStandoffDashX();
    if (this.surrender.isActive()) { this.surrender.reset(); this.attackerRig.setLegOverride(null); }
    if (!this.liveAction && !this.equipSwap && this.victoryFlourishElapsedMs < 0) this.applyWeaponIdleStances(0);
  }

  setHolsterWeapon(weaponId: WeaponId | null): void { this.holsterWeapon = weaponId === 'gauntlets' ? null : weaponId; }
  setAttackerArchetype(archetypeId: SkeletonArchetypeId): void { this.attackerRig.setArchetypeId(archetypeId); this.resetCombatState(); }
  setFloorY(floorY: number): void { this.attackerRig.setFloorY(floorY); this.defenderRig.setFloorY(floorY); }
  setDefenderArchetype(archetypeId: SkeletonArchetypeId): void {
    this.defenderRig.setArchetypeId(archetypeId);
    this.defenderWeapon = archetypeId === 'Humanoid' ? 'sword' : archetypeId === 'HeavyBrute' ? 'axe' : null;
    this.resetCombatState();
  }
  setLanePreset(preset: LanePreset): void {
    this.lanePreset = preset;
    this.attackerHomeX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
    this.defenderHomeX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
    this.resetCombatState();
  }

  resetCombatState(): void {
    this.clock.clearHitstop(); this.camera.reset(); this.tipTrail.clear();
    this.liveAction = null; this.equipSwap = null; this.swapVisualState = null; this.victoryFlourishElapsedMs = -1;
    this.activeWhipLagMs = 0; this.activeOvershootRad = 0; this.activeCatchDipPx = 0;
    this.frameViolations.length = 0; this.injectedViolations.length = 0;
    this.prevAttackerX = this.attackerHomeX; this.prevAttackerY = 0;
    this.prevDefenderX = this.defenderHomeX; this.prevDefenderY = 0;
    this.attackerVelocityX = 0; this.defenderVelocityX = 0;
    this.victoryFlourishDurationMs = this.clipRegistry.getVictoryFlourishDurationMs(this.attackerWeapon);
    this.triggeredGates.length = 0; this.slashArcs.length = 0; this.defenderDodgeGhosts.length = 0;
    this.defenderDroppedWeapon = null; this.activeGlint = null; this.equipGlint = null;
    this.attackerCustomOrigin = null; this.attackerSwingAngleRad = 0; this.attackerAimRad = 0; this.clipTrailActive = false; this.attackerFlipWeaponEdge = false;
    this.attackerHitFlash = createHitFlashTracker(); this.defenderHitFlash = createHitFlashTracker();
    this.defenderFlinch = createFlinchTracker(); this.defenderLaunch.active = false;
    this.defenderDodge = createDodgeTracker(); this.defenderCollapse = createCollapseTracker();
    this.defenderCue = createDefenderCueTracker(); this.defenderSkid = createDefenderSkidTracker();
    clearFloorBurialRuntime(this.floorBurial); clearRangedRunnerState(this.ranged); this.surrender.reset(); clearHeresyImpactBurstPool(this.heresyBursts); this.heresyRuntime.reset(); this.clipAllowFloorBurial = false;
    this.lethalFreezePending = false; this.lethalCollapseDir = 1; this.defenderHp = this.defenderMaxHp; this.heroHp = 100;
    for (const [rig, x, facing] of [[this.attackerRig, this.attackerHomeX, 1], [this.defenderRig, this.defenderHomeX, -1]] as const) {
      rig.setIKOverride(null); rig.setLegOverride(null); rig.setFacing(facing); rig.setRootX(x); rig.setAirborneLiftPx(0); rig.setCollapseProgress(0);
    }
    this.idlePhaseOffsetMs = this.clock.getSimTimeMs(); this.lastIdleFrameIdx = 0;
    this.applyWeaponIdleStances(0);
    this.recomputeStandoffDashX(); syncRangedWeaponOwnership(this.ranged, this.attackerWeapon);
    this.secondaryMotion.reset(this.attackerRig, this.defenderRig, this.defenderHp, this.defenderMaxHp);
  }

  playVictoryFlourish(): void {
    this.liveAction = null; this.equipSwap = null; this.surrender.reset(); this.attackerRig.setLegOverride(null); this.slashArcs.length = 0; this.equipGlint = null;
    clearFloorBurialRuntime(this.floorBurial); this.clipAllowFloorBurial = false;
    this.camera.setIdleTarget();
    this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0);
    this.victoryFlourishElapsedMs = 0;
    const res = applyVictoryFlourishPlayback(this.attackerRig, this.attackerWeapon, 0, get12FpsFrameIndex(this.clock.getSimTimeMs()), 75, this.clipRegistry);
    this.victoryFlourishDurationMs = res.durationMs;
    this.attackerPerspective = res.perspectiveState; this.attackerSwingAngleRad = res.weaponAngleRad; this.clipTrailActive = res.trailActive; this.attackerFlipWeaponEdge = false; this.clipAllowFloorBurial = res.sample?.allowFloorBurial === true;
  }

  playEquipSwap(targetWeaponId: WeaponId, keepHolster = true, mode: GlowSwapMode = 'standard'): void {
    if (targetWeaponId === this.attackerWeapon) return;
    this.liveAction = null; this.victoryFlourishElapsedMs = -1; this.surrender.reset(); this.attackerRig.setLegOverride(null); this.slashArcs.length = 0;
    this.activeGlint = null; this.equipGlint = null; this.clipTrailActive = false; this.attackerFlipWeaponEdge = false;
    this.camera.setIdleTarget();
    this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0);
    this.equipSwap = createEquipSwapState(this.attackerWeapon, targetWeaponId, keepHolster, mode);
    this.swapVisualState = null; this.activeCatchDipPx = 0;
  }

  playMeleeAction(request: MeleeActionRequest): ActionScript {
    this.attackerWeapon = request.weaponId; this.resetCombatState();
    const built = buildLiveActionForRequest({ request, defaultHeresyTier: this.heresyTier, clipRegistry: this.clipRegistry, attackerHomeX: this.attackerHomeX, defenderHomeX: this.defenderHomeX, standoffDashX: this.recomputeStandoffDashX(), defenderRig: this.defenderRig });
    this.defenderMaxHp = built.defenderMaxHp; this.defenderHp = built.defenderHp; this.currentDashX = built.dashX;
    if (request.verdict === 'Backlash') this.camera.lockBacklash();
    this.liveAction = built.liveAction;
    this.dispatchPhase(this.liveAction, 'windup', 0, 0, request.verdict === 'Backlash' ? 0 : 65, 0);
    return built.liveAction.script;
  }

  step(tick: ClockTick): void {
    const { displayDtMs: displayDt, simDtMs: simDt } = tick;
    if (displayDt > 0) { this.pools.combatFxPool.step(displayDt); this.pools.bloodPool.step(tick.hitstopActive ? displayDt : simDt, tick.hitstopActive); stepHeresyImpactBursts(this.heresyBursts, displayDt); }
    this.camera.step(displayDt, simDt);
    stepHitFlash(this.attackerHitFlash, displayDt, simDt, tick.hitstopActive);
    stepHitFlash(this.defenderHitFlash, displayDt, simDt, tick.hitstopActive);
    if (simDt <= 0) return;

    if (this.lethalFreezePending) { this.lethalFreezePending = false; this.startDefenderCollapse(); }
    this.pools.ambientPool.step(simDt);
    this.pools.floaterPool.step(simDt);
    stepDodgeGhosts(this.defenderDodgeGhosts, simDt);
    this.defenderDroppedWeapon = stepDroppedWeaponPhysics(this.defenderDroppedWeapon, simDt, (x) => spawnGroundDustFx(this.pools, this.rng, x, FLOOR_Y, 5, '#9b93a8'));

    const physT0 = this.telemetryEnabled ? performance.now() : 0;
    if (this.telemetryEnabled) this.frameViolations.length = 0;
    this.activeWhipLagMs = 0; this.activeOvershootRad = 0;

    const relSimMs = Math.max(0, tick.simTimeMs - this.idlePhaseOffsetMs);
    const idleIdx = get12FpsFrameIndex(relSimMs);
    if (this.equipSwap) {
      const res = stepEquipSwapState(this.equipSwap, this.attackerRig, this.pools, this.rng, idleIdx, simDt, this.clipRegistry);
      if (res.swappedWeapon) { this.attackerWeapon = res.swappedWeapon; syncRangedWeaponOwnership(this.ranged, res.swappedWeapon); this.recomputeStandoffDashX(); }
      if (res.swappedHolster !== undefined) this.holsterWeapon = res.swappedHolster;
      this.attackerPerspective = res.perspective; this.attackerSwingAngleRad = res.weaponAngleRad; this.attackerCustomOrigin = res.customOrigin; this.equipGlint = res.glint;
      this.swapVisualState = res.done ? null : res.visual;
      this.activeCatchDipPx = res.done ? 0 : res.visual.catchDipPx;
      if (res.done) { this.equipSwap = null; this.idlePhaseOffsetMs = this.clock.getSimTimeMs(); this.applyWeaponIdleStances(0); }
    } else if (this.victoryFlourishElapsedMs >= 0) {
      this.swapVisualState = null; this.activeCatchDipPx = 0;
      this.stepVictoryFlourish(simDt, idleIdx);
    } else if (this.surrender.isActive()) {
      this.swapVisualState = null; this.activeCatchDipPx = 0; this.activeGlint = null; this.camera.setIdleTarget();
      const sRes = this.surrender.step({ attackerRig: this.attackerRig, attackerHomeX: this.attackerHomeX, clipRegistry: this.clipRegistry, pools: this.pools, rng: this.rng, outViolations: this.telemetryEnabled ? this.frameViolations : undefined }, simDt);
      if (sRes) { this.attackerPerspective = sRes.perspectiveState; this.attackerSwingAngleRad = sRes.weaponAngleRad; this.clipTrailActive = false; this.attackerFlipWeaponEdge = false; this.clipAllowFloorBurial = false; }
      if (this.defenderWeapon && !isDefenderRecovering(this.defenderCue, this.defenderSkid, this.defenderFlinch, this.defenderLaunch, this.defenderDodge, this.defenderCollapse)) {
        stepIdleWeaponRig(this.defenderRig, this.defenderWeapon, relSimMs, idleIdx, this.lastIdleFrameIdx, this.clipRegistry);
      }
      if (idleIdx !== this.lastIdleFrameIdx) this.lastIdleFrameIdx = idleIdx;
    } else if (this.heresyRuntime.isPreviewRunning()) {
      const wRes = this.heresyRuntime.applyPreviewStep(simDt, this.attackerRig, this.secondaryMotion);
      if (wRes) { if (wRes.snappedToDest) this.prevAttackerX = wRes.rootX; if (!wRes.active) this.applyWeaponIdleStances(60); }
    } else {
      this.swapVisualState = null; this.heresyRuntime.setAttackerAlpha(1);
      this.stepLiveAction(simDt, idleIdx);
      this.activeCatchDipPx = this.heresyRuntime.getActiveCatchDipPx();
    }

    stepDefenderLifecycle({
      liveAction: this.liveAction, clipRegistry: this.clipRegistry,
      cueTracker: this.defenderCue, skidTracker: this.defenderSkid,
      defenderRig: this.defenderRig, defenderHomeX: this.defenderHomeX, defenderWeapon: this.defenderWeapon,
      idleIdx, simDtMs: simDt, pools: this.pools, rng: this.rng,
      flinch: this.defenderFlinch, launch: this.defenderLaunch, dodge: this.defenderDodge,
      collapse: this.defenderCollapse, dodgeGhosts: this.defenderDodgeGhosts,
      onCameraShake: (amp, dur) => this.camera.triggerShake(amp, dur),
      onStartCollapse: (groundedFlat) => this.startDefenderCollapse(groundedFlat),
      attackerFacing: this.attackerRig.getFacing(),
    });

    this.attackerRig.step(simDt, relSimMs); this.defenderRig.step(simDt, relSimMs);
    stepRangedRunner({
      state: this.ranged, liveAction: this.liveAction, attackerWeapon: this.attackerWeapon,
      attackerRig: this.attackerRig, defenderRig: this.defenderRig, attackerHomeX: this.attackerHomeX,
      lanePreset: this.lanePreset, weaponAngleRad: this.attackerSwingAngleRad, simDtMs: simDt,
      simTimeMs: tick.simTimeMs, victoryFlourishElapsedMs: this.victoryFlourishElapsedMs,
      surrenderElapsedMs: this.surrender.isActive() ? this.surrender.getElapsedMs() : -1,
      suppressAmbientMotes: (this.equipSwap !== null && (this.swapVisualState?.weaponOpacity ?? 1) < 0.85) || this.surrender.isActive(), pools: this.pools, rng: this.rng,
    });
    if (!this.surrender.isActive()) {
      const activeClip = this.victoryFlourishElapsedMs >= 0 ? this.clipRegistry.getClip(this.attackerWeapon, 'victory_flourish') : this.liveAction?.resolvedClip ?? null;
      stepFloorBurialAndPinned(this.floorBurial, activeClip, this.victoryFlourishElapsedMs >= 0 ? this.victoryFlourishElapsedMs : (this.liveAction?.elapsedMs ?? 0), this.clipAllowFloorBurial, this.attackerRig, this.attackerHomeX, this.attackerWeapon, simDt, this.pools, this.rng);
    }
    const dtSec = simDt > 0 ? simDt / 1000 : 0;
    this.attackerVelocityX = dtSec > 0 ? (this.attackerRig.getRootX() - this.prevAttackerX) / dtSec : 0;
    this.defenderVelocityX = dtSec > 0 ? (this.defenderRig.getRootX() - this.prevDefenderX) / dtSec : 0;
    this.secondaryMotion.step({
      attackerRig: this.attackerRig, defenderRig: this.defenderRig, attackerWeapon: this.attackerWeapon, simDtMs: simDt,
      attackerVelocityX: this.attackerVelocityX, defenderVelocityX: this.defenderVelocityX, liveAction: this.liveAction,
      clipTrailActive: this.clipTrailActive, defenderCue: this.defenderCue, defenderLaunch: this.defenderLaunch,
      defenderCollapse: this.defenderCollapse, defenderDeathFlat: !this.lethalFreezePending && this.defenderCollapse.beat === 'flat',
      defenderHp: this.defenderHp, defenderMaxHp: this.defenderMaxHp, pools: this.pools,
    });
    const holsterMass = this.holsterWeapon ? WEAPON_PHYSICS_PROFILES[this.holsterWeapon].massKg : 1.8;
    this.attackerHolsterSwayPx = this.holsterWeapon ? computeHolsterStrapSwayPx(tick.simTimeMs, this.attackerVelocityX, holsterMass) : 0;
    if (this.telemetryEnabled) this.syncPhysicsTelemetry(simDt, performance.now() - physT0);
    this.prevAttackerX = this.attackerRig.getRootX(); this.prevAttackerY = -this.attackerRig.getAirborneLiftPx();
    this.prevDefenderX = this.defenderRig.getRootX(); this.prevDefenderY = -this.defenderRig.getAirborneLiftPx();
    stepBladeLockedSlashEntries(this.slashArcs, this.attackerRig, this.defenderRig, this.attackerAimRad, this.attackerPerspective, this.pools, this.rng, simDt, this.clipTrailActive);
    recordAttackerWeaponTip(this.tipTrail, this.attackerRig, this.attackerWeapon, this.attackerAimRad, this.attackerSwingAngleRad, this.attackerPerspective, this.clipTrailActive || this.slashArcs.length > 0);
  }

  getSnapshot(): BattleSceneSnapshot {
    const activeHeresy: HeresyVisualTier = this.liveAction?.request.heresyTier ?? this.heresyTier;
    return buildBattleSceneSnapshot({
      lanePreset: this.lanePreset, heresyTier: activeHeresy, simTimeMs: this.clock.getSimTimeMs(), activeScript: this.liveAction ? this.liveAction.script : null,
      activeVerdict: this.liveAction ? this.liveAction.request.verdict : null,
      actionRunning: this.liveAction !== null, equipSwapRunning: this.equipSwap !== null,
      victoryFlourishRunning: this.victoryFlourishElapsedMs >= 0, victoryFlourishElapsedMs: Math.max(0, this.victoryFlourishElapsedMs),
      victoryFlourishDurationMs: this.victoryFlourishDurationMs, surrender: this.surrender.getSnapshot(this.liveAction !== null, this.victoryFlourishElapsedMs >= 0),
      actionElapsedMs: this.liveAction ? this.liveAction.elapsedMs : 0, actionDurationMs: this.liveAction ? this.liveAction.totalDurationMs : 0,
      dashX: this.currentDashX, camera: this.camera.getSnapshot(), attackerRig: this.attackerRig, defenderRig: this.defenderRig,
      attackerHomeX: this.attackerHomeX, defenderHomeX: this.defenderHomeX, attackerVelocityX: this.attackerVelocityX, defenderVelocityX: this.defenderVelocityX,
      attackerWeapon: this.floorBurial.hideHeldWeapon || this.surrender.isHideHeldWeapon() || this.heresyRuntime.isAttackerWeaponHidden() ? null : this.attackerWeapon, defenderWeapon: this.defenderWeapon, holsterWeapon: this.holsterWeapon,
      attackerPerspective: this.attackerPerspective, attackerCustomOrigin: this.attackerCustomOrigin, attackerSwingAngleRad: this.attackerSwingAngleRad, attackerAimRad: this.attackerAimRad, attackerFlipWeaponEdge: this.attackerFlipWeaponEdge,
      attackerHitFlashHex: resolveHitFlashHex(this.attackerHitFlash), attackerRenderAlpha: this.heresyRuntime.getAttackerAlpha(), attackerSwapVisual: this.swapVisualState, attackerCatchDipPx: this.activeCatchDipPx > 0 ? this.activeCatchDipPx : undefined, attackerHolsterSwayPx: this.attackerHolsterSwayPx,
      defenderHitFlashHex: resolveHitFlashHex(this.defenderHitFlash), defenderFallen: this.defenderCollapse.active && this.defenderRig.getCollapseProgress() >= 0.45,
      defenderLaunched: this.defenderLaunch.active, defenderDroppedWeapon: this.defenderDroppedWeapon, defenderDodgeGhosts: this.defenderDodgeGhosts,
      activeDefenderCue: this.defenderCue.visual ?? this.heresyRuntime.getActiveDefenderCueVisual(), defenderSkidDistancePx: this.defenderSkid.peakDistancePx,
      defenderPancakePhase: this.defenderCue.pancake.phase, floorBurial: this.surrender.isActive() ? null : this.floorBurial.visual, pinnedWorldWeapon: this.surrender.getPinnedWeapon() ?? this.floorBurial.pinnedWeapon,
      slashArcs: this.slashArcs, activeGlint: this.activeGlint, equipGlint: this.equipGlint,
      ranged: buildRangedSceneSnapshot(this.ranged, this.attackerWeapon), secondaryMotion: this.secondaryMotion.getSnapshot(), eclipseWarp: this.heresyRuntime.getActiveWarpVisual(), greatswordCrescent: this.heresyRuntime.getActiveCrescentWave(), spearHeresy: this.heresyRuntime.getActiveSpearHeresyFx(), gauntletsHeresy: this.heresyRuntime.getActiveGauntletsHeresyFx(), wandHeresy: this.heresyRuntime.getActiveWandHeresyFx(this.ranged.muzzleX, this.ranged.muzzleY, this.defenderRig.getSockets().hurtbox.centerX, this.defenderRig.getSockets().hurtbox.centerY), tomeHeresy: this.heresyRuntime.getActiveTomeHeresyFx(this.ranged.tome.spring.x, this.ranged.tome.spring.y), bowHeresy: this.heresyRuntime.getActiveBowHeresyFx(this.attackerRig, this.defenderRig), daggersHeresy: this.heresyRuntime.getActiveDaggersHeresyFx(this.attackerRig, this.defenderRig), astralOrbHeresy: this.heresyRuntime.getActiveAstralOrbHeresyFx(), envLightSnuff: this.heresyRuntime.getEnvLightSnuff(), envLightReignite: this.heresyRuntime.getEnvLightReignite(), heresyBursts: snapshotHeresyImpactBursts(this.heresyBursts),
      defenderHp: this.defenderHp, defenderMaxHp: this.defenderMaxHp, defenderDodge: this.defenderDodge,
      deathBeat: this.lethalFreezePending ? 'freeze' : this.defenderCollapse.beat,
      defenderFlinchActive: this.defenderFlinch.remainingMs > 0, defenderFlinchCount: this.defenderFlinch.triggerCount, triggeredGates: this.triggeredGates,
    });
  }

  private recomputeStandoffDashX(): number {
    if (isRangedWeaponId(this.attackerWeapon)) { this.currentDashX = this.attackerHomeX; return this.currentDashX; }
    const defSpec = ARCHETYPE_SPECS[this.defenderRig.getArchetypeId()];
    this.currentDashX = computeMeleeDashX({
      attackerHomeX: this.attackerHomeX, attackerFacing: 1, weaponReachPx: getWeaponById(this.attackerWeapon).reachPx,
      targetHurtboxX: this.defenderRig.getSockets().hurtbox.centerX, targetFootX: this.defenderHomeX, targetBodyHalfW: defSpec.hurtboxHalfWidthPx,
    });
    return this.currentDashX;
  }

  private applyWeaponIdleStances(blendMs: number): void {
    const simMs = Math.max(0, this.clock.getSimTimeMs() - this.idlePhaseOffsetMs);
    const idleIdx = get12FpsFrameIndex(simMs);
    const atkRes = applyWeaponIdlePlayback(this.attackerRig, this.attackerWeapon, simMs, idleIdx, blendMs, this.clipRegistry);
    this.attackerPerspective = atkRes.perspectiveState; this.attackerSwingAngleRad = atkRes.weaponAngleRad; this.clipTrailActive = atkRes.trailActive; this.attackerFlipWeaponEdge = false;
    if (isDefenderRecovering(this.defenderCue, this.defenderSkid, this.defenderFlinch, this.defenderLaunch, this.defenderDodge, this.defenderCollapse)) return;
    if (this.defenderWeapon) applyWeaponIdlePlayback(this.defenderRig, this.defenderWeapon, simMs, idleIdx, blendMs, this.clipRegistry);
    else { this.defenderRig.setIKOverride(null); this.defenderRig.setPose('idle', { blendMs }); }
  }

  private stepVictoryFlourish(simDt: number, idleIdx: number): void {
    const out = stepVictoryFlourishOverlay(this.attackerRig, this.attackerWeapon, this.victoryFlourishElapsedMs, this.victoryFlourishDurationMs, this.attackerAimRad, this.attackerSwingAngleRad, simDt, idleIdx, this.clipRegistry);
    this.victoryFlourishElapsedMs = out.elapsedMs; this.activeGlint = out.activeGlint;
    if (out.perspectiveState !== undefined) this.attackerPerspective = out.perspectiveState;
    if (out.weaponAngleRad !== undefined) this.attackerSwingAngleRad = out.weaponAngleRad;
    if (out.trailActive !== undefined) this.clipTrailActive = out.trailActive;
    if (out.allowFloorBurial !== undefined) this.clipAllowFloorBurial = out.allowFloorBurial;
    if (out.done) {
      this.victoryFlourishElapsedMs = -1; this.activeGlint = null; this.clipTrailActive = false; this.clipAllowFloorBurial = false; this.attackerSwingAngleRad = 0; clearFloorBurialRuntime(this.floorBurial);
      this.applyWeaponIdleStances(75); this.lastIdleFrameIdx = idleIdx;
    }
  }

  private stepLiveAction(simDt: number, idleIdx: number): void {
    const act = this.liveAction;
    if (!act) {
      if (this.surrender.isPending() && isRangedActionSettled(this.ranged) && this.surrender.consumeQueuedOnActionSettled(this.buildSurrenderContext(idleIdx))) return;
      this.camera.setIdleTarget();
      const simMs = Math.max(0, this.clock.getSimTimeMs() - this.idlePhaseOffsetMs);
      const atkIdle = stepIdleWeaponRig(this.attackerRig, this.attackerWeapon, simMs, idleIdx, this.lastIdleFrameIdx, this.clipRegistry);
      if (atkIdle) { this.attackerPerspective = atkIdle.perspectiveState; this.attackerSwingAngleRad = atkIdle.weaponAngleRad; this.clipTrailActive = atkIdle.trailActive; }
      if (this.defenderWeapon && !isDefenderRecovering(this.defenderCue, this.defenderSkid, this.defenderFlinch, this.defenderLaunch, this.defenderDodge, this.defenderCollapse)) {
        stepIdleWeaponRig(this.defenderRig, this.defenderWeapon, simMs, idleIdx, this.lastIdleFrameIdx, this.clipRegistry);
      }
      if (idleIdx !== this.lastIdleFrameIdx) this.lastIdleFrameIdx = idleIdx;
      return;
    }

    act.elapsedMs += simDt;
    const { script, request } = act;
    const isPortrait = this.lanePreset === 'portrait';
    const isBacklash = request.verdict === 'Backlash';
    const windupEnd = script.windupMs;
    const dashEnd = windupEnd + script.dashMs;
    const activeEnd = dashEnd + script.activeMs;
    const warpRes = this.heresyRuntime.applyLiveActionWarp({ act, attackerHomeX: this.attackerHomeX, defenderHomeX: this.defenderHomeX, simDtMs: simDt, idleIdx, pools: this.pools, rng: this.rng, attackerRig: this.attackerRig, defenderRig: this.defenderRig, defenderSkid: this.defenderSkid, defenderWeapon: this.defenderWeapon, secondaryMotion: this.secondaryMotion, lanePreset: this.lanePreset, defaultHeresyTier: this.heresyTier, attackerSwingAngleRad: this.attackerSwingAngleRad, onCameraShake: (a, d) => this.camera.triggerShake(a, d), onStartCollapse: (g, o) => this.startDefenderCollapse(g, o) });
    if (warpRes.snappedToDest && warpRes.overrideX !== null) this.prevAttackerX = warpRes.overrideX;
    this.attackerAimRad = computeAttackerAimRad(request.weaponId, this.attackerRig, this.defenderRig);
    this.activeGlint = null;
    const maxDashSpan = script.dashMs > 0 ? Math.abs(act.dashX - this.attackerHomeX) : 0;
    const hasClip = act.clipSlot !== null && this.clipRegistry.hasClip(request.weaponId, act.clipSlot);

    if (act.elapsedMs < windupEnd) {
      const u = windupEnd > 0 ? act.elapsedMs / windupEnd : 1;
      this.camera.setLeadFromDash(0, maxDashSpan, isPortrait, isBacklash);
      this.dispatchPhase(act, 'windup', 0, idleIdx, 60, u);
      return;
    }

    if (act.elapsedMs < dashEnd && script.dashMs > 0 && !isBacklash) {
      const dashElapsedMs = act.elapsedMs - windupEnd;
      const u = dashElapsedMs / script.dashMs;
      const nextX = this.attackerHomeX + (act.dashX - this.attackerHomeX) * (1 - (1 - u) * (1 - u));
      this.attackerRig.setRootX(nextX);
      this.camera.setLeadFromDash(nextX - this.attackerHomeX, maxDashSpan, isPortrait, false);
      act.dashDustFired = maybeSpawnMeleeSprintDust(this.pools, this.rng, this.prevAttackerX, nextX, dashElapsedMs, act.dashDustFired, FLOOR_Y);
      this.dispatchPhase(act, 'dash', 0, idleIdx, 45, u);
      return;
    }

    if (act.elapsedMs < activeEnd) {
      if (warpRes.overrideX === null) this.attackerRig.setRootX(isBacklash ? this.attackerHomeX : act.dashX);
      this.camera.setLeadFromDash(isBacklash ? 0 : this.attackerRig.getRootX() - this.attackerHomeX, maxDashSpan, isPortrait, isBacklash);
      if (hasClip) this.dispatchPhase(act, 'strike', 0, idleIdx, 0);
      this.stepActiveHits(act, act.elapsedMs - dashEnd, simDt, idleIdx, hasClip);
      return;
    }

    if (act.elapsedMs < act.totalDurationMs) {
      if (!act.returningHome) { act.returningHome = true; snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng); }
      const rec = stepRecoveryOrWarpReturn({
        act, activeEnd, hasClip, hasReturnWarp: this.heresyRuntime.hasReturnWarp(act.resolvedClip), hasGroundedRetreat: this.heresyRuntime.hasGroundedRetreat(act.resolvedClip), warpReturnedHome: warpRes.returnedHome, recoveryStartX: warpRes.recoveryStartX,
        attackerRig: this.attackerRig, attackerHomeX: this.attackerHomeX, idleIdx, aimElevationRad: this.attackerAimRad,
        onDispatchClipRecovery: (p) => this.dispatchPhase(act, p, 0, idleIdx, 0),
        onDispatchLegacyPhase: (p, hi, ii, b) => this.dispatchPhase(act, p, hi, ii, b),
        onGroundDust: (x, c, hex) => spawnGroundDustFx(this.pools, this.rng, x, FLOOR_Y, c, hex),
      });
      if (rec.resetLegacySwing) { this.attackerPerspective = request.weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile'; this.attackerSwingAngleRad *= 0.85; }
      if (rec.setCameraIdle) this.camera.setIdleTarget();
      else this.camera.setLeadFromDash(isBacklash ? 0 : this.attackerRig.getRootX() - this.attackerHomeX, maxDashSpan, isPortrait, isBacklash);
      return;
    }

    snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
    this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0); this.attackerRig.setLegOverride(null); this.attackerRig.setFacing(1);
    this.heresyRuntime.reset();
    this.camera.setLeadFromDash(0, maxDashSpan, isPortrait, isBacklash);
    this.attackerAimRad = 0; this.clipTrailActive = false; this.attackerFlipWeaponEdge = false; this.clipAllowFloorBurial = false; clearFloorBurialRuntime(this.floorBurial); act.heroReturnedHome = true; act.returningHome = true;
    this.liveAction = null;
    if (isRangedActionSettled(this.ranged) && this.surrender.consumeQueuedOnActionSettled(this.buildSurrenderContext(idleIdx))) return;
    this.applyWeaponIdleStances(70);
  }

  private buildSurrenderContext(idleIdx: number, phase?: BattlePhase): SurrenderRequestContext {
    return {
      weaponId: this.attackerWeapon, attackerRig: this.attackerRig, attackerHomeX: this.attackerHomeX,
      currentWeaponAngleRad: this.attackerSwingAngleRad, actionRunning: this.liveAction !== null || !isRangedActionSettled(this.ranged),
      victoryFlourishRunning: this.victoryFlourishElapsedMs >= 0, heroHp: this.heroHp, phase,
      pools: this.pools, rng: this.rng, defenderRig: this.defenderRig, defenderHomeX: this.defenderHomeX,
      defenderWeapon: this.defenderWeapon, defenderCollapse: this.defenderCollapse, defenderFlinch: this.defenderFlinch,
      defenderDodge: this.defenderDodge, defenderCue: this.defenderCue, defenderSkid: this.defenderSkid,
      lethalFreezePending: this.lethalFreezePending, defenderHp: this.defenderHp, idleIdx,
      simTimeMs: Math.max(0, this.clock.getSimTimeMs() - this.idlePhaseOffsetMs), clipRegistry: this.clipRegistry,
    };
  }

  private dispatchPhase(act: LiveActionState, phase: MeleePosePhase, hitIndex: number, idleIdx: number, blendMs: number, phaseProgress = 1): void {
    const out = dispatchAttackerPhasePlayback({
      rig: this.attackerRig, weaponId: act.request.weaponId, verdict: act.request.verdict,
      clipSlot: act.clipSlot, clipOverride: act.resolvedClip, elapsedMs: act.elapsedMs, phase, hitIndex, idleIdx,
      aimRad: this.attackerAimRad, blendMs, phaseProgress, lastPoseKey: act.lastPoseKey, registry: this.clipRegistry,
      whipLagScale: this.tuningScales.whipLagScale, overshootScale: this.tuningScales.overshootScale,
      outViolations: this.telemetryEnabled ? this.frameViolations : undefined,
    });
    act.lastPoseKey = out.nextPoseKey; this.attackerPerspective = out.perspectiveState; this.attackerSwingAngleRad = out.weaponAngleRad;
    this.clipTrailActive = out.trailActive; this.attackerFlipWeaponEdge = out.flipWeaponEdge === true; this.clipAllowFloorBurial = out.sample?.allowFloorBurial === true;
    this.activeWhipLagMs = out.activeWhipLagMs ?? 0; this.activeOvershootRad = out.activeOvershootRad ?? 0;
  }

  private syncPhysicsTelemetry(simDtMs: number, physicsMs: number): void {
    syncChoreoPhysicsTelemetry({
      telemetry: this.telemetry, simDtMs, physicsMs, attackerRig: this.attackerRig, defenderRig: this.defenderRig,
      attackerWeapon: this.attackerWeapon, defenderWeapon: this.defenderWeapon,
      prevAttackerX: this.prevAttackerX, prevAttackerY: this.prevAttackerY, prevDefenderX: this.prevDefenderX, prevDefenderY: this.prevDefenderY,
      activeWhipLagMs: this.activeWhipLagMs, activeOvershootRad: this.activeOvershootRad, activeCatchDipPx: this.activeCatchDipPx,
      attackerHolsterSwayPx: this.attackerHolsterSwayPx, frameViolations: this.frameViolations, injectedViolations: this.injectedViolations,
    });
  }

  private stepActiveHits(act: LiveActionState, activeElapsed: number, simDt: number, idleIdx: number, hasClip: boolean): void {
    const { script, request } = act;
    const isRanged = isRangedWeaponId(request.weaponId);
    if (request.verdict === 'Whiff') {
      if (!hasClip) this.dispatchPhase(act, 'whiff', 0, idleIdx, 45);
      if (!isRanged && !act.whiffVisualFired && activeElapsed >= script.activeMs * 0.32) {
        act.whiffVisualFired = true; spawnWhiffFeedback(this.slashArcs, this.pools, this.attackerRig, request.weaponId);
      }
      return;
    }
    if (!hasClip && !isRanged) {
      const recoilIdx = findSpearRecoilHitIndex(request.weaponId, request.verdict, script, act.firedHitIndices, activeElapsed);
      if (recoilIdx >= 0) {
        snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
        this.dispatchPhase(act, 'recoil_cock', recoilIdx, idleIdx, 35);
      }
    }
    this.activeGlint = stepActionGlintAndAirPull({
      act, activeElapsed, simDt, isRanged, hasClip, attackerRig: this.attackerRig,
      swingAngleRad: this.attackerSwingAngleRad, aimRad: this.attackerAimRad,
      heresyTier: act.request.heresyTier ?? this.heresyTier, slashArcs: this.slashArcs,
      pools: this.pools, rng: this.rng, onLegacyGlintPose: (lastIdx) => this.dispatchPhase(act, 'glint', lastIdx, idleIdx, 50),
    });
    if (!isRanged) {
      stepClipSlashCues(act.resolvedClip?.slashCues, act.firedSlashCueIndices, act.elapsedMs, request.weaponId, request.verdict, this.attackerRig, this.attackerAimRad, act.request.heresyTier ?? this.heresyTier, this.slashArcs, this.pools, this.rng);
    }
    for (let i = 0; i < script.hits.length; i += 1) {
      const hit = script.hits[i];
      if (!hit || act.firedHitIndices.has(i) || activeElapsed < hit.t) continue;
      act.firedHitIndices.add(i);
      this.fireImpactGate(act, i, hit, idleIdx, hasClip);
    }
    const lastFired = act.firedHitIndices.size - 1;
    const lastHit = lastFired >= 0 ? script.hits[lastFired] : undefined;
    if (!hasClip && lastHit && activeElapsed > lastHit.t + 110 && this.slashArcs.length === 0 && !this.activeGlint) {
      if (request.weaponId === 'sword' || request.weaponId === 'greatsword') this.dispatchPhase(act, 'follow_through', lastFired, idleIdx, 50);
    }
  }

  private fireImpactGate(act: LiveActionState, hitIndex: number, hit: ActionHit, idleIdx: number, hasClip: boolean): void {
    const { request, script } = act;
    const isFinalHit = hitIndex === script.hits.length - 1;
    const damage = act.hitDamages[hitIndex] ?? 1;
    const isRanged = isRangedWeaponId(request.weaponId);

    if (request.verdict === 'Backlash') {
      this.camera.lockBacklash(); this.attackerRig.setRootX(this.attackerHomeX);
      this.heroHp = Math.max(0, this.heroHp - damage);
      if (this.heroHp <= 0) this.surrender.onLethalOutcome();
      this.dispatchPhase(act, 'backlash', hitIndex, idleIdx, 40);
      triggerHitFlash(this.attackerHitFlash, 'TRUE', hit.freezeMs > 0, false);
      this.clock.triggerHitstop(hit.freezeMs); this.camera.triggerShake(hit.shakePx, 150);
      if (isRanged && act.clipSlot !== 'heresy_crit') {
        const m = resolveLiveRangedMuzzle(this.attackerRig, request.weaponId, this.attackerSwingAngleRad);
        spawnRangedBacklashFx(request.weaponId, this.ranged, this.pools, this.rng, m.x, m.y, this.attackerRig, damage);
      } else { spawnBacklashFeedback(this.pools, this.rng, this.attackerRig, damage, request.weaponId); }
      this.secondaryMotion.onImpactGate({ verdict: request.verdict, weaponId: request.weaponId, isFinalHit, hitDodged: false, attackerRig: this.attackerRig, defenderRig: this.defenderRig });
      this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs: hit.freezeMs, shakePx: hit.shakePx, impactFlash: false, damage, dodged: false, lethal: false });
      return;
    }

    const hTier: HeresyVisualTier = request.heresyTier ?? this.heresyTier;
    const strikeDir = this.attackerRig.getFacing();
    if (!hasClip) this.dispatchPhase(act, request.verdict === 'Graze' ? 'graze' : 'strike', hitIndex, idleIdx, request.verdict === 'Graze' ? 0 : 16);
    if (!isRanged) {
      const styleOverride = act.resolvedClip?.hitSlashStyles?.[hitIndex];
      if (styleOverride !== null && !hasPreLaunchedSlashCue(act.resolvedClip?.slashCues, hitIndex, styleOverride)) {
        snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
        this.slashArcs.push(buildBladeLockedSlashEntry(request.weaponId, request.verdict, hitIndex, isFinalHit, this.attackerRig, this.defenderRig, this.attackerAimRad, this.attackerPerspective, hTier, styleOverride));
      }
    }

    const hitDodged = isHitDodgedForAction(request, hitIndex);
    if (hitDodged) {
      if (request.weaponId === 'greatsword' && request.verdict === 'Crit' && isFinalHit) {
        beginFloorBurialRuntime(this.floorBurial, 'greatsword', this.defenderHomeX - 10, FLOOR_Y, 560, this.pools, this.rng);
      }
      triggerProgressiveDodgeHit(this.defenderDodge, this.defenderRig, this.defenderHomeX, this.lanePreset, this.defenderWeapon, this.defenderDodgeGhosts, hitIndex, idleIdx);
      if (hitIndex === 0) spawnDodgeFloater(this.pools, this.defenderHomeX, this.defenderRig.getSockets().head.y);
      this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs: 0, shakePx: 0, impactFlash: false, damage: 0, dodged: true, lethal: false });
      return;
    }

    const nextHp = Math.max(0, this.defenderHp - damage);
    const willBeDead = request.forceLethal === true || nextHp === 0;
    const triggerLethalNow = isFinalHit && willBeDead;
    this.defenderHp = nextHp;
    if (triggerLethalNow || nextHp === 0) this.surrender.onLethalOutcome();

    const freezeMs = request.verdict === 'Graze' ? 0 : triggerLethalNow ? LETHAL_HITSTOP_MS : hit.freezeMs;
    const shakePx = Math.min(MAX_SHAKE_PX, triggerLethalNow ? Math.max(6, hit.shakePx) : hit.shakePx);
    const isHeavyImpact = (request.verdict === 'Crit' && isFinalHit && hit.impactFlash) || triggerLethalNow;
    const isRapidSetupHit = script.hits.length > 1 && !isFinalHit;

    if (freezeMs > 0) this.clock.triggerHitstop(freezeMs);
    if (shakePx > 0) this.camera.triggerShake(shakePx, triggerLethalNow ? 260 : isHeavyImpact ? 200 : 125);
    if (!((request.weaponId === 'bow' || request.weaponId === 'throwing_daggers') && request.verdict === 'Graze')) triggerHitFlash(this.defenderHitFlash, act.damageType, freezeMs > 0, isRapidSetupHit);
    emitHitFeedbackFx(this.pools, this.rng, request.weaponId, request.verdict, act.damageType, hitIndex, script.hits.length, damage, isFinalHit, triggerLethalNow, this.defenderRig, this.defenderHomeX, hit.dmgWeight, hTier, strikeDir);
    if (isHeresyActive(hTier)) spawnHeresyImpactBurst(this.heresyBursts, { x: this.defenderRig.getSockets().hurtbox.centerX - 3 * strikeDir, y: this.defenderRig.getSockets().hurtbox.centerY, tier: hTier, seed: 0x1a9c + hitIndex * 37, isCritFinisher: request.verdict === 'Crit' && isFinalHit });
    this.secondaryMotion.onImpactGate({ verdict: request.verdict, weaponId: request.weaponId, isFinalHit, hitDodged, attackerRig: this.attackerRig, defenderRig: this.defenderRig });

    if (isRanged && act.clipSlot !== 'heresy_crit') {
      onRangedImpactGate({
        state: this.ranged, weaponId: request.weaponId, verdict: request.verdict, hitIndex, isFinalHit,
        triggerLethalNow, hitDodged, defenderRig: this.defenderRig, defenderHomeX: this.defenderHomeX,
        lanePreset: this.lanePreset, defenderWeapon: this.defenderWeapon, skidTracker: this.defenderSkid, pools: this.pools, rng: this.rng,
      });
    }
    const handledClipShove = this.heresyRuntime.onHitGate({ clip: act.resolvedClip, hitIndex, triggerLethalNow, attackerHomeX: this.attackerHomeX, dashX: act.dashX, defenderHomeX: this.defenderHomeX, lanePreset: this.lanePreset, attackerRig: this.attackerRig, defenderRig: this.defenderRig, defenderWeapon: this.defenderWeapon, defenderCue: this.defenderCue, defenderFlinch: this.defenderFlinch, defenderSkid: this.defenderSkid, idleIdx, pools: this.pools, rng: this.rng, heresyTier: hTier });
    if (applyDefenderHitReaction(this.defenderRig, this.defenderHomeX, this.defenderWeapon, request.weaponId, request.verdict, hitIndex, script.hits.length, isFinalHit, willBeDead, triggerLethalNow, hitDodged, idleIdx, this.defenderFlinch, this.defenderLaunch, strikeDir)) {
      this.lethalFreezePending = true; this.lethalCollapseDir = strikeDir;
    } else if (!handledClipShove) {
      triggerDefenderFinisherPostEffect(this.defenderCue, this.defenderSkid, this.defenderRig, this.defenderHomeX, this.lanePreset, this.defenderWeapon, request.weaponId, request.verdict, isFinalHit, triggerLethalNow, idleIdx);
    }
    this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs, shakePx, impactFlash: false, damage, dodged: false, lethal: triggerLethalNow });
  }

  private startDefenderCollapse(groundedFlat = false, orientation: CollapseOrientation = 'prone'): void {
    const prevActive = this.defenderCollapse.active;
    this.defenderDroppedWeapon = beginTragicCollapse(this.defenderCollapse, this.defenderRig, this.defenderWeapon, this.defenderDroppedWeapon, groundedFlat, this.lethalCollapseDir, orientation);
    if (!prevActive && !groundedFlat) spawnGroundDustFx(this.pools, this.rng, this.defenderRig.getRootX(), FLOOR_Y, 8, '#9b93a8');
  }
}
