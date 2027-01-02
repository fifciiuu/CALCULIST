import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { GAUNTLETS_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  GAUNTLETS_HERESY_APEX_LIFT_PX,
  GAUNTLETS_HERESY_CRATER_DURATION_MS,
  GAUNTLETS_HERESY_CRATER_HOLD_MS,
  GAUNTLETS_HERESY_CRATER_RISE_MS,
  computeGauntletsHeresyOverheadPlan,
  resolveActionScriptAndClip,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { GAUNTLETS_CRIT_CLIP } from '../src/presentation/render/clips/gauntlets_clips.ts';
import {
  GAUNTLETS_HERESY_BACKHOP_START_MS,
  GAUNTLETS_HERESY_COMPRESS_END_MS,
  GAUNTLETS_HERESY_CRIT_CLIP,
  GAUNTLETS_HERESY_DURATION_MS,
  GAUNTLETS_HERESY_GLINT_END_MS,
  GAUNTLETS_HERESY_GLINT_START_MS,
  GAUNTLETS_HERESY_HIT4_ABS_MS,
  GAUNTLETS_HERESY_HIT5_ABS_MS,
  GAUNTLETS_HERESY_LAND_MS,
  GAUNTLETS_HERESY_PREFIX_END_MS,
  GAUNTLETS_HERESY_WARP_DURATION_MS,
  GAUNTLETS_HERESY_WARP_END_MS,
  GAUNTLETS_HERESY_WARP_MID_MS,
  GAUNTLETS_HERESY_WARP_START_MS,
} from '../src/presentation/render/clips/gauntlets_heresy_clip.ts';
import {
  SPEAR_HERESY_HIT4_ABS_MS,
  SPEAR_HERESY_RECALL_END_MS,
  SPEAR_HERESY_RECALL_MID_MS,
  SPEAR_HERESY_THROW_RELEASE_MS,
} from '../src/presentation/render/clips/spear_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { renderGauntletsHeresyFx } from '../src/presentation/render/gauntlets_heresy_fx.ts';
import { ECLIPSE_WARP_CROSSUP_MS, renderEclipseWarpStrips } from '../src/presentation/render/heresy_warp.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';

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

describe('Pass 2B-H5 — 1. Registration, Universal Prefix Law & Ranged 2B-H6..H10 Fallback', () => {
  it('registers gauntlets_heresy_crit (5 hits 0.10/0.12/0.12/0.22/0.44, ~4.4-4.8s real) matching gauntlets_crit Hits 1-4 verbatim and keeps Ranged 2B-H6..H10 in fallback', () => {
    expect(WEAPON_ACTION_REGISTRY.get('gauntlets_heresy_crit')).toBe(GAUNTLETS_HERESY_CRIT);
    expect(getWeaponById('gauntlets').heresyCritScript).toBe(GAUNTLETS_HERESY_CRIT);
    expect(validateActionScript(GAUNTLETS_HERESY_CRIT).valid).toBe(true);

    const std = getWeaponById('gauntlets').critScript;
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.18, 0.18, 0.24, 0.4]);
    expect(GAUNTLETS_HERESY_CRIT.windupMs).toBe(std.windupMs);
    expect(GAUNTLETS_HERESY_CRIT.dashMs).toBe(std.dashMs);
    expect(GAUNTLETS_HERESY_CRIT.hits).toHaveLength(5);
    expect(GAUNTLETS_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.1, 0.12, 0.12, 0.22, 0.44]);
    expect(Math.abs(GAUNTLETS_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 4; i += 1) {
      expect(GAUNTLETS_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} rel t`).toBe(std.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(GAUNTLETS_HERESY_CRIT, i), `Hit ${i + 1} abs t`).toBe(getHitAbsoluteTimeMs(std, i));
    }
    expect(getHitAbsoluteTimeMs(GAUNTLETS_HERESY_CRIT, 3)).toBe(GAUNTLETS_HERESY_HIT4_ABS_MS);
    expect(getHitAbsoluteTimeMs(GAUNTLETS_HERESY_CRIT, 4)).toBe(GAUNTLETS_HERESY_HIT5_ABS_MS);
    expect(GAUNTLETS_HERESY_CRIT.hits[4]!.freezeMs).toBe(260);
    expect(GAUNTLETS_HERESY_WARP_DURATION_MS).toBe(ECLIPSE_WARP_CROSSUP_MS);

    const simMs = getActionTotalDurationMs(GAUNTLETS_HERESY_CRIT);
    const freezeMs = GAUNTLETS_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(GAUNTLETS_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(4400);
    expect(realMs).toBeLessThanOrEqual(4800);

    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('gauntlets', 'heresy_crit')).toBe(GAUNTLETS_HERESY_CRIT_CLIP);
    expect(GAUNTLETS_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(GAUNTLETS_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= GAUNTLETS_HERESY_PREFIX_END_MS)).toEqual(
      GAUNTLETS_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= GAUNTLETS_HERESY_PREFIX_END_MS),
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

describe('Pass 2B-H5 — 2. Full 4ms VIOL 0 Sweep, Clasped Fists, Safe Ceiling & 0 Sub-Floor / Void-Washout', () => {
  it('enforces VIOL 0 at 4ms across aim angles, clasped overhead fists <= 2px apart, 0 sub-floor pixels, and unwashed void core', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X + 180, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const aimRad of [0, -0.15, -0.34, 0.08]) {
      for (let t = 0; t <= GAUNTLETS_HERESY_DURATION_MS; t += 4) {
        const viols: AnatomyViolation[] = [];
        const res = applyWeaponActionClipPlayback(
          rig, 'gauntlets', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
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
        if (aimRad === 0 && t >= GAUNTLETS_HERESY_WARP_END_MS && t <= GAUNTLETS_HERESY_HIT5_ABS_MS) {
          const claspDist = Math.hypot(hm.x - ho.x, hm.y - ho.y);
          expect(claspDist, `t=${t}ms clasped fists gap`).toBeLessThanOrEqual(2.2);
          if (t <= 2110) {
            expect(hm.y, `t=${t}ms overhead clasp above head`).toBeLessThan(frame.sockets.head.y);
          }
        }
      }
    }

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const defX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      comp.clear(bgHex);
      renderGauntletsHeresyFx(comp, {
        active: true, pillarActive: true, pillarX: defX, pillarTopY: 118, pillarBottomY: ARENA_FLOOR_Y,
        pillarProgress: 0.12, pillarHalfWidthPx: 11, craterActive: true, craterX: defX, craterFloorY: ARENA_FLOOR_Y,
        craterProgress: 0.18, craterRadiusScale: 1.25, tier: 'arch_heresy', simTimeMs: 2240, seed: 0x9a55,
      });
      expect(countSubFloorPixels(comp, bgAbgr), `${preset} pillar+crater sub-floor`).toEqual({ color: 0, light: 0 });
      expect(comp.countLitPixels(), `${preset} outer crimson rim bloom`).toBeGreaterThan(40);
      const centerLx = toPx(defX) - comp.bufferOriginX;
      const midLy = toPx(168) - comp.bufferOriginY;
      expect(comp.lightPixels[midLy * comp.width + centerLx], `${preset} 0 void-core light washout`).toBe(0);
    }
  });

  it('renders 100% intact airborne Hero silhouette (raised fists, head, torso, and legs) with 0 scratch/top clipping post-warp on Desktop & Portrait across all 5 skeletons', () => {
    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const countNonBgBox = (comp: DualBufferCompositor, wx: number, wy: number, halfPx = 7): number => {
      const cx = toPx(wx) - comp.bufferOriginX;
      const cy = toPx(wy) - comp.bufferOriginY;
      let count = 0;
      for (let y = Math.max(0, cy - halfPx); y <= Math.min(comp.height - 1, cy + halfPx); y += 1) {
        const row = y * comp.width;
        for (let x = Math.max(0, cx - halfPx); x <= Math.min(comp.width - 1, cx + halfPx); x += 1) {
          if ((comp.colorPixels[row + x] ?? bgAbgr) !== bgAbgr) count += 1;
        }
      }
      return count;
    };

    for (const preset of ['desktop', 'portrait'] as const) {
      const safeCeil = getSafeCeilingY(preset);
      const topBarPx = preset === 'portrait' ? 32 : 40;
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const plan = computeGauntletsHeresyOverheadPlan({
          attackerArchetype: 'Humanoid', defenderArchetype: arch,
          attackerHomeX: preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X,
          dashX: (preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X) - 30,
          defenderHomeX: preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X,
          lanePreset: preset,
        });
        const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: plan.heroOverheadX, floorY: ARENA_FLOOR_Y, facing: 1 });
        rig.setAirborneLiftPx(plan.heroOverheadLiftPx);
        rig.setLegOverride({ phase: 'air_tuck', phaseProgress: 0.52 });
        applyWeaponActionClipPlayback(rig, 'gauntlets', 'heresy_crit', 2020, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY);
        const frame = rig.getSolvedFrame();
        const s = frame.sockets;
        expect(s.head.y, `${preset}/${arch} head below safeCeiling`).toBeGreaterThanOrEqual(safeCeil);
        expect(s.hand_main.y, `${preset}/${arch} fist below safeCeiling`).toBeGreaterThanOrEqual(safeCeil);

        for (const alpha of [1, 0.5] as const) {
          const comp = new DualBufferCompositor({ preset, createCanvas: null });
          comp.clear(bgHex);
          rig.render(comp, { biomeRimHex: '#a3b3cc', renderAlpha: alpha });
          const headPx = countNonBgBox(comp, s.head.x, s.head.y, 7);
          const torsoPx = countNonBgBox(comp, s.torso.x, s.torso.y, 8);
          const fistPx = countNonBgBox(comp, s.hand_main.x, s.hand_main.y, 6);
          const legPx = countNonBgBox(comp, frame.rootX + frame.frontLegLocal.kneeX, frame.floorY + frame.frontLegLocal.kneeY, 7);
          expect(headPx, `${preset}/${arch} alpha=${alpha} head pixels`).toBeGreaterThan(20);
          expect(torsoPx, `${preset}/${arch} alpha=${alpha} torso pixels`).toBeGreaterThan(30);
          expect(fistPx, `${preset}/${arch} alpha=${alpha} raised fist pixels`).toBeGreaterThan(10);
          expect(legPx, `${preset}/${arch} alpha=${alpha} tucked leg pixels`).toBeGreaterThan(16);
          let clippedAtTopBar = 0;
          for (let x = 0; x < comp.width; x += 1) {
            if ((comp.colorPixels[topBarPx * comp.width + x] ?? bgAbgr) !== bgAbgr) clippedAtTopBar += 1;
          }
          expect(clippedAtTopBar, `${preset}/${arch} alpha=${alpha} 0 top cinema-bar clip`).toBe(0);
        }
      }
    }
  });
});

describe('Pass 2B-H5 — 3. Apex Spike Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes extra-high launch, safe-ceiling overhead warp, meteor spike crater & coiled back-hop on ${preset}`, () => {
      const homeHeroX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const homeEnemyX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const safeCeil = getSafeCeilingY(preset);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const plan = computeGauntletsHeresyOverheadPlan({
          attackerArchetype: 'Humanoid', defenderArchetype: arch,
          attackerHomeX: homeHeroX, dashX: homeEnemyX - 30, defenderHomeX: homeEnemyX, lanePreset: preset,
        });
        expect(plan.safeCeilingY).toBe(safeCeil);
        if (arch === 'Humanoid') expect(plan.defenderApexLiftPx).toBeGreaterThanOrEqual(preset === 'portrait' ? 42 : 50);
        if (arch === 'HeavyBrute') {
          expect(plan.defenderApexLiftPx).toBeGreaterThanOrEqual(preset === 'portrait' ? 28 : 32);
          expect(plan.defenderApexLiftPx).toBeLessThanOrEqual(preset === 'portrait' ? 32 : 38);
        }
        if (arch === 'ColossalPinnacle') expect(plan.defenderApexLiftPx).toBe(0);
        expect(plan.heroOverheadLiftPx).toBeGreaterThanOrEqual(preset === 'portrait' ? 84 : 92);

        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: arch, lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

        let peakDefLift = 0;
        let sawMidWarpZeroAlpha = false;
        let sawOverheadAboveTarget = false;
        let sawOverheadGlint = false;
        let sawLookUpBrace = false;
        let sawSilverDomeOrGhosts = false;
        let sawPillarOnHit5 = false;
        let sawCraterActive = false;
        let craterCleared = false;
        let sawHeroCraterLanded = false;
        let sawHeroBackHopLift = false;
        let sawBackwardFlip = false;
        let craterFlatStartMs = -1;
        let craterFlatEndMs = -1;
        let defFlatAtBackhopStart = false;
        let maxDefDriftX = 0;
        let minHeroTopY = Infinity;
        let minDefTopY = Infinity;

        step(5200, 8, (snap) => {
          if (!snap.actionRunning) return;
          const t = snap.actionElapsedMs;
          const atkSpec = ARCHETYPE_SPECS[snap.attacker.archetypeId];
          const defSpec = ARCHETYPE_SPECS[snap.defender.archetypeId];
          const atkTopY = Math.min(snap.attacker.frame.sockets.head.y - atkSpec.headRyPx - atkSpec.crownExtraPx, snap.attacker.frame.sockets.hand_main.y - 4);
          const defTopY = snap.defender.frame.sockets.head.y - defSpec.headRyPx - defSpec.crownExtraPx;
          if ((snap.attacker.renderAlpha ?? 1) > 0.5 && atkTopY < minHeroTopY) minHeroTopY = atkTopY;
          if (defTopY < minDefTopY) minDefTopY = defTopY;

          maxDefDriftX = Math.max(maxDefDriftX, Math.abs(snap.defender.x - homeEnemyX));
          if (snap.attacker.facing !== 1) sawBackwardFlip = true;
          if (t >= GAUNTLETS_HERESY_HIT4_ABS_MS && t < GAUNTLETS_HERESY_HIT5_ABS_MS) {
            if (snap.defender.airborneLiftPx > peakDefLift) peakDefLift = snap.defender.airborneLiftPx;
          }
          if (t >= GAUNTLETS_HERESY_WARP_START_MS + 55 && t <= GAUNTLETS_HERESY_WARP_END_MS - 55) {
            if ((snap.attacker.renderAlpha ?? 1) === 0 && snap.eclipseWarp?.active && !snap.eclipseWarp.threadVisible) {
              sawMidWarpZeroAlpha = true;
            }
          }
          if (t >= GAUNTLETS_HERESY_WARP_END_MS + 16 && t < GAUNTLETS_HERESY_HIT5_ABS_MS - 12) {
            if (snap.attacker.frame.sockets.head.y < snap.defender.frame.sockets.head.y && snap.attacker.airborneLiftPx > 35) {
              sawOverheadAboveTarget = true;
            }
            if (snap.activeDefenderCue?.kind === 'shield_eyes_brace') {
              sawLookUpBrace = true;
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) sawSilverDomeOrGhosts = true;
            }
          }
          if (t >= GAUNTLETS_HERESY_GLINT_START_MS + 24 && t <= GAUNTLETS_HERESY_GLINT_END_MS - 24) {
            if (snap.activeGlint !== null) sawOverheadGlint = true;
          }
          if (t >= GAUNTLETS_HERESY_HIT5_ABS_MS && t <= GAUNTLETS_HERESY_HIT5_ABS_MS + 120) {
            if (snap.gauntletsHeresy?.active && snap.gauntletsHeresy.pillarActive) sawPillarOnHit5 = true;
          }
          if (snap.gauntletsHeresy?.craterActive) sawCraterActive = true;
          if (sawCraterActive && t >= GAUNTLETS_HERESY_HIT5_ABS_MS + GAUNTLETS_HERESY_CRATER_DURATION_MS + 200 && !snap.gauntletsHeresy?.craterActive) {
            craterCleared = true;
          }
          if (t >= GAUNTLETS_HERESY_LAND_MS + 20 && t <= GAUNTLETS_HERESY_COMPRESS_END_MS) {
            if (snap.attacker.airborneLiftPx === 0) sawHeroCraterLanded = true;
          }
          const downThresh = arch === 'ColossalPinnacle' ? 0.2 : arch === 'HeavyBrute' ? 0.5 : 0.85;
          if (t > GAUNTLETS_HERESY_HIT5_ABS_MS + 40 && snap.defender.airborneLiftPx === 0 && snap.defender.collapseProgress >= downThresh) {
            if (craterFlatStartMs < 0) craterFlatStartMs = t;
            craterFlatEndMs = t;
            if (t >= GAUNTLETS_HERESY_BACKHOP_START_MS) defFlatAtBackhopStart = true;
          }
          if (t >= GAUNTLETS_HERESY_BACKHOP_START_MS + 120 && t <= GAUNTLETS_HERESY_DURATION_MS - 120) {
            if (snap.attacker.airborneLiftPx > 3) sawHeroBackHopLift = true;
          }
        });

        const endSnap = choreo.getSnapshot();
        expect(GAUNTLETS_HERESY_CRATER_HOLD_MS).toBeGreaterThanOrEqual(580);
        expect(GAUNTLETS_HERESY_CRATER_RISE_MS).toBeGreaterThanOrEqual(360);
        expect(craterFlatEndMs - craterFlatStartMs, `${preset}/${arch} weighty crater dwell >= 540ms`).toBeGreaterThanOrEqual(540);
        expect(defFlatAtBackhopStart, `${preset}/${arch} defender still flat when Hero starts back-hop`).toBe(true);
        expect(minHeroTopY, `${preset}/${arch} Hero strictly below safeCeilingY`).toBeGreaterThanOrEqual(safeCeil);
        expect(minDefTopY, `${preset}/${arch} Defender strictly below safeCeilingY`).toBeGreaterThanOrEqual(safeCeil);
        expect(maxDefDriftX, `${preset}/${arch} 0 horizontal knockback`).toBeLessThanOrEqual(0.5);
        if (arch === 'Humanoid') expect(peakDefLift, `${preset}/Humanoid extra-high`).toBeGreaterThanOrEqual(preset === 'portrait' ? 42 : 50);
        if (arch === 'HeavyBrute') expect(peakDefLift, `${preset}/HeavyBrute`).toBeGreaterThanOrEqual(preset === 'portrait' ? 28 : 32);
        if (arch === 'ColossalPinnacle') expect(peakDefLift, `${preset}/ColossalPinnacle grounded`).toBe(0);
        expect(sawMidWarpZeroAlpha, `${preset}/${arch} mid-warp alpha === 0 & 0 connecting line`).toBe(true);
        expect(sawOverheadAboveTarget, `${preset}/${arch} heroY < defenderY overhead`).toBe(true);
        expect(sawOverheadGlint, `${preset}/${arch} clasped overhead glint`).toBe(true);
        expect(sawLookUpBrace, `${preset}/${arch} upward shield_eyes_brace`).toBe(true);
        expect(sawSilverDomeOrGhosts, `${preset}/${arch} 0 silver dome/ghosts`).toBe(false);
        expect(sawPillarOnHit5, `${preset}/${arch} downward shock-pillar on Hit 5`).toBe(true);
        expect(sawCraterActive, `${preset}/${arch} crater fissure ring`).toBe(true);
        expect(craterCleared, `${preset}/${arch} crater clears cleanly within 600ms`).toBe(true);
        expect(sawHeroCraterLanded, `${preset}/${arch} Hero crater-side landing lift === 0`).toBe(true);
        expect(sawHeroBackHopLift, `${preset}/${arch} Hero coiled back-hop`).toBe(true);
        expect(sawBackwardFlip, `${preset}/${arch} 0 sprite flip`).toBe(false);
        expect(endSnap.attacker.x, `${preset}/${arch} Hero returned home`).toBeCloseTo(homeHeroX, 1);
        expect(endSnap.attacker.facing, `${preset}/${arch} Hero facing +1`).toBe(1);
        expect(endSnap.defender.airborneLiftPx, `${preset}/${arch} Defender grounded`).toBe(0);
        expect(endSnap.defender.collapseProgress, `${preset}/${arch} Defender back in idle`).toBe(0);
        expect(endSnap.triggeredGates).toHaveLength(5);
      }
    }, 15_000);
  }

  it('renders 0 connecting-line pixels between ground origin and mid-air overhead destination during 160ms eclipse_warp_strips', () => {
    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(bgHex);
    renderEclipseWarpStrips(comp, {
      active: true, kind: 'crossup', phase: 'stretch_pinch', progress: 0.44, elapsedMs: 70,
      durationMs: ECLIPSE_WARP_CROSSUP_MS, originX: 295, originY: ARENA_FLOOR_Y, destX: 355, destY: ARENA_FLOOR_Y - 74,
      bodyWidthPx: 18, bodyHeightPx: 41, facing: 1, tier: 'heresy', seed: 0x9a07,
      fighterAlpha: 0, isShredded: true, threadVisible: false,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    let destBoxPixels = 0;
    for (let ly = toPx(70); ly <= toPx(135); ly += 1) {
      for (let lx = toPx(335); lx <= toPx(375); lx += 1) {
        if ((comp.colorPixels[ly * comp.width + lx] ?? 0) !== bgAbgr) destBoxPixels += 1;
      }
    }
    expect(destBoxPixels).toBe(0);
    expect(GAUNTLETS_HERESY_APEX_LIFT_PX.Humanoid).toBeGreaterThanOrEqual(52);
    expect(GAUNTLETS_HERESY_WARP_MID_MS).toBe(GAUNTLETS_HERESY_WARP_START_MS + 80);
  });
});

describe('Pass 2B-H5 — 4. Undodgeable Parity, Layer 4 Flash, [L] Lethal Crater Lock, [S] Surrender & Folded Spear Hitstop Fix', () => {
  it('enforces undodgeable Gauntlets Heresy vs dodgeable Standard Crit, Layer 4 #ffffff flash, [L] lethal crater hold-off & [S] pendingSurrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });

    let sawWhiteFlash = false;
    let maxDodgeGhosts = 0;
    step(5200, 8, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
      if (snap.defender.dodgeGhosts.length > maxDodgeGhosts) maxDodgeGhosts = snap.defender.dodgeGhosts.length;
    });
    expect(maxDodgeGhosts).toBe(0);
    expect(choreo.getSnapshot().dodgeStepCount).toBe(0);
    expect(choreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(sawWhiteFlash).toBe(true);

    // [H] OFF Standard gauntlets_crit remains dodgeable across all 4 hits
    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    step(3000, 8);
    expect(choreo.getSnapshot().dodgeStepCount).toBeGreaterThanOrEqual(4);
    expect(choreo.getSnapshot().triggeredGates).toHaveLength(4);
    expect(choreo.getSnapshot().triggeredGates.every((g) => g.dodged)).toBe(true);

    // [L] Lethal: HP=0 on Hit 5, 0 mid-air collapse, locks dead-flat inside crater on ARENA_FLOOR_Y with 0 stand-up snap
    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', forceLethal: true, targetHp: 120, targetMaxHp: 180 });
    let sawHpZeroAirborne = false;
    let collapsedMidAir = false;
    let stoodUpAfterDead = false;
    let deadFlatSeen = false;
    step(5400, 8, (snap) => {
      if (snap.defenderHp === 0 && snap.defender.airborneLiftPx > 2) {
        sawHpZeroAirborne = true;
        if (snap.deathBeat !== 'none' || snap.defender.isFallen) collapsedMidAir = true;
      }
      if (snap.deathBeat === 'flat' && snap.defender.collapseProgress === 1) deadFlatSeen = true;
      else if (deadFlatSeen && snap.defender.collapseProgress < 0.99) stoodUpAfterDead = true;
    });
    const deadSnap = choreo.getSnapshot();
    expect(sawHpZeroAirborne).toBe(true);
    expect(collapsedMidAir).toBe(false);
    expect(deadFlatSeen).toBe(true);
    expect(stoodUpAfterDead).toBe(false);
    expect(deadSnap.defender.airborneLiftPx).toBe(0);
    expect(deadSnap.defender.collapseProgress).toBe(1);

    // [S] pendingSurrender waits cleanly for coiled back-hop home settle
    choreo.setHeresyTier('arch_heresy');
    choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    step(2350, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    step(3600, 8);
    const surrSnap = choreo.getSnapshot();
    expect(surrSnap.actionRunning).toBe(false);
    expect(surrSnap.surrenderRunning).toBe(true);
    expect(surrSnap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);

    // Full compositor render check
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(biome.palette.skyTop);
    renderBattleScene(comp, surrSnap, { biome, pools });
    expect(comp.countLitPixels()).toBeGreaterThan(0);
  });

  it('FOLDED FIX — Spear Heresy Hit-4 javelin stays 100% continuously visible across Hit-4 entry and every tick of the 260ms hitstop freeze', () => {
    for (const stepMs of [8, 16]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
      choreo.setHeresyTier('heresy');
      const step = createStepper(clock, choreo);
      choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let flightFrames = 0;
      let hit4HitstopTicks = 0;
      let invisibleTicks = 0;
      let pinnedPostHitstopTicks = 0;
      let recallHeldFrames = 0;
      let hit4Fired = false;

      step(5200, stepMs, (snap, hitstop) => {
        if (!snap.actionRunning) return;
        const t = snap.actionElapsedMs;
        const fx = snap.spearHeresy;
        if (snap.triggeredGates.length >= 4) hit4Fired = true;

        if (t >= SPEAR_HERESY_THROW_RELEASE_MS && t < SPEAR_HERESY_RECALL_MID_MS) {
          const spearVisible = fx !== null && fx !== undefined && fx.active && fx.mode !== 'none' && fx.shaftOpacity > 0.01;
          if (!spearVisible) invisibleTicks += 1;
          if (t < SPEAR_HERESY_HIT4_ABS_MS) flightFrames += 1;
          else if (hit4Fired && hitstop) {
            hit4HitstopTicks += 1;
            expect(fx?.mode, `stepMs=${stepMs} hitstop tick t=${t}`).toBe('pinned');
            expect(fx?.active, `stepMs=${stepMs} hitstop active`).toBe(true);
            expect(fx?.shaftOpacity, `stepMs=${stepMs} hitstop opacity`).toBe(1);
          } else if (hit4Fired && !hitstop) {
            pinnedPostHitstopTicks += 1;
          }
        } else if (t >= SPEAR_HERESY_RECALL_MID_MS && t <= SPEAR_HERESY_RECALL_END_MS) {
          if (snap.attacker.weaponId === 'spear') recallHeldFrames += 1;
        }
      });

      expect(flightFrames, `stepMs=${stepMs} flight frames`).toBeGreaterThan(20);
      expect(hit4HitstopTicks, `stepMs=${stepMs} 260ms hitstop freeze ticks`).toBeGreaterThanOrEqual(stepMs === 16 ? 14 : 28);
      expect(pinnedPostHitstopTicks, `stepMs=${stepMs} post-hitstop pinned ticks`).toBeGreaterThan(15);
      expect(recallHeldFrames, `stepMs=${stepMs} returned to Hero hand`).toBeGreaterThan(0);
      expect(invisibleTicks, `stepMs=${stepMs} ZERO invisible-spear frames from throw through recall`).toBe(0);
    }
  });
});
