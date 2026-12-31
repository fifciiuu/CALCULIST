import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { type ActionScript, getActionTotalDurationMs } from '../../core/timing/action_schema.ts';
import { getWeaponById } from '../../data/weapons.ts';
import { type WeaponAnimClip, compileResolvedActionTimeline } from '../render/anim_clip.ts';
import {
  type WeaponClipRegistry,
  type WeaponClipRegistrySlot,
  verdictToClipSlot,
} from '../render/clips/clip_registry.ts';
import { type HeresyVisualTier, isHeresyActive } from '../render/heresy_vfx.ts';
import type { GreatswordCrescentWaveVisual } from '../render/greatsword_heresy_fx.ts';
import type { EclipseWarpVisualState, startEclipseWarpPreview } from '../render/heresy_warp.ts';
import type { RenderPools } from '../render/pools.ts';
import { isRangedWeaponId } from '../render/ranged_renderer.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type SkeletonRig } from '../render/skeletons.ts';
import type { SpearHeresyFxVisual } from '../render/spear_heresy_fx.ts';
import { computeMeleeAimAngle } from '../render/weapon_renderer.ts';
import {
  AXE_HERESY_CLASH_DURATION_MS,
  AXE_HERESY_CLASH_START_MS,
  AXE_HERESY_COLOSSAL_STEP_IN_PX,
  AXE_HERESY_HIT2_BLAST_DESKTOP_PX,
  AXE_HERESY_HIT2_BLAST_PORTRAIT_PX,
  AXE_HERESY_HIT4_ABS_MS,
  AXE_HERESY_HOOK_CATCH_MS,
  AXE_HERESY_STEP_START_MS,
  AXE_HERESY_TUG_START_MS,
  AXE_HERESY_YANK_DURATION_MS,
  AXE_HERESY_YANK_HIT_MS,
  AXE_HERESY_YANK_PULL_PX,
  AXE_HERESY_YANK_SETTLE_MS,
  AxeHeresyRuntime,
  type AxeHeresyYankPlan,
  computeAxeHeresyHit2BlastDistancePx,
  computeAxeHeresyYankPlan,
  spawnAxeHeresyFloorCrushShockwave,
  spawnBootPlowFrictionSparks,
} from './axe_heresy_runtime.ts';
import type { DefenderCueVisualState, GlintEffectState, LanePreset, MeleeActionRequest, MeleeVerdict } from './battle_types.ts';
import {
  type FlinchTracker,
  type LiveActionState,
  createLiveActionState,
  getFinisherGlintDurationMs,
  getScriptForVerdict,
  isHitDodgedForAction,
  spawnAirPullParticle,
  stepCoiledBackHopReturn,
} from './choreographer_fx.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import type { DefenderSkidTracker } from './defender_recovery.ts';
import {
  GREATSWORD_HERESY_BOUNCE_TRAVEL_FRAC,
  GREATSWORD_HERESY_CATCH_FOOTING_MS,
  GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX,
  GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX,
  GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX,
  GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX,
  GREATSWORD_HERESY_SKIP_PEAK_DESKTOP_PX,
  GREATSWORD_HERESY_SKIP_PEAK_PORTRAIT_PX,
  GREATSWORD_HERESY_STANDOFF_GAP_DESKTOP_PX,
  GREATSWORD_HERESY_STANDOFF_GAP_PORTRAIT_PX,
  GREATSWORD_HERESY_WAVE_DURATION_MS,
  GreatswordHeresyRuntime,
  type GreatswordHeresySkidPlan,
  type GreatswordHeresySkipSample,
  computeGreatswordHeresySkidPlan,
  computeGreatswordHeresyStandoffX,
  sampleGreatswordHeresySkipSkid,
} from './greatsword_heresy_runtime.ts';
import {
  type ActiveSlashEntry,
  resolveActionDashX,
  resolveFinisherGlintAnchor,
  snapOffBladeLockedSlashEntries,
} from './equip_and_arcs.ts';
import { computeRangedAimAngle, resolveRangedDefaultDamageType } from './ranged_runner.ts';
import type { SecondaryMotionRuntime } from './secondary_motion_runtime.ts';
import {
  SPEAR_HERESY_APEX_HANG_SPLIT_U,
  SPEAR_HERESY_BURIAL_TAIL_MARGIN_DESKTOP_PX,
  SPEAR_HERESY_BURIAL_TAIL_MARGIN_PORTRAIT_PX,
  SPEAR_HERESY_CATCH_DIP_PEAK_PX,
  SPEAR_HERESY_HANG_MS,
  SPEAR_HERESY_PIN_DWELL_MS,
  SPEAR_HERESY_PIN_MAX_TREMOR_PX,
  SPEAR_HERESY_PIN_MAX_TREMOR_RAD,
  SPEAR_HERESY_PLOP_FALL_MS,
  SPEAR_HERESY_PLOP_GROUND_PAUSE_MS,
  SPEAR_HERESY_PLOP_RISE_MS,
  SPEAR_HERESY_SKID_DURATION_MS,
  SPEAR_HERESY_SKID_TARGET_DESKTOP_PX,
  SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX,
  type SpearHeresyHit3SkidPlan,
  type SpearHeresyPinGeometry,
  SpearHeresyRuntime,
  type StylizedJavelinFlightParams,
  type StylizedJavelinFlightSample,
  computeSpearHeresyHit3SkidPlan,
  computeSpearHeresyPinGeometry,
  createStylizedJavelinFlightSample,
  sampleSpearHeresyCatchDipPx,
  sampleStylizedJavelinFlight,
  solveStylizedJavelinFlightParams,
} from './spear_heresy_runtime.ts';
import {
  type CrossupLandingInput,
  type CrossupLandingResult,
  DESKTOP_CROSSUP_CLEARANCE_PX,
  DESKTOP_CROSSUP_MAX_X,
  type LiveWarpStepInput,
  type LiveWarpStepResult,
  PORTRAIT_CROSSUP_CLEARANCE_PX,
  PORTRAIT_CROSSUP_MAX_X,
  SwordWarpRuntime,
  computeCrossupLandingX,
  computeSafeForwardShoveMaxPx,
  computeShoveImpulseForTargetDistance,
  getCrossupBounds,
  triggerClipShoveIfPresent,
} from './sword_heresy_runtime.ts';

export {
  AXE_HERESY_CLASH_DURATION_MS,
  AXE_HERESY_CLASH_START_MS,
  AXE_HERESY_COLOSSAL_STEP_IN_PX,
  AXE_HERESY_HIT2_BLAST_DESKTOP_PX,
  AXE_HERESY_HIT2_BLAST_PORTRAIT_PX,
  AXE_HERESY_HIT4_ABS_MS,
  AXE_HERESY_HOOK_CATCH_MS,
  AXE_HERESY_STEP_START_MS,
  AXE_HERESY_TUG_START_MS,
  AXE_HERESY_YANK_DURATION_MS,
  AXE_HERESY_YANK_HIT_MS,
  AXE_HERESY_YANK_PULL_PX,
  AXE_HERESY_YANK_SETTLE_MS,
  type AxeHeresyYankPlan,
  type CrossupLandingInput,
  type CrossupLandingResult,
  DESKTOP_CROSSUP_CLEARANCE_PX,
  DESKTOP_CROSSUP_MAX_X,
  type LiveWarpStepInput,
  type LiveWarpStepResult,
  PORTRAIT_CROSSUP_CLEARANCE_PX,
  PORTRAIT_CROSSUP_MAX_X,
  computeAxeHeresyHit2BlastDistancePx,
  computeAxeHeresyYankPlan,
  computeCrossupLandingX,
  computeGreatswordHeresySkidPlan,
  computeGreatswordHeresyStandoffX,
  computeSafeForwardShoveMaxPx,
  computeShoveImpulseForTargetDistance,
  getCrossupBounds,
  GREATSWORD_HERESY_BOUNCE_TRAVEL_FRAC,
  GREATSWORD_HERESY_CATCH_FOOTING_MS,
  GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX,
  GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX,
  GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX,
  GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX,
  GREATSWORD_HERESY_SKIP_PEAK_DESKTOP_PX,
  GREATSWORD_HERESY_SKIP_PEAK_PORTRAIT_PX,
  GREATSWORD_HERESY_STANDOFF_GAP_DESKTOP_PX,
  GREATSWORD_HERESY_STANDOFF_GAP_PORTRAIT_PX,
  GREATSWORD_HERESY_WAVE_DURATION_MS,
  type GreatswordHeresySkidPlan,
  type GreatswordHeresySkipSample,
  sampleGreatswordHeresySkipSkid,
  spawnAxeHeresyFloorCrushShockwave,
  spawnBootPlowFrictionSparks,
  SPEAR_HERESY_APEX_HANG_SPLIT_U,
  SPEAR_HERESY_BURIAL_TAIL_MARGIN_DESKTOP_PX,
  SPEAR_HERESY_BURIAL_TAIL_MARGIN_PORTRAIT_PX,
  SPEAR_HERESY_CATCH_DIP_PEAK_PX,
  SPEAR_HERESY_HANG_MS,
  SPEAR_HERESY_PIN_DWELL_MS,
  SPEAR_HERESY_PIN_MAX_TREMOR_PX,
  SPEAR_HERESY_PIN_MAX_TREMOR_RAD,
  SPEAR_HERESY_PLOP_FALL_MS,
  SPEAR_HERESY_PLOP_GROUND_PAUSE_MS,
  SPEAR_HERESY_PLOP_RISE_MS,
  SPEAR_HERESY_SKID_DURATION_MS,
  SPEAR_HERESY_SKID_TARGET_DESKTOP_PX,
  SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX,
  type SpearHeresyHit3SkidPlan,
  type SpearHeresyPinGeometry,
  type StylizedJavelinFlightParams,
  type StylizedJavelinFlightSample,
  computeSpearHeresyHit3SkidPlan,
  computeSpearHeresyPinGeometry,
  createStylizedJavelinFlightSample,
  sampleSpearHeresyCatchDipPx,
  sampleStylizedJavelinFlight,
  solveStylizedJavelinFlightParams,
  triggerClipShoveIfPresent,
};

export interface ResolvedActionDispatch {
  readonly script: ActionScript;
  readonly clipSlot: WeaponClipRegistrySlot | null;
  readonly clip: WeaponAnimClip | null;
  readonly isBespokeHeresyCrit: boolean;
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
  readonly hasGroundedRetreat?: boolean | undefined;
  readonly warpReturnedHome: boolean;
  readonly recoveryStartX?: number | null | undefined;
  readonly attackerRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly idleIdx: number;
  readonly aimElevationRad: number;
  readonly onDispatchClipRecovery: (phase: 'follow_through' | 'backhop_air') => void;
  readonly onDispatchLegacyPhase: (phase: Parameters<Parameters<typeof stepCoiledBackHopReturn>[0]['setPhasePose']>[0], hi: number, ii: number, b: number) => void;
  readonly onGroundDust: (x: number, c: number, hex: string) => void;
}): { readonly setCameraIdle: boolean; readonly resetLegacySwing: boolean } {
  const { act } = input;
  if (input.hasReturnWarp || input.hasGroundedRetreat) {
    if (input.hasClip) input.onDispatchClipRecovery('follow_through');
    if (input.warpReturnedHome) act.heroReturnedHome = true;
    return { setCameraIdle: input.hasReturnWarp && input.warpReturnedHome, resetLegacySwing: false };
  }
  const recU = act.script.recoveryMs > 0 ? Math.min(1, (act.elapsedMs - input.activeEnd) / act.script.recoveryMs) : 1;
  const startX = input.recoveryStartX ?? act.dashX;
  const res = stepCoiledBackHopReturn({
    attackerRig: input.attackerRig, attackerHomeX: input.attackerHomeX, dashX: startX, dashMs: act.script.dashMs,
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
  private readonly swordWarp = new SwordWarpRuntime();
  private readonly axeHeresy = new AxeHeresyRuntime();
  private readonly greatswordHeresy = new GreatswordHeresyRuntime();
  private readonly spearHeresy = new SpearHeresyRuntime();

  reset(): void {
    this.swordWarp.reset();
    this.axeHeresy.reset();
    this.greatswordHeresy.reset();
    this.spearHeresy.reset();
  }

  getAttackerAlpha(): number { return this.swordWarp.getAttackerAlpha(); }
  setAttackerAlpha(alpha: number): void { this.swordWarp.setAttackerAlpha(alpha); }
  isPreviewRunning(): boolean { return this.swordWarp.isPreviewRunning(); }
  isAttackerWeaponHidden(): boolean { return this.spearHeresy.isAttackerWeaponHidden(); }
  getActiveCatchDipPx(): number { return this.spearHeresy.getActiveCatchDipPx(); }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null { return this.spearHeresy.getActiveDefenderCueVisual(); }
  getActiveWarpVisual(): EclipseWarpVisualState | null { return this.swordWarp.getActiveWarpVisual() ?? this.spearHeresy.getActiveWarpVisual(); }
  getActiveCrescentWave(): GreatswordCrescentWaveVisual | null { return this.greatswordHeresy.getActiveCrescentWave(); }
  getActiveSpearHeresyFx(): SpearHeresyFxVisual | null { return this.spearHeresy.getActiveSpearHeresyFx(); }
  hasReturnWarp(clip: WeaponAnimClip | null): boolean { return this.swordWarp.hasReturnWarp(clip); }
  hasGroundedRetreat(clip: WeaponAnimClip | null): boolean {
    return clip?.id === 'greatsword_heresy_crit' || clip?.id === 'spear_heresy_crit';
  }

  startPreview(input: Parameters<typeof startEclipseWarpPreview>[1], bodyW: number, bodyH: number): void {
    this.swordWarp.startPreview(input, bodyW, bodyH);
  }

  applyPreviewStep(
    simDtMs: number, attackerRig: SkeletonRig, secondaryMotion: SecondaryMotionRuntime,
  ): { readonly active: boolean; readonly rootX: number; readonly snappedToDest: boolean } | null {
    return this.swordWarp.applyPreviewStep(simDtMs, attackerRig, secondaryMotion);
  }

  onHitGate(input: {
    readonly clip: WeaponAnimClip | null;
    readonly hitIndex: number;
    readonly triggerLethalNow: boolean;
    readonly attackerHomeX: number;
    readonly dashX: number;
    readonly defenderHomeX: number;
    readonly lanePreset: LanePreset;
    readonly defenderRig: SkeletonRig;
    readonly defenderWeapon: WeaponId | null;
    readonly defenderCue: DefenderCueTracker;
    readonly defenderFlinch: FlinchTracker;
    readonly defenderSkid: DefenderSkidTracker;
    readonly idleIdx: number;
    readonly pools: RenderPools;
    readonly rng: SeededRng;
    readonly heresyTier: HeresyVisualTier;
  }): boolean {
    if (input.clip?.id === 'spear_heresy_crit') {
      return this.spearHeresy.onHitGate({
        clipId: input.clip.id,
        hitIndex: input.hitIndex,
        triggerLethalNow: input.triggerLethalNow,
        defenderHomeX: input.defenderHomeX,
        lanePreset: input.lanePreset,
        defenderRig: input.defenderRig,
        defenderWeapon: input.defenderWeapon,
        defenderCue: input.defenderCue,
        defenderFlinch: input.defenderFlinch,
        defenderSkid: input.defenderSkid,
        idleIdx: input.idleIdx,
        pools: input.pools,
        rng: input.rng,
        heresyTier: input.heresyTier,
      });
    }
    if (input.clip?.id === 'greatsword_heresy_crit') {
      return this.greatswordHeresy.onHitGate({
        clipId: input.clip.id,
        hitIndex: input.hitIndex,
        triggerLethalNow: input.triggerLethalNow,
        defenderHomeX: input.defenderHomeX,
        lanePreset: input.lanePreset,
        defenderRig: input.defenderRig,
        defenderWeapon: input.defenderWeapon,
        defenderCue: input.defenderCue,
        defenderFlinch: input.defenderFlinch,
        defenderSkid: input.defenderSkid,
        idleIdx: input.idleIdx,
        pools: input.pools,
        rng: input.rng,
        heresyTier: input.heresyTier,
      });
    }
    if (input.clip?.id === 'axe_heresy_crit') {
      return this.axeHeresy.onHitGate({
        clipId: input.clip.id,
        hitIndex: input.hitIndex,
        triggerLethalNow: input.triggerLethalNow,
        attackerHomeX: input.attackerHomeX,
        dashX: input.dashX,
        defenderHomeX: input.defenderHomeX,
        lanePreset: input.lanePreset,
        defenderRig: input.defenderRig,
        defenderWeapon: input.defenderWeapon,
        defenderSkid: input.defenderSkid,
        pools: input.pools,
        rng: input.rng,
        heresyTier: input.heresyTier,
      });
    }
    return triggerClipShoveIfPresent(
      input.clip,
      input.hitIndex,
      input.triggerLethalNow,
      input.defenderSkid,
      input.defenderRig,
      input.defenderHomeX,
      input.lanePreset,
      input.defenderWeapon,
    );
  }

  applyLiveActionWarp(input: {
    readonly act: LiveActionState;
    readonly attackerHomeX: number;
    readonly defenderHomeX: number;
    readonly simDtMs: number;
    readonly idleIdx: number;
    readonly pools: RenderPools;
    readonly rng: SeededRng;
    readonly attackerRig: SkeletonRig;
    readonly defenderRig: SkeletonRig;
    readonly defenderSkid: DefenderSkidTracker;
    readonly defenderWeapon: WeaponId | null;
    readonly secondaryMotion: SecondaryMotionRuntime;
    readonly lanePreset: LanePreset;
    readonly defaultHeresyTier: HeresyVisualTier;
    readonly onCameraShake: (ampPx: number, durationMs: number) => void;
    readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
  }): LiveWarpStepResult {
    const defSettledX = input.defenderSkid.active && input.defenderSkid.params && input.defenderSkid.params.direction > 0
      ? input.defenderSkid.startX + input.defenderSkid.params.totalDistancePx
      : input.defenderRig.getRootX();
    const atkHb = input.attackerRig.getSockets().hurtbox;
    const hTier = input.act.request.heresyTier ?? input.defaultHeresyTier;
    const res = this.swordWarp.stepLiveActionWarp({
      clip: input.act.resolvedClip, elapsedMs: input.act.elapsedMs, attackerHomeX: input.attackerHomeX, dashX: input.act.dashX,
      defenderX: input.defenderRig.getRootX(), defenderSettledX: defSettledX,
      defenderBodyHalfW: ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()].hurtboxHalfWidthPx,
      attackerBodyHalfW: ARCHETYPE_SPECS[input.attackerRig.getArchetypeId()].hurtboxHalfWidthPx,
      bodyWidthPx: atkHb.width, bodyHeightPx: atkHb.height, lanePreset: input.lanePreset,
      heresyTier: hTier,
    });
    if (res.overrideX !== null) {
      input.attackerRig.setRootX(res.overrideX);
      input.attackerRig.setFacing(res.facing);
      input.attackerRig.setAirborneLiftPx(0);
      input.attackerRig.setLegOverride(null);
      if (res.snappedToDest) input.secondaryMotion.snapFighterToRig(0, input.attackerRig);
      return res;
    }
    const spearRes = this.spearHeresy.stepLiveAction({
      clipId: input.act.resolvedClip?.id ?? null,
      elapsedMs: input.act.elapsedMs,
      simDtMs: input.simDtMs,
      attackerHomeX: input.attackerHomeX,
      dashX: input.act.dashX,
      defenderHomeX: input.defenderHomeX,
      lanePreset: input.lanePreset,
      attackerRig: input.attackerRig,
      defenderRig: input.defenderRig,
      defenderSkid: input.defenderSkid,
      defenderWeapon: input.defenderWeapon,
      idleIdx: input.idleIdx,
      pools: input.pools,
      rng: input.rng,
      heresyTier: hTier,
      onCameraShake: input.onCameraShake,
      onStartCollapse: input.onStartCollapse,
    });
    if (spearRes.overrideHeroX !== null) {
      res.overrideX = spearRes.overrideHeroX;
      res.recoveryStartX = spearRes.recoveryStartX;
      res.returnedHome = spearRes.returnedHome;
      return res;
    }
    const gsRes = this.greatswordHeresy.stepLiveAction({
      clipId: input.act.resolvedClip?.id ?? null,
      elapsedMs: input.act.elapsedMs,
      simDtMs: input.simDtMs,
      attackerHomeX: input.attackerHomeX,
      dashX: input.act.dashX,
      defenderHomeX: input.defenderHomeX,
      lanePreset: input.lanePreset,
      attackerRig: input.attackerRig,
      defenderRig: input.defenderRig,
      defenderSkid: input.defenderSkid,
      defenderWeapon: input.defenderWeapon,
      idleIdx: input.idleIdx,
      pools: input.pools,
      rng: input.rng,
      heresyTier: hTier,
      onCameraShake: input.onCameraShake,
      onStartCollapse: input.onStartCollapse,
    });
    if (gsRes.overrideHeroX !== null) {
      res.overrideX = gsRes.overrideHeroX;
      res.recoveryStartX = gsRes.recoveryStartX;
      res.returnedHome = gsRes.returnedHome;
      return res;
    }
    const axeRes = this.axeHeresy.stepLiveAction({
      clipId: input.act.resolvedClip?.id ?? null,
      elapsedMs: input.act.elapsedMs,
      simDtMs: input.simDtMs,
      attackerHomeX: input.attackerHomeX,
      dashX: input.act.dashX,
      defenderHomeX: input.defenderHomeX,
      lanePreset: input.lanePreset,
      attackerRig: input.attackerRig,
      defenderRig: input.defenderRig,
      defenderSkid: input.defenderSkid,
      idleIdx: input.idleIdx,
      pools: input.pools,
      rng: input.rng,
      heresyTier: hTier,
    });
    if (axeRes.overrideHeroX !== null) {
      res.overrideX = axeRes.overrideHeroX;
      res.recoveryStartX = axeRes.recoveryStartX;
      if (input.act.elapsedMs < input.act.script.windupMs + input.act.script.dashMs + input.act.script.activeMs) {
        input.attackerRig.setRootX(axeRes.overrideHeroX);
      }
    }
    return res;
  }
}
