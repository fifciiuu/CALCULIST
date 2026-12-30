import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type GroundedStrideLegSample, solveGroundedStrideLegOverride } from '../physics/footwork_solver.ts';
import { computeTotalMassKg } from '../physics/kinematics_solver.ts';
import { RUNWAY_EDGE_MARGIN_PX } from '../physics/physics_types.ts';
import { type HeresyVisualTier, OBSIDIAN_CRIMSON_PALETTE, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateDefenderReactionPose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId, type SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset } from './battle_types.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import { type DefenderSkidTracker, lerpJointPoseRaw, smoothstep01, triggerDefenderCoulombSkid } from './defender_recovery.ts';
import { getArenaRightBound } from './dodge_death.ts';
import { computeShoveImpulseForTargetDistance } from './sword_heresy_runtime.ts';

export const AXE_HERESY_HIT2_BLAST_DESKTOP_PX = 32;
export const AXE_HERESY_HIT2_BLAST_PORTRAIT_PX = 16;
export const AXE_HERESY_COLOSSAL_STEP_IN_PX = 10;
export const AXE_HERESY_STEP_START_MS = 1100;
export const AXE_HERESY_HOOK_CATCH_MS = 1470;
export const AXE_HERESY_TUG_START_MS = 1510;
export const AXE_HERESY_YANK_HIT_MS = 1640;
export const AXE_HERESY_YANK_DURATION_MS = 240;
export const AXE_HERESY_YANK_SETTLE_MS = AXE_HERESY_YANK_HIT_MS + AXE_HERESY_YANK_DURATION_MS;
export const AXE_HERESY_CLASH_START_MS = 2690;
export const AXE_HERESY_CLASH_DURATION_MS = 760;
export const AXE_HERESY_HIT4_ABS_MS = 3470;

export const AXE_HERESY_YANK_PULL_PX: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 26, ClockworkConstruct: 26, FloatingCaster: 26, HeavyBrute: 16, ColossalPinnacle: 8,
};

const AXE_HERESY_BLAST_WEIGHT_SCALE: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 1.0, FloatingCaster: 1.0, ClockworkConstruct: 0.875, HeavyBrute: 0.625, ColossalPinnacle: 0.34,
};

export interface AxeHeresyYankPlan {
  readonly hookStepX: number; readonly defenderYankDeltaX: number; readonly defenderFinalX: number;
  readonly clashHeroX: number; readonly heroStepInFromDashPx: number;
}
export interface AxeHeresyStepResult { overrideHeroX: number | null; recoveryStartX: number | null; }

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export function computeAxeHeresyHit2BlastDistancePx(
  archetype: SkeletonArchetypeId, lanePreset: LanePreset, defenderHomeX: number,
): number {
  const base = lanePreset === 'portrait' ? AXE_HERESY_HIT2_BLAST_PORTRAIT_PX : AXE_HERESY_HIT2_BLAST_DESKTOP_PX;
  const scaled = archetype === 'ColossalPinnacle' && lanePreset === 'portrait'
    ? 8 : base * AXE_HERESY_BLAST_WEIGHT_SCALE[archetype];
  const defHalfW = ARCHETYPE_SPECS[archetype].hurtboxHalfWidthPx;
  const maxRightX = getArenaRightBound(lanePreset) - defHalfW - RUNWAY_EDGE_MARGIN_PX;
  return Math.max(4, Math.min(scaled, Math.max(4, maxRightX - defenderHomeX)));
}

export function computeAxeHeresyYankPlan(input: {
  readonly defenderArchetype: SkeletonArchetypeId; readonly lanePreset: LanePreset;
  readonly attackerHomeX: number; readonly dashX: number;
  readonly defenderCurrentX: number; readonly defenderHomeX: number;
}): AxeHeresyYankPlan {
  const arch = input.defenderArchetype;
  const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const defenderFinalX = Math.max(input.attackerHomeX + 34 + defHalfW, input.defenderCurrentX - AXE_HERESY_YANK_PULL_PX[arch]);
  const rawHookX = input.defenderCurrentX + defHalfW * 0.42 - 35.5;
  const maxHookX = input.defenderCurrentX - defHalfW - 18;
  const hookStepX = clamp(rawHookX, input.dashX, Math.max(input.dashX, maxHookX));
  const clashHeroX = arch === 'ColossalPinnacle'
    ? Math.min(defenderFinalX - defHalfW - 18, input.dashX + AXE_HERESY_COLOSSAL_STEP_IN_PX)
    : clamp(defenderFinalX - (38 + defHalfW), input.attackerHomeX + 12, defenderFinalX - defHalfW - 22);
  return {
    hookStepX, defenderYankDeltaX: defenderFinalX - input.defenderCurrentX,
    defenderFinalX, clashHeroX, heroStepInFromDashPx: clashHeroX - input.dashX,
  };
}

export function spawnBootPlowFrictionSparks(
  pools: RenderPools, rng: SeededRng, x: number, floorY: number = ARENA_FLOOR_Y,
  heresyTier: HeresyVisualTier = 'heresy', count = 4,
): void {
  const rimHex = resolveHeresyRimHex(heresyTier);
  for (let i = 0; i < count; i += 1) {
    const dir = i % 2 === 0 ? 1 : -1;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 120 + rng.nextInt(0, 75), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel', x: x + (rng.next() - 0.5) * 8, y: floorY - 1 - rng.next() * 2,
      vx: dir * (22 + rng.next() * 34), vy: -16 - rng.next() * 28, gravityPxPerSec2: 190, dragPerSec: 2.2,
      sizePx: 1, colorHex: i === 0 ? '#fff3b0' : i % 2 === 0 ? '#f5b855' : rimHex,
      lightColorHex: i % 2 === 0 ? '#f5b855' : rimHex, lightRadiusPx: 4, lightIntensity: 0.24, glowBands: 2,
    });
  }
}

export function spawnAxeHeresyFloorCrushShockwave(
  pools: RenderPools, rng: SeededRng, x: number, floorY: number = ARENA_FLOOR_Y,
  heresyTier: HeresyVisualTier = 'heresy',
): void {
  const rimHex = resolveHeresyRimHex(heresyTier);
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 200, layer: 'front', shape: 'ring',
    x, y: floorY - 15, vx: 0, vy: 0, sizePx: 8,
    colorHex: rimHex, lightColorHex: rimHex, lightRadiusPx: 12, lightIntensity: 0.48, glowBands: 2,
  });
  for (let i = 0; i < 14; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const isCrimson = i % 3 === 0;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 180 + rng.nextInt(0, 110), layer: 'front',
      shape: i % 2 === 0 ? 'shard' : 'spark_line', x: x + side * (2 + rng.next() * 6), y: floorY - 2 - rng.next() * 2,
      vx: side * (42 + rng.next() * 76), vy: -28 - rng.next() * 48, gravityPxPerSec2: 240, dragPerSec: 1.9,
      sizePx: isCrimson ? 1 : 2, colorHex: isCrimson ? rimHex : i % 2 === 0 ? OBSIDIAN_CRIMSON_PALETTE.voidCoreHex : '#9da7bd',
      lightColorHex: isCrimson ? rimHex : undefined, lightRadiusPx: isCrimson ? 5 : 0, lightIntensity: isCrimson ? 0.3 : 0, glowBands: 2,
    });
  }
  spawnGroundDustFx(pools, rng, x, floorY, 9, '#5e566e');
}

export class AxeHeresyRuntime {
  private readonly stepScratch: AxeHeresyStepResult = { overrideHeroX: null, recoveryStartX: null };
  private readonly strideScratch: GroundedStrideLegSample = {
    rearBootLiftPx: 0, frontBootLiftPx: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0, stepIndex: -1,
  };
  private hookPlan: AxeHeresyYankPlan | null = null;
  private yankActive = false;
  private yankStartDefX = 0;
  private yankEndDefX = 0;
  private yankDustAccumMs = 0;
  private yankKneelingHold = false;
  private yankStartPose: ReturnType<SkeletonRig['getSolvedFrame']>['pose'] | null = null;
  private legOverrideActive = false;
  private lastPursuitStepIdx = -1;
  private lastYankStepIdx = -1;

  reset(): void {
    this.hookPlan = null; this.yankActive = false; this.yankStartDefX = 0; this.yankEndDefX = 0;
    this.yankDustAccumMs = 0; this.yankKneelingHold = false; this.yankStartPose = null;
    this.legOverrideActive = false; this.lastPursuitStepIdx = -1; this.lastYankStepIdx = -1;
  }

  onHitGate(input: {
    readonly clipId: string; readonly hitIndex: number; readonly triggerLethalNow: boolean;
    readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number;
    readonly lanePreset: LanePreset; readonly defenderRig: SkeletonRig; readonly defenderWeapon: WeaponId | null;
    readonly defenderSkid: DefenderSkidTracker; readonly pools: RenderPools; readonly rng: SeededRng;
    readonly heresyTier: HeresyVisualTier;
  }): boolean {
    if (input.clipId !== 'axe_heresy_crit') return false;
    const arch = input.defenderRig.getArchetypeId();
    const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;

    if (input.hitIndex === 1) {
      if (input.triggerLethalNow) return true;
      const dist = computeAxeHeresyHit2BlastDistancePx(arch, input.lanePreset, input.defenderHomeX);
      const impulse = computeShoveImpulseForTargetDistance(dist, computeTotalMassKg(arch, 'medium', input.defenderWeapon ?? undefined));
      const boundX = input.defenderHomeX + dist + defHalfW + RUNWAY_EDGE_MARGIN_PX;
      triggerDefenderCoulombSkid(input.defenderSkid, input.defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, impulse, {
        startX: input.defenderRig.getRootX(), boundX, direction: 1, holdAtEnd: true,
      });
      return true;
    }

    if (input.hitIndex === 2) {
      input.defenderSkid.active = false; input.defenderSkid.returning = false;
      input.defenderSkid.holdAtEnd = false; input.defenderSkid.params = null;
      if (input.triggerLethalNow) return true;
      const curDefX = input.defenderRig.getRootX();
      this.hookPlan = computeAxeHeresyYankPlan({
        defenderArchetype: arch, lanePreset: input.lanePreset, attackerHomeX: input.attackerHomeX,
        dashX: input.dashX, defenderCurrentX: curDefX, defenderHomeX: input.defenderHomeX,
      });
      this.yankActive = true; this.yankStartDefX = curDefX; this.yankEndDefX = this.hookPlan.defenderFinalX;
      this.yankDustAccumMs = 45; this.yankKneelingHold = true; this.yankStartPose = input.defenderRig.getSolvedFrame().pose;
      if (!ARCHETYPE_SPECS[arch].isFloating) {
        spawnBootPlowFrictionSparks(input.pools, input.rng, curDefX, ARENA_FLOOR_Y, input.heresyTier, 6);
        spawnGroundDustFx(input.pools, input.rng, curDefX, ARENA_FLOOR_Y, 6, '#9b93a8');
      }
      return true;
    }

    if (input.hitIndex === 3) {
      this.yankActive = false; this.yankKneelingHold = false;
      spawnAxeHeresyFloorCrushShockwave(input.pools, input.rng, input.defenderRig.getRootX(), ARENA_FLOOR_Y, input.heresyTier);
      if (!input.triggerLethalNow) {
        const curX = input.defenderRig.getRootX();
        if (Math.abs(curX - input.defenderHomeX) > 0.75) {
          const dir: 1 | -1 = curX > input.defenderHomeX ? -1 : 1;
          triggerDefenderCoulombSkid(input.defenderSkid, input.defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon, 0.1, {
            startX: curX, boundX: input.defenderHomeX + dir * (defHalfW + RUNWAY_EDGE_MARGIN_PX), direction: dir, holdAtEnd: false,
          });
        }
      }
      return false;
    }
    return false;
  }

  stepLiveAction(input: {
    readonly clipId: string | null; readonly elapsedMs: number; readonly simDtMs: number;
    readonly attackerHomeX: number; readonly dashX: number; readonly defenderHomeX: number;
    readonly lanePreset: LanePreset; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker; readonly idleIdx: number; readonly pools: RenderPools;
    readonly rng: SeededRng; readonly heresyTier: HeresyVisualTier;
  }): AxeHeresyStepResult {
    const out = this.stepScratch;
    out.overrideHeroX = null; out.recoveryStartX = null;
    if (input.clipId !== 'axe_heresy_crit') return out;
    const t = input.elapsedMs;
    if (t < AXE_HERESY_STEP_START_MS) return out;

    if (!this.hookPlan) {
      const defRefX = input.defenderSkid.active && input.defenderSkid.params && input.defenderSkid.params.direction > 0
        ? input.defenderSkid.startX + input.defenderSkid.params.totalDistancePx : input.defenderRig.getRootX();
      this.hookPlan = computeAxeHeresyYankPlan({
        defenderArchetype: input.defenderRig.getArchetypeId(), lanePreset: input.lanePreset,
        attackerHomeX: input.attackerHomeX, dashX: input.dashX, defenderCurrentX: defRefX, defenderHomeX: input.defenderHomeX,
      });
    }

    const plan = this.hookPlan;
    const atkArch = input.attackerRig.getArchetypeId();
    const atkFloating = ARCHETYPE_SPECS[atkArch].isFloating;
    if (t < AXE_HERESY_HOOK_CATCH_MS) {
      const rawU = clamp((t - AXE_HERESY_STEP_START_MS) / (AXE_HERESY_HOOK_CATCH_MS - AXE_HERESY_STEP_START_MS), 0, 1);
      const u = smoothstep01(rawU);
      const curHeroX = input.dashX + (plan.hookStepX - input.dashX) * u;
      out.overrideHeroX = curHeroX;
      const dist = Math.max(8, Math.abs(plan.hookStepX - input.dashX));
      const stride = solveGroundedStrideLegOverride(atkArch, 1, rawU, dist, this.strideScratch);
      input.attackerRig.setLegOverride(stride);
      this.legOverrideActive = true;
      if (!atkFloating && stride.stepIndex !== this.lastPursuitStepIdx) {
        this.lastPursuitStepIdx = stride.stepIndex;
        spawnGroundDustFx(input.pools, input.rng, curHeroX, ARENA_FLOOR_Y, 4, '#9b93a8');
      }
    } else if (t < AXE_HERESY_YANK_HIT_MS) {
      out.overrideHeroX = plan.hookStepX;
      const braceU = clamp((t - AXE_HERESY_HOOK_CATCH_MS) / (AXE_HERESY_YANK_HIT_MS - AXE_HERESY_HOOK_CATCH_MS), 0, 1);
      const stride = solveGroundedStrideLegOverride(atkArch, 0, braceU, 0, this.strideScratch);
      input.attackerRig.setLegOverride(stride);
      this.legOverrideActive = true;
    } else if (t < AXE_HERESY_YANK_SETTLE_MS) {
      const rawU = clamp((t - AXE_HERESY_YANK_HIT_MS) / AXE_HERESY_YANK_DURATION_MS, 0, 1);
      const curHeroX = plan.hookStepX + (plan.clashHeroX - plan.hookStepX) * (1 - Math.pow(1 - rawU, 3));
      out.overrideHeroX = curHeroX;
      const deltaX = plan.clashHeroX - plan.hookStepX;
      const dir: 1 | -1 | 0 = deltaX < -1.5 ? -1 : deltaX > 1.5 ? 1 : 0;
      const stride = solveGroundedStrideLegOverride(atkArch, dir, rawU, Math.abs(deltaX), this.strideScratch);
      input.attackerRig.setLegOverride(stride);
      this.legOverrideActive = true;
      if (!atkFloating && stride.stepIndex !== this.lastYankStepIdx) {
        this.lastYankStepIdx = stride.stepIndex;
        spawnGroundDustFx(input.pools, input.rng, curHeroX, ARENA_FLOOR_Y, 4, '#9b93a8');
      }
    } else {
      out.overrideHeroX = plan.clashHeroX;
      if (this.legOverrideActive) {
        this.legOverrideActive = false;
        input.attackerRig.setLegOverride(null);
      }
    }
    out.recoveryStartX = plan.clashHeroX;

    if (this.yankActive) {
      const rawU = clamp((t - AXE_HERESY_YANK_HIT_MS) / AXE_HERESY_YANK_DURATION_MS, 0, 1);
      const curDefX = this.yankStartDefX + (this.yankEndDefX - this.yankStartDefX) * smoothstep01(rawU);
      input.defenderRig.setRootX(curDefX);
      const arch = input.defenderRig.getArchetypeId();
      const kneelPose = evaluateDefenderReactionPose(arch, 'death_kneel', input.idleIdx);
      input.defenderRig.setIKOverride(null);
      input.defenderRig.setCustomPose(lerpJointPoseRaw(this.yankStartPose ?? kneelPose, kneelPose, smoothstep01(rawU), arch), 0);
      if (!ARCHETYPE_SPECS[arch].isFloating && rawU < 0.92) {
        this.yankDustAccumMs += input.simDtMs;
        while (this.yankDustAccumMs >= 46) {
          this.yankDustAccumMs -= 46;
          spawnGroundDustFx(input.pools, input.rng, curDefX, ARENA_FLOOR_Y, 4, '#9b93a8');
          spawnBootPlowFrictionSparks(input.pools, input.rng, curDefX, ARENA_FLOOR_Y, input.heresyTier, 2);
        }
      }
      if (rawU >= 1) { this.yankActive = false; input.defenderRig.setRootX(this.yankEndDefX); }
    } else if (this.yankKneelingHold && t >= AXE_HERESY_YANK_SETTLE_MS && t < AXE_HERESY_CLASH_START_MS) {
      input.defenderRig.setRootX(this.yankEndDefX);
      input.defenderRig.setIKOverride(null);
      input.defenderRig.setCustomPose(evaluateDefenderReactionPose(input.defenderRig.getArchetypeId(), 'death_kneel', input.idleIdx), 0);
    } else if (t >= AXE_HERESY_CLASH_START_MS) {
      this.yankKneelingHold = false;
    }
    return out;
  }
}
