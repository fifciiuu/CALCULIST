import type { WeaponId } from '../../../core/combat/combat_types.ts';
import {
  type AnatomyViolation,
  computeFollowThroughOvershootRad,
  computeWhipLagSampleMs,
} from '../../physics/anatomy_constraints.ts';
import { type WeaponAnimClip, sampleAnimClip } from '../anim_clip.ts';
import {
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateMeleeActionPose,
  evaluateMeleeStancePose,
} from '../melee_poses.ts';
import type { SkeletonRig } from '../skeletons.ts';
import { ASTRAL_ORB_BACKLASH_CLIP, ASTRAL_ORB_CLIP_SET } from './astral_orb_clips.ts';
import { ASTRAL_ORB_HERESY_CRIT_CLIP } from './astral_orb_heresy_clip.ts';
import { AXE_BACKLASH_CLIP, AXE_CLIP_SET } from './axe_clips.ts';
import { AXE_HERESY_CRIT_CLIP } from './axe_heresy_clip.ts';
import { BOW_BACKLASH_CLIP, BOW_CLIP_SET } from './bow_clips.ts';
import { BOW_HERESY_CRIT_CLIP } from './bow_heresy_clip.ts';
import { DAGGERS_BACKLASH_CLIP, DAGGERS_CLIP_SET } from './daggers_clips.ts';
import { DAGGERS_HERESY_CRIT_CLIP } from './daggers_heresy_clip.ts';
import {
  type ActionScriptId,
  type ScriptOverrideMap,
  VERDICT_CLIP_KEYS,
  type VerdictClipKey,
  resolveActionScriptId,
} from './clip_contracts.ts';
import {
  type ClipPlaybackResult,
  type ClipVerdictKind,
  type LegacyPhaseStyle,
  type VictoryClipPlaybackResult,
  applySampledClipToRig,
  defaultPerspectiveFor,
  isMeleeWeapon,
  resolveLegacyPhaseStyle,
  verdictToClipSlot,
} from './clip_playback.ts';
import { GAUNTLETS_BACKLASH_CLIP, GAUNTLETS_CLIP_SET } from './gauntlets_clips.ts';
import { GAUNTLETS_HERESY_CRIT_CLIP } from './gauntlets_heresy_clip.ts';
import { GREATSWORD_BACKLASH_CLIP, GREATSWORD_CLIP_SET } from './greatsword_clips.ts';
import { GREATSWORD_HERESY_CRIT_CLIP } from './greatsword_heresy_clip.ts';
import { MELEE_SURRENDER_CLIPS } from './melee_surrender_clips.ts';
import { RANGED_SURRENDER_CLIPS } from './ranged_surrender_clips.ts';
import { SPEAR_BACKLASH_CLIP, SPEAR_CLIP_SET } from './spear_clips.ts';
import { SPEAR_HERESY_CRIT_CLIP } from './spear_heresy_clip.ts';
import { SWORD_BACKLASH_CLIP, SWORD_CLIP_SET } from './sword_clips.ts';
import { SWORD_HERESY_CRIT_CLIP } from './sword_heresy_clip.ts';
import { TOME_BACKLASH_CLIP, TOME_CLIP_SET } from './tome_clips.ts';
import { TOME_HERESY_CRIT_CLIP } from './tome_heresy_clip.ts';
import { WAND_BACKLASH_CLIP, WAND_CLIP_SET } from './wand_clips.ts';
import { WAND_HERESY_CRIT_CLIP } from './wand_heresy_clip.ts';

export {
  type ClipPlaybackResult,
  type ClipVerdictKind,
  type LegacyPhaseStyle,
  type VictoryClipPlaybackResult,
  applySampledClipToRig,
  resolveLegacyPhaseStyle,
  verdictToClipSlot,
};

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
  'intro_breach',
] as const;

export const ALL_WEAPON_CLIP_SLOTS = ['idle', ...VERDICT_CLIP_KEYS] as const;

export type WeaponClipSlot = (typeof WEAPON_CLIP_SLOTS)[number];
export type WeaponClipRegistrySlot = (typeof ALL_WEAPON_CLIP_SLOTS)[number];
export type WeaponClipSet = Partial<Readonly<Record<WeaponClipRegistrySlot, WeaponAnimClip>>>;

export const LEGACY_VICTORY_FLOURISH_MS = 900;
export const MIN_REGISTERED_VICTORY_FLOURISH_MS = 1600;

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
  heresy_crit: SWORD_HERESY_CRIT_CLIP,
  surrender: MELEE_SURRENDER_CLIPS.sword,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('axe', {
  ...AXE_CLIP_SET,
  backlash: AXE_BACKLASH_CLIP,
  heresy_crit: AXE_HERESY_CRIT_CLIP,
  surrender: MELEE_SURRENDER_CLIPS.axe,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('greatsword', {
  ...GREATSWORD_CLIP_SET,
  backlash: GREATSWORD_BACKLASH_CLIP,
  heresy_crit: GREATSWORD_HERESY_CRIT_CLIP,
  surrender: MELEE_SURRENDER_CLIPS.greatsword,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('spear', {
  ...SPEAR_CLIP_SET,
  backlash: SPEAR_BACKLASH_CLIP,
  heresy_crit: SPEAR_HERESY_CRIT_CLIP,
  surrender: MELEE_SURRENDER_CLIPS.spear,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('gauntlets', {
  ...GAUNTLETS_CLIP_SET,
  backlash: GAUNTLETS_BACKLASH_CLIP,
  heresy_crit: GAUNTLETS_HERESY_CRIT_CLIP,
  surrender: MELEE_SURRENDER_CLIPS.gauntlets,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('wand', {
  ...WAND_CLIP_SET,
  backlash: WAND_BACKLASH_CLIP,
  heresy_crit: WAND_HERESY_CRIT_CLIP,
  surrender: RANGED_SURRENDER_CLIPS.wand,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('tome', {
  ...TOME_CLIP_SET,
  backlash: TOME_BACKLASH_CLIP,
  heresy_crit: TOME_HERESY_CRIT_CLIP,
  surrender: RANGED_SURRENDER_CLIPS.tome,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('bow', {
  ...BOW_CLIP_SET,
  backlash: BOW_BACKLASH_CLIP,
  heresy_crit: BOW_HERESY_CRIT_CLIP,
  surrender: RANGED_SURRENDER_CLIPS.bow,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('throwing_daggers', {
  ...DAGGERS_CLIP_SET,
  backlash: DAGGERS_BACKLASH_CLIP,
  heresy_crit: DAGGERS_HERESY_CRIT_CLIP,
  surrender: RANGED_SURRENDER_CLIPS.throwing_daggers,
});
DEFAULT_WEAPON_CLIP_REGISTRY.register('astral_orb', {
  ...ASTRAL_ORB_CLIP_SET,
  backlash: ASTRAL_ORB_BACKLASH_CLIP,
  heresy_crit: ASTRAL_ORB_HERESY_CRIT_CLIP,
  surrender: RANGED_SURRENDER_CLIPS.astral_orb,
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

export function applyWeaponIdlePlayback(
  rig: SkeletonRig,
  weaponId: WeaponId,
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
  const fallbackMelee: MeleeWeaponId = isMeleeWeapon(weaponId) ? weaponId : 'sword';
  rig.setIKOverride(null);
  rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), fallbackMelee, idleIdx), blendMs);
  return {
    usedClip: false,
    sample: null,
    perspectiveState: defaultPerspectiveFor(weaponId),
    weaponAngleRad: 0,
    trailActive: false,
    clampedToFloor: false,
  };
}

// C0-continuous whip-lag envelope ramping smoothly into/out of swingArc segments (zero phase-edge snaps)
function computeContinuousSwingLagWeight(
  clip: WeaponAnimClip,
  elapsedMs: number,
  phase: string,
  segProgress: number,
): number {
  if (phase !== 'swingArc') return 0;
  const keys = clip.keyframes;
  let segIdx = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const next = keys[i + 1];
    if (next && elapsedMs <= next.tMs) { segIdx = i; break; }
  }
  const prevIsSwing = segIdx > 0 && keys[segIdx - 1]?.phase === 'swingArc';
  const nextIsSwing = keys[segIdx + 1]?.phase === 'swingArc';
  const u = segProgress <= 0 ? 0 : segProgress >= 1 ? 1 : segProgress;
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  let env = 1;
  if (!prevIsSwing && !nextIsSwing) env = Math.sin(u * Math.PI);
  else if (!prevIsSwing) env = smooth(u);
  else if (!nextIsSwing) env = smooth(1 - u);
  return 0.28 * env;
}

// Infers constant follow-through swing sign from incoming segment velocity (zero sign flips across 0 rad)
function resolveFollowThroughOvershootDir(
  clip: WeaponAnimClip,
  elapsedMs: number,
  segProgress: number,
): number {
  const keys = clip.keyframes;
  let segIdx = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const next = keys[i + 1];
    if (next && elapsedMs <= next.tMs) { segIdx = i; break; }
  }
  const cur = keys[segIdx];
  const prev = segIdx > 0 ? keys[segIdx - 1] : undefined;
  const next = keys[segIdx + 1];
  if (!cur || !prev || cur.allowFloorContact === true) return 0;
  const inDelta = cur.weaponAngleRad - prev.weaponAngleRad;
  if (Math.abs(inDelta) < 0.08) return 0;
  const dir = inDelta > 0 ? 1 : -1;
  const outDelta = next ? next.weaponAngleRad - cur.weaponAngleRad : 0;
  const isReversing = outDelta * dir < -0.15;
  const cut = isReversing ? 0.38 : 0.65;
  const tailTaper = segProgress <= cut ? 1 : Math.max(0, 1 - (segProgress - cut) / (1 - cut));
  return dir * tailTaper * tailTaper * (3 - 2 * tailTaper);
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
  clipOverride?: WeaponAnimClip | null,
): ClipPlaybackResult {
  const clip = clipOverride !== undefined ? clipOverride : slot !== null ? registry.getClip(weaponId, slot) : null;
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
  const phaseWeight = computeContinuousSwingLagWeight(clip, elapsedMs, baseSample.phase, baseSample.segmentProgress);
  const laggedMs = computeWhipLagSampleMs(elapsedMs, weaponId, phaseWeight, whipLagScale);
  const activeWhipLagMs = Math.max(0, elapsedMs - laggedMs);
  const laggedSample = activeWhipLagMs > 0.01 ? sampleAnimClip(clip, laggedMs) : baseSample;
  const rawLagDelta = laggedSample.weaponAngleRad - baseSample.weaponAngleRad;
  const maxSafeLagRad = weaponId === 'sword' ? 0.1 : weaponId === 'axe' ? 0.14 : weaponId === 'greatsword' ? 0.12 : Math.PI;
  const clampedLagDelta =
    rawLagDelta < -maxSafeLagRad ? -maxSafeLagRad : rawLagDelta > maxSafeLagRad ? maxSafeLagRad : rawLagDelta;
  const finalSample =
    activeWhipLagMs > 0.01
      ? { ...baseSample, weaponAngleRad: baseSample.weaponAngleRad + clampedLagDelta }
      : baseSample;
  const segP = baseSample.segmentProgress;
  const postPeakMs = baseSample.phase === 'followThrough' ? segP * 140 : 0;
  const signedWeight =
    baseSample.phase === 'followThrough' ? resolveFollowThroughOvershootDir(clip, elapsedMs, segP) : 0;
  const swingSign: 1 | -1 = signedWeight < 0 ? -1 : 1;
  const effOvershootScale = weaponId === 'axe' && swingSign > 0 ? overshootScale * 0.42 : overshootScale;
  const overshootRad =
    signedWeight !== 0
      ? computeFollowThroughOvershootRad(postPeakMs, weaponId, swingSign, effOvershootScale) * Math.abs(signedWeight)
      : 0;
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
  weaponId: WeaponId,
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
  const fallbackMelee: MeleeWeaponId = isMeleeWeapon(weaponId) ? weaponId : 'sword';
  rig.setIKOverride(null);
  rig.setCustomPose(
    evaluateMeleeActionPose({
      archetypeId: rig.getArchetypeId(),
      weaponId: fallbackMelee,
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

export interface AttackerPhaseDispatchInput {
  readonly rig: SkeletonRig;
  readonly weaponId: WeaponId;
  readonly verdict: ClipVerdictKind;
  readonly clipSlot: WeaponClipRegistrySlot | null;
  readonly clipOverride?: WeaponAnimClip | null | undefined;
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
  const hasOverride = input.clipOverride !== undefined && input.clipOverride !== null;
  if (hasOverride || (input.clipSlot !== null && reg.hasClip(input.weaponId, input.clipSlot))) {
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
      input.clipOverride,
    );
    return { ...res, nextPoseKey: key };
  }

  const fallbackMelee: MeleeWeaponId = isMeleeWeapon(input.weaponId) ? input.weaponId : 'sword';
  const style = resolveLegacyPhaseStyle(
    fallbackMelee,
    input.verdict,
    input.phase,
    input.hitIndex,
    input.phaseProgress ?? 1,
  );
  if (input.lastPoseKey !== key || input.phase === 'idle') {
    input.rig.setIKOverride(null);
    if (input.verdict === 'Backlash') {
      const base = evaluateMeleeStancePose(input.rig.getArchetypeId(), fallbackMelee, input.idleIdx);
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
          weaponId: fallbackMelee,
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
  weaponId: WeaponId,
  simTimeMs: number,
  idleIdx: number,
  lastIdleFrameIdx: number,
  registry: WeaponClipRegistry = DEFAULT_WEAPON_CLIP_REGISTRY,
): ClipPlaybackResult | null {
  if (registry.hasClip(weaponId, 'idle')) {
    return applyWeaponIdlePlayback(rig, weaponId, simTimeMs, idleIdx, 0, registry);
  }
  const fallbackMelee: MeleeWeaponId = isMeleeWeapon(weaponId) ? weaponId : 'sword';
  if (idleIdx !== lastIdleFrameIdx && rig.getBlendAlpha() >= 1) {
    rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), fallbackMelee, idleIdx), 0);
  }
  return null;
}
