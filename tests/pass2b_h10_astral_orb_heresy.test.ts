import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { ASTRAL_ORB_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { drawParallaxArenaBackdrop, renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X, createNeutralCameraSnapshot } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { ASTRAL_ORB_TORSO_CLEARANCE_PX } from '../src/presentation/battle/astral_orb_runner.ts';
import {
  ASTRAL_ORB_HERESY_CATCH_FOOTING_MS,
  ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX,
  ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX,
  ASTRAL_ORB_HERESY_LEVITATE_PX,
  ASTRAL_ORB_HERESY_SKID_TARGET_DESKTOP_PX,
  ASTRAL_ORB_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeAstralOrbHeresyDefenderSkidPlan,
  computeAstralOrbHeresySingularityPlan,
  resolveActionScriptAndClip,
  sampleAstralOrbHeresyEnvLight,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  ASTRAL_ORB_HERESY_ORB_COUNT,
  ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT,
  type AstralOrbHeresyFxVisual,
  renderAstralOrbHeresyFx,
  renderEnvLightSnuffBackdropPass,
} from '../src/presentation/render/astral_orb_heresy_fx.ts';
import { ASTRAL_ORB_CRIT_CLIP } from '../src/presentation/render/clips/astral_orb_clips.ts';
import {
  ASTRAL_ORB_HERESY_CRIT_CLIP,
  ASTRAL_ORB_HERESY_DRAG_END_MS,
  ASTRAL_ORB_HERESY_DRAG_START_MS,
  ASTRAL_ORB_HERESY_DURATION_MS,
  ASTRAL_ORB_HERESY_HIT1_ABS_MS,
  ASTRAL_ORB_HERESY_HIT2_ABS_MS,
  ASTRAL_ORB_HERESY_HIT3_ABS_MS,
  ASTRAL_ORB_HERESY_HIT4_ABS_MS,
  ASTRAL_ORB_HERESY_MERGE_END_MS,
  ASTRAL_ORB_HERESY_ORB_RELEASE_MS,
  ASTRAL_ORB_HERESY_PINPOINT_START_MS,
  ASTRAL_ORB_HERESY_REFORM_END_MS,
  ASTRAL_ORB_HERESY_REFORM_START_MS,
  ASTRAL_ORB_HERESY_RESIST_SNAG_MS,
  ASTRAL_ORB_HERESY_SINGULARITY_START_MS,
  ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS,
  ASTRAL_ORB_HERESY_TOUCHDOWN_MS,
} from '../src/presentation/render/clips/astral_orb_heresy_clip.ts';
import { PORTRAIT_LANE_RIGHT_X, getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';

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
  let color = 0; let light = 0;
  for (let ly = floorLocalY + 1; ly < comp.height; ly += 1) {
    const row = ly * comp.width;
    for (let lx = 0; lx < comp.width; lx += 1) {
      if ((comp.colorPixels[row + lx] ?? 0) !== bgAbgr) color += 1;
      if ((comp.lightPixels[row + lx] ?? 0) !== 0) light += 1;
    }
  }
  return { color, light };
}

function countAboveCeilingPixels(comp: DualBufferCompositor, bgAbgr: number, safeCeilY: number): number {
  const ceilRow = Math.max(0, toPx(safeCeilY) - comp.bufferOriginY);
  let color = 0;
  for (let ly = 0; ly < ceilRow; ly += 1) {
    const row = ly * comp.width;
    for (let lx = 0; lx < comp.width; lx += 1) {
      if ((comp.colorPixels[row + lx] ?? 0) !== bgAbgr) color += 1;
    }
  }
  return color;
}

describe('Pass 2B-H10 — 1. 10/10 Bespoke Heresy Milestone & ActionScript Contract', () => {
  it('completes all 10/10 bespoke heresy_crit clips & scripts (0 fallbacks) and locks astral_orb_heresy_crit (4 hits 0.10/0.10/0.14/0.66, ~7.35s real)', () => {
    expect(WEAPON_ACTION_REGISTRY.get('astral_orb_heresy_crit')).toBe(ASTRAL_ORB_HERESY_CRIT);
    expect(getWeaponById('astral_orb').heresyCritScript).toBe(ASTRAL_ORB_HERESY_CRIT);
    expect(validateActionScript(ASTRAL_ORB_HERESY_CRIT).valid).toBe(true);
    expect(ASTRAL_ORB_HERESY_CRIT.isContinuousRanged).toBe(true);
    expect(ASTRAL_ORB_HERESY_CRIT.dashMs).toBe(0);
    expect(ASTRAL_ORB_HERESY_CRIT.hits).toHaveLength(4);
    expect(ASTRAL_ORB_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.1, 0.1, 0.14, 0.66]);
    expect(Math.abs(ASTRAL_ORB_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    const std = getWeaponById('astral_orb').critScript;
    expect(std.id).toBe('astral_orb_crit');
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);
    expect(std.isContinuousRanged).toBe(true);

    const simMs = getActionTotalDurationMs(ASTRAL_ORB_HERESY_CRIT);
    const freezeMs = ASTRAL_ORB_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(ASTRAL_ORB_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(7000);
    expect(realMs).toBeLessThanOrEqual(7800);
    expect(ASTRAL_ORB_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(ASTRAL_ORB_HERESY_RESIST_SNAG_MS).toBeGreaterThanOrEqual(45);
    expect(ASTRAL_ORB_HERESY_RESIST_SNAG_MS).toBeLessThanOrEqual(60);
    expect(ASTRAL_ORB_HERESY_ORB_COUNT).toBe(3);
    expect(ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT).toBeGreaterThanOrEqual(14);

    expect(WEAPON_IDS).toHaveLength(10);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip(weaponId, 'heresy_crit'), `${weaponId} clip`).not.toBeNull();
      expect(getWeaponById(weaponId).heresyCritScript, `${weaponId} script`).toBeDefined();
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      expect(res.isBespokeHeresyCrit, `${weaponId} bespoke`).toBe(true);
      expect(res.clipSlot, `${weaponId} slot`).toBe('heresy_crit');
      expect(res.script.id, `${weaponId} scriptId`).toBe(`${weaponId}_heresy_crit`);
      expect(WEAPON_ACTION_REGISTRY.get(res.script.id), `${weaponId} registry`).toBe(res.script);
    }
  });
});

describe('Pass 2B-H10 — 2. 4ms VIOL 0 Sweep, Arm-Spread Wingspan, Dual-Axis Supernova Void Core & envLightSnuff Backdrop', () => {
  it('enforces VIOL 0 (<= 0.55 rad wrist cap) across all 5 skeletons & aims [-0.46, +0.24] at 4ms with wide Arm-Spread release', () => {
    expect(WEAPON_PHYSICS_PROFILES.astral_orb.wristLockCapRad).toBe(0.55);
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      const aims = arch === 'Humanoid' ? [-0.46, -0.24, 0, 0.24] : [-0.46, 0, 0.24];
      for (const aimRad of aims) {
        for (let t = 0; t <= ASTRAL_ORB_HERESY_DURATION_MS; t += 4) {
          const viols: AnatomyViolation[] = [];
          const res = applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols);
          expect(viols, `${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
          expect(res.violations ?? [], `${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
          const s = rig.getSockets();
          expect(Number.isFinite(s.hand_main.x) && Number.isFinite(s.hand_main.y)).toBe(true);
          expect(Number.isFinite(s.hand_off.x) && Number.isFinite(s.hand_off.y)).toBe(true);
        }
      }
    }

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', 3040, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
    const pinchS = rig.getSockets();
    const pinchSpan = Math.abs(pinchS.hand_off.x - pinchS.hand_main.x);
    applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', ASTRAL_ORB_HERESY_HIT4_ABS_MS + 20, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
    const spreadS = rig.getSockets();
    const spreadSpan = Math.abs(spreadS.hand_off.x - spreadS.hand_main.x);
    expect(spreadSpan).toBeGreaterThanOrEqual(28);
    expect(spreadSpan).toBeGreaterThan(pinchSpan * 2.2);
  }, 20_000);

  it('renders Event Horizon, Dead-Air Pinpoint & Dual-Axis Cross-Flare Supernova with 0 sub-floor, 0 cinema-bar clip, 0 void-core washout, and live envLightSnuff backdrop dimming/reignition', () => {
    const bgHex = '#0b0a12';
    const bgAbgr = hexToAbgr(bgHex);

    for (const preset of ['desktop', 'portrait'] as const) {
      const safeCeil = getSafeCeilingY(preset);
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const plan = computeAstralOrbHeresySingularityPlan({
        archetype: 'Humanoid', lanePreset: preset,
        attackerHomeX: preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X,
        defenderHomeX: preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X,
        defHurtboxCenterY: 188,
      });

      const baseFx: AstralOrbHeresyFxVisual = {
        active: true, heroWakeX: preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X, heroWakeIntensity: 1,
        orbs: [],
        singularity: { active: true, x: plan.singX, y: plan.singY, radiusPx: plan.maxRadiusPx, spinRad: 2.1, inhaleProgress: 0.8, pinpointProgress: 0, glintProgress: 0, safeCeilingY: safeCeil },
        supernova: { active: false, x: plan.singX, y: plan.singY, progress: 0, radiusScale: preset === 'portrait' ? 0.84 : 1, safeCeilingY: safeCeil },
        tier: 'heresy', simTimeMs: 2600, seed: 0xe710,
      };
      comp.clear(bgHex);
      renderAstralOrbHeresyFx(comp, baseFx, 0, 0);
      expect(countSubFloorPixels(comp, bgAbgr), `${preset} singularity sub-floor`).toEqual({ color: 0, light: 0 });
      expect(countAboveCeilingPixels(comp, bgAbgr, safeCeil), `${preset} singularity ceiling`).toBe(0);
      const cxPx = toPx(plan.singX) - comp.bufferOriginX;
      const cyPx = toPx(plan.singY) - comp.bufferOriginY;
      expect(comp.colorPixels[cyPx * comp.width + cxPx], `${preset} singularity void core`).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
      expect(comp.lightPixels[cyPx * comp.width + cxPx], `${preset} singularity 0 void washout`).toBe(0);

      const supFx: AstralOrbHeresyFxVisual = {
        ...baseFx,
        singularity: { ...baseFx.singularity, active: false },
        supernova: { active: true, x: plan.singX, y: plan.singY, progress: 0.2, radiusScale: preset === 'portrait' ? 0.84 : 1, safeCeilingY: safeCeil },
      };
      comp.clear(bgHex);
      renderAstralOrbHeresyFx(comp, supFx, 0, 0);
      expect(countSubFloorPixels(comp, bgAbgr), `${preset} supernova sub-floor`).toEqual({ color: 0, light: 0 });
      expect(countAboveCeilingPixels(comp, bgAbgr, safeCeil), `${preset} supernova ceiling`).toBe(0);
      expect(comp.colorPixels[cyPx * comp.width + cxPx], `${preset} supernova void core`).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
      expect(comp.lightPixels[cyPx * comp.width + cxPx], `${preset} supernova 0 void washout`).toBe(0);
      expect(comp.countLitPixels(), `${preset} supernova outer rim light`).toBeGreaterThan(80);
    }

    const biome = BIOMES[0]!;
    const cam = createNeutralCameraSnapshot();
    const compNormal = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    drawParallaxArenaBackdrop(compNormal, biome, false, cam);
    const normalLit = compNormal.countLitPixels();
    const sampleIdx = 120 * compNormal.width + 200;
    const normalLuma = (compNormal.colorPixels[sampleIdx]! & 255) + ((compNormal.colorPixels[sampleIdx]! >>> 8) & 255);

    const compSnuff = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    drawParallaxArenaBackdrop(compSnuff, biome, false, cam);
    renderEnvLightSnuffBackdropPass(compSnuff, 1.0, 0);
    const snuffLuma = (compSnuff.colorPixels[sampleIdx]! & 255) + ((compSnuff.colorPixels[sampleIdx]! >>> 8) & 255);
    expect(normalLit).toBeGreaterThan(100);
    expect(compSnuff.countLitPixels(), 'snuff=1.0 snuffs all backdrop torch light pixels to 0').toBe(0);
    expect(snuffLuma).toBeLessThan(normalLuma * 0.55);

    const compReignite = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    drawParallaxArenaBackdrop(compReignite, biome, false, cam);
    renderEnvLightSnuffBackdropPass(compReignite, 0, 1.0);
    const reigniteLuma = (compReignite.colorPixels[sampleIdx]! & 255) + ((compReignite.colorPixels[sampleIdx]! >>> 8) & 255);
    expect(reigniteLuma).toBeGreaterThan(normalLuma);

    let prevSnuff = 0;
    for (let t = ASTRAL_ORB_HERESY_SINGULARITY_START_MS; t <= ASTRAL_ORB_HERESY_PINPOINT_START_MS; t += 16) {
      const cur = sampleAstralOrbHeresyEnvLight(t).envLightSnuff;
      expect(cur - prevSnuff).toBeLessThan(0.08);
      prevSnuff = cur;
    }
    expect(sampleAstralOrbHeresyEnvLight(ASTRAL_ORB_HERESY_PINPOINT_START_MS + 60).envLightSnuff).toBe(1);
    expect(sampleAstralOrbHeresyEnvLight(ASTRAL_ORB_HERESY_HIT4_ABS_MS + 20).envLightReignite).toBeGreaterThan(0.75);
    expect(sampleAstralOrbHeresyEnvLight(ASTRAL_ORB_HERESY_HIT4_ABS_MS + 350)).toEqual({ envLightSnuff: 0, envLightReignite: 0 });
  });
});

describe('Pass 2B-H10 — 3. Event Horizon Collapse Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  it('runs levitation, 3 eclipse orbits, envLightSnuff, resist_dig_in -> -X gravity drag, pinpoint, supernova & runway-clamped skip-bounce on Desktop & Portrait', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const heroHome = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const defHome = lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const safeCeil = getSafeCeilingY(lanePreset);
      const rightEdge = lanePreset === 'portrait' ? PORTRAIT_LANE_RIGHT_X : LOGICAL_ARENA_WIDTH;

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: arch, lanePreset });
        choreo.setHeresyTier('heresy');
        choreo.setPhysicsTelemetryEnabled(true);
        const step = createStepper(clock, choreo);

        choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 900, targetMaxHp: 900 });

        let peakHeroLiftPx = 0;
        let sawThreeOrbs = false;
        let sawDuplicateHandOrb = false;
        let sawSingularity = false;
        let sawPinpoint = false;
        let sawSupernova = false;
        let sawResistDigIn = false;
        let sawReform = false;
        let maxEnvSnuff = 0;
        let maxEnvReignite = 0;
        let minDefXDuringDrag = defHome;
        let maxDefXDuringBlast = defHome;
        let maxAbsCamX = 0;
        let totalViols = 0;
        let supernovaEndActionMs = 0;
        let defenderStillStaggeredPastSupernova = false;
        let orbBodyPassThrough = false;

        step(7900, 12, (snap) => {
          totalViols += choreo.getPhysicsTelemetry().violations.length;
          maxAbsCamX = Math.max(maxAbsCamX, Math.abs(snap.camera.x));
          const t = snap.actionElapsedMs;
          if (t >= ASTRAL_ORB_HERESY_HIT1_ABS_MS - 120 && t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS + 120) {
            peakHeroLiftPx = Math.max(peakHeroLiftPx, snap.attacker.airborneLiftPx);
          }
          const orb = snap.ranged?.astralOrb?.orb;
          if (orb && !orb.hidden && t >= ASTRAL_ORB_HERESY_ORB_RELEASE_MS + 40 && t < ASTRAL_ORB_HERESY_REFORM_START_MS) {
            sawDuplicateHandOrb = true;
          }
          if (orb && !orb.hidden && (orb.x - snap.attacker.x) * snap.attacker.facing < ASTRAL_ORB_TORSO_CLEARANCE_PX - 0.5) {
            orbBodyPassThrough = true;
          }
          if (snap.ranged?.astralOrb?.reform) sawReform = true;

          const hfx = snap.astralOrbHeresy;
          if (hfx) {
            if (hfx.orbs.length === 3) sawThreeOrbs = true;
            for (const o of hfx.orbs) {
              expect(o.y, `${lanePreset}/${arch} orb ceil`).toBeGreaterThan(safeCeil);
              expect(o.y, `${lanePreset}/${arch} orb floor`).toBeLessThan(ARENA_FLOOR_Y);
            }
            if (hfx.singularity.active) {
              sawSingularity = true;
              if (hfx.singularity.pinpointProgress > 0.5) sawPinpoint = true;
            }
            if (hfx.supernova.active) {
              sawSupernova = true;
              supernovaEndActionMs = Math.max(supernovaEndActionMs, t);
            }
          }
          maxEnvSnuff = Math.max(maxEnvSnuff, snap.envLightSnuff ?? 0);
          maxEnvReignite = Math.max(maxEnvReignite, snap.envLightReignite ?? 0);

          if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'resist_dig_in') {
            sawResistDigIn = true;
            expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
            expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          }
          if (t >= ASTRAL_ORB_HERESY_DRAG_START_MS && t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
            minDefXDuringDrag = Math.min(minDefXDuringDrag, snap.defender.x);
          }
          if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
            maxDefXDuringBlast = Math.max(maxDefXDuringBlast, snap.defender.x);
            if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS + ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS + 40 &&
                t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS + ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS + 220 &&
                snap.defender.x > defHome + 2) {
              defenderStillStaggeredPastSupernova = true;
            }
          }
        });

        const endSnap = choreo.getSnapshot();
        const expectedDrag = lanePreset === 'portrait' ? ASTRAL_ORB_HERESY_DRAG_PORTRAIT_PX[arch] : ASTRAL_ORB_HERESY_DRAG_DESKTOP_PX[arch];
        const expectedSkidPlan = computeAstralOrbHeresyDefenderSkidPlan({
          archetype: arch, lanePreset, startX: defHome - expectedDrag, defenderWeapon: arch === 'Humanoid' ? 'sword' : arch === 'HeavyBrute' ? 'axe' : null,
        });
        const expectedMaxX = (defHome - expectedDrag) + expectedSkidPlan.totalDistancePx;

        expect(totalViols, `${lanePreset}/${arch} VIOL`).toBe(0);
        expect(endSnap.triggeredGates, `${lanePreset}/${arch} 4 gates`).toHaveLength(4);
        expect(peakHeroLiftPx, `${lanePreset}/${arch} levitation >= 7px`).toBeGreaterThanOrEqual(7.0);
        expect(peakHeroLiftPx, `${lanePreset}/${arch} levitation <= 11px`).toBeLessThanOrEqual(ASTRAL_ORB_HERESY_LEVITATE_PX + 2.0);
        expect(endSnap.attacker.airborneLiftPx, `${lanePreset}/${arch} touched down`).toBe(0);
        expect(endSnap.attacker.x, `${lanePreset}/${arch} hero home`).toBeCloseTo(heroHome, 1);
        expect(sawThreeOrbs, `${lanePreset}/${arch} 3 orbs`).toBe(true);
        expect(sawDuplicateHandOrb, `${lanePreset}/${arch} 0 duplicate hand orb`).toBe(false);
        expect(orbBodyPassThrough, `${lanePreset}/${arch} 0 torso pass-through`).toBe(false);
        expect(sawReform, `${lanePreset}/${arch} 240ms Cosmic Reform`).toBe(true);
        expect(sawSingularity, `${lanePreset}/${arch} singularity`).toBe(true);
        expect(sawPinpoint, `${lanePreset}/${arch} dead-air pinpoint`).toBe(true);
        expect(sawSupernova, `${lanePreset}/${arch} supernova`).toBe(true);
        expect(sawResistDigIn, `${lanePreset}/${arch} resist_dig_in`).toBe(true);
        expect(maxEnvSnuff, `${lanePreset}/${arch} envLightSnuff=1`).toBeGreaterThanOrEqual(0.99);
        expect(maxEnvReignite, `${lanePreset}/${arch} envLightReignite>0`).toBeGreaterThan(0.7);
        expect(endSnap.envLightSnuff, `${lanePreset}/${arch} snuff settled`).toBe(0);
        expect(endSnap.envLightReignite, `${lanePreset}/${arch} reignite settled`).toBe(0);
        expect(defHome - minDefXDuringDrag, `${lanePreset}/${arch} -X drag`).toBeGreaterThanOrEqual(expectedDrag - 0.8);
        expect(maxDefXDuringBlast, `${lanePreset}/${arch} skip-bounce blast`).toBeGreaterThanOrEqual(expectedMaxX - 1.5);
        expect(maxDefXDuringBlast, `${lanePreset}/${arch} runway clamp`).toBeLessThanOrEqual(rightEdge);
        expect(maxAbsCamX, `${lanePreset}/${arch} camera anchored`).toBe(0);
        expect(supernovaEndActionMs, `${lanePreset}/${arch} supernova ends before catch footing`).toBeLessThan(
          ASTRAL_ORB_HERESY_HIT4_ABS_MS + expectedSkidPlan.durationMs + ASTRAL_ORB_HERESY_CATCH_FOOTING_MS,
        );
        expect(defenderStillStaggeredPastSupernova, `${lanePreset}/${arch} battered past supernova`).toBe(true);
        expect(ASTRAL_ORB_HERESY_SKID_TARGET_DESKTOP_PX[arch]).toBeGreaterThanOrEqual(18);
        expect(ASTRAL_ORB_HERESY_SKID_TARGET_PORTRAIT_PX[arch]).toBeGreaterThanOrEqual(8);
        expect(ASTRAL_ORB_HERESY_DRAG_END_MS - ASTRAL_ORB_HERESY_MERGE_END_MS).toBeGreaterThan(500);
      }
    }
  }, 30_000);
});

describe('Pass 2B-H10 — 4. Undodgeable Parity, Layer 4 #3fd2e8 MAGIC Flash, [L] Lethal Supine Lock & [S] Surrender Settle', () => {
  it('enforces undodgeable Heresy vs dodgeable Standard Crit, untinted #3fd2e8 MAGIC flash, [L] dead-flat supine stop, and pendingSurrender settle', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);

    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', forceDodge: true, targetHp: 900, targetMaxHp: 900 });
    let sawMagicCyanFlash = false;
    let maxDodgeGhosts = 0;
    step(7900, 12, (snap) => {
      maxDodgeGhosts = Math.max(maxDodgeGhosts, snap.defender.dodgeGhosts.length);
      if (snap.defender.hitFlashHex === '#3fd2e8') sawMagicCyanFlash = true;
    });
    expect(choreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(maxDodgeGhosts).toBe(0);
    expect(sawMagicCyanFlash).toBe(true);

    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', forceDodge: true });
    step(6200, 12);
    expect(choreo.getSnapshot().triggeredGates.some((g) => g.dodged)).toBe(true);

    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', forceLethal: true, targetHp: 45, targetMaxHp: 180 });
    let lethalStopX = 0;
    step(7900, 12, (snap) => {
      if (snap.deathBeat === 'flat' && lethalStopX === 0) lethalStopX = snap.defender.x;
    });
    const lethalSnap = choreo.getSnapshot();
    expect(lethalSnap.deathBeat).toBe('flat');
    expect(lethalSnap.defender.frame.collapseOrientation).toBe('supine');
    expect(lethalSnap.defender.x).toBeGreaterThan(DESKTOP_ENEMY_X + 25);
    expect(Math.abs(lethalSnap.defender.x - lethalStopX)).toBeLessThanOrEqual(1.0);

    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 900, targetMaxHp: 900 });
    step(2600, 12);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    let surrenderedTooEarly = false;
    step(6500, 12, (snap) => {
      if (snap.surrenderRunning && (snap.attacker.airborneLiftPx > 0.1 || snap.actionElapsedMs < ASTRAL_ORB_HERESY_TOUCHDOWN_MS)) {
        if (snap.actionRunning) surrenderedTooEarly = true;
      }
    });
    expect(surrenderedTooEarly).toBe(false);
    expect(choreo.getSnapshot().surrenderRunning || choreo.getSnapshot().surrenderHeld).toBe(true);
    expect(ASTRAL_ORB_HERESY_REFORM_END_MS - ASTRAL_ORB_HERESY_REFORM_START_MS).toBe(240);
  });
});

describe('Pass 2B-H10 — 5. Folded Standard Astral Orb Crit bottom -> top -> bottom-up ray Regression', () => {
  it('fires Shard 1 low bottom sweep -> Shard 2 high top dive (hit1MidArcY > hit2MidArcY) -> Shard 3 under-floor gravity well & rising ray with VIOL 0 at 4ms', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      for (const aimRad of arch === 'Humanoid' ? [-0.46, -0.2, 0, 0.24] : [-0.46, 0, 0.24]) {
        for (let t = 0; t <= ASTRAL_ORB_CRIT_CLIP.durationMs; t += 4) {
          const viols: AnatomyViolation[] = [];
          const res = applyWeaponActionClipPlayback(rig, 'astral_orb', 'crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols);
          expect(viols, `std ${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
          expect(res.violations ?? [], `std ${arch} aim=${aimRad} t=${t}ms`).toHaveLength(0);
        }
      }
    }

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid', lanePreset });
      const step = createStepper(clock, choreo);
      const script = choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });

      let hit1MaxY = -Infinity;
      let hit2MinY = Infinity;
      let sawFloorWell = false;
      let sawRisingRay = false;
      let sawDuplicateHandOrb = false;
      let sawBodyPassThrough = false;
      const safeCeil = getSafeCeilingY(lanePreset);

      step(5900, 10, (snap) => {
        const orbScene = snap.ranged?.astralOrb;
        if (!orbScene) return;
        for (const sh of orbScene.critShards) {
          expect(sh.y, `${lanePreset} shard ceil`).toBeGreaterThan(safeCeil);
          expect(sh.y, `${lanePreset} shard floor`).toBeLessThan(ARENA_FLOOR_Y);
          if (sh.diving && sh.shardIndex === 0) hit1MaxY = Math.max(hit1MaxY, sh.y);
          if (sh.diving && sh.shardIndex === 1) hit2MinY = Math.min(hit2MinY, sh.y);
        }
        if (orbScene.collapsingStar) {
          expect(orbScene.collapsingStar.direction).toBe('up');
          if (orbScene.collapsingStar.phase === 'inhale' && orbScene.collapsingStar.y >= ARENA_FLOOR_Y - 1) sawFloorWell = true;
          if (orbScene.collapsingStar.phase === 'collapse') sawRisingRay = true;
        }
        if (orbScene.orb && !orbScene.orb.hidden) {
          if (orbScene.critShards.length > 0 || orbScene.collapsingStar !== null) sawDuplicateHandOrb = true;
          if ((orbScene.orb.x - snap.attacker.x) * snap.attacker.facing < ASTRAL_ORB_TORSO_CLEARANCE_PX - 0.5) sawBodyPassThrough = true;
        }
      });

      const snap = choreo.getSnapshot();
      expect(snap.triggeredGates).toHaveLength(3);
      for (let i = 0; i < 3; i += 1) {
        expect(Math.abs(snap.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(script, i))).toBeLessThanOrEqual(12);
      }
      expect(hit1MaxY, `${lanePreset} Hit 1 bottom sweep lower than Hit 2 top dive`).toBeGreaterThan(hit2MinY + 20);
      expect(sawFloorWell, `${lanePreset} floor well`).toBe(true);
      expect(sawRisingRay, `${lanePreset} bottom-up ray`).toBe(true);
      expect(sawDuplicateHandOrb, `${lanePreset} 0 duplicate orb`).toBe(false);
      expect(sawBodyPassThrough, `${lanePreset} 0 torso pass-through`).toBe(false);

      const comp = new DualBufferCompositor({ preset: lanePreset, createCanvas: null });
      comp.clear('#0b0a12');
      renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });
      expect(comp.colorPixels.length).toBe(comp.width * comp.height);
    }
    expect(ASTRAL_ORB_HERESY_HIT1_ABS_MS).toBeLessThan(ASTRAL_ORB_HERESY_HIT2_ABS_MS);
    expect(ASTRAL_ORB_HERESY_HIT2_ABS_MS).toBeLessThan(ASTRAL_ORB_HERESY_HIT3_ABS_MS);
    expect(ASTRAL_ORB_HERESY_HIT3_ABS_MS).toBeLessThan(ASTRAL_ORB_HERESY_HIT4_ABS_MS);
  }, 20_000);
});
