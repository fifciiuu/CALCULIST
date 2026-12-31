import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type PinnedShaftTwangSample, samplePinnedShaftTwang } from '../physics/contact_solver.ts';
import {
  type CoulombSkidParams, computeAvailableRunwayPx, computeLandingKineticEnergy,
  computeTotalMassKg, solveCoulombSkidParams,
} from '../physics/kinematics_solver.ts';
import {
  DESCENT_GRAVITY_MULT, DESCENT_MASS_EXPONENT, FLOOR_IMPALEMENT_MIN_DWELL_MS,
  HEROIC_GRAVITY_PX_S2, REFERENCE_MASS_KG, RUNWAY_EDGE_MARGIN_PX,
} from '../physics/physics_types.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import {
  SPEAR_HERESY_BACKHOP_END_MS, SPEAR_HERESY_BACKHOP_START_MS,
  SPEAR_HERESY_CATCH_DIP_END_MS, SPEAR_HERESY_CATCH_DIP_PEAK_MS,
  SPEAR_HERESY_HIT4_ABS_MS, SPEAR_HERESY_RECALL_DURATION_MS,
  SPEAR_HERESY_RECALL_END_MS, SPEAR_HERESY_RECALL_MID_MS,
  SPEAR_HERESY_RECALL_START_MS, SPEAR_HERESY_THROW_RELEASE_MS,
} from '../render/clips/spear_heresy_clip.ts';
import { type HeresyVisualTier, isHeresyActive } from '../render/heresy_vfx.ts';
import {
  type EclipseWarpAnchorPair, type EclipseWarpSample, type EclipseWarpVisualState,
  createEclipseWarpSample, sampleEclipseWarpStrips,
} from '../render/heresy_warp.ts';
import { evaluateDefenderReactionPose, isMeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type SkeletonArchetypeId, type SkeletonRig } from '../render/skeletons.ts';
import type { SpearHeresyFxVisual } from '../render/spear_heresy_fx.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker, getHopHeightForArchetype } from './choreographer_fx.ts';
import { spawnBladeDissolveSparks, spawnFloorBurialTwinVDebris, spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import {
  type DefenderSkidTracker, applyThreeBeatGetUpFrame, computeReturnStrideDurationMs,
  lerpJointPoseRaw, smoothstep01,
} from './defender_recovery.ts';
import { getArenaRightBound } from './dodge_death.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const SPEAR_HERESY_SKID_DURATION_MS = 560;
export const SPEAR_HERESY_PIN_DWELL_MS = SPEAR_HERESY_RECALL_MID_MS - SPEAR_HERESY_HIT4_ABS_MS;
export const SPEAR_HERESY_HANG_MS = 60;
export const SPEAR_HERESY_PLOP_GROUND_PAUSE_MS = 200;
export const SPEAR_HERESY_PLOP_RISE_MS = 380;
export const SPEAR_HERESY_CATCH_DIP_PEAK_PX = 5.5;
export const SPEAR_HERESY_BURIAL_TAIL_MARGIN_DESKTOP_PX = 24;
export const SPEAR_HERESY_BURIAL_TAIL_MARGIN_PORTRAIT_PX = 16;

export const SPEAR_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 42, ClockworkConstruct: 42, FloatingCaster: 42, HeavyBrute: 24, ColossalPinnacle: 14,
};
export const SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 20, ClockworkConstruct: 20, FloatingCaster: 20, HeavyBrute: 12, ColossalPinnacle: 8,
};

export interface SpearHeresyHit3SkidPlan {
  readonly archetype: SkeletonArchetypeId; readonly startX: number; readonly availableRunwayPx: number;
  readonly totalDistancePx: number; readonly finalX: number; readonly durationMs: number;
  readonly targetCollapse: number; readonly coulombParams: CoulombSkidParams;
}
export interface SpearHeresyPinGeometry {
  readonly archetype: SkeletonArchetypeId; readonly pinLiftPx: number; readonly pinAngleRad: number;
  readonly entryX: number; readonly torsoTargetX: number; readonly torsoTargetY: number;
  readonly shaftLengthScale: number; readonly isAirborneDangle: boolean;
}
export interface SpearHeresyStepResult {
  overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Runway-clamped Hit-3 flat-back skid preserving open stone behind defender for the buried spear tail
export function computeSpearHeresyHit3SkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): SpearHeresyHit3SkidPlan {
  const arch = input.archetype;
  const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const tailMargin = input.lanePreset === 'portrait'
    ? SPEAR_HERESY_BURIAL_TAIL_MARGIN_PORTRAIT_PX : SPEAR_HERESY_BURIAL_TAIL_MARGIN_DESKTOP_PX;
  const effectiveBound = getArenaRightBound(input.lanePreset) - tailMargin;
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, effectiveBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait'
    ? SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : SPEAR_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({
    archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg),
    tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: effectiveBound,
    direction: 1, bodyHalfWidthPx: defHalfW,
  });
  return {
    archetype: arch, startX: input.startX, availableRunwayPx, totalDistancePx, finalX: input.startX + totalDistancePx,
    durationMs: input.lanePreset === 'portrait' ? 440 : SPEAR_HERESY_SKID_DURATION_MS,
    targetCollapse: arch === 'ColossalPinnacle' ? 0.24 : arch === 'HeavyBrute' ? 0.56 : 0.92, coulombParams,
  };
}

export function computeSpearHeresyPinGeometry(
  archetype: SkeletonArchetypeId, defX: number, lanePreset: LanePreset,
): SpearHeresyPinGeometry {
  const spec = ARCHETYPE_SPECS[archetype];
  const isAirborneDangle = archetype === 'Humanoid' || archetype === 'ClockworkConstruct' || archetype === 'FloatingCaster';
  const pinLiftPx = archetype === 'FloatingCaster' ? 10 : isAirborneDangle ? 12 : 0;
  const torsoOffsetY = archetype === 'ColossalPinnacle'
    ? 46 : archetype === 'HeavyBrute' ? 28 : archetype === 'FloatingCaster' ? 35 : 24 + pinLiftPx;
  const rawAngle = archetype === 'ColossalPinnacle' ? 0.96 : archetype === 'HeavyBrute' ? 0.84 : 0.82;
  const maxEntryX = getArenaRightBound(lanePreset) - RUNWAY_EDGE_MARGIN_PX - 4;
  const entryX = Math.min(maxEntryX, Math.max(defX + spec.hurtboxHalfWidthPx + 6, defX + torsoOffsetY / Math.tan(rawAngle)));
  return {
    archetype, pinLiftPx, pinAngleRad: Math.atan2(torsoOffsetY, Math.max(12, entryX - defX)), entryX,
    torsoTargetX: defX, torsoTargetY: ARENA_FLOOR_Y - torsoOffsetY,
    shaftLengthScale: archetype === 'ColossalPinnacle' ? 1.24 : 1.04, isAirborneDangle,
  };
}

// Closed-form sudden-weight catch dip curve peaking at 5.5px on recall midpoint (3655..3855ms)
export function sampleSpearHeresyCatchDipPx(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < SPEAR_HERESY_RECALL_MID_MS || elapsedMs >= SPEAR_HERESY_CATCH_DIP_END_MS) return 0;
  if (elapsedMs <= SPEAR_HERESY_CATCH_DIP_PEAK_MS) {
    const u = clamp01((elapsedMs - SPEAR_HERESY_RECALL_MID_MS) / (SPEAR_HERESY_CATCH_DIP_PEAK_MS - SPEAR_HERESY_RECALL_MID_MS));
    return SPEAR_HERESY_CATCH_DIP_PEAK_PX * (1 - (1 - u) * (1 - u));
  }
  const u = clamp01((elapsedMs - SPEAR_HERESY_CATCH_DIP_PEAK_MS) / (SPEAR_HERESY_CATCH_DIP_END_MS - SPEAR_HERESY_CATCH_DIP_PEAK_MS));
  return SPEAR_HERESY_CATCH_DIP_PEAK_PX * (1 - smoothstep01(u));
}

export class SpearHeresyRuntime {
  private readonly stepScratch: SpearHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly ballisticScratch: BallisticProjectileSample = { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, arrived: false, motionBlurStreakPx: 0 };
  private readonly prevBallisticScratch: BallisticProjectileSample = { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, arrived: false, motionBlurStreakPx: 0 };
  private readonly twangScratch: PinnedShaftTwangSample = { active: false, angleOffsetRad: 0, envelopeRad: 0, gravitySagRad: 0, motionBlurIntensity: 0, dwellMs: FLOOR_IMPALEMENT_MIN_DWELL_MS };
  private readonly warpSampleScratch: EclipseWarpSample = createEclipseWarpSample();
  private readonly secondaryAnchorScratch: Mutable<EclipseWarpAnchorPair> = { originX: 0, originY: ARENA_FLOOR_Y, destX: 0, destY: ARENA_FLOOR_Y };
  private readonly warpVisualScratch: Mutable<EclipseWarpVisualState> = {
    active: false, kind: 'return', phase: 'inactive', progress: 0, elapsedMs: 0, durationMs: SPEAR_HERESY_RECALL_DURATION_MS,
    originX: 0, originY: ARENA_FLOOR_Y, destX: 0, destY: ARENA_FLOOR_Y, bodyWidthPx: 14, bodyHeightPx: 26,
    facing: 1, tier: 'heresy', seed: 0x59ec, fighterAlpha: 1, isShredded: false, threadVisible: false, secondaryAnchor: undefined,
  };
  private readonly fxScratch: Mutable<SpearHeresyFxVisual> = {
    active: false, mode: 'none', x: 0, y: 0, prevX: 0, prevY: 0, angleRad: 0, twangAngleRad: 0, twangIntensity: 0,
    motionBlurStreakPx: 0, flightProgress: 0, entryX: 0, floorY: ARENA_FLOOR_Y, slitHalfWidthPx: 4, showBurialSlit: false,
    shaftOpacity: 1, shaftLengthScale: 1, tier: 'heresy', simTimeMs: 0, seed: 0x59a4, biomeRimHex: '#8fa6c2',
  };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = {
    active: false, kind: 'air_flail_catch', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0,
    emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false, contactX: 0, contactY: 0, tremorPx: 0,
  };

  private hit3SkidActive = false; private hit3SkidElapsedMs = 0; private hit3SkidDustAccumMs = 0;
  private hit3SkidPlan: SpearHeresyHit3SkidPlan | null = null;
  private hit3StartPose: ReturnType<SkeletonRig['getSolvedFrame']>['pose'] | null = null;
  private backHopPushDustFired = false; private backHopLandDustFired = false; private backHopLegActive = false;
  private weaponHidden = false; private activeCatchDipPx = 0; private recallSparksFired = false;
  private javelinParams: BallisticProjectileParams | null = null;
  private pinPhase: 'none' | 'pinned' | 'hang' | 'plop_fall' | 'plop_pause' | 'plop_rise' | 'done' = 'none';
  private pinPhaseElapsedMs = 0; private pinGeom: SpearHeresyPinGeometry | null = null;
  private pinLethal = false; private pinMassKg = 75; private plopFallVy = 0; private plopCurLiftPx = 0;
  private plopStartPose: ReturnType<SkeletonRig['getSolvedFrame']>['pose'] | null = null; private plopRiseDustFired = false;

  reset(): void {
    this.hit3SkidActive = false; this.hit3SkidElapsedMs = 0; this.hit3SkidDustAccumMs = 0;
    this.hit3SkidPlan = null; this.hit3StartPose = null;
    this.backHopPushDustFired = false; this.backHopLandDustFired = false; this.backHopLegActive = false;
    this.weaponHidden = false; this.activeCatchDipPx = 0; this.recallSparksFired = false; this.javelinParams = null;
    this.pinPhase = 'none'; this.pinPhaseElapsedMs = 0; this.pinGeom = null; this.pinLethal = false; this.pinMassKg = 75;
    this.plopFallVy = 0; this.plopCurLiftPx = 0; this.plopStartPose = null; this.plopRiseDustFired = false;
    this.fxScratch.active = false; this.fxScratch.mode = 'none'; this.fxScratch.showBurialSlit = false;
    this.warpVisualScratch.active = false; this.cueVisualScratch.active = false;
  }

  isAttackerWeaponHidden(): boolean { return this.weaponHidden; }
  getActiveCatchDipPx(): number { return this.activeCatchDipPx; }
  getActiveSpearHeresyFx(): SpearHeresyFxVisual | null { return this.fxScratch.active ? this.fxScratch : null; }
  getActiveWarpVisual(): EclipseWarpVisualState | null { return this.warpVisualScratch.active ? this.warpVisualScratch : null; }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }

  onHitGate(input: {
    readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
    readonly defenderHomeX: number; readonly lanePreset: LanePreset; readonly defenderRig: SkeletonRig;
    readonly defenderWeapon: WeaponId | null; readonly defenderCue: DefenderCueTracker;
    readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
    readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  }): boolean {
    if (input.clipId !== 'spear_heresy_crit') return false;
    const arch = input.defenderRig.getArchetypeId();
    if (input.hitIndex === 2) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      const startX = input.defenderRig.getRootX();
      const plan = computeSpearHeresyHit3SkidPlan({ archetype: arch, lanePreset: input.lanePreset, startX, defenderWeapon: input.defenderWeapon });
      this.hit3SkidPlan = plan; this.hit3SkidActive = true; this.hit3SkidElapsedMs = 0; this.hit3SkidDustAccumMs = 40;
      this.hit3StartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, plan.totalDistancePx);
      input.defenderRig.setIKOverride(null); input.defenderRig.setLegOverride(null); input.defenderRig.setCollapseOrientation('supine');
      spawnGroundDustFx(input.pools, input.rng, startX, ARENA_FLOOR_Y, 9, '#c6d4e1');
      if (!ARCHETYPE_SPECS[arch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, startX, ARENA_FLOOR_Y, input.heresyTier, 5);
      return true;
    }
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null; this.hit3SkidActive = false;
      const geom = computeSpearHeresyPinGeometry(arch, input.defenderRig.getRootX(), input.lanePreset);
      this.pinGeom = geom; this.pinPhase = 'pinned'; this.pinPhaseElapsedMs = 0; this.pinLethal = input.triggerLethalNow;
      this.pinMassKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
      this.plopCurLiftPx = geom.pinLiftPx; this.plopFallVy = 0; this.plopRiseDustFired = false;
      input.defenderRig.setIKOverride(null); input.defenderRig.setCollapseProgress(0); input.defenderRig.setCollapseOrientation('supine');
      spawnFloorBurialTwinVDebris(input.pools, input.rng, geom.entryX, ARENA_FLOOR_Y, 'ashlar_stone', false);
      return true;
    }
    return false;
  }

  stepLiveAction(input: {
    readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
    readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number;
    readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
    readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
    readonly onCameraShake: (ampPx: number, durationMs: number) => void;
    readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
  }): SpearHeresyStepResult {
    const out = this.stepScratch;
    out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false;
    this.warpVisualScratch.active = false; this.cueVisualScratch.active = false;
    if (input.clipId !== 'spear_heresy_crit') { this.fxScratch.active = false; this.weaponHidden = false; this.activeCatchDipPx = 0; return out; }
    const t = input.elapsedMs;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.stepHeroBackHopAndHome(t, input, out);
    this.weaponHidden = t >= SPEAR_HERESY_THROW_RELEASE_MS && t < SPEAR_HERESY_RECALL_MID_MS;
    this.activeCatchDipPx = sampleSpearHeresyCatchDipPx(t);
    if (this.hit3SkidActive && this.hit3SkidPlan) this.stepHit3FlatBackSkid(input, hTier);
    this.stepJavelinAndRecall(t, input, hTier);
    if (this.pinPhase !== 'none' && this.pinPhase !== 'done') this.stepPinAndPlop(t, input);
    return out;
  }

  private stepHeroBackHopAndHome(
    t: number,
    input: { readonly attackerHomeX: number; readonly dashX: number; readonly attackerRig: SkeletonRig; readonly pools: RenderPools; readonly rng: SeededRng },
    out: SpearHeresyStepResult,
  ): void {
    const arch = input.attackerRig.getArchetypeId();
    const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    if (t >= SPEAR_HERESY_BACKHOP_START_MS && t < SPEAR_HERESY_BACKHOP_END_MS) {
      const hopU = clamp01((t - SPEAR_HERESY_BACKHOP_START_MS) / (SPEAR_HERESY_BACKHOP_END_MS - SPEAR_HERESY_BACKHOP_START_MS));
      const crouchEnd = 0.15; const airEnd = 0.8;
      const maxLift = getHopHeightForArchetype(arch) * Math.max(0.45, Math.min(1, Math.abs(input.dashX - input.attackerHomeX) / 58));
      input.attackerRig.setFacing(1); this.backHopLegActive = true;
      if (hopU < crouchEnd) {
        out.overrideHeroX = input.dashX;
        input.attackerRig.setRootX(input.dashX); input.attackerRig.setAirborneLiftPx(0);
        input.attackerRig.setLegOverride({ phase: 'crouch_load', phaseProgress: hopU / crouchEnd });
        if (!isFloating && !this.backHopPushDustFired) { this.backHopPushDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.dashX, ARENA_FLOOR_Y, 5, '#9b93a8'); }
      } else if (hopU < airEnd) {
        const airU = (hopU - crouchEnd) / (airEnd - crouchEnd);
        const curX = input.dashX + (input.attackerHomeX - input.dashX) * (1 - (1 - airU) * (1 - airU));
        out.overrideHeroX = curX; input.attackerRig.setRootX(curX);
        input.attackerRig.setAirborneLiftPx(isFloating ? Math.sin(airU * Math.PI) * maxLift : 4 * airU * (1 - airU) * maxLift);
        input.attackerRig.setLegOverride(airU < 0.22 ? { phase: 'toe_off', phaseProgress: airU / 0.22 } : airU < 0.72 ? { phase: 'air_tuck', phaseProgress: (airU - 0.22) / 0.5 } : { phase: 'landing_reach', phaseProgress: (airU - 0.72) / 0.28 });
      } else {
        const landU = (hopU - airEnd) / (1 - airEnd);
        const landingEk = computeLandingKineticEnergy(computeTotalMassKg(arch, 'medium', 'spear'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * Math.max(1, maxLift)));
        out.overrideHeroX = input.attackerHomeX; input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0);
        input.attackerRig.setLegOverride(landU > 0.94 ? null : { phase: 'landing_compress', phaseProgress: landU, landingEk });
        if (!isFloating && !this.backHopLandDustFired) { this.backHopLandDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.attackerHomeX, ARENA_FLOOR_Y, 7, '#c6d4e1'); }
      }
      out.recoveryStartX = input.attackerHomeX;
      return;
    }
    if (t >= SPEAR_HERESY_BACKHOP_END_MS) {
      out.overrideHeroX = input.attackerHomeX; out.recoveryStartX = input.attackerHomeX; out.returnedHome = true;
      input.attackerRig.setFacing(1); input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0);
      if (this.backHopLegActive) { this.backHopLegActive = false; input.attackerRig.setLegOverride(null); }
    }
  }

  private stepHit3FlatBackSkid(
    input: { readonly simDtMs: number; readonly defenderRig: SkeletonRig; readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng },
    hTier: HeresyVisualTier,
  ): void {
    const plan = this.hit3SkidPlan;
    if (!plan) return;
    const arch = input.defenderRig.getArchetypeId();
    this.hit3SkidElapsedMs += input.simDtMs;
    const u = clamp01(this.hit3SkidElapsedMs / Math.max(1, plan.durationMs));
    const curX = plan.startX + plan.totalDistancePx * ((1 - Math.pow(2, -6.4 * u)) / (1 - Math.pow(2, -6.4)));
    const downEase = smoothstep01(Math.min(1, u * 3.0));
    const targetPose = evaluateDefenderReactionPose(arch, arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_supine_buckle' : 'death_supine_flat', input.idleIdx);
    input.defenderRig.setRootX(curX); input.defenderRig.setAirborneLiftPx(0);
    input.defenderRig.setCollapseOrientation('supine'); input.defenderRig.setCollapseProgress(plan.targetCollapse * downEase);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.hit3StartPose ?? targetPose, targetPose, downEase, arch), 0);
    if (u < 0.88) {
      this.hit3SkidDustAccumMs += input.simDtMs;
      const interval = arch === 'ColossalPinnacle' ? 54 : 42;
      while (this.hit3SkidDustAccumMs >= interval) {
        this.hit3SkidDustAccumMs -= interval;
        spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, arch === 'HeavyBrute' || arch === 'ColossalPinnacle' ? 6 : 4, '#9b93a8');
        if (!ARCHETYPE_SPECS[arch].isFloating && arch !== 'ColossalPinnacle') spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, hTier, 2);
      }
    }
    if (u >= 1) { this.hit3SkidActive = false; input.defenderRig.setRootX(plan.finalX); input.defenderRig.setCollapseProgress(plan.targetCollapse); }
  }

  private stepJavelinAndRecall(
    t: number,
    input: { readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly pools: RenderPools; readonly rng: SeededRng },
    hTier: HeresyVisualTier,
  ): void {
    const fx = this.fxScratch;
    fx.tier = hTier; fx.simTimeMs = t;
    if (t >= SPEAR_HERESY_THROW_RELEASE_MS && t < SPEAR_HERESY_HIT4_ABS_MS) {
      if (!this.javelinParams) {
        const hand = input.attackerRig.getSockets().hand_main;
        const geom = computeSpearHeresyPinGeometry(input.defenderRig.getArchetypeId(), input.defenderRig.getRootX(), input.lanePreset);
        this.javelinParams = solveBallisticProjectileParams({
          startX: hand.x + 8, startY: hand.y - 3, targetX: geom.torsoTargetX, targetY: geom.torsoTargetY,
          flightMs: SPEAR_HERESY_HIT4_ABS_MS - SPEAR_HERESY_THROW_RELEASE_MS, mode: 'tangent',
          arcHeightPx: input.lanePreset === 'portrait' ? 28 : 40,
        });
      }
      const flightMs = t - SPEAR_HERESY_THROW_RELEASE_MS;
      const sample = sampleBallisticProjectile(this.javelinParams, flightMs, this.ballisticScratch);
      const prevSample = sampleBallisticProjectile(this.javelinParams, Math.max(0, flightMs - 14), this.prevBallisticScratch);
      fx.active = true; fx.mode = 'flight'; fx.x = sample.x; fx.y = sample.y; fx.prevX = prevSample.x; fx.prevY = prevSample.y;
      fx.angleRad = sample.angleRad; fx.twangAngleRad = 0; fx.twangIntensity = 0; fx.motionBlurStreakPx = sample.motionBlurStreakPx;
      fx.flightProgress = sample.progress; fx.showBurialSlit = false; fx.shaftOpacity = 1; fx.shaftLengthScale = 1;
      return;
    }
    if (t >= SPEAR_HERESY_HIT4_ABS_MS && t < SPEAR_HERESY_RECALL_MID_MS && this.pinGeom) {
      const twang = samplePinnedShaftTwang(
        { mode: 'floor_pin', durationMs: SPEAR_HERESY_PIN_DWELL_MS + 40, initialAmplitudeRad: 0.22, dampingRatio: 0.18, angularFreqRadS: 54, hangingMassKg: this.pinMassKg },
        t - SPEAR_HERESY_HIT4_ABS_MS, this.twangScratch,
      );
      const inDissolve = t >= SPEAR_HERESY_RECALL_START_MS;
      const dissolveU = inDissolve ? clamp01((t - SPEAR_HERESY_RECALL_START_MS) / (SPEAR_HERESY_RECALL_MID_MS - SPEAR_HERESY_RECALL_START_MS)) : 0;
      fx.active = true; fx.mode = inDissolve ? 'dissolving' : 'pinned'; fx.x = this.pinGeom.torsoTargetX; fx.y = this.pinGeom.torsoTargetY;
      fx.angleRad = this.pinGeom.pinAngleRad; fx.twangAngleRad = twang.angleOffsetRad; fx.twangIntensity = twang.motionBlurIntensity;
      fx.entryX = this.pinGeom.entryX; fx.floorY = ARENA_FLOOR_Y; fx.slitHalfWidthPx = 4; fx.showBurialSlit = true;
      fx.shaftOpacity = 1 - dissolveU; fx.shaftLengthScale = this.pinGeom.shaftLengthScale;
    } else {
      fx.active = false; fx.mode = 'none'; fx.showBurialSlit = false; fx.shaftOpacity = 0;
    }
    if (t >= SPEAR_HERESY_RECALL_START_MS && t < SPEAR_HERESY_RECALL_END_MS && this.pinGeom) {
      const localMs = t - SPEAR_HERESY_RECALL_START_MS;
      const hand = input.attackerRig.getSockets().hand_main;
      const palmX = hand.x + 4; const palmBottomY = Math.min(ARENA_FLOOR_Y, hand.y + 18);
      const shaftMidX = (this.pinGeom.torsoTargetX + this.pinGeom.entryX) * 0.5;
      const sa = this.secondaryAnchorScratch;
      sa.originX = shaftMidX; sa.originY = ARENA_FLOOR_Y - 1; sa.destX = shaftMidX; sa.destY = ARENA_FLOOR_Y - 1;
      const sample = sampleEclipseWarpStrips({
        kind: 'return', elapsedMs: localMs, durationMs: SPEAR_HERESY_RECALL_DURATION_MS,
        originX: palmX, originY: palmBottomY, destX: palmX, destY: palmBottomY,
        bodyWidthPx: 18, bodyHeightPx: 36, facing: 1, tier: hTier, seed: 0x59ec, secondaryAnchor: sa,
      }, this.warpSampleScratch);
      const vs = this.warpVisualScratch;
      vs.active = sample.active; vs.kind = 'return'; vs.phase = sample.phase; vs.progress = sample.progress;
      vs.elapsedMs = localMs; vs.durationMs = sample.durationMs; vs.originX = palmX; vs.originY = palmBottomY;
      vs.destX = palmX; vs.destY = palmBottomY; vs.bodyWidthPx = 18; vs.bodyHeightPx = 36; vs.facing = 1;
      vs.tier = hTier; vs.seed = 0x59ec; vs.fighterAlpha = 1; vs.isShredded = false; vs.threadVisible = false; vs.secondaryAnchor = sa;
      if (!this.recallSparksFired && t >= SPEAR_HERESY_RECALL_MID_MS) {
        this.recallSparksFired = true; spawnBladeDissolveSparks(input.pools, input.rng, hand.x, hand.y, true, hTier);
      }
    }
  }

  private stepPinAndPlop(
    t: number,
    input: {
      readonly simDtMs: number; readonly defenderHomeX: number; readonly defenderRig: SkeletonRig;
      readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
      readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng;
      readonly onCameraShake: (ampPx: number, durationMs: number) => void;
      readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
    },
  ): void {
    const geom = this.pinGeom;
    if (!geom) return;
    const arch = input.defenderRig.getArchetypeId();
    const spec = ARCHETYPE_SPECS[arch];
    this.pinPhaseElapsedMs += input.simDtMs;

    if (this.pinPhase === 'pinned') {
      if (t >= SPEAR_HERESY_RECALL_MID_MS) { this.pinPhase = 'hang'; this.pinPhaseElapsedMs = 0; }
      else {
        const dwellU = clamp01((t - SPEAR_HERESY_HIT4_ABS_MS) / Math.max(1, SPEAR_HERESY_PIN_DWELL_MS));
        const liftRamp = smoothstep01(Math.min(1, (t - SPEAR_HERESY_HIT4_ABS_MS) / 38));
        const twangBob = Math.sin(this.twangScratch.angleOffsetRad) * 6;
        if (geom.isAirborneDangle) {
          const curLift = Math.max(0, geom.pinLiftPx * liftRamp + twangBob * 0.35);
          this.plopCurLiftPx = curLift;
          const kickWave = Math.sin(dwellU * Math.PI * 7.5);
          const armWave = Math.sin(dwellU * Math.PI * 6.0) * 0.34;
          const base = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx);
          input.defenderRig.setAirborneLiftPx(curLift); input.defenderRig.setCollapseProgress(0);
          input.defenderRig.setCustomPose({ ...base, torsoLeanRad: -0.26 + twangBob * 0.02, headNodRad: -0.28, frontShoulderRad: 1.48 + armWave, frontElbowFlexRad: 0.92, backShoulderRad: 1.32 - armWave, backElbowFlexRad: 0.86, clothSwayBias: 2.2 }, 0);
          input.defenderRig.setLegOverride(spec.isFloating ? null : { frontBootLiftPx: 2.2 + Math.max(0, kickWave) * 3.6, rearBootLiftPx: 2.2 + Math.max(0, -kickWave) * 3.6, frontBootOffsetDeltaX: kickWave * 3.2, rearBootOffsetDeltaX: -kickWave * 3.2 });
        } else if (arch === 'HeavyBrute') {
          this.plopCurLiftPx = 0;
          const base = evaluateDefenderReactionPose(arch, 'death_supine_buckle', input.idleIdx);
          input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0.12 * liftRamp);
          input.defenderRig.setCustomPose({ ...base, pelvisDropPx: 6.4, torsoLeanRad: -0.32, headNodRad: -0.28, frontShoulderRad: 1.15, frontElbowFlexRad: 0.95, backShoulderRad: 0.92, backElbowFlexRad: 0.88 }, 0);
          input.defenderRig.setLegOverride({ singleKneeDrop: 0.74 * liftRamp, frontBootLiftPx: 3.4 * liftRamp });
        } else {
          this.plopCurLiftPx = 0;
          const base = evaluateDefenderReactionPose(arch, 'flinch3', input.idleIdx);
          input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
          input.defenderRig.setCustomPose({ ...base, rootOffsetX: -3.2, pelvisDropPx: 3.2, torsoLeanRad: -0.34, headNodRad: -0.32, frontShoulderRad: 1.08, frontElbowFlexRad: 0.78, backShoulderRad: 0.94, backElbowFlexRad: 0.82 }, 0);
          input.defenderRig.setLegOverride(null);
        }
        const cv = this.cueVisualScratch;
        cv.active = true; cv.kind = 'air_flail_catch'; cv.normalizedT = dwellU;
        cv.archetypeAdapter = arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
        cv.contactX = geom.torsoTargetX; cv.contactY = geom.torsoTargetY;
        return;
      }
    }
    if (this.pinPhase === 'hang') {
      input.defenderRig.setAirborneLiftPx(this.plopCurLiftPx);
      if (this.pinPhaseElapsedMs >= SPEAR_HERESY_HANG_MS) {
        this.pinPhase = 'plop_fall'; this.pinPhaseElapsedMs = 0; this.plopFallVy = 0;
        this.plopStartPose = input.defenderRig.getSolvedFrame().pose; input.defenderRig.setLegOverride(null);
      }
      return;
    }
    if (this.pinPhase === 'plop_fall') {
      const gFall = DESCENT_GRAVITY_MULT * HEROIC_GRAVITY_PX_S2 * Math.pow(Math.max(1, this.pinMassKg) / REFERENCE_MASS_KG, DESCENT_MASS_EXPONENT);
      let landed = false; let fallU = 1;
      if (geom.isAirborneDangle) {
        this.plopFallVy += gFall * (input.simDtMs * 0.001);
        this.plopCurLiftPx = Math.max(0, this.plopCurLiftPx - this.plopFallVy * (input.simDtMs * 0.001));
        fallU = clamp01(1 - this.plopCurLiftPx / Math.max(1, geom.pinLiftPx)); landed = this.plopCurLiftPx <= 0.02;
      } else { fallU = clamp01(this.pinPhaseElapsedMs / 150); landed = fallU >= 1; }
      const targetCollapse = this.pinLethal ? 1.0 : arch === 'ColossalPinnacle' ? 0.24 : arch === 'HeavyBrute' ? 0.72 : 0.94;
      const downPose = evaluateDefenderReactionPose(arch, this.pinLethal || geom.isAirborneDangle ? 'death_supine_flat' : 'death_supine_buckle', this.pinLethal ? 0 : input.idleIdx);
      input.defenderRig.setAirborneLiftPx(this.plopCurLiftPx); input.defenderRig.setCollapseOrientation('supine');
      input.defenderRig.setCollapseProgress(targetCollapse * smoothstep01(fallU));
      input.defenderRig.setCustomPose(lerpJointPoseRaw(this.plopStartPose ?? downPose, downPose, smoothstep01(fallU), arch), 0);
      if (!this.pinLethal && arch === 'ColossalPinnacle') input.defenderRig.setLegOverride({ singleKneeDrop: 0.85 * smoothstep01(fallU) });
      if (landed) {
        input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(targetCollapse);
        spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, arch === 'ColossalPinnacle' ? 14 : 11, '#c6d4e1');
        input.onCameraShake(2.5, 115);
        if (this.pinLethal) { this.pinPhase = 'done'; input.onStartCollapse(true, 'supine'); return; }
        this.pinPhase = 'plop_pause'; this.pinPhaseElapsedMs = 0; this.plopStartPose = input.defenderRig.getSolvedFrame().pose;
      }
      return;
    }
    if (this.pinPhase === 'plop_pause') {
      if (this.pinPhaseElapsedMs >= SPEAR_HERESY_PLOP_GROUND_PAUSE_MS) {
        this.pinPhase = 'plop_rise'; this.pinPhaseElapsedMs = 0; this.plopStartPose = input.defenderRig.getSolvedFrame().pose; this.plopRiseDustFired = false;
      }
      return;
    }
    if (this.pinPhase === 'plop_rise') {
      const targetCollapse = arch === 'ColossalPinnacle' ? 0.24 : arch === 'HeavyBrute' ? 0.72 : 0.94;
      const p = clamp01(this.pinPhaseElapsedMs / SPEAR_HERESY_PLOP_RISE_MS);
      const meleeDefWep = input.defenderWeapon && isMeleeWeaponId(input.defenderWeapon) ? input.defenderWeapon : null;
      const res = applyThreeBeatGetUpFrame(input.defenderRig, p, targetCollapse, this.plopStartPose ?? evaluateDefenderReactionPose(arch, 'death_supine_flat', input.idleIdx), meleeDefWep, input.idleIdx, arch === 'ColossalPinnacle' ? 0.85 : 0);
      if (!this.plopRiseDustFired && p >= 0.42 && !spec.isFloating) { this.plopRiseDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, 4, '#9b93a8'); }
      if (res.done) {
        this.pinPhase = 'done'; input.defenderRig.setCollapseOrientation('prone');
        const offsetX = input.defenderRig.getRootX() - input.defenderHomeX;
        if (Math.abs(offsetX) > 0.75) {
          const skid = input.defenderSkid;
          skid.active = true; skid.params = this.hit3SkidPlan?.coulombParams ?? null; skid.startX = input.defenderHomeX;
          skid.holdAtEnd = false; skid.returning = true; skid.returnElapsedMs = 0; skid.fromOffsetX = offsetX;
          skid.currentOffsetX = offsetX; skid.traveledPx = 0; skid.lastDustStepIndex = -1;
          skid.returnDurationMs = computeReturnStrideDurationMs(arch, Math.abs(offsetX));
        }
      }
    }
  }
}
