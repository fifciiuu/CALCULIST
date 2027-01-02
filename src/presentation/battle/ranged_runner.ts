import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type GroundedStrideLegSample, solveGroundedStrideLegOverride } from '../physics/footwork_solver.ts';
import { computeTotalMassKg } from '../physics/kinematics_solver.ts';
import type { ForceTier, SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type ArcaneShatterProjectileKind, type CastRecoilParams, type CastRecoilSample,
  DESKTOP_RUNWAY_BOUNDS, type DomeProjectileKind, type DomeRicochetParams, type DomeRicochetSample,
  PORTRAIT_RUNWAY_BOUNDS, type RangedWeaponId, sampleArcaneDomeShatterShard,
  sampleCastRecoil, solveBowTensionState, solveCastRecoilParams, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import { resetPropSpring } from '../physics/secondary_springs.ts';
import { BOW_BRACE_OFFSET_PX, BOW_HALF_SPAN_PX, BOW_LIMB_FLEX_K_PX } from '../render/bow_fx.ts';
import { DAGGERS_IDLE_MAIN_ANGLE_RAD, DAGGERS_IDLE_OFF_ANGLE_RAD } from '../render/clips/daggers_clips.ts';
import {
  ASTRAL_ORB_SURRENDER_CRADLE_END_MS, DAGGERS_SURRENDER_FLIP_END_MS, DAGGERS_SURRENDER_FLIP_START_MS,
  DAGGERS_SURRENDER_PROP_ANGLE_RAD, TOME_SURRENDER_CLOSE_MS,
} from '../render/clips/ranged_surrender_clips.ts';
import type { RenderPools } from '../render/pools.ts';
import {
  type RangedSceneSnapshot, type RangedShatterShardVisual,
  getAstralOrbSurrenderDimT, getAstralOrbSurrenderGlowIntensity, getBowSurrenderAimRad,
  getRangedMuzzleWorld, getTomeSurrenderFlatLayT, isRangedWeaponId,
} from '../render/ranged_renderer.ts';
import { TOME_FORWARD_OFFSET_OPEN_PX } from '../render/tome_book_fx.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import {
  ASTRAL_ORB_TORSO_CLEARANCE_PX,
  type AstralOrbRunnerState, buildAstralOrbSceneSnapshot, clearAstralOrbRunnerState, createAstralOrbRunnerState,
  onAstralOrbImpactGate, spawnAstralOrbBacklashFx, stepAstralOrbRunner,
} from './astral_orb_runner.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import {
  type BowRunnerState, buildBowSceneSnapshot, clearBowRunnerState, createBowRunnerState,
  onBowImpactGate, spawnBowBacklashForearmSnapFx, stepBowRunner, triggerBowDomeRicochet,
} from './bow_runner.ts';
import type { LiveActionState } from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import {
  type DaggersRunnerState, buildDaggersSceneSnapshot, clearDaggersRunnerState, createDaggersRunnerState,
  onDaggersImpactGate, spawnDaggersBacklashHandJoltFx, stepDaggersRunner, triggerDaggersDomeRicochet,
} from './daggers_runner.ts';
import type { DefenderSkidTracker } from './defender_cue_runner.ts';
import {
  type TomeRunnerState, buildTomeSceneSnapshot, clearTomeRunnerState, createTomeRunnerState,
  onTomeImpactGate, spawnTomeBacklashPageFlareFx, stepTomeRunner,
} from './tome_runner.ts';
import {
  RANGED_GRAZE_DISTANCE_T, RANGED_WHIFF_DISTANCE_T, WAND_CRIT_BEAM_DURATION_MS,
  WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S, WAND_CRIT_BEAM_RELEASE_ACTIVE_MS, WAND_CRIT_DESKTOP_BEAM_IMPULSE,
  WAND_CRIT_PORTRAIT_BEAM_IMPULSE, WAND_CRIT_VORTEX_ACTIVE_END_MS, WAND_CRIT_VORTEX_ACTIVE_START_MS,
  WAND_NORMAL_FLIGHT_MS, WAND_NORMAL_RECOIL_IMPULSE_PX_S, type WandRunnerState,
  buildWandVisualParts, clearWandRunnerState, createWandRunnerState, onWandImpactGate,
  spawnWandBacklashMuzzleFx, stepWandRunner,
} from './wand_runner.ts';

export {
  RANGED_GRAZE_DISTANCE_T, RANGED_WHIFF_DISTANCE_T, WAND_CRIT_BEAM_DURATION_MS,
  WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S, WAND_CRIT_BEAM_RELEASE_ACTIVE_MS, WAND_CRIT_DESKTOP_BEAM_IMPULSE,
  WAND_CRIT_PORTRAIT_BEAM_IMPULSE, WAND_CRIT_VORTEX_ACTIVE_END_MS, WAND_CRIT_VORTEX_ACTIVE_START_MS,
  WAND_NORMAL_FLIGHT_MS, WAND_NORMAL_RECOIL_IMPULSE_PX_S, spawnWandBacklashMuzzleFx,
};

interface ActiveArcaneShatter {
  readonly params: DomeRicochetParams; readonly shardCount: 3 | 4; readonly isCritOverdrive: boolean;
  readonly isTomeRune: boolean; readonly isAstralOrb: boolean; elapsedMs: number; readonly scratch: DomeRicochetSample;
}
interface ActiveCastRecoil {
  active: boolean; elapsedMs: number; returning: boolean; returnElapsedMs: number; returnDurationMs: number;
  fromOffsetX: number; currentOffsetX: number; peakDistancePx: number; lastStepIndex: number; plantDustFired: boolean;
  params: CastRecoilParams | null; readonly scratch: CastRecoilSample;
  readonly strideScratch: GroundedStrideLegSample;
  readonly legScratch: { frontBootLiftPx: number; rearBootLiftPx: number; frontBootOffsetDeltaX: number; rearBootOffsetDeltaX: number };
}
export interface RangedRunnerState {
  weaponId: RangedWeaponId | null; lastAttackerWeapon: WeaponId | null;
  aimAngleRad: number; muzzleX: number; muzzleY: number;
  readonly shatters: ActiveArcaneShatter[]; readonly recoil: ActiveCastRecoil;
  readonly wand: WandRunnerState; readonly tome: TomeRunnerState;
  readonly bow: BowRunnerState; readonly daggers: DaggersRunnerState;
  readonly astralOrb: AstralOrbRunnerState;
}
export interface RangedStepContext {
  readonly state: RangedRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerWeapon: WeaponId; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly attackerHomeX: number; readonly lanePreset: LanePreset; readonly weaponAngleRad: number;
  readonly simDtMs: number; readonly simTimeMs?: number | undefined;
  readonly victoryFlourishElapsedMs?: number | undefined;
  readonly surrenderElapsedMs?: number | undefined;
  readonly suppressAmbientMotes?: boolean | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
}

export function createRangedRunnerState(): RangedRunnerState {
  return {
    weaponId: null, lastAttackerWeapon: null, aimAngleRad: 0, muzzleX: 0, muzzleY: 0, shatters: [],
    recoil: {
      active: false, elapsedMs: 0, returning: false, returnElapsedMs: 0, returnDurationMs: 240,
      fromOffsetX: 0, currentOffsetX: 0, peakDistancePx: 0, lastStepIndex: -1, plantDustFired: false, params: null,
      scratch: { offsetX: 0, worldX: 0, vx: 0, bootDigInActive: false, settled: true, totalDurationMs: 0 },
      strideScratch: { rearBootLiftPx: 0, frontBootLiftPx: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0, stepIndex: -1 },
      legScratch: { frontBootLiftPx: 0, rearBootLiftPx: 0, frontBootOffsetDeltaX: 0, rearBootOffsetDeltaX: 0 },
    },
    wand: createWandRunnerState(), tome: createTomeRunnerState(),
    bow: createBowRunnerState(), daggers: createDaggersRunnerState(),
    astralOrb: createAstralOrbRunnerState(),
  };
}

export function clearRangedRunnerState(state: RangedRunnerState): void {
  state.aimAngleRad = 0; state.shatters.length = 0;
  state.recoil.active = false; state.recoil.elapsedMs = 0; state.recoil.returning = false;
  state.recoil.returnElapsedMs = 0; state.recoil.returnDurationMs = 240; state.recoil.fromOffsetX = 0;
  state.recoil.currentOffsetX = 0; state.recoil.peakDistancePx = 0; state.recoil.lastStepIndex = -1; state.recoil.plantDustFired = false; state.recoil.params = null;
  clearWandRunnerState(state.wand); clearTomeRunnerState(state.tome);
  clearBowRunnerState(state.bow); clearDaggersRunnerState(state.daggers);
  clearAstralOrbRunnerState(state.astralOrb);
}

// Extinguishes weapon-owned ambient motes, dust rings, and active hover state immediately on swap
export function syncRangedWeaponOwnership(state: RangedRunnerState, activeWeapon: WeaponId): void {
  const prev = state.lastAttackerWeapon;
  if (prev !== null && prev !== activeWeapon) {
    if (prev === 'astral_orb') clearAstralOrbRunnerState(state.astralOrb);
    else if (prev === 'tome') clearTomeRunnerState(state.tome);
    else if (prev === 'wand') clearWandRunnerState(state.wand);
    else if (prev === 'bow') clearBowRunnerState(state.bow);
    else if (prev === 'throwing_daggers') clearDaggersRunnerState(state.daggers);
    if (isRangedWeaponId(prev)) state.shatters.length = 0;
  }
  state.lastAttackerWeapon = activeWeapon;
  state.weaponId = isRangedWeaponId(activeWeapon) ? activeWeapon : null;
}

export function isRangedActionSettled(state: RangedRunnerState): boolean {
  return (
    !state.recoil.active &&
    state.wand.projectiles.length === 0 &&
    state.wand.beam === null &&
    state.wand.vortex === null &&
    state.wand.backlashSwell === null &&
    state.wand.backlashDetonate === null &&
    state.tome.seals.length === 0 &&
    state.tome.mandala === null &&
    state.tome.backlashOverload === null &&
    state.tome.backlashDetonate === null &&
    !state.tome.jolt.active &&
    state.bow.arrows.length === 0 &&
    state.bow.pinnedArrow === null &&
    state.daggers.projectiles.length === 0 &&
    !state.daggers.tuckActive &&
    state.astralOrb.spheres.length === 0 &&
    state.astralOrb.cometShards.length === 0 &&
    state.astralOrb.collapsingStar === null &&
    state.astralOrb.reform === null &&
    state.astralOrb.backlashPinch === null &&
    state.astralOrb.backlashImplode === null
  );
}

// Aims directly along muzzle -> target hurtbox center (upward for bosses, downward symmetrically for boss->hero)
export function computeRangedAimAngle(
  muzzleX: number, muzzleY: number, targetX: number, targetY: number, facing: FacingDirection,
): number {
  const dx = Math.max(8, (targetX - muzzleX) * facing);
  const raw = Math.atan2(targetY - muzzleY, dx);
  return raw < -0.68 ? -0.68 : raw > 0.58 ? 0.58 : raw;
}

export function resolveLiveRangedMuzzle(
  attackerRig: SkeletonRig, weaponId: WeaponId, weaponAngleRad: number,
): { readonly x: number; readonly y: number } {
  const hand = attackerRig.getSockets().hand_main;
  return getRangedMuzzleWorld(weaponId, hand.x, hand.y, weaponAngleRad, attackerRig.getFacing());
}

export function triggerRangedCastRecoil(
  state: RangedRunnerState, weaponId: RangedWeaponId, tier: ForceTier,
  attackerRig: SkeletonRig, attackerHomeX: number, lanePreset: LanePreset,
  surfaceId: SurfaceMaterialId = 'ashlar_stone', shotImpulseOverridePxS?: number,
): CastRecoilParams {
  const arch = attackerRig.getArchetypeId();
  const bounds = lanePreset === 'portrait' ? PORTRAIT_RUNWAY_BOUNDS : DESKTOP_RUNWAY_BOUNDS;
  const params = solveCastRecoilParams({
    weaponId, tier, archetype: arch, totalMassKg: computeTotalMassKg(arch, 'medium', weaponId),
    surfaceId, casterX: attackerHomeX, fireDirection: attackerRig.getFacing(),
    minBoundX: bounds.minX, maxBoundX: bounds.maxX,
    bodyHalfWidthPx: ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx, shotImpulseOverridePxS,
  });
  state.recoil.active = true; state.recoil.elapsedMs = 0; state.recoil.returning = false;
  state.recoil.returnElapsedMs = 0; state.recoil.fromOffsetX = 0; state.recoil.currentOffsetX = 0;
  state.recoil.peakDistancePx = Math.max(state.recoil.peakDistancePx, params.skid.totalDistancePx);
  state.recoil.params = params;
  return params;
}

export function triggerArcaneDomeShatter(
  state: RangedRunnerState,
  input: {
    readonly projectileKind?: DomeProjectileKind | undefined;
    readonly impactX: number; readonly impactY: number; readonly incomingVx: number; readonly incomingVy: number;
    readonly normalX: number; readonly normalY: number; readonly shardCount?: 3 | 4 | undefined;
    readonly surfaceId?: SurfaceMaterialId | undefined; readonly impactSeed?: number | undefined;
    readonly isCritOverdrive?: boolean | undefined; readonly isHeavyCrit?: boolean | undefined;
  },
): DomeRicochetParams {
  if (input.projectileKind === 'arrow' || (input.projectileKind === undefined && state.weaponId === 'bow')) {
    return triggerBowDomeRicochet(state.bow, input);
  }
  if (input.projectileKind === 'dagger' || (input.projectileKind === undefined && state.weaponId === 'throwing_daggers')) {
    return triggerDaggersDomeRicochet(state.daggers, input);
  }
  const isOrb = state.weaponId === 'astral_orb' && input.projectileKind === undefined;
  const kind: ArcaneShatterProjectileKind =
    input.projectileKind === 'tome_rune' || (input.projectileKind === undefined && state.weaponId === 'tome')
      ? 'tome_rune' : 'wand_bolt';
  const params = solveDomeRicochetParams({
    projectileKind: kind, impactX: input.impactX, impactY: input.impactY,
    incomingVx: input.incomingVx, incomingVy: input.incomingVy, normalX: input.normalX, normalY: input.normalY,
    surfaceId: input.surfaceId ?? 'ashlar_stone', impactSeed: input.impactSeed ?? 17, floorY: ARENA_FLOOR_Y,
  });
  state.shatters.push({
    params, shardCount: input.shardCount ?? params.recommendedShardCount,
    isCritOverdrive: input.isCritOverdrive === true, isTomeRune: kind === 'tome_rune', isAstralOrb: isOrb, elapsedMs: 0,
    scratch: {
      x: input.impactX, y: input.impactY, vx: 0, vy: 0, angleRad: 0, alpha: 1,
      bounceTriggered: false, bounceTimeMs: params.bounceTimeMs, bounceEnergy: 0, expired: false,
    },
  });
  return params;
}

export function spawnRangedBacklashFx(
  weaponId: WeaponId, state: RangedRunnerState, pools: RenderPools, rng: SeededRng,
  muzzleX: number, muzzleY: number, attackerRig: SkeletonRig, damage: number,
): void {
  if (weaponId === 'astral_orb') {
    const ox = state.astralOrb.springInitialized ? state.astralOrb.spring.x : muzzleX;
    const oy = state.astralOrb.springInitialized ? state.astralOrb.spring.y : muzzleY;
    spawnAstralOrbBacklashFx(state.astralOrb, pools, rng, ox, oy, attackerRig, damage);
    return;
  }
  if (weaponId === 'throwing_daggers') { spawnDaggersBacklashHandJoltFx(pools, rng, attackerRig, damage); return; }
  if (weaponId === 'bow') { spawnBowBacklashForearmSnapFx(state.bow, pools, rng, attackerRig, damage); return; }
  if (weaponId === 'tome') {
    const bx = state.tome.springInitialized ? state.tome.spring.x : muzzleX;
    const by = state.tome.springInitialized ? state.tome.spring.y : muzzleY;
    spawnTomeBacklashPageFlareFx(pools, rng, bx, by, attackerRig, damage, state.tome);
    return;
  }
  spawnWandBacklashMuzzleFx(pools, rng, muzzleX, muzzleY, attackerRig, damage, state.wand);
}

export function stepRangedRunner(ctx: RangedStepContext): void {
  const { state, liveAction, attackerWeapon, attackerRig, defenderRig, attackerHomeX, lanePreset, simDtMs, pools, rng } = ctx;
  syncRangedWeaponOwnership(state, attackerWeapon);
  const defHb = defenderRig.getSockets().hurtbox;
  if (isRangedWeaponId(attackerWeapon)) {
    const muzzle = resolveLiveRangedMuzzle(attackerRig, attackerWeapon, ctx.weaponAngleRad);
    state.muzzleX = muzzle.x; state.muzzleY = muzzle.y;
    state.aimAngleRad = computeRangedAimAngle(muzzle.x, muzzle.y, defHb.centerX, defHb.centerY, attackerRig.getFacing());
  }

  const tomeActive =
    attackerWeapon === 'tome' || state.tome.seals.length > 0 || state.tome.mandala !== null ||
    state.tome.bursts.length > 0 || state.tome.motes.length > 0 ||
    state.tome.backlashOverload !== null || state.tome.backlashDetonate !== null || state.tome.jolt.active;
  if (tomeActive) {
    const tm = stepTomeRunner({
      state: state.tome, liveAction, attackerRig, defenderRig, simDtMs,
      simTimeMs: ctx.simTimeMs ?? 0, victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1,
      whiffDistanceT: RANGED_WHIFF_DISTANCE_T, grazeDistanceT: RANGED_GRAZE_DISTANCE_T,
      isEquipped: attackerWeapon === 'tome', suppressAmbientMotes: ctx.suppressAmbientMotes, pools, rng,
      onTriggerRecoil: (tier, imp) => triggerRangedCastRecoil(state, 'tome', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', imp),
    });
    if (attackerWeapon === 'tome') {
      state.muzzleX = tm.muzzleX; state.muzzleY = tm.muzzleY;
      state.aimAngleRad = computeRangedAimAngle(tm.muzzleX, tm.muzzleY, defHb.centerX, defHb.centerY, attackerRig.getFacing());
    }
  }

  const bowActive =
    attackerWeapon === 'bow' || state.bow.arrows.length > 0 || state.bow.pinnedArrow !== null ||
    state.bow.groundArrows.length > 0 || state.bow.ricochetArrows.length > 0;
  if (bowActive) {
    const bm = stepBowRunner({
      state: state.bow, liveAction, attackerRig, defenderRig, simDtMs,
      victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1,
      whiffDistanceT: RANGED_WHIFF_DISTANCE_T, pools, rng,
      onTriggerRecoil: (tier, imp) => triggerRangedCastRecoil(state, 'bow', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', imp),
    });
    if (attackerWeapon === 'bow') { state.muzzleX = bm.muzzleX; state.muzzleY = bm.muzzleY; state.aimAngleRad = bm.aimAngleRad; }
  }

  const daggersActive =
    attackerWeapon === 'throwing_daggers' || state.daggers.projectiles.length > 0 ||
    state.daggers.groundBlades.length > 0 || state.daggers.ricochetBlades.length > 0 || state.daggers.tuckActive;
  if (daggersActive) {
    const dm = stepDaggersRunner({
      state: state.daggers, liveAction, attackerRig, defenderRig, weaponAngleRad: ctx.weaponAngleRad, simDtMs,
      victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1,
      whiffDistanceT: RANGED_WHIFF_DISTANCE_T, pools, rng,
      onTriggerRecoil: (tier, imp) => triggerRangedCastRecoil(state, 'throwing_daggers', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', imp),
    });
    if (attackerWeapon === 'throwing_daggers') { state.muzzleX = dm.muzzleX; state.muzzleY = dm.muzzleY; state.aimAngleRad = dm.aimAngleRad; }
  }

  const orbActive =
    attackerWeapon === 'astral_orb' || state.astralOrb.spheres.length > 0 || state.astralOrb.cometShards.length > 0 ||
    state.astralOrb.collapsingStar !== null || state.astralOrb.bursts.length > 0 ||
    state.astralOrb.cosmicMotes.length > 0 || state.astralOrb.backlashPinch !== null ||
    state.astralOrb.backlashImplode !== null || state.astralOrb.smokeCurl !== null || state.astralOrb.reform !== null;
  if (orbActive) {
    const om = stepAstralOrbRunner({
      state: state.astralOrb, liveAction, attackerRig, defenderRig, lanePreset, simDtMs,
      simTimeMs: ctx.simTimeMs ?? 0, victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1,
      whiffDistanceT: RANGED_WHIFF_DISTANCE_T, grazeDistanceT: RANGED_GRAZE_DISTANCE_T,
      isEquipped: attackerWeapon === 'astral_orb', suppressAmbientMotes: ctx.suppressAmbientMotes, pools, rng,
      onTriggerRecoil: (tier, imp) => triggerRangedCastRecoil(state, 'astral_orb', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', imp),
    });
    if (attackerWeapon === 'astral_orb') {
      state.muzzleX = om.muzzleX; state.muzzleY = om.muzzleY;
      state.aimAngleRad = computeRangedAimAngle(om.muzzleX, om.muzzleY, defHb.centerX, defHb.centerY, attackerRig.getFacing());
    }
  }

  stepWandRunner({
    state: state.wand, liveAction, attackerRig, defenderRig, muzzleX: state.muzzleX, muzzleY: state.muzzleY,
    aimAngleRad: state.aimAngleRad, simDtMs, pools, rng,
    onTriggerRecoil: (tier, imp) => triggerRangedCastRecoil(state, 'wand', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', imp),
  });

  for (let i = state.shatters.length - 1; i >= 0; i -= 1) {
    const sh = state.shatters[i];
    if (!sh) continue;
    sh.elapsedMs += simDtMs;
    let allExpired = true;
    for (let k = 0; k < sh.shardCount; k += 1) {
      if (!sampleArcaneDomeShatterShard(sh.params, k, sh.shardCount, sh.elapsedMs, sh.scratch).expired) allExpired = false;
    }
    if (allExpired) state.shatters.splice(i, 1);
  }

  const preRecoilRootX = attackerRig.getRootX();
  const carryIk =
    attackerWeapon === 'wand' ||
    attackerWeapon === 'tome' ||
    attackerWeapon === 'bow' ||
    attackerWeapon === 'throwing_daggers' ||
    attackerWeapon === 'astral_orb';
  stepActiveCastRecoil(state, attackerRig, attackerHomeX, liveAction === null || liveAction.returningHome, simDtMs, pools, rng, carryIk);
  const recoilDx = attackerRig.getRootX() - preRecoilRootX;

  if (attackerWeapon === 'tome' && Math.abs(recoilDx) > 1e-6 && !state.tome.springDetached && state.tome.springInitialized) {
    state.tome.spring.x += recoilDx;
    state.muzzleX += recoilDx;
  } else if (attackerWeapon === 'astral_orb' && Math.abs(recoilDx) > 1e-6 && state.astralOrb.springInitialized) {
    state.astralOrb.spring.x += recoilDx;
    const f = attackerRig.getFacing();
    const rx = attackerRig.getRootX();
    if (liveAction?.request.verdict !== 'Backlash' && (state.astralOrb.spring.x - rx) * f < ASTRAL_ORB_TORSO_CLEARANCE_PX) {
      state.astralOrb.spring.x = rx + ASTRAL_ORB_TORSO_CLEARANCE_PX * f;
    }
    state.muzzleX = state.astralOrb.spring.x + 2 * f;
  } else if (attackerWeapon === 'bow' && Math.abs(recoilDx) > 1e-6 && state.bow.weaponVisual) {
    const bw = state.bow.weaponVisual;
    state.bow.weaponVisual = {
      ...bw,
      gripX: bw.gripX + recoilDx, handMainX: bw.handMainX + recoilDx,
      upperTipX: bw.upperTipX + recoilDx, lowerTipX: bw.lowerTipX + recoilDx, nockX: bw.nockX + recoilDx,
    };
    state.muzzleX += recoilDx;
  }

  if (attackerWeapon === 'wand') {
    const postMuzzle = resolveLiveRangedMuzzle(attackerRig, 'wand', ctx.weaponAngleRad);
    state.muzzleX = postMuzzle.x;
    state.muzzleY = postMuzzle.y;
    if (state.wand.beam) {
      state.wand.beam.startX = postMuzzle.x;
      state.wand.beam.startY = postMuzzle.y;
    }
    if (state.wand.vortex) {
      state.wand.vortex = { ...state.wand.vortex, x: postMuzzle.x, y: postMuzzle.y };
    }
    if (state.wand.backlashSwell) {
      state.wand.backlashSwell = { ...state.wand.backlashSwell, x: postMuzzle.x, y: postMuzzle.y };
    }
  }

  if ((ctx.surrenderElapsedMs ?? -1) >= 0 && isRangedWeaponId(attackerWeapon)) {
    applyRangedSurrenderOverrides(state, attackerWeapon, attackerRig, ctx.surrenderElapsedMs ?? 0, simDtMs);
  }
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const smoothstep01 = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const bowSurrScratch = {
  gripX: 0, gripY: 0, handMainX: 0, handMainY: 0, aimAngleRad: 0, draw: 0, drawPx: 0, stringHooked: false, limbFlexPx: 0,
  upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0, nockX: 0, nockY: 0,
  releaseActive: false, releaseWaveOffsetPx: 0, releaseEnvelopePx: 0, isSnapped: false, nockedArrowVisible: false,
  summonProgress: 0, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0,
};
const daggersSurrScratch = {
  mainVisible: true, offVisible: true, mainAngleRad: 0, offAngleRad: 0, mainReverseGrip: false, offReverseGrip: true,
  mainSummonProgress: 1, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
};

function applyRangedSurrenderOverrides(
  state: RangedRunnerState, weaponId: RangedWeaponId, attackerRig: SkeletonRig, elapsedMs: number, simDtMs: number,
): void {
  const sockets = attackerRig.getSockets();
  const handMain = sockets.hand_main;
  const handOff = sockets.hand_off;
  const facing = attackerRig.getFacing();

  if (weaponId === 'tome') {
    for (let i = 0; i < state.tome.motes.length; i += 1) { const m = state.tome.motes[i]; if (m) m.dissolving = true; }
    const closed = elapsedMs >= TOME_SURRENDER_CLOSE_MS;
    if (closed) state.tome.motes.length = 0;
    state.tome.springDetached = false; state.tome.flutterActive = false;
    state.tome.isCritOverdrive = false; state.tome.isBacklashFlare = false;
    state.tome.bookState = closed ? 'closed' : 'open';
    state.tome.glowIntensity = closed ? 0 : 0.22 * (1 - clamp01(elapsedMs / TOME_SURRENDER_CLOSE_MS));
    state.tome.flatLayT = closed ? getTomeSurrenderFlatLayT(elapsedMs) : 0;
    const midX = (handMain.x + handOff.x) * 0.5;
    const midY = (handMain.y + handOff.y) * 0.5;
    const closeU = smoothstep01(elapsedMs / TOME_SURRENDER_CLOSE_MS);
    const layU = smoothstep01((elapsedMs - TOME_SURRENDER_CLOSE_MS) / 500);
    resetPropSpring(
      state.tome.spring,
      lerp(handOff.x + TOME_FORWARD_OFFSET_OPEN_PX * facing, midX, closeU),
      lerp(lerp(handOff.y - 2.3, midY - 1.2, closeU), midY, layU),
    );
    state.tome.springInitialized = true; state.tome.hoverLiftPx = 0;
    return;
  }

  if (weaponId === 'bow') {
    const localAim = getBowSurrenderAimRad(elapsedMs);
    const worldAim = facing === 1 ? localAim : Math.PI - localAim;
    state.bow.draw = 0; state.bow.drawPx = 0; state.bow.stringHooked = false;
    state.bow.nockedArrowVisible = false; state.bow.summonProgress = 0;
    state.bow.isCritOverdrive = false; state.bow.isHeavyCritArrow = false;
    state.bow.broadheadGlintProgress = 0; state.bow.releaseElapsedMs = -1;
    state.bow.releaseSample.active = false; state.bow.releaseSample.isSnapped = false;
    state.bow.releaseSample.standingWaveOffsetPx = 0; state.bow.releaseSample.envelopePx = 0;
    solveBowTensionState(
      {
        gripX: handOff.x, gripY: handOff.y, aimAngleRad: worldAim, draw: 0, handMainX: handMain.x, handMainY: handMain.y,
        halfSpanPx: BOW_HALF_SPAN_PX, kBowPx: BOW_LIMB_FLEX_K_PX, braceOffsetPx: BOW_BRACE_OFFSET_PX,
      },
      state.bow.tension,
    );
    const bv = bowSurrScratch;
    bv.gripX = handOff.x; bv.gripY = handOff.y; bv.handMainX = handMain.x; bv.handMainY = handMain.y;
    bv.aimAngleRad = worldAim; bv.upperTipX = state.bow.tension.upperTipX; bv.upperTipY = state.bow.tension.upperTipY;
    bv.lowerTipX = state.bow.tension.lowerTipX; bv.lowerTipY = state.bow.tension.lowerTipY;
    bv.nockX = state.bow.tension.nockX; bv.nockY = state.bow.tension.nockY;
    state.bow.weaponVisual = bv;
    return;
  }

  if (weaponId === 'throwing_daggers') {
    let mainReverseGrip = false;
    let mainAngleRad = DAGGERS_IDLE_MAIN_ANGLE_RAD;
    let offAngleRad = DAGGERS_IDLE_OFF_ANGLE_RAD;
    if (elapsedMs > DAGGERS_SURRENDER_FLIP_START_MS && elapsedMs < DAGGERS_SURRENDER_FLIP_END_MS) {
      const u = smoothstep01((elapsedMs - DAGGERS_SURRENDER_FLIP_START_MS) / (DAGGERS_SURRENDER_FLIP_END_MS - DAGGERS_SURRENDER_FLIP_START_MS));
      mainAngleRad = lerp(DAGGERS_IDLE_MAIN_ANGLE_RAD, 2.75, u);
      offAngleRad = lerp(DAGGERS_IDLE_OFF_ANGLE_RAD, 0.31, u);
    } else if (elapsedMs >= DAGGERS_SURRENDER_FLIP_END_MS && elapsedMs < 640) {
      const u = smoothstep01((elapsedMs - DAGGERS_SURRENDER_FLIP_END_MS) / (640 - DAGGERS_SURRENDER_FLIP_END_MS));
      mainReverseGrip = true;
      mainAngleRad = lerp(2.75 - Math.PI, 2.55 - Math.PI, u);
      offAngleRad = lerp(0.31, -0.1, u);
    } else if (elapsedMs >= 640) {
      const u = smoothstep01((elapsedMs - 640) / 280);
      mainReverseGrip = true;
      mainAngleRad = lerp(2.55 - Math.PI, DAGGERS_SURRENDER_PROP_ANGLE_RAD - Math.PI, u);
      offAngleRad = lerp(-0.1, -DAGGERS_SURRENDER_PROP_ANGLE_RAD, u);
    }
    const dv = daggersSurrScratch;
    dv.mainAngleRad = mainAngleRad; dv.offAngleRad = offAngleRad; dv.mainReverseGrip = mainReverseGrip;
    state.daggers.weaponVisual = dv;
    return;
  }

  if (weaponId === 'astral_orb') {
    for (let i = 0; i < state.astralOrb.cosmicMotes.length; i += 1) { const m = state.astralOrb.cosmicMotes[i]; if (m) m.dissolving = true; }
    if (elapsedMs >= 420) state.astralOrb.cosmicMotes.length = 0;
    const dimT = getAstralOrbSurrenderDimT(elapsedMs);
    const cradleU = smoothstep01(elapsedMs / ASTRAL_ORB_SURRENDER_CRADLE_END_MS);
    const rootX = attackerRig.getRootX();
    const rawCupX = (handMain.x + handOff.x) * 0.5 + 0.6 * facing;
    const cupX = (rawCupX - rootX) * facing < ASTRAL_ORB_TORSO_CLEARANCE_PX ? rootX + ASTRAL_ORB_TORSO_CLEARANCE_PX * facing : rawCupX;
    resetPropSpring(
      state.astralOrb.spring,
      lerp(handMain.x + 2.8 * facing, cupX, cradleU),
      lerp(handMain.y - 4.2, (handMain.y + handOff.y) * 0.5 - 3.6, cradleU),
    );
    state.astralOrb.springInitialized = true;
    const fullDelta = (simDtMs / 1000) * 2.8;
    state.astralOrb.phaseRad = ((state.astralOrb.phaseRad - fullDelta + fullDelta * (1 - dimT) * (1 - dimT)) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    state.astralOrb.glowIntensity = getAstralOrbSurrenderGlowIntensity(elapsedMs);
    state.astralOrb.surrenderDimT = dimT;
    state.astralOrb.isCritOverdrive = false; state.astralOrb.isBacklashFlare = false; state.astralOrb.orbHidden = false;
  }
}

function shiftRigRootWithOptionalIk(attackerRig: SkeletonRig, nextRootX: number, carryIk: boolean): void {
  const prevRootX = attackerRig.getRootX();
  const dx = nextRootX - prevRootX;
  attackerRig.setRootX(nextRootX);
  if (!carryIk || Math.abs(dx) <= 1e-6) return;
  const ik = attackerRig.getIKOverride();
  if (!ik) return;
  attackerRig.setIKOverride({
    ...ik,
    handMain: ik.handMain ? { ...ik.handMain, worldX: ik.handMain.worldX + dx } : null,
    handOff: ik.handOff ? { ...ik.handOff, worldX: ik.handOff.worldX + dx } : null,
  });
}

function stepActiveCastRecoil(
  state: RangedRunnerState, attackerRig: SkeletonRig, attackerHomeX: number,
  allowReturnHome: boolean, simDtMs: number, pools: RenderPools, rng: SeededRng, carryIk = false,
): void {
  const r = state.recoil;
  if (!r.active || !r.params) return;
  if (!r.returning) {
    r.elapsedMs += simDtMs;
    const sample = sampleCastRecoil(r.params, r.elapsedMs, r.scratch);
    r.currentOffsetX = sample.offsetX;
    shiftRigRootWithOptionalIk(attackerRig, attackerHomeX + sample.offsetX, carryIk);
    if (sample.bootDigInActive && r.elapsedMs <= simDtMs + 20) spawnGroundDustFx(pools, rng, attackerHomeX + sample.offsetX, ARENA_FLOOR_Y, 3, '#9b93a8');
    if (sample.settled && allowReturnHome) {
      r.returning = true; r.returnElapsedMs = 0; r.fromOffsetX = r.currentOffsetX;
      r.returnDurationMs = Math.abs(r.fromOffsetX) >= 3.0 ? 265 : 225; r.lastStepIndex = -1; r.plantDustFired = false;
    }
    return;
  }
  r.returnElapsedMs += simDtMs;
  const u = Math.min(1, r.returnElapsedMs / Math.max(1, r.returnDurationMs));
  r.currentOffsetX = r.fromOffsetX * (1 - smoothstep01(u));
  shiftRigRootWithOptionalIk(attackerRig, attackerHomeX + r.currentOffsetX, carryIk);
  const absDist = Math.abs(r.fromOffsetX); const arch = attackerRig.getArchetypeId();
  if (u < 1 && absDist > 1.5 && !ARCHETYPE_SPECS[arch].isFloating) {
    const strideDir: 1 | -1 = r.fromOffsetX * attackerRig.getFacing() < 0 ? 1 : -1;
    const effDist = absDist >= 3.0 ? Math.max(absDist, 14.5) : Math.max(absDist, 9.0);
    const stride = solveGroundedStrideLegOverride(arch, strideDir, u, effDist, r.strideScratch);
    const startRamp = u < 0.14 ? u / 0.14 : 1;
    r.legScratch.frontBootLiftPx = stride.frontBootLiftPx; r.legScratch.rearBootLiftPx = stride.rearBootLiftPx;
    r.legScratch.frontBootOffsetDeltaX = stride.frontBootOffsetDeltaX * startRamp; r.legScratch.rearBootOffsetDeltaX = stride.rearBootOffsetDeltaX * startRamp;
    attackerRig.setLegOverride(r.legScratch);
    if (stride.stepIndex !== r.lastStepIndex && stride.stepIndex >= 0) { r.lastStepIndex = stride.stepIndex; spawnGroundDustFx(pools, rng, attackerRig.getRootX(), ARENA_FLOOR_Y, 3, '#9b93a8'); }
    if (u >= 0.88 && !r.plantDustFired) { r.plantDustFired = true; spawnGroundDustFx(pools, rng, attackerRig.getRootX(), ARENA_FLOOR_Y, 3, '#c6d4e1'); }
  }
  if (u >= 1) { r.active = false; r.params = null; r.currentOffsetX = 0; shiftRigRootWithOptionalIk(attackerRig, attackerHomeX, carryIk); attackerRig.setLegOverride(null); }
}

export function onRangedImpactGate(input: {
  readonly state: RangedRunnerState; readonly weaponId: RangedWeaponId; readonly verdict: MeleeVerdict;
  readonly hitIndex: number; readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, weaponId, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  const shared = {
    verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig,
    defenderHomeX: input.defenderHomeX, lanePreset: input.lanePreset, defenderWeapon: input.defenderWeapon,
    skidTracker: input.skidTracker, pools, rng,
  };
  if (weaponId === 'astral_orb') { onAstralOrbImpactGate({ state: state.astralOrb, ...shared }); return; }
  if (weaponId === 'throwing_daggers') { onDaggersImpactGate(shared); return; }
  if (weaponId === 'bow') { onBowImpactGate({ state: state.bow, ...shared }); return; }
  if (weaponId === 'tome') { onTomeImpactGate({ state: state.tome, ...shared }); return; }
  if (weaponId === 'wand') onWandImpactGate({ state: state.wand, ...shared });
}

export function buildRangedSceneSnapshot(
  state: RangedRunnerState, attackerWeapon: WeaponId | null,
): RangedSceneSnapshot | null {
  const activeWeapon = attackerWeapon && isRangedWeaponId(attackerWeapon) ? attackerWeapon : state.weaponId;
  const tomeOwned = activeWeapon === 'tome';
  const bowOwned = activeWeapon === 'bow' || state.bow.ricochetArrows.length > 0;
  const daggersOwned = activeWeapon === 'throwing_daggers' || state.daggers.ricochetBlades.length > 0;
  const orbOwned = activeWeapon === 'astral_orb';
  const wandOwned = activeWeapon === 'wand';
  const wandHasVisual =
    wandOwned &&
    (state.wand.projectiles.length > 0 || state.wand.vortex !== null || state.wand.beam !== null ||
      state.wand.backlashSwell !== null || state.wand.backlashDetonate !== null ||
      state.wand.targetRings.length > 0 || state.wand.tipSmoke !== null || state.wand.conductorTrailCount >= 2);
  const hasVisual =
    wandHasVisual || state.shatters.length > 0 || tomeOwned || bowOwned || daggersOwned || orbOwned ||
    (activeWeapon !== null && Math.abs(state.recoil.currentOffsetX) > 1e-4);
  if (!activeWeapon || (!isRangedWeaponId(attackerWeapon ?? '') && !hasVisual)) return null;

  const wandParts = wandOwned
    ? buildWandVisualParts(state.wand, state.muzzleX, state.muzzleY)
    : { projectiles: [], vortex: null, beamBolt: null, backlashBlast: null, targetRings: [], tipSmoke: null, conductorTrail: null };
  const shatterShards: RangedShatterShardVisual[] = [];
  for (let i = 0; i < state.shatters.length; i += 1) {
    const sh = state.shatters[i];
    if (!sh) continue;
    for (let k = 0; k < sh.shardCount; k += 1) {
      const s = sampleArcaneDomeShatterShard(sh.params, k, sh.shardCount, sh.elapsedMs);
      if (!s.expired) {
        shatterShards.push({
          x: s.x, y: s.y, angleRad: s.angleRad, alpha: s.alpha,
          isCritOverdrive: sh.isCritOverdrive, isTomeRune: sh.isTomeRune, isAstralOrb: sh.isAstralOrb,
        });
      }
    }
  }
  return {
    weaponId: activeWeapon, aimAngleRad: state.aimAngleRad, recoilOffsetX: state.recoil.currentOffsetX,
    muzzleX: state.muzzleX, muzzleY: state.muzzleY,
    projectiles: wandParts.projectiles, vortex: wandParts.vortex, beamBolt: wandParts.beamBolt,
    backlashBlast: wandParts.backlashBlast, targetRings: wandParts.targetRings, shatterShards, tipSmoke: wandParts.tipSmoke, conductorTrail: wandParts.conductorTrail,
    tome: tomeOwned ? buildTomeSceneSnapshot(state.tome) : null,
    bow: bowOwned ? buildBowSceneSnapshot(state.bow) : null,
    daggers: daggersOwned ? buildDaggersSceneSnapshot(state.daggers) : null,
    astralOrb: orbOwned ? buildAstralOrbSceneSnapshot(state.astralOrb) : null,
  };
}

export function resolveRangedDefaultDamageType(weaponId: WeaponId, requested?: DamageType): DamageType {
  if (requested !== undefined) return requested;
  return weaponId === 'wand' || weaponId === 'tome' || weaponId === 'astral_orb' ? 'MAGIC' : 'PHYSICAL';
}
