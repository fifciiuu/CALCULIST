import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer, DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  WAND_BACKLASH_CLIP,
  WAND_CRIT_CLIP,
  WAND_CRIT_VORTEX_END_MS,
  WAND_CRIT_VORTEX_START_MS,
  WAND_GRAZE_CLIP,
  WAND_IDLE_CLIP,
  WAND_NORMAL_CLIP,
  WAND_VICTORY_DURATION_MS,
  WAND_VICTORY_FLOURISH_CLIP,
  WAND_WHIFF_CLIP,
} from '../src/presentation/render/clips/wand_clips.ts';
import { DualBufferCompositor, INK_CONTOUR_HEX, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  WAND_GRIP_RAIL_BOUNDS,
  getWandMuzzleWorld,
  renderRangedBeamBolt,
  renderRangedProjectile,
  sampleWandBeamGeometry,
  sampleWandCoolingSmokeCurl,
  sampleWandEmberWhipSparks,
} from '../src/presentation/render/wand_fx.ts';
import type { SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';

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

describe('Pass 2B-POLISH-5 — 1. Broken-Angle Caster Idle, Glow-Swap Parity & Dense 4ms VIOL 0 Sweep', () => {
  it('breaks the straight arm-wand rod into a grounded bent-elbow stance with unobstructed visor, <0.5px/<0.02rad Glow-Swap both ways, and frame-0 attack parity', () => {
    expect(WEAPON_PHYSICS_PROFILES.wand.wristLockCapRad).toBe(0.65);
    expect(WAND_GRIP_RAIL_BOUNDS.gripMaxX).toBeLessThanOrEqual(0);

    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'wand' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    const idleSnap0 = idleChoreo.getSnapshot();
    const idleMain0 = idleSnap0.attacker.frame.sockets.hand_main;
    const idleOff0 = idleSnap0.attacker.frame.sockets.hand_off;
    const idleAng0 = resolveFighterWeaponAngleRad(idleSnap0.attacker);

    const footSpan = Math.abs(idleSnap0.attacker.frame.backLegLocal.ankleX - idleSnap0.attacker.frame.frontLegLocal.ankleX);
    expect(footSpan).toBeGreaterThanOrEqual(13.5);

    let minElbow = Number.POSITIVE_INFINITY;
    let maxElbow = 0;
    let minAngleBreak = Number.POSITIVE_INFINITY;
    let maxAngleBreak = 0;
    let idleViols = 0;

    stepChoreo(idleClock, idleChoreo, WAND_IDLE_CLIP.durationMs, 4, { now: 1000 }, (s) => {
      idleViols += idleChoreo.getPhysicsTelemetry().violations.length;
      const arm = s.attacker.frame.frontArmLocal;
      const elbow = arm.foreAngleRad - arm.upperAngleRad;
      minElbow = Math.min(minElbow, elbow);
      maxElbow = Math.max(maxElbow, elbow);

      const foreAxis = Math.atan2(arm.handY - arm.elbowY, arm.handX - arm.elbowX);
      const wandAng = resolveFighterWeaponAngleRad(s.attacker);
      const brk = wrapDelta(wandAng, foreAxis);
      minAngleBreak = Math.min(minAngleBreak, brk);
      maxAngleBreak = Math.max(maxAngleBreak, brk);

      const head = s.attacker.frame.sockets.head;
      const hand = s.attacker.frame.sockets.hand_main;
      const tip = getWandMuzzleWorld(hand.x, hand.y, wandAng, 1);
      expect(hand.y).toBeGreaterThan(head.y + 10);
      expect(tip.x).toBeGreaterThan(head.x + 12);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
    });

    expect(idleViols).toBe(0);
    expect(minElbow).toBeGreaterThanOrEqual(0.75);
    expect(maxElbow).toBeLessThanOrEqual(1.15);
    expect(minAngleBreak).toBeGreaterThanOrEqual(0.4);
    expect(maxAngleBreak).toBeLessThanOrEqual(0.65);

    const swapPairs: readonly (readonly [WeaponId, WeaponId])[] = [
      ['sword', 'wand'],
      ['wand', 'sword'],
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
      expect(lastSwap).not.toBeNull();
      expect(firstReady).not.toBeNull();
      const a = lastSwap!.attacker;
      const b = firstReady!.attacker;
      expect(Math.hypot(b.frame.sockets.hand_main.x - a.frame.sockets.hand_main.x, b.frame.sockets.hand_main.y - a.frame.sockets.hand_main.y)).toBeLessThan(0.5);
      expect(Math.hypot(b.frame.sockets.hand_off.x - a.frame.sockets.hand_off.x, b.frame.sockets.hand_off.y - a.frame.sockets.hand_off.y)).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(b), resolveFighterWeaponAngleRad(a))).toBeLessThan(0.02);
    }

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'wand' });
      choreo.playMeleeAction({ weaponId: 'wand', verdict, targetHp: 500, targetMaxHp: 500 });
      const s0 = choreo.getSnapshot();
      expect(Math.hypot(s0.attacker.frame.sockets.hand_main.x - idleMain0.x, s0.attacker.frame.sockets.hand_main.y - idleMain0.y), `${verdict} hand_main`).toBeLessThan(0.5);
      expect(Math.hypot(s0.attacker.frame.sockets.hand_off.x - idleOff0.x, s0.attacker.frame.sockets.hand_off.y - idleOff0.y), `${verdict} hand_off`).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(s0.attacker), idleAng0), `${verdict} angle`).toBeLessThan(0.02);
    }
  });

  it('passes dense 4ms VIOL 0 sweep across all 7 Wand clips on Humanoid, HeavyBrute & ColossalPinnacle (Desktop + Portrait)', () => {
    const scenarios: readonly {
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly arch: SkeletonArchetypeId;
      readonly lane: 'desktop' | 'portrait';
      readonly durMs: number;
    }[] = [
      { verdict: 'Normal', arch: 'Humanoid', lane: 'desktop', durMs: WAND_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Normal', arch: 'ColossalPinnacle', lane: 'desktop', durMs: WAND_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', durMs: WAND_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'HeavyBrute', lane: 'desktop', durMs: WAND_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'desktop', durMs: WAND_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'portrait', durMs: WAND_CRIT_CLIP.durationMs + 420 },
      { verdict: 'Graze', arch: 'ColossalPinnacle', lane: 'desktop', durMs: WAND_GRAZE_CLIP.durationMs + 40 },
      { verdict: 'Whiff', arch: 'Humanoid', lane: 'desktop', durMs: WAND_WHIFF_CLIP.durationMs + 40 },
      { verdict: 'Backlash', arch: 'Humanoid', lane: 'desktop', durMs: WAND_BACKLASH_CLIP.durationMs + 140 },
    ];

    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock,
        pools: createRenderPools(),
        attackerWeapon: 'wand',
        defenderArchetype: sc.arch,
        lanePreset: sc.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'wand', verdict: sc.verdict, targetHp: 600, targetMaxHp: 600 });

      let viols = 0;
      let firstViol = '';
      stepChoreo(clock, choreo, sc.durMs, 4, { now: 1000 }, (s) => {
        const vs = choreo.getPhysicsTelemetry().violations;
        if (vs.length > 0 && firstViol === '') firstViol = `@${s.actionElapsedMs}ms ${JSON.stringify(vs[0])}`;
        viols += vs.length;
        const hand = s.attacker.frame.sockets.hand_main;
        const tip = getWandMuzzleWorld(hand.x, hand.y, resolveFighterWeaponAngleRad(s.attacker), 1);
        expect(tip.y, `${sc.verdict}/${sc.arch}@${s.actionElapsedMs}ms`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      });
      expect(viols, `${sc.verdict}/${sc.arch}/${sc.lane} VIOL ${firstViol}`).toBe(0);
    }
  }, 15000);
});

describe('Pass 2B-POLISH-5 — 2. Beefier Layered Fireballs & Zero Blood Spray', () => {
  it('renders chunky multi-layered 640x360 fireballs (>=5x5 logical head, dark ink rim + hot core + lightBuf halo) and preserves strictly 0 blood spray', () => {
    const measureProjectile = (kind: 'wand_bolt' | 'wand_spark', isCritOverdrive: boolean) => {
      const comp = new DualBufferCompositor({ createCanvas: null });
      const bg = hexToAbgr('#101018');
      comp.clear('#101018');
      renderRangedProjectile(comp, {
        kind, x: 240, y: 170, vx: 300, vy: 0, angleRad: 0, progress: 0.45,
        motionBlurStreakPx: 10, isCritOverdrive,
      });
      const cx = toPx(240);
      const cy = toPx(170);
      let minX = comp.width;
      let maxX = -1;
      let minY = comp.height;
      let maxY = -1;
      const distinctColors = new Set<number>();
      let inkPx = 0;
      const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
      for (let y = cy - 16; y <= cy + 16; y += 1) {
        for (let x = cx - 10; x <= cx + 12; x += 1) {
          const c = comp.colorPixels[y * comp.width + x] ?? bg;
          if (c !== bg) {
            distinctColors.add(c);
            if (c === inkAbgr) inkPx += 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      return {
        headWLogical: (maxX - minX + 1) / RENDER_SCALE,
        headHLogical: (maxY - minY + 1) / RENDER_SCALE,
        distinctColors: distinctColors.size,
        inkPx,
        litPixels: comp.countLitPixels(),
      };
    };

    const normalBolt = measureProjectile('wand_bolt', false);
    expect(normalBolt.headWLogical).toBeGreaterThanOrEqual(6.5);
    expect(normalBolt.headHLogical).toBeGreaterThanOrEqual(6.5);
    expect(normalBolt.distinctColors).toBeGreaterThanOrEqual(4);
    expect(normalBolt.inkPx).toBeGreaterThanOrEqual(14);
    expect(normalBolt.litPixels).toBeGreaterThan(40);

    const critPrime = measureProjectile('wand_spark', true);
    expect(critPrime.headWLogical).toBeGreaterThanOrEqual(5.5);
    expect(critPrime.headHLogical).toBeGreaterThanOrEqual(5.5);
    expect(critPrime.distinctColors).toBeGreaterThanOrEqual(4);
    expect(critPrime.inkPx).toBeGreaterThanOrEqual(12);
    expect(critPrime.litPixels).toBeGreaterThan(40);

    for (const verdict of ['Normal', 'Graze', 'Crit'] as const) {
      for (const arch of ['Humanoid', 'ClockworkConstruct', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand', defenderArchetype: arch });
        choreo.playMeleeAction({ weaponId: 'wand', verdict, targetHp: 600, targetMaxHp: 600 });
        let peakBlood = 0;
        let peakFx = 0;
        stepChoreo(clock, choreo, 2700, 10, { now: 1000 }, () => {
          peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
          peakFx = Math.max(peakFx, pools.combatFxPool.getActiveCount());
        });
        expect(peakBlood, `Wand ${verdict}/${arch} emitted blood`).toBe(0);
        expect(peakFx, `Wand ${verdict}/${arch} emitted impact burst`).toBeGreaterThanOrEqual(8);
      }
    }
  });
});

describe('Pass 2B-POLISH-5 — 3. Wider Muzzle-Welded Crit Beam, Curved (==== Flare, Braced Torso & Clean Taper/Exit', () => {
  it('welds Crit Hit-3 beam <=1px to live wand muzzle through Cast Recoil, aligns torso, sails past corridor edge, and collapses symmetrically to 1px with zero pre-vanish jump', () => {
    for (const arch of ['Humanoid', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'wand', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let maxMuzzleGapPx = 0;
      let sawBeam = false;
      let sawCurvedFlare = false;
      let peakOuterHalfPx = 0;
      let minCollapseHalfPx = Number.POSITIVE_INFINITY;
      let prevTipX: number | null = null;
      let lockedFadeExitX: number | null = null;
      let maxChargeLean = -Infinity;
      let minChargeLean = Infinity;

      stepChoreo(clock, choreo, 4700, 8, { now: 1000 }, (s) => {
        const t = s.actionElapsedMs;
        if (t >= WAND_CRIT_VORTEX_START_MS && t <= WAND_CRIT_VORTEX_END_MS) {
          const lean = s.attacker.frame.pose.torsoLeanRad;
          if (lean > maxChargeLean) maxChargeLean = lean;
          if (lean < minChargeLean) minChargeLean = lean;
        }
        const beam = s.ranged?.beamBolt;
        if (!beam) return;
        sawBeam = true;
        const hand = s.attacker.frame.sockets.hand_main;
        const liveMuzzle = getWandMuzzleWorld(hand.x, hand.y, resolveFighterWeaponAngleRad(s.attacker), 1);
        const gap = Math.hypot(beam.startX - liveMuzzle.x, beam.startY - liveMuzzle.y);
        if (gap > maxMuzzleGapPx) maxMuzzleGapPx = gap;

        expect(beam.exitX, `${arch} beam cut short behind target`).toBeGreaterThanOrEqual(LOGICAL_ARENA_WIDTH + 16);

        const g = sampleWandBeamGeometry(beam);
        if (g.flareActive && g.flareHalfHeightPx >= 10 && g.flareDepthPx >= 8) sawCurvedFlare = true;
        if (g.outerHalfPx > peakOuterHalfPx) peakOuterHalfPx = g.outerHalfPx;
        if (beam.progress >= 0.85 && g.visible) minCollapseHalfPx = Math.min(minCollapseHalfPx, g.outerHalfPx);
        if (prevTipX !== null) {
          expect(g.tipLogicalX, `${arch} beam tip jumped backward/erratically`).toBeGreaterThanOrEqual(prevTipX - 1e-4);
        }
        prevTipX = g.tipLogicalX;

        if (beam.progress >= 0.44) {
          if (lockedFadeExitX === null) lockedFadeExitX = g.tipLogicalX;
          expect(Math.abs(g.tipLogicalX - lockedFadeExitX), `${arch} beam jumped forward during fade`).toBeLessThanOrEqual(1e-4);
        }
      });

      expect(sawBeam, `${arch} beam missing`).toBe(true);
      expect(maxMuzzleGapPx, `${arch} muzzle detachment`).toBeLessThanOrEqual(1.0);
      expect(sawCurvedFlare, `${arch} curved (==== flare missing`).toBe(true);
      expect(peakOuterHalfPx, `${arch} beam too thin`).toBeGreaterThanOrEqual(6);
      expect(minCollapseHalfPx, `${arch} beam did not collapse down to 1px spark`).toBeLessThanOrEqual(1);
      expect(minChargeLean, `${arch} charge torso too far back`).toBeGreaterThanOrEqual(0.0);
      expect(maxChargeLean, `${arch} charge torso hunched forward`).toBeLessThanOrEqual(0.12);
    }

    // Verify curved (==== concave pixels wrap behind startX at center and flare forward at ±outerHalf, plus tapered tip
    const comp = new DualBufferCompositor({ createCanvas: null });
    const bg = hexToAbgr('#080810');
    comp.clear('#080810');
    renderRangedBeamBolt(comp, {
      startX: 140, startY: 185, targetX: 366, targetY: 180, exitX: 430, exitY: 178, progress: 0.28, isCritOverdrive: true,
    });
    const x0 = toPx(140);
    const y0 = toPx(185);
    let behindCenterLit = false;
    for (let dx = -4; dx <= -1; dx += 1) {
      if ((comp.colorPixels[y0 * comp.width + (x0 + dx)] ?? bg) !== bg) behindCenterLit = true;
    }
    expect(behindCenterLit).toBe(true);
    const tipX = toPx(430);
    const tipY = toPx(178);
    expect(comp.colorPixels[tipY * comp.width + tipX]).not.toBe(bg);
    expect(comp.colorPixels[(tipY - 6) * comp.width + tipX]).toBe(bg);
    expect(comp.colorPixels[(tipY + 6) * comp.width + tipX]).toBe(bg);
  });
});

describe('Pass 2B-POLISH-5 — 4. Fireball-Explodes-in-Face Backlash', () => {
  it('swells unstable fireball at face height, detonates fiery ember + dark soot burst wrenching head/torso back at rootOffsetX===0, smokes tip & lifts -18 floater', () => {
    for (const kf of WAND_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const preDet = sampleAnimClip(WAND_BACKLASH_CLIP, 235);
    const recoil = sampleAnimClip(WAND_BACKLASH_CLIP, 272);
    expect(preDet.torsoLeanRad).toBeGreaterThan(0.08);
    expect(recoil.torsoLeanRad).toBeLessThanOrEqual(-0.28);
    expect(recoil.headNodRad).toBeLessThanOrEqual(-0.24);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand' });
    choreo.setPhysicsTelemetryEnabled(true);
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Backlash', totalDamage: 18 });

    const expectedFloaterY = computeBacklashFloaterY(choreo.getAttackerRig());
    let sawSwellNearFace = false;
    let sawDetonate = false;
    let sawTipSmoke = false;
    let sawDarkSootParticle = false;
    let sawHotEmberParticle = false;
    let floaterY: number | null = null;
    let viols = 0;

    stepChoreo(clock, choreo, WAND_BACKLASH_CLIP.durationMs + 140, 4, { now: 1000 }, (s) => {
      viols += choreo.getPhysicsTelemetry().violations.length;
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      if (s.actionRunning) expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
      const blast = s.ranged?.backlashBlast;
      if (blast?.phase === 'swell') {
        const headY = s.attacker.frame.sockets.head.y;
        if (Math.abs(blast.y - headY) <= 10) sawSwellNearFace = true;
      } else if (blast?.phase === 'detonate') {
        sawDetonate = true;
      }
      if (s.ranged?.tipSmoke) sawTipSmoke = true;
      pools.combatFxPool.forEachActive((fx) => {
        if (fx.lightRadiusPx === 0 && (fx.colorHex === '#1c1917' || fx.colorHex === '#47405c' || fx.colorHex === '#736c82')) {
          sawDarkSootParticle = true;
        }
        if (fx.lightRadiusPx > 0 && (fx.colorHex === '#f97316' || fx.colorHex === '#fde047' || fx.colorHex === '#fffbeb')) {
          sawHotEmberParticle = true;
        }
      });
      if (floaterY === null) {
        pools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') floaterY = f.y;
        });
      }
    });

    expect(viols).toBe(0);
    expect(sawSwellNearFace).toBe(true);
    expect(sawDetonate).toBe(true);
    expect(sawTipSmoke).toBe(true);
    expect(sawDarkSootParticle).toBe(true);
    expect(sawHotEmberParticle).toBe(true);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);
  });
});

describe('Pass 2B-POLISH-5 — 5. Flourish Grip Sync & Outcome-Resolved Dodge Parity', () => {
  it('syncs WAND_VICTORY_FLOURISH_CLIP endpoints <0.5px/<0.02rad to broken-angle idle at VIOL 0 and keeps crisp embers & cooling smoke curl', () => {
    const idleChoreo = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'wand' });
    const idleSnap = idleChoreo.getSnapshot();
    const idleMain = idleSnap.attacker.frame.sockets.hand_main;
    const idleOff = idleSnap.attacker.frame.sockets.hand_off;
    const idleAng = resolveFighterWeaponAngleRad(idleSnap.attacker);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'wand' });
    choreo.setPhysicsTelemetryEnabled(true);
    choreo.playVictoryFlourish();

    const startSnap = choreo.getSnapshot();
    expect(Math.hypot(startSnap.attacker.frame.sockets.hand_main.x - idleMain.x, startSnap.attacker.frame.sockets.hand_main.y - idleMain.y)).toBeLessThan(0.5);
    expect(Math.hypot(startSnap.attacker.frame.sockets.hand_off.x - idleOff.x, startSnap.attacker.frame.sockets.hand_off.y - idleOff.y)).toBeLessThan(0.5);
    expect(wrapDelta(resolveFighterWeaponAngleRad(startSnap.attacker), idleAng)).toBeLessThan(0.02);

    let lastFlourishSnap: BattleSceneSnapshot | null = null;
    let viols = 0;
    stepChoreo(clock, choreo, WAND_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, (s) => {
      viols += choreo.getPhysicsTelemetry().violations.length;
      if (s.victoryFlourishRunning) lastFlourishSnap = s;
    });
    expect(viols).toBe(0);
    expect(lastFlourishSnap).not.toBeNull();
    expect(Math.hypot(lastFlourishSnap!.attacker.frame.sockets.hand_main.x - idleMain.x, lastFlourishSnap!.attacker.frame.sockets.hand_main.y - idleMain.y)).toBeLessThan(0.5);
    expect(wrapDelta(resolveFighterWeaponAngleRad(lastFlourishSnap!.attacker), idleAng)).toBeLessThan(0.02);
    expect(WAND_VICTORY_FLOURISH_CLIP.durationMs).toBe(1850);
    expect(sampleWandEmberWhipSparks({ elapsedMs: 460, durationMs: 1850, muzzleX: 160, muzzleY: 185, facing: 1 })).toHaveLength(12);
    expect(sampleWandCoolingSmokeCurl({ elapsedMs: 1200, durationMs: 1850, muzzleX: 160, muzzleY: 185, facing: 1 }).length).toBeGreaterThanOrEqual(8);
  });

  it('suppresses failed_sidestep on Hit-3 Dodge, plays Ghost-Phase Dodge (0 hit-flash, 0 blood), and flies dodged bolts & beam cleanly past defender', () => {
    expect(WAND_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);

    for (const verdict of ['Normal', 'Graze', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'wand', verdict, forceDodge: true, targetHp: 500, targetMaxHp: 500 });

      let sawCue = false;
      let sawFlash = false;
      let peakBlood = 0;
      let sawPhaseAlpha = false;
      let maxGhosts = 0;
      let maxProjX = 0;
      let sawTipSmoke = false;
      let sawDodgedBeam = false;
      let viols = 0;

      stepChoreo(clock, choreo, 3000, 8, { now: 1000 }, (s) => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        if (s.activeDefenderCue?.active) sawCue = true;
        if (s.defender.hitFlashHex !== null) sawFlash = true;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
        if (s.defender.dodgeGhosts.length > maxGhosts) maxGhosts = s.defender.dodgeGhosts.length;
        if (s.ranged?.tipSmoke) sawTipSmoke = true;
        if (s.ranged?.beamBolt?.isDodged === true && s.ranged.beamBolt.exitX >= LOGICAL_ARENA_WIDTH + 16) sawDodgedBeam = true;
        for (const p of s.ranged?.projectiles ?? []) {
          if (p.x > maxProjX) maxProjX = p.x;
        }
      });

      const end = choreo.getSnapshot();
      expect(viols, `wand ${verdict} dodge VIOL`).toBe(0);
      expect(sawCue, `wand ${verdict} fired defenderCue`).toBe(false);
      expect(sawFlash, `wand ${verdict} flashed defender`).toBe(false);
      expect(peakBlood, `wand ${verdict} emitted blood`).toBe(0);
      expect(sawPhaseAlpha, `wand ${verdict} missing Ghost-Phase alpha`).toBe(true);
      expect(maxGhosts, `wand ${verdict} missing 3 silver ghosts`).toBeGreaterThanOrEqual(3);
      expect(maxProjX, `wand ${verdict} bolt stopped on chest`).toBeGreaterThan(DESKTOP_ENEMY_X + 30);
      expect(maxProjX, `wand ${verdict} bolt did not clear right bound`).toBeGreaterThanOrEqual(LOGICAL_ARENA_WIDTH - 24);
      expect(sawTipSmoke, `wand ${verdict} triggered phantom graze tipSmoke on dodge`).toBe(false);
      expect(end.defenderHp).toBe(500);
      expect(end.defenderSkidDistancePx).toBe(0);
      if (verdict === 'Crit') expect(sawDodgedBeam).toBe(true);
    }

    // Partial dodge: Hit 3 dodged suppresses failed_sidestep while priming Hits 1-2 land
    const partClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const partChoreo = new BattleChoreographer({ clock: partClock, pools: createRenderPools(), attackerWeapon: 'wand' });
    partChoreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', dodgedHitIndices: [2], targetHp: 500, targetMaxHp: 500 });
    let sawPartialCue = false;
    stepChoreo(partClock, partChoreo, 2900, 10, { now: 1000 }, (s) => {
      if (s.activeDefenderCue?.active) sawPartialCue = true;
    });
    const partEnd = partChoreo.getSnapshot();
    expect(sawPartialCue).toBe(false);
    expect(partEnd.triggeredGates[0]!.dodged).toBe(false);
    expect(partEnd.triggeredGates[1]!.dodged).toBe(false);
    expect(partEnd.triggeredGates[2]!.dodged).toBe(true);
    expect(partEnd.defenderHp).toBeLessThan(500);
  });
});
