import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  GREATSWORD_BACKLASH_CLIP,
  GREATSWORD_CRIT_CLIP,
  GREATSWORD_CRIT_GUARD_DURATION_MS,
  GREATSWORD_GRAZE_CLIP,
  GREATSWORD_IDLE_CLIP,
  GREATSWORD_NORMAL_CLIP,
  GREATSWORD_VICTORY_DURATION_MS,
  GREATSWORD_VICTORY_FLOURISH_CLIP,
  GREATSWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/greatsword_clips.ts';
import { DualBufferCompositor, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import {
  GREATSWORD_HAND_DUST_CLAP1_MS,
  GREATSWORD_HAND_DUST_CLAP2_MS,
  renderFloorBurialEntrySlit,
  renderGreatswordFlourishFx,
  sampleGreatswordHandDustMotes,
} from '../src/presentation/render/flourish_fx.ts';
import {
  isPerspectiveSlashStyle,
  renderPerspectiveSlash,
  resolvePerspectiveSlashGeometry,
} from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SkeletonRig,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import {
  GREATSWORD_GRIP_RAIL_BOUNDS,
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
  renderMeleeWeapon,
  renderPinnedWorldWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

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

function getGreatswordRenderedAxis(snap: ReturnType<BattleChoreographer['getSnapshot']>): {
  readonly angleRad: number;
  readonly gripLenPx: number;
} {
  const s = snap.attacker.frame.sockets;
  const axis = computeTwoHandPommelAxis(s.hand_main, s.hand_off, snap.attacker.facing);
  return { angleRad: axis.angleRad, gripLenPx: axis.gripLenPx };
}

function countPixelsBelowFloor(comp: DualBufferCompositor, floorY: number, bgHex: string): number {
  const bg = hexToAbgr(bgHex);
  const startY = toPx(floorY) + 1;
  let count = 0;
  for (let y = startY; y < comp.height; y += 1) {
    for (let x = 0; x < comp.width; x += 1) {
      if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bg) count += 1;
    }
  }
  return count;
}

describe('Pass 2B-M3 — Greatsword Clip Registration, Pacing & Heavy Broadblade Profile', () => {
  it('registers all 7 Greatsword clips, locks 2-hit Crit (0.30/0.70, ~3.6s) and >= 2200ms Victory Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('greatsword', slot)).toBe(true);
    }

    expect([
      GREATSWORD_IDLE_CLIP,
      GREATSWORD_NORMAL_CLIP,
      GREATSWORD_CRIT_CLIP,
      GREATSWORD_GRAZE_CLIP,
      GREATSWORD_WHIFF_CLIP,
      GREATSWORD_BACKLASH_CLIP,
      GREATSWORD_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(GREATSWORD_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(3400);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('greatsword')).toBe(GREATSWORD_VICTORY_DURATION_MS);

    const def = getWeaponById('greatsword');
    expect(def.normalScript.hits).toHaveLength(1);
    const normalRealMs = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normalRealMs).toBeGreaterThanOrEqual(1900);
    expect(normalRealMs).toBeLessThanOrEqual(2100);

    const crit = def.critScript;
    expect(crit.hits).toHaveLength(2);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.3, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.7, 6);
    expect(Math.abs(crit.hits[0]!.dmgWeight + crit.hits[1]!.dmgWeight - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[0]!.freezeMs).toBe(90);
    expect(crit.hits[1]!.freezeMs).toBe(220);
    expect(crit.hits[1]!.shakePx).toBe(6);

    const critRealMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critRealMs).toBeGreaterThanOrEqual(3500);
    expect(critRealMs).toBeLessThanOrEqual(3700);
    expect(WEAPON_PHYSICS_PROFILES.greatsword.massKg).toBe(8.5);
    expect(WEAPON_PHYSICS_PROFILES.greatsword.comRatio).toBe(0.62);
    expect(WEAPON_PHYSICS_PROFILES.greatsword.wristLockCapRad).toBe(0.22);
  });
});

describe('Pass 2B-M3 — Law 1 Grip Rail, <= 0.22 rad Wrist-Lock & Floor Clearance', () => {
  it('places zero handle pixels forward of hand_main and renders 3-layer knuckle-wrap over hand_main', () => {
    expect(GREATSWORD_GRIP_RAIL_BOUNDS.gripMaxX).toBeLessThanOrEqual(0);
    expect(GREATSWORD_GRIP_RAIL_BOUNDS.guardMinX).toBeGreaterThan(0);
    expect(GREATSWORD_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(GREATSWORD_GRIP_RAIL_BOUNDS.guardMinX);

    const haftDark = hexToAbgr(HAFT_DARK_HEX);
    const haftLit = hexToAbgr(HAFT_LIT_HEX);
    const comp = new DualBufferCompositor({ createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const axis = getGreatswordRenderedAxis(snap);

    expect(Math.cos(axis.angleRad)).toBeLessThan(-0.7);
    expect(Math.sin(axis.angleRad)).toBeGreaterThan(0);

    comp.clear('#000000');
    renderMeleeWeapon(comp, {
      weaponId: 'greatsword',
      sockets: snap.attacker.frame.sockets,
      frame: snap.attacker.frame,
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
      perspectiveState: 'profile',
    });

    const cosA = Math.cos(axis.angleRad);
    const sinA = Math.sin(axis.angleRad);
    const hx = toPx(hand.x);
    const hy = toPx(hand.y);
    let handleInFrontPx = 0;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        const px = comp.colorPixels[y * comp.width + x] ?? 0;
        if (px !== haftDark && px !== haftLit) continue;
        const proj = (x - hx) * cosA + (y - hy) * sinA;
        if (proj > 0.75 * RENDER_SCALE) handleInFrontPx += 1;
      }
    }
    expect(handleInFrontPx).toBe(0);

    comp.clear('#000000');
    renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });
    const trimMid = hexToAbgr(ARCHETYPE_SPECS.Humanoid.palette.trimMetal.mid);
    const trimDark = hexToAbgr(ARCHETYPE_SPECS.Humanoid.palette.trimMetal.dark);
    let matchedWrapPx = 0;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const px = comp.colorPixels[(hy + dy) * comp.width + (hx + dx)] ?? 0;
        if (px === trimMid || px === trimDark) matchedWrapPx += 1;
      }
    }
    expect(matchedWrapPx).toBeGreaterThanOrEqual(2);
  });

  it('enforces <= 0.22 rad wrist-lock (0 AnatomyProfile violations across all 7 clips) and tipY <= ARENA_FLOOR_Y - 2 on all non-burial clips', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idlePools = createRenderPools();
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: idlePools, attackerWeapon: 'greatsword' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    stepChoreo(idleClock, idleChoreo, 700, 12, { now: 1000 }, (snap) => {
      expect(idleChoreo.getPhysicsTelemetry().violations).toHaveLength(0);
      const axis = getGreatswordRenderedAxis(snap);
      const hand = snap.attacker.frame.sockets.hand_main;
      const tip = getWeaponTipWorld('greatsword', hand.x, hand.y, axis.angleRad, 1, snap.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
    });

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'greatsword', verdict, targetHp: 450, targetMaxHp: 450 });

      stepChoreo(clock, choreo, 3850, 12, { now: 1000 }, (snap) => {
        const violations: readonly AnatomyViolation[] = choreo.getPhysicsTelemetry().violations;
        expect(violations, `${verdict}@${snap.actionElapsedMs}ms ${JSON.stringify(violations)}`).toHaveLength(0);
        if (verdict !== 'Crit') {
          const axis = getGreatswordRenderedAxis(snap);
          const hand = snap.attacker.frame.sockets.hand_main;
          const tip = getWeaponTipWorld('greatsword', hand.x, hand.y, axis.angleRad, 1, snap.attacker.perspectiveState);
          expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
        }
      });
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicPools = createRenderPools();
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: vicPools, attackerWeapon: 'greatsword' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    stepChoreo(vicClock, vicChoreo, GREATSWORD_VICTORY_DURATION_MS + 100, 12, { now: 1000 }, () => {
      expect(vicChoreo.getPhysicsTelemetry().violations).toHaveLength(0);
    });

    const directRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const clip of [GREATSWORD_IDLE_CLIP, GREATSWORD_VICTORY_FLOURISH_CLIP]) {
      for (let t = 0; t <= clip.durationMs; t += 12) {
        const directViol: AnatomyViolation[] = [];
        applySampledClipToRig(directRig, 'greatsword', sampleAnimClip(clip, t), 0, 0, 0, 0, 0, directViol);
        expect(directViol, `${clip.id}@${t}ms ${JSON.stringify(directViol)}`).toHaveLength(0);
      }
    }
  });
});

describe('Pass 2B-M3 — Law 2 Continuity, Coiled Back-Hop Parity & Backlash 0-X-Drift', () => {
  it('maintains <= 0.35 rad / 16ms dash-to-windup continuity and facing === 1 across Normal, Crit, Graze, and Whiff', () => {
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
      const script = choreo.playMeleeAction({ weaponId: 'greatsword', verdict, targetHp: 450, targetMaxHp: 450 });
      const dashStart = script.windupMs;
      const dashEnd = script.windupMs + script.dashMs;
      let prevAngle: number | null = null;
      let maxDashStepRad = 0;

      stepChoreo(clock, choreo, 3850, 16, { now: 1000 }, (snap, hitstop) => {
        expect(snap.attacker.facing).toBe(1);
        if (hitstop || !snap.actionRunning) return;
        const { angleRad } = getGreatswordRenderedAxis(snap);
        if (snap.actionElapsedMs >= dashStart && snap.actionElapsedMs <= dashEnd + 16) {
          if (prevAngle !== null) {
            let diff = Math.abs(angleRad - prevAngle);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff > maxDashStepRad) maxDashStepRad = diff;
          }
          prevAngle = angleRad;
        }
      });

      expect(maxDashStepRad).toBeLessThanOrEqual(0.35);
    }
  });

  it('preserves strict rootOffsetX === 0 and zero X-drift on Greatsword Backlash', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Backlash', targetHp: 200, targetMaxHp: 200 });

    stepChoreo(clock, choreo, 1100, 10, { now: 1000 }, (snap) => {
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      expect(snap.camera.x).toBe(0);
      if (snap.actionRunning) {
        expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
      }
    });
  });
});

describe('Pass 2B-M3 — allowFloorBurial Scissor Clip, Detached Pinned Blade & Flourish FX', () => {
  it('guarantees 0 rendered weapon pixels below ARENA_FLOOR_Y during Crit Hit 2 slam and Victory Flourish deep plant, and clears dark entry slit after pry-out', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });

    const critClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const critPools = createRenderPools();
    const critChoreo = new BattleChoreographer({ clock: critClock, pools: critPools, attackerWeapon: 'greatsword' });
    critChoreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

    let sawBuriedCrit = false;
    let sawPryTremorCrit = false;
    let sawSlitClearedCrit = false;
    let sawGuardBreak = false;

    stepChoreo(critClock, critChoreo, 3900, 10, { now: 1000 }, (snap) => {
      if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'desperate_guard_break') {
        sawGuardBreak = true;
        expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
        expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
      }
      if (snap.floorBurial?.active && snap.floorBurial.buriedDepthPx > 0.2) {
        sawBuriedCrit = true;
        if (Math.abs(snap.floorBurial.pryTremorPx) > 0.05) sawPryTremorCrit = true;
        comp.clear('#000000');
        renderMeleeWeapon(comp, {
          weaponId: 'greatsword',
          sockets: snap.attacker.frame.sockets,
          frame: snap.attacker.frame,
          facing: 1,
          biomeRimHex: '#a3b3cc',
          slot: 'equipped',
          perspectiveState: snap.attacker.perspectiveState,
          allowFloorBurial: true,
          burialFloorY: ARENA_FLOOR_Y,
        });
        renderFloorBurialEntrySlit(comp, snap.floorBurial.entryX, ARENA_FLOOR_Y, snap.floorBurial.slitHalfWidthPx);
        expect(countPixelsBelowFloor(comp, ARENA_FLOOR_Y, '#000000')).toBe(0);
      } else if (sawBuriedCrit && snap.actionElapsedMs > 2250) {
        sawSlitClearedCrit = true;
      }
    });

    expect(GREATSWORD_CRIT_GUARD_DURATION_MS).toBeGreaterThanOrEqual(140);
    expect(sawGuardBreak).toBe(true);
    expect(sawBuriedCrit).toBe(true);
    expect(sawPryTremorCrit).toBe(true);
    expect(sawSlitClearedCrit).toBe(true);

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicPools = createRenderPools();
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: vicPools, attackerWeapon: 'greatsword' });
    vicChoreo.playVictoryFlourish();

    let sawPinnedUpright = false;
    let sawFreeHandsClap = false;
    let sawVicPryTremor = false;
    let sawVicSlitCleared = false;

    stepChoreo(vicClock, vicChoreo, GREATSWORD_VICTORY_DURATION_MS + 150, 10, { now: 1000 }, (snap) => {
      if (snap.pinnedWorldWeapon) {
        sawPinnedUpright = true;
        if (snap.attacker.weaponId === null) sawFreeHandsClap = true;
        comp.clear('#000000');
        renderPinnedWorldWeapon(comp, {
          weaponId: snap.pinnedWorldWeapon.weaponId,
          worldX: snap.pinnedWorldWeapon.worldX,
          worldY: snap.pinnedWorldWeapon.worldY,
          angleRad: snap.pinnedWorldWeapon.angleRad,
          facing: snap.pinnedWorldWeapon.facing,
          biomeRimHex: '#a3b3cc',
          allowFloorBurial: true,
          floorY: ARENA_FLOOR_Y,
          pryTremorPx: snap.pinnedWorldWeapon.pryTremorPx,
        });
        renderFloorBurialEntrySlit(comp, snap.pinnedWorldWeapon.worldX, ARENA_FLOOR_Y, 5);
        expect(countPixelsBelowFloor(comp, ARENA_FLOOR_Y, '#000000')).toBe(0);
      }
      if (snap.floorBurial?.active && Math.abs(snap.floorBurial.pryTremorPx) > 0.05) {
        sawVicPryTremor = true;
      }
      if (sawPinnedUpright && !snap.floorBurial && snap.victoryFlourishElapsedMs > 2970) {
        sawVicSlitCleared = true;
      }
    });

    expect(sawPinnedUpright).toBe(true);
    expect(sawFreeHandsClap).toBe(true);
    expect(sawVicPryTremor).toBe(true);
    expect(sawVicSlitCleared).toBe(true);
    expect(vicChoreo.getSnapshot().floorBurial).toBeNull();
    expect(vicChoreo.getSnapshot().pinnedWorldWeapon).toBeNull();

    const clap1 = sampleGreatswordHandDustMotes({
      elapsedMs: GREATSWORD_HAND_DUST_CLAP1_MS + 60,
      durationMs: GREATSWORD_VICTORY_DURATION_MS,
      handsCenterX: 120,
      handsCenterY: 192,
      bladeAnchorX: 125,
      bladeAnchorY: 202,
      facing: 1,
    });
    const clap2 = sampleGreatswordHandDustMotes({
      elapsedMs: GREATSWORD_HAND_DUST_CLAP2_MS + 60,
      durationMs: GREATSWORD_VICTORY_DURATION_MS,
      handsCenterX: 120,
      handsCenterY: 192,
      bladeAnchorX: 125,
      bladeAnchorY: 202,
      facing: 1,
    });
    expect(clap1.length).toBeGreaterThanOrEqual(6);
    expect(clap2.length).toBeGreaterThanOrEqual(6);

    comp.clear('#000000');
    renderGreatswordFlourishFx(comp, {
      elapsedMs: GREATSWORD_HAND_DUST_CLAP2_MS + 100,
      durationMs: GREATSWORD_VICTORY_DURATION_MS,
      handsCenterX: 120,
      handsCenterY: 192,
      bladeAnchorX: 125,
      bladeAnchorY: 202,
      facing: 1,
    });
    expect(comp.colorPixels.some((p) => p !== hexToAbgr('#000000'))).toBe(true);
  });
});

describe('Pass 2B-M3 — Floor-Slam Pancake Scaling, Lethal/Dodge Guards, Slashes & ColossalPinnacle Graze', () => {
  it('scales Floor-Slam Pancake cleanly across Humanoid, FloatingCaster, HeavyBrute, ColossalPinnacle, plus Lethal and Dodge guards', () => {
    const cases: readonly (readonly [SkeletonArchetypeId, number, number])[] = [
      ['Humanoid', 0.92, 0.99],
      ['FloatingCaster', 0.92, 0.99],
      ['ClockworkConstruct', 0.86, 0.94],
      ['HeavyBrute', 0.52, 0.6],
      ['ColossalPinnacle', 0.2, 0.28],
    ];

    for (const [arch, minCollapse, maxCollapse] of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'greatsword',
        defenderArchetype: arch,
      });
      choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let peakCollapse = 0;
      let sawGroundedDuringPry = false;
      let sawKneelRise = false;

      stepChoreo(clock, choreo, 4700, 10, { now: 1000 }, (snap) => {
        if (snap.defender.collapseProgress > peakCollapse) peakCollapse = snap.defender.collapseProgress;
        if (snap.actionRunning && snap.actionElapsedMs >= 1800 && snap.actionElapsedMs <= 2200) {
          if (snap.defenderPancakePhase === 'grounded_pancake') sawGroundedDuringPry = true;
        }
        if (snap.defenderPancakePhase === 'kneel_rise') sawKneelRise = true;
      });

      expect(peakCollapse).toBeGreaterThanOrEqual(minCollapse);
      expect(peakCollapse).toBeLessThanOrEqual(maxCollapse);
      expect(sawGroundedDuringPry).toBe(true);
      if (arch === 'Humanoid' || arch === 'FloatingCaster' || arch === 'ClockworkConstruct') {
        expect(sawKneelRise).toBe(true);
      }
      expect(choreo.getSnapshot().defender.collapseProgress).toBe(0);
      expect(choreo.getSnapshot().defender.isFallen).toBe(false);
    }

    const lethalClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const lethalPools = createRenderPools();
    const lethalChoreo = new BattleChoreographer({ clock: lethalClock, pools: lethalPools, attackerWeapon: 'greatsword' });
    lethalChoreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceLethal: true, targetHp: 50, targetMaxHp: 200 });
    let stoodBackUpAfterLethal = false;
    stepChoreo(lethalClock, lethalChoreo, 5400, 10, { now: 1000 }, (snap) => {
      if (snap.defenderPancakePhase === 'stand_up' || snap.defenderPancakePhase === 'kneel_rise') {
        stoodBackUpAfterLethal = true;
      }
    });
    expect(stoodBackUpAfterLethal).toBe(false);
    expect(lethalChoreo.getSnapshot().defender.isFallen).toBe(true);
    expect(lethalChoreo.getSnapshot().defender.collapseProgress).toBe(1);

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgePools = createRenderPools();
    const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: dodgePools, attackerWeapon: 'greatsword' });
    dodgeChoreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceDodge: true, targetHp: 400, targetMaxHp: 400 });
    let dodgePancaked = false;
    let dodgeBuriedStone = false;
    stepChoreo(dodgeClock, dodgeChoreo, 3900, 10, { now: 1000 }, (snap) => {
      if (snap.defenderPancakePhase && snap.defenderPancakePhase !== 'none') dodgePancaked = true;
      if (snap.defender.collapseProgress > 0.01) dodgePancaked = true;
      if (snap.floorBurial?.active) dodgeBuriedStone = true;
    });
    expect(dodgePancaked).toBe(false);
    expect(dodgeBuriedStone).toBe(true);
  });

  it('skims ColossalPinnacle front armor cleanly on Greatsword Graze and renders deterministic 2.5D perspective slashes', () => {
    expect(isPerspectiveSlashStyle('greatsword_sweep')).toBe(true);
    expect(isPerspectiveSlashStyle('greatsword_rising')).toBe(true);
    expect(resolvePerspectiveSlashGeometry('greatsword_sweep').bandPx).toBeGreaterThanOrEqual(12);

    const compA = new DualBufferCompositor({ createCanvas: null });
    const compB = new DualBufferCompositor({ createCanvas: null });
    for (const style of ['greatsword_sweep', 'greatsword_rising'] as const) {
      compA.clear('#000000');
      compB.clear('#000000');
      const arc = { style, originX: 205, originY: 184, facing: 1 as const, aimElevationRad: 0, progress: 0.25, isCrit: true, radiusPx: 44, bladeLocked: true };
      renderPerspectiveSlash(compA, arc);
      renderPerspectiveSlash(compB, arc);
      expect(compA.colorPixels).toEqual(compB.colorPixels);
      expect(compA.lightPixels).toEqual(compB.lightPixels);
    }

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const targetArch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: 'greatsword',
          defenderArchetype: targetArch,
          lanePreset,
        });
        choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Graze', targetHp: 300, targetMaxHp: 300 });
        const script = getWeaponById('greatsword').grazeScript;
        const hitAbs = script.windupMs + script.dashMs + script.hits[0]!.t;

        let contactTipOffsetFromFront: number | null = null;
        let minBodyGapPx = Number.POSITIVE_INFINITY;

        stepChoreo(clock, choreo, 1500, 10, { now: 1000 }, (snap) => {
          const defFront = snap.defender.frame.sockets.hurtbox.x;
          const bodyGap = defFront - (snap.attacker.x + ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx);
          if (bodyGap < minBodyGapPx) minBodyGapPx = bodyGap;

          if (Math.abs(snap.actionElapsedMs - hitAbs) <= 6 && contactTipOffsetFromFront === null) {
            const hand = snap.attacker.frame.sockets.hand_main;
            const { angleRad } = getGreatswordRenderedAxis(snap);
            const tip = getWeaponTipWorld('greatsword', hand.x, hand.y, angleRad, 1, snap.attacker.perspectiveState);
            contactTipOffsetFromFront = tip.x - defFront;
          }
        });

        expect(minBodyGapPx).toBeGreaterThan(4);
        expect(contactTipOffsetFromFront).not.toBeNull();
        expect(contactTipOffsetFromFront!).toBeGreaterThanOrEqual(-2.5);
        expect(contactTipOffsetFromFront!).toBeLessThanOrEqual(6.5);
      }
    }
  });
});
