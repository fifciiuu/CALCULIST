import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type PropSpringState, applyPropHitJolt, createPropSpringState, resetPropSpring, stepPropSpring,
} from '../physics/secondary_springs.ts';
import {
  ASTRAL_ORB_BASE_PALETTE, ASTRAL_ORB_FLOURISH_SNAP_MS,
  type AstralOrbBacklashPulseVisual, type AstralOrbCollapsingStarVisual,
  type AstralOrbCosmicMoteVisual, type AstralOrbCritShardVisual,
  type AstralOrbGravitySphereVisual, type AstralOrbImpactBurstVisual,
  type AstralOrbMoteSample, type AstralOrbReformVisual, type AstralOrbSceneSnapshot,
  type AstralOrbSmokeCurlVisual, type AstralOrbSphereKind, type AstralOrbTrailPoint,
  computeAstralOrbRayHalfWidthPx,
} from '../render/astral_orb_fx.ts';
import { ASTRAL_ORB_HERESY_ORB_RELEASE_MS, ASTRAL_ORB_HERESY_REFORM_START_MS } from '../render/clips/astral_orb_heresy_clip.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import {
  ASTRAL_ORB_BACKLASH_IMPLODE_DURATION_MS, ASTRAL_ORB_BACKLASH_IMPLODE_MS,
  ASTRAL_ORB_BACKLASH_PINCH_START_MS, ASTRAL_ORB_COMET_FLIGHT_MS, ASTRAL_ORB_GRAZE_FLIGHT_MS,
  ASTRAL_ORB_HITSTOP_CREEP_SCALE, ASTRAL_ORB_NORMAL_FLIGHT_MS, ASTRAL_ORB_REFORM_DURATION_MS,
  ASTRAL_ORB_REFORM_SNAP_FRAC, ASTRAL_ORB_TORSO_CLEARANCE_PX, ASTRAL_ORB_WHIFF_FLIGHT_MS,
  type ActiveOrbBacklashImplode, type ActiveOrbBurst, type ActiveOrbCosmicMote,
  type ActiveOrbReform, type ActiveOrbSmoke,
  computeOrbSafeOverheadY, pushOrbCosmicMote, resolveOrbHitWindow,
  spawnAstralOrbBacklashFx, spawnOrbGravityWellPullMote, spawnOrbGrazeWaveFx, spawnOrbWhiffGrayPuff,
  stepAstralOrbHitstopParticles,
} from './astral_orb_motes.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import type { DefenderSkidTracker } from './defender_cue_runner.ts';

export {
  ASTRAL_ORB_BACKLASH_IMPLODE_DURATION_MS, ASTRAL_ORB_BACKLASH_IMPLODE_MS,
  ASTRAL_ORB_BACKLASH_PINCH_START_MS, ASTRAL_ORB_COMET_FLIGHT_MS, ASTRAL_ORB_GRAZE_FLIGHT_MS,
  ASTRAL_ORB_HITSTOP_CREEP_SCALE, ASTRAL_ORB_NORMAL_FLIGHT_MS, ASTRAL_ORB_REFORM_DURATION_MS,
  ASTRAL_ORB_REFORM_SNAP_FRAC, ASTRAL_ORB_TORSO_CLEARANCE_PX, ASTRAL_ORB_WHIFF_FLIGHT_MS,
  computeOrbSafeOverheadY, spawnAstralOrbBacklashFx, stepAstralOrbHitstopParticles,
};

export const ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS = 980;
export const ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS = 1940;
export const ASTRAL_ORB_CRIT_SHARD3_DIVE_MS = 260;
export const ASTRAL_ORB_CRIT_RING_BLOOM_MS = 180;
export const ASTRAL_ORB_CRIT_COLLAPSE_DURATION_MS = 440;
export const ASTRAL_ORB_NORMAL_RECOIL_IMPULSE_PX_S = 52;
export const ASTRAL_ORB_CRIT_RECOIL_IMPULSE_PX_S = 64;

interface ActiveGravitySphere {
  readonly hitIndex: number; readonly kind: AstralOrbSphereKind; readonly params: BallisticProjectileParams;
  readonly radiusPx: number; readonly isWhiff: boolean; readonly isGraze: boolean; readonly isDodged: boolean;
  readonly facing: 1 | -1; elapsedMs: number; pulsePhaseRad: number; moteAccumMs: number;
  arrivedHandled: boolean; readonly sample: BallisticProjectileSample;
}
interface ActiveCometShard {
  readonly shardIndex: 0 | 1; readonly hitIndex: number; readonly params: BallisticProjectileParams;
  readonly curveAmpY: number; readonly safeCeilingY: number; readonly isDodged: boolean; readonly facing: 1 | -1;
  elapsedMs: number; moteAccumMs: number; arrivedHandled: boolean;
  readonly sample: BallisticProjectileSample; readonly trail: AstralOrbTrailPoint[];
}
interface ActiveCollapsingStar {
  x: number; y: number; readonly startY: number; readonly targetY: number; readonly focusY: number;
  readonly beamHalfWidthPx: number; readonly direction: 'up' | 'down';
  phase: 'inhale' | 'collapse'; elapsedMs: number; readonly durationMs: number; spinRad: number;
}

export interface AstralOrbRunnerState {
  readonly spring: PropSpringState; springInitialized: boolean; lastPostStepSpringX: number; lastEntryRootX: number;
  phaseRad: number; bobFrame: number; glowIntensity: number; surrenderDimT: number; isCritOverdrive: boolean;
  isBacklashFlare: boolean; orbHidden: boolean; handheldReleased: boolean; reformStartedForAction: boolean;
  lastActionRef: LiveActionState | null; reform: ActiveOrbReform | null; snapJoltFired: boolean;
  whiffLaunched: boolean; starCollapseLaunched: boolean; starPullAccumMs: number; orbMoteAccumMs: number;
  backlashPinch: AstralOrbBacklashPulseVisual | null; backlashImplode: ActiveOrbBacklashImplode | null;
  readonly launchedHits: Set<number>; readonly spheres: ActiveGravitySphere[];
  readonly stagingShards: AstralOrbCritShardVisual[]; readonly cometShards: ActiveCometShard[];
  readonly shard3Trail: AstralOrbTrailPoint[]; collapsingStar: ActiveCollapsingStar | null;
  readonly bursts: ActiveOrbBurst[]; readonly cosmicMotes: ActiveOrbCosmicMote[]; smokeCurl: ActiveOrbSmoke | null;
}

export interface AstralOrbStepContext {
  readonly state: AstralOrbRunnerState; readonly liveAction: LiveActionState | null;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly lanePreset: LanePreset;
  readonly simDtMs: number; readonly simTimeMs: number; readonly victoryFlourishElapsedMs: number;
  readonly whiffDistanceT: number; readonly grazeDistanceT: number;
  readonly isEquipped?: boolean | undefined; readonly suppressAmbientMotes?: boolean | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function createAstralOrbRunnerState(): AstralOrbRunnerState {
  return {
    spring: createPropSpringState({ omegaRadS: 18, maxJoltSpeedPxS: 180, maxDisplacementPx: 26 }),
    springInitialized: false, lastPostStepSpringX: 0, lastEntryRootX: 0, phaseRad: 0, bobFrame: 0, glowIntensity: 0.36,
    surrenderDimT: 0, isCritOverdrive: false, isBacklashFlare: false, orbHidden: false, handheldReleased: false,
    reformStartedForAction: false, lastActionRef: null, reform: null, snapJoltFired: false, whiffLaunched: false,
    starCollapseLaunched: false, starPullAccumMs: 0, orbMoteAccumMs: 0, backlashPinch: null, backlashImplode: null,
    launchedHits: new Set<number>(), spheres: [], stagingShards: [], cometShards: [], shard3Trail: [],
    collapsingStar: null, bursts: [], cosmicMotes: [], smokeCurl: null,
  };
}

export function clearAstralOrbRunnerState(state: AstralOrbRunnerState): void {
  state.springInitialized = false; state.lastPostStepSpringX = 0; state.lastEntryRootX = 0; state.glowIntensity = 0.36;
  state.surrenderDimT = 0; state.isCritOverdrive = false; state.isBacklashFlare = false; state.orbHidden = false;
  state.handheldReleased = false; state.reformStartedForAction = false; state.lastActionRef = null; state.reform = null;
  state.snapJoltFired = false; state.whiffLaunched = false; state.starCollapseLaunched = false; state.starPullAccumMs = 0;
  state.orbMoteAccumMs = 0; state.backlashPinch = null; state.backlashImplode = null;
  state.launchedHits.clear(); state.spheres.length = 0; state.stagingShards.length = 0;
  state.cometShards.length = 0; state.shard3Trail.length = 0; state.collapsingStar = null; state.bursts.length = 0;
  state.cosmicMotes.length = 0; state.smokeCurl = null;
}

export function stepAstralOrbRunner(ctx: AstralOrbStepContext): { readonly muzzleX: number; readonly muzzleY: number } {
  const { state, liveAction, attackerRig, defenderRig, lanePreset, simDtMs, simTimeMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  pools.registerHitstopStepper('astral_orb', (dtMs, hitstopActive) => {
    if (hitstopActive) stepAstralOrbHitstopParticles(state, dtMs, true);
  });
  const sockets = attackerRig.getSockets();
  const handMain = sockets.hand_main; const handOff = sockets.hand_off; const head = sockets.head;
  const facing = attackerRig.getFacing(); const verdict = liveAction?.request.verdict ?? null;
  const isOrbAction = liveAction !== null && liveAction.request.weaponId === 'astral_orb';
  const isOrbHeresy = isOrbAction && liveAction.clipSlot === 'heresy_crit';
  const activeElapsed = liveAction ? liveAction.elapsedMs - liveAction.script.windupMs : -1;
  const rootX = attackerRig.getRootX(); const isEquipped = ctx.isEquipped !== false;
  // Unwind prior-tick post-step recoil shift so spring & reform stay 1:1 locked to live palm coords
  const unwoundShiftX = state.springInitialized ? (state.spring.x - state.lastPostStepSpringX) - (rootX - state.lastEntryRootX) : 0;
  if (state.springInitialized && Math.abs(unwoundShiftX) > 1e-6) { state.spring.x -= unwoundShiftX; state.spring.targetX -= unwoundShiftX; }

  if (isOrbAction && state.lastActionRef !== liveAction) {
    state.lastActionRef = liveAction; state.handheldReleased = false; state.reformStartedForAction = false; state.reform = null; state.shard3Trail.length = 0;
  } else if (!isOrbAction && state.lastActionRef !== null) {
    state.lastActionRef = null; state.shard3Trail.length = 0;
  }

  state.phaseRad = (state.phaseRad + (simDtMs / 1000) * 2.8) % (Math.PI * 2);
  state.bobFrame = Math.floor(Math.max(0, simTimeMs) / (1000 / 12)) % 12;
  state.stagingShards.length = 0;

  const phaseBob = Math.sin((state.bobFrame / 12) * Math.PI * 2 + 0.9) * 1.1;
  const rawPalmX = handMain.x + 2.8 * facing;
  const palmTargetX = (rawPalmX - rootX) * facing < ASTRAL_ORB_TORSO_CLEARANCE_PX ? rootX + ASTRAL_ORB_TORSO_CLEARANCE_PX * facing : rawPalmX;
  const palmTargetY = computeOrbSafeOverheadY(lanePreset, handMain.y - 4.2 + phaseBob, 6);
  let targetX = palmTargetX; let targetY = palmTargetY;
  let glowIntensity = 0.36; let isCritOverdrive = false; let isBacklashFlare = false; let orbHidden = false;
  const isBacklash = isOrbAction && verdict === 'Backlash';

  if (victoryFlourishElapsedMs >= 0) {
    state.handheldReleased = false; state.reform = null;
    if (victoryFlourishElapsedMs < ASTRAL_ORB_FLOURISH_SNAP_MS) {
      orbHidden = true; state.snapJoltFired = false;
      targetX = palmTargetX; targetY = computeOrbSafeOverheadY(lanePreset, handMain.y - 7.0, 6);
    } else {
      orbHidden = false; glowIntensity = victoryFlourishElapsedMs < ASTRAL_ORB_FLOURISH_SNAP_MS + 320 ? 0.62 : 0.38;
      if (!state.snapJoltFired) { state.snapJoltFired = true; applyPropHitJolt(state.spring, 0, -52); }
    }
  } else if (isOrbAction && liveAction) {
    if (isOrbHeresy) {
      isCritOverdrive = true;
      if (liveAction.elapsedMs < ASTRAL_ORB_HERESY_ORB_RELEASE_MS) {
        const u = clamp01(liveAction.elapsedMs / ASTRAL_ORB_HERESY_ORB_RELEASE_MS);
        targetX = palmTargetX + 3 * u * facing; targetY = computeOrbSafeOverheadY(lanePreset, palmTargetY - 9 * u, 8);
      } else if (!state.reformStartedForAction) state.handheldReleased = true;
      glowIntensity = state.handheldReleased ? 0.64 : 0.48;
    } else if (verdict === 'Crit') {
      isCritOverdrive = true;
      const overheadX = rootX + Math.max(ASTRAL_ORB_TORSO_CLEARANCE_PX, 6) * facing;
      const overheadY = computeOrbSafeOverheadY(lanePreset, head.y - 14, 8);
      if (liveAction.elapsedMs < 220) {
        const u = clamp01(liveAction.elapsedMs / 220);
        targetX = palmTargetX + (overheadX - palmTargetX) * u; targetY = palmTargetY + (overheadY - palmTargetY) * u;
      } else if (!state.reformStartedForAction) state.handheldReleased = true;
      glowIntensity = state.handheldReleased ? 0.64 : 0.42;
    } else if (verdict === 'Backlash') {
      isBacklashFlare = liveAction.elapsedMs >= ASTRAL_ORB_BACKLASH_PINCH_START_MS && liveAction.elapsedMs <= 390;
      glowIntensity = isBacklashFlare ? 0.68 : 0.24;
      if (liveAction.elapsedMs >= ASTRAL_ORB_BACKLASH_PINCH_START_MS && liveAction.elapsedMs < ASTRAL_ORB_BACKLASH_IMPLODE_MS && state.backlashImplode === null) {
        const p = clamp01((liveAction.elapsedMs - ASTRAL_ORB_BACKLASH_PINCH_START_MS) / (ASTRAL_ORB_BACKLASH_IMPLODE_MS - ASTRAL_ORB_BACKLASH_PINCH_START_MS));
        targetX = (handMain.x + handOff.x) * 0.5 + 0.8 * facing + Math.sin(p * 42) * 1.1;
        targetY = computeOrbSafeOverheadY(lanePreset, Math.min(handMain.y, handOff.y) - 2.6 + Math.cos(p * 37) * 0.9, 6);
      }
    } else { glowIntensity = activeElapsed >= 0 ? 0.5 : 0.36; }
  } else { state.snapJoltFired = false; }

  targetY = computeOrbSafeOverheadY(lanePreset, targetY, 6);
  if (!isBacklash && (targetX - rootX) * facing < ASTRAL_ORB_TORSO_CLEARANCE_PX) targetX = rootX + ASTRAL_ORB_TORSO_CLEARANCE_PX * facing;

  const muzzleX = (state.springInitialized ? state.spring.x : targetX) + 2 * facing;
  const muzzleY = state.springInitialized ? state.spring.y : targetY;
  stepActiveOrbVfx(state, simDtMs, pools, rng);

  if (isOrbAction && liveAction && !isOrbHeresy) {
    const defHb = defenderRig.getSockets().hurtbox;
    if (verdict === 'Crit') {
      stepAstralOrbCritChoreography(ctx, activeElapsed, defHb, facing);
    } else if (activeElapsed >= 0 && verdict === 'Whiff') {
      if (!state.whiffLaunched && activeElapsed >= 90) {
        state.whiffLaunched = true;
        state.handheldReleased = true;
        const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
        const rawWhiffX = muzzleX + (defHb.centerX - muzzleX) * ctx.whiffDistanceT;
        const whiffX = facing === 1 ? Math.min(frontEdgeX - 24, rawWhiffX) : Math.max(frontEdgeX + 24, rawWhiffX);
        const effT = Math.abs(defHb.centerX - muzzleX) > 1 ? (whiffX - muzzleX) / (defHb.centerX - muzzleX) : ctx.whiffDistanceT;
        const params = solveBallisticProjectileParams({
          startX: muzzleX, startY: muzzleY, targetX: whiffX,
          targetY: muzzleY + (defHb.centerY - muzzleY) * effT,
          flightMs: ASTRAL_ORB_WHIFF_FLIGHT_MS, mode: 'spin', arcHeightPx: 5, floorY: ARENA_FLOOR_Y,
        });
        state.spheres.push({
          hitIndex: -1, kind: 'orb_whiff', params, radiusPx: 4.5, isWhiff: true, isGraze: false, isDodged: false,
          facing, elapsedMs: 0, pulsePhaseRad: 0, moteAccumMs: 0, arrivedHandled: false,
          sample: sampleBallisticProjectile(params, 0),
        });
      }
    } else if (activeElapsed >= 0 && (verdict === 'Normal' || verdict === 'Graze')) {
      for (let i = 0; i < liveAction.script.hits.length; i += 1) {
        const hit = liveAction.script.hits[i];
        if (!hit || state.launchedHits.has(i)) continue;
        const win = resolveOrbHitWindow(verdict, i, hit);
        if (!win || win.kind === 'crit_comet' || activeElapsed < win.launchActiveMs) continue;
        state.launchedHits.add(i);
        state.handheldReleased = true;
        const isGraze = verdict === 'Graze';
        const isDodged = isHitDodgedForAction(liveAction.request, i);
        const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
        const tx = isGraze && !isDodged ? muzzleX + (frontEdgeX - muzzleX) * ctx.grazeDistanceT : defHb.centerX;
        const ty = isGraze && !isDodged ? muzzleY + (defHb.centerY - muzzleY) * ctx.grazeDistanceT : defHb.centerY;
        const params = solveBallisticProjectileParams({
          startX: muzzleX, startY: muzzleY, targetX: tx, targetY: ty,
          flightMs: win.flightMs, mode: 'spin', arcHeightPx: isGraze ? 3 : 6, floorY: ARENA_FLOOR_Y,
        });
        const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
        state.spheres.push({
          hitIndex: i, kind: win.kind, params, radiusPx: isGraze ? 5.2 : 6.2,
          isWhiff: false, isGraze, isDodged, facing, elapsedMs: initElapsed, pulsePhaseRad: 0, moteAccumMs: 24,
          arrivedHandled: false, sample: sampleBallisticProjectile(params, initElapsed),
        });
        if (verdict === 'Normal') ctx.onTriggerRecoil('normal', ASTRAL_ORB_NORMAL_RECOIL_IMPULSE_PX_S);
      }
    }
  }

  // Trigger 240ms Cosmic Reform Condensation right after Normal/Graze/Whiff sphere or Crit Collapsing Star resolves
  if (state.handheldReleased && !state.reformStartedForAction && victoryFlourishElapsedMs < 0) {
    const critResolved = isOrbHeresy && liveAction
      ? liveAction.elapsedMs >= ASTRAL_ORB_HERESY_REFORM_START_MS
      : isOrbAction && verdict === 'Crit'
        ? state.starCollapseLaunched &&
          state.collapsingStar === null &&
          !state.cometShards.some((sh) => !sh.isDodged || sh.elapsedMs < sh.params.flightMs + 120)
        : !state.spheres.some((s) => !s.isDodged || s.elapsedMs < s.params.flightMs + 140);
    if (critResolved) {
      state.reformStartedForAction = true;
      state.reform = {
        x: palmTargetX + unwoundShiftX, y: palmTargetY, elapsedMs: 0,
        durationMs: ASTRAL_ORB_REFORM_DURATION_MS,
        isCritOverdrive: isOrbAction && verdict === 'Crit', snappedIn: false,
      };
    }
  }

  if (state.reform) {
    state.reform.x = palmTargetX + unwoundShiftX; state.reform.y = palmTargetY;
    state.reform.elapsedMs += simDtMs;
    const rp = clamp01(state.reform.elapsedMs / Math.max(1, state.reform.durationMs));
    if (rp < ASTRAL_ORB_REFORM_SNAP_FRAC) {
      orbHidden = true;
    } else {
      if (!state.reform.snappedIn) {
        state.reform.snappedIn = true; state.handheldReleased = false;
        resetPropSpring(state.spring, palmTargetX, palmTargetY); state.springInitialized = true;
      }
      orbHidden = false;
      glowIntensity = Math.max(glowIntensity, 0.36 + 0.28 * (1 - clamp01((rp - ASTRAL_ORB_REFORM_SNAP_FRAC) / (1 - ASTRAL_ORB_REFORM_SNAP_FRAC))));
    }
    if (state.reform.elapsedMs >= state.reform.durationMs) state.reform = null;
  } else if (state.handheldReleased) orbHidden = true;

  if (!state.springInitialized || (orbHidden && !isBacklash)) {
    resetPropSpring(state.spring, targetX, targetY); state.springInitialized = true;
  } else {
    stepPropSpring(state.spring, targetX, targetY, simDtMs, false);
    if (!isBacklash && (state.spring.x - rootX) * facing < ASTRAL_ORB_TORSO_CLEARANCE_PX) {
      state.spring.x = rootX + ASTRAL_ORB_TORSO_CLEARANCE_PX * facing;
      if (state.spring.vx * facing < 0) state.spring.vx = 0;
    }
  }
  state.lastPostStepSpringX = state.spring.x; state.lastEntryRootX = rootX;
  if (state.reform?.snappedIn) { state.reform.x = state.spring.x + unwoundShiftX; state.reform.y = state.spring.y; }
  state.glowIntensity = glowIntensity; state.surrenderDimT = 0; state.isCritOverdrive = isCritOverdrive;
  state.isBacklashFlare = isBacklashFlare; state.orbHidden = orbHidden;

  if (isOrbAction && liveAction && verdict === 'Backlash' && liveAction.elapsedMs >= ASTRAL_ORB_BACKLASH_PINCH_START_MS && liveAction.elapsedMs < ASTRAL_ORB_BACKLASH_IMPLODE_MS && state.backlashImplode === null) {
    const p = clamp01((liveAction.elapsedMs - ASTRAL_ORB_BACKLASH_PINCH_START_MS) / (ASTRAL_ORB_BACKLASH_IMPLODE_MS - ASTRAL_ORB_BACKLASH_PINCH_START_MS));
    state.backlashPinch = { phase: 'pinch', x: state.spring.x, y: state.spring.y, progress: p };
  } else state.backlashPinch = null;

  if (isEquipped && !ctx.suppressAmbientMotes && !orbHidden && simDtMs > 0) {
    state.orbMoteAccumMs += simDtMs;
    const interval = isCritOverdrive || isBacklashFlare ? 72 : 120;
    if (state.orbMoteAccumMs >= interval) {
      state.orbMoteAccumMs -= interval;
      const a = state.phaseRad + rng.next() * Math.PI * 2;
      pushOrbCosmicMote(state, {
        kind: 'orbit_dust', x: state.spring.x + Math.cos(a) * 7.2, y: state.spring.y + Math.sin(a) * 2.8,
        vx: -Math.sin(a) * 10 + (rng.next() - 0.5) * 6, vy: -8 - rng.next() * 8,
        gravity: -4, drag: 1.5, sizePx: rng.next() > 0.55 ? 2 : 1,
        isCritOverdrive, isBacklash: isBacklashFlare, maxLifeMs: 360 + rng.nextInt(0, 90), dissolving: false,
      });
    }
  }

  return { muzzleX: state.spring.x + 2 * facing, muzzleY: state.spring.y };
}

function stepAstralOrbCritChoreography(
  ctx: AstralOrbStepContext, activeElapsed: number,
  defHb: { readonly x: number; readonly y: number; readonly width: number; readonly centerX: number; readonly centerY: number },
  facing: 1 | -1,
): void {
  const { state, liveAction, attackerRig, lanePreset, simDtMs, pools, rng } = ctx;
  if (!liveAction) return;
  const safeCeil = getSafeCeilingY(lanePreset);
  const splitCenterX = attackerRig.getRootX() + 6 * facing;
  const splitCenterY = computeOrbSafeOverheadY(lanePreset, attackerRig.getSockets().head.y - 14, 10);

  if (liveAction.elapsedMs >= 220 && activeElapsed < ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS) {
    const spread = 10.5 * clamp01((liveAction.elapsedMs - 220) / 220);
    const rot = (liveAction.elapsedMs / 1000) * 3.8 * facing;
    for (let idx = 0; idx < 3; idx += 1) {
      if (idx < 2 && state.launchedHits.has(idx)) continue;
      const a = rot + (idx * Math.PI * 2) / 3 - Math.PI * 0.5;
      state.stagingShards.push({
        shardIndex: idx as 0 | 1 | 2, x: splitCenterX + Math.cos(a) * spread,
        y: Math.max(safeCeil + 6, splitCenterY + Math.sin(a) * (spread * 0.58)),
        angleRad: a + Math.PI * 0.5, scale: 0.92, diving: false, trail: [],
      });
    }
  }
  if (activeElapsed < 0) return;

  for (let i = 0; i < 2; i += 1) {
    const hit = liveAction.script.hits[i];
    if (!hit || state.launchedHits.has(i)) continue;
    const win = resolveOrbHitWindow('Crit', i, hit);
    if (!win || activeElapsed < win.launchActiveMs) continue;
    state.launchedHits.add(i);
    const startX = splitCenterX + (i === 0 ? 3 : -1) * facing;
    const startY = i === 0
      ? Math.min(ARENA_FLOOR_Y - 12, splitCenterY + 8)
      : Math.max(safeCeil + 6, splitCenterY - 6);
    const params = solveBallisticProjectileParams({
      startX, startY, targetX: defHb.centerX,
      targetY: i === 0 ? Math.min(ARENA_FLOOR_Y - 10, defHb.centerY + 6) : Math.max(safeCeil + 10, defHb.centerY - 6),
      flightMs: win.flightMs, mode: 'tangent', arcHeightPx: 0, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    const sample = sampleBallisticProjectile(params, initElapsed);
    state.cometShards.push({
      shardIndex: i as 0 | 1, hitIndex: i, params, curveAmpY: i === 0 ? 22 : -26, safeCeilingY: safeCeil,
      isDodged: isHitDodgedForAction(liveAction.request, i), facing,
      elapsedMs: initElapsed, moteAccumMs: 18, arrivedHandled: false, sample, trail: [{ x: sample.x, y: sample.y }],
    });
  }

  const starX = defHb.centerX;
  const rayTopY = safeCeil + 4;
  const beamHalfW = computeAstralOrbRayHalfWidthPx(defHb.width * 0.5);
  if (activeElapsed >= ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS && activeElapsed < ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS) {
    const inhaleElapsed = activeElapsed - ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS;
    const diveStartX = splitCenterX + 8 * facing;
    const diveStartY = Math.max(safeCeil + 8, splitCenterY - 2);
    const ctrlX = diveStartX + (starX - diveStartX) * 0.56;
    const ctrlY = Math.max(safeCeil + 8, diveStartY - 22);
    const endY = ARENA_FLOOR_Y - 2;
    let curX = starX; let curY = ARENA_FLOOR_Y;
    if (inhaleElapsed < ASTRAL_ORB_CRIT_SHARD3_DIVE_MS) {
      const rawU = clamp01(inhaleElapsed / ASTRAL_ORB_CRIT_SHARD3_DIVE_MS);
      const u = rawU * (0.68 + 0.32 * rawU);
      const inv = 1 - u;
      curX = inv * inv * diveStartX + 2 * inv * u * ctrlX + u * u * starX;
      curY = Math.min(endY, Math.max(safeCeil + 6, inv * inv * diveStartY + 2 * inv * u * ctrlY + u * u * endY));
      const tx = 2 * inv * (ctrlX - diveStartX) + 2 * u * (starX - ctrlX);
      const ty = 2 * inv * (ctrlY - diveStartY) + 2 * u * (endY - ctrlY);
      state.shard3Trail.push({ x: curX, y: curY });
      if (state.shard3Trail.length > 7) state.shard3Trail.shift();
      const morphScale = rawU > 0.84 ? Math.max(0.42, 1.0 - ((rawU - 0.84) / 0.16) * 0.58) : 1.0;
      state.stagingShards.push({
        shardIndex: 2, x: curX, y: curY, angleRad: Math.atan2(ty, tx),
        scale: morphScale, diving: true, trail: [...state.shard3Trail],
      });
    } else {
      state.shard3Trail.length = 0;
    }
    state.collapsingStar = {
      x: curX, y: curY, startY: ARENA_FLOOR_Y, targetY: rayTopY, focusY: defHb.centerY,
      beamHalfWidthPx: beamHalfW, direction: 'up', phase: 'inhale',
      elapsedMs: inhaleElapsed, durationMs: ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS - ASTRAL_ORB_CRIT_INHALE_ACTIVE_START_MS,
      spinRad: inhaleElapsed * 0.0085,
    };
    if (inhaleElapsed >= ASTRAL_ORB_CRIT_SHARD3_DIVE_MS - 20) {
      state.starPullAccumMs += simDtMs;
      while (state.starPullAccumMs >= 36) { state.starPullAccumMs -= 36; spawnOrbGravityWellPullMote(pools, rng, starX, ARENA_FLOOR_Y, beamHalfW); }
    }
  } else if (!state.starCollapseLaunched && activeElapsed >= ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS) {
    state.shard3Trail.length = 0;
    state.starCollapseLaunched = true;
    state.collapsingStar = {
      x: starX, y: defHb.centerY, startY: ARENA_FLOOR_Y, targetY: rayTopY, focusY: defHb.centerY,
      beamHalfWidthPx: beamHalfW, direction: 'up', phase: 'collapse',
      elapsedMs: activeElapsed - ASTRAL_ORB_CRIT_INHALE_ACTIVE_END_MS,
      durationMs: ASTRAL_ORB_CRIT_COLLAPSE_DURATION_MS, spinRad: 3.1,
    };
    ctx.onTriggerRecoil('crit', ASTRAL_ORB_CRIT_RECOIL_IMPULSE_PX_S);
  }
}

function stepActiveOrbVfx(
  state: AstralOrbRunnerState, simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  for (let i = state.spheres.length - 1; i >= 0; i -= 1) {
    const s = state.spheres[i];
    if (!s) continue;
    s.elapsedMs += simDtMs; s.pulsePhaseRad += (simDtMs / 1000) * 14.5;
    if (s.isDodged && s.elapsedMs > s.params.flightMs) {
      const postSec = (s.elapsedMs - s.params.flightMs) * 0.001;
      const rawVy = s.params.vy0 + s.params.gravityPxS2 * s.params.flightSec;
      const vyPass = rawVy < -55 ? -55 : rawVy > 45 ? 45 : rawVy;
      s.sample.x = s.params.targetX + s.params.vx * postSec;
      s.sample.y = Math.min(ARENA_FLOOR_Y - Math.ceil(s.radiusPx) - 2, s.params.targetY + vyPass * postSec);
      s.sample.vx = s.params.vx; s.sample.vy = vyPass; s.sample.progress = 1; s.sample.arrived = false;
      const pastEdge = s.facing === 1 ? s.sample.x >= LOGICAL_ARENA_WIDTH + 30 : s.sample.x <= -30;
      if (pastEdge || s.elapsedMs >= s.params.flightMs + 1100) state.spheres.splice(i, 1);
      continue;
    }
    sampleBallisticProjectile(s.params, s.elapsedMs, s.sample);
    if (!s.isWhiff) {
      s.moteAccumMs += simDtMs;
      if (s.moteAccumMs >= 42) {
        s.moteAccumMs -= 42;
        pushOrbCosmicMote(state, {
          kind: 'comet_ember', x: s.sample.x + (rng.next() - 0.5) * 4, y: s.sample.y + (rng.next() - 0.5) * 4,
          vx: -s.facing * (10 + rng.next() * 14), vy: (rng.next() - 0.5) * 14, gravity: -4, drag: 1.8,
          sizePx: rng.next() > 0.5 ? 2 : 1, isCritOverdrive: false, isBacklash: false,
          maxLifeMs: 250 + rng.nextInt(0, 80), dissolving: false,
        });
      }
    }
    if (s.sample.arrived && !s.isDodged) {
      if (!s.arrivedHandled) {
        s.arrivedHandled = true;
        if (s.isWhiff) spawnOrbWhiffGrayPuff(pools, rng, s.sample.x, s.sample.y);
        else if (s.isGraze) spawnOrbGrazeWaveFx(state, pools, rng, s.sample.x, s.sample.y);
      }
      state.spheres.splice(i, 1);
    }
  }
  for (let i = state.cometShards.length - 1; i >= 0; i -= 1) {
    const sh = state.cometShards[i];
    if (!sh) continue;
    sh.elapsedMs += simDtMs;
    let y: number;
    if (sh.isDodged && sh.elapsedMs > sh.params.flightMs) {
      const postSec = (sh.elapsedMs - sh.params.flightMs) * 0.001;
      const rawVy = sh.params.vy0 + sh.params.gravityPxS2 * sh.params.flightSec;
      const vyPass = rawVy < -55 ? -55 : rawVy > 45 ? 45 : rawVy;
      sh.sample.x = sh.params.targetX + sh.params.vx * postSec;
      y = Math.min(ARENA_FLOOR_Y - 6, Math.max(sh.safeCeilingY + 5, sh.params.targetY + vyPass * postSec));
      sh.sample.y = y; sh.sample.vx = sh.params.vx; sh.sample.vy = vyPass; sh.sample.progress = 1; sh.sample.arrived = false;
      sh.trail.push({ x: sh.sample.x, y });
      if (sh.trail.length > 7) sh.trail.shift();
      const pastEdge = sh.facing === 1 ? sh.sample.x >= LOGICAL_ARENA_WIDTH + 30 : sh.sample.x <= -30;
      if (pastEdge || sh.elapsedMs >= sh.params.flightMs + 900) state.cometShards.splice(i, 1);
      continue;
    }
    sampleBallisticProjectile(sh.params, sh.elapsedMs, sh.sample);
    const u = sh.sample.progress;
    y = Math.min(ARENA_FLOOR_Y - 6, Math.max(sh.safeCeilingY + 5, sh.sample.y + sh.curveAmpY * 4 * u * (1 - u)));
    sh.trail.push({ x: sh.sample.x, y });
    if (sh.trail.length > 7) sh.trail.shift();
    sh.moteAccumMs += simDtMs;
    if (sh.moteAccumMs >= 34) {
      sh.moteAccumMs -= 34;
      pushOrbCosmicMote(state, {
        kind: 'comet_ember', x: sh.sample.x, y, vx: -sh.facing * (12 + rng.next() * 14), vy: (rng.next() - 0.5) * 16,
        gravity: 0, drag: 1.8, sizePx: 1, isCritOverdrive: true, isBacklash: false,
        maxLifeMs: 240 + rng.nextInt(0, 80), dissolving: false,
      });
    }
    if (sh.sample.arrived && !sh.isDodged) state.cometShards.splice(i, 1);
  }
  if (state.collapsingStar && state.collapsingStar.phase === 'collapse') {
    state.collapsingStar.elapsedMs += simDtMs; state.collapsingStar.spinRad += simDtMs * 0.015;
    state.collapsingStar.y = state.collapsingStar.focusY;
    if (state.collapsingStar.elapsedMs >= state.collapsingStar.durationMs) state.collapsingStar = null;
  }
  stepAstralOrbHitstopParticles(state, simDtMs, false);
}

export function onAstralOrbImpactGate(input: {
  readonly state: AstralOrbRunnerState; readonly verdict: MeleeVerdict; readonly hitIndex: number;
  readonly isFinalHit: boolean; readonly triggerLethalNow: boolean; readonly hitDodged: boolean;
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly defenderWeapon: WeaponId | null; readonly skidTracker: DefenderSkidTracker;
  readonly pools: RenderPools; readonly rng: SeededRng;
}): void {
  const { state, verdict, hitIndex, isFinalHit, hitDodged, defenderRig, pools, rng } = input;
  if (hitDodged) return;
  const defHb = defenderRig.getSockets().hurtbox;
  for (let m = 0; m < 5; m += 1) {
    const ang = (m / 5) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 24 + rng.next() * 34;
    pushOrbCosmicMote(state, {
      kind: 'star_mote', x: defHb.centerX + (rng.next() - 0.5) * 4, y: defHb.centerY + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 8, gravity: 55, drag: 2.1,
      sizePx: m % 2 === 0 ? 2 : 1, isCritOverdrive: verdict === 'Crit', isBacklash: false,
      maxLifeMs: 220 + rng.nextInt(0, 90), dissolving: true,
    });
  }

  if (verdict === 'Normal') {
    state.bursts.push({ x: defHb.centerX, y: defHb.centerY, radiusPx: 13, isCritOverdrive: false, isHorizontalStarFlare: false, elapsedMs: 0, durationMs: 250 });
    for (let i = 0; i < 10; i += 1) {
      const ang = (i / 10) * Math.PI * 2 + (rng.next() - 0.5) * 0.28; const spd = 28 + rng.next() * 42;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 210 + rng.nextInt(0, 110), layer: 'front', shape: 'shard',
        x: defHb.centerX, y: defHb.centerY, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12,
        gravityPxPerSec2: 120, dragPerSec: 2.0, sizePx: i % 2 === 0 ? 2 : 1,
        colorHex: i % 2 === 0 ? ASTRAL_ORB_BASE_PALETTE.hotHex : ASTRAL_ORB_BASE_PALETTE.coreHex,
        lightColorHex: ASTRAL_ORB_BASE_PALETTE.glowHex, lightRadiusPx: 5, lightIntensity: 0.34, glowBands: 2,
      });
    }
    return;
  }
  if (verdict === 'Crit' && !isFinalHit) {
    state.bursts.push({
      x: defHb.centerX + (hitIndex === 0 ? -4 : 4), y: defHb.centerY + (hitIndex === 0 ? 5 : -5),
      radiusPx: 11, isCritOverdrive: true, isHorizontalStarFlare: false, elapsedMs: 0, durationMs: 240,
    });
    return;
  }
  if (verdict === 'Crit' && isFinalHit) {
    state.bursts.push({ x: defHb.centerX, y: defHb.centerY, radiusPx: 26, isCritOverdrive: true, isHorizontalStarFlare: true, elapsedMs: 0, durationMs: 340 });
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2; const spd = 42 + rng.next() * 48;
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 220 + rng.nextInt(0, 120), layer: 'front',
        shape: i % 2 === 0 ? 'spark_line' : 'shard', x: defHb.centerX, y: defHb.centerY,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd * 0.45 - 6, gravityPxPerSec2: 140, dragPerSec: 2.1,
        sizePx: i % 3 === 0 ? 2 : 1, colorHex: i % 2 === 0 ? '#ffffff' : '#48d6ff',
        lightColorHex: '#29b6f6', lightRadiusPx: 6, lightIntensity: 0.44, glowBands: 2,
      });
    }
  }
}

export function buildAstralOrbSceneSnapshot(state: AstralOrbRunnerState): AstralOrbSceneSnapshot {
  const spheres: AstralOrbGravitySphereVisual[] = state.spheres.map((s) => {
    const u = s.sample.progress;
    const implosionProgress = !s.isWhiff && !s.isGraze && !s.isDodged && u >= 0.85 ? clamp01((u - 0.85) / 0.15) : 0;
    const motes: AstralOrbMoteSample[] = [];
    if (!s.isWhiff) {
      const mag = Math.max(1, Math.hypot(s.sample.vx, s.sample.vy));
      const tx = -s.sample.vx / mag; const ty = -s.sample.vy / mag;
      for (let m = 0; m < 3; m += 1) {
        const backDist = 5.5 + m * 4.4;
        const sway = Math.sin(s.pulsePhaseRad * 0.72 + m * 2.15) * (3.2 + m * 0.8);
        motes.push({ x: s.sample.x + tx * backDist - ty * sway, y: s.sample.y + ty * backDist + tx * sway, sizePx: m === 0 ? 2 : 1, isBright: m === 0 });
      }
    }
    return { kind: s.kind, x: s.sample.x, y: s.sample.y, progress: u, pulsePhaseRad: s.pulsePhaseRad, implosionProgress, radiusPx: s.radiusPx, motes };
  });

  const critShards: AstralOrbCritShardVisual[] = [...state.stagingShards];
  for (let i = 0; i < state.cometShards.length; i += 1) {
    const sh = state.cometShards[i];
    if (!sh) continue;
    const last = sh.trail[sh.trail.length - 1]; const prev = sh.trail[Math.max(0, sh.trail.length - 2)];
    const x = last ? last.x : sh.sample.x; const y = last ? last.y : sh.sample.y;
    const angleRad = last && prev && Math.hypot(last.x - prev.x, last.y - prev.y) > 0.2 ? Math.atan2(last.y - prev.y, last.x - prev.x) : sh.sample.angleRad;
    critShards.push({ shardIndex: sh.shardIndex, x, y, angleRad, scale: 1.02, diving: true, trail: [...sh.trail] });
  }
  const collapsingStar: AstralOrbCollapsingStarVisual | null = state.collapsingStar
    ? {
        x: state.collapsingStar.x, y: state.collapsingStar.y, startY: state.collapsingStar.startY,
        targetY: state.collapsingStar.targetY, focusY: state.collapsingStar.focusY,
        beamHalfWidthPx: state.collapsingStar.beamHalfWidthPx, direction: state.collapsingStar.direction,
        phase: state.collapsingStar.phase,
        progress: clamp01(state.collapsingStar.elapsedMs / Math.max(1, state.collapsingStar.durationMs)),
        spinRad: state.collapsingStar.spinRad,
      }
    : null;
  const impactBursts: AstralOrbImpactBurstVisual[] = state.bursts.map((b) => ({
    x: b.x, y: b.y, radiusPx: b.radiusPx, isCritOverdrive: b.isCritOverdrive,
    isHorizontalStarFlare: b.isHorizontalStarFlare, progress: clamp01(b.elapsedMs / Math.max(1, b.durationMs)),
  }));
  const cosmicMotes: AstralOrbCosmicMoteVisual[] = state.cosmicMotes.map((m) => ({
    kind: m.kind, x: m.x, y: m.y, prevX: m.prevX, prevY: m.prevY, alpha: m.alpha,
    sizePx: m.sizePx, ageMs: m.ageMs, maxLifeMs: m.maxLifeMs,
    isCritOverdrive: m.isCritOverdrive, isBacklash: m.isBacklash, dissolving: m.dissolving,
  }));
  const backlashPulse: AstralOrbBacklashPulseVisual | null = state.backlashImplode
    ? { phase: 'implode', x: state.backlashImplode.x, y: state.backlashImplode.y, progress: clamp01(state.backlashImplode.elapsedMs / Math.max(1, state.backlashImplode.durationMs)) }
    : state.backlashPinch;
  const smokeCurl: AstralOrbSmokeCurlVisual | null = state.smokeCurl
    ? { x: state.smokeCurl.x, y: state.smokeCurl.y, progress: clamp01(state.smokeCurl.elapsedMs / Math.max(1, state.smokeCurl.durationMs)) }
    : null;
  const reform: AstralOrbReformVisual | null = state.reform
    ? {
        x: state.reform.x, y: state.reform.y,
        progress: clamp01(state.reform.elapsedMs / Math.max(1, state.reform.durationMs)),
        isCritOverdrive: state.reform.isCritOverdrive,
      }
    : null;
  return {
    orb: state.springInitialized
      ? {
          x: state.spring.x, y: state.spring.y, phaseRad: state.phaseRad, bobFrame: state.bobFrame,
          glowIntensity: state.glowIntensity, isCritOverdrive: state.isCritOverdrive,
          isBacklashFlare: state.isBacklashFlare, hidden: state.orbHidden, surrenderDimT: state.surrenderDimT,
        }
      : null,
    spheres, critShards, collapsingStar, impactBursts, cosmicMotes, backlashPulse, smokeCurl, reform,
  };
}
