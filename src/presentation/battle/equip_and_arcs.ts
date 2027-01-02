import type { WeaponId } from '../../core/combat/combat_types.ts';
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
  computeTotalMassKg,
} from '../physics/kinematics_solver.ts';
import type { ClipSlashCue, WeaponTipTrailBuffer } from '../render/anim_clip.ts';
import type { HeresyVisualTier } from '../render/heresy_vfx.ts';
import { applyGlowSwapPosePlayback } from '../render/clips/clip_playback.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, type WeaponClipRegistry } from '../render/clips/clip_registry.ts';
import {
  evaluateDefenderReactionPose,
} from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import {
  type SlashArcStyle,
  type WeaponPerspectiveState,
  computeGrazeDashX,
  computePolearmShaftAxis,
  computeSpearHorizontalSweepAxis,
  computeTwoHandPommelAxis,
  getAxeBladeEdgeWorld,
  getRangedMuzzleWorld,
  getWeaponTipWorld,
  isRangedWeaponId,
} from '../render/weapon_renderer.ts';
import type {
  EquipGlintState,
  MeleeVerdict,
} from './battle_types.ts';
import {
  type FlinchTracker,
  type VerticalLaunchTracker,
  clearFlinchTracker,
  solveGauntletVerticalLaunchParams,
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
  readonly fromWeapon: WeaponId;
  readonly toWeapon: WeaponId;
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
  readonly swappedWeapon: WeaponId | null;
  readonly swappedHolster: WeaponId | null | undefined;
  readonly perspective: WeaponPerspectiveState;
  readonly weaponAngleRad: number;
  readonly customOrigin: { readonly x: number; readonly y: number } | null;
  readonly glint: EquipGlintState | null;
  readonly visual: EquipSwapVisualState;
}

export function createEquipSwapState(
  fromWeapon: WeaponId,
  toWeapon: WeaponId,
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
  clipRegistry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
): EquipSwapStepResult {
  swap.elapsedMs += simDt;
  const sample = sampleGlowSwapState(swap.elapsedMs, swap.mode, swap.fromWeapon, swap.toWeapon);
  const fromClip = clipRegistry.getClip(swap.fromWeapon, 'idle');
  const toClip = clipRegistry.getClip(swap.toWeapon, 'idle');
  const playback = applyGlowSwapPosePlayback(
    rig,
    swap.fromWeapon,
    swap.toWeapon,
    fromClip,
    toClip,
    sample.stanceBlendT,
    sample.catchDipPx,
    idleIdx,
  );

  let swappedWeapon: WeaponId | null = null;
  let swappedHolster: WeaponId | null | undefined = undefined;
  const isMaterializingNew = sample.progress >= 0.6;
  if (!swap.swappedAtMidpoint && isMaterializingNew) {
    swap.swappedAtMidpoint = true;
    swappedWeapon = swap.toWeapon;
    swappedHolster = swap.keepHolster && swap.fromWeapon !== 'gauntlets' ? swap.fromWeapon : null;
  }

  const sockets = rig.getSockets();
  const perspective: WeaponPerspectiveState = playback.perspectiveState;
  const glowHex = sample.isCrimsonLightning ? '#ff2a3c' : '#f2c14e';
  const weaponOpacity = isMaterializingNew ? sample.newWeaponAlpha : sample.oldWeaponAlpha;
  const holsterOpacity = swap.keepHolster ? (isMaterializingNew ? sample.holsterOldAlpha : sample.holsterNewAlpha) : 0;

  if (!swap.glintSparksFired && isMaterializingNew) {
    swap.glintSparksFired = true;
    spawnBladeDissolveSparks(pools, rng, sockets.hand_main.x, sockets.hand_main.y, sample.isCrimsonLightning || swap.toWeapon === 'gauntlets');
  }

  const done = sample.phase === 'done';
  const glint: EquipGlintState | null = !done && sample.glowIntensity > 0.08
    ? {
        x: sockets.hand_main.x,
        y: sockets.hand_main.y,
        progress: sample.progress,
        isGauntletBurst: swap.toWeapon === 'gauntlets' && isMaterializingNew,
        isCrimsonLightning: sample.isCrimsonLightning,
      }
    : null;

  return {
    done,
    swappedWeapon,
    swappedHolster,
    perspective,
    weaponAngleRad: playback.weaponAngleRad,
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
  weaponId: WeaponId,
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
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  isFinalHit: boolean,
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  aimRad: number,
  perspective: WeaponPerspectiveState,
  heresyTier: HeresyVisualTier = 'none',
  styleOverride?: SlashArcStyle,
): ActiveSlashEntry {
  const atkSockets = attackerRig.getSockets();
  const defSockets = defenderRig.getSockets();
  const atkFacing = attackerRig.getFacing();
  const reachPx = getWeaponById(weaponId).reachPx;
  const style = styleOverride ?? resolveSlashStyle(weaponId, verdict, hitIndex);
  const isLeftGauntlet = weaponId === 'gauntlets' && verdict === 'Crit' && (hitIndex === 0 || hitIndex === 2);
  const isUppercut = style === 'gauntlet_uppercut';
  const isSpear = style === 'spear_thrust' || style === 'spear_impale';
  const offsetY = computeHitHeightOffsetY(weaponId, verdict, hitIndex, style);

  const anchorMode: ActiveSlashEntry['anchorMode'] = isUppercut
    ? 'target_chin'
    : isSpear
      ? 'spear_tip'
      : isLeftGauntlet
        ? 'hand_off'
        : 'hand_main';
  const gripShift = attackerRig.getSolvedFrame().weaponGripShiftPx ?? 0;
  const spearAxis = isSpear
    ? computePolearmShaftAxis(atkSockets.hand_main, atkSockets.hand_off, atkFacing)
    : null;
  const tip = spearAxis
    ? getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, spearAxis.angleRad, atkFacing, perspective, gripShift)
    : null;
  const uppercutOriginX = isUppercut ? defSockets.hurtbox.centerX : 0;
  const uppercutOriginY = isUppercut ? Math.max(defSockets.head.y + 6, atkSockets.hand_main.y - 3) : 0;

  return {
    style,
    anchorMode,
    offsetY,
    originX: isUppercut ? uppercutOriginX : tip ? tip.x : isLeftGauntlet ? atkSockets.hand_off.x : atkSockets.hand_main.x,
    originY: isUppercut ? uppercutOriginY : (tip ? tip.y : isLeftGauntlet ? atkSockets.hand_off.y : atkSockets.hand_main.y) + offsetY,
    facing: atkFacing,
    aimElevationRad: spearAxis ? spearAxis.angleRad : aimRad,
    isCrit: verdict === 'Crit',
    heresyTier,
    radiusPx: verdict === 'Graze' ? reachPx * 0.72 : reachPx * (verdict === 'Crit' && isFinalHit ? 1.15 : 0.96),
    ageMs: 0,
    maxLifeMs: verdict === 'Crit' && isFinalHit ? (style === 'sword_vertical_cleave' ? 145 : 110) : 92,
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
      spawnBladeDissolveSparks(pools, rng, removed.originX, removed.originY, removed.isCrit, removed.heresyTier);
    }
  }
}

export function hasPreLaunchedSlashCue(
  slashCues: readonly ClipSlashCue[] | undefined,
  hitIndex: number,
  style: SlashArcStyle | undefined,
): boolean {
  if (!slashCues || !style) return false;
  for (let i = 0; i < slashCues.length; i += 1) {
    const c = slashCues[i];
    if (c && c.hitIndex === hitIndex && c.style === style) return true;
  }
  return false;
}

export function stepClipSlashCues(
  slashCues: readonly ClipSlashCue[] | undefined,
  firedSlashCueIndices: Set<number>,
  elapsedMs: number,
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  attackerRig: SkeletonRig,
  aimRad: number,
  heresyTier: HeresyVisualTier,
  slashArcs: ActiveSlashEntry[],
  pools: RenderPools,
  rng: SeededRng,
): void {
  if (!slashCues || slashCues.length === 0) return;
  const reachPx = getWeaponById(weaponId).reachPx;
  for (let i = 0; i < slashCues.length; i += 1) {
    const cue = slashCues[i];
    if (!cue || firedSlashCueIndices.has(i) || elapsedMs < cue.tMs) continue;
    firedSlashCueIndices.add(i);
    snapOffBladeLockedSlashEntries(slashArcs, pools, rng);
    const hand = attackerRig.getSockets().hand_main;
    const offsetY = cue.offsetY ?? 0;
    slashArcs.push({
      style: cue.style,
      anchorMode: cue.anchorMode ?? 'hand_main',
      offsetY,
      originX: hand.x,
      originY: hand.y + offsetY,
      facing: attackerRig.getFacing(),
      aimElevationRad: aimRad,
      isCrit: verdict === 'Crit',
      heresyTier,
      radiusPx: reachPx * (cue.radiusScale ?? 1.05),
      ageMs: 0,
      maxLifeMs: cue.maxLifeMs ?? 135,
    });
  }
}

export function stepBladeLockedSlashEntries(
  slashArcs: ActiveSlashEntry[],
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  _aimRad: number,
  perspective: WeaponPerspectiveState,
  pools: RenderPools,
  rng: SeededRng,
  simDt: number,
  clipTrailActive = true,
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
      const atkFacing = attackerRig.getFacing();
      const axis = computePolearmShaftAxis(atkSockets.hand_main, atkSockets.hand_off, atkFacing);
      const gripShift = attackerRig.getSolvedFrame().weaponGripShiftPx ?? 0;
      const tip = getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, axis.angleRad, atkFacing, perspective, gripShift);
      arc.originX = tip.x;
      arc.originY = tip.y;
      arc.aimElevationRad = axis.angleRad;
    } else if (arc.anchorMode === 'target_chin') {
      arc.originX = defSockets.hurtbox.centerX;
      arc.originY = Math.max(defSockets.head.y + 6, atkSockets.hand_main.y - 3);
    }
    const snapSpearEarly = arc.anchorMode === 'spear_tip' && !clipTrailActive && arc.ageMs > 0;
    const snapGauntletEarly = arc.style === 'gauntlet_jab' && !clipTrailActive && arc.ageMs >= 42;
    if (arc.ageMs >= arc.maxLifeMs || snapSpearEarly || snapGauntletEarly) {
      slashArcs.splice(i, 1);
      if (arc.style !== 'whiff_air') spawnBladeDissolveSparks(pools, rng, arc.originX, arc.originY, arc.isCrit, arc.heresyTier);
    }
  }
}

export function findSpearRecoilHitIndex(
  weaponId: WeaponId,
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
  weaponId: WeaponId,
  swingAngleRad = 0,
  aimRad = 0,
): { readonly x: number; readonly y: number } {
  const sockets = attackerRig.getSockets();
  if (isRangedWeaponId(weaponId)) {
    const f = attackerRig.getFacing();
    const hand = sockets.hand_main;
    const localHand = f === 1 ? hand.angleRad : Math.PI - hand.angleRad;
    return getRangedMuzzleWorld(weaponId, hand.x, hand.y, localHand, f);
  }
  if (weaponId === 'sword') {
    const f = attackerRig.getFacing();
    const hand = sockets.hand_main;
    const localHand = f === 1 ? hand.angleRad : Math.PI - hand.angleRad;
    const bladeAngle = localHand - 0.55 + aimRad + swingAngleRad;
    const bladeMidDist = 15.5;
    return {
      x: hand.x + Math.cos(bladeAngle) * bladeMidDist * f,
      y: hand.y + Math.sin(bladeAngle) * bladeMidDist,
    };
  }
  if (weaponId === 'axe') {
    const f = attackerRig.getFacing();
    const hand = sockets.hand_main;
    const localHand = f === 1 ? hand.angleRad : Math.PI - hand.angleRad;
    const ang = localHand - 0.92 + aimRad + swingAngleRad;
    const blade = getAxeBladeEdgeWorld(hand.x, hand.y, ang, f, 'overhead_hoist');
    return { x: blade.edgeX, y: blade.edgeY };
  }
  if (weaponId === 'greatsword') {
    const f = attackerRig.getFacing();
    const axis = computeTwoHandPommelAxis(sockets.hand_main, sockets.hand_off, f);
    const tip = getWeaponTipWorld(weaponId, sockets.hand_main.x, sockets.hand_main.y, axis.angleRad, f, 'overhead_hoist');
    return { x: tip.x, y: tip.y };
  }
  if (weaponId === 'spear') {
    const f = attackerRig.getFacing();
    const frame = attackerRig.getSolvedFrame();
    const angleRad = frame.singleHandWeapon
      ? swingAngleRad
      : computePolearmShaftAxis(sockets.hand_main, sockets.hand_off, f).angleRad;
    const gripShift = frame.weaponGripShiftPx ?? 0;
    const tip = getWeaponTipWorld('spear', sockets.hand_main.x, sockets.hand_main.y, angleRad, f, 'profile', gripShift);
    return { x: tip.x, y: tip.y };
  }
  if (weaponId === 'gauntlets') {
    const f = attackerRig.getFacing();
    return { x: sockets.hand_main.x + 2 * f, y: sockets.hand_main.y - 1 };
  }
  return { x: sockets.hand_main.x + 8, y: sockets.hand_main.y - 2 };
}

export function resolveFlinchHitWeight(
  weaponId: WeaponId,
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
  defenderWeapon: WeaponId | null,
  weaponId: WeaponId,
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
  strikeDir: 1 | -1 = 1,
): boolean {
  if (hitDodged) return false;
  const defArch = defenderRig.getArchetypeId();
  const defMassKg = computeTotalMassKg(defArch, 'medium', defenderWeapon ?? undefined);

  if (weaponId === 'gauntlets' && verdict === 'Crit' && totalHits === 4 && hitIndex === 3) {
    const airParams = solveGauntletVerticalLaunchParams(defArch, defMassKg);
    clearFlinchTracker(flinch);
    flinch.triggerCount += 1;
    launch.active = true;
    launch.phase = 'air';
    launch.elapsedMs = 0;
    launch.airborneParams = airParams;
    launch.airDurationMs = Math.max(120, airParams.totalDurationMs);
    launch.peakHeightPx = airParams.peakHeightPx;
    launch.landingEk = airParams.landingEk;
    launch.postReturnWaitMs = 0;
    launch.standUpDurationMs = 185;
    launch.lethal = triggerLethalNow;
    defenderRig.setRootX(defenderHomeX);
    defenderRig.setLegOverride({ phase: 'toe_off', phaseProgress: 0 });
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'launch_air', idleIdx), 40);
    return false;
  }
  if ((weaponId === 'greatsword' || weaponId === 'axe' || (weaponId === 'spear' && totalHits === 4) || (weaponId === 'gauntlets' && totalHits === 5) || ((weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'astral_orb') && totalHits === 4) || (weaponId === 'throwing_daggers' && totalHits === 5)) && verdict === 'Crit' && isFinalHit && triggerLethalNow) {
    clearFlinchTracker(flinch);
    flinch.triggerCount += 1;
    defenderRig.setLegOverride(null);
    return false;
  }
  if (triggerLethalNow) {
    clearFlinchTracker(flinch);
    flinch.tier = 3;
    flinch.triggerCount += 1;
    defenderRig.setLegOverride(null);
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defArch, 'death_reel', idleIdx), 30);
    return true;
  }

  // Dedicated finisher knockdowns/buckles, Axe Hit-3 yank, Greatsword Heresy Hit-2, Spear Heresy Hits 3-4 & Gauntlets Heresy Hits 4-5 own defender reaction directly
  if (
    (verdict === 'Crit' && isFinalHit && (weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'astral_orb')) ||
    (weaponId === 'axe' && verdict === 'Crit' && totalHits === 4 && hitIndex === 2) ||
    (weaponId === 'greatsword' && verdict === 'Crit' && totalHits === 3 && hitIndex === 1) ||
    (weaponId === 'spear' && verdict === 'Crit' && totalHits === 4 && hitIndex >= 2) ||
    (weaponId === 'gauntlets' && verdict === 'Crit' && totalHits === 5 && hitIndex >= 3) || ((weaponId === 'wand' || weaponId === 'tome') && verdict === 'Crit' && totalHits === 4 && isFinalHit) || (weaponId === 'bow' && verdict === 'Crit' && totalHits === 4 && hitIndex >= 1) || (weaponId === 'throwing_daggers' && verdict === 'Crit' && totalHits === 5 && hitIndex >= 2) || (weaponId === 'astral_orb' && verdict === 'Crit' && totalHits === 4 && hitIndex >= 2)
  ) {
    clearFlinchTracker(flinch);
    flinch.triggerCount += 1;
    defenderRig.setLegOverride(null);
    return false;
  }

  const isAxeKneelSetup = weaponId === 'axe' && verdict === 'Crit' && totalHits === 3 && hitIndex === 1;
  const hitWeight = resolveFlinchHitWeight(weaponId, verdict, totalHits, isFinalHit, willBeDead);
  const tier: 1 | 2 | 3 = isAxeKneelSetup ? 2 : hitWeight === 'setup' ? 1 : hitWeight === 'finisher' ? 3 : 2;
  const durationMs = isAxeKneelSetup ? 220 : hitWeight === 'finisher' ? 290 : hitWeight === 'heavy' ? 245 : hitWeight === 'normal' ? 210 : 145;
  const basePose = evaluateDefenderReactionPose(
    defArch,
    isAxeKneelSetup ? 'death_kneel' : tier === 3 ? 'flinch3' : tier === 2 ? 'flinch2' : 'flinch1',
    idleIdx,
  );

  flinch.tier = tier;
  flinch.hitWeight = hitWeight;
  flinch.elapsedMs = 0;
  flinch.durationMs = durationMs;
  flinch.remainingMs = durationMs;
  flinch.triggerCount += 1;
  flinch.knockbackDir =
    weaponId === 'tome' && verdict === 'Crit' && !isFinalHit
      ? hitIndex === 0 ? -1 : 1
      : strikeDir < 0
        ? -1
        : defenderRig.getFacing() === -1 ? 1 : -1;
  flinch.totalMassKg = defMassKg;
  flinch.basePose = basePose;
  flinch.soleDustFired = false;
  flinch.heelDustFired = false;

  defenderRig.setCustomPose(basePose, 38);
  return false;
}

export function resolveActionDashX(
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  dashMs: number,
  attackerHomeX: number,
  defenderHomeX: number,
  fullDashX: number,
  defHurtboxFrontX: number,
  targetBodyHalfW?: number,
): number {
  if (verdict === 'Backlash' || dashMs <= 0) return attackerHomeX;
  if (verdict === 'Graze') {
    return computeGrazeDashX({
      attackerHomeX,
      attackerFacing: 1,
      grazeTipOffsetPx: getWeaponById(weaponId).grazeTipOffsetPx,
      targetHurtboxFrontX: defHurtboxFrontX,
      targetFootX: defenderHomeX,
      targetBodyHalfW,
    });
  }
  if (verdict === 'Whiff') {
    const extraMargin = Math.min(4, Math.max(0, ((targetBodyHalfW ?? 9) - 9) * 0.25));
    const shortfallPx = 14 + extraMargin;
    return Math.max(attackerHomeX + 10, Math.min(fullDashX - 12, fullDashX - shortfallPx));
  }
  if (weaponId === 'axe' && targetBodyHalfW !== undefined && targetBodyHalfW >= 14) {
    const bossClearancePx = targetBodyHalfW >= 16 ? 1 : 2;
    return Math.max(attackerHomeX + 12, fullDashX - bossClearancePx);
  }
  if (weaponId === 'greatsword' && (verdict === 'Normal' || verdict === 'Crit')) {
    const halfW = targetBodyHalfW ?? 9;
    const stepInPx = halfW >= 16 ? 12 : halfW >= 13 ? 11 : 10;
    const maxSafeX = defenderHomeX - halfW - 22;
    return Math.max(attackerHomeX + 12, Math.min(maxSafeX, fullDashX + stepInPx));
  }
  return fullDashX;
}

export function recordAttackerWeaponTip(
  trail: WeaponTipTrailBuffer,
  attackerRig: SkeletonRig,
  weaponId: WeaponId,
  aimRad: number,
  swingAngleRad: number,
  perspective: WeaponPerspectiveState,
  active: boolean,
): void {
  const sockets = attackerRig.getSockets();
  const hand = sockets.hand_main;
  const facing = attackerRig.getFacing();
  if (isRangedWeaponId(weaponId)) {
    const tip = getRangedMuzzleWorld(weaponId, hand.x, hand.y, swingAngleRad, facing);
    trail.push(tip.x, tip.y, hand.x, hand.y, active);
    return;
  }
  const frame = attackerRig.getSolvedFrame();
  const gripShift = frame.weaponGripShiftPx ?? 0;
  if (weaponId === 'spear' && !frame.singleHandWeapon && perspective === 'horizontal_forehand') {
    const hAxis = computeSpearHorizontalSweepAxis(sockets.hand_main, sockets.hand_off, facing);
    const reach = 45 - gripShift;
    trail.push(hand.x + hAxis.vx * reach * facing, hand.y + hAxis.vy * reach, hand.x, hand.y, active);
    return;
  }
  const localHand = facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  let angleRad = localHand + aimRad + swingAngleRad;
  if (weaponId === 'greatsword') {
    angleRad = computeTwoHandPommelAxis(sockets.hand_main, sockets.hand_off, facing).angleRad;
  } else if (weaponId === 'spear') {
    angleRad = frame.singleHandWeapon
      ? swingAngleRad
      : computePolearmShaftAxis(sockets.hand_main, sockets.hand_off, facing).angleRad;
  } else if (weaponId === 'sword') {
    angleRad = localHand - 0.55 + aimRad + swingAngleRad;
  } else if (weaponId === 'axe') {
    angleRad = localHand - 0.92 + aimRad + swingAngleRad;
  }
  const tip = getWeaponTipWorld(weaponId, hand.x, hand.y, angleRad, facing, perspective, gripShift);
  trail.push(tip.x, tip.y, hand.x, hand.y, active);
}
