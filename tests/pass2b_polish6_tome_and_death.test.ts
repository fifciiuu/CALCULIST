import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer, DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { TOME_HITSTOP_CREEP_SCALE } from '../src/presentation/battle/tome_runner.ts';
import { solveContactShadow } from '../src/presentation/physics/footwork_solver.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  TOME_BACKLASH_CLIP,
  TOME_CRIT_CLIP,
  TOME_GRAZE_CLIP,
  TOME_IDLE_CLIP,
  TOME_NORMAL_CLIP,
  TOME_VICTORY_DURATION_MS,
  TOME_VICTORY_FLOURISH_CLIP,
  TOME_WHIFF_CLIP,
} from '../src/presentation/render/clips/tome_clips.ts';
import {
  DualBufferCompositor,
  INK_CONTOUR_HEX,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
  toPx,
} from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
  renderSolvedSkeleton,
} from '../src/presentation/render/skeletons.ts';
import {
  TOME_BASE_PALETTE,
  TOME_GRAND_MANDALA_DIAMETER_PX,
  renderTomeMandala,
  renderTomeWeapon,
} from '../src/presentation/render/tome_fx.ts';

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

describe('Pass 2B-POLISH-6 — 1. Dark-Leather & Ivory Grimoire, Forward Clearance, Stance, Glow-Swap & 4ms VIOL 0', () => {
  it('renders crisp dark-leather, burnished-brass, warm-ivory pages & 1px dark-ink script with clean forward clearance from Hero visor across Idle, Crit, Backlash & Book-Snap', () => {
    expect(WEAPON_PHYSICS_PROFILES.tome.wristLockCapRad).toBe(0.55);

    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    stepChoreo(idleClock, idleChoreo, 16, 4, { now: 1000 });
    const idleSnap = idleChoreo.getSnapshot();

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#101018';
    comp.clear(bgHex);
    renderTomeWeapon(comp, {
      sockets: idleSnap.attacker.frame.sockets,
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'equipped',
      grimoire: idleSnap.ranged?.tome?.grimoire ?? null,
    });
    const colorSet = new Set<number>();
    const bg = hexToAbgr(bgHex);
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      const c = comp.colorPixels[i] ?? bg;
      if (c !== bg) colorSet.add(c);
    }
    expect(colorSet.has(hexToAbgr(TOME_BASE_PALETTE.leatherDarkHex))).toBe(true);
    expect(colorSet.has(hexToAbgr(TOME_BASE_PALETTE.leatherMidHex))).toBe(true);
    expect(colorSet.has(hexToAbgr(TOME_BASE_PALETTE.brassMidHex))).toBe(true);
    expect(colorSet.has(hexToAbgr(TOME_BASE_PALETTE.parchmentMidHex))).toBe(true);
    expect(colorSet.has(hexToAbgr(TOME_BASE_PALETTE.pageInkHex))).toBe(true);
    expect(colorSet.has(hexToAbgr(INK_CONTOUR_HEX))).toBe(true);

    const footSpan = Math.abs(idleSnap.attacker.frame.backLegLocal.ankleX - idleSnap.attacker.frame.frontLegLocal.ankleX);
    expect(footSpan).toBeGreaterThanOrEqual(13.5);

    let minIdleElbow = Number.POSITIVE_INFINITY;
    let maxIdleElbow = 0;
    let minIdleClearance = Number.POSITIVE_INFINITY;
    let idleViols = 0;
    stepChoreo(idleClock, idleChoreo, TOME_IDLE_CLIP.durationMs, 4, { now: 1016 }, (s) => {
      idleViols += idleChoreo.getPhysicsTelemetry().violations.length;
      const arm = s.attacker.frame.frontArmLocal;
      const elbow = arm.foreAngleRad - arm.upperAngleRad;
      minIdleElbow = Math.min(minIdleElbow, elbow);
      maxIdleElbow = Math.max(maxIdleElbow, elbow);
      const book = s.ranged?.tome?.grimoire;
      if (book) {
        minIdleClearance = Math.min(minIdleClearance, book.x - s.attacker.frame.sockets.head.x);
      }
    });
    expect(idleViols).toBe(0);
    expect(minIdleElbow).toBeGreaterThanOrEqual(0.45);
    expect(maxIdleElbow).toBeLessThanOrEqual(0.95);
    expect(minIdleClearance).toBeGreaterThanOrEqual(16);

    for (const mode of ['Crit', 'Flourish'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'tome' });
      let minClear = Number.POSITIVE_INFINITY;
      if (mode === 'Crit') {
        choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
      } else {
        choreo.playVictoryFlourish();
      }
      stepChoreo(clock, choreo, mode === 'Crit' ? 2700 : TOME_VICTORY_DURATION_MS, 8, { now: 1000 }, (s) => {
        const book = s.ranged?.tome?.grimoire;
        if (book) minClear = Math.min(minClear, book.x - s.attacker.frame.sockets.head.x);
      });
      expect(minClear, `Tome ${mode} forward clearance from helmet`).toBeGreaterThanOrEqual(14);
    }

    const swapPairs: readonly (readonly [WeaponId, WeaponId])[] = [
      ['sword', 'tome'],
      ['tome', 'sword'],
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

    const baseIdle = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'tome' }).getSnapshot();
    const idleMain0 = baseIdle.attacker.frame.sockets.hand_main;
    const idleOff0 = baseIdle.attacker.frame.sockets.hand_off;
    const idleAng0 = resolveFighterWeaponAngleRad(baseIdle.attacker);
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'tome' });
      choreo.playMeleeAction({ weaponId: 'tome', verdict, targetHp: 500, targetMaxHp: 500 });
      const s0 = choreo.getSnapshot();
      expect(Math.hypot(s0.attacker.frame.sockets.hand_main.x - idleMain0.x, s0.attacker.frame.sockets.hand_main.y - idleMain0.y), `${verdict} hand_main`).toBeLessThan(0.5);
      expect(Math.hypot(s0.attacker.frame.sockets.hand_off.x - idleOff0.x, s0.attacker.frame.sockets.hand_off.y - idleOff0.y), `${verdict} hand_off`).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(s0.attacker), idleAng0), `${verdict} angle`).toBeLessThan(0.02);
    }
  });

  it('passes dense 4ms VIOL 0 sweep across all 7 Tome clips on Humanoid, HeavyBrute & ColossalPinnacle with strictly 0 blood spray', () => {
    const scenarios: readonly {
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly arch: SkeletonArchetypeId;
      readonly lane: 'desktop' | 'portrait';
      readonly durMs: number;
    }[] = [
      { verdict: 'Normal', arch: 'Humanoid', lane: 'desktop', durMs: TOME_NORMAL_CLIP.durationMs + 160 },
      { verdict: 'Normal', arch: 'ColossalPinnacle', lane: 'desktop', durMs: TOME_NORMAL_CLIP.durationMs + 160 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', durMs: TOME_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'HeavyBrute', lane: 'desktop', durMs: TOME_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'desktop', durMs: TOME_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'portrait', durMs: TOME_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Graze', arch: 'ColossalPinnacle', lane: 'desktop', durMs: TOME_GRAZE_CLIP.durationMs + 40 },
      { verdict: 'Whiff', arch: 'Humanoid', lane: 'desktop', durMs: TOME_WHIFF_CLIP.durationMs + 40 },
      { verdict: 'Backlash', arch: 'Humanoid', lane: 'desktop', durMs: TOME_BACKLASH_CLIP.durationMs + 140 },
    ];

    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'tome', defenderArchetype: sc.arch, lanePreset: sc.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'tome', verdict: sc.verdict, targetHp: 600, targetMaxHp: 600 });

      let viols = 0;
      let peakBlood = 0;
      stepChoreo(clock, choreo, sc.durMs, 4, { now: 1000 }, () => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
      });
      expect(viols, `${sc.verdict}/${sc.arch}/${sc.lane} VIOL`).toBe(0);
      expect(peakBlood, `${sc.verdict}/${sc.arch} blood`).toBe(0);
    }

    const fClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const fChoreo = new BattleChoreographer({ clock: fClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    fChoreo.setPhysicsTelemetryEnabled(true);
    fChoreo.playVictoryFlourish();
    let fViols = 0;
    stepChoreo(fClock, fChoreo, TOME_VICTORY_FLOURISH_CLIP.durationMs + 40, 4, { now: 1000 }, () => {
      fViols += fChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(fViols).toBe(0);
  }, 15000);
});

describe('Pass 2B-POLISH-6 — 2. Pressurized Runic Embers & Ink Motes (0.08x Hitstop Continuity, Zero Stiff Ribbons)', () => {
  it('removes stiff parchment ribbons and steps drifting ink motes, page-glints & seal scatter smoothly at 0.08x micro-creep + continuous alpha dissolve during active hitstop', () => {
    expect(TOME_HITSTOP_CREEP_SCALE).toBe(0.08);

    for (const verdict of ['Normal', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome' });
      choreo.playMeleeAction({ weaponId: 'tome', verdict, targetHp: 600, targetMaxHp: 600 });

      let hitstopSamples = 0;
      let hitstopMovedFrames = 0;
      let hitstopDissolvedFrames = 0;
      let sawDissolvingScatter = false;
      let prevPosKey = '';
      let prevAgeSum = -1;
      let prevAlphaSum = -1;

      stepChoreo(clock, choreo, verdict === 'Crit' ? 3000 : 1800, 12, { now: 1000 }, (s, hitstop) => {
        const tome = s.ranged?.tome;
        if (!tome) return;
        expect('parchmentStrips' in tome).toBe(false);
        const motes = tome.runicMotes;
        if (motes.some((m) => m.dissolving)) sawDissolvingScatter = true;
        if (!hitstop) {
          prevPosKey = '';
          prevAgeSum = -1;
          prevAlphaSum = -1;
          return;
        }
        if (motes.length > 0) {
          hitstopSamples += 1;
          const posKey = motes.map((m) => `${m.x.toFixed(4)},${m.y.toFixed(4)}`).join('|');
          const ageSum = motes.reduce((acc, m) => acc + m.ageMs, 0);
          const alphaSum = motes.reduce((acc, m) => acc + m.alpha, 0);
          if (prevPosKey !== '' && posKey !== prevPosKey) hitstopMovedFrames += 1;
          if (prevAgeSum >= 0 && (ageSum > prevAgeSum + 1e-6 || alphaSum < prevAlphaSum - 1e-6)) {
            hitstopDissolvedFrames += 1;
          }
          prevPosKey = posKey;
          prevAgeSum = ageSum;
          prevAlphaSum = alphaSum;
        }
      });

      expect(sawDissolvingScatter, `${verdict} missing impact scatter burst`).toBe(true);
      expect(hitstopSamples, `${verdict} no motes during hitstop`).toBeGreaterThanOrEqual(4);
      expect(hitstopMovedFrames, `${verdict} motes froze dead during hitstop`).toBeGreaterThanOrEqual(3);
      expect(hitstopDissolvedFrames, `${verdict} motes did not dissolve during hitstop`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Pass 2B-POLISH-6 — 3. Grand Mandala Contrast Over Cyan Hit-Flash, Occult Backlash & Outcome-Resolved Dodge', () => {
  it('separates Grand Mandala rings & core sigil with crisp #08070d dark ink cleanly above solid #3fd2e8 cyan hit-flash', () => {
    const cyanHex = '#3fd2e8';
    const cyanAbgr = hexToAbgr(cyanHex);
    const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
    const whiteAbgr = hexToAbgr('#ffffff');
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear(cyanHex);

    renderTomeMandala(comp, {
      x: 340, y: 168, startY: 120, targetY: 168,
      diameterPx: TOME_GRAND_MANDALA_DIAMETER_PX, phase: 'slam', progress: 0.14, spinRad: 1.2, isCritOverdrive: true,
    });

    const cx = toPx(340);
    const cy = toPx(168);
    let darkInkPx = 0;
    let brightCorePx = 0;
    for (let y = cy - 30; y <= cy + 30; y += 1) {
      for (let x = cx - 30; x <= cx + 30; x += 1) {
        const c = comp.colorPixels[y * comp.width + x] ?? cyanAbgr;
        if (c === inkAbgr) darkInkPx += 1;
        if (c === whiteAbgr) brightCorePx += 1;
      }
    }
    expect(darkInkPx).toBeGreaterThanOrEqual(120);
    expect(brightCorePx).toBeGreaterThanOrEqual(40);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({
      clock, pools, attackerWeapon: 'tome', defenderArchetype: 'ColossalPinnacle',
    });
    choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });

    let checkedLiveSlam = false;
    stepChoreo(clock, choreo, 2900, 8, { now: 1000 }, (s) => {
      if (checkedLiveSlam || s.defender.hitFlashHex !== '#3fd2e8' || s.ranged?.tome?.mandala?.phase !== 'slam') return;
      checkedLiveSlam = true;
      const liveComp = new DualBufferCompositor({ createCanvas: null });
      renderBattleScene(liveComp, s, { biome: BIOMES[0]!, pools });
      const mx = toPx(s.ranged.tome.mandala.x);
      const my = toPx(s.ranged.tome.mandala.y);
      let liveInk = 0;
      let liveBright = 0;
      for (let y = my - 26; y <= my + 26; y += 1) {
        for (let x = mx - 26; x <= mx + 26; x += 1) {
          const c = liveComp.colorPixels[y * liveComp.width + x] ?? 0;
          if (c === inkAbgr) liveInk += 1;
          if (c === whiteAbgr) liveBright += 1;
        }
      }
      expect(liveInk).toBeGreaterThanOrEqual(80);
      expect(liveBright).toBeGreaterThanOrEqual(30);
    });
    expect(checkedLiveSlam).toBe(true);
  });

  it('overloads an unstable crimson-black page glyph on Backlash with 2D spring recoil, rootOffsetX===0, head/torso wrench & lifted -18 floater', () => {
    for (const kf of TOME_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const preDet = sampleAnimClip(TOME_BACKLASH_CLIP, 235);
    const recoil = sampleAnimClip(TOME_BACKLASH_CLIP, 268);
    expect(preDet.torsoLeanRad).toBeGreaterThan(0.1);
    expect(recoil.torsoLeanRad).toBeLessThanOrEqual(-0.3);
    expect(recoil.headNodRad).toBeLessThanOrEqual(-0.26);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome' });
    choreo.setPhysicsTelemetryEnabled(true);
    choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Backlash', totalDamage: 18 });

    const expectedFloaterY = computeBacklashFloaterY(choreo.getAttackerRig());
    let sawOverload = false;
    let sawDetonate = false;
    let preDetBookX = 0;
    let postDetMinBookX = Number.POSITIVE_INFINITY;
    let minBacklashClearance = Number.POSITIVE_INFINITY;
    let floaterY: number | null = null;
    let viols = 0;

    stepChoreo(clock, choreo, TOME_BACKLASH_CLIP.durationMs + 140, 4, { now: 1000 }, (s) => {
      viols += choreo.getPhysicsTelemetry().violations.length;
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      if (s.actionRunning) expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
      const book = s.ranged?.tome?.grimoire;
      const glyph = s.ranged?.tome?.backlashGlyph;
      if (book) {
        minBacklashClearance = Math.min(minBacklashClearance, book.x - s.attacker.frame.sockets.head.x);
        if (glyph?.phase === 'overload') {
          sawOverload = true;
          preDetBookX = book.x;
        }
        if (glyph?.phase === 'detonate') {
          sawDetonate = true;
          postDetMinBookX = Math.min(postDetMinBookX, book.x);
        }
      }
      if (floaterY === null) {
        pools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') floaterY = f.y;
        });
      }
    });

    expect(viols).toBe(0);
    expect(sawOverload).toBe(true);
    expect(sawDetonate).toBe(true);
    expect(postDetMinBookX).toBeLessThan(preDetBookX - 1.5);
    expect(minBacklashClearance).toBeGreaterThanOrEqual(11);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);
  });

  it('enforces explicit hitIndex:2 Dodge parity on Tome Normal, Graze & all 3 Crit hits (suppressing guard break, Y-jolt, Graze fracture, hit-flash & blood)', () => {
    expect(TOME_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);

    for (const verdict of ['Normal', 'Graze', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'tome' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'tome', verdict, forceDodge: true, targetHp: 500, targetMaxHp: 500 });

      let sawCue = false;
      let sawFlash = false;
      let peakLift = 0;
      let peakBlood = 0;
      let sawPhaseAlpha = false;
      let maxGhosts = 0;
      let maxSealX = 0;
      let viols = 0;

      stepChoreo(clock, choreo, 3200, 8, { now: 1000 }, (s) => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        if (s.activeDefenderCue?.active) sawCue = true;
        if (s.defender.hitFlashHex !== null) sawFlash = true;
        if (s.defender.airborneLiftPx > peakLift) peakLift = s.defender.airborneLiftPx;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
        if (s.defender.dodgeGhosts.length > maxGhosts) maxGhosts = s.defender.dodgeGhosts.length;
        for (const seal of s.ranged?.tome?.seals ?? []) {
          if (seal.x > maxSealX) maxSealX = seal.x;
        }
      });

      const end = choreo.getSnapshot();
      expect(viols, `tome ${verdict} dodge VIOL`).toBe(0);
      expect(sawCue, `tome ${verdict} fired guard break on dodge`).toBe(false);
      expect(sawFlash, `tome ${verdict} flashed defender on dodge`).toBe(false);
      expect(peakLift, `tome ${verdict} telekinetic jolt on dodge`).toBe(0);
      expect(peakBlood, `tome ${verdict} blood on dodge`).toBe(0);
      expect(sawPhaseAlpha, `tome ${verdict} missing Ghost-Phase`).toBe(true);
      expect(maxGhosts, `tome ${verdict} missing 3 ghosts`).toBeGreaterThanOrEqual(3);
      expect(maxSealX, `tome ${verdict} dodged seal stopped short`).toBeGreaterThan(DESKTOP_ENEMY_X + 30);
      expect(maxSealX, `tome ${verdict} dodged seal did not sail past arena`).toBeGreaterThanOrEqual(LOGICAL_ARENA_WIDTH - 24);
      expect(end.defenderHp).toBe(500);
      expect(end.defenderSkidDistancePx).toBe(0);
    }

    const partClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const partChoreo = new BattleChoreographer({ clock: partClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    partChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', dodgedHitIndices: [2], targetHp: 500, targetMaxHp: 500 });
    let sawPartialCue = false;
    let partialPeakLift = 0;
    stepChoreo(partClock, partChoreo, 3200, 10, { now: 1000 }, (s) => {
      if (s.activeDefenderCue?.active) sawPartialCue = true;
      if (s.defender.airborneLiftPx > partialPeakLift) partialPeakLift = s.defender.airborneLiftPx;
    });
    const partEnd = partChoreo.getSnapshot();
    expect(sawPartialCue).toBe(false);
    expect(partialPeakLift).toBe(0);
    expect(partEnd.triggeredGates[0]!.dodged).toBe(false);
    expect(partEnd.triggeredGates[1]!.dodged).toBe(false);
    expect(partEnd.triggeredGates[2]!.dodged).toBe(true);
    expect(partEnd.defenderHp).toBeLessThan(500);
  });
});

describe('Pass 2B-POLISH-6 — 4. Supine Standing Enemy Death Collapse (All 5 Skeletons) vs. Grounded Pancake Finality', () => {
  it('collapses all 5 skeletons onto their backs (supine) on standing lethal kills with 0 knees-up triangles, 0 dead-freeze drift, 0 sub-floor pixels & archetype details', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const defWep: WeaponId | null =
        arch === 'Humanoid' ? 'sword' : arch === 'HeavyBrute' || arch === 'ClockworkConstruct' ? 'axe' : null;
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'tome', defenderArchetype: arch, defenderWeapon: defWep,
      });
      choreo.playMeleeAction({
        weaponId: 'tome', verdict: 'Crit', forceLethal: true, targetHp: 40, targetMaxHp: 200,
      });

      const tRef = { now: 1000 };
      let lastActionSnap: BattleSceneSnapshot | null = null;
      let firstReadySnap: BattleSceneSnapshot | null = null;

      stepChoreo(clock, choreo, 5800, 12, tRef, (s) => {
        if (s.actionRunning) lastActionSnap = s;
        else if (lastActionSnap !== null && firstReadySnap === null) firstReadySnap = s;
        const f = s.defender.frame;
        if (f.collapseProgress >= 0.45) {
          expect(f.frontLegLocal.kneeY, `${arch} front knee poked above hip`).toBeGreaterThanOrEqual(f.frontLegLocal.hipY);
          expect(f.backLegLocal.kneeY, `${arch} back knee poked above hip`).toBeGreaterThanOrEqual(f.backLegLocal.hipY);
        }
      });

      const settled = choreo.getSnapshot();
      const df = settled.defender.frame;
      expect(lastActionSnap, `${arch} action snap`).not.toBeNull();
      expect(firstReadySnap, `${arch} ready snap`).not.toBeNull();
      expect(Math.abs(firstReadySnap!.defender.x - lastActionSnap!.defender.x), `${arch} READY shift`).toBeLessThanOrEqual(0.01);
      expect(settled.deathBeat, `${arch} beat`).toBe('flat');
      expect(settled.defender.collapseProgress, `${arch} collapse`).toBe(1);
      expect(df.collapseOrientation, `${arch} orientation`).toBe('supine');
      expect(df.pose.torsoLeanRad, `${arch} supine negative lean`).toBeLessThan(0);
      expect(df.chestLocalX, `${arch} torso pitched backward`).toBeLessThan(df.pelvisLocalX);
      expect(df.headLocalX, `${arch} head resting behind torso`).toBeLessThan(df.chestLocalX);
      expect(df.frontLegLocal.kneeX, `${arch} legs extended forward`).toBeGreaterThan(df.frontLegLocal.hipX);
      expect(df.frontLegLocal.ankleX, `${arch} shin extended forward`).toBeGreaterThan(df.frontLegLocal.kneeX);
      expect(df.backLegLocal.kneeX, `${arch} back leg extended forward`).toBeGreaterThan(df.backLegLocal.hipX);
      expect(df.frontLegLocal.ankleY).toBeLessThanOrEqual(0);
      expect(df.backLegLocal.ankleY).toBeLessThanOrEqual(0);
      expect(df.backArmLocal.handX, `${arch} back arm slumped behind shoulder`).toBeLessThan(df.chestLocalX);
      expect(df.frontArmLocal.handX, `${arch} front arm slumped along side`).toBeGreaterThan(df.chestLocalX);

      if (arch === 'Humanoid' || arch === 'HeavyBrute' || arch === 'ClockworkConstruct') {
        expect(settled.defender.droppedWeapon?.settled, `${arch} dropped weapon settled`).toBe(true);
        expect(settled.defender.droppedWeapon!.y).toBeLessThanOrEqual(ARENA_FLOOR_Y);
        expect(settled.defender.droppedWeapon!.x, `${arch} dropped weapon clears torso`).toBeLessThan(df.sockets.torso.x - 10);
      }

      if (arch === 'FloatingCaster') {
        const spec = ARCHETYPE_SPECS.FloatingCaster;
        const standShadow = solveContactShadow('FloatingCaster', 0, 0, spec.shadowRxPx, spec.shadowRyPx, 0, 0);
        const deadShadow = solveContactShadow('FloatingCaster', 0, 0, spec.shadowRxPx, spec.shadowRyPx, 1, 0);
        expect(deadShadow.radiusX).toBeGreaterThan(standShadow.radiusX * 1.6);
        expect(df.pose.hoverOffsetPx).toBe(0);
      }

      const refHeadX = df.sockets.head.x;
      const refHeadY = df.sockets.head.y;
      const refClothY = df.backClothLocal[df.backClothLocal.length - 1]?.y ?? 0;
      let maxDrift = 0;
      stepChoreo(clock, choreo, 1000, 20, tRef, (s) => {
        const f = s.defender.frame;
        const cy = f.backClothLocal[f.backClothLocal.length - 1]?.y ?? 0;
        maxDrift = Math.max(
          maxDrift,
          Math.abs(f.sockets.head.x - refHeadX),
          Math.abs(f.sockets.head.y - refHeadY),
          Math.abs(cy - refClothY),
          Math.abs(f.pose.hoverOffsetPx),
        );
      });
      expect(maxDrift, `${arch} drifted while dead`).toBe(0);

      const comp = new DualBufferCompositor({ createCanvas: null });
      const bg = hexToAbgr('#101018');
      comp.clear('#101018');
      renderSolvedSkeleton(comp, df, { biomeRimHex: '#6380b8', skipContactShadow: true, emitCharacterGlow: false });
      let belowFloorPx = 0;
      for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
        for (let x = 0; x < comp.width; x += 1) {
          if ((comp.colorPixels[y * comp.width + x] ?? bg) !== bg) belowFloorPx += 1;
        }
      }
      expect(belowFloorPx, `${arch} supine corpse drew below INTERNAL_FLOOR_Y=288`).toBe(0);
    }
  });

  it('preserves grounded face-down prone finality (startGroundedFlat===true) on Greatsword, Axe & Gauntlets lethal kills with 0 stand-up snap or READY drift', () => {
    const groundedCases: readonly { readonly weaponId: WeaponId; readonly arch: SkeletonArchetypeId }[] = [
      { weaponId: 'greatsword', arch: 'Humanoid' },
      { weaponId: 'greatsword', arch: 'ColossalPinnacle' },
      { weaponId: 'axe', arch: 'HeavyBrute' },
      { weaponId: 'gauntlets', arch: 'Humanoid' },
    ];

    for (const tc of groundedCases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock, pools: createRenderPools(), attackerWeapon: tc.weaponId, defenderArchetype: tc.arch,
      });
      choreo.playMeleeAction({
        weaponId: tc.weaponId, verdict: 'Crit', forceLethal: true, targetHp: 40, targetMaxHp: 200,
      });
      let groundedLastAction: BattleSceneSnapshot | null = null;
      let groundedFirstReady: BattleSceneSnapshot | null = null;
      let groundedCollapsePeak = 0;
      stepChoreo(clock, choreo, 4400, 16, { now: 1000 }, (s) => {
        if (s.actionRunning) groundedLastAction = s;
        else if (groundedLastAction !== null && groundedFirstReady === null) groundedFirstReady = s;
        if (s.deathBeat === 'flat') {
          expect(s.defender.collapseProgress, `${tc.weaponId}/${tc.arch} stood back up`).toBeGreaterThanOrEqual(groundedCollapsePeak);
          groundedCollapsePeak = Math.max(groundedCollapsePeak, s.defender.collapseProgress);
        }
      });
      const end = choreo.getSnapshot();
      expect(groundedLastAction).not.toBeNull();
      expect(groundedFirstReady).not.toBeNull();
      expect(Math.abs(groundedFirstReady!.defender.x - groundedLastAction!.defender.x)).toBeLessThanOrEqual(0.01);
      expect(end.deathBeat).toBe('flat');
      expect(end.defender.collapseProgress).toBe(1);
      expect(end.defender.frame.collapseOrientation, `${tc.weaponId}/${tc.arch}`).toBe('prone');
      expect(end.defender.frame.pose.torsoLeanRad).toBeGreaterThan(0);
      expect(end.defender.frame.chestLocalX).toBeGreaterThan(end.defender.frame.pelvisLocalX);
      expect(end.defender.frame.frontLegLocal.kneeX).toBeLessThan(end.defender.frame.frontLegLocal.hipX);
    }
  });
});
