import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  type RangedBeamBoltVisual, type RangedProjectileVisual, type RangedProjectileVisualKind,
  type RangedTargetRingVisual, type RangedTipSmokeVisual, type RangedVortexVisual,
  WAND_BASE_PALETTE, type WandBacklashBlastVisual,
} from '../render/ranged_renderer.ts';
import type { WandConductorTrailVisual } from '../render/wand_heresy_fx.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import { computeBacklashFloaterY } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';

export const RANGED_WHIFF_DISTANCE_T = 0.7;
export const RANGED_GRAZE_DISTANCE_T = 0.85;
export const WAND_NORMAL_FLIGHT_MS = 280;
export const WAND_NORMAL_RECOIL_IMPULSE_PX_S = 54;
export const WAND_CRIT_BEAM_RECOIL_IMPULSE_PX_S = 62;
export const WAND_CRIT_DESKTOP_BEAM_IMPULSE = 141;
export const WAND_CRIT_PORTRAIT_BEAM_IMPULSE = 99;
export const WAND_CRIT_VORTEX_ACTIVE_START_MS = 860;
export const WAND_CRIT_VORTEX_ACTIVE_END_MS = 1580;
export const WAND_CRIT_BEAM_RELEASE_ACTIVE_MS = 1580;
export const WAND_CRIT_BEAM_DURATION_MS = 560;
export const WAND_BACKLASH_SWELL_START_MS = 60;
export const WAND_BACKLASH_DETONATE_MS = 250;
export const WAND_BACKLASH_BLAST_DURATION_MS = 230;

const WAND_CONDUCTOR_TRAIL_CAP = 10;
const WAND_CRIT_SWEEP_WINDOWS: readonly (readonly [number, number, number])[] = [
  [310, 470, 580],
  [700, 890, 1000],
];

export interface ActiveWandProjectile {
  readonly hitIndex: number; readonly kind: RangedProjectileVisualKind;
  readonly params: BallisticProjectileParams; readonly isCritOverdrive: boolean;
  readonly isWhiff: boolean; readonly isGraze: boolean; readonly isDodged: boolean;
  elapsedMs: number; arrivedHandled: boolean; readonly sample: BallisticProjectileSample;
}
export interface ActiveWandBeam {
  startX: number; startY: number; targetX: number; targetY: number;
  readonly exitX: number; readonly exitY: number; readonly isCritOverdrive: boolean;
  readonly isDodged: boolean; elapsedMs: number; readonly durationMs: number;
}
export interface ActiveWandTargetRing {
  readonly x: number; readonly y: number; readonly isCritOverdrive: boolean;
  elapsedMs: number; readonly durationMs: number;
}
export interface ActiveWandTipSmoke { elapsedMs: number; readonly durationMs: number; }
export interface ActiveWandBacklashBlast {
  readonly x: number; readonly y: number; elapsedMs: number; readonly durationMs: number;
}
export interface WandRunnerState {
  readonly launchedHits: Set<number>; whiffLaunched: boolean; beamLaunched: boolean;
  vortexPullAccumMs: number; vortex: RangedVortexVisual | null;
  beam: ActiveWandBeam | null; tipSmoke: ActiveWandTipSmoke | null;
  backlashSwell: WandBacklashBlastVisual | null;
  backlashDetonate: ActiveWandBacklashBlast | null;
  readonly conductorTrailXY: Float32Array; conductorTrailCount: number; conductorTrailAlpha: number; conductorSweepIdx: number;
  readonly conductorTrailScratch: { xy: Float32Array; count: number; alpha: number; isCritOverdrive: boolean };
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
  const conductorTrailXY = new Float32Array(WAND_CONDUCTOR_TRAIL_CAP * 2);
  return {
    launchedHits: new Set<number>(), whiffLaunched: false, beamLaunched: false, vortexPullAccumMs: 0,
    vortex: null, beam: null, tipSmoke: null, backlashSwell: null, backlashDetonate: null,
    conductorTrailXY, conductorTrailCount: 0, conductorTrailAlpha: 0, conductorSweepIdx: -1,
    conductorTrailScratch: { xy: conductorTrailXY, count: 0, alpha: 0, isCritOverdrive: true },
    projectiles: [], targetRings: [],
  };
}

export function clearWandRunnerState(state: WandRunnerState): void {
  state.launchedHits.clear(); state.whiffLaunched = false; state.beamLaunched = false; state.vortexPullAccumMs = 0;
  state.vortex = null; state.beam = null; state.tipSmoke = null;
  state.backlashSwell = null; state.backlashDetonate = null;
  state.conductorTrailCount = 0; state.conductorTrailAlpha = 0; state.conductorSweepIdx = -1;
  state.projectiles.length = 0; state.targetRings.length = 0;
}

function stepWandCritConductorTrail(state: WandRunnerState, elapsedMs: number, mx: number, my: number): void {
  let activeWin = -1;
  let trailAlpha = 0;
  let recordPt = false;
  for (let i = 0; i < WAND_CRIT_SWEEP_WINDOWS.length; i += 1) {
    const win = WAND_CRIT_SWEEP_WINDOWS[i]!;
    if (elapsedMs >= win[0] && elapsedMs <= win[2]) {
      activeWin = i;
      recordPt = elapsedMs <= win[1];
      trailAlpha = elapsedMs <= win[1]
        ? Math.max(0, Math.min(1, (elapsedMs - win[0]) / Math.max(1, (win[1] - win[0]) * 0.45)))
        : Math.max(0, Math.min(1, 1 - (elapsedMs - win[1]) / Math.max(1, win[2] - win[1])));
      break;
    }
  }
  if (activeWin < 0) { state.conductorSweepIdx = -1; state.conductorTrailCount = 0; state.conductorTrailAlpha = 0; return; }
  if (activeWin !== state.conductorSweepIdx) { state.conductorSweepIdx = activeWin; state.conductorTrailCount = 0; }
  if (recordPt) {
    const prev = state.conductorTrailCount;
    const lx = prev > 0 ? state.conductorTrailXY[(prev - 1) * 2]! : -9999;
    const ly = prev > 0 ? state.conductorTrailXY[(prev - 1) * 2 + 1]! : -9999;
    if (prev === 0 || Math.hypot(mx - lx, my - ly) >= 1.2) {
      if (prev < WAND_CONDUCTOR_TRAIL_CAP) {
        state.conductorTrailXY[prev * 2] = mx; state.conductorTrailXY[prev * 2 + 1] = my; state.conductorTrailCount = prev + 1;
      } else {
        for (let k = 0; k < WAND_CONDUCTOR_TRAIL_CAP - 1; k += 1) {
          state.conductorTrailXY[k * 2] = state.conductorTrailXY[(k + 1) * 2]!;
          state.conductorTrailXY[k * 2 + 1] = state.conductorTrailXY[(k + 1) * 2 + 1]!;
        }
        state.conductorTrailXY[(WAND_CONDUCTOR_TRAIL_CAP - 1) * 2] = mx;
        state.conductorTrailXY[(WAND_CONDUCTOR_TRAIL_CAP - 1) * 2 + 1] = my;
      }
    }
  }
  state.conductorTrailAlpha = trailAlpha;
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
  const sx = cx + Math.cos(ang) * dist;
  const sy = cy + Math.sin(ang) * dist;
  const lifeMs = 120 + rng.nextInt(0, 50);
  const sec = lifeMs * 0.001;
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
  state?: WandRunnerState,
): void {
  const head = attackerRig.getSockets().head;
  const blastX = muzzleX * 0.62 + head.x * 0.38;
  const blastY = muzzleY * 0.62 + head.y * 0.38;
  if (state) {
    state.backlashSwell = null;
    state.backlashDetonate = { x: blastX, y: blastY, elapsedMs: 0, durationMs: WAND_BACKLASH_BLAST_DURATION_MS };
    state.tipSmoke = { elapsedMs: 0, durationMs: 560 };
  }
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 210, layer: 'front', shape: 'ring', x: blastX, y: blastY,
    vx: 0, vy: 0, sizePx: 9, colorHex: '#f97316', lightColorHex: '#f97316', lightRadiusPx: 15, lightIntensity: 0.6, glowBands: 3,
  });
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 240, layer: 'front', shape: 'ring', x: blastX, y: blastY,
    vx: 0, vy: -4, sizePx: 6, colorHex: '#47405c',
  });
  const emberColors = ['#fffbeb', '#fde047', '#f97316', '#dc2626'] as const;
  const sootColors = ['#1c1917', '#47405c', '#736c82'] as const;
  for (let i = 0; i < 18; i += 1) {
    const isSoot = i % 3 === 0;
    const ang = (i / 18) * Math.PI * 2 + (rng.next() - 0.5) * 0.32;
    const spd = (isSoot ? 18 : 28) + rng.next() * (isSoot ? 30 : 48);
    pools.spawnCombatFx({
      priority: i < 6 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: (isSoot ? 280 : 210) + rng.nextInt(0, 140),
      layer: 'front', shape: isSoot ? 'pixel' : i % 2 === 0 ? 'spark_line' : 'shard', x: blastX, y: blastY,
      vx: Math.cos(ang) * spd - 10 * attackerRig.getFacing(), vy: Math.sin(ang) * spd - (isSoot ? 20 : 14),
      gravityPxPerSec2: isSoot ? -16 : 110, dragPerSec: isSoot ? 2.6 : 2.1,
      sizePx: isSoot || i % 4 === 1 ? 2 : 1,
      colorHex: isSoot ? (sootColors[i % sootColors.length] ?? '#47405c') : (emberColors[i % emberColors.length] ?? '#f97316'),
      lightColorHex: isSoot ? null : '#f97316', lightRadiusPx: isSoot ? 0 : 6, lightIntensity: isSoot ? 0 : 0.36, glowBands: 2,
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
    const flight = hitIndex === 0 ? 240 : 220;
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'wand_spark' };
  }
  return null;
}

export function stepWandRunner(ctx: WandStepContext): void {
  const { state, liveAction, attackerRig, defenderRig, muzzleX, muzzleY, aimAngleRad, simDtMs, pools, rng } = ctx;
  const defHb = defenderRig.getSockets().hurtbox;
  const facing = attackerRig.getFacing();

  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const p = state.projectiles[i];
    if (!p) continue;
    p.elapsedMs += simDtMs;
    if (p.isDodged && p.elapsedMs > p.params.flightMs) {
      const postSec = (p.elapsedMs - p.params.flightMs) * 0.001;
      const rawVy = p.params.vy0 + p.params.gravityPxS2 * p.params.flightSec;
      const vyPass = rawVy < -70 ? -70 : rawVy > 50 ? 50 : rawVy;
      p.sample.x = p.params.targetX + p.params.vx * postSec;
      p.sample.y = Math.min(ARENA_FLOOR_Y - 3, p.params.targetY + vyPass * postSec);
      p.sample.vx = p.params.vx;
      p.sample.vy = vyPass;
      p.sample.speedPxS = Math.hypot(p.sample.vx, p.sample.vy);
      p.sample.angleRad = Math.atan2(p.sample.vy, p.sample.vx);
      p.sample.progress = 1;
      p.sample.arrived = false;
      const pastEdge = facing === 1 ? p.sample.x >= LOGICAL_ARENA_WIDTH + 32 : p.sample.x <= -32;
      if (pastEdge || p.elapsedMs >= p.params.flightMs + 1200) state.projectiles.splice(i, 1);
      continue;
    }
    sampleBallisticProjectile(p.params, p.elapsedMs, p.sample);
    if (p.sample.arrived && !p.isDodged) {
      if (!p.arrivedHandled) {
        p.arrivedHandled = true;
        if (p.isWhiff) spawnWandSootSputter(pools, rng, p.sample.x, p.sample.y);
        else if (p.isGraze) { spawnWandGrazeEarlyPopFx(pools, rng, p.sample.x, p.sample.y); state.tipSmoke = { elapsedMs: 0, durationMs: 480 }; }
      }
      state.projectiles.splice(i, 1);
    }
  }
  if (state.beam) {
    state.beam.startX = muzzleX;
    state.beam.startY = muzzleY;
    if (!state.beam.isDodged) {
      state.beam.targetX = defHb.centerX;
      state.beam.targetY = Math.min(ARENA_FLOOR_Y - 4, defHb.centerY);
    }
    state.beam.elapsedMs += simDtMs;
    if (state.beam.elapsedMs >= state.beam.durationMs) state.beam = null;
  }
  if (state.backlashDetonate) {
    state.backlashDetonate.elapsedMs += simDtMs;
    if (state.backlashDetonate.elapsedMs >= state.backlashDetonate.durationMs) state.backlashDetonate = null;
  }
  if (state.tipSmoke) {
    state.tipSmoke.elapsedMs += simDtMs;
    if (state.tipSmoke.elapsedMs >= state.tipSmoke.durationMs) state.tipSmoke = null;
  }
  for (let i = state.targetRings.length - 1; i >= 0; i -= 1) {
    const r = state.targetRings[i];
    if (r) { r.elapsedMs += simDtMs; if (r.elapsedMs >= r.durationMs) state.targetRings.splice(i, 1); }
  }

  if (!liveAction || liveAction.request.weaponId !== 'wand' || liveAction.clipSlot === 'heresy_crit') {
    state.vortex = null;
    state.backlashSwell = null;
    state.conductorTrailCount = 0; state.conductorTrailAlpha = 0; state.conductorSweepIdx = -1;
    return;
  }
  const verdict = liveAction.request.verdict;
  if (verdict === 'Crit') stepWandCritConductorTrail(state, liveAction.elapsedMs, muzzleX, muzzleY);
  else { state.conductorTrailCount = 0; state.conductorTrailAlpha = 0; state.conductorSweepIdx = -1; }
  if (verdict === 'Backlash') {
    state.vortex = null;
    if (liveAction.elapsedMs >= WAND_BACKLASH_SWELL_START_MS && liveAction.elapsedMs < WAND_BACKLASH_DETONATE_MS && state.backlashDetonate === null) {
      const swellP = (liveAction.elapsedMs - WAND_BACKLASH_SWELL_START_MS) / (WAND_BACKLASH_DETONATE_MS - WAND_BACKLASH_SWELL_START_MS);
      state.backlashSwell = { phase: 'swell', x: muzzleX, y: muzzleY, progress: Math.max(0, Math.min(1, swellP)) };
    } else {
      state.backlashSwell = null;
    }
    return;
  }
  state.backlashSwell = null;

  const script = liveAction.script;
  const activeElapsed = liveAction.elapsedMs - script.windupMs;
  if (activeElapsed < 0) { state.vortex = null; return; }

  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 80) {
      state.whiffLaunched = true;
      const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
      const rawWhiffX = muzzleX + (defHb.centerX - muzzleX) * RANGED_WHIFF_DISTANCE_T;
      const whiffX = facing === 1 ? Math.min(frontEdgeX - 24, rawWhiffX) : Math.max(frontEdgeX + 24, rawWhiffX);
      const effT = Math.abs(defHb.centerX - muzzleX) > 1 ? (whiffX - muzzleX) / (defHb.centerX - muzzleX) : RANGED_WHIFF_DISTANCE_T;
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY,
        targetX: whiffX,
        targetY: muzzleY + (defHb.centerY - muzzleY) * effT,
        flightMs: 240, mode: 'tangent', arcHeightPx: 3, floorY: ARENA_FLOOR_Y,
      });
      state.projectiles.push({
        hitIndex: -1, kind: 'wand_whiff_spark', params, isCritOverdrive: false, isWhiff: true, isGraze: false, isDodged: false,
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
      const dx = defHb.centerX - muzzleX;
      const dy = defHb.centerY - muzzleY;
      const fullExitX = facing === 1
        ? Math.max(LOGICAL_ARENA_WIDTH + 110, defHb.centerX + 180)
        : Math.min(-110, defHb.centerX - 180);
      const tExit = Math.abs(dx) > 1 ? (fullExitX - muzzleX) / dx : 2;
      const fullExitY = muzzleY + dy * tExit;
      state.beam = {
        startX: muzzleX, startY: muzzleY, targetX: defHb.centerX, targetY: defHb.centerY,
        exitX: fullExitX, exitY: fullExitY, isCritOverdrive: true,
        isDodged: isHitDodgedForAction(liveAction.request, 2),
        elapsedMs: 0, durationMs: WAND_CRIT_BEAM_DURATION_MS,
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
    const isDodged = isHitDodgedForAction(liveAction.request, i);
    const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
    const targetX = isGraze && !isDodged ? muzzleX + (frontEdgeX - muzzleX) * RANGED_GRAZE_DISTANCE_T : defHb.centerX;
    const targetY = isGraze && !isDodged
      ? muzzleY + (defHb.centerY - muzzleY) * RANGED_GRAZE_DISTANCE_T
      : defHb.centerY + (verdict === 'Crit' ? (i === 0 ? -4 : 4) : 0);
    const params = solveBallisticProjectileParams({
      startX: muzzleX, startY: muzzleY, targetX, targetY,
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: verdict === 'Crit' ? 2 : 3.5, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    state.projectiles.push({
      hitIndex: i, kind: win.kind, params, isCritOverdrive: verdict === 'Crit', isWhiff: false, isGraze, isDodged,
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
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 185, layer: 'front', shape: 'ring',
      x: defHb.centerX, y: defHb.centerY, vx: 0, vy: 0, sizePx: 9,
      colorHex: WAND_BASE_PALETTE.hotCoreHex, lightColorHex: WAND_BASE_PALETTE.glowHex,
      lightRadiusPx: 14, lightIntensity: 0.52, glowBands: 3,
    });
    const burstColors = ['#fffbeb', '#fde047', '#f97316', '#c2410c', '#47405c'] as const;
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
      const spd = 24 + rng.next() * 44;
      const isSoot = i % 5 === 4;
      pools.spawnCombatFx({
        priority: i < 4 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 210 + rng.nextInt(0, 150),
        layer: 'front', shape: isSoot ? 'pixel' : i % 2 === 0 ? 'spark_line' : 'shard',
        x: defHb.centerX + (rng.next() - 0.5) * 6, y: defHb.centerY + (rng.next() - 0.5) * 6,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 18, gravityPxPerSec2: isSoot ? -16 : 90, dragPerSec: 2.0,
        sizePx: i % 2 === 0 ? 2 : 1, colorHex: burstColors[i % burstColors.length] ?? WAND_BASE_PALETTE.coreHex,
        lightColorHex: isSoot ? null : WAND_BASE_PALETTE.glowHex, lightRadiusPx: isSoot ? 0 : 6, lightIntensity: isSoot ? 0 : 0.36, glowBands: 2,
      });
    }
    return;
  }
  if (verdict === 'Crit' && !isFinalHit) {
    const rx = defHb.centerX + (hitIndex === 0 ? -3 : 3);
    const ry = defHb.centerY + (hitIndex === 0 ? -4 : 4);
    state.targetRings.push({ x: rx, y: ry, isCritOverdrive: true, elapsedMs: 0, durationMs: 360 });
    const primeColors = ['#ffffff', '#bae6fd', '#48d6ff', '#0284c7'] as const;
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
      const spd = 26 + rng.next() * 42;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 175 + rng.nextInt(0, 95), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard', x: rx, y: ry,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 120, dragPerSec: 2.1,
        sizePx: i % 3 === 0 ? 2 : 1, colorHex: primeColors[i % primeColors.length] ?? '#48d6ff',
        lightColorHex: '#29b6f6', lightRadiusPx: 6, lightIntensity: 0.36, glowBands: 2,
      });
    }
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
  readonly beamBolt: RangedBeamBoltVisual | null; readonly backlashBlast: WandBacklashBlastVisual | null;
  readonly targetRings: readonly RangedTargetRingVisual[]; readonly tipSmoke: RangedTipSmokeVisual | null;
  readonly conductorTrail: WandConductorTrailVisual | null;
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
        isCritOverdrive: state.beam.isCritOverdrive, isDodged: state.beam.isDodged,
      }
    : null;
  const backlashBlast: WandBacklashBlastVisual | null = state.backlashDetonate
    ? {
        phase: 'detonate', x: state.backlashDetonate.x, y: state.backlashDetonate.y,
        progress: Math.min(1, state.backlashDetonate.elapsedMs / Math.max(1, state.backlashDetonate.durationMs)),
      }
    : state.backlashSwell;
  const targetRings: RangedTargetRingVisual[] = state.targetRings.map((r) => ({
    x: r.x, y: r.y, progress: Math.min(1, r.elapsedMs / Math.max(1, r.durationMs)), isCritOverdrive: r.isCritOverdrive,
  }));
  const tipSmoke: RangedTipSmokeVisual | null = state.tipSmoke
    ? { x: muzzleX, y: muzzleY, progress: Math.min(1, state.tipSmoke.elapsedMs / Math.max(1, state.tipSmoke.durationMs)) }
    : null;
  let conductorTrail: WandConductorTrailVisual | null = null;
  if (state.conductorTrailCount >= 2 && state.conductorTrailAlpha > 0.04) {
    state.conductorTrailScratch.count = state.conductorTrailCount;
    state.conductorTrailScratch.alpha = state.conductorTrailAlpha;
    conductorTrail = state.conductorTrailScratch;
  }
  return { projectiles, vortex: state.vortex, beamBolt, backlashBlast, targetRings, tipSmoke, conductorTrail };
}
