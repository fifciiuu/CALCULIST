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
import { type MeleeWeaponId, evaluateMeleeStancePose } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  ARCHETYPE_SPECS,
  type JointPose,
  type SkeletonRig,
  evaluateIdleFramePose,
} from '../render/skeletons.ts';
import type { DefenderCueVisualState, DodgeGhostState, LanePreset } from './battle_types.ts';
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

export interface DefenderCueTracker {
  active: boolean;
  activeCueIndex: number;
  sparkAccumMs: number;
  dustFired: boolean;
  visual: DefenderCueVisualState | null;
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
    dustFired: false,
    visual: null,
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
  sample: DefenderCueSample,
  facing: 1 | -1,
  isFloating: boolean,
): JointPose {
  const localX = (sample.offsetX + sample.tremorPx) * facing;
  let frontSh = basePose.frontShoulderRad;
  let frontEl = basePose.frontElbowFlexRad;
  let backSh = basePose.backShoulderRad;
  let backEl = basePose.backElbowFlexRad;

  if (sample.archetypeAdapter === 'hover_ward_pane') {
    frontSh = sample.guardBroken ? 0.12 : 1.08;
    frontEl = sample.guardBroken ? 1.52 : 0.42;
    backSh = sample.guardBroken ? 0.24 : 0.96;
    backEl = sample.guardBroken ? 1.48 : 0.68;
  } else if (sample.archetypeAdapter === 'clockwork_shield_plate') {
    frontSh = sample.guardBroken ? -0.18 : 0.92;
    frontEl = sample.guardBroken ? 0.72 : 1.56;
    backSh = sample.guardBroken ? 0.22 : 0.68;
    backEl = sample.guardBroken ? 0.85 : 1.18;
  } else if (sample.archetypeAdapter === 'colossal_single_knee_brace') {
    frontSh = sample.guardBroken ? 0.12 : 0.86;
    frontEl = sample.guardBroken ? 0.95 : 1.16;
    backSh = basePose.backShoulderRad;
    backEl = basePose.backElbowFlexRad;
  } else {
    frontSh = sample.guardBroken ? -0.26 : 0.96;
    frontEl = sample.guardBroken ? 0.65 : 1.62;
    backSh = sample.guardBroken ? 0.25 : 0.88;
    backEl = sample.guardBroken ? 0.74 : 1.48;
  }

  return {
    ...basePose,
    rootOffsetX: localX,
    pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + sample.kneeSinkPx,
    hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY : 0,
    torsoLeanRad: sample.torsoPitchRad,
    headNodRad: sample.guardBroken ? -0.18 : 0.08,
    frontShoulderRad: frontSh,
    frontElbowFlexRad: frontEl,
    backShoulderRad: backSh,
    backElbowFlexRad: backEl,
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
    tracker.dustFired = false;
    tracker.visual = null;
    return false;
  }

  if (tracker.activeCueIndex !== matchIndex) {
    tracker.activeCueIndex = matchIndex;
    tracker.sparkAccumMs = 32;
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
  defenderRig.setCustomPose(buildCuePose(basePose, sample, facing, spec.isFloating), 0);

  const sockets = defenderRig.getSockets();
  const contactX = sockets.hand_main.x + facing * 3;
  const contactY = sockets.torso.y - 2;

  if (sample.emitsRawSparks) {
    tracker.sparkAccumMs += simDtMs;
    while (tracker.sparkAccumMs >= 36) {
      tracker.sparkAccumMs -= 36;
      spawnRawCueSparks(pools, rng, contactX, contactY, facing);
    }
  }
  if (sample.emitsBootDust && !tracker.dustFired) {
    tracker.dustFired = true;
    spawnGroundDustFx(pools, rng, defenderHomeX, FLOOR_Y, 4, '#9b93a8');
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

  if (!cueActive) {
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
