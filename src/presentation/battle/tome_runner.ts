import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type PropSpringState, applyPropHitJolt, createPropSpringState, resetPropSpring, stepPropSpring,
} from '../physics/secondary_springs.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  TOME_BASE_PALETTE, TOME_FLANK_SEAL_DIAMETER_PX, TOME_FLOURISH_SNAP_MS,
  TOME_FLOURISH_TUCK_HOLD_END_MS, TOME_GRAND_MANDALA_DIAMETER_PX,
  TOME_NORMAL_PARCHMENT_STRIP_COUNT, TOME_NORMAL_SEAL_DIAMETER_PX,
  type TomeBookState, type TomeImpactBurstVisual, type TomeMandalaVisual,
  type TomeParchmentStripVisual, type TomeSceneSnapshot, type TomeSealKind, type TomeSealVisual,
} from '../render/tome_fx.ts';
import type { SkeletonArchetypeId, SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import type { LiveActionState } from './choreographer_fx.ts';
import { computeBacklashFloaterY, spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

export const TOME_NORMAL_FLIGHT_MS = 300;
export const TOME_FLANK_FLIGHT_MS = 190;
export const TOME_NORMAL_RECOIL_IMPULSE_PX_S = 54;
export const TOME_CRIT_MANDALA_RECOIL_IMPULSE_PX_S = 62;
export const TOME_CRIT_DESKTOP_SKID_IMPULSE = 120;
export const TOME_CRIT_PORTRAIT_SKID_IMPULSE = 85;
export const TOME_CRIT_MANDALA_ACTIVE_START_MS = 440;
export const TOME_CRIT_MANDALA_ACTIVE_END_MS = 830;
export const TOME_CRIT_MANDALA_SLAM_DURATION_MS = 240;
export const TOME_TELEKINETIC_JOLT_DURATION_MS = 170;

export function getTomeTelekineticJoltPeakPx(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 1.5;
  if (arch === 'HeavyBrute') return 3.0;
  return 6.0;
}

interface ActiveTomeSeal {
  readonly hitIndex: number; readonly kind: TomeSealKind; readonly params: BallisticProjectileParams;
  readonly diameterPx: number; readonly isCritOverdrive: boolean; readonly isWhiff: boolean;
  readonly isGraze: boolean; readonly flankSide: -1 | 1; readonly curveOffsetY: number;
  elapsedMs: number; spinRad: number; arrivedHandled: boolean; readonly sample: BallisticProjectileSample;
}
interface ActiveParchmentStrip {
  readonly startX: number; readonly startY: number; readonly targetX: number; readonly targetY: number;
  readonly phaseOffset: number; readonly swayAmpPx: number; readonly isCritOverdrive: boolean;
  x: number; y: number; prevX: number; prevY: number; angleRad: number;
  elapsedMs: number; readonly durationMs: number;
}
interface ActiveTomeMandala {
  x: number; y: number; readonly startY: number; readonly targetY: number;
  phase: 'bloom' | 'slam'; elapsedMs: number; readonly durationMs: number; spinRad: number;
}
interface ActiveTomeBurst {
  readonly x: number; readonly y: number; readonly radiusPx: number;
  readonly isCritOverdrive: boolean; elapsedMs: number; readonly durationMs: number;
}
interface TelekineticJoltState {
  active: boolean; elapsedMs: number; readonly durationMs: number; peakLiftPx: number; currentLiftPx: number;
}

export interface TomeRunnerState {
  readonly spring: PropSpringState; springInitialized: boolean; bookState: TomeBookState;
  hoverLiftPx: number; pageFrame: number; flutterActive: boolean; glowIntensity: number;
  isCritOverdrive: boolean; isBacklashFlare: boolean; snapJoltFired: boolean;
  mandalaPullAccumMs: number; mandalaSlamLaunched: boolean; whiffLaunched: boolean;
  readonly launchedHits: Set<number>; readonly seals: ActiveTomeSeal[];
  readonly strips: ActiveParchmentStrip[]; mandala: ActiveTomeMandala | null;
  readonly bursts: ActiveTomeBurst[]; readonly jolt: TelekineticJoltState;
}

export function createTomeRunnerState(): TomeRunnerState {
  return {
    spring: createPropSpringState({ omegaRadS: 20, maxJoltSpeedPxS: 180, maxDisplacementPx: 22 }),
    springInitialized: false, bookState: 'open', hoverLiftPx: 0, pageFrame: 0, flutterActive: false,
    glowIntensity: 0.32, isCritOverdrive: false, isBacklashFlare: false, snapJoltFired: false,
    mandalaPullAccumMs: 0, mandalaSlamLaunched: false, whiffLaunched: false,
    launchedHits: new Set<number>(), seals: [], strips: [], mandala: null, bursts: [],
    jolt: { active: false, elapsedMs: 0, durationMs: TOME_TELEKINETIC_JOLT_DURATION_MS, peakLiftPx: 6, currentLiftPx: 0 },
  };
}

export function clearTomeRunnerState(state: TomeRunnerState): void {
  state.springInitialized = false; state.bookState = 'open'; state.hoverLiftPx = 0;
  state.flutterActive = false; state.glowIntensity = 0.32; state.isCritOverdrive = false;
  state.isBacklashFlare = false; state.snapJoltFired = false; state.mandalaPullAccumMs = 0;
  state.mandalaSlamLaunched = false; state.whiffLaunched = false; state.launchedHits.clear();
  state.seals.length = 0; state.strips.length = 0; state.mandala = null; state.bursts.length = 0;
  state.jolt.active = false; state.jolt.elapsedMs = 0; state.jolt.currentLiftPx = 0;
}

function spawnTomeWhiffInkSmoke(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  const colors = ['#b4aec2', '#8f889e', '#655e75', '#3e384d'] as const;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 240, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: -5, sizePx: 6, colorHex: '#736c82',
  });
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 12 + rng.next() * 22;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 290 + rng.nextInt(0, 150), layer: 'front', shape: 'pixel',
      x: x + (rng.next() - 0.5) * 4, y: y + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: -12, dragPerSec: 2.4,
      sizePx: i < 6 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#736c82',
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: x + 4, y: y - 14, vy: -20, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function spawnTomeGrazeFractureFx(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 190, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: 0, sizePx: 11, colorHex: TOME_BASE_PALETTE.sigilCoreHex,
    lightColorHex: TOME_BASE_PALETTE.sigilGlowHex, lightRadiusPx: 12, lightIntensity: 0.42, glowBands: 2,
  });
  for (let i = 0; i < 10; i += 1) {
    const ang = i < 4 ? (i - 1.5) * 0.28 : (i / 10) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = (i < 4 ? 48 : 24) + rng.next() * 28;
    const isAsh = i >= 6;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 185 + rng.nextInt(0, 110), layer: 'front',
      shape: isAsh ? 'pixel' : 'shard', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, gravityPxPerSec2: isAsh ? 40 : 155, dragPerSec: 2.2,
      sizePx: isAsh ? 2 : 1,
      colorHex: isAsh ? '#d6c7ae' : i % 2 === 0 ? TOME_BASE_PALETTE.sigilGoldHex : TOME_BASE_PALETTE.sigilCoreHex,
      lightColorHex: isAsh ? null : TOME_BASE_PALETTE.sigilGlowHex, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
}

export function spawnTomeBacklashPageFlareFx(
  pools: RenderPools, rng: SeededRng, bookX: number, bookY: number, attackerRig: SkeletonRig, damage: number,
): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 210, layer: 'front', shape: 'ring', x: bookX, y: bookY - 3,
    vx: 0, vy: 0, sizePx: 9, colorHex: '#dc2626', lightColorHex: '#991b1b', lightRadiusPx: 14, lightIntensity: 0.54, glowBands: 2,
  });
  const colors = ['#dc2626', '#991b1b', '#1a0812', '#47405c', '#eadbc0'] as const;
  for (let i = 0; i < 14; i += 1) {
    const ang = (i / 14) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
    const spd = 22 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 220 + rng.nextInt(0, 140),
      layer: 'front', shape: i % 3 === 0 ? 'spark_line' : 'shard', x: bookX, y: bookY - 2,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: 95, dragPerSec: 2.3,
      sizePx: i % 2 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#dc2626',
      lightColorHex: i % 2 === 0 ? '#dc2626' : null, lightRadiusPx: 6, lightIntensity: 0.32, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function spawnParchmentStrips(
  state: TomeRunnerState, startX: number, startY: number, targetX: number, targetY: number,
  count: number, durationMs: number, isCritOverdrive: boolean,
): void {
  for (let i = 0; i < count; i += 1) {
    const frac = (i + 0.5) / Math.max(1, count);
    state.strips.push({
      startX: startX + (i - 1.5) * 2.2, startY: startY - 3 + (i % 2 === 0 ? -2.2 : 1.8),
      targetX: startX + (targetX - startX) * (0.68 + frac * 0.28),
      targetY: startY + (targetY - startY) * (0.68 + frac * 0.28) + (i - 1.5) * 4.5,
      phaseOffset: i * 1.65, swayAmpPx: 3.4 + (i % 2) * 1.8, isCritOverdrive,
      x: startX, y: startY, prevX: startX, prevY: startY, angleRad: 0, elapsedMs: 0, durationMs: durationMs + i * 32,
    });
  }
}

function resolveTomeHitWindow(
  verdict: MeleeVerdict, hitIndex: number, hit: ActionHit,
): { readonly launchActiveMs: number; readonly flightMs: number; readonly kind: TomeSealKind; readonly diameterPx: number; readonly flankSide: -1 | 1 } | null {
  if (verdict === 'Normal') {
    const flight = Math.min(TOME_NORMAL_FLIGHT_MS, Math.max(100, hit.t - 60));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'tome_normal_seal', diameterPx: TOME_NORMAL_SEAL_DIAMETER_PX, flankSide: 1 };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(260, Math.max(100, hit.t - 60));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'tome_graze_seal', diameterPx: TOME_NORMAL_SEAL_DIAMETER_PX - 2, flankSide: 1 };
  }
  if (verdict === 'Crit' && hitIndex < 2) {
    const flight = TOME_FLANK_FLIGHT_MS;
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'tome_flank_seal', diameterPx: TOME_FLANK_SEAL_DIAMETER_PX, flankSide: hitIndex === 0 ? -1 : 1 };
  }
  return null;
}

export interface TomeStepContext {
  readonly state: TomeRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly simDtMs: number; readonly simTimeMs: number; readonly victoryFlourishElapsedMs: number;
  readonly whiffDistanceT: number; readonly grazeDistanceT: number;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

export function stepTomeRunner(ctx: TomeStepContext): { readonly muzzleX: number; readonly muzzleY: number } {
  const { state, liveAction, attackerRig, defenderRig, simDtMs, simTimeMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  const handOff = attackerRig.getSockets().hand_off;
  const facing = attackerRig.getFacing();
  const verdict = liveAction?.request.verdict ?? null;
  const activeElapsed = liveAction ? liveAction.elapsedMs - liveAction.script.windupMs : -1;

  // Hover lift & open/closed book state across Idle, Casts, Crit levitation (6-8px), Whiff, Backlash, and 2.0s Flourish
  let targetHoverLiftPx = 0; let bookState: TomeBookState = 'open'; let flutterActive = false;
  let glowIntensity = 0.3; let isCritOverdrive = false; let isBacklashFlare = false;

  if (victoryFlourishElapsedMs >= 0) {
    if (victoryFlourishElapsedMs < TOME_FLOURISH_SNAP_MS) {
      const u = Math.min(1, victoryFlourishElapsedMs / TOME_FLOURISH_SNAP_MS);
      targetHoverLiftPx = (1 - u) * 3.5; bookState = 'open'; flutterActive = u < 0.7; state.snapJoltFired = false;
    } else if (victoryFlourishElapsedMs < TOME_FLOURISH_TUCK_HOLD_END_MS) {
      targetHoverLiftPx = 0; bookState = 'closed'; glowIntensity = 0;
      if (!state.snapJoltFired) { state.snapJoltFired = true; applyPropHitJolt(state.spring, 0, 52); }
    } else {
      const reopenU = Math.min(1, (victoryFlourishElapsedMs - TOME_FLOURISH_TUCK_HOLD_END_MS) / 480);
      targetHoverLiftPx = reopenU; bookState = 'open'; flutterActive = reopenU > 0.15 && reopenU < 0.85; glowIntensity = 0.28 * reopenU;
    }
  } else if (liveAction && liveAction.request.weaponId === 'tome') {
    if (verdict === 'Crit') {
      isCritOverdrive = true;
      const inRecovery = liveAction.elapsedMs > liveAction.script.windupMs + liveAction.script.activeMs - 240;
      targetHoverLiftPx = inRecovery ? 0 : 7.0; flutterActive = !inRecovery; glowIntensity = inRecovery ? 0.34 : 0.62;
    } else if (verdict === 'Backlash') {
      isBacklashFlare = activeElapsed >= 40 && activeElapsed <= 240;
      targetHoverLiftPx = isBacklashFlare ? 2.5 : 0; flutterActive = isBacklashFlare; glowIntensity = isBacklashFlare ? 0.68 : 0.22;
    } else if (verdict === 'Whiff') {
      bookState = activeElapsed >= 260 && activeElapsed <= 660 ? 'closed' : 'open';
      targetHoverLiftPx = bookState === 'open' && activeElapsed >= 0 && activeElapsed < 260 ? 2.0 : 0;
      flutterActive = bookState === 'open' && activeElapsed >= 0 && activeElapsed < 220;
      glowIntensity = bookState === 'closed' ? 0 : 0.24;
    } else {
      const inCast = liveAction.elapsedMs < liveAction.script.windupMs + liveAction.script.activeMs;
      targetHoverLiftPx = inCast ? 3.5 : 0; flutterActive = inCast; glowIntensity = inCast ? 0.48 : 0.3;
    }
  } else {
    state.snapJoltFired = false;
  }

  const idleBob = victoryFlourishElapsedMs < 0 && !liveAction ? Math.sin(simTimeMs * 0.0055) * 0.75 : 0;
  const targetX = handOff.x + (bookState === 'closed' ? 1.0 : 2.5) * facing;
  const targetY = handOff.y - 2.5 - targetHoverLiftPx + idleBob;
  if (!state.springInitialized) {
    resetPropSpring(state.spring, targetX, targetY);
    state.springInitialized = true;
  } else {
    stepPropSpring(state.spring, targetX, targetY, simDtMs, false);
    const minY = handOff.y - 2.5 - 8.2;
    if (state.spring.y < minY) state.spring.y = minY;
  }
  state.bookState = bookState;
  state.hoverLiftPx = Math.max(0, handOff.y - 2.5 - state.spring.y);
  state.flutterActive = flutterActive; state.glowIntensity = glowIntensity;
  state.isCritOverdrive = isCritOverdrive; state.isBacklashFlare = isBacklashFlare;
  state.pageFrame = Math.floor(Math.max(0, simTimeMs) / (flutterActive ? 1000 / 12 : 1000 / 6)) % 4;

  const muzzleX = state.spring.x + 4 * facing;
  const muzzleY = state.spring.y - 2;
  stepActiveTomeVfx(state, defenderRig, simDtMs, pools, rng);

  if (!liveAction || liveAction.request.weaponId !== 'tome' || activeElapsed < 0) return { muzzleX, muzzleY };

  const defHb = defenderRig.getSockets().hurtbox;
  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 70) {
      state.whiffLaunched = true;
      applyPropHitJolt(state.spring, -28 * facing, -18);
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY,
        targetX: muzzleX + (defHb.centerX - muzzleX) * ctx.whiffDistanceT,
        targetY: muzzleY + (defHb.centerY - muzzleY) * ctx.whiffDistanceT,
        flightMs: 160, mode: 'spin', arcHeightPx: 4, floorY: ARENA_FLOOR_Y,
      });
      state.seals.push({
        hitIndex: -1, kind: 'tome_whiff_seal', params, diameterPx: TOME_NORMAL_SEAL_DIAMETER_PX - 6,
        isCritOverdrive: false, isWhiff: true, isGraze: false, flankSide: 1, curveOffsetY: 0,
        elapsedMs: 0, spinRad: 0, arrivedHandled: false, sample: sampleBallisticProjectile(params, 0),
      });
    }
    return { muzzleX, muzzleY };
  }

  if (verdict === 'Crit') {
    const mandalaStartY = Math.max(24, defHb.y - 16);
    if (activeElapsed >= TOME_CRIT_MANDALA_ACTIVE_START_MS && activeElapsed < TOME_CRIT_MANDALA_ACTIVE_END_MS) {
      const bloomElapsed = activeElapsed - TOME_CRIT_MANDALA_ACTIVE_START_MS;
      state.mandala = {
        x: defHb.centerX - 4 * facing, y: mandalaStartY, startY: mandalaStartY, targetY: defHb.centerY,
        phase: 'bloom', elapsedMs: bloomElapsed, durationMs: TOME_CRIT_MANDALA_ACTIVE_END_MS - TOME_CRIT_MANDALA_ACTIVE_START_MS,
        spinRad: bloomElapsed * 0.0068,
      };
      state.mandalaPullAccumMs += simDtMs;
      while (state.mandalaPullAccumMs >= 38) {
        state.mandalaPullAccumMs -= 38;
        spawnAirPullParticle(pools, rng, defHb.centerX - 4 * facing, mandalaStartY);
      }
    } else if (!state.mandalaSlamLaunched && activeElapsed >= TOME_CRIT_MANDALA_ACTIVE_END_MS) {
      state.mandalaSlamLaunched = true;
      applyPropHitJolt(state.spring, -58 * facing, 38);
      state.mandala = {
        x: defHb.centerX, y: mandalaStartY, startY: mandalaStartY, targetY: defHb.centerY,
        phase: 'slam', elapsedMs: activeElapsed - TOME_CRIT_MANDALA_ACTIVE_END_MS,
        durationMs: TOME_CRIT_MANDALA_SLAM_DURATION_MS, spinRad: 2.65,
      };
      ctx.onTriggerRecoil('crit', TOME_CRIT_MANDALA_RECOIL_IMPULSE_PX_S);
    }
  }

  for (let i = 0; i < liveAction.script.hits.length; i += 1) {
    const hit = liveAction.script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveTomeHitWindow(verdict!, i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);
    applyPropHitJolt(state.spring, -42 * facing, win.flankSide * 18);

    const isGraze = verdict === 'Graze';
    const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
    const targetX = isGraze ? muzzleX + (frontEdgeX - muzzleX) * ctx.grazeDistanceT : defHb.centerX;
    const targetY = isGraze
      ? muzzleY + (defHb.centerY - muzzleY) * ctx.grazeDistanceT
      : defHb.centerY + (verdict === 'Crit' ? (i === 0 ? -6 : 5) : 0);

    const params = solveBallisticProjectileParams({
      startX: muzzleX, startY: muzzleY, targetX, targetY, flightMs: win.flightMs, mode: 'spin',
      arcHeightPx: verdict === 'Crit' ? (i === 0 ? 22 : 1) : 5, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    state.seals.push({
      hitIndex: i, kind: win.kind, params, diameterPx: win.diameterPx,
      isCritOverdrive: verdict === 'Crit', isWhiff: false, isGraze,
      flankSide: win.flankSide, curveOffsetY: verdict === 'Crit' && i === 1 ? 10 : 0,
      elapsedMs: initElapsed, spinRad: 0, arrivedHandled: false, sample: sampleBallisticProjectile(params, initElapsed),
    });

    if (verdict === 'Normal') {
      spawnParchmentStrips(state, state.spring.x, state.spring.y, targetX, targetY, TOME_NORMAL_PARCHMENT_STRIP_COUNT, win.flightMs + 90, false);
      ctx.onTriggerRecoil('normal', TOME_NORMAL_RECOIL_IMPULSE_PX_S);
    } else if (verdict === 'Crit' && i < 2) {
      spawnParchmentStrips(state, state.spring.x, state.spring.y, targetX, targetY, 2, win.flightMs + 50, true);
    }
  }

  return { muzzleX, muzzleY };
}

function stepActiveTomeVfx(
  state: TomeRunnerState, defenderRig: SkeletonRig, simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  for (let i = state.seals.length - 1; i >= 0; i -= 1) {
    const s = state.seals[i];
    if (!s) continue;
    s.elapsedMs += simDtMs;
    s.spinRad += simDtMs * 0.0085 * s.flankSide;
    sampleBallisticProjectile(s.params, s.elapsedMs, s.sample);
    if (s.sample.arrived) {
      if (!s.arrivedHandled) {
        s.arrivedHandled = true;
        if (s.isWhiff) spawnTomeWhiffInkSmoke(pools, rng, s.sample.x, s.sample.y);
        else if (s.isGraze) spawnTomeGrazeFractureFx(pools, rng, s.sample.x, s.sample.y);
      }
      state.seals.splice(i, 1);
    }
  }

  for (let i = state.strips.length - 1; i >= 0; i -= 1) {
    const st = state.strips[i];
    if (!st) continue;
    st.prevX = st.x; st.prevY = st.y; st.elapsedMs += simDtMs;
    const u = Math.min(1, st.elapsedMs / Math.max(1, st.durationMs));
    const sway = Math.sin(u * Math.PI * 3.4 + st.phaseOffset) * st.swayAmpPx * (1 - u * 0.35);
    st.x = st.startX + (st.targetX - st.startX) * u;
    st.y = Math.min(ARENA_FLOOR_Y - 2, st.startY + (st.targetY - st.startY) * u + sway);
    st.angleRad = Math.atan2(st.y - st.prevY, st.x - st.prevX);
    if (st.elapsedMs >= st.durationMs) state.strips.splice(i, 1);
  }

  if (state.mandala && state.mandala.phase === 'slam') {
    state.mandala.elapsedMs += simDtMs;
    state.mandala.spinRad += simDtMs * 0.014;
    const dropU = Math.min(1, state.mandala.elapsedMs / 22);
    state.mandala.y = state.mandala.startY + (state.mandala.targetY - state.mandala.startY) * dropU;
    if (state.mandala.elapsedMs >= state.mandala.durationMs) state.mandala = null;
  }

  for (let i = state.bursts.length - 1; i >= 0; i -= 1) {
    const b = state.bursts[i];
    if (b) { b.elapsedMs += simDtMs; if (b.elapsedMs >= b.durationMs) state.bursts.splice(i, 1); }
  }

  if (state.jolt.active) {
    state.jolt.elapsedMs += simDtMs;
    const u = Math.min(1, state.jolt.elapsedMs / Math.max(1, state.jolt.durationMs));
    const lift = u < 0.32
      ? state.jolt.peakLiftPx * Math.sin((u / 0.32) * Math.PI * 0.5)
      : state.jolt.peakLiftPx * Math.cos(((u - 0.32) / 0.68) * Math.PI * 0.5);
    state.jolt.currentLiftPx = Math.max(0, lift);
    defenderRig.setAirborneLiftPx(state.jolt.currentLiftPx);
    if (u >= 1) {
      state.jolt.active = false; state.jolt.currentLiftPx = 0; defenderRig.setAirborneLiftPx(0);
      spawnGroundDustFx(pools, rng, defenderRig.getRootX(), ARENA_FLOOR_Y, 5, '#c6d4e1');
    }
  }
}

export function onTomeImpactGate(input: {
  readonly state: TomeRunnerState; readonly verdict: MeleeVerdict; readonly hitIndex: number;
  readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  if (hitDodged) return;
  const defHb = defenderRig.getSockets().hurtbox;

  if (verdict === 'Normal') {
    state.bursts.push({ x: defHb.centerX, y: defHb.centerY, radiusPx: 12, isCritOverdrive: false, elapsedMs: 0, durationMs: 240 });
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
      const spd = 28 + rng.next() * 38;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 210 + rng.nextInt(0, 120), layer: 'front', shape: 'shard',
        x: defHb.centerX, y: defHb.centerY, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14,
        gravityPxPerSec2: 140, dragPerSec: 2.0, sizePx: i % 2 === 0 ? 2 : 1,
        colorHex: i % 2 === 0 ? TOME_BASE_PALETTE.sigilGoldHex : TOME_BASE_PALETTE.sigilCoreHex,
        lightColorHex: TOME_BASE_PALETTE.sigilGlowHex, lightRadiusPx: 5, lightIntensity: 0.32, glowBands: 2,
      });
    }
    return;
  }

  if (verdict === 'Crit' && !isFinalHit) {
    state.bursts.push({
      x: defHb.centerX + (hitIndex === 0 ? -4 : 4), y: defHb.centerY + (hitIndex === 0 ? -5 : 4),
      radiusPx: 11, isCritOverdrive: true, elapsedMs: 0, durationMs: 260,
    });
    return;
  }

  if (verdict === 'Crit' && isFinalHit) {
    state.bursts.push({ x: defHb.centerX, y: defHb.centerY, radiusPx: 18, isCritOverdrive: true, elapsedMs: 0, durationMs: 320 });
    if (!triggerLethalNow) {
      state.jolt.active = true; state.jolt.elapsedMs = 0;
      state.jolt.peakLiftPx = getTomeTelekineticJoltPeakPx(defenderRig.getArchetypeId());
      state.jolt.currentLiftPx = state.jolt.peakLiftPx * 0.45;
      defenderRig.setAirborneLiftPx(state.jolt.currentLiftPx);
      const impulse = input.lanePreset === 'portrait' ? TOME_CRIT_PORTRAIT_SKID_IMPULSE : TOME_CRIT_DESKTOP_SKID_IMPULSE;
      triggerDefenderCoulombSkid(input.skidTracker, defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, impulse);
    }
  }
}

export function buildTomeSceneSnapshot(state: TomeRunnerState): TomeSceneSnapshot {
  const seals: TomeSealVisual[] = state.seals.map((s) => {
    const u = s.sample.progress;
    const curveY = s.curveOffsetY * 4 * u * (1 - u);
    const maxY = ARENA_FLOOR_Y - Math.ceil(s.diameterPx * 0.5) - 2;
    return {
      kind: s.kind, x: s.sample.x, y: Math.min(maxY, s.sample.y + curveY), angleRad: s.sample.angleRad,
      progress: u, diameterPx: s.diameterPx, spinRad: s.spinRad, isCritOverdrive: s.isCritOverdrive, flankSide: s.flankSide,
    };
  });
  const parchmentStrips: TomeParchmentStripVisual[] = state.strips.map((st) => {
    const u = Math.min(1, st.elapsedMs / Math.max(1, st.durationMs));
    return {
      x: st.x, y: st.y, prevX: st.prevX, prevY: st.prevY, angleRad: st.angleRad, progress: u,
      alpha: u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3), isCritOverdrive: st.isCritOverdrive,
    };
  });
  const mandala: TomeMandalaVisual | null = state.mandala
    ? {
        x: state.mandala.x, y: state.mandala.y, startY: state.mandala.startY, targetY: state.mandala.targetY,
        diameterPx: TOME_GRAND_MANDALA_DIAMETER_PX, phase: state.mandala.phase,
        progress: Math.min(1, state.mandala.elapsedMs / Math.max(1, state.mandala.durationMs)),
        spinRad: state.mandala.spinRad, isCritOverdrive: true,
      }
    : null;
  const impactBursts: TomeImpactBurstVisual[] = state.bursts.map((b) => ({
    x: b.x, y: b.y, radiusPx: b.radiusPx, isCritOverdrive: b.isCritOverdrive,
    progress: Math.min(1, b.elapsedMs / Math.max(1, b.durationMs)),
  }));

  return {
    grimoire: state.springInitialized
      ? {
          x: state.spring.x, y: state.spring.y, hoverLiftPx: state.hoverLiftPx, state: state.bookState,
          pageFrame: state.pageFrame, flutterActive: state.flutterActive, glowIntensity: state.glowIntensity,
          isCritOverdrive: state.isCritOverdrive, isBacklashFlare: state.isBacklashFlare,
        }
      : null,
    seals, parchmentStrips, mandala, impactBursts,
  };
}
