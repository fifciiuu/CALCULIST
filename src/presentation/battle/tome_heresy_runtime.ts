import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeAvailableRunwayPx, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import {
  type BallisticProjectileParams, type BallisticProjectileSample,
  sampleBallisticProjectile, solveBallisticProjectileParams,
} from '../physics/ranged_contact_solver.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import {
  TOME_HERESY_GLINT_END_MS, TOME_HERESY_GLINT_START_MS, TOME_HERESY_HIT1_ABS_MS,
  TOME_HERESY_HIT2_ABS_MS, TOME_HERESY_HIT3_ABS_MS, TOME_HERESY_HIT4_ABS_MS,
  TOME_HERESY_HOIST_START_MS, TOME_HERESY_IMPLOSION_DURATION_MS, TOME_HERESY_SEAL1_LAUNCH_MS,
  TOME_HERESY_SEAL2_LAUNCH_MS, TOME_HERESY_SEAL3_LAUNCH_MS, TOME_HERESY_SNAP_BURST_DURATION_MS,
  TOME_HERESY_SNAP_START_MS,
} from '../render/clips/tome_heresy_clip.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS, type CollapseOrientation, type JointPose, type SkeletonArchetypeId,
  type SkeletonLegOverride, type SkeletonRig,
} from '../render/skeletons.ts';
import type { TomeHeresyFxVisual, TomeHeresySealVisual } from '../render/tome_heresy_fx.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, LanePreset } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import { spawnAirPullParticle, spawnGroundDustFx } from './combat_fx_emitters.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import {
  type DefenderSkidTracker, computeReturnStrideDurationMs, lerpJointPoseRaw,
  resolveDefenderStandingPose, smoothstep01,
} from './defender_recovery.ts';
import { getArenaLeftBound, getArenaRightBound } from './dodge_death.ts';
import {
  type GreatswordHeresySkidPlan, type GreatswordHeresySkipSample,
  sampleGreatswordHeresySkipSkid,
} from './greatsword_heresy_runtime.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const TOME_HERESY_HOIST_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 16, ClockworkConstruct: 16, FloatingCaster: 16, HeavyBrute: 6, ColossalPinnacle: 0 };
export const TOME_HERESY_HOIST_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 12, ClockworkConstruct: 12, FloatingCaster: 12, HeavyBrute: 4.5, ColossalPinnacle: 0 };
export const TOME_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 52, ClockworkConstruct: 52, FloatingCaster: 52, HeavyBrute: 30, ColossalPinnacle: 14 };
export const TOME_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 24, ClockworkConstruct: 24, FloatingCaster: 24, HeavyBrute: 14, ColossalPinnacle: 7 };
export const TOME_HERESY_SKIP_PEAK_DESKTOP_PX = 8.5;
export const TOME_HERESY_SKIP_PEAK_PORTRAIT_PX = 6;
export const TOME_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;
export const TOME_HERESY_CRUSH_HOLD_MS = 65;
export const TOME_HERESY_CATCH_FOOTING_MS = 340;

export interface TomeHeresyCagePlan {
  readonly safeCeilingY: number; readonly targetHoistPx: number;
  readonly flankDiameterPx: number; readonly apexDiameterPx: number;
  readonly seal0X: number; readonly seal0Y: number;
  readonly seal1X: number; readonly seal1Y: number;
  readonly seal2X: number; readonly seal2Y: number;
  readonly centerX: number; readonly centerY: number;
}
export type TomeHeresyDefenderSkidPlan = GreatswordHeresySkidPlan;
export const sampleTomeHeresySkipSkid = sampleGreatswordHeresySkipSkid;
export interface TomeHeresyStepResult { overrideHeroX: number | null; recoveryStartX: number | null; returnedHome: boolean; }
export interface TomeHeresyHitGateInput {
  readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker; readonly defenderFlinch: FlinchTracker; readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
}
export interface TomeHeresyStepInput {
  readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
  readonly attackerHomeX: number; readonly defenderHomeX: number; readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly defenderSkid: DefenderSkidTracker; readonly defenderWeapon: WeaponId | null;
  readonly idleIdx: number; readonly pools: RenderPools; readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
}
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface SealSlot {
  active: boolean; launched: boolean; locked: boolean; elapsedMs: number; params: BallisticProjectileParams | null;
  readonly sample: BallisticProjectileSample; readonly visual: Mutable<TomeHeresySealVisual>;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const SEAL_LAUNCH_MS: readonly [number, number, number] = [TOME_HERESY_SEAL1_LAUNCH_MS, TOME_HERESY_SEAL2_LAUNCH_MS, TOME_HERESY_SEAL3_LAUNCH_MS];
const SEAL_FLIGHT_MS: readonly [number, number, number] = [TOME_HERESY_HIT1_ABS_MS - TOME_HERESY_SEAL1_LAUNCH_MS, TOME_HERESY_HIT2_ABS_MS - TOME_HERESY_SEAL2_LAUNCH_MS, TOME_HERESY_HIT3_ABS_MS - TOME_HERESY_SEAL3_LAUNCH_MS];

// Computes ceiling-safe & floor-safe 3-seal Triangle Cage around target (front-flank, rear-flank, overhead apex)
export function computeTomeHeresyTriangleCage(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly centerX: number; readonly hurtboxTopY: number; readonly hurtboxCenterY: number;
  readonly headY: number; readonly liftPx?: number | undefined;
}): TomeHeresyCagePlan {
  const arch = input.archetype; const spec = ARCHETYPE_SPECS[arch]; const isPort = input.lanePreset === 'portrait';
  const safeCeilingY = getSafeCeilingY(input.lanePreset);
  const flankDiameterPx = isPort ? 24 : 26; const apexDiameterPx = isPort ? 25 : 28;
  const flankR = flankDiameterPx * 0.5; const apexR = apexDiameterPx * 0.5;
  const defVisualH = spec.pelvisHeightPx + spec.torsoLengthPx + spec.neckLengthPx + spec.headRyPx + spec.crownExtraPx + (spec.isFloating ? spec.hoverBasePx : 0);
  const rawHoist = isPort ? TOME_HERESY_HOIST_PORTRAIT_PX[arch] : TOME_HERESY_HOIST_DESKTOP_PX[arch];
  const targetHoistPx = arch === 'ColossalPinnacle' ? 0 : Math.min(rawHoist, Math.max(0, ARENA_FLOOR_Y - safeCeilingY - defVisualH - apexDiameterPx - 6));
  const spreadX = arch === 'ColossalPinnacle' ? (isPort ? 28 : 36) : arch === 'HeavyBrute' ? (isPort ? 23 : 30) : (isPort ? 20 : 26);
  const seal0X = Math.max(getArenaLeftBound(input.lanePreset) + flankR + 2, input.centerX - spreadX);
  const seal1X = Math.min(getArenaRightBound(input.lanePreset) - flankR - 2, input.centerX + spreadX);
  const flankY = Math.max(safeCeilingY + flankR + 10, Math.min(ARENA_FLOOR_Y - flankR - 2, input.hurtboxCenterY + 3 - (input.liftPx ?? 0) * 0.72));
  const defTopY = Math.min(input.hurtboxTopY, input.headY - spec.headRyPx - spec.crownExtraPx);
  const seal2Y = Math.max(safeCeilingY + apexR + 3, Math.min(flankY - 22, defTopY - (isPort ? 13 : 16)));
  return {
    safeCeilingY, targetHoistPx, flankDiameterPx, apexDiameterPx,
    seal0X, seal0Y: flankY, seal1X, seal1Y: flankY, seal2X: input.centerX, seal2Y,
    centerX: input.centerX, centerY: Math.min(ARENA_FLOOR_Y - 12, input.hurtboxCenterY),
  };
}

export function computeTomeHeresyDefenderSkidPlan(input: {
  readonly archetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly startX: number; readonly defenderWeapon: WeaponId | null;
}): TomeHeresyDefenderSkidPlan {
  const arch = input.archetype; const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const rightBound = getArenaRightBound(input.lanePreset);
  const availableRunwayPx = computeAvailableRunwayPx(input.startX, rightBound, defHalfW, 1);
  const rawTarget = input.lanePreset === 'portrait' ? TOME_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : TOME_HERESY_SKID_TARGET_DESKTOP_PX[arch];
  const totalDistancePx = Math.min(availableRunwayPx, rawTarget);
  const canAirSkip = arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster';
  const skipPeakPx = canAirSkip ? (input.lanePreset === 'portrait' ? TOME_HERESY_SKIP_PEAK_PORTRAIT_PX : TOME_HERESY_SKIP_PEAK_DESKTOP_PX) : 0;
  const durationMs = canAirSkip ? (input.lanePreset === 'portrait' ? 420 : 540) : arch === 'HeavyBrute' ? (input.lanePreset === 'portrait' ? 380 : 480) : (input.lanePreset === 'portrait' ? 340 : 420);
  const massKg = computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined);
  const coulombParams = solveCoulombSkidParams({
    archetype: arch, totalMassKg: massKg, pushImpulsePxS: computeShoveImpulseForTargetDistance(totalDistancePx, massKg),
    tier: 'heresy', surfaceId: 'ashlar_stone', startX: input.startX, boundX: rightBound, direction: 1, bodyHalfWidthPx: defHalfW,
  });
  return {
    archetype: arch, availableRunwayPx, totalDistancePx, canAirSkip, skipPeakPx,
    skipTimeFrac: canAirSkip ? 0.42 : 0, bounceTravelFrac: canAirSkip ? TOME_HERESY_BOUNCE_TRAVEL_FRAC : 0, durationMs, coulombParams,
  };
}

function spawnBookSnapAshAndEmbers(pools: RenderPools, rng: SeededRng, bx: number, by: number, facing: 1 | -1, tier: HeresyVisualTier): void {
  const rimHex = resolveHeresyRimHex(tier); const ashColors = ['#3e202c', '#5c1d2e', '#d8cbb4', '#08070d'] as const;
  for (let i = 0; i < 14; i += 1) {
    const isEmber = i % 3 === 0; const ang = -Math.PI + (i / 14) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
    const spd = (isEmber ? 36 : 22) + rng.next() * 34;
    pools.spawnCombatFx({
      priority: isEmber ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 240 + rng.nextInt(0, 140),
      layer: 'front', shape: isEmber ? 'spark_line' : 'pixel', x: bx + (rng.next() - 0.5) * 4, y: by + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd + 10 * facing, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: isEmber ? 70 : -12, dragPerSec: 2.0,
      sizePx: isEmber ? 1 : 2, colorHex: isEmber ? (i === 0 ? '#fff1f2' : rimHex) : (ashColors[i % ashColors.length] ?? '#3e202c'),
      lightColorHex: isEmber ? rimHex : null, lightRadiusPx: isEmber ? 5 : 0, lightIntensity: isEmber ? 0.38 : 0, glowBands: 2,
    });
  }
}

function spawnColossalShoulderVentSparks(pools: RenderPools, rng: SeededRng, defRig: SkeletonRig, tier: HeresyVisualTier): void {
  const s = defRig.getSockets().torso; const rimHex = resolveHeresyRimHex(tier);
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 2; i += 1) {
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.HIGH, maxLifeMs: 165 + rng.nextInt(0, 85), layer: 'front',
        shape: i === 0 ? 'spark_line' : 'pixel', x: s.x + side * 14, y: s.y - 10 + (rng.next() - 0.5) * 4,
        vx: side * (24 + rng.next() * 28), vy: -22 - rng.next() * 24, gravityPxPerSec2: 140, dragPerSec: 2.0,
        sizePx: 1, colorHex: i === 0 ? '#fff1f2' : rimHex, lightColorHex: rimHex, lightRadiusPx: 5, lightIntensity: 0.34, glowBands: 2,
      });
    }
  }
}

export class TomeHeresyRuntime {
  private readonly stepScratch: TomeHeresyStepResult = { overrideHeroX: null, recoveryStartX: null, returnedHome: false };
  private readonly skipScratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
  private readonly defLegScratch: Mutable<SkeletonLegOverride> = { phase: 'air_tuck', phaseProgress: 0 };
  private readonly cueVisualScratch: Mutable<DefenderCueVisualState> = {
    active: false, kind: 'air_flail_catch', archetypeAdapter: 'physical_martial', guardBroken: false, normalizedT: 0,
    emitsRawSparks: false, emitsCrackingWardPane: false, emitsSilverDome: false, emitsSilverGhosts: false,
    contactX: 0, contactY: 0, tremorPx: 0,
  };
  private readonly sealSlots: readonly [SealSlot, SealSlot, SealSlot];
  private readonly activeSealsScratch: TomeHeresySealVisual[] = [];
  private readonly fxScratch: Mutable<TomeHeresyFxVisual>;

  private cagePlan: TomeHeresyCagePlan | null = null; private defPlan: TomeHeresyDefenderSkidPlan | null = null;
  private tethersActive = false; private implosionFired = false; private implosionElapsedMs = -1; private snapBurstElapsedMs = -1;
  private glintPullAccumMs = 0; private ventSparkAccumMs = 0;
  private defSkidActive = false; private defSkidPhase: 'crush_pinch' | 'skip_skid' | 'catch_footing' = 'crush_pinch';
  private defSkidElapsedMs = 0; private defSkidStartX = 0; private defSkidStartLiftPx = 0;
  private defSkidLethal = false; private defBounceDustFired = false; private defDustAccumMs = 0;
  private defStartPose: JointPose | null = null;

  constructor() {
    const mkSeal = (idx: 0 | 1 | 2): SealSlot => ({
      active: false, launched: false, locked: false, elapsedMs: 0, params: null,
      sample: { x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, motionBlurStreakPx: 0, arrived: false },
      visual: { index: idx, x: 0, y: 0, diameterPx: idx === 2 ? 28 : 26, spinRad: 0, alpha: 1, scale: 1, inFlight: false, flightProgress: 0 },
    });
    this.sealSlots = [mkSeal(0), mkSeal(1), mkSeal(2)];
    this.fxScratch = {
      active: false, seals: this.activeSealsScratch, tethersActive: false, tetherIntensity: 0,
      cageCenterX: 0, cageCenterY: 0, bookX: 0, bookY: 0, glintActive: false, glintProgress: 0,
      snapBurstActive: false, snapBurstX: 0, snapBurstY: 0, snapBurstProgress: 0,
      implosionActive: false, implosionX: 0, implosionY: 0, implosionProgress: 0, implosionRadiusScale: 1,
      tier: 'heresy', simTimeMs: 0, seed: 0x7c07,
    };
  }

  reset(): void {
    this.cagePlan = null; this.defPlan = null; this.tethersActive = false; this.implosionFired = false;
    this.implosionElapsedMs = -1; this.snapBurstElapsedMs = -1; this.glintPullAccumMs = 0; this.ventSparkAccumMs = 0;
    this.defSkidActive = false; this.defSkidPhase = 'crush_pinch'; this.defSkidElapsedMs = 0;
    this.defSkidStartX = 0; this.defSkidStartLiftPx = 0; this.defSkidLethal = false;
    this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    for (let i = 0; i < 3; i += 1) { const s = this.sealSlots[i]!; s.active = false; s.launched = false; s.locked = false; s.elapsedMs = 0; s.params = null; }
    this.activeSealsScratch.length = 0; this.cueVisualScratch.active = false;
    this.fxScratch.active = false; this.fxScratch.tethersActive = false; this.fxScratch.glintActive = false;
    this.fxScratch.snapBurstActive = false; this.fxScratch.implosionActive = false;
  }

  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }

  // Welds Tome glint & Book-Snap clap burst 1:1 to live spring-driven floating grimoire spine
  getActiveTomeHeresyFx(liveBookX?: number, liveBookY?: number): TomeHeresyFxVisual | null {
    if (!this.fxScratch.active) return null;
    if (liveBookX !== undefined && liveBookY !== undefined && Number.isFinite(liveBookX) && Number.isFinite(liveBookY)) {
      this.fxScratch.bookX = liveBookX; this.fxScratch.bookY = liveBookY - 1.5;
      if (this.fxScratch.snapBurstActive) { this.fxScratch.snapBurstX = liveBookX; this.fxScratch.snapBurstY = liveBookY - 1.0; }
    }
    return this.fxScratch;
  }

  private resolveCageForDefender(defenderRig: SkeletonRig, lanePreset: LanePreset, liftOverride?: number): TomeHeresyCagePlan {
    const sockets = defenderRig.getSockets();
    return computeTomeHeresyTriangleCage({
      archetype: defenderRig.getArchetypeId(), lanePreset, centerX: defenderRig.getRootX(),
      hurtboxTopY: sockets.hurtbox.y, hurtboxCenterY: sockets.hurtbox.centerY,
      headY: sockets.head.y, liftPx: liftOverride ?? defenderRig.getAirborneLiftPx(),
    });
  }

  onHitGate(input: TomeHeresyHitGateInput): boolean {
    if (input.clipId !== 'tome_heresy_crit') return false;
    const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    const rimHex = resolveHeresyRimHex(hTier);
    const cage = this.resolveCageForDefender(input.defenderRig, input.lanePreset);
    this.cagePlan = cage;

    if (input.hitIndex >= 0 && input.hitIndex <= 2) {
      const idx = input.hitIndex as 0 | 1 | 2; const slot = this.sealSlots[idx];
      slot.launched = true; slot.active = true; slot.locked = true; slot.visual.inFlight = false;
      slot.visual.diameterPx = idx === 2 ? cage.apexDiameterPx : cage.flankDiameterPx;
      slot.visual.x = idx === 0 ? cage.seal0X : idx === 1 ? cage.seal1X : cage.seal2X;
      slot.visual.y = idx === 0 ? cage.seal0Y : idx === 1 ? cage.seal1Y : cage.seal2Y;
      slot.visual.scale = 1; slot.visual.alpha = 1;
      const n = idx === 2 ? 12 : 8;
      for (let i = 0; i < n; i += 1) {
        const ang = (i / n) * Math.PI * 2 + (input.rng.next() - 0.5) * 0.35; const spd = 28 + input.rng.next() * 40;
        input.pools.spawnCombatFx({
          priority: POOL_PRIORITY.HIGH, maxLifeMs: 180 + input.rng.nextInt(0, 95), layer: 'front',
          shape: i % 2 === 0 ? 'shard' : 'spark_line', x: slot.visual.x, y: slot.visual.y,
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, gravityPxPerSec2: 120, dragPerSec: 2.0,
          sizePx: i % 3 === 0 ? 2 : 1, colorHex: i % 3 === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d',
          lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 6 : 0, lightIntensity: i % 2 === 0 ? 0.36 : 0, glowBands: 2,
        });
      }
      if (idx === 2) { this.tethersActive = true; this.fxScratch.tethersActive = true; this.fxScratch.tetherIntensity = 0.85; }
      this.syncFxActiveFlag(); return true;
    }

    if (input.hitIndex === 3) {
      clearFlinchTracker(input.defenderFlinch);
      input.defenderCue.active = false; input.defenderCue.visual = null; this.cueVisualScratch.active = false;
      input.defenderSkid.active = false; input.defenderSkid.returning = false; input.defenderSkid.holdAtEnd = false;
      for (let i = 0; i < 3; i += 1) { this.sealSlots[i]!.active = false; this.sealSlots[i]!.locked = false; }
      this.tethersActive = false; this.implosionFired = true; this.implosionElapsedMs = 0; this.snapBurstElapsedMs = 0;

      const defHb = input.defenderRig.getSockets().hurtbox; const defArch = input.defenderRig.getArchetypeId();
      const atkS = input.attackerRig.getSockets();
      const bx = (atkS.hand_main.x + atkS.hand_off.x) * 0.5 + 1.4 * input.attackerRig.getFacing();
      const by = (atkS.hand_main.y + atkS.hand_off.y) * 0.5 - 0.8;
      const fx = this.fxScratch;
      fx.tethersActive = false; fx.glintActive = false; fx.snapBurstActive = true; fx.snapBurstX = bx; fx.snapBurstY = by; fx.snapBurstProgress = 0;
      fx.implosionActive = true; fx.implosionX = defHb.centerX; fx.implosionY = Math.min(ARENA_FLOOR_Y - 14, defHb.centerY); fx.implosionProgress = 0;
      fx.implosionRadiusScale = defArch === 'ColossalPinnacle' ? 1.32 : defArch === 'HeavyBrute' ? 1.15 : input.lanePreset === 'portrait' ? 0.86 : 1.0;
      fx.tier = hTier; fx.simTimeMs = TOME_HERESY_HIT4_ABS_MS;

      spawnBookSnapAshAndEmbers(input.pools, input.rng, bx, by, input.attackerRig.getFacing(), hTier);
      const defStartX = input.defenderRig.getRootX();
      this.defPlan = computeTomeHeresyDefenderSkidPlan({ archetype: defArch, lanePreset: input.lanePreset, startX: defStartX, defenderWeapon: input.defenderWeapon });
      this.defSkidActive = true; this.defSkidPhase = 'crush_pinch'; this.defSkidElapsedMs = 0;
      this.defSkidStartX = defStartX; this.defSkidStartLiftPx = input.defenderRig.getAirborneLiftPx();
      this.defSkidLethal = input.triggerLethalNow; this.defBounceDustFired = false; this.defDustAccumMs = 44;
      this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      input.defenderSkid.peakDistancePx = Math.max(input.defenderSkid.peakDistancePx, this.defPlan.totalDistancePx);
      input.defenderRig.setCollapseProgress(0);
      input.defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'flinch3', input.idleIdx), 0);
      spawnGroundDustFx(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, 10, '#c6d4e1');
      if (!ARCHETYPE_SPECS[defArch].isFloating) spawnBootPlowFrictionSparks(input.pools, input.rng, defStartX, ARENA_FLOOR_Y, hTier, 6);
      this.syncFxActiveFlag(); return true;
    }
    return false;
  }

  stepLiveAction(input: TomeHeresyStepInput): TomeHeresyStepResult {
    const out = this.stepScratch; out.overrideHeroX = null; out.recoveryStartX = null; out.returnedHome = false;
    this.cueVisualScratch.active = false;
    if (input.clipId !== 'tome_heresy_crit') { this.fxScratch.active = false; return out; }

    const t = input.elapsedMs; const hTier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';
    this.fxScratch.tier = hTier; this.fxScratch.simTimeMs = t;
    input.attackerRig.setFacing(1); input.attackerRig.setRootX(input.attackerHomeX); input.attackerRig.setAirborneLiftPx(0);
    out.overrideHeroX = input.attackerHomeX; out.recoveryStartX = input.attackerHomeX; out.returnedHome = true;

    const atkHandOff = input.attackerRig.getSockets().hand_off;
    const bookApproxX = atkHandOff.x + 4.6; const bookApproxY = atkHandOff.y - 6.5;
    this.fxScratch.bookX = bookApproxX; this.fxScratch.bookY = bookApproxY;
    if (!this.implosionFired && t >= TOME_HERESY_HOIST_START_MS && t < TOME_HERESY_HIT4_ABS_MS) this.stepTelekineticHoist(t, input, hTier);

    const cage = this.resolveCageForDefender(input.defenderRig, input.lanePreset);
    this.cagePlan = cage;
    this.stepSealsAndCage(t, bookApproxX, bookApproxY, cage, input, hTier);
    this.stepSnapAndImplosionFx(input.simDtMs);
    if (this.defSkidActive && this.defPlan) this.stepDefenderBlastSkid(input, hTier);
    this.syncFxActiveFlag();
    return out;
  }

  private stepTelekineticHoist(t: number, input: TomeHeresyStepInput, hTier: HeresyVisualTier): void {
    const arch = input.defenderRig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    const cage = this.cagePlan ?? this.resolveCageForDefender(input.defenderRig, input.lanePreset, 0);
    const liftU = clamp01((t - TOME_HERESY_HOIST_START_MS) / (arch === 'HeavyBrute' ? 420 : 350));
    const hoverOsc = liftU >= 0.85 ? Math.sin((t - TOME_HERESY_HOIST_START_MS) * 0.018) * (arch === 'HeavyBrute' ? 0.5 : 1.1) : 0;
    input.defenderRig.setAirborneLiftPx(arch === 'ColossalPinnacle' ? 0 : Math.max(0, cage.targetHoistPx * (1 - Math.pow(1 - liftU, 2.5)) + hoverOsc));
    input.defenderRig.setIKOverride(null);

    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    const normT = clamp01((t - TOME_HERESY_HOIST_START_MS) / (TOME_HERESY_HIT4_ABS_MS - TOME_HERESY_HOIST_START_MS));
    if (arch === 'ColossalPinnacle') {
      const strain = Math.sin(normT * Math.PI * 5) * 0.04;
      input.defenderRig.setLegOverride(null);
      input.defenderRig.setCustomPose({ ...standPose, torsoLeanRad: -0.14 + strain, headNodRad: -0.18, frontShoulderRad: 0.78 + strain * 2, frontElbowFlexRad: 0.92, backShoulderRad: 0.64 - strain * 2, backElbowFlexRad: 0.96, clothSwayBias: 2.2 }, 0);
      this.ventSparkAccumMs += input.simDtMs;
      while (this.ventSparkAccumMs >= 58) { this.ventSparkAccumMs -= 58; spawnColossalShoulderVentSparks(input.pools, input.rng, input.defenderRig, hTier); }
    } else if (arch === 'HeavyBrute') {
      const strainWave = Math.sin(normT * Math.PI * 4.5) * 0.16;
      this.defLegScratch.phase = 'toe_off'; this.defLegScratch.phaseProgress = clamp01(liftU * 0.85);
      input.defenderRig.setLegOverride(this.defLegScratch);
      input.defenderRig.setCustomPose({ ...standPose, pelvisDropPx: 0, torsoLeanRad: -0.18, headNodRad: -0.22, frontShoulderRad: 1.54 + strainWave, frontElbowFlexRad: 0.62, backShoulderRad: 1.38 - strainWave, backElbowFlexRad: 0.68, clothSwayBias: 2.4 }, 0);
      this.ventSparkAccumMs += input.simDtMs;
      while (this.ventSparkAccumMs >= 64) { this.ventSparkAccumMs -= 64; spawnBootPlowFrictionSparks(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, hTier, 3); }
    } else {
      const flailWave = Math.sin(normT * Math.PI * 5.2) * 0.34;
      this.defLegScratch.phase = 'air_tuck'; this.defLegScratch.phaseProgress = clamp01(0.35 + liftU * 0.55);
      input.defenderRig.setLegOverride(this.defLegScratch);
      input.defenderRig.setCustomPose({ ...standPose, pelvisDropPx: 0, hoverOffsetPx: spec.isFloating ? standPose.hoverOffsetPx : 0, torsoLeanRad: -0.24 + Math.sin(normT * Math.PI * 4) * 0.06, headNodRad: -0.28, frontShoulderRad: 1.92 + flailWave, frontElbowFlexRad: 0.52, backShoulderRad: 1.74 - flailWave, backElbowFlexRad: 0.58, clothSwayBias: 2.6 }, 0);
    }

    const hb = input.defenderRig.getSockets().hurtbox; const cv = this.cueVisualScratch;
    cv.active = true; cv.kind = arch === 'ColossalPinnacle' ? 'resist_dig_in' : 'air_flail_catch';
    cv.archetypeAdapter = arch === 'ColossalPinnacle' ? 'colossal_single_knee_brace' : arch === 'FloatingCaster' ? 'hover_ward_pane' : arch === 'ClockworkConstruct' ? 'clockwork_shield_plate' : 'physical_martial';
    cv.guardBroken = false; cv.normalizedT = normT; cv.emitsRawSparks = false; cv.emitsCrackingWardPane = false;
    cv.emitsSilverDome = false; cv.emitsSilverGhosts = false; cv.contactX = hb.centerX; cv.contactY = hb.centerY; cv.tremorPx = arch === 'ColossalPinnacle' ? 1.2 : 0.8;
  }

  private stepSealsAndCage(t: number, bookX: number, bookY: number, cage: TomeHeresyCagePlan, input: TomeHeresyStepInput, hTier: HeresyVisualTier): void {
    const fx = this.fxScratch; fx.cageCenterX = cage.centerX; fx.cageCenterY = cage.centerY;
    const pinchU = t >= TOME_HERESY_SNAP_START_MS && !this.implosionFired ? clamp01((t - TOME_HERESY_SNAP_START_MS) / Math.max(1, TOME_HERESY_HIT4_ABS_MS - TOME_HERESY_SNAP_START_MS)) : 0;
    const suspU = t >= TOME_HERESY_HIT3_ABS_MS && !this.implosionFired ? clamp01((t - TOME_HERESY_HIT3_ABS_MS) / Math.max(1, TOME_HERESY_SNAP_START_MS - TOME_HERESY_HIT3_ABS_MS)) : 0;
    const contractScale = (1 - suspU * 0.1) * (1 - pinchU * pinchU * pinchU * 0.84);
    const cosT = Math.cos(suspU * 0.22); const sinT = Math.sin(suspU * 0.22);

    for (let i = 0; i < 3; i += 1) {
      const slot = this.sealSlots[i]!;
      const targetX = i === 0 ? cage.seal0X : i === 1 ? cage.seal1X : cage.seal2X;
      const targetY = i === 0 ? cage.seal0Y : i === 1 ? cage.seal1Y : cage.seal2Y;
      if (!slot.launched && t >= SEAL_LAUNCH_MS[i]! && !this.implosionFired) {
        slot.launched = true; slot.active = true; slot.elapsedMs = Math.max(0, t - SEAL_LAUNCH_MS[i]!);
        slot.visual.inFlight = true; slot.visual.diameterPx = i === 2 ? cage.apexDiameterPx : cage.flankDiameterPx;
        slot.params = solveBallisticProjectileParams({ startX: bookX + 4, startY: bookY, targetX, targetY, flightMs: SEAL_FLIGHT_MS[i]!, mode: 'spin', arcHeightPx: i === 2 ? 24 : i === 0 ? 18 : 6, floorY: ARENA_FLOOR_Y });
      }
      if (!slot.active || this.implosionFired) continue;
      slot.visual.spinRad += input.simDtMs * (i === 1 ? -0.011 : 0.011) * (1 + suspU * 0.7);
      const r = slot.visual.diameterPx * 0.5;
      if (!slot.locked && slot.params) {
        slot.elapsedMs += input.simDtMs; sampleBallisticProjectile(slot.params, slot.elapsedMs, slot.sample);
        slot.visual.x = slot.sample.x; slot.visual.y = Math.max(cage.safeCeilingY + r + 2, Math.min(ARENA_FLOOR_Y - r - 2, slot.sample.y));
        slot.visual.flightProgress = slot.sample.progress; slot.visual.scale = 0.78 + 0.22 * slot.sample.progress;
      } else {
        const rx = (targetX - cage.centerX) * contractScale; const ry = (targetY - cage.centerY) * contractScale;
        slot.visual.x = cage.centerX + rx * cosT - ry * sinT;
        slot.visual.y = Math.max(cage.safeCeilingY + r + 2, Math.min(ARENA_FLOOR_Y - r - 2, cage.centerY + rx * sinT + ry * cosT));
        slot.visual.scale = 1 - pinchU * 0.35;
      }
    }

    fx.tethersActive = this.tethersActive && !this.implosionFired;
    fx.tetherIntensity = fx.tethersActive ? 0.8 + 0.2 * Math.sin(t * 0.025) + pinchU * 0.2 : 0;
    if (!this.implosionFired && t >= TOME_HERESY_GLINT_START_MS && t < TOME_HERESY_GLINT_END_MS) {
      fx.glintActive = true; fx.glintProgress = clamp01((t - TOME_HERESY_GLINT_START_MS) / (TOME_HERESY_GLINT_END_MS - TOME_HERESY_GLINT_START_MS));
      this.glintPullAccumMs += input.simDtMs;
      while (this.glintPullAccumMs >= 36) { this.glintPullAccumMs -= 36; spawnAirPullParticle(input.pools, input.rng, bookX, bookY, hTier); }
    } else { fx.glintActive = false; fx.glintProgress = 0; }
  }

  private stepSnapAndImplosionFx(simDtMs: number): void {
    const fx = this.fxScratch;
    if (this.snapBurstElapsedMs >= 0) {
      this.snapBurstElapsedMs += simDtMs; const sp = this.snapBurstElapsedMs / TOME_HERESY_SNAP_BURST_DURATION_MS;
      if (sp >= 1) { this.snapBurstElapsedMs = -1; fx.snapBurstActive = false; fx.snapBurstProgress = 1; }
      else { fx.snapBurstActive = true; fx.snapBurstProgress = clamp01(sp); }
    }
    if (this.implosionElapsedMs >= 0) {
      this.implosionElapsedMs += simDtMs; const ip = this.implosionElapsedMs / TOME_HERESY_IMPLOSION_DURATION_MS;
      if (ip >= 1) { this.implosionElapsedMs = -1; fx.implosionActive = false; fx.implosionProgress = 1; }
      else { fx.implosionActive = true; fx.implosionProgress = clamp01(ip); }
    }
  }

  private stepDefenderBlastSkid(input: TomeHeresyStepInput, hTier: HeresyVisualTier): void {
    const plan = this.defPlan; if (!plan) return;
    const arch = input.defenderRig.getArchetypeId(); const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    this.defSkidElapsedMs += input.simDtMs;
    if (this.defSkidPhase === 'crush_pinch') {
      const pu = clamp01(this.defSkidElapsedMs / TOME_HERESY_CRUSH_HOLD_MS);
      const tremor = Math.sin(this.defSkidElapsedMs * 0.16) * 1.4;
      input.defenderRig.setRootX(this.defSkidStartX + tremor);
      input.defenderRig.setAirborneLiftPx(this.defSkidStartLiftPx * (1 - pu * 0.35));
      input.defenderRig.setIKOverride(null);
      const crushPose = evaluateDefenderReactionPose(arch, 'flinch3', input.idleIdx);
      input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? crushPose, crushPose, smoothstep01(pu), arch), 0);
      if (pu >= 1) {
        this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
        this.defSkidStartLiftPx = input.defenderRig.getAirborneLiftPx();
        this.defStartPose = input.defenderRig.getSolvedFrame().pose;
      }
      return;
    }
    if (this.defSkidPhase === 'skip_skid') {
      const sample = sampleTomeHeresySkipSkid(plan, this.defSkidElapsedMs, this.skipScratch);
      const curX = this.defSkidStartX + sample.offsetX;
      input.defenderRig.setRootX(curX); input.defenderRig.setIKOverride(null);
      if (plan.canAirSkip && sample.phase === 'skip') {
        const dropU = clamp01(sample.progress / Math.max(0.01, plan.skipTimeFrac));
        input.defenderRig.setAirborneLiftPx(Math.max(sample.liftPx, this.defSkidStartLiftPx * (1 - smoothstep01(dropU))));
        const airPose = evaluateDefenderReactionPose(arch, 'launch_air', input.idleIdx);
        input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? airPose, airPose, smoothstep01(dropU), arch), 0);
        this.defLegScratch.phase = 'air_tuck'; this.defLegScratch.phaseProgress = dropU; input.defenderRig.setLegOverride(this.defLegScratch);
      } else {
        input.defenderRig.setAirborneLiftPx(!plan.canAirSkip && this.defSkidStartLiftPx > 0 ? this.defSkidStartLiftPx * (1 - smoothstep01(clamp01(sample.progress / 0.25))) : 0);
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
    const catchU = clamp01(this.defSkidElapsedMs / TOME_HERESY_CATCH_FOOTING_MS);
    const finalX = this.defSkidStartX + plan.totalDistancePx;
    const standPose = resolveDefenderStandingPose(arch, input.defenderWeapon, input.idleIdx);
    const riseU = catchU < 0.35 ? 0 : smoothstep01((catchU - 0.35) / 0.65);
    input.defenderRig.setRootX(finalX); input.defenderRig.setAirborneLiftPx(0); input.defenderRig.setCollapseProgress(0);
    input.defenderRig.setCustomPose(lerpJointPoseRaw(this.defStartPose ?? standPose, standPose, riseU, arch), 0);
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
    this.activeSealsScratch.length = 0;
    for (let i = 0; i < 3; i += 1) { if (this.sealSlots[i]!.active) this.activeSealsScratch.push(this.sealSlots[i]!.visual); }
    this.fxScratch.active = this.activeSealsScratch.length > 0 || this.fxScratch.tethersActive ||
      this.fxScratch.glintActive || this.fxScratch.snapBurstActive || this.fxScratch.implosionActive;
  }
}
