import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  hexToAbgr,
  toPx,
  toPxSpan,
  toSize,
} from './compositor.ts';
import { renderSolvedSkeleton } from './skeleton_painter.ts';
import {
  ARCHETYPE_SPECS,
  blendJointPoses,
  evaluateIdleFramePose,
  evaluateTargetPose,
  get12FpsFrameIndex,
  solveSkeletonFrame,
} from './skeleton_poses.ts';
import {
  type CollapseOrientation,
  DEFAULT_POSE_BLEND_MS,
  type FacingDirection,
  type JointPose,
  MAX_STANDARD_BLEND_MS,
  MIN_STANDARD_BLEND_MS,
  POKE_POSE_BLEND_MS,
  type SkeletonArchetypeId,
  type SkeletonIKOverride,
  type SkeletonLegOverride,
  type SkeletonPoseId,
  type SkeletonRenderOptions,
  type SkeletonSockets,
  type SocketPoint,
  type SolvedSkeletonFrame,
} from './skeleton_types.ts';

export * from './skeleton_types.ts';
export {
  ARCHETYPE_SPECS,
  blendJointPoses,
  clampJointPose,
  evaluateIdleFramePose,
  evaluateTargetPose,
  get12FpsFrameIndex,
  get12FpsTickCounter,
  solveSkeletonFrame,
} from './skeleton_poses.ts';
export {
  renderGauntletKnuckleWrap,
  renderSkeletonBackCape,
  renderSkeletonContactShadow,
  renderSkeletonFrontArm,
  renderSolvedSkeleton,
  shouldPromoteBackForearm,
} from './skeleton_painter.ts';

export interface SkeletonRigConfig {
  readonly archetypeId: SkeletonArchetypeId;
  readonly rootX: number;
  readonly floorY?: number | undefined;
  readonly facing?: FacingDirection | undefined;
  readonly initialPose?: SkeletonPoseId | undefined;
}

export interface SetPoseOptions {
  readonly blendMs?: number | undefined;
  readonly isPoke?: boolean | undefined;
}

export interface GizmoRenderOptions {
  readonly showLabels?: boolean | undefined;
  readonly showHurtbox?: boolean | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

function resolveBlendDurationMs(
  poseId: SkeletonPoseId,
  options?: SetPoseOptions,
): number {
  if (options?.isPoke || poseId === 'poke') {
    return POKE_POSE_BLEND_MS;
  }
  if (options?.blendMs !== undefined && Number.isFinite(options.blendMs)) {
    return Math.max(0, options.blendMs);
  }
  return Math.max(
    MIN_STANDARD_BLEND_MS,
    Math.min(MAX_STANDARD_BLEND_MS, DEFAULT_POSE_BLEND_MS),
  );
}

export class SkeletonRig {
  private archetypeId: SkeletonArchetypeId;
  private rootX: number;
  private floorY: number;
  private facing: FacingDirection;

  private activePoseId: SkeletonPoseId;
  private customTargetPose: JointPose | null = null;
  private ikOverride: SkeletonIKOverride | null = null;
  private legOverride: SkeletonLegOverride | null = null;
  private airborneLiftPx = 0;
  private collapseProgress = 0;
  private collapseOrientation: CollapseOrientation = 'prone';
  private simTimeMs = 0;
  private blendFromPose: JointPose;
  private blendElapsedMs = DEFAULT_POSE_BLEND_MS;
  private blendDurationMs = DEFAULT_POSE_BLEND_MS;
  private currentJointPose: JointPose;
  private cachedFrame: SolvedSkeletonFrame;

  constructor(config: SkeletonRigConfig) {
    this.archetypeId = config.archetypeId;
    this.rootX = config.rootX;
    this.floorY = config.floorY ?? FLOOR_Y;
    this.facing = config.facing ?? 1;
    this.activePoseId = config.initialPose ?? 'idle';

    const startPose = evaluateTargetPose(this.archetypeId, this.activePoseId, 0);
    this.blendFromPose = startPose;
    this.currentJointPose = startPose;
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      0,
    );
  }

  getArchetypeId(): SkeletonArchetypeId {
    return this.archetypeId;
  }

  setArchetypeId(archetypeId: SkeletonArchetypeId): void {
    if (archetypeId === this.archetypeId) return;
    this.archetypeId = archetypeId;
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const fresh = evaluateTargetPose(this.archetypeId, this.activePoseId, idleIdx);
    this.blendFromPose = fresh;
    this.currentJointPose = fresh;
    this.blendElapsedMs = this.blendDurationMs;
    this.recomputeFrame();
  }

  getRootX(): number {
    return this.rootX;
  }

  setRootX(rootX: number): void {
    this.rootX = rootX;
    this.recomputeFrame();
  }

  getFloorY(): number {
    return this.floorY;
  }

  setFloorY(floorY: number): void {
    this.floorY = floorY;
    this.recomputeFrame();
  }

  getFacing(): FacingDirection {
    return this.facing;
  }

  setFacing(facing: FacingDirection): void {
    this.facing = facing;
    this.recomputeFrame();
  }

  getPoseId(): SkeletonPoseId {
    return this.activePoseId;
  }

  getBlendAlpha(): number {
    if (this.blendDurationMs <= 0) return 1;
    return Math.max(0, Math.min(1, this.blendElapsedMs / this.blendDurationMs));
  }

  getBlendDurationMs(): number {
    return this.blendDurationMs;
  }

  getSolvedFrame(): SolvedSkeletonFrame {
    return this.cachedFrame;
  }

  getSockets(): SkeletonSockets {
    return this.cachedFrame.sockets;
  }

  setPose(poseId: SkeletonPoseId, options?: SetPoseOptions): void {
    this.customTargetPose = null;
    this.blendFromPose = this.currentJointPose;
    this.activePoseId = poseId;
    this.blendDurationMs = resolveBlendDurationMs(poseId, options);
    this.blendElapsedMs = this.blendDurationMs <= 0 ? 1 : 0;
    this.recomputeFrame();
  }

  setCustomPose(pose: JointPose | null, blendMs = DEFAULT_POSE_BLEND_MS): void {
    this.blendFromPose = this.currentJointPose;
    this.customTargetPose = pose;
    this.blendDurationMs = Math.max(0, Number.isFinite(blendMs) ? blendMs : DEFAULT_POSE_BLEND_MS);
    this.blendElapsedMs = this.blendDurationMs <= 0 ? 1 : 0;
    this.recomputeFrame();
  }

  setIKOverride(override: SkeletonIKOverride | null): void {
    this.ikOverride = override;
    this.recomputeFrame();
  }

  getIKOverride(): SkeletonIKOverride | null {
    return this.ikOverride;
  }

  setLegOverride(override: SkeletonLegOverride | null): void {
    this.legOverride = override;
    this.recomputeFrame();
  }

  getLegOverride(): SkeletonLegOverride | null {
    return this.legOverride;
  }

  setAirborneLiftPx(liftPx: number): void {
    const next = Math.max(0, Number.isFinite(liftPx) ? liftPx : 0);
    if (next === this.airborneLiftPx) return;
    this.airborneLiftPx = next;
    this.recomputeFrame();
  }

  getAirborneLiftPx(): number {
    return this.airborneLiftPx;
  }

  setCollapseProgress(progress: number): void {
    const next = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
    const resetOrient = next === 0 && this.collapseOrientation !== 'prone';
    if (next === this.collapseProgress && !resetOrient) return;
    this.collapseProgress = next;
    if (next === 0) this.collapseOrientation = 'prone';
    this.recomputeFrame();
  }

  getCollapseProgress(): number {
    return this.collapseProgress;
  }

  setCollapseOrientation(orientation: CollapseOrientation): void {
    if (orientation === this.collapseOrientation) return;
    this.collapseOrientation = orientation;
    this.recomputeFrame();
  }

  getCollapseOrientation(): CollapseOrientation {
    return this.collapseOrientation;
  }

  triggerPoke(): void {
    this.setPose('poke', { isPoke: true, blendMs: POKE_POSE_BLEND_MS });
  }

  step(simDtMs: number, simTimeMs?: number): SolvedSkeletonFrame {
    const safeDt = Number.isFinite(simDtMs) && simDtMs > 0 ? simDtMs : 0;
    if (simTimeMs !== undefined && Number.isFinite(simTimeMs)) {
      this.simTimeMs = Math.max(0, simTimeMs);
    } else {
      this.simTimeMs += safeDt;
    }

    if (this.blendElapsedMs < this.blendDurationMs) {
      this.blendElapsedMs = Math.min(
        this.blendDurationMs,
        this.blendElapsedMs + safeDt,
      );
    }

    this.recomputeFrame();
    return this.cachedFrame;
  }

  scrubToTime(simTimeMs: number): SolvedSkeletonFrame {
    this.simTimeMs = Math.max(0, simTimeMs);
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const breathAmp = this.collapseProgress <= 0.15 ? 1 : this.collapseProgress >= 0.45 ? 0 : 1 - (this.collapseProgress - 0.15) / 0.3;
    const target =
      this.customTargetPose ??
      (this.activePoseId === 'idle'
        ? evaluateIdleFramePose(this.archetypeId, idleIdx, breathAmp)
        : evaluateTargetPose(this.archetypeId, this.activePoseId, idleIdx, breathAmp));
    const alpha = this.getBlendAlpha();
    const spec = ARCHETYPE_SPECS[this.archetypeId];
    this.currentJointPose =
      alpha >= 1
        ? target
        : blendJointPoses(this.blendFromPose, target, alpha, spec);
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      this.simTimeMs,
      this.airborneLiftPx,
      this.collapseProgress,
      this.ikOverride,
      this.legOverride,
      this.collapseOrientation,
    );
    return this.cachedFrame;
  }

  render(
    compositor: DualBufferCompositor,
    options: SkeletonRenderOptions,
  ): void {
    renderSolvedSkeleton(compositor, this.cachedFrame, options);
  }

  renderGizmos(
    compositor: DualBufferCompositor,
    options?: GizmoRenderOptions,
  ): void {
    renderSkeletonGizmos(compositor, this.cachedFrame.sockets, options);
  }

  private recomputeFrame(): void {
    const spec = ARCHETYPE_SPECS[this.archetypeId];
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const breathAmp = this.collapseProgress <= 0.15 ? 1 : this.collapseProgress >= 0.45 ? 0 : 1 - (this.collapseProgress - 0.15) / 0.3;
    const targetPose =
      this.customTargetPose ??
      evaluateTargetPose(
        this.archetypeId,
        this.activePoseId,
        idleIdx,
        breathAmp,
      );
    const alpha = this.getBlendAlpha();
    this.currentJointPose =
      alpha >= 1
        ? targetPose
        : blendJointPoses(this.blendFromPose, targetPose, alpha, spec);
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      this.simTimeMs,
      this.airborneLiftPx,
      this.collapseProgress,
      this.ikOverride,
      this.legOverride,
      this.collapseOrientation,
    );
  }
}

export function renderSkeletonGizmos(
  compositor: DualBufferCompositor,
  sockets: SkeletonSockets,
  options?: GizmoRenderOptions,
): void {
  const showLabels = options?.showLabels ?? true;
  const showHurtbox = options?.showHurtbox ?? true;
  const ox = toPx(options?.offsetX ?? 0);
  const oy = toPx(options?.offsetY ?? 0);
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  if (showHurtbox) {
    const hb = sockets.hurtbox;
    const violet = hexToAbgr('#b35cff');
    const sx = toPxSpan(hb.x, hb.x + hb.width);
    const sy = toPxSpan(hb.y, hb.y + hb.height);
    compositor.strokeRect(sx.start + ox, sy.start + oy, Math.max(1, sx.size), Math.max(1, sy.size), violet);
  }

  const socketMarkers: readonly (readonly [string, SocketPoint, string, number])[] = [
    ['HD', sockets.head, '#f2c14e', -10],
    ['TR', sockets.torso, '#e9e2d0', 0],
    ['SL', sockets.shoulder_l, '#5cd68d', -8],
    ['SR', sockets.shoulder_r, '#3fd2e8', -8],
    ['HM', sockets.hand_main, '#d93b48', 7],
    ['HO', sockets.hand_off, '#d49a52', 7],
    ['MZ', sockets.muzzle, '#3fd2e8', -9],
    ['BH', sockets.back_holster, '#b35cff', -9],
    ['FT', sockets.feet, '#5cd68d', 6],
  ];

  const dirLenPx = toSize(5);
  for (let i = 0; i < socketMarkers.length; i += 1) {
    const entry = socketMarkers[i];
    if (!entry) continue;
    const [tag, pt, colorHex, labelDy] = entry;
    const sx = toPx(pt.x) + ox;
    const sy = toPx(pt.y) + oy;
    const col = hexToAbgr(colorHex);

    compositor.fillRect(sx - 2, sy - 2, 5, 5, ink);
    compositor.drawLine(sx - 2, sy, sx + 2, sy, col);
    compositor.drawLine(sx, sy - 2, sx, sy + 2, col);

    const tipX = sx + Math.cos(pt.angleRad) * dirLenPx;
    const tipY = sy + Math.sin(pt.angleRad) * dirLenPx;
    compositor.drawLine(sx, sy, tipX, tipY, col);

    if (showLabels) {
      compositor.drawPixelText(tag, sx, sy + labelDy, colorHex, {
        align: 'center',
        outlineHex: INK_CONTOUR_HEX,
        scale: 1,
      });
    }
  }
}
