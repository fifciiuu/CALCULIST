import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { TOME_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  TOME_HERESY_CATCH_FOOTING_MS,
  TOME_HERESY_CRUSH_HOLD_MS,
  TOME_HERESY_HOIST_DESKTOP_PX,
  TOME_HERESY_HOIST_PORTRAIT_PX,
  TOME_HERESY_SKID_TARGET_DESKTOP_PX,
  TOME_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeTomeHeresyDefenderSkidPlan,
  computeTomeHeresyTriangleCage,
  resolveActionScriptAndClip,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { TOME_CRIT_CLIP } from '../src/presentation/render/clips/tome_clips.ts';
import {
  TOME_HERESY_CRIT_CLIP,
  TOME_HERESY_DURATION_MS,
  TOME_HERESY_GLINT_END_MS,
  TOME_HERESY_GLINT_START_MS,
  TOME_HERESY_HIT1_ABS_MS,
  TOME_HERESY_HIT2_ABS_MS,
  TOME_HERESY_HIT3_ABS_MS,
  TOME_HERESY_HIT4_ABS_MS,
  TOME_HERESY_HOIST_START_MS,
  TOME_HERESY_IMPLOSION_DURATION_MS,
  TOME_HERESY_PREFIX_END_MS,
  TOME_HERESY_REOPEN_END_MS,
  TOME_HERESY_RESIST_DURATION_MS,
  TOME_HERESY_RESIST_START_MS,
} from '../src/presentation/render/clips/tome_heresy_clip.ts';
import { WAND_CRIT_CLIP } from '../src/presentation/render/clips/wand_clips.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import {
  TOME_HERESY_SHARD_COUNT,
  TOME_HERESY_SPIKE_COUNT,
  renderTomeHeresyFx,
  sampleTomeHeresyImplosionGeometry,
} from '../src/presentation/render/tome_heresy_fx.ts';
import { sampleTrackedBeamImpactStar } from '../src/presentation/render/wand_heresy_fx.ts';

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

describe('Pass 2B-H7 — 1. Registration, Universal Prefix Law & Ranged 2B-H8..H10 Fallback', () => {
  it('registers tome_heresy_crit (4 hits 0.12/0.12/0.16/0.60, ~6.4-7.3s real, verbatim prefix) and preserves 2B-H8..H10 fallback', () => {
    expect(WEAPON_ACTION_REGISTRY.get('tome_heresy_crit')).toBe(TOME_HERESY_CRIT);
    expect(getWeaponById('tome').heresyCritScript).toBe(TOME_HERESY_CRIT);
    expect(validateActionScript(TOME_HERESY_CRIT).valid).toBe(true);
    expect(TOME_HERESY_CRIT.isContinuousRanged).toBe(true);
    expect(TOME_HERESY_CRIT.dashMs).toBe(0);
    expect(TOME_HERESY_CRIT.hits).toHaveLength(4);
    expect(TOME_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.12, 0.12, 0.16, 0.6]);
    expect(Math.abs(TOME_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    const std = getWeaponById('tome').critScript;
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);
    expect(TOME_HERESY_CRIT.windupMs).toBe(std.windupMs);
    expect(TOME_HERESY_CRIT.hits[0]!.t).toBe(std.hits[0]!.t);
    expect(TOME_HERESY_CRIT.hits[1]!.t).toBe(std.hits[1]!.t);
    expect(TOME_HERESY_CRIT.hits[2]!.t).toBe(1300);
    expect(getHitAbsoluteTimeMs(TOME_HERESY_CRIT, 0)).toBe(TOME_HERESY_HIT1_ABS_MS);
    expect(getHitAbsoluteTimeMs(TOME_HERESY_CRIT, 1)).toBe(TOME_HERESY_HIT2_ABS_MS);
    expect(getHitAbsoluteTimeMs(TOME_HERESY_CRIT, 2)).toBe(TOME_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(TOME_HERESY_CRIT, 3)).toBe(TOME_HERESY_HIT4_ABS_MS);
    expect(TOME_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);

    const suspMs = TOME_HERESY_HIT4_ABS_MS - TOME_HERESY_HIT3_ABS_MS;
    expect(suspMs).toBeGreaterThanOrEqual(820);
    expect(suspMs).toBeLessThanOrEqual(920);
    expect(TOME_HERESY_RESIST_DURATION_MS).toBeGreaterThanOrEqual(180);
    expect(TOME_HERESY_RESIST_DURATION_MS).toBeLessThanOrEqual(220);

    const simMs = getActionTotalDurationMs(TOME_HERESY_CRIT);
    const freezeMs = TOME_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(TOME_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(6400);
    expect(realMs).toBeLessThanOrEqual(7300);

    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('tome', 'heresy_crit')).toBe(TOME_HERESY_CRIT_CLIP);
    expect(TOME_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(TOME_HERESY_CRIT_CLIP.keyframes.filter((k) => k.tMs <= TOME_HERESY_PREFIX_END_MS)).toEqual(
      TOME_CRIT_CLIP.keyframes.filter((k) => k.tMs <= TOME_HERESY_PREFIX_END_MS),
    );

    const bespokeIds = new Set<WeaponId>(['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'wand', 'tome', 'bow', 'throwing_daggers', 'astral_orb']);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = bespokeIds.has(weaponId);
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
      expect(res.script.id, weaponId).toBe(isBespoke ? `${weaponId}_heresy_crit` : getWeaponById(weaponId).critScript.id);
    }
  });
});

describe('Pass 2B-H7 — 2. 4ms VIOL 0 Sweep, Safe Ceiling, Unwashed Void Implosion & 0 Sub-Floor Pixels', () => {
  it('enforces VIOL 0 (<= 0.55 rad Tome wrist cap) across all 5 skeletons & upward ColossalPinnacle aim at 4ms, 0 NaN', () => {
    expect(WEAPON_PHYSICS_PROFILES.tome.wristLockCapRad).toBe(0.55);
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      for (const aimRad of arch === 'Humanoid' ? [0, -0.2, -0.36, -0.46, 0.1] : [0, -0.46]) {
        for (let t = 0; t <= TOME_HERESY_DURATION_MS; t += 4) {
          const viols: AnatomyViolation[] = [];
          const res = applyWeaponActionClipPlayback(
            rig, 'tome', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
          );
          expect(viols, `${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
          expect(res.violations ?? [], `${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
          const f = rig.getSolvedFrame();
          expect(Number.isFinite(f.sockets.hand_main.x) && Number.isFinite(f.sockets.hand_main.y)).toBe(true);
          expect(Number.isFinite(f.sockets.hand_off.x) && Number.isFinite(f.sockets.hand_off.y)).toBe(true);
          expect(f.sockets.hand_main.y, `${arch}@${t}ms hand_main floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
          expect(f.sockets.hand_off.y, `${arch}@${t}ms hand_off floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
        }
      }
    }
  }, 15_000);

  it('keeps 3-seal Triangle Cage below getSafeCeilingY on Desktop & Portrait (all 5 skeletons) and renders unwashed #08070d implosion with 0 sub-floor pixels', () => {
    for (const preset of ['desktop', 'portrait'] as const) {
      const safeCeil = getSafeCeilingY(preset);
      const enemyX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const rig = new SkeletonRig({ archetypeId: arch, rootX: enemyX, floorY: ARENA_FLOOR_Y, facing: -1 });
        const s = rig.getSockets();
        const cage = computeTomeHeresyTriangleCage({
          archetype: arch, lanePreset: preset, centerX: enemyX,
          hurtboxTopY: s.hurtbox.y, hurtboxCenterY: s.hurtbox.centerY, headY: s.head.y,
          liftPx: preset === 'portrait' ? TOME_HERESY_HOIST_PORTRAIT_PX[arch] : TOME_HERESY_HOIST_DESKTOP_PX[arch],
        });
        expect(cage.seal2Y - cage.apexDiameterPx * 0.5, `${preset}/${arch} apex ceiling`).toBeGreaterThanOrEqual(safeCeil);
        expect(cage.seal0Y + cage.flankDiameterPx * 0.5, `${preset}/${arch} flank floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y);
        expect(cage.seal1Y + cage.flankDiameterPx * 0.5, `${preset}/${arch} flank floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y);
        expect(cage.seal2Y, `${preset}/${arch} triangle apex above flanks`).toBeLessThan(cage.seal0Y - 14);
        if (arch === 'ColossalPinnacle') expect(cage.targetHoistPx).toBe(0);
      }
    }

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(bgHex);
    renderTomeHeresyFx(comp, {
      active: true, seals: [], tethersActive: false, tetherIntensity: 0,
      cageCenterX: DESKTOP_ENEMY_X, cageCenterY: 184, bookX: 132, bookY: 180,
      glintActive: false, glintProgress: 0,
      snapBurstActive: true, snapBurstX: 132, snapBurstY: 180, snapBurstProgress: 0.25,
      implosionActive: true, implosionX: DESKTOP_ENEMY_X, implosionY: 194, implosionProgress: 0.36, implosionRadiusScale: 1.15,
      tier: 'heresy', simTimeMs: 2800, seed: 0x7c07,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    const cx = toPx(DESKTOP_ENEMY_X) - comp.bufferOriginX;
    const cy = toPx(194) - comp.bufferOriginY;
    expect(comp.colorPixels[cy * comp.width + cx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[cy * comp.width + cx]).toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(80);

    const geomMid = sampleTomeHeresyImplosionGeometry(0.45, 1.0);
    const geomEnd = sampleTomeHeresyImplosionGeometry(0.996, 1.0);
    expect(geomMid.visible && geomMid.voidRadiusPx >= 12).toBe(true);
    expect(geomEnd.visible).toBe(false);
    expect(TOME_HERESY_SHARD_COUNT).toBeGreaterThanOrEqual(6);
  });
});

describe('Pass 2B-H7 — 3. Verdict Clamp Live Choreography Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes 3-seal triangle cage, resist_dig_in -> hoist, 2H Book-Snap implosion, anchored camera & +52/+30/+14px skid on ${preset}`, () => {
      const heroHomeX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyHomeX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const biome = BIOMES[0]!;
      const comp = new DualBufferCompositor({ preset, createCanvas: null });

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'tome', defenderArchetype: arch, lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        const script = choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
        expect(script.id).toBe('tome_heresy_crit');

        let sawThreeSeals = false;
        let sawTethers = false;
        let sawResistDigIn = false;
        let firstResistMs = Infinity;
        let firstHoistMs = Infinity;
        let maxHoistPx = 0;
        let sawAirFlailCue = false;
        let sawGlint = false;
        let sawBookSnapClosedAtHit4 = false;
        let sawHit4ImplosionInFreeze = false;
        let sawSnapBurst = false;
        let maxDefX = enemyHomeX;
        let maxCamAbs = 0;
        let sawReopenedRecovery = false;
        let renderedPeak = false;

        const plan = computeTomeHeresyDefenderSkidPlan({
          archetype: arch, lanePreset: preset, startX: enemyHomeX,
          defenderWeapon: arch === 'Humanoid' ? 'sword' : arch === 'HeavyBrute' ? 'axe' : null,
        });
        const expectedSkid = Math.min(
          plan.availableRunwayPx,
          preset === 'portrait' ? TOME_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : TOME_HERESY_SKID_TARGET_DESKTOP_PX[arch],
        );

        step(7600, 12, (s, hitstop) => {
          maxCamAbs = Math.max(maxCamAbs, Math.abs(s.camera.x));
          const t = s.actionElapsedMs;
          const th = s.tomeHeresy;
          if (th) {
            if (th.seals.length === 3) sawThreeSeals = true;
            if (th.tethersActive) sawTethers = true;
            if (th.glintActive && t >= TOME_HERESY_GLINT_START_MS && t <= TOME_HERESY_GLINT_END_MS + 16) sawGlint = true;
            if (th.snapBurstActive) sawSnapBurst = true;
            if (hitstop && t >= TOME_HERESY_HIT4_ABS_MS - 12 && t <= TOME_HERESY_HIT4_ABS_MS + 24 && th.implosionActive) {
              sawHit4ImplosionInFreeze = true;
            }
          }
          if (s.activeDefenderCue?.active) {
            expect(s.activeDefenderCue.emitsSilverDome).toBe(false);
            expect(s.activeDefenderCue.emitsSilverGhosts).toBe(false);
            if (s.activeDefenderCue.kind === 'resist_dig_in' && t >= TOME_HERESY_RESIST_START_MS && t < TOME_HERESY_HOIST_START_MS + 20) {
              sawResistDigIn = true;
              firstResistMs = Math.min(firstResistMs, t);
            }
            if (s.activeDefenderCue.kind === 'air_flail_catch') sawAirFlailCue = true;
          }
          if (t >= TOME_HERESY_HOIST_START_MS && t < TOME_HERESY_HIT4_ABS_MS) {
            if (s.defender.airborneLiftPx > 0.5) firstHoistMs = Math.min(firstHoistMs, t);
            maxHoistPx = Math.max(maxHoistPx, s.defender.airborneLiftPx);
          }
          if (t >= TOME_HERESY_HIT4_ABS_MS && t <= TOME_HERESY_HIT4_ABS_MS + 40) {
            const g = s.ranged?.tome?.grimoire;
            if (g && (g.closeT ?? 0) >= 0.95 && g.state === 'closed') sawBookSnapClosedAtHit4 = true;
          }
          if (t >= TOME_HERESY_REOPEN_END_MS + 20) {
            const g = s.ranged?.tome?.grimoire;
            if (g && g.state === 'open' && (g.closeT ?? 0) <= 0.05) sawReopenedRecovery = true;
          }
          if (s.defender.x > maxDefX) maxDefX = s.defender.x;
          if (!renderedPeak && t >= TOME_HERESY_HIT4_ABS_MS + 40 && th?.implosionActive) {
            renderedPeak = true;
            renderBattleScene(comp, s, { biome, pools });
          }
        });

        expect(maxCamAbs, `${preset}/${arch} anchored camera`).toBeLessThanOrEqual(0.01);
        expect(sawThreeSeals, `${preset}/${arch} 3 seals`).toBe(true);
        expect(sawTethers, `${preset}/${arch} crimson lightning tethers`).toBe(true);
        expect(sawResistDigIn, `${preset}/${arch} resist_dig_in`).toBe(true);
        expect(sawGlint, `${preset}/${arch} Tome plateau glint`).toBe(true);
        expect(sawBookSnapClosedAtHit4, `${preset}/${arch} 2H Book-Snap closeT >= 0.95`).toBe(true);
        expect(sawHit4ImplosionInFreeze, `${preset}/${arch} implosion visible during Hit-4 hitstop`).toBe(true);
        expect(sawSnapBurst, `${preset}/${arch} Book-Snap ash/ember burst`).toBe(true);
        expect(sawReopenedRecovery, `${preset}/${arch} calm scholar reopen`).toBe(true);

        if (arch === 'ColossalPinnacle') {
          expect(maxHoistPx, `${preset}/ColossalPinnacle stays grounded`).toBe(0);
        } else if (arch === 'HeavyBrute') {
          expect(firstResistMs).toBeLessThan(firstHoistMs);
          expect(maxHoistPx, `${preset}/HeavyBrute heavy heave`).toBeGreaterThanOrEqual(preset === 'portrait' ? 3.5 : 5);
        } else {
          expect(firstResistMs).toBeLessThan(firstHoistMs);
          expect(sawAirFlailCue, `${preset}/${arch} air_flail_catch`).toBe(true);
          expect(maxHoistPx, `${preset}/${arch} hoist height`).toBeGreaterThanOrEqual(preset === 'portrait' ? 10 : 14);
        }

        const actualSkid = maxDefX - enemyHomeX;
        expect(actualSkid, `${preset}/${arch} skid distance`).toBeGreaterThanOrEqual(expectedSkid - 1.5);
        expect(actualSkid, `${preset}/${arch} runway clamp`).toBeLessThanOrEqual(plan.availableRunwayPx + 0.5);

        const end = choreo.getSnapshot();
        expect(end.triggeredGates).toHaveLength(4);
        expect(end.attacker.x).toBeCloseTo(heroHomeX, 1);
        expect(Math.abs(end.defender.x - enemyHomeX)).toBeLessThanOrEqual(2);
      }
    }, 25_000);
  }
});

describe('Pass 2B-H7 — 4. Undodgeable Parity, Layer 4 Cyan Flash, [L] Lethal Finality & [S] Surrender', () => {
  it('enforces undodgeable Tome Heresy vs dodgeable Standard tome_crit, Layer 4 #3fd2e8 MAGIC flash, [L] lethal stop collapse & [S] pendingSurrender', () => {
    const c1 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hChoreo = new BattleChoreographer({ clock: c1, pools: createRenderPools(), attackerWeapon: 'tome' });
    hChoreo.setHeresyTier('heresy');
    const stepH = createStepper(c1, hChoreo);
    hChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });

    let sawMagicCyanFlash = false;
    let sawDodgeGhost = false;
    stepH(7400, 12, (s) => {
      if (s.defender.hitFlashHex === '#3fd2e8') sawMagicCyanFlash = true;
      if (s.defender.dodgeGhosts.length > 0) sawDodgeGhost = true;
    });
    expect(sawMagicCyanFlash).toBe(true);
    expect(sawDodgeGhost).toBe(false);
    expect(hChoreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);

    const c2 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const stdChoreo = new BattleChoreographer({ clock: c2, pools: createRenderPools(), attackerWeapon: 'tome' });
    stdChoreo.setHeresyTier('none');
    const stepStd = createStepper(c2, stdChoreo);
    stdChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });
    stepStd(5800, 12);
    expect(stdChoreo.getSnapshot().triggeredGates.some((g) => g.dodged)).toBe(true);

    const c3 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const lethalChoreo = new BattleChoreographer({ clock: c3, pools: createRenderPools(), attackerWeapon: 'tome' });
    lethalChoreo.setHeresyTier('arch_heresy');
    const stepL = createStepper(c3, lethalChoreo);
    lethalChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', forceLethal: true, targetHp: 80, targetMaxHp: 180 });
    let collapsedMidAir = false;
    stepL(7400, 12, (s) => {
      if (s.deathBeat === 'flat' && s.defender.airborneLiftPx > 2) collapsedMidAir = true;
    });
    const lEnd = lethalChoreo.getSnapshot();
    expect(collapsedMidAir).toBe(false);
    expect(lEnd.deathBeat).toBe('flat');
    expect(lEnd.defender.x).toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 46);
    expect(lEnd.defender.airborneLiftPx).toBe(0);

    const c4 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const surrChoreo = new BattleChoreographer({ clock: c4, pools: createRenderPools(), attackerWeapon: 'tome' });
    surrChoreo.setHeresyTier('heresy');
    const stepS = createStepper(c4, surrChoreo);
    surrChoreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    stepS(1600, 12);
    expect(surrChoreo.requestSurrender()).toBe('queued');
    expect(surrChoreo.isPendingSurrender()).toBe(true);
    let startedEarly = false;
    stepS(8000, 16, (s) => {
      if (s.surrenderRunning && s.actionRunning) startedEarly = true;
    });
    expect(startedEarly).toBe(false);
    expect(surrChoreo.isSurrenderRunning() || surrChoreo.isSurrenderHeld()).toBe(true);
  }, 20_000);
});

describe('Pass 2B-H7 — 5. Folded Wand Polish Regression (Conductor Sweeps + Live-Tracked Fading Beam/Rail Impact Stars)', () => {
  it('executes alternating diagonal conductor sweeps (\\ -> /) with HERO_OVERDRIVE tip trail on wand_crit and VIOL 0 at 4ms across all 5 skeletons', () => {
    const s1Pre = sampleAnimClip(WAND_CRIT_CLIP, 310).weaponAngleRad;
    const s1Rel = sampleAnimClip(WAND_CRIT_CLIP, 460).weaponAngleRad;
    const s2Pre = sampleAnimClip(WAND_CRIT_CLIP, 700).weaponAngleRad;
    const s2Rel = sampleAnimClip(WAND_CRIT_CLIP, 880).weaponAngleRad;
    expect(s1Rel - s1Pre, 'wand_crit Shot 1 \\ down-sweep').toBeGreaterThanOrEqual(1.1);
    expect(s2Rel - s2Pre, 'wand_crit Shot 2 / rising sweep').toBeLessThanOrEqual(-1.0);

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      for (const aimRad of arch === 'Humanoid' ? [0, -0.46] : [0, -0.46]) {
        for (let t = 0; t <= WAND_CRIT_CLIP.durationMs; t += 4) {
          const viols: AnatomyViolation[] = [];
          applyWeaponActionClipPlayback(rig, 'wand', 'crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols);
          expect(viols, `wand_crit ${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
        }
      }
    }

    const c = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const choreo = new BattleChoreographer({ clock: c, pools: createRenderPools(), attackerWeapon: 'wand' });
    const step = createStepper(c, choreo);
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let sawShot1Trail = false;
    let sawShot2Trail = false;
    step(1200, 8, (s) => {
      const tr = s.ranged?.conductorTrail;
      if (tr && tr.count >= 2 && tr.alpha > 0.2) {
        if (s.actionElapsedMs <= 580) sawShot1Trail = true;
        else if (s.actionElapsedMs >= 700) sawShot2Trail = true;
      }
    });
    expect(sawShot1Trail).toBe(true);
    expect(sawShot2Trail).toBe(true);
  }, 15_000);

  it('tracks the moving defender live on BOTH wand_crit beam star and wand_heresy_crit rail star with monotonic X increase and smooth alpha -> 0 fade-out', () => {
    const pSamples = [0.25, 0.45, 0.65, 0.82, 0.94, 0.996].map((p) => sampleTrackedBeamImpactStar(p, 1));
    expect(pSamples[0]!.alpha).toBe(1);
    for (let i = 1; i < pSamples.length; i += 1) {
      expect(pSamples[i]!.alpha).toBeLessThanOrEqual(pSamples[i - 1]!.alpha);
    }
    expect(pSamples[2]!.alpha).toBeLessThan(0.75);
    expect(pSamples[4]!.alpha).toBeLessThan(0.2);
    expect(pSamples[5]!.visible).toBe(false);
    expect(pSamples[4]!.radiusScale).toBeLessThan(pSamples[0]!.radiusScale);

    // Standard wand_crit: beamBolt.targetX follows skidding defender chest live
    const c1 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const stdChoreo = new BattleChoreographer({ clock: c1, pools: createRenderPools(), attackerWeapon: 'wand' });
    const stepStd = createStepper(c1, stdChoreo);
    stdChoreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    const stdStarXs: number[] = [];
    let stdMaxErr = 0;
    stepStd(4600, 8, (s) => {
      const b = s.ranged?.beamBolt;
      if (b && s.actionElapsedMs >= 2020) {
        stdStarXs.push(b.targetX);
        const defCx = s.defender.frame.sockets.hurtbox.centerX;
        stdMaxErr = Math.max(stdMaxErr, Math.abs(b.targetX - defCx));
      }
    });
    expect(stdStarXs.length).toBeGreaterThan(10);
    expect(stdStarXs[stdStarXs.length - 1]! - stdStarXs[0]!).toBeGreaterThanOrEqual(12);
    expect(stdMaxErr).toBeLessThanOrEqual(1.5);

    // Heresy wand_heresy_crit: railTargetX follows skidding defender chest live
    const c2 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hChoreo = new BattleChoreographer({ clock: c2, pools: createRenderPools(), attackerWeapon: 'wand' });
    hChoreo.setHeresyTier('heresy');
    const stepH = createStepper(c2, hChoreo);
    hChoreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    const hStarXs: number[] = [];
    const hSkidXs: number[] = [];
    let hMaxErr = 0;
    stepH(6200, 8, (s) => {
      const wh = s.wandHeresy;
      if (wh && wh.railActive && s.actionElapsedMs >= 2310) {
        hStarXs.push(wh.railTargetX);
        if (s.actionElapsedMs <= 2860) hSkidXs.push(wh.railTargetX);
        const defCx = s.defender.frame.sockets.hurtbox.centerX;
        hMaxErr = Math.max(hMaxErr, Math.abs(wh.railTargetX - defCx));
      }
    });
    expect(hStarXs.length).toBeGreaterThan(20);
    expect(hSkidXs.length).toBeGreaterThan(15);
    for (let i = 1; i < hSkidXs.length; i += 1) {
      expect(hSkidXs[i]!).toBeGreaterThanOrEqual(hSkidXs[i - 1]! - 0.1);
    }
    expect(Math.max(...hStarXs) - hStarXs[0]!).toBeGreaterThanOrEqual(55);
    expect(hMaxErr).toBeLessThanOrEqual(1.5);
    expect(ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx).toBeGreaterThan(0);
  });
});

describe('Pass 2B-H8 Folded Fix — 6. Tome Hit-4 Aggressive Jagged Detonation & Defender Recoil-Hold Sync', () => {
  it('fires a snappy <= 380ms 12-spike jagged obsidian-crimson detonation (non-circular spikes, 0 sub-floor/void washout) and keeps defender visibly battered past explosion end', () => {
    expect(TOME_HERESY_IMPLOSION_DURATION_MS).toBeGreaterThanOrEqual(300);
    expect(TOME_HERESY_IMPLOSION_DURATION_MS).toBeLessThanOrEqual(380);
    expect(TOME_HERESY_CRUSH_HOLD_MS).toBeGreaterThanOrEqual(55);
    expect(TOME_HERESY_SPIKE_COUNT).toBeGreaterThanOrEqual(10);
    expect(TOME_HERESY_SPIKE_COUNT).toBeLessThanOrEqual(14);
    expect(TOME_HERESY_CATCH_FOOTING_MS).toBeGreaterThanOrEqual(300);

    const gPinch = sampleTomeHeresyImplosionGeometry(0.08, 1.0);
    const gDet = sampleTomeHeresyImplosionGeometry(0.45, 1.0);
    const gFade = sampleTomeHeresyImplosionGeometry(0.92, 1.0);
    expect(gPinch.visible && gPinch.phase === 'pinch').toBe(true);
    expect(gDet.visible && gDet.phase === 'detonate').toBe(true);
    expect(gDet.spikeReachPx).toBeGreaterThan(gDet.voidRadiusPx * 1.8);
    expect(gFade.visible && gFade.phase === 'dissolve' && gFade.alpha < 0.35).toBe(true);

    // Jagged starburst pixel geometry proof: mid-spike ring alternates painted spike wedges and open gaps (not a smooth circle)
    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(bgHex);
    renderTomeHeresyFx(comp, {
      active: true, seals: [], tethersActive: false, tetherIntensity: 0,
      cageCenterX: DESKTOP_ENEMY_X, cageCenterY: 184, bookX: 132, bookY: 180,
      glintActive: false, glintProgress: 0,
      snapBurstActive: false, snapBurstX: 132, snapBurstY: 180, snapBurstProgress: 1,
      implosionActive: true, implosionX: DESKTOP_ENEMY_X, implosionY: 188, implosionProgress: 0.45, implosionRadiusScale: 1.0,
      tier: 'heresy', simTimeMs: 2800, seed: 0x7c07,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    const cx = toPx(DESKTOP_ENEMY_X) - comp.bufferOriginX;
    const cy = toPx(188) - comp.bufferOriginY;
    expect(comp.colorPixels[cy * comp.width + cx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[cy * comp.width + cx]).toBe(0);

    const probeR = gDet.voidRadiusPx + Math.floor((gDet.spikeReachPx - gDet.voidRadiusPx) * 0.58);
    let paintedAngles = 0;
    let emptyAngles = 0;
    for (let k = 0; k < 72; k += 1) {
      const a = (k / 72) * Math.PI * 2;
      const px = Math.floor(cx + Math.cos(a) * probeR);
      const py = Math.floor(cy + Math.sin(a) * probeR);
      if (py >= INTERNAL_FLOOR_Y - comp.bufferOriginY - 3) continue;
      if ((comp.colorPixels[py * comp.width + px] ?? bgAbgr) !== bgAbgr) paintedAngles += 1;
      else emptyAngles += 1;
    }
    expect(paintedAngles, 'jagged spikes present at outer reach').toBeGreaterThanOrEqual(8);
    expect(emptyAngles, 'jagged gaps between spikes (not a solid smooth circle)').toBeGreaterThanOrEqual(8);

    // Live choreography sync across all 5 skeletons: explosion finishes strictly before defender finishes battered recovery
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'tome', defenderArchetype: arch });
      choreo.setHeresyTier('heresy');
      const step = createStepper(clock, choreo);
      choreo.playMeleeAction({ weaponId: 'tome', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let explosionEndMs = -1;
      let calmIdleDuringExplosion = false;
      let sawEngulfedInPinch = false;
      let lastNonIdlePostHit4Ms = -1;
      const standHeadY = choreo.getSnapshot().defender.frame.sockets.head.y;

      step(5200, 8, (s) => {
        const t = s.actionElapsedMs;
        if (t < TOME_HERESY_HIT4_ABS_MS) return;
        const postMs = t - TOME_HERESY_HIT4_ABS_MS;
        const implActive = Boolean(s.tomeHeresy?.implosionActive);
        const defPose = s.defender.frame.pose;
        const displacedFromIdle =
          s.defender.airborneLiftPx > 0.25 ||
          Math.abs(defPose.torsoLeanRad) > 0.14 ||
          Math.abs(defPose.headNodRad) > 0.12 ||
          Math.abs(s.defender.frame.sockets.head.y - standHeadY) > 1.5;

        if (postMs >= 8 && postMs <= TOME_HERESY_CRUSH_HOLD_MS - 8) {
          if (Math.abs(s.defender.x - DESKTOP_ENEMY_X) <= 3.5) sawEngulfedInPinch = true;
        }
        if (implActive) {
          explosionEndMs = Math.max(explosionEndMs, postMs);
          if (!displacedFromIdle && postMs > 16) calmIdleDuringExplosion = true;
        }
        if (displacedFromIdle && postMs <= 1100) {
          lastNonIdlePostHit4Ms = Math.max(lastNonIdlePostHit4Ms, postMs);
        }
      });

      expect(sawEngulfedInPinch, `${arch} engulfed during crush pinch`).toBe(true);
      expect(explosionEndMs, `${arch} explosion end <= 380ms`).toBeGreaterThanOrEqual(280);
      expect(explosionEndMs, `${arch} explosion end <= 380ms`).toBeLessThanOrEqual(380);
      expect(calmIdleDuringExplosion, `${arch} never stands in calm idle next to active blast`).toBe(false);
      expect(lastNonIdlePostHit4Ms, `${arch} stays visibly battered strictly past explosion end`).toBeGreaterThan(explosionEndMs + 100);
    }
  }, 20_000);
});
