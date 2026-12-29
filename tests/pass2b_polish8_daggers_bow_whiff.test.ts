import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { SeededRng } from '../src/core/rng.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import {
  BOW_STRING_HOOK_RADIUS_PX,
  createBowRunnerState,
  stepBowRunner,
} from '../src/presentation/battle/bow_runner.ts';
import { BattleChoreographer, DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { DAGGERS_CRIT_TUCK_PEAK_LIFT_PX } from '../src/presentation/battle/daggers_runner.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { RANGED_WHIFF_DISTANCE_T } from '../src/presentation/battle/ranged_runner.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { BOW_BRACE_OFFSET_PX, BOW_FLOURISH_PLUCK_MS, renderBowBattleLayer } from '../src/presentation/render/bow_fx.ts';
import {
  BOW_CRIT_CLIP,
  BOW_IDLE_CLIP,
  BOW_VICTORY_DURATION_MS,
  BOW_VICTORY_FLOURISH_CLIP,
} from '../src/presentation/render/clips/bow_clips.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DAGGERS_BACKLASH_CLIP,
  DAGGERS_CRIT_CLIP,
  DAGGERS_GRAZE_CLIP,
  DAGGERS_IDLE_CLIP,
  DAGGERS_NORMAL_CLIP,
  DAGGERS_VICTORY_DURATION_MS,
  DAGGERS_VICTORY_FLOURISH_CLIP,
  DAGGERS_WHIFF_CLIP,
} from '../src/presentation/render/clips/daggers_clips.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
} from '../src/presentation/render/compositor.ts';
import {
  DAGGERS_CRIT_HEAVY_SCALE,
  DAGGERS_CRIT_OUTLINE_HEX,
  renderDaggersBattleLayer,
} from '../src/presentation/render/daggers_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId, SkeletonRig } from '../src/presentation/render/skeletons.ts';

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

describe('Pass 2B-POLISH-8 — 1. Zero Global t=0 Flourish Start-Dust', () => {
  it('emits 0 particles at t=0 when starting VICTORY_FLOURISH across non-slam weapons while preserving real physical floor-contact dust', () => {
    const nonSlamWeapons: readonly WeaponId[] = [
      'bow', 'wand', 'tome', 'sword', 'spear', 'gauntlets', 'throwing_daggers', 'astral_orb', 'axe', 'greatsword',
    ];
    for (const weaponId of nonSlamWeapons) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      choreo.playVictoryFlourish();
      expect(pools.combatFxPool.getActiveCount(), `${weaponId} emitted t=0 flourish dust`).toBe(0);
    }

    const gsClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const gsPools = createRenderPools();
    const gsChoreo = new BattleChoreographer({ clock: gsClock, pools: gsPools, attackerWeapon: 'greatsword' });
    gsChoreo.playVictoryFlourish();
    expect(gsPools.combatFxPool.getActiveCount()).toBe(0);
    let sawPlantDust = false;
    stepChoreo(gsClock, gsChoreo, 1300, 12, { now: 1000 }, () => {
      if (gsPools.combatFxPool.getActiveCount() > 0) sawPlantDust = true;
    });
    expect(sawPlantDust).toBe(true);
  });
});

describe('Pass 2B-POLISH-8 — 2. Unified ~70% Ranged Whiff Distance Across All 5 Ranged Weapons', () => {
  it('terminates all 5 Ranged Whiffs inside [0.64, 0.76] of launch-to-target lane on Desktop & proportionally clamped on Portrait with 0 damage, 0 flash, 0 dodge, 0 blood & 0 sub-floor bleed', () => {
    expect(RANGED_WHIFF_DISTANCE_T).toBe(0.7);
    const rangedWeapons: readonly WeaponId[] = ['wand', 'tome', 'bow', 'throwing_daggers', 'astral_orb'];

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const weaponId of rangedWeapons) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId, lanePreset });
        const defHb = choreo.getDefenderRig().getSockets().hurtbox;
        const defCenter = defHb.centerX;
        const defFrontX = defHb.x;

        choreo.playMeleeAction({ weaponId, verdict: 'Whiff', targetHp: 400, targetMaxHp: 400 });

        let launchX: number | null = null;
        let termX: number | null = null;
        let sawFlash = false;
        let peakBlood = 0;
        let belowFloorPx = 0;
        const comp = new DualBufferCompositor({ createCanvas: null });
        const bg = hexToAbgr('#101018');

        stepChoreo(clock, choreo, 1400, 4, { now: 1000 }, (s) => {
          if (s.defender.hitFlashHex !== null) sawFlash = true;
          peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
          expect(s.dodgeStepCount, `${weaponId}/${lanePreset} triggered dodge on whiff`).toBe(0);

          if (weaponId === 'wand') {
            const p = s.ranged?.projectiles[0];
            if (p) { if (launchX === null) launchX = p.x; termX = p.x; }
          } else if (weaponId === 'tome') {
            const se = s.ranged?.tome?.seals[0];
            if (se) { if (launchX === null) launchX = se.x; termX = se.x; }
          } else if (weaponId === 'astral_orb') {
            const sp = s.ranged?.astralOrb?.spheres[0];
            if (sp) { if (launchX === null) launchX = sp.x; termX = sp.x; }
          } else if (weaponId === 'bow') {
            const ar = s.ranged?.bow?.arrows[0];
            if (ar && launchX === null) launchX = ar.x;
            const ga = s.ranged?.bow?.groundArrows[0];
            if (ga) {
              termX = ga.x;
              if (belowFloorPx === 0) {
                comp.clear('#101018');
                renderBowBattleLayer(comp, s.ranged?.bow);
                for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
                  for (let x = 0; x < comp.width; x += 1) {
                    if ((comp.colorPixels[y * comp.width + x] ?? bg) !== bg) belowFloorPx += 1;
                  }
                }
              }
            }
          } else if (weaponId === 'throwing_daggers') {
            const dg = s.ranged?.daggers?.projectiles[0];
            if (dg && launchX === null) launchX = dg.x;
            const gb = s.ranged?.daggers?.groundBlades[0];
            if (gb) {
              termX = gb.x;
              if (belowFloorPx === 0) {
                comp.clear('#101018');
                renderDaggersBattleLayer(comp, s.ranged?.daggers);
                for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
                  for (let x = 0; x < comp.width; x += 1) {
                    if ((comp.colorPixels[y * comp.width + x] ?? bg) !== bg) belowFloorPx += 1;
                  }
                }
              }
            }
          }
        });

        expect(launchX, `${weaponId}/${lanePreset} never launched whiff`).not.toBeNull();
        expect(termX, `${weaponId}/${lanePreset} never terminated whiff`).not.toBeNull();
        const laneFrac = (termX! - launchX!) / (defCenter - launchX!);
        expect(laneFrac, `${weaponId}/${lanePreset} laneFrac=${laneFrac.toFixed(3)}`).toBeGreaterThanOrEqual(0.64);
        expect(laneFrac, `${weaponId}/${lanePreset} laneFrac=${laneFrac.toFixed(3)}`).toBeLessThanOrEqual(0.76);
        expect(termX!, `${weaponId}/${lanePreset} touched defender`).toBeLessThan(defFrontX - 20);
        expect(sawFlash, `${weaponId}/${lanePreset} hit-flashed`).toBe(false);
        expect(peakBlood, `${weaponId}/${lanePreset} emitted blood`).toBe(0);
        expect(belowFloorPx, `${weaponId}/${lanePreset} sub-floor bleed`).toBe(0);
        expect(choreo.getSnapshot().defenderHp, `${weaponId}/${lanePreset} dealt damage`).toBe(400);
      }
    }
  });
});

describe('Pass 2B-POLISH-8 — 3. Bow Agile Rapid Re-Reach Draw & Physical String-Pluck Flourish Contact', () => {
  it('forces hand_main to physically reach forward to rest string between Crit Shot 1->2 and Shot 2->3 and blocks string teleport structurally', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow' });
    choreo.setPhysicsTelemetryEnabled(true);
    choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    let minGapShot1Reach = Number.POSITIVE_INFINITY;
    let minGapShot2Reach = Number.POSITIVE_INFINITY;
    let minGapShot3Reach = Number.POSITIVE_INFINITY;
    let hookEngageCount = 0;
    let prevHooked = false;
    let maxShot1Draw = 0;
    let maxShot2Draw = 0;
    let maxShot3Draw = 0;
    let viols = 0;

    stepChoreo(clock, choreo, BOW_CRIT_CLIP.durationMs + 420, 4, { now: 1000 }, (s) => {
      viols += choreo.getPhysicsTelemetry().violations.length;
      const bw = s.ranged?.bow?.weapon;
      if (!bw) return;
      const restMidX = bw.gripX - Math.cos(bw.aimAngleRad) * BOW_BRACE_OFFSET_PX;
      const restMidY = bw.gripY - Math.sin(bw.aimAngleRad) * BOW_BRACE_OFFSET_PX;
      const gap = Math.hypot(bw.handMainX - restMidX, bw.handMainY - restMidY);
      const t = s.actionElapsedMs;
      if (t >= 110 && t <= 190) minGapShot1Reach = Math.min(minGapShot1Reach, gap);
      if (t >= 620 && t <= 720) minGapShot2Reach = Math.min(minGapShot2Reach, gap);
      if (t >= 1090 && t <= 1190) minGapShot3Reach = Math.min(minGapShot3Reach, gap);
      if (t <= 540) maxShot1Draw = Math.max(maxShot1Draw, bw.draw);
      if (t >= 670 && t <= 970) maxShot2Draw = Math.max(maxShot2Draw, bw.draw);
      if (t >= 1140 && t <= 1880) maxShot3Draw = Math.max(maxShot3Draw, bw.draw);
      const hooked = bw.stringHooked === true;
      if (hooked && !prevHooked) hookEngageCount += 1;
      prevHooked = hooked;
    });

    expect(viols).toBe(0);
    expect(minGapShot1Reach, 'Shot 1 did not reach rest string').toBeLessThanOrEqual(2.5);
    expect(minGapShot2Reach, 'Shot 2 did not reach forward to rest string').toBeLessThanOrEqual(2.5);
    expect(minGapShot3Reach, 'Shot 3 did not reach forward to rest string').toBeLessThanOrEqual(2.5);
    expect(hookEngageCount, 'Expected 3 distinct physical string hook engagements').toBe(3);
    expect(maxShot1Draw).toBeGreaterThanOrEqual(0.8);
    expect(maxShot2Draw).toBeGreaterThanOrEqual(0.8);
    expect(maxShot3Draw).toBeGreaterThanOrEqual(0.95);

    const state = createBowRunnerState();
    const atkRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    const defRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_ENEMY_X, floorY: ARENA_FLOOR_Y, facing: -1 });
    atkRig.setIKOverride({
      weaponId: 'bow',
      handMain: { worldX: DESKTOP_HERO_X - 4, worldY: ARENA_FLOOR_Y - 24 },
      handOff: { worldX: DESKTOP_HERO_X + 20, worldY: ARENA_FLOOR_Y - 24 },
    });
    const fakePools = createRenderPools();
    stepBowRunner({
      state, liveAction: null, attackerRig: atkRig, defenderRig: defRig, simDtMs: 16,
      victoryFlourishElapsedMs: 420, pools: fakePools, rng: new SeededRng(7), onTriggerRecoil: () => {},
    });
    expect(BOW_STRING_HOOK_RADIUS_PX).toBeLessThanOrEqual(5);
    expect(state.stringHooked).toBe(false);
    expect(state.draw).toBe(0);
    expect(state.drawPx).toBe(0);
  });

  it('reaches hand_main directly onto Bow string midpoint (<= 2px), pulls 4-6.5px locked 1:1 to live hand_main, flicks off into standing wave, and passes 4ms VIOL 0', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow' });
    choreo.setPhysicsTelemetryEnabled(true);
    const idleSnap = choreo.getSnapshot();
    const idleMain = idleSnap.attacker.frame.sockets.hand_main;
    const idleOff = idleSnap.attacker.frame.sockets.hand_off;

    choreo.playVictoryFlourish();
    let minPinchGap = Number.POSITIVE_INFINITY;
    let peakPullPx = 0;
    let maxNockHandDelta = 0;
    let peakFlexDuringPluck = 0;
    let sawWaveAfterFlick = false;
    let lastFlourishSnap: BattleSceneSnapshot | null = null;
    let viols = 0;

    stepChoreo(clock, choreo, BOW_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, (s) => {
      viols += choreo.getPhysicsTelemetry().violations.length;
      if (!s.victoryFlourishRunning) return;
      lastFlourishSnap = s;
      const bw = s.ranged?.bow?.weapon;
      if (!bw) return;
      const t = s.victoryFlourishElapsedMs;
      const restMidX = bw.gripX - Math.cos(bw.aimAngleRad) * BOW_BRACE_OFFSET_PX;
      const restMidY = bw.gripY - Math.sin(bw.aimAngleRad) * BOW_BRACE_OFFSET_PX;
      if (t >= 300 && t <= 370) {
        minPinchGap = Math.min(minPinchGap, Math.hypot(bw.handMainX - restMidX, bw.handMainY - restMidY));
      }
      if (t >= 340 && t < BOW_FLOURISH_PLUCK_MS && bw.draw > 0.04) {
        peakPullPx = Math.max(peakPullPx, bw.drawPx ?? 0);
        peakFlexDuringPluck = Math.max(peakFlexDuringPluck, bw.limbFlexPx);
        maxNockHandDelta = Math.max(maxNockHandDelta, Math.hypot(bw.nockX - bw.handMainX, bw.nockY - bw.handMainY));
      }
      if (t >= BOW_FLOURISH_PLUCK_MS && bw.releaseActive && Math.abs(bw.releaseWaveOffsetPx) > 0.5) {
        sawWaveAfterFlick = true;
      }
    });

    expect(viols).toBe(0);
    expect(minPinchGap, 'hand_main did not touch string rest midpoint').toBeLessThanOrEqual(2.0);
    expect(peakPullPx, 'pluck pull too shallow').toBeGreaterThanOrEqual(4.0);
    expect(peakPullPx, 'pluck pull over-extended').toBeLessThanOrEqual(6.8);
    expect(maxNockHandDelta, 'pulled string detached from hand_main').toBeLessThanOrEqual(0.1);
    expect(peakFlexDuringPluck).toBeGreaterThan(0.3);
    expect(sawWaveAfterFlick).toBe(true);
    expect(BOW_VICTORY_FLOURISH_CLIP.durationMs).toBe(BOW_VICTORY_DURATION_MS);
    expect(BOW_IDLE_CLIP.durationMs).toBeGreaterThan(0);
    expect(lastFlourishSnap).not.toBeNull();
    expect(Math.hypot(lastFlourishSnap!.attacker.frame.sockets.hand_main.x - idleMain.x, lastFlourishSnap!.attacker.frame.sockets.hand_main.y - idleMain.y)).toBeLessThan(0.5);
    expect(Math.hypot(lastFlourishSnap!.attacker.frame.sockets.hand_off.x - idleOff.x, lastFlourishSnap!.attacker.frame.sockets.hand_off.y - idleOff.y)).toBeLessThan(0.5);
  });
});

describe('Pass 2B-POLISH-8 — 4. Throwing Daggers Overhaul (Grounded Stance, Straight-Line Flight, Acrobatic Crit, Zero-Snap Returns, Backlash & Dodge)', () => {
  it('widens Throwing Daggers into a low coiled athletic stance with < 0.5px / < 0.02 rad Glow-Swap both ways and frame-0 & end-of-clip zero-snap returns across all 6 clips', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    stepChoreo(idleClock, idleChoreo, 16, 4, { now: 1000 });
    const idleSnap = idleChoreo.getSnapshot();
    const idleMain = idleSnap.attacker.frame.sockets.hand_main;
    const idleOff = idleSnap.attacker.frame.sockets.hand_off;
    const idleAng = resolveFighterWeaponAngleRad(idleSnap.attacker);
    const footSpan = Math.abs(idleSnap.attacker.frame.backLegLocal.ankleX - idleSnap.attacker.frame.frontLegLocal.ankleX);
    expect(footSpan).toBeGreaterThanOrEqual(14.5);
    expect(Math.hypot(idleOff.x - idleMain.x, idleOff.y - idleMain.y)).toBeGreaterThanOrEqual(8.0);

    for (const [fromW, toW] of [['sword', 'throwing_daggers'], ['throwing_daggers', 'sword']] as const) {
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

    const idleSample0 = sampleAnimClip(DAGGERS_IDLE_CLIP, 0);
    const allActiveClips = [
      DAGGERS_NORMAL_CLIP, DAGGERS_CRIT_CLIP, DAGGERS_GRAZE_CLIP,
      DAGGERS_WHIFF_CLIP, DAGGERS_BACKLASH_CLIP, DAGGERS_VICTORY_FLOURISH_CLIP,
    ];
    for (const clip of allActiveClips) {
      const s0 = sampleAnimClip(clip, 0);
      const sEnd = sampleAnimClip(clip, clip.durationMs);
      expect(Math.hypot(s0.weaponPivotLocalX - idleSample0.weaponPivotLocalX, s0.weaponPivotLocalY - idleSample0.weaponPivotLocalY), `${clip.id} t=0 main`).toBeLessThan(0.5);
      expect(Math.hypot((s0.offHandLocalX ?? 0) - (idleSample0.offHandLocalX ?? 0), (s0.offHandLocalY ?? 0) - (idleSample0.offHandLocalY ?? 0)), `${clip.id} t=0 off`).toBeLessThan(0.5);
      expect(wrapDelta(s0.weaponAngleRad, idleSample0.weaponAngleRad), `${clip.id} t=0 ang`).toBeLessThan(0.02);

      expect(Math.hypot(sEnd.weaponPivotLocalX - idleSample0.weaponPivotLocalX, sEnd.weaponPivotLocalY - idleSample0.weaponPivotLocalY), `${clip.id} t=end main`).toBeLessThan(0.5);
      expect(Math.hypot((sEnd.offHandLocalX ?? 0) - (idleSample0.offHandLocalX ?? 0), (sEnd.offHandLocalY ?? 0) - (idleSample0.offHandLocalY ?? 0)), `${clip.id} t=end off`).toBeLessThan(0.5);
      expect(wrapDelta(sEnd.weaponAngleRad, idleSample0.weaponAngleRad), `${clip.id} t=end ang`).toBeLessThan(0.02);
      expect(Math.abs(sEnd.torsoLeanRad - idleSample0.torsoLeanRad), `${clip.id} t=end torso`).toBeLessThan(0.02);

      let maxReturnStepRad = 0;
      const startReturn = Math.max(0, clip.durationMs - 300);
      let prevAng = sampleAnimClip(clip, startReturn).weaponAngleRad;
      for (let t = startReturn + 16; t <= clip.durationMs; t += 16) {
        const curAng = sampleAnimClip(clip, t).weaponAngleRad;
        maxReturnStepRad = Math.max(maxReturnStepRad, wrapDelta(curAng, prevAng));
        prevAng = curAng;
      }
      expect(maxReturnStepRad, `${clip.id} abrupt return angle jump`).toBeLessThan(0.18);
    }

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict, targetHp: 500, targetMaxHp: 500 });
      const s0 = choreo.getSnapshot();
      expect(Math.hypot(s0.attacker.frame.sockets.hand_main.x - idleMain.x, s0.attacker.frame.sockets.hand_main.y - idleMain.y), `${verdict} start main`).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(s0.attacker), idleAng), `${verdict} start ang`).toBeLessThan(0.02);
    }
  });

  it('enforces point-first tangent-aligned straight-line flight (<= 0.08 rad) with zero mid-air spinning, acrobatic forward-vault Crit below safeCeilingY, 4ms VIOL 0, Backlash & hitIndex:2 Dodge', () => {
    expect(DAGGERS_CRIT_HEAVY_SCALE).toBe(1.25);
    expect(DAGGERS_CRIT_OUTLINE_HEX).toBe('#450a0a');
    expect(DAGGERS_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);
    expect(DAGGERS_CRIT_TUCK_PEAK_LIFT_PX).toBeGreaterThanOrEqual(10);
    expect(DAGGERS_CRIT_TUCK_PEAK_LIFT_PX).toBeLessThanOrEqual(14);

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict, targetHp: 600, targetMaxHp: 600 });
      let samples = 0;
      let maxErr = 0;
      stepChoreo(clock, choreo, verdict === 'Crit' ? 2500 : 1200, 8, { now: 1000 }, (s) => {
        for (const p of s.ranged?.daggers?.projectiles ?? []) {
          samples += 1;
          maxErr = Math.max(maxErr, wrapDelta(p.angleRad, Math.atan2(p.vy, p.vx)));
        }
      });
      expect(samples, `daggers ${verdict} no projectiles`).toBeGreaterThan(5);
      expect(maxErr, `daggers ${verdict} spun off velocity tangent`).toBeLessThanOrEqual(0.08);
    }

    const sweepCases: readonly {
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly arch: SkeletonArchetypeId;
      readonly lane: 'desktop' | 'portrait';
      readonly dodge?: boolean | undefined;
      readonly durMs: number;
    }[] = [
      { verdict: 'Normal', arch: 'Humanoid', lane: 'desktop', durMs: DAGGERS_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Normal', arch: 'ColossalPinnacle', lane: 'desktop', durMs: DAGGERS_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', durMs: DAGGERS_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'HeavyBrute', lane: 'desktop', durMs: DAGGERS_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'desktop', durMs: DAGGERS_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'portrait', durMs: DAGGERS_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', dodge: true, durMs: DAGGERS_CRIT_CLIP.durationMs + 120 },
      { verdict: 'Graze', arch: 'ColossalPinnacle', lane: 'desktop', durMs: DAGGERS_GRAZE_CLIP.durationMs + 40 },
      { verdict: 'Whiff', arch: 'Humanoid', lane: 'desktop', durMs: DAGGERS_WHIFF_CLIP.durationMs + 40 },
      { verdict: 'Backlash', arch: 'Humanoid', lane: 'desktop', durMs: DAGGERS_BACKLASH_CLIP.durationMs + 140 },
    ];
    for (const sc of sweepCases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers', defenderArchetype: sc.arch, lanePreset: sc.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: sc.verdict, forceDodge: sc.dodge, targetHp: 600, targetMaxHp: 600 });

      let viols = 0;
      let maxVaultForwardX = 0;
      let minHeadTopY = ARENA_FLOOR_Y;
      let sawAcrobaticOverride = false;
      const safeCeil = getSafeCeilingY(sc.lane);

      stepChoreo(clock, choreo, sc.durMs, 4, { now: 1000 }, (s) => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        if (sc.verdict === 'Crit') {
          maxVaultForwardX = Math.max(maxVaultForwardX, s.attacker.frame.pose.rootOffsetX);
          const headTopY = s.attacker.frame.sockets.head.y - ARCHETYPE_SPECS.Humanoid.headRyPx;
          minHeadTopY = Math.min(minHeadTopY, headTopY);
          if (choreo.getAttackerRig().getLegOverride()?.acrobaticOverride === true) sawAcrobaticOverride = true;
        }
      });
      expect(viols, `${sc.verdict}/${sc.arch}/${sc.lane} VIOL`).toBe(0);
      if (sc.verdict === 'Crit') {
        expect(maxVaultForwardX, `${sc.arch}/${sc.lane} vault horizontal arc`).toBeGreaterThanOrEqual(5.0);
        expect(minHeadTopY, `${sc.arch}/${sc.lane} clipped safeCeilingY`).toBeGreaterThan(safeCeil);
        expect(sawAcrobaticOverride, `${sc.arch}/${sc.lane} acrobaticOverride`).toBe(true);
      }
    }

    const flClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const flChoreo = new BattleChoreographer({ clock: flClock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    flChoreo.setPhysicsTelemetryEnabled(true);
    flChoreo.playVictoryFlourish();
    let flViols = 0;
    stepChoreo(flClock, flChoreo, DAGGERS_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, () => {
      flViols += flChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(flViols).toBe(0);

    for (const kf of DAGGERS_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blPools = createRenderPools();
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: blPools, attackerWeapon: 'throwing_daggers' });
    blChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Backlash', totalDamage: 18 });
    const expectedFloaterY = computeBacklashFloaterY(blChoreo.getAttackerRig());
    let floaterY: number | null = null;
    let minBacklashLean = 0;
    stepChoreo(blClock, blChoreo, DAGGERS_BACKLASH_CLIP.durationMs + 140, 4, { now: 1000 }, (s) => {
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      if (s.actionRunning) {
        expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
        minBacklashLean = Math.min(minBacklashLean, s.attacker.frame.pose.torsoLeanRad);
      }
      if (floaterY === null) {
        blPools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') floaterY = f.y;
        });
      }
    });
    expect(minBacklashLean).toBeLessThanOrEqual(-0.28);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);

    const dClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dPools = createRenderPools();
    const dChoreo = new BattleChoreographer({ clock: dClock, pools: dPools, attackerWeapon: 'throwing_daggers' });
    dChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', dodgedHitIndices: [2], targetHp: 500, targetMaxHp: 500 });
    let sawSidestep = false;
    let sawPhaseAlpha = false;
    let maxPostDefX = 0;
    let maxDodgedTangentErr = 0;
    stepChoreo(dClock, dChoreo, 3000, 8, { now: 1000 }, (s) => {
      if (s.activeDefenderCue?.kind === 'failed_sidestep') sawSidestep = true;
      if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
      for (const p of s.ranged?.daggers?.projectiles ?? []) {
        if (p.x > DESKTOP_ENEMY_X + 6) {
          maxPostDefX = Math.max(maxPostDefX, p.x);
          maxDodgedTangentErr = Math.max(maxDodgedTangentErr, wrapDelta(p.angleRad, Math.atan2(p.vy, p.vx)));
        }
      }
      for (const gb of s.ranged?.daggers?.groundBlades ?? []) {
        if (gb.x > DESKTOP_ENEMY_X + 6) maxPostDefX = Math.max(maxPostDefX, gb.x);
      }
    });
    expect(sawSidestep).toBe(false);
    expect(sawPhaseAlpha).toBe(true);
    expect(dChoreo.getSnapshot().triggeredGates[2]!.dodged).toBe(true);
    expect(maxPostDefX).toBeGreaterThan(DESKTOP_ENEMY_X + 20);
    expect(maxDodgedTangentErr).toBeLessThanOrEqual(0.08);
    expect(LOGICAL_ARENA_WIDTH).toBe(480);
  }, 15000);
});
