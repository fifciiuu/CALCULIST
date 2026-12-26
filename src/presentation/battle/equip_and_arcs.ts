import type { SeededRng } from '../../core/rng.ts';
import type { ActionScript } from '../../core/timing/action_schema.ts';
import { getWeaponById } from '../../data/weapons.ts';
import {
  type GlowSwapMode,
  getGlowSwapDurationMs,
  sampleGlowSwapState,
} from '../physics/anatomy_constraints.ts';
import type { FlinchHitWeight } from '../physics/footwork_solver.ts';
import {
  computeLandingKineticEnergy,
  computeTotalMassKg,
} from '../physics/kinematics_solver.ts';
import type { WeaponTipTrailBuffer } from '../render/anim_clip.ts';
import {
  type DefenderReactionKind,
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeStancePose,
} from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonRig, blendJointPoses } from '../render/skeletons.ts';
import {
  type ActiveSlashArc,
  type WeaponPerspectiveState,
  computeGrazeDashX,
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
} from '../render/weapon_renderer.ts';
import type {
  BattleSceneSnapshot,
  DeathBeat,
  DodgeGhostState,
  DroppedWeaponState,
  EquipGlintState,
  GlintEffectState,
  LanePreset,
  MeleeVerdict,
  TriggeredHitGateLog,
} from './battle_types.ts';
import type { BattleCameraSnapshot } from './camera.ts';
import {
  type FlinchTracker,
  type VerticalLaunchTracker,
  getLaunchProfile,
} from './choreographer_fx.ts';
import {
  type ActiveSlashEntry,
  computeHitHeightOffsetY,
  emitHitFeedbackFx,
  resolveSlashStyle,
  spawnBacklashFeedback,
  spawnBladeDissolveSparks,
  spawnDodgeFloater,
  spawnWhiffFeedback,
} from './combat_fx_emitters.ts';

export {
  type ActiveSlashEntry,
  computeHitHeightOffsetY,
  emitHitFeedbackFx,
  spawnBacklashFeedback,
  spawnDodgeFloater,
  spawnWhiffFeedback,
};

export interface EquipSwapState {
  readonly fromWeapon: MeleeWeaponId;
  readonly toWeapon: MeleeWeaponId;
  readonly keepHolster: boolean;
  readonly mode: GlowSwapMode;
  elapsedMs: number;
  readonly durationMs: number;
  swappedAtMidpoint: boolean;
  glintSparksFired: boolean;
}

export interface EquipSwapVisualState {
  readonly weaponOpacity: number;
  readonly weaponGlowHex: string | null;
  readonly weaponGlowMix: number;
  readonly holsterOpacity: number;
  readonly holsterGlowHex: string | null;
  readonly holsterGlowMix: number;
  readonly catchDipPx: number;
}

export interface EquipSwapStepResult {
  readonly done: boolean;
  readonly swappedWeapon: MeleeWeaponId | null;
  readonly swappedHolster: MeleeWeaponId | null | undefined;
  readonly perspective: WeaponPerspectiveState;
  readonly customOrigin: { readonly x: number; readonly y: number } | null;
  readonly glint: EquipGlintState | null;
  readonly visual: EquipSwapVisualState;
}

export function createEquipSwapState(
  fromWeapon: MeleeWeaponId,
  toWeapon: MeleeWeaponId,
  keepHolster: boolean,
  mode: GlowSwapMode = 'standard',
): EquipSwapState {
  return {
    fromWeapon,
    toWeapon,
    keepHolster,
    mode,
    elapsedMs: 0,
    durationMs: getGlowSwapDurationMs(mode),
    swappedAtMidpoint: false,
    glintSparksFired: false,
  };
}

export function stepEquipSwapState(
  swap: EquipSwapState,
  rig: SkeletonRig,
  pools: RenderPools,
  rng: SeededRng,
  idleIdx: number,
  simDt: number,
): EquipSwapStepResult {
  swap.elapsedMs += simDt;
  const sample = sampleGlowSwapState(swap.elapsedMs, swap.mode, swap.fromWeapon, swap.toWeapon);
  const archId = rig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[archId];
  const fromPose = evaluateMeleeStancePose(archId, swap.fromWeapon, idleIdx);
  const toPose = evaluateMeleeStancePose(archId, swap.toWeapon, idleIdx);
  const blended = blendJointPoses(fromPose, toPose, sample.stanceBlendT, spec);
  rig.setIKOverride(null);
  rig.setCustomPose({ ...blended, pelvisDropPx: blended.pelvisDropPx + sample.catchDipPx }, 0);

  let swappedWeapon: MeleeWeaponId | null = null;
  let swappedHolster: MeleeWeaponId | null | undefined = undefined;
  if (!swap.swappedAtMidpoint && sample.progress >= 0.5) {
    swap.swappedAtMidpoint = true;
    swappedWeapon = swap.toWeapon;
    swappedHolster = swap.keepHolster && swap.fromWeapon !== 'gauntlets' ? swap.fromWeapon : null;
  }

  const sockets = rig.getSockets();
  const isPostMid = sample.progress >= 0.5;
  const activeWeapon = isPostMid ? swap.toWeapon : swap.fromWeapon;
  const perspective: WeaponPerspectiveState = activeWeapon === 'gauntlets' ? 'fitted_gauntlet' : 'profile';
  const glowHex = sample.isCrimsonLightning ? '#ff2a3c' : '#f2c14e';
  const weaponOpacity = isPostMid ? sample.newWeaponAlpha : sample.oldWeaponAlpha;
  const holsterOpacity = swap.keepHolster ? (isPostMid ? sample.holsterOldAlpha : sample.holsterNewAlpha) : 0;

  if (!swap.glintSparksFired && sample.progress >= 0.5) {
    swap.glintSparksFired = true;
    spawnBladeDissolveSparks(pools, rng, sockets.hand_main.x, sockets.hand_main.y, sample.isCrimsonLightning || swap.toWeapon === 'gauntlets');
  }

  const done = sample.phase === 'done';
  const glint: EquipGlintState | null = !done && sample.glowIntensity > 0.08
    ? {
        x: sockets.hand_main.x,
        y: sockets.hand_main.y,
        progress: sample.progress,
        isGauntletBurst: swap.toWeapon === 'gauntlets' && isPostMid,
        isCrimsonLightning: sample.isCrimsonLightning,
      }
    : null;

  return {
    done,
    swappedWeapon,
    swappedHolster,
    perspective,
    customOrigin: null,
    glint,
    visual: {
      weaponOpacity: done ? 1 : weaponOpacity,
      weaponGlowHex: done || sample.glowIntensity <= 0.05 ? null : glowHex,
      weaponGlowMix: done ? 0 : sample.glowIntensity * 0.72,
      holsterOpacity: done ? 1 : holsterOpacity,
      holsterGlowHex: done || !swap.keepHolster || sample.glowIntensity <= 0.05 ? null : glowHex,
      holsterGlowMix: done || !swap.keepHolster ? 0 : sample.glowIntensity * 0.55,
      catchDipPx: sample.catchDipPx,
    },
  };
}

export function resolveStrikePerspective(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
): WeaponPerspectiveState {
  if (weaponId === 'gauntlets') return 'fitted_gauntlet';
  if (weaponId === 'spear') return 'thrust_lunge';
  if (weaponId === 'sword') return verdict === 'Crit' && hitIndex === 1 ? 'horizontal_backhand' : 'horizontal_forehand';
  if (weaponId === 'greatsword' && verdict === 'Normal') return 'horizontal_forehand';
  return 'profile';
}

export function buildBladeLockedSlashEntry(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  isFinalHit: boolean,
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  aimRad: number,
  perspective: WeaponPerspectiveState,
): ActiveSlashEntry {
  const atkSockets = attackerRig.getSockets();
  const defSockets = defenderRig.getSockets();
  const reachPx = getWeaponById(weaponId).reachPx;
  const style = resolveSlashStyle(weaponId, verdict, hitIndex);
  const isLeftGauntlet = weaponId === 'gauntlets' && verdict === 'Crit' && (hitIndex === 0 || hitIndex === 2);
  const isUppercut = style === 'gauntlet_uppercut';
  const isSpear = style === 'spear_thrust' || style === 'spear_impale';
  const offsetY = computeHitHeightOffsetY(weaponId, verdict, hitIndex);

  const anchorMode: ActiveSlashEntry['anchorMode'] = isUppercut
    ? 'target_chin'
    : isSpear
      ? 'spear_tip'
      : isLeftGauntlet
        ? 'hand_off'
        : 'hand_main';
  const tip = isSpear
    ? getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, aimRad, 1, perspective)
    : null;

  return {
    style,
    anchorMode,
    offsetY,
    originX: isUppercut ? defSockets.hurtbox.centerX : tip ? tip.x : isLeftGauntlet ? atkSockets.hand_off.x : atkSockets.hand_main.x,
    originY: isUppercut ? defSockets.head.y + 6 : (tip ? tip.y : isLeftGauntlet ? atkSockets.hand_off.y : atkSockets.hand_main.y) + offsetY,
    facing: 1,
    aimElevationRad: aimRad,
    isCrit: verdict === 'Crit',
    radiusPx: verdict === 'Graze' ? reachPx * 0.72 : reachPx * (verdict === 'Crit' && isFinalHit ? 1.15 : 0.96),
    ageMs: 0,
    maxLifeMs: verdict === 'Crit' && isFinalHit ? 110 : 92,
  };
}

export function snapOffBladeLockedSlashEntries(
  slashArcs: ActiveSlashEntry[],
  pools: RenderPools,
  rng: SeededRng,
): void {
  while (slashArcs.length > 0) {
    const removed = slashArcs.pop();
    if (removed && removed.style !== 'whiff_air') {
      spawnBladeDissolveSparks(pools, rng, removed.originX, removed.originY, removed.isCrit);
    }
  }
}

export function stepBladeLockedSlashEntries(
  slashArcs: ActiveSlashEntry[],
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  aimRad: number,
  perspective: WeaponPerspectiveState,
  pools: RenderPools,
  rng: SeededRng,
  simDt: number,
): void {
  const atkSockets = attackerRig.getSockets();
  const defSockets = defenderRig.getSockets();
  for (let i = slashArcs.length - 1; i >= 0; i -= 1) {
    const arc = slashArcs[i];
    if (!arc) continue;
    arc.ageMs += simDt;
    if (arc.anchorMode === 'hand_main') {
      arc.originX = atkSockets.hand_main.x;
      arc.originY = atkSockets.hand_main.y + arc.offsetY;
    } else if (arc.anchorMode === 'hand_off') {
      arc.originX = atkSockets.hand_off.x;
      arc.originY = atkSockets.hand_off.y + arc.offsetY;
    } else if (arc.anchorMode === 'spear_tip') {
      const tip = getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, aimRad, 1, perspective);
      arc.originX = tip.x;
      arc.originY = tip.y + arc.offsetY;
    } else if (arc.anchorMode === 'target_chin') {
      arc.originX = defSockets.hurtbox.centerX;
      arc.originY = defSockets.head.y + 6;
    }
    if (arc.ageMs >= arc.maxLifeMs) {
      slashArcs.splice(i, 1);
      if (arc.style !== 'whiff_air') spawnBladeDissolveSparks(pools, rng, arc.originX, arc.originY, arc.isCrit);
    }
  }
}

export function findSpearRecoilHitIndex(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  script: ActionScript,
  firedHitIndices: ReadonlySet<number>,
  activeElapsed: number,
): number {
  if (weaponId !== 'spear' || (verdict !== 'Normal' && verdict !== 'Crit')) return -1;
  for (let i = 0; i < script.hits.length; i += 1) {
    const hit = script.hits[i];
    if (!hit || firedHitIndices.has(i)) continue;
    const cockStart = i === 0 ? 0 : Math.max(0, hit.t - 105);
    if (activeElapsed >= cockStart && activeElapsed < hit.t && (verdict === 'Normal' || i < script.hits.length - 1)) {
      return i;
    }
  }
  return -1;
}

export function resolveFinisherGlintAnchor(
  attackerRig: SkeletonRig,
  weaponId: MeleeWeaponId,
): { readonly x: number; readonly y: number } {
  const sockets = attackerRig.getSockets();
  if (weaponId === 'sword') {
    const f = attackerRig.getFacing();
    const hand = sockets.hand_main;
    if (hand.y <= sockets.head.y + 6) {
      return { x: hand.x - 8 * f, y: hand.y - 25 };
    }
    return { x: hand.x + 15 * f, y: hand.y - 16 };
  }
  const anchor = weaponId === 'gauntlets' ? sockets.shoulder_r : sockets.hand_main;
  return {
    x: anchor.x + (weaponId === 'gauntlets' ? 2 : weaponId === 'greatsword' ? 0 : 8),
    y: anchor.y + (weaponId === 'greatsword' || weaponId === 'axe' ? -12 : -2),
  };
}

export function resolveFlinchHitWeight(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  totalHits: number,
  isFinalHit: boolean,
  willBeDead: boolean,
): FlinchHitWeight {
  if (verdict === 'Graze') return 'setup';
  if (totalHits > 1 && !isFinalHit) return 'setup';
  if (willBeDead || (verdict === 'Crit' && isFinalHit)) return 'finisher';
  if (weaponId === 'greatsword' || weaponId === 'axe') return 'heavy';
  return 'normal';
}

export function applyDefenderHitReaction(
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  defenderWeapon: MeleeWeaponId | null,
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  totalHits: number,
  isFinalHit: boolean,
  willBeDead: boolean,
  triggerLethalNow: boolean,
  hitDodged: boolean,
  idleIdx: number,
  flinch: FlinchTracker,
  launch: VerticalLaunchTracker,
): boolean {
  if (hitDodged) return false;
  const defArch = defenderRig.getArchetypeId();
  const defMassKg = computeTotalMassKg(defArch, 'medium', defenderWeapon ?? undefined);

  if (weaponId === 'gauntlets' && verdict === 'Crit' && hitIndex === 3) {
    const profile = getLaunchProfile(defArch);
    const impactVy = Math.sqrt(2 * 680 * 1.35 * Math.max(1, profile.peakHeightPx));
    flinch.remainingMs = 0;
    flinch.basePose = null;
    launch.active = true;
    launch.phase = 'air';
    launch.elapsedMs = 0;
    launch.airDurationMs = profile.airDurationMs;
    launch.peakHeightPx = profile.peakHeightPx;
    launch.landingEk = computeLandingKineticEnergy(defMassKg, impactVy);
    launch.postReturnWaitMs = 0;
    launch.standUpDurationMs = 185;
    launch.lethal = triggerLethalNow;
    defenderRig.setRootX(defenderHomeX);
    defenderRig.setLegOverride({ phase: 'toe_off', phaseProgress: 0 });
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'launch_air', idleIdx), 40);
    return false;
  }
  if (triggerLethalNow) {
    flinch.tier = 3;
    flinch.remainingMs = 0;
    flinch.basePose = null;
    defenderRig.setLegOverride(null);
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'death_reel', idleIdx), 30);
    return true;
  }

  const hitWeight = resolveFlinchHitWeight(weaponId, verdict, totalHits, isFinalHit, willBeDead);
  const tier: 1 | 2 | 3 = hitWeight === 'setup' ? 1 : hitWeight === 'finisher' ? 3 : 2;
  const durationMs = hitWeight === 'finisher' ? 290 : hitWeight === 'heavy' ? 245 : hitWeight === 'normal' ? 210 : 145;
  const basePose = evaluateDefenderReactionPose(defArch, tier === 3 ? 'flinch3' : tier === 2 ? 'flinch2' : 'flinch1', idleIdx);

  flinch.tier = tier;
  flinch.hitWeight = hitWeight;
  flinch.elapsedMs = 0;
  flinch.durationMs = durationMs;
  flinch.remainingMs = durationMs;
  flinch.knockbackDir = defenderRig.getFacing() === -1 ? 1 : -1;
  flinch.totalMassKg = defMassKg;
  flinch.basePose = basePose;
  flinch.soleDustFired = false;
  flinch.heelDustFired = false;

  defenderRig.setCustomPose(basePose, 38);
  return false;
}

export interface SnapshotBuildParams {
  readonly lanePreset: LanePreset;
  readonly activeScript: ActionScript | null;
  readonly activeVerdict: MeleeVerdict | null;
  readonly actionRunning: boolean;
  readonly equipSwapRunning: boolean;
  readonly victoryFlourishRunning: boolean;
  readonly actionElapsedMs: number;
  readonly actionDurationMs: number;
  readonly dashX: number;
  readonly camera: BattleCameraSnapshot;
  readonly attackerRig: SkeletonRig;
  readonly defenderRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly defenderHomeX: number;
  readonly attackerVelocityX?: number | undefined;
  readonly defenderVelocityX?: number | undefined;
  readonly attackerWeapon: MeleeWeaponId;
  readonly defenderWeapon: MeleeWeaponId | null;
  readonly holsterWeapon: MeleeWeaponId | null;
  readonly attackerPerspective: WeaponPerspectiveState;
  readonly attackerCustomOrigin: { readonly x: number; readonly y: number } | null;
  readonly attackerSwingAngleRad: number;
  readonly attackerAimRad: number;
  readonly attackerHitFlashHex: string | null;
  readonly attackerSwapVisual?: EquipSwapVisualState | null | undefined;
  readonly attackerHolsterSwayPx?: number | undefined;
  readonly defenderHitFlashHex: string | null;
  readonly defenderFallen: boolean;
  readonly defenderLaunched: boolean;
  readonly defenderDroppedWeapon: DroppedWeaponState | null;
  readonly defenderDodgeGhosts: readonly DodgeGhostState[];
  readonly slashArcs: readonly ActiveSlashEntry[];
  readonly activeGlint: GlintEffectState | null;
  readonly equipGlint: EquipGlintState | null;
  readonly defenderHp: number;
  readonly defenderMaxHp: number;
  readonly dodgeStepCount: number;
  readonly lastDodgePoseKind: DefenderReactionKind | null;
  readonly deathBeat: DeathBeat;
  readonly triggeredGates: readonly TriggeredHitGateLog[];
}

export function resolveActionDashX(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  dashMs: number,
  attackerHomeX: number,
  defenderHomeX: number,
  fullDashX: number,
  defHurtboxFrontX: number,
): number {
  if (verdict === 'Backlash' || dashMs <= 0) return attackerHomeX;
  if (verdict === 'Graze') {
    return computeGrazeDashX({
      attackerHomeX,
      attackerFacing: 1,
      grazeTipOffsetPx: getWeaponById(weaponId).grazeTipOffsetPx,
      targetHurtboxFrontX: defHurtboxFrontX,
      targetFootX: defenderHomeX,
    });
  }
  if (verdict === 'Whiff') return attackerHomeX + (fullDashX - attackerHomeX) * 0.68;
  return fullDashX;
}

export function recordAttackerWeaponTip(
  trail: WeaponTipTrailBuffer,
  attackerRig: SkeletonRig,
  weaponId: MeleeWeaponId,
  aimRad: number,
  swingAngleRad: number,
  perspective: WeaponPerspectiveState,
  active: boolean,
): void {
  const sockets = attackerRig.getSockets();
  const hand = sockets.hand_main;
  let angleRad = hand.angleRad + aimRad + swingAngleRad;
  if (weaponId === 'greatsword' || weaponId === 'axe') {
    angleRad = computeTwoHandPommelAxis(sockets.hand_main, sockets.hand_off, attackerRig.getFacing()).angleRad;
  } else if (weaponId === 'spear') {
    angleRad = -0.04 + aimRad;
  } else if (weaponId === 'sword') {
    angleRad = hand.angleRad - 0.55 + aimRad + swingAngleRad;
  }
  const tip = getWeaponTipWorld(weaponId, hand.x, hand.y, angleRad, attackerRig.getFacing(), perspective);
  trail.push(tip.x, tip.y, hand.x, hand.y, active);
}

export function buildBattleSceneSnapshot(p: SnapshotBuildParams): BattleSceneSnapshot {
  const arcs: ActiveSlashArc[] = p.slashArcs.map((a) => ({
    style: a.style, originX: a.originX, originY: a.originY, facing: a.facing,
    aimElevationRad: a.aimElevationRad, progress: a.maxLifeMs > 0 ? Math.min(1, a.ageMs / a.maxLifeMs) : 1,
    isCrit: a.isCrit, radiusPx: a.radiusPx, bladeLocked: true,
  }));
  return {
    lanePreset: p.lanePreset,
    activeScript: p.activeScript,
    activeVerdict: p.activeVerdict,
    actionRunning: p.actionRunning,
    equipSwapRunning: p.equipSwapRunning,
    victoryFlourishRunning: p.victoryFlourishRunning,
    actionElapsedMs: p.actionElapsedMs,
    actionDurationMs: p.actionDurationMs,
    dashX: p.dashX,
    camera: p.camera,
    cameraLeadX: p.camera.x,
    shakeOffsetX: p.camera.shakeX,
    shakeOffsetY: p.camera.shakeY,
    shakeAmplitudePx: p.camera.shakeAmplitudePx,
    attacker: {
      role: 'attacker', archetypeId: p.attackerRig.getArchetypeId(), facing: p.attackerRig.getFacing(),
      homeX: p.attackerHomeX, x: p.attackerRig.getRootX(), velocityX: p.attackerVelocityX,
      airborneLiftPx: p.attackerRig.getAirborneLiftPx(),
      collapseProgress: p.attackerRig.getCollapseProgress(), isFallen: false, frame: p.attackerRig.getSolvedFrame(),
      weaponId: p.attackerWeapon, holsterWeaponId: p.holsterWeapon === 'gauntlets' ? null : p.holsterWeapon,
      perspectiveState: p.attackerPerspective, customWeaponOrigin: p.attackerCustomOrigin,
      swingAngleOffsetRad: p.attackerSwingAngleRad, aimElevationRad: p.attackerAimRad,
      hitFlashHex: p.attackerHitFlashHex,
      weaponOpacity: p.attackerSwapVisual?.weaponOpacity,
      weaponGlowHex: p.attackerSwapVisual?.weaponGlowHex,
      weaponGlowMix: p.attackerSwapVisual?.weaponGlowMix,
      holsterOpacity: p.attackerSwapVisual?.holsterOpacity,
      holsterGlowHex: p.attackerSwapVisual?.holsterGlowHex,
      holsterGlowMix: p.attackerSwapVisual?.holsterGlowMix,
      holsterSwayPx: p.attackerHolsterSwayPx,
      catchDipPx: p.attackerSwapVisual?.catchDipPx,
      droppedWeapon: null, dodgeGhosts: [],
    },
    defender: {
      role: 'defender', archetypeId: p.defenderRig.getArchetypeId(), facing: p.defenderRig.getFacing(),
      homeX: p.defenderHomeX, x: p.defenderRig.getRootX(), velocityX: p.defenderVelocityX,
      airborneLiftPx: p.defenderRig.getAirborneLiftPx(),
      collapseProgress: p.defenderRig.getCollapseProgress(), isFallen: p.defenderFallen,
      frame: p.defenderRig.getSolvedFrame(), weaponId: p.defenderDroppedWeapon ? null : p.defenderWeapon,
      holsterWeaponId: null, perspectiveState: p.defenderWeapon === 'gauntlets' ? 'fitted_gauntlet' : 'profile',
      customWeaponOrigin: null, swingAngleOffsetRad: 0, aimElevationRad: 0,
      hitFlashHex: p.defenderHitFlashHex, droppedWeapon: p.defenderDroppedWeapon,
      dodgeGhosts: p.defenderDodgeGhosts,
    },
    slashArcs: arcs, activeGlint: p.activeGlint, equipGlint: p.equipGlint,
    defenderHp: p.defenderHp, defenderMaxHp: p.defenderMaxHp,
    defenderLaunched: p.defenderLaunched,
    dodgeStepCount: p.dodgeStepCount, lastDodgePoseKind: p.lastDodgePoseKind,
    deathBeat: p.deathBeat, triggeredGates: [...p.triggeredGates],
  };
}
