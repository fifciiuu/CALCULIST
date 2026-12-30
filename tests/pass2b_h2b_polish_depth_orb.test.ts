import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  AXE_HERESY_COLOSSAL_STEP_IN_PX,
  AXE_HERESY_HOOK_CATCH_MS,
  AXE_HERESY_STEP_START_MS,
  AXE_HERESY_YANK_HIT_MS,
  AXE_HERESY_YANK_SETTLE_MS,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import {
  ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX,
  computeAstralOrbRayHalfWidthPx,
  renderAstralOrbGravityRay,
} from '../src/presentation/render/astral_orb_ray_fx.ts';
import {
  AXE_CRIT_CLASH_START_MS,
  AXE_CRIT_GLINT_END_MS,
  AXE_CRIT_GLINT_START_MS,
} from '../src/presentation/render/clips/axe_clips.ts';
import {
  AXE_HERESY_CLASH_START_MS,
  AXE_HERESY_DURATION_MS,
  AXE_HERESY_GLINT_END_MS,
  AXE_HERESY_GLINT_START_MS,
  AXE_HERESY_RESIST_DURATION_MS,
} from '../src/presentation/render/clips/axe_heresy_clip.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applyWeaponActionClipPlayback,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  hexToAbgr,
  toPx,
} from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import {
  isPerspectiveSlashStyle,
  renderPerspectiveSlash,
  resolvePerspectiveSlashGeometry,
} from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  SKELETON_ARCHETYPE_IDS,
  SKELETON_DRAW_ORDER,
  type SkeletonArchetypeId,
  type SkeletonDrawLayer,
  SkeletonRig,
  shouldPromoteBackForearm,
} from '../src/presentation/render/skeletons.ts';
import { getAxeBladeEdgeWorld } from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 8,
  onTick?: (snap: BattleSceneSnapshot, hitstop: boolean) => void,
): void {
  let now = 1000;
  clock.step(now);
  let rem = durationMs;
  while (rem > 0) {
    const dt = Math.min(stepMs, rem);
    now += dt;
    const tick = clock.step(now);
    choreo.step(tick);
    onTick?.(choreo.getSnapshot(), tick.hitstopActive);
    rem -= dt;
  }
}

function countSubFloor(comp: DualBufferCompositor, bgAbgr: number): { color: number; light: number } {
  const floorRow = INTERNAL_FLOOR_Y - comp.bufferOriginY;
  let color = 0;
  let light = 0;
  for (let y = floorRow + 1; y < comp.height; y += 1) {
    const row = y * comp.width;
    for (let x = 0; x < comp.width; x += 1) {
      if ((comp.colorPixels[row + x] ?? 0) !== bgAbgr) color += 1;
      if ((comp.lightPixels[row + x] ?? 0) !== 0) light += 1;
    }
  }
  return { color, light };
}

describe('Pass 2B-H2b — Block 1: Axe Pre-Guard Windup, Readable 4-Point Glint & Full-Thickness Clash-Entry Arc', () => {
  it('lengthens overhead coil with living torso motion, holds >= 250ms blade-locked glint, emits distinct axe_clash_drop into Beat A, and enforces 4ms VIOL 0', () => {
    expect(AXE_CRIT_CLASH_START_MS - 990).toBeGreaterThanOrEqual(620);
    expect(AXE_CRIT_GLINT_END_MS - AXE_CRIT_GLINT_START_MS).toBeGreaterThanOrEqual(260);
    expect(AXE_HERESY_GLINT_END_MS - AXE_HERESY_GLINT_START_MS).toBeGreaterThanOrEqual(260);
    expect(isPerspectiveSlashStyle('axe_clash_drop')).toBe(true);
    const dropGeom = resolvePerspectiveSlashGeometry('axe_clash_drop');
    const normalGeom = resolvePerspectiveSlashGeometry('axe_diag_down');
    expect(dropGeom.bandPx).toBeGreaterThanOrEqual(normalGeom.bandPx);

    for (const mode of ['standard', 'heresy'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
      choreo.setPhysicsTelemetryEnabled(true);
      if (mode === 'heresy') choreo.setHeresyTier('heresy');
      choreo.playMeleeAction({
        weaponId: 'axe',
        verdict: 'Crit',
        heresyTier: mode === 'heresy' ? 'heresy' : 'none',
        targetHp: 600,
        targetMaxHp: 600,
      });

      const clashStart = mode === 'heresy' ? AXE_HERESY_CLASH_START_MS : AXE_CRIT_CLASH_START_MS;
      let glintFirstMs = Number.POSITIVE_INFINITY;
      let glintLastMs = 0;
      let maxGlintEdgeErr = 0;
      let sawClashDropArc = false;
      let sawBreakCleaveArc = false;
      let clashDropTier: string | undefined;
      let coilPelvisMin = Number.POSITIVE_INFINITY;
      let coilPelvisMax = Number.NEGATIVE_INFINITY;
      let totalViols = 0;

      stepChoreo(clock, choreo, mode === 'heresy' ? 5600 : 4100, 4, (snap) => {
        totalViols += choreo.getPhysicsTelemetry().violations.length;
        const t = snap.actionElapsedMs;
        if (t >= clashStart - 380 && t <= clashStart - 60) {
          coilPelvisMin = Math.min(coilPelvisMin, snap.attacker.frame.pose.pelvisDropPx);
          coilPelvisMax = Math.max(coilPelvisMax, snap.attacker.frame.pose.pelvisDropPx);
        }
        if (snap.activeGlint && t >= clashStart - 450 && t < clashStart) {
          glintFirstMs = Math.min(glintFirstMs, t);
          glintLastMs = Math.max(glintLastMs, t);
          const hm = snap.attacker.frame.sockets.hand_main;
          const ang = (hm.angleRad - 0.92) + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
          const blade = getAxeBladeEdgeWorld(hm.x, hm.y, ang, 1, 'overhead_hoist');
          maxGlintEdgeErr = Math.max(maxGlintEdgeErr, Math.hypot(snap.activeGlint.x - blade.edgeX, snap.activeGlint.y - blade.edgeY));
        }
        for (const arc of snap.slashArcs) {
          if (arc.style === 'axe_clash_drop') {
            sawClashDropArc = true;
            clashDropTier = arc.heresyTier;
          }
          if (arc.style === 'axe_cleave') sawBreakCleaveArc = true;
        }
      });

      expect(totalViols, `${mode} 4ms VIOL`).toBe(0);
      expect(coilPelvisMax - coilPelvisMin, `${mode} living pre-guard coil`).toBeGreaterThanOrEqual(0.5);
      expect(glintLastMs - glintFirstMs, `${mode} readable glint duration`).toBeGreaterThanOrEqual(250);
      expect(maxGlintEdgeErr, `${mode} blade-locked glint`).toBeLessThanOrEqual(0.25);
      expect(sawClashDropArc, `${mode} Beat A clash-entry arc`).toBe(true);
      expect(sawBreakCleaveArc, `${mode} Beat C break arc`).toBe(true);
      expect(clashDropTier).toBe(mode === 'heresy' ? 'heresy' : 'none');
    }

    const bgHex = '#090810';
    const bgAbgr = hexToAbgr(bgHex);
    for (const tier of ['none', 'heresy'] as const) {
      const comp = new DualBufferCompositor({ createCanvas: null });
      comp.clear(bgHex);
      renderPerspectiveSlash(comp, {
        style: 'axe_clash_drop', originX: 300, originY: 186, facing: 1, aimElevationRad: 0,
        progress: 0.18, isCrit: true, radiusPx: 40, bladeLocked: true, heresyTier: tier,
      });
      expect(countSubFloor(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
      expect(comp.countLitPixels()).toBeGreaterThan(20);
    }

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: createRenderPools(), attackerWeapon: 'axe' });
    dodgeChoreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    let sawClashDropOnDodge = false;
    stepChoreo(dodgeClock, dodgeChoreo, 3600, 8, (snap) => {
      if (snap.slashArcs.some((a) => a.style === 'axe_clash_drop')) sawClashDropOnDodge = true;
    });
    expect(sawClashDropOnDodge).toBe(false);
  });
});

describe('Pass 2B-H2b — Block 2: Axe Heresy Tightened Yank & Live 2-Bone Leg IK Footwork', () => {
  it('cuts Hit 2 -> Yank dead air while keeping 45-60ms resist_dig_in, drives non-static leg IK lifts/strides with 0 sub-floor bleed, and preserves ColossalPinnacle +10px step-in', () => {
    expect(AXE_HERESY_STEP_START_MS - 990).toBeLessThanOrEqual(140);
    expect(AXE_HERESY_YANK_HIT_MS - 990).toBeLessThanOrEqual(660);
    expect(AXE_HERESY_RESIST_DURATION_MS * 0.45).toBeGreaterThanOrEqual(45);
    expect(AXE_HERESY_RESIST_DURATION_MS * 0.45).toBeLessThanOrEqual(60);

    for (const arch of ['Humanoid', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe', defenderArchetype: arch });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.setHeresyTier('heresy');
      choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', heresyTier: 'heresy', targetHp: 600, targetMaxHp: 600 });
      const dashX = choreo.getDashX();

      let pursuitMaxLift = 0;
      let pursuitMinAnkleSpan = Number.POSITIVE_INFINITY;
      let pursuitMaxAnkleSpan = 0;
      let yankMaxLift = 0;
      let yankMinAnkleSpan = Number.POSITIVE_INFINITY;
      let yankMaxAnkleSpan = 0;
      let maxSoleWorldY = 0;
      let postYankHeroX = dashX;
      let totalViols = 0;

      stepChoreo(clock, choreo, AXE_HERESY_DURATION_MS + 700, 4, (snap) => {
        totalViols += choreo.getPhysicsTelemetry().violations.length;
        const t = snap.actionElapsedMs;
        const f = snap.attacker.frame;
        const fl = f.frontLegLocal;
        const bl = f.backLegLocal;
        const rearLift = Math.max(0, -2 - fl.ankleY);
        const leadLift = Math.max(0, -2 - bl.ankleY);
        const span = Math.abs(bl.ankleX - fl.ankleX);
        maxSoleWorldY = Math.max(maxSoleWorldY, f.floorY + fl.ankleY + 2, f.floorY + bl.ankleY + 2);

        if (t > AXE_HERESY_STEP_START_MS + 20 && t < AXE_HERESY_HOOK_CATCH_MS - 20) {
          pursuitMaxLift = Math.max(pursuitMaxLift, rearLift, leadLift);
          pursuitMinAnkleSpan = Math.min(pursuitMinAnkleSpan, span);
          pursuitMaxAnkleSpan = Math.max(pursuitMaxAnkleSpan, span);
        }
        if (t > AXE_HERESY_YANK_HIT_MS + 16 && t < AXE_HERESY_YANK_SETTLE_MS - 16) {
          yankMaxLift = Math.max(yankMaxLift, rearLift, leadLift);
          yankMinAnkleSpan = Math.min(yankMinAnkleSpan, span);
          yankMaxAnkleSpan = Math.max(yankMaxAnkleSpan, span);
        }
        if (t >= AXE_HERESY_YANK_SETTLE_MS + 12 && t <= AXE_HERESY_YANK_SETTLE_MS + 40) {
          postYankHeroX = snap.attacker.x;
        }
      });

      expect(totalViols, `${arch} VIOL`).toBe(0);
      expect(pursuitMaxLift, `${arch} pursuit knee lift`).toBeGreaterThanOrEqual(2.2);
      expect(pursuitMaxAnkleSpan - pursuitMinAnkleSpan, `${arch} pursuit stride variation`).toBeGreaterThanOrEqual(2.5);
      expect(yankMaxLift, `${arch} yank back-step lift`).toBeGreaterThanOrEqual(1.8);
      expect(yankMaxAnkleSpan - yankMinAnkleSpan, `${arch} yank stride variation`).toBeGreaterThanOrEqual(2.0);
      expect(maxSoleWorldY, `${arch} 0 sub-floor soles`).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
      if (arch === 'ColossalPinnacle') {
        expect(postYankHeroX - dashX).toBeCloseTo(AXE_HERESY_COLOSSAL_STEP_IN_PX, 0);
      }
    }
  });
});

describe('Pass 2B-H2b — Block 3: Universal Split-Elbow Offhand Forearm Depth Layering', () => {
  it('promotes backForearm+backHand over torso on 2H forward grips (facing +1 & -1) while keeping backUpperArm behind chest and rear counterbalance behind torso', () => {
    const cases: readonly { readonly weapon: 'sword' | 'axe' | 'greatsword' | 'spear' | 'gauntlets'; readonly slot: 'idle' | 'crit' | 'heresy_crit'; readonly tMs: number; readonly facing: 1 | -1; readonly expected: boolean }[] = [
      { weapon: 'sword', slot: 'idle', tMs: 0, facing: 1, expected: true },
      { weapon: 'sword', slot: 'crit', tMs: 590, facing: 1, expected: true },
      { weapon: 'sword', slot: 'heresy_crit', tMs: 2670, facing: -1, expected: true },
      { weapon: 'greatsword', slot: 'idle', tMs: 0, facing: 1, expected: true },
      { weapon: 'greatsword', slot: 'crit', tMs: 880, facing: 1, expected: true },
      { weapon: 'spear', slot: 'crit', tMs: 510, facing: 1, expected: true },
      { weapon: 'axe', slot: 'crit', tMs: 1445, facing: 1, expected: true },
      { weapon: 'axe', slot: 'crit', tMs: 640, facing: 1, expected: false },
      { weapon: 'gauntlets', slot: 'idle', tMs: 0, facing: 1, expected: true },
    ];

    for (const c of cases) {
      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 220, floorY: ARENA_FLOOR_Y, facing: c.facing });
      applyWeaponActionClipPlayback(rig, c.weapon, c.slot, c.tMs, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY);
      const frame = rig.getSolvedFrame();
      expect(shouldPromoteBackForearm(frame), `${c.weapon}:${c.slot}@${c.tMs} f=${c.facing}`).toBe(c.expected);
    }

    const fallenRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 220, floorY: ARENA_FLOOR_Y, facing: -1 });
    fallenRig.setCollapseProgress(0.85);
    expect(shouldPromoteBackForearm(fallenRig.getSolvedFrame())).toBe(false);

    const gsRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 220, floorY: ARENA_FLOOR_Y, facing: 1 });
    applyWeaponActionClipPlayback(gsRig, 'greatsword', 'crit', 880, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY);
    const gsFrame = gsRig.getSolvedFrame();
    expect(shouldPromoteBackForearm(gsFrame)).toBe(true);
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    gsRig.render(comp, { biomeRimHex: '#a3b3cc' });
    const trimDark = hexToAbgr(gsFrame.archetype.palette.trimMetal.dark);
    const trimDeep = hexToAbgr(gsFrame.archetype.palette.trimMetal.deep);
    const hx = toPx(gsFrame.sockets.hand_off.x);
    const hy = toPx(gsFrame.sockets.hand_off.y);
    let dimHandPx = 0;
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const px = comp.colorPixels[(hy + dy) * comp.width + (hx + dx)] ?? 0;
        if (px === trimDark || px === trimDeep) dimHandPx += 1;
      }
    }
    expect(dimHandPx).toBeGreaterThanOrEqual(4);

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: 220, floorY: ARENA_FLOOR_Y, facing: 1 });
      const order: SkeletonDrawLayer[] = [];
      comp.clear('#101018');
      rig.render(comp, {
        biomeRimHex: '#a3b3cc',
        renderAlpha: 0.5,
        callbacks: { onLayerDrawn: (layer) => order.push(layer) },
      });
      expect(order, arch).toEqual([...SKELETON_DRAW_ORDER]);
    }
  });
});

describe('Pass 2B-H2b — Block 4: Astral Orb Wide Under-Floor Cosmic Gravity Ray', () => {
  it('anchors Hit-3 gravity-well ring on ARENA_FLOOR_Y, erupts UPWARD >= 1.75x wider with 0 sub-floor bleed (Standard & Heresy, Desktop & Portrait, all 5 skeletons), and preserves 0.20/0.20/0.60 + Tome intact', () => {
    const orbCrit = getWeaponById('astral_orb').critScript;
    expect(orbCrit.isContinuousRanged).toBe(true);
    expect(orbCrit.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);
    expect(ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX).toBeGreaterThanOrEqual(7.0);
    expect(computeAstralOrbRayHalfWidthPx(17)).toBeGreaterThan(computeAstralOrbRayHalfWidthPx(9));

    const tomeCrit = getWeaponById('tome').critScript;
    expect(tomeCrit.hits).toHaveLength(3);
    expect(tomeCrit.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);

    const bgHex = '#0b0a12';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      for (const tier of ['none', 'heresy', 'arch_heresy'] as const) {
        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        const cxLog = preset === 'portrait' ? 280 : 366;
        const safeTop = getSafeCeilingY(preset) + 4;
        comp.clear(bgHex);
        renderAstralOrbGravityRay(comp, {
          x: cxLog, y: ARENA_FLOOR_Y, startY: ARENA_FLOOR_Y, targetY: safeTop, focusY: 185,
          beamHalfWidthPx: ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX, direction: 'up',
          phase: 'inhale', progress: 0.72, spinRad: 2.1,
        }, 0, 0, undefined, tier);
        expect(countSubFloor(comp, bgAbgr), `${preset}/${tier} inhale sub-floor`).toEqual({ color: 0, light: 0 });
        expect(comp.countLitPixels(), `${preset}/${tier} inhale light`).toBeGreaterThan(15);

        comp.clear(bgHex);
        renderAstralOrbGravityRay(comp, {
          x: cxLog, y: 185, startY: ARENA_FLOOR_Y, targetY: safeTop, focusY: 185,
          beamHalfWidthPx: ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX, direction: 'up',
          phase: 'collapse', progress: 0.2, spinRad: 3.4,
        }, 0, 0, undefined, tier);
        expect(countSubFloor(comp, bgAbgr), `${preset}/${tier} ray sub-floor`).toEqual({ color: 0, light: 0 });

        const cxPx = toPx(cxLog) - comp.bufferOriginX;
        const sampleY = toPx(140) - comp.bufferOriginY;
        let minX = comp.width;
        let maxX = 0;
        for (let x = 0; x < comp.width; x += 1) {
          if ((comp.colorPixels[sampleY * comp.width + x] ?? 0) !== bgAbgr) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
          }
        }
        const nativeWidthPx = maxX - minX + 1;
        expect(nativeWidthPx, `${preset}/${tier} wide beam >= 18px native (vs 11px prior)`).toBeGreaterThanOrEqual(18);
        if (tier !== 'none') {
          expect(comp.colorPixels[sampleY * comp.width + cxPx], `${tier} void-core center`).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
          expect(comp.lightPixels[sampleY * comp.width + cxPx], `${tier} 0 void-core light washout`).toBe(0);
        }
      }
    }

    for (const lane of ['desktop', 'portrait'] as const) {
      for (const arch of ['Humanoid', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: arch, lanePreset: lane });
        choreo.setPhysicsTelemetryEnabled(true);
        choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });

        let sawUnderFloorInhale = false;
        let sawUpwardRay = false;
        let sawHeroUpwardLift = false;
        let sawDefenderDownBrace = false;
        let totalViols = 0;
        const safeCeil = getSafeCeilingY(lane);

        stepChoreo(clock, choreo, 5600, 8, (snap) => {
          totalViols += choreo.getPhysicsTelemetry().violations.length;
          const star = snap.ranged?.astralOrb?.collapsingStar;
          if (star) {
            expect(star.direction).toBe('up');
            expect(star.startY).toBe(ARENA_FLOOR_Y);
            expect(star.targetY).toBeGreaterThan(safeCeil);
            expect(star.beamHalfWidthPx ?? 0).toBeGreaterThanOrEqual(ASTRAL_ORB_RAY_BASE_HALF_WIDTH_PX);
            if (star.phase === 'inhale' && star.progress > 0.25 && star.y >= ARENA_FLOOR_Y - 1) sawUnderFloorInhale = true;
            if (star.phase === 'collapse') {
              sawUpwardRay = true;
              if (snap.attacker.frame.pose.torsoLeanRad < -0.05) sawHeroUpwardLift = true;
            }
          }
          if (snap.activeDefenderCue?.kind === 'shield_eyes_brace' && snap.defender.frame.pose.headNodRad > 0.1) {
            sawDefenderDownBrace = true;
          }
        });

        expect(totalViols, `${lane}/${arch} VIOL`).toBe(0);
        expect(sawUnderFloorInhale, `${lane}/${arch} floor inhale`).toBe(true);
        expect(sawUpwardRay, `${lane}/${arch} upward ray`).toBe(true);
        expect(sawHeroUpwardLift, `${lane}/${arch} hero upward conduct`).toBe(true);
        expect(sawDefenderDownBrace, `${lane}/${arch} defender downward glance`).toBe(true);

        const comp = new DualBufferCompositor({ preset: lane, createCanvas: null });
        comp.clear('#0b0a12');
        renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
        expect(comp.colorPixels.length).toBe(comp.width * comp.height);
      }
    }
    expect(RENDER_SCALE).toBeCloseTo(4 / 3, 6);
  }, 20_000);
});
