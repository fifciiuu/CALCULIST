import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { THROWING_DAGGERS_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  DAGGERS_HERESY_CATCH_FOOTING_MS,
  DAGGERS_HERESY_DETONATION_DURATION_MS,
  DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX,
  DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX,
  DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX,
  DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX,
  DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeDaggersHeresyDefenderSkidPlan,
  resolveActionScriptAndClip,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { BOW_HERESY_RAIN_ARROW_COUNT } from '../src/presentation/render/bow_heresy_fx.ts';
import { PORTRAIT_LANE_LEFT_X, PORTRAIT_LANE_RIGHT_X, getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { DAGGERS_CRIT_CLIP, DAGGERS_NORMAL_CLIP } from '../src/presentation/render/clips/daggers_clips.ts';
import {
  DAGGERS_HERESY_BLINK1_END_MS,
  DAGGERS_HERESY_BLINK1_START_MS,
  DAGGERS_HERESY_BLINK2_END_MS,
  DAGGERS_HERESY_BLINK2_START_MS,
  DAGGERS_HERESY_CRIT_CLIP,
  DAGGERS_HERESY_DASH_DESKTOP_PX,
  DAGGERS_HERESY_DASH_PORTRAIT_PX,
  DAGGERS_HERESY_DURATION_MS,
  DAGGERS_HERESY_GLINT_END_MS,
  DAGGERS_HERESY_GLINT_START_MS,
  DAGGERS_HERESY_HIT1_ABS_MS,
  DAGGERS_HERESY_HIT2_ABS_MS,
  DAGGERS_HERESY_HIT3_ABS_MS,
  DAGGERS_HERESY_HIT4_ABS_MS,
  DAGGERS_HERESY_HIT4_SLASH_DURATION_MS,
  DAGGERS_HERESY_HIT5_ABS_MS,
  DAGGERS_HERESY_VAULT_END_MS,
  DAGGERS_HERESY_VAULT_START_MS,
} from '../src/presentation/render/clips/daggers_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { renderDaggerProjectile, renderDaggersWeapon } from '../src/presentation/render/daggers_fx.ts';
import {
  DAGGERS_HERESY_DETONATION_FLECK_COUNT,
  DAGGERS_HERESY_DETONATION_TICK_COUNT,
  DAGGERS_HERESY_PINNED_COUNT,
  renderDaggersHeresyFx,
} from '../src/presentation/render/daggers_heresy_fx.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS, renderEclipseWarpStrips } from '../src/presentation/render/heresy_warp.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SKELETON_ARCHETYPE_IDS, SkeletonRig, renderSolvedSkeleton } from '../src/presentation/render/skeletons.ts';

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

function countBlueCyanPixels(comp: DualBufferCompositor): { color: number; light: number } {
  let color = 0; let light = 0;
  for (let i = 0; i < comp.colorPixels.length; i += 1) {
    const c = comp.colorPixels[i] ?? 0;
    const cr = c & 255; const cb = (c >>> 16) & 255;
    if (cb > cr + 30 && cb > 140) color += 1;
    const l = comp.lightPixels[i] ?? 0;
    if (l !== 0) {
      const lr = l & 255; const lb = (l >>> 16) & 255;
      if (lb > lr + 30 && lb > 140) light += 1;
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

function measureForearmSweepRad(
  clipSlot: 'normal' | 'crit' | 'heresy_crit',
  arm: 'front' | 'back',
  startMs: number,
  endMs: number,
): number {
  const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
  let prevAng: number | null = null;
  let totalDelta = 0;
  for (let t = startMs; t <= endMs; t += 8) {
    applyWeaponActionClipPlayback(rig, 'throwing_daggers', clipSlot, t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
    const f = rig.getSolvedFrame();
    const limb = arm === 'front' ? f.frontArmLocal : f.backArmLocal;
    const ang = Math.atan2(limb.handY - limb.elbowY, limb.handX - limb.elbowX);
    if (prevAng !== null) {
      let d = ang - prevAng;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d <= -Math.PI) d += Math.PI * 2;
      totalDelta += Math.abs(d);
    }
    prevAng = ang;
  }
  return totalDelta;
}

describe('Pass 2B-H9b — 1. Registration, Zero Blue/Cyan Leak & Sole Astral Orb Fallback', () => {
  it('registers throwing_daggers_heresy_crit (5 hits 0.10/0.10/0.12/0.28/0.40, ~6.03s real) and keeps Astral Orb as the sole Standard Crit fallback', () => {
    expect(WEAPON_ACTION_REGISTRY.get('throwing_daggers_heresy_crit')).toBe(THROWING_DAGGERS_HERESY_CRIT);
    expect(getWeaponById('throwing_daggers').heresyCritScript).toBe(THROWING_DAGGERS_HERESY_CRIT);
    expect(validateActionScript(THROWING_DAGGERS_HERESY_CRIT).valid).toBe(true);
    expect(THROWING_DAGGERS_HERESY_CRIT.isContinuousRanged).toBe(false);
    expect(THROWING_DAGGERS_HERESY_CRIT.dashMs).toBe(0);
    expect(THROWING_DAGGERS_HERESY_CRIT.hits).toHaveLength(5);
    expect(THROWING_DAGGERS_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.1, 0.1, 0.12, 0.28, 0.4]);
    expect(Math.abs(THROWING_DAGGERS_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    const std = getWeaponById('throwing_daggers').critScript;
    expect(std.hits.map((h) => h.dmgWeight)).toEqual([0.18, 0.18, 0.64]);
    expect(THROWING_DAGGERS_HERESY_CRIT.windupMs).toBe(std.windupMs);
    expect(THROWING_DAGGERS_HERESY_CRIT.hits[0]!.t).toBe(std.hits[0]!.t);
    expect(THROWING_DAGGERS_HERESY_CRIT.hits[1]!.t).toBe(std.hits[1]!.t);
    expect(getHitAbsoluteTimeMs(THROWING_DAGGERS_HERESY_CRIT, 0)).toBe(DAGGERS_HERESY_HIT1_ABS_MS);
    expect(getHitAbsoluteTimeMs(THROWING_DAGGERS_HERESY_CRIT, 1)).toBe(DAGGERS_HERESY_HIT2_ABS_MS);
    expect(getHitAbsoluteTimeMs(THROWING_DAGGERS_HERESY_CRIT, 2)).toBe(DAGGERS_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(THROWING_DAGGERS_HERESY_CRIT, 3)).toBe(DAGGERS_HERESY_HIT4_ABS_MS);
    expect(getHitAbsoluteTimeMs(THROWING_DAGGERS_HERESY_CRIT, 4)).toBe(DAGGERS_HERESY_HIT5_ABS_MS);
    expect(DAGGERS_HERESY_BLINK1_END_MS - DAGGERS_HERESY_BLINK1_START_MS).toBe(ECLIPSE_WARP_CROSSUP_MS);
    expect(DAGGERS_HERESY_BLINK2_END_MS - DAGGERS_HERESY_BLINK2_START_MS).toBe(ECLIPSE_WARP_RETURN_MS);
    expect(DAGGERS_HERESY_HIT4_SLASH_DURATION_MS).toBeLessThanOrEqual(190);
    expect(DAGGERS_HERESY_DETONATION_DURATION_MS).toBeLessThanOrEqual(360);
    expect(DAGGERS_HERESY_DETONATION_TICK_COUNT).toBe(8);
    expect(DAGGERS_HERESY_DETONATION_FLECK_COUNT).toBeGreaterThanOrEqual(8);
    expect(DAGGERS_HERESY_DETONATION_FLECK_COUNT).toBeLessThanOrEqual(10);

    const simMs = getActionTotalDurationMs(THROWING_DAGGERS_HERESY_CRIT);
    const freezeMs = THROWING_DAGGERS_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(simMs).toBe(DAGGERS_HERESY_DURATION_MS);
    expect(simMs + freezeMs).toBeGreaterThanOrEqual(5600);
    expect(simMs + freezeMs).toBeLessThanOrEqual(6600);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('throwing_daggers', 'heresy_crit')).toBe(DAGGERS_HERESY_CRIT_CLIP);
    expect(DAGGERS_HERESY_CRIT_CLIP.durationMs).toBe(simMs);

    const bespokeIds = new Set<WeaponId>(['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'wand', 'tome', 'bow', 'throwing_daggers', 'astral_orb']);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = bespokeIds.has(weaponId);
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
      expect(res.script.id, weaponId).toBe(isBespoke ? `${weaponId}_heresy_crit` : getWeaponById(weaponId).critScript.id);
    }
  });

  it('emits strictly ZERO blue/cyan pixels (B > R + 30 && B > 140) across held blades, summon flash, whip arcs, and thrown projectiles under Heresy', () => {
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const bgHex = '#100e18';

    for (const tier of ['heresy', 'arch_heresy'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', defenderArchetype: 'Humanoid' });
      choreo.setHeresyTier(tier);
      const step = createStepper(clock, choreo);
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      const sampleTimes = [180, 480, 620, 880, 1110, 1300, 1460, 2080, 2320];
      let cursor = 0;
      let checkedFrames = 0;
      step(2900, 8, (s) => {
        if (cursor >= sampleTimes.length || s.actionElapsedMs < sampleTimes[cursor]!) return;
        cursor += 1;
        checkedFrames += 1;
        comp.clear(bgHex);
        renderDaggersWeapon(comp, {
          sockets: s.attacker.frame.sockets, facing: s.attacker.facing, biomeRimHex: '#a8a29e', slot: 'equipped',
          daggersState: s.daggersHeresy?.weaponVisual ?? null, angleRad: s.attacker.swingAngleOffsetRad,
          isCritOverdrive: true, heresyTier: tier, heresySteelAlpha: s.attacker.heresySteelAlpha,
        });
        renderDaggersHeresyFx(comp, s.daggersHeresy);
        const cyan = countBlueCyanPixels(comp);
        expect(cyan, `${tier}@${Math.round(s.actionElapsedMs)}ms 0 blue/cyan leak`).toEqual({ color: 0, light: 0 });
      });
      expect(checkedFrames, `${tier} sampled shots 1-3 + crossup`).toBe(sampleTimes.length);

      comp.clear(bgHex);
      renderDaggerProjectile(comp, {
        kind: 'dagger_crit_heavy', x: 240, y: 175, vx: 420, vy: 0, angleRad: 0, progress: 0.45,
        isHeavyCrit: true, isCritOverdrive: true,
        blur: { echoCount: 2, speedPxS: 420, echoes: [{ offsetX: -4, offsetY: 0, alpha: 0.65, streakLengthPx: 8, isDarkTrailingEdge: false }, { offsetX: -8, offsetY: 0, alpha: 0.4, streakLengthPx: 6, isDarkTrailingEdge: true }] },
      }, 0, 0, undefined, tier);
      expect(countBlueCyanPixels(comp), `${tier} thrown projectile + echoes 0 blue/cyan`).toEqual({ color: 0, light: 0 });
    }
  });
});

describe('Pass 2B-H9b — 2. Rotational Forearm-Whip Kinematics (4ms VIOL 0), Clean Hit-4 Crescent & Fully-Round Hit-5 Detonation', () => {
  it('drives authentic rotational forearm-whip throws (>= 0.9 rad sweep per throw) with VIOL 0 at 4ms across all 5 skeletons, aims [-0.46, +0.24], and facing +1/-1', () => {
    expect(WEAPON_PHYSICS_PROFILES.throwing_daggers.wristLockCapRad).toBe(0.65);
    expect(measureForearmSweepRad('normal', 'front', 180, 410), 'Standard Normal overhand whip').toBeGreaterThanOrEqual(1.2);
    expect(measureForearmSweepRad('crit', 'back', 240, 490), 'Standard Crit Shot 1 cross-chest flick').toBeGreaterThanOrEqual(1.1);
    expect(measureForearmSweepRad('crit', 'front', 650, 960), 'Standard Crit Shot 2 overhand whip').toBeGreaterThanOrEqual(1.2);
    expect(measureForearmSweepRad('crit', 'front', 1680, 1890), 'Standard Crit Shot 3 heavy overhand whip').toBeGreaterThanOrEqual(1.3);
    expect(measureForearmSweepRad('heresy_crit', 'back', 280, 490), 'Heresy Knife 1 cross-chest flick').toBeGreaterThanOrEqual(1.1);
    expect(measureForearmSweepRad('heresy_crit', 'front', 680, 980), 'Heresy Knife 2 overhand whip').toBeGreaterThanOrEqual(1.2);
    expect(measureForearmSweepRad('heresy_crit', 'front', 1140, 1390), 'Heresy Knife 3 inward forearm flick').toBeGreaterThanOrEqual(1.0);
    expect(DAGGERS_NORMAL_CLIP.durationMs).toBe(1150);
    expect(DAGGERS_CRIT_CLIP.durationMs).toBe(4290);

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      for (const facing of [1, -1] as const) {
        const rig = new SkeletonRig({ archetypeId: arch, rootX: facing === 1 ? DESKTOP_HERO_X : 416, floorY: ARENA_FLOOR_Y, facing });
        const aims = arch === 'Humanoid' ? [-0.46, -0.22, 0, 0.24] : [-0.46, 0, 0.24];
        for (const aimRad of aims) {
          for (let t = 0; t <= DAGGERS_HERESY_DURATION_MS; t += 4) {
            const viols: AnatomyViolation[] = [];
            const res = applyWeaponActionClipPlayback(
              rig, 'throwing_daggers', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
            );
            expect(viols, `${arch} f=${facing} aim=${aimRad} t=${t}ms`).toHaveLength(0);
            expect(res.violations ?? [], `${arch} f=${facing} aim=${aimRad} t=${t}ms`).toHaveLength(0);
            const f = rig.getSolvedFrame();
            expect(Number.isFinite(f.sockets.hand_main.x) && Number.isFinite(f.sockets.hand_main.y)).toBe(true);
            expect(Number.isFinite(f.sockets.hand_off.x) && Number.isFinite(f.sockets.hand_off.y)).toBe(true);
            expect(f.sockets.hand_main.y, `${arch} f=${facing}@${t}ms`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
            expect(f.sockets.hand_off.y, `${arch} f=${facing}@${t}ms`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
          }
        }
      }
    }
  }, 25_000);

  it('renders Hit-4 curved reverse-grip slash crescent (zero persistent bar) and fully-round circular Hit-5 detonation (low radial variance, unwashed void core, 0 sub-floor)', () => {
    const bgHex = '#100e18'; const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });

    comp.clear(bgHex);
    renderDaggersHeresyFx(comp, {
      active: true, weaponVisual: null, acrobaticBlur: null, whipArc: null, flightKnives: [],
      pinnedKnives: [
        { active: true, index: 0, x: 360, y: 174, angleRad: -0.24, pulseIntensity: 0.7 },
        { active: true, index: 1, x: 374, y: 178, angleRad: 0.2, pulseIntensity: 0.7 },
        { active: true, index: 2, x: 366, y: 192, angleRad: -0.08, pulseIntensity: 0.7 },
      ],
      tethersActive: true, tetherPulse: 0.8,
      crossupSlash: { active: true, centerX: 366, centerY: 172, halfWidthPx: 18, progress: 0.22 },
      wristSnap: { active: true, mainX: 106, mainY: 190, offX: 126, offY: 188, progress: 0.25 },
      detonation: { active: false, x: 0, y: 0, progress: 1, radiusScale: 1 },
      tier: 'heresy', simTimeMs: 2340, seed: 0xd9a1,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    expect(countBlueCyanPixels(comp)).toEqual({ color: 0, light: 0 });
    expect(countRegionPixels(comp, bgAbgr, 336, 152, 398, 204), 'curved reverse-grip slash + pinned knives').toBeGreaterThan(160);
    expect(countRegionPixels(comp, bgAbgr, 96, 178, 138, 200), 'Hero wrist-snap palm sparks').toBeGreaterThan(30);

    // Full-360 true circular perimeter check at unclipped mid-air height (detY = 152)
    comp.clear(bgHex);
    const detX = DESKTOP_ENEMY_X; const detMidY = 152;
    renderDaggersHeresyFx(comp, {
      active: true, weaponVisual: null, acrobaticBlur: null, whipArc: null, flightKnives: [], pinnedKnives: [],
      tethersActive: false, tetherPulse: 0,
      crossupSlash: { active: false, centerX: 0, centerY: 0, halfWidthPx: 14, progress: 1 },
      wristSnap: { active: false, mainX: 0, mainY: 0, offX: 0, offY: 0, progress: 1 },
      detonation: { active: true, x: detX, y: detMidY, progress: 0.34, radiusScale: 1.0 },
      tier: 'heresy', simTimeMs: 3010, seed: 0xd9a1,
    });
    expect(countBlueCyanPixels(comp)).toEqual({ color: 0, light: 0 });
    const dcx = toPx(detX) - comp.bufferOriginX; const dcy = toPx(detMidY) - comp.bufferOriginY;
    expect(comp.colorPixels[dcy * comp.width + dcx], 'unwashed #08070d void core').toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[dcy * comp.width + dcx], '0 void-core light washout').toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(80);
    const solidRadii: number[] = [];
    for (let deg = 0; deg < 360; deg += 10) {
      const a = (deg * Math.PI) / 180; let boundaryR = 0;
      for (let r = 2; r <= 72; r += 1) {
        const px = Math.floor(dcx + Math.cos(a) * r + 0.5); const py = Math.floor(dcy + Math.sin(a) * r + 0.5);
        if (px < 0 || px >= comp.width || py < 0 || py >= comp.height) break;
        if ((comp.colorPixels[py * comp.width + px] ?? bgAbgr) !== bgAbgr) boundaryR = r;
        else break;
      }
      solidRadii.push(boundaryR);
    }
    expect(Math.min(...solidRadii), 'solid circular blast body radius').toBeGreaterThanOrEqual(40);
    expect(Math.max(...solidRadii) - Math.min(...solidRadii), 'true circular perimeter (low radial variance vs Tome spikes)').toBeLessThanOrEqual(10);

    // Battle-floor detonation check: 0 sub-floor pixels
    comp.clear(bgHex);
    renderDaggersHeresyFx(comp, {
      active: true, weaponVisual: null, acrobaticBlur: null, whipArc: null, flightKnives: [], pinnedKnives: [],
      tethersActive: false, tetherPulse: 0,
      crossupSlash: { active: false, centerX: 0, centerY: 0, halfWidthPx: 14, progress: 1 },
      wristSnap: { active: false, mainX: 0, mainY: 0, offX: 0, offY: 0, progress: 1 },
      detonation: { active: true, x: detX, y: 188, progress: 0.34, radiusScale: 1.05 },
      tier: 'heresy', simTimeMs: 3010, seed: 0xd9a1,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });

    comp.clear(bgHex);
    renderEclipseWarpStrips(comp, {
      active: true, kind: 'crossup', phase: 'stretch_pinch', progress: 0.5, elapsedMs: 80, durationMs: ECLIPSE_WARP_CROSSUP_MS,
      originX: DESKTOP_HERO_X, originY: ARENA_FLOOR_Y, destX: 416, destY: ARENA_FLOOR_Y,
      bodyWidthPx: 18, bodyHeightPx: 38, facing: 1, tier: 'heresy', seed: 0xd911,
      fighterAlpha: 0, isShredded: true, threadVisible: false,
    });
    expect(countRegionPixels(comp, bgAbgr, 180, 140, 340, ARENA_FLOOR_Y), '0 warp connecting line across lane').toBe(0);
  });
});

describe('Pass 2B-H9b — 3. 5-Skeleton Desktop & Portrait Nimble Dash-Vault, Clean Hit-4 & Circular Detonation Invariants', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes forward rogue dash-slide -> arcing back-vault fan -> cross-up curved slash (0 neck bar) -> circular detonation on ${preset}`, () => {
      const heroHomeX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyHomeX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const minBoundX = preset === 'portrait' ? PORTRAIT_LANE_LEFT_X : 0;
      const maxBoundX = preset === 'portrait' ? PORTRAIT_LANE_RIGHT_X : LOGICAL_ARENA_WIDTH;
      const safeCeil = getSafeCeilingY(preset);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', defenderArchetype: arch, lanePreset: preset });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        const script = choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
        expect(script.id).toBe('throwing_daggers_heresy_crit');

        let maxOpeningDashX = 0; let sawBackVaultArc = false; let sawWhipArc = false;
        let sawGuardBreak = false; let saw3PinnedTethered = false;
        let sawBlink1MidInvisible = false; let sawCrossupBehindTarget = false; let sawBladeGlint = false; let sawFailedSidestep = false;
        let sawHit4SlashCrescent = false; let sawLingeringNeckBar = false; let sawKneeBuckle = false; let kneeBuckleLifted = false;
        let sawBlink2MidInvisible = false; let sawBlink2CrossScreenHop = false;
        let sawWristSnap = false; let sawDetonation = false; let detonationEndMs = 0;
        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        const biome = BIOMES[0]!;
        let renderedSceneCount = 0;
        let maxCamAbs = 0; let maxDefX = enemyHomeX; let maxHit3Stagger = 0;
        const basePelvisDrop = choreo.getSnapshot().defender.frame.pose.pelvisDropPx;

        step(6200, 12, (s) => {
          maxCamAbs = Math.max(maxCamAbs, Math.abs(s.camera.x));
          const t = s.actionElapsedMs;
          const dh = s.daggersHeresy;
          if (arch === 'Humanoid' && (Math.abs(t - 480) < 12 || Math.abs(t - 960) < 12 || Math.abs(t - 2310) < 12 || Math.abs(t - 2980) < 12)) {
            comp.clear('#100e18');
            renderBattleScene(comp, s, { biome, pools, drawBackdrop: (c) => c.clear('#100e18') });
            renderedSceneCount += 1;
          }
          if (s.defender.x > maxDefX) maxDefX = s.defender.x;
          expect(s.attacker.x, `${preset}/${arch} hero in viewport`).toBeGreaterThanOrEqual(minBoundX + 4);
          expect(s.attacker.x, `${preset}/${arch} hero right in viewport`).toBeLessThanOrEqual(maxBoundX - 4);
          expect(s.attacker.frame.sockets.head.y, `${preset}/${arch} below safe ceiling`).toBeGreaterThanOrEqual(safeCeil - 4);

          if (t < DAGGERS_HERESY_VAULT_END_MS) maxOpeningDashX = Math.max(maxOpeningDashX, s.attacker.x - heroHomeX);
          if (t >= DAGGERS_HERESY_VAULT_START_MS + 100 && t <= DAGGERS_HERESY_VAULT_END_MS - 100 && s.attacker.airborneLiftPx > 10 && s.attacker.x > heroHomeX + 3) {
            sawBackVaultArc = true;
          }
          if (dh?.whipArc?.active) sawWhipArc = true;
          if (t >= DAGGERS_HERESY_HIT3_ABS_MS && t < DAGGERS_HERESY_HIT4_ABS_MS) maxHit3Stagger = Math.max(maxHit3Stagger, s.defender.x - enemyHomeX);
          if (t >= DAGGERS_HERESY_BLINK1_START_MS + 60 && t <= DAGGERS_HERESY_BLINK1_END_MS - 60 && (s.attacker.renderAlpha ?? 1) === 0) sawBlink1MidInvisible = true;
          if (t >= DAGGERS_HERESY_BLINK1_END_MS + 20 && t < DAGGERS_HERESY_BLINK2_START_MS - 20) {
            if (s.attacker.x > s.defender.x && s.attacker.facing === -1) sawCrossupBehindTarget = true;
            if ((dh?.weaponVisual?.heavyGlintProgress ?? 0) > 0.05 && t >= DAGGERS_HERESY_GLINT_START_MS && t <= DAGGERS_HERESY_GLINT_END_MS + 16) sawBladeGlint = true;
          }
          if (t >= DAGGERS_HERESY_HIT4_ABS_MS && t < DAGGERS_HERESY_HIT4_ABS_MS + DAGGERS_HERESY_HIT4_SLASH_DURATION_MS && dh?.crossupSlash.active) {
            sawHit4SlashCrescent = true;
          }
          if (t >= DAGGERS_HERESY_HIT4_ABS_MS + DAGGERS_HERESY_HIT4_SLASH_DURATION_MS + 24 && t < DAGGERS_HERESY_HIT5_ABS_MS - 20) {
            if (dh?.crossupSlash.active) sawLingeringNeckBar = true;
            if (s.defender.airborneLiftPx > 0.5) kneeBuckleLifted = true;
            if (s.defender.frame.pose.pelvisDropPx > basePelvisDrop + 2.0) sawKneeBuckle = true;
          }
          if (t >= DAGGERS_HERESY_BLINK2_START_MS + 40 && t <= DAGGERS_HERESY_BLINK2_END_MS - 40) {
            if ((s.attacker.renderAlpha ?? 1) === 0) sawBlink2MidInvisible = true;
            if (s.attacker.airborneLiftPx > 0.5) sawBlink2CrossScreenHop = true;
          }
          if (dh) {
            if (dh.pinnedKnives.length === DAGGERS_HERESY_PINNED_COUNT && dh.tethersActive) saw3PinnedTethered = true;
            if (dh.wristSnap.active && t >= DAGGERS_HERESY_HIT5_ABS_MS - 40) sawWristSnap = true;
            if (dh.detonation.active) { sawDetonation = true; detonationEndMs = Math.max(detonationEndMs, t); }
          }
          if (s.activeDefenderCue?.active) {
            expect(s.activeDefenderCue.emitsSilverDome).toBe(false);
            expect(s.activeDefenderCue.emitsSilverGhosts).toBe(false);
            expect(s.activeDefenderCue.emitsRawSparks).toBe(false);
            if (s.activeDefenderCue.kind === 'desperate_guard_break') sawGuardBreak = true;
            if (s.activeDefenderCue.kind === 'failed_sidestep') sawFailedSidestep = true;
          }
        });

        expect(maxCamAbs, `${preset}/${arch} anchored camera`).toBeLessThanOrEqual(0.01);
        expect(maxOpeningDashX, `${preset}/${arch} genuine forward dash-slide`).toBeGreaterThanOrEqual(preset === 'portrait' ? DAGGERS_HERESY_DASH_PORTRAIT_PX - 2 : DAGGERS_HERESY_DASH_DESKTOP_PX - 2);
        expect(sawBackVaultArc, `${preset}/${arch} arcing back-vault through open air`).toBe(true);
        expect(sawWhipArc, `${preset}/${arch} curved throw whip-flick ribbon`).toBe(true);
        expect(sawGuardBreak, `${preset}/${arch} Hit-3 desperate_guard_break`).toBe(true);
        expect(saw3PinnedTethered, `${preset}/${arch} 3 embedded tethered knives`).toBe(true);
        expect(sawBlink1MidInvisible, `${preset}/${arch} Blink #1 fighterAlpha === 0`).toBe(true);
        expect(sawCrossupBehindTarget, `${preset}/${arch} hero strictly behind defender facing=-1`).toBe(true);
        expect(sawBladeGlint, `${preset}/${arch} blade-locked reverse-grip glint`).toBe(true);
        expect(sawFailedSidestep, `${preset}/${arch} panicked failed_sidestep`).toBe(true);
        expect(sawHit4SlashCrescent, `${preset}/${arch} Hit-4 curved reverse-grip slash crescent`).toBe(true);
        expect(sawLingeringNeckBar, `${preset}/${arch} 0 persistent neck bar during knee-buckle dwell`).toBe(false);
        expect(sawKneeBuckle, `${preset}/${arch} Hit-4 knee-drop buckle`).toBe(true);
        expect(kneeBuckleLifted, `${preset}/${arch} knee-buckle liftPx === 0`).toBe(false);
        expect(sawBlink2MidInvisible, `${preset}/${arch} Blink #2 fighterAlpha === 0`).toBe(true);
        expect(sawBlink2CrossScreenHop, `${preset}/${arch} zero cross-screen hop`).toBe(false);
        expect(sawWristSnap, `${preset}/${arch} Hit-5 arrival wrist-snap`).toBe(true);
        expect(sawDetonation, `${preset}/${arch} Hit-5 circular detonation`).toBe(true);
        expect(detonationEndMs - DAGGERS_HERESY_HIT5_ABS_MS).toBeLessThanOrEqual(DAGGERS_HERESY_DETONATION_DURATION_MS + 24);
        const expHit3 = preset === 'portrait' ? DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX[arch];
        const expHit4 = preset === 'portrait' ? DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX[arch];
        const plan = computeDaggersHeresyDefenderSkidPlan({ archetype: arch, lanePreset: preset, startX: enemyHomeX + expHit4, defenderWeapon: null });
        expect(DAGGERS_HERESY_DETONATION_DURATION_MS, 'explosion ends strictly before defender catch-footing').toBeLessThan(plan.durationMs + DAGGERS_HERESY_CATCH_FOOTING_MS);
        const expSkid = Math.min(plan.availableRunwayPx, preset === 'portrait' ? DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX[arch]);
        expect(maxHit3Stagger, `${preset}/${arch} Hit-3 stagger`).toBeGreaterThanOrEqual(Math.min(expHit3, plan.availableRunwayPx) - 1.5);
        expect(maxDefX - (enemyHomeX + expHit4), `${preset}/${arch} Hit-5 blast skid`).toBeGreaterThanOrEqual(expSkid - 3);

        if (arch === 'Humanoid') expect(renderedSceneCount, `${preset} full renderBattleScene beats`).toBeGreaterThanOrEqual(4);
        const end = choreo.getSnapshot();
        expect(end.triggeredGates).toHaveLength(5);
        expect(end.attacker.x).toBeCloseTo(heroHomeX, 1);
        expect(end.attacker.facing).toBe(1);
        expect(end.attacker.airborneLiftPx).toBe(0);
        expect(Math.abs(end.defender.x - enemyHomeX)).toBeLessThanOrEqual(2);
      }
    }, 25_000);
  }
});

describe('Pass 2B-H9b — 4. Undodgeable Parity, Standard Crit Dash-Hop, Layer 4 #ffffff Flash, [L] Lethal & [S] Surrender', () => {
  it('enforces undodgeable Daggers Heresy vs nimble Standard Crit dash-hop, Layer 4 #ffffff flash, [L] lethal supine lock & [S] pendingSurrender home wait', () => {
    const c1 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hChoreo = new BattleChoreographer({ clock: c1, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    hChoreo.setHeresyTier('heresy');
    const stepH = createStepper(c1, hChoreo);
    hChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });
    let sawWhiteFlash = false; let sawDodgeGhost = false;
    stepH(6200, 12, (s) => {
      if (s.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
      if (s.defender.dodgeGhosts.length > 0) sawDodgeGhost = true;
    });
    expect(sawWhiteFlash).toBe(true);
    expect(sawDodgeGhost).toBe(false);
    expect(hChoreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);

    const c2 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const stdChoreo = new BattleChoreographer({ clock: c2, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    stdChoreo.setHeresyTier('none');
    const stepStd = createStepper(c2, stdChoreo);
    stdChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', forceDodge: true, targetHp: 600, targetMaxHp: 600 });
    let stdMaxDashX = 0; let stdSawWhipArc = false;
    stepStd(5200, 12, (s) => {
      stdMaxDashX = Math.max(stdMaxDashX, s.attacker.x - DESKTOP_HERO_X);
      if (s.ranged?.daggers?.whipArc?.active) stdSawWhipArc = true;
    });
    expect(stdMaxDashX, 'Standard Daggers Crit nimble forward dash-hop >= 14px').toBeGreaterThanOrEqual(14);
    expect(stdSawWhipArc, 'Standard Daggers Crit curved whip-flick ribbon').toBe(true);
    expect(stdChoreo.getSnapshot().triggeredGates.some((g) => g.dodged)).toBe(true);

    const c3 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const lethalChoreo = new BattleChoreographer({ clock: c3, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    lethalChoreo.setHeresyTier('arch_heresy');
    const stepL = createStepper(c3, lethalChoreo);
    lethalChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', forceLethal: true, targetHp: 80, targetMaxHp: 180 });
    let collapsedMidAir = false;
    stepL(6200, 12, (s) => { if (s.deathBeat === 'flat' && s.defender.airborneLiftPx > 2) collapsedMidAir = true; });
    const lEnd = lethalChoreo.getSnapshot();
    expect(collapsedMidAir).toBe(false);
    expect(lEnd.deathBeat).toBe('flat');
    expect(lEnd.defender.x).toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 55);
    expect(lEnd.defender.airborneLiftPx).toBe(0);

    const c4 = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const surrChoreo = new BattleChoreographer({ clock: c4, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    surrChoreo.setHeresyTier('heresy');
    const stepS = createStepper(c4, surrChoreo);
    surrChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    stepS(2300, 12);
    expect(surrChoreo.getSnapshot().attacker.facing).toBe(-1);
    expect(surrChoreo.requestSurrender()).toBe('queued');
    expect(surrChoreo.isPendingSurrender()).toBe(true);
    let startedEarly = false;
    stepS(6800, 16, (s) => {
      if (s.surrenderRunning && (s.actionRunning || s.attacker.facing !== 1 || Math.abs(s.attacker.x - DESKTOP_HERO_X) > 1.5)) startedEarly = true;
    });
    expect(startedEarly).toBe(false);
    expect(surrChoreo.isSurrenderRunning() || surrChoreo.isSurrenderHeld()).toBe(true);
  }, 20_000);
});

describe('Pass 2B-H9b — 5. Folded Bow Polish Regressions (Rightward Re-Centered Rain & Cast-Recoil Footwork)', () => {
  it('FOLDED BOW FIX 1 — Bow Heresy 30-arrow rain is centered rightward on mid-backpedal defender with 0 bimodal gap', () => {
    expect(BOW_HERESY_RAIN_ARROW_COUNT).toBeGreaterThanOrEqual(28);
    expect(BOW_HERESY_RAIN_ARROW_COUNT).toBeLessThanOrEqual(32);
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'bow', defenderArchetype: 'Humanoid', lanePreset: 'desktop' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    const seenRainImpactX: number[] = [];
    const seenRainAngles: number[] = [];
    step(3600, 8, (s) => {
      const bh = s.bowHeresy;
      if (!bh) return;
      for (const a of bh.arrows) {
        if (a.kind === 'rain' && a.progress >= 0.88) {
          seenRainImpactX.push(a.x);
          seenRainAngles.push(a.angleRad);
        }
      }
    });
    seenRainImpactX.sort((a, b) => a - b);
    expect(seenRainImpactX.length).toBeGreaterThanOrEqual(20);
    const meanX = seenRainImpactX.reduce((acc, x) => acc + x, 0) / seenRainImpactX.length;
    expect(meanX, 'rain mean X cleanly right of defenderStartX').toBeGreaterThan(DESKTOP_ENEMY_X + 14);
    expect(seenRainImpactX[0]!, 'wide fan reaches ahead of defender').toBeLessThanOrEqual(DESKTOP_ENEMY_X - 20);
    expect(seenRainImpactX[seenRainImpactX.length - 1]!, 'wide fan reaches well behind backpedaling defender').toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 54);
    let maxGap = 0;
    for (let i = 1; i < seenRainImpactX.length; i += 1) {
      maxGap = Math.max(maxGap, seenRainImpactX[i]! - seenRainImpactX[i - 1]!);
    }
    expect(maxGap, 'zero bimodal empty gap across wide continuous fan').toBeLessThanOrEqual(14);
    expect(Math.max(...seenRainAngles) - Math.min(...seenRainAngles), 'organic angular spread').toBeGreaterThanOrEqual(0.24);
  });

  it('FOLDED BOW FIX 2 — Bow Standard Crit Cast-Recoil return drives genuine lifted 2-bone Leg IK steps (0 sub-floor, FloatingCaster safe)', () => {
    const bgHex = '#100e18'; const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', attackerArchetype: 'Humanoid', defenderArchetype: 'Humanoid', lanePreset: 'desktop' });
    choreo.setHeresyTier('none');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    let minHeroX = DESKTOP_HERO_X;
    let sawLiftedFrontBoot = false; let sawLiftedRearBoot = false; let sawFootStrideDelta = false;
    let maxFrontAnkleY = -Infinity; let maxBackAnkleY = -Infinity; let checkedSubFloor = false;
    const baseFrontAnkleX = choreo.getSnapshot().attacker.frame.frontLegLocal.ankleX;

    step(5200, 8, (s) => {
      if (s.attacker.x < minHeroX) minHeroX = s.attacker.x;
      const legOv = choreo.getAttackerRig().getLegOverride();
      if (s.actionElapsedMs >= 3380 && s.actionElapsedMs <= 3720 && s.attacker.x < DESKTOP_HERO_X - 0.1) {
        if (legOv && (legOv.frontBootLiftPx ?? 0) > 1.8) sawLiftedFrontBoot = true;
        if (legOv && (legOv.rearBootLiftPx ?? 0) > 1.8) sawLiftedRearBoot = true;
        if (Math.abs(s.attacker.frame.frontLegLocal.ankleX - baseFrontAnkleX) > 1.5) sawFootStrideDelta = true;
        maxFrontAnkleY = Math.max(maxFrontAnkleY, s.attacker.frame.frontLegLocal.ankleY);
        maxBackAnkleY = Math.max(maxBackAnkleY, s.attacker.frame.backLegLocal.ankleY);
        if (!checkedSubFloor && legOv && (legOv.frontBootLiftPx ?? 0) > 1.8) {
          checkedSubFloor = true;
          comp.clear(bgHex);
          renderSolvedSkeleton(comp, s.attacker.frame, { biomeRimHex: '#8fa6c2', skipContactShadow: true });
          expect(countSubFloorPixels(comp, bgAbgr), '0 sub-floor sole bleed during recoil step').toEqual({ color: 0, light: 0 });
        }
      }
    });
    expect(DESKTOP_HERO_X - minHeroX).toBeGreaterThanOrEqual(3.0);
    expect(sawLiftedFrontBoot && sawLiftedRearBoot && sawFootStrideDelta).toBe(true);
    expect(maxFrontAnkleY).toBeLessThanOrEqual(0);
    expect(maxBackAnkleY).toBeLessThanOrEqual(0);
    expect(choreo.getSnapshot().attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(choreo.getAttackerRig().getLegOverride()).toBeNull();
  });
});
