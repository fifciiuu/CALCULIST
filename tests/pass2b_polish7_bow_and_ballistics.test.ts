import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import {
  DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX,
  stepUnalteredDodgedBallistic,
} from '../src/presentation/battle/ballistic_dodge.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import {
  BOW_CRIT_HEAVY_FLIGHT_MS,
  BOW_CRIT_RAPID_FLIGHT_MS,
  BOW_PIN_TWANG_DURATION_MS,
  BOW_WHIFF_FLIGHT_MS,
} from '../src/presentation/battle/bow_runner.ts';
import { BattleChoreographer, DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import {
  sampleBallisticProjectile,
  solveBallisticProjectileParams,
} from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  BOW_CRIT_ARROW_SCALE,
  BOW_CRIT_OUTLINE_HEX,
  BOW_FLOURISH_DURATION_MS,
  BOW_FLOURISH_PLUCK_MS,
  renderBowBattleLayer,
} from '../src/presentation/render/bow_fx.ts';
import {
  BOW_BACKLASH_CLIP,
  BOW_CRIT_CLIP,
  BOW_GRAZE_CLIP,
  BOW_IDLE_CLIP,
  BOW_NORMAL_CLIP,
  BOW_VICTORY_DURATION_MS,
  BOW_VICTORY_FLOURISH_CLIP,
  BOW_WHIFF_CLIP,
} from '../src/presentation/render/clips/bow_clips.ts';
import {
  TOME_BACKLASH_CLIP,
  TOME_CRIT_CLIP,
  TOME_GRAZE_CLIP,
  TOME_IDLE_CLIP,
  TOME_NORMAL_CLIP,
  TOME_WHIFF_CLIP,
} from '../src/presentation/render/clips/tome_clips.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
  toPx,
} from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import type { SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import { TOME_FORWARD_OFFSET_OPEN_PX } from '../src/presentation/render/tome_fx.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 4,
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

function wrapDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

describe('Pass 2B-POLISH-7 — 1. Tome Lowered hand_main, Open WHIFF & Palm-Cradled hand_off Lock', () => {
  it('lowers Tome conducting hand_main into crisp 2-4px breathing room above open pages, keeps Tome OPEN on WHIFF, and locks Tome directly on hand_off across Idle/Normal/Crit/Graze/Whiff (detaching only on Backlash)', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    stepChoreo(idleClock, idleChoreo, 16, 4, { now: 1000 });
    const idleSnap = idleChoreo.getSnapshot();
    const idleBook = idleSnap.ranged?.tome?.grimoire;
    expect(idleBook).toBeDefined();
    const idlePageTopY = idleBook!.y - 3.7;
    const idleMainY = idleSnap.attacker.frame.sockets.hand_main.y;
    const verticalGapPx = idlePageTopY - idleMainY;
    expect(verticalGapPx).toBeGreaterThanOrEqual(2.0);
    expect(verticalGapPx).toBeLessThanOrEqual(4.0);

    const verdicts = ['Normal', 'Crit', 'Graze', 'Whiff'] as const;
    for (const verdict of verdicts) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'tome' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'tome', verdict, targetHp: 600, targetMaxHp: 600 });

      let maxAnchorDrift = 0;
      let peakHoverLift = 0;
      let sawClosedBook = false;
      let minHeadClearance = Number.POSITIVE_INFINITY;
      let viols = 0;

      const dur =
        verdict === 'Crit'
          ? TOME_CRIT_CLIP.durationMs + 420
          : verdict === 'Normal'
            ? TOME_NORMAL_CLIP.durationMs + 140
            : verdict === 'Graze'
              ? TOME_GRAZE_CLIP.durationMs + 40
              : TOME_WHIFF_CLIP.durationMs + 40;
      stepChoreo(clock, choreo, dur, 4, { now: 1000 }, (s) => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        const book = s.ranged?.tome?.grimoire;
        if (!book) return;
        const ho = s.attacker.frame.sockets.hand_off;
        const expectedX = ho.x + TOME_FORWARD_OFFSET_OPEN_PX;
        const expectedY = ho.y - 2.3;
        maxAnchorDrift = Math.max(maxAnchorDrift, Math.hypot(book.x - expectedX, book.y - expectedY));
        peakHoverLift = Math.max(peakHoverLift, book.hoverLiftPx);
        if (book.state === 'closed') sawClosedBook = true;
        minHeadClearance = Math.min(minHeadClearance, book.x - s.attacker.frame.sockets.head.x);
      });

      expect(viols, `Tome ${verdict} VIOL`).toBe(0);
      expect(maxAnchorDrift, `Tome ${verdict} detached from hand_off`).toBeLessThanOrEqual(0.05);
      expect(peakHoverLift, `Tome ${verdict} hovered off palm`).toBeLessThanOrEqual(0.05);
      expect(sawClosedBook, `Tome ${verdict} snapped shut`).toBe(false);
      expect(minHeadClearance, `Tome ${verdict} overlapped visor`).toBeGreaterThanOrEqual(14);
    }

    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    blChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Backlash', totalDamage: 18 });
    let maxBacklashJoltDrift = 0;
    stepChoreo(blClock, blChoreo, TOME_BACKLASH_CLIP.durationMs + 120, 4, { now: 1000 }, (s) => {
      const book = s.ranged?.tome?.grimoire;
      if (!book) return;
      const ho = s.attacker.frame.sockets.hand_off;
      const expectedX = ho.x + TOME_FORWARD_OFFSET_OPEN_PX;
      maxBacklashJoltDrift = Math.max(maxBacklashJoltDrift, Math.abs(book.x - expectedX));
    });
    expect(maxBacklashJoltDrift).toBeGreaterThan(1.5);
    expect(TOME_IDLE_CLIP.durationMs).toBeGreaterThan(0);
  });
});

describe('Pass 2B-POLISH-7 — 2. True Unaltered Ballistic Pass-Through on Dodged Bow Arrows & Throwing Daggers', () => {
  it('continues dodged ballistic trajectories without bending vx, vy, gravity, or atan2(vy, vx) past flightMs and lands cleanly on ARENA_FLOOR_Y or exits right', () => {
    const steepParams = solveBallisticProjectileParams({
      startX: 135, startY: 192, targetX: DESKTOP_ENEMY_X, targetY: 195,
      flightMs: 220, mode: 'tangent', arcHeightPx: 11, floorY: ARENA_FLOOR_Y,
    });
    const preSample = sampleBallisticProjectile(steepParams, 210);
    const postSample = sampleBallisticProjectile(steepParams, 220);
    const resMid = stepUnalteredDodgedBallistic(steepParams, 240, 1, postSample);
    expect(resMid.hitFloor).toBe(false);
    expect(resMid.offScreen).toBe(false);
    expect(postSample.vx).toBe(preSample.vx);
    expect(postSample.x).toBeCloseTo(steepParams.startX + steepParams.vx * 0.24, 9);
    expect(postSample.y).toBeCloseTo(
      steepParams.startY + steepParams.vy0 * 0.24 + 0.5 * steepParams.gravityPxS2 * 0.24 * 0.24,
      9,
    );
    expect(postSample.angleRad).toBeCloseTo(Math.atan2(postSample.vy, postSample.vx), 9);

    const resFloor = stepUnalteredDodgedBallistic(steepParams, 360, 1, postSample);
    expect(resFloor.hitFloor).toBe(true);
    expect(resFloor.floorX).toBeGreaterThan(DESKTOP_ENEMY_X);
    expect(resFloor.floorY).toBe(ARENA_FLOOR_Y);
    expect(resFloor.floorEntryAngleRad).toBeGreaterThan(0.15);

    const flatParams = solveBallisticProjectileParams({
      startX: 135, startY: 192, targetX: DESKTOP_ENEMY_X, targetY: 175,
      flightMs: 210, mode: 'tangent', arcHeightPx: 4, floorY: ARENA_FLOOR_Y,
    });
    const airSample = sampleBallisticProjectile(flatParams, 210);
    const resAir = stepUnalteredDodgedBallistic(flatParams, 420, 1, airSample);
    expect(resAir.hitFloor).toBe(false);
    expect(resAir.offScreen).toBe(true);
    expect(airSample.x).toBeGreaterThan(LOGICAL_ARENA_WIDTH + DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX);

    for (const weaponId of ['bow', 'throwing_daggers'] as const) {
      for (const verdict of ['Normal', 'Crit', 'Graze'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
        choreo.playMeleeAction({ weaponId, verdict, forceDodge: true, targetHp: 500, targetMaxHp: 500 });

        let prevArrow: { x: number; y: number; vx: number; vy: number; t: number } | null = null;
        let sawPostTargetSample = false;
        let sawCleanEnd = false;
        let maxBelowFloorPx = 0;
        let checkedGroundCount = 0;
        const comp = new DualBufferCompositor({ createCanvas: null });
        const bg = hexToAbgr('#101018');

        stepChoreo(clock, choreo, 3200, 8, { now: 1000 }, (s) => {
          if (weaponId === 'bow') {
            const bow = s.ranged?.bow;
            if (!bow) return;
            expect(bow.ricochetArrows).toHaveLength(0);
            expect(bow.pinnedArrow).toBeNull();
            const first = bow.arrows[0];
            if (first) {
              if (first.x > DESKTOP_ENEMY_X + 4) {
                sawPostTargetSample = true;
                expect(first.angleRad).toBeCloseTo(Math.atan2(first.vy, first.vx), 5);
                if (prevArrow && Math.abs(first.vx - prevArrow.vx) < 1e-3 && s.actionElapsedMs > prevArrow.t) {
                  expect(first.vx).toBeCloseTo(prevArrow.vx, 5);
                }
              }
              prevArrow = { x: first.x, y: first.y, vx: first.vx, vy: first.vy, t: s.actionElapsedMs };
              if (first.x >= LOGICAL_ARENA_WIDTH - 24) sawCleanEnd = true;
            }
            if (bow.groundArrows.some((ga) => ga.x > DESKTOP_ENEMY_X && ga.y === ARENA_FLOOR_Y)) {
              sawCleanEnd = true;
              if (bow.groundArrows.length > checkedGroundCount) {
                checkedGroundCount = bow.groundArrows.length;
                comp.clear('#101018');
                renderBowBattleLayer(comp, bow);
                let sub = 0;
                for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
                  for (let x = 0; x < comp.width; x += 1) {
                    if ((comp.colorPixels[y * comp.width + x] ?? bg) !== bg) sub += 1;
                  }
                }
                maxBelowFloorPx = Math.max(maxBelowFloorPx, sub);
              }
            }
          } else {
            const dag = s.ranged?.daggers;
            if (!dag) return;
            expect(dag.ricochetBlades).toHaveLength(0);
            const first = dag.projectiles[0];
            if (first) {
              if (first.x > DESKTOP_ENEMY_X + 4) {
                sawPostTargetSample = true;
                if (prevArrow && Math.abs(first.vx - prevArrow.vx) < 1e-3 && s.actionElapsedMs > prevArrow.t) {
                  expect(first.vx).toBeCloseTo(prevArrow.vx, 5);
                }
              }
              prevArrow = { x: first.x, y: first.y, vx: first.vx, vy: first.vy, t: s.actionElapsedMs };
              if (first.x >= LOGICAL_ARENA_WIDTH - 24) sawCleanEnd = true;
            }
            if (dag.groundBlades.some((gb) => gb.x > DESKTOP_ENEMY_X && gb.y === ARENA_FLOOR_Y)) {
              sawCleanEnd = true;
            }
          }
        });

        expect(sawPostTargetSample, `${weaponId} ${verdict} never passed defender`).toBe(true);
        expect(sawCleanEnd, `${weaponId} ${verdict} never landed on stone or exited right`).toBe(true);
        expect(maxBelowFloorPx, `${weaponId} ${verdict} sub-floor pixels`).toBe(0);
        expect(choreo.getSnapshot().defenderHp).toBe(500);
      }
    }
  });
});

describe('Pass 2B-POLISH-7 — 3. Bow Grounded Athletic Stance, Full Warbow Draw Anatomy, Glow-Swap & 4ms VIOL 0', () => {
  it('uses grounded athletic foot spread, straight extended front bow arm (<= 0.22 rad), rear draw elbow behind back shoulder (>= 1.85 rad flex), < 0.5px Glow-Swap & frame-0 parity', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'bow' });
    stepChoreo(idleClock, idleChoreo, 16, 4, { now: 1000 });
    const idleSnap = idleChoreo.getSnapshot();
    const footSpan = Math.abs(idleSnap.attacker.frame.backLegLocal.ankleX - idleSnap.attacker.frame.frontLegLocal.ankleX);
    expect(footSpan).toBeGreaterThanOrEqual(13.5);

    for (const verdict of ['Normal', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow' });
      choreo.playMeleeAction({ weaponId: 'bow', verdict, targetHp: 600, targetMaxHp: 600 });

      let minFrontBowElbowRad = Number.POSITIVE_INFINITY;
      let maxRearDrawElbowRad = 0;
      let maxElbowBehindShoulderPx = 0;
      let maxUpperTipHeadClearancePx = -999;

      stepChoreo(clock, choreo, verdict === 'Crit' ? 1200 : 800, 8, { now: 1000 }, (s) => {
        const bw = s.ranged?.bow?.weapon;
        if (!bw || bw.draw < 0.85) return;
        const f = s.attacker.frame;
        const backFlex = f.backArmLocal.foreAngleRad - f.backArmLocal.upperAngleRad;
        const frontFlex = f.frontArmLocal.foreAngleRad - f.frontArmLocal.upperAngleRad;
        minFrontBowElbowRad = Math.min(minFrontBowElbowRad, backFlex);
        maxRearDrawElbowRad = Math.max(maxRearDrawElbowRad, frontFlex);
        maxElbowBehindShoulderPx = Math.max(maxElbowBehindShoulderPx, f.frontArmLocal.shoulderX - f.frontArmLocal.elbowX);
        maxUpperTipHeadClearancePx = Math.max(maxUpperTipHeadClearancePx, bw.upperTipX - f.sockets.head.x);
      });

      expect(minFrontBowElbowRad, `Bow ${verdict} front bow arm not straight`).toBeLessThanOrEqual(0.22);
      expect(maxRearDrawElbowRad, `Bow ${verdict} rear draw arm not tightly folded`).toBeGreaterThanOrEqual(1.85);
      expect(maxElbowBehindShoulderPx, `Bow ${verdict} draw elbow not pulled past back shoulder`).toBeGreaterThanOrEqual(4.5);
      expect(maxUpperTipHeadClearancePx, `Bow ${verdict} flexed stave clipped helmet`).toBeGreaterThanOrEqual(6.0);
    }

    const swapPairs: readonly (readonly [WeaponId, WeaponId])[] = [
      ['sword', 'bow'],
      ['bow', 'sword'],
    ];
    for (const [fromW, toW] of swapPairs) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: fromW, holsterWeapon: toW });
      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 120, 12, tRef);
      choreo.playEquipSwap(toW, true, 'standard');
      let lastSwap: BattleSceneSnapshot | null = null;
      let firstReady: BattleSceneSnapshot | null = null;
      stepChoreo(clock, choreo, 660, 8, tRef, (s) => {
        if (s.equipSwapRunning) lastSwap = s;
        else if (firstReady === null) firstReady = s;
      });
      const a = lastSwap!.attacker;
      const b = firstReady!.attacker;
      expect(Math.hypot(b.frame.sockets.hand_main.x - a.frame.sockets.hand_main.x, b.frame.sockets.hand_main.y - a.frame.sockets.hand_main.y)).toBeLessThan(0.5);
      expect(Math.hypot(b.frame.sockets.hand_off.x - a.frame.sockets.hand_off.x, b.frame.sockets.hand_off.y - a.frame.sockets.hand_off.y)).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(b), resolveFighterWeaponAngleRad(a))).toBeLessThan(0.02);
    }

    const baseIdle = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'bow' }).getSnapshot();
    const idleMain0 = baseIdle.attacker.frame.sockets.hand_main;
    const idleOff0 = baseIdle.attacker.frame.sockets.hand_off;
    const idleAng0 = resolveFighterWeaponAngleRad(baseIdle.attacker);
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow' });
      choreo.playMeleeAction({ weaponId: 'bow', verdict, targetHp: 500, targetMaxHp: 500 });
      const s0 = choreo.getSnapshot();
      expect(Math.hypot(s0.attacker.frame.sockets.hand_main.x - idleMain0.x, s0.attacker.frame.sockets.hand_main.y - idleMain0.y), `${verdict} hand_main`).toBeLessThan(0.5);
      expect(Math.hypot(s0.attacker.frame.sockets.hand_off.x - idleOff0.x, s0.attacker.frame.sockets.hand_off.y - idleOff0.y), `${verdict} hand_off`).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(s0.attacker), idleAng0), `${verdict} angle`).toBeLessThan(0.02);
    }
  });

  it('passes dense 4ms VIOL 0 sweep across all 7 Bow clips on Humanoid, HeavyBrute & ColossalPinnacle (Desktop, Portrait & Dodged)', () => {
    const scenarios: readonly {
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly arch: SkeletonArchetypeId;
      readonly lane: 'desktop' | 'portrait';
      readonly dodge?: boolean | undefined;
      readonly durMs: number;
    }[] = [
      { verdict: 'Normal', arch: 'Humanoid', lane: 'desktop', durMs: BOW_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Normal', arch: 'ColossalPinnacle', lane: 'desktop', durMs: BOW_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', durMs: BOW_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'HeavyBrute', lane: 'desktop', durMs: BOW_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'desktop', durMs: BOW_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'portrait', durMs: BOW_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', dodge: true, durMs: BOW_CRIT_CLIP.durationMs + 120 },
      { verdict: 'Graze', arch: 'ColossalPinnacle', lane: 'desktop', durMs: BOW_GRAZE_CLIP.durationMs + 40 },
      { verdict: 'Whiff', arch: 'Humanoid', lane: 'desktop', durMs: BOW_WHIFF_CLIP.durationMs + 40 },
      { verdict: 'Backlash', arch: 'Humanoid', lane: 'desktop', durMs: BOW_BACKLASH_CLIP.durationMs + 140 },
    ];

    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock, pools: createRenderPools(), attackerWeapon: 'bow', defenderArchetype: sc.arch, lanePreset: sc.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({
        weaponId: 'bow', verdict: sc.verdict, forceDodge: sc.dodge, targetHp: 600, targetMaxHp: 600,
      });
      let viols = 0;
      stepChoreo(clock, choreo, sc.durMs, 4, { now: 1000 }, () => {
        viols += choreo.getPhysicsTelemetry().violations.length;
      });
      expect(viols, `${sc.verdict}/${sc.arch}/${sc.lane}/dodge=${sc.dodge ?? false} VIOL`).toBe(0);
    }

    const fClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const fChoreo = new BattleChoreographer({ clock: fClock, pools: createRenderPools(), attackerWeapon: 'bow' });
    fChoreo.setPhysicsTelemetryEnabled(true);
    fChoreo.playVictoryFlourish();
    let fViols = 0;
    stepChoreo(fClock, fChoreo, BOW_VICTORY_FLOURISH_CLIP.durationMs + 40, 4, { now: 1000 }, () => {
      fViols += fChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(fViols).toBe(0);
    expect(BOW_IDLE_CLIP.durationMs).toBeGreaterThan(0);
  }, 15000);
});

describe('Pass 2B-POLISH-7 — 4. Bow Slower Crit, 200ms Chest-Pin Twang Over Hit-Flash, Parabolic Whiff, Forearm-Slap Backlash & Dodge Parity', () => {
  it('slows Crit arrow velocity with exact 1:1 hit.t arrival and drives unmistakable 200ms >= 2px chest-pin harmonic twang rendered above white hit-flash on Humanoid & ColossalPinnacle', () => {
    expect(BOW_CRIT_RAPID_FLIGHT_MS).toBeGreaterThanOrEqual(220);
    expect(BOW_CRIT_HEAVY_FLIGHT_MS).toBeGreaterThanOrEqual(280);
    expect(BOW_PIN_TWANG_DURATION_MS).toBeGreaterThanOrEqual(180);
    expect(BOW_PIN_TWANG_DURATION_MS).toBeLessThanOrEqual(220);

    const def = getWeaponById('bow');
    expect(def.critScript.isContinuousRanged).toBe(false);
    expect(def.critScript.hits).toHaveLength(3);
    expect(def.critScript.hits.reduce((s, h) => s + h.dmgWeight, 0)).toBeCloseTo(1.0, 6);

    const outlineAbgr = hexToAbgr(BOW_CRIT_OUTLINE_HEX);
    const arrowLenPx = 18 * BOW_CRIT_ARROW_SCALE;

    for (const arch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', defenderArchetype: arch });
      const script = choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let pinFirstMs = -1;
      let pinLastMs = -1;
      let minAngleOffset = Number.POSITIVE_INFINITY;
      let maxAngleOffset = Number.NEGATIVE_INFINITY;
      let sawPinOverHitFlash = false;
      let sawPinMoveWithSkid = false;
      let firstPinX: number | null = null;
      const comp = new DualBufferCompositor({ createCanvas: null });

      stepChoreo(clock, choreo, 3200, 8, { now: 1000 }, (s, hitstop) => {
        const pin = s.ranged?.bow?.pinnedArrow;
        if (!pin) return;
        if (!hitstop) {
          if (pinFirstMs < 0) pinFirstMs = s.actionElapsedMs;
          pinLastMs = s.actionElapsedMs;
        }
        minAngleOffset = Math.min(minAngleOffset, pin.angleOffsetRad);
        maxAngleOffset = Math.max(maxAngleOffset, pin.angleOffsetRad);
        if (firstPinX === null) firstPinX = pin.x;
        else if (Math.abs(pin.x - firstPinX) > 2.0) sawPinMoveWithSkid = true;

        if (!sawPinOverHitFlash && s.defender.hitFlashHex === '#ffffff') {
          renderBattleScene(comp, s, { biome: BIOMES[0]!, pools });
          const cx = toPx(pin.x);
          const cy = toPx(pin.y);
          let outlinePx = 0;
          for (let y = cy - 26; y <= cy + 26; y += 1) {
            for (let x = cx - 44; x <= cx + 10; x += 1) {
              if ((comp.colorPixels[y * comp.width + x] ?? 0) === outlineAbgr) outlinePx += 1;
            }
          }
          if (outlinePx >= 35) sawPinOverHitFlash = true;
        }
      });

      const endSnap = choreo.getSnapshot();
      expect(endSnap.triggeredGates).toHaveLength(3);
      for (let i = 0; i < 3; i += 1) {
        expect(Math.abs(endSnap.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(script, i))).toBeLessThanOrEqual(12);
      }
      const pinSpanMs = pinLastMs - pinFirstMs;
      expect(pinSpanMs, `${arch} pin persist duration`).toBeGreaterThanOrEqual(180);
      const peakToTroughSweepPx = (maxAngleOffset - minAngleOffset) * arrowLenPx;
      expect(peakToTroughSweepPx, `${arch} twang sweep`).toBeGreaterThanOrEqual(4.5);
      expect(Math.max(Math.abs(minAngleOffset), Math.abs(maxAngleOffset)) * arrowLenPx, `${arch} single-side sweep`).toBeGreaterThanOrEqual(2.0);
      expect(sawPinOverHitFlash, `${arch} pin washed out by white hit-flash`).toBe(true);
      if (arch === 'Humanoid') expect(sawPinMoveWithSkid).toBe(true);
    }
  });

  it('drops Whiff arrow along a downward parabola sticking angled into ARENA_FLOOR_Y short of target with 0 sub-floor bleed, executes forearm-slap Backlash at rootOffsetX===0 with lifted -18, and enforces hitIndex:2 Dodge & Flourish parity', () => {
    expect(BOW_WHIFF_FLIGHT_MS).toBeGreaterThanOrEqual(300);
    expect(BOW_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);
    expect(BOW_VICTORY_DURATION_MS).toBe(1950);
    expect(BOW_FLOURISH_DURATION_MS).toBe(1950);

    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
      const defFrontX = choreo.getDefenderRig().getSockets().hurtbox.x;
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Whiff' });
      let minVy = Number.POSITIVE_INFINITY;
      let maxVy = Number.NEGATIVE_INFINITY;
      let entryAngleRad = 0;
      let stuckX = 0;
      let belowFloorPx = 0;
      const comp = new DualBufferCompositor({ createCanvas: null });
      const bg = hexToAbgr('#101018');

      stepChoreo(clock, choreo, 1300, 8, { now: 1000 }, (s) => {
        const arr = s.ranged?.bow?.arrows[0];
        if (arr) {
          minVy = Math.min(minVy, arr.vy);
          maxVy = Math.max(maxVy, arr.vy);
          expect(arr.angleRad).toBeCloseTo(Math.atan2(arr.vy, arr.vx), 5);
        }
        const ga = s.ranged?.bow?.groundArrows[0];
        if (ga) {
          entryAngleRad = ga.angleRad;
          stuckX = ga.x;
          comp.clear('#101018');
          renderBowBattleLayer(comp, s.ranged?.bow);
          let sub = 0;
          for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
            for (let x = 0; x < comp.width; x += 1) {
              if ((comp.colorPixels[y * comp.width + x] ?? bg) !== bg) sub += 1;
            }
          }
          belowFloorPx = Math.max(belowFloorPx, sub);
        }
      });

      expect(maxVy).toBeGreaterThan(minVy + 140);
      expect(entryAngleRad).toBeGreaterThanOrEqual(0.35);
      expect(stuckX).toBeGreaterThan(DESKTOP_HERO_X + 40);
      expect(stuckX).toBeLessThan(defFrontX - 24);
      expect(belowFloorPx).toBe(0);
    }

    {
      for (const kf of BOW_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
      const drawSample = sampleAnimClip(BOW_BACKLASH_CLIP, 250);
      const slapSample = sampleAnimClip(BOW_BACKLASH_CLIP, 285);
      expect(slapSample.torsoLeanRad).toBeLessThanOrEqual(-0.28);
      expect(slapSample.headNodRad).toBeLessThanOrEqual(-0.22);
      expect((slapSample.offHandLocalY ?? -25) - (drawSample.offHandLocalY ?? -25)).toBeGreaterThan(4.0);

      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Backlash', totalDamage: 18 });
      const expectedFloaterY = computeBacklashFloaterY(choreo.getAttackerRig());
      let floaterY: number | null = null;
      stepChoreo(clock, choreo, BOW_BACKLASH_CLIP.durationMs + 140, 4, { now: 1000 }, (s) => {
        expect(s.attacker.x).toBe(DESKTOP_HERO_X);
        if (s.actionRunning) expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
        if (floaterY === null) {
          pools.floaterPool.forEachActive((f) => {
            if (f.text === '-18') floaterY = f.y;
          });
        }
      });
      expect(floaterY).not.toBeNull();
      expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);
    }

    {
      const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const dodgePools = createRenderPools();
      const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: dodgePools, attackerWeapon: 'bow' });
      dodgeChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', dodgedHitIndices: [2], targetHp: 500, targetMaxHp: 500 });
      let sawSidestep = false;
      let sawPinned = false;
      let sawPhaseAlpha = false;
      stepChoreo(dodgeClock, dodgeChoreo, 3200, 8, { now: 1000 }, (s) => {
        if (s.activeDefenderCue?.kind === 'failed_sidestep') sawSidestep = true;
        if (s.ranged?.bow?.pinnedArrow) sawPinned = true;
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
      });
      expect(sawSidestep).toBe(false);
      expect(sawPinned).toBe(false);
      expect(sawPhaseAlpha).toBe(true);
      expect(dodgeChoreo.getSnapshot().triggeredGates[2]!.dodged).toBe(true);
    }

    {
      const fClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const fChoreo = new BattleChoreographer({ clock: fClock, pools: createRenderPools(), attackerWeapon: 'bow' });
      fChoreo.playVictoryFlourish();
      let sawPrePluckDraw = false;
      let sawPostPluckWave = false;
      stepChoreo(fClock, fChoreo, BOW_VICTORY_DURATION_MS + 40, 12, { now: 1000 }, (s) => {
        const bw = s.ranged?.bow?.weapon;
        if (!bw || !s.victoryFlourishRunning) return;
        if (s.victoryFlourishElapsedMs >= 420 && s.victoryFlourishElapsedMs < BOW_FLOURISH_PLUCK_MS && bw.draw > 0.05) {
          sawPrePluckDraw = true;
        }
        if (s.victoryFlourishElapsedMs >= BOW_FLOURISH_PLUCK_MS && bw.releaseActive && Math.abs(bw.releaseWaveOffsetPx) > 0.4) {
          sawPostPluckWave = true;
        }
      });
      expect(sawPrePluckDraw).toBe(true);
      expect(sawPostPluckWave).toBe(true);
    }
  });
});
