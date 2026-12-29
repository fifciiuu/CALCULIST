import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type DamageType, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { isHitDodgedForAction } from '../src/presentation/battle/choreographer_fx.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { UNIVERSAL_READABILITY_SIGNALS } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applySampledClipToRig } from '../src/presentation/render/clips/clip_registry.ts';
import {
  DualBufferCompositor, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, toPx,
} from '../src/presentation/render/compositor.ts';
import {
  OBSIDIAN_CRIMSON_ABGR, OBSIDIAN_CRIMSON_PALETTE,
  type HeresyCrackleSamplePoint, type HeresyVisualTier,
  coreHeresyTierToVisual, drawObsidianCrimsonDisc, evaluateHeresyCrackleEnvelope,
  renderHeresyArcCrackle, renderHeresyImpactBurst,
  resolveImpactPalette, resolveProjectilePalette, resolveSlashPalette,
  sampleHeresyArcCrackle,
} from '../src/presentation/render/heresy_vfx.ts';
import {
  ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_PREVIEW_HOLD_MS,
  ECLIPSE_WARP_PREVIEW_TOTAL_MS, ECLIPSE_WARP_RETURN_MS,
  createEclipseWarpSample, renderEclipseWarpStrips, sampleEclipseWarpStrips,
} from '../src/presentation/render/heresy_warp.ts';
import { renderPerspectiveSlash } from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SkeletonRig } from '../src/presentation/render/skeletons.ts';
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
      if (v === targets[k]) { hits += 1; break; }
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

function maxDistFromOrigin(pts: readonly HeresyCrackleSamplePoint[], ox: number, oy: number): number {
  let m = 0;
  for (const pt of pts) {
    const d = Math.hypot(pt.x - ox, pt.y - oy);
    if (d > m) m = d;
  }
  return m;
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
    comp.clear('#1b1824');
    const cx = 320;
    const cy = 180;
    drawObsidianCrimsonDisc(comp, cx, cy, 12, 'heresy', 1, true);

    const centerIdx = cy * comp.width + cx;
    expect(comp.colorPixels[centerIdx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[centerIdx]).toBe(0);
    expect(countColorMatches(comp, [
      OBSIDIAN_CRIMSON_ABGR.rimElectric, OBSIDIAN_CRIMSON_ABGR.backGlowBright,
      OBSIDIAN_CRIMSON_ABGR.backGlowMid, OBSIDIAN_CRIMSON_ABGR.backGlowDeep,
    ])).toBeGreaterThan(80);
    expect(comp.countLitPixels()).toBeGreaterThan(60);
  });

  it('keeps Wand Heresy beam center pitch-black in colorBuf with zero additive lightBuf washout at core', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#181420');
    renderRangedBeamBolt(
      comp,
      { startX: 120, startY: 160, targetX: 360, targetY: 160, exitX: 460, exitY: 160, progress: 0.28, isCritOverdrive: true },
      0, 0, undefined, 'heresy',
    );
    const midIdx = toPx(160) * comp.width + toPx(240);
    expect(comp.colorPixels[midIdx]).toBe(OBSIDIAN_CRIMSON_ABGR.voidCore);
    expect(comp.lightPixels[midIdx]).toBe(0);
    expect(comp.countLitPixels()).toBeGreaterThan(100);

    const slashComp = new DualBufferCompositor({ createCanvas: null });
    slashComp.clear('#181420');
    renderPerspectiveSlash(slashComp, {
      style: 'sword_deep_cleave', originX: 220, originY: 170, facing: 1, aimElevationRad: 0,
      progress: 0.25, isCrit: true, radiusPx: 42, bladeLocked: true, heresyTier: 'heresy',
    });
    expect(countColorMatches(slashComp, [OBSIDIAN_CRIMSON_ABGR.voidCore])).toBeGreaterThan(100);
    expect(countColorMatches(slashComp, [OBSIDIAN_CRIMSON_ABGR.rimElectric])).toBeGreaterThan(40);
    expect(slashComp.countLitPixels()).toBeGreaterThan(30);
  });
});

describe('Pass 2B-VFX-2 — 2. Progressive 4-Stage heresy_arc_crackle Lifecycle', () => {
  it('progresses from pilot micro-sparks (u=0.08) -> escalating arcs (u=0.35) -> full peak forks (u=0.60) -> fading residual sparks (u=0.92) -> 0 at u=1.0', () => {
    const env0 = evaluateHeresyCrackleEnvelope(0, 'heresy');
    const envPilot = evaluateHeresyCrackleEnvelope(0.08, 'heresy');
    const envEsc = evaluateHeresyCrackleEnvelope(0.35, 'heresy');
    const envPeak = evaluateHeresyCrackleEnvelope(0.6, 'heresy');
    const envDecay = evaluateHeresyCrackleEnvelope(0.92, 'heresy');
    const envEnd = evaluateHeresyCrackleEnvelope(1.0, 'heresy');

    expect(env0.alpha).toBe(0);
    expect(envPilot.stage).toBe('pilot');
    expect(envPilot.sparkOnly).toBe(true);
    expect(envPilot.alpha).toBeGreaterThan(0.1);
    expect(envPilot.alpha).toBeLessThan(envPeak.alpha);
    expect(envEsc.stage).toBe('escalating');
    expect(envEsc.reachScale).toBeGreaterThanOrEqual(0.5);
    expect(envEsc.reachScale).toBeLessThanOrEqual(0.8);
    expect(envPeak.stage).toBe('peak');
    expect(envPeak.alpha).toBe(1);
    expect(envPeak.reachScale).toBe(1);
    expect(envDecay.stage).toBe('decay');
    expect(envDecay.sparkOnly).toBe(true);
    expect(envDecay.alpha).toBeGreaterThan(0.05);
    expect(envDecay.alpha).toBeLessThan(envPeak.alpha);
    expect(envEnd.alpha).toBe(0);

    const ox = 240; const oy = 180;
    const pilotPts: HeresyCrackleSamplePoint[] = [];
    const escPts: HeresyCrackleSamplePoint[] = [];
    const peakPtsA: HeresyCrackleSamplePoint[] = [];
    const peakPtsB: HeresyCrackleSamplePoint[] = [];
    const decayPts: HeresyCrackleSamplePoint[] = [];
    const endPts: HeresyCrackleSamplePoint[] = [];

    const nPilot = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.08 }, pilotPts);
    const nEsc = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.35 }, escPts);
    const nPeakA = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.6 }, peakPtsA);
    const nPeakB = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.6 }, peakPtsB);
    const nDecay = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.92 }, decayPts);
    const nEnd = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 1.0 }, endPts);

    expect(nPilot).toBeGreaterThan(0);
    expect(nPilot).toBeLessThan(nPeakA);
    expect(maxDistFromOrigin(pilotPts, ox, oy)).toBeLessThan(maxDistFromOrigin(peakPtsA, ox, oy) * 0.55);
    expect(nEsc).toBeGreaterThan(nPilot);
    expect(maxDistFromOrigin(escPts, ox, oy)).toBeLessThan(maxDistFromOrigin(peakPtsA, ox, oy));
    expect(nPeakA).toBe(nPeakB);
    expect(peakPtsA).toEqual(peakPtsB);
    expect(nDecay).toBeGreaterThan(0);
    expect(nDecay).toBeLessThan(nPeakA);
    expect(nEnd).toBe(0);

    const archPts: HeresyCrackleSamplePoint[] = [];
    const nArch = sampleHeresyArcCrackle({ mode: 'radial', originX: ox, originY: oy, radiusPx: 24, tier: 'arch_heresy', seed: 0x4242, simTimeMs: 96, lifeProgress: 0.6 }, archPts);
    expect(nArch).toBeGreaterThan(nPeakA);

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#14111c';
    const bgAbgr = hexToAbgr(bgHex);
    comp.clear(bgHex);
    const t0 = performance.now();
    let totalSegs = 0;
    for (let i = 0; i < 400; i += 1) {
      totalSegs += renderHeresyArcCrackle(comp, {
        mode: i % 2 === 0 ? 'local' : 'radial', originX: 240, originY: ARENA_FLOOR_Y - 4,
        radiusPx: 18, tier: i % 3 === 0 ? 'arch_heresy' : 'heresy', seed: 0x100 + i,
        simTimeMs: i * 16, lifeProgress: ((i % 20) + 1) / 21,
      });
    }
    expect(totalSegs).toBeGreaterThan(600);
    expect(performance.now() - t0).toBeLessThan(200);
    const subFloor = countSubFloorNonBgPixels(comp, bgAbgr);
    expect(subFloor.color).toBe(0);
    expect(subFloor.light).toBe(0);
    expect(renderHeresyArcCrackle(comp, { mode: 'radial', originX: ox, originY: oy, radiusPx: 20, tier: 'heresy', seed: 9, lifeProgress: 1.0 })).toBe(0);
  });
});

describe('Pass 2B-VFX-2 — 3. Scattered Thin Short eclipse_warp_strips (+40% Duration, 0 Connecting Line)', () => {
  it('locks +40% durations (224ms/154ms/180ms), 0 connecting-line pixels across open lane, thin <=2px varying-height scattered silhouette streaks, and 0 sub-floor bleed', () => {
    expect(ECLIPSE_WARP_CROSSUP_MS).toBe(224);
    expect(ECLIPSE_WARP_RETURN_MS).toBe(154);
    expect(ECLIPSE_WARP_PREVIEW_HOLD_MS).toBe(180);
    expect(ECLIPSE_WARP_PREVIEW_TOTAL_MS).toBe(558);

    const scratch = createEclipseWarpSample();
    for (const kind of ['crossup', 'return'] as const) {
      const dur = kind === 'crossup' ? ECLIPSE_WARP_CROSSUP_MS : ECLIPSE_WARP_RETURN_MS;
      const originX = kind === 'crossup' ? 114 : 396;
      const destX = kind === 'crossup' ? 396 : 114;

      const sDep = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.24, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, bodyWidthPx: 18, bodyHeightPx: 42, tier: 'heresy' },
        scratch,
      );
      expect(sDep.active).toBe(true);
      expect(sDep.stripCount).toBeGreaterThanOrEqual(10);
      expect(sDep.stripCount).toBeLessThanOrEqual(14);
      expect(sDep.threadVisible).toBe(false);

      let minNativeH = Number.POSITIVE_INFINITY;
      let maxNativeH = 0;
      const centerYs: number[] = [];
      for (let i = 0; i < sDep.stripCount; i += 1) {
        const st = sDep.strips[i]!;
        expect(st.widthPx).toBeGreaterThanOrEqual(1);
        expect(st.widthPx).toBeLessThanOrEqual(2);
        const hNative = (st.bottomY - st.topY) * RENDER_SCALE;
        expect(hNative).toBeLessThanOrEqual(21);
        expect(hNative).toBeLessThan(42 * RENDER_SCALE * 0.55);
        expect(st.bottomY).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
        if (hNative < minNativeH) minNativeH = hNative;
        if (hNative > maxNativeH) maxNativeH = hNative;
        centerYs.push((st.topY + st.bottomY) * 0.5);
      }
      expect(maxNativeH).toBeGreaterThan(minNativeH * 1.6);
      expect(Math.max(...centerYs) - Math.min(...centerYs)).toBeGreaterThan(18);

      const sMid = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.45, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'heresy' },
        scratch,
      );
      expect(sMid.fighterAlpha).toBe(0);
      expect(sMid.isShredded).toBe(true);
      expect(sMid.threadVisible).toBe(false);

      const sArr = sampleEclipseWarpStrips(
        { kind, elapsedMs: dur * 0.74, originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y, tier: 'arch_heresy' },
        scratch,
      );
      expect(sArr.phase).toBe('reverse_materialize');
      expect(sArr.stripCount).toBe(14);
      expect(sArr.wispCount).toBeGreaterThanOrEqual(3);
      expect(sArr.wispCount).toBeLessThanOrEqual(4);
      expect(sArr.threadVisible).toBe(false);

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
      kind: 'return', elapsedMs: ECLIPSE_WARP_RETURN_MS * 0.24, originX: 396, originY: ARENA_FLOOR_Y,
      destX: 114, destY: ARENA_FLOOR_Y, tier: 'arch_heresy',
      secondaryAnchor: { originX: 350, originY: ARENA_FLOOR_Y - 2, destX: 140, destY: ARENA_FLOOR_Y - 2 },
    });
    expect(dual.stripCount).toBe(24);
    expect(dual.secondaryThreadVisible).toBe(false);

    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      const bgHex = '#14111c';
      const bgAbgr = hexToAbgr(bgHex);
      const originX = preset === 'portrait' ? 136 : 114;
      const destX = preset === 'portrait' ? 378 : 396;
      const laneMidMinPx = toPx((originX + destX) * 0.5 - 35) - comp.bufferOriginX;
      const laneMidMaxPx = toPx((originX + destX) * 0.5 + 35) - comp.bufferOriginX;
      for (const frac of [0.15, 0.28, 0.42, 0.5, 0.62, 0.78, 0.92]) {
        comp.clear(bgHex);
        renderEclipseWarpStrips(comp, {
          active: true, kind: 'crossup',
          phase: frac < 0.3 ? 'vertical_shred' : frac < 0.6 ? 'stretch_pinch' : 'reverse_materialize',
          progress: frac, elapsedMs: ECLIPSE_WARP_CROSSUP_MS * frac, durationMs: ECLIPSE_WARP_CROSSUP_MS,
          originX, originY: ARENA_FLOOR_Y, destX, destY: ARENA_FLOOR_Y,
          bodyWidthPx: 18, bodyHeightPx: 42, facing: 1, tier: 'arch_heresy', seed: 0xec11,
          fighterAlpha: frac >= 0.3 && frac < 0.68 ? 0 : 1, isShredded: true, threadVisible: false,
        });
        const subFloor = countSubFloorNonBgPixels(comp, bgAbgr);
        expect(subFloor.color).toBe(0);
        expect(subFloor.light).toBe(0);
        let laneColorHits = 0;
        let laneLightHits = 0;
        for (let ly = 0; ly < comp.height; ly += 1) {
          const row = ly * comp.width;
          for (let lx = Math.max(0, laneMidMinPx); lx <= Math.min(comp.width - 1, laneMidMaxPx); lx += 1) {
            if ((comp.colorPixels[row + lx] ?? 0) !== bgAbgr) laneColorHits += 1;
            if ((comp.lightPixels[row + lx] ?? 0) !== 0) laneLightHits += 1;
          }
        }
        expect(laneColorHits, `${preset}@${frac} open lane color pixels`).toBe(0);
        expect(laneLightHits, `${preset}@${frac} open lane light pixels`).toBe(0);
      }
    }
  });

  it('runs the live choreographer warp preview (224ms cross-up -> 180ms poise -> 154ms return) and hides solid body mid-warp', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, lanePreset });
      const step = makeClockStepper(clock, choreo);
      choreo.setHeresyTier('heresy');
      const homeX = choreo.getAttackerRig().getRootX();
      choreo.playEclipseWarpPreview();
      expect(choreo.isWarpPreviewRunning()).toBe(true);

      step(96, 4);
      const midCross = choreo.getSnapshot();
      expect(midCross.eclipseWarp?.active).toBe(true);
      expect(midCross.eclipseWarp?.kind).toBe('crossup');
      expect(midCross.eclipseWarp?.phase).toBe('stretch_pinch');
      expect(midCross.eclipseWarp?.threadVisible).toBe(false);
      expect(midCross.attacker.renderAlpha).toBe(0);

      step(190, 8);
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

describe('Pass 2B-VFX-2 — 4. Lengthened >=1.75x Ranged Standard Crits, 10-Weapon Heresy, Layer 4 & Undodgeable Parity', () => {
  const RANGED_CRIT_SPECS: readonly { readonly id: WeaponId; readonly minRealMs: number; readonly priorMs: number }[] = [
    { id: 'wand', minRealMs: 4375, priorMs: 2500 },
    { id: 'tome', minRealMs: 5075, priorMs: 2900 },
    { id: 'bow', minRealMs: 5075, priorMs: 2920 },
    { id: 'throwing_daggers', minRealMs: 4550, priorMs: 2600 },
    { id: 'astral_orb', minRealMs: 5425, priorMs: 3100 },
  ];

  it.each(RANGED_CRIT_SPECS)(
    'stretches $id Standard Crit >=1.75x baseline with generous hit gaps, dmgWeight=1.0, 4ms VIOL 0, and exact hit.t arrival parity',
    (sp) => {
      const crit = getWeaponById(sp.id).critScript;
      const realMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
      expect(realMs, `${sp.id} >= 1.75x`).toBeGreaterThanOrEqual(sp.minRealMs);
      expect(realMs / sp.priorMs, `${sp.id} ratio`).toBeGreaterThanOrEqual(1.75);
      expect(crit.hits).toHaveLength(3);
      expect(crit.hits[1]!.t - crit.hits[0]!.t, `${sp.id} gap 1->2`).toBeGreaterThanOrEqual(350);
      expect(crit.hits[2]!.t - crit.hits[1]!.t, `${sp.id} gap 2->3`).toBeGreaterThanOrEqual(840);
      const sum = crit.hits.reduce((s, h) => s + h.dmgWeight, 0);
      expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);

      const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip(sp.id, 'crit')!;
      expect(clip.durationMs).toBe(getActionTotalDurationMs(crit));
      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 114, floorY: ARENA_FLOOR_Y, facing: 1 });
      for (let t = 0; t <= clip.durationMs; t += 4) {
        const viols: AnatomyViolation[] = [];
        applySampledClipToRig(rig, sp.id, sampleAnimClip(clip, t), 0, 0, 0, 0, 0, viols);
        expect(viols, `${sp.id}@${t}ms`).toHaveLength(0);
      }

      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: sp.id });
      const step = makeClockStepper(clock, choreo);
      const script = choreo.playMeleeAction({ weaponId: sp.id, verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
      step(realMs + 350, 8);
      const snap = choreo.getSnapshot();
      expect(snap.triggeredGates).toHaveLength(3);
      for (let i = 0; i < 3; i += 1) {
        expect(Math.abs(snap.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(script, i))).toBeLessThanOrEqual(12);
      }
    },
    15_000,
  );

  it('renders all 10 weapons cleanly under heresy and arch_heresy, keeps Layer 4 untinted, and enforces undodgeable Heresy Crit parity', () => {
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
        step(script.windupMs + script.dashMs + (script.hits[0]?.t ?? 120) + 12, 8);
        const snap = choreo.getSnapshot();
        expect(snap.heresyTier).toBe(tier);
        expect(snap.triggeredGates.length).toBeGreaterThan(0);
        comp.clear(biome.palette.skyTop);
        renderBattleScene(comp, snap, { biome, pools });
        const targetRim = tier === 'arch_heresy' ? OBSIDIAN_CRIMSON_ABGR.rimArch : OBSIDIAN_CRIMSON_ABGR.rimElectric;
        expect(countColorMatches(comp, [targetRim, OBSIDIAN_CRIMSON_ABGR.backGlowBright]), `${weaponId}/${tier}`).toBeGreaterThan(10);
        expect(comp.countLitPixels()).toBeGreaterThan(10);
      }
    }

    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashPhysical).toBe('#ffffff');
    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashMagic).toBe('#3fd2e8');
    expect(UNIVERSAL_READABILITY_SIGNALS.hitFlashTrue).toBe('#e03c4b');
    expect(UNIVERSAL_READABILITY_SIGNALS.silverBlockHex).toBe('#dce8f5');
    expect(UNIVERSAL_READABILITY_SIGNALS.goldenWardHex).toBe('#f2c14e');

    for (const [weaponId, damageType, expectedFlash] of [
      ['sword', 'PHYSICAL', '#ffffff'],
      ['wand', 'MAGIC', '#3fd2e8'],
      ['axe', 'TRUE', '#ffffff'],
    ] as readonly (readonly [WeaponId, DamageType, string])[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const step = makeClockStepper(clock, choreo);
      choreo.setHeresyTier('arch_heresy');
      const script = choreo.playMeleeAction({ weaponId, verdict: 'Normal', damageType });
      step(script.windupMs + script.dashMs + (script.hits[0]?.t ?? 120) + 6, 6);
      expect(choreo.getSnapshot().defender.hitFlashHex).toBe(expectedFlash);
      expect(choreo.getSnapshot().defender.hitFlashHex).not.toBe(OBSIDIAN_CRIMSON_PALETTE.rimElectricHex);
    }

    const burstComp = new DualBufferCompositor({ createCanvas: null });
    burstComp.clear('#14111c');
    renderHeresyImpactBurst(burstComp, {
      x: 340, y: 185, ageMs: 110, maxLifeMs: 220, radiusPx: 16, tier: 'heresy', seed: 77, isCritFinisher: true, isClash: false,
    });
    expect(countColorMatches(burstComp, [OBSIDIAN_CRIMSON_ABGR.voidCore])).toBeGreaterThan(15);
    expect(countColorMatches(burstComp, [OBSIDIAN_CRIMSON_ABGR.rimElectric])).toBeGreaterThan(20);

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
      step(3200, 10);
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
    for (const g of normSnap.defender.dodgeGhosts) expect(UNIVERSAL_READABILITY_SIGNALS.dodgeGhostTints).toContain(g.tintHex);
    expect(normSnap.defenderHp).toBe(180);
  }, 15_000);
});
