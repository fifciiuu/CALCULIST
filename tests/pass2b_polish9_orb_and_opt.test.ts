import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { BIOMES, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import { ASTRAL_ORB_HITSTOP_CREEP_SCALE } from '../src/presentation/battle/astral_orb_runner.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer, DESKTOP_ENEMY_X, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { ASTRAL_ORB_FLOURISH_SNAP_MS, renderAstralOrbCollapsingStar, renderAstralOrbFlourishFx } from '../src/presentation/render/astral_orb_fx.ts';
import {
  ASTRAL_ORB_BACKLASH_CLIP, ASTRAL_ORB_CRIT_CLIP, ASTRAL_ORB_GRAZE_CLIP, ASTRAL_ORB_IDLE_CLIP,
  ASTRAL_ORB_NORMAL_CLIP, ASTRAL_ORB_VICTORY_DURATION_MS, ASTRAL_ORB_VICTORY_FLOURISH_CLIP, ASTRAL_ORB_WHIFF_CLIP,
} from '../src/presentation/render/clips/astral_orb_clips.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DualBufferCompositor, INK_CONTOUR_HEX, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import type { SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import { runAstGuardrailProbe } from '../scripts/guardrail_test_harness.mjs';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 4,
  nowRef = { now: 1000 },
  onStep?: (snap: BattleSceneSnapshot, hitstop: boolean) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), tick.hitstopActive);
    remaining -= dt;
  }
}

function wrapDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

interface RecordingCtx {
  imageSmoothingEnabled: boolean; globalCompositeOperation: string; globalAlpha: number; fillStyle: string;
  putImageDataCalls: { dx: number; dy: number; dirtyRect: readonly [number, number, number, number] | null }[];
  drawImageCalls: { source: unknown; sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number; op: string; alpha: number }[];
  putImageData: (img: ImageData, dx: number, dy: number, rx?: number, ry?: number, rw?: number, rh?: number) => void;
  fillRect: () => void;
  drawImage: (src: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void;
}
interface RecordingCanvas {
  width: number; height: number;
  style: { width: string; height: string; left: string; top: string; imageRendering: string };
  readonly ctx: RecordingCtx; readonly contextRequests: { type: string; options: unknown }[];
  getContext: (type: string, options?: unknown) => RecordingCtx | null;
}

function createRecordingCanvas(width: number, height: number): RecordingCanvas {
  const putImageDataCalls: RecordingCtx['putImageDataCalls'] = [];
  const drawImageCalls: RecordingCtx['drawImageCalls'] = [];
  const contextRequests: RecordingCanvas['contextRequests'] = [];
  const ctx: RecordingCtx = {
    imageSmoothingEnabled: true, globalCompositeOperation: 'source-over', globalAlpha: 1, fillStyle: '#000000',
    putImageDataCalls, drawImageCalls, fillRect: () => {},
    putImageData: (_img, dx, dy, rx, ry, rw, rh) => {
      putImageDataCalls.push({ dx, dy, dirtyRect: rx !== undefined && ry !== undefined && rw !== undefined && rh !== undefined ? [rx, ry, rw, rh] : null });
    },
    drawImage: (source, sx, sy, sw, sh, dx, dy, dw, dh) => {
      drawImageCalls.push({ source, sx, sy, sw, sh, dx, dy, dw, dh, op: ctx.globalCompositeOperation, alpha: ctx.globalAlpha });
    },
  };
  return {
    width, height, style: { width: '', height: '', left: '', top: '', imageRendering: '' }, ctx, contextRequests,
    getContext: (type: string, options?: unknown) => { contextRequests.push({ type, options }); return type === '2d' ? ctx : null; },
  };
}

function compositeReferenceRgba(comp: DualBufferCompositor, srcX: number, srcY: number, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const k = comp.getLightAlpha();
  for (let y = 0; y < h; y += 1) {
    const row = (srcY + y) * comp.width;
    for (let x = 0; x < w; x += 1) {
      const idx = row + srcX + x;
      const c = comp.colorPixels[idx] ?? 0;
      const l = comp.lightPixels[idx] ?? 0;
      const oi = (y * w + x) * 4;
      out[oi] = Math.min(255, Math.floor((c & 255) + (l & 255) * k + 0.5));
      out[oi + 1] = Math.min(255, Math.floor(((c >>> 8) & 255) + ((l >>> 8) & 255) * k + 0.5));
      out[oi + 2] = Math.min(255, Math.floor(((c >>> 16) & 255) + ((l >>> 16) & 255) * k + 0.5));
      out[oi + 3] = 255;
    }
  }
  return out;
}

function compositeDirtyRectRgba(comp: DualBufferCompositor, srcX: number, srcY: number, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const row = (srcY + y) * comp.width;
    for (let x = 0; x < w; x += 1) {
      const c = comp.colorPixels[row + srcX + x] ?? 0;
      const oi = (y * w + x) * 4;
      out[oi] = c & 255;
      out[oi + 1] = (c >>> 8) & 255;
      out[oi + 2] = (c >>> 16) & 255;
      out[oi + 3] = 255;
    }
  }
  const rect = comp.getLightDirtyRect();
  if (!comp.lightBufDirty || !rect) return out;
  const k = comp.getLightAlpha();
  const ix0 = Math.max(srcX, rect.x);
  const iy0 = Math.max(srcY, rect.y);
  const ix1 = Math.min(srcX + w, rect.x + rect.width);
  const iy1 = Math.min(srcY + h, rect.y + rect.height);
  for (let py = iy0; py < iy1; py += 1) {
    const row = py * comp.width;
    for (let px = ix0; px < ix1; px += 1) {
      const l = comp.lightPixels[row + px] ?? 0;
      const oi = ((py - srcY) * w + (px - srcX)) * 4;
      out[oi] = Math.min(255, Math.floor((out[oi] ?? 0) + (l & 255) * k + 0.5));
      out[oi + 1] = Math.min(255, Math.floor((out[oi + 1] ?? 0) + ((l >>> 8) & 255) * k + 0.5));
      out[oi + 2] = Math.min(255, Math.floor((out[oi + 2] ?? 0) + ((l >>> 16) & 255) * k + 0.5));
    }
  }
  return out;
}

describe('Pass 2B-POLISH-9 — 1. Astral Orb Stance, Conducting Arms, Zero-Snap Returns, Recoil Lock & 4ms VIOL 0', () => {
  it('grounds Astral Orb in a wide athletic stance with poised 0.50-0.95 rad elbows, <0.5px/<0.02rad Glow-Swap & start/end parity, and recoil carryIk', () => {
    expect(WEAPON_PHYSICS_PROFILES.astral_orb.wristLockCapRad).toBe(0.55);

    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    stepChoreo(idleClock, idleChoreo, 16, 4, { now: 1000 });
    const idleSnap = idleChoreo.getSnapshot();
    const footSpan = Math.abs(idleSnap.attacker.frame.backLegLocal.ankleX - idleSnap.attacker.frame.frontLegLocal.ankleX);
    expect(footSpan).toBeGreaterThanOrEqual(13.5);

    let minFrontEl = Number.POSITIVE_INFINITY;
    let maxFrontEl = 0;
    let minBackEl = Number.POSITIVE_INFINITY;
    let maxBackEl = 0;
    let idleViols = 0;
    stepChoreo(idleClock, idleChoreo, ASTRAL_ORB_IDLE_CLIP.durationMs, 4, { now: 1016 }, (s) => {
      idleViols += idleChoreo.getPhysicsTelemetry().violations.length;
      const fa = s.attacker.frame.frontArmLocal;
      const ba = s.attacker.frame.backArmLocal;
      const fEl = fa.foreAngleRad - fa.upperAngleRad;
      const bEl = ba.foreAngleRad - ba.upperAngleRad;
      minFrontEl = Math.min(minFrontEl, fEl);
      maxFrontEl = Math.max(maxFrontEl, fEl);
      minBackEl = Math.min(minBackEl, bEl);
      maxBackEl = Math.max(maxBackEl, bEl);
    });
    expect(idleViols).toBe(0);
    expect(minFrontEl).toBeGreaterThanOrEqual(0.5);
    expect(maxFrontEl).toBeLessThanOrEqual(0.95);
    expect(minBackEl).toBeGreaterThanOrEqual(0.5);
    expect(maxBackEl).toBeLessThanOrEqual(0.95);

    for (const [fromW, toW] of [['sword', 'astral_orb'], ['astral_orb', 'sword']] as readonly (readonly [WeaponId, WeaponId])[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: fromW, holsterWeapon: toW });
      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 120, 12, tRef);
      choreo.playEquipSwap(toW, true, 'standard');
      let lastSwap: BattleSceneSnapshot | null = null;
      let firstReady: BattleSceneSnapshot | null = null;
      stepChoreo(clock, choreo, 660, 8, tRef, (s) => {
        if (s.equipSwapRunning) lastSwap = s;
        else if (firstReady === null) firstReady = s;
      });
      const a = lastSwap!.attacker;
      const b = firstReady!.attacker;
      expect(Math.hypot(b.frame.sockets.hand_main.x - a.frame.sockets.hand_main.x, b.frame.sockets.hand_main.y - a.frame.sockets.hand_main.y)).toBeLessThan(0.5);
      expect(Math.hypot(b.frame.sockets.hand_off.x - a.frame.sockets.hand_off.x, b.frame.sockets.hand_off.y - a.frame.sockets.hand_off.y)).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(b), resolveFighterWeaponAngleRad(a))).toBeLessThan(0.02);
    }

    const baseIdle = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'astral_orb' }).getSnapshot();
    const idleMain0 = baseIdle.attacker.frame.sockets.hand_main;
    const idleOff0 = baseIdle.attacker.frame.sockets.hand_off;
    const idleAng0 = resolveFighterWeaponAngleRad(baseIdle.attacker);
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, targetHp: 500, targetMaxHp: 500 });
      const s0 = choreo.getSnapshot();
      expect(Math.hypot(s0.attacker.frame.sockets.hand_main.x - idleMain0.x, s0.attacker.frame.sockets.hand_main.y - idleMain0.y), `${verdict} t=0 hand_main`).toBeLessThan(0.5);
      expect(Math.hypot(s0.attacker.frame.sockets.hand_off.x - idleOff0.x, s0.attacker.frame.sockets.hand_off.y - idleOff0.y), `${verdict} t=0 hand_off`).toBeLessThan(0.5);
      expect(wrapDelta(resolveFighterWeaponAngleRad(s0.attacker), idleAng0), `${verdict} t=0 angle`).toBeLessThan(0.02);
    }

    const recoilClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const recoilChoreo = new BattleChoreographer({ clock: recoilClock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
    recoilChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Normal', targetHp: 500, targetMaxHp: 500 });
    let sawRecoilCarry = false;
    let maxShoulderToHandDist = 0;
    stepChoreo(recoilClock, recoilChoreo, 1800, 8, { now: 1000 }, (s) => {
      if (s.attacker.x < DESKTOP_HERO_X - 0.5) {
        sawRecoilCarry = true;
        const f = s.attacker.frame;
        const shX = f.rootX + f.frontArmLocal.shoulderX * f.facing;
        const shY = f.floorY + f.frontArmLocal.shoulderY;
        const hm = f.sockets.hand_main;
        maxShoulderToHandDist = Math.max(maxShoulderToHandDist, Math.hypot(hm.x - shX, hm.y - shY));
      }
    });
    expect(sawRecoilCarry).toBe(true);
    expect(maxShoulderToHandDist).toBeLessThanOrEqual(16.7);
  });

  it('passes dense 4ms VIOL 0 sweep across all 7 Astral Orb clips (Desktop & Portrait, Humanoid/HeavyBrute/ColossalPinnacle) with 0 blood spray', () => {
    const scenarios: readonly {
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly arch: SkeletonArchetypeId;
      readonly lane: 'desktop' | 'portrait';
      readonly durMs: number;
    }[] = [
      { verdict: 'Normal', arch: 'Humanoid', lane: 'desktop', durMs: ASTRAL_ORB_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Normal', arch: 'ColossalPinnacle', lane: 'desktop', durMs: ASTRAL_ORB_NORMAL_CLIP.durationMs + 140 },
      { verdict: 'Crit', arch: 'Humanoid', lane: 'desktop', durMs: ASTRAL_ORB_CRIT_CLIP.durationMs + 360 },
      { verdict: 'Crit', arch: 'HeavyBrute', lane: 'desktop', durMs: ASTRAL_ORB_CRIT_CLIP.durationMs + 360 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'desktop', durMs: ASTRAL_ORB_CRIT_CLIP.durationMs + 360 },
      { verdict: 'Crit', arch: 'ColossalPinnacle', lane: 'portrait', durMs: ASTRAL_ORB_CRIT_CLIP.durationMs + 360 },
      { verdict: 'Graze', arch: 'ColossalPinnacle', lane: 'desktop', durMs: ASTRAL_ORB_GRAZE_CLIP.durationMs + 40 },
      { verdict: 'Whiff', arch: 'Humanoid', lane: 'desktop', durMs: ASTRAL_ORB_WHIFF_CLIP.durationMs + 40 },
      { verdict: 'Backlash', arch: 'Humanoid', lane: 'desktop', durMs: ASTRAL_ORB_BACKLASH_CLIP.durationMs + 140 },
    ];
    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: sc.arch, lanePreset: sc.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: sc.verdict, targetHp: 600, targetMaxHp: 600 });
      let viols = 0;
      let peakBlood = 0;
      stepChoreo(clock, choreo, sc.durMs, 4, { now: 1000 }, () => {
        viols += choreo.getPhysicsTelemetry().violations.length;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
      });
      expect(viols, `${sc.verdict}/${sc.arch}/${sc.lane} VIOL`).toBe(0);
      expect(peakBlood, `${sc.verdict}/${sc.arch} blood`).toBe(0);
    }

    const fClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const fPools = createRenderPools();
    const fChoreo = new BattleChoreographer({ clock: fClock, pools: fPools, attackerWeapon: 'astral_orb' });
    fChoreo.setPhysicsTelemetryEnabled(true);
    const idleBefore = fChoreo.getSnapshot().attacker;
    fChoreo.playVictoryFlourish();
    expect(fPools.combatFxPool.getActiveCount()).toBe(0);
    const f0 = fChoreo.getSnapshot().attacker;
    expect(Math.hypot(f0.frame.sockets.hand_main.x - idleBefore.frame.sockets.hand_main.x, f0.frame.sockets.hand_main.y - idleBefore.frame.sockets.hand_main.y)).toBeLessThan(0.5);
    let fViols = 0;
    let lastFlourish: BattleSceneSnapshot | null = null;
    let firstAfter: BattleSceneSnapshot | null = null;
    stepChoreo(fClock, fChoreo, ASTRAL_ORB_VICTORY_FLOURISH_CLIP.durationMs + 60, 4, { now: 1000 }, (s) => {
      fViols += fChoreo.getPhysicsTelemetry().violations.length;
      if (s.victoryFlourishRunning) lastFlourish = s;
      else if (firstAfter === null) firstAfter = s;
    });
    expect(fViols).toBe(0);
    expect(Math.hypot(firstAfter!.attacker.frame.sockets.hand_main.x - lastFlourish!.attacker.frame.sockets.hand_main.x, firstAfter!.attacker.frame.sockets.hand_main.y - lastFlourish!.attacker.frame.sockets.hand_main.y)).toBeLessThan(0.5);
    expect(wrapDelta(resolveFighterWeaponAngleRad(firstAfter!.attacker), resolveFighterWeaponAngleRad(lastFlourish!.attacker))).toBeLessThan(0.02);
  }, 15000);
});

describe('Pass 2B-POLISH-9 — 2. Hitstop Micro-Creep Motes, Dark-Ink Collapsing Star, Backlash & Dodge Parity', () => {
  it('steps orbiting cosmic motes & dust ring at 0.08x pressurized micro-creep + smooth alpha dissolve during active hitstop', () => {
    expect(ASTRAL_ORB_HITSTOP_CREEP_SCALE).toBe(0.08);
    for (const verdict of ['Normal', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb' });
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, targetHp: 600, targetMaxHp: 600 });

      let hitstopSamples = 0;
      let hitstopMovedFrames = 0;
      let hitstopDissolvedFrames = 0;
      let prevPosKey = '';
      let prevAgeSum = -1;
      let prevAlphaSum = -1;

      stepChoreo(clock, choreo, verdict === 'Crit' ? 3200 : 1850, 12, { now: 1000 }, (s, hitstop) => {
        const orb = s.ranged?.astralOrb;
        if (!orb) return;
        if (!hitstop) {
          prevPosKey = ''; prevAgeSum = -1; prevAlphaSum = -1;
          return;
        }
        const motes = orb.cosmicMotes;
        if (motes.length > 0) {
          hitstopSamples += 1;
          const posKey = motes.map((m) => `${m.x.toFixed(4)},${m.y.toFixed(4)}`).join('|');
          const ageSum = motes.reduce((acc, m) => acc + m.ageMs, 0);
          const alphaSum = motes.reduce((acc, m) => acc + m.alpha, 0);
          if (prevPosKey !== '' && posKey !== prevPosKey) hitstopMovedFrames += 1;
          if (prevAgeSum >= 0 && (ageSum > prevAgeSum + 1e-6 || alphaSum < prevAlphaSum - 1e-6)) hitstopDissolvedFrames += 1;
          prevPosKey = posKey; prevAgeSum = ageSum; prevAlphaSum = alphaSum;
        }
      });

      expect(hitstopSamples, `${verdict} motes during hitstop`).toBeGreaterThanOrEqual(4);
      expect(hitstopMovedFrames, `${verdict} motes froze during hitstop`).toBeGreaterThanOrEqual(3);
      expect(hitstopDissolvedFrames, `${verdict} motes failed alpha dissolve during hitstop`).toBeGreaterThanOrEqual(3);
    }
  });

  it('pops Hit-3 Collapsing Star & horizontal flare in #08070d ink above solid #3fd2e8 cyan hit-flash via renderRangedImpactOverlay', () => {
    const cyanHex = '#3fd2e8';
    const cyanAbgr = hexToAbgr(cyanHex);
    const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
    const whiteAbgr = hexToAbgr('#ffffff');
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear(cyanHex);
    renderAstralOrbCollapsingStar(comp, {
      x: 340, y: 168, startY: 112, targetY: 168, phase: 'collapse', progress: 0.16, spinRad: 1.4,
    });
    const cx = toPx(340);
    const cy = toPx(168);
    let inkPx = 0;
    let brightPx = 0;
    for (let y = cy - 28; y <= cy + 28; y += 1) {
      for (let x = cx - 42; x <= cx + 42; x += 1) {
        const c = comp.colorPixels[y * comp.width + x] ?? cyanAbgr;
        if (c === inkAbgr) inkPx += 1;
        if (c === whiteAbgr) brightPx += 1;
      }
    }
    expect(inkPx).toBeGreaterThanOrEqual(160);
    expect(brightPx).toBeGreaterThanOrEqual(70);

    const fComp = new DualBufferCompositor({ createCanvas: null });
    fComp.clear('#101018');
    renderAstralOrbFlourishFx(fComp, {
      elapsedMs: ASTRAL_ORB_FLOURISH_SNAP_MS + 40, durationMs: ASTRAL_ORB_VICTORY_DURATION_MS, centerX: 160, centerY: 164, facing: 1,
    });
    let flourishInk = 0;
    for (let i = 0; i < fComp.colorPixels.length; i += 1) {
      if (fComp.colorPixels[i] === inkAbgr) flourishInk += 1;
    }
    expect(flourishInk).toBeGreaterThanOrEqual(70);

    for (const lane of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock, pools, attackerWeapon: 'astral_orb', defenderArchetype: 'ColossalPinnacle', lanePreset: lane,
      });
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });
      const safeCeil = getSafeCeilingY(lane);
      let checkedOverlay = false;
      let minStarY = Number.POSITIVE_INFINITY;
      stepChoreo(clock, choreo, 3000, 8, { now: 1000 }, (s) => {
        const star = s.ranged?.astralOrb?.collapsingStar;
        if (star) minStarY = Math.min(minStarY, star.y);
        if (checkedOverlay || s.defender.hitFlashHex !== cyanHex || star?.phase !== 'collapse') return;
        checkedOverlay = true;
        const liveComp = new DualBufferCompositor({ createCanvas: null, preset: lane });
        renderBattleScene(liveComp, s, { biome: BIOMES[0]!, pools });
        const mx = toPx(star.x) - liveComp.bufferOriginX;
        const my = toPx(star.y) - liveComp.bufferOriginY;
        let liveInk = 0;
        let liveBright = 0;
        for (let y = Math.max(0, my - 24); y <= Math.min(liveComp.height - 1, my + 24); y += 1) {
          for (let x = Math.max(0, mx - 36); x <= Math.min(liveComp.width - 1, mx + 36); x += 1) {
            const c = liveComp.colorPixels[y * liveComp.width + x] ?? 0;
            if (c === inkAbgr) liveInk += 1;
            if (c === whiteAbgr) liveBright += 1;
          }
        }
        expect(liveInk, `${lane} live Collapsing Star ink over cyan`).toBeGreaterThanOrEqual(80);
        expect(liveBright, `${lane} live Collapsing Star core over cyan`).toBeGreaterThanOrEqual(40);
      });
      expect(checkedOverlay, lane).toBe(true);
      expect(minStarY, lane).toBeGreaterThan(safeCeil);
    }
  });

  it('executes Gravity-Pinch Backlash (rootOffsetX===0, pinch->implode spring jolt, wrench recoil, lifted -18) and unified [D] Dodge parity', () => {
    for (const kf of ASTRAL_ORB_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const preImplode = sampleAnimClip(ASTRAL_ORB_BACKLASH_CLIP, 235);
    const wrench = sampleAnimClip(ASTRAL_ORB_BACKLASH_CLIP, 268);
    expect(preImplode.torsoLeanRad).toBeGreaterThan(0.1);
    expect(wrench.torsoLeanRad).toBeLessThanOrEqual(-0.3);
    expect(wrench.headNodRad).toBeLessThanOrEqual(-0.26);

    const bClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const bPools = createRenderPools();
    const bChoreo = new BattleChoreographer({ clock: bClock, pools: bPools, attackerWeapon: 'astral_orb' });
    bChoreo.setPhysicsTelemetryEnabled(true);
    bChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Backlash', totalDamage: 18 });
    const expectedFloaterY = computeBacklashFloaterY(bChoreo.getAttackerRig());
    let sawPinch = false;
    let sawImplode = false;
    let preOrbX = 0;
    let postMinOrbX = Number.POSITIVE_INFINITY;
    let floaterY: number | null = null;
    let bViols = 0;
    stepChoreo(bClock, bChoreo, ASTRAL_ORB_BACKLASH_CLIP.durationMs + 140, 4, { now: 1000 }, (s) => {
      bViols += bChoreo.getPhysicsTelemetry().violations.length;
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      const orb = s.ranged?.astralOrb?.orb;
      const pulse = s.ranged?.astralOrb?.backlashPulse;
      if (orb && pulse?.phase === 'pinch') { sawPinch = true; preOrbX = orb.x; }
      if (orb && pulse?.phase === 'implode') { sawImplode = true; postMinOrbX = Math.min(postMinOrbX, orb.x); }
      if (floaterY === null) bPools.floaterPool.forEachActive((f) => { if (f.text === '-18') floaterY = f.y; });
    });
    expect(bViols).toBe(0);
    expect(sawPinch).toBe(true);
    expect(sawImplode).toBe(true);
    expect(postMinOrbX).toBeLessThan(preOrbX - 2.0);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);

    expect(ASTRAL_ORB_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);
    expect(ASTRAL_ORB_CRIT_CLIP.defenderCues?.[1]?.hitIndex).toBe(2);
    for (const verdict of ['Normal', 'Graze', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb' });
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, forceDodge: true, targetHp: 500, targetMaxHp: 500 });
      let sawCue = false;
      let sawFlash = false;
      let sawSmoke = false;
      let maxCollapse = 0;
      let peakBlood = 0;
      let sawPhase = false;
      let maxGhosts = 0;
      let maxProjX = 0;
      stepChoreo(clock, choreo, 3400, 8, { now: 1000 }, (s) => {
        if (s.activeDefenderCue?.active) sawCue = true;
        if (s.defender.hitFlashHex !== null) sawFlash = true;
        if (s.ranged?.astralOrb?.smokeCurl !== null && s.ranged?.astralOrb?.smokeCurl !== undefined) sawSmoke = true;
        maxCollapse = Math.max(maxCollapse, s.defender.collapseProgress);
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhase = true;
        maxGhosts = Math.max(maxGhosts, s.defender.dodgeGhosts.length);
        for (const sp of s.ranged?.astralOrb?.spheres ?? []) maxProjX = Math.max(maxProjX, sp.x);
        for (const sh of s.ranged?.astralOrb?.critShards ?? []) if (sh.diving) maxProjX = Math.max(maxProjX, sh.x);
      });
      expect(sawCue, `orb ${verdict} dodge cue`).toBe(false);
      expect(sawFlash, `orb ${verdict} dodge flash`).toBe(false);
      expect(sawSmoke, `orb ${verdict} dodge phantom graze smoke`).toBe(false);
      expect(maxCollapse, `orb ${verdict} dodge buckle`).toBe(0);
      expect(peakBlood, `orb ${verdict} dodge blood`).toBe(0);
      expect(sawPhase, `orb ${verdict} Ghost-Phase`).toBe(true);
      expect(maxGhosts, `orb ${verdict} 3 ghosts`).toBeGreaterThanOrEqual(3);
      expect(maxProjX, `orb ${verdict} dodged projectile sailed past defender`).toBeGreaterThan(DESKTOP_ENEMY_X + 30);
      expect(maxProjX, `orb ${verdict} dodged projectile sailed past arena`).toBeGreaterThanOrEqual(LOGICAL_ARENA_WIDTH - 24);
      expect(choreo.getSnapshot().defenderHp).toBe(500);
    }

    const pClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pChoreo = new BattleChoreographer({ clock: pClock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
    pChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Crit', dodgedHitIndices: [2], targetHp: 500, targetMaxHp: 500 });
    let sawPartialCue = false;
    let partialCollapse = 0;
    stepChoreo(pClock, pChoreo, 3400, 10, { now: 1000 }, (s) => {
      if (s.activeDefenderCue?.active) sawPartialCue = true;
      partialCollapse = Math.max(partialCollapse, s.defender.collapseProgress);
    });
    expect(sawPartialCue).toBe(false);
    expect(partialCollapse).toBe(0);
    expect(pChoreo.getSnapshot().triggeredGates[0]!.dodged).toBe(false);
    expect(pChoreo.getSnapshot().triggeredGates[1]!.dodged).toBe(false);
    expect(pChoreo.getSnapshot().triggeredGates[2]!.dodged).toBe(true);
  });
});

describe('Pass 2B-POLISH-9 — 3. Compositor lightBuf Dirty-Rect Fast Path & { alpha: false } Display Split', () => {
  it('skips lightBuf flush & composite on calm frames, tight-scissors lit frames with bit-identical RGBA across glows & cinema bars, and enforces context flags', () => {
    const prevImageData = globalThis.ImageData;
    let imageDataAllocs = 0;
    class MockImageData {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(data: Uint8ClampedArray, width: number, height: number) {
        imageDataAllocs += 1;
        this.data = data;
        this.width = width;
        this.height = height;
      }
    }
    (globalThis as unknown as { ImageData: typeof MockImageData }).ImageData = MockImageData;
    try {
      const created: RecordingCanvas[] = [];
      const factory = (w: number, h: number): HTMLCanvasElement => {
        const c = createRecordingCanvas(w, h);
        created.push(c);
        return c as unknown as HTMLCanvasElement;
      };
      const comp = new DualBufferCompositor({ createCanvas: factory });
      const target = createRecordingCanvas(640, 360);
      expect(created).toHaveLength(2);
      expect(imageDataAllocs).toBe(2);
      const colorCanvas = created[0]!;
      const lightCanvas = created[1]!;
      expect(colorCanvas.contextRequests[0]?.options).toEqual({ willReadFrequently: true });
      expect(lightCanvas.contextRequests[0]?.options).toEqual({ willReadFrequently: true });

      comp.clear('#0b0a10');
      expect(comp.lightBufDirty).toBe(false);
      expect(comp.getLightDirtyRect()).toBeNull();
      comp.present(target as unknown as HTMLCanvasElement, 1280, 720, 'fit-16x9');
      expect(target.contextRequests[0]?.options).toEqual({ alpha: false });
      expect(lightCanvas.ctx.putImageDataCalls).toHaveLength(0);
      expect(target.ctx.drawImageCalls).toHaveLength(1);
      expect(target.ctx.drawImageCalls[0]?.op).toBe('source-over');

      comp.clear('#141220');
      comp.drawQuantizedGlow(200, 150, 18, '#ff9b42', 0.85, 3);
      comp.addLightPixel(245, 162, 180, 220, 255, 1);
      expect(comp.lightBufDirty).toBe(true);
      const rect = comp.getLightDirtyRect();
      expect(rect).toEqual({ x: 182, y: 132, width: 64, height: 37 });
      expect(compositeDirtyRectRgba(comp, 0, 0, 640, 360)).toEqual(compositeReferenceRgba(comp, 0, 0, 640, 360));

      comp.present(target as unknown as HTMLCanvasElement, 1280, 720, 'fit-16x9');
      expect(lightCanvas.ctx.putImageDataCalls).toHaveLength(1);
      expect(lightCanvas.ctx.putImageDataCalls[0]?.dirtyRect).toEqual([182, 132, 64, 37]);
      const lightBlit = target.ctx.drawImageCalls[target.ctx.drawImageCalls.length - 1]!;
      expect(lightBlit.op).toBe('lighter');
      expect([lightBlit.sx, lightBlit.sy, lightBlit.sw, lightBlit.sh]).toEqual([182, 132, 64, 37]);
      expect([lightBlit.dx, lightBlit.dy, lightBlit.dw, lightBlit.dh]).toEqual([182, 132, 64, 37]);

      comp.clear('#0b0a10');
      expect(comp.lightBufDirty).toBe(false);
      expect(comp.countLitPixels()).toBe(0);
      for (let i = 0; i < comp.lightPixels.length; i += 1) {
        if ((comp.lightPixels[i] ?? 0) !== 0) throw new Error(`stale light pixel at ${i}`);
      }
      const prevBlits = target.ctx.drawImageCalls.length;
      comp.present(target as unknown as HTMLCanvasElement, 1280, 720, 'fit-16x9');
      expect(target.ctx.drawImageCalls.length - prevBlits).toBe(1);
      expect(lightCanvas.ctx.putImageDataCalls).toHaveLength(1);

      comp.clear('#2a2838');
      comp.drawQuantizedGlow(320, 22, 24, '#ff8844', 0.9, 3);
      comp.drawQuantizedGlow(320, 180, 14, '#48d6ff', 0.8, 3);
      comp.drawCinemaBars(1, '#08070d');
      const barRect = comp.getLightDirtyRect();
      expect(barRect).not.toBeNull();
      expect(barRect!.y).toBeGreaterThanOrEqual(40);
      expect(barRect!.y + barRect!.height).toBeLessThanOrEqual(320);
      expect(compositeDirtyRectRgba(comp, 0, 0, 640, 360)).toEqual(compositeReferenceRgba(comp, 0, 0, 640, 360));

      comp.clear('#2a2838');
      comp.drawQuantizedGlow(320, 12, 16, '#ff8844', 0.9, 3);
      comp.drawCinemaBars(1, '#08070d');
      expect(comp.lightBufDirty).toBe(false);
      expect(comp.countLitPixels()).toBe(0);

      for (let f = 0; f < 100; f += 1) {
        comp.clear('#0b0a10');
        if (f % 2 === 0) comp.drawQuantizedGlow(120 + (f % 200), 180, 10, '#84cc16', 0.6, 2);
        comp.present(target as unknown as HTMLCanvasElement, 1280, 720, 'fit-16x9');
      }
      expect(created).toHaveLength(2);
      expect(imageDataAllocs).toBe(2);
      expect(comp.getResizeCount()).toBe(0);
    } finally {
      (globalThis as unknown as { ImageData: typeof prevImageData }).ImageData = prevImageData;
    }
  });
});

describe('Pass 2B-POLISH-9 — 4. Static Performance AST Guardrails (NO_SHADOW_BLUR & NO_CTX_SCALE_ON_BUFFERS)', () => {
  it('catches .shadowBlur assignments in src/presentation/** and .scale() calls in src/presentation/render/** while allowing clean native code', () => {
    const blurViol = runAstGuardrailProbe(
      'export function bad(ctx: CanvasRenderingContext2D): void { ctx.shadowBlur = 4; }',
      'src/presentation/battle/blur_probe.ts',
    );
    expect(blurViol.some((v) => v.rule === 'NO_SHADOW_BLUR')).toBe(true);

    const renderViol = runAstGuardrailProbe(
      [
        'export function badA(ctx: Record<string, number>): void { ctx["shadowBlur"] = 8; }',
        'export function badB(ctx: CanvasRenderingContext2D): void { ctx.scale(4 / 3, 4 / 3); }',
        'export function badC(ctx: { scale: (x: number, y: number) => void }): void { ctx["scale"](2, 2); }',
      ].join('\n'),
      'src/presentation/render/perf_probe.ts',
    );
    expect(renderViol.filter((v) => v.rule === 'NO_SHADOW_BLUR')).toHaveLength(1);
    expect(renderViol.filter((v) => v.rule === 'NO_CTX_SCALE_ON_BUFFERS')).toHaveLength(2);

    const clean = runAstGuardrailProbe(
      'export function ok(opt: { scale: number }): number { return opt.scale * 2; }',
      'src/presentation/render/clean_probe.ts',
    );
    expect(clean).toHaveLength(0);
  }, 15000);
});
