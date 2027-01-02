import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type GroundedStrideLegSample, solveGroundedStrideLegOverride } from '../physics/footwork_solver.ts';
import { computeAvailableRunwayPx, computeLandingKineticEnergy, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import { HEROIC_GRAVITY_PX_S2 } from '../physics/physics_types.ts';
import { type BallisticProjectileParams, type BallisticProjectileSample, type BowStringReleaseSample, type BowTensionState, sampleBallisticProjectile, sampleBowStringRelease, solveBallisticProjectileParams, solveBowTensionState } from '../physics/ranged_contact_solver.ts';
import { BOW_BRACE_OFFSET_PX, BOW_HALF_SPAN_PX, BOW_LIMB_FLEX_K_PX, BOW_SUMMON_CONDENSE_MS, type BowWeaponVisual } from '../render/bow_fx.ts';
import { BOW_HERESY_NUKE_ARROW_SCALE, BOW_HERESY_RAIN_ARROW_COUNT, type BowHeresyArrowVisual, type BowHeresyFxVisual, type BowHeresyGroundTickVisual } from '../render/bow_heresy_fx.ts';
import {
  BOW_HERESY_ARROW1_LAUNCH_MS, BOW_HERESY_ARROW2_LAUNCH_MS, BOW_HERESY_BACKHOP_END_MS, BOW_HERESY_BACKHOP_START_MS,
  BOW_HERESY_BLAST_DURATION_MS, BOW_HERESY_BOUNCE_TRAVEL_FRAC, BOW_HERESY_CATCH_FOOTING_MS, BOW_HERESY_COMPRESS_END_MS,
  BOW_HERESY_CRATER_DURATION_MS, BOW_HERESY_CROUCH_START_MS, BOW_HERESY_DROP_START_MS, BOW_HERESY_GLINT_END_MS,
  BOW_HERESY_GLINT_START_MS, BOW_HERESY_HIT1_ABS_MS, BOW_HERESY_HIT2_ABS_MS, BOW_HERESY_HIT2_SNAP_DESKTOP_PX,
  BOW_HERESY_HIT2_SNAP_PORTRAIT_PX, BOW_HERESY_HIT4_ABS_MS, BOW_HERESY_HOME_COMPRESS_END_MS, BOW_HERESY_HOVER_LIFT_DESKTOP_PX,
  BOW_HERESY_HOVER_LIFT_PORTRAIT_PX, BOW_HERESY_HOVER_START_MS, BOW_HERESY_LAND_MS, BOW_HERESY_LEAP_START_MS,
  BOW_HERESY_NUKE_FLIGHT_MS, BOW_HERESY_NUKE_RELEASE_MS, BOW_HERESY_OVERDRAW_START_MS, BOW_HERESY_RAIN_FIRST_LAND_MS,
  BOW_HERESY_RAIN_LAST_LAND_MS, BOW_HERESY_RAIN_PUSH_DESKTOP_PX, BOW_HERESY_RAIN_PUSH_PORTRAIT_PX, BOW_HERESY_RAIN_SPLIT_MS,
  BOW_HERESY_SKID_TARGET_DESKTOP_PX, BOW_HERESY_SKID_TARGET_PORTRAIT_PX, BOW_HERESY_SKIP_PEAK_DESKTOP_PX,
  BOW_HERESY_SKIP_PEAK_PORTRAIT_PX, BOW_HERESY_TRISHOT_DRAW_START_MS, BOW_HERESY_TRISHOT_RELEASE_MS,
  type BowHeresyHoverPlan, type BowHeresyNukeCurveSample, type BowHeresyRainWaveEntry,
  computeBowHeresyHoverPlan, computeBowHeresyRainWaveSchedule, sampleBowHeresyLeapProgress, sampleBowHeresyNukeCurve,
} from '../render/clips/bow_heresy_clip.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type JointPose, type SkeletonArchetypeId, type SkeletonLegOverride, type SkeletonRig, clampJointPose } from '../render/skeletons.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnAirPullParticle, spawnFloorBurialTwinVDebris, spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import { type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw, resolveDefenderStandingPose, smoothstep01 } from './defender_recovery.ts';
import { getArenaRightBound } from './dodge_death.ts';
import { type GreatswordHeresySkidPlan, type GreatswordHeresySkipSample, sampleGreatswordHeresySkipSkid } from './greatsword_heresy_runtime.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export {
  BOW_HERESY_BLAST_DURATION_MS, BOW_HERESY_BOUNCE_TRAVEL_FRAC, BOW_HERESY_CATCH_FOOTING_MS, BOW_HERESY_CRATER_DURATION_MS,
  BOW_HERESY_HIT2_SNAP_DESKTOP_PX, BOW_HERESY_HIT2_SNAP_PORTRAIT_PX, BOW_HERESY_HOVER_LIFT_DESKTOP_PX, BOW_HERESY_HOVER_LIFT_PORTRAIT_PX,
  BOW_HERESY_RAIN_PUSH_DESKTOP_PX, BOW_HERESY_RAIN_PUSH_PORTRAIT_PX, BOW_HERESY_SKID_TARGET_DESKTOP_PX, BOW_HERESY_SKID_TARGET_PORTRAIT_PX,
  BOW_HERESY_SKIP_PEAK_DESKTOP_PX, BOW_HERESY_SKIP_PEAK_PORTRAIT_PX, type BowHeresyHoverPlan, type BowHeresyNukeCurveSample,
  type BowHeresyRainWaveEntry, computeBowHeresyHoverPlan, computeBowHeresyRainWaveSchedule, sampleBowHeresyLeapProgress, sampleBowHeresyNukeCurve,
};
export type BowHeresyDefenderSkidPlan = GreatswordHeresySkidPlan;
export const sampleBowHeresySkipSkid = sampleGreatswordHeresySkipSkid;
export interface BowHeresyStepResult { overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean; }
export interface BowHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean; readonly attackerHomeX: number; readonly defenderHomeX: number;
  readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface BowHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number; readonly attackerHomeX: number; readonly defenderHomeX: number;
  readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderSkid: DefenderSkidTracker;
  readonly defenderWeapon: WeaponId | null; readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface ArrowPoolSlot {
  active: boolean; launched: boolean; arrived: boolean; hitsBody: boolean; launchAbsMs: number; elapsedMs: number;
  startX: number; startY: number; ctrlX: number; ctrlY: number; targetX: number; targetY: number; flightMs: number;
  params: BallisticProjectileParams | null; readonly sample: BallisticProjectileSample; readonly visual: Mutable<BowHeresyArrowVisual>;
}
interface GroundTickSlot { active: boolean; elapsedMs: number; durationMs: number; readonly visual: Mutable<BowHeresyGroundTickVisual>; }

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const TOTAL_ARROW_SLOTS = 2 + 3 + BOW_HERESY_RAIN_ARROW_COUNT;
const GROUND_TICK_SLOTS = 16;
const RAIN_SCHEDULE: readonly BowHeresyRainWaveEntry[] = computeBowHeresyRainWaveSchedule(BOW_HERESY_RAIN_ARROW_COUNT);

export function computeBowHeresyDefenderSkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset; readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): BowHeresyDefenderSkidPlan {
  const arch = input.archetype; const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx; const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? BOW_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : BOW_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? BOW_HERESY_SKIP_PEAK_PORTRAIT_PX : BOW_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip ? (input.lanePreset === 'portrait' ? 420 : 540) : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 380 : 480) : (input.lanePreset === 'portrait' ? 340 : 420);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({ archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg), tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW });
  return { archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx, skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? BOW_HERESY_BOUNCE_TRAVEL_FRAC : 0, durationMs, coulombParams };
}

function spawnArrowImpactSparks(pools: RenderPools, rng: SeededRng, x: number, y: number, tier: HeresyVisualTier, count: number): void {
  const rimHex = resolveHeresyRimHex(tier);
  for (let i = 0; i < count; i += 1) {
    const ang = -Math.PI + (i / Math.max(1, count)) * Math.PI * 1.15 + (rng.next() - 0.5) * 0.35; const spd = 24 + rng.next() * 40;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 140 + rng.nextInt(0, 85), layer: 'front', shape: i % 2 === 0 ? 'spark_line' : 'pixel',
      x, y: Math.min(ARENA_FLOOR_Y - 1, y), vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 165, dragPerSec: 2.2, sizePx: 1,
      colorHex: i === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d', lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 4 : 0, lightIntensity: i % 2 === 0 ? 0.32 : 0, glowBands: 2,
    });
  }
}

export class BowHeresyRuntime {
  private readonly stepScratch: BowHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly skipScratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly strideScratch: GroundedStrideLegSample = { rearBootLiftPx: 0, frontBootLiftPx: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0, stepIndex: -1 };
  private readonly heroLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0, landingEk: undefined };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0, singleKneeDrop: undefined };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = { active: false, kind: 'panic_backpedal', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0, emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false, contactX: 0, contactY: 0, tremorPx: 0 };
  private readonly tensionScratch: BowTensionState = { drawClamped: 0, limbFlexPx: 0, upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0, nockX: 0, nockY: 0, upperStringLenPx: 0, lowerStringLenPx: 0, stringHalfAngleRad: 0 };
  private readonly releaseScratch: BowStringReleaseSample = { active: false, isSnapped: false, standingWaveOffsetPx: 0, envelopePx: 0, harmonicRad: 0, upperCurlProgress: 0, lowerCurlProgress: 0, upperDetachedEndOffsetX: 0, upperDetachedEndOffsetY: 0, lowerDetachedEndOffsetX: 0, lowerDetachedEndOffsetY: 0, durationMs: 260 };
  private readonly weaponVisualScratch: Mutable<BowWeaponVisual> = { gripX: 0, gripY: 0, handMainX: 0, handMainY: 0, aimAngleRad: 0, draw: 0, drawPx: 0, stringHooked: false, limbFlexPx: 0, upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0, nockX: 0, nockY: 0, releaseActive: false, releaseWaveOffsetPx: 0, releaseEnvelopePx: 0, isSnapped: false, nockedArrowVisible: false, summonProgress: 0, isCritOverdrive: true, isHeavyCritArrow: false, broadheadGlintProgress: 0 };
  private readonly arrowSlots: readonly ArrowPoolSlot[]; private readonly tickSlots: readonly GroundTickSlot[];
  private readonly activeArrowsScratch: BowHeresyArrowVisual[] = []; private readonly activeTicksScratch: BowHeresyGroundTickVisual[] = [];
  private readonly leapWakeScratch: Mutable<BowHeresyFxVisual['leapWake']> = { active: false, takeoffX: 0, takeoffY: ARENA_FLOOR_Y, heroX: 0, liftPx: 0, progress: 0, headX: 0, headY: 0, torsoX: 0, torsoY: 0, footY: ARENA_FLOOR_Y, trailDirX: -0.5, trailDirY: 0.86 };
  private readonly skyNukeScratch: Mutable<BowHeresyFxVisual['skyNuke']> = { active: false, nocked: false, x: 0, y: 0, tailX: 0, tailY: 0, angleRad: 0, progress: 0, posProgress: 0, isHanging: false, summonProgress: 0, glintActive: false, glintProgress: 0, echo1X: 0, echo1Y: 0, echo2X: 0, echo2Y: 0 };
  private readonly craterScratch: Mutable<BowHeresyFxVisual['crater']> = { active: false, x: 0, floorY: ARENA_FLOOR_Y, blastProgress: 1, craterProgress: 1, radiusScale: 1 };
  private readonly fxScratch: Mutable<BowHeresyFxVisual>;

  private hoverPlan: BowHeresyHoverPlan | null = null; private defPlan: BowHeresyDefenderSkidPlan | null = null;
  private activeClipRunning = false; private lastElapsedMs = 0; private bowReleaseElapsedMs = -1; private bowReleaseDraw = 0;
  private leapDustFired = false; private landDustFired = false; private backhopDustFired = false; private homeDustFired = false; private heroLegActive = false;
  private leapSparkAccumMs = 0; private glintPullAccumMs = 0; private nextTickCursor = 0;
  private rainSplitCenterX = 300; private rainSplitCenterY = 72; private firstRainContactOccurred = false; private lastRainImpactMs = -999;
  private nukeLaunched = false; private nukeStartX = 0; private nukeStartY = 0;
  private nukeTargetX = 0; private nukeTargetY = 0; private nukeAngleRad = 0.56;
  private lastNockedTipX = 0; private lastNockedTipY = 0; private hasLastNockedTip = false;
  private blastElapsedMs = -1; private craterElapsedMs = -1;
  private hit2SnapActive = false; private hit2SnapElapsedMs = 0; private hit2TargetOffsetPx = 0; private rainTargetOffsetPx = 0; private lastBackpedalStepIdx = -1;
  private defSkidActive = false; private defSkidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid'; private defSkidElapsedMs = 0;
  private defSkidStartX = 0; private defSkidLethal = false; private defBounceDustFired = false; private defDustAccumMs = 0; private defStartPose: JointPose | null = null;

  constructor() {
    const slots: ArrowPoolSlot[] = [];
    for (let i = 0; i < TOTAL_ARROW_SLOTS; i += 1) {
      const kind: 'prefix' | 'skyward' | 'rain' = i < 2 ? 'prefix' : i < 5 ? 'skyward' : 'rain';
      slots.push({ active: false, launched: false, arrived: false, hitsBody: true, launchAbsMs: 0, elapsedMs: 0, startX: 0, startY: 0, ctrlX: 0, ctrlY: 0, targetX: 0, targetY: 0, flightMs: 210, params: null, sample: { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, motionBlurStreakPx: 0, arrived: false }, visual: { active: false, kind, x: 0, y: 0, angleRad: 0, lengthPx: kind === 'rain' ? 11.5 : 15, alpha: 1, progress: 0 } });
    }
    this.arrowSlots = slots;
    const ticks: GroundTickSlot[] = [];
    for (let i = 0; i < GROUND_TICK_SLOTS; i += 1) ticks.push({ active: false, elapsedMs: 0, durationMs: 155, visual: { active: false, x: 0, y: ARENA_FLOOR_Y, angleRad: 1.2, alpha: 1 } });
    this.tickSlots = ticks;
    this.fxScratch = { active: false, weaponVisual: null, nockedArrowActive: false, nockedTipX: 0, nockedTipY: 0, nockedAngleRad: 0, nockedLengthPx: 15, nockedSummonProgress: 0, arrows: this.activeArrowsScratch, groundTicks: this.activeTicksScratch, leapWake: this.leapWakeScratch, skyNuke: this.skyNukeScratch, crater: this.craterScratch, tier: 'heresy', simTimeMs: 0, seed: 0xb008 };
  }

  reset(): void {
    this.hoverPlan = null; this.defPlan = null; this.activeClipRunning = false; this.lastElapsedMs = 0; this.bowReleaseElapsedMs = -1; this.bowReleaseDraw = 0;
    this.leapDustFired = false; this.landDustFired = false; this.backhopDustFired = false; this.homeDustFired = false; this.heroLegActive = false;
    this.leapSparkAccumMs = 0; this.glintPullAccumMs = 0; this.nextTickCursor = 0;
    this.rainSplitCenterX = 300; this.rainSplitCenterY = 72; this.firstRainContactOccurred = false; this.lastRainImpactMs = -999;
    this.nukeLaunched = false; this.hasLastNockedTip = false; this.blastElapsedMs = -1; this.craterElapsedMs = -1;
    this.hit2SnapActive = false; this.hit2SnapElapsedMs = 0; this.hit2TargetOffsetPx = 0; this.rainTargetOffsetPx = 0; this.lastBackpedalStepIdx = -1;
    this.defSkidActive = false; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0; this.defSkidStartX = 0; this.defSkidLethal = false; this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    for (let i = 0; i < TOTAL_ARROW_SLOTS; i += 1) { const s = this.arrowSlots[i]!; s.active = false; s.launched = false; s.arrived = false; s.hitsBody = true; s.launchAbsMs = 0; s.elapsedMs = 0; s.params = null; s.visual.active = false; }
    for (let i = 0; i < GROUND_TICK_SLOTS; i += 1) { const gt = this.tickSlots[i]!; gt.active = false; gt.elapsedMs = 0; gt.visual.active = false; }
    this.activeArrowsScratch.length = 0; this.activeTicksScratch.length = 0; this.cueVisualScratch.active = false; this.leapWakeScratch.active = false;
    this.skyNukeScratch.active = false; this.craterScratch.active = false; this.fxScratch.active = false; this.fxScratch.weaponVisual = null; this.fxScratch.nockedArrowActive = false;
  }

  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }
  getActiveBowHeresyFx(attackerRig?: SkeletonRig, defenderRig?: SkeletonRig): BowHeresyFxVisual | null {
    if (!this.activeClipRunning && !this.fxScratch.active) return null;
    if (attackerRig && defenderRig && this.activeClipRunning) this.syncLiveBowWeaponVisual(attackerRig, defenderRig);
    return this.fxScratch.active ? this.fxScratch : null;
  }

  private ensureDefenderTargets(arch: SkeletonArchetypeId, defenderHomeX: number, lanePreset: LanePreset): void {
    if (this.rainTargetOffsetPx > 0) return;
    const avail = computeAvailableRunwayPx(defenderHomeX, getArenaRightBound(lanePreset), ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx, 1);
    this.hit2TargetOffsetPx = Math.min(avail, lanePreset === 'portrait' ? BOW_HERESY_HIT2_SNAP_PORTRAIT_PX[arch] : BOW_HERESY_HIT2_SNAP_DESKTOP_PX[arch]);
    this.rainTargetOffsetPx = Math.min(avail, lanePreset === 'portrait' ? BOW_HERESY_RAIN_PUSH_PORTRAIT_PX[arch] : BOW_HERESY_RAIN_PUSH_DESKTOP_PX[arch]);
  }

  private computeLiveBowAim(t: number, gripX: number, gripY: number, defenderRig: SkeletonRig, facing: 1 | -1): number {
    const defHb = defenderRig.getSockets().hurtbox;
    if (t >= BOW_HERESY_TRISHOT_DRAW_START_MS - 60 && t < BOW_HERESY_CROUCH_START_MS) {
      const upU = t < BOW_HERESY_TRISHOT_DRAW_START_MS + 160 ? smoothstep01((t - (BOW_HERESY_TRISHOT_DRAW_START_MS - 60)) / 220) : t > BOW_HERESY_TRISHOT_RELEASE_MS + 160 ? 1 - smoothstep01((t - (BOW_HERESY_TRISHOT_RELEASE_MS + 160)) / 260) : 1;
      const baseAim = Math.atan2(defHb.centerY - gripY, Math.max(12, (defHb.centerX - gripX) * facing));
      const local = baseAim + (-1.08 - baseAim) * upU;
      return facing === 1 ? local : Math.PI - local;
    }
    if (t >= BOW_HERESY_HOVER_START_MS - 60 && t < BOW_HERESY_DROP_START_MS + 60) {
      const raw = Math.atan2(Math.min(ARENA_FLOOR_Y - 8, defHb.centerY + 3) - gripY, Math.max(12, (defHb.centerX - gripX) * facing));
      const local = raw < 0.46 ? 0.46 : raw > 0.74 ? 0.74 : raw;
      return facing === 1 ? local : Math.PI - local;
    }
    const raw = Math.atan2(defHb.centerY - gripY, Math.max(12, (defHb.centerX - gripX) * facing));
    const local = raw < -0.55 ? -0.55 : raw > 0.35 ? 0.35 : raw;
    return facing === 1 ? local : Math.PI - local;
  }

  private evaluateDrawWindow(t: number): { draw: number; summon: number; nocked: boolean; isSkyNuke: boolean } {
    if (t >= 165 && t < BOW_HERESY_ARROW1_LAUNCH_MS) return { draw: 0.92, summon: clamp01((t - 165) / BOW_SUMMON_CONDENSE_MS), nocked: true, isSkyNuke: false };
    if (t >= 675 && t < BOW_HERESY_ARROW2_LAUNCH_MS) return { draw: 0.94, summon: clamp01((t - 675) / BOW_SUMMON_CONDENSE_MS), nocked: true, isSkyNuke: false };
    if (t >= BOW_HERESY_TRISHOT_DRAW_START_MS + 40 && t < BOW_HERESY_TRISHOT_RELEASE_MS) return { draw: 0.98, summon: clamp01((t - (BOW_HERESY_TRISHOT_DRAW_START_MS + 40)) / BOW_SUMMON_CONDENSE_MS), nocked: true, isSkyNuke: false };
    if (t >= BOW_HERESY_OVERDRAW_START_MS && t < BOW_HERESY_NUKE_RELEASE_MS) return { draw: 1.0, summon: clamp01((t - BOW_HERESY_OVERDRAW_START_MS) / BOW_SUMMON_CONDENSE_MS), nocked: true, isSkyNuke: true };
    return { draw: 0, summon: 0, nocked: false, isSkyNuke: false };
  }

  private syncLiveBowWeaponVisual(attackerRig: SkeletonRig, defenderRig: SkeletonRig): void {
    const t = this.lastElapsedMs; const sockets = attackerRig.getSockets();
    const gripX = sockets.hand_off.x; const gripY = sockets.hand_off.y; const handMainX = sockets.hand_main.x; const handMainY = sockets.hand_main.y;
    const bowWorldAim = this.computeLiveBowAim(t, gripX, gripY, defenderRig, attackerRig.getFacing());
    const cosA = Math.cos(bowWorldAim); const sinA = Math.sin(bowWorldAim);
    const pullBehind = (gripX - cosA * BOW_BRACE_OFFSET_PX - handMainX) * cosA + (gripY - sinA * BOW_BRACE_OFFSET_PX - handMainY) * sinA;
    const env = this.evaluateDrawWindow(t); const drawPx = env.draw > 0.01 && pullBehind > 0 ? pullBehind : 0;
    const liveDraw = env.draw > 0.01 ? Math.min(env.draw, clamp01(drawPx / 14.5)) : 0;
    if (this.bowReleaseElapsedMs >= 0) sampleBowStringRelease(this.bowReleaseElapsedMs, this.bowReleaseDraw, false, this.releaseScratch);
    else { this.releaseScratch.active = false; this.releaseScratch.standingWaveOffsetPx = 0; this.releaseScratch.envelopePx = 0; }
    solveBowTensionState({ gripX, gripY, aimAngleRad: bowWorldAim, draw: liveDraw, handMainX, handMainY, halfSpanPx: BOW_HALF_SPAN_PX, kBowPx: BOW_LIMB_FLEX_K_PX, braceOffsetPx: BOW_BRACE_OFFSET_PX }, this.tensionScratch);
    const wv = this.weaponVisualScratch;
    wv.gripX = gripX; wv.gripY = gripY; wv.handMainX = handMainX; wv.handMainY = handMainY; wv.aimAngleRad = bowWorldAim; wv.draw = this.tensionScratch.drawClamped;
    wv.drawPx = drawPx; wv.stringHooked = liveDraw > 0.02; wv.limbFlexPx = this.tensionScratch.limbFlexPx; wv.upperTipX = this.tensionScratch.upperTipX; wv.upperTipY = this.tensionScratch.upperTipY;
    wv.lowerTipX = this.tensionScratch.lowerTipX; wv.lowerTipY = this.tensionScratch.lowerTipY; wv.nockX = this.tensionScratch.nockX; wv.nockY = this.tensionScratch.nockY;
    wv.releaseActive = this.releaseScratch.active; wv.releaseWaveOffsetPx = this.releaseScratch.standingWaveOffsetPx; wv.releaseEnvelopePx = this.releaseScratch.envelopePx;
    wv.isSnapped = false; wv.nockedArrowVisible = false; wv.summonProgress = env.summon; wv.isCritOverdrive = true; wv.isHeavyCritArrow = env.isSkyNuke; wv.broadheadGlintProgress = 0;
    this.fxScratch.weaponVisual = wv;
    if (env.isSkyNuke && liveDraw > 0.04 && !this.nukeLaunched) {
      const dx = gripX - wv.nockX; const dy = gripY - wv.nockY; const d = Math.hypot(dx, dy);
      const shaftAng = d > 2 ? Math.atan2(dy, dx) : bowWorldAim;
      const len = Math.max(d + 8.0, 18 * BOW_HERESY_NUKE_ARROW_SCALE);
      const sn = this.skyNukeScratch;
      sn.active = true; sn.nocked = true; sn.isHanging = false; sn.tailX = wv.nockX; sn.tailY = wv.nockY;
      sn.x = wv.nockX + Math.cos(shaftAng) * len; sn.y = wv.nockY + Math.sin(shaftAng) * len; sn.angleRad = shaftAng;
      this.lastNockedTipX = sn.x; this.lastNockedTipY = sn.y; this.hasLastNockedTip = true;
      sn.progress = 0; sn.posProgress = 0; sn.summonProgress = env.summon; sn.glintActive = t >= BOW_HERESY_GLINT_START_MS && t < BOW_HERESY_GLINT_END_MS;
      sn.glintProgress = sn.glintActive ? clamp01((t - BOW_HERESY_GLINT_START_MS) / (BOW_HERESY_GLINT_END_MS - BOW_HERESY_GLINT_START_MS)) : 0;
      this.fxScratch.nockedArrowActive = false;
    } else if (env.nocked && !env.isSkyNuke && liveDraw > 0.04) {
      const dx = gripX - wv.nockX; const dy = gripY - wv.nockY; const d = Math.hypot(dx, dy);
      const arrowAng = d > 1.5 ? Math.atan2(dy, dx) : bowWorldAim; const len = Math.max(d + 4.5, 15.5);
      this.fxScratch.nockedArrowActive = true; this.fxScratch.nockedTipX = wv.nockX + Math.cos(arrowAng) * len; this.fxScratch.nockedTipY = wv.nockY + Math.sin(arrowAng) * len;
      this.fxScratch.nockedAngleRad = arrowAng; this.fxScratch.nockedLengthPx = len; this.fxScratch.nockedSummonProgress = env.summon;
      if (!this.nukeLaunched) this.skyNukeScratch.active = false;
    } else { this.fxScratch.nockedArrowActive = false; if (!this.nukeLaunched) this.skyNukeScratch.active = false; }
    this.fxScratch.active = true;
  }

  onHitGate(input: BowHeresyHitGateInput): boolean {
    if (input.clipId !== 'bow_heresy_crit') return false;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    const defHb = input.defenderRig.getSockets().hurtbox; const defArch = input.defenderRig.getArchetypeId();
    if (input.hitIndex === 0) { spawnArrowImpactSparks(input.pools, input.rng, defHb.centerX, defHb.centerY - 2, hTier, 6); return false; }
    if (input.hitIndex === 1) {
      clearFlinchTracker(input.defenderFlinch); spawnArrowImpactSparks(input.pools, input.rng, defHb.centerX, input.defenderRig.getSockets().head.y, hTier, 8);
      this.ensureDefenderTargets(defArch, input.defenderHomeX, input.lanePreset); this.hit2SnapActive = true; this.hit2SnapElapsedMs = 0;
      input.defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'flinch2', input.idleIdx), 0);
      spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, 4, '#9b93a8'); return true;
    }
    if (input.hitIndex === 2) {
      clearFlinchTracker(input.defenderFlinch); this.firstRainContactOccurred = true; this.lastRainImpactMs = this.lastElapsedMs;
      spawnArrowImpactSparks(input.pools, input.rng, defHb.centerX, defHb.centerY, hTier, 10);
      spawnGroundDustFx(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, 6, '#c6d4e1'); return true;
    }
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch); input.defenderCue.active = false; input.defenderCue.visual = null; this.cueVisualScratch.active = false;
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false; this.skyNukeScratch.active = false;
      const defStartX = input.defenderRig.getRootX(); this.blastElapsedMs = 0; this.craterElapsedMs = 0;
      this.craterScratch.active = true; this.craterScratch.x = defStartX; this.craterScratch.floorY = ARENA_FLOOR_Y; this.craterScratch.blastProgress = 0; this.craterScratch.craterProgress = 0;
      this.craterScratch.radiusScale = defArch === 'ColossalPinnacle' ? 1.35 : defArch === 'HeavyBrute' ? 1.15 : input.lanePreset === 'portrait' ? 0.88 : 1.0;
      this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = BOW_HERESY_HIT4_ABS_MS;
      spawnFloorBurialTwinVDebris(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 'ashlar_stone', false);
      spawnGroundDustFx(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 12, '#c6d4e1');
      if (!ARCHETYPE_SPECS[defArch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, hTier, 7);
      this.defPlan = computeBowHeresyDefenderSkidPlan({ archetype: defArch, lanePreset: input.lanePreset, startX: defStartX, defenderWeapon: input.defenderWeapon });
      this.defSkidActive = true; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0; this.defSkidStartX = defStartX; this.defSkidLethal = input.triggerLethalNow;
      this.defBounceDustFired = false; this.defDustAccumMs = 42; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, this.defPlan.totalDistancePx); input.defenderRig.setCollapseProgress(0); return true;
    }
    return false;
  }

  stepLiveAction(input: BowHeresyStepInput): BowHeresyStepResult {
    const out = this.stepScratch; out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false; this.cueVisualScratch.active = false;
    if (input.clipId !== 'bow_heresy_crit') { this.activeClipRunning = false; this.fxScratch.active = false; return out; }
    this.activeClipRunning = true; const t = input.elapsedMs; this.lastElapsedMs = t;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = t;
    if (!this.hoverPlan) this.hoverPlan = computeBowHeresyHoverPlan({ attackerArchetype: input.attackerRig.getArchetypeId(), lanePreset: input.lanePreset });
    if (this.bowReleaseElapsedMs >= 0) { this.bowReleaseElapsedMs += input.simDtMs; if (this.bowReleaseElapsedMs >= 260) this.bowReleaseElapsedMs = -1; }
    this.stepHeroLeapAndLanding(t, input, out); this.stepArrowsAndSkyNuke(t, input, hTier);
    this.stepDefenderChoreography(t, input, hTier); this.stepCraterAndTicks(input.simDtMs); this.syncActivePools();
    return out;
  }

  private setHeroPhaseLeg(rig: SkeletonRig, phase: SkeletonLegOverride['phase'], progress: number, landingEk?: number): void {
    const l = this.heroLegScratch; l.phase = phase; l.phaseProgress = progress; l.landingEk = landingEk;
    l.frontBootLiftPx = undefined; l.rearBootLiftPx = undefined; l.frontBootOffsetDeltaX = undefined; l.rearBootOffsetDeltaX = undefined; l.singleKneeDrop = undefined;
    rig.setLegOverride(l); this.heroLegActive = true;
  }

  private setHeroAerialArcherLegs(rig: SkeletonRig, tuckScale: number): void {
    const l = this.heroLegScratch; l.phase = undefined; l.phaseProgress = undefined; l.landingEk = undefined; l.singleKneeDrop = undefined;
    l.rearBootLiftPx = 9.4 * tuckScale; l.rearBootOffsetDeltaX = -2.2; l.frontBootLiftPx = 0.6; l.frontBootOffsetDeltaX = 4.6 * tuckScale;
    rig.setLegOverride(l); this.heroLegActive = true;
  }

  private stepHeroLeapAndLanding(t: number, input: BowHeresyStepInput, out: BowHeresyStepResult): void {
    const plan = this.hoverPlan!; const rig = input.attackerRig; const arch = rig.getArchetypeId();
    const isFloating = ARCHETYPE_SPECS[arch].isFloating; const hoverX = input.attackerHomeX + plan.hoverOffsetX;
    rig.setFacing(1); out.recoveryStartX = input.attackerHomeX;
    if (t < BOW_HERESY_CROUCH_START_MS) { rig.setRootX(input.attackerHomeX); rig.setAirborneLiftPx(0); out.overrideHeroX = input.attackerHomeX; return; }
    if (t < BOW_HERESY_LEAP_START_MS) {
      rig.setRootX(input.attackerHomeX); rig.setAirborneLiftPx(0); out.overrideHeroX = input.attackerHomeX; this.leapWakeScratch.active = false;
      this.setHeroPhaseLeg(rig, 'crouch_load', clamp01((t - BOW_HERESY_CROUCH_START_MS) / (BOW_HERESY_LEAP_START_MS - BOW_HERESY_CROUCH_START_MS))); return;
    }
    if (t < BOW_HERESY_HOVER_START_MS) {
      const u = clamp01((t - BOW_HERESY_LEAP_START_MS) / (BOW_HERESY_HOVER_START_MS - BOW_HERESY_LEAP_START_MS)); const ease = sampleBowHeresyLeapProgress(u);
      const lift = Math.min(plan.maxSafeLiftPx, plan.hoverLiftPx * ease); const hx = input.attackerHomeX + plan.hoverOffsetX * ease;
      if (!this.leapDustFired) { this.leapDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.attackerHomeX, ARENA_FLOOR_Y, 9, '#c6d4e1'); spawnArrowImpactSparks(input.pools, input.rng, input.attackerHomeX, ARENA_FLOOR_Y - 4, this.fxScratch.tier, 8); }
      rig.setRootX(hx); rig.setAirborneLiftPx(lift); out.overrideHeroX = hx;
      if (u < 0.25) this.setHeroPhaseLeg(rig, 'toe_off', u / 0.25); else this.setHeroAerialArcherLegs(rig, clamp01((u - 0.2) / 0.55));
      const s = rig.getSockets(); const lw = this.leapWakeScratch; const len = Math.max(1, Math.hypot(plan.hoverOffsetX, plan.hoverLiftPx));
      lw.active = true; lw.takeoffX = input.attackerHomeX; lw.takeoffY = ARENA_FLOOR_Y; lw.heroX = hx; lw.liftPx = lift; lw.progress = u;
      lw.headX = s.head.x; lw.headY = s.head.y; lw.torsoX = s.torso.x; lw.torsoY = s.torso.y; lw.footY = ARENA_FLOOR_Y - lift;
      lw.trailDirX = -plan.hoverOffsetX / len; lw.trailDirY = plan.hoverLiftPx / len; this.leapSparkAccumMs += input.simDtMs;
      while (this.leapSparkAccumMs >= 38) { this.leapSparkAccumMs -= 38; spawnArrowImpactSparks(input.pools, input.rng, s.torso.x - 4, s.torso.y + 4, this.fxScratch.tier, 2); }
      return;
    }
    this.leapWakeScratch.active = false;
    if (t < BOW_HERESY_NUKE_RELEASE_MS) {
      const lift = Math.min(plan.maxSafeLiftPx, plan.hoverLiftPx + Math.sin((t - BOW_HERESY_HOVER_START_MS) * 0.01) * 1.2);
      rig.setRootX(hoverX); rig.setAirborneLiftPx(lift); this.setHeroAerialArcherLegs(rig, 1.0); out.overrideHeroX = hoverX;
      if (t >= BOW_HERESY_GLINT_START_MS && t < BOW_HERESY_GLINT_END_MS) {
        this.glintPullAccumMs += input.simDtMs;
        while (this.glintPullAccumMs >= 38) { this.glintPullAccumMs -= 38; const h = rig.getSockets().hand_off; spawnAirPullParticle(input.pools, input.rng, h.x + 8, h.y + 5, this.fxScratch.tier); }
      }
      return;
    }
    if (t < BOW_HERESY_DROP_START_MS) {
      rig.setRootX(hoverX); rig.setAirborneLiftPx(Math.min(plan.maxSafeLiftPx, plan.hoverLiftPx)); this.setHeroAerialArcherLegs(rig, 0.9); out.overrideHeroX = hoverX; return;
    }
    if (t < BOW_HERESY_LAND_MS) {
      const du = clamp01((t - BOW_HERESY_DROP_START_MS) / (BOW_HERESY_LAND_MS - BOW_HERESY_DROP_START_MS));
      const fallFrac = 0.35 * du + 0.65 * du * du;
      rig.setRootX(hoverX); rig.setAirborneLiftPx(Math.max(0, plan.hoverLiftPx * (1 - fallFrac))); this.setHeroPhaseLeg(rig, 'landing_reach', du); out.overrideHeroX = hoverX; return;
    }
    if (t < BOW_HERESY_COMPRESS_END_MS) {
      rig.setRootX(hoverX); rig.setAirborneLiftPx(0); out.overrideHeroX = hoverX;
      if (!this.landDustFired) { this.landDustFired = true; if (!isFloating) spawnGroundDustFx(input.pools, input.rng, hoverX, ARENA_FLOOR_Y, 8, '#c6d4e1'); }
      const ek = computeLandingKineticEnergy(computeTotalMassKg(arch, 'medium', 'bow'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * Math.max(12, plan.hoverLiftPx)));
      this.setHeroPhaseLeg(rig, 'landing_compress', clamp01((t - BOW_HERESY_LAND_MS) / (BOW_HERESY_COMPRESS_END_MS - BOW_HERESY_LAND_MS)), ek); return;
    }
    if (t < BOW_HERESY_BACKHOP_END_MS) {
      const bu = clamp01((t - BOW_HERESY_BACKHOP_START_MS) / (BOW_HERESY_BACKHOP_END_MS - BOW_HERESY_BACKHOP_START_MS));
      if (!this.backhopDustFired) { this.backhopDustFired = true; if (!isFloating) spawnGroundDustFx(input.pools, input.rng, hoverX, ARENA_FLOOR_Y, 7, '#c6d4e1'); }
      const hx = hoverX + (input.attackerHomeX - hoverX) * (1 - Math.pow(1 - bu, 2.2));
      const hopPeak = input.lanePreset === 'portrait' ? 10 : 14;
      rig.setRootX(hx); rig.setAirborneLiftPx(Math.sin(bu * Math.PI) * hopPeak); out.overrideHeroX = hx;
      if (bu < 0.22) this.setHeroPhaseLeg(rig, 'toe_off', bu / 0.22);
      else if (bu < 0.74) this.setHeroPhaseLeg(rig, 'air_tuck', (bu - 0.22) / 0.52);
      else this.setHeroPhaseLeg(rig, 'landing_reach', (bu - 0.74) / 0.26);
      return;
    }
    rig.setRootX(input.attackerHomeX); rig.setAirborneLiftPx(0); out.overrideHeroX = input.attackerHomeX; out.returnedHome = true;
    if (!this.homeDustFired) { this.homeDustFired = true; if (!isFloating) spawnGroundDustFx(input.pools, input.rng, input.attackerHomeX, ARENA_FLOOR_Y, 7, '#9b93a8'); }
    if (t < BOW_HERESY_HOME_COMPRESS_END_MS) {
      const ek = computeLandingKineticEnergy(computeTotalMassKg(arch, 'medium', 'bow'), 120);
      this.setHeroPhaseLeg(rig, 'landing_compress', clamp01((t - BOW_HERESY_BACKHOP_END_MS) / (BOW_HERESY_HOME_COMPRESS_END_MS - BOW_HERESY_BACKHOP_END_MS)), ek);
    } else if (this.heroLegActive) { this.heroLegActive = false; rig.setLegOverride(null); }
  }

  private stepArrowsAndSkyNuke(t: number, input: BowHeresyStepInput, hTier: HeresyVisualTier): void {
    const atkGrip = input.attackerRig.getSockets().hand_off; const defHb = input.defenderRig.getSockets().hurtbox;
    const safeCeil = getSafeCeilingY(input.lanePreset); const isPortrait = input.lanePreset === 'portrait';
    const pLaunch: readonly [number, number] = [BOW_HERESY_ARROW1_LAUNCH_MS, BOW_HERESY_ARROW2_LAUNCH_MS];
    const pHits: readonly [number, number] = [BOW_HERESY_HIT1_ABS_MS, BOW_HERESY_HIT2_ABS_MS];
    for (let i = 0; i < 2; i += 1) {
      const s = this.arrowSlots[i]!;
      if (!s.launched && t >= pLaunch[i]!) {
        s.launched = true; s.active = true; s.arrived = false; s.launchAbsMs = pLaunch[i]!; s.flightMs = pHits[i]! - pLaunch[i]!;
        this.bowReleaseElapsedMs = 0; this.bowReleaseDraw = 0.92;
        s.params = solveBallisticProjectileParams({ startX: atkGrip.x + 5, startY: atkGrip.y, targetX: defHb.centerX, targetY: i === 0 ? defHb.centerY - 2 : input.defenderRig.getSockets().head.y + 1, flightMs: s.flightMs, mode: 'tangent', arcHeightPx: 6, floorY: ARENA_FLOOR_Y });
      }
    }
    if (!this.arrowSlots[2]!.launched && t >= BOW_HERESY_TRISHOT_RELEASE_MS) {
      this.bowReleaseElapsedMs = 0; this.bowReleaseDraw = 0.98;
      this.ensureDefenderTargets(input.defenderRig.getArchetypeId(), input.defenderHomeX, input.lanePreset);
      const midRainDefX = input.defenderHomeX + (this.hit2TargetOffsetPx + this.rainTargetOffsetPx) * 0.5;
      const splitCenterX = isPortrait ? Math.max(atkGrip.x + 48, midRainDefX - 18) : Math.max(atkGrip.x + 135, midRainDefX - 28);
      const splitCenterY = safeCeil + (isPortrait ? 32 : 28);
      this.rainSplitCenterX = splitCenterX; this.rainSplitCenterY = splitCenterY;
      const spreadX = isPortrait ? 12 : 22;
      for (let k = 0; k < 3; k += 1) {
        const s = this.arrowSlots[2 + k]!; s.launched = true; s.active = true; s.arrived = false; s.launchAbsMs = BOW_HERESY_TRISHOT_RELEASE_MS;
        s.startX = atkGrip.x + 4; s.startY = atkGrip.y - 4; s.targetX = splitCenterX + (k - 1) * spreadX; s.targetY = splitCenterY + (k - 1) * 2.5;
        const ctrlY = safeCeil - (isPortrait ? 18 : 42);
        const targetTan = Math.tan(1.08 - (k - 1) * 0.045);
        const idealCtrlX = s.startX + (s.startY - ctrlY) / targetTan;
        s.ctrlX = isPortrait ? Math.min(s.targetX - 10, s.startX + 34 + (k - 1) * 4) : Math.min(s.targetX - 38, idealCtrlX);
        s.ctrlY = ctrlY; s.flightMs = BOW_HERESY_RAIN_SPLIT_MS - BOW_HERESY_TRISHOT_RELEASE_MS;
      }
    }
    this.ensureDefenderTargets(input.defenderRig.getArchetypeId(), input.defenderHomeX, input.lanePreset);
    const fanCenterX = input.defenderHomeX + (this.hit2TargetOffsetPx + this.rainTargetOffsetPx) * 0.5;
    const defHalfW = ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()].hurtboxHalfWidthPx;
    const aheadSpan = isPortrait ? 22 : 48; const behindSpan = isPortrait ? 26 : 56;
    const minFanX = input.attackerHomeX + (isPortrait ? 52 : 95); const rightBound = getArenaRightBound(input.lanePreset) - 8;
    const apexJitterSpan = isPortrait ? 7 : 14;
    for (let i = 0; i < RAIN_SCHEDULE.length; i += 1) {
      const e = RAIN_SCHEDULE[i]!; const s = this.arrowSlots[5 + i]!;
      if (!s.launched && t >= e.launchMs) {
        s.launched = true; s.active = true; s.arrived = false; s.hitsBody = e.hitsBody; s.launchAbsMs = e.launchMs; s.flightMs = e.flightMs;
        if (i === 0) {
          s.targetX = defHb.centerX; s.targetY = Math.min(ARENA_FLOOR_Y - 6, defHb.centerY);
          s.startX = this.rainSplitCenterX; s.startY = this.rainSplitCenterY;
        } else {
          const apexOffX = (((i * 7) % 5) - 2) * (apexJitterSpan * 0.5);
          const apexOffY = (((i * 3) % 3) - 1) * 3.5;
          s.startX = this.rainSplitCenterX + apexOffX; s.startY = this.rainSplitCenterY + apexOffY;
          if (e.hitsBody) {
            s.targetX = Math.min(rightBound, defHb.centerX + (e.laneFrac / 0.18) * Math.min(9.5, defHalfW * 0.78));
            s.targetY = Math.min(ARENA_FLOOR_Y - 6, defHb.centerY + ((i % 3) - 1) * 5.5);
          } else {
            const rawX = e.laneFrac < 0 ? fanCenterX + e.laneFrac * aheadSpan : fanCenterX + e.laneFrac * behindSpan;
            s.targetX = Math.max(minFanX, Math.min(rightBound, rawX)); s.targetY = ARENA_FLOOR_Y - 1;
          }
        }
      }
    }
    for (let i = 0; i < TOTAL_ARROW_SLOTS; i += 1) {
      const s = this.arrowSlots[i]!; if (!s.active) continue;
      s.elapsedMs = Math.max(0, t - s.launchAbsMs); let reached = false;
      if (s.visual.kind === 'prefix' && s.params) {
        sampleBallisticProjectile(s.params, s.elapsedMs, s.sample); s.visual.x = s.sample.x; s.visual.y = Math.max(safeCeil + 2, Math.min(ARENA_FLOOR_Y - 1, s.sample.y));
        s.visual.angleRad = s.sample.angleRad; s.visual.progress = s.sample.progress; reached = s.sample.arrived;
      } else if (s.visual.kind === 'skyward') {
        const u = clamp01(s.elapsedMs / Math.max(1, s.flightMs)); const om = 1 - u;
        const bx = om * om * s.startX + 2 * om * u * s.ctrlX + u * u * s.targetX;
        const by = om * om * s.startY + 2 * om * u * s.ctrlY + u * u * s.targetY;
        const tx = 2 * om * (s.ctrlX - s.startX) + 2 * u * (s.targetX - s.ctrlX);
        const ty = 2 * om * (s.ctrlY - s.startY) + 2 * u * (s.targetY - s.ctrlY);
        s.visual.x = bx; s.visual.y = Math.max(safeCeil + 4, by);
        s.visual.angleRad = Math.atan2(ty, tx); s.visual.progress = u; reached = u >= 1;
      } else {
        const u = clamp01(s.elapsedMs / Math.max(1, s.flightMs)); const diveU = 0.72 * u + 0.28 * u * u;
        s.visual.x = s.startX + (s.targetX - s.startX) * diveU; s.visual.y = Math.max(safeCeil + 2, Math.min(ARENA_FLOOR_Y - 1, s.startY + (s.targetY - s.startY) * diveU));
        s.visual.angleRad = Math.atan2(s.targetY - s.startY, s.targetX - s.startX); s.visual.progress = u; reached = u >= 1;
      }
      s.visual.active = true; s.visual.alpha = 1;
      if (reached && !s.arrived) {
        s.arrived = true; spawnArrowImpactSparks(input.pools, input.rng, s.visual.x, s.visual.y, hTier, s.visual.kind === 'skyward' ? 6 : 3);
        if (s.visual.kind === 'rain') {
          if (s.hitsBody) { this.firstRainContactOccurred = true; this.lastRainImpactMs = t; }
          else if (s.visual.y >= ARENA_FLOOR_Y - 4) {
            const gt = this.tickSlots[this.nextTickCursor++ % GROUND_TICK_SLOTS]!;
            gt.active = true; gt.elapsedMs = 0; gt.visual.active = true; gt.visual.x = s.visual.x; gt.visual.y = ARENA_FLOOR_Y; gt.visual.angleRad = s.visual.angleRad; gt.visual.alpha = 1;
            if ((this.nextTickCursor & 1) === 0) spawnGroundDustFx(input.pools, input.rng, s.visual.x, ARENA_FLOOR_Y, 2, '#c6d4e1');
          }
        }
      }
      if (reached && (s.visual.kind !== 'rain' || i !== 5 || s.elapsedMs > s.flightMs + 16)) { s.active = false; s.visual.active = false; }
    }
    if (!this.nukeLaunched && t >= BOW_HERESY_NUKE_RELEASE_MS) {
      this.nukeLaunched = true; this.bowReleaseElapsedMs = 0; this.bowReleaseDraw = 1.0;
      const tgtY = Math.min(ARENA_FLOOR_Y - 8, defHb.centerY + 3); const roughAng = Math.atan2(tgtY - atkGrip.y, Math.max(12, defHb.centerX - atkGrip.x));
      this.nukeStartX = this.hasLastNockedTip ? this.lastNockedTipX : atkGrip.x + Math.cos(roughAng) * 14;
      this.nukeStartY = this.hasLastNockedTip ? this.lastNockedTipY : atkGrip.y + Math.sin(roughAng) * 14;
      this.nukeTargetX = defHb.centerX; this.nukeTargetY = tgtY; this.nukeAngleRad = Math.atan2(this.nukeTargetY - this.nukeStartY, Math.max(12, this.nukeTargetX - this.nukeStartX));
    }
    if (this.nukeLaunched && t < BOW_HERESY_HIT4_ABS_MS) {
      const u = clamp01((t - BOW_HERESY_NUKE_RELEASE_MS) / Math.max(1, BOW_HERESY_NUKE_FLIGHT_MS));
      const curve = sampleBowHeresyNukeCurve(u); const nx = this.nukeStartX + (this.nukeTargetX - this.nukeStartX) * curve.posU; const ny = this.nukeStartY + (this.nukeTargetY - this.nukeStartY) * curve.posU;
      const cosA = Math.cos(this.nukeAngleRad); const sinA = Math.sin(this.nukeAngleRad); const sn = this.skyNukeScratch;
      sn.active = true; sn.nocked = false; sn.x = nx; sn.y = ny; sn.tailX = nx - cosA * 28; sn.tailY = ny - sinA * 28;
      sn.angleRad = this.nukeAngleRad; sn.progress = u; sn.posProgress = curve.posU; sn.isHanging = false;
      sn.glintActive = false; sn.glintProgress = 0; sn.echo1X = nx; sn.echo1Y = ny; sn.echo2X = nx; sn.echo2Y = ny;
    }
  }

  private stepDefenderChoreography(t: number, input: BowHeresyStepInput, hTier: HeresyVisualTier): void {
    const rig = input.defenderRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    const adapter = arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
    if (this.defSkidActive && this.defPlan) { this.stepDefenderBlastSkid(input, hTier); return; }
    if (this.hit2SnapActive && t >= BOW_HERESY_HIT2_ABS_MS && (!this.firstRainContactOccurred || t < BOW_HERESY_RAIN_FIRST_LAND_MS)) {
      this.hit2SnapElapsedMs += input.simDtMs; rig.setRootX(input.defenderHomeX + this.hit2TargetOffsetPx * smoothstep01(clamp01(this.hit2SnapElapsedMs / 190)));
      rig.setIKOverride(null); rig.setLegOverride(null);
      const stand = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx); const daze = evaluateDefenderReactionPose(arch, 'flinch2', input.idleIdx);
      rig.setCustomPose(lerpJointPoseRaw(daze, stand, clamp01((t - (BOW_HERESY_HIT2_ABS_MS + 200)) / 420) * 0.72, arch), 0); return;
    }
    if (this.firstRainContactOccurred && t >= BOW_HERESY_RAIN_FIRST_LAND_MS && t < BOW_HERESY_RAIN_LAST_LAND_MS) {
      this.ensureDefenderTargets(arch, input.defenderHomeX, input.lanePreset); const u = clamp01((t - BOW_HERESY_RAIN_FIRST_LAND_MS) / (BOW_HERESY_RAIN_LAST_LAND_MS - BOW_HERESY_RAIN_FIRST_LAND_MS));
      rig.setRootX(input.defenderHomeX + this.hit2TargetOffsetPx + (this.rainTargetOffsetPx - this.hit2TargetOffsetPx) * smoothstep01(u)); rig.setIKOverride(null);
      if (!spec.isFloating) {
        const stride = solveGroundedStrideLegOverride(arch, -1, u, Math.max(4, Math.abs(this.rainTargetOffsetPx - this.hit2TargetOffsetPx)), this.strideScratch);
        this.defLegScratch.phase = undefined; this.defLegScratch.singleKneeDrop = undefined; this.defLegScratch.frontBootLiftPx = stride.frontBootLiftPx; this.defLegScratch.rearBootLiftPx = stride.rearBootLiftPx;
        this.defLegScratch.frontBootOffsetDeltaX = stride.frontBootOffsetDeltaX; this.defLegScratch.rearBootOffsetDeltaX = stride.rearBootOffsetDeltaX; rig.setLegOverride(this.defLegScratch);
        if (stride.stepIndex !== this.lastBackpedalStepIdx && stride.stepIndex >= 0) { this.lastBackpedalStepIdx = stride.stepIndex; spawnGroundDustFx(input.pools, input.rng, rig.getRootX(), ARENA_FLOOR_Y, 3, '#9b93a8'); }
      }
      const sinceHit = Math.max(0, t - this.lastRainImpactMs);
      const flinchPulse = sinceHit < 110 ? Math.pow(1 - sinceHit / 110, 1.25) : 0;
      const base = evaluateDefenderReactionPose(arch, flinchPulse > 0.45 ? 'flinch2' : 'flinch1', input.idleIdx);
      rig.setCustomPose(clampJointPose({ ...base, pelvisDropPx: base.pelvisDropPx + (arch === 'ColossalPinnacle' ? 1.8 : 2.6) * flinchPulse, torsoLeanRad: -0.14 - 0.1 * flinchPulse, headNodRad: -0.06 + 0.16 * flinchPulse, frontShoulderRad: 0.72 + 0.44 * flinchPulse, frontElbowFlexRad: 1.08, backShoulderRad: 0.62 + 0.36 * flinchPulse, backElbowFlexRad: 1.15, clothSwayBias: 2.3 }, spec), 0);
      const s = rig.getSockets(); const cv = this.cueVisualScratch; cv.active = true; cv.kind = 'panic_backpedal'; cv.archetypeAdapter = adapter; cv.guardBroken = false; cv.normalizedT = u;
      cv.emitsRawSparks = false; cv.emitsCrackingWardPane = false; cv.emitsSilverDome = false; cv.emitsSilverGhosts = false; cv.contactX = s.torso.x; cv.contactY = s.torso.y; cv.tremorPx = 0.85 * flinchPulse; return;
    }
    if (t >= BOW_HERESY_RAIN_LAST_LAND_MS && t < BOW_HERESY_HIT4_ABS_MS) {
      this.ensureDefenderTargets(arch, input.defenderHomeX, input.lanePreset); const u = clamp01((t - BOW_HERESY_RAIN_LAST_LAND_MS) / (BOW_HERESY_HIT4_ABS_MS - BOW_HERESY_RAIN_LAST_LAND_MS));
      rig.setRootX(input.defenderHomeX + this.rainTargetOffsetPx); rig.setIKOverride(null);
      if (arch === 'ColossalPinnacle') {
        this.defLegScratch.phase = undefined; this.defLegScratch.frontBootLiftPx = 0; this.defLegScratch.rearBootLiftPx = 0; this.defLegScratch.frontBootOffsetDeltaX = 0; this.defLegScratch.rearBootOffsetDeltaX = 0;
        this.defLegScratch.singleKneeDrop = 0.72 * smoothstep01(Math.min(1, u * 2.5)); rig.setLegOverride(this.defLegScratch);
      } else rig.setLegOverride(null);
      const base = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx); const bU = smoothstep01(Math.min(1, u * 2.4));
      rig.setCustomPose(clampJointPose({ ...base, pelvisDropPx: base.pelvisDropPx + (arch === 'ColossalPinnacle' ? 6.5 : 2.6) * bU, torsoLeanRad: -0.15 * bU, headNodRad: -0.36 * bU, frontShoulderRad: 1.78 * bU + base.frontShoulderRad * (1 - bU), frontElbowFlexRad: 0.88, backShoulderRad: 1.66 * bU + base.backShoulderRad * (1 - bU), backElbowFlexRad: 0.94, clothSwayBias: 2.0 }, spec), 0);
      const s = rig.getSockets(); const cv = this.cueVisualScratch; cv.active = true; cv.kind = 'desperate_guard_break'; cv.archetypeAdapter = adapter; cv.guardBroken = false; cv.normalizedT = u;
      cv.emitsRawSparks = false; cv.emitsCrackingWardPane = arch === 'FloatingCaster'; cv.emitsSilverDome = false; cv.emitsSilverGhosts = false; cv.contactX = s.head.x; cv.contactY = s.head.y - 6; cv.tremorPx = 0;
    }
  }

  private stepDefenderBlastSkid(input: BowHeresyStepInput, hTier: HeresyVisualTier): void {
    const plan = this.defPlan!; const arch = input.defenderRig.getArchetypeId(); const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.defSkidElapsedMs += input.simDtMs;
    if (this.defSkidPhase === 'skip_skid') {
      const sample = sampleBowHeresySkipSkid(plan, this.defSkidElapsedMs, this.skipScratch); const curX = this.defSkidStartX + sample.offsetX;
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
    const catchU = clamp01(this.defSkidElapsedMs / BOW_HERESY_CATCH_FOOTING_MS); const finalX = this.defSkidStartX + plan.totalDistancePx;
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

  private stepCraterAndTicks(simDtMs: number): void {
    if (this.blastElapsedMs >= 0) { this.blastElapsedMs += simDtMs; const bp = this.blastElapsedMs / BOW_HERESY_BLAST_DURATION_MS; if (bp >= 1) { this.blastElapsedMs = -1; this.craterScratch.blastProgress = 1; } else this.craterScratch.blastProgress = clamp01(bp); }
    if (this.craterElapsedMs >= 0) { this.craterElapsedMs += simDtMs; const cp = this.craterElapsedMs / BOW_HERESY_CRATER_DURATION_MS; if (cp >= 1) { this.craterElapsedMs = -1; this.craterScratch.craterProgress = 1; this.craterScratch.active = false; } else { this.craterScratch.craterProgress = clamp01(cp); this.craterScratch.active = true; } }
    for (let i = 0; i < GROUND_TICK_SLOTS; i += 1) {
      const gt = this.tickSlots[i]!; if (!gt.active) continue;
      gt.elapsedMs += simDtMs; const u = clamp01(gt.elapsedMs / gt.durationMs);
      if (u >= 1) { gt.active = false; gt.visual.active = false; } else gt.visual.alpha = u < 0.4 ? 1 : 1 - (u - 0.4) / 0.6;
    }
  }

  private syncActivePools(): void {
    this.activeArrowsScratch.length = 0;
    for (let i = 0; i < TOTAL_ARROW_SLOTS; i += 1) { const s = this.arrowSlots[i]!; if (s.active) this.activeArrowsScratch.push(s.visual); }
    this.activeTicksScratch.length = 0;
    for (let i = 0; i < GROUND_TICK_SLOTS; i += 1) { const gt = this.tickSlots[i]!; if (gt.active) this.activeTicksScratch.push(gt.visual); }
    this.fxScratch.active = this.activeClipRunning || this.activeArrowsScratch.length > 0 || this.activeTicksScratch.length > 0 || this.leapWakeScratch.active || this.skyNukeScratch.active || this.craterScratch.active;
  }
}
