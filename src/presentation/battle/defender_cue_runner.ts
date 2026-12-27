import type { WeaponId } from '../../core/combat/combat_types.ts';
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
import { spawnAnvilDropDustPlume } from '../render/gauntlet_fx.ts';
import {
  evaluateMeleeStancePose,
  isMeleeWeaponId,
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
  clearFlinchTracker,
  stepDefenderReactionState,
} from './choreographer_fx.ts';
import { spawnGroundDustFx } from './combat_fx_emitters.ts';
import {
  AXE_BRIEF_CRUSH_DOWN_MS,
  AXE_BRIEF_CRUSH_HOLD_MS,
  AXE_BRIEF_CRUSH_RECOVER_MS,
  type BriefFloorCrushTracker,
  type FloorSlamPancakeTracker,
  type GravityKneeBuckleTracker,
  createBriefFloorCrushTracker,
  createFloorSlamPancakeTracker,
  createGravityKneeBuckleTracker,
  stepDefenderBriefFloorCrush,
  stepDefenderFloorSlamPancake,
  stepDefenderGravityKneeBuckle,
  triggerDefenderBriefFloorCrush,
  triggerDefenderFloorSlamPancake,
  triggerDefenderGravityKneeBuckle,
} from './defender_knockdown.ts';
import {
  DODGE_GLIDE_RETURN_MS,
  type ProgressiveDodgeTracker,
  type TragicCollapseTracker,
  getArenaRightBound,
} from './dodge_death.ts';

export {
  AXE_BRIEF_CRUSH_DOWN_MS,
  AXE_BRIEF_CRUSH_HOLD_MS,
  AXE_BRIEF_CRUSH_RECOVER_MS,
  type BriefFloorCrushTracker,
  type FloorSlamPancakeTracker,
  stepDefenderBriefFloorCrush,
  stepDefenderFloorSlamPancake,
  triggerDefenderBriefFloorCrush,
  triggerDefenderFloorSlamPancake,
};

export const SWORD_CRIT_FINISHER_PUSH_IMPULSE = 140;
export const SPEAR_CRIT_DESKTOP_IMPALE_IMPULSE = 159;
export const SPEAR_CRIT_PORTRAIT_IMPALE_IMPULSE = 112;

export interface DefenderCueTracker {
  active: boolean;
  activeCueIndex: number;
  sparkAccumMs: number;
  dustAccumMs: number;
  dustFired: boolean;
  visual: DefenderCueVisualState | null;
  readonly crush: BriefFloorCrushTracker;
  readonly pancake: FloorSlamPancakeTracker;
  readonly kneeBuckle: GravityKneeBuckleTracker;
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
    crush: createBriefFloorCrushTracker(),
    pancake: createFloorSlamPancakeTracker(),
    kneeBuckle: createGravityKneeBuckleTracker(),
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
  const isOverheadGuard = cue.kind === 'x_guard_clash' || cue.targetSocket === 'overhead';
  let frontSh = basePose.frontShoulderRad;
  let frontEl = basePose.frontElbowFlexRad;
  let backSh = basePose.backShoulderRad;
  let backEl = basePose.backElbowFlexRad;

  if (cue.kind === 'air_flail_catch') {
    const flailWave = Math.sin(sample.normalizedT * Math.PI * 4) * 0.3;
    return {
      ...basePose,
      rootOffsetX: localX * 0.3,
      pelvisDropPx: 0,
      hoverOffsetPx: isFloating ? basePose.hoverOffsetPx : 0,
      torsoLeanRad: -0.22 + sample.torsoPitchRad * 0.45,
      headNodRad: -0.26,
      frontShoulderRad: 1.88 + flailWave,
      frontElbowFlexRad: 0.52,
      backShoulderRad: 1.72 - flailWave,
      backElbowFlexRad: 0.58,
      clothSwayBias: 2.2,
    };
  }

  if (cue.kind === 'failed_sidestep') {
    const uIn = Math.min(1, sample.normalizedT / 0.35);
    const ease = uIn * uIn * (3 - 2 * uIn);
    const mix = (a: number, b: number): number => a + (b - a) * ease;
    if (sample.archetypeAdapter === 'hover_ward_pane') { frontSh = 0.36; frontEl = 1.12; backSh = 0.78; backEl = 1.04; }
    else if (sample.archetypeAdapter === 'colossal_single_knee_brace') { frontSh = 0.28; frontEl = 1.18; backSh = 0.72; backEl = 1.14; }
    else if (sample.archetypeAdapter === 'clockwork_shield_plate') { frontSh = 0.24; frontEl = 1.24; backSh = 0.82; backEl = 1.2; }
    else { frontSh = 0.34; frontEl = 1.28; backSh = 0.84; backEl = 1.26; }
    return {
      ...basePose,
      rootOffsetX: localX,
      pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + sample.kneeSinkPx * 1.45,
      hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY : 0,
      torsoLeanRad: mix(basePose.torsoLeanRad, 0.22),
      headNodRad: mix(basePose.headNodRad, 0.14),
      frontShoulderRad: mix(basePose.frontShoulderRad, frontSh),
      frontElbowFlexRad: mix(basePose.frontElbowFlexRad, frontEl),
      backShoulderRad: mix(basePose.backShoulderRad, backSh),
      backElbowFlexRad: mix(basePose.backElbowFlexRad, backEl),
      frontFootOffsetX: basePose.frontFootOffsetX + 2.4 * ease,
      backFootOffsetX: basePose.backFootOffsetX - 3.6 * ease,
      clothSwayBias: mix(basePose.clothSwayBias, 1.4),
    };
  }

  if (sample.archetypeAdapter === 'hover_ward_pane') {
    frontSh = sample.guardBroken ? 0.12 : isOverheadGuard ? 1.58 : 1.08;
    frontEl = sample.guardBroken ? 1.52 : isOverheadGuard ? 0.72 : 0.42;
    backSh = sample.guardBroken ? 0.24 : isOverheadGuard ? 1.44 : 0.96;
    backEl = sample.guardBroken ? 1.48 : isOverheadGuard ? 0.84 : 0.68;
  } else if (sample.archetypeAdapter === 'clockwork_shield_plate') {
    frontSh = sample.guardBroken ? -0.18 : isOverheadGuard ? 1.52 : 0.92;
    frontEl = sample.guardBroken ? 0.72 : isOverheadGuard ? 1.38 : 1.56;
    backSh = sample.guardBroken ? 0.22 : isOverheadGuard ? 1.36 : 0.68;
    backEl = sample.guardBroken ? 0.85 : isOverheadGuard ? 1.26 : 1.18;
  } else if (sample.archetypeAdapter === 'colossal_single_knee_brace') {
    frontSh = sample.guardBroken ? 0.12 : isOverheadGuard ? 1.34 : 0.86;
    frontEl = sample.guardBroken ? 0.95 : isOverheadGuard ? 0.96 : 1.16;
    backSh = basePose.backShoulderRad;
    backEl = basePose.backElbowFlexRad;
  } else {
    frontSh = sample.guardBroken ? -0.26 : isOverheadGuard ? 1.68 : 0.96;
    frontEl = sample.guardBroken ? 0.65 : isOverheadGuard ? 1.24 : 1.62;
    backSh = sample.guardBroken ? 0.25 : isOverheadGuard ? 1.54 : 0.88;
    backEl = sample.guardBroken ? 0.74 : isOverheadGuard ? 1.18 : 1.48;
  }

  const kneelBaseDrop =
    cue.kind === 'x_guard_clash' && !isFloating
      ? sample.archetypeAdapter === 'colossal_single_knee_brace'
        ? 1.2
        : sample.archetypeAdapter === 'clockwork_shield_plate'
          ? 2.2
          : 4.0
      : 0;

  const isHighShellBodyBreak =
    cue.kind === 'desperate_guard_break' && cue.targetSocket === 'overhead' && sample.guardBroken;
  const breakDrop = isHighShellBodyBreak && !isFloating ? 3.0 : 0;

  const isShieldEyes = cue.kind === 'shield_eyes_brace';
  return {
    ...basePose,
    rootOffsetX: localX,
    pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + kneelBaseDrop + breakDrop + sample.kneeSinkPx,
    hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY : 0,
    torsoLeanRad: isHighShellBodyBreak ? 0.34 : sample.torsoPitchRad,
    headNodRad: isHighShellBodyBreak ? 0.24 : isShieldEyes ? -0.16 : sample.guardBroken ? -0.18 : isOverheadGuard ? 0.14 : 0.08,
    frontShoulderRad: frontSh,
    frontElbowFlexRad: frontEl,
    backShoulderRad: backSh,
    backElbowFlexRad: backEl,
    frontFootOffsetX: cue.kind === 'x_guard_clash' ? basePose.frontFootOffsetX - 2.0 : basePose.frontFootOffsetX,
    backFootOffsetX: cue.kind === 'x_guard_clash' ? basePose.backFootOffsetX - 2.4 : basePose.backFootOffsetX,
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
  defenderWeapon: WeaponId | null,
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
  let sampleElapsedMs = actionElapsedMs;
  for (let i = 0; i < cues.length; i += 1) {
    const c = cues[i];
    if (c && actionElapsedMs >= c.tMs && actionElapsedMs < c.tMs + c.durationMs) {
      matchIndex = i;
      matchCue = c;
      break;
    }
    if (c && c.kind === 'failed_sidestep' && actionElapsedMs >= c.tMs + c.durationMs && actionElapsedMs < c.tMs + c.durationMs + 40) {
      matchIndex = i;
      matchCue = c;
      sampleElapsedMs = c.tMs + c.durationMs;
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
  const sample = sampleDefenderCue(matchCue, sampleElapsedMs, arch, facing, undefined, tracker.sampleScratch);
  const basePose = defenderWeapon && isMeleeWeaponId(defenderWeapon)
    ? evaluateMeleeStancePose(arch, defenderWeapon, idleIdx)
    : evaluateIdleFramePose(arch, idleIdx);

  defenderRig.setIKOverride(null);
  defenderRig.setCustomPose(buildCuePose(basePose, matchCue, sample, facing, spec.isFloating), 0);

  const sockets = defenderRig.getSockets();
  const isXGuard = matchCue.kind === 'x_guard_clash';
  const isOverhead = isXGuard || matchCue.targetSocket === 'overhead';
  const contactX = (isOverhead ? sockets.head.x : sockets.hand_main.x) + facing * 3;
  const contactY = isOverhead ? (arch === 'FloatingCaster' ? sockets.head.y - 5 : sockets.head.y - 2) : sockets.torso.y - 2;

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
  defenderWeapon: WeaponId | null,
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
  readonly defenderWeapon: WeaponId | null;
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
  readonly onStartCollapse: (groundedFlat?: boolean) => void;
}

export function triggerDefenderFinisherPostEffect(
  cueTracker: DefenderCueTracker,
  skidTracker: DefenderSkidTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  lanePreset: LanePreset,
  defenderWeapon: WeaponId | null,
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  isFinalHit: boolean,
  triggerLethalNow: boolean,
  idleIdx: number,
): void {
  if (verdict !== 'Crit' || !isFinalHit) return;
  if (weaponId === 'greatsword') {
    triggerDefenderFloorSlamPancake(cueTracker.pancake, defenderRig, idleIdx, triggerLethalNow);
    return;
  }
  if (triggerLethalNow) return;
  if (weaponId === 'sword') {
    triggerDefenderCoulombSkid(skidTracker, defenderRig, defenderHomeX, lanePreset, defenderWeapon);
  } else if (weaponId === 'spear') {
    const impulse =
      lanePreset === 'portrait'
        ? SPEAR_CRIT_PORTRAIT_IMPALE_IMPULSE
        : SPEAR_CRIT_DESKTOP_IMPALE_IMPULSE;
    triggerDefenderCoulombSkid(skidTracker, defenderRig, defenderHomeX, lanePreset, defenderWeapon, impulse);
  } else if (weaponId === 'axe') {
    triggerDefenderBriefFloorCrush(cueTracker.crush, defenderRig, idleIdx);
  } else if (weaponId === 'astral_orb') {
    triggerDefenderGravityKneeBuckle(cueTracker.kneeBuckle, defenderRig, idleIdx);
  }
}

export function stepDefenderLifecycle(input: DefenderLifecycleInput): void {
  const act = input.liveAction;
  const hardBlocked = input.collapse.active || input.dodge.active;
  const blocked = hardBlocked || input.launch.active;
  let cueActive = false;

  if (act && act.clipSlot !== null && act.request.forceDodge !== true && !hardBlocked) {
    const activeClip = input.clipRegistry.getClip(act.request.weaponId, act.clipSlot);
    const finalHitIdx = act.script.hits.length - 1;
    const finalHitFired = finalHitIdx >= 0 && act.firedHitIndices.has(finalHitIdx);
    const cues = input.launch.active
      ? input.launch.phase === 'air'
        ? activeClip?.defenderCues?.filter((c) => c.kind === 'air_flail_catch')
        : undefined
      : finalHitFired
        ? undefined
        : activeClip?.defenderCues;
    cueActive = stepActiveDefenderCues(
      input.cueTracker,
      cues,
      act.elapsedMs,
      input.simDtMs,
      input.defenderRig,
      input.defenderHomeX,
      input.defenderWeapon,
      input.idleIdx,
      input.pools,
      input.rng,
    );
    if (cueActive && !input.launch.active) clearFlinchTracker(input.flinch);
  } else {
    input.cueTracker.active = false;
    input.cueTracker.visual = null;
  }

  const onGroundDust = (x: number, count: number, colorHex: string): void =>
    spawnGroundDustFx(input.pools, input.rng, x, FLOOR_Y, count, colorHex);
  const onAnvilDust = (x: number, landingEk: number): void =>
    spawnAnvilDropDustPlume(input.pools, input.rng, x, FLOOR_Y, landingEk);
  const heroReturned = act === null || act.heroReturnedHome;
  const meleeDefWep = input.defenderWeapon && isMeleeWeaponId(input.defenderWeapon) ? input.defenderWeapon : null;

  const pancakeActive =
    !cueActive && !blocked
      ? stepDefenderFloorSlamPancake(
          input.cueTracker.pancake,
          input.defenderRig,
          input.defenderHomeX,
          meleeDefWep,
          heroReturned,
          input.idleIdx,
          input.simDtMs,
          onGroundDust,
          input.onStartCollapse,
        )
      : false;

  const crushActive =
    !cueActive && !blocked && !pancakeActive
      ? stepDefenderBriefFloorCrush(
          input.cueTracker.crush, input.defenderRig, input.defenderHomeX, meleeDefWep, input.idleIdx, input.simDtMs, onGroundDust,
        )
      : false;
  const buckleActive =
    !cueActive && !blocked && !pancakeActive && !crushActive
      ? stepDefenderGravityKneeBuckle(
          input.cueTracker.kneeBuckle, input.defenderRig, input.defenderHomeX, meleeDefWep, input.idleIdx, input.simDtMs, onGroundDust,
        )
      : false;
  if (pancakeActive || crushActive || buckleActive) clearFlinchTracker(input.flinch);

  if ((!cueActive || input.launch.active) && !pancakeActive && !crushActive && !buckleActive) {
    stepDefenderReactionState(
      {
        rig: input.defenderRig,
        homeX: input.defenderHomeX,
        weaponId: input.defenderWeapon,
        idleIdx: input.idleIdx,
        heroReturnedHome: heroReturned,
        attackerReturningHome: act === null || act.returningHome,
        flinch: input.flinch,
        launch: input.launch,
        dodge: input.dodge,
        collapse: input.collapse,
        dodgeGhosts: input.dodgeGhosts,
        onGroundDust,
        onAnvilDust,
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
      heroReturned,
      input.simDtMs,
      onGroundDust,
    );
  }
}
