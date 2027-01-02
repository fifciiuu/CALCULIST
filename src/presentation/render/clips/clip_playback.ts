import type { WeaponId } from '../../../core/combat/combat_types.ts';
import { getWeaponById } from '../../../data/weapons.ts';
import type { AnatomyViolation } from '../../physics/anatomy_constraints.ts';
import { SKELETON_ANATOMY_PROFILES } from '../../physics/physics_types.ts';
import { type SampledWeaponAnimClip, type WeaponAnimClip, sampleAnimClip } from '../anim_clip.ts';
import { solveTwoBoneIK, solveWeaponGripHands } from '../ik_solver.ts';
import {
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateMeleeStancePose,
} from '../melee_poses.ts';
import { ARCHETYPE_SPECS, type JointPose, type SkeletonRig } from '../skeletons.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import type { VerdictClipKey } from './clip_contracts.ts';

export type ClipVerdictKind = 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';

export interface ClipPlaybackResult {
  readonly usedClip: boolean;
  readonly sample: SampledWeaponAnimClip | null;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly weaponAngleRad: number;
  readonly trailActive: boolean;
  readonly flipWeaponEdge?: boolean | undefined;
  readonly clampedToFloor: boolean;
  readonly violations?: readonly AnatomyViolation[] | undefined;
  readonly activeWhipLagMs?: number | undefined;
  readonly activeOvershootRad?: number | undefined;
}

export interface VictoryClipPlaybackResult extends ClipPlaybackResult {
  readonly durationMs: number;
}

export interface LegacyPhaseStyle {
  readonly perspectiveState: WeaponPerspectiveState;
  readonly weaponAngleRad: number;
}

export function verdictToClipSlot(verdict: ClipVerdictKind): VerdictClipKey | null {
  if (verdict === 'Normal') return 'normal';
  if (verdict === 'Crit') return 'crit';
  if (verdict === 'Graze') return 'graze';
  if (verdict === 'Whiff') return 'whiff';
  if (verdict === 'Backlash') return 'backlash';
  return null;
}

export function defaultPerspectiveFor(weaponId: WeaponId): WeaponPerspectiveState {
  return weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile';
}

export function isMeleeWeapon(weaponId: WeaponId): weaponId is MeleeWeaponId {
  return (
    weaponId === 'sword' ||
    weaponId === 'axe' ||
    weaponId === 'greatsword' ||
    weaponId === 'spear' ||
    weaponId === 'gauntlets'
  );
}

function rotatePointAroundShoulder(
  rawX: number,
  rawY: number,
  shoulderX: number,
  shoulderY: number,
  angleRad: number,
  facing: 1 | -1,
): { readonly x: number; readonly y: number } {
  const lx = (rawX - shoulderX) * facing;
  const ly = rawY - shoulderY;
  const ca = Math.cos(angleRad);
  const sa = Math.sin(angleRad);
  return {
    x: shoulderX + (lx * ca - ly * sa) * facing,
    y: shoulderY + lx * sa + ly * ca,
  };
}

export function applySampledClipToRig(
  rig: SkeletonRig,
  weaponId: WeaponId,
  sample: SampledWeaponAnimClip,
  idleIdx: number,
  blendMs: number,
  aimElevationRad = 0,
  extraPelvisSagPx = 0,
  overshootRad = 0,
  outViolations?: AnatomyViolation[],
): ClipPlaybackResult {
  const archId = rig.getArchetypeId();
  const spec = ARCHETYPE_SPECS[archId];
  const anatomyProfile = SKELETON_ANATOMY_PROFILES[archId];
  const basePose = evaluateMeleeStancePose(archId, isMeleeWeapon(weaponId) ? weaponId : 'sword', idleIdx);
  const offHandPose =
    weaponId === 'sword' && sample.gripOffDist === null
      ? {
          backShoulderRad: Math.max(0.22, Math.min(1.15, 0.32 - sample.torsoLeanRad * 0.7)),
          backElbowFlexRad: Math.max(0.95, Math.min(1.85, 1.38 + sample.torsoLeanRad * 0.55)),
        }
      : weaponId === 'axe' && sample.gripOffDist === null
        ? {
            backShoulderRad: Math.max(0.2, Math.min(0.85, 0.28 + sample.torsoLeanRad * 0.45)),
            backElbowFlexRad: Math.max(0.32, Math.min(0.95, 0.48 + sample.torsoLeanRad * 0.4)),
          }
        : weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'astral_orb'
          ? {
              frontFootOffsetX: -spec.stanceSpreadPx - 2.1,
              backFootOffsetX: spec.stanceSpreadPx + 1.9,
            }
          : weaponId === 'throwing_daggers'
            ? {
                frontFootOffsetX: -spec.stanceSpreadPx - 2.6,
                backFootOffsetX: spec.stanceSpreadPx + 2.4,
              }
            : {};
  rig.setIKOverride(null);
  rig.setCustomPose(
    {
      ...basePose,
      ...offHandPose,
      rootOffsetX: sample.rootOffsetX,
      pelvisDropPx: sample.pelvisDropPx + extraPelvisSagPx,
      torsoLeanRad: sample.torsoLeanRad,
      headNodRad: sample.headNodRad,
      clothSwayBias: sample.clothSwayBias,
    },
    blendMs,
  );

  const solved = rig.getSolvedFrame();
  const rootX = rig.getRootX();
  const floorY = rig.getFloorY();
  const facing = rig.getFacing();
  const scaleY = spec.pelvisHeightPx / 18;
  const armScale = (spec.upperArmLengthPx + spec.foreArmLengthPx) / 16.6;
  const useShoulderRetarget = armScale < scaleY;
  const isNeutralPhase = sample.phase === 'land' || sample.phase === 'backHop';
  const swordAimRad =
    weaponId === 'sword' && !isNeutralPhase && sample.phase !== 'dashCarry'
      ? Math.max(-0.24, Math.min(0.12, aimElevationRad))
      : 0;
  const axeAimRad =
    weaponId === 'axe' && !isNeutralPhase && sample.phase !== 'dashCarry'
      ? Math.max(-0.22, Math.min(0.1, aimElevationRad * 0.65))
      : 0;
  const spearAimRad =
    weaponId === 'spear' && !isNeutralPhase && !sample.singleHandWeapon
      ? Math.max(-0.36, Math.min(0.06, aimElevationRad))
      : 0;
  const isTallBossUppercut =
    weaponId === 'gauntlets' &&
    !isNeutralPhase &&
    sample.weaponAngleRad < -0.5 &&
    aimElevationRad < 0.08 &&
    Math.abs(aimElevationRad) > 1e-4;
  const gauntletAimRad =
    weaponId === 'gauntlets' && !isNeutralPhase
      ? isTallBossUppercut
        ? Math.max(-0.26, Math.min(-0.2, aimElevationRad - 0.16))
        : Math.max(-0.34, Math.min(0.08, aimElevationRad))
      : 0;
  const wandAimRad =
    weaponId === 'wand' && !isNeutralPhase
      ? Math.max(-0.46, Math.min(0.28, aimElevationRad))
      : 0;
  const tomeAimRad =
    weaponId === 'tome' && !isNeutralPhase
      ? Math.max(-0.38, Math.min(0.22, aimElevationRad * 0.65))
      : 0;
  const bowAimRad =
    weaponId === 'bow' && !isNeutralPhase
      ? Math.max(-0.46, Math.min(0.24, aimElevationRad))
      : 0;
  const daggersAimRad =
    weaponId === 'throwing_daggers' && !isNeutralPhase
      ? Math.max(-0.48, Math.min(0.22, aimElevationRad))
      : 0;
  const orbAimRad =
    weaponId === 'astral_orb' && !isNeutralPhase
      ? Math.max(-0.42, Math.min(0.22, aimElevationRad * 0.55))
      : 0;
  const legPelvisSagY = spec.isFloating
    ? 0
    : Math.max(0, solved.pelvisLocalY - (-spec.pelvisHeightPx + sample.pelvisDropPx + extraPelvisSagPx));
  const hoverLiftY = spec.isFloating ? spec.hoverBasePx + solved.pose.hoverOffsetPx : 0;
  const targetOriginY = floorY - rig.getAirborneLiftPx() - hoverLiftY;
  const hChestX = sample.rootOffsetX + Math.sin(sample.torsoLeanRad) * 12;
  const hChestY = -18 + sample.pelvisDropPx - Math.cos(sample.torsoLeanRad) * 12;
  const hFrontShX = hChestX - 4.8;
  const hFrontShY = hChestY + 1.2;
  let rawPivotX = rootX + (sample.rootOffsetX + sample.weaponPivotLocalX * scaleY) * facing;
  let rawPivotY = targetOriginY + sample.weaponPivotLocalY * scaleY + extraPelvisSagPx + legPelvisSagY;
  if (useShoulderRetarget) {
    const dxH = sample.rootOffsetX + sample.weaponPivotLocalX - hFrontShX;
    const dyH = sample.weaponPivotLocalY - hFrontShY;
    rawPivotX = rootX + (solved.frontArmLocal.shoulderX + dxH * armScale) * facing;
    rawPivotY = floorY + solved.frontArmLocal.shoulderY + dyH * armScale;
  }

  let weaponPivot = { x: rawPivotX, y: rawPivotY };
  const shoulderAimRad =
    weaponId === 'sword'
      ? swordAimRad
      : weaponId === 'axe'
        ? axeAimRad
        : weaponId === 'spear'
          ? spearAimRad
          : weaponId === 'gauntlets'
            ? gauntletAimRad
            : weaponId === 'wand'
              ? wandAimRad
              : weaponId === 'tome'
                ? tomeAimRad
                : weaponId === 'bow'
                  ? bowAimRad
                  : weaponId === 'throwing_daggers'
                    ? daggersAimRad
                    : orbAimRad;
  if (Math.abs(shoulderAimRad) > 1e-4) {
    const shX = rootX + solved.frontArmLocal.shoulderX * facing;
    const shY = floorY + solved.frontArmLocal.shoulderY;
    weaponPivot = rotatePointAroundShoulder(rawPivotX, rawPivotY, shX, shY, shoulderAimRad, facing);
  }

  const targetBladeAngle =
    (weaponId === 'sword'
      ? sample.weaponAngleRad + swordAimRad
      : weaponId === 'axe'
        ? sample.weaponAngleRad + axeAimRad
        : weaponId === 'spear'
          ? sample.weaponAngleRad + spearAimRad
          : weaponId === 'gauntlets'
            ? sample.weaponAngleRad + gauntletAimRad
            : weaponId === 'wand'
              ? sample.weaponAngleRad + wandAimRad
              : weaponId === 'tome'
                ? sample.weaponAngleRad + tomeAimRad
                : weaponId === 'bow'
                  ? sample.weaponAngleRad + bowAimRad
                  : weaponId === 'throwing_daggers'
                    ? sample.weaponAngleRad + daggersAimRad
                    : weaponId === 'astral_orb'
                      ? sample.weaponAngleRad + orbAimRad
                      : sample.weaponAngleRad) + overshootRad;
  const spearGripShift = weaponId === 'spear' ? sample.gripMainDist : 0;
  const bladeLengthPx =
    weaponId === 'sword'
      ? 25.5
      : weaponId === 'axe'
        ? 21.5
        : weaponId === 'greatsword'
          ? 38
          : weaponId === 'gauntlets'
            ? 5
            : weaponId === 'wand'
              ? 17
              : weaponId === 'tome'
                ? 12
                : weaponId === 'bow'
                  ? 15
                  : weaponId === 'throwing_daggers'
                    ? 11
                    : weaponId === 'astral_orb'
                      ? 10
                      : Math.max(24, getWeaponById(weaponId).reachPx - spearGripShift);

  const hasIndependentOffHand = sample.offHandLocalX !== null && sample.offHandLocalY !== null;
  const grip = solveWeaponGripHands({
    weaponPivot,
    weaponAngleRad: targetBladeAngle,
    gripMainDist: weaponId === 'spear' ? 0 : sample.gripMainDist,
    gripOffDist: hasIndependentOffHand ? null : sample.gripOffDist,
    handSlide: sample.handSlide,
    facing,
    rootX,
    floorY,
    frontShoulderLocal: { x: solved.frontArmLocal.shoulderX, y: solved.frontArmLocal.shoulderY },
    backShoulderLocal: { x: solved.backArmLocal.shoulderX, y: solved.backArmLocal.shoulderY },
    spec,
    bladeLengthPx,
    maxFloorY: floorY - 2,
    allowFloorContact: sample.allowFloorContact,
    anatomyProfile,
    weaponId,
    enforceWristLock: true,
    wristNeutralOffsetRad: sample.wristNeutralOffsetRad,
    expressiveSwing: sample.expressiveSwing,
    outViolations,
    ikOptions: {
      allowOverheadReach: sample.allowOverheadReach,
      allowFullExtension: sample.allowFullExtension,
      expressiveSwing: sample.expressiveSwing,
    },
  });

  let offTargetWorld = grip.offTargetWorld;
  const combinedViolations: AnatomyViolation[] = [...grip.violations];
  if (hasIndependentOffHand) {
    let rawOffX = rootX + (sample.rootOffsetX + (sample.offHandLocalX ?? 0) * scaleY) * facing;
    let rawOffY = targetOriginY + (sample.offHandLocalY ?? -22) * scaleY + extraPelvisSagPx + legPelvisSagY;
    const wandBraceDist =
      weaponId === 'wand'
        ? Math.hypot((sample.offHandLocalX ?? 0) - sample.weaponPivotLocalX, (sample.offHandLocalY ?? -22) - sample.weaponPivotLocalY)
        : 99;
    const wandBraceWeight = wandBraceDist <= 4.5 ? 1 : wandBraceDist >= 9.5 ? 0 : 1 - (wandBraceDist - 4.5) / 5.0;
    if (useShoulderRetarget) {
      if (weaponId === 'wand' && wandBraceWeight > 0.5) {
        const dxM = (sample.offHandLocalX ?? 0) - sample.weaponPivotLocalX;
        const dyM = (sample.offHandLocalY ?? -22) - sample.weaponPivotLocalY;
        rawOffX = rawPivotX + dxM * armScale * facing;
        rawOffY = rawPivotY + dyM * armScale;
      } else {
        const hBackShX = hChestX + 4.3;
        const hBackShY = hChestY + 1.2;
        const dxB = sample.rootOffsetX + (sample.offHandLocalX ?? 0) - hBackShX;
        const dyB = (sample.offHandLocalY ?? -22) - hBackShY;
        rawOffX = rootX + (solved.backArmLocal.shoulderX + dxB * armScale) * facing;
        rawOffY = floorY + solved.backArmLocal.shoulderY + dyB * armScale;
      }
    }
    let offPt = { x: rawOffX, y: rawOffY };
    const offAimRad =
      weaponId === 'gauntlets'
        ? gauntletAimRad
        : weaponId === 'bow'
          ? bowAimRad
          : weaponId === 'throwing_daggers'
            ? daggersAimRad
            : weaponId === 'wand'
              ? wandAimRad * wandBraceWeight
              : 0;
    if (Math.abs(offAimRad) > 1e-4) {
      const shRef = weaponId === 'wand' ? solved.frontArmLocal : solved.backArmLocal;
      const bShX = rootX + shRef.shoulderX * facing;
      const bShY = floorY + shRef.shoulderY;
      offPt = rotatePointAroundShoulder(rawOffX, rawOffY, bShX, bShY, offAimRad, facing);
    }
    const backIk = solveTwoBoneIK({
      shoulderX: solved.backArmLocal.shoulderX,
      shoulderY: solved.backArmLocal.shoulderY,
      targetX: (offPt.x - rootX) * facing,
      targetY: offPt.y - floorY,
      upperLen: spec.upperArmLengthPx,
      foreLen: spec.foreArmLengthPx,
      options: {
        allowOverheadReach: sample.allowOverheadReach,
        allowFullExtension: sample.allowFullExtension,
        isBackArm: true,
        anatomyProfile,
        weaponId,
        expressiveSwing: sample.expressiveSwing,
        outViolations,
      },
    });
    for (let i = 0; i < backIk.violations.length; i += 1) {
      const v = backIk.violations[i];
      if (v) combinedViolations.push(v);
    }
    offTargetWorld = offPt;
  }

  rig.setIKOverride({
    weaponId,
    gripShiftPx: spearGripShift,
    singleHandGrip: weaponId === 'spear' && sample.singleHandWeapon,
    handMain: {
      worldX: grip.mainTargetWorld.x,
      worldY: grip.mainTargetWorld.y,
      allowOverheadReach: sample.allowOverheadReach,
      allowFullExtension: sample.allowFullExtension,
      expressiveSwing: sample.expressiveSwing,
    },
    handOff: offTargetWorld
      ? {
          worldX: offTargetWorld.x,
          worldY: offTargetWorld.y,
          allowOverheadReach: sample.allowOverheadReach,
          allowFullExtension: sample.allowFullExtension,
          expressiveSwing: sample.expressiveSwing,
        }
      : null,
  });

  let resolvedAngleRad = grip.weaponAngleRad;
  if (weaponId === 'sword' || weaponId === 'axe') {
    const baseOffset = weaponId === 'sword' ? 0.55 : 0.92;
    const solvedHand = rig.getSockets().hand_main;
    const localHandAngle = facing === 1 ? solvedHand.angleRad : Math.PI - solvedHand.angleRad;
    resolvedAngleRad = grip.weaponAngleRad - (localHandAngle - baseOffset) - aimElevationRad;
  }

  return {
    usedClip: true,
    sample,
    perspectiveState: sample.perspectiveState,
    weaponAngleRad: resolvedAngleRad,
    trailActive: sample.trailActive,
    flipWeaponEdge: sample.flipWeaponEdge,
    clampedToFloor: grip.clampedToFloor,
    violations: combinedViolations,
    activeOvershootRad: overshootRad,
  };
}

function captureWeaponIdleEndpoint(
  rig: SkeletonRig,
  weaponId: WeaponId,
  clip: WeaponAnimClip | null,
  idleIdx: number,
  extraPelvisSagPx: number,
): {
  readonly playback: ClipPlaybackResult;
  readonly pose: JointPose;
  readonly handMainX: number;
  readonly handMainY: number;
  readonly handOffX: number;
  readonly handOffY: number;
} {
  let playback: ClipPlaybackResult;
  if (clip) {
    playback = applySampledClipToRig(rig, weaponId, sampleAnimClip(clip, 0), 0, 0, 0, extraPelvisSagPx);
  } else {
    const base = evaluateMeleeStancePose(rig.getArchetypeId(), isMeleeWeapon(weaponId) ? weaponId : 'sword', idleIdx);
    rig.setIKOverride(null);
    rig.setCustomPose({ ...base, pelvisDropPx: base.pelvisDropPx + extraPelvisSagPx }, 0);
    playback = {
      usedClip: false,
      sample: null,
      perspectiveState: defaultPerspectiveFor(weaponId),
      weaponAngleRad: 0,
      trailActive: false,
      clampedToFloor: false,
    };
  }
  const frame = rig.getSolvedFrame();
  return {
    playback,
    pose: frame.pose,
    handMainX: frame.sockets.hand_main.x,
    handMainY: frame.sockets.hand_main.y,
    handOffX: frame.sockets.hand_off.x,
    handOffY: frame.sockets.hand_off.y,
  };
}

export function applyGlowSwapPosePlayback(
  rig: SkeletonRig,
  fromWeapon: WeaponId,
  toWeapon: WeaponId,
  fromClip: WeaponAnimClip | null,
  toClip: WeaponAnimClip | null,
  stanceBlendT: number,
  catchDipPx: number,
  idleIdx: number,
): ClipPlaybackResult {
  const t = stanceBlendT <= 0 ? 0 : stanceBlendT >= 1 ? 1 : stanceBlendT;
  if (t <= 1e-4) {
    return captureWeaponIdleEndpoint(rig, fromWeapon, fromClip, idleIdx, 0).playback;
  }
  if (t >= 1 - 1e-4) {
    return captureWeaponIdleEndpoint(rig, toWeapon, toClip, idleIdx, catchDipPx).playback;
  }

  const endA = captureWeaponIdleEndpoint(rig, fromWeapon, fromClip, idleIdx, 0);
  const endB = captureWeaponIdleEndpoint(rig, toWeapon, toClip, idleIdx, 0);
  const lerp = (a: number, b: number): number => a + (b - a) * t;
  const poseA = endA.pose;
  const poseB = endB.pose;

  rig.setIKOverride(null);
  rig.setCustomPose(
    {
      rootOffsetX: lerp(poseA.rootOffsetX, poseB.rootOffsetX),
      pelvisDropPx: lerp(poseA.pelvisDropPx, poseB.pelvisDropPx) + catchDipPx,
      hoverOffsetPx: lerp(poseA.hoverOffsetPx, poseB.hoverOffsetPx),
      torsoLeanRad: lerp(poseA.torsoLeanRad, poseB.torsoLeanRad),
      headNodRad: lerp(poseA.headNodRad, poseB.headNodRad),
      frontShoulderRad: lerp(poseA.frontShoulderRad, poseB.frontShoulderRad),
      frontElbowFlexRad: lerp(poseA.frontElbowFlexRad, poseB.frontElbowFlexRad),
      backShoulderRad: lerp(poseA.backShoulderRad, poseB.backShoulderRad),
      backElbowFlexRad: lerp(poseA.backElbowFlexRad, poseB.backElbowFlexRad),
      frontFootOffsetX: lerp(poseA.frontFootOffsetX, poseB.frontFootOffsetX),
      backFootOffsetX: lerp(poseA.backFootOffsetX, poseB.backFootOffsetX),
      clothSwayBias: lerp(poseA.clothSwayBias, poseB.clothSwayBias),
    },
    0,
  );
  rig.setIKOverride({
    weaponId: toWeapon,
    handMain: {
      worldX: lerp(endA.handMainX, endB.handMainX),
      worldY: lerp(endA.handMainY, endB.handMainY),
      allowOverheadReach: true,
      allowFullExtension: false,
    },
    handOff: {
      worldX: lerp(endA.handOffX, endB.handOffX),
      worldY: lerp(endA.handOffY, endB.handOffY),
      allowOverheadReach: true,
      allowFullExtension: false,
    },
  });

  return {
    usedClip: endA.playback.usedClip || endB.playback.usedClip,
    sample: null,
    perspectiveState: endB.playback.perspectiveState,
    weaponAngleRad: endB.playback.weaponAngleRad,
    trailActive: false,
    clampedToFloor: false,
  };
}

export function resolveLegacyPhaseStyle(
  weaponId: MeleeWeaponId,
  verdict: ClipVerdictKind,
  phase: MeleePosePhase,
  hitIndex: number,
  phaseProgress = 1,
): LegacyPhaseStyle {
  const isTwoHandLocked = weaponId === 'spear' || weaponId === 'greatsword' || weaponId === 'axe';
  if (phase === 'windup') {
    return {
      perspectiveState: defaultPerspectiveFor(weaponId),
      weaponAngleRad: isTwoHandLocked ? 0 : -0.78 * phaseProgress,
    };
  }
  if (phase === 'dash') {
    return {
      perspectiveState: defaultPerspectiveFor(weaponId),
      weaponAngleRad: isTwoHandLocked ? 0 : -0.62,
    };
  }
  if (phase === 'whiff') {
    const persp: WeaponPerspectiveState = weaponId === 'sword' ? 'horizontal_forehand' : defaultPerspectiveFor(weaponId);
    return { perspectiveState: persp, weaponAngleRad: 0.65 };
  }
  if (phase === 'glint') {
    const persp: WeaponPerspectiveState =
      weaponId === 'greatsword' || weaponId === 'axe' ? 'overhead_hoist' : defaultPerspectiveFor(weaponId);
    return { perspectiveState: persp, weaponAngleRad: weaponId === 'sword' ? -0.82 : 0 };
  }
  if (phase === 'backlash') {
    return { perspectiveState: defaultPerspectiveFor(weaponId), weaponAngleRad: -0.95 };
  }
  if (phase === 'strike' || phase === 'graze') {
    const persp: WeaponPerspectiveState =
      weaponId === 'gauntlets'
        ? 'fitted_gauntlet'
        : weaponId === 'spear'
          ? 'thrust_lunge'
          : weaponId === 'sword'
            ? verdict === 'Crit' && hitIndex === 1
              ? 'horizontal_backhand'
              : 'horizontal_forehand'
            : weaponId === 'greatsword' && verdict === 'Normal'
              ? 'horizontal_forehand'
              : 'profile';
    const angle = isTwoHandLocked
      ? 0
      : weaponId === 'gauntlets'
        ? verdict === 'Crit' && hitIndex === 3
          ? -0.9
          : 0
        : weaponId === 'sword' && verdict === 'Crit' && hitIndex === 1
          ? -0.35
          : 0.62;
    return { perspectiveState: persp, weaponAngleRad: angle };
  }
  return { perspectiveState: defaultPerspectiveFor(weaponId), weaponAngleRad: 0 };
}
