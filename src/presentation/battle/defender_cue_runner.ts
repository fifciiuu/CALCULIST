import type { SeededRng } from '../../core/rng.ts';
import {
  type DefenderCueSample,
  sampleDefenderCue,
} from '../physics/contact_solver.ts';
import {
  type CoulombSkidParams,
  type CoulombSkidSample,
  computeTotalMassKg,
  sampleCoulombSkid,
  solveCoulombSkidParams,
} from '../physics/kinematics_solver.ts';
import type { DefenderCue } from '../physics/physics_types.ts';
import type { WeaponClipRegistry } from '../render/clips/clip_registry.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import {
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeStancePose,
} from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS,
  type JointPose,
  type SkeletonRig,
  evaluateIdleFramePose,
} from '../render/skeletons.ts';
import type { DefenderCueVisualState, DodgeGhostState, LanePreset, MeleeVerdict } from './battle_types.ts';
import {
  type FlinchTracker,
  type LiveActionState,
  type VerticalLaunchTracker,
  stepDefenderReactionState,
} from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import {
  DODGE_GLIDE_RETURN_MS,
  type ProgressiveDodgeTracker,
  type TragicCollapseTracker,
  getArenaRightBound,
} from './dodge_death.ts';

export const SWORD_CRIT_FINISHER_PUSH_IMPULSE = 140;
export const AXE_BRIEF_CRUSH_DOWN_MS = 95;
export const AXE_BRIEF_CRUSH_HOLD_MS = 220;
export const AXE_BRIEF_CRUSH_RECOVER_MS = 205;

export interface BriefFloorCrushTracker {
  active: boolean;
  phase: 'none' | 'crush_down' | 'grounded_brief' | 'recover';
  elapsedMs: number;
  targetCollapse: number;
  dustFired: boolean;
}

export interface DefenderCueTracker {
  active: boolean;
  activeCueIndex: number;
  sparkAccumMs: number;
  dustAccumMs: number;
  dustFired: boolean;
  visual: DefenderCueVisualState | null;
  readonly crush: BriefFloorCrushTracker;
  readonly sampleScratch: DefenderCueSample;
}

export interface DefenderSkidTracker {
  active: boolean;
  elapsedMs: number;
  params: CoulombSkidParams | null;
  returning: boolean;
  returnElapsedMs: number;
  fromOffsetX: number;
  currentOffsetX: number;
  peakDistancePx: number;
  digInDustFired: boolean;
  readonly sampleScratch: CoulombSkidSample;
}

export function createDefenderCueTracker(): DefenderCueTracker {
  return {
    active: false,
    activeCueIndex: -1,
    sparkAccumMs: 0,
    dustAccumMs: 0,
    dustFired: false,
    visual: null,
    crush: {
      active: false,
      phase: 'none',
      elapsedMs: 0,
      targetCollapse: 0,
      dustFired: false,
    },
    sampleScratch: sampleDefenderCue(
      { tMs: 0, durationMs: 120, kind: 'desperate_guard_break' },
      -1,
      'Humanoid',
      -1,
    ),
  };
}

export function createDefenderSkidTracker(): DefenderSkidTracker {
  return {
    active: false,
    elapsedMs: 0,
    params: null,
    returning: false,
    returnElapsedMs: 0,
    fromOffsetX: 0,
    currentOffsetX: 0,
    peakDistancePx: 0,
    digInDustFired: false,
    sampleScratch: {
      offsetX: 0,
      offsetY: 0,
      vx: 0,
      vy: 0,
      phase: 'settled',
      bootDigInActive: false,
      decelerationPxS2: 0,
      totalDurationMs: 0,
    },
  };
}

function buildCuePose(
  basePose: JointPose,
  cue: DefenderCue,
  sample: DefenderCueSample,
  facing: 1 | -1,
  isFloating: boolean,
): JointPose {
  const localX = (sample.offsetX + sample.tremorPx) * facing;
  const isXGuard = cue.kind === 'x_guard_clash';
  let frontSh = basePose.frontShoulderRad;
  let frontEl = basePose.frontElbowFlexRad;
  let backSh = basePose.backShoulderRad;
  let backEl = basePose.backElbowFlexRad;

  if (sample.archetypeAdapter === 'hover_ward_pane') {
    frontSh = sample.guardBroken ? 0.12 : isXGuard ? 1.58 : 1.08;
    frontEl = sample.guardBroken ? 1.52 : isXGuard ? 0.72 : 0.42;
    backSh = sample.guardBroken ? 0.24 : isXGuard ? 1.44 : 0.96;
    backEl = sample.guardBroken ? 1.48 : isXGuard ? 0.84 : 0.68;
  } else if (sample.archetypeAdapter === 'clockwork_shield_plate') {
    frontSh = sample.guardBroken ? -0.18 : isXGuard ? 1.52 : 0.92;
    frontEl = sample.guardBroken ? 0.72 : isXGuard ? 1.38 : 1.56;
    backSh = sample.guardBroken ? 0.22 : isXGuard ? 1.36 : 0.68;
    backEl = sample.guardBroken ? 0.85 : isXGuard ? 1.26 : 1.18;
  } else if (sample.archetypeAdapter === 'colossal_single_knee_brace') {
    frontSh = sample.guardBroken ? 0.12 : isXGuard ? 1.34 : 0.86;
    frontEl = sample.guardBroken ? 0.95 : isXGuard ? 0.96 : 1.16;
    backSh = basePose.backShoulderRad;
    backEl = basePose.backElbowFlexRad;
  } else {
    frontSh = sample.guardBroken ? -0.26 : isXGuard ? 1.68 : 0.96;
    frontEl = sample.guardBroken ? 0.65 : isXGuard ? 1.24 : 1.62;
    backSh = sample.guardBroken ? 0.25 : isXGuard ? 1.54 : 0.88;
    backEl = sample.guardBroken ? 0.74 : isXGuard ? 1.18 : 1.48;
  }

  const kneelBaseDrop =
    isXGuard && !isFloating
      ? sample.archetypeAdapter === 'colossal_single_knee_brace'
        ? 1.2
        : sample.archetypeAdapter === 'clockwork_shield_plate'
          ? 2.2
          : 4.0
      : 0;

  return {
    ...basePose,
    rootOffsetX: localX,
    pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + kneelBaseDrop + sample.kneeSinkPx,
    hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY : 0,
    torsoLeanRad: sample.torsoPitchRad,
    headNodRad: sample.guardBroken ? -0.18 : isXGuard ? 0.14 : 0.08,
    frontShoulderRad: frontSh,
    frontElbowFlexRad: frontEl,
    backShoulderRad: backSh,
    backElbowFlexRad: backEl,
    frontFootOffsetX: isXGuard ? basePose.frontFootOffsetX - 2.0 : basePose.frontFootOffsetX,
    backFootOffsetX: isXGuard ? basePose.backFootOffsetX - 2.4 : basePose.backFootOffsetX,
    clothSwayBias: sample.guardBroken ? -2.2 : -0.9,
  };
}

function spawnRawCueSparks(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  y: number,
  facing: 1 | -1,
): void {
  for (let i = 0; i < 4; i += 1) {
    const ang = (rng.next() - 0.5) * 1.4;
    const spd = 28 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH,
      maxLifeMs: 130 + rng.nextInt(0, 80),
      layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel',
      x,
      y,
      vx: Math.cos(ang) * spd * facing,
      vy: Math.sin(ang) * spd - 24,
      gravityPxPerSec2: 220,
      dragPerSec: 1.8,
      sizePx: 1,
      colorHex: i === 0 ? '#fff3b0' : i % 2 === 0 ? '#f5b855' : '#dce6f5',
      lightColorHex: '#f5b855',
      lightRadiusPx: 5,
      lightIntensity: 0.28,
      glowBands: 2,
    });
  }
}

export function stepActiveDefenderCues(
  tracker: DefenderCueTracker,
  cues: readonly DefenderCue[] | undefined,
  actionElapsedMs: number,
  simDtMs: number,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
  pools: RenderPools,
  rng: SeededRng,
): boolean {
  if (!cues || cues.length === 0) {
    tracker.active = false;
    tracker.activeCueIndex = -1;
    tracker.visual = null;
    return false;
  }

  let matchIndex = -1;
  let matchCue: DefenderCue | null = null;
  for (let i = 0; i < cues.length; i += 1) {
    const c = cues[i];
    if (c && actionElapsedMs >= c.tMs && actionElapsedMs <= c.tMs + c.durationMs) {
      matchIndex = i;
      matchCue = c;
      break;
    }
  }

  if (!matchCue) {
    tracker.active = false;
    tracker.activeCueIndex = -1;
    tracker.sparkAccumMs = 0;
    tracker.dustAccumMs = 0;
    tracker.dustFired = false;
    tracker.visual = null;
    return false;
  }

  if (tracker.activeCueIndex !== matchIndex) {
    tracker.activeCueIndex = matchIndex;
    tracker.sparkAccumMs = 32;
    tracker.dustAccumMs = 90;
    tracker.dustFired = false;
  }

  const arch = defenderRig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[arch];
  const facing = defenderRig.getFacing();
  const sample = sampleDefenderCue(matchCue, actionElapsedMs, arch, facing, undefined, tracker.sampleScratch);
  const basePose = defenderWeapon
    ? evaluateMeleeStancePose(arch, defenderWeapon, idleIdx)
    : evaluateIdleFramePose(arch, idleIdx);

  defenderRig.setIKOverride(null);
  defenderRig.setCustomPose(buildCuePose(basePose, matchCue, sample, facing, spec.isFloating), 0);

  const sockets = defenderRig.getSockets();
  const isXGuard = matchCue.kind === 'x_guard_clash';
  const contactX = (isXGuard ? sockets.head.x : sockets.hand_main.x) + facing * 3;
  const contactY = isXGuard ? (arch === 'FloatingCaster' ? sockets.head.y - 5 : sockets.head.y - 2) : sockets.torso.y - 2;

  if (sample.emitsRawSparks) {
    tracker.sparkAccumMs += simDtMs;
    const interval = isXGuard ? 30 : 36;
    while (tracker.sparkAccumMs >= interval) {
      tracker.sparkAccumMs -= interval;
      spawnRawCueSparks(pools, rng, contactX, contactY, facing);
    }
  }
  if (sample.emitsBootDust) {
    if (isXGuard) {
      tracker.dustAccumMs += simDtMs;
      while (tracker.dustAccumMs >= 90) {
        tracker.dustAccumMs -= 90;
        spawnGroundDustFx(pools, rng, defenderHomeX, FLOOR_Y, 4, '#9b93a8');
      }
    } else if (!tracker.dustFired) {
      tracker.dustFired = true;
      spawnGroundDustFx(pools, rng, defenderHomeX, FLOOR_Y, 4, '#9b93a8');
    }
  }

  tracker.active = true;
  tracker.visual = {
    active: true,
    kind: matchCue.kind,
    archetypeAdapter: sample.archetypeAdapter,
    guardBroken: sample.guardBroken,
    normalizedT: sample.normalizedT,
    emitsRawSparks: sample.emitsRawSparks,
    emitsCrackingWardPane: sample.emitsCrackingWardPane,
    emitsSilverDome: false,
    emitsSilverGhosts: false,
    contactX,
    contactY,
    tremorPx: sample.tremorPx,
  };
  return true;
}

export function triggerDefenderCoulombSkid(
  tracker: DefenderSkidTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  lanePreset: LanePreset,
  defenderWeapon: MeleeWeaponId | null,
  pushImpulsePxS: number = SWORD_CRIT_FINISHER_PUSH_IMPULSE,
): void {
  const arch = defenderRig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[arch];
  const totalMassKg = computeTotalMassKg(arch, 'medium', defenderWeapon ?? undefined);
  const boundX = getArenaRightBound(lanePreset);
  const params = solveCoulombSkidParams({
    archetype: arch,
    totalMassKg,
    pushImpulsePxS,
    tier: 'crit',
    surfaceId: 'ashlar_stone',
    startX: defenderHomeX,
    boundX,
    direction: 1,
    bodyHalfWidthPx: spec.hurtboxHalfWidthPx,
  });

  tracker.active = true;
  tracker.elapsedMs = 0;
  tracker.params = params;
  tracker.returning = false;
  tracker.returnElapsedMs = 0;
  tracker.fromOffsetX = 0;
  tracker.currentOffsetX = 0;
  tracker.peakDistancePx = params.totalDistancePx;
  tracker.digInDustFired = false;
}

export function stepDefenderCoulombSkid(
  tracker: DefenderSkidTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  heroReturnedHome: boolean,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
): boolean {
  if (!tracker.active || !tracker.params) return false;

  if (!tracker.returning) {
    tracker.elapsedMs += simDtMs;
    const sample = sampleCoulombSkid(tracker.params, tracker.elapsedMs, tracker.sampleScratch);
    tracker.currentOffsetX = sample.offsetX;
    defenderRig.setRootX(defenderHomeX + sample.offsetX);

    if (sample.bootDigInActive && !tracker.digInDustFired) {
      tracker.digInDustFired = true;
      onGroundDust(defenderHomeX + sample.offsetX, 6, '#c6d4e1');
    }

    if (sample.phase === 'settled' && heroReturnedHome) {
      tracker.returning = true;
      tracker.returnElapsedMs = 0;
      tracker.fromOffsetX = tracker.currentOffsetX;
    }
    return true;
  }

  tracker.returnElapsedMs += simDtMs;
  const ru = Math.min(1, tracker.returnElapsedMs / DODGE_GLIDE_RETURN_MS);
  const eased = 1 - (1 - ru) * (1 - ru);
  tracker.currentOffsetX = tracker.fromOffsetX * (1 - eased);
  defenderRig.setRootX(defenderHomeX + tracker.currentOffsetX);
  if (ru >= 1) {
    tracker.active = false;
    tracker.params = null;
    tracker.currentOffsetX = 0;
    defenderRig.setRootX(defenderHomeX);
  }
  return true;
}

export interface DefenderLifecycleInput {
  readonly liveAction: LiveActionState | null;
  readonly clipRegistry: WeaponClipRegistry;
  readonly cueTracker: DefenderCueTracker;
  readonly skidTracker: DefenderSkidTracker;
  readonly defenderRig: SkeletonRig;
  readonly defenderHomeX: number;
  readonly defenderWeapon: MeleeWeaponId | null;
  readonly idleIdx: number;
  readonly simDtMs: number;
  readonly pools: RenderPools;
  readonly rng: SeededRng;
  readonly flinch: FlinchTracker;
  readonly launch: VerticalLaunchTracker;
  readonly dodge: ProgressiveDodgeTracker;
  readonly collapse: TragicCollapseTracker;
  readonly dodgeGhosts: DodgeGhostState[];
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: () => void;
}

export function triggerDefenderBriefFloorCrush(
  tracker: DefenderCueTracker,
  defenderRig: SkeletonRig,
  idleIdx: number,
): void {
  const arch = defenderRig.getArchetypeId();
  const targetCollapse = arch === 'ColossalPinnacle' ? 0.16 : arch === 'HeavyBrute' ? 0.42 : 0.85;
  tracker.crush.active = true;
  tracker.crush.phase = 'crush_down';
  tracker.crush.elapsedMs = 0;
  tracker.crush.targetCollapse = targetCollapse;
  tracker.crush.dustFired = false;
  defenderRig.setIKOverride(null);
  defenderRig.setLegOverride(null);
  const poseKind = arch === 'ColossalPinnacle' || arch === 'HeavyBrute' ? 'death_kneel' : 'floor_down';
  defenderRig.setCustomPose(evaluateDefenderReactionPose(arch, poseKind, idleIdx), 32);
}

export function triggerDefenderFinisherPostEffect(
  cueTracker: DefenderCueTracker,
  skidTracker: DefenderSkidTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  lanePreset: LanePreset,
  defenderWeapon: MeleeWeaponId | null,
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  isFinalHit: boolean,
  triggerLethalNow: boolean,
  idleIdx: number,
): void {
  if (verdict !== 'Crit' || !isFinalHit || triggerLethalNow) return;
  if (weaponId === 'sword') {
    triggerDefenderCoulombSkid(skidTracker, defenderRig, defenderHomeX, lanePreset, defenderWeapon);
  } else if (weaponId === 'axe') {
    triggerDefenderBriefFloorCrush(cueTracker, defenderRig, idleIdx);
  }
}

export function stepDefenderBriefFloorCrush(
  tracker: DefenderCueTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  idleIdx: number,
  simDtMs: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
): boolean {
  const crush = tracker.crush;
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

export function stepDefenderLifecycle(input: DefenderLifecycleInput): void {
  const act = input.liveAction;
  const blocked = input.collapse.active || input.launch.active || input.dodge.active;
  let cueActive = false;

  if (act && act.clipSlot !== null && act.request.forceDodge !== true && !blocked) {
    const activeClip = input.clipRegistry.getClip(act.request.weaponId, act.clipSlot);
    cueActive = stepActiveDefenderCues(
      input.cueTracker,
      activeClip?.defenderCues,
      act.elapsedMs,
      input.simDtMs,
      input.defenderRig,
      input.defenderHomeX,
      input.defenderWeapon,
      input.idleIdx,
      input.pools,
      input.rng,
    );
  } else {
    input.cueTracker.active = false;
    input.cueTracker.visual = null;
  }

  const onGroundDust = (x: number, count: number, colorHex: string): void =>
    spawnGroundDustFx(input.pools, input.rng, x, FLOOR_Y, count, colorHex);

  const crushActive =
    !cueActive && !blocked
      ? stepDefenderBriefFloorCrush(
          input.cueTracker,
          input.defenderRig,
          input.defenderHomeX,
          input.defenderWeapon,
          input.idleIdx,
          input.simDtMs,
          onGroundDust,
        )
      : false;

  if (!cueActive && !crushActive) {
    stepDefenderReactionState(
      {
        rig: input.defenderRig,
        homeX: input.defenderHomeX,
        weaponId: input.defenderWeapon,
        idleIdx: input.idleIdx,
        heroReturnedHome: act === null || act.heroReturnedHome,
        attackerReturningHome: act === null || act.returningHome,
        flinch: input.flinch,
        launch: input.launch,
        dodge: input.dodge,
        collapse: input.collapse,
        dodgeGhosts: input.dodgeGhosts,
        onGroundDust,
        onCameraShake: input.onCameraShake,
        onStartCollapse: input.onStartCollapse,
      },
      input.simDtMs,
    );
  }

  if (!blocked) {
    stepDefenderCoulombSkid(
      input.skidTracker,
      input.defenderRig,
      input.defenderHomeX,
      act === null || act.heroReturnedHome,
      input.simDtMs,
      onGroundDust,
    );
  }
}
