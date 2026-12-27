import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X, PORTRAIT_HERO_X } from '../src/presentation/battle/choreographer.ts';
import {
  RANGED_GRAZE_DISTANCE_T,
  RANGED_WHIFF_DISTANCE_T,
  computeRangedAimAngle,
} from '../src/presentation/battle/ranged_runner.ts';
import { getTomeTelekineticJoltPeakPx } from '../src/presentation/battle/tome_runner.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { DESKTOP_RUNWAY_BOUNDS, PORTRAIT_RUNWAY_BOUNDS } from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  TOME_BACKLASH_CLIP,
  TOME_CRIT_CLIP,
  TOME_CRIT_GUARD_BREAK_DURATION_MS,
  TOME_CRIT_MANDALA_END_MS,
  TOME_CRIT_MANDALA_START_MS,
  TOME_GRAZE_CLIP,
  TOME_IDLE_CLIP,
  TOME_NORMAL_CLIP,
  TOME_VICTORY_DURATION_MS,
  TOME_VICTORY_FLOURISH_CLIP,
  TOME_WHIFF_CLIP,
} from '../src/presentation/render/clips/tome_clips.ts';
import { DualBufferCompositor, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SkeletonRig,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import {
  TOME_FLOURISH_EMBER_COUNT,
  TOME_FLOURISH_SNAP_MS,
  TOME_GRAND_MANDALA_DIAMETER_PX,
  TOME_NORMAL_PARCHMENT_STRIP_COUNT,
  TOME_NORMAL_SEAL_DIAMETER_PX,
  renderTomeFlourishFx,
  sampleTomeBookSnapDust,
  sampleTomeBookSnapEmbers,
} from '../src/presentation/render/tome_fx.ts';
import { renderMeleeWeapon } from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  nowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), tick.hitstopActive);
    remaining -= dt;
  }
}

describe('Pass 2B-R2 — Tome Registration, Pacing & Hovering Grimoire Anatomy', () => {
  it('registers all 7 Tome clips, locks Normal (~1.55s) & 3-hit Crit (0.20/0.20/0.60, isContinuousRanged, 360-440ms gap, ~2.9s) and >= 1.95s Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('tome', slot)).toBe(true);
    }

    expect([
      TOME_IDLE_CLIP,
      TOME_NORMAL_CLIP,
      TOME_CRIT_CLIP,
      TOME_GRAZE_CLIP,
      TOME_WHIFF_CLIP,
      TOME_BACKLASH_CLIP,
      TOME_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(TOME_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1950);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('tome')).toBe(2000);

    const def = getWeaponById('tome');
    expect(def.category).toBe('RANGED');
    expect(def.normalScript.dashMs).toBe(0);
    expect(def.normalScript.hits).toHaveLength(1);
    const normReal = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normReal).toBeGreaterThanOrEqual(1480);
    expect(normReal).toBeLessThanOrEqual(1620);

    const crit = def.critScript;
    expect(crit.dashMs).toBe(0);
    expect(crit.isContinuousRanged).toBe(true);
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.6, 6);
    const sum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(180);

    const gap23 = crit.hits[2]!.t - crit.hits[1]!.t;
    expect(gap23).toBeGreaterThanOrEqual(360);
    expect(gap23).toBeLessThanOrEqual(440);
    expect(TOME_CRIT_MANDALA_END_MS - TOME_CRIT_MANDALA_START_MS).toBe(390);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critReal = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critReal).toBeGreaterThanOrEqual(2820);
    expect(critReal).toBeLessThanOrEqual(2980);
  });

  it('enforces <= 0.55 rad wrist cap, 0 AnatomyProfile violations across all 7 Tome clips, tipY <= FLOOR_Y - 2, 6-8px Crit hover lift, closed 0.68x back holster, and Backlash rootOffsetX === 0', () => {
    expect(WEAPON_PHYSICS_PROFILES.tome.wristLockCapRad).toBe(0.55);

    const allClips = [
      TOME_IDLE_CLIP,
      TOME_NORMAL_CLIP,
      TOME_CRIT_CLIP,
      TOME_GRAZE_CLIP,
      TOME_WHIFF_CLIP,
      TOME_BACKLASH_CLIP,
      TOME_VICTORY_FLOURISH_CLIP,
    ];
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });

    for (const clip of allClips) {
      for (let t = 0; t <= clip.durationMs; t += 25) {
        const sample = sampleAnimClip(clip, t);
        const violations: AnatomyViolation[] = [];
        const res = applySampledClipToRig(rig, 'tome', sample, 0, 0, 0, 0, 0, violations);
        expect(violations, `${clip.id}@${t}ms`).toHaveLength(0);
        expect(res.violations ?? [], `${clip.id}@${t}ms`).toHaveLength(0);

        const hand = rig.getSockets().hand_main;
        const tipY = hand.y + Math.sin(res.weaponAngleRad) * 12;
        expect(tipY, `${clip.id}@${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      }
    }

    for (const kf of TOME_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome' });
    choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit' });
    let peakHoverLiftPx = 0;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, 1500, 10, nowRef, (snap) => {
      const lift = snap.ranged?.tome?.grimoire?.hoverLiftPx ?? 0;
      if (lift > peakHoverLiftPx) peakHoverLiftPx = lift;
    });
    expect(peakHoverLiftPx).toBeGreaterThanOrEqual(6.0);
    expect(peakHoverLiftPx).toBeLessThanOrEqual(8.5);

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'tome',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'equipped',
    });
    let eqPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) eqPixels += 1;
    }
    expect(eqPixels).toBeGreaterThan(55);

    comp.clear('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'tome',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'back_holster',
      perspectiveState: 'holstered',
    });
    let holsterPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) holsterPixels += 1;
    }
    expect(holsterPixels).toBeGreaterThan(20);
    expect(holsterPixels).toBeLessThan(eqPixels);
  });
});

describe('Pass 2B-R2 — Oversized Seals, Parchment Strips, Standing Recoil & Upward Boss Aim', () => {
  it('verifies oversized 22-28px Normal seal + 3-4 parchment strips + 34-40px Grand Mandala, standing cast recoil inside Desktop/Portrait bounds, and exact Impact Gate arrival parity', () => {
    expect(TOME_NORMAL_SEAL_DIAMETER_PX).toBeGreaterThanOrEqual(22);
    expect(TOME_NORMAL_SEAL_DIAMETER_PX).toBeLessThanOrEqual(28);
    expect(TOME_GRAND_MANDALA_DIAMETER_PX).toBeGreaterThanOrEqual(34);
    expect(TOME_GRAND_MANDALA_DIAMETER_PX).toBeLessThanOrEqual(40);
    expect(TOME_NORMAL_PARCHMENT_STRIP_COUNT).toBeGreaterThanOrEqual(3);
    expect(TOME_NORMAL_PARCHMENT_STRIP_COUNT).toBeLessThanOrEqual(4);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome', lanePreset: 'desktop' });
    const normScript = choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Normal' });

    let maxForwardX = DESKTOP_HERO_X;
    let maxRecoilBackPx = 0;
    let sawNormalSeal = false;
    let peakStripCount = 0;
    let sealDiameterSeen = 0;
    const nowRef = { now: 1000 };

    stepChoreo(clock, choreo, 2100, 10, nowRef, (snap) => {
      if (snap.attacker.x > maxForwardX) maxForwardX = snap.attacker.x;
      const back = DESKTOP_HERO_X - snap.attacker.x;
      if (back > maxRecoilBackPx) maxRecoilBackPx = back;
      expect(snap.attacker.x).toBeGreaterThanOrEqual(DESKTOP_RUNWAY_BOUNDS.minX);
      expect(snap.attacker.x).toBeLessThanOrEqual(DESKTOP_RUNWAY_BOUNDS.maxX);
      const seal = snap.ranged?.tome?.seals[0];
      if (seal) {
        sawNormalSeal = true;
        sealDiameterSeen = Math.max(sealDiameterSeen, seal.diameterPx);
      }
      const stripLen = snap.ranged?.tome?.parchmentStrips.length ?? 0;
      if (stripLen > peakStripCount) peakStripCount = stripLen;
    });

    const finalNorm = choreo.getSnapshot();
    expect(maxForwardX).toBeLessThanOrEqual(DESKTOP_HERO_X + 0.01);
    expect(maxRecoilBackPx).toBeGreaterThanOrEqual(1.0);
    expect(maxRecoilBackPx).toBeLessThanOrEqual(3.5);
    expect(sawNormalSeal).toBe(true);
    expect(sealDiameterSeen).toBeGreaterThanOrEqual(22);
    expect(sealDiameterSeen).toBeLessThanOrEqual(28);
    expect(peakStripCount).toBeGreaterThanOrEqual(3);
    expect(peakStripCount).toBeLessThanOrEqual(4);
    expect(finalNorm.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(finalNorm.triggeredGates).toHaveLength(1);
    expect(Math.abs(finalNorm.triggeredGates[0]!.firedAtActionMs - getHitAbsoluteTimeMs(normScript, 0))).toBeLessThanOrEqual(12);

    choreo.setLanePreset('portrait');
    const critScript = choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit' });
    let sawMandalaBloom = false;
    let sawMandalaSlam = false;
    let mandalaDiamSeen = 0;
    let maxCritRecoil = 0;

    stepChoreo(clock, choreo, 3400, 10, nowRef, (snap) => {
      expect(snap.attacker.x).toBeGreaterThanOrEqual(PORTRAIT_RUNWAY_BOUNDS.minX);
      expect(snap.attacker.x).toBeLessThanOrEqual(PORTRAIT_RUNWAY_BOUNDS.maxX);
      expect(snap.attacker.x).toBeLessThanOrEqual(PORTRAIT_HERO_X + 0.01);
      const back = PORTRAIT_HERO_X - snap.attacker.x;
      if (back > maxCritRecoil) maxCritRecoil = back;
      const m = snap.ranged?.tome?.mandala;
      if (m) {
        mandalaDiamSeen = Math.max(mandalaDiamSeen, m.diameterPx);
        if (m.phase === 'bloom') sawMandalaBloom = true;
        if (m.phase === 'slam') sawMandalaSlam = true;
      }
    });

    const finalCrit = choreo.getSnapshot();
    expect(maxCritRecoil).toBeGreaterThanOrEqual(2.5);
    expect(maxCritRecoil).toBeLessThanOrEqual(5.5);
    expect(sawMandalaBloom).toBe(true);
    expect(sawMandalaSlam).toBe(true);
    expect(mandalaDiamSeen).toBeGreaterThanOrEqual(34);
    expect(mandalaDiamSeen).toBeLessThanOrEqual(40);
    expect(finalCrit.attacker.x).toBeCloseTo(PORTRAIT_HERO_X, 1);
    expect(finalCrit.triggeredGates).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs(finalCrit.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(critScript, i))).toBeLessThanOrEqual(12);
    }
  });

  it('aims upward at HeavyBrute and ColossalPinnacle with zero attacker jumps', () => {
    const sampleAim = (target: SkeletonArchetypeId): { readonly minAim: number; readonly maxLift: number } => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome', defenderArchetype: target });
      choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Normal' });
      let minAim = Infinity;
      let maxLift = 0;
      stepChoreo(clock, choreo, 1800, 10, { now: 1000 }, (snap) => {
        if (snap.ranged && snap.ranged.aimAngleRad < minAim) minAim = snap.ranged.aimAngleRad;
        if (snap.attacker.airborneLiftPx > maxLift) maxLift = snap.attacker.airborneLiftPx;
      });
      return { minAim, maxLift };
    };

    const hum = sampleAim('Humanoid');
    const brute = sampleAim('HeavyBrute');
    const pinnacle = sampleAim('ColossalPinnacle');

    expect(brute.minAim).toBeLessThan(0);
    expect(brute.minAim).toBeLessThan(hum.minAim);
    expect(brute.maxLift).toBe(0);
    expect(pinnacle.minAim).toBeLessThan(-0.08);
    expect(pinnacle.minAim).toBeLessThan(brute.minAim);
    expect(pinnacle.maxLift).toBe(0);
    expect(computeRangedAimAngle(340, 130, 140, 194, -1)).toBeGreaterThan(0.15);
  });
});

describe('Pass 2B-R2 — Grounded Failures, Overhead desperate_guard_break, Telekinetic Y-Jolt, Skid, Shatter & Book-Snap Flourish', () => {
  it('runs Whiff t=0.25 ink-smoke sputter (0 dodge, 0 hitstop), Graze t=0.85 early fracture across Humanoid/HeavyBrute/ColossalPinnacle (0ms hitstop), and Backlash at rootOffsetX === 0', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome', defenderArchetype: 'Humanoid' });
    const nowRef = { now: 1000 };

    choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Whiff' });
    let whiffStartX = 0;
    let whiffPeakX = 0;
    let sawWhiffSeal = false;
    let sawWhiffClosedBook = false;
    let sawWhiffHitstop = false;
    stepChoreo(clock, choreo, 1400, 10, nowRef, (snap, hs) => {
      if (hs) sawWhiffHitstop = true;
      const seal = snap.ranged?.tome?.seals[0];
      if (seal && seal.kind === 'tome_whiff_seal') {
        if (!sawWhiffSeal) whiffStartX = seal.x;
        sawWhiffSeal = true;
        if (seal.x > whiffPeakX) whiffPeakX = seal.x;
      }
      if (snap.ranged?.tome?.grimoire?.state === 'closed') sawWhiffClosedBook = true;
    });
    const defCenter = choreo.getDefenderRig().getSockets().hurtbox.centerX;
    const expectedWhiffX = whiffStartX + (defCenter - whiffStartX) * RANGED_WHIFF_DISTANCE_T;
    expect(sawWhiffSeal).toBe(true);
    expect(sawWhiffClosedBook).toBe(true);
    expect(Math.abs(whiffPeakX - expectedWhiffX)).toBeLessThanOrEqual(10);
    expect(sawWhiffHitstop).toBe(false);
    expect(choreo.getSnapshot().dodgeStepCount).toBe(0);

    for (const arch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as const) {
      choreo.setDefenderArchetype(arch);
      choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Graze' });
      let grazePeakX = 0;
      let grazeHitstop = false;
      const frontEdgeX = choreo.getDefenderRig().getSockets().hurtbox.x;
      stepChoreo(clock, choreo, 1600, 10, nowRef, (snap, hs) => {
        if (hs) grazeHitstop = true;
        const seal = snap.ranged?.tome?.seals[0];
        if (seal && seal.x > grazePeakX) grazePeakX = seal.x;
      });
      const bodyHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
      expect(RANGED_GRAZE_DISTANCE_T).toBe(0.85);
      expect(grazeHitstop, `${arch} graze 0ms hitstop`).toBe(false);
      expect(grazePeakX, `${arch} fractures short of front armor`).toBeLessThan(frontEdgeX);
      expect(frontEdgeX - grazePeakX, `${arch} close to front edge`).toBeLessThan(bodyHalfW + 34);
    }

    choreo.setDefenderArchetype('Humanoid');
    choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Backlash' });
    let sawBacklashFlare = false;
    stepChoreo(clock, choreo, 1000, 10, nowRef, (snap) => {
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      if (snap.ranged?.tome?.grimoire?.isBacklashFlare) sawBacklashFlare = true;
    });
    expect(sawBacklashFlare).toBe(true);
  });

  it('triggers overhead desperate_guard_break (0 silver dome, 0 silver ghosts, 5 skeletons), Hit-3 telekinetic -6/-3/-1.5px Y-jolt (suppressed on Dodge) & +16px/+8px standing skid', () => {
    const archetypes: readonly SkeletonArchetypeId[] = [
      'Humanoid',
      'HeavyBrute',
      'FloatingCaster',
      'ClockworkConstruct',
      'ColossalPinnacle',
    ];
    for (const arch of archetypes) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit' });

      let sawGuardBreak = false;
      let sawWardPane = false;
      let sawSilverDome = false;
      let sawSilverGhosts = false;
      let peakJoltLift = 0;

      stepChoreo(clock, choreo, 3400, 10, { now: 1000 }, (snap) => {
        if (snap.activeDefenderCue?.kind === 'desperate_guard_break') {
          sawGuardBreak = true;
          if (snap.activeDefenderCue.emitsCrackingWardPane) sawWardPane = true;
          if (snap.activeDefenderCue.emitsSilverDome) sawSilverDome = true;
          if (snap.activeDefenderCue.emitsSilverGhosts) sawSilverGhosts = true;
        }
        if (snap.defender.airborneLiftPx > peakJoltLift) peakJoltLift = snap.defender.airborneLiftPx;
      });

      expect(sawGuardBreak, `${arch} desperate_guard_break`).toBe(true);
      expect(sawSilverDome, `${arch} 0 silver dome`).toBe(false);
      expect(sawSilverGhosts, `${arch} 0 silver ghosts`).toBe(false);
      if (arch === 'FloatingCaster') expect(sawWardPane, 'FloatingCaster cracking ward pane').toBe(true);

      const expectedPeak = getTomeTelekineticJoltPeakPx(arch);
      expect(peakJoltLift, `${arch} telekinetic jolt peak`).toBeGreaterThanOrEqual(expectedPeak * 0.8);
      expect(peakJoltLift, `${arch} telekinetic jolt cap`).toBeLessThanOrEqual(expectedPeak + 0.25);
      expect(choreo.getSnapshot().defender.airborneLiftPx).toBe(0);
    }

    expect(TOME_CRIT_GUARD_BREAK_DURATION_MS).toBeGreaterThanOrEqual(140);
    expect(getTomeTelekineticJoltPeakPx('Humanoid')).toBe(6);
    expect(getTomeTelekineticJoltPeakPx('HeavyBrute')).toBe(3);
    expect(getTomeTelekineticJoltPeakPx('ColossalPinnacle')).toBe(1.5);

    const checkSkid = (preset: 'desktop' | 'portrait', minPx: number, maxPx: number): void => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'tome', defenderArchetype: 'Humanoid', lanePreset: preset,
      });
      choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit' });
      let peakSkid = 0;
      stepChoreo(clock, choreo, 3400, 10, { now: 1000 }, (snap) => {
        if (snap.defenderSkidDistancePx > peakSkid) peakSkid = snap.defenderSkidDistancePx;
      });
      expect(peakSkid).toBeGreaterThanOrEqual(minPx);
      expect(peakSkid).toBeLessThanOrEqual(maxPx);
    };
    checkSkid('desktop', 13.5, 18.5);
    checkSkid('portrait', 6.5, 10.0);

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgePools = createRenderPools();
    const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: dodgePools, attackerWeapon: 'tome' });
    dodgeChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', forceDodge: true });
    let dodgePeakLift = 0;
    let dodgePeakSkid = 0;
    stepChoreo(dodgeClock, dodgeChoreo, 3400, 10, { now: 1000 }, (snap) => {
      if (snap.defender.airborneLiftPx > dodgePeakLift) dodgePeakLift = snap.defender.airborneLiftPx;
      if (snap.defenderSkidDistancePx > dodgePeakSkid) dodgePeakSkid = snap.defenderSkidDistancePx;
    });
    expect(dodgePeakLift).toBe(0);
    expect(dodgePeakSkid).toBe(0);
  });

  it('shatters Tome rune seal along Silver Block / Golden Ward dome normal into 3-4 shards (y <= FLOOR_Y, clean fade) and renders 2.0s Book-Snap flourish dust + 6-10 golden embers', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome' });

    const params = choreo.triggerRangedBlockShatter({
      projectileKind: 'tome_rune',
      impactX: 310,
      impactY: 174,
      incomingVx: 230,
      incomingVy: -10,
      normalX: -0.94,
      normalY: -0.34,
      impactSeed: 42,
    });
    expect(params.isArcaneShatter).toBe(true);
    expect(params.recommendedShardCount).toBe(4);

    let maxShardsSeen = 0;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, 1200, 12, nowRef, (snap) => {
      const shards = snap.ranged?.shatterShards ?? [];
      if (shards.length > maxShardsSeen) maxShardsSeen = shards.length;
      for (const sh of shards) {
        expect(sh.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
        expect(sh.isTomeRune).toBe(true);
      }
    });
    expect(maxShardsSeen).toBeGreaterThanOrEqual(3);
    expect(maxShardsSeen).toBeLessThanOrEqual(4);
    expect(choreo.getSnapshot().ranged?.shatterShards ?? []).toHaveLength(0);

    const dustAtSnap = sampleTomeBookSnapDust({ elapsedMs: TOME_FLOURISH_SNAP_MS + 80, durationMs: 2000, bookX: 160, bookY: 192, facing: 1 });
    const embersAtSnap = sampleTomeBookSnapEmbers({ elapsedMs: TOME_FLOURISH_SNAP_MS + 80, durationMs: 2000, bookX: 160, bookY: 192, facing: 1 });
    expect(dustAtSnap.length).toBeGreaterThanOrEqual(8);
    expect(embersAtSnap.length).toBe(TOME_FLOURISH_EMBER_COUNT);
    expect(embersAtSnap.length).toBeGreaterThanOrEqual(6);
    expect(embersAtSnap.length).toBeLessThanOrEqual(10);

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderTomeFlourishFx(comp, { elapsedMs: TOME_FLOURISH_SNAP_MS + 70, durationMs: 2000, bookX: 160, bookY: 192, facing: 1 });
    let drawn = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) drawn += 1;
    }
    expect(drawn).toBeGreaterThan(25);
    expect(comp.countLitPixels()).toBeGreaterThan(20);

    choreo.playVictoryFlourish();
    let sawClosedBook = false;
    let sawReopenedBook = false;
    stepChoreo(clock, choreo, 2100, 20, nowRef, (snap) => {
      if (snap.victoryFlourishRunning) {
        const st = snap.ranged?.tome?.grimoire?.state;
        if (snap.victoryFlourishElapsedMs >= 640 && snap.victoryFlourishElapsedMs <= 1450 && st === 'closed') sawClosedBook = true;
        if (snap.victoryFlourishElapsedMs >= 1650 && st === 'open') sawReopenedBook = true;
      }
    });
    expect(sawClosedBook).toBe(true);
    expect(sawReopenedBook).toBe(true);

    const biome = BIOMES[0]!;
    comp.clear('#101018');
    renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
    expect(comp.countLitPixels()).toBeGreaterThan(0);
  });
});
