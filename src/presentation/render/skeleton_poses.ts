import {
  GROUNDED_ANKLE_LOCAL_Y,
  solvePhaseLegTargets,
  solveTwoBoneLegIk,
} from '../physics/footwork_solver.ts';
import { SKELETON_ANATOMY_PROFILES } from '../physics/physics_types.ts';
import { FLOOR_Y } from './compositor.ts';
import { solveTwoBoneIK } from './ik_solver.ts';
import { ARCHETYPE_SPECS } from './skeleton_specs.ts';
import {
  type ArchetypeProportions,
  type ClothNode,
  type CollapseOrientation,
  type FacingDirection,
  IDLE_FRAME_COUNT,
  IDLE_FRAME_DURATION_MS,
  type JointPose,
  type SkeletonArchetypeId,
  type SkeletonIKOverride,
  type SkeletonLegOverride,
  type SkeletonPoseId,
  type SkeletonSockets,
  type SolvedLimbChain,
  type SolvedSkeletonFrame,
} from './skeleton_types.ts';

export { ARCHETYPE_SPECS } from './skeleton_specs.ts';

const TAU = Math.PI * 2;

function clampScalar(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function get12FpsFrameIndex(simTimeMs: number): number {
  const safeMs = Number.isFinite(simTimeMs) && simTimeMs >= 0 ? simTimeMs : 0;
  return Math.floor(safeMs / IDLE_FRAME_DURATION_MS) % IDLE_FRAME_COUNT;
}

export function get12FpsTickCounter(simTimeMs: number): number {
  const safeMs = Number.isFinite(simTimeMs) && simTimeMs >= 0 ? simTimeMs : 0;
  return Math.floor(safeMs / IDLE_FRAME_DURATION_MS);
}

function pointToSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clampScalar(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Clamps shoulder/elbow joint angles and pushes forearm clear of head radius so limbs never clip
export function clampJointPose(pose: JointPose, spec: ArchetypeProportions): JointPose {
  const c = spec.clamps;
  const torsoLeanRad = clampScalar(pose.torsoLeanRad, c.torsoLean.minRad, c.torsoLean.maxRad);
  const headNodRad = clampScalar(pose.headNodRad, c.headNod.minRad, c.headNod.maxRad);
  let frontShoulderRad = clampScalar(pose.frontShoulderRad, c.frontShoulder.minRad, c.frontShoulder.maxRad);
  let frontElbowFlexRad = clampScalar(pose.frontElbowFlexRad, c.frontElbowFlex.minRad, c.frontElbowFlex.maxRad);
  const backShoulderRad = clampScalar(pose.backShoulderRad, c.backShoulder.minRad, c.backShoulder.maxRad);
  const backElbowFlexRad = clampScalar(pose.backElbowFlexRad, c.backElbowFlex.minRad, c.backElbowFlex.maxRad);

  const pelvisY = -spec.pelvisHeightPx + pose.pelvisDropPx - (spec.isFloating ? spec.hoverBasePx + pose.hoverOffsetPx : 0);
  const chestX = pose.rootOffsetX + Math.sin(torsoLeanRad) * spec.torsoLengthPx;
  const chestY = pelvisY - Math.cos(torsoLeanRad) * spec.torsoLengthPx;
  const headReach = spec.neckLengthPx + spec.headRyPx;
  const headX = chestX + Math.sin(torsoLeanRad * 0.5 + headNodRad) * headReach;
  const headY = chestY - Math.cos(torsoLeanRad * 0.5 + headNodRad) * headReach;

  const shX = chestX + spec.shoulderRearOffsetX;
  const shY = chestY + spec.shoulderOffsetY;
  const elX = shX + Math.sin(frontShoulderRad) * spec.upperArmLengthPx;
  const elY = shY + Math.cos(frontShoulderRad) * spec.upperArmLengthPx;
  const foreAng = frontShoulderRad + frontElbowFlexRad;
  const haX = elX + Math.sin(foreAng) * spec.foreArmLengthPx;
  const haY = elY + Math.cos(foreAng) * spec.foreArmLengthPx;

  if (pointToSegmentDistance(headX, headY, elX, elY, haX, haY) < c.headClearancePx) {
    frontElbowFlexRad = clampScalar(frontElbowFlexRad - 0.45, c.frontElbowFlex.minRad, c.frontElbowFlex.maxRad);
    if (frontShoulderRad > 1.45) frontShoulderRad = 1.45;
  }

  return {
    rootOffsetX: pose.rootOffsetX,
    pelvisDropPx: pose.pelvisDropPx,
    hoverOffsetPx: pose.hoverOffsetPx,
    torsoLeanRad,
    headNodRad,
    frontShoulderRad,
    frontElbowFlexRad,
    backShoulderRad,
    backElbowFlexRad,
    frontFootOffsetX: pose.frontFootOffsetX,
    backFootOffsetX: pose.backFootOffsetX,
    clothSwayBias: pose.clothSwayBias,
  };
}

export function evaluateIdleFramePose(
  archetypeId: SkeletonArchetypeId,
  frameIndex: number,
  breathAmp = 1,
): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const idx = ((frameIndex % IDLE_FRAME_COUNT) + IDLE_FRAME_COUNT) % IDLE_FRAME_COUNT;
  const amp = clampScalar(Number.isFinite(breathAmp) ? breathAmp : 1, 0, 1);
  const phase = (idx / IDLE_FRAME_COUNT) * TAU;
  const s1 = Math.sin(phase) * amp;
  const c1 = 1 + (Math.cos(phase) - 1) * amp;
  const s2 = Math.sin(phase * 2) * amp;

  if (archetypeId === 'FloatingCaster') {
    return clampJointPose({
      rootOffsetX: (c1 - 1 + amp) * 0.6 * amp, pelvisDropPx: 0, hoverOffsetPx: s1 * 2.5,
      torsoLeanRad: 0.06 + s1 * 0.035, headNodRad: -0.02 + (c1 - 1 + amp) * 0.04 * amp,
      frontShoulderRad: 0.28 + s1 * 0.08, frontElbowFlexRad: 1.56 - s1 * 0.08,
      backShoulderRad: 0.56 - (c1 - 1 + amp) * 0.08 * amp, backElbowFlexRad: 1.46 + s1 * 0.07,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.85 + (c1 - 1 + amp) * 0.35 * amp,
    }, spec);
  }

  if (archetypeId === 'ClockworkConstruct') {
    const ratchet = (idx === 0 || idx === 4 ? 1.1 : idx === 2 || idx === 6 ? -0.8 : 0.2) * amp;
    return clampJointPose({
      rootOffsetX: 0, pelvisDropPx: Math.max(0, ratchet * 0.7), hoverOffsetPx: 0,
      torsoLeanRad: 0.08 + ratchet * 0.02, headNodRad: ratchet * 0.03,
      frontShoulderRad: -0.14 + s1 * 0.05, frontElbowFlexRad: 1.12 + ratchet * 0.05,
      backShoulderRad: 0.34 + (c1 - 1 + amp) * 0.05 * amp, backElbowFlexRad: 0.78 - ratchet * 0.04,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.55,
    }, spec);
  }

  if (archetypeId === 'HeavyBrute') {
    return clampJointPose({
      rootOffsetX: s1 * 0.4, pelvisDropPx: (1 - c1) * 0.95, hoverOffsetPx: 0,
      torsoLeanRad: 0.16 + s1 * 0.04, headNodRad: 0.09 - s1 * 0.035,
      frontShoulderRad: -0.2 + s1 * 0.06, frontElbowFlexRad: 0.74 + c1 * 0.05,
      backShoulderRad: 0.3 + s1 * 0.05, backElbowFlexRad: 0.58 - c1 * 0.05,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.5,
    }, spec);
  }

  if (archetypeId === 'ColossalPinnacle') {
    return clampJointPose({
      rootOffsetX: 0, pelvisDropPx: (1 - c1) * 0.75, hoverOffsetPx: 0,
      torsoLeanRad: 0.04 + s1 * 0.025, headNodRad: 0.03 + c1 * 0.025,
      frontShoulderRad: -0.12 + s1 * 0.05, frontElbowFlexRad: 0.78 - s1 * 0.04,
      backShoulderRad: 0.3 + c1 * 0.04, backElbowFlexRad: 1.56 + s1 * 0.05,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.95 + s2 * 0.2,
    }, spec);
  }

  return clampJointPose({
    rootOffsetX: s1 * 0.35, pelvisDropPx: (1 - c1) * 0.85, hoverOffsetPx: 0,
    torsoLeanRad: 0.09 + s1 * 0.035, headNodRad: 0.02 - s1 * 0.03,
    frontShoulderRad: -0.22 + s1 * 0.06, frontElbowFlexRad: 1.24 + c1 * 0.05,
    backShoulderRad: 0.38 - s1 * 0.05, backElbowFlexRad: 1.52 - c1 * 0.04,
    frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
    clothSwayBias: s1 * 0.7 + s2 * 0.18,
  }, spec);
}

export function evaluateTargetPose(
  archetypeId: SkeletonArchetypeId,
  poseId: SkeletonPoseId,
  idleFrameIndex: number,
  breathAmp = 1,
): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const idle = evaluateIdleFramePose(archetypeId, idleFrameIndex, breathAmp);
  if (poseId === 'idle') return idle;
  const scaleReach = spec.torsoLengthPx / 14;

  if (poseId === 'windup') {
    return clampJointPose({
      rootOffsetX: -3.4 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 2.8,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx + 2.2 : 0,
      torsoLeanRad: -0.27,
      headNodRad: -0.08,
      frontShoulderRad: -0.78,
      frontElbowFlexRad: 1.86,
      backShoulderRad: 0.62,
      backElbowFlexRad: 1.48,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.8,
      backFootOffsetX: spec.stanceSpreadPx - 1.2,
      clothSwayBias: 1.65,
    }, spec);
  }

  if (poseId === 'strike') {
    return clampJointPose({
      rootOffsetX: 5.0 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 3.0,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx - 1.2 : 0,
      torsoLeanRad: 0.35,
      headNodRad: 0.1,
      frontShoulderRad: 1.42,
      frontElbowFlexRad: 0.2,
      backShoulderRad: 0.2,
      backElbowFlexRad: 1.86,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.8,
      backFootOffsetX: spec.stanceSpreadPx + 3.4,
      clothSwayBias: -2.35,
    }, spec);
  }

  if (poseId === 'poke') {
    return clampJointPose({
      rootOffsetX: 2.8 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 1.5,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx + 1.0 : 0,
      torsoLeanRad: 0.22,
      headNodRad: 0.05,
      frontShoulderRad: 1.24,
      frontElbowFlexRad: 0.32,
      backShoulderRad: 0.44,
      backElbowFlexRad: 1.58,
      frontFootOffsetX: -spec.stanceSpreadPx,
      backFootOffsetX: spec.stanceSpreadPx + 2.0,
      clothSwayBias: -1.45,
    }, spec);
  }

  return clampJointPose({
    rootOffsetX: -3.6 * scaleReach,
    pelvisDropPx: spec.isFloating ? 0 : 2.6,
    hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx - 1.8 : 0,
    torsoLeanRad: -0.3,
    headNodRad: -0.24,
    frontShoulderRad: 0.38,
    frontElbowFlexRad: 1.56,
    backShoulderRad: 0.88,
    backElbowFlexRad: 1.36,
    frontFootOffsetX: -spec.stanceSpreadPx - 2.0,
    backFootOffsetX: spec.stanceSpreadPx - 0.8,
    clothSwayBias: 1.95,
  }, spec);
}

export function blendJointPoses(
  fromPose: JointPose,
  toPose: JointPose,
  rawAlpha: number,
  spec: ArchetypeProportions,
): JointPose {
  const t = clampScalar(rawAlpha, 0, 1);
  // Smooth weighted cubic ease matching medieval inertia
  const e = 1 - (1 - t) * (1 - t) * (1 - t);
  const lerp = (a: number, b: number): number => a + (b - a) * e;

  return clampJointPose({
    rootOffsetX: lerp(fromPose.rootOffsetX, toPose.rootOffsetX),
    pelvisDropPx: lerp(fromPose.pelvisDropPx, toPose.pelvisDropPx),
    hoverOffsetPx: lerp(fromPose.hoverOffsetPx, toPose.hoverOffsetPx),
    torsoLeanRad: lerp(fromPose.torsoLeanRad, toPose.torsoLeanRad),
    headNodRad: lerp(fromPose.headNodRad, toPose.headNodRad),
    frontShoulderRad: lerp(fromPose.frontShoulderRad, toPose.frontShoulderRad),
    frontElbowFlexRad: lerp(fromPose.frontElbowFlexRad, toPose.frontElbowFlexRad),
    backShoulderRad: lerp(fromPose.backShoulderRad, toPose.backShoulderRad),
    backElbowFlexRad: lerp(fromPose.backElbowFlexRad, toPose.backElbowFlexRad),
    frontFootOffsetX: lerp(fromPose.frontFootOffsetX, toPose.frontFootOffsetX),
    backFootOffsetX: lerp(fromPose.backFootOffsetX, toPose.backFootOffsetX),
    clothSwayBias: lerp(fromPose.clothSwayBias, toPose.clothSwayBias),
  }, spec);
}

function solveArmChain(
  shoulderX: number,
  shoulderY: number,
  upperLen: number,
  foreLen: number,
  shoulderRad: number,
  elbowFlexRad: number,
): SolvedLimbChain {
  const elbowX = shoulderX + Math.sin(shoulderRad) * upperLen;
  const elbowY = shoulderY + Math.cos(shoulderRad) * upperLen;
  const foreAngleRad = shoulderRad + elbowFlexRad;
  return {
    shoulderX,
    shoulderY,
    elbowX,
    elbowY,
    handX: elbowX + Math.sin(foreAngleRad) * foreLen,
    handY: elbowY + Math.cos(foreAngleRad) * foreLen,
    upperAngleRad: shoulderRad,
    foreAngleRad,
  };
}

function solveClothChain(
  anchorX: number,
  anchorY: number,
  segments: number,
  segLen: number,
  clothTick12Fps: number,
  swayBias: number,
  baseHangX: number,
  flutterAmp = 1,
  floorClampY = 999,
): readonly ClothNode[] {
  const nodes: ClothNode[] = [{ x: anchorX, y: anchorY }];
  let x = anchorX;
  let y = anchorY;
  const wavePhase = ((clothTick12Fps % IDLE_FRAME_COUNT) / IDLE_FRAME_COUNT) * TAU;
  const amp = clampScalar(flutterAmp, 0, 1);

  for (let i = 1; i <= segments; i += 1) {
    const ratio = i / segments;
    const flutter = Math.sin(wavePhase - i * 0.85) * (0.9 + ratio * 1.6) * amp;
    const clampedDx = clampScalar(baseHangX + (swayBias * 1.35 + flutter) * ratio, -segLen * 0.82, segLen * 0.82);
    const nextY = y + Math.sqrt(Math.max(1, segLen * segLen - clampedDx * clampedDx));
    if (nextY > floorClampY) {
      const remDy = Math.max(0, floorClampY - y);
      const horizSign = baseHangX < 0 ? -1 : 1;
      x += horizSign * Math.sqrt(Math.max(0, segLen * segLen - remDy * remDy));
      y = floorClampY;
    } else {
      x += clampedDx;
      y = nextY;
    }
    nodes.push({ x, y });
  }
  return nodes;
}

// Rigid-bone flat leg solver extending thighs/shins horizontally along ARENA_FLOOR_Y (-1 prone, +1 supine)
function solveFlatLegChain(
  hipX: number,
  hipY: number,
  thighLen: number,
  shinLen: number,
  targetKneeY: number,
  targetAnkleY: number,
  dirX: -1 | 1 = -1,
): { readonly hipX: number; readonly hipY: number; readonly kneeX: number; readonly kneeY: number; readonly ankleX: number; readonly ankleY: number } {
  const safeKneeY = Math.max(hipY + 0.35, Math.min(GROUNDED_ANKLE_LOCAL_Y, targetKneeY));
  const dy1 = clampScalar(safeKneeY - hipY, 0, thighLen * 0.85);
  const dx1 = dirX * Math.sqrt(Math.max(0, thighLen * thighLen - dy1 * dy1));
  const kneeX = hipX + dx1;
  const kneeY = hipY + dy1;
  const safeAnkleY = Math.max(kneeY, Math.min(GROUNDED_ANKLE_LOCAL_Y, targetAnkleY));
  const dy2 = clampScalar(safeAnkleY - kneeY, 0, shinLen * 0.85);
  const dx2 = dirX * Math.sqrt(Math.max(0, shinLen * shinLen - dy2 * dy2));
  return { hipX, hipY, kneeX, kneeY, ankleX: kneeX + dx2, ankleY: kneeY + dy2 };
}

function blendLegChain(
  a: { readonly hipX: number; readonly hipY: number; readonly kneeX: number; readonly kneeY: number; readonly ankleX: number; readonly ankleY: number },
  b: { readonly hipX: number; readonly hipY: number; readonly kneeX: number; readonly kneeY: number; readonly ankleX: number; readonly ankleY: number },
  t: number,
): { readonly hipX: number; readonly hipY: number; readonly kneeX: number; readonly kneeY: number; readonly ankleX: number; readonly ankleY: number } {
  const u = clampScalar(t, 0, 1);
  return {
    hipX: a.hipX + (b.hipX - a.hipX) * u,
    hipY: a.hipY + (b.hipY - a.hipY) * u,
    kneeX: a.kneeX + (b.kneeX - a.kneeX) * u,
    kneeY: a.kneeY + (b.kneeY - a.kneeY) * u,
    ankleX: a.ankleX + (b.ankleX - a.ankleX) * u,
    ankleY: a.ankleY + (b.ankleY - a.ankleY) * u,
  };
}

export function solveSkeletonFrame(
  archetypeId: SkeletonArchetypeId,
  pose: JointPose,
  rootX: number,
  floorY: number = FLOOR_Y,
  facing: FacingDirection = 1,
  simTimeMs = 0,
  airborneLiftPx = 0,
  collapseProgress = 0,
  ikOverride: SkeletonIKOverride | null = null,
  legOverride: SkeletonLegOverride | null = null,
  collapseOrientation: CollapseOrientation = 'prone',
): SolvedSkeletonFrame {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const clamped = clampJointPose(pose, spec);
  const idleFrameIndex = get12FpsFrameIndex(simTimeMs);
  const clothFrameIndex = get12FpsTickCounter(simTimeMs);
  const lift = Math.max(0, Number.isFinite(airborneLiftPx) ? airborneLiftPx : 0);
  const collapse = clampScalar(Number.isFinite(collapseProgress) ? collapseProgress : 0, 0, 1);
  const isSupine = collapseOrientation === 'supine';
  const lifeDamp = collapse <= 0.15 ? 1 : collapse >= 0.45 ? 0 : 1 - (collapse - 0.15) / 0.3;
  const effectivePose: JointPose =
    lifeDamp < 1
      ? {
          ...clamped,
          hoverOffsetPx: clamped.hoverOffsetPx * lifeDamp,
          clothSwayBias: clamped.clothSwayBias * lifeDamp,
        }
      : clamped;

  const hoverY = spec.isFloating ? spec.hoverBasePx + effectivePose.hoverOffsetPx : 0;
  const pelvisRestClearance = Math.max(4.4, spec.thighRadiusPx + 0.9);
  const collapseDrop = collapse * Math.max(0, spec.pelvisHeightPx - pelvisRestClearance + hoverY);
  const collapseLean = isSupine
    ? effectivePose.torsoLeanRad + collapse * (-1.44 - effectivePose.torsoLeanRad)
    : effectivePose.torsoLeanRad + collapse * (1.32 - effectivePose.torsoLeanRad);
  const collapseHead = isSupine
    ? effectivePose.headNodRad + collapse * (-0.36 - effectivePose.headNodRad)
    : effectivePose.headNodRad + collapse * (0.42 - effectivePose.headNodRad);

  const basePelvisX = effectivePose.rootOffsetX + (isSupine ? collapse * 3.5 : -collapse * 3.5);
  const effectivePelvisDrop = effectivePose.pelvisDropPx * (1 - collapse);
  const basePelvisY = -spec.pelvisHeightPx + effectivePelvisDrop - hoverY - lift + collapseDrop;
  const phaseLegTargets =
    legOverride?.phase !== undefined && collapse < 0.01
      ? solvePhaseLegTargets({
          archetype: archetypeId,
          phase: legOverride.phase,
          phaseProgress: legOverride.phaseProgress ?? 0,
          pelvisLocalX: basePelvisX,
          pelvisLocalY: basePelvisY,
          stanceSpreadPx: spec.stanceSpreadPx,
          airborneLiftPx: lift,
          landingEk: legOverride.landingEk,
          acrobaticOverride: legOverride.acrobaticOverride,
          baseFrontFootOffsetX: effectivePose.frontFootOffsetX,
          baseBackFootOffsetX: effectivePose.backFootOffsetX,
        })
      : null;

  const pelvisLocalX = basePelvisX;
  const pelvisLocalY = basePelvisY + (phaseLegTargets && !phaseLegTargets.bypassed ? phaseLegTargets.pelvisDropDeltaPx : 0);
  const chestLocalX = pelvisLocalX + Math.sin(collapseLean) * spec.torsoLengthPx;
  const chestLocalY = pelvisLocalY - Math.cos(collapseLean) * spec.torsoLengthPx;
  const neckAng = isSupine ? collapseLean * (0.65 + 0.3 * collapse) : collapseLean * 0.65;
  const neckLocalX = chestLocalX + Math.sin(neckAng) * spec.neckLengthPx;
  const neckLocalY = chestLocalY - Math.cos(neckAng) * spec.neckLengthPx;

  const headTilt = isSupine
    ? collapseLean * (0.45 + 0.52 * collapse) + collapseHead * (1 - collapse * 0.72)
    : collapseLean * 0.45 + collapseHead;
  const headLocalX = neckLocalX + Math.sin(headTilt) * (spec.headRyPx * 0.82);
  const rawHeadY = neckLocalY - Math.cos(headTilt) * (spec.headRyPx * 0.82);
  const headLocalY = isSupine && collapse > 0.35 ? Math.min(-spec.headRxPx - 0.6, rawHeadY) : rawHeadY;

  const frontShoulderX = isSupine
    ? chestLocalX + spec.shoulderRearOffsetX * (1 - collapse) + 1.6 * collapse
    : chestLocalX + spec.shoulderRearOffsetX * (1 - collapse * 0.45);
  const frontShoulderY = isSupine
    ? chestLocalY + spec.shoulderOffsetY * (1 - collapse) - 0.6 * collapse
    : chestLocalY + spec.shoulderOffsetY;
  const backShoulderX = isSupine
    ? chestLocalX + spec.shoulderFrontOffsetX * (1 - collapse) - 1.4 * collapse
    : chestLocalX + spec.shoulderFrontOffsetX * (1 - collapse * 0.45);
  const backShoulderY = isSupine
    ? chestLocalY + spec.shoulderOffsetY * (1 - collapse) + 0.6 * collapse
    : chestLocalY + spec.shoulderOffsetY;

  const frontSh = effectivePose.frontShoulderRad * (1 - collapse) + (isSupine ? 1.46 : 1.34) * collapse;
  const frontEl = effectivePose.frontElbowFlexRad * (1 - collapse) + (isSupine ? 0.08 : 0.28) * collapse;
  const backSh = effectivePose.backShoulderRad * (1 - collapse) + (isSupine ? -1.42 : 1.44) * collapse;
  const backEl = effectivePose.backElbowFlexRad * (1 - collapse) + (isSupine ? -0.08 : 0.24) * collapse;

  let frontArmLocal = solveArmChain(frontShoulderX, frontShoulderY, spec.upperArmLengthPx, spec.foreArmLengthPx, frontSh, frontEl);
  let backArmLocal = solveArmChain(backShoulderX, backShoulderY, spec.upperArmLengthPx, spec.foreArmLengthPx, backSh, backEl);

  if (ikOverride && collapse < 0.01) {
    const anatomyProfile = SKELETON_ANATOMY_PROFILES[archetypeId];
    if (ikOverride.handMain) {
      frontArmLocal = solveTwoBoneIK({
        shoulderX: frontShoulderX,
        shoulderY: frontShoulderY,
        targetX: (ikOverride.handMain.worldX - rootX) * facing,
        targetY: ikOverride.handMain.worldY - floorY,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: {
          allowOverheadReach: ikOverride.handMain.allowOverheadReach ?? true,
          allowFullExtension: ikOverride.handMain.allowFullExtension ?? true,
          isBackArm: false,
          anatomyProfile,
          weaponId: ikOverride.weaponId,
          expressiveSwing: ikOverride.handMain.expressiveSwing,
        },
      }).limb;
    }
    if (ikOverride.handOff) {
      backArmLocal = solveTwoBoneIK({
        shoulderX: backShoulderX,
        shoulderY: backShoulderY,
        targetX: (ikOverride.handOff.worldX - rootX) * facing,
        targetY: ikOverride.handOff.worldY - floorY,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: {
          allowOverheadReach: ikOverride.handOff.allowOverheadReach ?? true,
          allowFullExtension: ikOverride.handOff.allowFullExtension ?? true,
          isBackArm: true,
          anatomyProfile,
          weaponId: ikOverride.weaponId,
          expressiveSwing: ikOverride.handOff.expressiveSwing,
        },
      }).limb;
    }
  }

  const ankleBaseY = (spec.isFloating ? -hoverY + GROUNDED_ANKLE_LOCAL_Y : GROUNDED_ANKLE_LOCAL_Y) - lift;
  const rearLift = Math.max(0, legOverride?.rearBootLiftPx ?? 0);
  const frontLift = Math.max(0, legOverride?.frontBootLiftPx ?? 0);
  const rearAnkleX =
    (phaseLegTargets && !phaseLegTargets.bypassed ? phaseLegTargets.frontAnkleLocalX : effectivePose.frontFootOffsetX - collapse * 3.5) +
    (legOverride?.rearBootOffsetDeltaX ?? 0);
  const rearAnkleY =
    (phaseLegTargets && !phaseLegTargets.bypassed ? phaseLegTargets.frontAnkleLocalY : ankleBaseY) - rearLift;
  const leadAnkleX =
    (phaseLegTargets && !phaseLegTargets.bypassed ? phaseLegTargets.backAnkleLocalX : effectivePose.backFootOffsetX - collapse * 2.0) +
    (legOverride?.frontBootOffsetDeltaX ?? 0);
  const leadAnkleY =
    (phaseLegTargets && !phaseLegTargets.bypassed ? phaseLegTargets.backAnkleLocalY : ankleBaseY) - frontLift;

  const frontHipX = pelvisLocalX - spec.stanceSpreadPx * (0.56 - collapse * 0.24);
  const backHipX = pelvisLocalX + spec.stanceSpreadPx * (0.46 - collapse * 0.28);
  const legHipY = Math.min(GROUNDED_ANKLE_LOCAL_Y - 1.2, pelvisLocalY + 0.8);
  const kneeDrop = spec.isFloating ? 0 : clampScalar(legOverride?.singleKneeDrop ?? 0, 0, 1);
  const proneU = collapse >= 0.45 ? 1 : collapse <= 0.12 ? 0 : (collapse - 0.12) / 0.33;
  const proneBlend = proneU * proneU * (3 - 2 * proneU) * (1 - kneeDrop);
  const strideFlexBoost = Math.min(1, Math.max(rearLift, frontLift) / 1.8);
  const rearBendScale =
    phaseLegTargets && !phaseLegTargets.bypassed
      ? 1
      : Math.max(strideFlexBoost * 0.96, 0.22 + collapse * 0.45 + (1 - (0.22 + collapse * 0.45)) * kneeDrop);
  const leadBendScale =
    phaseLegTargets && !phaseLegTargets.bypassed
      ? 1
      : Math.max(strideFlexBoost * 0.96, 0.85 * (1 - collapse * 0.55) + (1 - 0.85 * (1 - collapse * 0.55)) * kneeDrop);

  const flatLegDir: -1 | 1 = isSupine ? 1 : -1;
  const frontLegLocal =
    proneBlend >= 1
      ? solveFlatLegChain(frontHipX, legHipY, spec.thighLengthPx, spec.shinLengthPx, GROUNDED_ANKLE_LOCAL_Y - 0.3, GROUNDED_ANKLE_LOCAL_Y, flatLegDir)
      : (() => {
          const ik = solveTwoBoneLegIk({
            hipX: frontHipX,
            hipY: legHipY,
            targetAnkleX: rearAnkleX,
            targetAnkleY: rearAnkleY,
            thighLen: spec.thighLengthPx,
            shinLen: spec.shinLengthPx,
            kneeBendScale: rearBendScale,
          }).chain;
          return proneBlend <= 0
            ? ik
            : blendLegChain(ik, solveFlatLegChain(frontHipX, legHipY, spec.thighLengthPx, spec.shinLengthPx, GROUNDED_ANKLE_LOCAL_Y - 0.3, GROUNDED_ANKLE_LOCAL_Y, flatLegDir), proneBlend);
        })();
  const backLegLocal =
    proneBlend >= 1
      ? solveFlatLegChain(backHipX, legHipY, spec.thighLengthPx, spec.shinLengthPx, GROUNDED_ANKLE_LOCAL_Y - 0.9, GROUNDED_ANKLE_LOCAL_Y - 0.6, flatLegDir)
      : (() => {
          const ik = solveTwoBoneLegIk({
            hipX: backHipX,
            hipY: legHipY,
            targetAnkleX: leadAnkleX,
            targetAnkleY: leadAnkleY,
            thighLen: spec.thighLengthPx,
            shinLen: spec.shinLengthPx,
            kneeBendScale: leadBendScale,
          }).chain;
          return proneBlend <= 0
            ? ik
            : blendLegChain(ik, solveFlatLegChain(backHipX, legHipY, spec.thighLengthPx, spec.shinLengthPx, GROUNDED_ANKLE_LOCAL_Y - 0.9, GROUNDED_ANKLE_LOCAL_Y - 0.6, flatLegDir), proneBlend);
        })();

  const clothFloor = collapse >= 0.25 ? -0.9 : 999;
  const backClothLocal = solveClothChain(chestLocalX - spec.torsoHalfWidthTopPx * 0.72 * (1 - collapse * 0.4), chestLocalY + 1.5, spec.clothSegments, spec.clothSegmentLenPx, clothFrameIndex, effectivePose.clothSwayBias * lifeDamp, -1.4 - collapse * 1.6, lifeDamp, clothFloor);
  const frontStoleLocal = solveClothChain(pelvisLocalX + 1.2, pelvisLocalY + 1.0, Math.max(3, spec.clothSegments - 1), spec.clothSegmentLenPx * 0.76, clothFrameIndex + 2, effectivePose.clothSwayBias * 0.65 * lifeDamp, isSupine ? 0.9 : 0.3, lifeDamp, clothFloor);

  const toWorldX = (lx: number): number => rootX + lx * facing;
  const toWorldY = (ly: number): number => floorY + ly;
  const toWorldScreenAngle = (ang: number): number => (facing === 1 ? ang : Math.PI - ang);
  const armDirAngle = (fromDownRad: number): number =>
    toWorldScreenAngle(Math.atan2(Math.cos(fromDownRad), Math.sin(fromDownRad)));

  const muzzleLocalX = frontArmLocal.handX + Math.sin(frontArmLocal.foreAngleRad) * spec.muzzleForwardPx;
  const muzzleLocalY = frontArmLocal.handY + Math.cos(frontArmLocal.foreAngleRad) * spec.muzzleForwardPx * 0.35;
  const torsoCenterLocalX = (pelvisLocalX + chestLocalX) * 0.5;
  const torsoCenterLocalY = (pelvisLocalY + chestLocalY) * 0.5;

  const hurtboxCenterWorldX = toWorldX(torsoCenterLocalX);
  const hurtboxWidth = spec.hurtboxHalfWidthPx * 2;
  const hurtboxHeight = Math.max(12, (spec.hurtboxHeightPx - clamped.pelvisDropPx) * (1 - collapse * 0.55));
  const hurtboxTopWorldY = floorY - hurtboxHeight - lift - (spec.isFloating ? hoverY * 0.4 : 0);

  const sockets: SkeletonSockets = {
    head: { x: toWorldX(headLocalX), y: toWorldY(headLocalY), angleRad: toWorldScreenAngle(headTilt) },
    torso: { x: toWorldX(torsoCenterLocalX), y: toWorldY(torsoCenterLocalY), angleRad: toWorldScreenAngle(collapseLean) },
    shoulder_l: { x: toWorldX(backShoulderX), y: toWorldY(backShoulderY), angleRad: armDirAngle(backArmLocal.upperAngleRad) },
    shoulder_r: { x: toWorldX(frontShoulderX), y: toWorldY(frontShoulderY), angleRad: armDirAngle(frontArmLocal.upperAngleRad) },
    hand_main: { x: toWorldX(frontArmLocal.handX), y: toWorldY(frontArmLocal.handY), angleRad: armDirAngle(frontArmLocal.foreAngleRad) },
    hand_off: { x: toWorldX(backArmLocal.handX), y: toWorldY(backArmLocal.handY), angleRad: armDirAngle(backArmLocal.foreAngleRad) },
    muzzle: { x: toWorldX(muzzleLocalX), y: toWorldY(muzzleLocalY), angleRad: armDirAngle(frontArmLocal.foreAngleRad) },
    back_holster: { x: toWorldX(chestLocalX + spec.holsterOffsetX), y: toWorldY(chestLocalY + spec.holsterOffsetY), angleRad: toWorldScreenAngle(spec.holsterAngleRad) },
    hurtbox: {
      x: hurtboxCenterWorldX - hurtboxWidth * 0.5,
      y: hurtboxTopWorldY,
      width: hurtboxWidth,
      height: hurtboxHeight,
      centerX: hurtboxCenterWorldX,
      centerY: hurtboxTopWorldY + hurtboxHeight * 0.5,
    },
    feet: { x: rootX, y: floorY, angleRad: facing === 1 ? 0 : Math.PI },
  };

  return {
    archetype: spec,
    rootX,
    floorY,
    facing,
    idleFrameIndex,
    clothFrameIndex,
    airborneLiftPx: lift,
    collapseProgress: collapse,
    collapseOrientation,
    pose: effectivePose,
    pelvisLocalX,
    pelvisLocalY,
    chestLocalX,
    chestLocalY,
    neckLocalX,
    neckLocalY,
    headLocalX,
    headLocalY,
    frontArmLocal,
    backArmLocal,
    frontLegLocal,
    backLegLocal,
    backClothLocal,
    frontStoleLocal,
    weaponGripShiftPx: ikOverride?.gripShiftPx ?? 0,
    singleHandWeapon: ikOverride?.singleHandGrip === true,
    sockets,
  };
}
