import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeTotalMassKg } from '../physics/kinematics_solver.ts';
import type { ForceTier, SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type ArcaneShatterProjectileKind, type CastRecoilParams, type CastRecoilSample,
  DESKTOP_RUNWAY_BOUNDS, type DomeProjectileKind, type DomeRicochetParams, type DomeRicochetSample,
  PORTRAIT_RUNWAY_BOUNDS, type RangedWeaponId, sampleArcaneDomeShatterShard,
  sampleCastRecoil, solveCastRecoilParams, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import type { RenderPools } from '../render/pools.ts';
import {
  type RangedSceneSnapshot, type RangedShatterShardVisual,
  getRangedMuzzleWorld, isRangedWeaponId,
} from '../render/ranged_renderer.ts';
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
  active: boolean; elapsedMs: number; returning: boolean; returnElapsedMs: number;
  fromOffsetX: number; currentOffsetX: number; peakDistancePx: number;
  params: CastRecoilParams | null; readonly scratch: CastRecoilSample;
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
  readonly suppressAmbientMotes?: boolean | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
}

export function createRangedRunnerState(): RangedRunnerState {
  return {
    weaponId: null, lastAttackerWeapon: null, aimAngleRad: 0, muzzleX: 0, muzzleY: 0, shatters: [],
    recoil: {
      active: false, elapsedMs: 0, returning: false, returnElapsedMs: 0,
      fromOffsetX: 0, currentOffsetX: 0, peakDistancePx: 0, params: null,
      scratch: { offsetX: 0, worldX: 0, vx: 0, bootDigInActive: false, settled: true, totalDurationMs: 0 },
    },
    wand: createWandRunnerState(), tome: createTomeRunnerState(),
    bow: createBowRunnerState(), daggers: createDaggersRunnerState(),
    astralOrb: createAstralOrbRunnerState(),
  };
}

export function clearRangedRunnerState(state: RangedRunnerState): void {
  state.aimAngleRad = 0; state.shatters.length = 0;
  state.recoil.active = false; state.recoil.elapsedMs = 0; state.recoil.returning = false;
  state.recoil.returnElapsedMs = 0; state.recoil.fromOffsetX = 0;
  state.recoil.currentOffsetX = 0; state.recoil.peakDistancePx = 0; state.recoil.params = null;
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
    if (sample.settled && allowReturnHome) { r.returning = true; r.returnElapsedMs = 0; r.fromOffsetX = r.currentOffsetX; }
    return;
  }
  r.returnElapsedMs += simDtMs;
  const u = Math.min(1, r.returnElapsedMs / 240);
  r.currentOffsetX = r.fromOffsetX * (1 - (1 - (1 - u) * (1 - u)));
  shiftRigRootWithOptionalIk(attackerRig, attackerHomeX + r.currentOffsetX, carryIk);
  if (u >= 1) { r.active = false; r.params = null; r.currentOffsetX = 0; shiftRigRootWithOptionalIk(attackerRig, attackerHomeX, carryIk); }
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
      state.wand.targetRings.length > 0 || state.wand.tipSmoke !== null);
  const hasVisual =
    wandHasVisual || state.shatters.length > 0 || tomeOwned || bowOwned || daggersOwned || orbOwned ||
    (activeWeapon !== null && Math.abs(state.recoil.currentOffsetX) > 1e-4);
  if (!activeWeapon || (!isRangedWeaponId(attackerWeapon ?? '') && !hasVisual)) return null;

  const wandParts = wandOwned
    ? buildWandVisualParts(state.wand, state.muzzleX, state.muzzleY)
    : { projectiles: [], vortex: null, beamBolt: null, backlashBlast: null, targetRings: [], tipSmoke: null };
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
    backlashBlast: wandParts.backlashBlast, targetRings: wandParts.targetRings, shatterShards, tipSmoke: wandParts.tipSmoke,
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
