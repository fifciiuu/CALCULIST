import {
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
} from '../render/melee_poses.ts';
import {
  ARCHETYPE_SPECS,
  type JointPose,
  type SkeletonArchetypeId,
  type SkeletonRig,
  clampJointPose,
} from '../render/skeletons.ts';
import type { FloorSlamPancakePhase } from './battle_types.ts';
import { POST_RETURN_STANDUP_DELAY_MS } from './choreographer_fx.ts';
import {
  applyThreeBeatGetUpFrame,
  lerpJointPoseRaw,
  resolveDefenderStandingPose,
  sampleThreeBeatGetUp,
  smoothstep01,
} from './defender_recovery.ts';

export const AXE_BRIEF_CRUSH_DOWN_MS = 95;
export const AXE_BRIEF_CRUSH_HOLD_MS = 220;
export const AXE_BRIEF_CRUSH_RECOVER_MS = 320;

export const GREATSWORD_PANCAKE_SLAM_MS = 90;
export const GREATSWORD_PANCAKE_KNEEL_RISE_MS = 165;
export const GREATSWORD_PANCAKE_STAND_MS = 235;
export const GREATSWORD_PANCAKE_RISE_TOTAL_MS =
  GREATSWORD_PANCAKE_KNEEL_RISE_MS + GREATSWORD_PANCAKE_STAND_MS;

export const GRAVITY_KNEE_BUCKLE_DOWN_MS = 100;
export const GRAVITY_KNEE_BUCKLE_HOLD_MS = 260;
export const GRAVITY_KNEE_BUCKLE_RECOVER_MS = 280;

export type GravityKneeBucklePhase = 'none' | 'buckle_down' | 'buckle_hold' | 'recover';

export interface GravityKneeBuckleTracker {
  active: boolean;
  phase: GravityKneeBucklePhase;
  elapsedMs: number;
  targetCollapse: number;
  peakCompressionPx: number;
  dustFired: boolean;
  riseDustFired: boolean;
  startPose: JointPose | null;
}

export interface BriefFloorCrushTracker {
  active: boolean;
  phase: 'none' | 'crush_down' | 'grounded_brief' | 'recover';
  elapsedMs: number;
  targetCollapse: number;
  dustFired: boolean;
  riseDustFired: boolean;
  lethal: boolean;
  startPose: JointPose | null;
}

export interface FloorSlamPancakeTracker {
  active: boolean;
  phase: FloorSlamPancakePhase;
  elapsedMs: number;
  postReturnWaitMs: number;
  targetCollapse: number;
  dustFired: boolean;
  riseDustFired: boolean;
  lethal: boolean;
  startPose: JointPose | null;
}

export function createBriefFloorCrushTracker(): BriefFloorCrushTracker {
  return {
    active: false,
    phase: 'none',
    elapsedMs: 0,
    targetCollapse: 0,
    dustFired: false,
    riseDustFired: false,
    lethal: false,
    startPose: null,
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
    riseDustFired: false,
    lethal: false,
    startPose: null,
  };
}

export function getFloorSlamPancakeTargetCollapse(arch: SkeletonArchetypeId): number {
  if (arch === 'ColossalPinnacle') return 0.24;
  if (arch === 'HeavyBrute') return 0.56;
  if (arch === 'ClockworkConstruct') return 0.9;
  return 0.96;
}

function buildColossalPancakeKneelPose(idleIdx: number): JointPose {
  const spec = ARCHETYPE_SPECS.ColossalPinnacle;
  const base = evaluateDefenderReactionPose('ColossalPinnacle', 'death_kneel', idleIdx);
  return clampJointPose(
    {
      ...base,
      rootOffsetX: -2.0,
      pelvisDropPx: 11.4,
      hoverOffsetPx: 0,
      torsoLeanRad: 0.42,
      headNodRad: 0.36,
      frontShoulderRad: 0.38,
      frontElbowFlexRad: 0.64,
      backShoulderRad: 0.58,
      backElbowFlexRad: 0.72,
      frontFootOffsetX: -19.2,
      backFootOffsetX: 12.4,
      clothSwayBias: -0.4,
    },
    spec,
  );
}

function resolvePancakeDownPose(arch: SkeletonArchetypeId, lethal: boolean, idleIdx: number): JointPose {
  if (!lethal && arch === 'ColossalPinnacle') return buildColossalPancakeKneelPose(idleIdx);
  const poseKind = lethal ? 'death_flat' : arch === 'HeavyBrute' ? 'death_kneel' : 'floor_down';
  return evaluateDefenderReactionPose(arch, poseKind, lethal ? 0 : idleIdx);
}

export function triggerDefenderBriefFloorCrush(
  crush: BriefFloorCrushTracker,
  defenderRig: SkeletonRig,
  idleIdx: number,
  lethal = false,
): void {
  const arch = defenderRig.getArchetypeId();
  const targetCollapse = lethal ? 1 : arch === 'ColossalPinnacle' ? 0.16 : arch === 'HeavyBrute' ? 0.42 : 0.85;
  crush.active = true;
  crush.phase = 'crush_down';
  crush.elapsedMs = 0;
  crush.targetCollapse = targetCollapse;
  crush.dustFired = false;
  crush.riseDustFired = false;
  crush.lethal = lethal;
  crush.startPose = defenderRig.getSolvedFrame().pose;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const poseKind = lethal ? 'death_flat' : arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_kneel' : 'floor_down';
  defenderRig.setCustomPose(lerpJointPoseRaw(crush.startPose, evaluateDefenderReactionPose(arch, poseKind, lethal ? 0 : idleIdx), 0.12, arch), 0);
}

export function stepDefenderBriefFloorCrush(
  crush: BriefFloorCrushTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
  onStartCollapse?: (groundedFlat?: boolean) => void,
): boolean {
  if (!crush.active) return false;
  const arch = defenderRig.getArchetypeId();
  const poseKind = crush.lethal ? 'death_flat' : arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_kneel' : 'floor_down';
  crush.elapsedMs += simDtMs;

  if (crush.phase === 'crush_down') {
    const u = Math.min(1, crush.elapsedMs / AXE_BRIEF_CRUSH_DOWN_MS);
    const s = crush.lethal ? 1 - (1 - u) * (1 - u) : smoothstep01(u);
    const downPose = evaluateDefenderReactionPose(arch, poseKind, crush.lethal ? 0 : idleIdx);
    defenderRig.setCollapseProgress(crush.targetCollapse * s);
    defenderRig.setCustomPose(lerpJointPoseRaw(crush.startPose ?? downPose, downPose, s, arch), 0);
    if (u >= 1) {
      if (!crush.dustFired) {
        crush.dustFired = true;
        onGroundDust(defenderRig.getRootX() || defenderHomeX, 8, '#c6d4e1');
      }
      if (crush.lethal) {
        crush.active = false;
        crush.phase = 'none';
        crush.elapsedMs = 0;
        crush.startPose = null;
        defenderRig.setCollapseProgress(1);
        onStartCollapse?.(true);
        return true;
      }
      crush.phase = 'grounded_brief';
      crush.elapsedMs = 0;
    }
    return true;
  }

  if (crush.phase === 'grounded_brief') {
    defenderRig.setCollapseProgress(crush.targetCollapse);
    if (crush.elapsedMs >= AXE_BRIEF_CRUSH_HOLD_MS) {
      crush.phase = 'recover';
      crush.elapsedMs = 0;
      crush.startPose = defenderRig.getSolvedFrame().pose;
      crush.riseDustFired = false;
    }
    return true;
  }

  const recoverMs = arch === 'FloatingCaster' ? 240 : AXE_BRIEF_CRUSH_RECOVER_MS;
  const ru = Math.min(1, crush.elapsedMs / recoverMs);
  const fromPose = crush.startPose ?? evaluateDefenderReactionPose(arch, poseKind, idleIdx);
  const res = applyThreeBeatGetUpFrame(defenderRig, ru, crush.targetCollapse, fromPose, defenderWeapon, idleIdx);
  if (!crush.riseDustFired && ru >= 0.4 && !ARCHETYPE_SPECS[arch].isFloating) {
    crush.riseDustFired = true;
    onGroundDust(defenderRig.getRootX() || defenderHomeX, 3, '#9b93a8');
  }
  if (res.done) {
    crush.active = false;
    crush.phase = 'none';
    crush.elapsedMs = 0;
    crush.startPose = null;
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
  pancake.riseDustFired = false;
  pancake.lethal = lethal;
  pancake.startPose = defenderRig.getSolvedFrame().pose;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const downPose = resolvePancakeDownPose(arch, lethal, idleIdx);
  defenderRig.setCustomPose(
    lethal ? downPose : lerpJointPoseRaw(pancake.startPose, downPose, 0.1, arch),
    lethal ? 28 : 0,
  );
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
  const isColossalKneel = !pancake.lethal && arch === 'ColossalPinnacle';
  pancake.elapsedMs += simDtMs;

  if (pancake.phase === 'slam_down') {
    const u = Math.min(1, pancake.elapsedMs / GREATSWORD_PANCAKE_SLAM_MS);
    const eased = pancake.lethal ? 1 - (1 - u) * (1 - u) : smoothstep01(u);
    defenderRig.setCollapseProgress(pancake.targetCollapse * eased);
    if (!pancake.lethal) {
      const downPose = resolvePancakeDownPose(arch, false, idleIdx);
      defenderRig.setCustomPose(lerpJointPoseRaw(pancake.startPose ?? downPose, downPose, eased, arch), 0);
      if (isColossalKneel) defenderRig.setLegOverride({ singleKneeDrop: eased });
    }
    if (u >= 1) {
      if (!pancake.dustFired) {
        pancake.dustFired = true;
        onGroundDust(defenderHomeX, arch === 'ColossalPinnacle' ? 14 : 10, '#c6d4e1');
      }
      if (pancake.lethal) {
        pancake.active = false;
        pancake.phase = 'none';
        pancake.elapsedMs = 0;
        pancake.postReturnWaitMs = 0;
        pancake.startPose = null;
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
    if (isColossalKneel) defenderRig.setLegOverride({ singleKneeDrop: 1 });
    if (heroReturnedHome) {
      pancake.postReturnWaitMs += simDtMs;
      if (pancake.postReturnWaitMs >= POST_RETURN_STANDUP_DELAY_MS) {
        pancake.phase = arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'stand_up' : 'kneel_rise';
        pancake.elapsedMs = 0;
        pancake.startPose = defenderRig.getSolvedFrame().pose;
        pancake.riseDustFired = false;
      }
    }
    return true;
  }

  const totalRiseMs =
    arch === 'FloatingCaster'
      ? 240
      : arch === 'ColossalPinnacle'
        ? 360
        : arch === 'HeavyBrute'
          ? 370
          : GREATSWORD_PANCAKE_RISE_TOTAL_MS;
  const p = Math.min(1, pancake.elapsedMs / totalRiseMs);
  pancake.phase =
    p < 0.42 && arch !== 'ColossalPinnacle' && arch !== 'HeavyBrute' ? 'kneel_rise' : 'stand_up';
  const fromPose = pancake.startPose ?? resolvePancakeDownPose(arch, false, idleIdx);
  const res = applyThreeBeatGetUpFrame(
    defenderRig,
    p,
    pancake.targetCollapse,
    fromPose,
    defenderWeapon,
    idleIdx,
    isColossalKneel ? 1 : 0,
  );
  if (!pancake.riseDustFired && p >= 0.4 && !ARCHETYPE_SPECS[arch].isFloating) {
    pancake.riseDustFired = true;
    onGroundDust(defenderHomeX, 3, '#9b93a8');
  }
  if (res.done) {
    pancake.active = false;
    pancake.phase = 'none';
    pancake.elapsedMs = 0;
    pancake.postReturnWaitMs = 0;
    pancake.startPose = null;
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
    riseDustFired: false,
    startPose: null,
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

function buildGravityKneeBucklePose(arch: SkeletonArchetypeId, idleIdx: number, compressionPx: number): JointPose {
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
  buckle.riseDustFired = false;
  buckle.startPose = defenderRig.getSolvedFrame().pose;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const downPose = buildGravityKneeBucklePose(arch, idleIdx, buckle.peakCompressionPx);
  defenderRig.setCustomPose(lerpJointPoseRaw(buckle.startPose, downPose, 0.12, arch), 0);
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
    const s = smoothstep01(u);
    const downPose = buildGravityKneeBucklePose(arch, idleIdx, buckle.peakCompressionPx);
    defenderRig.setCollapseProgress(buckle.targetCollapse * s);
    defenderRig.setCustomPose(lerpJointPoseRaw(buckle.startPose ?? downPose, downPose, s, arch), 0);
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
      buckle.startPose = defenderRig.getSolvedFrame().pose;
      buckle.riseDustFired = false;
    }
    return true;
  }

  const ru = Math.min(1, buckle.elapsedMs / GRAVITY_KNEE_BUCKLE_RECOVER_MS);
  const fromPose = buckle.startPose ?? buildGravityKneeBucklePose(arch, idleIdx, buckle.peakCompressionPx);
  const res = applyThreeBeatGetUpFrame(defenderRig, ru, buckle.targetCollapse, fromPose, defenderWeapon, idleIdx);
  if (!buckle.riseDustFired && ru >= 0.42 && !ARCHETYPE_SPECS[arch].isFloating) {
    buckle.riseDustFired = true;
    onGroundDust(defenderHomeX, 3, '#9b93a8');
  }
  if (res.done) {
    buckle.active = false;
    buckle.phase = 'none';
    buckle.elapsedMs = 0;
    buckle.startPose = null;
  }
  return true;
}

export function applyScrambleRiseCue(
  defenderRig: SkeletonRig,
  normalizedT: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
): void {
  const arch = defenderRig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[arch];
  const u = normalizedT <= 0 ? 0 : normalizedT >= 1 ? 1 : normalizedT;
  const isSupine = defenderRig.getCollapseOrientation() === 'supine';
  const startCollapse = getFloorSlamPancakeTargetCollapse(arch);
  const startPose = isSupine
    ? evaluateDefenderReactionPose(arch, arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_supine_buckle' : 'death_supine_flat', idleIdx)
    : resolvePancakeDownPose(arch, false, idleIdx);
  const endPose = resolveDefenderStandingPose(arch, defenderWeapon, idleIdx);
  const startKneeDrop = !isSupine && arch === 'ColossalPinnacle' ? 1 : 0;
  const riseProgress = Math.min(0.76, u * 0.76);
  const sample = sampleThreeBeatGetUp(arch, riseProgress, startCollapse, startPose, endPose, startKneeDrop);
  const strain = Math.sin(u * Math.PI) * 0.08 * Math.sin(u * Math.PI * 5);
  const kneeBoost = !spec.isFloating && arch !== 'ColossalPinnacle' && u >= 0.32
    ? Math.sin(((u - 0.32) / 0.68) * Math.PI * 0.65) * 0.48
    : 0;
  const baseKnee = sample.legOverride?.singleKneeDrop ?? 0;
  const kneeDrop = Math.max(baseKnee, kneeBoost);
  defenderRig.setIKOverride(null);
  defenderRig.setCollapseProgress(sample.collapseProgress);
  defenderRig.setCustomPose(
    clampJointPose(
      {
        ...sample.pose,
        torsoLeanRad: sample.pose.torsoLeanRad + 0.06 * Math.sin(u * Math.PI) + strain,
        headNodRad: sample.pose.headNodRad - 0.08 * smoothstep01((u - 0.55) / 0.45),
      },
      spec,
    ),
    0,
  );
  defenderRig.setLegOverride(
    kneeDrop > 0.01
      ? {
          frontBootOffsetDeltaX: sample.legOverride?.frontBootOffsetDeltaX ?? 0,
          frontBootLiftPx: sample.legOverride?.frontBootLiftPx ?? 0,
          rearBootOffsetDeltaX: sample.legOverride?.rearBootOffsetDeltaX ?? 0,
          rearBootLiftPx: sample.legOverride?.rearBootLiftPx ?? 0,
          singleKneeDrop: kneeDrop,
        }
      : sample.legOverride,
  );
}

export function easeBraceOutOfCollapse(defenderRig: SkeletonRig, normalizedT: number): void {
  const cur = defenderRig.getCollapseProgress();
  if (cur <= 0.004) {
    defenderRig.setCollapseProgress(0);
    defenderRig.setCollapseOrientation('prone');
    defenderRig.setLegOverride(null);
    return;
  }
  const u = normalizedT <= 0 ? 0 : normalizedT >= 1 ? 1 : normalizedT;
  const next = cur * (1 - smoothstep01(Math.min(1, u * 2.4)));
  defenderRig.setCollapseProgress(next <= 0.004 ? 0 : next);
  if (next <= 0.004) defenderRig.setCollapseOrientation('prone');
  defenderRig.setLegOverride(null);
}
