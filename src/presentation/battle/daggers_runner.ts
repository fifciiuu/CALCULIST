import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import type { SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  type DomeRicochetParams, type DomeRicochetSample,
  sampleBallisticProjectile, sampleDomeRicochet, solveBallisticProjectileParams, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type SteppedMotionBlurSample, createSteppedMotionBlurSample, sampleSteppedMotionBlur,
} from '../physics/secondary_springs.ts';
import {
  DAGGERS_CRIT_TUCK_END_MS, DAGGERS_IDLE_OFF_ANGLE_RAD,
} from '../render/clips/daggers_clips.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import {
  DAGGERS_BASE_PALETTE, DAGGERS_CRIT_OUTLINE_HEX, DAGGERS_FLOURISH_CROSS_MS,
  DAGGERS_FLOURISH_TOSS_END_MS, DAGGERS_FLOURISH_TOSS_START_MS, DAGGERS_SUMMON_CONDENSE_MS,
  type DaggerProjectileKind, type DaggersAcrobaticBlurVisual, type DaggersGroundBladeVisual,
  type DaggersProjectileVisual, type DaggersRicochetBladeVisual, type DaggersSceneSnapshot,
  type DaggersWeaponVisual, type DaggersWhipArcVisual,
} from '../render/daggers_fx.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import { stepUnalteredDodgedBallistic } from './ballistic_dodge.ts';
import { computeBacklashFloaterY, spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

export const DAGGERS_NORMAL_FLIGHT_MS = 220;
export const DAGGERS_CRIT_FAN_FLIGHT_MS = 210;
export const DAGGERS_CRIT_HEAVY_FLIGHT_MS = 240;
export const DAGGERS_GRAZE_FLIGHT_MS = 190;
export const DAGGERS_WHIFF_FLIGHT_MS = 230;
export const DAGGERS_WHIFF_GROUND_FADE_MS = 220;
export const DAGGERS_CRIT_TUCK_PEAK_LIFT_PX = 13.0;
export const DAGGERS_CRIT_DASH_START_MS = 140;
export const DAGGERS_CRIT_DASH_PEAK_MS = 480;
export const DAGGERS_CRIT_DASH_DESKTOP_PX = 16.0;
export const DAGGERS_CRIT_DASH_PORTRAIT_PX = 10.0;
export const DAGGERS_WHIP_ARC_DURATION_MS = 125;
export const DAGGERS_NORMAL_RECOIL_IMPULSE_PX_S = 36;
export const DAGGERS_CRIT_HEAVY_RECOIL_IMPULSE_PX_S = 44;
export const DAGGERS_CRIT_DESKTOP_SKID_IMPULSE = 128;
export const DAGGERS_CRIT_PORTRAIT_SKID_IMPULSE = 90;
export const DAGGERS_CRIT_GLINT_START_ACTIVE_MS = 960;
export const DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS = 1370;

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
  whipArcElapsedMs: number; whipArcCenterX: number; whipArcCenterY: number; whipArcStartRad: number; whipArcEndRad: number; whipArcRadiusPx: number; whipArcCrit: boolean;
  readonly launchedHits: Set<number>; readonly projectiles: ActiveDaggerProjectile[];
  readonly groundBlades: ActiveGroundBlade[]; readonly ricochetBlades: ActiveRicochetBlade[];
  readonly acroBlurSample: SteppedMotionBlurSample; acrobaticBlur: DaggersAcrobaticBlurVisual | null;
  whipArc: DaggersWhipArcVisual | null;
  weaponVisual: DaggersWeaponVisual | null;
}
export interface DaggersStepContext {
  readonly state: DaggersRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly weaponAngleRad: number; readonly simDtMs: number; readonly victoryFlourishElapsedMs: number;
  readonly whiffDistanceT?: number | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function createDaggersRunnerState(): DaggersRunnerState {
  return {
    aimAngleRad: 0, whiffLaunched: false, tuckActive: false, tuckLandDustFired: false, airPullAccumMs: 0,
    whipArcElapsedMs: -1, whipArcCenterX: 0, whipArcCenterY: 0, whipArcStartRad: 0, whipArcEndRad: 0, whipArcRadiusPx: 14, whipArcCrit: false,
    launchedHits: new Set<number>(), projectiles: [], groundBlades: [], ricochetBlades: [],
    acroBlurSample: createSteppedMotionBlurSample(), acrobaticBlur: null, whipArc: null, weaponVisual: null,
  };
}

export function clearDaggersRunnerState(state: DaggersRunnerState): void {
  state.aimAngleRad = 0; state.whiffLaunched = false; state.tuckActive = false;
  state.tuckLandDustFired = false; state.airPullAccumMs = 0; state.whipArcElapsedMs = -1;
  state.launchedHits.clear(); state.projectiles.length = 0; state.groundBlades.length = 0;
  state.ricochetBlades.length = 0; state.acrobaticBlur = null; state.whipArc = null; state.weaponVisual = null;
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
  readonly arcHeightPx: number; readonly hand: 'main' | 'off';
} | null {
  if (verdict === 'Normal') {
    const flight = Math.min(DAGGERS_NORMAL_FLIGHT_MS, Math.max(110, hit.t - 50));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'dagger_normal', arcHeightPx: 2.5, hand: 'main' };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(DAGGERS_GRAZE_FLIGHT_MS, Math.max(90, hit.t - 40));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'dagger_graze', arcHeightPx: 1.6, hand: 'main' };
  }
  if (verdict === 'Crit') {
    if (hitIndex === 0) return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_FAN_FLIGHT_MS), flightMs: DAGGERS_CRIT_FAN_FLIGHT_MS, kind: 'dagger_crit_fan', arcHeightPx: 1.8, hand: 'off' };
    if (hitIndex === 1) return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_FAN_FLIGHT_MS), flightMs: DAGGERS_CRIT_FAN_FLIGHT_MS, kind: 'dagger_crit_fan', arcHeightPx: 1.8, hand: 'main' };
    return { launchActiveMs: Math.max(0, hit.t - DAGGERS_CRIT_HEAVY_FLIGHT_MS), flightMs: DAGGERS_CRIT_HEAVY_FLIGHT_MS, kind: 'dagger_crit_heavy', arcHeightPx: 2.0, hand: 'main' };
  }
  return null;
}

function evaluateDaggersHandVisual(
  liveAction: LiveActionState | null, victoryFlourishElapsedMs: number, weaponAngleRad: number, aimAngleRad: number,
  liveOffForearmRad: number,
): DaggersWeaponVisual {
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp01(t);
  if (victoryFlourishElapsedMs >= 0) {
    const inToss = victoryFlourishElapsedMs >= DAGGERS_FLOURISH_TOSS_START_MS && victoryFlourishElapsedMs < DAGGERS_FLOURISH_TOSS_END_MS;
    const postCatch = victoryFlourishElapsedMs >= DAGGERS_FLOURISH_TOSS_END_MS;
    const crossBlend = victoryFlourishElapsedMs < DAGGERS_FLOURISH_CROSS_MS - 35
      ? 0
      : victoryFlourishElapsedMs <= DAGGERS_FLOURISH_CROSS_MS + 310
        ? clamp01((victoryFlourishElapsedMs - (DAGGERS_FLOURISH_CROSS_MS - 35)) / 45)
        : clamp01(1 - (victoryFlourishElapsedMs - (DAGGERS_FLOURISH_CROSS_MS + 310)) / 180);
    return {
      mainVisible: !inToss, offVisible: true,
      mainAngleRad: lerp(weaponAngleRad, Math.PI - 0.74, crossBlend),
      offAngleRad: lerp(DAGGERS_IDLE_OFF_ANGLE_RAD, 0.74, crossBlend),
      mainReverseGrip: postCatch && victoryFlourishElapsedMs < 1500, offReverseGrip: crossBlend < 0.5,
      mainSummonProgress: 1, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  if (!liveAction || liveAction.request.weaponId !== 'throwing_daggers') {
    return {
      mainVisible: true, offVisible: true, mainAngleRad: weaponAngleRad, offAngleRad: DAGGERS_IDLE_OFF_ANGLE_RAD,
      mainReverseGrip: false, offReverseGrip: true, mainSummonProgress: 1, offSummonProgress: 1,
      mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  const verdict = liveAction.request.verdict;
  const elapsed = liveAction.elapsedMs;
  const activeElapsed = elapsed - liveAction.script.windupMs;

  if (verdict === 'Normal' || verdict === 'Graze' || verdict === 'Whiff') {
    const releaseMs = liveAction.script.windupMs + (verdict === 'Normal' ? 60 : verdict === 'Graze' ? 50 : 55);
    const rematStart = releaseMs + 390;
    const mainSummon = elapsed < releaseMs
      ? 1
      : elapsed < rematStart ? 0 : clamp01((elapsed - rematStart) / DAGGERS_SUMMON_CONDENSE_MS);
    return {
      mainVisible: mainSummon > 0.02, offVisible: true,
      mainAngleRad: weaponAngleRad,
      offAngleRad: DAGGERS_IDLE_OFF_ANGLE_RAD, mainReverseGrip: false, offReverseGrip: true,
      mainSummonProgress: mainSummon, offSummonProgress: 1,
      mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }
  if (verdict === 'Backlash') {
    return {
      mainVisible: true, offVisible: true, mainAngleRad: weaponAngleRad, offAngleRad: DAGGERS_IDLE_OFF_ANGLE_RAD,
      mainReverseGrip: false, offReverseGrip: true, mainSummonProgress: 1, offSummonProgress: 1,
      mainIsHeavyCrit: false, isCritOverdrive: false, heavyGlintProgress: 0,
    };
  }

  const offReleased = activeElapsed >= 110 && activeElapsed < 1100;
  const offSummon = activeElapsed < 110
    ? 1
    : activeElapsed >= 1100 ? clamp01((activeElapsed - 1100) / DAGGERS_SUMMON_CONDENSE_MS) : 0;

  let mainVisible = true; let mainSummon = 1; let mainIsHeavyCrit = false; let heavyGlintProgress = 0;
  if (activeElapsed < 500) {
    mainSummon = 1; mainVisible = true;
  } else if (activeElapsed < 790) {
    mainVisible = false; mainSummon = 0;
  } else if (activeElapsed < DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS) {
    mainIsHeavyCrit = true; mainSummon = clamp01((activeElapsed - 790) / DAGGERS_SUMMON_CONDENSE_MS); mainVisible = mainSummon > 0.02;
    if (activeElapsed >= DAGGERS_CRIT_GLINT_START_ACTIVE_MS) {
      heavyGlintProgress = clamp01((activeElapsed - DAGGERS_CRIT_GLINT_START_ACTIVE_MS) / (DAGGERS_CRIT_HEAVY_RELEASE_ACTIVE_MS - DAGGERS_CRIT_GLINT_START_ACTIVE_MS));
    }
  } else if (activeElapsed < 2050) {
    mainVisible = false; mainSummon = 0;
  } else {
    mainSummon = clamp01((activeElapsed - 2050) / DAGGERS_SUMMON_CONDENSE_MS); mainVisible = mainSummon > 0.02;
  }
  const offWhipPhase = elapsed >= 140 && activeElapsed < 110;
  const offAimPhase = activeElapsed >= 780 && activeElapsed < 1460;
  const offReturnT = activeElapsed >= 1460 ? clamp01((activeElapsed - 1460) / 520) : 0;
  return {
    mainVisible, offVisible: !offReleased && offSummon > 0.02,
    mainAngleRad: weaponAngleRad,
    offAngleRad: offWhipPhase ? liveOffForearmRad : offAimPhase ? aimAngleRad : lerp(0.86, DAGGERS_IDLE_OFF_ANGLE_RAD, offReturnT),
    mainReverseGrip: false, offReverseGrip: !offWhipPhase && !offAimPhase,
    mainSummonProgress: mainSummon, offSummonProgress: offSummon, mainIsHeavyCrit, isCritOverdrive: true, heavyGlintProgress,
  };
}

function shiftRigRootWithIk(rig: SkeletonRig, nextRootX: number): void {
  const dx = nextRootX - rig.getRootX();
  if (Math.abs(dx) <= 1e-6) return;
  rig.setRootX(nextRootX);
  const ik = rig.getIKOverride();
  if (!ik) return;
  rig.setIKOverride({
    ...ik,
    handMain: ik.handMain ? { ...ik.handMain, worldX: ik.handMain.worldX + dx } : null,
    handOff: ik.handOff ? { ...ik.handOff, worldX: ik.handOff.worldX + dx } : null,
  });
}

export function stepDaggersRunner(ctx: DaggersStepContext): { readonly muzzleX: number; readonly muzzleY: number; readonly aimAngleRad: number } {
  const { state, liveAction, attackerRig, defenderRig, simDtMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  const isActionDaggers = liveAction !== null && liveAction.request.weaponId === 'throwing_daggers';
  const facing = attackerRig.getFacing();
  if (isActionDaggers && liveAction.clipSlot === 'heresy_crit') {
    stepActiveDaggerProjectiles(state, facing, simDtMs, pools, rng);
    const s = attackerRig.getSockets(); const hb = defenderRig.getSockets().hurtbox;
    const raw = Math.atan2(hb.centerY - s.hand_main.y, Math.max(10, (hb.centerX - s.hand_main.x) * facing));
    const localAim = raw < -0.58 ? -0.58 : raw > 0.35 ? 0.35 : raw;
    return { muzzleX: s.hand_main.x + Math.cos(localAim) * 5 * facing, muzzleY: s.hand_main.y + Math.sin(localAim) * 5, aimAngleRad: localAim };
  }

  // Nimble forward dash-hop (+16px Desktop / +10px Portrait) -> agile tucked back-vault to heroHomeX on Crit Hits 1-2
  if (isActionDaggers && liveAction.request.verdict === 'Crit') {
    const t = liveAction.elapsedMs;
    const baseHomeX = attackerRig.getRootX();
    const isPortraitLane = Math.abs(defenderRig.getRootX() - baseHomeX) < 210;
    const dashSpanPx = isPortraitLane ? DAGGERS_CRIT_DASH_PORTRAIT_PX : DAGGERS_CRIT_DASH_DESKTOP_PX;
    if (t >= DAGGERS_CRIT_DASH_START_MS && t <= DAGGERS_CRIT_TUCK_END_MS) {
      if (!state.tuckActive) { state.tuckActive = true; spawnGroundDustFx(pools, rng, baseHomeX, ARENA_FLOOR_Y, 4, '#cbd5e1'); }
      if (t < DAGGERS_CRIT_DASH_PEAK_MS) {
        const du = clamp01((t - DAGGERS_CRIT_DASH_START_MS) / (DAGGERS_CRIT_DASH_PEAK_MS - DAGGERS_CRIT_DASH_START_MS));
        const forwardX = dashSpanPx * (1 - Math.pow(1 - du, 3));
        const hopLift = 4 * du * (1 - du) * 5.2;
        const hopEnv = Math.sin(du * Math.PI);
        shiftRigRootWithIk(attackerRig, baseHomeX + forwardX * facing);
        attackerRig.setAirborneLiftPx(hopLift);
        attackerRig.setLegOverride({
          phase: 'air_tuck', phaseProgress: du, acrobaticOverride: true,
          rearBootLiftPx: 3.8 * hopEnv, frontBootLiftPx: 4.5 * hopEnv,
          rearBootOffsetDeltaX: -4.0 * du, frontBootOffsetDeltaX: 4.2 * du,
        });
        const vxPxS = 185 * facing * Math.max(0.35, 1 - du * 0.55);
        sampleSteppedMotionBlur('acrobatic', vxPxS, 0, state.acroBlurSample);
        const torso = attackerRig.getSockets().torso;
        state.acrobaticBlur = { active: true, centerX: torso.x, centerY: torso.y, facing, spinRad: facing === 1 ? 0 : Math.PI, blur: state.acroBlurSample };
      } else {
        const durMs = DAGGERS_CRIT_TUCK_END_MS - DAGGERS_CRIT_DASH_PEAK_MS;
        const u = clamp01((t - DAGGERS_CRIT_DASH_PEAK_MS) / durMs);
        const backEase = u * u * (3 - 2 * u);
        const offsetX = dashSpanPx * (1 - backEase);
        const liftPx = 4 * u * (1 - u) * DAGGERS_CRIT_TUCK_PEAK_LIFT_PX;
        const tuckEnv = Math.sin(u * Math.PI);
        shiftRigRootWithIk(attackerRig, baseHomeX + offsetX * facing);
        attackerRig.setAirborneLiftPx(liftPx);
        attackerRig.setLegOverride({
          phase: 'air_tuck', phaseProgress: u, acrobaticOverride: true,
          rearBootLiftPx: 4.8 * tuckEnv, frontBootLiftPx: 9.2 * tuckEnv,
          rearBootOffsetDeltaX: 3.2 * tuckEnv, frontBootOffsetDeltaX: -5.4 * tuckEnv,
        });
        const vyPxS = (-4 * (1 - 2 * u) * DAGGERS_CRIT_TUCK_PEAK_LIFT_PX) / (durMs * 0.001);
        const vaultVxPxS = -175 * facing * Math.max(0.4, tuckEnv);
        sampleSteppedMotionBlur('acrobatic', vaultVxPxS, vyPxS, state.acroBlurSample);
        const torso = attackerRig.getSockets().torso;
        state.acrobaticBlur = { active: true, centerX: torso.x, centerY: torso.y, facing, spinRad: Math.atan2(vyPxS, vaultVxPxS), blur: state.acroBlurSample };
      }
    } else if (state.tuckActive) {
      state.tuckActive = false; attackerRig.setAirborneLiftPx(0); attackerRig.setLegOverride(null); state.acrobaticBlur = null;
      if (!state.tuckLandDustFired) { state.tuckLandDustFired = true; spawnGroundDustFx(pools, rng, baseHomeX, ARENA_FLOOR_Y, 6, '#9b93a8'); }
    }
  } else if (state.tuckActive) {
    state.tuckActive = false; attackerRig.setAirborneLiftPx(0); attackerRig.setLegOverride(null); state.acrobaticBlur = null;
  }

  const sockets = attackerRig.getSockets();
  const defHb = defenderRig.getSockets().hurtbox;
  const rawAim = Math.atan2(defHb.centerY - sockets.hand_main.y, Math.max(10, (defHb.centerX - sockets.hand_main.x) * facing));
  const localAim = rawAim < -0.58 ? -0.58 : rawAim > 0.35 ? 0.35 : rawAim;
  state.aimAngleRad = localAim;
  const backArm = attackerRig.getSolvedFrame().backArmLocal;
  const liveOffForearmRad = Math.atan2(backArm.handY - backArm.elbowY, backArm.handX - backArm.elbowX);
  state.weaponVisual = evaluateDaggersHandVisual(liveAction, victoryFlourishElapsedMs, ctx.weaponAngleRad, localAim, liveOffForearmRad);
  if (state.whipArcElapsedMs >= 0) {
    state.whipArcElapsedMs += simDtMs;
    if (state.whipArcElapsedMs >= DAGGERS_WHIP_ARC_DURATION_MS) {
      state.whipArcElapsedMs = -1; state.whipArc = null;
    } else {
      state.whipArc = {
        active: true, centerX: state.whipArcCenterX, centerY: state.whipArcCenterY,
        radiusPx: state.whipArcRadiusPx, startAngleRad: state.whipArcStartRad, endAngleRad: state.whipArcEndRad,
        progress: clamp01(state.whipArcElapsedMs / DAGGERS_WHIP_ARC_DURATION_MS), isCritOverdrive: state.whipArcCrit,
      };
    }
  }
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
      const whiffT = ctx.whiffDistanceT ?? 0.7;
      const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
      const rawWhiffX = muzzleX + (defHb.centerX - muzzleX) * whiffT;
      const safeShortX = facing === 1 ? Math.min(frontEdgeX - 24, rawWhiffX) : Math.max(frontEdgeX + 24, rawWhiffX);
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY, targetX: safeShortX, targetY: ARENA_FLOOR_Y,
        flightMs: DAGGERS_WHIFF_FLIGHT_MS, mode: 'tangent', arcHeightPx: 8, floorY: ARENA_FLOOR_Y,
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
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: win.arcHeightPx, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    const initSample = sampleBallisticProjectile(params, initElapsed);
    const blur = createSteppedMotionBlurSample();
    sampleSteppedMotionBlur('projectile', initSample.vx, initSample.vy, blur);
    state.projectiles.push({
      hitIndex: i, kind: win.kind, params, isHeavyCrit: isHeavy, isCritOverdrive: verdict === 'Crit',
      isWhiff: false, isGraze, isDodged, elapsedMs: initElapsed, arrivedHandled: false, sample: initSample, blur,
    });
    const isCrossFlick = win.hand === 'off';
    const shPos = attackerRig.getSockets().torso;
    state.whipArcElapsedMs = 0;
    state.whipArcCenterX = shPos.x + (isCrossFlick ? 4 : 3) * facing;
    state.whipArcCenterY = shPos.y - (isCrossFlick ? 1 : 2);
    state.whipArcRadiusPx = isHeavy ? 14.0 : 12.5;
    state.whipArcStartRad = facing === 1 ? (isCrossFlick ? 0.92 : -1.85) : (isCrossFlick ? Math.PI - 0.92 : Math.PI + 1.85);
    state.whipArcEndRad = facing === 1 ? (isCrossFlick ? -0.54 : 0.48) : (isCrossFlick ? Math.PI + 0.54 : Math.PI - 0.48);
    state.whipArcCrit = verdict === 'Crit';
    state.whipArc = {
      active: true, centerX: state.whipArcCenterX, centerY: state.whipArcCenterY,
      radiusPx: state.whipArcRadiusPx, startAngleRad: state.whipArcStartRad, endAngleRad: state.whipArcEndRad,
      progress: 0, isCritOverdrive: verdict === 'Crit',
    };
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
      const res = stepUnalteredDodgedBallistic(p.params, p.elapsedMs, facing, p.sample);
      sampleSteppedMotionBlur('projectile', p.sample.vx, p.sample.vy, p.blur);
      if (res.hitFloor) {
        spawnGroundDustFx(pools, rng, res.floorX, ARENA_FLOOR_Y, 3, '#cbd5e1');
        const embedAng = facing === 1 ? Math.max(0.56, res.floorEntryAngleRad) : Math.min(Math.PI - 0.56, res.floorEntryAngleRad);
        state.groundBlades.push({
          x: res.floorX,
          y: ARENA_FLOOR_Y,
          angleRad: embedAng,
          elapsedMs: 0,
          fadeMs: DAGGERS_WHIFF_GROUND_FADE_MS,
        });
        state.projectiles.splice(i, 1);
      } else if (res.offScreen) {
        state.projectiles.splice(i, 1);
      }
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
          const whiffAng = facing === 1 ? Math.max(0.62, p.sample.angleRad) : Math.min(Math.PI - 0.62, p.sample.angleRad);
          state.groundBlades.push({ x: p.sample.x, y: ARENA_FLOOR_Y, angleRad: whiffAng, elapsedMs: 0, fadeMs: DAGGERS_WHIFF_GROUND_FADE_MS });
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
  return { weapon: state.weaponVisual, projectiles, groundBlades, ricochetBlades, acrobaticBlur: state.acrobaticBlur, whipArc: state.whipArc };
}
