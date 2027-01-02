import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { BOW_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  BOW_HERESY_HIT2_SNAP_DESKTOP_PX,
  BOW_HERESY_HIT2_SNAP_PORTRAIT_PX,
  BOW_HERESY_RAIN_PUSH_DESKTOP_PX,
  BOW_HERESY_RAIN_PUSH_PORTRAIT_PX,
  BOW_HERESY_SKID_TARGET_DESKTOP_PX,
  BOW_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeBowHeresyDefenderSkidPlan,
  computeBowHeresyHoverPlan,
  computeBowHeresyRainWaveSchedule,
  resolveActionScriptAndClip,
  sampleBowHeresyLeapProgress,
  sampleBowHeresyNukeCurve,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { renderBowBattleLayer } from '../src/presentation/render/bow_fx.ts';
import {
  BOW_HERESY_NUKE_ARROW_SCALE,
  BOW_HERESY_RAIN_ARROW_COUNT,
  renderBowHeresyFx,
} from '../src/presentation/render/bow_heresy_fx.ts';
import { BOW_CRIT_CLIP } from '../src/presentation/render/clips/bow_clips.ts';
import {
  BOW_HERESY_CRIT_CLIP,
  BOW_HERESY_DURATION_MS,
  BOW_HERESY_GLINT_END_MS,
  BOW_HERESY_GLINT_START_MS,
  BOW_HERESY_HIT1_ABS_MS,
  BOW_HERESY_HIT2_ABS_MS,
  BOW_HERESY_HIT3_ABS_MS,
  BOW_HERESY_HIT4_ABS_MS,
  BOW_HERESY_HOVER_START_MS,
  BOW_HERESY_LEAP_START_MS,
  BOW_HERESY_NUKE_RELEASE_MS,
  BOW_HERESY_PREFIX_END_MS,
  BOW_HERESY_RAIN_LAST_LAND_MS,
} from '../src/presentation/render/clips/bow_heresy_clip.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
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

function countRegionPixels(comp: DualBufferCompositor, bgAbgr: number, wx0: number, wy0: number, wx1: number, wy1: number): number {
  const x0 = Math.max(0, Math.min(comp.width - 1, toPx(wx0) - comp.bufferOriginX));
  const x1 = Math.max(0, Math.min(comp.width - 1, toPx(wx1) - comp.bufferOriginX));
  const y0 = Math.max(0, Math.min(comp.height - 1, toPx(wy0) - comp.bufferOriginY));
  const y1 = Math.max(0, Math.min(comp.height - 1, toPx(wy1) - comp.bufferOriginY));
  let count = 0;
  for (let py = y0; py <= y1; py += 1) {
    const row = py * comp.width;
    for (let px = x0; px <= x1; px += 1) {
      if ((comp.colorPixels[row + px] ?? bgAbgr) !== bgAbgr) count += 1;
    }
  }
  return count;
}

describe('Pass 2B-H8 — 1. Registration, Universal Prefix Law & Ranged 2B-H9..H10 Fallback', () => {
  it('registers bow_heresy_crit (4 hits 0.10/0.10/0.25/0.55, ~6.8-7.4s real, verbatim prefix) and preserves Daggers/Astral Orb fallback', () => {
    expect(WEAPON_ACTION_REGISTRY.get('bow_heresy_crit')).toBe(BOW_HERESY_CRIT);
    expect(getWeaponById('bow').heresyCritScript).toBe(BOW_HERESY_CRIT);
    expect(validateActionScript(BOW_HERESY_CRIT).valid).toBe(true);
    expect(BOW_HERESY_CRIT.isContinuousRanged).toBe(false);
    expect(BOW_HERESY_CRIT.dashMs).toBe(0);
    expect(BOW_HERESY_CRIT.hits).toHaveLength(4);
    expect(BOW_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.1, 0.1, 0.25, 0.55]);
    expect(Math.abs(BOW_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    const std = getWeaponById('bow').critScript;
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.18, 0.18, 0.64]);
    expect(BOW_HERESY_CRIT.windupMs).toBe(std.windupMs);
    expect(BOW_HERESY_CRIT.hits[0]!.t).toBe(std.hits[0]!.t);
    expect(BOW_HERESY_CRIT.hits[1]!.t).toBe(std.hits[1]!.t);
    expect(getHitAbsoluteTimeMs(BOW_HERESY_CRIT, 0)).toBe(BOW_HERESY_HIT1_ABS_MS);
    expect(getHitAbsoluteTimeMs(BOW_HERESY_CRIT, 1)).toBe(BOW_HERESY_HIT2_ABS_MS);
    expect(getHitAbsoluteTimeMs(BOW_HERESY_CRIT, 2)).toBe(BOW_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(BOW_HERESY_CRIT, 3)).toBe(BOW_HERESY_HIT4_ABS_MS);
    expect(BOW_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);

    const simMs = getActionTotalDurationMs(BOW_HERESY_CRIT);
    const freezeMs = BOW_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(BOW_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(6600);
    expect(realMs).toBeLessThanOrEqual(7600);

    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('bow', 'heresy_crit')).toBe(BOW_HERESY_CRIT_CLIP);
    expect(BOW_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(BOW_HERESY_CRIT_CLIP.keyframes.filter((k) => k.tMs <= BOW_HERESY_PREFIX_END_MS)).toEqual(
      BOW_CRIT_CLIP.keyframes.filter((k) => k.tMs <= BOW_HERESY_PREFIX_END_MS),
    );

    const bespokeIds = new Set<WeaponId>(['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'wand', 'tome', 'bow']);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = bespokeIds.has(weaponId);
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
      expect(res.script.id, weaponId).toBe(isBespoke ? `${weaponId}_heresy_crit` : getWeaponById(weaponId).critScript.id);
    }
  });
});

describe('Pass 2B-H8 — 2. 4ms VIOL 0 Sweep, Safe Ceiling, Fletching, Clinging Leap Wake & 0 Sub-Floor / Void Washout', () => {
  it('enforces VIOL 0 (<= 0.42 rad Bow wrist cap) across all 5 skeletons & upward/downward aim angles at 4ms, 0 NaN', () => {
    expect(WEAPON_PHYSICS_PROFILES.bow.wristLockCapRad).toBe(0.42);
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
      const aims = arch === 'Humanoid' ? [-0.46, -0.22, 0, 0.24] : [-0.46, 0, 0.24];
      for (const aimRad of aims) {
        for (let t = 0; t <= BOW_HERESY_DURATION_MS; t += 4) {
          const viols: AnatomyViolation[] = [];
          const res = applyWeaponActionClipPlayback(
            rig, 'bow', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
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
  }, 20_000);

  it('clamps peak hover strictly below getSafeCeilingY and renders 100% unclipped Hero silhouette (head/torso/legs) on Desktop & Portrait', () => {
    const biome = BIOMES[0]!;
    for (const preset of ['desktop', 'portrait'] as const) {
      const safeCeil = getSafeCeilingY(preset);
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const bgHex = '#100e18';
      const bgAbgr = hexToAbgr(bgHex);
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const plan = computeBowHeresyHoverPlan({ attackerArchetype: arch, lanePreset: preset });
        const spec = ARCHETYPE_SPECS[arch];
        const visualH = spec.pelvisHeightPx + spec.torsoLengthPx + spec.neckLengthPx + spec.headRyPx + spec.crownExtraPx + (spec.isFloating ? spec.hoverBasePx : 0);
        expect(ARENA_FLOOR_Y - plan.hoverLiftPx - visualH, `${preset}/${arch} safe ceiling`).toBeGreaterThanOrEqual(safeCeil);

        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerArchetype: arch, attackerWeapon: 'bow', defenderArchetype: 'Humanoid', lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
        step(3000, 12);
        const snap = choreo.getSnapshot();
        comp.clear(bgHex);
        renderBattleScene(comp, snap, { biome, pools, drawBackdrop: (c) => c.clear(bgHex) });
        const s = snap.attacker.frame.sockets;
        expect(countRegionPixels(comp, bgAbgr, s.head.x - 10, s.head.y - 10, s.head.x + 10, s.head.y + 10), `${preset}/${arch} head intact`).toBeGreaterThan(20);
        expect(countRegionPixels(comp, bgAbgr, s.torso.x - 10, s.torso.y - 10, s.torso.x + 10, s.torso.y + 10), `${preset}/${arch} torso intact`).toBeGreaterThan(30);
        const footY = ARENA_FLOOR_Y - snap.attacker.airborneLiftPx;
        expect(countRegionPixels(comp, bgAbgr, snap.attacker.x - 14, footY - 16, snap.attacker.x + 14, footY + 2), `${preset}/${arch} legs intact`).toBeGreaterThan(20);
      }
    }
  }, 20_000);

  it('renders V-notched feather fletching on 1.5x & standard arrows, full-body clinging leap arcs (0 detached floor wire), and unwashed crater with 0 sub-floor pixels', () => {
    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });

    for (const nocked of [true, false]) {
      comp.clear(bgHex);
      const ang = 0.56;
      const tipX = 260;
      const tipY = 128;
      const len = 18 * BOW_HERESY_NUKE_ARROW_SCALE;
      const tailX = tipX - Math.cos(ang) * len;
      const tailY = tipY - Math.sin(ang) * len;
      renderBowHeresyFx(comp, {
        active: true, weaponVisual: null, nockedArrowActive: false, nockedTipX: 0, nockedTipY: 0, nockedAngleRad: 0, nockedLengthPx: 15, nockedSummonProgress: 0,
        arrows: [], groundTicks: [],
        leapWake: { active: false, heroX: 0, liftPx: 0, progress: 0, headX: 0, headY: 0, torsoX: 0, torsoY: 0, footY: ARENA_FLOOR_Y, trailDirX: 0, trailDirY: 1 },
        skyNuke: {
          active: true, nocked, x: tipX, y: tipY, tailX, tailY, angleRad: ang, progress: nocked ? 0 : 0.4,
          posProgress: nocked ? 0 : 0.12, isHanging: !nocked, summonProgress: 1, glintActive: false, glintProgress: 0,
          echo1X: tipX - 12, echo1Y: tipY - 8, echo2X: tipX - 24, echo2Y: tipY - 16,
        },
        crater: { active: false, x: 0, floorY: ARENA_FLOOR_Y, blastProgress: 1, craterProgress: 1, radiusScale: 1 },
        tier: 'heresy', simTimeMs: 3000, seed: 0xb008,
      });
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const perpX = -sinA;
      const perpY = cosA;
      const tailPxX = toPx(tailX) - comp.bufferOriginX;
      const tailPxY = toPx(tailY) - comp.bufferOriginY;
      let upperVanePx = 0;
      let lowerVanePx = 0;
      for (let along = -12; along <= -1; along += 1) {
        for (let perp = 3; perp <= 10; perp += 1) {
          const ux = Math.floor(tailPxX + cosA * along + perpX * perp);
          const uy = Math.floor(tailPxY + sinA * along + perpY * perp);
          if ((comp.colorPixels[uy * comp.width + ux] ?? bgAbgr) !== bgAbgr) upperVanePx += 1;
          const lx = Math.floor(tailPxX + cosA * along - perpX * perp);
          const ly = Math.floor(tailPxY + sinA * along - perpY * perp);
          if ((comp.colorPixels[ly * comp.width + lx] ?? bgAbgr) !== bgAbgr) lowerVanePx += 1;
        }
      }
      expect(upperVanePx, `1.5x arrow nocked=${nocked} upper V-vane`).toBeGreaterThanOrEqual(8);
      expect(lowerVanePx, `1.5x arrow nocked=${nocked} lower V-vane`).toBeGreaterThanOrEqual(8);
    }

    comp.clear(bgHex);
    const emptyEcho = { offsetX: 0, offsetY: 0, alpha: 0, streakLengthPx: 0, isDarkTrailingEdge: false };
    renderBowBattleLayer(comp, {
      weapon: null, groundArrows: [], ricochetArrows: [], pinnedArrow: null,
      arrows: [{ kind: 'bow_normal', x: 240, y: 170, vx: 500, vy: 0, angleRad: 0, progress: 0.5, isHeavyCrit: false, isCritOverdrive: false, blur: { echoCount: 0, speedPxS: 0, echoes: [emptyEcho, emptyEcho] } }],
    });
    const stdTailX = toPx(240) - Math.floor(14 * RENDER_SCALE) - comp.bufferOriginX;
    const stdTailY = toPx(170) - comp.bufferOriginY;
    let stdFletchPx = 0;
    for (let dx = -7; dx <= 0; dx += 1) {
      for (const dy of [-4, -3, 3, 4]) {
        if ((comp.colorPixels[(stdTailY + dy) * comp.width + (stdTailX + dx)] ?? bgAbgr) !== bgAbgr) stdFletchPx += 1;
      }
    }
    expect(stdFletchPx, 'standard bow_fx compact V-notched fletching').toBeGreaterThanOrEqual(4);

    // 2. Full-body clinging leap electricity — zero detached foot-to-floor vertical wire
    comp.clear(bgHex);
    renderBowHeresyFx(comp, {
      active: true, weaponVisual: null, nockedArrowActive: false, nockedTipX: 0, nockedTipY: 0, nockedAngleRad: 0, nockedLengthPx: 15, nockedSummonProgress: 0,
      arrows: [], groundTicks: [],
      leapWake: { active: true, heroX: 192, liftPx: 88, progress: 0.45, headX: 194, headY: 94, torsoX: 192, torsoY: 108, footY: 128, trailDirX: -0.64, trailDirY: 0.77 },
      skyNuke: { active: false, nocked: false, x: 0, y: 0, tailX: 0, tailY: 0, angleRad: 0, progress: 0, posProgress: 0, isHanging: false, summonProgress: 0, glintActive: false, glintProgress: 0, echo1X: 0, echo1Y: 0, echo2X: 0, echo2Y: 0 },
      crater: { active: false, x: 0, floorY: ARENA_FLOOR_Y, blastProgress: 1, craterProgress: 1, radiusScale: 1 },
      tier: 'heresy', simTimeMs: 2260, seed: 0xb008,
    });
    expect(countRegionPixels(comp, bgAbgr, 174, 90, 206, 134), 'body-clinging leap arcs around torso/head/legs').toBeGreaterThan(80);
    expect(countRegionPixels(comp, bgAbgr, 184, 158, 200, 208), '0 detached vertical floor wire below airborne boots').toBe(0);

    // 3. Jagged crater blast: 0 sub-floor pixels & unwashed #08070d void core
    comp.clear(bgHex);
    renderBowHeresyFx(comp, {
      active: true, weaponVisual: null, nockedArrowActive: false, nockedTipX: 0, nockedTipY: 0, nockedAngleRad: 0, nockedLengthPx: 15, nockedSummonProgress: 0,
      arrows: [], groundTicks: [],
      leapWake: { active: false, heroX: 0, liftPx: 0, progress: 0, headX: 0, headY: 0, torsoX: 0, torsoY: 0, footY: ARENA_FLOOR_Y, trailDirX: 0, trailDirY: 1 },
      skyNuke: { active: false, nocked: false, x: 0, y: 0, tailX: 0, tailY: 0, angleRad: 0, progress: 0, posProgress: 0, isHanging: false, summonProgress: 0, glintActive: false, glintProgress: 0, echo1X: 0, echo1Y: 0, echo2X: 0, echo2Y: 0 },
      crater: { active: true, x: DESKTOP_ENEMY_X, floorY: ARENA_FLOOR_Y, blastProgress: 0.3, craterProgress: 0.2, radiusScale: 1.1 },
      tier: 'heresy', simTimeMs: 3720, seed: 0xb008,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    const ccx = toPx(DESKTOP_ENEMY_X) - comp.bufferOriginX;
    const ccy = INTERNAL_FLOOR_Y - 4 - comp.bufferOriginY;
    expect(comp.colorPixels[ccy * comp.width + ccx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[ccy * comp.width + ccx]).toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(80);
  });
});

describe('Pass 2B-H8 — 3. Eclipse Sky-Hover Live Choreography & All 5 Upgrades Across All 5 Skeletons (Desktop & Portrait)', () => {
  it('enforces 24-28 staggered overlapping rain arrows through u ~ 0.30 of Hit-4 straight-line hang-then-accelerate dive', () => {
    expect(BOW_HERESY_RAIN_ARROW_COUNT).toBeGreaterThanOrEqual(24);
    expect(BOW_HERESY_RAIN_ARROW_COUNT).toBeLessThanOrEqual(28);
    const sched = computeBowHeresyRainWaveSchedule(BOW_HERESY_RAIN_ARROW_COUNT);
    expect(sched).toHaveLength(BOW_HERESY_RAIN_ARROW_COUNT);
    const firstArrival = Math.min(...sched.map((e) => e.arrivalMs));
    const lastArrival = Math.max(...sched.map((e) => e.arrivalMs));
    expect(lastArrival - firstArrival).toBeGreaterThanOrEqual(1200);
    expect(lastArrival).toBe(BOW_HERESY_RAIN_LAST_LAND_MS);
    const nukeUAtRainEnd = (BOW_HERESY_RAIN_LAST_LAND_MS - BOW_HERESY_NUKE_RELEASE_MS) / (BOW_HERESY_HIT4_ABS_MS - BOW_HERESY_NUKE_RELEASE_MS);
    const nukePosAtRainEnd = sampleBowHeresyNukeCurve(nukeUAtRainEnd).posU;
    expect(nukePosAtRainEnd).toBeGreaterThanOrEqual(0.24);
    expect(nukePosAtRainEnd).toBeLessThanOrEqual(0.38);

    expect(sampleBowHeresyLeapProgress(0.25)).toBeGreaterThan(0.65);
    expect(1 - sampleBowHeresyLeapProgress(0.75)).toBeLessThan(0.01);

    // Sky-Nuke hang-then-accelerate curve: diveSpeed > hangSpeed * 2.0
    const hangSample = sampleBowHeresyNukeCurve(0.18);
    const diveSample = sampleBowHeresyNukeCurve(0.86);
    expect(hangSample.isHanging).toBe(true);
    expect(diveSample.isHanging).toBe(false);
    expect(diveSample.speedRatio).toBeGreaterThan(hangSample.speedRatio * 2.0);
  });

  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes downward aerial overdraw, continuous 26-arrow rain, straight-line sky-nuke, crater blast & Hero landing on ${preset}`, () => {
      const heroHomeX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyHomeX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', defenderArchetype: arch, lanePreset: preset });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        const script = choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
        expect(script.id).toBe('bow_heresy_crit');

        let sawSkywardTriShot = false;
        let sawSimultaneousRainAndLeap = false;
        let sawRainDuringNukeLaunch = false;
        let sawEarlyBlindedCue = false;
        let sawPanicBackpedal = false;
        let sawLateUpwardGuard = false;
        let sawGlint = false;
        let sawCrater = false;
        let maxHeroLift = 0;
        let minHoverBowAngle = Infinity;
        let maxHoverLegAsym = 0;
        let maxCamAbs = 0;
        let maxHit2Snap = 0;
        let maxRainPush = 0;
        let maxDefX = enemyHomeX;
        const nukeFlightPts: { x: number; y: number }[] = [];

        step(7600, 12, (s) => {
          maxCamAbs = Math.max(maxCamAbs, Math.abs(s.camera.x));
          const t = s.actionElapsedMs;
          const bh = s.bowHeresy;
          if (s.attacker.airborneLiftPx > maxHeroLift) maxHeroLift = s.attacker.airborneLiftPx;
          if (s.defender.x > maxDefX) maxDefX = s.defender.x;
          if (t >= BOW_HERESY_HIT2_ABS_MS && t < 2040) maxHit2Snap = Math.max(maxHit2Snap, s.defender.x - enemyHomeX);
          if (t >= 2040 && t < BOW_HERESY_HIT4_ABS_MS) maxRainPush = Math.max(maxRainPush, s.defender.x - enemyHomeX);

          if (bh) {
            if (bh.arrows.filter((a) => a.kind === 'skyward').length === 3) sawSkywardTriShot = true;
            const rainActive = bh.arrows.some((a) => a.kind === 'rain');
            if (rainActive && t >= BOW_HERESY_LEAP_START_MS + 40 && s.attacker.airborneLiftPx > 20) sawSimultaneousRainAndLeap = true;
            if (rainActive && t >= BOW_HERESY_NUKE_RELEASE_MS + 40 && t < BOW_HERESY_RAIN_LAST_LAND_MS) sawRainDuringNukeLaunch = true;
            if (t >= BOW_HERESY_HOVER_START_MS + 100 && t < BOW_HERESY_NUKE_RELEASE_MS - 40 && bh.weaponVisual) {
              minHoverBowAngle = Math.min(minHoverBowAngle, bh.weaponVisual.aimAngleRad);
              const f = s.attacker.frame;
              const asym = Math.abs(f.frontLegLocal.ankleY - f.backLegLocal.ankleY);
              if (asym > maxHoverLegAsym) maxHoverLegAsym = asym;
            }
            if (bh.skyNuke.active && bh.skyNuke.nocked && bh.skyNuke.glintActive && t >= BOW_HERESY_GLINT_START_MS && t <= BOW_HERESY_GLINT_END_MS + 16) {
              sawGlint = true;
            }
            if (bh.skyNuke.active && !bh.skyNuke.nocked) nukeFlightPts.push({ x: bh.skyNuke.x, y: bh.skyNuke.y });
            if (bh.crater.active) sawCrater = true;
          }
          if (s.activeDefenderCue?.active) {
            expect(s.activeDefenderCue.emitsSilverDome).toBe(false);
            expect(s.activeDefenderCue.emitsSilverGhosts).toBe(false);
            expect(s.activeDefenderCue.emitsRawSparks).toBe(false);
            if (s.activeDefenderCue.kind === 'shield_eyes_brace') sawEarlyBlindedCue = true;
            if (s.activeDefenderCue.kind === 'panic_backpedal') sawPanicBackpedal = true;
            if (s.activeDefenderCue.kind === 'desperate_guard_break' && t >= BOW_HERESY_RAIN_LAST_LAND_MS - 16) {
              sawLateUpwardGuard = true;
              if (arch === 'FloatingCaster') expect(s.activeDefenderCue.emitsCrackingWardPane).toBe(true);
            }
          }
        });

        expect(maxCamAbs, `${preset}/${arch} anchored camera`).toBeLessThanOrEqual(0.01);
        expect(sawSkywardTriShot, `${preset}/${arch} skyward tri-shot`).toBe(true);
        expect(sawSimultaneousRainAndLeap, `${preset}/${arch} rain overlaps leap`).toBe(true);
        expect(sawRainDuringNukeLaunch, `${preset}/${arch} rain overlaps nuke dive`).toBe(true);
        expect(sawEarlyBlindedCue, `${preset}/${arch} zero early blinded stand-around`).toBe(false);
        expect(sawPanicBackpedal, `${preset}/${arch} continuous rain panic_backpedal`).toBe(true);
        expect(sawLateUpwardGuard, `${preset}/${arch} split-second upward guard`).toBe(true);
        expect(sawGlint, `${preset}/${arch} tip-locked 340ms glint`).toBe(true);
        expect(sawCrater, `${preset}/${arch} crater shockwave`).toBe(true);
        expect(maxHeroLift, `${preset}/${arch} sky-hover altitude`).toBeGreaterThanOrEqual(preset === 'portrait' ? 84 : 104);
        expect(minHoverBowAngle, `${preset}/${arch} downward hover bow angle >= +0.42 rad`).toBeGreaterThanOrEqual(0.42);
        expect(maxHoverLegAsym, `${preset}/${arch} asymmetric aerial legs`).toBeGreaterThanOrEqual(4.0);

        // Straight-line 1.5x Sky-Nuke trajectory (0 perpendicular deviation from start->target chord)
        expect(nukeFlightPts.length, `${preset}/${arch} sky-nuke flight samples`).toBeGreaterThanOrEqual(10);
        const p0 = nukeFlightPts[0]!;
        const pN = nukeFlightPts[nukeFlightPts.length - 1]!;
        const chordLen = Math.max(1, Math.hypot(pN.x - p0.x, pN.y - p0.y));
        let maxPerpErr = 0;
        for (const p of nukeFlightPts) {
          const perp = Math.abs((pN.y - p0.y) * p.x - (pN.x - p0.x) * p.y + pN.x * p0.y - pN.y * p0.x) / chordLen;
          if (perp > maxPerpErr) maxPerpErr = perp;
        }
        expect(maxPerpErr, `${preset}/${arch} straight-line sky-nuke`).toBeLessThanOrEqual(0.5);

        const expHit2 = preset === 'portrait' ? BOW_HERESY_HIT2_SNAP_PORTRAIT_PX[arch] : BOW_HERESY_HIT2_SNAP_DESKTOP_PX[arch];
        const expRain = preset === 'portrait' ? BOW_HERESY_RAIN_PUSH_PORTRAIT_PX[arch] : BOW_HERESY_RAIN_PUSH_DESKTOP_PX[arch];
        const plan = computeBowHeresyDefenderSkidPlan({ archetype: arch, lanePreset: preset, startX: enemyHomeX + expRain, defenderWeapon: null });
        const expSkid = Math.min(plan.availableRunwayPx, preset === 'portrait' ? BOW_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : BOW_HERESY_SKID_TARGET_DESKTOP_PX[arch]);
        expect(maxHit2Snap, `${preset}/${arch} Hit-2 snap`).toBeGreaterThanOrEqual(Math.min(expHit2, plan.availableRunwayPx) - 1.5);
        expect(maxRainPush, `${preset}/${arch} rain push`).toBeGreaterThanOrEqual(Math.min(expRain, plan.availableRunwayPx) - 2);
        expect(maxDefX - (enemyHomeX + expRain), `${preset}/${arch} Hit-4 blast skid`).toBeGreaterThanOrEqual(expSkid - 3);

        const end = choreo.getSnapshot();
        expect(end.triggeredGates).toHaveLength(4);
        expect(end.attacker.x).toBeCloseTo(heroHomeX, 1);
        expect(end.attacker.airborneLiftPx).toBe(0);
        expect(Math.abs(end.defender.x - enemyHomeX)).toBeLessThanOrEqual(2);
      }
    }, 25_000);
  }
});

describe('Pass 2B-H8 — 4. Undodgeable Parity, Layer 4 #ffffff PHYSICAL Flash, [L] Lethal Lock & [S] Surrender', () => {
  it('enforces undodgeable Bow Heresy vs dodgeable Standard bow_crit, Layer 4 #ffffff flash, [L] lethal stop collapse & [S] pendingSurrender landing wait', () => {
    const c1 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hChoreo = new BattleChoreographer({ clock: c1, pools: createRenderPools(), attackerWeapon: 'bow' });
    hChoreo.setHeresyTier('heresy');
    const stepH = createStepper(c1, hChoreo);
    hChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });

    let sawWhitePhysicalFlash = false;
    let sawDodgeGhost = false;
    stepH(7600, 12, (s) => {
      if (s.defender.hitFlashHex === '#ffffff') sawWhitePhysicalFlash = true;
      if (s.defender.dodgeGhosts.length > 0) sawDodgeGhost = true;
    });
    expect(sawWhitePhysicalFlash).toBe(true);
    expect(sawDodgeGhost).toBe(false);
    expect(hChoreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);

    const c2 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const stdChoreo = new BattleChoreographer({ clock: c2, pools: createRenderPools(), attackerWeapon: 'bow' });
    stdChoreo.setHeresyTier('none');
    const stepStd = createStepper(c2, stdChoreo);
    stdChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });
    stepStd(5800, 12);
    expect(stdChoreo.getSnapshot().triggeredGates.some((g) => g.dodged)).toBe(true);

    const c3 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const lethalChoreo = new BattleChoreographer({ clock: c3, pools: createRenderPools(), attackerWeapon: 'bow' });
    lethalChoreo.setHeresyTier('arch_heresy');
    const stepL = createStepper(c3, lethalChoreo);
    lethalChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', forceLethal: true, targetHp: 80, targetMaxHp: 180 });
    let collapsedMidAir = false;
    stepL(7600, 12, (s) => {
      if (s.deathBeat === 'flat' && s.defender.airborneLiftPx > 2) collapsedMidAir = true;
    });
    const lEnd = lethalChoreo.getSnapshot();
    expect(collapsedMidAir).toBe(false);
    expect(lEnd.deathBeat).toBe('flat');
    expect(lEnd.defender.x).toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 55);
    expect(lEnd.defender.airborneLiftPx).toBe(0);

    const c4 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const surrChoreo = new BattleChoreographer({ clock: c4, pools: createRenderPools(), attackerWeapon: 'bow' });
    surrChoreo.setHeresyTier('heresy');
    const stepS = createStepper(c4, surrChoreo);
    surrChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    stepS(2800, 12);
    expect(surrChoreo.getSnapshot().attacker.airborneLiftPx).toBeGreaterThan(50);
    expect(surrChoreo.requestSurrender()).toBe('queued');
    expect(surrChoreo.isPendingSurrender()).toBe(true);
    let startedEarly = false;
    stepS(8000, 16, (s) => {
      if (s.surrenderRunning && (s.actionRunning || s.attacker.airborneLiftPx > 0.5 || Math.abs(s.attacker.x - DESKTOP_HERO_X) > 1.5)) {
        startedEarly = true;
      }
    });
    expect(startedEarly).toBe(false);
    expect(surrChoreo.isSurrenderRunning() || surrChoreo.isSurrenderHeld()).toBe(true);
  }, 20_000);
});
