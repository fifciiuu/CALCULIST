import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type PinnedShaftTwangSample, samplePinnedShaftTwang } from '../physics/contact_solver.ts';
import type { SurfaceMaterialId } from '../physics/physics_types.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  type BowStringReleaseSample, type BowTensionState,
  type DomeRicochetParams, type DomeRicochetSample,
  sampleBallisticProjectile, sampleBowStringRelease, sampleDomeRicochet,
  solveBallisticProjectileParams, solveBowTensionState, solveDomeRicochetParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type SteppedMotionBlurSample, createSteppedMotionBlurSample, sampleSteppedMotionBlur,
} from '../physics/secondary_springs.ts';
import {
  BOW_BASE_PALETTE, BOW_BRACE_OFFSET_PX, BOW_CRIT_OUTLINE_HEX, BOW_FLOURISH_PLUCK_MS,
  BOW_HALF_SPAN_PX, BOW_LIMB_FLEX_K_PX, BOW_SUMMON_CONDENSE_MS,
  type BowArrowKind, type BowArrowVisual, type BowPinnedArrowVisual, type BowRicochetArrowVisual,
  type BowSceneSnapshot, type BowStuckGroundArrowVisual, type BowWeaponVisual,
} from '../render/bow_fx.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import { stepUnalteredDodgedBallistic } from './ballistic_dodge.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import { computeBacklashFloaterY, spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

export const BOW_NORMAL_FLIGHT_MS = 220;
export const BOW_CRIT_RAPID_FLIGHT_MS = 260;
export const BOW_CRIT_HEAVY_FLIGHT_MS = 320;
export const BOW_GRAZE_FLIGHT_MS = 200;
export const BOW_WHIFF_FLIGHT_MS = 340;
export const BOW_WHIFF_GROUND_FADE_MS = 230;
export const BOW_PIN_TWANG_DURATION_MS = 200;
export const BOW_PIN_TWANG_AMPLITUDE_RAD = 0.2;
export const BOW_PIN_TWANG_DAMPING_RATIO = 0.08;
export const BOW_PIN_TWANG_FREQ_RAD_S = 98;
export const BOW_NORMAL_RECOIL_IMPULSE_PX_S = 44;
export const BOW_CRIT_HEAVY_RECOIL_IMPULSE_PX_S = 58;
export const BOW_CRIT_DESKTOP_SKID_IMPULSE = 128;
export const BOW_CRIT_PORTRAIT_SKID_IMPULSE = 90;
export const BOW_CRIT_GLINT_START_ACTIVE_MS = 1040;
export const BOW_CRIT_HEAVY_RELEASE_ACTIVE_MS = 1460;
export const BOW_FULL_DRAW_PX = 15.5;
export const BOW_STRING_HOOK_RADIUS_PX = 4.6;

interface ActiveBowArrow {
  readonly hitIndex: number; readonly kind: BowArrowKind; readonly params: BallisticProjectileParams;
  readonly isHeavyCrit: boolean; readonly isCritOverdrive: boolean; readonly isWhiff: boolean;
  readonly isGraze: boolean; readonly isDodged: boolean;
  elapsedMs: number; arrivedHandled: boolean; readonly sample: BallisticProjectileSample; readonly blur: SteppedMotionBlurSample;
}
interface ActivePinnedArrow {
  readonly offsetFromTorsoX: number; readonly offsetFromTorsoY: number; readonly baseAngleRad: number;
  readonly isHeavyCrit: boolean; elapsedMs: number; readonly durationMs: number;
  prevAngleOffsetRad: number; worldX: number; worldY: number;
  readonly twang: PinnedShaftTwangSample; readonly blur: SteppedMotionBlurSample;
}
interface ActiveGroundArrow {
  readonly x: number; readonly y: number; readonly angleRad: number; elapsedMs: number; readonly fadeMs: number;
  readonly isHeavyCrit: boolean; readonly isCritOverdrive: boolean;
}
interface ActiveRicochetArrow {
  readonly params: DomeRicochetParams; readonly isCritOverdrive: boolean; readonly isHeavyCrit: boolean;
  readonly spinScale: number; elapsedMs: number; bounceDustFired: boolean; readonly sample: DomeRicochetSample;
}

export interface BowRunnerState {
  aimAngleRad: number; draw: number; drawPx: number; stringHooked: boolean; summonProgress: number; nockedArrowVisible: boolean;
  isCritOverdrive: boolean; isHeavyCritArrow: boolean; broadheadGlintProgress: number;
  releaseElapsedMs: number; releaseDraw: number; releaseSnapped: boolean;
  airPullAccumMs: number; whiffLaunched: boolean; lastCritHeavyAngleRad: number;
  readonly launchedHits: Set<number>; readonly tension: BowTensionState; readonly releaseSample: BowStringReleaseSample;
  readonly arrows: ActiveBowArrow[]; pinnedArrow: ActivePinnedArrow | null;
  readonly groundArrows: ActiveGroundArrow[]; readonly ricochetArrows: ActiveRicochetArrow[];
  weaponVisual: BowWeaponVisual | null;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function createBowRunnerState(): BowRunnerState {
  return {
    aimAngleRad: 0, draw: 0, drawPx: 0, stringHooked: false, summonProgress: 0, nockedArrowVisible: false,
    isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0,
    releaseElapsedMs: -1, releaseDraw: 0, releaseSnapped: false,
    airPullAccumMs: 0, whiffLaunched: false, lastCritHeavyAngleRad: 0.14,
    launchedHits: new Set<number>(),
    tension: {
      drawClamped: 0, limbFlexPx: 0, upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0,
      nockX: 0, nockY: 0, upperStringLenPx: 0, lowerStringLenPx: 0, stringHalfAngleRad: 0,
    },
    releaseSample: {
      active: false, isSnapped: false, standingWaveOffsetPx: 0, envelopePx: 0, harmonicRad: 0,
      upperCurlProgress: 0, lowerCurlProgress: 0,
      upperDetachedEndOffsetX: 0, upperDetachedEndOffsetY: 0,
      lowerDetachedEndOffsetX: 0, lowerDetachedEndOffsetY: 0, durationMs: 260,
    },
    arrows: [], pinnedArrow: null, groundArrows: [], ricochetArrows: [], weaponVisual: null,
  };
}

export function clearBowRunnerState(state: BowRunnerState): void {
  state.aimAngleRad = 0; state.draw = 0; state.drawPx = 0; state.stringHooked = false; state.summonProgress = 0; state.nockedArrowVisible = false;
  state.isCritOverdrive = false; state.isHeavyCritArrow = false; state.broadheadGlintProgress = 0;
  state.releaseElapsedMs = -1; state.releaseDraw = 0; state.releaseSnapped = false;
  state.airPullAccumMs = 0; state.whiffLaunched = false; state.lastCritHeavyAngleRad = 0.14;
  state.launchedHits.clear(); state.arrows.length = 0; state.pinnedArrow = null;
  state.groundArrows.length = 0; state.ricochetArrows.length = 0; state.weaponVisual = null;
}

export function triggerBowDomeRicochet(
  state: BowRunnerState,
  input: {
    readonly impactX: number; readonly impactY: number; readonly incomingVx: number; readonly incomingVy: number;
    readonly normalX: number; readonly normalY: number; readonly surfaceId?: SurfaceMaterialId | undefined;
    readonly impactSeed?: number | undefined; readonly isCritOverdrive?: boolean | undefined;
    readonly isHeavyCrit?: boolean | undefined; readonly fadeDurationMs?: number | undefined;
    readonly spinScale?: number | undefined;
  },
): DomeRicochetParams {
  const params = solveDomeRicochetParams({
    projectileKind: 'arrow', impactX: input.impactX, impactY: input.impactY,
    incomingVx: input.incomingVx, incomingVy: input.incomingVy, normalX: input.normalX, normalY: input.normalY,
    surfaceId: input.surfaceId ?? 'ashlar_stone', impactSeed: input.impactSeed ?? 29,
    fadeDurationMs: input.fadeDurationMs, floorY: ARENA_FLOOR_Y,
  });
  state.ricochetArrows.push({
    params, isCritOverdrive: input.isCritOverdrive === true, isHeavyCrit: input.isHeavyCrit === true,
    spinScale: input.spinScale ?? 1, elapsedMs: 0, bounceDustFired: false, sample: sampleDomeRicochet(params, 0),
  });
  return params;
}

export function spawnBowBacklashForearmSnapFx(
  state: BowRunnerState, pools: RenderPools, rng: SeededRng, attackerRig: SkeletonRig, damage: number,
): void {
  const sockets = attackerRig.getSockets();
  const frame = attackerRig.getSolvedFrame();
  const facing = attackerRig.getFacing();
  const elbowX = attackerRig.getRootX() + frame.backArmLocal.elbowX * facing;
  const elbowY = attackerRig.getFloorY() + frame.backArmLocal.elbowY;
  const snapX = elbowX * 0.42 + sockets.hand_off.x * 0.58;
  const snapY = elbowY * 0.42 + sockets.hand_off.y * 0.58;
  state.releaseElapsedMs = 12; state.releaseDraw = 1.0; state.releaseSnapped = false;
  sampleBowStringRelease(12, 1.0, false, state.releaseSample);

  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 185, layer: 'front', shape: 'ring',
    x: snapX, y: snapY, vx: 0, vy: 0, sizePx: 7, colorHex: '#e03c4b',
    lightColorHex: '#dc2626', lightRadiusPx: 12, lightIntensity: 0.54, glowBands: 2,
  });
  const colors = ['#e03c4b', '#dc2626', '#fbbf24', '#ffffff', '#e8e1d5'] as const;
  for (let i = 0; i < 14; i += 1) {
    const ang = (i / 14) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = 28 + rng.next() * 48;
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH,
      maxLifeMs: 185 + rng.nextInt(0, 115), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'shard', x: snapX, y: snapY,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16,
      gravityPxPerSec2: 145, dragPerSec: 2.3, sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: colors[i % colors.length] ?? '#e03c4b',
      lightColorHex: i % 2 === 0 ? '#dc2626' : '#fbbf24', lightRadiusPx: 5, lightIntensity: 0.32, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760,
    x: attackerRig.getRootX(), y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function spawnBowPinnedSplinterFx(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  const colors = ['#ffffff', '#48d6ff', BOW_CRIT_OUTLINE_HEX, BOW_BASE_PALETTE.woodLitHex, '#e5e7eb'] as const;
  for (let i = 0; i < 11; i += 1) {
    const ang = (i / 11) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 28 + rng.next() * 48;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 180 + rng.nextInt(0, 100), layer: 'front',
      shape: i % 2 === 0 ? 'shard' : 'spark_line', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20, gravityPxPerSec2: 190, dragPerSec: 1.8,
      sizePx: i % 3 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#e5e7eb',
      lightColorHex: i < 4 ? '#29b6f6' : null, lightRadiusPx: 5, lightIntensity: 0.3, glowBands: 2,
    });
  }
}

function spawnBowGrazeArmorSparks(
  state: BowRunnerState, pools: RenderPools, rng: SeededRng,
  x: number, y: number, vx: number, vy: number, facing: FacingDirection,
): void {
  const colors = ['#ffffff', '#f2c14e', '#e5e7eb', '#d97706'] as const;
  for (let i = 0; i < 5; i += 1) {
    const ang = (facing === 1 ? Math.PI : 0) + (rng.next() - 0.5) * 1.1;
    const spd = 18 + rng.next() * 26;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 135 + rng.nextInt(0, 65), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, gravityPxPerSec2: 190, dragPerSec: 2.3,
      sizePx: 1, colorHex: colors[i % colors.length] ?? '#f2c14e',
      lightColorHex: i < 2 ? '#f2c14e' : null, lightRadiusPx: 4, lightIntensity: 0.22, glowBands: 2,
    });
  }
  // Controlled glancing deflection down to stone (zero cartoon pinball bounce)
  triggerBowDomeRicochet(state, {
    impactX: x, impactY: y, incomingVx: vx * 0.16, incomingVy: Math.max(22, vy * 0.4),
    normalX: -facing * 0.86, normalY: 0.5, surfaceId: 'ashlar_stone', impactSeed: 41,
    fadeDurationMs: 185, spinScale: 0.45,
  });
}

function resolveBowHitWindow(
  verdict: MeleeVerdict, hitIndex: number, hit: ActionHit,
): { readonly launchActiveMs: number; readonly flightMs: number; readonly kind: BowArrowKind; readonly arcHeightPx: number } | null {
  if (verdict === 'Normal') {
    const flight = Math.min(BOW_NORMAL_FLIGHT_MS, Math.max(100, hit.t - 60));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'bow_normal', arcHeightPx: 11 };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(BOW_GRAZE_FLIGHT_MS, Math.max(90, hit.t - 50));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'bow_graze', arcHeightPx: 3 };
  }
  if (verdict === 'Crit') {
    if (hitIndex < 2) {
      return { launchActiveMs: Math.max(0, hit.t - BOW_CRIT_RAPID_FLIGHT_MS), flightMs: BOW_CRIT_RAPID_FLIGHT_MS, kind: 'bow_crit_rapid', arcHeightPx: 6 };
    }
    return { launchActiveMs: Math.max(0, hit.t - BOW_CRIT_HEAVY_FLIGHT_MS), flightMs: BOW_CRIT_HEAVY_FLIGHT_MS, kind: 'bow_crit_heavy', arcHeightPx: 18 };
  }
  return null;
}

function evaluateBowDrawEnvelope(liveAction: LiveActionState | null, victoryFlourishElapsedMs: number): {
  readonly draw: number; readonly summonProgress: number; readonly nockedVisible: boolean;
  readonly isCritOverdrive: boolean; readonly isHeavyCritArrow: boolean; readonly broadheadGlintProgress: number;
} {
  if (victoryFlourishElapsedMs >= 0) {
    const canHook = victoryFlourishElapsedMs >= 300 && victoryFlourishElapsedMs < BOW_FLOURISH_PLUCK_MS;
    return { draw: canHook ? 0.45 : 0, summonProgress: 0, nockedVisible: false, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  }
  if (!liveAction || liveAction.request.weaponId !== 'bow') {
    return { draw: 0, summonProgress: 0, nockedVisible: false, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  }
  const verdict = liveAction.request.verdict;
  const elapsed = liveAction.elapsedMs;
  const activeElapsed = elapsed - liveAction.script.windupMs;

  if (verdict === 'Normal' || verdict === 'Graze' || verdict === 'Whiff' || verdict === 'Backlash') {
    const releaseMs = liveAction.script.windupMs + (verdict === 'Normal' ? 100 : verdict === 'Backlash' ? 90 : 70);
    if (elapsed >= releaseMs) {
      return { draw: 0, summonProgress: 0, nockedVisible: false, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
    }
    const peakDraw = verdict === 'Graze' ? 0.62 : verdict === 'Whiff' ? 0.42 : 1.0;
    const summonStart = verdict === 'Normal' ? releaseMs - BOW_SUMMON_CONDENSE_MS - 30 : verdict === 'Backlash' ? 110 : releaseMs - BOW_SUMMON_CONDENSE_MS;
    const summon = clamp01((elapsed - summonStart) / BOW_SUMMON_CONDENSE_MS);
    return { draw: peakDraw, summonProgress: summon, nockedVisible: summon > 0.02, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  }

  // Crit 3-hit envelope: each draw gates on live stringHooked after brisk forward re-reach
  if (activeElapsed < 120) {
    const summon = clamp01((elapsed - 165) / BOW_SUMMON_CONDENSE_MS);
    return { draw: 0.92, summonProgress: summon, nockedVisible: summon > 0.02, isCritOverdrive: true, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  }
  if (activeElapsed >= 220 && activeElapsed < 550) {
    const summon = clamp01((activeElapsed - 255) / BOW_SUMMON_CONDENSE_MS);
    return { draw: 0.94, summonProgress: summon, nockedVisible: summon > 0.02, isCritOverdrive: true, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  }
  if (activeElapsed >= 690 && activeElapsed < BOW_CRIT_HEAVY_RELEASE_ACTIVE_MS) {
    const summon = clamp01((activeElapsed - 735) / BOW_SUMMON_CONDENSE_MS);
    const glint = activeElapsed >= BOW_CRIT_GLINT_START_ACTIVE_MS
      ? clamp01((activeElapsed - BOW_CRIT_GLINT_START_ACTIVE_MS) / (BOW_CRIT_HEAVY_RELEASE_ACTIVE_MS - BOW_CRIT_GLINT_START_ACTIVE_MS))
      : 0;
    return { draw: 1.0, summonProgress: summon, nockedVisible: summon > 0.02, isCritOverdrive: true, isHeavyCritArrow: true, broadheadGlintProgress: glint };
  }
  return { draw: 0, summonProgress: 0, nockedVisible: false, isCritOverdrive: true, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
}

export interface BowStepContext {
  readonly state: BowRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly simDtMs: number; readonly victoryFlourishElapsedMs: number;
  readonly whiffDistanceT?: number | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

export function stepBowRunner(ctx: BowStepContext): { readonly muzzleX: number; readonly muzzleY: number; readonly aimAngleRad: number } {
  const { state, liveAction, attackerRig, defenderRig, simDtMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  const sockets = attackerRig.getSockets();
  const gripX = sockets.hand_off.x; const gripY = sockets.hand_off.y;
  const handMainX = sockets.hand_main.x; const handMainY = sockets.hand_main.y;
  const facing = attackerRig.getFacing();
  const defHb = defenderRig.getSockets().hurtbox;

  const rawAim = Math.atan2(defHb.centerY - gripY, Math.max(10, (defHb.centerX - gripX) * facing));
  const localAim = rawAim < -0.55 ? -0.55 : rawAim > 0.35 ? 0.35 : rawAim;
  const worldAim = facing === 1 ? localAim : Math.PI - localAim;
  const isActionBow = liveAction !== null && liveAction.request.weaponId === 'bow';
  if (isActionBow && liveAction.clipSlot === 'heresy_crit') { stepActiveBowProjectilesAndPin(state, defenderRig, facing, simDtMs, pools, rng); return { muzzleX: gripX + Math.cos(worldAim) * 5, muzzleY: gripY + Math.sin(worldAim) * 5, aimAngleRad: localAim }; }
  const env = evaluateBowDrawEnvelope(liveAction, victoryFlourishElapsedMs);

  const bowWorldAim = isActionBow ? worldAim : facing === 1 ? -0.06 : Math.PI + 0.06;
  const cosAim = Math.cos(bowWorldAim);
  const sinAim = Math.sin(bowWorldAim);
  const restMidX = gripX - cosAim * BOW_BRACE_OFFSET_PX;
  const restMidY = gripY - sinAim * BOW_BRACE_OFFSET_PX;
  const pullBehindRestPx = (restMidX - handMainX) * cosAim + (restMidY - handMainY) * sinAim;
  const distToRestMidPx = Math.hypot(handMainX - restMidX, handMainY - restMidY);
  if (env.draw <= 0.01) state.stringHooked = false;
  else if (!state.stringHooked && distToRestMidPx <= BOW_STRING_HOOK_RADIUS_PX) state.stringHooked = true;
  const drawPx = state.stringHooked && pullBehindRestPx > 0 ? pullBehindRestPx : 0;
  const liveDraw = state.stringHooked ? Math.min(env.draw, clamp01(drawPx / BOW_FULL_DRAW_PX)) : 0;

  state.aimAngleRad = localAim; state.draw = liveDraw; state.drawPx = drawPx; state.summonProgress = env.summonProgress;
  state.nockedArrowVisible = env.nockedVisible && state.stringHooked && drawPx > 0.25;
  state.isCritOverdrive = env.isCritOverdrive; state.isHeavyCritArrow = env.isHeavyCritArrow;
  state.broadheadGlintProgress = state.stringHooked ? env.broadheadGlintProgress : 0;

  if (victoryFlourishElapsedMs >= BOW_FLOURISH_PLUCK_MS) {
    sampleBowStringRelease(victoryFlourishElapsedMs - BOW_FLOURISH_PLUCK_MS, 0.94, false, state.releaseSample);
  } else if (state.releaseElapsedMs >= 0) {
    state.releaseElapsedMs += simDtMs;
    sampleBowStringRelease(state.releaseElapsedMs, state.releaseDraw, state.releaseSnapped, state.releaseSample);
    if (!state.releaseSample.active) state.releaseElapsedMs = -1;
  } else {
    state.releaseSample.active = false; state.releaseSample.standingWaveOffsetPx = 0; state.releaseSample.envelopePx = 0;
  }

  solveBowTensionState(
    {
      gripX, gripY, aimAngleRad: bowWorldAim, draw: liveDraw, handMainX, handMainY,
      halfSpanPx: BOW_HALF_SPAN_PX, kBowPx: BOW_LIMB_FLEX_K_PX, braceOffsetPx: BOW_BRACE_OFFSET_PX,
    },
    state.tension,
  );
  state.weaponVisual = {
    gripX, gripY, handMainX, handMainY, aimAngleRad: bowWorldAim,
    draw: state.tension.drawClamped, drawPx, stringHooked: state.stringHooked, limbFlexPx: state.tension.limbFlexPx,
    upperTipX: state.tension.upperTipX, upperTipY: state.tension.upperTipY,
    lowerTipX: state.tension.lowerTipX, lowerTipY: state.tension.lowerTipY,
    nockX: state.tension.nockX, nockY: state.tension.nockY,
    releaseActive: state.releaseSample.active, releaseWaveOffsetPx: state.releaseSample.standingWaveOffsetPx,
    releaseEnvelopePx: state.releaseSample.envelopePx, isSnapped: state.releaseSample.isSnapped,
    nockedArrowVisible: state.nockedArrowVisible, summonProgress: state.summonProgress,
    isCritOverdrive: state.isCritOverdrive, isHeavyCritArrow: state.isHeavyCritArrow,
    broadheadGlintProgress: state.broadheadGlintProgress,
  };

  stepActiveBowProjectilesAndPin(state, defenderRig, facing, simDtMs, pools, rng);

  const muzzleX = gripX + Math.cos(worldAim) * 5;
  const muzzleY = gripY + Math.sin(worldAim) * 5;
  if (!isActionBow) return { muzzleX, muzzleY, aimAngleRad: localAim };

  const verdict = liveAction.request.verdict;
  const activeElapsed = liveAction.elapsedMs - liveAction.script.windupMs;
  if (activeElapsed < 0 || verdict === 'Backlash') return { muzzleX, muzzleY, aimAngleRad: localAim };

  if (verdict === 'Crit' && activeElapsed >= BOW_CRIT_GLINT_START_ACTIVE_MS && activeElapsed < BOW_CRIT_HEAVY_RELEASE_ACTIVE_MS) {
    state.airPullAccumMs += simDtMs;
    while (state.airPullAccumMs >= 40) { state.airPullAccumMs -= 40; spawnAirPullParticle(pools, rng, muzzleX, muzzleY); }
  }

  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 70) {
      state.whiffLaunched = true; state.releaseElapsedMs = 0; state.releaseDraw = 0.42; state.releaseSnapped = false;
      const whiffT = ctx.whiffDistanceT ?? 0.7;
      const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
      const rawWhiffX = muzzleX + (defHb.centerX - muzzleX) * whiffT;
      const safeShortX = facing === 1 ? Math.min(frontEdgeX - 24, rawWhiffX) : Math.max(frontEdgeX + 24, rawWhiffX);
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY, targetX: safeShortX, targetY: ARENA_FLOOR_Y,
        flightMs: BOW_WHIFF_FLIGHT_MS, mode: 'tangent', arcHeightPx: 16, floorY: ARENA_FLOOR_Y,
      });
      state.arrows.push({
        hitIndex: -1, kind: 'bow_whiff', params, isHeavyCrit: false, isCritOverdrive: false, isWhiff: true, isGraze: false, isDodged: false,
        elapsedMs: 0, arrivedHandled: false, sample: sampleBallisticProjectile(params, 0), blur: createSteppedMotionBlurSample(),
      });
    }
    return { muzzleX, muzzleY, aimAngleRad: localAim };
  }

  for (let i = 0; i < liveAction.script.hits.length; i += 1) {
    const hit = liveAction.script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveBowHitWindow(verdict, i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);

    const isGraze = verdict === 'Graze'; const isHeavy = win.kind === 'bow_crit_heavy';
    const isDodged = isHitDodgedForAction(liveAction.request, i);
    state.releaseElapsedMs = 0; state.releaseDraw = isHeavy ? 1.0 : isGraze ? 0.55 : 0.88; state.releaseSnapped = false;

    const bodyHalfW = ARCHETYPE_SPECS[defenderRig.getArchetypeId()].hurtboxHalfWidthPx;
    const frontArmorX = facing === 1
      ? Math.min(defHb.x + 2, defenderRig.getRootX() - bodyHalfW)
      : Math.max(defHb.x + defHb.width - 2, defenderRig.getRootX() + bodyHalfW);
    const targetX = isGraze && !isDodged ? frontArmorX : defHb.centerX;
    const targetY = isGraze && !isDodged
      ? Math.min(ARENA_FLOOR_Y - 7, defHb.centerY + defHb.height * 0.22)
      : defHb.centerY + (verdict === 'Crit' && i < 2 ? (i === 0 ? -4 : 3) : -1);

    const params = solveBallisticProjectileParams({
      startX: muzzleX, startY: muzzleY, targetX, targetY,
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: win.arcHeightPx, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    const initSample = sampleBallisticProjectile(params, initElapsed);
    const blur = createSteppedMotionBlurSample();
    sampleSteppedMotionBlur('projectile', initSample.vx, initSample.vy, blur);
    state.arrows.push({
      hitIndex: i, kind: win.kind, params, isHeavyCrit: isHeavy, isCritOverdrive: verdict === 'Crit',
      isWhiff: false, isGraze, isDodged, elapsedMs: initElapsed, arrivedHandled: false, sample: initSample, blur,
    });
    if (isHeavy) {
      state.lastCritHeavyAngleRad = sampleBallisticProjectile(params, params.flightMs).angleRad;
      ctx.onTriggerRecoil('crit', BOW_CRIT_HEAVY_RECOIL_IMPULSE_PX_S);
    } else if (verdict === 'Normal') {
      ctx.onTriggerRecoil('normal', BOW_NORMAL_RECOIL_IMPULSE_PX_S);
    }
  }
  return { muzzleX, muzzleY, aimAngleRad: localAim };
}

function stepActiveBowProjectilesAndPin(
  state: BowRunnerState, defenderRig: SkeletonRig, facing: FacingDirection,
  simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  for (let i = state.arrows.length - 1; i >= 0; i -= 1) {
    const a = state.arrows[i];
    if (!a) continue;
    a.elapsedMs += simDtMs;
    if (a.isDodged && a.elapsedMs > a.params.flightMs) {
      const res = stepUnalteredDodgedBallistic(a.params, a.elapsedMs, facing, a.sample);
      sampleSteppedMotionBlur('projectile', a.sample.vx, a.sample.vy, a.blur);
      if (res.hitFloor) {
        spawnGroundDustFx(pools, rng, res.floorX, ARENA_FLOOR_Y, 3, '#9b93a8');
        state.groundArrows.push({
          x: res.floorX, y: ARENA_FLOOR_Y, angleRad: res.floorEntryAngleRad, elapsedMs: 0,
          fadeMs: BOW_WHIFF_GROUND_FADE_MS, isHeavyCrit: a.isHeavyCrit, isCritOverdrive: a.isCritOverdrive,
        });
        state.arrows.splice(i, 1);
      } else if (res.offScreen) {
        state.arrows.splice(i, 1);
      }
      continue;
    }
    sampleBallisticProjectile(a.params, a.elapsedMs, a.sample);
    sampleSteppedMotionBlur('projectile', a.sample.vx, a.sample.vy, a.blur);
    if (a.sample.arrived && !a.isDodged) {
      if (!a.arrivedHandled) {
        a.arrivedHandled = true;
        if (a.isWhiff) {
          spawnGroundDustFx(pools, rng, a.sample.x, ARENA_FLOOR_Y, 3, '#9b93a8');
          pools.spawnFloater({
            priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: a.sample.x + 2, y: ARENA_FLOOR_Y - 18, vy: -20,
            text: 'WHIFF', colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
          });
          state.groundArrows.push({
            x: a.sample.x, y: ARENA_FLOOR_Y, angleRad: a.sample.angleRad, elapsedMs: 0,
            fadeMs: BOW_WHIFF_GROUND_FADE_MS, isHeavyCrit: false, isCritOverdrive: false,
          });
        } else if (a.isGraze) {
          spawnBowGrazeArmorSparks(state, pools, rng, a.sample.x, a.sample.y, a.sample.vx, a.sample.vy, facing);
        }
      }
      state.arrows.splice(i, 1);
    }
  }

  if (state.pinnedArrow) {
    const p = state.pinnedArrow;
    p.elapsedMs += simDtMs;
    const liveTorso = defenderRig.getSockets().torso;
    p.worldX = liveTorso.x + p.offsetFromTorsoX;
    p.worldY = liveTorso.y + p.offsetFromTorsoY;
    samplePinnedShaftTwang(
      {
        mode: 'body_pin', durationMs: p.durationMs,
        initialAmplitudeRad: BOW_PIN_TWANG_AMPLITUDE_RAD,
        dampingRatio: BOW_PIN_TWANG_DAMPING_RATIO,
        angularFreqRadS: BOW_PIN_TWANG_FREQ_RAD_S,
      },
      p.elapsedMs,
      p.twang,
    );
    const omega = (p.twang.angleOffsetRad - p.prevAngleOffsetRad) / Math.max(0.004, simDtMs * 0.001);
    p.prevAngleOffsetRad = p.twang.angleOffsetRad;
    const tangSpeed = Math.max(Math.abs(omega) * 32, p.twang.envelopeRad * 1650);
    const ang = p.baseAngleRad + p.twang.angleOffsetRad;
    sampleSteppedMotionBlur('vibrating_shaft', -Math.sin(ang) * tangSpeed, Math.cos(ang) * tangSpeed, p.blur);
    if (!p.twang.active || p.elapsedMs >= p.durationMs) {
      spawnBowPinnedSplinterFx(pools, rng, p.worldX, p.worldY);
      state.pinnedArrow = null;
    }
  }

  for (let i = state.groundArrows.length - 1; i >= 0; i -= 1) {
    const ga = state.groundArrows[i];
    if (ga) { ga.elapsedMs += simDtMs; if (ga.elapsedMs >= ga.fadeMs) state.groundArrows.splice(i, 1); }
  }
  for (let i = state.ricochetArrows.length - 1; i >= 0; i -= 1) {
    const ra = state.ricochetArrows[i];
    if (!ra) continue;
    ra.elapsedMs += simDtMs;
    sampleDomeRicochet(ra.params, ra.elapsedMs, ra.sample);
    if (ra.spinScale !== 1) {
      ra.sample.angleRad = ra.params.initialAngleRad + (ra.sample.angleRad - ra.params.initialAngleRad) * ra.spinScale;
    }
    if (ra.sample.bounceTriggered && !ra.bounceDustFired) {
      ra.bounceDustFired = true;
      spawnGroundDustFx(pools, rng, ra.sample.x, ARENA_FLOOR_Y, 3, '#c6d4e1');
    }
    if (ra.sample.expired) state.ricochetArrows.splice(i, 1);
  }
}

export function onBowImpactGate(input: {
  readonly state: BowRunnerState; readonly verdict: MeleeVerdict; readonly hitIndex: number;
  readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, verdict, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  if (hitDodged) return;
  const defHb = defenderRig.getSockets().hurtbox;

  if (verdict === 'Normal') {
    const colors = ['#e5e7eb', '#ffffff', '#d4a346', BOW_BASE_PALETTE.woodLitHex] as const;
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = 28 + rng.next() * 44;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 200 + rng.nextInt(0, 110), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: 170, dragPerSec: 2.0,
        sizePx: i % 3 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#e5e7eb',
        lightColorHex: i < 3 ? '#f2c14e' : null, lightRadiusPx: 5, lightIntensity: 0.3, glowBands: 2,
      });
    }
    return;
  }

  if (verdict === 'Crit' && !isFinalHit) {
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const spd = 30 + rng.next() * 42;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 175 + rng.nextInt(0, 90), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'pixel', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: 150, dragPerSec: 2.0,
        sizePx: 1, colorHex: i % 2 === 0 ? '#ffffff' : '#48d6ff', lightColorHex: '#29b6f6', lightRadiusPx: 5, lightIntensity: 0.32, glowBands: 2,
      });
    }
    return;
  }

  if (verdict === 'Crit' && isFinalHit) {
    const torso = defenderRig.getSockets().torso;
    const spec = ARCHETYPE_SPECS[defenderRig.getArchetypeId()];
    const defFacing = defenderRig.getFacing();
    const offsetFromTorsoX = defFacing * (spec.torsoHalfWidthTopPx * 0.42);
    const offsetFromTorsoY = 1;
    const pinX = torso.x + offsetFromTorsoX;
    const pinY = torso.y + offsetFromTorsoY;
    const twang = samplePinnedShaftTwang(
      {
        mode: 'body_pin', durationMs: BOW_PIN_TWANG_DURATION_MS,
        initialAmplitudeRad: BOW_PIN_TWANG_AMPLITUDE_RAD,
        dampingRatio: BOW_PIN_TWANG_DAMPING_RATIO,
        angularFreqRadS: BOW_PIN_TWANG_FREQ_RAD_S,
      },
      16,
    );
    const blur = createSteppedMotionBlurSample();
    sampleSteppedMotionBlur('vibrating_shaft', 0, 290, blur);
    state.pinnedArrow = {
      offsetFromTorsoX, offsetFromTorsoY, baseAngleRad: state.lastCritHeavyAngleRad,
      isHeavyCrit: true, elapsedMs: 0, durationMs: BOW_PIN_TWANG_DURATION_MS, prevAngleOffsetRad: twang.angleOffsetRad,
      worldX: pinX, worldY: pinY, twang, blur,
    };
    if (!triggerLethalNow) {
      const impulse = input.lanePreset === 'portrait' ? BOW_CRIT_PORTRAIT_SKID_IMPULSE : BOW_CRIT_DESKTOP_SKID_IMPULSE;
      triggerDefenderCoulombSkid(input.skidTracker, defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, impulse);
    }
  }
}

export function buildBowSceneSnapshot(state: BowRunnerState): BowSceneSnapshot {
  const arrows: BowArrowVisual[] = state.arrows.map((a) => ({
    kind: a.kind, x: a.sample.x, y: a.sample.y, vx: a.sample.vx, vy: a.sample.vy,
    angleRad: a.sample.angleRad, progress: a.sample.progress,
    isHeavyCrit: a.isHeavyCrit, isCritOverdrive: a.isCritOverdrive, blur: a.blur,
  }));
  const pinnedArrow: BowPinnedArrowVisual | null = state.pinnedArrow
    ? {
        x: state.pinnedArrow.worldX, y: state.pinnedArrow.worldY,
        baseAngleRad: state.pinnedArrow.baseAngleRad, angleOffsetRad: state.pinnedArrow.twang.angleOffsetRad,
        envelopeRad: state.pinnedArrow.twang.envelopeRad, motionBlurIntensity: state.pinnedArrow.twang.motionBlurIntensity,
        progress: clamp01(state.pinnedArrow.elapsedMs / Math.max(1, state.pinnedArrow.durationMs)),
        isHeavyCrit: state.pinnedArrow.isHeavyCrit, blur: state.pinnedArrow.blur,
      }
    : null;
  const groundArrows: BowStuckGroundArrowVisual[] = state.groundArrows.map((ga) => {
    const u = clamp01(ga.elapsedMs / Math.max(1, ga.fadeMs));
    return {
      x: ga.x, y: ga.y, angleRad: ga.angleRad,
      alpha: u < 0.45 ? 1 : clamp01(1 - (u - 0.45) / 0.55),
      quiverRad: Math.sin(u * Math.PI * 5) * 0.08 * (1 - u),
      isHeavyCrit: ga.isHeavyCrit, isCritOverdrive: ga.isCritOverdrive,
    };
  });
  const ricochetArrows: BowRicochetArrowVisual[] = state.ricochetArrows.map((ra) => ({
    x: ra.sample.x, y: ra.sample.y, angleRad: ra.sample.angleRad, alpha: ra.sample.alpha,
    isCritOverdrive: ra.isCritOverdrive, isHeavyCrit: ra.isHeavyCrit,
  }));
  return { weapon: state.weaponVisual, arrows, pinnedArrow, groundArrows, ricochetArrows };
}
