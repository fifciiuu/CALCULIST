import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import {
  type DefenderCueSample,
  sampleDefenderCue,
} from '../physics/contact_solver.ts';
import type { DefenderCue } from '../physics/physics_types.ts';
import { resolveDefenderCueHitIndex } from '../render/anim_clip.ts';
import type { WeaponClipRegistry } from '../render/clips/clip_registry.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import { spawnAnvilDropDustPlume } from '../render/gauntlet_fx.ts';
import { type HeresyVisualTier, isHeresyActive, resolveHeresyRimHex } from '../render/heresy_vfx.ts';
import { evaluateMeleeStancePose, isMeleeWeaponId } from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type JointPose, type SkeletonRig, evaluateIdleFramePose } from '../render/skeletons.ts';
import { spawnBootPlowFrictionSparks } from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, DodgeGhostState, LanePreset, MeleeVerdict } from './battle_types.ts';
import {
  type FlinchTracker,
  type LiveActionState,
  type VerticalLaunchTracker,
  clearFlinchTracker,
  isHitDodgedForAction,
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
  applyScrambleRiseCue,
  createBriefFloorCrushTracker,
  createFloorSlamPancakeTracker,
  createGravityKneeBuckleTracker,
  easeBraceOutOfCollapse,
  stepDefenderBriefFloorCrush,
  stepDefenderFloorSlamPancake,
  stepDefenderGravityKneeBuckle,
  triggerDefenderBriefFloorCrush,
  triggerDefenderFloorSlamPancake,
  triggerDefenderGravityKneeBuckle,
} from './defender_knockdown.ts';
import {
  type DefenderSkidTracker,
  SPEAR_CRIT_DESKTOP_IMPALE_IMPULSE,
  SPEAR_CRIT_PORTRAIT_IMPALE_IMPULSE,
  SWORD_CRIT_FINISHER_PUSH_IMPULSE,
  createDefenderSkidTracker,
  stepDefenderCoulombSkid,
  triggerDefenderCoulombSkid,
} from './defender_recovery.ts';
import type {
  ProgressiveDodgeTracker,
  TragicCollapseTracker,
} from './dodge_death.ts';

export {
  AXE_BRIEF_CRUSH_DOWN_MS,
  AXE_BRIEF_CRUSH_HOLD_MS,
  AXE_BRIEF_CRUSH_RECOVER_MS,
  type BriefFloorCrushTracker,
  type DefenderSkidTracker,
  type FloorSlamPancakeTracker,
  SPEAR_CRIT_DESKTOP_IMPALE_IMPULSE,
  SPEAR_CRIT_PORTRAIT_IMPALE_IMPULSE,
  SWORD_CRIT_FINISHER_PUSH_IMPULSE,
  createDefenderSkidTracker,
  stepDefenderBriefFloorCrush,
  stepDefenderCoulombSkid,
  stepDefenderFloorSlamPancake,
  triggerDefenderBriefFloorCrush,
  triggerDefenderCoulombSkid,
  triggerDefenderFloorSlamPancake,
};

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

export const X_GUARD_BEAT_A_FRAC = 270 / 620;
export const X_GUARD_SURGE_END_FRAC = 0.855;

function computeXGuardPushRamp(normalizedT: number): number {
  if (normalizedT <= X_GUARD_BEAT_A_FRAC) return 0;
  const u = Math.min(1, (normalizedT - X_GUARD_BEAT_A_FRAC) / (X_GUARD_SURGE_END_FRAC - X_GUARD_BEAT_A_FRAC));
  return u * u * (3 - 2 * u);
}

function buildCuePose(
  basePose: JointPose,
  cue: DefenderCue,
  sample: DefenderCueSample,
  facing: 1 | -1,
  isFloating: boolean,
): JointPose {
  const isXGuard = cue.kind === 'x_guard_clash';
  const isStalemate = isXGuard && !sample.guardBroken && sample.normalizedT < X_GUARD_BEAT_A_FRAC;
  const pushRamp = isXGuard ? computeXGuardPushRamp(sample.normalizedT) : 0;
  const effTremor = isXGuard ? (sample.guardBroken || isStalemate ? 0 : sample.tremorPx * (0.65 + pushRamp * 1.15)) : sample.tremorPx;
  const localX = ((isStalemate ? 0 : sample.offsetX) + effTremor) * facing;
  const isOverheadGuard = isXGuard || cue.targetSocket === 'overhead';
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

  if (cue.kind === 'panic_backpedal') {
    const u = sample.normalizedT;
    const whipEnv = u < 0.38 ? Math.sin((u / 0.38) * Math.PI * 0.5) : 1 - (u - 0.38) * 0.32;
    const stepWave = Math.sin(u * Math.PI * 2.5);
    const isHeavy = sample.archetypeAdapter === 'colossal_single_knee_brace' || sample.archetypeAdapter === 'clockwork_shield_plate';
    if (sample.archetypeAdapter === 'hover_ward_pane') { frontSh = 0.52; frontEl = 1.04; backSh = 0.92; backEl = 0.96; }
    else if (isHeavy) { frontSh = 0.34; frontEl = 1.12; backSh = 0.78; backEl = 1.08; }
    else { frontSh = 0.48; frontEl = 1.26; backSh = 0.96; backEl = 1.24; }
    return {
      ...basePose,
      rootOffsetX: localX,
      pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + sample.kneeSinkPx * 1.4,
      hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY * 0.5 : 0,
      torsoLeanRad: basePose.torsoLeanRad + (isHeavy ? 0.14 : 0.24) * whipEnv,
      headNodRad: -0.34 * whipEnv,
      frontShoulderRad: frontSh + stepWave * 0.16,
      frontElbowFlexRad: frontEl,
      backShoulderRad: backSh - stepWave * 0.16,
      backElbowFlexRad: backEl,
      frontFootOffsetX: basePose.frontFootOffsetX + (isHeavy ? 1.8 : 3.2) * Math.max(0, stepWave),
      backFootOffsetX: basePose.backFootOffsetX - (isHeavy ? 2.0 : 3.8) * Math.max(0, -stepWave),
      clothSwayBias: 2.0 * whipEnv,
    };
  }

  if (cue.kind === 'resist_dig_in') {
    const isHeavy = sample.archetypeAdapter === 'colossal_single_knee_brace' || sample.archetypeAdapter === 'clockwork_shield_plate';
    const lean = isHeavy ? -0.18 : -0.3;
    return {
      ...basePose, rootOffsetX: localX,
      pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + sample.kneeSinkPx * (isHeavy ? 1.1 : 1.55),
      hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - sample.offsetY * 0.5 : 0,
      torsoLeanRad: lean * (0.65 + 0.35 * sample.normalizedT), headNodRad: -0.22,
      frontShoulderRad: isHeavy ? 0.42 : 0.74, frontElbowFlexRad: isHeavy ? 1.1 : 1.18,
      backShoulderRad: isHeavy ? 0.28 : 0.42, backElbowFlexRad: isHeavy ? 0.85 : 0.96,
      frontFootOffsetX: basePose.frontFootOffsetX - (isHeavy ? 2.4 : 4.2),
      backFootOffsetX: basePose.backFootOffsetX + (isHeavy ? 1.8 : 2.8),
      clothSwayBias: 2.3,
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
    frontSh = sample.guardBroken ? 0.12 : isXGuard ? 0.82 - pushRamp * 0.08 : isOverheadGuard ? 1.34 : 0.86;
    frontEl = sample.guardBroken ? 0.95 : isXGuard ? 0.86 + pushRamp * 0.1 : isOverheadGuard ? 0.96 : 1.16;
    backSh = isXGuard ? (sample.guardBroken ? 0.18 : 0.22) : basePose.backShoulderRad;
    backEl = isXGuard ? (sample.guardBroken ? 0.45 : 0.36) : basePose.backElbowFlexRad;
  } else {
    frontSh = sample.guardBroken ? (isXGuard ? 0.14 : -0.26) : isOverheadGuard ? 1.68 : 0.96;
    frontEl = sample.guardBroken ? (isXGuard ? 1.18 : 0.65) : isOverheadGuard ? 1.24 : 1.62;
    backSh = sample.guardBroken ? (isXGuard ? 0.42 : 0.25) : isOverheadGuard ? 1.54 : 0.88;
    backEl = sample.guardBroken ? (isXGuard ? 1.12 : 0.74) : isOverheadGuard ? 1.18 : 1.48;
  }

  const isColossalKneel = isXGuard && sample.archetypeAdapter === 'colossal_single_knee_brace';
  const kneelBaseDrop =
    isXGuard && !isFloating
      ? isColossalKneel
        ? 14.5 + pushRamp * 3.4
        : sample.archetypeAdapter === 'clockwork_shield_plate'
          ? 2.2 + pushRamp * 2.6
          : 3.0 + pushRamp * 4.2
      : 0;
  const isHighShellBodyBreak = cue.kind === 'desperate_guard_break' && cue.targetSocket === 'overhead' && sample.guardBroken;
  const breakDrop = isHighShellBodyBreak && !isFloating ? 3.0 : 0;
  const effKneeSink = isXGuard ? (isColossalKneel || isStalemate ? 0 : sample.kneeSinkPx * pushRamp) : sample.kneeSinkPx;
  const effTorsoLean =
    isHighShellBodyBreak ? 0.34
      : isColossalKneel ? (sample.guardBroken ? -0.18 : 0.22 + pushRamp * 0.08)
        : isStalemate ? 0.14 : sample.torsoPitchRad;

  const isShieldEyes = cue.kind === 'shield_eyes_brace';
  return {
    ...basePose,
    rootOffsetX: localX,
    pelvisDropPx: isFloating ? 0 : basePose.pelvisDropPx + kneelBaseDrop + breakDrop + effKneeSink,
    hoverOffsetPx: isFloating ? basePose.hoverOffsetPx - (isStalemate ? 2.2 : sample.offsetY) : 0,
    torsoLeanRad: effTorsoLean,
    headNodRad: isHighShellBodyBreak ? 0.24 : isShieldEyes ? (cue.targetSocket === 'feet' ? 0.22 : -0.16) : sample.guardBroken ? -0.18 : isOverheadGuard ? 0.14 : 0.08,
    frontShoulderRad: frontSh,
    frontElbowFlexRad: frontEl,
    backShoulderRad: backSh,
    backElbowFlexRad: backEl,
    frontFootOffsetX: isColossalKneel ? basePose.frontFootOffsetX - 3.6 : isXGuard ? basePose.frontFootOffsetX - 2.0 : basePose.frontFootOffsetX,
    backFootOffsetX: isColossalKneel ? basePose.backFootOffsetX + 2.8 : isXGuard ? basePose.backFootOffsetX - 2.4 : basePose.backFootOffsetX,
    clothSwayBias: sample.guardBroken ? -2.2 : -0.9,
  };
}

function spawnRawCueSparks(
  pools: RenderPools, rng: SeededRng, x: number, y: number, facing: 1 | -1, heresyTier: HeresyVisualTier = 'none',
): void {
  const hOn = isHeresyActive(heresyTier);
  const rimHex = hOn ? resolveHeresyRimHex(heresyTier) : '#f5b855';
  for (let i = 0; i < 5; i += 1) {
    const ang = (rng.next() - 0.5) * 1.4;
    const spd = 28 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH, maxLifeMs: 130 + rng.nextInt(0, 80), layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'pixel', x, y,
      vx: Math.cos(ang) * spd * facing, vy: Math.sin(ang) * spd - 24,
      gravityPxPerSec2: 220, dragPerSec: 1.8, sizePx: 1,
      colorHex: hOn ? (i === 0 ? '#ffd6dc' : i % 2 === 0 ? rimHex : '#b91c1c') : (i === 0 ? '#fff3b0' : i % 2 === 0 ? '#f5b855' : '#dce6f5'),
      lightColorHex: rimHex, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
}

export function stepActiveDefenderCues(
  tracker: DefenderCueTracker, cues: readonly DefenderCue[] | undefined, actionElapsedMs: number, simDtMs: number,
  defenderRig: SkeletonRig, defenderHomeX: number, defenderWeapon: WeaponId | null, idleIdx: number,
  pools: RenderPools, rng: SeededRng, attackerFacing: 1 | -1 = 1, heresyTier: HeresyVisualTier = 'none',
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
    if (
      c &&
      (c.kind === 'failed_sidestep' || c.kind === 'panic_backpedal') &&
      actionElapsedMs >= c.tMs + c.durationMs &&
      actionElapsedMs < c.tMs + c.durationMs + 40
    ) {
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

  const isNewCue = tracker.activeCueIndex !== matchIndex;
  if (isNewCue) {
    tracker.activeCueIndex = matchIndex;
    tracker.sparkAccumMs = 32;
    tracker.dustAccumMs = 90;
    tracker.dustFired = false;
  }

  const arch = defenderRig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[arch];
  const facing = defenderRig.getFacing();
  const isCrossupRetreat = attackerFacing === -1 && (matchCue.kind === 'panic_backpedal' || matchCue.kind === 'failed_sidestep');
  const sampleFacing: 1 | -1 = isCrossupRetreat ? 1 : facing;
  const sample = sampleDefenderCue(matchCue, sampleElapsedMs, arch, sampleFacing, undefined, tracker.sampleScratch);
  const meleeWep = defenderWeapon && isMeleeWeaponId(defenderWeapon) ? defenderWeapon : null;
  if (matchCue.kind === 'scramble_rise') {
    tracker.pancake.active = false;
    tracker.pancake.phase = 'none';
    applyScrambleRiseCue(defenderRig, sample.normalizedT, meleeWep, idleIdx);
  } else {
    if (matchCue.kind === 'shield_eyes_brace' || matchCue.kind === 'desperate_guard_break') easeBraceOutOfCollapse(defenderRig, sample.normalizedT);
    const cueIdleIdx = matchCue.kind === 'x_guard_clash' ? 0 : idleIdx;
    const basePose = meleeWep
      ? evaluateMeleeStancePose(arch, meleeWep, cueIdleIdx)
      : evaluateIdleFramePose(arch, cueIdleIdx);
    defenderRig.setIKOverride(null);
    defenderRig.setCustomPose(buildCuePose(basePose, matchCue, sample, facing, spec.isFloating), 0);
  }

  const defFrame = defenderRig.getSolvedFrame();
  const sockets = defFrame.sockets;
  const isXGuard = matchCue.kind === 'x_guard_clash';
  const isOverhead = isXGuard || matchCue.targetSocket === 'overhead';
  const pushRamp = isXGuard ? computeXGuardPushRamp(sample.normalizedT) : 0;
  const isBeatAStalemate = isXGuard && !sample.guardBroken && sample.normalizedT < X_GUARD_BEAT_A_FRAC;
  const isBeatBSurge = isXGuard && !sample.guardBroken && sample.normalizedT >= X_GUARD_BEAT_A_FRAC;
  const surgeU = isBeatBSurge ? Math.min(1, (sample.normalizedT - X_GUARD_BEAT_A_FRAC) / (X_GUARD_SURGE_END_FRAC - X_GUARD_BEAT_A_FRAC)) : 0;
  const heroSurgeIntensity = isBeatBSurge ? Math.sin(surgeU * Math.PI * 0.9) : 0;
  const defenderCrackIntensity = !isXGuard || spec.isFloating ? 0 : sample.guardBroken ? 1 : isBeatBSurge ? Math.min(1, surgeU * 1.15) : 0;
  const effSparks = isXGuard ? (sample.normalizedT < 0.06 || (isBeatBSurge && surgeU >= 0.32) || sample.guardBroken) : matchCue.pressForce === 0 ? false : sample.emitsRawSparks;
  const effTremor = isXGuard ? (sample.guardBroken || isBeatAStalemate ? 0 : sample.tremorPx * (0.65 + pushRamp * 1.15)) : sample.tremorPx;
  let contactX = (isOverhead ? sockets.head.x : sockets.hand_main.x) + facing * 3;
  let contactY = isOverhead ? (arch === 'FloatingCaster' ? sockets.head.y - 5 : sockets.head.y - 2) : sockets.torso.y - 7;
  if (isXGuard) {
    if (arch === 'ColossalPinnacle') {
      const arm = defFrame.frontArmLocal;
      contactX = defFrame.rootX + (arm.elbowX * 0.12 + arm.handX * 0.88) * facing;
      contactY = defFrame.floorY + (arm.elbowY * 0.12 + arm.handY * 0.88);
    } else if (arch === 'FloatingCaster') {
      contactX = sockets.head.x + facing * 2;
      contactY = sockets.head.y - 5;
    } else {
      contactX = (sockets.hand_main.x + sockets.head.x) * 0.5 + facing * 3;
      contactY = Math.min(sockets.head.y + 4, sockets.hand_main.y);
    }
  }

  if (isNewCue && isXGuard) {
    const hOn = isHeresyActive(heresyTier);
    const catchCol = hOn ? resolveHeresyRimHex(heresyTier) : '#fff3b0';
    const catchGlow = hOn ? resolveHeresyRimHex(heresyTier) : '#f5b855';
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 145, layer: 'front', shape: 'ring',
      x: contactX, y: contactY, vx: 0, vy: 0, sizePx: 6,
      colorHex: catchCol, lightColorHex: catchGlow, lightRadiusPx: 11, lightIntensity: 0.48, glowBands: 2,
    });
    spawnRawCueSparks(pools, rng, contactX, contactY, facing, heresyTier);
  }

  if (effSparks && !(isXGuard && sample.normalizedT < 0.06)) {
    tracker.sparkAccumMs += simDtMs;
    const interval = isXGuard ? Math.max(18, 44 - pushRamp * 26) : 28;
    while (tracker.sparkAccumMs >= interval) {
      tracker.sparkAccumMs -= interval;
      spawnRawCueSparks(pools, rng, contactX, contactY, facing, heresyTier);
    }
  }
  if (sample.emitsBootDust) {
    const footX = defenderRig.getRootX() || defenderHomeX;
    if (isXGuard) {
      if (isBeatBSurge) {
        tracker.dustAccumMs += simDtMs;
        while (tracker.dustAccumMs >= 58) {
          tracker.dustAccumMs -= 58;
          spawnGroundDustFx(pools, rng, footX, FLOOR_Y, 4, '#5e566e');
        }
      }
    } else if (matchCue.kind === 'resist_dig_in') {
      tracker.dustAccumMs += simDtMs;
      while (tracker.dustAccumMs >= 42) {
        tracker.dustAccumMs -= 42;
        spawnGroundDustFx(pools, rng, footX, FLOOR_Y, 5, '#9b93a8');
        spawnBootPlowFrictionSparks(pools, rng, footX, FLOOR_Y, heresyTier, 3);
      }
    } else if (!tracker.dustFired) {
      tracker.dustFired = true;
      spawnGroundDustFx(pools, rng, footX, FLOOR_Y, 4, '#9b93a8');
    }
  }

  tracker.active = true;
  tracker.visual = {
    active: true, kind: matchCue.kind, archetypeAdapter: sample.archetypeAdapter, guardBroken: sample.guardBroken,
    normalizedT: sample.normalizedT, emitsRawSparks: effSparks, emitsCrackingWardPane: sample.emitsCrackingWardPane,
    emitsSilverDome: false, emitsSilverGhosts: false, contactX, contactY, tremorPx: effTremor,
    clashBeat: isXGuard ? (sample.guardBroken ? 'break' : isBeatBSurge ? 'surge' : 'stalemate') : undefined,
    heroSurgeIntensity: isXGuard ? heroSurgeIntensity : undefined,
    defenderCrackIntensity: isXGuard ? defenderCrackIntensity : undefined,
  };
  return true;
}

export function isDefenderRecovering(
  cue: DefenderCueTracker,
  skid: DefenderSkidTracker,
  flinch: FlinchTracker,
  launch: VerticalLaunchTracker,
  dodge: ProgressiveDodgeTracker,
  collapse: TragicCollapseTracker,
): boolean {
  return (
    collapse.active ||
    launch.active ||
    dodge.active ||
    skid.active ||
    cue.active ||
    cue.pancake.active ||
    cue.crush.active ||
    cue.kneeBuckle.active ||
    flinch.remainingMs > 0
  );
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
  readonly attackerFacing?: 1 | -1 | undefined;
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
  if (weaponId === 'axe') {
    triggerDefenderBriefFloorCrush(cueTracker.crush, defenderRig, idleIdx, triggerLethalNow);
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
  } else if (weaponId === 'astral_orb') {
    triggerDefenderGravityKneeBuckle(cueTracker.kneeBuckle, defenderRig, idleIdx);
  }
}

export function stepDefenderLifecycle(input: DefenderLifecycleInput): void {
  const act = input.liveAction;
  const hardBlocked = input.collapse.active || input.dodge.active;
  const blocked = hardBlocked || input.launch.active;
  let cueActive = false;

  if (act && act.clipSlot !== null && !hardBlocked) {
    const activeClip = act.resolvedClip ?? input.clipRegistry.getClip(act.request.weaponId, act.clipSlot);
    const finalHitIdx = act.script.hits.length - 1;
    const finalHitFired = finalHitIdx >= 0 && act.firedHitIndices.has(finalHitIdx);
    const cues = activeClip?.defenderCues?.filter((c) => {
      if (isHitDodgedForAction(act.request, resolveDefenderCueHitIndex(c, act.script))) return false;
      if (input.launch.active) return input.launch.phase === 'air' && c.kind === 'air_flail_catch';
      return c.kind !== 'air_flail_catch' && !finalHitFired;
    });
    cueActive = stepActiveDefenderCues(
      input.cueTracker, cues, act.elapsedMs, input.simDtMs, input.defenderRig, input.defenderHomeX,
      input.defenderWeapon, input.idleIdx, input.pools, input.rng, input.attackerFacing ?? 1, act.request.heresyTier ?? 'none',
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
          input.cueTracker.crush, input.defenderRig, input.defenderHomeX, meleeDefWep, input.idleIdx, input.simDtMs, onGroundDust, input.onStartCollapse,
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
    const canStartReturn = heroReturned && !pancakeActive && !crushActive && !buckleActive;
    stepDefenderCoulombSkid(
      input.skidTracker,
      input.defenderRig,
      input.defenderHomeX,
      input.defenderWeapon,
      input.idleIdx,
      canStartReturn,
      input.simDtMs,
      onGroundDust,
    );
  }
}
