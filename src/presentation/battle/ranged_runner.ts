import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeTotalMassKg } from '../physics/kinematics_solver.ts';
import type { ForceTier, SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type ArcaneShatterProjectileKind,
  type BallisticProjectileParams, type BallisticProjectileSample,
  type CastRecoilParams, type CastRecoilSample, DESKTOP_RUNWAY_BOUNDS,
  type DomeProjectileKind, type DomeRicochetParams, type DomeRicochetSample, PORTRAIT_RUNWAY_BOUNDS,
  type RangedWeaponId, sampleArcaneDomeShatterShard, sampleBallisticProjectile,
  sampleCastRecoil, solveBallisticProjectileParams, solveCastRecoilParams, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  type RangedBeamBoltVisual, type RangedProjectileVisual, type RangedProjectileVisualKind,
  type RangedSceneSnapshot, type RangedShatterShardVisual, type RangedTargetRingVisual,
  type RangedTipSmokeVisual, type RangedVortexVisual, WAND_BASE_PALETTE,
  getRangedMuzzleWorld, isRangedWeaponId,
} from '../render/ranged_renderer.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import type { LiveActionState } from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';
import {
  type BowRunnerState, buildBowSceneSnapshot, clearBowRunnerState, createBowRunnerState,
  onBowImpactGate, spawnBowBacklashForearmSnapFx, stepBowRunner, triggerBowDomeRicochet,
} from './bow_runner.ts';
import {
  type TomeRunnerState, buildTomeSceneSnapshot, clearTomeRunnerState, createTomeRunnerState,
  onTomeImpactGate, spawnTomeBacklashPageFlareFx, stepTomeRunner,
} from './tome_runner.ts';

export const RANGED_WHIFF_DISTANCE_T = 0.25;
export const RANGED_GRAZE_DISTANCE_T = 0.85;
export const WAND_NORMAL_FLIGHT_MS = 280;
export const WAND_NORMAL_RECOIL_IMPULSE_PX_S = 54;
export const WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S = 62;
export const WAND_CRIT_DESKTOP_BEAM_IMPULSE = 141;
export const WAND_CRIT_PORTRAIT_BEAM_IMPULSE = 99;
export const WAND_CRIT_VORTEX_ACTIVE_START_MS = 390;
export const WAND_CRIT_VORTEX_ACTIVE_END_MS = 780;
export const WAND_CRIT_BEAM_RELEASE_ACTIVE_MS = 780;
export const WAND_CRIT_BEAM_DURATION_MS = 380;

interface ActiveRangedProjectile {
  readonly hitIndex: number; readonly kind: RangedProjectileVisualKind;
  readonly params: BallisticProjectileParams; readonly isCritOverdrive: boolean;
  readonly isWhiff: boolean; readonly isGraze: boolean;
  elapsedMs: number; arrivedHandled: boolean; readonly sample: BallisticProjectileSample;
}
interface ActiveRangedBeam {
  startX: number; startY: number; readonly targetX: number; readonly targetY: number;
  exitX: number; exitY: number; readonly pierceExt: number; readonly isCritOverdrive: boolean;
  elapsedMs: number; readonly durationMs: number;
}
interface ActiveTargetRing {
  readonly x: number; readonly y: number; readonly isCritOverdrive: boolean;
  elapsedMs: number; readonly durationMs: number;
}
interface ActiveArcaneShatter {
  readonly params: DomeRicochetParams; readonly shardCount: 3 | 4; readonly isCritOverdrive: boolean;
  readonly isTomeRune: boolean; elapsedMs: number; readonly scratch: DomeRicochetSample;
}
interface ActiveCastRecoil {
  active: boolean; elapsedMs: number; returning: boolean; returnElapsedMs: number;
  fromOffsetX: number; currentOffsetX: number; peakDistancePx: number;
  params: CastRecoilParams | null; readonly scratch: CastRecoilSample;
}
interface ActiveTipSmoke { elapsedMs: number; readonly durationMs: number; }

export interface RangedRunnerState {
  weaponId: RangedWeaponId | null; aimAngleRad: number; muzzleX: number; muzzleY: number;
  readonly launchedHits: Set<number>; whiffLaunched: boolean; beamLaunched: boolean;
  vortexPullAccumMs: number; vortex: RangedVortexVisual | null;
  beam: ActiveRangedBeam | null; tipSmoke: ActiveTipSmoke | null;
  readonly projectiles: ActiveRangedProjectile[]; readonly targetRings: ActiveTargetRing[];
  readonly shatters: ActiveArcaneShatter[]; readonly recoil: ActiveCastRecoil;
  readonly tome: TomeRunnerState; readonly bow: BowRunnerState;
}

export function createRangedRunnerState(): RangedRunnerState {
  return {
    weaponId: null, aimAngleRad: 0, muzzleX: 0, muzzleY: 0,
    launchedHits: new Set<number>(), whiffLaunched: false, beamLaunched: false,
    vortexPullAccumMs: 0, vortex: null, beam: null, tipSmoke: null,
    projectiles: [], targetRings: [], shatters: [],
    recoil: {
      active: false, elapsedMs: 0, returning: false, returnElapsedMs: 0,
      fromOffsetX: 0, currentOffsetX: 0, peakDistancePx: 0, params: null,
      scratch: { offsetX: 0, worldX: 0, vx: 0, bootDigInActive: false, settled: true, totalDurationMs: 0 },
    },
    tome: createTomeRunnerState(),
    bow: createBowRunnerState(),
  };
}

export function clearRangedRunnerState(state: RangedRunnerState): void {
  state.aimAngleRad = 0; state.launchedHits.clear();
  state.whiffLaunched = false; state.beamLaunched = false; state.vortexPullAccumMs = 0;
  state.vortex = null; state.beam = null; state.tipSmoke = null;
  state.projectiles.length = 0; state.targetRings.length = 0; state.shatters.length = 0;
  state.recoil.active = false; state.recoil.elapsedMs = 0; state.recoil.returning = false;
  state.recoil.returnElapsedMs = 0; state.recoil.fromOffsetX = 0;
  state.recoil.currentOffsetX = 0; state.recoil.peakDistancePx = 0; state.recoil.params = null;
  clearTomeRunnerState(state.tome);
  clearBowRunnerState(state.bow);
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
  const kind: ArcaneShatterProjectileKind =
    input.projectileKind === 'tome_rune' || (input.projectileKind === undefined && state.weaponId === 'tome')
      ? 'tome_rune'
      : 'wand_bolt';
  const params = solveDomeRicochetParams({
    projectileKind: kind, impactX: input.impactX, impactY: input.impactY,
    incomingVx: input.incomingVx, incomingVy: input.incomingVy, normalX: input.normalX, normalY: input.normalY,
    surfaceId: input.surfaceId ?? 'ashlar_stone', impactSeed: input.impactSeed ?? 17, floorY: ARENA_FLOOR_Y,
  });
  state.shatters.push({
    params, shardCount: input.shardCount ?? params.recommendedShardCount,
    isCritOverdrive: input.isCritOverdrive === true, isTomeRune: kind === 'tome_rune', elapsedMs: 0,
    scratch: {
      x: input.impactX, y: input.impactY, vx: 0, vy: 0, angleRad: 0, alpha: 1,
      bounceTriggered: false, bounceTimeMs: params.bounceTimeMs, bounceEnergy: 0, expired: false,
    },
  });
  return params;
}

function spawnWandSootSputter(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  const colors = ['#b4aec2', '#9b93a8', '#736c82', '#47405c'] as const;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 220, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: -6, sizePx: 4, colorHex: '#736c82',
  });
  for (let i = 0; i < 10; i += 1) {
    const ang = (i / 10) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 10 + rng.next() * 20;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 280 + rng.nextInt(0, 150), layer: 'front', shape: 'pixel',
      x: x + (rng.next() - 0.5) * 3, y: y + (rng.next() - 0.5) * 3,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: -14, dragPerSec: 2.5,
      sizePx: i < 5 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#736c82',
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: x + 4, y: y - 14, vy: -20, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function spawnWandVortexPullParticle(pools: RenderPools, rng: SeededRng, cx: number, cy: number): void {
  const ang = rng.next() * Math.PI * 2;
  const dist = 12 + rng.next() * 12;
  const sx = cx + Math.cos(ang) * dist; const sy = cy + Math.sin(ang) * dist;
  const lifeMs = 120 + rng.nextInt(0, 50); const sec = lifeMs * 0.001;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: lifeMs, layer: 'front', shape: 'spark_line',
    x: sx, y: sy, vx: (cx - sx) / sec, vy: (cy - sy) / sec, sizePx: 1,
    colorHex: rng.next() > 0.35 ? '#48d6ff' : '#ffffff', lightColorHex: '#29b6f6',
    lightRadiusPx: 4, lightIntensity: 0.36, glowBands: 2,
  });
}

function spawnWandGrazeEarlyPopFx(pools: RenderPools, rng: SeededRng, popX: number, popY: number): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 185, layer: 'front', shape: 'ring', x: popX, y: popY,
    vx: 0, vy: 0, sizePx: 10, colorHex: WAND_BASE_PALETTE.coreHex, lightColorHex: WAND_BASE_PALETTE.glowHex,
    lightRadiusPx: 11, lightIntensity: 0.46, glowBands: 2,
  });
  for (let i = 0; i < 9; i += 1) {
    const ang = i < 3 ? (i - 1) * 0.28 : (i / 9) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = (i < 3 ? 52 : 24) + rng.next() * 32;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 170 + rng.nextInt(0, 100), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel', x: popX, y: popY,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, gravityPxPerSec2: 140, dragPerSec: 2.2,
      sizePx: 1, colorHex: i % 3 === 0 ? WAND_BASE_PALETTE.hotCoreHex : WAND_BASE_PALETTE.coreHex,
      lightColorHex: WAND_BASE_PALETTE.glowHex, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
}

export function spawnWandBacklashMuzzleFx(
  pools: RenderPools, rng: SeededRng, muzzleX: number, muzzleY: number, attackerRig: SkeletonRig, damage: number,
): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 190, layer: 'front', shape: 'ring', x: muzzleX, y: muzzleY,
    vx: 0, vy: 0, sizePx: 7, colorHex: '#e03c4b', lightColorHex: '#b91c1c', lightRadiusPx: 12, lightIntensity: 0.52, glowBands: 2,
  });
  const colors = ['#b91c1c', '#e03c4b', '#47405c', '#7c2d12', '#f97316'] as const;
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = 22 + rng.next() * 42;
    pools.spawnCombatFx({
      priority: i < 4 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 210 + rng.nextInt(0, 140),
      layer: 'front', shape: i % 3 === 0 ? 'spark_line' : 'pixel', x: muzzleX, y: muzzleY,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: 95, dragPerSec: 2.4,
      sizePx: i % 2 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#b91c1c',
      lightColorHex: i % 2 === 0 ? '#e03c4b' : null, lightRadiusPx: 5, lightIntensity: 0.3, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: attackerRig.getSockets().head.y - 14, vy: -30, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnRangedBacklashFx(
  weaponId: WeaponId, state: RangedRunnerState, pools: RenderPools, rng: SeededRng,
  muzzleX: number, muzzleY: number, attackerRig: SkeletonRig, damage: number,
): void {
  if (weaponId === 'bow') {
    spawnBowBacklashForearmSnapFx(state.bow, pools, rng, attackerRig, damage);
    return;
  }
  if (weaponId === 'tome') {
    const bx = state.tome.springInitialized ? state.tome.spring.x : muzzleX;
    const by = state.tome.springInitialized ? state.tome.spring.y : muzzleY;
    spawnTomeBacklashPageFlareFx(pools, rng, bx, by, attackerRig, damage);
    return;
  }
  spawnWandBacklashMuzzleFx(pools, rng, muzzleX, muzzleY, attackerRig, damage);
  state.tipSmoke = { elapsedMs: 0, durationMs: 420 };
}

function resolveHitLaunchWindow(
  weaponId: RangedWeaponId, verdict: MeleeVerdict, hitIndex: number, hit: ActionHit,
): { readonly launchActiveMs: number; readonly flightMs: number; readonly kind: RangedProjectileVisualKind } | null {
  if (weaponId !== 'wand') return null;
  if (verdict === 'Normal') {
    const flight = Math.min(WAND_NORMAL_FLIGHT_MS, Math.max(80, hit.t - 80));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'wand_bolt' };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(240, Math.max(80, hit.t - 80));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'wand_bolt' };
  }
  if (verdict === 'Crit' && hitIndex < 2) {
    const flight = hitIndex === 0 ? 160 : 140;
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'wand_spark' };
  }
  return null;
}

export interface RangedStepContext {
  readonly state: RangedRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerWeapon: WeaponId; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly attackerHomeX: number; readonly lanePreset: LanePreset; readonly weaponAngleRad: number;
  readonly simDtMs: number; readonly simTimeMs?: number | undefined;
  readonly victoryFlourishElapsedMs?: number | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
}

export function stepRangedRunner(ctx: RangedStepContext): void {
  const { state, liveAction, attackerWeapon, attackerRig, defenderRig, attackerHomeX, lanePreset, simDtMs, pools, rng } = ctx;
  const defHb = defenderRig.getSockets().hurtbox;
  if (isRangedWeaponId(attackerWeapon)) {
    state.weaponId = attackerWeapon;
    const muzzle = resolveLiveRangedMuzzle(attackerRig, attackerWeapon, ctx.weaponAngleRad);
    state.muzzleX = muzzle.x; state.muzzleY = muzzle.y;
    state.aimAngleRad = computeRangedAimAngle(muzzle.x, muzzle.y, defHb.centerX, defHb.centerY, attackerRig.getFacing());
  }

  const tomeActive =
    attackerWeapon === 'tome' ||
    state.tome.seals.length > 0 ||
    state.tome.mandala !== null ||
    state.tome.bursts.length > 0 ||
    state.tome.jolt.active;
  if (tomeActive) {
    const tomeMuzzle = stepTomeRunner({
      state: state.tome, liveAction, attackerRig, defenderRig, simDtMs,
      simTimeMs: ctx.simTimeMs ?? 0, victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1,
      whiffDistanceT: RANGED_WHIFF_DISTANCE_T, grazeDistanceT: RANGED_GRAZE_DISTANCE_T, pools, rng,
      onTriggerRecoil: (tier, impulse) => triggerRangedCastRecoil(state, 'tome', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', impulse),
    });
    if (attackerWeapon === 'tome') {
      state.muzzleX = tomeMuzzle.muzzleX;
      state.muzzleY = tomeMuzzle.muzzleY;
      state.aimAngleRad = computeRangedAimAngle(tomeMuzzle.muzzleX, tomeMuzzle.muzzleY, defHb.centerX, defHb.centerY, attackerRig.getFacing());
    }
  }

  const bowActive =
    attackerWeapon === 'bow' || state.bow.arrows.length > 0 || state.bow.pinnedArrow !== null ||
    state.bow.groundArrows.length > 0 || state.bow.ricochetArrows.length > 0;
  if (bowActive) {
    const bowMuzzle = stepBowRunner({
      state: state.bow, liveAction, attackerRig, defenderRig, simDtMs,
      victoryFlourishElapsedMs: ctx.victoryFlourishElapsedMs ?? -1, pools, rng,
      onTriggerRecoil: (tier, impulse) => triggerRangedCastRecoil(state, 'bow', tier, attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', impulse),
    });
    if (attackerWeapon === 'bow') {
      state.muzzleX = bowMuzzle.muzzleX; state.muzzleY = bowMuzzle.muzzleY; state.aimAngleRad = bowMuzzle.aimAngleRad;
    }
  }

  stepActiveProjectilesAndVfx(state, simDtMs, pools, rng);
  stepActiveCastRecoil(state, attackerRig, attackerHomeX, liveAction === null || liveAction.returningHome, simDtMs, pools, rng);

  if (!liveAction || !isRangedWeaponId(liveAction.request.weaponId) || liveAction.request.weaponId === 'tome' || liveAction.request.weaponId === 'bow') {
    state.vortex = null;
    return;
  }
  const weaponId = liveAction.request.weaponId;
  const verdict = liveAction.request.verdict;
  const script = liveAction.script;
  const activeElapsed = liveAction.elapsedMs - script.windupMs;
  if (activeElapsed < 0) { state.vortex = null; return; }

  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 80) {
      state.whiffLaunched = true;
      const params = solveBallisticProjectileParams({
        startX: state.muzzleX, startY: state.muzzleY,
        targetX: state.muzzleX + (defHb.centerX - state.muzzleX) * RANGED_WHIFF_DISTANCE_T,
        targetY: state.muzzleY + (defHb.centerY - state.muzzleY) * RANGED_WHIFF_DISTANCE_T,
        flightMs: 140, mode: 'tangent', arcHeightPx: 2, floorY: ARENA_FLOOR_Y,
      });
      state.projectiles.push({
        hitIndex: -1, kind: 'wand_whiff_spark', params, isCritOverdrive: false, isWhiff: true, isGraze: false,
        elapsedMs: 0, arrivedHandled: false, sample: sampleBallisticProjectile(params, 0),
      });
    }
    state.vortex = null;
    return;
  }

  if (verdict === 'Crit' && weaponId === 'wand') {
    if (activeElapsed >= WAND_CRIT_VORTEX_ACTIVE_START_MS && activeElapsed < WAND_CRIT_VORTEX_ACTIVE_END_MS) {
      const p = (activeElapsed - WAND_CRIT_VORTEX_ACTIVE_START_MS) / (WAND_CRIT_VORTEX_ACTIVE_END_MS - WAND_CRIT_VORTEX_ACTIVE_START_MS);
      state.vortex = { x: state.muzzleX, y: state.muzzleY, progress: p, angleRad: state.aimAngleRad, isCritOverdrive: true };
      state.vortexPullAccumMs += simDtMs;
      while (state.vortexPullAccumMs >= 36) { state.vortexPullAccumMs -= 36; spawnWandVortexPullParticle(pools, rng, state.muzzleX, state.muzzleY); }
    } else {
      state.vortex = null;
    }

    if (!state.beamLaunched && activeElapsed >= WAND_CRIT_BEAM_RELEASE_ACTIVE_MS) {
      state.beamLaunched = true;
      const dx = defHb.centerX - state.muzzleX; const dy = defHb.centerY - state.muzzleY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const pierceExt = Math.max(22, defHb.width * 0.75 + 14);
      state.beam = {
        startX: state.muzzleX, startY: state.muzzleY, targetX: defHb.centerX, targetY: defHb.centerY,
        exitX: defHb.centerX + (dx / dist) * pierceExt, exitY: defHb.centerY + (dy / dist) * pierceExt,
        pierceExt, isCritOverdrive: true, elapsedMs: 0, durationMs: WAND_CRIT_BEAM_DURATION_MS,
      };
      triggerRangedCastRecoil(state, 'wand', 'crit', attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S);
    }
  } else {
    state.vortex = null;
  }

  for (let i = 0; i < script.hits.length; i += 1) {
    const hit = script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveHitLaunchWindow(weaponId, verdict, i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);

    const isGraze = verdict === 'Graze';
    const frontEdgeX = attackerRig.getFacing() === 1 ? defHb.x : defHb.x + defHb.width;
    const targetX = isGraze ? state.muzzleX + (frontEdgeX - state.muzzleX) * RANGED_GRAZE_DISTANCE_T : defHb.centerX;
    const targetY = isGraze
      ? state.muzzleY + (defHb.centerY - state.muzzleY) * RANGED_GRAZE_DISTANCE_T
      : defHb.centerY + (verdict === 'Crit' ? (i === 0 ? -4 : 4) : 0);

    const params = solveBallisticProjectileParams({
      startX: state.muzzleX, startY: state.muzzleY, targetX, targetY,
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: verdict === 'Crit' ? 2 : 3.5, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    state.projectiles.push({
      hitIndex: i, kind: win.kind, params, isCritOverdrive: verdict === 'Crit', isWhiff: false, isGraze,
      elapsedMs: initElapsed, arrivedHandled: false, sample: sampleBallisticProjectile(params, initElapsed),
    });
    if (verdict === 'Normal' && weaponId === 'wand') {
      triggerRangedCastRecoil(state, 'wand', 'normal', attackerRig, attackerHomeX, lanePreset, 'ashlar_stone', WAND_NORMAL_RECOIL_IMPULSE_PX_S);
    }
  }
}

function stepActiveProjectilesAndVfx(state: RangedRunnerState, simDtMs: number, pools: RenderPools, rng: SeededRng): void {
  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const p = state.projectiles[i];
    if (!p) continue;
    p.elapsedMs += simDtMs;
    sampleBallisticProjectile(p.params, p.elapsedMs, p.sample);
    if (p.sample.arrived) {
      if (!p.arrivedHandled) {
        p.arrivedHandled = true;
        if (p.isWhiff) spawnWandSootSputter(pools, rng, p.sample.x, p.sample.y);
        else if (p.isGraze) { spawnWandGrazeEarlyPopFx(pools, rng, p.sample.x, p.sample.y); state.tipSmoke = { elapsedMs: 0, durationMs: 480 }; }
      }
      state.projectiles.splice(i, 1);
    }
  }
  if (state.beam) {
    state.beam.startX = state.muzzleX;
    state.beam.startY = state.muzzleY;
    const bdx = state.beam.targetX - state.muzzleX;
    const bdy = state.beam.targetY - state.muzzleY;
    const bDist = Math.max(1, Math.hypot(bdx, bdy));
    state.beam.exitX = state.beam.targetX + (bdx / bDist) * state.beam.pierceExt;
    state.beam.exitY = state.beam.targetY + (bdy / bDist) * state.beam.pierceExt;
    state.beam.elapsedMs += simDtMs;
    if (state.beam.elapsedMs >= state.beam.durationMs) state.beam = null;
  }
  if (state.tipSmoke) { state.tipSmoke.elapsedMs += simDtMs; if (state.tipSmoke.elapsedMs >= state.tipSmoke.durationMs) state.tipSmoke = null; }
  for (let i = state.targetRings.length - 1; i >= 0; i -= 1) {
    const r = state.targetRings[i];
    if (r) { r.elapsedMs += simDtMs; if (r.elapsedMs >= r.durationMs) state.targetRings.splice(i, 1); }
  }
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
}

function stepActiveCastRecoil(
  state: RangedRunnerState, attackerRig: SkeletonRig, attackerHomeX: number,
  allowReturnHome: boolean, simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  const r = state.recoil;
  if (!r.active || !r.params) return;
  if (!r.returning) {
    r.elapsedMs += simDtMs;
    const sample = sampleCastRecoil(r.params, r.elapsedMs, r.scratch);
    r.currentOffsetX = sample.offsetX;
    attackerRig.setRootX(attackerHomeX + sample.offsetX);
    if (sample.bootDigInActive && r.elapsedMs <= simDtMs + 20) spawnGroundDustFx(pools, rng, attackerHomeX + sample.offsetX, ARENA_FLOOR_Y, 3, '#9b93a8');
    if (sample.settled && allowReturnHome) { r.returning = true; r.returnElapsedMs = 0; r.fromOffsetX = r.currentOffsetX; }
    return;
  }
  r.returnElapsedMs += simDtMs;
  const u = Math.min(1, r.returnElapsedMs / 240);
  r.currentOffsetX = r.fromOffsetX * (1 - (1 - (1 - u) * (1 - u)));
  attackerRig.setRootX(attackerHomeX + r.currentOffsetX);
  if (u >= 1) { r.active = false; r.params = null; r.currentOffsetX = 0; attackerRig.setRootX(attackerHomeX); }
}

export function onRangedImpactGate(input: {
  readonly state: RangedRunnerState; readonly weaponId: RangedWeaponId; readonly verdict: MeleeVerdict;
  readonly hitIndex: number; readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, weaponId, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  if (weaponId === 'bow') {
    onBowImpactGate({
      state: state.bow, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig,
      defenderHomeX: input.defenderHomeX, lanePreset: input.lanePreset, defenderWeapon: input.defenderWeapon,
      skidTracker: input.skidTracker, pools, rng,
    });
    return;
  }
  if (weaponId === 'tome') {
    onTomeImpactGate({
      state: state.tome, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig,
      defenderHomeX: input.defenderHomeX, lanePreset: input.lanePreset, defenderWeapon: input.defenderWeapon,
      skidTracker: input.skidTracker, pools, rng,
    });
    return;
  }
  if (hitDodged || weaponId !== 'wand') return;
  const defHb = defenderRig.getSockets().hurtbox;

  if (verdict === 'Normal') {
    for (let i = 0; i < 6; i += 1) {
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 220 + rng.nextInt(0, 140), layer: 'front', shape: 'pixel',
        x: defHb.centerX + (rng.next() - 0.5) * 8, y: defHb.centerY + (rng.next() - 0.5) * 8,
        vx: (rng.next() - 0.5) * 28, vy: -24 - rng.next() * 28, gravityPxPerSec2: -18, dragPerSec: 1.8,
        sizePx: i % 2 === 0 ? 2 : 1, colorHex: i % 2 === 0 ? WAND_BASE_PALETTE.coreHex : WAND_BASE_PALETTE.hotCoreHex,
        lightColorHex: WAND_BASE_PALETTE.glowHex, lightRadiusPx: 5, lightIntensity: 0.34, glowBands: 2,
      });
    }
    return;
  }

  if (verdict === 'Crit' && !isFinalHit) {
    state.targetRings.push({ x: defHb.centerX + (hitIndex === 0 ? -3 : 3), y: defHb.centerY + (hitIndex === 0 ? -4 : 4), isCritOverdrive: true, elapsedMs: 0, durationMs: 360 });
    return;
  }

  if (verdict === 'Crit' && isFinalHit && !triggerLethalNow) {
    const impulse = input.lanePreset === 'portrait' ? WAND_CRIT_PORTRAIT_BEAM_IMPULSE : WAND_CRIT_DESKTOP_BEAM_IMPULSE;
    triggerDefenderCoulombSkid(input.skidTracker, defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, impulse);
  }
}

export function buildRangedSceneSnapshot(state: RangedRunnerState, attackerWeapon: WeaponId | null): RangedSceneSnapshot | null {
  const activeWeapon = attackerWeapon && isRangedWeaponId(attackerWeapon) ? attackerWeapon : state.weaponId;
  const tomeHasVisual =
    activeWeapon === 'tome' ||
    state.tome.seals.length > 0 ||
    state.tome.mandala !== null ||
    state.tome.bursts.length > 0;
  const bowHasVisual =
    activeWeapon === 'bow' || state.bow.arrows.length > 0 || state.bow.pinnedArrow !== null ||
    state.bow.groundArrows.length > 0 || state.bow.ricochetArrows.length > 0;
  const hasVisual =
    state.projectiles.length > 0 || state.vortex !== null || state.beam !== null ||
    state.targetRings.length > 0 || state.shatters.length > 0 || state.tipSmoke !== null ||
    tomeHasVisual || bowHasVisual || Math.abs(state.recoil.currentOffsetX) > 1e-4;
  if (!activeWeapon || (!isRangedWeaponId(attackerWeapon ?? '') && !hasVisual)) return null;

  const projectiles: RangedProjectileVisual[] = state.projectiles.map((p) => ({
    kind: p.kind, x: p.sample.x, y: p.sample.y, vx: p.sample.vx, vy: p.sample.vy,
    angleRad: p.sample.angleRad, progress: p.sample.progress,
    motionBlurStreakPx: p.sample.motionBlurStreakPx, isCritOverdrive: p.isCritOverdrive,
  }));
  const beamBolt: RangedBeamBoltVisual | null = state.beam
    ? {
        startX: state.beam.startX, startY: state.beam.startY, targetX: state.beam.targetX, targetY: state.beam.targetY,
        exitX: state.beam.exitX, exitY: state.beam.exitY,
        progress: Math.min(1, state.beam.elapsedMs / Math.max(1, state.beam.durationMs)),
        isCritOverdrive: state.beam.isCritOverdrive,
      }
    : null;
  const targetRings: RangedTargetRingVisual[] = state.targetRings.map((r) => ({
    x: r.x, y: r.y, progress: Math.min(1, r.elapsedMs / Math.max(1, r.durationMs)), isCritOverdrive: r.isCritOverdrive,
  }));
  const shatterShards: RangedShatterShardVisual[] = [];
  for (let i = 0; i < state.shatters.length; i += 1) {
    const sh = state.shatters[i];
    if (!sh) continue;
    for (let k = 0; k < sh.shardCount; k += 1) {
      const s = sampleArcaneDomeShatterShard(sh.params, k, sh.shardCount, sh.elapsedMs);
      if (!s.expired) shatterShards.push({ x: s.x, y: s.y, angleRad: s.angleRad, alpha: s.alpha, isCritOverdrive: sh.isCritOverdrive, isTomeRune: sh.isTomeRune });
    }
  }
  const tipSmoke: RangedTipSmokeVisual | null = state.tipSmoke
    ? { x: state.muzzleX, y: state.muzzleY, progress: Math.min(1, state.tipSmoke.elapsedMs / Math.max(1, state.tipSmoke.durationMs)) }
    : null;

  return {
    weaponId: activeWeapon, aimAngleRad: state.aimAngleRad, recoilOffsetX: state.recoil.currentOffsetX,
    muzzleX: state.muzzleX, muzzleY: state.muzzleY,
    projectiles, vortex: state.vortex, beamBolt, targetRings, shatterShards, tipSmoke,
    tome: tomeHasVisual ? buildTomeSceneSnapshot(state.tome) : null,
    bow: bowHasVisual ? buildBowSceneSnapshot(state.bow) : null,
  };
}

export function resolveRangedDefaultDamageType(weaponId: WeaponId, requested?: DamageType): DamageType {
  if (requested !== undefined) return requested;
  return weaponId === 'wand' || weaponId === 'tome' || weaponId === 'astral_orb' ? 'MAGIC' : 'PHYSICAL';
}
