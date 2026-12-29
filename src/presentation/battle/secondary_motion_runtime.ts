import type { WeaponId } from '../../core/combat/combat_types.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type FighterSlotIndex, type FloatingCasterHoverState, MAX_SECONDARY_NODES_PER_FIGHTER,
  type SecondaryChainKind, SecondaryMotionPool, type SecondaryPoolStats, type SecondaryWearState,
  type SecondaryZLayer, type SteppedMotionBlurSample, applyKnockbackDip, createFloatingCasterHoverState,
  createSteppedMotionBlurSample, resetFloatingCasterHover, sampleSteppedMotionBlur,
  stepFloatingCasterHover, triggerArcaneReignition,
} from '../physics/secondary_motion.ts';
import { isMeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import type {
  FighterMotionBlurSnapshot, FighterSecondaryMotionSnapshot, FloatingCasterSecondaryVisual,
  SecondaryChainRole, SecondaryChainSnapshot, SecondaryMotionSceneSnapshot,
} from '../render/secondary_motion_renderer.ts';
import type { SkeletonArchetypeId, SkeletonRig, SolvedSkeletonFrame } from '../render/skeletons.ts';
import type { MeleeVerdict } from './battle_types.ts';
import type { LiveActionState, VerticalLaunchTracker } from './choreographer_fx.ts';
import type { DefenderCueTracker } from './defender_cue_runner.ts';
import type { TragicCollapseTracker } from './dodge_death.ts';

export type { SecondaryWearState };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type MutableChainSlot = Mutable<SecondaryChainSnapshot> & { handle: number; readonly frozenNodesXY: Float32Array };
type MutableHoverVisual = Mutable<FloatingCasterSecondaryVisual>;

interface MutableFighterSlot {
  readonly fighterIndex: FighterSlotIndex;
  archetypeId: SkeletonArchetypeId | null;
  wearState: SecondaryWearState;
  deadFrozen: boolean; deadSettleMs: number; wasFloored: boolean;
  palmPulseElapsedMs: number;
  palmPulseActive: boolean;
  prevRootY: number; prevHandX: number; prevHandY: number; hasPrev: boolean;
  readonly hover: FloatingCasterHoverState;
  readonly hoverVisual: MutableHoverVisual;
  readonly blurSample: SteppedMotionBlurSample;
  readonly chains: MutableChainSlot[];
  readonly snapshot: Mutable<Omit<FighterSecondaryMotionSnapshot, 'chains' | 'hover' | 'motionBlur'>> & {
    readonly chains: MutableChainSlot[];
    readonly hover: MutableHoverVisual;
    readonly motionBlur: FighterMotionBlurSnapshot;
  };
}

export interface SecondaryMotionStepInput {
  readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  readonly attackerWeapon: WeaponId; readonly simDtMs: number;
  readonly attackerVelocityX: number; readonly defenderVelocityX: number;
  readonly liveAction: LiveActionState | null; readonly clipTrailActive: boolean;
  readonly defenderCue: DefenderCueTracker; readonly defenderLaunch: VerticalLaunchTracker;
  readonly defenderCollapse: TragicCollapseTracker; readonly defenderDeathFlat: boolean;
  readonly defenderHp: number; readonly defenderMaxHp: number; readonly pools: RenderPools;
}

const PALM_PULSE_VISUAL_MS = 240;
const MAX_CHAINS_PER_SLOT = 3;

function createMutableChainSlot(): MutableChainSlot {
  return {
    handle: -1, role: 'back_cape', kind: 'cloth', zLayer: 'back_cape', nodeCount: 0,
    wearState: 'complete', isTatteredSplitActive: false, anchorX: 0, anchorY: 0,
    nodesXY: new Float32Array(8), hemSplitXY: new Float32Array(8), frozenNodesXY: new Float32Array(8),
  };
}

function createMutableFighterSlot(fighterIndex: FighterSlotIndex): MutableFighterSlot {
  const hover = createFloatingCasterHoverState({ floorY: ARENA_FLOOR_Y });
  const hoverVisual: MutableHoverVisual = {
    active: false, altitudePx: hover.altitudePx, worldY: hover.worldY, suspensionDisabled: false,
    suspensionStrength: 1, reignitionActive: false, reignitionProgress: 0, palmPulseActive: false,
    palmPulseProgress: 0, robeHemLiftProgress: 1, groundWakeOffsetPx: 0, groundWakeIntensity: 0,
    emitsBootDust: false, hoverRenderOffsetY: 0,
  };
  const blurSample = createSteppedMotionBlurSample();
  const chains: MutableChainSlot[] = [];
  return {
    fighterIndex, archetypeId: null, wearState: 'complete', deadFrozen: false, deadSettleMs: 0, wasFloored: false,
    palmPulseElapsedMs: PALM_PULSE_VISUAL_MS, palmPulseActive: false, prevRootY: 0, prevHandX: 0, prevHandY: 0, hasPrev: false,
    hover, hoverVisual, blurSample, chains,
    snapshot: {
      fighterIndex, archetypeId: 'Humanoid', facing: fighterIndex === 0 ? 1 : -1,
      wearState: 'complete', usedNodes: 0, deadFrozen: false, chains, hover: hoverVisual, motionBlur: blurSample,
    },
  };
}

function computeAnchor(frame: SolvedSkeletonFrame, role: SecondaryChainRole, out: { x: number; y: number }): void {
  const spec = frame.archetype; const f = frame.facing; const c = frame.collapseProgress;
  const toWX = (lx: number): number => frame.rootX + lx * f;
  const toWY = (ly: number): number => Math.min(ARENA_FLOOR_Y, frame.floorY + ly);
  if (role === 'back_cape' || role === 'caster_robe') {
    const xOff = role === 'caster_robe' ? spec.torsoHalfWidthTopPx * 0.56 : spec.torsoHalfWidthTopPx * 0.56 * (1 - c * 0.35);
    out.x = toWX(frame.chestLocalX - xOff); out.y = toWY(frame.chestLocalY + (role === 'caster_robe' ? 2.0 : 0.8));
  } else if (role === 'helmet_plume') {
    const supine = frame.collapseOrientation === 'supine' && c >= 0.45;
    out.x = toWX(supine ? frame.headLocalX - spec.headRyPx + 0.8 : frame.headLocalX - 1.9);
    out.y = toWY(supine ? frame.headLocalY + 0.6 : frame.headLocalY - spec.headRyPx + 0.4);
  } else if (role === 'cowl_tail') {
    out.x = toWX(frame.headLocalX - 1.5); out.y = toWY(frame.headLocalY - spec.headRyPx - 1.8);
  } else {
    out.x = toWX(frame.pelvisLocalX + 1.2); out.y = toWY(frame.pelvisLocalY + 1.0);
  }
}

export function resolveWearStateFromHp(hp: number, maxHp: number): SecondaryWearState {
  if (maxHp <= 0) return 'complete';
  const ratio = hp / maxHp;
  return ratio <= 0.3 ? 'tattered' : ratio <= 0.65 ? 'disheveled' : 'complete';
}

export class SecondaryMotionRuntime {
  private readonly pool = new SecondaryMotionPool(ARENA_FLOOR_Y);
  private readonly slots: readonly [MutableFighterSlot, MutableFighterSlot] = [createMutableFighterSlot(0), createMutableFighterSlot(1)];
  private readonly slotScratch: readonly [MutableChainSlot[], MutableChainSlot[]] = [
    Array.from({ length: MAX_CHAINS_PER_SLOT }, () => createMutableChainSlot()),
    Array.from({ length: MAX_CHAINS_PER_SLOT }, () => createMutableChainSlot()),
  ];
  private readonly anchorScratch = { x: 0, y: 0 };
  private readonly statsScratch: SecondaryPoolStats = {
    usedNodesFighter0: 0, usedNodesFighter1: 0, totalUsedNodes: 0,
    maxNodesPerFighter: MAX_SECONDARY_NODES_PER_FIGHTER, clothStepCount: 0, microStepCount: 0,
  };
  private readonly sceneSnapshot: Mutable<Omit<SecondaryMotionSceneSnapshot, 'attacker' | 'defender'>> & {
    readonly attacker: FighterSecondaryMotionSnapshot; readonly defender: FighterSecondaryMotionSnapshot;
  };
  private ambientPhysics = true;
  private wearOverride: SecondaryWearState | null = null;
  private breezeTimeSec = 0;
  private lastHitstopWindX = 0;
  private registeredPools: RenderPools | null = null;
  private readonly boundHitstopStepper = (dtMs: number, hitstopActive: boolean): void => { if (hitstopActive) this.stepHitstopCreep(dtMs); };

  constructor() {
    this.sceneSnapshot = {
      ambientPhysics: true, clothStepCount: 0, microStepCount: 0,
      attacker: this.slots[0].snapshot, defender: this.slots[1].snapshot,
    };
  }

  getPool(): SecondaryMotionPool { return this.pool; }
  isAmbientPhysicsEnabled(): boolean { return this.ambientPhysics; }
  getWearOverride(): SecondaryWearState | null { return this.wearOverride; }
  getSnapshot(): SecondaryMotionSceneSnapshot { return this.sceneSnapshot; }

  setAmbientPhysics(enabled: boolean): void {
    const next = Boolean(enabled);
    if (next === this.ambientPhysics) return;
    this.ambientPhysics = next; this.sceneSnapshot.ambientPhysics = next;
    if (!next) {
      this.pool.reset();
      for (let f = 0; f < 2; f += 1) {
        const s = this.slots[f]!;
        s.blurSample.echoCount = 0; s.blurSample.speedPxS = 0;
        s.hoverVisual.groundWakeIntensity = 0; s.hoverVisual.hoverRenderOffsetY = 0;
      }
      this.syncChainReadouts();
    }
  }

  setWearOverride(wear: SecondaryWearState | null): void {
    this.wearOverride = wear;
    for (let f = 0; f < 2; f += 1) {
      const slot = this.slots[f]!; const targetWear = wear ?? slot.wearState;
      slot.snapshot.wearState = targetWear;
      for (let i = 0; i < slot.chains.length; i += 1) {
        const ch = slot.chains[i];
        if (!ch || ch.kind !== 'cloth') continue;
        this.pool.setChainWearState(ch.handle, slot.deadFrozen ? 'complete' : targetWear);
        ch.wearState = targetWear; ch.isTatteredSplitActive = !slot.deadFrozen && targetWear === 'tattered';
      }
    }
  }

  injectShockwave(originX: number, originY: number, strength: number, radiusPx: number): void {
    if (this.ambientPhysics) this.pool.injectShockwaveImpulse(originX, originY, strength, radiusPx);
  }

  snapFighterToRig(fighterIndex: FighterSlotIndex, rig: SkeletonRig): void {
    const slot = this.slots[fighterIndex];
    const frame = rig.getSolvedFrame();
    if (slot.archetypeId !== frame.archetype.id) this.registerFighterChains(slot, frame);
    slot.snapshot.facing = frame.facing;
    slot.hasPrev = false;
    slot.blurSample.echoCount = 0;
    slot.blurSample.speedPxS = 0;
    for (let i = 0; i < slot.chains.length; i += 1) {
      const ch = slot.chains[i];
      if (!ch) continue;
      computeAnchor(frame, ch.role, this.anchorScratch);
      ch.anchorX = this.anchorScratch.x; ch.anchorY = this.anchorScratch.y;
      this.pool.snapChainToRest(ch.handle, this.anchorScratch.x, this.anchorScratch.y, frame.facing);
    }
    this.syncChainReadouts();
  }

  onImpactGate(input: {
    readonly verdict: MeleeVerdict; readonly weaponId: WeaponId; readonly isFinalHit: boolean;
    readonly hitDodged: boolean; readonly attackerRig: SkeletonRig; readonly defenderRig: SkeletonRig;
  }): void {
    if (!this.ambientPhysics || input.hitDodged) return;
    if (input.verdict === 'Backlash') {
      const t = input.attackerRig.getSockets().torso;
      this.pool.injectShockwaveImpulse(t.x + 4, t.y - 2, 285, 130);
      return;
    }
    const defHb = input.defenderRig.getSockets().hurtbox;
    const isCaster = input.defenderRig.getArchetypeId() === 'FloatingCaster';
    const isHeavy = input.weaponId === 'greatsword' || input.weaponId === 'axe' || input.weaponId === 'gauntlets' ||
      input.weaponId === 'astral_orb' || input.weaponId === 'tome' || input.weaponId === 'wand';
    const [str, rad, dip] =
      input.verdict === 'Crit' && input.isFinalHit ? [360, 230, 115] :
      input.verdict === 'Crit' ? [185, 170, 75] :
      input.verdict === 'Normal' ? [isHeavy ? 215 : 145, 180, isHeavy ? 90 : 65] :
      input.verdict === 'Graze' ? [90, 120, 45] : [0, 0, 0];
    if (str > 0) this.pool.injectShockwaveImpulse(defHb.centerX, defHb.centerY, str, rad);
    if (isCaster && dip > 0) applyKnockbackDip(this.slots[1].hover, dip);
  }

  reset(attackerRig: SkeletonRig, defenderRig: SkeletonRig, defenderHp = 180, defenderMaxHp = 180): void {
    this.pool.clearFighter(); this.breezeTimeSec = 0; this.lastHitstopWindX = 0;
    const rigs: readonly [SkeletonRig, SkeletonRig] = [attackerRig, defenderRig];
    for (let f = 0; f < 2; f += 1) {
      const slot = this.slots[f]!; const frame = rigs[f]!.getSolvedFrame();
      slot.archetypeId = null; slot.deadFrozen = false; slot.deadSettleMs = 0; slot.wasFloored = false;
      slot.palmPulseElapsedMs = PALM_PULSE_VISUAL_MS; slot.palmPulseActive = false; slot.hasPrev = false;
      slot.wearState = f === 1 ? resolveWearStateFromHp(defenderHp, defenderMaxHp) : 'complete';
      resetFloatingCasterHover(slot.hover);
      sampleSteppedMotionBlur('melee_dash_swing', 0, 0, slot.blurSample);
      this.registerFighterChains(slot, frame);
      this.syncHoverVisual(slot, frame, false);
    }
    this.syncChainReadouts(); this.syncStats();
  }

  private registerFighterChains(slot: MutableFighterSlot, frame: SolvedSkeletonFrame): void {
    const f = slot.fighterIndex; const arch = frame.archetype.id; const facing = frame.facing;
    this.pool.clearFighter(f); slot.chains.length = 0;
    slot.archetypeId = arch; slot.snapshot.archetypeId = arch; slot.snapshot.facing = facing;
    const effectiveWear = this.wearOverride ?? slot.wearState;
    slot.snapshot.wearState = effectiveWear;
    const scratchList = this.slotScratch[f]!; let cIdx = 0;
    const addChain = (role: SecondaryChainRole, kind: SecondaryChainKind, zLayer: SecondaryZLayer, handle: number, nodeCount: number): void => {
      if (handle < 0 || cIdx >= MAX_CHAINS_PER_SLOT) return;
      const ch = scratchList[cIdx]!; cIdx += 1;
      ch.handle = handle; ch.role = role; ch.kind = kind; ch.zLayer = zLayer; ch.nodeCount = nodeCount;
      ch.wearState = kind === 'cloth' ? effectiveWear : 'complete';
      ch.isTatteredSplitActive = kind === 'cloth' && !slot.deadFrozen && effectiveWear === 'tattered';
      ch.anchorX = this.anchorScratch.x; ch.anchorY = this.anchorScratch.y;
      slot.chains.push(ch);
    };
    const addRibbon = (role: SecondaryChainRole, zLayer: SecondaryZLayer, nodeCount: 2 | 3, seg: number, wind: number, damp: number, grav: number): void => {
      computeAnchor(frame, role, this.anchorScratch);
      addChain(role, 'ribbon', zLayer, this.pool.registerRibbonChain({
        fighterIndex: f, anchorX: this.anchorScratch.x, anchorY: this.anchorScratch.y,
        nodeCount, segmentLengthPx: seg, facing, zLayer, windGain: wind, damping: damp, gravityScale: grav,
      }), nodeCount);
    };

    const clothRole: SecondaryChainRole = arch === 'FloatingCaster' ? 'caster_robe' : 'back_cape';
    computeAnchor(frame, clothRole, this.anchorScratch);
    const clothSeg = arch === 'ColossalPinnacle' ? 9.0 : arch === 'HeavyBrute' ? 5.8 : arch === 'ClockworkConstruct' ? 5.6 : arch === 'FloatingCaster' ? 5.4 : 5.3;
    const clothGrav = arch === 'ColossalPinnacle' ? 1.15 : arch === 'FloatingCaster' ? 0.78 : arch === 'HeavyBrute' ? 1.0 : 1.05;
    addChain(clothRole, 'cloth', 'back_cape', this.pool.registerClothChain({
      fighterIndex: f, anchorX: this.anchorScratch.x, anchorY: this.anchorScratch.y, segmentLengthPx: clothSeg, facing,
      zLayer: 'back_cape', wearState: slot.deadFrozen ? 'complete' : effectiveWear,
      windGain: arch === 'ColossalPinnacle' ? 0.78 : 1.25, damping: 0.84, gravityScale: clothGrav,
    }), 4);

    if (arch === 'Humanoid') {
      addRibbon('helmet_plume', 'back_cape', 3, 3.0, 1.65, 0.94, 0.32);
      addRibbon('front_sash', 'front_scarf', 2, 3.4, 1.15, 0.94, 0.65);
    } else if (arch === 'FloatingCaster') {
      addRibbon('cowl_tail', 'back_cape', 2, 3.0, 1.4, 0.95, 0.35);
      addRibbon('front_sash', 'front_scarf', 3, 3.5, 1.25, 0.95, 0.45);
    } else {
      addRibbon('front_sash', 'front_scarf', arch === 'ColossalPinnacle' ? 3 : 2, arch === 'ColossalPinnacle' ? 6.0 : 4.0, 0.95, 0.94, 0.65);
    }
    slot.snapshot.usedNodes = this.pool.getUsedNodeCount(f);
  }

  step(input: SecondaryMotionStepInput): void {
    if (this.registeredPools !== input.pools) {
      this.registeredPools = input.pools;
      input.pools.registerHitstopStepper('secondary_motion', this.boundHitstopStepper);
    }
    const atkFrame = input.attackerRig.getSolvedFrame(); const defFrame = input.defenderRig.getSolvedFrame();
    const atkSlot = this.slots[0]; const defSlot = this.slots[1];
    if (atkSlot.archetypeId !== atkFrame.archetype.id) this.registerFighterChains(atkSlot, atkFrame);
    if (defSlot.archetypeId !== defFrame.archetype.id) this.registerFighterChains(defSlot, defFrame);

    defSlot.wearState = resolveWearStateFromHp(input.defenderHp, input.defenderMaxHp);
    const atkWear = this.wearOverride ?? atkSlot.wearState; const defWear = this.wearOverride ?? defSlot.wearState;
    atkSlot.snapshot.wearState = atkWear; defSlot.snapshot.wearState = defWear;

    this.updateFighterAnchors(atkSlot, atkFrame, atkWear, false);
    const defIsLethal = input.defenderCollapse.active;
    const defDeadNow = defIsLethal && defFrame.collapseProgress >= 0.45;
    this.updateFighterAnchors(defSlot, defFrame, defWear, defDeadNow);

    if (this.ambientPhysics) this.breezeTimeSec += Math.max(0, input.simDtMs) * 0.001;
    const t = this.breezeTimeSec;
    const corridorWindX = this.ambientPhysics && !defDeadNow
      ? -115 - Math.sin(t * 2.4) * 42 - Math.sin(t * 5.3 + 0.9) * 22
      : 0;
    const corridorWindY = this.ambientPhysics && !defDeadNow
      ? -Math.sin(t * 3.1 + 0.6) * 14
      : 0;
    this.lastHitstopWindX = corridorWindX;
    this.pool.step({ dtMs: input.simDtMs, windX: corridorWindX, windY: corridorWindY, inHitstop: false, ambientPhysics: this.ambientPhysics });

    if (defDeadNow && !defSlot.deadFrozen && (input.defenderDeathFlat || defFrame.collapseProgress >= 0.99)) {
      if (defSlot.deadSettleMs === 0) this.pool.injectShockwaveImpulse(defFrame.rootX, defFrame.floorY - 46, 155, 68);
      defSlot.deadSettleMs += input.simDtMs;
      if (defSlot.deadSettleMs >= 320) this.lockDeadFrozen(defSlot);
    }

    const pPhase = input.defenderCue.pancake.active ? input.defenderCue.pancake.phase : 'none';
    const cPhase = input.defenderCue.crush.active ? input.defenderCue.crush.phase : 'none';
    const lPhase = input.defenderLaunch.active ? input.defenderLaunch.phase : null;
    const defFloored = pPhase === 'slam_down' || pPhase === 'grounded_pancake' ||
      cPhase === 'crush_down' || cPhase === 'grounded_brief' || lPhase === 'landing_compress' || lPhase === 'floor_down';
    const defReigniting = pPhase === 'kneel_rise' || pPhase === 'stand_up' || cPhase === 'recover' || lPhase === 'stand_up';

    this.stepFloatingHoverSlot(atkSlot, atkFrame, false, false, false, input.simDtMs);
    this.stepFloatingHoverSlot(defSlot, defFrame, defFloored || defDeadNow, defReigniting && !defIsLethal, defDeadNow, input.simDtMs);

    const dtSec = input.simDtMs > 0 ? input.simDtMs * 0.001 : 0;
    const act = input.liveAction;
    const isMeleeAct = act !== null && act.request.verdict !== 'Backlash' && isMeleeWeaponId(input.attackerWeapon);
    const inForwardDash = isMeleeAct && act.elapsedMs >= act.script.windupMs && act.elapsedMs < act.script.windupMs + act.script.dashMs;
    const inPeakSwing = isMeleeAct && act.elapsedMs >= act.script.windupMs && input.clipTrailActive;
    this.updateMotionBlur(atkSlot, atkFrame, input.attackerVelocityX, dtSec, inForwardDash, inPeakSwing);
    this.updateMotionBlur(defSlot, defFrame, input.defenderVelocityX, dtSec, false, false);
    this.syncChainReadouts(); this.syncStats();
  }

  private stepHitstopCreep(dtMs: number): void {
    if (!this.ambientPhysics || dtMs <= 0) return;
    this.pool.step({ dtMs, windX: this.lastHitstopWindX, windY: 0, inHitstop: true, ambientPhysics: true });
    for (let f = 0; f < 2; f += 1) {
      const slot = this.slots[f]!;
      if (slot.archetypeId === 'FloatingCaster' && !slot.deadFrozen) stepFloatingCasterHover(slot.hover, dtMs, true);
    }
    this.syncChainReadouts(); this.syncStats();
  }

  private updateFighterAnchors(slot: MutableFighterSlot, frame: SolvedSkeletonFrame, wear: SecondaryWearState, isDeadFallen: boolean): void {
    slot.snapshot.facing = frame.facing;
    if (slot.deadFrozen && !isDeadFallen) { slot.deadFrozen = false; slot.deadSettleMs = 0; }
    slot.snapshot.deadFrozen = slot.deadFrozen;
    if (slot.deadFrozen) return;
    for (let i = 0; i < slot.chains.length; i += 1) {
      const ch = slot.chains[i];
      if (!ch) continue;
      computeAnchor(frame, ch.role, this.anchorScratch);
      ch.anchorX = this.anchorScratch.x; ch.anchorY = this.anchorScratch.y;
      this.pool.setChainAnchor(ch.handle, this.anchorScratch.x, this.anchorScratch.y, frame.facing);
      if (ch.kind === 'cloth') {
        this.pool.setChainWearState(ch.handle, isDeadFallen ? 'complete' : wear);
        ch.wearState = wear; ch.isTatteredSplitActive = !isDeadFallen && wear === 'tattered';
      }
    }
  }

  private lockDeadFrozen(slot: MutableFighterSlot): void {
    slot.deadFrozen = true; slot.snapshot.deadFrozen = true;
    for (let i = 0; i < slot.chains.length; i += 1) {
      const ch = slot.chains[i];
      if (!ch) continue;
      this.pool.readChainNodes(ch.handle, ch.frozenNodesXY);
      ch.isTatteredSplitActive = false; ch.hemSplitXY.fill(0);
    }
  }

  private stepFloatingHoverSlot(
    slot: MutableFighterSlot, frame: SolvedSkeletonFrame,
    isFloored: boolean, isReigniting: boolean, isDeadFallen: boolean, simDtMs: number,
  ): void {
    if (frame.archetype.id !== 'FloatingCaster') {
      slot.hoverVisual.active = false; slot.hoverVisual.groundWakeIntensity = 0; slot.hoverVisual.hoverRenderOffsetY = 0;
      return;
    }
    if (isDeadFallen) {
      const h = slot.hover;
      h.suspensionDisabled = true; h.reignitionActive = false; h.altitudePx = 0; h.vyPxS = 0;
      h.worldY = ARENA_FLOOR_Y; h.groundWakeIntensity = 0; h.groundWakeOffsetPx = 0; h.robeHemLiftProgress = 0;
      slot.palmPulseActive = false; slot.wasFloored = true;
      this.syncHoverVisual(slot, frame, true);
      return;
    }
    if (isFloored) { slot.hover.suspensionDisabled = true; slot.wasFloored = true; }
    else if (slot.wasFloored) {
      slot.wasFloored = false; triggerArcaneReignition(slot.hover);
      slot.palmPulseActive = true; slot.palmPulseElapsedMs = 0;
    } else if (slot.hover.suspensionDisabled && !isReigniting) { slot.hover.suspensionDisabled = false; }

    if (this.ambientPhysics || slot.hover.reignitionActive || slot.hover.suspensionDisabled) {
      stepFloatingCasterHover(slot.hover, simDtMs, false);
    }
    if (slot.palmPulseActive) {
      slot.palmPulseElapsedMs += simDtMs;
      if (slot.palmPulseElapsedMs >= PALM_PULSE_VISUAL_MS) slot.palmPulseActive = false;
    }
    this.syncHoverVisual(slot, frame, false);
  }

  private syncHoverVisual(slot: MutableFighterSlot, frame: SolvedSkeletonFrame, isDeadFallen: boolean): void {
    const hv = slot.hoverVisual; const h = slot.hover; const isCaster = frame.archetype.id === 'FloatingCaster';
    hv.active = isCaster; hv.altitudePx = h.altitudePx; hv.worldY = h.worldY;
    hv.suspensionDisabled = h.suspensionDisabled; hv.suspensionStrength = h.suspensionStrength;
    hv.reignitionActive = h.reignitionActive;
    hv.reignitionProgress = h.reignitionDurationMs > 0 ? Math.min(1, h.reignitionElapsedMs / h.reignitionDurationMs) : 0;
    hv.palmPulseActive = slot.palmPulseActive || h.palmPulseTriggered;
    hv.palmPulseProgress = Math.min(1, slot.palmPulseElapsedMs / PALM_PULSE_VISUAL_MS);
    hv.robeHemLiftProgress = h.robeHemLiftProgress;
    hv.groundWakeOffsetPx = this.ambientPhysics && !isDeadFallen ? h.groundWakeOffsetPx : 0;
    hv.groundWakeIntensity = this.ambientPhysics && !isDeadFallen ? h.groundWakeIntensity : 0;
    const diff = -(h.altitudePx - (frame.archetype.hoverBasePx + frame.pose.hoverOffsetPx));
    hv.hoverRenderOffsetY = (!isCaster || isDeadFallen || !this.ambientPhysics || frame.collapseProgress > 0.05)
      ? 0 : (diff < -4 ? -4 : diff > 4 ? 4 : diff);
  }

  private updateMotionBlur(
    slot: MutableFighterSlot, frame: SolvedSkeletonFrame, rootVx: number,
    dtSec: number, inForwardDash: boolean, inPeakSwing: boolean,
  ): void {
    const hm = frame.sockets.hand_main; const rootY = -frame.airborneLiftPx;
    let rootVy = 0; let handVx = 0; let handVy = 0;
    if (slot.hasPrev && dtSec > 1e-4) {
      rootVy = (rootY - slot.prevRootY) / dtSec; handVx = (hm.x - slot.prevHandX) / dtSec; handVy = (hm.y - slot.prevHandY) / dtSec;
    }
    slot.prevRootY = rootY; slot.prevHandX = hm.x; slot.prevHandY = hm.y; slot.hasPrev = true;
    if (!this.ambientPhysics || slot.deadFrozen || (!inForwardDash && !inPeakSwing)) {
      sampleSteppedMotionBlur('melee_dash_swing', 0, 0, slot.blurSample);
      return;
    }
    let effVx = inForwardDash ? rootVx : 0; let effVy = inForwardDash ? rootVy : 0;
    if (inPeakSwing && Math.hypot(handVx, handVy) > Math.hypot(effVx, effVy)) { effVx = handVx; effVy = handVy; }
    sampleSteppedMotionBlur('melee_dash_swing', effVx, effVy, slot.blurSample);
  }

  private syncChainReadouts(): void {
    for (let f = 0; f < 2; f += 1) {
      const slot = this.slots[f]!;
      slot.snapshot.usedNodes = this.pool.getUsedNodeCount(slot.fighterIndex);
      for (let i = 0; i < slot.chains.length; i += 1) {
        const ch = slot.chains[i];
        if (!ch) continue;
        if (slot.deadFrozen) { ch.nodesXY.set(ch.frozenNodesXY); ch.hemSplitXY.fill(0); }
        else {
          this.pool.readChainNodes(ch.handle, ch.nodesXY);
          if (ch.kind === 'cloth') this.pool.readClothHemSplitOffsets(ch.handle, ch.hemSplitXY);
        }
      }
    }
  }

  private syncStats(): void {
    this.pool.getPoolStats(this.statsScratch);
    this.sceneSnapshot.ambientPhysics = this.ambientPhysics;
    this.sceneSnapshot.clothStepCount = this.statsScratch.clothStepCount;
    this.sceneSnapshot.microStepCount = this.statsScratch.microStepCount;
  }
}
