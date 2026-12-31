import type { WeaponId } from '../../core/combat/combat_types.ts';
import {
  type AthleticDodgeFootworkSample,
  DODGE_STAGE_TARGETS_PX,
  DODGE_WEAVE_HOP_AGILE_PX,
  RUNWAY_EDGE_MARGIN_PX,
  sampleAthleticDodgeFootwork,
} from '../physics/footwork_solver.ts';
import { FLOOR_Y, LOGICAL_WIDTH, PORTRAIT_CROP_WIDTH } from '../render/compositor.ts';
import {
  type DefenderReactionKind,
  evaluateDefenderReactionPose,
  evaluateMeleeStancePose,
  isMeleeWeaponId,
} from '../render/melee_poses.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type JointPose, type SkeletonRig } from '../render/skeletons.ts';
import type {
  DeathBeat,
  DodgeGhostState,
  DroppedWeaponState,
  LanePreset,
} from './battle_types.ts';

export const DODGE_GHOST_DECAY_MS = 220;
export const DODGE_STEP_INCREMENT_PX = DODGE_STAGE_TARGETS_PX[0];
export const DODGE_STEP_OFFSETS_PX = [6, 12, 18, 24] as const;
export const DODGE_WEAVE_HOP_PX = DODGE_WEAVE_HOP_AGILE_PX;
export const DODGE_ARENA_MARGIN_PX = RUNWAY_EDGE_MARGIN_PX;
export const DODGE_GLIDE_RETURN_MS = 210;
export const DODGE_PHASE_MIN_ALPHA = 0.44;
export const DODGE_PHASE_IN_MS = 24;
export const DODGE_PHASE_HOLD_END_MS = 105;
export const DODGE_PHASE_WINDOW_MS = 165;
export const DODGE_PHASE_TINT_HEX = '#cbd5e1';
export const DODGE_PHASE_RIM_HEX = '#e2e8f0';

export interface DodgePhaseVisualSample {
  readonly alpha: number;
  readonly rimIntensity: number;
  readonly rimHex: string | null;
  readonly tintHex: string | null;
}

export function sampleDodgePhaseTranslucency(
  phaseElapsedMs: number,
  entryAlpha = 1,
): DodgePhaseVisualSample {
  if (!Number.isFinite(phaseElapsedMs) || phaseElapsedMs < 0 || phaseElapsedMs >= DODGE_PHASE_WINDOW_MS) {
    return { alpha: 1, rimIntensity: 0, rimHex: null, tintHex: null };
  }
  const safeEntry = Math.max(DODGE_PHASE_MIN_ALPHA, Math.min(1, Number.isFinite(entryAlpha) ? entryAlpha : 1));
  let alpha: number;
  if (phaseElapsedMs < DODGE_PHASE_IN_MS) {
    const u = phaseElapsedMs / DODGE_PHASE_IN_MS;
    const easeIn = 1 - (1 - u) * (1 - u);
    alpha = safeEntry + (DODGE_PHASE_MIN_ALPHA - safeEntry) * easeIn;
  } else if (phaseElapsedMs <= DODGE_PHASE_HOLD_END_MS) {
    alpha = DODGE_PHASE_MIN_ALPHA;
  } else {
    const u = (phaseElapsedMs - DODGE_PHASE_HOLD_END_MS) / (DODGE_PHASE_WINDOW_MS - DODGE_PHASE_HOLD_END_MS);
    const smoothOut = u * u * (3 - 2 * u);
    alpha = DODGE_PHASE_MIN_ALPHA + (1 - DODGE_PHASE_MIN_ALPHA) * smoothOut;
  }
  const rimIntensity = Math.max(0, Math.min(1, (1 - alpha) / (1 - DODGE_PHASE_MIN_ALPHA)));
  const phased = rimIntensity > 0.02;
  return {
    alpha,
    rimIntensity,
    rimHex: phased ? DODGE_PHASE_RIM_HEX : null,
    tintHex: phased ? DODGE_PHASE_TINT_HEX : null,
  };
}

export const DEATH_FREEZE_MS = 260;
export const DEATH_REEL_MS = 240;
export const DEATH_KNEE_DROP_MS = 220;
export const DEATH_SLUMP_HANG_MS = 200;
export const DEATH_FLAT_FALL_MS = 230;
export const DEATH_SIM_COLLAPSE_MS = DEATH_REEL_MS + DEATH_KNEE_DROP_MS + DEATH_SLUMP_HANG_MS + DEATH_FLAT_FALL_MS;
export const DEATH_TOTAL_TRAGIC_MS = DEATH_FREEZE_MS + DEATH_SIM_COLLAPSE_MS;

export interface ProgressiveDodgeTracker {
  active: boolean;
  stepCount: number;
  lastHitIndex: number;
  lastPoseKind: DefenderReactionKind | null;
  lanePreset: LanePreset;
  evadeDir: 1 | -1;
  fromOffsetX: number;
  targetOffsetX: number;
  currentOffsetX: number;
  stepElapsedMs: number;
  stepDurationMs: number;
  weaveHopActive: boolean;
  ghostsSpawnedThisStep: number;
  pushOffDustFired: boolean;
  basePose: JointPose | null;
  returning: boolean;
  returnElapsedMs: number;
  phaseElapsedMs: number;
  phaseEntryAlpha: number;
  renderAlpha: number;
  phaseRimIntensity: number;
  phaseRimHex: string | null;
  phaseTintHex: string | null;
  readonly sampleScratch: AthleticDodgeFootworkSample;
}

export interface TragicCollapseTracker {
  active: boolean;
  elapsedMs: number;
  beat: DeathBeat;
  kneelDustFired: boolean;
  flatDustFired: boolean;
  lastPoseBeat: string;
  groundedFlatLocked: boolean;
  lockedRootX: number;
  collapseDir?: 1 | -1 | undefined;
}

export function createDodgeTracker(): ProgressiveDodgeTracker {
  return {
    active: false,
    stepCount: 0,
    lastHitIndex: -1,
    lastPoseKind: null,
    lanePreset: 'desktop',
    evadeDir: 1,
    fromOffsetX: 0,
    targetOffsetX: 0,
    currentOffsetX: 0,
    stepElapsedMs: 0,
    stepDurationMs: 135,
    weaveHopActive: false,
    ghostsSpawnedThisStep: 0,
    pushOffDustFired: false,
    basePose: null,
    returning: false,
    returnElapsedMs: 0,
    phaseElapsedMs: DODGE_PHASE_WINDOW_MS,
    phaseEntryAlpha: 1,
    renderAlpha: 1,
    phaseRimIntensity: 0,
    phaseRimHex: null,
    phaseTintHex: null,
    sampleScratch: sampleAthleticDodgeFootwork('Humanoid', 0, 0, 135, 1, 0, LOGICAL_WIDTH, 9),
  };
}

export function getArenaRightBound(lanePreset: LanePreset): number {
  return lanePreset === 'portrait'
    ? (LOGICAL_WIDTH + PORTRAIT_CROP_WIDTH) * 0.5
    : LOGICAL_WIDTH;
}

export function getArenaLeftBound(lanePreset: LanePreset): number {
  return lanePreset === 'portrait'
    ? (LOGICAL_WIDTH - PORTRAIT_CROP_WIDTH) * 0.5
    : 0;
}

export function resolveDodgePoseForHit(hitIndex: number): DefenderReactionKind {
  if (hitIndex <= 0) return 'dodge_duck';
  if (hitIndex === 1) return 'dodge_step';
  if (hitIndex === 2) return 'dodge_sway';
  if (hitIndex === 3) return 'dodge_weave';
  return hitIndex % 2 === 1 ? 'dodge_weave' : 'dodge_sway';
}

export function createCollapseTracker(): TragicCollapseTracker {
  return {
    active: false,
    elapsedMs: 0,
    beat: 'none',
    kneelDustFired: false,
    flatDustFired: false,
    lastPoseBeat: '',
    groundedFlatLocked: false,
    lockedRootX: 0,
    collapseDir: 1,
  };
}

export function pushDefenderDodgeGhost(
  rig: SkeletonRig,
  weaponId: WeaponId | null,
  ghosts: DodgeGhostState[],
  idx: number,
): void {
  const tints = ['#dce8f5', '#b8cae0', '#92a8c4'] as const;
  ghosts.push({
    frame: rig.getSolvedFrame(),
    weaponId,
    ageMs: 0,
    maxLifeMs: DODGE_GHOST_DECAY_MS,
    tintHex: tints[idx % tints.length] ?? '#c6d4e1',
  });
}

export function triggerProgressiveDodgeHit(
  dodge: ProgressiveDodgeTracker,
  rig: SkeletonRig,
  homeX: number,
  lanePreset: LanePreset,
  weaponId: WeaponId | null,
  ghosts: DodgeGhostState[],
  hitIndex: number,
  idleIdx: number,
  evadeDir: 1 | -1 = 1,
): void {
  const safeIdx = Math.max(0, Math.floor(hitIndex));
  const arch = rig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[arch];
  const boundX = evadeDir > 0 ? getArenaRightBound(lanePreset) : getArenaLeftBound(lanePreset);
  const footwork = sampleAthleticDodgeFootwork(
    arch,
    safeIdx,
    135,
    135,
    evadeDir,
    homeX,
    boundX,
    spec.hurtboxHalfWidthPx,
    dodge.sampleScratch,
  );
  const poseKind = resolveDodgePoseForHit(safeIdx);
  const basePose = evaluateDefenderReactionPose(arch, poseKind, idleIdx);

  dodge.active = true;
  dodge.returning = false;
  dodge.returnElapsedMs = 0;
  dodge.stepCount += 1;
  dodge.lastHitIndex = safeIdx;
  dodge.lastPoseKind = poseKind;
  dodge.lanePreset = lanePreset;
  dodge.evadeDir = evadeDir;
  dodge.fromOffsetX = dodge.currentOffsetX;
  dodge.targetOffsetX = footwork.targetOffsetX;
  dodge.stepElapsedMs = 0;
  dodge.stepDurationMs = 135;
  dodge.weaveHopActive = footwork.stage === 'tucked_hop_weave';
  dodge.ghostsSpawnedThisStep = 1;
  dodge.pushOffDustFired = false;
  dodge.basePose = basePose;
  dodge.phaseEntryAlpha = dodge.renderAlpha;
  dodge.phaseElapsedMs = 0;

  pushDefenderDodgeGhost(rig, weaponId, ghosts, 0);
  rig.setCustomPose(basePose, 35);
}

export function stepProgressiveDodge(
  dodge: ProgressiveDodgeTracker,
  rig: SkeletonRig,
  homeX: number,
  weaponId: WeaponId | null,
  ghosts: DodgeGhostState[],
  attackerReturningHome: boolean,
  idleIdx: number,
  simDt: number,
  onGroundDust?: (x: number, count: number, colorHex: string) => void,
): void {
  if (!dodge.active) {
    dodge.renderAlpha = 1;
    dodge.phaseRimIntensity = 0;
    dodge.phaseRimHex = null;
    dodge.phaseTintHex = null;
    return;
  }

  dodge.phaseElapsedMs += simDt;
  const phaseSample = sampleDodgePhaseTranslucency(dodge.phaseElapsedMs, dodge.phaseEntryAlpha);
  dodge.renderAlpha = phaseSample.alpha;
  dodge.phaseRimIntensity = phaseSample.rimIntensity;
  dodge.phaseRimHex = phaseSample.rimHex;
  dodge.phaseTintHex = phaseSample.tintHex;

  if (!dodge.returning) {
    dodge.stepElapsedMs += simDt;
    const arch = rig.getArchetypeId();
    const spec = ARCHETYPE_SPECS[arch];
    const boundX = dodge.evadeDir > 0 ? getArenaRightBound(dodge.lanePreset) : getArenaLeftBound(dodge.lanePreset);
    const sample = sampleAthleticDodgeFootwork(
      arch,
      dodge.lastHitIndex,
      dodge.stepElapsedMs,
      dodge.stepDurationMs,
      dodge.evadeDir,
      homeX,
      boundX,
      spec.hurtboxHalfWidthPx,
      dodge.sampleScratch,
    );
    const u = sample.progress;
    const eased = 1 - (1 - u) * (1 - u);
    dodge.currentOffsetX = dodge.fromOffsetX + (dodge.targetOffsetX - dodge.fromOffsetX) * eased;
    const rawDisplayX = dodge.currentOffsetX + sample.swayOffsetX;
    const clampedDisplayX =
      dodge.evadeDir > 0
        ? Math.min(sample.availableRunwayPx, Math.max(0, rawDisplayX))
        : Math.max(-sample.availableRunwayPx, Math.min(0, rawDisplayX));
    rig.setRootX(homeX + clampedDisplayX);
    rig.setAirborneLiftPx(sample.airborneLiftPx);

    if (dodge.basePose) {
      const remainingRunway = Math.max(0, sample.availableRunwayPx - Math.abs(clampedDisplayX));
      const facing = rig.getFacing();
      const poseWorldShift = dodge.basePose.rootOffsetX * facing;
      const sameDir = poseWorldShift * dodge.evadeDir > 0;
      const clampedPoseRootX =
        sameDir && Math.abs(poseWorldShift) > remainingRunway
          ? Math.sign(dodge.basePose.rootOffsetX) * remainingRunway
          : dodge.basePose.rootOffsetX;
      rig.setCustomPose(
        {
          ...dodge.basePose,
          rootOffsetX: clampedPoseRootX,
          pelvisDropPx: spec.isFloating ? 0 : dodge.basePose.pelvisDropPx + sample.pelvisDropDeltaPx,
          frontFootOffsetX: dodge.basePose.frontFootOffsetX + sample.frontFootOffsetDeltaX,
          backFootOffsetX: dodge.basePose.backFootOffsetX + sample.backFootOffsetDeltaX,
        },
        0,
      );
    }

    if (sample.legPhase !== null) {
      rig.setLegOverride({
        phase: sample.legPhase,
        phaseProgress: u,
        landingEk: sample.legPhase === 'landing_compress' ? 220 : 0,
      });
    } else {
      rig.setLegOverride(null);
    }

    if (sample.pushOffDust && !dodge.pushOffDustFired) {
      dodge.pushOffDustFired = true;
      onGroundDust?.(homeX + dodge.fromOffsetX, 4, '#9b93a8');
    }

    if (dodge.ghostsSpawnedThisStep === 1 && dodge.stepElapsedMs >= 38) {
      pushDefenderDodgeGhost(rig, weaponId, ghosts, 1);
      dodge.ghostsSpawnedThisStep = 2;
    } else if (dodge.ghostsSpawnedThisStep === 2 && dodge.stepElapsedMs >= 78) {
      pushDefenderDodgeGhost(rig, weaponId, ghosts, 2);
      dodge.ghostsSpawnedThisStep = 3;
    }

    if (attackerReturningHome && u >= 0.8) {
      dodge.returning = true;
      dodge.weaveHopActive = false;
      dodge.returnElapsedMs = 0;
      dodge.fromOffsetX = clampedDisplayX;
      rig.setAirborneLiftPx(0);
      rig.setLegOverride(null);
      if (weaponId && isMeleeWeaponId(weaponId)) rig.setCustomPose(evaluateMeleeStancePose(arch, weaponId, idleIdx), 75);
      else rig.setPose('idle', { blendMs: 75 });
    }
    return;
  }

  dodge.returnElapsedMs += simDt;
  const ru = Math.min(1, dodge.returnElapsedMs / DODGE_GLIDE_RETURN_MS);
  const easedReturn = 1 - (1 - ru) * (1 - ru);
  dodge.currentOffsetX = dodge.fromOffsetX * (1 - easedReturn);
  rig.setRootX(homeX + dodge.currentOffsetX);
  rig.setAirborneLiftPx(0);
  if (ru >= 1) {
    dodge.active = false;
    dodge.currentOffsetX = 0;
    dodge.basePose = null;
    dodge.phaseElapsedMs = DODGE_PHASE_WINDOW_MS;
    dodge.renderAlpha = 1;
    dodge.phaseRimIntensity = 0;
    dodge.phaseRimHex = null;
    dodge.phaseTintHex = null;
    rig.setLegOverride(null);
    rig.setRootX(homeX);
  }
}

export function stepTragicCollapse(
  collapse: TragicCollapseTracker,
  rig: SkeletonRig,
  homeX: number,
  idleIdx: number,
  simDt: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
  onCameraShake: (ampPx: number, durationMs: number) => void,
): void {
  if (!collapse.active) return;
  if (collapse.groundedFlatLocked) {
    collapse.beat = 'flat';
    rig.setRootX(collapse.lockedRootX);
    rig.setAirborneLiftPx(0);
    rig.setCollapseProgress(1);
    return;
  }
  collapse.elapsedMs += simDt;
  const t = collapse.elapsedMs;
  const reelEnd = DEATH_REEL_MS;
  const kneeEnd = reelEnd + DEATH_KNEE_DROP_MS;
  const hangEnd = kneeEnd + DEATH_SLUMP_HANG_MS;

  const anchorX = collapse.lockedRootX !== 0 ? collapse.lockedRootX : homeX;
  const dir: 1 | -1 = collapse.collapseDir ?? 1;
  const reelSpan = dir < 0 ? Math.min(20, Math.max(8, Math.abs(anchorX - homeX) * 0.65)) : 6;
  const kneeRest = dir < 0 ? reelSpan + 2.5 : 4.5;

  if (t < reelEnd) {
    collapse.beat = 'reel';
    const u = t / reelEnd;
    rig.setRootX(anchorX + dir * Math.sin(u * Math.PI * 0.5) * reelSpan);
    collapse.elapsedMs = t;
    rig.setCollapseProgress(u * 0.12);
    if (collapse.lastPoseBeat !== 'reel') {
      collapse.lastPoseBeat = 'reel';
      rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'death_reel', idleIdx), 45);
    }
    return;
  }

  if (t < kneeEnd) {
    collapse.beat = 'kneel_hang';
    const u = (t - reelEnd) / DEATH_KNEE_DROP_MS;
    const eased = u * u;
    rig.setRootX(anchorX + dir * (reelSpan + (kneeRest - reelSpan) * u));
    rig.setCollapseProgress(0.12 + eased * 0.36);
    if (collapse.lastPoseBeat !== 'kneel') {
      collapse.lastPoseBeat = 'kneel';
      const bucklePose = rig.getCollapseOrientation() === 'supine' ? 'death_supine_buckle' : 'death_kneel';
      rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), bucklePose, idleIdx), 70);
    }
    if (!collapse.kneelDustFired && u >= 0.85) {
      collapse.kneelDustFired = true;
      onGroundDust(anchorX + dir * kneeRest, 6, '#9b93a8');
    }
    return;
  }

  if (t < hangEnd) {
    collapse.beat = 'kneel_hang';
    const hangU = (t - kneeEnd) / DEATH_SLUMP_HANG_MS;
    const tremor = Math.sin(hangU * Math.PI * 6) * 0.55;
    rig.setRootX(anchorX + dir * kneeRest + tremor);
    rig.setCollapseProgress(0.48 + hangU * 0.04);
    return;
  }

  collapse.beat = 'flat';
  const fallU = Math.min(1, (t - hangEnd) / DEATH_FLAT_FALL_MS);
  const easedFall = fallU * fallU;
  rig.setRootX(anchorX + dir * (kneeRest + easedFall * 2.0));
  rig.setCollapseProgress(0.52 + easedFall * 0.48);
  if (collapse.lastPoseBeat !== 'flat') {
    collapse.lastPoseBeat = 'flat';
    const flatPose = rig.getCollapseOrientation() === 'supine' ? 'death_supine_flat' : 'death_flat';
    rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), flatPose, idleIdx), 65);
  }
  if (!collapse.flatDustFired && fallU >= 0.92) {
    collapse.flatDustFired = true;
    onGroundDust(anchorX + dir * (kneeRest + 2.0), 14, '#c6d4e1');
    onCameraShake(3, 120);
  }
}

function resolveDroppedWeaponRestPose(weaponId: WeaponId): { readonly restY: number; readonly restAngleRad: number } {
  if (weaponId === 'axe') return { restY: FLOOR_Y - 5, restAngleRad: -0.18 };
  return { restY: FLOOR_Y - 2.2, restAngleRad: 0.04 };
}

export function stepDroppedWeaponPhysics(
  dw: DroppedWeaponState | null,
  simDt: number,
  onBounce: (x: number) => void,
): DroppedWeaponState | null {
  if (!dw || dw.settled) return dw;
  const dtSec = simDt * 0.001;
  const ny = dw.y + dw.vy * dtSec;
  const nx = dw.x + dw.vx * dtSec;
  const nvy = dw.vy + 420 * dtSec;
  const { restY, restAngleRad } = resolveDroppedWeaponRestPose(dw.weaponId);
  if (ny >= restY) {
    if (dw.bounceCount < 1 && Math.abs(nvy) > 36) {
      onBounce(nx);
      return {
        ...dw,
        x: nx,
        y: restY,
        vx: dw.vx * 0.45,
        vy: -Math.max(44, Math.abs(nvy) * 0.32),
        angleRad: dw.angleRad + (restAngleRad - dw.angleRad) * 0.6,
        bounceCount: dw.bounceCount + 1,
        settled: false,
      };
    }
    return {
      ...dw,
      x: nx,
      y: restY,
      vx: 0,
      vy: 0,
      angleRad: restAngleRad,
      settled: true,
    };
  }
  return {
    ...dw,
    x: nx,
    y: ny,
    vy: nvy,
    angleRad: dw.angleRad + (restAngleRad - dw.angleRad) * Math.min(1, dtSec * 4.5),
  };
}

export function stepDodgeGhosts(ghosts: DodgeGhostState[], simDt: number): void {
  for (let i = ghosts.length - 1; i >= 0; i -= 1) {
    const g = ghosts[i];
    if (!g) continue;
    g.ageMs += simDt;
    if (g.ageMs >= g.maxLifeMs) ghosts.splice(i, 1);
  }
}

export function beginTragicCollapse(
  collapse: TragicCollapseTracker,
  rig: SkeletonRig,
  defenderWeapon: WeaponId | null,
  currentDropped: DroppedWeaponState | null,
  startGroundedFlat = false,
  collapseDir: 1 | -1 = 1,
  groundedOrientation: CollapseOrientation = 'prone',
): DroppedWeaponState | null {
  if (collapse.active) return currentDropped;
  collapse.active = true;
  collapse.collapseDir = collapseDir;
  if (startGroundedFlat) {
    collapse.groundedFlatLocked = true;
    collapse.lockedRootX = rig.getRootX();
    collapse.elapsedMs = DEATH_SIM_COLLAPSE_MS;
    collapse.beat = 'flat';
    collapse.kneelDustFired = true;
    collapse.flatDustFired = true;
    collapse.lastPoseBeat = 'flat';
    rig.setAirborneLiftPx(0);
    rig.setLegOverride(null);
    rig.setCollapseOrientation(groundedOrientation);
    rig.setCollapseProgress(1);
    rig.setCustomPose(
      evaluateDefenderReactionPose(
        rig.getArchetypeId(),
        groundedOrientation === 'supine' ? 'death_supine_flat' : 'death_flat',
        0,
      ),
      0,
    );
  } else {
    collapse.groundedFlatLocked = false;
    collapse.lockedRootX = rig.getRootX();
    collapse.elapsedMs = 0;
    collapse.beat = 'reel';
    rig.setCollapseOrientation(collapseDir < 0 ? 'prone' : 'supine');
  }
  if (defenderWeapon && !currentDropped) {
    const hand = rig.getSockets().hand_main;
    const facing = rig.getFacing();
    const { restY } = resolveDroppedWeaponRestPose(defenderWeapon);
    return {
      weaponId: defenderWeapon,
      x: hand.x + facing * 6,
      y: Math.min(hand.y, restY - 4),
      vx: facing * 38,
      vy: -56,
      angleRad: -0.32,
      facing,
      bounceCount: 0,
      settled: false,
    };
  }
  return currentDropped;
}
