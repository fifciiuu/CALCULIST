import type { WeaponId } from '../../../core/combat/combat_types.ts';
import { getWeaponById } from '../../../data/weapons.ts';
import {
  type AnatomyViolation,
  computeFollowThroughOvershootRad,
  computeWhipLagSampleMs,
} from '../../physics/anatomy_constraints.ts';
import { SKELETON_ANATOMY_PROFILES } from '../../physics/physics_types.ts';
import {
  type SampledWeaponAnimClip,
  type WeaponAnimClip,
  sampleAnimClip,
} from '../anim_clip.ts';
import { solveWeaponGripHands } from '../ik_solver.ts';
import {
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateMeleeActionPose,
  evaluateMeleeStancePose,
} from '../melee_poses.ts';
import { ARCHETYPE_SPECS, type SkeletonRig } from '../skeletons.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import {
  type ActionScriptId,
  type ScriptOverrideMap,
  VERDICT_CLIP_KEYS,
  type VerdictClipKey,
  resolveActionScriptId,
} from './clip_contracts.ts';
import { AXE_BACKLASH_CLIP, AXE_CLIP_SET } from './axe_clips.ts';
import { GREATSWORD_BACKLASH_CLIP, GREATSWORD_CLIP_SET } from './greatsword_clips.ts';
import { SPEAR_BACKLASH_CLIP, SPEAR_CLIP_SET } from './spear_clips.ts';
import { SWORD_BACKLASH_CLIP, SWORD_CLIP_SET } from './sword_clips.ts';

export const WEAPON_CLIP_SLOTS = [
  'idle',
  'normal',
  'crit',
  'graze',
  'whiff',
  'victory_flourish',
] as const;

export const RESERVED_WEAPON_CLIP_SLOTS = [
  'heresy_normal',
  'heresy_crit',
  'intro_breach',
  'surrender',
] as const;

export const ALL_WEAPON_CLIP_SLOTS = ['idle', ...VERDICT_CLIP_KEYS] as const;

export type WeaponClipSlot = (typeof WEAPON_CLIP_SLOTS)[number];
export type WeaponClipRegistrySlot = (typeof ALL_WEAPON_CLIP_SLOTS)[number];
export type WeaponClipSet = Partial<Readonly<Record<WeaponClipRegistrySlot, WeaponAnimClip>>>;
export type ClipVerdictKind = 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';

export const LEGACY_VICTORY_FLOURISH_MS = 900;
export const MIN_REGISTERED_VICTORY_FLOURISH_MS = 1600;

export interface ClipPlaybackResult {
  readonly usedClip: boolean;
  readonly sample: SampledWeaponAnimClip | null;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly weaponAngleRad: number;
  readonly trailActive: boolean;
  readonly clampedToFloor: boolean;
  readonly violations?: readonly AnatomyViolation[] | undefined;
  readonly activeWhipLagMs?: number | undefined;
  readonly activeOvershootRad?: number | undefined;
}

export interface VictoryClipPlaybackResult extends ClipPlaybackResult {
  readonly durationMs: number;
}

export function verdictToClipSlot(verdict: ClipVerdictKind): WeaponClipRegistrySlot | null {
  if (verdict === 'Normal') return 'normal';
  if (verdict === 'Crit') return 'crit';
  if (verdict === 'Graze') return 'graze';
  if (verdict === 'Whiff') return 'whiff';
  if (verdict === 'Backlash') return 'backlash';
  return null;
}

export class WeaponClipRegistry {
  private readonly sets = new Map<WeaponId, Partial<Record<WeaponClipRegistrySlot, WeaponAnimClip>>>();
  private readonly clipsById = new Map<ActionScriptId, WeaponAnimClip>();

  register(weaponId: WeaponId, clips: WeaponClipSet): void {
    const existing = this.sets.get(weaponId) ?? {};
    const merged: Partial<Record<WeaponClipRegistrySlot, WeaponAnimClip>> = { ...existing };
    for (const slot of ALL_WEAPON_CLIP_SLOTS) {
      const clip = clips[slot];
      if (clip !== undefined) {
        merged[slot] = clip;
        this.clipsById.set(clip.id, clip);
      }
    }
    this.sets.set(weaponId, merged);
  }

  registerClipById(clip: WeaponAnimClip): void {
    this.clipsById.set(clip.id, clip);
  }

  unregister(weaponId: WeaponId): void {
    this.sets.delete(weaponId);
  }

  clear(): void {
    this.sets.clear();
    this.clipsById.clear();
  }

  getClip(weaponId: WeaponId, slot: WeaponClipRegistrySlot): WeaponAnimClip | null {
    return this.sets.get(weaponId)?.[slot] ?? null;
  }

  getClipById(scriptId: ActionScriptId): WeaponAnimClip | null {
    return this.clipsById.get(scriptId) ?? null;
  }

  getDefaultScriptIds(weaponId: WeaponId): ScriptOverrideMap {
    const entry = this.sets.get(weaponId);
    if (!entry) return {};
    const map: Partial<Record<VerdictClipKey, ActionScriptId>> = {};
    for (const key of VERDICT_CLIP_KEYS) {
      const clip = entry[key];
      if (clip) map[key] = clip.id;
    }
    return map;
  }

  resolveClipForKey(
    weaponId: WeaponId,
    key: VerdictClipKey,
    actorOverrides?: ScriptOverrideMap,
    skinOverrides?: ScriptOverrideMap,
  ): WeaponAnimClip | null {
    const scriptId = resolveActionScriptId({
      key,
      weaponDefaults: this.getDefaultScriptIds(weaponId),
      actorOverrides,
      skinOverrides,
    });
    if (scriptId !== null) {
      const byId = this.clipsById.get(scriptId);
      if (byId) return byId;
    }
    return this.getClip(weaponId, key);
  }

  getClipSet(weaponId: WeaponId): WeaponClipSet | null {
    const entry = this.sets.get(weaponId);
    return entry ? { ...entry } : null;
  }

  hasClip(weaponId: WeaponId, slot: WeaponClipRegistrySlot): boolean {
    return this.getClip(weaponId, slot) !== null;
  }

  listRegisteredWeapons(): readonly WeaponId[] {
    return [...this.sets.keys()];
  }

  getVictoryFlourishDurationMs(weaponId: WeaponId): number {
    const clip = this.getClip(weaponId, 'victory_flourish');
    if (!clip) return LEGACY_VICTORY_FLOURISH_MS;
    return Math.max(MIN_REGISTERED_VICTORY_FLOURISH_MS, clip.durationMs);
  }
}

export const DEFAULT_WEAPON_CLIP_REGISTRY = new WeaponClipRegistry();
DEFAULT_WEAPON_CLIP_REGISTRY.register('sword', {
  ...SWORD_CLIP_SET,
  backlash: SWORD_BACKLASH_CLIP,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('axe', {
  ...AXE_CLIP_SET,
  backlash: AXE_BACKLASH_CLIP,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('greatsword', {
  ...GREATSWORD_CLIP_SET,
  backlash: GREATSWORD_BACKLASH_CLIP,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('spear', {
  ...SPEAR_CLIP_SET,
  backlash: SPEAR_BACKLASH_CLIP,
});

export function registerWeaponClips(weaponId: WeaponId, clips: WeaponClipSet): void {
  DEFAULT_WEAPON_CLIP_REGISTRY.register(weaponId, clips);
}

export function unregisterWeaponClips(weaponId: WeaponId): void {
  DEFAULT_WEAPON_CLIP_REGISTRY.unregister(weaponId);
}

export function getWeaponClip(weaponId: WeaponId, slot: WeaponClipRegistrySlot): WeaponAnimClip | null {
  return DEFAULT_WEAPON_CLIP_REGISTRY.getClip(weaponId, slot);
}

export function hasWeaponClip(weaponId: WeaponId, slot: WeaponClipRegistrySlot): boolean {
  return DEFAULT_WEAPON_CLIP_REGISTRY.hasClip(weaponId, slot);
}

export function getVictoryFlourishDurationMs(weaponId: WeaponId): number {
  return DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs(weaponId);
}

function defaultPerspectiveFor(weaponId: WeaponId): WeaponPerspectiveState {
  return weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile';
}

function isMeleeWeapon(weaponId: WeaponId): weaponId is MeleeWeaponId {
  return weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets';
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
  const aimLiftY = weaponId === 'sword' && aimElevationRad < 0 ? aimElevationRad * 8 : 0;
  const spearAimRad =
    weaponId === 'spear' && sample.phase !== 'land' && sample.phase !== 'backHop'
      ? Math.max(-0.36, Math.min(0.06, aimElevationRad))
      : 0;
  const legPelvisSagY = spec.isFloating
    ? 0
    : Math.max(0, solved.pelvisLocalY - (-spec.pelvisHeightPx + sample.pelvisDropPx + extraPelvisSagPx));
  const rawPivotX = rootX + (sample.rootOffsetX + sample.weaponPivotLocalX * scaleY) * facing;
  const rawPivotY = floorY - rig.getAirborneLiftPx() + sample.weaponPivotLocalY * scaleY + extraPelvisSagPx + legPelvisSagY + aimLiftY;
  let weaponPivot = { x: rawPivotX, y: rawPivotY };
  if (Math.abs(spearAimRad) > 1e-4) {
    const shX = rootX + solved.frontArmLocal.shoulderX * facing;
    const shY = floorY - rig.getAirborneLiftPx() + solved.frontArmLocal.shoulderY;
    const lx = (rawPivotX - shX) * facing;
    const ly = rawPivotY - shY;
    const ca = Math.cos(spearAimRad);
    const sa = Math.sin(spearAimRad);
    weaponPivot = { x: shX + (lx * ca - ly * sa) * facing, y: shY + lx * sa + ly * ca };
  }
  const targetBladeAngle =
    (weaponId === 'sword'
      ? sample.weaponAngleRad + aimElevationRad
      : weaponId === 'spear'
        ? sample.weaponAngleRad + spearAimRad
        : sample.weaponAngleRad) + overshootRad;
  const bladeLengthPx =
    weaponId === 'sword' ? 28 : weaponId === 'axe' ? 25 : weaponId === 'greatsword' ? 38 : getWeaponById(weaponId).reachPx;

  const grip = solveWeaponGripHands({
    weaponPivot,
    weaponAngleRad: targetBladeAngle,
    gripMainDist: sample.gripMainDist,
    gripOffDist: sample.gripOffDist,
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
    outViolations,
    ikOptions: {
      allowOverheadReach: sample.allowOverheadReach,
      allowFullExtension: sample.allowFullExtension,
    },
  });

  rig.setIKOverride({
    weaponId,
    handMain: {
      worldX: grip.mainTargetWorld.x,
      worldY: grip.mainTargetWorld.y,
      allowOverheadReach: sample.allowOverheadReach,
      allowFullExtension: sample.allowFullExtension,
    },
    handOff: grip.offTargetWorld
      ? {
          worldX: grip.offTargetWorld.x,
          worldY: grip.offTargetWorld.y,
          allowOverheadReach: sample.allowOverheadReach,
          allowFullExtension: sample.allowFullExtension,
        }
      : null,
  });

  let resolvedAngleRad = grip.weaponAngleRad;
  if (weaponId === 'sword') {
    const solvedHand = rig.getSockets().hand_main;
    const localHandAngle = facing === 1 ? solvedHand.angleRad : Math.PI - solvedHand.angleRad;
    resolvedAngleRad = grip.weaponAngleRad - (localHandAngle - 0.55) - aimElevationRad;
  }

  return {
    usedClip: true,
    sample,
    perspectiveState: sample.perspectiveState,
    weaponAngleRad: resolvedAngleRad,
    trailActive: sample.trailActive,
    clampedToFloor: grip.clampedToFloor,
    violations: grip.violations,
    activeOvershootRad: overshootRad,
  };
}

export function applyWeaponIdlePlayback(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId,
  simTimeMs: number,
  idleIdx: number,
  blendMs: number,
  registry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
): ClipPlaybackResult {
  const clip = registry.getClip(weaponId, 'idle');
  if (clip) {
    const loopMs = clip.durationMs > 0 ? ((simTimeMs % clip.durationMs) + clip.durationMs) % clip.durationMs : 0;
    return applySampledClipToRig(rig, weaponId, sampleAnimClip(clip, loopMs), idleIdx, blendMs);
  }
  rig.setIKOverride(null);
  rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx), blendMs);
  return {
    usedClip: false,
    sample: null,
    perspectiveState: defaultPerspectiveFor(weaponId),
    weaponAngleRad: 0,
    trailActive: false,
    clampedToFloor: false,
  };
}

export function applyWeaponActionClipPlayback(
  rig: SkeletonRig,
  weaponId: WeaponId,
  slot: WeaponClipRegistrySlot | null,
  elapsedMs: number,
  idleIdx: number,
  blendMs: number,
  registry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
  aimElevationRad = 0,
  whipLagScale = 1,
  overshootScale = 1,
  outViolations?: AnatomyViolation[],
): ClipPlaybackResult {
  const clip = slot !== null ? registry.getClip(weaponId, slot) : null;
  if (!clip) {
    return {
      usedClip: false,
      sample: null,
      perspectiveState: defaultPerspectiveFor(weaponId),
      weaponAngleRad: 0,
      trailActive: false,
      clampedToFloor: false,
    };
  }
  const baseSample = sampleAnimClip(clip, elapsedMs);
  const phaseWeight = baseSample.phase === 'swingArc' ? 0.35 : 0;
  const laggedMs = computeWhipLagSampleMs(elapsedMs, weaponId, phaseWeight, whipLagScale);
  const activeWhipLagMs = Math.max(0, elapsedMs - laggedMs);
  const finalSample =
    activeWhipLagMs > 0.01
      ? { ...baseSample, weaponAngleRad: sampleAnimClip(clip, laggedMs).weaponAngleRad }
      : baseSample;
  const postPeakMs =
    baseSample.phase === 'followThrough' ? baseSample.segmentProgress * 120 : 0;
  const swingSign: 1 | -1 = baseSample.weaponAngleRad < 0 ? -1 : 1;
  const overshootRad = computeFollowThroughOvershootRad(
    postPeakMs,
    weaponId,
    swingSign,
    overshootScale,
  );
  const res = applySampledClipToRig(
    rig,
    weaponId,
    finalSample,
    idleIdx,
    blendMs,
    aimElevationRad,
    0,
    overshootRad,
    outViolations,
  );
  return { ...res, activeWhipLagMs, activeOvershootRad: overshootRad };
}

export function applyVictoryFlourishPlayback(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId,
  elapsedMs: number,
  idleIdx: number,
  blendMs: number,
  registry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
): VictoryClipPlaybackResult {
  const durationMs = registry.getVictoryFlourishDurationMs(weaponId);
  const clip = registry.getClip(weaponId, 'victory_flourish');
  if (clip) {
    const res = applySampledClipToRig(rig, weaponId, sampleAnimClip(clip, elapsedMs), idleIdx, blendMs);
    return { ...res, durationMs };
  }
  rig.setIKOverride(null);
  rig.setCustomPose(
    evaluateMeleeActionPose({
      archetypeId: rig.getArchetypeId(),
      weaponId,
      phase: 'victory_flourish',
      idleFrameIndex: idleIdx,
      isCrit: false,
      hitIndex: 0,
      aimElevationRad: 0,
    }),
    blendMs,
  );
  return {
    usedClip: false,
    sample: null,
    perspectiveState: defaultPerspectiveFor(weaponId),
    weaponAngleRad: weaponId === 'sword' ? -0.42 : 0,
    trailActive: false,
    clampedToFloor: false,
    durationMs,
  };
}

export interface LegacyPhaseStyle {
  readonly perspectiveState: WeaponPerspectiveState;
  readonly weaponAngleRad: number;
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
    return { perspectiveState: defaultPerspectiveFor(weaponId), weaponAngleRad: isTwoHandLocked ? 0 : -0.78 * phaseProgress };
  }
  if (phase === 'dash') {
    return { perspectiveState: defaultPerspectiveFor(weaponId), weaponAngleRad: isTwoHandLocked ? 0 : -0.62 };
  }
  if (phase === 'whiff') {
    const persp: WeaponPerspectiveState = weaponId === 'sword' ? 'horizontal_forehand' : defaultPerspectiveFor(weaponId);
    return { perspectiveState: persp, weaponAngleRad: 0.65 };
  }
  if (phase === 'glint') {
    const persp: WeaponPerspectiveState = weaponId === 'greatsword' || weaponId === 'axe' ? 'overhead_hoist' : defaultPerspectiveFor(weaponId);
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
            ? (verdict === 'Crit' && hitIndex === 1 ? 'horizontal_backhand' : 'horizontal_forehand')
            : weaponId === 'greatsword' && verdict === 'Normal'
              ? 'horizontal_forehand'
              : 'profile';
    const angle =
      isTwoHandLocked
        ? 0
        : weaponId === 'gauntlets'
          ? (verdict === 'Crit' && hitIndex === 3 ? -0.9 : 0)
          : weaponId === 'sword' && verdict === 'Crit' && hitIndex === 1
            ? -0.35
            : 0.62;
    return { perspectiveState: persp, weaponAngleRad: angle };
  }
  return { perspectiveState: defaultPerspectiveFor(weaponId), weaponAngleRad: 0 };
}

export interface AttackerPhaseDispatchInput {
  readonly rig: SkeletonRig;
  readonly weaponId: MeleeWeaponId;
  readonly verdict: ClipVerdictKind;
  readonly clipSlot: WeaponClipRegistrySlot | null;
  readonly elapsedMs: number;
  readonly phase: MeleePosePhase;
  readonly hitIndex: number;
  readonly idleIdx: number;
  readonly aimRad: number;
  readonly blendMs: number;
  readonly phaseProgress?: number | undefined;
  readonly lastPoseKey: string;
  readonly registry?: WeaponClipRegistry | undefined;
  readonly whipLagScale?: number | undefined;
  readonly overshootScale?: number | undefined;
  readonly outViolations?: AnatomyViolation[] | undefined;
}

export interface AttackerPhaseDispatchOutput extends ClipPlaybackResult {
  readonly nextPoseKey: string;
}

export function dispatchAttackerPhasePlayback(
  input: AttackerPhaseDispatchInput,
): AttackerPhaseDispatchOutput {
  const reg = input.registry ?? DEFAULT_WEAPON_CLIP_REGISTRY;
  const key = `${input.phase}:${input.hitIndex}`;
  if (input.clipSlot !== null && reg.hasClip(input.weaponId, input.clipSlot)) {
    const res = applyWeaponActionClipPlayback(
      input.rig,
      input.weaponId,
      input.clipSlot,
      input.elapsedMs,
      input.idleIdx,
      0,
      reg,
      input.aimRad,
      input.whipLagScale ?? 1,
      input.overshootScale ?? 1,
      input.outViolations,
    );
    return { ...res, nextPoseKey: key };
  }

  const style = resolveLegacyPhaseStyle(
    input.weaponId,
    input.verdict,
    input.phase,
    input.hitIndex,
    input.phaseProgress ?? 1,
  );
  if (input.lastPoseKey !== key || input.phase === 'idle') {
    input.rig.setIKOverride(null);
    if (input.verdict === 'Backlash') {
      const base = evaluateMeleeStancePose(input.rig.getArchetypeId(), input.weaponId, input.idleIdx);
      const raw =
        input.phase === 'backlash'
          ? {
              ...base,
              rootOffsetX: 0,
              pelvisDropPx: base.pelvisDropPx + 2.4,
              torsoLeanRad: -0.32,
              headNodRad: -0.26,
              frontShoulderRad: 0.28,
              frontElbowFlexRad: 1.64,
              backShoulderRad: 0.96,
              backElbowFlexRad: 1.48,
              clothSwayBias: 2.4,
            }
          : { ...base, rootOffsetX: 0 };
      input.rig.setCustomPose(raw, input.blendMs);
    } else {
      input.rig.setCustomPose(
        evaluateMeleeActionPose({
          archetypeId: input.rig.getArchetypeId(),
          weaponId: input.weaponId,
          phase: input.phase,
          idleFrameIndex: input.idleIdx,
          isCrit: input.verdict === 'Crit',
          hitIndex: input.hitIndex,
          aimElevationRad: input.aimRad,
        }),
        input.blendMs,
      );
    }
  }
  return {
    usedClip: false,
    sample: null,
    perspectiveState: style.perspectiveState,
    weaponAngleRad: style.weaponAngleRad,
    trailActive: false,
    clampedToFloor: false,
    nextPoseKey: key,
  };
}

export function stepIdleWeaponRig(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId,
  simTimeMs: number,
  idleIdx: number,
  lastIdleFrameIdx: number,
  registry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
): ClipPlaybackResult | null {
  if (registry.hasClip(weaponId, 'idle')) {
    return applyWeaponIdlePlayback(rig, weaponId, simTimeMs, idleIdx, 0, registry);
  }
  if (idleIdx !== lastIdleFrameIdx && rig.getBlendAlpha() >= 1) {
    rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx), 0);
  }
  return null;
}
