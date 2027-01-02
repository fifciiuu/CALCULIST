import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeLandingKineticEnergy, computeTotalMassKg } from '../physics/kinematics_solver.ts';
import { APEX_STALL_GRAVITY_SCALE, HEROIC_GRAVITY_PX_S2 } from '../physics/physics_types.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import {
  GAUNTLETS_HERESY_BACKHOP_START_MS, GAUNTLETS_HERESY_COMPRESS_END_MS, GAUNTLETS_HERESY_HIT4_ABS_MS,
  GAUNTLETS_HERESY_HIT5_ABS_MS, GAUNTLETS_HERESY_LAND_MS, GAUNTLETS_HERESY_WARP_DURATION_MS,
  GAUNTLETS_HERESY_WARP_END_MS, GAUNTLETS_HERESY_WARP_START_MS,
} from '../render/clips/gauntlets_heresy_clip.ts';
import { spawnAnvilDropDustPlume } from '../render/gauntlet_fx.ts';
import type { GauntletsHeresyFxVisual } from '../render/gauntlets_heresy_fx.ts';
import { type HeresyVisualTier, isHeresyActive } from '../render/heresy_vfx.ts';
import {
  type EclipseWarpSample, type EclipseWarpVisualState, createEclipseWarpSample, sampleEclipseWarpStrips,
} from '../render/heresy_warp.ts';
import { evaluateDefenderReactionPose, isMeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS, type CollapseOrientation, type JointPose, type SkeletonArchetypeId,
  type SkeletonLegOverride, type SkeletonRig, clampJointPose,
} from '../render/skeletons.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnFloorBurialTwinVDebris, spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import { type DefenderSkidTracker, applyThreeBeatGetUpFrame, lerpJointPoseRaw, smoothstep01 } from './defender_recovery.ts';

export const GAUNTLETS_HERESY_APEX_LIFT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 54, ClockworkConstruct: 52, FloatingCaster: 52, HeavyBrute: 36, ColossalPinnacle: 0,
};
export const GAUNTLETS_HERESY_APEX_LIFT_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 46, ClockworkConstruct: 44, FloatingCaster: 44, HeavyBrute: 30, ColossalPinnacle: 0,
};
export const GAUNTLETS_HERESY_PILLAR_DURATION_MS = 255;
export const GAUNTLETS_HERESY_CRATER_DURATION_MS = 1120;
export const GAUNTLETS_HERESY_CRATER_HOLD_MS = 670;
export const GAUNTLETS_HERESY_CRATER_RISE_MS = 400;
export const GAUNTLETS_HERESY_ANVIL_GRAVITY_MULT = 2.6;
export const GAUNTLETS_HERESY_SPIKE_INITIAL_VY_PX_S = 185;
export const GAUNTLETS_HERESY_COLOSSAL_SLAM_MS = 95;
export interface GauntletsHeresyOverheadPlan {
  readonly defenderApexLiftPx: number; readonly heroOverheadX: number; readonly heroOverheadLiftPx: number;
  readonly craterLandX: number; readonly safeCeilingY: number; readonly maxSafeHeroLiftPx: number;
}
export interface GauntletsHeresyStepResult {
  overrideHeroX: number | null; recoveryStartX: number | null; attackerAlpha: number; snappedToDest: boolean; returnedHome: boolean;
}
export interface GauntletsHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
  readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface GauntletsHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
  readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Computes overhead warp & crater-side landing coordinates strictly below safeCeilingY on Desktop & Portrait
export function computeGauntletsHeresyOverheadPlan(input: {
  readonly attackerArchetype: SkeletonArchetypeId; readonly defenderArchetype: SkeletonArchetypeId;
  readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
}): GauntletsHeresyOverheadPlan {
  const safeCeilingY = getSafeCeilingY(input.lanePreset);
  const atkSpec = ARCHETYPE_SPECS[input.attackerArchetype];
  const defArch = input.defenderArchetype;
  const defSpec = ARCHETYPE_SPECS[defArch];
  const atkHeadroomPx = atkSpec.pelvisHeightPx + atkSpec.torsoLengthPx + atkSpec.neckLengthPx + atkSpec.headRyPx + atkSpec.crownExtraPx + 10;
  const maxSafeHeroLiftPx = Math.max(24, ARENA_FLOOR_Y - safeCeilingY - atkHeadroomPx);
  const defVisualTopPx = defSpec.pelvisHeightPx + defSpec.torsoLengthPx + defSpec.neckLengthPx + defSpec.headRyPx + defSpec.crownExtraPx + (defSpec.isFloating ? defSpec.hoverBasePx : 0);
  const targetApexLift = input.lanePreset === 'portrait' ? GAUNTLETS_HERESY_APEX_LIFT_PORTRAIT_PX[defArch] : GAUNTLETS_HERESY_APEX_LIFT_PX[defArch];
  const defenderApexLiftPx = defArch === 'ColossalPinnacle' ? 0 : Math.min(targetApexLift, Math.max(0, ARENA_FLOOR_Y - safeCeilingY - defVisualTopPx - 8));
  const overheadClearancePx = defArch === 'ColossalPinnacle' ? (input.lanePreset === 'portrait' ? 10 : 16) : (input.lanePreset === 'portrait' ? 8 : 10);
  const heroOverheadLiftPx = Math.min(maxSafeHeroLiftPx, defVisualTopPx + defenderApexLiftPx + overheadClearancePx);
  const leadShift = input.lanePreset === 'portrait'
    ? (defArch === 'ColossalPinnacle' ? 15 : defArch === 'HeavyBrute' ? 12 : 9)
    : (defArch === 'ColossalPinnacle' ? 18 : defArch === 'HeavyBrute' ? 14 : 11);
  return {
    defenderApexLiftPx, heroOverheadLiftPx, safeCeilingY, maxSafeHeroLiftPx,
    heroOverheadX: Math.max(input.attackerHomeX + 18, input.defenderHomeX - leadShift),
    craterLandX: Math.max(input.attackerHomeX + 14, input.dashX - (input.lanePreset === 'portrait' ? (defArch === 'ColossalPinnacle' ? 14 : 12) : (defArch === 'ColossalPinnacle' ? 20 : 18))),
  };
}

// Asymmetric Hit-4 extra-high vertical ascent transitioning smoothly into 0.55x g apex stall hang
export function sampleGauntletsHeresyApexLiftPx(peakLiftPx: number, elapsedSinceHit4Ms: number): number {
  if (peakLiftPx <= 0 || !Number.isFinite(elapsedSinceHit4Ms) || elapsedSinceHit4Ms <= 0) return 0;
  if (elapsedSinceHit4Ms < 340) {
    const inv = 1 - clamp01(elapsedSinceHit4Ms / 340);
    return peakLiftPx * (0.88 * (1 - inv * inv * inv));
  }
  if (elapsedSinceHit4Ms < 520) {
    return peakLiftPx * (0.88 + 0.12 * Math.sin(clamp01((elapsedSinceHit4Ms - 340) / 180) * Math.PI * 0.5));
  }
  const stallSec = (elapsedSinceHit4Ms - 520) * 0.001;
  return Math.max(peakLiftPx * 0.88, peakLiftPx - 0.5 * (APEX_STALL_GRAVITY_SCALE * HEROIC_GRAVITY_PX_S2) * stallSec * stallSec * 0.09);
}

export class GauntletsHeresyRuntime {
  private readonly stepScratch: GauntletsHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, attackerAlpha: 1, snappedToDest: false, returnedHome: false };
  private readonly warpSampleScratch: EclipseWarpSample = createEclipseWarpSample();
  private readonly warpVisualScratch: Mutable<EclipseWarpVisualState> = {
    active: false, kind: 'crossup', phase: 'inactive', progress: 0, elapsedMs: 0, durationMs: GAUNTLETS_HERESY_WARP_DURATION_MS,
    originX: 0, originY: ARENA_FLOOR_Y, destX: 0, destY: ARENA_FLOOR_Y, bodyWidthPx: 16, bodyHeightPx: 40,
    facing: 1, tier: 'heresy', seed: 0x9a07, fighterAlpha: 1, isShredded: false, threadVisible: false,
  };
  private readonly fxScratch: Mutable<GauntletsHeresyFxVisual> = {
    active: false, pillarActive: false, pillarX: 0, pillarTopY: 0, pillarBottomY: ARENA_FLOOR_Y, pillarProgress: 0, pillarHalfWidthPx: 10,
    craterActive: false, craterX: 0, craterFloorY: ARENA_FLOOR_Y, craterProgress: 0, craterRadiusScale: 1,
    tier: 'heresy', simTimeMs: 0, seed: 0x9a55,
  };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = {
    active: false, kind: 'air_flail_catch', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0,
    emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false,
    contactX: 0, contactY: 0, tremorPx: 0,
  };
  private readonly heroLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0, landingEk: undefined };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: 'toe_off', phaseProgress: 0, singleKneeDrop: undefined };
  private readonly downTargetScratch: { pose: JointPose | null; collapse: number; singleKnee: number } = { pose: null, collapse: 0, singleKnee: 0 };

  private plan: GauntletsHeresyOverheadPlan | null = null;
  private attackerAlpha = 1; private warpSnapped = false; private heroLandDustFired = false; private heroLegActive = false;
  private defPhase: 'none' | 'launch_hang' | 'anvil_spike' | 'colossal_slam' | 'crater_hold' | 'crater_rise' | 'done' = 'none';
  private defPhaseElapsedMs = 0; private spikeStartLiftPx = 0; private spikeLethal = false; private spikeMassKg = 75;
  private pillarElapsedMs = -1; private craterElapsedMs = -1; private riseStartPose: JointPose | null = null; private riseDustFired = false;

  reset(): void {
    this.plan = null; this.attackerAlpha = 1; this.warpSnapped = false; this.heroLandDustFired = false; this.heroLegActive = false;
    this.defPhase = 'none'; this.defPhaseElapsedMs = 0; this.spikeStartLiftPx = 0; this.spikeLethal = false; this.spikeMassKg = 75;
    this.pillarElapsedMs = -1; this.craterElapsedMs = -1; this.riseStartPose = null; this.riseDustFired = false;
    this.warpVisualScratch.active = false; this.fxScratch.active = false; this.fxScratch.pillarActive = false;
    this.fxScratch.craterActive = false; this.cueVisualScratch.active = false;
  }

  getAttackerAlpha(): number { return this.attackerAlpha; }
  getActiveWarpVisual(): EclipseWarpVisualState | null { return this.warpVisualScratch.active ? this.warpVisualScratch : null; }
  getActiveGauntletsHeresyFx(): GauntletsHeresyFxVisual | null { return this.fxScratch.active ? this.fxScratch : null; }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }

  onHitGate(input: GauntletsHeresyHitGateInput): boolean {
    if (input.clipId !== 'gauntlets_heresy_crit') return false;
    const arch = input.defenderRig.getArchetypeId();
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null;
      input.defenderSkid.active = false; input.defenderSkid.returning = false;
      this.plan = computeGauntletsHeresyOverheadPlan({
        attackerArchetype: input.attackerRig.getArchetypeId(), defenderArchetype: arch,
        attackerHomeX: input.attackerHomeX, dashX: input.dashX, defenderHomeX: input.defenderHomeX, lanePreset: input.lanePreset,
      });
      this.defPhase = 'launch_hang'; this.defPhaseElapsedMs = 0;
      this.spikeMassKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
      input.defenderRig.setRootX(input.defenderHomeX); input.defenderRig.setIKOverride(null);
      input.defenderRig.setCollapseProgress(0); input.defenderRig.setCollapseOrientation('prone');
      if (arch === 'ColossalPinnacle') {
        input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setLegOverride(null);
        spawnGroundDustFx(input.pools, input.rng, input.defenderHomeX, ARENA_FLOOR_Y, 8, '#c6d4e1');
      } else {
        this.defLegScratch.phase = 'toe_off'; this.defLegScratch.phaseProgress = 0; this.defLegScratch.singleKneeDrop = undefined;
        input.defenderRig.setLegOverride(this.defLegScratch);
      }
      this.applyDefenderApexHangPose(GAUNTLETS_HERESY_HIT4_ABS_MS, input.defenderRig, input.idleIdx);
      return true;
    }
    if (input.hitIndex === 4) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null; this.cueVisualScratch.active = false;
      this.spikeLethal = input.triggerLethalNow; this.spikeStartLiftPx = input.defenderRig.getAirborneLiftPx();
      this.defPhaseElapsedMs = 0; this.pillarElapsedMs = 0; this.riseDustFired = false;
      const fx = this.fxScratch;
      fx.active = true; fx.pillarActive = true; fx.pillarX = input.defenderHomeX;
      fx.pillarTopY = Math.min(ARENA_FLOOR_Y - 24, input.attackerRig.getSockets().hand_main.y - 4);
      fx.pillarBottomY = ARENA_FLOOR_Y; fx.pillarProgress = 0;
      fx.pillarHalfWidthPx = arch === 'ColossalPinnacle' ? 14 : arch === 'HeavyBrute' ? 11.5 : 9.5;
      fx.tier = hTier; fx.simTimeMs = GAUNTLETS_HERESY_HIT5_ABS_MS;
      this.riseStartPose = input.defenderRig.getSolvedFrame().pose;
      if (arch === 'ColossalPinnacle' || this.spikeStartLiftPx <= 0.5) {
        this.defPhase = 'colossal_slam';
        this.triggerCraterImpactFx(input.defenderHomeX, arch, hTier, GAUNTLETS_HERESY_HIT5_ABS_MS, input.pools, input.rng);
      } else { this.defPhase = 'anvil_spike'; }
      return true;
    }
    return false;
  }

  stepLiveAction(input: GauntletsHeresyStepInput): GauntletsHeresyStepResult {
    const out = this.stepScratch;
    out.overrideHeroX = null; out.recoveryStartX = null; out.attackerAlpha = 1; out.snappedToDest = false; out.returnedHome = false;
    this.warpVisualScratch.active = false; this.cueVisualScratch.active = false;
    if (input.clipId !== 'gauntlets_heresy_crit') { this.attackerAlpha = 1; this.fxScratch.active = false; return out; }
    const t = input.elapsedMs;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    if (!this.plan) {
      this.plan = computeGauntletsHeresyOverheadPlan({
        attackerArchetype: input.attackerRig.getArchetypeId(), defenderArchetype: input.defenderRig.getArchetypeId(),
        attackerHomeX: input.attackerHomeX, dashX: input.dashX, defenderHomeX: input.defenderHomeX, lanePreset: input.lanePreset,
      });
    }
    this.stepHeroOverheadAndLanding(t, input, hTier, out);
    this.stepDefenderLaunchAndCrater(t, input, hTier);
    this.stepMeteorAndCraterFx(t, input.simDtMs, hTier);
    return out;
  }

  private setHeroLeg(rig: SkeletonRig, phase: SkeletonLegOverride['phase'], progress: number, landingEk?: number): void {
    this.heroLegScratch.phase = phase; this.heroLegScratch.phaseProgress = progress; this.heroLegScratch.landingEk = landingEk;
    rig.setLegOverride(this.heroLegScratch);
    this.heroLegActive = true;
  }

  private stepHeroOverheadAndLanding(t: number, input: GauntletsHeresyStepInput, hTier: HeresyVisualTier, out: GauntletsHeresyStepResult): void {
    const plan = this.plan!;
    const atkArch = input.attackerRig.getArchetypeId();
    const atkHb = input.attackerRig.getSockets().hurtbox;
    if (t < GAUNTLETS_HERESY_WARP_START_MS) { this.attackerAlpha = 1; return; }

    if (t < GAUNTLETS_HERESY_WARP_END_MS) {
      const localMs = t - GAUNTLETS_HERESY_WARP_START_MS;
      const destY = ARENA_FLOOR_Y - plan.heroOverheadLiftPx;
      const sample = sampleEclipseWarpStrips({
        kind: 'crossup', elapsedMs: localMs, durationMs: GAUNTLETS_HERESY_WARP_DURATION_MS,
        originX: input.dashX, originY: ARENA_FLOOR_Y, destX: plan.heroOverheadX, destY,
        bodyWidthPx: atkHb.width, bodyHeightPx: atkHb.height, facing: 1, tier: hTier, seed: 0x9a07,
      }, this.warpSampleScratch);
      const vs = this.warpVisualScratch;
      vs.active = sample.active; vs.kind = 'crossup'; vs.phase = sample.phase; vs.progress = sample.progress;
      vs.elapsedMs = localMs; vs.durationMs = sample.durationMs; vs.originX = input.dashX; vs.originY = ARENA_FLOOR_Y;
      vs.destX = plan.heroOverheadX; vs.destY = destY; vs.bodyWidthPx = atkHb.width; vs.bodyHeightPx = atkHb.height;
      vs.facing = 1; vs.tier = hTier; vs.seed = 0x9a07; vs.fighterAlpha = sample.fighterAlpha; vs.isShredded = sample.isShredded; vs.threadVisible = false;
      this.attackerAlpha = sample.fighterAlpha; out.attackerAlpha = sample.fighterAlpha;
      const atDest = sample.atDestination;
      if (atDest && !this.warpSnapped) { this.warpSnapped = true; out.snappedToDest = true; }
      const x = atDest ? plan.heroOverheadX : input.dashX;
      out.overrideHeroX = x; out.recoveryStartX = plan.craterLandX;
      input.attackerRig.setFacing(1); input.attackerRig.setRootX(x); input.attackerRig.setAirborneLiftPx(atDest ? plan.heroOverheadLiftPx : 0);
      if (atDest) this.setHeroLeg(input.attackerRig, 'air_tuck', 0.45);
      else { input.attackerRig.setLegOverride(null); this.heroLegActive = false; }
      return;
    }

    this.attackerAlpha = 1; out.attackerAlpha = 1; out.recoveryStartX = plan.craterLandX;
    if (!this.warpSnapped) { this.warpSnapped = true; out.snappedToDest = true; }

    const strikeDrop = Math.min(16, plan.heroOverheadLiftPx * 0.14);
    const followDrop = Math.min(14, plan.heroOverheadLiftPx * 0.13);
    if (t < 2260) {
      let lift = plan.heroOverheadLiftPx;
      if (t < 2110) lift = Math.min(plan.maxSafeHeroLiftPx, plan.heroOverheadLiftPx + Math.sin(clamp01((t - GAUNTLETS_HERESY_WARP_END_MS) / (2110 - GAUNTLETS_HERESY_WARP_END_MS)) * Math.PI) * 1.6);
      else if (t < GAUNTLETS_HERESY_HIT5_ABS_MS) { const u = clamp01((t - 2110) / (GAUNTLETS_HERESY_HIT5_ABS_MS - 2110)); lift = plan.heroOverheadLiftPx - u * u * strikeDrop; }
      else lift = plan.heroOverheadLiftPx - strikeDrop - clamp01((t - GAUNTLETS_HERESY_HIT5_ABS_MS) / (2260 - GAUNTLETS_HERESY_HIT5_ABS_MS)) * followDrop;
      out.overrideHeroX = plan.heroOverheadX; input.attackerRig.setFacing(1); input.attackerRig.setRootX(plan.heroOverheadX);
      input.attackerRig.setAirborneLiftPx(Math.max(0, lift)); this.setHeroLeg(input.attackerRig, 'air_tuck', 0.52); return;
    }
    if (t < GAUNTLETS_HERESY_LAND_MS) {
      const descU = clamp01((t - 2260) / (GAUNTLETS_HERESY_LAND_MS - 2260));
      const curX = plan.heroOverheadX + (plan.craterLandX - plan.heroOverheadX) * smoothstep01(descU);
      out.overrideHeroX = curX; input.attackerRig.setFacing(1); input.attackerRig.setRootX(curX);
      input.attackerRig.setAirborneLiftPx(Math.max(0, Math.max(0, plan.heroOverheadLiftPx - strikeDrop - followDrop) * (1 - descU * descU)));
      this.setHeroLeg(input.attackerRig, 'landing_reach', descU); return;
    }
    if (t < GAUNTLETS_HERESY_BACKHOP_START_MS) {
      out.overrideHeroX = plan.craterLandX; input.attackerRig.setFacing(1); input.attackerRig.setRootX(plan.craterLandX); input.attackerRig.setAirborneLiftPx(0);
      if (!ARCHETYPE_SPECS[atkArch].isFloating && !this.heroLandDustFired) { this.heroLandDustFired = true; spawnGroundDustFx(input.pools, input.rng, plan.craterLandX, ARENA_FLOOR_Y, 8, '#c6d4e1'); }
      if (t < GAUNTLETS_HERESY_COMPRESS_END_MS) {
        const compU = clamp01((t - GAUNTLETS_HERESY_LAND_MS) / (GAUNTLETS_HERESY_COMPRESS_END_MS - GAUNTLETS_HERESY_LAND_MS));
        const landingEk = computeLandingKineticEnergy(computeTotalMassKg(atkArch, 'medium', 'gauntlets'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * Math.max(12, plan.heroOverheadLiftPx)));
        this.setHeroLeg(input.attackerRig, 'landing_compress', compU, landingEk);
      } else if (this.heroLegActive) { this.heroLegActive = false; input.attackerRig.setLegOverride(null); }
      return;
    }
    if (this.heroLegActive) { this.heroLegActive = false; input.attackerRig.setLegOverride(null); }
  }

  private applyDefenderApexHangPose(t: number, defenderRig: SkeletonRig, idleIdx: number): void {
    const plan = this.plan!;
    const arch = defenderRig.getArchetypeId();
    const spec = ARCHETYPE_SPECS[arch];
    const dt4 = Math.max(0, t - GAUNTLETS_HERESY_HIT4_ABS_MS);
    const liftPx = sampleGauntletsHeresyApexLiftPx(plan.defenderApexLiftPx, dt4);
    const lookingUp = t >= GAUNTLETS_HERESY_WARP_START_MS;
    const lookU = lookingUp ? clamp01((t - GAUNTLETS_HERESY_WARP_START_MS) / (GAUNTLETS_HERESY_HIT5_ABS_MS - GAUNTLETS_HERESY_WARP_START_MS)) : 0;
    const flail = Math.sin(dt4 * 0.022) * (lookingUp ? 0.14 : 0.28);
    const base = evaluateDefenderReactionPose(arch, arch === 'ColossalPinnacle' ? 'flinch3' : 'launch_air', idleIdx);
    defenderRig.setIKOverride(null); defenderRig.setAirborneLiftPx(liftPx); defenderRig.setCollapseProgress(0);

    if (arch === 'ColossalPinnacle') {
      const heaveU = smoothstep01(Math.min(1, dt4 / 190));
      defenderRig.setLegOverride(null);
      defenderRig.setCustomPose(clampJointPose({
        ...base, rootOffsetX: -2.2 * heaveU, pelvisDropPx: 2.0 * heaveU, torsoLeanRad: -0.18 - 0.06 * lookU, headNodRad: -0.32,
        frontShoulderRad: lookingUp ? 1.56 + flail * 0.5 : 0.92, frontElbowFlexRad: lookingUp ? 0.86 : 1.04,
        backShoulderRad: lookingUp ? 1.48 - flail * 0.5 : 0.86, backElbowFlexRad: lookingUp ? 0.92 : 1.12, clothSwayBias: 2.2,
      }, spec), 0);
    } else {
      const climbU = clamp01(dt4 / 320);
      this.defLegScratch.phase = climbU < 0.45 ? 'toe_off' : 'air_tuck';
      this.defLegScratch.phaseProgress = climbU < 0.45 ? climbU / 0.45 : Math.min(1, (climbU - 0.45) / 0.55);
      this.defLegScratch.singleKneeDrop = undefined;
      defenderRig.setLegOverride(this.defLegScratch);
      defenderRig.setCustomPose(clampJointPose({
        ...base, rootOffsetX: 0, pelvisDropPx: 0, hoverOffsetPx: spec.isFloating ? base.hoverOffsetPx : 0,
        torsoLeanRad: lookingUp ? -0.24 : -0.18, headNodRad: lookingUp ? -0.32 : -0.24,
        frontShoulderRad: (lookingUp ? 1.9 : 1.76) + flail, frontElbowFlexRad: lookingUp ? 0.96 : 0.54,
        backShoulderRad: (lookingUp ? 1.82 : 1.68) - flail, backElbowFlexRad: lookingUp ? 1.04 : 0.62, clothSwayBias: 2.4,
      }, spec), 0);
    }
    const s = defenderRig.getSockets();
    const cv = this.cueVisualScratch;
    cv.active = true; cv.kind = lookingUp ? 'shield_eyes_brace' : 'air_flail_catch';
    cv.normalizedT = lookingUp ? lookU : clamp01(dt4 / Math.max(1, GAUNTLETS_HERESY_WARP_START_MS - GAUNTLETS_HERESY_HIT4_ABS_MS));
    cv.archetypeAdapter = arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
    cv.contactX = s.head.x; cv.contactY = s.head.y - 4; cv.tremorPx = lookingUp ? 0.8 : 0;
  }

  private fillCraterDownTarget(arch: SkeletonArchetypeId, lethal: boolean, idleIdx: number): void {
    const out = this.downTargetScratch;
    if (lethal) { out.pose = evaluateDefenderReactionPose(arch, 'death_flat', 0); out.collapse = 1; out.singleKnee = 0; return; }
    if (arch === 'ColossalPinnacle') {
      const base = evaluateDefenderReactionPose('ColossalPinnacle', 'death_kneel', idleIdx);
      out.pose = clampJointPose({ ...base, rootOffsetX: -2.0, pelvisDropPx: 11.4, torsoLeanRad: 0.42, headNodRad: 0.36 }, ARCHETYPE_SPECS.ColossalPinnacle);
      out.collapse = 0.24; out.singleKnee = 0.92; return;
    }
    if (arch === 'HeavyBrute') { out.pose = evaluateDefenderReactionPose(arch, 'death_kneel', idleIdx); out.collapse = 0.56; out.singleKnee = 0; return; }
    out.pose = evaluateDefenderReactionPose(arch, 'floor_down', idleIdx); out.collapse = 0.94; out.singleKnee = 0;
  }

  private triggerCraterImpactFx(x: number, arch: SkeletonArchetypeId, hTier: HeresyVisualTier, simTimeMs: number, pools: RenderPools, rng: SeededRng): void {
    this.craterElapsedMs = 0;
    const fx = this.fxScratch;
    fx.active = true; fx.craterActive = true; fx.craterX = x; fx.craterFloorY = ARENA_FLOOR_Y; fx.craterProgress = 0;
    fx.craterRadiusScale = arch === 'ColossalPinnacle' ? 1.45 : arch === 'HeavyBrute' ? 1.22 : 1.0;
    fx.tier = hTier; fx.simTimeMs = simTimeMs;
    spawnFloorBurialTwinVDebris(pools, rng, x, ARENA_FLOOR_Y, 'ashlar_stone', false);
    const effVy = Math.max(GAUNTLETS_HERESY_SPIKE_INITIAL_VY_PX_S, this.spikeStartLiftPx * 5.2);
    spawnAnvilDropDustPlume(pools, rng, x, ARENA_FLOOR_Y, computeLandingKineticEnergy(this.spikeMassKg, effVy * 1.45));
  }

  private stepDefenderLaunchAndCrater(t: number, input: GauntletsHeresyStepInput, hTier: HeresyVisualTier): void {
    if (this.defPhase === 'none' || this.defPhase === 'done') return;
    const arch = input.defenderRig.getArchetypeId();
    this.defPhaseElapsedMs += input.simDtMs;
    input.defenderRig.setRootX(input.defenderHomeX);
    if (this.defPhase === 'launch_hang') { this.applyDefenderApexHangPose(t, input.defenderRig, input.idleIdx); return; }

    this.fillCraterDownTarget(arch, this.spikeLethal, input.idleIdx);
    const downPose = this.downTargetScratch.pose!;
    const downCol = this.downTargetScratch.collapse;
    const downKnee = this.downTargetScratch.singleKnee;

    if (this.defPhase === 'anvil_spike') {
      const sec = this.defPhaseElapsedMs * 0.001;
      const effInitialVy = Math.max(GAUNTLETS_HERESY_SPIKE_INITIAL_VY_PX_S, this.spikeStartLiftPx * 5.2);
      const dropPx = effInitialVy * sec + 0.5 * (HEROIC_GRAVITY_PX_S2 * GAUNTLETS_HERESY_ANVIL_GRAVITY_MULT) * sec * sec;
      const curLift = Math.max(0, this.spikeStartLiftPx - dropPx);
      const frac = clamp01(1 - curLift / Math.max(1, this.spikeStartLiftPx));
      input.defenderRig.setAirborneLiftPx(curLift); input.defenderRig.setCollapseOrientation('prone');
      input.defenderRig.setCollapseProgress(downCol * frac * 0.55);
      input.defenderRig.setCustomPose(lerpJointPoseRaw(this.riseStartPose ?? downPose, downPose, frac * 0.72, arch), 0);
      if (curLift > 1) {
        this.defLegScratch.phase = 'landing_reach'; this.defLegScratch.phaseProgress = frac; this.defLegScratch.singleKneeDrop = undefined;
        input.defenderRig.setLegOverride(this.defLegScratch);
      } else { input.defenderRig.setLegOverride(null); }
      if (curLift <= 0.05) {
        input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(downCol);
        input.defenderRig.setCustomPose(downPose, 0); input.defenderRig.setLegOverride(null);
        this.triggerCraterImpactFx(input.defenderHomeX, arch, hTier, t, input.pools, input.rng);
        input.onCameraShake(4.5, 140);
        if (this.spikeLethal) { this.defPhase = 'done'; input.onStartCollapse(true, 'prone'); return; }
        this.defPhase = 'crater_hold'; this.defPhaseElapsedMs = 0; this.riseStartPose = downPose;
      }
      return;
    }

    if (this.defPhase === 'colossal_slam') {
      const u = clamp01(this.defPhaseElapsedMs / GAUNTLETS_HERESY_COLOSSAL_SLAM_MS);
      const ease = this.spikeLethal ? 1 - (1 - u) * (1 - u) : smoothstep01(u);
      input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseOrientation('prone');
      input.defenderRig.setCollapseProgress(downCol * ease);
      input.defenderRig.setCustomPose(lerpJointPoseRaw(this.riseStartPose ?? downPose, downPose, ease, arch), 0);
      if (!this.spikeLethal && downKnee > 0) {
        this.defLegScratch.phase = undefined; this.defLegScratch.singleKneeDrop = downKnee * ease;
        input.defenderRig.setLegOverride(this.defLegScratch);
      } else { input.defenderRig.setLegOverride(null); }
      if (u >= 1) {
        input.onCameraShake(4.5, 140);
        if (this.spikeLethal) { this.defPhase = 'done'; input.defenderRig.setCollapseProgress(1); input.onStartCollapse(true, 'prone'); return; }
        this.defPhase = 'crater_hold'; this.defPhaseElapsedMs = 0; this.riseStartPose = downPose;
      }
      return;
    }

    if (this.defPhase === 'crater_hold') {
      input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(downCol);
      if (downKnee > 0) { this.defLegScratch.phase = undefined; this.defLegScratch.singleKneeDrop = downKnee; input.defenderRig.setLegOverride(this.defLegScratch); }
      if (this.defPhaseElapsedMs >= GAUNTLETS_HERESY_CRATER_HOLD_MS) {
        this.defPhase = 'crater_rise'; this.defPhaseElapsedMs = 0;
        this.riseStartPose = input.defenderRig.getSolvedFrame().pose; this.riseDustFired = false;
      }
      return;
    }

    const riseDurMs = arch === 'FloatingCaster' ? 360 : GAUNTLETS_HERESY_CRATER_RISE_MS;
    const rawP = clamp01(this.defPhaseElapsedMs / riseDurMs);
    const p = rawP >= 1 ? 1 : Math.pow(rawP, 1.12);
    const meleeDefWep = input.defenderWeapon && isMeleeWeaponId(input.defenderWeapon) ? input.defenderWeapon : null;
    const res = applyThreeBeatGetUpFrame(input.defenderRig, p, downCol, this.riseStartPose ?? downPose, meleeDefWep, input.idleIdx, downKnee);
    if (!ARCHETYPE_SPECS[arch].isFloating && downKnee <= 0 && rawP > 0.24 && rawP < 0.78) {
      const kneePulse = Math.sin(clamp01((rawP - 0.24) / 0.54) * Math.PI) * 0.68;
      const baseLeg = res.sample.legOverride;
      this.defLegScratch.phase = undefined;
      this.defLegScratch.frontBootOffsetDeltaX = baseLeg?.frontBootOffsetDeltaX ?? 0;
      this.defLegScratch.frontBootLiftPx = baseLeg?.frontBootLiftPx ?? 0;
      this.defLegScratch.rearBootOffsetDeltaX = baseLeg?.rearBootOffsetDeltaX ?? 0;
      this.defLegScratch.rearBootLiftPx = baseLeg?.rearBootLiftPx ?? 0;
      this.defLegScratch.singleKneeDrop = kneePulse;
      input.defenderRig.setLegOverride(this.defLegScratch);
    }
    if (!this.riseDustFired && rawP >= 0.42 && !ARCHETYPE_SPECS[arch].isFloating) {
      this.riseDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.defenderHomeX, ARENA_FLOOR_Y, 4, '#9b93a8');
    }
    if (res.done) { this.defPhase = 'done'; this.riseStartPose = null; }
  }

  private stepMeteorAndCraterFx(t: number, simDtMs: number, hTier: HeresyVisualTier): void {
    const fx = this.fxScratch;
    fx.tier = hTier; fx.simTimeMs = t;
    if (this.pillarElapsedMs >= 0) {
      this.pillarElapsedMs += simDtMs;
      const p = this.pillarElapsedMs / GAUNTLETS_HERESY_PILLAR_DURATION_MS;
      if (p >= 1) { this.pillarElapsedMs = -1; fx.pillarActive = false; fx.pillarProgress = 1; } else { fx.pillarActive = true; fx.pillarProgress = clamp01(p); }
    } else { fx.pillarActive = false; }
    if (this.craterElapsedMs >= 0) {
      this.craterElapsedMs += simDtMs;
      const cp = this.craterElapsedMs / GAUNTLETS_HERESY_CRATER_DURATION_MS;
      if (cp >= 1) { this.craterElapsedMs = -1; fx.craterActive = false; fx.craterProgress = 1; } else { fx.craterActive = true; fx.craterProgress = clamp01(cp); }
    } else { fx.craterActive = false; }
    fx.active = fx.pillarActive || fx.craterActive;
  }
}
