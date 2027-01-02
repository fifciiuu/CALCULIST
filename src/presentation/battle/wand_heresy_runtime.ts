import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import {
  computeAvailableRunwayPx, computeLandingKineticEnergy,
  computeTotalMassKg, solveCoulombSkidParams,
} from '../physics/kinematics_solver.ts';
import { HEROIC_GRAVITY_PX_S2, RUNWAY_EDGE_MARGIN_PX } from '../physics/physics_types.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { WAND_HERESY_DART1_LAUNCH_MS, WAND_HERESY_DART2_LAUNCH_MS, WAND_HERESY_DART3_LAUNCH_MS, WAND_HERESY_GLINT_END_MS, WAND_HERESY_GLINT_START_MS, WAND_HERESY_HERO_SKID_END_MS, WAND_HERESY_HIT1_ABS_MS, WAND_HERESY_HIT2_ABS_MS, WAND_HERESY_HIT3_ABS_MS, WAND_HERESY_HIT4_ABS_MS, WAND_HERESY_HOP_COMPRESS_END_MS, WAND_HERESY_HOP_LAND_MS, WAND_HERESY_HOP_LAUNCH_MS, WAND_HERESY_HOP_START_MS, WAND_HERESY_RAIL_DURATION_MS, WAND_HERESY_RAIL_END_MS, WAND_HERESY_SMOKE_DURATION_MS, WAND_HERESY_SMOKE_START_MS, WAND_HERESY_VORTEX_START_MS } from '../render/clips/wand_heresy_clip.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS, type CollapseOrientation, type SkeletonArchetypeId,
  type SkeletonLegOverride, type SkeletonRig,
} from '../render/skeletons.ts';
import { getWandMuzzleWorld } from '../render/wand_fx.ts';
import type { WandHeresyDartVisual, WandHeresyFxVisual, WandHeresyRingVisual } from '../render/wand_heresy_fx.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import { type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw, resolveDefenderStandingPose, smoothstep01 } from './defender_recovery.ts';
import { getArenaLeftBound, getArenaRightBound } from './dodge_death.ts';
import { type GreatswordHeresySkidPlan, type GreatswordHeresySkipSample, sampleGreatswordHeresySkipSkid } from './greatsword_heresy_runtime.ts';
import { computeRangedAimAngle } from './ranged_runner.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const WAND_HERESY_HERO_RECOIL_DESKTOP_PX = 12;
export const WAND_HERESY_HERO_RECOIL_PORTRAIT_PX = 8;
export const WAND_HERESY_SKIP_PEAK_DESKTOP_PX = 9;
export const WAND_HERESY_SKIP_PEAK_PORTRAIT_PX = 6.5;
export const WAND_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;
export const WAND_HERESY_CATCH_FOOTING_MS = 220;
export const WAND_HERESY_HOP_PEAK_DESKTOP_PX = 7.5;
export const WAND_HERESY_HOP_PEAK_PORTRAIT_PX = 5.5;
export const WAND_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 62, ClockworkConstruct: 62, FloatingCaster: 62, HeavyBrute: 34, ColossalPinnacle: 16 };
export const WAND_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 28, ClockworkConstruct: 28, FloatingCaster: 28, HeavyBrute: 16, ColossalPinnacle: 8 };
export interface WandHeresyHeroSkidPlan { readonly recoilDistancePx: number; readonly startX: number; readonly endX: number; readonly leftBoundX: number; readonly durationMs: number; }
export type WandHeresyDefenderSkidPlan = GreatswordHeresySkidPlan;
export type WandHeresySkipSample = GreatswordHeresySkipSample;
export const sampleWandHeresySkipSkid = sampleGreatswordHeresySkipSkid;
export interface WandHeresyStepResult { overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean; }
export interface WandHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface WandHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly attackerSwingAngleRad?: number | undefined;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface DartSlot {
  active: boolean; launched: boolean; elapsedMs: number; params: BallisticProjectileParams | null;
  readonly sample: BallisticProjectileSample; readonly visual: Mutable<WandHeresyDartVisual>;
}
interface RingSlot { active: boolean; ageMs: number; readonly visual: Mutable<WandHeresyRingVisual>; }

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const DART_LAUNCH_MS: readonly [number, number, number] = [WAND_HERESY_DART1_LAUNCH_MS, WAND_HERESY_DART2_LAUNCH_MS, WAND_HERESY_DART3_LAUNCH_MS];
const DART_FLIGHT_MS: readonly [number, number, number] = [WAND_HERESY_HIT1_ABS_MS - WAND_HERESY_DART1_LAUNCH_MS, WAND_HERESY_HIT2_ABS_MS - WAND_HERESY_DART2_LAUNCH_MS, WAND_HERESY_HIT3_ABS_MS - WAND_HERESY_DART3_LAUNCH_MS];
const DART_TARGET_OFF_Y = new Float32Array([-5, 4, -1]);
const RING_OFF_X = new Float32Array([-4, 4, 0]);
const RING_OFF_Y = new Float32Array([-5, 4, -1]);
const CONDUCTOR_TRAIL_CAP = 10;
const CONDUCTOR_SWEEP_WINDOWS: readonly (readonly [number, number, number])[] = [
  [220, WAND_HERESY_DART1_LAUNCH_MS + 10, 440],
  [520, WAND_HERESY_DART2_LAUNCH_MS + 10, 740],
  [840, WAND_HERESY_DART3_LAUNCH_MS + 10, 1050],
];

export function computeWandHeresyHeroSkidPlan(input: {
  readonly attackerArchetype: SkeletonArchetypeId; readonly attackerHomeX: number; readonly lanePreset: LanePreset;
}): WandHeresyHeroSkidPlan {
  const leftBoundX = getArenaLeftBound(input.lanePreset) + ARCHETYPE_SPECS[input.attackerArchetype].hurtboxHalfWidthPx + RUNWAY_EDGE_MARGIN_PX;
  const desired = input.lanePreset === 'portrait' ? WAND_HERESY_HERO_RECOIL_PORTRAIT_PX : WAND_HERESY_HERO_RECOIL_DESKTOP_PX;
  const recoilDistancePx = Math.min(Math.max(0, input.attackerHomeX - leftBoundX), desired);
  return { recoilDistancePx, startX: input.attackerHomeX, endX: input.attackerHomeX - recoilDistancePx, leftBoundX, durationMs: WAND_HERESY_HERO_SKID_END_MS - WAND_HERESY_HIT4_ABS_MS };
}

export function computeWandHeresyDefenderSkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): WandHeresyDefenderSkidPlan {
  const arch = input.archetype;
  const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? WAND_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : WAND_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? WAND_HERESY_SKIP_PEAK_PORTRAIT_PX : WAND_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip ? (input.lanePreset === 'portrait' ? 430 : 560) : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 390 : 500) : (input.lanePreset === 'portrait' ? 350 : 440);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({
    archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg),
    tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW,
  });
  return {
    archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx,
    skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? WAND_HERESY_BOUNCE_TRAVEL_FRAC : 0, durationMs, coulombParams,
  };
}

function spawnEclipseVortexPullMote(pools: RenderPools, rng: SeededRng, cx: number, cy: number, tier: HeresyVisualTier): void {
  const ang = rng.next() * Math.PI * 2; const dist = 16 + rng.next() * 14;
  const sx = cx + Math.cos(ang) * dist; const sy = Math.min(ARENA_FLOOR_Y - 2, cy + Math.sin(ang) * dist);
  const lifeMs = 120 + rng.nextInt(0, 55); const sec = lifeMs * 0.001;
  const rimHex = resolveHeresyRimHex(tier); const isVoid = rng.next() > 0.62;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: lifeMs, layer: 'front', shape: isVoid ? 'pixel' : 'spark_line',
    x: sx, y: sy, vx: (cx - sx) / sec, vy: (cy - sy) / sec, sizePx: isVoid ? 2 : 1,
    colorHex: isVoid ? '#08070d' : rng.next() > 0.72 ? '#fff1f2' : rimHex,
    lightColorHex: isVoid ? null : rimHex, lightRadiusPx: isVoid ? 0 : 4, lightIntensity: isVoid ? 0 : 0.34, glowBands: 2,
  });
}

function spawnForwardHeroSkidDust(pools: RenderPools, rng: SeededRng, x: number, tier: HeresyVisualTier): void {
  const rimHex = resolveHeresyRimHex(tier);
  for (let i = 0; i < 4; i += 1) {
    const sp = i === 0;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 175 + rng.nextInt(0, 95), layer: 'back', shape: sp ? 'spark_line' : 'pixel',
      x: x + 2 + rng.next() * 5, y: ARENA_FLOOR_Y - 1 - rng.next() * 2, vx: 26 + rng.next() * 34, vy: -10 - rng.next() * 16,
      gravityPxPerSec2: 140, dragPerSec: 2.3, sizePx: i === 1 ? 2 : 1, colorHex: sp ? rimHex : '#c6d4e1',
      lightColorHex: sp ? rimHex : undefined, lightRadiusPx: sp ? 4 : 0, lightIntensity: sp ? 0.28 : 0, glowBands: 2,
    });
  }
}

export class WandHeresyRuntime {
  private readonly stepScratch: WandHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly skipScratch: WandHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly heroLegScratch: Mutable<SkeletonLegOverride> = { phase: 'crouch_load', phaseProgress: 0, landingEk: undefined };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0 };
  private readonly dartSlots: readonly [DartSlot, DartSlot, DartSlot];
  private readonly ringSlots: readonly [RingSlot, RingSlot, RingSlot];
  private readonly activeDartsScratch: WandHeresyDartVisual[] = [];
  private readonly activeRingsScratch: WandHeresyRingVisual[] = [];
  private readonly conductorTrailXY = new Float32Array(CONDUCTOR_TRAIL_CAP * 2);
  private readonly fxScratch: Mutable<WandHeresyFxVisual>;

  private heroPlan: WandHeresyHeroSkidPlan | null = null; private defPlan: WandHeresyDefenderSkidPlan | null = null;
  private conductorTrailCount = 0; private conductorSweepIdx = -1;
  private vortexPullAccumMs = 0; private railFired = false; private railElapsedMs = -1;
  private heroSkidDustAccumMs = 0; private hopPushDustFired = false; private hopLandDustFired = false; private heroLegActive = false;
  private defSkidActive = false; private defSkidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid';
  private defSkidElapsedMs = 0; private defSkidStartX = 0; private defSkidLethal = false;
  private defBounceDustFired = false; private defDustAccumMs = 0;
  private defStartPose: ReturnType<SkeletonRig['getSolvedFrame']>['pose'] | null = null;

  constructor() {
    const mkDart = (idx: 0 | 1 | 2): DartSlot => ({ active: false, launched: false, elapsedMs: 0, params: null, sample: { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, motionBlurStreakPx: 0, arrived: false }, visual: { tierIndex: idx, x: 0, y: 0, angleRad: 0, progress: 0 } });
    const mkRing = (idx: 0 | 1 | 2): RingSlot => ({ active: false, ageMs: 0, visual: { tierIndex: idx, x: 0, y: 0, pulsePhase: idx * 1.4, intensity: 1 } });
    this.dartSlots = [mkDart(0), mkDart(1), mkDart(2)]; this.ringSlots = [mkRing(0), mkRing(1), mkRing(2)];
    this.fxScratch = {
      active: false, darts: this.activeDartsScratch, rings: this.activeRingsScratch,
      vortexActive: false, vortexX: 0, vortexY: 0, vortexProgress: 0, glintActive: false, glintProgress: 0,
      railActive: false, railStartX: 0, railStartY: 0, railTargetX: 0, railTargetY: 0, railExitX: LOGICAL_ARENA_WIDTH + 120, railExitY: ARENA_FLOOR_Y - 22, railProgress: 0,
      smokeActive: false, smokeX: 0, smokeY: 0, smokeProgress: 0,
      conductorTrailXY: this.conductorTrailXY, conductorTrailCount: 0, conductorTrailAlpha: 0,
      tier: 'heresy', simTimeMs: 0, seed: 0x6a93,
    };
  }

  reset(): void {
    this.heroPlan = null; this.defPlan = null; this.conductorTrailCount = 0; this.conductorSweepIdx = -1;
    this.vortexPullAccumMs = 0; this.railFired = false; this.railElapsedMs = -1;
    this.heroSkidDustAccumMs = 0; this.hopPushDustFired = false; this.hopLandDustFired = false; this.heroLegActive = false;
    this.defSkidActive = false; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0; this.defSkidStartX = 0;
    this.defSkidLethal = false; this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    for (let i = 0; i < 3; i += 1) {
      const d = this.dartSlots[i]!; d.active = false; d.launched = false; d.elapsedMs = 0; d.params = null;
      const r = this.ringSlots[i]!; r.active = false; r.ageMs = 0;
    }
    this.activeDartsScratch.length = 0; this.activeRingsScratch.length = 0;
    this.fxScratch.active = false; this.fxScratch.vortexActive = false; this.fxScratch.glintActive = false;
    this.fxScratch.railActive = false; this.fxScratch.smokeActive = false;
    this.fxScratch.conductorTrailCount = 0; this.fxScratch.conductorTrailAlpha = 0;
  }

  // Welds vortex, rail start, muzzle smoke & rail impact star 1:1 to live post-recoil muzzle and skidding defender chest
  getActiveWandHeresyFx(
    liveMuzzleX?: number, liveMuzzleY?: number, liveDefCenterX?: number, liveDefCenterY?: number,
  ): WandHeresyFxVisual | null {
    if (!this.fxScratch.active) return null;
    if (liveMuzzleX !== undefined && liveMuzzleY !== undefined && Number.isFinite(liveMuzzleX) && Number.isFinite(liveMuzzleY)) {
      if (this.fxScratch.vortexActive) { this.fxScratch.vortexX = liveMuzzleX; this.fxScratch.vortexY = liveMuzzleY; }
      if (this.fxScratch.railActive) { this.fxScratch.railStartX = liveMuzzleX; this.fxScratch.railStartY = liveMuzzleY; }
      if (this.fxScratch.smokeActive) { this.fxScratch.smokeX = liveMuzzleX; this.fxScratch.smokeY = liveMuzzleY; }
    }
    if (this.fxScratch.railActive && liveDefCenterX !== undefined && liveDefCenterY !== undefined && Number.isFinite(liveDefCenterX) && Number.isFinite(liveDefCenterY)) {
      this.fxScratch.railTargetX = liveDefCenterX;
      this.fxScratch.railTargetY = Math.min(ARENA_FLOOR_Y - 4, liveDefCenterY);
    }
    return this.fxScratch;
  }

  private resolveAimedMuzzle(attackerRig: SkeletonRig, defenderRig: SkeletonRig, weaponAngleRad?: number): { readonly x: number; readonly y: number } {
    const facing = attackerRig.getFacing(); const hand = attackerRig.getSockets().hand_main;
    const defHb = defenderRig.getSockets().hurtbox;
    const ang = weaponAngleRad !== undefined && Number.isFinite(weaponAngleRad)
      ? weaponAngleRad
      : computeRangedAimAngle(hand.x, hand.y, defHb.centerX, defHb.centerY, facing);
    return getWandMuzzleWorld(hand.x, hand.y, ang, facing);
  }

  onHitGate(input: WandHeresyHitGateInput): boolean {
    if (input.clipId !== 'wand_heresy_crit') return false;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    const rimHex = resolveHeresyRimHex(hTier); const defHb = input.defenderRig.getSockets().hurtbox;
    if (input.hitIndex >= 0 && input.hitIndex <= 2) {
      const idx = input.hitIndex as 0 | 1 | 2;
      this.dartSlots[idx].active = false;
      const ring = this.ringSlots[idx]; ring.active = true; ring.ageMs = 0;
      ring.visual.x = defHb.centerX + (RING_OFF_X[idx] ?? 0); ring.visual.y = defHb.centerY + (RING_OFF_Y[idx] ?? 0);
      ring.visual.pulsePhase = idx * 1.4; ring.visual.intensity = 1;
      const sparkCount = idx === 2 ? 12 : 8;
      for (let i = 0; i < sparkCount; i += 1) {
        const ang = (i / sparkCount) * Math.PI * 2 + (input.rng.next() - 0.5) * 0.4;
        const spd = (idx === 2 ? 34 : 26) + input.rng.next() * 42;
        input.pools.spawnCombatFx({
          priority: POOL_PRIORITY.HIGH, maxLifeMs: 175 + input.rng.nextInt(0, 95), layer: 'front',
          shape: i % 2 === 0 ? 'spark_line' : 'shard', x: ring.visual.x, y: ring.visual.y,
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 120, dragPerSec: 2.1,
          sizePx: i % 3 === 0 ? 2 : 1, colorHex: i % 3 === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d',
          lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 6 : 0, lightIntensity: i % 2 === 0 ? 0.36 : 0, glowBands: 2,
        });
      }
      this.syncFxActiveFlag(); return true;
    }
    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null;
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      for (let i = 0; i < 3; i += 1) { this.dartSlots[i]!.active = false; this.ringSlots[i]!.active = false; }
      this.railFired = true; this.railElapsedMs = 0;
      const facing = input.attackerRig.getFacing();
      const muzzle = this.resolveAimedMuzzle(input.attackerRig, input.defenderRig);
      const exitX = facing === 1 ? Math.max(LOGICAL_ARENA_WIDTH + 120, defHb.centerX + 200) : Math.min(-120, defHb.centerX - 200);
      const dx = defHb.centerX - muzzle.x; const tExit = Math.abs(dx) > 1 ? (exitX - muzzle.x) / dx : 2;
      const exitY = Math.max(getSafeCeilingY(input.lanePreset) + 12, Math.min(ARENA_FLOOR_Y - 12, muzzle.y + (defHb.centerY - muzzle.y) * tExit));
      const fx = this.fxScratch;
      fx.vortexActive = false; fx.glintActive = false; fx.railActive = true; fx.railProgress = 0;
      fx.railStartX = muzzle.x; fx.railStartY = muzzle.y; fx.railTargetX = defHb.centerX; fx.railTargetY = defHb.centerY;
      fx.railExitX = exitX; fx.railExitY = exitY; fx.tier = hTier; fx.simTimeMs = WAND_HERESY_HIT4_ABS_MS;

      this.heroPlan = computeWandHeresyHeroSkidPlan({ attackerArchetype: input.attackerRig.getArchetypeId(), attackerHomeX: input.attackerHomeX, lanePreset: input.lanePreset });
      this.heroSkidDustAccumMs = 40;
      if (!ARCHETYPE_SPECS[input.attackerRig.getArchetypeId()].isFloating) spawnForwardHeroSkidDust(input.pools, input.rng, input.attackerHomeX, hTier);

      const defStartX = input.defenderRig.getRootX(); const defArch = input.defenderRig.getArchetypeId();
      this.defPlan = computeWandHeresyDefenderSkidPlan({ archetype: defArch, lanePreset: input.lanePreset, startX: defStartX, defenderWeapon: input.defenderWeapon });
      this.defSkidActive = true; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
      this.defSkidStartX = defStartX; this.defSkidLethal = input.triggerLethalNow;
      this.defBounceDustFired = false; this.defDustAccumMs = 44; this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, this.defPlan.totalDistancePx);
      input.defenderRig.setCollapseProgress(0); input.defenderRig.setLegOverride(null);
      spawnGroundDustFx(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 10, '#c6d4e1');
      if (!ARCHETYPE_SPECS[defArch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, hTier, 6);
      this.syncFxActiveFlag(); return true;
    }
    return false;
  }

  stepLiveAction(input: WandHeresyStepInput): WandHeresyStepResult {
    const out = this.stepScratch; out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false;
    if (input.clipId !== 'wand_heresy_crit') { this.fxScratch.active = false; return out; }
    const t = input.elapsedMs;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = t;
    if (!this.heroPlan) this.heroPlan = computeWandHeresyHeroSkidPlan({ attackerArchetype: input.attackerRig.getArchetypeId(), attackerHomeX: input.attackerHomeX, lanePreset: input.lanePreset });
    const liveMuzzle = this.resolveAimedMuzzle(input.attackerRig, input.defenderRig, input.attackerSwingAngleRad);
    const aimedMuzzle = this.resolveAimedMuzzle(input.attackerRig, input.defenderRig);
    this.stepConductorTrail(t, liveMuzzle.x, liveMuzzle.y);
    this.stepDartsRingsVortexRailSmoke(t, liveMuzzle.x, liveMuzzle.y, aimedMuzzle.x, aimedMuzzle.y, input, hTier);
    this.stepHeroSkidAndForwardHop(t, input, hTier, out);
    if (this.defSkidActive && this.defPlan) this.stepDefenderSkipSkid(input, hTier);
    if (this.fxScratch.railActive) {
      const defHb = input.defenderRig.getSockets().hurtbox;
      this.fxScratch.railTargetX = defHb.centerX;
      this.fxScratch.railTargetY = Math.min(ARENA_FLOOR_Y - 4, defHb.centerY);
    }
    this.syncFxActiveFlag();
    return out;
  }

  private stepConductorTrail(t: number, mx: number, my: number): void {
    let activeWin = -1;
    let trailAlpha = 0;
    let recordPt = false;
    for (let i = 0; i < CONDUCTOR_SWEEP_WINDOWS.length; i += 1) {
      const win = CONDUCTOR_SWEEP_WINDOWS[i]!;
      if (t >= win[0] && t <= win[2]) {
        activeWin = i;
        recordPt = t <= win[1];
        trailAlpha = t <= win[1]
          ? clamp01((t - win[0]) / Math.max(1, (win[1] - win[0]) * 0.45))
          : clamp01(1 - (t - win[1]) / Math.max(1, win[2] - win[1]));
        break;
      }
    }
    if (activeWin < 0 || this.railFired) {
      this.conductorSweepIdx = -1; this.conductorTrailCount = 0;
      this.fxScratch.conductorTrailCount = 0; this.fxScratch.conductorTrailAlpha = 0;
      return;
    }
    if (activeWin !== this.conductorSweepIdx) {
      this.conductorSweepIdx = activeWin; this.conductorTrailCount = 0;
    }
    if (recordPt) {
      const prevCount = this.conductorTrailCount;
      const lastX = prevCount > 0 ? this.conductorTrailXY[(prevCount - 1) * 2]! : -9999;
      const lastY = prevCount > 0 ? this.conductorTrailXY[(prevCount - 1) * 2 + 1]! : -9999;
      if (prevCount === 0 || Math.hypot(mx - lastX, my - lastY) >= 1.2) {
        if (prevCount < CONDUCTOR_TRAIL_CAP) {
          this.conductorTrailXY[prevCount * 2] = mx;
          this.conductorTrailXY[prevCount * 2 + 1] = my;
          this.conductorTrailCount = prevCount + 1;
        } else {
          for (let k = 0; k < CONDUCTOR_TRAIL_CAP - 1; k += 1) {
            this.conductorTrailXY[k * 2] = this.conductorTrailXY[(k + 1) * 2]!;
            this.conductorTrailXY[k * 2 + 1] = this.conductorTrailXY[(k + 1) * 2 + 1]!;
          }
          this.conductorTrailXY[(CONDUCTOR_TRAIL_CAP - 1) * 2] = mx;
          this.conductorTrailXY[(CONDUCTOR_TRAIL_CAP - 1) * 2 + 1] = my;
        }
      }
    }
    this.fxScratch.conductorTrailCount = this.conductorTrailCount;
    this.fxScratch.conductorTrailAlpha = trailAlpha;
  }

  private stepDartsRingsVortexRailSmoke(t: number, liveMx: number, liveMy: number, mx: number, my: number, input: WandHeresyStepInput, hTier: HeresyVisualTier): void {
    const defHb = input.defenderRig.getSockets().hurtbox; const fx = this.fxScratch;
    for (let i = 0; i < 3; i += 1) {
      const slot = this.dartSlots[i]!; const launchMs = DART_LAUNCH_MS[i]!;
      if (!slot.launched && t >= launchMs && !this.railFired) {
        slot.launched = true; slot.active = true; slot.elapsedMs = Math.max(0, t - launchMs);
        slot.params = solveBallisticProjectileParams({
          startX: liveMx, startY: liveMy, targetX: defHb.centerX, targetY: defHb.centerY + (DART_TARGET_OFF_Y[i] ?? 0),
          flightMs: DART_FLIGHT_MS[i]!, mode: 'tangent', arcHeightPx: i === 2 ? 1.5 : 2.2, floorY: ARENA_FLOOR_Y,
        });
      }
      if (slot.active && slot.params) {
        slot.elapsedMs += input.simDtMs; sampleBallisticProjectile(slot.params, slot.elapsedMs, slot.sample);
        slot.visual.x = slot.sample.x; slot.visual.y = slot.sample.y;
        slot.visual.angleRad = slot.sample.angleRad; slot.visual.progress = slot.sample.progress;
        if (slot.sample.arrived) slot.active = false;
      }
      const ring = this.ringSlots[i]!;
      if (ring.active) {
        ring.ageMs += input.simDtMs;
        ring.visual.x = defHb.centerX + (RING_OFF_X[i] ?? 0); ring.visual.y = defHb.centerY + (RING_OFF_Y[i] ?? 0);
        ring.visual.pulsePhase = i * 1.4 + ring.ageMs * (t >= WAND_HERESY_VORTEX_START_MS ? 0.016 : 0.01);
        ring.visual.intensity = t >= WAND_HERESY_HIT4_ABS_MS ? 0 : 0.92;
        if (t >= WAND_HERESY_HIT4_ABS_MS) ring.active = false;
      }
    }
    if (!this.railFired && t >= WAND_HERESY_VORTEX_START_MS && t < WAND_HERESY_HIT4_ABS_MS) {
      fx.vortexActive = true; fx.vortexX = mx; fx.vortexY = my;
      fx.vortexProgress = clamp01((t - WAND_HERESY_VORTEX_START_MS) / (WAND_HERESY_HIT4_ABS_MS - WAND_HERESY_VORTEX_START_MS));
      const inGlint = t >= WAND_HERESY_GLINT_START_MS && t < WAND_HERESY_GLINT_END_MS;
      fx.glintActive = inGlint; fx.glintProgress = inGlint ? clamp01((t - WAND_HERESY_GLINT_START_MS) / (WAND_HERESY_GLINT_END_MS - WAND_HERESY_GLINT_START_MS)) : 0;
      this.vortexPullAccumMs += input.simDtMs;
      while (this.vortexPullAccumMs >= 36) { this.vortexPullAccumMs -= 36; spawnEclipseVortexPullMote(input.pools, input.rng, mx, my, hTier); }
    } else { fx.vortexActive = false; fx.glintActive = false; }

    if (this.railElapsedMs >= 0) {
      this.railElapsedMs += input.simDtMs; const rp = this.railElapsedMs / WAND_HERESY_RAIL_DURATION_MS;
      if (rp >= 1 || t >= WAND_HERESY_RAIL_END_MS) { this.railElapsedMs = -1; fx.railActive = false; fx.railProgress = 1; }
      else { fx.railActive = true; fx.railProgress = clamp01(rp); fx.railStartX = mx; fx.railStartY = my; }
    } else { fx.railActive = false; }

    if (t >= WAND_HERESY_SMOKE_START_MS && t < WAND_HERESY_SMOKE_START_MS + WAND_HERESY_SMOKE_DURATION_MS) {
      fx.smokeActive = true; fx.smokeX = mx; fx.smokeY = my;
      fx.smokeProgress = clamp01((t - WAND_HERESY_SMOKE_START_MS) / WAND_HERESY_SMOKE_DURATION_MS);
    } else { fx.smokeActive = false; }
  }

  private setHeroLeg(rig: SkeletonRig, phase: SkeletonLegOverride['phase'], progress: number, landingEk?: number): void {
    this.heroLegScratch.phase = phase; this.heroLegScratch.phaseProgress = progress; this.heroLegScratch.landingEk = landingEk;
    rig.setLegOverride(this.heroLegScratch); this.heroLegActive = true;
  }

  private stepHeroSkidAndForwardHop(t: number, input: WandHeresyStepInput, hTier: HeresyVisualTier, out: WandHeresyStepResult): void {
    const plan = this.heroPlan!; const atkArch = input.attackerRig.getArchetypeId();
    const isFloating = ARCHETYPE_SPECS[atkArch].isFloating; out.recoveryStartX = plan.endX;
    input.attackerRig.setFacing(1);
    if (t < WAND_HERESY_HIT4_ABS_MS) { out.overrideHeroX = input.attackerHomeX; input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0); return; }
    if (t < WAND_HERESY_HERO_SKID_END_MS) {
      const u = clamp01((t - WAND_HERESY_HIT4_ABS_MS) / Math.max(1, plan.durationMs));
      const curX = plan.startX - plan.recoilDistancePx * ((1 - Math.pow(2, -7.0 * u)) / (1 - Math.pow(2, -7.0)));
      out.overrideHeroX = curX; input.attackerRig.setRootX(curX); input.attackerRig.setAirborneLiftPx(0);
      if (!isFloating && u < 0.85) { this.heroSkidDustAccumMs += input.simDtMs; while (this.heroSkidDustAccumMs >= 64) { this.heroSkidDustAccumMs -= 64; spawnForwardHeroSkidDust(input.pools, input.rng, curX, hTier); } }
      return;
    }
    if (t < WAND_HERESY_HOP_START_MS) { out.overrideHeroX = plan.endX; input.attackerRig.setRootX(plan.endX); input.attackerRig.setAirborneLiftPx(0); return; }
    if (t < WAND_HERESY_HOP_LAUNCH_MS) {
      const u = clamp01((t - WAND_HERESY_HOP_START_MS) / (WAND_HERESY_HOP_LAUNCH_MS - WAND_HERESY_HOP_START_MS));
      out.overrideHeroX = plan.endX; input.attackerRig.setRootX(plan.endX); input.attackerRig.setAirborneLiftPx(0); this.setHeroLeg(input.attackerRig, 'crouch_load', u);
      if (!isFloating && !this.hopPushDustFired && u >= 0.15) { this.hopPushDustFired = true; spawnGroundDustFx(input.pools, input.rng, plan.endX, ARENA_FLOOR_Y, 5, '#9b93a8'); }
      return;
    }
    if (t < WAND_HERESY_HOP_LAND_MS) {
      const airU = clamp01((t - WAND_HERESY_HOP_LAUNCH_MS) / (WAND_HERESY_HOP_LAND_MS - WAND_HERESY_HOP_LAUNCH_MS));
      const curX = plan.endX + (input.attackerHomeX - plan.endX) * smoothstep01(airU);
      const peakLift = isFloating ? 3.5 : input.lanePreset === 'portrait' ? WAND_HERESY_HOP_PEAK_PORTRAIT_PX : WAND_HERESY_HOP_PEAK_DESKTOP_PX;
      out.overrideHeroX = curX; input.attackerRig.setRootX(curX); input.attackerRig.setAirborneLiftPx(4 * airU * (1 - airU) * peakLift);
      if (airU < 0.28) this.setHeroLeg(input.attackerRig, 'toe_off', airU / 0.28);
      else if (airU < 0.72) this.setHeroLeg(input.attackerRig, 'air_tuck', (airU - 0.28) / 0.44);
      else this.setHeroLeg(input.attackerRig, 'landing_reach', (airU - 0.72) / 0.28);
      return;
    }
    if (t < WAND_HERESY_HOP_COMPRESS_END_MS) {
      const compU = clamp01((t - WAND_HERESY_HOP_LAND_MS) / (WAND_HERESY_HOP_COMPRESS_END_MS - WAND_HERESY_HOP_LAND_MS));
      out.overrideHeroX = input.attackerHomeX; input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0);
      if (!isFloating && !this.hopLandDustFired) { this.hopLandDustFired = true; spawnGroundDustFx(input.pools, input.rng, input.attackerHomeX, ARENA_FLOOR_Y, 6, '#c6d4e1'); }
      this.setHeroLeg(input.attackerRig, 'landing_compress', compU, computeLandingKineticEnergy(computeTotalMassKg(atkArch, 'medium', 'wand'), Math.sqrt(2 * HEROIC_GRAVITY_PX_S2 * 8)));
      return;
    }
    out.overrideHeroX = input.attackerHomeX; out.returnedHome = true;
    input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0);
    if (this.heroLegActive) { this.heroLegActive = false; input.attackerRig.setLegOverride(null); }
  }

  private stepDefenderSkipSkid(input: WandHeresyStepInput, hTier: HeresyVisualTier): void {
    const plan = this.defPlan; if (!plan) return;
    const arch = input.defenderRig.getArchetypeId(); const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.defSkidElapsedMs += input.simDtMs;
    if (this.defSkidPhase === 'skip_skid') {
      const sample = sampleWandHeresySkipSkid(plan, this.defSkidElapsedMs, this.skipScratch);
      const curX = this.defSkidStartX + sample.offsetX;
      input.defenderRig.setRootX(curX); input.defenderRig.setAirborneLiftPx(sample.liftPx); input.defenderRig.setIKOverride(null);
      if (plan.canAirSkip && sample.phase === 'skip') {
        const airPose = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx);
        const blendU = smoothstep01(sample.progress / Math.max(0.01, plan.skipTimeFrac));
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? airPose, airPose, blendU, arch), 0);
        this.defLegScratch.phase = 'air_tuck'; this.defLegScratch.phaseProgress = blendU; input.defenderRig.setLegOverride(this.defLegScratch);
      } else {
        if (plan.canAirSkip && !this.defBounceDustFired) {
          this.defBounceDustFired = true; spawnGroundDustFx(input.pools, input.rng, curX, ARENA_FLOOR_Y, 9, '#c6d4e1');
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
    const catchU = clamp01(this.defSkidElapsedMs / WAND_HERESY_CATCH_FOOTING_MS);
    const finalX = this.defSkidStartX + plan.totalDistancePx;
    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? standPose, standPose, smoothstep01(catchU), arch), 0);
    if (catchU >= 1) {
      this.defSkidActive = false; const offsetX = finalX - input.defenderHomeX;
      if (Math.abs(offsetX) > 0.75) {
        const s = input.defenderSkid;
        s.active = true; s.params = plan.coulombParams; s.startX = this.defSkidStartX; s.holdAtEnd = false; s.returning = true; s.returnElapsedMs = 0;
        s.fromOffsetX = offsetX; s.currentOffsetX = offsetX; s.traveledPx = 0; s.lastDustStepIndex = -1;
        s.returnDurationMs = computeReturnStrideDurationMs(arch, Math.abs(offsetX)); s.peakDistancePx = Math.max(s.peakDistancePx, plan.totalDistancePx);
      }
    }
  }

  private syncFxActiveFlag(): void {
    this.activeDartsScratch.length = 0; this.activeRingsScratch.length = 0;
    for (let i = 0; i < 3; i += 1) {
      if (this.dartSlots[i]!.active) this.activeDartsScratch.push(this.dartSlots[i]!.visual);
      if (this.ringSlots[i]!.active) this.activeRingsScratch.push(this.ringSlots[i]!.visual);
    }
    this.fxScratch.active = this.activeDartsScratch.length > 0 || this.activeRingsScratch.length > 0 ||
      this.fxScratch.vortexActive || this.fxScratch.railActive || this.fxScratch.smokeActive ||
      ((this.fxScratch.conductorTrailCount ?? 0) >= 2 && (this.fxScratch.conductorTrailAlpha ?? 0) > 0.04);
  }
}
