import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { computeAvailableRunwayPx, computeLandingKineticEnergy, computeTotalMassKg, solveCoulombSkidParams } from '../physics/kinematics_solver.ts';
import { HEROIC_GRAVITY_PX_S2 } from '../physics/physics_types.ts';
import {
  ASTRAL_ORB_HERESY_HAND_TRAIL_CAP, ASTRAL_ORB_HERESY_ORB_COUNT, ASTRAL_ORB_HERESY_TRAIL_CAP,
  type AstralOrbHeresyEclipseOrbVisual, type AstralOrbHeresyFxVisual,
  type AstralOrbHeresySingularityVisual, type AstralOrbHeresySupernovaVisual,
} from '../render/astral_orb_heresy_fx.ts';
import {
  ASTRAL_ORB_HERESY_COMPRESS_START_MS, ASTRAL_ORB_HERESY_DESCENT_START_MS, ASTRAL_ORB_HERESY_DRAG_END_MS,
  ASTRAL_ORB_HERESY_DRAG_START_MS, ASTRAL_ORB_HERESY_HIT1_ABS_MS, ASTRAL_ORB_HERESY_HIT2_ABS_MS,
  ASTRAL_ORB_HERESY_HIT3_ABS_MS, ASTRAL_ORB_HERESY_HIT4_ABS_MS, ASTRAL_ORB_HERESY_LAND_ABSORB_END_MS,
  ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS, ASTRAL_ORB_HERESY_MERGE_END_MS, ASTRAL_ORB_HERESY_ORB_RELEASE_MS,
  ASTRAL_ORB_HERESY_PINPOINT_START_MS, ASTRAL_ORB_HERESY_REIGNITE_DURATION_MS,
  ASTRAL_ORB_HERESY_SILENCE_DURATION_MS, ASTRAL_ORB_HERESY_SINGULARITY_START_MS,
  ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS, ASTRAL_ORB_HERESY_TOUCHDOWN_MS, sampleEventHorizonCompression,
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
export const ASTRAL_ORB_HERESY_ASCENSION_SURGE_DESKTOP_PX = 5.0;
export const ASTRAL_ORB_HERESY_ASCENSION_SURGE_PORTRAIT_PX = 4.0;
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

const TAU = Math.PI * 2;
const ORBIT_HIT_MS = new Float32Array([ASTRAL_ORB_HERESY_HIT1_ABS_MS, ASTRAL_ORB_HERESY_HIT2_ABS_MS, ASTRAL_ORB_HERESY_HIT3_ABS_MS]);
const ORBIT_PERIOD_MS = new Float32Array([1160, 1280, 1420]);
const ORBIT_DIRS = new Float32Array([-1, 1, 1]);
const ORBIT_TILTS = new Float32Array([0.05, -0.06, 0.03]);
const ORBIT_BASE_OMEGA = 0.0095;
const PINPOINT_RADIUS_PX = 2.5;
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function softClampY(y: number, minY: number, maxY: number): number {
  const margin = 4;
  if (y < minY + margin) return minY + margin * Math.exp((y - (minY + margin)) / margin);
  if (y > maxY - margin) return maxY - margin * Math.exp(((maxY - margin) - y) / margin);
  return y;
}

// Continuous C1-smooth tilted elliptical orbital equation: sweeping sky/low arcs, exact hit.t pass-through, speed > 0 every frame
function evalContinuousOrbitPos(
  i: number, tMs: number, stageX: number, stageY: number, defX: number, defY: number, safeCeil: number, out: Float32Array,
): void {
  const hitT = ORBIT_HIT_MS[i] ?? ASTRAL_ORB_HERESY_HIT1_ABS_MS;
  const period = ORBIT_PERIOD_MS[i] ?? 1340;
  const dir = ORBIT_DIRS[i] ?? 1;
  const tilt = ORBIT_TILTS[i] ?? 0;
  const theta = ((tMs - hitT) / period) * TAU * dir;
  const rx = Math.max(28, Math.min(82, (defX - stageX) * 0.42));
  const minCy = safeCeil + 44; const maxCy = ARENA_FLOOR_Y - 46;
  const baseCy = Math.max(minCy, Math.min(maxCy, defY - 18));
  const cy = i === 0 ? Math.min(maxCy + 8, baseCy + 10) : i === 1 ? Math.max(minCy - 4, baseCy - 12) : baseCy;
  const maxBot = Math.max(22, (ARENA_FLOOR_Y - 12) - cy);
  const maxTop = Math.max(22, cy - (safeCeil + 12));
  const ry = i === 0 ? Math.min(34, maxBot, maxTop) : i === 1 ? Math.min(42, maxBot, maxTop) : Math.min(28, maxBot, maxTop);
  const dxE = (Math.cos(theta) - 1) * rx;
  const dyE = Math.sin(theta) * ry;
  const ct = Math.cos(tilt); const st = Math.sin(tilt);
  const fullX = defX + dxE * ct - dyE * st;
  const fullY = cy + dxE * st + dyE * ct;

  const s = smoothstep01((tMs - ASTRAL_ORB_HERESY_ORB_RELEASE_MS) / 240);
  const swirlA = (tMs - ASTRAL_ORB_HERESY_ORB_RELEASE_MS) * 0.015 * dir + (i * TAU) / 3;
  const initX = stageX + Math.cos(swirlA) * (6 + 14 * s); const initY = stageY + Math.sin(swirlA) * (5 + 9 * s);
  out[0] = initX + (fullX - initX) * s; out[1] = softClampY(initY + (fullY - initY) * s, safeCeil + 8, ARENA_FLOOR_Y - 8);
}

export function sampleAstralOrbHeresyEnvLight(elapsedMs: number): AstralOrbHeresyEnvLightSample {
  if (!Number.isFinite(elapsedMs) || elapsedMs < ASTRAL_ORB_HERESY_SINGULARITY_START_MS) return { envLightSnuff: 0, envLightReignite: 0 };
  if (elapsedMs < ASTRAL_ORB_HERESY_MERGE_END_MS) {
    const u = clamp01((elapsedMs - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / (ASTRAL_ORB_HERESY_MERGE_END_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS));
    return { envLightSnuff: 0.28 * smoothstep01(u), envLightReignite: 0 };
  }
  if (elapsedMs < ASTRAL_ORB_HERESY_PINPOINT_START_MS) {
    const u = clamp01((elapsedMs - ASTRAL_ORB_HERESY_MERGE_END_MS) / (ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_MERGE_END_MS));
    const snapTail = elapsedMs >= ASTRAL_ORB_HERESY_PINPOINT_START_MS - 36 ? clamp01((elapsedMs - (ASTRAL_ORB_HERESY_PINPOINT_START_MS - 36)) / 36) : 0;
    return { envLightSnuff: Math.min(1, 0.28 + 0.64 * smoothstep01(u) + 0.08 * snapTail), envLightReignite: 0 };
  }
  if (elapsedMs < ASTRAL_ORB_HERESY_HIT4_ABS_MS) return { envLightSnuff: 1.0, envLightReignite: 0 };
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
  const maxRadiusPx = arch === 'ColossalPinnacle' ? (isPort ? 19.5 : 24) : arch === 'HeavyBrute' ? (isPort ? 18.5 : 23) : (isPort ? 18 : 23);
  const rawDrag = isPort ? ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX[arch] : ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX[arch];
  const rawSingX = isPort
    ? Math.max(input.attackerHomeX + 54, input.defenderHomeX - (arch === 'ColossalPinnacle' ? 62 : 58))
    : Math.max(input.attackerHomeX + 122, input.defenderHomeX - (arch === 'ColossalPinnacle' ? 78 : 74));
  const singX = Math.max(getArenaLeftBound(input.lanePreset) + maxRadiusPx + 22, rawSingX);
  const dragTargetX = Math.max(singX + maxRadiusPx + defHalfW + (isPort ? 10 : 14), input.defenderHomeX - rawDrag);
  const minSingY = safeCeilingY + maxRadiusPx + (isPort ? 10 : 14);
  const elevAboveFloor = arch === 'ColossalPinnacle' ? (isPort ? 34 : 44) : (isPort ? 32 : 38);
  const desiredY = Math.min(ARENA_FLOOR_Y - elevAboveFloor, input.defHurtboxCenterY - (isPort ? 8 : 10));
  const singY = desiredY < minSingY ? minSingY : desiredY;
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
    const ang = (i / Math.max(1, count)) * TAU + (rng.next() - 0.5) * 0.4; const spd = 28 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 165 + rng.nextInt(0, 95), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'shard', x, y: Math.min(ARENA_FLOOR_Y - 2, y),
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 12, gravityPxPerSec2: 145, dragPerSec: 2.0,
      sizePx: i % 3 === 0 ? 2 : 1, colorHex: i === 0 ? '#fff1f2' : i % 2 === 0 ? rimHex : '#08070d',
      lightColorHex: i % 2 === 0 ? rimHex : null, lightRadiusPx: i % 2 === 0 ? 5 : 0, lightIntensity: i % 2 === 0 ? 0.36 : 0, glowBands: 2,
    });
  }
}

function pushRingXY(buf: Float32Array, count: number, cap: number, x: number, y: number, append: boolean): number {
  if (count === 0 || append) {
    if (count < cap) { buf[count * 2] = x; buf[count * 2 + 1] = y; return count + 1; }
    for (let k = 0; k < cap - 1; k += 1) { buf[k * 2] = buf[(k + 1) * 2]!; buf[k * 2 + 1] = buf[(k + 1) * 2 + 1]!; }
    buf[(cap - 1) * 2] = x; buf[(cap - 1) * 2 + 1] = y;
    return cap;
  }
  buf[(count - 1) * 2] = x; buf[(count - 1) * 2 + 1] = y;
  return count;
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
  private readonly orbitPosScratch = new Float32Array(2);
  private readonly mainHandTrailXY = new Float32Array(ASTRAL_ORB_HERESY_HAND_TRAIL_CAP * 2);
  private readonly offHandTrailXY = new Float32Array(ASTRAL_ORB_HERESY_HAND_TRAIL_CAP * 2);
  private readonly orbSlots: readonly OrbSlot[];
  private readonly orbsVisualScratch: AstralOrbHeresyEclipseOrbVisual[] = [];
  private readonly singularityScratch: Mutable<AstralOrbHeresySingularityVisual> = {
    active: false, x: 0, y: 0, radiusPx: 0, spinRad: 0, inhaleProgress: 0, compressProgress: 0, pinpointProgress: 0, glintProgress: 0, safeCeilingY: 30,
  };
  private readonly supernovaScratch: Mutable<AstralOrbHeresySupernovaVisual> = { active: false, x: 0, y: 0, progress: 1, radiusScale: 1, safeCeilingY: 30 };
  private readonly fxScratch: Mutable<AstralOrbHeresyFxVisual>;

  private singPlan: AstralOrbHeresySingularityPlan | null = null; private defPlan: AstralOrbHeresyDefenderSkidPlan | null = null;
  private envLightSnuff = 0; private envLightReignite = 0; private supernovaElapsedMs = -1; private supernovaFired = false;
  private hit3FlinchElapsedMs = -1; private resistDustAccumMs = 0; private heroTouchdownDustFired = false; private heroLegActive = false;
  private defSkidActive = false; private defSkidPhase: 'skip_skid' | 'catch_footing' = 'skip_skid'; private defSkidElapsedMs = 0;
  private defSkidStartX = 0; private defSkidLethal = false; private defBounceDustFired = false; private defDustAccumMs = 0;
  private defStartPose: JointPose | null = null; private orbitDefAnchorY = 188;
  private mainHandTrailCount = 0; private offHandTrailCount = 0; private lastHandTrailMs = -999;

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
      active: false, heroWakeX: 0, heroWakeIntensity: 0,
      mainHandTrailXY: this.mainHandTrailXY, mainHandTrailCount: 0,
      offHandTrailXY: this.offHandTrailXY, offHandTrailCount: 0, handTrailAlpha: 0,
      claspStrainX: 0, claspStrainY: 0, claspStrainIntensity: 0,
      orbs: this.orbsVisualScratch, singularity: this.singularityScratch, supernova: this.supernovaScratch,
      tier: 'heresy', simTimeMs: 0, seed: 0xe710,
    };
  }

  reset(): void {
    this.singPlan = null; this.defPlan = null; this.envLightSnuff = 0; this.envLightReignite = 0;
    this.supernovaElapsedMs = -1; this.supernovaFired = false; this.hit3FlinchElapsedMs = -1;
    this.resistDustAccumMs = 0; this.heroTouchdownDustFired = false; this.heroLegActive = false;
    this.defSkidActive = false; this.defSkidPhase = 'skip_skid'; this.defSkidElapsedMs = 0;
    this.defSkidStartX = 0; this.defSkidLethal = false; this.defBounceDustFired = false; this.defDustAccumMs = 0; this.defStartPose = null;
    this.mainHandTrailCount = 0; this.offHandTrailCount = 0; this.lastHandTrailMs = -999;
    for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) { const s = this.orbSlots[i]!; s.visual.active = false; s.visual.trailCount = 0; s.lastTrailMs = -999; }
    this.orbsVisualScratch.length = 0; this.cueVisualScratch.active = false; this.singularityScratch.active = false;
    this.supernovaScratch.active = false; this.fxScratch.active = false; this.fxScratch.heroWakeIntensity = 0;
    this.fxScratch.mainHandTrailCount = 0; this.fxScratch.offHandTrailCount = 0; this.fxScratch.handTrailAlpha = 0;
    this.fxScratch.claspStrainIntensity = 0;
  }

  getEnvLightSnuff(): number { return this.envLightSnuff; }
  getEnvLightReignite(): number { return this.envLightReignite; }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.cueVisualScratch.active ? this.cueVisualScratch : null; }
  getActiveAstralOrbHeresyFx(): AstralOrbHeresyFxVisual | null { return this.fxScratch.active ? this.fxScratch : null; }

  private ensureSingularityPlan(attackerHomeX: number, defenderHomeX: number, defenderRig: SkeletonRig, lanePreset: LanePreset): AstralOrbHeresySingularityPlan {
    if (!this.singPlan) {
      const defY = defenderRig.getSockets().hurtbox.centerY;
      this.orbitDefAnchorY = defY;
      this.singPlan = computeAstralOrbHeresySingularityPlan({
        archetype: defenderRig.getArchetypeId(), lanePreset, attackerHomeX, defenderHomeX, defHurtboxCenterY: defY,
      });
    }
    return this.singPlan;
  }

  private pushOrbTrail(slot: OrbSlot, x: number, y: number, tMs: number): void {
    const v = slot.visual;
    if (v.trailCount === 0 || tMs - slot.lastTrailMs >= 14) {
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

    this.stepHeroLevitationAndHandFx(t, input, out);
    this.stepEclipseOrbsAndSingularity(t, input, plan);
    this.stepDefenderDragAndBlast(t, input, plan, hTier);
    this.stepSupernovaFx(input.simDtMs);

    this.orbsVisualScratch.length = 0;
    for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) { const v = this.orbSlots[i]!.visual; if (v.active) this.orbsVisualScratch.push(v); }
    this.fxScratch.active = this.fxScratch.heroWakeIntensity > 0.04 || (this.fxScratch.handTrailAlpha ?? 0) > 0.04 ||
      (this.fxScratch.claspStrainIntensity ?? 0) > 0.04 || this.orbsVisualScratch.length > 0 ||
      this.singularityScratch.active || this.supernovaScratch.active;
    return out;
  }

  private stepHeroLevitationAndHandFx(t: number, input: AstralOrbHeresyStepInput, out: AstralOrbHeresyStepResult): void {
    const rig = input.attackerRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch]; const homeX = input.attackerHomeX;
    rig.setFacing(1); rig.setRootX(homeX); out.overrideHeroX = homeX; out.recoveryStartX = homeX; out.returnedHome = true;

    let liftPx = 0;
    if (t < ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS) {
      liftPx = ASTRAL_ORB_HERESY_LEVITATE_PX * smoothstep01(t / ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS);
    } else if (t < ASTRAL_ORB_HERESY_DESCENT_START_MS) {
      const surgePeak = input.lanePreset === 'portrait' ? ASTRAL_ORB_HERESY_ASCENSION_SURGE_PORTRAIT_PX : ASTRAL_ORB_HERESY_ASCENSION_SURGE_DESKTOP_PX;
      let surge = 0;
      if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
        const upU = clamp01((t - ASTRAL_ORB_HERESY_HIT4_ABS_MS) / 140);
        const downU = t >= 4620 ? clamp01((t - 4620) / 560) : 0;
        surge = surgePeak * (1 - Math.pow(1 - upU, 3)) * (1 - smoothstep01(downU));
      }
      const maxSafeLift = Math.max(ASTRAL_ORB_HERESY_LEVITATE_PX, ARENA_FLOOR_Y - getSafeCeilingY(input.lanePreset) - 52);
      const bob = t >= ASTRAL_ORB_HERESY_PINPOINT_START_MS && t < ASTRAL_ORB_HERESY_HIT4_ABS_MS ? 0 : Math.sin((t - ASTRAL_ORB_HERESY_LEVITATE_PEAK_MS) * 0.0052) * 0.65;
      liftPx = Math.min(maxSafeLift, ASTRAL_ORB_HERESY_LEVITATE_PX + surge + bob);
    } else if (t < ASTRAL_ORB_HERESY_TOUCHDOWN_MS) {
      liftPx = ASTRAL_ORB_HERESY_LEVITATE_PX * (1 - smoothstep01(clamp01((t - ASTRAL_ORB_HERESY_DESCENT_START_MS) / (ASTRAL_ORB_HERESY_TOUCHDOWN_MS - ASTRAL_ORB_HERESY_DESCENT_START_MS))));
    }
    rig.setAirborneLiftPx(liftPx);
    this.fxScratch.heroWakeX = homeX; this.fxScratch.heroWakeIntensity = clamp01(liftPx / ASTRAL_ORB_HERESY_LEVITATE_PX);

    const s = rig.getSockets();
    if (t >= 480 && t <= 2280) {
      const append = t - this.lastHandTrailMs >= 14 || this.mainHandTrailCount === 0;
      if (append) this.lastHandTrailMs = t;
      this.mainHandTrailCount = pushRingXY(this.mainHandTrailXY, this.mainHandTrailCount, ASTRAL_ORB_HERESY_HAND_TRAIL_CAP, s.hand_main.x, s.hand_main.y, append);
      this.offHandTrailCount = pushRingXY(this.offHandTrailXY, this.offHandTrailCount, ASTRAL_ORB_HERESY_HAND_TRAIL_CAP, s.hand_off.x, s.hand_off.y, append);
      this.fxScratch.mainHandTrailCount = this.mainHandTrailCount; this.fxScratch.offHandTrailCount = this.offHandTrailCount;
      this.fxScratch.handTrailAlpha = clamp01((t - 480) / 100) * (t >= 2080 ? clamp01(1 - (t - 2080) / 200) : 1);
    } else {
      this.mainHandTrailCount = 0; this.offHandTrailCount = 0;
      this.fxScratch.mainHandTrailCount = 0; this.fxScratch.offHandTrailCount = 0; this.fxScratch.handTrailAlpha = 0;
    }
    if (t >= ASTRAL_ORB_HERESY_COMPRESS_START_MS && t < ASTRAL_ORB_HERESY_PINPOINT_START_MS) {
      const cU = clamp01((t - ASTRAL_ORB_HERESY_COMPRESS_START_MS) / (ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_COMPRESS_START_MS));
      this.fxScratch.claspStrainX = (s.hand_main.x + s.hand_off.x) * 0.5; this.fxScratch.claspStrainY = (s.hand_main.y + s.hand_off.y) * 0.5;
      this.fxScratch.claspStrainIntensity = Math.pow(Math.sin(cU * Math.PI), 0.55) * (0.65 + 0.35 * cU);
    } else this.fxScratch.claspStrainIntensity = 0;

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
    const safeCeil = plan.safeCeilingY; const stageX = input.attackerHomeX + 18;
    const stageY = Math.max(safeCeil + 12, ARENA_FLOOR_Y - 58);
    const defX = input.defenderHomeX; const defY = this.orbitDefAnchorY;
    const mergeDurMs = ASTRAL_ORB_HERESY_MERGE_END_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS;

    if (t < ASTRAL_ORB_HERESY_ORB_RELEASE_MS || t >= ASTRAL_ORB_HERESY_MERGE_END_MS) {
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) this.orbSlots[i]!.visual.active = false;
    } else if (t < ASTRAL_ORB_HERESY_SINGULARITY_START_MS) {
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) {
        const slot = this.orbSlots[i]!; const v = slot.visual;
        evalContinuousOrbitPos(i, t, stageX, stageY, defX, defY, safeCeil, this.orbitPosScratch);
        v.active = true; v.radiusPx = 4.4 + i * 0.3; v.spinRad = t * 0.012 * (i === 1 ? -1 : 1); v.alpha = 1;
        v.x = this.orbitPosScratch[0]!; v.y = this.orbitPosScratch[1]!;
        this.pushOrbTrail(slot, v.x, v.y, t);
      }
    } else {
      const mU = clamp01((t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / mergeDurMs);
      const decay = Math.pow(1 - mU, 1.35); const squashBlend = smoothstep01(mU / 0.25);
      const maxSpiralY = Math.max(12, Math.min(plan.singY - (safeCeil + 8), (ARENA_FLOOR_Y - 8) - plan.singY));
      for (let i = 0; i < ASTRAL_ORB_HERESY_ORB_COUNT; i += 1) {
        const slot = this.orbSlots[i]!; const v = slot.visual;
        evalContinuousOrbitPos(i, ASTRAL_ORB_HERESY_SINGULARITY_START_MS, stageX, stageY, defX, defY, safeCeil, this.orbitPosScratch);
        const dx0 = this.orbitPosScratch[0]! - plan.singX; const dy0 = this.orbitPosScratch[1]! - plan.singY;
        const r0 = Math.max(1, Math.hypot(dx0, dy0)); const aCur = Math.atan2(dy0, dx0) + (mU * 0.75 + mU * mU * 1.45) * TAU;
        const rCur = r0 * decay; const yRatio = 1 + (Math.min(0.68, maxSpiralY / r0) - 1) * squashBlend;
        v.active = true; v.radiusPx = 4.5 * (1 - mU * 0.55); v.alpha = 1 - mU * 0.45;
        v.x = plan.singX + Math.cos(aCur) * rCur; v.y = softClampY(plan.singY + Math.sin(aCur) * rCur * yRatio, safeCeil + 7, ARENA_FLOOR_Y - 7);
        this.pushOrbTrail(slot, v.x, v.y, t);
      }
    }

    const sing = this.singularityScratch;
    if (!this.supernovaFired && t >= ASTRAL_ORB_HERESY_SINGULARITY_START_MS && t < ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
      const mergeEndSpin = mergeDurMs * ORBIT_BASE_OMEGA;
      sing.active = true; sing.x = plan.singX; sing.y = plan.singY; sing.safeCeilingY = safeCeil;
      if (t < ASTRAL_ORB_HERESY_MERGE_END_MS) {
        const mU = clamp01((t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) / mergeDurMs);
        sing.radiusPx = plan.maxRadiusPx * smoothstep01(Math.pow(mU, 1.15));
        sing.spinRad = (t - ASTRAL_ORB_HERESY_SINGULARITY_START_MS) * ORBIT_BASE_OMEGA;
        sing.inhaleProgress = mU * 0.4; sing.compressProgress = 0; sing.pinpointProgress = 0; sing.glintProgress = 0;
      } else if (t < ASTRAL_ORB_HERESY_PINPOINT_START_MS) {
        const compDur = ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_MERGE_END_MS;
        const cU = clamp01((t - ASTRAL_ORB_HERESY_MERGE_END_MS) / compDur);
        const shrink = sampleEventHorizonCompression(cU);
        sing.radiusPx = PINPOINT_RADIUS_PX + (plan.maxRadiusPx - PINPOINT_RADIUS_PX) * (1 - shrink);
        sing.spinRad = mergeEndSpin + ORBIT_BASE_OMEGA * compDur * (cU + (2.5 / 3) * cU * cU * cU);
        sing.inhaleProgress = 0.4 + 0.6 * cU; sing.compressProgress = cU; sing.pinpointProgress = 0; sing.glintProgress = 0;
      } else {
        const pU = clamp01((t - ASTRAL_ORB_HERESY_PINPOINT_START_MS) / ASTRAL_ORB_HERESY_SILENCE_DURATION_MS);
        sing.radiusPx = PINPOINT_RADIUS_PX;
        sing.spinRad = mergeEndSpin + ORBIT_BASE_OMEGA * (ASTRAL_ORB_HERESY_PINPOINT_START_MS - ASTRAL_ORB_HERESY_MERGE_END_MS) * (1 + 2.5 / 3);
        sing.inhaleProgress = 1; sing.compressProgress = 1; sing.pinpointProgress = Math.max(0.01, pU); sing.glintProgress = pU;
      }
    } else { sing.active = false; }
  }

  private stepDefenderDragAndBlast(t: number, input: AstralOrbHeresyStepInput, plan: AstralOrbHeresySingularityPlan, hTier: HeresyVisualTier): void {
    const rig = input.defenderRig; const arch = rig.getArchetypeId(); const spec = ARCHETYPE_SPECS[arch];
    if (this.defSkidActive && this.defPlan) { this.stepDefenderBlastSkid(input, hTier); return; }

    if (this.hit3FlinchElapsedMs >= 0 && t < ASTRAL_ORB_HERESY_MERGE_END_MS) {
      this.hit3FlinchElapsedMs += input.simDtMs; const fu = clamp01(this.hit3FlinchElapsedMs / 180);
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
        tremor = Math.sin((t - ASTRAL_ORB_HERESY_MERGE_END_MS) * 0.34) * (isHeavy ? 1.0 : 1.55);
        curX = input.defenderHomeX + tremor;
      } else if (t < ASTRAL_ORB_HERESY_DRAG_END_MS) {
        const du = clamp01((t - ASTRAL_ORB_HERESY_DRAG_START_MS) / (ASTRAL_ORB_HERESY_DRAG_END_MS - ASTRAL_ORB_HERESY_DRAG_START_MS));
        tremor = Math.sin(t * 0.09) * (isHeavy ? 0.55 : 0.9) * (1 - du * 0.6);
        curX = input.defenderHomeX - plan.dragDistPx * smoothstep01(Math.pow(du, 0.92)) + tremor;
      } else { curX = plan.dragTargetX; }
      rig.setRootX(curX); rig.setAirborneLiftPx(0); rig.setIKOverride(null); rig.setLegOverride(null);

      const braceU = clamp01((t - ASTRAL_ORB_HERESY_MERGE_END_MS) / (ASTRAL_ORB_HERESY_DRAG_END_MS - ASTRAL_ORB_HERESY_MERGE_END_MS));
      const lean = arch === 'ColossalPinnacle' ? -0.15 : isHeavy ? -0.22 : -0.32;
      rig.setCustomPose(clampJointPose({
        ...base, pelvisDropPx: spec.isFloating ? 0 : base.pelvisDropPx + (isHeavy ? 2.6 : 4.0),
        torsoLeanRad: lean * (0.72 + 0.28 * braceU), headNodRad: -0.18,
        frontShoulderRad: isHeavy ? 0.48 : 0.78, frontElbowFlexRad: isHeavy ? 1.08 : 1.18,
        backShoulderRad: isHeavy ? 0.32 : 0.46, backElbowFlexRad: isHeavy ? 0.88 : 0.98,
        frontFootOffsetX: base.frontFootOffsetX - (isHeavy ? 2.4 : 4.2), backFootOffsetX: base.backFootOffsetX + (isHeavy ? 1.8 : 3.0),
        clothSwayBias: t >= ASTRAL_ORB_HERESY_PINPOINT_START_MS ? -0.4 : -2.4,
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
