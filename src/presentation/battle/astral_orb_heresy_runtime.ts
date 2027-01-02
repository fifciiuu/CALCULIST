import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeAvailableRunwayPx, computeLandingKineticEnergy, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import { HEROIC_GRAVITY_PX_S2 } from '../physics/physics_types.ts';
import {
  ASTRAL_ORB_HERESY_ORB_COUNT, ASTRAL_ORB_HERESY_TRAIL_CAP,
  type AstralOrbHeresyEclipseOrbVisual, type AstralOrbHeresyFxVisual,
  type AstralOrbHeresySingularityVisual, type AstralOrbHeresySupernovaVisual,
} from '../render/astral_orb_heresy_fx.ts';
import {
  ASTRAL_ORB_HERESY_DESCENT_START_MS, ASTRAL_ORB_HERESY_DRAG_END_MS, ASTRAL_ORB_HERESY_DRAG_START_MS,
  ASTRAL_ORB_HERESY_HIT1_ABS_MS, ASTRAL_ORB_HERESY_HIT2_ABS_MS, ASTRAL_ORB_HERESY_HIT3_ABS_MS,
  ASTRAL_ORB_HERESY_HIT4_ABS_MS, ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS, ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS,
  ASTRAL_ORB_HERESY_MERGE_END_MS, ASTRAL_ORB_HERESY_ORBIT1_LAUNCH_MS, ASTRAL_ORB_HERESY_ORBIT2_LAUNCH_MS,
  ASTRAL_ORB_HERESY_ORBIT3_LAUNCH_MS, ASTRAL_ORB_HERESY_ORB_RELEASE_MS, ASTRAL_ORB_HERESY_PINPOINT_START_MS,
  ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS, ASTRAL_ORB_HERESY_SINGULARITY_START_MS,
  ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS, ASTRAL_ORB_HERESY_TOUCHDOWN_MS,
} from '../render/clips/astral_orb_heresy_clip.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS, type CollapseOrientation, type JointPose, type SkeletonArchetypeId,
  type SkeletonLegOverride, type SkeletonRig, clampJointPose,
} from '../render/skeletons.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import {
  type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw,
  resolveDefenderStandingPose, smoothstep01,
} from './defender_recovery.ts';
import { getArenaLeftBound, getArenaRightBound } from './dodge_death.ts';
import {
  type GreatswordHeresySkidPlan, type GreatswordHeresySkipSample, sampleGreatswordHeresySkipSkid,
} from './greatsword_heresy_runtime.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const ASTRAL_ORB_HERESY_LEVITATE_PX = 9.0;
export const ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 20, ClockworkConstruct: 20, FloatingCaster: 20, HeavyBrute: 10, ColossalPinnacle: 5 };
export const ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 10, ClockworkConstruct: 10, FloatingCaster: 10, HeavyBrute: 5, ColossalPinnacle: 3 };
export const ASTRAL_ORB_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 65, ClockworkConstruct: 65, FloatingCaster: 65, HeavyBrute: 36, ColossalPinnacle: 18 };
export const ASTRAL_ORB_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 30, ClockworkConstruct: 30, FloatingCaster: 30, HeavyBrute: 17, ColossalPinnacle: 8 };
export const ASTRAL_ORB_HERESY_SKIP_PEAK_DESKTOP_PX = 10.0;
export const ASTRAL_ORB_HERESY_SKIP_PEAK_PORTRAIT_PX = 7.0;
export const ASTRAL_ORB_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;
export const ASTRAL_ORB_HERESY_CATCH_FOOTING_MS = 380;

export interface AstralOrbHeresySingularityPlan {
  readonly safeCeilingY: number; readonly singX: number; readonly singY: number;
  readonly maxRadiusPx: number; readonly dragDistPx: number; readonly dragTargetX: number;
}
export interface AstralOrbHeresyEnvLightSample { readonly envLightSnuff: number; readonly envLightReignite: number; }
export type AstralOrbHeresyDefenderSkidPlan = GreatswordHeresySkidPlan;
export const sampleAstralOrbHeresySkipSkid = sampleGreatswordHeresySkipSkid;
export interface AstralOrbHeresyStepResult { overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean; }
export interface AstralOrbHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface AstralOrbHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface OrbSlot { readonly visual: Mutable<AstralOrbHeresyEclipseOrbVisual>; lastTrailMs: number; }

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function sampleAstralOrbHeresyEnvLight(elapsedMs: number): AstralOrbHeresyEnvLightSample {
  if (!Number.isFinite(elapsedMs) || elapsedMs < ASTRAL_ORB_HERESY_SINGULARITY_START_MS) return { envLightSnuff: 0, envLightReignite: 0 };
  if (elapsedMs < ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
    const u = clamp01((elapsedMs - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / (ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS));
    return { envLightSnuff: smoothstep01(u), envLightReignite: 0 };
  }
  const postMs = elapsedMs - ASTRAL_ORB_HERESY_HIT4_ABS_MS;
  if (postMs < ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS) {
    const u = clamp01(postMs / ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS);
    return { envLightSnuff: 0, envLightReignite: (1 - u) * (1 - u) };
  }
  return { envLightSnuff: 0, envLightReignite: 0 };
}

export function computeAstralOrbHeresySingularityPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly defHurtboxCenterY: number;
}): AstralOrbHeresySingularityPlan {
  const arch = input.archetype; const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx; const isPort = input.lanePreset === 'portrait';
  const safeCeilingY = getSafeCeilingY(input.lanePreset);
  const maxRadiusPx = arch === 'ColossalPinnacle' ? (isPort ? 18 : 22) : arch === 'HeavyBrute' ? (isPort ? 17 : 21) : (isPort ? 16 : 20);
  const rawDrag = isPort ? ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX[arch] : ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX[arch];
  const rawSingX = isPort
    ? Math.max(input.attackerHomeX + 54, input.defenderHomeX - (arch === 'ColossalPinnacle' ? 62 : 58))
    : Math.max(input.attackerHomeX + 120, input.defenderHomeX - (arch === 'ColossalPinnacle' ? 76 : 72));
  const singX = Math.max(getArenaLeftBound(input.lanePreset) + maxRadiusPx + 22, rawSingX);
  const dragTargetX = Math.max(singX + maxRadiusPx + defHalfW + (isPort ? 10 : 14), input.defenderHomeX - rawDrag);
  const minSingY = safeCeilingY + maxRadiusPx + (isPort ? 10 : 12);
  const maxSingY = ARENA_FLOOR_Y - maxRadiusPx - (isPort ? 12 : 14);
  const desiredY = input.defHurtboxCenterY - (arch === 'ColossalPinnacle' ? 14 : 16);
  const singY = desiredY < minSingY ? minSingY : desiredY > maxSingY ? maxSingY : desiredY;
  return { safeCeilingY, singX, singY, maxRadiusPx, dragDistPx: Math.max(0, input.defenderHomeX - dragTargetX), dragTargetX };
}

export function computeAstralOrbHeresyDefenderSkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): AstralOrbHeresyDefenderSkidPlan {
  const arch = input.archetype; const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? ASTRAL_ORB_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : ASTRAL_ORB_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? ASTRAL_ORB_HERESY_SKIP_PEAK_PORTRAIT_PX : ASTRAL_ORB_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip ? (input.lanePreset === 'portrait' ? 440 : 540) : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 390 : 490) : (input.lanePreset === 'portrait' ? 350 : 430);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({
    archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg),
    tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW,
  });
  return {
    archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx,
    skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? ASTRAL_ORB_HERESY_BOUNCE_TRAVEL_FRAC : 0, durationMs, coulombParams,
  };
}

function spawnEclipseImpactSparks(pools: RenderPools, rng: SeededRng, x: number, y: number, tier: HeresyVisualTier, count: number): void {
  const rimHex = resolveHeresyRimHex(tier);
  for (let i = 0; i < count; i += 1) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + (rng.next() - 0.5) * 0.4; const spd = 28 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 165 + rng.nextInt(0, 95), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'shard', x, y: Math.min(ARENA_FLOOR_Y - 2, y),
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 145, dragPerSec: 2.0,
      sizePx: i % 3 === 0 ? 2 : 1, colorHex: i === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d',
      lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 5 : 0, lightIntensity: i % 2 === 0 ? 0.36 : 0, glowBands: 2,
    });
  }
}

export class AstralOrbHeresyRuntime {
  private readonly stepScratch: AstralOrbHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly skipScratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly heroLegScratch: Mutable<SkeletonLegOverride> = { frontBootLiftPx: 0, rearBootLiftPx: 0, frontBootOffsetDeltaX: 0, rearBootOffsetDeltaX: 0 };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0 };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = {
    active: false, kind: 'resist_dig_in', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0,
    emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false, contactX: 0, contactY: 0, tremorPx: 0,
  };
  private readonly orbSlots: readonly OrbSlot[];
  private readonly orbsVisualScratch: AstralOrbHeresyEclipseOrbVisual[] = [];
  private readonly singularityScratch: Mutable<AstralOrbHeresySingularityVisual> = {
    active: false, x: 0, y: 0, radiusPx: 20, spinRad: 0, inhaleProgress: 0, pinpointProgress: 0, glintProgress: 0, safeCeilingY: 30,
  };
  private readonly supernovaScratch: Mutable<AstralOrbHeresySupernovaVisual> = { active: false, x: 0, y: 0, progress: 1, radiusScale: 1, safeCeilingY: 30 };
  private readonly fxScratch: Mutable<AstralOrbHeresyFxVisual>;

  private singPlan: AstralOrbHeresySingularityPlan | null = null; private defPlan: AstralOrbHeresyDefenderSkidPlan | null = null;
  private envLightSnuff = 0; private envLightReignite = 0; private supernovaElapsedMs = -1; private supernovaFired = false;
  private hit3FlinchElapsedMs = -1; private resistDustAccumMs = 0; private heroTouchdownDustFired = false; private heroLegActive = false;
  private defSkidActive = false; private defSkidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid'; private defSkidElapsedMs = 0;
  private defSkidStartX = 0; private defSkidLethal = false; private defBounceDustFired = false; private defDustAccumMs = 0;
  private defStartPose: JointPose | null = null;

  constructor() {
    const slots: OrbSlot[] = [];
    for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) {
      slots.push({
        lastTrailMs: -999,
        visual: {
          active: false, index: i as 0 | 1 | 2, x: 0, y: 0, radiusPx: 4.5, spinRad: 0, alpha: 1,
          trailX: new Float32Array(ASTRAL_ORB_HERESY_TRAIL_CAP), trailY: new Float32Array(ASTRAL_ORB_HERESY_TRAIL_CAP), trailCount: 0,
        },
      });
    }
    this.orbSlots = slots;
    this.fxScratch = {
      active: false, heroWakeX: 0, heroWakeIntensity: 0, orbs: this.orbsVisualScratch,
      singularity: this.singularityScratch, supernova: this.supernovaScratch, tier: 'heresy', simTimeMs: 0, seed: 0xe710,
    };
  }

  reset(): void {
    this.singPlan = null; this.defPlan = null; this.envLightSnuff = 0; this.envLightReignite = 0;
    this.supernovaElapsedMs = -1; this.supernovaFired = false; this.hit3FlinchElapsedMs = -1;
    this.resistDustAccumMs = 0; this.heroTouchdownDustFired = false; this.heroLegActive = false;
    this.defSkidActive = false; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
    this.defSkidStartX = 0; this.defSkidLethal = false; this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) { const s = this.orbSlots[i]!; s.visual.active = false; s.visual.trailCount = 0; s.lastTrailMs = -999; }
    this.orbsVisualScratch.length = 0; this.cueVisualScratch.active = false; this.singularityScratch.active = false;
    this.supernovaScratch.active = false; this.fxScratch.active = false; this.fxScratch.heroWakeIntensity = 0;
  }

  getEnvLightSnuff(): number { return this.envLightSnuff; }
  getEnvLightReignite(): number { return this.envLightReignite; }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }
  getActiveAstralOrbHeresyFx(): AstralOrbHeresyFxVisual | null { return this.fxScratch.active ? this.fxScratch : null; }

  private ensureSingularityPlan(attackerHomeX: number, defenderHomeX: number, defenderRig: SkeletonRig, lanePreset: LanePreset): AstralOrbHeresySingularityPlan {
    if (!this.singPlan) {
      this.singPlan = computeAstralOrbHeresySingularityPlan({
        archetype: defenderRig.getArchetypeId(), lanePreset, attackerHomeX, defenderHomeX,
        defHurtboxCenterY: defenderRig.getSockets().hurtbox.centerY,
      });
    }
    return this.singPlan;
  }

  private pushOrbTrail(slot: OrbSlot, x: number, y: number, tMs: number): void {
    const v = slot.visual;
    if (v.trailCount === 0 || tMs - slot.lastTrailMs >= 16) {
      slot.lastTrailMs = tMs;
      if (v.trailCount < ASTRAL_ORB_HERESY_TRAIL_CAP) { v.trailX[v.trailCount] = x; v.trailY[v.trailCount] = y; v.trailCount += 1; }
      else {
        for (let k = 0; k < ASTRAL_ORB_HERESY_TRAIL_CAP - 1; k += 1) { v.trailX[k] = v.trailX[k + 1]!; v.trailY[k] = v.trailY[k + 1]!; }
        v.trailX[ASTRAL_ORB_HERESY_TRAIL_CAP - 1] = x; v.trailY[ASTRAL_ORB_HERESY_TRAIL_CAP - 1] = y;
      }
    } else if (v.trailCount > 0) { v.trailX[v.trailCount - 1] = x; v.trailY[v.trailCount - 1] = y; }
  }

  onHitGate(input: AstralOrbHeresyHitGateInput): boolean {
    if (input.clipId !== 'astral_orb_heresy_crit') return false;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    const defHb = input.defenderRig.getSockets().hurtbox; const defArch = input.defenderRig.getArchetypeId();
    const plan = this.ensureSingularityPlan(input.attackerHomeX, input.defenderHomeX, input.defenderRig, input.lanePreset);

    if (input.hitIndex === 0 || input.hitIndex === 1) {
      spawnEclipseImpactSparks(input.pools, input.rng, defHb.centerX, defHb.centerY + (input.hitIndex === 0 ? 5 : -5), hTier, 8);
      return false;
    }
    if (input.hitIndex === 2) {
      clearFlinchTracker(input.defenderFlinch); this.hit3FlinchElapsedMs = 0;
      spawnEclipseImpactSparks(input.pools, input.rng, defHb.centerX, defHb.centerY, hTier, 11);
      return true;
    }
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null; this.cueVisualScratch.active = false;
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      this.supernovaFired = true; this.supernovaElapsedMs = 0; this.singularityScratch.active = false;
      this.envLightSnuff = 0; this.envLightReignite = 1;

      const sup = this.supernovaScratch;
      sup.active = true; sup.x = plan.singX; sup.y = plan.singY; sup.progress = 0; sup.safeCeilingY = plan.safeCeilingY;
      sup.radiusScale = defArch === 'ColossalPinnacle' ? 1.18 : defArch === 'HeavyBrute' ? 1.08 : input.lanePreset === 'portrait' ? 0.84 : 1.0;
      this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = ASTRAL_ORB_HERESY_HIT4_ABS_MS; this.fxScratch.active = true;

      const defStartX = input.defenderRig.getRootX();
      this.defPlan = computeAstralOrbHeresyDefenderSkidPlan({ archetype: defArch, lanePreset: input.lanePreset, startX: defStartX, defenderWeapon: input.defenderWeapon });
      this.defSkidActive = true; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
      this.defSkidStartX = defStartX; this.defSkidLethal = input.triggerLethalNow;
      this.defBounceDustFired = false; this.defDustAccumMs = 42; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, this.defPlan.totalDistancePx);
      input.defenderRig.setCollapseProgress(0);
      spawnEclipseImpactSparks(input.pools, input.rng, defHb.centerX, defHb.centerY, hTier, 16);
      spawnGroundDustFx(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 12, '#c6d4e1');
      if (!ARCHETYPE_SPECS[defArch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, hTier, 7);
      return true;
    }
    return false;
  }

  stepLiveAction(input: AstralOrbHeresyStepInput): AstralOrbHeresyStepResult {
    const out = this.stepScratch; out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false;
    this.cueVisualScratch.active = false;
    if (input.clipId !== 'astral_orb_heresy_crit') { this.envLightSnuff = 0; this.envLightReignite = 0; this.fxScratch.active = false; return out; }

    const t = input.elapsedMs; const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = t;
    const plan = this.ensureSingularityPlan(input.attackerHomeX, input.defenderHomeX, input.defenderRig, input.lanePreset);
    const lightSample = sampleAstralOrbHeresyEnvLight(t);
    this.envLightSnuff = lightSample.envLightSnuff; this.envLightReignite = lightSample.envLightReignite;

    this.stepHeroLevitation(t, input, out);
    this.stepEclipseOrbsAndSingularity(t, input, plan);
    this.stepDefenderDragAndBlast(t, input, plan, hTier);
    this.stepSupernovaFx(input.simDtMs);

    this.orbsVisualScratch.length = 0;
    for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) { const v = this.orbSlots[i]!.visual; if (v.active) this.orbsVisualScratch.push(v); }
    this.fxScratch.active = this.fxScratch.heroWakeIntensity > 0.04 || this.orbsVisualScratch.length > 0 || this.singularityScratch.active || this.supernovaScratch.active;
    return out;
  }

  private stepHeroLevitation(t: number, input: AstralOrbHeresyStepInput, out: AstralOrbHeresyStepResult): void {
    const rig = input.attackerRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch]; const homeX = input.attackerHomeX;
    rig.setFacing(1); rig.setRootX(homeX); out.overrideHeroX = homeX; out.recoveryStartX = homeX; out.returnedHome = true;

    let liftPx = 0;
    if (t < ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS) liftPx = ASTRAL_ORB_HERESY_LEVITATE_PX * smoothstep01(t / ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS);
    else if (t < ASTRAL_ORB_HERESY_DESCENT_START_MS) liftPx = ASTRAL_ORB_HERESY_LEVITATE_PX + Math.sin((t - ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS) * 0.0052) * 0.65;
    else if (t < ASTRAL_ORB_HERESY_TOUCHDOWN_MS) liftPx = ASTRAL_ORB_HERESY_LEVITATE_PX * (1 - smoothstep01(clamp01((t - ASTRAL_ORB_HERESY_DESCENT_START_MS) / (ASTRAL_ORB_HERESY_TOUCHDOWN_MS - ASTRAL_ORB_HERESY_DESCENT_START_MS))));
    rig.setAirborneLiftPx(liftPx);
    this.fxScratch.heroWakeX = homeX; this.fxScratch.heroWakeIntensity = clamp01(liftPx / ASTRAL_ORB_HERESY_LEVITATE_PX);

    if (liftPx > 0.35 && !spec.isFloating) {
      const hoverF = clamp01(liftPx / ASTRAL_ORB_HERESY_LEVITATE_PX); const l = this.heroLegScratch;
      l.phase = undefined; l.phaseProgress = undefined; l.landingEk = undefined;
      l.frontBootLiftPx = 2.6 * hoverF; l.rearBootLiftPx = 0.8 * hoverF; l.frontBootOffsetDeltaX = -1.6 * hoverF; l.rearBootOffsetDeltaX = 1.4 * hoverF;
      rig.setLegOverride(l); this.heroLegActive = true;
    } else if (t >= ASTRAL_ORB_HERESY_TOUCHDOWN_MS && t < ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS) {
      if (!this.heroTouchdownDustFired) { this.heroTouchdownDustFired = true; spawnGroundDustFx(input.pools, input.rng, homeX, ARENA_FLOOR_Y, 6, '#9b93a8'); }
      if (!spec.isFloating) {
        const l = this.heroLegScratch;
        l.phase = 'landing_compress'; l.phaseProgress = clamp01((t - ASTRAL_ORB_HERESY_TOUCHDOWN_MS) / (ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS - ASTRAL_ORB_HERESY_TOUCHDOWN_MS));
        l.landingEk = computeLandingKineticEnergy(computeTotalMassKg(arch, 'medium', 'astral_orb'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * ASTRAL_ORB_HERESY_LEVITATE_PX));
        l.frontBootLiftPx = undefined; l.rearBootLiftPx = undefined; l.frontBootOffsetDeltaX = undefined; l.rearBootOffsetDeltaX = undefined;
        rig.setLegOverride(l); this.heroLegActive = true;
      }
    } else if (this.heroLegActive) { this.heroLegActive = false; rig.setLegOverride(null); }
  }

  private stepEclipseOrbsAndSingularity(t: number, input: AstralOrbHeresyStepInput, plan: AstralOrbHeresySingularityPlan): void {
    const atkHead = input.attackerRig.getSockets().head; const defHb = input.defenderRig.getSockets().hurtbox;
    const safeCeil = plan.safeCeilingY; const stageX = input.attackerHomeX + 16; const stageY = Math.max(safeCeil + 12, atkHead.y - 12);
    const orbitMidX = (stageX + defHb.centerX) * 0.52; const orbitRx = Math.max(32, (defHb.centerX - stageX) * 0.54);

    if (t < ASTRAL_ORB_HERESY_ORB_RELEASE_MS || t >= ASTRAL_ORB_HERESY_MERGE_END_MS) {
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) this.orbSlots[i]!.visual.active = false;
    } else if (t < ASTRAL_ORB_HERESY_SINGULARITY_START_MS) {
      const splitU = clamp01((t - ASTRAL_ORB_HERESY_ORB_RELEASE_MS) / 240);
      const launches: readonly [number, number, number] = [ASTRAL_ORB_HERESY_ORBIT1_LAUNCH_MS, ASTRAL_ORB_HERESY_ORBIT2_LAUNCH_MS, ASTRAL_ORB_HERESY_ORBIT3_LAUNCH_MS];
      const hits: readonly [number, number, number] = [ASTRAL_ORB_HERESY_HIT1_ABS_MS, ASTRAL_ORB_HERESY_HIT2_ABS_MS, ASTRAL_ORB_HERESY_HIT3_ABS_MS];
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) {
        const slot = this.orbSlots[i]!; const v = slot.visual;
        v.active = true; v.radiusPx = 4.5 + i * 0.35; v.spinRad = t * 0.012 * (i === 1 ? -1 : 1); v.alpha = 1;
        const launchT = launches[i]!; const hitT = hits[i]!;
        let ox: number; let oy: number;
        if (t < launchT) {
          const rot = t * 0.0056 + (i * Math.PI * 2) / 3;
          const sr = (14 + i * 3.5) * splitU; const tilt = i === 0 ? 0.32 : i === 1 ? -0.32 : 0;
          const lx = Math.cos(rot) * sr * 1.25; const ly = Math.sin(rot) * sr * 0.68;
          ox = stageX + 8 + lx * Math.cos(tilt) - ly * Math.sin(tilt);
          oy = stageY + lx * Math.sin(tilt) + ly * Math.cos(tilt);
        } else {
          // Exact phase=0 at t=hitT so each interlocking ellipse passes dead-center through defender hurtbox on hit.t
          const u = (t - launchT) / Math.max(1, hitT - launchT); const theta = (u - 1) * Math.PI;
          const cosT = Math.cos(theta); const sinT = Math.sin(theta);
          const cy = i === 0 ? Math.min(ARENA_FLOOR_Y - 26, defHb.centerY - 2) : i === 1 ? Math.max(safeCeil + 20, defHb.centerY - 14) : defHb.centerY;
          const maxBotRy = Math.max(12, (ARENA_FLOOR_Y - 9) - cy);
          const ry = i === 0 ? Math.min(20, maxBotRy) : i === 1 ? -30 : 13;
          const localRx = i === 2 ? orbitRx * (1 - clamp01(u - 1) * 0.25) : orbitRx;
          ox = orbitMidX + (defHb.centerX - orbitMidX) * cosT + (i === 2 ? Math.sin(theta * 2) * 8 : 0);
          oy = cy - sinT * ry + (i === 0 ? 3 : i === 1 ? -4 : 0) * Math.max(0, cosT);
          if (u > 1) {
            const retU = clamp01((u - 1) / 1.4);
            ox = defHb.centerX - (defHb.centerX - (orbitMidX - localRx * 0.4)) * Math.sin(retU * Math.PI * 0.65);
            oy = cy + Math.sin(retU * Math.PI) * (i === 0 ? -24 : i === 1 ? 22 : -14);
          }
        }
        v.x = ox; v.y = Math.max(safeCeil + 7, Math.min(ARENA_FLOOR_Y - 7, oy));
        this.pushOrbTrail(slot, v.x, v.y, t);
      }
    } else {
      const mU = clamp01((t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / (ASTRAL_ORB_HERESY_MERGE_END_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS));
      const easeM = smoothstep01(mU); const rSpiral = (1 - easeM) * 34;
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) {
        const slot = this.orbSlots[i]!; const v = slot.visual;
        const a = mU * Math.PI * 2.8 + (i * Math.PI * 2) / 3;
        v.active = true; v.radiusPx = 4.5 * (1 - easeM * 0.45); v.alpha = 1 - easeM * 0.35;
        v.x = plan.singX + Math.cos(a) * rSpiral; v.y = Math.max(safeCeil + 7, Math.min(ARENA_FLOOR_Y - 7, plan.singY + Math.sin(a) * rSpiral * 0.65));
        this.pushOrbTrail(slot, v.x, v.y, t);
      }
    }

    const sing = this.singularityScratch;
    if (!this.supernovaFired && t >= ASTRAL_ORB_HERESY_SINGULARITY_START_MS && t < ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
      const mergeU = clamp01((t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / (ASTRAL_ORB_HERESY_MERGE_END_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS));
      const inhaleU = clamp01((t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / (ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS));
      const pinU = t >= ASTRAL_ORB_HERESY_PINPOINT_START_MS ? clamp01((t - ASTRAL_ORB_HERESY_PINPOINT_START_MS) / (ASTRAL_ORB_HERESY_HIT4_ABS_MS - ASTRAL_ORB_HERESY_PINPOINT_START_MS)) : 0;
      sing.active = true; sing.x = plan.singX; sing.y = plan.singY;
      sing.radiusPx = 6 + (plan.maxRadiusPx - 6) * smoothstep01(mergeU);
      sing.spinRad = (t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) * (0.011 + inhaleU * 0.008);
      sing.inhaleProgress = inhaleU; sing.pinpointProgress = pinU;
      sing.glintProgress = pinU >= 0.2 ? clamp01((pinU - 0.2) / 0.8) : 0; sing.safeCeilingY = safeCeil;
    } else { sing.active = false; }
  }

  private stepDefenderDragAndBlast(t: number, input: AstralOrbHeresyStepInput, plan: AstralOrbHeresySingularityPlan, hTier: HeresyVisualTier): void {
    const rig = input.defenderRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    if (this.defSkidActive && this.defPlan) { this.stepDefenderBlastSkid(input, hTier); return; }

    if (this.hit3FlinchElapsedMs >= 0 && t < ASTRAL_ORB_HERESY_MERGE_END_MS) {
      this.hit3FlinchElapsedMs += input.simDtMs; const fu = clamp01(this.hit3FlinchElapsedMs / 155);
      rig.setRootX(input.defenderHomeX + Math.sin(fu * Math.PI) * 2.4); rig.setIKOverride(null); rig.setLegOverride(null);
      rig.setCustomPose(lerpJointPoseRaw(evaluateDefenderReactionPose(arch, 'flinch1', input.idleIdx), resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx), smoothstep01(fu), arch), 0);
      return;
    }

    if (!this.supernovaFired && t >= ASTRAL_ORB_HERESY_MERGE_END_MS && t < ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
      const isHeavy = arch === 'HeavyBrute' || arch === 'ColossalPinnacle' || arch === 'ClockworkConstruct';
      const adapter = arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
      const base = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);

      let curX = input.defenderHomeX; let tremor = 0;
      if (t < ASTRAL_ORB_HERESY_DRAG_START_MS) {
        // 56ms static-friction snag (45-60ms law) holding footing under violent tremor
        tremor = Math.sin((t - ASTRAL_ORB_HERESY_MERGE_END_MS) * 0.34) * (isHeavy ? 1.0 : 1.55);
        curX = input.defenderHomeX + tremor;
      } else if (t < ASTRAL_ORB_HERESY_DRAG_END_MS) {
        const du = clamp01((t - ASTRAL_ORB_HERESY_DRAG_START_MS) / (ASTRAL_ORB_HERESY_DRAG_END_MS - ASTRAL_ORB_HERESY_DRAG_START_MS));
        tremor = Math.sin(t * 0.09) * (isHeavy ? 0.55 : 0.9) * (1 - du * 0.6);
        curX = input.defenderHomeX - plan.dragDistPx * smoothstep01(Math.pow(du, 0.92)) + tremor;
      } else { curX = plan.dragTargetX; }
      rig.setRootX(curX); rig.setAirborneLiftPx(0); rig.setIKOverride(null); rig.setLegOverride(null);

      const braceU = clamp01((t - ASTRAL_ORB_HERESY_MERGE_END_MS) / (ASTRAL_ORB_HERESY_HIT4_ABS_MS - ASTRAL_ORB_HERESY_MERGE_END_MS));
      const lean = arch === 'ColossalPinnacle' ? -0.15 : isHeavy ? -0.22 : -0.32;
      rig.setCustomPose(clampJointPose({
        ...base, pelvisDropPx: spec.isFloating ? 0 : base.pelvisDropPx + (isHeavy ? 2.6 : 4.0),
        torsoLeanRad: lean * (0.72 + 0.28 * braceU), headNodRad: -0.18,
        frontShoulderRad: isHeavy ? 0.48 : 0.78, frontElbowFlexRad: isHeavy ? 1.08 : 1.18,
        backShoulderRad: isHeavy ? 0.32 : 0.46, backElbowFlexRad: isHeavy ? 0.88 : 0.98,
        frontFootOffsetX: base.frontFootOffsetX - (isHeavy ? 2.4 : 4.2), backFootOffsetX: base.backFootOffsetX + (isHeavy ? 1.8 : 3.0), clothSwayBias: -2.4,
      }, spec), 0);

      if (t < ASTRAL_ORB_HERESY_DRAG_END_MS && !spec.isFloating) {
        this.resistDustAccumMs += input.simDtMs; const interval = t < ASTRAL_ORB_HERESY_DRAG_START_MS ? 28 : 48;
        while (this.resistDustAccumMs >= interval) {
          this.resistDustAccumMs -= interval;
          spawnBootPlowFrictionSparks(input.pools, input.rng, curX - 3, ARENA_FLOOR_Y, hTier, 3);
          spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 4, '#9b93a8');
        }
      }
      const hb = rig.getSockets().hurtbox; const cv = this.cueVisualScratch;
      cv.active = true; cv.kind = 'resist_dig_in'; cv.archetypeAdapter = adapter; cv.guardBroken = false; cv.normalizedT = braceU;
      cv.emitsRawSparks = false; cv.emitsCrackingWardPane = false; cv.emitsSilverDome = false; cv.emitsSilverGhosts = false;
      cv.contactX = hb.centerX; cv.contactY = hb.centerY; cv.tremorPx = Math.abs(tremor);
    }
  }

  private stepSupernovaFx(simDtMs: number): void {
    if (this.supernovaElapsedMs < 0) return;
    this.supernovaElapsedMs += simDtMs;
    const sp = this.supernovaElapsedMs / ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS;
    if (sp >= 1) { this.supernovaElapsedMs = -1; this.supernovaScratch.active = false; this.supernovaScratch.progress = 1; }
    else { this.supernovaScratch.active = true; this.supernovaScratch.progress = clamp01(sp); }
  }

  private stepDefenderBlastSkid(input: AstralOrbHeresyStepInput, hTier: HeresyVisualTier): void {
    const plan = this.defPlan; if (!plan) return;
    const arch = input.defenderRig.getArchetypeId(); const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.defSkidElapsedMs += input.simDtMs;

    if (this.defSkidPhase === 'skip_skid') {
      const sample = sampleAstralOrbHeresySkipSkid(plan, this.defSkidElapsedMs, this.skipScratch);
      const curX = this.defSkidStartX + sample.offsetX;
      input.defenderRig.setRootX(curX); input.defenderRig.setIKOverride(null);
      if (plan.canAirSkip && sample.phase === 'skip') {
        const dropU = clamp01(sample.progress / Math.max(0.01, plan.skipTimeFrac));
        input.defenderRig.setAirborneLiftPx(sample.liftPx);
        const airPose = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx);
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? airPose, airPose, smoothstep01(dropU), arch), 0);
        this.defLegScratch.phase = 'air_tuck'; this.defLegScratch.phaseProgress = dropU; input.defenderRig.setLegOverride(this.defLegScratch);
      } else {
        input.defenderRig.setAirborneLiftPx(0);
        if (plan.canAirSkip && !this.defBounceDustFired) {
          this.defBounceDustFired = true; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 10, '#c6d4e1');
          if (!isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, hTier, 6);
          input.onCameraShake(2, 95);
        }
        input.defenderRig.setLegOverride(null);
        const skidU = plan.canAirSkip ? clamp01((sample.progress - plan.skipTimeFrac) / Math.max(0.01, 1 - plan.skipTimeFrac)) : sample.progress;
        const targetPose = evaluateDefenderReactionPose(arch, this.defSkidLethal ? 'death_flat' : plan.canAirSkip ? 'flinch3' : 'flinch2', input.idleIdx);
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? targetPose, targetPose, smoothstep01(skidU), arch), 0);
        if (this.defSkidLethal) { input.defenderRig.setCollapseOrientation('supine'); input.defenderRig.setCollapseProgress(0.2 + smoothstep01(skidU) * 0.78); }
        if (skidU < 0.88) {
          this.defDustAccumMs += input.simDtMs; const interval = arch === 'ColossalPinnacle' ? 54 : 44;
          while (this.defDustAccumMs >= interval) {
            this.defDustAccumMs -= interval;
            spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, arch === 'HeavyBrute' || arch === 'ColossalPinnacle' ? 6 : 4, '#5e566e');
            if (!isFloating && arch !== 'ColossalPinnacle') spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, hTier, 2);
          }
        }
      }
      if (sample.phase === 'settled') {
        const finalX = this.defSkidStartX + plan.totalDistancePx;
        input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setLegOverride(null);
        if (this.defSkidLethal) { this.defSkidActive = false; spawnGroundDustFx(input.pools, input.rng, finalX, ARENA_FLOOR_Y, 12, '#c6d4e1'); input.onStartCollapse(true, 'supine'); return; }
        this.defSkidPhase = 'catch_footing'; this.defSkidElapsedMs = 0; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      }
      return;
    }

    const catchU = clamp01(this.defSkidElapsedMs / ASTRAL_ORB_HERESY_CATCH_FOOTING_MS);
    const finalX = this.defSkidStartX + plan.totalDistancePx;
    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? standPose, standPose, catchU < 0.4 ? 0 : smoothstep01((catchU - 0.4) / 0.6), arch), 0);
    if (catchU >= 1) {
      this.defSkidActive = false; const offsetX = finalX - input.defenderHomeX;
      if (Math.abs(offsetX) > 0.75) {
        const s = input.defenderSkid;
        s.active = true; s.params = plan.coulombParams; s.startX = this.defSkidStartX; s.holdAtEnd = false;
        s.returning = true; s.returnElapsedMs = 0; s.fromOffsetX = offsetX; s.currentOffsetX = offsetX;
        s.traveledPx = 0; s.lastDustStepIndex = -1;
        s.returnDurationMs = computeReturnStrideDurationMs(arch, Math.abs(offsetX));
        s.peakDistancePx = Math.max(s.peakDistancePx, plan.totalDistancePx);
      }
    }
  }
}
