import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type GroundedStrideLegSample, solveGroundedStrideLegOverride } from '../physics/footwork_solver.ts';
import { computeAvailableRunwayPx, computeLandingKineticEnergy, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import { HEROIC_GRAVITY_PX_S2 } from '../physics/physics_types.ts';
import { type BallisticProjectileParams, type BallisticProjectileSample, sampleBallisticProjectile, solveBallisticProjectileParams } from '../physics/ranged_contact_solver.ts';
import { type SteppedMotionBlurSample, createSteppedMotionBlurSample, sampleSteppedMotionBlur } from '../physics/secondary_springs.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { DAGGERS_IDLE_OFF_ANGLE_RAD } from '../render/clips/daggers_clips.ts';
import {
  DAGGERS_HERESY_BLINK1_END_MS, DAGGERS_HERESY_BLINK1_START_MS, DAGGERS_HERESY_BLINK2_END_MS, DAGGERS_HERESY_BLINK2_START_MS,
  DAGGERS_HERESY_BOUNCE_TRAVEL_FRAC, DAGGERS_HERESY_CATCH_FOOTING_MS, DAGGERS_HERESY_DASH_DESKTOP_PX, DAGGERS_HERESY_DASH_END_MS,
  DAGGERS_HERESY_DASH_PORTRAIT_PX, DAGGERS_HERESY_DASH_START_MS, DAGGERS_HERESY_DETONATION_DURATION_MS,
  DAGGERS_HERESY_GLINT_END_MS, DAGGERS_HERESY_GLINT_START_MS, DAGGERS_HERESY_GUARD_START_MS, DAGGERS_HERESY_HIT1_ABS_MS,
  DAGGERS_HERESY_HIT2_ABS_MS, DAGGERS_HERESY_HIT3_ABS_MS, DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_HIT4_ABS_MS, DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_HIT4_SLASH_DURATION_MS, DAGGERS_HERESY_HIT5_ABS_MS, DAGGERS_HERESY_KNIFE1_LAUNCH_MS, DAGGERS_HERESY_KNIFE2_LAUNCH_MS,
  DAGGERS_HERESY_KNIFE3_LAUNCH_MS, DAGGERS_HERESY_LAND_COMPRESS_END_MS, DAGGERS_HERESY_PANIC_END_MS, DAGGERS_HERESY_PANIC_START_MS,
  DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX, DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX, DAGGERS_HERESY_SKIP_PEAK_DESKTOP_PX,
  DAGGERS_HERESY_SKIP_PEAK_PORTRAIT_PX, DAGGERS_HERESY_SNAP_START_MS, DAGGERS_HERESY_VAULT_END_MS,
  DAGGERS_HERESY_VAULT_PEAK_DESKTOP_PX, DAGGERS_HERESY_VAULT_PEAK_PORTRAIT_PX, DAGGERS_HERESY_VAULT_START_MS,
} from '../render/clips/daggers_heresy_clip.ts';
import { DAGGERS_SUMMON_CONDENSE_MS, type DaggersAcrobaticBlurVisual, type DaggersWeaponVisual, type DaggersWhipArcVisual } from '../render/daggers_fx.ts';
import { DAGGERS_HERESY_PINNED_COUNT, type DaggersHeresyFlightKnifeVisual, type DaggersHeresyFxVisual, type DaggersHeresyPinnedKnifeVisual } from '../render/daggers_heresy_fx.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS, type EclipseWarpSample, type EclipseWarpVisualState, createEclipseWarpSample, sampleEclipseWarpStrips } from '../render/heresy_warp.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type FacingDirection, type JointPose, type SkeletonArchetypeId, type SkeletonLegOverride, type SkeletonRig, clampJointPose } from '../render/skeletons.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnAirPullParticle, spawnFloorBurialTwinVDebris, spawnGroundDustFx } from './combat_fx_emitters.ts';
import { DAGGERS_WHIP_ARC_DURATION_MS } from './daggers_runner.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import { type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw, resolveDefenderStandingPose, smoothstep01 } from './defender_recovery.ts';
import { getArenaRightBound } from './dodge_death.ts';
import { type GreatswordHeresySkidPlan, type GreatswordHeresySkipSample, sampleGreatswordHeresySkipSkid } from './greatsword_heresy_runtime.ts';
import { computeCrossupLandingX, computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export {
  DAGGERS_HERESY_BOUNCE_TRAVEL_FRAC, DAGGERS_HERESY_CATCH_FOOTING_MS, DAGGERS_HERESY_DETONATION_DURATION_MS,
  DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX, DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX,
  DAGGERS_HERESY_SKIP_PEAK_DESKTOP_PX, DAGGERS_HERESY_SKIP_PEAK_PORTRAIT_PX,
};
export type DaggersHeresyDefenderSkidPlan = GreatswordHeresySkidPlan;
export const sampleDaggersHeresySkipSkid = sampleGreatswordHeresySkipSkid;
export interface DaggersHeresyStepResult { overrideHeroX: number | null; facing: FacingDirection; attackerAlpha: number; snappedToDest: boolean; recoveryStartX: number | null; returnedHome: boolean; }
export interface DaggersHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean; readonly attackerHomeX: number; readonly defenderHomeX: number;
  readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface DaggersHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number; readonly attackerHomeX: number; readonly defenderHomeX: number;
  readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderSkid: DefenderSkidTracker;
  readonly defenderWeapon: WeaponId | null; readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly attackerSwingAngleRad?: number | undefined;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface FlightKnifeSlot { active: boolean; launched: boolean; arrived: boolean; launchAbsMs: number; flightMs: number; params: BallisticProjectileParams | null; readonly sample: BallisticProjectileSample; readonly visual: Mutable<DaggersHeresyFlightKnifeVisual>; }
interface PinnedKnifeSlot { embedded: boolean; offsetX: number; offsetY: number; entryAngleRad: number; readonly visual: Mutable<DaggersHeresyPinnedKnifeVisual>; }

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const PIN_LAYOUT: readonly (readonly [number, number, number])[] = [[-0.62, -0.44, -0.34], [0.58, -0.18, 0.28], [-0.18, 0.34, -0.14]];
const KNIFE_LAUNCH_MS: readonly [number, number, number] = [DAGGERS_HERESY_KNIFE1_LAUNCH_MS, DAGGERS_HERESY_KNIFE2_LAUNCH_MS, DAGGERS_HERESY_KNIFE3_LAUNCH_MS];
const KNIFE_HIT_MS: readonly [number, number, number] = [DAGGERS_HERESY_HIT1_ABS_MS, DAGGERS_HERESY_HIT2_ABS_MS, DAGGERS_HERESY_HIT3_ABS_MS];

export function computeDaggersHeresyDefenderSkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset; readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): DaggersHeresyDefenderSkidPlan {
  const arch = input.archetype; const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx; const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? DAGGERS_HERESY_SKIP_PEAK_PORTRAIT_PX : DAGGERS_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip ? (input.lanePreset === 'portrait' ? 420 : 540) : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 380 : 480) : (input.lanePreset === 'portrait' ? 340 : 420);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({ archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg), tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW });
  return { archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx, skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? DAGGERS_HERESY_BOUNCE_TRAVEL_FRAC : 0, durationMs, coulombParams };
}

function spawnCrimsonSparks(pools: RenderPools, rng: SeededRng, x: number, y: number, tier: HeresyVisualTier, count: number): void {
  const rimHex = resolveHeresyRimHex(tier);
  for (let i = 0; i < count; i += 1) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + (rng.next() - 0.5) * 0.45; const spd = 28 + rng.next() * 48;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 150 + rng.nextInt(0, 95), layer: 'front', shape: i % 2 === 0 ? 'spark_line' : 'shard',
      x, y: Math.min(ARENA_FLOOR_Y - 1, y), vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: 175, dragPerSec: 2.1,
      sizePx: i % 3 === 0 ? 2 : 1, colorHex: i === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d',
      lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 5 : 0, lightIntensity: i % 2 === 0 ? 0.34 : 0, glowBands: 2,
    });
  }
}

function spawnReverseSlashMistSparks(pools: RenderPools, rng: SeededRng, x: number, y: number, tier: HeresyVisualTier): void {
  const rimHex = resolveHeresyRimHex(tier);
  for (let i = 0; i < 12; i += 1) {
    const ang = Math.PI + (rng.next() - 0.5) * 0.95; const spd = 34 + rng.next() * 52;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 135 + rng.nextInt(0, 80), layer: 'front', shape: i % 3 === 0 ? 'spark_line' : 'pixel',
      x: x + (rng.next() - 0.5) * 8, y: Math.min(ARENA_FLOOR_Y - 2, y + (rng.next() - 0.5) * 6),
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 165, dragPerSec: 2.4,
      sizePx: i % 4 === 0 ? 2 : 1, colorHex: i === 0 ? '#fff1f2' : i % 3 === 0 ? rimHex : '#9f1239',
      lightColorHex: i < 4 ? rimHex : null, lightRadiusPx: i < 4 ? 4 : 0, lightIntensity: i < 4 ? 0.3 : 0, glowBands: 2,
    });
  }
}

export class DaggersHeresyRuntime {
  private readonly stepScratch: DaggersHeresyStepResult = { overrideHeroX: null, facing: 1, attackerAlpha: 1, snappedToDest: false, recoveryStartX: null, returnedHome: false };
  private readonly skipScratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly strideScratch: GroundedStrideLegSample = { rearBootLiftPx: 0, frontBootLiftPx: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0, stepIndex: -1 };
  private readonly warpSampleScratch: EclipseWarpSample = createEclipseWarpSample();
  private readonly warpVisualScratch: Mutable<EclipseWarpVisualState> = { active: false, kind: 'crossup', phase: 'inactive', progress: 0, elapsedMs: 0, durationMs: ECLIPSE_WARP_CROSSUP_MS, originX: 0, originY: ARENA_FLOOR_Y, destX: 0, destY: ARENA_FLOOR_Y, bodyWidthPx: 16, bodyHeightPx: 40, facing: 1, tier: 'heresy', seed: 0xd911, fighterAlpha: 1, isShredded: false, threadVisible: false };
  private readonly heroLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0, acrobaticOverride: true };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: undefined, phaseProgress: undefined, singleKneeDrop: undefined };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = { active: false, kind: 'desperate_guard_break', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0, emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false, contactX: 0, contactY: 0, tremorPx: 0 };
  private readonly acroBlurSample: SteppedMotionBlurSample = createSteppedMotionBlurSample();
  private readonly acroBlurScratch: Mutable<DaggersAcrobaticBlurVisual> = { active: false, centerX: 0, centerY: 0, facing: 1, spinRad: 0, blur: this.acroBlurSample };
  private readonly whipArcScratch: Mutable<DaggersWhipArcVisual> = { active: false, centerX: 0, centerY: 0, radiusPx: 15, startAngleRad: 0, endAngleRad: 0, progress: 1, isCritOverdrive: true };
  private readonly weaponVisualScratch: Mutable<DaggersWeaponVisual> = { mainVisible: true, offVisible: true, mainAngleRad: 0, offAngleRad: DAGGERS_IDLE_OFF_ANGLE_RAD, mainReverseGrip: false, offReverseGrip: true, mainSummonProgress: 1, offSummonProgress: 1, mainIsHeavyCrit: false, isCritOverdrive: true, heavyGlintProgress: 0 };
  private readonly flightSlots: readonly FlightKnifeSlot[]; private readonly pinnedSlots: readonly PinnedKnifeSlot[];
  private readonly activeFlightScratch: DaggersHeresyFlightKnifeVisual[] = []; private readonly activePinnedScratch: DaggersHeresyPinnedKnifeVisual[] = [];
  private readonly crossupSlashScratch: Mutable<DaggersHeresyFxVisual['crossupSlash']> = { active: false, centerX: 0, centerY: 0, halfWidthPx: 18, progress: 1 };
  private readonly wristSnapScratch: Mutable<DaggersHeresyFxVisual['wristSnap']> = { active: false, mainX: 0, mainY: 0, offX: 0, offY: 0, progress: 1 };
  private readonly detonationScratch: Mutable<DaggersHeresyFxVisual['detonation']> = { active: false, x: 0, y: 0, progress: 1, radiusScale: 1 };
  private readonly fxScratch: Mutable<DaggersHeresyFxVisual>;

  private defPlan: DaggersHeresyDefenderSkidPlan | null = null;
  private activeClipRunning = false; private lastElapsedMs = 0; private lastSwingAngleRad = 0;
  private attackerAlpha = 1; private warpVisualActive = false; private crossupX: number | null = null;
  private blink1Snapped = false; private blink2Snapped = false;
  private dashDustCount = 0; private lastDashStepIdx = -1; private vaultActive = false; private vaultLandDustFired = false; private heroLegActive = false;
  private whipArcElapsedMs = -1; private glintPullAccumMs = 0;
  private hit3TargetOffsetPx = 0; private hit4TargetOffsetPx = 0; private hit3StaggerActive = false; private hit3StaggerElapsedMs = 0;
  private hit4KneeActive = false; private hit4KneeElapsedMs = 0; private slashElapsedMs = -1;
  private detonated = false; private detonationElapsedMs = -1;
  private defSkidActive = false; private defSkidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid'; private defSkidElapsedMs = 0;
  private defSkidStartX = 0; private defSkidLethal = false; private defBounceDustFired = false; private defDustAccumMs = 0; private defStartPose: JointPose | null = null;

  constructor() {
    const flights: FlightKnifeSlot[] = []; const pins: PinnedKnifeSlot[] = [];
    for (let i = 0; i < DAGGERS_HERESY_PINNED_COUNT; i += 1) {
      const idx = i as 0 | 1 | 2;
      flights.push({ active: false, launched: false, arrived: false, launchAbsMs: KNIFE_LAUNCH_MS[i]!, flightMs: KNIFE_HIT_MS[i]! - KNIFE_LAUNCH_MS[i]!, params: null, sample: { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, motionBlurStreakPx: 0, arrived: false }, visual: { active: false, index: idx, x: 0, y: 0, angleRad: 0, progress: 0 } });
      pins.push({ embedded: false, offsetX: 0, offsetY: 0, entryAngleRad: PIN_LAYOUT[i]![2], visual: { active: false, index: idx, x: 0, y: 0, angleRad: PIN_LAYOUT[i]![2], pulseIntensity: 0 } });
    }
    this.flightSlots = flights; this.pinnedSlots = pins;
    this.fxScratch = { active: false, weaponVisual: null, acrobaticBlur: null, whipArc: null, flightKnives: this.activeFlightScratch, pinnedKnives: this.activePinnedScratch, tethersActive: false, tetherPulse: 0, crossupSlash: this.crossupSlashScratch, wristSnap: this.wristSnapScratch, detonation: this.detonationScratch, tier: 'heresy', simTimeMs: 0, seed: 0xd9a1 };
  }

  reset(): void {
    this.defPlan = null; this.activeClipRunning = false; this.lastElapsedMs = 0; this.lastSwingAngleRad = 0;
    this.attackerAlpha = 1; this.warpVisualActive = false; this.crossupX = null; this.blink1Snapped = false; this.blink2Snapped = false;
    this.dashDustCount = 0; this.lastDashStepIdx = -1; this.vaultActive = false; this.vaultLandDustFired = false; this.heroLegActive = false;
    this.whipArcElapsedMs = -1; this.glintPullAccumMs = 0;
    this.hit3TargetOffsetPx = 0; this.hit4TargetOffsetPx = 0; this.hit3StaggerActive = false; this.hit3StaggerElapsedMs = 0;
    this.hit4KneeActive = false; this.hit4KneeElapsedMs = 0; this.slashElapsedMs = -1;
    this.detonated = false; this.detonationElapsedMs = -1; this.defSkidActive = false; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
    this.defSkidStartX = 0; this.defSkidLethal = false; this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    for (let i = 0; i < DAGGERS_HERESY_PINNED_COUNT; i += 1) {
      const f = this.flightSlots[i]!; f.active = false; f.launched = false; f.arrived = false; f.params = null; f.visual.active = false;
      const p = this.pinnedSlots[i]!; p.embedded = false; p.visual.active = false;
    }
    this.activeFlightScratch.length = 0; this.activePinnedScratch.length = 0;
    this.warpVisualScratch.active = false; this.cueVisualScratch.active = false; this.acroBlurScratch.active = false; this.whipArcScratch.active = false;
    this.crossupSlashScratch.active = false; this.wristSnapScratch.active = false; this.detonationScratch.active = false;
    this.fxScratch.active = false; this.fxScratch.weaponVisual = null; this.fxScratch.acrobaticBlur = null; this.fxScratch.whipArc = null;
  }

  getAttackerAlpha(): number { return this.attackerAlpha; }
  getActiveWarpVisual(): EclipseWarpVisualState | null { return this.warpVisualActive && this.warpVisualScratch.active ? this.warpVisualScratch : null; }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }
  getActiveDaggersHeresyFx(attackerRig?: SkeletonRig, defenderRig?: SkeletonRig): DaggersHeresyFxVisual | null {
    if (!this.activeClipRunning && !this.fxScratch.active) return null;
    if (attackerRig && defenderRig && this.activeClipRunning) {
      this.syncLivePinnedAndSlash(defenderRig); this.syncLiveWeaponVisual(attackerRig, defenderRig); this.syncWristSnapVisual(attackerRig);
    }
    return this.fxScratch.active ? this.fxScratch : null;
  }

  private ensureStaggerTargets(arch: SkeletonArchetypeId, defenderHomeX: number, attackerArch: SkeletonArchetypeId, lanePreset: LanePreset): void {
    if (this.hit4TargetOffsetPx > 0) return;
    const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx; const atkHalfW = ARCHETYPE_SPECS[attackerArch].hurtboxHalfWidthPx;
    const avail = computeAvailableRunwayPx(defenderHomeX, getArenaRightBound(lanePreset), defHalfW, 1);
    this.hit3TargetOffsetPx = Math.min(avail, lanePreset === 'portrait' ? DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX[arch]);
    this.hit4TargetOffsetPx = Math.min(avail, lanePreset === 'portrait' ? DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX[arch]);
    this.crossupX = computeCrossupLandingX({ defenderX: defenderHomeX + this.hit4TargetOffsetPx, defenderBodyHalfW: defHalfW, attackerBodyHalfW: atkHalfW, lanePreset, facing: 1 }).x;
  }

  private embedPinnedKnife(index: number, defenderRig: SkeletonRig): void {
    if (index < 0 || index >= DAGGERS_HERESY_PINNED_COUNT || this.detonated) return;
    const slot = this.pinnedSlots[index]!; if (slot.embedded) return;
    const spec = ARCHETYPE_SPECS[defenderRig.getArchetypeId()]; const lay = PIN_LAYOUT[index]!;
    slot.embedded = true; slot.offsetX = lay[0] * Math.min(18, Math.max(7, spec.hurtboxHalfWidthPx * 0.72));
    slot.offsetY = lay[1] * Math.min(18, Math.max(9, spec.torsoLengthPx * 0.65)); slot.entryAngleRad = lay[2];
    const fl = this.flightSlots[index]!; fl.active = false; fl.arrived = true; fl.visual.active = false;
    this.syncLivePinnedAndSlash(defenderRig);
  }

  private syncLivePinnedAndSlash(defenderRig: SkeletonRig): void {
    const t = this.lastElapsedMs; const s = defenderRig.getSockets(); const defHalfW = ARCHETYPE_SPECS[defenderRig.getArchetypeId()].hurtboxHalfWidthPx;
    const pulseBase = this.detonated ? 0 : t >= DAGGERS_HERESY_BLINK2_START_MS ? 0.72 + 0.28 * Math.sin((t - DAGGERS_HERESY_BLINK2_START_MS) * 0.055)
      : t >= DAGGERS_HERESY_HIT4_ABS_MS ? 0.56 + 0.22 * Math.sin((t - DAGGERS_HERESY_HIT4_ABS_MS) * 0.032)
      : t >= DAGGERS_HERESY_HIT3_ABS_MS ? 0.32 + 0.16 * Math.sin((t - DAGGERS_HERESY_HIT3_ABS_MS) * 0.024) : 0.2;
    this.activePinnedScratch.length = 0;
    if (!this.detonated) {
      for (let i = 0; i < DAGGERS_HERESY_PINNED_COUNT; i += 1) {
        const p = this.pinnedSlots[i]!; if (!p.embedded) continue;
        p.visual.active = true; p.visual.x = s.torso.x + p.offsetX; p.visual.y = Math.min(ARENA_FLOOR_Y - 5, s.torso.y + p.offsetY);
        p.visual.angleRad = p.entryAngleRad; p.visual.pulseIntensity = clamp01(pulseBase); this.activePinnedScratch.push(p.visual);
      }
    }
    this.fxScratch.tethersActive = !this.detonated && this.activePinnedScratch.length >= 2; this.fxScratch.tetherPulse = clamp01(pulseBase);
    if (this.slashElapsedMs >= 0 && this.slashElapsedMs < DAGGERS_HERESY_HIT4_SLASH_DURATION_MS && !this.detonated) {
      const sl = this.crossupSlashScratch; sl.active = true; sl.centerX = s.torso.x; sl.centerY = Math.min(ARENA_FLOOR_Y - 8, s.torso.y * 0.72 + s.head.y * 0.28);
      sl.halfWidthPx = Math.max(14, defHalfW + 6); sl.progress = clamp01(this.slashElapsedMs / DAGGERS_HERESY_HIT4_SLASH_DURATION_MS);
    } else { this.crossupSlashScratch.active = false; }
  }

  private syncLiveWeaponVisual(attackerRig: SkeletonRig, defenderRig: SkeletonRig): void {
    const t = this.lastElapsedMs; const wv = this.weaponVisualScratch; const facing = attackerRig.getFacing();
    const s = attackerRig.getSockets(); const defHb = defenderRig.getSockets().hurtbox;
    const ba = attackerRig.getSolvedFrame().backArmLocal;
    const liveOffForeRad = Math.atan2(ba.handY - ba.elbowY, ba.handX - ba.elbowX);
    const rawAim = Math.atan2(defHb.centerY - s.hand_main.y, Math.max(8, (defHb.centerX - s.hand_main.x) * facing));
    const localAim = rawAim < -0.58 ? -0.58 : rawAim > 0.35 ? 0.35 : rawAim;
    const offWhip = t >= DAGGERS_HERESY_DASH_START_MS && t < DAGGERS_HERESY_KNIFE1_LAUNCH_MS;
    const offSummon = t < DAGGERS_HERESY_KNIFE1_LAUNCH_MS ? 1 : t < 1120 ? 0 : clamp01((t - 1120) / DAGGERS_SUMMON_CONDENSE_MS);
    let mainSummon = 1; let mainRev = false; let mainHeavy = false; let glintP = 0; let mainAng = this.lastSwingAngleRad;
    if (t >= DAGGERS_HERESY_KNIFE2_LAUNCH_MS && t < 1080) mainSummon = 0;
    else if (t >= 1080 && t < 1140) mainSummon = clamp01((t - 1080) / DAGGERS_SUMMON_CONDENSE_MS);
    else if (t >= DAGGERS_HERESY_KNIFE3_LAUNCH_MS && t < 1660) mainSummon = 0;
    else if (t >= 1660 && t < DAGGERS_HERESY_BLINK1_START_MS) mainSummon = clamp01((t - 1660) / DAGGERS_SUMMON_CONDENSE_MS);
    else if (t >= DAGGERS_HERESY_BLINK1_START_MS && t < DAGGERS_HERESY_BLINK2_START_MS + 55) {
      mainHeavy = true; mainRev = true; mainSummon = 1;
      mainAng = t < DAGGERS_HERESY_HIT4_ABS_MS - 35 ? localAim + 0.48 : localAim + 0.08;
      if (t >= DAGGERS_HERESY_GLINT_START_MS && t < DAGGERS_HERESY_GLINT_END_MS) glintP = clamp01((t - DAGGERS_HERESY_GLINT_START_MS) / (DAGGERS_HERESY_GLINT_END_MS - DAGGERS_HERESY_GLINT_START_MS));
    } else if (t >= DAGGERS_HERESY_BLINK2_START_MS + 55 && t < DAGGERS_HERESY_HIT5_ABS_MS + 350) {
      mainSummon = 1; mainRev = t < DAGGERS_HERESY_HIT5_ABS_MS + 240;
    }
    wv.mainVisible = mainSummon > 0.02; wv.offVisible = offSummon > 0.02 && !(t >= DAGGERS_HERESY_BLINK1_START_MS + 80 && t < DAGGERS_HERESY_BLINK2_START_MS + 55);
    wv.mainAngleRad = mainAng; wv.offAngleRad = offWhip ? liveOffForeRad : DAGGERS_IDLE_OFF_ANGLE_RAD;
    wv.mainReverseGrip = mainRev; wv.offReverseGrip = !offWhip;
    wv.mainSummonProgress = mainSummon; wv.offSummonProgress = offSummon; wv.mainIsHeavyCrit = mainHeavy; wv.isCritOverdrive = true; wv.heavyGlintProgress = glintP;
    this.fxScratch.weaponVisual = wv;
  }

  private syncWristSnapVisual(attackerRig: SkeletonRig): void {
    const t = this.lastElapsedMs; const ws = this.wristSnapScratch;
    if (t >= DAGGERS_HERESY_SNAP_START_MS && t < DAGGERS_HERESY_HIT5_ABS_MS + 220) {
      const s = attackerRig.getSockets(); ws.active = true; ws.mainX = s.hand_main.x; ws.mainY = s.hand_main.y; ws.offX = s.hand_off.x; ws.offY = s.hand_off.y;
      ws.progress = clamp01((t - DAGGERS_HERESY_SNAP_START_MS) / (DAGGERS_HERESY_HIT5_ABS_MS + 220 - DAGGERS_HERESY_SNAP_START_MS));
    } else { ws.active = false; }
  }

  onHitGate(input: DaggersHeresyHitGateInput): boolean {
    if (input.clipId !== 'throwing_daggers_heresy_crit') return false;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    const defHb = input.defenderRig.getSockets().hurtbox; const defArch = input.defenderRig.getArchetypeId();
    this.ensureStaggerTargets(defArch, input.defenderHomeX, input.attackerRig.getArchetypeId(), input.lanePreset);
    if (input.hitIndex === 0 || input.hitIndex === 1) {
      this.embedPinnedKnife(input.hitIndex, input.defenderRig); spawnCrimsonSparks(input.pools, input.rng, defHb.centerX, defHb.centerY - (input.hitIndex === 0 ? 4 : 1), hTier, 6); return false;
    }
    if (input.hitIndex === 2) {
      clearFlinchTracker(input.defenderFlinch); this.embedPinnedKnife(2, input.defenderRig); this.hit3StaggerActive = true; this.hit3StaggerElapsedMs = 0;
      spawnCrimsonSparks(input.pools, input.rng, defHb.centerX, defHb.centerY + 2, hTier, 10); spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, 5, '#9b93a8'); return true;
    }
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch); this.hit4KneeActive = true; this.hit4KneeElapsedMs = 0;
      this.slashElapsedMs = 0; this.fxScratch.tier = hTier; this.syncLivePinnedAndSlash(input.defenderRig);
      spawnReverseSlashMistSparks(input.pools, input.rng, defHb.centerX, input.defenderRig.getSockets().torso.y - 3, hTier);
      spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, 6, '#c6d4e1'); return true;
    }
    if (input.hitIndex === 4) {
      clearFlinchTracker(input.defenderFlinch); input.defenderCue.active = false; input.defenderCue.visual = null; this.cueVisualScratch.active = false;
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      this.detonated = true; this.slashElapsedMs = -1; this.crossupSlashScratch.active = false; this.activePinnedScratch.length = 0; this.fxScratch.tethersActive = false;
      const defStartX = input.defenderRig.getRootX(); this.detonationElapsedMs = 0;
      this.detonationScratch.active = true; this.detonationScratch.x = defHb.centerX; this.detonationScratch.y = Math.min(ARENA_FLOOR_Y - 14, defHb.centerY);
      this.detonationScratch.progress = 0; this.detonationScratch.radiusScale = defArch === 'ColossalPinnacle' ? 1.32 : defArch === 'HeavyBrute' ? 1.15 : input.lanePreset === 'portrait' ? 0.88 : 1.0;
      this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = DAGGERS_HERESY_HIT5_ABS_MS; this.fxScratch.active = true;
      spawnCrimsonSparks(input.pools, input.rng, defHb.centerX, defHb.centerY, hTier, 16);
      spawnFloorBurialTwinVDebris(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 'ashlar_stone', false);
      spawnGroundDustFx(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 12, '#c6d4e1');
      if (!ARCHETYPE_SPECS[defArch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, hTier, 7);
      this.defPlan = computeDaggersHeresyDefenderSkidPlan({ archetype: defArch, lanePreset: input.lanePreset, startX: defStartX, defenderWeapon: input.defenderWeapon });
      this.defSkidActive = true; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0; this.defSkidStartX = defStartX; this.defSkidLethal = input.triggerLethalNow;
      this.defBounceDustFired = false; this.defDustAccumMs = 42; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, this.defPlan.totalDistancePx); input.defenderRig.setCollapseProgress(0); return true;
    }
    return false;
  }

  stepLiveAction(input: DaggersHeresyStepInput): DaggersHeresyStepResult {
    const out = this.stepScratch; out.overrideHeroX = null; out.facing = 1; out.attackerAlpha = 1; out.snappedToDest = false; out.recoveryStartX = null; out.returnedHome = false;
    this.cueVisualScratch.active = false; this.warpVisualActive = false; this.warpVisualScratch.active = false;
    if (input.clipId !== 'throwing_daggers_heresy_crit') { this.activeClipRunning = false; this.attackerAlpha = 1; this.fxScratch.active = false; return out; }
    this.activeClipRunning = true; const t = input.elapsedMs; this.lastElapsedMs = t; this.lastSwingAngleRad = input.attackerSwingAngleRad ?? 0;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = t;
    this.ensureStaggerTargets(input.defenderRig.getArchetypeId(), input.defenderHomeX, input.attackerRig.getArchetypeId(), input.lanePreset);
    this.stepHeroDashVaultAndWarps(t, input, hTier, out); this.stepFlightKnives(t, input); this.stepDefenderChoreography(t, input, hTier);
    this.stepDetonationSlashAndWhip(input.simDtMs); this.syncLivePinnedAndSlash(input.defenderRig); this.syncLiveWeaponVisual(input.attackerRig, input.defenderRig);
    this.syncWristSnapVisual(input.attackerRig); this.syncActivePools();
    return out;
  }

  private setHeroPhaseLeg(rig: SkeletonRig, phase: SkeletonLegOverride['phase'], progress: number, landingEk?: number): void {
    const l = this.heroLegScratch; l.phase = phase; l.phaseProgress = progress; l.landingEk = landingEk; l.acrobaticOverride = undefined;
    l.frontBootLiftPx = undefined; l.rearBootLiftPx = undefined; l.frontBootOffsetDeltaX = undefined; l.rearBootOffsetDeltaX = undefined; l.singleKneeDrop = undefined;
    rig.setLegOverride(l); this.heroLegActive = true;
  }

  private stepHeroDashVaultAndWarps(t: number, input: DaggersHeresyStepInput, hTier: HeresyVisualTier, out: DaggersHeresyStepResult): void {
    const rig = input.attackerRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    const homeX = input.attackerHomeX; const crossX = this.crossupX ?? (input.defenderHomeX + 36);
    const isPortrait = input.lanePreset === 'portrait';
    const dashDist = isPortrait ? DAGGERS_HERESY_DASH_PORTRAIT_PX : DAGGERS_HERESY_DASH_DESKTOP_PX;
    const dashPeakX = homeX + dashDist;
    const hb = rig.getSockets().hurtbox; out.recoveryStartX = homeX;

    if (t < DAGGERS_HERESY_DASH_START_MS) {
      rig.setRootX(homeX); rig.setFacing(1); rig.setAirborneLiftPx(0);
      if (!spec.isFloating) this.setHeroPhaseLeg(rig, 'crouch_load', clamp01(t / DAGGERS_HERESY_DASH_START_MS));
      this.acroBlurScratch.active = false; this.fxScratch.acrobaticBlur = null;
      out.overrideHeroX = homeX; this.attackerAlpha = 1; return;
    }

    // Explosive forward rogue dash-slide (+34px Desktop / +18px Portrait) with stepped dash echoes & stone grit
    if (t < DAGGERS_HERESY_VAULT_START_MS) {
      const du = clamp01((t - DAGGERS_HERESY_DASH_START_MS) / (DAGGERS_HERESY_DASH_END_MS - DAGGERS_HERESY_DASH_START_MS));
      const ease = 1 - Math.pow(1 - du, 3);
      const curX = homeX + dashDist * ease;
      rig.setRootX(curX); rig.setFacing(1); rig.setAirborneLiftPx(0);
      if (!spec.isFloating) {
        if (du < 0.64) {
          const stride = solveGroundedStrideLegOverride(arch, 1, du / 0.64, dashDist, this.strideScratch);
          const l = this.heroLegScratch; l.phase = undefined; l.phaseProgress = undefined; l.landingEk = undefined; l.acrobaticOverride = undefined; l.singleKneeDrop = undefined;
          l.frontBootLiftPx = stride.frontBootLiftPx; l.rearBootLiftPx = stride.rearBootLiftPx;
          l.frontBootOffsetDeltaX = stride.frontBootOffsetDeltaX; l.rearBootOffsetDeltaX = stride.rearBootOffsetDeltaX;
          rig.setLegOverride(l); this.heroLegActive = true;
          if (stride.stepIndex !== this.lastDashStepIdx && stride.stepIndex >= 0) {
            this.lastDashStepIdx = stride.stepIndex; spawnGroundDustFx(input.pools, input.rng, curX - 4, ARENA_FLOOR_Y, 4, '#9b93a8');
          }
        } else {
          const slideU = clamp01((du - 0.64) / 0.36);
          const l = this.heroLegScratch; l.phase = undefined; l.phaseProgress = undefined; l.landingEk = undefined; l.acrobaticOverride = undefined; l.singleKneeDrop = undefined;
          l.frontBootLiftPx = 0; l.rearBootLiftPx = 0;
          l.frontBootOffsetDeltaX = 5.4 * slideU; l.rearBootOffsetDeltaX = -4.6 * slideU;
          rig.setLegOverride(l); this.heroLegActive = true;
          if (this.dashDustCount === 0) { this.dashDustCount = 1; spawnGroundDustFx(input.pools, input.rng, curX - 3, ARENA_FLOOR_Y, 5, '#c6d4e1'); }
          else if (this.dashDustCount === 1 && t >= DAGGERS_HERESY_DASH_END_MS - 20) { this.dashDustCount = 2; spawnGroundDustFx(input.pools, input.rng, curX + 2, ARENA_FLOOR_Y, 5, '#cbd5e1'); }
        }
      }
      const dashVxPxS = du < 0.92 ? 235 * Math.max(0.35, 1 - du * 0.55) : 0;
      sampleSteppedMotionBlur('acrobatic', dashVxPxS, 0, this.acroBlurSample);
      const torso = rig.getSockets().torso; const ab = this.acroBlurScratch;
      ab.active = this.acroBlurSample.echoCount > 0; ab.centerX = torso.x; ab.centerY = torso.y; ab.facing = 1; ab.spinRad = 0;
      this.fxScratch.acrobaticBlur = ab.active ? ab : null;
      out.overrideHeroX = curX; this.attackerAlpha = 1; return;
    }

    // Springing high arcing backward acrobatic vault from dashPeakX cleanly back to homeX (clamped below getSafeCeilingY)
    if (t <= DAGGERS_HERESY_VAULT_END_MS) {
      const dur = DAGGERS_HERESY_VAULT_END_MS - DAGGERS_HERESY_VAULT_START_MS;
      const u = clamp01((t - DAGGERS_HERESY_VAULT_START_MS) / dur);
      const maxLift = Math.max(6, ARENA_FLOOR_Y - getSafeCeilingY(input.lanePreset) - (spec.pelvisHeightPx + spec.torsoLengthPx + spec.neckLengthPx + spec.headRyPx + spec.crownExtraPx + (spec.isFloating ? spec.hoverBasePx : 0) + 6));
      const peak = Math.min(isPortrait ? DAGGERS_HERESY_VAULT_PEAK_PORTRAIT_PX : DAGGERS_HERESY_VAULT_PEAK_DESKTOP_PX, maxLift);
      const curX = dashPeakX + (homeX - dashPeakX) * smoothstep01(u);
      const liftPx = 4 * u * (1 - u) * peak; const env = Math.sin(u * Math.PI);
      if (!this.vaultActive) { this.vaultActive = true; spawnGroundDustFx(input.pools, input.rng, dashPeakX, ARENA_FLOOR_Y, 6, '#cbd5e1'); }
      rig.setRootX(curX); rig.setFacing(1); rig.setAirborneLiftPx(liftPx);
      if (u < 0.14) this.setHeroPhaseLeg(rig, 'toe_off', u / 0.14);
      else if (u < 0.84) {
        const l = this.heroLegScratch; l.phase = 'air_tuck'; l.phaseProgress = u; l.landingEk = undefined; l.acrobaticOverride = true; l.singleKneeDrop = undefined;
        l.frontBootLiftPx = 9.6 * env; l.frontBootOffsetDeltaX = -5.4 * env;
        l.rearBootLiftPx = 4.2 * env; l.rearBootOffsetDeltaX = 3.8 * env;
        rig.setLegOverride(l); this.heroLegActive = true;
      } else this.setHeroPhaseLeg(rig, 'landing_reach', (u - 0.84) / 0.16);
      const vyPxS = (-4 * (1 - 2 * u) * peak) / (dur * 0.001);
      const vxPxS = -195 * Math.max(0.45, env);
      sampleSteppedMotionBlur('acrobatic', vxPxS, vyPxS, this.acroBlurSample);
      const torso = rig.getSockets().torso; const ab = this.acroBlurScratch;
      ab.active = true; ab.centerX = torso.x; ab.centerY = torso.y; ab.facing = 1; ab.spinRad = Math.atan2(vyPxS, vxPxS);
      this.fxScratch.acrobaticBlur = ab; out.overrideHeroX = curX; this.attackerAlpha = 1; return;
    }

    if (this.vaultActive) {
      this.vaultActive = false; rig.setAirborneLiftPx(0); this.acroBlurScratch.active = false; this.fxScratch.acrobaticBlur = null;
      if (!this.vaultLandDustFired) { this.vaultLandDustFired = true; spawnGroundDustFx(input.pools, input.rng, homeX, ARENA_FLOOR_Y, 7, '#9b93a8'); }
    }
    if (t < DAGGERS_HERESY_LAND_COMPRESS_END_MS) {
      rig.setRootX(homeX); rig.setFacing(1); rig.setAirborneLiftPx(0);
      if (!spec.isFloating) {
        const ek = computeLandingKineticEnergy(computeTotalMassKg(arch, 'medium', 'throwing_daggers'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * (isPortrait ? 18 : 24)));
        this.setHeroPhaseLeg(rig, 'landing_compress', clamp01((t - DAGGERS_HERESY_VAULT_END_MS) / (DAGGERS_HERESY_LAND_COMPRESS_END_MS - DAGGERS_HERESY_VAULT_END_MS)), ek);
      }
      out.overrideHeroX = homeX; out.facing = 1; this.attackerAlpha = 1; return;
    }
    if (this.heroLegActive) { this.heroLegActive = false; rig.setLegOverride(null); }

    if (t < DAGGERS_HERESY_BLINK1_START_MS) { rig.setRootX(homeX); rig.setFacing(1); rig.setAirborneLiftPx(0); out.overrideHeroX = homeX; out.facing = 1; this.attackerAlpha = 1; return; }
    if (t < DAGGERS_HERESY_BLINK1_END_MS) {
      const localMs = t - DAGGERS_HERESY_BLINK1_START_MS;
      const sample = sampleEclipseWarpStrips({ kind: 'crossup', elapsedMs: localMs, durationMs: ECLIPSE_WARP_CROSSUP_MS, originX: homeX, originY: ARENA_FLOOR_Y, destX: crossX, destY: ARENA_FLOOR_Y, bodyWidthPx: hb.width, bodyHeightPx: hb.height, facing: 1, tier: hTier, seed: 0xd911 }, this.warpSampleScratch);
      this.populateWarpVisual('crossup', localMs, homeX, crossX, hb.width, hb.height, 1, hTier, 0xd911, sample);
      const curX = sample.atDestination ? crossX : homeX; const curFacing: FacingDirection = sample.atDestination ? -1 : 1;
      rig.setRootX(curX); rig.setFacing(curFacing); rig.setAirborneLiftPx(0); rig.setLegOverride(null);
      if (sample.atDestination && !this.blink1Snapped) { this.blink1Snapped = true; out.snappedToDest = true; }
      this.attackerAlpha = sample.fighterAlpha; out.overrideHeroX = curX; out.facing = curFacing; out.attackerAlpha = sample.fighterAlpha; return;
    }
    if (t < DAGGERS_HERESY_BLINK2_START_MS) {
      if (!this.blink1Snapped) { this.blink1Snapped = true; out.snappedToDest = true; }
      rig.setRootX(crossX); rig.setFacing(-1); rig.setAirborneLiftPx(0); rig.setLegOverride(null); this.attackerAlpha = 1; out.overrideHeroX = crossX; out.facing = -1;
      if (t >= DAGGERS_HERESY_GLINT_START_MS && t < DAGGERS_HERESY_GLINT_END_MS) {
        this.glintPullAccumMs += input.simDtMs;
        while (this.glintPullAccumMs >= 42) { this.glintPullAccumMs -= 42; const hm = rig.getSockets().hand_main; spawnAirPullParticle(input.pools, input.rng, hm.x - 5, hm.y, hTier); }
      }
      return;
    }
    if (t < DAGGERS_HERESY_BLINK2_END_MS) {
      const localMs = t - DAGGERS_HERESY_BLINK2_START_MS;
      const sample = sampleEclipseWarpStrips({ kind: 'return', elapsedMs: localMs, durationMs: ECLIPSE_WARP_RETURN_MS, originX: crossX, originY: ARENA_FLOOR_Y, destX: homeX, destY: ARENA_FLOOR_Y, bodyWidthPx: hb.width, bodyHeightPx: hb.height, facing: -1, tier: hTier, seed: 0xd955 }, this.warpSampleScratch);
      this.populateWarpVisual('return', localMs, crossX, homeX, hb.width, hb.height, -1, hTier, 0xd955, sample);
      const curX = sample.atDestination ? homeX : crossX; const curFacing: FacingDirection = sample.atDestination ? 1 : -1;
      rig.setRootX(curX); rig.setFacing(curFacing); rig.setAirborneLiftPx(0); rig.setLegOverride(null);
      if (sample.atDestination && !this.blink2Snapped) { this.blink2Snapped = true; out.snappedToDest = true; }
      this.attackerAlpha = sample.fighterAlpha; out.overrideHeroX = curX; out.facing = curFacing; out.attackerAlpha = sample.fighterAlpha; out.returnedHome = sample.atDestination; return;
    }
    if (!this.blink2Snapped) { this.blink2Snapped = true; out.snappedToDest = true; }
    rig.setRootX(homeX); rig.setFacing(1); rig.setAirborneLiftPx(0); rig.setLegOverride(null); this.attackerAlpha = 1; out.overrideHeroX = homeX; out.facing = 1; out.returnedHome = true;
  }

  private populateWarpVisual(kind: 'crossup' | 'return', localMs: number, fromX: number, toX: number, w: number, h: number, facing: FacingDirection, tier: HeresyVisualTier, seed: number, sample: EclipseWarpSample): void {
    const vs = this.warpVisualScratch; vs.active = sample.active; vs.kind = kind; vs.phase = sample.phase; vs.progress = sample.progress;
    vs.elapsedMs = localMs; vs.durationMs = sample.durationMs; vs.originX = fromX; vs.originY = ARENA_FLOOR_Y; vs.destX = toX; vs.destY = ARENA_FLOOR_Y;
    vs.bodyWidthPx = w; vs.bodyHeightPx = h; vs.facing = facing; vs.tier = tier; vs.seed = seed; vs.fighterAlpha = sample.fighterAlpha;
    vs.isShredded = sample.isShredded; vs.threadVisible = false; this.warpVisualActive = sample.active;
  }

  private stepFlightKnives(t: number, input: DaggersHeresyStepInput): void {
    const atkS = input.attackerRig.getSockets(); const defS = input.defenderRig.getSockets(); const spec = ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()];
    const safeCeil = getSafeCeilingY(input.lanePreset);
    for (let i = 0; i < DAGGERS_HERESY_PINNED_COUNT; i += 1) {
      const f = this.flightSlots[i]!;
      if (!f.launched && t >= f.launchAbsMs) {
        f.launched = true; f.active = true; f.arrived = false; const hand = i === 0 ? atkS.hand_off : atkS.hand_main; const lay = PIN_LAYOUT[i]!;
        const tx = defS.torso.x + lay[0] * Math.min(18, Math.max(7, spec.hurtboxHalfWidthPx * 0.72));
        const ty = Math.min(ARENA_FLOOR_Y - 6, defS.torso.y + lay[1] * Math.min(18, Math.max(9, spec.torsoLengthPx * 0.65)));
        f.params = solveBallisticProjectileParams({ startX: hand.x + 3, startY: hand.y, targetX: tx, targetY: ty, flightMs: f.flightMs, mode: 'tangent', arcHeightPx: 1.8, floorY: ARENA_FLOOR_Y });
        const wa = this.whipArcScratch; this.whipArcElapsedMs = 0; wa.active = true;
        wa.centerX = atkS.torso.x + (i === 1 ? 3 : 4); wa.centerY = atkS.torso.y - (i === 1 ? 2 : 1);
        wa.radiusPx = i === 1 ? 13.5 : 12.5;
        wa.startAngleRad = i === 1 ? -1.85 : 0.92; wa.endAngleRad = i === 1 ? 0.48 : -0.54;
        wa.progress = 0; wa.isCritOverdrive = true; this.fxScratch.whipArc = wa;
      }
      if (!f.active || !f.params) continue;
      sampleBallisticProjectile(f.params, Math.max(0, t - f.launchAbsMs), f.sample);
      f.visual.active = true; f.visual.x = f.sample.x; f.visual.y = Math.max(safeCeil + 2, Math.min(ARENA_FLOOR_Y - 2, f.sample.y));
      f.visual.angleRad = f.sample.angleRad; f.visual.progress = f.sample.progress;
      if (f.sample.arrived) { f.active = false; f.arrived = true; f.visual.active = false; this.embedPinnedKnife(i, input.defenderRig); }
    }
  }

  private stepDefenderChoreography(t: number, input: DaggersHeresyStepInput, hTier: HeresyVisualTier): void {
    const rig = input.defenderRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    const adapter = arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
    if (this.defSkidActive && this.defPlan) { this.stepDefenderBlastSkid(input, hTier); return; }
    if (t >= DAGGERS_HERESY_GUARD_START_MS && t < DAGGERS_HERESY_HIT3_ABS_MS) {
      const u = clamp01((t - DAGGERS_HERESY_GUARD_START_MS) / (DAGGERS_HERESY_HIT3_ABS_MS - DAGGERS_HERESY_GUARD_START_MS));
      const bU = smoothstep01(Math.min(1, u * 2.2)); const base = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
      rig.setRootX(input.defenderHomeX); rig.setIKOverride(null);
      if (arch === 'ColossalPinnacle') { this.defLegScratch.phase = undefined; this.defLegScratch.singleKneeDrop = 0.55 * bU; rig.setLegOverride(this.defLegScratch); } else rig.setLegOverride(null);
      rig.setCustomPose(clampJointPose({ ...base, pelvisDropPx: base.pelvisDropPx + (arch === 'ColossalPinnacle' ? 4.8 : 2.8) * bU, torsoLeanRad: -0.14 * bU, headNodRad: 0.08 * bU, frontShoulderRad: 1.18 * bU + base.frontShoulderRad * (1 - bU), frontElbowFlexRad: 1.32, backShoulderRad: 1.08 * bU + base.backShoulderRad * (1 - bU), backElbowFlexRad: 1.42, clothSwayBias: 1.8 }, spec), 0);
      const s = rig.getSockets(); const cv = this.cueVisualScratch; cv.active = true; cv.kind = 'desperate_guard_break'; cv.archetypeAdapter = adapter; cv.guardBroken = false; cv.normalizedT = u;
      cv.emitsRawSparks = false; cv.emitsCrackingWardPane = arch === 'FloatingCaster'; cv.emitsSilverDome = false; cv.emitsSilverGhosts = false; cv.contactX = s.torso.x - 4; cv.contactY = s.torso.y; cv.tremorPx = 0.6 * bU; return;
    }
    if (this.hit3StaggerActive && t >= DAGGERS_HERESY_HIT3_ABS_MS && t < DAGGERS_HERESY_PANIC_START_MS) {
      this.hit3StaggerElapsedMs += input.simDtMs; rig.setRootX(input.defenderHomeX + this.hit3TargetOffsetPx * smoothstep01(clamp01(this.hit3StaggerElapsedMs / 210)));
      rig.setIKOverride(null); rig.setLegOverride(null);
      const stand = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx); const flinch = evaluateDefenderReactionPose(arch, 'flinch2', input.idleIdx);
      rig.setCustomPose(lerpJointPoseRaw(flinch, stand, clamp01((t - (DAGGERS_HERESY_HIT3_ABS_MS + 180)) / 260) * 0.65, arch), 0); return;
    }
    if (t >= DAGGERS_HERESY_PANIC_START_MS && t < DAGGERS_HERESY_HIT4_ABS_MS) {
      const u = clamp01((t - DAGGERS_HERESY_PANIC_START_MS) / (DAGGERS_HERESY_PANIC_END_MS - DAGGERS_HERESY_PANIC_START_MS));
      const whip = smoothstep01(Math.min(1, u * 1.6)); rig.setRootX(input.defenderHomeX + this.hit3TargetOffsetPx - whip * (input.lanePreset === 'portrait' ? 2.5 : 4.5));
      rig.setIKOverride(null); rig.setLegOverride(null); const base = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
      rig.setCustomPose(clampJointPose({ ...base, pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 3.2 * whip), torsoLeanRad: -0.24 * whip, headNodRad: -0.26 * whip, frontShoulderRad: 0.78 * whip, frontElbowFlexRad: 1.54, backShoulderRad: 0.68 * whip, backElbowFlexRad: 1.6, clothSwayBias: -2.2 * whip }, spec), 0);
      const s = rig.getSockets(); const cv = this.cueVisualScratch; cv.active = true; cv.kind = 'failed_sidestep'; cv.archetypeAdapter = adapter; cv.guardBroken = false; cv.normalizedT = u;
      cv.emitsRawSparks = false; cv.emitsCrackingWardPane = false; cv.emitsSilverDome = false; cv.emitsSilverGhosts = false; cv.contactX = s.head.x; cv.contactY = s.head.y; cv.tremorPx = 0.7 * whip; return;
    }
    if (this.hit4KneeActive && t >= DAGGERS_HERESY_HIT4_ABS_MS && t < DAGGERS_HERESY_HIT5_ABS_MS) {
      this.hit4KneeElapsedMs += input.simDtMs; const kneeU = smoothstep01(clamp01(this.hit4KneeElapsedMs / 240));
      rig.setRootX(input.defenderHomeX + this.hit3TargetOffsetPx + (this.hit4TargetOffsetPx - this.hit3TargetOffsetPx) * kneeU); rig.setAirborneLiftPx(0); rig.setIKOverride(null);
      if (!spec.isFloating) { this.defLegScratch.phase = undefined; this.defLegScratch.phaseProgress = undefined; this.defLegScratch.singleKneeDrop = (arch === 'HeavyBrute' ? 0.96 : arch === 'ColossalPinnacle' ? 0.88 : 0.92) * kneeU; rig.setLegOverride(this.defLegScratch); } else rig.setLegOverride(null);
      const tremble = Math.sin(t * 0.045) * 0.04 * kneeU; const base = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
      const dropPx = spec.isFloating ? 3.8 * kneeU : (arch === 'HeavyBrute' ? 10.6 : arch === 'ColossalPinnacle' ? 9.4 : 9.2) * kneeU;
      rig.setCustomPose(clampJointPose({ ...base, pelvisDropPx: base.pelvisDropPx + dropPx, hoverOffsetPx: spec.isFloating ? -spec.hoverBasePx * 0.65 * kneeU : 0, torsoLeanRad: 0.34 * kneeU + tremble, headNodRad: 0.3 * kneeU, frontShoulderRad: 0.92 * kneeU, frontElbowFlexRad: 1.82, backShoulderRad: 0.84 * kneeU, backElbowFlexRad: 1.76, clothSwayBias: 1.4 }, spec), 0);
    }
  }

  private stepDefenderBlastSkid(input: DaggersHeresyStepInput, hTier: HeresyVisualTier): void {
    const plan = this.defPlan!; const arch = input.defenderRig.getArchetypeId(); const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.defSkidElapsedMs += input.simDtMs;
    if (this.defSkidPhase === 'skip_skid') {
      const sample = sampleDaggersHeresySkipSkid(plan, this.defSkidElapsedMs, this.skipScratch); const curX = this.defSkidStartX + sample.offsetX;
      input.defenderRig.setRootX(curX); input.defenderRig.setIKOverride(null);
      if (plan.canAirSkip && sample.phase === 'skip') {
        const dropU = clamp01(sample.progress / Math.max(0.01, plan.skipTimeFrac)); input.defenderRig.setAirborneLiftPx(sample.liftPx);
        const airPose = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx); input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? airPose, airPose, smoothstep01(dropU), arch), 0);
        this.defLegScratch.phase = 'air_tuck'; this.defLegScratch.phaseProgress = dropU; this.defLegScratch.singleKneeDrop = undefined; input.defenderRig.setLegOverride(this.defLegScratch);
      } else {
        input.defenderRig.setAirborneLiftPx(0);
        if (plan.canAirSkip && !this.defBounceDustFired) { this.defBounceDustFired = true; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 9, '#c6d4e1'); if (!isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, hTier, 6); input.onCameraShake(2, 95); }
        input.defenderRig.setLegOverride(null);
        const skidU = plan.canAirSkip ? clamp01((sample.progress - plan.skipTimeFrac) / Math.max(0.01, 1 - plan.skipTimeFrac)) : sample.progress;
        const targetPose = evaluateDefenderReactionPose(arch, this.defSkidLethal ? 'death_flat' : plan.canAirSkip ? 'flinch3' : 'flinch2', input.idleIdx);
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? targetPose, targetPose, smoothstep01(skidU), arch), 0);
        if (this.defSkidLethal) { input.defenderRig.setCollapseOrientation('supine'); input.defenderRig.setCollapseProgress(0.2 + smoothstep01(skidU) * 0.78); }
        if (skidU < 0.88) {
          this.defDustAccumMs += input.simDtMs; const interval = arch === 'ColossalPinnacle' ? 54 : 44;
          while (this.defDustAccumMs >= interval) { this.defDustAccumMs -= interval; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, arch === 'HeavyBrute' || arch === 'ColossalPinnacle' ? 6 : 4, '#5e566e'); if (!isFloating && arch !== 'ColossalPinnacle') spawnBootPlowFrictionSparks(input.pools, input.rng, curX, ARENA_FLOOR_Y, hTier, 2); }
        }
      }
      if (sample.phase === 'settled') {
        const finalX = this.defSkidStartX + plan.totalDistancePx; input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setLegOverride(null);
        if (this.defSkidLethal) { this.defSkidActive = false; spawnGroundDustFx(input.pools, input.rng, finalX, ARENA_FLOOR_Y, 12, '#c6d4e1'); input.onStartCollapse(true, 'supine'); return; }
        this.defSkidPhase = 'catch_footing'; this.defSkidElapsedMs = 0; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      }
      return;
    }
    const catchU = clamp01(this.defSkidElapsedMs / DAGGERS_HERESY_CATCH_FOOTING_MS); const finalX = this.defSkidStartX + plan.totalDistancePx;
    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? standPose, standPose, catchU < 0.35 ? 0 : smoothstep01((catchU - 0.35) / 0.65), arch), 0);
    if (catchU >= 1) {
      this.defSkidActive = false; const offsetX = finalX - input.defenderHomeX;
      if (Math.abs(offsetX) > 0.75) {
        const s = input.defenderSkid; s.active = true; s.params = plan.coulombParams; s.startX = this.defSkidStartX; s.holdAtEnd = false; s.returning = true; s.returnElapsedMs = 0;
        s.fromOffsetX = offsetX; s.currentOffsetX = offsetX; s.traveledPx = 0; s.lastDustStepIndex = -1; s.returnDurationMs = computeReturnStrideDurationMs(arch, Math.abs(offsetX));
        s.peakDistancePx = Math.max(s.peakDistancePx, plan.totalDistancePx);
      }
    }
  }

  private stepDetonationSlashAndWhip(simDtMs: number): void {
    if (this.slashElapsedMs >= 0 && !this.detonated) {
      this.slashElapsedMs += simDtMs;
      if (this.slashElapsedMs >= DAGGERS_HERESY_HIT4_SLASH_DURATION_MS) {
        this.slashElapsedMs = -1; this.crossupSlashScratch.active = false;
      }
    }
    if (this.whipArcElapsedMs >= 0) {
      this.whipArcElapsedMs += simDtMs;
      if (this.whipArcElapsedMs >= DAGGERS_WHIP_ARC_DURATION_MS) {
        this.whipArcElapsedMs = -1; this.whipArcScratch.active = false; this.fxScratch.whipArc = null;
      } else {
        this.whipArcScratch.progress = clamp01(this.whipArcElapsedMs / DAGGERS_WHIP_ARC_DURATION_MS);
        this.whipArcScratch.active = true; this.fxScratch.whipArc = this.whipArcScratch;
      }
    }
    if (this.detonationElapsedMs >= 0) {
      this.detonationElapsedMs += simDtMs; const dp = this.detonationElapsedMs / DAGGERS_HERESY_DETONATION_DURATION_MS;
      if (dp >= 1) { this.detonationElapsedMs = -1; this.detonationScratch.progress = 1; this.detonationScratch.active = false; }
      else { this.detonationScratch.progress = clamp01(dp); this.detonationScratch.active = true; }
    }
  }

  private syncActivePools(): void {
    this.activeFlightScratch.length = 0;
    for (let i = 0; i < DAGGERS_HERESY_PINNED_COUNT; i += 1) { const f = this.flightSlots[i]!; if (f.active) this.activeFlightScratch.push(f.visual); }
    this.fxScratch.active = this.activeClipRunning || this.activeFlightScratch.length > 0 || this.activePinnedScratch.length > 0 || this.crossupSlashScratch.active || this.wristSnapScratch.active || this.detonationScratch.active || this.whipArcScratch.active;
  }
}
