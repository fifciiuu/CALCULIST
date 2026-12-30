import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type GroundedStrideLegSample, solveGroundedStrideLegOverride } from '../physics/footwork_solver.ts';
import { type CoulombSkidParams, computeAvailableRunwayPx, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import { RUNWAY_EDGE_MARGIN_PX } from '../physics/physics_types.ts';
import {
  GREATSWORD_HERESY_HIT3_ABS_MS, GREATSWORD_HERESY_RETREAT_END_MS, GREATSWORD_HERESY_RETREAT_START_MS,
  GREATSWORD_HERESY_STEPBACK_END_MS, GREATSWORD_HERESY_STEPBACK_START_MS, GREATSWORD_HERESY_WAVE_LAUNCH_MS,
} from '../render/clips/greatsword_heresy_clip.ts';
import { type GreatswordCrescentWaveVisual, resolveGreatswordCrescentMetrics } from '../render/greatsword_heresy_fx.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId, type SkeletonRig } from '../render/skeletons.ts';
import { computeTwoHandPommelAxis, getWeaponTipWorld } from '../render/weapon_renderer.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import { triggerDefenderFloorSlamPancake } from './defender_knockdown.ts';
import { type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw, resolveDefenderStandingPose, smoothstep01 } from './defender_recovery.ts';
import { getArenaRightBound } from './dodge_death.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX = 20;
export const GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX = 12;
export const GREATSWORD_HERESY_STANDOFF_GAP_DESKTOP_PX = 18;
export const GREATSWORD_HERESY_STANDOFF_GAP_PORTRAIT_PX = 14;
export const GREATSWORD_HERESY_WAVE_DURATION_MS = 355;
export const GREATSWORD_HERESY_SKIP_PEAK_DESKTOP_PX = 10;
export const GREATSWORD_HERESY_SKIP_PEAK_PORTRAIT_PX = 7.5;
export const GREATSWORD_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;
export const GREATSWORD_HERESY_CATCH_FOOTING_MS = 220;

export const GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 65, ClockworkConstruct: 65, FloatingCaster: 65, HeavyBrute: 38, ColossalPinnacle: 18,
};
export const GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 30, ClockworkConstruct: 30, FloatingCaster: 30, HeavyBrute: 18, ColossalPinnacle: 8,
};

export interface GreatswordHeresySkidPlan {
  readonly archetype: SkeletonArchetypeId; readonly availableRunwayPx: number;
  readonly totalDistancePx: number; readonly canAirSkip: boolean;
  readonly skipPeakPx: number; readonly skipTimeFrac: number;
  readonly bounceTravelFrac: number; readonly durationMs: number;
  readonly coulombParams: CoulombSkidParams;
}
export interface GreatswordHeresySkipSample {
  offsetX: number; liftPx: number; progress: number; phase: 'skip' | 'skid' | 'settled';
}
export interface GreatswordHeresyStepResult {
  overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Ensures >= 20px Desktop / >= 12px Portrait step-back AND clear 14-18px empty-air standoff gap before Hit 3
export function computeGreatswordHeresyStandoffX(input: {
  readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number;
  readonly defenderArchetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
}): number {
  const minStep = input.lanePreset === 'portrait' ? GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX : GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX;
  const desiredGap = input.lanePreset === 'portrait' ? GREATSWORD_HERESY_STANDOFF_GAP_PORTRAIT_PX : GREATSWORD_HERESY_STANDOFF_GAP_DESKTOP_PX;
  const defHurtboxLeft = input.defenderHomeX - ARCHETYPE_SPECS[input.defenderArchetype].hurtboxHalfWidthPx;
  const targetX = Math.min(input.dashX - minStep, defHurtboxLeft - desiredGap - 51.5);
  return clamp(targetX, input.attackerHomeX + 24, input.dashX - minStep);
}

export function computeGreatswordHeresySkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): GreatswordHeresySkidPlan {
  const arch = input.archetype;
  const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? GREATSWORD_HERESY_SKIP_PEAK_PORTRAIT_PX : GREATSWORD_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip
    ? (input.lanePreset === 'portrait' ? 420 : 560)
    : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 380 : 500) : (input.lanePreset === 'portrait' ? 340 : 440);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({
    archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg),
    tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW,
  });
  return {
    archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx,
    skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? GREATSWORD_HERESY_BOUNCE_TRAVEL_FRAC : 0,
    durationMs, coulombParams,
  };
}

// Monotonic runway-clamped skip-bounce (55% travel) + easeOutExpo friction skid with zero wall bounce
export function sampleGreatswordHeresySkipSkid(
  plan: GreatswordHeresySkidPlan, elapsedMs: number, out: GreatswordHeresySkipSample,
): GreatswordHeresySkipSample {
  const u = clamp01(plan.durationMs > 0 ? elapsedMs / plan.durationMs : 1);
  out.progress = u;
  if (u >= 1 || plan.totalDistancePx <= 0.05) {
    out.offsetX = plan.totalDistancePx; out.liftPx = 0; out.phase = 'settled';
    return out;
  }
  if (plan.canAirSkip && plan.skipTimeFrac > 0) {
    if (u < plan.skipTimeFrac) {
      const su = u / plan.skipTimeFrac;
      out.offsetX = plan.totalDistancePx * plan.bounceTravelFrac * (su * (1.28 - 0.28 * su));
      out.liftPx = Math.sin(su * Math.PI) * plan.skipPeakPx;
      out.phase = 'skip';
      return out;
    }
    const ku = clamp01((u - plan.skipTimeFrac) / (1 - plan.skipTimeFrac));
    const skidEase = (1 - Math.pow(2, -7.2 * ku)) / (1 - Math.pow(2, -7.2));
    out.offsetX = plan.totalDistancePx * (plan.bounceTravelFrac + (1 - plan.bounceTravelFrac) * skidEase);
    out.liftPx = 0; out.phase = 'skid';
    return out;
  }
  const groundEase = (1 - Math.pow(2, -6.5 * u)) / (1 - Math.pow(2, -6.5));
  out.offsetX = plan.totalDistancePx * groundEase; out.liftPx = 0; out.phase = 'skid';
  return out;
}

function spawnCrescentGroundWakeDust(pools: RenderPools, rng: SeededRng, x: number, heresyTier: HeresyVisualTier): void {
  const rimHex = resolveHeresyRimHex(heresyTier);
  for (let i = 0; i < 3; i += 1) {
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 180 + rng.nextInt(0, 90), layer: 'back',
      shape: i === 0 ? 'spark_line' : 'pixel', x: x - rng.next() * 8, y: ARENA_FLOOR_Y - 1 - rng.next() * 2,
      vx: 38 + rng.next() * 34, vy: -8 - rng.next() * 14, gravityPxPerSec2: 120, dragPerSec: 2.6,
      sizePx: i === 1 ? 2 : 1, colorHex: i === 0 ? rimHex : '#9b93a8',
      lightColorHex: i === 0 ? rimHex : undefined, lightRadiusPx: i === 0 ? 4 : 0, lightIntensity: i === 0 ? 0.24 : 0, glowBands: 2,
    });
  }
}

export class GreatswordHeresyRuntime {
  private readonly stepScratch: GreatswordHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly strideScratch: GroundedStrideLegSample = {
    rearBootLiftPx: 0, frontBootLiftPx: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0, stepIndex: -1,
  };
  private readonly skipScratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly waveScratch: Mutable<GreatswordCrescentWaveVisual> = {
    active: false, headX: 0, centerY: ARENA_FLOOR_Y - 21, halfHeightPx: 18, facing: 1,
    progress: 0, impactProgress: 60 / GREATSWORD_HERESY_WAVE_DURATION_MS, tier: 'heresy', simTimeMs: 0, seed: 0x65a3,
  };

  private standoffX: number | null = null;
  private stepBackDustStartFired = false;
  private stepBackDustPlantFired = false;
  private lastRetreatStepIdx = -1;
  private legOverrideActive = false;
  private waveLocked = false;
  private waveLaunchX = 0;
  private waveTargetX = 0;
  private wavePassEndX = 0;
  private waveWakeAccumMs = 0;
  private skidActive = false;
  private skidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid';
  private skidElapsedMs = 0;
  private skidStartX = 0;
  private skidLethal = false;
  private skidBounceDustFired = false;
  private skidDustAccumMs = 0;
  private skidPlan: GreatswordHeresySkidPlan | null = null;
  private skidStartPose: ReturnType<SkeletonRig['getSolvedFrame']>['pose'] | null = null;

  reset(): void {
    this.standoffX = null; this.stepBackDustStartFired = false; this.stepBackDustPlantFired = false;
    this.lastRetreatStepIdx = -1; this.legOverrideActive = false; this.waveLocked = false;
    this.waveLaunchX = 0; this.waveTargetX = 0; this.wavePassEndX = 0; this.waveWakeAccumMs = 0;
    this.waveScratch.active = false; this.skidActive = false; this.skidPhase = 'skip_skid';
    this.skidElapsedMs = 0; this.skidStartX = 0; this.skidLethal = false;
    this.skidBounceDustFired = false; this.skidDustAccumMs = 0; this.skidPlan = null; this.skidStartPose = null;
  }

  getActiveCrescentWave(): GreatswordCrescentWaveVisual | null {
    return this.waveScratch.active ? this.waveScratch : null;
  }

  onHitGate(input: {
    readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
    readonly defenderHomeX: number; readonly lanePreset: LanePreset; readonly defenderRig: SkeletonRig;
    readonly defenderWeapon: WeaponId | null; readonly defenderCue: DefenderCueTracker;
    readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
    readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng;
    readonly heresyTier: HeresyVisualTier;
  }): boolean {
    if (input.clipId !== 'greatsword_heresy_crit') return false;
    if (input.hitIndex === 1) {
      clearFlinchTracker(input.defenderFlinch);
      triggerDefenderFloorSlamPancake(input.defenderCue.pancake, input.defenderRig, input.idleIdx, false);
      return true;
    }
    if (input.hitIndex === 2) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null;
      input.defenderCue.pancake.active = false; input.defenderCue.pancake.phase = 'none';
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      const startX = input.defenderRig.getRootX();
      const arch = input.defenderRig.getArchetypeId();
      const plan = computeGreatswordHeresySkidPlan({ archetype: arch, lanePreset: input.lanePreset, startX, defenderWeapon: input.defenderWeapon });
      this.skidPlan = plan; this.skidActive = true; this.skidPhase = 'skip_skid';
      this.skidElapsedMs = 0; this.skidStartX = startX; this.skidLethal = input.triggerLethalNow;
      this.skidBounceDustFired = false; this.skidDustAccumMs = 42;
      this.skidStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, plan.totalDistancePx);
      input.defenderRig.setCollapseProgress(0); input.defenderRig.setLegOverride(null);
      spawnGroundDustFx(input.pools, input.rng, startX, ARENA_FLOOR_Y, 10, '#c6d4e1');
      if (!ARCHETYPE_SPECS[arch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, startX, ARENA_FLOOR_Y, input.heresyTier, 5);
      return true;
    }
    return false;
  }

  stepLiveAction(input: {
    readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
    readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number;
    readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
    readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng;
    readonly heresyTier: HeresyVisualTier;
    readonly onCameraShake: (ampPx: number, durationMs: number) => void;
    readonly onStartCollapse: (groundedFlat?: boolean) => void;
  }): GreatswordHeresyStepResult {
    const out = this.stepScratch;
    out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false;
    if (input.clipId !== 'greatsword_heresy_crit') { this.waveScratch.active = false; return out; }

    const t = input.elapsedMs;
    const atkArch = input.attackerRig.getArchetypeId();
    const atkFloating = ARCHETYPE_SPECS[atkArch].isFloating;
    if (this.standoffX === null) {
      this.standoffX = computeGreatswordHeresyStandoffX({
        attackerHomeX: input.attackerHomeX, dashX: input.dashX, defenderHomeX: input.defenderHomeX,
        defenderArchetype: input.defenderRig.getArchetypeId(), lanePreset: input.lanePreset,
      });
    }
    const standoffX = this.standoffX;

    if (t >= GREATSWORD_HERESY_STEPBACK_START_MS && t < GREATSWORD_HERESY_STEPBACK_END_MS) {
      const rawU = clamp01((t - GREATSWORD_HERESY_STEPBACK_START_MS) / (GREATSWORD_HERESY_STEPBACK_END_MS - GREATSWORD_HERESY_STEPBACK_START_MS));
      const curX = input.dashX + (standoffX - input.dashX) * smoothstep01(rawU);
      out.overrideHeroX = curX;
      input.attackerRig.setRootX(curX); input.attackerRig.setAirborneLiftPx(0);
      const stride = solveGroundedStrideLegOverride(atkArch, -1, rawU, 12.5, this.strideScratch);
      input.attackerRig.setLegOverride(stride);
      this.legOverrideActive = true;
      if (!atkFloating && !this.stepBackDustStartFired && rawU >= 0.08) {
        this.stepBackDustStartFired = true; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 4, '#9b93a8');
      }
      if (!atkFloating && !this.stepBackDustPlantFired && rawU >= 0.78) {
        this.stepBackDustPlantFired = true; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 5, '#c6d4e1');
      }
    } else if (t >= GREATSWORD_HERESY_STEPBACK_END_MS && t < GREATSWORD_HERESY_RETREAT_START_MS) {
      out.overrideHeroX = standoffX;
      input.attackerRig.setRootX(standoffX); input.attackerRig.setAirborneLiftPx(0);
      if (this.legOverrideActive) { this.legOverrideActive = false; input.attackerRig.setLegOverride(null); }
    } else if (t >= GREATSWORD_HERESY_RETREAT_START_MS) {
      const retreatU = clamp01((t - GREATSWORD_HERESY_RETREAT_START_MS) / (GREATSWORD_HERESY_RETREAT_END_MS - GREATSWORD_HERESY_RETREAT_START_MS));
      const stepPhase = retreatU * 2;
      const stepIdx = Math.min(1, Math.floor(stepPhase));
      const cadenceU = (stepIdx + smoothstep01(clamp01(stepPhase - stepIdx))) * 0.5;
      const curX = standoffX + (input.attackerHomeX - standoffX) * cadenceU;
      out.overrideHeroX = curX;
      input.attackerRig.setRootX(curX); input.attackerRig.setAirborneLiftPx(0);
      if (retreatU < 1) {
        const stride = solveGroundedStrideLegOverride(atkArch, -1, retreatU, Math.max(24, Math.abs(standoffX - input.attackerHomeX)), this.strideScratch);
        input.attackerRig.setLegOverride(stride); this.legOverrideActive = true;
        if (!atkFloating && stride.stepIndex !== this.lastRetreatStepIdx) {
          this.lastRetreatStepIdx = stride.stepIndex; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 5, '#9b93a8');
        }
      } else {
        if (this.legOverrideActive) { this.legOverrideActive = false; input.attackerRig.setLegOverride(null); }
        out.returnedHome = true;
      }
    }
    out.recoveryStartX = standoffX;

    const waveEndMs = GREATSWORD_HERESY_WAVE_LAUNCH_MS + GREATSWORD_HERESY_WAVE_DURATION_MS;
    if (t >= GREATSWORD_HERESY_WAVE_LAUNCH_MS && t < waveEndMs) {
      const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
      if (!this.waveLocked) {
        this.waveLocked = true;
        const s = input.attackerRig.getSockets();
        const axis = computeTwoHandPommelAxis(s.hand_main, s.hand_off, 1);
        const tip = getWeaponTipWorld('greatsword', s.hand_main.x, s.hand_main.y, axis.angleRad, 1, 'horizontal_forehand');
        this.waveLaunchX = Math.max(tip.x, standoffX + 49);
        this.waveTargetX = input.defenderRig.getRootX();
        this.wavePassEndX = this.waveTargetX + (input.lanePreset === 'portrait' ? 30 : 48);
        this.waveWakeAccumMs = 28;
      }
      const p = clamp01((t - GREATSWORD_HERESY_WAVE_LAUNCH_MS) / GREATSWORD_HERESY_WAVE_DURATION_MS);
      const impactFrac = (GREATSWORD_HERESY_HIT3_ABS_MS - GREATSWORD_HERESY_WAVE_LAUNCH_MS) / GREATSWORD_HERESY_WAVE_DURATION_MS;
      const headX = p <= impactFrac
        ? this.waveLaunchX + (this.waveTargetX - this.waveLaunchX) * (p / Math.max(1e-4, impactFrac))
        : this.waveTargetX + (this.wavePassEndX - this.waveTargetX) * (1 - Math.pow(1 - clamp01((p - impactFrac) / (1 - impactFrac)), 2.2));
      const metrics = resolveGreatswordCrescentMetrics(input.defenderRig.getArchetypeId(), ARENA_FLOOR_Y);
      this.waveScratch.active = true; this.waveScratch.headX = headX;
      this.waveScratch.centerY = metrics.centerY; this.waveScratch.halfHeightPx = metrics.halfHeightPx;
      this.waveScratch.facing = 1; this.waveScratch.progress = p;
      this.waveScratch.impactProgress = impactFrac; this.waveScratch.tier = hTier; this.waveScratch.simTimeMs = t;
      if (p < 0.72) {
        this.waveWakeAccumMs += input.simDtMs;
        while (this.waveWakeAccumMs >= 32) {
          this.waveWakeAccumMs -= 32; spawnCrescentGroundWakeDust(input.pools, input.rng, headX, hTier);
        }
      }
    } else {
      this.waveScratch.active = false;
    }

    if (this.skidActive && this.skidPlan) this.stepDefenderSkipSkid(input);
    return out;
  }

  private stepDefenderSkipSkid(input: {
    readonly simDtMs: number; readonly defenderHomeX: number; readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
    readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng;
    readonly heresyTier: HeresyVisualTier;
    readonly onCameraShake: (ampPx: number, durationMs: number) => void;
    readonly onStartCollapse: (groundedFlat?: boolean) => void;
  }): void {
    const plan = this.skidPlan;
    if (!plan) return;
    const arch = input.defenderRig.getArchetypeId();
    const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.skidElapsedMs += input.simDtMs;

    if (this.skidPhase === 'skip_skid') {
      const sample = sampleGreatswordHeresySkipSkid(plan, this.skidElapsedMs, this.skipScratch);
      const curX = this.skidStartX + sample.offsetX;
      input.defenderRig.setRootX(curX); input.defenderRig.setAirborneLiftPx(sample.liftPx); input.defenderRig.setIKOverride(null);
      if (plan.canAirSkip && sample.phase === 'skip') {
        const airPose = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx);
        const blendU = smoothstep01(sample.progress / Math.max(0.01, plan.skipTimeFrac));
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.skidStartPose ?? airPose, airPose, blendU, arch), 0);
        input.defenderRig.setLegOverride({ phase: 'air_tuck', phaseProgress: blendU });
      } else {
        if (plan.canAirSkip && !this.skidBounceDustFired) {
          this.skidBounceDustFired = true;
          spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 9, '#c6d4e1');
          if (!isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, input.heresyTier, 6);
          input.onCameraShake(2, 95);
        }
        input.defenderRig.setLegOverride(null);
        const skidU = plan.canAirSkip ? clamp01((sample.progress - plan.skipTimeFrac) / Math.max(0.01, 1 - plan.skipTimeFrac)) : sample.progress;
        const targetPose = evaluateDefenderReactionPose(arch, this.skidLethal ? 'death_flat' : plan.canAirSkip ? 'flinch3' : 'flinch2', input.idleIdx);
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.skidStartPose ?? targetPose, targetPose, smoothstep01(skidU), arch), 0);
        if (this.skidLethal) input.defenderRig.setCollapseProgress(0.18 + smoothstep01(skidU) * 0.78);
        if (skidU < 0.88) {
          this.skidDustAccumMs += input.simDtMs;
          const interval = arch === 'ColossalPinnacle' ? 54 : 44;
          while (this.skidDustAccumMs >= interval) {
            this.skidDustAccumMs -= interval;
            spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, arch === 'HeavyBrute' || arch === 'ColossalPinnacle' ? 6 : 4, '#9b93a8');
            if (!isFloating && arch !== 'ColossalPinnacle') spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, input.heresyTier, 2);
          }
        }
      }
      if (sample.phase === 'settled') {
        const finalX = this.skidStartX + plan.totalDistancePx;
        input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setLegOverride(null);
        if (this.skidLethal) {
          this.skidActive = false;
          spawnGroundDustFx(input.pools, input.rng, finalX, ARENA_FLOOR_Y, 12, '#c6d4e1');
          input.onStartCollapse(true);
          return;
        }
        this.skidPhase = 'catch_footing'; this.skidElapsedMs = 0;
        this.skidStartPose = input.defenderRig.getSolvedFrame().pose;
      }
      return;
    }

    const catchU = clamp01(this.skidElapsedMs / GREATSWORD_HERESY_CATCH_FOOTING_MS);
    const finalX = this.skidStartX + plan.totalDistancePx;
    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.skidStartPose ?? standPose, standPose, smoothstep01(catchU), arch), 0);
    if (catchU >= 1) {
      this.skidActive = false;
      const offsetX = finalX - input.defenderHomeX;
      if (Math.abs(offsetX) > 0.75) {
        const skid = input.defenderSkid;
        skid.active = true; skid.params = plan.coulombParams; skid.startX = this.skidStartX;
        skid.holdAtEnd = false; skid.returning = true; skid.returnElapsedMs = 0;
        skid.fromOffsetX = offsetX; skid.currentOffsetX = offsetX; skid.traveledPx = 0; skid.lastDustStepIndex = -1;
        skid.returnDurationMs = computeReturnStrideDurationMs(arch, Math.abs(offsetX));
        skid.peakDistancePx = Math.max(skid.peakDistancePx, plan.totalDistancePx);
      }
    }
  }
}

export { RUNWAY_EDGE_MARGIN_PX };
