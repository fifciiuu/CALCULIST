import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  GREATSWORD_BACKLASH_CLIP,
  GREATSWORD_CRIT_CLIP,
  GREATSWORD_GRAZE_CLIP,
  GREATSWORD_IDLE_ANGLE_RAD,
  GREATSWORD_IDLE_CLIP,
  GREATSWORD_NORMAL_CLIP,
  GREATSWORD_VICTORY_DURATION_MS,
  GREATSWORD_VICTORY_FLOURISH_CLIP,
  GREATSWORD_VICTORY_PLANT_X,
  GREATSWORD_VICTORY_REGRIP_MS,
  GREATSWORD_VICTORY_RELEASE_MS,
  GREATSWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/greatsword_clips.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
  toPx,
} from '../src/presentation/render/compositor.ts';
import {
  GREATSWORD_HAND_DUST_CLAP1_MS,
  GREATSWORD_HAND_DUST_CLAP2_MS,
  sampleGreatswordHandDustMotes,
} from '../src/presentation/render/flourish_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import type { SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import {
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
  renderPinnedWorldWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  nowRef = { now: 1000 },
  onStep?: (snap: BattleSceneSnapshot, hitstop: boolean) => void,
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

function getGsAxis(snap: BattleSceneSnapshot): { readonly angleRad: number; readonly gripLenPx: number } {
  const s = snap.attacker.frame.sockets;
  const axis = computeTwoHandPommelAxis(s.hand_main, s.hand_off, snap.attacker.facing);
  return { angleRad: axis.angleRad, gripLenPx: axis.gripLenPx };
}

function wrapDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

describe('Pass 2B-POLISH-3 — 1. Calm Low Rear-Drag Idle, Zero-Snap Glow-Swap & Steady Sprint Drag', () => {
  it('grounds Greatsword idle low near the rear hip/thigh with downward-back slope, <0.5px/<0.02rad Glow-Swap parity, and steady 0-85% dash carry', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'greatsword' });
    const idleSnap = idleChoreo.getSnapshot();
    const idleS = idleSnap.attacker.frame.sockets;
    const idleAxis = getGsAxis(idleSnap);
    const idleTip = getWeaponTipWorld('greatsword', idleS.hand_main.x, idleS.hand_main.y, idleAxis.angleRad, 1, 'profile');

    expect(idleS.hand_main.y).toBeGreaterThan(idleS.torso.y + 4);
    expect(idleS.hand_off.y).toBeGreaterThan(idleS.torso.y + 2);
    expect(Math.cos(idleAxis.angleRad)).toBeLessThan(-0.85);
    expect(Math.sin(idleAxis.angleRad)).toBeGreaterThan(0.2);
    expect(idleTip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
    expect(idleTip.y).toBeGreaterThanOrEqual(ARENA_FLOOR_Y - 7);
    expect(wrapDelta(idleAxis.angleRad, GREATSWORD_IDLE_ANGLE_RAD)).toBeLessThan(0.02);

    const idleArm = idleSnap.attacker.frame.frontArmLocal;
    expect(idleArm.foreAngleRad - idleArm.upperAngleRad).toBeGreaterThan(1.0);

    for (const [fromW, toW] of [
      ['sword', 'greatsword'],
      ['greatsword', 'sword'],
      ['axe', 'greatsword'],
      ['greatsword', 'spear'],
    ] as const) {
      const sClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const sChoreo = new BattleChoreographer({ clock: sClock, pools: createRenderPools(), attackerWeapon: fromW });
      const beforeStart = sChoreo.getSnapshot().attacker.frame.sockets.hand_main;
      sChoreo.playEquipSwap(toW, true, 'standard');
      const atStart = sChoreo.getSnapshot().attacker.frame.sockets.hand_main;
      expect(Math.hypot(atStart.x - beforeStart.x, atStart.y - beforeStart.y), `${fromW}->${toW} t=0 snap`).toBeLessThan(0.5);

      let preSnap: BattleSceneSnapshot | null = null;
      let postSnap: BattleSceneSnapshot | null = null;
      stepChoreo(sClock, sChoreo, 700, 10, { now: 1000 }, (s) => {
        if (s.equipSwapRunning) preSnap = s;
        else if (preSnap && !postSnap) postSnap = s;
      });
      expect(preSnap).not.toBeNull();
      expect(postSnap).not.toBeNull();
      const preH = preSnap!.attacker.frame.sockets.hand_main;
      const postH = postSnap!.attacker.frame.sockets.hand_main;
      expect(Math.hypot(postH.x - preH.x, postH.y - preH.y), `${fromW}->${toW} end hand`).toBeLessThan(0.5);
      if (toW === 'greatsword') {
        expect(wrapDelta(getGsAxis(postSnap!).angleRad, getGsAxis(preSnap!).angleRad)).toBeLessThan(0.02);
        expect(wrapDelta(getGsAxis(postSnap!).angleRad, idleAxis.angleRad)).toBeLessThan(0.02);
      }
    }

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'greatsword' });
      const script = choreo.playMeleeAction({ weaponId: 'greatsword', verdict, targetHp: 500, targetMaxHp: 500 });
      const startSnap = choreo.getSnapshot();
      const startS = startSnap.attacker.frame.sockets;
      expect(Math.hypot(startS.hand_main.x - idleS.hand_main.x, startS.hand_main.y - idleS.hand_main.y)).toBeLessThan(0.5);
      expect(Math.hypot(startS.hand_off.x - idleS.hand_off.x, startS.hand_off.y - idleS.hand_off.y)).toBeLessThan(0.5);
      expect(wrapDelta(getGsAxis(startSnap).angleRad, idleAxis.angleRad)).toBeLessThan(0.02);

      if (script.dashMs > 0) {
        const dash85 = script.windupMs + script.dashMs * 0.85;
        let maxDrift = 0;
        stepChoreo(clock, choreo, dash85 + 16, 8, { now: 1000 }, (s) => {
          if (s.actionElapsedMs <= dash85) {
            maxDrift = Math.max(maxDrift, wrapDelta(getGsAxis(s).angleRad, idleAxis.angleRad));
          }
        });
        expect(maxDrift, `${verdict} dash drift`).toBeLessThanOrEqual(0.12);
      }
    }
  });
});

describe('Pass 2B-POLISH-3 — 2. Dense 4ms VIOL 0 Sweep & Expressive Arm Extension', () => {
  it('stays strictly VIOL 0 at 4ms steps across all 7 Greatsword clips (landed & dodged) and unfolds lead elbow into <= 0.30 rad on active peaks', () => {
    expect(WEAPON_PHYSICS_PROFILES.greatsword.wristLockCapRad).toBe(0.22);

    const cases: readonly {
      readonly lane: 'desktop' | 'portrait';
      readonly arch: SkeletonArchetypeId;
      readonly scale: number;
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly forceDodge?: boolean;
      readonly durMs: number;
    }[] = [
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Normal', durMs: GREATSWORD_NORMAL_CLIP.durationMs + 120 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Crit', durMs: GREATSWORD_CRIT_CLIP.durationMs + 340 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.5, verdict: 'Crit', durMs: GREATSWORD_CRIT_CLIP.durationMs + 340 },
      { lane: 'desktop', arch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durMs: GREATSWORD_CRIT_CLIP.durationMs + 340 },
      { lane: 'portrait', arch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durMs: GREATSWORD_CRIT_CLIP.durationMs + 340 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Crit', forceDodge: true, durMs: GREATSWORD_CRIT_CLIP.durationMs + 60 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Graze', durMs: GREATSWORD_GRAZE_CLIP.durationMs + 40 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Whiff', durMs: GREATSWORD_WHIFF_CLIP.durationMs + 40 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Backlash', durMs: GREATSWORD_BACKLASH_CLIP.durationMs + 120 },
    ];

    for (const c of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock,
        pools: createRenderPools(),
        attackerWeapon: 'greatsword',
        defenderArchetype: c.arch,
        lanePreset: c.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.setPhysicsTuningScales({ whipLagScale: c.scale, overshootScale: c.scale });
      choreo.playMeleeAction({
        weaponId: 'greatsword',
        verdict: c.verdict,
        forceDodge: c.forceDodge,
        targetHp: 600,
        targetMaxHp: 600,
      });

      let violCount = 0;
      let firstViol = '';
      let minElbow = Number.POSITIVE_INFINITY;
      stepChoreo(clock, choreo, c.durMs, 4, { now: 1000 }, (s) => {
        const vs = choreo.getPhysicsTelemetry().violations;
        if (vs.length > 0 && firstViol === '') firstViol = `@${s.actionElapsedMs}ms ${JSON.stringify(vs[0])}`;
        violCount += vs.length;
        const arm = s.attacker.frame.frontArmLocal;
        const flex = arm.foreAngleRad - arm.upperAngleRad;
        if (flex < minElbow) minElbow = flex;
      });

      expect(violCount, `${c.verdict}/${c.arch}/${c.lane}/s=${c.scale}/d=${c.forceDodge} ${firstViol}`).toBe(0);
      if (c.verdict === 'Normal' || c.verdict === 'Crit' || c.verdict === 'Whiff') {
        expect(minElbow, `${c.verdict} lead elbow did not unfold`).toBeLessThanOrEqual(0.3);
      }
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: createRenderPools(), attackerWeapon: 'greatsword' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    let vicViols = 0;
    let firstVicViol = '';
    stepChoreo(vicClock, vicChoreo, GREATSWORD_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, (s) => {
      const vs = choreoViol(vicChoreo);
      if (vs.length > 0 && firstVicViol === '') firstVicViol = `@${s.victoryFlourishElapsedMs}ms ${JSON.stringify(vs[0])}`;
      vicViols += vs.length;
    });
    expect(vicViols, `victory_flourish ${firstVicViol}`).toBe(0);
    expect(GREATSWORD_IDLE_CLIP.keyframes.length).toBeGreaterThanOrEqual(5);
  });
});

function choreoViol(choreo: BattleChoreographer) {
  return choreo.getPhysicsTelemetry().violations;
}

describe('Pass 2B-POLISH-3 — 3. ColossalPinnacle Single-Knee Pancake, Boss-Aligned Hit-2 Slam & Outcome-Resolved Dodge', () => {
  it('drives ColossalPinnacle into a genuine deep single-knee drop (>=10px drop, grounded rear knee, braced lead knee) and aligns Hit-2 slam onto target front plane with zero Hero leg clipping', () => {
    for (const arch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'greatsword',
        defenderArchetype: arch,
      });
      const standFrame = choreo.getSnapshot().defender.frame;
      const standPelvisY = standFrame.pelvisLocalY;
      const standHeadY = standFrame.sockets.head.y;
      const defFrontX = standFrame.sockets.hurtbox.x;
      const defCenterX = standFrame.sockets.hurtbox.centerX;

      choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let minLegGap = Number.POSITIVE_INFINITY;
      let slamEntryX: number | null = null;
      let maxPelvisDrop = 0;
      let maxHeadDrop = 0;
      let maxRearKneeWorldY = 0;
      let maxLeadKneeAheadOfHip = 0;
      let sawPryClearOfHelmet = false;

      stepChoreo(clock, choreo, 4700, 10, { now: 1000 }, (s) => {
        const heroLeadFootX = s.attacker.x + Math.max(s.attacker.frame.frontLegLocal.ankleX, s.attacker.frame.backLegLocal.ankleX);
        const defFrontLegX = s.defender.x - Math.max(s.defender.frame.frontLegLocal.kneeX, s.defender.frame.backLegLocal.kneeX);
        if (s.actionRunning && s.defender.collapseProgress < 0.45) {
          minLegGap = Math.min(minLegGap, defFrontLegX - heroLeadFootX);
        }
        if (s.floorBurial?.active && slamEntryX === null) {
          slamEntryX = s.floorBurial.entryX;
        }
        if (s.actionElapsedMs >= 2100 && s.actionElapsedMs <= 2280) {
          const hm = s.attacker.frame.sockets.hand_main;
          const head = s.attacker.frame.sockets.head;
          if (hm.x > head.x + 4 && hm.y > head.y + 4) sawPryClearOfHelmet = true;
        }
        if (s.defenderPancakePhase === 'grounded_pancake') {
          const df = s.defender.frame;
          maxPelvisDrop = Math.max(maxPelvisDrop, df.pelvisLocalY - standPelvisY);
          maxHeadDrop = Math.max(maxHeadDrop, df.sockets.head.y - standHeadY);
          maxRearKneeWorldY = Math.max(maxRearKneeWorldY, df.floorY + df.frontLegLocal.kneeY);
          maxLeadKneeAheadOfHip = Math.max(maxLeadKneeAheadOfHip, df.backLegLocal.kneeX - df.backLegLocal.hipX);
        }
      });

      expect(minLegGap, `${arch} hero clipped into boss legs`).toBeGreaterThanOrEqual(8);
      expect(slamEntryX, `${arch} never buried Hit 2`).not.toBeNull();
      expect(slamEntryX!, `${arch} Hit 2 fell short of target front plane`).toBeGreaterThanOrEqual(defFrontX - 4);
      expect(slamEntryX!, `${arch} Hit 2 overshot past target center`).toBeLessThanOrEqual(defCenterX + 8);
      expect(sawPryClearOfHelmet, `${arch} pry-out blocked helmet`).toBe(true);

      if (arch === 'ColossalPinnacle') {
        expect(maxPelvisDrop).toBeGreaterThanOrEqual(11);
        expect(maxHeadDrop).toBeGreaterThanOrEqual(14);
        expect(maxRearKneeWorldY).toBeGreaterThanOrEqual(ARENA_FLOOR_Y - 4);
        expect(maxLeadKneeAheadOfHip).toBeGreaterThanOrEqual(8);
      }
      expect(choreo.getSnapshot().defender.collapseProgress).toBe(0);
      expect(choreo.getSnapshot().defender.isFallen).toBe(false);
    }
  });

  it('suppresses desperate_guard_break cleanly on Hit-2 Dodge (full and partial) while still slamming stone cleanly', () => {
    for (const mode of ['full', 'partial'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword', defenderArchetype: 'ColossalPinnacle' });
      choreo.playMeleeAction({
        weaponId: 'greatsword',
        verdict: 'Crit',
        forceDodge: mode === 'full',
        dodgedHitIndices: mode === 'partial' ? [1] : undefined,
        targetHp: 500,
        targetMaxHp: 500,
      });

      let sawGuardCue = false;
      let sawStoneBurial = false;
      let sawSilverGhosts = false;
      let sawPhaseAlpha = false;
      let sawPancake = false;

      stepChoreo(clock, choreo, 3800, 10, { now: 1000 }, (s) => {
        if (s.activeDefenderCue?.active) sawGuardCue = true;
        if (s.floorBurial?.active) sawStoneBurial = true;
        if (s.defender.dodgeGhosts.length >= 3) sawSilverGhosts = true;
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
        if (s.defenderPancakePhase && s.defenderPancakePhase !== 'none') sawPancake = true;
      });

      expect(sawGuardCue, `${mode} fired desperate_guard_break on dodged Hit 2`).toBe(false);
      expect(sawStoneBurial, `${mode} failed to slam empty stone`).toBe(true);
      expect(sawSilverGhosts).toBe(true);
      expect(sawPhaseAlpha).toBe(true);
      expect(sawPancake).toBe(false);
      const end = choreo.getSnapshot();
      expect(end.triggeredGates[1]!.dodged).toBe(true);
      if (mode === 'partial') {
        expect(end.triggeredGates[0]!.dodged).toBe(false);
        expect(end.defenderHp).toBeLessThan(500);
      } else {
        expect(end.defenderHp).toBe(500);
      }
    }
  });
});

describe('Pass 2B-POLISH-3 — 4. 3.5s Visible-Slab VICTORY_FLOURISH, Aligned Entry Debris, Zero Floating Star & Two-Hand Upper-Chest Dust-Off', () => {
  it('renders an unmistakably visible upright buried slab with <0.5px/<0.02rad handoff, aligned entry debris, zero sky star, and wide upper-chest 2H dust-off', () => {
    expect(GREATSWORD_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(3300);
    expect(GREATSWORD_VICTORY_FLOURISH_CLIP.durationMs).toBe(GREATSWORD_VICTORY_DURATION_MS);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.playVictoryFlourish();

    let prematureParticles = 0;
    pools.combatFxPool.forEachActive(() => {
      prematureParticles += 1;
    });
    expect(prematureParticles).toBe(0);

    const expectedEntryX = DESKTOP_HERO_X + GREATSWORD_VICTORY_PLANT_X;
    const snaps: {
      preRel: BattleSceneSnapshot | null;
      postRel: BattleSceneSnapshot | null;
      preReg: BattleSceneSnapshot | null;
      postReg: BattleSceneSnapshot | null;
    } = { preRel: null, postRel: null, preReg: null, postReg: null };
    let maxDebrisOffsetFromEntry = 0;
    let checkedDebris = false;
    let peakTwoHandSepPx = 0;
    let minClapSepPx = Number.POSITIVE_INFINITY;
    let sawHandsUpperChestOpenAir = false;
    let checkedVisibleSlab = false;
    let checkedNoFloatingStar = false;

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#000000';
    const bgAbgr = hexToAbgr(bgHex);
    const goldStarAbgr = hexToAbgr('#f2c14e');

    stepChoreo(clock, choreo, GREATSWORD_VICTORY_DURATION_MS + 100, 10, { now: 1000 }, (s) => {
      const t = s.victoryFlourishElapsedMs;
      if (t === GREATSWORD_VICTORY_RELEASE_MS - 10) snaps.preRel = s;
      if (t === GREATSWORD_VICTORY_RELEASE_MS) snaps.postRel = s;
      if (t === GREATSWORD_VICTORY_REGRIP_MS - 10) snaps.preReg = s;
      if (t === GREATSWORD_VICTORY_REGRIP_MS) snaps.postReg = s;

      if (!checkedDebris && t >= 730 && t <= 790 && pools.combatFxPool.getActiveCount() > 0) {
        let sumX = 0;
        let cnt = 0;
        pools.combatFxPool.forEachActive((fx) => {
          sumX += fx.x;
          cnt += 1;
        });
        if (cnt >= 6) {
          checkedDebris = true;
          maxDebrisOffsetFromEntry = Math.abs(sumX / cnt - expectedEntryX);
        }
      }

      if (t >= 1120 && t <= 2550) {
        expect(s.pinnedWorldWeapon).not.toBeNull();
        const hm = s.attacker.frame.sockets.hand_main;
        const ho = s.attacker.frame.sockets.hand_off;
        const torso = s.attacker.frame.sockets.torso;
        const sep = Math.hypot(ho.x - hm.x, ho.y - hm.y);
        if (sep > peakTwoHandSepPx) peakTwoHandSepPx = sep;
        if (sep < minClapSepPx) minClapSepPx = sep;
        if (sep >= 7 && hm.y <= torso.y + 4 && ho.y <= torso.y + 4 && ho.x > torso.x + 4) {
          sawHandsUpperChestOpenAir = true;
        }
      }

      if (!checkedVisibleSlab && t === 1600 && s.pinnedWorldWeapon) {
        checkedVisibleSlab = true;
        comp.clear(bgHex);
        renderPinnedWorldWeapon(comp, {
          weaponId: s.pinnedWorldWeapon.weaponId,
          worldX: s.pinnedWorldWeapon.worldX,
          worldY: s.pinnedWorldWeapon.worldY,
          angleRad: s.pinnedWorldWeapon.angleRad,
          facing: s.pinnedWorldWeapon.facing,
          biomeRimHex: '#a3b3cc',
          allowFloorBurial: true,
          floorY: ARENA_FLOOR_Y,
        });
        let abovePx = 0;
        let belowPx = 0;
        let minY = comp.height;
        let maxY = 0;
        for (let y = 0; y < comp.height; y += 1) {
          for (let x = 0; x < comp.width; x += 1) {
            if ((comp.colorPixels[y * comp.width + x] ?? 0) === bgAbgr) continue;
            if (y <= INTERNAL_FLOOR_Y) {
              abovePx += 1;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            } else {
              belowPx += 1;
            }
          }
        }
        expect(belowPx).toBe(0);
        expect(abovePx).toBeGreaterThanOrEqual(220);
        expect(maxY - minY).toBeGreaterThanOrEqual(45);
      }

      if (!checkedNoFloatingStar && t === 2350) {
        checkedNoFloatingStar = true;
        comp.clear(bgHex);
        renderBattleScene(comp, s, { biome: BIOMES[0]!, pools, drawBackdrop: (c) => c.clear(bgHex) });
        const bladePxX = toPx(expectedEntryX);
        let strayGoldStarPx = 0;
        for (let y = 0; y < INTERNAL_FLOOR_Y - 12; y += 1) {
          for (let x = 0; x < comp.width; x += 1) {
            if ((comp.colorPixels[y * comp.width + x] ?? 0) === goldStarAbgr && Math.abs(x - bladePxX) > 4) {
              strayGoldStarPx += 1;
            }
          }
        }
        expect(strayGoldStarPx).toBe(0);
      }
    });

    expect(checkedDebris).toBe(true);
    expect(maxDebrisOffsetFromEntry).toBeLessThanOrEqual(2.5);
    expect(checkedVisibleSlab).toBe(true);
    expect(checkedNoFloatingStar).toBe(true);
    expect(peakTwoHandSepPx).toBeGreaterThanOrEqual(6);
    expect(minClapSepPx).toBeLessThanOrEqual(2.2);
    expect(sawHandsUpperChestOpenAir).toBe(true);

    expect(snaps.preRel).not.toBeNull();
    expect(snaps.postRel?.pinnedWorldWeapon).not.toBeNull();
    const preRelAxis = getGsAxis(snaps.preRel!);
    const preRelH = snaps.preRel!.attacker.frame.sockets.hand_main;
    const pinnedRel = snaps.postRel!.pinnedWorldWeapon!;
    expect(Math.hypot(pinnedRel.worldX - preRelH.x, pinnedRel.worldY - preRelH.y)).toBeLessThan(0.5);
    expect(wrapDelta(pinnedRel.angleRad, preRelAxis.angleRad)).toBeLessThan(0.02);

    expect(snaps.preReg?.pinnedWorldWeapon).not.toBeNull();
    expect(snaps.postReg).not.toBeNull();
    const postRegAxis = getGsAxis(snaps.postReg!);
    const postRegH = snaps.postReg!.attacker.frame.sockets.hand_main;
    const pinnedReg = snaps.preReg!.pinnedWorldWeapon!;
    expect(Math.hypot(postRegH.x - pinnedReg.worldX, postRegH.y - pinnedReg.worldY)).toBeLessThan(0.5);
    expect(wrapDelta(postRegAxis.angleRad, pinnedReg.angleRad)).toBeLessThan(0.02);

    const clap1 = sampleGreatswordHandDustMotes({
      elapsedMs: GREATSWORD_HAND_DUST_CLAP1_MS + 60,
      durationMs: GREATSWORD_VICTORY_DURATION_MS,
      handsCenterX: 118,
      handsCenterY: 189,
      bladeAnchorX: expectedEntryX,
      bladeAnchorY: 188,
      bladePinned: true,
      facing: 1,
    });
    const clap2 = sampleGreatswordHandDustMotes({
      elapsedMs: GREATSWORD_HAND_DUST_CLAP2_MS + 60,
      durationMs: GREATSWORD_VICTORY_DURATION_MS,
      handsCenterX: 118,
      handsCenterY: 189,
      bladeAnchorX: expectedEntryX,
      bladeAnchorY: 188,
      bladePinned: true,
      facing: 1,
    });
    expect(clap1.length).toBeGreaterThanOrEqual(6);
    expect(clap2.length).toBeGreaterThanOrEqual(6);
  });
});

describe('Pass 2B-POLISH-3 — 5. Physical Heavy-Slab Greatsword Backlash', () => {
  it('executes over-committed forward heave into counterweight snag recoil at rootOffsetX === 0 with hilt sparks and lifted floater', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Backlash', totalDamage: 18, targetHp: 200, targetMaxHp: 200 });

    let maxForwardAngle = -99;
    let minRecoilLean = 99;
    let floaterSpawnY: number | null = null;
    let sawCrimsonHiltSpark = false;
    const expectedFloaterY = computeBacklashFloaterY(choreo.getAttackerRig());

    stepChoreo(clock, choreo, 950, 10, { now: 1000 }, (s) => {
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      expect(s.camera.x).toBe(0);
      if (s.actionRunning) {
        expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
        const ang = getGsAxis(s).angleRad;
        if (ang < Math.PI * 0.5 && ang > maxForwardAngle) maxForwardAngle = ang;
        if (s.attacker.frame.pose.torsoLeanRad < minRecoilLean) minRecoilLean = s.attacker.frame.pose.torsoLeanRad;
      }
      if (floaterSpawnY === null) {
        pools.floaterPool.forEachActive((flt) => {
          if (flt.text === '-18') floaterSpawnY = flt.y;
        });
      }
      if (!sawCrimsonHiltSpark && s.actionElapsedMs >= 250 && s.actionElapsedMs <= 300) {
        const hm = s.attacker.frame.sockets.hand_main;
        pools.combatFxPool.forEachActive((fx) => {
          if (fx.colorHex === '#e03c4b' && Math.hypot(fx.x - hm.x, fx.y - hm.y) < 20) {
            sawCrimsonHiltSpark = true;
          }
        });
      }
    });

    expect(maxForwardAngle).toBeGreaterThan(0.1);
    expect(minRecoilLean).toBeLessThan(-0.2);
    expect(sawCrimsonHiltSpark).toBe(true);
    expect(floaterSpawnY).not.toBeNull();
    expect(floaterSpawnY!).toBeLessThanOrEqual(expectedFloaterY + 6);
  });
});
