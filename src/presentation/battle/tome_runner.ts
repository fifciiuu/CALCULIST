import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import {
  type PropSpringState, applyPropHitJolt, createPropSpringState, resetPropSpring, stepPropSpring,
} from '../physics/secondary_springs.ts';
import {
  TOME_HERESY_HIT4_ABS_MS, TOME_HERESY_HOLD_END_MS, TOME_HERESY_HOIST_START_MS,
  TOME_HERESY_REOPEN_END_MS, TOME_HERESY_REOPEN_START_MS, TOME_HERESY_SEAL3_LAUNCH_MS,
  TOME_HERESY_SETTLE_CLOSED_MS, TOME_HERESY_SNAP_START_MS,
} from '../render/clips/tome_heresy_clip.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  TOME_BASE_PALETTE, TOME_FLANK_SEAL_DIAMETER_PX, TOME_FLOURISH_SNAP_MS,
  TOME_FLOURISH_TUCK_HOLD_END_MS, TOME_FORWARD_OFFSET_CLOSED_PX, TOME_FORWARD_OFFSET_CRIT_PX,
  TOME_FORWARD_OFFSET_OPEN_PX, TOME_GRAND_MANDALA_DIAMETER_PX, TOME_NORMAL_SEAL_DIAMETER_PX,
  type TomeBacklashGlyphVisual, type TomeBookState, type TomeImpactBurstVisual,
  type TomeMandalaVisual, type TomeRunicMoteVisual,
  type TomeSceneSnapshot, type TomeSealKind, type TomeSealVisual,
} from '../render/tome_fx.ts';
import type { SkeletonArchetypeId, SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { type LiveActionState, isHitDodgedForAction } from './choreographer_fx.ts';
import { spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_cue_runner.ts';
import {
  type ActiveTomeBacklashDetonate, type ActiveTomeBurst, type ActiveTomeMote,
  TOME_BACKLASH_DETONATE_DURATION_MS, TOME_BACKLASH_DETONATE_MS, TOME_BACKLASH_OVERLOAD_START_MS,
  TOME_HITSTOP_CREEP_SCALE, burstSealTrailMotes, pushTomeMote,
  spawnTomeBacklashPageFlareFx, spawnTomeGrazeFractureFx, spawnTomeWhiffInkSmoke, stepTomeHitstopParticles,
} from './tome_motes.ts';

export {
  TOME_BACKLASH_DETONATE_DURATION_MS, TOME_BACKLASH_DETONATE_MS, TOME_BACKLASH_OVERLOAD_START_MS,
  TOME_HITSTOP_CREEP_SCALE, spawnTomeBacklashPageFlareFx, stepTomeHitstopParticles,
};

export const TOME_NORMAL_FLIGHT_MS = 300;
export const TOME_FLANK_FLIGHT_MS = 260;
export const TOME_NORMAL_RECOIL_IMPULSE_PX_S = 54;
export const TOME_CRIT_MANDALA_RECOIL_IMPULSE_PX_S = 62;
export const TOME_CRIT_DESKTOP_SKID_IMPULSE = 120;
export const TOME_CRIT_PORTRAIT_SKID_IMPULSE = 85;
export const TOME_CRIT_MANDALA_ACTIVE_START_MS = 950;
export const TOME_CRIT_MANDALA_ACTIVE_END_MS = 1805;
export const TOME_CRIT_MANDALA_SLAM_DURATION_MS = 380;
export const TOME_TELEKINETIC_JOLT_DURATION_MS = 170;

export function getTomeTelekineticJoltPeakPx(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 1.5;
  if (arch === 'HeavyBrute') return 3.0;
  return 6.0;
}

interface ActiveTomeSeal {
  readonly hitIndex: number; readonly kind: TomeSealKind; readonly params: BallisticProjectileParams;
  readonly diameterPx: number; readonly isCritOverdrive: boolean; readonly isWhiff: boolean;
  readonly isGraze: boolean; readonly isDodged: boolean; readonly flankSide: -1 | 1; readonly curveOffsetY: number;
  elapsedMs: number; spinRad: number; moteAccumMs: number; arrivedHandled: boolean;
  readonly sample: BallisticProjectileSample;
}
interface ActiveTomeMandala {
  x: number; y: number; readonly startY: number; readonly targetY: number;
  phase: 'bloom' | 'slam'; elapsedMs: number; readonly durationMs: number; spinRad: number;
}
interface TelekineticJoltState {
  active: boolean; elapsedMs: number; readonly durationMs: number; peakLiftPx: number; currentLiftPx: number;
}

export interface TomeRunnerState {
  readonly spring: PropSpringState; springInitialized: boolean; springDetached: boolean; bookState: TomeBookState;
  hoverLiftPx: number; flatLayT: number; closeT: number; pageFrame: number; flutterActive: boolean; glowIntensity: number;
  isCritOverdrive: boolean; isBacklashFlare: boolean; snapJoltFired: boolean;
  mandalaPullAccumMs: number; bookMoteAccumMs: number; mandalaSlamLaunched: boolean; whiffLaunched: boolean;
  backlashOverload: TomeBacklashGlyphVisual | null;
  backlashDetonate: ActiveTomeBacklashDetonate | null;
  readonly launchedHits: Set<number>; readonly seals: ActiveTomeSeal[];
  readonly motes: ActiveTomeMote[]; mandala: ActiveTomeMandala | null;
  readonly bursts: ActiveTomeBurst[]; readonly jolt: TelekineticJoltState;
}

export function createTomeRunnerState(): TomeRunnerState {
  return {
    spring: createPropSpringState({ omegaRadS: 20, maxJoltSpeedPxS: 180, maxDisplacementPx: 22 }),
    springInitialized: false, springDetached: false, bookState: 'open', hoverLiftPx: 0, flatLayT: 0, closeT: 0, pageFrame: 0, flutterActive: false,
    glowIntensity: 0.22, isCritOverdrive: false, isBacklashFlare: false, snapJoltFired: false,
    mandalaPullAccumMs: 0, bookMoteAccumMs: 0, mandalaSlamLaunched: false, whiffLaunched: false,
    backlashOverload: null, backlashDetonate: null,
    launchedHits: new Set<number>(), seals: [], motes: [], mandala: null, bursts: [],
    jolt: { active: false, elapsedMs: 0, durationMs: TOME_TELEKINETIC_JOLT_DURATION_MS, peakLiftPx: 6, currentLiftPx: 0 },
  };
}

export function clearTomeRunnerState(state: TomeRunnerState): void {
  state.springInitialized = false; state.springDetached = false; state.bookState = 'open'; state.hoverLiftPx = 0; state.flatLayT = 0; state.closeT = 0;
  state.flutterActive = false; state.glowIntensity = 0.22; state.isCritOverdrive = false;
  state.isBacklashFlare = false; state.snapJoltFired = false; state.mandalaPullAccumMs = 0;
  state.bookMoteAccumMs = 0; state.mandalaSlamLaunched = false; state.whiffLaunched = false;
  state.backlashOverload = null; state.backlashDetonate = null;
  state.launchedHits.clear(); state.seals.length = 0; state.motes.length = 0;
  state.mandala = null; state.bursts.length = 0;
  state.jolt.active = false; state.jolt.elapsedMs = 0; state.jolt.currentLiftPx = 0;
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
  readonly isEquipped?: boolean | undefined; readonly suppressAmbientMotes?: boolean | undefined;
  readonly pools: RenderPools; readonly rng: SeededRng;
  readonly onTriggerRecoil: (tier: 'normal' | 'crit', impulsePxS: number) => void;
}

export function stepTomeRunner(ctx: TomeStepContext): { readonly muzzleX: number; readonly muzzleY: number } {
  const { state, liveAction, attackerRig, defenderRig, simDtMs, simTimeMs, victoryFlourishElapsedMs, pools, rng } = ctx;
  pools.registerHitstopStepper('tome', (dtMs, hitstopActive) => {
    if (hitstopActive) stepTomeHitstopParticles(state, dtMs, true);
  });

  const handOff = attackerRig.getSockets().hand_off;
  const handMain = attackerRig.getSockets().hand_main;
  const facing = attackerRig.getFacing();
  const verdict = liveAction?.request.verdict ?? null;
  const activeElapsed = liveAction ? liveAction.elapsedMs - liveAction.script.windupMs : -1;
  const isTomeHeresyCrit = liveAction?.request.weaponId === 'tome' && liveAction.clipSlot === 'heresy_crit';

  let bookState: TomeBookState = 'open'; let flutterActive = false;
  let glowIntensity = 0.22; let isCritOverdrive = false; let isBacklashFlare = false; let closeT = 0;

  if (isTomeHeresyCrit && liveAction) {
    const t = liveAction.elapsedMs;
    isCritOverdrive = true;
    if (t < TOME_HERESY_SNAP_START_MS) {
      bookState = 'open'; closeT = 0; flutterActive = true; glowIntensity = 0.48; state.snapJoltFired = false;
    } else if (t < TOME_HERESY_HIT4_ABS_MS) {
      const su = Math.max(0, Math.min(1, (t - TOME_HERESY_SNAP_START_MS) / Math.max(1, TOME_HERESY_HIT4_ABS_MS - TOME_HERESY_SNAP_START_MS)));
      closeT = su * su * (3 - 2 * su);
      bookState = closeT >= 0.95 ? 'closed' : 'open';
      flutterActive = closeT < 0.7; glowIntensity = 0.52 * (1 - closeT);
    } else if (t < TOME_HERESY_REOPEN_START_MS) {
      closeT = 1; bookState = 'closed'; flutterActive = false; glowIntensity = 0;
    } else if (t < TOME_HERESY_REOPEN_END_MS) {
      const ru = Math.max(0, Math.min(1, (t - TOME_HERESY_REOPEN_START_MS) / Math.max(1, TOME_HERESY_REOPEN_END_MS - TOME_HERESY_REOPEN_START_MS)));
      const smoothRu = ru * ru * (3 - 2 * ru);
      closeT = 1 - smoothRu;
      bookState = closeT >= 0.95 ? 'closed' : 'open';
      flutterActive = smoothRu > 0.15 && smoothRu < 0.85; glowIntensity = 0.22 * smoothRu;
    } else {
      closeT = 0; bookState = 'open'; flutterActive = false; glowIntensity = 0.22;
    }
    const midX = (handMain.x + handOff.x) * 0.5;
    const midY = (handMain.y + handOff.y) * 0.5;
    let targetX = handOff.x + TOME_FORWARD_OFFSET_CRIT_PX * facing;
    let targetY = handOff.y - 6.8;
    if (t >= TOME_HERESY_SEAL3_LAUNCH_MS && t < TOME_HERESY_SNAP_START_MS) {
      const liftU = Math.max(0, Math.min(1, (t - TOME_HERESY_SEAL3_LAUNCH_MS) / Math.max(1, TOME_HERESY_HOIST_START_MS - TOME_HERESY_SEAL3_LAUNCH_MS)));
      const sU = liftU * liftU * (3 - 2 * liftU);
      targetX = targetX + (midX + 3.2 * facing - targetX) * sU;
      targetY = Math.min(handMain.y, handOff.y) - (6.4 + 1.4 * sU);
    } else if (t >= TOME_HERESY_SNAP_START_MS && t < TOME_HERESY_HOLD_END_MS) {
      const clapU = Math.max(0, Math.min(1, (t - TOME_HERESY_SNAP_START_MS) / Math.max(1, TOME_HERESY_HIT4_ABS_MS - TOME_HERESY_SNAP_START_MS)));
      const smoothClap = clapU * clapU * (3 - 2 * clapU);
      targetX = midX + (2.6 - 1.2 * smoothClap) * facing;
      targetY = midY - (3.8 - 3.3 * smoothClap);
    } else if (t >= TOME_HERESY_HOLD_END_MS && t < TOME_HERESY_SETTLE_CLOSED_MS) {
      const downU = Math.max(0, Math.min(1, (t - TOME_HERESY_HOLD_END_MS) / Math.max(1, TOME_HERESY_SETTLE_CLOSED_MS - TOME_HERESY_HOLD_END_MS)));
      const sU = downU * downU * (3 - 2 * downU);
      const fromX = midX + 1.4 * facing; const fromY = midY - 0.5;
      const toX = handOff.x + TOME_FORWARD_OFFSET_CLOSED_PX * facing; const toY = handOff.y - 2.3;
      targetX = fromX + (toX - fromX) * sU; targetY = fromY + (toY - fromY) * sU;
    } else if (t >= TOME_HERESY_SETTLE_CLOSED_MS) {
      const offPx = bookState === 'closed' ? TOME_FORWARD_OFFSET_CLOSED_PX : TOME_FORWARD_OFFSET_OPEN_PX;
      targetX = handOff.x + offPx * facing; targetY = handOff.y - 2.3;
    }
    if (!state.springInitialized) {
      resetPropSpring(state.spring, targetX, targetY); state.springInitialized = true;
    } else if (t >= TOME_HERESY_SNAP_START_MS && t <= TOME_HERESY_HIT4_ABS_MS) {
      // Lock grimoire tightly into clapping palms during the 100ms 2H Book-Snap slam
      resetPropSpring(state.spring, state.spring.x + (targetX - state.spring.x) * 0.65, state.spring.y + (targetY - state.spring.y) * 0.65);
    } else {
      stepPropSpring(state.spring, targetX, targetY, simDtMs, false);
    }
    if (t >= TOME_HERESY_HIT4_ABS_MS && !state.snapJoltFired) {
      state.snapJoltFired = true;
      applyPropHitJolt(state.spring, -58 * facing, -18);
    }
    state.bookState = bookState; state.flatLayT = 0; state.closeT = closeT;
    state.hoverLiftPx = Math.max(0, Math.min(handMain.y, handOff.y) - state.spring.y);
    state.flutterActive = flutterActive; state.glowIntensity = glowIntensity;
    state.isCritOverdrive = true; state.isBacklashFlare = false;
    state.pageFrame = Math.floor(Math.max(0, simTimeMs) / (flutterActive ? 1000 / 12 : 1000 / 6)) % 4;
    state.backlashOverload = null;
    stepActiveTomeVfx(state, defenderRig, facing, simDtMs, pools, rng);
    return { muzzleX: state.spring.x + 4.5 * facing, muzzleY: state.spring.y - 1.5 };
  }

  if (victoryFlourishElapsedMs >= 0) {
    state.springDetached = false;
    if (victoryFlourishElapsedMs < TOME_FLOURISH_SNAP_MS) {
      const u = Math.min(1, victoryFlourishElapsedMs / TOME_FLOURISH_SNAP_MS);
      bookState = 'open'; flutterActive = u < 0.7; state.snapJoltFired = false;
    } else if (victoryFlourishElapsedMs < TOME_FLOURISH_TUCK_HOLD_END_MS) {
      bookState = 'closed'; glowIntensity = 0; state.snapJoltFired = true;
    } else {
      const reopenU = Math.min(1, (victoryFlourishElapsedMs - TOME_FLOURISH_TUCK_HOLD_END_MS) / 480);
      bookState = 'open'; flutterActive = reopenU > 0.15 && reopenU < 0.85; glowIntensity = 0.22 * reopenU;
    }
  } else if (liveAction && liveAction.request.weaponId === 'tome') {
    if (verdict !== 'Backlash') state.springDetached = false;
    if (verdict === 'Crit') {
      isCritOverdrive = true;
      const inRecovery = liveAction.elapsedMs > liveAction.script.windupMs + liveAction.script.activeMs - 240;
      flutterActive = !inRecovery; glowIntensity = inRecovery ? 0.26 : 0.44;
    } else if (verdict === 'Backlash') {
      isBacklashFlare = liveAction.elapsedMs >= TOME_BACKLASH_OVERLOAD_START_MS && liveAction.elapsedMs <= 390;
      flutterActive = isBacklashFlare; glowIntensity = isBacklashFlare ? 0.56 : 0.18;
    } else if (verdict === 'Whiff') {
      bookState = 'open';
      flutterActive = activeElapsed >= 0 && activeElapsed < 240;
      glowIntensity = activeElapsed >= 240 ? 0.12 : 0.2;
    } else {
      const inCast = liveAction.elapsedMs < liveAction.script.windupMs + liveAction.script.activeMs;
      flutterActive = inCast; glowIntensity = inCast ? 0.36 : 0.22;
    }
  } else {
    state.snapJoltFired = false;
  }

  const forwardOffset =
    bookState === 'closed'
      ? TOME_FORWARD_OFFSET_CLOSED_PX
      : isCritOverdrive
        ? TOME_FORWARD_OFFSET_CRIT_PX
        : TOME_FORWARD_OFFSET_OPEN_PX;
  const targetX = handOff.x + forwardOffset * facing;
  const targetY = handOff.y - 2.3;
  if (!state.springInitialized || !state.springDetached) {
    resetPropSpring(state.spring, targetX, targetY);
    state.springInitialized = true;
  } else {
    stepPropSpring(state.spring, targetX, targetY, simDtMs, false);
    const minY = handOff.y - 2.3 - 8.2;
    if (state.spring.y < minY) state.spring.y = minY;
    if (Math.hypot(state.spring.x - targetX, state.spring.y - targetY) < 0.2 && Math.hypot(state.spring.vx, state.spring.vy) < 4) {
      resetPropSpring(state.spring, targetX, targetY);
      state.springDetached = false;
    }
  }
  state.bookState = bookState; state.flatLayT = 0; state.closeT = closeT;
  state.hoverLiftPx = Math.max(0, handOff.y - 2.3 - state.spring.y);
  state.flutterActive = flutterActive; state.glowIntensity = glowIntensity;
  state.isCritOverdrive = isCritOverdrive; state.isBacklashFlare = isBacklashFlare;
  state.pageFrame = Math.floor(Math.max(0, simTimeMs) / (flutterActive ? 1000 / 12 : 1000 / 6)) % 4;

  const muzzleX = state.spring.x + 4.5 * facing;
  const muzzleY = state.spring.y - 1.5;

  if (ctx.isEquipped !== false && !ctx.suppressAmbientMotes && bookState === 'open' && simDtMs > 0) {
    state.bookMoteAccumMs += simDtMs;
    const interval = flutterActive ? 88 : 175;
    if (state.bookMoteAccumMs >= interval) {
      state.bookMoteAccumMs -= interval;
      const isGlint = rng.next() > 0.45;
      pushTomeMote(state, {
        kind: isGlint ? 'page_glint' : 'ink_mote',
        sealHitIndex: -1,
        x: state.spring.x + (rng.next() - 0.5) * 10,
        y: state.spring.y - 3.5 - rng.next() * 2,
        vx: (rng.next() - 0.5) * 9 + (flutterActive ? 5 * facing : 0),
        vy: -10 - rng.next() * 11,
        gravity: -4,
        drag: 1.4,
        sizePx: isGlint ? 1 : rng.next() > 0.5 ? 2 : 1,
        isCritOverdrive,
        isBacklash: isBacklashFlare,
        maxLifeMs: isGlint ? 340 : 420,
        dissolving: false,
      });
    }
  }

  if (
    liveAction &&
    liveAction.request.weaponId === 'tome' &&
    verdict === 'Backlash' &&
    liveAction.elapsedMs >= TOME_BACKLASH_OVERLOAD_START_MS &&
    liveAction.elapsedMs < TOME_BACKLASH_DETONATE_MS &&
    state.backlashDetonate === null
  ) {
    const p = (liveAction.elapsedMs - TOME_BACKLASH_OVERLOAD_START_MS) / (TOME_BACKLASH_DETONATE_MS - TOME_BACKLASH_OVERLOAD_START_MS);
    state.backlashOverload = { phase: 'overload', x: state.spring.x + 1 * facing, y: state.spring.y - 5.5, progress: Math.max(0, Math.min(1, p)) };
  } else {
    state.backlashOverload = null;
  }

  stepActiveTomeVfx(state, defenderRig, facing, simDtMs, pools, rng);

  if (!liveAction || liveAction.request.weaponId !== 'tome' || activeElapsed < 0) return { muzzleX, muzzleY };

  const defHb = defenderRig.getSockets().hurtbox;
  if (verdict === 'Whiff') {
    if (!state.whiffLaunched && activeElapsed >= 70) {
      state.whiffLaunched = true;
      const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
      const rawWhiffX = muzzleX + (defHb.centerX - muzzleX) * ctx.whiffDistanceT;
      const whiffX = facing === 1 ? Math.min(frontEdgeX - 24, rawWhiffX) : Math.max(frontEdgeX + 24, rawWhiffX);
      const effT = Math.abs(defHb.centerX - muzzleX) > 1 ? (whiffX - muzzleX) / (defHb.centerX - muzzleX) : ctx.whiffDistanceT;
      const params = solveBallisticProjectileParams({
        startX: muzzleX, startY: muzzleY,
        targetX: whiffX,
        targetY: muzzleY + (defHb.centerY - muzzleY) * effT,
        flightMs: 240, mode: 'spin', arcHeightPx: 5, floorY: ARENA_FLOOR_Y,
      });
      state.seals.push({
        hitIndex: -1, kind: 'tome_whiff_seal', params, diameterPx: TOME_NORMAL_SEAL_DIAMETER_PX - 6,
        isCritOverdrive: false, isWhiff: true, isGraze: false, isDodged: false, flankSide: 1, curveOffsetY: 0,
        elapsedMs: 0, spinRad: 0, moteAccumMs: 0, arrivedHandled: false, sample: sampleBallisticProjectile(params, 0),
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

    const isGraze = verdict === 'Graze';
    const isDodged = isHitDodgedForAction(liveAction.request, i);
    const frontEdgeX = facing === 1 ? defHb.x : defHb.x + defHb.width;
    const targetX = isGraze && !isDodged ? muzzleX + (frontEdgeX - muzzleX) * ctx.grazeDistanceT : defHb.centerX;
    const targetY = isGraze && !isDodged
      ? muzzleY + (defHb.centerY - muzzleY) * ctx.grazeDistanceT
      : defHb.centerY + (verdict === 'Crit' ? (i === 0 ? -6 : 5) : 0);

    const params = solveBallisticProjectileParams({
      startX: muzzleX, startY: muzzleY, targetX, targetY, flightMs: win.flightMs, mode: 'spin',
      arcHeightPx: verdict === 'Crit' ? (i === 0 ? 22 : 1) : 5, floorY: ARENA_FLOOR_Y,
    });
    const initElapsed = Math.max(0, activeElapsed - win.launchActiveMs);
    state.seals.push({
      hitIndex: i, kind: win.kind, params, diameterPx: win.diameterPx,
      isCritOverdrive: verdict === 'Crit', isWhiff: false, isGraze, isDodged,
      flankSide: win.flankSide, curveOffsetY: verdict === 'Crit' && i === 1 ? 10 : 0,
      elapsedMs: initElapsed, spinRad: 0, moteAccumMs: 28, arrivedHandled: false,
      sample: sampleBallisticProjectile(params, initElapsed),
    });

    if (verdict === 'Normal') {
      ctx.onTriggerRecoil('normal', TOME_NORMAL_RECOIL_IMPULSE_PX_S);
    }
  }

  return { muzzleX, muzzleY };
}

function stepActiveTomeVfx(
  state: TomeRunnerState, defenderRig: SkeletonRig, facing: 1 | -1, simDtMs: number, pools: RenderPools, rng: SeededRng,
): void {
  for (let i = state.seals.length - 1; i >= 0; i -= 1) {
    const s = state.seals[i];
    if (!s) continue;
    s.elapsedMs += simDtMs;
    s.spinRad += simDtMs * 0.0085 * s.flankSide;
    if (s.isDodged && s.elapsedMs > s.params.flightMs) {
      const postSec = (s.elapsedMs - s.params.flightMs) * 0.001;
      const rawVy = s.params.vy0 + s.params.gravityPxS2 * s.params.flightSec;
      const vyPass = rawVy < -55 ? -55 : rawVy > 45 ? 45 : rawVy;
      s.sample.x = s.params.targetX + s.params.vx * postSec;
      s.sample.y = Math.min(ARENA_FLOOR_Y - Math.ceil(s.diameterPx * 0.5) - 2, s.params.targetY + vyPass * postSec);
      s.sample.vx = s.params.vx;
      s.sample.vy = vyPass;
      s.sample.progress = 1;
      s.sample.arrived = false;
      const pastEdge = facing === 1 ? s.sample.x >= LOGICAL_ARENA_WIDTH + 30 : s.sample.x <= -30;
      if (pastEdge || s.elapsedMs >= s.params.flightMs + 1100) state.seals.splice(i, 1);
      continue;
    }

    sampleBallisticProjectile(s.params, s.elapsedMs, s.sample);
    s.moteAccumMs += simDtMs;
    if (s.moteAccumMs >= 42) {
      s.moteAccumMs -= 42;
      const u = s.sample.progress;
      const curveY = s.curveOffsetY * 4 * u * (1 - u);
      const isInk = rng.next() > 0.55;
      pushTomeMote(state, {
        kind: isInk ? 'ink_mote' : 'ember',
        sealHitIndex: s.hitIndex,
        x: s.sample.x + (rng.next() - 0.5) * 6,
        y: Math.min(ARENA_FLOOR_Y - 2, s.sample.y + curveY + (rng.next() - 0.5) * 6),
        vx: -facing * (10 + rng.next() * 14),
        vy: -8 + (rng.next() - 0.5) * 16,
        gravity: isInk ? -8 : 20,
        drag: 1.8,
        sizePx: isInk ? 2 : 1,
        isCritOverdrive: s.isCritOverdrive,
        isBacklash: false,
        maxLifeMs: 260 + rng.nextInt(0, 90),
        dissolving: false,
      });
    }

    if (s.sample.arrived && !s.isDodged) {
      if (!s.arrivedHandled) {
        s.arrivedHandled = true;
        if (s.isWhiff) {
          spawnTomeWhiffInkSmoke(pools, rng, s.sample.x, s.sample.y);
          burstSealTrailMotes(state, rng, s.hitIndex, s.sample.x, s.sample.y, false);
        } else if (s.isGraze) {
          spawnTomeGrazeFractureFx(pools, rng, s.sample.x, s.sample.y);
          burstSealTrailMotes(state, rng, s.hitIndex, s.sample.x, s.sample.y, false);
        }
      }
      state.seals.splice(i, 1);
    }
  }

  stepTomeHitstopParticles(state, simDtMs, false);

  if (state.mandala && state.mandala.phase === 'slam') {
    state.mandala.elapsedMs += simDtMs;
    state.mandala.spinRad += simDtMs * 0.014;
    const dropU = Math.min(1, state.mandala.elapsedMs / 22);
    state.mandala.y = state.mandala.startY + (state.mandala.targetY - state.mandala.startY) * dropU;
    if (state.mandala.elapsedMs >= state.mandala.durationMs) state.mandala = null;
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
  burstSealTrailMotes(state, rng, hitIndex, defHb.centerX, defHb.centerY, verdict === 'Crit');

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
  const runicMotes: TomeRunicMoteVisual[] = state.motes.map((m) => ({
    kind: m.kind, x: m.x, y: m.y, prevX: m.prevX, prevY: m.prevY, alpha: m.alpha,
    sizePx: m.sizePx, ageMs: m.ageMs, maxLifeMs: m.maxLifeMs,
    isCritOverdrive: m.isCritOverdrive, isBacklash: m.isBacklash, dissolving: m.dissolving,
  }));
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
  const backlashGlyph: TomeBacklashGlyphVisual | null = state.backlashDetonate
    ? {
        phase: 'detonate', x: state.backlashDetonate.x, y: state.backlashDetonate.y,
        progress: Math.min(1, state.backlashDetonate.elapsedMs / Math.max(1, state.backlashDetonate.durationMs)),
      }
    : state.backlashOverload;

  return {
        grimoire: state.springInitialized
      ? {
          x: state.spring.x, y: state.spring.y, hoverLiftPx: state.hoverLiftPx, state: state.bookState,
          pageFrame: state.pageFrame, flutterActive: state.flutterActive, glowIntensity: state.glowIntensity,
          isCritOverdrive: state.isCritOverdrive, isBacklashFlare: state.isBacklashFlare, flatLayT: state.flatLayT, closeT: state.closeT,
        }
      : null,
    seals, runicMotes, mandala, impactBursts, backlashGlyph,
  };
}
