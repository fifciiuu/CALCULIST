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
import type { AstralOrbHeresyFxVisual } from '../render/astral_orb_heresy_fx.ts';
import type { BowHeresyFxVisual } from '../render/bow_heresy_fx.ts';
import type { DaggersHeresyFxVisual } from '../render/daggers_heresy_fx.ts';
import type { GauntletsHeresyFxVisual } from '../render/gauntlets_heresy_fx.ts';
import type { GreatswordCrescentWaveVisual } from '../render/greatsword_heresy_fx.ts';
import { type HeresyVisualTier, isHeresyActive } from '../render/heresy_vfx.ts';
import type { EclipseWarpVisualState, startEclipseWarpPreview } from '../render/heresy_warp.ts';
import type { RenderPools } from '../render/pools.ts';
import { isRangedWeaponId } from '../render/ranged_renderer.ts';
import { ARCHETYPE_SPECS, type CollapseOrientation, type SkeletonRig } from '../render/skeletons.ts';
import type { SpearHeresyFxVisual } from '../render/spear_heresy_fx.ts';
import type { TomeHeresyFxVisual } from '../render/tome_heresy_fx.ts';
import type { WandHeresyFxVisual } from '../render/wand_heresy_fx.ts';
import { computeMeleeAimAngle } from '../render/weapon_renderer.ts';
import { AstralOrbHeresyRuntime } from './astral_orb_heresy_runtime.ts';
import { AxeHeresyRuntime } from './axe_heresy_runtime.ts';
import { BowHeresyRuntime } from './bow_heresy_runtime.ts';
import { DaggersHeresyRuntime } from './daggers_heresy_runtime.ts';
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
  type ActiveSlashEntry,
  resolveActionDashX,
  resolveFinisherGlintAnchor,
  snapOffBladeLockedSlashEntries,
} from './equip_and_arcs.ts';
import { GauntletsHeresyRuntime } from './gauntlets_heresy_runtime.ts';
import { GreatswordHeresyRuntime } from './greatsword_heresy_runtime.ts';
import { computeRangedAimAngle, resolveRangedDefaultDamageType } from './ranged_runner.ts';
import type { SecondaryMotionRuntime } from './secondary_motion_runtime.ts';
import { SpearHeresyRuntime } from './spear_heresy_runtime.ts';
import {
  type LiveWarpStepResult,
  SwordWarpRuntime,
  triggerClipShoveIfPresent,
} from './sword_heresy_runtime.ts';
import { TomeHeresyRuntime } from './tome_heresy_runtime.ts';
import { WandHeresyRuntime } from './wand_heresy_runtime.ts';

export * from './axe_heresy_runtime.ts';
export * from './gauntlets_heresy_runtime.ts';
export * from './greatsword_heresy_runtime.ts';
export * from './spear_heresy_runtime.ts';
export * from './sword_heresy_runtime.ts';
export {
  ASTRAL_ORB_HERESY_BOUNCE_TRAVEL_FRAC, ASTRAL_ORB_HERESY_CATCH_FOOTING_MS,
  ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX, ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX, ASTRAL_ORB_HERESY_LEVITATE_PX,
  ASTRAL_ORB_HERESY_SKID_TARGET_DESKTOP_PX, ASTRAL_ORB_HERESY_SKID_TARGET_PORTRAIT_PX,
  ASTRAL_ORB_HERESY_SKIP_PEAK_DESKTOP_PX, ASTRAL_ORB_HERESY_SKIP_PEAK_PORTRAIT_PX,
  AstralOrbHeresyRuntime, computeAstralOrbHeresyDefenderSkidPlan, computeAstralOrbHeresySingularityPlan,
  sampleAstralOrbHeresyEnvLight, sampleAstralOrbHeresySkipSkid,
  type AstralOrbHeresyDefenderSkidPlan, type AstralOrbHeresyEnvLightSample, type AstralOrbHeresyHitGateInput,
  type AstralOrbHeresySingularityPlan, type AstralOrbHeresyStepInput, type AstralOrbHeresyStepResult,
} from './astral_orb_heresy_runtime.ts';
export {
  DAGGERS_HERESY_BOUNCE_TRAVEL_FRAC, DAGGERS_HERESY_CATCH_FOOTING_MS, DAGGERS_HERESY_DETONATION_DURATION_MS,
  DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX, DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX, DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX,
  DAGGERS_HERESY_SKIP_PEAK_DESKTOP_PX, DAGGERS_HERESY_SKIP_PEAK_PORTRAIT_PX,
  DaggersHeresyRuntime, computeDaggersHeresyDefenderSkidPlan, sampleDaggersHeresySkipSkid,
  type DaggersHeresyDefenderSkidPlan, type DaggersHeresyHitGateInput, type DaggersHeresyStepInput, type DaggersHeresyStepResult,
} from './daggers_heresy_runtime.ts';
export {
  BOW_HERESY_BLAST_DURATION_MS, BOW_HERESY_BOUNCE_TRAVEL_FRAC, BOW_HERESY_CATCH_FOOTING_MS,
  BOW_HERESY_CRATER_DURATION_MS, BOW_HERESY_HIT2_SNAP_DESKTOP_PX, BOW_HERESY_HIT2_SNAP_PORTRAIT_PX,
  BOW_HERESY_HOVER_LIFT_DESKTOP_PX, BOW_HERESY_HOVER_LIFT_PORTRAIT_PX,
  BOW_HERESY_RAIN_PUSH_DESKTOP_PX, BOW_HERESY_RAIN_PUSH_PORTRAIT_PX,
  BOW_HERESY_SKID_TARGET_DESKTOP_PX, BOW_HERESY_SKID_TARGET_PORTRAIT_PX,
  BOW_HERESY_SKIP_PEAK_DESKTOP_PX, BOW_HERESY_SKIP_PEAK_PORTRAIT_PX,
  BowHeresyRuntime, computeBowHeresyDefenderSkidPlan, computeBowHeresyHoverPlan,
  computeBowHeresyRainWaveSchedule, sampleBowHeresyLeapProgress, sampleBowHeresyNukeCurve,
  sampleBowHeresySkipSkid,
  type BowHeresyDefenderSkidPlan, type BowHeresyHitGateInput, type BowHeresyHoverPlan,
  type BowHeresyNukeCurveSample, type BowHeresyRainWaveEntry, type BowHeresyStepInput, type BowHeresyStepResult,
} from './bow_heresy_runtime.ts';
export {
  TOME_HERESY_BOUNCE_TRAVEL_FRAC, TOME_HERESY_CATCH_FOOTING_MS, TOME_HERESY_CRUSH_HOLD_MS,
  TOME_HERESY_HOIST_DESKTOP_PX, TOME_HERESY_HOIST_PORTRAIT_PX, TOME_HERESY_SKID_TARGET_DESKTOP_PX,
  TOME_HERESY_SKID_TARGET_PORTRAIT_PX, TOME_HERESY_SKIP_PEAK_DESKTOP_PX, TOME_HERESY_SKIP_PEAK_PORTRAIT_PX,
  TomeHeresyRuntime, computeTomeHeresyDefenderSkidPlan, computeTomeHeresyTriangleCage,
  sampleTomeHeresySkipSkid,
  type TomeHeresyCagePlan, type TomeHeresyDefenderSkidPlan, type TomeHeresyHitGateInput,
  type TomeHeresyStepInput, type TomeHeresyStepResult,
} from './tome_heresy_runtime.ts';
export {
  WAND_HERESY_BOUNCE_TRAVEL_FRAC, WAND_HERESY_CATCH_FOOTING_MS, WAND_HERESY_HERO_RECOIL_DESKTOP_PX,
  WAND_HERESY_HERO_RECOIL_PORTRAIT_PX, WAND_HERESY_HOP_PEAK_DESKTOP_PX, WAND_HERESY_HOP_PEAK_PORTRAIT_PX,
  WAND_HERESY_SKID_TARGET_DESKTOP_PX, WAND_HERESY_SKID_TARGET_PORTRAIT_PX,
  WAND_HERESY_SKIP_PEAK_DESKTOP_PX, WAND_HERESY_SKIP_PEAK_PORTRAIT_PX,
  WandHeresyRuntime, computeWandHeresyDefenderSkidPlan, computeWandHeresyHeroSkidPlan,
  sampleWandHeresySkipSkid,
  type WandHeresyDefenderSkidPlan, type WandHeresyHeroSkidPlan, type WandHeresyHitGateInput,
  type WandHeresySkipSample, type WandHeresyStepInput, type WandHeresyStepResult,
} from './wand_heresy_runtime.ts';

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

export interface HeresyHitGateInput {
  readonly clip: WeaponAnimClip | null;
  readonly hitIndex: number;
  readonly triggerLethalNow: boolean;
  readonly attackerHomeX: number;
  readonly dashX: number;
  readonly defenderHomeX: number;
  readonly lanePreset: LanePreset;
  readonly attackerRig: SkeletonRig;
  readonly defenderRig: SkeletonRig;
  readonly defenderWeapon: WeaponId | null;
  readonly defenderCue: DefenderCueTracker;
  readonly defenderFlinch: FlinchTracker;
  readonly defenderSkid: DefenderSkidTracker;
  readonly idleIdx: number;
  readonly pools: RenderPools;
  readonly rng: SeededRng;
  readonly heresyTier: HeresyVisualTier;
}

export interface HeresyLiveStepInput {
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
  readonly attackerSwingAngleRad?: number | undefined;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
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
      return { script: heresyScript, clipSlot: 'heresy_crit', clip: heresyClip, isBespokeHeresyCrit: true };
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
  private readonly gauntletsHeresy = new GauntletsHeresyRuntime();
  private readonly wandHeresy = new WandHeresyRuntime();
  private readonly tomeHeresy = new TomeHeresyRuntime();
  private readonly bowHeresy = new BowHeresyRuntime();
  private readonly daggersHeresy = new DaggersHeresyRuntime();
  private readonly astralOrbHeresy = new AstralOrbHeresyRuntime();
  private stepInputScratch: {
    clipId: string | null; elapsedMs: number; simDtMs: number;
    attackerHomeX: number; dashX: number; defenderHomeX: number;
    lanePreset: LanePreset; attackerRig: SkeletonRig; defenderRig: SkeletonRig;
    defenderSkid: DefenderSkidTracker; defenderWeapon: WeaponId | null; idleIdx: number;
    pools: RenderPools; rng: SeededRng; heresyTier: HeresyVisualTier;
    attackerSwingAngleRad: number | undefined;
    onCameraShake: (ampPx: number, durationMs: number) => void;
    onStartCollapse: (groundedFlat?: boolean, orientation?: CollapseOrientation) => void;
  } | null = null;

  reset(): void {
    this.swordWarp.reset();
    this.axeHeresy.reset();
    this.greatswordHeresy.reset();
    this.spearHeresy.reset();
    this.gauntletsHeresy.reset();
    this.wandHeresy.reset();
    this.tomeHeresy.reset();
    this.bowHeresy.reset();
    this.daggersHeresy.reset();
    this.astralOrbHeresy.reset();
  }

  getAttackerAlpha(): number { return Math.min(this.swordWarp.getAttackerAlpha(), this.gauntletsHeresy.getAttackerAlpha(), this.daggersHeresy.getAttackerAlpha()); }
  setAttackerAlpha(alpha: number): void { this.swordWarp.setAttackerAlpha(alpha); }
  isPreviewRunning(): boolean { return this.swordWarp.isPreviewRunning(); }
  isAttackerWeaponHidden(): boolean { return this.spearHeresy.isAttackerWeaponHidden(); }
  getActiveCatchDipPx(): number { return this.spearHeresy.getActiveCatchDipPx(); }
  getActiveDefenderCueVisual(): DefenderCueVisualState | null {
    return this.spearHeresy.getActiveDefenderCueVisual() ?? this.gauntletsHeresy.getActiveDefenderCueVisual() ?? this.tomeHeresy.getActiveDefenderCueVisual() ?? this.bowHeresy.getActiveDefenderCueVisual() ?? this.daggersHeresy.getActiveDefenderCueVisual() ?? this.astralOrbHeresy.getActiveDefenderCueVisual();
  }
  getActiveWarpVisual(): EclipseWarpVisualState | null {
    return this.swordWarp.getActiveWarpVisual() ?? this.spearHeresy.getActiveWarpVisual() ?? this.gauntletsHeresy.getActiveWarpVisual() ?? this.daggersHeresy.getActiveWarpVisual();
  }
  getActiveCrescentWave(): GreatswordCrescentWaveVisual | null { return this.greatswordHeresy.getActiveCrescentWave(); }
  getActiveSpearHeresyFx(): SpearHeresyFxVisual | null { return this.spearHeresy.getActiveSpearHeresyFx(); }
  getActiveGauntletsHeresyFx(): GauntletsHeresyFxVisual | null { return this.gauntletsHeresy.getActiveGauntletsHeresyFx(); }
  getActiveWandHeresyFx(
    liveMuzzleX?: number, liveMuzzleY?: number, liveDefCenterX?: number, liveDefCenterY?: number,
  ): WandHeresyFxVisual | null {
    return this.wandHeresy.getActiveWandHeresyFx(liveMuzzleX, liveMuzzleY, liveDefCenterX, liveDefCenterY);
  }
  getActiveTomeHeresyFx(liveBookX?: number, liveBookY?: number): TomeHeresyFxVisual | null {
    return this.tomeHeresy.getActiveTomeHeresyFx(liveBookX, liveBookY);
  }
  getActiveBowHeresyFx(attackerRig?: SkeletonRig, defenderRig?: SkeletonRig): BowHeresyFxVisual | null {
    return this.bowHeresy.getActiveBowHeresyFx(attackerRig, defenderRig);
  }
  getActiveDaggersHeresyFx(attackerRig?: SkeletonRig, defenderRig?: SkeletonRig): DaggersHeresyFxVisual | null {
    return this.daggersHeresy.getActiveDaggersHeresyFx(attackerRig, defenderRig);
  }
  getActiveAstralOrbHeresyFx(): AstralOrbHeresyFxVisual | null { return this.astralOrbHeresy.getActiveAstralOrbHeresyFx(); }
  getEnvLightSnuff(): number { return this.astralOrbHeresy.getEnvLightSnuff(); }
  getEnvLightReignite(): number { return this.astralOrbHeresy.getEnvLightReignite(); }
  hasReturnWarp(clip: WeaponAnimClip | null): boolean { return this.swordWarp.hasReturnWarp(clip) || clip?.id === 'throwing_daggers_heresy_crit'; }
  hasGroundedRetreat(clip: WeaponAnimClip | null): boolean {
    return clip?.id === 'greatsword_heresy_crit' || clip?.id === 'spear_heresy_crit' || clip?.id === 'wand_heresy_crit' || clip?.id === 'tome_heresy_crit' || clip?.id === 'bow_heresy_crit' || clip?.id === 'astral_orb_heresy_crit';
  }

  startPreview(input: Parameters<typeof startEclipseWarpPreview>[1], bodyW: number, bodyH: number): void {
    this.swordWarp.startPreview(input, bodyW, bodyH);
  }

  applyPreviewStep(
    simDtMs: number, attackerRig: SkeletonRig, secondaryMotion: SecondaryMotionRuntime,
  ): { readonly active: boolean; readonly rootX: number; readonly snappedToDest: boolean } | null {
    return this.swordWarp.applyPreviewStep(simDtMs, attackerRig, secondaryMotion);
  }

  onHitGate(input: HeresyHitGateInput): boolean {
    const clipId = input.clip?.id;
    if (clipId === 'astral_orb_heresy_crit') return this.astralOrbHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'throwing_daggers_heresy_crit') return this.daggersHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'bow_heresy_crit') return this.bowHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'tome_heresy_crit') return this.tomeHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'wand_heresy_crit') return this.wandHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'gauntlets_heresy_crit') return this.gauntletsHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'spear_heresy_crit') return this.spearHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'greatsword_heresy_crit') return this.greatswordHeresy.onHitGate({ ...input, clipId });
    if (clipId === 'axe_heresy_crit') return this.axeHeresy.onHitGate({ ...input, clipId });
    return triggerClipShoveIfPresent(
      input.clip, input.hitIndex, input.triggerLethalNow, input.defenderSkid,
      input.defenderRig, input.defenderHomeX, input.lanePreset, input.defenderWeapon,
    );
  }

  applyLiveActionWarp(input: HeresyLiveStepInput): LiveWarpStepResult {
    const defSettledX = input.defenderSkid.active && input.defenderSkid.params && input.defenderSkid.params.direction > 0
      ? input.defenderSkid.startX + input.defenderSkid.params.totalDistancePx
      : input.defenderRig.getRootX();
    const atkHb = input.attackerRig.getSockets().hurtbox;
    const hTier = input.act.request.heresyTier ?? input.defaultHeresyTier;
    const clipId = input.act.resolvedClip?.id ?? null;

    const res = this.swordWarp.stepLiveActionWarp({
      clip: input.act.resolvedClip, elapsedMs: input.act.elapsedMs, attackerHomeX: input.attackerHomeX, dashX: input.act.dashX,
      defenderX: input.defenderRig.getRootX(), defenderSettledX: defSettledX,
      defenderBodyHalfW: ARCHETYPE_SPECS[input.defenderRig.getArchetypeId()].hurtboxHalfWidthPx,
      attackerBodyHalfW: ARCHETYPE_SPECS[input.attackerRig.getArchetypeId()].hurtboxHalfWidthPx,
      bodyWidthPx: atkHb.width, bodyHeightPx: atkHb.height, lanePreset: input.lanePreset, heresyTier: hTier,
    });
    if (res.overrideX !== null) {
      input.attackerRig.setRootX(res.overrideX); input.attackerRig.setFacing(res.facing);
      input.attackerRig.setAirborneLiftPx(0); input.attackerRig.setLegOverride(null);
      if (res.snappedToDest) input.secondaryMotion.snapFighterToRig(0, input.attackerRig);
      return res;
    }

    if (
      clipId !== 'astral_orb_heresy_crit' &&
      clipId !== 'throwing_daggers_heresy_crit' &&
      clipId !== 'bow_heresy_crit' &&
      clipId !== 'tome_heresy_crit' &&
      clipId !== 'wand_heresy_crit' &&
      clipId !== 'gauntlets_heresy_crit' &&
      clipId !== 'spear_heresy_crit' &&
      clipId !== 'greatsword_heresy_crit' &&
      clipId !== 'axe_heresy_crit'
    ) {
      return res;
    }

    let common = this.stepInputScratch;
    if (!common) {
      common = {
        clipId, elapsedMs: input.act.elapsedMs, simDtMs: input.simDtMs,
        attackerHomeX: input.attackerHomeX, dashX: input.act.dashX, defenderHomeX: input.defenderHomeX,
        lanePreset: input.lanePreset, attackerRig: input.attackerRig, defenderRig: input.defenderRig,
        defenderSkid: input.defenderSkid, defenderWeapon: input.defenderWeapon, idleIdx: input.idleIdx,
        pools: input.pools, rng: input.rng, heresyTier: hTier, attackerSwingAngleRad: input.attackerSwingAngleRad,
        onCameraShake: input.onCameraShake, onStartCollapse: input.onStartCollapse,
      };
      this.stepInputScratch = common;
    } else {
      common.clipId = clipId; common.elapsedMs = input.act.elapsedMs; common.simDtMs = input.simDtMs;
      common.attackerHomeX = input.attackerHomeX; common.dashX = input.act.dashX; common.defenderHomeX = input.defenderHomeX;
      common.lanePreset = input.lanePreset; common.attackerRig = input.attackerRig; common.defenderRig = input.defenderRig;
      common.defenderSkid = input.defenderSkid; common.defenderWeapon = input.defenderWeapon; common.idleIdx = input.idleIdx;
      common.pools = input.pools; common.rng = input.rng; common.heresyTier = hTier; common.attackerSwingAngleRad = input.attackerSwingAngleRad;
      common.onCameraShake = input.onCameraShake; common.onStartCollapse = input.onStartCollapse;
    }

    if (clipId === 'astral_orb_heresy_crit') {
      const aRes = this.astralOrbHeresy.stepLiveAction(common);
      res.overrideX = aRes.overrideHeroX; res.recoveryStartX = aRes.recoveryStartX; res.returnedHome = aRes.returnedHome;
      return res;
    }
    if (clipId === 'throwing_daggers_heresy_crit') {
      const dRes = this.daggersHeresy.stepLiveAction(common);
      res.overrideX = dRes.overrideHeroX; res.facing = dRes.facing; res.attackerAlpha = dRes.attackerAlpha;
      res.snappedToDest = dRes.snappedToDest; res.recoveryStartX = dRes.recoveryStartX; res.returnedHome = dRes.returnedHome;
      if (dRes.snappedToDest) input.secondaryMotion.snapFighterToRig(0, input.attackerRig);
      return res;
    }
    if (clipId === 'bow_heresy_crit') {
      const bRes = this.bowHeresy.stepLiveAction(common);
      res.overrideX = bRes.overrideHeroX; res.recoveryStartX = bRes.recoveryStartX; res.returnedHome = bRes.returnedHome;
      return res;
    }
    if (clipId === 'tome_heresy_crit') {
      const tRes = this.tomeHeresy.stepLiveAction(common);
      res.overrideX = tRes.overrideHeroX; res.recoveryStartX = tRes.recoveryStartX; res.returnedHome = tRes.returnedHome;
      return res;
    }
    if (clipId === 'wand_heresy_crit') {
      const wRes = this.wandHeresy.stepLiveAction(common);
      res.overrideX = wRes.overrideHeroX; res.recoveryStartX = wRes.recoveryStartX; res.returnedHome = wRes.returnedHome;
      return res;
    }
    if (clipId === 'gauntlets_heresy_crit') {
      const gRes = this.gauntletsHeresy.stepLiveAction(common);
      res.overrideX = gRes.overrideHeroX; res.recoveryStartX = gRes.recoveryStartX;
      res.attackerAlpha = gRes.attackerAlpha; res.snappedToDest = gRes.snappedToDest; res.returnedHome = gRes.returnedHome;
      if (gRes.snappedToDest) input.secondaryMotion.snapFighterToRig(0, input.attackerRig);
      return res;
    }
    if (clipId === 'spear_heresy_crit') {
      const sRes = this.spearHeresy.stepLiveAction(common);
      res.overrideX = sRes.overrideHeroX; res.recoveryStartX = sRes.recoveryStartX; res.returnedHome = sRes.returnedHome;
      return res;
    }
    if (clipId === 'greatsword_heresy_crit') {
      const gsRes = this.greatswordHeresy.stepLiveAction(common);
      res.overrideX = gsRes.overrideHeroX; res.recoveryStartX = gsRes.recoveryStartX; res.returnedHome = gsRes.returnedHome;
      return res;
    }
    if (clipId === 'axe_heresy_crit') {
      const axeRes = this.axeHeresy.stepLiveAction(common);
      if (axeRes.overrideHeroX !== null) {
        res.overrideX = axeRes.overrideHeroX; res.recoveryStartX = axeRes.recoveryStartX;
        if (input.act.elapsedMs < input.act.script.windupMs + input.act.script.dashMs + input.act.script.activeMs) {
          input.attackerRig.setRootX(axeRes.overrideHeroX);
        }
      }
    }
    return res;
  }
}
