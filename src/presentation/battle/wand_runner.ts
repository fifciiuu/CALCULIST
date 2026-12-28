import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  type RangedBeamBoltVisual, type RangedProjectileVisual, type RangedProjectileVisualKind,
  type RangedTargetRingVisual, type RangedTipSmokeVisual, type RangedVortexVisual, WAND_BASE_PALETTE,
} from '../render/ranged_renderer.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import type { LiveActionState } from './choreographer_fx.ts';
import { computeBacklashFloaterY } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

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

export interface ActiveWandProjectile {
  readonly hitIndex: number; readonly kind: RangedProjectileVisualKind;
  readonly params: BallisticProjectileParams; readonly isCritOverdrive: boolean;
  readonly isWhiff: boolean; readonly isGraze: boolean;
  elapsedMs: number; arrivedHandled: boolean; readonly sample: BallisticProjectileSample;
}
export interface ActiveWandBeam {
  startX: number; startY: number; readonly targetX: number; readonly targetY: number;
  exitX: number; exitY: number; readonly pierceExt: number; readonly isCritOverdrive: boolean;
  elapsedMs: number; readonly durationMs: number;
}
export interface ActiveWandTargetRing {
  readonly x: number; readonly y: number; readonly isCritOverdrive: boolean;
  elapsedMs: number; readonly durationMs: number;
}
export interface ActiveWandTipSmoke { elapsedMs: number; readonly durationMs: number; }
export interface WandRunnerState {
  readonly launchedHits: Set<number>; whiffLaunched: boolean; beamLaunched: boolean;
  vortexPullAccumMs: number; vortex: RangedVortexVisual | null;
  beam: ActiveWandBeam | null; tipSmoke: ActiveWandTipSmoke | null;
  readonly projectiles: ActiveWandProjectile[]; readonly targetRings: ActiveWandTargetRing[];
}
export interface WandStepContext {
  readonly state: WandRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly muzzleX: number; readonly muzzleY: number; readonly aimAngleRad: number;
  readonly simDtMs: number; readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

export function createWandRunnerState(): WandRunnerState {
  return {
    launchedHits: new Set<number>(), whiffLaunched: false, beamLaunched: false, vortexPullAccumMs: 0,
    vortex: null, beam: null, tipSmoke: null, projectiles: [], targetRings: [],
  };
}

export function clearWandRunnerState(state: WandRunnerState): void {
  state.launchedHits.clear(); state.whiffLaunched = false; state.beamLaunched = false; state.vortexPullAccumMs = 0;
  state.vortex = null; state.beam = null; state.tipSmoke = null;
  state.projectiles.length = 0; state.targetRings.length = 0;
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
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

function resolveWandHitLaunchWindow(
  verdict: MeleeVerdict, hitIndex: number, hit: ActionHit,
): { readonly launchActiveMs: number; readonly flightMs: number; readonly kind: RangedProjectileVisualKind } | null {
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

export function stepWandRunner(ctx: WandStepContext): void {
  const { state, liveAction, attackerRig, defenderRig, muzzleX, muzzleY, aimAngleRad, simDtMs, pools, rng } = ctx;
  const defHb = defenderRig.getSockets().hurtbox;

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
    state.beam.startX = muzzleX; state.beam.startY = muzzleY;
    const bdx = state.beam.targetX - muzzleX; const bdy = state.beam.targetY - muzzleY;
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

  if (!liveAction || liveAction.request.weaponId !== 'wand') { state.vortex = null; return; }
  const verdict = liveAction.request.verdict;
  const script = liveAction.script;
  const activeElapsed = liveAction.elapsedMs - script.windupMs;
  if (activeElapsed < 0) { state.vortex = null; return; }

  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 80) {
      state.whiffLaunched = true;
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY,
        targetX: muzzleX + (defHb.centerX - muzzleX) * RANGED_WHIFF_DISTANCE_T,
        targetY: muzzleY + (defHb.centerY - muzzleY) * RANGED_WHIFF_DISTANCE_T,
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

  if (verdict === 'Crit') {
    if (activeElapsed >= WAND_CRIT_VORTEX_ACTIVE_START_MS && activeElapsed < WAND_CRIT_VORTEX_ACTIVE_END_MS) {
      const p = (activeElapsed - WAND_CRIT_VORTEX_ACTIVE_START_MS) / (WAND_CRIT_VORTEX_ACTIVE_END_MS - WAND_CRIT_VORTEX_ACTIVE_START_MS);
      state.vortex = { x: muzzleX, y: muzzleY, progress: p, angleRad: aimAngleRad, isCritOverdrive: true };
      state.vortexPullAccumMs += simDtMs;
      while (state.vortexPullAccumMs >= 36) { state.vortexPullAccumMs -= 36; spawnWandVortexPullParticle(pools, rng, muzzleX, muzzleY); }
    } else {
      state.vortex = null;
    }
    if (!state.beamLaunched && activeElapsed >= WAND_CRIT_BEAM_RELEASE_ACTIVE_MS) {
      state.beamLaunched = true;
      const dx = defHb.centerX - muzzleX; const dy = defHb.centerY - muzzleY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const pierceExt = Math.max(22, defHb.width * 0.75 + 14);
      state.beam = {
        startX: muzzleX, startY: muzzleY, targetX: defHb.centerX, targetY: defHb.centerY,
        exitX: defHb.centerX + (dx / dist) * pierceExt, exitY: defHb.centerY + (dy / dist) * pierceExt,
        pierceExt, isCritOverdrive: true, elapsedMs: 0, durationMs: WAND_CRIT_BEAM_DURATION_MS,
      };
      ctx.onTriggerRecoil('crit', WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S);
    }
  } else {
    state.vortex = null;
  }

  for (let i = 0; i < script.hits.length; i += 1) {
    const hit = script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveWandHitLaunchWindow(verdict, i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);
    const isGraze = verdict === 'Graze';
    const frontEdgeX = attackerRig.getFacing() === 1 ? defHb.x : defHb.x + defHb.width;
    const targetX = isGraze ? muzzleX + (frontEdgeX - muzzleX) * RANGED_GRAZE_DISTANCE_T : defHb.centerX;
    const targetY = isGraze
      ? muzzleY + (defHb.centerY - muzzleY) * RANGED_GRAZE_DISTANCE_T
      : defHb.centerY + (verdict === 'Crit' ? (i === 0 ? -4 : 4) : 0);
    const params = solveBallisticProjectileParams({
      startX: muzzleX, startY: muzzleY, targetX, targetY,
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: verdict === 'Crit' ? 2 : 3.5, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    state.projectiles.push({
      hitIndex: i, kind: win.kind, params, isCritOverdrive: verdict === 'Crit', isWhiff: false, isGraze,
      elapsedMs: initElapsed, arrivedHandled: false, sample: sampleBallisticProjectile(params, initElapsed),
    });
    if (verdict === 'Normal') ctx.onTriggerRecoil('normal', WAND_NORMAL_RECOIL_IMPULSE_PX_S);
  }
}

export function onWandImpactGate(input: {
  readonly state: WandRunnerState; readonly verdict: MeleeVerdict; readonly hitIndex: number;
  readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, verdict, hitIndex, isFinalHit, triggerLethalNow, hitDodged, defenderRig, pools, rng } = input;
  if (hitDodged) return;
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

export function buildWandVisualParts(
  state: WandRunnerState, muzzleX: number, muzzleY: number,
): {
  readonly projectiles: readonly RangedProjectileVisual[]; readonly vortex: RangedVortexVisual | null;
  readonly beamBolt: RangedBeamBoltVisual | null; readonly targetRings: readonly RangedTargetRingVisual[];
  readonly tipSmoke: RangedTipSmokeVisual | null;
} {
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
  const tipSmoke: RangedTipSmokeVisual | null = state.tipSmoke
    ? { x: muzzleX, y: muzzleY, progress: Math.min(1, state.tipSmoke.elapsedMs / Math.max(1, state.tipSmoke.durationMs)) }
    : null;
  return { projectiles, vortex: state.vortex, beamBolt, targetRings, tipSmoke };
}
