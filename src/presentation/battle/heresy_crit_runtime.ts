import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { type ActionScript, getActionTotalDurationMs } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import { getWeaponById } from '../../data/weapons.ts';
import {
  computeEffectiveSkidMu,
  computeTotalMassKg,
} from '../physics/kinematics_solver.ts';
import {
  BIOME_SURFACE_PROFILES,
  FORCE_TIER_BETA,
  HEROIC_GRAVITY_PX_S2,
  PUSH_MASS_EXPONENT,
  REFERENCE_MASS_KG,
  RUNWAY_EDGE_MARGIN_PX,
} from '../physics/physics_types.ts';
import { type ClipShoveCue, type ClipWarpCue, type WeaponAnimClip, compileResolvedActionTimeline } from '../render/anim_clip.ts';
import {
  PORTRAIT_LANE_LEFT_X,
  PORTRAIT_LANE_RIGHT_X,
} from '../render/clips/clip_contracts.ts';
import {
  type WeaponClipRegistry,
  type WeaponClipRegistrySlot,
  verdictToClipSlot,
} from '../render/clips/clip_registry.ts';
import { type HeresyVisualTier, isHeresyActive } from '../render/heresy_vfx.ts';
import {
  ECLIPSE_WARP_CROSSUP_MS,
  type EclipseWarpPreviewState,
  type EclipseWarpSample,
  type EclipseWarpVisualState,
  clearEclipseWarpPreview,
  createEclipseWarpPreview,
  createEclipseWarpSample,
  sampleEclipseWarpStrips,
  startEclipseWarpPreview,
  stepEclipseWarpPreview,
} from '../render/heresy_warp.ts';
import type { RenderPools } from '../render/pools.ts';
import { isRangedWeaponId } from '../render/ranged_renderer.ts';
import { ARCHETYPE_SPECS, type FacingDirection, type SkeletonRig } from '../render/skeletons.ts';
import { computeMeleeAimAngle } from '../render/weapon_renderer.ts';
import type { GlintEffectState, LanePreset, MeleeActionRequest, MeleeVerdict } from './battle_types.ts';
import {
  type LiveActionState,
  createLiveActionState,
  getFinisherGlintDurationMs,
  getScriptForVerdict,
  isHitDodgedForAction,
  spawnAirPullParticle,
  stepCoiledBackHopReturn,
} from './choreographer_fx.ts';
import { type DefenderSkidTracker, triggerDefenderCoulombSkid } from './defender_recovery.ts';
import {
  type ActiveSlashEntry,
  resolveActionDashX,
  resolveFinisherGlintAnchor,
  snapOffBladeLockedSlashEntries,
} from './equip_and_arcs.ts';
import { computeRangedAimAngle, resolveRangedDefaultDamageType } from './ranged_runner.ts';
import type { SecondaryMotionRuntime } from './secondary_motion_runtime.ts';

export const DESKTOP_CROSSUP_MAX_X = 452;
export const PORTRAIT_CROSSUP_MAX_X = 384;
export const DESKTOP_CROSSUP_CLEARANCE_PX = 14;
export const PORTRAIT_CROSSUP_CLEARANCE_PX = 12;

const HUMANOID_SWORD_REF_MASS_KG = computeTotalMassKg('Humanoid', 'medium', 'sword');
const STONE_MU_EFF = computeEffectiveSkidMu(BIOME_SURFACE_PROFILES.ashlar_stone.muKinetic);

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export interface ResolvedActionDispatch {
  readonly script: ActionScript;
  readonly clipSlot: WeaponClipRegistrySlot | null;
  readonly clip: WeaponAnimClip | null;
  readonly isBespokeHeresyCrit: boolean;
}

export interface CrossupLandingInput {
  readonly defenderX: number;
  readonly defenderBodyHalfW: number;
  readonly attackerBodyHalfW?: number | undefined;
  readonly lanePreset: LanePreset;
  readonly facing?: FacingDirection | undefined;
}

export interface CrossupLandingResult {
  readonly x: number;
  readonly clamped: boolean;
  readonly clearancePx: number;
  readonly maxX: number;
}

export interface LiveWarpStepInput {
  readonly clip: WeaponAnimClip | null;
  readonly elapsedMs: number;
  readonly attackerHomeX: number;
  readonly dashX: number;
  readonly defenderX: number;
  readonly defenderSettledX: number;
  readonly defenderBodyHalfW: number;
  readonly attackerBodyHalfW: number;
  readonly bodyWidthPx: number;
  readonly bodyHeightPx: number;
  readonly lanePreset: LanePreset;
  readonly heresyTier: HeresyVisualTier;
}

export interface LiveWarpStepResult {
  inWarp: boolean;
  overrideX: number | null;
  facing: FacingDirection;
  attackerAlpha: number;
  snappedToDest: boolean;
  inReturnWarp: boolean;
  returnedHome: boolean;
  visual: EclipseWarpVisualState | null;
}

export interface ActionGlintStepInput {
  readonly act: LiveActionState;
  readonly activeElapsed: number;
  readonly simDt: number;
  readonly isRanged: boolean;
  readonly hasClip: boolean;
  readonly attackerRig: SkeletonRig;
  readonly swingAngleRad: number;
  readonly aimRad: number;
  readonly heresyTier: HeresyVisualTier;
  readonly slashArcs: ActiveSlashEntry[];
  readonly pools: RenderPools;
  readonly rng: SeededRng;
  readonly onLegacyGlintPose: (lastHitIndex: number) => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function resolveActionScriptAndClip(
  weaponId: WeaponId,
  verdict: MeleeVerdict,
  heresyTier: HeresyVisualTier,
  clipRegistry: WeaponClipRegistry,
): ResolvedActionDispatch {
  if (verdict === 'Crit' && isHeresyActive(heresyTier)) {
    const heresyClip = clipRegistry.getClip(weaponId, 'heresy_crit');
    const heresyScript = getWeaponById(weaponId).heresyCritScript;
    if (heresyClip && heresyScript) {
      return {
        script: heresyScript,
        clipSlot: 'heresy_crit',
        clip: heresyClip,
        isBespokeHeresyCrit: true,
      };
    }
  }
  const slot = verdictToClipSlot(verdict);
  return {
    script: getScriptForVerdict(weaponId, verdict),
    clipSlot: slot,
    clip: slot !== null ? clipRegistry.getClip(weaponId, slot) : null,
    isBespokeHeresyCrit: false,
  };
}

export function buildLiveActionForRequest(input: {
  readonly request: MeleeActionRequest;
  readonly defaultHeresyTier: HeresyVisualTier;
  readonly clipRegistry: WeaponClipRegistry;
  readonly attackerHomeX: number;
  readonly defenderHomeX: number;
  readonly standoffDashX: number;
  readonly defenderRig: SkeletonRig;
}): { readonly liveAction: LiveActionState; readonly defenderMaxHp: number; readonly defenderHp: number; readonly dashX: number } {
  const hTier: HeresyVisualTier = input.request.heresyTier ?? input.defaultHeresyTier;
  const effReq: MeleeActionRequest = hTier !== 'none' && input.request.heresyTier === undefined ? { ...input.request, heresyTier: hTier } : input.request;
  const resolved = resolveActionScriptAndClip(effReq.weaponId, effReq.verdict, hTier, input.clipRegistry);
  const { script, clip } = compileResolvedActionTimeline(resolved.script, resolved.clip, (i) => isHitDodgedForAction(effReq, i));
  const damageType: DamageType = resolveRangedDefaultDamageType(effReq.weaponId, effReq.damageType);
  const defenderMaxHp = Math.max(1, effReq.targetMaxHp ?? 180);
  const defenderHp = Math.max(1, Math.min(defenderMaxHp, effReq.targetHp ?? defenderMaxHp));
  const defaultDmg = effReq.verdict === 'Crit' ? 68 : effReq.verdict === 'Graze' ? 14 : effReq.verdict === 'Backlash' ? 18 : 34;
  const rawDamage = effReq.forceLethal ? Math.max(defenderHp + 40, effReq.totalDamage ?? defaultDmg) : (effReq.totalDamage ?? defaultDmg);
  const dashX = resolveActionDashX(effReq.weaponId, effReq.verdict, script.dashMs, input.attackerHomeX, input.defenderHomeX, input.standoffDashX, input.defenderRig.getSockets().hurtbox.x, ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()].hurtboxHalfWidthPx);
  return {
    liveAction: createLiveActionState(effReq, script, resolved.clipSlot, clip, damageType, rawDamage, dashX, getActionTotalDurationMs(script)),
    defenderMaxHp,
    defenderHp,
    dashX,
  };
}

export function computeAttackerAimRad(
  weaponId: WeaponId,
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
): number {
  const atkS = attackerRig.getSockets();
  const defS = defenderRig.getSockets();
  const atkFacing = attackerRig.getFacing();
  return isRangedWeaponId(weaponId)
    ? computeRangedAimAngle(atkS.hand_main.x, atkS.hand_main.y, defS.hurtbox.centerX, defS.hurtbox.centerY, atkFacing)
    : computeMeleeAimAngle(atkS.hand_main.x, atkS.hand_main.y, defS.hurtbox.centerX, defS.hurtbox.centerY, atkFacing);
}

export function stepRecoveryOrWarpReturn(input: {
  readonly act: LiveActionState;
  readonly activeEnd: number;
  readonly hasClip: boolean;
  readonly hasReturnWarp: boolean;
  readonly warpReturnedHome: boolean;
  readonly attackerRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly idleIdx: number;
  readonly aimElevationRad: number;
  readonly onDispatchClipRecovery: (phase: 'follow_through' | 'backhop_air') => void;
  readonly onDispatchLegacyPhase: (phase: Parameters<Parameters<typeof stepCoiledBackHopReturn>[0]['setPhasePose']>[0], hi: number, ii: number, b: number) => void;
  readonly onGroundDust: (x: number, c: number, hex: string) => void;
}): { readonly setCameraIdle: boolean; readonly resetLegacySwing: boolean } {
  const { act } = input;
  if (input.hasReturnWarp) {
    if (input.hasClip) input.onDispatchClipRecovery('follow_through');
    if (input.warpReturnedHome) act.heroReturnedHome = true;
    return { setCameraIdle: input.warpReturnedHome, resetLegacySwing: false };
  }
  const recU = act.script.recoveryMs > 0 ? Math.min(1, (act.elapsedMs - input.activeEnd) / act.script.recoveryMs) : 1;
  const res = stepCoiledBackHopReturn({
    attackerRig: input.attackerRig, attackerHomeX: input.attackerHomeX, dashX: act.dashX, dashMs: act.script.dashMs,
    request: act.request, recU, idleIdx: input.idleIdx, aimElevationRad: input.aimElevationRad,
    pushOffDustFired: act.pushOffDustFired, landingDustFired: act.landingDustFired,
    setPhasePose: (p, hi, ii, b) => { if (!input.hasClip) input.onDispatchLegacyPhase(p, hi, ii, b); },
    onGroundDust: input.onGroundDust,
  });
  if (input.hasClip) input.onDispatchClipRecovery('backhop_air');
  act.pushOffDustFired = res.pushOffDustFired;
  act.landingDustFired = res.landingDustFired;
  if (res.heroReturnedHome) act.heroReturnedHome = true;
  return { setCameraIdle: false, resetLegacySwing: !input.hasClip };
}

export function getCrossupBounds(
  lanePreset: LanePreset,
  attackerBodyHalfW = 9,
): { readonly minX: number; readonly maxX: number; readonly clearancePx: number } {
  const halfW = Math.max(6, attackerBodyHalfW);
  if (lanePreset === 'portrait') {
    return {
      minX: PORTRAIT_LANE_LEFT_X + RUNWAY_EDGE_MARGIN_PX + halfW,
      maxX: Math.min(PORTRAIT_CROSSUP_MAX_X, PORTRAIT_LANE_RIGHT_X - RUNWAY_EDGE_MARGIN_PX),
      clearancePx: PORTRAIT_CROSSUP_CLEARANCE_PX,
    };
  }
  return {
    minX: RUNWAY_EDGE_MARGIN_PX + halfW,
    maxX: Math.min(DESKTOP_CROSSUP_MAX_X, LOGICAL_ARENA_WIDTH - RUNWAY_EDGE_MARGIN_PX - halfW),
    clearancePx: DESKTOP_CROSSUP_CLEARANCE_PX,
  };
}

// Computes safe cross-up landing X behind the pushed-back defender strictly clamped for Desktop 480x270 & Portrait 320x210
export function computeCrossupLandingX(input: CrossupLandingInput): CrossupLandingResult {
  const atkHalfW = Math.max(6, input.attackerBodyHalfW ?? 9);
  const defHalfW = Math.max(6, input.defenderBodyHalfW);
  const facing: FacingDirection = input.facing ?? 1;
  const { minX, maxX, clearancePx } = getCrossupBounds(input.lanePreset, atkHalfW);
  const rawX = input.defenderX + facing * (defHalfW + atkHalfW + clearancePx);
  const x = clamp(rawX, minX, maxX);
  return {
    x,
    clamped: Math.abs(x - rawX) > 1e-5,
    clearancePx,
    maxX,
  };
}

export function computeSafeForwardShoveMaxPx(input: {
  readonly defenderHomeX: number;
  readonly defenderBodyHalfW: number;
  readonly attackerBodyHalfW?: number | undefined;
  readonly lanePreset: LanePreset;
}): number {
  const atkHalfW = Math.max(6, input.attackerBodyHalfW ?? 9);
  const defHalfW = Math.max(6, input.defenderBodyHalfW);
  const { maxX, clearancePx } = getCrossupBounds(input.lanePreset, atkHalfW);
  const maxDefX = maxX - (defHalfW + atkHalfW + clearancePx);
  return Math.max(0, maxDefX - input.defenderHomeX);
}

export function computeShoveImpulseForTargetDistance(
  targetDistPx: number,
  massKg: number = HUMANOID_SWORD_REF_MASS_KG,
): number {
  const safeDist = Math.max(0, Number.isFinite(targetDistPx) ? targetDistPx : 0);
  if (safeDist <= 0.05) return 0;
  const vx = Math.sqrt(2 * STONE_MU_EFF * HEROIC_GRAVITY_PX_S2 * safeDist);
  return (vx * Math.pow(Math.max(1, massKg) / REFERENCE_MASS_KG, PUSH_MASS_EXPONENT)) / FORCE_TIER_BETA.crit;
}

export function triggerClipShoveIfPresent(
  clip: WeaponAnimClip | null,
  hitIndex: number,
  triggerLethalNow: boolean,
  skidTracker: DefenderSkidTracker,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  lanePreset: LanePreset,
  defenderWeapon: WeaponId | null,
): boolean {
  const cues = clip?.shoveCues;
  if (!cues || cues.length === 0) return false;
  let match: ClipShoveCue | null = null;
  for (let i = 0; i < cues.length; i += 1) {
    const c = cues[i];
    if (c && c.hitIndex === hitIndex) { match = c; break; }
  }
  if (!match) return false;
  if (triggerLethalNow) return true;

  const arch = defenderRig.getArchetypeId();
  const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
  const currentX = defenderRig.getRootX();

  if (match.direction === -1 && match.returnToHome) {
    const distToHome = Math.max(0, currentX - defenderHomeX);
    if (distToHome <= 0.5) {
      skidTracker.holdAtEnd = false;
      return true;
    }
    const defMassKg = computeTotalMassKg(arch, 'medium', defenderWeapon ?? undefined);
    const impulse = computeShoveImpulseForTargetDistance(distToHome, defMassKg) * 1.08;
    const boundX = defenderHomeX - defHalfW - RUNWAY_EDGE_MARGIN_PX;
    triggerDefenderCoulombSkid(skidTracker, defenderRig, defenderHomeX, lanePreset, defenderWeapon, impulse, {
      startX: currentX,
      boundX,
      direction: -1,
      holdAtEnd: false,
    });
    return true;
  }

  const rawTarget = lanePreset === 'portrait' ? match.portraitTargetPx : match.desktopTargetPx;
  const safeMax = match.reserveCrossupRoom
    ? computeSafeForwardShoveMaxPx({ defenderHomeX, defenderBodyHalfW: defHalfW, attackerBodyHalfW: 9, lanePreset })
    : Math.max(rawTarget, 48);
  const maxAllowed = Math.max(0, Math.min(safeMax, rawTarget * 1.12));
  const impulse = computeShoveImpulseForTargetDistance(rawTarget, HUMANOID_SWORD_REF_MASS_KG);
  const boundX = currentX + maxAllowed + defHalfW + RUNWAY_EDGE_MARGIN_PX;
  triggerDefenderCoulombSkid(skidTracker, defenderRig, defenderHomeX, lanePreset, defenderWeapon, impulse, {
    startX: currentX,
    boundX,
    direction: match.direction,
    holdAtEnd: match.holdAfterSkid === true,
  });
  return true;
}

export function stepActionGlintAndAirPull(input: ActionGlintStepInput): GlintEffectState | null {
  const { act, activeElapsed, simDt, isRanged, hasClip } = input;
  const { script, request } = act;
  if (isRanged || request.verdict !== 'Crit') return null;

  const windows = act.resolvedClip?.glintWindows;
  if (windows && windows.length > 0) {
    for (let i = 0; i < windows.length; i += 1) {
      const w = windows[i];
      if (!w || act.elapsedMs < w.startMs || act.elapsedMs >= w.endMs) continue;
      snapOffBladeLockedSlashEntries(input.slashArcs, input.pools, input.rng);
      const g = resolveFinisherGlintAnchor(input.attackerRig, request.weaponId, input.swingAngleRad, input.aimRad);
      const interval = Math.max(24, w.airPullIntervalMs ?? 42);
      act.airPullAccumMs += simDt;
      while (act.airPullAccumMs >= interval) {
        act.airPullAccumMs -= interval;
        spawnAirPullParticle(input.pools, input.rng, g.x, g.y, input.heresyTier);
      }
      return { x: g.x, y: g.y, progress: (act.elapsedMs - w.startMs) / Math.max(1, w.endMs - w.startMs) };
    }
    return null;
  }

  if (script.hits.length < 2) return null;
  const lastIdx = script.hits.length - 1;
  const finalHit = script.hits[lastIdx];
  const minGlintStart = Math.max(0, (script.hits[lastIdx - 1]?.t ?? -40) + 40);
  const glintStart = finalHit ? Math.max(minGlintStart, finalHit.t - getFinisherGlintDurationMs(request.weaponId)) : 0;
  if (finalHit && activeElapsed >= glintStart && activeElapsed < finalHit.t) {
    snapOffBladeLockedSlashEntries(input.slashArcs, input.pools, input.rng);
    if (!hasClip) input.onLegacyGlintPose(lastIdx);
    const g = resolveFinisherGlintAnchor(input.attackerRig, request.weaponId, input.swingAngleRad, input.aimRad);
    act.airPullAccumMs += simDt;
    while (act.airPullAccumMs >= 42) {
      act.airPullAccumMs -= 42;
      spawnAirPullParticle(input.pools, input.rng, g.x, g.y, input.heresyTier);
    }
    return { x: g.x, y: g.y, progress: (activeElapsed - glintStart) / Math.max(1, finalHit.t - glintStart) };
  }
  return null;
}

export class HeresyCritRuntime {
  private readonly preview: EclipseWarpPreviewState = createEclipseWarpPreview();
  private readonly sampleScratch: EclipseWarpSample = createEclipseWarpSample();
  private readonly visualScratch: Mutable<EclipseWarpVisualState> = {
    active: false, kind: 'crossup', phase: 'inactive', progress: 0, elapsedMs: 0, durationMs: ECLIPSE_WARP_CROSSUP_MS,
    originX: 0, originY: ARENA_FLOOR_Y, destX: 0, destY: ARENA_FLOOR_Y, bodyWidthPx: 16, bodyHeightPx: 40,
    facing: 1, tier: 'heresy', seed: 0xec11, fighterAlpha: 1, isShredded: false, threadVisible: false,
  };
  private readonly stepScratch: LiveWarpStepResult = {
    inWarp: false, overrideX: null, facing: 1, attackerAlpha: 1,
    snappedToDest: false, inReturnWarp: false, returnedHome: false, visual: null,
  };

  private crossupLockedX: number | null = null;
  private snappedWarpMask = 0;
  private previewWasAtDest = false;
  private attackerAlpha = 1;
  private liveWarpVisualActive = false;

  reset(): void {
    clearEclipseWarpPreview(this.preview);
    this.crossupLockedX = null;
    this.snappedWarpMask = 0;
    this.previewWasAtDest = false;
    this.attackerAlpha = 1;
    this.liveWarpVisualActive = false;
    this.visualScratch.active = false;
  }

  getAttackerAlpha(): number { return this.attackerAlpha; }
  setAttackerAlpha(alpha: number): void { this.attackerAlpha = alpha; }
  isPreviewRunning(): boolean { return this.preview.active; }

  getActiveWarpVisual(): EclipseWarpVisualState | null {
    if (this.liveWarpVisualActive && this.visualScratch.active) return this.visualScratch;
    return this.preview.visual;
  }

  startPreview(input: Parameters<typeof startEclipseWarpPreview>[1], bodyW: number, bodyH: number): void {
    this.liveWarpVisualActive = false;
    this.visualScratch.active = false;
    this.previewWasAtDest = false;
    startEclipseWarpPreview(this.preview, input);
    const first = stepEclipseWarpPreview(this.preview, 0, bodyW, bodyH);
    if (first) this.attackerAlpha = first.fighterAlpha;
  }

  stepPreview(
    simDtMs: number, bodyW: number, bodyH: number,
  ): { readonly active: boolean; readonly rootX: number; readonly facing: FacingDirection; readonly fighterAlpha: number; readonly snappedToDest: boolean } | null {
    if (!this.preview.active) return null;
    const prevFacing = this.preview.visual?.facing ?? 1;
    const res = stepEclipseWarpPreview(this.preview, simDtMs, bodyW, bodyH);
    if (!res) return null;
    this.attackerAlpha = res.fighterAlpha;
    const atDestNow = res.active && ((this.preview.visual === null && res.facing === -1) || (this.preview.visual !== null && this.preview.visual.progress >= 0.5));
    const snapped = (atDestNow && !this.previewWasAtDest) || (res.facing !== prevFacing && this.preview.visual !== null && this.preview.visual.progress >= 0.5 && !this.previewWasAtDest);
    this.previewWasAtDest = atDestNow;
    return { active: res.active, rootX: res.rootX, facing: res.facing, fighterAlpha: res.fighterAlpha, snappedToDest: snapped };
  }

  applyPreviewStep(
    simDtMs: number, attackerRig: SkeletonRig, secondaryMotion: SecondaryMotionRuntime,
  ): { readonly active: boolean; readonly rootX: number; readonly snappedToDest: boolean } | null {
    if (!this.preview.active) return null;
    const hb = attackerRig.getSockets().hurtbox;
    const wRes = this.stepPreview(simDtMs, hb.width, hb.height);
    if (!wRes) return null;
    attackerRig.setRootX(wRes.rootX);
    attackerRig.setFacing(wRes.facing);
    if (wRes.snappedToDest) secondaryMotion.snapFighterToRig(0, attackerRig);
    return { active: wRes.active, rootX: wRes.rootX, snappedToDest: wRes.snappedToDest };
  }

  applyLiveActionWarp(input: {
    readonly act: LiveActionState;
    readonly attackerHomeX: number;
    readonly attackerRig: SkeletonRig;
    readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker;
    readonly secondaryMotion: SecondaryMotionRuntime;
    readonly lanePreset: LanePreset;
    readonly defaultHeresyTier: HeresyVisualTier;
  }): LiveWarpStepResult {
    const defSettledX = input.defenderSkid.active && input.defenderSkid.params && input.defenderSkid.params.direction > 0
      ? input.defenderSkid.startX + input.defenderSkid.params.totalDistancePx
      : input.defenderRig.getRootX();
    const atkHb = input.attackerRig.getSockets().hurtbox;
    const res = this.stepLiveActionWarp({
      clip: input.act.resolvedClip, elapsedMs: input.act.elapsedMs, attackerHomeX: input.attackerHomeX, dashX: input.act.dashX,
      defenderX: input.defenderRig.getRootX(), defenderSettledX: defSettledX,
      defenderBodyHalfW: ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()].hurtboxHalfWidthPx,
      attackerBodyHalfW: ARCHETYPE_SPECS[input.attackerRig.getArchetypeId()].hurtboxHalfWidthPx,
      bodyWidthPx: atkHb.width, bodyHeightPx: atkHb.height, lanePreset: input.lanePreset,
      heresyTier: input.act.request.heresyTier ?? input.defaultHeresyTier,
    });
    if (res.overrideX !== null) {
      input.attackerRig.setRootX(res.overrideX);
      input.attackerRig.setFacing(res.facing);
      input.attackerRig.setAirborneLiftPx(0);
      input.attackerRig.setLegOverride(null);
      if (res.snappedToDest) input.secondaryMotion.snapFighterToRig(0, input.attackerRig);
    }
    return res;
  }

  hasReturnWarp(clip: WeaponAnimClip | null): boolean {
    const cues = clip?.warpCues;
    if (!cues) return false;
    for (let i = 0; i < cues.length; i += 1) {
      if (cues[i]?.kind === 'return') return true;
    }
    return false;
  }

  private resolveTargetX(
    target: ClipWarpCue['fromTarget'],
    input: LiveWarpStepInput,
  ): number {
    if (target === 'home') return input.attackerHomeX;
    if (target === 'dash') return input.dashX;
    if (this.crossupLockedX === null) {
      const refDefX = Math.max(input.defenderX, input.defenderSettledX);
      this.crossupLockedX = computeCrossupLandingX({
        defenderX: refDefX,
        defenderBodyHalfW: input.defenderBodyHalfW,
        attackerBodyHalfW: input.attackerBodyHalfW,
        lanePreset: input.lanePreset,
        facing: 1,
      }).x;
    }
    return this.crossupLockedX;
  }

  stepLiveActionWarp(input: LiveWarpStepInput): LiveWarpStepResult {
    const out = this.stepScratch;
    out.inWarp = false;
    out.overrideX = null;
    out.facing = 1;
    out.attackerAlpha = 1;
    out.snappedToDest = false;
    out.inReturnWarp = false;
    out.returnedHome = false;
    out.visual = null;
    this.liveWarpVisualActive = false;
    this.visualScratch.active = false;

    const cues = input.clip?.warpCues;
    if (!cues || cues.length === 0) {
      this.attackerAlpha = 1;
      return out;
    }

    const t = input.elapsedMs;
    const tier: HeresyVisualTier = isHeresyActive(input.heresyTier) ? input.heresyTier : 'heresy';

    let lastFinishedIdx = -1;
    for (let i = 0; i < cues.length; i += 1) {
      const cue = cues[i];
      if (!cue) continue;
      const cueEnd = cue.startMs + cue.durationMs;
      const mask = 1 << i;

      if (t >= cue.startMs && t < cueEnd) {
        const fromX = this.resolveTargetX(cue.fromTarget, input);
        const toX = this.resolveTargetX(cue.toTarget, input);
        const localMs = t - cue.startMs;
        const sample = sampleEclipseWarpStrips(
          {
            kind: cue.kind,
            elapsedMs: localMs,
            durationMs: cue.durationMs,
            originX: fromX,
            originY: ARENA_FLOOR_Y,
            destX: toX,
            destY: ARENA_FLOOR_Y,
            bodyWidthPx: input.bodyWidthPx,
            bodyHeightPx: input.bodyHeightPx,
            facing: cue.fromFacing,
            tier,
            seed: cue.seed,
          },
          this.sampleScratch,
        );

        const vs = this.visualScratch;
        vs.active = sample.active; vs.kind = cue.kind; vs.phase = sample.phase;
        vs.progress = sample.progress; vs.elapsedMs = localMs; vs.durationMs = sample.durationMs;
        vs.originX = fromX; vs.originY = ARENA_FLOOR_Y; vs.destX = toX; vs.destY = ARENA_FLOOR_Y;
        vs.bodyWidthPx = input.bodyWidthPx; vs.bodyHeightPx = input.bodyHeightPx;
        vs.facing = cue.fromFacing; vs.tier = tier; vs.seed = cue.seed;
        vs.fighterAlpha = sample.fighterAlpha; vs.isShredded = sample.isShredded; vs.threadVisible = false;

        this.liveWarpVisualActive = sample.active;
        this.attackerAlpha = sample.fighterAlpha;
        const atDest = sample.atDestination;
        let snapped = false;
        if (atDest && (this.snappedWarpMask & mask) === 0) {
          this.snappedWarpMask |= mask;
          snapped = true;
        }
        out.inWarp = true;
        out.overrideX = atDest ? toX : fromX;
        out.facing = atDest ? cue.toFacing : cue.fromFacing;
        out.attackerAlpha = sample.fighterAlpha;
        out.snappedToDest = snapped;
        out.inReturnWarp = cue.kind === 'return';
        out.returnedHome = cue.kind === 'return' && atDest;
        out.visual = sample.active ? vs : null;
        return out;
      }

      if (t >= cueEnd) {
        lastFinishedIdx = i;
      }
    }

    if (lastFinishedIdx >= 0) {
      const doneCue = cues[lastFinishedIdx]!;
      const destX = this.resolveTargetX(doneCue.toTarget, input);
      const mask = 1 << lastFinishedIdx;
      let snapped = false;
      if ((this.snappedWarpMask & mask) === 0) {
        this.snappedWarpMask |= mask;
        snapped = true;
      }
      out.overrideX = destX;
      out.facing = doneCue.toFacing;
      out.attackerAlpha = 1;
      out.snappedToDest = snapped;
      out.returnedHome = doneCue.kind === 'return';
    }
    this.attackerAlpha = 1;
    return out;
  }
}
