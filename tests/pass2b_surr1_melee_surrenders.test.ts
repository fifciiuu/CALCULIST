import { describe, expect, it } from 'vitest';
import type { BattlePhase } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { SURRENDER_BLEND_DURATION_MS } from '../src/presentation/battle/surrender_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { applySampledClipToRig } from '../src/presentation/render/clips/clip_playback.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY } from '../src/presentation/render/clips/clip_registry.ts';
import {
  MELEE_SURRENDER_KNEEL_META,
  SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX,
} from '../src/presentation/render/clips/melee_surrender_clips.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { MELEE_WEAPON_IDS } from '../src/presentation/render/melee_poses.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { renderSecondaryBackLayer } from '../src/presentation/render/secondary_motion_renderer.ts';
import { SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { renderPinnedWorldWeapon } from '../src/presentation/render/weapon_renderer.ts';

const TAU = Math.PI * 2;
const BG_HEX = '#101018';
const BG_ABGR = hexToAbgr(BG_HEX);

function wrapAngleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d <= -Math.PI) d += TAU;
  return Math.abs(d);
}

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 8,
  nowRef = { now: 1000 },
  onStep?: (snap: BattleSceneSnapshot) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot());
    remaining -= dt;
  }
}

function analyzeCloakBuffer(comp: DualBufferCompositor): {
  readonly paintedPixels: number;
  readonly subFloorPixels: number;
  readonly enclosedCutoutPixels: number;
  readonly connectedComponents: number;
} {
  const w = comp.width;
  const h = comp.height;
  const px = comp.colorPixels;
  let paintedPixels = 0;
  let subFloorPixels = 0;
  let enclosedCutoutPixels = 0;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let connectedComponents = 0;

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = row + x;
      if (px[idx] === BG_ABGR) continue;
      paintedPixels += 1;
      if (y > INTERNAL_FLOOR_Y) subFloorPixels += 1;
      if (visited[idx] === 1) continue;
      connectedComponents += 1;
      let head = 0;
      let tail = 0;
      visited[idx] = 1;
      queue[tail] = idx;
      tail += 1;
      while (head < tail) {
        const cur = queue[head]!;
        head += 1;
        const cx = cur % w;
        const cy = Math.floor(cur / w);
        if (cx > 0 && visited[cur - 1] === 0 && px[cur - 1] !== BG_ABGR) { visited[cur - 1] = 1; queue[tail] = cur - 1; tail += 1; }
        if (cx + 1 < w && visited[cur + 1] === 0 && px[cur + 1] !== BG_ABGR) { visited[cur + 1] = 1; queue[tail] = cur + 1; tail += 1; }
        if (cy > 0 && visited[cur - w] === 0 && px[cur - w] !== BG_ABGR) { visited[cur - w] = 1; queue[tail] = cur - w; tail += 1; }
        if (cy + 1 < h && visited[cur + w] === 0 && px[cur + w] !== BG_ABGR) { visited[cur + w] = 1; queue[tail] = cur + w; tail += 1; }
      }
    }
  }

  for (let y = 1; y < INTERNAL_FLOOR_Y; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      if (px[y * w + x] !== BG_ABGR) continue;
      let left = false; let right = false; let up = false; let down = false;
      for (let d = 1; d <= 12; d += 1) {
        if (x - d >= 0 && px[y * w + (x - d)] !== BG_ABGR) left = true;
        if (x + d < w && px[y * w + (x + d)] !== BG_ABGR) right = true;
        if (y - d >= 0 && px[(y - d) * w + x] !== BG_ABGR) up = true;
        if (y + d < h && px[(y + d) * w + x] !== BG_ABGR) down = true;
      }
      if (left && right && up && down) enclosedCutoutPixels += 1;
    }
  }

  return { paintedPixels, subFloorPixels, enclosedCutoutPixels, connectedComponents };
}

describe('Pass 2B-SURR-1 — 1. Escalated 3-Tier Cape Wear (FULL -> WORN -> TATT)', () => {
  it('progresses cleanly from 0 cutout holes (FULL) -> enclosed cutouts (WORN) -> heavier cutouts & deep jagged hem (TATT) with 0 detached pixels across all 5 archetypes', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    const tRef = { now: 1000 };
    stepChoreo(clock, choreo, 420, 16, tRef);

    const measureTier = (wear: 'complete' | 'disheveled' | 'tattered') => {
      choreo.setWearOverride(wear);
      const snap = choreo.getSnapshot();
      const backClothOnly = {
        ...snap.secondaryMotion!.attacker,
        chains: snap.secondaryMotion!.attacker.chains.filter((c) => c.kind === 'cloth'),
      };
      comp.clear(BG_HEX);
      renderSecondaryBackLayer(comp, backClothOnly, snap.attacker, BIOMES[0]!.palette.rimLight, 0, 0);
      expect(comp.countLitPixels(), `${wear} bloated lightBuf`).toBe(0);
      return analyzeCloakBuffer(comp);
    };

    const full = measureTier('complete');
    const worn = measureTier('disheveled');
    const tatt = measureTier('tattered');

    expect(full.subFloorPixels).toBe(0);
    expect(worn.subFloorPixels).toBe(0);
    expect(tatt.subFloorPixels).toBe(0);
    expect(full.connectedComponents).toBe(1);
    expect(worn.connectedComponents).toBe(1);
    expect(tatt.connectedComponents).toBe(1);
    expect(full.enclosedCutoutPixels).toBe(0);
    expect(worn.enclosedCutoutPixels).toBeGreaterThan(0);
    expect(tatt.enclosedCutoutPixels).toBeGreaterThan(worn.enclosedCutoutPixels);
    expect(tatt.paintedPixels).toBeLessThan(worn.paintedPixels);
    expect(worn.paintedPixels).toBeLessThan(full.paintedPixels);

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const aClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const aChoreo = new BattleChoreographer({ clock: aClock, pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: arch });
      stepChoreo(aClock, aChoreo, 360, 16, { now: 1000 });
      for (const wear of ['complete', 'disheveled', 'tattered'] as const) {
        aChoreo.setWearOverride(wear);
        const snap = aChoreo.getSnapshot();
        const defCloth = {
          ...snap.secondaryMotion!.defender,
          chains: snap.secondaryMotion!.defender.chains.filter((c) => c.kind === 'cloth'),
        };
        comp.clear(BG_HEX);
        renderSecondaryBackLayer(comp, defCloth, snap.defender, BIOMES[0]!.palette.rimLight, 0, 0);
        const res = analyzeCloakBuffer(comp);
        expect(res.subFloorPixels, `${arch}/${wear} sub-floor`).toBe(0);
        expect(res.connectedComponents, `${arch}/${wear} detached cloak nubs`).toBe(1);
      }
    }
  });
});

describe('Pass 2B-SURR-1 — 2. 5 Composed Melee Surrender Tableaus', () => {
  it('registers all 5 melee surrender clips in [1800, 2100]ms with VIOL 0 at 4ms steps and keeps ranged clips unregistered for 2B-SURR-2', () => {
    for (const weaponId of MELEE_WEAPON_IDS) {
      const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip(weaponId, 'surrender');
      expect(clip, `${weaponId} surrender clip missing`).not.toBeNull();
      expect(clip!.verdictKey).toBe('surrender');
      expect(clip!.durationMs).toBeGreaterThanOrEqual(1800);
      expect(clip!.durationMs).toBeLessThanOrEqual(2100);

      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 114, floorY: ARENA_FLOOR_Y, facing: 1 });
      const violations: AnatomyViolation[] = [];
      for (let t = 0; t <= clip!.durationMs; t += 4) {
        const sample = sampleAnimClip(clip!, t);
        expect(sample.allowFloorBurial, `${weaponId}@${t}ms floor burial forbidden`).toBe(false);
        expect(sample.trailActive, `${weaponId}@${t}ms violent slash trail forbidden`).toBe(false);
        applySampledClipToRig(rig, weaponId, sample, 0, 0, 0, 0, 0, violations);
      }
      expect(violations, `${weaponId} 4ms sweep violations: ${JSON.stringify(violations.slice(0, 3))}`).toHaveLength(0);
    }

    for (const rangedId of ['wand', 'tome', 'bow', 'throwing_daggers', 'astral_orb'] as const) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip(rangedId, 'surrender')).toBeNull();
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: rangedId });
      expect(choreo.requestSurrender()).toBe('ignored');
      expect(choreo.isSurrenderRunning()).toBe(false);
    }
  });

  it('maintains < 0.5px / < 0.02 rad weapon-release handoff, 0 sub-floor pixels, gentle knee dust, knelt posture, cape drape, and indefinite composed hold across all 5 melee weapons', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    for (const weaponId of MELEE_WEAPON_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      choreo.setPhysicsTelemetryEnabled(true);
      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 160, 16, tRef);

      expect(choreo.requestSurrender()).toBe('started');
      const meta = MELEE_SURRENDER_KNEEL_META[weaponId];

      let preReleasePos: { x: number; y: number; angle: number } | null = null;
      let postReleasePinned: { x: number; y: number; angle: number; gripShiftPx?: number | undefined } | null = null;
      let maxFxActive = 0;
      let sawBlood = false;
      let peakViolations = 0;

      stepChoreo(clock, choreo, 2120, 12, tRef, (s) => {
        expect(s.blackBars, `${weaponId} cinema bars must stay disabled`).toBe(false);
        expect(s.floorBurial, `${weaponId} burial slit forbidden on surrender`).toBeNull();
        expect(s.slashArcs, `${weaponId} slash arcs forbidden`).toHaveLength(0);
        peakViolations = Math.max(peakViolations, choreo.getPhysicsTelemetry().violationCount);
        const fxStats = pools.getTelemetry();
        maxFxActive = Math.max(maxFxActive, fxStats.combatFx.activeCount);
        if (pools.bloodPool.getActiveCount() > 0) sawBlood = true;

        if (meta.releaseMs !== null) {
          if (s.surrenderElapsedMs >= meta.releaseMs - 16 && s.surrenderElapsedMs < meta.releaseMs && s.attacker.weaponId !== null) {
            const hand = s.attacker.frame.sockets.hand_main;
            preReleasePos = { x: hand.x, y: hand.y, angle: resolveFighterWeaponAngleRad(s.attacker) };
          }
          if (postReleasePinned === null && s.surrenderElapsedMs >= meta.releaseMs && s.pinnedWorldWeapon != null) {
            const p = s.pinnedWorldWeapon;
            postReleasePinned = {
              x: p.worldX,
              y: p.worldY,
              angle: p.angleRad,
              gripShiftPx: p.gripShiftPx,
            };
          }
        }

        const atkCloth = s.secondaryMotion!.attacker.chains.find((c) => c.kind === 'cloth')!;
        for (let i = 0; i < atkCloth.nodeCount; i += 1) {
          expect(atkCloth.nodesXY[i * 2 + 1]!, `${weaponId} cape node below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
        }
      });

      expect(peakViolations, `${weaponId} live telemetry violations`).toBe(0);
      expect(sawBlood, `${weaponId} blood forbidden`).toBe(false);
      expect(maxFxActive, `${weaponId} max gentle knee dust`).toBeLessThanOrEqual(4);

      const finalSnap = choreo.getSnapshot();
      expect(finalSnap.surrenderRunning).toBe(true);
      expect(finalSnap.surrenderHeld).toBe(true);
      expect(finalSnap.surrender.status).toBe('held');
      expect(finalSnap.attacker.frame.pose.headNodRad).toBeGreaterThanOrEqual(0.30);

      const fLeg = finalSnap.attacker.frame.frontLegLocal;
      const bLeg = finalSnap.attacker.frame.backLegLocal;
      if (meta.mode === 'both_knees') {
        expect(fLeg.kneeY, `${weaponId} rear knee grounded`).toBeGreaterThanOrEqual(-2.2);
        expect(bLeg.kneeY, `${weaponId} front knee grounded`).toBeGreaterThanOrEqual(-2.2);
        expect(finalSnap.pinnedWorldWeapon).toBeNull();
        expect(finalSnap.attacker.weaponId).toBe('gauntlets');
      } else {
        expect(fLeg.kneeY, `${weaponId} rear knee grounded`).toBeGreaterThanOrEqual(-2.2);
        expect(bLeg.kneeY, `${weaponId} raised thigh knee`).toBeLessThanOrEqual(-6.5);
        expect(finalSnap.attacker.weaponId).toBeNull();
        expect(finalSnap.pinnedWorldWeapon).not.toBeNull();
        expect(finalSnap.pinnedWorldWeapon!.buriedDepthPx).toBe(0);
        expect(preReleasePos, `${weaponId} pre-release held sample`).not.toBeNull();
        expect(postReleasePinned, `${weaponId} post-release pinned prop`).not.toBeNull();
        const distErr = Math.hypot(postReleasePinned!.x - preReleasePos!.x, postReleasePinned!.y - preReleasePos!.y);
        const angErr = wrapAngleDiff(preReleasePos!.angle, postReleasePinned!.angle);
        expect(distErr, `${weaponId} release position delta`).toBeLessThan(0.5);
        expect(angErr, `${weaponId} release angle delta`).toBeLessThan(0.02);
        if (weaponId === 'spear') {
          expect(postReleasePinned!.gripShiftPx).toBe(SPEAR_SURRENDER_PROP_GRIP_SHIFT_PX);
        }

        comp.clear(BG_HEX);
        renderPinnedWorldWeapon(comp, {
          weaponId: finalSnap.pinnedWorldWeapon!.weaponId,
          worldX: finalSnap.pinnedWorldWeapon!.worldX,
          worldY: finalSnap.pinnedWorldWeapon!.worldY,
          angleRad: finalSnap.pinnedWorldWeapon!.angleRad,
          facing: finalSnap.pinnedWorldWeapon!.facing,
          biomeRimHex: BIOMES[0]!.palette.rimLight,
          allowFloorBurial: finalSnap.pinnedWorldWeapon!.allowFloorBurial,
          floorY: finalSnap.pinnedWorldWeapon!.floorY,
          gripShiftPx: finalSnap.pinnedWorldWeapon!.gripShiftPx,
        });
        let weaponSubFloor = 0;
        let weaponPainted = 0;
        for (let y = 0; y < comp.height; y += 1) {
          const row = y * comp.width;
          for (let x = 0; x < comp.width; x += 1) {
            if (comp.colorPixels[row + x] === BG_ABGR) continue;
            weaponPainted += 1;
            if (y > INTERNAL_FLOOR_Y) weaponSubFloor += 1;
          }
        }
        expect(weaponPainted, `${weaponId} laid weapon must draw visibly`).toBeGreaterThan(25);
        expect(weaponSubFloor, `${weaponId} laid weapon sub-floor bleed`).toBe(0);
      }

      const heldPelvisY = finalSnap.attacker.frame.pelvisLocalY;
      const heldHeadY = finalSnap.attacker.frame.headLocalY;
      const heldPinnedX = finalSnap.pinnedWorldWeapon?.worldX ?? null;
      stepChoreo(clock, choreo, 1400, 16, tRef, (s) => {
        expect(s.surrenderRunning).toBe(true);
        expect(s.surrenderHeld).toBe(true);
        expect(s.blackBars).toBe(false);
        expect(Math.abs(s.attacker.frame.pelvisLocalY - heldPelvisY)).toBeLessThan(0.05);
        expect(Math.abs(s.attacker.frame.headLocalY - heldHeadY)).toBeLessThan(0.05);
        expect(s.pinnedWorldWeapon?.worldX ?? null).toBe(heldPinnedX);
      });

      comp.clear(BG_HEX);
      renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
      expect(comp.colorPixels.length).toBe(640 * 360);
    }
  });
});

describe('Pass 2B-SURR-1 — 3. Canonical pendingSurrender Queue, ~80ms Blend Seam & Lethal Priority', () => {
  it('smoothly blends over ~80ms when triggered idle (bounded frame-to-frame delta, 0 snap) and rejects disabled FSM phases', () => {
    const disabledPhases: readonly BattlePhase[] = [
      'INTRO', 'CORRIDOR', 'STAIRS', 'REWARD_MODAL', 'DEATH_COLLAPSE', 'SURRENDER', 'VICTORY_FLOURISH', 'OUTRO',
    ];
    for (const phase of disabledPhases) {
      const c = new MasterClock({ initialPhase: phase });
      const ch = new BattleChoreographer({ clock: c, pools: createRenderPools(), attackerWeapon: 'sword' });
      expect(ch.requestSurrender(phase), `${phase} should ignore surrender`).toBe('ignored');
      expect(ch.isSurrenderRunning()).toBe(false);
      expect(ch.isPendingSurrender()).toBe(false);
    }

    const clock = new MasterClock({ initialPhase: 'PLAYER_TURN' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword' });
    const tRef = { now: 1000 };
    stepChoreo(clock, choreo, 320, 16, tRef);

    const before = choreo.getSnapshot().attacker.frame;
    expect(choreo.requestSurrender('PLAYER_TURN')).toBe('started');
    const atStart = choreo.getSnapshot();
    expect(atStart.surrenderRunning).toBe(true);
    expect(atStart.surrender.status).toBe('blending');
    expect(atStart.blackBars).toBe(false);
    expect(Math.hypot(
      atStart.attacker.frame.sockets.hand_main.x - before.sockets.hand_main.x,
      atStart.attacker.frame.sockets.hand_main.y - before.sockets.hand_main.y,
    )).toBeLessThan(0.15);

    let prevHand = atStart.attacker.frame.sockets.hand_main;
    let prevPelvisY = atStart.attacker.frame.pelvisLocalY;
    let maxStepHandDelta = 0;
    let maxStepPelvisDelta = 0;
    stepChoreo(clock, choreo, SURRENDER_BLEND_DURATION_MS + 40, 8, tRef, (s) => {
      const hm = s.attacker.frame.sockets.hand_main;
      maxStepHandDelta = Math.max(maxStepHandDelta, Math.hypot(hm.x - prevHand.x, hm.y - prevHand.y));
      maxStepPelvisDelta = Math.max(maxStepPelvisDelta, Math.abs(s.attacker.frame.pelvisLocalY - prevPelvisY));
      prevHand = hm;
      prevPelvisY = s.attacker.frame.pelvisLocalY;
    });
    expect(maxStepHandDelta).toBeLessThan(2.5);
    expect(maxStepPelvisDelta).toBeLessThan(1.0);
    expect(choreo.getSnapshot().surrender.status).toBe('playing');
    expect(choreo.getSnapshot().surrender.blendProgress).toBe(1);
  });

  it('queues pendingSurrender mid-attack, finishes strike + back-hop naturally to home anchors, then blends ~80ms into Surrender on Desktop & Portrait', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword', lanePreset });
      const tRef = { now: 1000 };
      const script = choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', targetHp: 300, targetMaxHp: 300 });

      stepChoreo(clock, choreo, script.windupMs + 120, 8, tRef);
      expect(choreo.isActionRunning()).toBe(true);
      expect(choreo.requestSurrender('ACTION_CINEMATIC')).toBe('queued');
      expect(choreo.isPendingSurrender()).toBe(true);
      expect(choreo.isSurrenderRunning()).toBe(false);

      let sawHitGateWhileQueued = false;
      let sawSurrenderWhileActionRunning = false;
      let sawTransitionAtHome = false;
      let prevMain = choreo.getSnapshot().attacker.frame.sockets.hand_main;
      let transitionStepJump = 0;
      let wasRunningAction = true;

      stepChoreo(clock, choreo, 3600, 8, tRef, (s) => {
        if (s.actionRunning && s.pendingSurrender && s.triggeredGates.length > 0) sawHitGateWhileQueued = true;
        if (s.actionRunning && s.surrenderRunning) sawSurrenderWhileActionRunning = true;
        if (wasRunningAction && !s.actionRunning && s.surrenderRunning) {
          sawTransitionAtHome = Math.abs(s.attacker.x - s.attacker.homeX) < 0.25;
          transitionStepJump = Math.hypot(
            s.attacker.frame.sockets.hand_main.x - prevMain.x,
            s.attacker.frame.sockets.hand_main.y - prevMain.y,
          );
          expect(s.pendingSurrender).toBe(false);
          expect(s.blackBars).toBe(false);
          expect(s.surrender.status).toBe('blending');
        }
        wasRunningAction = s.actionRunning;
        prevMain = s.attacker.frame.sockets.hand_main;
      });

      expect(sawHitGateWhileQueued, `${lanePreset} hit gate never fired while queued`).toBe(true);
      expect(sawSurrenderWhileActionRunning, `${lanePreset} interrupted mid-attack`).toBe(false);
      expect(sawTransitionAtHome, `${lanePreset} did not settle home before surrender`).toBe(true);
      expect(transitionStepJump, `${lanePreset} transition snap`).toBeLessThan(3.5);
      const endSnap = choreo.getSnapshot();
      expect(endSnap.surrenderRunning).toBe(true);
      expect(endSnap.surrenderHeld).toBe(true);
      expect(endSnap.pinnedWorldWeapon?.weaponId).toBe('sword');
    }
  });

  it('enforces strict lethal priority: cancels pendingSurrender if in-flight strike kills defender OR Backlash kills hero, and ignores surrender during VICTORY_FLOURISH', () => {
    const dClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dChoreo = new BattleChoreographer({ clock: dClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    const dtRef = { now: 1000 };
    dChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', forceLethal: true, targetHp: 30, targetMaxHp: 180 });
    stepChoreo(dClock, dChoreo, 220, 8, dtRef);
    expect(dChoreo.requestSurrender('ACTION_CINEMATIC')).toBe('queued');
    expect(dChoreo.isPendingSurrender()).toBe(true);

    stepChoreo(dClock, dChoreo, 3200, 10, dtRef, (s) => {
      expect(s.surrenderRunning).toBe(false);
    });
    const deadSnap = dChoreo.getSnapshot();
    expect(deadSnap.pendingSurrender).toBe(false);
    expect(deadSnap.surrender.canceledByLethal).toBe(true);
    expect(deadSnap.surrenderRunning).toBe(false);
    expect(deadSnap.deathBeat).toBe('flat');
    expect(dChoreo.requestSurrender()).toBe('ignored');

    const hClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const hChoreo = new BattleChoreographer({ clock: hClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    const htRef = { now: 1000 };
    hChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Backlash', totalDamage: 18 });
    hChoreo.setHeroHp(12);
    stepChoreo(hClock, hChoreo, 80, 8, htRef);
    expect(hChoreo.requestSurrender('ACTION_CINEMATIC')).toBe('queued');
    stepChoreo(hClock, hChoreo, 1600, 8, htRef, (s) => {
      expect(s.surrenderRunning).toBe(false);
    });
    expect(hChoreo.getHeroHp()).toBe(0);
    expect(hChoreo.isPendingSurrender()).toBe(false);
    expect(hChoreo.getSnapshot().surrender.canceledByLethal).toBe(true);
    expect(hChoreo.isSurrenderRunning()).toBe(false);

    const vClock = new MasterClock({ initialPhase: 'VICTORY_FLOURISH' });
    const vChoreo = new BattleChoreographer({ clock: vClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    vChoreo.playVictoryFlourish();
    expect(vChoreo.requestSurrender()).toBe('ignored');
    expect(vChoreo.isSurrenderRunning()).toBe(false);
  });
});
