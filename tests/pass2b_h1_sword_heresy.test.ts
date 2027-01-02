import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { SWORD_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import {
  DESKTOP_CROSSUP_MAX_X, PORTRAIT_CROSSUP_MAX_X,
  computeCrossupLandingX, resolveActionScriptAndClip,
} from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applySampledClipToRig } from '../src/presentation/render/clips/clip_registry.ts';
import { SWORD_CRIT_CLIP } from '../src/presentation/render/clips/sword_clips.ts';
import {
  SWORD_HERESY_BLINK1_END_MS, SWORD_HERESY_BLINK1_START_MS,
  SWORD_HERESY_BLINK2_END_MS, SWORD_HERESY_BLINK2_START_MS,
  SWORD_HERESY_CRIT_CLIP, SWORD_HERESY_DURATION_MS,
  SWORD_HERESY_GUARD_START_MS, SWORD_HERESY_HIT4_ABS_MS,
  SWORD_HERESY_PANIC_START_MS,
} from '../src/presentation/render/clips/sword_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { ECLIPSE_WARP_CROSSUP_MS, ECLIPSE_WARP_RETURN_MS } from '../src/presentation/render/heresy_warp.ts';
import { renderPerspectiveSlash } from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, type SkeletonArchetypeId, SkeletonRig,
} from '../src/presentation/render/skeletons.ts';
import { getWeaponTipWorld } from '../src/presentation/render/weapon_renderer.ts';

function createStepper(clock: MasterClock, choreo: BattleChoreographer) {
  let now = 1000;
  clock.step(now);
  return (durationMs: number, stepMs = 8, onTick?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void) => {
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

function maxClothSegmentLen(nodesXY: Float32Array, nodeCount: number): number {
  let maxSeg = 0;
  for (let i = 1; i < nodeCount; i += 1) {
    const dx = (nodesXY[i * 2] ?? 0) - (nodesXY[(i - 1) * 2] ?? 0);
    const dy = (nodesXY[i * 2 + 1] ?? 0) - (nodesXY[(i - 1) * 2 + 1] ?? 0);
    const d = Math.hypot(dx, dy);
    if (d > maxSeg) maxSeg = d;
  }
  return maxSeg;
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

function pointToSegmentDistPx(
  px: number, py: number, ax: number, ay: number, bx: number, by: number,
): number {
  const dx = bx - ax; const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

describe('Pass 2B-H1b — 1. Sword Heresy Standard-Crit Prefix Sync, Blade-Locked Glint & Teleport Finale', () => {
  it('syncs sword_heresy_crit Hits 1-3 exactly to sword_crit timing/keyframes and locks Hit-3 glint dead-on the live blade', () => {
    const regScript = WEAPON_ACTION_REGISTRY.get('sword_heresy_crit');
    expect(regScript).toBeDefined();
    expect(regScript).toBe(SWORD_HERESY_CRIT);
    expect(getWeaponById('sword').heresyCritScript).toBe(SWORD_HERESY_CRIT);
    expect(validateActionScript(SWORD_HERESY_CRIT).valid).toBe(true);

    const stdSword = getWeaponById('sword').critScript;
    expect(stdSword.id).toBe('sword_crit');
    expect(stdSword.hits).toHaveLength(3);
    expect(stdSword.hits.map((h) => h.dmgWeight)).toEqual([0.25, 0.3, 0.45]);

    expect(SWORD_HERESY_CRIT.windupMs).toBe(stdSword.windupMs);
    expect(SWORD_HERESY_CRIT.dashMs).toBe(stdSword.dashMs);
    expect(SWORD_HERESY_CRIT.hits).toHaveLength(4);
    expect(SWORD_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.15, 0.15, 0.25, 0.45]);
    const weightSum = SWORD_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 3; i += 1) {
      expect(SWORD_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} relative t`).toBe(stdSword.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(SWORD_HERESY_CRIT, i), `Hit ${i + 1} absolute t`).toBe(getHitAbsoluteTimeMs(stdSword, i));
    }

    const simMs = getActionTotalDurationMs(SWORD_HERESY_CRIT);
    const freezeMs = SWORD_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(SWORD_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(3500);
    expect(realMs).toBeLessThanOrEqual(4100);
    expect(SWORD_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);

    const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip('sword', 'heresy_crit');
    expect(clip).toBe(SWORD_HERESY_CRIT_CLIP);
    expect(clip?.durationMs).toBe(simMs);
    expect(clip?.warpCues).toHaveLength(2);
    expect(clip?.warpCues?.[0]?.durationMs).toBe(160);
    expect(clip?.warpCues?.[1]?.durationMs).toBe(110);
    expect(ECLIPSE_WARP_CROSSUP_MS).toBe(160);
    expect(ECLIPSE_WARP_RETURN_MS).toBe(110);

    const stdPrefix = SWORD_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= 2035);
    const heresyPrefix = SWORD_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= 2035);
    expect(heresyPrefix).toEqual(stdPrefix);

    const gClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const gPools = createRenderPools();
    const gChoreo = new BattleChoreographer({ clock: gClock, pools: gPools, attackerWeapon: 'sword' });
    gChoreo.setHeresyTier('heresy');
    const gStep = createStepper(gClock, gChoreo);
    gChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let hit3GlintSamples = 0;
    let maxHit3GlintDistPx = 0;
    gStep(2600, 8, (snap) => {
      if (snap.activeGlint && snap.actionElapsedMs >= 1450 && snap.actionElapsedMs < 1830) {
        const hm = snap.attacker.frame.sockets.hand_main;
        const f = snap.attacker.facing;
        const localH = f === 1 ? hm.angleRad : Math.PI - hm.angleRad;
        const bladeAng = localH - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
        const baseX = hm.x + Math.cos(bladeAng) * 3.55 * f;
        const baseY = hm.y + Math.sin(bladeAng) * 3.55;
        const tip = getWeaponTipWorld('sword', hm.x, hm.y, bladeAng, f, snap.attacker.perspectiveState);
        const dist = pointToSegmentDistPx(snap.activeGlint.x, snap.activeGlint.y, baseX, baseY, tip.x, tip.y);
        if (dist > maxHit3GlintDistPx) maxHit3GlintDistPx = dist;
        hit3GlintSamples += 1;
      }
    });
    expect(hit3GlintSamples).toBeGreaterThanOrEqual(20);
    expect(maxHit3GlintDistPx).toBeLessThanOrEqual(6.0);
  });
});

describe('Pass 2B-H1 — 2. Full 4ms VIOL 0 Sweep, Floor Clearance & 90-deg Vertical Cleave Dual-Buffer', () => {
  it('achieves strictly VIOL 0 (<= 0.42 rad Sword cap), tipY <= ARENA_FLOOR_Y - 2, and 0 NaN across full 4ms sweep at facing +1 and -1', () => {
    for (const facing of [1, -1] as const) {
      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: facing === 1 ? 300 : 420, floorY: ARENA_FLOOR_Y, facing });
      for (let t = 0; t <= SWORD_HERESY_DURATION_MS; t += 4) {
        const sample = sampleAnimClip(SWORD_HERESY_CRIT_CLIP, t);
        const viols: AnatomyViolation[] = [];
        const res = applySampledClipToRig(rig, 'sword', sample, 0, 0, 0, 0, 0, viols);
        expect(viols, `facing=${facing} t=${t}ms violations: ${JSON.stringify(viols)}`).toHaveLength(0);
        expect(res.violations ?? [], `facing=${facing} t=${t}ms`).toHaveLength(0);

        const frame = rig.getSolvedFrame();
        const hand = frame.sockets.hand_main;
        expect(Number.isFinite(hand.x)).toBe(true);
        expect(Number.isFinite(hand.y)).toBe(true);
        const localHand = facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
        const bladeAng = localHand - 0.55 + res.weaponAngleRad;
        const tip = getWeaponTipWorld('sword', hand.x, hand.y, bladeAng, facing, res.perspectiveState);
        expect(Number.isFinite(tip.x)).toBe(true);
        expect(Number.isFinite(tip.y)).toBe(true);
        expect(tip.y, `facing=${facing} t=${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      }
    }
  }, 15_000);

  it('renders razor-sharp 90-deg OBSIDIAN_CRIMSON vertical cleave at facing=-1 with void core, crimson outer light rim, and 0 sub-floor pixels', () => {
    const bgHex = '#14111c';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      const comp = new DualBufferCompositor({ preset, createCanvas: null });
      comp.clear(bgHex);
      renderPerspectiveSlash(comp, {
        style: 'sword_vertical_cleave',
        originX: preset === 'portrait' ? 355 : 410,
        originY: 184,
        facing: -1,
        aimElevationRad: 0,
        progress: 0.22,
        isCrit: true,
        radiusPx: 39,
        bladeLocked: true,
        heresyTier: 'heresy',
      });
      const subFloor = countSubFloorPixels(comp, bgAbgr);
      expect(subFloor.color, `${preset} sub-floor color`).toBe(0);
      expect(subFloor.light, `${preset} sub-floor light`).toBe(0);

      let voidCount = 0;
      let rimCount = 0;
      for (let i = 0; i < comp.colorPixels.length; i += 1) {
        const px = comp.colorPixels[i] ?? 0;
        if (px === OBSIDIAN_CRIMSON_ABGR.voidCore) voidCount += 1;
        else if (px === OBSIDIAN_CRIMSON_ABGR.rimElectric) rimCount += 1;
      }
      expect(voidCount).toBeGreaterThan(80);
      expect(rimCount).toBeGreaterThan(30);
      expect(comp.countLitPixels()).toBeGreaterThan(25);
    }
  });
});

describe('Pass 2B-H1 — 3. Ping-Pong Cross-Up Spatial Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  it.each(['desktop', 'portrait'] as const)(
    'executes full 4-hit Ping-Pong Cross-Up across all 5 skeletons on %s with safe bounds, zero cape stretch, and zero back-hop',
    (lanePreset) => {
      const heroHomeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyHomeX = lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const maxCrossupX = lanePreset === 'portrait' ? PORTRAIT_CROSSUP_MAX_X : DESKTOP_CROSSUP_MAX_X;

      for (const defenderArchetype of SKELETON_ARCHETYPE_IDS as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'sword', defenderArchetype, lanePreset,
        });
        choreo.setPhysicsTelemetryEnabled(true);
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);

        const script = choreo.playMeleeAction({
          weaponId: 'sword', verdict: 'Crit', heresyTier: 'heresy', targetHp: 600, targetMaxHp: 600,
        });
        expect(script.id).toBe('sword_heresy_crit');

        let sawGuardCue = false;
        let sawPanicCue = false;
        let maxDefenderX = enemyHomeX;
        let sawBlink1Hidden = false;
        let sawBlink1Thread = false;
        let sawCrossupBehind = false;
        let crossupHeroX = 0;
        let sawHit4Vertical = false;
        let sawBlink2Hidden = false;
        let maxAirborneLift = 0;
        let maxCapeSegmentPx = 0;
        let anyViolation = 0;
        let minDefenderCollapseDuringShove = 0;

        step(5900, 16, (snap, hitstop) => {
          const tel = choreo.getPhysicsTelemetry();
          if (tel.violationCount > 0) anyViolation += tel.violationCount;
          if (snap.attacker.airborneLiftPx > maxAirborneLift) maxAirborneLift = snap.attacker.airborneLiftPx;

          const sec = snap.secondaryMotion?.attacker;
          if (sec) {
            for (const ch of sec.chains) {
              if (ch.kind === 'cloth') {
                const seg = maxClothSegmentLen(ch.nodesXY, ch.nodeCount);
                if (seg > maxCapeSegmentPx) maxCapeSegmentPx = seg;
              }
            }
          }

          if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'desperate_guard_break') {
            sawGuardCue = true;
            expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
          }
          if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'panic_backpedal') {
            sawPanicCue = true;
            expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          }

          if (snap.defender.x > maxDefenderX) maxDefenderX = snap.defender.x;
          if (!hitstop && snap.actionElapsedMs >= getHitAbsoluteTimeMs(script, 2) && snap.actionElapsedMs < SWORD_HERESY_HIT4_ABS_MS) {
            if (snap.defender.collapseProgress > minDefenderCollapseDuringShove) {
              minDefenderCollapseDuringShove = snap.defender.collapseProgress;
            }
          }

          if (snap.eclipseWarp?.active) {
            if (snap.eclipseWarp.threadVisible) sawBlink1Thread = true;
            if (snap.eclipseWarp.kind === 'crossup' && snap.attacker.renderAlpha === 0) sawBlink1Hidden = true;
            if (snap.eclipseWarp.kind === 'return' && snap.attacker.renderAlpha === 0) sawBlink2Hidden = true;
          }

          if (snap.actionRunning && snap.actionElapsedMs >= SWORD_HERESY_BLINK1_END_MS + 20 && snap.actionElapsedMs < SWORD_HERESY_BLINK2_START_MS - 20) {
            expect(snap.attacker.facing, `${lanePreset}/${defenderArchetype} crossup facing`).toBe(-1);
            expect(snap.attacker.x, `${lanePreset}/${defenderArchetype} behind defender`).toBeGreaterThan(snap.defender.x);
            expect(snap.attacker.x, `${lanePreset}/${defenderArchetype} crossup viewport bound`).toBeLessThanOrEqual(maxCrossupX + 0.01);
            sawCrossupBehind = true;
            crossupHeroX = snap.attacker.x;
          }

          for (const arc of snap.slashArcs) {
            if (arc.style === 'sword_vertical_cleave' && arc.facing === -1) sawHit4Vertical = true;
          }
        });

        const endSnap = choreo.getSnapshot();
        expect(anyViolation, `${lanePreset}/${defenderArchetype} VIOL`).toBe(0);
        expect(endSnap.triggeredGates).toHaveLength(4);
        expect(sawGuardCue, `${lanePreset}/${defenderArchetype} guard cue`).toBe(true);
        expect(sawPanicCue, `${lanePreset}/${defenderArchetype} panic cue`).toBe(true);
        expect(maxDefenderX, `${lanePreset}/${defenderArchetype} Hit 3 shoved +X`).toBeGreaterThan(enemyHomeX + 2.5);
        if (defenderArchetype === 'Humanoid') {
          const expectedShove = lanePreset === 'portrait' ? 18 : 36;
          expect(maxDefenderX - enemyHomeX, `${lanePreset} Humanoid shove`).toBeGreaterThanOrEqual(expectedShove - 3);
          expect(maxDefenderX - enemyHomeX, `${lanePreset} Humanoid shove`).toBeLessThanOrEqual(expectedShove + 4);
        }
        expect(minDefenderCollapseDuringShove).toBe(0);
        expect(sawBlink1Hidden).toBe(true);
        expect(sawBlink1Thread).toBe(false);
        expect(sawCrossupBehind).toBe(true);
        expect(crossupHeroX).toBeGreaterThan(enemyHomeX);
        expect(sawHit4Vertical).toBe(true);
        expect(sawBlink2Hidden).toBe(true);
        expect(maxAirborneLift, `${lanePreset}/${defenderArchetype} zero back-hop`).toBe(0);
        expect(maxCapeSegmentPx, `${lanePreset}/${defenderArchetype} zero Verlet cape warp stretch`).toBeLessThan(12);

        expect(endSnap.actionRunning).toBe(false);
        expect(endSnap.attacker.x).toBeCloseTo(heroHomeX, 1);
        expect(endSnap.attacker.facing).toBe(1);
        expect(endSnap.attacker.renderAlpha).toBe(1);
        expect(Math.abs(endSnap.defender.x - enemyHomeX), `${lanePreset}/${defenderArchetype} ping-pong returned to enemyHomeX`).toBeLessThanOrEqual(1.5);
      }
    },
    25_000,
  );

  it('clamps computeCrossupLandingX safely inside Desktop (<= 452) and Portrait (<= 388) for extreme wide bosses', () => {
    const colHalfW = ARCHETYPE_SPECS.ColossalPinnacle.hurtboxHalfWidthPx;
    const dRes = computeCrossupLandingX({ defenderX: 430, defenderBodyHalfW: colHalfW, lanePreset: 'desktop' });
    expect(dRes.x).toBeLessThanOrEqual(DESKTOP_CROSSUP_MAX_X);
    expect(dRes.clamped).toBe(true);

    const pRes = computeCrossupLandingX({ defenderX: 370, defenderBodyHalfW: colHalfW, lanePreset: 'portrait' });
    expect(pRes.x).toBeLessThanOrEqual(PORTRAIT_CROSSUP_MAX_X);
    expect(pRes.x).toBeLessThanOrEqual(388);
    expect(pRes.clamped).toBe(true);
  });
});

describe('Pass 2B-H1 — 4. Undodgeable Parity, Layer 4 Flash, Lethal Collapse & pendingSurrender', () => {
  it('enforces undodgeable Sword Heresy Crit ([D] ON => 0 ghosts/evade) while keeping [H] OFF Standard Sword Crit untouched & dodgeable', () => {
    const hClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const hPools = createRenderPools();
    const hChoreo = new BattleChoreographer({ clock: hClock, pools: hPools, attackerWeapon: 'sword' });
    hChoreo.setHeresyTier('arch_heresy');
    const hStep = createStepper(hClock, hChoreo);
    const hScript = hChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true, targetHp: 300, targetMaxHp: 300 });
    expect(hScript.id).toBe('sword_heresy_crit');
    let sawWhiteFlash = false;
    hStep(5800, 16, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
    });
    const hSnap = hChoreo.getSnapshot();
    expect(hSnap.dodgeStepCount).toBe(0);
    expect(hSnap.defender.dodgeGhosts).toHaveLength(0);
    expect(hSnap.triggeredGates).toHaveLength(4);
    expect(hSnap.triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(hSnap.defenderHp).toBeLessThan(300);
    expect(sawWhiteFlash).toBe(true);

    const sClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const sPools = createRenderPools();
    const sChoreo = new BattleChoreographer({ clock: sClock, pools: sPools, attackerWeapon: 'sword' });
    sChoreo.setHeresyTier('none');
    const sStep = createStepper(sClock, sChoreo);
    const sScript = sChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true, targetHp: 300, targetMaxHp: 300 });
    expect(sScript.id).toBe('sword_crit');
    expect(sScript.hits).toHaveLength(3);
    sStep(3500, 16);
    expect(sChoreo.getSnapshot().dodgeStepCount).toBe(3);
    expect(sChoreo.getSnapshot().defenderHp).toBe(300);
  });

  it('collapses defender cleanly leftward on [L] Lethal without snapping back and cancels queued pendingSurrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceLethal: true, targetHp: 60, targetMaxHp: 180 });

    step(1600, 16);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);

    let prevCollapseX: number | null = null;
    let maxFrameJumpPx = 0;
    step(5600, 16, (snap) => {
      if (snap.deathBeat !== 'none' && snap.deathBeat !== 'freeze') {
        if (prevCollapseX !== null) {
          const jump = Math.abs(snap.defender.x - prevCollapseX);
          if (jump > maxFrameJumpPx) maxFrameJumpPx = jump;
        }
        prevCollapseX = snap.defender.x;
      }
    });
    const endSnap = choreo.getSnapshot();
    expect(endSnap.deathBeat).toBe('flat');
    expect(endSnap.defender.isFallen).toBe(true);
    expect(maxFrameJumpPx).toBeLessThan(6);
    expect(endSnap.pendingSurrender).toBe(false);
    expect(endSnap.surrenderRunning).toBe(false);
    expect(endSnap.surrender.canceledByLethal).toBe(true);
    expect(endSnap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(endSnap.attacker.facing).toBe(1);
  });

  it('queues pendingSurrender ([S] mid-Heresy Crit) through Blink #2 home return and blends cleanly into Sword Surrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

    step(2620, 8);
    expect(choreo.getSnapshot().attacker.facing).toBe(-1);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    expect(choreo.isSurrenderRunning()).toBe(false);

    step(420, 8);
    expect(choreo.isPendingSurrender()).toBe(true);

    step(1100, 8);
    const snap = choreo.getSnapshot();
    expect(snap.actionRunning).toBe(false);
    expect(snap.surrenderRunning).toBe(true);
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(snap.attacker.facing).toBe(1);
  });
});

describe('Pass 2B-H1 — 5. Other Weapons Fallback Parity & Dual-Buffer Render Cleanliness', () => {
  it('falls back cleanly to OBSIDIAN_CRIMSON Standard Crits for unauthored weapons (2B-H3..H10) and renders Sword Heresy Crit with 0 errors', () => {
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      if (weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets' || weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'throwing_daggers' || weaponId === 'astral_orb') {
        expect(res.isBespokeHeresyCrit).toBe(true);
        expect(res.clipSlot).toBe('heresy_crit');
        expect(res.script.id).toBe(`${weaponId}_heresy_crit`);
      } else {
        expect(res.isBespokeHeresyCrit, `${weaponId} fallback`).toBe(false);
        expect(res.clipSlot, `${weaponId} fallback`).toBe('crit');
        expect(res.script.id, `${weaponId} fallback`).toBe(getWeaponById(weaponId).critScript.id);
      }
    }

    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

    for (const sampleMs of [
      SWORD_HERESY_GUARD_START_MS + 120,
      SWORD_HERESY_BLINK1_START_MS + 100,
      SWORD_HERESY_PANIC_START_MS + 120,
      SWORD_HERESY_HIT4_ABS_MS + 10,
      SWORD_HERESY_BLINK2_START_MS + 65,
      SWORD_HERESY_BLINK2_END_MS + 120,
    ]) {
      const curr = choreo.getSnapshot().actionElapsedMs;
      if (sampleMs > curr) step(sampleMs - curr + 160, 8);
      comp.clear(biome.palette.skyTop);
      renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
      expect(comp.countLitPixels()).toBeGreaterThan(0);
    }
  });
});
