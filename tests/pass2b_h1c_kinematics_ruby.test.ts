import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { wrapAngleRad } from '../src/presentation/physics/anatomy_constraints.ts';
import { renderDefenderBootCracks, renderHeroClashSurgeAura } from '../src/presentation/render/clash_fx.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
} from '../src/presentation/render/compositor.ts';
import {
  AXE_CRIT_CLASH_BEAT_A_MS,
  AXE_CRIT_CLASH_DURATION_MS,
  AXE_CRIT_CLASH_START_MS,
  AXE_CRIT_CLIP,
  AXE_NORMAL_CLIP,
} from '../src/presentation/render/clips/axe_clips.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applyWeaponActionClipPlayback,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  GREATSWORD_CRIT_CLIP,
  GREATSWORD_NORMAL_CLIP,
} from '../src/presentation/render/clips/greatsword_clips.ts';
import { SWORD_CRIT_CLIP } from '../src/presentation/render/clips/sword_clips.ts';
import { SWORD_HERESY_CRIT_CLIP } from '../src/presentation/render/clips/sword_heresy_clip.ts';
import { HERESY_STEEL_INFUSION, OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { SkeletonRig } from '../src/presentation/render/skeletons.ts';
import {
  AXE_STEM_DARK_HEX,
  AXE_STEM_LIT_HEX,
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  computeTwoHandPommelAxis,
  renderMeleeWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  totalMs: number,
  stepMs: number,
  onStep?: (snap: BattleSceneSnapshot, hitstop: boolean) => void,
): void {
  let now = 1000;
  clock.step(now);
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    now += stepMs;
    const tick = clock.step(now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), tick.simDtMs === 0);
  }
}

function getWorldBladeAngle(snap: BattleSceneSnapshot, weaponId: 'sword' | 'axe' | 'greatsword'): number {
  const f = snap.attacker.facing;
  const s = snap.attacker.frame.sockets;
  if (weaponId === 'greatsword') {
    return computeTwoHandPommelAxis(s.hand_main, s.hand_off, f).angleRad;
  }
  const baseOff = weaponId === 'sword' ? 0.55 : 0.92;
  const localHand = f === 1 ? s.hand_main.angleRad : Math.PI - s.hand_main.angleRad;
  return localHand - baseOff + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
}

describe('Pass 2B-H1c — 1. Ruby-Core Heresy Steel RGB Separation (Sword, Axe & Greatsword)', () => {
  it('tints blade body to saturated luminous ruby-crimson (not bubblegum pink) and restricts rose-pink highlight to razor bevel while keeping wood/stem/guards untinted', () => {
    expect(HERESY_STEEL_INFUSION.midHex).toBe('#dc2626');
    expect(HERESY_STEEL_INFUSION.shadowHex).toBe('#9f1239');
    expect(HERESY_STEEL_INFUSION.edgeHex).toBe('#fb7185');

    const voidCore = OBSIDIAN_CRIMSON_ABGR.voidCore;
    const voidLum = (voidCore & 255) + ((voidCore >>> 8) & 255) + ((voidCore >>> 16) & 255);
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 160, floorY: ARENA_FLOOR_Y, facing: 1 });
    const frame = rig.getSolvedFrame();
    const hand = frame.sockets.hand_main;
    const compCold = new DualBufferCompositor({ createCanvas: null });
    const compHot = new DualBufferCompositor({ createCanvas: null });
    const bgAbgr = hexToAbgr('#000000');
    const haftSet = new Set([hexToAbgr(HAFT_DARK_HEX), hexToAbgr(HAFT_LIT_HEX)]);
    const stemSet = new Set([hexToAbgr(AXE_STEM_DARK_HEX), hexToAbgr(AXE_STEM_LIT_HEX)]);

    for (const weaponId of ['sword', 'axe', 'greatsword'] as const) {
      const zeroOff = weaponId === 'greatsword' ? 0 : -(hand.angleRad - (weaponId === 'sword' ? 0.55 : 0.92));
      compCold.clear('#000000');
      compHot.clear('#000000');
      const opts = {
        weaponId,
        sockets: frame.sockets,
        frame,
        facing: 1 as const,
        biomeRimHex: '#a3b3cc',
        slot: 'equipped' as const,
        customOriginX: weaponId === 'greatsword' ? undefined : 160,
        customOriginY: weaponId === 'greatsword' ? undefined : 160,
        swingAngleOffsetRad: zeroOff,
        aimElevationRad: 0,
      };
      renderMeleeWeapon(compCold, { ...opts, heresySteelAlpha: 0 });
      renderMeleeWeapon(compHot, { ...opts, heresySteelAlpha: 1.0 });

      let rubyBodyPx = 0;
      let roseEdgePx = 0;
      let muddyPx = 0;
      let woodCold = 0;
      let woodHot = 0;
      let stemCold = 0;
      let stemHot = 0;
      for (let i = 0; i < compCold.colorPixels.length; i += 1) {
        const c0 = compCold.colorPixels[i] ?? 0;
        const c1 = compHot.colorPixels[i] ?? 0;
        if (haftSet.has(c0)) woodCold += 1;
        if (haftSet.has(c1)) woodHot += 1;
        if (stemSet.has(c0)) stemCold += 1;
        if (stemSet.has(c1)) stemHot += 1;
        if (c1 !== bgAbgr && c1 !== c0) {
          const r = c1 & 255;
          const g = (c1 >>> 8) & 255;
          const b = (c1 >>> 16) & 255;
          if (r + g + b <= voidLum + 60) muddyPx += 1;
          if (r >= 135 && g <= 65 && r >= g * 2.5) rubyBodyPx += 1;
          else if (r >= 220 && g > 70) roseEdgePx += 1;
        }
      }
      expect(rubyBodyPx, `${weaponId} ruby body`).toBeGreaterThan(25);
      expect(roseEdgePx, `${weaponId} rose edge`).toBeGreaterThan(5);
      expect(rubyBodyPx, `${weaponId} ruby dominates rose`).toBeGreaterThan(roseEdgePx);
      expect(muddyPx, `${weaponId} zero muddy dark maroon`).toBe(0);
      expect(woodHot, `${weaponId} untinted wood/grip`).toBe(woodCold);
      if (weaponId === 'axe') expect(stemHot, 'axe untinted top oak stem').toBe(stemCold);
      expect(compHot.countLitPixels(), `${weaponId} tight rim lightBuf`).toBeGreaterThan(15);
    }
  });
});

describe('Pass 2B-H1c — 2. Sword Arm-Driven Downward Coupling (Normal, Crit Hit 1 & Heresy Hit 4)', () => {
  it('couples blade tightly to lead forearm on downward cuts (|blade - foreAxis| <= 0.25 rad) and preserves Universal Heresy Prefix Law', () => {
    const critPrefix = SWORD_CRIT_CLIP.keyframes.filter((k) => k.tMs <= 2035);
    const heresyPrefix = SWORD_HERESY_CRIT_CLIP.keyframes.slice(0, critPrefix.length);
    expect(heresyPrefix).toEqual(critPrefix);

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 160, floorY: ARENA_FLOOR_Y, facing: 1 });
    const checks: readonly { readonly slot: 'normal' | 'crit' | 'heresy_crit'; readonly tMs: number }[] = [
      { slot: 'normal', tMs: 600 },
      { slot: 'normal', tMs: 650 },
      { slot: 'crit', tMs: 600 },
      { slot: 'heresy_crit', tMs: 2680 },
      { slot: 'heresy_crit', tMs: 2740 },
    ];
    for (const chk of checks) {
      const viols: unknown[] = [];
      const res = applyWeaponActionClipPlayback(rig, 'sword', chk.slot, chk.tMs, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0, 1, 1, viols as never);
      expect(viols).toHaveLength(0);
      const frame = rig.getSolvedFrame();
      const fa = frame.frontArmLocal;
      const foreAng = Math.atan2(fa.handY - fa.elbowY, fa.handX - fa.elbowX);
      const bladeAng = (frame.sockets.hand_main.angleRad - 0.55) + res.weaponAngleRad;
      const diff = Math.abs(wrapAngleRad(bladeAng - foreAng));
      expect(diff, `${chk.slot}@${chk.tMs}ms wrist coupling`).toBeLessThanOrEqual(0.25);
      expect(fa.handY, `${chk.slot}@${chk.tMs}ms arm swept low`).toBeGreaterThanOrEqual(-18.5);
    }
  });
});

describe('Pass 2B-H1c — 3. Axe Restrained Downward Finish & 3-Beat Stalemate-Surge Clash', () => {
  it('arrests Axe Normal & Crit downward finishes upright (<= 0.54 rad), lengthens overhead windup (>= 450ms), and executes Beat A Stalemate -> Beat B Surge/Cracks (0 sub-floor, 0 extra blade star) -> Beat C Crush', () => {
    expect(AXE_CRIT_CLASH_START_MS - 990).toBeGreaterThanOrEqual(450);
    expect(AXE_CRIT_CLASH_BEAT_A_MS).toBeGreaterThanOrEqual(240);
    expect(AXE_CRIT_CLASH_DURATION_MS).toBe(620);

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 160, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const [slot, clip, tStart, tEnd] of [
      ['normal', AXE_NORMAL_CLIP, 720, 860],
      ['crit', AXE_CRIT_CLIP, 2120, 2360],
    ] as const) {
      let peakDownRad = -Math.PI;
      for (let t = tStart; t <= tEnd; t += 8) {
        const res = applyWeaponActionClipPlayback(rig, 'axe', slot, t, 0, 0);
        const frame = rig.getSolvedFrame();
        const blade = (frame.sockets.hand_main.angleRad - 0.92) + res.weaponAngleRad;
        if (blade > peakDownRad) peakDownRad = blade;
      }
      expect(peakDownRad, `${clip.id} restrained downward finish`).toBeGreaterThanOrEqual(0.36);
      expect(peakDownRad, `${clip.id} no floppy overshoot`).toBeLessThanOrEqual(0.54);
    }

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe', defenderArchetype: 'Humanoid' });
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    let stalemateFrames = 0;
    let stalemateHandYRef: number | null = null;
    let stalemateDrift = 0;
    let surgeFrames = 0;
    let peakSurgeAura = 0;
    let peakBootCracks = 0;
    let sawBreak = false;
    let surgeSnap: BattleSceneSnapshot | null = null;

    stepChoreo(clock, choreo, 3400, 8, (snap) => {
      const cue = snap.activeDefenderCue;
      if (!cue?.active || cue.kind !== 'x_guard_clash') return;
      if (cue.clashBeat === 'stalemate' && cue.normalizedT >= 0.1 && cue.normalizedT <= 0.4) {
        stalemateFrames += 1;
        expect(cue.tremorPx).toBe(0);
        expect(cue.emitsRawSparks).toBe(false);
        expect(cue.heroSurgeIntensity).toBe(0);
        expect(cue.defenderCrackIntensity).toBe(0);
        const hy = snap.attacker.frame.sockets.hand_main.y;
        if (stalemateHandYRef === null) stalemateHandYRef = hy;
        stalemateDrift = Math.max(stalemateDrift, Math.abs(hy - stalemateHandYRef));
      } else if (cue.clashBeat === 'surge') {
        surgeFrames += 1;
        peakSurgeAura = Math.max(peakSurgeAura, cue.heroSurgeIntensity ?? 0);
        peakBootCracks = Math.max(peakBootCracks, cue.defenderCrackIntensity ?? 0);
        if (!surgeSnap && (cue.heroSurgeIntensity ?? 0) > 0.5) surgeSnap = snap;
      } else if (cue.clashBeat === 'break' || cue.guardBroken) {
        sawBreak = true;
      }
    });

    expect(stalemateFrames).toBeGreaterThanOrEqual(15);
    expect(stalemateDrift).toBeLessThanOrEqual(0.05);
    expect(surgeFrames).toBeGreaterThanOrEqual(15);
    expect(peakSurgeAura).toBeGreaterThan(0.75);
    expect(peakBootCracks).toBeGreaterThan(0.75);
    expect(sawBreak).toBe(true);
    expect(surgeSnap).not.toBeNull();

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgHex = '#0a0910';
    const bgAbgr = hexToAbgr(bgHex);
    comp.clear(bgHex);
    renderHeroClashSurgeAura(comp, {
      rootX: surgeSnap!.attacker.x,
      floorY: ARENA_FLOOR_Y,
      facing: 1,
      intensity: 0.9,
      progress: 0.5,
      heresyTier: 'none',
    });
    renderDefenderBootCracks(comp, {
      rootX: surgeSnap!.defender.x,
      floorY: ARENA_FLOOR_Y,
      facing: -1,
      intensity: 0.9,
      progress: 0.5,
    });
    let aboveFloorPx = 0;
    let subFloorColorPx = 0;
    let subFloorLightPx = 0;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        const idx = y * comp.width + x;
        const c = comp.colorPixels[idx] ?? 0;
        const l = comp.lightPixels[idx] ?? 0;
        if (y <= INTERNAL_FLOOR_Y) {
          if (c !== bgAbgr) aboveFloorPx += 1;
        } else {
          if (c !== bgAbgr) subFloorColorPx += 1;
          if (l !== 0) subFloorLightPx += 1;
        }
      }
    }
    expect(aboveFloorPx).toBeGreaterThan(35);
    expect(subFloorColorPx).toBe(0);
    expect(subFloorLightPx).toBe(0);

    const fullComp = new DualBufferCompositor({ createCanvas: null });
    fullComp.clear(bgHex);
    renderBattleScene(fullComp, surgeSnap!, { biome: BIOMES[0]!, pools });
    expect(fullComp.countLitPixels()).toBeGreaterThan(20);
  });
});

describe('Pass 2B-H1c — 4. Greatsword Clean Monotonic Arcs, Zero Reversal Spikes & Forehand Coupling', () => {
  it('enforces bounded 4ms angular smoothness (<= 14 deg/4ms), strictly monotonic Hit 1 -> Overhead Hoist -> Hit 2 Floor-Slam arcs, and zero shoulder/pommel singularities on Normal & Crit', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 140, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const [slot, clip] of [
      ['normal', GREATSWORD_NORMAL_CLIP],
      ['crit', GREATSWORD_CRIT_CLIP],
    ] as const) {
      let prevUnwrapped: number | null = null;
      let max4msStepDeg = 0;
      const samples: { t: number; ang: number }[] = [];

      for (let t = 0; t <= clip.durationMs; t += 4) {
        const viols: unknown[] = [];
        applyWeaponActionClipPlayback(rig, 'greatsword', slot, t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0, 1, 1, viols as never);
        expect(viols, `${clip.id}@${t}ms`).toHaveLength(0);
        const frame = rig.getSolvedFrame();
        const axis = computeTwoHandPommelAxis(frame.sockets.hand_main, frame.sockets.hand_off, 1);
        const raw = axis.angleRad;
        let unwrapped = raw;
        if (prevUnwrapped !== null) {
          while (unwrapped - prevUnwrapped > Math.PI) unwrapped -= Math.PI * 2;
          while (unwrapped - prevUnwrapped < -Math.PI) unwrapped += Math.PI * 2;
          const stepDeg = (Math.abs(unwrapped - prevUnwrapped) * 180) / Math.PI;
          if (stepDeg > max4msStepDeg) max4msStepDeg = stepDeg;
        }
        prevUnwrapped = unwrapped;
        samples.push({ t, ang: unwrapped });
      }

      expect(max4msStepDeg, `${clip.id} max 4ms angular step`).toBeLessThanOrEqual(14);

      const checkMonotonic = (t0: number, t1: number, dir: 1 | -1, label: string): void => {
        const seg = samples.filter((p) => p.t >= t0 && p.t <= t1);
        let maxReversalDeg = 0;
        for (let i = 1; i < seg.length; i += 1) {
          const deltaDeg = ((seg[i]!.ang - seg[i - 1]!.ang) * 180) / Math.PI;
          if (deltaDeg * dir < 0) maxReversalDeg = Math.max(maxReversalDeg, Math.abs(deltaDeg));
        }
        expect(maxReversalDeg, `${clip.id} ${label} reversal`).toBeLessThanOrEqual(2.0);
      };

      if (slot === 'normal') {
        checkMonotonic(640, 1000, 1, 'Normal forward sweep');
      } else {
        checkMonotonic(640, 840, 1, 'Crit Hit 1 sweep');
        checkMonotonic(840, 1330, -1, 'Crit Overhead Monolith Hoist');
        checkMonotonic(1330, 1520, 1, 'Crit Hit 2 Floor-Slam');
      }
    }

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'greatsword' });
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    let prevAng: number | null = null;
    let maxDodgedStepDeg = 0;
    stepChoreo(clock, choreo, 3400, 4, (snap) => {
      if (!snap.actionRunning) return;
      const a = getWorldBladeAngle(snap, 'greatsword');
      if (prevAng !== null) {
        const d = (Math.abs(wrapAngleRad(a - prevAng)) * 180) / Math.PI;
        if (d > maxDodgedStepDeg) maxDodgedStepDeg = d;
      }
      prevAng = a;
    });
    expect(maxDodgedStepDeg).toBeLessThanOrEqual(16);
  });
});
