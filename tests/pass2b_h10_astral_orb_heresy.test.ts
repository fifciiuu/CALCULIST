import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { ASTRAL_ORB_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { ASTRAL_ORB_TORSO_CLEARANCE_PX } from '../src/presentation/battle/astral_orb_runner.ts';
import { drawParallaxArenaBackdrop, renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X, createNeutralCameraSnapshot } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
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
  ASTRAL_ORB_HERESY_COMPRESS_START_MS,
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
  ASTRAL_ORB_HERESY_SILENCE_DURATION_MS,
  ASTRAL_ORB_HERESY_SINGULARITY_START_MS,
  ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS,
  ASTRAL_ORB_HERESY_TOUCHDOWN_MS,
  sampleEventHorizonCompression,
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

describe('Pass 2B-H10b — 1. 10/10 Bespoke Heresy Milestone & Flagship ~8.4s ActionScript Contract', () => {
  it('locks all 10/10 bespoke heresy_crit clips & scripts and astral_orb_heresy_crit (4 hits 0.10/0.10/0.14/0.66, ~8.0-8.8s real, 400ms spiral merge, 500ms silence)', () => {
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
    expect(realMs).toBeGreaterThanOrEqual(8000);
    expect(realMs).toBeLessThanOrEqual(8800);
    expect(ASTRAL_ORB_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(ASTRAL_ORB_HERESY_MERGE_END_MS - ASTRAL_ORB_HERESY_SINGULARITY_START_MS).toBeGreaterThanOrEqual(360);
    expect(ASTRAL_ORB_HERESY_DRAG_END_MS - ASTRAL_ORB_HERESY_COMPRESS_START_MS).toBeGreaterThanOrEqual(920);
    expect(ASTRAL_ORB_HERESY_SILENCE_DURATION_MS).toBe(500);
    expect(ASTRAL_ORB_HERESY_HIT4_ABS_MS - ASTRAL_ORB_HERESY_PINPOINT_START_MS).toBe(500);
    expect(ASTRAL_ORB_HERESY_RESIST_SNAG_MS).toBeGreaterThanOrEqual(45);
    expect(ASTRAL_ORB_HERESY_RESIST_SNAG_MS).toBeLessThanOrEqual(60);
    expect(ASTRAL_ORB_HERESY_ORB_COUNT).toBe(3);
    expect(ASTRAL_ORB_HERESY_SUPERNOVA_NEEDLE_COUNT).toBeGreaterThanOrEqual(16);

    // Nonlinear compression curve: slow grinding first 70%, rapid inward collapse final 30%
    expect(sampleEventHorizonCompression(0)).toBe(0);
    expect(sampleEventHorizonCompression(0.7)).toBeCloseTo(0.35, 3);
    expect(sampleEventHorizonCompression(1)).toBe(1);
    expect(sampleEventHorizonCompression(0.95) - sampleEventHorizonCompression(0.7)).toBeGreaterThan(
      sampleEventHorizonCompression(0.5) - sampleEventHorizonCompression(0.25),
    );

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

describe('Pass 2B-H10b — 2. 4ms VIOL 0, Hand Choreography, Spinning Event Horizon & Smooth Concave Supernova', () => {
  it('enforces VIOL 0 (4ms) across all 5 skeletons & aims [-0.46, +0.24], struggling clasp jitter -> locked clasp (<=2.5px, 0 jitter) -> raised wide_ascension_spread', () => {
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
        }
      }
    }

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    let struggleReversals = 0;
    let prevDx = 0;
    let prevMx: number | null = null;
    for (let t = ASTRAL_ORB_HERESY_COMPRESS_START_MS; t < ASTRAL_ORB_HERESY_DRAG_END_MS; t += 46) {
      applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
      const mx = rig.getSockets().hand_main.x;
      if (prevMx !== null) {
        const dx = mx - prevMx;
        if (prevDx !== 0 && dx * prevDx < 0 && Math.abs(dx) > 0.6) struggleReversals += 1;
        prevDx = dx;
      }
      prevMx = mx;
    }
    expect(struggleReversals, 'clasp_struggle alternating tremor').toBeGreaterThanOrEqual(6);

    // Phase B clasp_lock: <= 2.5px hand separation & 0 jitter across 500ms silence
    let lockRefMainX = 0;
    let lockMaxJitter = 0;
    for (let t = ASTRAL_ORB_HERESY_PINPOINT_START_MS + 10; t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS - 44; t += 24) {
      applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
      const s = rig.getSockets();
      const dist = Math.hypot(s.hand_off.x - s.hand_main.x, s.hand_off.y - s.hand_main.y);
      expect(dist, `clasp_lock dist t=${t}`).toBeLessThanOrEqual(2.5);
      if (lockRefMainX === 0) lockRefMainX = s.hand_main.x;
      lockMaxJitter = Math.max(lockMaxJitter, Math.abs(s.hand_main.x - lockRefMainX));
    }
    expect(lockMaxJitter, 'clasp_lock 0 jitter').toBeLessThan(0.05);

    // Hit 4 wide_ascension_spread: wide wingspan >= 32px AND both hands above shoulder height
    applyWeaponActionClipPlayback(rig, 'astral_orb', 'heresy_crit', ASTRAL_ORB_HERESY_HIT4_ABS_MS + 20, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
    const sf = rig.getSolvedFrame();
    const fShY = sf.floorY + sf.frontArmLocal.shoulderY;
    const bShY = sf.floorY + sf.backArmLocal.shoulderY;
    expect(Math.abs(sf.sockets.hand_off.x - sf.sockets.hand_main.x)).toBeGreaterThanOrEqual(32);
    expect(sf.sockets.hand_main.y, 'main hand raised above shoulder').toBeLessThan(fShY - 2.5);
    expect(sf.sockets.hand_off.y, 'off hand raised above shoulder').toBeLessThan(bShY - 4.0);
  }, 25_000);

  it('proves real Event Horizon pixel rotation delta, 0 flat-cut vertical bottom spike, 0 sub-floor/ceiling/void-washout, and live envLightSnuff 500ms silence -> 1.35x reignite', () => {
    const bgHex = '#0b0a12';
    const bgAbgr = hexToAbgr(bgHex);

    for (const preset of ['desktop', 'portrait'] as const) {
      const safeCeil = getSafeCeilingY(preset);
      const compA = new DualBufferCompositor({ preset, createCanvas: null });
      const compB = new DualBufferCompositor({ preset, createCanvas: null });
      const plan = computeAstralOrbHeresySingularityPlan({
        archetype: 'Humanoid', lanePreset: preset,
        attackerHomeX: preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X,
        defenderHomeX: preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X,
        defHurtboxCenterY: 188,
      });
      expect(ARENA_FLOOR_Y - plan.singY, `${preset} elevated above stone`).toBeGreaterThanOrEqual(preset === 'portrait' ? 28 : 34);

      const baseFx: AstralOrbHeresyFxVisual = {
        active: true, heroWakeX: preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X, heroWakeIntensity: 1,
        orbs: [],
        singularity: { active: true, x: plan.singX, y: plan.singY, radiusPx: plan.maxRadiusPx, spinRad: 1.0, inhaleProgress: 0.8, compressProgress: 0.35, pinpointProgress: 0, glintProgress: 0, safeCeilingY: safeCeil },
        supernova: { active: false, x: plan.singX, y: plan.singY, progress: 0, radiusScale: preset === 'portrait' ? 0.84 : 1, safeCeilingY: safeCeil },
        tier: 'heresy', simTimeMs: 2700, seed: 0xe710,
      };
      compA.clear(bgHex);
      renderAstralOrbHeresyFx(compA, baseFx, 0, 0);
      compB.clear(bgHex);
      renderAstralOrbHeresyFx(compB, { ...baseFx, singularity: { ...baseFx.singularity, spinRad: 1.65 }, simTimeMs: 2760 }, 0, 0);
      let rotatedPixels = 0;
      for (let i = 0; i < compA.colorPixels.length; i += 1) {
        if (compA.colorPixels[i] !== compB.colorPixels[i]) rotatedPixels += 1;
      }
      expect(rotatedPixels, `${preset} Event Horizon visibly rotates`).toBeGreaterThan(220);
      expect(countSubFloorPixels(compA, bgAbgr), `${preset} singularity sub-floor`).toEqual({ color: 0, light: 0 });
      expect(countAboveCeilingPixels(compA, bgAbgr, safeCeil), `${preset} singularity ceiling`).toBe(0);
      const cxPx = toPx(plan.singX) - compA.bufferOriginX;
      const cyPx = toPx(plan.singY) - compA.bufferOriginY;
      expect(compA.colorPixels[cyPx * compA.width + cxPx], `${preset} singularity void core`).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
      expect(compA.lightPixels[cyPx * compA.width + cxPx], `${preset} singularity 0 void washout`).toBe(0);

      // Compact dead-air pinpoint check (no giant rigid cross!)
      compA.clear(bgHex);
      renderAstralOrbHeresyFx(compA, { ...baseFx, singularity: { ...baseFx.singularity, radiusPx: 2.5, pinpointProgress: 0.5, glintProgress: 0.5 } }, 0, 0);
      expect(countSubFloorPixels(compA, bgAbgr), `${preset} pinpoint sub-floor`).toEqual({ color: 0, light: 0 });
      expect(compA.colorPixels[cyPx * compA.width + cxPx + 24], `${preset} pinpoint compact, not giant cross`).toBe(bgAbgr);

      // Smooth concave Supernova check: 0 sub-floor, 0 ceiling, 0 void washout, 0 flat-cut bottom vertical spike on floor at cx
      const supFx: AstralOrbHeresyFxVisual = {
        ...baseFx,
        singularity: { ...baseFx.singularity, active: false },
        supernova: { active: true, x: plan.singX, y: plan.singY, progress: 0.22, radiusScale: preset === 'portrait' ? 0.84 : 1, safeCeilingY: safeCeil },
      };
      compA.clear(bgHex);
      renderAstralOrbHeresyFx(compA, supFx, 0, 0);
      expect(countSubFloorPixels(compA, bgAbgr), `${preset} supernova sub-floor`).toEqual({ color: 0, light: 0 });
      expect(countAboveCeilingPixels(compA, bgAbgr, safeCeil), `${preset} supernova ceiling`).toBe(0);
      expect(compA.colorPixels[cyPx * compA.width + cxPx], `${preset} supernova void core`).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
      expect(compA.lightPixels[cyPx * compA.width + cxPx], `${preset} supernova 0 void washout`).toBe(0);
      expect(compA.countLitPixels(), `${preset} supernova outer rim light`).toBeGreaterThan(80);
      const floorRow = INTERNAL_FLOOR_Y - compA.bufferOriginY;
      let bottomCenterBarWidth = 0;
      for (let dx = -6; dx <= 6; dx += 1) {
        if ((compA.colorPixels[(floorRow - 3) * compA.width + cxPx + dx] ?? 0) !== bgAbgr) bottomCenterBarWidth += 1;
      }
      expect(bottomCenterBarWidth, `${preset} no flat-cut bottom vertical spike slamming into floor`).toBeLessThan(6);
    }

    const biome = BIOMES[0]!;
    const cam = createNeutralCameraSnapshot();
    const compNormal = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    drawParallaxArenaBackdrop(compNormal, biome, false, cam);
    const sampleIdx = 120 * compNormal.width + 200;
    const normalLuma = (compNormal.colorPixels[sampleIdx]! & 255) + ((compNormal.colorPixels[sampleIdx]! >>> 8) & 255);
    const compSnuff = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    drawParallaxArenaBackdrop(compSnuff, biome, false, cam);
    renderEnvLightSnuffBackdropPass(compSnuff, 1.0, 0);
    expect(compSnuff.countLitPixels()).toBe(0);
    expect((compSnuff.colorPixels[sampleIdx]! & 255) + ((compSnuff.colorPixels[sampleIdx]! >>> 8) & 255)).toBeLessThan(normalLuma * 0.55);

    for (let t = ASTRAL_ORB_HERESY_PINPOINT_START_MS; t < ASTRAL_ORB_HERESY_HIT4_ABS_MS; t += 20) {
      expect(sampleAstralOrbHeresyEnvLight(t).envLightSnuff, `500ms silence full dark t=${t}`).toBe(1);
    }
    expect(sampleAstralOrbHeresyEnvLight(ASTRAL_ORB_HERESY_HIT4_ABS_MS + 20).envLightReignite).toBeGreaterThan(0.75);
  });
});

describe('Pass 2B-H10b — 3. Smooth Curved Orbits, Continuous Spiral Merge, Compression & 500ms Silence (5 Skeletons Desktop & Portrait)', () => {
  it('enforces nonzero orbital speed, dual hand trails, >=320ms spiral coalescence, nonlinear compression, >=460ms silence, ascension surge, and skip-bounce across all 5 skeletons', () => {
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

        let peakHeroLiftPx = 0; let sawThreeOrbs = false; let sawDuplicateHandOrb = false;
        let sawDualHandTrails = false; let sawClaspStrain = false; let sawReform = false;
        let minOrbitStep = Infinity; let maxMergeSeamJump = 0;
        let mergeStartR = 0; let mergeEndR = Infinity;
        let compStartR = 0; let compMidR = 0; let compEndR = Infinity;
        let silenceStart = -1; let silenceEnd = -1;
        let sawResistDigIn = false; let minDefXDuringDrag = defHome; let maxDefXDuringBlast = defHome;
        let maxAbsCamX = 0; let totalViols = 0; let supernovaEndActionMs = 0;
        let defenderStillStaggeredPastSupernova = false; let maxPostReformJump = 0;
        let prevOrbHand: { x: number; y: number } | null = null;
        const prevEclipse: ({ x: number; y: number } | null)[] = [null, null, null];

        step(8900, 12, (snap, hitstop) => {
          totalViols += choreo.getPhysicsTelemetry().violations.length;
          maxAbsCamX = Math.max(maxAbsCamX, Math.abs(snap.camera.x));
          const t = snap.actionElapsedMs;
          if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS) peakHeroLiftPx = Math.max(peakHeroLiftPx, snap.attacker.airborneLiftPx);

          const orb = snap.ranged?.astralOrb?.orb;
          if (orb && !orb.hidden && t >= ASTRAL_ORB_HERESY_ORB_RELEASE_MS + 40 && t < ASTRAL_ORB_HERESY_REFORM_START_MS) sawDuplicateHandOrb = true;
          if (orb && !orb.hidden) expect((orb.x - snap.attacker.x) * snap.attacker.facing).toBeGreaterThanOrEqual(ASTRAL_ORB_TORSO_CLEARANCE_PX - 0.5);
          if (snap.ranged?.astralOrb?.reform) sawReform = true;
          if (sawReform && orb && !orb.hidden && prevOrbHand) {
            maxPostReformJump = Math.max(maxPostReformJump, Math.hypot(orb.x - prevOrbHand.x, orb.y - prevOrbHand.y));
          }
          prevOrbHand = orb && !orb.hidden ? { x: orb.x, y: orb.y } : null;

          const hfx = snap.astralOrbHeresy;
          if (hfx && !hitstop) {
            if ((hfx.mainHandTrailCount ?? 0) >= 4 && (hfx.offHandTrailCount ?? 0) >= 4 && (hfx.handTrailAlpha ?? 0) > 0.5) sawDualHandTrails = true;
            if ((hfx.claspStrainIntensity ?? 0) > 0.35) sawClaspStrain = true;
            if (hfx.orbs.length === 3) sawThreeOrbs = true;
            for (const o of hfx.orbs) {
              expect(o.y, `${lanePreset}/${arch} orb ceil`).toBeGreaterThan(safeCeil);
              expect(o.y, `${lanePreset}/${arch} orb floor`).toBeLessThan(ARENA_FLOOR_Y);
              const prev = prevEclipse[o.index];
              if (prev && t > ASTRAL_ORB_HERESY_ORB_RELEASE_MS + 24 && t < ASTRAL_ORB_HERESY_SINGULARITY_START_MS) {
                minOrbitStep = Math.min(minOrbitStep, Math.hypot(o.x - prev.x, o.y - prev.y));
              }
              if (prev && t >= ASTRAL_ORB_HERESY_SINGULARITY_START_MS && t <= ASTRAL_ORB_HERESY_SINGULARITY_START_MS + 24) {
                maxMergeSeamJump = Math.max(maxMergeSeamJump, Math.hypot(o.x - prev.x, o.y - prev.y));
              }
              if (t >= ASTRAL_ORB_HERESY_SINGULARITY_START_MS && t < ASTRAL_ORB_HERESY_MERGE_END_MS) {
                const r = Math.hypot(o.x - hfx.singularity.x, o.y - hfx.singularity.y);
                if (o.index === 2) { if (mergeStartR === 0) mergeStartR = r; mergeEndR = Math.min(mergeEndR, r); }
              }
              prevEclipse[o.index] = { x: o.x, y: o.y };
            }
            if (hfx.singularity.active) {
              if (t >= ASTRAL_ORB_HERESY_COMPRESS_START_MS && t < ASTRAL_ORB_HERESY_COMPRESS_START_MS + 60) compStartR = Math.max(compStartR, hfx.singularity.radiusPx);
              if (t >= ASTRAL_ORB_HERESY_COMPRESS_START_MS + 540 && t < ASTRAL_ORB_HERESY_COMPRESS_START_MS + 620) compMidR = hfx.singularity.radiusPx;
              if (t >= ASTRAL_ORB_HERESY_DRAG_END_MS - 40 && t < ASTRAL_ORB_HERESY_PINPOINT_START_MS + 40) compEndR = Math.min(compEndR, hfx.singularity.radiusPx);
              if (hfx.singularity.pinpointProgress > 0 && (snap.envLightSnuff ?? 0) >= 0.99) {
                if (silenceStart < 0) silenceStart = t;
                silenceEnd = t;
              }
            }
            if (hfx.supernova.active) supernovaEndActionMs = Math.max(supernovaEndActionMs, t);
          }

          if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'resist_dig_in') {
            sawResistDigIn = true;
            expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
            expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          }
          if (t >= ASTRAL_ORB_HERESY_DRAG_START_MS && t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS) minDefXDuringDrag = Math.min(minDefXDuringDrag, snap.defender.x);
          if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS) {
            maxDefXDuringBlast = Math.max(maxDefXDuringBlast, snap.defender.x);
            if (t >= ASTRAL_ORB_HERESY_HIT4_ABS_MS + ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS + 40 &&
                t <= ASTRAL_ORB_HERESY_HIT4_ABS_MS + ASTRAL_ORB_HERESY_SUPERNOVA_DURATION_MS + 220 &&
                snap.defender.x > defHome + 2) defenderStillStaggeredPastSupernova = true;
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
        expect(peakHeroLiftPx, `${lanePreset}/${arch} Hit-4 ascension surge`).toBeGreaterThanOrEqual(ASTRAL_ORB_HERESY_LEVITATE_PX + 3.0);
        expect(endSnap.attacker.airborneLiftPx, `${lanePreset}/${arch} touched down`).toBe(0);
        expect(endSnap.attacker.x, `${lanePreset}/${arch} hero home`).toBeCloseTo(heroHome, 1);
        expect(sawThreeOrbs, `${lanePreset}/${arch} 3 orbs`).toBe(true);
        expect(sawDualHandTrails, `${lanePreset}/${arch} dual hand trails`).toBe(true);
        expect(sawClaspStrain, `${lanePreset}/${arch} palm strain sparks`).toBe(true);
        expect(minOrbitStep, `${lanePreset}/${arch} zero parked frames`).toBeGreaterThan(0.15);
        expect(maxMergeSeamJump, `${lanePreset}/${arch} zero 1-frame spiral snap`).toBeLessThan(20);
        expect(mergeStartR, `${lanePreset}/${arch} spiral starts wide`).toBeGreaterThan(25);
        expect(mergeEndR, `${lanePreset}/${arch} spiral converges to core`).toBeLessThan(6);
        expect(compStartR, `${lanePreset}/${arch} full event horizon`).toBeGreaterThan(15);
        expect(compMidR, `${lanePreset}/${arch} progressive shrink`).toBeLessThan(compStartR - 1.5);
        expect(compEndR, `${lanePreset}/${arch} collapses to pinpoint`).toBeLessThanOrEqual(4.0);
        expect(silenceEnd - silenceStart, `${lanePreset}/${arch} >= 460ms dead-air silence`).toBeGreaterThanOrEqual(460);
        expect(sawDuplicateHandOrb, `${lanePreset}/${arch} 0 duplicate hand orb`).toBe(false);
        expect(sawReform, `${lanePreset}/${arch} 240ms Cosmic Reform`).toBe(true);
        expect(maxPostReformJump, `${lanePreset}/${arch} < 0.5px post-reform handoff`).toBeLessThan(0.5);
        expect(sawResistDigIn, `${lanePreset}/${arch} resist_dig_in`).toBe(true);
        expect(endSnap.envLightSnuff).toBe(0);
        expect(endSnap.envLightReignite).toBe(0);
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
      }
    }
  }, 35_000);
});

describe('Pass 2B-H10b — 4. Undodgeable Parity, #3fd2e8 MAGIC Flash, [L] Lethal Supine & [S] Surrender Settle', () => {
  it('enforces undodgeable Heresy vs dodgeable Standard Crit, untinted #3fd2e8 MAGIC flash, [L] dead-flat supine stop, and pendingSurrender settle', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);

    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', forceDodge: true, targetHp: 900, targetMaxHp: 900 });
    let sawMagicCyanFlash = false; let maxDodgeGhosts = 0;
    step(8900, 12, (snap) => {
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
    step(8900, 12, (snap) => {
      if (snap.deathBeat === 'flat' && lethalStopX === 0) lethalStopX = snap.defender.x;
    });
    const lethalSnap = choreo.getSnapshot();
    expect(lethalSnap.deathBeat).toBe('flat');
    expect(lethalSnap.defender.frame.collapseOrientation).toBe('supine');
    expect(lethalSnap.defender.x).toBeGreaterThan(DESKTOP_ENEMY_X + 25);
    expect(Math.abs(lethalSnap.defender.x - lethalStopX)).toBeLessThanOrEqual(1.0);

    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 900, targetMaxHp: 900 });
    step(3200, 12);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    let surrenderedTooEarly = false;
    step(7000, 12, (snap) => {
      if (snap.surrenderRunning && (snap.attacker.airborneLiftPx > 0.1 || snap.actionElapsedMs < ASTRAL_ORB_HERESY_TOUCHDOWN_MS)) {
        if (snap.actionRunning) surrenderedTooEarly = true;
      }
    });
    expect(surrenderedTooEarly).toBe(false);
    expect(choreo.getSnapshot().surrenderRunning || choreo.getSnapshot().surrenderHeld).toBe(true);
    expect(ASTRAL_ORB_HERESY_REFORM_END_MS - ASTRAL_ORB_HERESY_REFORM_START_MS).toBe(240);
  });
});

describe('Pass 2B-H10b — 5. Standard Astral Orb Post-Reform Zero-Displacement & Shard-3 Curved Diamond Dive Regression', () => {
  it('enforces <0.5px post-reform handoff displacement on Normal/Graze/Whiff/Crit and curved Shard-3 diamond dive blooming into bottom-up ray (VIOL 0 at 4ms)', () => {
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

    for (const verdict of ['Normal', 'Graze', 'Whiff', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid' });
      const step = createStepper(clock, choreo);
      step(120, 12);
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });
      let sawReform = false; let prevOrb: { x: number; y: number } | null = null; let maxJump = 0;
      step(verdict === 'Crit' ? 5800 : 1900, 8, (snap) => {
        const os = snap.ranged?.astralOrb;
        if (!os) return;
        if (os.reform) sawReform = true;
        if (sawReform && os.orb && !os.orb.hidden && prevOrb) {
          maxJump = Math.max(maxJump, Math.hypot(os.orb.x - prevOrb.x, os.orb.y - prevOrb.y));
        }
        prevOrb = os.orb && !os.orb.hidden ? { x: os.orb.x, y: os.orb.y } : null;
      });
      expect(sawReform, `${verdict} reform`).toBe(true);
      expect(maxJump, `${verdict} <0.5px post-reform displacement`).toBeLessThan(0.5);
    }

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'Humanoid', lanePreset });
      const step = createStepper(clock, choreo);
      const script = choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });

      let hit1MaxY = -Infinity; let hit2MinY = Infinity;
      let sawFloorWell = false; let sawRisingRay = false;
      let sawDuplicateHandOrb = false; let sawBodyPassThrough = false;
      const shard3Pts: { x: number; y: number }[] = [];
      const safeCeil = getSafeCeilingY(lanePreset);

      step(5900, 10, (snap) => {
        const orbScene = snap.ranged?.astralOrb;
        if (!orbScene) return;
        for (const sh of orbScene.critShards) {
          expect(sh.y, `${lanePreset} shard ceil`).toBeGreaterThan(safeCeil);
          expect(sh.y, `${lanePreset} shard floor`).toBeLessThan(ARENA_FLOOR_Y);
          if (sh.diving && sh.shardIndex === 0) hit1MaxY = Math.max(hit1MaxY, sh.y);
          if (sh.diving && sh.shardIndex === 1) hit2MinY = Math.min(hit2MinY, sh.y);
          if (sh.diving && sh.shardIndex === 2) shard3Pts.push({ x: sh.x, y: sh.y });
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
      expect(shard3Pts.length, `${lanePreset} Shard-3 diamond dive samples`).toBeGreaterThanOrEqual(12);
      const pA = shard3Pts[0]!; const pB = shard3Pts[shard3Pts.length - 1]!;
      const chordLen = Math.max(1, Math.hypot(pB.x - pA.x, pB.y - pA.y));
      let maxCurvatureOffset = 0;
      for (const pt of shard3Pts) {
        const d = Math.abs((pB.y - pA.y) * pt.x - (pB.x - pA.x) * pt.y + pB.x * pA.y - pB.y * pA.x) / chordLen;
        if (d > maxCurvatureOffset) maxCurvatureOffset = d;
      }
      expect(maxCurvatureOffset, `${lanePreset} Shard-3 curved non-linear dive arc`).toBeGreaterThan(3.0);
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
