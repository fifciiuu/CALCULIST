import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { WAND_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  WAND_HERESY_HERO_RECOIL_DESKTOP_PX,
  WAND_HERESY_HERO_RECOIL_PORTRAIT_PX,
  WAND_HERESY_SKID_TARGET_DESKTOP_PX,
  WAND_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeWandHeresyDefenderSkidPlan,
  computeWandHeresyHeroSkidPlan,
  resolveActionScriptAndClip,
  sampleWandHeresySkipSkid,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import { resolveLiveRangedMuzzle } from '../src/presentation/battle/ranged_runner.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { WAND_CRIT_CLIP } from '../src/presentation/render/clips/wand_clips.ts';
import {
  WAND_HERESY_CRIT_CLIP,
  WAND_HERESY_DART1_LAUNCH_MS,
  WAND_HERESY_DART2_LAUNCH_MS,
  WAND_HERESY_DART3_LAUNCH_MS,
  WAND_HERESY_DURATION_MS,
  WAND_HERESY_GLINT_END_MS,
  WAND_HERESY_GLINT_START_MS,
  WAND_HERESY_GUARD_DURATION_MS,
  WAND_HERESY_GUARD_START_MS,
  WAND_HERESY_HERO_SKID_END_MS,
  WAND_HERESY_HIT1_ABS_MS,
  WAND_HERESY_HIT2_ABS_MS,
  WAND_HERESY_HIT3_ABS_MS,
  WAND_HERESY_HIT4_ABS_MS,
  WAND_HERESY_HOP_COMPRESS_END_MS,
  WAND_HERESY_HOP_LAND_MS,
  WAND_HERESY_HOP_LAUNCH_MS,
  WAND_HERESY_HOP_START_MS,
  WAND_HERESY_PREFIX_END_MS,
  WAND_HERESY_RAIL_END_MS,
  WAND_HERESY_VORTEX_START_MS,
} from '../src/presentation/render/clips/wand_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX } from '../src/presentation/render/wand_fx.ts';
import {
  WAND_HERESY_RAIL_PEAK_OUTER_HALF_LOGICAL_PX,
  renderWandHeresyFx,
  sampleWandHeresyRailGeometry,
} from '../src/presentation/render/wand_heresy_fx.ts';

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

describe('Pass 2B-H6 — 1. Registration, Universal Prefix Law & Ranged 2B-H7..H10 Fallback', () => {
  it('registers wand_heresy_crit (4 hits 0.10/0.10/0.15/0.65, ~6.0-6.4s real) matching wand_crit Hits 1-2 verbatim and keeps 2B-H7..H10 in fallback', () => {
    expect(WEAPON_ACTION_REGISTRY.get('wand_heresy_crit')).toBe(WAND_HERESY_CRIT);
    expect(getWeaponById('wand').heresyCritScript).toBe(WAND_HERESY_CRIT);
    expect(validateActionScript(WAND_HERESY_CRIT).valid).toBe(true);
    expect(WAND_HERESY_CRIT.isContinuousRanged).toBe(true);

    const std = getWeaponById('wand').critScript;
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.15, 0.15, 0.7]);
    expect(WAND_HERESY_CRIT.windupMs).toBe(std.windupMs);
    expect(WAND_HERESY_CRIT.dashMs).toBe(0);
    expect(WAND_HERESY_CRIT.hits).toHaveLength(4);
    expect(WAND_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.1, 0.1, 0.15, 0.65]);
    expect(Math.abs(WAND_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 2; i += 1) {
      expect(WAND_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} rel t`).toBe(std.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(WAND_HERESY_CRIT, i), `Hit ${i + 1} abs t`).toBe(getHitAbsoluteTimeMs(std, i));
    }
    expect(getHitAbsoluteTimeMs(WAND_HERESY_CRIT, 0)).toBe(WAND_HERESY_HIT1_ABS_MS);
    expect(getHitAbsoluteTimeMs(WAND_HERESY_CRIT, 1)).toBe(WAND_HERESY_HIT2_ABS_MS);
    expect(getHitAbsoluteTimeMs(WAND_HERESY_CRIT, 2)).toBe(WAND_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(WAND_HERESY_CRIT, 3)).toBe(WAND_HERESY_HIT4_ABS_MS);
    expect(WAND_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);
    expect(WAND_HERESY_HIT4_ABS_MS - WAND_HERESY_VORTEX_START_MS).toBeGreaterThanOrEqual(980);
    expect(WAND_HERESY_HIT4_ABS_MS - WAND_HERESY_VORTEX_START_MS).toBeLessThanOrEqual(1060);
    expect(WAND_HERESY_GLINT_END_MS - WAND_HERESY_GLINT_START_MS).toBe(340);
    expect(WAND_HERESY_GUARD_DURATION_MS).toBe(360);
    expect(WAND_HERESY_GUARD_START_MS + WAND_HERESY_GUARD_DURATION_MS).toBe(WAND_HERESY_HIT4_ABS_MS);
    expect(WAND_HERESY_RAIL_PEAK_OUTER_HALF_LOGICAL_PX / WAND_BEAM_PEAK_OUTER_HALF_LOGICAL_PX).toBeGreaterThanOrEqual(1.55);

    const simMs = getActionTotalDurationMs(WAND_HERESY_CRIT);
    const freezeMs = WAND_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(WAND_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(5800);
    expect(realMs).toBeLessThanOrEqual(6600);

    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('wand', 'heresy_crit')).toBe(WAND_HERESY_CRIT_CLIP);
    expect(WAND_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(WAND_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= WAND_HERESY_PREFIX_END_MS)).toEqual(
      WAND_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= WAND_HERESY_PREFIX_END_MS),
    );

    const bespokeIds = new Set<WeaponId>(['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'wand']);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = bespokeIds.has(weaponId);
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
      expect(res.script.id, weaponId).toBe(isBespoke ? `${weaponId}_heresy_crit` : getWeaponById(weaponId).critScript.id);
    }
  });
});

describe('Pass 2B-H6 — 2. Full 4ms VIOL 0 Sweep, Upward Aim Back-Arm Reach, 0 Sub-Floor Pixels & Unwashed Rail Void Core', () => {
  it('enforces VIOL 0 (<= 0.65 rad wrist cap, backArm minReach >= 6.0 even on max upward ColossalPinnacle aim) across full 4ms sweep', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const aimRad of [0, -0.46]) {
      for (let t = 0; t <= WAND_HERESY_DURATION_MS; t += 4) {
        const viols: AnatomyViolation[] = [];
        const res = applyWeaponActionClipPlayback(
          rig, 'wand', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
        );
        expect(viols, `aim=${aimRad} t=${t}ms viols: ${JSON.stringify(viols)}`).toHaveLength(0);
        expect(res.violations ?? [], `aim=${aimRad} t=${t}ms`).toHaveLength(0);
        const frame = rig.getSolvedFrame();
        const hm = frame.sockets.hand_main;
        const ho = frame.sockets.hand_off;
        expect(Number.isFinite(hm.x) && Number.isFinite(hm.y)).toBe(true);
        expect(Number.isFinite(ho.x) && Number.isFinite(ho.y)).toBe(true);
        expect(hm.y, `aim=${aimRad} t=${t}ms hand_main floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
        expect(ho.y, `aim=${aimRad} t=${t}ms hand_off floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
        const backShX = frame.rootX + frame.backArmLocal.shoulderX * frame.facing;
        const backShY = frame.floorY + frame.backArmLocal.shoulderY;
        const offReach = Math.hypot(ho.x - backShX, ho.y - backShY);
        expect(offReach, `aim=${aimRad} t=${t}ms backArm reach >= 6.0`).toBeGreaterThanOrEqual(5.95);
      }
    }
  });

  it('enforces multi-angle boss aim VIOL 0, 0 sub-floor pixels, symmetrical 1px rail collapse, and unwashed void core on Desktop & Portrait', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const aimRad of [-0.18, -0.34, 0.12]) {
      for (let t = 0; t <= WAND_HERESY_DURATION_MS; t += 16) {
        const viols: AnatomyViolation[] = [];
        applyWeaponActionClipPlayback(rig, 'wand', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols);
        expect(viols, `aim=${aimRad} t=${t}ms`).toHaveLength(0);
      }
    }

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const startX = preset === 'portrait' ? PORTRAIT_HERO_X + 20 : DESKTOP_HERO_X + 20;
      const targetX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      comp.clear(bgHex);
      renderWandHeresyFx(comp, {
        active: true, darts: [], rings: [],
        vortexActive: false, vortexX: startX, vortexY: 192, vortexProgress: 0, glintActive: false, glintProgress: 0,
        railActive: true, railStartX: startX, railStartY: 192, railTargetX: targetX, railTargetY: 194,
        railExitX: 600, railExitY: 196, railProgress: 0.14,
        smokeActive: false, smokeX: startX, smokeY: 192, smokeProgress: 0,
        tier: 'arch_heresy', simTimeMs: WAND_HERESY_HIT4_ABS_MS + 120, seed: 0x6a93,
      });
      expect(countSubFloorPixels(comp, bgAbgr), `${preset} rail sub-floor`).toEqual({ color: 0, light: 0 });
      expect(comp.countLitPixels(), `${preset} outer crimson rim bloom`).toBeGreaterThan(80);
      const midLx = toPx((startX + targetX) * 0.5) - comp.bufferOriginX;
      const midLy = toPx(193) - comp.bufferOriginY;
      expect(comp.lightPixels[midLy * comp.width + midLx], `${preset} 0 void-core light washout`).toBe(0);
    }

    const peakGeom = sampleWandHeresyRailGeometry(0.15);
    const seamGeom = sampleWandHeresyRailGeometry(0.92);
    const endGeom = sampleWandHeresyRailGeometry(1);
    expect(peakGeom.visible && peakGeom.outerHalfPx >= 10 && peakGeom.voidHalfPx >= 5).toBe(true);
    expect(seamGeom.visible && seamGeom.outerHalfPx === 0).toBe(true);
    expect(endGeom.visible).toBe(false);
  });
});

describe('Pass 2B-H6 — 3. Overcharge Recoil Rail Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes 3 darts, 2H eclipse vortex, 0.00px muzzle-welded rail, -12/-8px Hero skid, +62..+8px blast & Leg-IK forward hop-step on ${preset}`, () => {
      const homeHeroX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const homeEnemyX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const expectedHeroRecoil = preset === 'portrait' ? WAND_HERESY_HERO_RECOIL_PORTRAIT_PX : WAND_HERESY_HERO_RECOIL_DESKTOP_PX;
      const expectedDefTargets = preset === 'portrait' ? WAND_HERESY_SKID_TARGET_PORTRAIT_PX : WAND_HERESY_SKID_TARGET_DESKTOP_PX;

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const heroPlan = computeWandHeresyHeroSkidPlan({ attackerArchetype: 'Humanoid', attackerHomeX: homeHeroX, lanePreset: preset });
        expect(heroPlan.recoilDistancePx).toBe(expectedHeroRecoil);

        const defPlan = computeWandHeresyDefenderSkidPlan({ archetype: arch, lanePreset: preset, startX: homeEnemyX, defenderWeapon: null });
        expect(defPlan.totalDistancePx).toBe(expectedDefTargets[arch]);
        const skipScratch = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' as const };
        let prevOffsetX = -1;
        for (let ms = 0; ms <= defPlan.durationMs; ms += 16) {
          const s = sampleWandHeresySkipSkid(defPlan, ms, skipScratch);
          expect(s.offsetX, `${preset}/${arch} monotonic skid`).toBeGreaterThanOrEqual(prevOffsetX - 1e-6);
          expect(s.offsetX, `${preset}/${arch} runway clamped`).toBeLessThanOrEqual(defPlan.availableRunwayPx + 1e-4);
          prevOffsetX = s.offsetX;
        }

        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'wand', defenderArchetype: arch, lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 700, targetMaxHp: 700 });

        const seenDartTiers = new Set<number>();
        let maxActiveRings = 0;
        let sawVortex = false;
        let sawGlint = false;
        let maxVortexMuzzleErr = 0;
        let maxRailMuzzleErr = 0;
        let sawGuardBreak = false;
        let sawBadGuardSignals = false;
        let sawRailDuringHitstop = false;
        let minHeroX = homeHeroX;
        let maxDefX = homeEnemyX;
        let maxDefAirLift = 0;
        let sawHopForwardLift = false;
        let sawHeroJumpBeforeHop = false;
        let sawBackwardFlip = false;
        let sawMuzzleSmoke = false;

        step(7600, 8, (snap, hitstop) => {
          if (!snap.actionRunning) return;
          const t = snap.actionElapsedMs;
          const fx = snap.wandHeresy;
          if (snap.attacker.facing !== 1) sawBackwardFlip = true;
          if (t < WAND_HERESY_HOP_LAUNCH_MS && snap.attacker.airborneLiftPx > 0.2) sawHeroJumpBeforeHop = true;
          if (snap.attacker.x < minHeroX) minHeroX = snap.attacker.x;
          if (snap.defender.x > maxDefX) maxDefX = snap.defender.x;
          if (t >= WAND_HERESY_HIT4_ABS_MS && snap.defender.airborneLiftPx > maxDefAirLift) maxDefAirLift = snap.defender.airborneLiftPx;
          if (t >= WAND_HERESY_HOP_LAUNCH_MS + 40 && t <= WAND_HERESY_HOP_LAND_MS - 40 && snap.attacker.airborneLiftPx > 2.5) {
            sawHopForwardLift = true;
          }

          const liveMuzzle = resolveLiveRangedMuzzle(choreo.getAttackerRig(), 'wand', snap.attacker.swingAngleOffsetRad);
          if (fx?.active) {
            for (const d of fx.darts) seenDartTiers.add(d.tierIndex);
            if (fx.rings.length > maxActiveRings) maxActiveRings = fx.rings.length;
            if (fx.vortexActive) {
              sawVortex = true;
              const err = Math.hypot(fx.vortexX - liveMuzzle.x, fx.vortexY - liveMuzzle.y);
              if (err > maxVortexMuzzleErr) maxVortexMuzzleErr = err;
            }
            if (fx.glintActive) sawGlint = true;
            if (fx.railActive) {
              if (hitstop && snap.triggeredGates.length === 4) sawRailDuringHitstop = true;
              const err = Math.hypot(fx.railStartX - liveMuzzle.x, fx.railStartY - liveMuzzle.y);
              if (err > maxRailMuzzleErr) maxRailMuzzleErr = err;
            }
            if (fx.smokeActive) sawMuzzleSmoke = true;
          }
          if (t >= WAND_HERESY_GUARD_START_MS + 24 && t < WAND_HERESY_HIT4_ABS_MS - 16) {
            const cue = snap.activeDefenderCue;
            if (cue?.active && cue.kind === 'desperate_guard_break') {
              sawGuardBreak = true;
              if (cue.emitsRawSparks || cue.emitsSilverDome || cue.emitsSilverGhosts) sawBadGuardSignals = true;
            }
          }
        });

        const endSnap = choreo.getSnapshot();
        expect([...seenDartTiers].sort(), `${preset}/${arch} 3 priming darts`).toEqual([0, 1, 2]);
        expect(maxActiveRings, `${preset}/${arch} all 3 priming rings pulsing`).toBe(3);
        expect(sawVortex, `${preset}/${arch} eclipse vortex`).toBe(true);
        expect(sawGlint, `${preset}/${arch} 4-point plateau glint`).toBe(true);
        expect(maxVortexMuzzleErr, `${preset}/${arch} vortex welded <= 0.5px`).toBeLessThanOrEqual(0.5);
        expect(maxRailMuzzleErr, `${preset}/${arch} rail welded <= 0.5px during Hero skid`).toBeLessThanOrEqual(0.5);
        expect(sawGuardBreak, `${preset}/${arch} desperate_guard_break`).toBe(true);
        expect(sawBadGuardSignals, `${preset}/${arch} 0 sparks / 0 dome / 0 ghosts`).toBe(false);
        expect(sawRailDuringHitstop, `${preset}/${arch} rail visible across 260ms Hit-4 hitstop`).toBe(true);
        expect(sawMuzzleSmoke, `${preset}/${arch} lingering muzzle smoke`).toBe(true);
        expect(homeHeroX - minHeroX, `${preset}/${arch} Hero recoil skid`).toBeCloseTo(expectedHeroRecoil, 0.5);
        expect(maxDefX - homeEnemyX, `${preset}/${arch} Defender blast distance`).toBeCloseTo(expectedDefTargets[arch], 0.8);
        if (arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster') {
          expect(maxDefAirLift, `${preset}/${arch} skip-bounce airborne lift`).toBeGreaterThanOrEqual(preset === 'portrait' ? 5.5 : 8);
        } else {
          expect(maxDefAirLift, `${preset}/${arch} grounded heavy skid`).toBe(0);
        }
        expect(sawHopForwardLift, `${preset}/${arch} Hero Leg-IK forward hop-step`).toBe(true);
        expect(sawHeroJumpBeforeHop, `${preset}/${arch} grounded casting (0 boss jump)`).toBe(false);
        expect(sawBackwardFlip, `${preset}/${arch} 0 sprite flip`).toBe(false);
        expect(endSnap.attacker.x, `${preset}/${arch} Hero returned home`).toBeCloseTo(homeHeroX, 1);
        expect(endSnap.attacker.facing, `${preset}/${arch} Hero facing +1`).toBe(1);
        expect(endSnap.defender.x, `${preset}/${arch} Defender walked home`).toBeCloseTo(homeEnemyX, 1);
        expect(endSnap.triggeredGates).toHaveLength(4);
        expect(endSnap.triggeredGates[0]!.firedAtActionMs).toBeGreaterThanOrEqual(WAND_HERESY_HIT1_ABS_MS);
        expect(endSnap.triggeredGates[1]!.firedAtActionMs).toBeGreaterThanOrEqual(WAND_HERESY_HIT2_ABS_MS);
        expect(endSnap.triggeredGates[2]!.firedAtActionMs).toBeGreaterThanOrEqual(WAND_HERESY_HIT3_ABS_MS);
        expect(endSnap.triggeredGates[3]!.firedAtActionMs).toBeGreaterThanOrEqual(WAND_HERESY_HIT4_ABS_MS);
      }
    });
  }
});

describe('Pass 2B-H6 — 4. Undodgeable Parity, Layer 4 MAGIC Cyan Flash, [L] Lethal Skid Collapse & [S] Surrender', () => {
  it('enforces undodgeable Wand Heresy vs dodgeable Standard wand_crit, Layer 4 #3fd2e8 MAGIC flash, [L] lethal stop collapse & [S] pendingSurrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });

    let sawCyanFlash = false;
    let maxDodgeGhosts = 0;
    step(7200, 8, (snap) => {
      if (snap.defender.hitFlashHex === '#3fd2e8') sawCyanFlash = true;
      if (snap.defender.dodgeGhosts.length > maxDodgeGhosts) maxDodgeGhosts = snap.defender.dodgeGhosts.length;
    });
    expect(maxDodgeGhosts).toBe(0);
    expect(choreo.getSnapshot().dodgeStepCount).toBe(0);
    expect(choreo.getSnapshot().triggeredGates).toHaveLength(4);
    expect(choreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(sawCyanFlash).toBe(true);

    // [H] OFF Standard wand_crit stays untouched & dodgeable across all 3 hits
    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });
    step(5200, 8);
    expect(choreo.getSnapshot().dodgeStepCount).toBeGreaterThanOrEqual(3);
    expect(choreo.getSnapshot().triggeredGates).toHaveLength(3);
    expect(choreo.getSnapshot().triggeredGates.every((g) => g.dodged)).toBe(true);

    // [L] Lethal: blasts defender +62px and collapses dead-flat right at skidded stop (0 jog back)
    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', forceLethal: true, targetHp: 140, targetMaxHp: 180 });
    step(7600, 8);
    const deadSnap = choreo.getSnapshot();
    expect(deadSnap.defenderHp).toBe(0);
    expect(deadSnap.deathBeat).toBe('flat');
    expect(deadSnap.defender.collapseProgress).toBe(1);
    expect(deadSnap.defender.x - DESKTOP_ENEMY_X).toBeCloseTo(WAND_HERESY_SKID_TARGET_DESKTOP_PX.Humanoid, 1);

    // [S] pendingSurrender waits cleanly for Hero's forward hop-step home settle
    choreo.setHeresyTier('arch_heresy');
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 700, targetMaxHp: 700 });
    step(3100, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    step(5000, 8);
    const surrSnap = choreo.getSnapshot();
    expect(surrSnap.actionRunning).toBe(false);
    expect(surrSnap.surrenderRunning).toBe(true);
    expect(surrSnap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);

    // Full compositor render check across vortex & rail peak frames
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    choreo.setHeresyTier('arch_heresy');
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 700, targetMaxHp: 700 });
    for (const targetMs of [
      WAND_HERESY_DART1_LAUNCH_MS + 100,
      WAND_HERESY_DART2_LAUNCH_MS + 100,
      WAND_HERESY_DART3_LAUNCH_MS + 100,
      WAND_HERESY_GLINT_START_MS + 120,
      WAND_HERESY_HIT4_ABS_MS + 40,
      WAND_HERESY_HERO_SKID_END_MS - 120,
      WAND_HERESY_RAIL_END_MS - 60,
      WAND_HERESY_HOP_START_MS + 240,
      WAND_HERESY_HOP_COMPRESS_END_MS - 40,
    ]) {
      const cur = choreo.getSnapshot().actionElapsedMs;
      if (targetMs > cur) step(targetMs - cur + 320, 8);
      comp.clear(biome.palette.skyTop);
      renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
      expect(comp.countLitPixels()).toBeGreaterThan(0);
    }
  });
});
