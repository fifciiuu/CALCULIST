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
import { DAGGERS_CRIT_CLIP } from '../src/presentation/render/clips/daggers_clips.ts';
import {
  DAGGERS_HERESY_BLINK1_END_MS,
  DAGGERS_HERESY_BLINK1_START_MS,
  DAGGERS_HERESY_BLINK2_END_MS,
  DAGGERS_HERESY_BLINK2_START_MS,
  DAGGERS_HERESY_CRIT_CLIP,
  DAGGERS_HERESY_DURATION_MS,
  DAGGERS_HERESY_GLINT_END_MS,
  DAGGERS_HERESY_GLINT_START_MS,
  DAGGERS_HERESY_HIT1_ABS_MS,
  DAGGERS_HERESY_HIT2_ABS_MS,
  DAGGERS_HERESY_HIT3_ABS_MS,
  DAGGERS_HERESY_HIT4_ABS_MS,
  DAGGERS_HERESY_HIT5_ABS_MS,
  DAGGERS_HERESY_PREFIX_END_MS,
} from '../src/presentation/render/clips/daggers_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { DAGGERS_HERESY_PINNED_COUNT, renderDaggersHeresyFx } from '../src/presentation/render/daggers_heresy_fx.ts';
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

describe('Pass 2B-H9 — 1. Registration, Verbatim Hits 1-2 Prefix & Sole Astral Orb Fallback', () => {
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
    expect(THROWING_DAGGERS_HERESY_CRIT.hits[3]!.freezeMs).toBe(160);
    expect(THROWING_DAGGERS_HERESY_CRIT.hits[4]!.freezeMs).toBe(260);
    expect(DAGGERS_HERESY_BLINK1_END_MS - DAGGERS_HERESY_BLINK1_START_MS).toBe(ECLIPSE_WARP_CROSSUP_MS);
    expect(DAGGERS_HERESY_BLINK2_END_MS - DAGGERS_HERESY_BLINK2_START_MS).toBe(ECLIPSE_WARP_RETURN_MS);

    const simMs = getActionTotalDurationMs(THROWING_DAGGERS_HERESY_CRIT);
    const freezeMs = THROWING_DAGGERS_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(simMs).toBe(DAGGERS_HERESY_DURATION_MS);
    expect(simMs + freezeMs).toBeGreaterThanOrEqual(5600);
    expect(simMs + freezeMs).toBeLessThanOrEqual(6600);

    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('throwing_daggers', 'heresy_crit')).toBe(DAGGERS_HERESY_CRIT_CLIP);
    expect(DAGGERS_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    const stdPrefix = DAGGERS_CRIT_CLIP.keyframes.filter((k) => k.tMs <= DAGGERS_HERESY_PREFIX_END_MS);
    const heresyPrefix = DAGGERS_HERESY_CRIT_CLIP.keyframes.filter((k) => k.tMs <= DAGGERS_HERESY_PREFIX_END_MS);
    expect(heresyPrefix).toHaveLength(stdPrefix.length);
    for (let i = 0; i < stdPrefix.length; i += 1) {
      const a = heresyPrefix[i]!; const b = stdPrefix[i]!;
      expect({ ...a, expressiveSwing: b.expressiveSwing }).toEqual(b);
    }

    const bespokeIds = new Set<WeaponId>(['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'wand', 'tome', 'bow', 'throwing_daggers']);
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = bespokeIds.has(weaponId);
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
      expect(res.script.id, weaponId).toBe(isBespoke ? `${weaponId}_heresy_crit` : getWeaponById(weaponId).critScript.id);
    }
  });
});

describe('Pass 2B-H9 — 2. 4ms VIOL 0 (facing = +1 & -1), Safe Ceiling, 0 Sub-Floor, 0 Warp Connecting Line & Jagged Detonation', () => {
  it('enforces VIOL 0 (<= 0.65 rad wrist cap) at 4ms across all 5 skeletons, aims [-0.46, +0.24], and both facing = +1 and -1', () => {
    expect(WEAPON_PHYSICS_PROFILES.throwing_daggers.wristLockCapRad).toBe(0.65);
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

  it('renders 3 pinned tethered knives, razor cut-line, wrist-snap sparks, 0-line eclipse warp, and jagged unwashed chain-detonation with 0 sub-floor bleed', () => {
    const bgHex = '#100e18'; const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });

    comp.clear(bgHex);
    renderDaggersHeresyFx(comp, {
      active: true, weaponVisual: null, acrobaticBlur: null, flightKnives: [],
      pinnedKnives: [
        { active: true, index: 0, x: 360, y: 174, angleRad: -0.24, pulseIntensity: 0.7 },
        { active: true, index: 1, x: 374, y: 178, angleRad: 0.2, pulseIntensity: 0.7 },
        { active: true, index: 2, x: 366, y: 192, angleRad: -0.08, pulseIntensity: 0.7 },
      ],
      tethersActive: true, tetherPulse: 0.8,
      cutLine: { active: true, centerX: 366, centerY: 168, halfWidthPx: 18, slashProgress: 0.3, pulseIntensity: 0.8 },
      wristSnap: { active: true, mainX: 106, mainY: 190, offX: 126, offY: 188, progress: 0.25 },
      detonation: { active: false, x: 0, y: 0, progress: 1, radiusScale: 1 },
      tier: 'heresy', simTimeMs: 2400, seed: 0xd9a1,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    expect(countRegionPixels(comp, bgAbgr, 344, 158, 390, 204), 'pinned knives + crimson tethers + cut-line').toBeGreaterThan(120);
    expect(countRegionPixels(comp, bgAbgr, 96, 178, 138, 200), 'Hero wrist-snap palm sparks').toBeGreaterThan(30);

    comp.clear(bgHex);
    const detX = DESKTOP_ENEMY_X; const detY = 188;
    renderDaggersHeresyFx(comp, {
      active: true, weaponVisual: null, acrobaticBlur: null, flightKnives: [], pinnedKnives: [],
      tethersActive: false, tetherPulse: 0,
      cutLine: { active: false, centerX: 0, centerY: 0, halfWidthPx: 14, slashProgress: 1, pulseIntensity: 0 },
      wristSnap: { active: false, mainX: 0, mainY: 0, offX: 0, offY: 0, progress: 1 },
      detonation: { active: true, x: detX, y: detY, progress: 0.34, radiusScale: 1.05 },
      tier: 'heresy', simTimeMs: 3010, seed: 0xd9a1,
    });
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
    const dcx = toPx(detX) - comp.bufferOriginX; const dcy = toPx(detY) - comp.bufferOriginY;
    expect(comp.colorPixels[dcy * comp.width + dcx], 'unwashed #08070d void core').toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[dcy * comp.width + dcx], '0 void-core light washout').toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(80);
    const radii: number[] = [];
    for (let deg = 0; deg < 360; deg += 10) {
      const a = (deg * Math.PI) / 180; let maxR = 0;
      for (let r = 4; r <= 78; r += 1) {
        const px = Math.round(dcx + Math.cos(a) * r); const py = Math.round(dcy + Math.sin(a) * r);
        if (px >= 0 && px < comp.width && py >= 0 && py < comp.height && (comp.colorPixels[py * comp.width + px] ?? bgAbgr) !== bgAbgr) maxR = r;
      }
      radii.push(maxR);
    }
    expect(Math.max(...radii) - Math.min(...radii), 'jagged starburst radius variance (0 soap-bubble ring)').toBeGreaterThanOrEqual(18);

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

describe('Pass 2B-H9 — 3. 5-Skeleton Desktop & Portrait Crimson Tether Execution Invariants', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes 3 tethered knives -> 160ms cross-up behind target -> Hit-4 slash & knee-buckle -> 110ms warp return -> Hit-5 wrist-snap detonation on ${preset}`, () => {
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

        let sawVaultTuck = false; let sawGuardBreak = false; let saw3PinnedTethered = false;
        let sawBlink1MidInvisible = false; let sawCrossupBehindTarget = false; let sawBladeGlint = false; let sawFailedSidestep = false;
        let sawHit4CutLine = false; let sawKneeBuckle = false; let kneeBuckleLifted = false;
        let sawBlink2MidInvisible = false; let sawBlink2CrossScreenHop = false;
        let sawWristSnap = false; let sawDetonation = false; let detonationEndMs = 0; let defenderReturnedToStandMs = 0;
        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        const biome = BIOMES[0]!;
        let renderedSceneCount = 0;
        let maxCamAbs = 0; let maxDefX = enemyHomeX; let maxHit3Stagger = 0;
        const basePelvisDrop = choreo.getSnapshot().defender.frame.pose.pelvisDropPx;

        step(6200, 12, (s) => {
          maxCamAbs = Math.max(maxCamAbs, Math.abs(s.camera.x));
          const t = s.actionElapsedMs;
          const dh = s.daggersHeresy;
          if (arch === 'Humanoid' && (Math.abs(t - 1500) < 12 || Math.abs(t - 2310) < 12 || Math.abs(t - 2980) < 12)) {
            comp.clear('#100e18');
            renderBattleScene(comp, s, { biome, pools, drawBackdrop: (c) => c.clear('#100e18') });
            renderedSceneCount += 1;
          }
          if (s.defender.x > maxDefX) maxDefX = s.defender.x;
          expect(s.attacker.x, `${preset}/${arch} hero in viewport`).toBeGreaterThanOrEqual(minBoundX + 4);
          expect(s.attacker.x, `${preset}/${arch} hero right in viewport`).toBeLessThanOrEqual(maxBoundX - 4);
          expect(s.attacker.frame.sockets.head.y, `${preset}/${arch} below safe ceiling`).toBeGreaterThanOrEqual(safeCeil - 4);

          if (t >= 400 && t <= 950 && s.attacker.airborneLiftPx > 4) sawVaultTuck = true;
          if (t >= DAGGERS_HERESY_HIT3_ABS_MS && t < DAGGERS_HERESY_HIT4_ABS_MS) maxHit3Stagger = Math.max(maxHit3Stagger, s.defender.x - enemyHomeX);
          if (t >= DAGGERS_HERESY_BLINK1_START_MS + 60 && t <= DAGGERS_HERESY_BLINK1_END_MS - 60 && (s.attacker.renderAlpha ?? 1) === 0) sawBlink1MidInvisible = true;
          if (t >= DAGGERS_HERESY_BLINK1_END_MS + 20 && t < DAGGERS_HERESY_BLINK2_START_MS - 20) {
            if (s.attacker.x > s.defender.x && s.attacker.facing === -1) sawCrossupBehindTarget = true;
            if ((dh?.weaponVisual?.heavyGlintProgress ?? 0) > 0.05 && t >= DAGGERS_HERESY_GLINT_START_MS && t <= DAGGERS_HERESY_GLINT_END_MS + 16) sawBladeGlint = true;
          }
          if (t >= DAGGERS_HERESY_HIT4_ABS_MS + 80 && t < DAGGERS_HERESY_HIT5_ABS_MS - 20) {
            if (s.defender.airborneLiftPx > 0.5) kneeBuckleLifted = true;
            if (s.defender.frame.pose.pelvisDropPx > basePelvisDrop + 2.0) sawKneeBuckle = true;
            if (dh?.cutLine.active && dh.pinnedKnives.length === DAGGERS_HERESY_PINNED_COUNT) sawHit4CutLine = true;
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
          if (t > DAGGERS_HERESY_HIT5_ABS_MS + 400 && defenderReturnedToStandMs === 0 && Math.abs(s.defender.x - enemyHomeX) < 3) {
            defenderReturnedToStandMs = t;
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
        expect(sawVaultTuck, `${preset}/${arch} acrobatic vault tuck`).toBe(true);
        expect(sawGuardBreak, `${preset}/${arch} Hit-3 desperate_guard_break`).toBe(true);
        expect(saw3PinnedTethered, `${preset}/${arch} 3 embedded tethered knives`).toBe(true);
        expect(sawBlink1MidInvisible, `${preset}/${arch} Blink #1 fighterAlpha === 0`).toBe(true);
        expect(sawCrossupBehindTarget, `${preset}/${arch} hero strictly behind defender facing=-1`).toBe(true);
        expect(sawBladeGlint, `${preset}/${arch} blade-locked reverse-grip glint`).toBe(true);
        expect(sawFailedSidestep, `${preset}/${arch} panicked failed_sidestep`).toBe(true);
        expect(sawHit4CutLine, `${preset}/${arch} live-tracking cut-line + 3 pinned knives`).toBe(true);
        expect(sawKneeBuckle, `${preset}/${arch} Hit-4 knee-drop buckle`).toBe(true);
        expect(kneeBuckleLifted, `${preset}/${arch} knee-buckle liftPx === 0`).toBe(false);
        expect(sawBlink2MidInvisible, `${preset}/${arch} Blink #2 fighterAlpha === 0`).toBe(true);
        expect(sawBlink2CrossScreenHop, `${preset}/${arch} zero cross-screen hop`).toBe(false);
        expect(sawWristSnap, `${preset}/${arch} Hit-5 arrival wrist-snap`).toBe(true);
        expect(sawDetonation, `${preset}/${arch} Hit-5 jagged chain-detonation`).toBe(true);
        expect(detonationEndMs - DAGGERS_HERESY_HIT5_ABS_MS).toBeLessThanOrEqual(DAGGERS_HERESY_DETONATION_DURATION_MS + 24);
        const expHit3 = preset === 'portrait' ? DAGGERS_HERESY_HIT3_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT3_STAGGER_DESKTOP_PX[arch];
        const expHit4 = preset === 'portrait' ? DAGGERS_HERESY_HIT4_KNEE_STAGGER_PORTRAIT_PX[arch] : DAGGERS_HERESY_HIT4_KNEE_STAGGER_DESKTOP_PX[arch];
        const plan = computeDaggersHeresyDefenderSkidPlan({ archetype: arch, lanePreset: preset, startX: enemyHomeX + expHit4, defenderWeapon: null });
        expect(DAGGERS_HERESY_DETONATION_DURATION_MS, 'explosion ends strictly before defender catch-footing').toBeLessThan(plan.durationMs + DAGGERS_HERESY_CATCH_FOOTING_MS);
        const expSkid = Math.min(plan.availableRunwayPx, preset === 'portrait' ? DAGGERS_HERESY_SKID_TARGET_PORTRAIT_PX[arch] : DAGGERS_HERESY_SKID_TARGET_DESKTOP_PX[arch]);
        expect(maxHit3Stagger, `${preset}/${arch} Hit-3 stagger`).toBeGreaterThanOrEqual(Math.min(expHit3, plan.availableRunwayPx) - 1.5);
        expect(maxDefX - (enemyHomeX + expHit4), `${preset}/${arch} Hit-5 blast skid`).toBeGreaterThanOrEqual(expSkid - 3);

        if (arch === 'Humanoid') expect(renderedSceneCount, `${preset} full renderBattleScene beats`).toBeGreaterThanOrEqual(3);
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

describe('Pass 2B-H9 — 4. Undodgeable Parity, Layer 4 #ffffff Flash, [L] Lethal Lock & [S] Surrender', () => {
  it('enforces undodgeable Daggers Heresy vs dodgeable Standard crit, Layer 4 #ffffff flash, [L] lethal supine lock & [S] pendingSurrender home wait', () => {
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
    stepStd(5200, 12);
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

describe('Pass 2B-H9 — 5. Folded Bow Polish Regressions (Wide-Fan Rain & Cast-Recoil Footwork Steps)', () => {
  it('FOLDED BOW FIX 1 — Bow Heresy rain (28-32 arrows) radiates across one continuous wide fan ahead/on/behind defender with zero bimodal column gap', () => {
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
    expect(seenRainImpactX[0]!, 'wide fan reaches ahead of defender').toBeLessThanOrEqual(DESKTOP_ENEMY_X - 24);
    expect(seenRainImpactX[seenRainImpactX.length - 1]!, 'wide fan reaches past defender').toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 34);
    let maxGap = 0;
    for (let i = 1; i < seenRainImpactX.length; i += 1) {
      maxGap = Math.max(maxGap, seenRainImpactX[i]! - seenRainImpactX[i - 1]!);
    }
    expect(maxGap, 'zero bimodal empty gap across wide continuous fan').toBeLessThanOrEqual(14);
    const minAng = Math.min(...seenRainAngles); const maxAng = Math.max(...seenRainAngles);
    expect(maxAng - minAng, 'organic angular spread radiating from single sky-split apex').toBeGreaterThanOrEqual(0.24);
  });

  it('FOLDED BOW FIX 2 — Bow Standard Crit Cast-Recoil return drives genuine lifted 2-bone Leg IK steps (0 moonwalk slide, 0 sub-floor sole bleed, FloatingCaster hover safe)', () => {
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
    const baseFrame = choreo.getSnapshot().attacker.frame;
    const baseFrontAnkleX = baseFrame.frontLegLocal.ankleX;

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
    expect(DESKTOP_HERO_X - minHeroX, 'Bow Crit recoil kicked Hero back').toBeGreaterThanOrEqual(3.0);
    expect(sawLiftedFrontBoot, 'front boot visibly lifts on recoil forward recovery').toBe(true);
    expect(sawLiftedRearBoot, 'rear boot visibly lifts on recoil forward recovery').toBe(true);
    expect(sawFootStrideDelta, 'nonzero foot stride delta during recoil return').toBe(true);
    expect(maxFrontAnkleY, 'front sole never penetrates floor').toBeLessThanOrEqual(0);
    expect(maxBackAnkleY, 'back sole never penetrates floor').toBeLessThanOrEqual(0);
    expect(choreo.getSnapshot().attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(choreo.getAttackerRig().getLegOverride()).toBeNull();

    const fcClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const fcChoreo = new BattleChoreographer({ clock: fcClock, pools: createRenderPools(), attackerWeapon: 'bow', attackerArchetype: 'FloatingCaster', defenderArchetype: 'Humanoid', lanePreset: 'desktop' });
    const fcStep = createStepper(fcClock, fcChoreo);
    fcChoreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let floatingGotLegStep = false;
    fcStep(5200, 12, () => {
      const ov = fcChoreo.getAttackerRig().getLegOverride();
      if (ov && ((ov.frontBootLiftPx ?? 0) > 0.05 || (ov.rearBootLiftPx ?? 0) > 0.05)) floatingGotLegStep = true;
    });
    expect(floatingGotLegStep, 'FloatingCaster skips bipedal recoil steps').toBe(false);
  });
});
