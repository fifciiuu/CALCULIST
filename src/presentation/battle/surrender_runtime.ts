import type { WeaponId } from '../../core/combat/combat_types.ts';
import { type BattlePhase, resolveSurrenderPolicy } from '../../core/combat/fsm.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { AnatomyViolation } from '../physics/anatomy_constraints.ts';
import { sampleAnimClip } from '../render/anim_clip.ts';
import { resolveWeaponPresentation } from '../render/clips/clip_contracts.ts';
import { applySampledClipToRig, defaultPerspectiveFor } from '../render/clips/clip_playback.ts';
import { type WeaponClipRegistry, applyWeaponIdlePlayback } from '../render/clips/clip_registry.ts';
import { MELEE_SURRENDER_KNEEL_META, type SurrenderKneelMeta } from '../render/clips/melee_surrender_clips.ts';
import { RANGED_SURRENDER_KNEEL_META } from '../render/clips/ranged_surrender_clips.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import { evaluateMeleeStancePose, isMeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import { isRangedWeaponId } from '../render/ranged_renderer.ts';
import {
  ARCHETYPE_SPECS, type JointPose, type SkeletonArchetypeId,
  type SkeletonRig, clampJointPose,
} from '../render/skeletons.ts';
import type { WeaponPerspectiveState } from '../render/weapon_states.ts';
import type { PinnedWorldWeaponState, SurrenderSnapshot, SurrenderStatus } from './battle_types.ts';
import { type FlinchTracker, clearFlinchTracker } from './choreographer_fx.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import type { DefenderSkidTracker } from './defender_recovery.ts';
import type { ProgressiveDodgeTracker, TragicCollapseTracker } from './dodge_death.ts';

export const SURRENDER_BLEND_DURATION_MS = 80;

export type SurrenderRequestOutcome = 'started' | 'queued' | 'ignored';

interface SurrenderBlendOrigin {
  rootX: number; airborneLiftPx: number; pose: JointPose;
  handMainX: number; handMainY: number; handOffX: number; handOffY: number; weaponAngleRad: number;
}

export interface SurrenderDefenderHandles {
  readonly defenderRig: SkeletonRig; readonly defenderHomeX: number; readonly defenderWeapon: WeaponId | null;
  readonly defenderCollapse: TragicCollapseTracker; readonly defenderFlinch: FlinchTracker;
  readonly defenderDodge: ProgressiveDodgeTracker; readonly defenderCue: DefenderCueTracker;
  readonly defenderSkid: DefenderSkidTracker; readonly lethalFreezePending: boolean;
  readonly defenderHp: number; readonly idleIdx: number; readonly simTimeMs: number;
  readonly clipRegistry: WeaponClipRegistry;
}

export interface SurrenderRequestContext extends SurrenderDefenderHandles {
  readonly weaponId: WeaponId; readonly attackerRig: SkeletonRig; readonly attackerHomeX: number;
  readonly currentWeaponAngleRad: number; readonly actionRunning: boolean; readonly victoryFlourishRunning: boolean;
  readonly heroHp: number; readonly phase?: BattlePhase | undefined; readonly pools: RenderPools; readonly rng: SeededRng;
}

export interface SurrenderStepContext {
  readonly attackerRig: SkeletonRig; readonly attackerHomeX: number; readonly clipRegistry: WeaponClipRegistry;
  readonly pools: RenderPools; readonly rng: SeededRng; readonly outViolations?: AnatomyViolation[] | undefined;
}

export interface SurrenderStepResult {
  perspectiveState: WeaponPerspectiveState; weaponAngleRad: number; trailActive: boolean; allowFloorBurial: boolean;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const smoothstep01 = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (v: number): number => {
  const inv = 1 - clamp01(v);
  return 1 - inv * inv * inv;
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return a + diff * t;
}

function lerpJointPose(a: JointPose, b: JointPose, t: number, archetype: SkeletonArchetypeId): JointPose {
  return clampJointPose({
    rootOffsetX: lerp(a.rootOffsetX, b.rootOffsetX, t),
    pelvisDropPx: lerp(a.pelvisDropPx, b.pelvisDropPx, t),
    hoverOffsetPx: lerp(a.hoverOffsetPx, b.hoverOffsetPx, t),
    torsoLeanRad: lerp(a.torsoLeanRad, b.torsoLeanRad, t),
    headNodRad: lerp(a.headNodRad, b.headNodRad, t),
    frontShoulderRad: lerp(a.frontShoulderRad, b.frontShoulderRad, t),
    frontElbowFlexRad: lerp(a.frontElbowFlexRad, b.frontElbowFlexRad, t),
    backShoulderRad: lerp(a.backShoulderRad, b.backShoulderRad, t),
    backElbowFlexRad: lerp(a.backElbowFlexRad, b.backElbowFlexRad, t),
    frontFootOffsetX: lerp(a.frontFootOffsetX, b.frontFootOffsetX, t),
    backFootOffsetX: lerp(a.backFootOffsetX, b.backFootOffsetX, t),
    clothSwayBias: lerp(a.clothSwayBias, b.clothSwayBias, t),
  }, ARCHETYPE_SPECS[archetype]);
}

function settleLivingDefenderForSurrender(h: SurrenderDefenderHandles): void {
  if (h.defenderCollapse.active || h.lethalFreezePending || h.defenderHp <= 0) return;
  clearFlinchTracker(h.defenderFlinch);
  h.defenderDodge.active = false;
  h.defenderDodge.renderAlpha = 1;
  h.defenderDodge.phaseRimHex = null;
  h.defenderDodge.phaseTintHex = null;
  h.defenderDodge.phaseRimIntensity = 0;
  h.defenderCue.active = false;
  h.defenderCue.visual = null;
  h.defenderCue.crush.active = false;
  h.defenderCue.pancake.active = false;
  h.defenderCue.kneeBuckle.active = false;
  h.defenderSkid.active = false;
  h.defenderSkid.returning = false;
  h.defenderSkid.params = null;
  h.defenderRig.setLegOverride(null);
  h.defenderRig.setAirborneLiftPx(0);
  h.defenderRig.setCollapseProgress(0);
  h.defenderRig.setRootX(h.defenderHomeX);
  if (h.defenderWeapon) {
    applyWeaponIdlePlayback(h.defenderRig, h.defenderWeapon, h.simTimeMs, h.idleIdx, SURRENDER_BLEND_DURATION_MS, h.clipRegistry);
  } else {
    h.defenderRig.setIKOverride(null);
    h.defenderRig.setPose('idle', { blendMs: SURRENDER_BLEND_DURATION_MS });
  }
}

export class SurrenderRuntime {
  private pendingSurrender = false;
  private active = false;
  private held = false;
  private canceledByLethal = false;
  private activeWeapon: WeaponId = 'sword';
  private elapsedMs = 0;
  private durationMs = 0;
  private hideHeldWeapon = false;
  private kneeDustFired = false;
  private hasPinned = false;
  private blendFrom: SurrenderBlendOrigin | null = null;

  private readonly pinnedScratch: {
    weaponId: WeaponId;
    worldX: number; worldY: number; angleRad: number; facing: 1 | -1;
    allowFloorBurial: boolean; buriedDepthPx: number; pryTremorPx: number; floorY: number; gripShiftPx: number | undefined;
  } = { weaponId: 'sword', worldX: 0, worldY: 0, angleRad: 0, facing: 1, allowFloorBurial: true, buriedDepthPx: 0, pryTremorPx: 0, floorY: FLOOR_Y, gripShiftPx: undefined };

  private readonly legScratch = { singleKneeDrop: 0, rearBootOffsetDeltaX: 0, frontBootOffsetDeltaX: 0 };

  private readonly ikScratch: {
    weaponId: WeaponId; gripShiftPx: number;
    handMain: { worldX: number; worldY: number; allowOverheadReach: boolean; allowFullExtension: boolean };
    handOff: { worldX: number; worldY: number; allowOverheadReach: boolean; allowFullExtension: boolean };
  } = {
    weaponId: 'sword', gripShiftPx: 0,
    handMain: { worldX: 0, worldY: 0, allowOverheadReach: true, allowFullExtension: false },
    handOff: { worldX: 0, worldY: 0, allowOverheadReach: true, allowFullExtension: false },
  };

  private readonly stepScratch: SurrenderStepResult = { perspectiveState: 'profile', weaponAngleRad: 0, trailActive: false, allowFloorBurial: false };

  private readonly snapshotScratch: {
    pendingSurrender: boolean; active: boolean; held: boolean; status: SurrenderStatus;
    elapsedMs: number; durationMs: number; blendProgress: number; blackBars: boolean; canceledByLethal: boolean;
  } = { pendingSurrender: false, active: false, held: false, status: 'idle', elapsedMs: 0, durationMs: 0, blendProgress: 0, blackBars: false, canceledByLethal: false };

  reset(): void {
    this.pendingSurrender = false; this.active = false; this.held = false; this.canceledByLethal = false;
    this.elapsedMs = 0; this.durationMs = 0; this.hideHeldWeapon = false; this.kneeDustFired = false;
    this.hasPinned = false; this.blendFrom = null;
  }

  isPending(): boolean { return this.pendingSurrender; }
  isActive(): boolean { return this.active; }
  isHeld(): boolean { return this.active && this.held; }
  isHideHeldWeapon(): boolean { return this.active && this.hideHeldWeapon; }
  wasCanceledByLethal(): boolean { return this.canceledByLethal; }
  getElapsedMs(): number { return this.active ? this.elapsedMs : 0; }
  getDurationMs(): number { return this.active ? this.durationMs : 0; }
  getPinnedWeapon(): PinnedWorldWeaponState | null { return this.active && this.hasPinned ? this.pinnedScratch : null; }

  isBlackBarsEnabled(actionRunning: boolean, victoryRunning: boolean): boolean {
    if (this.active) return false;
    return actionRunning || victoryRunning;
  }

  cancelPending(): void {
    this.pendingSurrender = false;
  }

  onLethalOutcome(): boolean {
    if (!this.pendingSurrender) return false;
    this.pendingSurrender = false;
    this.canceledByLethal = true;
    return true;
  }

  requestSurrender(ctx: SurrenderRequestContext): SurrenderRequestOutcome {
    const defenderDead = ctx.defenderCollapse.active || ctx.lethalFreezePending || ctx.defenderHp <= 0;
    const heroDead = ctx.heroHp <= 0;
    if (this.active || ctx.victoryFlourishRunning || defenderDead || heroDead) return 'ignored';
    if (!ctx.clipRegistry.hasClip(ctx.weaponId, 'surrender')) return 'ignored';

    const effectivePhase: BattlePhase = ctx.phase ?? (ctx.actionRunning ? 'ACTION_CINEMATIC' : 'PLAYER_TURN');
    const policy = resolveSurrenderPolicy(effectivePhase);
    if (policy === 'DISABLED') return 'ignored';
    if (policy === 'QUEUED_PENDING_SURRENDER' || ctx.actionRunning) {
      this.pendingSurrender = true;
      this.canceledByLethal = false;
      return 'queued';
    }

    this.beginSurrender(ctx);
    return 'started';
  }

  consumeQueuedOnActionSettled(ctx: SurrenderRequestContext): boolean {
    if (!this.pendingSurrender) return false;
    const defenderDead = ctx.defenderCollapse.active || ctx.lethalFreezePending || ctx.defenderHp <= 0;
    const heroDead = ctx.heroHp <= 0;
    if (defenderDead || heroDead) {
      this.pendingSurrender = false;
      this.canceledByLethal = true;
      return false;
    }
    this.pendingSurrender = false;
    if (!ctx.clipRegistry.hasClip(ctx.weaponId, 'surrender')) return false;
    this.beginSurrender(ctx);
    return true;
  }

  private beginSurrender(ctx: SurrenderRequestContext): void {
    const clip = ctx.clipRegistry.getClip(ctx.weaponId, 'surrender');
    if (!clip) return;
    const live = ctx.attackerRig.getSolvedFrame();
    this.blendFrom = {
      rootX: ctx.attackerRig.getRootX(),
      airborneLiftPx: ctx.attackerRig.getAirborneLiftPx(),
      pose: live.pose,
      handMainX: live.sockets.hand_main.x,
      handMainY: live.sockets.hand_main.y,
      handOffX: live.sockets.hand_off.x,
      handOffY: live.sockets.hand_off.y,
      weaponAngleRad: ctx.currentWeaponAngleRad,
    };
    this.active = true;
    this.held = false;
    this.canceledByLethal = false;
    this.activeWeapon = ctx.weaponId;
    this.elapsedMs = 0;
    this.durationMs = clip.durationMs;
    this.hideHeldWeapon = false;
    this.kneeDustFired = false;
    this.hasPinned = false;
    settleLivingDefenderForSurrender(ctx);
    this.step(ctx, 0);
  }

  step(ctx: SurrenderStepContext, simDtMs: number): SurrenderStepResult | null {
    if (!this.active) return null;
    const clip = ctx.clipRegistry.getClip(this.activeWeapon, 'surrender');
    if (!clip) {
      this.reset();
      return null;
    }

    const safeDt = Number.isFinite(simDtMs) && simDtMs > 0 ? simDtMs : 0;
    this.elapsedMs += safeDt;
    const sampleT = Math.min(this.elapsedMs, clip.durationMs);
    this.held = this.elapsedMs >= clip.durationMs;
    const sample = sampleAnimClip(clip, sampleT);
    const meta: SurrenderKneelMeta | null = isMeleeWeaponId(this.activeWeapon)
      ? MELEE_SURRENDER_KNEEL_META[this.activeWeapon]
      : isRangedWeaponId(this.activeWeapon)
        ? RANGED_SURRENDER_KNEEL_META[this.activeWeapon]
        : null;

    ctx.attackerRig.setFacing(1);
    ctx.attackerRig.setRootX(ctx.attackerHomeX);
    ctx.attackerRig.setAirborneLiftPx(0);
    const playback = applySampledClipToRig(
      ctx.attackerRig,
      this.activeWeapon,
      sample,
      0,
      0,
      0,
      0,
      0,
      ctx.outViolations,
    );

    const arch = ctx.attackerRig.getArchetypeId();
    const spec = ARCHETYPE_SPECS[arch];
    const kneelK = meta && !spec.isFloating
      ? smoothstep01((sampleT - meta.kneelStartMs) / Math.max(1, meta.kneelCompleteMs - meta.kneelStartMs))
      : 0;
    const applyKneelLeg = (scale: number): void => {
      if (!meta || spec.isFloating || scale <= 0.002) {
        ctx.attackerRig.setLegOverride(null);
        return;
      }
      const stance = evaluateMeleeStancePose(arch, isMeleeWeaponId(this.activeWeapon) ? this.activeWeapon : 'sword', 0);
      const baseFrontFootX =
        this.activeWeapon === 'throwing_daggers'
          ? -spec.stanceSpreadPx - 2.6
          : isRangedWeaponId(this.activeWeapon)
            ? -spec.stanceSpreadPx - 2.1
            : stance.frontFootOffsetX;
      const baseBackFootX =
        this.activeWeapon === 'throwing_daggers'
          ? spec.stanceSpreadPx + 2.4
          : isRangedWeaponId(this.activeWeapon)
            ? spec.stanceSpreadPx + 1.9
            : stance.backFootOffsetX;
      const targetRearX = meta.mode === 'both_knees' ? -10.2 : -9.8;
      const targetLeadX = meta.mode === 'both_knees' ? -4.8 : 10.0;
      this.legScratch.singleKneeDrop = scale;
      this.legScratch.rearBootOffsetDeltaX = (targetRearX - baseFrontFootX) * scale;
      this.legScratch.frontBootOffsetDeltaX = (targetLeadX - baseBackFootX) * scale;
      ctx.attackerRig.setLegOverride(this.legScratch);
    };

    applyKneelLeg(kneelK);

    let resolvedAngle = playback.weaponAngleRad;
    if (this.blendFrom !== null && this.elapsedMs < SURRENDER_BLEND_DURATION_MS) {
      const u = clamp01(this.elapsedMs / SURRENDER_BLEND_DURATION_MS);
      const eased = easeOutCubic(u);
      const target = ctx.attackerRig.getSolvedFrame();
      const from = this.blendFrom;
      const blendedPose = lerpJointPose(from.pose, target.pose, eased, arch);
      ctx.attackerRig.setRootX(lerp(from.rootX, ctx.attackerHomeX, eased));
      ctx.attackerRig.setAirborneLiftPx(lerp(from.airborneLiftPx, 0, eased));
      ctx.attackerRig.setIKOverride(null);
      ctx.attackerRig.setCustomPose(blendedPose, 0);
      applyKneelLeg(kneelK * eased);
      this.ikScratch.weaponId = this.activeWeapon;
      this.ikScratch.gripShiftPx = this.activeWeapon === 'spear' ? sample.gripMainDist * eased : 0;
      this.ikScratch.handMain.worldX = lerp(from.handMainX, target.sockets.hand_main.x, eased);
      this.ikScratch.handMain.worldY = lerp(from.handMainY, target.sockets.hand_main.y, eased);
      this.ikScratch.handMain.allowFullExtension = sample.allowFullExtension;
      this.ikScratch.handOff.worldX = lerp(from.handOffX, target.sockets.hand_off.x, eased);
      this.ikScratch.handOff.worldY = lerp(from.handOffY, target.sockets.hand_off.y, eased);
      this.ikScratch.handOff.allowFullExtension = sample.allowFullExtension;
      ctx.attackerRig.setIKOverride(this.ikScratch);
      resolvedAngle = lerpAngleRad(from.weaponAngleRad, playback.weaponAngleRad, eased);
    }

    const pres = resolveWeaponPresentation(clip.weaponCues, sampleT, this.activeWeapon, null);
    const p = pres.pinnedWorldWeapon;
    if (p) {
      const floorY = ctx.attackerRig.getFloorY();
      const facing = ctx.attackerRig.getFacing();
      this.hideHeldWeapon = pres.mainSlot === null;
      this.hasPinned = true;
      this.pinnedScratch.weaponId = p.weaponId;
      this.pinnedScratch.worldX = p.isActorRelative ? ctx.attackerHomeX + p.worldX * facing : p.worldX;
      this.pinnedScratch.worldY = p.isActorRelative ? floorY + p.worldY : p.worldY;
      this.pinnedScratch.angleRad = p.angleRad;
      this.pinnedScratch.facing = facing;
      this.pinnedScratch.allowFloorBurial = true;
      this.pinnedScratch.buriedDepthPx = 0;
      this.pinnedScratch.pryTremorPx = 0;
      this.pinnedScratch.floorY = floorY;
      this.pinnedScratch.gripShiftPx = p.gripShiftPx;
    } else {
      this.hideHeldWeapon = false;
      this.hasPinned = false;
    }

    if (meta && !this.kneeDustFired && this.elapsedMs >= meta.kneeTouchDustMs) {
      this.kneeDustFired = true;
      const floorY = ctx.attackerRig.getFloorY();
      const kneeX = ctx.attackerHomeX + (meta.mode === 'both_knees' ? 1.0 : -1.5);
      for (let i = 0; i < 2; i += 1) {
        const dir = i === 0 ? -1 : 1;
        ctx.pools.spawnCombatFx({
          shape: 'pixel', layer: 'back', maxLifeMs: 240, x: kneeX + dir * 2, y: floorY - 1,
          vx: dir * (7 + ctx.rng.next() * 4), vy: -10 - ctx.rng.next() * 5, gravityPxPerSec2: 85, dragPerSec: 1.8,
          sizePx: 1, colorHex: '#9b93a8', lightColorHex: null, lightRadiusPx: 0, lightIntensity: 0, glowBands: 2,
        });
      }
    }

    this.stepScratch.perspectiveState = playback.usedClip ? playback.perspectiveState : defaultPerspectiveFor(this.activeWeapon);
    this.stepScratch.weaponAngleRad = resolvedAngle;
    this.stepScratch.trailActive = false;
    this.stepScratch.allowFloorBurial = false;
    return this.stepScratch;
  }

  getSnapshot(actionRunning: boolean, victoryRunning: boolean): SurrenderSnapshot {
    const s = this.snapshotScratch;
    s.pendingSurrender = this.pendingSurrender;
    s.active = this.active;
    s.held = this.active && this.held;
    s.status = this.active
      ? this.held
        ? 'held'
        : this.elapsedMs < SURRENDER_BLEND_DURATION_MS
          ? 'blending'
          : 'playing'
      : this.pendingSurrender
        ? 'queued'
        : 'idle';
    s.elapsedMs = this.active ? this.elapsedMs : 0;
    s.durationMs = this.active ? this.durationMs : 0;
    s.blendProgress = this.active ? clamp01(this.elapsedMs / SURRENDER_BLEND_DURATION_MS) : 0;
    s.blackBars = this.isBlackBarsEnabled(actionRunning, victoryRunning);
    s.canceledByLethal = this.canceledByLethal;
    return s;
  }
}
