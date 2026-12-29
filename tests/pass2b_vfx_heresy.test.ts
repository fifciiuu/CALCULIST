import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type DamageType, type WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { isHitDodgedForAction } from '../src/presentation/battle/choreographer_fx.ts';
import { UNIVERSAL_READABILITY_SIGNALS } from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
  toPx,
} from '../src/presentation/render/compositor.ts';
import {
  OBSIDIAN_CRIMSON_ABGR,
  OBSIDIAN_CRIMSON_PALETTE,
  type HeresyCrackleSamplePoint,
  type HeresyVisualTier,
  coreHeresyTierToVisual,
  drawObsidianCrimsonDisc,
  renderHeresyArcCrackle,
  renderHeresyImpactBurst,
  resolveImpactPalette,
  resolveProjectilePalette,
  resolveSlashPalette,
  sampleHeresyArcCrackle,
} from '../src/presentation/render/heresy_vfx.ts';
import {
  ECLIPSE_WARP_CROSSUP_MS,
  ECLIPSE_WARP_PREVIEW_TOTAL_MS,
  ECLIPSE_WARP_RETURN_MS,
  createEclipseWarpSample,
  renderEclipseWarpStrips,
  sampleEclipseWarpStrips,
} from '../src/presentation/render/heresy_warp.ts';
import { renderPerspectiveSlash } from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { renderRangedBeamBolt } from '../src/presentation/render/wand_fx.ts';

function makeClockStepper(clock: MasterClock, choreo: BattleChoreographer): (totalMs: number, stepMs?: number) => void {
  let now = 1000;
  clock.step(now);
  return (totalMs: number, stepMs = 8) => {
    let rem = totalMs;
    while (rem > 0) {
      const dt = Math.min(stepMs, rem);
      now += dt;
      choreo.step(clock.step(now));
      rem -= dt;
    }
  };
}

function countColorMatches(comp: DualBufferCompositor, targets: readonly number[]): number {
  const px = comp.colorPixels;
  let hits = 0;
  for (let i = 0; i < px.length; i += 1) {
    const v = px[i] ?? 0;
    for (let k = 0; k < targets.length; k += 1) {
      if (v === targets[k]) {
        hits += 1;
        break;
      }
    }
  }
  return hits;
}

function countSubFloorNonBgPixels(comp: DualBufferCompositor, bgAbgr: number): { color: number; light: number } {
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

describe('Pass 2B-VFX — 1. Global OBSIDIAN_CRIMSON Dual-Buffer Contract', () => {
  it('maps core HeresyTier cleanly and enforces strict void-core vs outer-rim-only lightBuf split', () => {
    expect(coreHeresyTierToVisual('NONE')).toBe('none');
    expect(coreHeresyTierToVisual('HERESY')).toBe('heresy');
    expect(coreHeresyTierToVisual('ARCH_HERESY')).toBe('arch_heresy');

    const slashHer = resolveSlashPalette('heresy', 'hero_overdrive');
    const slashArch = resolveSlashPalette('arch_heresy', 'hero_overdrive');
    expect(slashHer.isHeresy).toBe(true);
    expect(slashHer.voidCoreHex).toBe('#08070d');
    expect(slashHer.rimHex).toBe('#ff172b');
    expect(slashArch.rimHex).toBe('#ff0028');
    expect(slashArch.rimBloomIntensity).toBeGreaterThan(slashHer.rimBloomIntensity);

    const projHer = resolveProjectilePalette('heresy', '#3fd2e8');
    expect(projHer.voidCoreHex).toBe('#08070d');
    expect(projHer.rimHex).toBe('#ff172b');

    const impHer = resolveImpactPalette('heresy', 'PHYSICAL', true);
    expect(impHer.ringBackingHex).toBe('#08070d');
    expect(impHer.sparkPrimaryHex).toBe('#ff172b');

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#1b1824';
    comp.clear(bgHex);
    const cx = 320;
    const cy = 180;
    drawObsidianCrimsonDisc(comp, cx, cy, 12, 'heresy', 1, true);

    const centerIdx = cy * comp.width + cx;
    expect(comp.colorPixels[centerIdx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[centerIdx]).toBe(0);

    const crimsonCount = countColorMatches(comp, [
      OBSIDIAN_CRIMSON_ABGR.rimElectric,
      OBSIDIAN_CRIMSON_ABGR.backGlowBright,
      OBSIDIAN_CRIMSON_ABGR.backGlowMid,
      OBSIDIAN_CRIMSON_ABGR.backGlowDeep,
    ]);
    expect(crimsonCount).toBeGreaterThan(80);
    expect(comp.countLitPixels()).toBeGreaterThan(60);
  });

  it('keeps Wand Heresy beam center pitch-black in colorBuf with zero additive lightBuf washout at core', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#181420');
    renderRangedBeamBolt(
      comp,
      { startX: 120, startY: 160, targetX: 360, targetY: 160, exitX: 460, exitY: 160, progress: 0.28, isCritOverdrive: true },
      0,
      0,
      undefined,
      'heresy',
    );
    const midX = toPx(240);
    const midY = toPx(160);
    const midIdx = midY * comp.width + midX;
    expect(comp.colorPixels[midIdx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[midIdx]).toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(100);

    const slashComp = new DualBufferCompositor({ createCanvas: null });
    slashComp.clear('#181420');
    renderPerspectiveSlash(
      slashComp,
      {
        style: 'sword_deep_cleave',
        originX: 220,
        originY: 170,
        facing: 1,
        aimElevationRad: 0,
        progress: 0.25,
        isCrit: true,
        radiusPx: 42,
        bladeLocked: true,
        heresyTier: 'heresy',
      },
    );
    expect(countColorMatches(slashComp, [OBSIDIAN_CRIMSON_ABGR.voidCore])).toBeGreaterThan(100);
    expect(countColorMatches(slashComp, [OBSIDIAN_CRIMSON_ABGR.rimElectric])).toBeGreaterThan(40);
    expect(slashComp.countLitPixels()).toBeGreaterThan(30);
  });
});

describe('Pass 2B-VFX — 2. Deterministic Zero-Alloc heresy_arc_crackle', () => {
  it('produces identical finite pixel-snapped bolts for identical seeds and intensifies for arch_heresy', () => {
    const ptsA: HeresyCrackleSamplePoint[] = [];
    const ptsB: HeresyCrackleSamplePoint[] = [];
    const nA = sampleHeresyArcCrackle(
      { mode: 'radial', originX: 240, originY: 180, radiusPx: 22, tier: 'heresy', seed: 0x4242, simTimeMs: 96 },
      ptsA,
    );
    const nB = sampleHeresyArcCrackle(
      { mode: 'radial', originX: 240, originY: 180, radiusPx: 22, tier: 'heresy', seed: 0x4242, simTimeMs: 96 },
      ptsB,
    );
    expect(nA).toBeGreaterThan(0);
    expect(nA).toBe(nB);
    expect(ptsA).toEqual(ptsB);
    for (const pt of ptsA) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      expect(pt.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
    }

    const archPts: HeresyCrackleSamplePoint[] = [];
    const nArch = sampleHeresyArcCrackle(
      { mode: 'radial', originX: 240, originY: 180, radiusPx: 22, tier: 'arch_heresy', seed: 0x4242, simTimeMs: 96 },
      archPts,
    );
    expect(nArch).toBeGreaterThan(nA);

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#14111c';
    const bgAbgr = hexToAbgr(bgHex);
    comp.clear(bgHex);
    const t0 = performance.now();
    let totalSegs = 0;
    for (let i = 0; i < 400; i += 1) {
      totalSegs += renderHeresyArcCrackle(comp, {
        mode: i % 2 === 0 ? 'local' : 'radial',
        originX: 240,
        originY: ARENA_FLOOR_Y - 4,
        radiusPx: 18,
        tier: i % 3 === 0 ? 'arch_heresy' : 'heresy',
        seed: 0x100 + i,
        simTimeMs: i * 16,
      });
    }
    const elapsedMs = performance.now() - t0;
    expect(totalSegs).toBeGreaterThan(2000);
    expect(elapsedMs).toBeLessThan(200);
    const subFloor = countSubFloorNonBgPixels(comp, bgAbgr);
    expect(subFloor.color).toBe(0);
    expect(subFloor.light).toBe(0);
  });
});

describe('Pass 2B-VFX — 3. Closed-Form Scrub-Safe eclipse_warp_strips (Desktop & Portrait)', () => {
  it('progresses deterministically across 0-25% shred, 25-53% pinch+thread, and 53-100% materialize with zero sub-floor bleed', () => {
    const scratch = createEclipseWarpSample();
    for (const kind of ['crossup', 'return'] as const) {
      const dur = kind === 'crossup' ? ECLIPSE_WARP_CROSSUP_MS : ECLIPSE_WARP_RETURN_MS;
      const originX = kind === 'crossup' ? 114 : 396;
      const destX = kind === 'crossup' ? 396 : 114;

      const s1 = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.12, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'heresy' },
        scratch,
      );
      expect(s1.active).toBe(true);
      expect(s1.phase).toBe('vertical_shred');
      expect(s1.stripCount).toBeGreaterThanOrEqual(6);
      expect(s1.stripCount).toBeLessThanOrEqual(10);
      expect(s1.threadVisible).toBe(false);

      const s2 = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.39, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'heresy' },
        scratch,
      );
      expect(s2.phase).toBe('stretch_pinch');
      expect(s2.fighterAlpha).toBe(0);
      expect(s2.isShredded).toBe(true);
      expect(s2.threadVisible).toBe(true);

      const sMid = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.58, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'heresy' },
        scratch,
      );
      expect(sMid.phase).toBe('reverse_materialize');
      expect(sMid.fighterAlpha).toBe(0);
      expect(sMid.wispCount).toBeGreaterThanOrEqual(3);
      expect(sMid.wispCount).toBeLessThanOrEqual(4);

      const sEnd = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'heresy' },
        scratch,
      );
      expect(sEnd.active).toBe(false);
      expect(sEnd.fighterAlpha).toBe(1);
      expect(sEnd.wispCount).toBe(0);
      expect(sEnd.stripCount).toBe(0);
    }

    const dual = sampleEclipseWarpStrips({
      kind: 'return',
      elapsedMs: ECLIPSE_WARP_RETURN_MS * 0.39,
      originX: 396,
      originY: ARENA_FLOOR_Y,
      destX: 114,
      destY: ARENA_FLOOR_Y,
      tier: 'arch_heresy',
      secondaryAnchor: { originX: 350, originY: ARENA_FLOOR_Y - 2, destX: 140, destY: ARENA_FLOOR_Y - 2 },
    });
    expect(dual.stripCount).toBe(16);
    expect(dual.secondaryThreadVisible).toBe(true);

    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const bgHex = '#14111c';
      const bgAbgr = hexToAbgr(bgHex);
      const originX = preset === 'portrait' ? 136 : 114;
      const destX = preset === 'portrait' ? 378 : 396;
      for (const frac of [0.12, 0.39, 0.62, 0.88]) {
        comp.clear(bgHex);
        renderEclipseWarpStrips(comp, {
          active: true,
          kind: 'crossup',
          phase: frac < 0.25 ? 'vertical_shred' : frac < 0.53 ? 'stretch_pinch' : 'reverse_materialize',
          progress: frac,
          elapsedMs: ECLIPSE_WARP_CROSSUP_MS * frac,
          durationMs: ECLIPSE_WARP_CROSSUP_MS,
          originX,
          originY: ARENA_FLOOR_Y,
          destX,
          destY: ARENA_FLOOR_Y,
          bodyWidthPx: 18,
          bodyHeightPx: 42,
          facing: 1,
          tier: 'heresy',
          seed: 0xec11,
          fighterAlpha: frac >= 0.25 && frac < 0.72 ? 0 : 1,
          isShredded: true,
          threadVisible: frac === 0.39,
        });
        const subFloor = countSubFloorNonBgPixels(comp, bgAbgr);
        expect(subFloor.color).toBe(0);
        expect(subFloor.light).toBe(0);
      }
    }
  });

  it('runs the live choreographer warp preview (160ms cross-up -> hold -> 110ms return) and hides solid body mid-warp', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, lanePreset });
      const step = makeClockStepper(clock, choreo);
      choreo.setHeresyTier('heresy');
      const homeX = choreo.getAttackerRig().getRootX();
      choreo.playEclipseWarpPreview();
      expect(choreo.isWarpPreviewRunning()).toBe(true);

      step(62, 4);
      const midCross = choreo.getSnapshot();
      expect(midCross.eclipseWarp?.active).toBe(true);
      expect(midCross.eclipseWarp?.kind).toBe('crossup');
      expect(midCross.eclipseWarp?.phase).toBe('stretch_pinch');
      expect(midCross.attacker.renderAlpha).toBe(0);

      step(150, 8);
      const holdSnap = choreo.getSnapshot();
      expect(holdSnap.attacker.x).toBeGreaterThan(homeX + 100);
      expect(holdSnap.attacker.facing).toBe(-1);
      expect(holdSnap.attacker.renderAlpha).toBe(1);

      step(ECLIPSE_WARP_PREVIEW_TOTAL_MS, 8);
      const endSnap = choreo.getSnapshot();
      expect(choreo.isWarpPreviewRunning()).toBe(false);
      expect(endSnap.attacker.x).toBeCloseTo(homeX, 1);
      expect(endSnap.attacker.facing).toBe(1);
      expect(endSnap.attacker.renderAlpha).toBe(1);
    }
  });
});

describe('Pass 2B-VFX — 4. All 10 Weapons Heresy Override, Layer 4 Firewall & Undodgeable Heresy Crit', () => {
  it('renders all 10 weapons cleanly under heresy and arch_heresy with unmistakable OBSIDIAN_CRIMSON pixels', () => {
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ createCanvas: null });

    for (const weaponId of WEAPON_IDS) {
      for (const tier of ['heresy', 'arch_heresy'] as readonly HeresyVisualTier[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
        const step = makeClockStepper(clock, choreo);
        choreo.setHeresyTier(tier);
        const script = choreo.playMeleeAction({ weaponId, verdict: 'Crit' });
        const firstGateMs = script.windupMs + script.dashMs + (script.hits[0]?.t ?? 120) + 12;
        step(firstGateMs, 8);

        const snap = choreo.getSnapshot();
        expect(snap.heresyTier).toBe(tier);
        expect(snap.triggeredGates.length).toBeGreaterThan(0);

        comp.clear(biome.palette.skyTop);
        renderBattleScene(comp, snap, { biome, pools });

        const targetRim = tier === 'arch_heresy' ? OBSIDIAN_CRIMSON_ABGR.rimArch : OBSIDIAN_CRIMSON_ABGR.rimElectric;
        const crimsonHits = countColorMatches(comp, [targetRim, OBSIDIAN_CRIMSON_ABGR.backGlowBright]);
        expect(crimsonHits, `${weaponId} (${tier}) should paint crimson OBSIDIAN_CRIMSON pixels`).toBeGreaterThan(10);
        expect(comp.countLitPixels()).toBeGreaterThan(10);
      }
    }
  });

  it('preserves Layer 4 hit-flashes, Silver Block, Golden Ward & cool-silver Dodge ghosts 100% untinted', () => {
    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashPhysical).toBe('#ffffff');
    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashMagic).toBe('#3fd2e8');
    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashTrue).toBe('#e03c4b');
    expect(UNIVERSAL_READABILITY_SIGNALS.silverBlockHex).toBe('#dce8f5');
    expect(UNIVERSAL_READABILITY_SIGNALS.goldenWardHex).toBe('#f2c14e');

    const checks: readonly (readonly [WeaponId, DamageType, string])[] = [
      ['sword', 'PHYSICAL', '#ffffff'],
      ['wand', 'MAGIC', '#3fd2e8'],
      ['axe', 'TRUE', '#ffffff'],
    ];
    for (const [weaponId, damageType, expectedFlash] of checks) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const step = makeClockStepper(clock, choreo);
      choreo.setHeresyTier('arch_heresy');
      const script = choreo.playMeleeAction({ weaponId, verdict: 'Normal', damageType });
      const impactMs = script.windupMs + script.dashMs + (script.hits[0]?.t ?? 120) + 6;
      step(impactMs, 6);
      const snap = choreo.getSnapshot();
      expect(snap.defender.hitFlashHex).toBe(expectedFlash);
      expect(snap.defender.hitFlashHex).not.toBe(OBSIDIAN_CRIMSON_PALETTE.rimElectricHex);
    }

    const burstComp = new DualBufferCompositor({ createCanvas: null });
    burstComp.clear('#14111c');
    renderHeresyImpactBurst(burstComp, {
      x: 340, y: 185, ageMs: 36, maxLifeMs: 220, radiusPx: 16, tier: 'heresy', seed: 77, isCritFinisher: true, isClash: false,
    });
    expect(countColorMatches(burstComp, [OBSIDIAN_CRIMSON_ABGR.voidCore])).toBeGreaterThan(15);
    expect(countColorMatches(burstComp, [OBSIDIAN_CRIMSON_ABGR.rimElectric])).toBeGreaterThan(20);
  });

  it('enforces undodgeable Heresy Crit parity across melee and ranged while keeping Heresy Normal dodgeable', () => {
    expect(isHitDodgedForAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true, heresyTier: 'heresy' }, 0)).toBe(false);
    expect(isHitDodgedForAction({ weaponId: 'wand', verdict: 'Crit', forceDodge: true, heresyTier: 'arch_heresy' }, 0)).toBe(false);
    expect(isHitDodgedForAction({ weaponId: 'sword', verdict: 'Normal', forceDodge: true, heresyTier: 'heresy' }, 0)).toBe(true);
    expect(isHitDodgedForAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true, heresyTier: 'none' }, 0)).toBe(true);

    for (const weaponId of ['sword', 'wand', 'bow', 'astral_orb'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const step = makeClockStepper(clock, choreo);
      choreo.setHeresyTier('heresy');
      choreo.playMeleeAction({ weaponId, verdict: 'Crit', forceDodge: true, targetHp: 180, targetMaxHp: 180 });
      step(1800, 10);
      const snap = choreo.getSnapshot();
      expect(snap.dodgeStepCount).toBe(0);
      expect(snap.defender.dodgeGhosts.length).toBe(0);
      expect(snap.triggeredGates.length).toBeGreaterThan(0);
      expect(snap.triggeredGates.every((g) => !g.dodged)).toBe(true);
      expect(snap.defenderHp).toBeLessThan(180);
    }

    const normClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const normPools = createRenderPools();
    const normChoreo = new BattleChoreographer({ clock: normClock, pools: normPools, attackerWeapon: 'sword' });
    const normStep = makeClockStepper(normClock, normChoreo);
    normChoreo.setHeresyTier('heresy');
    const normScript = normChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', forceDodge: true, targetHp: 180, targetMaxHp: 180 });
    normStep(normScript.windupMs + normScript.dashMs + (normScript.hits[0]?.t ?? 120) + 40, 8);
    const normSnap = normChoreo.getSnapshot();
    expect(normSnap.dodgeStepCount).toBeGreaterThan(0);
    expect(normSnap.defender.dodgeGhosts.length).toBeGreaterThan(0);
    for (const g of normSnap.defender.dodgeGhosts) {
      expect(UNIVERSAL_READABILITY_SIGNALS.dodgeGhostTints).toContain(g.tintHex);
    }
    expect(normSnap.defenderHp).toBe(180);
  });
});
