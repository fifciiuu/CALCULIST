import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { AXE_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  AXE_HERESY_COLOSSAL_STEP_IN_PX,
  AXE_HERESY_YANK_HIT_MS,
  AXE_HERESY_YANK_PULL_PX,
  AXE_HERESY_YANK_SETTLE_MS,
  resolveActionScriptAndClip,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { sampleDefenderCue } from '../src/presentation/physics/contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { BOW_BASE_PALETTE, renderBowWeapon } from '../src/presentation/render/bow_fx.ts';
import { renderDefenderBootCracks, renderHeroClashSurgeAura } from '../src/presentation/render/clash_fx.ts';
import { AXE_CRIT_CLIP } from '../src/presentation/render/clips/axe_clips.ts';
import {
  AXE_HERESY_CLASH_START_MS,
  AXE_HERESY_CRIT_CLIP,
  AXE_HERESY_DURATION_MS,
  AXE_HERESY_HIT4_ABS_MS,
  AXE_HERESY_RESIST_DURATION_MS,
  AXE_HERESY_RESIST_START_MS,
} from '../src/presentation/render/clips/axe_heresy_clip.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applySampledClipToRig, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { SWORD_CRIT_CLIP } from '../src/presentation/render/clips/sword_clips.ts';
import { SWORD_HERESY_CRIT_CLIP } from '../src/presentation/render/clips/sword_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { renderPerspectiveSlash } from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SKELETON_ARCHETYPE_IDS, type SkeletonArchetypeId, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { getWeaponTipWorld } from '../src/presentation/render/weapon_renderer.ts';

function createStepper(clock: MasterClock, choreo: BattleChoreographer) {
  let now = 1000;
  clock.step(now);
  return (
    durationMs: number,
    stepMs = 8,
    onTick?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
  ) => {
    let rem = durationMs;
    while (rem > 0) {
      const dt = Math.min(stepMs, rem);
      now += dt;
      const tick = clock.step(now);
      choreo.step(tick);
      onTick?.(choreo.getSnapshot(), tick.hitstopActive);
      rem -= dt;
    }
  };
}

function countSubFloorPixels(comp: DualBufferCompositor, bgAbgr: number): { color: number; light: number } {
  const floorLocalY = INTERNAL_FLOOR_Y - comp.bufferOriginY;
  let color = 0;
  let light = 0;
  for (let ly = floorLocalY + 1; ly < comp.height; ly += 1) {
    const row = ly * comp.width;
    for (let lx = 0; lx < comp.width; lx += 1) {
      if ((comp.colorPixels[row + lx] ?? 0) !== bgAbgr) color += 1;
      if ((comp.lightPixels[row + lx] ?? 0) !== 0) light += 1;
    }
  }
  return { color, light };
}

describe('Pass 2B-H2 — 1. Axe Heresy Crit Registration & Universal Heresy Prefix Law', () => {
  it('registers axe_heresy_crit (4 hits 0.14/0.16/0.18/0.52, ~5.2-5.6s real) and matches axe_crit Hits 1-2 & flipWeaponEdge verbatim while keeping 2B-H3..H10 in fallback', () => {
    const regScript = WEAPON_ACTION_REGISTRY.get('axe_heresy_crit');
    expect(regScript).toBeDefined();
    expect(regScript).toBe(AXE_HERESY_CRIT);
    expect(getWeaponById('axe').heresyCritScript).toBe(AXE_HERESY_CRIT);
    expect(validateActionScript(AXE_HERESY_CRIT).valid).toBe(true);

    const stdAxe = getWeaponById('axe').critScript;
    expect(stdAxe.id).toBe('axe_crit');
    expect(stdAxe.hits).toHaveLength(3);
    expect(stdAxe.hits.map((h) => h.dmgWeight)).toEqual([0.22, 0.23, 0.55]);

    expect(AXE_HERESY_CRIT.windupMs).toBe(stdAxe.windupMs);
    expect(AXE_HERESY_CRIT.dashMs).toBe(stdAxe.dashMs);
    expect(AXE_HERESY_CRIT.hits).toHaveLength(4);
    expect(AXE_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.14, 0.16, 0.18, 0.52]);
    const weightSum = AXE_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 2; i += 1) {
      expect(AXE_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} rel t`).toBe(stdAxe.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(AXE_HERESY_CRIT, i), `Hit ${i + 1} abs t`).toBe(getHitAbsoluteTimeMs(stdAxe, i));
    }

    const simMs = getActionTotalDurationMs(AXE_HERESY_CRIT);
    const freezeMs = AXE_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(AXE_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(5200);
    expect(realMs).toBeLessThanOrEqual(5600);
    expect(AXE_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);

    const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip('axe', 'heresy_crit');
    expect(clip).toBe(AXE_HERESY_CRIT_CLIP);
    expect(clip?.durationMs).toBe(simMs);

    const stdPrefix = AXE_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= 990);
    const heresyPrefix = AXE_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= 990);
    expect(heresyPrefix).toEqual(stdPrefix);

    const hit2Sample = sampleAnimClip(AXE_HERESY_CRIT_CLIP, getHitAbsoluteTimeMs(AXE_HERESY_CRIT, 1));
    expect(hit2Sample.flipWeaponEdge).toBe(true);

    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      if (weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets' || weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'throwing_daggers' || weaponId === 'astral_orb') {
        expect(res.isBespokeHeresyCrit, `${weaponId} bespoke`).toBe(true);
        expect(res.clipSlot).toBe('heresy_crit');
        expect(res.script.id).toBe(`${weaponId}_heresy_crit`);
      } else {
        expect(res.isBespokeHeresyCrit, `${weaponId} fallback`).toBe(false);
        expect(res.clipSlot).toBe('crit');
        expect(res.script.id).toBe(getWeaponById(weaponId).critScript.id);
      }
    }
  });
});

describe('Pass 2B-H2 — 2. Full 4ms VIOL 0 Sweep, Floor Clearance, 0 Sub-Floor Pixels & Restrained Hit-4 Finish', () => {
  it('enforces VIOL 0 (<= 0.22 rad Axe cap), tipY <= ARENA_FLOOR_Y - 2, restrained Hit-4 follow-through, 0 NaN, and 0 sub-floor pixels', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 310, floorY: ARENA_FLOOR_Y, facing: 1 });
    let peakHit4Rad = -Math.PI;
    for (let t = 0; t <= AXE_HERESY_DURATION_MS; t += 4) {
      const viols: AnatomyViolation[] = [];
      const res = applyWeaponActionClipPlayback(rig, 'axe', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0, 1, 1, viols);
      expect(viols, `t=${t}ms viols: ${JSON.stringify(viols)}`).toHaveLength(0);
      expect(res.violations ?? [], `t=${t}ms`).toHaveLength(0);

      const frame = rig.getSolvedFrame();
      const hand = frame.sockets.hand_main;
      expect(Number.isFinite(hand.x)).toBe(true);
      expect(Number.isFinite(hand.y)).toBe(true);
      const bladeAng = (hand.angleRad - 0.92) + res.weaponAngleRad;
      const tip = getWeaponTipWorld('axe', hand.x, hand.y, bladeAng, 1, res.perspectiveState);
      expect(Number.isFinite(tip.x)).toBe(true);
      expect(Number.isFinite(tip.y)).toBe(true);
      expect(tip.y, `t=${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      if (t >= AXE_HERESY_HIT4_ABS_MS && t <= 3980 && bladeAng > peakHit4Rad) peakHit4Rad = bladeAng;
    }
    expect(peakHit4Rad).toBeGreaterThanOrEqual(0.36);
    expect(peakHit4Rad).toBeLessThanOrEqual(0.54);

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      comp.clear(bgHex);
      renderHeroClashSurgeAura(comp, {
        rootX: preset === 'portrait' ? 280 : 325, floorY: ARENA_FLOOR_Y, facing: 1, intensity: 0.95, progress: 0.6, heresyTier: 'heresy',
      });
      renderDefenderBootCracks(comp, {
        rootX: preset === 'portrait' ? 320 : 372, floorY: ARENA_FLOOR_Y, facing: -1, intensity: 0.95, progress: 0.6, heresyTier: 'heresy',
      });
      renderPerspectiveSlash(comp, {
        style: 'axe_cleave', originX: preset === 'portrait' ? 292 : 336, originY: 184, facing: 1,
        aimElevationRad: 0, progress: 0.25, isCrit: true, radiusPx: 42, bladeLocked: true, heresyTier: 'heresy',
      });
      const sub = countSubFloorPixels(comp, bgAbgr);
      expect(sub.color, `${preset} sub-floor color`).toBe(0);
      expect(sub.light, `${preset} sub-floor light`).toBe(0);
      expect(comp.countLitPixels()).toBeGreaterThan(25);
    }
  }, 15_000);
});

describe('Pass 2B-H2 — 3. Yank-Crush Physics Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  it.each(['desktop', 'portrait'] as const)(
    'runs Blast (+X) -> panic_backpedal -> resist_dig_in (45-60ms snag) -> Yank (-26/-16/-8px + Colossal +10px step-in) -> 3-beat Ruby Clash -> Back-Hop Home on %s',
    (lanePreset) => {
      const heroHomeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyHomeX = lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;

      const resistCue = AXE_HERESY_CRIT_CLIP.defenderCues?.find((c) => c.kind === 'resist_dig_in');
      expect(resistCue).toBeDefined();
      const sEarly = sampleDefenderCue(resistCue!, AXE_HERESY_RESIST_START_MS + 10, 'Humanoid', -1);
      const sMid = sampleDefenderCue(resistCue!, AXE_HERESY_RESIST_START_MS + 48, 'Humanoid', -1);
      const sPost = sampleDefenderCue(resistCue!, AXE_HERESY_RESIST_START_MS + 70, 'Humanoid', -1);
      expect(sEarly.active && Math.abs(sEarly.tremorPx) > 0).toBe(true);
      expect(sMid.active && Math.abs(sMid.tremorPx) > 0).toBe(true);
      expect(sPost.active && sPost.tremorPx === 0).toBe(true);
      expect(AXE_HERESY_RESIST_DURATION_MS * 0.45).toBeGreaterThanOrEqual(45);
      expect(AXE_HERESY_RESIST_DURATION_MS * 0.45).toBeLessThanOrEqual(60);

      for (const defenderArchetype of SKELETON_ARCHETYPE_IDS as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe', defenderArchetype, lanePreset });
        choreo.setPhysicsTelemetryEnabled(true);
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);

        const script = choreo.playMeleeAction({
          weaponId: 'axe', verdict: 'Crit', heresyTier: 'heresy', targetHp: 600, targetMaxHp: 600,
        });
        expect(script.id).toBe('axe_heresy_crit');
        const dashX = choreo.getDashX();

        let maxDefX = enemyHomeX;
        let maxCollapseBeforeYank = 0;
        let preYankDefX = enemyHomeX;
        let postYankDefX = enemyHomeX;
        let clashHeroX = dashX;
        let sawPanic = false;
        let sawResist = false;
        let stalemateFrames = 0;
        let stalemateHandYRef: number | null = null;
        let stalemateDrift = 0;
        let peakSurge = 0;
        let peakCracks = 0;
        let sawBreak = false;
        let maxAirborneLift = 0;
        let totalViols = 0;

        step(6800, 8, (snap, hitstop) => {
          totalViols += choreo.getPhysicsTelemetry().violationCount;
          if (snap.defender.x > maxDefX) maxDefX = snap.defender.x;
          if (snap.attacker.airborneLiftPx > maxAirborneLift) maxAirborneLift = snap.attacker.airborneLiftPx;
          if (!hitstop && snap.actionElapsedMs >= 990 && snap.actionElapsedMs < AXE_HERESY_YANK_HIT_MS - 10) {
            if (snap.defender.collapseProgress > maxCollapseBeforeYank) maxCollapseBeforeYank = snap.defender.collapseProgress;
          }
          if (snap.actionElapsedMs >= AXE_HERESY_YANK_HIT_MS - 30 && snap.actionElapsedMs <= AXE_HERESY_YANK_HIT_MS - 2) preYankDefX = snap.defender.x;
          if (snap.actionElapsedMs >= AXE_HERESY_YANK_SETTLE_MS + 20 && snap.actionElapsedMs <= AXE_HERESY_YANK_SETTLE_MS + 52) {
            postYankDefX = snap.defender.x;
            clashHeroX = snap.attacker.x;
          }
          const cue = snap.activeDefenderCue;
          if (cue?.active) {
            expect(cue.emitsSilverDome).toBe(false);
            expect(cue.emitsSilverGhosts).toBe(false);
            if (cue.kind === 'panic_backpedal') sawPanic = true;
            if (cue.kind === 'resist_dig_in') sawResist = true;
            if (cue.kind === 'x_guard_clash') {
              if (cue.clashBeat === 'stalemate' && cue.normalizedT >= 0.1 && cue.normalizedT <= 0.4) {
                stalemateFrames += 1;
                expect(cue.tremorPx).toBe(0);
                expect(cue.emitsRawSparks).toBe(false);
                expect(cue.heroSurgeIntensity).toBe(0);
                expect(cue.defenderCrackIntensity).toBe(0);
                const hy = snap.attacker.frame.sockets.hand_main.y;
                if (stalemateHandYRef === null) stalemateHandYRef = hy;
                stalemateDrift = Math.max(stalemateDrift, Math.abs(hy - stalemateHandYRef));
              } else if (cue.clashBeat === 'surge') {
                peakSurge = Math.max(peakSurge, cue.heroSurgeIntensity ?? 0);
                peakCracks = Math.max(peakCracks, cue.defenderCrackIntensity ?? 0);
              } else if (cue.clashBeat === 'break' || cue.guardBroken) {
                sawBreak = true;
              }
            }
          }
        });

        const endSnap = choreo.getSnapshot();
        expect(totalViols, `${lanePreset}/${defenderArchetype} VIOL`).toBe(0);
        expect(endSnap.triggeredGates).toHaveLength(4);
        expect(maxDefX - enemyHomeX, `${lanePreset}/${defenderArchetype} Hit-2 +X blast`).toBeGreaterThan(6);
        if (defenderArchetype === 'Humanoid') {
          const expBlast = lanePreset === 'portrait' ? 16 : 32;
          expect(maxDefX - enemyHomeX).toBeGreaterThanOrEqual(expBlast - 2);
          expect(maxDefX - enemyHomeX).toBeLessThanOrEqual(expBlast + 2);
        }
        expect(maxCollapseBeforeYank, `${lanePreset}/${defenderArchetype} upright after Hit 2`).toBe(0);
        expect(sawPanic, `${lanePreset}/${defenderArchetype} panic_backpedal`).toBe(true);
        expect(sawResist, `${lanePreset}/${defenderArchetype} resist_dig_in`).toBe(true);

        const yankDeltaX = postYankDefX - preYankDefX;
        const expectedPull = -AXE_HERESY_YANK_PULL_PX[defenderArchetype];
        expect(yankDeltaX, `${lanePreset}/${defenderArchetype} yank -X`).toBeCloseTo(expectedPull, 0);
        if (defenderArchetype === 'ColossalPinnacle') {
          expect(clashHeroX - dashX, `${lanePreset} Colossal +10px Hero step-in`).toBeCloseTo(AXE_HERESY_COLOSSAL_STEP_IN_PX, 0);
        }

        expect(stalemateFrames).toBeGreaterThanOrEqual(15);
        expect(stalemateDrift).toBeLessThanOrEqual(defenderArchetype === 'FloatingCaster' ? 0.65 : 0.18);
        expect(peakSurge).toBeGreaterThan(0.75);
        if (defenderArchetype !== 'FloatingCaster') expect(peakCracks).toBeGreaterThan(0.75);
        expect(sawBreak).toBe(true);

        expect(maxAirborneLift, `${lanePreset}/${defenderArchetype} tucked back-hop`).toBeGreaterThan(4);
        expect(endSnap.actionRunning).toBe(false);
        expect(endSnap.attacker.x).toBeCloseTo(heroHomeX, 1);
        expect(endSnap.attacker.facing).toBe(1);
        expect(Math.abs(endSnap.defender.x - enemyHomeX), `${lanePreset}/${defenderArchetype} defender home`).toBeLessThanOrEqual(1.5);
      }
    },
    25_000,
  );
});

describe('Pass 2B-H2 — 4. Undodgeable Parity, Layer 4 Flash, [L] Lethal Collapse & pendingSurrender', () => {
  it('enforces undodgeable Axe Heresy Crit ([D] ON => 0 dodge ghosts/evade + #ffffff flash) while keeping [H] OFF Standard axe_crit dodgeable', () => {
    const hClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hPools = createRenderPools();
    const hChoreo = new BattleChoreographer({ clock: hClock, pools: hPools, attackerWeapon: 'axe' });
    hChoreo.setHeresyTier('arch_heresy');
    const hStep = createStepper(hClock, hChoreo);
    const hScript = hChoreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', forceDodge: true, targetHp: 300, targetMaxHp: 300 });
    expect(hScript.id).toBe('axe_heresy_crit');
    let sawWhiteFlash = false;
    hStep(6200, 16, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
    });
    const hSnap = hChoreo.getSnapshot();
    expect(hSnap.dodgeStepCount).toBe(0);
    expect(hSnap.defender.dodgeGhosts).toHaveLength(0);
    expect(hSnap.triggeredGates).toHaveLength(4);
    expect(hSnap.triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(hSnap.defenderHp).toBeLessThan(300);
    expect(sawWhiteFlash).toBe(true);

    const sClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const sPools = createRenderPools();
    const sChoreo = new BattleChoreographer({ clock: sClock, pools: sPools, attackerWeapon: 'axe' });
    sChoreo.setHeresyTier('none');
    const sStep = createStepper(sClock, sChoreo);
    const sScript = sChoreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', forceDodge: true, targetHp: 300, targetMaxHp: 300 });
    expect(sScript.id).toBe('axe_crit');
    expect(sScript.hits).toHaveLength(3);
    sStep(4200, 16);
    expect(sChoreo.getSnapshot().dodgeStepCount).toBe(3);
    expect(sChoreo.getSnapshot().defenderHp).toBe(300);
  });

  it('routes [L] Lethal Hit-4 crush cleanly into grounded collapse and cancels queued pendingSurrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', forceLethal: true, targetHp: 60, targetMaxHp: 180 });

    step(2000, 16);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);

    step(5200, 16);
    const endSnap = choreo.getSnapshot();
    expect(endSnap.deathBeat).toBe('flat');
    expect(endSnap.defender.isFallen).toBe(true);
    expect(endSnap.pendingSurrender).toBe(false);
    expect(endSnap.surrenderRunning).toBe(false);
    expect(endSnap.surrender.canceledByLethal).toBe(true);
    expect(endSnap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
  });

  it('holds mid-combo pendingSurrender ([S]) through yank, clash, and back-hop home settle before entering Axe Surrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    step(2500, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    expect(choreo.isSurrenderRunning()).toBe(false);

    step(2200, 8);
    expect(choreo.isPendingSurrender()).toBe(true);

    step(1600, 8);
    const snap = choreo.getSnapshot();
    expect(snap.actionRunning).toBe(false);
    expect(snap.surrenderRunning).toBe(true);
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(snap.attacker.facing).toBe(1);
  });

  it('renders live Axe Heresy Crit beats through renderBattleScene with 0 errors', () => {
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    for (const targetMs of [990, 1400, 1800, 2000, AXE_HERESY_CLASH_START_MS + 120, AXE_HERESY_CLASH_START_MS + 520, AXE_HERESY_HIT4_ABS_MS + 16]) {
      const curr = choreo.getSnapshot().actionElapsedMs;
      if (targetMs > curr) step(targetMs - curr + 180, 8);
      comp.clear(biome.palette.skyTop);
      renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
      expect(comp.countLitPixels()).toBeGreaterThan(0);
    }
  });
});

describe('Pass 2B-H2 — 5. Folded Regressions: Sword Heresy 1522-1538ms Offhand & Bow Ruby Stave Infusion', () => {
  it('keeps Sword Heresy Crit hand_off welded smoothly (< 3.5px per 16ms, VIOL 0, zero shoulder singularity) across 1480..1620ms including 1522ms & 1538ms', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 300, floorY: ARENA_FLOOR_Y, facing: 1 });
    let maxDelta16 = 0;
    let minShoulderDist = Number.POSITIVE_INFINITY;
    let prevOffX = Number.NaN;
    let prevOffY = Number.NaN;

    for (let t = 1480; t <= 1620; t += 16) {
      const sample = sampleAnimClip(SWORD_HERESY_CRIT_CLIP, t);
      expect(sample.gripOffDist, `t=${t}ms 2H grip held`).not.toBeNull();
      const viols: AnatomyViolation[] = [];
      applySampledClipToRig(rig, 'sword', sample, 0, 0, 0, 0, 0, viols);
      expect(viols, `t=${t}ms`).toHaveLength(0);
      const frame = rig.getSolvedFrame();
      const ho = frame.sockets.hand_off;
      const ba = frame.backArmLocal;
      const dSh = Math.hypot(ba.handX - ba.shoulderX, ba.handY - ba.shoulderY);
      if (dSh < minShoulderDist) minShoulderDist = dSh;
      if (Number.isFinite(prevOffX)) {
        const d = Math.hypot(ho.x - prevOffX, ho.y - prevOffY);
        if (d > maxDelta16) maxDelta16 = d;
      }
      prevOffX = ho.x;
      prevOffY = ho.y;
    }
    expect(maxDelta16).toBeLessThan(3.5);
    expect(minShoulderDist).toBeGreaterThan(6.5);

    const s1522 = sampleAnimClip(SWORD_HERESY_CRIT_CLIP, 1522);
    const s1538 = sampleAnimClip(SWORD_HERESY_CRIT_CLIP, 1538);
    expect(s1522.gripOffDist).not.toBeNull();
    expect(s1538.gripOffDist).not.toBeNull();
    applySampledClipToRig(rig, 'sword', s1522, 0, 0);
    const p1522 = { ...rig.getSolvedFrame().sockets.hand_off };
    applySampledClipToRig(rig, 'sword', s1538, 0, 0);
    const p1538 = { ...rig.getSolvedFrame().sockets.hand_off };
    expect(Math.hypot(p1538.x - p1522.x, p1538.y - p1522.y)).toBeLessThan(3.5);

    for (let t = 0; t <= SWORD_CRIT_CLIP.durationMs; t += 4) {
      const viols: AnatomyViolation[] = [];
      applySampledClipToRig(rig, 'sword', sampleAnimClip(SWORD_CRIT_CLIP, t), 0, 0, 0, 0, 0, viols);
      expect(viols, `sword_crit t=${t}ms`).toHaveLength(0);
    }
  });

  it('infuses Bow wooden stave into luminous ruby-crimson under HERESY_STEEL_INFUSION while preserving ink, grip, string, and untinted idle/standard/surrender/flourish wood', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 160, floorY: ARENA_FLOOR_Y, facing: 1 });
    const frame = rig.getSolvedFrame();
    const bgHex = '#000000';
    const bgAbgr = hexToAbgr(bgHex);
    const inkAbgr = hexToAbgr(BOW_BASE_PALETTE.inkHex);
    const gripAbgr = hexToAbgr(BOW_BASE_PALETTE.gripHex);
    const stringDimAbgr = hexToAbgr(BOW_BASE_PALETTE.stringShadowHex);
    const voidLum = (OBSIDIAN_CRIMSON_ABGR.voidCore & 255) + ((OBSIDIAN_CRIMSON_ABGR.voidCore >>> 8) & 255) + ((OBSIDIAN_CRIMSON_ABGR.voidCore >>> 16) & 255);

    const compIdle = new DualBufferCompositor({ createCanvas: null });
    const compMid = new DualBufferCompositor({ createCanvas: null });
    const compHot = new DualBufferCompositor({ createCanvas: null });
    compIdle.clear(bgHex); compMid.clear(bgHex); compHot.clear(bgHex);

    const baseOpts = { sockets: frame.sockets, facing: 1 as const, biomeRimHex: '#a3b3cc', slot: 'equipped' as const, angleRad: 0 };
    renderBowWeapon(compIdle, { ...baseOpts, heresySteelAlpha: 0 });
    renderBowWeapon(compMid, { ...baseOpts, heresySteelAlpha: 0.5 });
    renderBowWeapon(compHot, { ...baseOpts, heresySteelAlpha: 1.0 });

    let rubyBodyPx = 0;
    let roseBevelPx = 0;
    let muddyPx = 0;
    let inkIdle = 0; let inkHot = 0;
    let gripIdle = 0; let gripHot = 0;
    let strIdle = 0; let strHot = 0;
    let midSmoothChanged = 0;

    for (let i = 0; i < compIdle.colorPixels.length; i += 1) {
      const c0 = compIdle.colorPixels[i] ?? 0;
      const cm = compMid.colorPixels[i] ?? 0;
      const c1 = compHot.colorPixels[i] ?? 0;
      if (c0 === inkAbgr) inkIdle += 1;
      if (c1 === inkAbgr) inkHot += 1;
      if (c0 === gripAbgr) gripIdle += 1;
      if (c1 === gripAbgr) gripHot += 1;
      if (c0 === stringDimAbgr) strIdle += 1;
      if (c1 === stringDimAbgr) strHot += 1;
      if (cm !== c0 && cm !== c1) midSmoothChanged += 1;
      if (c1 !== bgAbgr && c1 !== c0) {
        const r = c1 & 255; const g = (c1 >>> 8) & 255; const b = (c1 >>> 16) & 255;
        if (r + g + b <= voidLum + 60) muddyPx += 1;
        if (r >= 135 && g <= 65 && r >= g * 2.5) rubyBodyPx += 1;
        else if (r >= 220 && g > 70) roseBevelPx += 1;
      }
    }
    expect(rubyBodyPx).toBeGreaterThan(25);
    expect(roseBevelPx).toBeGreaterThan(3);
    expect(rubyBodyPx).toBeGreaterThan(roseBevelPx);
    expect(muddyPx).toBe(0);
    expect(midSmoothChanged).toBeGreaterThan(20);
    expect(inkHot).toBe(inkIdle);
    expect(gripHot).toBe(gripIdle);
    expect(strHot).toBe(strIdle);
    expect(compIdle.countLitPixels()).toBe(0);
    expect(compHot.countLitPixels()).toBeGreaterThan(10);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow' });
    choreo.setHeresyTier('heresy');
    expect(choreo.getSnapshot().attacker.heresySteelAlpha).toBe(0);
    choreo.playVictoryFlourish();
    const step = createStepper(clock, choreo);
    step(200, 16);
    expect(choreo.getSnapshot().attacker.heresySteelAlpha).toBe(0);
    choreo.requestSurrender();
    step(200, 16);
    expect(choreo.getSnapshot().attacker.heresySteelAlpha).toBe(0);

    choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Normal', targetHp: 300, targetMaxHp: 300 });
    step(240, 16);
    expect(choreo.getSnapshot().attacker.heresySteelAlpha ?? 0).toBeGreaterThan(0.8);
  });
});
