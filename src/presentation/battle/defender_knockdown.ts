import {
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeStancePose,
} from '../render/melee_poses.ts';
import {
  ARCHETYPE_SPECS,
  type SkeletonArchetypeId,
  type SkeletonRig,
  clampJointPose,
} from '../render/skeletons.ts';
import type { FloorSlamPancakePhase } from './battle_types.ts';
import { POST_RETURN_STANDUP_DELAY_MS } from './choreographer_fx.ts';

export const AXE_BRIEF_CRUSH_DOWN_MS = 95;
export const AXE_BRIEF_CRUSH_HOLD_MS = 220;
export const AXE_BRIEF_CRUSH_RECOVER_MS = 205;

export const GREATSWORD_PANCAKE_SLAM_MS = 90;
export const GREATSWORD_PANCAKE_KNEEL_RISE_MS = 140;
export const GREATSWORD_PANCAKE_STAND_MS = 185;

export const GRAVITY_KNEE_BUCKLE_DOWN_MS = 100;
export const GRAVITY_KNEE_BUCKLE_HOLD_MS = 260;
export const GRAVITY_KNEE_BUCKLE_RECOVER_MS = 240;

export type GravityKneeBucklePhase = 'none' | 'buckle_down' | 'buckle_hold' | 'recover';

export interface GravityKneeBuckleTracker {
  active: boolean;
  phase: GravityKneeBucklePhase;
  elapsedMs: number;
  targetCollapse: number;
  peakCompressionPx: number;
  dustFired: boolean;
}

export interface BriefFloorCrushTracker {
  active: boolean;
  phase: 'none' | 'crush_down' | 'grounded_brief' | 'recover';
  elapsedMs: number;
  targetCollapse: number;
  dustFired: boolean;
}

export interface FloorSlamPancakeTracker {
  active: boolean;
  phase: FloorSlamPancakePhase;
  elapsedMs: number;
  postReturnWaitMs: number;
  targetCollapse: number;
  dustFired: boolean;
  lethal: boolean;
}

export function createBriefFloorCrushTracker(): BriefFloorCrushTracker {
  return {
    active: false,
    phase: 'none',
    elapsedMs: 0,
    targetCollapse: 0,
    dustFired: false,
  };
}

export function createFloorSlamPancakeTracker(): FloorSlamPancakeTracker {
  return {
    active: false,
    phase: 'none',
    elapsedMs: 0,
    postReturnWaitMs: 0,
    targetCollapse: 0,
    dustFired: false,
    lethal: false,
  };
}

export function getFloorSlamPancakeTargetCollapse(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 0.24;
  if (arch === 'HeavyBrute') return 0.56;
  if (arch === 'ClockworkConstruct') return 0.9;
  return 0.96;
}

export function triggerDefenderBriefFloorCrush(
  crush: BriefFloorCrushTracker,
  defenderRig: SkeletonRig,
  idleIdx: number,
): void {
  const arch = defenderRig.getArchetypeId();
  const targetCollapse = arch === 'ColossalPinnacle' ? 0.16 : arch === 'HeavyBrute' ? 0.42 : 0.85;
  crush.active = true;
  crush.phase = 'crush_down';
  crush.elapsedMs = 0;
  crush.targetCollapse = targetCollapse;
  crush.dustFired = false;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const poseKind = arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_kneel' : 'floor_down';
  defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, poseKind, idleIdx), 32);
}

export function stepDefenderBriefFloorCrush(
  crush: BriefFloorCrushTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
): boolean {
  if (!crush.active) return false;
  const arch = defenderRig.getArchetypeId();
  crush.elapsedMs += simDtMs;

  if (crush.phase === 'crush_down') {
    const u = Math.min(1, crush.elapsedMs / AXE_BRIEF_CRUSH_DOWN_MS);
    defenderRig.setCollapseProgress(crush.targetCollapse * (1 - (1 - u) * (1 - u)));
    if (u >= 1) {
      crush.phase = 'grounded_brief';
      crush.elapsedMs = 0;
      if (!crush.dustFired) {
        crush.dustFired = true;
        onGroundDust(defenderHomeX, 8, '#c6d4e1');
      }
    }
    return true;
  }

  if (crush.phase === 'grounded_brief') {
    defenderRig.setCollapseProgress(crush.targetCollapse);
    if (crush.elapsedMs >= AXE_BRIEF_CRUSH_HOLD_MS) {
      crush.phase = 'recover';
      crush.elapsedMs = 0;
      defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, 'stand_up', idleIdx), 60);
    }
    return true;
  }

  const ru = Math.min(1, crush.elapsedMs / AXE_BRIEF_CRUSH_RECOVER_MS);
  defenderRig.setCollapseProgress(crush.targetCollapse * (1 - ru));
  if (ru >= 1) {
    crush.active = false;
    crush.phase = 'none';
    crush.elapsedMs = 0;
    defenderRig.setCollapseProgress(0);
    if (defenderWeapon) defenderRig.setCustomPose(evaluateMeleeStancePose(arch, defenderWeapon, idleIdx), 65);
    else defenderRig.setPose('idle', { blendMs: 65 });
  }
  return true;
}

export function triggerDefenderFloorSlamPancake(
  pancake: FloorSlamPancakeTracker,
  defenderRig: SkeletonRig,
  idleIdx: number,
  lethal = false,
): void {
  const arch = defenderRig.getArchetypeId();
  pancake.active = true;
  pancake.phase = 'slam_down';
  pancake.elapsedMs = 0;
  pancake.postReturnWaitMs = 0;
  pancake.targetCollapse = lethal ? 1 : getFloorSlamPancakeTargetCollapse(arch);
  pancake.dustFired = false;
  pancake.lethal = lethal;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const poseKind = lethal
    ? 'death_flat'
    : arch === 'ColossalPinnacle' || arch === 'HeavyBrute'
      ? 'death_kneel'
      : 'floor_down';
  defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, poseKind, lethal ? 0 : idleIdx), 28);
}

export function stepDefenderFloorSlamPancake(
  pancake: FloorSlamPancakeTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  heroReturnedHome: boolean,
  idleIdx: number,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
  onStartCollapse?: (groundedFlat?: boolean) => void,
): boolean {
  if (!pancake.active) return false;
  const arch = defenderRig.getArchetypeId();
  pancake.elapsedMs += simDtMs;

  if (pancake.phase === 'slam_down') {
    const u = Math.min(1, pancake.elapsedMs / GREATSWORD_PANCAKE_SLAM_MS);
    const eased = 1 - (1 - u) * (1 - u);
    defenderRig.setCollapseProgress(pancake.targetCollapse * eased);
    if (u >= 1) {
      if (!pancake.dustFired) {
        pancake.dustFired = true;
        onGroundDust(defenderHomeX, arch === 'ColossalPinnacle' ? 12 : 10, '#c6d4e1');
      }
      if (pancake.lethal) {
        pancake.active = false;
        pancake.phase = 'none';
        pancake.elapsedMs = 0;
        pancake.postReturnWaitMs = 0;
        defenderRig.setCollapseProgress(1);
        onStartCollapse?.(true);
        return true;
      }
      pancake.phase = 'grounded_pancake';
      pancake.elapsedMs = 0;
      pancake.postReturnWaitMs = 0;
    }
    return true;
  }

  if (pancake.phase === 'grounded_pancake') {
    defenderRig.setCollapseProgress(pancake.targetCollapse);
    if (heroReturnedHome) {
      pancake.postReturnWaitMs += simDtMs;
      if (pancake.postReturnWaitMs >= POST_RETURN_STANDUP_DELAY_MS) {
        if (arch === 'ColossalPinnacle' || arch === 'HeavyBrute') {
          pancake.phase = 'stand_up';
          pancake.elapsedMs = 0;
          defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, 'stand_up', idleIdx), 75);
        } else {
          pancake.phase = 'kneel_rise';
          pancake.elapsedMs = 0;
          defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, 'death_kneel', idleIdx), 65);
        }
      }
    }
    return true;
  }

  if (pancake.phase === 'kneel_rise') {
    const ku = Math.min(1, pancake.elapsedMs / GREATSWORD_PANCAKE_KNEEL_RISE_MS);
    const midCollapse = pancake.targetCollapse * (1 - 0.55 * ku);
    defenderRig.setCollapseProgress(midCollapse);
    if (ku >= 1) {
      pancake.phase = 'stand_up';
      pancake.elapsedMs = 0;
      defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, 'stand_up', idleIdx), 70);
    }
    return true;
  }

  const standDur = arch === 'ColossalPinnacle' ? 250 : arch === 'HeavyBrute' ? 230 : GREATSWORD_PANCAKE_STAND_MS;
  const startCollapse =
    arch === 'ColossalPinnacle' || arch === 'HeavyBrute'
      ? pancake.targetCollapse
      : pancake.targetCollapse * 0.45;
  const su = Math.min(1, pancake.elapsedMs / standDur);
  defenderRig.setCollapseProgress(startCollapse * (1 - su));
  if (su >= 1) {
    pancake.active = false;
    pancake.phase = 'none';
    pancake.elapsedMs = 0;
    pancake.postReturnWaitMs = 0;
    defenderRig.setCollapseProgress(0);
    if (defenderWeapon) defenderRig.setCustomPose(evaluateMeleeStancePose(arch, defenderWeapon, idleIdx), 70);
    else defenderRig.setPose('idle', { blendMs: 70 });
  }
  return true;
}

export function createGravityKneeBuckleTracker(): GravityKneeBuckleTracker {
  return {
    active: false,
    phase: 'none',
    elapsedMs: 0,
    targetCollapse: 0,
    peakCompressionPx: 0,
    dustFired: false,
  };
}

export function getGravityKneeBuckleTargetCollapse(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 0.14;
  if (arch === 'FloatingCaster') return 0.2;
  if (arch === 'HeavyBrute') return 0.26;
  if (arch === 'ClockworkConstruct') return 0.28;
  return 0.34;
}

export function getGravityKneeBuckleCompressionPx(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 3.2;
  if (arch === 'FloatingCaster') return 7.8;
  if (arch === 'HeavyBrute') return 5.2;
  if (arch === 'ClockworkConstruct') return 5.6;
  return 7.0;
}

function buildGravityKneeBucklePose(arch: SkeletonArchetypeId, idleIdx: number, compressionPx: number) {
  const spec = ARCHETYPE_SPECS[arch];
  const base = evaluateDefenderReactionPose(arch, 'death_kneel', idleIdx);
  return clampJointPose(
    {
      ...base,
      rootOffsetX: 0,
      pelvisDropPx: spec.isFloating ? 0 : base.pelvisDropPx + compressionPx * 0.65,
      hoverOffsetPx: spec.isFloating ? base.hoverOffsetPx - compressionPx : 0,
      torsoLeanRad: spec.isFloating ? 0.22 : 0.34,
      headNodRad: 0.28,
      frontShoulderRad: 0.48,
      frontElbowFlexRad: 1.24,
      backShoulderRad: 0.62,
      backElbowFlexRad: 1.18,
      clothSwayBias: -1.4,
    },
    spec,
  );
}

export function triggerDefenderGravityKneeBuckle(
  buckle: GravityKneeBuckleTracker,
  defenderRig: SkeletonRig,
  idleIdx: number,
): void {
  const arch = defenderRig.getArchetypeId();
  buckle.active = true;
  buckle.phase = 'buckle_down';
  buckle.elapsedMs = 0;
  buckle.targetCollapse = getGravityKneeBuckleTargetCollapse(arch);
  buckle.peakCompressionPx = getGravityKneeBuckleCompressionPx(arch);
  buckle.dustFired = false;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  defenderRig.setCustomPose(buildGravityKneeBucklePose(arch, idleIdx, buckle.peakCompressionPx), 30);
}

export function stepDefenderGravityKneeBuckle(
  buckle: GravityKneeBuckleTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
): boolean {
  if (!buckle.active) return false;
  const arch = defenderRig.getArchetypeId();
  buckle.elapsedMs += simDtMs;

  if (buckle.phase === 'buckle_down') {
    const u = Math.min(1, buckle.elapsedMs / GRAVITY_KNEE_BUCKLE_DOWN_MS);
    defenderRig.setCollapseProgress(buckle.targetCollapse * (1 - (1 - u) * (1 - u)));
    if (u >= 1) {
      buckle.phase = 'buckle_hold';
      buckle.elapsedMs = 0;
      if (!buckle.dustFired) {
        buckle.dustFired = true;
        onGroundDust(defenderHomeX, arch === 'ColossalPinnacle' ? 10 : 8, '#c6d4e1');
      }
    }
    return true;
  }

  if (buckle.phase === 'buckle_hold') {
    defenderRig.setCollapseProgress(buckle.targetCollapse);
    if (buckle.elapsedMs >= GRAVITY_KNEE_BUCKLE_HOLD_MS) {
      buckle.phase = 'recover';
      buckle.elapsedMs = 0;
      defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, 'stand_up', idleIdx), 75);
    }
    return true;
  }

  const ru = Math.min(1, buckle.elapsedMs / GRAVITY_KNEE_BUCKLE_RECOVER_MS);
  defenderRig.setCollapseProgress(buckle.targetCollapse * (1 - ru));
  if (ru >= 1) {
    buckle.active = false;
    buckle.phase = 'none';
    buckle.elapsedMs = 0;
    defenderRig.setCollapseProgress(0);
    if (defenderWeapon) defenderRig.setCustomPose(evaluateMeleeStancePose(arch, defenderWeapon, idleIdx), 70);
    else defenderRig.setPose('idle', { blendMs: 70 });
  }
  return true;
}
