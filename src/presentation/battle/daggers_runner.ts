import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import type { SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  type DomeRicochetParams, type DomeRicochetSample,
  sampleBallisticProjectile, sampleDomeRicochet, solveBallisticProjectileParams, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type SteppedMotionBlurSample, createSteppedMotionBlurSample, sampleSteppedMotionBlur,
} from '../physics/secondary_springs.ts';
import { DAGGERS_CRIT_TUCK_END_MS, DAGGERS_CRIT_TUCK_START_MS } from '../render/clips/daggers_clips.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import {
  DAGGERS_BASE_PALETTE, DAGGERS_CRIT_OUTLINE_HEX, DAGGERS_FLOURISH_CROSS_MS,
  DAGGERS_FLOURISH_TOSS_END_MS, DAGGERS_FLOURISH_TOSS_START_MS, DAGGERS_SUMMON_CONDENSE_MS,
  type DaggerProjectileKind, type DaggersAcrobaticBlurVisual, type DaggersGroundBladeVisual,
  type DaggersProjectileVisual, type DaggersRicochetBladeVisual, type DaggersSceneSnapshot, type DaggersWeaponVisual,
} from '../render/daggers_fx.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import { computeBacklashFloaterY, spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

export const DAGGERS_NORMAL_FLIGHT_MS = 220;
export const DAGGERS_CRIT_FAN_FLIGHT_MS = 160;
export const DAGGERS_CRIT_HEAVY_FLIGHT_MS = 190;
export const DAGGERS_GRAZE_FLIGHT_MS = 190;
export const DAGGERS_WHIFF_FLIGHT_MS = 175;
export const DAGGERS_WHIFF_GROUND_FADE_MS = 220;
export const DAGGERS_NORMAL_SPIN_OMEGA_RAD_S = 28;
export const DAGGERS_CRIT_FAN_SPIN_OMEGA_RAD_S = 32;
export const DAGGERS_CRIT_HEAVY_SPIN_OMEGA_RAD_S = 34;
export const DAGGERS_CRIT_TUCK_PEAK_LIFT_PX = 12.5;
export const DAGGERS_NORMAL_RECOIL_IMPULSE_PX_S = 36;
export const DAGGERS_CRIT_HEAVY_RECOIL_IMPULSE_PX_S = 44;
export const DAGGERS_CRIT_DESKTOP_SKID_IMPULSE = 128;
export const DAGGERS_CRIT_PORTRAIT_SKID_IMPULSE = 90;
export const DAGGERS_CRIT_GLINT_START_ACTIVE_MS = 390;
export const DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS = 540;

interface ActiveDaggerProjectile {
  readonly hitIndex: number; readonly kind: DaggerProjectileKind;
  readonly params: BallisticProjectileParams; readonly isHeavyCrit: boolean;
  readonly isCritOverdrive: boolean; readonly isWhiff: boolean;
  readonly isGraze: boolean; readonly isDodged: boolean;
  elapsedMs: number; arrivedHandled: boolean;
  readonly sample: BallisticProjectileSample; readonly blur: SteppedMotionBlurSample;
}
interface ActiveGroundBlade {
  readonly x: number; readonly y: number; readonly angleRad: number; elapsedMs: number; readonly fadeMs: number;
}
interface ActiveRicochetBlade {
  readonly params: DomeRicochetParams; readonly isCritOverdrive: boolean; readonly isHeavyCrit: boolean;
  elapsedMs: number; bounceDustFired: boolean; readonly sample: DomeRicochetSample;
}
export interface DaggersRunnerState {
  aimAngleRad: number; whiffLaunched: boolean; tuckActive: boolean; tuckLandDustFired: boolean; airPullAccumMs: number;
  readonly launchedHits: Set<number>; readonly projectiles: ActiveDaggerProjectile[];
  readonly groundBlades: ActiveGroundBlade[]; readonly ricochetBlades: ActiveRicochetBlade[];
  readonly acroBlurSample: SteppedMotionBlurSample; acrobaticBlur: DaggersAcrobaticBlurVisual | null;
  weaponVisual: DaggersWeaponVisual | null;
}
export interface DaggersStepContext {
  readonly state: DaggersRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly weaponAngleRad: number; readonly simDtMs: number; readonly victoryFlourishElapsedMs: number;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function createDaggersRunnerState(): DaggersRunnerState {
  return {
    aimAngleRad: 0, whiffLaunched: false, tuckActive: false, tuckLandDustFired: false, airPullAccumMs: 0,
    launchedHits: new Set<number>(), projectiles: [], groundBlades: [], ricochetBlades: [],
    acroBlurSample: createSteppedMotionBlurSample(), acrobaticBlur: null, weaponVisual: null,
  };
}

export function clearDaggersRunnerState(state: DaggersRunnerState): void {
  state.aimAngleRad = 0; state.whiffLaunched = false; state.tuckActive = false;
  state.tuckLandDustFired = false; state.airPullAccumMs = 0;
  state.launchedHits.clear(); state.projectiles.length = 0; state.groundBlades.length = 0;
  state.ricochetBlades.length = 0; state.acrobaticBlur = null; state.weaponVisual = null;
}

export function triggerDaggersDomeRicochet(
  state: DaggersRunnerState,
  input: {
    readonly impactX: number; readonly impactY: number; readonly incomingVx: number; readonly incomingVy: number;
    readonly normalX: number; readonly normalY: number; readonly surfaceId?: SurfaceMaterialId | undefined;
    readonly impactSeed?: number | undefined; readonly isCritOverdrive?: boolean | undefined; readonly isHeavyCrit?: boolean | undefined;
  },
): DomeRicochetParams {
  const params = solveDomeRicochetParams({
    projectileKind: 'dagger', impactX: input.impactX, impactY: input.impactY,
    incomingVx: input.incomingVx, incomingVy: input.incomingVy, normalX: input.normalX, normalY: input.normalY,
    surfaceId: input.surfaceId ?? 'ashlar_stone', impactSeed: input.impactSeed ?? 37, floorY: ARENA_FLOOR_Y,
  });
  state.ricochetBlades.push({
    params, isCritOverdrive: input.isCritOverdrive === true, isHeavyCrit: input.isHeavyCrit === true,
    elapsedMs: 0, bounceDustFired: false, sample: sampleDomeRicochet(params, 0),
  });
  return params;
}

export function spawnDaggersBacklashHandJoltFx(
  pools: RenderPools, rng: SeededRng, attackerRig: SkeletonRig, damage: number,
): void {
  const sockets = attackerRig.getSockets();
  const hx = sockets.hand_main.x; const hy = sockets.hand_main.y;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 185, layer: 'front', shape: 'ring', x: hx, y: hy,
    vx: 0, vy: 0, sizePx: 7, colorHex: '#e03c4b', lightColorHex: '#dc2626', lightRadiusPx: 11, lightIntensity: 0.5, glowBands: 2,
  });
  const colors = ['#e03c4b', '#dc2626', DAGGERS_BASE_PALETTE.bladeLitHex, '#ffffff', DAGGERS_CRIT_OUTLINE_HEX] as const;
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = 24 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: i < 4 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 190 + rng.nextInt(0, 115),
      layer: 'front', shape: i % 2 === 0 ? 'spark_line' : 'shard', x: hx, y: hy,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: 150, dragPerSec: 2.3,
      sizePx: i % 3 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#e03c4b',
      lightColorHex: i % 2 === 0 ? '#dc2626' : null, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function spawnDaggersGrazeArmorNickFx(
  state: DaggersRunnerState, pools: RenderPools, rng: SeededRng,
  x: number, y: number, vx: number, vy: number, facing: FacingDirection,
): void {
  const colors = ['#ffffff', DAGGERS_BASE_PALETTE.bladeLitHex, '#f2c14e', DAGGERS_BASE_PALETTE.bladeMidHex] as const;
  for (let i = 0; i < 8; i += 1) {
    const ang = (facing === 1 ? Math.PI : 0) + (rng.next() - 0.5) * 1.35;
    const spd = 30 + rng.next() * 48;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 160 + rng.nextInt(0, 90), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 15, gravityPxPerSec2: 190, dragPerSec: 2.0,
      sizePx: 1, colorHex: colors[i % colors.length] ?? '#e2e8f0',
      lightColorHex: i < 3 ? '#f2c14e' : null, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
  triggerDaggersDomeRicochet(state, {
    impactX: x, impactY: y, incomingVx: vx * 0.34, incomingVy: Math.max(14, vy * 0.45),
    normalX: -facing * 0.94, normalY: -0.32, surfaceId: 'ashlar_stone', impactSeed: 53,
  });
}

function resolveDaggerHitWindow(verdict: MeleeVerdict, hitIndex: number, hit: ActionHit): {
  readonly launchActiveMs: number; readonly flightMs: number; readonly kind: DaggerProjectileKind;
  readonly arcHeightPx: number; readonly spinOmegaRadS: number; readonly hand: 'main' | 'off';
} | null {
  if (verdict === 'Normal') {
    const flight = Math.min(DAGGERS_NORMAL_FLIGHT_MS, Math.max(110, hit.t - 50));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'dagger_normal', arcHeightPx: 6, spinOmegaRadS: DAGGERS_NORMAL_SPIN_OMEGA_RAD_S, hand: 'main' };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(DAGGERS_GRAZE_FLIGHT_MS, Math.max(90, hit.t - 40));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'dagger_graze', arcHeightPx: 3, spinOmegaRadS: DAGGERS_NORMAL_SPIN_OMEGA_RAD_S * 0.92, hand: 'main' };
  }
  if (verdict === 'Crit') {
    if (hitIndex === 0) return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_FAN_FLIGHT_MS), flightMs: DAGGERS_CRIT_FAN_FLIGHT_MS, kind: 'dagger_crit_fan', arcHeightPx: 4, spinOmegaRadS: DAGGERS_CRIT_FAN_SPIN_OMEGA_RAD_S, hand: 'off' };
    if (hitIndex === 1) return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_FAN_FLIGHT_MS), flightMs: DAGGERS_CRIT_FAN_FLIGHT_MS, kind: 'dagger_crit_fan', arcHeightPx: 4.5, spinOmegaRadS: DAGGERS_CRIT_FAN_SPIN_OMEGA_RAD_S, hand: 'main' };
    return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_HEAVY_FLIGHT_MS), flightMs: DAGGERS_CRIT_HEAVY_FLIGHT_MS, kind: 'dagger_crit_heavy', arcHeightPx: 5, spinOmegaRadS: DAGGERS_CRIT_HEAVY_SPIN_OMEGA_RAD_S, hand: 'main' };
  }
  return null;
}

function evaluateDaggersHandVisual(
  liveAction: LiveActionState | null, victoryFlourishElapsedMs: number, weaponAngleRad: number, aimAngleRad: number,
): DaggersWeaponVisual {
  if (victoryFlourishElapsedMs >= 0) {
    const inToss = victoryFlourishElapsedMs >= DAGGERS_FLOURISH_TOSS_START_MS && victoryFlourishElapsedMs < DAGGERS_FLOURISH_TOSS_END_MS;
    const postCatch = victoryFlourishElapsedMs >= DAGGERS_FLOURISH_TOSS_END_MS;
    const inCross = victoryFlourishElapsedMs >= DAGGERS_FLOURISH_CROSS_MS - 35 && victoryFlourishElapsedMs <= DAGGERS_FLOURISH_CROSS_MS + 420;
    return {
      mainVisible: !inToss, offVisible: true, mainAngleRad: inCross ? Math.PI - 0.74 : weaponAngleRad, offAngleRad: inCross ? 0.74 : 0.62,
      mainReverseGrip: postCatch && victoryFlourishElapsedMs < 1580, offReverseGrip: !inCross,
      mainSummonProgress: 1, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  if (!liveAction || liveAction.request.weaponId !== 'throwing_daggers') {
    return {
      mainVisible: true, offVisible: true, mainAngleRad: -0.28, offAngleRad: 0.62, mainReverseGrip: false, offReverseGrip: true,
      mainSummonProgress: 1, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  const verdict = liveAction.request.verdict;
  const elapsed = liveAction.elapsedMs;
  const activeElapsed = elapsed - liveAction.script.windupMs;

  if (verdict === 'Normal' || verdict === 'Graze' || verdict === 'Whiff') {
    const releaseMs = liveAction.script.windupMs + (verdict === 'Normal' ? 60 : verdict === 'Graze' ? 50 : 55);
    const summonStart = Math.max(0, releaseMs - DAGGERS_SUMMON_CONDENSE_MS - 45);
    const rematStart = releaseMs + 420;
    const mainSummon = elapsed < releaseMs
      ? clamp01((elapsed - summonStart) / DAGGERS_SUMMON_CONDENSE_MS)
      : elapsed < rematStart ? 0 : clamp01((elapsed - rematStart) / DAGGERS_SUMMON_CONDENSE_MS);
    return {
      mainVisible: mainSummon > 0.02, offVisible: true, mainAngleRad: elapsed < releaseMs ? aimAngleRad - 0.18 : weaponAngleRad,
      offAngleRad: 0.46, mainReverseGrip: false, offReverseGrip: true, mainSummonProgress: mainSummon, offSummonProgress: 1,
      mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  if (verdict === 'Backlash') {
    const summon = clamp01((elapsed - 100) / DAGGERS_SUMMON_CONDENSE_MS);
    return {
      mainVisible: summon > 0.02, offVisible: true, mainAngleRad: weaponAngleRad, offAngleRad: 0.48, mainReverseGrip: false, offReverseGrip: true,
      mainSummonProgress: summon, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }

  const offReleased = activeElapsed >= 40 && activeElapsed < 580;
  const offSummon = activeElapsed < 40
    ? clamp01((elapsed - 110) / DAGGERS_SUMMON_CONDENSE_MS)
    : activeElapsed >= 580 ? clamp01((activeElapsed - 580) / DAGGERS_SUMMON_CONDENSE_MS) : 0;

  let mainVisible = true; let mainSummon = 1; let mainIsHeavyCrit = false; let heavyGlintProgress = 0;
  if (activeElapsed < 170) {
    mainSummon = clamp01((elapsed - 130) / DAGGERS_SUMMON_CONDENSE_MS); mainVisible = mainSummon > 0.02;
  } else if (activeElapsed < 345) {
    mainVisible = false; mainSummon = 0;
  } else if (activeElapsed < DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS) {
    mainIsHeavyCrit = true; mainSummon = clamp01((activeElapsed - 345) / DAGGERS_SUMMON_CONDENSE_MS); mainVisible = mainSummon > 0.02;
    if (activeElapsed >= DAGGERS_CRIT_GLINT_START_ACTIVE_MS) {
      heavyGlintProgress = clamp01((activeElapsed - DAGGERS_CRIT_GLINT_START_ACTIVE_MS) / (DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS - DAGGERS_CRIT_GLINT_START_ACTIVE_MS));
    }
  } else if (activeElapsed < 1020) {
    mainVisible = false; mainSummon = 0;
  } else {
    mainSummon = clamp01((activeElapsed - 1020) / DAGGERS_SUMMON_CONDENSE_MS); mainVisible = mainSummon > 0.02;
  }
  return {
    mainVisible, offVisible: !offReleased && offSummon > 0.02, mainAngleRad: mainIsHeavyCrit ? aimAngleRad - 0.14 : weaponAngleRad,
    offAngleRad: activeElapsed >= 340 && activeElapsed < 620 ? aimAngleRad : 0.42,
    mainReverseGrip: false, offReverseGrip: !(activeElapsed >= 340 && activeElapsed < 620),
    mainSummonProgress: mainSummon, offSummonProgress: offSummon, mainIsHeavyCrit, isCritOverdrive: true, heavyGlintProgress,
  };
}

export function stepDaggersRunner(ctx: DaggersStepContext): { readonly muzzleX: number; readonly muzzleY: number; readonly aimAngleRad: number } {
  const { state, liveAction, attackerRig, defenderRig, simDtMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  const isActionDaggers = liveAction !== null && liveAction.request.weaponId === 'throwing_daggers';
  const facing = attackerRig.getFacing();

  // Acrobatic mid-air tuck-spin on Crit Hits 1-2 with explicit acrobaticOverride: true and shrinking floor contact shadow
  if (isActionDaggers && liveAction.request.verdict === 'Crit') {
    const t = liveAction.elapsedMs;
    if (t >= DAGGERS_CRIT_TUCK_START_MS && t <= DAGGERS_CRIT_TUCK_END_MS) {
      const durMs = DAGGERS_CRIT_TUCK_END_MS - DAGGERS_CRIT_TUCK_START_MS;
      const u = clamp01((t - DAGGERS_CRIT_TUCK_START_MS) / durMs);
      const liftPx = 4 * u * (1 - u) * DAGGERS_CRIT_TUCK_PEAK_LIFT_PX;
      const tuckEnv = Math.sin(u * Math.PI);
      if (!state.tuckActive) { state.tuckActive = true; spawnGroundDustFx(pools, rng, attackerRig.getRootX(), ARENA_FLOOR_Y, 4, '#cbd5e1'); }
      attackerRig.setAirborneLiftPx(liftPx);
      attackerRig.setLegOverride({
        phase: 'air_tuck', phaseProgress: u, acrobaticOverride: true,
        rearBootLiftPx: 6.5 * tuckEnv, frontBootLiftPx: 5.5 * tuckEnv,
        rearBootOffsetDeltaX: 4.5 * tuckEnv, frontBootOffsetDeltaX: -3.5 * tuckEnv,
      });
      const vyPxS = (4 * (1 - 2 * u) * DAGGERS_CRIT_TUCK_PEAK_LIFT_PX) / (durMs * 0.001);
      const spinVxPxS = (u < 0.5 ? 210 : -210) * facing * Math.max(0.35, tuckEnv);
      sampleSteppedMotionBlur('acrobatic', spinVxPxS, vyPxS, state.acroBlurSample);
      const torso = attackerRig.getSockets().torso;
      state.acrobaticBlur = { active: true, centerX: torso.x, centerY: torso.y, facing, spinRad: u * Math.PI * 2.4 * facing, blur: state.acroBlurSample };
    } else if (state.tuckActive) {
      state.tuckActive = false; attackerRig.setAirborneLiftPx(0); attackerRig.setLegOverride(null); state.acrobaticBlur = null;
      if (!state.tuckLandDustFired) { state.tuckLandDustFired = true; spawnGroundDustFx(pools, rng, attackerRig.getRootX(), ARENA_FLOOR_Y, 5, '#9b93a8'); }
    }
  } else if (state.tuckActive) {
    state.tuckActive = false; attackerRig.setAirborneLiftPx(0); attackerRig.setLegOverride(null); state.acrobaticBlur = null;
  }

  const sockets = attackerRig.getSockets();
  const defHb = defenderRig.getSockets().hurtbox;
  const rawAim = Math.atan2(defHb.centerY - sockets.hand_main.y, Math.max(10, (defHb.centerX - sockets.hand_main.x) * facing));
  const localAim = rawAim < -0.58 ? -0.58 : rawAim > 0.35 ? 0.35 : rawAim;
  state.aimAngleRad = localAim;
  state.weaponVisual = evaluateDaggersHandVisual(liveAction, victoryFlourishElapsedMs, ctx.weaponAngleRad, localAim);
  stepActiveDaggerProjectiles(state, facing, simDtMs, pools, rng);

  const muzzleX = sockets.hand_main.x + Math.cos(localAim) * 5 * facing;
  const muzzleY = sockets.hand_main.y + Math.sin(localAim) * 5;
  if (!isActionDaggers) return { muzzleX, muzzleY, aimAngleRad: localAim };

  const verdict = liveAction.request.verdict;
  const activeElapsed = liveAction.elapsedMs - liveAction.script.windupMs;
  if (activeElapsed < 0 || verdict === 'Backlash') return { muzzleX, muzzleY, aimAngleRad: localAim };

  if (verdict === 'Crit' && activeElapsed >= DAGGERS_CRIT_GLINT_START_ACTIVE_MS && activeElapsed < DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS) {
    state.airPullAccumMs += simDtMs;
    while (state.airPullAccumMs >= 42) { state.airPullAccumMs -= 42; spawnAirPullParticle(pools, rng, sockets.hand_main.x, sockets.hand_main.y); }
  }

  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 55) {
      state.whiffLaunched = true;
      const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
      const safeShortX = facing === 1
        ? Math.min(frontEdgeX - 24, muzzleX + (frontEdgeX - muzzleX) * 0.56)
        : Math.max(frontEdgeX + 24, muzzleX + (frontEdgeX - muzzleX) * 0.56);
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY, targetX: safeShortX, targetY: ARENA_FLOOR_Y,
        flightMs: DAGGERS_WHIFF_FLIGHT_MS, mode: 'spin', arcHeightPx: 6,
        spinOmegaRadS: DAGGERS_NORMAL_SPIN_OMEGA_RAD_S * facing, floorY: ARENA_FLOOR_Y,
      });
      const initSample = sampleBallisticProjectile(params, 0);
      const blur = createSteppedMotionBlurSample();
      sampleSteppedMotionBlur('projectile', initSample.vx, initSample.vy, blur);
      state.projectiles.push({
        hitIndex: -1, kind: 'dagger_whiff', params, isHeavyCrit: false, isCritOverdrive: false, isWhiff: true, isGraze: false, isDodged: false,
        elapsedMs: 0, arrivedHandled: false, sample: initSample, blur,
      });
    }
    return { muzzleX, muzzleY, aimAngleRad: localAim };
  }

  for (let i = 0; i < liveAction.script.hits.length; i += 1) {
    const hit = liveAction.script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveDaggerHitWindow(verdict, i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);

    const isGraze = verdict === 'Graze'; const isHeavy = win.kind === 'dagger_crit_heavy';
    const isDodged = isHitDodgedForAction(liveAction.request, i);
    const launchHand = win.hand === 'off' ? sockets.hand_off : sockets.hand_main;
    const bodyHalfW = ARCHETYPE_SPECS[defenderRig.getArchetypeId()].hurtboxHalfWidthPx;
    const frontArmorX = facing === 1
      ? Math.min(defHb.x + 2, defenderRig.getRootX() - bodyHalfW)
      : Math.max(defHb.x + defHb.width - 2, defenderRig.getRootX() + bodyHalfW);
    const targetX = isGraze && !isDodged ? frontArmorX : defHb.centerX;
    const targetY = isGraze && !isDodged
      ? Math.min(ARENA_FLOOR_Y - 7, defHb.centerY + defHb.height * 0.2)
      : defHb.centerY + (verdict === 'Crit' && i < 2 ? (i === 0 ? -4 : 3) : -1);
    const params = solveBallisticProjectileParams({
      startX: launchHand.x + 3 * facing, startY: launchHand.y, targetX, targetY,
      flightMs: win.flightMs, mode: 'spin', arcHeightPx: win.arcHeightPx,
      spinOmegaRadS: win.spinOmegaRadS * facing, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    const initSample = sampleBallisticProjectile(params, initElapsed);
    const blur = createSteppedMotionBlurSample();
    sampleSteppedMotionBlur('projectile', initSample.vx, initSample.vy, blur);
    state.projectiles.push({
      hitIndex: i, kind: win.kind, params, isHeavyCrit: isHeavy, isCritOverdrive: verdict === 'Crit',
      isWhiff: false, isGraze, isDodged, elapsedMs: initElapsed, arrivedHandled: false, sample: initSample, blur,
    });
    if (isHeavy) ctx.onTriggerRecoil('crit', DAGGERS_CRIT_HEAVY_RECOIL_IMPULSE_PX_S);
    else if (verdict === 'Normal') ctx.onTriggerRecoil('normal', DAGGERS_NORMAL_RECOIL_IMPULSE_PX_S);
  }
  return { muzzleX, muzzleY, aimAngleRad: localAim };
}

function stepActiveDaggerProjectiles(
  state: DaggersRunnerState, facing: FacingDirection, simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const p = state.projectiles[i];
    if (!p) continue;
    p.elapsedMs += simDtMs;
    if (p.isDodged && p.elapsedMs > p.params.flightMs) {
      const postSec = (p.elapsedMs - p.params.flightMs) * 0.001;
      const rawVyPass = p.params.vy0 + p.params.gravityPxS2 * p.params.flightSec;
      const vyPass = rawVyPass < -75 ? -75 : rawVyPass > 55 ? 55 : rawVyPass;
      const gPost = 95;
      p.sample.x = p.params.targetX + p.params.vx * postSec;
      p.sample.y = Math.min(ARENA_FLOOR_Y - 2, p.params.targetY + vyPass * postSec + 0.5 * gPost * postSec * postSec);
      p.sample.vx = p.params.vx;
      p.sample.vy = vyPass + gPost * postSec;
      p.sample.speedPxS = Math.hypot(p.sample.vx, p.sample.vy);
      p.sample.angleRad = p.params.initialAngleRad + p.params.spinOmegaRadS * (p.elapsedMs * 0.001);
      p.sample.progress = 1;
      p.sample.arrived = false;
      sampleSteppedMotionBlur('projectile', p.sample.vx, p.sample.vy, p.blur);
      const pastEdge = facing === 1 ? p.sample.x >= LOGICAL_ARENA_WIDTH + 24 : p.sample.x <= -24;
      if (pastEdge || p.elapsedMs >= p.params.flightMs + 1200) state.projectiles.splice(i, 1);
      continue;
    }
    sampleBallisticProjectile(p.params, p.elapsedMs, p.sample);
    sampleSteppedMotionBlur('projectile', p.sample.vx, p.sample.vy, p.blur);
    if (p.sample.arrived && !p.isDodged) {
      if (!p.arrivedHandled) {
        p.arrivedHandled = true;
        if (p.isWhiff) {
          spawnGroundDustFx(pools, rng, p.sample.x, ARENA_FLOOR_Y, 4, '#9b93a8');
          pools.spawnFloater({
            priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: p.sample.x + 2, y: ARENA_FLOOR_Y - 18, vy: -20,
            text: 'WHIFF', colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
          });
          state.groundBlades.push({ x: p.sample.x, y: ARENA_FLOOR_Y, angleRad: facing === 1 ? 1.08 : Math.PI - 1.08, elapsedMs: 0, fadeMs: DAGGERS_WHIFF_GROUND_FADE_MS });
        } else if (p.isGraze) {
          spawnDaggersGrazeArmorNickFx(state, pools, rng, p.sample.x, p.sample.y, p.sample.vx, p.sample.vy, facing);
        }
      }
      state.projectiles.splice(i, 1);
    }
  }
  for (let i = state.groundBlades.length - 1; i >= 0; i -= 1) {
    const gb = state.groundBlades[i];
    if (gb) { gb.elapsedMs += simDtMs; if (gb.elapsedMs >= gb.fadeMs) state.groundBlades.splice(i, 1); }
  }
  for (let i = state.ricochetBlades.length - 1; i >= 0; i -= 1) {
    const rb = state.ricochetBlades[i];
    if (!rb) continue;
    rb.elapsedMs += simDtMs;
    sampleDomeRicochet(rb.params, rb.elapsedMs, rb.sample);
    if (rb.sample.bounceTriggered && !rb.bounceDustFired) {
      rb.bounceDustFired = true;
      spawnGroundDustFx(pools, rng, rb.sample.x, ARENA_FLOOR_Y, 3, '#cbd5e1');
    }
    if (rb.sample.expired) state.ricochetBlades.splice(i, 1);
  }
}

export function onDaggersImpactGate(input: {
  readonly verdict: MeleeVerdict; readonly isFinalHit: boolean; readonly triggerLethalNow: boolean;
  readonly hitDodged: boolean; readonly defenderRig: SkeletonRig; readonly defenderHomeX: number;
  readonly lanePreset: LanePreset; readonly defenderWeapon: WeaponId | null;
  readonly skidTracker: DefenderSkidTracker; readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { verdict, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  if (hitDodged) return;
  const defHb = defenderRig.getSockets().hurtbox;
  if (verdict === 'Normal') {
    const colors = ['#ffffff', DAGGERS_BASE_PALETTE.bladeLitHex, DAGGERS_BASE_PALETTE.bladeMidHex, '#f2c14e'] as const;
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = 30 + rng.next() * 46;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 185 + rng.nextInt(0, 100), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: 180, dragPerSec: 2.0,
        sizePx: i % 3 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#e2e8f0',
        lightColorHex: i < 3 ? '#e2e8f0' : null, lightRadiusPx: 5, lightIntensity: 0.32, glowBands: 2,
      });
    }
    return;
  }
  if (verdict === 'Crit' && !isFinalHit) {
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = 32 + rng.next() * 42;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 165 + rng.nextInt(0, 85), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'pixel', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: 160, dragPerSec: 2.0,
        sizePx: 1, colorHex: i % 2 === 0 ? '#ffffff' : '#48d6ff', lightColorHex: '#29b6f6', lightRadiusPx: 5, lightIntensity: 0.32, glowBands: 2,
      });
    }
    return;
  }
  if (verdict === 'Crit' && isFinalHit) {
    const colors = ['#ffffff', '#48d6ff', DAGGERS_CRIT_OUTLINE_HEX, '#f2c14e', DAGGERS_BASE_PALETTE.bladeLitHex] as const;
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = 34 + rng.next() * 54;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 205 + rng.nextInt(0, 110), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 18, gravityPxPerSec2: 190, dragPerSec: 1.9,
        sizePx: i % 3 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#ffffff',
        lightColorHex: i < 5 ? '#29b6f6' : null, lightRadiusPx: 6, lightIntensity: 0.36, glowBands: 2,
      });
    }
    if (!triggerLethalNow) {
      const impulse = input.lanePreset === 'portrait' ? DAGGERS_CRIT_PORTRAIT_SKID_IMPULSE : DAGGERS_CRIT_DESKTOP_SKID_IMPULSE;
      triggerDefenderCoulombSkid(input.skidTracker, defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, impulse);
    }
  }
}

export function buildDaggersSceneSnapshot(state: DaggersRunnerState): DaggersSceneSnapshot {
  const projectiles: DaggersProjectileVisual[] = state.projectiles.map((p) => ({
    kind: p.kind, x: p.sample.x, y: p.sample.y, vx: p.sample.vx, vy: p.sample.vy,
    angleRad: p.sample.angleRad, progress: p.sample.progress,
    isHeavyCrit: p.isHeavyCrit, isCritOverdrive: p.isCritOverdrive, blur: p.blur,
  }));
  const groundBlades: DaggersGroundBladeVisual[] = state.groundBlades.map((gb) => {
    const u = clamp01(gb.elapsedMs / Math.max(1, gb.fadeMs));
    return {
      x: gb.x, y: gb.y, angleRad: gb.angleRad,
      alpha: u < 0.45 ? 1 : clamp01(1 - (u - 0.45) / 0.55),
      quiverRad: Math.sin(u * Math.PI * 5) * 0.08 * (1 - u),
    };
  });
  const ricochetBlades: DaggersRicochetBladeVisual[] = state.ricochetBlades.map((rb) => ({
    x: rb.sample.x, y: rb.sample.y, angleRad: rb.sample.angleRad, alpha: rb.sample.alpha,
    isCritOverdrive: rb.isCritOverdrive, isHeavyCrit: rb.isHeavyCrit,
  }));
  return { weapon: state.weaponVisual, projectiles, groundBlades, ricochetBlades, acrobaticBlur: state.acrobaticBlur };
}
